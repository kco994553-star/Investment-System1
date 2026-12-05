"""Private, offline contracts for instrument values already computed at one cutoff."""
import json
import operator
from bisect import bisect_right
from pathlib import Path
from decimal import Decimal
from fractions import Fraction

VERSION = 'technical-indicator-comparison/1'
STATUS = 'RESEARCH_DEFAULT'
LABEL = '투자 유용성 미검증'
SCOPES = ('market', 'sector', 'industry')

_SETTINGS_FILE = Path(__file__).parents[1] / 'product/web_app_scope_parts/indicator-settings.json'
CHART_PROFILES = json.loads(_SETTINGS_FILE.read_text(encoding='utf-8'))['profiles']
_PROFILES = [CHART_PROFILES[k] for k in ('sensitive', 'standard', 'smooth')]

# Each tuple applies only to this indicator: sensitive, standard, smooth.
# Parameter names and comparable scalar fields are documented in INDICATOR_COMPARISONS.md.
SETTINGS = {
    'ma_distance': (10, 20, 30),
    'range_52w': (1, 3, 5),
    'adx': (7, 14, 21),
    'ichimoku': ((5, 13, 26), (9, 26, 52), (13, 39, 78)),
    'stochastic': ((7, 3), (14, 3), (21, 5)),
    'divergence': (2, 3, 5),
    'period_return': tuple(p['returnSmoothingSessions'] for p in _PROFILES),
    'atr': (7, 14, 21),
    'band_width': (10, 20, 30),
    'max_drawdown': (63, 126, 252),
    'beta': (63, 126, 252),
    'daily_volatility': tuple(p['volatilityMonths'] for p in _PROFILES),
    'relative_strength': tuple(p['relativeSessions'] for p in _PROFILES),
    'return_rank': (1, 3, 6),
    'obv': (5, 20, 60),
    'turnover': (5, 20, 60),
    'volume_profile': (20, 60, 120),
    'mfi': (7, 14, 21),
    'volume_multiple': tuple(p['volumeBars']['D'] for p in _PROFILES),
}
# Additional scalar outputs already requested in the chart interface.
CHART_FIELDS = ('rsi', 'macd_histogram_pct', 'bollinger_position')


def _number(value):
    if type(value) not in (Decimal, int, str):
        raise ValueError('EXPECTED_DECIMAL')
    n = Decimal(value)
    if not n.is_finite():
        raise ValueError('EXPECTED_FINITE_DECIMAL')
    return n


def rank_scopes(rows, *, edition, evaluation_day, settings_id, scope_specific=False):
    """One comparable scalar, one row per confirmed operating representative.

    Inputs: (security_id, sector_id, industry_id, Decimal or None, reason or None).
    For beta, relative strength and excess return, pass scope_specific=True and
    three separate values and reasons keyed by SCOPES.
    Cohort membership is supplied as of the evaluation day; no fallback or filtering.
    """
    if not all(isinstance(s, str) and s for s in (edition, evaluation_day, settings_id)):
        raise ValueError('BASIS_REQUIRED')
    groups = {}
    members = {}
    for security, sector, industry, value, reason in rows:
        if not isinstance(security, str) or not security or security in members:
            raise ValueError('REPRESENTATIVE_ID')
        if scope_specific:
            if not all(isinstance(x, dict) and set(x) == set(SCOPES) for x in (value, reason)):
                raise ValueError('SCOPE_VALUES_REQUIRED')
        else:
            value = dict.fromkeys(SCOPES, value)
            reason = dict.fromkeys(SCOPES, reason)
        scopes = ('operating', sector, industry)
        members[security] = (scopes, reason)
        for scope, group in zip(SCOPES, scopes):
            v, why = value[scope], reason[scope]
            if (v is None and (not isinstance(why, str) or not why)) or (v is not None and why is not None):
                raise ValueError('NULL_REASON')
            number = None if v is None else _number(v)
            if group is not None:
                cohort = groups.setdefault((scope, group), [])
                if number is not None:
                    cohort.append((security, number))
    positions = {}
    for group, cohort in groups.items():
        # Stable sort preserves exact Decimal ordering, even for inputs with >28 digits.
        cohort.sort(key=lambda x: x[0])
        cohort.sort(key=lambda x: x[1], reverse=True)
        positions[group] = {security: i for i, (security, _) in enumerate(cohort, 1)}
    result = {}
    for security, (scopes, missing) in members.items():
        result[security] = {}
        for scope, group in zip(SCOPES, scopes):
            pos = positions.get((scope, group), {})
            n = len(pos) if group is not None else None
            reason = 'CLASSIFICATION_MISSING' if group is None else missing[scope]
            if reason is None and n < 5:
                reason = 'FEWER_THAN_5_VALID'
            rank = None if reason else pos[security]
            result[security][scope] = dict(rank=rank, valid_n=n, reason=reason,
                top_pct_numerator=None if rank is None else 100 * rank,
                top_pct_denominator=None if rank is None else n)
    return result


def relative_window(stock_base, stock_end, index_base, index_end):
    """Aligned, same-basis, positive endpoints; missing data gives explicit nulls.

    Ratios use exact fractions. A relative line is rebased to 100 at the start.
    """
    if any(x is None for x in (stock_base, stock_end, index_base, index_end)):
        return dict(relative_line=None, excess_return=None, reason='ENDPOINT_MISSING')
    s0, s1, i0, i1 = (Fraction(_number(x)) for x in (stock_base, stock_end, index_base, index_end))
    if min(s0, s1, i0, i1) <= 0:
        return dict(relative_line=None, excess_return=None, reason='NONPOSITIVE_BASIS')
    return dict(relative_line=100 * (s1 / s0) / (i1 / i0),
                excess_return=(s1 / s0) - (i1 / i0), reason=None)


def rank_filter(rank_cell, side, percent):
    """Evaluate the upper 10/30/50% or lower 30% without rounding the position."""
    if (side, percent) not in {('top', 10), ('top', 30), ('top', 50), ('bottom', 30)}:
        raise ValueError('RANK_FILTER')
    rank, n = rank_cell['rank'], rank_cell['valid_n']
    if rank_cell['reason'] is not None:
        return None
    if type(rank) is not int or type(n) is not int or n < 5 or not 1 <= rank <= n:
        raise ValueError('INVALID_RANK_CELL')
    position = rank if side == 'top' else n - rank + 1
    return 100 * position <= percent * n


# Thresholds use publication units, not decimal fractions converted by a view.
THRESHOLDS = {
    'rsi': (('le', '30'), ('ge', '70')),
    'sma20_distance_pct': (('lt', '0'), ('gt', '0'), ('ge', '10')),
    'momentum_6m': (('lt', '0'), ('ge', '0'), ('ge', '20')),
    'macd_histogram_pct': (('lt', '0'), ('gt', '0')),
    'volatility_6m': (('le', '1.5'), ('ge', '3')),
    'bollinger_position': (('le', '0'), ('ge', '1')),
    'excess_return_pct': (('lt', '0'), ('gt', '0')),
    'volume_multiple': (('lt', '1'), ('ge', '1.5')),
    'support_distance_pct': (('le', '3'),),
    'resistance_distance_pct': (('le', '3'),),
}


def threshold_filter(field, condition, value):
    if condition not in THRESHOLDS[field]:
        raise ValueError('UNKNOWN_THRESHOLD')
    if value is None:
        return None
    op, bound = condition
    raw = _number(value)
    if field in ('support_distance_pct', 'resistance_distance_pct') and raw < 0:
        raise ValueError('NEGATIVE_DISTANCE')
    return {'le': operator.le, 'ge': operator.ge, 'gt': operator.gt,
            'lt': operator.lt}[op](raw, Decimal(bound))


def filter_counts(rows):
    """One sequence of tri-state conditions for each in-scope representative."""
    total = evaluable = matches = 0
    for conditions in rows:
        conditions = tuple(conditions)
        if any(c is not None and type(c) is not bool for c in conditions):
            raise ValueError('INVALID_FILTER_CONDITION')
        total += 1
        if None not in conditions:
            evaluable += 1
            matches += all(conditions)
    return dict(matches=matches, evaluable=evaluable, total=total)


def distribution(values, boundaries):
    """Offline parity vector for the UI. Boundaries are shared across all three charts.

    The last bin includes its upper endpoint. The single constant-value bin has
    equal endpoints. Missing values don't enter the median or histogram.
    """
    ordered = sorted(Fraction(_number(v)) for v in values if v is not None)
    n = len(ordered)
    if n < 5:
        return dict(valid_n=n, median=None, bins=None, reason='FEWER_THAN_5_VALID')
    edges = [Fraction(_number(v)) for v in boundaries]
    constant = ordered[0] == ordered[-1] and edges == [ordered[0], ordered[-1]]
    if (len(edges) < 2 or edges[0] > ordered[0] or edges[-1] < ordered[-1]
            or (not constant and any(a >= b for a, b in zip(edges, edges[1:])))):
        raise ValueError('DISTRIBUTION_AXIS')
    bins = [0] * (len(edges) - 1)
    for v in ordered:
        bins[min(len(bins) - 1, bisect_right(edges, v) - 1)] += 1
    median = (ordered[(n - 1) // 2] + ordered[n // 2]) / 2
    return dict(valid_n=n, median=median, bins=bins, reason=None)
