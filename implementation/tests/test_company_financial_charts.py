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
        {'2023': 160, '2024': 180, '2025': 200, '2025-03': 40, '2025-06': 90, '2025-09': 144,
         '2026-03': 46, '2026-06': 96, '2026-09': 152},
    'IncomeTaxExpenseBenefit': {'2023': 40, '2024': 45, '2025': 50, '2025-03': 10, '2025-06': 22, '2025-09': 36,
                                '2026-03': 11, '2026-06': 24, '2026-09': 38},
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
    assert fy['value'] == 1.5 and fy['unit'] == 'USD/shares' and fy['share_basis'] == cfc.SHARE_BASIS


def test_roic_fy_definition_and_quarterly_ttm():
    s = trends()
    # 2025: NOPAT 200 * (1 - 50/200) = 150; IC 2024 = 560+200-160 = 600, 2025 = 640+200-240 = 600 -> 0.25
    roic = pick(s, 'roic', 'FY', '2025-12-31')
    assert roic['value'] == pytest.approx(0.25) and roic['unit'] == 'ratio' and roic['period_basis'] == 'FY'
    assert {e['accession'] for e in roic['evidence_refs']} == {ACCN['10-K 2024'], ACCN['10-K 2025']}
    first = pick(s, 'roic', 'FY', '2023-12-31')
    assert first['value'] is None and first['reason'] == 'INVESTED_CAPITAL_UNAVAILABLE'
    fq = pick(s, 'roic', 'FQ', '2026-09-30')   # no balance sheet at 2026-09-30 on file
    assert fq['period_basis'] == 'TTM' and fq['value'] is None and fq['reason'] == 'INVESTED_CAPITAL_UNAVAILABLE'
    assert fq['fiscal_period'] == {'start': '2025-10-01', 'end': '2026-09-30'}
    # TTM 2025: standalone EBIT 40/50/54/56, pretax the same, tax 10/12/14/14 -> NOPAT 30 + 38 + 40 + 42 = 150;
    # IC one year before (2024-12-31) 600 and at the quarter end 600 -> 0.25
    q4 = pick(s, 'roic', 'FQ', '2025-12-31')
    assert q4['value'] == pytest.approx(0.25) and q4['reason'] is None
    assert ACCN['10-Q 2025-09'] in {e['accession'] for e in q4['evidence_refs']}
    assert pick(trends(fq_quarters=8), 'roic', 'FQ', '2025-09-30')['reason'] == 'ROIC_TTM_INCOMPLETE'   # no 2024 quarters
    assert pick(trends(facts=companyfacts(drop={('OperatingIncomeLoss', '2025-06')})), 'roic', 'FQ',
                '2025-12-31')['reason'] == 'ROIC_TTM_INCOMPLETE'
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




# ---------------- schema 2 (tables + metric x period grid, operand roles) ----------------
SHA_A, SHA_B = 'a' * 64, 'b' * 64
T = cfc.TRENDS_V2_KEYS


def _ref(accn, sha=SHA_A, when='2025-02-14T20:05:01Z'):
    return {'accession': accn, 'sha256': sha, 'published_at': when}


def _hand_row(metric, frequency, start, end, value, refs, reason=None, **extra):
    row = {'metric': metric, 'frequency': frequency,
           'period_basis': 'TTM' if frequency == 'FQ' and metric == 'roic' else frequency,
           'fiscal_period': {'start': start, 'end': end}, 'scope': 'consolidated',
           'unit': 'ratio' if metric in ('operating_margin', 'fcf_margin', 'roic') else 'USD', 'currency': 'USD',
           'value': value, 'reason': reason, 'evidence_refs': sorted(refs, key=lambda r: tuple(r.values()))}
    row.update(extra)
    return row


def hand_section():
    """Legacy v1 rows in grid order: repeated/unique/near-duplicate evidence (other sha256, other time), overrides
    (currency, scope, TTM start), 0 and null."""
    a, b, c = '0000000043-25-000001', '0000000043-25-000002', '0000000043-25-000003'
    rows = [
        _hand_row('revenue', 'FY', '2024-01-01', '2024-12-31', 900, [_ref(a)]),
        _hand_row('revenue', 'FQ', '2024-01-01', '2024-03-31', 200, [_ref(a, sha=SHA_B)], currency='EUR', unit='EUR'),
        _hand_row('revenue', 'FQ', '2024-07-01', '2024-09-30', 270, [_ref(a, when='2025-02-14T20:05:02Z')]),
        _hand_row('diluted_eps', 'FY', '2024-01-01', '2024-12-31', 1.5, [_ref(a)], unit='USD/shares',
                  share_basis=cfc.SHARE_BASIS),
        _hand_row('operating_margin', 'FY', '2024-01-01', '2024-12-31', None, [], reason='REVENUE_NONPOSITIVE',
                  scope='parent_only'),
        _hand_row('fcf', 'FQ', '2024-07-01', '2024-09-30', 0, [_ref(c), _ref(b)]),
        _hand_row('fcf_margin', 'FQ', '2024-07-01', '2024-09-30', 0, [_ref(c), _ref(b), _ref(a)]),
        _hand_row('roic', 'FQ', '2024-01-01', '2024-09-30', None, [], reason='ROIC_METHOD_PENDING'),
    ]
    return {'status': 'READY', 'reason': None, 'rows': rows}


def mixed_kwargs(operands=True):
    return dict(as_of=AS_OF, population_version='synthetic-1', roster_day='2026-12-15', roster_sha256='c' * 64,
                issuer_ids=[CIK, '0000000043', '0000000044'],
                trends_by_issuer={CIK: trends(fq_quarters=8, operands=operands), '0000000043': hand_section()})


def test_operands_do_not_change_the_v1_output():
    plain, rich = trends(fq_quarters=8), trends(fq_quarters=8, operands=True)
    assert [{k: v for k, v in r.items() if k != 'operands'} for r in rich['rows']] == plain['rows']
    assert all(r['evidence_refs'] == cfc.project_evidence(r['operands']) for r in rich['rows'])
    assert cfc.build_document(**mixed_kwargs()) == cfc.build_document(**mixed_kwargs(operands=False))
    q2 = pick(rich, 'revenue', 'FQ', '2025-06-30')['operands']
    assert [(o['role'], o['period_start'], o['period_end'], o['accession']) for o in q2] == [
        ('revenue.minuend', '2025-01-01', '2025-06-30', ACCN['10-Q 2025-06']),
        ('revenue.subtrahend', '2025-01-01', '2025-03-31', ACCN['10-Q 2025-03'])]
    roic = [(o['role'], o['period_start'], o['period_end']) for o in pick(rich, 'roic', 'FY', '2025-12-31')['operands']]
    assert roic[:3] == [('ebit.value', '2025-01-01', '2025-12-31'), ('pretax_income.value', '2025-01-01', '2025-12-31'),
                        ('income_tax.value', '2025-01-01', '2025-12-31')]
    assert ('equity.closing', None, '2025-12-31') in roic and ('equity.opening', None, '2024-12-31') in roic


def test_v2_restores_v1_and_recorded_operands():
    v1 = cfc.build_document(**mixed_kwargs())
    v2 = cfc.build_document_v2(**mixed_kwargs())
    assert v2['schema'] == cfc.SCHEMA_V2 and v2['roles'] == list(cfc.ROLES) and v2['metrics'] == list(cfc.METRICS)
    assert cfc.restore_v1_document(v2) == v1
    rich = trends(fq_quarters=8, operands=True)
    assert cfc.restore_operands(v2)[CIK] == [r['operands'] for r in rich['rows']]
    own = v2['issuers'][0]['trends']
    assert own['scope'] == 'consolidated' and own['currency'] == 'USD' and len(own['hashes']) == 1
    assert all(len(e) == 2 for e in own['evidence']) and len(own['grid']) == 6
    assert all(len(line) == len(own['periods']) == 10 for line in own['grid'])   # 3 FY + 7 FQ on file
    # legacy issuer: roles UNKNOWN with null span; two hashes -> a hash column; overrides only where values differ
    hand = v2['issuers'][1]['trends']
    assert len(hand['hashes']) == 2 and all(len(e) == 3 for e in hand['evidence']) and len(hand['evidence']) == 5
    assert {cfc.ROLES[o[0]] for o in hand['operands']} == {'UNKNOWN'} and {o[1] for o in hand['operands']} == {None}
    overrides = [c[3] for line in hand['grid'] for c in line if c is not None and len(c) == 4]
    assert overrides == [{'currency': 'EUR'}, {'scope': 'parent_only'}, {'period_start': '2024-01-01'}]
    assert v2['issuers'][2]['trends'] == {'status': 'NOT_COLLECTED', 'reason': 'SEC_FACTS_NOT_COLLECTED',
                                          'scope': None, 'currency': None, 'hashes': [], 'evidence': [], 'spans': [],
                                          'periods': [], 'operands': [], 'grid': []}


def _same_filing_facts():
    """Synthetic: the 10-Q of 2025-06 also re-reports Q1 2025 revenue (a later filing wins), so Q2 = H1 - Q1 subtracts
    two values of ONE filing."""
    facts = json.loads(companyfacts())
    facts['facts']['us-gaap']['Revenues']['units']['USD'].append(
        {'start': '2025-01-01', 'end': '2025-03-31', 'val': 200, 'accn': ACCN['10-Q 2025-06'], 'form': '10-Q',
         'filed': FILED['10-Q 2025-06']})
    return json.dumps(facts).encode()


def test_two_roles_of_one_filing_keep_both_roles_and_one_v1_filing():
    section = trends(_same_filing_facts(), fq_quarters=8, operands=True)
    kwargs = dict(mixed_kwargs(), trends_by_issuer={CIK: section})
    v2 = cfc.build_document_v2(**kwargs)
    table = cfc.expand_tables(v2['issuers'][0]['trends'])
    periods = [table['spans'][p[1]] + [p[0]] for p in table['periods']]
    for metric, period, roles in (('revenue', ['2025-04-01', '2025-06-30', 'FQ'], ['revenue.minuend', 'revenue.subtrahend']),
                                  ('fcf', ['2025-01-01', '2025-12-31', 'FY'],
                                   ['operating_cash_flow.value', 'capital_expenditure.value'])):
        cell = table['grid'][cfc.METRICS.index(metric)][periods.index(period)]
        ops = [table['operands'][i] for i in cell[2]]
        assert [cfc.ROLES[o[0]] for o in ops] == roles
        assert len({o[2] for o in ops}) == 1                      # the same evidence index under two roles
        assert len({o[1] for o in ops}) == (2 if metric == 'revenue' else 1)   # own operand periods
    v1 = cfc.restore_v1_rows(v2)[CIK]
    q2 = next(r for r in v1 if r['metric'] == 'revenue' and r['fiscal_period']['end'] == '2025-06-30')
    assert q2['value'] == 250 and [e['accession'] for e in q2['evidence_refs']] == [ACCN['10-Q 2025-06']]
    fcf = next(r for r in v1 if r['metric'] == 'fcf' and r['frequency'] == 'FY'
               and r['fiscal_period']['end'] == '2025-12-31')
    assert [e['accession'] for e in fcf['evidence_refs']] == [ACCN['10-K 2025']]


def test_legacy_v1_input_has_unknown_roles():
    v1 = cfc.build_document(**mixed_kwargs())
    v2 = cfc.to_v2(v1)
    assert cfc.restore_v1_document(v2) == v1
    for ops in cfc.restore_operands(v2)[CIK]:
        assert all(o['role'] == 'UNKNOWN' and o['period_start'] is None and o['period_end'] is None for o in ops)
    shuffled = json.loads(json.dumps(v1))
    shuffled['issuers'][0]['trends']['rows'].reverse()      # not in grid order: not representable
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.to_v2(shuffled)
    twice = json.loads(json.dumps(v1))
    rows = twice['issuers'][1]['trends']['rows']
    rows.insert(1, dict(rows[0], value=901))                 # two rows in one metric x period cell
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.to_v2(twice)
    unsorted = json.loads(json.dumps(v1))
    unsorted['issuers'][1]['trends']['rows'][6]['evidence_refs'].reverse()   # v1 refs are the sorted unique filings
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.require_document(unsorted)


def test_v2_encoding_is_byte_identical_on_rerun():
    first = cfc.encode(cfc.build_document_v2(**mixed_kwargs()))
    assert first == cfc.encode(cfc.build_document_v2(**mixed_kwargs()))
    assert json.loads(first)['schema'] == 'company-financial-charts/2'
    legacy = cfc.encode(cfc.to_v2(cfc.build_document(**mixed_kwargs())))
    assert legacy == cfc.encode(cfc.to_v2(cfc.restore_v1_document(json.loads(legacy))))


def _last_cell(t):
    return [c for line in t['grid'] for c in line if c is not None][-1]


def _first_cell(t):
    return next(c for line in t['grid'] for c in line if c is not None and c[2])


BAD = {
    'cell operand index': lambda t: _first_cell(t)[2].__setitem__(0, len(t['operands'])),
    'negative operand index': lambda t: _first_cell(t)[2].__setitem__(0, -1),
    'bool operand index': lambda t: _first_cell(t)[2].__setitem__(0, True),
    'float operand index': lambda t: _first_cell(t)[2].__setitem__(0, 0.0),
    'string operand index': lambda t: _first_cell(t)[2].__setitem__(0, '0'),
    'repeated operand in a cell': lambda t: _first_cell(t)[2].append(_first_cell(t)[2][0]),
    'role index': lambda t: t['operands'][0].__setitem__(0, len(cfc.ROLES)),
    'span index': lambda t: t['operands'][0].__setitem__(1, len(t['spans'])),
    'known role without span': lambda t: t['operands'][0].__setitem__(1, None),
    'evidence index': lambda t: t['operands'][0].__setitem__(2, len(t['evidence'])),
    'period span index': lambda t: t['periods'][0].__setitem__(1, len(t['spans'])),
    'period frequency': lambda t: t['periods'][0].__setitem__(0, 'FH'),
    'duplicate hash': lambda t: t['hashes'].append(t['hashes'][0]),
    'duplicate evidence': lambda t: t['evidence'].append(list(t['evidence'][0])),
    'duplicate span': lambda t: t['spans'].append(list(t['spans'][0])),
    'duplicate period': lambda t: t['periods'].append(list(t['periods'][0])),
    'duplicate operand': lambda t: t['operands'].append(list(t['operands'][0])),
    'unreferenced evidence': lambda t: t['evidence'].append(['0000000042-26-000099', '2026-02-13T20:05:01Z']),
    'unreferenced span': lambda t: t['spans'].append([20190101, 20191231]),
    'span day as text': lambda t: t['spans'][0].__setitem__(1, '2025-12-31'),
    'span day not a date': lambda t: t['spans'][0].__setitem__(1, 20251232),
    'operand row not compacted': lambda t: t['operands'].insert(1, [3] + t['operands'][0][1:3]),
    'compact first operand row': lambda t: t['operands'].__setitem__(0, 0),
    'run of two': lambda t: _first_cell(t).__setitem__(2, [[0, 2]]),
    'run past the table end': lambda t: _first_cell(t).__setitem__(2, [[len(t['operands']) - 2, 3]]),
    'huge run (no expansion)': lambda t: _first_cell(t).__setitem__(2, [[0, 10 ** 12]]),
    'list longer than the table': lambda t: _first_cell(t).__setitem__(2, list(range(len(t['operands']))) * 2),
    'reference to a later cell': lambda t: _first_cell(t)[2].append([len(cfc.METRICS) - 1, 0, 0, 2]),
    'reference of one': lambda t: _first_cell(t)[2].append([0, 0, 0, 1]),
    'reference past the end': lambda t: _last_cell(t)[2].append([0, 0, 0, 99]),
    'unreferenced operand': lambda t: t['operands'].append([0, 0, 0] if [0, 0, 0] not in t['operands'] else [1, 0, 0]),
    'unreferenced period': lambda t: (t['periods'].append(['FY', 0]), [line.append(None) for line in t['grid']]),
    'unreferenced hash (2nd)': lambda t: t['hashes'].append('d' * 64),
    'evidence width': lambda t: t['evidence'][0].append(0),
    'bad sha256 value': lambda t: t['hashes'].__setitem__(0, 'x' * 64),
    'grid width': lambda t: t['grid'][0].append(None),
    'grid height': lambda t: t['grid'].pop(),
    'redundant override': lambda t: _first_cell(t).append({'scope': t['scope']}),
    'empty override': lambda t: _first_cell(t).append({}),
    'unknown override': lambda t: _first_cell(t).append({'colour': 'red'}),
    'null without reason': lambda t: _first_cell(t).__setitem__(0, None),
    'issuer prefix not left out': lambda t: t['evidence'][0].__setitem__(0, CIK + '-' + t['evidence'][0][0]),
    'original index': lambda t: t['operands'][0].append(len(t['evidence'])),
    'original equals own filing': lambda t: t['operands'][0].append(t['operands'][0][2]),
    'fact role without evidence': lambda t: t['operands'][0].__setitem__(2, None),
    'assumption role with evidence': lambda t: t['operands'][0].__setitem__(0, cfc.ROLES.index('debt.closing_zero_rule')),
    'missing key': lambda t: t.pop('spans'),
}


@pytest.mark.parametrize('name', sorted(BAD))
def test_v2_validator_rejects(name):
    doc = cfc.build_document_v2(**mixed_kwargs())
    BAD[name](doc['issuers'][0]['trends'])
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.require_document(doc)
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.encode(doc)


def test_v2_header_must_match():
    for key, value in (('roles', list(cfc.ROLES)[::-1]), ('metrics', list(cfc.METRICS)[:5]),
                       ('evidence_columns', ['accession', 'sha256', 'published_at']), ('cell_columns', None)):
        doc = cfc.build_document_v2(**mixed_kwargs())
        doc[key] = value
        with pytest.raises(ValueError, match=cfc.INVALID):
            cfc.require_document(doc)


FORMAT_EXAMPLE_TRENDS = {   # the module docstring example, as a decoder vector
    'status': 'READY', 'reason': None, 'scope': 'consolidated', 'currency': 'USD', 'hashes': ['e' * 64],
    'evidence': [['26-000001', '2026-02-13T20:05:01Z']],   # issuer prefix 0000000042 left out
    'spans': [[20250101, 20251231]], 'periods': [['FY', 0]],
    'operands': [[0, 0, 0], 9, 12],   # rows 1 and 2 share row 0's span and evidence: role index only
    'grid': [[[1000, None, [0]]], [None], [None], [[170, None, [1, 2]]], [None], [None]]}


def test_format_note_example_decodes():
    doc = cfc.to_v2(document(trends_by_issuer={}))
    doc['issuers'][0]['trends'] = FORMAT_EXAMPLE_TRENDS
    cfc.require_document(doc)
    rows = cfc.restore_v1_rows(doc)[CIK]
    ref = {'accession': '0000000042-26-000001', 'sha256': 'e' * 64, 'published_at': '2026-02-13T20:05:01Z'}
    base = {'frequency': 'FY', 'period_basis': 'FY', 'fiscal_period': {'start': '2025-01-01', 'end': '2025-12-31'},
            'scope': 'consolidated', 'unit': 'USD', 'currency': 'USD', 'reason': None, 'evidence_refs': [ref]}
    assert rows == [dict(base, metric='revenue', value=1000), dict(base, metric='fcf', value=170)]
    roles = [[o['role'] for o in ops] for ops in cfc.restore_operands(doc)[CIK]]
    assert roles == [['revenue.value'], ['operating_cash_flow.value', 'capital_expenditure.value']]


# ---------------- accession prefix compression (schema 2) ----------------
def test_accession_prefix_left_out_only_for_the_issuer_cik():
    issuer, agent = '0000000043', '0000950123'
    refs = [_ref(f'{issuer}-05-000007'),              # leading zeros in prefix and suffix
            _ref(f'{agent}-05-000007'),               # other prefix (filing agent), same suffix
            _ref('0000000430-05-000007'),             # prefix differs from the CIK only by a shifted zero
            _ref(f'{issuer}-25-000001', when='2025-03-01T00:00:00Z')]
    section = {'status': 'READY', 'reason': None,
               'rows': [_hand_row('revenue', 'FY', '2024-01-01', '2024-12-31', 900, refs)]}
    kwargs = dict(mixed_kwargs(), trends_by_issuer={issuer: section})
    v1 = cfc.build_document(**kwargs)
    v2 = cfc.build_document_v2(**kwargs)
    packed = sorted(e[0] for e in v2['issuers'][1]['trends']['evidence'])
    assert packed == sorted(['05-000007', f'{agent}-05-000007', '0000000430-05-000007', '25-000001'])
    assert cfc.restore_v1_document(v2) == v1                          # exact round trip
    got = [e['accession'] for e in cfc.restore_v1_rows(v2)[issuer][0]['evidence_refs']]
    assert got == sorted(r['accession'] for r in refs)
    assert cfc.encode(cfc.build_document_v2(**kwargs)) == cfc.encode(v2)
    # a v1 accession text already in the short form would decode with the issuer prefix: not representable
    short = json.loads(json.dumps(section))
    short['rows'][0]['evidence_refs'] = [_ref('05-000007')]
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.build_document_v2(**dict(kwargs, trends_by_issuer={issuer: short}))


# ---------------- ROIC: the invested-capital facts actually selected ----------------
def _facts_with(instants=None, extra=None, drop=()):
    """companyfacts() with balance-sheet concepts replaced ({concept: {end: (value, filing)}}) and extra rows."""
    facts = json.loads(companyfacts())
    gaap = facts['facts']['us-gaap']
    for concept in drop:
        gaap.pop(concept, None)
    for concept, values in (instants or {}).items():
        gaap[concept] = {'units': {'USD': [_row(v, None, end, filing) for end, (v, filing) in values.items()]}}
    for concept, rows in (extra or {}).items():
        gaap.setdefault(concept, {'units': {'USD': []}})['units']['USD'].extend(rows)
    return json.dumps(facts).encode()


def _roic_ops(section, end='2025-12-31'):
    row = pick(section, 'roic', 'FY', end)
    return row, [(o['role'], o['period_end'], o['accession']) for o in row['operands'] if '.' in o['role']
                 and o['role'].split('.')[1] in ('closing', 'opening', 'closing_zero_rule', 'opening_zero_rule')]


def test_roic_records_the_selected_opening_and_closing_facts():
    row, ops = _roic_ops(trends(operands=True))
    assert row['value'] == pytest.approx(0.25)
    assert ops == [('equity.closing', '2025-12-31', ACCN['10-K 2025']),
                   ('debt_total_long_term.closing', '2025-12-31', ACCN['10-K 2025']),
                   ('cash_and_equivalents.closing', '2025-12-31', ACCN['10-K 2025']),
                   ('equity.opening', '2024-12-31', ACCN['10-K 2024']),
                   ('debt_total_long_term.opening', '2024-12-31', ACCN['10-K 2024']),
                   ('cash_and_equivalents.opening', '2024-12-31', ACCN['10-K 2024'])]
    # opening balance taken from a fact 3 days off the fiscal year end: its own end is recorded
    shifted = {'StockholdersEquity': {'2023-12-31': (500, '10-K 2023'), '2024-12-28': (560, '10-K 2024'),
                                      '2025-12-31': (640, '10-K 2025')}}
    row, ops = _roic_ops(trends(_facts_with(shifted), operands=True))
    assert row['value'] == pytest.approx(0.25) and ('equity.opening', '2024-12-28', ACCN['10-K 2024']) in ops
    # noncurrent debt + DebtCurrent (no current maturities line): the substitute line is the operand
    split = {'LongTermDebtNoncurrent': {e: (150, f) for e, f in (('2024-12-31', '10-K 2024'), ('2025-12-31', '10-K 2025'))},
             'DebtCurrent': {e: (50, f) for e, f in (('2024-12-31', '10-K 2024'), ('2025-12-31', '10-K 2025'))}}
    row, ops = _roic_ops(trends(_facts_with(split, drop=('LongTermDebt',)), operands=True))
    assert row['value'] == pytest.approx(0.25)
    assert [r for r, _, _ in ops if r.endswith('.closing')] == [
        'equity.closing', 'debt_noncurrent.closing', 'debt_current_total.closing', 'cash_and_equivalents.closing']


def test_roic_zero_debt_rule_and_lease_substitute_are_recorded():
    section = trends(_facts_with(drop=('LongTermDebt',)), operands=True)
    row, ops = _roic_ops(section)
    assert row['value'] == pytest.approx(150 / 400)      # IC = equity - cash, debt 0 by rule NODEBT
    zero = [o for o in row['operands'] if o['role'].endswith('_zero_rule')]
    assert [(o['role'], o['period_end'], o['accession'], o['published_at']) for o in zero] == [
        ('debt.closing_zero_rule', '2025-12-31', None, None), ('debt.opening_zero_rule', '2024-12-31', None, None)]
    assert row['evidence_refs'] == cfc.project_evidence(row['operands'])   # the assumption has no filing
    kwargs = dict(mixed_kwargs(), trends_by_issuer={CIK: section})
    v2 = cfc.build_document_v2(**kwargs)
    assert cfc.restore_operands(v2)[CIK] == [r['operands'] for r in section['rows']]
    assert any(o[2] is None for o in cfc.expand_tables(v2['issuers'][0]['trends'])['operands'])
    lease = {'FinanceLeaseLiability': {e: (50, f) for e, f in (('2024-12-31', '10-K 2024'), ('2025-12-31', '10-K 2025'))}}
    row, ops = _roic_ops(trends(_facts_with(lease, drop=('LongTermDebt',)), operands=True))
    assert row['value'] == pytest.approx(150 / 450)
    assert ('finance_lease_total.closing', '2025-12-31', ACCN['10-K 2025']) in ops
    assert not any(r.endswith('_zero_rule') for r, _, _ in ops)


def test_roic_operand_not_pinned_by_the_nearest_fact_is_null():
    tie = {'StockholdersEquity': {'2024-12-31': (560, '10-K 2024'), '2025-12-28': (640, '10-K 2025'),
                                  '2026-01-03': (650, '10-K 2025')}}
    s = trends(_facts_with(tie), operands=True)
    row = pick(s, 'roic', 'FY', '2025-12-31')
    assert row['value'] is None and row['reason'] == 'ROIC_OPERAND_UNRESOLVED' and row['operands'] == []
    assert pick(s, 'revenue', 'FY', '2025-12-31')['value'] == 1000


# ---------------- restatements: original and superseding filings ----------------
def _subs_with(extra):
    body = json.loads(submissions())
    for accn, when in extra.items():
        body['filings']['recent']['accessionNumber'].append(accn)
        body['filings']['recent']['acceptanceDateTime'].append(when)
    return json.dumps(body).encode()


def test_restated_fact_keeps_original_and_superseding_filings():
    restated = {'Revenues': [_row(905, '2024-01-01', '2024-12-31', '10-K 2025'),      # 900 -> 905: restated
                             _row(800, '2023-01-01', '2023-12-31', '10-K 2024')]}     # same value: a re-report
    s = trends(_facts_with(extra=restated), fq_quarters=8, operands=True)
    fy24 = pick(s, 'revenue', 'FY', '2024-12-31')
    sha = hashlib.sha256(_facts_with(extra=restated)).hexdigest()
    assert fy24['value'] == 905 and [e['accession'] for e in fy24['evidence_refs']] == [ACCN['10-K 2025']]
    assert fy24['operands'][0]['accession'] == ACCN['10-K 2025']
    assert fy24['operands'][0]['original'] == {'accession': ACCN['10-K 2024'], 'sha256': sha,
                                               'published_at': '2025-02-14T20:05:01Z'}
    assert 'original' not in pick(s, 'revenue', 'FY', '2023-12-31')['operands'][0]
    assert 'original' not in pick(s, 'revenue', 'FY', '2025-12-31')['operands'][0]
    kwargs = dict(mixed_kwargs(), trends_by_issuer={CIK: s})
    v2 = cfc.build_document_v2(**kwargs)
    assert cfc.restore_operands(v2)[CIK] == [r['operands'] for r in s['rows']]
    assert cfc.restore_v1_document(v2) == cfc.build_document(**kwargs)
    # the original filing cannot be placed in time (not in submissions): original unconfirmed (null)
    s = trends(_facts_with(extra=restated), subs=submissions(skip={'10-K 2024'}), operands=True)
    assert pick(s, 'revenue', 'FY', '2024-12-31')['operands'][0]['original'] is None



def _restated_v2_with_original_only_row(published_at, hash_value=None):
    """Synthetic FY 2024 revenue restated 900 -> 905 as v2; the original evidence row is copied to a new index (with
    `published_at`, and optionally its own second hash) that only the restated operand's `original` refers to."""
    restated = {'Revenues': [_row(905, '2024-01-01', '2024-12-31', '10-K 2025')]}
    s = trends(_facts_with(extra=restated), fq_quarters=8, operands=True)
    doc = cfc.build_document_v2(**dict(mixed_kwargs(), trends_by_issuer={CIK: s}))
    t = doc['issuers'][0]['trends']
    op = next(o for o in t['operands'] if len(o) == 4 and o[3] is not None)
    row = list(t['evidence'][op[3]][:2]) + ([] if hash_value is None else [1])
    row[1] = published_at
    if hash_value is not None:   # two hashes: 3-column evidence, the new hash used only by the original-only row
        assert len(t['hashes']) == 1
        t['hashes'].append(hash_value)
        t['evidence'] = [e + [0] for e in t['evidence']]
    t['evidence'].append(row)
    op[3] = len(t['evidence']) - 1
    return doc, t['evidence'][op[2]][1]


def test_original_only_evidence_row_passes_when_well_formed():
    doc, _ = _restated_v2_with_original_only_row('2025-02-14T20:05:02Z')
    assert cfc.encode(doc)
    assert cfc.restore_operands(doc)[CIK]   # decodes
    doc, _ = _restated_v2_with_original_only_row('2025-02-14T20:05:02Z', hash_value='e' * 64)
    assert cfc.encode(doc)


@pytest.mark.parametrize('published_at', ['2099-01-01T00:00:00Z', '2026-12-15T12:00:01Z', 'x', '2025-02-14',
                                          '2025-02-14T20:05:01+00:00', None, 0])
def test_original_only_evidence_row_published_at_is_checked(published_at):
    doc, _ = _restated_v2_with_original_only_row(published_at)
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.require_document(doc)
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.encode(doc)


def test_original_must_precede_the_superseding_filing():
    doc, superseding = _restated_v2_with_original_only_row('2025-02-14T20:05:02Z')
    for when in (superseding, '2026-06-01T00:00:00Z'):   # same instant as, and after, the superseding filing
        assert when >= superseding
        doc, _ = _restated_v2_with_original_only_row(when)
        with pytest.raises(ValueError, match=cfc.INVALID):
            cfc.encode(doc)


@pytest.mark.parametrize('hash_value', ['x' * 64, 'E' * 64, 'e' * 63, 7])
def test_original_only_hash_format_is_checked(hash_value):
    doc, _ = _restated_v2_with_original_only_row('2025-02-14T20:05:02Z', hash_value=hash_value)
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc.encode(doc)


def test_amendment_without_an_earlier_row_is_marked_unconfirmed():
    amended = '0000000042-26-000009'
    row = {'start': '2025-01-01', 'end': '2025-12-31', 'val': 210, 'accn': amended, 'form': '10-K/A', 'filed': '2026-03-02'}
    facts = json.loads(_facts_with())
    usd = facts['facts']['us-gaap']['OperatingIncomeLoss']['units']['USD']
    usd[:] = [r for r in usd if r['end'] != '2025-12-31' or r.get('start') != '2025-01-01'] + [row]
    s = trends(json.dumps(facts).encode(), _subs_with({amended: '2026-03-02T20:05:01.000Z'}), operands=True)
    margin = pick(s, 'operating_margin', 'FY', '2025-12-31')
    assert margin['value'] == pytest.approx(0.21)
    ebit = [o for o in margin['operands'] if o['role'] == 'ebit.value'][0]
    assert ebit['accession'] == amended and ebit['original'] is None
    v2 = cfc.build_document_v2(**dict(mixed_kwargs(), trends_by_issuer={CIK: s}))
    assert any(len(o) == 4 and o[3] is None for o in cfc.expand_tables(v2['issuers'][0]['trends'])['operands'])
    assert cfc.restore_operands(v2)[CIK] == [r['operands'] for r in s['rows']]


def test_restatement_after_as_of_is_excluded_from_that_time_replay():
    late = '0000000042-26-000010'
    extra = {'Revenues': [{'start': '2025-01-01', 'end': '2025-12-31', 'val': 1010, 'accn': late, 'form': '10-K/A',
                           'filed': '2026-12-15'}]}
    facts, subs = _facts_with(extra=extra), _subs_with({late: '2026-12-15T21:30:00.000Z'})
    then = trends(facts, subs, operands=True)          # as_of 12:00, accepted 21:30: not known yet
    fy = pick(then, 'revenue', 'FY', '2025-12-31')
    assert fy['value'] == 1000 and fy['reason'] is None and 'original' not in fy['operands'][0]
    assert [e['accession'] for e in fy['evidence_refs']] == [ACCN['10-K 2025']]
    later = cfc.build_trends(cik=CIK, companyfacts_body=facts, submissions_bodies=[subs], operands=True,
                             as_of=datetime(2026, 12, 16, 12, 0, tzinfo=timezone.utc))
    fy = pick(later, 'revenue', 'FY', '2025-12-31')
    assert fy['value'] == 1010 and fy['operands'][0]['accession'] == late
    assert fy['operands'][0]['original']['accession'] == ACCN['10-K 2025']


# ---------------- size: synthetic 504-issuer universe (no real data) ----------------
def _h(*parts):
    return int.from_bytes(hashlib.sha256(':'.join(map(str, parts)).encode()).digest()[:6], 'big')


def synthetic_issuer(n, worst=False):
    """Deterministic companyfacts/submissions bytes of a fictional issuer: FY 2021-2025, 10-Q YTD through 2026 Q3,
    2-decimal EPS, one accession per filing. friendly: 8-12 digit flows, every fact filed once. worst: 12-13 digit
    flows (some negative), every filing re-reports the prior year's comparatives (so values of one row come from
    several filings), Q1 re-reported in the next 10-Q for some issuers (two roles of one filing), ~8% of facts
    missing, varied acceptance seconds."""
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

    def keep(*key):
        return not worst or _h(n, 'drop', *key) % 100 >= 8
    scale = (10 ** (11 + _h(n, 's') % 2) if worst else 10 ** (7 + _h(n, 's') % 5)) + _h(n, 'm') % 9999991
    shares = {'Revenues': 1.0, 'OperatingIncomeLoss': -0.05 if worst and n % 5 == 0 else 0.18,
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
                if keep(concept, y, q):
                    rows.append(fact(total, f'{y}-01-01', f'{y}{end}', f'10-Q {y}-{q}'))
                    if worst and y > 2021:   # the prior-year comparative in this 10-Q (latest filing wins)
                        prior = [r for r in rows if r['end'] == f'{y - 1}{end}' and r['start'] == f'{y - 1}-01-01']
                        if prior:
                            rows.append(fact(prior[0]['val'], f'{y - 1}-01-01', f'{y - 1}{end}', f'10-Q {y}-{q}'))
                if worst and q == '06' and n % 3 == 0 and concept == 'Revenues':   # Q1 again in the next 10-Q
                    q1 = [r for r in rows if r['end'] == f'{y}-03-31' and r['start'] == f'{y}-01-01']
                    if q1:
                        rows.append(fact(q1[0]['val'], f'{y}-01-01', f'{y}-03-31', f'10-Q {y}-06'))
            if y < 2026 and keep(concept, y):
                rows.append(fact(int(total * 1.33) + _h(n, concept, y) % 997, f'{y}-01-01', f'{y}-12-31', f'10-K {y}'))
                if worst and y > 2021:
                    prior = [r for r in rows if r['end'] == f'{y - 1}-12-31' and r['start'] == f'{y - 1}-01-01']
                    if prior:
                        rows.append(fact(prior[0]['val'] + _h(n, concept, y, 'r') % 3, f'{y - 1}-01-01',
                                         f'{y - 1}-12-31', f'10-K {y}'))
        gaap[concept] = {'units': {'USD': rows}}
    eps = []
    for y in range(2021, 2027):
        for q, start, end in (('03', '01-01', '03-31'), ('06', '04-01', '06-30'), ('09', '07-01', '09-30')):
            if keep('eps', y, q):
                eps.append(fact(round(_h(n, 'eps', y, q) % 400 / 100 + 0.01, 2), f'{y}-{start}', f'{y}-{end}',
                                f'10-Q {y}-{q}'))
        if y < 2026 and keep('eps', y):
            eps.append(fact(round(_h(n, 'eps', y) % 1600 / 100 + 0.01, 2), f'{y}-01-01', f'{y}-12-31', f'10-K {y}'))
    gaap['EarningsPerShareDiluted'] = {'units': {'USD/shares': eps}}
    for concept, share in (('StockholdersEquity', 0.5), ('LongTermDebt', 0.2), ('CashAndCashEquivalentsAtCarryingValue', 0.1)):
        rows = []
        for y in range(2021, 2026):
            rows.append(fact(int(scale * share * (1 + 0.05 * (y - 2020))) + _h(n, concept, y) % 1000, None,
                             f'{y}-12-31', f'10-K {y}'))
            if worst and y > 2021:
                rows.append(fact(rows[-2]['val'], None, f'{y - 1}-12-31', f'10-K {y}'))
        for y in range(2021, 2027):   # every 10-Q has a balance sheet at its quarter end (TTM ROIC ends)
            for i, (q, end) in enumerate((('03', '-03-31'), ('06', '-06-30'), ('09', '-09-30'))):
                if keep(concept, 'bs', y, q):
                    rows.append(fact(int(scale * share * (1 + 0.05 * (y - 2020) + 0.0125 * (i + 1)))
                                     + _h(n, concept, y, q) % 1000, None, f'{y}{end}', f'10-Q {y}-{q}'))
        gaap[concept] = {'units': {'USD': rows}}
    facts = json.dumps({'cik': n, 'entityName': 'Synthetic', 'facts': {'us-gaap': gaap}}).encode()
    seconds = (lambda k: f'{_h(n, k) % 60:02d}') if worst else (lambda k: '01')
    subs = json.dumps({'cik': cik, 'sic': '3571', 'filings': {'recent': {
        'accessionNumber': [accn[k] for k, _ in filings],
        'acceptanceDateTime': [f'{filed[k]}T20:05:{seconds(k)}.000Z' for k, _ in filings]}}}).encode()
    return cik, facts, subs


def _second_snapshot(section, n):
    """worst: about half of the (filing, line item) pairs were read from a second companyfacts snapshot (other sha256),
    so an issuer has 2 hashes and one accession can appear under both."""
    other = hashlib.sha256(f'snapshot-2:{n}'.encode()).hexdigest()
    for row in section['rows']:
        for op in row['operands']:
            if op['accession'] is not None and _h(n, op['accession'], op['role'].split('.')[0]) % 2:
                op['sha256'] = other
                if op.get('original'):
                    op['original']['sha256'] = other
        row['evidence_refs'] = cfc.project_evidence(row['operands'])
    return section


def synthetic_universe_kwargs(count=504, worst=False):
    ids, sections = [], {}
    for n in range(1, count + 1):
        cik, facts, subs = synthetic_issuer(n, worst)
        ids.append(cik)
        section = cfc.build_trends(cik=cik, companyfacts_body=facts, submissions_bodies=[subs], as_of=AS_OF,
                                   operands=True)
        sections[cik] = _second_snapshot(section, n) if worst else section
    return dict(as_of=AS_OF, population_version='synthetic-1', roster_day='2026-12-15', roster_sha256='c' * 64,
                issuer_ids=ids, trends_by_issuer=sections)


def serialized_size(doc):
    return len(json.dumps(doc, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8'))


@pytest.mark.parametrize('worst', [False, True], ids=['friendly', 'mixed-worst'])
def test_synthetic_full_universe_size_and_round_trip(worst):
    kwargs = synthetic_universe_kwargs(worst=worst)
    v1 = cfc.build_document(**kwargs)
    assert all(len(i['trends']['rows']) == len(cfc.METRICS) * 8 for i in v1['issuers'])   # 4 FY + 4 FQ each
    v2 = cfc.build_document_v2(**kwargs)
    assert cfc.restore_v1_document(v2) == v1
    rows = [r for i in v1['issuers'] for r in i['trends']['rows']]
    if worst:   # the worst-ish file really has the mix it claims
        assert sum(r['value'] is None for r in rows) > len(rows) * 0.2
        assert sum(len(r['evidence_refs']) >= 3 for r in rows) > 1000
        assert all(len(i['trends']['hashes']) == 2 for i in v2['issuers'])
        assert any(len({e[0] for e in i['trends']['evidence']}) < len(i['trends']['evidence']) for i in v2['issuers'])
        assert sum(len(o) == 4 for i in v2['issuers'] for o in cfc.expand_tables(i['trends'])['operands']) > 5000
    v1_bytes, v2_bytes = serialized_size(v1), serialized_size(v2)
    legacy_bytes = serialized_size(cfc.to_v2(v1))
    print(f'synthetic 504 issuers ({"mixed-worst" if worst else "friendly"}): v1 {v1_bytes} B, '
          f'v2 {v2_bytes} B (legacy UNKNOWN roles {legacy_bytes} B), cap {cfc.MAX_BYTES} B')
    assert v2_bytes <= cfc.MAX_BYTES   # quarterly balance sheets on file: every TTM ROIC cell carries operands
    assert len(cfc.encode(v2)) == v2_bytes
    assert cfc.restore_operands(v2) == {cik: [r['operands'] for r in s['rows']]
                                        for cik, s in kwargs['trends_by_issuer'].items()}
    entries = [e for i in v2['issuers'] for line in i['trends']['grid'] for c in line if c for e in c[2]]
    assert any(type(e) is list and len(e) == 4 for e in entries) and any(type(e) is list and len(e) == 2 for e in entries)
    assert any(type(o) is int for i in v2['issuers'] for o in i['trends']['operands'])
    ttm = [r for i in v1['issuers'] for r in i['trends']['rows'] if r['metric'] == 'roic' and r['frequency'] == 'FQ']
    assert sum(r['value'] is not None for r in ttm) > len(ttm) * (0.2 if worst else 0.9)   # worst: 8% facts missing


def test_roic_ttm_needs_positive_capital_at_both_ends():
    import json as _json
    doc = _json.loads(companyfacts())
    doc['facts']['us-gaap']['StockholdersEquity']['units']['USD'][1]['val'] = -100   # 2024: IC -60 at the opening
    s = trends(facts=_json.dumps(doc).encode())
    assert pick(s, 'roic', 'FQ', '2025-12-31')['reason'] == 'INVESTED_CAPITAL_UNAVAILABLE'
    assert pick(s, 'roic', 'FY', '2025-12-31')['reason'] == 'INVESTED_CAPITAL_UNAVAILABLE'


def _split_facts(restated_fy2024_eps=True):
    """2:1 split in 2025: the 10-K 2025 restates FY2024 diluted shares 100 -> 200 and a split-ratio fact of 2 is filed
    with the 10-Q 2025-09. FY2023 EPS exists only on the pre-split basis."""
    import json as _json
    doc = _json.loads(companyfacts())
    gaap = doc['facts']['us-gaap']
    gaap['WeightedAverageNumberOfDilutedSharesOutstanding'] = {'units': {'shares': [
        _row(100, '2023-01-01', '2023-12-31', '10-K 2023'), _row(100, '2023-01-01', '2023-12-31', '10-K 2024'),
        _row(100, '2024-01-01', '2024-12-31', '10-K 2024'), _row(200, '2024-01-01', '2024-12-31', '10-K 2025'),
        _row(200, '2025-01-01', '2025-12-31', '10-K 2025')]}}
    gaap['StockholdersEquityNoteStockSplitConversionRatio1'] = {'units': {'pure': [
        _row(2, '2025-07-01', '2025-09-30', '10-Q 2025-09')]}}
    if restated_fy2024_eps:
        gaap['EarningsPerShareDiluted']['units']['USD/shares'].append(_row(0.675, '2024-01-01', '2024-12-31', '10-K 2025'))
    return _json.dumps(doc).encode()


def test_eps_split_adjusted_once():
    s = trends(facts=_split_facts())
    fy23 = pick(s, 'diluted_eps', 'FY', '2023-12-31')
    assert fy23['value'] == pytest.approx(0.6) and fy23['share_basis'] == cfc.SHARE_BASIS   # 1.2 / 2
    assert ACCN['10-K 2025'] in {e['accession'] for e in fy23['evidence_refs']}   # the basis filing
    fy24 = pick(s, 'diluted_eps', 'FY', '2024-12-31')
    assert fy24['value'] == pytest.approx(0.675)   # the filer already restated it: not divided again
    assert pick(s, 'diluted_eps', 'FY', '2025-12-31')['value'] == pytest.approx(1.5)
    rich = trends(facts=_split_facts(), operands=True)
    roles = [o['role'] for o in pick(rich, 'diluted_eps', 'FY', '2023-12-31')['operands']]
    assert roles == ['eps_diluted.value', 'diluted_shares.basis']


def test_eps_split_basis_unresolved_without_link():
    import json as _json
    doc = _json.loads(_split_facts())
    shares = doc['facts']['us-gaap']['WeightedAverageNumberOfDilutedSharesOutstanding']['units']['shares']
    shares[:] = [r for r in shares if r['accn'] != ACCN['10-K 2024']]   # no filing links 10-K 2023 to 10-K 2025
    s = trends(facts=_json.dumps(doc).encode())
    row = pick(s, 'diluted_eps', 'FY', '2023-12-31')
    assert row['value'] is None and row['reason'] == 'EPS_SPLIT_BASIS_UNRESOLVED'


def test_capex_outflow_sign_normalized():
    flows = {k: dict(v) for k, v in FLOWS.items()}
    flows['PaymentsToAcquirePropertyPlantAndEquipment']['2025'] = -40   # outflow tagged negative
    s = trends(facts=companyfacts(flows=flows))
    assert pick(s, 'fcf', 'FY', '2025-12-31')['value'] == 170
    flows['PaymentsToAcquirePropertyPlantAndEquipment']['2026-06'] = -50   # H1 negative, Q1 positive: sign unknown
    q2 = pick(trends(facts=companyfacts(flows=flows)), 'fcf', 'FQ', '2026-06-30')
    assert q2['value'] is None and q2['reason'] == 'FCF_CAPEX_UNRESOLVED'
    flows['PaymentsToAcquirePropertyPlantAndEquipment']['2026-03'] = -40   # both negative: magnitudes 50 - 40
    assert pick(trends(facts=companyfacts(flows=flows)), 'fcf', 'FQ', '2026-06-30')['value'] == 55 - 10


def test_roic_tax_missing_is_unresolved_not_21_percent():
    s = trends(facts=companyfacts(drop={('IncomeTaxExpenseBenefit', '2025')}))
    fy = pick(s, 'roic', 'FY', '2025-12-31')
    assert fy['value'] is None and fy['reason'] == 'ROIC_OPERAND_UNRESOLVED'
    q4 = pick(s, 'roic', 'FQ', '2025-12-31')   # Q4 = FY - 9M needs the FY tax
    assert q4['value'] is None and q4['reason'] == 'ROIC_OPERAND_UNRESOLVED'
    nopre = companyfacts(drop={('IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
                                '2025')})
    assert pick(trends(facts=nopre), 'roic', 'FY', '2025-12-31')['reason'] == 'ROIC_OPERAND_UNRESOLVED'
    flows = {k: dict(v) for k, v in FLOWS.items()}
    pre = 'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest'
    flows[pre]['2025'] = -10   # confirmed loss before tax: 21%, tax not needed
    loss = trends(facts=companyfacts(flows=flows, drop={('IncomeTaxExpenseBenefit', '2025')}), operands=True)
    fy = pick(loss, 'roic', 'FY', '2025-12-31')
    assert fy['value'] == pytest.approx(200 * 0.79 / 600, rel=1e-5)
    assert any(o['role'] == 'pretax_income.value' for o in fy['operands'])


def test_cell_indices_bounds_checked_before_expansion():
    """Codex 7757472262: a 3-operand table, run [1, 3] ends past the table -> INVALID before any expansion; the exact
    fit [0, 3] and a reference that stays inside the table decode; one more index than the table -> INVALID."""
    assert cfc._cell_indices([[0, 3]], {}, 3) == [0, 1, 2]
    for bad in ([[1, 3]], [[0, 4]], [[0, 3], 0], [0, 1, 2, 0]):
        with pytest.raises(ValueError, match=cfc.INVALID):
            cfc._cell_indices(bad, {}, 3)
    assert cfc._cell_indices([[0, 0, 0, 2], 2], {(0, 0): [0, 1, 2]}, 3) == [0, 1, 2]
    with pytest.raises(ValueError, match=cfc.INVALID):
        cfc._cell_indices([[0, 0, 0, 3], 0], {(0, 0): [0, 1, 2]}, 3)


def test_missing_q1_never_publishes_a_ytd_total_as_a_quarter():
    drop = {(c, '2026-03') for c in FLOWS}
    s = trends(facts=companyfacts(drop=drop), fq_quarters=8)
    fq = {r['fiscal_period']['end'] for r in s['rows'] if r['metric'] == 'revenue' and r['frequency'] == 'FQ'}
    assert '2026-06-30' not in fq and '2026-03-31' not in fq   # no Jan-Jun total as a quarter
    q3 = pick(s, 'revenue', 'FQ', '2026-09-30')
    assert q3['fiscal_period']['start'] == '2026-07-01' and q3['value'] == 760 - 480   # 9M - H1 still valid


def test_split_ratio_accepted_after_as_of_is_not_used():
    import json as _json
    doc = _json.loads(_split_facts())
    late_accn = '0000000042-26-000099'
    ratio = doc['facts']['us-gaap']['StockholdersEquityNoteStockSplitConversionRatio1']['units']['pure']
    ratio[:] = [dict(ratio[0], accn=late_accn, filed='2026-12-15')]   # filed on the cutoff day
    subs = _json.loads(submissions())
    subs['filings']['recent']['accessionNumber'].append(late_accn)
    subs['filings']['recent']['acceptanceDateTime'].append('2026-12-15T21:30:00.000Z')   # after the noon as_of
    row = pick(trends(facts=_json.dumps(doc).encode(), subs=_json.dumps(subs).encode()), 'diluted_eps', 'FY', '2023-12-31')
    assert row['value'] is None and row['reason'] == 'EPS_SPLIT_BASIS_UNRESOLVED'
    subs['filings']['recent']['acceptanceDateTime'][-1] = '2026-12-15T09:00:00.000Z'   # public before as_of: used
    row = pick(trends(facts=_json.dumps(doc).encode(), subs=_json.dumps(subs).encode()), 'diluted_eps', 'FY', '2023-12-31')
    assert row['value'] == pytest.approx(0.6)


@pytest.mark.parametrize('missing, q3, q4', [(('2025-03',), 270, 280), (('2025-06',), None, 280),
                                             (('2025-03', '2025-09'), None, None), (('2025-09',), None, None)])
def test_q4_from_fy_minus_nine_months_only(missing, q3, q4):
    s = trends(facts=companyfacts(drop={(c, m) for c in FLOWS for m in missing}), fq_quarters=8)
    fq = {r['fiscal_period']['end']: r for r in s['rows'] if r['metric'] == 'revenue' and r['frequency'] == 'FQ'}
    assert (fq['2025-09-30']['value'] if '2025-09-30' in fq else None) == q3
    if q4 is None:
        assert '2025-12-31' not in fq   # FY - H1 is never a Q4
    else:
        assert fq['2025-12-31']['value'] == q4 and fq['2025-12-31']['fiscal_period']['start'] == '2025-10-01'


def test_unpublished_share_filing_cannot_bridge_a_split():
    import json as _json
    doc = _json.loads(_split_facts())
    shares = doc['facts']['us-gaap']['WeightedAverageNumberOfDilutedSharesOutstanding']['units']['shares']
    for r in shares:
        if r['accn'] == ACCN['10-K 2024']:
            r.update(accn='0000000042-26-000098', filed='2026-12-15')   # not in submissions, filed on the cutoff day
    row = pick(trends(facts=_json.dumps(doc).encode()), 'diluted_eps', 'FY', '2023-12-31')
    assert row['value'] is None and row['reason'] == 'EPS_SPLIT_BASIS_UNRESOLVED'
    for r in shares:
        if r['accn'] == '0000000042-26-000098':
            r['filed'] = '2026-12-14'   # unknown time but filed before the as_of day: public
    assert pick(trends(facts=_json.dumps(doc).encode()), 'diluted_eps', 'FY', '2023-12-31')['value'] == pytest.approx(0.6)
