from decimal import Decimal
from fractions import Fraction

import pytest

from investment_system.research.technical_indicator_contract import CHART_FIELDS, SETTINGS, rank_scopes, relative_window


def rank(rows):
    return rank_scopes(rows, edition='example-v1', evaluation_day='2026-12-04', settings_id='example-fixed')


def test_parameter_contract():
    assert len(SETTINGS) == 19
    assert all(len(set(values)) == 3 for values in SETTINGS.values())
    assert len(CHART_FIELDS) == 3


def test_exact_order_and_coverage():
    rows = [(str(i), 's', 'i' if i < 5 else None, '1', None) for i in range(6)]
    rows[2] = ('2', 's', 'i', '1.000000000000000000000000000001', None)
    rows.append(('missing', 's', 'i', None, 'BAR_GAP'))
    result = rank(reversed(rows))
    assert result['2']['market'] == dict(rank=1, valid_n=6, reason=None, top_pct_numerator=100, top_pct_denominator=6)
    assert result['0']['industry']['rank'] == 2
    assert result['5']['industry']['reason'] == 'CLASSIFICATION_MISSING'
    assert result['5']['industry']['valid_n'] is None
    assert result['missing']['sector']['reason'] == 'BAR_GAP'
    assert result['missing']['sector']['valid_n'] == 6
    assert rank(rows[:4])['0']['industry']['reason'] == 'FEWER_THAN_5_VALID'
    with pytest.raises(ValueError, match='REPRESENTATIVE_ID'):
        rank(rows + rows[:1])


def test_relative_is_base_invariant_and_not_arithmetic_excess():
    result = relative_window(10, 12, 200, 220)
    assert result['relative_line'] == Fraction(1200, 11)
    assert result['excess_return'] == Fraction(1, 10)
    assert result == relative_window(10, 12, 100, 110)
    assert relative_window(None, 12, 100, 110)['reason'] == 'ENDPOINT_MISSING'
    assert relative_window(10, 12, 0, 110)['reason'] == 'NONPOSITIVE_BASIS'


@pytest.mark.parametrize('value,reason', [(None, None), ('NaN', None), (Decimal('Infinity'), None), (1, 'MISSING')])
def test_refuse_unusable_input(value, reason):
    with pytest.raises(ValueError):
        rank([('x', 's', 'i', value, reason)])


def test_different_indices_require_distinct_values_and_reasons():
    rows = [(str(i), 'sec', 'ind',
             dict(market=i, sector=6-i, industry=None if i==0 else i),
             dict(market=None, sector=None, industry='ASOF_GAP' if i==0 else None))
            for i in range(6)]
    result = rank_scopes(rows, edition='v', evaluation_day='2026-12-04', settings_id='base', scope_specific=True)
    assert [result['0'][s]['rank'] for s in ('market','sector','industry')] == [6,1,None]
    assert result['0']['industry']['valid_n'] == 5
    with pytest.raises(ValueError, match='SCOPE_VALUES_REQUIRED'):
        rank_scopes([('a','sec','ind',3,None)], edition='v', evaluation_day='2026-12-04',
                    settings_id='base', scope_specific=True)


def test_rank_threshold_count_and_distribution_edges():
    from investment_system.research.technical_indicator_contract import (
        distribution, filter_counts, rank_filter, threshold_filter)
    def cell(rank, n):
        return dict(rank=rank, valid_n=n, reason=None)
    assert rank_filter(cell(1, 10), 'top', 10)
    assert not rank_filter(cell(1, 9), 'top', 10)
    assert rank_filter(cell(8, 10), 'bottom', 30)
    assert not rank_filter(cell(7, 10), 'bottom', 30)
    assert threshold_filter('rsi', ('le','30'), '30')
    assert not threshold_filter('rsi', ('le','30'), '30.00000001')
    assert threshold_filter('volume_multiple', ('ge','1.5'), None) is None
    assert filter_counts([(True, True), (False, True), (False, None)]) == dict(matches=1, evaluable=2, total=3)
    assert distribution([0, 1, 2, 2, 4, 4, None], [0,2,4]) == dict(valid_n=6, median=2, bins=[2,4], reason=None)
    assert distribution([1]*5, [1,1])['bins'] == [5]
    assert distribution([1]*4, [1,1])['bins'] is None


def test_four_overlaps_use_shared_chart_parameters():
    from investment_system.research.technical_indicator_contract import CHART_PROFILES
    for i, name in enumerate(('sensitive', 'standard', 'smooth')):
        chart = CHART_PROFILES[name]
        assert chart['returnMonths'] == [1, 3, 6, 12]
        assert SETTINGS['period_return'][i] == chart['returnSmoothingSessions']
        assert SETTINGS['daily_volatility'][i] == chart['volatilityMonths']
        assert SETTINGS['relative_strength'][i] == chart['relativeSessions']
        assert SETTINGS['volume_multiple'][i] == chart['volumeBars']['D']
