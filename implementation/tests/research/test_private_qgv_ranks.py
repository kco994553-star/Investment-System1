"""Synthetic end-to-end reference ranks with real input conversion and representative selection."""

from copy import deepcopy
from datetime import datetime, timedelta
import json
from pathlib import Path

import pytest

from investment_system.research.private_kis_reference import official_reference
from investment_system.research.private_qgv_ranks import digest, ranked_reference
from investment_system.universe.sec_qgv2 import empty_record, load_config, publish
from investment_system.universe.sec_universe_shares import universe_codes


@pytest.fixture(scope='module')
def inputs():
    path = Path(__file__).parents[1] / 'fixtures/sec_qgv2_vectors_v1.json'
    financial = json.loads(path.read_text())['base']
    financial['records'] = {key: financial['records'].get(key) or empty_record() for key in universe_codes()}
    financial['records']['NASDAQ:AMD']['cik'] = financial['target']['amd']['cik']
    financial = publish(financial['records'], financial['target'], as_of=datetime.fromisoformat(financial['as_of']), cfg=load_config(),
                        stale_after=timedelta(seconds=financial['stale_after_seconds']),
                        shard_index=financial['last_shard_index'], registry_sha256=financial['registry_sha256'])
    packet = official_reference(financial, {}, {}, day='2026-10-23', calculated_at='2026-10-24T04:00:00Z',
                                expected_payload_hash=digest(financial), expected_links_hash=digest({}),
                                expected_contract_hashes={})
    totals = {'NASDAQ:ABNB': 5, 'NASDAQ:ADBE': 5, 'NASDAQ:AEP': 5.0001, 'NASDAQ:AMD': 99, 'TARGET:amd': 4}
    for key, total in totals.items():
        row = packet['rows'][key]
        row.update(total=total, total_reason=None)
        for axis in ('Q', 'G', 'V'):
            row['axes'][axis]['score'] = total
    classification = dict(version='common-subindustry/3', valuation_date='2026-10-23',
                          reviewed_on='2026-10-23', grade='EVALUATED', groups={'bank_credit': 'Banking', 'utility_supply': 'Utilities'}, rows=[])
    for key, record in financial['records'].items():
        unknown = key == 'NASDAQ:AEP'
        classification['rows'].append(dict(company_id=key, issuer_id=record['cik'],
                                           status='UNKNOWN' if unknown else 'ASSIGNED', sector_id='FINANCIALS',
                                           industry_id=None if unknown else 'bank_credit'))
    return packet, financial, classification


def build(packet, financial, classification):
    return ranked_reference(packet, financial, classification,
                            packet_sha256=digest(packet), classification_sha256=digest(classification))


def test_private_ranks_use_official_representative_ties_and_unrounded_totals(inputs):
    packet, financial, classification = inputs
    original = digest(packet)
    result = build(*inputs)
    assert result['schema'] == 'kis-qgv/2' and digest(packet) == original
    assert result['rank_classification']['sha256'] == digest(classification)
    rows = result['rows']
    keys = ['NASDAQ:AEP', 'NASDAQ:ABNB', 'NASDAQ:ADBE', 'TARGET:amd', 'NASDAQ:AMD']
    assert [rows[k]['private_rank_market'] for k in keys] == [1, 2, 3, 4, None]
    assert [rows[k]['private_rank_sector'] for k in keys] == [1, 2, 3, 4, None]
    assert [rows[k]['private_rank_industry'] for k in keys] == [None, 1, 2, 3, None]
    assert rows['NASDAQ:AMD']['representative_key'] == 'TARGET:amd'
    assert sum(r['private_rank_market'] is not None for r in rows.values()) == 4


def test_private_ranks_reject_bad_pins_partial_scores_and_duplicate_bindings(inputs):
    packet, financial, classification = inputs
    with pytest.raises(ValueError, match='INPUT_PIN_MISMATCH'):
        ranked_reference(*inputs, packet_sha256='0' * 64, classification_sha256=digest(classification))
    incomplete = deepcopy(packet)
    incomplete['rows']['TARGET:amd']['axes']['V']['score'] = None
    with pytest.raises(ValueError, match='INCOMPLETE_TOTAL'):
        build(incomplete, financial, classification)
    duplicate = dict(classification, rows=classification['rows'] + classification['rows'][:1])
    with pytest.raises(ValueError, match='CLASSIFICATION_POPULATION'):
        build(packet, financial, duplicate)


def test_previous_evaluation_can_only_supply_market_ranks(inputs):
    packet, financial, classification = inputs
    current = build(*inputs)
    older = dict(classification, valuation_date='2026-10-01', reviewed_on='2026-10-02')
    result = build(packet, financial, older)
    assert result['scope_rank_reason'] == 'EVALUATION_ONLY_DATE_MISMATCH'
    assert current['scope_rank_reason'] is None
    for key, row in result['rows'].items():
        assert row['private_rank_market'] == current['rows'][key]['private_rank_market']
        assert row['representative_key'] == current['rows'][key]['representative_key']
        assert row['private_rank_sector'] is None and row['private_rank_industry'] is None


@pytest.mark.parametrize(('status', 'sector', 'industry'), [
    ('ASSIGNED', 'UTILITIES', 'bank_credit'), ('UNKNOWN', '', None), ('UNKNOWN', 0, None),
    ('UNKNOWN', 'OTHER', None), ('ASSIGNED', None, 'bank_credit'),
])
def test_reject_wrong_parent_or_invalid_sector(inputs, status, sector, industry):
    packet, financial, classification = inputs
    changed = deepcopy(classification)
    changed['rows'][0].update(status=status, sector_id=sector, industry_id=industry)
    with pytest.raises(ValueError, match='CLASSIFICATION_SCOPE'):
        build(packet, financial, changed)


def test_rank_across_sectors_and_null_reasons(inputs):
    packet, financial, classification = inputs
    changed = deepcopy(classification)
    by_id = {r['company_id']: r for r in changed['rows']}
    by_id['NASDAQ:ABNB'].update(sector_id='UTILITIES', industry_id='utility_supply')
    for key, status in [('NASDAQ:ADBE', 'NOT_APPLICABLE'), ('NASDAQ:AEP', 'CONFLICT')]:
        by_id[key].update(status=status, sector_id=None, industry_id=None)
    rows = build(packet, financial, changed)['rows']
    assert rows['NASDAQ:ABNB']['private_rank_market'] == 2
    assert rows['NASDAQ:ABNB']['private_rank_industry'] == 1
    assert rows['NASDAQ:ADBE']['scope_rank_reason'] == 'NOT_APPLICABLE'
    assert rows['NASDAQ:AEP']['scope_rank_reason'] == 'CONFLICT'
    assert rows['NASDAQ:AEP']['private_rank_sector'] is None
    assert rows['NASDAQ:ADBE']['private_rank_industry'] is None


def test_stale_roster_can_change_and_market_ranks_survive(inputs):
    packet, financial, classification = inputs
    history = dict(classification, valuation_date='2026-10-01', reviewed_on='2026-10-02', rows=[])
    row = build(packet, financial, history)['rows']['NASDAQ:AEP']
    assert row['private_rank_market'] == 1 and row['scope_rank_reason'] == 'EVALUATION_ONLY_DATE_MISMATCH'


@pytest.mark.parametrize(('valuation', 'review'), [
    ('2026-10-22', '2026-10-21'), ('2026-10-23', '2026-10-24'), ('2026-02-30', '2026-10-23'),
])
def test_invalid_evaluation_or_review_date(inputs, valuation, review):
    packet, financial, classification = inputs
    with pytest.raises(ValueError):
        build(packet, financial, dict(classification, valuation_date=valuation, reviewed_on=review))


def test_total_cannot_have_a_missing_reason(inputs):
    packet, financial, classification = inputs
    changed = deepcopy(packet)
    changed['rows']['NASDAQ:ABNB']['total_reason'] = 'MISSING_INPUT'
    with pytest.raises(ValueError, match='INCOMPLETE_TOTAL'):
        build(changed, financial, classification)


def test_operating_history_scopes_only_eligible_representatives(inputs):
    from investment_system.research.common_classification.intervals import public_history
    packet, financial, _ = inputs
    decisions = []
    for key, start in [('NASDAQ:ABNB', '2026-10-20'), ('NASDAQ:ADBE', '2026-10-24')]:
        decisions.append(dict(company_id=key, issuer_id=financial['records'][key]['cik'],
                              review_kind='OPERATING_CONFIRMATION', review_sha256='b' * 64,
                              evidence_available_at=start + 'T01:00:00Z', confirmed_at=start + 'T02:00:00Z',
                              status='ASSIGNED', sector_id='FINANCIALS', industry_id='bank_credit',
                              incorporation_country=None, headquarters_country=None))
    history = public_history(decisions, ['bank_credit'])
    rows = build(packet, financial, history)['rows']
    assert rows['NASDAQ:ABNB']['private_rank_industry'] == 1
    assert rows['NASDAQ:ADBE']['scope_rank_reason'] == 'BEFORE_CONFIRM'
    assert rows['NASDAQ:ADBE']['private_rank_industry'] is None
    assert rows['NASDAQ:ADBE']['private_rank_market'] == 3


@pytest.mark.parametrize('reason', [None, '', ' ', False])
def test_null_total_requires_a_reason_code(inputs, reason):
    packet, financial, classification = inputs
    changed = deepcopy(packet)
    row = changed['rows']['NASDAQ:ABNB']
    row.update(total=None, total_reason=reason)
    row['axes']['V']['score'] = None
    with pytest.raises(ValueError, match='PRIVATE_RANK_INCOMPLETE_TOTAL'):
        build(changed, financial, classification)

    row['total_reason'] = 'THREE_AXES_REQUIRED'
    ranked = build(changed, financial, classification)['rows']['NASDAQ:ABNB']
    assert ranked['total_reason'] == 'THREE_AXES_REQUIRED'
    assert ranked['private_rank_market'] is None
