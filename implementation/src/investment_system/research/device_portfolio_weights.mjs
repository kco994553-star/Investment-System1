// Pure, device-memory calculation over DeviceActual.ramView and an already validated pack.
const axes = ['total', 'q', 'g', 'v'];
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

export function devicePortfolioWeights({ram, identityCompanies, pack, evaluationDay, generationId}) {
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
