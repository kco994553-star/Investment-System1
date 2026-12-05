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
  function growth(sectionValue, doc) {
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
      if (!exactKeys(row,['metric','value','reason','source','valuation_date','type_version','comparisons']) ||
          !growthMetrics.includes(row.metric) || metrics.has(row.metric) || row.source !== 'SEC_FY_CAGR_3Y' ||
          !day(row.valuation_date) || row.valuation_date !== doc.roster_day || row.type_version !== typeVersion ||
          !(row.value === null ? reasonCode(row.reason) : growthValue(row.value) && row.reason === null) ||
          !exactKeys(row.comparisons,growthGroups)) return false;
      for (const group of growthGroups) {
        if (!peer(row.comparisons[group],group,doc.issuers.length - 1)) return false;
        if (row.comparisons[group].eligible > row.comparisons.market.eligible) return false;
      }
      metrics.add(row.metric);
    }
    return true;
  }
  function parse(doc) {
    if (!doc || doc.schema !== 'company-financial-charts/1' || !instant(doc.as_of)
        || !text(doc.population_id) || !text(doc.population_version) || !day(doc.roster_day)
        || doc.roster_day > doc.as_of.slice(0, 10) || !hash(doc.roster_sha256) || !Array.isArray(doc.issuers)) return null;
    const ids = new Set();
    for (const company of doc.issuers) {
      if (!company || !cik(company.issuer_id) || ids.has(company.issuer_id)
          || !growth(company.growth,doc)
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
  return Object.freeze({load, company});
});
