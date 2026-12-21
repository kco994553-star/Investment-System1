/* Public zone, real data (owner 12/4: connect the new screen's public zone; CSP connect-src 'self', same-origin public files only,
   no Worker and no other host). Connected tabs: 리더보드 and QGV 설정, at the 전체 시장 scope.
   - Source: the central publication the site already serves, read by the current site's own reader QgvOfficial.load
     (web_assets/qgv-official.js, loaded by name; it names its file and validates it strictly), and the reviewed company names read
     by EntitySearch.loadNames (web_assets/entity-search.js, loaded by name). This bundle names no data file itself.
   - Every request goes through sameOrigin(): a bare file name only (no path, scheme or query), credentials omitted, no cache,
     redirects refused, no referrer. Nothing is stored and nothing is sent anywhere else.
   - fromOfficial() turns a validated publication into the screen model's data shape (live:true). Rows are the Universe codes
     (TARGET rows are not part of the population). Scores, ranks and the QG reference order are the publication's own values,
     never recomputed; a missing value stays null with its reason (NA is never 0). The spec's sector and sub-industry
     classification is not public yet, so every row is 'unpublished' (no sector, no sub-industry, no scope rank) until the
     public classification file is published; nothing is borrowed from another classification.
   - The public V shows its own freshness: 갱신 지연 when more completed New York sessions than the reader's FRESH_SESSIONS follow
     the price basis day (QgvOfficial.sessionsAfter, the same rule the old screens use).
   Pure parts are node-requirable: IS2Scope.live. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{const S=root.IS2Scope=root.IS2Scope||{};S.live=api;const P=root.IS2ScopeParts;if(P&&P.privateLive&&typeof P.privateLive.install==='function')P.privateLive.install(root);}})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const FACTORS=Object.freeze(['q_profitability','q_moat_proxy','q_earnings_quality','q_financial_safety','q_capital_allocation',
 'g_revenue_growth','g_per_share_growth','g_growth_efficiency','g_consistency','g_recent_acceleration',
 'v_earnings_yield','v_fcf_yield','v_vs_industry','v_vs_own_history','v_expectation_check']);
const COLUMNS=Object.freeze(['company_id','display_name','sector_id','industry_id','classification_status','country_tags_available',
 'incorporation_code','headquarters_code','reporting_form','total','q','g','v','rank_market','rank_sector','rank_industry',
 'official_tie_order','qg_reference_order',...FACTORS,'reason_total','reason_q','reason_g','reason_v',
 // The axis weights the published total really used (preset × company-type adjustment, summing to 100) and the published
 // value-trap result: only for the 전후 비교 preview and the 점수 분해 of a company (owner 12/13). Nothing here changes a score.
 'w_q','w_g','w_v','value_trap_gate']);
const CONNECTED=Object.freeze(['leaderboard','qgv']);
const TARGET='TARGET:';
const UNPUBLISHED='unpublished';
const BARE=/^[a-z0-9][a-z0-9._-]{0,80}$/;

/* A finite number as a plain decimal string (the aggregate rules read decimals as strings); null stays null. */
function decimal(x){
 if(x===null||x===undefined)return null;
 if(typeof x!=='number'||!Number.isFinite(x))throw Error('LIVE_SCORE_INVALID');
 let s=String(x);
 if(/e/i.test(s))s=x.toFixed(12).replace(/\.?0+$/,'');
 if(s==='-0')s='0';
 return s;
}
const symbolOf=(code)=>{const i=code.indexOf(':');return i<0?code:code.slice(i+1);};
const axis=(row,a)=>row.axes&&row.axes[a]?row.axes[a]:null;

/* fromOfficial(payload, names, {sessions, freshSessions}) -> data (live:true) for IS2Scope.state.model.
   names: EntitySearch name index (get(code)) or null; companyTitle: EntitySearch.companyTitle or null. */
function fromOfficial(payload,{names=null,companyTitle=null,sessions=null,freshSessions=null}={}){
 if(!payload||typeof payload!=='object'||!payload.rows||!payload.times||!payload.population)throw Error('LIVE_PAYLOAD_INVALID');
 const codes=Object.keys(payload.rows).filter(k=>!k.startsWith(TARGET));
 if(!codes.length)throw Error('LIVE_PAYLOAD_EMPTY');
 // The official tie rule (ticker, then row key) as one order over the population, for the screen's own preview ranks only.
 const tie=new Map([...codes].sort((a,b)=>{const x=symbolOf(a),y=symbolOf(b);return x<y?-1:x>y?1:a<b?-1:a>b?1:0;}).map((k,i)=>[k,i+1]));
 const rows=codes.map(code=>{
  const r=payload.rows[code],rec=names&&typeof names.get==='function'?names.get(code):null;
  const title=companyTitle&&rec?companyTitle(rec,symbolOf(code),'ko-KR'):null;
  const ax={Q:axis(r,'Q'),G:axis(r,'G'),V:axis(r,'V')};
  const factor=(f)=>r.factors&&r.factors[f]?decimal(r.factors[f].score):null;
  const out={company_id:code,display_name:title||symbolOf(code),sector_id:null,industry_id:null,classification_status:UNPUBLISHED,
   country_tags_available:false,incorporation_code:null,headquarters_code:null,reporting_form:null,
   total:decimal(r.total),q:ax.Q?decimal(ax.Q.score):null,g:ax.G?decimal(ax.G.score):null,v:ax.V?decimal(ax.V.score):null,
   rank_market:Number.isInteger(r.rank)?r.rank:null,rank_sector:null,rank_industry:null,official_tie_order:tie.get(code),
   qg_reference_order:Number.isInteger(r.qg_reference_order)?r.qg_reference_order:null,
   reason_total:r.total_reason||null,reason_q:ax.Q?ax.Q.reason||null:null,reason_g:ax.G?ax.G.reason||null:null,reason_v:ax.V?ax.V.reason||null:null};
  for(const f of FACTORS)out[f]=factor(f);
  const rw=r.weights&&typeof r.weights==='object'?r.weights:null,wOf=(k)=>rw&&typeof rw[k]==='number'&&Number.isFinite(rw[k])&&rw[k]>=0?decimal(rw[k]):null;
  const wq=wOf('Q'),wg=wOf('G'),wv=wOf('V'),whole=wq!==null&&wg!==null&&wv!==null&&typeof r.value_trap_gate==='boolean';
  out.w_q=whole?wq:null;out.w_g=whole?wg:null;out.w_v=whole?wv:null;out.value_trap_gate=whole?r.value_trap_gate:null;
  return COLUMNS.map(c=>out[c]);
 });
 const basis=payload.times.price_basis_date,stale=sessions===null||freshSessions===null||sessions>freshSessions;
 return{live:true,example:false,
  source:{kind:'OFFICIAL_PUBLICATION',publication_id:payload.publication_id||null,calc_version:payload.calc_version||null,
   price_basis_date:basis,generated_at:payload.times.generated_at||null,verified_at:payload.times.verified_at||null},
  // The publication's population version (a classification file must match it; Codex #792, README 「공개 분류」).
  population:{id:'operating',name:'운영 '+codes.length,evaluation_day:basis,version:payload.population&&typeof payload.population.version==='string'?payload.population.version:null,classification_version:null},
  v_status:{stale,sessions,label:stale?'갱신 지연':'최신'},
  names_loaded:!!names,
  // The denominator of the published market rank: the publication's own count of ranked rows (the reader has already checked
  // it against the rows). It counts every ranked row of the publication, so it is not the number of ranked rows shown here.
  ranked_market:payload.coverage&&Number.isInteger(payload.coverage.ranked)&&payload.coverage.ranked>0?payload.coverage.ranked:null,
  // The issuer number of each row as published (null when the row has none): the 뉴스·공시 readers are matched by it.
  ciks:Object.fromEntries(codes.map(code=>[code,typeof payload.rows[code].cik==='string'?payload.rows[code].cik:null])),
  sectors:[],countries:[],other_reasons:null,factors:[...FACTORS],columns:[...COLUMNS],rows};
}

/* sameOrigin(fetchImpl) -> fetch for the readers: a bare file name of this site only, with the fixed options. */
function sameOrigin(fetchImpl){
 return function(name,opts={}){
  if(typeof name!=='string'||!BARE.test(name))return Promise.reject(Error('LIVE_NAME_REFUSED'));
  return fetchImpl(name,{...opts,method:'GET',mode:'same-origin',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
 };
}

// The validated publication load() read last: the QGV detail part reuses it, so the official file is not asked for twice.
let OFFICIAL=null;
/* load(globals) -> {ok:true,data} | {ok:false,reason}: never throws. globals: {QgvOfficial, EntitySearch, fetch}. */
async function load(g){
 const O=g&&g.QgvOfficial,E=g&&g.EntitySearch;
 if(!O||typeof O.load!=='function'||typeof g.fetch!=='function')return{ok:false,reason:'LIVE_READER_MISSING'};
 const get=sameOrigin(g.fetch);
 let got;
 try{got=await O.load(get);}catch(e){return{ok:false,reason:typeof O.reasonOf==='function'?O.reasonOf(e):'OFFICIAL_UNAVAILABLE'};}
 if(!got||got.state!=='OFFICIAL')return{ok:false,reason:'OFFICIAL_NOT_PUBLISHED'};
 OFFICIAL=got.payload;
 let names=null;
 if(E&&typeof E.loadNames==='function'){try{names=await E.loadNames({fetch:get});}catch(_){names=null;}}
 let sessions=null;
 try{const today=typeof O.nyToday==='function'?O.nyToday():null;sessions=typeof O.sessionsAfter==='function'?O.sessionsAfter(got.payload.times.price_basis_date,today):null;}catch(_){sessions=null;}
 try{
  return{ok:true,data:fromOfficial(got.payload,{names,companyTitle:E&&typeof E.companyTitle==='function'?E.companyTitle:null,sessions,freshSessions:O.FRESH_SESSIONS??null})};
 }catch(e){return{ok:false,reason:e&&/^LIVE_[A-Z_]+$/.test(e.message)?e.message:'LIVE_PAYLOAD_INVALID'};}
}

/* loadNews(globals) -> {ok:true, sec, news} | {ok:false, reason}: never throws. 뉴스·공시 tab (owner 12/5, public zone): the
   site's own readers SecDisclosures.load and NewsSignals.load (web_assets, loaded by name) name and validate their own files;
   this bundle names no data file. One of the two may be null (that source could not be read). globals: {SecDisclosures,
   NewsSignals, fetch}. Title, link, time, company and classification only; nothing here reaches a score. */
async function loadNews(g){
 const D=g&&g.SecDisclosures,N=g&&g.NewsSignals;
 if(!D||typeof D.load!=='function'||!N||typeof N.load!=='function'||typeof N.timeline!=='function'||typeof g.fetch!=='function')return{ok:false,reason:'NEWS_READER_MISSING'};
 const view={fetch:sameOrigin(g.fetch)},safe=(f)=>{try{return Promise.resolve(f(view)).catch(()=>null);}catch(_){return Promise.resolve(null);}};
 const[sec,news]=await Promise.all([safe(D.load),safe(N.load)]);
 if(!sec&&!news)return{ok:false,reason:'NEWS_UNAVAILABLE'};
 return{ok:true,sec:sec||null,news:news||null};
}
/* newsKey(company_id, cik, byCik): the readers' company key for a population row. The readers' own issuer list decides
   (byCik: issuer number -> reader key, from SecDisclosures.CIKS; #676 review: a reader key is not always the ticker); only a
   row whose issuer the readers do not list falls back to the code after the exchange prefix, lower case. */
const newsKey=(id,cik=null,byCik=null)=>{
 if(typeof id!=='string')return null;
 const known=cik&&byCik&&typeof byCik.get==='function'?byCik.get(cik):null;
 return typeof known==='string'?known:symbolOf(id).toLowerCase();
};

/* loadMacro(globals) -> {ok:true, payload} | {ok:false, reason}: never throws. 매크로 tab, evidence lines only (owner 12/5):
   the site's own reader MacroEvidence.read names and validates its file and changes no state of that reader. Government
   statistics only; an exploration view that reaches no official judgement, probability, gate or score. */
async function loadMacro(g){
 const E=g&&g.MacroEvidence;
 if(!E||typeof E.read!=='function'||typeof E.summary!=='function'||typeof E.events!=='function'||typeof g.fetch!=='function')return{ok:false,reason:'MACRO_READER_MISSING'};
 let r=null;try{r=await E.read({fetch:sameOrigin(g.fetch)});}catch(_){r=null;}
 if(!r||!r.payload)return{ok:false,reason:r&&typeof r.status==='string'&&/^[A-Z_]{3,40}$/.test(r.status)?'MACRO_'+r.status:'MACRO_UNAVAILABLE'};
 return{ok:true,payload:r.payload};
}

/* loadLights(globals) -> {ok:true, value} | {ok:false, reason}: never throws. 매크로 tab, public warning lights (owner 12/5):
   the site's own reader MacroLights.load (through PublicScreens.loadFile; both loaded by name) names, reads and validates its
   file and leaves the old screen's state alone. value: the reader's merged view with the two device lights not loaded (they
   use prices and belong to the private zone). Nothing here reaches a score, a rank or a sell decision. */
async function loadLights(g){
 const L=g&&g.MacroLights;
 if(!L||typeof L.load!=='function'||typeof g.fetch!=='function')return{ok:false,reason:'LIGHTS_READER_MISSING'};
 let r=null;try{r=await L.load({fetch:sameOrigin(g.fetch)},{});}catch(_){r=null;}
 if(!r||r.status!=='LOADED'||!r.value||!r.value.lights)return{ok:false,reason:r&&typeof r.status==='string'&&/^[A-Z_]{3,40}$/.test(r.status)&&r.status!=='LOADED'?'LIGHTS_'+r.status:'LIGHTS_UNAVAILABLE'};
 return{ok:true,value:r.value};
}

/* loadDetail(globals) -> {ok:true, api} | {ok:false, reason}: never throws. 기업 QGV 상세 (owner 12/6, 「원지표 전부」): Codex's
   screen part C (published by name beside this bundle, DC-118) names and reads its own source file through the same-origin reader
   given here and checks it against the publication's pinned hash; this bundle names no data file. api is the part's own result
   (company, inventory, detail): scores are the publication's, raw values the SEC factor file's. Nothing here reaches a score.
   globals: {Part, QgvOfficial, SecQgv2, fetch}. */
async function loadDetail(g){
 const P=g&&g.Part,O=g&&g.QgvOfficial,Q=g&&g.SecQgv2;
 if(!P||typeof P.load!=='function'||!O||typeof O.state!=='function'||!Q||typeof g.fetch!=='function')return{ok:false,reason:'DETAIL_READER_MISSING'};
 if(!OFFICIAL)return{ok:false,reason:'DETAIL_NO_PUBLICATION'};
 try{
  const r=await P.load({QgvOfficial:O,SecQgv2:Q,fetch:sameOrigin(g.fetch)},{publication:OFFICIAL});
  return r&&r.state==='AVAILABLE'&&typeof r.inventory==='function'&&typeof r.detail==='function'?{ok:true,api:r}:{ok:false,reason:'DETAIL_'+(r&&typeof r.state==='string'&&/^[A-Z_]+$/.test(r.state)?r.state:'UNAVAILABLE')};
 }catch(_){return{ok:false,reason:'DETAIL_UNAVAILABLE'};}
}
/* loadOperating(globals) -> {ok:true, data, api} | {ok:false, reason}: never throws. 운영 기업 공시 목록 (owner 12/6 「기반을
   만들어」, Codex's screen part B published by name beside this bundle): the part names and reads its own file once through the
   same-origin reader given here and validates it strictly (a file it cannot read or does not accept is null); this bundle
   names no data file. data is shared by the company home's event list (api.companyEvents) and the 뉴스·공시 tab (api.select).
   Filing metadata only: no price, no body text, nothing here reaches a score. globals: {Part, fetch, pin?}. */
async function loadOperating(g){
 const P=g&&g.Part;
 if(!P||typeof P.load!=='function'||typeof P.select!=='function'||typeof P.companyEvents!=='function'||typeof g.fetch!=='function')return{ok:false,reason:'OPERATING_READER_MISSING'};
 try{const data=await P.load({fetch:sameOrigin(g.fetch)},g.pin||null);return data?{ok:true,data,api:P}:{ok:false,reason:'OPERATING_UNAVAILABLE'};}
 catch(_){return{ok:false,reason:'OPERATING_UNAVAILABLE'};}
}
/* joinClassification(data, doc, names, opts) -> {ok:true,data}|{ok:false,reason}: puts the public classification
   (screen-public-classification/1, docs/research/screen_phase0/README.md 「공개 분류」; Codex 12/15 decisions on #794) on the rows of
   fromOfficial's model. Pure: Main's read path fetches the file and the display names, this only checks and joins.
   - The file must be OPERATING (synthetic only with opts.synthetic, for tests), of the same publication, evaluation day and
     population as the official publication, with exactly the columns of the contract, one row per company of the model, and
     no unknown company, status or id.
   - Status: assigned (sector + sub-industry, the sub-industry's parent = the sector), sector_only (sector only), unclassified /
     conflict / outside (neither). null is a review gap (Codex #794 decision 1): neither, shown like unclassified.
   - names = {classification_version, sectors:[{id,name}], industries:[{id,name,parent}]} (IS2Scope.classificationNames, #795),
     of the same classification_version as the file; country codes are null when country_tags_available is false; a sector or
     sub-industry with no company is left out of the model.
   - Ranks inside a sector or sub-industry are the official market order re-numbered from 1 inside it (README: rows with an
     official market rank only), never a new score. */
const CLASS_SCHEMA='screen-public-classification/1';
const CLASS_COLUMNS=Object.freeze(['company_id','sector_id','industry_id','classification_status','incorporation_code','headquarters_code','reporting_form','country_tags_available']);
const CLASS_STATUS=new Set(['assigned','sector_only','unclassified','conflict','outside']);
// The fixed country dictionary the producer tags countries with (investment_system.classification, providers/sec_issuer_sic.py
// COUNTRY_DICTIONARY_VERSION; the node test checks the two stay equal). Codex #792: a file of another one is refused whole.
const CLASS_COUNTRY_VERSION='edgar-countries/2';
function joinClassification(data,doc,names,opts={}){
 const bad=(reason)=>({ok:false,reason});
 if(!data||!Array.isArray(data.columns)||!Array.isArray(data.rows)||!data.source||!data.population)return bad('MODEL_INVALID');
 if(!doc||typeof doc!=='object'||doc.schema!==CLASS_SCHEMA)return bad('CLASSIFICATION_SCHEMA');
 if(doc.data_kind!=='OPERATING'&&!(opts.synthetic&&doc.data_kind==='SYNTHETIC'))return bad('CLASSIFICATION_DATA_KIND');
 if(doc.publication_id!==data.source.publication_id||doc.evaluation_day!==data.source.price_basis_date||doc.population_id!==data.population.id)return bad('CLASSIFICATION_PUBLICATION_MISMATCH');
 if(typeof data.population.version!=='string'||doc.population_version!==data.population.version)return bad('CLASSIFICATION_POPULATION_VERSION');
 const t=doc.companies;
 if(!t||!Array.isArray(t.columns)||!Array.isArray(t.rows)||t.columns.length!==CLASS_COLUMNS.length||CLASS_COLUMNS.some((c,i)=>t.columns[i]!==c))return bad('CLASSIFICATION_COLUMNS');
 if(!names||!Array.isArray(names.sectors)||!Array.isArray(names.industries))return bad('CLASSIFICATION_NAMES');
 // The dictionary must be the one the file was classified with (Codex #792 차단 1; IS2Scope.classificationNames carries its version).
 if(typeof doc.classification_version!=='string'||doc.classification_version!==names.classification_version)return bad('CLASSIFICATION_VERSION');
 if(doc.country_dictionary_version!==CLASS_COUNTRY_VERSION)return bad('CLASSIFICATION_COUNTRY_VERSION');
 const secName=new Map(names.sectors.map(x=>[x.id,x.name])),ind=new Map(names.industries.map(x=>[x.id,x]));
 const col=(c)=>data.columns.indexOf(c),ci=col('company_id'),byId=new Map();
 for(const r of t.rows){
  if(!Array.isArray(r)||r.length!==CLASS_COLUMNS.length)return bad('CLASSIFICATION_ROW');
  const [id,sec,sub,st,inc,hq,form,tags]=r;
  if(typeof id!=='string'||byId.has(id))return bad('CLASSIFICATION_ROW');
  if(st!==null&&!CLASS_STATUS.has(st))return bad('CLASSIFICATION_STATUS');
  if(typeof tags!=='boolean')return bad('CLASSIFICATION_ROW');
  for(const x of [inc,hq,form])if(x!==null&&typeof x!=='string')return bad('CLASSIFICATION_ROW');
  // Countries not collected: both country codes null (Codex #792 차단 2); reporting_form comes from the roster and stands alone.
  if(!tags&&(inc!==null||hq!==null))return bad('CLASSIFICATION_ROW');
  if(st==='assigned'){if(!secName.has(sec)||!ind.has(sub)||ind.get(sub).parent!==sec)return bad('CLASSIFICATION_IDS');}
  else if(st==='sector_only'){if(!secName.has(sec)||sub!==null)return bad('CLASSIFICATION_IDS');}
  else if(sec!==null||sub!==null)return bad('CLASSIFICATION_IDS');
  byId.set(id,{sec,sub,st:st===null?'unclassified':st,inc,hq,form,tags});
 }
 if(byId.size!==data.rows.length||data.rows.some(r=>!byId.has(r[ci])))return bad('CLASSIFICATION_POPULATION_MISMATCH');
 const [si,ii,cs,ti,ic,hc,fc,rm,rs,ri]=['sector_id','industry_id','classification_status','country_tags_available','incorporation_code','headquarters_code','reporting_form','rank_market','rank_sector','rank_industry'].map(col);
 const rows=data.rows.map(r=>{const c=r.slice(),x=byId.get(r[ci]);c[si]=x.sec;c[ii]=x.sub;c[cs]=x.st;c[ti]=x.tags;c[ic]=x.inc;c[hc]=x.hq;c[fc]=x.form;c[rs]=null;c[ri]=null;return c;});
 // In-scope ranks: the official market order inside each sector (assigned + sector_only) and each sub-industry (assigned).
 const ranked=rows.filter(r=>Number.isInteger(r[rm])).sort((a,b)=>a[rm]-b[rm]),ns=new Map(),ni=new Map();
 for(const r of ranked){
  if(r[si]!==null){ns.set(r[si],(ns.get(r[si])||0)+1);r[rs]=ns.get(r[si]);}
  if(r[cs]==='assigned'){ni.set(r[ii],(ni.get(r[ii])||0)+1);r[ri]=ni.get(r[ii]);}
 }
 const usedS=new Set(rows.map(r=>r[si]).filter(Boolean)),usedI=new Set(rows.filter(r=>r[cs]==='assigned').map(r=>r[ii]));
 const sectors=names.sectors.filter(x=>usedS.has(x.id)).map(x=>({id:x.id,name:x.name,industries:names.industries.filter(y=>y.parent===x.id&&usedI.has(y.id)).map(y=>({id:y.id,name:y.name}))}));
 return{ok:true,data:{...data,rows,sectors,population:{...data.population,classification_version:typeof doc.classification_version==='string'?doc.classification_version:null}}};
}
return Object.freeze({FACTORS,COLUMNS,CONNECTED,UNPUBLISHED,decimal,fromOfficial,joinClassification,CLASS_SCHEMA,CLASS_COUNTRY_VERSION,sameOrigin,load,loadNews,newsKey,loadMacro,loadLights,loadDetail,loadOperating});
});
