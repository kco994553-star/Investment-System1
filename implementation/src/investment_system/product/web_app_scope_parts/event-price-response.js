// Receives one already-grouped disclosure and same-calendar in-memory series.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.IS2ScopeParts ||= {}).eventPriceResponse = factory();
})(globalThis, function () {
  'use strict';
  const missing = reason => ({ value: null, reason });
  const result = value => Number.isFinite(value) ? { value, reason: null } : missing('INVALID_RETURN');
  function day(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const t = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value;
  }
  function change(series, start, end) {
    if (!series || !Array.isArray(series.bars)) return missing('SERIES_MISSING');
    const closes = [];
    for (const day of [start, end]) {
      if (series.haltedDays?.includes(day)) return missing('TRADING_HALT');
      const rows = series.bars.filter(row => row.day === day);
      if (!rows.length) return missing('BAR_MISSING');
      if (rows.length !== 1) return missing('DUPLICATE_BAR');
      const raw = rows[0].close;
      if (!(typeof raw === 'number' || typeof raw === 'string' && /^\d+(?:\.\d+)?$/.test(raw)) ||
          !Number.isFinite(Number(raw)) || Number(raw) <= 0) return missing('INVALID_CLOSE');
      closes.push(Number(raw));
    }
    return result(closes[1] / closes[0] - 1);
  }
  function calculate(group, snapshot, company, evidence = {}) {
    const original = group?.filings?.find(f => f.eventId === group.eventId && !f.amended);
    const unavailable = reason => ({ anchor: null, reason, windows: [] });
    if (!original) return unavailable('ORIGINAL_UNAVAILABLE');
    const eventDay = original.event_date ?? original.filing_date;
    if (!day(eventDay)) return unavailable('EVENT_DATE_MISSING');
    const sessions = snapshot?.sessions;
    if (!Array.isArray(sessions) || !sessions.length ||
        sessions.some((d, i) => !day(d) || (i > 0 && sessions[i-1] >= d)))
      return unavailable('INVALID_CALENDAR');
    const anchor = sessions.findIndex(d => eventDay <= d);
    if (anchor < 0 || eventDay < sessions[0]) return unavailable('CALENDAR_COVERAGE');
    const windows = [1, 5].map(offset => {
      const start = sessions[anchor - 1] ?? null, end = sessions[anchor + offset] ?? null;
      function stockChange() {
        if (!start || !end) return missing('WINDOW_TOO_SHORT');
        if (!company) return missing('SERIES_MISSING');
        if (!/^[A-Z]{3}$/.test(company.currency ?? '') ||
            !['RAW', 'SPLIT_ADJUSTED'].includes(company.basis)) return missing('BASIS_UNKNOWN');
        if (company.basis === 'RAW') {
          if (!Array.isArray(evidence.splitDays) || !evidence.splitDays.every(day))
            return missing('SPLIT_HISTORY_UNKNOWN');
          if (evidence.splitDays.some(d => start < d && d <= end)) return missing('CORPORATE_ACTION_IN_WINDOW');
        }
        return change(company, start, end);
      }
      const stock = stockChange();
      function marketExcess() {
        if (stock.reason) return missing(stock.reason);
        if (!snapshot.market) return missing('SERIES_MISSING');
        if (evidence.marketCurrency !== company.currency || evidence.marketReturnType !== 'PRICE')
          return missing('BENCHMARK_BASIS_UNCONFIRMED');
        const interval = sessions.slice(anchor - 1, anchor + offset + 1);
        for (const d of interval) {
          const b = snapshot.market[d];
          if (!b) return missing('BAR_MISSING');
          if (b.complete !== true) return missing('BAR_INCOMPLETE');
          const available = Date.parse(b.available_at), asOf = Date.parse(snapshot.as_of);
          if (!Number.isFinite(available) || !Number.isFinite(asOf) || available > asOf)
            return missing('BAR_NOT_AVAILABLE');
          if (!Number.isFinite(b.close) || b.close <= 0) return missing('INVALID_CLOSE');
        }
        return result(stock.value - (snapshot.market[end].close / snapshot.market[start].close - 1));
      }
      return { offset, start, end, stock, marketExcess: marketExcess(), sectorExcess: missing('SECTOR_UNASSIGNED') };
    });
    return { anchor: sessions[anchor], reason: null, basis: company?.basis ?? null,
      currency: company?.currency ?? null, returnType: 'PRICE', windows };
  }
  return Object.freeze({ calculate });
});
