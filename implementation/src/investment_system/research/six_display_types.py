"""Aggregate-only trial of six display types on a dated operating SEC snapshot."""
from collections import Counter
from math import isfinite

from .company_display import public_display_types

VERSION = 'six-display-type/2026-12-06.draft1'
TYPES = ('fast_grower', 'stalwart', 'slow_grower', 'cyclical', 'turnaround', 'asset_play')


def representative(row, cyclical, confirmed=()):
    """confirmed contains manual decisions already verified for this issuer and assessment date."""
    manual = set(confirmed)
    if manual - {'turnaround', 'asset_play'}:
        raise ValueError('MANUAL_TYPE_INVALID')
    if len(manual) > 1:
        return None, 'MANUAL_CONFLICT'
    if manual:
        return manual.pop(), None
    if row.get('state') != 'LIVE':
        return None, 'STALE_OR_UNAVAILABLE'
    if cyclical is True:
        return 'cyclical', None
    if cyclical is None:
        return None, 'CYCLICAL_UNRESOLVED'
    metrics = row['metrics']
    eps = metrics.get('eps_cagr_3y')
    sales = metrics.get('revenue_cagr_3y')
    if not all(type(v) in (float, int) and isfinite(v) for v in (eps, sales)):
        return None, 'CAGR_UNAVAILABLE'
    if eps < 0 or sales < 0:
        return None, 'CONTRACTION_REVIEW'
    if eps >= 0.20 and sales >= 0.10:
        return 'fast_grower', None
    if 0.10 <= eps < 0.20 and sales >= 0.05:
        return 'stalwart', None
    if eps < 0.10:
        return 'slow_grower', None
    return None, 'GROWTH_NOT_CONFIRMED'


def trial_counts(records, roster):
    if len(roster) != 504 or len(set(roster)) != 504 or set(records) != set(roster):
        raise ValueError('ROSTER_MISMATCH')
    flags = public_display_types(records)['rows']
    counts = dict.fromkeys(TYPES, 0)
    reasons = Counter()
    for code in roster:
        label, reason = representative(records[code], flags[code]['cyclical']['member'])
        if label is None:
            reasons[reason] += 1
        else:
            counts[label] += 1
    return {'version': VERSION, 'counts': counts, 'unknown': sum(reasons.values()), 'reasons': dict(reasons)}
