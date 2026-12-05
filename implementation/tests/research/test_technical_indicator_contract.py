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
    assert result['2']['market'] == dict(rank=1, n=6, reason=None, top_pct_ratio=(100, 6))
    assert result['0']['industry']['rank'] == 2
    assert result['5']['industry']['reason'] == 'CLASSIFICATION_MISSING'
    assert result['5']['industry']['n'] is None
    assert result['missing']['sector']['reason'] == 'BAR_GAP'
    assert result['missing']['sector']['n'] == 6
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
