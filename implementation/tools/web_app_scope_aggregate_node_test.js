'use strict';
// Stage-0 scope screen rules (web_app_scope/scope-aggregate.js, scope-state.js) against Codex's contract examples and expected
// values (#642 ffac1b53, implementation/docs/research/screen_phase0/examples). Every expected number below is read from Codex's
// expected files and compared exactly (as exact decimals, never floats): the population-pack vectors (expected) and the
// 120-company public preview (public-preview-expected) that the screen's bundled 예시 자료 (scope-example-data.js) is built from.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCOPE = path.join(ROOT, 'src/investment_system/product/web_app_scope');
const EXAMPLES = path.join(ROOT, 'docs/research/screen_phase0/examples');
const A = require(path.join(SCOPE, 'scope-aggregate.js'));
const ST = require(path.join(SCOPE, 'scope-state.js'));
const DATA = require(path.join(SCOPE, 'scope-example-data.js'));
const read = (n) => JSON.parse(fs.readFileSync(path.join(EXAMPLES, n + '.json'), 'utf8'));
const records = (t) => t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));
const packs = { operating: records(read('operating').companies), candidate: records(read('candidate').companies) };
const expected = read('expected');
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

function scopeOf([kind, key]) {
  if (kind === 'market') { assert.equal(key, '*'); return { kind: 'market' }; }
  return kind === 'sector' ? { kind: 'sector', sector: key } : { kind: 'industry', industry: key };
}

// 1. Scope statistics: members, valid, exact sum, exact median, decile buckets (or none under 10), input order never matters.
assert.equal(expected.rule, 'screen-scope-stats/1');
for (const c of expected.cases) {
  const rows = A.members(packs[c.pack], scopeOf(c.scope));
  for (const order of [rows, [...rows].reverse()]) {
    const s = A.stats(order, c.metric);
    eq([s.members, s.valid], [c.members, c.valid], c.case + ' members/valid');
    eq(A.norm(s.sum), A.norm(c.sum), c.case + ' sum');
    eq(A.norm(s.median), A.norm(c.median), c.case + ' median');
    eq(s.buckets, c.buckets, c.case + ' buckets');
  }
}

// 2. Filter keeps ranks: matches, evaluable, members and the scope median, before any filter; ranks are the pack's, not renumbered.
{
  const c = expected.filtered, sc = scopeOf(c.scope), rows = A.members(packs[c.pack], sc);
  const f = A.applyFilter(rows, sc, [{ kind: 'range', metric: c.metric, min: c.minimum, max: null }]);
  const byId = new Map(rows.map((r) => [r.company_id, r]));
  const got = f.met.map((id) => [id, byId.get(id).private_rank_market]).sort((a, b) => a[1] - b[1]);
  eq(got, c.rows, 'filtered rows keep their ranks');
  eq([f.counts.met, f.counts.evaluable, f.counts.members], [c.matches, c.evaluable, c.members], 'filtered counts');
  eq(A.norm(A.stats(rows, c.metric).median), A.norm(c.median), 'median is the scope median before the filter');
  // A median condition uses that same number (§5.2: card median = filter line).
  const m = A.applyFilter(rows, sc, [{ kind: 'median', metric: c.metric, side: 'ge' }]);
  eq(m.met.every((id) => Number(byId.get(id)[c.metric]) >= Number(c.median)) && m.met.length > 0, true, 'median line');
}

// 3. The official tie rule for every rank column: Codex's official-order input, in both input orders.
{
  const o = expected.official_order, rows = records(o.input);
  for (const order of [rows, [...rows].reverse()]) {
    const r = A.officialRanks(order);
    eq(Object.fromEntries(rows.map((x) => [x.rank_key, r.has(x.rank_key) ? r.get(x.rank_key) : null])), o.expected_by_key, 'official order');
  }
  const t = expected.rank_tie, ranks = A.officialRanks(packs[t.pack]);
  const by = new Map(packs[t.pack].map((r) => [r.company_id, r]));
  eq(t.ids.map((id) => ranks.get(by.get(id).rank_key)), t.market_ranks, 'rank tie');
  // The pack's rank columns follow the same rule (market, sector, sub-industry), as Codex's producer does.
  for (const [name, rowsAll] of Object.entries(packs)) {
    for (const [kind, field] of [['market', null], ['sector', 'sector_id'], ['industry', 'industry_id']]) {
      const groups = field ? [...new Set(rowsAll.map((r) => r[field]).filter((x) => x !== null))] : ['*'];
      for (const g of groups) {
        const peers = field ? rowsAll.filter((r) => r[field] === g) : rowsAll, rk = A.officialRanks(peers);
        for (const r of peers) eq(rk.has(r.rank_key) ? rk.get(r.rank_key) : null, r['private_rank_' + kind], `${name} ${kind} ${g} ${r.company_id}`);
      }
    }
  }
  // Population switch: the same company keeps its score, its rank follows the selected population.
  const s = expected.switch;
  for (const name of ['operating', 'candidate']) {
    const row = packs[name].find((r) => r.company_id === s.company_id);
    eq({ total: row.total, rank: A.officialRanks(packs[name]).get(row.rank_key) }, s[name], 'switch ' + name);
  }
}

// 4. 「그 밖」 and the single-sub-industry skip (Codex missing_membership).
{
  const mm = expected.missing_membership, op = packs.operating;
  eq(A.members(op, { kind: 'other', sector: null }).map((r) => r.company_id), [mm.market_pending], 'market 그 밖');
  const pend = op.find((r) => r.company_id === mm.sector_pending);
  eq(A.members(op, { kind: 'other', sector: pend.sector_id }).map((r) => r.company_id), [mm.sector_pending], 'sector 그 밖');
  eq(A.statsAllowed({ kind: 'other', sector: null }), false, '그 밖 has no group statistics');
  for (const kind of ['median', 'decile']) {
    const sc = { kind: 'other', sector: pend.sector_id }, rows = A.members(op, sc);
    eq(A.usable({ kind, metric: 'total' }, sc, rows), { ok: false, reason: 'OTHER_SCOPE' }, '그 밖: ' + kind + ' unusable');
    eq(A.applyFilter(rows, sc, [{ kind, metric: 'total', side: 'ge', deciles: [10] }]).counts.met, 0, '그 밖: ' + kind + ' never met');
  }
  const sc = { kind: 'other', sector: pend.sector_id }, rows = A.members(op, sc);
  eq(A.applyFilter(rows, sc, [{ kind: 'range', metric: 'total', min: '0', max: null }]).counts.met, 1, '그 밖: value range usable');
  const dict = records(read('operating').sector_dictionary);
  eq(dict.find((d) => d.sector_id === mm.single_sector).industry_ids, [mm.single_industry], 'single sector from the dictionary');
}

// 5. Decile sizes: q = floor(N/10) each, the remainder to D1 first (spec §5.2; N=23 -> 3,3,3,2,...), none under 10.
eq(A.bucketSizes(9), null, 'N=9');
eq(A.bucketSizes(10), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 'N=10');
eq(A.bucketSizes(11), [2, 1, 1, 1, 1, 1, 1, 1, 1, 1], 'N=11');
eq(A.bucketSizes(23), [3, 3, 3, 2, 2, 2, 2, 2, 2, 2], 'N=23');

// 6. AND verdict: one false = unmet, all true = met, otherwise undetermined; NA is never 0.
{
  const rows = packs.operating, sc = { kind: 'market' };
  const f = A.applyFilter(rows, sc, [{ kind: 'range', metric: 'total', min: '0', max: null }]);
  eq(f.verdict.get('EX-10'), null, 'a missing total is undetermined, not 0');
  const g = A.applyFilter(rows, sc, [{ kind: 'range', metric: 'total', min: '0', max: null }, { kind: 'sector', ids: ['A'] }]);
  eq([g.verdict.get('EX-10'), g.verdict.get('EX-07'), g.verdict.get('EX-01')], [false, false, true], 'AND');
  eq(A.stats(rows, 'q_profitability'), { members: 10, valid: 0, sum: null, median: null, mean: null, buckets: null }, 'all NA');
}

// 7. The bundled example data = Codex's public preview file (pinned hash), and its expected aggregates and ranks, exactly.
const PREVIEW = read('public-preview'), PX = read('public-preview-expected');
const m = ST.model(DATA);
{
  const crypto = require('node:crypto');
  const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(EXAMPLES, 'public-preview.json'))).digest('hex');
  eq(DATA.example, true, 'example flag'); eq(DATA.marker, '예시 자료', 'marker'); eq(PREVIEW.data_label, DATA.marker, 'the file\'s label');
  eq([DATA.source.pr, DATA.source.file, DATA.source.sha256], [642, 'public-preview', sha], 'built from this file');
  const src = records(PREVIEW.companies), by = new Map(src.map((r) => [r.company_id, r]));
  eq(m.rows.map((r) => r.company_id), src.map((r) => r.company_id), 'every row of the file, in order, no other');
  for (const r of m.rows) {
    const s = by.get(r.company_id);
    eq([r.display_name, r.sector_id, r.industry_id, r.classification_status, r.total, r.q, r.g, r.v, r.rank_market, r.rank_sector, r.rank_industry],
      [s.display_name, s.sector_id, s.industry_id, s.classification_status, s.total, s.q, s.g, s.v, s.official_rank_market, s.official_rank_sector, s.official_rank_industry], r.company_id);
    assert.ok(r.display_name.startsWith('예시')); checks++;
  }
  eq(DATA.sectors.map((s) => [s.id, s.name]), PREVIEW.sectors.rows, 'sector labels from the file');
  eq(DATA.sectors.flatMap((s) => s.industries.map((i) => [i.id, s.id, i.name])), PREVIEW.industries.rows, 'sub-industry labels from the file');
  const scopeOfCase = ([kind, key]) => kind === 'market' ? { kind: 'market' } : kind === 'sector' ? { kind: 'sector', sector: key } : { kind: 'industry', industry: key };
  for (const c of PX.stats) {
    const rows = A.members(m.rows, scopeOfCase(c.scope));
    for (const order of [rows, [...rows].reverse()]) {
      const s = A.stats(order, c.metric);
      eq([s.members, s.valid, A.norm(s.median), s.buckets], [c.members, c.valid, A.norm(c.median), c.buckets], c.scope.join(' ') + ' ' + c.metric);
    }
  }
  const rk = new Map(m.rows.map((r) => [r.company_id, r.rank_market]));
  eq(PX.tied_market_ranks.map(([id]) => [id, rk.get(id)]), PX.tied_market_ranks, 'tied market ranks');
  const n = (s) => m.rows.filter((r) => r.classification_status === s).length;
  eq([n('assigned'), n('sector_only'), n('unclassified')], [PX.classified, PX.sector_only, PX.unclassified], 'classification counts');
  // The file's ranks follow Codex's official-order model (README: total descending, then the pair ((120 - n) // 4, n)
  // standing in for the official symbol and row key). Test-only: the bundle ships no tie key.
  const key = (r) => { const k = Number(r.company_id.slice(-3)); return [Math.floor((120 - k) / 4), k]; };
  for (const [col, field] of [['rank_market', null], ['rank_sector', 'sector_id'], ['rank_industry', 'industry_id']]) {
    const groups = field ? [...new Set(m.rows.map((r) => r[field]).filter((x) => x !== null))] : ['*'];
    for (const g of groups) {
      const peers = field ? m.rows.filter((r) => r[field] === g) : m.rows;
      const order = peers.filter((r) => r.total !== null).sort((a, b) => Number(b.total) - Number(a.total) || key(a)[0] - key(b)[0] || key(a)[1] - key(b)[1]);
      const want = new Map(order.map((r, i) => [r.company_id, i + 1]));
      for (const r of peers) eq(r[col], want.has(r.company_id) ? want.get(r.company_id) : null, `${col} ${g} ${r.company_id}`);
    }
  }
  for (const r of m.rows.filter((x) => x.total === null)) eq([r.total, r.rank_market], [null, null], 'NA stays null, never 0');
  for (const banned of ['private_rank_market', 'momentum_6m', 'volatility_6m', 'daily_return_pct', 'dollar_volume_6m', 'rank_symbol', 'rank_key'])
    { assert.ok(!DATA.columns.includes(banned), banned); checks++; }
  const text = fs.readFileSync(path.join(SCOPE, 'scope-example-data.js'), 'utf8');
  assert.doesNotMatch(text, /(?<![A-Za-z0-9_.-])[A-Z]{2,8}:[A-Z0-9]/, 'no exchange-code shape'); checks++;
  eq(Object.isFrozen(DATA) && Object.isFrozen(DATA.rows[0]), true, 'frozen');
}

// 8. State on the bundled data: the §11 path, the single-sub-industry skip from the dictionary, 그 밖 placement.
{
  const it = m.sectors.get('INFORMATION_TECHNOLOGY'), p = ST.normal(m, { sector: it.id, industry: 'chips_components' });
  eq(ST.crumbs(m, p).map((c) => c.name), ['전체 시장', '정보기술', '반도체·전자부품'], 'path');
  eq(ST.children(m, ST.normal(m, { sector: it.id })).map((c) => c.name), ['컴퓨팅·통신장비', '반도체·전자부품', '소프트웨어·정보서비스', '그 밖 (분류 전)'], 'IT cards, 그 밖 last');
  const singles = [...m.sectors.values()].filter((s) => s.industries.length === 1).map((s) => s.id);
  eq(singles, ['ENERGY', 'TELECOMMUNICATIONS', 'UTILITIES'], 'single-sub-industry sectors read from the dictionary');
  eq(ST.crumbs(m, ST.normal(m, { sector: 'ENERGY', industry: 'fuel_chain' })).map((c) => c.name), ['전체 시장', '에너지'], 'single skip');
  eq(ST.children(m, ST.normal(m, { sector: 'ENERGY' })), [], 'no sub-industry cards');
  eq(ST.parseHash(m, ST.toHash('qgv', p)), { tab: 'qgv', path: p }, 'address round trip');
  eq(A.members(m.rows, { kind: 'other', sector: null }).map((r) => r.company_id), ['example-119', 'example-120'], 'market 그 밖');
  eq(A.members(m.rows, { kind: 'other', sector: it.id }).map((r) => r.company_id), ['example-117', 'example-118'], 'IT 그 밖');
  const pending = m.byId.get('example-117');
  eq(ST.scopeOf(m, ST.companyPath(m, pending)), { kind: 'sector', sector: it.id }, 'company without sub-industry: sector table');
}

// 9. QGV settings preview: QgvV2.PRESETS axis weights, sums stay 100, exact preview totals, NA axis -> NA total.
{
  const QV = require(path.join(ROOT, 'src/investment_system/product/web_assets/qgv-v2.js'));
  eq(Object.keys(QV.PRESETS), ['balanced', 'quality', 'growth', 'value'], 'presets');
  for (const p of Object.values(QV.PRESETS)) eq(A.validAxisWeights(p.weights), true, p.name + ' sums to 100');
  let w = { ...QV.PRESETS.balanced.weights };
  w = A.rebalance(w, 'Q', 60); eq([w.Q, w.Q + w.G + w.V], [60, 100], 'rebalance');
  w = A.rebalance(w, 'G', 90, 'Q'); eq([w.Q, w.G, w.V], [60, 40, 0], 'locked axis stays');
  const r = m.byId.get('example-117');
  eq(A.previewTotal(r, { Q: 30, G: 50, V: 20 }), String((44 * 30 + 40 * 50 + 42 * 20) / 100), 'preview total exact');
  const na = m.rows.find((x) => x.v === null);
  eq(A.previewTotal(na, { Q: 30, G: 50, V: 20 }), null, 'NA axis -> NA');
  const chips = A.members(m.rows, { kind: 'industry', industry: 'chips_components' });
  const same = A.compare(chips, QV.PRESETS.balanced.weights, 'rank_industry');
  eq([A.norm(same.official.median), same.official.valid, same.members], [A.norm(PX.stats[2].median), 14, 14], 'compare: official median of the scope');
  const ranks = A.previewRanks(chips, QV.PRESETS.growth.weights);
  eq([...ranks.values()].sort((a, b) => a - b), Array.from({ length: 14 }, (_, i) => i + 1), 'preview ranks 1..n');
}

console.log(`web_app_scope_aggregate_node_test: ${checks} checks passed`);
