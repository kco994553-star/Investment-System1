// The new screen's private hookup (contract: implementation/docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md).
// One reader, view.private.read(section, params), over a supplier: today the owner-private reader (IS2.kisPrivate client) or
// the synthetic pack; later a public price supplier with the same section shapes. RAM only: no storage, no log, no request of its
// own (the kis supplier calls the existing client, which alone names the Worker routes; ownerClient only gives that client its
// network call, to the configured Worker origin, and adds Google's sign-in files to the page from a sign-in click). Published and pinned
// as scope-part-private-hookup.js before the page loads it (build_scope_preview PUBLISHED_UNLOADED_PARTS, DC-109 P2); the
// synthetic pack module is never published. The screen picks the supplier in one place, the createHookup argument.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).privateHookup = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const STATES = Object.freeze(['LOCKED', 'NOT_SIGNED_IN', 'LOADING', 'AVAILABLE', 'STALE', 'FAILED']);
  // Sections read from the pack (one read per sign-in session), and the two read on their own.
  const PACK_SECTIONS = Object.freeze(['operating_pack', 'market_snapshot', 'valuation_rows', 'stat_radar', 'peer_comparisons', 'quotes',
    'technical_indicators', 'pattern_rows']);
  const SECTIONS = Object.freeze([...PACK_SECTIONS, 'company_prices', 'holdings']);
  // Boundaries a supplier may declare. PUBLIC_RELEASE is the future public price supplier: the seam exists, reads stay LOCKED
  // until the owner approves public prices (then only this list and the audience rule change, not the section shapes).
  const BOUNDARIES = Object.freeze({OWNER_PRIVATE: 'KIS', SYNTHETIC: 'SYNTHETIC', PUBLIC_RELEASE: 'PUBLIC_CENTRAL_V'});
  const APPROVED_BOUNDARIES = Object.freeze(['OWNER_PRIVATE', 'SYNTHETIC']);
  const PACK_SCHEMA = 'scope-hookup-pack/1';
  // The key the owner reader (kis-private.js) carries for the pack route (the route itself is not named here).
  const PACK_READER_KEY = 'pack';
  const LOCKED_CODES = Object.freeze(['PUBLIC_AUDIENCE', 'SUPPLIER_NOT_CONFIGURED', 'READER_PENDING', 'PUBLIC_SUPPLIER_NOT_APPROVED']);
  const SIGN_IN_CODES = Object.freeze(['AUTH_REQUIRED', 'AUTH_FORBIDDEN', 'LOGIN_CANCELED', 'LOGIN_REFUSED', 'LOGIN_UNAVAILABLE']);
  const CODE = /^[A-Z][A-Z0-9_]{1,63}$/;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
  const DEC = /^-?\d{1,24}(?:\.\d{1,18})?$/;
  const SYMBOL = /^[A-Z][A-Z0-9-]{0,9}$/;
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const isDay = v => typeof v === 'string' && DAY.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
  const isTime = v => typeof v === 'string' && TIME.test(v) && isDay(v.slice(0, 10));
  const decOrNull = v => v === null || (typeof v === 'string' && DEC.test(v));
  const numOrNull = v => v === null || Number.isFinite(v);
  // A value with a reason: a number and reason null, or null and a reason code (never 0 for not available).
  const cellOk = c => isObj(c) && (Number.isFinite(c.value) ? c.reason === null : c.value === null && typeof c.reason === 'string' && CODE.test(c.reason));
  const codeOrNull = v => v === null || (typeof v === 'string' && CODE.test(v));
  const isText = v => typeof v === 'string' && v.length > 0;
  const isCount = v => Number.isInteger(v) && v >= 0;
  const SCOPES = Object.freeze(['market', 'sector', 'industry']);
  const COLUMN_KEY = /^[a-z][a-z0-9_]{0,31}(?:\.[a-z][a-z0-9_]{0,31}){0,2}$/;
  // pattern_rows: the states and directions the screen's patternFilter part reads (pattern-filter.js).
  const LIVE_STATES = Object.freeze(['FORMED', 'CONFIRMED_OBSERVING']);
  const LIVE_DIRECTIONS = Object.freeze(['UP', 'DOWN', 'NEUTRAL']);
  // A distance to a zone in basis points: a finite bp >= 0 and reason null, or null and a reason code.
  const bpOk = c => isObj(c) && (Number.isFinite(c.bp) ? c.bp >= 0 && c.reason === null : c.bp === null && typeof c.reason === 'string' && CODE.test(c.reason));
  const freeze = v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); } return v; };
  const copy = v => v === null || v === undefined ? null : JSON.parse(JSON.stringify(v));
  const fail = code => { throw Error(code); };

  /* Section checks: the shape the screen may rely on. They do not recompute anything; a broken section is FAILED
     SECTION_INVALID. Each returns the section's evaluation day (for STALE), or null when the section has none. */
  const checks = {
    operating_pack(v, sup) {
      if (!isObj(v) || v.schema !== 'screen-population-pack/2' || v.data_kind !== (sup.boundary === 'SYNTHETIC' ? 'SYNTHETIC' : 'OWNER_PRIVATE')
        || !isDay(v.evaluation_day) || !isObj(v.companies) || !Array.isArray(v.companies.columns) || !Array.isArray(v.companies.rows)) fail('SECTION_INVALID');
      return v.evaluation_day;
    },
    market_snapshot(v) {
      const s = isObj(v) ? v.snapshot : null, h = isObj(v) ? v.history : null;
      if (!isObj(s) || !isTime(s.as_of) || !isDay(s.session_day) || !Array.isArray(s.sessions) || !s.sessions.length
        || s.sessions.some((d, i) => !isDay(d) || (i && d <= s.sessions[i - 1])) || s.sessions.at(-1) !== s.session_day
        || !isObj(s.market) || !isObj(s.sectors) || !Array.isArray(s.members) || (s.previous_as_of !== null && !isTime(s.previous_as_of))
        || !isObj(h) || !isObj(h.observations) || !Array.isArray(h.monthEnds)) fail('SECTION_INVALID');
      const barOk = b => isObj(b) && Number.isFinite(b.close) && b.close > 0 && typeof b.complete === 'boolean' && isTime(b.available_at);
      const seriesOk = x => isObj(x) && Object.entries(x).every(([d, b]) => isDay(d) && barOk(b));
      if (!seriesOk(s.market) || !Object.values(s.sectors).every(seriesOk)
        || !s.members.every(m => isObj(m) && typeof m.issuer_id === 'string' && m.issuer_id && seriesOk(m.prices))) fail('SECTION_INVALID');
      return s.session_day;
    },
    valuation_rows(v, sup) {
      if (!isObj(v) || v.boundary !== sup.boundary || v.priceSource !== sup.priceSource || typeof v.publicationId !== 'string' || !v.publicationId
        || !isDay(v.priceDay) || !isTime(v.cutoff) || !Array.isArray(v.rows) || !isObj(v.personal)) fail('SECTION_INVALID');
      const ids = new Set();
      for (const r of v.rows) {
        if (!isObj(r) || typeof r.companyId !== 'string' || !r.companyId || ids.has(r.companyId) || r.priceDay !== v.priceDay
          || r.publicationId !== v.publicationId || !isObj(r.metrics) || !Object.values(r.metrics).every(cellOk)) fail('SECTION_INVALID');
        ids.add(r.companyId);
      }
      for (const [key, sel] of Object.entries(v.personal)) {
        if (!isObj(sel) || key !== sel.slot + ':' + sel.metric || sel.official !== false || !isObj(sel.rows)) fail('SECTION_INVALID');
        for (const row of Object.values(sel.rows))
          if (!isObj(row) || !numOrNull(row.personal_v) || !numOrNull(row.personal_total) || !numOrNull(row.percentile)
            || (row.personal_v === null && !(typeof row.reason === 'string' && CODE.test(row.reason)))) fail('SECTION_INVALID');
      }
      return v.priceDay;
    },
    stat_radar(v) {
      if (!isObj(v) || !isObj(v.companies)) fail('SECTION_INVALID');
      let day = null;
      for (const [id, r] of Object.entries(v.companies)) {
        if (!isObj(r) || r.companyId !== id) fail('SECTION_INVALID');
        if (isDay(r.asOf)) day = day === null || r.asOf > day ? r.asOf : day;
      }
      return day;
    },
    peer_comparisons(v) {
      if (!isObj(v) || !isDay(v.evaluation_day) || typeof v.generation_id !== 'string' || typeof v.type_version !== 'string' || !isObj(v.companies)) fail('SECTION_INVALID');
      return v.evaluation_day;
    },
    quotes(v, sup) {
      if (!isObj(v) || !isDay(v.price_day) || v.price_source !== sup.priceSource || !Array.isArray(v.quotes)) fail('SECTION_INVALID');
      for (const q of v.quotes)
        if (!isObj(q) || !isObj(q.security_reference) || typeof q.price !== 'string' || !DEC.test(q.price) || q.source !== 'WORKER_CLOSE'
          || q.time_status !== 'SESSION_CLOSE' || q.as_of !== v.price_day + 'T00:00:00Z' || !isTime(q.available_at)) fail('SECTION_INVALID');
      return v.price_day;
    },
    technical_indicators(v) {
      if (!isObj(v) || v.version !== 'technical-indicators/1' || !isDay(v.evaluation_day) || !isText(v.edition)
        || !Array.isArray(v.columns) || !v.columns.length || !Array.isArray(v.rows) || !isObj(v.distributions)) fail('SECTION_INVALID');
      for (const d of Object.values(v.distributions))
        if (!isObj(d) || !Array.isArray(d.edges) || !Array.isArray(d.bins) || d.edges.length !== d.bins.length + 1
          || d.edges.some((e, i) => !Number.isFinite(e) || (i && e < d.edges[i - 1])) || !d.bins.every(isCount) || !isCount(d.valid_n)
          || d.bins.reduce((a, b) => a + b, 0) !== d.valid_n || !numOrNull(d.median)) fail('SECTION_INVALID');
      const keys = new Set();
      for (const c of v.columns) {
        if (!isObj(c) || typeof c.key !== 'string' || !COLUMN_KEY.test(c.key) || keys.has(c.key) || !isText(c.indicator_id) || !isText(c.component_id)
          || !(c.comparison_basis === null || SCOPES.includes(c.comparison_basis)) || typeof c.unit !== 'string' || !CODE.test(c.unit)
          || !(c.label === null || isText(c.label)) || !(c.settings_label === null || isText(c.settings_label))) fail('SECTION_INVALID');
        keys.add(c.key);
      }
      // One comparison: ranked (rank 1..valid_n, valid_n >= 5, top % = rank x 100 / valid_n, reason null) or not comparable
      // (rank and both top % parts null, a reason code). The distribution, when named, is one of the section's.
      const compOk = m => isObj(m) && (m.valid_n === null || isCount(m.valid_n))
        && (m.distribution_id === null || (typeof m.distribution_id === 'string' && own(v.distributions, m.distribution_id)))
        && (m.rank === null
          ? m.top_pct_numerator === null && m.top_pct_denominator === null && m.distribution_id === null && typeof m.reason === 'string' && CODE.test(m.reason)
          : Number.isInteger(m.rank) && m.rank >= 1 && m.valid_n >= 5 && m.rank <= m.valid_n && m.reason === null
            && m.top_pct_numerator === m.rank * 100 && m.top_pct_denominator === m.valid_n
            // The rank's population is the distribution's: the same valid_n.
            && (m.distribution_id === null || v.distributions[m.distribution_id].valid_n === m.valid_n));
      const ids = new Set();
      for (const r of v.rows) {
        if (!isObj(r) || !isText(r.company_id) || ids.has(r.company_id) || !codeOrNull(r.reason) || !isObj(r.cells)
          || Object.keys(r.cells).length !== keys.size) fail('SECTION_INVALID');
        ids.add(r.company_id);
        for (const k of keys) {
          const c = own(r.cells, k) ? r.cells[k] : null;
          // A row reason (no evaluable history for the company) leaves every cell empty with that same reason.
          if (!cellOk(c) || (r.reason !== null && (c.value !== null || c.reason !== r.reason))
            || (own(c, 'filter_state') && !(c.filter_state === null || ['ABOVE', 'BELOW', 'AT'].includes(c.filter_state)))
            || ['first_pivot_day', 'last_pivot_day', 'confirmed_day'].some(f => own(c, f) && !(c[f] === null || isDay(c[f])))
            || (own(c, 'comparisons') && !(isObj(c.comparisons) && Object.entries(c.comparisons).every(([s, m]) => SCOPES.includes(s) && compOk(m)
              // A cell with no value has no rank in any scope.
              && (c.value !== null || m.rank === null)))))
            fail('SECTION_INVALID');
        }
      }
      return v.evaluation_day;
    },
    pattern_rows(v) {
      if (!isObj(v) || !isDay(v.asOf) || !Array.isArray(v.pattern_rows)) fail('SECTION_INVALID');
      const ids = new Set();
      for (const r of v.pattern_rows) {
        if (!isObj(r) || !isText(r.company_id) || ids.has(r.company_id) || !codeOrNull(r.reason)
          || !bpOk(r.support) || !bpOk(r.resistance)) fail('SECTION_INVALID');
        ids.add(r.company_id);
        // Pattern evidence: both lists, or both null with a row reason (never an empty list for not evaluable).
        const kinds = r.evaluated_kinds, live = r.live_objects;
        if (kinds === null || live === null) {
          if (kinds !== null || live !== null || r.reason === null) fail('SECTION_INVALID');
        } else if (!Array.isArray(kinds) || !Array.isArray(live) || kinds.some((k, i) => !isText(k) || (i && k <= kinds[i - 1]))
          || !live.every(o => isObj(o) && kinds.includes(o.kind) && LIVE_DIRECTIONS.includes(o.direction) && LIVE_STATES.includes(o.state))) fail('SECTION_INVALID');
        // Zone evidence: both flags known, or both null with neither distance known. A known flag pair means every zone was
        // checked, so a missing distance there can only be "no such zone" (never a source, input or price reason).
        const inside = r.inside_zone, upper = r.has_upper_resistance;
        if (inside === null || upper === null) {
          if (inside !== null || upper !== null || r.support.bp !== null || r.resistance.bp !== null) fail('SECTION_INVALID');
        } else if (typeof inside !== 'boolean' || typeof upper !== 'boolean'
          || (r.support.bp === null && r.support.reason !== 'NO_ACTIVE_SUPPORT')
          || (r.resistance.bp === null && r.resistance.reason !== 'NO_ACTIVE_RESISTANCE')) fail('SECTION_INVALID');
      }
      return v.asOf;
    },
    company_prices(v, sup, params) {
      if (!isObj(v) || v.symbol !== params.symbol || !['RAW', 'SPLIT_ADJUSTED'].includes(v.basis) || v.price_source !== sup.priceSource
        || typeof v.currency !== 'string' || !Array.isArray(v.bars)) fail('SECTION_INVALID');
      let last = '';
      for (const b of v.bars) {
        if (!isObj(b) || !isDay(b.day) || b.day <= last || !['open', 'high', 'low', 'close', 'volume'].every(k => decOrNull(b[k]))) fail('SECTION_INVALID');
        last = b.day;
      }
      if (v.price_day !== (v.bars.length ? last : null)) fail('SECTION_INVALID');
      return v.price_day;
    },
    holdings(v) {
      if (v !== null && (!isObj(v) || v.schema !== 'account-actual-holdings/1' || v.ownership !== 'USER_ACCOUNT_PRIVATE')) fail('SECTION_INVALID');
      return null;
    },
  };

  const paramsOf = (section, params) => {
    if (section === 'company_prices') {
      if (!isObj(params) || typeof params.symbol !== 'string' || !SYMBOL.test(params.symbol)) return null;
      return Object.freeze({symbol: params.symbol});
    }
    return params === undefined || params === null ? Object.freeze({}) : null;
  };
  const keyOf = (section, p) => section + (p.symbol ? '|' + p.symbol : '');

  /* Supplier over the synthetic pack (tests and screen building). signedIn false acts as not signed in. */
  function syntheticSupplier(pack, {signedIn = true} = {}) {
    const ok = isObj(pack) && pack.schema === PACK_SCHEMA && pack.data_kind === 'SYNTHETIC' && pack.boundary === 'SYNTHETIC'
      && pack.price_source === 'SYNTHETIC' && isObj(pack.sections);
    // Session numbers only grow (never reused after a disconnect), so an answer of an earlier session is never taken as current.
    let issued = signedIn ? 1 : 0, session = signedIn ? 1 : null;
    return Object.freeze({
      boundary: 'SYNTHETIC', priceSource: 'SYNTHETIC',
      ready: () => ok ? null : 'SUPPLIER_NOT_CONFIGURED',
      session: () => session,
      connect: async () => { session = ++issued; },
      disconnect: () => { session = null; },
      async fetch(section, params) {
        if (!ok) fail('SUPPLIER_NOT_CONFIGURED');
        if (!own(pack.sections, section)) fail('NOT_PUBLISHED');
        const v = pack.sections[section];
        if (section === 'company_prices') { if (!isObj(v) || !own(v, params.symbol)) fail('NOT_PUBLISHED'); return v[params.symbol]; }
        return v;
      },
    });
  }

  /* Supplier over the existing owner reader: kisPrivate = IS2.kisPrivate, client = kisPrivate.createClient(...) as the old
     screen builds it. Pack sections come from one pack read per sign-in session (hookup_sections of the pack, beside the /2
     tables); company_prices from the existing stock route; holdings from the account store. */
  function kisSupplier({kisPrivate, client} = {}) {
    // The one pack request of a session, shared by every pack section. It carries its own signal, aborted only when every
    // reader waiting on it, across all sections, has aborted (a reader without a signal never does) and it has not settled;
    // then it is dropped so the next reader starts a new request. Each reader's own signal decides only that reader.
    let shared = null;
    const st = () => (client && typeof client.state === 'function' ? client.state() : null);
    const hasPackReader = () => !!kisPrivate && ((isObj(kisPrivate.ROUTE) && own(kisPrivate.ROUTE, PACK_READER_KEY))
      || (isObj(kisPrivate.PARTS) && own(kisPrivate.PARTS, PACK_READER_KEY)));
    async function pack(signal) {
      if (signal && signal.aborted) fail('CANCELED');
      const s = client.session();
      if (!shared || shared.session !== s) {
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const req = {session: s, ctrl, waiting: 0, settled: false, promise: null};
        req.promise = client.get(PACK_READER_KEY, null, ctrl ? ctrl.signal : undefined, {session: s});
        req.promise.then(() => { req.settled = true; }, () => { req.settled = true; if (shared === req) shared = null; });
        shared = req;
      }
      const req = shared;
      if (!signal) { req.waiting = Infinity; return req.promise; }
      req.waiting++;
      let onAbort;
      const gaveUp = new Promise((_, reject) => {
        onAbort = () => {
          if (--req.waiting === 0 && !req.settled) { if (shared === req) shared = null; if (req.ctrl) req.ctrl.abort(); }
          reject(Error('CANCELED'));
        };
        signal.addEventListener('abort', onAbort, {once: true});
      });
      gaveUp.catch(() => {});
      try { return await Promise.race([req.promise, gaveUp]); }
      finally { signal.removeEventListener('abort', onAbort); }
    }
    return Object.freeze({
      boundary: 'OWNER_PRIVATE', priceSource: 'KIS',
      ready: () => { const s = st(); return kisPrivate && s && s.ready ? null : 'SUPPLIER_NOT_CONFIGURED'; },
      session: () => { const s = st(); return s && s.connected ? client.session() : null; },
      connect: () => client.connect(),
      disconnect: () => { if (shared && shared.ctrl && !shared.settled) shared.ctrl.abort(); shared = null; client.disconnect(); },
      async fetch(section, params, signal) {
        if (PACK_SECTIONS.includes(section)) {
          if (!hasPackReader()) fail('READER_PENDING');
          const p = await pack(signal);
          if (section === 'operating_pack') { const {hookup_sections, ...tables} = p; return tables; }
          if (!isObj(p.hookup_sections) || !own(p.hookup_sections, section)) fail('NOT_PUBLISHED');
          return p.hookup_sections[section];
        }
        if (section === 'company_prices') {
          const view = await client.get('stock', params.symbol, signal);
          const parts = kisPrivate.stockParts(view);
          if (!parts.ok) fail('SECTION_INVALID');
          const bars = kisPrivate.validateBars(parts.value.chart);
          if (!bars.ok) fail('SECTION_INVALID');
          const c = bars.value;
          // The answer must be the company asked for (as private-expand-live.js checks) before its bars are relabelled;
          // stockParts already ties the chart's symbol to the view's.
          const asked = typeof kisPrivate.requestSymbol === 'function' ? kisPrivate.requestSymbol : x => x;
          if (asked(c.symbol) !== params.symbol) fail('SYMBOL_MISMATCH');
          return {symbol: params.symbol, price_day: c.price_basis_date, basis: c.basis, currency: c.currency, price_source: 'KIS',
            bars: c.bars.map(b => ({day: b.date, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume}))};
        }
        // holdings: the account store's holdings kind (version 0 = never written = null body).
        const r = await client.accountRead('holdings', {signal});
        if (!r.ok) fail(r.code);
        return r.value.body;
      },
    });
  }

  /* The owner-private client for the page (DC-109 login step), made as the old screen makes it (prices.js kisC): kisPrivate =
     IS2.kisPrivate, config = the site's app-config.js (InvestmentAppConfig: the public sign-in client id googleSheetsClientId,
     and privateHistoryWorkerOrigin when privateHistoryEnabled is true). No configuration, or no reader, gives null (the supplier
     then reads LOCKED SUPPLIER_NOT_CONFIGURED). Nothing is requested when it is made, and the client itself sends nothing before
     a sign-in (AUTH_REQUIRED). Its network call goes to the configured origin only (the client builds every URL from it).
     connect() must run inside the user's click (where the browser tells, navigator.userActivation; else LOGIN_UNAVAILABLE) and
     never signs in on its own: the first click adds Google's sign-in style, then its script (GIS, no referrer; the same two
     files and order as the old screen's google-sheet-quotes.js prepare) and answers {prepared: true}; once GIS is there, the
     next click is the client's own connect (the token window). A failed load leaves nothing behind (LOGIN_UNAVAILABLE). */
  const GIS_SCRIPT = 'https://accounts.google.com/gsi/client', GIS_STYLE = 'https://accounts.google.com/gsi/style';
  // GIS skips its inline button styles when this element exists, so the page CSP needs no inline style (google-sheet-quotes.js).
  const GIS_STYLE_ID = 'googleidentityservice_button_styles';
  const ORIGIN = /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
  // One client per page window (the private reader, private-live.js, and the screen's hookup must share one sign-in): a second
  // call with the same window, reader, client id and origin returns the client made first.
  const OWNER_CLIENTS = typeof WeakMap === 'function' ? new WeakMap() : null;
  function ownerClient({win, kisPrivate, config} = {}) {
    const c = isObj(config) ? config : {};
    const clientId = typeof c.googleSheetsClientId === 'string' ? c.googleSheetsClientId : '';
    const origin = c.privateHistoryEnabled === true && typeof c.privateHistoryWorkerOrigin === 'string' && ORIGIN.test(c.privateHistoryWorkerOrigin)
      ? c.privateHistoryWorkerOrigin : '';
    if (!win || typeof win.fetch !== 'function' || !kisPrivate || typeof kisPrivate.createClient !== 'function' || !clientId || !origin) return null;
    const kept = OWNER_CLIENTS && (typeof win === 'object' || typeof win === 'function') ? OWNER_CLIENTS.get(win) : undefined;
    if (kept && kept.kisPrivate === kisPrivate && kept.clientId === clientId && kept.origin === origin) return kept.client;
    const send = (url, init) => (typeof url === 'string' && url.startsWith(origin + '/') ? win.fetch(url, init) : Promise.reject(Error('DESTINATION_UNKNOWN')));
    const raw = kisPrivate.createClient({win, clientId, origin, send});
    const gis = () => !!(win.google && win.google.accounts && win.google.accounts.oauth2);
    let loading = null;
    function load() {
      if (gis()) return Promise.resolve();
      if (loading) return loading;
      const d = win.document, made = [];
      const add = el => new Promise((resolve, reject) => { el.referrerPolicy = 'no-referrer'; el.onload = resolve; el.onerror = reject; made.push(el); d.head.append(el); });
      loading = Promise.resolve().then(() => {
        const old = d.getElementById(GIS_STYLE_ID);
        if (old && !(old.tagName === 'LINK' && old.rel === 'stylesheet' && old.href === GIS_STYLE)) fail('LOGIN_UNAVAILABLE');
        if (old) return undefined;
        const style = d.createElement('link'); style.id = GIS_STYLE_ID; style.rel = 'stylesheet'; style.href = GIS_STYLE;
        return add(style);
      }).then(() => { const script = d.createElement('script'); script.src = GIS_SCRIPT; script.async = true; return add(script); })
        // A load error, or a script that loads without defining GIS: remove what this attempt added, so a retry starts clean.
        .then(() => { if (!gis()) fail('LOGIN_UNAVAILABLE'); })
        .catch(() => { for (const el of made) el.remove(); fail('LOGIN_UNAVAILABLE'); })
        .finally(() => { loading = null; });
      return loading;
    }
    const inClick = () => { const u = win.navigator && win.navigator.userActivation; return !u || u.isActive === true; };
    function connect() {
      if (!inClick()) return Promise.reject(Error('LOGIN_UNAVAILABLE'));
      if (raw.state().gis) return raw.connect();
      return load().then(() => freeze({prepared: true}));
    }
    const made = Object.freeze({...raw, connect});
    if (OWNER_CLIENTS && (typeof win === 'object' || typeof win === 'function')) OWNER_CLIENTS.set(win, {kisPrivate, clientId, origin, client: made});
    return made;
  }

  function stateOf(code) {
    if (LOCKED_CODES.includes(code)) return 'LOCKED';
    if (SIGN_IN_CODES.includes(code)) return 'NOT_SIGNED_IN';
    return 'FAILED';
  }
  const reasonOf = e => {
    const m = e && typeof e.message === 'string' ? e.message : '';
    if (m === 'KIS_SERIES_NOT_FOUND') return 'NOT_PUBLISHED';
    if (m === 'ROUTE_UNKNOWN') return 'READER_PENDING';
    return CODE.test(m) ? m : 'PRIVATE_READ_FAILED';
  };
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

  /* The hookup the screen receives as view.private. supplier null = the public screen (audience PUBLIC, every read LOCKED).
     now() = ms clock (tests pin it); staleAfterDays = calendar days after the section's day before it reads STALE. */
  function createHookup({supplier = null, now = () => Date.now(), staleAfterDays = 4} = {}) {
    const boundary = supplier && own(BOUNDARIES, supplier.boundary) ? supplier.boundary : null;
    const audience = boundary && APPROVED_BOUNDARIES.includes(boundary) ? 'PRIVATE' : 'PUBLIC';
    const priceSource = boundary ? BOUNDARIES[boundary] : null;
    const cache = new Map(), listeners = new Set();
    let cacheSession = null;
    const notify = r => { for (const f of [...listeners]) { try { f(r); } catch (_) { /* a listener's fault stays there */ } } };
    const result = (section, state, reason, asOf = null, value = null) =>
      freeze({section, state, reason, asOf, boundary, priceSource, audience, value: state === 'AVAILABLE' || state === 'STALE' ? value : null});
    function gate(section) {
      if (!supplier) return 'PUBLIC_AUDIENCE';
      if (!boundary) return 'SUPPLIER_NOT_CONFIGURED';
      if (!APPROVED_BOUNDARIES.includes(boundary)) return 'PUBLIC_SUPPLIER_NOT_APPROVED';
      if (!SECTIONS.includes(section)) return 'SECTION_UNKNOWN';
      return supplier.ready();
    }
    function sessionNow() {
      const s = supplier.session();
      if (s !== cacheSession) { cache.clear(); cacheSession = s; }
      return s;
    }
    // AVAILABLE or STALE from the section's day and the clock NOW, recomputed on every delivery (read, peek, subscribe), also
    // for a RAM copy: a value read fresh turns STALE once the window passes, without a new read.
    function deliver(section, kept) {
      const today = new Date(now()).toISOString().slice(0, 10);
      if (kept.day !== null && kept.day > today) return result(section, 'FAILED', 'SECTION_INVALID');
      return result(section, kept.day !== null && daysBetween(kept.day, today) > staleAfterDays ? 'STALE' : 'AVAILABLE', null, kept.day, kept.value);
    }
    const aborted = signal => !!(signal && signal.aborted);
    async function read(section, params, {signal} = {}) {
      const g = gate(section);
      if (g) return result(section, g === 'SECTION_UNKNOWN' ? 'FAILED' : 'LOCKED', g);
      const p = paramsOf(section, params);
      if (!p) return result(section, 'FAILED', 'REQUEST_INVALID');
      const s = sessionNow();
      if (s === null || s === undefined) return result(section, 'NOT_SIGNED_IN', 'AUTH_REQUIRED');
      // Each caller's own signal decides that caller's result: an aborted caller is CANCELED, whether it would read the RAM
      // copy, join a read in flight or start one; the other callers still get the value.
      const cancel = () => result(section, 'FAILED', 'CANCELED');
      if (aborted(signal)) return cancel();
      const key = keyOf(section, p);
      let entry = cache.get(key);
      if (entry && entry.kept) { const out = deliver(section, entry.kept); notify(out); return out; }
      if (!entry) {
        // One shared supplier request per section. Its signal aborts only when every caller waiting on it has aborted (a caller
        // without a signal never does); then nothing is kept.
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        entry = {kept: null, promise: null, waiting: 0, ctrl};
        const mine = entry, shared = ctrl ? ctrl.signal : undefined;
        mine.promise = (async () => {
          let out, kept = null;
          try {
            const raw = copy(await supplier.fetch(section, p, shared));
            if (supplier.session() !== s || aborted(shared)) out = cancel();
            else {
              kept = freeze({day: checks[section](raw, supplier, p), value: freeze(raw)});
              out = deliver(section, kept);
              if (out.state === 'FAILED') kept = null;
            }
          } catch (e) {
            const code = aborted(shared) ? 'CANCELED' : reasonOf(e);
            out = result(section, stateOf(code), code);
          }
          // Only a checked answer of the same session that someone still waits for stays in RAM; a failure is read again.
          // An evicted request (all waiters aborted, or a sign-out cleared RAM) writes nothing back and tells no subscriber.
          if (cache.get(key) === mine) {
            if (kept && supplier.session() === s && !aborted(shared)) { mine.kept = kept; mine.promise = null; }
            else cache.delete(key);
            notify(out);
          }
          return out;
        })();
        cache.set(key, entry);
        notify(result(section, 'LOADING', null));
      }
      const joined = entry;
      joined.waiting++;
      let gaveUp = !signal;
      const onAbort = () => {
        if (gaveUp) return;
        gaveUp = true;
        if (--joined.waiting === 0 && !joined.kept) {
          // Nobody waits any more: evict now, so a fresh read starts its own request instead of joining the cancelled one;
          // the late settle of this request then finds another (or no) entry and writes nothing back.
          if (cache.get(key) === joined) cache.delete(key);
          if (joined.ctrl) joined.ctrl.abort();
        }
      };
      if (signal) signal.addEventListener('abort', onAbort, {once: true});
      if (!signal) joined.waiting = Infinity;   // a caller without a signal keeps the shared request alive
      const abortedNow = signal ? new Promise(resolve => signal.addEventListener('abort', () => resolve(null), {once: true})) : null;
      const out = await (abortedNow ? Promise.race([joined.promise, abortedNow]) : joined.promise);
      if (signal) signal.removeEventListener('abort', onAbort);
      return aborted(signal) || out === null ? cancel() : out;
    }
    // The current result of a section without reading: LOADING while a read runs, AVAILABLE / STALE recomputed from the day
    // now, null when never read this session.
    function peek(section, params) {
      const g = gate(section);
      if (g) return result(section, g === 'SECTION_UNKNOWN' ? 'FAILED' : 'LOCKED', g);
      const p = paramsOf(section, params);
      if (!p) return result(section, 'FAILED', 'REQUEST_INVALID');
      const s = sessionNow();
      if (s === null || s === undefined) return result(section, 'NOT_SIGNED_IN', 'AUTH_REQUIRED');
      const hit = cache.get(keyOf(section, p));
      return !hit ? null : hit.kept ? deliver(section, hit.kept) : result(section, 'LOADING', null);
    }
    // The stat radar part's reader (stat-radar-values.js view.readRadar): one company's record, in that part's own states.
    async function readRadar(companyId) {
      const r = await read('stat_radar');
      if (r.state === 'AVAILABLE' || r.state === 'STALE') {
        if (!own(r.value.companies, companyId)) return {companyId, state: 'OUT_OF_SCOPE', reason: 'NOT_IN_PACK'};
        const rec = copy(r.value.companies[companyId]);
        if (r.state === 'STALE' && rec.state === 'LIVE') rec.state = 'STALE';
        return rec;
      }
      return {companyId, state: r.reason === 'NOT_PUBLISHED' ? 'NOT_COLLECTED' : 'UNAVAILABLE', reason: r.reason || r.state};
    }
    return Object.freeze({
      audience, boundary, priceSource, SECTIONS, read, peek, readRadar,
      connect: () => (supplier && audience === 'PRIVATE' ? supplier.connect() : Promise.reject(Error('LOGIN_UNAVAILABLE'))),
      disconnect: () => { cache.clear(); cacheSession = null; if (supplier) supplier.disconnect(); },
      subscribe: f => { listeners.add(f); return () => listeners.delete(f); },
    });
  }

  return Object.freeze({STATES, SECTIONS, PACK_SECTIONS, BOUNDARIES, PACK_SCHEMA, createHookup, syntheticSupplier, kisSupplier, ownerClient});
});
