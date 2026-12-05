"""Offline book-model finance cohort, scored against the full frozen universe."""
from collections import Counter, defaultdict
from bisect import bisect_left, bisect_right

from .sector_qgv import MIN_SAMPLE, _mapped, aggregate, default_config, digest, effective_weights, preset, preview_qgv
from .sector_qgv_registry import CATALOG, FINANCIAL, SECTORS, TEMPLATES


def _reasons(row, axis, classification_reason):
    if classification_reason:
        return [classification_reason]
    if row["status"] == "MAPPING_UNRESOLVED":
        return ["MAPPING_UNRESOLVED"]
    axes = ("Q", "G", "V") if axis == "total" else (axis,)
    missing = {factor for key in axes for factor in row["missing_factors"][key]}
    statuses = sorted({row["factors"][factor]["score_status"] for factor in missing})
    if axis == "total" and row["gate_status"] == "UNKNOWN":
        statuses.append("GATE_UNKNOWN")
    return statuses or [row["status"]]


EXPANDED_MODEL = "sector-qgv-default/0.2.0"


def _phase_rows(rows, phase):
    if phase != "QG":
        return rows
    return [dict(row, observations={factor: obs for factor, obs in row.get("observations", {}).items()
                                    if factor in CATALOG and CATALOG[factor]["axis"] in ("Q", "G")})
            for row in rows]


def _check_reference_pin(reference, contract, target):
    identity = {key: reference[key] for key in ("universe_id", "universe_version", "valuation_date", "as_of")}
    if (contract != dict(identity, sha256=digest(reference))
            or reference["valuation_date"] != target["valuation_date"]
            or reference["as_of"] != target["as_of"]
            or reference["universe_id"] == target["universe_id"]):
        raise ValueError("FINANCE_REFERENCE_PIN_MISMATCH")


def _market_pools(reference, request_id, *, all_sectors=False, phase=None):
    if all_sectors:
        # Reference rows are a frozen, issuer-deduplicated candidate inventory.
        # A repeated issuer would let two listings claim different sector/type decisions.
        issuer_ids = [row.get("issuer_id") for row in reference["rows"]]
        if (not all(issuer_ids) or len(issuer_ids) != len(set(issuer_ids))
                or len(issuer_ids) != len(reference["members"])):
            raise ValueError("MARKET_REFERENCE_REQUIRES_ONE_ROW_PER_ISSUER")
        for row in reference["rows"]:
            if row.get("template_status") != "CONFIRMED" and not row.get("assignment_reason"):
                raise ValueError("MARKET_REFERENCE_ASSIGNMENT_REASON_REQUIRED")
    verified = [row if row.get("template_status") == "CONFIRMED" else dict(row, mapping=None)
                for row in reference["rows"]]
    checked = preview_qgv(default_config(), dict(reference, rows=_phase_rows(verified, phase)), request_id)
    pools = defaultdict(list)
    for row in checked["result_rows"]:
        if not all_sectors and row["accounting_template"] not in (*FINANCIAL, "ASSET_MANAGER"):
            continue
        for factor, observation in row["factors"].items():
            # The engine already checks mapping, PIT inputs and one representative per issuer.
            if observation["score_status"] in ("VALID", "PEER_SAMPLE_SMALL"):
                pools[row["sector_id"], row["accounting_template"], factor].append(observation["raw_value"])
    return {key: sorted(values) for key, values in pools.items()}


def _against_market(row, record, pools, config, valuation_date):
    if row["status"] == "MAPPING_UNRESOLVED":
        return
    model = preset(config, row["sector_id"], row["accounting_template"])
    for factor in row["selected_variants"]:
        obs = row["factors"][factor]
        values = pools.get((row["sector_id"], row["accounting_template"], factor), ())
        obs["valid_n"] = len(values)
        if obs["raw_value"] is None or obs["score_status"] == "ISSUER_REPRESENTATIVE_UNRESOLVED":
            continue
        if len(values) < MIN_SAMPLE:
            obs.update(score=None, score_status="PEER_SAMPLE_SMALL")
            continue
        # Same midrank for an in-pool value. Interpolate a held-out value between
        # its insertion neighbors, clamping observations outside the reference range.
        x = obs["raw_value"]
        midpoint = (bisect_left(values, x) + bisect_right(values, x) - 1) / 2
        score = 100 * max(0, min(midpoint, len(values) - 1)) / (len(values) - 1)
        obs.update(score=100 - score if CATALOG[factor]["direction"] == "LOWER" else score,
                   score_status="VALID")
    row.update(aggregate(model, row["factors"], record.get("gate"), valuation_date))
    row["status"] = ("VALID" if row["total"] is not None else
                     "GATE_UNKNOWN" if row["gate_status"] == "UNKNOWN" else "STRICT_INCOMPLETE")


def _missing_factor_coverage(results, axis, *, operating_reference):
    """Partition missing display rows by two independent factor-readiness checks."""
    counts = dict.fromkeys(("unclassified", "display_only", "peers_only", "both", "neither"), 0)
    detail = {
        "operating_missing_input_at_19": 0 if operating_reference else None,
        "operating_peers_only_at_19_with_display_gap": 0 if operating_reference else None,
        "gate_only": 0,
    }
    gap_pools = set()
    if operating_reference:
        for row in results:
            for factor, obs in row["factors"].items():
                if obs["raw_value"] is None and obs["valid_n"] == MIN_SAMPLE - 1:
                    gap_pools.add((row["sector_id"], row["accounting_template"], factor))
    for row in results:
        if axis not in row["primary_reason"]:
            continue
        if not row["factors"]:
            counts["unclassified"] += 1
            continue
        required = {factor: obs for factor, obs in row["factors"].items()
                    if axis == "total" or CATALOG[factor]["axis"] == axis}
        display_gap = any(obs["raw_value"] is None for obs in required.values())
        peer_gap = any(obs["valid_n"] < MIN_SAMPLE for obs in required.values())
        if operating_reference and any(obs["raw_value"] is None and obs["valid_n"] == MIN_SAMPLE - 1
                                       for obs in required.values()):
            detail["operating_missing_input_at_19"] += 1
        if row["diagnostics"][axis] == ["GATE_UNKNOWN"] and not display_gap and not peer_gap:
            detail["gate_only"] += 1
        if display_gap and peer_gap:
            counts["both"] += 1
        elif display_gap:
            counts["display_only"] += 1
        elif peer_gap:
            counts["peers_only"] += 1
            if any((row["sector_id"], row["accounting_template"], factor) in gap_pools
                   and obs["valid_n"] == MIN_SAMPLE - 1 for factor, obs in required.items()):
                detail["operating_peers_only_at_19_with_display_gap"] += 1
        else:
            counts["neither"] += 1
    return counts, detail


def check_price_clearance(snapshot, reference, receipt):
    """Bind the final reconciliation and price population to the two frozen inputs."""
    import re
    if (not isinstance(receipt, dict) or receipt.get("status") != "FINAL_RECONCILED"
            or receipt.get("valuation_date") != snapshot["valuation_date"]
            or receipt.get("reference_sha256") != digest(reference)
            or receipt.get("display_sha256") != digest(snapshot)
            or not re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("final_reconciliation_sha256", "")))
            or not re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("market_prices_sha256", "")))):
        raise ValueError("FINAL_MARKET_PRICE_RECEIPT_REQUIRED")


def market_reference_coverage(reference, pools, phase):
    issuers = defaultdict(set)
    for row in reference["rows"]:
        issuer = row.get("issuer_id")
        if row.get("template_status") == "CONFIRMED" and issuer and _mapped(row, reference):
            issuers[row["sector_id"], row["accounting_template"]].add(issuer)
    groups = []
    for (sector, template), members in sorted(issuers.items()):
        model = preset(default_config(), sector, template)
        factors = {}
        for factor, weight in effective_weights(model).items():
            if weight and (phase == "QGV" or CATALOG[factor]["axis"] != "V"):
                count = len(pools.get((sector, template, factor), ()))
                factors[factor] = {"valid_issuers": count, "strict20": count >= MIN_SAMPLE}
        groups.append({"sector_id": sector, "accounting_template": template, "confirmed_issuers": len(members),
                       "factors": factors})
    excluded = Counter()
    for row in reference["rows"]:
        if row.get("template_status") != "CONFIRMED":
            excluded[row["assignment_reason"]] += 1
        elif not _mapped(row, reference):
            excluded["MAPPING_NOT_VALID_AT_VALUATION"] += 1
    return {"groups": groups, "excluded_by_reason": dict(excluded),
            "eligible_issuers": sum(len(group) for group in issuers.values()),
            "excluded_issuers": sum(excluded.values())}


def financial_cohort(snapshot, cohort, request_id, *, expected_count, reference=None, reference_contract=None,
                     all_sectors=False, phase=None, price_clearance=None):
    """Bind a dated list of listings to an entire snapshot before selecting rows.

    Each binding carries the issuer, security and evidenced accounting template.
    An unconfirmed template is explicitly null with a reason. Such listings
    cannot supply peers or ranks even if the snapshot has a provisional map.
    """
    if (cohort["valuation_date"] != snapshot["valuation_date"]
            or cohort["snapshot_hash"] != digest(snapshot)):
        raise ValueError("FINANCE_SNAPSHOT_MISMATCH")
    bindings = {entry["company_id"]: entry for entry in cohort["rows"]}
    if len(bindings) != len(cohort["rows"]) or len(bindings) != expected_count:
        raise ValueError("FINANCE_COHORT_COUNT")
    records = {row["company_id"]: row for row in snapshot["rows"]}
    if (reference is None) != (reference_contract is None):
        raise ValueError("FINANCE_REFERENCE_PAIR_REQUIRED")
    if reference is not None:
        _check_reference_pin(reference, reference_contract, snapshot)
        if (cohort.get("display_members_sha256") != digest(sorted(snapshot["members"]))
                or cohort.get("display_count" if all_sectors else "display_financial_count") != len(bindings)):
            raise ValueError("FINANCE_DISPLAY_POPULATION_MISMATCH")
    if all_sectors:
        if reference is None or set(bindings) != set(snapshot["members"]):
            raise ValueError("ALL_SECTOR_DISPLAY_OR_REFERENCE_MISSING")
        if phase not in ("QG", "QGV"):
            raise ValueError("ALL_SECTOR_PHASE_REQUIRED")
        if phase == "QGV":
            check_price_clearance(snapshot, reference, price_clearance)
    templates = TEMPLATES if all_sectors else (*FINANCIAL, "ASSET_MANAGER")
    reasons = {}
    for key, entry in bindings.items():
        row = records.get(key)
        missing_issuer = all_sectors and entry.get("accounting_template") is None and entry.get("reason") == "ISSUER_UNRESOLVED"
        if (row is None or not entry.get("security_id") or entry["security_id"] != row.get("security_id")
                or entry.get("issuer_id") != row.get("issuer_id") or not (entry.get("issuer_id") or missing_issuer)):
            raise ValueError("FINANCE_IDENTITY_MISMATCH")
        template = entry["accounting_template"]
        if template is None:
            if entry.get("reason") not in ("TYPE_UNCONFIRMED", "TYPE_EVIDENCE_MISSING",
                                           "TYPE_EVIDENCE_EXPIRED", "TYPE_CONFLICT", "ISSUER_UNRESOLVED",
                                           "TEMPLATE_NOT_DEFINED", "PRIMARY_ACTIVITY_MIXED", "SECTOR_UNCONFIRMED",
                                           "SOURCE_MISSING", "EVIDENCE_CONFLICT", "TEMPLATE_UNCONFIRMED"):
                raise ValueError("FINANCE_NULL_REASON_REQUIRED")
            reasons[key] = entry["reason"]
        elif (template not in templates
              or row.get("accounting_template") != template
              or not entry.get("evidence_refs")):
            raise ValueError("FINANCE_TEMPLATE_MISMATCH")

    if reference is not None:
        by_issuer = defaultdict(list)
        for peer in reference["rows"]:
            if peer.get("issuer_id"):
                by_issuer[peer["issuer_id"]].append(peer)
        for key, entry in bindings.items():
            display_reason = reasons.get(key)
            for peer in by_issuer.get(entry.get("issuer_id"), ()):
                if peer.get("template_status") != "CONFIRMED":
                    reasons.setdefault(key, peer.get("assignment_reason") or "TYPE_UNCONFIRMED")
                elif not _mapped(peer, reference):
                    reasons.setdefault(key, "MAPPING_NOT_VALID_AT_VALUATION")
                elif (display_reason or not _mapped(records[key], snapshot)
                      or records[key]["sector_id"] != peer["sector_id"]
                      or entry["accounting_template"] != peer["accounting_template"]):
                    raise ValueError("REFERENCE_CLASSIFICATION_CONFLICT")

    rows = [dict(row, mapping=None) if row["company_id"] in reasons else row
            for row in snapshot["rows"]]
    if not all_sectors and (phase is not None or price_clearance is not None):
        raise ValueError("ALL_SECTOR_PHASE_ONLY")
    config = default_config()
    preview = preview_qgv(config, dict(snapshot, rows=_phase_rows(rows, phase)), request_id)
    if reference is not None:
        pools = _market_pools(reference, request_id, all_sectors=all_sectors, phase=phase)
        displayed = [r for r in preview["result_rows"] if r["company_id"] in bindings]
        for r in displayed:
            _against_market(r, records[r["company_id"]], pools, config, snapshot["valuation_date"])
            if all_sectors and phase == "QG":
                r["axes"]["V"] = None
                r["total"] = None
                for factor, obs in r["factors"].items():
                    if CATALOG[factor]["axis"] == "V":
                        obs.update(raw_value=None, score=None, valid_n=None, raw_status="PRICE_PHASE_PENDING",
                                   score_status="PRICE_PHASE_PENDING")
            r["rank"] = None
        valid = sorted((r for r in displayed if r["total"] is not None),
                       key=lambda r: (-r["total"], r["company_id"]))
        for rank, r in enumerate(valid, 1):
            r["rank"] = rank
    coverage = {}
    results = []
    for row in preview["result_rows"]:
        key = row["company_id"]
        if key not in bindings:
            continue
        primary = {}
        diagnostics = {}
        for axis, value in (row["axes"] | {"total": row["total"]}).items():
            if value is None:
                if all_sectors and phase == "QG" and axis in ("V", "total") and not reasons.get(key) and row["status"] != "MAPPING_UNRESOLVED":
                    causes = ["PRICE_PHASE_PENDING"]
                else:
                    causes = _reasons(row, axis, reasons.get(key))
                # Input failures precede peer size, then the total's official gate.
                primary[axis] = next((r for r in causes if r not in
                                      ("PEER_SAMPLE_SMALL", "GATE_UNKNOWN")), causes[0])
                diagnostics[axis] = causes
        weights = {}
        if row["status"] != "MAPPING_UNRESOLVED":
            weights = effective_weights(preset(config, row["sector_id"], row["accounting_template"]))
        results.append({
            "company_id": key, "issuer_id": row["issuer_id"], "security_id": row["security_id"],
            "accounting_template": bindings[key]["accounting_template"], "sector_id": row["sector_id"],
            "axes": row["axes"], "total": row["total"], "universe_rank": row["rank"],
            "factors": {v: row["factors"][v] for v, weight in weights.items() if weight},
            "primary_reason": primary, "diagnostics": diagnostics,
        })
    for axis in ("Q", "G", "V", "total"):
        primary = Counter(r["primary_reason"][axis] for r in results if axis in r["primary_reason"])
        diagnostics = Counter(cause for r in results for cause in r["diagnostics"].get(axis, ()))
        missing = sum(primary.values())
        buckets = detail = None
        if not (all_sectors and phase == "QG" and axis in ("V", "total")):
            buckets, detail = _missing_factor_coverage(results, axis, operating_reference=reference is None)
        coverage[axis] = {"valid": len(results) - missing, "missing": missing,
                          "primary_reasons": dict(primary), "diagnostics": dict(diagnostics),
                          "missing_factor_coverage": buckets, "missing_factor_detail": detail}
    scope = {}
    if all_sectors:
        summary = market_reference_coverage(reference, pools, phase)
        scope = {"reference_count": summary["eligible_issuers"], "candidate_count": len(reference["members"]),
                 "schema_version": "sector-qgv-market-cohort/1", "rank_scope": "OPERATING_UNIVERSE",
                 "phase": phase, "price_clearance_sha256": digest(price_clearance) if phase == "QGV" else None,
                 "reference_coverage": summary}
    return {"display_members_sha256": digest(sorted(snapshot["members"])),
            "schema_version": "sector-qgv-finance/1" if reference is None else "sector-qgv-finance/2",
            "model_version": preview["model_version"] if reference is None else EXPANDED_MODEL,
            "rank_scope": "OPERATING_UNIVERSE" if reference is None else "DISPLAY_FINANCIAL_COHORT",
            "reference_population": reference_contract or {k: snapshot[k] for k in
                                     ("universe_id", "universe_version", "valuation_date", "as_of")} | {"sha256": digest(snapshot)},
            "valuation_date": preview["valuation_date"], "as_of": preview["as_of"],
            "snapshot_hash": cohort["snapshot_hash"], "cohort_hash": digest(cohort),
            "input_hash": preview["input_hash"], "config_hash": preview["config_hash"],
            "reference_count": len((reference if reference is not None else snapshot)["members"]), "cohort_count": len(results),
            "coverage": coverage, "rows": results, **scope}


def peer_inventory(inventory, *, all_sectors=False):
    """Counts-only preflight from Main's private, dated issuer inventory; no fetching."""
    from .sector_qgv import day
    day(inventory["valuation_date"])
    if not inventory["universe_id"] or not inventory["universe_version"]:
        raise ValueError("FINANCE_INVENTORY_POPULATION")
    groups = {}
    seen = set()
    unresolved = 0
    sic_outcomes = Counter()
    pending = Counter()
    endpoints = ("companyfacts", "submissions")
    pending_requests = Counter(dict.fromkeys(endpoints, 0))
    partial = Counter()
    annual_notes = duplicates = 0
    documents = set()
    notes_unscoped = 0
    for row in inventory["issuers"]:
        issuer = row["issuer_id"]
        if not issuer or issuer in seen:
            raise ValueError("FINANCE_INVENTORY_DUPLICATE_OR_MISSING_ISSUER")
        seen.add(issuer)
        if all_sectors:
            notes = row["annual_notes_needed"]
            extra = row.get("representative_duplicates", 0)
            if type(notes) is not bool or type(extra) is not int or extra < 0:
                raise ValueError("ISSUER_INVENTORY_COUNTS_INVALID")
            annual_notes += notes
            docs = row.get("annual_document_ids", [])
            if not isinstance(docs, list) or any(not isinstance(x, str) or not x for x in docs):
                raise ValueError("ANNUAL_DOCUMENT_IDS_INVALID")
            if docs and not notes:
                raise ValueError("ANNUAL_DOCUMENT_REVIEW_NOT_REQUIRED")
            documents.update((issuer, doc) for doc in docs)
            notes_unscoped += int(notes and not docs)
            duplicates += extra
            outcome = row["sic_first_pass"]
            if outcome not in ("EXACT_SECTOR_AND_TEMPLATE", "SECTOR_ONLY", "AMBIGUOUS",
                               "UNREVIEWED_SIC", "SIC_MISSING", "EVIDENCE_CONFLICT"):
                raise ValueError("SIC_FIRST_PASS_REQUIRED")
            sic_outcomes[outcome] += 1
            if any(type(row["endpoint_usable"][e]) is not bool for e in ("companyfacts", "submissions")):
                raise ValueError("FINANCE_ENDPOINT_INVENTORY_REQUIRED")
        if row["template_status"] != "CONFIRMED" or (all_sectors and row.get("sector_id") is None):
            unresolved += 1
            if all_sectors:
                reason = row["assignment_reason"]
                if reason not in ("TEMPLATE_UNCONFIRMED", "TEMPLATE_NOT_DEFINED", "SECTOR_UNCONFIRMED",
                                  "PRIMARY_ACTIVITY_MIXED", "SOURCE_MISSING", "EVIDENCE_CONFLICT"):
                    raise ValueError("ASSIGNMENT_REASON_REQUIRED")
                partial[(row.get("sector_id") or "UNASSIGNED", reason)] += 1
                pending[reason] += 1
                pending_requests.update(e for e, usable in row["endpoint_usable"].items()
                                        if e in ("companyfacts", "submissions") and not usable)
            continue
        sector, template = row["sector_id"], row["accounting_template"]
        if all_sectors and (sector not in SECTORS or template not in TEMPLATES):
            raise ValueError("UNKNOWN_SECTOR_OR_TEMPLATE")
        if not all_sectors and template not in (*FINANCIAL, "ASSET_MANAGER"):
            continue
        key = (sector, template)
        if key not in groups:
            model = preset(default_config(), sector, template)
            factors = [v for v, w in effective_weights(model).items() if w]
            groups[key] = {"sector_id": sector, "accounting_template": template, "issuers": 0,
                           "held_valid": {v: 0 for v in factors},
                           "requests": {"companyfacts": 0, "submissions": 0}}
        group = groups[key]
        if all_sectors and (not isinstance(row["valid_factors"], list)
                            or set(row["valid_factors"]) - CATALOG.keys()):
            raise ValueError("INVALID_FACTOR_INVENTORY")
        group["issuers"] += 1
        for factor in group["held_valid"]:
            if factor in row["valid_factors"]:
                group["held_valid"][factor] += 1
        for endpoint in group["requests"]:
            flag = row["endpoint_usable"][endpoint]
            if type(flag) is not bool:
                raise ValueError("FINANCE_ENDPOINT_INVENTORY_REQUIRED")
            group["requests"][endpoint] += int(not flag)
    report = {"universe_id": inventory["universe_id"], "universe_version": inventory["universe_version"],
            "valuation_date": inventory["valuation_date"], "inventory_sha256": digest(inventory),
            "unresolved_type_issuers": unresolved, "groups": [groups[key] for key in sorted(groups)]}
    if all_sectors:
        for group in groups.values():
            group["reusable"] = {e: group["issuers"] - group["requests"][e] for e in endpoints}
        report.update(issuer_count=len(seen), sic_first_pass=dict(sic_outcomes),
                      unassigned_by_reason=dict(pending), unassigned_requests=dict(pending_requests),
                      unassigned_by_sector=[dict(sector_id=key[0], reason=key[1], issuers=n)
                                            for key, n in sorted(partial.items())],
                      annual_notes_issuers=annual_notes, annual_notes_reads_identified=len(documents),
                      annual_notes_issuers_without_document=notes_unscoped, representative_duplicates=duplicates,
                      operation="ESTIMATE_ONLY")
    return report
