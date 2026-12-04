"""Private display-only index, rebalanced equally across available issuer pairs."""
from math import isfinite

from ._private_artifacts import digest
from .common_classification import intervals

METHOD = "current-composition-equal-weight/1"
LABEL = "현재 구성 기준 · 과거 구성 변화 미반영"
COLUMNS = ["group_kind", "group_id", "session", "level", "daily_return", "member_count",
           "close_count", "paired_count", "previous_level_date", "base_date"]


def display_index(history, representatives, composition_date, known_at, sessions, closes, *, close_basis):
    """representatives: dated listing -> (issuer, permanent security identifier).

    closes: same-basis session closes by permanent security, with null for absences.
    sessions: complete exchange trading calendar for the requested display window.
    """
    if not close_basis or list(sessions) != sorted(set(sessions)) or any(
            intervals.day(d).isoformat() != d or d > composition_date for d in sessions):
        raise ValueError("INDEX_BASIS_OR_CALENDAR")
    issuers = {k: pair[0] for k, pair in representatives.items()}
    securities = [pair[1] for pair in representatives.values()]
    if (not all(issuers.values()) or not all(securities) or
            len(set(issuers.values())) != len(issuers) or len(set(securities)) != len(securities)):
        raise ValueError("INDEX_ONE_SECURITY_PER_ISSUER")
    selection = intervals.as_of(history, issuers, composition_date, known_at)
    groups = {}
    for listing, row in selection.items():
        if row is None:
            continue
        for field in ("sector_id", "industry_id"):
            if row[field] is not None:
                groups.setdefault((field, row[field]), []).append(representatives[listing][1])
    rows = []
    for (kind, group), members in sorted(groups.items()):
        members.sort()
        base = anchor = level = None
        anchor_prices = {}
        for i, session in enumerate(sessions):
            prices = {k: closes.get(k, {}).get(session) for k in members}
            available = {k: p for k, p in prices.items() if p is not None}
            if any(type(p) not in (float, int) or not isfinite(p) or p <= 0 for p in available.values()):
                raise ValueError("INDEX_CLOSE_INVALID")
            paired = sorted(available.keys() & anchor_prices.keys())
            value = daily = None
            previous = anchor
            if base is None and available:
                base = session
                value = 100.0
            elif paired:
                change = sum(available[k] / anchor_prices[k] - 1 for k in paired) / len(paired)
                value = level * (1 + change)
                if anchor == sessions[i - 1]:
                    daily = change
            rows.append([kind, group, session, value, daily, len(members), len(available),
                         len(paired), previous, base])
            if value is not None:
                anchor, level, anchor_prices = session, value, available
    composition = digest({"as_of": composition_date, "representatives": representatives,
                          "classification": digest(history)})
    payload = {"method_version": METHOD, "use": "DISPLAY_INDEX_ONLY", "composition_as_of": composition_date,
               "composition_sha256": composition, "display_label": LABEL, "close_basis": close_basis,
               "columns": COLUMNS.copy(), "rows": rows}
    return dict(payload, series_revision=digest(payload))
