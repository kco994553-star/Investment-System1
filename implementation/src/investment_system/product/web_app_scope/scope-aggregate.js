/* Stage-0 scope screen (SCREEN_SPEC_20261129.md v4, 0단계 미리보기 · 예시 자료): the pure rules, no DOM.
   - scope membership (§2: market, sector, sub-industry, 「그 밖 (분류 전)」 at market or sector level);
   - group statistics (§5.2, Codex screen-scope-stats/1): valid values only, before any filter; median = middle value or the
     mean of the two middle values; deciles only at 10 or more valid values, ascending value, ties by the fixed ASCII company
     id, q = floor(N/10) per bucket and the remainder to D1 first; D10 is the largest values; 「그 밖」 gets no statistics;
   - the official tie rule for every rank column (owner 11/30; Codex official-ticker-key/1): own valid total descending, then
     the official symbol, then the row key, ascending; the issuer's representative row only; ranks 1, 2, 3 … with no gaps;
   - the filter verdict (§5.2): conditions joined by AND; one false = unmet, all true = met, otherwise undetermined; the list
     only narrows, ranks and statistics stay those of the whole scope;
   - the QGV settings preview (§5.3): axis weights that always sum to 100, the preview total and the before/after summary.
   Values are exact decimal strings (the contract's form) and are compared as exact decimals, never as floats or text.
   NA (null) is never 0. Node-requirable for tools/web_app_scope_aggregate_node_test.js; in the page it is IS2Scope.aggregate. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{const S=root.IS2Scope=root.IS2Scope||{};S.aggregate=api;}})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';

/* ---------- exact decimals: {n: BigInt, s: scale} = n / 10^s ---------- */
const DEC=/^-?\d+(?:\.\d+)?$/;
function isDec(v){return typeof v==='string'&&DEC.test(v);}
function dec(v){
 if(!isDec(v))throw Error('DECIMAL_INVALID');
 const neg=v[0]==='-',t=neg?v.slice(1):v,[i,f='']=t.split('.'),n=BigInt(i+f);
 return{n:neg?-n:n,s:f.length};
}
function scaleTo(a,s){return a.n*10n**BigInt(s-a.s);}
function cmp(a,b){const s=Math.max(a.s,b.s),x=scaleTo(a,s),y=scaleTo(b,s);return x<y?-1:x>y?1:0;}
function add(a,b){const s=Math.max(a.s,b.s);return{n:scaleTo(a,s)+scaleTo(b,s),s};}
function half(a){return a.n%2n===0n?{n:a.n/2n,s:a.s}:{n:a.n*5n,s:a.s+1};}
function str(a){
 const neg=a.n<0n;let d=(neg?-a.n:a.n).toString();
 if(a.s>0){d=d.padStart(a.s+1,'0');d=d.slice(0,d.length-a.s)+'.'+d.slice(d.length-a.s);d=d.replace(/\.?0+$/,'');}
 return(neg&&d!=='0'?'-':'')+d;
}
// Normalised spelling of a decimal string ("55.0" -> "55"): how two exact values are compared as text.
function norm(v){return v===null||v===undefined?null:str(dec(v));}

/* ---------- scopes ---------- */
// scope: {kind:'market'} | {kind:'sector',sector} | {kind:'industry',sector,industry} | {kind:'other',sector:null|id}
// 「그 밖」 of the market = unclassified + conflict; of a sector = its sector_only. outside is in the market list only (#642).
function inScope(row,scope){
 switch(scope.kind){
  case'market':return true;
  case'sector':return row.sector_id===scope.sector;
  case'industry':return row.industry_id===scope.industry;
  case'other':return scope.sector===null||scope.sector===undefined
   ?row.classification_status==='unclassified'||row.classification_status==='conflict'
   :row.sector_id===scope.sector&&row.classification_status==='sector_only';
  default:throw Error('SCOPE_INVALID');
 }
}
function members(rows,scope){return rows.filter(r=>inScope(r,scope));}
// 「그 밖 (분류 전)」: no group statistics, no median line or decile conditions, no new in-group rank (owner 11/30).
function statsAllowed(scope){return scope.kind!=='other';}

/* ---------- statistics (screen-scope-stats/1) ---------- */
function asc(a,b){return a<b?-1:a>b?1:0;}
// Valid values of one metric, ascending, ties by the fixed ASCII company id: [{id, d}].
function ordered(rows,metric){
 return rows.filter(r=>r[metric]!==null&&r[metric]!==undefined).map(r=>({id:r.company_id,d:dec(r[metric])}))
  .sort((a,b)=>cmp(a.d,b.d)||asc(a.id,b.id));
}
function medianOf(list){
 const n=list.length;if(!n)return null;
 return n%2?list[(n-1)/2].d:half(add(list[n/2-1].d,list[n/2].d));
}
function bucketSizes(n){if(n<10)return null;const q=Math.floor(n/10),r=n%10;return Array.from({length:10},(_,i)=>q+(i<r?1:0));}
function decileBuckets(list){
 const sizes=bucketSizes(list.length);if(!sizes)return null;
 const out=[];let at=0;for(const k of sizes){out.push(list.slice(at,at+k).map(x=>x.id));at+=k;}return out;
}
/* stats(rows, metric) for rows already narrowed to one scope: {members, valid, sum, median, mean, buckets}. sum and median are
   exact decimal strings (null when nothing is valid); mean is a number for display only (sum / valid); buckets are ten lists of
   company ids or null under 10 valid values. */
function stats(rows,metric){
 const list=ordered(rows,metric),valid=list.length;
 const sum=valid?list.reduce((acc,x)=>add(acc,x.d),{n:0n,s:0}):null,med=medianOf(list);
 return{members:rows.length,valid,sum:sum?str(sum):null,median:med?str(med):null,mean:sum?Number(str(sum))/valid:null,buckets:decileBuckets(list)};
}
// company id -> decile number 1..10 (only with 10 or more valid values).
function decileIndex(rows,metric){
 const b=decileBuckets(ordered(rows,metric)),out=new Map();if(!b)return null;
 b.forEach((ids,i)=>ids.forEach(id=>out.set(id,i+1)));return out;
}

/* ---------- ranks: the official tie rule ---------- */
/* officialRanks(rows, scoreOf) -> Map rank_key -> rank. Eligible: the representative row (rank_key === representative_key) with a
   valid score. Order: score descending, rank_symbol ascending, rank_key ascending (input order never matters). Other rows (share
   classes pointing at another representative, missing scores) have no rank: null, never a guess. */
function officialRanks(rows,scoreOf=r=>r.total){
 const eligible=[];
 for(const r of rows){if(r.rank_key===r.representative_key){const s=scoreOf(r);if(s!==null&&s!==undefined)eligible.push({r,d:dec(s)});}}
 eligible.sort((a,b)=>-cmp(a.d,b.d)||asc(a.r.rank_symbol,b.r.rank_symbol)||asc(a.r.rank_key,b.r.rank_key));
 const out=new Map();eligible.forEach((x,i)=>out.set(x.r.rank_key,i+1));return out;
}

/* ---------- filter (§5.2) ---------- */
/* A condition is one of
   {kind:'median', metric, side:'ge'|'le', group?}   median line of the comparison group (ties included)
   {kind:'decile', metric, deciles:[1..10], group?}  decile buckets of the comparison group
     group (screen spec decision 102): absent = the current scope (what the cards on the screen show);
     'market' = the whole population, 'sector' = each company's own sector, 'industry' = each company's own industry.
     A grouped condition is measured over allRows (every row of the population), never over the narrowed scope, with the
     same median and decile rules as stats(); a company with no such group (no sector or industry yet), or whose group has
     no valid value (median) or under 10 valid values (decile), is undetermined (null), never a guess.
   {kind:'range', metric, min, max}             value range, both ends included (decimal strings or null)
   {kind:'sector', ids:[…]} / {kind:'industry', ids:[…]}
   {kind:'country', basis:'headquarters'|'incorporation', codes:[code|''|'*']}   '' = 미상 (no value), '*' = 자료 없음 (not collected)
   {kind:'form', groups:['domestic'|'foreign'|'other'|''|'*']}
   {kind:'v_available'} / {kind:'inc_ne_hq'}
   {kind:'company', ids:[…]}                    the listed companies only (★ 즐겨찾기만: the screen passes this device's list)
   verdict(row) is true, false or null (undetermined). */
const FORMS={'10-K':'domestic','20-F':'foreign','40-F':'foreign','OTHER':'other'};
const collected=(r)=>r.country_tags_available!==false;
// Reporting-form group of a row: '*' not collected, '' 미상 (no value or a form the dictionary does not know).
function formGroup(r){if(!collected(r))return'*';const f=r.reporting_form;return f===null||f===undefined?'':Object.hasOwn(FORMS,f)?FORMS[f]:'';}
function countryKey(r,basis){if(!collected(r))return'*';const v=r[basis==='incorporation'?'incorporation_code':'headquarters_code'];return v===null||v===undefined?'':v;}
const GROUPS=['market','sector','industry'];
function groupKey(r,group){const k=group==='market'?'*':group==='sector'?r.sector_id:r.industry_id;return k===null||k===undefined?null:k;}
// Per comparison group of a grouped condition: Map key -> {median: decimal|null, index: Map id -> decile | null}, for the
// groups the scope's rows belong to only.
function groupStats(cond,scopeRows,allRows){
 if(!GROUPS.includes(cond.group))throw Error('CONDITION_INVALID');
 if(!Array.isArray(allRows))throw Error('ALL_ROWS_REQUIRED');
 const want=new Set(scopeRows.map(r=>groupKey(r,cond.group)).filter(k=>k!==null)),by=new Map();
 for(const r of allRows){const k=groupKey(r,cond.group);if(k===null||!want.has(k))continue;if(!by.has(k))by.set(k,[]);by.get(k).push(r);}
 const out=new Map();
 for(const[k,rows]of by){
  if(cond.kind==='median'){const st=stats(rows,cond.metric);out.set(k,{median:st.median===null?null:dec(st.median),index:null,valid:st.valid});}
  else{const list=ordered(rows,cond.metric),b=decileBuckets(list),index=b?new Map():null;if(b)b.forEach((ids,i)=>ids.forEach(id=>index.set(id,i+1)));out.set(k,{median:null,index,valid:list.length});}
 }
 return out;
}
/* usable(cond, scope, scopeRows, allRows?) -> {ok, reason?, stats?, groups?}. A grouped condition is usable when at least one
   comparison group of the scope's rows can be measured; groups = {usable, total} counts those groups. */
function usable(cond,scope,scopeRows,allRows){
 if(cond.kind!=='median'&&cond.kind!=='decile')return{ok:true};
 if(!statsAllowed(scope))return{ok:false,reason:'OTHER_SCOPE'};
 if(cond.group!==undefined&&cond.group!==null){
  const g=groupStats(cond,scopeRows,allRows),good=[...g.values()].filter(x=>cond.kind==='median'?x.median!==null:x.index!==null).length;
  if(!good)return{ok:false,reason:cond.kind==='median'?'NO_VALID':'UNDER_TEN',groups:{usable:0,total:g.size}};
  return{ok:true,by:g,groups:{usable:good,total:g.size}};
 }
 const st=stats(scopeRows,cond.metric);
 if(cond.kind==='median'&&st.median===null)return{ok:false,reason:'NO_VALID'};
 if(cond.kind==='decile'&&!st.buckets)return{ok:false,reason:'UNDER_TEN'};
 return{ok:true,stats:st};
}
function judge(cond,scope,scopeRows,allRows){
 const u=usable(cond,scope,scopeRows,allRows);
 if(!u.ok)return()=>null;
 const val=r=>r[cond.metric]===null||r[cond.metric]===undefined?null:dec(r[cond.metric]);
 if(u.by){
  const of=r=>{const k=groupKey(r,cond.group);return k===null?null:u.by.get(k)||null;};
  if(cond.kind==='median')return r=>{const g=of(r),v=val(r);return!g||g.median===null||v===null?null:cond.side==='ge'?cmp(v,g.median)>=0:cmp(v,g.median)<=0;};
  const want=new Set(cond.deciles);
  return r=>{const g=of(r);return!g||!g.index||!g.index.has(r.company_id)?null:want.has(g.index.get(r.company_id));};
 }
 switch(cond.kind){
  case'median':{const m=dec(u.stats.median);return r=>{const v=val(r);return v===null?null:cond.side==='ge'?cmp(v,m)>=0:cmp(v,m)<=0;};}
  case'decile':{const idx=decileIndex(scopeRows,cond.metric),want=new Set(cond.deciles);return r=>idx.has(r.company_id)?want.has(idx.get(r.company_id)):null;}
  case'range':{const lo=cond.min===null||cond.min===undefined||cond.min===''?null:dec(cond.min),hi=cond.max===null||cond.max===undefined||cond.max===''?null:dec(cond.max);
   return r=>{const v=val(r);if(v===null)return null;return(lo===null||cmp(v,lo)>=0)&&(hi===null||cmp(v,hi)<=0);};}
  case'sector':{const s=new Set(cond.ids);return r=>s.has(r.sector_id);}
  case'industry':{const s=new Set(cond.ids);return r=>s.has(r.industry_id);}
  case'country':{const s=new Set(cond.codes);return r=>s.has(countryKey(r,cond.basis));}
  case'form':{const s=new Set(cond.groups);return r=>s.has(formGroup(r));}
  case'company':{const s=new Set(cond.ids);return r=>s.has(r.company_id);}
  case'v_available':return r=>r.v!==null&&r.v!==undefined;
  case'inc_ne_hq':return r=>!collected(r)||r.incorporation_code===null||r.incorporation_code===undefined||r.headquarters_code===null||r.headquarters_code===undefined?null:r.incorporation_code!==r.headquarters_code;
  default:throw Error('CONDITION_INVALID');
 }
}
/* applyFilter(scopeRows, scope, conditions, allRows?) -> {verdict: Map id -> true|false|null, met:[ids], counts:{met, evaluable, members}}.
   evaluable = met + unmet; members = every row of the scope. No condition: every row is met.
   allRows (every row of the population) is needed only when a condition names a comparison group. */
function applyFilter(scopeRows,scope,conditions,allRows){
 const tests=conditions.map(c=>judge(c,scope,scopeRows,allRows)),verdict=new Map(),met=[];let unmet=0;
 for(const r of scopeRows){
  let v=true;
  for(const t of tests){const x=t(r);if(x===false){v=false;break;}if(x===null)v=null;}
  verdict.set(r.company_id,v);if(v===true)met.push(r.company_id);else if(v===false)unmet++;
 }
 return{verdict,met,counts:{met:met.length,evaluable:met.length+unmet,members:scopeRows.length}};
}

/* ---------- QGV settings preview (§5.3) ---------- */
const AXES=['Q','G','V'],AXIS_FIELD={Q:'q',G:'g',V:'v'};
function sum3(w){return AXES.reduce((t,a)=>t+w[a],0);}
function validAxisWeights(w){return!!w&&AXES.every(a=>Number.isInteger(w[a])&&w[a]>=0&&w[a]<=100)&&sum3(w)===100;}
/* rebalance(weights, axis, value, locked): set one axis (an integer 0..100), keep the locked axis (or none), and let the other
   axis or axes absorb the rest in proportion to their current values (equally when they are all 0), so the sum stays 100. */
function rebalance(w,axis,value,locked=null){
 if(!validAxisWeights(w)||!AXES.includes(axis)||axis===locked)throw Error('WEIGHTS_INVALID');
 const fixed=locked&&AXES.includes(locked)?w[locked]:0,free=AXES.filter(a=>a!==axis&&a!==locked);
 const v=Math.max(0,Math.min(100-fixed,Math.round(Number(value))));
 const rest=100-fixed-v,out={...w,[axis]:v};
 const base=free.reduce((t,a)=>t+w[a],0);
 let given=0;
 free.forEach((a,i)=>{const share=i===free.length-1?rest-given:base?Math.floor(rest*w[a]/base):Math.floor(rest/free.length);out[a]=share;given+=share;});
 if(!validAxisWeights(out))throw Error('WEIGHTS_INVALID');
 return out;
}
/* Preview total of one row for the axis weights w (owner 12/13 「둘다해」, 위임 판단 13).
   A row of the official publication carries the axis weights its total really used (w_q/w_g/w_v: the preset with the company-type
   adjustment, summing to 100) and the published value-trap result (value_trap_gate). For such a row the preview follows the
   official total rule (qgv-v2 scoreUniverse): weights' ∝ w_p × rowWeight_p / base_p (the type adjustment kept as published),
   the axes with a score count, V leaves the total when the gate is on, the rest is renormalized, and the total is NA when the
   axes with a score hold under half of the weight. With the official axis weights (base) and no role change it returns the
   published total itself, so the preview ranks equal the published ranks. opt.inner: the axes whose role weights the viewer
   changed ({Q:{5 roles}, ...}), scored with opt.axisScore (qgv-v2 axisScore, PERSONAL_PREVIEW); the gate is not re-judged.
   A row without those fields (the example data) keeps the plain formula (wQ×Q + wG×G + wV×V) / 100, exact, NA when an axis is NA. */
const ROW_W={Q:'w_q',G:'w_g',V:'w_v'},MIN_TOTAL_WEIGHT=0.5;
const present=x=>x!==null&&x!==undefined;
function hasRowWeights(row){return AXES.every(a=>present(row[ROW_W[a]]))&&typeof row.value_trap_gate==='boolean';}
// The float preview as an exact decimal string: no rounding here (Codex #790 — rounding before the rank merged two different totals
// into a tie); the screen rounds only when it shows the number. String() is the shortest form that keeps every significant digit;
// its exponent form (under 1e-6 or from 1e21) is written out by moving the decimal point, so no digit is dropped.
function decOut(x){
 if(typeof x!=='number'||!Number.isFinite(x))return null;if(x===0)return '0';
 const s=String(x),m=/^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);if(!m)return s;
 const digits=m[2]+(m[3]||''),point=m[2].length+Number(m[4]);
 const body=point<=0?'0.'+'0'.repeat(-point)+digits:point>=digits.length?digits+'0'.repeat(point-digits.length):digits.slice(0,point)+'.'+digits.slice(point);
 return m[1]+body;
}
function changedAxes(opt){return opt&&opt.inner&&typeof opt.axisScore==='function'?AXES.filter(a=>opt.inner[a]):[];}
function axisValue(row,a,opt){
 if(changedAxes(opt).includes(a)){
  const scores={};for(const f of Object.keys(opt.inner[a]))scores[f]=present(row[f])?Number(row[f]):null;
  const out=opt.axisScore(scores,a,opt.inner[a]);return out&&typeof out.score==='number'&&Number.isFinite(out.score)?out.score:null;
 }
 const x=row[AXIS_FIELD[a]];return present(x)?Number(x):null;
}
const sameAxisWeights=(w,b)=>!!b&&AXES.every(a=>w[a]===b[a]);
function previewTotal(row,w,opt={}){
 const changed=changedAxes(opt);
 if(hasRowWeights(row)&&opt&&opt.base&&AXES.every(a=>opt.base[a]>0)){
  if(!changed.length&&sameAxisWeights(w,opt.base))return present(row.total)?norm(row.total):null;
  const raw={};let sum=0;for(const a of AXES){raw[a]=w[a]*Number(row[ROW_W[a]])/opt.base[a];sum+=raw[a];}
  if(!(sum>0))return null;
  let data=0,acc=0,used=0;
  for(const a of AXES){const ww=100*raw[a]/sum,x=axisValue(row,a,opt);if(x===null)continue;data+=ww;if(a==='V'&&row.value_trap_gate)continue;acc+=ww*x;used+=ww;}
  if(data/100<MIN_TOTAL_WEIGHT||!(used>0))return null;
  return decOut(acc/used);
 }
 if(changed.length){let acc=0;for(const a of AXES){const x=axisValue(row,a,opt);if(x===null)return null;acc+=w[a]*x;}return decOut(acc/100);}
 let acc={n:0n,s:0};
 for(const a of AXES){const x=row[AXIS_FIELD[a]];if(x===null||x===undefined)return null;const d=dec(x);acc=add(acc,{n:d.n*BigInt(w[a]),s:d.s});}
 return str({n:acc.n,s:acc.s+2});
}
/* decompose(row, roleWeights) -> where the published total of one row comes from, or null for a row without the published axis
   weights. Axis shares are the row's own weights over the axes that entered the total (V out when the gate is on, an axis with no
   score out); contribution = share × axis score / 100, so the contributions add up to the total. Inside an axis each role's share
   is its official weight over the roles with a score (the axis score is their weighted mean), contribution = share × role score. */
function decompose(row,roleWeights){
 if(!hasRowWeights(row))return null;
 const axes=AXES.map(a=>{const x=row[AXIS_FIELD[a]],score=present(x)?Number(x):null,state=score===null?'missing':a==='V'&&row.value_trap_gate?'gate':'in';
  const rw=roleWeights&&roleWeights[a]||{},have=Object.keys(rw).filter(f=>present(row[f])),tot=have.reduce((t,f)=>t+rw[f],0);
  const roles=Object.keys(rw).map(f=>{const s=present(row[f])?Number(row[f]):null,share=s===null||!tot?null:100*rw[f]/tot;return{id:f,score:s,share,contribution:share===null?null:share*s/100};});
  return{axis:a,score,state,weight:Number(row[ROW_W[a]]),share:null,contribution:null,roles};});
 const used=axes.filter(x=>x.state==='in').reduce((t,x)=>t+x.weight,0);
 for(const x of axes)if(x.state==='in'&&used>0){x.share=100*x.weight/used;x.contribution=x.share*x.score/100;}
 const total=present(row.total)?Number(row.total):null;
 return{total,axes,sum:used>0?axes.reduce((t,x)=>t+(x.contribution||0),0):null,gate:row.value_trap_gate};
}
/* rankBy(rows, scoreOf) -> Map company_id -> rank by the official tie rule of the public file (#642 official_tie_order: the
   official symbol and row key order packed into one number): own valid score descending, then official_tie_order ascending.
   A row without a valid score has no rank (null, never 0). */
function rankBy(rows,scoreOf){
 const list=[];
 for(const r of rows){const s=scoreOf(r);if(s!==null&&s!==undefined)list.push({r,d:dec(s)});}
 list.sort((a,b)=>-cmp(a.d,b.d)||a.r.official_tie_order-b.r.official_tie_order);
 const out=new Map();list.forEach((x,i)=>out.set(x.r.company_id,i+1));return out;
}
// The 내 설정 column: the preview total, ranked by the same official tie rule as the published ranks.
// On the official publication only the rows the file ranks take a preview rank (a rank needs a total and a V score, one place per
// issuer; the other rows carry a QG reference order instead), so the official settings reproduce the published ranks.
function previewRanks(scopeRows,w,opt={}){return rankBy(scopeRows,r=>hasRowWeights(r)&&(r.rank_market===null||r.rank_market===undefined)?null:previewTotal(r,w,opt));}
/* compare(scopeRows, w, rankColumn, opt) -> the before/after summary for one scope: official and preview medians and valid counts,
   how many companies change rank (the file's rank as an order inside the scope vs the preview rank), every mover ordered by the size of
   the move (a rank gained or lost counts as the largest; ties: the better official rank first) and the first of them as top. */
function compare(scopeRows,w,rankColumn='rank_market',opt={}){
 const after=previewRanks(scopeRows,w,opt);
 const pre=scopeRows.map(r=>({...r,preview:previewTotal(r,w,opt)}));
 const a=stats(scopeRows,'total'),b=stats(pre,'preview');
 // The official side as an order inside this scope (1..n by the file's rank): the published market rank also counts rows that are
 // not shown here (the device's TARGET rows), so its numbers can skip; the preview is ranked the same way, inside the scope.
 const before=new Map(scopeRows.filter(r=>Number.isInteger(r[rankColumn])).sort((p,q)=>p[rankColumn]-q[rankColumn]).map((r,i)=>[r.company_id,i+1]));
 const movers=[];
 for(const r of scopeRows){
  const x=before.has(r.company_id)?before.get(r.company_id):null,y=after.has(r.company_id)?after.get(r.company_id):null;
  if(x===y)continue;
  movers.push({id:r.company_id,from:x,to:y,move:x!==null&&y!==null?Math.abs(x-y):Infinity});
 }
 movers.sort((p,q)=>q.move-p.move||(p.from??Infinity)-(q.from??Infinity)||(p.to??Infinity)-(q.to??Infinity));
 return{official:{median:a.median,valid:a.valid},preview:{median:b.median,valid:b.valid},members:scopeRows.length,changed:movers.length,top:movers[0]||null,movers,ranks:after};
}

return Object.freeze({isDec,norm,inScope,members,statsAllowed,ordered,stats,bucketSizes,decileIndex,officialRanks,formGroup,GROUPS,usable,applyFilter,
 AXES,validAxisWeights,rebalance,previewTotal,hasRowWeights,decompose,rankBy,previewRanks,compare,countryKey});
});
