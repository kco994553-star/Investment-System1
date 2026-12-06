// The public DC-118 B component consumes the single #677 snapshot.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../web_assets/sec-disclosures.js'));
  } else {
    (root.IS2ScopeParts ||= {}).operatingDisclosures = factory(root.SecDisclosures);
  }
})(globalThis, function (legacy) {
  'use strict';
  const filename = 'sec-disclosures-operating.json';
  const maxBytes = 1800000, dayMs = 86400000;
  const columns = {
    security: ['security_key', 'issuer_cik', 'reason'],
    issuer: ['issuer_cik', 'state', 'reason', 'acquired_at', 'eligible_count', 'omitted_count'],
    event: ['issuer_cik', 'accession', 'form', 'filing_date', 'accepted_at', 'event_date', 'items', 'classification', 'amends', 'filing_url']
  };
  const cikPattern = /^(?!0000000000$)\d{10}$/;
  const accessionPattern = /^\d{10}-\d{2}-\d{6}$/;
  const reasonCode = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value);
  const integer = value => Number.isSafeInteger(value) && value >= 0;

  function need(ok) {
    if (!ok) throw new Error('INVALID_OPERATING_DISCLOSURES');
  }
  function day(value) {
    need(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));
    const time = Date.parse(value + 'T00:00:00Z');
    need(Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value);
    return time;
  }
  function instant(value) {
    need(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|\+00:00)$/.test(value));
    const time = Date.parse(value);
    need(Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19));
    return time;
  }
  function table(doc, name, rows) {
    const names = columns[name], header = doc[name + '_columns'];
    need(Array.isArray(header) && header.length === names.length && header.every((v, i) => v === names[i]));
    need(Array.isArray(rows));
    return rows.map(row => {
      need(Array.isArray(row) && row.length === names.length);
      return Object.fromEntries(names.map((key, i) => [key, row[i]]));
    });
  }
  function decode(doc, rosterPin) {
    const fields = ['schema', 'as_of', 'roster_as_of', 'roster_sha256', 'window_days', 'security_columns',
      'issuer_columns', 'event_columns', 'securities', 'issuers', 'events'];
    if (doc && Object.hasOwn(doc, 'roster_size')) fields.push('roster_size');
    need(doc && fields.length === Object.keys(doc).length && fields.every(k => Object.hasOwn(doc, k)));
    need(doc.schema === 'sec-disclosures-operating/1' && doc.window_days === 90);
    const asOf = instant(doc.as_of), end = day(doc.as_of.slice(0, 10));
    need(day(doc.roster_as_of) <= end && /^[a-f0-9]{64}$/.test(doc.roster_sha256));
    // The operating roster changes between dated snapshots. A separately supplied pin
    // binds the size of legacy #677 files which carry only the roster digest.
    const size = Object.hasOwn(doc, 'roster_size') ? doc.roster_size : rosterPin?.roster_size;
    need(integer(size) && size > 0 && Array.isArray(doc.securities) && doc.securities.length === size);
    if (rosterPin !== null) need(rosterPin.roster_sha256 === doc.roster_sha256 && rosterPin.roster_size === size);
    need(Array.isArray(doc.events) && doc.events.length <= 3000);
    const securities = new Map(), issuers = new Map(), linked = new Set();
    for (const row of table(doc, 'security', doc.securities)) {
      need(typeof row.security_key === 'string' && /^[A-Z0-9._-]+:[A-Z0-9._-]+$/.test(row.security_key) && !securities.has(row.security_key));
      if (row.issuer_cik === null) need(reasonCode(row.reason));
      else {
        need(typeof row.issuer_cik === 'string' && cikPattern.test(row.issuer_cik) && row.reason === null);
        linked.add(row.issuer_cik);
      }
      securities.set(row.security_key, row);
    }
    for (const row of table(doc, 'issuer', doc.issuers)) {
      need(linked.has(row.issuer_cik) && !issuers.has(row.issuer_cik));
      need(['LIVE','STALE','NOT_COLLECTED','SOURCE_FAILED'].includes(row.state));
      const prior = row.acquired_at !== null;
      if (prior) need(instant(row.acquired_at) <= asOf);
      if (row.state === 'LIVE' || row.state === 'STALE') {
        need(prior && (asOf - instant(row.acquired_at) > 2 * dayMs) === (row.state === 'STALE'));
      }
      if (row.state === 'LIVE') need(row.reason === null);
      else need(reasonCode(row.reason));
      if (row.state === 'NOT_COLLECTED') need(!prior);
      if (prior) need(integer(row.eligible_count) && integer(row.omitted_count));
      else need(row.eligible_count === null && row.omitted_count === null);
      issuers.set(row.issuer_cik, { ...row, rows: [] });
    }
    need(issuers.size === linked.size);
    const rows = table(doc, 'event', doc.events), seen = new Map();
    let previous = null;
    for (const row of rows) {
      const issuer = issuers.get(row.issuer_cik), filed = day(row.filing_date), accepted = instant(row.accepted_at);
      need(issuer && issuer.acquired_at !== null && accepted <= instant(issuer.acquired_at) && accepted <= asOf);
      need(filed >= end - 90 * dayMs && filed <= end && accessionPattern.test(row.accession));
      const id = row.issuer_cik + '/' + row.accession;
      need(!seen.has(id));
      seen.set(id, row);
      const sortKey = new Date(accepted).toISOString() + '/' + row.accession + '/' + row.issuer_cik;
      need(previous === null || previous > sortKey);
      previous = sortKey;
      need(/^(8-K|10-K|10-Q|20-F|6-K)(\/A)?$/.test(row.form) && Array.isArray(row.items));
      need(row.items.every(item => typeof item === 'string' && /^\d\.\d\d$/.test(item)));
      const form = row.form.replace('/A', '');
      if (form === '8-K') need(legacy && row.classification === legacy.classify(row.items));
      else need(row.items.length === 0 && row.classification === (form === '6-K' ? 'FOREIGN_FILING' : 'PERIODIC_FILING'));
      if (row.event_date !== null) need(form === '8-K' && day(row.event_date) <= filed);
      need(row.amends === null || (row.form.endsWith('/A') && accessionPattern.test(row.amends) && row.amends !== row.accession));
      const expected = 'https://www.sec.gov/Archives/edgar/data/' + Number(row.issuer_cik) + '/' + row.accession.replaceAll('-', '') + '/' + row.accession + '-index.htm';
      need(row.filing_url === expected);
      issuer.rows.push(row);
    }
    for (const row of rows) {
      const original = row.amends && seen.get(row.issuer_cik + '/' + row.amends);
      if (original) need(original.form + '/A' === row.form && instant(original.accepted_at) <= instant(row.accepted_at));
    }
    for (const issuer of issuers.values()) {
      need(issuer.rows.length <= 20);
      if (issuer.acquired_at === null) need(issuer.rows.length === 0);
      else need(issuer.rows.length + issuer.omitted_count === issuer.eligible_count);
    }
    return { asOf: doc.as_of, rosterAsOf: doc.roster_as_of, rosterHash: doc.roster_sha256, securities, issuers, rows };
  }

  async function load(view, rosterPin = null) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await view.fetch(filename, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: controller.signal });
      if (!response.ok || Number(response.headers?.get('content-length')) > maxBytes) return null;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > maxBytes) return null;
      return decode(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)), rosterPin);
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // confirmationByCik contains only previously validated, issuer-bound filing-window records.
  function select(data, securityKey = null, limit = 30, confirmationByCik = new Map()) {
    const unknown = (state, reason) => ({ state, reason, count: null, omitted: null, events: [], eventCount: null, unresolvedAmendments: null, acquiredAt: null });
    if (!data) return unknown('UNAVAILABLE', 'FILE_UNAVAILABLE');
    const issuerMode = securityKey !== null;
    const security = data.securities.get(securityKey);
    if (issuerMode && !security) return unknown('OUT_OF_SCOPE', 'OUT_OF_SCOPE');
    if (issuerMode && !security.issuer_cik) return unknown('UNAVAILABLE', security.reason);
    const issuer = security && data.issuers.get(security.issuer_cik);
    const sources = issuer ? [issuer] : [...data.issuers.values()];
    const incomplete = sources.some(s => ['NOT_COLLECTED','SOURCE_FAILED'].includes(s.state)) ||
      (!issuerMode && [...data.securities.values()].some(s => s.issuer_cik === null));
    const state = issuer ? issuer.state : incomplete ? 'PARTIAL' : sources.some(s => s.state === 'STALE') ? 'STALE' : 'LIVE';
    const rows = issuer ? issuer.rows : data.rows, groups = new Set();
    let unresolved = 0;
    const events = [];
    for (const row of rows) {
      const amended = row.form.endsWith('/A'), eventId = row.issuer_cik + '/' + row.accession;
      const underlying = amended ? (row.amends && row.issuer_cik + '/' + row.amends) : eventId;
      if (underlying) groups.add(underlying);
      else unresolved++;
      if (events.length >= (integer(limit) ? limit : 30)) continue;
      const record = confirmationByCik.get(row.issuer_cik), proof = record?.earnings_confirmation;
      const confirmed = row.form === '8-K' && row.items.includes('2.02') && proof?.basis === 'SEC_8K_ITEM_2_02' &&
        proof.accession === row.accession && Date.parse(proof.accepted_at) === Date.parse(row.accepted_at);
      events.push({ ...row, eventId, underlying, amended, earningsDate: confirmed ? record.confirmed_earnings_date : null });
    }
    return { state, reason: issuer?.reason ?? null, count: incomplete ? null : sources.reduce((n,s) => n + s.eligible_count, 0),
      omitted: incomplete ? null : sources.reduce((n,s) => n + s.omitted_count, 0), events,
      eventCount: incomplete && !rows.length ? null : groups.size, unresolvedAmendments: incomplete && !rows.length ? null : unresolved,
      acquiredAt: issuer?.acquired_at ?? null };
  }
  // Company-home list. A verified issuer has at most 20 retained filings.
  function companyEvents(data, securityKey, expanded = false, confirmationByCik = new Map()) {
    if (typeof securityKey !== 'string') throw new TypeError('SECURITY_KEY_REQUIRED');
    const result = select(data, securityKey, 20, confirmationByCik);
    const groups = new Map(), unlinked = [];
    for (const filing of result.events) {
      if (!filing.underlying) {
        unlinked.push(filing);
        continue;
      }
      // Input order is latest acceptance first, with accession and CIK as tie breakers.
      if (!groups.has(filing.underlying)) groups.set(filing.underlying, []);
      groups.get(filing.underlying).push(filing);
    }
    const available = [...groups.entries()];
    const visible = expanded ? available : available.slice(0, 5);
    const complete = result.count !== null && result.omitted === 0 && unlinked.length === 0;
    return {
      state: result.state, reason: result.reason, acquiredAt: result.acquiredAt,
      totalEvents: complete ? available.length : null, retainedEvents: result.eventCount,
      hiddenRetained: available.length - visible.length, omittedFilings: result.omitted,
      unresolvedAmendments: result.unresolvedAmendments, unlinked,
      events: visible.map(([eventId, filings]) => ({eventId, filings})),
    };
  }
  return Object.freeze({ filename, load, select, companyEvents });
});
