"""Synthetic observations only, including every price and financial."""
from copy import deepcopy
from decimal import Decimal as D

import pytest

from investment_system.research import valuation_multiple_view as v
from tests import test_qgv_official as official


def example(audience='PUBLIC'):
    day = '2026-09-01'
    basis = dict(audience=audience, currency='USD', price_day=day, cutoff=day+'T22:00:00Z', price_receipt='a'*64)
    snapshot = dict(issuer_id='test-only', share_basis='split-and-class-A', fields={})
    inputs = dict(price='20', eps_ttm_diluted='2', common_bps='4', issuer_mcap='1000', revenue='500',
                  enterprise_value='1200', ebit='80', da='20', cfo='70', capex='20', eps_growth_3y='0.2',
                  common_dps_ttm='1')
    for variant in v.VARIANTS.values():
        for spec in v.CATALOG[variant]['inputs']:
            key = spec['field']
            obs = dict(spec, currency='USD', issuer_id=snapshot['issuer_id'], share_basis=snapshot['share_basis'],
                       value=inputs[key], period_end='2026-06-30', period_start='2025-07-01',
                       available_at='2026-08-20T12:00:00Z', source_scope='PUBLIC')
            if key in v.PRICE_FIELDS:
                obs.update(price_source=v.PRICE_SOURCES[audience], source_scope=audience, period_end=day,
                           price_receipt=basis['price_receipt'], available_at=day+'T21:00:00Z')
            snapshot['fields'][key] = obs
    return snapshot, basis


def test_seven_producer_values():
    data = v.display_row(*example())['metrics']
    assert {k:D(x['value']) for k,x in data.items()} == dict(per=10,pbr=5,psr=2,ev_ebitda=12,p_fcf=20,peg=D('.5'),dividend_yield=5)
    assert data['dividend_yield']['unit'] == 'percent'
    assert all(x['reason'] is None for x in data.values())


@pytest.mark.parametrize('metric,field,key,bad,reason', [
    ('per','eps_ttm_diluted','value','-1','NONPOSITIVE_FUNDAMENTAL'),
    ('pbr','common_bps','value','0','NONPOSITIVE_FUNDAMENTAL'),
    ('psr','issuer_mcap','value','0','NONPOSITIVE_PRICE_OR_CAPITAL'),
    ('ev_ebitda','da','value','-2','INVALID_DA_SIGN'),
    ('p_fcf','capex','value','-2','INVALID_CAPEX_SIGN'), ('p_fcf','capex','value','70','NONPOSITIVE_FUNDAMENTAL'),
    ('p_fcf','capex','period_start','2025-07-02','PERIOD_OR_UNIT_MISMATCH'),
    ('peg','eps_growth_3y','value','0','NONPOSITIVE_EPS_OR_GROWTH'),
    ('dividend_yield','common_dps_ttm','value',None,'INPUT_MISSING'),
    ('per','eps_ttm_diluted','currency','JPY','CURRENCY_MISMATCH'),
    ('per','eps_ttm_diluted','share_basis','ADR-unverified','SHARE_BASIS_MISMATCH'),
    ('per','eps_ttm_diluted','available_at','2026-09-02T01:00:00Z','FUTURE_INPUT'),
    ('per','price','period_end','2026-08-31','PRICE_BASIS_MISMATCH'),
    ('per','price','price_receipt','b'*64,'PRICE_BASIS_MISMATCH'),
])
def test_null_reasons(metric, field, key, bad, reason):
    snapshot,basis = example()
    snapshot['fields'][field][key] = bad
    assert v.display_row(snapshot,basis)['metrics'][metric] == dict(value=None,reason=reason,
                                                        unit='percent' if metric=='dividend_yield' else 'multiple')


def test_zero_dividend_and_public_private_isolation():
    s,b = example()
    s['fields']['common_dps_ttm']['value']='0'
    assert v.display_row(s,b)['metrics']['dividend_yield']['value']=='0'
    s, private = example('PRIVATE')
    assert v.display_row(s,private)['metrics']['per']['value']=='10'
    public = dict(private, audience='PUBLIC')
    assert all(row['value'] is None for row in v.display_row(s,public)['metrics'].values())
    assert all(row['value'] is None for row in v.display_row(example()[0],private)['metrics'].values())


def test_display_options_leave_official_231_scores_ranks_and_gates_identical():
    financials = official.base_payload()
    before,_ = official.build(financials)
    snapshot,basis = example()
    saved = deepcopy(snapshot)
    for slot, metrics in v.SLOTS.items():
        for m in metrics:
            assert not v.select_personal(slot,m)['official']
            assert m in v.display_row(snapshot,basis)['metrics']
    with pytest.raises(ValueError):
        v.select_personal('v_expectation_check','per')
    after,_ = official.build(financials)
    assert snapshot == saved
    assert before['calc_version'] == 'qgv2-calc/2026-10-23.1' and before['coverage']['ranked']>0
    assert before == after
