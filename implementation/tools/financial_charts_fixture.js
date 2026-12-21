'use strict';
// Synthetic, shape-valid company-financial-charts/1 file for the scope browser test (Codex part companyFinancialCharts).
// `ciks` are the publication's own issuer numbers; the first carries every section, the second has trends only with the
// guidance not collected, the rest are plain members so the market cohort has its counted peers.
const FILE = 'company-financial-charts.json';
const AS_OF = '2026-12-06T00:00:00Z', ROSTER_DAY = '2026-12-05', TYPE_VERSION = 'company-display-type/2026-12-05.3';
function fy(metric, year, value, unit, reason = null) {
  return { metric, frequency: 'FY', fiscal_period: { start: (year - 1) + '-10-01', end: year + '-09-30' }, scope: 'consolidated', unit, currency: 'USD',
    value, reason, period_basis: 'FY', evidence_refs: value === null ? [] : [{ accession: 'synthetic-' + metric + '-' + year, sha256: 'c'.repeat(64), published_at: year + '-11-15T21:00:00Z' }] };
}
function trends() {
  const rows = [];
  [[2022, 1000, 1.5, 20, 15, 12], [2023, 1200, 1.8, 22, 16, 13], [2024, 1500, null, 25, 18, 14], [2025, 1650, 2.4, 26, 19, 0]].forEach(([y, rev, eps, om, fm, roic]) => {
    rows.push(fy('revenue', y, rev, 'million'), fy('diluted_eps', y, eps, 'per_share', eps === null ? 'RESTATED_PERIOD' : null),
      fy('operating_margin', y, om, 'percent'), fy('fcf_margin', y, fm, 'percent'), fy('roic', y, roic, 'percent'));
  });
  return { status: 'READY', reason: null, rows };
}
function guidance(id) {
  const base = { issuer_id: id, revision_of: null, fiscal_period: { start: '2025-10-01', end: '2026-09-30' }, scope: 'consolidated', basis: 'GAAP', unit: 'million', currency: 'USD', as_of: AS_OF };
  return { status: 'READY', reason: null, rows: [
    { ...base, guidance_id: 'g-rev-1', metric: 'revenue', issued_at: '2025-11-15T21:00:00Z', point: null, low: 1700, high: 1800, actual: 1850, actual_published_at: '2026-11-14T21:00:00Z',
      evidence_refs: { guidance: 'synthetic-g1', actual: 'synthetic-a1' }, match_status: 'ABOVE', reason: null },
    { ...base, guidance_id: 'g-rev-2', metric: 'revenue', fiscal_period: { start: '2026-10-01', end: '2027-09-30' }, issued_at: '2026-11-14T21:00:00Z', point: 2000, low: null, high: null,
      actual: null, actual_published_at: null, evidence_refs: { guidance: 'synthetic-g2', actual: null }, match_status: 'PENDING_ACTUAL', reason: 'NOT_PUBLIC_AS_OF' },
    { ...base, guidance_id: 'g-eps-1', metric: 'diluted_eps', unit: 'per_share', issued_at: '2025-11-15T21:00:00Z', point: 2.5, low: null, high: null,
      actual: null, actual_published_at: null, evidence_refs: { guidance: 'synthetic-g3', actual: null }, match_status: 'NOT_COMPARABLE', reason: 'BASIS_MISMATCH' }] };
}
function growth(id, n) {
  const cell = (key, k, median) => ({ key, n: k, eligible: k, mean: k < 5 ? null : median + 1, median: k < 5 ? null : median, reason: k < 5 ? 'PEER_COUNT_LT_5' : null });
  const line = (key, name, values, k) => ({ key, name, points: values.map((value, i) => ({ n: Array.isArray(k) ? k[i] : k, value, period_end: value === null ? null : (2022 + i) + '-09-30',
    reason: value === null ? 'PEER_COUNT_LT_5' : null, known_at: value === null ? null : (2022 + i) + '-11-15T21:00:00Z' })) });
  return { status: 'READY', reason: null, rows: ['revenue', 'diluted_eps', 'operating_income', 'fcf'].map((metric) => ({
    metric, value: 18.2, reason: null, source: 'SEC_FY_CAGR_3Y', valuation_date: ROSTER_DAY, type_version: TYPE_VERSION,
    comparisons: { subindustry: cell('fixture-industry', 3, 0), sector: cell('fixture-sector', 5, 6.5), market: cell('operating', n, 4.1), same_type: cell('growth', 5, 12) },
    annual: { years: [2022, 2023, 2024, 2025], lines: { company: line(id, '합성 기업', [100, 120, 150, 165], 1), subindustry: line('fixture-industry', '합성 하위 산업', [null, null, null, null], 3),
      sector: line('fixture-sector', '합성 섹터', [100, 104, null, 120], [5, 5, 4, 5]), market: line('operating', '운영 시장', [100, 103, 107, 113], n) } } })) };
}
function payload(ciks) {
  const ids = [...new Set(ciks)];
  for (let i = 1; ids.length < 9; i++) ids.push(String(9000000000 + i));
  const issuers = ids.map((id, i) => ({ issuer_id: id, trends: i < 2 ? trends() : { status: 'NOT_COLLECTED', reason: 'SEC_PENDING', rows: [] },
    guidance: i === 0 ? guidance(id) : { status: 'NOT_COLLECTED', reason: 'AI_EXTRACTION_PENDING', rows: [] } }));
  issuers[0].growth = growth(ids[0], ids.length - 1);
  return { schema: 'company-financial-charts/1', population_id: 'operating', population_version: 'fixture', roster_day: ROSTER_DAY, roster_sha256: 'a'.repeat(64), as_of: AS_OF, issuers };
}
// A schema-2 file (#802 reader; producer #793), built by the producer's own encoder in tests/test_company_financial_charts.py
// (_restated_v2_with_original_only_row): FY2024 revenue, operating margin and FCF margin come from a restated fact.
// payloadV2(cik) moves its first issuer to the publication's CIK and its other two to numbers outside the publication.
const V2 = {"schema":"company-financial-charts/2","as_of":"2026-12-15T12:00:00Z","population_id":"operating","population_version":"synthetic-1","roster_day":"2026-12-15","roster_sha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","metrics":["revenue","diluted_eps","operating_margin","fcf","fcf_margin","roic"],"cell_columns":["value","reason","operands"],"operand_columns":["role","span","evidence","original"],"evidence_columns":["accession","published_at","hash"],"roles":["revenue.value","revenue.minuend","revenue.subtrahend","eps_diluted.value","eps_diluted.minuend","eps_diluted.subtrahend","ebit.value","ebit.minuend","ebit.subtrahend","operating_cash_flow.value","operating_cash_flow.minuend","operating_cash_flow.subtrahend","capital_expenditure.value","capital_expenditure.minuend","capital_expenditure.subtrahend","pretax_income.value","pretax_income.minuend","pretax_income.subtrahend","income_tax.value","income_tax.minuend","income_tax.subtrahend","equity.closing","equity.opening","cash_and_equivalents.closing","cash_and_equivalents.opening","debt_total_long_term.closing","debt_total_long_term.opening","debt_noncurrent.closing","debt_noncurrent.opening","debt_current_maturities.closing","debt_current_maturities.opening","debt_short_term.closing","debt_short_term.opening","debt_current_total.closing","debt_current_total.opening","finance_lease_total.closing","finance_lease_total.opening","finance_lease_noncurrent.closing","finance_lease_noncurrent.opening","finance_lease_current.closing","finance_lease_current.opening","debt.closing_zero_rule","debt.opening_zero_rule","diluted_shares.basis","UNKNOWN"],"issuers":[{"issuer_id":"0000000042","trends":{"status":"READY","reason":null,"scope":"consolidated","currency":"USD","hashes":["14dea71dced0a4d7e56752b7e634bf6c8c802d214ee519fca7b21253465d08f6"],"evidence":[["24-000001","2024-02-15T20:05:01Z"],["26-000001","2026-02-13T20:05:01Z"],["25-000001","2025-02-14T20:05:01Z"],["25-000002","2025-05-01T20:05:01Z"],["25-000003","2025-08-01T20:05:01Z"],["25-000004","2025-11-03T20:05:01Z"],["26-000002","2026-05-01T20:05:01Z"],["26-000003","2026-08-03T20:05:01Z"],["26-000004","2026-11-02T20:05:01Z"],["25-000001","2025-02-14T20:05:02Z"]],"spans":[[20230101,20231231],[20240101,20241231],[20250101,20251231],[20250101,20250331],[20250401,20250630],[20250701,20250930],[20251001,20251231],[20260101,20260331],[20260401,20260630],[20260701,20260930],[20250101,20250630],[20250101,20250930],[20260101,20260630],[20260101,20260930],[null,20241231],[null,20231231],[null,20251231]],"periods":[["FY",0],["FY",1],["FY",2],["FQ",3],["FQ",4],["FQ",5],["FQ",6],["FQ",7],["FQ",8],["FQ",9]],"operands":[[0,0,0],[0,1,1,9],[0,2,1],[0,3,3],[1,10,4],[2,3,3],[1,11,5],[2,10,4],[1,2,1],[2,11,5],[0,7,6],[1,12,7],[2,7,6],[1,13,8],[2,12,7],[3,0,0],[3,1,2],[3,2,1],[3,3,3],[3,4,4],[3,5,5],[3,7,6],[3,8,7],[3,9,8],[6,0,0],[6,1,2],[6,2,1],[6,3,3],[7,10,4],[8,3,3],[7,11,5],[8,10,4],[7,2,1],[8,11,5],[6,7,6],[7,12,7],[8,7,6],[7,13,8],[8,12,7],[9,0,0],12,[9,1,2],12,[9,2,1],12,[9,3,3],12,[10,10,4],[11,3,3],[13,10,4],[14,3,3],[10,11,5],[11,10,4],[13,11,5],[14,10,4],[10,2,1],[11,11,5],[13,2,1],[14,11,5],[9,7,6],12,[10,12,7],[11,7,6],[13,12,7],[14,7,6],[10,13,8],[11,12,7],[13,13,8],[14,12,7],[15,1,2],18,[21,14,2],25,23,[22,15,0],26,24,[15,2,1],18,[21,16,1],25,23,[22,14,2],26,24,[15,3,3],18,[16,10,4],[17,3,3],[19,10,4],[20,3,3],[16,11,5],[17,10,4],[19,11,5],[20,10,4],[16,2,1],[17,11,5],[19,2,1],[20,11,5]],"grid":[[[800,null,[0]],[905,null,[1]],[1000,null,[2]],[200,null,[3]],[250,null,[4,5]],[270,null,[6,7]],[280,null,[8,9]],[230,null,[10]],[250,null,[11,12]],[280,null,[13,14]]],[[1.2,null,[15]],[1.35,null,[16]],[1.5,null,[17]],[0.3,null,[18]],[0.37,null,[19]],[0.41,null,[20]],[null,"QUARTER_EPS_NOT_REPORTED",[]],[0.34,null,[21]],[0.38,null,[22]],[0.42,null,[23]]],[[0.2,null,[24,0]],[0.198895,null,[25,1]],[0.2,null,[26,2]],[0.2,null,[27,3]],[0.2,null,[28,29,4,5]],[0.2,null,[30,31,6,7]],[0.2,null,[32,33,8,9]],[0.2,null,[34,10]],[0.2,null,[35,36,11,12]],[0.2,null,[37,38,13,14]]],[[150,null,[39,40]],[155,null,[41,42]],[170,null,[43,44]],[40,null,[45,46]],[40,null,[[47,4]]],[40,null,[[51,4]]],[50,null,[[55,4]]],[0,null,[59,60]],[45,null,[[61,4]]],[45,null,[[65,4]]]],[[0.1875,null,[39,40,0]],[0.171271,null,[41,42,1]],[0.17,null,[43,44,2]],[0.2,null,[45,46,3]],[0.16,null,[[3,4,0,4],4,5]],[0.148148,null,[[3,5,0,4],6,7]],[0.178571,null,[[3,6,0,4],8,9]],[0.0,null,[59,60,10]],[0.18,null,[[3,8,0,4],11,12]],[0.160714,null,[[3,9,0,4],13,14]]],[[null,"INVESTED_CAPITAL_UNAVAILABLE",[]],[0.225,null,[25,[69,8]]],[0.25,null,[26,[77,8]]],[null,"ROIC_TTM_INCOMPLETE",[]],[null,"ROIC_TTM_INCOMPLETE",[]],[null,"ROIC_TTM_INCOMPLETE",[]],[0.25,null,[27,85,86,28,29,[87,4],30,31,[91,4],32,33,[95,4],[5,2,3,6]]],[null,"INVESTED_CAPITAL_UNAVAILABLE",[]],[null,"INVESTED_CAPITAL_UNAVAILABLE",[]],[null,"INVESTED_CAPITAL_UNAVAILABLE",[]]]]},"guidance":{"status":"NOT_COLLECTED","reason":"AI_EXTRACTION_PENDING","rows":[]},"growth":{"status":"NOT_COLLECTED","reason":"GROWTH_COMPARISON_PENDING","rows":[]}},{"issuer_id":"0000000043","trends":{"status":"NOT_COLLECTED","reason":"SEC_FACTS_NOT_COLLECTED","scope":null,"currency":null,"hashes":[],"evidence":[],"spans":[],"periods":[],"operands":[],"grid":[]},"guidance":{"status":"NOT_COLLECTED","reason":"AI_EXTRACTION_PENDING","rows":[]},"growth":{"status":"NOT_COLLECTED","reason":"GROWTH_COMPARISON_PENDING","rows":[]}},{"issuer_id":"0000000044","trends":{"status":"NOT_COLLECTED","reason":"SEC_FACTS_NOT_COLLECTED","scope":null,"currency":null,"hashes":[],"evidence":[],"spans":[],"periods":[],"operands":[],"grid":[]},"guidance":{"status":"NOT_COLLECTED","reason":"AI_EXTRACTION_PENDING","rows":[]},"growth":{"status":"NOT_COLLECTED","reason":"GROWTH_COMPARISON_PENDING","rows":[]}}]};
function payloadV2(cik) {
  const doc = JSON.parse(JSON.stringify(V2));
  doc.issuers.forEach((x, i) => { x.issuer_id = i === 0 ? cik : String(9100000000 + i); });
  return doc;
}
// The schema-1 file with one fiscal year's revenue row taken out: that year must stay an empty column, not a bridge or 0.
function payloadGap(ciks, year) {
  const doc = payload(ciks);
  doc.issuers[0].trends.rows = doc.issuers[0].trends.rows.filter((r) => !(r.metric === 'revenue' && r.fiscal_period.end.startsWith(String(year))));
  return doc;
}
// The private charts route's answer (#797): the same schema-2 document for one issuer only.
// With the #808 population block (#809): the issuer count before the cut and the four roster header fields.
function payloadV2One(cik) {
  const doc = payloadV2(cik), n = doc.issuers.length;
  doc.issuers = doc.issuers.slice(0, 1);
  doc.population = { population_id: doc.population_id, population_version: doc.population_version, roster_day: doc.roster_day, roster_sha256: doc.roster_sha256, member_count: n };
  return doc;
}
// 52/53-week years (Codex #805): three revenue years, the last two ending in the same calendar year; all three must be drawn.
function payload52(ciks) {
  const doc = payload(ciks), rev = (start, end, value) => ({ ...fy('revenue', 2024, value, 'million'), fiscal_period: { start, end } });
  doc.issuers[0].trends.rows = doc.issuers[0].trends.rows.filter((r) => r.metric !== 'revenue')
    .concat([rev('2021-01-04', '2022-01-02', 1000), rev('2022-01-03', '2023-01-01', 1100), rev('2023-01-02', '2023-12-31', 1300)]);
  return doc;
}
module.exports = { FILE, payload, payloadV2, payloadV2One, payloadGap, payload52 };
