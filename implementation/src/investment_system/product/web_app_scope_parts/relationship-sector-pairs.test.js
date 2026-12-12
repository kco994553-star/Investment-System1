const assert = require('node:assert/strict');
const {load, sectorPairs} = require('./relationship-view');
async function run() {
  const nodes = Array.from({length: 44}, (_, i) =>
    ({id: String(i), kind: 'issuer', resolution: 'confirmed', label: 'fixture ' + i}));
  const centers = nodes.map(n => ({companyId: 'C' + n.id, nodeId: n.id,
    collectionState: 'REVIEWED', evidenceState: 'FACT'}));
  const edge = (from, to, kind = 'supplier_customer') => ({id: from + '/' + to, from, to, kind,
    status: 'FACT', publicAllowed: true, sortValue: null, documentDate: '2026-12-01'});
  const edges = nodes.slice(1).map(n => edge('0', n.id));
  edges.push(edge('1','0'), edge('2','1','competitor'));
  nodes[43].resolution = 'unresolved';
  const input = {schema: 'public-relationship-summary/1', nodes, centers, edges};
  const sectors = new Map(centers.map(c => [c.companyId, 'B']));
  sectors.set('C0','A');
  sectors.set('C2','A');
  sectors.delete('C42');
  const doc = await load({readPublicRelationships: () => input});
  assert.deepEqual(sectorPairs(doc, sectors), {pairs: [
    {fromSector:'A', toSector:'A', count:1}, {fromSector:'A', toSector:'B', count:40},
    {fromSector:'B', toSector:'A', count:1}], unclassified:2});
  assert.deepEqual(sectorPairs(doc,new Map()), {pairs:[],unclassified:44});
  assert.equal(sectorPairs({}, sectors), null);
  assert.equal(sectorPairs(doc, null), null);
  edges[0].status = 'UNCONFIRMED';
  assert.equal(await load({readPublicRelationships: () => input}), null);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
