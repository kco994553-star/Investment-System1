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


def test_approved_display_fields_and_staleness():
    from investment_system.research.six_display_types import display_axes
    row = {'state': 'STALE', 'sic': '6798', 'metrics': {'eps_cagr_3y': .2, 'revenue_cagr_3y': .05},
           'v_inputs_v2': {'sentinel': 'private'}}
    assert display_axes(row, True) == {
        'growth': 'medium', 'cycle': 'cyclical', 'stale': True, 'reasons': [],
        'tags': ['stalwart', 'cyclical', 'reit_asset_review']}
    row['metrics']['revenue_cagr_3y'] = .10
    assert display_axes(row, None)['growth'] == 'high'
    assert display_axes(row, None)['reasons'] == ['CYCLICAL_UNRESOLVED']
    row['metrics']['revenue_cagr_3y'] = None
    assert display_axes(row, False)['cycle'] == 'not_cyclical'
    assert len(display_axes(row, None)['reasons']) == 2
    row['state'] = 'NOT_AVAILABLE'
    assert display_axes(row, True)['tags'] == []

@pytest.mark.parametrize('state,eps,decline', [
    ('LIVE', -.01, True), ('STALE', -.01, True), ('NOT_AVAILABLE', -.01, False),
    ('LIVE', 0, False), ('LIVE', None, False), ('LIVE', float('nan'), False),
])
def test_earnings_decline_without_sales_or_net_income(state, eps, decline):
    from investment_system.research.six_display_types import display_axes
    tags = display_axes({'state': state, 'metrics': {'eps_cagr_3y': eps, 'roa': -.02}}, True)['tags']
    assert ('earnings_decline' in tags) == decline
    assert 'turnaround_review' not in tags
