"""company-financial-charts.json first-draft producer (synthetic companyfacts/submissions only, no network)."""
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

import pytest

from investment_system.universe import company_financial_charts as cfc

ROOT = Path(__file__).resolve().parents[1]
PART = ROOT / 'src/investment_system/product/web_app_scope_parts/company-financial-charts.js'
CIK = '0000000042'
AS_OF = datetime(2026, 12, 15, 12, 0, tzinfo=timezone.utc)
ACCN = {'10-K 2023': '0000000042-24-000001', '10-K 2024': '0000000042-25-000001', '10-K 2025': '0000000042-26-000001',
        '10-Q 2025-03': '0000000042-25-000002', '10-Q 2025-06': '0000000042-25-000003', '10-Q 2025-09': '0000000042-25-000004',
        '10-Q 2026-03': '0000000042-26-000002', '10-Q 2026-06': '0000000042-26-000003', '10-Q 2026-09': '0000000042-26-000004'}
FILED = {'10-K 2023': '2024-02-15', '10-K 2024': '2025-02-14', '10-K 2025': '2026-02-13',
         '10-Q 2025-03': '2025-05-01', '10-Q 2025-06': '2025-08-01', '10-Q 2025-09': '2025-11-03',
         '10-Q 2026-03': '2026-05-01', '10-Q 2026-06': '2026-08-03', '10-Q 2026-09': '2026-11-02'}
# Annual and YTD flows (USD). 2025: Q1 200, H1 450, 9M 720, FY 1000 -> standalone 200/250/270/280.
FLOWS = {
    'Revenues': {'2023': 800, '2024': 900, '2025': 1000, '2025-03': 200, '2025-06': 450, '2025-09': 720,
                 '2026-03': 230, '2026-06': 480, '2026-09': 760},
    'OperatingIncomeLoss': {'2023': 160, '2024': 180, '2025': 200, '2025-03': 40, '2025-06': 90, '2025-09': 144,
                            '2026-03': 46, '2026-06': 96, '2026-09': 152},
    'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest':
        {'2023': 160, '2024': 180, '2025': 200},
    'IncomeTaxExpenseBenefit': {'2023': 40, '2024': 45, '2025': 50},
    'NetIncomeLoss': {'2023': 120, '2024': 135, '2025': 150, '2025-03': 30, '2025-06': 67, '2025-09': 108,
                      '2026-03': 34, '2026-06': 72, '2026-09': 114},
    'NetCashProvidedByUsedInOperatingActivities': {'2023': 180, '2024': 190, '2025': 210, '2025-03': 50, '2025-06': 100,
                                                   '2025-09': 150, '2026-03': 40, '2026-06': 95, '2026-09': 150},
    # 2026 Q1: capex == OCF -> FCF is a real 0.
    'PaymentsToAcquirePropertyPlantAndEquipment': {'2023': 30, '2024': 35, '2025': 40, '2025-03': 10, '2025-06': 20,
                                                   '2025-09': 30, '2026-03': 40, '2026-06': 50, '2026-09': 60},
}
EPS = {'2023': 1.2, '2024': 1.35, '2025': 1.5, '2025-03': 0.3, 'Q2 2025': 0.37, 'Q3 2025': 0.41,
       '2026-03': 0.34, 'Q2 2026': 0.38, 'Q3 2026': 0.42}
INSTANTS = {'StockholdersEquity': {'2023': 500, '2024': 560, '2025': 640},
            'LongTermDebt': {'2023': 200, '2024': 200, '2025': 200},
            'CashAndCashEquivalentsAtCarryingValue': {'2023': 100, '2024': 160, '2025': 240}}


def _span(key):
    year = key[:4]
    if len(key) == 4:
        return f'{year}-01-01', f'{year}-12-31', f'10-K {year}'
    month = key[5:]
    end = {'03': '-03-31', '06': '-06-30', '09': '-09-30'}[month]
    return f'{year}-01-01', year + end, f'10-Q {key}'


def _row(value, start, end, filing):
    row = {'end': end, 'val': value, 'accn': ACCN[filing], 'form': filing.split()[0], 'filed': FILED[filing]}
    if start is not None:
        row['start'] = start
    return row


def companyfacts(*, drop=(), flows=None):
    gaap = {}
    for concept, values in (flows or FLOWS).items():
        rows = [_row(v, *_span(k)) for k, v in values.items() if (concept, k) not in drop]
        gaap[concept] = {'units': {'USD': rows}}
    eps = []
    for key, value in EPS.items():
        if key.startswith('Q'):
            quarter, year = key.split()
            start, end, filing = {'Q2': (f'{year}-04-01', f'{year}-06-30', f'10-Q {year}-06'),
                                  'Q3': (f'{year}-07-01', f'{year}-09-30', f'10-Q {year}-09')}[quarter]
        else:
            start, end, filing = _span(key)
        eps.append(_row(value, start, end, filing))
    gaap['EarningsPerShareDiluted'] = {'units': {'USD/shares': eps}}
    for concept, values in INSTANTS.items():
        gaap[concept] = {'units': {'USD': [_row(v, None, f'{k}-12-31', f'10-K {k}') for k, v in values.items()]}}
    return json.dumps({'cik': int(CIK), 'entityName': 'Synthetic', 'facts': {'us-gaap': gaap}}).encode()


def submissions(*, skip=(), late=(), sic='3571'):
    accns = [a for k, a in ACCN.items() if k not in skip]
    times = []
    for key, accn in ACCN.items():
        if key in skip:
            continue
        times.append('2026-12-15T21:30:00.000Z' if key in late else FILED[key] + 'T20:05:01.000Z')
    return json.dumps({'cik': CIK, 'sic': sic, 'filings': {'recent': {'accessionNumber': accns,
                                                                       'acceptanceDateTime': times}}}).encode()


def trends(facts=None, subs=None, **kw):
    return cfc.build_trends(cik=CIK, companyfacts_body=facts or companyfacts(), submissions_bodies=[subs or submissions()],
                            as_of=AS_OF, **kw)


def pick(section, metric, frequency, end):
    rows = [r for r in section['rows'] if r['metric'] == metric and r['frequency'] == frequency
            and r['fiscal_period']['end'] == end]
    assert len(rows) == 1, (metric, frequency, end)
    return rows[0]


def test_fy_rows_and_quarters_differenced_from_ytd():
    s = trends(fq_quarters=8)
    assert s['status'] == 'READY' and s['reason'] is None
    assert [pick(s, 'revenue', 'FY', f'{y}-12-31')['value'] for y in (2023, 2024, 2025)] == [800, 900, 1000]
    q = [pick(s, 'revenue', 'FQ', e)['value'] for e in ('2025-03-31', '2025-06-30', '2025-09-30', '2025-12-31')]
    assert q == [200, 250, 270, 280]
    q2 = pick(s, 'revenue', 'FQ', '2025-06-30')
    assert q2['fiscal_period'] == {'start': '2025-04-01', 'end': '2025-06-30'} and q2['period_basis'] == 'FQ'
    assert [e['accession'] for e in q2['evidence_refs']] == [ACCN['10-Q 2025-03'], ACCN['10-Q 2025-06']]
    q4 = pick(s, 'revenue', 'FQ', '2025-12-31')
    assert q4['fiscal_period']['start'] == '2025-10-01'
    assert {e['accession'] for e in q4['evidence_refs']} == {ACCN['10-K 2025'], ACCN['10-Q 2025-09']}
    sha = hashlib.sha256(companyfacts()).hexdigest()
    assert all(e['sha256'] == sha for r in s['rows'] for e in r['evidence_refs'])
    assert q4['evidence_refs'][0]['published_at'] == '2025-11-03T20:05:01Z'
    # current fiscal year: three reported quarters, no Q4 yet
    assert pick(s, 'revenue', 'FQ', '2026-09-30')['value'] == 280
    assert pick(s, 'operating_margin', 'FQ', '2025-12-31')['value'] == pytest.approx(56 / 280)
    assert pick(s, 'fcf', 'FY', '2025-12-31')['value'] == 170
    assert pick(s, 'fcf_margin', 'FY', '2025-12-31')['value'] == pytest.approx(0.17)


def test_default_period_counts_and_row_order():
    s = trends()
    assert len(s['rows']) == len(cfc.METRICS) * (3 + cfc.DEFAULT_FQ_QUARTERS)   # only 3 FY on file
    ends = [r['fiscal_period']['end'] for r in s['rows'] if r['metric'] == 'revenue' and r['frequency'] == 'FQ']
    assert ends == ['2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30']


def test_real_zero_stays_zero_and_nonpositive_revenue_is_a_reason():
    s = trends()
    zero = pick(s, 'fcf', 'FQ', '2026-03-31')
    assert zero['value'] == 0 and zero['reason'] is None and zero['evidence_refs']
    assert pick(s, 'fcf_margin', 'FQ', '2026-03-31')['value'] == 0
    flows = json.loads(json.dumps(FLOWS))
    flows['Revenues']['2026-03'] = 0
    s = trends(companyfacts(flows=flows))
    assert pick(s, 'revenue', 'FQ', '2026-03-31')['value'] == 0
    margin = pick(s, 'operating_margin', 'FQ', '2026-03-31')
    assert margin['value'] is None and margin['reason'] == 'REVENUE_NONPOSITIVE' and margin['evidence_refs'] == []


def test_missing_inputs_are_null_with_fixed_reasons():
    capex = 'PaymentsToAcquirePropertyPlantAndEquipment'
    s = trends(companyfacts(drop={(capex, '2025'), ('NetCashProvidedByUsedInOperatingActivities', '2025-06')}), fq_quarters=8)
    assert pick(s, 'fcf', 'FY', '2025-12-31')['reason'] == 'SEC_FACT_MISSING'
    assert pick(s, 'fcf', 'FQ', '2025-06-30')['reason'] == 'SEC_FACT_MISSING'
    assert pick(s, 'fcf', 'FQ', '2025-09-30')['reason'] == 'YTD_COMPONENT_MISSING'
    assert pick(s, 'fcf_margin', 'FQ', '2025-09-30')['reason'] == 'YTD_COMPONENT_MISSING'
    assert pick(s, 'revenue', 'FY', '2025-12-31')['value'] == 1000
    for row in s['rows']:
        assert (row['value'] is None) == (row['reason'] is not None)
        assert row['reason'] is None or row['reason'] in cfc.REASONS


def test_eps_quarters_use_discrete_facts_never_differenced():
    s = trends(fq_quarters=8)
    assert [pick(s, 'diluted_eps', 'FQ', e)['value'] for e in ('2025-03-31', '2025-06-30', '2025-09-30')] == [0.3, 0.37, 0.41]
    q4 = pick(s, 'diluted_eps', 'FQ', '2025-12-31')
    assert q4['value'] is None and q4['reason'] == 'QUARTER_EPS_NOT_REPORTED'
    fy = pick(s, 'diluted_eps', 'FY', '2025-12-31')
    assert fy['value'] == 1.5 and fy['unit'] == 'USD/shares' and fy['share_basis'] == 'AS_REPORTED'


def test_roic_fy_definition_and_pending_quarterly_ttm():
    s = trends()
    # 2025: NOPAT 200 * (1 - 50/200) = 150; IC 2024 = 560+200-160 = 600, 2025 = 640+200-240 = 600 -> 0.25
    roic = pick(s, 'roic', 'FY', '2025-12-31')
    assert roic['value'] == pytest.approx(0.25) and roic['unit'] == 'ratio' and roic['period_basis'] == 'FY'
    assert {e['accession'] for e in roic['evidence_refs']} == {ACCN['10-K 2024'], ACCN['10-K 2025']}
    first = pick(s, 'roic', 'FY', '2023-12-31')
    assert first['value'] is None and first['reason'] == 'INVESTED_CAPITAL_UNAVAILABLE'
    fq = pick(s, 'roic', 'FQ', '2026-09-30')
    assert fq['period_basis'] == 'TTM' and fq['value'] is None and fq['reason'] == 'ROIC_METHOD_PENDING'
    assert fq['fiscal_period'] == {'start': '2025-10-01', 'end': '2026-09-30'}
    bank = trends(subs=submissions(sic='6021'))
    assert pick(bank, 'roic', 'FY', '2025-12-31')['reason'] == 'ROIC_NOT_APPLICABLE_FINANCIAL'


def test_publication_time_from_submissions_only():
    s = trends(subs=submissions(skip={'10-K 2025'}))
    assert pick(s, 'revenue', 'FY', '2025-12-31')['reason'] == 'PUBLICATION_TIME_UNRESOLVED'
    assert pick(s, 'revenue', 'FY', '2024-12-31')['value'] == 900
    # Filed on the cutoff day but accepted after as_of: not public yet.
    late = dict(FILED)
    FILED['10-Q 2026-09'] = '2026-12-15'
    try:
        s = trends(subs=submissions(late={'10-Q 2026-09'}))
    finally:
        FILED.clear()
        FILED.update(late)
    assert pick(s, 'revenue', 'FQ', '2026-09-30')['reason'] == 'NOT_PUBLIC_AS_OF'


def test_bad_input_is_a_section_reason():
    assert trends(subs=json.dumps({'cik': '0000000043', 'filings': {}}).encode()) == \
        {'status': 'UNAVAILABLE', 'reason': 'INVALID_INPUT', 'rows': []}
    assert trends(facts=b'{"cik": 42, "cik": 42}')['reason'] == 'INVALID_INPUT'
    assert trends(facts=b'\xff')['reason'] == 'INVALID_INPUT'
    assert trends(facts=json.dumps({'cik': 42, 'facts': {}}).encode())['reason'] == 'NO_ANNUAL_SEC_FINANCIALS'
    with pytest.raises(ValueError):
        cfc.build_trends(cik='42', companyfacts_body=companyfacts(), submissions_bodies=[submissions()], as_of=AS_OF)


def document(trends_by_issuer=None, ids=(CIK, '0000000043')):
    return cfc.build_document(as_of=AS_OF, population_version='synthetic-1', roster_day='2026-12-15',
                              roster_sha256='c' * 64, issuer_ids=list(ids),
                              trends_by_issuer={CIK: trends()} if trends_by_issuer is None else trends_by_issuer)


def test_document_shape_and_uncollected_issuers():
    doc = document()
    assert doc['schema'] == 'company-financial-charts/1' and doc['as_of'] == '2026-12-15T12:00:00Z'
    assert doc['population_id'] == 'operating' and [i['issuer_id'] for i in doc['issuers']] == [CIK, '0000000043']
    other = doc['issuers'][1]
    assert other['trends'] == {'status': 'NOT_COLLECTED', 'reason': 'SEC_FACTS_NOT_COLLECTED', 'rows': []}
    for issuer in doc['issuers']:
        assert issuer['guidance'] == {'status': 'NOT_COLLECTED', 'reason': 'AI_EXTRACTION_PENDING', 'rows': []}
        assert issuer['growth'] == {'status': 'NOT_COLLECTED', 'reason': 'GROWTH_COMPARISON_PENDING', 'rows': []}
    for bad in (lambda: document(ids=(CIK, CIK)), lambda: document({'0000000099': trends()}),
                lambda: document(ids=('42',))):
        with pytest.raises(ValueError):
            bad()
    broken = document()
    broken['issuers'][0]['trends']['rows'][0]['period_basis'] = 'TTM'
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.encode(broken)


def test_byte_limit_fails_with_fixed_code():
    one = trends()
    ids = [str(n).zfill(10) for n in range(1, 400)]
    doc = document({i: one for i in ids}, ids=ids)
    with pytest.raises(ValueError, match=cfc.TOO_LARGE):
        cfc.encode(doc)
    assert len(cfc.encode(document())) <= cfc.MAX_BYTES


NODE_SCRIPT = r"""
const fs = require('fs');
const {load, company} = require(process.argv[1]);
const body = fs.readFileSync(process.argv[2]);
(async () => {
  const doc = await load({fetch: async () => new Response(body)});
  if (!doc) { console.error('rejected'); process.exit(2); }
  const view = company(doc, process.argv[3]);
  process.stdout.write(JSON.stringify({status: view.status, trends: view.trends.status, rows: view.trends.rows.length,
    guidance: view.guidance.status, growth: view.growth.reason, other: company(doc, '0000000043').trends.status}));
})().catch(e => { console.error(e); process.exit(3); });
"""


@pytest.mark.skipif(shutil.which('node') is None, reason='node not installed')
def test_built_document_is_accepted_by_the_js_reader(tmp_path):
    doc = document()
    path = tmp_path / cfc.FILENAME
    path.write_bytes(cfc.encode(doc))
    out = subprocess.run(['node', '-e', NODE_SCRIPT, str(PART), str(path), CIK], capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    got = json.loads(out.stdout)
    assert got == {'status': 'READY', 'trends': 'READY', 'rows': len(doc['issuers'][0]['trends']['rows']),
                   'guidance': 'NOT_COLLECTED', 'growth': 'GROWTH_COMPARISON_PENDING', 'other': 'NOT_COLLECTED'}


# ---------------- schema 2 (evidence table + fixed-column row arrays) ----------------
SHA_A, SHA_B = 'a' * 64, 'b' * 64


def _ref(accn, sha=SHA_A, when='2025-02-14T20:05:01Z'):
    return {'accession': accn, 'sha256': sha, 'published_at': when}


def _hand_row(metric, frequency, end, value, refs, reason=None, **extra):
    row = {'metric': metric, 'frequency': frequency,
           'period_basis': 'TTM' if frequency == 'FQ' and metric == 'roic' else frequency,
           'fiscal_period': {'start': end[:4] + '-01-01', 'end': end}, 'scope': 'consolidated',
           'unit': 'ratio' if metric in ('operating_margin', 'fcf_margin', 'roic') else 'USD', 'currency': 'USD',
           'value': value, 'reason': reason, 'evidence_refs': refs}
    row.update(extra)
    return row


def hand_section():
    """Repeated, unique and near-duplicate evidence; multi-source refs in a non-sorted (role) order; 0 and null."""
    a, b, c = '0000000043-25-000001', '0000000043-25-000002', '0000000043-25-000003'
    rows = [
        _hand_row('revenue', 'FY', '2024-12-31', 900, [_ref(a)]),
        _hand_row('fcf', 'FQ', '2024-06-30', 0, [_ref(c), _ref(b)]),                 # minuend, subtrahend
        _hand_row('fcf_margin', 'FQ', '2024-06-30', 0, [_ref(c), _ref(b), _ref(a)]),
        _hand_row('operating_margin', 'FY', '2024-12-31', None, [], reason='REVENUE_NONPOSITIVE'),
        _hand_row('revenue', 'FQ', '2024-03-31', 200, [_ref(a, sha=SHA_B)]),          # same accession, other sha
        _hand_row('revenue', 'FQ', '2024-09-30', 270, [_ref(a, when='2025-02-14T20:05:02Z')]),   # other time
        _hand_row('diluted_eps', 'FY', '2024-12-31', 1.5, [_ref(a)], share_basis='AS_REPORTED'),
        _hand_row('roic', 'FQ', '2024-09-30', None, [], reason='ROIC_METHOD_PENDING'),
    ]
    return {'status': 'READY', 'reason': None, 'rows': rows}


def mixed_kwargs():
    return dict(as_of=AS_OF, population_version='synthetic-1', roster_day='2026-12-15', roster_sha256='c' * 64,
                issuer_ids=[CIK, '0000000043', '0000000044'],
                trends_by_issuer={CIK: trends(fq_quarters=8), '0000000043': hand_section()})


def test_v2_restores_the_same_v1_rows():
    v1 = cfc.build_document(**mixed_kwargs())
    v2 = cfc.build_document_v2(**mixed_kwargs())
    assert v2['schema'] == cfc.SCHEMA_V2 and v2['trend_columns'] == list(cfc.TREND_COLUMNS)
    assert cfc.restore_v1_document(v2) == v1
    assert cfc.restore_v1_rows(v2) == {i['issuer_id']: i['trends']['rows'] for i in v1['issuers']}
    hand = v2['issuers'][1]['trends']
    # identical field sets share an index; a differing sha256 or published_at gets its own entry
    assert len(hand['evidence']) == 5
    col = cfc.TREND_COLUMNS.index('evidence')
    assert [r[col] for r in hand['rows']] == [[0], [1, 2], [1, 2, 0], [], [3], [4], [0], []]
    restored = cfc.restore_v1_rows(v2)['0000000043']
    assert [e['accession'] for e in restored[2]['evidence_refs']] == \
        ['0000000043-25-000003', '0000000043-25-000002', '0000000043-25-000001']
    assert restored[1]['value'] == 0 and type(restored[1]['value']) is int
    assert restored[3]['value'] is None and restored[3]['reason'] == 'REVENUE_NONPOSITIVE'
    assert restored[6]['share_basis'] == 'AS_REPORTED' and 'share_basis' not in restored[0]
    assert v2['issuers'][2]['trends'] == {'status': 'NOT_COLLECTED', 'reason': 'SEC_FACTS_NOT_COLLECTED',
                                          'evidence': [], 'rows': []}
    # the producer's own multi-filing rows keep their order and units
    assert cfc.restore_v1_rows(v2)[CIK] == trends(fq_quarters=8)['rows']


def test_v2_encoding_is_byte_identical_on_rerun():
    first = cfc.encode(cfc.build_document_v2(**mixed_kwargs()))
    assert first == cfc.encode(cfc.build_document_v2(**mixed_kwargs()))
    assert first == cfc.encode(cfc.to_v2(cfc.restore_v1_document(json.loads(first))))
    assert json.loads(first)['schema'] == 'company-financial-charts/2'


@pytest.mark.parametrize('index', [5, 99, -1, -5, 0.0, 1.5, '0', True, None, [0]])
def test_v2_rejects_bad_evidence_indices(index):
    doc = cfc.build_document_v2(**mixed_kwargs())
    doc['issuers'][1]['trends']['rows'][0][cfc.TREND_COLUMNS.index('evidence')] = [index]
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.require_document(doc)
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.encode(doc)


def test_v2_rejects_bad_tables_and_columns():
    def broken(change):
        doc = cfc.build_document_v2(**mixed_kwargs())
        change(doc)
        with pytest.raises(ValueError, match=cfc.INVALID):
            cfc.require_document(doc)
    hand = lambda d: d['issuers'][1]['trends']
    broken(lambda d: hand(d)['evidence'].append(list(hand(d)['evidence'][0])))      # duplicate entry
    broken(lambda d: hand(d)['evidence'].append(['0000000043-25-000009', SHA_A, '2025-02-14T20:05:01Z']))  # unused
    broken(lambda d: hand(d)['evidence'][0].__setitem__(1, 'x' * 64))                # bad sha256 value
    broken(lambda d: hand(d)['evidence'][0].pop())
    broken(lambda d: hand(d)['rows'][0].pop())
    broken(lambda d: d['trend_columns'].reverse())
    broken(lambda d: d.__setitem__('evidence_columns', ['accession', 'published_at', 'sha256']))
    broken(lambda d: d['issuers'][2]['trends'].pop('evidence'))
    broken(lambda d: hand(d)['rows'][3].__setitem__(cfc.TREND_COLUMNS.index('reason'), None))   # null w/o reason
    broken(lambda d: hand(d)['rows'][0].__setitem__(cfc.TREND_COLUMNS.index('share_basis'), 'as reported'))


# ---------------- size: synthetic 504-issuer universe (no real data) ----------------
def _h(*parts):
    return int.from_bytes(hashlib.sha256(':'.join(map(str, parts)).encode()).digest()[:6], 'big')


def synthetic_issuer(n):
    """Deterministic companyfacts/submissions bytes of a fictional issuer: FY 2021-2025, 10-Q YTD through 2026 Q3,
    issuer-specific 8-12 digit flows, 2-decimal EPS, one accession per filing."""
    cik = str(n).zfill(10)
    filings = []
    for y in range(2021, 2027):
        filings += [(f'10-Q {y}-{q}', f'{y}-{m}') for q, m in (('03', '05-01'), ('06', '08-01'), ('09', '11-02'))]
        if y < 2026:
            filings.append((f'10-K {y}', f'{y + 1}-02-14'))
    accn = {k: f'{cik}-{filed[2:4]}-{i + 1:06d}' for i, (k, filed) in enumerate(filings)}
    filed = dict(filings)

    def fact(value, start, end, filing):
        out = {'end': end, 'val': value, 'accn': accn[filing], 'form': filing.split()[0], 'filed': filed[filing]}
        if start:
            out['start'] = start
        return out
    scale = 10 ** (7 + _h(n, 's') % 5) + _h(n, 'm') % 9999991
    shares = {'Revenues': 1.0, 'OperatingIncomeLoss': 0.18,
              'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest': 0.16,
              'IncomeTaxExpenseBenefit': 0.035, 'NetCashProvidedByUsedInOperatingActivities': 0.21,
              'PaymentsToAcquirePropertyPlantAndEquipment': 0.06}
    gaap = {}
    for concept, share in shares.items():
        rows = []
        for y in range(2021, 2027):
            base = scale * (1 + 0.07 * (y - 2021)) * (1 + (_h(n, concept, y) % 200 - 100) / 1000)
            total = 0
            for i, (q, end) in enumerate((('03', '-03-31'), ('06', '-06-30'), ('09', '-09-30'))):
                total += int(base * share * (0.24 + 0.005 * i) + _h(n, concept, y, q) % 1000)
                rows.append(fact(total, f'{y}-01-01', f'{y}{end}', f'10-Q {y}-{q}'))
            if y < 2026:
                rows.append(fact(int(total * 1.33) + _h(n, concept, y) % 997, f'{y}-01-01', f'{y}-12-31', f'10-K {y}'))
        gaap[concept] = {'units': {'USD': rows}}
    eps = []
    for y in range(2021, 2027):
        for q, start, end in (('03', '01-01', '03-31'), ('06', '04-01', '06-30'), ('09', '07-01', '09-30')):
            eps.append(fact(round(_h(n, 'eps', y, q) % 400 / 100 + 0.01, 2), f'{y}-{start}', f'{y}-{end}', f'10-Q {y}-{q}'))
        if y < 2026:
            eps.append(fact(round(_h(n, 'eps', y) % 1600 / 100 + 0.01, 2), f'{y}-01-01', f'{y}-12-31', f'10-K {y}'))
    gaap['EarningsPerShareDiluted'] = {'units': {'USD/shares': eps}}
    for concept, share in (('StockholdersEquity', 0.5), ('LongTermDebt', 0.2), ('CashAndCashEquivalentsAtCarryingValue', 0.1)):
        gaap[concept] = {'units': {'USD': [fact(int(scale * share * (1 + 0.05 * (y - 2020))) + _h(n, concept, y) % 1000,
                                                None, f'{y}-12-31', f'10-K {y}') for y in range(2021, 2026)]}}
    facts = json.dumps({'cik': n, 'entityName': 'Synthetic', 'facts': {'us-gaap': gaap}}).encode()
    subs = json.dumps({'cik': cik, 'sic': '3571', 'filings': {'recent': {
        'accessionNumber': [accn[k] for k, _ in filings],
        'acceptanceDateTime': [filed[k] + 'T20:05:01.000Z' for k, _ in filings]}}}).encode()
    return cik, facts, subs


def synthetic_universe_kwargs(count=504):
    ids, sections = [], {}
    for n in range(1, count + 1):
        cik, facts, subs = synthetic_issuer(n)
        ids.append(cik)
        sections[cik] = cfc.build_trends(cik=cik, companyfacts_body=facts, submissions_bodies=[subs], as_of=AS_OF)
    return dict(as_of=AS_OF, population_version='synthetic-1', roster_day='2026-12-15', roster_sha256='c' * 64,
                issuer_ids=ids, trends_by_issuer=sections)


def serialized_size(doc):
    return len(json.dumps(doc, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8'))


def test_synthetic_full_universe_size_and_round_trip():
    kwargs = synthetic_universe_kwargs()
    v1 = cfc.build_document(**kwargs)
    assert all(len(i['trends']['rows']) == len(cfc.METRICS) * 8 for i in v1['issuers'])   # 4 FY + 4 FQ each
    v2 = cfc.to_v2(v1)
    assert cfc.restore_v1_document(v2) == v1
    v1_bytes, v2_bytes = serialized_size(v1), serialized_size(v2)
    print(f'synthetic 504 issuers: v1 {v1_bytes} B, v2 {v2_bytes} B, cap {cfc.MAX_BYTES} B')
    assert v2_bytes < v1_bytes * 0.35
    if v2_bytes > cfc.MAX_BYTES:
        with pytest.raises(ValueError, match=cfc.TOO_LARGE):
            cfc.encode(v2)
