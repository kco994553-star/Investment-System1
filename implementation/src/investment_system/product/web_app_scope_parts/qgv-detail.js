// Company QGV detail. Return display values from the publication and the SEC file it identifies.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).qgvDetail = api;
})(globalThis, function () {
  'use strict';
  const SEC_FILE = 'sec-qgv2.json';
  const MAX_BYTES = 2 * 1024 * 1024;

  async function readSource(view, publication) {
    try {
      const response = await view.fetch(SEC_FILE, {
        mode: 'same-origin', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', cache: 'no-store',
      });
      if (response.status === 404) return { state: 'SOURCE_NOT_PUBLISHED' };
      if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES)
        return { state: 'SOURCE_UNAVAILABLE' };
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > MAX_BYTES) return { state: 'SOURCE_UNAVAILABLE' };
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const hex = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
      const pin = publication.inputs[0];
      if (hex !== pin.sha256) return { state: 'SOURCE_VERSION_DIFFERS' };
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const source = view.SecQgv2.toInputs(JSON.parse(decoded));
      if (source.as_of !== pin.as_of || source.calc_version !== pin.calc_version)
        return { state: 'SOURCE_VERSION_DIFFERS' };
      return { state: 'AVAILABLE', rows: source.records };
    } catch {
      return { state: 'SOURCE_UNAVAILABLE' };
    }
  }

  function describeMetrics(factor, record, definitions, state) {
    if (factor.startsWith('v_')) return { state: 'RAW_NOT_PUBLIC', metrics: [] };
    if (!record || !['LIVE', 'STALE'].includes(state)) return { state, metrics: [] };
    const spec = definitions[record.profile]?.[factor];
    if (!Array.isArray(spec)) return { state: 'SOURCE_UNAVAILABLE', metrics: [] };
    if (!spec.length) return { state: 'NOT_APPLICABLE_PROFILE', metrics: [] };
    return { state, metrics: spec.map(([id]) => {
      const value = record.metrics[id];
      return Number.isFinite(value) ? { id, value, state } : { id, value: null, state: 'METRIC_MISSING' };
    }) };
  }

  async function load(view) {
    try {
      const { state, payload } = await view.QgvOfficial.load(view);
      if (state !== 'OFFICIAL') return { state: 'NOT_COLLECTED' };
      const source = await readSource(view, payload);
      return { state: 'AVAILABLE', publicationId: payload.publication_id, company(companyId) {
        if (typeof companyId !== 'string' || companyId.startsWith('TARGET:') ||
            !Object.hasOwn(payload.rows, companyId)) return { state: 'OUTSIDE_SCOPE' };
        const row = payload.rows[companyId];
        let sourceState = source.state;
        let record = null;
        if (sourceState === 'AVAILABLE') {
          record = source.rows[companyId];
          if (!record || record.cik !== row.cik || record.profile !== row.profile ||
              record.acquired_at !== row.acquired_at) sourceState = 'SOURCE_IDENTITY_DIFFERS';
          else if (['LIVE', 'STALE'].includes(record.state) && record.calc_version !== payload.calc_version)
            sourceState = 'SOURCE_VERSION_DIFFERS';
          else sourceState = record.state;
        }
        const factors = Object.entries(row.factors).map(([id, factor]) => ({
          id, score: factor.score, reason: factor.reason, basis: factor.basis,
          ...describeMetrics(id, record, view.SecQgv2?.SUBMETRICS, sourceState),
        }));
        return { state: 'IN_SCOPE', companyId, factors, sourceState,
          sourceReasons: row.source_reason_codes.slice(), acquiredAt: row.acquired_at };
      } };
    } catch {
      return { state: 'UNAVAILABLE' };
    }
  }
  return Object.freeze({ load });
});
