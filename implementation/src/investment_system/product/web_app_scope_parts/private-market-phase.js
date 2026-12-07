// Offline research proposal. The caller supplies one pinned private price snapshot.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).privateMarketPhase = api;
})(globalThis, function () {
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
    const sectors = Object.fromEntries(Object.entries(now.rows).map(([key,row]) =>
      [key,{...row,previous_state:past.rows[key]?.state ?? null}]));
    const active = !!(now.leader && past.leader && now.leader !== past.leader);
    return {status:active?'ROTATING':'INDISTINCT',current:active?now.leader:null,
      previous:active?past.leader:null,sectors};
  }
  // Daily observations are frozen at their own close, including an explicit INDISTINCT.
  function rotationTimeline(days, observations, markets, monthEnds) {
    const candidates = {NONE:null,TEN_SESSIONS:null,SMA_BAND:null,MONTH_END:null};
    const changes = [];
    let last, streak = 0, segment = null;
    for (const day of days) {
      const obs = observations[day];
      const valid = obs?.session_day === day && Number.isFinite(instant(obs.as_of))
        && obs.as_of.slice(0,10) === day;
      const leader = valid && obs.status === 'INDISTINCT' && obs.current === null ? null
        : valid && obs.status === 'ROTATING' && Object.hasOwn(GROUPS,obs.current) ? obs.current : undefined;
      if (leader === undefined) {
        if (segment) segment.end_reason = 'DATA_GAP';
        last = undefined;
        streak = 0;
        segment = null;
        continue;
      }
      if (leader !== last) {
        if (segment) segment.end_reason = 'NEXT_CHANGE';
        segment = last === undefined ? null : {day,from:last,to:leader,sessions:0,end_reason:'ONGOING'};
        if (segment) changes.push(segment);
        streak = 0;
      }
      last = leader;
      streak++;
      if (segment) segment.sessions = streak;
      for (const mode of Object.keys(candidates)) {
        if (qualifies(mode,streak,markets[day],monthEnds.has(day)) && candidates[mode]?.leader !== leader)
          candidates[mode] = {leader,confirmed_day:day};
      }
    }
    return {session_day:days.at(-1), consecutive_sessions:streak || null,
      consecutive_is_lower_bound:streak ? segment === null : null, confirmed:null,
      confirmation_reason:'OWNER_SELECTION_PENDING', candidates, changes};
  }
  function qualifies(mode,streak,market,monthEnd) {
    return mode === 'NONE' || (mode === 'TEN_SESSIONS' && streak >= 10)
      || (mode === 'SMA_BAND' && market?.status === 'ESTIMATED'
        && Number.isFinite(market.distance_from_sma200_pct) && Math.abs(market.distance_from_sma200_pct) > 2)
      || (mode === 'MONTH_END' && monthEnd);
  }
  function calculate(audience, snapshot, history) {
    // Do not dereference a price object in the public branch.
    if (audience !== 'PRIVATE') return {status:'PRIVATE_ONLY'};
    const cutoff = instant(snapshot?.as_of), days=snapshot?.sessions;
    if (!Number.isFinite(cutoff) || !Array.isArray(days) || !days.length ||
        days.some((d,i) => !Number.isFinite(instant(d+'T00:00:00Z')) || d>snapshot.as_of.slice(0,10) || (i>0 && d<=days[i-1])) ||
        days.at(-1)!==snapshot.session_day) return unavailable('CUTOFF_OR_CALENDAR');
    const current = market(snapshot,cutoff);
    const session = snapshot.session_day;
    const observations = {...history?.observations, [session]:current};
    const monthEnds = new Set(history?.monthEnds || []);
    const comparison = compareBuffers(audience,days,observations,monthEnds);
    const daily = rotation(snapshot,cutoff);
    const timeline = rotationTimeline(days,{...history?.rotations,
      [session]:{...daily,session_day:session,as_of:snapshot.as_of}},observations,monthEnds);
    return {as_of:snapshot.as_of, session_day:session, market:current, rotation:{...daily,...timeline},
      confirmation:comparison.rows.at(-1), candidate_years:comparison.years};
  }

  // The caller passes the complete ordered session calendar, including unavailable observations.
  function compareBuffers(audience, calendar, observations, monthEnds) {
    if (audience !== 'PRIVATE') return {status:'PRIVATE_ONLY'};
    const modes = ['NONE','TEN_SESSIONS','SMA_BAND','MONTH_END'];
    const confirmed = Object.fromEntries(modes.map(mode => [mode,null]));
    const rows = [], years = {};
    let previous = null, streak = 0;
    for (const [index, day] of calendar.entries()) {
      if (!Number.isFinite(instant(day+'T00:00:00Z')) || (index && day <= calendar[index-1]))
        throw Error('INVALID_CALENDAR');
      const obs = observations[day];
      const phase = obs?.status === 'ESTIMATED' ? obs.phase : null;
      if (phase && (!['RISING','TOPPING','BOTTOMING','FALLING'].includes(phase)
          || !Number.isFinite(obs.distance_from_sma200_pct))) throw Error('INVALID_OBSERVATION');
      streak = phase ? (phase === previous ? streak+1 : 1) : 0;
      previous = phase;
      const year = day.slice(0,4);
      years[year] ??= Object.fromEntries(modes.map(mode => [mode,{changes:0,delay_sessions:0}]));
      for (const mode of modes) {
        if (!phase || !qualifies(mode,streak,obs,monthEnds.has(day)) || confirmed[mode] === phase) continue;
        if (confirmed[mode] !== null) {
          years[year][mode].changes++;
          years[year][mode].delay_sessions += streak-1;
        }
        confirmed[mode] = phase;
      }
      rows.push({day, provisional:phase, provisional_sessions:streak, confirmed:null,
        confirmation_reason:'OWNER_SELECTION_PENDING', candidates:{...confirmed}});
    }
    for (const stats of Object.values(years)) for (const x of Object.values(stats))
      x.mean_delay_sessions = x.changes ? x.delay_sessions/x.changes : null;
    return {rows,years};
  }
  return Object.freeze({calculate,compareBuffers,GROUPS});
});
