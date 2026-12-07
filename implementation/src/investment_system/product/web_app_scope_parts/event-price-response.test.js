const test = require('node:test');
const assert = require('node:assert/strict');
const { calculate } = require('./event-price-response');
const { syntheticPack } = require('./private-pack-synthetic');
function inputs() {
  const {market_snapshot, company_prices} = syntheticPack().sections;
  const snapshot = market_snapshot.snapshot;
  const sessions = snapshot.sessions.slice(-8);
  const company = {...company_prices.SYN001, bars:sessions.map((day,i) => ({day, close:String(100+i)}))};
  const original = {eventId:'a', amended:false, event_date:sessions[0], filing_date:sessions[1]};
  const group = {eventId:'a', filings:[{eventId:'b',amended:true},original]};
  const proof = {splitDays:[], marketCurrency:'USD', marketReturnType:'PRICE'};
  return {group,snapshot,company,proof,sessions,original,run:()=>calculate(group,snapshot,company,proof)};
}
test('synthetic hookup index and both return windows', () => {
  const {run,snapshot,sessions,company}=inputs();
  for (const basis of ['RAW','SPLIT_ADJUSTED']) {
    company.basis=basis;
    const r=run();
    assert.deepEqual([r.anchor,r.currency,r.basis],[sessions[1],'USD',basis]);
    for (const w of r.windows) {
      const end=w.offset+1;
      assert.equal(w.stock.value,(100+end)/100-1);
      assert.equal(w.marketExcess.value,w.stock.value-(snapshot.market[sessions[end]].close/snapshot.market[sessions[0]].close-1));
      assert.deepEqual(w.sectorExcess,{value:null,reason:'SECTOR_UNASSIGNED'});
    }
  }
});
test('split coverage, metadata and benchmark gaps', () => {
  const {run,company,proof,snapshot,sessions}=inputs();
  delete proof.splitDays;
  assert.equal(run().windows[0].stock.reason,'SPLIT_HISTORY_UNKNOWN');
  proof.splitDays=[sessions[5]];
  assert.equal(run().windows[1].stock.reason,'CORPORATE_ACTION_IN_WINDOW');
  delete snapshot.market[sessions[1]];
  assert.equal(run().windows[0].marketExcess.reason,'BAR_MISSING');
  company.currency=null;
  assert.equal(run().windows[0].stock.reason,'BASIS_UNKNOWN');
});
test('filing date, non-session day, short calendar, halt and original group', () => {
  const {group,original,snapshot,company,run,sessions}=inputs();
  original.filing_date=null;
  assert.equal(run().reason,'FILING_DATE_MISSING');
  original.filing_date=sessions[2];
  snapshot.sessions=snapshot.sessions.filter(d=>d!==sessions[2]);
  assert.equal(run().anchor,sessions[3]);
  company.haltedDays=[sessions[1]];
  assert.equal(run().windows[0].stock.reason,'TRADING_HALT');
  assert.equal(run().windows[1].stock.reason,'WINDOW_TOO_SHORT');
  assert.equal(calculate(group,null,company).reason,'INVALID_CALENDAR');
  group.filings.pop();
  assert.equal(run().reason,'ORIGINAL_UNAVAILABLE');
});
