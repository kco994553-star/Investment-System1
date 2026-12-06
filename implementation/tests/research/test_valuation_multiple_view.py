"""Synthetic observations only, including every price and financial."""
from copy import deepcopy
from decimal import Decimal as D

import pytest

from investment_system.research import valuation_multiple_view as v
from tests import test_qgv_official as official


def example(audience='PRIVATE'):
    day = '2026-09-01'
    basis = dict(synthetic_fixture=True, audience=audience, currency='USD', price_day=day, cutoff=day+'T22:00:00Z', price_receipt='a'*64)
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
    ('per','eps_ttm_diluted','value','-1','LOSS'),
    ('pbr','common_bps','value','0','NONPOSITIVE_FUNDAMENTAL'),
    ('psr','issuer_mcap','value','0','NONPOSITIVE_PRICE_OR_CAPITAL'),
    ('ev_ebitda','da','value','-2','INVALID_DA_SIGN'),
    ('p_fcf','capex','value','-2','INVALID_CAPEX_SIGN'), ('p_fcf','capex','value','70','ZERO_FUNDAMENTAL'),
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
    row = v.display_row(snapshot,basis)['metrics'][metric]
    assert row['value'] is None and row['reason'] == reason


def test_zero_dividend_and_public_private_isolation():
    s,b = example()
    s['fields']['common_dps_ttm']['value']='0'
    assert v.display_row(s,b)['metrics']['dividend_yield']['value']=='0'
    s, private = example('PRIVATE')
    assert v.display_row(s,private)['metrics']['per']['value']=='10'
    public = dict(private, audience='PUBLIC')
    assert all(row['value'] is None for row in v.display_row(s,public)['metrics'].values())
    assert all(row['value'] is None for row in v.display_row(example('PUBLIC')[0],private)['metrics'].values())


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


def test_personal_replacements_and_public_price_boundary():
    import json
    from pathlib import Path
    from investment_system.qgv.type_config import load_official_type_config
    from investment_system.qgv.dcf_parameters import load_default_dcf_parameters

    snap, basis = example('PRIVATE')
    basis.update(population='operating-504', roster_version='fixture/1')
    fixture = Path(__file__).resolve().parents[1] / 'fixtures/qgv_v2_vectors_v1.json'
    source = json.loads(fixture.read_text())['cases'][0]['input']
    companies, quotes = source['companies'], source['synthetic_market']
    snapshots = {}
    for index, (key, company) in enumerate(companies.items()):
        issuer = str(index + 1).zfill(10)
        company.update(cik=issuer, in_cross_section=True, industry_group='synthetic-industry')
        data = deepcopy(snap)
        data['issuer_id'] = issuer
        for field in data['fields'].values():
            field['issuer_id'] = issuer
        if index > 1:
            data['fields']['price']['value'] = str(20 + index)
        snapshots[key] = data
        if key in quotes and quotes[key] is not None:
            quotes[key].update(source='KIS', receipt=basis['price_receipt'], price_day=basis['price_day'],
                               issuer_id=issuer, currency='USD', price=int(data['fields']['price']['value']))
    opts = dict(type_config=load_official_type_config().to_dict(), parameters=load_default_dcf_parameters())
    def score(slot, metric):
        return v.score_personal_multiples(companies, quotes, snapshots, basis, slot, metric, **opts)
    before = v.qgv_v2.score_universe(companies, quotes, **opts)
    first, second = list(companies)[:2]
    expected = {'per': D('.1'), 'ev_ebitda': D(1)/12, 'peg': D(2), 'p_fcf': D('.05'),
                'pbr': D('.2'), 'psr': D('.5'), 'dividend_yield': D(5)}
    for slot, choices in v.SLOTS.items():
        for metric in choices:
            out = score(slot, metric)
            row = out['rows'][first]
            assert D(row['signal']) == expected[metric]
            assert row['percentile'] == out['rows'][second]['percentile']
            assert row['valid_issuers'] == len(companies)
            assert row['gate'] == before[first]['value_trap_gate']
            assert any(x['personal_v']['score'] != before[k]['axes']['V']['score'] for k,x in out['rows'].items())
            assert any(x['personal_total'] != before[k]['total'] for k,x in out['rows'].items())
    assert before == v.qgv_v2.score_universe(companies, quotes, **opts)
    snapshots[first]['fields']['common_dps_ttm']['value'] = '0'
    assert score('shareholder_return','dividend_yield')['rows'][first]['percentile'] == 0
    positive = score('earnings', 'per')['rows']
    for key in (first, second):
        snapshots[key]['fields']['eps_ttm_diluted']['value'] = '-1'
    snapshots[second]['fields']['eps_ttm_diluted']['value'] = '-2'
    result = score('earnings', 'per')
    summary = result['cohort_summary']['operating-504']
    assert summary['loss_count'] == 2 and summary['known_profitability'] == len(companies)
    assert summary['profitable_valid'] == len(companies)-2
    assert D(summary['median']) > 0 and D(summary['mean']) > 0
    loss = result['rows']
    for key in (first, second):
        assert not loss[key]['floor_applied']
        assert loss[first]['percentile'] > loss[second]['percentile']
        assert D(loss[key]['signal']) < 0
        assert loss[key]['valid_issuers'] == positive[key]['valid_issuers']
        assert loss[key]['personal_v']['score'] <= positive[key]['personal_v']['score']
        assert loss[key]['personal_total'] <= positive[key]['personal_total']
        assert v.display_row(snapshots[key], basis)['metrics']['per']['value'] is None
    for key in list(companies)[7:]:
        snapshots[key]['fields']['eps_ttm_diluted']['value'] = None
    rows = score('earnings', 'per')['rows']
    assert (rows[first]['valid_issuers'], rows[first]['reason']) == (7, 'INSUFFICIENT_COHORT')
    assert rows[list(companies)[7]]['percentile'] is None
    companies[second]['cik'] = companies[first]['cik']
    with pytest.raises(ValueError, match='DUPLICATE_REPRESENTATIVE'):
        score('earnings', 'per')
    basis['audience'] = 'PUBLIC'
    with pytest.raises(ValueError, match='PRIVATE_PRICE_REQUIRED'):
        score('earnings', 'per')
    public, pb = example('PUBLIC')
    del pb['synthetic_fixture']
    assert {m['reason'] for m in v.display_row(public,pb)['metrics'].values()} == {'PUBLIC_PRICE_NOT_APPROVED'}

def test_loss_years_requires_five_pinned_consecutive_fiscal_years():
    snapshot, basis = example()
    snapshot['latest_fy'] = 2025
    snapshot['annual_eps'] = {str(y): dict(snapshot['fields']['eps_ttm_diluted'], fy=y,
        period='FY', period_start=f'{y}-01-01', period_end=f'{y}-12-31',
        value='-1' if y in (2021, 2024) else '0') for y in range(2021, 2026)}
    assert v.loss_years(snapshot, basis) == 2
    del snapshot['annual_eps']['2022']
    assert v.loss_years(snapshot, basis) is None
