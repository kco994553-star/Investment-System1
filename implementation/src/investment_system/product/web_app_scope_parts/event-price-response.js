// Receives one already-grouped disclosure and same-calendar in-memory series.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.IS2ScopeParts ||= {}).eventPriceResponse = factory();
})(globalThis, function () {
  'use strict';
  const missing = reason => ({ value: null, reason });
  const result = value => Number.isFinite(value) ? { value, reason: null } : missing('INVALID_RETURN');
  function utc(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|\+00:00)$/.test(value)) return NaN;
    const t = Date.parse(value);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === value.slice(0, 19) ? t : NaN;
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
  function calculate(group, calendar, company, market, sector) {
    const original = group?.filings?.find(f => f.eventId === group.eventId && !f.amended);
    if (!original) return { anchor: null, reason: 'ORIGINAL_UNAVAILABLE', windows: [] };
    const accepted = utc(original.accepted_at);
    if (!Number.isFinite(accepted)) return { anchor: null, reason: 'ACCEPTANCE_TIME_MISSING', windows: [] };
    const sessions = calendar.sessions;
    let previous = utc(calendar.previousClose);
    if (!Number.isFinite(previous) || !Array.isArray(sessions)) throw new TypeError('INVALID_CALENDAR');
    const before = accepted < previous;
    let previousDay = '';
    for (const session of sessions) {
      const close = utc(session.closeAt);
      if (!Number.isFinite(close) || close <= previous || session.day !== session.closeAt.slice(0, 10) || session.day <= previousDay)
        throw new TypeError('INVALID_CALENDAR');
      previous = close;
      previousDay = session.day;
    }
    const anchor = sessions.findIndex(s => accepted < utc(s.closeAt));
    if (before || anchor < 0) return { anchor: null, reason: 'CALENDAR_COVERAGE', windows: [] };
    const windows = [1, 5].map(offset => {
      const start = sessions[anchor - 1]?.day ?? null, end = sessions[anchor + offset]?.day ?? null;
      const ret = s => start && end ? change(s, start, end) : missing('WINDOW_TOO_SHORT');
      const stock = ret(company);
      const excess = benchmark => {
        if (stock.reason) return missing(stock.reason);
        const base = ret(benchmark);
        if (base.reason) return base;
        if (!company.currency || !company.basis || company.currency !== benchmark.currency || company.basis !== benchmark.basis)
          return missing('BASIS_MISMATCH');
        return result(stock.value - base.value);
      };
      return { offset, start, end, stock, marketExcess: excess(market), sectorExcess: excess(sector) };
    });
    return { anchor: sessions[anchor].day, reason: null, windows };
  }
  return Object.freeze({ calculate });
});
