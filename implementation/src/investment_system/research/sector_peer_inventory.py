"""Offline counts for dated SEC inventory. No retrieval, scoring or publication."""
import hashlib
import json
from datetime import timezone

from investment_system.qgv import v2_factors
from .sector_qgv import VALID, calculate_factor, default_config, effective_weights, preset, timestamp
from .sector_qgv_classification import SIC_RULES, UNRESOLVED
from .sector_qgv_held import _components


def _cik(value):
    text = str(value)
    if not text.isascii() or not text.isdigit() or not 1 <= len(text) <= 10 or not int(text):
        raise ValueError("INVALID_CIK")
    return text.zfill(10)


def _held(source, issuer, cutoff):
    if source is None:
        return None
    body = source["body"]
    if hashlib.sha256(body).hexdigest() != source["sha256"]:
        raise ValueError("SOURCE_HASH_MISMATCH")
    if type(source["reusable"]) is not bool:
        raise ValueError("ENDPOINT_REUSE_STATUS_REQUIRED")
    if not source["reusable"] or timestamp(source["acquired_at"]) > cutoff:
        return None
    payload = json.loads(body)
    if _cik(payload["cik"]) != issuer:
        raise ValueError("ISSUER_MISMATCH")
    return payload


# Exact, previously catalogued primary activities from common-subindustry/3
# (PR #637, a230f4e4). Financial subindustries alone do not prove a template.
REVIEWED_GENERAL = {
    "CONSUMER_DISCRETIONARY": "2273 3100 3524 3716 5810",
    "CONSUMER_STAPLES": "2033 2070 2842",
    "ENERGY": "1321 4610 4922",
    "HEALTH_CARE": "8051 8093",
    "INDUSTRIALS": "3420 3430 3440 3490 3822 3824 3480 4955 5063 5070 7381",
    "INFORMATION_TECHNOLOGY": "3578 3579 3663 3669 5045 5065 7377",
    "MATERIALS": "2851 5160 2430 2673 3290 3317 5051",
    "UTILITIES": "4952",
}
NEW_EXACT_SECTORS = {sic: sector for sector, codes in REVIEWED_GENERAL.items() for sic in codes.split()}
PRIMARY_ACTIVITY = {
    ("6798", "EQUITY_REIT_PROPERTY_OPERATIONS"): "EQUITY_REIT",
    ("6798", "MORTGAGE_REIT_FINANCING"): "MORTGAGE_REIT",
    ("6282", "CLIENT_ASSET_MANAGEMENT_FEES"): "ASSET_MANAGER",
}


def reviewed_template(review, issuer, sic, cutoff):
    """Bind a previously reviewed primary-business decision to its issuer and SEC source."""
    if review is None:
        return None
    decision = _held(review["decision"], issuer, cutoff)
    if decision is None or decision.get("status") != "CONFIRMED":
        return None
    source = review["sec_document"]
    actual = hashlib.sha256(source["body"]).hexdigest()
    if (not source["body"] or actual != decision.get("source_sha256") or actual != source["sha256"]
            or _cik(source["cik"]) != issuer or decision["sic"] != sic
            or source["accession"] != decision["accession"] or not source["accession"]
            or timestamp(source["available_at"]) > timestamp(review["decision"]["acquired_at"])):
        raise ValueError("PRIMARY_ACTIVITY_EVIDENCE_MISMATCH")
    for field in ("reviewer", "locator"):
        value = decision.get(field)
        if not isinstance(value, str) or not value.strip():
            raise ValueError("PRIMARY_ACTIVITY_REVIEW_REQUIRED")
    if decision.get("valid_until") and cutoff >= timestamp(decision["valid_until"]):
        return None
    return PRIMARY_ACTIVITY.get((sic, decision.get("primary_activity")))


def sic_review_queue(histogram):
    """Counts-only scheduling from the private candidate intersection."""
    if type(histogram["unreviewed_issuers"]) is not int or histogram["unreviewed_issuers"] < 0:
        raise ValueError("INVALID_SIC_HISTOGRAM")
    counts = {}
    for row in histogram["codes"]:
        code, count = row["sic"], row["issuers"]
        if (not isinstance(code, str) or len(code) != 4 or not code.isascii() or not code.isdigit()
                or type(count) is not int or count <= 0 or code in counts):
            raise ValueError("INVALID_SIC_HISTOGRAM")
        counts[code] = count
    if sum(counts.values()) != histogram["unreviewed_issuers"]:
        raise ValueError("SIC_HISTOGRAM_TOTAL_MISMATCH")
    return [{"sic": code, "issuers": count, "reviewed_sector": NEW_EXACT_SECTORS.get(code)}
            for code, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))]


def sic_review_counts(histogram, outcomes, histogram_sha256):
    """Reconcile the same formerly unreviewed issuers from two counts-only receipts."""
    if not isinstance(outcomes, dict) or outcomes.get("histogram_sha256") != histogram_sha256:
        raise ValueError("SIC_REVIEW_BASELINE_MISMATCH")
    queue = sic_review_queue(histogram)
    rows = outcomes.get("codes")
    if not isinstance(rows, list):
        raise ValueError("SIC_REVIEW_CODE_SET_MISMATCH")
    by_code = {}
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("sic"), str) or row["sic"] in by_code:
            raise ValueError("SIC_REVIEW_CODE_SET_MISMATCH")
        by_code[row["sic"]] = row
    if by_code.keys() != {row["sic"] for row in queue}:
        raise ValueError("SIC_REVIEW_CODE_SET_MISMATCH")
    counts = {group: {"issuers": 0, "newly_confirmed": 0, "pending": 0}
              for group in ("pre_reviewed_codes", "other_codes")}
    for row in queue:
        result = by_code[row["sic"]]
        confirmed, pending = result.get("newly_confirmed"), result.get("pending")
        if (type(confirmed) is not int or type(pending) is not int or min(confirmed, pending) < 0
                or confirmed + pending != row["issuers"]):
            raise ValueError("SIC_REVIEW_OUTCOME_MISMATCH")
        group = counts["pre_reviewed_codes" if row["reviewed_sector"] else "other_codes"]
        group["issuers"] += row["issuers"]
        group["newly_confirmed"] += confirmed
        group["pending"] += pending
    return {**counts, "unreviewed_issuers": sum(group["issuers"] for group in counts.values())}


def issuer_inventory(sic_row, companyfacts, submissions, as_of, *, activity_review=None):
    """Prior inventory callers receive only the original derived row."""
    row, _ = issuer_research_inputs(sic_row, companyfacts, submissions, as_of, activity_review=activity_review)
    return row


def issuer_research_inputs(sic_row, companyfacts, submissions, as_of, *, activity_review=None):
    """One frozen SIC observation plus optional dated, hash-checked endpoint bytes."""
    cutoff = timestamp(as_of).astimezone(timezone.utc)
    issuer = _cik(sic_row["cik"])
    sic = str(sic_row.get("sic") or "") if timestamp(sic_row["observed_at"]) <= cutoff else ""
    facts = _held(companyfacts, issuer, cutoff)
    sub = _held(submissions, issuer, cutoff)
    rule = SIC_RULES.get(sic)
    sector = template = None
    if sub and sic and sub.get("sic") and str(sub["sic"]) != sic:
        outcome, reason = "EVIDENCE_CONFLICT", "EVIDENCE_CONFLICT"
    elif rule:
        sector, template = rule["sector_id"], rule["accounting_template"]
        outcome, reason = "EXACT_SECTOR_AND_TEMPLATE", None
    elif sic in NEW_EXACT_SECTORS:
        sector, template = NEW_EXACT_SECTORS[sic], "GENERAL"
        outcome, reason = "EXACT_SECTOR_AND_TEMPLATE", None
    elif sic == "6411":
        sector = "FINANCIALS"
        outcome, reason = "SECTOR_ONLY", "TEMPLATE_NOT_DEFINED"
    elif sic in UNRESOLVED:
        outcome, reason = "AMBIGUOUS", "PRIMARY_ACTIVITY_MIXED"
    elif sic:
        outcome, reason = "UNREVIEWED_SIC", "TEMPLATE_UNCONFIRMED"
    else:
        outcome, reason = "SIC_MISSING", "SOURCE_MISSING"

    if outcome == "AMBIGUOUS" and activity_review is not None:
        template = reviewed_template(activity_review, issuer, sic, cutoff)
        if template:
            sector, reason = "FINANCIALS", None

    row = dict(issuer_id=issuer, sector_id=sector, accounting_template=template,
               template_status="CONFIRMED" if template else "PENDING", sic_first_pass=outcome,
               assignment_reason=reason, annual_notes_needed=bool(reason),
               endpoint_usable={"companyfacts": facts is not None, "submissions": sub is not None},
               valid_factors=[], factor_status={}, reasons=[reason] if reason else [])
    if not template:
        return row, {}
    weights = effective_weights(preset(default_config(), sector, template))
    variants = sorted(v for v, w in weights.items() if w)
    if facts is None:
        row["factor_status"] = dict.fromkeys(variants, "COMPANYFACTS_UNAVAILABLE")
        row["reasons"].append("COMPANYFACTS_UNAVAILABLE")
        return row, {}
    observed = timestamp(companyfacts["acquired_at"]).astimezone(timezone.utc)
    profile, year, _, _, _ = v2_factors.compute(facts, sic=sic, cutoff=observed.date())
    record = dict(cik=issuer, acquired_at=observed.isoformat(), fiscal_year_end=year,
                  profile=profile, sic=sic, state="LIVE")
    fields, _ = _components(facts, record, "sha256:" + companyfacts["sha256"],
                            common_capital=template in ("BANK", "BROKER", "INSURANCE", "MORTGAGE_REIT"))
    ctx = dict(as_of=as_of, valuation_date=cutoff.date().isoformat(), issuer_id=issuer,
               security_id=None, accounting_template=template)
    observations = {}
    for variant in variants:
        observation = calculate_factor(variant, fields, ctx)
        observations[variant] = observation
        status = observation["status"]
        row["factor_status"][variant] = status
        if status in VALID:
            row["valid_factors"].append(variant)
    if not year:
        row["reasons"].append("FISCAL_ANCHOR_UNAVAILABLE")
    return row, observations
