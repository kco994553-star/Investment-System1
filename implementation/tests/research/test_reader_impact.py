"""Private reader comparison on synthetic SEC vectors and synthetic market ranks."""
from copy import deepcopy
from datetime import datetime, timedelta
import json
from pathlib import Path

import pytest

from investment_system.qgv.qgv_v2 import FACTORS
from investment_system.research.private_kis_reference import official_reference
from investment_system.research.reader_impact import _counts, _unranked_groups, digest, reader_impact
from investment_system.universe.sec_qgv2 import empty_record, load_config, publish
from investment_system.universe.sec_universe_shares import universe_codes


def published(financial):
    return publish(financial['records'], financial['target'], as_of=datetime.fromisoformat(financial['as_of']),
                   cfg=load_config(), stale_after=timedelta(seconds=financial['stale_after_seconds']),
                   shard_index=financial['last_shard_index'], registry_sha256=financial['registry_sha256'])


@pytest.fixture(scope='module')
def example():
    vector = Path(__file__).parents[1] / 'fixtures/sec_qgv2_vectors_v1.json'
    f = json.loads(vector.read_text())['base']
    f['records'] = {k: f['records'].get(k) or empty_record() for k in universe_codes()}
    f = published(f)
    date = dict(day='2026-10-23', calculated_at='2026-10-24T04:00:00Z')
    baseline = official_reference(f, {}, {}, **date, expected_payload_hash=digest(f),
                                  expected_links_hash=digest({}), expected_contract_hashes={})
    del baseline['private_raw_detail']
    baseline['raw_detail_state'] = 'REBUILDABLE_NOT_IN_VIEW'
    classification = dict(version='common-subindustry/3', grade='EVALUATED', valuation_date='2026-10-12',
                          reviewed_on='2026-10-12', groups={}, rows=[])
    pins = dict(baseline_sha256=digest(f), baseline_packet_sha256=digest(baseline),
                classification_sha256=digest(classification), links_sha256=digest({}),
                contract_hashes={}, monthends={}, monthends_sha256=digest({}))
    return f, classification, date | pins


def run(example, shadow, **options):
    baseline, classification, pins = example
    return reader_impact(baseline, shadow, {}, {}, classification, **(pins | {'shadow_sha256': digest(shadow)} | options))


def test_same_batch_has_no_impact(example):
    report = run(example, example[0])
    assert report['universe_securities'] == 504
    assert report['issuers'] > 0 and report['unresolved_securities'] > 0
    assert report['extracted_input_changed'] == report['score_or_rank_changed'] == 0
    assert sum(report['market_rank'].values()) == report['issuers']


def test_paired_reader_change_rescores_cross_section(example):
    shadow = deepcopy(example[0])
    row = next(r for r in shadow['records'].values() if r['metrics'].get('roic') is not None)
    row['metrics']['roic'] = 9
    report = run(example, published(shadow))
    assert report['extracted_input_changed'] == 1
    assert report['score_fields']['Q'] > 1
    assert report['score_or_rank_changed_without_input_change'] > 0


@pytest.mark.parametrize(('field', 'reason'), [('cik', 'ROW_BASIS'), ('source_sha256', 'ROW_BASIS'),
                                                ('acquired_at', 'ROW_BASIS')])
def test_changed_evidence_is_rejected(example, field, reason):
    shadow = deepcopy(example[0])
    next(iter(shadow['records'].values()))[field] = 'different'
    with pytest.raises(ValueError, match=reason):
        run(example, shadow)


@pytest.mark.parametrize(('pin', 'reason'), [('baseline_packet_sha256', 'ARCHIVED_BASELINE'),
                                              ('monthends_sha256', 'MONTHEND_PIN'),
                                              ('shadow_sha256', 'SOURCE_PIN')])
def test_wrong_pin_fails(example, pin, reason):
    with pytest.raises(ValueError, match=reason):
        run(example, example[0], **{pin: '0' * 64})


def test_market_rank_includes_indirect_moves_and_counts_a_share_class_once():
    companies = {'a': ['share', 'alias'], 'b': ['peer'], 'c': ['loses']}
    before = dict(share=_score_row(None, None), alias=_score_row(None, None), peer=_score_row(40, 1), loses=_score_row(10, 2))
    after = dict(share=_score_row(50, 1), alias=_score_row(50, None), peer=_score_row(40, 2), loses=_score_row(None, None))
    report = _counts(companies, {'a', 'c'}, before, after)
    assert report['market_rank'] == dict(gained=1, moved=1, lost=1, unchanged_ranked=0, unchanged_unranked=0)
    assert report['score_fields'] == dict(Q=2, G=2, V=2, total=2)
    assert report['rank_only'] == 1 and report['score_or_rank_changed'] == 3


def _score_row(score, rank):
    return dict(axes={axis: {'score': score} for axis in ('Q', 'G', 'V')},
                factors={key: {'score': score} for key in FACTORS}, total=score, private_rank_market=rank)


def test_factor_change_can_leave_axis_and_rank_unchanged():
    before = {k: _score_row(None, None) for k in ('listing', 'alias')}
    after = deepcopy(before)
    for row in after.values():
        row['factors'][FACTORS[0]]['score'] = 0
    report = _counts({'issuer': list(before)}, set(), before, after)
    assert report['factor_fields'][FACTORS[0]] == report['factor_changed'] == report['factor_only'] == 1
    assert report['score_or_rank_changed'] == report['extracted_input_changed'] == 0


def test_unranked_cohort_uses_baseline_axes_and_full_universe_ranks():
    companies = {'a': ['aa', 'ab'], 'b': ['bb'], 'c': ['cc']}
    baseline = {'records': {k: {'cik': cik, 'profile': 'GENERAL'} for cik, keys in companies.items() for k in keys}}
    before = {k: _score_row(None, None) for k in baseline['records']}
    for k in companies['a']:
        for axis in ('Q', 'G'):
            before[k]['axes'][axis]['score'] = 40
    after = deepcopy(before)
    after['ab'] = _score_row(50, 128)
    scope = {'securities': ['aa', 'ab', 'bb'], 'expected_issuers': {'v_only': 1, 'q_or_g_missing': 1}}
    result = _unranked_groups(scope, companies, baseline, before, after, {'a', 'c'})
    assert result['v_only']['issuers'] == result['v_only']['market_rank']['gained'] == 1
    assert result['q_or_g_missing']['issuers'] == result['q_or_g_missing']['market_rank']['unchanged_unranked'] == 1
    assert result['q_or_g_missing']['extracted_input_changed'] == 0
    with pytest.raises(ValueError, match='COHORT_COUNT'):
        _unranked_groups(dict(scope, securities=['aa', 'ab']), companies, baseline, before, after, set())
    before['aa']['axes']['G']['score'] = None
    with pytest.raises(ValueError, match='SHARE_CLASS_CONFLICT'):
        _unranked_groups(scope, companies, baseline, before, after, set())


def test_unranked_cohort_is_bound_to_replayed_baseline(example):
    cohort = {'baseline_packet_sha256': '0' * 64, 'securities': []}
    with pytest.raises(ValueError, match='COHORT_PIN'):
        run(example, example[0], unranked_general=cohort, unranked_general_sha256=digest(cohort))


def test_known_general_security_round_trips_through_the_cohort(example):
    financial = example[0]
    key = next(k for k, row in financial['records'].items() if row['profile'] == 'GENERAL'
               and row['cik'] and all(row['axes'][axis]['score'] is not None for axis in ('Q', 'G')))
    cohort = dict(baseline_packet_sha256=example[2]['baseline_packet_sha256'], securities=[key],
                  expected_issuers={'v_only': 1, 'q_or_g_missing': 0})
    report = run(example, financial, unranked_general=cohort, unranked_general_sha256=digest(cohort))
    assert report['unranked_general']['v_only']['market_rank']['unchanged_unranked'] == 1
    assert report['unranked_general']['q_or_g_missing']['issuers'] == 0
    assert key not in json.dumps(report)
