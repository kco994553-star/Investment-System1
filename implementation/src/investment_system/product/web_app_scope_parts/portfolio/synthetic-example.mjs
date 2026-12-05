// Test-only private account and market stand-ins. Nothing in this example is fetched or persisted.
import {createHash} from 'node:crypto';
import deviceActual from '../../web_assets/device-actual.js';
import deviceMarket from '../../web_assets/device-market.js';
import {devicePortfolioWeights} from '../../../research/device_portfolio_weights.mjs';

export function example() {
  const day = '2026-01-02', now = day + 'T12:00:00Z';
  const catalog = {schema: 'DEVICE_ACTUAL_CATALOG/1', target_root_version: 'synthetic', identity_map_version: 'synthetic',
    target_root_sha256: 'a'.repeat(64), identity_map_sha256: 'b'.repeat(64), total_units: 10000,
    themes: [{theme_id: 'test', target_units: 10000}], instruments: []};
  const columns = ['company_id', 'display_name', 'is_operating', 'sector_id', 'industry_id', 'classification_status',
    'total', 'q', 'g', 'v'];
  const pack = {schema: 'screen-population-pack/2', data_kind: 'SYNTHETIC', generation_id: 'test-only',
    evaluation_day: day, population_id: 'operating', rank_source: 'kis-qgv/2', companies: {columns, rows: []}};
  const holdings = [], quotes = [], identityCompanies = [];
  for (const [i, currency] of ['USD', 'KRW'].entries()) {
    const ticker = 'TEST' + i, security_reference = {scheme: 'SYNTHETIC', value: ticker};
    catalog.instruments.push({security_reference, ticker, currency, theme_id: 'test', target_units: 5000});
    holdings.push({security_reference, currency, quantity: '1', average_cost: '1'});
    quotes.push({security_reference, currency, price: '10', source: 'MANUAL', available_at: now, as_of: now});
    const id = 'test:' + i;
    identityCompanies.push({company_id: id, ticker});
    pack.companies.rows.push([id, ticker, true, 's', 'i', 'assigned', String(10 + i * 30), '2', '3', '4']);
  }
  const account = {schema: 'account-actual-holdings/1', kind: 'ACTUAL', ownership: 'USER_ACCOUNT_PRIVATE',
    owner: {role: 'USER', storage: 'USER_ACCOUNT_PRIVATE'}, version: 1, available_at: now, effective_at: now,
    target_root_sha256: catalog.target_root_sha256, target_root_version: catalog.target_root_version,
    identity_map_sha256: catalog.identity_map_sha256, identity_map_version: catalog.identity_map_version,
    themes: [{theme_id: 'test', holdings}]};
  account.rows_sha256 = createHash('sha256').update(deviceMarket.canonical(account.themes)).digest('hex');
  const market = deviceMarket.makeMarket(catalog, quotes, [{currency: 'USD', rate: '2', available_at: now,
    as_of: now, source: 'MANUAL'}], null, now);
  return {account, catalog, market, now, pack, evaluationDay: day, generationId: pack.generation_id,
    identityCompanies, deviceActual, deviceMarket, devicePortfolioWeights, comparisons: {
      evaluation_day: day, generation_id: pack.generation_id, type_version: 'company-display-type/2026-12-05.3',
      companies: {'test:0': {confirmed_type: 'quality', axes: {total: {n: 5, value: 25}},
        market: {population_id: 'operating', axes: {total: {n: 15, value: 36}}},
        sector: {sector_id: 's', axes: {total: {n: 8, value: 30}}},
        industry: {industry_id: 'i', axes: {total: {n: 5, value: 20}}}}}}};
}
