// Synthetic research only. A geometry producer supplies frozen boundaries at knownDay.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).patternFollowup = api;
})(globalThis, function () {
  'use strict';
  function replay(audience, sessions, bars, day, objects, profile) {
    if (audience !== 'PRIVATE') return {reason:'PRIVATE_ONLY'};
    const dates=sessions.filter(d=>d<=day);
    if (!dates.length || dates.at(-1)!==day || dates.some((d,i)=>i && d<=dates[i-1]))
      return {day,objects:null,reason:'SESSION_GAP'};
    if (!profile || ![profile.wait,profile.observe].every(n=>Number.isInteger(n)&&n>0))
      return {day,objects:null,reason:'RULE_PROFILE_PENDING'};
    const rows=[];
    const seen=new Set();
    for(const o of objects.filter(o=>o.knownDay<=day)){
      const start=dates.indexOf(o.knownDay);
      if (start<0 || !o.id || seen.has(o.id) || !['UP','DOWN'].includes(o.direction)
          || ![o.confirm,o.invalidate].every(Number.isFinite)
          || (o.direction==='UP'?o.confirm<=o.invalidate:o.confirm>=o.invalidate))
        throw Error('INVALID_GEOMETRY');
      seen.add(o.id);
      const confirmSlope=o.confirmSlope ?? 0, invalidSlope=o.invalidSlope ?? 0;
      if(!Number.isFinite(confirmSlope)||!Number.isFinite(invalidSlope))throw Error('INVALID_GEOMETRY');
      let lastIndex=start;
      let state='FORMED',reason=null,confirmedDay=null,confirmationIndex=null;
      for(let i=start;i<dates.length;i++){
        lastIndex=i;
        const b=bars[dates[i]];
        if (!b || b.complete!==true || !Number.isFinite(b.close) || b.close<=0){
          state=null;reason='SESSION_GAP';break;
        }
        if(i===start)continue;
        const up=o.direction==='UP';
        const confirm=o.confirm+confirmSlope*(i-start), invalidate=o.invalidate+invalidSlope*(i-start);
        if(state==='FORMED' && (up ? confirm<=invalidate : confirm>=invalidate)){state='EXPIRED';break;}
        const invalid=up?b.close<invalidate:b.close>invalidate;
        if(state==='FORMED'){
          if(i-start>profile.wait){state='EXPIRED';break;}
          if(invalid){state='INVALIDATED';break;}
          if(up?b.close>confirm:b.close<confirm){
            state='CONFIRMED_OBSERVING';confirmedDay=dates[i];confirmationIndex=i;
          }
        }else{
          if(invalid){state='FAILED';break;}
          if(i-confirmationIndex>=profile.observe){state='OBSERVATION_ENDED';break;}
        }
      }
      rows.push({id:o.id,kind:o.kind,direction:o.direction,day,state,reason,confirmedDay,knownDay:o.knownDay,
        endedDay:state && !['FORMED','CONFIRMED_OBSERVING'].includes(state)?dates[lastIndex]:null,
        boundaryDay:dates[lastIndex],confirmLine:o.confirm+confirmSlope*(lastIndex-start),
        invalidLine:o.invalidate+invalidSlope*(lastIndex-start)});
    }
    const active=rows.filter(r=>r.state==='FORMED'||r.state==='CONFIRMED_OBSERVING');
    active.sort((a,b)=>Number(b.state==='CONFIRMED_OBSERVING')-Number(a.state==='CONFIRMED_OBSERVING')
      || (a.id<b.id?-1:1));
    return {day,objects:rows,displayOrder:active.map(r=>r.id),
      confirmedOnly:active.filter(r=>r.state==='CONFIRMED_OBSERVING').map(r=>r.id),reason:null};
  }
  return {replay};
});
