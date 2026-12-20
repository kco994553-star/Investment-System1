/* Owner-private KIS layer: reader and authenticated client (IS2.kisPrivate; owner 2026-11-05 DC-44, 2026-11-14 DC-52, 2026-11-15
   DC-53; Codex #480 contract docs/research/KIS_PRIVATE_PRICE_BRIDGE_20261105.md). The one web source that names the private
   Worker routes (owner 2026-11-05 narrow exception: this file only, the routes below — status, chart, analysis, technical,
   qgv, and since 2026-11-20 stock, the technical panel's one read —, requests only after a click, Bearer header only; tests/test_private_boundary_static.py pins it). The public Pages
   preview publishes this file under the narrow Pages guard exception (owner 2026-11-15: this root file only, at its pinned
   bytes, exactly the routes and the six SCHEMA names below; tools/pages_artifact_guard.py PAGES_PRIVATE_EXCEPTIONS; since
   2026-12-06 the routes are status, stock, pack and the account data route).
   - A click asks for the owner's Google token (scope exactly openid email, include_granted_scopes false; NO_ZT §4.2), keeps it
     in this module's memory only, and reads the routes of the private Worker, which checks the owner on the server before it
     reads anything. 연결 끊기 drops the token; an expired token is dropped before use.
   - Readers refuse a file that breaks its contract (first fault, code + path). An indicator's raw_value is never shown as its
     adopted value (the screen shows the producer's reference_value apart, tagged 검증 전(참고); see the display tiers below); a null value is 미산출 with its reasons, never 0. A private QGV row never carries a rank
     (rank null + reason) and the public official ranks and TARGET are not touched by anything here. The five technical
     measures (#480 follow-up: momentum 3/6/12m, volatility 6m, dollar volume 6m) show a value only when its value is not
     null; raw_value and the dollar-volume proxy stay diagnostics (a count); a rank refuses the file.
   - Price basis (Codex #498, owner 11/05): every technical result names its basis — RAW 원주가, SPLIT_ADJUSTED 확인된 분할 반영 —
     for the chart (bars basis), the analysis (price_basis = diagnostic_basis, chart_basis, result_kind, evidence adjustment_* /
     no_split_*, readiness adjustment.state) and the five measures (diagnostic_basis, chart_basis, settings_version, evidence
     price_basis). A file whose own fields disagree is refused (BASIS_CONFLICT / SETTINGS_BASIS_MISMATCH); an unknown enum is
     refused. basisAgreement: when the chart file's basis differs from a result's chart/diagnostic basis the screen does not
     attach that result's indicators to the chart (BASIS_MISMATCH). Counts are of this company on this evaluation day only.
   - Read token status (DC-53, WORKER_READ_TOKEN_EXPIRY_20261115.md): validateTokenStatus / tokenStatusView read the Worker's
     status answer; NO_EXPIRY is 만료일 없음 (dates null), a dated token shows its date and the 14-day warning, a refusal or
     error its own words. Nothing here infers an expiry from a missing date.
   - Nothing is stored (no localStorage, cookie, cache), logged or sent elsewhere; requests use credentials 'omit',
     cache 'no-store', no referrer.
   - Account storage (owner 2026-12-05, DC-117; docs/frontend_v2/ACCOUNT_STORAGE_DESIGN_20261205.md §3, §5.1, §7): the
     client's accountIndex / accountRead / accountWrite are the transport of the Worker's account data route (ACCOUNT_ROUTE,
     the one more path the two narrow exceptions list). Nothing else here calls them; the old screen never does.
   - Screen pack (owner 2026-12-05 DC-109 bundle A, R1; docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md P1): the client's
     get('pack') reads the operating population's prepared pack (ROUTE.pack with the one fixed query of PARTS.pack, no symbol)
     for the new screen's hookup (private-hookup.js kisSupplier). The answer must pass validatePack (screen-population-pack/2,
     OWNER_PRIVATE, the operating population, an evaluation day, the company table's columns and equal-length rows) or the read
     fails SECTION_INVALID; nothing else is checked or kept here. A Worker without the route (404) fails with its own code. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{const I=root.IS2=root.IS2||{};I.kisPrivate=api;}})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const SCHEMA=Object.freeze({BARS:'kis-bars/1',ANALYSIS:'kis-bars/1/analysis',MEASURES:'kis-technical-measures/1',QGV:'kis-qgv/1',STATUS:'kis-status/1',STOCK:'kis-stock-view/1'});
// The two routes the panels read (owner 2026-11-22: the four older per-file routes, which no panel read since the 2026-11-20
// screen switch, are removed here first and from the Worker afterwards). The stock route also answers ?part=qgv (PARTS).
const ROUTE=Object.freeze({status:'/kis/status',stock:'/kis/stock',pack:'/kis/pack'});
// Routes that take ?symbol=<SYM>; the others take no query.
const BY_SYMBOL=Object.freeze(['stock']);
// The stock route's other answer (owner 2026-11-21): the QGV object of the same release generation, read by the KIS V panel.
// The pack route takes exactly this one query (the operating population; the candidate population is not served).
const PARTS=Object.freeze({stockQgv:Object.freeze({route:'stock',query:'?part=qgv'}),pack:Object.freeze({route:'pack',query:'?population=operating'})});
// The six owner-only assembly routes (PRIVATE_ROUTES_CONTRACT_P1.md, D-1216-6-4): three whole routes with no query and three
// per-company routes that take ?company=<KEY> (the stock route's symbol syntax). Each answers one gzip JSON document of the
// assembly edition (private_assembly.py): exactly the schema below, an edition_day, and for a per-company route the KEY asked.
const PRIVATE_ROUTE=Object.freeze({qgv:'/private/qgv',classification:'/private/classification',macro:'/private/macro',
 charts:'/private/charts',relations:'/private/relations',disclosures:'/private/disclosures'});
const PRIVATE_COMPANY=Object.freeze(['charts','relations','disclosures']);
const PRIVATE_SCHEMA=Object.freeze({qgv:'private-qgv/1',classification:'private-classification/1',macro:'private-macro/1',
 charts:'private-charts/1',relations:'private-relations/1',disclosures:'private-disclosures/1'});
const SCOPES=Object.freeze(['email','openid']);
const SYMBOL=/^[A-Z][A-Z0-9-]{0,9}$/;
// The two class shares (owner 2026-11-15): KIS names them BRK/B and BF/B (stored under the folder keys BRK_B / BF_B); the app
// asks for them as the Universe list's BRK-B / BF-B and shows them as the Universe codes. A file symbol is one of these or SYMBOL.
const CLASS_SHARES=Object.freeze({'BRK/B':Object.freeze({request:'BRK-B',code:'NYSE:BRK.B'}),'BF/B':Object.freeze({request:'BF-B',code:'NYSE:BF.B'})});
const fileSymbol=v=>typeof v==='string'&&(SYMBOL.test(v)||own(CLASS_SHARES,v));
// The request symbol of a file symbol (BRK/B → BRK-B; a plain symbol is itself), so a file is matched to the company asked for.
const requestSymbol=v=>own(CLASS_SHARES,v)?CLASS_SHARES[v].request:v;
// The Universe code of a class share's file symbol (BRK/B → NYSE:BRK.B); null for every other symbol.
const universeCode=v=>own(CLASS_SHARES,v)?CLASS_SHARES[v].code:null;
// The approved ETFs of the KIS collection (DC-52 stage 1): read like a company symbol; the Worker keeps the same list.
const ETFS=Object.freeze(['SPY','HYG','IEF','SMH','XLK','XLV','XLE','XLB','XLP','XLY','XLC','XLU','XLRE','XLF','XLI']);
const DAY=/^\d{4}-\d{2}-\d{2}$/;
// Price bases and their words (owner 11/05): adjusted means confirmed splits only, never dividends, never provider MODP=1.
const BASES=Object.freeze(['RAW','SPLIT_ADJUSTED']);
const BASIS_TEXT=Object.freeze({RAW:'원주가',SPLIT_ADJUSTED:'확인된 분할 반영'});
const RESULT_KIND=Object.freeze({RAW_SERIES_DIAGNOSTIC:'RAW',SPLIT_ADJUSTED_SERIES_DIAGNOSTIC:'SPLIT_ADJUSTED'});
const ADJ_STATE=Object.freeze({DOCUMENTED_NO_SPLIT:'RAW',CONFIRMED_SPLITS_ONLY:'SPLIT_ADJUSTED',UNCONFIRMED:null});
// The five measures' settings, one version per basis (#498 technical_measures.settings_for_basis); numbers are the same.
const SETTINGS_BY_BASIS=Object.freeze({RAW:'technical-leaderboard/2026-11-03.1',SPLIT_ADJUSTED:'technical-leaderboard/split-adjusted-2026-11-05.1'});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
// A real calendar day: YYYY-MM-DD that round-trips (Date.parse alone turns 2026-02-30 into March; Codex #806 r4991877318).
const isDay=v=>typeof v==='string'&&DAY.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const isTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&isDay(v.slice(0,10))&&!Number.isNaN(Date.parse(v));
const isDec=v=>typeof v==='string'&&/^-?\d+(?:\.\d+)?$/.test(v);
const intOk=v=>Number.isInteger(v)&&v>=0;
class Refusal extends Error{constructor(code,path){super(code+' '+path);this.code=code;this.path=path;}}
const refuse=(c,p)=>{throw new Refusal(c,p);};
const need=(o,keys,at)=>{if(!isObj(o))refuse('TYPE',at);for(const k of keys)if(!own(o,k))refuse('KEY_MISSING',at+'.'+k);};
const strArr=(v,at)=>{if(!Array.isArray(v)||v.some(x=>typeof x!=='string'))refuse('TYPE',at);return v;};
function freeze(o){if(o&&typeof o==='object'){Object.freeze(o);for(const v of Object.values(o))freeze(v);}return o;}
const wrap=fn=>json=>{try{return{ok:true,value:freeze(fn(JSON.parse(JSON.stringify(json))))};}catch(e){return e instanceof Refusal?{ok:false,code:e.code,path:e.path}:{ok:false,code:'INVALID',path:'$'};}};

// Expiry is explicit: null dates are an error unless the Worker reports NO_EXPIRY after checking GitHub Contents access.
const TOKEN_CODES=Object.freeze({UNSET:['TOKEN_UNSET','TOKEN_DATE_INVALID','TOKEN_DATE_IS_TOKEN'],EXPIRED:['TOKEN_EXPIRED'],
 REJECTED:['TOKEN_REJECTED','TOKEN_NO_ACCESS'],RATE_LIMITED:['UPSTREAM_RATE_LIMITED'],ERROR:['UPSTREAM_UNAVAILABLE','REPO_MOVED','TOKEN_STATUS_INVALID','TOKEN_EXPIRY_MISMATCH']});
const validateTokenStatus=wrap(c=>{
 need(c,['schema','state','code','expires_on','days_left'],'$');
 if(c.schema!==SCHEMA.STATUS)refuse('SCHEMA_VERSION','$.schema');
 const good=['NO_EXPIRY','OK','EXPIRING'].includes(c.state);
 if(good?c.code!==null:!own(TOKEN_CODES,c.state)||!TOKEN_CODES[c.state].includes(c.code))refuse('TOKEN_STATUS_INVALID','$.state');
 const undated=c.expires_on===null&&c.days_left===null;
 const dated=isDay(c.expires_on)
  &&new Date(c.expires_on+'T00:00:00Z').toISOString().slice(0,10)===c.expires_on&&Number.isSafeInteger(c.days_left);
 if(c.state==='NO_EXPIRY'||c.state==='UNSET'){if(!undated)refuse('TOKEN_STATUS_INVALID','$.expires_on');}
 else if(!dated&&(!undated||good||c.state==='EXPIRED'))refuse('TOKEN_STATUS_INVALID','$.expires_on');
 // A dated GitHub 401 within two days retains the Worker's existing EXPIRED diagnosis.
 if(c.state==='OK'&&c.days_left<=14||c.state==='EXPIRING'&&(c.days_left<1||c.days_left>14)||c.state==='EXPIRED'&&c.days_left>2)refuse('TOKEN_STATUS_INVALID','$.days_left');
 return{schema:c.schema,state:c.state,code:c.code,expires_on:c.expires_on,days_left:c.days_left};
});
const TOKEN_WORDS=Object.freeze({TOKEN_UNSET:'비공개 저장소 읽기 설정 없음',TOKEN_DATE_INVALID:'읽기 토큰 만료 설정 오류',TOKEN_DATE_IS_TOKEN:'읽기 토큰 만료 설정 오류',
 TOKEN_EXPIRED:'비공개 저장소 읽기 토큰 만료',TOKEN_REJECTED:'비공개 저장소 읽기 토큰 거부',TOKEN_NO_ACCESS:'비공개 저장소 접근 권한 또는 상태 파일 확인 필요',
 UPSTREAM_RATE_LIMITED:'GitHub 요청 제한 · 잠시 뒤 다시 확인하세요',UPSTREAM_UNAVAILABLE:'GitHub 응답 없음 · 다시 확인하세요',REPO_MOVED:'저장소 이동 확인 필요',
 TOKEN_STATUS_INVALID:'비공개 토큰 상태 파일 확인 필요',TOKEN_EXPIRY_MISMATCH:'Worker와 저장소의 만료 설정이 일치하지 않습니다'});
function tokenStatusView(c){const r=validateTokenStatus(c);if(!r.ok)throw Error('TOKEN_STATUS_INVALID');const s=r.value;
 const text=s.state==='NO_EXPIRY'?'비공개 읽기 토큰 · 만료일 없음 · GitHub 저장소 읽기 확인됨'
  :s.state==='OK'?'비공개 읽기 토큰 · 만료일 '+s.expires_on+' · GitHub 저장소 읽기 확인됨'
  :s.state==='EXPIRING'?'비공개 읽기 토큰이 '+s.days_left+'일 뒤('+s.expires_on+') 만료됩니다 · 토큰을 바꿔 주세요':TOKEN_WORDS[s.code];
 return Object.freeze({state:s.state,text,blocked:!['NO_EXPIRY','OK','EXPIRING'].includes(s.state)});}

/* kis-bars/1 (#480 field table): header facts the screen shows, and the bars as decimal strings or null. */
const validateBars=wrap(c=>{const at='$';
 need(c,['schema','symbol','source','price_basis_date','collected_at','corrected_at','calendar','timezone','basis','dividend_adjustment','currency','bars','raw_bars','splits','confirmed_ranges','held_ranges','publication_scope'],at);
 if(c.schema!==SCHEMA.BARS)refuse('SCHEMA_VERSION',at+'.schema');
 if(c.publication_scope!=='OWNER_PRIVATE_ONLY')refuse('SCOPE',at+'.publication_scope');
 if(!fileSymbol(c.symbol))refuse('SYMBOL',at+'.symbol');
 if(typeof c.source!=='string'||!c.source)refuse('TYPE',at+'.source');
 if(!BASES.includes(c.basis))refuse('ENUM',at+'.basis');
 if(c.basis==='SPLIT_ADJUSTED'&&c.dividend_adjustment!=='NONE')refuse('ENUM',at+'.dividend_adjustment');
 if(c.currency!=='USD'||c.calendar!=='NYSE')refuse('ENUM',at+'.currency');
 if(c.price_basis_date!==null&&!isDay(c.price_basis_date))refuse('DATE',at+'.price_basis_date');
 if(!isTime(c.collected_at))refuse('TIME',at+'.collected_at');if(c.corrected_at!==null&&!isTime(c.corrected_at))refuse('TIME',at+'.corrected_at');
 for(const key of['bars','raw_bars']){if(!Array.isArray(c[key]))refuse('TYPE',at+'.'+key);let last='';
  c[key].forEach((r,i)=>{const p=at+'.'+key+'['+i+']';need(r,['date','open','high','low','close','volume'],p);if(!isDay(r.date)||r.date<=last)refuse('DATE_ORDER',p+'.date');last=r.date;
   for(const f of['open','high','low','close','volume'])if(r[f]!==null&&!isDec(r[f]))refuse('DECIMAL_INVALID',p+'.'+f);});}
 const lastDay=c.bars.length?c.bars[c.bars.length-1].date:null;if(c.price_basis_date!==lastDay)refuse('BASIS_DATE_MISMATCH',at+'.price_basis_date');
 for(const k of['splits','confirmed_ranges','held_ranges'])if(!Array.isArray(c[k]))refuse('TYPE',at+'.'+k);
 return c;});

/* evidence (#498 basis_evidence): price_basis, and for SPLIT_ADJUSTED adjustment_start / _end / _reference with adjustment_method
   CONFIRMED_SPLITS_ONLY, for RAW no_split_start / _end / _reference. Missing coverage is allowed (the values are then held). */
function checkEvidence(e,basis,at){if(e===undefined||e===null)return;if(!isObj(e))refuse('TYPE',at);
 if(own(e,'price_basis')){if(!BASES.includes(e.price_basis))refuse('ENUM',at+'.price_basis');if(e.price_basis!==basis)refuse('BASIS_CONFLICT',at+'.price_basis');}
 if(own(e,'adjustment_method')&&e.adjustment_method!=='CONFIRMED_SPLITS_ONLY')refuse('ENUM',at+'.adjustment_method');
 if(basis==='RAW'&&['adjustment_method','adjustment_start','adjustment_end'].some(k=>own(e,k)))refuse('BASIS_CONFLICT',at+'.adjustment_method');
 for(const k of['adjustment_start','adjustment_end','no_split_start','no_split_end'])if(own(e,k)&&e[k]!==null&&!isDay(e[k]))refuse('DATE',at+'.'+k);
 for(const[a,b]of[['adjustment_start','adjustment_end'],['no_split_start','no_split_end']])if(e[a]&&e[b]&&e[a]>e[b])refuse('DATE_ORDER',at+'.'+a);}
function evidenceView(e,basis){const x=isObj(e)?e:{};
 if(basis==='SPLIT_ADJUSTED')return x.adjustment_start&&x.adjustment_end?'분할 반영 증거 구간 '+x.adjustment_start+' ~ '+x.adjustment_end+' · 확인된 분할만 반영'+(x.adjustment_reference?' · 근거 기록 있음':' · 근거 기록 없음')
  :'분할 반영 증거 구간 없음 · 값 미채택';
 return x.no_split_start&&x.no_split_end?'분할 없음 증거 구간 '+x.no_split_start+' ~ '+x.no_split_end+(x.no_split_reference?' · 근거 기록 있음':' · 근거 기록 없음'):'분할 없음 증거 구간 없음';}

/* kis-bars/1/analysis: status NORMAL / STALE / MISSING for the requested day, and per indicator raw_value / value / reasons.
   The view below shows value only; raw_value stays a diagnostic count. */
const validateAnalysis=wrap(a=>{const at='$';
 need(a,['schema','status','data_asof','evaluation_day','collected_at','metrics','raw_count','adopted_count','result_kind','price_basis','chart_basis','diagnostic_basis'],at);
 if(a.schema!==SCHEMA.ANALYSIS)refuse('SCHEMA_VERSION',at+'.schema');
 for(const k of['price_basis','chart_basis','diagnostic_basis'])if(!BASES.includes(a[k]))refuse('ENUM',at+'.'+k);
 if(!own(RESULT_KIND,a.result_kind))refuse('ENUM',at+'.result_kind');
 // price_basis and diagnostic_basis are the same declared basis of the indicators; the result kind names it (#498).
 if(a.price_basis!==a.diagnostic_basis)refuse('BASIS_CONFLICT',at+'.price_basis');if(RESULT_KIND[a.result_kind]!==a.diagnostic_basis)refuse('BASIS_CONFLICT',at+'.result_kind');
 if(own(a,'signal_day')&&!isDay(a.signal_day))refuse('DATE',at+'.signal_day');
 checkEvidence(a.evidence,a.diagnostic_basis,at+'.evidence');
 if(own(a,'readiness')&&a.readiness!==null){const r=a.readiness,rp=at+'.readiness';if(!isObj(r))refuse('TYPE',rp);
  if(own(r,'metrics')){if(!isObj(r.metrics))refuse('TYPE',rp+'.metrics');
   for(const[id,x]of Object.entries(r.metrics)){if(!isObj(x))refuse('TYPE',rp+'.metrics.'+id);if(!own(x,'adjustment')||x.adjustment===null)continue;
    const j=x.adjustment,p=rp+'.metrics.'+id+'.adjustment';need(j,['price_basis','state'],p);
    if(!BASES.includes(j.price_basis))refuse('ENUM',p+'.price_basis');if(j.price_basis!==a.diagnostic_basis)refuse('BASIS_CONFLICT',p+'.price_basis');
    if(!own(ADJ_STATE,j.state))refuse('ENUM',p+'.state');if(ADJ_STATE[j.state]!==null&&ADJ_STATE[j.state]!==j.price_basis)refuse('BASIS_CONFLICT',p+'.state');
    for(const k of['required_start','required_end','evidence_start','evidence_end'])if(own(j,k)&&j[k]!==null&&!isDay(j[k]))refuse('DATE',p+'.'+k);}}}
 if(!['NORMAL','STALE','MISSING'].includes(a.status))refuse('ENUM',at+'.status');
 if(a.data_asof!==null&&!isDay(a.data_asof))refuse('DATE',at+'.data_asof');if(!isDay(a.evaluation_day))refuse('DATE',at+'.evaluation_day');
 if(!isTime(a.collected_at))refuse('TIME',at+'.collected_at');
 if(!isObj(a.metrics))refuse('TYPE',at+'.metrics');let raw=0,adopted=0;
 for(const[id,m]of Object.entries(a.metrics)){const p=at+'.metrics.'+id;need(m,['raw_value','value','null_reasons'],p);strArr(m.null_reasons,p+'.null_reasons');
  for(const f of['raw_value','value'])if(m[f]!==null&&typeof m[f]!=='number'&&!isDec(m[f]))refuse('VALUE_INVALID',p+'.'+f);
  if(m.value!==null&&m.null_reasons.length)refuse('VALUE_WITH_REASON',p+'.value');if(m.value===null&&!m.null_reasons.length&&m.raw_value!==null)refuse('REASON_MISSING',p+'.null_reasons');
  if(m.raw_value!==null)raw++;if(m.value!==null)adopted++;}
 if(!intOk(a.raw_count)||a.raw_count!==raw)refuse('COUNT_MISMATCH',at+'.raw_count');if(!intOk(a.adopted_count)||a.adopted_count!==adopted)refuse('COUNT_MISMATCH',at+'.adopted_count');
 return a;});

/* kis-technical-measures/1 (the #469 five measures of one company on its signal day S, Codex's technical-measures mode): per
   measure value (adopted) / raw_value (diagnostic) / null_reasons / state VALUE · DIAGNOSTIC · NOT_COMPUTED and its window.
   The state must agree with the values (VALUE ⇔ value; DIAGNOSTIC = raw only, with reasons; NOT_COMPUTED = neither, with
   reasons); counts equal the measures; a single-company file has no rank (rank_count 0, any other rank field null). */
const MEASURES=Object.freeze([['momentum_3m','PERCENT'],['momentum_6m','PERCENT'],['momentum_12m','PERCENT'],['volatility_6m','PERCENT_PER_DAY'],['dollar_volume_6m','USD_PER_TRADING_DAY']]);
const isNum=v=>v===null||isDec(v)||(typeof v==='number'&&Number.isFinite(v));
const noRank=(o,at)=>{for(const k of Object.keys(o))if(/rank/i.test(k)&&k!=='rank_count'&&o[k]!==null)refuse('RANK_NOT_ALLOWED',at+'.'+k);};
const validateMeasures=wrap(m=>{const at='$';
 need(m,['schema','result_kind','symbol','signal_day','evaluation_day','data_asof','status','collected_at','publication_scope','metrics','raw_count','adopted_count','rank_count','chart_basis','diagnostic_basis','settings_version'],at);
 if(m.schema!==SCHEMA.MEASURES)refuse('SCHEMA_VERSION',at+'.schema');
 for(const k of['chart_basis','diagnostic_basis'])if(!BASES.includes(m[k]))refuse('ENUM',at+'.'+k);
 // One settings version per basis (#498): the RAW version on an adjusted result, or the reverse, is a broken file.
 if(!Object.values(SETTINGS_BY_BASIS).includes(m.settings_version))refuse('SETTINGS_VERSION',at+'.settings_version');
 if(SETTINGS_BY_BASIS[m.diagnostic_basis]!==m.settings_version)refuse('SETTINGS_BASIS_MISMATCH',at+'.settings_version');
 checkEvidence(m.evidence,m.diagnostic_basis,at+'.evidence');
 if(m.publication_scope!=='OWNER_PRIVATE_ONLY')refuse('SCOPE',at+'.publication_scope');
 if(m.result_kind!=='SINGLE_COMPANY_MEASURES')refuse('ENUM',at+'.result_kind');
 if(!fileSymbol(m.symbol))refuse('SYMBOL',at+'.symbol');
 if(!['NORMAL','STALE','MISSING'].includes(m.status))refuse('ENUM',at+'.status');
 if(!isDay(m.signal_day))refuse('DATE',at+'.signal_day');if(!isDay(m.evaluation_day))refuse('DATE',at+'.evaluation_day');
 if(m.data_asof!==null&&(!isDay(m.data_asof)||m.data_asof>m.signal_day))refuse('DATE',at+'.data_asof');
 if(!isTime(m.collected_at))refuse('TIME',at+'.collected_at');
 noRank(m,at);if(m.rank_count!==0)refuse('RANK_NOT_ALLOWED',at+'.rank_count');
 if(!isObj(m.metrics))refuse('TYPE',at+'.metrics');
 for(const id of Object.keys(m.metrics))if(!MEASURES.some(([x])=>x===id))refuse('METRIC_UNKNOWN',at+'.metrics.'+id);
 let raw=0,adopted=0;
 for(const[id,unit]of MEASURES){const p=at+'.metrics.'+id,x=m.metrics[id];if(!own(m.metrics,id))refuse('KEY_MISSING',p);
  need(x,['value','raw_value','unit','null_reasons','state','window_start','window_end','observed_days','expected_days'],p);noRank(x,p);
  if(x.unit!==unit)refuse('UNIT_MISMATCH',p+'.unit');strArr(x.null_reasons,p+'.null_reasons');
  for(const f of['value','raw_value'])if(!isNum(x[f]))refuse('VALUE_INVALID',p+'.'+f);
  const v=x.value!==null,r=x.raw_value!==null,n=x.null_reasons.length;
  if(!['VALUE','DIAGNOSTIC','NOT_COMPUTED'].includes(x.state))refuse('ENUM',p+'.state');
  if(x.state==='VALUE'?!(v&&r&&!n):x.state==='DIAGNOSTIC'?(v||!r||!n):(v||r||!n))refuse('STATE_MISMATCH',p+'.state');
  for(const f of['window_start','window_end','anchor_day'])if(own(x,f)&&x[f]!==null&&!isDay(x[f]))refuse('DATE',p+'.'+f);
  if(x.window_start!==null&&x.window_end!==null&&x.window_start>x.window_end)refuse('DATE_ORDER',p+'.window_start');
  for(const f of['observed_days','expected_days'])if(x[f]!==null&&!intOk(x[f]))refuse('COUNT_INVALID',p+'.'+f);
  if(x.observed_days!==null&&x.expected_days!==null&&x.observed_days>x.expected_days)refuse('COUNT_INVALID',p+'.observed_days');
  if(r)raw++;if(v)adopted++;}
 if(!intOk(m.raw_count)||m.raw_count!==raw)refuse('COUNT_MISMATCH',at+'.raw_count');if(!intOk(m.adopted_count)||m.adopted_count!==adopted)refuse('COUNT_MISMATCH',at+'.adopted_count');
 return m;});

/* The stock route's one-file view (owner 2026-11-20 screen switch; Codex #571 stock view contract, which the Worker checks before it
   answers: scope, symbol, evaluation day, 17 fields, no extra request for a toggle or a period). stockParts only ASSEMBLES the three
   parts the technical panel already reads: the chart in the chart reader's shape (SCHEMA.BARS) from the view's chart header and its first six
   columns (date, open, high, low, close, volume; the RAW rows themselves, or raw_rows when the view carries a separate RAW
   series), and the producer's own latest analysis and measures objects. Nothing is calculated here; validateBars,
   validateAnalysis and validateMeasures then check every part exactly as before (first fault refuses). */
const STOCK_OHLCV=Object.freeze(['date','open','high','low','close','volume']);
const STOCK_FIELD_COUNT=17;
// Since the light read (owner 2026-11-21) the Worker only pins the gzip bytes; the checks it made on the view are made here,
// first, with the same rules: the schema, scope, an evaluation day, 17 named fields, 17-value rows, no extra request counted.
const stockParts=wrap(v=>{const at='$';
 need(v,['schema','publication_scope','symbol','evaluation_day','fields','rows','chart','latest','additional_requests_for_toggle','additional_requests_for_retained_period'],at);
 if(v.schema!==SCHEMA.STOCK)refuse('SCHEMA_VERSION',at+'.schema');
 if(v.publication_scope!=='OWNER_PRIVATE_ONLY')refuse('SCOPE',at+'.publication_scope');
 if(!fileSymbol(v.symbol))refuse('SYMBOL',at+'.symbol');
 if(!isDay(v.evaluation_day))refuse('DATE',at+'.evaluation_day');
 if(v.additional_requests_for_toggle!==0||v.additional_requests_for_retained_period!==0)refuse('STOCK_REQUESTS',at+'.additional_requests_for_toggle');
 if(!Array.isArray(v.fields)||v.fields.length!==STOCK_FIELD_COUNT||v.fields.some(f=>typeof f!=='string')||STOCK_OHLCV.some((f,i)=>v.fields[i]!==f))refuse('STOCK_FIELDS',at+'.fields');
 const bar=(n)=>(r,i,p)=>{if(!Array.isArray(r)||r.length!==n)refuse('TYPE',p+'['+i+']');return{date:r[0],open:r[1],high:r[2],low:r[3],close:r[4],volume:r[5]};};
 if(!Array.isArray(v.rows))refuse('TYPE',at+'.rows');
 const bars=v.rows.map((r,i)=>bar(STOCK_FIELD_COUNT)(r,i,at+'.rows'));
 // A SPLIT_ADJUSTED view carries the RAW series as raw_rows in its own columns, named by raw_fields (the producer writes
 // date, open, high, low, close, volume, amount): the two come together, and the first six must be the OHLCV names.
 if(own(v,'raw_rows')!==own(v,'raw_fields'))refuse('KEY_MISSING',at+(own(v,'raw_rows')?'.raw_fields':'.raw_rows'));
 if(own(v,'raw_fields')&&(!Array.isArray(v.raw_fields)||v.raw_fields.length<STOCK_OHLCV.length||v.raw_fields.length>STOCK_FIELD_COUNT
  ||v.raw_fields.some(f=>typeof f!=='string')||STOCK_OHLCV.some((f,i)=>v.raw_fields[i]!==f)))refuse('STOCK_FIELDS',at+'.raw_fields');
 const raw=own(v,'raw_rows')?(Array.isArray(v.raw_rows)?v.raw_rows.map((r,i)=>bar(v.raw_fields.length)(r,i,at+'.raw_rows')):refuse('TYPE',at+'.raw_rows')):bars;
 if(!isObj(v.chart)||!isObj(v.latest))refuse('TYPE',at+'.chart');
 const header={};for(const[k,x]of Object.entries(v.chart))if(k!=='schema')header[k]=x;
 if(header.symbol!==v.symbol)refuse('SYMBOL',at+'.chart.symbol');
 return{chart:{...header,schema:SCHEMA.BARS,bars,raw_bars:raw},analysis:own(v.latest,'technical')?v.latest.technical:null,
  measures:own(v.latest,'measures')?v.latest.measures:null};});

/* kis-qgv/1: the private layer of the common engine. Never a rank, never the official publication or TARGET. */
/* KIS V stage 1 (owner 2026-11-15): the official method (calc 23.1) fed with KIS closes. The exact kis-qgv/1 fields are being agreed
   with Codex (#437); until then the #493 reader shape below is the contract, and QGV_FIELDS / QGV_OPTIONAL are the one place to
   adjust it. calc_version, price_basis_date and source (optional; KIS when absent) are what the panel shows. */
const QGV_FIELDS=Object.freeze(['schema','layer','calc_version','price_basis_date','calculated_at','financial_input_as_of','rows','coverage','rank','rank_reason','official_publication_replaced','TARGET_modified','population']);
const QGV_OPTIONAL=Object.freeze(['source','price_status','historical_pit_proven','display','stages','share_count_basis','identity_basis','total_policy','diagnostics']);
/* Codex #556 2abdd286 (mask_incomplete_totals): with total_policy THREE_AXES_REQUIRED_PRIVATE_OUTPUT every row is verification
   UNVERIFIED_REFERENCE, a row with any axis score missing has total null and total_reason THREE_AXES_REQUIRED, coverage.total and
   diagnostics {original_engine_total_count, suppressed_partial_totals} are given and coverage.engine_total_computed is gone. A file
   that contradicts this is refused. Without the policy (the earlier shape) a partial total is still never shown (qgvView). */
const TOTAL_POLICY='THREE_AXES_REQUIRED_PRIVATE_OUTPUT',THREE_AXES='THREE_AXES_REQUIRED';
const validateQgv=wrap(q=>{const at='$';
 need(q,QGV_FIELDS,at);
 if(typeof q.calc_version!=='string'||!q.calc_version)refuse('TYPE',at+'.calc_version');
 if(own(q,'source')&&(typeof q.source!=='string'||!q.source))refuse('TYPE',at+'.source');
 if(q.schema!==SCHEMA.QGV)refuse('SCHEMA_VERSION',at+'.schema');if(q.layer!=='OWNER_PRIVATE')refuse('ENUM',at+'.layer');
 if(q.rank!==null)refuse('RANK_NOT_ALLOWED',at+'.rank');if(q.official_publication_replaced!==false||q.TARGET_modified!==false)refuse('OFFICIAL_TOUCHED',at+'.official_publication_replaced');
 if(!isDay(q.price_basis_date))refuse('DATE',at+'.price_basis_date');if(!isTime(q.calculated_at))refuse('TIME',at+'.calculated_at');
 need(q.coverage,['codes','Q','G','V','QGV'],at+'.coverage');for(const k of['codes','Q','G','V','QGV'])if(!intOk(q.coverage[k])||q.coverage[k]>q.coverage.codes)refuse('COUNT_INVALID',at+'.coverage.'+k);
 if(!isObj(q.rows))refuse('TYPE',at+'.rows');
 for(const[k,r]of Object.entries(q.rows)){const p=at+'.rows.'+k;need(r,['axes','total'],p);need(r.axes,['Q','G','V'],p+'.axes');
  for(const ax of['Q','G','V']){const x=r.axes[ax];need(x,['score'],p+'.axes.'+ax);if(x.score!==null&&(typeof x.score!=='number'||!Number.isFinite(x.score)))refuse('SCORE_INVALID',p+'.axes.'+ax);}
  if(r.total!==null&&(typeof r.total!=='number'||!Number.isFinite(r.total)))refuse('SCORE_INVALID',p+'.total');
  const partial=['Q','G','V'].some(ax=>r.axes[ax].score===null);
  if(own(r,'verification')&&r.verification!==TIER.REFERENCE)refuse('ENUM',p+'.verification');
  if(own(r,'total_reason')&&r.total_reason===THREE_AXES&&r.total!==null)refuse('TOTAL_POLICY_VIOLATION',p+'.total');
  if(own(q,'total_policy')){if(r.verification!==TIER.REFERENCE)refuse('KEY_MISSING',p+'.verification');
   if(partial&&(r.total!==null||r.total_reason!==THREE_AXES))refuse('TOTAL_POLICY_VIOLATION',p+'.total');}}
 if(own(q,'total_policy')){if(q.total_policy!==TOTAL_POLICY)refuse('ENUM',at+'.total_policy');
  if(!intOk(q.coverage.total)||q.coverage.total>q.coverage.codes)refuse('COUNT_INVALID',at+'.coverage.total');
  if(own(q.coverage,'engine_total_computed'))refuse('COUNT_CONFLICT',at+'.coverage.engine_total_computed');
  need(q.diagnostics,['original_engine_total_count','suppressed_partial_totals'],at+'.diagnostics');
  if(q.diagnostics.original_engine_total_count!==null&&!intOk(q.diagnostics.original_engine_total_count))refuse('COUNT_INVALID',at+'.diagnostics.original_engine_total_count');
  if(!intOk(q.diagnostics.suppressed_partial_totals))refuse('COUNT_INVALID',at+'.diagnostics.suppressed_partial_totals');}
 return q;});

const REASON=Object.freeze({SPLIT_ADJUSTED_DISPLAY_ADAPTER_PENDING:'분할 반영 계열의 지표 어댑터 준비 중 (#498 이전 판 결과)',HELD_RANGE_IN_WINDOW:'보류 구간이 계산 창에 있음',
 CORPORATE_ACTION_IN_RAW_WINDOW:'원주가 창 안에 분할 사건',ACTION_BASIS_UNCONFIRMED:'분할 기준 미확인',IDENTITY_RANGE_UNCONFIRMED:'증권 신원 기간 미확인',
 VOLUME_SCOPE_UNCONFIRMED:'거래량 범위 미확인',INSUFFICIENT_HISTORY:'이력 부족',PRICE_NOT_AVAILABLE:'가격 없음',PRICE_BASIS_DATE_MISSING:'기준일 가격 없음',
 SOURCE_SECURITY_UNCONFIRMED:'공급처 증권 신원 미확인',PRICE_IDENTITY_CONFLICT:'가격 신원 충돌',PRICE_INPUT_HELD:'보류 구간 가격',SPLIT_AFTER_SHARE_COUNT:'주식수 기준일 뒤 분할',
 PAIRED_COMPARISON_POPULATION_NOT_ESTABLISHED:'같은 모집단·입력 비교가 확인되지 않아 순위 없음',PRICE_WINDOW_INCOMPLETE_OR_INVALID:'가격 창이 모자라거나 맞지 않음',
 RETURN_WINDOW_INCOMPLETE_OR_INVALID:'수익률 창이 모자라거나 맞지 않음',VOLUME_WINDOW_INCOMPLETE_OR_INVALID:'거래량 창이 모자라거나 맞지 않음',TRADE_SCOPE_UNCONFIRMED:'거래 범위 미확인',
 RAW_SPLIT_LIKE_JUMP_REVIEW_REQUIRED:'분할 같은 원주가 급변 · 검토 필요',PRIVATE_REFERENCE_NOT_OFFICIAL_RANK:'비공개 참고 결과라 순위 없음',WARMUP:'계산 시작 구간'});
const reasonText=c=>(typeof c==='string'&&own(REASON,c)?REASON[c]:'사유 코드 '+c);
// Codex #480: NORMAL is relative to the evaluation day, never a claim that the quote is current.
const STATUS_TEXT=Object.freeze({NORMAL:'평가일 기준 정상 · 현재 시세 최신 아님',STALE:'갱신 지연',MISSING:'자료 없음'});

// Public vs private basis day: the same day can be compared; a different day says so (owner 2026-11-05).
function basisCompare(publicDay,privateDay){
 if(!privateDay)return{same:false,text:'비공개 기준일 없음 · 공개와 비교하지 않음'};
 if(!publicDay)return{same:false,text:'공개 기준일 없음 · 비공개 기준일 '+privateDay+' · 직접 비교 제한'};
 return publicDay===privateDay?{same:true,text:'공개·비공개 기준일 같음 '+privateDay}:{same:false,text:'공개 기준일 '+publicDay+' · 비공개 기준일 '+privateDay+' · 기준일이 달라 직접 비교 제한'};}

// The fixed line on every adjusted result (owner 11/05): the real split-event validation is not done.
const ADJUSTED_NOTE='실제 분할 사건 검증 미완료 · 분할 없는 구간의 조정 경로 확인';
// Counts are this company's on this evaluation day: never a number of companies, never market coverage (owner 11/05).
const COUNT_SCOPE='(이 기업·이 평가일)';
const counts=(raw,adopted,held)=>'진단값(원시 계산) '+raw+'개 · 채택값 '+adopted+'개 '+COUNT_SCOPE+' · 미산출 '+held+'개';
/* Chart and indicator basis must agree: a result whose chart_basis or diagnostic_basis differs from the chart file's basis is not
   attached to that chart (BASIS_MISMATCH, with words), never silently. */
function basisAgreement(chartBasis,r){const d=r.diagnostic_basis,c=r.chart_basis;
 if(chartBasis===d&&chartBasis===c)return Object.freeze({code:'BASIS_MATCH',same:true,text:'차트·지표 가격 기준 같음 · '+BASIS_TEXT[d]});
 return Object.freeze({code:'BASIS_MISMATCH',same:false,text:'가격 기준 불일치 · 지표를 이 차트에 붙이지 않음 · 차트 파일 '+(BASIS_TEXT[chartBasis]||'기준 없음')+' · 지표 '+BASIS_TEXT[d]+(c!==d?' · 결과의 차트 기준 '+BASIS_TEXT[c]:'')});}
function barsMeta(b){return Object.freeze({source:b.source==='KIS retained dailyprice MODP0'?'KIS 보관 일봉 (MODP=0)':b.source,basis:BASIS_TEXT[b.basis],basisCode:b.basis,
 note:b.basis==='SPLIT_ADJUSTED'?ADJUSTED_NOTE:null,
 price_basis_date:b.price_basis_date,collected_at:b.collected_at,corrected:b.corrected_at?'정정 반영 '+b.corrected_at:'정정 증거 없음',held:b.held_ranges.length,splits:b.splits.length});}
const ADJ_STATE_TEXT=Object.freeze({CONFIRMED_SPLITS_ONLY:'확인된 분할만 반영',DOCUMENTED_NO_SPLIT:'분할 없음 확인',UNCONFIRMED:'분할 기준 미확인'});
function adjustmentStates(a){const r=isObj(a.readiness)&&isObj(a.readiness.metrics)?a.readiness.metrics:{},n={};
 for(const x of Object.values(r))if(isObj(x)&&isObj(x.adjustment)){const k=x.adjustment.state;n[k]=own(n,k)?n[k]+1:1;}
 const keys=Object.keys(ADJ_STATE_TEXT).filter(k=>n[k]);
 return keys.length?'지표별 분할 상태 · '+keys.map(k=>ADJ_STATE_TEXT[k]+' 지표 '+n[k]+'개').join(' · '):null;}
function analysisView(a){const ids=Object.keys(a.metrics).sort(),adj=a.diagnostic_basis==='SPLIT_ADJUSTED'||a.chart_basis==='SPLIT_ADJUSTED';
 return Object.freeze({status:a.status,statusText:STATUS_TEXT[a.status],data_asof:a.data_asof,collected_at:a.collected_at,
  evaluation_day:a.evaluation_day,signal_day:own(a,'signal_day')?a.signal_day:null,
  basis:a.diagnostic_basis,basisText:BASIS_TEXT[a.diagnostic_basis],chartBasis:a.chart_basis,chartBasisText:BASIS_TEXT[a.chart_basis],
  resultKind:a.result_kind,evidence:evidenceView(a.evidence,a.diagnostic_basis),adjustment:adjustmentStates(a),note:adj?ADJUSTED_NOTE:null,
  summary:counts(a.raw_count,a.adopted_count,ids.filter(id=>a.metrics[id].value===null).length),
  adopted:Object.freeze(ids.filter(id=>a.metrics[id].value!==null).map(id=>Object.freeze({id,value:String(a.metrics[id].value)}))),
  held:Object.freeze(ids.filter(id=>a.metrics[id].value===null).map(id=>Object.freeze({id,text:'미산출 · '+(a.metrics[id].null_reasons.map(reasonText).join(' · ')||'원시값 없음')})))});}
const MEASURE_LABEL=Object.freeze({momentum_3m:'모멘텀 3개월',momentum_6m:'모멘텀 6개월',momentum_12m:'모멘텀 12개월',volatility_6m:'변동성 6개월',dollar_volume_6m:'거래대금 6개월'});
const UNIT_TEXT=Object.freeze({PERCENT:'%',PERCENT_PER_DAY:'% (일간 수익률 표준편차)',USD_PER_TRADING_DAY:'USD/거래일'});
const OBS_TEXT=Object.freeze({CLOSES:'종가',DAILY_RETURNS:'일간 수익률',TRADING_DAYS:'거래일'});
// Words of the five measures: a value only when it is adopted (value not null); a diagnostic is counted, never shown.
function measuresView(m){const ids=MEASURES.map(([id])=>id),M=m.metrics;
 const win=x=>(x.window_start&&x.window_end?'관측 창 '+x.window_start+' ~ '+x.window_end:'관측 창 없음')+(x.observed_days!==null&&x.expected_days!==null?' · '+x.observed_days+' / '+x.expected_days+' '+(own(OBS_TEXT,x.observation_unit)?OBS_TEXT[x.observation_unit]:'일'):'');
 const adj=m.diagnostic_basis==='SPLIT_ADJUSTED'||m.chart_basis==='SPLIT_ADJUSTED';
 return Object.freeze({status:m.status,statusText:STATUS_TEXT[m.status],signal_day:m.signal_day,evaluation_day:m.evaluation_day,data_asof:m.data_asof,collected_at:m.collected_at,
  basis:m.diagnostic_basis,basisText:BASIS_TEXT[m.diagnostic_basis],chartBasis:m.chart_basis,settings_version:m.settings_version,
  evidence:evidenceView(m.evidence,m.diagnostic_basis),note:adj?ADJUSTED_NOTE:null,
  summary:counts(m.raw_count,m.adopted_count,ids.filter(id=>M[id].value===null).length),
  rank:'그룹 순위 미산출 · 한 기업 측정만 있음 (순위는 같은 날·같은 그룹 보드에서만 · 그룹 보드는 비공개 경로 미연결)',
  rows:Object.freeze(ids.map(id=>{const x=M[id];return Object.freeze(x.value!==null?{id,label:MEASURE_LABEL[id],kind:'VALUE',value:String(x.value)+' '+UNIT_TEXT[x.unit],window:win(x)}
   :{id,label:MEASURE_LABEL[id],kind:x.state,value:null,window:win(x),text:'미산출 · '+x.null_reasons.map(reasonText).join(' · ')+(x.state==='DIAGNOSTIC'?' · 진단값만 있음 (값 미표시)':'')});}))});}
/* The two private display tiers (owner 2026-11-15) come only from the producer's own display fields (Codex #556
   research/private_kis_reference.py reference_files / official_reference); nothing here derives a verification:
   - a chart / technical / measures file carries display {state AVAILABLE|WITHHELD, validation_tier UNVERIFIED_REFERENCE,
     label 검증 전(참고), official false, hold_reasons}; each of its metrics validation_tier VERIFIED (the adopted value is not
     null) or UNVERIFIED_REFERENCE, reference_value and reference_reasons. The qgv file carries display {validation_tier
     UNVERIFIED_REFERENCE, label, official false} and rank null.
   - 검증됨 only for a metric of tier VERIFIED with its adopted value; 검증 전(참고) for tier UNVERIFIED_REFERENCE with its
     reference_value, never put in the adopted value's place. WITHHELD: no reference value at all, one line naming the hold
     reason. A missing or unknown display or tier fails closed: no value and no 검증됨, the one line 검증 표시 없음. */
const TIER=Object.freeze({VERIFIED:'VERIFIED',REFERENCE:'UNVERIFIED_REFERENCE'});
const VERIFICATION=Object.freeze({VERIFIED:'검증됨',REFERENCE:'검증 전(참고)'});
const NO_DISPLAY='검증 표시 없음';
// The file's display: {state AVAILABLE | WITHHELD | UNKNOWN, holds (reason codes), line (the WITHHELD / UNKNOWN line), tag}.
// stateful = a file with display.state (chart / technical / measures); the qgv file has none and reads AVAILABLE when valid.
function displayOf(o,{stateful=true}={}){const d=isObj(o)&&isObj(o.display)?o.display:null;
 const ok=!!d&&d.validation_tier===TIER.REFERENCE&&d.official===false&&d.label===VERIFICATION.REFERENCE
  &&(!stateful||(['AVAILABLE','WITHHELD'].includes(d.state)&&Array.isArray(d.hold_reasons)&&d.hold_reasons.every(x=>typeof x==='string')));
 if(!ok)return Object.freeze({state:'UNKNOWN',holds:Object.freeze([]),line:NO_DISPLAY,tag:null});
 const state=stateful?d.state:'AVAILABLE',holds=stateful?Object.freeze([...d.hold_reasons]):Object.freeze([]);
 return Object.freeze({state,holds,line:state==='WITHHELD'?'보류 · '+(holds.map(reasonText).join(' · ')||'사유 없음'):null,tag:VERIFICATION.REFERENCE});}
const numeric=v=>(typeof v==='number'&&Number.isFinite(v))||isDec(v);
// One metric under its file's display: VERIFIED (adopted value), REFERENCE (reference value), WITHHELD (named once by the file's
// line) or HELD (one-line reason). A tier that does not match the values fails closed.
function metricTier(d,m,reasonsOf){
 if(d.state==='UNKNOWN')return Object.freeze({kind:'HELD',value:null,tag:null,text:NO_DISPLAY});
 if(m.validation_tier===TIER.VERIFIED&&m.value!==null&&numeric(m.value))return Object.freeze({kind:'VERIFIED',value:String(m.value),tag:VERIFICATION.VERIFIED});
 if(m.validation_tier===TIER.REFERENCE&&m.value===null){
  if(d.state==='WITHHELD')return Object.freeze({kind:'WITHHELD',value:null,tag:null,text:d.line});
  if(m.reference_value!==null&&m.reference_value!==undefined&&numeric(m.reference_value))return Object.freeze({kind:'REFERENCE',value:String(m.reference_value),tag:VERIFICATION.REFERENCE});
  const r=Array.isArray(m.reference_reasons)&&m.reference_reasons.length?m.reference_reasons:reasonsOf;
  return Object.freeze({kind:'HELD',value:null,tag:null,text:'미산출 · '+(r.map(reasonText).join(' · ')||'원시값 없음')});}
 return Object.freeze({kind:'HELD',value:null,tag:null,text:NO_DISPLAY});}
// A cell's metric rows from a validated analysis or measures file: [{id, label, kind, value, tag, text}], WITHHELD rows left out
// (the file's line names them once).
function tierRows(o,label,unit,order){const d=displayOf(o),ids=order||Object.keys(o.metrics).sort();
 const rows=ids.map(id=>{const m=o.metrics[id],t=metricTier(d,m,m.null_reasons);return Object.freeze({id,label:label(id),...t,value:t.value===null?null:t.value+unit(m)});});
 return Object.freeze({display:d,rows:Object.freeze(rows.filter(r=>r.kind!=='WITHHELD')),withheld:rows.filter(r=>r.kind==='WITHHELD').length});}
const analysisTiers=a=>tierRows(a,id=>id,()=>'');
const measuresTiers=m=>tierRows(m,id=>MEASURE_LABEL[id]||id,x=>own(UNIT_TEXT,x.unit)?' '+UNIT_TEXT[x.unit]:'',MEASURES.map(([id])=>id));
function qgvView(q,code){const c=q.coverage,n=c.codes;
 const lines=['Q 산출 '+c.Q+' / '+n,'G 산출 '+c.G+' / '+n,'V 산출 '+c.V+' / '+n,'Q·G·V 모두 '+c.QGV+' / '+n,...(intOk(c.total)?['총점 '+c.total+' / '+n]:[])];
 const dg=isObj(q.diagnostics)?q.diagnostics:null;
 const r=code&&own(q.rows,code)?q.rows[code]:null,st=code&&isObj(q.price_status)&&own(q.price_status,code)?q.price_status[code]:null;
 const axis=ax=>{const x=r.axes[ax];return x.score===null?ax+' 미산출'+(x.reason?' · '+reasonText(x.reason):''):ax+' '+(Math.round(x.score*10)/10);};
 return Object.freeze({coverage:Object.freeze(lines),price_basis_date:q.price_basis_date,calc_version:q.calc_version,source:own(q,'source')?q.source:'KIS',display:displayOf(q,{stateful:false}),
  // Codex #556 stage 1 facts for the 상태 box (counts as given, never recomputed); absent fields stay out.
  stages:isObj(q.stages)&&['price','raw_any','role_any'].every(k=>intOk(q.stages[k]))?'가격 반영 '+q.stages.price+' · V 원시값 '+q.stages.raw_any+' · V 요소 '+q.stages.role_any:null,
  bases:[q.share_count_basis,q.identity_basis].filter(x=>typeof x==='string'&&x).join(' · ')||null,
  diagnostics:dg&&intOk(dg.suppressed_partial_totals)?(intOk(dg.original_engine_total_count)?'엔진 총점 '+dg.original_engine_total_count+' · ':'')+'부분 총점 미표시 '+dg.suppressed_partial_totals:null,
  rank:'비공개 순위 없음 · '+reasonText(q.rank_reason),official:'공개 공식 순위·TARGET은 이 결과로 바뀌지 않음',
  row:r?Object.freeze({code,axes:Object.freeze(['Q','G','V'].map(axis)),// A total only with all three axes (any file shape); otherwise one short reason line.
   total:['Q','G','V'].some(ax=>r.axes[ax].score===null)||r.total_reason===THREE_AXES?'총점 미산출 · 세 축 필요':r.total===null?'총점 미산출':'QGV '+(Math.round(r.total*10)/10),
   price:st==='SUPPLIED'?'KIS 가격 반영':st?'가격 미반영 · '+reasonText(st):null}):null});}

/* screen-population-pack/2 (docs/research/screen_phase0/OPERATING_PACK_V2.md), the skeleton the hookup relies on: the schema, the
   owner-private data kind, the operating population, the generation and evaluation day, and the company table (unique column
   names once, every row an array of their length). hookup_sections, when present, is an object (each section is checked by
   the hookup). Values are not read, recomputed or logged. */
const PACK_SCHEMA='screen-population-pack/2';
const validatePack=wrap(p=>{const at='$';
 need(p,['schema','data_kind','population_id','generation_id','evaluation_day','companies'],at);
 if(p.schema!==PACK_SCHEMA)refuse('SCHEMA_VERSION',at+'.schema');
 if(p.data_kind!=='OWNER_PRIVATE')refuse('ENUM',at+'.data_kind');
 if(p.population_id!=='operating')refuse('ENUM',at+'.population_id');
 if(typeof p.generation_id!=='string'||!p.generation_id)refuse('TYPE',at+'.generation_id');
 if(!isDay(p.evaluation_day)||new Date(p.evaluation_day+'T00:00:00Z').toISOString().slice(0,10)!==p.evaluation_day)refuse('DATE',at+'.evaluation_day');
 need(p.companies,['columns','rows'],at+'.companies');
 const cols=strArr(p.companies.columns,at+'.companies.columns');
 if(!cols.length||cols.some(c=>!c)||new Set(cols).size!==cols.length)refuse('COLUMNS',at+'.companies.columns');
 if(!Array.isArray(p.companies.rows))refuse('TYPE',at+'.companies.rows');
 p.companies.rows.forEach((r,i)=>{if(!Array.isArray(r)||r.length!==cols.length)refuse('ROW_LENGTH',at+'.companies.rows['+i+']');});
 if(own(p,'hookup_sections')&&!isObj(p.hookup_sections))refuse('TYPE',at+'.hookup_sections');
 return p;});

/* Account storage transport (DC-117, design §3.1-§3.3, §5.1): the index, one kind's read, one kind's write or delete (body null),
   in the six kinds of the design. Transport only: the screen decides when, asks, merges and words it; nothing here keeps, stores,
   logs or retries anything. Signed in only: without a live token, with another kind or with a malformed write, nothing is sent.
   Every answer is checked to its exact shape and every status is one fixed code (ACCOUNT_CODES). The promise always resolves:
   {ok:true, value} or {ok:false, code} (+ retryAfter seconds or null on ACCOUNT_RATE_LIMITED, + current {version, updated_at,
   body} on VERSION_CONFLICT). A browser reads Retry-After only when the Worker exposes it, so it is null there until then. */
const ACCOUNT_ROUTE='/private/data';
const ACCOUNT_KINDS=Object.freeze(['favorites','recent','holdings','qgv-settings','macro-judgement','prompt-copies']);
const ACCOUNT_CODES=Object.freeze(['AUTH_REQUIRED','ACCOUNT_KIND_UNKNOWN','REQUEST_INVALID','ACCOUNT_DOC_INVALID','AUTH_FORBIDDEN','ROUTE_NOT_FOUND',
 'VERSION_CONFLICT','ACCOUNT_DOC_TOO_LARGE','ACCOUNT_TOTAL_TOO_LARGE','CONTENT_TYPE_INVALID','ACCOUNT_RATE_LIMITED','ACCOUNT_STORE_UNAVAILABLE',
 'NETWORK_UNAVAILABLE','CANCELED','ACCOUNT_RESPONSE_INVALID']);
const exactKeys=(o,keys)=>isObj(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
const accountKind=k=>typeof k==='string'&&ACCOUNT_KINDS.includes(k);
// Version 0 = never written (no time); a written or deleted kind has a version ≥ 1 and its time. A body is an object or null.
const accountVersion=(v,t)=>Number.isSafeInteger(v)&&v>=0&&(v===0?t===null:isTime(t));
const accountBody=(b,v)=>b===null||isObj(b)&&v>0;
const safeCount=n=>Number.isSafeInteger(n)&&n>=0;
function accountIndexOk(v){
 if(!exactKeys(v,['schema','kinds','limits'])||v.schema!=='account-index/1'||!exactKeys(v.kinds,ACCOUNT_KINDS)||!exactKeys(v.limits,[...ACCOUNT_KINDS,'total']))return false;
 return ACCOUNT_KINDS.every(k=>{const x=v.kinds[k];return exactKeys(x,['version','updated_at','bytes'])&&accountVersion(x.version,x.updated_at)&&safeCount(x.bytes);})
  &&Object.values(v.limits).every(n=>safeCount(n)&&n>0);}
// A read carries the body; a write's answer does not.
const accountDocOk=(v,kind,read)=>exactKeys(v,read?['schema','kind','version','updated_at','body']:['schema','kind','version','updated_at'])
 &&v.schema==='account-doc/1'&&v.kind===kind&&accountVersion(v.version,v.updated_at)&&(!read||accountBody(v.body,v.version));
const accountConflictOk=b=>exactKeys(b,['error','current'])&&exactKeys(b.error,['code'])&&b.error.code==='VERSION_CONFLICT'
 &&exactKeys(b.current,['version','updated_at','body'])&&accountVersion(b.current.version,b.current.updated_at)&&accountBody(b.current.body,b.current.version);

/* The authenticated client. win = the page window (google), origin = the approved private Worker origin, send(url, init) =
   the layer's gated network call (prices.js; network stays in the layer). connect() must run inside a click (GIS opens its
   window from the user gesture). */
function createClient({win,clientId,origin,send,now=()=>Date.now()}={}){
 let token='',expiresAt=0,epoch=0;const listeners=new Set();
 const notify=()=>{for(const f of[...listeners]){try{f();}catch(_){}}};
 const oauth=()=>win&&win.google&&win.google.accounts&&win.google.accounts.oauth2;
 const drop=()=>{token='';expiresAt=0;epoch++;notify();};
 const connected=()=>{if(token&&expiresAt<=now())drop();return!!token;};
 function state(){return Object.freeze({ready:!!clientId&&!!origin&&typeof send==='function',gis:!!oauth(),connected:connected()});}
 function connect(){return new Promise((resolve,reject)=>{const o=oauth();if(!o||!clientId||!origin){reject(Error('LOGIN_UNAVAILABLE'));return;}
  const client=o.initTokenClient({client_id:clientId,scope:'openid email',include_granted_scopes:false,prompt:'',callback:r=>{
   const scopes=r&&typeof r.scope==='string'?[...new Set(r.scope.trim().split(/\s+/).map(s=>s==='https://www.googleapis.com/auth/userinfo.email'?'email':s))].sort():[];
   const secs=r?Number(r.expires_in):NaN;
   if(!r||r.error||typeof r.access_token!=='string'||!/^[A-Za-z0-9._~-]{1,4096}$/.test(r.access_token)||!Number.isFinite(secs)||secs<=0||scopes.join(' ')!==SCOPES.join(' ')){reject(Error('LOGIN_REFUSED'));return;}
   token=r.access_token;expiresAt=now()+Math.min(secs,3600)*1000-30000;epoch++;notify();resolve(state());},error_callback:()=>reject(Error('LOGIN_CANCELED'))});
  client.requestAccessToken();});}
 function disconnect(){drop();}
 // opts.session (the layer's retry): the session() the first try ran in; another session (a sign-out, a new sign-in, an
 // expiry) cancels the read before anything is sent, so a request of an earlier click never goes out in a new session.
 async function get(route,symbol,signal,opts){
  const part=own(PARTS,route)?PARTS[route]:null;
  if(!part&&!own(ROUTE,route))throw Error('ROUTE_UNKNOWN');const bySym=!part&&BY_SYMBOL.includes(route);if(bySym&&(typeof symbol!=='string'||!SYMBOL.test(symbol)))throw Error('REQUEST_INVALID');
  if(part&&symbol!==null&&symbol!==undefined)throw Error('REQUEST_INVALID');
  const live=connected();
  if(opts&&opts.session!==undefined&&opts.session!==epoch)throw Error('CANCELED');
  if(!live)throw Error('AUTH_REQUIRED');const mine=epoch;
  const url=part?origin+ROUTE[part.route]+part.query:origin+ROUTE[route]+(bySym?'?symbol='+symbol:'');
  // An answer that never came (the request failed: a network or CORS failure, as when the runtime ends the Worker at its CPU
  // limit, error 1102) or a 5xx without the Worker's fixed error code is marked unreachable: the layer may try it once more
  // (prices.js kisOne). The Worker's own coded answers and 401 / 403 / 404 / 429 are never marked.
  const unreachable=()=>{const e=Error('UPSTREAM_UNAVAILABLE');e.unreachable=true;return e;};
  let res;try{res=await send(url,{method:'GET',headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal});}
  catch(e){if(signal&&signal.aborted)throw Error('CANCELED');throw unreachable();}
  if(mine!==epoch)throw Error('CANCELED');
  let body=null;try{body=await res.json();}catch(_){body=null;}
  if(mine!==epoch)throw Error('CANCELED');
  if(res.status===401||res.status===403){const code=body&&body.error&&typeof body.error.code==='string'?body.error.code:'AUTH_FORBIDDEN';if(code==='AUTH_FORBIDDEN'||code==='ORIGIN_FORBIDDEN')drop();throw Error(code==='ORIGIN_FORBIDDEN'?'AUTH_FORBIDDEN':code);}
  if(!res.ok){const coded=!!(body&&body.error&&typeof body.error.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(body.error.code));
   if(!coded&&res.status>=500)throw unreachable();throw Error(coded?body.error.code:'UPSTREAM_UNAVAILABLE');}
  // The pack fails closed before the common check: any answer that is not screen-population-pack/2 of the operating population
  // (null, an array, a string or an unreadable body included) is SECTION_INVALID, and the session is checked again (expiry
  // included) right before it is handed on, so a pack of an earlier session is never returned.
  if(part===PARTS.pack){if(!validatePack(body).ok)throw Error('SECTION_INVALID');if(session()!==mine)throw Error('CANCELED');return body;}
  if(!isObj(body))throw Error('KIS_SERIES_INVALID');
  return body;}
 // The current sign-in session: a number that changes on every sign-in, sign-out, server 403 and expiry.
 const session=()=>{connected();return epoch;};
 /* privateGet(kind, key, signal) -> the assembly document of one PRIVATE_ROUTE, or throws Error(code): kind is a
    PRIVATE_ROUTE name; key is the company KEY for a per-company route and null for a whole route (anything else is
    REQUEST_INVALID before a request). Nothing is sent before a sign-in (AUTH_REQUIRED). A sign-out, a new sign-in, an expiry or
    the caller's signal while it runs is CANCELED, so an answer of an earlier session is never returned. The Worker's fixed codes
    (PRIVATE_NOT_READY, PRIVATE_COMPANY_NOT_FOUND, PRIVATE_ROOT_INVALID, PRIVATE_SHARD_INVALID, PRIVATE_ASSET_INVALID,
    REQUEST_INVALID, TOKEN_*, UPSTREAM_*) pass through; a 401 / 403 signs out as get() does; an uncoded 404 is ROUTE_NOT_FOUND
    (a Worker without the route), an uncoded 5xx or a network failure UPSTREAM_UNAVAILABLE. A 200 whose body is not exactly that
    route's document (schema, a real edition_day, and the KEY asked for a per-company route) is PRIVATE_DOC_INVALID. */
 async function privateGet(kind,key,signal){
  if(typeof kind!=='string'||!own(PRIVATE_ROUTE,kind))throw Error('ROUTE_UNKNOWN');
  const per=PRIVATE_COMPANY.includes(kind);
  if(per?typeof key!=='string'||!SYMBOL.test(key):key!==null&&key!==undefined)throw Error('REQUEST_INVALID');
  if(!connected())throw Error('AUTH_REQUIRED');
  if(signal&&signal.aborted)throw Error('CANCELED');
  const mine=epoch,url=origin+PRIVATE_ROUTE[kind]+(per?'?company='+key:'');
  let res;try{res=await send(url,{method:'GET',headers:{Authorization:'Bearer '+token},credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal});}
  catch(_){if(signal&&signal.aborted||session()!==mine)throw Error('CANCELED');throw Error('UPSTREAM_UNAVAILABLE');}
  if(session()!==mine)throw Error('CANCELED');
  let body=null;try{body=await res.json();}catch(_){body=null;}
  if(session()!==mine||signal&&signal.aborted)throw Error('CANCELED');
  const code=isObj(body)&&isObj(body.error)&&typeof body.error.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(body.error.code)?body.error.code:null;
  if(res.status===401||res.status===403){const c=code||'AUTH_FORBIDDEN';if(c==='AUTH_FORBIDDEN'||c==='ORIGIN_FORBIDDEN')drop();throw Error(c==='ORIGIN_FORBIDDEN'?'AUTH_FORBIDDEN':c);}
  if(!res.ok){if(code)throw Error(code);throw Error(res.status===404?'ROUTE_NOT_FOUND':'UPSTREAM_UNAVAILABLE');}
  if(!isObj(body)||body.schema!==PRIVATE_SCHEMA[kind]||!isDay(body.edition_day)||per&&body.key!==key)throw Error('PRIVATE_DOC_INVALID');
  return body;}
 // Account storage (see ACCOUNT_ROUTE): put = the PUT text or null (a GET). One try; a sign-out, a new sign-in, an expiry or the
 // caller's signal while it runs is CANCELED (a write may then have been kept; the next index read shows its version).
 const fail=(code,extra)=>freeze({ok:false,code,...extra});
 async function account(kind,put,opts){const signal=opts&&opts.signal?opts.signal:undefined;
  if(!connected())return fail('AUTH_REQUIRED');if(signal&&signal.aborted)return fail('CANCELED');const mine=epoch;
  const headers=put===null?{Authorization:'Bearer '+token}:{Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const init=put===null?{method:'GET',headers,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal}
   :{method:'PUT',headers,body:put,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal};
  let res;try{res=await send(origin+ACCOUNT_ROUTE+(kind===null?'':'/'+kind),init);}catch(_){return fail(signal&&signal.aborted?'CANCELED':'NETWORK_UNAVAILABLE');}
  if(session()!==mine)return fail('CANCELED');
  let b=null;try{b=JSON.parse(JSON.stringify(await res.json()));}catch(_){b=null;}
  // session() checks the expiry again (Codex #674): a token that ran out while the answer was on its way is a cancel, not a copy.
  if(session()!==mine||signal&&signal.aborted)return fail('CANCELED');
  const s=res&&res.status,code=isObj(b)&&isObj(b.error)&&typeof b.error.code==='string'?b.error.code:null;
  if(s===200)return(kind===null?accountIndexOk(b):accountDocOk(b,kind,put===null))?freeze({ok:true,value:b}):fail('ACCOUNT_RESPONSE_INVALID');
  if(s===401||s===403){drop();return fail('AUTH_FORBIDDEN');}
  if(s===409&&put!==null)return accountConflictOk(b)?fail('VERSION_CONFLICT',{current:b.current}):fail('ACCOUNT_RESPONSE_INVALID');
  if(s===413)return fail(code==='ACCOUNT_TOTAL_TOO_LARGE'?code:'ACCOUNT_DOC_TOO_LARGE');
  if(s===415)return fail('CONTENT_TYPE_INVALID');
  if(s===429){const r=res.headers&&typeof res.headers.get==='function'?res.headers.get('Retry-After'):null;
   return fail('ACCOUNT_RATE_LIMITED',{retryAfter:typeof r==='string'&&/^[1-9]\d{0,5}$/.test(r)?Number(r):null});}
  if(s===404)return fail('ROUTE_NOT_FOUND');
  if(s>=400&&s<500)return fail(code==='ACCOUNT_DOC_INVALID'?code:'REQUEST_INVALID');
  if(s>=500&&s<600)return fail('ACCOUNT_STORE_UNAVAILABLE');
  return fail('ACCOUNT_RESPONSE_INVALID');}
 // accountIndex(opts) → value {schema 'account-index/1', kinds {<kind>: {version, updated_at, bytes}}, limits {<kind>: bytes, total}}.
 const accountIndex=opts=>account(null,null,opts);
 // accountRead(kind, opts) → value {schema 'account-doc/1', kind, version, updated_at, body} (never written: version 0, body null).
 async function accountRead(kind,opts){return accountKind(kind)?account(kind,null,opts):fail('ACCOUNT_KIND_UNKNOWN');}
 // accountWrite(kind, baseVersion, body, opts), body null = delete → value {schema 'account-doc/1', kind, version, updated_at}.
 async function accountWrite(kind,baseVersion,body,opts){if(!accountKind(kind))return fail('ACCOUNT_KIND_UNKNOWN');
  if(!Number.isSafeInteger(baseVersion)||baseVersion<0||body!==null&&!isObj(body))return fail('REQUEST_INVALID');
  let put=null;try{put=JSON.stringify({schema:'account-put/1',base_version:baseVersion,body});}catch(_){put=null;}
  return typeof put==='string'?account(kind,put,opts):fail('REQUEST_INVALID');}
 return Object.freeze({state,connect,disconnect,get,privateGet,session,accountIndex,accountRead,accountWrite,subscribe:f=>{listeners.add(f);return()=>listeners.delete(f);}});}

return Object.freeze({SCHEMA,ROUTE,PARTS,PRIVATE_ROUTE,PRIVATE_COMPANY,PRIVATE_SCHEMA,PACK_SCHEMA,ACCOUNT_KINDS,ACCOUNT_CODES,ADJUSTED_NOTE,BASIS_TEXT,SETTINGS_BY_BASIS,CLASS_SHARES,ETFS,QGV_FIELDS,QGV_OPTIONAL,TOTAL_POLICY,VERIFICATION,TIER,requestSymbol,universeCode,displayOf,analysisTiers,measuresTiers,validateTokenStatus,tokenStatusView,validateBars,validateAnalysis,validateMeasures,validateQgv,validatePack,stockParts,basisCompare,basisAgreement,barsMeta,analysisView,measuresView,qgvView,reasonText,createClient});
});
