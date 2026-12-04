"""Private reader comparison on synthetic SEC vectors and synthetic market ranks."""
from copy import deepcopy
from datetime import datetime, timedelta
import json
from pathlib import Path

import pytest

from investment_system.research.private_kis_reference import official_reference
from investment_system.research.reader_impact import _counts, digest, reader_impact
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
    def row(score, rank):
        return dict(axes={axis: {'score': score} for axis in ('Q', 'G', 'V')}, total=score, private_rank_market=rank)
    companies = {'a': ['share', 'alias'], 'b': ['peer'], 'c': ['loses']}
    before = dict(share=row(None, None), alias=row(None, None), peer=row(40, 1), loses=row(10, 2))
    after = dict(share=row(50, 1), alias=row(50, None), peer=row(40, 2), loses=row(None, None))
    report = _counts(companies, {'a', 'c'}, before, after)
    assert report['market_rank'] == dict(gained=1, moved=1, lost=1, unchanged_ranked=0, unchanged_unranked=0)
    assert report['score_fields'] == dict(Q=2, G=2, V=2, total=2)
    assert report['rank_only'] == 1 and report['score_or_rank_changed'] == 3
