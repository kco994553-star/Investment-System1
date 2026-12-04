"""Publication-safe operating assignments, with half-open UTC date intervals."""
from collections import defaultdict
from datetime import timezone
import re

from ._core import day, timestamp

VERSION = "operating-classification/1"
FIELDS = ("company_id", "issuer_id", "status", "sector_id", "industry_id",
          "incorporation_country", "headquarters_country", "confirmed_at", "valid_from", "valid_to")


def _date(value):
    parsed = day(value)
    if parsed.isoformat() != value:
        raise ValueError("CLASSIFICATION_DATE_FORMAT")
    return parsed


def _index(rows, groups):
    history = defaultdict(list)
    for row in rows:
        if set(row) != set(FIELDS):
            raise ValueError("CLASSIFICATION_PUBLIC_FIELDS")
        start = _date(row["valid_from"])
        end = row["valid_to"]
        if timestamp(row["confirmed_at"]).astimezone(timezone.utc).date() != start:
            raise ValueError("CLASSIFICATION_CONFIRMATION_DATE")
        if end is not None and _date(end) <= start:
            raise ValueError("CLASSIFICATION_INVALID_INTERVAL")
        if not row["company_id"] or not row["issuer_id"]:
            raise ValueError("CLASSIFICATION_IDENTITY_REQUIRED")
        for field in ("incorporation_country", "headquarters_country"):
            if row[field] is not None and not re.fullmatch(r"[A-Z]{2}", row[field]):
                raise ValueError("CLASSIFICATION_COUNTRY_CODE")
        sector, industry = row["sector_id"], row["industry_id"]
        status = row["status"]
        if not ((status == "ASSIGNED" and sector and industry in groups)
                or (status == "UNKNOWN" and industry is None)
                or (status in ("PENDING_REVIEW", "NOT_APPLICABLE", "CONFLICT")
                    and sector is None and industry is None)):
            raise ValueError("CLASSIFICATION_SCOPE")
        history[row["company_id"]].append(row)
    for entries in history.values():
        entries.sort(key=lambda row: row["valid_from"])
        for previous, following in zip(entries, entries[1:]):
            if previous["valid_to"] is None or previous["valid_to"] > following["valid_from"]:
                raise ValueError("CLASSIFICATION_OVERLAP")
    return history


def public_history(decisions, groups):
    """Project dated decisions only. A new decision ends its predecessor on that date."""
    rows = []
    for decision in decisions:
        # Legacy evaluation-only decisions must be re-reviewed before adoption.
        if decision.get("review_kind") != "OPERATING_CONFIRMATION":
            raise ValueError("OPERATING_CONFIRMATION_REQUIRED")
        if not re.fullmatch(r"[0-9a-f]{64}", decision.get("review_sha256", "")):
            raise ValueError("OPERATING_REVIEW_RECEIPT_REQUIRED")
        if timestamp(decision["evidence_available_at"]) > timestamp(decision["confirmed_at"]):
            raise ValueError("CLASSIFICATION_FUTURE_EVIDENCE")
        row = {field: decision[field] for field in FIELDS if field not in ("valid_from", "valid_to")}
        row["valid_from"] = timestamp(row["confirmed_at"]).astimezone(timezone.utc).date().isoformat()
        row["valid_to"] = decision.get("valid_to")
        rows.append(row)
    rows.sort(key=lambda row: (row["company_id"], row["valid_from"]))
    for previous, following in zip(rows, rows[1:]):
        if previous["company_id"] == following["company_id"] and previous["valid_to"] is None:
            previous["valid_to"] = following["valid_from"]
    _index(rows, groups)
    return {"version": VERSION, "groups": sorted(groups), "rows": rows}


def as_of(history, issuance, valuation_date, knowledge_as_of):
    """Return one current row or null for each listing in the requested dated roster."""
    if history["version"] != VERSION:
        raise ValueError("CLASSIFICATION_VERSION")
    target = _date(valuation_date)
    cutoff = timestamp(knowledge_as_of).astimezone(timezone.utc)
    if target > cutoff.date():
        raise ValueError("CLASSIFICATION_DATE_AFTER_CUTOFF")
    index = _index(history["rows"], history["groups"])
    result = {}
    for listing, issuer in issuance.items():
        result[listing] = next((r for r in index.get(listing, ())
                                if r["issuer_id"] == issuer and r["valid_from"] <= valuation_date
                                and (r["valid_to"] is None or valuation_date < r["valid_to"])
                                and timestamp(r["confirmed_at"]) <= cutoff), None)
    return result
