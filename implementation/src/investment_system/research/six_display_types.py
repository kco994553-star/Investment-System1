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


def _finite_metric(metrics, key):
    value = metrics.get(key)
    return value if type(value) in (int, float) and isfinite(value) else None


def display_axes(row, cyclical):
    """Decision 112–115 display fields. Preserve the known axis when its peer is missing."""
    stale = row.get('state') == 'STALE'
    if row.get('state') not in ('LIVE', 'STALE'):
        return dict(growth=None, cycle=None, tags=[], stale=False, reasons=['SOURCE_UNAVAILABLE'])
    metrics = row.get('metrics') or {}
    sales = _finite_metric(metrics, 'revenue_cagr_3y')
    eps = _finite_metric(metrics, 'eps_cagr_3y')
    reasons = []
    growth = None
    if sales is None:
        reasons.append('REVENUE_CAGR_MISSING')
    else:
        growth = 'low' if sales < .05 else 'medium' if sales < .10 else 'high'
    cycle = None
    if type(cyclical) is bool:
        cycle = 'cyclical' if cyclical else 'not_cyclical'
    else:
        reasons.append('CYCLICAL_UNRESOLVED')

    tags = []
    if eps is not None and sales is not None and min(eps, sales) >= 0:
        if eps >= .20 and sales >= .10:
            tags.append('fast_grower')
        elif eps >= .10 and sales >= .05:
            tags.append('stalwart')
        elif eps < .10:
            tags.append('slow_grower')
    if eps is not None and eps < 0:
        tags.append('earnings_decline')
    if cyclical is True:
        tags.append('cyclical')
    if str(row.get('sic')) == '6798':
        tags.append('reit_asset_review')
    return dict(growth=growth, cycle=cycle, tags=tags, stale=stale, reasons=reasons)


def operating_display_pack(records, roster, *, as_of):
    """Project public SEC records onto an explicit price-free display schema."""
    if not as_of or len(roster) != 504 or len(set(roster)) != 504 or set(records) != set(roster):
        raise ValueError('OPERATING_BASIS_REQUIRED')
    flags = public_display_types(records)['rows']
    return dict(version='operating-display-axes/1', as_of=as_of, records={
        code: display_axes(records[code], flags[code]['cyclical']['member']) for code in roster
    })
