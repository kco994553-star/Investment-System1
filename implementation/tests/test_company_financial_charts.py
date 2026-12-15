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
