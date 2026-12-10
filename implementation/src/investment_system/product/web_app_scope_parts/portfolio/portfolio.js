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

  // Browser copy of the device-portfolio-weights/1 RAM calculation.
  const required = ['company_id', 'display_name', 'is_operating', 'sector_id', 'industry_id',
    'classification_status', ...axes];

  function unavailable(reason) {
    return {state: 'NOT_AVAILABLE', reason};
  }

  function identifier(value) {
    return typeof value === 'string' && value.trim().length > 0;
  }

  function score(value) {
    if (value === null) return null;
    if (typeof value !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
      throw new TypeError('Invalid operating score');
    }
    return Number(value);
  }

  function companyIndex(table) {
    const {columns, rows} = table;
    if (new Set(columns).size !== columns.length || !required.every(key => columns.includes(key))) {
      throw new TypeError('Invalid operating columns');
    }
    const indexes = required.map(key => columns.indexOf(key));
    const companies = new Map();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== columns.length) throw new TypeError('Invalid operating row');
      const item = Object.fromEntries(required.map((key, i) => [key, row[indexes[i]]]));
      if (item.is_operating !== true || !identifier(item.company_id) || companies.has(item.company_id)) {
        throw new TypeError('Invalid operating company identity');
      }
      const sector = item.sector_id, industry = item.industry_id, status = item.classification_status;
      const valid = (status === 'assigned' && identifier(sector) && identifier(industry))
        || (status === 'sector_only' && identifier(sector) && industry === null)
        || (['unclassified', 'conflict', 'outside'].includes(status) && sector === null && industry === null);
      if (!valid) throw new TypeError('Invalid operating classification');
      companies.set(item.company_id, {...item, scores: Object.fromEntries(axes.map(key => [key, score(item[key])]))});
    }
    return companies;
  }

  function summarize(positions) {
    const weight = positions.reduce((sum, row) => sum + row.weight, 0);
    const scores = {};
    for (const axis of axes) {
      let weighted = 0, coveredWeight = 0, missingWeight = 0;
      for (const row of positions) {
        const value = row.scores[axis];
        if (value === null) missingWeight += row.weight;
        else {
          weighted += row.weight * value;
          coveredWeight += row.weight;
        }
      }
      scores[axis] = {
        value: missingWeight === 0 && coveredWeight > 0 ? weighted / coveredWeight : null,
        covered_weight: coveredWeight, missing_weight: missingWeight,
      };
    }
    return {weight, scores};
  }

  function grouped(rows, key) {
    const groups = new Map();
    for (const row of rows) {
      const id = row[key];
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row);
    }
    return groups;
  }

  function browserPortfolioWeights({ram, identityCompanies, pack, evaluationDay, generationId}) {
    if (ram?.state !== 'AVAILABLE') return unavailable(ram?.reason ?? 'NO_ACTUAL');
    if (pack?.schema !== 'screen-population-pack/1' || pack.population_id !== 'operating'
        || pack.rank_source !== 'kis-qgv/2' || !identifier(generationId) || pack.generation_id !== generationId
        || !/^\d{4}-\d{2}-\d{2}$/.test(evaluationDay) || pack.evaluation_day !== evaluationDay) {
      return unavailable('OPERATING_PACK_MISMATCH');
    }
    if (!Array.isArray(ram.rows) || ram.rows.some(row => !row || !identifier(row.ticker)
        || !Number.isFinite(row.weight) || row.weight < 0 || row.weight > 1)
        || Math.abs(ram.rows.reduce((sum, row) => sum + row.weight, 0) - 1) > 1e-10) {
      return unavailable('INVALID_ACTUAL_WEIGHTS');
    }
    const companies = companyIndex(pack.companies);
    const issuersByTicker = new Map();
    for (const {ticker, company_id} of identityCompanies) {
      if (!identifier(ticker) || !identifier(company_id)) throw new TypeError('Invalid identity link');
      if (!issuersByTicker.has(ticker)) issuersByTicker.set(ticker, new Set());
      issuersByTicker.get(ticker).add(company_id);
    }
    const positions = new Map();
    for (const {ticker, weight} of ram.rows) {
      if (weight === 0) continue;
      const ids = issuersByTicker.get(ticker);
      const company = ids?.size === 1 ? companies.get(ids.values().next().value) : undefined;
      const key = company ? 'company:' + company.company_id : 'ticker:' + ticker;
      if (!positions.has(key)) {
        const status = !ids ? 'unmapped' : ids.size > 1 ? 'ambiguous' : 'outside_operating';
        positions.set(key, {
          company_id: company?.company_id ?? null, label: company?.display_name ?? ticker,
          sector_id: company?.sector_id ?? null, industry_id: company?.industry_id ?? null,
          status: company?.classification_status ?? status, weight: 0,
          scores: company?.scores ?? Object.fromEntries(axes.map(axis => [axis, null])),
        });
      }
      positions.get(key).weight += weight;
    }
    const rows = [...positions.values()];
    const sectors = Array.from(grouped(rows, 'sector_id'), ([sector_id, members]) => ({
      sector_id, ...summarize(members),
      industries: Array.from(grouped(members, 'industry_id'), ([industry_id, holdings]) => ({
        industry_id, ...summarize(holdings), holdings,
      })),
    }));
    return {
      schema: 'device-portfolio-weights/1', state: 'AVAILABLE', evaluation_day: evaluationDay,
      generation_id: generationId, quote_as_of: ram.quote_as_of ?? null, stale: ram.stale === true,
      quote_unconfirmed: ram.quote_unconfirmed ?? null, ...summarize(rows), sectors,
    };
  }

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
      const {pack, evaluationDay, generationId, identityCompanies, devicePortfolioWeights = browserPortfolioWeights} = view;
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
  return Object.freeze({load, devicePortfolioWeights: browserPortfolioWeights});
});
