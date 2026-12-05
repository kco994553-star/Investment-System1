import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// /private/data of the private Worker and its AccountStore Durable Object (ACCOUNT_STORAGE_DESIGN_20261205.md §3, §4, §11.1).
// Synthetic addresses, tokens and bodies only. Addresses are built at run time: no address-shaped literal in the repository.
const OWNER = ['owner', 'example.test'].join('@');
const OTHER = ['someone', 'example.test'].join('@');
globalThis.fetch = async () => { throw new Error('Live network transport is disabled in these tests'); };

const module = await import('../src/index.js');
const { createHandler, AccountStore, HistoryRateLimiter, ACCOUNT_LIMITS, ACCOUNT_STORE_SQL } = module;
const ORIGIN = 'https://kco994553-star.github.io';
const NOW = Date.UTC(2026, 11, 5, 3);
const TOKENINFO = 'https://oauth2.googleapis.com/tokeninfo';
const KINDS = ['favorites', 'recent', 'holdings', 'qgv-settings', 'macro-judgement', 'prompt-copies'];
const hashOf = (value) => createHash('sha256').update(value).digest('hex');

// ---- an in-memory stand-in for the object's SQLite (the statements the class uses, by name), with transactionSync rollback ----
class FakeSql {
  docs = new Map(); budget = null; meta = new Map(); tables = new Set(); log = []; failOn = null;
  constructor() { this.names = new Map(Object.entries(ACCOUNT_STORE_SQL).map(([k, v]) => [v, k])); }
  exec(query, ...p) {
    const name = this.names.get(query);
    assert.ok(name, 'only the class statements run: ' + query);
    this.log.push(name);
    if (this.failOn === name) throw new Error('SQLITE_FULL: database or disk is full');
    const rows = (list) => ({ toArray: () => list.map((r) => ({ ...r })) });
    switch (name) {
      case 'DOCS': case 'BUDGET': case 'META': this.tables.add(name); return rows([]);
      case 'META_INIT': if (!this.meta.has('store_schema')) this.meta.set('store_schema', p[0]); return rows([]);
      case 'META_READ': return rows(this.meta.has('store_schema') ? [{ value: this.meta.get('store_schema') }] : []);
      case 'BUDGET_READ': return rows(this.budget === null ? [] : [{ state: this.budget }]);
      case 'BUDGET_WRITE': this.budget = p[0]; return rows([]);
      case 'INDEX': return rows([...this.docs.values()].map(({ kind, version, updated_at, bytes }) => ({ kind, version, updated_at, bytes })));
      case 'DOC_READ': { const d = this.docs.get(p[0]); return rows(d ? [{ version: d.version, updated_at: d.updated_at, bytes: d.bytes, sha256: d.sha256, body: d.body }] : []); }
      case 'OTHER_BYTES': return rows([{ total: [...this.docs.values()].filter((d) => d.kind !== p[0]).reduce((a, d) => a + d.bytes, 0) }]);
      case 'DOC_WRITE': { const [kind, schema, version, updated_at, bytes, sha256, body] = p; this.docs.set(kind, { kind, schema, version, updated_at, bytes, sha256, body }); return rows([]); }
      default: throw new Error('unknown');
    }
  }
  snapshot() { return { docs: structuredClone(this.docs), budget: this.budget, meta: new Map(this.meta) }; }
  restore(s) { this.docs = s.docs; this.budget = s.budget; this.meta = s.meta; }
  writes() { return this.log.filter((n) => n === 'DOC_WRITE').length; }
}
function fakeStorage(sql = new FakeSql()) {
  return { sql, transactions: 0, transactionSync(fn) {
    this.transactions += 1;
    const before = sql.snapshot();
    try { return fn(); } catch (error) { sql.restore(before); throw error; }
  } };
}

function harness(options = {}) {
  const clock = options.clock ?? { now: NOW };
  const allowed = options.allowed ?? OWNER;
  const storage = options.storage ?? fakeStorage();
  const names = [], stubCalls = [], limiterCalls = [], upstream = [];
  const store = new AccountStore({ storage }, {}, { now: () => clock.now, ...(options.totalBytes ? { totalBytes: options.totalBytes } : {}) });
  const namespace = {
    idFromName(name) { names.push(name); return { name }; },
    get(id) {
      return { fetch: async (input, init) => {
        stubCalls.push({ id: id.name, url: String(input), method: init?.method });
        if (options.stubFetch) return options.stubFetch(input, init);
        return store.fetch(new Request(input, init));
      } };
    },
  };
  // HistoryRateLimiter is a real limiter behind a recorder: account requests must never reach it.
  const limiterStorage = { value: undefined, async get() { return structuredClone(this.value); }, async put(_k, v) { this.value = structuredClone(v); },
    async transaction(cb) { return cb(this); } };
  const limiter = new HistoryRateLimiter({ storage: limiterStorage }, {}, { now: () => clock.now });
  const historyLimiter = {
    idFromName(name) { limiterCalls.push('idFromName'); return name; },
    get() { limiterCalls.push('get'); return { fetch: (i, init) => { limiterCalls.push(new URL(String(i)).pathname); return limiter.fetch(new Request(i, init)); } }; },
  };
  const env = { ALLOWED_EMAIL: allowed, GOOGLE_CLIENT_ID: 'synthetic-client-id', HISTORY_RATE_LIMITER: historyLimiter, ACCOUNT_STORE: namespace, ...options.env };
  if (options.noBinding) delete env.ACCOUNT_STORE;
  const handler = createHandler({ now: () => clock.now, fetch: async (input, init) => {
    const url = String(input);
    upstream.push(url);
    if (url === TOKENINFO) return new Response(JSON.stringify({ aud: env.GOOGLE_CLIENT_ID, email: options.tokenEmail ?? allowed, email_verified: true, expires_in: '3600' }), { headers: { 'Content-Type': 'application/json' } });
    if (options.upstream) return options.upstream(url, init);
    throw new Error('no other upstream in these tests: ' + url);
  // These tests open every kind to exercise the object's checks; the deployed default (holdings closed) has its own test below.
  }, ...(options.deployedDefault ? {} : { accountWriteClosed: [] }) });
  const request = (path, { method = 'GET', headers = {}, body } = {}) => new Request('https://private-worker.example' + path, {
    method, body, headers: { Origin: ORIGIN, Authorization: 'Bearer synthetic-access-token', ...headers },
  });
  const run = (path, init) => handler(request(path, init), env);
  const put = (kind, base, body, init = {}) => run('/private/data/' + kind, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...init.headers },
    body: init.raw ?? JSON.stringify({ schema: 'account-put/1', base_version: base, body }) });
  return { handler, env, run, put, clock, storage, sql: storage.sql, names, stubCalls, limiterCalls, upstream, store,
    tokenCalls: () => upstream.filter((u) => u === TOKENINFO).length };
}

const read = async (r) => JSON.parse(await r.text());
function fixedHeaders(r) {
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store, max-age=0');
  assert.equal(r.headers.get('Vary'), 'Origin');
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
}
async function expectError(r, status, code) {
  assert.equal(r.status, status, code);
  fixedHeaders(r);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.deepEqual(await read(r), { error: { code } });
}

// ---- synthetic bodies ----
const favorites = (items = ['COMPANY:synthetic-a', 'COMPANY:synthetic-b']) => ({ schema: 'account-favorites/1', items });
const recent = (items = ['COMPANY:synthetic-a']) => ({ schema: 'account-recent/1', items });
const holdings = (version = 1, extra = {}) => ({
  schema: 'account-actual-holdings/1', version, kind: 'ACTUAL', ownership: 'USER_ACCOUNT_PRIVATE',
  owner: { role: 'USER', storage: 'USER_ACCOUNT_PRIVATE' }, effective_at: '2026-12-01T00:00:00Z', available_at: '2026-12-02T09:30:00.123+09:00',
  target_root_version: 'synthetic-root/1', target_root_sha256: 'a'.repeat(64), identity_map_version: 'synthetic-map/1', identity_map_sha256: 'b'.repeat(64),
  themes: [{ theme_id: 'theme-a', holdings: [{ security_reference: { ref: 'SYN-1' }, quantity: '10', average_cost: '12.5', currency: 'USD' },
    { security_reference: { ref: 'SYN-2' }, quantity: '0', average_cost: '1000', currency: 'KRW' }] }, { theme_id: 'theme-b', holdings: [] }],
  rows_sha256: 'c'.repeat(64), ...extra,
});
const weights = () => ({ axis: { Q: 40, G: 30, V: 30 }, inner: { Q: { q_alpha: 60, q_beta: 40 }, G: { g_alpha: 100 }, V: { v_alpha: 50, v_beta: 50 } } });
const qgv = (profiles = [{ id: 'qgv2-synthetic-1', name: 'Synthetic', version: 1, saved_at: '2026-12-05T01:02:03.004Z', weights: weights(), type_weights: true, gate: false }]) =>
  ({ schema: 'account-qgv-settings/1', doc: { schema: 'device-profile-drafts/2', profiles } });
const macro = (entry = { seq: 1, saved_at: '2026-12-05T00:00:00Z', from: { phase: 'synthetic-phase', part: '초입' }, to: { phase: 'synthetic-phase', part: '후반' }, note: 'synthetic note',
  system: { state: 'READY', text: 'synthetic', reason: null, as_of: '2026-12-04' } }) =>
  ({ schema: 'account-macro-judgement/1', export: { schema: 'macro-cycle-user-estimate/2', exported_at: '2026-12-05T00:00:00Z', rings: { economy: [entry], 'industry:synthetic': [] } } });
const prompts = (copies = { 'plv1.synthetic.001': 'synthetic copy\nsecond line' }) => ({ schema: 'account-prompt-copies/1', copies });
const VALID = { favorites: favorites(), recent: recent(), holdings: holdings(1), 'qgv-settings': qgv(), 'macro-judgement': macro(), 'prompt-copies': prompts() };

// ---- route, origin, method, query, preflight ----
test('every kind round-trips: PUT at version 0 makes version 1, GET returns the same body; index lists versions, bytes and caps', async () => {
  const s = harness();
  for (const kind of KINDS) {
    let r = await s.run('/private/data/' + kind);
    assert.equal(r.status, 200, kind); fixedHeaders(r); assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    assert.deepEqual(await read(r), { schema: 'account-doc/1', kind, version: 0, updated_at: null, body: null });
    s.clock.now += 1000;
    r = await s.put(kind, 0, VALID[kind]);
    assert.equal(r.status, 200, kind); fixedHeaders(r);
    assert.deepEqual(await read(r), { schema: 'account-doc/1', kind, version: 1, updated_at: new Date(s.clock.now).toISOString() });
    r = await s.run('/private/data/' + kind);
    assert.deepEqual(await read(r), { schema: 'account-doc/1', kind, version: 1, updated_at: new Date(s.clock.now).toISOString(), body: VALID[kind] });
  }
  const r = await s.run('/private/data'), index = await read(r);
  assert.equal(r.status, 200); fixedHeaders(r);
  assert.equal(index.schema, 'account-index/1');
  assert.deepEqual(Object.keys(index.kinds).sort(), [...KINDS].sort());
  for (const kind of KINDS) {
    assert.equal(index.kinds[kind].version, 1);
    assert.equal(index.kinds[kind].bytes, Buffer.byteLength(JSON.stringify(VALID[kind])));
  }
  assert.deepEqual(index.limits, { favorites: 2048, recent: 2048, holdings: 131072, 'qgv-settings': 65536, 'macro-judgement': 262144, 'prompt-copies': 524288, total: 1572864 });
  // §3.4: three tables, the store schema mark.
  assert.deepEqual([...s.sql.tables].sort(), ['BUDGET', 'DOCS', 'META']);
  assert.equal(s.sql.meta.get('store_schema'), 'account-store/1');
  assert.equal(s.sql.docs.get('holdings').schema, 'account-actual-holdings/1');
});

test('an empty account: the index lists every kind at version 0 and the object is named from the lower-cased verified address', async () => {
  const mixed = ['Owner.Synthetic', 'Example.Test'].join('@');
  const s = harness({ allowed: mixed });
  const r = await s.run('/private/data'), index = await read(r);
  assert.equal(r.status, 200);
  for (const kind of KINDS) assert.deepEqual(index.kinds[kind], { version: 0, updated_at: null, bytes: 0 });
  assert.deepEqual(s.names, ['account-store/1:' + hashOf(mixed.toLowerCase())]);
});

test('no Google proof, another address or an expired proof: 403 AUTH_FORBIDDEN before the object is asked', async () => {
  for (const [name, options, headers] of [
    ['no authorization', {}, { Authorization: '' }], ['malformed authorization', {}, { Authorization: 'Basic synthetic' }],
    ['another address', { tokenEmail: OTHER }, {}], ['upper-cased address', { tokenEmail: OWNER.toUpperCase() }, {}],
  ]) {
    for (const [path, method] of [['/private/data', 'GET'], ['/private/data/favorites', 'GET'], ['/private/data/holdings', 'PUT']]) {
      const s = harness(options);
      const init = { method, headers: { ...headers, ...(method === 'PUT' ? { 'Content-Type': 'application/json' } : {}) } };
      if (method === 'PUT') init.body = JSON.stringify({ schema: 'account-put/1', base_version: 0, body: holdings(1) });
      await expectError(await s.run(path, init), 403, 'AUTH_FORBIDDEN');
      assert.equal(s.stubCalls.length, 0, name + ' ' + path); assert.deepEqual(s.limiterCalls, [], name);
      assert.equal(s.sql.log.length, 0, name);
    }
  }
});

test('another Origin (or none): 403 ORIGIN_FORBIDDEN with no CORS header, no Google call and no object call', async () => {
  for (const origin of ['https://example.invalid', null]) {
    const s = harness();
    const headers = origin === null ? {} : { Origin: origin };
    const req = new Request('https://private-worker.example/private/data/favorites', { headers: { Authorization: 'Bearer synthetic-access-token', ...headers } });
    const r = await s.handler(req, s.env);
    assert.equal(r.status, 403); assert.deepEqual(await read(r), { error: { code: 'ORIGIN_FORBIDDEN' } });
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
    assert.equal(s.upstream.length, 0); assert.equal(s.stubCalls.length, 0);
  }
});

test('kinds outside the six (chart notes included) and other paths: 404 ROUTE_NOT_FOUND before any check', async () => {
  for (const path of ['/private/data/chart-notes', '/private/data/FAVORITES', '/private/data/', '/private/data/favorites/', '/private/data/favorites/x',
    '/private/data/%66avorites', '/private/data/__proto__', '/private/data/constructor', '/private/datax', '/private/dat', '/private', '/private/data2/favorites']) {
    for (const method of ['GET', 'PUT', 'OPTIONS']) {
      const s = harness();
      const r = await s.run(path, { method, headers: method === 'OPTIONS' ? { 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } : {} });
      await expectError(r, 404, 'ROUTE_NOT_FOUND');
      assert.equal(s.upstream.length, 0, path); assert.equal(s.stubCalls.length, 0, path); assert.deepEqual(s.limiterCalls, [], path);
    }
  }
});

test('a query or a fragment (bare separators included): 400 REQUEST_INVALID before Google', async () => {
  for (const path of ['/private/data?', '/private/data?x=1', '/private/data#', '/private/data#x', '/private/data/favorites?kind=recent', '/private/data/favorites#', '/private/data/favorites?#']) {
    for (const method of ['GET', 'PUT']) {
      if (method === 'PUT' && !path.includes('favorites')) continue;
      const s = harness();
      const init = method === 'PUT' ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ schema: 'account-put/1', base_version: 0, body: favorites() }) } : {};
      await expectError(await s.run(path, init), 400, 'REQUEST_INVALID');
      assert.equal(s.upstream.length, 0, path); assert.equal(s.stubCalls.length, 0, path);
    }
  }
});

test('methods: GET on both, PUT on a kind only; DELETE, POST, PATCH, HEAD and PUT on the index are 405', async () => {
  for (const [path, method] of [['/private/data', 'PUT'], ['/private/data', 'POST'], ['/private/data', 'DELETE'], ['/private/data/favorites', 'DELETE'],
    ['/private/data/favorites', 'POST'], ['/private/data/favorites', 'PATCH'], ['/private/data/favorites', 'HEAD']]) {
    const s = harness();
    const r = await s.run(path, { method, headers: { 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(method) ? undefined : '{}' });
    assert.equal(r.status, 405, path + ' ' + method); fixedHeaders(r);
    if (method !== 'HEAD') assert.deepEqual(await read(r), { error: { code: 'METHOD_NOT_ALLOWED' } });
    assert.equal(s.upstream.length, 0); assert.equal(s.stubCalls.length, 0);
  }
});

test('preflight: only GET + authorization, or PUT on a kind + authorization, content-type, answer 204; nothing is read or asked', async () => {
  const ok = [['/private/data', 'GET', 'authorization', 'Authorization'], ['/private/data/holdings', 'GET', 'Authorization', 'Authorization'],
    ['/private/data/holdings', 'PUT', 'authorization,content-type', 'Authorization, Content-Type'],
    ['/private/data/prompt-copies', 'PUT', 'Content-Type, Authorization', 'Authorization, Content-Type']];
  for (const [path, method, asked, allowed] of ok) {
    const s = harness();
    const r = await s.run(path, { method: 'OPTIONS', headers: { Authorization: '', 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': asked } });
    assert.equal(r.status, 204, path + ' ' + method); fixedHeaders(r);
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    assert.equal(r.headers.get('Access-Control-Allow-Methods'), method);
    assert.equal(r.headers.get('Access-Control-Allow-Headers'), allowed);
    assert.equal(r.headers.get('Access-Control-Max-Age'), '0');
    assert.equal(r.headers.get('Content-Type'), null);
    assert.equal(s.upstream.length, 0); assert.equal(s.stubCalls.length, 0); assert.deepEqual(s.limiterCalls, []);
  }
  const refused = [['/private/data', 'PUT', 'authorization,content-type'], ['/private/data/holdings', 'PUT', 'authorization'],
    ['/private/data/holdings', 'PUT', 'authorization,content-type,cookie'], ['/private/data/holdings', 'GET', 'authorization,content-type'],
    ['/private/data/holdings', 'GET', ''], ['/private/data/holdings', 'DELETE', 'authorization'], ['/private/data/holdings', 'POST', 'authorization,content-type'],
    ['/private/data/holdings', 'PUT', 'authorization,authorization'], ['/private/data/holdings', null, 'authorization'], ['/private/data', 'GET', 'authorization,x-version']];
  for (const [path, method, asked] of refused) {
    const s = harness();
    const headers = { Authorization: '', 'Access-Control-Request-Headers': asked };
    if (method !== null) headers['Access-Control-Request-Method'] = method;
    await expectError(await s.run(path, { method: 'OPTIONS', headers }), 400, 'REQUEST_INVALID');
    assert.equal(s.upstream.length, 0); assert.equal(s.stubCalls.length, 0);
  }
});

test('PUT Content-Type must be exactly application/json: anything else is 415 before Google', async () => {
  // (Header values are whitespace-trimmed by the platform, so 'application/json ' arrives as the exact value.)
  for (const type of [null, 'text/plain', 'application/json; charset=utf-8', 'APPLICATION/JSON', 'application/jsonx', 'application/x-www-form-urlencoded']) {
    const s = harness();
    const headers = type === null ? {} : { 'Content-Type': type };
    const req = new Request('https://private-worker.example/private/data/favorites', { method: 'PUT',
      headers: { Origin: ORIGIN, Authorization: 'Bearer synthetic-access-token', ...headers }, body: JSON.stringify({ schema: 'account-put/1', base_version: 0, body: favorites() }) });
    if (type === null) req.headers.delete('Content-Type');
    await expectError(await s.handler(req, s.env), 415, 'CONTENT_TYPE_INVALID');
    assert.equal(s.upstream.length, 0, String(type)); assert.equal(s.stubCalls.length, 0);
  }
});

// ---- shapes ----
const invalidBodies = {
  favorites: [{ ...favorites(), extra: 1 }, { items: [] }, favorites(['COMPANY:a', 'COMPANY:a']), favorites(Array.from({ length: 9 }, (_, i) => 'COMPANY:s' + i)),
    favorites(['INDUSTRY:a']), favorites(['COMPANY:']), favorites([1]), { ...favorites(), schema: 'account-favorites/2' }, { ...favorites(), price: 101.5 }],
  recent: [recent(Array.from({ length: 7 }, (_, i) => 'COMPANY:s' + i)), recent(['search text']), { ...recent(), query: 'text' }, { schema: 'account-recent/1' }],
  holdings: [
    { ...holdings(1), market_data: { prices: {} } }, { ...holdings(1), price: '1' }, { ...holdings(1), fx: { USD: '1400' } },
    (() => { const h = holdings(1); delete h.rows_sha256; return h; })(),
    holdings(1, { schema: 'device-actual-holdings/1' }), holdings(1, { schema: 'device-actual-holdings/2' }),
    holdings(1, { ownership: 'USER_DEVICE_ONLY' }), holdings(1, { owner: { role: 'USER', storage: 'USER_DEVICE_ONLY' } }),
    holdings(1, { owner: { role: 'USER', storage: 'USER_ACCOUNT_PRIVATE', email: 'x' } }), holdings(1, { kind: 'TARGET' }),
    holdings(2), holdings(0), holdings(1, { effective_at: '2026-12-01' }), holdings(1, { target_root_sha256: 'A'.repeat(64) }), holdings(1, { rows_sha256: 'short' }),
    holdings(1, { target_root_version: '' }), holdings(1, { themes: [] }),
    holdings(1, { themes: [{ theme_id: 't', holdings: [{ security_reference: { ref: 'S' }, quantity: '1', average_cost: '1', currency: 'USD', price: '9' }] }] }),
    holdings(1, { themes: [{ theme_id: 't', holdings: [{ security_reference: { ref: 'S' }, quantity: 'NA', average_cost: '1', currency: 'USD' }] }] }),
    holdings(1, { themes: [{ theme_id: 't', holdings: [{ security_reference: { ref: 'S' }, quantity: 1, average_cost: '1', currency: 'USD' }] }] }),
    holdings(1, { themes: [{ theme_id: 't', holdings: [{ security_reference: { ref: 'S' }, quantity: '1', average_cost: '1', currency: 'EUR' }] }] }),
    holdings(1, { themes: [{ theme_id: 't', holdings: [{ security_reference: { a: '1', b: '2' }, quantity: '1', average_cost: '1', currency: 'USD' }] },
      { theme_id: 'u', holdings: [{ security_reference: { b: '2', a: '1' }, quantity: '2', average_cost: '1', currency: 'USD' }] }] }),
    holdings(1, { themes: [{ theme_id: 't', holdings: [] }, { theme_id: 't', holdings: [] }] }),
    holdings(1, { themes: [{ theme_id: 't', holdings: [], market_value: '1' }] }),
  ],
  'qgv-settings': [{ ...qgv(), doc: { schema: 'device-profile-drafts/1', profiles: [] } }, { ...qgv(), extra: true },
    { schema: 'account-qgv-settings/1', doc: { schema: 'device-profile-drafts/2', profiles: [], api_key: 'x' } },
    qgv([{ ...qgv().doc.profiles[0], score: 50 }]), qgv([{ ...qgv().doc.profiles[0], weights: { ...weights(), price: 1 } }]),
    qgv([{ ...qgv().doc.profiles[0], weights: { ...weights(), inner: { ...weights().inner, Q: { v_alpha: 100 } } } }]),
    qgv([{ ...qgv().doc.profiles[0], weights: { ...weights(), axis: { Q: 101, G: 0, V: 0 } } }]),
    qgv([qgv().doc.profiles[0], qgv().doc.profiles[0]]), qgv(Array.from({ length: 21 }, (_, i) => ({ ...qgv().doc.profiles[0], id: 'qgv2-s' + i })))],
  'macro-judgement': [{ ...macro(), extra: 1 }, { schema: 'account-macro-judgement/1', export: { schema: 'macro-cycle-user-estimate/2', rings: {} } },
    { ...macro(), export: { ...macro().export, quotes: [] } }, macro({ from: { phase: 'p', part: '초입' }, to: { phase: 'p', part: '후반' }, close: 101.5 }),
    macro({ from: { phase: 'p', part: 'early' }, to: { phase: 'p', part: '후반' } }), macro({ to: { phase: 'p', part: '후반' } }),
    { ...macro(), export: { ...macro().export, rings: { 'unknown-ring': [] } } }],
  'prompt-copies': [prompts({ 'bad id with space': 'x' }), prompts({ ok: 'x'.repeat(50001) }), prompts({ ok: 1 }), { ...prompts(), favorites: [] },
    prompts(Object.fromEntries(Array.from({ length: 101 }, (_, i) => ['p' + i, 'x'])))],
};
test('exact shapes: extra, missing, price/FX/key fields and out-of-range values are 400 ACCOUNT_DOC_INVALID and nothing is written', async () => {
  for (const kind of KINDS) {
    for (const [i, body] of invalidBodies[kind].entries()) {
      const s = harness();
      await expectError(await s.put(kind, 0, body), 400, 'ACCOUNT_DOC_INVALID');
      assert.equal(s.sql.writes(), 0, kind + ' #' + i); assert.equal(s.sql.docs.size, 0);
    }
  }
  // At the limits the same shapes pass.
  const s = harness();
  for (const [kind, body] of [['favorites', favorites(Array.from({ length: 8 }, (_, i) => 'COMPANY:s' + i))], ['recent', recent(Array.from({ length: 6 }, () => 'COMPANY:s'))],
    ['prompt-copies', prompts({ 'plv1.synthetic.max': '가'.repeat(50000) })]]) {
    s.clock.now += 1000;
    assert.equal((await s.put(kind, 0, body)).status, 200, kind);
  }
});

test('the PUT envelope is exact: other keys, a missing or negative base_version, a bad schema or non-JSON bytes are 400 REQUEST_INVALID', async () => {
  for (const raw of ['not json', '[]', 'null', JSON.stringify({ schema: 'account-put/1', base_version: 0 }), JSON.stringify({ schema: 'account-put/1', base_version: -1, body: null }),
    JSON.stringify({ schema: 'account-put/1', base_version: 1.5, body: null }), JSON.stringify({ schema: 'account-put/1', base_version: '0', body: null }),
    JSON.stringify({ schema: 'account-put/2', base_version: 0, body: null }), JSON.stringify({ schema: 'account-put/1', base_version: 0, body: null, kind: 'favorites' }),
    new Uint8Array([0x7b, 0xff, 0x7d])]) {
    const s = harness();
    await expectError(await s.put('favorites', 0, null, { raw }), 400, 'REQUEST_INVALID');
    assert.equal(s.sql.writes(), 0);
  }
  const s = harness();
  const empty = await s.run('/private/data/favorites', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '' });
  await expectError(empty, 400, 'REQUEST_INVALID');
  assert.equal(s.stubCalls.length, 0);
});

// ---- caps ----
// A prompt-copies body of exactly `target` stored bytes (ASCII copies of at most 40,000 characters).
function promptsOfBytes(target) {
  const copies = {};
  const size = () => Buffer.byteLength(JSON.stringify(prompts(copies)));
  let i = 0;
  while (target - size() > 40_000) copies['p' + i++] = 'x'.repeat(40_000);
  copies['p' + i] = '';
  copies['p' + i] = 'x'.repeat(target - size());
  const body = prompts(copies);
  assert.equal(Buffer.byteLength(JSON.stringify(body)), target);
  return body;
}
test('per-kind caps: the Worker stops reading over the cap (413, object never asked); the object checks the stored bytes (413)', async () => {
  for (const kind of KINDS) {
    const cap = ACCOUNT_LIMITS.KIND_BYTES[kind];
    // Far over: the Worker refuses while reading; the object is never asked.
    let s = harness();
    const big = JSON.stringify({ schema: 'account-put/1', base_version: 0, body: { pad: 'x'.repeat(cap + ACCOUNT_LIMITS.ENVELOPE_BYTES) } });
    await expectError(await s.put(kind, 0, null, { raw: big }), 413, 'ACCOUNT_DOC_TOO_LARGE');
    assert.equal(s.stubCalls.length, 0, kind); assert.equal(s.tokenCalls(), 1, kind);
    // An advertised Content-Length over the cap is refused without reading.
    s = harness();
    await expectError(await s.put(kind, 0, null, { raw: '{}', headers: { 'Content-Length': String(cap + ACCOUNT_LIMITS.ENVELOPE_BYTES + 1) } }), 413, 'ACCOUNT_DOC_TOO_LARGE');
    assert.equal(s.stubCalls.length, 0, kind);
  }
  // Exactly at the cap passes; one byte over (inside the envelope allowance) reaches the object, which measures and refuses it.
  const cap = ACCOUNT_LIMITS.KIND_BYTES['prompt-copies'];
  const s = harness();
  await expectError(await s.put('prompt-copies', 0, promptsOfBytes(cap + 1)), 413, 'ACCOUNT_DOC_TOO_LARGE');
  assert.equal(s.stubCalls.length, 1); assert.equal(s.sql.writes(), 0);
  s.clock.now += 1000;
  assert.equal((await s.put('prompt-copies', 0, promptsOfBytes(cap))).status, 200);
  assert.equal(s.sql.docs.get('prompt-copies').bytes, cap);
});

test('account total: a write that would take the account over the total is 413 ACCOUNT_TOTAL_TOO_LARGE and writes nothing', async () => {
  // The six caps sum to 964 KiB, under the 1.5 MiB total, so the backstop is exercised with a smaller total.
  const sum = Object.values(ACCOUNT_LIMITS.KIND_BYTES).reduce((a, b) => a + b, 0);
  assert.ok(sum < ACCOUNT_LIMITS.TOTAL_BYTES);
  const first = JSON.stringify(prompts({ a: 'x'.repeat(1000) })), second = prompts({ b: 'y'.repeat(1000) });
  const s = harness({ totalBytes: Buffer.byteLength(first) + 500 });
  assert.equal((await s.put('prompt-copies', 0, JSON.parse(first))).status, 200);
  s.clock.now += 1000;
  assert.equal((await s.put('favorites', 0, favorites())).status, 200);
  s.clock.now += 1000;
  // Replacing the same kind counts only the other kinds.
  assert.equal((await s.put('prompt-copies', 1, prompts({ a: 'z'.repeat(1000) }))).status, 200);
  s.clock.now += 1000;
  await expectError(await s.put('qgv-settings', 0, qgv(Array.from({ length: 5 }, (_, i) => ({ ...qgv().doc.profiles[0], id: 'qgv2-s' + i })))), 413, 'ACCOUNT_TOTAL_TOO_LARGE');
  assert.equal(s.sql.docs.has('qgv-settings'), false);
  s.clock.now += 1000;
  await expectError(await s.put('prompt-copies', 2, { ...second, copies: { b: 'y'.repeat(2000) } }), 413, 'ACCOUNT_TOTAL_TOO_LARGE');
  assert.equal(s.sql.docs.get('prompt-copies').version, 2);
});

// ---- versions (design §3.5) ----
test('versions: the matching base_version writes version + 1; a stale one is 409 with the current copy and nothing written', async () => {
  const s = harness();
  assert.equal((await s.put('favorites', 0, favorites(['COMPANY:device-a']))).status, 200);
  s.clock.now += 1000;
  const updatedAt = new Date(s.clock.now).toISOString();
  assert.deepEqual(await read(await s.put('favorites', 1, favorites(['COMPANY:device-a', 'COMPANY:device-a2']))), { schema: 'account-doc/1', kind: 'favorites', version: 2, updated_at: updatedAt });
  // The second device still holds version 1.
  s.clock.now += 1000;
  const writes = s.sql.writes();
  const r = await s.put('favorites', 1, favorites(['COMPANY:device-b']));
  assert.equal(r.status, 409); fixedHeaders(r);
  assert.deepEqual(await read(r), { error: { code: 'VERSION_CONFLICT' }, current: { version: 2, updated_at: updatedAt, body: favorites(['COMPANY:device-a', 'COMPANY:device-a2']) } });
  assert.equal(s.sql.writes(), writes);
  // A base ahead of the account is also a conflict.
  s.clock.now += 1000;
  assert.equal((await s.put('favorites', 7, favorites(['COMPANY:device-b']))).status, 409);
  // "Overwrite with mine" after the conflict: base_version = the version the conflict showed.
  s.clock.now += 1000;
  assert.equal((await read(await s.put('favorites', 2, favorites(['COMPANY:device-b'])))).version, 3);
  assert.deepEqual((await read(await s.run('/private/data/favorites'))).body, favorites(['COMPANY:device-b']));
});

test('the same content again is idempotent: 200 with the current version, no new version and no document write', async () => {
  const s = harness();
  await s.put('holdings', 0, holdings(1));
  const first = s.sql.docs.get('holdings');
  for (const base of [0, 1]) {
    s.clock.now += 1000;
    const writes = s.sql.writes();
    // Re-sent unchanged (the device that has not refreshed: base 0, body version 1).
    if (base === 0) {
      const r = await s.put('holdings', 0, holdings(1));
      assert.equal(r.status, 200); assert.deepEqual(await read(r), { schema: 'account-doc/1', kind: 'holdings', version: 1, updated_at: first.updated_at });
      assert.equal(s.sql.writes(), writes);
    } else {
      // A new holdings version (same rows, later available_at) is a new document, as §6.3 asks.
      const r = await s.put('holdings', 1, holdings(2, { available_at: '2026-12-03T00:00:00Z' }));
      assert.equal((await read(r)).version, 2); assert.equal(s.sql.writes(), writes + 1);
    }
  }
  // A delete of something never written writes nothing.
  s.clock.now += 1000;
  const r = await s.put('recent', 0, null);
  assert.deepEqual(await read(r), { schema: 'account-doc/1', kind: 'recent', version: 0, updated_at: null });
  assert.equal(s.sql.docs.has('recent'), false);
});

test('delete (body null) keeps a versioned mark: a stale write after it is 409, the old body does not come back', async () => {
  const s = harness();
  await s.put('prompt-copies', 0, prompts());
  s.clock.now += 1000;
  const deleted = await read(await s.put('prompt-copies', 1, null));
  assert.equal(deleted.version, 2);
  assert.deepEqual(s.sql.docs.get('prompt-copies').body, null);
  assert.equal(s.sql.docs.get('prompt-copies').bytes, 0);
  assert.deepEqual(await read(await s.run('/private/data/prompt-copies')), { schema: 'account-doc/1', kind: 'prompt-copies', version: 2, updated_at: deleted.updated_at, body: null });
  // The other device saw version 1 and writes its (older) copy: refused, with the delete mark as the current state.
  s.clock.now += 1000;
  const r = await s.put('prompt-copies', 1, prompts({ 'plv1.synthetic.001': 'stale copy' }));
  assert.equal(r.status, 409);
  assert.deepEqual(await read(r), { error: { code: 'VERSION_CONFLICT' }, current: { version: 2, updated_at: deleted.updated_at, body: null } });
  // Re-sending the same old body (same sha256 as before the delete) is also refused, not taken as "the same".
  s.clock.now += 1000;
  assert.equal((await s.put('prompt-copies', 1, prompts())).status, 409);
  // Deleting again is idempotent; a write on top of the mark is version 3.
  s.clock.now += 1000;
  assert.equal((await read(await s.put('prompt-copies', 1, null))).version, 2);
  s.clock.now += 1000;
  assert.equal((await read(await s.put('prompt-copies', 2, prompts()))).version, 3);
  assert.equal((await read(await s.run('/private/data'))).kinds['prompt-copies'].version, 3);
});

test('holdings: the body version must be base_version + 1', async () => {
  const s = harness();
  await expectError(await s.put('holdings', 0, holdings(2)), 400, 'ACCOUNT_DOC_INVALID');
  s.clock.now += 1000;
  assert.equal((await s.put('holdings', 0, holdings(1))).status, 200);
  s.clock.now += 1000;
  await expectError(await s.put('holdings', 1, holdings(1, { available_at: '2026-12-03T00:00:00Z' })), 400, 'ACCOUNT_DOC_INVALID');
  s.clock.now += 1000;
  assert.equal((await s.put('holdings', 1, holdings(2, { available_at: '2026-12-03T00:00:00Z' }))).status, 200);
});

// ---- budget (design §4) ----
test('budget: 30 reads a minute, then 429 ACCOUNT_RATE_LIMITED with Retry-After; the next minute reads again', async () => {
  const s = harness();
  for (let i = 0; i < 30; i++) assert.equal((await s.run(i % 2 ? '/private/data' : '/private/data/favorites')).status, 200, String(i));
  const r = await s.run('/private/data/favorites');
  await expectError(r.clone(), 429, 'ACCOUNT_RATE_LIMITED');
  assert.equal(r.headers.get('Retry-After'), '60');
  s.clock.now += 59_999;
  assert.equal((await s.run('/private/data')).status, 429);
  s.clock.now += 1;
  assert.equal((await s.run('/private/data')).status, 200);
  assert.deepEqual(s.limiterCalls, []);
});

test('budget: writes at least 1 s apart, 20 a minute and 500 a UTC day; refused writes count nothing and write nothing', async () => {
  let s = harness();
  assert.equal((await s.put('favorites', 0, favorites(['COMPANY:a']))).status, 200);
  s.clock.now += 999;
  let r = await s.put('favorites', 1, favorites(['COMPANY:b']));
  await expectError(r.clone(), 429, 'ACCOUNT_RATE_LIMITED'); assert.equal(r.headers.get('Retry-After'), '1');
  assert.equal(s.sql.docs.get('favorites').version, 1);
  s.clock.now += 1;
  assert.equal((await s.put('favorites', 1, favorites(['COMPANY:b']))).status, 200);
  // Reads keep their own budget while writes are refused.
  assert.equal((await s.run('/private/data/favorites')).status, 200);

  s = harness();
  for (let i = 0; i < 20; i++) { assert.equal((await s.put('recent', i, recent(['COMPANY:r' + i]))).status, 200, String(i)); s.clock.now += 1000; }
  r = await s.put('recent', 20, recent(['COMPANY:over']));
  assert.equal(r.status, 429); assert.equal(r.headers.get('Retry-After'), '40');
  s.clock.now += 40_000;
  assert.equal((await s.put('recent', 20, recent(['COMPANY:over']))).status, 200);

  // Conflicting writes count too (every PUT that reaches the object). 3 s apart keeps under 20 a minute.
  s = harness();
  s.clock.now = Date.UTC(2026, 11, 5, 23, 0, 0);
  for (let i = 0; i < 500; i++) {
    assert.equal((await s.put('favorites', 999, favorites())).status, 409, String(i));
    s.clock.now += 3000;
  }
  s.clock.now = Date.UTC(2026, 11, 5, 23, 59, 0);
  r = await s.put('favorites', 0, favorites());
  await expectError(r.clone(), 429, 'ACCOUNT_RATE_LIMITED'); assert.equal(r.headers.get('Retry-After'), '60');
  assert.equal(s.sql.docs.size, 0);
  assert.equal((await s.run('/private/data/favorites')).status, 200, 'reads are not part of the write budget');
  s.clock.now = Date.UTC(2026, 11, 6, 0, 0, 0);
  assert.equal((await s.put('favorites', 0, favorites())).status, 200, 'the day count resets at 00:00 UTC');
});

// ---- isolation from the existing routes ----
test('account requests never call HistoryRateLimiter; /history keeps its one admission and release', async () => {
  const s = harness({ upstream: () => new Response('{}', { status: 503 }) });
  await s.run('/private/data');
  await s.run('/private/data/holdings');
  await s.put('holdings', 0, holdings(1));
  await s.run('/private/data/favorites', { method: 'OPTIONS', headers: { Authorization: '', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } });
  await s.put('favorites', 0, { nope: true });
  assert.deepEqual(s.limiterCalls, []);
  assert.equal(s.tokenCalls(), 4);
  const r = await s.run('/history?symbol=NVDA&range=1mo');
  assert.notEqual(r.status, 404);
  assert.deepEqual(s.limiterCalls.filter((c) => c.startsWith('/')), ['/admit', '/release']);
  assert.equal(s.stubCalls.length, 4);
  // /history and /kis/* still refuse PUT and the account preflight shape.
  for (const path of ['/history?symbol=NVDA&range=1mo', '/kis/status', '/kis/stock?symbol=NVDA', '/kis/pack?population=operating']) {
    const t = harness();
    await expectError(await t.run(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' }), 405, 'METHOD_NOT_ALLOWED');
    await expectError(await t.run(path, { method: 'OPTIONS', headers: { Authorization: '', 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' } }), 400, 'REQUEST_INVALID');
    assert.equal(t.stubCalls.length, 0);
  }
});

// ---- failures (Workers Free limits, a full database, a missing binding): one fixed 503, no retry ----
test('object or storage failures are 503 ACCOUNT_STORE_UNAVAILABLE after one call, with nothing written and nothing echoed', async () => {
  for (const failOn of ['DOC_WRITE', 'BUDGET_WRITE', 'DOC_READ', 'INDEX', 'DOCS']) {
    const s = harness();
    s.sql.failOn = failOn;
    const r = failOn === 'INDEX' ? await s.run('/private/data') : await s.put('favorites', 0, favorites());
    await expectError(r, 503, 'ACCOUNT_STORE_UNAVAILABLE');
    assert.equal(s.stubCalls.length, 1, failOn); assert.equal(s.sql.docs.size, 0, failOn);
    assert.equal(s.sql.budget, null, failOn + ': the budget count is rolled back with the write');
  }
  // A corrupt budget row or a foreign store mark fails closed.
  for (const setup of [(sql) => { sql.budget = '{"r":"x"}'; }, (sql) => { sql.budget = 'not json'; }, (sql) => { sql.meta.set('store_schema', 'other/1'); }]) {
    const s = harness(); setup(s.sql);
    await expectError(await s.run('/private/data/favorites'), 503, 'ACCOUNT_STORE_UNAVAILABLE');
  }
  // The stub throws (a daily limit error, an overloaded object), answers an unexpected status, or a 429 without Retry-After.
  for (const stubFetch of [async () => { throw new Error('Exceeded allowed rows written in Durable Objects free tier.'); },
    async () => new Response('{"error":{"code":"x"},"private":"leak"}', { status: 500 }),
    async () => new Response('{"error":{"code":"ACCOUNT_RATE_LIMITED"}}', { status: 429 }),
    async () => new Response('', { status: 302, headers: { Location: 'https://example.invalid/' } })]) {
    const s = harness({ stubFetch });
    await expectError(await s.run('/private/data/holdings'), 503, 'ACCOUNT_STORE_UNAVAILABLE');
    assert.equal(s.stubCalls.length, 1);
  }
  // A stub that never answers is cut at the deadline.
  const timers = [];
  const s = harness({ stubFetch: (_i, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))) });
  const handler = createHandler({ now: () => NOW, fetch: async () => new Response(JSON.stringify({ aud: 'synthetic-client-id', email: OWNER, email_verified: true, expires_in: '3600' })),
    setTimeout: (fn, ms) => { timers.push(ms); if (ms === 10_000) queueMicrotask(fn); return timers.length; }, clearTimeout() {} });
  const r = await handler(new Request('https://private-worker.example/private/data', { headers: { Origin: ORIGIN, Authorization: 'Bearer synthetic-access-token' } }), s.env);
  await expectError(r, 503, 'ACCOUNT_STORE_UNAVAILABLE');
  assert.ok(timers.includes(10_000));
  // No binding at all.
  const n = harness({ noBinding: true });
  await expectError(await n.run('/private/data'), 503, 'ACCOUNT_STORE_UNAVAILABLE');
});

test('the object itself answers only its two internal routes', async () => {
  const store = new AccountStore({ storage: fakeStorage() }, {}, { now: () => NOW });
  for (const [url, method] of [['https://account-store.internal/doc/chart-notes', 'GET'], ['https://account-store.internal/index', 'PUT'],
    ['https://account-store.internal/doc/favorites', 'DELETE'], ['https://account-store.internal/other', 'GET']]) {
    const r = await store.fetch(new Request(url, { method, body: method === 'PUT' ? '{}' : undefined }));
    assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: { code: 'REQUEST_INVALID' } });
  }
});

// ---- nothing private leaves in headers or errors ----
test('no address, address hash or body fragment appears in any header or error; the object never receives the address', async () => {
  const marker = 'SYNTHETICMARKER' + 'x'.repeat(8);
  const secrets = [OWNER, OWNER.toLowerCase(), hashOf(OWNER.toLowerCase()), 'account-store/1:', marker];
  const s = harness();
  const responses = [];
  const keep = async (r) => { responses.push({ status: r.status, headers: [...r.headers], text: await r.text() }); };
  await keep(await s.put('prompt-copies', 0, prompts({ m: marker })));
  s.clock.now += 1000;
  await keep(await s.put('prompt-copies', 0, prompts({ m: marker + '2' })));                  // 409 (body is the account copy)
  s.clock.now += 1000;
  await keep(await s.put('prompt-copies', 1, { ...prompts({ m: marker }), price: 1 }));       // 400
  s.clock.now += 1000;
  await keep(await s.put('favorites', 0, null, { raw: JSON.stringify({ schema: 'account-put/1', base_version: 0, body: favorites(), note: marker }) }));
  s.clock.now += 100;
  await keep(await s.put('favorites', 0, favorites()));                                       // 429
  await keep(await s.put('favorites', 0, null, { raw: marker.repeat(400) }));                 // 413 at the Worker
  await keep(await s.run('/private/data'));
  for (const r of responses) {
    for (const secret of secrets) {
      assert.ok(!r.headers.some(([, v]) => v.includes(secret)), 'header carries ' + secret);
      if (r.status !== 409 && r.status !== 200) assert.ok(!r.text.includes(secret), r.status + ' error carries ' + secret);
      if (secret !== marker) assert.ok(!r.text.includes(secret), r.status + ' answer carries ' + secret);
    }
    assert.deepEqual(r.headers.map(([k]) => k).filter((k) => !['access-control-allow-origin', 'cache-control', 'content-type', 'vary', 'x-content-type-options', 'retry-after', 'access-control-expose-headers'].includes(k)), []);
    if (r.status === 429) assert.equal(r.headers.find(([k]) => k === 'access-control-expose-headers')?.[1], 'Retry-After');
    else assert.ok(!r.headers.some(([k]) => k === 'access-control-expose-headers'));
  }
  assert.deepEqual(responses.map((r) => r.status), [200, 409, 400, 400, 429, 413, 200]);
  // The object sees only the internal kind URL and the request bytes; the address is not in what is stored either.
  for (const call of s.stubCalls) assert.ok(!secrets.slice(0, 3).some((x) => call.url.includes(x)));
  const stored = JSON.stringify([...s.sql.docs.values()]) + s.sql.budget + JSON.stringify([...s.sql.meta]);
  for (const secret of secrets.slice(0, 3)) assert.ok(!stored.includes(secret));
});

test('the Worker source keeps no logging, cache or other storage API; the config adds exactly the AccountStore class', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\bconsole\s*\.|\bcaches\s*\.|\b(?:KV|R2|D1)\b/);
  // The account section never names the address in what it stores or answers: only its sha256 names the object.
  assert.match(source, /ACCOUNT_OBJECT_PREFIX \+ await sha256Hex\(new TextEncoder\(\)\.encode\(email\.toLowerCase\(\)\)\)/);
  const config = await readFile(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.match(config, /\[\[durable_objects\.bindings\]\]\s*name\s*=\s*"ACCOUNT_STORE"\s*class_name\s*=\s*"AccountStore"/);
  assert.match(config, /\[\[migrations\]\]\s*tag\s*=\s*"v2"\s*new_sqlite_classes\s*=\s*\["AccountStore"\]/);
  assert.doesNotMatch(config, /deleted_classes|renamed_classes|kv_namespaces|r2_buckets|d1_databases/);
});

// ---- the same statements on a real SQLite engine (node:sqlite, when this Node has it) ----
let sqlite = null;
try { sqlite = await import('node:sqlite'); } catch { sqlite = null; }
test('the statements run on real SQLite: tables, upsert, conflict, delete mark and rollback', { skip: sqlite ? false : 'node:sqlite unavailable' }, async () => {
  const db = new sqlite.DatabaseSync(':memory:');
  let failNext = false;
  const sql = { exec(query, ...p) {
    if (failNext && query === ACCOUNT_STORE_SQL.DOC_WRITE) throw new Error('SQLITE_FULL');
    const st = db.prepare(query);
    if (/^\s*SELECT/i.test(query)) { const rows = st.all(...p).map((r) => ({ ...r })); return { toArray: () => rows }; }
    st.run(...p); return { toArray: () => [] };
  } };
  const storage = { sql, transactionSync(fn) {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  } };
  const s = harness({ storage });
  assert.equal((await s.put('holdings', 0, holdings(1))).status, 200);
  s.clock.now += 1000;
  assert.equal((await s.put('holdings', 0, holdings(1, { available_at: '2026-12-03T00:00:00Z' }))).status, 409);
  s.clock.now += 1000;
  assert.equal((await read(await s.put('holdings', 1, null))).version, 2);
  s.clock.now += 1000;
  failNext = true;
  await expectError(await s.put('favorites', 0, favorites()), 503, 'ACCOUNT_STORE_UNAVAILABLE');
  failNext = false;
  // A first-ever request whose transaction rolls back takes its tables with it; the next request prepares them again.
  const fresh = new sqlite.DatabaseSync(':memory:');
  let failFirst = true;
  const freshStore = new AccountStore({ storage: { sql: { exec(query, ...p) {
    if (failFirst && query === ACCOUNT_STORE_SQL.DOC_WRITE) throw new Error('SQLITE_FULL');
    const st = fresh.prepare(query);
    if (/^\s*SELECT/i.test(query)) { const rows = st.all(...p).map((r) => ({ ...r })); return { toArray: () => rows }; }
    st.run(...p); return { toArray: () => [] };
  } }, transactionSync(fn) { fresh.exec('BEGIN'); try { const r = fn(); fresh.exec('COMMIT'); return r; } catch (e) { fresh.exec('ROLLBACK'); throw e; } } } }, {}, { now: () => NOW });
  const putFresh = () => freshStore.fetch(new Request('https://account-store.internal/doc/favorites', { method: 'PUT', body: JSON.stringify({ schema: 'account-put/1', base_version: 0, body: favorites() }) }));
  assert.equal((await putFresh()).status, 503);
  assert.equal(fresh.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get().n, 0);
  failFirst = false;
  assert.equal((await putFresh()).status, 200);
  const index = await read(await s.run('/private/data'));
  assert.deepEqual(index.kinds.holdings, { version: 2, updated_at: new Date(NOW + 2000).toISOString(), bytes: 0 });
  assert.equal(index.kinds.favorites.version, 0);
  const columns = db.prepare("SELECT name FROM pragma_table_info('docs')").all().map((r) => r.name);
  assert.deepEqual(columns, ['kind', 'schema', 'version', 'updated_at', 'bytes', 'sha256', 'body']);
  assert.deepEqual(db.prepare('SELECT key, value FROM meta').all().map((r) => ({ ...r })), [{ key: 'store_schema', value: 'account-store/1' }]);
  // The rolled-back favorites write left its budget count out too: three writes and one read counted.
  const budget = JSON.parse(db.prepare('SELECT state FROM budget WHERE id = 1').get().state);
  assert.equal(budget.n, 3); assert.equal(budget.r.length, 1);
  assert.throws(() => db.prepare('INSERT INTO budget (id, state) VALUES (2, ?)').run('{}'));
});

test('deployed default: holdings can be read but not written (405, nothing asked) and its PUT preflight is refused; other kinds still write', async () => {
  assert.deepEqual([...ACCOUNT_LIMITS.WRITE_CLOSED], ['holdings']);
  const s = harness({ deployedDefault: true });
  const put = (kind, body) => s.put(kind, 0, body);
  const before = s.stubCalls.length;
  await expectError(await put('holdings', holdings(1)), 405, 'METHOD_NOT_ALLOWED');
  await expectError(await put('holdings', null), 405, 'METHOD_NOT_ALLOWED');
  assert.equal(s.stubCalls.length, before);
  assert.equal(s.sql.docs.has('holdings'), false);
  const pre = await s.handler(new Request('https://private-worker.example/private/data/holdings', { method: 'OPTIONS',
    headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization,content-type' } }), s.env);
  await expectError(pre, 400, 'REQUEST_INVALID');
  const read = await s.run('/private/data/holdings');
  assert.equal(read.status, 200);
  const doc = await read.json();
  assert.equal(doc.version, 0); assert.equal(doc.body, null);
  const ok = await put('favorites', VALID.favorites);
  assert.equal(ok.status, 200);
});
