const assert = require('node:assert/strict');
const {company,companies,index,order} = require('./operating-view');
const p = require('./private-pack-synthetic').syntheticPack().sections.operating_pack;
const row = company(p,'SYN006');
assert.deepEqual(row.ranks.industry,{rank:null,n:null,reason:'CLASSIFICATION_UNAVAILABLE'});
assert.deepEqual(row.returns.today,{value:'0',reason:null});
assert.equal(row.sectorModel.total.value,null);
assert.equal(company(p,'absent'),null);
assert.deepEqual(index(p,'market',null).days.map(d=>d.level),['100','101']);
assert.equal(index(p,'sector','SYN-SECTOR-A').days.length,1);
assert.deepEqual(order(p,'private_rank_market','asc'),p.companies.rows.map(r=>r[0]));
assert.equal(order(p,'momentum_6m','asc')[0],'SYN006');
const bad = structuredClone(p);
bad.sort_orders.orders[0][0]=1;
assert.deepEqual(order(bad,'private_rank_market','asc'),[]);
assert.equal(company({...p,population_id:'candidate'},'SYN001'),null);

const missing = company(p, 'SYN005');
assert.deepEqual(missing.scores, {
  total: {value: null, reason: 'AXIS_MISSING'}, q: {value: '44', reason: null},
  g: {value: '54', reason: null}, v: {value: null, reason: 'INPUT_UNAVAILABLE'}
});
assert.notDeepEqual(missing.scores, missing.sectorModel);
const reversed = structuredClone(p);
reversed.companies.columns.reverse();
reversed.companies.rows.forEach(r => r.reverse());
reversed.companies.rows[0][reversed.companies.columns.indexOf('q')] = '0';
assert.deepEqual(company(reversed, 'SYN001').scores.q, {value: '0', reason: null});

const pageIds = ['SYN006','SYN005','SYN001'];
assert.deepEqual(companies(p,pageIds),pageIds.map(id => company(p,id)));
assert.deepEqual(companies(p,[]),[]);
assert.equal(companies(p,['SYN001','absent']),null);
assert.equal(companies(p,['SYN001','SYN001']),null);
const duplicate = structuredClone(p);
duplicate.companies.rows.push(duplicate.companies.rows[0]);
assert.equal(companies(duplicate,pageIds),null);
assert.deepEqual(company(duplicate,'SYN006'),row);

const laterPage = structuredClone(p);
const idColumn = laterPage.companies.columns.indexOf('company_id');
laterPage.companies.rows = Array.from({length: 22}, (_, i) => {
  const fixtureRow = [...p.companies.rows[0]];
  fixtureRow[idColumn] = 'fixture-' + i;
  return fixtureRow;
});
const sequence = laterPage.companies.rows.map((_, i) => i);
laterPage.sort_orders = {by_field: {total: {desc: 0}}, orders: [sequence]};
assert.equal(order(laterPage, 'total', 'desc').length, 22);
laterPage.companies.rows[21][idColumn] = laterPage.companies.rows[20][idColumn];
assert.deepEqual(order(laterPage, 'total', 'desc'), []);
