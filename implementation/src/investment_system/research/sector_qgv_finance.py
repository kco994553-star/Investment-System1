"""Offline book-model finance cohort, scored against the full frozen universe."""
from collections import Counter, defaultdict
from bisect import bisect_left, bisect_right

from .sector_qgv import MIN_SAMPLE, aggregate, default_config, digest, effective_weights, preset, preview_qgv
from .sector_qgv_registry import CATALOG, FINANCIAL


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


def _market_pools(reference, contract, target, request_id):
    identity = {key: reference[key] for key in ("universe_id", "universe_version", "valuation_date", "as_of")}
    if (contract != dict(identity, sha256=digest(reference))
            or reference["valuation_date"] != target["valuation_date"]
            or reference["as_of"] != target["as_of"]
            or reference["universe_id"] == target["universe_id"]):
        raise ValueError("FINANCE_REFERENCE_PIN_MISMATCH")
    verified = [row if row.get("template_status") == "CONFIRMED" else dict(row, mapping=None)
                for row in reference["rows"]]
    checked = preview_qgv(default_config(), dict(reference, rows=verified), request_id)
    pools = defaultdict(list)
    for row in checked["result_rows"]:
        if row["accounting_template"] not in (*FINANCIAL, "ASSET_MANAGER"):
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


def financial_cohort(snapshot, cohort, request_id, *, expected_count, reference=None, reference_contract=None):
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
    reasons = {}
    for key, entry in bindings.items():
        row = records.get(key)
        if row is None or any(not entry.get(k) or entry[k] != row.get(k)
                              for k in ("issuer_id", "security_id")):
            raise ValueError("FINANCE_IDENTITY_MISMATCH")
        template = entry["accounting_template"]
        if template is None:
            if entry.get("reason") not in ("TYPE_UNCONFIRMED", "TYPE_EVIDENCE_MISSING",
                                           "TYPE_EVIDENCE_EXPIRED", "TYPE_CONFLICT"):
                raise ValueError("FINANCE_NULL_REASON_REQUIRED")
            reasons[key] = entry["reason"]
        elif (template not in (*FINANCIAL, "ASSET_MANAGER")
              or row.get("accounting_template") != template
              or not entry.get("evidence_refs")):
            raise ValueError("FINANCE_TEMPLATE_MISMATCH")

    rows = [dict(row, mapping=None) if row["company_id"] in reasons else row
            for row in snapshot["rows"]]
    config = default_config()
    preview = preview_qgv(config, dict(snapshot, rows=rows), request_id)
    if (reference is None) != (reference_contract is None):
        raise ValueError("FINANCE_REFERENCE_PAIR_REQUIRED")
    if reference is not None:
        if (cohort.get("display_members_sha256") != digest(sorted(snapshot["members"]))
                or cohort.get("display_financial_count") != len(bindings)):
            raise ValueError("FINANCE_DISPLAY_POPULATION_MISMATCH")
        pools = _market_pools(reference, reference_contract, snapshot, request_id)
        displayed = [r for r in preview["result_rows"] if r["company_id"] in bindings]
        for r in displayed:
            _against_market(r, records[r["company_id"]], pools, config, snapshot["valuation_date"])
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
        coverage[axis] = {"valid": len(results) - missing, "missing": missing,
                          "primary_reasons": dict(primary), "diagnostics": dict(diagnostics)}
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
            "coverage": coverage, "rows": results}


def peer_inventory(inventory):
    """Counts-only preflight from Main's private, dated issuer inventory; no fetching."""
    from .sector_qgv import day
    day(inventory["valuation_date"])
    if not inventory["universe_id"] or not inventory["universe_version"]:
        raise ValueError("FINANCE_INVENTORY_POPULATION")
    groups = {}
    seen = set()
    unresolved = 0
    for row in inventory["issuers"]:
        issuer = row["issuer_id"]
        if not issuer or issuer in seen:
            raise ValueError("FINANCE_INVENTORY_DUPLICATE_OR_MISSING_ISSUER")
        seen.add(issuer)
        if row["template_status"] != "CONFIRMED":
            unresolved += 1
            continue
        sector, template = row["sector_id"], row["accounting_template"]
        if template not in (*FINANCIAL, "ASSET_MANAGER"):
            continue
        key = (sector, template)
        if key not in groups:
            model = preset(default_config(), sector, template)
            factors = [v for v, w in effective_weights(model).items() if w]
            groups[key] = {"sector_id": sector, "accounting_template": template, "issuers": 0,
                           "held_valid": {v: 0 for v in factors},
                           "requests": {"companyfacts": 0, "submissions": 0}}
        group = groups[key]
        group["issuers"] += 1
        for factor in group["held_valid"]:
            if factor in row["valid_factors"]:
                group["held_valid"][factor] += 1
        for endpoint in group["requests"]:
            flag = row["endpoint_usable"][endpoint]
            if type(flag) is not bool:
                raise ValueError("FINANCE_ENDPOINT_INVENTORY_REQUIRED")
            group["requests"][endpoint] += int(not flag)
    return {"universe_id": inventory["universe_id"], "universe_version": inventory["universe_version"],
            "valuation_date": inventory["valuation_date"], "inventory_sha256": digest(inventory),
            "unresolved_type_issuers": unresolved, "groups": [groups[key] for key in sorted(groups)]}
