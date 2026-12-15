"""Publication-safe operating assignments, with half-open UTC date intervals."""
from collections import defaultdict
from datetime import datetime, timezone
import re

from ._core import day, timestamp
from .subindustry_scope import valid_scope

VERSION = "operating-classification/1"
FIELDS = ("company_id", "issuer_id", "status", "sector_id", "industry_id",
          "incorporation_country", "headquarters_country", "confirmed_at", "valid_from", "valid_to", "end_known_at")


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
        known_end = row["end_known_at"]
        if (end is None) != (known_end is None) or (known_end is not None and
                timestamp(known_end).astimezone(timezone.utc).date().isoformat() != end):
            raise ValueError("CLASSIFICATION_END_KNOWLEDGE")
        if end is not None and _date(end) <= start:
            raise ValueError("CLASSIFICATION_INVALID_INTERVAL")
        if not row["company_id"] or not row["issuer_id"]:
            raise ValueError("CLASSIFICATION_IDENTITY_REQUIRED")
        for field in ("incorporation_country", "headquarters_country"):
            if row[field] is not None and not re.fullmatch(r"[A-Z]{2}", row[field]):
                raise ValueError("CLASSIFICATION_COUNTRY_CODE")
        if not valid_scope(row, groups):
            raise ValueError("CLASSIFICATION_SCOPE")
        history[row["company_id"]].append(row)
    for entries in history.values():
        entries.sort(key=lambda row: row["valid_from"])
        for previous, following in zip(entries, entries[1:]):
            if previous["valid_to"] is None or previous["valid_to"] > following["valid_from"]:
                raise ValueError("CLASSIFICATION_OVERLAP")
            if timestamp(previous["end_known_at"]) > timestamp(following["confirmed_at"]):
                raise ValueError("CLASSIFICATION_KNOWLEDGE_OVERLAP")
    return history


def public_history(decisions, groups, *, now=None):
    """Project dated decisions only. A new decision ends its predecessor on that date."""
    rows = []
    clock = timestamp(now) if now else datetime.now(timezone.utc)
    for decision in decisions:
        required = set(FIELDS) - {"valid_from", "valid_to", "end_known_at"}
        if not (required | {"evidence_available_at"}) <= decision.keys():
            raise ValueError("CLASSIFICATION_DECISION_FIELD_MISSING")
        if timestamp(decision["confirmed_at"]) > clock:
            raise ValueError("CLASSIFICATION_FUTURE_CONFIRMATION")
        end_known_at = decision.get("end_known_at")
        if end_known_at is not None and timestamp(end_known_at) > clock:
            raise ValueError("CLASSIFICATION_FUTURE_END")
        # Legacy evaluation-only decisions must be re-reviewed before adoption.
        if decision.get("review_kind") != "OPERATING_CONFIRMATION":
            raise ValueError("OPERATING_CONFIRMATION_REQUIRED")
        if not re.fullmatch(r"[0-9a-f]{64}", decision.get("review_sha256", "")):
            raise ValueError("OPERATING_REVIEW_RECEIPT_REQUIRED")
        if timestamp(decision["evidence_available_at"]) > timestamp(decision["confirmed_at"]):
            raise ValueError("CLASSIFICATION_FUTURE_EVIDENCE")
        row = {field: decision[field] for field in FIELDS if field not in ("valid_from", "valid_to", "end_known_at")}
        row["valid_from"] = timestamp(row["confirmed_at"]).astimezone(timezone.utc).date().isoformat()
        row["valid_to"] = decision.get("valid_to")
        row["end_known_at"] = decision.get("end_known_at")
        rows.append(row)
    rows.sort(key=lambda row: (row["company_id"], row["valid_from"]))
    for previous, following in zip(rows, rows[1:]):
        if previous["company_id"] == following["company_id"] and previous["valid_to"] is None:
            previous["valid_to"] = following["valid_from"]
            previous["end_known_at"] = following["confirmed_at"]
    _index(rows, groups)
    return {"version": VERSION, "groups": sorted(groups), "rows": rows}


def resolve(history, issuance, valuation_date, knowledge_as_of, *, now=None):
    """Return one current row or null for each listing in the requested dated roster."""
    if history["version"] != VERSION:
        raise ValueError("CLASSIFICATION_VERSION")
    target = _date(valuation_date)
    cutoff = timestamp(knowledge_as_of).astimezone(timezone.utc)
    if cutoff > (timestamp(now) if now else datetime.now(timezone.utc)):
        raise ValueError("CLASSIFICATION_FUTURE_CUTOFF")
    if target > cutoff.date():
        raise ValueError("CLASSIFICATION_DATE_AFTER_CUTOFF")
    index = _index(history["rows"], history["groups"])
    result = {}
    reasons = {}
    for listing, issuer in issuance.items():
        entries = index.get(listing, ())
        effective = [r for r in entries if r["valid_from"] <= valuation_date and (
            r["valid_to"] is None or valuation_date < r["valid_to"] or timestamp(r["end_known_at"]) > cutoff)]
        known = [r for r in effective if timestamp(r["confirmed_at"]) <= cutoff]
        row = next((r for r in known if r["issuer_id"] == issuer), None)
        result[listing] = row
        if row is None:
            if not entries:
                reason = "NO_RECORD"
            elif known:
                reason = "ISSUER_CHANGED"
            elif effective:
                reason = "NOT_YET_KNOWN"
            elif valuation_date < entries[0]["valid_from"]:
                reason = "BEFORE_CONFIRM"
            else:
                reason = "GAP"
            reasons[listing] = reason
        elif row["status"] != "ASSIGNED":
            reasons[listing] = row["status"]
    return result, reasons


def as_of(history, issuance, valuation_date, knowledge_as_of, *, now=None):
    return resolve(history, issuance, valuation_date, knowledge_as_of, now=now)[0]
