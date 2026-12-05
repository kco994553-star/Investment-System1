"""12/5 display-only owner decisions. Offline fixtures, no book, price or filing collection."""
import hashlib
from pathlib import Path

import pytest

from investment_system.prompt_library import catalog
from investment_system.research import company_display as display
from investment_system.research.company_display_counts import bulk_counts, cyclical_rate_check, type_counts
from tests import test_qgv_official as official
from tests import test_sec_valuation_inputs as sec


def test_enabling_display_types_preserves_every_official_score_rank_and_weight():
    payload = official.base_payload()
    before, _ = official.build(payload)
    off = display.company_detail_projection(before, payload, official.NOW, enable_display_types=False)
    assert not off['display_types']['rows']
    after, _ = official.build(payload)
    on = display.company_detail_projection(after, payload, official.NOW, enable_display_types=True)
    badges = on['display_types']['rows']
    assert len(badges) == 504 and all('cyclical' in row for row in badges.values())
    assert all(r['value']['message'] == '비공개 구역에서 제공' for r in badges.values())
    assert on['official'] == off['official']
    assert before['type_scope'] == after['type_scope'] == 'qgv2-type-scope/2026-10-17.1'
    assert before['calc_version'] == after['calc_version'] == 'qgv2-calc/2026-10-23.1'
    assert before['rows'] == after['rows']
    assert before['coverage']['ranked'] > 0


def test_public_badge_missing_reasons_and_private_discount_boundary():
    r = {'state': 'LIVE', 'sic': '3674', 'metrics': {}}
    decision = display.public_display_types({'EX:ONE': r})['rows']['EX:ONE']
    assert decision['cyclical'] == {'member': None, 'badge': None, 'reasons': ['REVENUE_VOLATILITY_5Y_RANK_MISSING']}
    assert decision['quality']['member'] is None and decision['quality']['reasons']
    assert decision['defensive']['member'] is False and decision['defensive']['badge'] is None
    assert decision['value']['member'] is None
    assert display.private_value_type(None, .2)['member'] is True
    assert display.private_value_type(.19, None)['member'] is None
    assert display.private_value_type(.19, .1)['member'] is False


def test_confirmed_comparison_minimum():
    confirmed = {i: 'growth' for i in range(6)}
    values = {i: i for i in range(8)}
    assert display.same_type_average(0, confirmed, values) == {'value': 3, 'n': 5, 'reason': None}
    confirmed[5] = None
    assert display.same_type_average(0, confirmed, values) == {'value': None, 'n': 4, 'reason': 'PEER_COUNT_LT_5'}


@pytest.mark.parametrize('sic,rank,expected,old', [
    ('3674', 70, True, True), ('3674', 69.99, False, True), ('3674', None, None, True),
    (None, 85, None, True), (None, 50, False, None), ('6021', 95, False, True), ('6021', None, False, None), ('7370', 95, False, True),
])
def test_cyclical_display_and_playbook_rules(sic, rank, expected, old):
    row = {'state': 'LIVE', 'sic': sic, 'metrics': {'revenue_volatility_5y_rank_pct': rank}}
    cfg = display.playbook.load_config()
    inputs = display.type_inputs('EX:X', row, cfg)
    assert display.playbook.classify_types_v0(cfg, inputs)['cyclical']['member'] is old
    decision = display.public_display_types({'EX:X': row})['rows']['EX:X']['cyclical']
    assert decision['member'] is expected
    assert bool(decision['reasons']) == (expected is None)
    assert decision['badge'] == ('규칙 초안' if expected is True else None)
    assert type_counts({'EX:X': row})['cyclical'] == {
        'matched': int(expected is True), 'unmatched': int(expected is False), 'unknown': int(expected is None)}


def test_public_average_withholds_value_membership_and_requires_confirmed_public_badges():
    values = dict(enumerate(range(6)))
    for group in ('value', 'quality', 'defensive'):
        labels = dict.fromkeys(values, group)
        result = display.same_type_average(0, labels, values)
        assert result == {'value': None, 'n': 0, 'reason': 'PRIVATE_ONLY' if group == 'value' else 'TYPE_UNCONFIRMED'}


def test_cyclical_peers_must_pass_the_current_display_rule():
    ranks = [70, 71, 80, 81, 89, 90, 60, None]
    codes = {i: f'EX:{i}' for i in range(len(ranks))}
    rows = {codes[i]: {'state': 'LIVE', 'sic': '3674', 'metrics': {'revenue_volatility_5y_rank_pct': rank}}
            for i, rank in enumerate(ranks)}
    packet = display.public_display_types(rows)
    labels = dict.fromkeys(codes, 'cyclical')
    values = {i: i for i in codes}

    def mean(target, packet):
        return display.same_type_average(target, labels, values, display_types=packet, representative_codes=codes)

    assert mean(0, packet) == {'n': 5, 'value': 3, 'reason': None}
    assert mean(6, packet)['reason'] == mean(7, packet)['reason'] == 'TYPE_UNCONFIRMED'
    assert mean(0, {**packet, 'version': 'old'})['reason'] == 'TYPE_UNCONFIRMED'
    del values[1]
    assert mean(0, packet) == {'n': 4, 'value': None, 'reason': 'PEER_COUNT_LT_5'}


@pytest.mark.parametrize('matched,decided,expected,alert', [
    (0, 0, 'NO_DECIDED_CASES', False), (4, 100, 'BELOW_5_PERCENT', True),
    (5, 100, 'IN_RANGE', False), (30, 100, 'IN_RANGE', False), (31, 100, 'ABOVE_30_PERCENT', True),
])
def test_cyclical_receipt_rate_uses_decided_codes(matched, decided, expected, alert):
    result = cyclical_rate_check(dict(matched=matched, unmatched=decided-matched, unknown=504-decided))
    assert (result['status'], result['notify_owner'], result['decided']) == (expected, alert, decided)
    assert result['rate_pct'] == (100 * matched / decided if decided else None)


def test_three_scenarios_share_assumptions_and_clip_growth_without_a_quote():
    row = {'fcfe': {'state': 'LIVE', 'currency': 'USD', 'fcfe_per_share': 2.0},
           'v_inputs': {'state': 'LIVE', 'revenue_cagr_3y': .3}}
    result = display.dcf_scenarios(row, '2026-12-05')
    cases = list(result['scenarios'].values())
    assert [case['growth'] for case in cases] == pytest.approx([.12, .15, .15])
    assert 0 < cases[0]['value_per_share'] < cases[1]['value_per_share'] == cases[2]['value_per_share']
    assert all(case['margin_pct'] is None for case in cases) and result['price_as_of'] is None
    assert [result['assumptions'][k] for k in ('years', 'discount_rate', 'terminal_growth')] == [5, .1, .02]


def test_bulk_receipt_counts_joined_and_missing_once_per_operating_code(tmp_path):
    sec.write_ifrs(tmp_path, sec.IFRS_FULL, unit='USD')
    pair = ((tmp_path/'facts.json').read_bytes(), (tmp_path/'submissions.json').read_bytes())
    roster = {f'EX:{n}': None for n in range(504)}
    roster['EX:1'] = roster['EX:2'] = sec.IFRS_CIK
    result = bulk_counts(roster, lambda cik: pair, official.NOW, official.NOW)
    assert result['rows'] == 504
    assert result['type_version'] == display.TYPE_VERSION
    assert result['cyclical_rate_check'] == cyclical_rate_check(result['types']['cyclical'])
    assert result['dcf_reasons'] == {'POSITIVE_ALL_THREE': 2, 'BULK_PAIR_MISSING': 502}
    assert all(sum(counts.values()) == 504 for counts in result['types'].values())


def test_twelve_copy_prompts_leave_seventy_frozen_prompts_byte_identical():
    frozen = (catalog.CONTENT_DIR / catalog.CATALOG_FILE).read_bytes()
    assert hashlib.sha256(frozen).hexdigest() == 'f0a6ed9005e22b8fa534d51135cc3e734aa9577150438a35d65823a4c283e68e'
    active = sorted(catalog.load_catalog().active(), key=lambda prompt: prompt.prompt_id)
    assert len(active) == 70
    body_manifest = ''.join(f'{p.prompt_id} {hashlib.sha256(p.body.encode()).hexdigest()}\n' for p in active)
    assert hashlib.sha256(body_manifest.encode('ascii')).hexdigest() == '89be20a3a777a92e15353a112d4b9f7a478702e41b25bd1cba0f81b6e26a18f9'
    doc = Path(__file__).resolve().parents[1] / 'docs/frontend_v2/COMPANY_DETAIL_CONTRACT_DRAFT_20261205.md'
    tasks = ('business_line news_five events competitors guidance geographic_revenue news_novelty news_filing_check '
             'news_next_qg portfolio_concentration portfolio_score_coverage portfolio_common_shock').split()
    text = doc.read_text()
    assert all(text.count('| ' + task + ' |') == 1 for task in tasks)
