// Display values for the producer's public, point-in-time snapshot.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).companyFinancialCharts = api;
})(globalThis, function () {
  'use strict';
  const FILE = 'company-financial-charts.json';
  const MAX_BYTES = 1800000;
  const METRICS = ['revenue', 'diluted_eps', 'operating_margin', 'fcf', 'fcf_margin', 'roic'];
  const text = x => typeof x === 'string' && x.trim().length > 0;
  const currency = x => typeof x === 'string' && /^[A-Z]{3}$/.test(x);
  const hash = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
  const cik = x => typeof x === 'string' && /^\d{10}$/.test(x);
  function day(s) {
    if (!text(s) || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
    const d = new Date(s);
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
  }
  function instant(s) {
    return text(s) && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(s) && day(s.slice(0, 10));
  }
  const by = (s, cutoff) => instant(s) && Date.parse(s) <= Date.parse(cutoff);
  const period = p => p && day(p.start) && day(p.end) && p.start <= p.end;
  function trend(row, cutoff) {
    return row && METRICS.includes(row.metric) && ['FY', 'FQ'].includes(row.frequency)
      && period(row.fiscal_period) && row.fiscal_period.end <= cutoff.slice(0, 10)
      && text(row.unit) && text(row.scope) && currency(row.currency)
      && row.period_basis === (row.frequency === 'FQ' && row.metric === 'roic' ? 'TTM' : row.frequency)
      && (row.value === null ? text(row.reason) : Number.isFinite(row.value) && row.reason === null)
      && Array.isArray(row.evidence_refs) && (row.value === null || row.evidence_refs.length > 0)
      && row.evidence_refs.every(e => e && text(e.accession) && hash(e.sha256) && by(e.published_at, cutoff));
  }
  function guidance(r, cutoff, id) {
    if (!r || r.issuer_id !== id || !text(r.guidance_id) || !(r.revision_of === null || text(r.revision_of))
        || !period(r.fiscal_period) || !text(r.metric) || !text(r.scope) || !text(r.basis) || !text(r.unit)
        || !currency(r.currency) || !by(r.as_of, cutoff) || !by(r.issued_at, r.as_of)
        || !r.evidence_refs || !text(r.evidence_refs.guidance)) return false;
    const point = Number.isFinite(r.point) && r.low === null && r.high === null;
    const range = r.point === null && Number.isFinite(r.low) && Number.isFinite(r.high) && r.low <= r.high;
    if (!point && !range) return false;
    if (['PENDING_ACTUAL', 'NOT_COMPARABLE'].includes(r.match_status)) {
      return r.actual === null && r.actual_published_at === null && r.evidence_refs.actual === null && text(r.reason);
    }
    if (!Number.isFinite(r.actual) || !by(r.actual_published_at, r.as_of) || Date.parse(r.actual_published_at) < Date.parse(r.issued_at)
        || !text(r.evidence_refs.actual) || r.reason !== null) return false;
    const lo = point ? r.point : r.low, hi = point ? r.point : r.high;
    const expected = r.actual < lo ? 'BELOW' : r.actual > hi ? 'ABOVE' : 'WITHIN';
    return expected === r.match_status;
  }
  function section(s, validate) {
    if (!s || !Array.isArray(s.rows)) return false;
    if (s.status === 'READY') return s.reason === null && s.rows.every(validate);
    return ['NOT_COLLECTED', 'UNAVAILABLE'].includes(s.status) && text(s.reason) && s.rows.length === 0;
  }
  const growthMetrics = ['revenue', 'diluted_eps', 'operating_income', 'fcf'];
  const growthGroups = ['subindustry','sector','market','same_type'];
  const publicTypes = ['growth', 'dividend', 'quality', 'cyclical', 'defensive', 'leader', 'theme'];
  const typeVersion = 'company-display-type/2026-12-05.3';
  const pendingGrowth = () => ({status:'NOT_COLLECTED', reason:'GROWTH_COMPARISON_PENDING', rows:[]});
  const exactKeys = (obj, names) => obj && typeof obj === 'object' &&
    Object.keys(obj).length === names.length && names.every(key => Object.hasOwn(obj, key));
  const reasonCode = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value);
  const growthValue = value => Number.isFinite(value) && value >= -100;
  function peer(cell, group, maxPeers) {
    if (!exactKeys(cell, ['key','mean','median','n','eligible','reason'])) return false;
    if (cell.key === null) {
      return group !== 'market' && cell.mean === null && cell.median === null && cell.n === null && cell.eligible === null &&
        reasonCode(cell.reason);
    }
    if (!text(cell.key) || (group === 'market' && cell.key !== 'operating') ||
        (group === 'same_type' && !publicTypes.includes(cell.key))) return false;
    if (!Number.isSafeInteger(cell.eligible) || cell.eligible < 0 || cell.eligible > maxPeers ||
        !Number.isSafeInteger(cell.n) || cell.n < 0 || cell.n > cell.eligible) return false;
    if (cell.n < 5) return cell.mean === null && cell.median === null && cell.reason === 'PEER_COUNT_LT_5';
    return growthValue(cell.mean) && growthValue(cell.median) && cell.reason === null;
  }
  const chartScopes = ['company','subindustry','sector','market'];
  function annualSeries(annual, row, id, doc) {
    if (!exactKeys(annual,['years','lines']) || !Array.isArray(annual.years) || annual.years.length !== 4 ||
        !exactKeys(annual.lines,chartScopes)) return false;
    const years = annual.years, lastYear = Number(doc.as_of.slice(0,4));
    if (!years.every((y,i) => Number.isSafeInteger(y) && y >= 1900 && y <= lastYear && y === years[0]+i)) return false;
    for (const scope of chartScopes) {
      const line = annual.lines[scope], own = scope === 'company', group = row.comparisons[scope];
      if (!exactKeys(line,['key','name','points']) || line.key !== (own ? id : group.key) ||
          (line.key === null ? line.name !== null : !text(line.name)) ||
          !Array.isArray(line.points) || line.points.length !== years.length) return false;
      for (const [i, point] of line.points.entries()) {
        if (!exactKeys(point,['value','reason','n','known_at','period_end'])) return false;
        if (line.key === null) {
          if (point.n !== null || point.value !== null || point.reason !== group.reason || point.known_at !== null || point.period_end !== null) return false;
          continue;
        }
        if (!Number.isSafeInteger(point.n) || point.n < 0 || point.n > (own ? 1 : group.eligible)) return false;
        if (point.n < (own ? 1 : 5)) {
          if (point.value !== null || point.known_at !== null || point.period_end !== null || !reasonCode(point.reason) ||
              (!own && point.reason !== 'PEER_COUNT_LT_5')) return false;
        } else if (!Number.isFinite(point.value) || (i === 0 && point.value !== 100) || point.reason !== null ||
                   !by(point.known_at,doc.as_of) || !day(point.period_end) || Number(point.period_end.slice(0,4)) !== years[i] ||
                   point.period_end > point.known_at.slice(0,10)) return false;
        if (own && i > 0 && line.points[0].value === null && point.value !== null) return false;
      }
    }
    return true;
  }
  function growth(sectionValue, doc, id, peerCap) {
    if (sectionValue === undefined) return true;
    if (!exactKeys(sectionValue,['status','reason','rows'])) return false;
    if (sectionValue.status !== 'READY') {
      return ['NOT_COLLECTED','UNAVAILABLE'].includes(sectionValue.status) && reasonCode(sectionValue.reason) &&
        Array.isArray(sectionValue.rows) && sectionValue.rows.length === 0;
    }
    if (sectionValue.reason !== null || !Array.isArray(sectionValue.rows) || sectionValue.rows.length !== growthMetrics.length ||
        doc.population_id !== 'operating') return false;
    const metrics = new Set();
    for (const row of sectionValue.rows) {
      const fields = ['metric','value','reason','source','valuation_date','type_version','comparisons'];
      if (row && Object.hasOwn(row,'annual')) fields.push('annual');
      if (!exactKeys(row,fields) ||
          !growthMetrics.includes(row.metric) || metrics.has(row.metric) || row.source !== 'SEC_FY_CAGR_3Y' ||
          !day(row.valuation_date) || row.valuation_date !== doc.roster_day || row.type_version !== typeVersion ||
          !(row.value === null ? reasonCode(row.reason) : growthValue(row.value) && row.reason === null) ||
          !exactKeys(row.comparisons,growthGroups)) return false;
      for (const group of growthGroups) {
        if (!peer(row.comparisons[group],group,peerCap)) return false;
        if (row.comparisons[group].eligible > row.comparisons.market.eligible) return false;
      }
      if (Object.hasOwn(row,'annual') && !annualSeries(row.annual,row,id,doc)) return false;
      metrics.add(row.metric);
    }
    return true;
  }
  /* Schema 2 (`company-financial-charts/2`, producer #793): per-issuer tables plus a metric x period grid. decodeV2 is
     the reader's port of the producer's reference decoder (restore_v1_document): it gives the schema-1 document the
     file stands for, or null when any rule of the format note fails, and the schema-1 checks below then run on it as
     on any v1 file. A row whose value came from a restated fact carries restated:true (owner 12/16: the latest value
     with a 「정정됨」 mark). Gaps with the Python decoder: a JSON number written as 0.0 reads as the int 0 here, and
     instants are compared as times (2026-02-13T20:05:01.500Z is after 2026-02-13T20:05:01Z), not as text (Codex #802). */
  const FLOW_ITEMS = ['revenue','eps_diluted','ebit','operating_cash_flow','capital_expenditure','pretax_income','income_tax'];
  const INSTANT_ITEMS = ['equity','cash_and_equivalents','debt_total_long_term','debt_noncurrent','debt_current_maturities',
    'debt_short_term','debt_current_total','finance_lease_total','finance_lease_noncurrent','finance_lease_current'];
  const ASSUMPTION_ROLES = ['debt.closing_zero_rule','debt.opening_zero_rule'];
  const UNKNOWN_ROLE = 'UNKNOWN';
  const ROLES = [...FLOW_ITEMS.flatMap(i => ['value','minuend','subtrahend'].map(p => i + '.' + p)),
    ...INSTANT_ITEMS.flatMap(i => ['closing','opening'].map(p => i + '.' + p)), ...ASSUMPTION_ROLES, 'diluted_shares.basis', UNKNOWN_ROLE];
  const V2_HEADER = {metrics:METRICS, cell_columns:['value','reason','operands'], operand_columns:['role','span','evidence','original'],
    evidence_columns:['accession','published_at','hash'], roles:ROLES};
  const TRENDS_V2_KEYS = ['status','reason','scope','currency','hashes','evidence','spans','periods','operands','grid'];
  const OVERRIDES = ['period_basis','period_start','scope','currency','unit','share_basis'];
  class Bad extends Error {}
  const need = ok => { if (!ok) throw new Bad(); };
  const int = x => Number.isSafeInteger(x);
  const idxOk = (x, size) => int(x) && x >= 0 && x < size;
  const isList = Array.isArray;
  const isObj = x => x !== null && typeof x === 'object' && !isList(x);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const instantOk = s => typeof s === 'string' && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z$/.test(s) && day(s.slice(0, 10));
  function unpackDay(v) {
    if (v === null) return null;
    need(int(v) && v >= 10000101 && v <= 99991231);
    const t = String(Math.floor(v / 10000)).padStart(4, '0') + '-' + String(Math.floor(v / 100) % 100).padStart(2, '0') + '-' + String(v % 100).padStart(2, '0');
    need(day(t));
    return t;
  }
  function unpackAccession(t, issuer) {
    need(typeof t === 'string');
    if (/^[0-9]{2}-[0-9]{6}$/.test(t)) return issuer + '-' + t;
    const full = /^([0-9]{10})-([0-9]{2}-[0-9]{6})$/.exec(t);
    need(full === null || full[1] !== issuer);   // one encoding: the issuer prefix is always left out
    return t;
  }
  function ttmStart(end) {   // (end - 1 year, Feb 29 -> Feb 28) + 1 day
    let [y, m, d] = end.split('-').map(Number);
    y -= 1;
    if (m === 2 && d === 29) d = 28;
    const t = new Date(Date.UTC(y, m - 1, d + 1));
    return t.toISOString().slice(0, 10);
  }
  function defaults(metric, frequency, start, end, scope, cur) {
    const basis = frequency === 'FQ' && metric === 'roic' ? 'TTM' : frequency;
    const unit = metric === 'revenue' || metric === 'fcf' ? cur : metric === 'diluted_eps' ? String(cur) + '/shares' : 'ratio';
    return {period_basis:basis, period_start:basis === 'TTM' ? ttmStart(end) : start, scope, currency:cur, unit,
      share_basis:metric === 'diluted_eps' ? 'SPLIT_ADJUSTED' : null};
  }
  function expandOperands(rows) {
    need(isList(rows));
    const out = [];
    for (let row of rows) {
      if (int(row)) { need(out.length > 0); const p = out[out.length - 1]; row = [row, p[1], p[2]]; }
      else need(isList(row) && (row.length === 3 || row.length === 4)
        && !(out.length && row.length === 3 && same(row.slice(1, 3), out[out.length - 1].slice(1, 3))));   // must have been compacted
      out.push(row);
    }
    return out;
  }
  function cellIndices(entries, expanded, size) {
    need(isList(entries) && entries.length <= size);
    const idx = [];
    for (const e of entries) {
      if (isList(e) && e.length === 2) {
        need(e.every(int) && e[1] >= 3 && e[0] >= 0 && e[0] + e[1] <= size && idx.length + e[1] <= size);
        for (let k = 0; k < e[1]; k++) idx.push(e[0] + k);
      } else if (isList(e)) {
        need(e.length === 4 && e.every(int));
        const prior = expanded.get(e[0] + ',' + e[1]);
        need(prior !== undefined && e[3] >= 2 && e[2] >= 0 && e[2] + e[3] <= prior.length && idx.length + e[3] <= size);
        idx.push(...prior.slice(e[2], e[2] + e[3]));
      } else {
        need(idx.length + 1 <= size);
        idx.push(e);
      }
    }
    return idx;
  }
  function unique(table) { need(new Set(table.map(e => JSON.stringify(e))).size === table.length); }
  function decodeTrends(tr, issuer, asOf) {
    need(isObj(tr) && Object.keys(tr).length === TRENDS_V2_KEYS.length && TRENDS_V2_KEYS.every(k => Object.hasOwn(tr, k)));
    const {hashes, evidence, periods, grid} = tr;
    need([hashes, evidence, tr.spans, periods, tr.operands, grid].every(isList));
    const operands = expandOperands(tr.operands);
    need(tr.spans.every(s => isList(s) && s.length === 2));
    const spans = tr.spans.map(s => s.map(unpackDay));
    const base = {status:tr.status, reason:tr.reason};
    if (!periods.length) {
      need(tr.scope === null && tr.currency === null && !(hashes.length || evidence.length || spans.length || operands.length || grid.length));
      return {...base, rows:[]};
    }
    for (const t of [hashes, evidence, spans, periods, operands]) unique(t);
    need(hashes.every(hash) && (hashes.length === 0) === (evidence.length === 0));
    const width = hashes.length === 1 ? 2 : 3;
    for (const e of evidence) need(isList(e) && e.length === width && typeof e[0] === 'string' && instantOk(e[1]) && Date.parse(e[1]) <= Date.parse(asOf)
      && (width === 2 || idxOk(e[2], hashes.length)));
    const accessions = evidence.map(e => unpackAccession(e[0], issuer));
    need(width === 2 || new Set(evidence.map(e => e[2])).size === hashes.length);
    for (const s of spans) need((s[0] === null || day(s[0])) && day(s[1]) && (s[0] === null || s[0] <= s[1]));
    for (const p of periods) need(isList(p) && p.length === 2 && (p[0] === 'FY' || p[0] === 'FQ') && idxOk(p[1], spans.length) && spans[p[1]][0] !== null);
    for (const op of operands) {
      need(isList(op) && (op.length === 3 || op.length === 4) && idxOk(op[0], ROLES.length));
      const role = ROLES[op[0]], assumed = ASSUMPTION_ROLES.includes(role);
      need(role === UNKNOWN_ROLE ? op[1] === null : idxOk(op[1], spans.length));
      need(assumed ? op[2] === null : idxOk(op[2], evidence.length));
      // original: only on a fact operand; another filing's evidence index that precedes the superseding one, or null
      need(op.length === 3 || !assumed && role !== UNKNOWN_ROLE
        && (op[3] === null || idxOk(op[3], evidence.length) && op[3] !== op[2] && Date.parse(evidence[op[3]][1]) < Date.parse(evidence[op[2]][1])));   // instants as times (Codex #802: not as text)
    }
    const usedSpans = new Set([...periods.map(p => p[1]), ...operands.filter(o => o[1] !== null).map(o => o[1])]);
    const usedEvidence = new Set([...operands.filter(o => o[2] !== null).map(o => o[2]), ...operands.filter(o => o.length === 4 && o[3] !== null).map(o => o[3])]);
    need(usedSpans.size === spans.length && usedEvidence.size === evidence.length);
    need(grid.length === METRICS.length && grid.every(line => isList(line) && line.length === periods.length));
    const rows = [], usedOps = new Set(), usedPeriods = new Set(), expanded = new Map();
    const ref = e => e === null ? {accession:null, sha256:null, published_at:null}
      : {accession:accessions[e], sha256:hashes[width === 2 ? 0 : evidence[e][2]], published_at:evidence[e][1]};
    METRICS.forEach((metric, m) => grid[m].forEach((cell, p) => {
      if (cell === null) return;
      need(isList(cell) && (cell.length === 3 || cell.length === 4) && isList(cell[2]));
      const idx = cellIndices(cell[2], expanded, operands.length);
      expanded.set(m + ',' + p, idx);
      need(idx.every(i => idxOk(i, operands.length)) && new Set(idx).size === idx.length);
      const over = cell.length === 4 ? cell[3] : {};
      need(isObj(over) && Object.keys(over).every(k => OVERRIDES.includes(k)) && (cell.length === 3 || Object.keys(over).length > 0));
      idx.forEach(i => usedOps.add(i));
      usedPeriods.add(p);
      const [freq, span] = periods[p], [start, end] = spans[span];
      const scope = Object.hasOwn(over, 'scope') ? over.scope : tr.scope, cur = Object.hasOwn(over, 'currency') ? over.currency : tr.currency;
      const dflt = defaults(metric, freq, start, end, tr.scope, tr.currency);
      dflt.unit = defaults(metric, freq, start, end, scope, cur).unit;
      need(Object.keys(over).every(k => !same(over[k], dflt[k])));   // one encoding: no redundant override
      const value = {...dflt, ...over};
      let restated = false;
      const ops = idx.map(i => {
        const [role, opSpan, e] = operands[i];
        const o = {role:ROLES[role], period_start:opSpan === null ? null : spans[opSpan][0], period_end:opSpan === null ? null : spans[opSpan][1], ...ref(e)};
        if (operands[i].length === 4) restated = true;
        return o;
      });
      const keyed = new Map();
      for (const o of ops) if (o.accession !== null) keyed.set(JSON.stringify([o.accession, o.sha256, o.published_at]), o);
      const refs = [...keyed.keys()].sort((a, b) => {
        const x = JSON.parse(a), y = JSON.parse(b);
        for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
        return 0;
      }).map(k => { const [accession, sha256, published_at] = JSON.parse(k); return {accession, sha256, published_at}; });
      const row = {metric, frequency:freq, period_basis:value.period_basis, fiscal_period:{start:value.period_start, end},
        scope:value.scope, unit:value.unit, currency:value.currency, value:cell[0], reason:cell[1], evidence_refs:refs};
      if (value.share_basis !== null) row.share_basis = value.share_basis;
      if (restated) row.restated = true;
      rows.push(row);
    }));
    need(usedOps.size === operands.length && usedPeriods.size === periods.length);
    return {...base, rows};
  }
  function decodeV2(doc) {
    try {
      need(isObj(doc) && doc.schema === 'company-financial-charts/2' && isList(doc.issuers) && instantOk(doc.as_of));
      for (const [k, v] of Object.entries(V2_HEADER)) need(same(doc[k], v));
      const out = {};
      for (const [k, v] of Object.entries(doc)) if (k !== 'issuers' && !Object.hasOwn(V2_HEADER, k)) out[k] = v;
      out.schema = 'company-financial-charts/1';
      out.issuers = doc.issuers.map(i => {
        need(isObj(i) && Object.keys(i).length === 4 && ['issuer_id','trends','guidance','growth'].every(k => Object.hasOwn(i, k)));
        need(cik(i.issuer_id) && i.issuer_id !== '0000000000');
        return {...i, trends:decodeTrends(i.trends, i.issuer_id, doc.as_of)};
      });
      return out;
    } catch (e) {
      if (e instanceof Bad || e instanceof TypeError || e instanceof RangeError) return null;
      throw e;
    }
  }
  // #808: only a single issuer can carry the original roster size separately.
  function memberCount(doc) {
    const size = doc.issuers.length;
    if (!Object.hasOwn(doc, 'population')) return size === 1 ? null : size;
    const p = doc.population;
    const header = ['population_id', 'population_version', 'roster_day', 'roster_sha256'];
    if (size !== 1 || doc.population_id !== 'operating' ||
        !exactKeys(p, [...header, 'member_count']) || !header.every(k => p[k] === doc[k]) ||
        !Number.isSafeInteger(p.member_count) || p.member_count < size || p.member_count > 2048) return null;
    return p.member_count;
  }
  function parse(doc) {
    if (doc && doc.schema === 'company-financial-charts/2') doc = decodeV2(doc);
    if (!doc || doc.schema !== 'company-financial-charts/1' || !instant(doc.as_of)
        || !text(doc.population_id) || !text(doc.population_version) || !day(doc.roster_day)
        || doc.roster_day > doc.as_of.slice(0, 10) || !hash(doc.roster_sha256) || !Array.isArray(doc.issuers)) return null;
    const count = memberCount(doc);
    if (count === null) return null;
    const peerCap = count - 1;
    const ids = new Set();
    for (const company of doc.issuers) {
      if (!company || !cik(company.issuer_id) || ids.has(company.issuer_id)
          || !growth(company.growth,doc,company.issuer_id,peerCap)
          || !section(company.trends, r => trend(r, doc.as_of))
          || !section(company.guidance, r => guidance(r, doc.as_of, company.issuer_id))) return null;
      const revisions = new Set();
      for (const r of company.guidance.rows) {
        if (revisions.has(r.guidance_id) || r.revision_of === r.guidance_id) return null;
        revisions.add(r.guidance_id);
      }
      ids.add(company.issuer_id);
    }
    return doc;
  }
  async function load(view) {
    const control = new AbortController(), timer = setTimeout(() => control.abort(), 20000);
    try {
      const response = await view.fetch(FILE, {cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', signal:control.signal});
      if (!response.ok || Number(response.headers?.get('content-length')) > MAX_BYTES) return null;
      const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
      const chunks = [];
      let size = 0;
      try {
        while (true) {
          const {value, done} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > MAX_BYTES) { await reader.cancel(); return null; }
          chunks.push(decoder.decode(value, {stream:true}));
        }
        chunks.push(decoder.decode());
      } finally { reader.releaseLock(); }
      return parse(JSON.parse(chunks.join('')));
    } catch { return null; }
    finally { clearTimeout(timer); }
  }
  // Select once for the whole chart so a valid row cannot mix means and medians.
  function growthForChart(section, statistic) {
    if (section.status !== 'READY') return section;
    return {...section, statistic, rows:section.rows.map(row => {
      const comparisons = {};
      for (const group of growthGroups) {
        const {key, n, eligible, reason} = row.comparisons[group];
        comparisons[group] = {key, n, eligible, reason, statistic,
          value:row.comparisons[group][statistic === 'MEAN' ? 'mean' : 'median']};
      }
      return {...row, comparisons};
    })};
  }
  function company(doc, issuerId, statistic = 'MEDIAN') {
    if (!doc || !cik(issuerId) || !['MEAN','MEDIAN'].includes(statistic)) return {status:'UNAVAILABLE'};
    const issuer = doc.issuers.find(i => i.issuer_id === issuerId);
    if (!issuer) return {status:'OUT_OF_SCOPE'};
    return {status:'READY', as_of:doc.as_of, trends:issuer.trends, guidance:issuer.guidance,
      growth:growthForChart(issuer.growth || pendingGrowth(), statistic)};
  }
  // The annual chart has one median legend per peer line even if a separate summary selected means.
  function annualGrowth(doc, id) {
    const current = company(doc,id);
    if (current.status !== 'READY') return {status:current.status, rows:[]};
    if (current.growth.status !== 'READY') return current.growth;
    return {status:'READY', rows:current.growth.rows.map(row => {
      if (!row.annual) return {metric:row.metric, status:'NOT_COLLECTED', reason:'ANNUAL_GROWTH_PENDING', lines:[]};
      return {metric:row.metric, status:'READY', years:row.annual.years,
        lines:chartScopes.map(scope => {
          const own = scope === 'company', cagr = own ? row : row.comparisons[scope];
          return {...row.annual.lines[scope], scope, cagr:cagr.value, cagrReason:cagr.reason,
            cagrN:own ? (cagr.value === null ? 0 : 1) : cagr.n};
        })};
    })};
  }
  return Object.freeze({load, company, annualGrowth, parse, decodeV2});
});
