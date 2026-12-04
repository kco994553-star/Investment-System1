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


def issuer_inventory(sic_row, companyfacts, submissions, as_of):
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
    elif sic == "6411":
        sector = "FINANCIALS"
        outcome, reason = "SECTOR_ONLY", "TEMPLATE_NOT_DEFINED"
    elif sic in UNRESOLVED:
        outcome, reason = "AMBIGUOUS", "PRIMARY_ACTIVITY_MIXED"
    elif sic:
        outcome, reason = "UNREVIEWED_SIC", "TEMPLATE_UNCONFIRMED"
    else:
        outcome, reason = "SIC_MISSING", "SOURCE_MISSING"

    row = dict(issuer_id=issuer, sector_id=sector, accounting_template=template,
               template_status="CONFIRMED" if template else "PENDING", sic_first_pass=outcome,
               assignment_reason=reason, annual_notes_needed=bool(reason),
               endpoint_usable={"companyfacts": facts is not None, "submissions": sub is not None},
               valid_factors=[], factor_status={}, reasons=[reason] if reason else [])
    if not template:
        return row
    weights = effective_weights(preset(default_config(), sector, template))
    variants = sorted(v for v, w in weights.items() if w)
    if facts is None:
        row["factor_status"] = dict.fromkeys(variants, "COMPANYFACTS_UNAVAILABLE")
        row["reasons"].append("COMPANYFACTS_UNAVAILABLE")
        return row
    observed = timestamp(companyfacts["acquired_at"]).astimezone(timezone.utc)
    profile, year, _, _, _ = v2_factors.compute(facts, sic=sic, cutoff=observed.date())
    record = dict(cik=issuer, acquired_at=observed.isoformat(), fiscal_year_end=year,
                  profile=profile, sic=sic, state="LIVE")
    fields, _ = _components(facts, record, "sha256:" + companyfacts["sha256"])
    ctx = dict(as_of=as_of, valuation_date=cutoff.date().isoformat(), issuer_id=issuer,
               security_id=None, accounting_template=template)
    for variant in variants:
        status = calculate_factor(variant, fields, ctx)["status"]
        row["factor_status"][variant] = status
        if status in VALID:
            row["valid_factors"].append(variant)
    if not year:
        row["reasons"].append("FISCAL_ANCHOR_UNAVAILABLE")
    return row
