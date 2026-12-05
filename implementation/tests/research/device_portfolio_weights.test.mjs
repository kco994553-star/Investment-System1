import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {devicePortfolioWeights} from '../../src/investment_system/research/device_portfolio_weights.mjs';

const fixture = JSON.parse(readFileSync(new URL('../../docs/research/screen_phase0/examples/operating.json', import.meta.url)));
function inputs(weights = [['ONE', .25], ['TWO', .5], ['NINE', .25]]) {
  return {
    ram: {state: 'AVAILABLE', rows: weights.map(([ticker, weight]) => ({ticker, weight})),
      total: 123456, stale: true, quote_unconfirmed: 1, quote_as_of: '2099-01-08'},
    identityCompanies: [['ONE','EX-01'], ['ONE-B','EX-01'], ['TWO','EX-02'], ['NINE','EX-09'],
      ['TEN','EX-10'], ['OUT','EX-99']].map(([ticker, company_id]) => ({ticker, company_id})),
    pack: structuredClone(fixture), evaluationDay: fixture.evaluation_day, generationId: fixture.generation_id,
  };
}
function change(input, company, field, value) {
  const {columns, rows} = input.pack.companies;
  rows.find(row => row[columns.indexOf('company_id')] === company)[columns.indexOf(field)] = value;
}
test('ACTUAL fractions and weighted scores at all three levels, existing pack shape', () => {
  const input = inputs(), before = structuredClone(input);
  const out = devicePortfolioWeights(input);
  assert.equal(out.weight, 1);
  assert.equal(out.scores.total.value, 35);
  const [a,b] = out.sectors;
  assert.equal(a.weight, .75);
  assert.equal(a.scores.q.value, 12.5/.75);
  assert.equal(a.industries[0].weight, .75);
  assert.deepEqual(a.industries[0].holdings.map(row => row.weight), [.25,.5]);
  assert.equal(b.industries[0].industry_id, null);
  assert.equal(b.industries[0].scores.g.value, 90);
  assert.equal(out.stale, true);
  assert.equal(out.quote_unconfirmed, 1);
  assert.equal(out.quote_as_of, '2099-01-08');
  assert.ok(!JSON.stringify(out).includes('123456'));
  assert.deepEqual(input, before);
});
test('repeat lots and verified share classes aggregate once, zero weight has no effect', () => {
  const out = devicePortfolioWeights(inputs([['ONE',.125],['ONE-B',.625],['ONE',.25],['OUT',0]]));
  assert.equal(out.sectors.length, 1);
  const rows = out.sectors[0].industries[0].holdings;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].company_id, 'EX-01');
  assert.equal(rows[0].weight, 1);
});
test('ambiguous, unknown, and outside issuers keep their full weights', () => {
  const input = inputs([['ONE',.25],['OUT',.25],['?',.25],['TWO',.25]]);
  input.identityCompanies.push({ticker:'ONE',company_id:'EX-99'});
  const out = devicePortfolioWeights(input), unknown = out.sectors.find(group => group.sector_id === null);
  assert.equal(unknown.weight, .75);
  assert.deepEqual(unknown.industries[0].holdings.map(row => row.status), ['ambiguous','outside_operating','unmapped']);
  assert.deepEqual(out.scores.q, {value:null,covered_weight:.25,missing_weight:.75});
});
test('scores use their own coverage, zero is observed, tiny missing fractions count', () => {
  const input = inputs([['ONE', 1-1e-12], ['TWO', 1e-12]]);
  change(input, 'EX-01', 'g', '0');
  change(input, 'EX-02', 'g', '0');
  change(input, 'EX-02', 'v', null);
  change(input, 'EX-02', 'total', null);
  const out = devicePortfolioWeights(input);
  assert.equal(out.scores.g.value, 0);
  assert.equal(out.scores.total.value, null);
  assert.deepEqual(out.scores.v, {value:null,covered_weight:1-1e-12,missing_weight:1e-12});
  assert.ok(out.scores.q.value > 10);
});
test('conflicted classification remains unknown even with a usable Q', () => {
  const input = inputs([['TEN', 1]]);
  change(input, 'EX-10', 'q', '45');
  const out = devicePortfolioWeights(input);
  assert.equal(out.sectors[0].sector_id, null);
  assert.equal(out.sectors[0].scores.q.value, 45);
});
for (const reason of ['NO_ACTUAL','NO_POSITIONS','MISSING_QUOTES','FX_NOT_AVAILABLE','READ_FAILED']) {
  test('unavailable ledger: ' + reason, () => {
    const ram = {state:'NOT_AVAILABLE',reason,rows:[{ticker:'ONE',weight:1}]};
    assert.deepEqual(devicePortfolioWeights({ram}), {state:'NOT_AVAILABLE',reason});
  });
}
for (const weights of [[], [['ONE',.5]], [['ONE',null]], [['ONE',NaN]], [['ONE',-1],['TWO',2]]]) {
  test('unusable weights stay unavailable: ' + JSON.stringify(weights), () => {
    assert.equal(devicePortfolioWeights(inputs(weights)).reason, 'INVALID_ACTUAL_WEIGHTS');
  });
}
test('candidate, date, schema, generation and rank source mismatches fail closed', () => {
  for (const [field,value] of [['population_id','candidate'],['evaluation_day','2099-01-08'],
    ['generation_id','other'],['schema','other'],['rank_source','official']]) {
    const input = inputs();
    input.pack[field] = value;
    assert.equal(devicePortfolioWeights(input).reason, 'OPERATING_PACK_MISMATCH');
  }
});
test('malformed tables cannot silently change a weighted value or group', () => {
  for (const [field,value] of [['q',''],['v','3a'],['sector_id',null],['company_id','EX-02'],['is_operating',false]]) {
    const input = inputs();
    change(input,'EX-01',field,value);
    assert.throws(() => devicePortfolioWeights(input), TypeError);
  }
});
