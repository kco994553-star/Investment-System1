/* 비공개 판독기 (P2 screen reader, D-1216-6): the IS2Scope.live the private-only screen (#799) runs on. It keeps every name of
   the public reader (scope-public-live.js) and replaces or adds four:
   - signal(): the sign-in session number of the owner client (kis-private.js session()), or null when nobody is signed in.
     It changes on every sign-in, sign-out, server 403 and token expiry; the screen drops everything it read when it changes.
   - load(g): before a sign-in {ok:false, reason:'AUTH_REQUIRED'} with no request. Signed in: the private official QGV edition
     (the qgv route) and the classification (the classification route), each read once per session, joined into the model
     shape of the public reader (fromOfficial, then joinClassification). The classification is optional: when it cannot be
     read or does not join, the edition still loads and data.source.classification_reason says why.
   - loadCompany(kind, key, g): kind charts | relations | disclosures, key the company KEY (the Worker stock symbol syntax).
     {ok:true, doc} | {ok:false, reason}. One company's failure is that company's only.
   - loadMacro(g): the evidence lines of the macro route, checked by the site's own MacroEvidence.validate.
   Rules (all reads): never throws; nothing before a sign-in; one request per (session, kind, key) at a time and an answer kept
   for the session only once it passed every check (a failure is not kept, so a press asks again, at most 3 failures per
   read and session); an answer that arrives after the session changed is
   CANCELED; every document is that route's schema with a real edition_day, a per-company one carries the KEY asked; all
   documents of one session must be of one edition (one assembly root), otherwise PRIVATE_EDITION_CHANGED (a new edition was
   published while the page was open: the screen says 읽지 못함 and a reload reads the new one whole).
   Route names and private schema names stay in kis-private.js (the one file the Pages guard lets name them); this part names
   none. Values stay in memory. Pure parts are node-requirable. In a page it is published as scope-part-private-live.js and only
   defines IS2ScopeParts.privateLive; the page calls IS2ScopeParts.privateLive.install(window) once, after the public reader
   (IS2Scope.live, in app-scope.js) is set and before the screen starts. install replaces IS2Scope.live only when the owner
   client can be made (app-config.js signs the site in to the private Worker); otherwise nothing changes. loadDetail
   is replaced too: the QGV detail reads the session's private publication. The other inherited reads (loadNews, loadLights,
   loadOperating) still read the site's public files. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{const P=root.IS2ScopeParts=root.IS2ScopeParts||{};P.privateLive=api;}})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const COMPANY_KINDS=Object.freeze(['charts','relations','disclosures']);
const KEY=/^[A-Z][A-Z0-9-]{0,9}$/;
const CODE=/^[A-Z][A-Z0-9_]{1,63}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
// The price source of the edition's V (D-1216-6-5): the verified KIS regular-session close, or the 11/11 baseline before the
// first KIS edition. The screen's band reads price_source, edition_day and price_source_since from data.source.
const PRICE_SOURCES=Object.freeze(['KIS_CLOSE','BASELINE_20261111']),BASELINE_DAY='2026-11-11';
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const isDay=v=>typeof v==='string'&&DAY.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const reasonOf=e=>{const m=e&&typeof e.message==='string'?e.message:'';return CODE.test(m)?m:'PRIVATE_READ_FAILED';};
function deepFreeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);for(const x of Object.values(v))deepFreeze(x);}return v;}

/* createPrivateLive({base, client, win, synthetic}) -> the reader (synthetic: tests only, lets a SYNTHETIC classification join). base = the public reader (fromOfficial, joinClassification, sameOrigin and
   the rest, kept as they are); client = the owner client (kis-private.js createClient, as private-hookup.js ownerClient makes
   it): state(), session(), privateGet(kind, key, signal). */
function createPrivateLive({base,client,win=null,synthetic=false}={}){
 if(!base||typeof base.fromOfficial!=='function'||typeof base.joinClassification!=='function')throw Error('BASE_READER_MISSING');
 const usable=()=>!!client&&typeof client.state==='function'&&typeof client.session==='function'&&typeof client.privateGet==='function';
 const signedIn=()=>{if(!usable())return false;try{const s=client.state();return!!(s&&s.connected);}catch(_){return false;}};
 const signal=()=>{if(!signedIn())return null;try{return client.session();}catch(_){return null;}};
 /* The session's reads: one entry per (kind, key), holding the shared promise of that read. A read is
    fetch -> envelope (kis-private.js privateGet) -> the route's own check (accept, below) -> the session's one edition, and
    only an answer that passed all of it stays kept (Codex #806 r4991164815): a failure deletes its own entry, so a good entry is
    never replaced (a kept success is never read again in the session) and the next ask reads again. fails counts failures per
    (kind, key): after MAX_FAILS in one session the reader answers PRIVATE_RETRY_LIMIT with no request (a reload or a new
    sign-in starts over), so a screen that asks again cannot loop on the Worker. A sign-out, a 403 or an expiry changes the
    signal: the whole session state (answers, failures, edition) is dropped and late answers of the old session are CANCELED,
    never kept in the new one. edition = the edition_day of the official edition (the qgv route) once accepted; one session
    reads one edition. Before it, an optional document is kept under its own edition_day and dropped when the official
    edition fixes another one; after it, a document of another edition is PRIVATE_EDITION_CHANGED. */
 const MAX_FAILS=3;
 let S={session:null,reads:new Map(),fails:new Map(),days:new Map(),edition:null};
 const here=()=>{const s=signal();if(S.session!==s)S={session:s,reads:new Map(),fails:new Map(),days:new Map(),edition:null};return S;};
 const idOf=(kind,key)=>kind+'|'+(key===null?'':key);
 function read(kind,key,accept=doc=>({ok:true,doc})){
  const mine=here(),id=idOf(kind,key);
  if(mine.session===null)return Promise.resolve({ok:false,reason:'AUTH_REQUIRED'});
  if(mine.reads.has(id))return mine.reads.get(id);
  if((mine.fails.get(id)||0)>=MAX_FAILS)return Promise.resolve({ok:false,reason:'PRIVATE_RETRY_LIMIT'});
  let p;
  try{p=Promise.resolve(client.privateGet(kind,key));}catch(e){p=Promise.reject(e);}
  const out=p.then(async doc=>{
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   if(mine.edition!==null&&doc.edition_day!==mine.edition)return{ok:false,reason:'PRIVATE_EDITION_CHANGED'};
   let r;try{r=await accept(doc);}catch(e){r={ok:false,reason:reasonOf(e)};}
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   if(!r||r.ok!==true)return{ok:false,reason:r&&typeof r.reason==='string'&&CODE.test(r.reason)?r.reason:'PRIVATE_DOC_INVALID'};
   if(mine.edition!==null&&doc.edition_day!==mine.edition)return{ok:false,reason:'PRIVATE_EDITION_CHANGED'};
   if(kind==='qgv'&&mine.edition===null){
    // The official edition fixes the session's edition (Codex #806 review 7882205337): an optional document kept before it
    // under another edition is dropped (not counted as a failure), so the next ask reads that route again.
    mine.edition=doc.edition_day;
    for(const [k,e] of mine.days)if(e!==mine.edition&&k!==id){mine.reads.delete(k);mine.days.delete(k);}
   }
   mine.days.set(id,doc.edition_day);
   return{...r,ok:true,doc:deepFreeze(doc)};
  },e=>({ok:false,reason:reasonOf(e)})).then(r=>{
   if(!r.ok&&mine.reads.get(id)===out){mine.reads.delete(id);mine.days.delete(id);if(r.reason!=='CANCELED')mine.fails.set(id,(mine.fails.get(id)||0)+1);}
   return r;});
  mine.reads.set(id,out);
  return out;
 }
 // A kept answer dropped by a later check across two documents (the classification that does not join this edition).
 function forget(kind,key){
  const mine=here();if(mine.session===null)return;
  const id=idOf(kind,key);mine.days.delete(id);if(mine.reads.delete(id))mine.fails.set(id,(mine.fails.get(id)||0)+1);
  if(mine.reads.size===0)mine.edition=null;
 }
 /* invalidate(kind, key) -> {ok:true} | {ok:false, reason}: the screen found a kept answer unusable (its own part refused the
    body, e.g. charts: null -> PRIVATE_DOC_INVALID; #807): the answer is dropped so the next loadCompany / loadMacro / load of
    that (kind, key) asks the server again. It counts as one failure of that read (the same at most 3 per read and session,
    then PRIVATE_RETRY_LIMIT with no request). kind charts | relations | disclosures (key = the company KEY), or macro |
    classification (key null). The official edition (qgv) cannot be invalidated: a new edition is a reload. Only a kept
    success is dropped: a read still running, or nothing kept, is {ok:false, reason:'NOT_KEPT'}. Never requests anything. */
 function invalidate(kind,key=null){
  try{
   const company=COMPANY_KINDS.includes(kind);
   if(!(company||kind==='macro'||kind==='classification'))return{ok:false,reason:'REQUEST_INVALID'};
   if(company?typeof key!=='string'||!KEY.test(key):key!==null)return{ok:false,reason:'REQUEST_INVALID'};
   const mine=here();
   if(mine.session===null)return{ok:false,reason:'AUTH_REQUIRED'};
   if(!mine.days.has(idOf(kind,key)))return{ok:false,reason:'NOT_KEPT'};
   forget(kind,key);
   return{ok:true};
  }catch(e){return{ok:false,reason:reasonOf(e)};}
 }
 async function loadCompany(kind,key){
  try{
   if(!COMPANY_KINDS.includes(kind))return{ok:false,reason:'REQUEST_INVALID'};
   if(typeof key!=='string'||!KEY.test(key))return{ok:false,reason:'REQUEST_INVALID'};
   const r=await read(kind,key);
   return r.ok?{ok:true,doc:r.doc}:{ok:false,reason:r.reason};
  }catch(e){return{ok:false,reason:reasonOf(e)};}
 }
 /* The qgv route document (reader side; the producer is the private assembly's qgv route, not built yet):
    {schema, edition_day, price_source, price_source_since, publication}. One contract per price source (Codex #806
    r4991164814), each through the site's real validator, never a borrowed source:
    - BASELINE_20261111: publication is the kept central publication (IEX provenance), checked by QgvOfficial.validate, which
      requires that IEX source; price_source_since null (no switch yet); its price basis day is at most 2026-11-11 and at most
      the edition day.
    - KIS_CLOSE: publication names the KIS source itself and is checked by QgvOfficial.validateKis (the same rules with the KIS
      price source block); price basis day = edition day; price_source_since = the switch day, at most the edition day.
    Both: QgvOfficial.provider(publication) must be the expected one (IEX / KIS), so neither validator's acceptance is taken
    for the other's. Any other price source, or a publication naming the other provider, is PRIVATE_PRICE_SOURCE_MISMATCH. */
 async function edition(g,doc){
  const O=g&&g.QgvOfficial;
  if(!O||typeof O.validate!=='function'||typeof O.provider!=='function')return{ok:false,reason:'LIVE_READER_MISSING'};
  if(!PRICE_SOURCES.includes(doc.price_source)||!own(doc,'price_source_since')||doc.price_source_since!==null&&!isDay(doc.price_source_since))return{ok:false,reason:'PRIVATE_DOC_INVALID'};
  if(!isObj(doc.publication))return{ok:false,reason:'PRIVATE_DOC_INVALID'};
  const named=isObj(doc.publication.price_source)?doc.publication.price_source.provider:null;
  const kis=doc.price_source==='KIS_CLOSE';
  if(kis?named!=='KIS':named==='KIS')return{ok:false,reason:'PRIVATE_PRICE_SOURCE_MISMATCH'};
  const check=kis?O.validateKis:O.validate;
  if(typeof check!=='function')return{ok:false,reason:'PRIVATE_VALIDATOR_MISSING'};
  let pub;try{pub=await check.call(O,doc.publication);}catch(e){return{ok:false,reason:typeof O.reasonOf==='function'?O.reasonOf(e):'OFFICIAL_INVALID'};}
  if(!isObj(pub)||!isObj(pub.times)||O.provider(pub)!==(kis?'KIS':'IEX'))return{ok:false,reason:'PRIVATE_PRICE_SOURCE_MISMATCH'};
  const basis=pub.times.price_basis_date;
  if(kis){if(basis!==doc.edition_day||doc.price_source_since===null||doc.price_source_since>doc.edition_day)return{ok:false,reason:'PRIVATE_DOC_INVALID'};}
  else if(doc.price_source_since!==null||basis>BASELINE_DAY||basis>doc.edition_day)return{ok:false,reason:'PRIVATE_DOC_INVALID'};
  return{ok:true,publication:pub};
 }
 const readQgv=g=>read('qgv',null,doc=>edition(g,doc));
 const readClassification=()=>read('classification',null,doc=>isObj(doc.classification)?{ok:true}:{ok:false,reason:'PRIVATE_DOC_INVALID'});
 async function load(g){
  try{
   const mine=here();
   if(mine.session===null)return{ok:false,reason:'AUTH_REQUIRED'};
   const [q,c]=await Promise.all([readQgv(g),readClassification()]);
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   if(!q.ok)return{ok:false,reason:q.reason};
   const O=g.QgvOfficial,E=g&&g.EntitySearch,get=typeof g.fetch==='function'?base.sameOrigin(g.fetch):null;
   let names=null;
   if(get&&E&&typeof E.loadNames==='function'){try{names=await E.loadNames({fetch:get});}catch(_){names=null;}}
   let sessions=null;
   try{const today=typeof O.nyToday==='function'?O.nyToday():null;sessions=typeof O.sessionsAfter==='function'?O.sessionsAfter(q.publication.times.price_basis_date,today):null;}catch(_){sessions=null;}
   let data;
   try{data=base.fromOfficial(q.publication,{names,companyTitle:E&&typeof E.companyTitle==='function'?E.companyTitle:null,sessions,freshSessions:O.FRESH_SESSIONS??null});}
   catch(x){return{ok:false,reason:x&&/^LIVE_[A-Z_]+$/.test(x.message)?x.message:'LIVE_PAYLOAD_INVALID'};}
   data.source={...data.source,kind:'PRIVATE_EDITION',edition_day:q.doc.edition_day,price_source:q.doc.price_source,price_source_since:q.doc.price_source_since,classification_reason:null};
   // The classification joins on the same publication or not at all (joinClassification checks publication, day, population).
   // The screen passes {QgvOfficial, EntitySearch, fetch}; the names dictionary is the bundle's own (IS2Scope.classificationNames).
   const classNames=g&&g.ClassificationNames?g.ClassificationNames:win&&win.IS2Scope&&win.IS2Scope.classificationNames?win.IS2Scope.classificationNames:null;
   // Optional: a classification of another edition (it arrived before the official edition fixed the session's) is not
   // joined; its entry was dropped when the edition was fixed, so the next load reads it again. The edition still loads.
   if(!c.ok)data.source.classification_reason=c.reason;
   else if(c.doc.edition_day!==q.doc.edition_day){if(mine.reads.get(idOf('classification',null))&&mine.days.get(idOf('classification',null))!==q.doc.edition_day)forget('classification',null);data.source.classification_reason='PRIVATE_EDITION_CHANGED';}
   else{const j=base.joinClassification(data,c.doc.classification,classNames,{synthetic});if(j.ok)data={...j.data,source:data.source};else{forget('classification',null);data.source.classification_reason=j.reason;}}
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   return{ok:true,data};
  }catch(x){return{ok:false,reason:reasonOf(x)};}
 }
 async function loadMacro(g){
  try{
   const E=g&&g.MacroEvidence;
   if(!E||typeof E.validate!=='function')return{ok:false,reason:'MACRO_READER_MISSING'};
   const r=await read('macro',null,doc=>{let p=null;try{p=E.validate(doc.evidence);}catch(_){p=null;}return p?{ok:true,payload:p}:{ok:false,reason:'MACRO_INVALID'};});
   return r.ok?{ok:true,payload:r.payload}:{ok:false,reason:r.reason};
  }catch(x){return{ok:false,reason:reasonOf(x)};}
 }
 /* loadDetail(globals): the public reader's 기업 QGV 상세 (scope-screens.js, globals {Part, QgvOfficial, SecQgv2, fetch}) on the
    session's validated private publication (Codex #806 r4991511276): the inherited one keeps the public reader's own closure
    publication, which a private load never sets. The publication is the kept qgv route answer of this session (no second
    request); none -> DETAIL_NO_PUBLICATION, signed out -> AUTH_REQUIRED, a session change meanwhile -> CANCELED. */
 async function loadDetail(g){
  try{
   const P=g&&g.Part,O=g&&g.QgvOfficial,Q=g&&g.SecQgv2;
   if(!P||typeof P.load!=='function'||!O||typeof O.state!=='function'||!Q||typeof g.fetch!=='function')return{ok:false,reason:'DETAIL_READER_MISSING'};
   const mine=here();
   if(mine.session===null)return{ok:false,reason:'AUTH_REQUIRED'};
   const kept=mine.reads.get(idOf('qgv',null));
   const q=kept?await kept:null;
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   if(!q||!q.ok)return{ok:false,reason:'DETAIL_NO_PUBLICATION'};
   let r;try{r=await P.load({QgvOfficial:O,SecQgv2:Q,fetch:base.sameOrigin(g.fetch)},{publication:q.publication});}catch(_){return{ok:false,reason:'DETAIL_UNAVAILABLE'};}
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   return r&&r.state==='AVAILABLE'&&typeof r.inventory==='function'&&typeof r.detail==='function'?{ok:true,api:r}:{ok:false,reason:'DETAIL_'+(r&&typeof r.state==='string'&&/^[A-Z_]+$/.test(r.state)?r.state:'UNAVAILABLE')};
  }catch(_){return{ok:false,reason:'DETAIL_UNAVAILABLE'};}
 }
 return Object.freeze({...base,signal,load,loadCompany,loadMacro,loadDetail,invalidate});
}

/* install(window): in a page, over the public reader, when the owner client can be made; otherwise nothing changes (the
   screen then stays the two-zone screen). Returns the installed reader or null. */
function install(win){
 try{
  const S=win&&win.IS2Scope,HK=win&&win.IS2ScopeParts&&win.IS2ScopeParts.privateHookup,K=win&&win.IS2&&win.IS2.kisPrivate;
  if(!S||!S.live||!HK||typeof HK.ownerClient!=='function'||!K)return null;
  const client=HK.ownerClient({win,kisPrivate:K,config:win.InvestmentAppConfig});
  if(!client||typeof client.privateGet!=='function')return null;
  S.live=createPrivateLive({base:S.live,client,win});
  return S.live;
 }catch(_){return null;}
}
return Object.freeze({COMPANY_KINDS,PRICE_SOURCES,createPrivateLive,install});
});
