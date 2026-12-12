const assert = require('node:assert/strict');
const {parse} = require('./economy-history-card');
const doc = require('./fixtures/economy_history_synthetic.json');
const result = parse(doc);
assert.deepEqual(result.forty_years.phases['확장'], {entries:2,samples:2,mean:3,median:3});
assert.deepEqual(result.forty_years.phases['침체'], {entries:1,samples:0,mean:null,median:null});
assert.ok(Object.isFrozen(result.months[0]));
const first = doc.months[0];
const short = months => ({...doc, months, as_of_month:months.at(-1)?.month});
const missing = {...first, level:null,direction:null,provisional:null,confirmed:null,stage:null,receipt_sha256:null,reason:'NO_PUBLIC_VINTAGE'};
assert.deepEqual(parse({...doc,months:[missing,...doc.months.slice(1)]}).forty_years,
  {months_present:480,months_valid:479,phases:null});
assert.equal(parse(short([first])).forty_years.phases, null);
for (const months of [[first,first],[doc.months[1],first],[first,doc.months[2]],[],[...doc.months,first],
  [{...first,receipt_sha256:null}],[{...first,provisional:'확장'}]]) assert.equal(parse(short(months)),null);
assert.equal(parse({...doc,as_of_month:'2025-12'}),null);
