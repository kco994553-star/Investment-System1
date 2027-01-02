"""Offline research contract for already pinned monthly and quarterly observations."""
from datetime import date, datetime
from fractions import Fraction
from itertools import groupby
from math import isfinite
from statistics import mean, median, pstdev, quantiles
import re

PHASES = ('RECOVERY', 'EXPANSION', 'SLOWDOWN', 'CONTRACTION')
MARKET = ('BOTTOMING', 'RISING', 'TOPPING', 'FALLING')


def period_key(day, frequency):
    if frequency not in ('MONTH', 'QUARTER'):
        raise ValueError('INVALID_FREQUENCY')
    d = date.fromisoformat(day)
    if frequency == 'MONTH':
        return d.year * 12 + d.month - 1
    return d.year * 4 + (d.month - 1) // 3


def completed_periods(rows, frequency, phases=PHASES):
    """An observed different neighbour on each side proves a run completed."""
    samples = {p: [] for p in phases}
    keys = [period_key(r['day'], frequency) for r in rows]
    if any(b <= a for a, b in zip(keys, keys[1:])):
        raise ValueError('DUPLICATE_OR_UNORDERED_PERIOD')
    current_is_lower_bound = None
    current_length = 0
    for phase, indices in groupby(range(len(rows)), key=lambda i: rows[i]['phase']):
        if phase is None:
            continue
        if phase not in samples:
            raise ValueError('UNKNOWN_PHASE')
        for _, adjacent in groupby(indices, key=lambda i: keys[i]-i):
            run = list(adjacent)
            a, b = run[0], run[-1]
            starts = a > 0 and keys[a]-keys[a-1] == 1 and rows[a-1]['phase'] is not None
            ends = b+1 < len(rows) and keys[b+1]-keys[b] == 1 and rows[b+1]['phase'] is not None
            if starts and ends:
                samples[phase].append(len(run))
            if b == len(rows)-1:
                current_length = len(run)
                current_is_lower_bound = not starts
    stats = {p: dict(count=len(s), median=median(s) if s else None, mean=mean(s) if s else None,
                     minimum=min(s, default=None), maximum=max(s, default=None)) for p, s in samples.items()}
    return dict(unit=frequency, start=rows[0]['day'] if rows else None, end=rows[-1]['day'] if rows else None,
                current_is_lower_bound=current_is_lower_bound, observed_current_length=current_length or None, phases=stats,
                typical_cycle=sum(median(s) for s in samples.values()) if all(samples.values()) else None)


def instant(s):
    dt = datetime.fromisoformat(s)
    if dt.utcoffset() is None:
        raise ValueError('TIMEZONE_REQUIRED')
    return dt


def finite(x):
    return type(x) in (int, float) and isfinite(x)


def group_history(quarters, *, direction_lag=1, baseline_window=8, confirm=False):
    """One scope per call; members are the effective roster, with nulls for missing inputs."""
    out = []
    exact_medians = []
    if direction_lag not in (1, 2) or not 8 <= baseline_window <= 40:
        raise ValueError('INVALID_RESEARCH_WINDOW')
    for q in quarters:
        day, cutoff = q['day'], instant(q['cutoff'])
        k = period_key(day, 'QUARTER')
        if out and k <= period_key(out[-1]['day'], 'QUARTER'):
            raise ValueError('DUPLICATE_OR_UNORDERED_QUARTER')
        if cutoff.date() < date.fromisoformat(day) or not re.fullmatch('[a-f0-9]{64}', q['roster_hash']):
            raise ValueError('INVALID_ROSTER_BASIS')
        values = {}
        for issuer, obs in q['members'].items():
            if obs and (obs['issuer'] != issuer or obs['quarter'] != day):
                raise ValueError('MEMBER_OR_PERIOD_MISMATCH')
            if (obs and obs['scope'] == 'PUBLIC_SEC' and instant(obs['available_at']) <= cutoff
                    and re.fullmatch('[a-f0-9]{64}', obs['source_hash']) and finite(obs['growth_pp'])):
                values[issuer] = obs['growth_pp']
        eligible, total = len(values), len(q['members'])
        enough = eligible >= 5 and eligible * 2 >= total
        # Keep decimal ties exact through both comparisons, including even samples.
        current = median(Fraction(str(x)) for x in values.values()) if enough else None
        prior = []
        for offset, row in enumerate(reversed(out[-baseline_window:]), 1):
            if row['value'] is None or period_key(row['day'], 'QUARTER') != k-offset:
                break
            prior.append(exact_medians[-offset])
        valid = len(prior) >= 8
        baseline = mean(prior) if valid else None
        phase = reason = None
        direction = None
        if not enough:
            reason = 'ISSUER_COVERAGE'
        elif not valid:
            reason = 'BASELINE_HISTORY'
        else:
            level, direction = current-baseline, current-prior[direction_lag-1]
            if level == 0 or direction == 0:
                reason = 'ON_BOUNDARY'
            else:
                phase = (('EXPANSION' if level > 0 else 'RECOVERY') if direction > 0
                         else ('SLOWDOWN' if level > 0 else 'CONTRACTION'))
        provisional = phase
        if confirm and phase is not None and (not out or out[-1]['provisional'] != phase):
            phase = out[-1]['phase'] if out and valid else None
            reason = 'PENDING_CONFIRMATION'
        exact_medians.append(current)
        # Sector correlations and peak detection consume the original float median.
        value = median(values.values()) if enough else None
        baseline = float(baseline) if valid else None
        direction = float(direction) if direction is not None else None
        out.append(dict(provisional=provisional, day=day, cutoff=q['cutoff'], roster_hash=q['roster_hash'], valid=eligible, total=total,
                        value=value, baseline=baseline, direction=direction, phase=phase, reason=reason,
                        company_growth_pp=values))
    durations = completed_periods(out, 'QUARTER')
    durations['phase_basis'] = 'CONFIRMED' if confirm else 'PROVISIONAL'
    # Measure recurrence using distances between observed peaks (positive to negative change).
    segment = []
    for row in reversed(out):
        if row['value'] is None or (segment and period_key(segment[-1]['day'],'QUARTER')-period_key(row['day'],'QUARTER') != 1):
            break
        segment.append(row)
    series = [r['value'] for r in reversed(segment[:40])]
    peaks = [i for i in range(1,len(series)-1) if series[i-1] < series[i] > series[i+1]]
    clarity = amplitude = variability = None
    if len(series) >= 20 and len(peaks) >= 4:
        lo, _, hi = quantiles(series,n=4,method='inclusive')
        amplitude = hi-lo
        intervals = [b-a for a,b in zip(peaks,peaks[1:])]
        variability = pstdev(intervals)/mean(intervals)
        clarity = ('CLEAR' if amplitude >= 5 and variability <= .5 else
                   'WEAK' if amplitude < 2 or variability > 1 else 'MODERATE')
    return dict(history=out, durations=durations, clarity=clarity, growth_iqr_pp=amplitude,
                peak_interval_cv=variability, clarity_reason=None if clarity else 'INSUFFICIENT_HISTORY')


def monthly_history(kind, audience, packets):
    """Replay verified monthly outputs. Keep restated and as-known series separate."""
    if kind == 'MARKET' and audience != 'PRIVATE':
        return {'reason': 'PRIVATE_ONLY'}
    if kind not in ('MARKET', 'ECONOMY', 'WARNING'):
        raise ValueError('UNKNOWN_KIND')
    rows = []
    for packet in packets:
        day, cutoff = packet['day'], instant(packet['cutoff'])
        if cutoff.date() < date.fromisoformat(day) or period_key(day,'MONTH') != period_key(cutoff.date().isoformat(),'MONTH'):
            raise ValueError('INVALID_MONTHLY_CUTOFF')
        source = packet.get('source')
        row = dict(day=day, cutoff=packet['cutoff'], value=None, phase=None, reason='NO_ASOF_ARCHIVE')
        if (source and source['kind'] == kind and source['day'] == day
                and source['audience'] == ('PRIVATE' if kind == 'MARKET' else 'PUBLIC')
                and source['method'] == 'AS_KNOWN' and instant(source['available_at']) <= cutoff
                and re.fullmatch('[a-f0-9]{64}', source['sha256'])):
            # Only copy typed display fields. Do not propagate an input envelope to the screen.
            value = source.get('value')
            if finite(value):
                row.update(value=value, source_hash=source['sha256'], reason=None)
                if kind == 'WARNING':
                    row['phase'] = source.get('state')
                else:
                    row['phase'] = source.get('confirmed')
                    row['provisional'] = source.get('provisional')
                    if row['phase'] is None:
                        row['reason'] = 'CONFIRMATION_UNAVAILABLE'
                if kind == 'MARKET':
                    sma = source.get('sma200')
                    row['sma200'] = sma if finite(sma) and sma > 0 else None
        rows.append(row)
    phases = MARKET if kind == 'MARKET' else ('NORMAL','CAUTION','WARNING') if kind == 'WARNING' else PHASES
    if kind == 'WARNING' and any(row['phase'] == 'GOOD' for row in rows):
        phases = (*phases, 'GOOD')
    stats = completed_periods(rows, 'MONTH', phases)
    return dict(method='AS_KNOWN', history=rows, durations=stats)


def sensitivity(quarters):
    """One scope and driver, pre-aligned at quarter close. Positive impulse is compared with next-quarter growth change."""
    result = _exact_sensitivity(quarters)
    # Round only at the output boundary, after grading the exact median.
    if result['effect_pp'] is not None:
        result['effect_pp'] = float(result['effect_pp'])
    return result


def _exact_sensitivity(quarters):
    pairs = []
    for i in range(8, len(quarters)-1):
        window = quarters[i-8:i+2]
        periods = [period_key(r['day'],'QUARTER') for r in window]
        if any(b != a+1 for a,b in zip(periods,periods[1:])):
            continue
        past = [r['driver_change'] for r in window[:8]]
        now, later = window[-2:]
        if not all(finite(x) for x in [*past, now['driver_change'], now['growth_pp'], later['growth_pp']]):
            continue
        # Compare |z| >= 1 without rounding the mean or population deviation.
        # Both sides are scaled by the square of the baseline length.
        values = [Fraction(str(v)) for v in past]
        total = sum(values)
        variance_scaled = len(values) * sum(v * v for v in values) - total ** 2
        if variance_scaled == 0:
            continue
        delta = len(values) * Fraction(str(now['driver_change'])) - total
        if delta ** 2 >= variance_scaled:
            change = Fraction(str(later['growth_pp'])) - Fraction(str(now['growth_pp']))
            pairs.append(change if delta > 0 else -change)
    n = len(pairs)
    if n < 8:
        return dict(events=n, matching=None, effect_pp=None, grade=None, reason='FEWER_THAN_8_EVENTS')
    effect = median(pairs)
    return dict(events=n, matching=sum(v*effect>0 for v in pairs) if effect else None, effect_pp=effect,
                grade='SMALL' if abs(effect)<1 else 'MODERATE' if abs(effect)<3 else 'LARGE', reason=None)
