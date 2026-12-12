// Quarterly market data is outside this monthly public economy contract.
(function (root, factory) {
  const api = Object.freeze(factory());
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).economyHistoryCard = api;
})(globalThis, function () {
  'use strict';
  const phases = ['회복', '확장', '둔화', '침체'];
  const stages = ['초입', '중반', '후반'];
  const fields = ['month','level','direction','provisional','stage','confirmed','reason','receipt_sha256'];
  function exact(obj, names) {
    return obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).length === names.length &&
      names.every(name => Object.hasOwn(obj, name));
  }
  function validRow(row) {
    if (!exact(row, fields) || typeof row.month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(row.month)) return false;
    const axes = [row.level, row.direction];
    if (!axes.every(v => v === null || (Number.isFinite(v) && Math.abs(v) <= 1))) return false;
    const receipt = typeof row.receipt_sha256 === 'string' && /^[a-f0-9]{64}$/.test(row.receipt_sha256);
    if (!receipt && row.receipt_sha256 !== null) return false;
    if (row.provisional === null) return row.stage === null && row.confirmed === null &&
      typeof row.reason === 'string' && /^[A-Z][A-Z0-9_]*$/.test(row.reason) &&
      row.reason !== 'AWAITING_CONFIRMATION' && (!axes.every(v => v !== null && v !== 0)) &&
      (receipt || axes.every(v => v === null));
    if (!receipt || !axes.every(v => v !== null && v !== 0) || !stages.includes(row.stage)) return false;
    const phase = row.level < 0 ? (row.direction > 0 ? '회복' : '침체') : (row.direction > 0 ? '확장' : '둔화');
    return row.provisional === phase && (row.confirmed === null ? row.reason === 'AWAITING_CONFIRMATION' :
      phases.includes(row.confirmed) && row.reason === null);
  }
  function statistics(rows) {
    const runs = [];
    for (const {confirmed} of rows) {
      if (runs.at(-1)?.phase === confirmed) runs.at(-1).length++;
      else runs.push({phase:confirmed, length:1});
    }
    const stats = {};
    for (const phase of phases) {
      const lengths = runs.slice(1,-1).filter(run => run.phase === phase).map(run => run.length).sort((a,b) => a-b);
      const n = lengths.length;
      stats[phase] = Object.freeze({entries:runs.slice(1).filter(run => run.phase === phase).length,
        samples:n, mean:n ? lengths.reduce((a,b) => a+b, 0)/n : null,
        median:n ? (lengths[Math.floor((n-1)/2)] + lengths[Math.floor(n/2)])/2 : null});
    }
    return Object.freeze(stats);
  }
  function parse(doc) {
    if (!exact(doc,['schema','rule_version','as_of_month','months']) || doc.schema !== 'economy-history-card/1-draft' ||
        typeof doc.rule_version !== 'string' || !doc.rule_version.trim() || !Array.isArray(doc.months) ||
        !doc.months.length || doc.months.length > 480 || doc.months.at(-1)?.month !== doc.as_of_month) return null;
    let previous = null;
    const months = [];
    for (const row of doc.months) {
      if (!validRow(row)) return null;
      const ordinal = Number(row.month.slice(0,4))*12 + Number(row.month.slice(5));
      if (previous !== null && ordinal !== previous+1) return null;
      previous = ordinal;
      months.push(Object.freeze({...row}));
    }
    const valid = months.filter(row => row.confirmed !== null).length;
    const forty_years = Object.freeze({months_present:months.length, months_valid:valid,
      phases:valid === 480 ? statistics(months) : null});
    return Object.freeze({...doc, months:Object.freeze(months), forty_years});
  }
  return {parse};
});
