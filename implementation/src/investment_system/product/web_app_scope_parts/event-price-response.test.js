const test = require('node:test');
const assert = require('node:assert/strict');
const { calculate } = require('./event-price-response');
const days = ['2026-11-25','2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07'];
const calendar = {previousClose: '2026-11-24T21:00:00Z', sessions: days.map(day => ({day, closeAt: day + (day.endsWith('-27') ? 'T18' : 'T21') + ':00:00Z'}))};
const series = step => ({currency:'USD', basis:'RAW', bars:days.map((day,i) => ({day, close:String(100+i*step)}))});
const original = {eventId:'issuer/base', amended:false, accepted_at:'2026-11-27T17:59:59Z'};
const amendment = {eventId:'issuer/amend', amended:true, accepted_at:'2026-12-01T19:00:00Z'};
const group = {eventId:original.eventId, filings:[amendment, original]};
const run = (stock=series(5), market=series(2), sector=series(1)) => calculate(group, calendar, stock, market, sector);
test('one original anchor for the group, two aligned windows and arithmetic excess', () => {
  const r = run();
  assert.equal(r.anchor, days[1]);
  for (const [i,w] of r.windows.entries()) {
    const n = [2,6][i];
    assert.deepEqual([w.start,w.end],[days[0],days[n]]);
    for (const [actual,expected] of [[w.stock,5*n],[w.marketExcess,3*n],[w.sectorExcess,4*n]]) {
      assert.equal(actual.reason,null);
      assert.ok(Math.abs(actual.value-expected/100)<1e-12);
    }
  }
});
test('early close boundary, weekend, coverage and missing original', () => {
  const at = accepted_at => calculate({...group, filings:[{...original,accepted_at}]},calendar);
  for (const t of ['2026-11-27T18:00:00Z','2026-11-28T09:00:00Z']) assert.equal(at(t).anchor, days[2]);
  assert.equal(at('2026-11-20T18:00:00Z').reason,'CALENDAR_COVERAGE');
  assert.equal(at('2026-12-04T18:00:00Z').windows[1].stock.reason,'WINDOW_TOO_SHORT');
  assert.equal(calculate({...group, filings:[amendment]},calendar).reason,'ORIGINAL_UNAVAILABLE');
});
test('independent comparator coverage, halted endpoint, invalid and duplicate closes', () => {
  const market=series(2),sector=series(1);
  market.bars.splice(2,1);
  sector.haltedDays=[days[6]];
  const r=run(series(5),market,sector);
  assert.equal(r.windows[0].marketExcess.reason,'BAR_MISSING');
  assert.deepEqual(r.windows[1].sectorExcess,{value:null,reason:'TRADING_HALT'});
  assert.equal(r.windows[1].marketExcess.reason,null);
  assert.equal(run(series(5),{...market,basis:'ADJUSTED'}).windows[1].marketExcess.reason,'BASIS_MISMATCH');
  const stock=series(1);
  stock.bars[0].close=null;
  assert.equal(run(stock).windows[0].stock.reason,'INVALID_CLOSE');
  stock.bars.push(stock.bars[0]);
  assert.equal(run(stock).windows[0].stock.reason,'DUPLICATE_BAR');
});
