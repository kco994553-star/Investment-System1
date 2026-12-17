// P1 private routes (PRIVATE_ROUTES_CONTRACT_P1.md §5): /private/qgv|classification|macro (whole asset) and
// /private/charts|relations|disclosures?company=<KEY> (one member by Range). Synthetic values only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const OWNER_EMAIL = ['owner', 'example.test'].join('@');
const FAKE_TOKEN = ['github', 'pat', '11SYNTHETICONLY0000000000'].join('_');
const { createHandler, HistoryRateLimiter, privateRoot, privateMember } = await import('../src/index.js');

const ORIGIN = 'https://kco994553-star.github.io';
const NOW = Date.UTC(2026, 11, 17, 3);
const API = 'https://api.github.com/repos/kco994553-star/investment-system1-kis-private';
const ROOT_URL = API + '/contents/views/private-assembly.json?ref=data';
const ASSET_HOST = 'release-assets.githubusercontent.com';
const signed = (id) => 'https://' + ASSET_HOST + '/github-production-release-asset/1/' + id + '?sp=r&sig=SYNTHETICSIGNATURE';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const KEY = 'ZZQA', OTHER = 'ZZQB';
// The root name the Worker compares against (index.js holds it the same way, as a comparison, never as a written file).
const ROOT_ID = 'private-assembly-root/1';
const bucketOf = (k) => createHash('sha256').update(k).digest()[0] >> 2;
const shardName = (b) => String(b).padStart(2, '0') + '.json';
const WHOLE = { qgv: 21, classification: 22, macro: 23 };
const COMPANY = { charts: 31, relations: 32, disclosures: 33 };

function makeWorld() {
  const assets = new Map(), shards = new Map();
  const whole = {};
  for (const [name, id] of Object.entries(WHOLE)) {
    const gz = gzipSync(Buffer.from(JSON.stringify({ route: name, synthetic: true })));
    assets.set(id, gz); whole[name] = { asset_id: id, bytes: gz.length, sha256: sha(gz) };
  }
  const perCompany = {};
  for (const [name, id] of Object.entries(COMPANY)) {
    const pad = randomBytes(100), member = gzipSync(Buffer.from(JSON.stringify({ route: name, company: KEY })));
    const asset = Buffer.concat([pad, member, randomBytes(50)]);
    assets.set(id, asset);
    const b = bucketOf(KEY), shard = Buffer.from(JSON.stringify({ route: name, asset_id: id,
      members: { [KEY]: { offset: pad.length, bytes: member.length, sha256: sha(member) } } }));
    shards.set('views/private-assembly/' + name + '/' + shardName(b), shard);
    perCompany[name] = { asset: { asset_id: id, bytes: asset.length, sha256: sha(asset) }, shards: { [shardName(b)]: { bytes: shard.length, sha256: sha(shard) } } };
  }
  const root = { schema: ROOT_ID, publication_scope: 'OWNER_PRIVATE_ONLY', edition_day: '2026-12-16',
    release_tag: 'private-assembly-20261216', generation_sha256: 'c'.repeat(64), buckets: 64, bucket_rule: 'sha256(key)[0]>>2',
    whole, per_company: perCompany, inputs: [] };
  return { assets, shards, root };
}
const memberBytes = (w, name) => {
  const e = JSON.parse(w.shards.get('views/private-assembly/' + name + '/' + shardName(bucketOf(KEY)))).members[KEY];
  return w.assets.get(COMPANY[name]).subarray(e.offset, e.offset + e.bytes);
};

class Storage {
  value; queue = Promise.resolve();
  async get() { return structuredClone(this.value); }
  async put(key, value) { this.value = structuredClone(value); }
  async transaction(callback) { const r = this.queue.then(() => callback(this)); this.queue = r.catch(() => {}); return r; }
}

function setup({ world = makeWorld(), rootResponse, shardBytes, assetBody, authStatus = 200 } = {}) {
  const clock = { now: NOW }, calls = [];
  const limiter = new HistoryRateLimiter({ storage: new Storage() }, {}, { now: () => clock.now });
  const ns = { idFromName: (n) => n, get: () => ({ fetch: (input, init) => limiter.fetch(input instanceof Request ? input : new Request(input, init)) }) };
  const env = { ALLOWED_EMAIL: OWNER_EMAIL, GOOGLE_CLIENT_ID: 'mock-client-id', HISTORY_RATE_LIMITER: ns,
    PRIVATE_REPO_READ_TOKEN: FAKE_TOKEN, PRIVATE_REPO_READ_TOKEN_EXPIRES_ON: '2027-01-31' };
  const fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === 'https://oauth2.googleapis.com/tokeninfo') {
      if (authStatus !== 200) return new Response('{}', { status: authStatus });
      return new Response(JSON.stringify({ aud: env.GOOGLE_CLIENT_ID, email: env.ALLOWED_EMAIL, email_verified: true, expires_in: '3600' }), { status: 200 });
    }
    if (url === ROOT_URL) return rootResponse ? rootResponse() : new Response(JSON.stringify(world.root), { status: 200 });
    if (url.startsWith(API + '/contents/views/private-assembly/')) {
      const path = url.slice((API + '/contents/').length).split('?')[0];
      const body = shardBytes ? shardBytes(path) : world.shards.get(path);
      return body ? new Response(body, { status: 200 }) : new Response('{}', { status: 404 });
    }
    if (url.startsWith(API + '/releases/assets/')) return new Response(null, { status: 302, headers: { Location: signed(url.split('/').pop()) } });
    if (new URL(url).hostname === ASSET_HOST) {
      const id = Number(new URL(url).pathname.split('/').pop()), bytes = assetBody ? assetBody(id) : world.assets.get(id);
      const range = init?.headers?.Range;
      if (!range) return new Response(bytes, { status: 200 });
      const [first, last] = range.slice('bytes='.length).split('-').map(Number);
      return new Response(bytes.subarray(first, last + 1), { status: 206, headers: { 'Content-Range': 'bytes ' + first + '-' + last + '/' + bytes.length } });
    }
    throw new Error('unexpected upstream in test: ' + url.split('?')[0]);
  };
  const handler = createHandler({ fetch, now: () => clock.now });
  const run = (path, { method = 'GET', auth = true } = {}) => {
    clock.now += 10_000;   // past the shared request spacing
    const headers = { Origin: ORIGIN };
    if (auth) headers.Authorization = 'Bearer fake-access-token';
    return handler(new Request('https://private-worker.example' + path, { method, headers }), env);
  };
  return { run, calls, world, upstream: () => calls.filter((c) => c.url !== 'https://oauth2.googleapis.com/tokeninfo') };
}
async function code(r) {
  const t = await r.text();
  assert.doesNotMatch(t, /github_pat_|SYNTHETICONLY|SYNTHETICSIGNATURE|release-assets|mock-client-id|owner@|example\.test/);
  return JSON.parse(t).error.code;
}
function safeHeaders(r) {   // §5-7: never a token, an asset URL or a Location
  assert.equal(r.headers.get('Location'), null);
  for (const [k, v] of r.headers) assert.doesNotMatch(k + ': ' + v, /github_pat_|SYNTHETIC|release-assets/);
  assert.equal(r.headers.get('Cache-Control'), 'private, no-store, max-age=0');
}

test('whole routes: root → asset API → one hop; the pinned gzip bytes go out as published', async () => {
  for (const [name, id] of Object.entries(WHOLE)) {
    const s = setup(), r = await s.run('/private/' + name);
    assert.equal(r.status, 200, name); safeHeaders(r);
    assert.equal(r.headers.get('Content-Encoding'), 'gzip');
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), new Uint8Array(s.world.assets.get(id)));
    const ups = s.upstream();
    assert.deepEqual(ups.map((c) => c.url.split('?')[0]), [ROOT_URL.split('?')[0], API + '/releases/assets/' + id, signed(id).split('?')[0]]);
    assert.equal(ups[2].init.headers.Authorization, undefined, 'no credential on the asset hop');
  }
});

test('per-company routes: root → pinned shard → asset API → one Range read of the member', async () => {
  for (const name of Object.keys(COMPANY)) {
    const s = setup(), r = await s.run('/private/' + name + '?company=' + KEY);
    assert.equal(r.status, 200, name); safeHeaders(r);
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), new Uint8Array(memberBytes(s.world, name)));
    const ups = s.upstream();
    assert.equal(ups.length, 4);
    assert.match(ups[1].url, new RegExp('/contents/views/private-assembly/' + name + '/' + shardName(bucketOf(KEY))));
    assert.match(ups[3].init.headers.Range, /^bytes=100-\d+$/);
  }
});

test('§5-1: only the exact path, method and query; anything else is REQUEST_INVALID before any read', async () => {
  for (const path of ['/private/qgv?x=1', '/private/qgv?', '/private/qgv#', '/private/macro?company=' + KEY,
    '/private/charts', '/private/charts?company=' + KEY + '&x=1', '/private/charts?company=zzqa', '/private/charts?company=%5AZQA',
    '/private/charts?company=' + KEY + '#', '/private/relations?symbol=' + KEY, '/private/disclosures?company=ZZQAAAAAAAA']) {
    const s = setup(), r = await s.run(path);
    assert.equal(r.status, 400, path); assert.equal(await code(r), 'REQUEST_INVALID', path); assert.equal(s.calls.length, 0, path);
  }
  for (const path of ['/private/qgv/', '/private/QGV', '/private/charts/x']) {
    const s = setup(), r = await s.run(path);
    assert.equal(r.status, 404, path); assert.equal(await code(r), 'ROUTE_NOT_FOUND', path);
  }
  for (const path of ['/private/qgv', '/private/charts?company=' + KEY]) {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD']) {
      const s = setup(), r = await s.run(path, { method });
      assert.equal(r.status, 400, method + ' ' + path);
      if (method !== 'HEAD') assert.equal(await code(r), 'REQUEST_INVALID', method);
      assert.equal(s.calls.length, 0, method);
    }
  }
  // The older routes keep their 405 (unchanged contract).
  const old = setup(), r405 = await old.run('/kis/status', { method: 'POST' });
  assert.equal(r405.status, 405); assert.equal(await code(r405), 'METHOD_NOT_ALLOWED');
});

test('§5-2: no root, or the route missing from the root, is PRIVATE_NOT_READY', async () => {
  let s = setup({ rootResponse: () => new Response('{}', { status: 404 }) });
  let r = await s.run('/private/qgv');
  assert.equal(r.status, 503); assert.equal(await code(r), 'PRIVATE_NOT_READY'); assert.equal(s.upstream().length, 1);
  const w = makeWorld(); delete w.root.whole.macro; delete w.root.per_company.relations;
  s = setup({ world: w });
  r = await s.run('/private/macro'); assert.equal(await code(r), 'PRIVATE_NOT_READY');
  r = await s.run('/private/relations?company=' + KEY); assert.equal(await code(r), 'PRIVATE_NOT_READY');
  r = await s.run('/private/qgv'); assert.equal(r.status, 200, 'other entries still answer');
});

test('root schema and scope: PRIVATE_ROOT_INVALID', async () => {
  const ok = makeWorld().root;
  assert.equal(privateRoot(ok), ok);
  for (const bad of [{ ...ok, publication_scope: 'PUBLIC' }, { ...ok, schema: ROOT_ID.replace('/1', '/2') }, { ...ok, release_tag: 'private-assembly-20261215' },
    { ...ok, bucket_rule: 'sha256(symbol)[0]>>2' }, { ...ok, buckets: 32 }, { ...ok, inputs: {} }, { ...ok, extra: 1 }, { ...ok, edition_day: '2026-02-30' }]) {
    assert.equal(privateRoot(bad), null);
    const w = makeWorld(); w.root = bad;
    const r = await setup({ world: w }).run('/private/qgv');
    assert.equal(r.status, 502); assert.equal(await code(r), 'PRIVATE_ROOT_INVALID');
  }
});

test('§5-3: a one-byte pin, shard or member mismatch gives the fixed code and no bytes', async () => {
  // Whole asset one byte different.
  let s, w = makeWorld(); w.root.whole.qgv.sha256 = 'f'.repeat(64);
  let r = await setup({ world: w }).run('/private/qgv');
  assert.equal(r.status, 502); assert.equal(await code(r), 'PRIVATE_ASSET_INVALID');
  // Shard bytes one byte different from its pin.
  w = makeWorld();
  s = setup({ world: w, shardBytes: (p) => { const b = Buffer.from(w.shards.get(p)); b[b.length - 2] ^= 1; return b; } });
  r = await s.run('/private/charts?company=' + KEY);
  assert.equal(r.status, 502); assert.equal(await code(r), 'PRIVATE_SHARD_INVALID');
  assert.equal(s.upstream().length, 2, 'no asset read after a bad shard');
  // Member bytes one byte different from the shard entry.
  w = makeWorld();
  s = setup({ world: w, assetBody: (id) => { const b = Buffer.from(w.assets.get(id)); b[150] ^= 1; return b; } });
  r = await s.run('/private/charts?company=' + KEY);
  assert.equal(r.status, 502); assert.equal(await code(r), 'PRIVATE_ASSET_INVALID');
  // Shard route / asset id differing from the root, or a member outside its asset.
  const asset = makeWorld().root.per_company.charts.asset;
  const good = { route: 'charts', asset_id: asset.asset_id, members: { [KEY]: { offset: 0, bytes: 10, sha256: 'a'.repeat(64) } } };
  assert.notEqual(privateMember(good, 'charts', asset, KEY), 'INVALID');
  assert.equal(privateMember(good, 'charts', asset, OTHER), 'MISSING');
  for (const bad of [{ ...good, route: 'relations' }, { ...good, asset_id: asset.asset_id + 1 }, { ...good, extra: 1 },
    { ...good, members: { [KEY]: { offset: asset.bytes - 5, bytes: 10, sha256: 'a'.repeat(64) } } },
    { ...good, members: { [KEY]: { offset: 0, bytes: 262_145, sha256: 'a'.repeat(64) } } }]) {
    assert.equal(privateMember(bad, 'charts', asset, KEY), 'INVALID');
    w = makeWorld();
    const body = Buffer.from(JSON.stringify(bad)), path = 'views/private-assembly/charts/' + shardName(bucketOf(KEY));
    w.shards.set(path, body); w.root.per_company.charts.shards[shardName(bucketOf(KEY))] = { bytes: body.length, sha256: sha(body) };
    r = await setup({ world: w }).run('/private/charts?company=' + KEY);
    assert.equal(r.status, 502); assert.equal(await code(r), 'PRIVATE_SHARD_INVALID');
  }
});

test('a key not in its bucket shard is PRIVATE_COMPANY_NOT_FOUND', async () => {
  const w = makeWorld(), b = bucketOf(OTHER);
  if (b !== bucketOf(KEY)) {
    for (const name of Object.keys(COMPANY)) {
      const body = Buffer.from(JSON.stringify({ route: name, asset_id: COMPANY[name], members: {} }));
      w.shards.set('views/private-assembly/' + name + '/' + shardName(b), body);
      w.root.per_company[name].shards[shardName(b)] = { bytes: body.length, sha256: sha(body) };
    }
  }
  const r = await setup({ world: w }).run('/private/disclosures?company=' + OTHER);
  assert.equal(r.status, 404); assert.equal(await code(r), 'PRIVATE_COMPANY_NOT_FOUND');
});

test('§5-4: an over-cap asset is refused before it is read; a longer body is cut at the pin', async () => {
  let w = makeWorld(); w.root.whole.macro.bytes = 1_800_001;
  let s = setup({ world: w }), r = await s.run('/private/macro');
  assert.equal(await code(r), 'PRIVATE_ASSET_INVALID'); assert.equal(s.upstream().length, 1, 'refused from the root alone');
  w = makeWorld();
  s = setup({ world: w, assetBody: (id) => Buffer.concat([w.assets.get(id), randomBytes(5_000_000)]) });
  r = await s.run('/private/qgv');
  assert.equal(r.status, 502); assert.equal(await code(r), 'PRIVATE_ASSET_INVALID');
});

test('§5-5: without sign-in the answer is AUTH_FORBIDDEN and no GitHub read happens', async () => {
  for (const path of ['/private/qgv', '/private/charts?company=' + KEY]) {
    const s = setup({ authStatus: 400 }), r = await s.run(path);
    assert.equal(r.status, 403, path); assert.equal(await code(r), 'AUTH_FORBIDDEN');
    assert.equal(s.upstream().length, 0);
    const n = setup(), r2 = await n.run(path, { auth: false });
    assert.equal(r2.status, 403); assert.equal(n.calls.length, 0);
  }
});

test('§5-7: error answers carry no token, asset URL or Location either', async () => {
  const w = makeWorld(); w.root.whole.qgv.sha256 = 'f'.repeat(64);
  const r = await setup({ world: w }).run('/private/qgv');
  safeHeaders(r); await code(r);
});
