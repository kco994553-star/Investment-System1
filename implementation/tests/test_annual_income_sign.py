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
