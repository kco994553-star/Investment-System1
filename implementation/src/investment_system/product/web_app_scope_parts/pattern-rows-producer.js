// Private runner only. Inputs are the same-day replay and completed zone inventory.
'use strict';
const { replay } = require('./pattern-followup.js');

function missingZones(reason) {
  return {support:{bp:null, reason}, resistance:{bp:null, reason},
    inside_zone:null, has_upper_resistance:null};
}

function zoneFields(close, zones) {
  if (!Number.isFinite(close) || close <= 0) return missingZones('PRICE_UNCONFIRMED');
  if (!Array.isArray(zones)) return missingZones('ZONE_SOURCE_MISSING');
  let support = Infinity, resistance = Infinity, inside = false, upper = false;
  for (const zone of zones) {
    if (!zone) return missingZones('ZONE_INPUT_INVALID');
    const {role, low, high} = zone;
    if (!['SUPPORT','RESISTANCE','MIXED'].includes(role) ||
        !Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high < low)
      return missingZones('ZONE_INPUT_INVALID');
    inside ||= low <= close && close <= high;
    if (role !== 'RESISTANCE' && low <= close)
      support = Math.min(support, Math.max(0, close - high));
    if (role !== 'SUPPORT' && high >= close) {
      resistance = Math.min(resistance, Math.max(0, low - close));
      upper ||= high > close;
    }
  }
  const distance = (gap, absent) => Number.isFinite(gap)
    ? {bp:gap / close * 10000, reason:null} : {bp:null, reason:absent};
  return {support:distance(support,'NO_ACTIVE_SUPPORT'), resistance:distance(resistance,'NO_ACTIVE_RESISTANCE'),
    inside_zone:inside, has_upper_resistance:upper};
}

function missingRow(company_id, reason) {
  return {company_id, evaluated_kinds:null, live_objects:null, reason, ...missingZones(reason)};
}

function patternRows(audience, evaluation_day, roster, inputs) {
  if (audience !== 'PRIVATE') return {reason:'PRIVATE_ONLY'};
  if (!/^\d{4}-\d\d-\d\d$/.test(evaluation_day) ||
      !roster.every(id => typeof id === 'string' && id.length) || new Set(roster).size !== roster.length)
    throw Error('INVALID_SNAPSHOT');
  const rows = roster.map(company_id => {
    const input = inputs.get(company_id);
    if (!input) return missingRow(company_id, 'SOURCE_MISSING');
    if (input.day !== evaluation_day) return missingRow(company_id, 'EVALUATION_DAY_MISMATCH');
    if (input.reason) return missingRow(company_id, input.reason);
    const {sessions, bars, geometry, profile, evaluatedKinds, activeZones} = input;
    const last = bars?.[evaluation_day];
    if (last?.complete !== true || (!Array.isArray(sessions) || !sessions.includes(evaluation_day))) return missingRow(company_id,'SESSION_GAP');
    if (!Number.isFinite(last.close) || last.close <= 0) return missingRow(company_id,'PRICE_UNCONFIRMED');
    const zones = zoneFields(last.close, activeZones);
    if (!Array.isArray(geometry) || !Array.isArray(evaluatedKinds))
      return {...missingRow(company_id,'PATTERN_SOURCE_MISSING'), ...zones};
    const invalidGeometry = () => ({...missingRow(company_id,'INVALID_GEOMETRY'), ...zones});
    if (geometry.some(o => !o || typeof o.knownDay !== 'string' ||
        (o.knownDay <= evaluation_day && (typeof o.id !== 'string' || typeof o.kind !== 'string'))))
      return invalidGeometry();
    let result;
    try {
      result = replay(audience, sessions, bars, evaluation_day, geometry, profile);
    } catch (error) {
      if (error.message === 'INVALID_GEOMETRY') return invalidGeometry();
      throw error;
    }
    if (result.reason) return {...missingRow(company_id,result.reason), ...zones};
    const unknown = new Set(result.objects.filter(o => o.reason).map(o => o.kind));
    const kinds = [...new Set(evaluatedKinds)].filter(kind => !unknown.has(kind)).sort();
    const live = result.objects.filter(o => kinds.includes(o.kind) &&
      ['FORMED','CONFIRMED_OBSERVING'].includes(o.state)).sort((a,b) => a.id.localeCompare(b.id));
    return {company_id, evaluated_kinds:kinds, live_objects:live.map(({kind,direction,state}) =>
      ({kind,direction,state})), reason:unknown.size ? 'PARTIAL_PATTERN_INPUT' : null, ...zones};
  });
  return {asOf:evaluation_day, pattern_rows:rows};
}

module.exports = {patternRows};
