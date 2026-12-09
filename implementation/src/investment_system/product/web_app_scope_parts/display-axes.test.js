const assert = require('node:assert/strict');
const test = require('node:test');
const {load} = require('./display-axes.js');
const pack = require('../../research/data/operating-display-axes.json');
const [id] = Object.keys(pack.records);
test('one public read serves concurrent callers and preserves the dated fields', async () => {
  let calls = 0;
  const view = {fetch: async (url, options) => {
    calls++;
    assert.equal(url, 'operating-display-axes.json');
    assert.equal(options.credentials, 'omit');
    return {ok: true, json: async () => structuredClone(pack)};
  }};
  const [a, b] = await Promise.all([load(view), load(view)]);
  assert.equal(a, b);
  assert.equal(calls, 1);
  assert.equal(a.state, 'ready');
  assert.equal(a.asOf, pack.as_of);
  assert.deepEqual(a.get(id), pack.records[id]);
  assert.equal(a.get('unknown'), null);
});
test('missing file, malformed row and unknown tag fail the entire projection', async () => {
  for (const edit of [null, row => {row.extra = 0;}, row => {row.tags.push('unknown');}]) {
    const doc = structuredClone(pack);
    if (edit) edit(doc.records[id]);
    const result = await load({fetch: async () => ({ok: !!edit, json: async () => doc})});
    assert.equal(result.state, 'failed');
    assert.equal(result.get(id), null);
  }
});
