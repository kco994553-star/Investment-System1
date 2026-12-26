"""Offline candidate macro-economy-position/1 on immutable public evidence vintages."""
from __future__ import annotations

import calendar
import hashlib
import json
from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta
from fractions import Fraction

from . import evidence_lines as evidence
from . import evidence_sources as catalog

VERSION = "macro-economy-position/1-draft"
PHASES = {(False, True): "회복", (True, True): "확장", (True, False): "둔화", (False, False): "침체"}


@dataclass(frozen=True)
class Vintage:
    """Receipt from the public archive. available_at is the first verified publication time."""
    available_at: str
    sha256: str
    content: bytes


def months_before(moment, offset):
    index = moment.year * 12 + moment.month - 1 - offset
    year, month0 = divmod(index, 12)
    return moment.replace(year=year, month=month0 + 1,
                          day=min(moment.day, calendar.monthrange(year, month0 + 1)[1]))


def _indicator(view, series, cutoff):
    identity = view["id"]
    source = view["source"]
    if (identity == "E01" or source["publication"] != "PUBLIC" or
            source["license_class"] != "FREE_OFFICIAL" or not source["terms_checked_on"] or
            source["terms_checked_on"] > cutoff.date().isoformat()):
        return None, "RIGHTS_UNVERIFIED"
    if identity in ("E39", "E40"):
        return None, "CONTEXT_ONLY" if view["state"] == "LIVE" else view["reason"]
    row = series[view["series"][0]]
    if row["state"] != "LIVE" or not row["obs"]:
        return None, row["reason"] or "NO_OBSERVATIONS"
    if not row["acquired_at"] or evidence.parse_iso(row["acquired_at"]) > cutoff:
        return None, "ACQUISITION_TIME_INVALID"
    frequency = row["frequency"]
    last_period = row["obs"][-1][0]
    age = cutoff - evidence.period_end(last_period, frequency)
    if row["delayed"] or age > evidence.STALE_PERIODS[frequency] + evidence.PUBLICATION_LAG[frequency]:
        return None, "STALE"
    states = evidence.rule_states(identity, row["obs"], frequency)
    if not states or states[-1][0] != last_period or states[-1][1] is None:
        return None, "INSUFFICIENT_HISTORY"
    state = states[-1][1]
    value = {"up": 1, "down": -1, "clear": 0}[state]
    return (-value if identity in ("E14", "E36") else value), None


def _vintage_at(archive, cutoff):
    eligible = [item for item in archive if evidence.parse_iso(item.available_at) <= cutoff]
    if not eligible:
        return None, "NO_PUBLIC_VINTAGE"
    timestamp = max(evidence.parse_iso(item.available_at) for item in eligible)
    latest = [item for item in eligible if evidence.parse_iso(item.available_at) == timestamp]
    if len({item.sha256 for item in latest}) != 1:
        return None, "CONFLICTING_VINTAGES"
    if any(hashlib.sha256(v.content).hexdigest() != v.sha256 for v in latest):
        return None, "DIGEST_MISMATCH"
    item = latest[0]
    try:
        payload = evidence.require_macro_evidence(json.loads(item.content))
        generated = evidence.parse_iso(payload["generated_at"])
        if generated > timestamp:
            return None, "PUBLICATION_TIME_INVALID"
        if cutoff - generated > timedelta(days=7):
            return None, "STALE_SNAPSHOT"
        values = {view["id"]: _indicator(view, payload["series"], cutoff) for view in payload["indicators"]}
    except (ValueError, KeyError, TypeError, OverflowError):
        return None, "INVALID_SNAPSHOT"
    return {"hash": item.sha256, "available_at": evidence.iso(timestamp), "indicators": values}, None


def _phase(level, direction):
    if not level or not direction:
        return None, None, "AXIS_TIE"
    phase = PHASES[level > 0, direction > 0]
    progress = (abs(level) if (level > 0) == (direction > 0) else abs(direction)) / (abs(level) + abs(direction))
    return phase, ("초입" if progress < Fraction(1, 3) else "중반" if progress < Fraction(2, 3) else "후반"), None


def _position(current, previous, cutoff, comparison):
    out = {"cutoff": evidence.iso(cutoff), "comparison_cutoff": evidence.iso(comparison),
           "phase": None, "stage": None, "level": None, "direction": None, "families": [],
           "evidence": [], "vintages": [], "reason": None}
    for vintage, reason in (current, previous):
        out["vintages"].append({k: vintage[k] for k in ("hash", "available_at")} if vintage else {"reason": reason})
    if not current[0] or not previous[0]:
        out["reason"] = current[1] or previous[1]
        return out
    families = defaultdict(list)
    for identity in catalog.INDICATOR_IDS:
        now, now_reason = current[0]["indicators"][identity]
        before, before_reason = previous[0]["indicators"][identity]
        out["evidence"].append({"id": identity, "current": now, "previous": before,
                                "current_reason": now_reason, "previous_reason": before_reason})
        if now is not None and before is not None:
            families[catalog.BY_ID[identity]["family"]].append((now, before))
    out["families"] = sorted(families)
    if len(families) < 5 or "PO" not in families or not ({"LU", "LD"} & families.keys()):
        out["reason"] = "INSUFFICIENT_COMMON_FAMILIES"
        return out
    def breadth(index):
        total = Fraction()
        for members in families.values():
            total += Fraction(sum(pair[index] for pair in members), len(members))
        return total / len(families)

    level = breadth(0)
    direction = (level - breadth(1)) / 2
    out.update(level=float(level), direction=float(direction))
    out["phase"], out["stage"], out["reason"] = _phase(level, direction)
    return out


def economy_positions(archive: list[Vintage], as_of: str) -> dict:
    """Produce research candidates. Only public, byte-pinned snapshots published by each cutoff qualify."""
    now = evidence.parse_iso(as_of)
    points = []
    for offset in (0, 3, 6, 12):
        cutoff = months_before(now, offset)
        comparison = months_before(cutoff, 3)
        points.append(_position(_vintage_at(archive, cutoff), _vintage_at(archive, comparison), cutoff, comparison))
    return {"version": VERSION, "status": "CANDIDATE", "official": False, "as_of": as_of, "points": points}


def confirmed_economy(archive, monthly_cutoffs):
    """Evaluate the issued monthly decisions in order, with each month's own as-of archive."""
    confirmed = pending = last_month = None
    streak = 0
    rows = []
    for cutoff in monthly_cutoffs:
        moment = evidence.parse_iso(cutoff)
        month = moment.year * 12 + moment.month
        if last_month is not None and month <= last_month:
            raise ValueError("monthly cutoffs must increase by calendar month")
        if last_month is not None and month != last_month + 1:
            pending, streak = None, 0
        last_month = month
        point = _position(_vintage_at(archive, moment), _vintage_at(archive, months_before(moment, 3)),
                          moment, months_before(moment, 3))
        phase = point["phase"]
        if phase is None or phase == confirmed:
            pending, streak = None, 0
        else:
            streak = streak + 1 if phase == pending else 1
            pending = phase
            if streak == 2:
                confirmed, pending, streak = phase, None, 0
        rows.append({"as_of": cutoff, "provisional": phase, "confirmed": confirmed,
                     "pending_months": streak, "reason": point["reason"]})
    return rows
