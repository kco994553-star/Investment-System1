/* 비공개 판독기 (P2 screen reader, D-1216-6): the IS2Scope.live the private-only screen (#799) runs on. It keeps every name of
   the public reader (scope-public-live.js) and replaces or adds four:
   - signal(): the sign-in session number of the owner client (kis-private.js session()), or null when nobody is signed in.
     It changes on every sign-in, sign-out, server 403 and token expiry; the screen drops everything it read when it changes.
   - load(g): before a sign-in {ok:false, reason:'AUTH_REQUIRED'} with no request. Signed in: the private official QGV edition
     (/private/qgv) and the classification (/private/classification), each read once per session, joined into the model
     shape of the public reader (fromOfficial, then joinClassification). The classification is optional: when it cannot be
     read or does not join, the edition still loads and data.source.classification_reason says why.
   - loadCompany(kind, key, g): kind charts | relations | disclosures, key the company KEY (/kis/stock symbol syntax).
     {ok:true, doc} | {ok:false, reason}. One company's failure is that company's only.
   - loadMacro(g): the evidence lines of /private/macro, checked by the site's own MacroEvidence.validate.
   Rules (all reads): never throws; nothing before a sign-in; one request per (session, kind, key) at a time and an answer kept
   for the session (a failure is not kept, so a press asks again); an answer that arrives after the session changed is
   CANCELED; every document is that route's schema with a real edition_day, a per-company one carries the KEY asked; all
   documents of one session must be of one edition (one assembly root), otherwise PRIVATE_EDITION_CHANGED (a new edition was
   published while the page was open: the screen says 읽지 못함 and a reload reads the new one whole).
   Route names and private schema names stay in kis-private.js (the one file the Pages guard lets name them); this part names
   none. Values stay in memory. Pure parts are node-requirable: IS2ScopeParts.privateLive. In a page it installs itself over
   IS2Scope.live only when the owner client can be made (app-config.js signs the site in to the private Worker). */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{const P=root.IS2ScopeParts=root.IS2ScopeParts||{};P.privateLive=api;api.install(root);}})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const COMPANY_KINDS=Object.freeze(['charts','relations','disclosures']);
const KEY=/^[A-Z][A-Z0-9-]{0,9}$/;
const CODE=/^[A-Z][A-Z0-9_]{1,63}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
// The price source of the edition's V (D-1216-6-5): the verified KIS regular-session close, or the 11/11 baseline before the
// first KIS edition. The screen's band reads price_source, edition_day and price_source_since from data.source.
const PRICE_SOURCES=Object.freeze(['KIS_CLOSE','BASELINE_20261111']);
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
 // The session's reads: one entry per (kind, key); edition = the edition_day of the first document of the session.
 let S={session:null,reads:new Map(),edition:null};
 const here=()=>{const s=signal();if(S.session!==s)S={session:s,reads:new Map(),edition:null};return S;};
 // One read of one route in the current session, shared by every caller while it runs and kept once it succeeds.
 function read(kind,key){
  const mine=here(),id=kind+'|'+(key===null?'':key);
  if(mine.session===null)return Promise.resolve({ok:false,reason:'AUTH_REQUIRED'});
  if(mine.reads.has(id))return mine.reads.get(id);
  let p;
  try{p=Promise.resolve(client.privateGet(kind,key));}catch(e){p=Promise.reject(e);}
  const out=p.then(doc=>{
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   if(mine.edition===null)mine.edition=doc.edition_day;
   else if(doc.edition_day!==mine.edition)return{ok:false,reason:'PRIVATE_EDITION_CHANGED'};
   return{ok:true,doc:deepFreeze(doc)};
  },e=>({ok:false,reason:reasonOf(e)})).then(r=>{if(!r.ok&&mine.reads.get(id)===out)mine.reads.delete(id);return r;});
  mine.reads.set(id,out);
  return out;
 }
 // A document that passed the route's envelope check but failed a later check (publication, classification, evidence) is
 // dropped from the session, so the next ask reads it again (Codex #806): only validated successes stay kept. With nothing
 // kept, the session's edition is free again.
 function forget(kind,key){
  const mine=here();if(mine.session===null)return;
  mine.reads.delete(kind+'|'+(key===null?'':key));
  if(mine.reads.size===0)mine.edition=null;
 }
 async function loadCompany(kind,key){
  try{
   if(!COMPANY_KINDS.includes(kind))return{ok:false,reason:'REQUEST_INVALID'};
   if(typeof key!=='string'||!KEY.test(key))return{ok:false,reason:'REQUEST_INVALID'};
   return await read(kind,key);
  }catch(e){return{ok:false,reason:reasonOf(e)};}
 }
 /* The private-qgv/1 document (reader side; the producer is the private assembly's qgv route, not built yet):
    {schema, edition_day, price_source, price_source_since, publication}.
    - BASELINE_20261111: publication is the kept central publication (IEX provenance, the 11/11 baseline), checked by the
      site's own QgvOfficial.validate, which requires that IEX source.
    - KIS_CLOSE: publication must name its KIS source itself (publication.price_source.provider === 'KIS') and is checked by
      a KIS-aware validator, QgvOfficial.validateKis. The IEX validator is never used for it and no IEX source is borrowed
      (Codex #806). That validator does not exist yet (it comes with the KIS edition's producer contract), so a KIS_CLOSE
      edition fails closed with PRIVATE_VALIDATOR_MISSING until then. Its price basis day must be the edition day. */
 async function edition(g,doc){
  const O=g&&g.QgvOfficial;
  if(!O||typeof O.validate!=='function')return{ok:false,reason:'LIVE_READER_MISSING'};
  if(!PRICE_SOURCES.includes(doc.price_source)||!own(doc,'price_source_since')||doc.price_source_since!==null&&!isDay(doc.price_source_since))return{ok:false,reason:'PRIVATE_DOC_INVALID'};
  if(!isObj(doc.publication))return{ok:false,reason:'PRIVATE_DOC_INVALID'};
  const provider=isObj(doc.publication.price_source)?doc.publication.price_source.provider:null;
  const kis=doc.price_source==='KIS_CLOSE';
  if(kis?provider!=='KIS':provider==='KIS')return{ok:false,reason:'PRIVATE_PRICE_SOURCE_MISMATCH'};
  const check=kis?O.validateKis:O.validate;
  if(typeof check!=='function')return{ok:false,reason:'PRIVATE_VALIDATOR_MISSING'};
  let pub;try{pub=await check.call(O,doc.publication);}catch(e){return{ok:false,reason:typeof O.reasonOf==='function'?O.reasonOf(e):'OFFICIAL_INVALID'};}
  if(!isObj(pub)||!isObj(pub.times))return{ok:false,reason:'OFFICIAL_INVALID'};
  if(kis&&pub.times.price_basis_date!==doc.edition_day)return{ok:false,reason:'PRIVATE_DOC_INVALID'};
  return{ok:true,publication:pub};
 }
 async function load(g){
  try{
   const mine=here();
   if(mine.session===null)return{ok:false,reason:'AUTH_REQUIRED'};
   const [q,c]=await Promise.all([read('qgv',null),read('classification',null)]);
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   if(!q.ok){forget('classification',null);return{ok:false,reason:q.reason};}
   const e=await edition(g,q.doc);
   // The classification read beside it was never checked: neither stays kept.
   if(!e.ok){forget('qgv',null);forget('classification',null);return e;}
   const O=g.QgvOfficial,E=g&&g.EntitySearch,get=typeof g.fetch==='function'?base.sameOrigin(g.fetch):null;
   let names=null;
   if(get&&E&&typeof E.loadNames==='function'){try{names=await E.loadNames({fetch:get});}catch(_){names=null;}}
   let sessions=null;
   try{const today=typeof O.nyToday==='function'?O.nyToday():null;sessions=typeof O.sessionsAfter==='function'?O.sessionsAfter(e.publication.times.price_basis_date,today):null;}catch(_){sessions=null;}
   let data;
   try{data=base.fromOfficial(e.publication,{names,companyTitle:E&&typeof E.companyTitle==='function'?E.companyTitle:null,sessions,freshSessions:O.FRESH_SESSIONS??null});}
   catch(x){return{ok:false,reason:x&&/^LIVE_[A-Z_]+$/.test(x.message)?x.message:'LIVE_PAYLOAD_INVALID'};}
   data.source={...data.source,kind:'PRIVATE_EDITION',edition_day:q.doc.edition_day,price_source:q.doc.price_source,price_source_since:q.doc.price_source_since,classification_reason:null};
   // The classification joins on the same publication or not at all (joinClassification checks publication, day, population).
   // The screen passes {QgvOfficial, EntitySearch, fetch}; the names dictionary is the bundle's own (IS2Scope.classificationNames).
   const classNames=g&&g.ClassificationNames?g.ClassificationNames:win&&win.IS2Scope&&win.IS2Scope.classificationNames?win.IS2Scope.classificationNames:null;
   if(!c.ok)data.source.classification_reason=c.reason;
   else if(!isObj(c.doc.classification)){forget('classification',null);data.source.classification_reason='PRIVATE_DOC_INVALID';}
   else{const j=base.joinClassification(data,c.doc.classification,classNames,{synthetic});if(j.ok)data={...j.data,source:data.source};else{forget('classification',null);data.source.classification_reason=j.reason;}}
   if(here()!==mine)return{ok:false,reason:'CANCELED'};
   return{ok:true,data};
  }catch(x){return{ok:false,reason:reasonOf(x)};}
 }
 async function loadMacro(g){
  try{
   const E=g&&g.MacroEvidence;
   if(!E||typeof E.validate!=='function')return{ok:false,reason:'MACRO_READER_MISSING'};
   const r=await read('macro',null);
   if(!r.ok)return{ok:false,reason:r.reason};
   let p=null;try{p=E.validate(r.doc.evidence);}catch(_){p=null;}
   if(!p){forget('macro',null);return{ok:false,reason:'MACRO_INVALID'};}
   return{ok:true,payload:p};
  }catch(x){return{ok:false,reason:reasonOf(x)};}
 }
 return Object.freeze({...base,signal,load,loadCompany,loadMacro});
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
