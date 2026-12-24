from datetime import date
import pytest
from investment_system.research.sector_macro_sensitivity import sector_sensitivity


def inputs():
    macro, sectors = [], []
    for i in range(24):
        month, day = [(3, 31), (6, 30), (9, 30), (12, 31)][i % 4]
        end = date(2020 + i // 4, month, day).isoformat()
        cutoff = end + 'T21:00:00+00:00'
        macro.append(dict(indicator='synthetic', day=end, scope='PUBLIC_GOVERNMENT',
                          change=-i, available_at=cutoff, source_hash='a' * 64))
        members = {k: dict(issuer=k, quarter=end, scope='PUBLIC_SEC', available_at=cutoff,
                           source_hash='b' * 64, growth_pp=i) for k in 'ABCDE'}
        sectors.append(dict(sector='S', day=end, cutoff=cutoff, roster_hash='c' * 64, members=members))
    return macro, sectors


def run(macro, sectors):
    return sector_sensitivity('synthetic', 'S', macro, sectors, as_of='2026-01-01T00:00:00+00:00')


def test_window_and_direction():
    macro, sectors = inputs()
    result = run(macro, sectors)
    assert (result['pairs'], result['first'], result['last']) == (20, '2021-03-31', '2025-12-31')
    assert result['coefficient'] == pytest.approx(-1)
    assert (result['direction'], result['magnitude']) == ('NEGATIVE', 'HIGH')
    for obs in macro:
        obs['change'] *= -1
    assert run(macro, sectors)['direction'] == 'POSITIVE'


def test_no_substitution_and_no_grade_for_missing_or_constant():
    macro, sectors = inputs()
    macro[-1]['scope'] = 'PRIVATE_PRICE'
    macro[-2]['available_at'] = '2026-01-02T00:00:00+00:00'
    macro[-3]['source_hash'] = 'missing'
    sectors[-4]['members'].pop('E')
    assert run(macro, sectors)['pairs'] == 16
    for obs in macro:
        obs['change'] = 0
    assert run(macro, sectors)['reason'] == 'CONSTANT_SERIES'
    result = run(macro[:-10], sectors)
    assert result['pairs'] == 10 and result['coefficient'] is None
    assert result['reason'] == 'INSUFFICIENT_PAIRS'


def test_duplicate_or_wrong_series():
    macro, sectors = inputs()
    with pytest.raises(ValueError):
        run(macro + macro[-1:], sectors)
    sectors[-1]['sector'] = 'other'
    with pytest.raises(ValueError):
        run(macro, sectors)



def test_completed_quarter_boundary_uses_utc():
    macro, sectors = inputs()
    for cutoff, last in [('2026-01-01T08:59:59+09:00', '2025-09-30'),
                         ('2025-12-31T19:00:00-05:00', '2025-12-31')]:
        result = sector_sensitivity('synthetic', 'S', macro, sectors, as_of=cutoff)
        assert result['last'] == last


def test_zero_correlation_has_no_direction():
    macro, sectors = inputs()
    for i, obs in enumerate(macro):
        obs['change'] = (1, -1, -1, 1)[i % 4]
    result = run(macro, sectors)
    assert (result['coefficient'], result['direction'], result['magnitude']) == (0, 'ZERO', 'LOW')


@pytest.mark.parametrize('vector,lower,at', [
    ((3, -3, 9, -9, 3, -3, 1, -1), 'LOW', 'MEDIUM'),
    ((6, -6, 8, -8), 'MEDIUM', 'HIGH'),
])
@pytest.mark.parametrize('sign', [-1, 1])
def test_inclusive_magnitude_boundaries_and_neighbors(vector, lower, at, sign):
    from math import inf, nextafter

    macro, sectors = inputs()
    for i, obs in enumerate(macro[-20:]):
        obs['change'] = sign * (1, -1)[i] if i < 2 else 0

    def classify(values):
        for i, row in enumerate(sectors[-20:]):
            for member in row['members'].values():
                member['growth_pp'] = values[i] if i < len(values) else 0
        return run(macro, sectors)['magnitude']

    # Centered sums of squares 2 and 200, absolute dot product 6 or 12.
    for k in range(1, 101):
        assert classify([v * k / 100 for v in vector]) == at
    for toward, expected in [(-inf, lower), (inf, at)]:
        first = nextafter(vector[0], toward)
        assert classify([first, -first, *vector[2:]]) == expected
