from datetime import date

from investment_system.qgv.annual_income_sign import annual_income_sign


def test_pinned_annual_period_identity_revision_and_zero():
    fy = date(2025, 12, 31)
    row = dict(form='10-K', start='2025-01-01', end=fy.isoformat(), filed='2026-02-01', val=-2)
    rows = [row, dict(row, filed='2026-03-01', val=0), dict(row, filed='2026-04-01', val=2)]
    payload = {'cik': 1, 'facts': {'us-gaap': {'NetIncomeLoss': {'units': {'USD': rows}}}}}

    def read(month, issuer='0000000001', end=fy):
        return annual_income_sign(payload, expected_cik=issuer, fiscal_year_end=end, cutoff=date(2026, month, 2))

    assert [read(m)['sign'] for m in (1, 2, 3, 4)] == [None, 'NEGATIVE', 'ZERO', 'POSITIVE']
    assert read(2) == dict(sign='NEGATIVE', reason=None, fiscal_year_end='2025-12-31', filed_on='2026-02-01')
    assert read(4, issuer=2)['reason'] == 'ISSUER_UNCONFIRMED'
    assert read(4, end=date(2025, 12, 30))['sign'] is None
    rows.append(dict(rows[-1], val=-3))
    assert read(4)['sign'] is None


def test_conflicting_primary_never_falls_through_and_later_amendment_resolves():
    row = dict(form='10-K', start='2025-01-01', end='2025-12-31', filed='2026-02-01', val=-5)
    primary = [row, dict(row, val=7)]
    group = {'NetIncomeLoss': {'units': {'USD': primary}}, 'ProfitLoss': {'units': {'USD': [dict(row, val=3)]}}}
    payload = {'cik': 1, 'facts': {'us-gaap': group}}
    def read(day):
        return annual_income_sign(payload, expected_cik=1, fiscal_year_end=date(2025,12,31), cutoff=day)
    assert read(date(2026,2,1))['reason'] == 'ANNUAL_VALUE_CONFLICT'
    primary.append(dict(row, form='10-K/A', filed='2026-02-03', val=0))
    assert read(date(2026,2,2))['reason'] == 'ANNUAL_VALUE_CONFLICT'
    assert read(date(2026,2,3))['sign'] == 'ZERO'
    del group['NetIncomeLoss']
    assert read(date(2026,2,3))['sign'] == 'POSITIVE'


def test_year_specific_taxonomy_and_unusable_dates():
    row = dict(form='20-F', start='2024-01-01', end='2024-12-31', filed='2025-02-01', val=-2)
    later = dict(row, start='2025-01-01', end='2025-12-31', filed='2026-02-01', form='10-K', val=2)
    payload = {'cik': 1, 'facts': {'ifrs-full': {'ProfitLoss': {'units': {'EUR': [row]}}},
                                   'us-gaap': {'NetIncomeLoss': {'units': {'USD': [later]}}}}}
    def read(end):
        return annual_income_sign(payload, expected_cik=1, fiscal_year_end=end, cutoff=date(2026,2,1))
    assert read(date(2024,12,31))['sign'] == 'NEGATIVE'
    assert read(date(2024,12,30))['reason'] == 'FISCAL_YEAR_END_MISMATCH'
    assert read(date(2027,12,31))['reason'] == 'INVALID_ASSESSMENT_DATE'


def test_latest_filing_resolves_earlier_ambiguous_start_dates():
    year_end = date(2025, 12, 31)
    original = dict(form='10-K', start='2025-01-01', end=year_end.isoformat(), filed='2026-02-01', val=-2)
    amendment = dict(original, form='10-K/A', filed='2026-03-01', val=3)
    rows = [original, dict(original, start='2025-01-02'), amendment]
    payload = {'cik': 1, 'facts': {'us-gaap': {'NetIncomeLoss': {'units': {'USD': rows}}}}}

    def read(cutoff):
        return annual_income_sign(payload, expected_cik=1, fiscal_year_end=year_end, cutoff=cutoff)

    assert read(date(2026, 2, 28))['reason'] == 'ANNUAL_PERIOD_AMBIGUOUS'
    assert read(date(2026, 3, 1)) == dict(fiscal_year_end='2025-12-31', filed_on='2026-03-01',
                                          sign='POSITIVE', reason=None)
    rows.append(dict(amendment, start='2025-01-02'))
    assert read(date(2026, 3, 1))['reason'] == 'ANNUAL_PERIOD_AMBIGUOUS'
