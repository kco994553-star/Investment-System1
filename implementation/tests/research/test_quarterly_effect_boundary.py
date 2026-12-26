import json
from math import inf, nextafter

import pytest

from investment_system.research.scope_cycle_history import sensitivity


def sample(low, high):
    ends = ('03-31', '06-30', '09-30', '12-31')
    return [dict(day=f'{2010 + i // 4}-{ends[i % 4]}',
                 driver_change=(-1 if i % 2 else 1),
                 growth_pp=(high if i % 2 else low)) for i in range(17)]


@pytest.mark.parametrize('low,high,effect,grade', [
    (0.13, 1.13, 1, 'MODERATE'), (1.13, 0.13, -1, 'MODERATE'),
    (-4.85, -1.85, 3, 'LARGE'), (-1.85, -4.85, -3, 'LARGE'),
])
def test_exact_decimal_effect(low, high, effect, grade):
    result = sensitivity(sample(low, high))
    assert json.loads(json.dumps(result, allow_nan=False)) == dict(
        events=8, matching=8, effect_pp=effect, grade=grade, reason=None)


@pytest.mark.parametrize('sign', [-1, 1])
@pytest.mark.parametrize('threshold,below,above', [(1, 'SMALL', 'MODERATE'), (3, 'MODERATE', 'LARGE')])
def test_adjacent_effects(sign, threshold, below, above):
    for value, grade in [(nextafter(threshold, 0), below), (nextafter(threshold, inf), above)]:
        result = sensitivity(sample(0, sign * value))
        assert result['grade'] == grade
        assert result['effect_pp'] == sign * value


def test_grade_precedes_rounding_even_median_for_output():
    rows = sample(0, 1)
    rows[9]['growth_pp'] = rows[11]['growth_pp'] = nextafter(1, 0)
    result = sensitivity(rows)
    # Four effects just below 1 and four at 1. The exact midpoint rounds to 1.0.
    assert result['grade'] == 'SMALL'
    assert result['effect_pp'] == 1.0
