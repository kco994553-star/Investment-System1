"""Only constructed inputs. No operational roster, quotes or external services."""
from copy import deepcopy
from hashlib import sha256
import gzip
import json
from pathlib import Path
from random import Random
import runpy

import pytest

from investment_system.qgv.v2_factors import CALC_VERSION
from investment_system.research import operating_population_pack as pack
from investment_system.research.candidate_pack import reconcile_candidate_pack
from investment_system.research.common_classification.subindustry_scope import PARENT_SECTOR
from investment_system.research.exp_deciles import schedule


def synthetic(count=4, *, phase='QG', full_dictionary=False):
    evaluation = '2026-11-13'
    cutoff = evaluation + 'T23:00:00Z'
    groups = sorted(PARENT_SECTOR) if full_dictionary else ['it_hardware', 'network_access']
    history = dict(version=pack.intervals.VERSION, groups=groups, rows=[])
    roster, common, books, bindings, closes = {}, {}, [], [], {}
    date = schedule.previous_session(evaluation)
    days = [evaluation]
    for _ in range(59):
        days.append(date.isoformat())
        date = schedule.previous_session(date)
    sources = {}
    for i in range(count):
        symbol = f'SYN{i:03}'
        k, issuer, security = 'TEST:' + symbol, f'issuer{i}', f'security{i}'
        industry = groups[i % len(groups)]
        sector = PARENT_SECTOR[industry]
        roster[k] = dict(issuer_id=issuer, security_id=security, rank_key=k, symbol=symbol,
                         display_name=f'합성 기업 {i}', reporting_form='10-K')
        history['rows'].append(dict(company_id=k, issuer_id=issuer, status='ASSIGNED', sector_id=sector,
                                    industry_id=industry, confirmed_at='2026-11-01T00:00:00Z',
                                    valid_from='2026-11-01', valid_to=None, end_known_at=None,
                                    incorporation_country='US', headquarters_country='US'))
        # The last company is unranked. Equal-score representatives keep their published order.
        ranked = i < count - 1
        axes = {a: dict(score=50 if ranked or a != 'V' else None,
                        reason=None if ranked or a != 'V' else 'INPUT_MISSING') for a in pack.AXES}
        common[k] = dict(rank_key=k, rank_symbol=symbol, representative_key=k if ranked else None,
                         private_rank_market=i+1 if ranked else None, private_rank_industry=None,
                         private_rank_sector=None, scope_rank_reason=None, total=50 if ranked else None,
                         total_reason=None if ranked else 'THREE_AXES_REQUIRED', axes=axes,
                         factors={f: dict(score=0, reason=None) for f in pack.qgv_v2.FACTORS})
        ready = phase == 'QGV' and ranked
        book_reason = 'PRICE_PHASE_PENDING' if phase == 'QG' else 'INPUT_MISSING'
        books.append(dict(company_id=k, issuer_id=issuer, security_id=security, sector_id=sector,
                          axes=dict(Q=0, G=40, V=42 if ready else None), total=37 if ready else None,
                          universe_rank=i+1 if ready else None,
                          primary_reason={} if ready else {'V':book_reason, 'total':book_reason}))
        bindings.append(dict(company_id=k, series_id=None, symbol=None, measures_sha256=None))
        closes[security] = {d: 100 + (j+i) % 11 for j, d in enumerate(reversed(days))}
    for field, membership in [('private_rank_sector','sector_id'), ('private_rank_industry','industry_id')]:
        seq = {}
        for assignment in history['rows'][:-1]:
            key = assignment[membership]
            seq[key] = seq.get(key, 0) + 1
            common[assignment['company_id']][field] = seq[key]
    ref = dict(universe_id='market-candidate', universe_version='synthetic-v1', valuation_date=evaluation,
               as_of=cutoff, sha256='b'*64)
    return dict(generation=dict(generation_id='fixture-generation', data_kind='SYNTHETIC', evaluation_day=evaluation,
                                score_reference_id='common-fixture', classification_version='fixture-class-v1',
                                country_dictionary_version='country-v1', companies=roster, company_ids_sha256=pack.digest(sorted(roster)), sector_reference=ref),
                common=dict(schema='kis-qgv/2', calc_version=CALC_VERSION, total_policy='THREE_AXES_REQUIRED_PRIVATE_OUTPUT',
                            official_publication_replaced=False, TARGET_modified=False, layer='OWNER_PRIVATE', rank_policy='official-ticker-key/1',
                            rank_classification=dict(version=pack.intervals.VERSION, valuation_date=evaluation,
                                                     sha256=pack.digest(history)),
                            price_basis_date=evaluation, calculated_at=cutoff, rows=common),
                classification=history,
                sector=dict(schema_version='sector-qgv-market-cohort/1', model_version=pack.MODEL,
                            rank_scope='OPERATING_UNIVERSE', phase=phase,
                            price_clearance_sha256='f'*64 if phase=='QGV' else None, reference_population=ref.copy(),
                            valuation_date=evaluation, as_of=cutoff, display_members_sha256=pack.digest(sorted(roster)),
                            rows=books),
                technical_roster=dict(evaluation_day=evaluation, companies=bindings), technical_sources=sources,
                index_input=dict(close_basis='synthetic-close', closes=closes),
                price_lights={'market':dict(lit=False, date=evaluation, reason='NOT_LIT', last_close=12345)})


def build(bundle):
    return pack.build_pack(bundle, input_sha256=pack.digest(bundle))


def companies(result):
    return [dict(zip(result['companies']['columns'], row, strict=True)) for row in result['companies']['rows']]


def test_two_phases_share_contract_and_ranks_have_scoped_denominators():
    partial = build(synthetic())
    full = build(synthetic(phase='QGV'))
    assert partial['companies']['columns'] == full['companies']['columns']
    a, b, c, d = companies(partial)
    assert [r['private_rank_market'] for r in (a,b,c,d)] == [1,2,3,None]
    assert (c['private_rank_market_n'], c['private_rank_sector_n'], c['private_rank_industry_n']) == (3,2,2)
    assert (d['private_rank_market_n'], d['private_rank_sector_n']) == (3,1)
    assert a['sector_model_q'] == '0' and a['sector_model_total'] is a['sector_model_v'] is None
    assert a['sector_model_rank_n'] == 0 and a['null_reasons']['sector_model_rank'] == 'PRICE_PHASE_PENDING'
    assert companies(full)[0]['sector_model_rank_n'] == 3 and companies(full)[0]['sector_model_v'] == '42'
    assert d['total'] is None and d['null_reasons']['v'] == 'INPUT_MISSING'
    assert partial['sector_model_order'] == [r['company_id'] for r in companies(partial)]
    pending = synthetic()
    pending['sector'] = None
    p = companies(build(pending))[0]
    assert p['sector_model_q'] is None and p['null_reasons']['sector_model_q'] == 'SECTOR_BATCH_PENDING'


def test_asof_group_revision_technical_values_lights_and_aliases():
    b = synthetic()
    # After the evaluation cutoff a known assignment is closed. Do not leak the future end.
    b['classification']['rows'][0].update(valid_to='2026-11-16', end_known_at='2026-11-16T00:00:00Z')
    b['common']['rank_classification']['sha256'] = pack.digest(b['classification'])
    b['common']['rows']['TEST:ALIAS'] = {'private_rank_market':None, 'representative_key':'TEST:SYN001'}
    handoff = runpy.run_path(str(Path(__file__).parents[2]/'tools/kis_contract_fixture.py'))['handoff_fixtures']()
    doc = handoff['normal-result.json']['measures']
    pin = pack.digest(doc)
    b['technical_roster']['companies'][0].update(series_id=doc['series_id'], symbol=doc['symbol'], measures_sha256=pin)
    b['generation']['companies']['TEST:SYN000']['symbol'] = doc['symbol']
    b['technical_sources'][pin] = doc
    result = build(b)
    a = companies(result)[0]
    assert a['valid_from'] == '2026-11-01' and a['valid_to'] is None
    assert a['momentum_3m'] == doc['metrics']['momentum_3m']['value']
    assert a['momentum_6m'] is None and a['null_reasons']['momentum_6m']
    assert result['rank_aliases']['rows'] == [['TEST:ALIAS','TEST:SYN001']]
    group = result['group_index']
    market = [r for r in group['rows'] if r[0]=='market']
    assert len(market) == 60 and len(group['rows']) == 300 and market[0][4] == '100'
    assert group['composition_as_of'] == result['evaluation_day'] and group['display_label'] == '현재 구성 기준 · 과거 구성 변화 미반영'
    assert result['price_lights']['rows'] == [['market','2026-11-13',False,'NOT_LIT'],['credit',None,None,'NO_DATA']]
    assert '12345' not in str(result['price_lights'])
    b['index_input']['closes']['security0'].pop(result['evaluation_day'])
    changed = build(b)
    assert changed['group_index']['series_revision'] != group['series_revision']
    assert companies(changed)[0]['null_reasons']['daily_return_pct'] == 'ADJACENT_CLOSE_MISSING'


def test_incomplete_index_pins_membership_at_cutoff():
    bundle = synthetic()
    roster = bundle['generation']['companies']
    roster['TEST:SYN000']['security_id'] = None
    history = bundle['classification']
    evaluation = bundle['generation']['evaluation_day']
    history['rows'][0].update(valid_from=evaluation, confirmed_at=evaluation + 'T20:00:00Z')
    issuers = {key: row['issuer_id'] for key, row in roster.items()}

    def index_at(time):
        cutoff = evaluation + time
        selected = pack.intervals.as_of(history, issuers, evaluation, cutoff)
        return pack.index_table(bundle['index_input'], roster, history, evaluation, cutoff, selected)[0]

    earlier = index_at('T19:00:00Z')
    later = index_at('T20:00:00Z')
    assert earlier['composition_sha256'] != later['composition_sha256']
    assert index_at('T23:00:00Z') == later
    for group in (earlier, later):
        assert group['rows'] == []
        assert group['null_reason'] == 'REPRESENTATIVE_IDENTITY_INCOMPLETE'
    reps = {key: (row['issuer_id'], row['security_id']) for key, row in roster.items()}
    membership = {row['company_id']: [row['sector_id'], row['industry_id']] for row in history['rows']}
    membership['TEST:SYN000'] = [None, None]
    assert earlier['composition_sha256'] == pack.digest(dict(
        as_of='2026-11-13', representatives=reps, classification=pack.digest(history), membership=membership))


def test_input_basis_and_rank_errors():
    b = synthetic()
    with pytest.raises(ValueError, match='INPUT_PIN'):
        pack.build_pack(b, input_sha256='0'*64)
    for section, field, value in [('technical_roster','evaluation_day','2026-11-12'),
                                  ('sector','model_version','sector-qgv-default/0.1.0'),
                                  ('sector','display_members_sha256','a'*64), ('common','price_basis_date','2026-11-12')]:
        edited = deepcopy(b)
        edited[section][field] = value
        with pytest.raises(ValueError):
            build(edited)
    b['common']['rows']['TEST:SYN001']['private_rank_market'] = 1
    with pytest.raises(ValueError, match='RANK_SEQUENCE'):
        build(b)


def test_delivery_and_candidate_comparison():
    b = synthetic()
    result = build(b)
    asset, receipt = pack.encode_pack(result)
    assert gzip.decompress(asset) == pack.json_bytes(result)
    assert pack.encode_pack(result)[0] == asset
    candidate = dict(result, schema='screen-population-pack/1', population_id='candidate')
    raw = pack.json_bytes(candidate)
    ref = dict(company_ids_sha256=pack.digest(sorted(b['generation']['companies'])))
    audit = reconcile_candidate_pack(asset, raw, operating_reference=dict(ref, sha256=receipt['sha256']),
                                     candidate_reference=dict(ref, sha256=sha256(raw).hexdigest()))
    assert audit['operating']['companies'] == 4
    for n in (900000, 900001, 1800000):
        scaled = {'fixture':'x'*(n-len(pack.json_bytes({'fixture':''})))}
        assert pack.encode_pack(scaled)[1]['exceeds_half'] == (n > 900000)
    with pytest.raises(ValueError, match='JSON_SIZE'):
        pack.encode_pack({'fixture':'x'*1800000})


def test_operating_scale():
    result = build(synthetic(504, full_dictionary=True))
    _, receipt = pack.encode_pack(result)
    assert len(result['companies']['rows']) == 504
    print('504 synthetic:', receipt, 'group rows:', len(result['group_index']['rows']))


def test_sort_numeric_ties_missing_last_and_missing_group_identity():
    b = synthetic()
    for src, value in zip(b['common']['rows'].values(), ('2', '11', '2', None), strict=True):
        src['factors']['q_profitability'] = dict(score=value, reason='INPUT_MISSING' if value is None else None)
    result = build(b)
    order = result['sort_orders']
    assert order['orders'][order['by_field']['q_profitability']['asc']] == [0, 2, 1, 3]
    assert order['orders'][order['by_field']['q_profitability']['desc']] == [1, 0, 2, 3]
    b['generation']['companies']['TEST:SYN003']['security_id'] = None
    b['sector'] = None
    group = build(b)['group_index']
    assert group['rows'] == [] and group['null_reason'] == 'REPRESENTATIVE_IDENTITY_INCOMPLETE'


def test_operating_scale_with_populated_columns():
    b = synthetic(504, phase='QGV', full_dictionary=True)
    template = runpy.run_path(str(Path(__file__).parents[2]/'tools/kis_contract_fixture.py'))['handoff_fixtures']()
    template = template['normal-result.json']['measures']
    rng = Random(504)
    for binding in b['technical_roster']['companies']:
        k = binding['company_id']
        doc = deepcopy(template)
        doc.update(series_id=k, symbol=b['generation']['companies'][k]['symbol'])
        for metric in doc['metrics'].values():
            metric.update(value=str(round(rng.random()*100, 10)), null_reasons=[], state='VALUE')
        pin = pack.digest(doc)
        binding.update(series_id=k, symbol=doc['symbol'], measures_sha256=pin)
        b['technical_sources'][pin] = doc
        for factor in b['common']['rows'][k]['factors'].values():
            factor['score'] = round(rng.random()*100, 10)
    result = build(b)
    _, receipt = pack.encode_pack(result)
    print('504 populated synthetic:', receipt)
    assert result['sector_model']['phase'] == 'QGV' and receipt['json_bytes'] <= pack.MAX_BYTES


def test_public_private_classification_version_and_interval_gap():
    b = synthetic()
    with pytest.raises(ValueError, match='CLASSIFICATION_VERSION_MISMATCH'):
        pack.build_pack(b, input_sha256=pack.digest(b), public_classification_version='older-public-edition')
    b['classification']['rows'][0].update(valid_to='2026-11-13', end_known_at='2026-11-13T00:00:00Z')
    b['common']['rank_classification']['sha256'] = pack.digest(b['classification'])
    r = b['common']['rows']['TEST:SYN000']
    r.update(private_rank_sector=None, private_rank_industry=None, scope_rank_reason='GAP')
    b['common']['rows']['TEST:SYN002'].update(private_rank_sector=1, private_rank_industry=1)
    b['sector'] = None
    result = pack.build_pack(b, input_sha256=pack.digest(b), public_classification_version='fixture-class-v1')
    first = companies(result)[0]
    assert first['classification_status'] == 'unclassified' and first['classification_reason'] == 'GAP'
    assert first['private_rank_market'] == 1 and first['private_rank_sector_n'] is None
    assert first['null_reasons']['private_rank_industry'] == 'GAP'


def test_cli_publishes_complete_bytes_and_preserves_previous_on_bad_input(tmp_path):
    import subprocess
    import sys
    b = synthetic()
    source, output = tmp_path/'source.json', tmp_path/'pack.json.gz'
    source.write_bytes(pack.json_bytes(b))
    cli = Path(__file__).parents[2]/'tools/build_operating_population_pack.py'
    command = [sys.executable, str(cli), '--input', str(source), '--out', str(output), '--input-sha256']
    result = subprocess.run([*command, pack.digest(b)], check=True, capture_output=True, text=True)
    original = output.read_bytes()
    assert json.loads(result.stdout)['json_bytes'] == len(gzip.decompress(original))
    assert subprocess.run([*command, 'wrong-pin'], capture_output=True).returncode != 0
    assert output.read_bytes() == original


@pytest.mark.parametrize('duplicate', [False, True])
@pytest.mark.parametrize('incomplete', [False, True])
def test_index_requires_unique_complete_representatives_without_losing_companies(duplicate, incomplete):
    bundle = synthetic()
    bundle['sector'] = None
    roster = list(bundle['generation']['companies'].values())
    if duplicate:
        roster[-1]['issuer_id'] = roster[1]['issuer_id']
        bundle['classification']['rows'][-1]['issuer_id'] = roster[1]['issuer_id']
        bundle['common']['rank_classification']['sha256'] = pack.digest(bundle['classification'])
    if incomplete:
        roster[2]['security_id'] = None
    result = build(bundle)
    assert len(companies(result)) == 4
    group = result['group_index']
    if duplicate or incomplete:
        assert group['rows'] == [] and group['series_revision'] is None
        assert group['null_reason'] == 'REPRESENTATIVE_IDENTITY_INCOMPLETE'
    else:
        assert group['rows'] and group['null_reason'] is None
