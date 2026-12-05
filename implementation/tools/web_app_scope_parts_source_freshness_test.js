'use strict';
const assert = require('node:assert/strict');
const { label } = require('../src/investment_system/product/web_app_scope_parts/source-freshness.js');
const document = { createElement: tag => ({ tag, dataset: {} }) };
const stale = label(document, 'STALE');
assert.equal(stale.tag, 'span');
assert.equal(stale.textContent, '갱신 지연');
assert.equal(stale.dataset.sourceFreshness, 'STALE');
for (const state of ['LIVE', 'NOT_AVAILABLE', undefined]) assert.equal(label(document, state), null);
