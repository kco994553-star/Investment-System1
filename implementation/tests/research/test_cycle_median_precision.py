"""Synthetic checks for level and lag ties across odd/even issuer counts."""
from itertools import combinations
import json
from statistics import median

import pytest

from investment_system.research.scope_cycle_history import group_history


def group(even, shift=0):
    if even:
        return [0.1] * 3 + [(200000 + 2 * shift) / 1000000] * 3
    return [(150000 + shift) / 1000000] * 5


def last(groups, lag):
    quarters = []
    for i, growth in enumerate(groups):
        day = f'{2020 + i // 4}-{1 + 3 * (i % 4):02}-01'
        members = {str(j): dict(quarter=day, issuer=str(j), scope='PUBLIC_SEC',
                                available_at=day+'T12:00:00Z', source_hash='a'*64,
                                growth_pp=value) for j, value in enumerate(growth)}
        quarters.append(dict(day=day, cutoff=day+'T17:00:00Z', roster_hash='b'*64,
                             members=members))
    result = group_history(quarters, direction_lag=lag)
    json.dumps(result, allow_nan=False)
    row = result['history'][-1]
    assert row['value'] == median(groups[-1])
    return row


@pytest.mark.parametrize('low', list(combinations(range(8), 4)))
@pytest.mark.parametrize('lag', [1, 2])
@pytest.mark.parametrize('even', [False, True])
@pytest.mark.parametrize('shift', [-1, 0, 1])
def test_prior_mean(low, lag, even, shift):
    prior = [[0.1 if i in low else 0.2] * 5 for i in range(8)]
    row = last(prior + [group(even, shift)], lag)
    rising = 8 - lag in low
    if shift == 0:
        assert row['reason'] == 'ON_BOUNDARY'
        assert row['phase'] is row['provisional'] is None
        assert row['baseline'] == 0.15
    else:
        phases = ('RECOVERY', 'EXPANSION') if rising else ('CONTRACTION', 'SLOWDOWN')
        assert row['phase'] == phases[shift > 0]
        assert row['reason'] is None


@pytest.mark.parametrize('background', [0.05, 0.25])
@pytest.mark.parametrize('lag', [1, 2])
@pytest.mark.parametrize('even', [False, True])
@pytest.mark.parametrize('shift', [-1, 0, 1])
def test_lag_median(background, lag, even, shift):
    prior = [[background] * 5 for _ in range(8)]
    prior[-lag] = group(not even)
    row = last(prior + [group(even, shift)], lag)
    if shift == 0:
        assert row['reason'] == 'ON_BOUNDARY'
        assert row['phase'] is row['provisional'] is None
        assert row['direction'] == 0
    else:
        phases = ('SLOWDOWN', 'EXPANSION') if background < 0.15 else ('CONTRACTION', 'RECOVERY')
        assert row['phase'] == phases[shift > 0]
        assert row['reason'] is None
