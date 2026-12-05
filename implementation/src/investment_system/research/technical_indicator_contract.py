"""Private, offline contracts for instrument values already computed at one cutoff."""
from decimal import Decimal
from fractions import Fraction

VERSION = 'technical-indicator-comparison/1'
STATUS = 'RESEARCH_DEFAULT'
LABEL = '투자 유용성 미검증'
SCOPES = ('market', 'sector', 'industry')

# Each tuple applies only to this indicator: sensitive, standard, smooth.
# Parameter names and comparable scalar fields are documented in INDICATOR_COMPARISONS.md.
SETTINGS = {
    'ma_distance': (10, 20, 30),
    'range_52w': (1, 3, 5),
    'adx': (7, 14, 21),
    'ichimoku': ((5, 13, 26), (9, 26, 52), (13, 39, 78)),
    'stochastic': ((7, 3), (14, 3), (21, 5)),
    'divergence': (2, 3, 5),
    'period_return': (1, 3, 5),
    'atr': (7, 14, 21),
    'band_width': (10, 20, 30),
    'max_drawdown': (63, 126, 252),
    'beta': (63, 126, 252),
    'daily_volatility': (21, 63, 126),
    'relative_strength': (21, 63, 126),
    'return_rank': (1, 3, 6),
    'obv': (5, 20, 60),
    'turnover': (5, 20, 60),
    'volume_profile': (20, 60, 120),
    'mfi': (7, 14, 21),
    'volume_multiple': (10, 20, 60),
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


def rank_scopes(rows, *, edition, evaluation_day, settings_id):
    """One comparable scalar, one row per confirmed operating representative.

    Inputs: (security_id, sector_id, industry_id, Decimal or None, reason or None).
    Cohort membership is supplied as of the evaluation day; no fallback or filtering.
    """
    if not all(isinstance(s, str) and s for s in (edition, evaluation_day, settings_id)):
        raise ValueError('BASIS_REQUIRED')
    groups = {}
    members = {}
    for security, sector, industry, value, reason in rows:
        if not isinstance(security, str) or not security or security in members:
            raise ValueError('REPRESENTATIVE_ID')
        if (value is None and (not isinstance(reason, str) or not reason)) or (value is not None and reason is not None):
            raise ValueError('NULL_REASON')
        scopes = ('operating', sector, industry)
        members[security] = (scopes, reason)
        for scope, group in zip(SCOPES, scopes):
            if group is not None:
                cohort = groups.setdefault((scope, group), [])
                if value is not None:
                    cohort.append((security, _number(value)))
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
            reason = 'CLASSIFICATION_MISSING' if group is None else missing
            if reason is None and n < 5:
                reason = 'FEWER_THAN_5_VALID'
            rank = None if reason else pos[security]
            result[security][scope] = dict(rank=rank, n=n, reason=reason,
                top_pct_ratio=None if rank is None else (100 * rank, n))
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
