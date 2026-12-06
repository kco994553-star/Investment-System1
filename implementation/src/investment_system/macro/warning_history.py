"""Offline, point-in-time research comparison for decisions 96–100."""
from collections import defaultdict
from itertools import groupby
from math import isfinite
from datetime import timedelta
from statistics import mean, median

from . import economy_position as economy
from . import evidence_lines as evidence
from . import evidence_sources as catalog


def month_index(day):
    return evidence.period_index(day[:7], "M")


def monthly_candidates(archive, cutoffs):
    """One complete month-end series. Missing monthly vintages explicitly break a run."""
    histories = {i: {n: [] for n in (1, 2, 3)} for i in catalog.INDICATOR_IDS}
    runs = defaultdict(int)
    previous = None
    for stamp in cutoffs:
        cutoff = evidence.parse_iso(stamp)
        month = month_index(cutoff.date().isoformat())
        if previous is not None and month != previous + 1:
            raise ValueError("PROVIDE_EVERY_MONTH_IN_ORDER")
        if (cutoff + timedelta(days=1)).month == cutoff.month:
            raise ValueError("MONTH_END_REQUIRED")
        previous = month
        point, error = economy._vintage_at(archive, cutoff)
        for indicator, candidates in histories.items():
            value, reason = point["indicators"][indicator] if point else (None, error)
            runs[indicator] = runs[indicator] + 1 if value == -1 else 0
            for n, rows in candidates.items():
                phase = None
                if value is not None:
                    phase = {1: "GOOD", 0: "NORMAL", -1: "WARNING" if runs[indicator] >= n else "CAUTION"}[value]
                rows.append(dict(day=stamp[:10], cutoff=stamp, phase=phase, value=value,
                                 source_hash=point["hash"] if point else None, reason=reason))
    return histories


def activation_summary(rows):
    """Retain observed durations; a run with an unknown left edge is not an onset."""
    out = {}
    for state in ("CAUTION", "WARNING"):
        lengths, starts, completed = [], [], []
        current_is_lower_bound = None
        for active, group in groupby(enumerate(rows), key=lambda pair: pair[1]["phase"] == state):
            if active:
                indices = [i for i, _ in group]
                lengths.append(len(indices))
                first = indices[0]
                known_start = first > 0 and rows[first-1]["phase"] is not None
                after = indices[-1] + 1
                if after == len(rows):
                    current_is_lower_bound = not known_start
                elif known_start and rows[after]["phase"] is not None:
                    completed.append(len(indices))
                if known_start:
                    starts.append(month_index(rows[first]["day"]))
        out[state] = dict(onsets=starts, observed_months=sum(lengths), observed_lengths=lengths,
                          completed_count=len(completed), completed_median=median(completed) if completed else None,
                          completed_mean=mean(completed) if completed else None,
                          current_is_lower_bound=current_is_lower_bound)
    return out


def recession_timing(rows, onset_months, calendar_start, calendar_end, state="WARNING"):
    """Match one observed warning onset per recession within [-24,+6] calendar months."""
    starts = activation_summary(rows)[state]["onsets"]
    observed = {month_index(r["day"]) for r in rows if r["phase"] is not None}
    offsets, nearest_offsets, onset_counts = [], [], []
    eligible = 0
    used = set()
    recessions = sorted(set(onset_months))
    if any(not calendar_start <= r <= calendar_end for r in recessions):
        raise ValueError("ONSET_OUTSIDE_CALENDAR")
    for r in recessions:
        if not all(m in observed for m in range(r-25, r+7)):
            continue
        eligible += 1
        candidates = [s for s in starts if s not in used and r-24 <= s <= r+6]
        onset_counts.append(len(candidates))
        if candidates:
            nearest_offsets.append(min(candidates, key=lambda s: (abs(s-r), s))-r)
            s = min(candidates)
            used.add(s)
            offsets.append(s-r)
    false_alarms = sum(calendar_start <= s-6 and s+24 <= calendar_end and
                       all(not s-6 <= r <= s+24 for r in recessions) for s in starts)
    return dict(recessions=eligible, leading=sum(x < 0 for x in offsets), matched=len(offsets),
                offset_median=median(offsets) if offsets else None,
                offset_range=[min(offsets),max(offsets)] if offsets else None,
                nearest_offsets=nearest_offsets, onset_counts=onset_counts,
                false_alarms=false_alarms if any(calendar_start <= s-6 and s+24 <= calendar_end
                                                  for s in starts) else None)


def sector_difference(rows, sector_growth):
    """Compare quarter medians from one pinned sector series, in percentage points."""
    quarterly = defaultdict(list)
    for r in rows:
        quarterly[month_index(r["day"])//3].append(r["phase"])
    groups = {False: [], True: []}
    for q, phases in quarterly.items():
        growth = sector_growth.get(q)
        if len(phases) == 3 and None not in phases and type(growth) in (int, float):
            if isfinite(growth):
                groups["WARNING" in phases].append(growth)
    off, on = groups[False], groups[True]
    return dict(on=len(on), off=len(off), difference_pp=median(on)-median(off)
                if min(len(off), len(on)) >= 8 else None)
