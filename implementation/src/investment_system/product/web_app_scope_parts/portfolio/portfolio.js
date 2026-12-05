(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).portfolio = api;
})(globalThis, function () {
  'use strict';
  // Bind the existing device validators and RAM calculators when the advisory screen integrates this part.
  const axes = ['total', 'q', 'g', 'v'];
  const no = reason => ({state: 'NOT_AVAILABLE', reason});
  const displayTypes = new Set(['growth', 'value', 'dividend', 'quality', 'cyclical', 'defensive', 'leader', 'theme']);
  const typeVersion = 'company-display-type/2026-12-05.3';

  function axisResult(item, missingReason) {
    if (missingReason || !item) return {value: null, n: 0, reason: missingReason || 'COMPARISON_PENDING'};
    if (!Number.isSafeInteger(item.n) || item.n < 0) return {value: null, n: 0, reason: 'COMPARISON_UNAVAILABLE'};
    const n = item.n;
    if (['TYPE_UNCONFIRMED', 'PRIVATE_ONLY', 'COMPARISON_PENDING', 'CLASSIFICATION_UNAVAILABLE'].includes(item.reason))
      return {value: null, n, reason: item.reason};
    if (n < 5) return {value: null, n, reason: 'PEER_COUNT_LT_5'};
    if (item.reason != null || !Number.isFinite(item.value)) return {value: null, n, reason: 'COMPARISON_UNAVAILABLE'};
    return {value: item.value, n, reason: null};
  }

  function peerScores(group, missingReason) {
    return Object.fromEntries(axes.map(axis => [axis, axisResult(group?.axes?.[axis], missingReason)]));
  }

  function classificationScores(group, field, expected) {
    if (!expected) return peerScores(null, 'CLASSIFICATION_UNAVAILABLE');
    if (group && group[field] !== expected) return peerScores(null, 'CLASSIFICATION_MISMATCH');
    return peerScores(group);
  }

  function comparisonsFor(holding, comparisons, evaluationDay, generationId) {
    const current = comparisons?.evaluation_day === evaluationDay && comparisons.generation_id === generationId;
    const entry = current && holding.company_id && Object.hasOwn(comparisons.companies ?? {}, holding.company_id)
      ? comparisons.companies[holding.company_id] : null;
    const typed = comparisons?.type_version === typeVersion ? entry : null;
    return {
      same_type: peerScores(typed, typed && !displayTypes.has(typed.confirmed_type) ? 'TYPE_UNCONFIRMED' : null),
      market: peerScores(entry?.market, entry?.market && entry.market.population_id !== 'operating' ? 'POPULATION_MISMATCH' : null),
      sector: classificationScores(entry?.sector, 'sector_id', holding.sector_id),
      industry: classificationScores(entry?.industry, 'industry_id', holding.industry_id),
    };
  }

  // view.account is an already authorized, selected in-memory holdings document.
  // No document, quantity, purchase cost or quote is returned to the screen.
  async function load(view) {
    try {
      if (view?.account === null) return no('NO_ACTUAL');
      const {account, catalog, market, deviceActual, deviceMarket, now} = view;
      if (account?.schema !== 'account-actual-holdings/1' || account.ownership !== 'USER_ACCOUNT_PRIVATE' ||
          account.owner?.role !== 'USER' || account.owner.storage !== account.ownership ||
          Object.keys(account.owner).length !== 2 || !/^[0-9a-f]{64}$/.test(account.rows_sha256)) return no('INVALID_ACCOUNT');
      const {rows_sha256, ...source} = account;
      const snapshot = deviceActual.validate({...source, schema: 'device-actual-holdings/1', ownership: 'USER_DEVICE_ONLY',
        owner: {role: 'USER', storage: 'USER_DEVICE_ONLY'}}, catalog, {now});
      const bytes = new TextEncoder().encode(deviceMarket.canonical(snapshot.themes));
      const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      if (Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('') !== rows_sha256)
        return no('ROWS_HASH_MISMATCH');
      const actual = deviceMarket.valuation(snapshot, catalog, market, {now, ramOverlay: true});
      const byRef = new Map(catalog.instruments.map(i => [deviceMarket.canonical(i.security_reference), i.ticker]));
      const rows = actual.rows.map(row => {
        const ticker = byRef.get(deviceMarket.canonical(row.security_reference));
        if (typeof ticker !== 'string' || !ticker.trim()) throw new Error('Invalid catalog ticker');
        return {ticker, weight: row.weight};
      });
      const base = {state: actual.state, reason: actual.reason, effective_at: snapshot.effective_at,
        available_at: snapshot.available_at, stale: actual.stale, currency: actual.currency,
        denominator: actual.state === 'AVAILABLE' ? actual.total : null, holdings: rows};
      if (actual.state !== 'AVAILABLE') return {...base, analysis: no(actual.reason)};
      return {...base, analysis: analyze(view, actual, rows)};
    } catch {
      return no('INPUT_UNAVAILABLE');
    }
  }

  function analyze(view, actual, rows) {
    try {
      const {pack, evaluationDay, generationId, identityCompanies, devicePortfolioWeights} = view;
      if (pack?.schema !== 'screen-population-pack/2' || !['SYNTHETIC', 'OWNER_PRIVATE'].includes(pack.data_kind))
        return no('OPERATING_PACK_MISMATCH');
      // The four score columns and classification statuses used by #658 have the same definitions in v2.
      const table = {schema: 'screen-population-pack/1', population_id: pack.population_id, rank_source: pack.rank_source,
        generation_id: pack.generation_id, evaluation_day: pack.evaluation_day, companies: pack.companies};
      const result = devicePortfolioWeights({ram: {state: actual.state, stale: actual.stale, rows},
        identityCompanies, pack: table, evaluationDay, generationId});
      if (result.state !== 'AVAILABLE') return result;
      for (const sector of result.sectors) for (const industry of sector.industries) {
        for (const holding of industry.holdings) {
          Object.assign(holding, comparisonsFor(holding, view.comparisons, evaluationDay, generationId));
        }
      }
      return result;
    } catch {
      return no('OPERATING_INPUT_UNAVAILABLE');
    }
  }
  return Object.freeze({load});
});
