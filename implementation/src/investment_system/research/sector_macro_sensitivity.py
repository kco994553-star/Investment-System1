"""Draft D contract: retrospective association on pinned public quarterly inputs."""
from datetime import date, timezone
from fractions import Fraction
from statistics import correlation, median
import re

from .scope_cycle_history import finite, group_history, instant, period_key


def _magnitude(changes, members, coefficient):
    """Compare squared Pearson correlation at the inclusive decimal cutoffs."""
    # For centered sums, multiply through by n so the common factor cancels.
    x = [Fraction(str(v)) for v in changes]
    # Convert before averaging the two middle issuers. The float median
    # remains the input to the published coefficient and direction.
    y = [median(Fraction(str(v)) for v in values) for values in members]
    n = len(x)
    xx = n * sum(v * v for v in x) - sum(x) ** 2
    yy = n * sum(v * v for v in y) - sum(y) ** 2
    if not xx or not yy:
        # No exact correlation exists. Preserve the prior float classification
        # if rounding alone made a constant input appear nonconstant.
        return 'HIGH' if abs(coefficient) >= 0.6 else 'MEDIUM' if abs(coefficient) >= 0.3 else 'LOW'
    xy = n * sum(a * b for a, b in zip(x, y)) - sum(x) * sum(y)
    scaled = 100 * xy ** 2
    if scaled >= 36 * xx * yy:
        return 'HIGH'
    return 'MEDIUM' if scaled >= 9 * xx * yy else 'LOW'


def sector_sensitivity(indicator, sector, macro_rows, sector_quarters, *, as_of):
    """One indicator and sector per call. Only completed quarter ends enter the window."""
    cutoff = instant(as_of)
    end = period_key(cutoff.astimezone(timezone.utc).date().isoformat(), 'QUARTER') - 1
    quarter_ends = {3: 31, 6: 30, 9: 30, 12: 31}
    start = end - 19

    def quarter(day):
        d = date.fromisoformat(day)
        if d.day != quarter_ends.get(d.month):
            raise ValueError('QUARTER_END_REQUIRED')
        return period_key(day, 'QUARTER')

    macro = {}
    for row in macro_rows:
        key = quarter(row['day'])
        if row['indicator'] != indicator or key in macro:
            raise ValueError('INDICATOR_OR_DUPLICATE_QUARTER')
        macro[key] = row

    eligible = []
    for row in sector_quarters:
        key = quarter(row['day'])
        if row['sector'] != sector:
            raise ValueError('SECTOR_MISMATCH')
        if start <= key <= end and instant(row['cutoff']) <= cutoff:
            eligible.append(row)
    history = group_history(eligible)['history']
    pairs = []
    for row in history:
        obs = macro.get(quarter(row['day']))
        if (obs and obs['scope'] == 'PUBLIC_GOVERNMENT' and finite(obs['change'])
                and re.fullmatch('[0-9a-f]{64}', obs['source_hash'])
                and instant(obs['available_at']) <= instant(row['cutoff'])
                and row['value'] is not None):
            pairs.append((row['day'], obs['change'], row['value'], row['company_growth_pp'].values()))

    result = dict(schema='sector-macro-sensitivity/0.1-draft', indicator=indicator,
                  sector=sector, as_of=as_of, window_quarters=20, pairs=len(pairs),
                  first=pairs[0][0] if pairs else None, last=pairs[-1][0] if pairs else None,
                  coefficient=None, direction=None, magnitude=None, reason=None)
    if len(pairs) < 12:
        result['reason'] = 'INSUFFICIENT_PAIRS'
        return result
    _, changes, growth, members = zip(*pairs)
    if len(set(changes)) == 1 or len(set(growth)) == 1:
        result['reason'] = 'CONSTANT_SERIES'
        return result
    r = correlation(changes, growth)
    result.update(coefficient=r, direction='POSITIVE' if r > 0 else 'NEGATIVE' if r < 0 else 'ZERO',
                  magnitude=_magnitude(changes, members, r))
    return result
