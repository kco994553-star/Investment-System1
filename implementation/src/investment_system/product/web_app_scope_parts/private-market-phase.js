// Offline research proposal. The caller supplies one pinned private price snapshot.
'use strict';
const GROUPS = Object.freeze({
  EARLY: Object.freeze(['FINANCIALS', 'CONSUMER_DISCRETIONARY']),
  MID: Object.freeze(['INFORMATION_TECHNOLOGY', 'INDUSTRIALS', 'TELECOMMUNICATIONS']),
  LATE: Object.freeze(['ENERGY', 'MATERIALS']),
  DEFENSIVE: Object.freeze(['CONSUMER_STAPLES', 'HEALTH_CARE', 'UTILITIES'])
});
const unavailable = (reason, coverage = {}) => ({status:'UNAVAILABLE', reason, ...coverage});
const positive = n => Number.isFinite(n) && n > 0;
function instant(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s)) return NaN;
  const ms = Date.parse(s);
  return Number.isFinite(ms) && new Date(ms).toISOString().replace('.000Z','Z') === s ? ms : NaN;
}
// Each published vintage declares the earliest time this exact value could have been used.
function value(snapshot, series, index, cutoff) {
  const bar = series?.[snapshot.sessions.at(index)];
  const available = instant(bar?.available_at);
  return bar?.complete === true && positive(bar.close) && available <= cutoff ? bar.close : null;
}
function market(snapshot, cutoff) {
  if (snapshot.sessions.length < 200) return unavailable('INDEX_HISTORY_LT_200');
  const index = snapshot.market;
  const closes = snapshot.sessions.slice(-200).map((_, i) => value(snapshot,index,i - 200,cutoff));
  if (closes.includes(null)) return unavailable('INDEX_INPUT_MISSING');
  const members = snapshot.members;
  if (!Array.isArray(members) || members.some(m => !m || typeof m.issuer_id !== 'string' || !m.issuer_id)
      || new Set(members.map(m => m.issuer_id)).size !== members.length) return unavailable('INVALID_ROSTER');
  let eligible = 0, rising = 0, priorRising = 0;
  for (const m of members) {
    const p = [-1,-22,-43].map(i => value(snapshot,m.prices,i,cutoff));
    if (p.includes(null)) continue;
    eligible++;
    if (p[0] > p[1]) rising++;
    if (p[1] > p[2]) priorRising++;
  }
  const coverage = {eligible,total:members.length};
  if (eligible < 5 || eligible * 5 < members.length * 4) return unavailable('BREADTH_COVERAGE',coverage);
  const mean = closes.reduce((a,b) => a+b,0) / 200;
  const level = closes.at(-1) - mean, delta = rising - priorRising;
  if (!level || !delta) return unavailable('ON_BOUNDARY',{...coverage,rising,priorRising});
  const phase = level > 0 ? (delta > 0 ? 'RISING' : 'TOPPING') : (delta > 0 ? 'BOTTOMING' : 'FALLING');
  const levelFraction = level / mean;
  const breadthChange = delta / eligible;
  const movement = Math.abs(levelFraction) + Math.abs(breadthChange);
  const entryAxis = Math.sign(levelFraction) === Math.sign(breadthChange) ? levelFraction : breadthChange;
  const progress = Math.abs(entryAxis) / movement;
  const stage = progress < 1 / 3 ? 'EARLY' : progress < 2 / 3 ? 'MIDDLE' : 'LATE';
  return {status:'ESTIMATED',phase,stage,...coverage,rising,priorRising,above_sma200:level>0,
    distance_from_sma200_pct:100 * levelFraction, breadth_change_pp:100 * breadthChange};
}
function rel(snapshot, sector, end, horizon, cutoff) {
  const a = value(snapshot,sector,end,cutoff), b = value(snapshot,sector,end-horizon,cutoff);
  const m = value(snapshot,snapshot.market,end,cutoff), n = value(snapshot,snapshot.market,end-horizon,cutoff);
  if ([a,b,m,n].includes(null)) return null;
  // Unrounded difference in percentage points. Ties at an endpoint pair remain exact.
  return 100 * (a/b - m/n);
}
function leadership(snapshot, end, cutoff) {
  const rows = {}, candidates = [];
  for (const [id, members] of Object.entries(GROUPS)) {
    let shortSum = 0, longSum = 0, count = 0;
    for (const key of members) {
      const series = snapshot.sectors?.[key];
      const short = rel(snapshot,series,end,21,cutoff), long = rel(snapshot,series,end,63,cutoff);
      if (short === null || long === null) { rows[key] = unavailable('SECTOR_OR_MARKET_INPUT'); continue; }
      const state = short > 0 ? (long > 0 ? 'LEADING' : 'IMPROVING') : (long > 0 ? 'WEAKENING' : 'LAGGING');
      rows[key] = {status:'ESTIMATED',state, excess_1m_pp:short,excess_3m_pp:long};
      shortSum += short; longSum += long; count++;
    }
    if (count === members.length) candidates.push({id,short:shortSum/count,long:longSum/count});
  }
  if (candidates.length !== 4) return {rows, leader:null, reason:'GROUP_COVERAGE'};
  candidates.sort((a,b) => b.short-a.short);
  const [first,second] = candidates;
  return {rows,reason:null,leader:first.short > 0 && first.short > second.short && first.long > 0 ? first.id : null};
}
function rotation(snapshot, cutoff) {
  if (snapshot.sessions.length < 64) return unavailable('SECTOR_HISTORY_LT_64');
  const now = leadership(snapshot,-1,cutoff);
  if (now.reason) return unavailable(now.reason,{sectors:now.rows});
  if (snapshot.sessions.length < 85) return unavailable('PRIOR_HISTORY_LT_85',{sectors:now.rows});
  const previousCutoff = instant(snapshot.previous_as_of);
  if (!Number.isFinite(previousCutoff) || previousCutoff >= cutoff ||
      snapshot.previous_as_of.slice(0,10) < snapshot.sessions.at(-22) ||
      snapshot.previous_as_of.slice(0,10) >= snapshot.sessions.at(-21)) {
    return unavailable('PRIOR_CUTOFF',{sectors:now.rows});
  }
  const past = leadership(snapshot,-22,previousCutoff);
  if (past.reason) return unavailable('PRIOR_GROUP_COVERAGE',{sectors:now.rows});
  const active = !!(now.leader && past.leader && now.leader !== past.leader);
  return {status:active?'ROTATING':'INDISTINCT',current:active?now.leader:null,
    previous:active?past.leader:null,sectors:now.rows};
}
function calculate(audience, snapshot) {
  // Do not dereference a price object in the public branch.
  if (audience !== 'PRIVATE') return {status:'PRIVATE_ONLY'};
  const cutoff = instant(snapshot?.as_of), days=snapshot?.sessions;
  if (!Number.isFinite(cutoff) || !Array.isArray(days) || !days.length ||
      days.some((d,i) => !Number.isFinite(instant(d+'T00:00:00Z')) || d>snapshot.as_of.slice(0,10) || (i>0 && d<=days[i-1])) ||
      days.at(-1)!==snapshot.session_day) return unavailable('CUTOFF_OR_CALENDAR');
  return {as_of:snapshot.as_of, session_day:snapshot.session_day,market:market(snapshot,cutoff),rotation:rotation(snapshot,cutoff)};
}
module.exports = Object.freeze({calculate,GROUPS});
