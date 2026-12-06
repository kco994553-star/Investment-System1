import pytest

from investment_system.research.six_display_types import representative


@pytest.mark.parametrize('eps,sales,result', [
    (.20, .10, 'fast_grower'), (.20, .09, None), (.10, .05, 'stalwart'),
    (.10, .04, None), (.099, 0, 'slow_grower'), (-.01, .2, None), (None, .2, None),
])
def test_growth_boundaries(eps, sales, result):
    row = {'state': 'LIVE', 'metrics': {'eps_cagr_3y': eps, 'revenue_cagr_3y': sales}}
    assert representative(row, False)[0] == result


def test_priority_and_unresolved_cases():
    assert representative({}, True, ['asset_play']) == ('asset_play', None)
    assert representative({}, True, ['turnaround', 'asset_play']) == (None, 'MANUAL_CONFLICT')
    assert representative({'state': 'LIVE'}, True) == ('cyclical', None)
    assert representative({'state': 'LIVE'}, None) == (None, 'CYCLICAL_UNRESOLVED')
    assert representative({'state': 'STALE'}, True) == (None, 'STALE_OR_UNAVAILABLE')
