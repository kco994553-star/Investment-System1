'use strict';
const assert = require('node:assert/strict');
const {parse} = require('./monthly-warning-card');
const sample = require('../../../../tests/fixtures/monthly_warning_card_synthetic.json');
function change(edit) {
  const input = structuredClone(sample);
  edit(input, input.indicators[0]);
  return parse(input);
}
const doc = parse(sample);
assert.equal(doc.indicators.length, 10);
assert.equal(doc.months.length, 24);
assert.ok(Object.isFrozen(doc.indicators[0].history[0]));
assert.notEqual(doc.indicators[0].history[0], sample.indicators[0].history[0]);
for (const edit of [
  d => d.months.splice(3,1), d => d.months.reverse(), d => d.months.fill('2025-03'),
  d => d.indicators.reverse(), (_,r) => r.history.pop(), (_,r) => r.history[0].cutoff = '2024-01-30T00:00:00Z',
  (_,r) => r.history[0].phase = 'MISSING', (_,r) => r.current_run_months++,
  (_,r) => r.run_is_lower_bound = true, (_,r) => r.history[0].source_hash = null,
  d => d.indicators[3].current_run_months = 0, d => d.private_values = [],
]) assert.equal(change(edit), null);
assert.ok(change(d => d.indicators[3].history.at(-1).reason = 'NEW_REASON'));
