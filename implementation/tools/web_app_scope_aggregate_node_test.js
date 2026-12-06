'use strict';
// Stage-0 scope screen rules (web_app_scope/scope-aggregate.js, scope-state.js) against Codex's contract examples and expected
// values (#642 909f48c4, implementation/docs/research/screen_phase0/examples). Every expected number below is read from Codex's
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
const ok = (v, m) => { assert.ok(v, m); checks++; };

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
  const f = A.applyFilter(rows, sc, [{ kind: 'range', metric: c.metric, min: c.minimum, max: c.maximum ?? null }]);
  const byId = new Map(rows.map((r) => [r.company_id, r]));
  const got = f.met.map((id) => [id, byId.get(id).private_rank_market]).sort((a, b) => a[1] - b[1]);
  eq(got, c.rows, 'filtered rows keep their ranks');
  eq([f.counts.met, f.counts.evaluable, f.counts.members], [c.matches, c.evaluable, c.members], 'filtered counts');
  eq(A.norm(A.stats(rows, c.metric).median), A.norm(c.median), 'median is the scope median before the filter');
  // A median condition uses that same number (§5.2: card median = filter line).
  const m = A.applyFilter(rows, sc, [{ kind: 'median', metric: c.metric, side: 'ge' }]);
  eq(m.met.every((id) => Number(byId.get(id)[c.metric]) >= Number(c.median)) && m.met.length > 0, true, 'median line');
  // Codex's other pack expectations: a population that is not available gives no result; the pack's own MA tail.
  const u = expected.candidate_unavailable, avail = Object.fromEntries(u.available.map((n) => [n, packs[n]]));
  eq(avail[u.selected] === undefined ? null : avail[u.selected], u.result, 'unavailable population: no result');
  for (const name of ['operating', 'candidate']) {
    const pts = records(read(name).group_index).filter((r) => r.scope === expected.group_ma.scope[0] && r.scope_id === expected.group_ma.scope[1]);
    const last = pts.reduce((a, b) => (a.day > b.day ? a : b));
    eq([last.ma5, last.ma20], expected.group_ma.tail, name + ' group MA tail (read from the pack, never recomputed)');
  }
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
  { // ★ 즐겨찾기만: the listed companies only; an unknown id matches nothing; an empty list meets nothing.
    const two = rows.slice(0, 2).map((r) => r.company_id), fc = A.applyFilter(rows, sc, [{ kind: 'company', ids: [...two, 'NOT:THERE'] }]);
    eq([fc.counts.met, fc.counts.evaluable, rows.filter((r) => fc.verdict.get(r.company_id) === true).map((r) => r.company_id)], [Math.min(2, rows.length), rows.length, two], 'company list condition');
    eq(A.applyFilter(rows, sc, [{ kind: 'company', ids: [] }]).counts.met, 0, 'empty company list meets nothing');
  }
  const f = A.applyFilter(rows, sc, [{ kind: 'range', metric: 'total', min: '0', max: null }]);
  eq(f.verdict.get('EX-10'), null, 'a missing total is undetermined, not 0');
  const g = A.applyFilter(rows, sc, [{ kind: 'range', metric: 'total', min: '0', max: null }, { kind: 'sector', ids: ['A'] }]);
  eq([g.verdict.get('EX-10'), g.verdict.get('EX-07'), g.verdict.get('EX-01')], [false, false, true], 'AND');
  eq(A.stats(rows, 'q_profitability'), { members: 10, valid: 0, sum: null, median: null, mean: null, buckets: null }, 'all NA');
}

// 6b. Comparison group of a median or decile condition (screen spec decision 102): the whole market, each company's own sector
// or its own industry, measured over every row of the population. Checked against an independent re-computation (integers).
{
  const all = ST.model(DATA).rows, K = 1000, iv = (r, m) => (r[m] === null || r[m] === undefined ? null : Math.round(Number(r[m]) * K));
  const keyOf = (r, g) => (g === 'market' ? '*' : g === 'sector' ? r.sector_id : r.industry_id) ?? null;
  const refGroups = (g, m) => { const by = new Map(); for (const r of all) { const k = keyOf(r, g); if (k === null || iv(r, m) === null) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    for (const l of by.values()) l.sort((x, y) => iv(x, m) - iv(y, m) || (x.company_id < y.company_id ? -1 : 1)); return by; };
  const refMedian = (g, m, side) => { const by = refGroups(g, m); return (r) => { const k = keyOf(r, g), l = k === null ? null : by.get(k), v = iv(r, m); if (!l || v === null) return null;
    const n = l.length, twice = n % 2 ? 2 * iv(l[(n - 1) / 2], m) : iv(l[n / 2 - 1], m) + iv(l[n / 2], m); return side === 'ge' ? 2 * v >= twice : 2 * v <= twice; }; };
  const refDecile = (g, m, want) => { const by = refGroups(g, m); return (r) => { const k = keyOf(r, g), l = k === null ? null : by.get(k); if (!l || l.length < 10 || iv(r, m) === null) return null;
    const q = Math.floor(l.length / 10), rem = l.length % 10; let at = l.findIndex((x) => x.company_id === r.company_id), d = 0; while (at >= 0) { d++; at -= q + (d <= rem ? 1 : 0); } return want.includes(d); }; };
  const scopes = [{ kind: 'market' }];
  const sectors = [...new Set(all.map((r) => r.sector_id).filter((x) => x !== null && x !== undefined))], industries = [...new Set(all.map((r) => r.industry_id).filter((x) => x !== null && x !== undefined))];
  scopes.push({ kind: 'sector', sector: sectors[0] }, { kind: 'sector', sector: sectors[sectors.length - 1] }, { kind: 'industry', industry: industries[0] });
  ok(sectors.length > 1 && industries.length > 1, 'the example has several sectors and industries');
  let undetermined = 0, small = 0;
  for (const sc of scopes) for (const group of A.GROUPS) for (const metric of ['total', 'q', 'v']) {
    const rows = A.members(all, sc), label = sc.kind + ' / ' + group + ' / ' + metric;
    for (const side of ['ge', 'le']) {
      const f = A.applyFilter(rows, sc, [{ kind: 'median', metric, side, group }], all), ref = refMedian(group, metric, side);
      eq(rows.map((r) => f.verdict.get(r.company_id)), rows.map(ref), 'grouped median ' + side + ': ' + label);
    }
    const f = A.applyFilter(rows, sc, [{ kind: 'decile', metric, deciles: [8, 9, 10], group }], all), ref = refDecile(group, metric, [8, 9, 10]);
    const got = rows.map((r) => f.verdict.get(r.company_id));
    eq(got, rows.map(ref), 'grouped decile: ' + label);
    undetermined += got.filter((x) => x === null).length; small += group === 'industry' ? 1 : 0;
    // The group at the scope's own level is the scope itself: the same verdicts as the condition without a group.
    if (group === sc.kind) for (const c of [{ kind: 'median', metric, side: 'ge' }, { kind: 'decile', metric, deciles: [1, 2, 3] }]) {
      const plain = A.applyFilter(rows, sc, [c]), named = A.applyFilter(rows, sc, [{ ...c, group }], all);
      eq([...named.verdict], [...plain.verdict], 'own-level group = no group: ' + label + ' ' + c.kind);
    }
  }
  ok(undetermined > 0 && small > 0, 'the example reaches undetermined companies (no value, no group, or a group under 10)');
  { // A company with no sector is undetermined under a sector group; a group under 10 valid values has no deciles.
    const lone = { ...all[0], company_id: 'COMPANY:NO-SECTOR', sector_id: null, industry_id: null }, plus = [...all, lone], sc = { kind: 'market' };
    eq(A.applyFilter(plus, sc, [{ kind: 'median', metric: 'total', side: 'ge', group: 'sector' }], plus).verdict.get(lone.company_id), null, 'no sector: undetermined');
    eq(A.applyFilter(plus, sc, [{ kind: 'median', metric: 'total', side: 'ge', group: 'market' }], plus).verdict.get(lone.company_id) !== null, true, 'no sector: still judged against the market');
    const nine = all.slice(0, 9).map((r, i) => ({ ...r, sector_id: 'S9', industry_id: 'I9', company_id: 'COMPANY:N' + i })), sc9 = { kind: 'sector', sector: 'S9' };
    eq(A.usable({ kind: 'decile', metric: 'total', deciles: [10], group: 'industry' }, sc9, nine, nine), { ok: false, reason: 'UNDER_TEN', groups: { usable: 0, total: 1 } }, 'nine in the group: no deciles');
    eq(A.usable({ kind: 'median', metric: 'total', side: 'ge', group: 'industry' }, sc9, nine, nine).groups, { usable: 1, total: 1 }, 'nine in the group: a median');
    eq(A.usable({ kind: 'median', metric: 'total', side: 'ge', group: 'sector' }, { kind: 'other', sector: null }, [], all), { ok: false, reason: 'OTHER_SCOPE' }, '그 밖: no grouped condition either');
    assert.throws(() => A.applyFilter(all, sc, [{ kind: 'median', metric: 'total', side: 'ge', group: 'sector' }]), /ALL_ROWS_REQUIRED/); checks++;
    assert.throws(() => A.applyFilter(all, sc, [{ kind: 'median', metric: 'total', side: 'ge', group: 'country' }], all), /CONDITION_INVALID/); checks++;
  }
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
  // The file's ranks follow the official tie rule with official_tie_order (total descending, then the order number).
  for (const [col, field] of [['rank_market', null], ['rank_sector', 'sector_id'], ['rank_industry', 'industry_id']]) {
    const groups = field ? [...new Set(m.rows.map((r) => r[field]).filter((x) => x !== null))] : ['*'];
    for (const g of groups) {
      const peers = field ? m.rows.filter((r) => r[field] === g) : m.rows, want = A.rankBy(peers, (r) => r.total);
      for (const r of peers) eq(r[col], want.has(r.company_id) ? want.get(r.company_id) : null, `${col} ${g} ${r.company_id}`);
    }
  }
  // 내 설정 ties (custom_tie): own score descending, then official_tie_order.
  const ct = PX.custom_tie, custom = new Map(ct.members.map((id, i) => [id, ct.custom_totals[i]]));
  const cr = A.rankBy(ct.members.map((id) => m.byId.get(id)), (r) => custom.get(r.company_id));
  eq([...cr.entries()].sort((x, y) => x[1] - y[1]).map(([id]) => id), ct.expected_order, 'custom tie order');
  // Statuses: conflict in the market 그 밖, outside in the market list only; both without sector and sub-industry ranks.
  const n = (s) => m.rows.filter((r) => r.classification_status === s).length;
  eq([n('assigned'), n('sector_only'), n('unclassified'), n('conflict'), n('outside')], [PX.classified, PX.sector_only, PX.unclassified, PX.conflict, PX.outside], 'status counts');
  for (const r of m.rows.filter((x) => x.classification_status === 'conflict' || x.classification_status === 'outside'))
    eq([r.sector_id, r.industry_id, r.rank_sector, r.rank_industry], [null, null, null, null], r.company_id + ' ' + r.classification_status);
  // The two 「그 밖」 lists: ids, original market / sector ranks, reason totals, no statistics, which filters work.
  for (const c of PX.pending) {
    const [kind, key] = c.scope, sc = kind === 'pending_sector' ? { kind: 'other', sector: null } : { kind: 'other', sector: key };
    const rows = A.members(m.rows, sc);
    eq(rows.map((r) => [r.company_id, r.rank_market, r.rank_sector]), c.rows, kind + ' rows');
    eq(kind === 'pending_sector' ? DATA.other_reasons.market : DATA.other_reasons.sectors[key], c.reasons, kind + ' reasons');
    const pol = PX.pending_policy, st = A.statsAllowed(sc);
    eq({ mean: st ? A.stats(rows, 'total').mean : null, median: st ? A.stats(rows, 'total').median : null, buckets: st ? A.stats(rows, 'total').buckets : null, index: null,
      baseline_enabled: A.usable({ kind: 'median', metric: 'total' }, sc, rows).ok, deciles_enabled: A.usable({ kind: 'decile', metric: 'total' }, sc, rows).ok,
      value_range_enabled: A.usable({ kind: 'range', metric: 'total' }, sc, rows).ok, classification_enabled: A.usable({ kind: 'form', groups: [''] }, sc, rows).ok }, pol, kind + ' policy');
  }
  const outside = m.rows.find((r) => r.classification_status === 'outside');
  ok(A.members(m.rows, { kind: 'market' }).includes(outside), 'outside: in the market list');
  ok(![null, ...m.sectors.keys()].some((s) => A.members(m.rows, { kind: 'other', sector: s }).includes(outside)) && [...m.sectors.keys()].every((s) => !A.members(m.rows, { kind: 'sector', sector: s }).includes(outside)), 'outside: in no 그 밖 and no sector');
  // Valid counts per axis, and the filter-then-rank case on the public pack (Q range in 반도체·전자부품, ranks kept).
  for (const [k, v] of Object.entries(PX.valid_by_axis)) eq(A.stats(m.rows, k).valid, v, 'valid ' + k);
  const pf = PX.filtered, psc = scopeOfCase(pf.scope), prow = A.members(m.rows, psc);
  const pres = A.applyFilter(prow, psc, [{ kind: 'range', metric: pf.metric, min: pf.minimum, max: pf.maximum }]);
  eq(pres.met.map((id) => [id, m.byId.get(id).rank_market, m.byId.get(id).rank_industry]), pf.rows, 'public filter keeps market and sub-industry ranks');
  // Country tags: not collected -> 자료 없음 ('*'), collected but empty -> 미상 (''); forms 10-K / 20-F / 40-F / 그 밖 / 미상.
  for (const r of m.rows) {
    if (r.country_tags_available === false) eq([A.countryKey(r, 'headquarters'), A.formGroup(r)], ['*', '*'], r.company_id + ' 자료 없음');
    else if (r.headquarters_code === null) eq(A.countryKey(r, 'headquarters'), '', r.company_id + ' 미상');
  }
  eq([...new Set(m.rows.map((r) => A.formGroup(r)))].sort(), ['', '*', 'domestic', 'foreign', 'other'], 'form groups');
  eq(DATA.factors, ['q_profitability', 'q_moat_proxy', 'q_earnings_quality', 'q_financial_safety', 'q_capital_allocation', 'g_revenue_growth', 'g_per_share_growth',
    'g_growth_efficiency', 'g_consistency', 'g_recent_acceleration', 'v_earnings_yield', 'v_fcf_yield', 'v_vs_industry', 'v_vs_own_history', 'v_expectation_check'], '15 factor ids');
  eq(DATA.sectors.find((s) => s.id === 'TELECOMMUNICATIONS').name, '통신서비스', '통신서비스');
  const qg = m.rows.filter((r) => r.qg_reference_order !== null).sort((x, y) => x.qg_reference_order - y.qg_reference_order);
  eq([qg.map((r) => r.qg_reference_order), qg.every((r) => r.total === null && r.rank_market === null)], [[1, 2, 3], true], 'QG reference order only without a total');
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
  eq(A.members(m.rows, { kind: 'other', sector: null }).map((r) => r.company_id), ['example-001', 'example-119', 'example-120'], 'market 그 밖 (unclassified + conflict)');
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

// 10. 뉴스·공시 reading (scope-public-live.js loadNews): the site's readers name their own files; one source may be missing;
// a refused name, a throwing reader or no reader never throws out of loadNews.
(async () => {
  const L = require(path.join(SCOPE, 'scope-public-live.js'));
  const asked = [], fetch = (name, opts) => { asked.push([name, opts.credentials, opts.redirect, opts.mode]); return Promise.resolve({ ok: true }); };
  const reader = (file, value) => ({ load: async (view) => { await view.fetch(file, { cache: 'reload', credentials: 'include' }); return value; }, timeline: () => [] });
  eq(await L.loadNews({ SecDisclosures: reader('a.json', { s: 1 }), NewsSignals: reader('b.json', { n: 1 }), fetch }), { ok: true, sec: { s: 1 }, news: { n: 1 } }, 'both sources');
  eq(asked, [['a.json', 'omit', 'error', 'same-origin'], ['b.json', 'omit', 'error', 'same-origin']], 'fixed same-origin options win over the reader\'s');
  eq(await L.loadNews({ SecDisclosures: reader('a.json', null), NewsSignals: reader('b.json', { n: 1 }), fetch }), { ok: true, sec: null, news: { n: 1 } }, 'one source missing');
  eq(await L.loadNews({ SecDisclosures: reader('a.json', null), NewsSignals: reader('b.json', null), fetch }), { ok: false, reason: 'NEWS_UNAVAILABLE' }, 'both missing');
  const bad = { load: () => { throw Error('x'); }, timeline: () => [] }, away = reader('https://elsewhere.example/a.json', { s: 1 });
  eq(await L.loadNews({ SecDisclosures: bad, NewsSignals: away, fetch }), { ok: false, reason: 'NEWS_UNAVAILABLE' }, 'a throwing reader and a refused name read nothing');
  eq(await L.loadNews({ SecDisclosures: null, NewsSignals: reader('b.json', {}), fetch }), { ok: false, reason: 'NEWS_READER_MISSING' }, 'no reader');
  eq([L.newsKey('XX:AbC'.replace('XX', 'ex')), L.newsKey('plain'), L.newsKey(null)], ['abc', 'plain', null], 'reader key of a row');
  // The readers' own issuer list decides the key (a reader key is not always the ticker); the ticker only when unlisted.
  const D = require(path.join(ROOT, 'src/investment_system/product/web_assets/sec-disclosures.js')), byCik = new Map(Object.entries(D.CIKS).map(([id, cik]) => [cik, id]));
  eq([L.newsKey('ex:SYK', D.CIKS.stry, byCik), L.newsKey('ex:SYK', null, byCik), L.newsKey('ex:AMD', '0000000001', byCik)], ['stry', 'syk', 'amd'], 'issuer number first, ticker as the fallback');
  // 11. 매크로 근거선 reading (loadMacro): the reader's own read(), its status as the reason, never a throw.
  const ME = (r) => ({ read: async (view) => { await view.fetch('m.json', {}); return r; }, summary() {}, events() {} });
  eq(await L.loadMacro({ MacroEvidence: ME({ payload: { x: 1 }, status: 'LOADED' }), fetch }), { ok: true, payload: { x: 1 } }, 'macro read');
  eq(await L.loadMacro({ MacroEvidence: ME({ payload: null, status: 'INVALID' }), fetch }), { ok: false, reason: 'MACRO_INVALID' }, 'macro invalid');
  eq(await L.loadMacro({ MacroEvidence: { read: () => { throw Error('x'); }, summary() {}, events() {} }, fetch }), { ok: false, reason: 'MACRO_UNAVAILABLE' }, 'macro throwing reader');
  eq(await L.loadMacro({ MacroEvidence: {}, fetch }), { ok: false, reason: 'MACRO_READER_MISSING' }, 'macro no reader');
  console.log(`web_app_scope_aggregate_node_test: ${checks} checks passed`);
})().catch((e) => { console.error(e); process.exit(1); });

