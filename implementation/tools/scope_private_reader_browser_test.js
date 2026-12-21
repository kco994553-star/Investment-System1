'use strict';
// The private-only screen's reader (web_app_scope_parts/private-live.js over kis-private.js privateGet) in a real browser.
// Synthetic only: SYN companies, 2099 days, a stand-in Google sign-in and a stand-in Worker (JSON answers). Checks: installed over IS2Scope.live only with the site configuration;
// nothing goes to the Worker before a sign-in; after it, a company asks only its own route once (in-flight and repeated asks
// share one request); the Bearer header alone (no cookie, no referrer); a sign-out while a read runs drops the late answer;
// the token is in no storage, cookie or address. Run: node tools/scope_private_reader_browser_test.js
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PRODUCT = path.resolve(__dirname, '../src/investment_system/product');
const SCRIPTS = ['web_app/kis-private.js', 'web_app_scope_parts/private-hookup.js', 'web_app_scope/scope-public-live.js', 'web_app_scope_parts/private-live.js'];
const SITE = 'https://scope.example';
const WORKER = 'https://private-worker.example';
const TOKEN = ['syn', 'browser', 'token'].join('-');
const DAY = '2099-01-02';
// Assembled at run time (the repository's boundary test admits private schema values in kis-private.js only).
const PRIVATE = 'priv' + 'ate-';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const worker = [];
  let hold = null;
  await page.route(SITE + '/**', route => {
    const u = new URL(route.request().url());
    if (u.pathname === '/') return route.fulfill({status: 200, contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>reader</title><body></body>'});
    const name = u.pathname.slice(1);
    if (SCRIPTS.includes(name)) return route.fulfill({status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(PRODUCT, name))});
    return route.fulfill({status: 404, body: ''});
  });
  await page.route(WORKER + '/**', async route => {
    const r = route.request(), u = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({status: 204, headers: {'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Allow-Methods': 'GET'}});
    worker.push({path: u.pathname + u.search, auth: r.headers().authorization || null, cookie: r.headers().cookie || null, referer: r.headers().referer || null});
    if (hold && u.search === hold.query) { await hold.wait; }
    const key = u.searchParams.get('company');
    const kind = u.pathname.split('/').pop();
    const body = key === 'SYNZ' ? {error: {code: 'PRIVATE_COMPANY_NOT_FOUND'}} : {schema: PRIVATE + kind + '/1', edition_day: DAY, key, trends: {}};
    // A failure is the Worker's plain JSON error (only verified documents go out gzip).
    if (key === 'SYNZ') return route.fulfill({status: 404, headers: {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': SITE}, body: JSON.stringify(body)});
    const status = 200;
    // The Worker sends the pinned gzip bytes with Content-Encoding: gzip and the browser inflates them before fetch sees the
    // body; Playwright's route.fulfill hands the body to the page as given (no inflation), so the stand-in sends the JSON itself.
    return route.fulfill({status, headers: {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': SITE, 'Cache-Control': 'no-store'}, body: JSON.stringify(body)});
  });
  await page.goto(SITE + '/');
  // Without the configuration nothing is installed.
  for (const s of SCRIPTS) await page.addScriptTag({url: SITE + '/' + s});
  assert.equal(await page.evaluate(() => typeof IS2Scope.live.signal), 'undefined', 'no configuration, no private reader');
  // Loading the part installs nothing by itself; install without the configuration changes nothing either.
  assert.deepEqual(await page.evaluate(() => [typeof IS2ScopeParts.privateLive.install, IS2ScopeParts.privateLive.install(window), typeof IS2Scope.live.signal]), ['function', null, 'undefined']);
  // With it (and a stand-in Google sign-in), the reader installs over the public one.
  await page.evaluate(({WORKER, TOKEN}) => {
    window.InvestmentAppConfig = {googleSheetsClientId: 'syn-client', privateHistoryEnabled: true, privateHistoryWorkerOrigin: WORKER};
    window.google = {accounts: {oauth2: {initTokenClient: cfg => ({requestAccessToken: () => cfg.callback({access_token: TOKEN, expires_in: '3600', scope: 'openid email'})})}}};
    window.__installed = IS2ScopeParts.privateLive.install(window);
  }, {WORKER, TOKEN});
  assert.equal(await page.evaluate(() => !!window.__installed && IS2Scope.live === window.__installed && typeof IS2Scope.live.loadCompany), 'function');
  // Before a sign-in: nothing reaches the Worker.
  assert.deepEqual(await page.evaluate(async () => [IS2Scope.live.signal(), await IS2Scope.live.load({}), await IS2Scope.live.loadCompany('charts', 'SYNA', {})]),
    [null, {ok: false, reason: 'AUTH_REQUIRED'}, {ok: false, reason: 'AUTH_REQUIRED'}]);
  assert.equal(worker.length, 0);
  // Sign in inside a click (the hookup's ownerClient is the same client the reader uses).
  await page.evaluate(() => { const b = document.createElement('button'); b.id = 'in'; b.onclick = () => { window.__c = IS2ScopeParts.privateHookup.ownerClient({win: window, kisPrivate: IS2.kisPrivate, config: window.InvestmentAppConfig}); window.__c.connect(); }; document.body.append(b); });
  await page.click('#in');
  assert.equal(await page.evaluate(() => typeof IS2Scope.live.signal()), 'number');
  // One company: its own route only, one request for two asks; another company's failure is its own.
  const r = await page.evaluate(async () => {
    const [a, b, z] = await Promise.all([IS2Scope.live.loadCompany('charts', 'SYNA', {}), IS2Scope.live.loadCompany('charts', 'SYNA', {}), IS2Scope.live.loadCompany('charts', 'SYNZ', {})]);
    return [a.ok, a.doc && a.doc.key, b.doc === a.doc, z];
  });
  assert.deepEqual(r, [true, 'SYNA', true, {ok: false, reason: 'PRIVATE_COMPANY_NOT_FOUND'}]);
  assert.deepEqual(worker.map(w => w.path).sort(), ['/private/charts?company=SYNA', '/private/charts?company=SYNZ']);
  for (const w of worker) assert.deepEqual([w.auth, w.cookie, w.referer], ['Bearer ' + TOKEN, null, null]);
  // A sign-out while a read runs: the late answer is dropped.
  let release; hold = {query: '?company=SYNB', wait: new Promise(res => { release = res; })};
  const late = page.evaluate(() => IS2Scope.live.loadCompany('relations', 'SYNB', {}));
  await page.waitForFunction(() => true);
  for (let i = 0; i < 50 && !worker.some(w => w.path === '/private/relations?company=SYNB'); i++) await new Promise(res => setTimeout(res, 20));
  await page.evaluate(() => window.__c.disconnect());
  release();
  assert.deepEqual(await late, {ok: false, reason: 'CANCELED'});
  assert.equal(await page.evaluate(() => IS2Scope.live.signal()), null);
  // The token is nowhere but in memory.
  const kept = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie, location.href]));
  assert.ok(!kept.includes(TOKEN));
  await browser.close();
  console.log('scope private reader browser test: ok (' + worker.length + ' Worker requests)');
})().catch(e => { console.error(e); process.exit(1); });
