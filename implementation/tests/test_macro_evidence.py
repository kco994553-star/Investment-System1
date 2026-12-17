"""Macro evidence lines (MEV-1 P1 13): parsers on recorded agency responses, candidate rules, append-only vintages and
release times (MEV-9), the public file contract, the collector's fixed request allowlist, the tool, the guard and the
build. Offline only: recorded fixtures (tests/fixtures/macro_evidence) and synthetic transports; nothing is contacted.

Recorded (real, trimmed, captured 2026-10-20): DOL ETA 539 national XML, Fed DDP G.17 summary and SLOOS chart CSV
(columns trimmed), a DDP Choose page excerpt, the Board's openmarket.htm FOMC tables, data.bts.gov TSI rows, BEA
NipaDataM/NipaDataQ lines. Synthetic (documented formats): BLS v1 JSON (the container is over the BLS daily limit),
Census EITS JSON (key required), Treasury curve XML (yields are not stored as fixtures).
"""
from __future__ import annotations

import copy
from datetime import datetime, timedelta, timezone
import io
import json
from pathlib import Path
import sys
import urllib.error

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
sys.path.insert(0, str(ROOT / 'tests'))

from investment_system.macro import evidence_lines as el
from investment_system.macro import evidence_sources as es
from investment_system.providers import macro_evidence_collection as mc
import macro_evidence_fixture as fx

FIX = ROOT / 'tests/fixtures/macro_evidence'
AT = datetime(2026, 10, 20, 1, 0, tzinfo=timezone.utc)


def body(name):
    return (FIX / name).read_bytes()


def bls_body(series):
    return json.dumps({'status': 'REQUEST_SUCCEEDED', 'Results': {'series': [
        {'seriesID': sid, 'data': [{'year': p[:4], 'period': 'M' + p[5:], 'value': v, 'footnotes': [{}]} for p, v in rows]}
        for sid, rows in series.items()]}}).encode()


def curve_xml(days):
    entries = ''.join(
        '<entry><content type="application/xml"><m:properties><d:NEW_DATE m:type="Edm.DateTime">%sT00:00:00</d:NEW_DATE>'
        '<d:BC_3MONTH m:type="Edm.Double">%s</d:BC_3MONTH><d:BC_10YEAR m:type="Edm.Double">%s</d:BC_10YEAR></m:properties></content></entry>'
        % (day, three, ten) for day, three, ten in days)
    return ('<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom" '
            'xmlns:d="http://schemas.microsoft.com/ado/2007/08/dataservices" '
            'xmlns:m="http://schemas.microsoft.com/ado/2007/08/dataservices/metadata">' + entries + '</feed>').encode()


# ---------------------------------------------------------------- registry

def test_registry_is_the_catalog_p1_set_with_required_fields():
    assert es.INDICATOR_IDS == ('E09', 'E13', 'E14', 'E16', 'E17', 'E21', 'E22', 'E25', 'E26', 'E36', 'E39', 'E40', 'E01')
    families = {i['id']: i['family'] for i in es.INDICATORS}
    assert families == {'E09': 'C', 'E13': 'LU', 'E14': 'LU', 'E16': 'LD', 'E17': 'LD', 'E21': 'MO', 'E22': 'PO', 'E25': 'PO',
                        'E26': 'HO', 'E36': 'BK', 'E39': 'IN', 'E40': 'PL', 'E01': 'T'}
    for i in es.INDICATORS:
        assert i['official_statistic'] is True and i['license_class'] in es.LICENSE_CLASSES
        assert i['rule']['source_class'] in es.RULE_SOURCES and i['rule']['realtime_validation'] in es.REALTIME_VALIDATION
        assert i['publication'] in es.PUBLICATION and len(i['terms_checked_on']) == 10 and i['terms_note']
        assert set(i['cycles']) <= set(es.CYCLES) and 'economy' in i['cycles']
        for edge in i['edges'].values():
            assert edge['candidate'] in (None, *es.CANDIDATES) and edge['label'] and edge['interpretation']
    # Sahm has one position only: expansion -> contraction (catalog §0).
    assert es.BY_ID['E13']['edges']['down']['interpretation'] == '확장→수축 전환(침체 초기 확인)'
    # E40: the event is a fact; interpretation is not counted (사건과 해석 분리).
    assert all(e['candidate'] is None for e in es.BY_ID['E40']['edges'].values())
    # No market price series in the public set (B-PRICE); FRED is never a source (MEV-3).
    text = json.dumps([dict(i, rule=dict(i['rule']), edges={k: dict(v) for k, v in i['edges'].items()}) for i in es.INDICATORS], ensure_ascii=False)
    for word in ('SPY', 'HYG', 'IEF', 'VIX', 'fred.stlouisfed', 'ICE BofA'):
        assert word not in text
    # E14 (owner 2026-11-22): DOL terms read in #598; national SA initial claims and values derived from them only.
    assert es.BY_ID['E14']['publication'] == 'PUBLIC' and es.BY_ID['E14']['terms_checked_on'] == '2026-11-22'
    assert es.BY_ID['E14']['series'] == ('DOL:ETA539:INITIAL_CLAIMS_SA',) and 'SA' in es.BY_ID['E14']['source']
    assert all(i['publication'] == 'PUBLIC' for i in es.INDICATORS)


# ---------------------------------------------------------------- parsers on recorded responses

def test_dol_weekly_xml_skips_unpublished_weeks():
    rows = es.parse_dol_weekly(body('dol_eta539_national.xml'))
    assert len(rows) >= 140 and min(rows) == '2024-01-06'
    assert all(v > 100000 for v in rows.values())  # blank (&#160;) future weeks are skipped, never 0
    assert max(rows) < '2026-10-17'
    with pytest.raises(es.SourceUnavailable) as caught:
        es.parse_dol_weekly(b'<!DOCTYPE x [<!ENTITY a "b">]><r539cyNational/>')
    assert caught.value.reason == 'UNSAFE_XML'


def test_ddp_csv_selects_the_named_column_only():
    ip = es.parse_ddp_csv(body('fed_ddp_g17_summary.csv'), 'IP.B50001.S')
    assert min(ip) == '2012-01' and max(ip) == '2026-09' and all(80 < v < 130 for v in ip.values())
    with pytest.raises(es.SourceUnavailable) as caught:
        es.parse_ddp_csv(body('fed_ddp_g17_summary.csv'), 'IP.NOT_THERE')
    assert caught.value.reason == 'SERIES_NOT_FOUND'
    sloos = es.parse_ddp_csv(body('fed_ddp_sloos_chart.csv'), 'SUBLPDCILS_N.Q')
    assert min(sloos) == '2005Q1' and max(sloos) == '2026Q3' and any(v < 0 for v in sloos.values())
    assert es.parse_ddp_release_date(body('fed_ddp_choose_g17.html')) == '2026-10-16'
    assert es.parse_ddp_release_date(b'<p>no date</p>') is None


def test_fomc_openmarket_changes_in_date_order():
    rows = es.parse_fomc_openmarket(body('fed_openmarket.html'))
    assert rows[-1] == {'date': '2026-09-17', 'direction': 'up', 'bp': 25, 'level': '3.75-4.00', 'upper': 4.0}
    assert rows == sorted(rows, key=lambda r: r['date']) and len({r['date'] for r in rows}) == len(rows)
    assert {r['direction'] for r in rows} == {'up', 'down'}
    march_2020 = [r for r in rows if r['date'].startswith('2020-03')]
    assert [r['bp'] for r in march_2020] == [50, 100]


def test_bts_bea_and_synthetic_formats():
    tsi = es.parse_bts_tsi(body('bts_tsi_freight.json'))
    assert len(tsi) == 180 and max(tsi) == '2026-08'
    pce = es.parse_bea_flat(body('bea_nipa_m.txt'), 'DPCCRG', 'M')
    assert min(pce) == '2012-01' and max(pce) == '2026-08'  # DPCCRGM lines are not mixed in
    gdp = es.parse_bea_flat(body('bea_nipa_q.txt'), 'A191RL', 'Q')
    assert max(gdp) == '2026Q2' and gdp['2025Q4'] == 0.2
    with pytest.raises(es.SourceUnavailable):
        es.parse_bea_flat(body('bea_nipa_q.txt'), 'NOPE', 'Q')
    out = es.parse_bls_v1(bls_body({'CES6056132001': [('2026-08', '2600.1'), ('2026-07', '-')], 'CES3000000007': []}),
                          ('CES6056132001', 'CES3000000007', 'CUSR0000SA0L1E'))
    assert out == {'BLS:CES6056132001': {'2026-08': 2600.1}, 'BLS:CES3000000007': 'MISSING_SOURCE',
                   'BLS:CUSR0000SA0L1E': 'SERIES_NOT_FOUND'}
    with pytest.raises(es.SourceUnavailable) as caught:
        es.parse_bls_v1(json.dumps({'status': 'REQUEST_NOT_PROCESSED', 'message': ['x'], 'Results': {}}).encode(), ('LNS14000000',))
    assert caught.value.reason == 'PROVIDER_ERROR'
    census = json.dumps([['cell_value', 'data_type_code', 'time_slot_id', 'category_code', 'seasonally_adj', 'time', 'us'],
                         ['74,000', 'NO', '0', 'NXA', 'yes', '2026-08', '1'], ['70000', 'NO', '0', 'NXA', 'no', '2026-08', '1'],
                         ['(S)', 'NO', '0', 'NXA', 'yes', '2026-09', '1']]).encode()
    assert es.parse_census_eits(census, category='NXA', data_type='NO') == {'2026-08': 74000.0}
    # The live header (2026-11-23) repeats the two predicate variables also asked for in `get`.
    live = ['cell_value', 'data_type_code', 'time_slot_id', 'category_code', 'seasonally_adj', 'time', 'category_code',
            'data_type_code', 'us']
    repeated = json.dumps([live, ['74,000', 'NO', '0', 'NXA', 'yes', '2026-08', 'NXA', 'NO', '1'],
                           ['70000', 'NO', '0', 'NXA', 'no', '2026-08', 'NXA', 'NO', '1']]).encode()
    assert es.parse_census_eits(repeated, category='NXA', data_type='NO') == {'2026-08': 74000.0}
    for bad in ([live, ['74000', 'NO', '0', 'NXA', 'yes', '2026-08', 'XXX', 'NO', '1']],        # copies differ
                [[n for n in live if n != 'seasonally_adj'], ['74000', 'NO', '0', 'NXA', '2026-08', 'NXA', 'NO', '1']]):
        with pytest.raises(es.SourceUnavailable) as caught:
            es.parse_census_eits(json.dumps(bad).encode(), category='NXA', data_type='NO')
        assert caught.value.reason == 'SCHEMA_MISMATCH'
    spread = es.treasury_monthly_spread([curve_xml([('2026-08-03', '4.0', '4.5'), ('2026-08-04', '4.2', '4.4'),
                                                    ('2026-09-01', '4.0', '3.0')])], before_month='2026-09')
    assert spread == {'2026-08': 0.35}  # the running month is not a completed month


# ---------------------------------------------------------------- candidate rules

def edges(indicator, rows, frequency='M'):
    return el.edges(indicator, sorted(rows.items(), key=lambda kv: el.period_index(kv[0], frequency)), frequency)


def test_rules_follow_the_catalog_text():
    m = list(fx.months('2024-01', 30))
    assert edges('E09', {p: (0.5 if i < 20 else -0.2) for i, p in enumerate(m)}) == [(m[20], 'down')]
    sahm = {p: 4.0 for p in m[:20]} | {m[20]: 5.6}
    assert edges('E13', sahm) == [(m[20], 'down')]
    assert edges('E13', {p: 4.0 for p in m[:20]} | {m[20]: 5.4}) == []  # gap 0.47 < 0.50
    weeks = [(datetime(2025, 1, 4) + timedelta(days=7 * k)).date().isoformat() for k in range(40)]
    claims = {w: 200000.0 + (0 if k < 32 else 30000.0) for k, w in enumerate(weeks)}
    assert edges('E14', {w: 200000.0 + k for k, w in enumerate(weeks[:27])} | {w: claims[w] for w in weeks[27:]}, 'W')[-1][1] == 'up'
    # 130 - i after month 15: the 6-month change is +, then 0 at m[18] (keeps the state), then - at m[19].
    assert edges('E16', {p: 100.0 + (i if i < 15 else 30 - i) for i, p in enumerate(m)})[0] == (m[19], 'down')
    assert edges('E22', {p: 100.0 + (i if i < 16 else 32 - 1.5 * i) for i, p in enumerate(m)})[0][1] == 'down'
    q = list(fx.quarters('2020Q1', 8))
    assert edges('E25', dict(zip(q, [2, 1, -1, -0.5, 0, 1, 2, -1])), 'Q') == [(q[2], 'down'), (q[5], 'up'), (q[7], 'down')]
    assert edges('E36', dict(zip(q, [-5, -1, 0, 3, 2, -4, -1, 0])), 'Q') == [(q[3], 'up'), (q[5], 'down')]
    # E01: a direction change is recorded when it has lasted three months (at the third observation).
    tsi = {p: 100.0 + i for i, p in enumerate(m[:10])} | {m[10]: 108.5, m[11]: 108.0, m[12]: 107.0}
    assert edges('E01', tsi) == [(m[12], 'down')]
    assert edges('E01', {k: v for k, v in tsi.items() if k != m[12]}) == []
    # E39: 3-month annualized above the 12-month rate for 3 consecutive months.
    x, cpi = 100.0, {}
    for i, p in enumerate(m):
        x *= 1.003 if i < 12 else 1.002 if i < 24 else 1.006  # deceleration first establishes the 'down' state
        cpi[p] = x
    assert edges('E39', {p: cpi[p] for p in m[:26]}) == [] and edges('E39', cpi) == [(m[26], 'up')]
    # E40: every change of the published target is an event (fact).
    assert edges('E40', {'2025-01-01': 4.5, '2025-03-01': 4.25, '2025-05-01': 4.0, '2025-07-01': 4.25}, 'E') == [
        ('2025-03-01', 'down'), ('2025-05-01', 'down'), ('2025-07-01', 'up')]


# ---------------------------------------------------------------- vintages, release times, events

def test_baseline_records_nothing_and_rebuilds_replay_only():
    payload = fx.runs()[0]
    assert payload['continuity'] == 'BASELINE' and payload['releases'] == [] and payload['events'] == []
    assert payload['replay_events'] and all(set(e) == {'indicator', 'series', 'rule', 'direction', 'period'} for e in payload['replay_events'])
    curve = next(ind for ind in payload['indicators'] if ind['id'] == 'E09')
    assert curve['state'] == 'LIVE'
    source = curve['source']
    assert (source['agency'], source['publication'], source['collection']) == ('TREASURY', 'PUBLIC', 'REUSED_MACRO_V1_CURVE')
    assert source['terms_checked_on'] == '2026-12-04' and 'CC0 1.0' in source['terms_note']
    dol = payload['series']['DOL:ETA539:INITIAL_CLAIMS_SA']
    assert dol['state'] == 'LIVE' and dol['reason'] is None and dol['obs'] and dol['history'] == {}  # baseline: no vintages yet
    assert {i['id']: i['reason'] for i in payload['indicators'] if i['state'] != 'LIVE'} == {
        'E21': 'SOURCE_KEY_NOT_CONFIGURED', 'E26': 'SOURCE_KEY_NOT_CONFIGURED'}
    assert payload['scope'] == {'screen': 'EXPLORATION_ONLY', 'official_judgement': False, 'probability': False,
                                'macro_gate': False, 'decision': 'MEV-10'}


def test_runs_are_append_only_and_keep_first_release_values():
    runs = fx.runs()
    for before, after in zip(runs, runs[1:]):
        assert after['releases'][:len(before['releases'])] == before['releases']
        assert after['events'][:len(before['events'])] == before['events']
        for sid, row in before['series'].items():
            for period, versions in row['history'].items():
                assert after['series'][sid]['history'][period][:len(versions)] == versions
    last = runs[-1]
    g17 = last['series']['FED:G17:IP.B50001.S']
    assert g17['history']['2026-06'] == [
        {'v': 104.1, 'kind': 'BASELINE', 'at': '2026-10-01T10:00:00Z', 'basis': 'BASELINE', 'rd': None},
        {'v': 104.0, 'kind': 'REVISION', 'at': '2026-10-04T10:00:00Z', 'basis': 'COLLECTION_TIME', 'rd': '2026-10-01'}]
    assert dict(map(tuple, g17['obs']))['2026-06'] == 104.0
    lns = last['series']['BLS:LNS14000000']['history']['2026-08']
    assert [(v['kind'], v['v']) for v in lns] == [('FIRST', 5.6), ('REVISION', 4.9)]


def test_release_time_basis_and_three_month_rule():
    last = fx.runs()[-1]
    by = {(e['indicator'], e['kind'], e['cause']): e for e in last['events']}
    tsi = by[('E01', 'EDGE', 'FIRST')]
    # posted between the previous and this collection -> the posting time; recorded at the third decline (run 5).
    assert tsi['basis'] == 'SOURCE_LAST_MODIFIED' and tsi['at'] == '2026-10-06T08:00:00Z' and tsi['period'] == '2026-08'
    sahm = by[('E13', 'EDGE', 'FIRST')]
    assert sahm['basis'] == 'COLLECTION_TIME' and sahm['at'] == '2026-10-03T10:00:00Z'
    cleared = by[('E13', 'REVISION_CLEARED', 'REVISION')]
    assert cleared['period'] == '2026-08' and cleared['at'] == '2026-10-08T10:00:00Z'
    flip = by[('E36', 'EDGE', 'REVISION')]
    assert flip['direction'] == 'down' and flip['period'] == '2026Q3'
    accel = by[('E39', 'EDGE', 'FIRST')]
    assert accel['period'] == '2026-09' and accel['at'] == '2026-10-07T10:00:00Z'
    assert len([e for e in last['events'] if e['indicator'] == 'E40']) == 7
    for e in last['events']:
        assert e['at'] >= '2026-10-02'  # nothing back-filled before the first real-time run
    assert last['summary']['economy']['warning_families'] == ['C', 'T']
    assert 'IN' not in sum((last['summary']['economy'][k] for k in ('warning_families', 'improving_families', 'mixed_families')), [])
    assert last['summary']['industry']['realtime_event_indicators'] == ['E01']
    assert last['summary']['market']['realtime_event_indicators'] == ['E40']


def test_posting_time_outside_the_window_falls_back_to_collection_time():
    runs = fx.runs()
    captures = {sid: {'reason': 'SOURCE_NOT_AVAILABLE'} for sid in es.SERIES_IDS}
    rows = dict(map(tuple, runs[-1]['series']['BTS:TSI:FREIGHT']['obs']))
    rows['2026-09'] = 136.0
    at = fx.T0 + timedelta(days=9)
    captures['BTS:TSI:FREIGHT'] = fx.capture(rows, at, posted=fx.T0)  # posted before the previous collection
    out = el.build(captures, previous=runs[-1], previous_state='LOADED', now=at)
    record = out['releases'][-1]
    assert record == {'series': 'BTS:TSI:FREIGHT', 'period': '2026-09', 'kind': 'FIRST', 'at': el.iso(at), 'basis': 'COLLECTION_TIME', 'rd': None}
    # Failed sources keep their published history and say why; nothing becomes 0.
    sahm = out['series']['BLS:LNS14000000']
    assert sahm['state'] == 'NOT_AVAILABLE' and sahm['reason'] == 'SOURCE_NOT_AVAILABLE' and sahm['obs'] == runs[-1]['series']['BLS:LNS14000000']['obs']


def test_previous_unavailable_marks_a_reset():
    first = fx.runs()[0]
    captures = {sid: {'reason': 'SOURCE_NOT_AVAILABLE'} for sid in es.SERIES_IDS}
    out = el.build(captures, previous=None, previous_state='UNAVAILABLE', now=AT)
    assert out['continuity'] == 'RESET_PREVIOUS_UNAVAILABLE' and out['state'] == 'NOT_AVAILABLE'
    placeholder = el.empty_payload(AT)
    again = el.build({}, previous=placeholder, previous_state='LOADED', now=AT)
    assert again['continuity'] == 'BASELINE'  # a placeholder is not history
    assert first['collection_started_at'] == el.iso(fx.T0)


# ---------------------------------------------------------------- contract

def test_validator_rejects_out_of_scope_or_altered_payloads():
    good = fx.runs()[-1]
    el.require_macro_evidence(good)
    mutations = [
        lambda p: p['scope'].update(official_judgement=True),
        lambda p: p['scope'].update(macro_gate=True),
        lambda p: p['series']['DOL:ETA539:INITIAL_CLAIMS_SA']['obs'].append(['2026-09-26', 1.0]),
        lambda p: p['events'].append(dict(p['events'][0])),
        lambda p: p['events'][0].update(layer='REPLAY'),
        lambda p: p['releases'][0].update(basis='BASELINE'),
        lambda p: p['series']['BLS:LNS14000000']['obs'].append(['2026-09', float('nan')]),
        lambda p: p['series']['BLS:LNS14000000'].update(extra=1),
        lambda p: p['indicators'][0]['edges']['down'].update(interpretation='승인됨'),
        lambda p: p['labels'].update(interpretation='해석'),
        lambda p: p['series']['FED:G17:IP.B50001.S']['history']['2026-06'][1].update(kind='BASELINE'),
    ]
    for mutate in mutations:
        bad = copy.deepcopy(good)
        mutate(bad)
        with pytest.raises(ValueError):
            el.require_macro_evidence(bad)


def test_committed_browser_fixture_matches_the_generator():
    assert (FIX / 'browser_payload.json').read_text(encoding='utf-8') == fx.encoded()


# ---------------------------------------------------------------- collector

class FakeTransport:
    def __init__(self, responses):
        self.responses, self.calls = responses, []

    def __call__(self, url, *, data, query, form=False):
        if not mc.query_allowed(url, query, data):
            raise mc.MacroV0FetchError('URL_NOT_ALLOWED')
        self.calls.append((url, query, data))
        for (u, needle), result in self.responses.items():
            if u == url and (needle is None or needle in (query or '') or needle in (data or b'').decode()):
                if isinstance(result, Exception):
                    raise result
                return result
        raise mc.MacroV0FetchError('HTTP_STATUS', status=404)


def responses(override=None):
    out = {
        (mc.ENDPOINTS['BLS'], None): (bls_body({'CES6056132001': [('2026-08', '2600')], 'CES3000000007': [('2026-08', '40.4')],
                                                'CUSR0000SA0L1E': [('2026-08', '330.1')]}), {'last-modified': None}),
        (mc.BEA_FLAT_M_URL, None): (body('bea_nipa_m.txt'), {'last-modified': 'Wed, 30 Sep 2026 12:30:02 GMT'}),
        (mc.FED_DDP_URL, 'G17'): (body('fed_ddp_g17_summary.csv'), {'last-modified': None}),
        (mc.FED_DDP_URL, 'SLOOS'): (body('fed_ddp_sloos_chart.csv'), {'last-modified': None}),
        (mc.DDP_CHOOSE_URL, 'G17'): (body('fed_ddp_choose_g17.html'), {'last-modified': None}),
        (mc.FOMC_URL, None): (body('fed_openmarket.html'), {'last-modified': 'Wed, 16 Sep 2026 18:13:03 GMT'}),
        (mc.DOL_URL, None): (body('dol_eta539_national.xml'), {'last-modified': None}),
        (mc.BTS_URL, None): (body('bts_tsi_freight.json'), {'last-modified': 'Wed, 14 Oct 2026 12:59:26 GMT'}),
    }
    out.update(override or {})
    return out


def reused_root(tmp_path):
    (tmp_path / 'macro-v0-bls.json').write_bytes(bls_body({'CUUR0000SA0': [('2026-08', '320')], 'LNS14000000': [('2026-08', '4.3'), ('2026-07', '4.2')]}))
    (tmp_path / 'macro-v0-bea-nipa-q.txt').write_bytes(body('bea_nipa_q.txt'))
    (tmp_path / 'macro-v1-treasury-curve-2026.xml').write_bytes(curve_xml([('2026-08-03', '4.0', '4.5'), ('2026-09-01', '4.1', '4.3')]))
    stamp = AT.isoformat()
    return {'macro_v0': [{'axis': 'Inflation', 'format': 'BLS_API_V1_JSON', 'file': 'macro-v0-bls.json', 'acquired_at': stamp, 'synthetic': False},
                         {'axis': 'Growth', 'format': 'BEA_NIPA_FLAT_Q', 'file': 'macro-v0-bea-nipa-q.txt', 'acquired_at': stamp, 'synthetic': False}],
            'macro_curve_v1': [{'format': 'TREASURY_DAILY_PAR_YIELD_XML', 'file': 'macro-v1-treasury-curve-2026.xml', 'acquired_at': stamp, 'synthetic': False}]}


def test_collector_reuses_macro_files_and_fetches_only_fixed_requests(tmp_path):
    manifest = reused_root(tmp_path)
    transport, diagnostics = FakeTransport(responses()), []
    caps = mc.collect_macro_evidence(tmp_path, manifest, environ={}, year=2026, transport=transport,
                                     clock=lambda: AT, diagnostics=diagnostics)
    assert caps['BLS:LNS14000000']['rows'] == {'2026-07': 4.2, '2026-08': 4.3}
    assert caps['TREASURY:BC_10YEAR-BC_3MONTH:MONTHLY_MEAN']['rows'] == {'2026-08': 0.5, '2026-09': 0.2}  # September is complete on 10-20
    assert max(caps['BEA:NIPA:A191RL:Q']['rows']) == '2026Q2'
    assert caps['FED:G17:IP.B50001.S']['release'] == {'at': None, 'date': '2026-10-16'}
    assert caps['FED:FOMC:TARGET_RANGE']['release']['at'] == datetime(2026, 9, 16, 18, 13, 3, tzinfo=timezone.utc)
    assert caps['CENSUS:M3:NXA:NO:SA'] == {'reason': 'SOURCE_KEY_NOT_CONFIGURED'}
    # SLOOS Choose page missing -> release date unknown, data still captured.
    assert caps['FED:SLOOS:SUBLPDCILS_N.Q']['release'] == {'at': None, 'date': None}
    urls = [c[0] for c in transport.calls]
    assert not any(u in (mc.ENDPOINTS['BEA'],) or 'treasury' in u or 'NipaDataQ' in u for u in urls)  # reused, not re-fetched
    assert urls.count(mc.ENDPOINTS['BLS']) == 1
    payload = el.build(caps, previous=None, previous_state='NO_LIVE', now=AT)
    dol = payload['series']['DOL:ETA539:INITIAL_CLAIMS_SA']
    assert dol['state'] == 'LIVE' and dol['obs']
    assert all(datetime.fromisoformat(week).weekday() == 5 for week, _ in dol['obs'])  # reference week = week ended (Saturday)
    assert dol['release_evidence'] == {'at': None, 'date': None}  # the release date is not in the file: none is recorded
    assert {d['stage'] for d in diagnostics} == {'DDP_CHOOSE_SLOOS'}


def test_collector_failures_are_reason_codes_and_the_key_stays_private(tmp_path, capsys):
    manifest = reused_root(tmp_path)
    key = 'k' * 40
    census = json.dumps([['cell_value', 'data_type_code', 'time_slot_id', 'category_code', 'seasonally_adj', 'time', 'us'],
                         ['74000', 'NO', '0', 'NXA', 'yes', '2026-08', '1']]).encode()
    transport = FakeTransport(responses({
        (mc.CENSUS_URL + 'm3', None): (census, {'last-modified': None}),
        (mc.CENSUS_URL + 'resconst', None): mc.MacroV0FetchError('HTTP_STATUS', status=503),
        (mc.ENDPOINTS['BLS'], None): (json.dumps({'status': 'REQUEST_NOT_PROCESSED', 'Results': {}}).encode(), {}),
        (mc.FOMC_URL, None): mc.MacroV0FetchError('TIMEOUT'),
    }))
    diagnostics = []
    caps = mc.collect_macro_evidence(tmp_path, manifest, environ={'CENSUS_API_KEY': key}, year=2026, transport=transport,
                                     clock=lambda: AT, diagnostics=diagnostics)
    assert caps['CENSUS:M3:NXA:NO:SA']['rows'] == {'2026-08': 74000.0}
    assert caps['CENSUS:RESCONST:APERMITS:TOTAL:SA'] == {'reason': 'SOURCE_NOT_AVAILABLE'}
    assert caps['BLS:CES6056132001'] == {'reason': 'PROVIDER_ERROR'} and caps['FED:FOMC:TARGET_RANGE'] == {'reason': 'SOURCE_NOT_AVAILABLE'}
    assert key not in json.dumps(diagnostics) and key not in capsys.readouterr().out
    assert any(key in (c[1] or '') for c in transport.calls)  # sent to Census only, as a query parameter
    payload = el.build(caps, previous=None, previous_state='NO_LIVE', now=AT)
    assert key not in json.dumps(payload)


def test_request_allowlist_refuses_everything_else():
    allowed = mc.query_allowed
    assert allowed(mc.FED_DDP_URL, mc.ddp_query(es.DDP_PACKAGES['FED:G17:IP.B50001.S']), None)
    assert not allowed(mc.FED_DDP_URL, mc.ddp_query({'rel': 'G17', 'series': 'a' * 32}), None)
    assert not allowed('https://fred.stlouisfed.org/graph/fredgraph.csv', None, None)
    assert not allowed(mc.FOMC_URL, 'x=1', None)
    assert not allowed(mc.DOL_URL, None, b'level=state&final_yr=2027&strtdate=2021&enddate=2026&filetype=xml')
    assert allowed(mc.DOL_URL, None, b'level=us&final_yr=2027&strtdate=2021&enddate=2026&filetype=xml')
    assert not allowed(mc.CENSUS_URL + 'm3', 'get=x&for=us%3A%2A&time=from+2017&category_code=XXX&data_type_code=NO', None)
    assert allowed(mc.CENSUS_URL + 'm3', mc.census_query(es.CENSUS_QUERIES['CENSUS:M3:NXA:NO:SA'], 2026, None), None)
    with pytest.raises(mc.MacroV0FetchError):
        mc.default_transport('https://example.com/', data=None, query=None)


# ---------------------------------------------------------------- tool, guard, build

def test_tool_writes_validated_file_and_preserves_the_live_copy(tmp_path, capsys):
    import macro_evidence as tool
    manifest = reused_root(tmp_path / 'private') if (tmp_path / 'private').mkdir() is None else None
    out = tmp_path / 'site'
    out.mkdir()
    code = tool.run_from_capture(out, tmp_path / 'private', manifest, environ={}, now=lambda: AT,
                                 transport=FakeTransport(responses()), previous=(None, 'NO_LIVE'))
    assert code == 0
    payload = el.require_macro_evidence(tool.parse_json((out / el.FILENAME).read_bytes()))
    assert payload['continuity'] == 'BASELINE'
    printed = capsys.readouterr().out
    assert 'MACRO_EVIDENCE state=PARTIAL' in printed and 'http' not in printed.replace('http=', '')

    live = (out / el.FILENAME).read_bytes()

    class Response(io.BytesIO):
        status = 200

        def geturl(self):
            return tool.SOURCE

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False
    restored = tmp_path / 'restored'
    restored.mkdir()
    assert tool.preserve(restored, open_previous=lambda request, timeout: Response(live)) == 0
    assert (restored / el.FILENAME).read_bytes() == live
    # A live macro-evidence/1 copy (before the Census notice) is carried in its v2 form, rows unchanged; another schema
    # is still discarded.
    v1 = json.loads(live)
    v1['schema'] = 'macro-evidence/1'
    del v1['attributions']
    upgraded = tmp_path / 'upgraded'
    upgraded.mkdir()
    assert tool.preserve(upgraded, open_previous=lambda request, timeout: Response(json.dumps(v1).encode())) == 0
    carried = el.require_macro_evidence(tool.parse_json((upgraded / el.FILENAME).read_bytes()))
    assert carried['attributions'] == el.ATTRIBUTIONS and carried['releases'] == v1['releases'] and carried['series'] == v1['series']
    other = tmp_path / 'other'
    other.mkdir()
    assert tool.preserve(other, open_previous=lambda request, timeout: Response(json.dumps(dict(v1, schema='macro-evidence/3')).encode())) == 0
    assert not (other / el.FILENAME).exists()

    def missing(request, timeout):
        raise urllib.error.HTTPError(tool.SOURCE, 404, 'nf', {}, None)
    empty = tmp_path / 'empty'
    empty.mkdir()
    assert tool.preserve(empty, open_previous=missing) == 0 and not (empty / el.FILENAME).exists()
    assert tool.load_previous(lambda r, timeout: Response(b'{"schema":"x"}')) == (None, 'NO_LIVE')
    assert tool.load_previous(lambda r, timeout: (_ for _ in ()).throw(OSError('down'))) == (None, 'UNAVAILABLE')
    assert tool.main(['--out', str(empty)]) == 2


def test_guard_accepts_the_file_and_rejects_a_tampered_copy(tmp_path):
    import pages_artifact_guard as guard
    from collections import Counter
    assert el.FILENAME in guard.ALLOWED_NAMES
    assert 'macro-evidence.js' in guard.APPROVED_SHA256 and 'macro-evidence.css' in guard.APPROVED_SHA256
    violations = Counter()
    guard._check_payload(el.FILENAME, el.encode(fx.runs()[-1]), violations)
    assert not violations
    bad = fx.runs()[-1]
    bad['scope']['probability'] = True
    guard._check_payload(el.FILENAME, json.dumps(bad).encode(), violations)
    assert violations['macro_evidence_boundary'] == 1


def test_build_emits_the_not_collected_placeholder(tmp_path):
    import build_pages_cockpit
    out = tmp_path / 'site'
    build_pages_cockpit.build_public_cockpit(out)
    payload = el.require_macro_evidence(json.loads((out / el.FILENAME).read_text(encoding='utf-8')))
    assert payload['state'] == 'NOT_AVAILABLE' and payload['generated_at'] is None and payload['continuity'] == 'NOT_COLLECTED'
    assert (out / 'macro-evidence.js').is_file() and (out / 'macro-evidence.css').is_file()
    index = (out / 'index.html').read_text(encoding='utf-8')
    assert '<script src="macro-evidence.js"></script>' in index and 'href="macro-evidence.css"' in index
    import pages_artifact_guard as guard
    assert guard.scan_artifact(out)['pages_artifact_guard'] == 'PASS'


def test_pipeline_hook_never_stops_the_sec_collection(monkeypatch, capsys):
    import public_screens_pipeline as pipeline
    seen = {}

    def boom(root, manifest):
        seen['called'] = (Path(root).is_dir(), sorted(manifest))
        raise RuntimeError('source text that must not be printed')

    def stop(*a, **k):
        raise pipeline.CollectionFailure([], [], 0) if False else SystemExit('stop-after-hook')
    monkeypatch.setattr(pipeline, 'collect_public_inputs', stop)
    with pytest.raises(SystemExit):
        pipeline.collect(Path('.'), macro_v0=lambda root: [], macro_curve=lambda root: [], macro_evidence=boom,
                         client_factory=lambda agent: None)
    assert seen['called'] == (True, ['macro', 'macro_curve_v1', 'macro_v0', 'schema_version', 'sec', 'thirteen_f'])
    out = capsys.readouterr().out
    assert 'MACRO_EVIDENCE BUILD_FAILED nothing_written' in out and 'source text' not in out
    assert 'MACRO_EVIDENCE BUILD_FAILED nothing_written type=RuntimeError' in out


def test_rejected_redirect_names_only_a_fixed_target_file():
    """Owner 2026-11-22: a refused redirect keeps only the target file name (missing_key / invalid_key / other)."""
    from investment_system.providers import macro_v0_collection as mv

    assert mv.redirect_name('https://api.census.gov/data/missing_key.html') == 'missing_key'
    assert mv.redirect_name('https://api.census.gov/data/invalid_key.html?x=1') == 'invalid_key'
    for other in ('https://example.test/login', 'https://api.census.gov/data/key=SECRET.html', '', None, 'http://[bad'):
        assert mv.redirect_name(other) == 'other'
    with pytest.raises(mv.MacroV0FetchError) as caught:
        mv._NoRedirect().redirect_request(None, None, 302, 'Found', {}, 'https://api.census.gov/data/missing_key.html?key=SECRET')
    assert (caught.value.code, caught.value.redirect) == ('REDIRECT_REJECTED', 'missing_key')
    assert 'SECRET' not in repr(caught.value.__dict__)
    assert mv.MacroV0FetchError('REDIRECT_REJECTED', redirect='https://x/y').redirect is None


def test_census_redirect_reaches_the_diagnostic_line_without_url_or_key(tmp_path, capsys):
    from investment_system.providers import macro_v0_collection as mv

    def transport(url, **_):
        raise mv.MacroV0FetchError('REDIRECT_REJECTED', redirect='invalid_key')

    diagnostics = []
    try:
        mc.collect_macro_evidence(tmp_path, {}, environ={'CENSUS_API_KEY': 'SECRET-KEY'}, diagnostics=diagnostics, transport=transport)
    except Exception:
        pass
    census = [d for d in diagnostics if str(d.get('stage', '')).startswith('CENSUS')]
    assert census and all(d['code'] == 'REDIRECT_REJECTED' and d['redirect'] == 'invalid_key' for d in census)
    assert 'SECRET' not in json.dumps(diagnostics)


# ---------------------------------------------------------------- one series never blocks the file (owner 2026-11-22)

def _caps(tmp_path):
    return mc.collect_macro_evidence(tmp_path, reused_root(tmp_path), environ={}, year=2026,
                                     transport=FakeTransport(responses()), clock=lambda: AT)


def test_a_series_that_raises_is_left_out_and_the_rest_is_published(tmp_path, monkeypatch):
    caps = _caps(tmp_path)
    whole = el.build(caps, previous=None, previous_state='NO_LIVE', now=AT)
    real = el._series_step

    def step(sid, old, capture, now):
        if sid == 'BTS:TSI:FREIGHT':
            raise KeyError('provider text that must not leave')
        return real(sid, old, capture, now)
    monkeypatch.setattr(el, '_series_step', step)
    failures = []
    payload = el.build(caps, previous=None, previous_state='NO_LIVE', now=AT, failures=failures)
    assert failures == [{'series': 'BTS:TSI:FREIGHT', 'type': 'KeyError'}]
    row = payload['series']['BTS:TSI:FREIGHT']
    assert (row['state'], row['reason'], row['obs'], row['acquired_at']) == ('NOT_AVAILABLE', 'SCHEMA_MISMATCH', [], None)
    for sid in es.SERIES_IDS:
        if sid != 'BTS:TSI:FREIGHT':
            assert payload['series'][sid] == whole['series'][sid], sid
    assert [i for i in payload['indicators'] if i['id'] == 'E01'][0]['state'] == 'NOT_AVAILABLE'
    assert payload['state'] == 'PARTIAL' and 'provider text' not in json.dumps(payload)


def test_a_series_with_an_invalid_row_keeps_its_previous_data_and_adds_nothing(tmp_path):
    caps = _caps(tmp_path)
    first = el.build(caps, previous=None, previous_state='NO_LIVE', now=AT)
    sid = 'BEA:NIPA:DPCCRG:M'
    assert first['series'][sid]['state'] == 'LIVE' and first['series'][sid]['obs']
    later = copy.deepcopy(caps)
    later[sid] = {**later[sid], 'rows': {**later[sid]['rows'], '2026-13': 1.0}}  # not a month: the row fails validation
    for other in later.values():
        if 'acquired_at' in other:
            other['acquired_at'] = AT + timedelta(days=1)
    failures = []
    payload = el.build(later, previous=first, previous_state='LOADED', now=AT + timedelta(days=1), failures=failures)
    assert [f['series'] for f in failures] == [sid]
    row = payload['series'][sid]
    assert (row['state'], row['reason']) == ('NOT_AVAILABLE', 'SCHEMA_MISMATCH')
    assert row['obs'] == first['series'][sid]['obs'] and row['history'] == first['series'][sid]['history']
    assert row['last_success_at'] == first['series'][sid]['last_success_at']
    assert not any(r['series'] == sid for r in payload['releases'][len(first['releases']):])
    assert payload['series']['BTS:TSI:FREIGHT']['state'] == 'LIVE'


def test_an_unexpected_parser_error_fails_that_source_only(tmp_path, monkeypatch):
    def broken(body):
        raise IndexError('parser bug')
    monkeypatch.setattr(es, 'parse_bts_tsi', broken)
    monkeypatch.setattr(es, 'parse_ddp_release_date', broken)  # optional release date: the series still publishes
    diagnostics = []
    caps = mc.collect_macro_evidence(tmp_path, reused_root(tmp_path), environ={}, year=2026,
                                     transport=FakeTransport(responses()), clock=lambda: AT, diagnostics=diagnostics)
    assert caps['BTS:TSI:FREIGHT'] == {'reason': 'SCHEMA_MISMATCH'}
    assert caps['FED:G17:IP.B50001.S']['rows'] and caps['FED:G17:IP.B50001.S']['release']['date'] is None
    bts = [d for d in diagnostics if d['stage'] == 'BTS_TSI']
    assert len(bts) == 1 and (bts[0]['code'], bts[0]['type']) == ('PARSE_UNEXPECTED', 'IndexError')
    assert 'parser bug' not in json.dumps(diagnostics)
    assert caps['BEA:NIPA:DPCCRG:M']['rows']


def test_a_broken_reused_manifest_entry_fails_that_series_only(tmp_path):
    manifest = reused_root(tmp_path)
    for entry in manifest['macro_v0']:
        if entry.get('format') == 'BLS_API_V1_JSON':
            entry['acquired_at'] = 'not a time'
    diagnostics = []
    caps = mc.collect_macro_evidence(tmp_path, manifest, environ={}, year=2026, transport=FakeTransport(responses()),
                                     clock=lambda: AT, diagnostics=diagnostics)
    assert caps['BLS:LNS14000000'] == {'reason': 'SOURCE_NOT_AVAILABLE'}
    assert [d['type'] for d in diagnostics if d['stage'] == 'REUSED_BLS'] == ['ValueError']
    assert caps['BEA:NIPA:A191RL:Q']['rows']


def test_census_mismatch_keeps_only_header_names_and_row_count(tmp_path, capsys):
    import macro_evidence as tool
    # A header that names a column twice (a predicate echoed back as a column) parses only when the copies agree; here
    # the repeated category_code disagrees with the first one, so the body does not parse and only its shape is kept.
    census = json.dumps([['cell_value', 'data_type_code', 'time_slot_id', 'category_code', 'seasonally_adj', 'time',
                          'category_code', 'data_type_code', 'us', '<b>x</b>'],
                         ['74123', 'NO', '0', 'NXA', 'yes', '2026-08', 'XYZ', 'NO', '1', 'z'],
                         ['74456', 'NO', '0', 'NXA', 'yes', '2026-09', 'XYZ', 'NO', '1', 'z']]).encode()
    transport = FakeTransport(responses({(mc.CENSUS_URL + 'm3', None): (census, {}),
                                         (mc.CENSUS_URL + 'resconst', None): (b'<html>not json</html>', {})}))
    diagnostics = []
    caps = mc.collect_macro_evidence(tmp_path, reused_root(tmp_path), environ={'CENSUS_API_KEY': 'k' * 40}, year=2026,
                                     transport=transport, clock=lambda: AT, diagnostics=diagnostics)
    assert caps['CENSUS:M3:NXA:NO:SA'] == {'reason': 'SCHEMA_MISMATCH'}
    m3 = [d for d in diagnostics if d['stage'] == 'CENSUS_M3'][0]
    assert m3['columns'] == 'cell_value,data_type_code,time_slot_id,category_code,seasonally_adj,time,category_code,data_type_code,us,?'
    assert m3['rows'] == 2
    rc = [d for d in diagnostics if d['stage'] == 'CENSUS_RESCONST'][0]
    assert (rc['columns'], rc['rows']) == ('NOT_JSON', None)
    text = json.dumps(diagnostics)
    assert '74123' not in text and '2026-08' not in text and 'k' * 40 not in text
    assert mc.census_shape(json.dumps([['a'] * 30]).encode()) == {'columns': ','.join(['a'] * 24) + ',+6', 'rows': 0}

    out = tmp_path / 'site'
    out.mkdir()
    code = tool.run_from_capture(out, tmp_path, reused_root(tmp_path), environ={'CENSUS_API_KEY': 'k' * 40}, now=lambda: AT,
                                 transport=FakeTransport(responses({(mc.CENSUS_URL + 'm3', None): (census, {}),
                                                                    (mc.CENSUS_URL + 'resconst', None): (census, {})})),
                                 previous=(None, 'NO_LIVE'))
    printed = capsys.readouterr().out
    assert code == 0 and (out / el.FILENAME).is_file()
    assert ('MACRO_EVIDENCE_FETCH stage=CENSUS_M3 code=PARSE_SCHEMA_MISMATCH http=- size=- redirect=- type=- '
            'columns=cell_value,data_type_code,time_slot_id,category_code,seasonally_adj,time,category_code,data_type_code,us,? rows=2') in printed
    assert '74123' not in printed and 'k' * 40 not in printed


def test_tool_names_the_failed_series_and_still_writes_the_file(tmp_path, capsys, monkeypatch):
    import macro_evidence as tool
    real = el._series_step

    def step(sid, old, capture, now):
        if sid == 'FED:FOMC:TARGET_RANGE':
            raise ZeroDivisionError('x')
        return real(sid, old, capture, now)
    monkeypatch.setattr(el, '_series_step', step)
    out = tmp_path / 'site'
    out.mkdir()
    code = tool.run_from_capture(out, tmp_path, reused_root(tmp_path), environ={}, now=lambda: AT,
                                 transport=FakeTransport(responses()), previous=(None, 'NO_LIVE'))
    printed = capsys.readouterr().out
    assert code == 0 and 'BUILD_FAILED' not in printed
    assert 'MACRO_EVIDENCE SERIES_FAILED series=FED:FOMC:TARGET_RANGE type=ZeroDivisionError' in printed
    payload = el.require_macro_evidence(tool.parse_json((out / el.FILENAME).read_bytes()))
    assert payload['series']['FED:FOMC:TARGET_RANGE']['reason'] == 'SCHEMA_MISMATCH'


# ---------------------------------------------------------------- history continuity (owner 2026-11-22)

class _Live(io.BytesIO):
    status = 200

    def geturl(self):
        import macro_evidence as tool
        return tool.SOURCE

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _serve(body):
    return lambda request, timeout: _Live(body)


def test_periods_outside_the_window_are_never_recorded_again():
    """Run 54 (2026-11-22): sources return longer spans than the window; the same old periods were recorded as FIRST on
    every run (2,200 a run) until the file passed its size budget and the build failed."""
    sid, at = 'FED:G17:IP.B50001.S', AT
    months = ['%04d-%02d' % (2000 + k // 12, k % 12 + 1) for k in range(el.WINDOW['M'] + 40)]
    cap = lambda t: {sid: {'rows': {m: float(i) for i, m in enumerate(months)}, 'acquired_at': t, 'release': {'at': None, 'date': None}}}
    first = el.build(cap(at), previous=None, previous_state='NO_LIVE', now=at)
    assert len(first['series'][sid]['obs']) == el.WINDOW['M']
    later = el.build(cap(at + timedelta(days=1)), previous=first, previous_state='LOADED', now=at + timedelta(days=1))
    assert later['continuity'] == 'CONTINUOUS' and later['releases'] == [] and later['series'][sid]['history'] == {}
    new = '%04d-%02d' % (2000 + len(months) // 12, len(months) % 12 + 1)  # one genuinely new month after the window
    rows = {m: float(i) for i, m in enumerate(months)} | {new: 9.0}
    third = el.build({sid: {'rows': rows, 'acquired_at': at + timedelta(days=2), 'release': {'at': None, 'date': None}}},
                     previous=later, previous_state='LOADED', now=at + timedelta(days=2))
    assert [(r['period'], r['kind']) for r in third['releases']] == [(new, 'FIRST')]


def test_a_failed_build_carries_the_live_copy_instead_of_the_placeholder(tmp_path, capsys, monkeypatch):
    import macro_evidence as tool
    live = el.encode(fx.runs()[-1])
    out = tmp_path / 'site'
    out.mkdir()
    tool.emit_empty(out)  # what the offline cockpit build leaves in the output
    monkeypatch.setattr(el, 'build', lambda *a, **k: (_ for _ in ()).throw(ValueError('MACRO_EVIDENCE_TOO_LARGE')))
    code = tool.run_from_capture(out, tmp_path, reused_root(tmp_path), environ={}, now=lambda: AT,
                                 transport=FakeTransport(responses()), open_previous=_serve(live))
    printed = capsys.readouterr().out
    assert code == 1 and (out / el.FILENAME).read_bytes() == live
    assert 'BUILD_FAILED nothing_written type=ValueError' in printed and 'PREVIOUS_RESTORED' in printed
    assert '::warning title=Macro evidence not rebuilt::' in printed


def test_previous_copy_is_carried_across_text_changes_and_discarded_only_on_named_conditions():
    import macro_evidence as tool
    current = fx.runs()[-1]
    old = copy.deepcopy(current)
    old['labels'] = dict(old['labels'], summary='older wording')
    old['indicators'] = [dict(v, name='older name') for v in old['indicators']]
    old['summary'] = {k: dict(v, warning_families=[]) for k, v in old['summary'].items()}
    old.pop('resets', None)  # copies written before the reset log existed
    payload, state, reason, _ = tool.load_previous_detail(_serve(json.dumps(old).encode()))
    assert (state, reason) == ('LOADED', None)
    assert payload['series'] == current['series'] and payload['releases'] == current['releases'] and payload['events'] == current['events']
    assert payload['indicators'] == current['indicators'] and payload['labels'] == current['labels']
    # named discard conditions
    tampered = copy.deepcopy(old)
    tampered['series']['BTS:TSI:FREIGHT']['obs'].append(['bad', 1.0])
    tampered['resets'] = [{'at': '2026-11-19T03:24:22Z', 'reason': 'NO_LIVE', 'previous_generated_at': None}]
    assert tool.load_previous_detail(_serve(json.dumps(tampered).encode()))[1:] == (
        'NO_LIVE', 'PREVIOUS_DISCARDED', tampered['resets'])
    assert tool.load_previous_detail(_serve(json.dumps(dict(old, schema='macro-evidence/3')).encode()))[2] == 'PREVIOUS_DISCARDED'
    placeholder = el.encode(el.empty_payload(AT))
    assert tool.load_previous_detail(_serve(placeholder))[1:3] == ('LOADED', 'PREVIOUS_PLACEHOLDER')

    def down(request, timeout):
        raise OSError('down')
    assert tool.load_previous_detail(down)[1:3] == ('UNAVAILABLE', 'PREVIOUS_UNAVAILABLE')


def test_every_reset_is_counted_in_the_file_and_announced(tmp_path, capsys):
    import macro_evidence as tool
    out = tmp_path / 'site'
    out.mkdir()
    placeholder = el.encode(el.empty_payload(AT))
    tool.run_from_capture(out, tmp_path, reused_root(tmp_path), environ={}, now=lambda: AT,
                          transport=FakeTransport(responses()), open_previous=_serve(placeholder))
    first = el.require_macro_evidence(tool.parse_json((out / el.FILENAME).read_bytes()))
    printed = capsys.readouterr().out
    assert first['continuity'] == 'BASELINE' and first['resets'] == [
        {'at': '2026-10-20T01:00:00Z', 'reason': 'PREVIOUS_PLACEHOLDER', 'previous_generated_at': None}]
    assert 'MACRO_EVIDENCE HISTORY_RESET reason=PREVIOUS_PLACEHOLDER resets=1' in printed
    assert '::warning title=Macro evidence history reset::' in printed
    # a continuous run keeps the log and prints no warning
    body = (out / el.FILENAME).read_bytes()
    tool.run_from_capture(out, tmp_path, reused_root(tmp_path), environ={}, now=lambda: AT + timedelta(days=1),
                          transport=FakeTransport(responses()), open_previous=_serve(body))
    second = el.require_macro_evidence(tool.parse_json((out / el.FILENAME).read_bytes()))
    assert second['continuity'] == 'CONTINUOUS' and second['resets'] == first['resets']
    assert '::warning' not in capsys.readouterr().out
    # a discarded copy's log survives into the next file
    broken = json.loads(body)
    broken['series']['BTS:TSI:FREIGHT']['obs'].append(['bad', 1.0])
    tool.run_from_capture(out, tmp_path, reused_root(tmp_path), environ={}, now=lambda: AT + timedelta(days=2),
                          transport=FakeTransport(responses()), open_previous=_serve(json.dumps(broken).encode()))
    third = el.require_macro_evidence(tool.parse_json((out / el.FILENAME).read_bytes()))
    assert [r['reason'] for r in third['resets']] == ['PREVIOUS_PLACEHOLDER', 'PREVIOUS_DISCARDED']
    bad = dict(third, resets=[{'at': 'x', 'reason': 'NO_LIVE', 'previous_generated_at': None}])
    with pytest.raises(ValueError):
        el.require_macro_evidence(bad)


# ---------------------------------------------------------------- E14 publication (owner 2026-11-22)

def test_dol_mismatch_keeps_only_tag_names_and_counts(tmp_path):
    bad = (b'<r539cyNational rundate="11/21/2026"><week><weekEnded>11/15/2026</weekEnded><InitialClaims><SA>215,000</SA>'
           b'</InitialClaims></week><week><weekEnded>2026-11-22</weekEnded><Initial_Claims><SA>1</SA></Initial_Claims></week>'
           b'</r539cyNational>')
    transport = FakeTransport(responses({(mc.DOL_URL, None): (bad, {})}))
    diagnostics = []
    caps = mc.collect_macro_evidence(tmp_path, reused_root(tmp_path), environ={}, year=2026, transport=transport,
                                     clock=lambda: AT, diagnostics=diagnostics)
    assert caps['DOL:ETA539:INITIAL_CLAIMS_SA'] == {'reason': 'SCHEMA_MISMATCH'}
    dol = [d for d in diagnostics if d['stage'] == 'DOL_ETA539'][0]
    assert (dol['columns'], dol['rows']) == ('r539cyNational:InitialClaims,Initial_Claims,weekEnded;bad=1', 2)
    assert '215' not in json.dumps(diagnostics) and '11/15' not in json.dumps(diagnostics)
    assert mc.dol_shape(b'<html><body>x</body></html>')['columns'] == 'html:;bad=0'
    assert mc.dol_shape(b'not xml') == {'columns': 'NOT_XML', 'rows': None}


def test_e14_non_xml_keeps_last_observations_and_reason(tmp_path):
    sid = 'DOL:ETA539:INITIAL_CLAIMS_SA'
    manifest = reused_root(tmp_path)
    previous = fx.runs()[-1]
    at = datetime.fromisoformat(previous['generated_at']) + timedelta(days=1)
    transport = FakeTransport(responses({(mc.DOL_URL, None): (b'service unavailable', {})}))
    diagnostics = []
    captures = mc.collect_macro_evidence(tmp_path, manifest, environ={}, year=2026, transport=transport,
                                         clock=lambda: at, diagnostics=diagnostics)
    assert captures[sid] == {'reason': 'SOURCE_TEMPORARILY_UNAVAILABLE'}
    assert next(d for d in diagnostics if d['stage'] == 'DOL_ETA539')['columns'] == 'NOT_XML'
    assert [call[0] for call in transport.calls].count(mc.DOL_URL) == 1
    for old, state in [(None, 'NO_LIVE'), (previous, 'LOADED')]:
        payload = el.build(captures, previous=old, previous_state=state, now=at)
        row = el.require_macro_evidence(payload)['series'][sid]
        assert (row['state'], row['reason']) == ('NOT_AVAILABLE', 'SOURCE_TEMPORARILY_UNAVAILABLE')
        assert row['obs'] == (old['series'][sid]['obs'] if old else [])
        assert next(v for v in payload['indicators'] if v['id'] == 'E14')['reason'] == row['reason']


def test_previous_copy_under_the_earlier_e14_text_is_carried_not_reset():
    import macro_evidence as tool
    current = fx.runs()[-1]
    old = copy.deepcopy(current)
    row = old['series']['DOL:ETA539:INITIAL_CLAIMS_SA']
    row.update(el._empty_series('DOL:ETA539:INITIAL_CLAIMS_SA'), reason='TERMS_UNVERIFIED')
    old['indicators'] = [dict(v) for v in old['indicators']]
    for view in old['indicators']:
        if view['id'] == 'E14':
            view.update(state='NOT_AVAILABLE', reason='TERMS_UNVERIFIED',
                        source=dict(view['source'], publication='HELD_TERMS_UNVERIFIED', terms_checked_on='2026-10-20'))
    old['state'] = 'PARTIAL'
    with pytest.raises(ValueError):
        el.require_macro_evidence(copy.deepcopy(old))  # strict as it stands: the preserve-only path still refuses it
    body = json.dumps(old).encode()

    class Response(io.BytesIO):
        status = 200

        def geturl(self):
            return tool.SOURCE

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False
    payload, state = tool.load_previous(lambda request, timeout: Response(body))
    assert state == 'LOADED' and payload['series'] == old['series'] and payload['events'] == old['events']
    assert payload['releases'] == old['releases'] and [v['source']['publication'] for v in payload['indicators']] == ['PUBLIC'] * 13
    tampered = copy.deepcopy(old)
    tampered['series']['BTS:TSI:FREIGHT']['obs'].append(['bad', 1.0])
    assert tool.load_previous(lambda request, timeout: Response(json.dumps(tampered).encode())) == (None, 'NO_LIVE')


def test_screen_reader_requires_the_same_attributions_as_the_producer():
    """macro-evidence.js accepts a v2 file only with exactly el.ATTRIBUTIONS (#800 Codex blocker): the two copies agree."""
    js = (ROOT / 'src/investment_system/product/web_assets/macro-evidence.js').read_text(encoding='utf-8')
    for a in el.ATTRIBUTIONS:
        assert f"id:'{a['id']}',agency:'{a['agency']}'" in js and f"text:'{a['text']}'" in js
        assert "series:Object.freeze([" + ",".join(f"'{s}'" for s in a['series']) + "])" in js
