// Reader for the public summary supplied by Main. No private graph is accepted.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).relationshipView = api;
})(globalThis, function () {
  'use strict';
  const kinds = ['ownership_5pct','subsidiary','manager_holding','supplier_customer','competitor'];
  const states = ['NOT_COLLECTED','PARTIAL','REVIEWED','UNAVAILABLE'];
  const text = s => typeof s === 'string' && s.trim().length > 0;
  const keys = (obj, names) => obj && Object.keys(obj).length === names.length && names.every(k => Object.hasOwn(obj,k));
  const byText = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  const cache = new WeakMap(), accepted = new WeakMap();
  function parse(input) {
    if (!keys(input,['schema','nodes','edges','centers']) || input.schema !== 'public-relationship-summary/1' ||
        ![input.nodes,input.edges,input.centers].every(Array.isArray)) return null;
    const nodes = new Map(), centers = new Map(), ids = new Set(), edges = [];
    for (const n of input.nodes) {
      if (!keys(n,['id','label','kind','resolution']) || ![n.id,n.label,n.kind,n.resolution].every(text) || nodes.has(n.id)) return null;
      nodes.set(n.id,Object.freeze({...n}));
    }
    for (const c of input.centers) {
      if (!keys(c,['companyId','nodeId','collectionState','evidenceState']) || !text(c.companyId) ||
          !nodes.has(c.nodeId) || centers.has(c.companyId) || !states.includes(c.collectionState) ||
          !['FACT','PARTIAL','NO_EVIDENCE','UNAVAILABLE','NOT_COLLECTED'].includes(c.evidenceState)) return null;
      centers.set(c.companyId,{...c});
      const node = nodes.get(c.nodeId);
      if (node.kind === 'issuer' && node.resolution === 'confirmed') {
        nodes.set(c.nodeId, Object.freeze({...node, companyId: c.companyId}));
      }
    }
    const bridges = new Set([...centers.values()].map(c => c.nodeId));
    if (bridges.size !== centers.size) return null;
    for (const e of input.edges) {
      if (!keys(e,['id','from','to','kind','status','publicAllowed','sortValue','documentDate']) || !text(e.id) ||
          ids.has(e.id) || !nodes.has(e.from) || !nodes.has(e.to) || !kinds.includes(e.kind) ||
          e.status !== 'FACT' || e.publicAllowed !== true || !(e.sortValue === null || Number.isFinite(e.sortValue)) ||
          !/^\d{4}-\d\d-\d\d$/.test(e.documentDate) || new Date(e.documentDate).toISOString().slice(0,10) !== e.documentDate) return null;
      ids.add(e.id);
      edges.push(Object.freeze({...e}));
    }
    const doc = Object.freeze({schema:input.schema});
    accepted.set(doc,{nodes,centers,bridges,edges});
    return doc;
  }
  function load(view) {
    if (typeof view?.readPublicRelationships !== 'function') return Promise.resolve(null);
    if (!cache.has(view)) cache.set(view, Promise.resolve().then(() => view.readPublicRelationships()).then(parse).catch(() => null));
    return cache.get(view);
  }
  function compare(a,b) {
    return Number(a.sortValue === null)-Number(b.sortValue === null) || b.sortValue-a.sortValue ||
      byText(b.documentDate,a.documentDate) || byText(a.id,b.id);
  }
  function around(doc,companyId,depth) {
    const data = accepted.get(doc), center = data?.centers.get(companyId);
    if (!center || ![1,2].includes(depth)) return null;
    const selected = new Set([center.nodeId]), visited = new Set(selected), used = new Set(), edges = [];
    const truncated = Object.fromEntries(kinds.map(k => [k,0]));
    let frontier = new Set(selected);
    for (let d=0; d<depth; d++) {
      const origins = new Set([...frontier].filter(id => selected.has(id)));
      const next = new Set(), groups = kinds.map(() => []);
      for (const e of data.edges) {
        if (used.has(e.id) || !(frontier.has(e.from) || frontier.has(e.to))) continue;
        used.add(e.id);
        groups[kinds.indexOf(e.kind)].push(e);
        for (const id of [e.from,e.to]) {
          const n = data.nodes.get(id);
          if (!visited.has(id) && data.bridges.has(id) && n.kind === 'issuer' && n.resolution === 'confirmed') next.add(id);
          visited.add(id);
        }
      }
      groups.forEach(g => g.sort(compare));
      for (let i=0; i<Math.max(...groups.map(g=>g.length)); i++) for (const g of groups) {
        const e=g[i];
        if (!e) continue;
        const added = new Set([e.from,e.to].filter(id=>!selected.has(id))).size;
        if (!(origins.has(e.from)||origins.has(e.to)) || selected.size+added>40) { truncated[e.kind]++; continue; }
        selected.add(e.from); selected.add(e.to); edges.push(e);
      }
      frontier=next;
    }
    return {centerId:center.nodeId, collectionState:center.collectionState, evidenceState:center.evidenceState,
      nodes:[...selected].sort(byText).map(id=>data.nodes.get(id)), edges, unresolved:0, truncated};
  }
  // Count public supplier-to-customer facts across the whole accepted graph.
  function sectorPairs(doc, sectorByCompany) {
    const data = accepted.get(doc);
    if (!data || !(sectorByCompany instanceof Map)) return null;
    const counts = new Map();
    let unclassified = 0;
    for (const edge of data.edges) {
      if (edge.kind !== 'supplier_customer') continue;
      const supplier = data.nodes.get(edge.from).companyId;
      const customer = data.nodes.get(edge.to).companyId;
      const fromSector = supplier && sectorByCompany.get(supplier);
      const toSector = customer && sectorByCompany.get(customer);
      if (!text(fromSector) || !text(toSector)) {
        unclassified++;
        continue;
      }
      if (!counts.has(fromSector)) counts.set(fromSector, new Map());
      const destinations = counts.get(fromSector);
      destinations.set(toSector, (destinations.get(toSector) || 0) + 1);
    }
    const pairs = [];
    for (const [fromSector, destinations] of counts) {
      for (const [toSector, count] of destinations) pairs.push({fromSector, toSector, count});
    }
    pairs.sort((a,b) => byText(a.fromSector,b.fromSector) || byText(a.toSector,b.toSector));
    return {pairs, unclassified};
  }
  return Object.freeze({load,around,sectorPairs});
});
