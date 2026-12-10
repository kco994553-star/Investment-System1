// Reads an already validated, in-memory operating pack. Never fetches or retains it.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).operatingView = api;
})(globalThis, function () {
  'use strict';
  const ranks = {market:'private_rank_market', sector:'private_rank_sector', industry:'private_rank_industry', sectorModel:'sector_model_rank'};
  function operating(pack) {
    return pack?.schema === 'screen-population-pack/2' && pack.population_id === 'operating' &&
      ['SYNTHETIC','OWNER_PRIVATE'].includes(pack.data_kind);
  }
  function records(table, required) {
    if (!Array.isArray(table?.columns) || !Array.isArray(table.rows) ||
        new Set(table.columns).size !== table.columns.length || !required.every(k => table.columns.includes(k))) return null;
    if (!table.rows.every(r => Array.isArray(r) && r.length === table.columns.length)) return null;
    const positions = required.map(key => table.columns.indexOf(key));
    return table.rows.map(row => Object.fromEntries(required.map((key, i) => [key, row[positions[i]]])));
  }
  const axes = ['total','q','g','v'];
  const companyFields = ['company_id','momentum_6m','daily_return_pct','null_reasons', ...axes, ...Object.values(ranks),
    ...Object.values(ranks).map(k => k+'_n'), ...axes.map(k => 'sector_model_'+k)];
  function companyResult(pack, row) {
    const reason = key => row.null_reasons[key] ?? null;
    const cell = key => ({value:row[key], reason:reason(key)});
    return {day:pack.evaluation_day, ranks:Object.fromEntries(Object.entries(ranks).map(([k,f]) =>
      [k,{rank:row[f], n:row[f+'_n'], reason:reason(f)}])), returns:{m6:cell('momentum_6m'), today:cell('daily_return_pct')},
      scores:Object.fromEntries(axes.map(k => [k,cell(k)])),
      sectorModel:Object.fromEntries(axes.map(k => [k,cell('sector_model_'+k)]))};
  }
  // One ordered page from the supplied pack. A missing or ambiguous requested ID invalidates the page.
  function companies(pack, ids) {
    if (!operating(pack) || !Array.isArray(ids) || new Set(ids).size !== ids.length) return null;
    const rows = records(pack.companies, companyFields);
    if (!rows) return null;
    const wanted = new Set(ids);
    const found = new Map();
    for (const row of rows) {
      if (!wanted.has(row.company_id)) continue;
      if (found.has(row.company_id) || !row.null_reasons) return null;
      found.set(row.company_id, companyResult(pack, row));
    }
    if (found.size !== wanted.size) return null;
    return ids.map(id => found.get(id));
  }
  function company(pack, id) {
    return companies(pack, [id])?.[0] ?? null;
  }
  function index(pack, scope, scopeId) {
    if (!operating(pack) || !['market','sector','industry'].includes(scope) ||
        (scope === 'market' ? scopeId !== null : typeof scopeId !== 'string' || !scopeId)) return null;
    const g = pack.group_index;
    const rows = records(g, ['scope','scope_id','day','level','daily_return_pct','up_count','evaluable_count','member_count','ma5','ma20']);
    if (!rows) return null;
    const days = rows.filter(r => r.scope === scope && r.scope_id === (scopeId ?? '*')).map(r =>
      ({day:r.day, level:r.level, change:r.daily_return_pct, up:r.up_count, evaluable:r.evaluable_count, members:r.member_count, ma5:r.ma5, ma20:r.ma20}));
    days.sort((a,b) => a.day.localeCompare(b.day));
    return {label:g.display_label, reason:g.null_reason ?? null, days};
  }
  function order(pack, key, dir) {
    if (!operating(pack) || !['asc','desc'].includes(dir)) return [];
    const sort = pack.sort_orders, rows = records(pack.companies,['company_id']);
    const i = sort?.by_field?.[key]?.[dir], indices = Number.isInteger(i) && sort.orders?.[i];
    if (!rows || !Array.isArray(indices) || indices.length !== rows.length || new Set(indices).size !== rows.length ||
        !indices.every(n => Number.isInteger(n) && n >= 0 && n < rows.length)) return [];
    const ids = indices.map(n => rows[n].company_id);
    return new Set(ids).size === ids.length ? ids : [];
  }
  return Object.freeze({company,companies,index,order});
});
