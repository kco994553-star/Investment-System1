from math import inf, nextafter

import pytest

from investment_system.research.scope_cycle_history import sensitivity


def quarters(k):
    ends = ('03-31', '06-30', '09-30', '12-31')
    return [dict(day=f'{2010 + i // 4}-{ends[i % 4]}',
                 driver_change=(1 + 2 * (i % 2)) * k / 100,
                 growth_pp=2 * (i % 2)) for i in range(17)]


def test_decimal_shocks_include_both_boundaries():
    # Each baseline has mean 2k/100 and population deviation k/100.
    failures = [k for k in range(1, 101) if sensitivity(quarters(k)) !=
                dict(events=8, matching=8, effect_pp=-2, grade='MODERATE', reason=None)]
    assert not failures, len(failures)


@pytest.mark.parametrize('side', [-1, 1])
def test_one_step_inside_and_outside_shock(side):
    for k in range(1, 101):
        rows = quarters(k)[:10]
        boundary = (2 + side) * k / 100
        for x, events in [(boundary, 1), (nextafter(boundary, side * inf), 1),
                          (nextafter(boundary, -side * inf), 0)]:
            rows[8]['driver_change'] = x
            assert sensitivity(rows)['events'] == events


def test_constant_baseline_is_not_a_shock():
    rows = quarters(10)[:10]
    for row in rows[:8]:
        row['driver_change'] = 0.1
    assert sensitivity(rows)['events'] == 0
