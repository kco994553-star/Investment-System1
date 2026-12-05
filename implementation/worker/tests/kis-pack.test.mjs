// GET /kis/pack?population=operating (owner 2026-12-05, DC-109): the prepared screen pack of one population, read through the
// pointer views/screen-packs.json and the same pinned single-hop asset read as /kis/stock. Synthetic values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

const OWNER_EMAIL = ['owner', 'example.test'].join('@');
const FAKE_TOKEN = ['github', 'pat', '11SYNTHETICONLY0000000000'].join('_');
const { createHandler, HistoryRateLimiter, screenPackEntry } = await import('../src/index.js');

const ORIGIN = 'https://kco994553-star.github.io';
const NOW = Date.UTC(2026, 11, 5, 3);
const API = 'https://api.github.com/repos/kco994553-star/investment-system1-kis-private';
const POINTER_URL = API + '/contents/views/screen-packs.json?ref=data';
const ASSET_HOST = 'release-assets.githubusercontent.com';
const SIGNED = 'https://' + ASSET_HOST + '/github-production-release-asset/1/2?sp=r&sig=SYNTHETICSIGNATURE';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const GEN = { publication_scope: 'OWNER_PRIVATE_ONLY', evaluation_day: '2026-12-04', release_tag: 'view-2026-12-04-' + 'b'.repeat(12), generation_sha256: 'c'.repeat(64) };

function makePack(population = 'operating') {
  const json = Buffer.from(JSON.stringify({ schema: 'screen-population-pack/2', population_id: population, companies: { columns: ['company_id'], rows: [['C1']] } }), 'utf8');
  return { json, gz: gzipSync(json) };
}
const entryOf = ({ json, gz }, id = 11) => ({ asset_id: id, name: 'screen-pack-' + sha(gz).slice(0, 12) + '.json.gz', bytes: gz.length, sha256: sha(gz), json_bytes: json.length, json_sha256: sha(json) });
const makePointer = (pack = makePack(), overrides = {}, populations) => ({ schema: 'screen-pack-root/1', ...GEN, populations: populations ?? { operating: entryOf(pack) }, ...overrides });

class Storage {
  value; queue = Promise.resolve();
  async get() { return structuredClone(this.value); }
  async put(key, value) { this.value = structuredClone(value); }
  async transaction(callback) { const r = this.queue.then(() => callback(this)); this.queue = r.catch(() => {}); return r; }
}

function setup({ pack = makePack(), pointer, pointerResponse, assetApi, target, authStatus = 200, env = {} } = {}) {
  const clock = { now: NOW }, calls = [], limiterCalls = [];
  const limiter = new HistoryRateLimiter({ storage: new Storage() }, {}, { now: () => clock.now });
  const ns = { idFromName: (n) => n, get: () => ({ fetch: (input, init) => {
    const r = input instanceof Request ? input : new Request(input, init);
    limiterCalls.push(new URL(r.url).pathname);
    return limiter.fetch(r);
  } }) };
  const e = { ALLOWED_EMAIL: OWNER_EMAIL, GOOGLE_CLIENT_ID: 'mock-client-id', HISTORY_RATE_LIMITER: ns,
    PRIVATE_REPO_READ_TOKEN: FAKE_TOKEN, PRIVATE_REPO_READ_TOKEN_EXPIRES_ON: '2027-01-31', ...env };
  for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
  const ptr = pointer ?? makePointer(pack);
  const fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === 'https://oauth2.googleapis.com/tokeninfo') {
      if (authStatus !== 200) return new Response('{}', { status: authStatus });
      return new Response(JSON.stringify({ aud: e.GOOGLE_CLIENT_ID, email: e.ALLOWED_EMAIL, email_verified: true, expires_in: '3600' }), { status: 200 });
    }
    if (url === POINTER_URL) return pointerResponse ? pointerResponse() : new Response(JSON.stringify(ptr), { status: 200 });
    if (url.startsWith(API + '/releases/assets/')) return assetApi ? assetApi(url) : new Response(null, { status: 302, headers: { Location: SIGNED } });
    if (new URL(url).hostname === ASSET_HOST) return target ? target(url, init) : new Response(pack.gz, { status: 200 });
    throw new Error('unexpected upstream in test: ' + url.split('?')[0]);
  };
  const handler = createHandler({ fetch, now: () => clock.now });
  const req = (path, headers = {}, method = 'GET') => new Request('https://private-worker.example' + path, { method, headers: { Origin: ORIGIN, Authorization: 'Bearer fake-access-token', ...headers } });
  return { run: (path = '/kis/pack?population=operating', headers, method) => handler(req(path, headers, method), e), calls, limiterCalls, clock,
    upstream: () => calls.filter((c) => c.url !== 'https://oauth2.googleapis.com/tokeninfo') };
}
async function code(r) {
  const t = await r.text();
  assert.doesNotMatch(t, /github_pat_|SYNTHETICONLY|SYNTHETICSIGNATURE|release-assets|mock-client-id|owner@|example\.test/, 'no secret, signed URL or address in an error');
  return JSON.parse(t).error.code;
}
const headerNames = (init) => Object.keys(init.headers ?? {}).map((k) => k.toLowerCase());

test('pointer reader: the top level and the requested population entry are checked', () => {
  const pack = makePack(), ok = makePointer(pack);
  assert.deepEqual(screenPackEntry(ok, 'operating'), entryOf(pack));
  assert.equal(screenPackEntry(ok, 'candidate'), 'MISSING');
  for (const bad of [
    { ...ok, schema: 'screen-pack-root/2' }, { ...ok, publication_scope: 'PUBLIC' }, { ...ok, evaluation_day: '2026-13-01' },
    { ...ok, release_tag: '-x' }, { ...ok, generation_sha256: 'C'.repeat(64) }, { ...ok, populations: [] }, { ...ok, extra: 1 },
    (({ release_tag, ...rest }) => rest)(ok),
    makePointer(pack, {}, { operating: { ...entryOf(pack), symbol: 'X' } }),
    makePointer(pack, {}, { operating: { ...entryOf(pack), bytes: 1_800_001 } }),
    makePointer(pack, {}, { operating: { ...entryOf(pack), asset_id: 0 } }),
    makePointer(pack, {}, { operating: { ...entryOf(pack), sha256: 'x' } }),
  ]) assert.equal(screenPackEntry(bad, 'operating'), 'INVALID', JSON.stringify(bad).slice(0, 80));
});

test('happy path: pointer, asset API, one credential-free hop; the pinned gzip bytes go out as they are', async () => {
  const pack = makePack(), s = setup({ pack }), r = await s.run();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store, max-age=0'); assert.equal(r.headers.get('Vary'), 'Origin');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal(r.headers.get('Content-Encoding'), 'gzip');
  assert.equal(r.headers.get('X-Private-Token-Expires-On'), null);
  const out = new Uint8Array(await r.arrayBuffer());
  assert.deepEqual(out, new Uint8Array(pack.gz), 'the published gzip bytes, not inflated, not re-compressed');
  assert.deepEqual(new Uint8Array(gunzipSync(out)), new Uint8Array(pack.json));
  const [pointer, api, hop, ...rest] = s.upstream();
  assert.equal(rest.length, 0, 'three upstream reads, no more');
  assert.equal(pointer.url, POINTER_URL); assert.equal(pointer.init.redirect, 'manual');
  assert.equal(pointer.init.headers.Authorization, 'Bearer ' + FAKE_TOKEN);
  assert.equal(api.url, API + '/releases/assets/11'); assert.equal(api.init.redirect, 'manual'); assert.equal(api.init.cache, 'no-store');
  assert.equal(hop.url, SIGNED); assert.equal(hop.init.redirect, 'manual');
  assert.ok(!headerNames(hop.init).includes('authorization'), 'no Authorization on the redirect');
  assert.deepEqual(s.limiterCalls, ['/admit', '/release'], 'the same single rate limiter as every other route');
  assert.ok(!s.calls.some((c) => c.url.includes('kis-stock')), '/kis/pack never reads the stock root or index');
});

test('EXPIRING serves with the one exposed date header; an expired or unset token stops before any GitHub read', async () => {
  let s = setup({ env: { PRIVATE_REPO_READ_TOKEN_EXPIRES_ON: '2026-12-10' } }), r = await s.run();
  assert.equal(r.status, 200); assert.equal(r.headers.get('X-Private-Token-Expires-On'), '2026-12-10');
  for (const value of ['2026-12-01', undefined]) {
    s = setup({ env: { PRIVATE_REPO_READ_TOKEN_EXPIRES_ON: value } }); r = await s.run();
    assert.equal(r.status, 503, String(value)); assert.equal(s.upstream().length, 0, String(value));
  }
});

test('query: exactly ?population=operating; candidate and every other form are REQUEST_INVALID with no upstream call', async () => {
  for (const path of ['/kis/pack', '/kis/pack?population=candidate', '/kis/pack?population=OPERATING', '/kis/pack?population=operating&x=1',
    '/kis/pack?x=1&population=operating', '/kis/pack?population=operating#x', '/kis/pack?population=operating#', '/kis/pack?population%3Doperating', '/kis/pack?population=operating&population=operating',
    '/kis/pack?symbol=NVDA', '/kis/pack?part=qgv']) {
    const s = setup(), r = await s.run(path);
    if (path.endsWith('#')) assert.ok(new Request('https://w.example' + path).url.endsWith('#'), 'the bare separator reaches the handler');
    assert.equal(r.status, 400, path); assert.equal(await code(r), 'REQUEST_INVALID', path); assert.equal(s.calls.length, 0, path);
    assert.deepEqual(s.limiterCalls, [], path);
  }
  for (const path of ['/kis/packs?population=operating', '/kis/pack/?population=operating', '/kis/screen?population=operating']) {
    const s = setup(), r = await s.run(path);
    assert.equal(r.status, 404, path); assert.equal(await code(r), 'ROUTE_NOT_FOUND', path); assert.equal(s.calls.length, 0, path);
  }
});

test('origin, method and authentication: refused before any GitHub read or admission; OPTIONS answers the preflight only', async () => {
  let s = setup(), r = await s.run(undefined, { Origin: 'https://example.invalid' });
  assert.equal(r.status, 403); assert.equal(s.calls.length, 0);
  s = setup({ authStatus: 400 }); r = await s.run();
  assert.equal(r.status, 403); assert.equal(await code(r), 'AUTH_FORBIDDEN');
  assert.deepEqual(s.upstream(), []); assert.deepEqual(s.limiterCalls, []);
  s = setup(); r = await s.run(undefined, {}, 'POST');
  assert.equal(r.status, 405); assert.equal(s.calls.length, 0);
  s = setup(); r = await s.run(undefined, { 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' }, 'OPTIONS');
  assert.equal(r.status, 204); assert.equal(s.calls.length, 0); assert.deepEqual(s.limiterCalls, []);
});

test('rate limit: shared with the other routes; the second request inside the spacing is refused before GitHub', async () => {
  const s = setup();
  assert.equal((await s.run()).status, 200);
  const before = s.upstream().length, r = await s.run();
  assert.equal(r.status, 429); assert.equal(await code(r), 'RATE_LIMITED'); assert.ok(Number(r.headers.get('Retry-After')) >= 1);
  assert.equal(s.upstream().length, before, 'no GitHub read for the refused request');
});

test('pointer: missing file or population is KIS_SERIES_NOT_FOUND with no asset call; an invalid or oversized one is refused', async () => {
  let s = setup({ pointerResponse: () => new Response('{}', { status: 404 }) }), r = await s.run();
  assert.equal(r.status, 404); assert.equal(await code(r), 'KIS_SERIES_NOT_FOUND'); assert.equal(s.upstream().length, 1);
  s = setup({ pointer: makePointer(makePack('candidate'), {}, { candidate: entryOf(makePack('candidate')) }) }); r = await s.run();
  assert.equal(r.status, 404); assert.equal(await code(r), 'KIS_SERIES_NOT_FOUND'); assert.equal(s.upstream().length, 1);
  s = setup({ pointer: makePointer(makePack(), { schema: 'kis-stock-pack-root/1' }) }); r = await s.run();
  assert.equal(r.status, 502); assert.equal(await code(r), 'KIS_STOCK_INDEX_INVALID'); assert.equal(s.upstream().length, 1);
  s = setup({ pointerResponse: () => new Response('x'.repeat(262_145), { status: 200 }) }); r = await s.run();
  assert.equal(r.status, 502); assert.equal(await code(r), 'KIS_STOCK_INDEX_INVALID'); assert.equal(s.upstream().length, 1);
  s = setup({ pointerResponse: () => new Response(null, { status: 302, headers: { Location: 'https://example.invalid/x' } }) }); r = await s.run();
  assert.notEqual(r.status, 200); assert.equal(s.upstream().length, 1, 'the pointer read never follows a redirect');
});

test('asset: only the one accepted 302, one hop, and the pinned size and sha256; nothing else is passed on', async () => {
  const pack = makePack();
  let s = setup({ pack, assetApi: () => new Response('direct', { status: 200 }) }), r = await s.run();
  assert.equal(r.status, 502); assert.equal(await code(r), 'KIS_STOCK_ASSET_REDIRECT'); assert.equal(s.upstream().length, 2);
  s = setup({ pack, assetApi: () => new Response(null, { status: 302, headers: { Location: 'https://example.invalid/x' } }) }); r = await s.run();
  assert.equal(r.status, 502); assert.equal(await code(r), 'KIS_STOCK_ASSET_REDIRECT'); assert.equal(s.upstream().length, 2);
  s = setup({ pack, target: () => new Response(null, { status: 302, headers: { Location: SIGNED } }) }); r = await s.run();
  assert.equal(r.status, 502); assert.equal(await code(r), 'KIS_STOCK_ASSET_REDIRECT'); assert.equal(s.upstream().length, 3, 'no second hop');
  s = setup({ pack, target: () => new Response(makePack('candidate').gz, { status: 200 }) }); r = await s.run();
  assert.equal(r.status, 502); assert.equal(await code(r), 'KIS_STOCK_PIN', 'another asset under the pinned id is refused');
  s = setup({ pack, target: () => new Response(Buffer.concat([pack.gz, Buffer.from('x')]), { status: 200 }) }); r = await s.run();
  assert.equal(r.status, 502); assert.equal(await code(r), 'KIS_STOCK_PIN', 'a body over the pinned size is cut off');
  s = setup({ pack, target: () => new Response('gone', { status: 404 }) }); r = await s.run();
  assert.equal(r.status, 503); assert.equal(await code(r), 'UPSTREAM_UNAVAILABLE');
});

test('content is not read here: a pinned pack of any shape passes as published (the app reader refuses a wrong one)', async () => {
  const json = Buffer.from('{"not":"a pack"}', 'utf8'), gz = gzipSync(json), pack = { json, gz };
  const s = setup({ pack }), r = await s.run();
  assert.equal(r.status, 200); assert.deepEqual(new Uint8Array(await r.arrayBuffer()), new Uint8Array(gz));
});
