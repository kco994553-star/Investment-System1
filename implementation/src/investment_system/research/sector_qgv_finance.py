"""Offline book-model finance cohort, scored against the full frozen universe."""
from collections import Counter

from .sector_qgv import default_config, digest, effective_weights, preset, preview_qgv
from .sector_qgv_registry import FINANCIAL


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


def financial_cohort(snapshot, cohort, request_id, *, expected_count):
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
    return {"schema_version": "sector-qgv-finance/1", "model_version": preview["model_version"],
            "valuation_date": preview["valuation_date"], "as_of": preview["as_of"],
            "snapshot_hash": cohort["snapshot_hash"], "cohort_hash": digest(cohort),
            "input_hash": preview["input_hash"], "config_hash": preview["config_hash"],
            "reference_count": len(snapshot["members"]), "cohort_count": len(results),
            "coverage": coverage, "rows": results}
