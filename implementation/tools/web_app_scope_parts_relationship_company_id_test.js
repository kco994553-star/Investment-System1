'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const part = require('../src/investment_system/product/web_app_scope_parts/relationship-view.js');

test('only confirmed issuers with a unique public center mapping expose a company ID', async () => {
  const nodes = [
    ['center', 'issuer', 'confirmed'], ['peer', 'issuer', 'confirmed'],
    ['unmapped', 'issuer', 'confirmed'], ['pending', 'issuer', 'unresolved'],
    ['outside', 'holder', 'confirmed']
  ].map(([id, kind, resolution]) => ({id, label: id, kind, resolution}));
  const centers = nodes.filter(n => n.id !== 'unmapped').map(n => ({
    companyId: 'company-' + n.id, nodeId: n.id, collectionState: 'REVIEWED', evidenceState: 'FACT'
  }));
  const edges = nodes.slice(1).map(n => ({
    id: 'edge-' + n.id, from: 'center', to: n.id, kind: 'competitor', status: 'FACT',
    publicAllowed: true, sortValue: null, documentDate: '2026-12-11'
  }));
  const summary = {schema: 'public-relationship-summary/1', nodes, centers, edges};
  const load = input => part.load({readPublicRelationships: () => input});
  const doc = await load(summary);
  for (const depth of [1, 2]) {
    const result = part.around(doc, 'company-center', depth);
    assert.deepEqual(result.nodes.map(n => [n.id, n.companyId]), [
      ['center', 'company-center'], ['outside', undefined], ['peer', 'company-peer'],
      ['pending', undefined], ['unmapped', undefined]
    ]);
  }
  assert.ok(nodes.every(n => !Object.hasOwn(n, 'companyId')));
  assert.equal(await load({...summary, centers: [...centers, {...centers[0], companyId: 'duplicate'}]}), null);
});
