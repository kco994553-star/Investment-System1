'use strict';
// Stage-0 scope screen preview (SCREEN_SPEC_20261129.md §10-§11; owner 11/30, published by PR-C). Builds the real Pages
// artifact with the deploy CLI (tools/build_pages_cockpit.py, which writes the three files since PR-C), checks them against an
// explicitly preview-off build and their pins, runs the Pages guard on it, serves it and walks the §11 public-zone
// path in Chromium at 390 and 1440 (and checks 320 for overflow):
//   전체 시장 → 정보기술 → 반도체·전자부품 → QGV 필터 적용 → 같은 범위에서 QGV 설정 미리보기 → 비공개로 바꾸면 「로그인 필요」
// plus 「그 밖 (분류 전)」, the single-sub-industry skip, row preview / open, the bottom sheet and keyboard use. At every step:
// no horizontal overflow, tap targets of 44 px, yellow on the current tab only, a 「예시 자료」 chip on every card, NA in grey.
// Network: every request is one of the page's own static files or, since the owner's 12/4 public-zone connection, one of the two
// same-origin public files the site's own readers name (central publication, company names); no Worker, Google, KIS or other
// host, also after the switch to 비공개; no CSP violation, no console or page error; device storage: only the device store's two keys (recent searches, ★ favourites).
// Two data cases: the walk below runs with the central publication not published (404: the band says so and the example data
// stays, every card 「예시 자료」); liveWalk serves the synthetic central publication of qgv_official_fixture.js and a synthetic
// names table and checks the connected tabs (리더보드, QGV 설정 at 전체 시장) on real-data rules: the publication's own ranks,
// scores and reasons, the real basis day instead of 「예시 자료」, no sector card before the public classification file, and
// 「예시 자료」 kept on the tabs that are not connected.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const site = require('./web_app_test_site');
const OP_FIX = require('./operating_disclosures_fixture');
const FIN_FIX = require('./financial_charts_fixture');
const { ROOT } = require('./web_app_reuse');
// The published-part sources (Codex), injected as the page would load them once Main lists them.
const PART_SRC = (name) => fs.readFileSync(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope_parts', name), 'utf8');

const OWN = new Set(['app-scope.html', 'app.css', 'app-scope.css', 'core.js', 'parts.js', 'qgv-v2.js', 'type-config-defaults.js',
  'dcf-parameters-defaults.js', 'forward-validation.js', 'qgv-official.js', 'entity-search.js', 'sec-disclosures.js', 'news-signals.js', 'public-screens.js', 'macro-lights.js', 'macro-evidence.js', 'screen-prompts-live.js', 'macro-cycle-ring.js', 'action.js', 'data.js', 'store.js', 'sec-qgv2.js', 'app-config.js', 'kis-private.js', 'chart-bars.js', 'chart-indicators.js', 'pattern-config-defaults.js', 'pattern-engine.js', 'scope-part-qgv-detail.js', 'scope-part-operating-disclosures.js', 'scope-part-private-hookup.js', 'scope-part-stat-radar-values.js', 'scope-part-event-price-response.js', 'scope-part-private-market-phase.js', 'scope-part-private-live.js', 'scope-part-technical.js', 'app-scope.js', 'jua-regular-ksx1001.woff2']);
const OFFICIAL_FILE = 'qgv-official.json', NAMES_FILE = 'company-names-ko.json', SEC_FILE = 'sec-disclosures.json', NEWS_FILE = 'news-signals.json',
  MACRO_FILE = 'macro-evidence.json', LIGHTS_FILE = 'macro-screen.json',
  DATA = new Set([OFFICIAL_FILE, NAMES_FILE, SEC_FILE, NEWS_FILE, MACRO_FILE, LIGHTS_FILE, 'sec-disclosures-operating.json', 'operating-display-axes.json', 'company-financial-charts.json']);
// Synthetic public lights (the shape tools/macro_lights_browser_test.js uses): employment and curve lit, inflation not.
const LIGHTS_FIX = (() => { const A = 'a'.repeat(64), B = 'b'.repeat(64), AT = '2026-01-01T00:00:00+00:00', p = structuredClone(require('./empty_public_screens.js').EMPTY[LIGHTS_FILE]);
  p.state = 'LIVE'; p.sources = [{ agency: 'BLS', sha256: A, acquired_at: AT }, { agency: 'TREASURY', sha256: B, acquired_at: AT }];
  const L = p.data.macro_lights_v1.lights;
  Object.assign(L.employment, { state: 'LIVE', lit: true, reason: 'LIT', as_of: '2025-12', inputs: [{ sha256: A, acquired_at: AT }], values: { period: '2025-12', avg3: 4.6, low12: 4.0, low12_count: 12, gap: 0.6 } });
  Object.assign(L.inflation, { state: 'LIVE', lit: false, reason: 'NOT_LIT', as_of: '2025-12', inputs: [{ sha256: A, acquired_at: AT }], values: { period: '2025-12', base_period: '2024-12', yoy: 0.03 } });
  Object.assign(L.curve, { state: 'LIVE', lit: true, reason: 'LIT', as_of: '2025-12-31', inputs: [{ sha256: B, acquired_at: AT }], values: { date: '2025-12-31', ten_year: 4.2, three_month: 4.5, spread: -0.3, run_days: 25 } });
  return p; })();
const LIGHTS_API = require(path.join(__dirname, '../src/investment_system/product/web_assets/macro-lights.js'));
const MACRO_TEXT = fs.readFileSync(path.join(__dirname, '../tests/fixtures/macro_evidence/browser_payload.json'), 'utf8'), MACRO_FIX = JSON.parse(MACRO_TEXT),
  MACRO_API = require(path.join(__dirname, '../src/investment_system/product/web_assets/macro-evidence.js'));
const SEC_FIX = require('./sec_disclosures_fixture.js'), NEWS_FIX = require('./news_signals_fixture.js'), NEWS_API = require(path.join(__dirname, '../src/investment_system/product/web_assets/news-signals.js'));
const O = require('./qgv_official_fixture.js');
// Chromium logs a fetch answered 404 as a console error; only that line, for the two data files, is expected.
const notFound = (t) => /Failed to load resource: the server responded with a status of 404/.test(t);
const SCOPE_FILES = ['app-scope.html', 'app-scope.js', 'app-scope.css'];
// Screen parts published beside the three files (build_scope_preview.PUBLISHED_PARTS, DC-118; PUBLISHED_UNLOADED_PARTS, owner 12/6).
const PART_FILES = ['scope-part-qgv-detail.js', 'scope-part-operating-disclosures.js', 'scope-part-private-hookup.js',
  // owner 12/7: published before the page loads them (PUBLISHED_UNLOADED_PARTS, PUBLISHED_BUNDLED_PARTS)
  'scope-part-stat-radar-values.js', 'scope-part-event-price-response.js', 'scope-part-technical.js', 'scope-part-private-market-phase.js',
  // #806 (D-1216-6 P2): the private reader; #807 loads it (tag after the market-phase part, installed by the public reader's loader)
  'scope-part-private-live.js'];
const YELLOW = /rgba?\(255, 228, 92/;
// 기업 성격 두 축 (Codex part displayAxes, #757): a synthetic, shape-valid file of exactly 504 rows. `rows` names the cases;
// every other row is the plain one. Padding ids only fill the count.
const AX_FILE = 'operating-display-axes.json', AX_PLAIN = { growth: 'medium', cycle: 'not_cyclical', tags: [], stale: false, reasons: [] };
function axesDoc(rows, without = []) {
  const ids = [...Object.keys(rows), ...Object.keys(O.PUB.rows).filter((k) => /^(?:NYSE|NASDAQ|BATS):[A-Z][A-Z0-9.]{0,15}$/.test(k) && !(k in rows) && !without.includes(k))];
  for (let i = 0; ids.length < 504; i++) ids.push('BATS:ZZ' + String.fromCharCode(65 + Math.floor(i / 26) % 26, 65 + i % 26) + 'Q');
  return { version: 'operating-display-axes/1', as_of: '2026-12-06T03:18:24.994944Z', records: Object.fromEntries(ids.slice(0, 504).map((k) => [k, structuredClone(rows[k] || AX_PLAIN)])) };
}
const routeAxes = (context, doc) => context.route('**/' + AX_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(doc) }));
const axesOf = (page) => page.$eval('[data-card=company]', (c) => { const b = c.querySelector('[data-axes]'); return b ? { pills: [...b.querySelectorAll('.pill')].map((x) => x.textContent), notes: [...b.querySelectorAll('[data-ax-note]')].map((x) => x.dataset.axNote), guides: [...b.querySelectorAll('[data-ax-guide]')].map((x) => [x.dataset.axGuide, x.querySelectorAll('li').length, x.open]), basis: b.querySelector('[data-axes-basis]').textContent, text: b.textContent } : null; });

function buildPages() {
  // The deploy CLI as the workflows run it: since PR-C (SCOPE_PREVIEW_PUBLISH True) it writes the three files itself.
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'web-app-scope-'));
  fs.rmSync(out, { recursive: true });
  execFileSync('python3', [path.join(ROOT, 'implementation/tools/build_pages_cockpit.py'), '--out', out], { stdio: ['ignore', 'ignore', 'inherit'] });
  const built = fs.readdirSync(out);
  for (const f of SCOPE_FILES) assert.ok(built.includes(f), `published: the deploy build writes ${f}`);
  // The same build with the preview explicitly off, in its own directory: it differs by exactly the three files.
  const off = fs.mkdtempSync(path.join(os.tmpdir(), 'web-app-scope-off-'));
  fs.rmSync(off, { recursive: true });
  execFileSync('python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); import build_pages_cockpit as b; b.build_public_cockpit(sys.argv[2], scope_preview=False)',
    path.join(ROOT, 'implementation/tools'), off], { stdio: ['ignore', 'ignore', 'inherit'] });
  same(built.filter((f) => !fs.readdirSync(off).includes(f)).sort(), [...SCOPE_FILES, ...PART_FILES].sort(), 'the preview adds exactly the three files and the published parts');
  // Pinned bytes: the three files and the two existing entry points equal their APPROVED_SHA256 pins.
  const pins = JSON.parse(execFileSync('python3', ['-c', 'import json, sys; sys.path.insert(0, sys.argv[1]); import pages_artifact_guard as g; '
    + 'print(json.dumps({n: g.APPROVED_SHA256[n] for n in sys.argv[2:]}))', path.join(ROOT, 'implementation/tools'), ...SCOPE_FILES, 'app.html', 'index.html'], { encoding: 'utf8' }));
  const crypto = require('node:crypto');
  for (const [name, pin] of Object.entries(pins)) same(crypto.createHash('sha256').update(fs.readFileSync(path.join(out, name))).digest('hex'), pin, name + ' pinned bytes');
  fs.rmSync(off, { recursive: true, force: true });
  const receipt = JSON.parse(execFileSync('python3', [path.join(ROOT, 'implementation/tools/pages_artifact_guard.py'), '--artifact-dir', out], { encoding: 'utf8' }));
  assert.equal(receipt.pages_artifact_guard, 'PASS', JSON.stringify(receipt));
  assert.equal(receipt.files_scanned, built.length);
  return out;
}

// Counts every device-storage touch the screen may not make, and CSP violations. The only storage the screen uses is the device
// store's localStorage keys: recent searches and ★ favourites (owner DC-42), and the old ring's macro estimate record that 내 판단
// writes (owner 12/12 07:26 KST, no new key): any other localStorage key, key()/clear(),
// sessionStorage, or an IndexedDB open / delete counts. Allowed writes are listed in __writes.
function trap() {
  window.__storage = 0; window.__csp = 0; window.__writes = [];
  const ALLOW = new Set(['investment.web.v1.recent-search', 'investment.web.v1.company-favorites', 'investment.web.v1.macro-cycle-user-estimate']), LS = window.localStorage;
  for (const m of ['getItem', 'setItem', 'removeItem', 'key', 'clear']) {
    const f = Storage.prototype[m];
    Storage.prototype[m] = function (k, ...rest) {
      if (this !== LS || m === 'key' || m === 'clear' || !ALLOW.has(String(k))) window.__storage++;
      else if (m !== 'getItem') window.__writes.push(m + ' ' + k);
      return f.call(this, k, ...rest);
    };
  }
  for (const m of ['open', 'deleteDatabase']) { const f = IDBFactory.prototype[m]; IDBFactory.prototype[m] = function (...a) { window.__storage++; return f.apply(this, a); }; }
  document.addEventListener('securitypolicyviolation', () => { window.__csp++; });
}

let phase = 'START', checks = 0;
const ok = (v, m) => { assert.ok(v, m); checks++; };
const same = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };

async function invariants(page, label) {
  const r = await page.evaluate(() => {
    const vis = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const yellow = [];
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      const v = [s.backgroundColor, s.backgroundImage, s.borderTopColor, s.borderBottomColor, s.borderLeftColor, s.borderRightColor, s.color, s.boxShadow, s.outlineColor].join(' ');
      if (/rgba?\(255, 228, 92/.test(v)) yellow.push(el.className || el.tagName);
    }
    // Owner 12/5 (DC-107): 44 px touch targets on a finger device at any width; only where a mouse points (pointer: fine) the
    // 시안's small chips, at least the 24 px target of WCAG 2.2 (2.5.8).
    const min = matchMedia('(pointer: fine)').matches ? 24 : 44, small = [];
    for (const el of document.querySelectorAll('button, a[href], select, input:not([type=checkbox]):not([type=radio]), [role=tab]')) {
      if (!vis(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.height < min - 0.5 || b.width < min - 0.5) small.push((el.dataset.k || el.textContent).slice(0, 30) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
    }
    for (const el of document.querySelectorAll('input[type=checkbox], input[type=radio]')) {
      const l = el.closest('label');
      if (vis(el) && (!l || l.getBoundingClientRect().height < min - 0.5)) small.push('checkbox ' + (el.dataset.k || ''));
    }
    // Short labels (a 3-letter path step such as 에너지) must not depend on the font for their width: the control itself
    // keeps a minimum width at the target size (Codex #664 review, 40x44 under another font).
    for (const el of document.querySelectorAll('.sc-crumb, .sc-zone button, .sc-tab, .sc-seg button, .chip, .btn, .sc-fab')) {
      if (vis(el) && !(parseFloat(getComputedStyle(el).minWidth) >= min - 0.5)) small.push('min-width ' + (el.dataset.k || el.textContent).slice(0, 30));
    }
    // No label cut off inside a joined switch (owner 12/5: 「값 범위」, 「중앙값 이하」 on PC).
    const clipped = [...document.querySelectorAll('.sc-seg button')].filter((b) => vis(b) && (b.scrollWidth > b.clientWidth + 0.5 || b.scrollHeight > b.clientHeight + 0.5)).map((b) => b.textContent);
    const cards = [...document.querySelectorAll('[data-card]')];
    const nas = [...document.querySelectorAll('[data-na]')];
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      bodyOverflow: document.body.scrollWidth - window.innerWidth,
      yellow, current: document.querySelectorAll('.sc-tab-on').length, small, clipped,
      cardsWithoutChip: cards.filter((c) => !c.querySelector(':scope [data-example-chip], :scope [data-basis-chip]')).map((c) => c.dataset.card),
      naBad: nas.filter((n) => n.textContent !== 'NA' || getComputedStyle(n).color !== 'rgb(92, 92, 92)').length,
      zero: nas.length, storage: window.__storage, csp: window.__csp,
    };
  });
  ok(r.overflow <= 0 && r.bodyOverflow <= 0, `${label}: horizontal overflow ${r.overflow}/${r.bodyOverflow}`);
  same(r.yellow, ['sc-tab sc-tab-on'], `${label}: yellow only on the current tab`);
  same(r.current, 1, `${label}: one current tab`);
  same(r.small, [], `${label}: tap targets under the minimum`);
  same(r.clipped, [], `${label}: joined switch labels shown in full`);
  same(r.cardsWithoutChip, [], `${label}: every card has a 예시 자료 or basis-day chip`);
  same(r.naBad, 0, `${label}: NA is grey NA`);
  same([r.storage, r.csp], [0, 0], `${label}: no storage touch outside the two device-store keys, no CSP violation`);
}
const crumbs = (page) => page.$$eval('.sc-crumbs li', (l) => l.map((x) => (x.querySelector('[data-crumb]') || x).textContent.trim()));
// Cell texts without the small code line under the name (owner 12/5); codeLines reads that line (code · QG 참고 n).
const tableRows = (page) => page.$$eval('[data-rank-table] tbody tr', (rs) => rs.map((r) => [...r.cells].map((c) => {
  const x = c.cloneNode(true); for (const e of x.querySelectorAll('[data-code]')) e.remove(); return x.textContent.trim(); })));
const codeLines = (page) => page.$$eval('[data-rank-table] tbody tr', (rs) => rs.map((r) => { const e = r.querySelector('[data-code]'); return e ? e.textContent : ''; }));
// Group score (axes as columns, mean and median as rows): [axis, mean, median, valid / members] of one axis.
const stat = (page, k) => page.evaluate((k) => [document.querySelector(`[data-stats] thead th:nth-child(${['total', 'q', 'g', 'v'].indexOf(k) + 2})`).textContent.trim(),
  ...['mean', 'median'].map((r) => document.querySelector(`[data-stat-row=${r}] [data-stat=${k}]`).textContent.trim()),
  document.querySelector(`[data-valid=${k}]`).textContent.trim() + ' / ' + document.querySelector('[data-members]').textContent.trim()], k);
const heads = (page) => page.$$eval('[data-rank-table] thead th', (h) => h.map((x) => x.textContent.trim()));
// 「더 보기」 lengthens the page 20 rows at a time (decision 103): press it until the whole list is on the screen.
async function showAll(page) { for (let i = 0; i < 60 && await page.locator('[data-k=more]').count(); i++) await page.click('[data-k=more]'); }
const pagePos = (page) => page.$eval('[data-page-pos]', (e) => e.textContent);
const counts = (page, sel = '[data-table-counts]') => page.$eval(sel, (e) => e.textContent.trim());

async function enterSmall(page, name, pc) {
  const card = page.locator(`[data-small="${name}"] .sc-small-btn`);
  if (pc) { await card.click(); return; }
  await card.click();
  ok(await page.locator(`[data-small="${name}"] .sc-small-btn`).getAttribute('aria-expanded') === 'true', `${name}: opens in place`);
  ok(await page.locator(`[data-small="${name}"] .sc-top5`).count() <= 1, 'top 5 list');
  await page.locator(`[data-small="${name}"] [data-k$="-enter"]`).click();
}
async function openFilter(page, pc) {
  if (pc) return page.locator('[data-filter=side]');
  await page.click('[data-k=fab]');
  await page.waitForFunction(() => { const s = document.querySelector('[data-sheet]'); return s && s.classList.contains('sc-sheet-up') && Math.abs(s.getBoundingClientRect().bottom - innerHeight) < 1; });
  const g = await page.$eval('[data-sheet]', (s) => { const b = s.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, role: s.getAttribute('role'), modal: s.getAttribute('aria-modal'), h: innerHeight }; });
  ok(g.role === 'dialog' && g.modal === 'true' && g.top > 0 && Math.abs(g.bottom - g.h) < 1, 'filter sheet rises from the bottom');
  return page.locator('[data-sheet]');
}

// #723 reviews (Codex d7f01f1b, bot fb3959ce): the pager row stays inside the card on every page — a 320px phone, the
// three-column PC layout at 1024px (touch or mouse), a wide screen, and a window resized after the page opened. The number of
// page numbers follows the row's measured width (3 to 7), each target 44px, one row.
async function narrowPager(browser, server) {
  const measure = (page) => page.$eval('[data-pager]', (n) => {
    const card = n.closest('[data-card]'), box = card.getBoundingClientRect(), cs = getComputedStyle(card), left = box.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth), right = box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    const b = [...n.querySelectorAll('button')].map((x) => x.getBoundingClientRect()), tap = parseFloat(getComputedStyle(n).getPropertyValue('--tap'));
    return { inside: b.every((r) => r.left >= left - 0.5 && r.right <= right + 0.5), fits: n.scrollWidth <= n.clientWidth, small: b.filter((r) => r.width < tap || r.height < tap).length, tap,
      rows: new Set(b.map((r) => Math.round(r.top))).size, numbers: b.length - 2, room: Math.max(3, Math.min(7, Math.floor((n.clientWidth - 2 * tap - 26) / tap))),
      text: [...n.querySelectorAll('button')].map((x) => x.textContent + (x.getAttribute('aria-current') ? '*' : '')).join(' '), over: document.documentElement.scrollWidth - innerWidth };
  });
  const check = async (page, label, touch = true, pages = 6) => {
    const m = await measure(page);
    same([m.inside, m.fits, m.small, m.rows, m.numbers, m.over <= 0, m.tap >= (touch ? 44 : 1)], [true, true, 0, 1, Math.min(pages, m.room), true, true], `${label}: inside the card, one row, full-size targets (${m.tap}px), as many numbers as fit — ${m.text}`);
    ok(m.text.includes('1') && m.text.includes(String(pages)) && m.text.includes('*'), `${label}: first, last and this page are there`);
    return m;
  };
  const seen = new Set();
  for (const [width, touch] of [[320, true], [349, true], [350, true], [379, true], [380, true], [414, true], [1024, true], [1024, false], [1100, false], [1440, false]]) {
    const context = await browser.newContext({ viewport: { width, height: 700 }, hasTouch: touch }), page = await context.newPage();
    await page.addInitScript(trap);
    await page.goto(server.base + 'app-scope.html');
    await page.waitForSelector('[data-pager]');
    for (const step of ['first', 'next', 'next', 'last']) {
      if (step === 'next') await page.click('[data-k=page-next]');
      if (step === 'last') await page.click('[data-k=page-6]');
      seen.add((await check(page, `${width}px${touch ? ' touch' : ''} pager (${step})`, touch)).numbers);
    }
    if (width === 414) { // a window made narrower after the page opened draws the row again
      await page.setViewportSize({ width: 320, height: 700 });
      await page.waitForFunction(() => document.querySelectorAll('[data-pager] button').length === 5);
      await check(page, '414px → 320px pager');
      await page.setViewportSize({ width: 414, height: 700 });
      await page.waitForFunction(() => document.querySelectorAll('[data-pager] button').length === 7);
      await check(page, '320px → 414px pager');
    }
    await context.close();
  }
  same([...seen].sort(), [3, 4, 5, 6], 'the widths tried reach three, four, five and all six numbers');
}

// 비공개 구역 with the synthetic supplier (contract §9): the test server answers the published part's own name with a test copy
// whose supplier is the synthetic pack (made in the test by syntheticPack(), never committed or published) and whose clock is
// the pack's day. The screen code has no test branch: only the response differs.
const PRIVATE_PARTS = path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope_parts');
function hookupCopy({ signedIn = true, lateDays = 0, drop = null, empty = false, edit = null } = {}) {
  const pack = require(path.join(PRIVATE_PARTS, 'private-pack-synthetic.js')).syntheticPack();
  if (drop) delete pack.sections[drop]; if (empty) pack.sections = {}; if (edit) edit(pack);
  return { pack, body: fs.readFileSync(path.join(PRIVATE_PARTS, 'private-hookup.js'), 'utf8')
    + `\n;(function(){const api=globalThis.IS2ScopeParts.privateHookup,PACK=${JSON.stringify(pack)};let NOW=Date.parse(PACK.evaluation_day+'T23:59:00Z')+${lateDays}*86400000;globalThis.__late=(d)=>{NOW+=d*86400000;};`
    // __endSession is the test's own handle on the supplier (outside the screen): a session that ends without the screen's button.
    // __swapSession replaces the session at once (signed out and in again between two looks of the screen); __fetches lists
    // what the supplier was asked, in order.
    + `let SUP=null;globalThis.__endSession=()=>SUP.disconnect();globalThis.__swapSession=()=>{SUP.disconnect();SUP.connect();};globalThis.__fetches=[];globalThis.__session=()=>SUP?SUP.session():null;`
    + `globalThis.IS2ScopeParts.privateHookup=Object.freeze({...api,kisSupplier:()=>{SUP=api.syntheticSupplier(PACK,{signedIn:${signedIn}});return Object.freeze({...SUP,fetch:(s,p,g)=>{globalThis.__fetches.push(s);return SUP.fetch(s,p,g);}});},createHookup:(o)=>api.createHookup({...o,now:()=>NOW})});})();` };
}
async function privateZone(browser, server) {
  const SECTIONS = ['operating_pack', 'market_snapshot', 'valuation_rows', 'stat_radar', 'peer_comparisons', 'quotes', 'technical_indicators', 'pattern_rows', 'holdings'];
  const open = async (width, options) => {
    const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: width < 1024 }), page = await context.newPage();
    await page.addInitScript(trap);
    const seen = [], errors = [], copy = hookupCopy(options);
    page.on('request', (r) => seen.push(r.url()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await context.route('**/scope-part-private-hookup.js*', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: copy.body }));
    await page.goto(server.base + 'app-scope.html');
    await page.waitForSelector('[data-rank-table]');
    await page.click('[data-k=zone-private]');
    await page.locator('[data-priv-strip], [data-priv-list]').first().waitFor();
    return { context, page, seen, errors, day: copy.pack.evaluation_day };
  };
  // Signed in, the zone is the same screens under a strip; the board of the seven sections opens from the strip.
  const showBoard = async (page) => { if (!await page.locator('[data-priv-list]').count()) await page.click('[data-k=priv-board]'); await page.locator('[data-priv-list]').waitFor(); };
  const board = (page) => page.evaluate(() => ({ head: (document.querySelector('[data-login] b') || {}).textContent || null, strip: (document.querySelector('[data-priv-strip]') || { dataset: {} }).dataset.privStrip || null,
    rows: [...document.querySelectorAll('[data-priv-section]')].map((r) => [r.dataset.privSection, r.dataset.privState, (r.querySelector('[data-ram-price]') || {}).textContent || null, (r.querySelector('.sc-priv-why') || {}).textContent || null]),
    common: (document.querySelector('[data-priv-common]') || { dataset: {} }).dataset.privCommon || null, table: document.querySelectorAll('[data-rank-table]').length,
    buttons: [...document.querySelectorAll('[data-k=priv-login], [data-k=priv-logout], [data-k=priv-reload], [data-k=priv-board]')].map((b) => b.dataset.k).sort() }));
  const settled = (page, state, n = 9) => page.waitForFunction(([st, k]) => document.querySelectorAll('[data-priv-section][data-priv-state=' + st + ']').length === k, [state, n]);
  // The pack's day must not leak outside a [data-ram-price] text: no attribute, no storage, no address.
  const leak = (page, day) => page.evaluate((d) => {
    const attrs = [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.value)).filter((v) => v.includes(d)).length;
    const outside = [...document.querySelectorAll('#scope-app *')].filter((e) => !e.children.length && e.textContent.includes(d) && !e.matches('[data-ram-price]')).length;
    return { attrs, outside, storage: window.__storage, url: location.href.includes(d), title: document.title.includes(d) };
  }, day);
  for (const width of [390, 1440]) {
    const L = (x) => `${width} private ${x}`;
    const a = await open(width, {});
    const day = a.day, b0 = await board(a.page);
    same([b0.head, b0.strip, b0.table, b0.buttons], [null, 'SYNTHETIC', 1, ['priv-board', 'priv-logout']], L('signed in: the same screens under a strip that names the synthetic source'));
    ok((await a.page.$eval('[data-priv-strip]', (e) => e.textContent)).includes('합성 자료 · 실제 값 아님'), L('synthetic data is labelled'));
    // #731 review: the filter works in the signed-in private zone too (a phone opens it from the bar, a wide screen has the panel).
    {
      const pc = width >= 1024;
      same([await a.page.locator('[data-k=fab]').count(), await a.page.locator('[data-filter=side]').count()], pc ? [0, 1] : [1, 0], L('the filter is reachable'));
      const panel = await openFilter(a.page, pc);
      await panel.locator('[data-k=f-mode-median]').click();
      await panel.locator('[data-k=f-add]').click();
      ok((await counts(a.page, pc ? '[data-filter=side] [data-counts]' : '[data-sheet-counts]')).startsWith('충족 '), L('a condition can be set'));
      await panel.locator('[data-cond=median] .sc-x').click();
      if (!pc) { await a.page.click('[data-k=sheet-show]'); await a.page.waitForFunction(() => !document.querySelector('[data-sheet]')); }
      same(await counts(a.page), '전체 120', L('and taken off again'));
    }
    await showBoard(a.page);
    await settled(a.page, 'AVAILABLE');
    const b1 = await board(a.page);
    same(b1.rows, SECTIONS.map((x) => [x, 'AVAILABLE', x === 'holdings' ? null : day, null]), L('seven sections read, each with its day (the holdings ledger has none)'));
    ok((await a.page.$eval('[data-priv-strip]', (e) => e.textContent)).includes('읽음 9'), L('the strip counts the sections'));
    same(await leak(a.page, day), { attrs: 0, outside: 0, storage: 0, url: false, title: false }, L('RAM only: the day is text of [data-ram-price] alone, nothing stored'));
    await invariants(a.page, L('available'));
    // #730 review: the session ends outside the screen while the public zone is open; back in 비공개 nothing read earlier is shown.
    await a.page.click('[data-k=zone-public]');
    await a.page.locator('[data-rank-table]').waitFor();
    same(await a.page.$$eval('[data-priv-strip], [data-ram-price]', (l) => l.length), 0, L('공개: no strip, no private text'));
    await a.page.evaluate(() => window.__endSession());
    await a.page.click('[data-k=zone-private]');
    await settled(a.page, 'NOT_SIGNED_IN');
    const ended = await board(a.page);
    same([ended.head, ended.buttons, ended.table, ended.rows.filter((r) => r[1] === 'NOT_SIGNED_IN').length, ended.rows.filter((r) => r[2] !== null).length, await a.page.$$eval('[data-ram-price]', (l) => l.length)],
      ['로그인 필요', ['priv-login'], 0, 9, 0, 0], L('a session ended elsewhere: 로그인 필요 on all seven, no day left, no screen behind it'));
    await a.page.click('[data-k=priv-login]');
    await a.page.locator('[data-priv-strip]').waitFor();
    await showBoard(a.page);
    await settled(a.page, 'AVAILABLE');
    await a.page.click('[data-k=priv-logout]');
    await settled(a.page, 'NOT_SIGNED_IN');
    const b2 = await board(a.page);
    same([b2.head, b2.buttons, b2.common, b2.rows.every((r) => r[2] === null && r[3] === null)], ['로그인 필요', ['priv-login'], 'AUTH_REQUIRED', true], L('연결 끊기: values gone, sign-in is needed (said once)'));
    await a.page.click('[data-k=priv-login]');
    await a.page.locator('[data-priv-strip]').waitFor();
    await showBoard(a.page);
    await settled(a.page, 'AVAILABLE');
    same((await board(a.page)).rows.filter((r) => r[1] === 'AVAILABLE').length, 9, L('로그인: read again'));
    same(a.seen.filter((u) => !u.startsWith(server.origin)), [], L('no request leaves the page\'s own origin'));
    same(a.errors, [], L('no page error'));
    await a.context.close();

    const late = await open(width, { lateDays: 10 });
    await showBoard(late.page);
    await settled(late.page, 'STALE', 8);
    const b3 = await board(late.page);
    same(b3.rows.map((r) => r[1]), [...Array(8).fill('STALE'), 'AVAILABLE'], L('ten days on: 갱신 지연 on the dated sections, values kept'));
    ok((await late.page.$$eval('[data-priv-state=STALE] .sc-badge', (l) => l.map((x) => x.textContent))).every((t) => t === '갱신 지연'), L('STALE reads 갱신 지연'));
    await late.context.close();

    const gone = await open(width, { drop: 'stat_radar' });
    await showBoard(gone.page);
    await settled(gone.page, 'AVAILABLE', 8);
    const b4 = await board(gone.page), radar = b4.rows.find((r) => r[0] === 'stat_radar');
    same([radar[1], radar[2], radar[3].includes('아직 게시 전') && radar[3].includes('NOT_PUBLISHED')], ['FAILED', null, true], L('a section the pack does not carry: 읽지 못함 · 아직 게시 전, no value'));
    await invariants(gone.page, L('one section missing'));
    await gone.context.close();

    // #730 review 2: seven failures (nothing published), then the session ends elsewhere: 로그인 필요, not the old failures.
    const none = await open(width, { empty: true });
    await showBoard(none.page);
    await settled(none.page, 'FAILED');
    same((await board(none.page)).buttons, ['priv-board', 'priv-logout', 'priv-reload'], L('nothing published: seven 읽지 못함, 다시 읽기 and 연결 끊기'));
    await none.page.click('[data-k=zone-public]');
    await none.page.locator('[data-rank-table]').waitFor();
    await none.page.evaluate(() => window.__endSession());
    await none.page.click('[data-k=zone-private]');
    await settled(none.page, 'NOT_SIGNED_IN');
    const after = await board(none.page);
    same([after.head, after.buttons, after.common, after.rows.filter((r) => r[1] === 'FAILED').length], ['로그인 필요', ['priv-login'], 'AUTH_REQUIRED', 0], L('failures of an ended session are not kept: 로그인 필요 and the 로그인 button'));
    await none.context.close();

    const out = await open(width, { signedIn: false });
    await settled(out.page, 'NOT_SIGNED_IN');
    same((await board(out.page)).buttons, ['priv-login'], L('not signed in: only 로그인'));
    await out.context.close();
  }
}

// 개인 V · 배수 in the private zone: the price-derived rows of a company's QGV detail take their value from the private snapshot
// (hookup section valuation_rows) through the detail part's privateDetail. The synthetic pack is edited in the test to the
// screen's own publication and companies. Scores and public rows are unchanged; private numbers are [data-ram-price] text only.
async function checkEmptyRows(page, key, count) {
  const toggle = page.locator('[data-k=rows-' + key + ']'), rows = page.locator('#sc-rows-' + key);
  const state = async () => [await toggle.getAttribute('aria-expanded'), await rows.isVisible(), await page.locator('[data-card=' + key + '] .reason').first().isVisible()];
  same(await state(), ['false', false, true], key + ' folds empty rows but keeps the reason');
  await toggle.press('Enter');
  same(await state(), ['true', true, true], key + ' expands by keyboard');
  same(await rows.locator(key === 'phase' ? '[data-phase-sector]' : '[data-radar-axis]').count(), count, key + ' keeps the list');
  await toggle.click();
  same(await state(), ['false', false, true], key + ' collapses again');
}
async function privateDetail(browser, server) {
  const crypto = require('node:crypto'), impl = path.join(__dirname, '..');
  const template = JSON.parse(fs.readFileSync(path.join(impl, 'tests/fixtures/sec_qgv2_vectors_v1.json'), 'utf8')).base;
  const codes = JSON.parse(fs.readFileSync(path.join(impl, 'src/investment_system/universe/universe_codes_v1.json'), 'utf8'));
  const SEC_API = require(path.join(impl, 'src/investment_system/product/web_assets/sec-qgv2.js'));
  const secBody = JSON.stringify({ ...template, records: Object.fromEntries(codes.map((c) => [c, template.records[c] ?? SEC_API.emptyRecord()])) });
  const pinned = JSON.parse(O.PUB_TEXT); pinned.inputs[0].sha256 = crypto.createHash('sha256').update(secBody).digest('hex');
  const KEY = 'NASDAQ:ABNB', OUTSIDE = 'NASDAQ:AEP';
  const keys = [KEY, ...Object.keys(pinned.rows).filter((k) => !k.startsWith('TARGET:') && k !== KEY && k !== OUTSIDE)].slice(0, 6);
  const toScreen = (publicationId) => (pack) => { const v = pack.sections.valuation_rows; v.publicationId = publicationId; const ids = v.rows.map((r) => r.companyId); v.rows.forEach((r, i) => { r.companyId = keys[i]; r.publicationId = publicationId; });
    for (const sel of Object.values(v.personal)) sel.rows = Object.fromEntries(Object.entries(sel.rows).map(([id, row]) => [keys[ids.indexOf(id)], row]));
    for (const list of [pack.sections.technical_indicators && pack.sections.technical_indicators.rows, pack.sections.pattern_rows && pack.sections.pattern_rows.pattern_rows]) if (list) for (const row of list) row.company_id = keys[ids.indexOf(row.company_id)];
    const radar = pack.sections.stat_radar; if (radar) radar.companies = Object.fromEntries(Object.entries(radar.companies).map(([id, rec]) => [keys[ids.indexOf(id)], { ...rec, companyId: keys[ids.indexOf(id)] }]));
    const op = pack.sections.operating_pack; if (op && op.companies) { const ci = op.companies.columns.indexOf('company_id'); for (const row of op.companies.rows) row[ci] = keys[ids.indexOf(row[ci])]; } };
  const open = async (width, publicationId, more = null) => {
    const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: width < 1024 }), page = await context.newPage();
    await page.addInitScript(trap);
    const copy = hookupCopy({ edit: (pack) => { toScreen(publicationId)(pack); if (more) more(pack); } });
    await context.route('**/qgv-official.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(pinned) }));
    await context.route('**/sec-qgv2-official.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: secBody }));
    await context.route('**/scope-part-private-hookup.js*', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: copy.body }));
    // A fresh load each time (the private values live in RAM only, so the zone is entered again after a load).
    const detail = async (key, zone = 'public') => {
      await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
      // The seven reads settle first (each answer redraws the screen, which would close the search list being typed into).
      if (zone === 'private') { await page.click('[data-k=zone-private]'); await page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); }); }
      await page.fill('[data-k=search]', key.split(':')[1]); await page.locator(`[data-hit="${key}"]`).click(); await page.locator('[data-card=company]').waitFor();
      await page.click('[data-k=tab-qgv]'); await page.locator('[data-card=qgv-detail] [data-detail-factor]').first().waitFor();
    };
    return { context, page, detail, rows: (copy.pack.sections.valuation_rows || {}).rows, personal: (copy.pack.sections.valuation_rows || {}).personal, day: (copy.pack.sections.valuation_rows || {}).priceDay };
  };
  const priv = (page) => page.evaluate(() => ({ rows: document.querySelectorAll('[data-priv-detail]').length,
    // A private row's element says nothing in an attribute: the same empty marker whether it holds a value or not.
    marks: [...new Set([...document.querySelectorAll('[data-priv-detail]')].map((e) => e.dataset.privDetail))], empty: [...new Set([...document.querySelectorAll('[data-priv-detail] b')].map((e) => e.textContent).filter((t) => t.startsWith('NA · ')))],
    values: [...document.querySelectorAll('[data-priv-detail] b')].filter((b) => !b.textContent.startsWith('NA · ')).map((b) => [b.closest('[data-detail-metric]').dataset.detailMetric, b.textContent, b.hasAttribute('data-ram-price')]),
    ram: document.querySelectorAll('[data-ram-price]').length, note: document.querySelectorAll('[data-priv-detail-note]').length,
    score: (document.querySelector('[data-detail-factor=q_profitability] .sc-qd-score b') || {}).textContent || null, roic: (document.querySelector('[data-detail-metric=roic] .sc-qd-val b') || {}).textContent || null }));
  for (const width of [390, 1440]) {
    const L = (x) => `${width} private detail ${x}`;
    const a = await open(width, pinned.publication_id), row = a.rows[0].metrics;
    // 공개: the price-derived rows are empty with the public reason, nothing private on the page.
    await a.detail(KEY);
    const pub = await priv(a.page);
    same([pub.rows, pub.ram, pub.note, await a.page.$eval('[data-detail-metric=per] .sc-na', (b) => b.title)], [0, 0, 0, '공개 가격 출처 미승인 · 비공개 구역 전용'], L('공개: no private row, the public reason stays'));
    // 비공개 (signed in): the same card, the multiples filled from the private snapshot.
    await a.page.click('[data-k=zone-private]');
    await a.page.locator('[data-priv-strip]').waitFor();
    const filled = (page) => page.waitForFunction(() => [...document.querySelectorAll('[data-priv-detail] b[data-ram-price]')].filter((b) => !b.textContent.startsWith('NA · ')).length >= 7);
    await filled(a.page);
    const got = await priv(a.page), byId = Object.fromEntries(got.values.map((v) => [v[0], v[1]]));
    same([got.score, got.roic], [pub.score, pub.roic], L('scores and public raw values are the same in both zones'));
    same([byId.per, byId.ev_ebitda, byId.peg, byId.p_fcf, byId.pbr, byId.psr], [row.per, row.ev_ebitda, row.peg, row.p_fcf, row.pbr, row.psr].map((x) => x.value.toFixed(1) + '배'), L('the six multiples as the private snapshot gives them'));
    ok(byId.dividend_yield !== undefined && got.values.every((v) => v[2]) && got.note === 1 && got.rows >= 7, L('every private number is [data-ram-price] text'));
    same(got.marks, [''], L('a private row carries no state in an attribute'));
    // 상세: the three groups' statistics as [data-ram-price] text, no bars (nothing derived in an attribute).
    await a.page.click('[data-k="qd-' + (await a.page.$eval('[data-detail-metric=per]', (e) => e.closest('[data-detail-factor]').dataset.detailFactor)) + '|per"]');
    const openGroups = (page) => page.$eval('[data-detail-open]', (e) => ({ groups: [...e.querySelectorAll('[data-detail-group]')].map((g) => [g.dataset.detailGroup, Object.keys(g.dataset).sort().join(','), g.textContent]), bars: e.querySelectorAll('.sc-qd-hist').length,
      plain: [...e.querySelectorAll('[data-detail-group]')].filter((x) => x.textContent !== (x.querySelector('[data-ram-price]') || {}).textContent).length }));
    // The whole card as elements and attributes in order, without any text: two private inputs must give exactly the same
    // (the same elements, classes and attributes row by row and group by group; only text may differ).
    const shape = (page) => page.$eval('[data-card=qgv-detail]', (c) => [c, ...c.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((x) => x.name + '=' + x.value).sort().join(' ')));
    const perCell = (page) => page.$eval('[data-detail-metric=per] [data-priv-detail]', (e) => ({ html: e.outerHTML.replace(/>[^<]*</g, '><'), text: e.textContent }));
    const d = await openGroups(a.page), shapeSmall = await shape(a.page), cellValue = await perCell(a.page);
    const valid = a.rows.filter((r) => r.metrics.per.value !== null).length;
    same([d.groups.map((g) => g.slice(0, 2)), d.bars, d.plain, d.groups[0][2].includes('유효 ' + valid + ' / 구성 ' + a.rows.length), d.groups[0][2].includes('중앙값 '), d.groups[2][2].includes('5곳 미만')],
      [[['market', 'detailGroup'], ['sector', 'detailGroup'], ['industry', 'detailGroup']], 0, 0, true, true, true],
      L('상세: three groups as private text — statistics for market and sector, the small industry says why; no bars, no state attribute'));
    await invariants(a.page, L('filled'));
    // #731 review: the session ends while the detail is open and nobody touches the screen: the private numbers leave by themselves.
    await a.page.evaluate(() => window.__endSession());
    await a.page.waitForFunction(() => document.querySelectorAll('[data-ram-price], [data-priv-detail], [data-detail-open]').length === 0 && !!document.querySelector('[data-login]'), null, { timeout: 5000 });
    same(await a.page.$$eval('[data-priv-login]', (l) => l.length) + await a.page.locator('[data-k=priv-login]').count(), 1, L('a session ended with the detail open: no private number left without any action, 로그인 offered'));
    // #731 reviews: private inputs that differ (an industry of five valid values or under five; a PER value or none) give the same
    // elements, classes and attributes — the same PER cell, the same groups — and differ in text only.
    {
      const perKey = async (page) => '[data-k="qd-' + (await page.$eval('[data-detail-metric=per]', (e) => e.closest('[data-detail-factor]').dataset.detailFactor)) + '|per"]';
      const big = await open(width, pinned.publication_id, (pack) => { const v = pack.sections.valuation_rows; v.rows.forEach((r) => { r.industry = v.rows[0].industry; r.sector = v.rows[0].sector; }); });
      await big.detail(KEY, 'private');
      await filled(big.page);
      await big.page.click(await perKey(big.page));
      const g = await openGroups(big.page);
      same([g.groups[2][2].includes('중앙값 '), g.groups[2][2].includes('5곳 미만'), await shape(big.page)], [true, false, shapeSmall], L('five valid in the industry: statistics in text; elements and attributes exactly as with four'));
      await big.context.close();
      const loss = await open(width, pinned.publication_id, (pack) => { pack.sections.valuation_rows.rows[0].metrics.per = { value: null, reason: 'LOSS' }; });
      await loss.detail(KEY, 'private');
      await loss.page.waitForFunction(() => document.querySelectorAll('[data-priv-detail] b[data-ram-price]').length >= 7);
      await loss.page.click(await perKey(loss.page));
      const cellNone = await perCell(loss.page), gl = await openGroups(loss.page);
      same([cellNone.html, cellNone.text.startsWith('NA · '), cellValue.text.endsWith('배'), await shape(loss.page), gl.groups.every((x) => x[2].includes('값이 없어 비교할 수 없습니다'))], [cellValue.html, true, true, shapeSmall, true],
        L('a PER with no value: the same cell element and attributes as with a value, the same card shape; only the text says NA'));
      await loss.context.close();
    }
    // A company the snapshot does not carry says so; nothing is shown as 0.
    await a.detail(OUTSIDE, 'private');
    await a.page.waitForFunction(() => [...document.querySelectorAll('[data-priv-detail] b')].some((b) => b.textContent.startsWith('NA · ')));
    const out = await priv(a.page);
    same([out.marks, out.values.length, out.empty], [[''], 0, ['NA · 비공개 자료에 이 기업이 없습니다']], L('a company outside the snapshot: said in private text, no state attribute'));
    // 연결 끊기: the private numbers are gone at once.
    await a.detail(KEY, 'private');
    await filled(a.page);
    await a.page.click('[data-k=priv-logout]');
    await a.page.locator('[data-login]').waitFor();
    same(await a.page.$$eval('[data-ram-price], [data-priv-detail]', (l) => l.length), 0, L('연결 끊기: no private number left on the page'));
    await a.context.close();

    // 핵심 차트 ③, the private part: this company's daily closes on a canvas (hookup section company_prices, read by its code).
    {
      const withPrices = (pack) => { const one = Object.values(pack.sections.company_prices)[0]; pack.sections.company_prices = { ABNB: { ...one, symbol: 'ABNB' } }; };
      const c = await open(width, pinned.publication_id, withPrices);
      const home = async (key, zone) => { await c.page.goto(server.base + 'app-scope.html'); await c.page.locator('[data-band=live]').waitFor();
        if (zone === 'private') { await c.page.click('[data-k=zone-private]'); await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); }); }
        await c.page.fill('[data-k=search]', key.split(':')[1]); await c.page.locator(`[data-hit="${key}"]`).click(); await c.page.locator('[data-core-chart=price]').waitFor(); };
      // Dark pixels of the line (ink, 2px) apart from the hairline base and the border: a drawn line has many.
      const block = () => c.page.$eval('[data-priv-price]', (e) => { const cv = e.querySelector('canvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height - 30).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 60 && d[i + 1] < 60 && d[i + 2] < 60) ink++;
        return { ink, text: e.querySelector('[data-ram-price]').textContent, shape: [e, ...e.querySelectorAll('*')].map((x) => x.tagName + ' ' + [...x.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')) }; });
      await home(KEY, 'public');
      same(await c.page.$$eval('[data-priv-price], canvas', (l) => l.length), 0, L('공개: no price block, no canvas'));
      await home(KEY, 'private');
      await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-price] [data-ram-price]'); return !!e && e.textContent.startsWith('일봉 '); });
      const drawn = await block(), bars = Object.values(hookupCopy({ edit: withPrices }).pack.sections.company_prices)[0].bars;
      ok(drawn.ink > 200 && drawn.text.startsWith('일봉 ' + bars.length + '개 · ' + bars[0].day + ' ~ ' + bars[bars.length - 1].day + ' · 마지막 종가 ' + bars[bars.length - 1].close), L('prices: the line is drawn, the sentence names the bars and the last close — ' + drawn.ink));
      same(await c.page.evaluate((v) => [...document.querySelectorAll('#scope-app *')].flatMap((e) => [...e.attributes].map((a) => a.value)).filter((x) => x.includes(v)).length, bars[bars.length - 1].day), 0, L('prices: nothing of the bars in an attribute'));
      await invariants(c.page, L('prices'));
      // A company the supplier has no prices for: the same two elements, another sentence, no line.
      await home(OUTSIDE, 'private');
      await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-price] [data-ram-price]'); return !!e && e.textContent.startsWith('가격을 읽지 못했습니다'); });
      const none = await block();
      same([none.ink, none.text.includes('NOT_PUBLISHED'), none.shape], [0, true, drawn.shape], L('prices: not published for this company — said in the sentence, no line, the same elements and attributes'));
      // The session ends with the chart on the screen: it leaves without any action.
      await home(KEY, 'private');
      await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-price] [data-ram-price]'); return !!e && e.textContent.startsWith('일봉 '); });
      await c.page.evaluate(() => window.__endSession());
      await c.page.waitForFunction(() => document.querySelectorAll('[data-priv-price], canvas, [data-ram-price]').length === 0 && !!document.querySelector('[data-login]'), null, { timeout: 5000 });
      same(await c.page.evaluate(() => window.__storage), 0, L('prices: nothing stored'));
      await c.context.close();
      // #732 review: every pack section fails and only the prices are read, so nothing else notices a replaced session. The
      // kept prices belong to the session they were read in: after the session is replaced they are dropped and read again.
      const only = await open(width, pinned.publication_id, (pack) => { withPrices(pack); for (const k of Object.keys(pack.sections)) if (k !== 'company_prices') delete pack.sections[k]; });
      await only.page.goto(server.base + 'app-scope.html'); await only.page.locator('[data-band=live]').waitFor();
      await only.page.click('[data-k=zone-private]'); await only.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
      await only.page.fill('[data-k=search]', KEY.split(':')[1]); await only.page.locator(`[data-hit="${KEY}"]`).click();
      const priced = () => only.page.waitForFunction(() => { const e = document.querySelector('[data-priv-price] [data-ram-price]'); return !!e && e.textContent.startsWith('일봉 '); });
      const asked = () => only.page.evaluate(() => window.__fetches.filter((x) => x === 'company_prices').length);
      await priced();
      same([await asked(), await only.page.$eval('[data-priv-strip]', (e) => e.textContent.includes('읽지 못함 9'))], [1, true], L('prices alone: read once, the seven sections failed'));
      await only.page.waitForTimeout(2500);
      same(await asked(), 1, L('prices alone: the same session — not read again by the watch'));
      await only.page.evaluate(() => window.__swapSession());
      await only.page.waitForFunction(() => window.__fetches.filter((x) => x === 'company_prices').length === 2, null, { timeout: 5000 });
      await priced();
      ok(true, L('prices alone: a replaced session — the kept prices are dropped and read again without any action'));
      // The same when the session is replaced while the public zone is shown (no watch there): checked at the next draw.
      await only.page.click('[data-k=zone-public]'); await only.page.locator('[data-core-chart=price]').waitFor();
      await only.page.evaluate(() => window.__swapSession());
      await only.page.click('[data-k=zone-private]');
      await only.page.waitForFunction(() => window.__fetches.filter((x) => x === 'company_prices').length === 3, null, { timeout: 5000 });
      await priced();
      ok(true, L('prices alone: replaced while in the public zone — read again on return'));
      // #732 review: the prices turn late while the screen stays open (the other sections hold no value): said without any action.
      const before = await only.page.$eval('[data-priv-price] [data-ram-price]', (e) => e.textContent);
      await only.page.evaluate(() => window.__late(30));
      await only.page.waitForFunction(() => document.querySelector('[data-priv-price] [data-ram-price]').textContent.includes('갱신 지연'), null, { timeout: 5000 });
      same([before.includes('갱신 지연'), await asked()], [false, 3], L('prices alone: turned late on the open screen — 갱신 지연 appears, nothing read again'));
      await only.context.close();
    }

    // 개인 V (contract 5.3, valuation_rows.personal): the owner's choice of slot and multiple, one [data-ram-price] sentence.
    {
      const p = await open(width, pinned.publication_id), sel = p.personal, day = sel['earnings:per'] && p.day;
      const line = () => p.page.$eval('[data-priv-personal]', (e) => ({ text: e.textContent, ram: e.textContent === e.querySelector('[data-ram-price]').textContent }));
      const cardShape = () => p.page.$eval('[data-card=personal-v]', (c) => [c, ...c.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((x) => x.name + '=' + x.value).sort().join(' ')));
      const settled = () => p.page.waitForFunction(() => { const e = document.querySelector('[data-priv-personal]'); return !!e && !e.textContent.includes('읽는 중'); });
      await p.detail(KEY);
      same(await p.page.$$eval('[data-card=personal-v], [data-priv-personal]', (l) => l.length), 0, L('공개: no 개인 V card'));
      await p.detail(KEY, 'private'); await settled();
      const x = sel['earnings:per'].rows[keys[0]], first = await line(), shape0 = await cardShape();
      same([first.text, first.ram], ['개인 V ' + x.personal_v + ' · 백분위 ' + x.percentile + ' · 운영 시장 (유효 ' + x.valid_issuers + ') · 개인 종합 ' + x.personal_total + ' · 최근 5개 회계연도 적자 ' + x.loss_years_5fy + '회 · 가격 기준일 ' + day, true], L('개인 V: the chosen result as one RAM sentence'));
      same(await p.page.$$eval('[data-personal-pick] button', (l) => [l.length, l.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.k).join()]), [7, 'myv-earnings-per'], L('개인 V: seven fixed choices, PER chosen first'));
      same(await p.page.evaluate((d) => [...document.querySelectorAll('[data-card=personal-v] *')].flatMap((e) => [...e.attributes].map((a) => a.value)).filter((v) => v.includes(d)).length, day), 0, L('개인 V: nothing of the private file in an attribute'));
      await p.page.click('[data-k=myv-industry-value-pbr]');
      const pbr = await line(), ind = p.rows[0].industry;
      ok(pbr.ram && pbr.text.startsWith('개인 V ') && pbr.text.includes(' · 하위 산업 ' + ind.name + ' (유효 '), L('개인 V: another choice names its own comparison group — ' + pbr.text));
      same(await p.page.evaluate(() => window.__storage), 0, L('개인 V: the choice is not stored'));
      // A company whose result is NA (a loss): the same elements and attributes, another sentence.
      await p.detail(keys[4], 'private'); await settled();
      const loss = await line();
      same([loss.text.startsWith('개인 V NA · 적자라 이 배수를 쓸 수 없음 · 개인 종합 NA · 최근 5개 회계연도 적자 2회'), loss.ram, await cardShape()], [true, true, shape0], L('개인 V: NA with its reason, the same elements and attributes as a value'));
      // A company outside the private file, and the scope level (the choice only).
      await p.detail(OUTSIDE, 'private'); await settled();
      same([(await line()).text, await cardShape()], ['NA · 비공개 자료에 이 기업이 없습니다', shape0], L('개인 V: a company outside the private file'));
      // #734 review: this V has no value but the total has one (the producer weighs the available axes): both are said.
      const t = await open(width, pinned.publication_id, (pack) => Object.assign(pack.sections.valuation_rows.personal['earnings:per'].rows[keys[0]], { personal_v: null, reason: 'INPUT_MISSING', percentile: null, signal: null, personal_total: 61.5 }));
      await t.detail(KEY, 'private');
      await t.page.waitForFunction(() => { const e = document.querySelector('[data-priv-personal]'); return !!e && e.textContent.startsWith('개인 V NA'); });
      const partial = await t.page.$eval('[data-priv-personal]', (e) => e.textContent);
      ok(partial.startsWith('개인 V NA · 입력이 비어 있음 · 개인 종합 61.5 · '), L('개인 V: NA for this V, the total still shown — ' + partial));
      same(await t.page.$eval('[data-card=personal-v]', (c) => [c, ...c.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((x) => x.name + '=' + x.value).sort().join(' '))), shape0, L('개인 V: the same elements and attributes for that case'));
      await t.context.close();
      const sc = await open(width, pinned.publication_id);
      await sc.page.goto(server.base + 'app-scope.html'); await sc.page.locator('[data-band=live]').waitFor();
      await sc.page.click('[data-k=zone-private]'); await sc.page.locator('[data-priv-strip]').waitFor(); await sc.page.click('[data-k=tab-qgv]');
      await sc.page.locator('[data-card=personal-v]').waitFor();
      same(await sc.page.$$eval('[data-personal-pick] button, [data-priv-personal]', (l) => l.map((e) => e.tagName).join()), Array(7).fill('BUTTON').join(), L('개인 V at a scope: the seven choices, no value'));
      await invariants(sc.page, L('개인 V scope'));
      await sc.context.close(); await p.context.close();
      const o = await open(width, 'another-publication');
      await o.detail(KEY, 'private');
      await o.page.waitForFunction(() => { const e = document.querySelector('[data-priv-personal]'); return !!e && e.textContent.startsWith('NA · '); });
      same((await o.page.$eval('[data-priv-personal]', (e) => e.textContent)), 'NA · 비공개 자료가 지금 게시본과 다른 판이거나 받아들일 수 없습니다', L('개인 V: a snapshot of another publication is refused'));
      await o.context.close();
    }

    // 기술적 분석 tab (private, a company): the bars go through the old screen's chart engine (reused unchanged); the chart is
    // a canvas, every value a [data-ram-price] text, and the rows and switches are the same whatever the bars are.
    {
      // 300 days ending on the pack's price day (the synthetic pack's own calendar): a fall, a rebound, a second low, a rise, then a range (the engine finds
      // zones, a box and double bottoms in it). flat: the same days with one price (nothing to find).
      const longBars = (flat) => (pack) => { const one = Object.values(pack.sections.company_prices)[0], days = []; let t = Date.parse(one.price_day + 'T00:00:00Z');
        while (days.length < 300) { days.unshift(new Date(t).toISOString().slice(0, 10)); t -= 864e5; }
        let p = 100; const bars = days.map((day, i) => { const drift = i < 80 ? -0.4 : i < 110 ? 0.5 : i < 140 ? -0.5 : i < 200 ? 0.6 : Math.sin(i / 3) * 1.2, o = p; p = flat ? 100 : Math.max(20, p + drift + Math.sin(i * 1.7) * 0.8);
          const c = p; return { day, open: o.toFixed(2), high: (Math.max(o, c) + 1).toFixed(2), low: (Math.min(o, c) - 1).toFixed(2), close: c.toFixed(2), volume: '1000' }; });
        pack.sections.company_prices = { ABNB: { ...one, symbol: 'ABNB', bars } }; };
      const tech = async (edit, key = KEY) => { const c = await open(width, pinned.publication_id, edit);
        await c.page.addInitScript(() => {
          const draw = CanvasRenderingContext2D.prototype.fillText;
          window.__ticks = [];
          CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
            if (this.canvas.matches('[data-tech-chart]')) window.__ticks.push({ text, x, y, w: this.measureText(text).width });
            return draw.call(this, text, x, y, ...rest);
          };
        });
        await c.page.goto(server.base + 'app-scope.html'); await c.page.locator('[data-band=live]').waitFor();
        await c.page.click('[data-k=zone-private]'); await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
        await c.page.fill('[data-k=search]', key.split(':')[1]); await c.page.locator(`[data-hit="${key}"]`).click(); await c.page.locator('[data-card=company]').waitFor();
        await c.page.click('[data-k=tab-technical]'); await c.page.locator('[data-card=tech]').waitFor();
        await c.page.waitForFunction(() => !document.querySelector('[data-card=tech] .sc-tech-head').textContent.includes('읽는 중'));
        return c; };
      const look = (page) => page.$eval('[data-card=tech]', (c) => { const cv = c.querySelector('canvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height - 24).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 60 && d[i + 1] < 60 && d[i + 2] < 60) ink++;
        return { ink, head: c.querySelector('.sc-tech-head').textContent, rows: [...c.querySelectorAll('[data-tech-row]')].map((r) => [r.dataset.techRow, r.querySelector('.sc-tech-val').textContent, r.querySelector('.sc-tech-val').textContent === r.querySelector('[data-ram-price]').textContent]),
          wait: c.querySelectorAll('[data-tech-wait] span').length, shape: [c, ...c.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')) }; });
      const a2 = await tech(longBars(false)), ind = await look(a2.page);
      const axes = async (page) => page.evaluate(() => {
        const last = window.__ticks.map(t => t.text).lastIndexOf('USD');
        const labels = window.__ticks.slice(last + 1);
        const dates = labels.slice(3);
        return [last >= 0, labels.slice(0, 3).every((t, i) => Number.isFinite(Number(t.text)) && (!i || Number(t.text) < Number(labels[i-1].text))),
          dates.length >= 2 && dates.every((t, i) => /^\d{4}-\d{2}-\d{2}$/.test(t.text) && t.x + t.w <= 720 && (!i || t.x > dates[i-1].x + dates[i-1].w)),
          dates[0]?.text, dates.at(-1)?.text];
      });
      const sample = hookupCopy({edit:longBars(false)}).pack.sections.company_prices.ABNB.bars;
      same(await axes(a2.page), [true,true,true,sample.at(-126).day,sample.at(-1).day], L('tech: currency, price scale and non-overlapping dates for six months'));
      ok(ind.ink > 1500 && ind.head.startsWith('일봉 300개 · ') && ind.head.includes(' · 가격 기준 미조정'), L('tech: candles drawn, the headline names the bars — ' + ind.ink));
      same([ind.rows.map((r) => r[0]), ind.rows.every((r) => r[2]), ind.wait], [['ma', 'rsi', 'macd', 'boll', 'atr'], true, 15], L('tech 지표: five rows as RAM text, fifteen waiting'));
      ok(/^5일 \d/.test(ind.rows[0][1]) && /120일 \d/.test(ind.rows[0][1]) && /^\d/.test(ind.rows[1][1]) && ind.rows[2][1].startsWith('MACD ') && ind.rows[3][1].startsWith('상단 ') && /^\d/.test(ind.rows[4][1]), L('tech 지표: every row has its value — ' + ind.rows.map((r) => r[1].slice(0, 18)).join(' | ')));
      // 일일 지표 (contract 5.9): the chosen company's row of the producer's table, one column per line of one RAM text —
      // a value with its rank, a missing value with its reason (never 0), a company that could not be evaluated, no section.
      { const daily = (page) => page.$eval('[data-card=tech] [data-tech-daily]', (r) => ({ text: r.querySelector('.sc-tech-val').textContent, ram: r.querySelector('.sc-tech-val').textContent === r.querySelector('[data-ram-price]').textContent,
          shape: [r, ...r.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')) }));
        const d0 = await daily(a2.page), lines = d0.text.split('\n'), dayT = hookupCopy().pack.sections.technical_indicators.evaluation_day;
        same([lines[0], lines.length, d0.ram], ['기준일 ' + dayT + ' · 운영 기업 6곳 가운데', 9, true], L('일일 지표: the day, then one line per column, RAM text'));
        ok(lines[1].endsWith(': +6.2% · 시장 1위 / 5곳 · 상위 20.0%') && lines[6] === '10일 효율비: 0.30 · 투자 유용성 미검증' && lines[7] === '베타 · 시장 기준: 1.20' && lines[8] === '다이버전스 (RSI): 없음 (0) · 연구 기본값 · 검증 전', L('일일 지표: value, rank and share, the labels of the pack — ' + lines.slice(1).join(' | ')));
        const other = async (i, edit = null) => { const c = await tech((pack) => { longBars(false)(pack); pack.sections.company_prices = { [keys[i].split(':')[1]]: { ...pack.sections.company_prices.ABNB, symbol: keys[i].split(':')[1] } }; if (edit) edit(pack); }, keys[i]); const d = await daily(c.page); await c.context.close(); return d; };
        const d3 = await other(3), d4 = await other(4), d5 = await other(5), dn = await other(0, (pack) => { delete pack.sections.technical_indicators; });
        ok(d3.text.split('\n')[1].endsWith(': 0.0% · 시장 4위 / 5곳 · 상위 80.0%') && d4.text.includes('10일 효율비: NA · 움직임이 없어 계산할 수 없음 (ZERO_DENOMINATOR)'), L('일일 지표: 0 is a value, a missing value says why — ' + d3.text.split('\n')[1] + ' | ' + d4.text.split('\n')[6]));
        same(d5.text.split('\n')[1], '이 기업은 평가하지 못했습니다 · 가격 계열 연결 전 (SERIES_UNBOUND)', L('일일 지표: a company that could not be evaluated says so'));
        same(dn.text, '일일 지표 준비 중 · 아직 게시 전 (NOT_PUBLISHED)', L('일일 지표: no section yet — 준비 중'));
        // #756 review: the row stands on its own section — without the chart's prices it still says the producer's values
        { const c = await open(width, pinned.publication_id, (pack) => { delete pack.sections.company_prices; });
          await c.page.goto(server.base + 'app-scope.html'); await c.page.locator('[data-band=live]').waitFor();
          await c.page.click('[data-k=zone-private]'); await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
          await c.page.fill('[data-k=search]', KEY.split(':')[1]); await c.page.locator(`[data-hit="${KEY}"]`).click(); await c.page.locator('[data-card=company]').waitFor();
          await c.page.click('[data-k=tab-technical]'); await c.page.locator('[data-card=tech]').waitFor();
          await c.page.waitForFunction(() => !document.querySelector('[data-card=tech] .sc-tech-head').textContent.includes('읽는 중'));
          const dp = await daily(c.page);
          same([(await c.page.$eval('[data-card=tech] .sc-tech-head', (e) => e.textContent)).startsWith('가격을 읽지 못했습니다'), dp.text, JSON.stringify(dp.shape) === JSON.stringify(d0.shape)], [true, d0.text, true], L('일일 지표: no chart prices — the row still says the same values'));
          await c.context.close(); }
        same([d3.shape, d4.shape, d5.shape, dn.shape].map((x) => JSON.stringify(x) === JSON.stringify(d0.shape)), [true, true, true, true], L('일일 지표: the same elements and attributes whatever the row says')); }
      // 패턴 필터 (contract 5.10, the tab at a scope): how many operating companies meet the chosen pattern and position, how
      // many could be judged, and which — one RAM text; a company that could not be judged is counted apart with its reason.
      { const f = await open(width, pinned.publication_id);
        await f.page.goto(server.base + 'app-scope.html'); await f.page.locator('[data-band=live]').waitFor();
        await f.page.click('[data-k=tab-technical]'); await f.page.waitForTimeout(200);
        same(await f.page.$$eval('[data-card=patf]', (l) => l.length), 0, L('패턴 필터 공개: no card'));
        await f.page.click('[data-k=zone-private]'); await f.page.locator('[data-card=patf]').waitFor();
        await f.page.waitForFunction(() => !document.querySelector('[data-patf-out]').textContent.includes('읽는 중'));
        await f.page.click('[data-k=gopt-ma0]');
        same(await f.page.locator('[data-card=tech-scope] .sc-idx-key70 span').allTextContents(),['5일','20일'],L('market averages switch'));
        await f.page.click('[data-k=gopt-ma]');
        same(await f.page.locator('[data-card=tech-scope] .sc-idx-key70 span').count(),0,L('hide averages'));
        await f.page.click('[data-k=gopt-rsi]');
        await f.page.click('[data-k=gopt-rsi2]');
        same(await f.page.locator('.sc-gopt canvas').count(),0,L('preset independent of display'));
        await f.page.click('[data-k=gopt-rsi]');
        same(await f.page.locator('.sc-gopt canvas').count(),1,L('restore RSI'));
        await f.page.click('[data-k=gopt-positive]');
        await f.page.click('[data-k=tab-leaderboard]');
        const hits=await f.page.locator('[data-card=mom-results] [data-ram-price]').innerText();
        ok(hits.includes('판정 가능') && hits.includes('ABNB'),L('momentum list from daily table'));
        const list70=()=>f.page.locator('[data-card=mom-results] [data-ram-price]').innerText();
        await f.page.click('[data-k=mom-length-3]');
        await f.page.click('[data-k=mom-rule-above]');
        ok((await list70()).includes('충족 3 / 모멘텀 판정 가능 5')&&(await list70()).includes('중앙 +3.0%'),L('median includes ties and excludes missing rows'));
        await f.page.click('[data-k=mom-rule-below]');
        ok((await list70()).includes('충족 4 / 모멘텀 판정 가능 5')&&!(await list70()).includes('ABNB'),L('below median includes zero'));
        await f.page.click('[data-k=mom-rule-top]');
        ok((await list70()).includes('10곳 이상'),L('small group percentile held'));
        await f.page.click('[data-k=mom-rule-positive]');
        await f.page.click('[data-k=mom-length-12]');
        ok((await list70()).includes('모멘텀 판정 가능 4'),L('period-specific missing value'));
        const filter70=await openFilter(f.page,width>=1024);
        await filter70.locator('[data-k=f-mom-2]').click();
        if(width<1024){
          same(await filter70.locator('[data-k=sheet-show]').innerText(),'모멘텀 결과 보기',L('sheet points to results'));
          await filter70.locator('[data-k=sheet-show]').click();
        }
        ok((await list70()).includes('모멘텀 판정 가능 5')&&(await list70()).includes('ABNB'),L('filter chooses six months'));
        await f.page.click('[data-k=clear-mom]');
        same(await f.page.locator('[data-card=mom-results]').count(),0,L('remove momentum condition'));
        await f.page.click('[data-k=tab-technical]');
        // The hash change commits the selected tab asynchronously. Wait for both the new screen and its result.
        await f.page.locator('main[data-tab=technical] [data-card=patf]').waitFor();
        await f.page.waitForFunction(() => {
          const output = document.querySelector('[data-card=patf] [data-patf-out] [data-ram-price]');
          return !!output && !!output.textContent.trim() && !output.textContent.includes('읽는 중');
        });
        const out = () => f.page.$eval('[data-card=patf]', (c) => ({ text: c.querySelector('[data-patf-out]').textContent, ram: c.querySelector('[data-patf-out]').textContent === c.querySelector('[data-patf-out] [data-ram-price]').textContent,
          shape: [...c.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].filter((a) => a.name !== 'aria-pressed' && a.name !== 'class').map((a) => a.name + '=' + a.value).sort().join(' ')) }));
        const names = await f.page.evaluate((ks) => ks.map((k) => { const b = document.querySelector('[data-k="row-' + k + '"] .sc-name-t'); return b ? b.textContent : null; }), keys), dayP = hookupCopy().pack.sections.pattern_rows.asOf;
        const o0 = await out(), l0 = o0.text.split('\n');
        same([l0[0], l0[1], l0[2], l0.length, o0.ram], ['기준일 ' + dayP + ' · 충족 3곳 / 판정 가능 4곳 / 전체 6곳', '판정 불가 2곳 (충족 안 함으로 세지 않음) · 거래일이 빠짐 1 · 자료 없음 1', '충족 기업', 6, true], L('패턴 필터: counts, the unjudged apart with reasons, the names — ' + o0.text.replace(/\n/g, ' | ')));
        await f.page.click('[data-k=patf-dir-up]'); await f.page.click('[data-k=patf-st-formed]');
        const o1 = await out(); ok(o1.text.includes('충족 2곳 / 판정 가능 4곳 / 전체 6곳'), L('패턴 필터: 상승 · 형성 중 — ' + o1.text.split('\n')[0]));
        await f.page.click('[data-k=patf-now-near-support]');
        const o2 = await out(); ok(o2.text.includes('충족 1곳 / 판정 가능 3곳 / 전체 6곳') && o2.text.includes('판정 불가 3곳') && o2.text.includes('구간 자료 없음 1'), L('패턴 필터: + 지지 가까이 — a company without zone data is unjudged, not unmet — ' + o2.text.replace(/\n/g, ' | ')));
        await f.page.click('[data-k=patf-dir-down]'); await f.page.click('[data-k=patf-now-near-support]'); await f.page.click('[data-k=patf-st-confirmed-observing]');
        const o3 = await out(); ok(o3.text.includes('충족 0곳 / 판정 가능 4곳') && o3.text.endsWith('충족 기업 없음'), L('패턴 필터: nothing meets it — said so — ' + o3.text.split('\n')[0]));
        same([o1.shape, o2.shape, o3.shape].map((x) => JSON.stringify(x) === JSON.stringify(o0.shape)), [true, true, true], L('패턴 필터: the same elements and attributes whatever is found'));
        same(await f.page.evaluate(() => [window.__storage, document.querySelectorAll('[data-card=patf] [data-ram-price]').length]), [0, 1], L('패턴 필터: nothing stored, one RAM text'));
        await f.page.evaluate(() => window.__endSession());
        await f.page.waitForFunction(() => document.querySelectorAll('[data-card=patf], [data-ram-price]').length === 0, null, { timeout: 5000 });
        await f.context.close();
        const g = await open(width, pinned.publication_id, (pack) => { delete pack.sections.pattern_rows; });
        await g.page.goto(server.base + 'app-scope.html'); await g.page.locator('[data-band=live]').waitFor(); await g.page.click('[data-k=zone-private]'); await g.page.click('[data-k=tab-technical]'); await g.page.locator('[data-card=patf]').waitFor();
        await g.page.waitForFunction(() => !document.querySelector('[data-patf-out]').textContent.includes('읽는 중'));
        same(await g.page.$eval('[data-patf-out]', (e) => e.textContent), '패턴 판정 표 준비 중 · 아직 게시 전 (NOT_PUBLISHED)', L('패턴 필터: no section yet — 준비 중'));
        await g.context.close(); void names; }
      // a line switched off and a shorter range change the picture, not the document's private content
      await a2.page.click('[data-k=tech-line-sma-20]'); await a2.page.click('[data-k=tech-line-sma-60]');
      const bare = await look(a2.page);
      ok(bare.ink !== ind.ink, L('tech: lines off — another picture (the price range follows what is drawn) — ' + bare.ink + ' / ' + ind.ink));
      await a2.page.click('[data-k=tech-range-3m]');
      ok((await look(a2.page)).ink !== bare.ink, L('tech: another range draws another picture'));
      // 차트 패턴: three families with what the engine found, seventeen waiting
      await a2.page.click('[data-k=tech-range-all]'); await a2.page.click('[data-k=tech-pat]');
      same(await axes(a2.page), [true,true,true,sample[0].day,sample.at(-1).day], L('tech: the whole range uses the actual first and last trading days'));
      const pat = await look(a2.page);
      same([pat.rows.map((r) => r[0]), pat.rows.every((r) => r[2]), pat.wait], [['zone', 'box', 'dbl'], true, 17], L('tech 패턴: three rows as RAM text, seventeen waiting'));
      ok(/^\d+개 · /.test(pat.rows[0][1]) && pat.rows[1][1].includes('확인선 ') && pat.rows[2][1].includes('이중 ') && pat.rows.every((r) => r[1].includes('가격 연속성 미확인')), L('tech 패턴: zones, a box and a double are found, continuity said to be unconfirmed — ' + pat.rows.map((r) => r[1].slice(0, 24)).join(' | ')));
      // #739 review: what is listed is what the engine itself still holds live — a confirmed signal whose observation window
      // has ended is history and is not listed as 관찰 중. The expected lists come from the same engine run in the test.
      { const PE = require(path.join(impl, 'src/investment_system/product/web_assets/pattern-engine.js')), RULES = require(path.join(impl, 'src/investment_system/product/web_assets/pattern-config-defaults.js'));
        const p2 = hookupCopy({ edit: longBars(false) }).pack.sections.company_prices.ABNB, ts = (d) => Date.parse(d + 'T00:00:00Z') / 1000;
        const run = PE.run({ schema: 'chart-bars/1', timeframe: 'D', symbol: 'ABNB', bars: p2.bars.map((b) => ({ state: 'COMPLETE', ohlc: 'PRESENT', session_date: b.day, timestamp: ts(b.day), open: Number(b.open), high: Number(b.high), low: Number(b.low), close: Number(b.close), volume: Number(b.volume), volume_state: 'REPORTED' })) }, RULES, undefined);
        const live = (kinds) => run.objects.filter((o) => kinds.includes(o.pattern) && ['ACTIVE', 'FORMED', 'CONFIRMED'].includes(o.state) && o.last_event !== 'OBSERVATION_ENDED'), ended = run.objects.filter((o) => o.state === 'CONFIRMED' && o.last_event === 'OBSERVATION_ENDED').length;
        const dbl = live(['DOUBLE_BOTTOM', 'DOUBLE_TOP']), watching = dbl.filter((o) => o.state === 'CONFIRMED').length, shown = pat.rows[2][1].split('\n').filter((l) => l.includes('이중 '));
        ok(ended >= 1, L('tech fixture: the engine has a confirmed signal whose observation ended — ' + ended));
        // decision 120: one found object per line (one RAM text with line breaks, shown as lines)
        { const zl = pat.rows[0][1].split('\n'), n = Math.min(3, live(['SUPPORT_RESISTANCE_ZONE']).length);
          same([zl.length, zl.slice(1, 1 + n).every((l) => /^(지지|저항|지지·저항|구간) /.test(l)), pat.rows.some((r) => r[1].includes(' / ')), await a2.page.$eval('[data-tech-row=zone] .sc-tech-val', (e) => getComputedStyle(e).whiteSpace)],
            [n + 2, true, false, 'pre-line'], L('tech 패턴: a count line, one zone per line, the continuity note on its own line')); }
        same([shown.length, shown.filter((x) => x.includes('확인 · 관찰 중')).length, Number(pat.rows[0][1].split('개 · ')[0])], [Math.min(3, dbl.length), Math.min(3, watching), live(['SUPPORT_RESISTANCE_ZONE']).length], L('tech 패턴: only what is still live is listed (an ended observation is not 관찰 중)')); }
      // 민감도 (per family, the viewer's choice): another setting for one family runs the engine again through the sensitivity
      // part; that family's list changes, the families left on 보통 keep the official run's list, and the view says it is not official
      { const settle = () => a2.page.waitForFunction(() => [...document.querySelectorAll('[data-card=tech] [data-tech-row] .sc-tech-val')].every((e) => !e.textContent.includes('찾는 중')));
        same(await a2.page.$$eval('[data-card=tech] [data-tech-row] .sc-tech-sens button', (l) => [l.length, l.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.k).join()]), [9, 'tech-sens-zone-standard,tech-sens-box-standard,tech-sens-dbl-standard'], L('tech 민감도: three choices per family, 보통 first'));
        ok((await a2.page.$eval('[data-card=tech]', (c) => c.textContent)).includes('공식 감지 기준(보통)'), L('tech 민감도: all on 보통 is the official detection'));
        // what each setting finds, from the sensitivity part itself run in the test on the same bars
        const SENS = require(path.join(impl, 'src/investment_system/product/web_app_scope_parts/chart-sensitivity.js')), p3 = hookupCopy({ edit: longBars(false) }).pack.sections.company_prices.ABNB, ts3 = (d) => Date.parse(d + 'T00:00:00Z') / 1000;
        const series3 = { schema: 'chart-bars/1', timeframe: 'D', symbol: 'ABNB', basis: p3.basis, read_at: null, bars: p3.bars.map((b) => ({ state: 'COMPLETE', ohlc: 'PRESENT', session_date: b.day, timestamp: ts3(b.day), open: Number(b.open), high: Number(b.high), low: Number(b.low), close: Number(b.close), volume: Number(b.volume), volume_state: 'REPORTED' })) };
        const liveIds = async (settings, fam) => { const o = await SENS.load({ settings, readBars: () => ({ state: 'LIVE', series: series3, actions: null }) }); return o.groups[fam].objects.filter((x) => ['ACTIVE', 'FORMED', 'CONFIRMED'].includes(x.state) && x.last_event !== 'OBSERVATION_ENDED').map((x) => x.object_id).sort(); };
        const std = await liveIds({}, 'zone'), sensIds = await liveIds({ zone: 'sensitive' }, 'zone'), smoothIds = await liveIds({ zone: 'smooth' }, 'zone');
        same(Number(pat.rows[0][1].split('개 · ')[0]), std.length, L('tech 민감도: 보통 lists what the part finds on 보통'));
        for (const [k, ids] of [['sensitive', sensIds], ['smooth', smoothIds]]) {
          await a2.page.click('[data-k=tech-sens-zone-' + k + ']'); await settle();
          const got = await look(a2.page), zoneText = got.rows[0][1];
          same([ids.length ? Number(zoneText.split('개 · ')[0]) : zoneText, got.rows[1][1], got.rows[2][1], got.rows.every((r) => r[2])], [ids.length || '지금 살아 있는 것이 없습니다', pat.rows[1][1], pat.rows[2][1], true], L('tech 민감도 ' + k + ': the zone row lists what the part finds, the families left on 보통 keep their list'));
          ok((await a2.page.$eval('[data-card=tech]', (c) => c.textContent)).includes('내 설정 포함 · 공식 아님'), L('tech 민감도 ' + k + ': said to be the viewer\'s setting, not official'));
        }
        // two choices made in one task: each is kept under, and calculated with, its own choice
        { const FAMS = ['zone', 'box', 'dbl'], rowOf = async (page, i) => (await look(page)).rows[i][1], alone = {};
          for (const f of FAMS) { alone[f] = {}; for (const k of ['sensitive', 'smooth']) { await a2.page.click('[data-k=tech-sens-' + f + '-' + k + ']'); await settle(); alone[f][k] = await rowOf(a2.page, FAMS.indexOf(f)); } await a2.page.click('[data-k=tech-sens-' + f + '-standard]'); await settle(); }
          const fam = FAMS.find((f) => alone[f].sensitive !== alone[f].smooth), at = FAMS.indexOf(fam);
          ok(Boolean(fam), L('tech 민감도 fixture: for one family 민감 and 완만 list different things'));
          const b2 = await tech(longBars(false)), settle2 = () => b2.page.waitForFunction(() => [...document.querySelectorAll('[data-card=tech] [data-tech-row] .sc-tech-val')].every((e) => !e.textContent.includes('찾는 중')));
          await b2.page.click('[data-k=tech-range-all]'); await b2.page.click('[data-k=tech-pat]');
          await b2.page.evaluate((f) => { document.querySelector('[data-k=tech-sens-' + f + '-smooth]').click(); document.querySelector('[data-k=tech-sens-' + f + '-sensitive]').click(); }, fam);
          await settle2(); const second = await rowOf(b2.page, at);
          await b2.page.click('[data-k=tech-sens-' + fam + '-smooth]'); await settle2(); const first = await rowOf(b2.page, at);
          same([second, first], [alone[fam].sensitive, alone[fam].smooth], L('tech 민감도: 완만 then 민감 in one task — each shows its own list (' + fam + ')'));
          await b2.context.close(); }
        ok(JSON.stringify(sensIds) !== JSON.stringify(std) || JSON.stringify(smoothIds) !== JSON.stringify(std), L('tech 민감도 fixture: at least one setting finds other zones than 보통 — ' + [std.length, sensIds.length, smoothIds.length].join('/')));
        await a2.page.click('[data-k=tech-sens-dbl-smooth]'); await settle();
        ok((await look(a2.page)).rows.every((r) => r[2] && r[1].length > 0), L('tech 민감도: two families changed — every row still RAM text'));
        await a2.page.click('[data-k=tech-sens-zone-standard]'); await a2.page.click('[data-k=tech-sens-dbl-standard]'); await settle();
        const back = await look(a2.page);
        same([back.rows.map((r) => r[1]), back.shape], [pat.rows.map((r) => r[1]), pat.shape], L('tech 민감도: back on 보통 — the official list again, the same elements and attributes')); }
      await a2.page.click('[data-k=tech-mark-zone]'); await a2.page.click('[data-k=tech-mark-box]'); await a2.page.click('[data-k=tech-mark-dbl]');
      ok((await look(a2.page)).ink < pat.ink, L('tech: marks off — fewer dark pixels'));
      await a2.page.click('[data-k=tech-mark-zone]'); await a2.page.click('[data-k=tech-mark-box]'); await a2.page.click('[data-k=tech-mark-dbl]');
      same(await a2.page.evaluate(() => [window.__storage, [...document.querySelectorAll('[data-card=tech] *')].flatMap((e) => [...e.attributes].map((x) => x.value)).filter((v) => /\d{4}-\d\d-\d\d|\d+\.\d\d/.test(v)).length]), [0, 0], L('tech: nothing stored, no day or price in an attribute'));
      // chart-fixed layout: scrolled down the rows, the chart block stays right under the top bar (inside the viewport)
      await a2.page.evaluate(() => { const rows = document.querySelectorAll('[data-card=tech] .sc-tech-row'); rows[rows.length - 1].scrollIntoView({ block: 'end' }); });
      const stuck = await a2.page.evaluate(() => { const f = document.querySelector('[data-tech-fixed]').getBoundingClientRect(), t = document.querySelector('.sc-top').getBoundingClientRect(); return { gap: Math.round(f.top - t.bottom), scrolled: window.scrollY > 50, chart: Math.round(document.querySelector('[data-tech-chart]').getBoundingClientRect().height), view: window.innerHeight }; });
      ok((!stuck.scrolled || Math.abs(stuck.gap) <= 2) && stuck.chart <= stuck.view * 0.37 + 1, L('tech: the chart block sticks under the top bar and takes at most about a third of the height — ' + JSON.stringify(stuck)));
      await a2.page.evaluate(() => window.scrollTo(0, 0));
      await invariants(a2.page, L('tech'));
      // other inputs: one flat price (nothing found), the pack's five bars (too few), a company without prices — same elements
      const flat = await tech(longBars(true)); await flat.page.click('[data-k=tech-range-all]'); await flat.page.click('[data-k=tech-pat]');
      const none = await look(flat.page);
      same([none.rows.map((r) => r[1]), none.shape], [Array(3).fill('지금 살아 있는 것이 없습니다'), pat.shape], L('tech 패턴: a flat price — nothing found, the same elements and attributes — ' + none.rows.map((r) => r[1].slice(0, 30)).join(' | ')));
      // #739 review: the last day has its close but no open — the close-based rows still have their values (only that candle is missing)
      const gap = await tech((pack) => { longBars(false)(pack); const bars = pack.sections.company_prices.ABNB.bars; bars[bars.length - 1] = { ...bars[bars.length - 1], open: null }; });
      const holed = await look(gap.page);
      same([holed.rows[0][1], holed.rows[1][1], holed.rows[2][1], holed.rows[3][1]], [ind.rows[0][1], ind.rows[1][1], ind.rows[2][1], ind.rows[3][1]], L('tech 지표: a day without its open — the averages, RSI, MACD and bands are the same as with it'));
      await gap.context.close();
      // #739 re-review: without whole bars there are no candles, but the lines of the closes are still drawn (opens missing on
      // every day, and on every day but one)
      for (const keep of [0, 1]) {
        const bare2 = await tech((pack) => { longBars(false)(pack); const bars = pack.sections.company_prices.ABNB.bars; pack.sections.company_prices.ABNB.bars = bars.map((b, i) => (keep && i === bars.length - 10 ? b : { ...b, open: null })); });
        const on = await look(bare2.page);
        await bare2.page.click('[data-k=tech-line-sma-20]'); await bare2.page.click('[data-k=tech-line-sma-60]');
        const off = await look(bare2.page);
        same([on.rows[0][1], on.rows[1][1]], [ind.rows[0][1], ind.rows[1][1]], L('tech 지표: opens missing (' + keep + ' whole bar) — the same values'));
        ok(on.ink > 300 && off.ink < on.ink / 4, L('tech: opens missing (' + keep + ' whole bar) — the average lines are drawn without candles — ' + on.ink + ' / ' + off.ink));
        await bare2.context.close();
      }
      const few = await tech((pack) => { const one = Object.values(pack.sections.company_prices)[0]; pack.sections.company_prices = { ABNB: { ...one, symbol: 'ABNB' } }; });
      const short = await look(few.page);
      await a2.page.click('[data-k=tech-ind]'); await a2.page.click('[data-k=tech-line-sma-20]'); await a2.page.click('[data-k=tech-line-sma-60]'); await a2.page.click('[data-k=tech-range-6m]');
      same([short.rows[1][1], short.shape], ['NA · 봉이 모자랍니다', (await look(a2.page)).shape], L('tech 지표: five bars — NA with the reason, the same elements and attributes as a year of bars'));
      const out = await tech(longBars(false), OUTSIDE), gone = await look(out.page);
      // (the card's own label carries the company name, which is public: compared from the second element on)
      same([gone.ink, gone.head.startsWith('가격을 읽지 못했습니다'), gone.rows.every((r) => r[1] === '\u2014'), gone.shape.slice(1)], [0, true, true, short.shape.slice(1)], L('tech: no prices for this company — said once under the chart, a dash in every row, no picture, the same elements'));
      // the session ends with the tab open: everything leaves without any action; the public zone has no such card
      await a2.page.evaluate(() => window.__endSession());
      await a2.page.waitForFunction(() => document.querySelectorAll('[data-card=tech], canvas, [data-ram-price]').length === 0 && !!document.querySelector('[data-login]'), null, { timeout: 5000 });
      await out.page.click('[data-k=zone-public]');
      await out.page.locator('[data-not-ready]').waitFor();
      same(await out.page.$$eval('[data-card=tech], canvas', (l) => l.length), 0, L('tech 공개: the tab says private only, no card'));
      for (const c of [a2, flat, few, out]) await c.context.close();
    }

    // 스탯 레이더 (private, company home): the radar part over the hookup's stat_radar section — four lines on a canvas, the
    // values as RAM text, the same elements whatever the record says.
    {
      const home = async (c, key) => { await c.page.goto(server.base + 'app-scope.html'); await c.page.locator('[data-band=live]').waitFor();
        await c.page.click('[data-k=zone-private]'); await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
        await c.page.fill('[data-k=search]', key.split(':')[1]); await c.page.locator(`[data-hit="${key}"]`).click(); await c.page.locator('[data-card=radar]').waitFor();
        await c.page.waitForFunction(() => !document.querySelector('[data-card=radar] .reason').textContent.includes('읽는 중')); };
      const look = (page) => page.$eval('[data-card=radar]', (c) => { const cv = c.querySelector('canvas'), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let ink = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 60 && d[i + 1] < 60 && d[i + 2] < 60) ink++;
        const texts = (sel) => [...c.querySelectorAll(sel)].map((e) => e.textContent);
        return { ink, said: c.querySelector('.reason').textContent, lines: texts('[data-radar-line]'), axes: texts('[data-radar-axis] .sc-tech-val'), ram: [...c.querySelectorAll('[data-radar-line], [data-radar-axis] .sc-tech-val')].every((e) => e.textContent === e.querySelector('[data-ram-price]').textContent),
          shape: [c, ...c.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')).slice(1) }; });
      const c = await open(width, pinned.publication_id);
      await c.detail(KEY);
      await c.page.click('[data-k=tab-leaderboard]');
      same(await c.page.$$eval('[data-card=radar], [data-radar-chart]', (l) => l.length), 0, L('공개: no radar card'));
      await home(c, KEY);
      ok(await c.page.locator('[data-radar-axes]').isVisible(), L('populated radar stays open'));
      const r0 = await look(c.page);
      same([r0.lines.length, r0.axes.length, r0.ram], [4, 6, true], L('radar: four legend lines and six axis rows, all RAM text'));
      same(r0.axes[0], '기업 10 · 시장 49 (유효 6) · 섹터 41 (유효 5) · 하위 산업 NA · 중앙값 게시 전', L('radar: the Q row as the record gives it'));
      ok(r0.ink > 400 && r0.lines[1].includes('시장 · 합성 운영 · 비교 기업 6곳 · 중앙값') && r0.lines[3].includes('NA · 중앙값 게시 전'), L('radar: lines drawn, the legend names each comparison — ' + r0.ink));
      same(await c.page.evaluate(() => [window.__storage, [...document.querySelectorAll('[data-card=radar] *')].flatMap((e) => [...e.attributes].map((x) => x.value)).filter((v) => /\d{4}-\d\d-\d\d|합성/.test(v)).length]), [0, 0], L('radar: nothing stored, nothing of the record in an attribute'));
      await invariants(c.page, L('radar'));
      await home(c, keys[3]);
      const r3 = await look(c.page);
      same([r3.axes[2].startsWith('기업 NA · 가격 축 생산 전'), r3.shape], [true, r0.shape], L('radar: an axis without a value — NA with its reason, the same elements and attributes'));
      await home(c, OUTSIDE);
      const rOut = await look(c.page);
      same([rOut.ink < r0.ink / 2, rOut.said.startsWith('레이더를 읽지 못했습니다 · 범위 밖'), [...rOut.lines, ...rOut.axes].every((t) => t === '—'), rOut.shape], [true, true, true, r0.shape],
        L('radar: a company outside the private file — said once, a dash in each of the ten lines, only the grid, the same elements'));
      await checkEmptyRows(c.page, 'radar', 6);
      // #746 review: a comparison line with one valid axis is still seen (a ring at that vertex), unlike one with none
      { const lone = (q) => (pack) => { const rec = pack.sections.stat_radar.companies[keys[0]], cell = (v) => (v === null ? { value: null, reason: 'PRICE_PHASE_PENDING', n: 6 } : { value: v, reason: null, n: 6 });
          for (const [i, a] of ['q', 'g', 'v', 'price_stability', 'drawdown_defense', 'relative_strength'].entries()) { rec.axes[a] = { value: null, reason: 'PRICE_PHASE_PENDING' }; rec.comparisons.market.axes[a] = cell(i === 0 ? q : null); rec.comparisons.market.median.axes[a] = cell(i === 0 ? q : null); rec.comparisons.sector.axes[a] = { value: null, reason: 'PRICE_PHASE_PENDING', n: 5 }; rec.comparisons.sector.median.axes[a] = { value: null, reason: 'PRICE_PHASE_PENDING', n: 5 }; } };
        const one = await open(width, pinned.publication_id, lone(70)), zero = await open(width, pinned.publication_id, lone(null));
        await home(one, KEY); await home(zero, KEY);
        const a1 = await look(one.page), a0 = await look(zero.page);
        ok(a1.axes[0].includes('시장 70 (유효 6)') && a0.axes[0].includes('시장 NA') && a1.ink > a0.ink + 10, L('radar: one valid comparison axis is drawn (a ring), all missing is not — ' + a1.ink + ' / ' + a0.ink));
        same(a1.shape, a0.shape, L('radar: the same elements and attributes for both'));
        await one.context.close(); await zero.context.close(); }
      await c.page.evaluate(() => window.__endSession());
      await c.page.waitForFunction(() => document.querySelectorAll('[data-card=radar], canvas, [data-ram-price]').length === 0 && !!document.querySelector('[data-login]'), null, { timeout: 5000 });
      await c.context.close();
    }

    // 주식시장 위치 · 순환매 (private, 매크로 tab): the market phase part over the hookup's market_snapshot — said as of its day,
    // ◇ 잠정 until the confirmation rule is chosen, ten fixed sector rows; the same elements whatever the snapshot says.
    {
      const macro = async (edit) => { const c = await open(width, pinned.publication_id, edit);
        await c.page.goto(server.base + 'app-scope.html'); await c.page.locator('[data-band=live]').waitFor();
        await c.page.click('[data-k=zone-private]'); await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
        await c.page.click('[data-k=tab-macro]'); await c.page.locator('[data-card=phase]').waitFor(); return c; };
      const look = (page) => page.$eval('[data-card=phase]', (c) => ({ lines: Object.fromEntries([...c.querySelectorAll('[data-phase-line]')].map((e) => [e.dataset.phaseLine, e.textContent])), sectors: Object.fromEntries([...c.querySelectorAll('[data-phase-sector]')].map((e) => [e.dataset.phaseSector, e.querySelector('.sc-tech-val').textContent])),
        ram: [...c.querySelectorAll('[data-phase-line], [data-phase-sector] .sc-tech-val')].every((e) => e.textContent === e.querySelector('[data-ram-price]').textContent),
        // (the card head carries the public data chip of the tab, which appears when the tab's own public file has loaded: left out)
        shape: [c, ...c.querySelectorAll('*')].filter((e) => !e.closest('.sc-card-head')).map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')) }));
      const c = await macro(null), ph = await look(c.page), day = hookupCopy().pack.sections.market_snapshot.snapshot.session_day;
      await c.page.click('[data-k=rot-group-MID]');
      same(await c.page.locator('[data-phase-sector]:visible').count(),3,L('mid sectors'));
      await c.page.click('[data-k=rot-group-MID]');
      same(await c.page.locator('[data-phase-sector]:visible').count(),10,L('all sectors'));
      same([Object.keys(ph.lines), Object.keys(ph.sectors).length, ph.ram], [['market', 'rotation', 'history', 'rules'], 10, true], L('phase: four lines and ten sector rows, all RAM text'));
      same([ph.lines.market, ph.lines.rotation, ph.lines.history], ['시장 위치 상승 · 초입 ◇ 잠정 · 1거래일째 · 200일 평균보다 +4.7% · 오른 기업 비율 +16.7%p (5/6, 한 달 전 4/6)', '순환매 진행 중 · 한 달 전 주도 초기 → 지금 중기 ◇ 잠정 · 1거래일 이상', '변화 이력 · 관측을 시작한 뒤 주도 변경 없음'], L('phase: position, rotation and history as the part computes them'));
      ok(ph.lines.rules.includes('시장 위치: 바로 확정 상승 / 10거래일 연속 미확정 / 장기선 ±2% 띠 상승 / 월말 판정 미확정') && ph.lines.rules.includes('주도 묶음: 바로 확정 중기 (' + day + '부터)'), L('phase: the four candidate rules with what each says today — ' + ph.lines.rules));
      same([ph.sectors.INFORMATION_TECHNOLOGY, ph.sectors.FINANCIALS], ['주도 (한 달 전 부진) · 시장 대비 1개월 +19.0%p · 3개월 +17.1%p', '부진 (한 달 전 주도) · 시장 대비 1개월 −17.6%p · 3개월 −2.9%p'], L('phase: a sector now and a month ago'));
      same(await c.page.evaluate((d) => [window.__storage, [...document.querySelectorAll('[data-card=phase] *')].flatMap((e) => [...e.attributes].map((x) => x.value)).filter((v) => v.includes(d)).length], day), [0, 0], L('phase: nothing stored, nothing of the snapshot in an attribute'));
      await invariants(c.page, L('phase'));
      // without the section: every line says so, the same elements and attributes
      ok(await c.page.locator('[data-phase-sectors]').isVisible(), L('populated sectors stay open'));
      const none = await macro((pack) => { delete pack.sections.market_snapshot; }), pn = await look(none.page);
      const said = await none.page.$eval('[data-card=phase] .reason', (e) => e.textContent);
      await checkEmptyRows(none.page, 'phase', 10);
      same([said.startsWith('시장 위치를 읽지 못했습니다'), [...Object.values(pn.lines), ...Object.values(pn.sectors)].every((t) => t === '\u2014'), pn.shape], [true, true, ph.shape], L('phase: the section is not published — said once, a dash in each line and sector row (2026-12-18 review: no repeated notice), the same elements and attributes — ' + JSON.stringify(Object.values(pn.lines).map((t) => t.slice(0, 40))) + ' ' + pn.shape.filter((x, i) => x !== ph.shape[i]).slice(0, 3).join(' | ')));
      // #747 review: the card does not hang on the public publication — with the public file missing (404) and a good private
      // pack it is still shown; the public macro cards keep their own condition (the tab's placeholder stands in)
      { const off = await open(width, pinned.publication_id);
        await off.context.route('**/qgv-official.json*', (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }));
        await off.page.goto(server.base + 'app-scope.html'); await off.page.waitForSelector('[data-rank-table]');
        await off.page.click('[data-k=zone-private]'); await off.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
        await off.page.click('[data-k=tab-macro]'); await off.page.locator('[data-card=phase]').waitFor();
        const po = await look(off.page);
        same([po.lines.market, po.lines.rotation, await off.page.$$eval('[data-card=lights], [data-card=macro]', (l) => l.length), await off.page.$$eval('[data-not-ready]', (l) => l.length)], [ph.lines.market, ph.lines.rotation, 0, 1], L('phase: shown without the public publication — the same lines, no public macro card'));
        await off.context.close(); }
      // the company home says the same position in one line (the detail stays on this tab); without the section it says so
      // in the same elements; the public zone has no such card
      { const KEY = 'NASDAQ:ABNB', brief = async (edit) => { const b = await open(width, pinned.publication_id, edit);
          await b.page.goto(server.base + 'app-scope.html'); await b.page.locator('[data-band=live]').waitFor();
          await b.page.click('[data-k=zone-private]'); await b.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
          await b.page.fill('[data-k=search]', KEY.split(':')[1]); await b.page.locator(`[data-hit="${KEY}"]`).click(); await b.page.locator('[data-card=phase-brief]').waitFor(); return b; };
        const seen = (page) => page.$eval('[data-card=phase-brief]', (c) => ({ text: c.querySelector('[data-phase-brief]').textContent, ram: c.querySelector('[data-phase-brief]').textContent === c.querySelector('[data-phase-brief] [data-ram-price]').textContent,
          shape: [...c.querySelectorAll('*')].filter((e) => !e.closest('.sc-card-head')).map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')) }));
        const b = await brief(null), sb = await seen(b.page), bn = await brief((pack) => { delete pack.sections.market_snapshot; }), sn = await seen(bn.page);
        same([sb.text, sb.ram], ['기준일 ' + day + ' · 시장 위치 상승 · 초입 ◇ 잠정 · 순환매 진행 중 · 지금 주도 중기 ◇ 잠정', true], L('phase 한 줄: the company home says the position in one RAM line'));
        same([sn.text.startsWith('시장 위치를 읽지 못했습니다'), sn.ram, sn.shape], [true, true, sb.shape], L('phase 한 줄: without the section — said so, the same elements and attributes'));
        same(await b.page.evaluate((d) => [window.__storage, [...document.querySelectorAll('[data-card=phase-brief] *')].flatMap((e) => [...e.attributes].map((x) => x.value)).filter((v) => v.includes(d)).length], day), [0, 0], L('phase 한 줄: nothing stored, nothing of the snapshot in an attribute'));
        await b.page.evaluate(() => window.__endSession());
        await b.page.waitForFunction(() => document.querySelectorAll('[data-card=phase-brief], [data-ram-price]').length === 0, null, { timeout: 5000 });
        await bn.page.click('[data-k=zone-public]'); await bn.page.waitForFunction(() => !document.querySelector('[data-priv-strip]'));
        same(await bn.page.$$eval('[data-card=phase-brief]', (l) => l.length), 0, L('phase 한 줄 공개: no card'));
        await b.context.close(); await bn.context.close(); }
      // the session ends on this tab; the public zone has no such card
      await c.page.evaluate(() => window.__endSession());
      await c.page.waitForFunction(() => document.querySelectorAll('[data-card=phase], [data-ram-price]').length === 0 && !!document.querySelector('[data-login]'), null, { timeout: 5000 });
      await none.page.click('[data-k=zone-public]'); await none.page.waitForFunction(() => !document.querySelector('[data-priv-strip]'));
      same(await none.page.$$eval('[data-card=phase]', (l) => l.length), 0, L('phase 공개: no card'));
      await c.context.close(); await none.context.close();
    }

    // 사건 줄의 주가 반응 (private, company home): the event part over market_snapshot's sessions and the company's bars — one
    // RAM sentence per event, by date; what the pack does not state yet is said as a reason.
    {
      const pricesOn = (basis) => (pack) => { const one = Object.values(pack.sections.company_prices)[0], days = []; let t = Date.parse(one.price_day + 'T00:00:00Z');
        while (days.length < 120) { days.unshift(new Date(t).toISOString().slice(0, 10)); t -= 864e5; }
        pack.sections.company_prices = { ABNB: { ...one, symbol: 'ABNB', basis, bars: days.map((day, i) => ({ day, open: String(100 + i), high: String(102 + i), low: String(99 + i), close: String(101 + i), volume: '1000' })) } }; };
      const events = async (basis) => { const c = await open(width, pinned.publication_id, pricesOn(basis));
        const day = hookupCopy().pack.sections.company_prices.SYN001.price_day, doc = OP_FIX.payload([KEY, ...keys.slice(1)], day + 'T23:00:00Z');
        await c.context.route('**/' + OP_FIX.FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(doc) }));
        await c.page.goto(server.base + 'app-scope.html'); await c.page.locator('[data-band=live]').waitFor();
        await c.page.click('[data-k=zone-private]'); await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
        await c.page.fill('[data-k=search]', KEY.split(':')[1]); await c.page.locator(`[data-hit="${KEY}"]`).click(); await c.page.locator('[data-ev-list]').waitFor();
        await c.page.waitForFunction(() => [...document.querySelectorAll('[data-ev-price]')].every((e) => !e.textContent.includes('읽는 중')));
        return c; };
      const lines = (page) => page.$$eval('[data-ev]', (rows) => rows.map((r) => { const p = r.querySelector('[data-ev-price]'); return { text: p.textContent, ram: p.textContent === p.querySelector('[data-ram-price]').textContent, shape: [r, ...r.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name).sort().join(' ')) }; }));
      const adj = await events('SPLIT_ADJUSTED'), la = await lines(adj.page);
      ok(la.length === 5 && la.every((x) => x.ram && x.text.startsWith('공시 뒤 주가 (날짜 기준 · 배당 미반영) · 전날 → +1거래일 ')), L('events: five rows, each with one RAM sentence — ' + la.map((x) => x.text.slice(0, 60)).join(' | ')));
      ok(la.every((x) => /전날 → \+1거래일 \+\d+\.\d% · \+5거래일 (\+\d+\.\d%|NA \(아직 그만큼 지나지 않음\)) · 시장 대비 NA \(비교 지수의 기준 미확인\)/.test(x.text) && x.text.includes('섹터 대비 NA (분류 연결 전)')), L('events: the stock change is a number, the benchmark and the sector are reasons'));
      const raw = await events('RAW'), lr = await lines(raw.page);
      ok(lr.every((x) => x.text.includes('전날 → +1거래일 NA (분할 이력 미확인) · +5거래일 NA (') && x.text.includes(' · 시장 대비 NA (분할 이력 미확인)')), L('events: unadjusted bars without a split history — no number, the reason'));
      same(lr.map((x) => x.shape), la.map((x) => x.shape), L('events: the same elements and attribute names for both inputs'));
      await raw.page.click('[data-k=zone-public]'); await raw.page.locator('[data-ev-list]').waitFor();
      same(await raw.page.$$eval('[data-ev-price], [data-ram-price]', (l) => l.length), 0, L('events 공개: no price sentence'));
      await invariants(adj.page, L('events'));
      await adj.context.close(); await raw.context.close();
    }

    // A snapshot made for another publication is refused by the detail part: the reason, no value.
    const b = await open(width, 'another-publication');
    await b.detail(KEY, 'private');
    await b.page.waitForFunction(() => [...document.querySelectorAll('[data-priv-detail] b')].some((x) => x.textContent.startsWith('NA · ')));
    const other = await priv(b.page);
    same([other.marks, other.values.length, other.empty, other.score], [[''], 0, ['NA · 비공개 자료가 지금 게시본과 다른 판이거나 받아들일 수 없습니다'], pub.score], L('a snapshot of another publication: refused, the scores stay'));
    await b.context.close();
  }
  // 운영 팩 줄 (시안 v47; Codex part operatingView): the company line and the scope's group index, private, each one RAM text.
  {
    const L = (x) => `390 operating pack ${x}`;
    // The private table appears only when the pack covers the whole public scope (Codex #772). The synthetic pack holds six
    // companies, so the test copies its first row for every other published company and appends them to every order, keeping
    // the six (and their order, Codex #773) at the top.
    const orders = (pack) => { const op = pack.sections.operating_pack, c = op.companies, ci = c.columns.indexOf('company_id'), have = new Set(c.rows.map((r) => r[ci]));
      for (const k of Object.keys(O.PUB.rows)) if (!have.has(k)) { const r = [...c.rows[0]]; r[ci] = k; c.rows.push(r); }
      const extra = Array.from({ length: c.rows.length - 6 }, (_, i) => 6 + i); op.sort_orders.orders = op.sort_orders.orders.map((o) => [...o, ...extra]); };
    const o = await open(390, pinned.publication_id, orders);
    const enter = async () => { await o.page.goto(server.base + 'app-scope.html'); await o.page.locator('[data-band=live]').waitFor();
      await o.page.click('[data-k=zone-private]'); await o.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); }); };
    const block = (page, sel) => page.$eval(sel, (r) => ({ text: r.querySelector('[data-ram-price]').textContent, whole: r.querySelector('.sc-tech-val').textContent,
      shape: [r, ...r.querySelectorAll('*')].map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')) }));
    const op = hookupCopy().pack.sections.operating_pack, day = op.evaluation_day;
    await enter();
    // 리더보드 범위 카드 (전체 시장): the market index of the pack's last day.
    await o.page.locator('[data-gidx]').waitFor();
    const gi = await block(o.page, '[data-gidx]'), gl = gi.text.split('\n');
    same([gi.text === gi.whole, gl[0].startsWith('지수 101.0 (첫날 '), gl[0].endsWith(' = 100) · 오늘 +1.00%'), gl[1]], [true, true, true, '상승 4 / 평가 가능 6 · 구성 6곳 · 기준일 ' + day], L('index: level, day change, up/evaluable/members as one RAM text'));
    ok(await o.page.$eval('[data-gidx-chart]', (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height - 20).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n > 50; }), L('index: the line drawn on the canvas'));
    // 비공개 순위표 (위임 판단 8): the pack's order in memory, every row the same element; nothing about a company in attributes.
    await o.page.locator('[data-prt]').waitFor();
    const prt = (page) => page.$eval('[data-prt]', (tb) => ({ rows: [...tb.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('[data-ram-price]')].map((x) => x.textContent)),
      shape: [...tb.querySelectorAll('tbody *, tbody tr')].map((e) => e.tagName + ' ' + [...e.attributes].map((a) => a.name + '=' + a.value).sort().join(' ')),
      attrs: [...tb.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.value)) }));
    const p1 = await prt(o.page);
    same([p1.rows.length, p1.rows[0].length], [20, 7], L('private table: a page of twenty rows, seven RAM texts each (rank, name, total, Q, G, V, star)'));
    ok(p1.rows.every((r) => r.length === 7) && /^\d+ \/ \d+$/.test(p1.rows[0][0]), L('private table: the market rank of the first row'));
    ok(!p1.attrs.some((v) => keys.some((k) => v.includes(k) || v.includes(k.split(':')[1]))), L('private table: no company id or code in any attribute'));
    // Open by the name button with the keyboard: the company the memory order puts on row 1.
    await o.page.focus('[data-prt] tbody tr:first-child [data-k=prt-open-0]'); await o.page.keyboard.press('Enter');
    await o.page.locator('[data-co-priv]').waitFor();
    const firstOpened = await o.page.$eval('[data-card=company] .sc-title', (e) => e.textContent);
    await o.page.goBack(); await o.page.locator('[data-prt]').waitFor();
    // The star toggles that company; its button keeps the same name and attributes, only its RAM mark changes.
    const starBefore = await o.page.$eval('[data-prt] tbody tr:first-child [data-k=prt-fav-0]', (b) => [...b.attributes].map((a) => a.name + '=' + a.value).sort().join(' '));
    await o.page.click('[data-prt] tbody tr:first-child [data-k=prt-fav-0]');
    same(await o.page.$eval('[data-prt] tbody tr:first-child [data-k=prt-fav-0]', (b) => [[...b.attributes].map((a) => a.name + '=' + a.value).sort().join(' '), b.textContent]), [starBefore, '★'], L('private table: the star mark is RAM text, the button unchanged'));
    await o.page.click('[data-prt] tbody tr:first-child [data-k=prt-fav-0]');
    // Keyboard on row 3's star (bot #772): after the redraw focus is back on row 3's star, so a second Enter undoes the same company.
    await o.page.focus('[data-prt] tbody tr:nth-child(3) [data-k=prt-fav-2]'); await o.page.keyboard.press('Enter');
    same(await o.page.evaluate(() => [document.activeElement.dataset.k, document.querySelector('[data-prt] tbody tr:nth-child(3) [data-k=prt-fav-2]').textContent]), ['prt-fav-2', '★'], L('private table: focus stays on the same row after a star'));
    await o.page.keyboard.press('Enter');
    same(await o.page.$$eval('[data-prt] [data-k^=prt-fav]', (l) => l.map((b) => b.textContent).join('')), '☆'.repeat(20), L('private table: the second Enter undid the same company'));
    // Sorting by Q changes the texts, not the rows' shape.
    await o.page.click('[data-k=psort-q]');
    same((await prt(o.page)).shape, p1.shape, L('private table: another sort, the same row shape'));
    await o.page.click('[data-k=psort-total]');
    // A public scope the pack does not cover whole (Codex #772): one company the pack lacks → the public table, not fewer rows.
    await o.context.close();
    { const q = await open(390, pinned.publication_id, (pack) => { orders(pack); const c = pack.sections.operating_pack.companies, ci = c.columns.indexOf('company_id'); c.rows[1] = [...c.rows[1]]; c.rows[1][ci] = 'NYSE:ZZZQ'; });
      await q.page.goto(server.base + 'app-scope.html'); await q.page.locator('[data-band=live]').waitFor();
      await q.page.click('[data-k=zone-private]'); await q.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
      await q.page.locator('[data-rank-table]').waitFor();
      same(await q.page.$$eval('[data-prt]', (l) => l.length), 0, L('private table: a partial overlap keeps the public table'));
      await q.context.close(); }
    // A duplicate beyond page 1 (Codex #772): of the last two published companies past row 20, the later takes the earlier's ID,
    // so the pack holds one twice and misses one; the order is still a valid permutation and both sit beyond the first page. The public table from page 1 on.
    { const q = await open(390, pinned.publication_id, (pack) => { orders(pack); const c = pack.sections.operating_pack.companies, ci = c.columns.indexOf('company_id'), n = c.rows.length;
        const pub = c.rows.map((r, i) => [r[ci], i]).filter(([id, i]) => i >= 20 && !id.startsWith('TARGET:')).map(([, i]) => i), [x, y] = pub.slice(-2);
        c.rows[y] = [...c.rows[y]]; c.rows[y][ci] = c.rows[x][ci]; });
      await q.page.goto(server.base + 'app-scope.html'); await q.page.locator('[data-band=live]').waitFor();
      await q.page.click('[data-k=zone-private]'); await q.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
      await q.page.locator('[data-rank-table]').waitFor();
      same(await q.page.$$eval('[data-prt]', (l) => l.length), 0, L('private table: a duplicate ID beyond the first page keeps the public table'));
      await q.context.close(); }
    // The same table with the pack's order reversed: same rows, same attributes; row 1 now opens the other end of the order.
    { const r = await open(390, pinned.publication_id, (pack) => { orders(pack); const so = pack.sections.operating_pack.sort_orders, t = so.by_field.total; so.by_field.total = { asc: t.desc, desc: t.asc }; });
      await r.page.goto(server.base + 'app-scope.html'); await r.page.locator('[data-band=live]').waitFor();
      await r.page.click('[data-k=zone-private]'); await r.page.locator('[data-prt]').waitFor();
      const p2 = await prt(r.page);
      same(p2.shape, p1.shape, L('private table: a reversed order, identical rows and attributes'));
      ok(p2.rows[0][1] !== p1.rows[0][1], L('private table: only the RAM texts follow the order'));
      await r.page.focus('[data-prt] tbody tr:first-child [data-k=prt-open-0]'); await r.page.keyboard.press('Enter');
      await r.page.locator('[data-co-priv]').waitFor();
      ok(await r.page.$eval('[data-card=company] .sc-title', (e) => e.textContent) !== firstOpened, L('private table: row 1 opens the company the new order puts there'));
      await r.context.close(); }
    const o2 = await open(390, pinned.publication_id, orders); await o2.page.goto(server.base + 'app-scope.html'); await o2.page.locator('[data-band=live]').waitFor();
    await o2.page.click('[data-k=zone-private]'); await o2.page.locator('[data-prt]').waitFor();
    // 기업 요약: ranks with counts, the sector-basis rank held with its reason, six months and today.
    await o2.page.fill('[data-k=search]', KEY.split(':')[1]); await o2.page.locator(`[data-hit="${KEY}"]`).click(); await o2.page.locator('[data-co-priv]').waitFor();
    const c1 = await block(o2.page, '[data-co-priv]');
    same(c1.text.split('\n'), ['기준일 ' + day, '순위 · 전체 1 / 6 · 섹터 안 1 / 6 · 하위 산업 안 1 / 5', '섹터별 기준 순위 비교 불가 (SECTOR_BATCH_PENDING) · 종합 값 없음 (SECTOR_BATCH_PENDING) · Q 42.0 · G 41.0 · V 값 없음 (SECTOR_BATCH_PENDING)', '6개월 +5.0% · 오늘 0.0%'],
      L('company: four lines, a held value keeps its code, 0 is a value'));
    ok(c1.text === c1.whole && (await o2.page.$$eval('[data-co-priv] [data-ram-price]', (l) => l.length)) === 1, L('company: the whole line is one RAM text'));
    // Another company (its industry rank missing): the same elements and attributes, only the RAM text differs.
    const other = keys[5];
    await o2.page.fill('[data-k=search]', other.split(':')[1]); await o2.page.locator(`[data-hit="${other}"]`).click();
    await o2.page.waitForFunction(() => (document.querySelector('[data-co-priv] [data-ram-price]') || {}).textContent.includes('하위 산업 안 비교 불가'));
    const c6 = await block(o2.page, '[data-co-priv]');
    ok(c6.text.includes('하위 산업 안 비교 불가 (CLASSIFICATION_UNAVAILABLE)') && c6.text.includes('6개월 −0.0%') === false, L('company: a missing industry rank says why'));
    same(c6.shape, c1.shape, L('company: the shape does not depend on the private values'));
    // The evaluation day without a level (bot #770): said as missing, the last reading named with its own day, never 「오늘」.
    { const m = await open(390, pinned.publication_id, (pack) => { const g = pack.sections.operating_pack.group_index; const c = g.columns, last = g.rows.find((r) => r[0] === 'market' && r[c.indexOf('day')] === pack.sections.operating_pack.evaluation_day);
        const next = [...last]; next[c.indexOf('day')] = '2099-12-31'; next[c.indexOf('level')] = null; next[c.indexOf('daily_return_pct')] = null; next[c.indexOf('up_count')] = null; next[c.indexOf('evaluable_count')] = 0; g.rows.push(next); });
      await m.page.goto(server.base + 'app-scope.html'); await m.page.locator('[data-band=live]').waitFor();
      await m.page.click('[data-k=zone-private]'); await m.page.locator('[data-gidx]').waitFor();
      await m.page.waitForFunction(() => !document.querySelector('[data-gidx] [data-ram-price]').textContent.includes('읽는 중'));
      const lines = (await m.page.$eval('[data-gidx] [data-ram-price]', (e) => e.textContent)).split('\n');
      ok(lines[0].startsWith('지수 값 없음 · 마지막 값 101.0 (') && lines[0].endsWith(' · 오늘 값 없음') && lines[1] === '상승 값 없음 / 평가 가능 0 · 구성 6곳 · 기준일 2099-12-31', L('index: a missing last session is said so — ' + lines.slice(0, 2).join(' | ')));
      await m.context.close(); }
    // A session in the middle without a level (Codex #770): the line breaks there, nothing is drawn across the gap.
    { const m = await open(390, pinned.publication_id, (pack) => { const g = pack.sections.operating_pack.group_index, c = g.columns, ix = (k) => c.indexOf(k);
        const mk = (day, level) => { const r = [...g.rows.find((x) => x[0] === 'market')]; r[ix('day')] = day; r[ix('level')] = level; r[ix('daily_return_pct')] = null; return r; };
        g.rows = g.rows.filter((x) => x[0] !== 'market').concat([mk('2026-12-01', '100'), mk('2026-12-02', null), mk('2026-12-03', '108')]); });
      await m.page.goto(server.base + 'app-scope.html'); await m.page.locator('[data-band=live]').waitFor();
      await m.page.click('[data-k=zone-private]'); await m.page.locator('[data-gidx]').waitFor();
      await m.page.waitForFunction(() => !document.querySelector('[data-gidx] [data-ram-price]').textContent.includes('읽는 중'));
      const mid = await m.page.$eval('[data-gidx-chart]', (cv) => { const g = cv.getContext('2d'), x = Math.round(12 + (cv.width - 24) / 2), d = g.getImageData(x - 3, 0, 7, cv.height - 20).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; return n; });
      same(mid, 0, L('index: no ink over the missing middle session'));
      await m.context.close(); }
    // One session (Codex #770): a valid single reading is one dot; a single missing reading draws nothing.
    for (const [level, want] of [['100', true], [null, false]]) {
      const m = await open(390, pinned.publication_id, (pack) => { const g = pack.sections.operating_pack.group_index, c = g.columns;
        const r = [...g.rows.find((x) => x[0] === 'market')]; r[c.indexOf('level')] = level; r[c.indexOf('daily_return_pct')] = null; g.rows = g.rows.filter((x) => x[0] !== 'market').concat([r]); });
      await m.page.goto(server.base + 'app-scope.html'); await m.page.locator('[data-band=live]').waitFor();
      await m.page.click('[data-k=zone-private]'); await m.page.locator('[data-gidx]').waitFor();
      await m.page.waitForFunction(() => !document.querySelector('[data-gidx] [data-ram-price]').textContent.includes('읽는 중'));
      // Ink outside the middle band where an empty chart writes its fixed note (2026-12-18 review: no blank box).
      const ink = await m.page.$eval('[data-gidx-chart]', (cv, skip) => { const H = cv.height, band = skip ? H / 9 : -1, d = cv.getContext('2d').getImageData(0, 0, cv.width, H - 20).data; let n = 0, w = cv.width;
        for (let i = 3; i < d.length; i += 4) { const y = Math.floor((i - 3) / 4 / w); if (d[i] > 100 && Math.abs(y - H / 2) > band) n++; } return n; }, level === null);
      same(ink > 0, want, L('index: one session ' + (level === null ? 'missing draws no line (only the note)' : 'with a level is one dot')));
      await m.context.close(); }
    await invariants(o2.page, L('invariants'));
    // 공개: nothing of it.
    await o2.page.click('[data-k=zone-public]'); await o2.page.locator('[data-card=company]').waitFor();
    same([await o2.page.$$eval('[data-co-priv], [data-gidx]', (l) => l.length), await o2.page.$$eval('[data-ram-price]', (l) => l.length)], [0, 0], L('공개: no operating line, nothing private'));
    await o2.context.close();
  }
}

// #727 review: the screen reads the operating filing list under the operating roster's pin (hash and size). A file made for
// another roster is refused: the 공시 목록 card and the company events say the list could not be read, nothing is listed.
// 기업 성격 두 축: every published word, the missing-value reasons, the stale mark, a company outside the file, and a refused
// or absent file (nothing drawn, no placeholder, no error).
async function axesWalk(browser, server) {
  phase = 'axes';
  const ranked = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:') && Number.isInteger(O.PUB.rows[k].rank)).sort((a, b) => O.PUB.rows[a].rank - O.PUB.rows[b].rank);
  const [a, b, c, d, e, out, g] = ranked;
  const CASES = { [g]: { growth: 'low', cycle: 'not_cyclical', tags: ['earnings_decline'], stale: false, reasons: [] }, [a]: { growth: 'low', cycle: 'cyclical', tags: ['earnings_decline', 'cyclical'], stale: true, reasons: [] },
    [b]: { growth: null, cycle: null, tags: [], stale: false, reasons: ['REVENUE_CAGR_MISSING', 'CYCLICAL_UNRESOLVED'] },
    [c]: { growth: null, cycle: null, tags: [], stale: false, reasons: ['SOURCE_UNAVAILABLE'] },
    [d]: { growth: 'medium', cycle: 'not_cyclical', tags: ['stalwart', 'reit_asset_review'], stale: false, reasons: [] },
    [e]: { growth: 'low', cycle: 'not_cyclical', tags: ['slow_grower'], stale: false, reasons: [] } };
  const open = async (doc, status = 200) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    await O.routeOfficial(context);
    await context.route('**/' + AX_FILE + '*', (r) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(doc) }));
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    const home = async (k) => { await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor(); await page.locator(`[data-k="row-${k}"]`).click(); await page.locator('[data-card=company]').waitFor(); };
    return { context, page, errors, home };
  };
  const w = await open(axesDoc(CASES, [out]));
  await w.home(a); await w.page.locator('[data-axes]').waitFor();
  let x = await axesOf(w.page);
  same(x.pills, ['매출 성장 낮음 · 경기 민감', '경기 민감', '이익 감소', '지연 자료 기준'], 'axes: the 시안 shape: one axis pill, then the tags, 이익 감소 and 지연 자료 기준');
  same(x.guides, [['경기 민감', 4, false]], 'axes: one folded checklist per tag that has one (decision 107 wording), closed until pressed');
  same(x.notes, ['growth', 'down', 'stale'], 'axes: the growth band, 이익 감소 and the stale source each get one note');
  ok(x.text.includes('주당이익 3년 연평균 성장률이 0보다 작은 기업') && x.text.includes('지금은 붙이지 않습니다'), 'axes: 이익 감소 is the EPS growth rule (decision 119); 회생 검토 후보 is said to be not given now');
  await w.page.click('[data-ax-guide] summary');
  same(await w.page.$$eval('[data-ax-guide] li', (l) => l.map((x) => x.textContent)), ['업황이 지금 사이클의 어디쯤인지 (재고, 가격, 가동률)', '이익이 가장 좋을 때 값이 싸 보이는 착시', '불황을 버틸 재무인지 (빚과 현금)', '사이클이 꺾이는 신호가 보이면 다시 보기'], 'axes: the checklist opens with the approved four lines');
  await w.home(b); await w.page.locator('[data-axes]').waitFor(); x = await axesOf(w.page);
  same([x.pills, x.notes, x.guides], [['매출 성장 판단 불가 · 경기 민감 여부 미정'], ['REVENUE_CAGR_MISSING', 'CYCLICAL_UNRESOLVED', 'none'], []], 'axes: a missing axis says why, no guess, no checklist');
  await w.home(c); await w.page.locator('[data-axes]').waitFor(); x = await axesOf(w.page);
  same([x.pills, x.notes], [['분류 유보'], ['held']], 'axes: an unread source is 분류 유보 with its reason (시안 wording)');
  ok(x.text.includes('나쁘다는 뜻이 아닙니다'), 'axes: 분류 유보 says it is not a bad mark');
  await w.home(d); await w.page.locator('[data-axes]').waitFor(); x = await axesOf(w.page);
  same(x.pills, ['매출 성장 중간 · 경기 민감 아님', '꾸준한 성장', '리츠'], 'axes: a tag and the REIT mark');
  same([x.guides.map((g) => g[0]), x.notes], [['꾸준한 성장'], ['growth', 'reit']], 'axes: the REIT note, one checklist');
  await w.home(e); await w.page.locator('[data-axes]').waitFor(); x = await axesOf(w.page);
  same([x.pills, x.guides], [['매출 성장 낮음 · 경기 민감 아님', '느린 성장'], [['느린 성장', 3, false]]], 'axes: slow grower with its three-line checklist');
  await w.home(g); await w.page.locator('[data-axes]').waitFor(); x = await axesOf(w.page);
  same([x.pills, x.notes], [['매출 성장 낮음 · 경기 민감 아님', '이익 감소'], ['growth', 'down']], 'axes: a company whose only tag is 이익 감소 is not told 꼬리표 없음 (bot #765)');
  await w.home(out); await w.page.locator('[data-analysis=macro]').waitFor(); await w.page.waitForTimeout(300);
  same(await axesOf(w.page), null, 'axes: a company outside the file draws no block');
  await invariants(w.page, 'axes');
  same(w.errors, [], 'axes: no console or page error');
  await w.context.close();
  // Refused (one row with a sixth column) and absent: nothing drawn, the rest of the card as before.
  const bad = axesDoc(CASES); bad.records[a].price = 1;
  for (const [doc, status, why] of [[bad, 200, 'a refused file'], [{}, 404, 'an absent file']]) {
    const f = await open(doc, status);
    await f.home(a); await f.page.locator('[data-analysis=macro]').waitFor(); await f.page.waitForTimeout(300);
    same([await axesOf(f.page), await f.page.$$eval('[data-card=company] [data-co-scores]', (l) => l.length)], [null, 1], `axes: ${why} draws nothing and leaves the card whole`);
    same(f.errors, [], `axes: ${why} raises no error`);
    await f.context.close();
  }
}

/* 관계망 (시안 v47 relMini · relCard): the public relation summary read through IS2Scope.live.loadRelations (Main's read path,
   stubbed here around Codex's relationshipView part with a synthetic, schema-valid summary). */
function relDoc(keys) {
  const [a, b, c, d] = keys, n = (id, label, kind = 'issuer') => ({ id, label, kind, resolution: 'confirmed' });
  const e = (id, from, to, kind, date) => ({ id, from, to, kind, status: 'FACT', publicAllowed: true, sortValue: null, documentDate: date });
  return { schema: 'public-relationship-summary/1',
    nodes: [n('A', '합성 중심 가'), n('B', '합성 이웃 나'), n('C', '합성 미수집 다'), n('D', '합성 검토 라'), n('H', '합성 보유자', 'holder'), n('S', '합성 자회사'),
      n('M', '합성 운용사', 'manager'), n('K', '합성 고객'), n('F', '합성 먼 곳')],
    centers: [{ companyId: a, nodeId: 'A', collectionState: 'REVIEWED', evidenceState: 'FACT' }, { companyId: b, nodeId: 'B', collectionState: 'REVIEWED', evidenceState: 'FACT' },
      { companyId: c, nodeId: 'C', collectionState: 'NOT_COLLECTED', evidenceState: 'NOT_COLLECTED' }, { companyId: d, nodeId: 'D', collectionState: 'REVIEWED', evidenceState: 'NO_EVIDENCE' }],
    edges: [e('e1', 'H', 'A', 'ownership_5pct', '2026-11-02'), e('e2', 'A', 'S', 'subsidiary', '2026-02-20'), e('e3', 'M', 'A', 'manager_holding', '2026-11-14'),
      e('e4', 'B', 'A', 'supplier_customer', '2026-02-10'), e('e5', 'A', 'K', 'supplier_customer', '2026-02-10'), e('e6', 'A', 'B', 'competitor', '2026-02-10'),
      e('e7', 'B', 'F', 'supplier_customer', '2026-03-01')] };
}
async function relWalk(browser, server) {
  phase = 'relations';
  const ranked = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:') && Number.isInteger(O.PUB.rows[k].rank)).sort((x, y) => O.PUB.rows[x].rank - O.PUB.rows[y].rank);
  const [a, b, c, d, outside] = ranked, doc = relDoc(ranked);
  const open = async (width, height, stub) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    if (stub) await page.addInitScript(({ doc: body, fail }) => {
      const S = window.IS2Scope = window.IS2Scope || {}; let live; window.__relReads = 0;
      Object.defineProperty(S, 'live', { configurable: true, enumerable: true, get() { return live; }, set(api) {
        live = Object.freeze(Object.assign({}, api, { async loadRelations(g) { window.__relReads++; if (fail) return { ok: false, reason: 'RELATION_UNAVAILABLE' };
          const parsed = await g.Part.load({ readPublicRelationships: () => body }); return parsed ? { ok: true, doc: parsed } : { ok: false, reason: 'RELATION_INVALID' }; } })); } });
    }, stub);
    await O.routeOfficial(context);
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    const home = async (k) => { await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor(); await page.locator(`[data-k="row-${k}"]`).click(); if (width >= 1024) await page.locator(`[data-k="row-${k}"]`).click(); await page.locator('[data-card=company]').waitFor(); };
    return { context, page, errors, home };
  };
  const info = (p) => p.$eval('[data-rel-info]', (x) => [x.dataset.relInfo, x.querySelector('h3').textContent, x.textContent]);
  for (const [width, height] of [[390, 844], [1440, 1000]]) {
    const L = (m) => `${width} relations: ${m}`, w = await open(width, height, { doc, fail: false }), p = w.page;
    // Company home: the small 1단계 picture, every line of the centre, the way to the big one.
    await w.home(a); await p.locator('[data-card=rel] [data-rel-svg=mini]').waitFor();
    same([await p.$eval('[data-card=rel] [data-rel-count]', (x) => x.textContent), await p.$$eval('[data-rel-svg=mini] .sc-rel-nd', (l) => l.length), await p.$$eval('[data-rel-svg=mini] .sc-rel-e', (l) => l.length),
      await p.$$eval('[data-rel-svg=mini] .sc-rel-nd.me', (l) => l.map((x) => x.textContent)), await p.$$eval('[data-rel-svg=mini] .sc-rel-hit', (l) => l.length)],
      ['관계 6건', 6, 6, ['합성 중심 가'], 0], L('company home draws the 1단계 picture: six facts, six dots, the centre marked, no line targets on the small one'));
    const order = await p.$$eval('[data-card]', (l) => l.map((x) => x.dataset.card));
    ok(order.indexOf('rel') === order.indexOf('analysis') + 1 && order.indexOf('more') === order.indexOf('rel') + 1, L('the card sits between 다섯 가지 분석 and 기업 더 알기 (시안 order)'));
    same(await p.$$eval('[data-rel-svg=mini] .sc-rel-nd', (l) => l.map((x) => [x.querySelector('text').textContent, x.getAttribute('class').replace(/\s+/g, ' ')]).sort()),
      [['합성 고객', 'sc-rel-nd'], ['합성 보유자', 'sc-rel-nd ext'], ['합성 운용사', 'sc-rel-nd mgr'], ['합성 이웃 나', 'sc-rel-nd'], ['합성 자회사', 'sc-rel-nd'], ['합성 중심 가', 'sc-rel-nd me']],
      L('dots: an issuer is a plain circle, a holder outside the list dashed, a manager a double circle'));
    same(await p.$$eval('[data-rel-svg=mini] .sc-rel-e', (l) => l.map((x) => [x.getAttribute('stroke-dasharray') || '-', x.getAttribute('marker-end') ? 'arrow' : '-', x.getAttribute('stroke-width')].join(' | ')).sort()),
      ['- | - | 3', '- | arrow | 1.6', '- | arrow | 1.6', '- | arrow | 3', '3 5 | - | 1.6', '8 3 | - | 1.6'], L('the kind is the line shape (solid, arrow, long dash, dash), not a colour'));
    same(await p.evaluate(() => window.__relReads), 1, L('one read on the company home'));
    await p.click('[data-k=relgo]'); await p.locator('[data-rel-svg=big]').waitFor();
    same([await p.evaluate(() => location.hash.includes('news')), await p.evaluate(() => window.__relReads)], [true, 1], L('→ 크게 보기 opens 뉴스·공시 with the same company; no second read'));
    // Big picture: the centre's facts first, a line from the list picks that line and shows its document date.
    let x = await info(p);
    same([x[0], x[1], x[2].includes('지금 가운데 기업 · 이어진 곳 6개'), await p.$$eval('[data-rel-info] li', (l) => l.length)], ['node', '합성 중심 가', true, 6], L('info starts at the centre with its six lines'));
    await p.click('[data-rel-line=e4]'); x = await info(p);
    same([x[0], x[1], x[2].includes('사 오는 곳·파는 곳'), x[2].includes('근거 문서일 2026-02-10'), await p.$$eval('[data-rel-svg=big] .sc-rel-e.on', (l) => l.length), await p.$$eval('[data-rel-svg=big] .sc-rel-elab', (l) => l.map((t) => t.textContent))],
      ['edge', '합성 이웃 나 → 합성 중심 가', true, true, 1, ['사 오는 곳·파는 곳']], L('a picked line: direction (supplier → customer), kind, document date, the line lit and named'));
    await p.click('[data-k=relsel-a]'); x = await info(p);
    same([x[1], x[2].includes('가운데에서 1단계 · 이어진 곳 2개'), await p.$$eval('[data-rel-info] li .pill', (l) => l.map((t) => t.textContent).sort())], ['합성 이웃 나', true, ['경쟁', '파는 곳']], L('picking the other end lists its lines in its own words (파는 곳)'));
    same(await p.$$eval('[data-k=relopen]', (l) => l.length), 1, L('a confirmed issuer that is a listed company offers 기업 열기 (#778)'));
    // Kind chips turn a kind off; the count and the picture follow; a dot left without a line drops out.
    await p.click('[data-k=relk-supplier_customer]');
    same([await p.$eval('[data-card=rel] [data-rel-count]', (t) => t.textContent), await p.$eval('[data-k=relk-supplier_customer]', (b) => b.getAttribute('aria-pressed')), await p.$$eval('[data-rel-svg=big] .sc-rel-nd', (l) => l.length)],
      ['관계 4건', 'false', 5], L('a kind chip off: two lines and the customer dot leave'));
    // Round trip with the kind still off: the company home keeps every kind (it has no chips), the news card keeps its filter (Codex #777).
    await p.click('[data-k="tab-leaderboard"]'); await p.locator('[data-rel-svg=mini]').waitFor();
    same([await p.$eval('[data-card=rel] [data-rel-count]', (t) => t.textContent), await p.$$eval('[data-rel-svg=mini] .sc-rel-e', (l) => l.length)], ['관계 6건', 6], L('home summary ignores the news-tab kind filter'));
    await p.click('[data-k=relgo]'); await p.locator('[data-rel-svg=big]').waitFor();
    same([await p.$eval('[data-card=rel] [data-rel-count]', (t) => t.textContent), await p.$eval('[data-k=relk-supplier_customer]', (b) => b.getAttribute('aria-pressed'))], ['관계 4건', 'false'], L('back on 뉴스·공시 the filter is still shown and applied'));
    await p.click('[data-k=relk-supplier_customer]');
    // 2단계: the neighbour's own line comes in; the far dot is drawn small.
    await p.click('[data-k=reld-2]'); await p.locator('[data-rel-svg=big] .sc-rel-nd.far').waitFor();
    same([await p.$eval('[data-card=rel] [data-rel-count]', (t) => t.textContent), await p.$$eval('[data-rel-svg=big] .sc-rel-nd.far text', (l) => l.map((t) => t.textContent))], ['관계 7건', ['합성 먼…']], L('2단계 adds the neighbour\'s line and its far dot'));
    // Keyboard: Enter on a dot picks it.
    await p.focus('[data-rel-svg=big] [data-rel-node=K]'); await p.keyboard.press('Enter'); x = await info(p);
    same([x[1], await p.$eval('[data-rel-svg=big] [data-rel-node=K]', (g) => g.classList.contains('sel'))], ['합성 고객', true], L('Enter on a dot picks it'));
    same(await p.evaluate(() => [document.activeElement.dataset.relNode, document.activeElement.closest('[data-rel-svg]').dataset.relSvg]), ['K', 'big'], L('focus stays on the picked dot after the redraw (Codex #777)'));
    same(await p.$$eval('[data-k=relopen]', (l) => l.length), 0, L('no 기업 열기 for a dot that is not a listed company'));
    const order0 = await p.$$eval('[data-rel-svg=big] [data-rel-node]', (l) => l.map((g) => g.dataset.relNode));
    await p.keyboard.press('Tab'); const nextDot = await p.evaluate(() => document.activeElement.dataset.relNode || null);
    same(nextDot, order0[order0.indexOf('K') + 1] || null, L('Tab goes on to the next dot'));
    if (nextDot) { await p.keyboard.press('Space'); same(await p.evaluate(() => document.activeElement.dataset.relNode), nextDot, L('Space picks it and keeps focus there')); await p.focus('[data-rel-svg=big] [data-rel-node=K]'); await p.keyboard.press('Enter'); }
    // Zoom changes only the view box; 전체 보기 brings it back.
    const vb0 = await p.$eval('[data-rel-svg=big]', (s) => s.getAttribute('viewBox'));
    await p.click('[data-k=relzoom-in]'); const vb1 = await p.$eval('[data-rel-svg=big]', (s) => s.getAttribute('viewBox'));
    await p.click('[data-k=relzoom-fit]');
    ok(vb1 !== vb0 && (await p.$eval('[data-rel-svg=big]', (s) => s.getAttribute('viewBox'))) === vb0, L('+ narrows the view box, 전체 보기 restores it'));
    same(await p.$eval('[data-k=relk-supplier_customer] small', x => x.textContent), '2', L('direct counts exclude second-hop edges'));
    {
      const graph = p.locator('[data-rel-svg=big]');
      const camera = () => graph.evaluate(s => s.getAttribute('viewBox'));
      await graph.focus();
      await p.keyboard.press('ArrowRight');
      ok(await camera() !== vb0, L('arrow keys pan the graph'));
      await graph.evaluate(s => {
        const r = s.getBoundingClientRect();
        s.dispatchEvent(new WheelEvent('wheel', {clientX:r.left + 15,clientY:r.top + 15,deltaY:-80,cancelable:true}));
      });
      ok(Number((await camera()).split(' ')[2]) < Number(vb0.split(' ')[2]), L('wheel zoom narrows the graph'));
      await p.click('[data-k=relzoom-fit]');
      same(await camera(), vb0, L('fit resets pan and zoom'));
    }

    {
      const cameraTest = await p.$eval('[data-rel-svg=big]',s=>{
        const b=s.getBoundingClientRect(), emit=(type,id,x,y)=>s.dispatchEvent(new PointerEvent('pointer'+type,{pointerType:'touch',pointerId:id,clientX:b.left+x,clientY:b.top+y,bubbles:true}));
        const box=()=>[s.viewBox.baseVal.x,s.viewBox.baseVal.width];
        const start=box();
        emit('down',11,50,50);emit('move',11,70,60);const pan=box();
        emit('down',12,90,60);emit('move',12,110,60);const pinch=box();
        emit('up',12,110,60);emit('up',11,70,60);
        return [pan[0]<start[0],pinch[1]<pan[1]];
      });
      same(cameraTest,[true,true],L('pan and pinch'));
      await p.click('[data-k=relzoom-fit]');
    }
    // Drag moves that dot only and keeps it there after the next drawing.
    const t0 = await p.$eval('[data-rel-svg=big] [data-rel-node=S]', (g) => g.getAttribute('transform'));
    const box = await p.$eval('[data-rel-svg=big] [data-rel-node=S] circle', (c) => { const r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.move(box[0], box[1]); await p.mouse.down(); await p.mouse.move(box[0] + 30, box[1] + 20, { steps: 5 }); await p.mouse.up();
    const t1 = await p.$eval('[data-rel-svg=big] [data-rel-node=S]', (g) => g.getAttribute('transform'));
    ok(t1 !== t0 && (await info(p))[1] === '합성 고객', L('a drag moves the dot and does not pick it'));
    // The list view: one row per drawn line, readable without the picture; a row opens that line in the picture.
    await p.click('[data-k=relv-list]');
    same([await p.$$eval('[data-rel-list-view] li', (l) => l.length), await p.$$eval('[data-rel-svg]', (l) => l.length)], [7, 0], L('목록 lists the seven lines and hides the picture'));
    await p.click('[data-rel-row=e7]'); x = await info(p);
    same([x[1], await p.$eval('[data-k=relv-graph]', (b) => b.getAttribute('aria-pressed'))], ['합성 이웃 나 → 합성 먼 곳', 'true'], L('a list row goes back to the picture with that line picked'));
    if (width >= 1024) {
      const [g, i] = await p.$$eval('.sc-rel-grid > *', (l) => l.map((e) => e.getBoundingClientRect().left));
      ok(i > g + 100, L('PC: the facts stand beside the picture'));
    }
    // 기업 열기: that company becomes the centre, on the same tab.
    await p.click('[data-rel-svg=big] [data-rel-node=B]').catch(async () => { await p.focus('[data-rel-svg=big] [data-rel-node=B]'); await p.keyboard.press('Enter'); });
    if (!(await p.$$eval('[data-k=relopen]', (l) => l.length))) { await p.focus('[data-rel-svg=big] [data-rel-node=B]'); await p.keyboard.press('Enter'); }
    await p.click('[data-k=relopen]'); await p.waitForFunction(() => { const g = document.querySelector('[data-rel-svg=big] .sc-rel-nd.me'); return g && g.dataset.relNode === 'B'; }, null, { timeout: 5000 }).catch(() => {});
    same([await p.$eval('[data-rel-svg=big] .sc-rel-nd.me', (g) => g.dataset.relNode), await p.$eval('[data-rel-info] h3', (x) => x.textContent), await p.evaluate(() => location.hash.includes('news'))],
      ['B', '합성 이웃 나', true], L('기업 열기 puts that company at the centre on the 뉴스·공시 tab'));
    // Other states: not collected, reviewed with nothing found, outside the summary.
    for (const [k, want] of [[c, '아직 모으지 않은 기업입니다'], [d, '검토한 범위 안에서 확인된 관계 0건']]) {
      await w.home(k); await p.locator('[data-card=rel] [data-rel-empty]').waitFor();
      same([await p.$eval('[data-card=rel] [data-rel-empty]', (e) => e.textContent), await p.$$eval('[data-card=rel] svg.sc-rel-g', (l) => l.length)], [want, 0], L(`state ${want}: said, nothing drawn`));
    }
    await w.home(outside); await p.locator('[data-card=rel] [data-rel-why]').waitFor();
    same(await p.$eval('[data-card=rel] [data-rel-why]', (e) => e.textContent), '관계 자료 대상이 아닌 기업입니다', L('a company outside the summary says so'));
    ok(!(await p.$eval('[data-card=rel]', (e) => e.textContent)).match(/추론|미확인/), L('the public card never speaks of inferred or unverified relations'));
    same(await p.evaluate(() => [window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [0, 0, 0], L('no storage touch, no CSP violation, no horizontal overflow'));
    same(w.errors, [], L('no console error'));
    await w.context.close();
  }
  // Dot ids that are Object.prototype names (accepted by the part) still get their own places (Codex #777).
  {
    const odd = JSON.parse(JSON.stringify(doc)), ren = { H: 'constructor', S: '__proto__', K: 'toString' };
    for (const n of odd.nodes) if (ren[n.id]) n.id = ren[n.id];
    for (const e of odd.edges) { if (ren[e.from]) e.from = ren[e.from]; if (ren[e.to]) e.to = ren[e.to]; }
    const w = await open(390, 844, { doc: odd, fail: false }), p = w.page;
    await w.home(a); await p.locator('[data-rel-svg=mini]').waitFor();
    const placed = await p.$$eval('[data-rel-svg=mini] .sc-rel-nd', (l) => l.map((g) => [g.dataset.relNode, /^translate\(\d+(\.\d+)?,\d+(\.\d+)?\)$/.test(g.getAttribute('transform'))]).sort());
    same(placed, [['A', true], ['B', true], ['M', true], ['__proto__', true], ['constructor', true], ['toString', true]], 'relations: prototype-named dot ids are drawn at their own numeric places');
    same(await p.$$eval('[data-rel-svg=mini] .sc-rel-e', (l) => l.filter((x) => ['x1', 'y1', 'x2', 'y2'].every((k) => Number.isFinite(Number(x.getAttribute(k))))).length), 6, 'relations: every line has numeric ends');
    await p.click('[data-k=relgo]'); await p.locator('[data-rel-svg=big]').waitFor();
    await p.focus('[data-rel-svg=big] [data-rel-node=toString]'); await p.keyboard.press('Enter');
    same([await p.$eval('[data-rel-info] h3', (x) => x.textContent), w.errors], ['합성 고객', []], 'relations: a prototype-named dot can be picked; no console error');
    await w.context.close();
  }
  // Without Main's read path (today's site) and with a failed read: a sentence, no picture.
  for (const [stub, want] of [[null, '준비 중 · 관계 자료 게시 전'], [{ doc, fail: true }, '관계 자료를 읽지 못했습니다'], [{ doc: { ...doc, schema: 'x' }, fail: false }, '관계 자료를 읽지 못했습니다']]) {
    const w = await open(390, 844, stub);
    await w.home(a); await w.page.locator('[data-card=rel] [data-rel-why]').waitFor();
    same([await w.page.$eval('[data-card=rel] [data-rel-why]', (e) => e.textContent), await w.page.$$eval('[data-card=rel] svg.sc-rel-g', (l) => l.length), w.errors], [want, 0, []], `relations: ${want}`);
    await w.context.close();
  }
}
/* 내 판단 (시안 v47 매크로 · 전체 시장; owner 12/12): the user's own phase and reason, on this device only, through the device store's
   existing macro estimate record (old ring key and schema); written only on the save click. */
async function judgeWalk(browser, server) {
  phase = 'judge';
  const KEY = 'investment.web.v1.macro-cycle-user-estimate';
  const open = async (width, seed) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    // The stored value a device already has, put there before the counting starts.
    if (seed !== undefined) await page.addInitScript(({ k, v }) => { localStorage.setItem(k, v); }, { k: KEY, v: seed });
    await page.addInitScript(trap);
    await O.routeOfficial(context);
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k="tab-macro"]'); await page.locator('[data-card=judge]').waitFor();
    return { context, page, errors };
  };
  const stored = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY);
  for (const width of [390, 1440]) {
    const L = (m) => `${width} judge: ${m}`, w = await open(width), p = w.page;
    const order = await p.$$eval('[data-card]', (l) => l.map((x) => x.dataset.card));
    same(order[order.length - 1], 'judge', L('내 판단 is the last card of the 매크로 tab (시안 order)'));
    same(await p.$eval('[data-card=judge] [data-basis-chip]', (x) => x.textContent), '이 기기 기록', L('its chip names this device\'s record, not the macro files\' time'));
    same([await p.$$eval('[data-card=judge] [data-k^=judge-]', (l) => l.map((b) => b.textContent)), await p.$$eval('[data-k=judge-save]', (l) => l.length), await p.$eval('[data-judge-hint]', (x) => x.textContent), await stored(p)],
      [['회복', '확장', '둔화', '침체', ''], 0, '국면을 고르면 저장할 수 있습니다', null], L('four phases, the reason box, no save before a phase, nothing stored'));
    await p.click('[data-k="judge-둔화"]');
    await p.fill('[data-k=judge-note]', '신규 주문 둔화 · 금리 부담');
    same([await p.$eval('[data-k="judge-둔화"]', (b) => b.getAttribute('aria-pressed')), await p.$eval('[data-judge-count]', (x) => x.textContent), await stored(p), await p.evaluate(() => window.__writes.length)],
      ['true', '16/200', null, 0], L('picking and typing write nothing'));
    await p.click('[data-k=judge-save]');
    let v = await stored(p);
    same([v.schema, v.rings.economy.length, v.rings.economy[0].from, v.rings.economy[0].to, v.rings.economy[0].note, await p.evaluate(() => window.__writes)],
      ['macro-cycle-user-estimate/2', 1, { phase: '둔화', part: '초입' }, { phase: '둔화', part: '후반' }, '신규 주문 둔화 · 금리 부담', ['setItem ' + KEY]], L('the save click writes one record in the old ring schema'));
    same([await p.$eval('[data-judge-msg]', (x) => x.textContent), await p.$$eval('[data-judge-list] li .pill', (l) => l.map((x) => x.textContent)), await p.$eval('[data-k=judge-note]', (x) => x.value), await p.$$eval('[data-k=judge-save]', (l) => l.length)],
      ['이 기기에 저장했습니다', ['둔화'], '', 0], L('saved: said, listed, the draft cleared'));
    // 침체 is stored with the old ring's word (수축) and shown as 침체; the box keeps at most 200 characters.
    await p.click('[data-k="judge-수축"]'); await p.fill('[data-k=judge-note]', '가'.repeat(250));
    same([await p.$eval('[data-k=judge-note]', (x) => x.value.length), await p.$eval('[data-judge-count]', (x) => x.textContent)], [200, '200/200'], L('the reason stops at 200 characters'));
    await p.click('[data-k=judge-save]'); v = await stored(p);
    same([v.rings.economy.map((e) => e.from.phase), v.rings.economy[1].note.length, await p.$$eval('[data-judge-list] li .pill', (l) => l.map((x) => x.textContent))], [['둔화', '수축'], 200, ['침체', '둔화']], L('침체 is kept as the old ring\'s 수축 and listed newest first'));
    // It stays after a reload; deleting one record removes only that one.
    await p.reload(); await p.click('[data-k="tab-macro"]').catch(() => {}); await p.locator('[data-judge-list]').waitFor();
    same(await p.$eval('[data-judge-list] h3', (x) => x.textContent), '이 기기의 기록 2개 · 최근 2개', L('kept on this device'));
    const seq = (await stored(p)).rings.economy[0].seq;
    await p.click(`[data-k=judge-del-${seq}]`); v = await stored(p);
    same([v.rings.economy.map((e) => e.from.phase), await p.$eval('[data-judge-msg]', (x) => x.textContent)], [['수축'], '기록 하나를 지웠습니다'], L('지우기 removes that record only'));
    // Keyboard: Enter on a phase, Tab to the box.
    await p.focus('[data-k="judge-회복"]'); await p.keyboard.press('Enter');
    same(await p.evaluate(() => [document.activeElement.dataset.k, document.activeElement.getAttribute('aria-pressed')]), ['judge-회복', 'true'], L('Enter picks a phase and keeps focus'));
    same(await p.evaluate(() => [window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [0, 0, 0], L('no other storage, no CSP violation, no overflow'));
    same(w.errors, [], L('no console error'));
    await w.context.close();
  }
  // A ring record spanning phases (saved by the old ring) keeps both ends, across a reload (Codex #779).
  {
    const old = JSON.stringify({ schema: 'macro-cycle-user-estimate/2', next_seq: 2, rings: { economy: [{ seq: 1, saved_at: '2026-11-30T09:00:00Z', from: { phase: '회복', part: '후반' }, to: { phase: '확장', part: '초입' }, note: '옛 기록' }] } });
    const w = await open(390, old), p = w.page;
    const read = () => p.$$eval('[data-judge-list] li .pill', (l) => l.map((x) => x.textContent));
    same(await read(), ['회복 후반 → 확장 초입'], 'judge: an old span record shows both ends');
    await p.reload(); await p.click('[data-k="tab-macro"]').catch(() => {}); await p.locator('[data-judge-list]').waitFor();
    same([await read(), await p.evaluate(() => window.__writes)], [['회복 후반 → 확장 초입'], []], 'judge: still both ends after a reload, nothing written');
    const old2 = JSON.parse(old); old2.rings.economy[0].to = { phase: '수축', part: '후반' }; old2.rings.economy[0].from = { phase: '수축', part: '초입' };
    const w2 = await open(390, JSON.stringify(old2));
    same(await w2.page.$$eval('[data-judge-list] li .pill', (l) => l.map((x) => x.textContent)), ['침체'], 'judge: a whole-phase record reads as one word (수축 shown as 침체)');
    same([w.errors, w2.errors], [[], []], 'judge: no console error with old records');
    await w.context.close(); await w2.context.close();
  }
  // An unreadable stored value is never overwritten.
  const w = await open(390, '{not json');
  same([await w.page.$eval('[data-judge-why]', (x) => x.textContent), await w.page.$$eval('[data-k=judge-save],[data-k^="judge-"]', (l) => l.length), await w.page.evaluate((k) => localStorage.getItem(k), KEY), await w.page.evaluate(() => window.__writes), w.errors],
    ['이 기기에 저장된 기록을 읽을 수 없어 덮어쓰지 않습니다', 0, '{not json', [], []], 'judge: an unreadable record is said and left alone');
  await w.context.close();
}
/* 경고등 · 월별 (시안 v47; contract #780 monthly-warning-card/1): Main's read path and Codex's part are stubbed with a synthetic,
   contract-shaped file (10 judged indicators and one background, 24 months). */
function mwDoc() {
  const months = []; for (let i = 0; i < 24; i++) { const d = new Date(Date.UTC(2024, 11 + i, 1)); months.push(d.toISOString().slice(0, 7)); }
  const cell = (phase, reason = null) => ({ phase, reason, cutoff: '2026-11-30T23:59:59Z', source_hash: phase ? 'a'.repeat(64) : null });
  const tail = (head, list) => [...Array(24 - list.length).fill(head), ...list];
  const ind = (id, name, importance, hist, run, lower) => ({ id, name, importance, history: hist.map((p) => (Array.isArray(p) ? cell(p[0], p[1]) : cell(p))), current_run_months: run, run_is_lower_bound: lower });
  return { schema: 'monthly-warning-card/1', as_of_month: '2026-11', rule_version: 'synthetic', persistence_months: 1, months,
    indicators: [
      ind('E09', '장단기 금리차', 'high', tail('NORMAL', ['CAUTION', 'CAUTION', 'CAUTION', 'CAUTION']), 4, false),
      ind('E13', '실업률 상승 신호', 'high', tail('NORMAL', []), 24, true),
      ind('E14', '자본재 신규주문', 'normal', tail('NORMAL', ['CAUTION', [null, 'NO_PUBLIC_VINTAGE'], 'WARNING', 'WARNING']), 2, true),
      ind('E16', '산업생산', 'low', tail('NORMAL', ['WARNING', 'WARNING', 'WARNING']), 3, false),
      ind('E17', '주택 허가', 'normal', tail('NORMAL', ['CAUTION', [null, 'NEW_CODE_X']]), null, null),
      ind('E21', '신규 실업수당 청구', 'normal', tail('NORMAL', ['GOOD']), 1, false),
      ind('E22', '임시직 고용', 'low', tail('NORMAL', []), 24, true),
      ind('E25', 'GDP', 'low', tail('NORMAL', []), 24, true),
      ind('E26', '주당 근로시간', 'normal', tail('NORMAL', []), 24, true),
      ind('E36', '은행 대출기준', 'normal', tail('NORMAL', ['CAUTION']), 1, false),
      ] };
}
async function mwWalk(browser, server) {
  phase = 'monthly-lights';
  const doc = mwDoc();
  const open = async (width, stub) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    if (stub) await page.addInitScript(({ body, fail, src }) => {
      // The real part when given (the Codex fixture), else a pass-through for the screen-shaped synthetic file above.
      if (src) new Function(src)(); else (window.IS2ScopeParts ||= {}).monthlyWarningCard = Object.freeze({ parse: (d) => (d && d.schema === 'monthly-warning-card/1' ? d : null) });
      const S = window.IS2Scope = window.IS2Scope || {}; let live; window.__mwReads = 0;
      Object.defineProperty(S, 'live', { configurable: true, enumerable: true, get() { return live; }, set(api) {
        live = Object.freeze(Object.assign({}, api, { async loadMonthlyWarnings(g) { window.__mwReads++; if (fail) return { ok: false, reason: 'MONTHLY_UNAVAILABLE' };
          const d = g.Part.parse(body); return d ? { ok: true, doc: d } : { ok: false, reason: 'MONTHLY_INVALID' }; } })); } });
    }, stub && { src: null, ...stub });
    await O.routeOfficial(context);
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k="tab-macro"]'); await page.locator('[data-card=lights]').waitFor();
    return { context, page, errors };
  };
  for (const width of [390, 1440]) {
    const L = (m) => `${width} monthly lights: ${m}`, w = await open(width, { body: doc, fail: false }), p = w.page;
    await p.locator('[data-mw-chip]').waitFor();
    same([await p.$$eval('[data-card=lights]', (l) => l.length), await p.$$eval('[data-lights-chip]', (l) => l.length), await p.$eval('[data-mw-chip]', (x) => x.textContent), await p.evaluate(() => window.__mwReads)],
      [1, 0, '2026-11 월말 기준', 1], L('the monthly card replaces the three-light card (never both); its chip is the month; one read'));
    ok((await p.$eval('[data-band]', (b) => b.textContent)).includes('매크로는 월말 경고등 10개(2026-11)와 근거선'), L('the top band says what the tab shows (Codex #781)'));
    same(await p.$$eval('[data-card]', (l) => l.map((x) => x.dataset.card).slice(-3)), ['lights', 'macro', 'judge'], L('order with 내 판단 (#779): monthly lights, evidence lines, then 내 판단 last'));
    same(await p.$eval('[data-mw-sum]', (x) => x.textContent), '판정하는 지표 10개 · ● 경고 2 · ◐ 주의 2 · ○ 정상 5 · – 판정 없음 1', L('summary counts the last month (GOOD and NORMAL together as 정상)'));
    same(await p.$eval('[data-mw-high]', (x) => x.textContent), '중요도 높은 지표 2개 · 켜진 것 1: 장단기 금리차 ◐ 주의 · 실업률 상승 신호 ○ 정상', L('the high-importance line'));
    same([await p.$$eval('[data-mw-month]', (l) => l.length), await p.$$eval('[data-mw-month][aria-pressed=true]', (l) => l.map((b) => [b.dataset.mwMonth, b.getAttribute('aria-label')])), await p.$eval('[data-mw-month="2026-11"] .sc-mw-stack', (s) => [s.querySelectorAll('i.w').length, s.querySelectorAll('i.c').length])],
      [12, [['2026-11', '2026-11 · 경고 2 · 주의 2']], [2, 2]], L('the last 12 months as bars (시안), the last picked; units = 경고 2 dark, 주의 2 light'));
    const tiles = () => p.$$eval('[data-mw-ind]', (l) => l.map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
    same(await tiles(), ['◐장단기 금리차주의 4개월째', '○실업률 상승 신호정상 최소 24개월', '●자본재 신규주문경고 최소 2개월', '–주택 허가판정 없음 · NEW_CODE_X', '○신규 실업수당 청구양호 1개월째', '○주당 근로시간정상 최소 24개월', '◐은행 대출기준주의 1개월째', '●산업생산경고 3개월째', '○임시직 고용정상 최소 24개월', '○GDP정상 최소 24개월'],
      L('tiles grouped high → normal → low → background, glyph + word + run (lower bound as 최소)'));
    same(await p.$$eval('[data-mw-group]', (l) => l.map((g) => g.querySelector('h3').textContent)), ['중요도 높음 2개', '중요도 보통 5개', '중요도 낮음 3개'], L('importance groups as in 시안'));
    // An earlier month: the tiles show that month's states, no run (runs belong to the last month).
    await p.click('[data-mw-month="2026-08"]');
    same([await p.$eval('[data-mw-month="2026-08"]', (b) => b.getAttribute('aria-pressed')), (await tiles()).slice(0, 4), await p.$eval('[data-mw-sum]', (x) => x.textContent)],
      ['true', ['◐장단기 금리차주의', '○실업률 상승 신호정상', '◐자본재 신규주문주의', '○주택 허가정상'], '판정하는 지표 10개 · ● 경고 0 · ◐ 주의 2 · ○ 정상 8'], L('a picked month: that month\'s states and counts'));
    await p.click('[data-mw-month="2026-11"]');
    // A tile opens its 24 months, with the reason where a month has no judgement.
    await p.click('[data-mw-ind=E14]');
    same([await p.$$eval('[data-mw-flow=E14] li', (l) => l.length), await p.$$eval('[data-mw-flow=E14] li', (l) => l.slice(-4).map((x) => x.textContent)), await p.$eval('[data-mw-ind=E14]', (b) => b.getAttribute('aria-expanded'))],
      [24, ['2026-08◐ 주의', '2026-09– 판정 없음 · 그 달 공개판 없음', '2026-10● 경고', '2026-11● 경고'], 'true'], L('a tile opens its months with reasons'));
    await p.focus('[data-mw-ind=E09]'); await p.keyboard.press('Enter');
    same(await p.evaluate(() => [document.activeElement.dataset.mwInd, document.querySelectorAll('[data-mw-flow]').length]), ['E09', 1], L('Enter opens a tile and keeps focus; one open at a time'));
    same(await p.evaluate(() => [window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [0, 0, 0], L('no storage, no CSP violation, no overflow'));
    same(w.errors, [], L('no console error'));
    await w.context.close();
  }
  // The real part (#780) with its own synthetic fixture draws the card.
  {
    const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope_parts/fixtures/monthly_warning_card_synthetic.json'), 'utf8'));
    const w = await open(390, { body: fixture, fail: false, src: PART_SRC('monthly-warning-card.js') }), p = w.page;
    await p.locator('[data-mw-chip]').waitFor();
    same([await p.$eval('[data-mw-chip]', (x) => x.textContent), await p.$$eval('[data-mw-ind]', (l) => l.length), await p.$$eval('[data-mw-month]', (l) => l.length), await p.$$eval('[data-lights-chip]', (l) => l.length), w.errors],
      [fixture.as_of_month + ' 월말 기준', 10, Math.min(12, fixture.months.length), 0, []], 'monthly lights: the real part (#780) and its fixture draw ten tiles, the month bars, no error');
    await w.context.close();
  }
  for (const [stub, why] of [[null, 'no read path'], [{ body: doc, fail: true }, 'a failed read'], [{ body: { ...doc, schema: 'x' }, fail: false }, 'a refused file']]) {
    const w = await open(390, stub);
    await w.page.waitForTimeout(300);
    same([await w.page.$$eval('[data-mw-chip]', (l) => l.length), await w.page.$$eval('[data-card=lights] [data-lights-chip]', (l) => l.length), w.errors], [0, 1, []], `monthly lights: ${why} keeps the current three-light card`);
    ok((await w.page.$eval('[data-band]', (b) => b.textContent)).includes('매크로는 공개 경고등 3개와 근거선'), `monthly lights: ${why} keeps the three-light band text`);
    await w.context.close();
  }
}
/* 섹터 사이클 한눈에 (시안 v47; Codex part quarterlyCycle #783, file shape proposed there): Main's read path and the part are
   stubbed — the stub's summarize is the #783 algorithm copied for the test until the part is merged into this branch. */
function qcDoc() {
  const q = (n) => (2020 + Math.floor(n / 4)) + '-Q' + (1 + n % 4);
  const rows = (list) => list.map((phase, i) => ({ quarter: q(i), phase }));
  const [r, e, s, c] = ['RECOVERY', 'EXPANSION', 'SLOWDOWN', 'CONTRACTION'];
  return { schema: 'quarterly-scope-cycle/1-draft', as_of_quarter: '2024-Q4', rule_version: 'synthetic', scopes: [
    { kind: 'sector', id: 'S10', name: '합성 정보기술', rows: rows([c, r, r, r, e, e, e, e, e, e, s, s, s, c, c, c, c, r, r, r, e, e, e, e, e, e, s, s, s, c, c, c, c, r, r, r, e, e, e, e, e, e, s, s, s, c, c, c, c, r, r, r, e, e, e, e, e, e, s, s, s].slice(-20)) },
    { kind: 'sector', id: 'S20', name: '합성 금융', rows: rows(Array(20).fill(c)) },
    { kind: 'sector', id: 'S30', name: '합성 에너지', rows: rows([r, e, e, s, c, r, e, e, s, c, r, e, e, s, c, r, e, e, s, null]) },
    { kind: 'industry', id: 'I11', name: '합성 하위 산업', rows: rows([...Array(19).fill(r), e]) }] };
}
/* Cards that wait for the public classification (위임 판단 11; 오너 12/15 「멈추지 말고」), tried on a stand-in: the same live
   file with every company put round-robin in the synthetic sectors of qcDoc (one sub-industry each). 관계 요약 counts supplier
   facts by sector pair through Codex's sectorPairs (expected value from the part itself), the 전체 시장 cycle rows open their
   sector, and a sector's 매크로 tab shows that sector's own cycle. Never published with the stand-in. */
/* 비공개 전용 (P2, D-1216-6; the reader's interface as Main fixed it on #437): a stand-in reader with signal() and loadCompany()
   over the synthetic hookup session. Before a sign-in nothing is read and the first screen is the sign-in card; 예시 화면 보기
   shows the bundled example only; after the sign-in the edition is read once, the zone switch is gone, the band names V's
   price source (Codex: before the switch, the first private edition, a later one: only the basis day moves); a company's three
   files are read when it is opened, once per session, with the fixed failure words; values only under [data-ram-price] keep the
   same elements; signing out (here or elsewhere) empties the page and it starts again at the sign-in card. */
/* 12/20 지시 1·2: the sign-in card's states after a refused official read, and recovery in the same session (stand-in reader).
   A refused edition is never shown, nothing older or made-up stands in; 다시 읽기 asks once however often it is pressed; a company
   file that failed is asked again alone, the others stay; a late answer for one company never shows under another. */
async function stateWalk(browser, server) {
  phase = 'states';
  const KEY = 'NASDAQ:ABNB', L = (m) => `states: ${m}`, today = new Date().toISOString().slice(0, 10);
  const gate = async (code) => {
    const f = await privOpen(browser, server, 390, { signedIn: true, loadAns: code });
    await f.page.locator('[data-gate-why]').waitFor();
    const st = await f.page.evaluate(() => [document.querySelector('[data-gate] b').textContent, document.querySelector('[data-gate-why]').textContent,
      document.querySelectorAll('[data-band], [role=tablist], [data-rank-table], [data-ram-price]').length]);
    return [f, st];
  };
  for (const [code, word] of [['PRIVATE_NOT_READY', '로그인됨 · 공식 자료 준비 중'], ['PRIVATE_VALIDATOR_MISSING', '자료 형식 검증 실패 · 화면에 올리지 않았습니다'],
    ['OFFICIAL_INVALID', '자료 형식 검증 실패 · 화면에 올리지 않았습니다'], ['TOKEN_EXPIRED', '권한 만료 · 다시 로그인해 주세요'], ['NETWORK_UNAVAILABLE', '연결 오류 · 다시 읽기를 눌러 주세요']]) {
    const [f, st] = await gate(code);
    same([st[0], st[1].endsWith('(' + code + ')'), st[2]], [word, true, 0], L(code + ': the card says ' + word + ' with the code, nothing of an edition (old, example or refused) is on the page'));
    if (code === 'NETWORK_UNAVAILABLE') {
      // The server answers again: 다시 읽기 pressed three times asks once, the edition comes up, the failure line goes.
      const n0 = await f.page.evaluate(() => { window.__loadAns = null; return window.__loads; });
      await f.page.evaluate(() => { const b = document.querySelector('[data-k=gate-reload]'); b.click(); b.click(); b.click(); });
      await f.page.locator('[data-band=private]').waitFor();
      same([await f.page.evaluate(() => window.__loads) - n0, await f.page.$$eval('[data-gate-why], [data-gate]', (l) => l.length)], [1, 0], L('recovery: three presses ask once, the edition comes up, the failure line is gone'));
    }
    same(f.errors, [], L(code + ': no console or page error'));
    await f.context.close();
  }
  // The sign-in card in a failure state at the five widths: no sideways scroll, buttons ≥ 44px on touch screens, nothing under the header.
  for (const width of [360, 390, 412, 768, 1440]) {
    const f = await privOpen(browser, server, width, { signedIn: true, loadAns: 'NETWORK_UNAVAILABLE' });
    await f.page.locator('[data-gate-why]').waitFor();
    const m = await f.page.evaluate(() => {
      const card = document.querySelector('[data-gate]').getBoundingClientRect(), head = document.querySelector('header, .sc-top, .sc-head');
      return { wide: document.documentElement.scrollWidth - window.innerWidth, btn: Math.min(...[...document.querySelectorAll('[data-gate] button')].map((b) => b.getBoundingClientRect().height)),
        under: head ? head.getBoundingClientRect().bottom > card.top + 1 : false };
    });
    same([m.wide <= 0, width >= 1024 || m.btn >= 44, m.under], [true, true, false], L(`${width}: the failure card fits, its buttons are touch-sized (${m.btn}px), nothing overlaps it`));
    await f.context.close();
  }
  // The band's price source: the 11/11 baseline, a current KIS edition, a late KIS edition (its own day kept).
  for (const [src, day, want] of [[{ price_source: 'BASELINE_20261111', price_source_since: null }, null, /2026-11-11 기준본 · KIS 공식 판 준비 중 · 공식 평가 가격 기준일 \d{4}-\d{2}-\d{2} · 최신 가격 기준일과 다름/],
    [{ price_source: 'KIS_CLOSE', price_source_since: '2026-12-01' }, today, /V 가격 KIS 정규장 종가 \(2026-12-01부터\)(?! · 가격 갱신 지연)(?![\s\S]*(기준본|최신 가격 기준일과 다름))/],
    [{ price_source: 'KIS_CLOSE', price_source_since: '2026-11-20' }, '2026-11-20', /V 가격 KIS 정규장 종가 \(2026-11-20부터\) · 가격 갱신 지연 \(기준일 2026-11-20\)/]]) {
    const f = await privOpen(browser, server, 390, { signedIn: true, src, day });
    await f.page.locator('[data-band=private]').waitFor();
    const t = await f.page.$eval('[data-band]', (e) => e.textContent);
    ok(want.test(t), L('band: ' + want.source + ' — ' + t.slice(0, 160)));
    await f.context.close();
  }
  // A company file that failed comes back alone; the late answer of a company left behind never shows under the next.
  const f = await privOpen(browser, server, 390, { signedIn: true, ans: { charts: 'NETWORK_UNAVAILABLE' } });
  await f.page.locator('[data-band=private]').waitFor();
  await f.page.fill('[data-k=search]', 'ABNB'); await f.page.locator(`[data-hit="${KEY}"]`).waitFor(); await f.page.click(`[data-hit="${KEY}"]`);
  await f.page.waitForFunction(() => (document.querySelector('[data-co-route=charts]') || {}).textContent === '읽지 못함');
  same(await f.page.evaluate(() => [[...document.querySelectorAll('[data-co-route]')].map((x) => x.dataset.coRoute + ' ' + x.textContent), document.querySelectorAll('[data-fin-why]').length]),
    [['charts 읽지 못함', 'relations 읽음', 'disclosures 읽음'], 1], L('company: only the charts file failed, its reason said once for ①②④'));
  await f.page.evaluate((charts) => { window.__coAns = {}; window.__coDocs = { charts }; window.__co = []; }, { key: 'ABNB', edition_day: today, charts: FIN_FIX.payloadV2One(O.PUB.rows[KEY].cik) });
  await f.page.evaluate(() => { const b = document.querySelector('[data-k=co-reload]'); for (let i = 0; i < 4; i++) b.click(); });
  await f.page.locator('[data-fin-values]').waitFor();
  same([await f.page.evaluate(() => window.__co), await f.page.$$eval('[data-fin-why], [data-k=co-reload]', (l) => l.length)], [['charts ABNB'], 0],
    L('company: 다시 읽기 pressed four times asks the charts file once, the others stay, the chart is up and the failure line gone'));
  await f.page.evaluate(() => { window.__coDelay = 600; });
  await f.page.fill('[data-k=search]', 'A'); await f.page.waitForSelector('[data-hit]');
  await f.page.fill('[data-k=search]', 'A');
  const next = await f.page.$$eval('[data-hit]', (l, k) => (l.find((x) => x.dataset.hit !== k && /^[A-Z]+:/.test(x.dataset.hit)) || {}).dataset?.hit || null, KEY);
  ok(!!next, L('company switch: a second company to open'));
  await f.page.click(`[data-hit="${next}"]`);
  await f.page.waitForFunction(() => !/ABNB/.test([...document.querySelectorAll('.sc-crumbs li')].pop()?.textContent || 'ABNB'));
  await f.page.waitForFunction(() => document.querySelectorAll('[data-co-route]').length === 3 && [...document.querySelectorAll('[data-co-route]')].every((x) => x.textContent !== '읽는 중'), null, { timeout: 5000 });
  same(await f.page.$$eval('[data-fin-values]', (l) => l.length), 0, L('company switch: the next company never shows the first one\'s chart (its own file names another issuer and is refused)'));
  same(f.errors, [], L('company: no console or page error'));
  await f.context.close();
  // A charts answer whose body does not read (charts:null) is a failed read with 다시 읽기, never 읽음 with an empty chart;
  // the corrected answer then replaces it in the same session (Codex #807).
  const g = await privOpen(browser, server, 390, { signedIn: true });
  await g.page.locator('[data-band=private]').waitFor();
  await g.page.evaluate((day) => { window.__coDocs = { charts: { key: 'ABNB', edition_day: day, charts: null } }; }, today);
  await g.page.fill('[data-k=search]', 'ABNB'); await g.page.locator(`[data-hit="${KEY}"]`).waitFor(); await g.page.click(`[data-hit="${KEY}"]`);
  await g.page.waitForFunction(() => (document.querySelector('[data-co-route=charts]') || {}).textContent === '읽지 못함');
  same(await g.page.evaluate(() => [document.querySelectorAll('[data-k=co-reload]').length, (document.querySelector('[data-fin-why]') || {}).textContent]), [1, '① · ② · ④ 재무 자료를 읽지 못했습니다'],
    L('charts:null: a failed read with 다시 읽기, said once'));
  same(await g.page.evaluate(() => window.__inv || []), ['charts ABNB'], L('charts:null: the refused answer is dropped in the reader for that key only'));
  await g.page.evaluate((charts) => { window.__coDocs = { charts }; window.__co = []; }, { key: 'ABNB', edition_day: today, charts: FIN_FIX.payloadV2One(O.PUB.rows[KEY].cik) });
  await g.page.click('[data-k=co-reload]');
  await g.page.locator('[data-fin-values]').waitFor();
  same([await g.page.evaluate(() => window.__co), await g.page.$$eval('[data-fin-why], [data-k=co-reload]', (l) => l.length)], [['charts ABNB'], 0], L('charts:null then a good answer: asked again once, the chart is up'));
  same(g.errors, [], L('charts:null: no console or page error'));
  await g.context.close();
  // A body naming another issuer than the company's own CIK: a failed read, dropped in the reader, 다시 읽기 offered (Codex #807).
  const m = await privOpen(browser, server, 390, { signedIn: true });
  await m.page.locator('[data-band=private]').waitFor();
  await m.page.evaluate((charts) => { window.__coDocs = { charts }; }, { key: 'ABNB', edition_day: today, charts: FIN_FIX.payloadV2One('0000320193') });
  await m.page.fill('[data-k=search]', 'ABNB'); await m.page.locator(`[data-hit="${KEY}"]`).waitFor(); await m.page.click(`[data-hit="${KEY}"]`);
  await m.page.waitForFunction(() => (document.querySelector('[data-co-route=charts]') || {}).textContent === '읽지 못함');
  same(await m.page.evaluate(() => [document.querySelectorAll('[data-k=co-reload]').length, window.__inv || []]), [1, ['charts ABNB']], L('another issuer: a failed read, dropped in the reader, 다시 읽기 offered'));
  await m.context.close();
}
/* 사용자 흐름 (12/20 지시 A3): signed in on the stand-in reader, at the five widths: search → company home → QGV → 기술적 분석 →
   매크로 → 뉴스·공시 → back to the company home with the browser's back. The company and the picked tab stay, the picked tab is in
   view, a tab change starts at the top of the page, the page never scrolls sideways, and the tab and search targets are at least
   44px tall on touch screens. */
async function flowWalk(browser, server) {
  phase = 'user flow';
  const KEY = 'NASDAQ:ABNB', TABS = ['qgv', 'technical', 'macro', 'news'], FLOW = [];
  for (const width of [360, 390, 412, 768, 1440]) {
    const L = (m) => `${width} flow: ${m}`, touch = width < 1024;
    const f = await privOpen(browser, server, width, { signedIn: true });
    await f.page.locator('[data-band=private]').waitFor();
    await f.page.fill('[data-k=search]', 'ABNB');
    await f.page.locator(`[data-hit="${KEY}"]`).waitFor();
    const hit = await f.page.$eval(`[data-hit="${KEY}"]`, (e) => e.getBoundingClientRect().height);
    await f.page.click(`[data-hit="${KEY}"]`);
    await f.page.locator('[data-card=company]').waitFor();
    const state = () => f.page.evaluate(() => {
      const on = document.querySelector('.sc-tab-on'), row = document.querySelector('.sc-tabs-row'), r = on ? on.getBoundingClientRect() : null, rr = row ? row.getBoundingClientRect() : null;
      const crumbs = [...document.querySelectorAll('.sc-crumbs li')].map((x) => x.textContent.trim());
      const texts = [...document.querySelectorAll('#scope-app p, #scope-app li, #scope-app small')].map((x) => x.textContent.trim()).filter((t) => t.length > 12);
      const counts = {}; for (const t of texts) counts[t] = (counts[t] || 0) + 1;
      return { tab: on ? on.dataset.k : null, company: crumbs[crumbs.length - 1] || null, inView: !!(r && rr && r.left >= rr.left - 1 && r.right <= rr.right + 1),
        y: Math.round(window.scrollY), wide: document.documentElement.scrollWidth - window.innerWidth,
        tabH: Math.min(...[...document.querySelectorAll('.sc-tabs-row [data-k^=tab-]')].map((x) => x.getBoundingClientRect().height)),
        searchH: (document.querySelector('[data-k=search]') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height,
        repeats: Object.entries(counts).filter(([, n]) => n >= 3).map(([t, n]) => n + '× ' + t.slice(0, 40)), lates: document.querySelectorAll('[data-ram-price]').length };
    });
    const home = await state();
    same([home.tab, home.wide <= 0], ['tab-leaderboard', true], L('company home: 기업 홈 tab on, no sideways scroll'));
    const rows = [['home', home]];
    for (const t of TABS) {
      await f.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await f.page.click(`[data-k=tab-${t}]`);
      await f.page.waitForFunction((k) => (document.querySelector('.sc-tab-on') || {}).dataset?.k === 'tab-' + k, t);
      await f.page.waitForTimeout(150);
      if (t === 'technical' && width === 390) {
        await f.page.waitForFunction(() => { const e = document.querySelector('[data-card=tech] .sc-tech-head'); return e && !e.textContent.includes('읽는 중'); });
        const head = await f.page.$eval('[data-card=tech] .sc-tech-head', (e) => e.textContent);
        ok(head.startsWith('일봉 ') && / · 공식 평가는 \d{4}-\d{2}-\d{2} 가격 기준$/.test(head), L('technical: the KIS bars line says the official scores are priced on the baseline day (D-1220-4) — ' + head.slice(0, 140)));
      }
      const st = await state(); rows.push([t, st]);
      same([st.company, st.inView, st.wide <= 0, st.y], [home.company, true, true, 0], L(t + ': the company stays, the picked tab is in view, no sideways scroll, the page starts at the top'));
    }
    for (const t of [...TABS].reverse().slice(1).concat(['leaderboard'])) {
      await f.page.goBack();
      await f.page.waitForFunction((k) => (document.querySelector('.sc-tab-on') || {}).dataset?.k === 'tab-' + k, t);
    }
    const back = await state(); rows.push(['back', back]);
    same([back.tab, back.company, back.y > 0], ['tab-leaderboard', home.company, true], L('back four times: the company home again, the same company, where it was left (scrolled down before the first tab)'));
    if (touch) ok(hit >= 44 && home.tabH >= 44 && home.searchH >= 44, L(`touch targets ≥ 44px (hit ${hit}, tab ${home.tabH}, search ${home.searchH})`));
    same(f.errors, [], L('no console or page error'));
    FLOW.push([width, rows.map(([k, x]) => [k, x.y, x.repeats])]);
    await f.context.close();
  }
  if (process.env.FLOW_OUT) require('fs').writeFileSync(process.env.FLOW_OUT, JSON.stringify(FLOW, null, 1));
}
// The private-only page on the stand-in reader (privOnlyWalk, flowWalk).
function privOpen(browser, server, width, opts = {}) {
  const withPrices = (scale) => (pack) => { const one = Object.values(pack.sections.company_prices)[0];
    pack.sections.company_prices = { ABNB: { ...one, symbol: 'ABNB', bars: one.bars.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, ['open', 'high', 'low', 'close'].includes(k) ? String(Math.round(Number(v) * scale)) : v]))) } }; };
  return (async (width, { signedIn = false, src = { price_source: 'BASELINE_20261111', price_source_since: null }, day = null, ans = {}, scale = 1, loadMode = null, loadAns = null } = {}) => {
    const context = await browser.newContext({ viewport: { width, height: opts.height ?? 900 }, hasTouch: width < 1024 }), page = await context.newPage(), seen = [], errors = [];
    if (opts.now) await page.clock.setFixedTime(new Date(opts.now));
    await page.addInitScript(trap);
    await page.addInitScript(({ src, day, ans, loadMode, loadAns }) => {
      const S = window.IS2Scope = window.IS2Scope || {}; let live; window.__loads = 0; window.__co = []; window.__coAns = ans; window.__loadMode = loadMode; window.__loadAns = loadAns;
      const sig = () => (typeof window.__session === 'function' ? window.__session() : null);
      Object.defineProperty(S, 'live', { configurable: true, enumerable: true, get() { return live; }, set(api) {
        // __loadMode: 'reject' answers with a refused promise, 'throw' throws before any promise (Codex #799 7778723106).
        const load = (g) => { if (sig() !== null && window.__loadMode === 'throw') { window.__loads++; throw new Error('synthetic'); } return read(g); };
        const read = async (g) => { window.__loads++; if (sig() === null) return { ok: false, reason: 'AUTH_REQUIRED' };
          if (window.__loadMode === 'reject') throw new Error('synthetic');
          if (window.__loadAns) return { ok: false, reason: window.__loadAns };
          const r = await api.load(g); if (!r || !r.ok) return r;
          const d = r.data; return { ...r, data: { ...d, population: day ? { ...d.population, evaluation_day: day } : d.population, source: { ...d.source, edition_day: day || d.population.evaluation_day, ...src } } }; };
        // __attr: the macro file as macro-evidence/2 with its notice (the site's reader takes v2 once #800 is in).
        const loadMacro = async (g) => { const r = await api.loadMacro(g); return r && r.ok && window.__attr ? { ...r, payload: { ...r.payload, attributions: window.__attr } } : r; };
        live = Object.freeze(Object.assign({}, api, { load, signal: sig, loadMacro,
          invalidate(kind, key) { (window.__inv = window.__inv || []).push(kind + ' ' + key); return { ok: true }; },
            async loadCompany(kind, key) { window.__co.push(kind + ' ' + key); if (window.__coDelay) await new Promise((r) => setTimeout(r, window.__coDelay)); const a = window.__coAns[kind]; return a ? { ok: false, reason: a } : { ok: true, doc: (window.__coDocs || {})[kind] || { synthetic: true } }; } })); } });
    }, { src, day, ans, loadMode, loadAns });
    // Location.reload cannot be replaced on the real window. In this fixture only,
    // observe the draft at the reload boundary, then simulate a navigation failure.
    if (opts.failReload) await context.route('**/app-scope.js*', async (route) => {
      const response = await route.fetch();
      const script = await response.text();
      const call = 'W.location.reload();';
      assert.equal(script.split(call).length, 2, 'one reload boundary');
      await route.fulfill({ response, body: script.replace(call,
        "W.__emptyAtReload = V.q === ''; throw new Error('synthetic navigation failure');") });
    });
    // A page loaded again (after a sign-out) starts signed out, as a real reload does.
    const copy = hookupCopy({ signedIn, drop: opts.drop, edit: withPrices(scale) }), later = hookupCopy({ signedIn: false, edit: withPrices(scale) });
    let served = 0;
    await context.route('**/scope-part-private-hookup.js*', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: (served++ ? later : copy).body }));
    await O.routeOfficial(context);
    await context.route('**/' + MACRO_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: MACRO_TEXT }));
    page.on('request', (r) => seen.push(r.url()));
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html');
    return { context, page, seen, errors };
  })(width, opts);
}
async function mobileHeaderWalk(browser, server) {
  const missing = await privOpen(browser, server, 390, { signedIn: true, drop: 'stat_radar' });
  try {
    const strip = missing.page.locator('[data-priv-strip]');
    await strip.getByText(/읽지 못함 1/).waitFor();
    ok(!(await strip.innerText()).includes('조회 실패 0건'), 'missing section is counted before opening status');
  } finally { await missing.context.close(); }
  for (const [width, height] of [[360, 900], [390, 900], [390, 782], [412, 900], [768, 900], [1440, 900]]) {
    const { page, context } = await privOpen(browser, server, width, { signedIn: true, day: '2026-11-11', height });
    try {
      await page.locator('[data-rank-table]').waitFor();
      const strip = page.locator('[data-priv-strip]');
      await strip.getByText(/조회 실패 0건/).waitFor();
      const notice = await page.locator('[data-band=private]').innerText();
      ok(['공식 평가 가격 기준일 2026-11-11', '2026-11-11 기준본', 'KIS 공식 판 준비 중', '최신 가격 기준일과 다름'].every(t => notice.includes(t)), width + ' visible price notice');
      ok((await strip.innerText()).includes('합성 자료 · 실제 값 아님'), width + ' source visible');
      const logout = strip.locator('[data-k=priv-logout]');
      ok(await logout.isVisible() && (await logout.boundingBox()).height >= (await page.evaluate(() => matchMedia('(min-width:1024px) and (pointer:fine)').matches ? 36 : 44)), width + ' logout target');
      const y = (await page.locator('[data-priv-strip] + *').first().boundingBox()).y;
      if (width === 390) ok(y > 0 && y <= 285, 'compact header on default synthetic viewport: ' + y);
      if (width === 390 && height === 782) {
        await page.evaluate(() => document.fonts.ready.then(() => null));
        const view = await page.locator('.sc-fabbar').evaluate(bar => {
          const top = document.querySelector('#scope-main').getBoundingClientRect().top;
          const tools = bar.getBoundingClientRect();
          return { width: innerWidth, height: innerHeight, top, toolsTop: tools.top, toolsBottom: tools.bottom,
            fixed: getComputedStyle(bar).position === 'fixed', usable: tools.top - top,
            overflow: document.documentElement.scrollWidth - innerWidth };
        });
        console.log('Synthetic signed-in viewport (CSS px)', view);
        same([view.width, view.height, view.overflow], [390, 782, 0], 'signed-in viewport and horizontal overflow');
        ok(view.fixed && view.toolsTop < view.height && Math.abs(view.toolsBottom - view.height) <= 1, 'fixed bottom tools');
        // Allow font wrapping as in the header check above and a little variation around the 62px toolbar.
        ok(view.top > 0 && view.top <= 285 && view.usable >= 430, 'visible main area above tools: ' + view.usable);
      }
      await strip.locator('[data-k=priv-board]').click();
      await page.locator('[data-priv-section]').first().waitFor();
      await strip.locator('[data-k=priv-board]').click();
      for (const size of ['default', '21px']) {
        if (size === '21px') await page.locator('.sc-band,.sc-priv-strip-text,.sc-priv-strip button').evaluateAll(nodes => nodes.forEach(e => { e.style.fontSize = '21px'; }));
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ' header fits ' + size);
      }
      await logout.click();
      await page.locator('[data-k=gate-login]').waitFor();
      same(await page.locator('[data-priv-strip], [data-ram-price]').count(), 0, width + ' signed out');
    } finally { await context.close(); }
  }
}

async function privOnlyWalk(browser, server) {
  phase = 'private-only';
  const KEY = 'NASDAQ:ABNB', DAY = require(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope/scope-public-live.js')).fromOfficial(O.PUB, {}).population.evaluation_day;
  const open = (width, opts) => privOpen(browser, server, width, opts);
  const data = (seen) => seen.filter((u) => DATA.has(new URL(u).pathname.split('/').pop())).length;
  const bandText = (page) => page.$eval('[data-band]', (e) => e.textContent);
  for (const width of [390, 1440]) {
    const L = (m) => `${width} private-only: ${m}`;
    // 1. Not signed in: the sign-in card only, nothing read.
    const a = await open(width);
    await a.page.locator('[data-gate]').waitFor();
    same(await a.page.evaluate(() => [document.querySelector('[data-gate] b').textContent, document.querySelectorAll('[data-band], [role=tablist], [data-rank-table], .sc-zone, [data-ram-price]').length,
      [...document.querySelectorAll('[data-gate] button')].map((b) => b.dataset.k), document.querySelectorAll('h1').length, window.__loads]),
      ['로그인 필요', 0, ['gate-login', 'gate-example'], 1, 1], L('the first screen is the sign-in card: no band, tabs, table or zone switch; one h1; the reader asked once'));
    same(data(a.seen), 0, L('nothing read before the sign-in'));
    // 2. 예시 화면 보기: the bundled example only, with the way back; still nothing read.
    await a.page.click('[data-k=gate-example]');
    await a.page.locator('[data-band=example] [data-k=gate-back]').waitFor();
    await a.page.click('[data-k=all-menu]');
    same(await a.page.locator('#scope-links button:visible').count(),8,L('seven tabs and market'));
    await a.page.keyboard.press('Escape');
    same(await a.page.evaluate(()=>document.activeElement.dataset.k),'all-menu',L('menu returns focus'));
    await a.page.click('[data-k=all-menu]');
    await a.page.click('[data-k=jump-qgv]');
    await a.page.locator('.sc-tab-on[data-k=tab-qgv]').waitFor();
    await a.page.click('[data-k=tab-leaderboard]');
    await a.page.locator('[data-rank-table]').waitFor();
    same([await a.page.$$eval('.sc-zone', (l) => l.length), await a.page.$$eval('[data-rank-table]', (l) => l.length), data(a.seen), await a.page.evaluate(() => window.__loads)], [0, 1, 0, 1], L('예시: the example table, no zone switch, nothing read'));
    ok((await bandText(a.page)).includes('실제 기업과 숫자가 아님'), L('예시: the band says it is not real'));
    await invariants(a.page, L('example'));
    // An example company left open, then the sign-in: the live edition must still come up (Codex r4992891107).
    // 전체 시장 before any company, with the side filter on wide screens (Codex #810): no line points to a 비공개 구역.
    if (width >= 1024) await a.page.locator('[data-filter=side] [data-unusable=technical]').waitFor();
    same(await a.page.evaluate(() => document.body.innerText.split('\n').filter((x) => /비공개 구역/.test(x))), [], L('예시: 전체 시장 and its filter point to no 비공개 구역'));
    await a.page.fill('[data-k=search]', 'a'); await a.page.waitForSelector('[data-hit]');
    await a.page.click('[data-hit]');
    await a.page.waitForFunction(() => /\/c\//.test(location.hash));
    ok(/example/.test(await a.page.evaluate(() => decodeURIComponent(location.hash))), L('예시: an example company is open (its id in the address)'));
    // P2 has no 비공개 구역 to point to: the example screens say 로그인 뒤 비공개 자료 instead (live check 12/21).
    const exZone = [];
    for (const t of ['leaderboard', 'qgv', 'technical']) {
      await a.page.click(`[data-k=tab-${t}]`); await a.page.waitForFunction((k) => (document.querySelector('.sc-tab-on') || {}).dataset?.k === 'tab-' + k, t);
      exZone.push(...(await a.page.evaluate(() => document.body.innerText.split('\n').filter((x) => /비공개 구역/.test(x)))));
    }
    same(exZone, [], L('예시: no line points to a 비공개 구역 on the company home, QGV or technical tab'));
    await a.page.click('[data-k=tab-leaderboard]');
    await a.page.click('[data-k=gate-back]');
    await a.page.locator('[data-gate]').waitFor();
    same(await a.page.$$eval('[data-rank-table], [data-band]', (l) => l.length), 0, L('back to the sign-in card'));
    // 3. Sign in: the edition is read once; no zone switch; the official table with its filter.
    await a.page.click('[data-k=gate-login]');
    await a.page.locator('[data-band=private]').waitFor();
    await a.page.locator('[data-rank-table]').waitFor();
    const t0 = await bandText(a.page);
    ok(t0.startsWith('비공개 공식 판') && t0.includes('기준일 ' + DAY) && t0.includes('2026-11-11 기준본 · KIS 공식 판 준비 중 · 공식 평가 가격 기준일 ' + DAY + ' · 최신 가격 기준일과 다름'), L('band before the first private edition (D-1220-4: baseline, KIS edition pending, the official price day apart from the latest) — ' + t0));
    same([await a.page.$$eval('.sc-zone', (l) => l.length), await a.page.$$eval('[data-prt]', (l) => l.length), await a.page.evaluate(() => window.__loads), data(a.seen) >= 1],
      [0, 0, 2, true], L('signed in: no zone switch, the edition table (not the operating-pack one), the reader asked once more'));
    await invariants(a.page, L('signed in'));
    // 4. A company: its three files once per session, the fixed words, 다시 읽기 on a press only.
    await a.page.evaluate((charts) => { window.__coAns = { relations: 'PRIVATE_NOT_READY', disclosures: 'PRIVATE_COMPANY_NOT_FOUND' }; window.__coDocs = { charts }; },
      { key: 'ABNB', edition_day: DAY, charts: FIN_FIX.payloadV2One(O.PUB.rows[KEY].cik) });
    await a.page.fill('[data-k=search]', 'ABNB'); await a.page.locator(`[data-hit="${KEY}"]`).click();
    await a.page.waitForFunction(() => { const e = document.querySelector('[data-co-routes]'); return !!e && !e.textContent.includes('읽는 중'); });
    const words = () => a.page.$$eval('[data-co-route]', (l) => l.map((x) => x.dataset.coRoute + ' ' + x.textContent));
    same(await words(), ['charts 읽음', 'relations 준비 중', 'disclosures 이 기업은 자료 범위 밖'], L('company files: 읽음 · 준비 중 · 범위 밖'));
    same(await a.page.evaluate(() => window.__co), ['charts ABNB', 'relations ABNB', 'disclosures ABNB'], L('each file asked once with the company key'));
    // 핵심 차트 ①②④ from the company's own charts document (schema 2, one issuer), never the public file.
    await a.page.locator('[data-fin-values]').waitFor();
    same([await a.page.$eval('[data-fin-values]', (e) => e.textContent), await a.page.$$eval('[data-fin-restated]', (l) => l.length), a.seen.filter((u) => u.includes(FIN_FIX.FILE)).length],
      ['FY2023 $800 · FY2024 $905 (정정됨) · FY2025 $1,000', 1, 0], L('① reads the charts document: the restated year marked, the public financial file never asked'));
    const quarter = a.page.locator('[data-core-chart=comp] select');
    same(await quarter.locator('option').count(), 7, L('quarter comparison uses only reported quarterly rows'));
    ok((await a.page.innerText('[data-core-chart=comp]')).includes('전년 동기 대비 3.7%'), L('same quarter last year, not annual CAGR'));
    await quarter.selectOption('0');
    ok((await a.page.innerText('[data-core-chart=comp] .sc-guide-pair')).includes('100.0'), L('first positive quarter = 100'));
    await a.page.click('[data-k=growth-line-company]');
    same(await a.page.locator('[data-core-chart=comp] svg').count(),0,L('exclude the only valid line, no synthetic peers'));
    await a.page.click('[data-k=growth-line-company]');
    same(await a.page.locator('[data-core-chart=comp] svg').count(),1,L('restore company line'));
    same((await a.page.evaluate(() => window.__co)).length,3,L('quarter comparison makes no extra requests'));
    ok((await a.page.$eval('[data-card=company] [data-v-source]', (e) => e.textContent)).startsWith('V 출처: 비공개 공식 판 · 2026-11-11 기준본 · KIS 공식 판 준비 중 · 가격 기준일 ' + DAY + ' · 공식 평가 가격 기준일 ' + DAY + ' · 최신 가격 기준일과 다름'), L('the company V line names the source and the baseline price day (D-1220-4)'));
    await a.page.click('[data-k=tab-qgv]'); await a.page.click('[data-k=tab-leaderboard]'); await a.page.locator('[data-co-routes]').waitFor();
    same((await a.page.evaluate(() => window.__co)).length, 3, L('opened again: nothing asked again'));
    await a.page.evaluate(() => { window.__coAns = { relations: 'PRIVATE_ASSET_INVALID', disclosures: 'PRIVATE_COMPANY_NOT_FOUND' }; });
    await a.page.click('[data-k=co-reload]');
    await a.page.waitForFunction(() => !document.querySelector('[data-co-routes]').textContent.includes('읽는 중'));
    same([await words(), (await a.page.evaluate(() => window.__co)).slice(3), await a.page.$$eval('[data-k=co-reload]', (l) => l.length)],
      [['charts 읽음', 'relations 읽지 못함', 'disclosures 이 기업은 자료 범위 밖'], ['relations ABNB'], 1], L('다시 읽기: only the failed file that may change, asked once'));
    await invariants(a.page, L('company'));
    // No word of the two-zone screen is left: there is no public zone to point at (company home, 퀀트, 매크로, 기술).
    const zoneWords = () => a.page.$eval('#scope-app', (e) => (e.textContent.match(/(비공개|공개) 구역|공개 분류/g) || []));
    same(await zoneWords(), [], L('company home: no zone words'));
    for (const t of ['qgv', 'macro', 'technical', 'leaderboard']) { await a.page.click(`[data-k=tab-${t}]`); await a.page.waitForTimeout(300); same(await zoneWords(), [], L(t + ': no zone words')); }
    // 5. Sign-out from the strip: the page empties and starts at the sign-in card.
    await a.page.fill('[data-k=search]', 'ABNB');
    await a.page.locator('[data-hit="NASDAQ:ABNB"]').waitFor();
    await a.page.click('[data-k=priv-logout]');
    await a.page.locator('[data-gate]').waitFor();
    same(await a.page.evaluate(() => [document.querySelectorAll('[data-ram-price], [data-rank-table], [data-band], [data-co-routes]').length, window.__co.length, window.__loads]), [0, 0, 1], L('연결 끊기: a new page at the sign-in card, nothing of the session'));
    same(a.errors, [], L('no console error'));
    same(a.seen.filter((u) => !u.startsWith(server.origin)), [], L('no request leaves the origin'));
    await a.page.click('[data-k=gate-login]');
    await a.page.locator('[data-band=private]').waitFor();
    same(await a.page.inputValue('[data-k=search]'), '', L('fresh sign-in starts with a blank search'));
    await a.context.close();
    // 6. A session that ends elsewhere: the watch empties the page without a press.
    const b = await open(width, { signedIn: true });
    await b.page.locator('[data-band=private]').waitFor();
    await b.page.evaluate(() => window.__endSession());
    await b.page.locator('[data-gate]').waitFor({ timeout: 5000 });
    same(await b.page.$$eval('[data-ram-price], [data-rank-table], [data-band]', (l) => l.length), 0, L('a session ended elsewhere: back to the sign-in card'));
    await b.context.close();
    // Both ways of leaving a signed-in page must clear a pending query without relying on navigation.
    for (const cause of ['logout', 'expiry']) {
      const f = await open(width, { signedIn: true, failReload: true });
      await f.page.locator('[data-band=private]').waitFor();
      await f.page.fill('[data-k=search]', 'ABNB');
      await f.page.locator('[data-hit="NASDAQ:ABNB"]').waitFor();
      if (cause === 'expiry') await f.page.evaluate(() => window.__endSession());
      else await f.page.click('[data-k=priv-logout]');
      await f.page.locator('[data-ended]').waitFor({ timeout: 5000 });
      same(await f.page.evaluate(() => [window.__emptyAtReload,
        document.querySelectorAll('[data-k=search], [data-hit], [data-band], [data-ram-price]').length,
        document.getElementById('scope-app').textContent.includes('ABNB')]), [true, 0, false], L(cause + ': empty before failed reload'));
      same(f.errors, [], L(cause + ': handled reload failure'));
      await f.context.close();
    }
    // 7. V's price source over three editions (Codex): before the switch, the first private edition, a later one.
    const D1 = '2026-12-18', D2 = '2026-12-21', bands = [];
    for (const [src, day] of [[{ price_source: 'BASELINE_20261111', price_source_since: null }, null], [{ price_source: 'KIS_CLOSE', price_source_since: D1 }, D1], [{ price_source: 'KIS_CLOSE', price_source_since: D1 }, D2]]) {
      // Keep both editions current regardless of the day CI runs. Staleness has its own boundary check below.
      const c = await open(width, { signedIn: true, src, day, now: D2 + 'T12:00:00Z' });
      await c.page.locator('[data-band=private]').waitFor();
      bands.push(await bandText(c.page));
      await c.context.close();
    }
    ok(bands[0].includes('2026-11-11 기준본 · KIS 공식 판 준비 중') && bands[0].includes('최신 가격 기준일과 다름') && !bands[0].includes('KIS 정규장'), L('before: the baseline'));
    ok(bands[1].includes('기준일 ' + D1) && bands[1].includes('V 가격 KIS 정규장 종가 (' + D1 + '부터)'), L('first private edition: KIS close from its day — ' + bands[1]));
    ok(!/기준본|최신 가격 기준일과 다름|공식 평가는/.test(bands[1] + bands[2]), L('KIS editions: no baseline wording (D-1220-4 applies to the baseline only)'));
    same(bands[2].replace('기준일 ' + D2, '기준일 ' + D1), bands[1], L('a later edition: only the basis day moves, the switch day stays'));
    // Thursday noon UTC: three completed weekdays since Friday, two since Monday.
    for (const day of [D1, D2]) {
      const c = await open(width, { signedIn: true, src: { price_source: 'KIS_CLOSE', price_source_since: D1 }, day, now: '2026-12-24T12:00:00Z' });
      await c.page.locator('[data-band=private]').waitFor();
      const expected = day === D1 ? bands[1].replace('부터)', '부터) · 가격 갱신 지연 (기준일 ' + D1 + ')') : bands[2];
      same(await bandText(c.page), expected, L('price delay depends on the edition day, not the switch day: ' + day));
      await c.context.close();
    }
    // Weekdays, not exchange sessions. KST midnight is still the previous UTC afternoon.
    if (width === 390) for (const [day, now, late] of [
      [D1, '2026-12-24T00:00:00+09:00', false],
      [D1, '2026-12-23T23:59:59.999Z', false],
      [D1, '2026-12-24T00:00:00Z', true],
      [D1, '2026-12-24T09:00:00+09:00', true],
      ['2026-12-23', '2026-12-28T12:00:00Z', false], // Thu + Fri (Christmas), weekend excluded
      ['2026-12-23', '2026-12-29T00:00:00Z', true],
      ['2026-12-30', '2027-01-04T12:00:00Z', false], // Thu + Fri (New Year's Day)
      ['2026-12-30', '2027-01-05T00:00:00Z', true],
    ]) {
      const c = await open(width, { signedIn: true, src: { price_source: 'KIS_CLOSE', price_source_since: D1 }, day, now });
      await c.page.locator('[data-band=private]').waitFor();
      const band = await bandText(c.page);
      ok(band.includes('기준일 ' + day) && band.includes('KIS 정규장 종가') && band.includes('가격 갱신 지연') === late,
        L('completed UTC weekdays from ' + day + ' at ' + now));
      await c.context.close();
    }
    // 8. Values under [data-ram-price] only: two price series for the same company give the same elements and attributes.
    const shapes = [];
    for (const scale of [1, 1.37]) {
      const c = await open(width, { signedIn: true, scale });
      await c.page.locator('[data-band=private]').waitFor();
      await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
      await c.page.fill('[data-k=search]', 'ABNB'); await c.page.locator(`[data-hit="${KEY}"]`).click();
      await c.page.waitForFunction(() => { const e = document.querySelector('[data-priv-price] [data-ram-price]'); return !!e && e.textContent.startsWith('일봉 ') && !document.querySelector('[data-co-routes]').textContent.includes('읽는 중'); });
      // Every other read of the company home settles first (the same shape twice, half a second apart).
      const look = () => c.page.evaluate(() => ({ shape: [...document.querySelectorAll('#scope-app *')].map((x) => x.tagName + ' ' + [...x.attributes].map((y) => y.name + '=' + y.value).sort().join(' ')),
        text: document.querySelector('[data-priv-price] [data-ram-price]').textContent }));
      let x = await look();
      for (let i = 0; i < 20; i++) { await c.page.waitForTimeout(500); const y = await look(); if (JSON.stringify(y) === JSON.stringify(x)) break; x = y; }
      shapes.push(x);
      await c.context.close();
    }
    // 10. The Census notice (#800): on the rows of indicators whose series it names, verbatim, and on no other row.
    {
      const c = await open(width, { signedIn: true });
      await c.page.locator('[data-band=private]').waitFor();
      const ATTR = [{ id: 'CENSUS_DATA_API', agency: 'CENSUS', text: 'This product uses the Census Bureau Data API but is not endorsed or certified by the Census Bureau.', series: ['CENSUS:M3:NXA:NO:SA', 'CENSUS:RESCONST:APERMITS:TOTAL:SA'] }];
      // The fixture has no event on the two Census indicators, so a second, synthetic notice names an indicator that has rows.
      const hot = MACRO_FIX.indicators.find((i) => MACRO_API.TABS.some(([cy]) => MACRO_API.events({ cycle: cy }, MACRO_FIX).slice(0, 10).some((e) => e.indicator === i.id)));
      ATTR.push({ id: 'SYNTHETIC', agency: 'TEST', text: 'Synthetic notice for the filter check.', series: [hot.series[0]] });
      await c.page.evaluate((a) => { window.__attr = a; }, ATTR);
      await c.page.click('[data-k=tab-macro]'); await c.page.locator('[data-macro-summary]').waitFor();
      const byId = new Map(MACRO_FIX.indicators.map((i) => [i.id, i])); let named = 0;
      for (const [cy] of MACRO_API.TABS) {
        await c.page.click(`[data-k=macro-${cy}]`);
        await c.page.waitForFunction((x) => document.querySelector('[data-macro-summary]').dataset.macroSummary === x, cy);
        for (const r of await c.page.$$eval('[data-macro-list] > li', (l) => l.map((x) => [x.dataset.macroEvent, [...x.querySelectorAll('[data-macro-attr] [lang=en]')].map((y) => y.textContent)]))) {
          const want = ATTR.filter((t) => byId.get(r[0]).series.some((x) => t.series.includes(x))).map((t) => t.text);
          if (want.length) named++;
          same(r[1], want, L('notice on ' + r[0] + ' (' + cy + ')'));
        }
      }
      await invariants(c.page, L('macro notice'));
      same(c.errors, [], L('macro notice: no console error'));
      ok(named > 0, L('a notice is shown where its series is'));
      await c.context.close();
    }
    // 9. A read that is refused or throws: a fixed failure word with 다시 읽기, never 읽는 중 left on; one press, one more ask.
    for (const loadMode of ['reject', 'throw']) {
      const c = await open(width, { signedIn: true, loadMode });
      await c.page.locator('[data-gate-why]').waitFor();
      const before = await c.page.evaluate(() => [document.querySelector('[data-gate] b').textContent, document.querySelector('[data-gate-why]').textContent, document.querySelectorAll('[data-k=gate-reload]').length, window.__loads]);
      same(before.slice(0, 3), ['읽지 못함', '읽지 못했습니다 (PRIVATE_READ_FAILED)', 1], L(loadMode + ': the failure word and 다시 읽기'));
      await c.page.waitForTimeout(1500);
      same(await c.page.evaluate(() => window.__loads), before[3], L(loadMode + ': nothing asked again on its own'));
      await c.page.evaluate(() => { window.__loadMode = null; });
      await c.page.click('[data-k=gate-reload]');
      await c.page.locator('[data-band=private]').waitFor();
      same(await c.page.evaluate(() => window.__loads), before[3] + 1, L(loadMode + ': one press, one more ask, then the edition'));
      same(c.errors, [], L(loadMode + ': no console error'));
      await c.context.close();
    }
    ok(shapes[0].text !== shapes[1].text, L('the two series differ in the sentence'));
    same(shapes[1].shape, shapes[0].shape, L('and in nothing else: the same elements and attributes'));
  }
}
/* 2026-12-18 review (owner's GPT Work comparison, reproduced in this browser): with the private pack holding only prices (the
   live state of the day: 8 of 9 sections not published), signed in, at 360 · 390 · 412 · 768 · 1440 px —
   no page wider than the screen; the current tab inside the tab row; a not-published reason said once per card (phase,
   radar), not on every line; private cards name their own source, not 「예시 자료」; the band and the filter do not call the
   signed-in state 「비공개 구역 전용」 or 「아직 연결 전」; an index chart with nothing to draw writes its note, not a blank box. */
async function uxWalk(browser, server) {
  phase = 'ux review';
  const KEY = 'NASDAQ:ABNB';
  for (const width of [360, 390, 412, 768, 1440]) {
    const L = (m) => `${width} ux: ${m}`;
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    const copy = hookupCopy({ edit: (pack) => { const one = Object.values(pack.sections.company_prices)[0]; pack.sections = { company_prices: { ABNB: { ...one, symbol: 'ABNB' } } }; } });
    await context.route('**/scope-part-private-hookup.js*', (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: copy.body }));
    await O.routeOfficial(context);
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k=zone-private]'); await page.waitForFunction(() => { const e = document.querySelector('[data-priv-strip]'); return !!e && !e.textContent.includes('읽는 중'); });
    const fit = () => page.evaluate(() => { const row = document.querySelector('.sc-tabs-row'), on = row.querySelector('.sc-tab-on'), a = row.getBoundingClientRect(), b = on.getBoundingClientRect();
      return { wide: document.documentElement.scrollWidth - innerWidth, tab: b.left >= a.left - 1 && b.right <= a.right + 1 }; });
    for (const t of ['leaderboard', 'qgv', 'technical', 'macro', 'news', 'portfolio', 'prompts']) {
      await page.click(`[data-k=tab-${t}]`); await page.waitForTimeout(250);
      same(await fit(), { wide: 0, tab: true }, L(t + ': the page is not wider than the screen and the current tab is in view'));
    }
    // 매크로: the phase card says its reason once.
    await page.click('[data-k=tab-macro]'); await page.locator('[data-card=phase]').waitFor();
    same(await page.$eval('[data-card=phase]', (c) => [(c.textContent.match(/시장 위치를 읽지 못했습니다/g) || []).length, c.querySelector('[data-priv-chip]').textContent]), [1, '비공개 · 시장 위치'], L('phase: the reason once, its own source chip'));
    // 리더보드: the index chart writes its note when it has nothing to draw.
    await page.click('[data-k=tab-leaderboard]'); await page.locator('[data-gidx-chart]').waitFor(); await page.waitForTimeout(200);
    ok(await page.$eval('[data-gidx-chart]', (cv) => { const H = cv.height, d = cv.getContext('2d').getImageData(0, Math.round(H * 0.4), cv.width, Math.round(H * 0.2)).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 100) n++; return n > 50; }), L('index: a note in the empty chart'));
    if (width >= 1024) same(await page.$eval('[data-unusable=technical]', (e) => e.textContent.includes('비공개 구역 전용')), false, L('filter: signed in, not 「비공개 구역 전용」'));
    // 기업 홈 and 기술적 분석: the radar reason once; the technical card is private prices, not 「예시 자료」.
    await page.fill('[data-k=search]', 'ABNB'); await page.locator(`[data-hit="${KEY}"]`).click(); await page.locator('[data-card=radar]').waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-card=radar] .reason').textContent.includes('읽는 중'));
    same(await page.$eval('[data-card=radar]', (c) => [(c.textContent.match(/레이더를 읽지 못했습니다/g) || []).length, c.querySelector('[data-priv-chip]').textContent]), [1, '비공개 · 스탯'], L('radar: the reason once, its own source chip'));
    await page.click('[data-k=tab-technical]'); await page.locator('[data-card=tech]').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-card=tech] .sc-tech-head').textContent.startsWith('일봉 '));
    same(await page.evaluate(() => [document.querySelector('[data-card=tech] [data-priv-chip]').textContent, document.querySelector('[data-card=tech]').textContent.includes('예시 자료'), document.querySelector('[data-band]').textContent.includes('아직 연결 전')]),
      ['비공개 · KIS 일봉', false, false], L('technical: its own source, not 예시 자료, and the band does not call the tab unconnected'));
    await invariants(page, L('technical'));
    same(errors, [], L('no page error'));
    await context.close();
  }
}
async function classWalk(browser, server) {
  phase = 'classified-stand-in';
  const LV = require(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope/scope-public-live.js'));
  const RV = require(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope_parts/relationship-view.js'));
  const secs = qcDoc().scopes.filter((x) => x.kind === 'sector').map((x) => ({ id: x.id, name: x.name }));
  const ranked = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:') && Number.isInteger(O.PUB.rows[k].rank)).sort((x, y) => O.PUB.rows[x].rank - O.PUB.rows[y].rank);
  const rel = relDoc(ranked), d0 = LV.fromOfficial(O.PUB, {}), ci = d0.columns.indexOf('company_id');
  const map = new Map(d0.rows.map((r, n) => [r[ci], secs[n % secs.length].id]));
  const want = RV.sectorPairs(await RV.load({ readPublicRelationships: () => rel }), map);
  ok(want && want.pairs.length > 0, 'classified stand-in: the fixture gives at least one sector pair');
  for (const width of [390, 1440]) {
    const L = (m) => `${width} classified stand-in: ${m}`;
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024 }), p = await context.newPage(), errors = [];
    await p.addInitScript(trap);
    await p.addInitScript(({ secs, qc, rel, src }) => {
      new Function(src)();
      const S = window.IS2Scope = window.IS2Scope || {}; let live; window.__qcReads = 0; window.__relReads = 0;
      Object.defineProperty(S, 'live', { configurable: true, enumerable: true, get() { return live; }, set(api) {
        // The stand-in goes through the screen's own join (joinClassification) with a synthetic screen-public-classification/1 file.
        const load = async (g) => { const r = await api.load(g); if (!r || !r.ok) return r; const d = r.data, ci = d.columns.indexOf('company_id');
          const names = { classification_version: 'synthetic', sectors: secs.map((x) => ({ id: x.id, name: x.name })), industries: secs.map((x) => ({ id: x.id + '_i', name: x.name + ' 전체', parent: x.id })) };
          const doc = { schema: 'screen-public-classification/1', data_kind: 'SYNTHETIC', population_id: d.population.id, evaluation_day: d.source.price_basis_date, publication_id: d.source.publication_id, population_version: d.population.version,
            classification_version: 'synthetic', country_dictionary_version: 'edgar-countries/2', companies: { columns: ['company_id', 'sector_id', 'industry_id', 'classification_status', 'incorporation_code', 'headquarters_code', 'reporting_form', 'country_tags_available'],
              rows: d.rows.map((row, n) => { const x = secs[n % secs.length]; return [row[ci], x.id, x.id + '_i', 'assigned', null, null, null, true]; }) } };
          const j = api.joinClassification(d, doc, names, { synthetic: true });
          if (!j.ok) throw new Error('stand-in join refused: ' + j.reason);
          return { ...r, data: j.data }; };
        live = Object.freeze(Object.assign({}, api, { load,
          async loadQuarterlyCycles(g) { window.__qcReads++; const d = g.Part.parse(qc); return d ? { ok: true, doc: d } : { ok: false, reason: 'CYCLE_INVALID' }; },
          async loadRelations(g) { window.__relReads++; const d = await g.Part.load({ readPublicRelationships: () => rel }); return d ? { ok: true, doc: d } : { ok: false, reason: 'RELATION_INVALID' }; } })); } });
    }, { secs, qc: qcDoc(), rel, src: PART_SRC('quarterly-cycle.js') });
    await O.routeOfficial(context);
    p.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    p.on('pageerror', (x) => errors.push(String(x)));
    await p.goto(server.base + 'app-scope.html'); await p.locator('[data-band=live]').waitFor();
    // 관계 요약 on 전체 시장's 뉴스·공시 tab.
    await p.click('[data-k="tab-news"]'); await p.locator('[data-card=relsum] [data-rs-total]').waitFor();
    const total = want.pairs.reduce((t, x) => t + x.count, 0), name = (id) => secs.find((x) => x.id === id).name;
    same(await p.$eval('[data-rs-total]', (x) => x.textContent), '공급 관계 ' + (total + want.unclassified) + '건 · 섹터로 묶인 ' + total + '건' + (want.unclassified ? ' · 섹터 미확인 ' + want.unclassified + '건' : ''), L('관계 요약: the totals of sectorPairs'));
    same(await p.$$eval('[data-rs-pair]', (l) => l.map((x) => x.dataset.rsPair)), [...want.pairs].sort((a, b) => b.count - a.count || (a.fromSector < b.fromSector ? -1 : a.fromSector > b.fromSector ? 1 : a.toSector < b.toSector ? -1 : 1)).slice(0, 8).map((x) => x.fromSector + '>' + x.toSector), L('관계 요약: one row per sector pair, most first'));
    ok((await p.$eval('[data-rs-pair]', (x) => x.textContent)).startsWith(name(want.pairs.slice().sort((a, b) => b.count - a.count)[0].fromSector)), L('관계 요약: sector names from the classification'));
    ok(!/추론|미검증|검토 중/.test(await p.$eval('[data-card=relsum]', (x) => x.textContent)), L('관계 요약: facts only, no inferred or unverified count'));
    // The 전체 시장 cycle rows now open their sector; the sector's 매크로 tab shows its own cycle.
    await p.click('[data-k="tab-macro"]'); await p.locator('[data-card=qc]').waitFor();
    same(await p.$$eval('[data-k=qc-go]', (l) => l.length), 1, L('the open cycle row offers 이동 to its published sector'));
    await p.click('[data-k=qc-go]'); await p.locator('[data-card=qc-sector]').waitFor();
    same([await p.$eval('[data-card=qc-sector] h2', (x) => x.textContent), await p.$eval('[data-card=qc-sector] [data-qc-now]', (x) => x.textContent), await p.$$eval('[data-card=qc-sector] [data-qc-q]', (l) => l.length), await p.$$eval('[data-card=qc-sector] [data-k=qc-go]', (l) => l.length), await p.$$eval('[data-card=qc]', (l) => l.length)],
      ['합성 정보기술 실적 사이클', '둔화 3분기째', 20, 0, 0], L('a sector page: its own cycle, 20 quarters, no 이동 to itself, no market-wide card'));
    same(await p.evaluate(() => [window.__qcReads, window.__relReads, window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [1, 1, 0, 0, 0], L('one read each; no storage, CSP violation or overflow'));
    same(errors, [], L('no console error'));
    await context.close();
  }
}
/* 연쇄 효과 (연구 D 계약 #789; 오너 12/15 「멈추지 말고」): a synthetic file in the proposed shape through a stub read path and a stub
   part (the real part and read path are still to come). Co-movement words only (no 유리/불리), strongest first, the rows with no
   coefficient last with their reason, a centred SVG bar, one read per visit, nothing on a company's 매크로 tab, nothing on failure. */
function chDoc() {
  const row = (indicator, sector, coefficient, direction, magnitude, pairs, reason = null) => ({ schema: 'sector-macro-sensitivity/0.1-draft', indicator, sector, as_of: '2025-01-01T00:00:00Z', window_quarters: 20, pairs, first: pairs ? '2020-Q1' : null, last: pairs ? '2024-Q4' : null, coefficient, direction, magnitude, reason });
  return { schema: 'sector-macro-sensitivity-bundle/0.1-draft', as_of_quarter: '2024-Q4', window_quarters: 20,
    indicators: [{ id: 'RATE', name: '합성 금리', unit: '%', change: '전 분기 대비 차이' }, { id: 'OIL', name: '합성 유가', unit: '달러', change: '전 분기 대비 변화율' }],
    sectors: [{ id: 'S10', name: '합성 정보기술' }, { id: 'S20', name: '합성 금융' }, { id: 'S30', name: '합성 에너지' }, { id: 'S40', name: '합성 유틸리티' }],
    rows: [row('RATE', 'S10', -0.42, 'NEGATIVE', 'MEDIUM', 18), row('RATE', 'S20', 0.71, 'POSITIVE', 'HIGH', 20), row('RATE', 'S30', null, null, null, 9, 'INSUFFICIENT_PAIRS'), row('RATE', 'S40', 0, 'ZERO', 'LOW', 16),
      row('OIL', 'S30', 0.12, 'POSITIVE', 'LOW', 20), row('OIL', 'S10', null, null, null, 20, 'CONSTANT_SERIES')] };
}
async function chWalk(browser, server) {
  phase = 'chain-effect';
  const open = async (width, stub) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    await page.addInitScript(({ body, fail, classify }) => {
      window.IS2ScopeParts = window.IS2ScopeParts || {}; window.IS2ScopeParts.sectorSensitivity = Object.freeze({ parse: (d) => (d && Array.isArray(d.rows) ? d : null) });
      const S = window.IS2Scope = window.IS2Scope || {}; let live; window.__chReads = 0;
      Object.defineProperty(S, 'live', { configurable: true, enumerable: true, get() { return live; }, set(api) {
        // classify: a stand-in for the public classification (not published yet) — the same live file with every company put
        // in one of the synthetic sectors, each with one sub-industry, so the sector pages open.
        const load = classify ? async (g) => { const r = await api.load(g); if (!r || !r.ok) return r; const d = r.data, si = d.columns.indexOf('sector_id'), ii = d.columns.indexOf('industry_id'), ci = d.columns.indexOf('classification_status');
          const secs = body.sectors.map((x) => ({ id: x.id, name: x.name, industries: [{ id: x.id + '_i', name: x.name + ' 전체' }] }));
          return { ...r, data: { ...d, sectors: secs, rows: d.rows.map((row, n) => { const c = row.slice(), x = secs[n % secs.length]; c[si] = x.id; c[ii] = x.id + '_i'; c[ci] = 'assigned'; return c; }) } }; } : api.load;
        live = Object.freeze(Object.assign({}, api, { load, async loadSectorSensitivity(g) { window.__chReads++; if (fail) return { ok: false, reason: 'SENSITIVITY_UNAVAILABLE' }; const d = g.Part.parse(body); return d ? { ok: true, doc: d } : { ok: false, reason: 'SENSITIVITY_INVALID' }; } })); } });
    }, { classify: false, ...stub });
    await O.routeOfficial(context);
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k="tab-macro"]'); await page.locator('[data-card=judge]').waitFor();
    return { context, page, errors };
  };
  for (const width of [390, 1440]) {
    const L = (m) => `${width} chain effect: ${m}`, w = await open(width, { body: chDoc(), fail: false }), p = w.page;
    await p.locator('[data-card=chain]').waitFor();
    same([await p.$eval('[data-ch-chip]', (x) => x.textContent), await p.evaluate(() => window.__chReads), await p.$$eval('[data-card=chain] [data-k^="ch-"].sc-chip', (l) => l.map((b) => [b.textContent, b.getAttribute('aria-pressed')]))],
      ['2024-Q4 기준 · 최근 20분기', 1, [['합성 금리', 'true'], ['합성 유가', 'false']]], L('quarter and window, one read, the first variable picked'));
    same(await p.$eval('[data-ch-def]', (x) => x.textContent), '합성 금리 · % · 전 분기 대비 차이', L('the variable, its unit and what change means'));
    // Landmarks (axe page-has-heading-one · region on the live site, 12/15): one page heading, the data band in a labelled region.
    same(await p.evaluate(() => [document.querySelectorAll('h1').length, document.querySelector('h1').textContent, !!document.querySelector('.sc-band').closest('[role=region][aria-label]')]),
      [1, '투자 시스템 · 전체 시장', true], L('one h1 and the band inside a labelled region'));
    same(await p.$$eval('[data-ch-list=RATE] [data-ch-sector]', (l) => l.map((li) => [li.dataset.chSector, li.querySelector('[data-ch-say]').textContent, li.querySelector('[data-ch-pairs]').textContent])),
      [['S20', '같은 방향 · 강함 (+0.71)', '같은 분기 20쌍 (2020-Q1 ~ 2024-Q4)'], ['S10', '반대 방향 · 보통 (−0.42)', '같은 분기 18쌍 (2020-Q1 ~ 2024-Q4)'], ['S40', '선형 동행 방향 없음', '같은 분기 16쌍 (2020-Q1 ~ 2024-Q4)'], ['S30', '같은 분기 쌍이 12개보다 적어 계산하지 않음', '같은 분기 9쌍 (2020-Q1 ~ 2024-Q4)']],
      L('strongest first, zero said in words, a row with no coefficient last with its reason'));
    same(await p.$$eval('[data-ch-list=RATE] [data-ch-sector]', (l) => l.map((li) => { const f = li.querySelector('.sc-ch-fill'); return f ? [f.getAttribute('x'), f.dataset.chW] : null; })),
      [['50.00', '35.50'], ['29.00', '21.00'], ['50.00', '0.00'], null], L('the bar: right of the middle = same way, left = opposite, length = size, no bar without a coefficient'));
    ok(!/유리|불리|원인이 /.test(await p.$eval('[data-card=chain]', (c) => c.textContent)), L('no 유리 · 불리'));
    ok((await p.$eval('[data-card=chain]', (c) => c.textContent)).includes('원인이나 앞으로의 실적 · 가격을 뜻하지 않습니다'), L('says it is not a cause or a forecast'));
    await p.click('[data-card=chain] [data-k="ch-OIL"]');
    same(await p.$$eval('[data-ch-list=OIL] [data-ch-sector]', (l) => l.map((li) => [li.dataset.chSector, li.querySelector('[data-ch-say]').textContent])),
      [['S30', '같은 방향 · 약함 (+0.12)'], ['S10', '한쪽 값이 변하지 않아 계산하지 않음'], ['S20', '자료 없음'], ['S40', '자료 없음']], L('another variable: a missing row is said, never hidden'));
    same(await p.$$eval('[data-k^="ch-go-"]', (l) => l.length), 0, L('no 이동 for a sector the published classification does not have'));
    await p.click('[data-k="tab-leaderboard"]'); await p.click('[data-k="tab-macro"]'); await p.locator('[data-card=chain]').waitFor();
    same(await p.evaluate(() => window.__chReads), 1, L('read once per visit'));
    if (width === 390) {
      await p.click('[data-k="tab-leaderboard"]'); await p.locator('[data-rank-table] [data-k^=row-]').first().click(); await p.locator('[data-card=company]').waitFor();
      await p.click('[data-k="tab-macro"]'); await p.waitForTimeout(300);
      same(await p.$$eval('[data-card=chain],[data-card=chain-sector]', (l) => l.length), 0, L('a company\'s 매크로 tab has no 연쇄 효과'));
    }
    same(await p.evaluate(() => [window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [0, 0, 0], L('no storage, no CSP violation (SVG attributes), no overflow'));
    same(w.errors, [], L('no console error'));
    await w.context.close();
  }
  // With a classification (stand-in): a sector row opens that sector, whose page lists every variable against it.
  for (const width of [390, 1440]) {
    const L = (m) => `${width} chain effect, classified: ${m}`, w = await open(width, { body: chDoc(), fail: false, classify: true }), p = w.page;
    await p.locator('[data-card=chain]').waitFor();
    same(await p.$$eval('[data-k^="ch-go-"]', (l) => l.map((b) => b.dataset.k)), ['ch-go-S20', 'ch-go-S10', 'ch-go-S40', 'ch-go-S30'], L('every published sector row opens its sector'));
    await p.click('[data-k="ch-go-S20"]'); await p.locator('[data-card="chain-sector"]').waitFor();
    same([await p.$eval('[data-card="chain-sector"] h2', (x) => x.textContent), await p.$$eval('[data-ch-sector-list=S20] [data-ch-ind]', (l) => l.map((li) => [li.dataset.chInd, li.querySelector('[data-ch-say]').textContent]))],
      ['합성 금융과 함께 움직인 변수', [['RATE', '같은 방향 · 강함 (+0.71)'], ['OIL', '자료 없음']]], L('the sector page: every variable, strongest first, a missing one said'));
    same(await p.$$eval('[data-card=chain]', (l) => l.length), 0, L('the market-wide card stays on 전체 시장'));
    same(await p.evaluate(() => [window.__chReads, window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [1, 0, 0, 0], L('still one read; no storage, CSP violation or overflow'));
    same(w.errors, [], L('no console error'));
    await w.context.close();
  }
  const f = await open(390, { body: chDoc(), fail: true });
  await f.page.waitForTimeout(500);
  same([await f.page.$$eval('[data-card=chain]', (l) => l.length), await f.page.evaluate(() => window.__chReads)], [0, 1], '390 chain effect: a failed read shows no card (and is not retried)');
  same(f.errors, [], '390 chain effect: failure without console error');
  await f.context.close();
}
async function qcWalk(browser, server) {
  phase = 'sector-cycles';
  const doc = qcDoc();
  const open = async (width, stub) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    if (stub) await page.addInitScript(({ body, fail, src }) => {
      new Function(src)();
      const S = window.IS2Scope = window.IS2Scope || {}; let live; window.__qcReads = 0;
      Object.defineProperty(S, 'live', { configurable: true, enumerable: true, get() { return live; }, set(api) {
        live = Object.freeze(Object.assign({}, api, { async loadQuarterlyCycles(g) { window.__qcReads++; if (fail) return { ok: false, reason: 'CYCLE_UNAVAILABLE' }; const d = g.Part.parse(body); return d ? { ok: true, doc: d } : { ok: false, reason: 'CYCLE_INVALID' }; } })); } });
    }, { ...stub, src: PART_SRC('quarterly-cycle.js') });
    await O.routeOfficial(context);
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k="tab-macro"]'); await page.locator('[data-card=judge]').waitFor();
    return { context, page, errors };
  };
  for (const width of [390, 1440]) {
    const L = (m) => `${width} sector cycles: ${m}`, w = await open(width, { body: doc, fail: false }), p = w.page;
    await p.locator('[data-card=qc]').waitFor();
    same([(await p.$$eval('[data-card]', (l) => l.map((x) => x.dataset.card)))[0], await p.$eval('[data-qc-chip]', (x) => x.textContent), await p.evaluate(() => window.__qcReads)],
      ['qc', '2024-Q4 기준', 1], L('first card of the 매크로 tab (시안 order), its quarter, one read'));
    same(await p.$$eval('[data-qc-sector]', (l) => l.map((b) => [b.dataset.qcSector, b.querySelector('[data-qc-now]').textContent, b.querySelector('[data-qc-cycle]').textContent, !!b.querySelector('svg.sc-qc-bar'), b.querySelector('[data-qc-mark]')?.dataset.qcMark || null])),
      [['S10', '둔화 3분기째', '한 바퀴 16분기', true, '75.00'], ['S20', '침체 최소 20분기', '한 바퀴 미산출', false, null], ['S30', '이번 분기 미산출', '한 바퀴 5분기', true, null]],
      L('sectors only (no industry row); words always; a bar only with all four medians; the mark at the run inside the current cell (capped at its end)'));
    same(await p.$$eval('[data-qc-sector=S10] svg rect', (l) => l.map((r) => r.dataset.qcW)), ['18.75', '37.50', '18.75', '25.00'], L('cell widths are the medians (3 · 6 · 3 · 4 of 16)'));
    same([await p.$eval('[data-qc-detail] h3', (x) => x.textContent), await p.$$eval('[data-qc-detail] .sc-qc-flow li', (l) => l.length), await p.$eval('[data-qc-typical]', (x) => x.textContent), await p.$eval('[data-qc-medians]', (x) => x.textContent)],
      ['합성 정보기술 · 둔화 3분기째', 20, '약 16분기(4년)', '회복 3 · 확장 6 · 둔화 3 · 침체 4 (분기, 중앙값 · 끝난 구간 1 · 1 · 1 · 1개)'], L('the first sector is open: 20 quarters of flow, one cycle, medians'));
    await p.click('[data-qc-sector=S20]');
    same([await p.$eval('[data-qc-sector=S20]', (b) => b.getAttribute('aria-pressed')), await p.$eval('[data-qc-detail] h3', (x) => x.textContent), await p.$eval('[data-qc-typical]', (x) => x.textContent), await p.$eval('[data-qc-medians]', (x) => x.textContent)],
      ['true', '합성 금융 · 침체 최소 20분기', '미산출', '회복 – · 확장 – · 둔화 – · 침체 – (분기, 중앙값 · 끝난 구간 0 · 0 · 0 · 0개)'], L('a row picks its sector; missing medians are dashes'));
    same(await p.evaluate(() => document.activeElement.dataset.qcSector), 'S20', L('focus stays on the picked row'));
    same(await p.$$eval('[data-k=qc-go]', (l) => l.length), 0, L('no 이동 for a sector the published classification does not have'));
    if (width === 390) {
      // A company's 매크로 tab (시안): neither the sector glance nor 내 판단, which belong to 전체 시장.
      await p.click('[data-k="tab-leaderboard"]'); await p.locator('[data-rank-table] [data-k^=row-]').first().click(); await p.locator('[data-card=company]').waitFor();
      await p.click('[data-k="tab-macro"]'); await p.waitForTimeout(300);
      same(await p.$$eval('[data-card=qc],[data-card=judge]', (l) => l.length), 0, L('a company\'s 매크로 tab has no 섹터 사이클 한눈에 and no 내 판단'));
      await p.goBack().catch(() => {}); await p.goBack().catch(() => {}); await p.goBack().catch(() => {});
    }
    same(await p.evaluate(() => [window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [0, 0, 0], L('no storage, no CSP violation (sizes are SVG attributes), no overflow'));
    same(w.errors, [], L('no console error'));
    await w.context.close();
  }
  // A quarter the file leaves out is drawn as 미산출 in its calendar place, the same as an explicit null (Codex #784).
  {
    const flow = async (edit) => {
      const d = JSON.parse(JSON.stringify(doc)); edit(d.scopes[0].rows);
      const w = await open(390, { body: d, fail: false }); await w.page.locator('[data-qc-detail]').waitFor();
      const out = [await w.page.$eval('[data-qc-detail] p.sub', (x) => x.textContent), await w.page.$$eval('[data-qc-detail] .sc-qc-flow li', (l) => l.map((x) => x.dataset.qcQ + ' ' + x.className.replace('sc-qc-cell sc-qc-', ''))), w.errors];
      await w.context.close(); return out;
    };
    const gap = await flow((rows) => rows.splice(rows.findIndex((r) => r.quarter === '2024-Q2'), 1));
    const nul = await flow((rows) => { rows.find((r) => r.quarter === '2024-Q2').phase = null; });
    same(gap[1].length, 20, 'sector cycles: 20 calendar quarters even with a quarter left out');
    same([gap[0], gap[1].slice(-4)], ['합성 정보기술의 최근 20분기 실제 흐름 (2020-Q1 ~ 2024-Q4)', ['2024-Q1 expansion', '2024-Q2 none', '2024-Q3 slowdown', '2024-Q4 slowdown']], 'sector cycles: the left-out quarter keeps its place as 미산출');
    same(gap, nul, 'sector cycles: a left-out quarter draws the same flow as an explicit null');
  }
  for (const [stub, why] of [[null, 'no read path'], [{ body: doc, fail: true }, 'a failed read']]) {
    const w = await open(390, stub);
    await w.page.waitForTimeout(300);
    same([await w.page.$$eval('[data-card=qc]', (l) => l.length), w.errors], [0, []], `sector cycles: ${why} shows no card`);
    await w.context.close();
  }
}
/* 경기와 주식시장의 위치 · 경기 쪽 (시안 v47; Codex part economyHistoryCard #782): Main's read path is stubbed; the stub's parse
   adds forty_years with the #782 statistics copied for the test until the part is merged into this branch. */
function ecDoc() {
  const seq = []; const cycle = [['회복', 6], ['확장', 30], ['둔화', 12], ['침체', 8]];
  while (seq.length < 480) for (const [p, n] of cycle) for (let i = 0; i < n && seq.length < 480; i++) seq.push([p, i, n]);
  const sign = { 회복: [-1, 1], 확장: [1, 1], 둔화: [1, -1], 침체: [-1, -1] };
  const months = seq.map(([p, i, n], k) => {
    const d = new Date(Date.UTC(1987, k, 1)), [ls, ds] = sign[p], f = (i + 1) / (n + 1);
    return { month: d.toISOString().slice(0, 7), level: ls * (0.2 + 0.6 * Math.sin(Math.PI * f)), direction: ds * (0.3 + 0.4 * f), provisional: p, stage: ['초입', '중반', '후반'][Math.min(2, Math.floor(i / n * 3))], confirmed: p, reason: null, receipt_sha256: 'a'.repeat(64) };
  });
  return { schema: 'economy-history-card/1-draft', rule_version: 'synthetic', as_of_month: months.at(-1).month, months };
}
/* 전후 비교 · 점수 분해 (owner 12/13 「둘다해」) on the synthetic central publication: the official settings move no rank, a preset
   and a role turned off move what scope-aggregate says (official qgv-v2 axisScore), and the company QGV tab splits the official
   total into axis and role contributions that add up (V out where the published gate is on). */
async function qgvCmpWalk(browser, server) {
  phase = 'qgv-compare';
  const A = require(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope/scope-aggregate.js'));
  const QV = require(path.join(ROOT, 'implementation/src/investment_system/product/web_assets/qgv-v2.js'));
  const LV = require(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope/scope-public-live.js'));
  const d = LV.fromOfficial(O.PUB, {}), rows = d.rows.map((r) => Object.fromEntries(d.columns.map((c, i) => [c, r[i]])));
  const base = { ...QV.PRESETS.balanced.weights }, opt = (inner = null) => ({ base, inner, axisScore: QV.axisScore });
  const sym = (k) => k.slice(k.indexOf(':') + 1), rk = (x) => (x === null ? '순위 없음' : x + '위');
  const expect = (w, inner) => { const c = A.compare(rows, w, 'rank_market', opt(inner)); return [c.changed + '개 / ' + c.members + '개', c.movers.slice(0, 3).map((x) => x.id)]; };
  for (const width of [390, 1440]) {
    const L = (x) => `${width} qgv-compare ${x}`;
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    await O.routeOfficial(context);
    await context.route('**/' + NAMES_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: NAMES_BODY }));
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k=tab-qgv]'); await page.locator('[data-card=qgv-compare]').waitFor();
    ok((await page.$eval('[data-card=qgv-compare]', (c) => c.textContent)).includes('공식 기본값을 보고 있습니다'), L('official: nothing to compare'));
    await page.click('[data-k=src-mine]'); await page.locator('[data-card=qgv-compare] [data-compare]').waitFor();
    same(await page.$eval('[data-changed]', (c) => c.textContent), '0개 / ' + rows.length + '개', L('official settings move no rank (the file skips the TARGET ranks)'));
    same(await page.$$eval('[data-card=qgv-compare] [data-movers="0"]', (l) => l.length), 1, L('no mover'));
    ok((await page.$eval('[data-card=qgv-compare] h2, [data-card=qgv-compare] h3', (c) => c.textContent)).includes('공식 아님'), L('labelled 공식 아님'));
    await page.click('[data-k=preset-quality]');
    const [ch1, mv1] = expect(QV.PRESETS.quality.weights, null);
    same(await page.$eval('[data-changed]', (c) => c.textContent), ch1, L('quality preset: ranks that move'));
    same(await page.$$eval('[data-card=qgv-compare] [data-mover]', (l) => l.map((x) => x.dataset.mover)), mv1, L('quality preset: the three biggest movers'));
    const first = A.compare(rows, QV.PRESETS.quality.weights, 'rank_market', opt()).movers[0];
    same(await page.$eval('[data-card=qgv-compare] [data-mover] .num', (c) => c.textContent), rk(first.from) + ' → ' + rk(first.to), L('mover ranks inside the scope'));
    await page.click('[data-roles=Q] summary'); await page.click('[data-k=rw-q_moat_proxy-on]');
    const [ch2, mv2] = expect(QV.PRESETS.quality.weights, { Q: { ...QV.WEIGHTS.Q, q_moat_proxy: 0 } });
    same(await page.$eval('[data-changed]', (c) => c.textContent), ch2, L('role off: ranks that move'));
    same(await page.$$eval('[data-card=qgv-compare] [data-mover]', (l) => l.map((x) => x.dataset.mover)), mv2, L('role off: movers'));
    await invariants(page, L('settings'));
    await page.click('[data-k=my-apply]');
    ok((await page.$eval('[data-my-applied]', (e) => e.textContent)).includes('역할 비중 바꾼 축 1개'), L('applied with the role change'));
    // 점수 분해 of a ranked company and of one whose V is out by the gate.
    const pick = (f) => rows.find((r) => r.total !== null && f(r));
    for (const r of [pick((x) => !x.value_trap_gate && x.v !== null), pick((x) => x.value_trap_gate)]) {
      await page.fill('[data-k=search]', sym(r.company_id)); await page.locator(`[data-hit="${r.company_id}"]`).click();
      // Opened from the QGV 설정 tab, the company opens on its own QGV tab.
      await page.locator(`[data-card=qgv-decomp] [data-dec-company="${r.company_id}"]`).waitFor();
      const x = A.decompose(r, QV.WEIGHTS), f1 = (n) => n.toFixed(1);
      same(await page.$$eval('[data-card=qgv-decomp] [data-dec]', (l) => l.map((e) => [e.dataset.dec, e.dataset.decState])), x.axes.map((a) => [a.axis, a.state]), L('decomp: axis states'));
      ok((await page.$eval('[data-dec-total]', (e) => e.textContent)).startsWith('공식 종합 ' + f1(Number(r.total)) + '점 = '), L('decomp: the official total'));
      ok(Math.abs(x.sum - Number(r.total)) < 1e-6, L('decomp: contributions add up'));
      same(await page.$$eval('[data-card=qgv-decomp] .sc-dec-bar rect:not(.sc-dec-track)', (l) => l.length), x.axes.filter((a) => a.state === 'in').length, L('decomp: one bar segment per axis in the total'));
      ok((await page.$eval('[data-card=qgv] [data-calc]', (e) => e.textContent)).includes('내 설정 미리보기'), L('company line: preview with 내 설정 applied'));
      await invariants(page, L('decomp ' + (r.value_trap_gate ? 'gate' : 'plain')));
    }
    same(errors, [], L('no console errors'));
    await context.close();
  }
}
async function ecWalk(browser, server) {
  phase = 'economy-position';
  const doc = ecDoc();
  const open = async (width, stub) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024 }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    if (stub) await page.addInitScript(({ body, fail, src }) => {
      new Function(src)();
      const S = window.IS2Scope = window.IS2Scope || {}; let live; window.__ecReads = 0;
      Object.defineProperty(S, 'live', { configurable: true, enumerable: true, get() { return live; }, set(api) {
        live = Object.freeze(Object.assign({}, api, { async loadEconomyHistory(g) { window.__ecReads++; if (fail) return { ok: false, reason: 'ECONOMY_UNAVAILABLE' }; const d = g.Part.parse(body); return d ? { ok: true, doc: d } : { ok: false, reason: 'ECONOMY_INVALID' }; } })); } });
    }, { ...stub, src: PART_SRC('economy-history-card.js') });
    await O.routeOfficial(context);
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k="tab-macro"]'); await page.locator('[data-card=judge]').waitFor();
    return { context, page, errors };
  };
  const now = (p) => p.$eval('[data-ec-now]', (x) => x.textContent);
  const line = (p) => p.$eval('[data-ec-line]', (x) => x.textContent);
  for (const width of [390, 1440]) {
    const L = (m) => `${width} economy position: ${m}`, w = await open(width, { body: doc, fail: false }), p = w.page;
    await p.locator('[data-card=econ]').waitFor();
    same([(await p.$$eval('[data-card]', (l) => l.map((x) => x.dataset.card))).slice(0, 1), await p.$eval('[data-ec-chip]', (x) => x.textContent), await p.evaluate(() => window.__ecReads)],
      [['econ'], '2026-12 월말 기준', 1], L('first card of the 매크로 tab (시안 order), its month, one read'));
    same([await now(p), await line(p)], ['경기 ● 확장◇ 잠정 확장 후반 · 2026-12', '지금 확장 26개월째 · 보통 30개월(중앙값), 평균 30개월 · 지난 40년 9번 · 한 바퀴 약 4.7년(평균 4.7년)'], L('지금: confirmed phase, provisional stage beside it, run and 40-year line'));
    same(await p.$$eval('[data-ec-cell]', (l) => l.map((b) => b.textContent)), ['회복중앙 6평균 6', '확장중앙 30평균 30', '둔화중앙 12평균 12', '침체중앙 8평균 8'], L('four phase cells with median and mean'));
    const wd = await p.$$eval('[data-ec-cell]', (l) => l.map((b) => b.getBoundingClientRect().width));
    ok(wd[1] > wd[2] * 1.8 && wd[2] > wd[3] && wd[3] >= wd[0] - 1 && wd[0] > 30, L('cell widths follow the medians (30 > 12 > 8 ≥ 6, short cells floored), set without a style attribute'));
    same([await p.$$eval('[data-ec-chart] .sc-ec-line', (l) => l.length), await p.$$eval('[data-ec-chart] [data-ec-band]', (l) => l.length > 3), await p.$eval('[data-ec-pick]', (x) => x.dataset.ecPick)], [1, true, '2026-12'], L('one line, phase bands, the picked month marked'));
    await p.click('[data-k=ec-back-12]');
    same([await now(p), (await line(p)).startsWith('그때 확장 14개월째 · ')], ['경기 ● 확장◇ 잠정 확장 중반 · 2025-12', true], L('12개월 전: that exact month, said as 그때'));
    await p.click('[data-k=ec-ph-2]');
    same([await p.$eval('[data-ec-box]', (x) => x.dataset.ecBox), await p.$eval('[data-ec-box] .sc-ec-say', (x) => x.textContent), await p.$eval('[data-k=ec-ph-2]', (b) => b.getAttribute('aria-pressed'))],
      ['둔화', '지표가 아직 높지만 나빠지기 시작한 구간', 'true'], L('a phase cell opens its explanation'));
    same(await p.evaluate(() => document.activeElement.dataset.k), 'ec-ph-2', L('focus stays on the picked cell'));
    await p.click('[data-k=ec-v-direction]');
    same(await p.$eval('[data-ec-chart]', (s) => s.dataset.ecChart), 'direction', L('파동 draws the direction'));
    same(await p.$eval('[data-ec-stock]', (x) => x.textContent), '주식시장 위치는 가격이 필요해 로그인한 비공개 구역에서만 봅니다', L('the stock-market side is not drawn in the public zone'));
    same(await p.evaluate(() => [window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [0, 0, 0], L('no storage, no CSP violation, no overflow'));
    same(w.errors, [], L('no console error'));
    await w.context.close();
  }
  // A missing month keeps its place: no band there, the chip on it says so, 40-year statistics are withheld.
  {
    const d = JSON.parse(JSON.stringify(doc)), k = d.months.length - 7;
    Object.assign(d.months[k], { level: null, direction: null, provisional: null, stage: null, confirmed: null, reason: 'NO_PUBLIC_VINTAGE', receipt_sha256: null });
    const w = await open(390, { body: d, fail: false }), p = w.page;
    await p.locator('[data-card=econ]').waitFor();
    same([(await line(p)).includes('수록 480개월 · 유효 479개월이라 40년 통계를 내지 않음'), await p.$$eval('[data-ec-cell]', (l) => l.length), (await line(p)).startsWith('지금 확장 최소 6개월')], [true, 0, true], 'economy position: a missing month withholds 40-year statistics and makes the run a lower bound');
    await p.click('[data-k=ec-back-6]');
    same([await now(p), await p.$$eval('[data-ec-chart] .sc-ec-line', (l) => l.length)], ['경기 – 판정 없음 · 그 달 공개판 없음 · ' + d.months[k].month, 2], 'economy position: 6개월 전 lands on the missing month and says so; the line breaks there');
    same(w.errors, [], 'economy position: no console error with a missing month');
    await w.context.close();
  }
  // Short files the contract allows (1 and 2 months) still draw the card with distinct labels (Codex #785).
  for (const n of [1, 2, 3]) {
    const d = { ...doc, months: doc.months.slice(-n) };
    const w = await open(390, { body: d, fail: false }), p = w.page;
    await p.locator('[data-card=econ]').waitFor({ timeout: 5000 }).catch(() => {});
    same([await p.$$eval('[data-card=econ]', (l) => l.length), await p.$$eval('[data-ec-tick]', (l) => l.map((x) => x.dataset.ecTick)), await p.$$eval('[data-k^=ec-back-]', (l) => l.map((b) => b.dataset.k)), w.errors],
      [1, d.months.map((m) => m.month).filter((m, i, a) => a.length < 5 || true).slice(0, Math.min(n, 5)), n >= 4 ? ['ec-back-0', 'ec-back-3'] : ['ec-back-0'], []], `economy position: a ${n}-month file draws one card, ${Math.min(n, 5)} distinct month labels, no error`);
    await w.context.close();
  }
  for (const [stub, why] of [[null, 'no read path'], [{ body: doc, fail: true }, 'a failed read']]) {
    const w = await open(390, stub);
    await w.page.waitForTimeout(300);
    same([await w.page.$$eval('[data-card=econ]', (l) => l.length), w.errors], [0, []], `economy position: ${why} shows no card`);
    await w.context.close();
  }
}
// 핵심 차트 ①②④ without data: an absent file, a company outside it, and a company whose guidance is not collected.
async function finWalk(browser, server) {
  phase = 'financial charts';
  const ranked = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:') && Number.isInteger(O.PUB.rows[k].rank)).sort((a, b) => O.PUB.rows[a].rank - O.PUB.rows[b].rank);
  const [a, b, c] = ranked;
  const open = async (body, status) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage(), errors = [];
    await page.addInitScript(trap);
    await O.routeOfficial(context);
    await context.route('**/' + FIN_FIX.FILE + '*', (r) => r.fulfill({ status, contentType: 'application/json', body }));
    page.on('console', (m) => { if (m.type() === 'error' && !notFound(m.text())) errors.push(m.text()); });
    page.on('pageerror', (x) => errors.push(String(x)));
    const home = async (k) => { await page.goto(server.base + 'app-scope.html'); await page.locator('[data-band=live]').waitFor(); await page.locator(`[data-k="row-${k}"]`).click(); await page.locator('[data-card=company]').waitFor(); };
    return { context, page, errors, home };
  };
  const waits = (page) => page.$$eval('[data-core-chart]', (l) => l.filter((x) => x.dataset.coreChart !== 'price').map((x) => [x.dataset.coreChart, (x.querySelector('.sc-cc-wait') || {}).textContent || null, x.querySelectorAll('svg').length]));
  const none = await open('', 404);
  await none.home(a); await none.page.waitForFunction(() => /게시 전/.test((document.querySelector('[data-fin-why]') || {}).textContent || ''));
  same([await waits(none.page), await none.page.$$eval('[data-fin-why]', (l) => l.map((x) => x.textContent))], [['fund', 'comp', 'guide'].map((k) => [k, '\u2014', 0]), ['① · ② · ④ 준비 중 · 재무 자료 게시 전']],
    'financial charts: an absent file says 게시 전 once for the three, each frame a dash, nothing drawn');
  same(none.errors, [], 'financial charts: an absent file raises no error beyond the 404 line');
  await none.context.close();
  const w = await open(JSON.stringify(FIN_FIX.payload([O.PUB.rows[a].cik, O.PUB.rows[b].cik])), 200);
  await w.home(b); await w.page.locator('[data-fin-values]').waitFor();
  same(await waits(w.page), [['fund', null, 1], ['comp', '준비 중 · 값 없음 (GROWTH_COMPARISON_PENDING)', 0], ['guide', '준비 중 · 값 없음 (AI_EXTRACTION_PENDING)', 0]],
    'financial charts: ① drawn, ② and ④ say which section is not collected yet, with its code');
  await w.home(c); await w.page.waitForFunction(() => !!document.querySelector('[data-fin-why]'));
  ok(/범위 밖|CIK/.test(await w.page.$eval('[data-fin-why]', (e) => e.textContent)), 'financial charts: a company outside the file says so, once');
  await invariants(w.page, 'financial charts');
  same(w.errors, [], 'financial charts: no console or page error');
  await w.context.close();
  // Schema 2 (#802): the part decodes it; a restated value shows the latest figure with 「정정됨」, money as reported.
  const v2 = await open(JSON.stringify(FIN_FIX.payloadV2(O.PUB.rows[a].cik)), 200);
  await v2.home(a); await v2.page.locator('[data-fin-values]').waitFor();
  same(await v2.page.$eval('[data-fin-values]', (e) => e.textContent), 'FY2023 $800 · FY2024 $905 (정정됨) · FY2025 $1,000', 'financial charts v2: revenue as reported, the restated year marked');
  same(await v2.page.$$eval('[data-fin-restated]', (l) => l.length), 1, 'financial charts v2: the 「정정됨」 note is said once');
  await v2.page.click('[data-k=fin-period-FQ]');
  same(await v2.page.locator('[data-core-chart=fund] polyline').first().evaluate(e=>e.getAttribute('points').split(' ').length),7,'all seven reported quarters remain on the axis');
  await v2.page.click('[data-k=fin-t-diluted_eps]');
  same(await v2.page.locator('[data-core-chart=fund] polyline').count(),2,'unreported quarterly EPS breaks the line');
  await v2.page.click('[data-k=fin-period-FY]');
  await v2.page.locator('[data-k="fin-t-roic"]').click(); await v2.page.waitForFunction(() => (document.querySelector('[data-fin-values]') || {}).dataset?.finValues === 'roic');
  same([await v2.page.$eval('[data-fin-values]', (e) => e.textContent), await v2.page.$$eval('[data-fin-restated]', (l) => l.length)],
    ['FY2023 값 없음 (INVESTED_CAPITAL_UNAVAILABLE) · FY2024 22.5% · FY2025 25.0%', 0], 'financial charts v2: a ratio reads as a percent, a null year says 값 없음, no restated note where nothing was restated');
  ok(/준비 중 · 값 없음 \(/.test(await v2.page.$eval('[data-core-chart=comp] .sc-cc-wait', (e) => e.textContent)), 'financial charts v2: a section not collected says so with its code');
  await invariants(v2.page, 'financial charts v2');
  same(v2.errors, [], 'financial charts v2: no console or page error');
  await v2.context.close();
  // A fiscal year with no row is an empty column: the line breaks there, nothing is drawn as 0.
  const guides = FIN_FIX.payload([O.PUB.rows[a].cik, O.PUB.rows[b].cik]);
  const ref = guides.issuers[0].guidance.rows[0];
  guides.issuers[0].guidance.rows = [
    { ...ref, guidance_id: 'one', fiscal_period: {start:'2026-01-01',end:'2026-03-31'} },
    { ...ref, guidance_id: 'two', fiscal_period: {start:'2026-04-01',end:'2026-06-30'}, actual: 1800, match_status:'WITHIN' },
    { ...ref, guidance_id: 'other', currency:'EUR', fiscal_period: {start:'2025-10-01',end:'2025-12-31'} },
  ];
  const guide = await open(JSON.stringify(guides), 200);
  await guide.home(a);
  const guideSelect = guide.page.locator('[data-core-chart=guide] select');
  await guideSelect.waitFor({timeout:5000});
  same(await guideSelect.locator('option').count(),2,'guidance never mixes currencies');
  ok((await guide.page.innerText('[data-core-chart=guide] .sc-rev70')).includes('범위 내'),'upper endpoint is inside guidance');
  await guideSelect.selectOption('0');
  ok((await guide.page.innerText('[data-core-chart=guide] .sc-rev70')).includes('상한 대비 +2.78%'),'guidance compared to actual boundary, not midpoint');
  await invariants(guide.page,'quarterly guidance');
  same(guide.errors,[],'guidance: no console or page errors');
  await guide.context.close();
  const gap = await open(JSON.stringify(FIN_FIX.payloadGap([O.PUB.rows[a].cik, O.PUB.rows[b].cik], 2024)), 200);
  await gap.home(a); await gap.page.locator('[data-fin-values]').waitFor();
  same(await gap.page.$eval('[data-core-chart=fund]', (e) => [e.querySelectorAll('polyline').length, e.querySelectorAll('circle').length, e.querySelectorAll('.sc-fin-year').length]),
    [1, 1, 4], 'financial charts: a missing year keeps its column and breaks the line (one line, one lone dot, four year labels)');
  same(await gap.page.$eval('[data-fin-values]', (e) => e.textContent), 'FY2022 $1.0B · FY2023 $1.2B · FY2025 $1.7B', 'financial charts: the value line lists only the years that have a row');
  same(gap.errors, [], 'financial charts gap: no console or page error');
  await gap.context.close();
  // Two fiscal years ending in the same calendar year (52/53-week calendars) are two columns, both drawn (Codex #805).
  const wk = await open(JSON.stringify(FIN_FIX.payload52([O.PUB.rows[a].cik, O.PUB.rows[b].cik])), 200);
  await wk.home(a); await wk.page.locator('[data-fin-values]').waitFor();
  same(await wk.page.$eval('[data-core-chart=fund]', (e) => [e.querySelectorAll('polyline').length, e.querySelector('polyline').getAttribute('points').split(' ').length, [...e.querySelectorAll('.sc-fin-year')].map((t) => t.textContent)]),
    [1, 3, ['FY22', 'FY23', '23.12']], 'financial charts: periods ending 2022-01-02, 2023-01-01 and 2023-12-31 are three points, the second FY23 labelled by its end month');
  same(wk.errors, [], 'financial charts 52/53-week: no console or page error');
  await wk.context.close();
}

async function rosterPin(browser, server) {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true }), page = await context.newPage();
  await page.addInitScript(trap);
  await O.routeOfficial(context);
  const keys = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:'));
  let doc = OP_FIX.payload(keys, undefined, 'c'.repeat(64));
  await context.route('**/' + OP_FIX.FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(doc) }));
  await page.goto(server.base + 'app-scope.html');
  await page.waitForSelector('[data-rank-table]');
  await page.click('[data-k=tab-news]');
  await page.locator('[data-op-failed]').waitFor();
  same(await page.$eval('[data-card=filings]', (c) => [c.querySelector('[data-op-failed]').dataset.opFailed, c.querySelectorAll('[data-filing]').length]), ['OPERATING_UNAVAILABLE', 0], 'roster pin: a file of another roster hash is refused, nothing listed');
  doc = OP_FIX.payload(keys);
  await page.click('[data-k=op-retry]');
  await page.locator('[data-op-list]').waitFor();
  same(await page.$eval('[data-op-list]', (e) => e.dataset.opList), String(doc.events.length), 'roster pin: the file of the pinned roster is read');
  same([OP_FIX.ROSTER.roster_size, doc.securities.length, doc.roster_sha256 === OP_FIX.ROSTER.roster_sha256], [504, 504, true], 'roster pin: the fixture carries the pinned hash and 504 securities');
  await context.close();
}

async function walk(browser, server, width, height) {
  const pc = width >= 1024;
  // A phone is a finger device (pointer: coarse); PC is a mouse (pointer: fine).
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024 }), page = await context.newPage();
  await page.addInitScript(trap);
  const seen = { requests: [], errors: [] };
  page.on('request', (r) => seen.requests.push(r.url()));
  page.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) seen.errors.push(m.text()); });
  page.on('pageerror', (e) => seen.errors.push(String(e)));
  const L = (s) => `${width} ${s}`;

  await context.route('**/' + OFFICIAL_FILE + '*', (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: '' }));
  phase = L('market');
  await page.goto(server.base + 'app-scope.html');
  await page.locator('[data-card=big]').waitFor();
  same(await page.$eval('[data-band]', (b) => b.textContent.startsWith('예시 자료 · 실제 기업과 숫자가 아님')), true, 'band');
  same(await page.$eval('[data-live-failed]', (b) => b.dataset.liveFailed), 'OFFICIAL_NOT_PUBLISHED', 'no central publication: the band says why, example data stays');
  same(await page.$eval('[data-k=zone-public]', (b) => b.getAttribute('aria-pressed')), 'true', 'opens public');
  same(await page.$eval('[role=tab][aria-selected=true]', (b) => b.dataset.tab), 'leaderboard', 'opens on 리더보드');
  same((await crumbs(page))[0], '전체 시장', 'path starts at 전체 시장');
  same(await stat(page, 'total'), ['종합', '48.6', '48', '117 / 120'], 'group score: Codex median 48, 117 of 120');
  same((await tableRows(page)).length, 20, 'the first 20 rows');
  // Pages of 20 (decision 103): ‹ 1 2 … 6 ›, the position, 「더 보기」 lengthens this page, a new sort starts at page 1.
  same(await page.$$eval('[data-pager] button', (b) => b.map((x) => x.textContent + (x.getAttribute('aria-current') ? '*' : '') + (x.disabled ? '-' : ''))), ['‹-', '1*', '2', '3', '4', '5', '6', '›'].filter((x) => pc || x !== '5'), 'pager at page 1 (a phone row holds five numbers: 1 2 3 4 … 6)');
  same(await pagePos(page), '1–20 / 120', 'position, page 1');
  await page.click('[data-k=page-6]');
  same([await pagePos(page), (await tableRows(page)).length, (await tableRows(page))[0][0]], ['101–120 / 120', 20, '101'], 'last page');
  same([await page.locator('[data-k=more]').count(), await page.locator('[data-k=page-next]').isDisabled()], [0, true], 'last page: nothing more, no next');
  await page.click('[data-k=page-prev]');
  await page.click('[data-k=page-prev]');
  same(await page.$$eval('[data-pager] button', (b) => b.map((x) => x.textContent + (x.getAttribute('aria-current') ? '*' : ''))), pc ? ['‹', '1', '2', '3', '4*', '5', '6', '›'] : ['‹', '1', '3', '4*', '5', '6', '›'], 'pager in the middle: first, the run around this page, last');
  same(await page.$eval('[data-pager]', (n) => [n.scrollWidth <= n.clientWidth, new Set([...n.children].map((c) => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2))).size]), [true, 1], 'the pager is one row that fits');
  await page.click('[data-k=more]');
  same([await pagePos(page), (await tableRows(page)).length, (await tableRows(page))[0][0]], ['61–100 / 120', 40, '61'], '더 보기 lengthens the page');
  await page.click('[data-k=page-next]');
  same([await pagePos(page), (await tableRows(page)).length], ['81–100 / 120', 20], 'next page starts 20 on');
  await page.click('[data-k=sort-total]');
  same(await pagePos(page), '1–20 / 120', 'a new sort starts at page 1');
  await page.click('[data-k=sort-rank]');
  same([await pagePos(page), (await tableRows(page))[0][0]], ['1–20 / 120', '1'], 'back in rank order');
  await invariants(page, L('pager'));
  await showAll(page);
  const market = await tableRows(page);
  same(market.length, 120, '더 보기: all 120 example companies');
  ok(market.every((r) => r[1].startsWith('예시')), 'names start with 예시');
  same(market.slice(-3).map((r) => r.slice(0, 3)), [['NA', '예시 기업 113', 'NA'], ['NA', '예시 기업 112', 'NA'], ['NA', '예시 기업 111', 'NA']],
    'no V: NA rank and NA total (never 0), last, in the official QG reference order');
  same((await codeLines(page)).slice(-3), ['example-113 · QG 참고 1', 'example-112 · QG 참고 2', 'example-111 · QG 참고 3'], 'code small under the name, then the QG reference order');
  // #643 review 1: the reversed official rank reverses only the 117 ranked rows; the 3 NA stay last in QG order 1, 2, 3.
  await page.click('[data-k=sort-rank]');
  await showAll(page);
  const reversed = await tableRows(page);
  same(await page.$eval('[data-k=sort-rank]', (b) => b.closest('th').getAttribute('aria-sort')), 'descending', 'rank reversed: aria-sort descending');
  same(reversed.slice(0, 117).map((r) => r[0]), market.slice(0, 117).map((r) => r[0]).reverse(), 'rank reversed: the 117 ranked rows only');
  same(reversed.slice(-3).map((r) => r.slice(0, 2)), market.slice(-3).map((r) => r.slice(0, 2)), 'rank reversed: NA last, QG 참고 1, 2, 3');
  // #643 advisory: a score column sorts high to low first and aria-sort says so.
  await page.click('[data-k=sort-q]');
  const q = (await tableRows(page)).map((r) => r[3]);
  same([await page.$eval('[data-k=sort-q]', (b) => b.closest('th').getAttribute('aria-sort')), q.slice(0, 2)], ['descending', ['81', '80']], 'Q first sort: 81 → 80, aria-sort descending');
  await page.click('[data-k=sort-q]');
  await showAll(page);
  const qUp = (await tableRows(page)).map((r) => r[3]), qNum = qUp.filter((x) => x !== 'NA').map(Number);
  same([await page.$eval('[data-k=sort-q]', (b) => b.closest('th').getAttribute('aria-sort')), qNum.every((x, i) => i === 0 || qNum[i - 1] <= x), qUp.indexOf('NA') === -1 || qUp.slice(qUp.indexOf('NA')).every((x) => x === 'NA')],
    ['ascending', true, true], 'Q second sort: low to high, aria-sort ascending, any NA last');
  await page.click('[data-k=sort-rank]');
  await showAll(page);
  same(await tableRows(page), market, 'rank sort restores the official order');
  // #643 review 4: tapping or pressing NA shows its reason on the screen (not only a hover title), and does not open the row.
  const naBtn = page.locator('tr[data-row] td:first-child [data-na]').last();
  await naBtn.click();
  same([await naBtn.getAttribute('aria-expanded'), await page.$$eval('[data-na-why]', (w) => w.map((x) => x.textContent))], ['true', ['순위 없음']], 'NA tap: reason shown');
  same([(await crumbs(page)).length, await page.locator('[data-card=preview]').count()], [1, 0], 'NA tap: the row is not selected');
  await naBtn.focus(); await page.keyboard.press('Enter');
  same([await naBtn.getAttribute('aria-expanded'), await page.locator('[data-na-why]').count()], ['false', 0], 'NA by keyboard: reason closes');
  same(await page.$eval('[data-k=crit-sector]', (b) => [b.disabled, b.textContent]), [true, '섹터별 기준 · 준비 중'], '섹터별 기준 준비 중');
  await invariants(page, L('market'));

  phase = L('정보기술');
  await enterSmall(page, '정보기술', pc);
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
  same(await crumbs(page), ['전체 시장', '정보기술'], 'path 2');
  same(await page.$$eval('[data-small]', (c) => c.map((x) => x.dataset.small)), ['컴퓨팅·통신장비', '반도체·전자부품', '소프트웨어·정보서비스', '그 밖 (분류 전)'], 'sub-industry cards + 그 밖 last');
  await invariants(page, L('sector'));

  phase = L('반도체·전자부품');
  await enterSmall(page, '반도체·전자부품', pc);
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 3);
  same(await crumbs(page), ['전체 시장', '정보기술', '반도체·전자부품'], 'path 3');
  same((await heads(page))[0], '하위 산업 안 순위', 'in-scope rank');
  same((await tableRows(page)).length, 14, 'industry table');
  same((await tableRows(page)).slice(0, 2).map((r) => r.slice(0, 2)), [['1', '예시 기업 081'], ['2', '예시 기업 079']], 'in-scope ranks from the file');
  await invariants(page, L('industry'));

  phase = L('QGV filter');
  const panel = await openFilter(page, pc);
  const sideCounts = pc ? '[data-filter=side] [data-counts]' : '[data-sheet-counts]';
  {
    const lines=panel.locator('.sc-ref-line');
    same(await lines.count(),3,L('market, sector and industry references'));
    ok((await lines.nth(0).innerText()).includes('중앙 48')&&(await lines.nth(1).innerText()).includes('중앙 59'),L('independent reference medians'));
    const refs=panel.locator('[data-k=ref-sector]');
    const current=await refs.evaluate(el=>el.selectedIndex);
    await refs.selectOption({index:0});
    same([await lines.count(),await panel.locator('[data-k=ref-industry]').isDisabled()],[1,true],L('clearing sector clears industry'));
    await refs.selectOption({index:current});
    await panel.locator('[data-k=ref-industry]').selectOption({index:1});
    same(await lines.count(),3,L('restore reference without filtering'));
  }
  // Comparison group (decision 102): 시장 · 섹터 · 하위 산업; the scope's own level is the default and names no group.
  {
    const here = (await tableRows(page)).map((r) => Number(r[2])), n = (lo) => here.filter((v) => v >= lo).length;
    same(await panel.locator('[data-group-pick] button').evaluateAll((b) => b.map((x) => x.textContent + (x.getAttribute('aria-pressed') === 'true' ? '*' : ''))), ['시장', '섹터', '하위 산업*'], 'group: the scope level is picked');
    await panel.locator('[data-k=f-group-market]').click();
    await panel.locator('[data-k=f-add]').click();
    same(await panel.locator('[data-cond=median]').evaluate((e) => e.firstChild.textContent), '종합 중앙값 이상 · 시장 전체', 'chip names the group');
    same(await counts(page, sideCounts), `충족 ${n(48)} / 평가 가능 14 / 전체 14`, 'against the market median (48)');
    await panel.locator('[data-cond=median] .sc-x').click();
    await panel.locator('[data-k=f-group-sector]').click();
    same(await panel.locator('[data-group-note]').textContent(), '섹터마다 중앙값이 다릅니다 · 낼 수 있는 섹터 1 / 1', 'group note');
    await panel.locator('[data-k=f-add]').click();
    same(await counts(page, sideCounts), `충족 ${n(59)} / 평가 가능 14 / 전체 14`, 'against the sector median (59)');
    ok(n(48) >= n(59) && n(48) > 0, 'a higher line never meets more');
    await panel.locator('[data-cond=median] .sc-x').click();
    await panel.locator('[data-k=f-group-industry]').click();
    same(await panel.locator('[data-group-pick]').getAttribute('data-group-pick'), 'industry', 'back to the scope level');
  }
  // Deciles (14 valid values): 상위 30% = D8~D10 = Codex's buckets example-079, 080, 081.
  await panel.locator('[data-k=f-mode-decile]').click();
  await panel.locator('[data-k=f-top30]').click();
  await panel.locator('[data-k=f-add]').click();
  same(await counts(page, sideCounts), '충족 3 / 평가 가능 14 / 전체 14', 'decile condition');
  await panel.locator('[data-cond=decile] .sc-x').click();
  await panel.locator('[data-k=f-mode-median]').click();
  await panel.locator('[data-k=f-le]').click();
  same(await panel.locator('[data-k=f-add]').isDisabled(), false, 'condition can be added');
  await panel.locator('[data-k=f-add]').click();
  same(await counts(page, sideCounts), '충족 9 / 평가 가능 14 / 전체 14', 'met / evaluable / all');
  if (!pc) {
    await invariants(page, L('sheet open'));
    await page.click('[data-k=sheet-show]');
    await page.waitForFunction(() => !document.querySelector('[data-sheet]'));
  }
  same((await tableRows(page)).slice(0, 2).map((r) => r.slice(0, 3)), [['6', '예시 기업 089', '40'], ['7', '예시 기업 090', '40']], 'filter narrows the list, ranks stay (6, 7 …)');
  same(await counts(page), '충족 9 / 평가 가능 14 / 전체 14', 'table counts');
  await invariants(page, L('filtered'));
  // Moving scope keeps the filter; the median is the new scope's (정보기술: 59).
  await page.locator('[data-crumb="1"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
  same(await counts(page), '충족 21 / 평가 가능 38 / 전체 38', 'filter kept, judged with the sector median');
  await enterSmall(page, '반도체·전자부품', pc);
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 3);

  phase = L('QGV settings');
  await page.click('[data-k=tab-qgv]');
  await page.locator('[data-card=qgv]').waitFor();
  same(await crumbs(page), ['전체 시장', '정보기술', '반도체·전자부품'], 'same scope after the tab change');
  same(await page.$$eval('[data-k^=preset-]', (b) => b.map((x) => x.textContent)), ['균형', '우량 중심', '성장 친화', '가치(관문 켬)'], 'QgvV2.PRESETS names');
  await page.click('[data-k=preset-growth]');
  same(await page.$$eval('[data-weight]', (o) => o.map((x) => x.textContent)), ['30%', '50%', '20%'], 'preset weights');
  // 역할 5개 (시안 v47, read-only): every axis folds open to its five official roles; shares follow the axis weight on screen.
  same(await page.$$eval('[data-roles]', (l) => l.map((x) => [x.dataset.roles, x.querySelectorAll('[data-role]').length, x.open])), [['Q', 5, false], ['G', 5, false], ['V', 5, false]], 'roles: three folded lists of five');
  await page.click('[data-roles=G] summary');
  same(await page.$eval('[data-roles=G] [data-role=g_revenue_growth] [data-role-share]', (e) => e.textContent), '축 안 25% · 종합의 12.5%', 'roles: share inside the axis and of the total at G 50%');
  // 내 설정 roles (owner 12/13): −/+ by 5 and 사용/끔, the last role of an axis cannot be turned off.
  await page.click('[data-k=rw-g_revenue_growth-up]');
  same(await page.$eval('[data-roles=G] [data-role=g_revenue_growth] [data-role-share]', (e) => e.textContent), '축 안 29% · 종합의 14.3%', 'roles: + 5 (30 / 105)');
  ok((await page.$eval('[data-roles=G] summary', (e) => e.textContent)).endsWith('· 바꿈'), 'roles: changed axis marked');
  await page.click('[data-k=rw-g_revenue_growth-dn]');
  for (const f of ['g_revenue_growth', 'g_per_share_growth', 'g_growth_efficiency', 'g_consistency']) await page.click(`[data-k=rw-${f}-on]`);
  same(await page.$$eval('[data-roles=G] [data-role-off="1"]', (l) => l.length), 4, 'roles: four turned off');
  same(await page.$eval('[data-k=rw-g_recent_acceleration-on]', (b) => b.disabled), true, 'roles: the last one cannot be turned off');
  same(await page.$eval('[data-roles=G] [data-role=g_recent_acceleration] [data-role-share]', (e) => e.textContent), '축 안 100% · 종합의 50.0%', 'roles: the last one holds the axis');
  for (const f of ['g_revenue_growth', 'g_per_share_growth', 'g_growth_efficiency', 'g_consistency']) await page.click(`[data-k=rw-${f}-on]`);
  ok(!(await page.$eval('[data-roles=G] summary', (e) => e.textContent)).includes('바꿈'), 'roles: back to the official values');
  await page.locator('[data-k=w-Q]').fill('40');
  same(await page.$eval('[data-weight-sum]', (b) => b.textContent), '100%', 'sum stays 100');
  same(await page.$eval('[data-k=w-Q]', (i) => i.value), '40', 'slider moved');
  same(await page.$eval('[data-compare] caption', (c) => c.textContent), '적용 전후 비교 · 이 범위 기업 14개', 'before/after in this scope');
  same(await page.$eval('[data-changed]', (c) => c.textContent), '9개 / 14개', 'ranks that move');
  same(await page.$eval('[data-card=qgv-compare] [data-mover]', (c) => c.textContent), '예시 기업 081 1위 → 3위', 'the one that moves most');
  ok((await page.$$eval('[data-card=qgv-compare] [data-mover]', (l) => l.length)) <= 3, 'at most three movers');
  await invariants(page, L('qgv settings'));
  await page.click('[data-k=my-apply]');
  const mine = await page.$eval('[data-my-applied]', (e) => { const s = getComputedStyle(e); return [s.borderTopStyle, s.borderTopColor]; });
  same(mine, ['dashed', 'rgb(122, 76, 194)'], '내 설정 is purple dashed');
  await page.click('[data-k=tab-leaderboard]');
  await page.locator('[data-rank-table]').waitFor();
  same((await heads(page)).slice(-1), ['내 설정'], 'last column only');
  same((await tableRows(page)).slice(0, 3).map((r) => [r[0], r[1], r[2], r[6]]), [['6', '예시 기업 089', '40', '7'], ['7', '예시 기업 090', '40', '8'], ['8', '예시 기업 088', '40', '6']],
    'official rank and score unchanged, 내 설정 rank (Q 40 · G 42 · V 18) in the last column');
  await invariants(page, L('my settings applied'));

  phase = L('private');
  const before = seen.requests.length;
  await page.click('[data-k=zone-private]');
  await page.locator('[data-login]').waitFor();
  // 비공개 구역 (private hookup): the owner-private client is configured (app-config.js) but nobody signed in, so every section
  // reads 로그인 필요 (said once) and the 로그인 button is offered; nothing is requested (no Google, no Worker) without a click.
  await page.waitForFunction(() => document.querySelectorAll('[data-priv-section][data-priv-state=NOT_SIGNED_IN]').length === 9);
  const priv = await page.evaluate(() => ({ head: document.querySelector('[data-login] b').textContent, cards: [...document.querySelectorAll('[data-card]')].map((c) => c.dataset.card),
    table: document.querySelectorAll('[data-rank-table]').length, fab: document.querySelectorAll('[data-k=fab]').length, login: document.querySelectorAll('[data-k=priv-login], [data-k=priv-logout], [data-k=priv-reload]').length,
    rows: [...document.querySelectorAll('[data-priv-section]')].map((r) => [r.dataset.privSection, r.dataset.privState, r.querySelectorAll('.sc-priv-why').length === 0]), why: document.querySelector('[data-priv-common]').dataset.privCommon,
    ram: document.querySelectorAll('[data-ram-price]').length, source: document.querySelector('[data-priv-source]').dataset.privSource }));
  same(priv, { head: '로그인 필요', cards: ['private'], table: 0, fab: 0, login: 1, ram: 0, source: 'KIS', why: 'AUTH_REQUIRED',
    rows: ['operating_pack', 'market_snapshot', 'valuation_rows', 'stat_radar', 'peer_comparisons', 'quotes', 'technical_indicators', 'pattern_rows', 'holdings'].map((x) => [x, 'NOT_SIGNED_IN', true]) },
  'private zone: configured, not signed in — every section 로그인 필요, the one reason said once, only 로그인, no value');
  await invariants(page, L('private signed out'));
  same(await crumbs(page), ['전체 시장', '정보기술', '반도체·전자부품'], 'same place in 비공개');
  await page.waitForTimeout(300);
  same(seen.requests.length, before, 'no request after the switch to 비공개');
  await invariants(page, L('private'));
  await page.click('[data-k=zone-public]');
  await page.locator('[data-rank-table]').waitFor();
  same(await counts(page), '충족 9 / 평가 가능 14 / 전체 14', 'back in 공개: same place, filter kept');

  phase = L('그 밖');
  await page.locator('[data-crumb="0"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await enterSmall(page, '그 밖 (분류 전)', pc);
  await page.locator('[data-card=big].sc-other').waitFor();
  same(await page.$eval('[data-card=big] .sc-count', (e) => e.textContent), '기업 3개', '그 밖: count only');
  same(await page.$$eval('[data-card=big] [data-reasons] li', (l) => l.map((x) => x.textContent)), ['미분류 2', '분류 충돌 1'], '그 밖: reason counts of the card');
  same(await page.$$eval('[data-card=big] [data-stats]', (x) => x.length), 0, '그 밖: no group statistics');
  same(await page.$eval('[data-cond=median]', (c) => c.textContent.includes('이 범위에서 쓸 수 없음')), true, 'median condition unusable here');
  // A carried median condition cannot be judged here: undetermined for every row (never dropped silently, never met).
  same(await counts(page), '충족 0 / 평가 가능 0 / 전체 3', 'carried median condition: undetermined');
  same(await page.$$eval('[data-empty]', (x) => x.length), 1, 'empty state with the way out');
  await page.click('[data-cond=median] .sc-x');
  same((await heads(page)).slice(0, 2), ['전체 순위', '기업'], 'market 그 밖: whole-market rank only');
  same((await tableRows(page)).map((r) => r.slice(0, 2)), [['56', '예시 기업 119'], ['57', '예시 기업 120'], ['115', '예시 기업 001분류 충돌']], 'whole-market ranks of the official rows; the conflict company is here');
  const p2 = await openFilter(page, pc);
  await p2.locator('[data-k=f-mode-median]').click();
  same(await p2.locator('[data-unusable=median]').count(), 1, '그 밖: median line unusable');
  await p2.locator('[data-k=f-mode-decile]').click();
  same(await p2.locator('[data-unusable=decile]').count(), 1, '그 밖: deciles unusable');
  await p2.locator('[data-k=f-mode-range]').click();
  same([await p2.locator('[data-unusable=range]').count(), await p2.locator('[data-k=f-min]').count()], [0, 1], '그 밖: value range usable');
  if (!pc) {
    // #643 review 3: while the sheet is open Tab and Shift+Tab stay inside it; Escape closes it and returns to the opener.
    const inSheet = () => page.evaluate(() => !!document.activeElement.closest('[data-sheet]'));
    await page.focus('[data-k=sheet-close]');
    await page.keyboard.press('Shift+Tab');
    ok(await inSheet(), 'Shift+Tab from 닫기 stays in the sheet');
    for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if (!(await inSheet())) break; }
    ok(await inSheet(), 'Tab cycles inside the sheet');
    same(await page.evaluate(() => [...document.querySelectorAll('body > * > *, body > *')].some((e) => e.inert && e.contains(document.querySelector('[data-k=fab]')))), true, 'behind the sheet is inert');
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('[data-sheet]'));
    same(await page.evaluate(() => document.activeElement.dataset.k), 'fab', 'Escape closes and focus returns to 필터 열기');
  }
  await invariants(page, L('market 그 밖'));
  // Sector 그 밖: whole-market rank and in-sector rank; value range usable.
  await page.locator('[data-crumb="0"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await enterSmall(page, '정보기술', pc);
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
  await enterSmall(page, '그 밖 (분류 전)', pc);
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 3);
  same((await heads(page)).slice(0, 3), ['전체 순위', '섹터 안 순위', '기업'], 'sector 그 밖: market rank + in-sector rank');
  same((await tableRows(page)).map((r) => r.slice(0, 3)), [['55', '25', '예시 기업 118'], ['70', '29', '예시 기업 117']], 'ranks of the official rows, no new in-group rank');
  const p3 = await openFilter(page, pc);
  await p3.locator('[data-k=f-mode-range]').click();
  await p3.locator('[data-k=f-min]').fill('45');
  await p3.locator('[data-k=f-add]').click();
  same(await counts(page, pc ? '[data-filter=side] [data-counts]' : '[data-sheet-counts]'), '충족 1 / 평가 가능 2 / 전체 2', '그 밖: value range filter');
  await p3.locator('[data-cond=range] .sc-x').click();
  if (!pc) { await page.click('[data-k=sheet-close]'); await page.waitForFunction(() => !document.querySelector('[data-sheet]')); }
  await invariants(page, L('sector 그 밖'));

  phase = L('single sub-industry');
  await page.locator('[data-crumb="0"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await enterSmall(page, '에너지', pc);
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
  same(await crumbs(page), ['전체 시장', '에너지'], 'no sub-industry step in the path');
  same(await page.$eval('[data-single-tag]', (t) => t.textContent), '석유·가스', 'sub-industry as a tag beside the title');
  same(await page.$$eval('.sc-center [data-small]', (x) => x.length), 0, 'no sub-industry cards');
  same((await heads(page))[0], '섹터 안 순위', 'the table comes at once');
  same((await tableRows(page)).map((r) => r.slice(0, 2)), [['1', '예시 기업 021'], ['2', '예시 기업 019'], ['3', '예시 기업 020']], 'three companies, file ranks');
  // Deciles need 10 valid values (3 here).
  const p4 = await openFilter(page, pc);
  await p4.locator('[data-k=f-mode-decile]').click();
  same(await p4.locator('[data-unusable=decile]').textContent(), '유효 기업이 10개 미만이라 쓸 수 없습니다 (유효 3개)', 'decile reason');
  await p4.locator('[data-k=f-mode-median]').click();
  if (!pc) { await page.click('[data-k=sheet-close]'); await page.waitForFunction(() => !document.querySelector('[data-sheet]')); }
  await invariants(page, L('energy'));

  phase = L('row');
  // #643 review 2: any cell of the row selects it (here the total score next to the name), not only the name.
  await page.click('tr[data-row="example-021"] td:nth-child(3)');
  if (pc) {
    await page.locator('[data-card=preview]').waitFor();
    same(await crumbs(page), ['전체 시장', '에너지'], 'PC first click: preview only');
    same(await page.$eval('[data-card=preview] .sc-title', (t) => t.textContent), '예시 기업 021', 'preview on the right');
    const picked = await page.$eval('tr[data-row="example-021"] td', (td) => { const s = getComputedStyle(td); return [s.fontWeight, s.borderTopWidth, s.borderTopColor, s.backgroundColor]; });
    same(picked, ['700', '3px', 'rgb(22, 22, 22)', 'rgba(0, 0, 0, 0)'], 'picked row: bold ink border and bold text, no fill');
    await invariants(page, L('preview'));
    await page.click('[data-k="row-example-021"]');
  }
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 3);
  same(await crumbs(page), ['전체 시장', '에너지', '예시 기업 021'], pc ? 'PC second click opens the company' : 'phone: one tap opens the company');
  same(await page.$eval('[data-card=company] .sc-title', (t) => t.textContent), '예시 기업 021', 'company summary');
  const focus = await page.$eval('tr.sc-focus td', (td) => { const s = getComputedStyle(td); return [td.parentElement.dataset.row, s.fontWeight, s.borderTopWidth, s.backgroundColor]; });
  same(focus, ['example-021', '700', '3px', 'rgba(0, 0, 0, 0)'], 'same-industry table highlights the company');
  await invariants(page, L('company'));
  // Company home (spec v7 §2.4): summary → the other four analyses → 기업 더 알기 → peer table, in that order; an analysis card
  // opens its tab with the company kept; the AI 정리 slots say 준비 중 and nothing is requested.
  same(await page.$$eval('.sc-center [data-card]', (c) => c.map((x) => x.dataset.card)), ['company', 'core', 'analysis', 'rel', 'more', 'ask', 'table'], 'company home order (관계망 between 다섯 가지 분석 and 기업 더 알기, 시안)');
  same([await page.$eval('[data-card=rel] [data-rel-why]', (e) => e.textContent), await page.$$eval('[data-card=rel] svg', (l) => l.length)], ['예시 자료에는 관계가 없습니다', 0], 'example data: 관계망 says it has no relations, draws nothing');
  same(await page.$$eval('[data-core-chart]', (l) => l.filter((x) => x.dataset.coreChart !== 'price').map((x) => [(x.querySelector('.sc-cc-wait') || {}).textContent || null, x.querySelectorAll('svg').length])),
    [['\u2014', 0], ['\u2014', 0], ['\u2014', 0]], 'example data: ①②④ draw nothing, a dash each');
  same(await page.$$eval('[data-fin-why]', (l) => l.map((x) => x.textContent)), ['① · ② · ④ 예시 자료에는 재무 차트가 없습니다'], 'example data: no financial charts, said once (never a lasting 읽는 중)');
  same(await page.$$eval('[data-analysis]', (c) => c.map((x) => x.dataset.analysis)), ['technical', 'macro', 'news', 'portfolio'], 'four analysis cards');
  same(await page.$$eval('[data-ai-slot]', (c) => c.every((x) => x.textContent.includes('준비 중')) && c.length), 4, 'AI 정리 slots are 준비 중');
  same(await page.$$eval('[data-more]', (c) => c.map((x) => [x.dataset.more, x.open])), [['business', false], ['intangible', false], ['margin', false], ['regions', false]], '기업 더 알기 is folded');
  await page.click('[data-more=business] > summary');
  same(await page.$eval('[data-more=business]', (x) => x.open), true, '기업 더 알기 opens');
  await invariants(page, L('company more'));
  await page.click('[data-k=an-macro]');
  await page.locator('[data-card=placeholder]').waitFor();
  same([await crumbs(page), await page.$eval('.sc-tab-on', (t) => t.textContent.trim())], [['전체 시장', '에너지', '예시 기업 021'], '매크로'], 'analysis card opens its tab, company kept');
  await page.click('[data-k=tab-leaderboard]');
  await page.locator('[data-card=company]').waitFor();

  phase = L('NA');
  // 유무선 통신 (통신서비스, one sub-industry): no V and no total anywhere -> grey NA in the group scores, never 0.
  await page.locator('[data-crumb="0"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await enterSmall(page, '통신서비스', pc);
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
  same(await stat(page, 'v'), ['V', 'NA', 'NA', '0 / 3'], 'all-NA scope');
  await invariants(page, L('telecom NA'));

  phase = L('statuses and tags');
  // Outside the official classification: 전체 시장 › 기업, no peer table. Not-collected country tags: 자료 없음 (not 미상).
  await page.evaluate(() => { location.hash = '#/leaderboard/c/example-002'; });
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2 && document.querySelector('[data-card=company]'));
  same(await crumbs(page), ['전체 시장', '예시 기업 002'], 'outside: market path only');
  same([await page.$$eval('[data-no-peers]', (x) => x.length), await page.$$eval('[data-rank-table]', (x) => x.length)], [1, 0], 'outside: no peer table');
  same(await page.$eval('[data-tags]', (p) => p.textContent.includes('분류 대상 밖')), true, 'outside tag');
  await invariants(page, L('outside company'));
  // #643 review 3: the company facts give each missing scope rank the reason of that row's own state. Assigned rows with
  // no total (111-113) say 종합 없음, not 정해지지 않음; truly unclassified, sector-only, outside and conflict rows keep theirs.
  const factsWhy = async (id) => {
    await page.evaluate((c) => { location.hash = '#/leaderboard/c/' + c; }, id);
    await page.waitForFunction((c) => (document.querySelector('[data-card=company] h2, [data-card=company] h1') || {}).textContent === '예시 기업 ' + c.slice(-3), id);
    const out = {};
    for (const term of ['하위 산업 안', '섹터 안', '전체']) {
      const dd = page.locator('[data-card=company] .sc-facts dt', { hasText: new RegExp('^' + term + '$') }).locator('xpath=following-sibling::dd[1]');
      const b = dd.locator('[data-na]');
      if (!(await b.count())) { out[term] = (await dd.textContent()).trim().split(' / ')[0]; continue; }
      await b.click();
      out[term] = await dd.locator('[data-na-why]').textContent();
      await b.click();
    }
    return out;
  };
  for (const id of ['example-111', 'example-112', 'example-113'])
    same(await factsWhy(id), { '하위 산업 안': '종합 없음 · V 미산출', '섹터 안': '종합 없음 · V 미산출', '전체': '종합 없음' }, `assigned, no total (${id}): 종합 없음, not 정해지지 않음`);
  same(await factsWhy('example-117'), { '하위 산업 안': '하위 산업이 정해지지 않음', '섹터 안': '29', '전체': '70' }, 'sector only: 하위 산업이 정해지지 않음, sector rank shown');
  same(await factsWhy('example-119'), { '하위 산업 안': '하위 산업이 정해지지 않음', '섹터 안': '섹터가 정해지지 않음', '전체': '56' }, 'unclassified: 정해지지 않음');
  same(await factsWhy('example-002'), { '하위 산업 안': '분류 대상 밖 · 섹터와 하위 산업 비교에서 제외', '섹터 안': '분류 대상 밖 · 섹터와 하위 산업 비교에서 제외', '전체': '116' }, 'outside: 분류 대상 밖');
  same(await factsWhy('example-001'), { '하위 산업 안': '분류 충돌 · 섹터와 하위 산업이 확정되지 않음', '섹터 안': '분류 충돌 · 섹터와 하위 산업이 확정되지 않음', '전체': '115' }, 'conflict: 분류 충돌');
  await page.evaluate(() => { location.hash = '#/leaderboard/c/example-013'; });
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 4);
  same(await page.$$eval('[data-tags] .pill', (p) => p.map((x) => x.textContent)), ['본사 소재지 자료 없음', '설립지 자료 없음', '보고 유형 자료 없음'], 'not collected: 자료 없음');
  // A detail-factor condition (calc 23.1 factor ids) in 반도체·전자부품.
  await page.evaluate(() => { location.hash = '#/leaderboard/s/INFORMATION_TECHNOLOGY/i/chips_components'; });
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 3 && document.querySelector('[data-rank-table], [data-empty]'));
  same(await page.$$eval('[data-cond]', (x) => x.length), 0, 'no condition left from earlier steps');
  const p5 = await openFilter(page, pc);
  same(await p5.locator('[data-k=f-metric] [data-k^=fm-]').count(), 19, '4 axes + 15 detail factors, as chips (시안)');
  await p5.locator('[data-k=f-metric] summary').click();
  await p5.locator('[data-k=fm-q_profitability]').click();
  same(await p5.locator('[data-k=f-metric]').getAttribute('data-metric'), 'q_profitability', 'detail factor picked by its chip');
  await p5.locator('[data-k=f-mode-median]').click();
  await p5.locator('[data-k=f-ge]').click();
  await p5.locator('[data-k=f-add]').click();
  same(await counts(page, pc ? '[data-filter=side] [data-counts]' : '[data-sheet-counts]'), '충족 7 / 평가 가능 14 / 전체 14', 'factor condition (median 54.5)');
  await p5.locator('[data-cond=median] .sc-x').click();
  if (!pc) { await page.click('[data-k=sheet-close]'); await page.waitForFunction(() => !document.querySelector('[data-sheet]')); }
  await invariants(page, L('factor filter'));

  phase = L('keyboard');
  await page.focus('[data-crumb="0"]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await page.focus('[data-k=tab-technical]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[role=tab][aria-selected=true]').dataset.tab === 'technical');
  same(await page.$eval('[data-not-ready]', (p) => p.textContent), '기술적 분석은 비공개 구역 전용입니다 (가격에서 나온 값).', 'technical: public reason line');
  await invariants(page, L('technical'));
  for (const t of ['macro', 'news', 'portfolio']) {
    await page.click(`[data-k=tab-${t}]`);
    await page.waitForFunction((x) => document.querySelector('[role=tab][aria-selected=true]').dataset.tab === x, t);
    await invariants(page, L(t));
  }
  await promptWalk(page, context, L, null);

  phase = L('network');
  const stored = await site.storage(page);
  same([stored.local, stored.session, stored.idb], [0, 0, 0], 'no device storage');
  const names = seen.requests.map((u) => { const x = new URL(u); return x.origin === server.origin ? decodeURIComponent(x.pathname.slice(1)) : u; });
  same(names.filter((n) => !OWN.has(n) && n !== OFFICIAL_FILE), [], 'no request beyond the page\'s own static files and the central publication');
  ok(names.includes('app-scope.js') && names.includes('qgv-v2.js') && names.includes('qgv-official.js'), 'own files loaded');
  same(seen.errors.filter((t) => !notFound(t)), [], 'no console, CSP or page error');
  await context.close();
}

// Synthetic names table (company-names-ko/1, EntitySearch.nameIndex rules) for one code of the synthetic publication.
const NAMES_BODY = JSON.stringify({ schema: 'company-names-ko/1', records: [{ key: 'NYSE:AFL', key_kind: 'UNIVERSE_CODE', universe_code: 'NYSE:AFL',
  cik: null, ticker: 'AFL', exchange: 'NYSE', en_name: 'Synthetic Name A', en_source: 'synthetic test', ko_name: '합성 이름 가', ko_status: 'OFFICIAL',
  ko_source: 'synthetic test', class_label: null, share_class_note: null, aliases: [] }] });

async function liveWalk(browser, server, width, height) {
  const pc = width >= 1024, L = (x) => `${width} live ${x}`;
  // A phone is a finger device (pointer: coarse); PC is a mouse (pointer: fine).
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024 }), page = await context.newPage();
  await page.addInitScript(trap);
  await O.routeOfficial(context);
  await context.route('**/' + NAMES_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: NAMES_BODY }));
  // 뉴스·공시: the readers' own synthetic, schema-valid files (sec_disclosures_fixture.js, news_signals_fixture.js).
  const SEC = SEC_FIX.payload(), NEWS = NEWS_FIX.payload();
  await context.route('**/' + SEC_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SEC) }));
  await context.route('**/' + NEWS_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NEWS) }));
  // 운영 기업 공시 목록 (screen part B): a synthetic, schema-valid file whose roster is the publication's own security keys.
  // Its roster order is the publication's rank order, so the top five listed companies are the fixture's five cases.
  const opRank = (k) => (Number.isInteger(O.PUB.rows[k].rank) ? O.PUB.rows[k].rank : 1e9);
  const OPKEYS = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:')).sort((a, b) => opRank(a) - opRank(b) || (a < b ? -1 : 1)), OPDOC = OP_FIX.payload(OPKEYS);
  await context.route('**/' + OP_FIX.FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OPDOC) }));
  await context.route('**/' + MACRO_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: MACRO_TEXT }));
  await context.route('**/' + LIGHTS_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LIGHTS_FIX) }));
  // 핵심 차트 ①②④: the financial file carries the top company (every section) and the second (trends only).
  await context.route('**/' + FIN_FIX.FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FIN_FIX.payload([O.PUB.rows[OPKEYS[0]].cik, O.PUB.rows[OPKEYS[1]].cik].filter(Boolean))) }));
  await routeAxes(context, axesDoc({ [OPKEYS[0]]: { growth: 'high', cycle: 'not_cyclical', tags: ['fast_grower'], stale: false, reasons: [] } }));
  const seen = { requests: [], errors: [] };
  page.on('request', (r) => seen.requests.push(r.url()));
  page.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) seen.errors.push(m.text()); });
  page.on('pageerror', (e) => seen.errors.push(String(e)));
  const P = O.PUB, codes = Object.keys(P.rows).filter((k) => !k.startsWith('TARGET:')), day = P.times.price_basis_date;
  const sym = (k) => k.slice(k.indexOf(':') + 1), title = (k) => (k === 'NYSE:AFL' ? '합성 이름 가 · AFL' : sym(k));
  const fmt = (x) => (x === null ? 'NA' : Number.isInteger(x) ? String(x) : x.toFixed(1));
  // Expected order: the publication's ranks, then the rows without a rank in the official QG reference order, then the rest by key.
  const ranked = codes.filter((k) => Number.isInteger(P.rows[k].rank)).sort((a, b) => P.rows[a].rank - P.rows[b].rank);
  const qg = codes.filter((k) => !Number.isInteger(P.rows[k].rank) && Number.isInteger(P.rows[k].qg_reference_order)).sort((a, b) => P.rows[a].qg_reference_order - P.rows[b].qg_reference_order);
  const rest = codes.filter((k) => !ranked.includes(k) && !qg.includes(k)).sort();
  const order = [...ranked, ...qg, ...rest];

  phase = L('market');
  await page.goto(server.base + 'app-scope.html');
  await page.locator('[data-band=live]').waitFor();
  const band = await page.$eval('[data-band]', (b) => b.textContent);
  same(band, `공식 게시본 · 운영 ${codes.length} · 기준일 ${day} · 공개 V 갱신 지연 · 섹터·하위 산업은 공개 분류 게시 전`, 'live band: the real basis day, public V 갱신 지연');
  same(await page.$$eval('[data-example-chip]', (l) => l.length), 0, 'connected tab: no 예시 자료 chip');
  ok((await page.$$eval('[data-basis-chip]', (l) => l.map((x) => x.textContent))).every((t) => t === '기준일 ' + day), 'connected tab: basis-day chip on every card');
  same((await crumbs(page))[0], '전체 시장', 'path starts at 전체 시장');
  same(await page.$eval('.sc-crumb-pop', (e) => e.textContent), ` (운영 ${codes.length} · 기준일 ${day})`, 'population and real basis day in the path');
  const withTotal = codes.filter((k) => P.rows[k].total !== null).length;
  same((await stat(page, 'total'))[3], `${withTotal} / ${codes.length}`, 'group score counts from the publication');
  same(await page.$$eval('[data-no-classification]', (l) => l.length), 1, 'no sector card before the public classification file');
  same(await page.$$eval('[data-small]', (l) => l.length), 0, 'no sector or 그 밖 card is made up');
  same((await tableRows(page)).length, Math.min(20, codes.length), 'the first 20 rows');
  if (codes.length > 20) await showAll(page);
  const rows = await tableRows(page);
  same(rows.map((r) => r[1]), order.map((k) => (title(k).endsWith(' · ' + sym(k)) ? title(k).slice(0, -(' · ' + sym(k)).length) : title(k))), 'rows in the publication\'s rank order, then QG reference order (names from the names table without the trailing code, else the ticker)');
  same(rows.map((r) => r[0]), order.map((k) => (Number.isInteger(P.rows[k].rank) ? String(P.rows[k].rank) : 'NA')), 'ranks exactly as published');
  same(await codeLines(page), order.map((k) => [title(k) !== sym(k) ? sym(k) : null, !Number.isInteger(P.rows[k].rank) && Number.isInteger(P.rows[k].qg_reference_order) ? 'QG 참고 ' + P.rows[k].qg_reference_order : null].filter(Boolean).join(' · ')),
    'code under the name (when the name is not the code itself), then the QG reference order exactly as published');
  same(rows.map((r) => r[2]), order.map((k) => fmt(P.rows[k].total)), 'totals as published (NA never 0)');
  // Owner 12/5: rank, name and scores on one line (first text line tops within 1.5 px), and a one-line name gives a 시안-height
  // row (46 px, at most 47) while the name button stays 44 px.
  const geo = await page.$$eval('[data-rank-table] tbody tr', (rs) => rs.map((r) => {
    const top = (el) => { const t = document.createRange(); t.selectNodeContents(el); const b = t.getClientRects()[0]; return b ? b.top : null; };
    const nameEl = r.querySelector('.sc-name-t'), lines = Math.round(nameEl.getBoundingClientRect().height / parseFloat(getComputedStyle(nameEl).lineHeight));
    const cells = [r.cells[0], nameEl, r.cells[2], r.cells[3]].map((c) => top(c.querySelector('[data-na]') || c));
    return { lines, h: r.getBoundingClientRect().height, btn: r.querySelector('.sc-name').getBoundingClientRect().height, spread: Math.max(...cells) - Math.min(...cells), status: !!r.querySelector('[data-status]') };
  }));
  ok(geo.every((g) => g.spread <= 1.5), `${width} rows: one alignment line ${JSON.stringify(geo.filter((g) => g.spread > 1.5).slice(0, 3))}`);
  ok(geo.every((g) => g.btn >= 44 - 0.5), `${width} rows: name button 44 px`);
  ok(geo.filter((g) => g.lines === 1 && !g.status).every((g) => g.h <= 47), `${width} rows: one-line name rows at 46 px ${JSON.stringify(geo.filter((g) => g.lines === 1 && g.h > 47).slice(0, 3))}`);
  same(rows.map((r) => r[5]), order.map((k) => fmt(P.rows[k].axes.V.score)), 'V as published');
  const naRow = order.find((k) => P.rows[k].total === null && P.rows[k].total_reason);
  await page.locator(`[data-row="${naRow}"] td:nth-child(3) [data-na]`).click();
  same(await page.$eval(`[data-row="${naRow}"] td:nth-child(3) [data-na-why]`, (e) => e.textContent), '사유 ' + P.rows[naRow].total_reason, 'NA keeps the publication\'s reason code');
  await invariants(page, L('market'));

  phase = L('company');
  const asked = (n) => seen.requests.filter((u) => new URL(u).pathname.endsWith('/' + n)).length;
  same([asked(SEC_FILE), asked(NEWS_FILE), asked(LIGHTS_FILE), asked(MACRO_FILE), asked(OP_FIX.FILE), asked(AX_FILE), asked(FIN_FIX.FILE)], [0, 0, 0, 0, 0, 0, 0], 'nothing beyond the publication is read before a company home or a tab asks for it');
  const top = ranked[0];
  await page.locator(`[data-k="row-${top}"]`).click();
  if (pc) await page.locator(`[data-k="row-${top}"]`).click();
  await page.locator('[data-card=company]').waitFor();
  same(await crumbs(page), ['전체 시장', title(top)], 'company path: 전체 시장 › 기업 (no sector step before the public classification)');
  same(await page.$$eval('[data-no-peers]', (l) => l.length), 1, 'no peer table before the public classification');
  // Company home one-line summaries (시안): the readers' values after one read each; the core-chart frame draws no value.
  await page.waitForFunction(() => /^공개 경고등 /.test(document.querySelector('[data-analysis=macro] .sc-fc-line').textContent) && /^(공시 |이 기업은 아직 수집 범위 밖)/.test(document.querySelector('[data-analysis=news] .sc-fc-line').textContent));
  same([asked(SEC_FILE), asked(NEWS_FILE), asked(LIGHTS_FILE), asked(MACRO_FILE)], [1, 1, 1, 0], 'company home: each summary file once, the evidence file not at all');
  ok((await page.$eval('[data-analysis=macro] .sc-fc-line', (e) => e.textContent)).includes('켜짐 2 / 확인 3'), 'company home: lights summary as the reader says');
  // 기업 성격 두 축 · 꼬리표: one read of the classification file; both axes, the tag with its rule in words, the basis line.
  await page.locator('[data-axes]').waitFor();
  { const x = await axesOf(page);
    same([x.pills, x.guides, x.notes, x.basis], [['매출 성장 높음 · 경기 민감 아님', '빠른 성장'], [['빠른 성장', 4, false]], ['growth'],
      '공시 재무 기준 · 분류 기준일 2026-12-06 · 확인 순서를 돕는 요령입니다 · 분류와 요령은 점수와 순위에 쓰지 않습니다'], 'axes: the 시안 shape with the tag checklist and the classification day');
    same(await page.$eval('[data-card=company]', (c) => { const k = [...c.children].map((e) => e.dataset.axes !== undefined ? 'axes' : e.dataset.aiSlot ? 'ai' : e.dataset.coScores !== undefined ? 'scores' : null).filter(Boolean); return k; }), ['axes', 'ai', 'scores'], 'company card: 시안 order · 성격, then the AI line, then the scores'); }
  same(asked(AX_FILE), 1, 'axes: one read');
  same(await page.$$eval('[data-core-chart]', (l) => l.map((x) => [x.dataset.coreChart, !!x.querySelector('.sc-cc-wait'), x.querySelectorAll('svg, canvas').length])), [['fund', false, 1], ['comp', false, 1], ['price', false, 0], ['guide', false, 0]], 'core charts: four frames in the 시안 order; ① and ② draw one chart each from the public financial file, ③ lists events, ④ lists guidance');
  // ① 펀더멘털 추세: revenue first; the values line spells every fiscal year; EPS keeps its null year as a reason, never 0.
  same(await page.$eval('[data-fin-values]', (e) => [e.dataset.finValues, e.textContent]), ['revenue', 'FY2022 $1.0B · FY2023 $1.2B · FY2024 $1.5B · FY2025 $1.7B'], '① revenue by fiscal year, in words');
  await page.click('[data-k=fin-t-diluted_eps]');
  same(await page.$eval('[data-fin-values]', (e) => e.textContent), 'FY2022 $1.50 · FY2023 $1.80 · FY2024 값 없음 (RESTATED_PERIOD) · FY2025 $2.40', '① a null year keeps its reason');
  same(await page.$$eval('[data-core-chart=fund] svg polyline, [data-core-chart=fund] svg circle', (l) => l.length), 2, '① the null year breaks the line (two pieces), nothing drawn at 0');
  await page.click('[data-k=fin-t-roic]');
  ok((await page.$eval('[data-fin-values]', (e) => e.textContent)).endsWith('FY2025 0.0%'), '① a zero is a value, shown as 0.0%');
  // ② 경쟁 성장 비교: four lines, the cohort under five peers left out of the drawing and said why.
  same(await page.$$eval('[data-fin-legend] li', (l) => l.map((x) => [x.dataset.finScope, x.textContent.slice(0, x.textContent.length - ((x.querySelector('[data-fin-years]') || {}).textContent || '').length)])), [['company', '이 기업 합성 기업 · 3년 연평균 +18.2%'], ['subindustry', '하위 산업 합성 하위 산업 · 3년 연평균 값 없음 (PEER_COUNT_LT_5) · 3곳'],
    ['sector', '섹터 합성 섹터 · 3년 연평균 +6.5% · 5곳'], ['market', '운영 시장 운영 시장 · 3년 연평균 +4.1% · 8곳']], '② legend: CAGR per cohort (median), counts, the small cohort says why');
  same(await page.$$eval('[data-core-chart=comp] svg polyline, [data-core-chart=comp] svg circle', (l) => l.map((x) => x.tagName)), ['polyline', 'polyline', 'circle', 'polyline'], '② lines: company; the sector as a line then a lone point after its short year; market; the cohort under five peers is not drawn');
  same(await page.$eval('[data-fin-years=sector]', (e) => e.textContent), 'FY22 100.0 · 5곳 / FY23 104.0 · 5곳 / FY24 값 없음 (PEER_COUNT_LT_5) · 4곳 / FY25 120.0 · 5곳', '② each year with its own count; a short year keeps its reason (bot #766)');
  // ④ 실적 기대: newest first, the pending actual said in words.
  same(await page.$$eval('[data-fin-guide] li', (l) => l.map((x) => x.dataset.finMatch)), ['PENDING_ACTUAL', 'ABOVE', 'NOT_COMPARABLE'], '④ newest guidance first');
  ok((await page.$eval('[data-fin-guide] li[data-fin-match=NOT_COMPARABLE]', (e) => e.textContent)).includes('실제 기준이 달라 비교하지 않음') && !(await page.$eval('[data-fin-guide] li[data-fin-match=NOT_COMPARABLE]', (e) => e.textContent)).includes('발표 전'), '④ an incomparable actual is not called 발표 전 (bot #766)');
  ok((await page.$eval('[data-fin-guide] li', (e) => e.textContent)).includes('실제 발표 전'), '④ a pending actual is 발표 전, not 0');
  same(asked(FIN_FIX.FILE), 1, 'financial file: one read');
  // ③ 주가·사건 (screen part B, decision 93): the latest five events, the rest behind 펼치기; one read of the operating list.
  {
    same(OPKEYS.slice(0, 5), ranked.slice(0, 5), 'fixture: the five cases are the five top-ranked companies');
    const ev = () => page.$eval('[data-core-chart=price]', (c) => ({ n: c.querySelectorAll('[data-ev]').length, count: c.querySelector('[data-ev-count]').dataset.evCount, line: c.querySelector('[data-ev-count]').textContent,
      first: c.querySelector('[data-ev]').textContent, links: [...c.querySelectorAll('[data-news-link=ev-filing]')].map((a) => a.href), more: (c.querySelector('[data-k=ev-more], [data-k=ev-less]') || {}).textContent || null }));
    await page.locator('[data-ev-list]').waitFor();
    const a = await ev(), urls = OPDOC.events.filter((e) => e[0] === OPDOC.securities[0][1]).map((e) => e[9]);
    same([a.n, a.count, a.more, asked(OP_FIX.FILE)], [5, '7', '앞선 사건 2건 펼치기', 1], 'events: five of seven, the rest behind 펼치기, one read');
    ok(a.line.startsWith('최근 90일 사건 7건') && a.first.includes('정정 1건') && a.first.includes('최근 정정'), 'events: the count is events (an amendment joins its original), the amended event says so');
    ok(a.links.every((u) => urls.includes(u)) && a.links.length === 6, 'events: SEC index links as published (five events, six filings)');
    await page.click('[data-k=ev-more]');
    const b = await ev();
    same([b.n, b.more, b.links.slice().sort()], [7, '최근 5건만 보기', urls.slice().sort()], 'events: 펼치기 shows all seven events (eight filings)');
    await invariants(page, L('company events open'));
    await page.click('[data-k=ev-less]');
    same((await ev()).n, 5, 'events: back to five');
  }
  await page.click('[data-k=fav]');
  // ☆ and recent searches are stored on this device through the device store (owner DC-42): COMPANY:<id> keys only.
  const FAVK = 'investment.web.v1.company-favorites', RECK = 'investment.web.v1.recent-search', coId = await page.evaluate(() => decodeURIComponent(location.hash).split('/').pop());
  const stored = () => page.evaluate(([f, r]) => [JSON.parse(Storage.prototype.getItem.call(localStorage, f) || '[]'), JSON.parse(Storage.prototype.getItem.call(localStorage, r) || '[]'), Object.keys(localStorage).sort(), window.__storage], [FAVK, RECK]);
  const favKey = (await stored())[0];
  same([await page.$eval('[data-k=fav]', (b) => [b.dataset.fav, b.dataset.stored, b.textContent, b.title]), favKey.length, /^COMPANY:[A-Za-z0-9_.:\-]+$/.test(favKey[0]), (await stored())[3]],
    [['true', 'true', '★ 즐겨찾기', '이 기기에만 남습니다'], 1, true, 0], '☆ is stored on this device as one COMPANY key, no other storage touch');
  await page.focus('[data-k=search]');
  same([await page.$$eval('#sc-qres h5', (l) => l.map((x) => x.textContent)), await page.$$eval('#sc-qres [data-k^=q-fav-]', (l) => l.length), await page.$eval('[data-device-note]', (e) => e.textContent)],
    [['★ 즐겨찾기'], 1, '이 기기에만 남습니다 · 기업 이름표만 저장'], 'empty search box: the ★ list, and where it is kept');
  await page.locator('[data-k=q-fav-0]').click(); await page.locator('[data-card=company]').waitFor();
  same([(await stored())[1], (await stored())[0]], [favKey, favKey], 'a company opened from the search list becomes a recent search (same key shape); favourites unchanged');
  await page.focus('[data-k=search]');
  same(await page.$$eval('#sc-qres h5', (l) => l.map((x) => x.textContent)), ['최근 검색', '★ 즐겨찾기'], 'empty search box: recent searches first, then ★');
  await page.keyboard.press('Escape'); await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.click('[data-k=fav]');
  same([await page.$eval('[data-k=fav]', (b) => b.dataset.fav), (await stored())[0], (await stored())[2], (await stored())[3]], ['false', [], [FAVK, RECK], 0], '☆ again removes it; only the two device-store keys exist');
  await page.click('[data-k=fav]');
  same(await page.$eval('[data-v-source]', (e) => e.textContent), `V 출처: 공식 게시본 · 갱신 지연 · 가격 기준일 ${day}`, 'V source and freshness');
  await page.locator('[data-rank=sector] [data-na]').click();
  same(await page.$eval('[data-rank=sector] [data-na-why]', (e) => e.textContent), '공개 분류 게시 전 · 섹터와 하위 산업 순위 없음', 'sector rank NA: why');
  same(await page.$eval('[data-rank=market]', (e) => e.textContent), String(P.rows[top].rank) + ' / ' + P.coverage.ranked, 'market rank as published, over the publication\'s own count of ranked rows');
  same(await page.$$eval('[data-co-scores] [data-score]', (l) => l.map((x) => x.textContent)), ['total', 'Q', 'G', 'V'].map((k) => fmt(k === 'total' ? P.rows[top].total : P.rows[top].axes[k].score)), 'company score table: 공통 기준 row as published');
  same(await page.$eval('[data-k=co-basis-sector]', (b) => b.disabled), true, '섹터별 기준 is not offered before it is computed');
  await invariants(page, L('company'));

  // Codex #692: the market rank's N is the publication's own count of ranked rows. A row the screen does not list can hold a
  // rank, so the last ranked company reads N / N (never N / N-1), and N is the same for every company and under a filter.
  // The other four cases of the operating list: late receipt, a real empty period, not collected yet, no issuer link.
  phase = L('company events states');
  {
    const open = async (code) => {
      await page.click('[data-crumb="0"]'); await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
      await page.locator(`[data-k="row-${code}"]`).click(); if (pc) await page.locator(`[data-k="row-${code}"]`).click();
      await page.locator('[data-card=company]').waitFor();
      return page.$eval('[data-core-chart=price]', (c) => ({ n: c.querySelectorAll('[data-ev]').length, late: (c.querySelector('[data-ev-late]') || { dataset: {} }).dataset.evLate || null, lateText: (c.querySelector('[data-ev-late]') || {}).textContent || '',
        empty: !!c.querySelector('[data-ev-empty]'), unknown: (c.querySelector('[data-ev-unknown]') || { dataset: {} }).dataset.evUnknown || null, count: c.querySelector('[data-ev-count]') ? c.querySelector('[data-ev-count]').dataset.evCount : null, text: c.textContent }));
    };
    const stale = await open(ranked[1]);
    same([stale.n, stale.late, stale.count], [1, 'STALE', '1'], 'events: late receipt keeps its events and says 수령 지연');
    ok(stale.lateText.includes('수령 지연') && stale.lateText.includes('마지막 수령 ' + OPDOC.issuers[1][3].slice(0, 16).replace('T', ' ')), 'events: late receipt names the last receipt time');
    const none = await open(ranked[2]);
    same([none.n, none.empty, none.count, none.unknown], [0, true, '0', null], 'events: a collected company with no filing reads 0 (a real empty period)');
    const waiting = await open(ranked[3]);
    same([waiting.n, waiting.unknown, waiting.count, waiting.text.includes('없다는 뜻이 아닙니다')], [0, 'NOT_COLLECTED', null, true], 'events: not collected yet is never 0');
    const unlinked = await open(ranked[4]);
    same([unlinked.n, unlinked.unknown, unlinked.text.includes('CIK_UNRESOLVED')], [0, 'UNAVAILABLE', true], 'events: no issuer link says why');
    // #727 review: a source failure with no earlier receipt is not an empty period.
    const failed = await open(ranked[5]);
    same([failed.n, failed.empty, failed.unknown, failed.late, failed.count, failed.text.includes('단정하지 않습니다'), failed.text.includes('이 기간에 접수된 공시가 없습니다')],
      [0, false, 'SOURCE_FAILED', 'SOURCE_FAILED', '', true, false], 'events: a failed source with nothing received says the history is not known, never an empty period');
    await invariants(page, L('company events states'));
    same(asked(OP_FIX.FILE), 1, 'events: still one read');
    await page.click('[data-crumb="0"]'); await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
    await page.locator(`[data-k="row-${top}"]`).click(); if (pc) await page.locator(`[data-k="row-${top}"]`).click();
    await page.locator('[data-card=company]').waitFor();
  }

  phase = L('rank denominator');
  const N = P.coverage.ranked, lastRanked = ranked[ranked.length - 1], midRanked = ranked[Math.floor(ranked.length / 2)];
  ok(Number.isInteger(N) && N > ranked.length && P.rows[lastRanked].rank === N, 'fixture: a ranked row outside the listed rows, the last listed rank is N');
  const toMarket = async () => { await page.click('[data-crumb="0"]'); await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1); await page.locator('[data-rank-table]').waitFor(); };
  const marketRank = async (code) => {
    await page.locator(`[data-k="row-${code}"]`).click();
    if (pc) await page.locator(`[data-k="row-${code}"]`).click();
    await page.waitForFunction((t) => document.querySelectorAll('.sc-crumbs li').length === 2 && document.querySelector('[data-card=company] .sc-title').textContent === t, title(code));
    return page.$eval('[data-rank=market]', (e) => e.textContent);
  };
  await toMarket();
  same(await marketRank(lastRanked), N + ' / ' + N, 'last ranked company: N / N');
  await toMarket();
  same(await marketRank(midRanked), P.rows[midRanked].rank + ' / ' + N, 'another company: the same N');
  await toMarket();
  const shownBefore = (await tableRows(page)).length;
  const pf = await openFilter(page, pc);
  await pf.locator('[data-k=f-mode-median]').click();
  await pf.locator('[data-k=f-le]').click();
  await pf.locator('[data-k=f-add]').click();
  if (!pc) { await page.click('[data-k=sheet-show]'); await page.waitForFunction(() => !document.querySelector('[data-sheet]')); }
  ok((await tableRows(page)).length < shownBefore, 'filter narrows the list');
  same(await marketRank(lastRanked), N + ' / ' + N, 'under a filter: the same N');
  await toMarket();
  const pf2 = await openFilter(page, pc);
  await pf2.locator('[data-cond=median] .sc-x').click();
  if (!pc) { await page.click('[data-k=sheet-show]'); await page.waitForFunction(() => !document.querySelector('[data-sheet]')); }
  await showAll(page);
  same((await tableRows(page)).length, shownBefore, 'filter removed');
  await page.locator(`[data-k="row-${top}"]`).click();
  if (pc) await page.locator(`[data-k="row-${top}"]`).click();
  await page.locator('[data-card=company]').waitFor();

  phase = L('qgv');
  await page.click('[data-crumb="0"]');
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await page.click('[data-k=tab-qgv]');
  await page.locator('[data-card=qgv]').waitFor();
  same(await page.$$eval('[data-example-chip]', (l) => l.length), 0, 'QGV 설정 is connected: no 예시 자료 chip');
  await page.click('[data-k=src-mine]');
  await page.locator('[data-compare]').waitFor();
  ok(/^적용 전후 비교 · 이 범위 기업 \d+개$/.test(await page.$eval('[data-compare] caption', (c) => c.textContent)), 'my-settings comparison on real rows');
  await invariants(page, L('qgv'));

  phase = L('news');
  same([asked(SEC_FILE), asked(NEWS_FILE)], [1, 1], 'news: read once by the company home opened earlier, not again by the tab');
  await page.click('[data-k=tab-news]');
  await page.locator('[data-news-list]').waitFor();
  const rowsAll = NEWS_API.timeline({ sec: SEC, news: NEWS }), covered = new Set([...Object.keys(SEC.companies), ...Object.keys(NEWS.sources.GDELT), ...Object.keys(NEWS.sources.IR)]);
  const nDisc = rowsAll.filter((r) => r.channel === 'DISCLOSURE').length, nNews = rowsAll.length - nDisc;
  ok(nDisc >= 1 && nNews >= 1, 'news: the fixtures hold both kinds');
  ok((await page.$eval('[data-band]', (b) => b.textContent)).endsWith('뉴스·공시는 수집 범위 기업만'), 'news: band names the coverage');
  same(await page.$$eval('[data-example-chip]', (l) => l.length), 0, 'news: real data, no 예시 자료 chip');
  ok((await page.$$eval('[data-card=news] [data-basis-chip]', (l) => l.map((x) => x.textContent))).every((x) => /^수집 기준 \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/.test(x)), 'news: collection time chip');
  same(await page.$eval('[data-news-cover]', (e) => e.dataset.newsCover), String(covered.size), 'news: covered company count');
  same(await page.$eval('[data-news-list]', (e) => e.dataset.newsList), String(rowsAll.length), 'news: every row of the readers\' timeline');
  same(await page.$$eval('[data-news-list] > li', (l) => l.length), Math.min(30, rowsAll.length), 'news: first page');
  const times = await page.$$eval('[data-news-list] time', (l) => l.map((x) => x.textContent));
  same(times, [...times].sort().reverse(), 'news: newest first');
  same(await page.$$eval('[data-k^=news-]:not([data-k^=news-co-]):not([data-k=news-more])', (l) => l.map((x) => x.textContent)), ['전체 ' + rowsAll.length, '공시 ' + nDisc, '뉴스 ' + nNews], 'news: kind chips with counts');
  ok((await page.$$eval('[data-news-link]', (l) => l.every((a) => a.target === '_blank' && a.rel === 'noopener noreferrer' && /^https?:\/\//.test(a.href)))), 'news: source links open outside, http(s) only');
  same(await page.$$eval('[data-news-attr]', (l) => l.length), 1, 'news: GDELT attribution');
  // 공시 목록 (screen part B): every operating company's filings; the whole-market count is not claimed while a company waits.
  {
    const card = () => page.$eval('[data-card=filings]', (c) => ({ n: c.querySelectorAll('[data-filing]').length, count: c.querySelector('[data-op-count]').dataset.opCount, state: c.querySelector('[data-op-basis]').dataset.opBasis,
      line: c.querySelector('[data-op-count]').textContent, links: [...c.querySelectorAll('[data-news-link=op-filing]')].map((a) => a.href), more: !!c.querySelector('[data-k=op-more]') }));
    await page.locator('[data-op-list]').waitFor();
    const all = await card();
    same([all.n, all.count, all.state, all.more, asked(OP_FIX.FILE)], [OPDOC.events.length, '', 'PARTIAL', false, 1], 'filings: all nine, no total while companies wait, the same single read');
    ok(all.line.startsWith('전체 건수는 확인 불가'), 'filings: the missing total is said, not shown as a number');
    same(all.links, OPDOC.events.map((e) => e[9]), 'filings: newest first, SEC index links as published');
    await invariants(page, L('filings'));
    await page.locator(`[data-k="op-co-${ranked[0]}"]`).first().click();
    await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
    await page.locator('[data-op-list]').waitFor();
    const one = await card();
    same([one.n, one.count, one.state], [8, '8', 'LIVE'], 'filings: one company — its eight filings and the count');
    await invariants(page, L('filings company'));
    await page.click('[data-crumb="0"]');
    await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
    await page.locator('[data-news-list]').waitFor();
  }
  await invariants(page, L('news'));
  await page.click('[data-k=news-disclosure]');
  await page.waitForFunction((n) => document.querySelector('[data-news-list]').dataset.newsList === String(n), nDisc);
  same(await page.$$eval('[data-news-list] > li', (l) => l.map((x) => x.dataset.news)), Array(nDisc).fill('disclosure'), 'news: 공시 only');
  same(await page.$$eval('[data-news-list] [data-news-link=filing]', (l) => l.map((a) => a.href)), rowsAll.filter((r) => r.channel === 'DISCLOSURE').map((r) => r.event.link), 'news: SEC index links as published');
  await page.click('[data-k=news-all]');
  // A company of the population opens with the tab kept: only its rows; one outside the collected list says so.
  const inAmd = rowsAll.filter((r) => r.company_id === 'amd').length;
  ok(inAmd >= 1, 'news: fixture has a row of a population company');
  await page.locator('[data-k=news-co-amd]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
  same(await page.$eval('[role=tab][aria-selected=true]', (x) => x.dataset.tab), 'news', 'news: company opened, tab kept');
  same(await page.$eval('[data-news-list]', (e) => e.dataset.newsList), String(inAmd), 'news: this company\'s rows only');
  await invariants(page, L('news company'));
  await page.click('[data-crumb="0"]');
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await page.click('[data-k=tab-leaderboard]');
  const outside = codes.find((k) => !covered.has(sym(k).toLowerCase()));
  await page.fill('[data-k=search]', sym(outside));
  await page.locator(`[data-hit="${outside}"]`).click();
  await page.locator('[data-card=company]').waitFor();
  await page.click('[data-k=an-news]');
  await page.locator('[data-news-outside]').waitFor();
  same(await page.$$eval('[data-news-list]', (l) => l.length), 0, 'news: a company outside the collected list shows no list');
  await invariants(page, L('news outside'));
  await page.click('[data-crumb="0"]');
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  same([asked(SEC_FILE), asked(NEWS_FILE)], [1, 1], 'news: each file read once');

  phase = L('macro');
  same(asked(MACRO_FILE), 0, 'macro: nothing is read before the tab is opened');
  await page.click('[data-k=tab-macro]');
  await page.locator('[data-macro-summary]').waitFor();
  ok((await page.$eval('[data-band]', (b) => b.textContent)).endsWith('매크로는 공개 경고등 3개와 근거선'), 'macro: band says what is connected');
  same(await page.$$eval('[data-example-chip]', (l) => l.length), 0, 'macro: real data, no 예시 자료 chip');
  same(await page.$eval('[data-macro-scope]', (e) => e.textContent), MACRO_FIX.labels.scope + ' · 규칙 ' + MACRO_FIX.labels.rule, 'macro: exploration-only and unvalidated-rule labels as published');
  same(await page.$eval('[data-macro-state]', (e) => e.dataset.macroState), MACRO_FIX.state, 'macro: partial collection is said');
  for (const [c] of MACRO_API.TABS) {
    await page.click(`[data-k=macro-${c}]`);
    await page.waitForFunction((x) => document.querySelector('[data-macro-summary]').dataset.macroSummary === x, c);
    const sum = MACRO_API.summary(MACRO_FIX, c), ev = MACRO_API.events({ cycle: c }, MACRO_FIX);
    same(await page.$$eval('[data-macro-side]', (l) => l.map((x) => [x.dataset.macroSide, Number(x.dataset.count)])), [['warning', sum.warning.length], ['improving', sum.improving.length], ['mixed', sum.mixed.length]], `macro ${c}: family counts as published`);
    if (ev.length) {
      same(await page.$eval('[data-macro-list]', (e) => Number(e.dataset.macroList)), ev.length, `macro ${c}: every realtime event`);
      same(await page.$$eval('[data-macro-list] > li', (l) => l.map((x) => x.dataset.macroEvent)), ev.slice(0, 10).map((e) => e.indicator), `macro ${c}: newest first, the reader's order`);
      const byId = new Map(MACRO_FIX.indicators.map((i) => [i.id, i]));
      same(await page.$$eval('[data-macro-list] [data-macro-cand]', (l) => l.map((x) => x.dataset.macroCand)), ev.slice(0, 10).map((e) => { const g = byId.get(e.indicator).edges[e.direction]; return e.kind === 'REVISION_CLEARED' ? 'CLEARED' : g && typeof g.candidate === 'string' ? g.candidate : 'NONE'; }), `macro ${c}: 경고/개선 is the published candidate, a cleared condition is 조건 해제`);
      if (c === 'economy') ok(ev.slice(0, 10).some((e) => e.kind === 'REVISION_CLEARED') && (await page.$$eval('[data-macro-cand=CLEARED]', (l) => l.every((x) => x.textContent === '조건 해제' && x.closest('li').querySelector('.sc-news-sub').textContent.startsWith('수정 발표로 조건 해제: ')))), 'macro: a revision-cleared event is not shown as triggered');
    } else same(await page.$$eval('[data-macro-empty]', (l) => l.length), 1, `macro ${c}: no event is said`);
    await invariants(page, L('macro ' + c));
  }
  same(await page.$$eval('[data-macro-not]', (l) => l.length), 1, 'macro: the price lights and 내 판단 are said to come with the private zone');
  same(asked(MACRO_FILE), 1, 'macro: the file is read once');
  // Public warning lights: the reader's own values (never recomputed), the two price lights said to be private.
  await page.locator('[data-lights-list]').waitFor();
  const lv = (await LIGHTS_API.load({ fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify(LIGHTS_FIX), json: async () => LIGHTS_FIX, headers: { get: () => null } }) })).value;
  ok(lv && lv.lights, 'lights fixture: the reader validates it');
  same(await page.$$eval('[data-light]', (l) => l.map((x) => [x.dataset.light, x.dataset.lit])), LIGHTS_API.LIGHTS.map((n) => [n, lv.lights[n].lit === true ? 'on' : lv.lights[n].lit === false ? 'off' : 'none']), 'lights: five rows, lit as the reader says');
  same(await page.$eval('[data-lights-state]', (e) => [e.dataset.lightsState, e.dataset.lit, e.dataset.available]), [lv.state, '2', '3'], 'lights: the reader\'s state with the counts it rests on');
  ok((await page.$eval('[data-lights-note]', (e) => e.textContent)).includes(LIGHTS_API.CONFIG.marker) && (await page.$eval('[data-lights-note]', (e) => e.textContent)).includes('시장·신용 신호는 비공개 구역'), 'lights: uncalibrated marker and the private-zone note');
  same(await page.$$eval('[data-light=market] p, [data-light=credit] p', (l) => l.map((x) => x.textContent)), Array(2).fill('가격을 쓰는 신호라 비공개 구역에서만 계산합니다'), 'lights: price lights are not shown as missing data');
  same(await page.$eval('[data-light=curve] p', (e) => e.textContent), '2025-12-31 · 10년 4.20% · 3개월 4.50% · 차이 -0.30%p · 역전 25일째', 'lights: curve values as published');
  same(await page.$eval('[data-card=lights] [data-lights-chip]', (e) => e.textContent), '기준 ' + String(lv.as_of).slice(0, 10), 'lights: its own basis chip');
  same(asked(LIGHTS_FILE), 1, 'lights: the file is read once (by the company home earlier, not again by the tab)');
  await invariants(page, L('macro lights'));

  phase = L('prompts from a company');
  await page.click('[data-k=tab-leaderboard]');
  await page.fill('[data-k=search]', 'AMD');
  await page.locator('[data-hit$=":AMD"]').click();
  await page.locator('[data-card=ask]').waitFor();
  await promptWalk(page, context, L, { name: 'AMD', ticker: 'AMD' });
  await page.click('[data-crumb="0"]');
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);

  // Two companies, the same prompt in a row (#680 review): B gets B's name, code and its own memo, also in the copied text;
  // a draft opened at market scope does not block a later company's autofill.
  {
    const libX = PL.library(), X = PL.filter(libX, { kw: '', domain: '', role: '', scope: 'COMPANY', starter: false, bundle: '' }).slice(0, 12)
      .find((x) => x.variables.some((v) => v.name === 'company') && x.variables.some((v) => v.name === 'ticker') && x.variables.some((v) => !v.required && v.kind === 'TEXT'));
    const memo = X.variables.find((v) => !v.required && v.kind === 'TEXT').name;
    const openFor = async (code) => {
      await page.click('[data-k=tab-leaderboard]');
      if ((await crumbs(page)).length > 1) { await page.click('[data-crumb="0"]'); await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1); }
      if (code) { await page.fill('[data-k=search]', code); await page.locator(`[data-hit$=":${code}"]`).click(); await page.locator('[data-card=ask]').waitFor(); await page.click('[data-k=ask-open]'); }
      else { await page.click('[data-k=tab-prompts]'); await page.click('[data-k=pr-s-COMPANY]'); }
      await page.locator('[data-prompt-list]').waitFor();
      await page.click(`[data-k="pr-open-${X.prompt_id}"]`);
      await page.locator(`[data-prompt-open="${X.prompt_id}"]`).waitFor();
    };
    const fields = () => page.$$eval('[data-prompt-field]', (l) => Object.fromEntries(l.map((x) => [x.dataset.promptField, x.value])));
    await openFor(null);
    same([(await fields()).company, (await fields()).ticker], ['', ''], 'prompts: no company open, nothing filled');
    await page.click('[data-k=pr-back]');
    await openFor('AMD');
    await page.fill(`[data-prompt-field=${memo}]`, '메모 A');
    await page.click('[data-k=pr-back]');
    await openFor('AFL');
    const b = await fields();
    same([b.company, b.ticker, b[memo]], ['합성 이름 가', 'AFL', ''], 'prompts: company B opens with B\'s name and code and no memo of A');
    await page.fill(`[data-prompt-field=${memo}]`, '메모 B');
    for (const v of X.variables) if (v.required && !(await fields())[v.name]) await page.fill(`[data-prompt-field=${v.name}]`, v.kind === 'POSITIVE_INT' ? '5' : v.kind === 'DATE' ? '2026-01-02' : '합성 입력 ' + v.name);
    await page.click('[data-k=pr-check]');
    await page.click('[data-k=pr-copy]');
    await page.waitForFunction(() => /복사했습니다/.test((document.querySelector('[role=status]') || {}).textContent || ''));
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    same(copied, PL.check(X, await fields(), { notProvided: libX.meta.not_provided }).text, 'prompts: B\'s copy is B\'s filled prompt');
    ok(copied.includes('메모 B') && copied.includes('AFL') && !copied.includes('메모 A') && !copied.includes('AMD'), 'prompts: nothing of company A in B\'s copied text');
    await page.click('[data-k=pr-back]');
    await openFor('AMD');
    const a2 = await fields();
    same([a2.company, a2.ticker, a2[memo]], ['AMD', 'AMD', '메모 A'], 'prompts: A keeps its own draft');
    await page.click('[data-k=pr-back]');
    await page.click('[data-crumb="0"]');
    await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  }
  // A named company: the prompt gets the name without the repeated code.
  await page.click('[data-k=tab-leaderboard]');
  await page.fill('[data-k=search]', 'AFL');
  await page.locator('[data-hit$=":AFL"]').click();
  await page.locator('[data-card=ask]').waitFor();
  await page.click('[data-k=ask-open]');
  const named = PL.filter(PL.library(), { kw: '', domain: '', role: '', scope: 'COMPANY', starter: false, bundle: '' }).slice(0, 12).find((x) => x.variables.some((v) => v.name === 'company'));
  await page.click(`[data-k="pr-open-${named.prompt_id}"]`);
  same([await page.$eval('[data-prompt-field=company]', (e) => e.value), await page.$eval('[data-prompt-field=ticker]', (e) => e.value)], ['합성 이름 가', 'AFL'], 'prompts: name without the repeated code, code apart');
  await page.click('[data-k=pr-back]');
  await page.click('[data-crumb="0"]');
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);

  phase = L('not connected');
  for (const t of ['technical', 'portfolio']) {
    await page.click(`[data-k=tab-${t}]`);
    await page.waitForFunction((x) => document.querySelector('[role=tab][aria-selected=true]').dataset.tab === x, t);
    same(await page.$$eval('[data-basis-chip]', (l) => l.length), 0, `${t}: not connected, no basis chip`);
    ok((await page.$$eval('[data-example-chip]', (l) => l.length)) >= 1, `${t}: keeps 예시 자료`);
    ok((await page.$eval('[data-band]', (b) => b.textContent)).endsWith('이 탭은 아직 연결 전 (예시 자료)'), `${t}: band says not connected`);
    await invariants(page, L(t));
  }
  await page.click('[data-k=zone-private]');
  await page.locator('[data-login]').waitFor();

  phase = L('network');
  const names = seen.requests.map((u) => { const x = new URL(u); return x.origin === server.origin ? decodeURIComponent(x.pathname.slice(1)) : u; });
  same(names.filter((n) => !OWN.has(n) && !DATA.has(n)), [], 'only own static files and the two same-origin public files');
  same([OFFICIAL_FILE, NAMES_FILE, SEC_FILE, NEWS_FILE, MACRO_FILE, LIGHTS_FILE, OP_FIX.FILE, AX_FILE, FIN_FIX.FILE].map((n) => names.filter((x) => x === n).length), [1, 1, 1, 1, 1, 1, 1, 1, 1], 'each public file read once');
  same(seen.errors, [], 'no console, CSP or page error');
  await context.close();
}

// 프롬프트 tab: the frozen library through the site's own reader; fill, check, copy. company: {name, ticker} when a company
// is open (its prompts, with the two company fields filled in), else null (the scope's default list).
const PL = require(path.join(__dirname, '../src/investment_system/product/web_app/screen-prompts-live.js'));
async function promptWalk(page, context, L, company) {
  const lib = PL.library(), before = (await page.evaluate(() => performance.getEntriesByType('resource').length));
  phase = L('prompts' + (company ? ' company' : ''));
  if (company) {
    // 이 기업으로 질문 만들기 (시안 v47): the bundles holding company questions, each opening that bundle in order.
    const mine = lib.bundles.filter((b) => b.prompt_ids.some((id) => lib.byId.get(id).scopes.includes('COMPANY')));
    same([await page.$eval('[data-card=ask] h2', (e) => e.textContent), await page.$$eval('[data-ask-set]', (l) => l.map((x) => x.dataset.askSet))],
      ['이 기업으로 질문 만들기', mine.map((b) => String(b.number))], L('ask card: 시안 title and the company bundles in the library\'s order'));
    const b = mine[0];
    await page.click(`[data-k=ask-b-${b.number}]`);
    await page.locator(`[data-prompt-bundle-on="${b.number}"]`).waitFor();
    same([await page.evaluate(() => location.hash.includes('prompts')), await page.$$eval('[data-prompt-list] [data-prompt]', (l) => l.map((x) => x.dataset.prompt))], [true, b.prompt_ids], L('ask card: a bundle opens the 프롬프트 tab on exactly that bundle, in order'));
    await page.click('[data-k="tab-leaderboard"]'); await page.locator('[data-card=ask]').waitFor();
  }
  if (company) await page.click('[data-k=ask-open]'); else await page.click('[data-k=tab-prompts]');
  await page.locator('[data-card=prompts] [data-prompt-list]').waitFor();
  if (company) same(await page.$$eval('[data-prompt-bundle-on]', (l) => l.length), 0, L('ask card: 이 기업 질문 전체 opens the full list (no bundle left on)'));
  if (company) {
    // Re-entry after filtering on the 프롬프트 tab starts clean again: the button's count is what opens (Codex #787).
    const n0 = await page.$eval('[data-prompt-count]', (e) => Number(e.dataset.promptCount));
    await page.click('[data-k=pr-starter]'); await page.waitForFunction((n) => Number(document.querySelector('[data-prompt-count]').dataset.promptCount) < n, n0);
    await page.click('[data-k="tab-leaderboard"]'); await page.locator('[data-card=ask]').waitFor();
    const label = await page.$eval('[data-k=ask-open]', (b) => b.textContent);
    await page.click('[data-k=ask-open]'); await page.locator('[data-card=prompts] [data-prompt-list]').waitFor();
    same([await page.$eval('[data-prompt-count]', (e) => Number(e.dataset.promptCount)), label.includes('(' + n0 + '개)'), await page.$eval('[data-k=pr-starter]', (b) => b.getAttribute('aria-pressed'))], [n0, true, 'false'], L('ask card: re-entry after 바로 쓰기 shows all n again, the filter off'));
  }
  same(await page.$eval('[data-card=prompts] [data-prompt-chip]', (e) => e.textContent), '고정본 ' + lib.prompts.length + '개', 'prompts: frozen-content chip, not 예시 자료');
  same(await page.$$eval('[data-card=prompts] [data-example-chip]', (l) => l.length), 0, 'prompts: no 예시 자료 chip on real content');
  const scope = company ? 'COMPANY' : '', want = PL.filter(lib, { kw: '', domain: '', role: '', scope, starter: false, bundle: '' });
  same(await page.$eval('[data-prompt-count]', (e) => Number(e.dataset.promptCount)), want.length, 'prompts: the reader\'s filter for this scope');
  same(await page.$$eval('[data-prompt-list] [data-prompt]', (l) => l.map((x) => x.dataset.prompt)), want.slice(0, 12).map((p) => p.prompt_id), 'prompts: library order, first page');
  await invariants(page, L('prompts list'));
  await page.click('[data-k=pr-starter]');
  same(await page.$eval('[data-prompt-count]', (e) => Number(e.dataset.promptCount)), want.filter((p) => lib.starters.includes(p.prompt_id)).length, 'prompts: 바로 쓰기 filter');
  await page.click('[data-k=pr-starter]');
  // 묶음 (시안 v47): every frozen bundle is listed with its order; picking one lists exactly its questions in that order;
  // pressing it again returns to the filtered list.
  if (!company) {
    same(await page.$$eval('[data-prompt-set]', (l) => l.map((x) => x.dataset.promptSet)), lib.bundles.map((b) => String(b.number)), 'prompts 묶음: every frozen bundle, in its order');
    const b = lib.bundles[0];
    ok((await page.$eval(`[data-prompt-set="${b.number}"]`, (e) => e.textContent)).startsWith(b.name), 'prompts 묶음: the bundle by its name');
    await page.click(`[data-k=pr-b-${b.number}]`);
    await page.locator(`[data-prompt-bundle-on="${b.number}"]`).waitFor();
    same(await page.$$eval('[data-prompt-list] [data-prompt]', (l) => l.map((x) => x.dataset.prompt)), b.prompt_ids, 'prompts 묶음: exactly the bundle\'s questions in its order');
    same(await page.$$eval('[data-prompt-list] [data-prompt-no]', (l) => l.map((x) => x.textContent)), b.prompt_ids.map((_, i) => (i + 1) + '. '), 'prompts 묶음: each question shows its number in the sequence');
    same(await page.$eval(`[data-k=pr-b-${b.number}]`, (e) => e.getAttribute('aria-pressed')), 'true', 'prompts 묶음: the picked bundle reads as pressed');
    await invariants(page, L('prompts bundle'));
    await page.click(`[data-k=pr-b-${b.number}]`);
    await page.locator('[data-prompt-list]').waitFor();
    same([await page.$$eval('[data-prompt-bundle-on]', (l) => l.length), await page.$eval('[data-prompt-count]', (e) => Number(e.dataset.promptCount))], [0, want.length], 'prompts 묶음: pressing it again returns to the full list');
  }
  // Open the first prompt of the list that has a required text field the screen does not pre-fill.
  const pre = new Set(company ? ['company', 'ticker', 'seed_company', 'seed_ticker', 'as_of'] : ['as_of']);
  const p = want.slice(0, 12).find((x) => x.variables.some((v) => v.required && !pre.has(v.name)));
  await page.click(`[data-k="pr-open-${p.prompt_id}"]`);
  await page.locator(`[data-prompt-open="${p.prompt_id}"]`).waitFor();
  same(await page.$$eval('[data-prompt-field]', (l) => l.map((x) => x.dataset.promptField)), p.variables.map((v) => v.name), 'prompts: every variable of the prompt, in order');
  const today = PL.todayKST(new Date());
  if (p.variables.some((v) => v.name === 'as_of')) same(await page.$eval('[data-prompt-field=as_of]', (e) => e.value), today, 'prompts: today (KST) as the default cutoff');
  if (company) for (const v of p.variables.filter((x) => /company$|ticker$/.test(x.name)))
    same(await page.$eval(`[data-prompt-field=${v.name}]`, (e) => e.value), v.name.endsWith('company') ? company.name : company.ticker, 'prompts: the open company is filled in (' + v.name + ')');
  await page.click('[data-k=pr-check]');
  const vals0 = Object.fromEntries(await page.$$eval('[data-prompt-field]', (l) => l.map((x) => [x.dataset.promptField, x.value])));
  const r0 = PL.check(p, vals0, { notProvided: lib.meta.not_provided });
  same([await page.$eval('[data-prompt-result]', (e) => e.dataset.promptResult), await page.$eval('[data-prompt-problems]', (e) => Number(e.dataset.promptProblems)), await page.$eval('[data-k=pr-copy]', (b) => b.disabled)],
    ['blocked', r0.missing.length + r0.invalid.length, true], 'prompts: missing required fields block the copy (the reader\'s check)');
  await invariants(page, L('prompts blocked'));
  for (const v of p.variables) {
    if (vals0[v.name]) continue;
    const sel = `[data-prompt-field=${v.name}]`;
    if (v.kind === 'INPUT_MODE') await page.selectOption(sel, 'STANDALONE'); else await page.fill(sel, v.kind === 'POSITIVE_INT' ? '5' : v.kind === 'DATE' ? '2026-01-02' : '합성 입력 ' + v.name);
  }
  same(await page.$$eval('[data-prompt-result]', (l) => l.length), 0, 'prompts: typing clears the old check result');
  await page.click('[data-k=pr-check]');
  const vals1 = Object.fromEntries(await page.$$eval('[data-prompt-field]', (l) => l.map((x) => [x.dataset.promptField, x.value])));
  const r1 = PL.check(p, vals1, { notProvided: lib.meta.not_provided });
  ok(r1.ready && !/\{\{/.test(r1.text), 'prompts: fixture values make the prompt ready');
  same([await page.$eval('[data-prompt-result]', (e) => e.dataset.promptResult), await page.$eval('[data-prompt-preview]', (e) => e.value)], ['ready', r1.text], 'prompts: the preview is the reader\'s filled text');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('before'));
  // Copy guard (#680 review). No detector on the reader: every copy needs the confirmation (fail closed).
  const hasDetector = await page.evaluate(() => typeof window.IS2.promptsLive.findPrivate === 'function');
  if (!hasDetector) {
    same([await page.$eval('[data-prompt-guard]', (e) => e.dataset.promptGuard), await page.$eval('[data-k=pr-copy]', (b) => b.disabled)], ['unchecked', true], 'prompts: no detector → copy waits for the confirmation');
    await page.$eval('[data-k=pr-copy]', (b) => b.click());
    same(await page.evaluate(() => navigator.clipboard.readText()), 'before', 'prompts: nothing is copied before the confirmation');
    await page.check('[data-k=pr-confirm]');
  }
  // With a detector (stubbed with the reader's contract: entries [{label,text}] -> [{label,kind,what}]): only flagged text asks.
  await page.evaluate(() => { const I = window.IS2; I.promptsLive = Object.freeze({ ...I.promptsLive, findPrivate: (entries) => entries.filter((e) => /보유 수량/.test(e.text)).map((e) => ({ label: e.label, kind: 'HOLDING', what: '보유 자료' })) }); });
  const free = p.variables.find((v) => v.kind === 'TEXT' && !/company|ticker|market|period|horizon/.test(v.name));
  await page.fill(`[data-prompt-field=${free.name}]`, '합성 문구 · 보유 수량 표시');
  await page.click('[data-k=pr-check]');
  same([await page.$eval('[data-prompt-guard]', (e) => [e.dataset.promptGuard, e.dataset.count]), await page.$eval('[data-k=pr-copy]', (b) => b.disabled)], [['found', '1'], true], 'prompts: flagged text → the finding is listed and copy waits');
  await page.$eval('[data-k=pr-copy]', (b) => b.click());
  same(await page.evaluate(() => navigator.clipboard.readText()), 'before', 'prompts: flagged text is not copied without the confirmation');
  await page.check('[data-k=pr-confirm]');
  same(await page.$eval('[data-k=pr-copy]', (b) => b.disabled), false, 'prompts: confirmed → copy on');
  // Changing the text asks again: the confirmation belongs to one exact text.
  await page.fill(`[data-prompt-field=${free.name}]`, '합성 문구 · 보유 수량 표시 둘');
  await page.click('[data-k=pr-check]');
  same([await page.$eval('[data-k=pr-confirm]', (c) => c.checked), await page.$eval('[data-k=pr-copy]', (b) => b.disabled)], [false, true], 'prompts: a changed text needs a new confirmation');
  await invariants(page, L('prompts guard'));
  await page.fill(`[data-prompt-field=${free.name}]`, '합성 입력 ' + free.name);
  await page.click('[data-k=pr-check]');
  same(await page.$$eval('[data-prompt-guard]', (l) => l.length), 0, 'prompts: unflagged text needs no confirmation when the detector is there');
  await page.click('[data-k=pr-copy]');
  await page.waitForFunction(() => /복사했습니다/.test((document.querySelector('[role=status]') || {}).textContent || ''));
  same(await page.evaluate(() => navigator.clipboard.readText()), r1.text, 'prompts: the copied text is the filled prompt');
  await invariants(page, L('prompts ready'));
  same(await page.evaluate(() => performance.getEntriesByType('resource').length), before, 'prompts: no request at all');
  await page.click('[data-k=pr-back]');
  await page.locator('[data-prompt-list]').waitFor();
  await page.click('[data-k=tab-leaderboard]');
}

// 매크로 경고등, mixed freshness (#681 review): the file is LIVE, one light's input arrived late. The row says 갱신 지연,
// the reader's lit value and the counts stay.
async function lightsEdges(browser, server, width, height) {
  const L = (x) => `${width} lights edges ${x}`;
  phase = L('one stale row');
  const mixed = structuredClone(LIGHTS_FIX);
  const OLD = '2025-12-29T00:00:00+00:00';
  mixed.sources.find((s) => s.agency === 'TREASURY').acquired_at = OLD;
  Object.assign(mixed.data.macro_lights_v1.lights.curve, { state: 'STALE', inputs: [{ sha256: 'b'.repeat(64), acquired_at: OLD }] });
  const lv = (await LIGHTS_API.load({ fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify(mixed), json: async () => mixed, headers: { get: () => null } }) }));
  same([lv.status, lv.value && lv.value.lights.curve.state, lv.value && lv.value.lights.curve.lit, lv.value && lv.value.lights.employment.state], ['LOADED', 'STALE', true, 'LIVE'], 'fixture: the reader accepts a LIVE file with one STALE lit row');
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024 }), page = await context.newPage();
  await page.addInitScript(trap);
  await O.routeOfficial(context);
  await context.route('**/' + NAMES_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: NAMES_BODY }));
  await context.route('**/' + MACRO_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: MACRO_TEXT }));
  await context.route('**/' + LIGHTS_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mixed) }));
  await page.goto(server.origin + '/app-scope.html');
  await page.locator('[data-band=live]').waitFor();
  await page.click('[data-k=tab-macro]');
  await page.locator('[data-lights-list]').waitFor();
  same(await page.$$eval('[data-light]', (l) => l.map((x) => [x.dataset.light, x.dataset.lit, x.dataset.late])),
    [['employment', 'on', 'false'], ['inflation', 'off', 'false'], ['curve', 'on', 'true'], ['market', 'none', 'false'], ['credit', 'none', 'false']], 'only the late row is marked, lit values as the reader says');
  same(await page.$$eval('[data-light-late]', (l) => l.map((x) => x.textContent)), ['갱신 지연'], 'the late row carries 갱신 지연');
  same(await page.$eval('[data-lights-state]', (e) => [e.dataset.lightsState, e.dataset.lit, e.dataset.available, e.textContent.includes('갱신 지연 1개 포함')]), [lv.value.state, '2', '3', true], 'state and counts stay, the summary says one is late');
  await invariants(page, L('stale row'));
  await context.close();

  // Evidence file readable but nothing collected (the published site's state on 12/5): no 0 counts, no empty-period line.
  phase = L('evidence not collected');
  const none = require('./empty_public_screens.js').EMPTY[MACRO_FILE];
  ok(none.state === 'NOT_AVAILABLE' && !!MACRO_API.validate(none), 'fixture: a valid evidence file with nothing collected');
  const c2 = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024 }), p2 = await c2.newPage();
  await p2.addInitScript(trap);
  await O.routeOfficial(c2);
  await c2.route('**/' + NAMES_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: NAMES_BODY }));
  await c2.route('**/' + MACRO_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(none) }));
  await c2.route('**/' + LIGHTS_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LIGHTS_FIX) }));
  await p2.goto(server.origin + '/app-scope.html');
  await p2.locator('[data-band=live]').waitFor();
  await p2.click('[data-k=tab-macro]');
  await p2.locator('[data-macro-none]').waitFor();
  same([await p2.$$eval('[data-macro-side]', (l) => l.length), await p2.$$eval('[data-macro-empty]', (l) => l.length), await p2.$$eval('[data-macro-list]', (l) => l.length)], [0, 0, 0], 'not collected: no family count, no event count, no empty-period line');
  await invariants(p2, L('evidence not collected'));
  await c2.close();
}

// 뉴스·공시 edges (#676 review): an unread file or a company not collected is 「확인 불가」, never 0 and never 「범위 밖」;
// a refresh failure is said even when the file itself is fresh.
async function newsEdges(browser, server, width, height) {
  const L = (x) => `${width} news edges ${x}`, now = Date.now(), SEC = SEC_FIX.payload(now);
  const open = async (secBody, newsBody) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024 }), page = await context.newPage();
    await page.addInitScript(trap);
    await O.routeOfficial(context);
    await context.route('**/' + NAMES_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: NAMES_BODY }));
    await context.route('**/' + SEC_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: secBody }));
    await context.route('**/' + NEWS_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: newsBody }));
    await page.goto(server.origin + '/app-scope.html');
    await page.locator('[data-band=live]').waitFor();
    await page.click('[data-k=tab-news]');
    await page.locator('[data-card=news] [data-news-cover]').waitFor();
    return { context, page };
  };
  const chips = (page) => page.$$eval('[data-news-state]', (l) => l.map((x) => [x.dataset.k, x.dataset.newsState, x.textContent]));
  phase = L('disclosure file unread');
  const NEWS = NEWS_FIX.payload(now, SEC), nAll = NEWS_API.timeline({ sec: null, news: NEWS }).length;
  let { context, page } = await open('{}', JSON.stringify(NEWS));
  ok((await page.$eval('[data-news-cover]', (e) => e.textContent)).includes('공시 읽지 못함'), 'cover says the disclosure file was not read');
  same(await chips(page), [['news-all', 'partial', '전체 ' + nAll + ' · 일부 확인 불가'], ['news-disclosure', 'unread', '공시 확인 불가'], ['news-news', 'known', '뉴스 ' + nAll]], 'market: 공시 is 확인 불가, not 0');
  same(await page.$eval('[data-news-partial]', (e) => e.textContent), '공시 확인 불가 (파일을 읽지 못함)', 'market: the list says what is missing');
  await page.locator('[data-k=news-co-amd]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 2);
  await page.click('[data-k=news-disclosure]');
  await page.locator('[data-news-unknown]').waitFor();
  same([await page.$eval('[data-news-unknown]', (e) => [e.dataset.newsUnknown, e.textContent]), await page.$$eval('[data-news-empty]', (l) => l.length)],
    [['unread', '공시 건수를 확인할 수 없습니다 · 파일을 읽지 못함'], 0], 'company → 공시: 확인 불가 with its reason, never 「없습니다」');
  await invariants(page, L('unread'));
  // A company the remaining roster does not list: with one roster missing it is not declared 「범위 밖」.
  await page.click('[data-crumb="0"]');
  await page.waitForFunction(() => document.querySelectorAll('.sc-crumbs li').length === 1);
  await page.fill('[data-k=search]', 'AFL');
  await page.locator('[data-hit$=":AFL"]').click();
  await page.locator('[data-news-unknown]').waitFor();
  same([await page.$$eval('[data-news-outside]', (l) => l.length), await page.$eval('[data-news-unknown]', (e) => e.dataset.newsUnknown)], [0, 'unread'], 'one roster missing: not 「범위 밖」');
  await context.close();

  phase = L('company listed, not collected');
  ({ context, page } = await open(JSON.stringify(SEC), JSON.stringify(NEWS_FIX.payload(now, SEC))));
  ok((await page.$eval('[data-news-warn]', (e) => e.textContent)).includes('공시 수집 전 기업 ' + Object.values(SEC.companies).filter((c) => c.acquired_at === null).length + '개'), 'market: companies not collected yet are counted apart');
  await context.close();
  // A readable disclosure file in which no company was collected: the market view says 확인 불가, not 0 (#676 review 2).
  const none = JSON.parse(JSON.stringify(SEC));
  for (const id of Object.keys(none.companies)) none.companies[id] = { state: 'NOT_AVAILABLE', acquired_at: null, reason_code: 'NOT_COLLECTED' };
  Object.assign(none, { events: [], state: 'NOT_AVAILABLE', reason_codes: ['NO_ELIGIBLE_INPUT'] });
  const SEC_API = require(path.join(__dirname, '../src/investment_system/product/web_assets/sec-disclosures.js'));
  SEC_API.validate(none);
  // A validated http article link stays a link (the reader accepts http and https).
  const httpNews = NEWS_FIX.payload(now, SEC), headLink = NEWS_API.timeline({ sec: null, news: httpNews }).find((r) => r.channel === 'NEWS' && r.item.source === 'GDELT' && r.item.link.startsWith('https://')).item.link,
    firstLink = httpNews.items.find((i) => i.link === headLink);
  firstLink.link = firstLink.link.replace('https://', 'http://');
  httpNews.items.sort((a, b) => (a.published_at < b.published_at ? 1 : a.published_at > b.published_at ? -1 : a.link < b.link ? 1 : -1));
  let httpOk = true; try { NEWS_API.validate(httpNews); } catch (_) { httpOk = false; }
  ({ context, page } = await open(JSON.stringify(none), JSON.stringify(httpOk ? httpNews : NEWS_FIX.payload(now, SEC))));
  same((await chips(page))[1], ['news-disclosure', 'pending', '공시 확인 불가'], 'market: no company collected → 공시 확인 불가');
  await page.click('[data-k=news-disclosure]');
  same([await page.$eval('[data-news-unknown]', (e) => [e.dataset.newsUnknown, e.textContent]), await page.$$eval('[data-news-empty]', (l) => l.length)],
    [['pending', '공시 건수를 확인할 수 없습니다 · 수집된 기업 없음'], 0], 'market → 공시: no collection has established an empty period');
  await page.click('[data-k=news-all]');
  if (httpOk) ok((await page.$$eval('[data-news-link=article]', (l) => l.map((a) => a.getAttribute('href')))).includes(firstLink.link), 'a validated http article link stays a link');
  ok(httpOk, 'fixture: the reader validates an http article link');
  await context.close();

  phase = L('refresh failed, file fresh');
  const bad = NEWS_FIX.payload(now, SEC, { scenario: 'GDELT_429' }), lines = NEWS_API.refreshStatus(bad, { companyIds: null }).filter((s) => s.kind === 'RECORDED' && s.failed > 0).map((s) => NEWS_API.refreshText(s));
  ok(lines.length >= 1, 'fixture: a recorded refresh failure');
  ({ context, page } = await open(JSON.stringify(SEC), JSON.stringify(bad)));
  const warn = await page.$$eval('[data-news-warn] li', (l) => l.map((x) => x.textContent));
  ok(lines.every((x) => warn.includes(x)), 'the readers\' own refresh-failure lines are shown although the file is fresh');
  await invariants(page, L('refresh failed'));
  await context.close();
}

// Sign-in wiring (DC-109 login step): the real page with the real kis-private.js client over app-config.js. Google's sign-in
// files and the Worker are answered by the test (no real Google or Worker host is reached): GIS is a stub whose token client
// answers at once. At load and on the switch to 비공개 nothing leaves the page's origin; the first 로그인 click loads exactly
// the GIS style and script (no sign-in yet); the second opens the token client; only then is the Worker asked, with the
// Bearer header only. oauth2.googleapis.com is never asked (it is not in the CSP). Without app-config.js the zone stays
// LOCKED · SUPPLIER_NOT_CONFIGURED with no button.
const GIS_STUB = `window.google={accounts:{oauth2:{initTokenClient(o){return{requestAccessToken(){window.__gisAsked=(window.__gisAsked||0)+1;`
  + `setTimeout(()=>o.callback({access_token:['stub','sign','in'].join('-'),expires_in:3600,scope:'openid email'}),0);}};}}}};`;
/* P2 끝단 (12/20 지시 4, 합성): the page with the real #806 reader (loaded by this page since #807) over the real hookup and kis-private.js, a stand-in
   Google sign-in and a stand-in Worker. Nothing reaches the Worker before the sign-in; after it the flow runs on the reader. */
async function e2eWalk(browser, server, width) {
  phase = 'p2 e2e ' + width;
  const WORKER = 'https://private-investment-history.kco994553.' + 'workers' + '.dev', PRIV = 'priv' + 'ate-', L = (m) => `${width} p2 e2e: ${m}`;
  const KEY = 'NASDAQ:ABNB', DAY = require(path.join(ROOT, 'implementation/src/investment_system/product/web_app_scope/scope-public-live.js')).fromOfficial(O.PUB, {}).population.evaluation_day;
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: width < 1024, realReader: true }), page = await context.newPage();
  await page.addInitScript(trap);
  const seen = [], worker = [], errors = [];
  page.on('request', (r) => seen.push(r.url()));
  page.on('console', (m) => { if ((m.type() === 'error' && !notFound(m.text())) || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await context.route('https://accounts.google.com/**', (r) => {
    const u = r.request().url();
    if (u === 'https://accounts.google.com/gsi/style') return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
    if (u === 'https://accounts.google.com/gsi/client') return r.fulfill({ status: 200, contentType: 'text/javascript', body: GIS_STUB });
    return r.abort();
  });
  await context.route('https://oauth2.googleapis.com/**', (r) => r.abort());
  const cors = { 'access-control-allow-origin': server.origin, 'access-control-allow-headers': 'authorization', 'access-control-allow-methods': 'GET', 'cache-control': 'no-store' };
  const ok200 = (r, body) => r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  const err = (r, status, code) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: { code } }) });
  await context.route(WORKER + '/**', (r) => {
    const q = r.request(), u = new URL(q.url());
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors, body: '' });
    worker.push(u.pathname + u.search);
    const kind = u.pathname.split('/').pop(), co = u.searchParams.get('company');
    if (u.pathname === '/private/qgv') return ok200(r, { schema: PRIV + 'qgv/1', edition_day: DAY, price_source: 'BASELINE_20261111', price_source_since: null, publication: O.PUB });
    if (u.pathname === '/private/macro' && [360, 1440].includes(width)) {
      const evidence = JSON.parse(MACRO_TEXT);
      // A deliberately missing exact month between two available observations.
      const series = evidence.series[evidence.indicators[0].series[0]];
      series.obs = series.obs.filter(([ym]) => ym !== '2026-06');
      return ok200(r, {schema: PRIV + 'macro/1', edition_day: DAY, evidence, lights: {}});
    }
    // Synthetic industry supplied only at 412px. The same real join validates the full population and edition.
    if(width===412&&kind==='classification'){
      const rows=Object.keys(O.PUB.rows).filter(code=>!code.startsWith('TARGET:')).map(code=>code===KEY?
        [code,'INFORMATION_TECHNOLOGY','chips_components','assigned',null,null,null,false]:
        [code,null,null,'unclassified',null,null,null,false]);
      return ok200(r,{schema:PRIV+'classification/1',edition_day:DAY,classification:{
        schema:'screen-public-classification/1',data_kind:'OPERATING',publication_id:O.PUB.publication_id,
        evaluation_day:DAY,population_id:'operating',population_version:O.PUB.population.version,
        classification_version:'common-subindustry/3',country_dictionary_version:'edgar-countries/2',
        companies:{columns:['company_id','sector_id','industry_id','classification_status','incorporation_code','headquarters_code','reporting_form','country_tags_available'],rows}}});
    }
    if (kind === 'charts' && co === 'ABNB') return ok200(r, { schema: PRIV + 'charts/1', edition_day: DAY, key: 'ABNB', charts: FIN_FIX.payloadV2One(O.PUB.rows[KEY].cik) });
    if (kind === 'charts' && co) return err(r, 404, 'PRIVATE_COMPANY_NOT_FOUND');
    if (u.pathname.startsWith('/private/')) return err(r, 404, 'PRIVATE_NOT_READY');
    return err(r, 404, 'ROUTE_NOT_FOUND');
  });
  await O.routeOfficial(context);
  await context.route('**/' + MACRO_FILE + '*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: MACRO_TEXT }));
  // The operating filing list knows every operating company; the 19-company news set does not know this one.
  const OPKEYS = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:')).sort((a, b) => (b === KEY) - (a === KEY) || (a < b ? -1 : 1)), OPDOC = OP_FIX.payload(OPKEYS);
  // Exercise the signed-in failure and retry on mobile. Other widths start with a successful read.
  // Two distinct securities of the same issuer. Keep its first set of filings.
  const sibling = OPDOC.securities[2][0];
  OPDOC.issuers = OPDOC.issuers.filter(row => row[0] !== OPDOC.securities[2][1]);
  OPDOC.securities[2][1] = OPDOC.securities[0][1];
  let failList = width === 390;
  await context.route('**/' + OP_FIX.FILE + '*', (r) => failList ? r.fulfill({ status: 404, body: '' })
    : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OPDOC) }));
  await page.goto(server.base + 'app-scope.html');
  await page.locator('[data-gate]').waitFor();
  await page.waitForTimeout(300);
  same([worker.length, await page.evaluate(() => typeof (window.IS2Scope.live || {}).loadCompany)], [0, 'function'], L('the reader is installed; nothing asked of the Worker before the sign-in'));
  ok(!/두 번 누릅니다/.test(await page.$eval('[data-gate]', (e) => e.textContent)), L('the gate does not ask for two presses up front'));
  await page.click('[data-k=gate-login]');
  await page.locator('[data-band=private]').waitFor({ timeout: 10000 });
  ok(true, L('one press signs in: Google\'s file is loaded and the window opened within the same press'));
  const band = await page.$eval('[data-band]', (e) => e.textContent);
  ok(/2026-11-11 기준본 · KIS 공식 판 준비 중/.test(band) && band.includes('최신 가격 기준일과 다름') && band.includes(DAY), L('signed in: the official edition, its day and the 11/11 baseline source — ' + band.slice(0, 120)));
  ok(await page.$('[data-rank-table]') !== null, L('the official leaderboard is up'));
  // Real reader with local, synthetic responses. Keep the previous gate and end-of-session checks.
  await page.emulateMedia({colorScheme: 'dark'});
  await page.fill('[data-k=search]', 'a');
  same(await page.locator('[data-hit]').count(),7,L('V70 first seven search results'));
  ok(await page.locator('#sc-qres').evaluate(e=>e.clientWidth>=e.scrollWidth&&e.getBoundingClientRect().left>=0&&e.getBoundingClientRect().right<=innerWidth),L('search fits viewport'));
  await page.locator('[data-k=q-more]').click();
  same(await page.evaluate(()=>document.activeElement.dataset.k),'q-hit-7',L('focus first added result'));
  ok(await page.locator('[data-hit]').count() > 8, L('additional search results are reachable'));
  await page.keyboard.press('Escape');
  ok(await page.locator('#sc-qres').isHidden(), L('one Escape closes the results'));
  await page.fill('[data-k=search]','zzzz-no-such-issuer');
  same(await page.locator('.sc-hit-count [role=status]').innerText(),'검색 결과 0곳',L('empty result status'));
  await page.click('[data-k=q-close]');
  same(await page.locator('#sc-qres').isHidden(),true,L('close empty results'));
  await page.fill('[data-k=search]','');
  await page.keyboard.press('Escape');
  await page.click('[data-k=tab-prompts]');
  const query = page.locator('[data-k=pr-search]');
  await query.fill('zzzz-not-a-prompt');
  await page.locator('[data-prompt-empty]').waitFor();
  await query.fill('');
  await page.locator('[data-prompt-list]').waitFor();
  const domain = page.locator('[data-k^=pr-d-]:not([data-k=pr-d-all])').first();
  await domain.click();
  await domain.click();
  same(await page.locator('[data-k=pr-d-all]').getAttribute('aria-pressed'), 'true', L('domain tap twice resets'));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), L('dark prompt layout fits'));
  await page.click('[data-k=tab-leaderboard]');
  await page.locator('main[data-tab=leaderboard]').waitFor();
  await page.emulateMedia({colorScheme: 'light'});
  await page.fill('[data-k=search]', 'ABNB'); await page.locator(`[data-hit="${KEY}"]`).waitFor(); await page.click(`[data-hit="${KEY}"]`);
  await page.locator('[data-fin-values]').waitFor();
  same(await page.$eval('[data-fin-values]', (e) => e.textContent), 'FY2023 $800 · FY2024 $905 (정정됨) · FY2025 $1,000', L('company home: ① from the charts route through the reader'));
  if(width===412){
    await page.click('[data-k=value-open]');
    await page.click('[data-k=model-open]');
    const kind=page.locator('[data-k=model-kind]');
    same(await kind.inputValue(),'cycle',L('synthetic assigned semiconductor starts normalized DCF'));
    await kind.selectOption('bank');
    same(await kind.inputValue(),'bank',L('industry default never blocks manual selection'));
    await page.click('[data-k=model-auto]');
    same(await kind.inputValue(),'cycle',L('back to industry selection'));
    await page.click('[data-k=model-open]');
    await page.locator('[data-more=margin] > summary').click();
  }
  if(width===390){
    await page.click('[data-k=value-open]');
    await page.click('[data-k=model-open]');
    ok((await page.innerText('.sc-model70')).includes('자동 선택 보류'),L('no classification makes no automatic model claim'));
    const kind=page.locator('[data-k=model-kind]');
    await kind.selectOption('cycle');
    same(await page.inputValue('[data-k=model-rev]'),'0.001',L('FY revenue USD converted to millions'));
    await kind.selectOption('per');
    same(await page.inputValue('[data-k=model-eps]'),'1.5',L('positive split-adjusted issuer FY EPS'));
    await page.fill('[data-k=model-eps]','2.25');
    await kind.selectOption('peer');
    same(await page.inputValue('[data-k=model-eps]'),'2.25',L('manual EPS survives worksheet switch'));
    await page.click('[data-k=model-open]');
    await page.locator('[data-more=margin] > summary').click();
  }
  await page.click('[data-k=compare-pin]');
  if (failList) {
    await page.locator('[data-ev-failed]').waitFor();
    const brief = page.locator('[data-analysis=news]');
    await brief.filter({ hasText: '공시 확인 불가 (목록 읽기 실패) · 뉴스 범위 밖' }).waitFor({ timeout: 5000 });
    ok(!(await brief.textContent()).includes('아직 수집 범위 밖'), L('a failed read is not outside coverage'));
    failList = false;
    await page.click('[data-k=ev-retry]');
    await page.locator('[data-ev-count]').waitFor();
    same(await page.locator('[data-ev-failed]').count(), 0, L('retry clears the event error'));
  }
  const eligible = OPDOC.issuers[0][OPDOC.issuer_columns.indexOf('eligible_count')];
  await page.locator('[data-analysis=news]').filter({ hasText: '공시 ' + eligible + '건 (최근 90일) · 뉴스 범위 밖' }).waitFor();
  same(await page.locator('[data-ev]').count(), 5, L('the preview is limited to five events, independent of eligible_count'));
  for (const t of ['qgv', 'technical', 'macro', 'news']) {
    await page.click(`[data-k=tab-${t}]`);
    await page.waitForFunction((k) => (document.querySelector('.sc-tab-on') || {}).dataset?.k === 'tab-' + k, t);
    if (t === 'macro' && [360, 1440].includes(width)) {
      const status = page.locator('[data-obs-value]');
      await status.waitFor();
      ok((await status.innerText()).includes('2026-09') && (await status.innerText()).includes('-0.1'), L('monthly Treasury spread'));
      ok((await page.innerText('[data-card=obs-months]')).includes('경고 후보 · 역전 시작'),L('latest evidence only'));
      await page.click('[data-k=obs-back-3]');
      ok(!(await page.innerText('[data-card=obs-months]')).includes('경고 후보 · 역전 시작'),L('no backfill of present candidate'));
      ok((await status.innerText()).includes('2026-06') && (await status.innerText()).includes('관측 없음'), L('missing month stays empty'));
      await page.click('[data-k=obs-back-12]');
      ok((await status.innerText()).includes('2025-09'), L('exact prior-year month'));
      await page.selectOption('[data-k=obs-series]', '1');
      ok((await status.innerText()).includes('2026-08') && (await status.innerText()).includes('4.9'), L('independent series dates'));
      same(await page.locator('[data-card=obs-months] tbody tr').count(), 24, L('calendar table'));
      same(worker.filter(p=>p==='/private/macro').length, 1, L('no added requests when changing monthly series'));
      same(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,L('monthly observations fit'));
    }
  }
  for (let i = 0; i < 4; i++) await page.goBack();
  await page.waitForFunction(() => (document.querySelector('.sc-tab-on') || {}).dataset?.k === 'tab-leaderboard');
  await page.fill('[data-k=search]', 'A'); await page.waitForSelector('[data-hit]');
  const next = await page.$$eval('[data-hit]', (l, k) => (l.find((x) => x.dataset.hit !== k) || {}).dataset?.hit || null, KEY);
  await page.click(`[data-hit="${next}"]`);
  await page.waitForFunction(() => !/ABNB/.test([...document.querySelectorAll('.sc-crumbs li')].pop()?.textContent || 'ABNB'));
  await page.waitForFunction(() => document.querySelectorAll('[data-co-route]').length === 3 && [...document.querySelectorAll('[data-co-route]')].every((x) => x.textContent !== '읽는 중'));
  same(await page.$$eval('[data-fin-values]', (l) => l.length), 0, L('another company: no chart of the first one'));
  ok(await page.locator('[data-pair-grid] td').evaluateAll(nodes => nodes.some(td => /[0-9]/.test(td.textContent))), L('numeric scores in the comparison'));
  await page.locator('[data-k=compare-clear]').click();
  same(await page.locator('[data-k=compare-clear]').count(), 0, L('company comparison closes'));
  const asked = worker.filter((p) => p.startsWith('/private/'));
  same([asked.filter((p) => p === '/private/qgv').length, asked.filter((p) => p === '/private/charts?company=ABNB').length], [1, 1], L('the edition and ABNB\'s charts asked once each — ' + asked.join(' ')));
  const off = seen.filter((u) => !u.startsWith(server.origin + '/') && !u.startsWith(WORKER) && !u.startsWith('https://accounts.google.com/'));
  same(off, [], L('no request off the site but the Worker and the sign-in'));
  // Live review 12/23: what the signed-in screens say when a supply is missing.
  await page.fill('[data-k=search]', 'ABNB'); await page.click(`[data-hit="${KEY}"]`);
  await page.waitForFunction(() => { const e = document.querySelector('[data-analysis=news]'); return !!e && /ABNB/.test([...document.querySelectorAll('.sc-crumbs li')].pop()?.textContent || '') && !e.textContent.includes('읽는 중'); });
  const line = await page.$eval('[data-analysis=news]', (e) => e.textContent), shown = await page.$$eval('[data-ev]', (l) => l.length);
  ok(shown === 5 && line.includes('공시 ' + eligible + '건 (최근 90일)') && line.includes('뉴스 범위 밖') && !line.includes('아직 수집 범위 밖'), L('company home: the news line counts the filings shown on the same page — ' + shown + ' / ' + line));
  await page.click('[data-k=tab-qgv]');
  await page.locator('[data-detail-count]').waitFor();
  const un = await page.$$eval('[data-detail-unpublished]', (l) => l.map((e) => [e.dataset.detailUnpublished, e.textContent]));
  ok(un.length === 1 && Number(un[0][0]) > 0 && un[0][1].includes('원지표 파일 게시 전'), L('QGV: why the raw metrics are NA is said once in plain sight — ' + JSON.stringify(un)));
  await page.click('[data-k=tab-technical]');
  await page.waitForFunction(() => (document.querySelector('.sc-tech-head') || {}).textContent?.startsWith('가격을 읽지 못했습니다'));
  same(await page.$eval('[data-card=tech]', (c) => [(c.textContent.match(/가격을 읽지 못했습니다/g) || []).length, [...c.querySelectorAll('[data-tech-row] .sc-tech-val')].every((e) => e.textContent === '\u2014')]), [1, true], L('technical: the price failure said once, a dash in the rows'));
  await page.click('[data-k=tab-portfolio]');
  await page.waitForFunction(() => (document.querySelector('.sc-tab-on') || {}).dataset?.k === 'tab-portfolio');
  const pf = await page.$eval('#scope-app', (e) => e.textContent);
  ok(!/예시|0단계|뼈대/.test(pf) && pf.includes('보유가 없다는 뜻이 아닙니다'), L('portfolio: a signed-in screen is not called an example, and an empty tab is not 보유 없음'));
  await page.click('[data-k=tab-leaderboard]');
  const edge = await page.evaluate(() => { const x = (q) => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().left) : null; }; return [x('.sc-search'), x('.sc-tabs'),x('.sc-menu70'),x('.sc-zone-label70'),document.querySelectorAll('.sc-zone').length]; });
  if (width >= 1024) { await page.click('.sc-crumbs li:first-child button'); await page.locator('[data-k=f-holdings]').waitFor(); ok(/연결 전/.test(await page.$eval('[data-k=f-holdings]', (e) => e.textContent)) && !/예시 자료/.test(await page.$eval('[data-filter=side]', (e) => e.textContent)), L('the filter does not call a signed-in list an example')); }
  if (width < 1024) same([edge[2]+5,edge[2]<edge[3] && edge[3]<edge[0],edge[4]], [edge[1],true,0], L('V70: menu aligned with tabs, status before search, no zone switch'));
  same(await page.$eval('[data-k=priv-logout]', (e) => e.textContent), '로그아웃', L('the sign-out button has one name'));
  if (width === 360 || width === 1440) {
    await page.click('[data-k=tab-portfolio]');
    const field = k => page.locator('[data-k="' + k + '"]');
    await field('pf-code').fill(KEY.split(':')[1]);
    await field('pf-weight').fill('60');
    await field('pf-apply').click();
    await field('pf-code').fill(sibling.split(':')[1]);
    await field('pf-weight').fill('41');
    await field('pf-apply').click();
    same(await page.locator('[data-k^=pf-remove-]').count(), 1, L('allocation over 100% refused'));
    await field('allocation-files').click();
    const json = data => ({name:'user.txt',mimeType:'text/plain',buffer:Buffer.from(JSON.stringify(data))});
    const doc = {schema:'personal-allocation/1',subject:null,rows:[[sibling,4001]]};
    await field('allocation-read').setInputFiles(json(doc));
    await field('allocation-import').click();
    same(await page.locator('[data-k^=pf-remove-]').count(),1,L('import respects total weight'));
    const [download]=await Promise.all([page.waitForEvent('download'),field('allocation-export').click()]);
    const storedWeights=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
    same(storedWeights,{...doc,rows:[[KEY,6000]]},L('weight file only has personal basis points'));
    await field('allocation-read').setInputFiles(json({...doc,rows:[[sibling,1000],[sibling,500]]}));
    await page.getByText(/가져올 수 없습니다. 파일 종류/).waitFor();
    same(await field('allocation-import').count(),0,L('duplicate import refused'));
    await field('allocation-read').setInputFiles(json({...doc,rows:[[sibling,4000]]}));
    await field('allocation-import').click();
    same(await page.locator('[data-k^=pf-remove-]').count(),2,L('apply compatible weight with confirmation'));
    await field('pf-remove-1').click();
    await field('pf-remove-0').click();
    same(await page.locator('[data-k^=pf-remove-]').count(), 0, L('remove assumed weight'));
    await page.click('[data-k=tab-leaderboard]');
    await page.locator('main[data-tab=leaderboard]').waitFor();
  }
  // Visit both share classes, including the non-representative one. Check the actual return destination.
  for (const id of [KEY, sibling]) {
    const ticker = id.split(':')[1];
    await page.fill('[data-k=search]', ticker);
    await page.locator(`[data-hit="${id}"]`).click();
    await page.locator('.sc-crumbs li:last-child').filter({ hasText: ticker }).waitFor();
    await page.click('[data-k=tab-news]');
    const back = page.locator('[data-op-list] [data-k^=op-co-]').first();
    await back.waitFor();
    same(await back.getAttribute('data-k'), 'op-co-' + id, L('filing opens the selected security'));
    await back.click();
    await page.click('[data-k=tab-leaderboard]');
    await page.locator('[data-analysis=news]').waitFor();
    ok((await page.locator('.sc-crumbs li:last-child').textContent()).includes(ticker), L('back to the same share class'));
  }
  if (width === 360) {
    await page.click('[data-k=co-memo]');
    same(await page.evaluate(()=>document.activeElement.dataset.k),'assume-note',L('memo focus'));
    await page.click('[data-k=co-history]');
    ok(await page.evaluate(()=>document.activeElement.matches('.sc-history70')),L('history focus'));
    await page.click('[data-k=model-open]');
    const put = (k,v)=>page.fill('[data-k=model-'+k+']',String(v));
    for(const [k,v] of Object.entries({cf:100,net:0,shares:10,wacc:10,growth:0,g:0,stability:30,leverage:4}))await put(k,v);
    ok((await page.innerText('[data-k=case-1]')).includes('$100'),L('perpetual constant CF'));
    await page.click('[data-k=case-1]');
    same(await page.inputValue('[data-k=assume-fair]'),'100.00',L('apply base case'));
    await page.click('[data-k=model-goal]');
    same(await page.inputValue('[data-k=assume-target]'),'25',L('two model risk flags'));
    ok((await page.innerText('[data-k=value-open]')).includes('$100'),L('saved value in company summary'));
    await page.fill('[data-k=assume-why]','원문 유지');
    await page.click('[data-k=stance-1]');
    await page.click('[data-k=stance-2]');
    same(await page.inputValue('[data-k=assume-why]'),'[추가 검토]\n원문 유지',L('stance preserves free text'));
    await page.click('[data-k=assume-save]');
    ok((await page.locator('.sc-history70 + div details').first().textContent()).includes('재검토가 $75.00'),L('saved threshold'));
    await page.click('[data-k=judgment-files]');
    const [noteFile]=await Promise.all([page.waitForEvent('download'),page.click('[data-k=judgment-export]')]);
    const exported=JSON.parse(fs.readFileSync(await noteFile.path(),'utf8'));
    same([exported.rows[0].fair,exported.rows[0].target,exported.rows[0].assume,exported.rows[0].source],['','25',undefined,undefined],L('no automatic valuation or feed in personal notes'));
    const upload = obj => page.locator('[data-k=judgment-read]').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from(JSON.stringify(obj))});
    await upload({...exported,subject:'wrong'});
    await page.getByText(/가져올 수 없습니다. 파일 종류/).waitFor();
    same(await page.locator('[data-k=judgment-import]').count(),0,L('other security file denied'));
    exported.rows[0].note='TEST-ONE';
    await upload(exported);
    await page.click('[data-k=judgment-import]');
    same(await page.locator('.sc-history70 + div details').count(),2,L('note appended'));
    const comparison70=page.locator('.sc-judgment70 table');
    same(await comparison70.locator('tbody tr').nth(0).locator('td').allTextContents(),['—','$100.00','—'],L('no invented valuation for imported notes'));
    same(await comparison70.locator('tbody tr').nth(2).locator('td').nth(1).textContent(),'$75.00',L('review threshold from recorded inputs'));
    await page.selectOption('[data-k=judgment-from]','0');
    same(await comparison70.count(),0,L('same judgment cannot be compared'));
    await page.selectOption('[data-k=judgment-to]','1');
    same(await comparison70.locator('tbody tr').nth(1).locator('td').last().textContent(),'0.0%p',L('target margin in percentage points'));
    same(await page.inputValue('[data-k=assume-fair]'),'100.00',L('comparison leaves draft intact'));

    await upload(exported);await page.click('[data-k=judgment-import]');
    same(await page.locator('.sc-history70 + div details').count(),2,L('same note not duplicated'));
    await page.click('[data-k=judgment-files]');
    await page.click('[data-k=judgment-files]');
    await upload({...exported,rows:Array.from({length:500},(_,i)=>({...exported.rows[0],note:'TEST-LIMIT-'+i}))});
    await page.click('[data-k=judgment-import]');
    same(await page.locator('.sc-history70 + div details').count(),2,L('atomic cumulative limit'));
    await page.click('[data-k=judgment-files]');

    await put('g',9);
    same(await page.locator('[data-k=case-1]').count(),0,L('reject discount equal to terminal growth'));
    await page.selectOption('[data-k=model-kind]','cycle');
    ok((await page.innerText('.sc-cases70')).includes('한 경기 주기 전체 포함 확인'),L('cyclic valuation needs full business cycle'));
    await page.selectOption('[data-k=model-kind]','per');
    await put('eps',2);
    await put('months',Array(35).fill(10).join(','));
    same(await page.locator('[data-k=case-0]').count(),0,L('35 months held'));
    await put('months',Array(36).fill(10).join(','));
    ok((await page.innerText('[data-k=case-0]')).includes('$20'),L('36 months comparable'));
    await page.click('.sc-history70 + div details:first-child summary');
    await page.click('[data-k=assume-use-0]');
    same(await page.inputValue('[data-k=model-kind]'),'dcf',L('restore earlier valuation method'));
    same(await page.inputValue('[data-k=model-g]'),'0',L('restore earlier terminal growth'));
    await page.click('[data-k=model-open]');
    const target = page.locator('[data-k=assume-target]');
    await page.click('[data-k=assume-pick-20]');
    same(await target.inputValue(), '20', L('margin preset'));
    await page.click('[data-k=assume-pick-20]');
    same(await target.inputValue(), '', L('same preset clears'));
    await page.click('[data-k=tab-macro]');
    await page.locator('[data-k=rows-phase]').click();
    await page.click('[data-k=rot-back-3]');
    same(await page.getAttribute('[data-k=rot-back-3]', 'aria-pressed'), 'true', L('change rotation month'));
    await page.click('[data-k=ec-v-direction]');
    ok(await page.locator('.sc-wave70').isVisible(), L('market wave mode'));
    await page.click('[data-k=tab-news]');
    const fold = page.locator('[data-card=news] details').first();
    await fold.locator('summary').first().click();
    ok(await fold.locator('.sc-wave70').isVisible(), L('expand the macro summary in news'));
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), L('no horizontal overflow'));
  }
  // Sign-out: the page drops everything and starts at the sign-in card again.
  const out = await page.$('[data-k=priv-logout]');
  if (out) { await page.click('[data-k=priv-logout]'); await page.locator('[data-gate]').waitFor({ timeout: 10000 }); same(await page.$$eval('[data-ram-price], [data-rank-table], [data-fin-values]', (l) => l.length), 0, L('signed out: nothing of the session left')); }
  else ok(false, L('a sign-out button in the signed-in screen'));
  same(errors, [], L('no console or page error'));
  await context.close();
}
/* The company home's news line against every state of the operating filing list (Codex on #812, 7989801041): the count is the
   roster's own number, a list that cannot answer is 확인 불가 with its reason, and 범위 밖 is said only when the list was read and
   does not hold the company. The place of the company in the synthetic roster picks its state (operating_disclosures_fixture). */
async function newsLineWalk(browser, server) {
  phase = 'news line';
  const KEY = 'NASDAQ:ABNB', rest = Object.keys(O.PUB.rows).filter((k) => !k.startsWith('TARGET:') && k !== KEY).sort(), at = (i) => [...rest.slice(0, i), KEY, ...rest.slice(i)];
  const N = (i) => OP_FIX.payload(at(i)).issuers.find((r) => r[0] === String(900000 + i).padStart(10, '0'))[4];
  const cases = [['live', at(0), `공시 ${N(0)}건 (최근 90일) · 뉴스 범위 밖`], ['late', at(1), `공시 ${N(1)}건 (최근 90일 · 수령 지연) · 뉴스 범위 밖`], ['none filed', at(2), '공시 0건 (최근 90일) · 뉴스 범위 밖'],
    ['not received', at(3), '공시 확인 불가 (아직 수령 전) · 뉴스 범위 밖'], ['no issuer link', at(4), '공시 확인 불가 (발행사 연결 전) · 뉴스 범위 밖'], ['source failed', at(5), '공시 확인 불가 (원천 읽기 실패) · 뉴스 범위 밖'],
    ['list 404', null, '공시 확인 불가 (목록 읽기 실패) · 뉴스 범위 밖'], ['outside the list', rest, '이 기업은 아직 수집 범위 밖입니다 · 소식이 없다는 뜻이 아닙니다']];
  for (const [name, keys, want] of cases) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage();
    await O.routeOfficial(context);
    await context.route('**/' + OP_FIX.FILE + '*', (r) => keys ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OP_FIX.payload(keys)) }) : r.fulfill({ status: 404, body: '' }));
    await page.goto(server.base + 'app-scope.html');
    await page.locator('[data-band=live]').waitFor();
    await page.fill('[data-k=search]', 'ABNB'); await page.click(`[data-hit="${KEY}"]`);
    await page.waitForFunction(() => { const e = document.querySelector('[data-analysis=news]'); return !!e && !e.textContent.includes('읽는 중'); });
    const got = await page.$eval('[data-analysis=news]', (e) => e.textContent);
    ok(got.includes(want), `news line (${name}): ${want} — ${got}`);
    same(await page.$$eval('[data-ev-failed]', (l) => l.length), keys ? 0 : 1, `news line (${name}): the event list agrees on a failed read`);
    if (name === 'no issuer link') same(await page.getAttribute('[data-ev-unknown]', 'data-ev-unknown'), 'UNAVAILABLE', 'unlinked issuer is unknown');
    if (name === 'none filed') same(await page.locator('[data-ev-empty]').count(), 1, 'a successful zero is empty');
    await context.close();
  }
}
/* The one-press sign-in keeps the second press as the fallback: when the browser no longer counts the press (userActivation) no
   window is asked for, and when it holds the window back the button asks again. Stand-in sign-in; the Worker is never reached. */
async function pressWalk(browser, server, width) {
  phase = 'p2 one press';
  for (const mode of ['stale', 'blocked']) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 1024, realReader: true }), page = await context.newPage(), L = (m) => `${width} one press (${mode}): ${m}`;
    if (mode === 'stale') await page.addInitScript(() => { let n = 0; Object.defineProperty(navigator, 'userActivation', { get: () => ({ isActive: window.__gisLoaded !== true || window.__second === true, hasBeenActive: ++n > 0 }) }); });
    await context.route('https://accounts.google.com/**', (r) => r.request().url().endsWith('/gsi/client') ? r.fulfill({ status: 200, contentType: 'text/javascript',
      body: `window.__gisLoaded=true;window.google={accounts:{oauth2:{initTokenClient(o){return{requestAccessToken(){window.__gisAsked=(window.__gisAsked||0)+1;setTimeout(()=>o.error_callback({type:'popup_failed_to_open'}),0);}};}}}};` }) : r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await context.route(/workers/, (r) => r.abort());
    await page.goto(server.base + 'app-scope.html');
    await page.click('[data-k=gate-login]');
    await page.locator('[data-priv-login=LOGIN_READY]').waitFor({ timeout: 10000 });
    same([await page.evaluate(() => window.__gisAsked || 0), await page.$eval('[data-k=gate-login]', (b) => b.textContent)], [mode === 'stale' ? 0 : 1, '구글 로그인 창 열기'], L('the button asks for the second press'));
    await page.evaluate(() => { window.__second = true; });
    await page.click('[data-k=gate-login]');
    await page.waitForFunction((n) => window.__gisAsked === n, mode === 'stale' ? 1 : 2);
    ok(true, L('the second press asks for the window once'));
    await context.close();
  }
}
async function loginWalk(browser, server) {
  const WORKER = 'https://private-investment-history.kco994553.' + 'workers' + '.dev';
  const SECTIONS = ['operating_pack', 'market_snapshot', 'valuation_rows', 'stat_radar', 'peer_comparisons', 'quotes', 'technical_indicators', 'pattern_rows', 'holdings'];
  const open = async (config = true) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), page = await context.newPage();
    await page.addInitScript(trap);
    const seen = [], worker = [], errors = [];
    page.on('request', (r) => seen.push(r.url()));
    page.on('console', (m) => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await context.route('https://accounts.google.com/**', (r) => {
      const u = r.request().url();
      if (u === 'https://accounts.google.com/gsi/style') return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
      if (u === 'https://accounts.google.com/gsi/client') return r.fulfill({ status: 200, contentType: 'text/javascript', body: GIS_STUB });
      return r.abort();
    });
    const cors = { 'access-control-allow-origin': server.origin, 'access-control-allow-headers': 'authorization', 'access-control-allow-methods': 'GET' };
    await context.route(WORKER + '/**', (r) => {
      const q = r.request();
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors, body: '' });
      worker.push([q.method(), new URL(q.url()).pathname, /^Bearer \S+$/.test(q.headers().authorization || ''), q.headers().cookie || null]);
      return r.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: { code: 'ROUTE_NOT_FOUND' } }) });
    });
    await context.route('https://oauth2.googleapis.com/**', (r) => r.abort());
    if (!config) await context.route('**/app-config.js*', (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: '' }));
    await O.routeOfficial(context);
    await page.goto(server.base + 'app-scope.html');
    await page.waitForSelector('[data-rank-table]');
    return { context, page, seen, worker, errors };
  };
  const off = (seen) => seen.filter((u) => !u.startsWith(server.origin + '/'));
  const states = (page) => page.$$eval('[data-priv-section]', (l) => l.map((r) => r.dataset.privState));

  phase = 'login: configured';
  const a = await open();
  await a.page.waitForTimeout(300);
  same(off(a.seen), [], 'login: zero off-site requests at load (no Google, no Worker)');
  same(await a.page.evaluate(() => [!!window.InvestmentAppConfig, !!window.google, document.querySelectorAll('script[src^="https:"], link[href^="https:"]').length]), [true, false, 0],
    'login: the config is read by name; Google sign-in is not loaded at load');
  await a.page.click('[data-k=zone-private]');
  await a.page.waitForFunction(() => document.querySelectorAll('[data-priv-section][data-priv-state=NOT_SIGNED_IN]').length === 9);
  await a.page.waitForTimeout(300);
  same([off(a.seen), a.worker], [[], []], 'login: 비공개 without a click asks nobody');
  same(await a.page.$$eval('[data-k=priv-login]', (l) => l.map((x) => x.textContent)), ['로그인'], 'login: 로그인 is offered');
  ok((await a.page.$eval('[data-priv-login-how]', (e) => e.textContent)).startsWith('두 번 누릅니다'), 'login ②: the two presses are explained before the first one');
  // First click: the GIS style, then its script, both from accounts.google.com; no sign-in, no Worker.
  await a.page.click('[data-k=priv-login]');
  await a.page.locator('[data-priv-login=LOGIN_READY]').waitFor();
  same(await a.page.evaluate(() => [document.querySelector('[data-k=priv-login]').textContent, document.querySelector('[data-priv-login]').textContent]),
    ['구글 로그인 창 열기', '준비 끝 · 「구글 로그인 창 열기」를 누르면 로그인 창이 열립니다'], 'login ②: after the first press the button names the next step; the note is plain words without a reason code');
  same(await a.page.$eval('[data-priv-login-how]', (e) => [e.dataset.privLoginHow, e.textContent]), ['one', '누르면 구글 로그인 창이 열립니다 · 자동 로그인은 없습니다'], 'login ②: once the sign-in files are there the hint says one press');
  same(off(a.seen), ['https://accounts.google.com/gsi/style', 'https://accounts.google.com/gsi/client'], 'login: the first click loads only the GIS style and script');
  same([a.worker, await a.page.evaluate(() => [window.__gisAsked || 0, !!window.google.accounts.oauth2, document.querySelectorAll('#googleidentityservice_button_styles').length])], [[], [0, true, 1]],
    'login: GIS is ready, nobody signed in, the Worker not asked');
  same(await states(a.page), SECTIONS.map(() => 'NOT_SIGNED_IN'), 'login: still 로그인 필요 after the first click');
  // Second click: the token client; then the sections are read from the Worker (here: the route answers ROUTE_NOT_FOUND).
  await a.page.click('[data-k=priv-login]');
  await a.page.locator('[data-priv-strip]').waitFor({ timeout: 5000 });
  for (let i = 0; i < 50 && a.worker.length === 0; i++) await a.page.waitForTimeout(100);
  same(await a.page.evaluate(() => window.__gisAsked), 1, 'login: the second click opens the token client once');
  await a.page.click('[data-k=priv-board]');
  await a.page.waitForFunction(() => document.querySelectorAll('[data-priv-section][data-priv-state=FAILED]').length >= 1, null, { timeout: 5000 });
  ok(a.worker.length >= 1 && a.worker.every(([m, p, bearer, cookie]) => m === 'GET' && p.startsWith('/') && bearer && cookie === null), 'login: after the sign-in the Worker is asked with the Bearer header only (GET, no cookie)');
  same(off(a.seen).filter((u) => !u.startsWith(WORKER + '/')), ['https://accounts.google.com/gsi/style', 'https://accounts.google.com/gsi/client'], 'login: no other host (no oauth2.googleapis.com)');
  // 연결 끊기 in the same tab (Codex #762): the sign-in files are still loaded, so one press opens the window; the button and
  // the hint say that, and the press does exactly that.
  await a.page.click('[data-k=priv-logout]');
  await a.page.locator('[data-k=priv-login]').waitFor();
  same(await a.page.evaluate(() => [document.querySelector('[data-k=priv-login]').textContent, document.querySelector('[data-priv-login-how]').dataset.privLoginHow, document.querySelectorAll('[data-ram-price]').length]),
    ['구글 로그인 창 열기', 'one', 0], 'login ②: after 연결 끊기 the button and the hint say one press; no private value is left');
  await a.page.click('[data-k=priv-login]');
  await a.page.waitForFunction(() => window.__gisAsked === 2, null, { timeout: 5000 });
  ok(true, 'login ②: that one press opens the sign-in window (second request in this tab)');
  same(await a.page.evaluate(() => [window.__csp, window.__storage]), [0, 0], 'login: no CSP violation, no storage touch');
  same(a.errors.filter((t) => !notFound(t)), [], 'login: no console or page error');
  await a.context.close();

  phase = 'login: no config';
  const b = await open(false);
  await b.page.click('[data-k=zone-private]');
  await b.page.waitForFunction(() => document.querySelectorAll('[data-priv-section][data-priv-state=LOCKED]').length === 9);
  same([await b.page.$eval('[data-priv-common]', (e) => e.dataset.privCommon), await b.page.$$eval('[data-k=priv-login], [data-k=priv-logout], [data-k=priv-reload]', (l) => l.length)],
    ['SUPPLIER_NOT_CONFIGURED', 0], 'login: without app-config.js every section is LOCKED · SUPPLIER_NOT_CONFIGURED and no button');
  await b.page.waitForTimeout(300);
  same([off(b.seen), b.worker], [[], []], 'login: no config, no request off the site');
  await b.context.close();
}

(async () => {
  const out = buildPages();
  const server = await site.start({ out });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
  // P2 (#807): the page now loads the real private reader. The walks written for the reader-less page and the stand-in reader
  // (everything but e2eWalk) get the reader file as an empty script, which is also the page's state when the owner client
  // cannot be made; e2eWalk opens its contexts with { realReader: true } and runs the real file.
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (opts = {}) => {
    const { realReader, ...rest } = opts, c = await newContext(rest);
    if (!realReader) await c.route('**/scope-part-private-live.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
    return c;
  };
  try {
    for (const [w, h] of [[390, 844], [1440, 1000]]) await walk(browser, server, w, h);
    await narrowPager(browser, server);
    await privateZone(browser, server);
    await loginWalk(browser, server);
    await newsLineWalk(browser, server);
    await privateDetail(browser, server);
    await rosterPin(browser, server);
    await axesWalk(browser, server);
    await relWalk(browser, server);
    await judgeWalk(browser, server);
    await mwWalk(browser, server);
    await qcWalk(browser, server);
    await ecWalk(browser, server);
    await qgvCmpWalk(browser, server);
    await classWalk(browser, server);
    await mobileHeaderWalk(browser, server);
    await privOnlyWalk(browser, server);
    await flowWalk(browser, server);
    await stateWalk(browser, server);
    for (const w of [360, 390, 412, 768, 1440]) {
      await pressWalk(browser, server, w);
      await e2eWalk(browser, server, w);
    }
    await uxWalk(browser, server);
    await chWalk(browser, server);
    await finWalk(browser, server);
    for (const [w, h] of [[390, 844], [1440, 1000]]) await liveWalk(browser, server, w, h);
    for (const [w, h] of [[390, 844], [1440, 1000]]) await newsEdges(browser, server, w, h);
    for (const [w, h] of [[390, 844], [1440, 1000]]) await lightsEdges(browser, server, w, h);
    phase = '320';
    const ctx = await browser.newContext({ viewport: { width: 320, height: 700 } }), page = await ctx.newPage();
    await page.addInitScript(trap);
    await O.routeOfficial(ctx);
    await page.goto(server.base + 'app-scope.html');
    await page.locator('[data-band=live]').waitFor();
    await page.locator('[data-card=big]').waitFor();
    await invariants(page, '320 market');
    await ctx.close();
    // A finger device at PC width keeps 44 px targets; the filter card then stays one column.
    phase = '1440 touch';
    const tctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, hasTouch: true }), tp = await tctx.newPage();
    await tp.addInitScript(trap);
    await O.routeOfficial(tctx);
    await tp.goto(server.base + 'app-scope.html');
    await tp.locator('[data-band=live]').waitFor();
    same(await tp.evaluate(() => matchMedia('(pointer: fine)').matches), false, '1440 touch: coarse pointer');
    await tp.locator('[data-filter=side]').waitFor();
    await invariants(tp, '1440 touch market');
    // ★ and a recent search survive a reload on the same device, and a script's click (not a trusted gesture) stores nothing.
    phase = 'device store';
    const FK = 'investment.web.v1.company-favorites', RK = 'investment.web.v1.recent-search';
    const keys = () => tp.evaluate(([f, r]) => [JSON.parse(Storage.prototype.getItem.call(localStorage, f) || '[]'), JSON.parse(Storage.prototype.getItem.call(localStorage, r) || '[]')], [FK, RK]);
    await tp.fill('[data-k=search]', 'a'); await tp.locator('[data-k=q-hit-0]').click(); await tp.locator('[data-card=company]').waitFor();
    const rec = (await keys())[1];
    same([rec.length, (await keys())[0]], [1, []], 'a search result opened by a real click is one recent search');
    await tp.fill('[data-k=search]', 'b'); const second = await tp.$eval('#sc-qres [data-hit]', (b) => 'COMPANY:' + b.dataset.hit);
    await tp.press('[data-k=search]', 'Enter'); await tp.waitForFunction((k) => decodeURIComponent(location.hash).endsWith(k.slice(8)), second);
    same((await keys())[1].slice(0, 1), [second], 'Enter in the search box opens the first result and stores it as a recent search (the key press is the gesture)');
    await tp.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(!!document.querySelector('[data-card=company] [data-k=fav]'))))));
    same(await tp.evaluate(() => [document.querySelector('#sc-qres').hidden, document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k || null : null]), [true, null], 'after a company is chosen the result list is closed and the box no longer has the focus (☆ is not covered)');
    await tp.fill('[data-k=search]', 'a'); await tp.locator('[data-k=q-hit-0]').click(); await tp.waitForFunction((k) => decodeURIComponent(location.hash).endsWith(k.slice(8)), rec[0]);
    await tp.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(!!document.querySelector('[data-card=company] [data-k=fav]'))))));
    await tp.evaluate(() => document.querySelector('[data-k=fav]').click());
    same([await tp.$eval('[data-k=fav]', (b) => [b.dataset.fav, b.dataset.stored]), (await keys())[0]], [['true', 'false'], []], "a script's click is not a gesture: ★ for this visit only, nothing stored, and the button says so");
    await tp.reload(); await tp.locator('[data-card=company]').waitFor();
    same(await tp.$eval('[data-k=fav]', (b) => b.dataset.fav), 'false', 'the unsaved ★ is gone after a reload');
    await tp.click('[data-k=fav]');
    await tp.reload(); await tp.locator('[data-card=company]').waitFor();
    same([await tp.$eval('[data-k=fav]', (b) => [b.dataset.fav, b.dataset.stored]), (await keys())[0], (await keys())[1].slice(0, 1), await tp.evaluate(() => [Object.keys(localStorage).length, sessionStorage.length, window.__storage])],
      [['true', 'true'], rec, rec, [2, 0, 0]], 'a real click stores ★; it and the recent search are still there after a reload; nothing else is stored');
    // ★ 즐겨찾기만 in the filter, and the locked technical lists (지표 | 패턴).
    await tp.click('[data-k=crumb-0]'); await tp.locator('[data-filter=side]').waitFor();
    same(await tp.$eval('[data-k=f-favorite]', (b) => b.textContent), '★ 즐겨찾기만 1', 'filter: the ★ chip counts this scope');
    await tp.click('[data-k=f-favorite]');
    ok(/^충족 1 \/ 평가 가능 \d+ \/ 전체 \d+$/.test(await tp.$eval('[data-filter=side] [data-counts]', (e) => e.textContent)), 'filter: ★ 즐겨찾기만 keeps the one starred company');
    same(await tp.$$eval('[data-rank-table] tbody tr', (l) => l.length), 1, 'the table shows the starred company only');
    await tp.click('[data-k=f-favorite]');
    const locked = async () => tp.$$eval('[data-group=technical] [data-off]', (l) => [l.length, l.every((b) => b.disabled)]);
    const ind = await locked(); await tp.click('[data-k=f-tech-pat]'); const pat = await locked();
    same([ind, pat, await tp.$$eval('[data-tech-locked=pat] .sc-sub-title', (l) => l.map((x) => x.textContent))], [[11, true], [18, true], ['구간', '돌파·이탈', '반전', '지속', '캔들']], 'technical filter: 지표 11 and 패턴 18 listed, all locked in the public zone');
    await tctx.close();
    // 기업 QGV 상세 · 원지표 (Codex part C, published as scope-part-qgv-detail.js): the publication pins the SEC factor file by
    // hash, so this phase serves a synthetic SEC file and a publication whose pin is that file's hash (the part's own test does
    // the same). The default fixture's pin matches no file: that path is checked first.
    for (const [w, hgt] of [[390, 844], [1440, 1000]]) {
      phase = `${w} qgv detail`;
      const crypto = require('node:crypto'), impl = path.join(__dirname, '..');
      const template = JSON.parse(fs.readFileSync(path.join(impl, 'tests/fixtures/sec_qgv2_vectors_v1.json'), 'utf8')).base;
      const codes = JSON.parse(fs.readFileSync(path.join(impl, 'src/investment_system/universe/universe_codes_v1.json'), 'utf8'));
      const SEC_API = require(path.join(impl, 'src/investment_system/product/web_assets/sec-qgv2.js'));
      const secBody = JSON.stringify({ ...template, records: Object.fromEntries(codes.map((c) => [c, template.records[c] ?? SEC_API.emptyRecord()])) });
      const pinned = JSON.parse(O.PUB_TEXT); pinned.inputs[0].sha256 = crypto.createHash('sha256').update(secBody).digest('hex');
      const KEY = 'NASDAQ:ABNB', FIN = 'NASDAQ:AEP', raw = JSON.parse(secBody).records[KEY].metrics;
      const dctx = await browser.newContext({ viewport: { width: w, height: hgt }, hasTouch: w < 1024 }), dp = await dctx.newPage();
      await dp.addInitScript(trap);
      let secAsked = 0, officialAsked = 0, secBodyNow = '{"not":"the pinned file"}';
      await dctx.route('**/qgv-official.json*', (r) => { officialAsked++; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(pinned) }); });
      await dctx.route('**/sec-qgv2-official.json*', (r) => { secAsked++; return r.fulfill({ status: 200, contentType: 'application/json', body: secBodyNow }); });
      const openDetail = async (key) => { await dp.goto(server.base + 'app-scope.html'); await dp.locator('[data-band=live]').waitFor(); await dp.fill('[data-k=search]', key.split(':')[1]); await dp.locator(`[data-hit="${key}"]`).click(); await dp.locator('[data-card=company]').waitFor(); await dp.click('[data-k=tab-qgv]'); await dp.locator('[data-card=qgv-detail] [data-detail-factor]').first().waitFor(); };
      // 1) A file that is not the pinned one: scores stay, raw values are refused with the reason.
      await openDetail(KEY);
      same([await dp.$$eval('[data-card=qgv-detail] [data-detail-factor]', (l) => l.length), await dp.$$eval('[data-metric-role=FACTOR_INPUT] .sc-qd-val b', (l) => l.length),
        await dp.$eval('[data-detail-metric=roic] .sc-na', (b) => b.title), await dp.$eval('[data-detail-factor=q_profitability] .sc-qd-score b', (b) => b.textContent)],
        [16, 0, '점수를 낸 판의 원지표 파일이 아직 게시되지 않음 · 다음 공식 게시부터 보임', String(Number(pinned.rows[KEY].factors.q_profitability.score.toFixed ? pinned.rows[KEY].factors.q_profitability.score : Number(pinned.rows[KEY].factors.q_profitability.score)))].map((x, i) => i === 3 ? (Number.isInteger(Number(x)) ? String(Number(x)) : Number(x).toFixed(1)) : x),
        `${w}: a SEC file other than the pinned one shows the published scores and no raw value`);
      // 2) The pinned file: every raw metric of the company, read once, the publication not asked again.
      secBodyNow = secBody; secAsked = 0; officialAsked = 0;
      await openDetail(KEY);
      const pct = (v) => (v * 100).toFixed(1) + '%';
      same([await dp.$eval('[data-detail-metric=roic] .sc-qd-val b', (b) => b.textContent), await dp.$eval('[data-detail-metric=roic] .sc-tag', (t) => t.textContent),
        await dp.$eval('[data-detail-metric=ebit_yield] .sc-na', (b) => b.title), await dp.$eval('[data-detail-metric=per] .sc-na', (b) => b.title), await dp.$eval('[data-detail-factor=shareholder_return] .sc-na', (b) => b.title),
        await dp.$$eval('[data-detail-axis]', (l) => l.map((x) => x.dataset.detailAxis)), secAsked, officialAsked],
        [pct(raw.roic), '공식 입력', '가격에서 나온 값 · 비공개 구역 전용', '공개 가격 출처 미승인 · 비공개 구역 전용', '개인 표시 전용 · 공식 점수 없음', ['q', 'g', 'v'], 1, 1],
        `${w}: the pinned file gives the raw value as published; price-derived rows say why they are empty; one read each`);
      const shown = Number(await dp.$eval('[data-detail-count]', (e) => e.dataset.detailCount));
      same([shown, await dp.$$eval('[data-detail-metric]', (l) => l.length), await dp.$$eval('[data-detail-metric] .sc-qd-more:not([disabled])', (l) => l.length) > 10], [shown, shown, true], `${w}: the count line equals the rows shown, and rows with a value can be opened`);
      // 3) 상세: the operating market group with its statistics; sector and industry say the classification is not published.
      await dp.click('[data-k="qd-q_profitability|roic"]');
      const groups = await dp.$$eval('[data-detail-open] [data-detail-group]', (l) => l.map((x) => [x.dataset.detailGroup, x.dataset.groupState]));
      const valid = Object.entries(JSON.parse(secBody).records).filter(([k, rec]) => !k.startsWith('TARGET:') && Object.hasOwn(pinned.rows, k) && rec.metrics && Number.isFinite(rec.metrics.roic)).length;
      same([groups, await dp.$eval('[data-detail-group=market] [data-stat=count]', (e) => e.textContent.split(' / ')[1]), await dp.$$eval('[data-detail-group=market] .sc-qd-hist i', (l) => [l.length, l.filter((x) => x.className === 'me').length]),
        /%$/.test(await dp.$eval('[data-detail-group=market] [data-stat=median]', (e) => e.textContent)), secAsked],
        [[['market', 'OK'], ['sector', 'CLASSIFICATION_MISSING'], ['industry', 'CLASSIFICATION_MISSING']], String(Object.keys(pinned.rows).filter((k) => !k.startsWith('TARGET:')).length), [16, 1], true, 1],
        `${w}: 상세 opens three groups, the market one with median, mean, counts and this company marked; no further request`);
      ok(valid >= 5, 'the synthetic market has enough valid values for statistics');
      await dp.click('[data-k="qd-q_profitability|roic"]');
      same(await dp.$$eval('[data-detail-open]', (l) => l.length), 0, `${w}: 접기 closes it`);
      // 4) A financial company: the general-only factor has no applicable raw metric; nothing breaks.
      await dp.fill('[data-k=search]', FIN.split(':')[1]); await dp.locator(`[data-hit="${FIN}"]`).click();
      await dp.locator('[data-card=qgv-detail] [data-detail-metric=roe]').waitFor();
      same([await dp.$$eval('[data-detail-factor=q_earnings_quality] [data-detail-metric]', (l) => l.length), await dp.$$eval('[data-detail-metric=roe]', (l) => l.length), secAsked], [0, 1, 1], `${w}: a financial profile lists its own metrics (ROE) and none for a factor that does not apply`);
      same(await dp.evaluate(() => [window.__storage, window.__csp, document.documentElement.scrollWidth - window.innerWidth]), [0, 0, 0], `${w}: no storage touch outside the device-store keys, no CSP violation, no horizontal overflow`);
      await dctx.close();
    }
    console.log(`web_app_scope_browser_test: ${checks} checks passed`);
  } catch (e) {
    console.error(`web_app_scope_browser_test failed at ${phase}:`, e && e.stack || e);
    process.exitCode = 1;
  } finally {
    await browser.close();
    await server.close();
    fs.rmSync(out, { recursive: true, force: true });
  }
})();
