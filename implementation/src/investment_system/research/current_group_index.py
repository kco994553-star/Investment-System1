"""Private display-only index, rebalanced equally across available issuer pairs."""
from decimal import Context, Decimal, ROUND_HALF_EVEN, localcontext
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
    return _index(history, representatives, composition_date, known_at, sessions, closes, close_basis, screen=False)


PACK_COLUMNS = ["scope", "scope_id", "base_day", "day", "level", "daily_return_pct", "up_count",
                "evaluable_count", "member_count", "ma5", "ma20"]


def screen_group_index(history, representatives, composition_date, known_at, sessions, closes, *, close_basis):
    """Produce the current-composition index table for the last 60 supplied trading sessions."""
    if list(sessions) != sorted(set(sessions)):
        raise ValueError("INDEX_BASIS_OR_CALENDAR")
    # Decimal strings are part of the revision digest. Preserve the original
    # Python defaults even when a caller uses a different arithmetic context.
    with localcontext(Context(prec=28, rounding=ROUND_HALF_EVEN)):
        return _index(history, representatives, composition_date, known_at, sessions[-60:],
                      closes, close_basis, screen=True)


def _decimal(value):
    if value is None:
        return None
    integer, _, fraction = format(Decimal(str(value)), "f").partition(".")
    fraction = fraction.rstrip("0")
    return integer + "." + fraction if fraction else integer


def composition_digest(history, representatives, composition_date, selection):
    membership = {listing: [row["sector_id"], row["industry_id"]] if row else [None, None]
                  for listing, row in selection.items()}
    return digest({"as_of": composition_date, "representatives": representatives,
                   "classification": digest(history), "membership": membership})


def _index(history, representatives, composition_date, known_at, sessions, closes, close_basis, *, screen):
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
    if screen and securities:
        groups[("market", "*")] = securities
    rows = []
    for (kind, group), members in sorted(groups.items()):
        members.sort()
        base = anchor = level = None
        anchor_prices = {}
        levels = []
        for i, session in enumerate(sessions):
            prices = {k: closes.get(k, {}).get(session) for k in members}
            available = {k: p for k, p in prices.items() if p is not None}
            if any(type(p) not in (float, int) or not isfinite(p) or p <= 0 for p in available.values()):
                raise ValueError("INDEX_CLOSE_INVALID")
            if screen:
                available = {k: Decimal(str(p)) for k, p in available.items()}
            paired = sorted(available.keys() & anchor_prices.keys())
            value = daily = None
            previous = anchor
            if base is None and available:
                base = session
                value = Decimal(100) if screen else 100.0
            elif paired:
                change = sum(available[k] / anchor_prices[k] - 1 for k in paired) / len(paired)
                value = level * (1 + change)
                if anchor == sessions[i - 1]:
                    daily = change
            if screen:
                if base is None:
                    continue
                if value is None:
                    levels.clear()
                else:
                    levels.append(value)
                means = [_decimal(sum(levels[-n:]) / n) if len(levels) >= n else None for n in (5, 20)]
                up = evaluable = None
                if daily is not None:
                    evaluable = len(paired)
                    up = sum(available[k] > anchor_prices[k] for k in paired)
                elif session != base:
                    up = evaluable = 0
                scope = {"market": "market", "sector_id": "sector", "industry_id": "industry"}[kind]
                percent = daily * 100 if daily is not None else None
                rows.append([scope, group, base, session, _decimal(value), _decimal(percent), up,
                             evaluable, len(members), *means])
            else:
                rows.append([kind, group, session, value, daily, len(members), len(available),
                             len(paired), previous, base])
            if value is not None:
                anchor, level, anchor_prices = session, value, available
    composition = composition_digest(history, representatives, composition_date, selection)
    payload = {"method_version": METHOD, "use": "DISPLAY_INDEX_ONLY", "composition_as_of": composition_date,
               "composition_sha256": composition, "display_label": LABEL, "close_basis": close_basis,
               "columns": (PACK_COLUMNS if screen else COLUMNS).copy(), "rows": rows}
    return dict(payload, series_revision=digest(payload))
