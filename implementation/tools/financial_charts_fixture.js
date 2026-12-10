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
module.exports = { FILE, payload };
