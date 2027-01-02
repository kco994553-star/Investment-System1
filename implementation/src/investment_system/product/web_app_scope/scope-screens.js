/* Scope screen (SCREEN_SPEC_20261129.md §1-§8, §10, §11 public-zone walkthrough). Public zone since the owner's 12/4
   connection: 리더보드 and QGV 설정 draw the real data of IS2Scope.live (the central publication, 전체 시장 only until the public
   classification file); the other tabs, and the whole screen when the publication cannot be read, keep the bundled 예시 자료. One screen = the big card of the current scope + small cards of the scope below + the company table (§3.1).
   Phone: zone switch and tab strip on top, small cards two per row that open in place, a floating 필터 button with a bottom
   sheet (§3.2). PC (1024 px and wider): three columns, cards on the left, big card and table in the middle, filter and the
   company preview on the right; a row's first click previews, the second opens the company (§3.3).
   Boundaries (owner 11/30): the public zone only; 비공개 shows 「로그인 필요」 and nothing else (no example KIS value, price or
   group index exists in the bundle). No request of any kind (the page CSP has connect-src 'none'), no device storage: every
   choice, the filter and 내 설정 live in this visit's memory. NA is grey 「NA」, never 0. Yellow marks the current tab only.
   Reuses the current site's core.js (IS2.h), parts.js (IS2.parts.mascot) and qgv-v2.js (QgvV2.PRESETS) by name. */
(function(){
'use strict';
const W=window,{h}=W.IS2,P=W.IS2.parts,S=W.IS2Scope,A=S.aggregate,ST=S.state,QV=W.QgvV2;
const root=document.getElementById('scope-app');
if(!root)return;
if(!S.exampleData||S.exampleData.example!==true||!QV||!QV.PRESETS){root.replaceChildren(h('p',{class:'pending',role:'alert'},'예시 자료 화면을 그릴 수 없습니다'));return;}
// Public zone data (owner 12/4): the real data of IS2Scope.live (리더보드 and QGV 설정 at 전체 시장) once it has loaded; the
// bundled example data only when the central publication cannot be read (the band says why). Never both in one screen.
const EXAMPLE=ST.model(S.exampleData),PC=W.matchMedia('(min-width: 1024px)'),PAGE=20,TOP=5;
let M=null,LOAD={state:'loading',reason:null};
// 뉴스·공시 (public zone, real data only): read once, when the tab is first opened on the real data.
let NEWS={state:'idle',reason:null,sec:null,news:null};
// 운영 기업 공시 목록 (screen part B): one read per visit, shared by the company home's events and the 뉴스·공시 tab.
let OP={state:'idle',reason:null,data:null,api:null};
let AX={state:'idle',api:null};
let FIN={state:'idle',doc:null};
// 매크로 근거선 (public zone, real data only): read once, when the tab is first opened on the real data.
let MACRO={state:'idle',reason:null,payload:null};
let LIGHTS={state:'idle',reason:null,value:null};
let DETAIL={state:'idle',reason:null,api:null};
/* 비공개 전용 (P2, D-1216-6; #437 7772041553, the reader's interface as Main fixed it): the screen runs private-only when the
   site's reader says so (IS2Scope.live has signal() and loadCompany()). Before a sign-in nothing is read (load answers
   AUTH_REQUIRED without a request) and the first screen is the sign-in card; the example data shows only after 「예시 화면
   보기」. Signed in, load reads the official edition and the classification once; the zone switch is gone (all data is
   private). When the session number changes (sign-out, expiry) the page empties itself and loads again, so nothing read
   under the old session stays in memory. Route names stay in the reader; this bundle names none. */
const privOnly=()=>!!(S.live&&typeof S.live.signal==='function'&&typeof S.live.loadCompany==='function');
const sigNow=()=>{try{const s=S.live.signal();return s===undefined?null:s;}catch(_){return null;}};
let AUTH={mode:'wait',sig:null,asked:undefined,busy:false,reason:null};
// One company's private files (charts · relations · disclosures), read when the company is opened, once per session.
let CO=Object.create(null);
const CO_KINDS=[['charts','재무 차트'],['relations','관계'],['disclosures','공시']];
// Words of the two-zone screen, said for the private-only one (there is no public zone to point at).
const pz=(zones,only)=>privOnly()?only:zones;
// Filter metrics: the four axis scores, then the 15 detail factors (calc 23.1 ids from the file; Korean names as the current
// company screen shows them, web_assets/company-screen.js V2_LABEL).
const FACTOR_KO={q_profitability:'수익성',q_moat_proxy:'해자 대리',q_earnings_quality:'이익의 질',q_financial_safety:'재무 안전',q_capital_allocation:'자본 배분(경영진 대리)',
 g_revenue_growth:'매출 성장',g_per_share_growth:'주당 이익·FCF 성장',g_growth_efficiency:'성장 효율',g_consistency:'성장 일관성',g_recent_acceleration:'최근 가속',
 v_earnings_yield:'이익 수익률',v_fcf_yield:'FCF 수익률',v_vs_industry:'업종 대비',v_vs_own_history:'자기 과거 대비',v_expectation_check:'기대 점검'};
const METRICS=Object.freeze([{id:'total',ko:'종합'},{id:'q',ko:'Q',ax:'q'},{id:'g',ko:'G',ax:'g'},{id:'v',ko:'V',ax:'v'},
 ...(S.exampleData.factors||[]).map(f=>({id:f,ko:f[0].toUpperCase()+' · '+(FACTOR_KO[f]||f),ax:f[0]}))]);
const METRIC=new Map(METRICS.map(x=>[x.id,x]));
const AXIS_KO={Q:'Q',G:'G',V:'V'};
const AXIS_NAME={Q:'Q 품질',G:'G 성장',V:'V 가치'};
const official=()=>({...QV.PRESETS[QV.DEFAULT_PRESET].weights});
// Role (inner) weights of 내 설정: the official calc 23.1 QgvV2.WEIGHTS to start with; 0 = the role is left out (PERSONAL_PREVIEW).
const officialInner=()=>Object.fromEntries(A.AXES.map(a=>[a,{...QV.WEIGHTS[a]}]));
const innerChanged=(inner)=>inner?A.AXES.filter(a=>Object.keys(QV.WEIGHTS[a]).some(f=>inner[a][f]!==QV.WEIGHTS[a][f])):[];
// The preview options for scope-aggregate: the official axis weights as the base (the row's published type adjustment is kept)
// and only the axes whose roles were changed, scored with the official qgv-v2 axisScore.
const previewOpt=(inner)=>{const ch=innerChanged(inner);return{base:official(),inner:ch.length?Object.fromEntries(ch.map(a=>[a,{...inner[a]}])):null,axisScore:QV.axisScore};};
const V={zone:'public',tab:'leaderboard',path:ST.EMPTY,conditions:[],
 draft:{metric:'total',mode:'median',side:'ge',deciles:[],min:'',max:'',group:null},basis:'headquarters',
 my:{source:'official',preset:QV.DEFAULT_PRESET,weights:official(),inner:officialInner(),locked:null,applied:null,appliedInner:null},
 myV:'earnings:per',
 techRange:'6m',techVolume:true,techClose:false,techLines:new Set(['SMA_20','SMA_60']),techMarks:new Set(['zone','box','dbl']),techSens:{zone:'standard',box:'standard',dbl:'standard'},patF:{kind:'BOX',dir:'ANY',st:'ANY',now:new Set()},
 sort:{key:'rank',dir:1},rolesOpen:{},more:PAGE,page:1,pageSig:null,pageSlots:3,evOpen:null,opMore:30,privBoard:false,newsKind:'all',newsMore:30,metricOpen:false,detailOpen:null,techSub:'ind',favs:new Set(),recent:[],deviceNote:null,macroCycle:'economy',macroMore:10,pr:{scope:null,domain:'',starter:false,bundle:'',more:12,open:null,vals:Object.create(null),checked:false,confirmed:null},q:'',preview:null,expanded:null,sheet:false,notice:null};

/* ---------- small parts ---------- */
// A connected tab on real data carries the real basis day; every other card keeps 「예시 자료」 (owner 12/4).
const connected=()=>!!(M&&M.live&&S.live&&S.live.CONNECTED.includes(V.tab));
const dayWord=()=>M&&M.live?' · 기준일 ':' · 예시 기준일 ';
const newsLive=()=>!!(M&&M.live&&V.tab==='news'&&S.live&&typeof S.live.loadNews==='function');
// 프롬프트 (owner 12/5, 7th tab): the frozen library of the site's own reader, the same in every data mode.
const promptLib=()=>{const P=W.IS2&&W.IS2.promptsLive;if(!P||typeof P.library!=='function'||typeof P.check!=='function')return null;try{const l=P.library();return l&&l.ok?l:null;}catch(_){return null;}};
const promptTab=()=>V.tab==='prompts';
const macroLive=()=>!!(M&&M.live&&V.tab==='macro'&&S.live&&typeof S.live.loadMacro==='function');
const ex=()=>promptTab()?h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',promptChip:''}},promptLib()?'고정본 '+promptLib().prompts.length+'개':'읽지 못함'):macroLive()?h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',macroChip:MACRO.state}},macroBasis()):newsLive()?h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',newsChip:NEWS.state}},newsBasis()):connected()?h('span',{class:'sc-ex sc-basis',dataset:{basisChip:''}},'기준일 '+M.population.evaluation_day):M&&M.live&&privOnly()?h('span',{class:'sc-ex sc-basis',dataset:{waitChip:''}},'연결 전'):h('span',{class:'sc-ex',dataset:{exampleChip:''}},'예시 자료');
// The row's own NA reason code from the publication (real data only); the example data has none.
const why=(r,k)=>r&&r['reason_'+k]?'사유 '+r['reason_'+k]:undefined;
/* NA (spec §7): grey 「NA」, never 0, and its reason readable by touch and keyboard, not only by a hover title. The button
   opens the reason next to it in place; it never triggers the row (#643 review 4). */
function na(why){
 const reason=why||'값 없음',text=h('span',{class:'sc-na-why',dataset:{naWhy:''},role:'note'},reason);
 const b=h('button',{type:'button',class:'na sc-na',dataset:{na:''},title:reason,'aria-expanded':'false','aria-label':'NA · 이유 보기',
  onclick:e=>{e.stopPropagation();const open=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(open));
   if(open)b.after(text);else text.remove();}},'NA');
 return h('span',{class:'sc-na-wrap'},b);
}
function num(s){if(s===null||s===undefined)return null;const n=Number(s);return Number.isInteger(n)?String(n):n.toFixed(1);}
const val=(s,why)=>s===null||s===undefined?na(why):num(s);
const mean=(x)=>x===null?na('산출 가능 0'):Number.isInteger(x)?String(x):x.toFixed(1);
function btn(k,label,onclick,attrs={}){return h('button',{type:'button',class:'btn sc-btn',dataset:{k},onclick,...attrs},label);}
function chip(k,label,on,onclick,attrs={}){return h('button',{type:'button',class:'chip sc-chip'+(on?' on':''),'aria-pressed':String(!!on),dataset:{k},onclick,...attrs},label);}
function off(k,label,why){return h('button',{type:'button',class:'chip sc-chip',disabled:true,dataset:{k,off:''},title:why},label);}
function card(kind,attrs,...kids){return h('section',{class:'sk sc-card'+(attrs&&attrs.cls?' '+attrs.cls:''),dataset:{card:kind},...(attrs&&attrs.label?{'aria-label':attrs.label}:{})},...kids);}
function head(title,...extra){return h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},title),...extra,ex());}
// A private card names its own source (a fixed word per card): the tab's chip would say 「예시 자료」 over real private values,
// or the public macro file's time over a private reading (2026-12-18 review). Its day stays in the card's [data-ram-price] text.
function privHead(title,source){return h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},title),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',privChip:''}},'비공개 · '+source));}
const reason=(t)=>h('p',{class:'reason'},t);
const rowsOf=(scope)=>A.members(M.rows,scope);
const scope=()=>ST.scopeOf(M,V.path);
const sameScope=(a,b)=>a.kind===b.kind&&(a.sector??null)===(b.sector??null)&&(a.industry??null)===(b.industry??null);
// Country tags (spec §2.5): 「자료 없음」 when not collected (country_tags_available false), 「미상」 when collected but empty.
const COUNTRY_KO={'':'미상','*':'자료 없음'};
const country=(r,basis)=>{const k=A.countryKey(r,basis);return k===''||k==='*'?h('span',{class:'na'},COUNTRY_KO[k]):M.countries.get(k)||k;};
const FORM_KO={domestic:'미국 국내 보고',foreign:'해외 발행사 보고',other:'그 밖','':'미상','*':'자료 없음'};
const STATUS_TAG={conflict:'분류 충돌',outside:'분류 대상 밖'};

/* ---------- navigation ---------- */
function setHash(){const want=ST.toHash(V.tab,V.path);if(location.hash!==want)location.hash=want;else render();}
function go(path){
 const before=scope();V.path=ST.normal(M,path);
 if(!sameScope(before,scope())){V.conditions=V.conditions.filter(c=>c.kind!=='sector'&&c.kind!=='industry');V.more=PAGE;V.opMore=30;}
 V.preview=null;V.expanded=null;V.sheet=false;setHash();
}
function tab(id){V.tab=id;V.preview=null;V.expanded=null;V.sheet=false;setHash();}
function zone(z){
 if(z===V.zone)return;
 V.zone=z;V.preview=null;V.sheet=false;
 // Back to public: private-only conditions (technical) are dropped and the user is told (spec §5.2). Stage 0 has none.
 V.notice=null;render();
}
function openCompany(id){go(ST.companyPath(M,M.byId.get(id)));}

/* ---------- top: band, zone, tabs, path ---------- */
// 가격 갱신 지연 (위임 판단 16): a KIS edition is late when more than two weekdays have gone by after its day (a holiday or a
// weekend alone never makes it late). Said beside the source; the edition itself is still the one shown, with its day.
function priceLate(day){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const t=Date.parse(day+'T00:00:00Z'),now=Date.now();if(!Number.isFinite(t))return false;
 // Count a UTC weekday as soon as its following midnight is reached, including that exact instant.
 let n=0;for(let d=t+864e5;d<=now-864e5;d+=864e5){const w=new Date(d).getUTCDay();if(w&&w<6)n++;}
 return n>2;
}
// V's price source (D-1216-6-5): the band and the company's V line say it; the switch day stays the same in later editions.
function vSource(){
 const s=M&&M.data&&M.data.source?M.data.source:{},since=s.price_source_since;
 if(s.price_source==='KIS_CLOSE')return typeof since==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(since)?'V 가격 KIS 정규장 종가 ('+since+'부터)'+(priceLate(s.edition_day)?' · 가격 갱신 지연 (기준일 '+s.edition_day+')':''):'V 가격 출처 정보 없음';
 return s.price_source==='BASELINE_20261111'?'2026-11-11 기준본 · KIS 공식 판 준비 중':'V 가격 출처 정보 없음';
}
// D-1220-4 (대표 승인 조건): while the 11/11 baseline is the official edition, the band, the company's V line and every place a
// newer KIS price shows say that the official scores are priced on the baseline day, not on the latest price. KIS editions: nothing.
const baseline=()=>!!(M&&M.live&&M.data&&M.data.source&&M.data.source.price_source==='BASELINE_20261111');
function baselineNote(){
 if(!baseline())return'';const ed=M.data.source.edition_day;
 return' · 공식 평가 가격 기준일 '+M.population.evaluation_day+' · 최신 가격 기준일과 다름'+(typeof ed==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(ed)?' · 판 작성일 '+ed:'');
}
const baselineBeside=()=>baseline()?' · 공식 평가는 '+M.population.evaluation_day+' 가격 기준':'';
const classified=()=>!!(M&&M.rows.some(r=>r.classification_status!=='unpublished'));
function band(){
 const p=M.population;
 if(M.live&&privOnly())return h('p',{class:'sc-band sc-band-live',role:'note',dataset:{band:'private'}},h('b',null,'비공개 공식 판'),' · ',p.name,baseline()?'':' · 기준일 '+p.evaluation_day,
  ' · ',h('span',{dataset:{bandSource:''}},vSource()+baselineNote()),
  connected()?(classified()?'':' · 섹터·하위 산업은 분류 게시 전'):newsLive()?' · 뉴스·공시는 수집 범위 기업만':macroLive()?(MW.state==='ready'?' · 매크로는 월말 경고등 '+MW.doc.indicators.length+'개('+MW.doc.as_of_month+')와 근거선':' · 매크로는 경고등 3개와 근거선'):promptTab()?' · 프롬프트는 고정본 (기업 자료와 무관)':V.tab==='technical'&&privSignedIn()?' · 기술적 분석은 비공개 가격':' · 이 탭은 아직 연결 전');
 if(M.live){
  const v=M.data.v_status;
  return h('p',{class:'sc-band sc-band-live',role:'note',dataset:{band:'live'}},h('b',null,'공식 게시본'),' · ',p.name,' · 기준일 ',p.evaluation_day,
   ' · 공개 V ',h('span',{dataset:{vStatus:v.stale?'stale':'fresh'}},v.label),
   connected()?(classified()?'':' · 섹터·하위 산업은 공개 분류 게시 전'):newsLive()?' · 뉴스·공시는 수집 범위 기업만':macroLive()?(MW.state==='ready'?' · 매크로는 월말 경고등 '+MW.doc.indicators.length+'개('+MW.doc.as_of_month+')와 근거선':' · 매크로는 공개 경고등 3개와 근거선'):promptTab()?' · 프롬프트는 고정본 (기업 자료와 무관)':V.tab==='technical'&&privSignedIn()?' · 기술적 분석은 로그인한 비공개 가격':' · 이 탭은 아직 연결 전 (예시 자료)');
 }
 return h('p',{class:'sc-band',role:'note',dataset:{band:'example'}},h('b',null,'예시 자료'),h('span',null,' · 실제 기업과 숫자가 아님 · ',p.name,' · 예시 기준일 ',p.evaluation_day),
  privOnly()?[btn('gate-back','로그인 화면으로',()=>{M=null;AUTH.mode='gate';V.preview=null;V.sheet=false;render();focusKey('gate-login');})]
   :LOAD.state==='failed'?h('span',{dataset:{liveFailed:LOAD.reason}},' · 공식 게시본을 읽지 못함 ('+LOAD.reason+')'):null);
}
function seg(label,cls,...buttons){return h('div',{class:'sc-seg'+(cls?' '+cls:''),role:'group','aria-label':label},...buttons);}
function segBtn(k,label,on,onclick,attrs={}){return h('button',{type:'button','aria-pressed':String(!!on),dataset:{k},onclick,...attrs},label);}
/* Company search (owner 12/5): the rows already on the screen (name or code), nothing is requested. Typing redraws the result
   list only, so the caret stays; a result opens the company in the public zone. */
const codeOf=(r)=>{const id=String(r.company_id),i=id.indexOf(':');return i<0?id:id.slice(i+1);};
/* This device's recent searches (6) and ★ favourites (8) through the current site's device store (IS2.store over the action gate:
   a write runs inside the trusted click that asked for it). Only COMPANY:<id> keys are stored, never a query, a score or a price.
   Without the store, or when a write is refused, the screen keeps the choice for this visit and says so. */
const FAV_MAX=8,RECENT_MAX=6,CKEY=/^COMPANY:[A-Za-z0-9_.:\-]{1,64}$/,ckey=id=>'COMPANY:'+id,cid=k=>k.slice(8);
// A chosen company closes the list: the box gives up the focus, so the redraw does not reopen it over the company card (☆).
function leaveSearch(){const at=document.activeElement;if(at&&at.dataset&&at.dataset.k==='search')at.blur();}
function deviceStore(){const I=globalThis.IS2,s=I&&I.store;return s&&typeof s.favorites==='function'&&typeof s.recent==='function'?s:null;}
function loadDevice(){
 const s=deviceStore();if(!s)return;
 try{V.favs=new Set(s.favorites().filter(k=>CKEY.test(k)).map(cid));V.recent=s.recent().filter(k=>CKEY.test(k)).map(cid);}catch(_){V.deviceNote='이 기기 저장소를 읽지 못했습니다';}
}
function deviceWrite(event,method,id,fallback){
 const s=deviceStore(),key=ckey(id);
 if(s&&CKEY.test(key)){try{s[method](event,key);V.deviceNote=null;loadDevice();return;}catch(_){}}
 fallback();V.deviceNote=s?'이 기기에 저장하지 못해 이번 방문에만 기억합니다':'이번 방문에만 기억합니다';
}
function remember(event,id){deviceWrite(event,'pushRecent',id,()=>{V.recent=[id,...V.recent.filter(x=>x!==id)].slice(0,RECENT_MAX);});}
function deviceList(){
 const known=ids=>ids.map(id=>M.byId.get(id)).filter(Boolean);
 const row=(r,k)=>h('button',{type:'button',dataset:{k,hit:r.company_id},onclick:e=>{remember(e,r.company_id);V.q='';leaveSearch();openCompany(r.company_id);}},h('b',null,r.display_name),h('small',null,codeOf(r)));
 const rec=known(V.recent).slice(0,RECENT_MAX),fav=known([...V.favs]).slice(0,FAV_MAX),out=[];
 if(rec.length)out.push(h('h5',{dataset:{recentHead:''}},'최근 검색'),...rec.map((r,i)=>row(r,'q-recent-'+i)));
 if(fav.length)out.push(h('h5',{dataset:{favHead:''}},'★ 즐겨찾기'),...fav.map((r,i)=>row(r,'q-fav-'+i)));
 if(!out.length)out.push(h('p',{dataset:{deviceEmpty:''}},'검색해서 연 기업과 ★ 즐겨찾기가 여기에 나옵니다'));
 out.push(h('p',{class:'sc-qnote',dataset:{deviceNote:''}},V.deviceNote||(deviceStore()?'이 기기에만 남습니다 · 기업 이름표만 저장':'이번 방문에만 기억합니다')));
 return out;
}
// V70 keeps the edition order within a match tier. Ticker and name use the same tier.
function searchHits(q){
 const t=q.trim().toLowerCase();if(!t)return null;
 const tiers=[[],[],[]];
 for(const r of M.rows){
  const name=String(r.display_name).toLowerCase(),code=codeOf(r).toLowerCase();
  if(code===t||name===t)tiers[0].push(r);
  else if(code.startsWith(t)||name.startsWith(t))tiers[1].push(r);
  else if(code.includes(t)||name.includes(t))tiers[2].push(r);
 }
 return tiers.flat();
}
function searchList(q,limit,more,close){
 if(V.zone!=='public'&&!privSignedIn())return[h('p',{dataset:{searchNone:''}},'비공개 구역은 로그인 필요')];
 const hits=searchHits(q);if(hits===null)return deviceList();
 const list=hits.slice(0,limit).map((r,i)=>{
  const sector=M.sectors.get(r.sector_id)?.name,industry=M.industries.get(r.industry_id)?.name;
  const group=sector?sector+' › '+(industry||'산업 미분류'):ST.OTHER_NAME;
  return h('button',{type:'button',dataset:{k:'q-hit-'+i,hit:r.company_id},onclick:e=>{remember(e,r.company_id);V.q='';leaveSearch();openCompany(r.company_id);}},
   h('span',{class:'sc-hit-label'},h('span',null,h('b',null,r.display_name),' ',h('small',{class:'sc-hit-code'},codeOf(r))),h('small',null,group)),
   h('span',null,V.favs.has(r.company_id)?h('span',{'aria-label':'즐겨찾기',role:'img'},'★ '):null,h('span',{'aria-hidden':'true'},'›')));
 });
 const count='검색 결과 '+hits.length+'곳'+(hits.length>limit?' · '+limit+'곳 표시':'');
 return [h('div',{class:'sc-hit-count'},h('span',{role:'status'},count),btn('q-close','닫기',close)),
  ...list,!hits.length?h('p',{dataset:{searchNone:''}},'일치하는 기업이 없습니다. 기업명이나 코드를 확인하세요.'):null,
  hits.length>limit?btn('q-more','다음 '+Math.min(10,hits.length-limit)+'곳 더 보기',more):null].filter(Boolean);
}
function search(){
 const res=h('div',{class:'sc-qres',id:'sc-qres',dataset:{searchResults:''},hidden:true});
 const close=()=>{input.focus({preventScroll:true});res.hidden=true;};
 const show=(q,limit=7)=>{
  const more=()=>{show(q,limit+10);res.querySelector('[data-k=q-hit-'+limit+']')?.focus();};
  const kids=searchList(q,limit,more,close);res.replaceChildren(...kids);res.hidden=!kids.length;
  if(limit===7)res.scrollTop=0;
 };
 const input=h('input',{type:'search',id:'sc-q',placeholder:'기업명·코드 검색',autocomplete:'off',enterkeyhint:'search',value:V.q,
  dataset:{k:'search'},'aria-controls':'sc-qres',oninput:e=>{V.q=e.target.value;show(V.q);},
  onkeydown:e=>{
   if(e.key==='Enter'&&!e.repeat&&!e.isComposing&&!res.hidden){
    const b=res.querySelector('button[data-hit]');if(b){e.preventDefault();const id=b.dataset.hit;remember(e,id);V.q='';leaveSearch();openCompany(id);}
   }
  }});
 input.addEventListener('focus',()=>show(V.q));
 input.addEventListener('click',()=>{if(res.hidden)show(V.q);});
 // A tap on a result keeps the focus in the box (Safari does not focus buttons), so leaving the box is what closes the list.
 res.addEventListener('pointerdown',e=>e.preventDefault());
 const box=h('div',{class:'sc-search',role:'search'},h('label',{class:'sr-only',for:'sc-q'},'기업 검색'),input,res);
 box.addEventListener('keydown',e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();close();return;}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return;
  e.preventDefault();if(res.hidden)show(V.q);
  const rows=Array.from(res.querySelectorAll('button:not([data-k=q-close])'));
  const i=rows.indexOf(e.target)+(e.key==='ArrowDown'?1:-1);
  if(i<0)input.focus();else rows[i]?.focus();
 });
 box.addEventListener('focusout',e=>{if(!box.contains(e.relatedTarget))res.hidden=true;});
 return box;
}
// The compact menu uses the same tab and path transitions as the scrolling tab strip.
function menu70(){
 const paths={
  leaderboard:'M3 19h18 M5 15v-3h3v3 M11 15V5h3v10 M17 15V9h3v6',
  qgv:'M3 6h8m5 0h5M3 12h2m5 0h11M3 18h9m5 0h4 M11 4h5v4h-5z M5 10h5v4H5z M12 16h5v4h-5z',
  technical:'M4 4v16h16 M7 14l4-5 3 2 6-7',macro:'M2 12h5l3-8 5 16 3-8h4',
  news:'M3 20V4h15v16H3ZM18 9h3v11M6 8h9M6 12h4M6 16h4M13 12h2v4h-2z',
  portfolio:'M3 7h18v13H3zM8 7V4h8v3M3 12h18M11 12v2h2v-2',
  prompts:'M3 4h18v14H9l-5 3v-3H3zM7 9h10M7 13h6'
 };
 const icon=d=>h('svg:svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'},h('svg:path',{d}));
 const trigger=h('button',{type:'button','aria-label':'전체 메뉴','aria-expanded':'false','aria-controls':'scope-links',dataset:{k:'all-menu'},onclick:()=>toggle(panel.hidden)},
  h('span',{'aria-hidden':'true'}),h('b',null,'투자시스템'));
 const panel=h('nav',{id:'scope-links',hidden:true,'aria-label':'화면 이동'},h('div',null,'화면 이동'),
  ...ST.TABS.map(t=>h('button',{type:'button',dataset:{k:'jump-'+t.id},'aria-current':V.tab===t.id?'page':null,onclick:()=>{toggle(false);tab(t.id);}},icon(paths[t.id]),t.ko)),
  h('button',{type:'button',dataset:{k:'jump-market'},onclick:()=>{toggle(false);go(ST.EMPTY);}},'전체 시장으로 이동'));
 function toggle(open){
  panel.hidden=!open;trigger.setAttribute('aria-expanded',String(open));
  if(open)panel.querySelector('button').focus({preventScroll:true});
  else trigger.focus({preventScroll:true});
 }
 return h('div',{class:'sc-menu70',onkeydown:e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();toggle(false);}},
  onfocusout:e=>{if(!e.currentTarget.contains(e.relatedTarget)){panel.hidden=true;trigger.setAttribute('aria-expanded','false');}}},trigger,panel);
}
function top(){
 return h('header',{class:'sc-top'+(privOnly()?' sc-top-nozone':'')},
  menu70(),
  privOnly()?h('span',{class:'sc-zone-label70'},M.live?'비공개':'예시 자료'):seg('구역','sc-zone',segBtn('zone-public','공개',V.zone==='public',()=>zone('public')),segBtn('zone-private','비공개',V.zone==='private',()=>zone('private'))),
  search(),
  h('nav',{class:'sc-tabs','aria-label':'탭'},h('div',{class:'sc-tabs-row',role:'tablist'},
   ...ST.TABS.map(t=>h('button',{type:'button',role:'tab',class:'sc-tab'+(t.id===V.tab?' sc-tab-on':''),'aria-selected':String(t.id===V.tab),
    dataset:{k:'tab-'+t.id,tab:t.id},onclick:()=>tab(t.id)},t.ko)))));
}
function crumbs(){
 const list=ST.crumbs(M,V.path),last=list.length-1;
 return h('nav',{class:'sc-crumbs','aria-label':'현재 위치'},h('ol',null,...list.map((c,i)=>h('li',null,
  i===last?h('span',{'aria-current':'location',class:'sc-crumb-here',dataset:{crumb:String(i)}},c.name):
   h('button',{type:'button',class:'sc-crumb',dataset:{k:'crumb-'+i,crumb:String(i)},onclick:()=>go(c.path)},c.name),
  c.market?h('span',{class:'sc-crumb-pop'},' (',M.population.name,dayWord(),M.population.evaluation_day,')'):null))));
}

/* ---------- leaderboard: big card ---------- */
function criterion(){
 return seg('순위 기준','sc-criterion',segBtn('crit-common','공통 기준',true,()=>{}),
  h('button',{type:'button',disabled:true,'aria-pressed':'false',title:'섹터별 공식 가중치가 아직 없습니다',dataset:{k:'crit-sector',off:''}},'섹터별 기준 · 준비 중'));
}
// Axes as columns, mean and median as the two rows (owner 12/5); the valid counts go on one small line under the table.
function groupStats(rows){
 const list=[['total','종합'],['q','Q'],['g','G'],['v','V']],st=new Map(list.map(([k])=>[k,A.stats(rows,k)]));
 const line=(id,ko,f)=>h('tr',{dataset:{statRow:id}},h('th',{scope:'row'},ko),...list.map(([k])=>h('td',{dataset:{stat:k}},f(st.get(k)))));
 return h('div',{class:'tbl-wrap',dataset:{stats:''}},h('table',{class:'tbl sc-stats'},
  h('caption',null,'그룹 점수 · 필터 전 이 범위 전체'),
  h('thead',null,h('tr',null,h('td',null),...list.map(([k,ko])=>h('th',{scope:'col',class:k==='total'?null:'ax-'+k},ko)))),
  h('tbody',null,line('mean','평균',s=>mean(s.mean)),line('median','중앙값',s=>val(s.median,'산출 가능 0')))),
  h('p',{class:'sc-valid',dataset:{statValid:''}},'산출 가능 · ',...list.flatMap(([k,ko],i)=>[i?' · ':null,ko+' ',h('span',{dataset:{valid:k}},String(st.get(k).valid))]),
   ' / 기업 ',h('span',{dataset:{members:''}},String(rows.length))));
}
// 「그 밖」 card: company count and the per-reason counts the file gives for that card (pending_reason_counts), nothing else.
function reasonCounts(sc){
 const R=M.data.other_reasons,counts=R?(sc.sector?R.sectors[sc.sector]:R.market):null;
 if(!counts)return h('p',null,'분류 전인 이유별 건수: ',na('사유별 건수 없음'));
 return h('div',null,h('p',{class:'sc-sub-title'},'분류 전인 이유별 건수'),
  h('ul',{class:'sc-reasons',dataset:{reasons:''}},...Object.entries(counts).map(([k,n])=>h('li',null,k+' '+n))));
}
const qgRef=(r)=>r[ST.rankColumn(scope())||'rank_market']===null&&r.qg_reference_order!==null?h('span',{class:'sc-qg',dataset:{qgRef:''}},'QG 참고 '+r.qg_reference_order):null;
// The name cell (owner 12/5): the name in bold (two lines at most), the code small underneath, then the QG reference order.
// A real-data title ends with 「 · code」 (EntitySearch.companyTitle); the table shows that code on the small line instead.
const shortName=(r)=>{const n=String(r.display_name),tail=' · '+codeOf(r);return n.endsWith(tail)&&n.length>tail.length?n.slice(0,-tail.length):n;};
function nameCell(r){
 const code=codeOf(r),name=shortName(r),ref=qgRef(r),sub=[code!==name?code:null,ref].filter(Boolean);
 return h('td',{class:'sc-nm'},h('button',{type:'button',class:'sc-name',dataset:{k:'row-'+r.company_id},title:r.display_name},h('span',{class:'sc-name-t'},name),
   sub.length?h('span',{class:'sc-code',dataset:{code:''}},...sub.flatMap((x,i)=>i?[' · ',x]:[x])):null),
  STATUS_TAG[r.classification_status]?h('span',{class:'pill sc-status',dataset:{status:r.classification_status}},STATUS_TAG[r.classification_status]):null);
}
function bigCard(){
 const sc=scope(),rows=rowsOf(sc),single=V.path.sector!==null&&ST.single(M,V.path.sector)&&!V.path.other?M.sectors.get(V.path.sector).industries[0].name:null;
 if(sc.kind==='other'){
  return card('big',{cls:'sc-other',label:ST.OTHER_NAME},head(ST.OTHER_NAME),
   h('p',{class:'sc-count'},h('b',null,'기업 '+rows.length+'개')),
   reasonCounts(sc),
   reason('분류가 정해지지 않은 묶음이라 평균, 중앙값, 분위와 지수를 내지 않습니다. 순위는 전체 시장 순위'+(sc.sector?'와 섹터 안 순위':'')+'를 그대로 보입니다.'));
 }
 return card('big',{label:ST.title(M,V.path)},head(ST.title(M,V.path),single?h('span',{class:'pill sc-tag',dataset:{singleTag:''}},single):null),
  privSignedIn()?opIndexBlock(sc):reason(pz('그룹 지수·차트: 비공개 구역 전용 (가격 값)','그룹 지수·차트: 로그인 뒤 비공개 자료에서 봅니다 (가격 값)')),
  criterion(),groupStats(rows));
}

/* ---------- leaderboard: small cards ---------- */
function topFive(sc){
 const col=ST.rankColumn(sc)||'rank_market';
 return rowsOf(sc).filter(r=>r[col]!==null).sort((a,b)=>a[col]-b[col]).slice(0,TOP);
}
function smallCards(pc){
 const list=ST.children(M,V.path);
 // Real data before the public classification file: no sector card is made up and none is borrowed from another classification.
 if(!list.length&&M.live&&V.path.company===null)return h('p',{class:'pending sc-left-none',dataset:{noClassification:''}},pz('섹터·하위 산업 카드는 공개 분류 파일이 게시된 뒤 열립니다 · 지금은 전체 시장 순위표만 있습니다','섹터·하위 산업 카드는 분류가 게시된 뒤 열립니다 · 지금은 전체 시장 순위표만 있습니다'));
 if(!list.length)return pc?h('p',{class:'reason sc-left-none'},'아래 범위가 없습니다 · 기업은 가운데 순위표에 있습니다'):null;
 const technical=V.tab==='technical',withIndex=!!privSignedIn()&&(technical||V.tab==='leaderboard');
 return h('div',{class:'sc-smalls'+(pc?' sc-smalls-pc':''),dataset:{smalls:''}},
  h('div',{class:'sc-compare-head70'},h('b',null,V.path.sector===null?'섹터별 비교':'산업별 비교'),withIndex?h('span',null,'지수 · 최근 최대 40거래일 · 평가 가능한 기업 기준'):null),
  ...list.map((c,i)=>{
  const rows=rowsOf(c.scope),st=c.other?null:A.stats(rows,'total'),key='small-'+i,open=!pc&&V.expanded===key;
  const nums=h('span',{class:'sc-small-nums'},
   h('span',{class:'sc-comparerow70'},h('b',{class:'sc-small-name'},c.name),h('span',{class:'sc-small-tag'},rows.length+'곳')),
   c.single?h('span',{class:'sc-small-tag'},c.single):null,
   withIndex&&!c.other?groupSpark70(c.scope,rows,technical):null,
   st&&!(withIndex&&technical)?h('span',{class:'sc-comparerow70 sc-score70'},'QGV 중앙값 ',h('b',null,st.median===null||st.median===undefined?h('span',{class:'na',title:'산출 가능 0'},'NA'):fx(Number(st.median),1))):null);
  const enter=()=>go(c.path);
  return h('div',{class:'sk sc-card sc-small'+(c.other?' sc-other':'')+(open?' sc-open':''),dataset:{card:'small',small:c.name}},
   h('button',{type:'button',class:'sc-small-btn',dataset:{k:key},'aria-expanded':pc?null:String(open),onclick:pc?enter:()=>{V.expanded=open?null:key;render();}},nums),ex(),
   open?h('div',{class:'sc-small-more'},
    c.other?null:h('ol',{class:'sc-top5'},...topFive(c.scope).map(r=>h('li',null,r.display_name,' · 종합 ',val(r.total)))),
    btn(key+'-enter','들어가기',enter,{class:'btn solid sc-btn'})):null);
 }));
}

/* ---------- filter ---------- */
// Comparison group of a median or decile condition (decision 102). A condition without one follows the scope on the screen.
const GROUP_KO={market:'시장 전체',sector:'섹터 안',industry:'하위 산업 안'},GROUP_UNIT={market:'시장',sector:'섹터',industry:'하위 산업'};
const groupText=(c)=>c.group?' · '+GROUP_KO[c.group]:'';
const condText=(c)=>{
 const m=METRIC.get(c.metric);
 switch(c.kind){
  case'median':return m.ko+' '+(c.side==='ge'?'중앙값 이상':'중앙값 이하')+groupText(c);
  case'decile':return m.ko+' 분위 '+c.deciles.map(d=>'D'+d).join('·')+groupText(c);
  case'range':return m.ko+' '+(c.min===''?'':c.min)+'~'+(c.max===''?'':c.max);
  case'sector':return'섹터: '+c.ids.map(id=>M.sectors.get(id).name).join('·');
  case'industry':return'하위 산업: '+c.ids.map(id=>M.industries.get(id).name).join('·');
  case'country':return(c.basis==='incorporation'?'설립지: ':'본사 소재지: ')+c.codes.map(x=>COUNTRY_KO[x]||M.countries.get(x)||x).join('·');
  case'form':return'보고 유형: '+c.groups.map(g=>FORM_KO[g]).join('·');
  case'favorite':return'★ 즐겨찾기만';
  case'v_available':return'V 산출 기업만';
  case'inc_ne_hq':return'설립지와 본사가 다름';
  default:return'';
 }
};
// ★ 즐겨찾기만 is kept as {kind:'favorite'} and judged with this device's list as it is now (a ★ added later counts at once).
const conds=()=>V.conditions.map(c=>c.kind==='favorite'?{kind:'company',ids:[...V.favs]}:c);
function result(){const sc=scope(),rows=rowsOf(sc);return{sc,rows,f:A.applyFilter(rows,sc,conds(),M.rows)};}
function counts(f){return V.conditions.length?'충족 '+f.counts.met+' / 평가 가능 '+f.counts.evaluable+' / 전체 '+f.counts.members:'전체 '+f.counts.members;}
function condChips(){
 if(!V.conditions.length)return null;
 const sc=scope(),rows=rowsOf(sc);
 return h('ul',{class:'sc-conds','aria-label':'걸린 조건'},...V.conditions.map((c,i)=>{
  const u=A.usable(c,sc,rows,M.rows);
  return h('li',{class:'chip sc-cond'+(u.ok?'':' wait'),dataset:{cond:c.kind}},condText(c),u.ok?null:h('span',{class:'sc-cond-why'},' · 이 범위에서 쓸 수 없음'),
   h('button',{type:'button',class:'sc-x',dataset:{k:'cond-x-'+i},'aria-label':condText(c)+' 조건 풀기',onclick:()=>{V.conditions.splice(i,1);render();}},'×'));
 }));
}
function toggleList(kind,key,value,extra={}){
 const at=V.conditions.findIndex(c=>c.kind===kind);
 const cur=at>=0?V.conditions[at][key]:[],next=cur.includes(value)?cur.filter(x=>x!==value):[...cur,value];
 if(at>=0)V.conditions.splice(at,1);
 if(next.length)V.conditions.push({kind,[key]:next,...extra});
 render();
}
const has=(kind,key,value)=>{const c=V.conditions.find(x=>x.kind===kind);return!!c&&c[key].includes(value);};
function hist(values,axis=values){
 if(!values.length)return null;
 const lo=Math.min(...axis),hi=Math.max(...axis),bins=10,span=hi-lo||1,c=new Array(bins).fill(0);
 for(const v of values)c[Math.min(bins-1,Math.floor((v-lo)/span*bins))]++;
 const max=Math.max(...c),w=200,hh=48,bw=w/bins;
 return h('svg:svg',{class:'sc-hist',preserveAspectRatio:'none',viewBox:'0 0 '+w+' '+hh,width:'100%',height:String(hh),role:'img','aria-label':'분포 막대 · '+values.length+'개 · '+num(String(lo))+'~'+num(String(hi))},
  ...c.map((n,i)=>h('svg:rect',{x:String(i*bw+1),y:String(hh-(n/max)*(hh-4)),width:String(bw-2),height:String((n/max)*(hh-4))})));
}
// Reference selections never change the screening population or the condition's comparison group.
function distribution70(sc,d){
 if(!A.statsAllowed(sc))return null;
 const company=V.path.company===null?null:M.byId.get(V.path.company);
 const key=JSON.stringify([sc.kind,sc.sector,sc.industry,V.path.company]);
 if(d.refKey!==key){
  d.refKey=key;d.refSector=company?company.sector_id:sc.sector;d.refIndustry=company?company.industry_id:sc.industry;
 }
 const sector=M.sectors.get(d.refSector),industries=sector?sector.industries:[];
 const industry=industries.find(i=>i.id===d.refIndustry);
 const choose=(label,k,list,current,change)=>{
  const select=h('select',{'aria-label':'분포 참고 '+label,dataset:{k:'ref-'+k},disabled:!list.length,
   onchange:()=>{change(list[select.selectedIndex-1]?.id);render();}},
   h('option',null,label+' 선택'),...list.map(item=>h('option',null,item.name)));
  select.selectedIndex=list.findIndex(item=>item.id===current)+1;
  return select;
 };
 const values=rows=>rows.filter(r=>r[d.metric]!=null).map(r=>Number(r[d.metric])).filter(Number.isFinite);
 const market=values(M.rows);
 const line=(label,item,rows)=>{
  if(!rows)return reason(label+(company?' 미분류':' 선택 전'));
  const x=values(rows),med=A.stats(rows,d.metric).median;
  const summary=x.length?x.length+'곳 · 최소 '+num(Math.min(...x))+' · 중앙 '+num(med)+' · 최대 '+num(Math.max(...x)):'유효한 값 없음';
  return h('div',{class:'sc-ref-line'},h('b',null,label+(item?' · '+item.name:'')),
   privOnly()&&M.live?ram(summary):[hist(x,market),h('small',null,summary)]);
 };
 return h('div',{class:'sc-ref70'},h('strong',null,'분포 비교 · '+METRIC.get(d.metric).ko),
  company?null:h('div',{class:'sc-ref-pick'},
   choose('섹터','sector',[...M.sectors.values()],d.refSector,id=>{d.refSector=id;d.refIndustry=null;}),
   choose('산업','industry',industries,d.refIndustry,id=>{d.refIndustry=id;})),
  line('전체 시장',null,M.rows),
  line('섹터',sector,sector&&rowsOf({kind:'sector',sector:sector.id})),
  line('산업',industry,industry&&rowsOf({kind:'industry',sector:sector.id,industry:industry.id})),
  reason('참고용 · 선택해도 필터 조건과 비교 집단은 유지됩니다.'));
}
function qgvBuilder(){
 const sc=scope(),rows=rowsOf(sc),d=V.draft,m=METRIC.get(d.metric),st=A.stats(rows,d.metric);
 // The comparison group: the level of the scope on the screen unless another one is picked (then the condition names it).
 const level=A.GROUPS.includes(sc.kind)?sc.kind:null,grp=level&&d.group&&d.group!==level?d.group:null,gst=grp==='market'?A.stats(M.rows,d.metric):null;
 const usableMedian=A.usable({kind:'median',metric:d.metric,group:grp},sc,rows,M.rows),usableDecile=A.usable({kind:'decile',metric:d.metric,group:grp},sc,rows,M.rows);
 const why=(u)=>u.reason==='OTHER_SCOPE'?'「그 밖 (분류 전)」에서는 쓸 수 없습니다'
  :grp&&grp!=='market'?(u.groups.total===0?'이 범위 기업에 '+GROUP_UNIT[grp]+' 분류가 없어 쓸 수 없습니다':u.reason==='UNDER_TEN'?'유효 기업이 10개 이상인 '+GROUP_UNIT[grp]+'이 없어 쓸 수 없습니다':'유효한 값이 있는 '+GROUP_UNIT[grp]+'이 없어 쓸 수 없습니다')
  :u.reason==='UNDER_TEN'?'유효 기업이 10개 미만이라 쓸 수 없습니다 (유효 '+(gst||st).valid+'개)':'유효한 값이 없어 쓸 수 없습니다';
 const groupPick=level?h('div',{class:'sc-mode-body',dataset:{groupPick:grp||level}},h('p',{class:'sc-metric-lab'},'비교 집단'),
  seg('비교 집단',null,...A.GROUPS.map(g=>segBtn('f-group-'+g,GROUP_UNIT[g],(grp||level)===g,()=>{d.group=g===level?null:g;render();}))),
  h('p',{class:'reason'},grp?(grp==='market'?'지금 범위가 아니라 시장 전체와 견줍니다':'기업마다 자기 '+GROUP_UNIT[grp]+' 안에서 견줍니다')+' · 범위를 옮겨도 그대로입니다':'지금 보는 범위 안에서 견줍니다 · 범위를 옮기면 따라갑니다')):null;
 const groupNote=(u,what)=>GROUP_UNIT[grp]+'마다 '+what+' · 낼 수 있는 '+GROUP_UNIT[grp]+' '+u.groups.usable+' / '+u.groups.total;
 const modes=[['median','기준선'],['decile','분위'],['range','값 범위']];
 const ready=()=>d.mode==='median'?usableMedian.ok:d.mode==='decile'?usableDecile.ok&&d.deciles.length>0:(A.isDec(d.min)||A.isDec(d.max))&&(d.min===''||A.isDec(d.min))&&(d.max===''||A.isDec(d.max));
 // Typing a bound only re-checks the button (no redraw, so the caret stays where it is).
 const typed=(k)=>(e)=>{d[k]=e.target.value.trim();for(const b of root.querySelectorAll('[data-k=f-add]')){b.disabled=!ready();b.textContent=index()>=0?'조건 해제':'조건 걸기';}};
 let body;
 if(d.mode==='median'){
  body=usableMedian.ok?h('div',{class:'sc-mode-body'},seg('기준선 방향',null,segBtn('f-ge','중앙값 이상',d.side==='ge',()=>{d.side='ge';render();}),segBtn('f-le','중앙값 이하',d.side==='le',()=>{d.side='le';render();})),
   grp&&grp!=='market'?h('p',{class:'reason',dataset:{groupNote:''}},groupNote(usableMedian,'중앙값이 다릅니다'))
   :h('p',{class:'reason'},(grp?'시장 전체 ':'이 범위 ')+m.ko+' 중앙값 ',val((gst||st).median),' · 산출 가능 '+(gst||st).valid+' / '+(gst||st).members))
   :h('p',{class:'pending',dataset:{unusable:'median'}},why(usableMedian));
 }else if(d.mode==='decile'){
  body=usableDecile.ok?h('div',{class:'sc-mode-body'},
   h('div',{class:'sc-row'},chip('f-top30','상위 30%',d.deciles.join()==='8,9,10',()=>{d.deciles=d.deciles.join()==='8,9,10'?[]:[8,9,10];render();}),chip('f-bottom30','하위 30%',d.deciles.join()==='1,2,3',()=>{d.deciles=d.deciles.join()==='1,2,3'?[]:[1,2,3];render();}),chip('f-no10','D10 제외',d.deciles.join()==='1,2,3,4,5,6,7,8,9',()=>{d.deciles=d.deciles.join()==='1,2,3,4,5,6,7,8,9'?[]:[1,2,3,4,5,6,7,8,9];render();})),
   h('div',{class:'sc-row sc-deciles'},...Array.from({length:10},(_,i)=>i+1).map(k=>chip('f-d'+k,'D'+k,d.deciles.includes(k),()=>{d.deciles=d.deciles.includes(k)?d.deciles.filter(x=>x!==k):[...d.deciles,k].sort((a,b)=>a-b);render();}))),
   h('p',{class:'reason',dataset:grp&&grp!=='market'?{groupNote:''}:{}},'D10이 값이 가장 큰 쪽입니다 · '+(grp&&grp!=='market'?groupNote(usableDecile,'분위를 따로 나눕니다'):'칸 크기 '+A.bucketSizes((gst||st).valid).join(','))))
   :h('p',{class:'pending',dataset:{unusable:'decile'}},why(usableDecile));
 }else{
  const values=rows.filter(r=>r[d.metric]!==null).map(r=>Number(r[d.metric]));
  body=values.length?h('div',{class:'sc-mode-body'},sc.kind==='other'&&!M.live?hist(values):null,
   h('div',{class:'sc-row'},
    h('label',{class:'sc-field'},'최소 ',h('input',{type:'text',inputmode:'decimal',value:d.min,dataset:{k:'f-min'},'aria-label':m.ko+' 최소',oninput:typed('min')})),
    h('label',{class:'sc-field'},'최대 ',h('input',{type:'text',inputmode:'decimal',value:d.max,dataset:{k:'f-max'},'aria-label':m.ko+' 최대',oninput:typed('max')}))),
   h('p',{class:'reason'},'이 범위 값 '+num(String(Math.min(...values)))+'~'+num(String(Math.max(...values)))+' · 양끝 포함'))
   :h('p',{class:'pending',dataset:{unusable:'range'}},'유효한 값이 없어 쓸 수 없습니다');
 }
 const draftCondition=()=>{
  const c=d.mode==='median'?{kind:'median',metric:d.metric,side:d.side}:d.mode==='decile'?{kind:'decile',metric:d.metric,deciles:[...d.deciles]}:{kind:'range',metric:d.metric,min:d.min,max:d.max};
  if(grp&&d.mode!=='range')c.group=grp;
  return c;
 };
 const index=()=>V.conditions.findIndex(x=>JSON.stringify(x)===JSON.stringify(draftCondition()));
 const add=()=>{
  const i=index();if(i<0)V.conditions.push(draftCondition());else V.conditions.splice(i,1);
  render();
 };
 return h('fieldset',{class:'sc-group',dataset:{group:'qgv'}},h('legend',null,'QGV'),
  // 시안 (DC-106): the metric is picked with chips in two groups, not a drop-down.
  h('div',{class:'sc-metric',dataset:{k:'f-metric',metric:d.metric}},
   h('p',{class:'sc-metric-lab'},'축 점수'),h('div',{class:'sc-row'},...METRICS.slice(0,4).map(x=>chip('fm-'+x.id,x.id==='total'?'종합':x.ko+' '+({q:'품질',g:'성장',v:'가치'})[x.id],x.id===d.metric,()=>{d.metric=x.id;render();}))),
   h('details',{class:'sc-metric-more',open:!['total','q','g','v'].includes(d.metric)||V.metricOpen,ontoggle:e=>{V.metricOpen=e.target.open;}},h('summary',null,'세부 요소 '+(METRICS.length-4)+'개'),
    h('div',{class:'sc-row'},...METRICS.slice(4).map(x=>chip('fm-'+x.id,x.ko,x.id===d.metric,()=>{d.metric=x.id;V.metricOpen=true;render();}))))),
  seg('조건 방식',null,...modes.map(([k,ko])=>segBtn('f-mode-'+k,ko,d.mode===k,()=>{d.mode=k;render();}))),
  d.mode==='range'?null:groupPick,
  body,
  h('button',{type:'button',class:'btn solid sc-btn',dataset:{k:'f-add'},disabled:!ready(),onclick:add},index()>=0?'조건 해제':'조건 걸기'),distribution70(sc,d));
}
function classGroup(){
 const sc=scope(),rows=rowsOf(sc);
 const tally=(f)=>{const t=new Map();for(const r of rows){const k=f(r);t.set(k,(t.get(k)||0)+1);}return t;};
 const scopeChips=[];
 if(sc.kind==='market')for(const s of M.sectors.values())scopeChips.push(chip('f-sector-'+s.id,s.name,has('sector','ids',s.id),()=>toggleList('sector','ids',s.id)));
 if(sc.kind==='sector'&&!ST.single(M,sc.sector))for(const i of M.sectors.get(sc.sector).industries)scopeChips.push(chip('f-industry-'+i.id,i.name,has('industry','ids',i.id),()=>toggleList('industry','ids',i.id)));
 const ct=tally(r=>A.countryKey(r,V.basis)),codes=[...M.countries.keys(),'','*'];
 const ft=tally(r=>A.formGroup(r));
 const setBasis=(b)=>{if(b===V.basis)return;V.basis=b;V.conditions=V.conditions.filter(c=>c.kind!=='country');render();};
 const flag=(kind,label)=>chip('f-'+kind,label,V.conditions.some(c=>c.kind===kind),()=>{const at=V.conditions.findIndex(c=>c.kind===kind);if(at>=0)V.conditions.splice(at,1);else V.conditions.push({kind});render();});
 return h('fieldset',{class:'sc-group',dataset:{group:'class'}},h('legend',null,'분류'),
  scopeChips.length?h('div',{class:'sc-sub'},h('p',{class:'sc-sub-title'},sc.kind==='market'?'섹터':'하위 산업'),h('div',{class:'sc-row'},...scopeChips)):null,
  h('div',{class:'sc-sub'},h('p',{class:'sc-sub-title'},'나라'),
   seg('나라 기준',null,segBtn('f-basis-hq','본사 소재지',V.basis==='headquarters',()=>setBasis('headquarters')),segBtn('f-basis-inc','설립지',V.basis==='incorporation',()=>setBasis('incorporation'))),
   h('div',{class:'sc-row'},...codes.map(code=>chip('f-country-'+(code===''?'none':code==='*'?'uncollected':code),[COUNTRY_KO[code]||M.countries.get(code),' ',h('span',{class:'sc-n'},String(ct.get(code)||0))],has('country','codes',code),()=>toggleList('country','codes',code,{basis:V.basis}))))),
  h('div',{class:'sc-sub'},h('p',{class:'sc-sub-title'},'보고 유형'),
   h('div',{class:'sc-row'},...['domestic','foreign','other','','*'].map(g=>chip('f-form-'+(g===''?'none':g==='*'?'uncollected':g),[FORM_KO[g],' ',h('span',{class:'sc-n'},String(ft.get(g)||0))],has('form','groups',g),()=>toggleList('form','groups',g))))),
  h('div',{class:'sc-sub'},h('p',{class:'sc-sub-title'},'기업 조건'),
   h('div',{class:'sc-row'},M.live&&privOnly()?off('f-holdings','보유 종목만 · 연결 전','보유 자료가 아직 연결되지 않았습니다'):off('f-holdings','보유 종목만 · 쓸 수 없음 · 예시 자료','0단계 예시 화면은 보유 장부를 열지 않습니다'),flag('favorite',['★ 즐겨찾기만 ',h('span',{class:'sc-n'},String(rows.filter(r=>V.favs.has(r.company_id)).length))]),flag('v_available','V 산출 기업만'),flag('inc_ne_hq','설립지와 본사가 다름'))));
}
// The 시안's technical filter lists (owner 12/6): names only, every chip locked in the public zone.
const TECH_IND=[['추세',['이동평균선 위치','MACD 막대']],['모멘텀',['RSI','3개월 모멘텀','6개월 모멘텀','12개월 모멘텀']],['변동성 · 유동성',['변동성','볼린저 위치','유동성']],['상대강도 · 거래량',['지수 대비 상대강도','거래량 배수']]];
const TECH_PAT=[['구간',['지금 상태 (지지 · 저항)','추세선·채널','갭']],['돌파·이탈',['박스권 돌파·이탈','되돌림','돌파 실패']],['반전',['이중 바닥·천장','머리어깨','삼중 바닥·천장','원형 바닥','쐐기']],['지속',['삼각 수렴','깃발·페넌트','컵과 손잡이']],['캔들',['장악형','망치형·유성형','도지','샛별·저녁별']]];
function filterPanel(inSheet){
 const{f}=result();
 return h('div',{class:'sc-filter',dataset:{filter:inSheet?'sheet':'side'}},
  inSheet?null:h('h2',{class:'sc-title'},'필터'),
  h('div',{class:'sc-f2'},qgvBuilder(),
   h('fieldset',{class:'sc-group',dataset:{group:'technical'}},h('legend',null,'기술적 분석'),
    h('p',{class:'pending',dataset:{unusable:'technical'}},privSignedIn()?'모멘텀을 선택하면 리더보드 위에서 조건과 결과를 확인합니다. 나머지 조건은 연결 전입니다.':pz('기술적 분석 조건은 비공개 구역 전용입니다 (가격에서 나온 값)','기술적 분석 조건은 로그인 뒤 비공개 자료에서 봅니다 (가격에서 나온 값)')),
    // 시안 (owner 12/6): the technical column is split into 지표 | 패턴; in the public zone both lists are shown locked.
    seg('기술적 분석 종류',null,segBtn('f-tech-ind','지표',V.techSub!=='pat',()=>{V.techSub='ind';render();}),segBtn('f-tech-pat','패턴',V.techSub==='pat',()=>{V.techSub='pat';render();})),
    ...(V.techSub==='pat'?TECH_PAT:TECH_IND).map(([title,items],gi)=>h('div',{class:'sc-sub',dataset:{techLocked:V.techSub==='pat'?'pat':'ind'}},h('p',{class:'sc-sub-title'},title),
     h('div',{class:'sc-row'},...items.map((x,i)=>privSignedIn()&&V.techSub!=='pat'&&gi===1&&i>=1&&i<=3?
      chip('f-mom-'+i,x,PV.positiveMonths===[3,6,12][i-1],()=>toggleMomentum70([3,6,12][i-1])):
      off('f-tech-'+(V.techSub==='pat'?'p':'i')+'-'+gi+'-'+i,x,privSignedIn()?'연결 전 · 일일 지표 게시 전':pz('비공개 구역 전용입니다 (가격에서 나온 값)','로그인 뒤 비공개 자료에서 봅니다 (가격에서 나온 값)')))))))),
  classGroup(),
  h('p',{class:'sc-counts',role:'status',dataset:{counts:''}},counts(f)),
  condChips());
}
function sheet(){
 if(!V.sheet||PC.matches)return null;
 const{f}=result(),close=closeSheet;
 const node=h('div',{class:'sc-sheet-wrap',dataset:{sheetWrap:''}},
  h('div',{class:'sc-backdrop',onclick:close}),
  h('div',{class:'sc-sheet',role:'dialog','aria-modal':'true','aria-label':'필터',dataset:{sheet:''}},
   h('div',{class:'sc-sheet-head'},h('h2',{class:'sc-title'},'필터'),btn('sheet-close','닫기',close)),
   h('div',{class:'sc-sheet-body'},filterPanel(true)),
   h('div',{class:'sc-sheet-foot'},h('span',{dataset:{sheetCounts:''}},counts(f)),
    btn('sheet-show',privSignedIn()&&PV.positiveMonths?'모멘텀 결과 보기':(V.conditions.length?f.counts.met:f.counts.members)+'개 기업 보기',()=>{V.sheet=false;render();const t=document.querySelector('[data-card=mom-results]')||document.querySelector('[data-rank-table]');if(t)t.scrollIntoView({block:'start'});},{class:'btn solid sc-btn'}))));
 return node;
}

/* ---------- company table ---------- */
function myRanks(rows){return V.my.applied?A.previewRanks(rows,V.my.applied,previewOpt(V.my.appliedInner)):null;}
// Ranks, 내 설정 and names start ascending; scores start descending (largest first). dir 1 is the first click.
const ASCENDING_FIRST=new Set(['rank','my','name']);
function ascending(key,dir){return ASCENDING_FIRST.has(key)?dir===1:dir===-1;}
function sortRows(rows,col,my){
 const key=V.sort.key,up=ascending(key,V.sort.dir);
 const get=(r)=>key==='rank'?r[col]:key==='my'?(my&&my.has(r.company_id)?my.get(r.company_id):null):key==='name'?r.display_name:r[key]===null?null:Number(r[key]);
 const byId=(a,b)=>a.company_id<b.company_id?-1:1;
 // NA goes last in both directions (#643 review 1). Among NA ranks the companies without V keep the official QG reference
 // order 1, 2, 3 (spec §5.1: current behaviour), whichever way the ranked rows are sorted.
 const naOrder=(a,b)=>{const x=a.qg_reference_order,y=b.qg_reference_order;if(x!==null&&y!==null&&x!==y)return x-y;if(x!==null&&y===null)return-1;if(x===null&&y!==null)return 1;return byId(a,b);};
 return[...rows].sort((a,b)=>{const x=get(a),y=get(b);
  if(x===null&&y===null)return key==='rank'?naOrder(a,b):byId(a,b);if(x===null)return 1;if(y===null)return-1;
  const c=typeof x==='string'?x.localeCompare(y,'ko'):x-y;return c?(up?c:-c):byId(a,b);});
}
function rankTable({rows,sc,focus=null,title=null}){
 const other=sc.kind==='other',col=ST.rankColumn(sc)||'rank_market',my=other?null:myRanks(rows);
 const f=focus?null:A.applyFilter(rows,sc,conds(),M.rows),shown=focus||!V.conditions.length?rows:rows.filter(r=>f.verdict.get(r.company_id)===true);
 const sorted=sortRows(shown,col,my);
 // Pages of 20 (decision 103). Another scope, sort, condition or setting starts again at page 1; 「더 보기」 lengthens this page.
 const sig=focus?null:JSON.stringify([V.path,V.zone,V.sort,conds(),V.my.applied,V.my.appliedInner]);
 if(!focus&&sig!==V.pageSig){V.pageSig=sig;V.page=1;V.more=PAGE;}
 const pages=Math.max(1,Math.ceil(sorted.length/PAGE));if(!focus)V.page=Math.min(Math.max(1,V.page),pages);
 const from=focus?0:(V.page-1)*PAGE,visible=focus?sorted:sorted.slice(from,from+V.more),to=from+visible.length;
 const go=(n)=>()=>{V.page=n;V.more=PAGE;render();const t=document.querySelector('[data-card=mom-results]')||document.querySelector('[data-rank-table]');if(t)t.scrollIntoView({block:'start'});};
 const pageBtn=(n)=>h('button',{type:'button',dataset:{k:'page-'+n},'aria-current':n===V.page?'page':null,'aria-label':n+'쪽',onclick:go(n)},h('span',null,String(n)));
 const pager=()=>{
  // One row that never wraps and stays inside the card: ‹, page numbers, ›, each a 44px target. As many numbers as the row's
  // own measured width holds (V.pageSlots, 3 to 7: fitPager() measures after each render and on resize, so a narrow phone, a
  // three-column PC layout at 1024px and a resized window all fit). The first and last page are always there; the rest is the
  // run of pages around this one, and a gap in the numbers is marked with ….
  const slots=V.pageSlots;let want;
  if(pages<=slots)want=Array.from({length:pages},(_,i)=>i+1);
  else{const mid=slots-2,lo=Math.min(Math.max(2,V.page-Math.floor((mid-1)/2)),pages-mid);want=[1,...Array.from({length:mid},(_,i)=>lo+i),pages];}
  const out=[];
  want.forEach((n,i)=>{if(i&&n-want[i-1]>1)out.push(h('span',{class:'sc-pgx','aria-hidden':'true'},'…'));out.push(pageBtn(n));});
  return h('nav',{class:'sc-pager',dataset:{pager:''},'aria-label':'순위표 쪽'},
   h('button',{type:'button',class:'sc-pgarrow',dataset:{k:'page-prev'},'aria-label':'앞 쪽',disabled:V.page<=1,onclick:go(V.page-1)},'‹'),...out,
   h('button',{type:'button',class:'sc-pgarrow',dataset:{k:'page-next'},'aria-label':'다음 쪽',disabled:V.page>=pages,onclick:go(V.page+1)},'›'));
 };
 const th=(key,label,cls)=>h('th',{scope:'col',class:cls||null,'aria-sort':V.sort.key===key?(ascending(key,V.sort.dir)?'ascending':'descending'):null},
  focus?label:h('button',{type:'button',class:'sc-sort',dataset:{k:'sort-'+key},onclick:()=>{V.sort=V.sort.key===key?{key,dir:-V.sort.dir}:{key,dir:1};render();}},label));
 const rankHeads=other?[th('rank','전체 순위'),sc.sector?h('th',{scope:'col'},'섹터 안 순위'):null]:[th('rank',sc.kind==='market'?'순위':sc.kind==='sector'?'섹터 안 순위':'하위 산업 안 순위')];
 const click=(id)=>()=>{if(focus===null&&PC.matches&&V.preview!==id){V.preview=id;render();}else openCompany(id);};
 // Any cell of a row selects it (spec §3.3, #643 review 2): PC previews on the first click and opens on the second, a phone
 // opens on one tap. The name button is the row's keyboard target; another control in a cell (NA reason) keeps its action.
 const pick=(id)=>(e)=>{const c=e.target.closest('button, a, input, select, label');if(c&&!c.classList.contains('sc-name'))return;click(id)();};
 const tr=(r)=>h('tr',{dataset:{row:r.company_id},onclick:pick(r.company_id),class:(focus===r.company_id?'sc-focus':'')+(V.preview===r.company_id?' sc-picked':'')||null,'aria-current':focus===r.company_id?'true':null},
  ...(other?[h('td',null,val(r.rank_market,'순위 없음')),sc.sector?h('td',null,val(r.rank_sector,'순위 없음')):null]:[h('td',null,val(r[col],'순위 없음'))]),
  nameCell(r),
  h('td',{class:'sc-total'},val(r.total,why(r,'total'))),h('td',{class:'ax-q'},val(r.q,why(r,'q'))),h('td',{class:'ax-g'},val(r.g,why(r,'g'))),h('td',{class:'ax-v'},val(r.v,why(r,'v'))),
  my?h('td',{class:'sc-my',dataset:{my:''}},my.has(r.company_id)?String(my.get(r.company_id)):na('내 설정으로 종합을 계산할 수 없음')):null);
 const caption=[title||(M.population.name+dayWord()+M.population.evaluation_day+' · '+ST.title(M,V.path)+(other?' · 묶음 안 새 순위 없음':''))];
 const empty=!shown.length?h('div',{class:'sc-empty',dataset:{empty:''}},P.mascot('plain'),h('p',null,h('b',null,'조건을 충족하는 기업이 없습니다'),' · 칩의 ×로 조건을 하나씩 풀 수 있습니다')):null;
 return card('table',{label:'기업 순위표'},h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},title?'같은 산업 순위표':'기업 순위표'),ex()),
  focus?null:h('p',{class:'sc-counts',dataset:{tableCounts:''}},counts(f)),focus?null:condChips(),
  h('p',{class:'reason sc-caption',dataset:{caption:''}},...caption),
  empty||h('div',{class:'tbl-wrap'},h('table',{class:'tbl sc-tbl'+((other&&sc.sector?1:0)+(my?1:0)?' sc-tbl-7':''),dataset:{rankTable:''}},h('caption',{class:'sr-only'},...caption),
   h('thead',null,h('tr',null,...rankHeads,th('name','기업','sc-nm'),th('total','종합'),th('q','Q','ax-q'),th('g','G','ax-g'),th('v','V','ax-v'),
    my?th('my',V.zone==='private'?'내 설정 · 공식 V 기준':'내 설정','sc-my'):null)),
   h('tbody',null,...visible.map(tr)))),
  !focus&&pages>1?pager():null,
  !focus&&pages>1?h('p',{class:'sc-pgfoot'},h('span',{class:'sc-pgpos',dataset:{pagePos:''}},(from+1)+'–'+to+' / '+sorted.length),
   to<sorted.length?h('button',{type:'button',class:'sc-pgmore',dataset:{k:'more'},onclick:()=>{V.more+=PAGE;render();}},'이어서 '+Math.min(PAGE,sorted.length-to)+'개 더 보기'):null):null);
}

/* ---------- company: summary, preview ---------- */
// Why a scope rank is missing, from the row's own classification and calculation state (#643 review 3): a row assigned to the
// scope but without a total has no rank because it has no total, not because it is unclassified.
function rankWhy(r,level){
 if(r.classification_status==='unpublished')return pz('공개 분류 게시 전 · 섹터와 하위 산업 순위 없음','분류 게시 전 · 섹터와 하위 산업 순위 없음');
 if(r.classification_status==='outside')return'분류 대상 밖 · 섹터와 하위 산업 비교에서 제외';
 if(r.classification_status==='conflict')return'분류 충돌 · 섹터와 하위 산업이 확정되지 않음';
 const id=level==='industry'?r.industry_id:r.sector_id;
 if(id===null||id===undefined)return level==='industry'?'하위 산업이 정해지지 않음':'섹터가 정해지지 않음';
 return r.total===null?(r.qg_reference_order!==null?'종합 없음 · V 미산출':'종합 없음'):'순위 없음';
}
function facts(r){
 const rank=(k,why)=>val(r[k],why);
 return[
  h('dl',{class:'sc-facts'},
   ...[['종합','total'],['Q','q'],['G','g'],['V','v']].flatMap(([ko,k])=>[h('dt',{class:k==='total'?null:'ax-'+k},ko),h('dd',null,val(r[k],why(r,k)))]),
   h('dt',null,'하위 산업 안'),h('dd',null,rank('rank_industry',rankWhy(r,'industry'))),
   h('dt',null,'섹터 안'),h('dd',null,rank('rank_sector',rankWhy(r,'sector'))),
   h('dt',null,'전체'),h('dd',null,rank('rank_market','종합 없음'))),
  h('p',{class:'sc-tags',dataset:{tags:''}},h('span',{class:'pill'},'본사 소재지 ',country(r,'headquarters')),h('span',{class:'pill'},'설립지 ',country(r,'incorporation')),
   h('span',{class:'pill'},'보고 유형 ',(g=>g===''||g==='*'?h('span',{class:'na'},FORM_KO[g]):FORM_KO[g])(A.formGroup(r))),
   STATUS_TAG[r.classification_status]?h('span',{class:'pill'},STATUS_TAG[r.classification_status]):null),
  r.total===null&&r.qg_reference_order!==null?h('p',{class:'reason',dataset:{qgRef:''}},'V 미산출 · 공식 QG 참고 순서 '+r.qg_reference_order):null];
}
/* Company summary card in the 시안 shape (DC-106, owner 12/5 comparison): name with ☆, tags, the score table by basis
   (공통 기준 now, 섹터별 기준 when it is computed), then the ranks as n/N. ☆ is stored on this device through the device
   store (owner DC-42); without it the star is kept for this visit only and says so. */
function favButton(r){
 const on=V.favs.has(r.company_id),full=!on&&V.favs.size>=FAV_MAX,stored=!!deviceStore()&&!V.deviceNote;
 return h('button',{type:'button',class:'btn sc-btn sc-fav'+(on?' on':''),'aria-pressed':String(on),disabled:full,title:full?'즐겨찾기는 '+FAV_MAX+'개까지입니다':stored?'이 기기에만 남습니다':'이번 방문에만 기억합니다',
  dataset:{k:'fav',fav:String(on),stored:String(stored)},onclick:e=>{deviceWrite(e,'toggleFavorite',r.company_id,()=>{if(on)V.favs.delete(r.company_id);else if(V.favs.size<FAV_MAX)V.favs.add(r.company_id);});render();}},(on?'★':'☆')+' 즐겨찾기');
}
function summary(r){
 const rank=(k,why)=>val(r[k],why),of=(k,n)=>r[k]===null||r[k]===undefined?null:' / '+n;
 // n/N: N is how many companies of that scope hold a rank there (the rank's own denominator), never the member count.
 // The market rank is the publication's own, so its N is the publication's count of ranked rows (data.ranked_market): rows the
 // screen does not list can hold a rank there. Without that count (the example data) N is the ranked rows on the screen.
 const count=(f)=>M.rows.filter(f).length,pub=M.data.ranked_market;
 const nMarket=Number.isInteger(pub)&&pub>0?pub:count(x=>x.rank_market!==null&&x.rank_market!==undefined);
 const nSector=r.sector_id?count(x=>x.sector_id===r.sector_id&&x.rank_sector!==null&&x.rank_sector!==undefined):null;
 const nIndustry=r.industry_id?count(x=>x.industry_id===r.industry_id&&x.rank_industry!==null&&x.rank_industry!==undefined):null;
 return[
  h('p',{class:'sc-tags',dataset:{tags:''}},h('span',{class:'pill'},'본사 소재지 ',country(r,'headquarters')),h('span',{class:'pill'},'설립지 ',country(r,'incorporation')),
   h('span',{class:'pill'},'보고 유형 ',(g=>g===''||g==='*'?h('span',{class:'na'},FORM_KO[g]):FORM_KO[g])(A.formGroup(r))),
   STATUS_TAG[r.classification_status]?h('span',{class:'pill'},STATUS_TAG[r.classification_status]):null),
  seg('기준','sc-basis-seg',segBtn('co-basis-common','공통 기준',true,()=>{}),segBtn('co-basis-sector','섹터별 기준 · 준비 중',false,()=>{},{disabled:true,title:'섹터별 기준은 계산이 끝난 뒤 열립니다'})),
  h('table',{class:'sc-stats sc-co-scores',dataset:{coScores:''}},h('thead',null,h('tr',null,h('th',null),h('th',{scope:'col'},'종합'),h('th',{scope:'col',class:'q'},'Q'),h('th',{scope:'col',class:'g'},'G'),h('th',{scope:'col',class:'v'},'V'))),
   h('tbody',null,h('tr',{dataset:{basis:'common'}},h('th',{scope:'row'},'공통 기준'),...['total','q','g','v'].map(k=>h('td',{dataset:{score:k}},val(r[k],why(r,k))))))),
  h('dl',{class:'sc-facts sc-co-ranks'},
   h('dt',null,'하위 산업 안'),h('dd',{dataset:{rank:'industry'}},rank('rank_industry',rankWhy(r,'industry')),of('rank_industry',nIndustry)),
   h('dt',null,'섹터 안'),h('dd',{dataset:{rank:'sector'}},rank('rank_sector',rankWhy(r,'sector')),of('rank_sector',nSector)),
   h('dt',null,'전체'),h('dd',{dataset:{rank:'market'}},rank('rank_market','종합 없음'),of('rank_market',nMarket))),
  r.total===null&&r.qg_reference_order!==null?h('p',{class:'reason',dataset:{qgRef:''}},'V 미산출 · 공식 QG 참고 순서 '+r.qg_reference_order):null];
}
// Owner dashboard, two scores from the same operating snapshot. Do not mix release dates.
function ownerSummary70(r,P){
 const s=privSection(P,'operating_pack','운영 기업 묶음 준비 중');
 let x=null;
 try{if(s.value)x=OPV().company(s.value,r.company_id);}catch(_){x=null;}
 const price=PRICES[r.company_id],v=priceHeld(price)&&priceStands(P,price)&&price.value,bar=v&&v.bars?.at(-1);
 const quote=bar&&bar.day===v.price_day&&Number.isFinite(Number(bar.close))&&Number(bar.close)>0?
  (v.currency==='USD'?'$'+finNum(Number(bar.close),2):finNum(Number(bar.close),2)+' '+v.currency)+' · '+bar.day+(price.state==='STALE'?' · 지연':''):'종가 확인 전';
 const aligned=x&&x.day===M.population.evaluation_day;
 const pair=(title,a,b)=>h('tr',null,h('th',{scope:'row'},title),h('td',null,ram(a)),h('td',null,ram(b)));
 return h('section',{class:'sc-owner70',dataset:{coScores:''}},
  h('div',{class:'sc-quote70'},h('b',null,ram(quote)),ram(x?'당일 '+opPct(x.returns.today)+' · 6개월 '+opPct(x.returns.m6):'수익률 확인 전')),
  h('table',{class:'sc-stats sc-co-scores'},
   h('thead',null,h('tr',null,...['운영 비교','공통 기준','섹터별 기준'].map(t=>h('th',{scope:'col'},t)))),
   h('tbody',null,...['total','q','g','v'].map((k,i)=>pair(['QGV 종합','Q 품질','G 성장','V 가치'][i],r[k]==null?'—':num(r[k]),aligned?opScore(x.sectorModel[k]):'—')),
    pair('기준별 순위',aligned?opRank(x.ranks.market):'—',aligned?opRank(x.ranks.sectorModel):'—'))),
  h('p',{class:'reason'},ram(x?'수익률 기준 '+x.day+(aligned?'':' · 기준일 차이로 운영 비교 보류')+(s.late?' · 갱신 지연':'')+baselineBeside():s.wait||'운영 비교 자료 없음')));
}
function fairSummary70(){
 const id=V.path.company,d=PV.assumptions?.get(id),fair=Number(d?.fair);
 if(!(fair>=.1&&fair<1e9&&/^\d{1,9}(?:\.\d{1,2})?$/.test(d.fair.trim())))return '내재가치 · 안전마진 계산 ↓';
 const close=reviewClose70(privSignedIn(),id);
 return '내재가치 $'+finNum(fair,2)+'　내 안전마진 '+(close>0?finNum((1-close/fair)*100,1)+'%':'—')+' ↓';
}
function companyShortcuts70(){
 function jump(kind){
  const panel=root.querySelector('[data-more="margin"]');
  if(!panel)return;
  panel.open=true;
  const memo=panel.querySelector('.sc-memo70');
  if(memo&&kind!=='value')memo.open=true;
  const target=kind==='memo'?panel.querySelector('[data-k=assume-note]'):kind==='history'?panel.querySelector('.sc-history70'):panel.querySelector('summary');
  if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'center'});}
 }
 return h('div',{class:'sc-short70'},h('div',null,
  btn('co-charts','핵심 차트',()=>{const t=root.querySelector('[data-card=core] .sc-title');if(t){t.tabIndex=-1;t.focus({preventScroll:true});t.scrollIntoView({block:'center'});}}),
  btn('co-history','판단 이력',()=>jump('history')),btn('co-memo','메모',()=>jump('memo'))),
  btn('value-open',ram(fairSummary70()),()=>jump('value')));
}
function companyCard(r){
 const P=privSignedIn(),owner=!!(P&&privOnly()&&M.live),s=summary(r);
 return card('company',{label:r.display_name,cls:owner?'sc-owner-home70':''},
  h('div',{class:'sc-card-head sc-co-head'},h('h2',{class:'sc-title'},r.display_name),ex(),favButton(r)),
  owner?h('details',{class:'sc-business70'},h('summary',null,'사업 구조와 핵심 지표'),s[0],...axesBlock(r),slot('one-line','한 줄 사업 설명')):[s[0],...axesBlock(r),slot('one-line','한 줄 사업 설명')],
  ...(owner?[ownerSummary70(r,P),companyShortcuts70(),revenue70(r,finOf(r)),
   h('div',{class:'sc-actions70'},btn('co-tech','기술 지표',()=>tab('technical')),btn('co-pf','포트폴리오',()=>tab('portfolio')),btn('co-qgv','QGV 상세',()=>tab('qgv'))),
   h('details',null,h('summary',null,'순위와 운영 기준'),...s.slice(3),opCompanyBlock(r))]:s.slice(1)),
  P&&!owner?companyShortcuts70():null,
  owner?null:P?opCompanyBlock(r):reason(pz('가격, 등락과 차트는 비공개 구역에만 있습니다.','가격, 등락과 차트는 로그인 뒤 비공개 자료에서 봅니다.')),
  h('p',{class:'reason',dataset:{vSource:''}},M.live&&privOnly()?'V 출처: 비공개 공식 판 · '+vSource()+' · 가격 기준일 '+M.population.evaluation_day+baselineNote():M.live?'V 출처: 공식 게시본 · '+M.data.v_status.label+' · 가격 기준일 '+M.population.evaluation_day:'V 출처: 예시 자료'));
}
/* 기업 성격 두 축 · 꼬리표 (owner decisions 107 · 112–115 · 119; 위임 판단 4 · 7). The published part IS2ScopeParts.displayAxes reads
   the public classification file once (the part names the file; this bundle names no data file) and refuses it whole unless
   every row is the fixed shape. The file holds five fixed-word columns per company made from public filings: no price, rank
   or score, and nothing here feeds QGV. Drawn in the 시안 v47 shape and words (위임 판단 7 replaces 위임 판단 6's tag names):
   one axis pill, the tag pills, then per tag a folded 「… 기업을 볼 때 먼저 확인할 것」 list (the wording the owner approved in
   decision 107, v46). Shown on the company home in both zones, identical for every visitor; while the file is being read,
   when it is absent or refused, or for a company outside it, nothing is drawn (no guess, no placeholder). */
const AX_GROWTH={low:['낮음','3년 연평균 5% 미만'],medium:['중간','3년 연평균 5~10%'],high:['높음','3년 연평균 10% 이상']};
// Tags with a checklist, in the file's order; the other three are marks with a note.
const AX_TAG={fast_grower:'빠른 성장',stalwart:'꾸준한 성장',slow_grower:'느린 성장',cyclical:'경기 민감'};
const AX_GUIDE={'빠른 성장':['성장이 어디서 나오는지, 더 넓힐 자리가 남았는지','성장 속도에 비해 값이 과하지 않은지 (성장률과 배수를 함께)','빚에 기대지 않고 성장 자금을 대는지','매출 성장이 꺾이거나 재고가 쌓이면 다시 보기'],
 '꾸준한 성장':['이익이 해마다 고르게 늘었는지','지금 값이 이 기업의 과거 범위에서 어느 쪽인지','경기가 나빴던 해에 얼마나 버텼는지','크게 오른 뒤에는 기대 수익을 낮춰 잡기'],
 '느린 성장':['배당을 꾸준히 주고 늘려 왔는지','본업에서 번 현금으로 배당을 감당하는지','성장보다 안정과 배당이 보유 이유인지'],
 '경기 민감':['업황이 지금 사이클의 어디쯤인지 (재고, 가격, 가동률)','이익이 가장 좋을 때 값이 싸 보이는 착시','불황을 버틸 재무인지 (빚과 현금)','사이클이 꺾이는 신호가 보이면 다시 보기']};
const AX_WHY={SOURCE_UNAVAILABLE:'공시 재무 자료를 읽지 못함',REVENUE_CAGR_MISSING:'매출 3년 성장률을 계산할 자료가 없음',CYCLICAL_UNRESOLVED:'경기 민감 여부를 아직 정하지 못함'};
function askAxes(){
 if(AX.state!=='idle')return;
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.displayAxes;
 if(!Part||typeof Part.load!=='function'){AX={state:'failed',api:null};return;}
 AX={state:'loading',api:null};
 const done=(r)=>{AX=r&&r.state==='ready'&&typeof r.get==='function'?{state:'ready',api:r}:{state:'failed',api:null};if(AX.state==='ready'&&V.tab==='leaderboard'&&V.path.company!==null)render();};
 Part.load(W).then(done,()=>done(null));
}
function axesBlock(r){
 if(AX.state!=='ready')return[];
 const x=AX.api.get(r.company_id);
 if(!x)return[];
 const note=(s,k)=>h('p',{class:'reason sc-ax-note',dataset:{axNote:k}},s);
 const basis=h('p',{class:'reason',dataset:{axesBasis:''}},'공시 재무 기준 · 분류 기준일 '+AX.api.asOf.slice(0,10)+' · 확인 순서를 돕는 요령입니다 · 분류와 요령은 점수와 순위에 쓰지 않습니다');
 if(x.reasons.includes('SOURCE_UNAVAILABLE'))return[h('div',{class:'sc-axes',dataset:{axes:''}},h('p',{class:'sc-tags'},h('span',{class:'pill sc-ax-dim'},'분류 유보')),
  note('분류 유보 · '+AX_WHY.SOURCE_UNAVAILABLE+'. 유형이 붙지 않았다는 뜻이지 나쁘다는 뜻이 아닙니다.','held'),basis)];
 const axis='매출 성장 '+(x.growth?AX_GROWTH[x.growth][0]:'판단 불가')+' · '+(x.cycle==='cyclical'?'경기 민감':x.cycle==='not_cyclical'?'경기 민감 아님':'경기 민감 여부 미정');
 const tags=x.tags.filter(k=>AX_TAG[k]).map(k=>AX_TAG[k]),down=x.tags.includes('earnings_decline'),reit=x.tags.includes('reit_asset_review');
 const pills=[h('span',{class:'pill sc-ax-dim',dataset:{axAxis:(x.growth||'na')+'-'+(x.cycle||'na')}},axis),...tags.map(n=>h('span',{class:'pill',dataset:{axTag:n}},n)),
  down?h('span',{class:'pill',dataset:{axTag:'이익 감소'}},'이익 감소'):null,reit?h('span',{class:'pill sc-ax-dim',dataset:{axTag:'리츠'}},'리츠'):null,
  x.stale?h('span',{class:'pill sc-ax-dim',dataset:{axStale:''}},'지연 자료 기준'):null];
 const guides=tags.map(n=>h('details',{class:'sc-ax-guide',dataset:{axGuide:n}},h('summary',null,n+' 기업을 볼 때 먼저 확인할 것'),h('ul',null,...AX_GUIDE[n].map(s=>h('li',null,s)))));
 const notes=[
  x.growth?note('매출 성장 '+AX_GROWTH[x.growth][0]+' · '+AX_GROWTH[x.growth][1],'growth'):null,
  ...x.reasons.filter(k=>AX_WHY[k]).map(k=>note(AX_WHY[k],k)),
  tags.length>1?note('꼬리표가 둘이면 두 요령을 함께 봅니다. 꼬리표는 겹칠 수 있습니다.','two'):null,
  !tags.length&&!down&&!reit?note('꼬리표 없음 · 두 축의 자리만 적습니다. 나쁘다는 뜻이 아닙니다.','none'):null,
  down?note('「이익 감소」 꼬리표 · 주당이익 3년 연평균 성장률이 0보다 작은 기업입니다. 「회생 검토 후보」는 순이익 자료가 준비된 뒤 최근 적자 기준으로 따로 붙이며, 지금은 붙이지 않습니다.','down'):null,
  reit?note('리츠 · 자산 가치는 장부 금액과 다를 수 있어 공시에서 따로 확인합니다.','reit'):null,
  x.stale?note('지연 자료 기준 · 최신 연차 자료가 아직 없어 그 전 자료로 분류했습니다.','stale'):null];
 return[h('div',{class:'sc-axes',dataset:{axes:''}},h('p',{class:'sc-tags'},...pills),...guides,...notes,basis)];
}
function previewCard(){
 if(!V.preview)return h('p',{class:'reason sc-preview-none',dataset:{previewNone:''}},'순위표의 기업을 한 번 누르면 여기에 미리보기가 나옵니다 · 한 번 더 누르면 기업 화면으로 갑니다');
 const r=M.byId.get(V.preview);
 return card('preview',{label:'미리보기 · '+r.display_name},head(r.display_name),...facts(r),btn('preview-open','기업 화면으로',()=>openCompany(r.company_id),{class:'btn solid sc-btn'}));
}

/* ---------- QGV settings (§5.3) ---------- */
function setWeights(axis,value){
 const w=A.rebalance(V.my.weights,axis,value,V.my.locked);V.my.weights=w;V.my.preset=null;render();
}
// One role of 내 설정: −/+ by 5 (5..100) while it is on, 「끔」 leaves it out (0); the last role of an axis cannot be turned off.
function setRole(a,f,next){
 const row={...V.my.inner[a],[f]:Math.max(0,Math.min(100,next))};
 if(!Object.values(row).some(x=>x>0))return;
 V.my.inner={...V.my.inner,[a]:row};V.my.source='mine';render();
}
function roleList(a,w,mine){
 const inner=mine?V.my.inner:officialInner(),roles=Object.keys(QV.WEIGHTS[a]),sum=roles.reduce((t,f)=>t+inner[a][f],0)||1,on=roles.filter(f=>inner[a][f]>0).length;
 const changed=innerChanged(inner).includes(a);
 return h('details',{class:'sc-roles',dataset:{roles:a},open:!!V.rolesOpen&&V.rolesOpen[a],ontoggle:e=>{V.rolesOpen={...(V.rolesOpen||{}),[a]:e.target.open};}},
  h('summary',null,AXIS_NAME[a]+' · 역할 '+roles.length+'개'+(changed?' · 바꿈':'')),
  h('ul',{class:'sc-role-list'},...roles.map(f=>{const x=inner[a][f],off=x===0,name=FACTOR_KO[f]||f;
   return h('li',{dataset:{role:f,roleOff:off?'1':'0'}},h('b',null,name),' ',
    h('span',{dataset:{roleShare:''}},off?'끔 · 이 축 점수에서 빠짐':'축 안 '+fx(x/sum*100,0)+'% · 종합의 '+fx(w[a]*x/sum,1)+'%'),
    mine?h('span',{class:'sc-role-step'},
     h('button',{type:'button',class:'btn sc-step',dataset:{k:'rw-'+f+'-dn'},disabled:off||x<=5,'aria-label':name+' 비중 줄이기',onclick:()=>setRole(a,f,x-5)},'−'),
     h('button',{type:'button',class:'btn sc-step',dataset:{k:'rw-'+f+'-up'},disabled:off||x>=100,'aria-label':name+' 비중 늘리기',onclick:()=>setRole(a,f,x+5)},'+'),
     h('button',{type:'button',class:'btn sc-step',dataset:{k:'rw-'+f+'-on'},'aria-pressed':String(!off),disabled:!off&&on<=1,'aria-label':name+(off?' 다시 쓰기':' 빼기'),onclick:()=>setRole(a,f,off?QV.WEIGHTS[a][f]:0)},off?'끔':'사용')):null);})));
}
function qgvCard(){
 const mine=V.my.source==='mine',w=mine?V.my.weights:official();
 const presets=Object.entries(QV.PRESETS);
 const slider=(a)=>h('div',{class:'sc-slider',dataset:{axis:a}},
  h('label',{class:'sc-field'},h('b',{class:a.toLowerCase()+'-text'},AXIS_KO[a]+' 비중 '),h('output',{dataset:{weight:a}},w[a]+'%'),
   h('input',{type:'range',min:'0',max:'100',step:'1',value:String(w[a]),disabled:!mine||V.my.locked===a,dataset:{k:'w-'+a},'aria-label':AXIS_KO[a]+' 비중',onchange:e=>setWeights(a,e.target.value)})),
  h('label',{class:'sc-check'},h('input',{type:'checkbox',checked:V.my.locked===a,disabled:!mine,dataset:{k:'lock-'+a},onchange:e=>{V.my.locked=e.target.checked?a:null;render();}}),'고정'));
 const ap=V.my.applied,apRoles=innerChanged(V.my.appliedInner).length;
 return card('qgv',{label:'QGV 설정'},head('QGV 설정 · '+ST.title(M,V.path)),
  ap?h('p',{class:'mine sc-mine-on',dataset:{myApplied:''}},'내 설정 적용 중 · Q '+ap.Q+' · G '+ap.G+' · V '+ap.V+(apRoles?' · 역할 비중 바꾼 축 '+apRoles+'개':'')+' · 이 방문에만'):null,
  seg('설정 출처',null,segBtn('src-official','공식 기본값',!mine,()=>{V.my.source='official';render();}),segBtn('src-mine','내 설정',mine,()=>{V.my.source='mine';render();})),
  h('div',{class:'sc-sub'},h('p',{class:'sc-sub-title'},'묶음 (QGV 가중치 프리셋)'),
   h('div',{class:'sc-row'},...presets.map(([id,p])=>chip('preset-'+id,p.name,mine&&V.my.preset===id,()=>{V.my.source='mine';V.my.preset=id;V.my.weights={...p.weights};V.my.locked=null;render();})))),
  h('div',{class:'sc-sub'},h('p',{class:'sc-sub-title'},'축 비중 · 합계 ',h('b',{dataset:{weightSum:''}},String(A.AXES.reduce((t,a)=>t+w[a],0))+'%')),...A.AXES.map(slider)),
  // 시안 v47 「역할 5개와 지표」: each axis folds open to its five official roles (calc 23.1 QgvV2.WEIGHTS) with the role's share
  // inside the axis and of the whole total. In 내 설정 each role steps by 5 or is turned off (owner 12/13 「둘다해」).
  ...A.AXES.map(a=>roleList(a,w,mine)),
  h('p',{class:'reason',dataset:{rolesNote:''}},mine?'역할 비중은 −/+로 5씩 바꾸고 「사용」을 누르면 뺍니다 · 역할마다 쓰는 지표는 기업 유형에 따라 달라 기업의 QGV 상세에서 봅니다'
   :'역할 비중은 공식값입니다 · 내 설정을 고르면 바꿀 수 있습니다 · 역할마다 쓰는 지표는 기업 유형에 따라 달라 기업의 QGV 상세에서 봅니다'),
  h('label',{class:'sc-check'},h('input',{type:'checkbox',checked:true,disabled:true,dataset:{k:'gate'}}),M.live?'가치 함정 관문 (기본 켬) · 미리보기는 공식 게시본의 관문 결과를 그대로 씁니다 (Q 역할 비중을 바꿔도 다시 판정하지 않음)':'가치 함정 관문 (기본 켬) · 예시 자료에서는 관문을 계산하지 않습니다'),
  h('div',{class:'sc-row'},btn('my-apply','적용',()=>{V.my.applied={...V.my.weights};V.my.appliedInner=innerChanged(V.my.inner).length?Object.fromEntries(A.AXES.map(a=>[a,{...V.my.inner[a]}])):null;render();},{class:'btn solid sc-btn',disabled:!mine}),
   btn('my-reset','되돌리기',()=>{V.my={source:'official',preset:QV.DEFAULT_PRESET,weights:official(),inner:officialInner(),locked:null,applied:null,appliedInner:null};render();})),
  h('p',{class:'reason'},'내 설정은 비공식입니다 · 이 방문의 메모리에만 두고 저장하지 않습니다 · 여기서 바꾸면 모든 범위에 적용됩니다 · 순위표의 순위와 점수는 공식 값 그대로이고 끝 열만 내 설정 순위입니다'));
}
/* 전후 비교 (시안 v47; owner 12/13 「둘다해」): 공식 → 내 설정 for the companies of this scope, before 「적용」. On the official
   publication the preview follows the official total rule, so the official settings move no rank. Never stored. */
function cmpCard(){
 const sc=scope(),rows=rowsOf(sc),mine=V.my.source==='mine',title='전후 비교 · 공식 아님';
 if(!mine)return card('qgv-compare',{label:title},head(title),h('p',{class:'reason'},'공식 기본값을 보고 있습니다 · 내 설정을 고르면 공식과 견줍니다'));
 const cmp=A.compare(rows,V.my.weights,ST.rankColumn(sc)||'rank_market',previewOpt(V.my.inner));
 const rk=(x)=>x===null||x===undefined?'순위 없음':x+'위';
 return card('qgv-compare',{label:title},head(title),
  h('div',{class:'tbl-wrap'},h('table',{class:'tbl sc-compare',dataset:{compare:''}},h('caption',null,'적용 전후 비교 · 이 범위 기업 '+cmp.members+'개'),
   h('thead',null,h('tr',null,h('th',{scope:'col'},'항목'),h('th',{scope:'col'},'공식'),h('th',{scope:'col',class:'sc-my'},'내 설정'))),
   h('tbody',null,
    h('tr',null,h('th',{scope:'row'},'종합 중앙값'),h('td',null,val(cmp.official.median)),h('td',{class:'sc-my'},val(cmp.preview.median))),
    h('tr',null,h('th',{scope:'row'},'산출 가능 수'),h('td',null,String(cmp.official.valid)),h('td',{class:'sc-my'},String(cmp.preview.valid))),
    h('tr',null,h('th',{scope:'row'},'순위가 바뀌는 기업'),h('td',{colspan:'2',dataset:{changed:''}},cmp.changed+'개 / '+cmp.members+'개'))))),
  cmp.movers.length?h('div',{class:'sc-sub'},h('p',{class:'sc-sub-title'},'가장 많이 움직이는 기업 (이 범위 안 순위)'),
   h('ol',{class:'sc-movers',dataset:{movers:''}},...cmp.movers.slice(0,3).map(x=>h('li',{dataset:{mover:x.id}},h('span',null,M.byId.get(x.id).display_name),' ',h('span',{class:'num'},rk(x.from)+' → ',h('b',null,rk(x.to)))))))
   :h('p',{class:'reason',dataset:{movers:'0'}},'아직 바뀐 순위가 없습니다 · 막대나 역할 비중을 바꿔 보세요'),
  h('p',{class:'reason'},M.live?'미리보기는 공식 계산 규칙(기업 유형 가중 · 빠진 축 재배분 · 관문 결과)을 따릅니다 · 공식 설정 그대로면 공식 순위와 같습니다 · 내 설정 순위는 공식 순위가 아닙니다'
   :'예시 자료는 세 축 점수를 비중대로 더한 값으로 견줍니다 · 내 설정 순위는 공식 순위가 아닙니다'));
}
function qgvCompanyLine(r){
 const ap=V.my.applied,live=A.hasRowWeights(r);
 if(live)return card('qgv',{label:'QGV 설정'},head('QGV 설정 · '+r.display_name),
  h('p',{dataset:{calc:''}},'공식 종합 ',val(r.total,'공식 종합 없음'),ap?[' · 내 설정 미리보기 ',h('b',{class:'mine'},val(A.previewTotal(r,ap,previewOpt(V.my.appliedInner)),'계산할 수 없음'))]:null),
  reason('설정은 범위 화면에서 바꿉니다 · 공식 종합이 어디서 나왔는지는 아래 「점수 분해」에 있습니다.'));
 const w=ap||official(),t=A.previewTotal(r,w,previewOpt(V.my.appliedInner));
 return card('qgv',{label:'QGV 설정'},head('QGV 설정 · '+r.display_name),
  h('p',{dataset:{calc:''}},'종합(미리보기) = Q × '+w.Q+'% + G × '+w.G+'% + V × '+w.V+'% = ',val(t,'축 점수가 비어 계산할 수 없음')),
  reason('설정은 범위 화면에서 바꿉니다.'));
}
/* 점수 분해 (owner 12/13 「둘다해」): where this company's official total comes from, from the published row only — each axis's
   score × its real share (the company-type adjusted weight over the axes that entered the total) and, folded, each role's score ×
   its share inside the axis. The bar is drawn on the 0~100 scale, so its length is the total. Nothing here changes a score. */
function decompCard(r){
 const title='점수 분해 · 공식';
 if(!M.live)return card('qgv-decomp',{label:title},head(title),reason('예시 자료에는 분해 정보가 없습니다.'));
 const d=A.decompose(r,QV.WEIGHTS);
 if(!d)return card('qgv-decomp',{label:title},head(title),h('p',{class:'pending',dataset:{decomp:'none'}},'이 기업은 축 비중 정보가 게시되지 않아 나눌 수 없습니다.'));
 if(d.total===null)return card('qgv-decomp',{label:title},head(title),h('p',{class:'pending',dataset:{decomp:'na'}},'공식 종합이 없어 나눌 수 없습니다'+(r.reason_total?' ('+r.reason_total+')':'')));
 const W=300,H=16,inn=d.axes.filter(x=>x.state==='in');let at=0;
 const bar=h('svg:svg',{class:'sc-dec-bar',viewBox:'0 0 '+W+' '+H,width:'100%',height:String(H),role:'img','aria-label':'종합 '+fx(d.total,1)+'점 중 '+inn.map(x=>x.axis+' '+fx(x.contribution,1)+'점').join(' · ')},
  h('svg:rect',{class:'sc-dec-track',x:'0',y:'0',width:String(W),height:String(H),rx:'4'}),
  ...inn.map(x=>{const wd=Math.max(0,x.contribution/100*W),el=h('svg:rect',{class:'sc-dec-'+x.axis.toLowerCase(),x:String(at),y:'0',width:String(Math.max(0,wd-2)),height:String(H),rx:'3'});at+=wd;return el;}));
 const line=(x)=>h('li',{dataset:{dec:x.axis,decState:x.state}},h('b',{class:x.axis.toLowerCase()+'-text'},AXIS_NAME[x.axis]),' ',
  x.state==='in'?['점수 '+fx(x.score,1)+' × 비중 '+fx(x.share,1)+'% = ',h('b',null,fx(x.contribution,1)+'점')]
  :x.state==='gate'?'점수 '+fx(x.score,1)+' · 가치 함정 관문으로 종합에서 빠짐':'점수 없음 · 종합에서 빠짐 (나머지 축으로 비중이 나뉨)');
 const roles=(x)=>h('details',{class:'sc-roles',dataset:{decRoles:x.axis}},h('summary',null,AXIS_NAME[x.axis]+' 점수 '+(x.score===null?'없음':fx(x.score,1))+' · 역할별'),
  h('ul',{class:'sc-role-list'},...x.roles.map(o=>h('li',{dataset:{decRole:o.id}},h('b',null,FACTOR_KO[o.id]||o.id),' ',
   o.score===null?'점수 없음 · 비중은 나머지 역할로 나뉨':'점수 '+fx(o.score,1)+' × 축 안 '+fx(o.share,1)+'% = '+fx(o.contribution,1)+'점'))));
 return card('qgv-decomp',{label:title},head(title),
  h('p',{class:'sc-dec-total',dataset:{decTotal:'',decCompany:r.company_id}},'공식 종합 ',h('b',null,fx(d.total,1)+'점'),' = '+inn.map(x=>x.axis+' '+fx(x.contribution,1)).join(' + ')),
  bar,
  h('ul',{class:'sc-dec-list'},...d.axes.map(line)),
  ...d.axes.map(roles),
  reason('공식 게시본 값으로 나눴습니다 · 축 비중은 기업 유형 가중이 반영된 이 기업의 실제 비중입니다 · 소수 첫째 자리에서 반올림해 합이 조금 다를 수 있습니다 · 내 설정은 여기 반영되지 않습니다'));
}

/* ---------- 기업 QGV 상세: 원지표 전부 (owner 12/6; Codex part C qgv-detail, read through S.live.loadDetail) ----------
   The list shows every raw metric the part returns for this company's factors (official inputs, reference values, the valuation
   inputs and the seven multiples), each with its value or the reason it has none. 「상세」 opens the three comparison groups of
   that metric (운영 시장, 섹터, 하위 산업): valid count, median, mean and a small distribution with this company marked. Scores
   are the publication's; nothing is recomputed here and nothing reaches a score. The file is asked for once, when this card is
   first shown. */
const METRIC_KO={roic:'투하자본이익률(ROIC)',gross_profit_to_assets:'매출총이익 ÷ 자산',moat_proxy:'해자 대리값',accruals_to_assets:'발생액 ÷ 자산',fcf_to_net_income:'FCF ÷ 순이익',
 net_debt_to_ebitda:'순부채 ÷ EBITDA',interest_coverage:'이자보상배율',dilution_3y:'3년 주식 수 증가',incremental_roic_5y:'5년 증분 ROIC',eps_cagr_3y:'EPS 3년 연평균 성장',
 fcf_per_share_cagr_3y:'주당 FCF 3년 연평균 성장',incremental_roic_3y:'3년 증분 ROIC',revenue_cagr_3y:'매출 3년 연평균 성장',revenue_positive_growth_share:'매출이 늘어난 해의 비율',
 revenue_growth_volatility:'매출 성장 변동성',revenue_acceleration:'최근 매출 가속',roe:'자기자본이익률(ROE)',roa:'총자산이익률(ROA)',net_interest_income_to_assets:'순이자이익 ÷ 자산',
 equity_to_assets:'자본 ÷ 자산',incremental_roe_5y:'5년 증분 ROE',book_value_per_share_cagr_3y:'주당 장부가 3년 연평균 성장',incremental_roe_3y:'3년 증분 ROE',
 roic_avg_3y:'ROIC 3년 평균',ebit_estimated_years:'EBIT를 추정해 쓴 연수',ebit_estimated_fiscal_years:'EBIT를 추정해 쓴 회계연도',moat_return_mean_5y:'수익률 5년 평균',
 moat_return_std_5y:'수익률 5년 표준편차',moat_return_years:'수익률 계산에 쓴 연수',operating_margin_std_5y_pp:'영업이익률 5년 변동',revenue_growth_std_5y:'매출 성장 5년 표준편차',
 revenue_ttm_growth:'최근 12개월 매출 성장',ebit_yield:'EBIT 수익률',fcf_yield:'FCF 수익률',own_history:'자기 과거 대비 위치',
 gap:'기대 격차',implied_growth:'주가에 담긴 성장률',realized_growth:'실제 성장률',per:'PER',ev_ebitda:'EV/EBITDA',peg:'PEG',p_fcf:'P/FCF',pbr:'PBR',psr:'PSR',dividend_yield:'배당수익률'};
const PERIOD_KO={LATEST_FISCAL_YEAR:'최근 회계연도',['3_FISCAL_YEARS']:'3개 회계연도',['5_FISCAL_YEARS']:'5개 회계연도',LAST_6_FISCAL_YEARS:'최근 6개 회계연도',TTM_YOY:'최근 12개월, 전년 대비',
 TTM_YOY_MINUS_3Y_CAGR:'최근 12개월 성장 − 3년 연평균',VALUATION_AS_OF:'평가 기준일',FISCAL_PERIODS_WITH_MATCHED_MONTH_CLOSE:'회계 기간별 월말 종가 기준'};
const ROLE_KO={FACTOR_INPUT:'공식 입력',DESCRIPTOR:'참고',VALUATION_INPUT:'평가 입력',PERSONAL_MULTIPLE:'멀티플'};
const DETAIL_WHY={METRIC_MISSING:'값 없음',NOT_APPLICABLE_PROFILE:'이 회계 유형에는 해당 없음',RAW_NOT_PUBLIC:'가격에서 나온 값 · 비공개 구역 전용',PUBLIC_MULTIPLE_NOT_PUBLISHED:'공개 가격 출처 미승인 · 비공개 구역 전용',
 SOURCE_NOT_PUBLISHED:'원지표 파일 게시 전',SOURCE_UNAVAILABLE:'원지표 파일을 읽지 못함',SOURCE_VERSION_DIFFERS:'점수를 낸 판의 원지표 파일이 아직 게시되지 않음 · 다음 공식 게시부터 보임',SOURCE_IDENTITY_DIFFERS:'원지표 파일의 기업 식별이 게시본과 다름',
 NOT_AVAILABLE:'이 기업은 원지표 없음',WITHDRAWN:'이 기업의 원지표는 사용 중단',STALE:'원지표가 오래됨',CLASSIFICATION_MISSING:'공개 분류 게시 전',FEWER_THAN_5_VALID:'유효 5곳 미만이라 통계를 내지 않음',
 NON_NUMERIC_METADATA:'숫자가 아닌 참고 정보',PERSONAL_ONLY:'개인 표시 전용 · 공식 점수 없음',SUBMETRIC_SCORE_NOT_PUBLISHED:'원지표별 점수는 게시 전'};
// A name the part supplies wins; an id this dictionary does not hold is shown as its own words (one SEC metric id reads like a
// private price column to the artifact guard, so its name is not written here: the part is asked to carry the names, #437).
const metricName=(m)=>typeof m.label==='string'&&m.label?m.label:METRIC_KO[m.id]||String(m.id).replace(/_/g,' ');
// P2 (비공개 전용): no 비공개 구역 to point to; the same reasons say 로그인 뒤 비공개 자료 instead.
const detailWhy=(code)=>{const t=DETAIL_WHY[code];return t?pz(t,t.replace('비공개 구역 전용','로그인 뒤 비공개 자료 전용')):('사유 '+code);};
// Display only: the part's raw value in its own unit (a ratio is shown as a percentage; nothing is recomputed).
function metricText(m,v){
 if(Array.isArray(v))return v.length?v.join(', '):'없음';
 const f=(x,d)=>Number(x).toFixed(d);
 switch(m.unit){
  case'MULTIPLE':return f(v,1)+'배';case'COUNT':return f(v,0);case'PERCENT':return f(v,1)+'%';case'PERCENTAGE_POINTS':return f(v,1)+'%p';
  case'PERCENTILE_0_100':return f(v,0)+' / 100';case'FISCAL_YEARS':return String(v);default:return f(v*100,1)+'%';
 }
}
function askDetail(){
 if(DETAIL.state!=='idle'||!M.live)return;
 DETAIL={state:'loading',reason:null,api:null};
 const done=(r)=>{DETAIL=r&&r.ok?{state:'ready',reason:null,api:r.api}:{state:'failed',reason:r&&r.reason?r.reason:'DETAIL_UNAVAILABLE',api:null};if(V.tab==='qgv'&&V.path.company!==null)render();};
 const parts=W.IS2ScopeParts;
 S.live.loadDetail({Part:parts&&parts.qgvDetail,QgvOfficial:W.QgvOfficial,SecQgv2:W.SecQgv2,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
const DETAIL_BINS=16;
function detailGroups(r,factorId,m){
 const d=DETAIL.api.detail(r.company_id,factorId,m.id);
 if(!d||d.state!=='IN_SCOPE')return[reason('비교 자료를 만들 수 없습니다 ('+(d&&d.state||'UNAVAILABLE')+')')];
 const GROUP_KO={market:'시장',sector:'섹터',industry:'하위 산업'};
 return['market','sector','industry'].map(k=>{
  const g=d.groups[k],title=h('p',{class:'sc-qd-gname'},h('b',null,GROUP_KO[k]),g.name?' '+g.name:'');
  if(g.reason)return h('div',{class:'sc-qd-group',dataset:{detailGroup:k,groupState:g.reason}},title,h('p',{class:'reason'},detailWhy(g.reason)+(g.validCount!==null?' · 유효 '+g.validCount+' / 구성 '+g.memberCount:'')));
  const vals=g.members.map(x=>x.value).filter(Number.isFinite),lo=Math.min(...vals),hi=Math.max(...vals),bin=v=>hi===lo?0:Math.min(DETAIL_BINS-1,Math.floor((v-lo)/(hi-lo)*DETAIL_BINS));
  const count=Array(DETAIL_BINS).fill(0);vals.forEach(v=>count[bin(v)]++);const top=Math.max(...count),mine=Number.isFinite(d.metric.value)?bin(d.metric.value):-1;
  return h('div',{class:'sc-qd-group',dataset:{detailGroup:k,groupState:'OK'}},title,
   h('div',{class:'sc-qd-hist',role:'img','aria-label':GROUP_KO[k]+' 분포 · 유효 '+g.validCount+'곳'+(mine>=0?' · 이 기업은 '+DETAIL_BINS+'칸 중 '+(mine+1)+'번째 칸':'')},
    ...count.map((n,i)=>h('i',{class:i===mine?'me':'',style:{height:(n?Math.max(8,Math.round(n/top*100)):2)+'%'}}))),
   h('p',{class:'sc-qd-ends'},h('span',null,metricText(m,lo)),h('span',null,metricText(m,hi))),
   h('dl',{class:'sc-qd-stat'},h('dt',null,'중앙값'),h('dd',{dataset:{stat:'median'}},metricText(m,g.median)),h('dt',null,'평균'),h('dd',{dataset:{stat:'mean'}},metricText(m,g.mean)),
    h('dt',null,'유효 / 구성'),h('dd',{dataset:{stat:'count'}},g.validCount+' / '+g.memberCount)));
 });
}
/* 개인 V · 배수 in the private zone (hookup section valuation_rows, contract 5.3): the price-derived rows of the QGV detail
   (valuation inputs and multiples) take their value from the private snapshot through the detail part's own privateDetail,
   which checks the boundary, the publication this screen shows and the price day before it answers. Official scores and
   ranks are untouched. Every private number is the text of a [data-ram-price] element; nothing derived from it goes into an
   attribute (no bar heights, no aria text with counts). null = this row is not a private row here. */
function privMetric(r,factorId,m){
 if(m.role!=='PERSONAL_MULTIPLE'&&m.role!=='VALUATION_INPUT')return null;
 const P=privSignedIn();if(!P)return null;
 let res=null;try{res=P.peek('valuation_rows');}catch(_){res=null;}
 if(!res||(res.state!=='AVAILABLE'&&res.state!=='STALE')){const kept=PV.results.valuation_rows;return{state:'WAIT',reason:res&&res.reason?res.reason:kept&&kept.reason?kept.reason:kept&&kept.state==='LOADING'?'LOADING':'NOT_READ'};}
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.qgvDetail;
 if(!Part||typeof Part.privateDetail!=='function')return{state:'WAIT',reason:'DETAIL_READER_MISSING'};
 const snap=res.value,pub=M.data&&M.data.source&&typeof M.data.source.publication_id==='string'?M.data.source.publication_id:null;
 let d=null;try{d=Part.privateDetail(snap,{boundary:P.boundary,publicationId:pub,priceDay:snap.priceDay,cutoff:snap.cutoff},r.company_id,factorId,m.id);}catch(_){d=null;}
 return d&&typeof d.state==='string'?{...d,stale:res.state==='STALE',asOf:res.asOf}:{state:'PRIVATE_SOURCE_UNAVAILABLE'};
}
const PRIV_DETAIL_WHY={PRIVATE_SOURCE_UNAVAILABLE:'비공개 자료가 지금 게시본과 다른 판이거나 받아들일 수 없습니다',OUTSIDE_SCOPE:'비공개 자료에 이 기업이 없습니다',UNKNOWN_METRIC:'비공개 자료에 없는 지표입니다'};
const privDetailWhy=(pd)=>pd.state==='WAIT'?(pd.reason==='LOADING'?'비공개 자료를 읽는 중':'비공개 자료를 읽지 못했습니다 · '+(privWhy(pd.reason)||pd.reason)):PRIV_DETAIL_WHY[pd.state]||('사유 '+pd.state);
const ram=(text)=>h('span',{dataset:{ramPrice:''}},text);
/* 상세 of a private row: always the same three elements with the same attributes, whatever the private input is; only the
   text differs (the statistics in one sentence, why a group cannot be compared, or that there is no value to compare). So no
   element, class or attribute tells whether a value exists or how many valid values a group has. */
function privGroups(m,pd){
 const GROUP_KO={market:'시장',sector:'섹터',industry:'하위 산업'},ok=!!pd&&pd.state==='IN_SCOPE'&&pd.metric&&Number.isFinite(pd.metric.value);
 return['market','sector','industry'].map(k=>{
  const g=ok?pd.groups[k]:null;let text;
  if(!g)text=GROUP_KO[k]+' · 값이 없어 비교할 수 없습니다';
  else if(g.reason)text=GROUP_KO[k]+(g.name?' '+g.name:'')+' · '+detailWhy(g.reason);
  else{const vals=g.members.map(x=>x.value).filter(Number.isFinite);
   text=GROUP_KO[k]+(g.name?' '+g.name:'')+' · 중앙값 '+metricText(m,g.median)+' · 평균 '+metricText(m,g.mean)+' · 가장 낮음 ~ 높음 '+metricText(m,Math.min(...vals))+' ~ '+metricText(m,Math.max(...vals))+' · 유효 '+g.validCount+' / 구성 '+g.memberCount;}
  return h('p',{class:'sc-qd-group sc-priv-group',dataset:{detailGroup:k}},ram(text));
 });
}
/* 개인 V (hookup contract 5.3, valuation_rows.personal): the producer computes one result per choice of slot and multiple
   (seven choices) and the screen picks the one the owner chose. The choice is this visit's memory and is not stored. The seven
   buttons are fixed here (never made from the private file), so nothing of the document depends on the private input; the
   answer is one [data-ram-price] sentence, the same element whatever it says. It is the owner's setting, not the official V:
   official scores, ranks and gates are untouched and nothing here reaches them. */
const PERSONAL_V=[['earnings:per','이익 · PER'],['earnings:ev_ebitda','이익 · EV/EBITDA'],['earnings:peg','이익 · PEG'],['cash_flow:p_fcf','현금흐름 · P/FCF'],
 ['industry_value:pbr','산업 가치 · PBR'],['industry_value:psr','산업 가치 · PSR'],['shareholder_return:dividend_yield','주주 환원 · 배당수익률']];
const PERSONAL_WHY={LOSS:'적자라 이 배수를 쓸 수 없음',NONPOSITIVE_FUNDAMENTAL:'분모가 0 이하(적자 등)라 이 배수를 쓸 수 없음',NONPOSITIVE_EPS_OR_GROWTH:'EPS나 성장률이 0 이하라 PEG를 쓸 수 없음',ZERO_FUNDAMENTAL:'분모가 0이라 계산할 수 없음',
 INPUT_MISSING:'입력이 비어 있음',INSUFFICIENT_COHORT:'비교군의 유효 기업이 모자람',INDUSTRY_MISSING:'하위 산업이 정해지지 않아 비교군이 없음',NEGATIVE_DIVIDEND:'배당 값이 음수라 쓸 수 없음'};
function personalText(r){
 const P=privSignedIn();if(!P)return null;
 let res=null;try{res=P.peek('valuation_rows');}catch(_){res=null;}
 if(!res||(res.state!=='AVAILABLE'&&res.state!=='STALE')){const kept=PV.results.valuation_rows,why=res&&res.reason?res.reason:kept&&kept.reason?kept.reason:null;
  return kept&&kept.state==='LOADING'&&!why?'비공개 자료를 읽는 중':'개인 V를 읽지 못했습니다'+(why?' · '+(privWhy(why)||why):'');}
 const snap=res.value,pub=M.data&&M.data.source&&typeof M.data.source.publication_id==='string'?M.data.source.publication_id:null;
 if(!snap||snap.boundary!==P.boundary||pub===null||snap.publicationId!==pub)return'NA · '+PRIV_DETAIL_WHY.PRIVATE_SOURCE_UNAVAILABLE;
 const own=(o,k)=>!!o&&typeof o==='object'&&Object.prototype.hasOwnProperty.call(o,k);
 const sel=own(snap.personal,V.myV)?snap.personal[V.myV]:null;
 if(!sel||sel.official!==false||!sel.rows)return'NA · 이 조합은 비공개 자료에 아직 없습니다';
 if(!own(sel.rows,r.company_id))return'NA · '+PRIV_DETAIL_WHY.OUTSIDE_SCOPE;
 const x=sel.rows[r.company_id],late=res.state==='STALE'?' · 갱신 지연':'',day=' · 가격 기준일 '+snap.priceDay+baselineBeside();
 const loss=Number.isInteger(x.loss_years_5fy)?' · 최근 5개 회계연도 적자 '+x.loss_years_5fy+'회':'';
 // The two results stand apart: the total can exist while this V has none (the producer weighs the axes that are available).
 const total=Number.isFinite(x.personal_total)?' · 개인 종합 '+val1(x.personal_total):' · 개인 종합 NA',gate=x.gate===true?' · 가치 함정 관문 걸림':'';
 if(!Number.isFinite(x.personal_v))return'개인 V NA · '+(PERSONAL_WHY[x.reason]||'사유 코드 '+(x.reason||'없음'))+total+loss+gate+day+late;
 const ind=(snap.rows||[]).map(w=>w&&w.industry).find(i=>i&&i.id===x.cohort),cohort=x.cohort==='operating'?'운영 시장':ind&&ind.name?'하위 산업 '+ind.name:'비교군 '+x.cohort;
 return'개인 V '+val1(x.personal_v)+(Number.isFinite(x.percentile)?' · 백분위 '+val1(x.percentile):'')+' · '+cohort+(Number.isInteger(x.valid_issuers)?' (유효 '+x.valid_issuers+')':'')+total+loss+gate+day+late;
}
const val1=(n)=>String(Math.round(n*10)/10);
function personalCard(r){
 if(!privSignedIn())return null;
 const title='개인 V 지표 · 내 설정 · 공식 아님';
 return card('personal-v',{label:title},privHead(title+(r?' · '+r.display_name:''),'개인 V'),
  h('div',{class:'sc-row',dataset:{personalPick:''}},...PERSONAL_V.map(([k,ko])=>chip('myv-'+k.replace(/[:_]/g,'-'),ko,V.myV===k,()=>{V.myV=k;render();}))),
  r?h('p',{class:'sc-priv-personal',dataset:{privPersonal:''}},ram(personalText(r))):null,
  h('p',{class:'reason'},'내가 고른 가치 지표로 본 값입니다 · 공식 V, 공식 순위와 관문은 그대로이고 여기 값은 어디에도 반영되지 않습니다 · 고른 지표는 이 방문의 메모리에만 둡니다'
   +(r?'':' · 값은 기업을 열면 QGV 탭에 나옵니다')));
}
function qgvDetailCard(r){
 const title='QGV 상세 · 원지표';
 if(!M.live)return card('qgv-detail',{label:title},head(title),reason('예시 자료에는 원지표가 없습니다.'));
 if(DETAIL.state==='idle')askDetail();
 if(DETAIL.state==='loading')return card('qgv-detail',{label:title},head(title),h('p',{class:'pending',dataset:{detailState:'loading'}},'원지표를 읽는 중'));
 if(DETAIL.state==='failed')return card('qgv-detail',{label:title},head(title),h('p',{class:'pending',dataset:{detailState:'failed',detailReason:DETAIL.reason}},'원지표를 읽지 못했습니다 ('+DETAIL.reason+')'),
  btn('detail-retry','다시 읽기',()=>{DETAIL={state:'idle',reason:null,api:null};render();}));
 const inv=DETAIL.api.inventory(r.company_id);
 if(!inv||inv.state!=='IN_SCOPE')return card('qgv-detail',{label:title},head(title),h('p',{class:'pending',dataset:{detailState:'outside'}},'이 기업은 공식 게시본의 운영 범위 밖입니다.'));
 const FO=Object.keys(FACTOR_KO),order=id=>FO.includes(id)?FO.indexOf(id):FO.length;
 const axisOf=id=>id==='shareholder_return'?'v':id[0],AX_KO={q:'Q 품질',g:'G 성장',v:'V 가치'};
 let shown=0,privRows=0,unpub=0,unwhy=null;// one file supplies every raw metric, so its failure has one reason
 const factorBlock=(f)=>{
  const items=f.options.filter(m=>m.applicable||m.role==='PERSONAL_MULTIPLE');shown+=items.length;
  return h('div',{class:'sc-qd-factor',dataset:{detailFactor:f.id}},
   h('p',{class:'sc-qd-fhead'},h('b',null,FACTOR_KO[f.id]||(f.id==='shareholder_return'?'주주 환원':f.id)),h('span',{class:'sc-qd-score'},f.score===null||f.score===undefined?na(f.reason?detailWhy(f.reason):'점수 없음'):['점수 ',h('b',null,num(f.score))])),
   ...items.map(m=>{
    if(/^SOURCE_/.test(m.reason||'')&&(m.value===null||m.value===undefined)){unpub++;unwhy=m.reason;}
    const pd=privMetric(r,f.id,m),pv=pd&&pd.state==='IN_SCOPE'?pd.metric:null;if(pd)privRows++;
    const id=f.id+'|'+m.id,open=V.detailOpen===id,has=pd?!!pv&&pv.value!==null:m.value!==null&&m.value!==undefined,numeric=has&&Number.isFinite(pd?pv.value:m.value);
    return h('div',{class:'sc-qd-row'+(m.officialInput?' use':''),dataset:{detailMetric:m.id,metricRole:m.role}},
     h('span',{class:'sc-qd-name'},metricName(m),' ',h('span',{class:'sc-tag'+(m.officialInput?' on':'')},m.officialInput?'공식 입력':ROLE_KO[m.role]||m.role),h('small',null,PERIOD_KO[m.period]||m.period)),
     // A private row is one element with the same attributes whether it holds a value or not (in the snapshot or not, refused
     // or not, a value or none are all judged from private input): only its text differs.
     h('span',{class:'sc-qd-val',dataset:pd?{privDetail:''}:{}},pd?h('b',{dataset:{ramPrice:''}},has?metricText(m,pv.value):'NA · '+(pv?detailWhy(pv.reason||'METRIC_MISSING'):privDetailWhy(pd)))
      :has?h('b',null,metricText(m,m.value)):na(detailWhy(m.reason||'METRIC_MISSING'))),
     h('button',{type:'button',class:'btn sc-btn sc-qd-more',dataset:{k:'qd-'+id},'aria-expanded':String(open),disabled:pd?false:!numeric,title:pd||numeric?'':'값이 없어 비교할 수 없습니다',
      onclick:()=>{V.detailOpen=open?null:id;render();}},open?'접기':'상세'),
     // A private row's 상세 is always pressable (a disabled state would say in an attribute whether a private value exists).
     open&&(pd||numeric)?h('div',{class:'sc-qd-detail',dataset:{detailOpen:id}},...(pd?privGroups(m,pd):detailGroups(r,f.id,m))):null);
   }));
 };
 const blocks=['q','g','v'].map(a=>h('div',{class:'sc-qd-axis',dataset:{detailAxis:a}},h('h3',{class:'sc-qd-ax'},AX_KO[a]),...inv.factors.filter(f=>axisOf(f.id)===a).sort((x,y)=>order(x.id)-order(y.id)).map(factorBlock)));
 return card('qgv-detail',{label:title},head(title),
  h('p',{class:'reason',dataset:{detailCount:String(shown)}},'원지표 '+shown+'개 · 점수는 공식 게시본 값이고, 원지표는 SEC 재무 자료에서 읽은 값입니다 · 「상세」를 누르면 시장·섹터·하위 산업의 분포, 중앙값, 평균이 나옵니다'),
  unpub?h('p',{class:'pending',dataset:{detailUnpublished:String(unpub)}},'재무 원지표 '+unpub+'줄 NA · 이유: '+detailWhy(unwhy)+' · 점수는 공식 값 그대로입니다'):null,
  ...blocks,
  privRows?h('p',{class:'reason',dataset:{privDetailNote:''}},'V의 평가 입력과 멀티플 '+privRows+'줄은 비공개 자료에서 읽은 값입니다 · 이 화면의 메모리에만 있고 새로 고치면 사라집니다 · 공식 점수와 순위는 바뀌지 않습니다')
  :reason(pz('V의 평가 입력과 멀티플은 가격에서 나온 값이라 공개 구역에는 없습니다 · 섹터와 하위 산업 비교는 공개 분류가 게시되면 나옵니다 · 여기 값은 QGV 점수를 바꾸지 않습니다',
   'V의 평가 입력과 멀티플은 아직 읽지 않았습니다 · 여기 값은 QGV 점수를 바꾸지 않습니다')));
}

/* ---------- screens ---------- */
/* ---------- company home (spec v7 §2.4, owner 12/5): summary card → the other four analyses → 기업 더 알기 → peer table.
   Nothing here is requested or computed: each analysis card says where its values come from and opens that tab with the
   company kept. The AI 정리 slots stay 「준비 중」 until the scheduled extraction exists (§9.3). */
const AI=()=>h('span',{class:'sc-ai'},'AI 정리');
const slot=(k,text)=>h('p',{class:'sc-slot',dataset:{aiSlot:k}},AI(),' '+text+' · 준비 중');
/* One-line summaries on the company home (시안): the readers' own values, read once per visit when a company home is first
   opened on the real data (the same two reads the 매크로 and 뉴스·공시 tabs make; never a second time). */
function macroBrief(){
 if(!M.live)return'경고등과 근거는 매크로 탭에서 봅니다 · 연결 전';
 if(LIGHTS.state==='ready'){const v=LIGHTS.value,ML=W.MacroLights,pub=ML&&ML.PUBLIC_LIGHTS?ML.PUBLIC_LIGHTS:['employment','inflation','curve'];
  const avail=pub.filter(x=>v.lights[x]&&v.lights[x].lit!==null&&v.lights[x].lit!==undefined).length,lit=pub.filter(x=>v.lights[x]&&v.lights[x].lit===true).length;
  return'공개 경고등 '+(v.available_count>0&&LIGHT_STATE[v.state]?LIGHT_STATE[v.state]:'확인 불가')+' · 켜짐 '+lit+' / 확인 '+avail+' (시장 전체 · 이 기업만의 값이 아님)';}
 return LIGHTS.state==='failed'?'경고등을 읽지 못했습니다 · 매크로 탭에서 다시 읽기':'경고등을 읽는 중입니다';
}
function newsBrief(){
 if(!M.live)return'공시와 뉴스는 뉴스 탭에서 봅니다 · 연결 전';
 if(NEWS.state==='failed')return'공시와 뉴스를 읽지 못했습니다 · 뉴스 탭에서 다시 읽기';
 if(NEWS.state!=='ready')return'공시와 뉴스를 읽는 중입니다';
 const D=W.SecDisclosures,N=W.NewsSignals,sec=NEWS.sec,news=NEWS.news,c=M.byId.get(V.path.company);
 const byCik=new Map(Object.entries(D&&D.CIKS?D.CIKS:{}).map(([id,cik])=>[cik,id])),key=S.live.newsKey(c.company_id,(M.data.ciks||{})[c.company_id]||null,byCik);
 const got=(src)=>!!src&&!!src[key]&&src[key].acquired_at!==null&&src[key].acquired_at!==undefined;
 // The same three-way rule as the 뉴스·공시 card: a count only where the file was read and this company was collected.
 const sD=!sec?'unread':!Object.hasOwn(sec.companies,key)?'outside':got(sec.companies)?'known':'pending';
 const inN=news&&(Object.hasOwn(news.sources.GDELT||{},key)||Object.hasOwn(news.sources.IR||{},key));
 const sN=!news?'unread':!inN?'outside':got(news.sources.GDELT)||got(news.sources.IR)?'known':'pending';
 if(sD==='outside'&&sN==='outside'){
  // Outside the 19-company news set, but the operating filing list (③ and the 뉴스 tab read it) covers the operating
  // companies: the line says what that list says. 「범위 밖」 is kept for a company the list was read for and does not hold; a
  // list that could not be read, or a company it cannot answer for (no issuer link, no receipt), is 확인 불가 with its reason.
  if(opLive()){
   const unknown=(why)=>'공시 확인 불가 ('+why+') · 뉴스 범위 밖';
   if(OP.state==='failed')return unknown('목록 읽기 실패');
   if(OP.state!=='ready')return'공시 목록을 읽는 중입니다 · 뉴스 범위 밖';
   let o=null;try{o=OP.api.select(OP.data,c.company_id,20);}catch(_){return unknown('목록 읽기 실패');}
   if(o.state!=='OUT_OF_SCOPE'){
    if(o.count===null)return unknown(OP_STATE[o.state]||'이유 확인 불가');
    return'공시 '+o.count+'건 (최근 90일'+(o.state==='LIVE'?'':' · '+(OP_STATE[o.state]||'상태 확인 불가'))+') · 뉴스 범위 밖';
   }
  }
  return'이 기업은 아직 수집 범위 밖입니다 · 소식이 없다는 뜻이 아닙니다';
 }
 const all=N.timeline({sec,news},{companyIds:[key]}).filter(r=>r.channel==='NEWS'||r.source==='SEC'),nD=all.filter(r=>r.channel==='DISCLOSURE').length;
 const word=(st,n)=>st==='known'?n+'건':st==='outside'?'범위 밖':'확인 불가';
 return'공시 '+word(sD,nD)+' · 뉴스 '+word(sN,all.length-nD)+(all.length?' · 가장 최근 '+utc(all[0].time).slice(0,10):'');
}
/* 핵심 차트 (시안, spec v7 §2.4): the four charts in their order; each says what it will show and what it waits for. No
   value is drawn before its data contract is connected (Codex parts A·B, #687·#688). */
/* 핵심 차트 ① · ② · ④ (시안 v47; 결정 124). Codex's published part IS2ScopeParts.companyFinancialCharts reads the public
   financial chart file once (the part names the file; this bundle names none) and refuses the whole file unless every
   row holds its fixed shape and every fact was public by the file's as_of. All values are public SEC figures, so they are
   ordinary text and SVG here; none feeds a score. The company is found by its CIK from the publication. A missing file, a
   company outside it, or a section not yet collected says so in words; a null point keeps its reason and is never drawn as 0. */
const FIN_KO={revenue:'매출',diluted_eps:'EPS',operating_margin:'영업이익률',fcf:'FCF',fcf_margin:'FCF 마진',roic:'ROIC',operating_income:'영업이익'};
const FIN_TREND=['revenue','diluted_eps','operating_margin','fcf_margin','roic'],FIN_GROWTH=['revenue','diluted_eps','operating_income','fcf'];
const FIN_SCOPE={company:'이 기업',subindustry:'하위 산업',sector:'섹터',market:'운영 시장'},FIN_DASH={company:'',subindustry:'6 3',sector:'2 3',market:'10 4'};
const FIN_MATCH={BELOW:'전망 아래',WITHIN:'전망 범위 안',ABOVE:'전망 위',PENDING_ACTUAL:'실제 발표 전',NOT_COMPARABLE:'기준이 달라 비교하지 않음'};
function askFin(){
 if(FIN.state!=='idle')return;
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.companyFinancialCharts;
 if(!Part||typeof Part.load!=='function'){FIN={state:'failed',doc:null};return;}
 FIN={state:'loading',doc:null};
 const done=(doc)=>{FIN=doc?{state:'ready',doc}:{state:'failed',doc:null};if(V.tab==='leaderboard'&&V.path.company!==null)render();};
 Part.load({fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
// What the part says for this company, or a sentence why there is nothing to draw.
// 비공개 전용 (P2): the company's own chart document comes through the reader (charts route). The reader checks and returns the
// route's envelope (#806); the screen takes its charts field (one issuer, schema 2) and nothing else (위임 판단 15). It is read
// by the same part, so the checks and the drawing are the public file's. A refused document is said once, never drawn.
function finPriv(r){
 const x=CO['charts|'+r.company_id];
 if(!x||x.state==='loading')return{why:'읽는 중'};
 if(x.state!=='ready')return{why:x.reason==='PRIVATE_COMPANY_NOT_FOUND'?'이 기업은 재무 자료 범위 밖입니다':x.reason==='PRIVATE_NOT_READY'?'준비 중 · 재무 자료 게시 전':'재무 자료를 읽지 못했습니다'};
 if(!x.fin||!x.co)return{why:'재무 자료를 읽지 못했습니다'};
 return{x:x.co,cik:x.co.issuer_id||x.fin.issuers[0].issuer_id,doc:x.fin};
}
function finOf(r){
 if(!M||!M.live)return{why:'예시 자료에는 재무 차트가 없습니다'};
 if(privOnly())return finPriv(r);
 if(FIN.state==='idle'||FIN.state==='loading')return{why:'읽는 중'};
 if(FIN.state!=='ready')return{why:'준비 중 · 재무 자료 게시 전'};
 const cik=(M.data&&M.data.ciks||{})[r.company_id]||null;
 if(!cik)return{why:'이 기업은 공시 번호(CIK)가 없어 재무 자료와 잇지 못합니다'};
 const x=W.IS2ScopeParts.companyFinancialCharts.company(FIN.doc,cik);
 if(x.status==='OUT_OF_SCOPE')return{why:'이 기업은 재무 자료 범위 밖입니다'};
 if(x.status!=='READY')return{why:'재무 자료를 읽지 못했습니다'};
 return{x,cik,doc:FIN.doc};
}
const finNum=(v,d)=>(v<0?'−':'')+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
function finVal(v,unit,cur){
 if(v===null||v===undefined)return'값 없음';
 const u=String(unit||'').toLowerCase(),money=cur==='USD'?'$':cur+' ';
 if(u==='percent'||u==='%'||u==='pct')return finNum(v,1)+'%';
 if(u==='ratio')return finNum(v*100,1)+'%';
 if(u==='million')return Math.abs(v)>=1000?(v<0?'−':'')+money+finNum(Math.abs(v)/1000,1)+'B':(v<0?'−':'')+money+finNum(Math.abs(v),0)+'M';
 if(u==='per_share'||u==='usd/share'||u==='usd_per_share'||u===String(cur).toLowerCase()+'/shares')return(v<0?'−':'')+money+finNum(Math.abs(v),2);
 // Schema 2 (#802): money as reported, in the currency's own unit.
 if(u===String(cur).toLowerCase()){const a=Math.abs(v),sg=v<0?'−':'';return a>=1e9?sg+money+finNum(a/1e9,1)+'B':a>=1e6?sg+money+finNum(a/1e6,0)+'M':sg+money+finNum(a,0);}
 return finNum(v,2)+' '+unit;
}
const finWhy=(code)=>code?'값 없음 ('+code+')':'값 없음';
// A small line chart: one polyline per series, nulls break the line; direct labels at the right end, so no colour is needed.
function finChart(label,years,series){
 const W0=320,H0=150,L=8,R=86,T=10,B=22,vals=series.flatMap(s=>s.pts).filter(v=>v!==null&&Number.isFinite(v));
 if(!vals.length)return null;
 let lo=Math.min(...vals),hi=Math.max(...vals);if(lo===hi){lo-=1;hi+=1;}
 const X=(i)=>L+(years.length<2?0:i*(W0-L-R)/(years.length-1)),Y=(v)=>T+(hi-v)*(H0-T-B)/(hi-lo);
 const kids=[],labels=[];
 if(lo<0&&hi>0)kids.push(h('svg:line',{x1:String(L),x2:String(W0-R),y1:String(Y(0)),y2:String(Y(0)),class:'sc-fin-zero'}));
 for(const s of series){
  let seg=[];const segs=[];s.pts.forEach((v,i)=>{if(v===null||!Number.isFinite(v)){if(seg.length)segs.push(seg);seg=[];}else seg.push(X(i).toFixed(1)+','+Y(v).toFixed(1));});if(seg.length)segs.push(seg);
  for(const g of segs)kids.push(g.length>1?h('svg:polyline',{points:g.join(' '),class:'sc-fin-line'+(s.main?' sc-fin-main':''),'stroke-dasharray':s.dash||null}):h('svg:circle',{cx:g[0].split(',')[0],cy:g[0].split(',')[1],r:'2.5',class:'sc-fin-dot'}));
  const last=s.pts.map((v,i)=>[v,i]).filter(([v])=>v!==null&&Number.isFinite(v)).pop();
  if(last)labels.push({name:s.name,y:Y(last[0])+3});
 }
 // Stagger labels in a fixed gutter even when peer curves finish at the same value.
 labels.sort((a,b)=>a.y-b.y);
 let edge=T-12;
 labels.forEach((entry,i)=>{
  edge=Math.min(H0-B-(labels.length-1-i)*13,Math.max(edge+13,entry.y));
  kids.push(h('svg:text',{x:String(W0-R+6),y:String(edge),class:'sc-fin-lab'},entry.name));
 });
 years.forEach((y,i)=>kids.push(h('svg:text',{x:String(X(i)),y:String(H0-6),class:'sc-fin-year','text-anchor':i===0?'start':i===years.length-1?'end':'middle'},typeof y==='string'?y:'FY'+String(y).slice(2))));
 return h('svg:svg',{class:'sc-fin-chart',viewBox:'0 0 '+W0+' '+H0,role:'img','aria-label':label,preserveAspectRatio:'xMinYMin meet'},...kids);
}
function finChips(k,list,cur,set){return h('div',{class:'sc-row sc-fin-chips',role:'group','aria-label':'지표'},...list.map(m=>chip(k+'-'+m,FIN_KO[m],cur===m,()=>{set(m);render();})));}
function finTrend(r){
 const f=finOf(r);if(!f.x)return[h('p',{class:'pending sc-cc-wait'},'\u2014')];
 const s=f.x.trends;if(s.status!=='READY')return[h('p',{class:'pending sc-cc-wait'},'준비 중 · '+finWhy(s.reason))];
 const m=V.finTrend||'revenue',all=s.rows.filter(x=>x.metric===m).sort((a,b)=>a.fiscal_period.end.localeCompare(b.fiscal_period.end));
 const quarters=all.filter(x=>x.frequency==='FQ'),annual=all.filter(x=>x.frequency==='FY');
 const fq=quarters.length>0&&(V.finPeriod==='FQ'||!annual.length||(!V.finPeriod&&quarters.length>=8));
 const windows=[8,20,32].filter(n=>n<quarters.length).concat(quarters.length);
 const span=windows.includes(V.finWindow)?V.finWindow:windows[0],rows=fq?quarters.slice(-span):annual;
 const mode=fq?'분기':'연간';
 const period=(key,label)=>chip('fin-period-'+key,label,key===(fq?'FQ':'FY'),()=>{V.finPeriod=key;render();});
 // One column per fiscal period, in order, so two periods ending in the same calendar year (52/53-week years) both stay
 // (Codex #805). A missing year between two periods gets an empty column of its own: the line breaks, never 0, never bridged.
 const fyOf=(x)=>Number(x.fiscal_period.end.slice(0,4)),years=[],pts=[];
 rows.forEach((x,i)=>{
  if(i){const p=rows[i-1],gap=(Date.parse(x.fiscal_period.start)-Date.parse(p.fiscal_period.end))/864e5;
   for(let k=1;gap>40&&k<=Math.max(1,Math.round(gap/(fq?91.31:365)));k++){years.push(fq?'':'FY'+String(fyOf(p)+k).slice(2));pts.push(null);}}
  if(fq){years.push(x.fiscal_period.end.slice(2,7).replace('-','.'));pts.push(x.value);return;}
  const lab='FY'+String(fyOf(x)).slice(2);years.push(years.includes(lab)?x.fiscal_period.end.slice(2,7).replace('-','.'):lab);pts.push(x.value);
 });
 if(fq&&years.length>5){
  const stride=Math.ceil((years.length-1)/4);
  years.forEach((_,i)=>{if(i&&i!==years.length-1&&(i%stride||years.length-1-i<stride))years[i]='';});
 }
 const pic=rows.length?finChart(FIN_KO[m]+' '+mode+' 추이 · 값은 아래 줄에 있습니다',years,[{name:FIN_KO[m],pts,main:true}]):null;
 const fixed=rows.some(x=>x.restated===true);
 return[finChips('fin-t',FIN_TREND,m,(x)=>{V.finTrend=x;}),
  quarters.length&&annual.length?h('div',{class:'sc-row',role:'group','aria-label':'추세 기간'},period('FY','연간'),period('FQ','분기')):annual.length?reason('분기 자료가 없어 연간만 표시합니다.'):null,
  fq&&windows.length>1?h('div',{class:'sc-row',role:'group','aria-label':'추세 표시 분기 수'},...windows.map(n=>chip('trend-window-'+n,(n===quarters.length?'전체 ':'')+n+'분기',span===n,()=>{V.finWindow=n;render();}))):null,
  fq?h('p',{class:'reason'},'회계분기 말 기준 · '+rows.length+'개 분기 · '+rows[0].fiscal_period.end+' ~ '+rows[rows.length-1].fiscal_period.end):null,
  pic||h('p',{class:'pending',dataset:{finEmpty:''}},'이 지표의 '+mode+' 값이 없습니다'),
  rows.length?h('p',{class:'reason sc-fin-vals',dataset:{finValues:m}},rows.map(x=>(fq?x.fiscal_period.end.slice(0,7):'FY'+x.fiscal_period.end.slice(0,4))+' '+(x.value===null?finWhy(x.reason):finVal(x.value,x.unit,x.currency))+(x.period_basis==='TTM'?' (최근 4분기)':'')+(x.restated===true?' (정정됨)':'')).join(' · ')):null,
  fixed?h('p',{class:'reason',dataset:{finRestated:''}},'정정됨 · 나중 공시로 고친 값이며, 최신 값을 씁니다'):null,
  h('p',{class:'reason'},'SEC '+mode+' 자료 · 기준 '+f.x.as_of.slice(0,10))];
}
// Quarter windows count calendar-quarter slots, including a gap in the series.
// Matching is by closing month. A second close in one month or a period overlap is ambiguous.
const finMonth70=x=>x.fiscal_period.end.slice(0,7);
const finQuarter70=x=>{
 const days=(Date.parse(x.fiscal_period.end)-Date.parse(x.fiscal_period.start))/86400000+1;
 return days>=77&&days<=105;
};
function finAxis70(rows){
 const out=[];
 for(const [i,x] of rows.entries()){
  if(i){
   const gap=(Date.parse(x.fiscal_period.start)-Date.parse(rows[i-1].fiscal_period.end))/86400000;
   // Keep the gap, but never allocate thousands of labels for malformed dates.
   if(gap>40)out.push(...Array(Math.min(32,Math.max(1,Math.round(gap/91.31)))).fill(null));
  }
  out.push(x);
 }
 return out;
}
function finWindow70(key,rows,build){
 const target=h('div',{class:'sc-rev70'}),ranges=[8,20,32].filter(n=>n<rows.length).concat(rows.length);
 const buttons=ranges.map((n,i)=>chip(key+'-'+n,(i===ranges.length-1?'전체 ':'')+n+'분기',i===0,()=>paint(n)));
 function paint(n){
  buttons.forEach((b,j)=>{b.classList.toggle('on',ranges[j]===n);b.setAttribute('aria-pressed',String(ranges[j]===n));});
  target.replaceChildren(...build(rows.slice(-n)).filter(Boolean));
 }
 paint(ranges[0]);
 return h('div',null,ranges.length>1?h('div',{class:'sc-row',role:'group','aria-label':'표시 분기 수'},...buttons):null,target);
}
function finSelect70(label,rows,series,read){
 const names=rows.map((x,i)=>x&&(!i||i===rows.length-1||(i%Math.ceil(rows.length/4)===0&&i<rows.length-2))?finMonth70(x).slice(2).replace('-','.'):''),pic=finChart(label,names,series);
 const sel=h('select',{'aria-label':label+' 조회 분기'},...rows.map((x,i)=>x?h('option',{value:i},x.fiscal_period.end):null));
 const output=h('div',{'aria-live':'polite',class:'sc-guide-pair'});
 function choose(i){if(!rows[i])return;sel.value=String(i);output.replaceChildren(...read(rows[i],i));}
 sel.onchange=()=>choose(Number(sel.value));
 if(pic){
  const locate=e=>{
   const matrix=pic.getScreenCTM();if(!matrix||matrix.a<=0)return;
   const x=(e.clientX-matrix.e)/matrix.a;
   if(x>=0&&x<=242)choose(Math.min(rows.length-1,Math.max(0,Math.round((x-8)*(rows.length-1)/226))));
  };
  pic.addEventListener('pointerdown',locate);
  pic.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')locate(e);});
 }
 choose(rows.length-1);
 return [pic, h('div',{class:'sc-read70'},sel),output];
}
function finSample70(r,f,m,rows){
 const first=rows[0];
 if(!first||rows.some((x,i)=>!finQuarter70(x)||x.scope!==first.scope||x.currency!==first.currency||x.unit!==first.unit||
  (m==='diluted_eps'&&x.share_basis!=='SPLIT_ADJUSTED')||(i&&x.fiscal_period.start<=rows[i-1].fiscal_period.end)))return null;
 // This is a session sample, never the producer's market universe. Only the already
 // accepted company route is consulted; no fetch, no price and no second issuer share class.
 const seen=new Set([f.cik]),peers=[];
 if(privOnly()&&privSignedIn())for(const company of M.rows){
  const peer=finPriv(company);
  if(!peer.x||seen.has(peer.cik)||peer.x.as_of!==f.x.as_of||!f.doc.roster_sha256||peer.doc.roster_sha256!==f.doc.roster_sha256)continue;
  const q=peer.x.trends.rows.filter(x=>x.metric===m&&x.frequency==='FQ').sort((a,b)=>a.fiscal_period.end.localeCompare(b.fiscal_period.end));
  if(!q.length||q.some((x,i)=>!finQuarter70(x)||(i&&x.fiscal_period.start<=q[i-1].fiscal_period.end)))continue;
  const eligible=q.filter(x=>x.scope===first.scope&&x.currency===first.currency&&x.unit===first.unit&&(m!=='diluted_eps'||x.share_basis==='SPLIT_ADJUSTED'));
  if(!eligible.length)continue;
  seen.add(peer.cik);
  peers.push({company,byMonth:new Map(eligible.map(x=>[finMonth70(x),x.value]))});
 }
 return peers;
}
function finQuarterGrowth70(r,f,m,rows){
 const peers=finSample70(r,f,m,rows);
 if(!peers)return reason('마감 기간 중복, 단위·범위 변경 또는 주식분할 기준 미확인으로 분기 비교를 보류합니다.');
 const scopes=['company','subindustry','sector','market'];
 const label={company:'이 기업',subindustry:'같은 산업',sector:'같은 섹터',market:'열람 전체'};
 return finWindow70('growth-window',finAxis70(rows),windowRows=>{
  const base=windowRows.find(x=>x&&x.value>0);
  if(!base)return [reason('표시 기간에 양수인 시작값이 없어 지수 계산을 보류합니다.')];
  const month=finMonth70(base),start=windowRows.indexOf(base);
  const idx=(v,b)=>Number.isFinite(v)&&b>0&&Number.isFinite(100*v/b)?100*v/b:null;
  const groups=scopes.map(scope=>{
   const group=peers.filter(({company:c,byMonth:a})=>a.get(month)>0&&(
    scope==='market'||scope==='sector'&&r.sector_id&&c.sector_id===r.sector_id||
    scope==='subindustry'&&r.industry_id&&c.industry_id===r.industry_id&&c.sector_id===r.sector_id));
   const points=windowRows.map((x,i)=>{
    if(!x||i<start)return {v:null,n:0};
    if(scope==='company')return {v:idx(x.value,base.value),n:1};
    const list=group.map(({byMonth:a})=>idx(a.get(finMonth70(x)),a.get(month))).filter(Number.isFinite).sort((a,b)=>a-b);
    const n=list.length;
    return {v:n<5?null:list[(n-1)>>1]/2+list[n>>1]/2,n};
   });
   return {name:label[scope],scope,points,pts:points.map(x=>x.v),main:scope==='company',dash:FIN_DASH[scope]};
  });
  const y=windowRows.at(-1),prev=rows.filter(x=>Math.abs((Date.parse(y.fiscal_period.end)-Date.parse(x.fiscal_period.end))/86400000-365)<=18);
  const yoy=prev.length===1&&prev[0].value>0&&Number.isFinite(y.value)?(y.value/prev[0].value-1)*100:null;
  const chart=h('div',{class:'sc-rev70'}),off=new Set();
  const buttons=groups.map(g=>chip('growth-line-'+g.scope,g.name,true,()=>{
   if(off.has(g.scope))off.delete(g.scope);else off.add(g.scope);draw();
  }));
  function draw(){
   const active=groups.filter(g=>!off.has(g.scope));
   buttons.forEach((b,j)=>{const on=!off.has(groups[j].scope);b.setAttribute('aria-pressed',String(on));b.classList.toggle('on',on);});
   chart.replaceChildren(...(active.length?finSelect70('분기별 성장 지수',windowRows,active,(_,i)=>active.map(g=>{
    const p=g.points[i];return h('span',null,g.name,g.main?'':' · '+p.n+'곳',h('strong',null,p.v===null?'—':finNum(p.v,1)));
   })): [reason('위에서 표시할 선을 선택하세요.')]).filter(Boolean));
  }
  draw();
  return [reason(month+' = 100 · '+finMonth70(y)+' 전년 동기 대비 '+(Number.isFinite(yoy)?finNum(yoy,1)+'%':'비교 보류')),
   h('div',{class:'sc-row',role:'group','aria-label':'성장 비교선'},...buttons),chart,
   reason('이번 접속에 열어 본 다른 발행사만 집계합니다. 같은 자료 판·마감월·범위·통화·단위의 개별 지수 중앙값이며 매 분기 5곳 미만은 —로 표시합니다. 시장 대표값으로 사용할 수 없습니다.')];
 });
}
function finGuideDelta70(x){
 if(!Number.isFinite(x.actual))return null;
 const point=x.point!==null;
 if(!point&&x.match_status==='WITHIN')return '하한과 상한 사이 · 범위 내';
 const ref=point?x.point:x.match_status==='ABOVE'?x.high:x.low;
 if(!(ref>0))return '비율 계산 보류 · 비교 기준이 양수가 아닙니다.';
 const delta=(x.actual/ref-1)*100;
 if(!Number.isFinite(delta))return null;
 return (point?'전망':x.match_status==='ABOVE'?'상한':'하한')+' 대비 '+(delta>0?'+':'')+finNum(delta,2)+'%';
}
function finQuarterGuide70(all){
 // The feed has period bounds but no frequency field. Keep the exact dates visible,
 // and compare only quarter-length intervals sharing identical accounting terms.
 const source=all.filter(x=>x.metric==='revenue'&&finQuarter70(x));
 if(!source.length)return null;
 const end=source.slice().sort((a,b)=>b.fiscal_period.end.localeCompare(a.fiscal_period.end)||Date.parse(b.issued_at)-Date.parse(a.issued_at))[0];
 const seen=new Map();
 for(const x of source){
  if(['basis','scope','currency','unit'].some(k=>x[k]!==end[k]))continue;
  const key=finMonth70(x),prev=seen.get(key);
  if(prev===null)continue;
  if(prev&&(prev.fiscal_period.start!==x.fiscal_period.start||prev.fiscal_period.end!==x.fiscal_period.end||Date.parse(prev.issued_at)===Date.parse(x.issued_at)))seen.set(key,null);
  else if(!prev||Date.parse(prev.issued_at)<Date.parse(x.issued_at))seen.set(key,x);
 }
 const rows=[...seen.values()].filter(Boolean).sort((a,b)=>a.fiscal_period.end.localeCompare(b.fiscal_period.end));
 if(!rows.length||rows.some((x,i)=>i&&x.fiscal_period.start<=rows[i-1].fiscal_period.end))return reason('전망 대상 기간이 겹쳐 차트 비교를 보류합니다.');
 return finWindow70('guide-window',finAxis70(rows),values=>{
  const series=[['actual','실제',''],['point','전망','6 3'],['low','하한','2 3'],['high','상한','10 4']].map(([key,name,dash])=>({
   name,dash,main:key==='actual',pts:values.map(x=>x?.[key]??null)}));
  const meta=h('p',{class:'reason'});
  const show=x=>finVal(x,end.unit,end.currency);
  return [reason('매출 · '+end.basis+' · '+end.scope+' · '+end.currency+' · 분기 길이(77~105일)의 같은 기준만 표시합니다. 같은 기간은 최근 전망을 씁니다.'),
   ...finSelect70('회사 전망과 실제 매출',values,series,x=>{
    meta.textContent=x.fiscal_period.start+' ~ '+x.fiscal_period.end+' · 전망 발표 '+x.issued_at.slice(0,10)+' · '+(finGuideDelta70(x)||FIN_MATCH[x.match_status]);
    return [h('span',null,'회사 전망',h('strong',null,x.point!==null?show(x.point):show(x.low)+' ~ '+show(x.high))),
     h('span',null,'실제 매출',h('strong',null,x.actual!==null?show(x.actual):'—'))];
   }),meta,[...seen.values()].includes(null)?reason('기간 또는 발표 시각이 충돌하는 달은 제외했습니다.'):null];
 });
}
function finGrowth(r){
 const f=finOf(r);
 if(!f.x||!privOnly()||!privSignedIn())return annualFinGrowth70(r);
 const m=V.finComp||'revenue',g=f.x.growth;
 const rows=f.x.trends.rows.filter(x=>x.metric===m&&x.frequency==='FQ').sort((a,b)=>a.fiscal_period.end.localeCompare(b.fiscal_period.end));
 const controls=finChips('fin-c',FIN_GROWTH,m,(x)=>{V.finComp=x;});
 const quarterly=rows.length&&V.finGrowthPeriod!=='FY';
 const period=(k,title)=>chip('growth-period-'+k,title,k===(quarterly?'FQ':'FY'),()=>{V.finGrowthPeriod=k;render();});
 const hasAnnual=g.status==='READY';
 return [controls,rows.length&&hasAnnual?h('div',{class:'sc-row',role:'group','aria-label':'성장 비교 기간'},period('FQ','분기 지수'),period('FY','연간 비교')):null,
  !rows.length?reason('이 지표의 단독 분기 원자료가 없습니다.'):null,
  ...(quarterly||!hasAnnual?[rows.length?finQuarterGrowth70(r,f,m,rows):null,!hasAnnual?reason('연간 집단 비교 대기 · '+finWhy(g.reason)):null]:annualFinGrowth70(r).slice(1))];
}

function annualFinGrowth70(r){
 const f=finOf(r);if(!f.x)return[h('p',{class:'pending sc-cc-wait'},'\u2014')];
 const g=f.x.growth;if(g.status!=='READY')return[h('p',{class:'pending sc-cc-wait'},'준비 중 · '+finWhy(g.reason))];
 const m=V.finComp||'revenue',api=W.IS2ScopeParts.companyFinancialCharts,annual=api.annualGrowth(f.doc,f.cik),row=(annual.rows||[]).find(x=>x.metric===m),cagr=g.rows.find(x=>x.metric===m);
 const pct=(v)=>v===null||v===undefined?null:(v>=0?'+':'−')+Math.abs(v).toFixed(1)+'%';
 const legend=['company','subindustry','sector','market'].map(sc=>{
  const own=sc==='company',c=own?{value:cagr.value,reason:cagr.reason,n:null,key:'x'}:cagr.comparisons[sc],line=row&&row.status==='READY'?row.lines.find(x=>x.scope===sc):null;
  const name=line&&line.name?line.name:FIN_SCOPE[sc];
  // Every year's index with its own count and reason (bot #766): a year left out of the drawing says why here.
  const years=line?h('small',{class:'sc-fin-years',dataset:{finYears:sc}},line.points.map((p,i)=>'FY'+String(row.years[i]).slice(2)+' '+(p.value===null?finWhy(p.reason):fx(p.value,1))+(own||p.n===null?'':' · '+p.n+'곳')).join(' / ')):null;
  return h('li',{dataset:{finScope:sc}},h('span',{class:'sc-fin-key','data-dash':FIN_DASH[sc]||'solid'},FIN_SCOPE[sc]),' ',name,' · 3년 연평균 ',c.key===null?finWhy(c.reason):c.value===null?finWhy(c.reason):pct(c.value),own||c.n===null?'':' · '+c.n+'곳',years);
 });
 const pic=row&&row.status==='READY'?finChart(FIN_KO[m]+' 성장 비교 · 첫 해 = 100 · 값은 아래 줄에 있습니다',row.years,row.lines.map(l=>({name:FIN_SCOPE[l.scope],pts:l.points.map(p=>p.value),dash:FIN_DASH[l.scope],main:l.scope==='company'}))):null;
 return[finChips('fin-c',FIN_GROWTH,m,(x)=>{V.finComp=x;}),
  pic||h('p',{class:'pending',dataset:{finEmpty:''}},row?'연도별 선은 '+finWhy(row.reason):'연도별 선 준비 중'),
  h('ul',{class:'sc-fin-legend',dataset:{finLegend:m}},...legend),
  h('p',{class:'reason'},'선은 첫 해를 100으로 둔 연도별 지수(각 줄 아래 해마다의 값과 곳 수) · 집단은 중앙값 · 그해 5곳 미만이면 비워 둡니다 · SEC 연간 보고 기준')];
}
function finGuide(r){
 const f=finOf(r);if(!f.x)return[h('p',{class:'pending sc-cc-wait'},'\u2014')];
 const s=f.x.guidance;if(s.status!=='READY')return[h('p',{class:'pending sc-cc-wait'},'준비 중 · '+finWhy(s.reason))];
 if(!s.rows.length)return[h('p',{class:'pending',dataset:{finEmpty:''}},'이 기업이 밝힌 전망이 없습니다')];
 const rows=s.rows.slice().sort((a,b)=>Date.parse(b.issued_at)-Date.parse(a.issued_at));
 const item=x=>h('li',{dataset:{finMatch:x.match_status}},
  h('b',null,(FIN_KO[x.metric]||x.metric)+' · '+x.fiscal_period.end.slice(0,7)+' 마감'),' ',
  h('div',{class:'sc-guide-pair'},
   h('span',null,'회사 전망 ',h('strong',null,x.point!==null?finVal(x.point,x.unit,x.currency):finVal(x.low,x.unit,x.currency)+' ~ '+finVal(x.high,x.unit,x.currency))),
   h('span',null,'실제 ',h('strong',null,x.actual!==null?finVal(x.actual,x.unit,x.currency):x.match_status==='NOT_COMPARABLE'?'기준이 달라 비교하지 않음':'발표 전'))),
  h('small',null,x.fiscal_period.start+' ~ '+x.fiscal_period.end+' · '+x.basis+' · '+x.scope),
  finGuideDelta70(x)?h('strong',null,finGuideDelta70(x)):null,
  h('div',null,h('span',{class:'pill'},FIN_MATCH[x.match_status]||x.match_status),
   h('small',null,(x.revision_of?'수정 전망 ':'전망 발표 ')+x.issued_at.slice(0,10)+(x.actual_published_at?' · 실제 발표 '+x.actual_published_at.slice(0,10):''))));
 return[finQuarterGuide70(rows),h('ul',{class:'sc-fin-guide',dataset:{finGuide:''}},...rows.slice(0,6).map(item)),
  rows.length>6?h('details',null,h('summary',null,'이전 전망 '+(rows.length-6)+'건'),h('ul',{class:'sc-fin-guide'},...rows.slice(6).map(item))):null,
  h('p',{class:'reason'},'회사가 밝힌 전망과 같은 기준의 실제치 · 원인을 단정하지 않습니다')];
}

// Only a personal assumption. Never derive fair value from a score, persist it, or reuse another issuer's quote.
// V70 owner worksheet. No simulated companies, inferred cash flows or default rates.
const MODELS70={
 dcf:['현금흐름 할인','cf','net','shares','wacc','growth','g'],
 cycle:['경기 정상화 DCF','cycleOK','rev','margins','tax','reinvest','net','shares','wacc','growth','g'],
 bank:['초과이익','bv','roe','ke','g','capital'],
 div:['배당 할인','div','ke','g','payout'],
 reit:['동종 P/FFO','ffo','ffos','verified'],
 per:['과거 PER','eps','months'],peer:['동종 PER','eps','peers']
};
const FIELDS70={
 cf:'연간 기업 잉여현금흐름 (백만 $)',net:'순부채 (백만 $)',shares:'주식 수 (백만 주)',wacc:'가중평균자본비용 (%)',growth:'5년간 연 성장률 (%)',g:'영구 성장률 (%)',
 cycleOK:'한 경기 주기 전체 포함 확인',rev:'매출 (백만 $)',margins:'연도별 영업이익률 (%) · 7년 이상',tax:'세율 (%)',reinvest:'재투자 (백만 $)',bv:'주당 순자산 ($)',roe:'정상 ROE (%)',ke:'자기자본비용 (%)',
 capital:'규제자본 요건 확인',payout:'배당 지속 가능성 확인',verified:'보통주 귀속·조정 FFO 확인',
 div:'연간 주당 배당 ($)',ffo:'주당 FFO ($)',ffos:'동종 리츠 P/FFO · 본인 제외 5개사 이상',eps:'주당 희석이익 ($)',
 months:'월말 PER · 양수 36개월 이상',peers:'동종 PER · 본인 제외 발행사별 1개, 5개사 이상',
 stability:'실적 변동 (%)',leverage:'순부채 / EBITDA (배)',buffer:'규제자본 여유 (%p)'
};
function scenarios70(k,raw){
 const num=s=>/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s.trim())?Number(s):NaN;
 const x={},missing=[];
 for(const key of MODELS70[k].slice(1)){
  const s=raw[key]||'',n={margins:7,ffos:5,months:36,peers:5}[key];
  if(n){
   const a=s.trim().split(/[,\s]+/).map(num).sort((a,b)=>a-b);
   if(a.length<n||a.some(v=>!Number.isFinite(v)||(key!=='margins'&&v<=0)))missing.push(key);
   x[key]=(a[(a.length-1)>>1]+a[a.length>>1])/2;
  }else{
   x[key]=num(s);
   if(!Number.isFinite(x[key])||(!['net','growth','tax','g','reinvest'].includes(key)&&x[key]<=0))missing.push(key);
  }
 }
 if(missing.length)return {why:'입력 확인 · '+missing.map(i=>FIELDS70[i]).join(' / ')};
 const rel=['reit','peer','per'].includes(k),g=x.g/100;
 if(k==='cycle'&&(x.tax<0||x.tax>100))return {why:'세율은 0~100% 범위로 입력하세요.'};
 function value(z){
  if(rel)return k==='reit'?x.ffo*x.ffos:x.eps*(k==='peer'?x.peers:x.months);
  const r=((x.ke??x.wacc)-z)/100;
  if(!(r>g&&g>=0))return NaN;
  if(k==='div')return x.div*(1+g)/(r-g);
  if(k==='bank'){const roe=(x.roe+z*1.5)/100;return roe>g?x.bv*(roe-g)/(r-g):NaN;}
  let cf=k==='cycle'?x.rev*x.margins/100*(1-x.tax/100)-x.reinvest:x.cf;
  const growth=(x.growth+z*2)/100;
  if(!(cf>0&&growth> -1))return NaN;
  let pv=0;
  for(let i=1;i<=5;i++){cf*=1+growth;pv+=cf/(1+r)**i;}
  return (pv+cf*(1+g)/(r-g)/(1+r)**5-x.net)/x.shares;
 }
 const values=(rel?[0]:[-1,0,1]).map(value);
 if(values.some(v=>!Number.isFinite(v)||v<.1||v>=1e9))return {why:'산출 보류 · 모든 가정에서 할인율(초과이익 모형은 ROE도)은 영구 성장률보다 높아야 합니다. 현금흐름과 주당 가치 범위도 확인하세요.'};
 const a=num(raw.stability||''),b=num(raw[k==='bank'?'buffer':'leverage']||'');
 const risk=!rel&&Number.isFinite(a)&&a>=0&&Number.isFinite(b)?[a>25,k==='bank'?b<3:b>3,k==='cycle',(values[2]-values[0])/values[1]>.5]:null;
 return {values,rel,risk};
}
function reviewClose70(P,id){
 const x=PRICES[id];
 if(!P||!privSignedIn()||!priceHeld(x)||!priceStands(P,x)||x.state==='STALE'||x.value?.currency!=='USD')return NaN;
 const b=x.value.bars?.at(-1),price=Number(b?.close);
 return b&&b.day===x.value.price_day&&Number.isFinite(price)&&price>0?price:NaN;
}
// V70 sets a starting worksheet only. Industry IDs come from the joined common-subindustry/3
// dictionary. A sector, ticker or company name alone never establishes the method.
function valuationRoute70(r,industry,axis,eps,version){
 const hold=why=>({method:null,why});
 if(r.classification_status!=='assigned'||!industry||industry.sector!==r.sector_id)
  return hold(({conflict:'분류 충돌',sector_only:'하위 산업 미배정',outside:'분류 대상 밖',unpublished:'분류 자료 미연결'})[r.classification_status]||'하위 산업 미확인');
 if(version!=='common-subindustry/3')return hold('하위 산업 분류판 확인 필요');
 const group=r.industry_id,validAxis=axis&&!axis.stale&&!axis.reasons.includes('SOURCE_UNAVAILABLE');
 const reit=validAxis&&axis.tags.includes('reit_asset_review');
 if(reit&&group!=='property_income')return hold('리츠 표시와 하위 산업 대조 필요');
 if(group==='financial_transactions')return hold('결제·증권사 구분 필요');
 if(group==='property_income'&&!reit)return hold('리츠 여부 확인 필요');
 if(group==='therapeutics'&&eps==null)return hold('제약·바이오 양의 연간 희석 EPS 및 임상 근거 확인 필요');
 if(['consumer_products','physical_materials'].includes(group)&&!(validAxis&&axis.cycle==='cyclical'))
  return hold('혼합 산업 · 경기 민감 여부 확인 필요');
 const methods={
  bank:['bank_credit','risk_insurance'],div:['utility_supply'],reit:['property_income'],
  cycle:['chips_components','fuel_chain','chemical_inputs','physical_materials','consumer_products','production_equipment','transport_equipment','freight_mobility'],
  dcf:['consumer_distribution','dining_leisure','media_content','staple_manufacturing','staple_supply','therapeutics','clinical_equipment','care_delivery','business_operations','it_hardware','software_information','network_access']
 };
 const method=Object.keys(methods).find(k=>methods[k].includes(group));
 return method?{method,why:industry.name}:hold('모형 대응이 없는 산업');
}
// Only the latest annual period in the already validated chart. OCF minus CapEx does
// not establish FCFF, so no automatic DCF cash flow, debt, rates or shares.
function valuationFacts70(data,ciks,id){
 const no=why=>({eps:null,rev:null,why});
 if(!data.x||data.x.trends.status!=='READY')return no(data.why||'공시 추세 미제공');
 if(!data.cik||data.cik!==ciks[id])return no('공시 발행사 불일치');
 const annual=data.x.trends.rows.filter(r=>r.frequency==='FY');
 const end=annual.reduce((d,r)=>r.fiscal_period.end>d?r.fiscal_period.end:d,'');
 if(!end)return no('연간 공시 미제공');
 const rows=annual.filter(r=>r.fiscal_period.end===end);
 const fact=metric=>{
  const hits=rows.filter(r=>r.metric===metric),v=hits[0];
  if(hits.length!==1||v.period_basis!=='FY'||v.scope!=='consolidated'||v.currency!=='USD'||!Number.isFinite(v.value)||v.value<=0||v.reason!==null||!v.evidence_refs?.length)return null;
  if(metric==='diluted_eps')return v.unit==='USD/shares'&&v.share_basis==='SPLIT_ADJUSTED'?v:null;
  return ['USD','million'].includes(v.unit)?v:null;
 };
 const multi=Object.values(ciks).filter(v=>v===data.cik).length!==1;
 const eps=multi?null:fact('diluted_eps'),rev=fact('revenue');
 const entry=(r,n)=>r&&/^\d+(?:\.\d+)?$/.test(String(n))&&String(n).length<=16?
  {text:String(n),source:end+' 연간 연결 '+(r.metric==='revenue'?'매출 (백만 $)':'희석 EPS ($) · 해당 연도 주식 기준')+(r.restated?' · 정정':'')+' · 공시판 '+data.x.as_of.slice(0,10)}:null;
 return {eps:entry(eps,eps?.value),rev:entry(rev,rev?.value/(rev?.unit==='USD'?1e6:1)),why:null,
  epsWhy:multi?'동일 발행사에 여러 증권 · 주당 기준 확인 필요':'최근 연간 희석 EPS의 양수·통화·주식 기준 확인 필요'};
}
function valueBox70(){
 const P=privSignedIn(),id=V.path.company;
 if(!P||id===null)return reason(pz('가격을 쓰는 값이라 비공개 구역에만 나옵니다.','가격을 쓰는 값이라 로그인 뒤 사용할 수 있습니다.'));
 // Session RAM only. A draft stays with its security, even for issuers with several share classes.
 const saved=PV.assumptions||(PV.assumptions=new Map());
 const blank=()=>({fair:'',target:'',per:'',source:'',note:'',business:'',tech:'',why:''});
 const security=M.byId.get(id),data=finOf(security),facts=valuationFacts70(data,M.data.ciks||{},id);
 const suggestion=valuationRoute70(security,M.industries.get(security.industry_id),AX.state==='ready'?AX.api.get(id):null,
  facts.eps,M.population.classification_version);
 if(!saved.has(id))saved.set(id,{...blank(),history:[],model:null,assume:{},auto:{}});

 const draft=saved.get(id),fields={},result=ram(''),estimate=ram(''),status=ram(''),entries=h('div',null);
 const number=v=>/^\d+(?:\.\d+)?$/.test(v.trim())?Number(v):NaN;
 const money=v=>'$'+finNum(v,2);
 const fairOK=v=>/^\d{1,9}(?:\.\d{1,2})?$/.test(v.trim())&&number(v)>=0.1;
 const goalOK=v=>/^\d{1,2}(?:\.\d)?$/.test(v.trim())&&number(v)<100;
 if(!draft.manual)draft.model=suggestion.method||'dcf';
 const eps=facts.eps?Number(facts.eps.text):null;
 const source=()=>eps===null?'':facts.eps.source+' · '+facts.eps.text+'달러 × 내 PER '+draft.per+'배';
 const implied=()=>{
  const v=eps*number(draft.per);
  return eps!==null&&Number.isFinite(v)&&v>=0.1&&v<1e9&&fairOK(v.toFixed(2))?v.toFixed(2):null;
 };
 function input(k,label,memo=false){
  const el=h(memo?'textarea':'input',{...(memo?{rows:k==='note'?3:2}:{type:'text',inputmode:'decimal'}),
   maxlength:memo?'400':'15',autocomplete:'off',spellcheck:'false',dataset:{k:'assume-'+k},
   oninput:e=>{
    draft[k]=e.target.value;
    if(k==='fair')draft.source='';
    status.textContent='기록 전 변경 있음';update();
   }});
  fields[k]=el;el.value=draft[k];
  return h('label',{class:memo?'sc-pr-field':null},label,el);
 }
 const picks=[10,20,30].map(n=>chip('assume-pick-'+n,n+'%',false,()=>{
  draft.target=number(draft.target)===n?'':String(n);
  fields.target.value=draft.target;status.textContent='기록 전 변경 있음';update();
 }));
 function worksheet(){
  const options=h('select',{'aria-label':'평가 방식',dataset:{k:'model-kind'},onchange:()=>{draft.model=options.value;draft.manual=true;form();describeChanges();}},
   ...Object.entries(MODELS70).map(([k,[name]])=>h('option',{value:k},name)));
  const hint=reason(''),again=btn('model-auto','산업 기준으로 되돌리기',()=>{draft.manual=false;draft.model=suggestion.method||'dcf';form();describeChanges();});
  const controls=h('div',{class:'sc-value-inputs'}),out=h('div',{class:'sc-cases70','aria-live':'polite'});
  function form(){
   options.value=draft.model;
   const k=draft.model;
   hint.textContent=(suggestion.method?suggestion.why+' · 산업 기준 '+MODELS70[suggestion.method][0]:'자동 선택 보류 · '+suggestion.why)+(draft.manual?' · 직접 선택 중':suggestion.method?'':' · 기본 입력 양식');
   again.hidden=!draft.manual||!suggestion.method;
   const keys=MODELS70[k].slice(1);
   if(!['per','peer','reit'].includes(k))keys.push('stability',k==='bank'?'buffer':'leverage');
   controls.replaceChildren(...keys.map(key=>{
    const check=['verified','payout','capital','cycleOK'].includes(key),list=['ffos','months','peers','margins'].includes(key);
    const inferred=key==='eps'||key==='rev',fact=inferred?facts[key]:null;
    const info=inferred?reason(''):null;
    if(inferred){
     if(!Object.hasOwn(draft.assume,key)&&fact){draft.assume[key]=fact.text;draft.auto[key]=fact.source;}
     info.textContent=draft.auto[key]|| (Object.hasOwn(draft.assume,key)?'직접 입력':facts.why||(key==='eps'?facts.epsWhy:'최근 연간 매출의 양수·통화·단위 확인 필요'));
    }
    const el=h(list?'textarea':'input',{...(list?{rows:2}:{type:check?'checkbox':'text'}),maxlength:list?2500:16,
     autocomplete:'off',spellcheck:'false',dataset:{k:'model-'+key},oninput:()=>{
      draft.manual=true;again.hidden=!suggestion.method;
      if(inferred){delete draft.auto[key];info.textContent='직접 입력';}
      draft.assume[key]=check?(el.checked?'1':''):el.value;describeChanges();compare();
     }});
    if(check)el.checked=draft.assume[key]==='1';else el.value=draft.assume[key]||'';
    return h('label',{class:list||check?'sc-wide70':null},FIELDS70[key],el,info);
   }));
   compare();
  }
  function compare(){
   const k=draft.model,{values,why,rel,risk}=scenarios70(k,draft.assume);
   if(why){out.replaceChildren(reason(why));return;}
   const close=reviewClose70(P,id);
   const target=goalOK(draft.target)?number(draft.target):null;
   const row=(...cells)=>h('div',{class:'sc-case70'},...cells.map(t=>ram(t)));
   const items=values.map((value,i)=>{
    const v=Number(value.toFixed(2)),name=rel?'배수':['보수','기준','낙관'][i];
    const limit=target===null?null:Math.floor(Math.round(v*100)*(1000-Math.round(target*10))/1000)/100;
    return h('button',{type:'button',dataset:{k:'case-'+i},onclick:()=>{
     draft.fair=fields.fair.value=v.toFixed(2);
     draft.source=MODELS70[k][0]+' · '+name+' · '+MODELS70[k].slice(1).map(key=>FIELDS70[key]+' '+draft.assume[key]+(draft.auto[key]?' ('+draft.auto[key]+')':'')).join(' / ');
     status.textContent=name+' 가정을 적용했습니다.';update();
    }},row(name,money(v),close>0&&Number.isFinite(close)?finNum((1-close/v)*100,1)+'%':'—',limit>0?money(limit):'—'));
   });
   const n=risk?15+5*risk.filter(Boolean).length:null;
   out.replaceChildren(h('b',null,rel?'상대가치 비교':'가정별 비교'),row('가정','주당 가치','현재 마진','재검토가'),...items,
    reason('행을 눌러 주당 가치에 적용하세요. 현재 마진은 유효한 달러 종가, 재검토가는 목표 입력이 필요합니다.'),
    ...(!rel?(!risk?[reason('목표 제안 보류 · 실적 변동과 '+(k==='bank'?'규제자본 여유':'순부채 배수')+'를 입력하세요.')]:
    [reason('개인 모형 기준 15% · '+risk.map((v,i)=>['실적 변동',k==='bank'?'자본 여유':'부채','경기 민감도','추정 폭'][i]+(v?' +5%p':' 유지')).join(' · ')),
     btn('model-goal','목표 '+n+'% 적용',()=>{draft.target=fields.target.value=String(n);status.textContent='모형 목표 적용';update();})]):[]));
  }
  form();
  return {form,compare,node:h('details',{class:'sc-model70'},h('summary',{dataset:{k:'model-open'}},'내재가치 추정 · 가정별 비교'),
   reason('개인 가정 · 공시로 채운 값은 출처를 표시합니다. 보통주 여부와 단위를 확인하세요. 배수와 이익률은 쉼표로 구분하세요. 동종 자료는 같은 기준일의 서로 다른 발행사만 입력하세요.'),
   hint,options,again,controls,out,h('details',null,h('summary',null,'모형 가정과 기준'),reason('5년 현금흐름과 잔존가치를 할인하고 순부채를 차감합니다. 정상화 모형은 영업이익률 중앙값을 사용합니다. 보수·낙관은 할인율 ±1%p, 성장률 ∓2%p, 초과이익 모형은 ROE ∓1.5%p를 적용합니다. 배당 모형은 할인율만 조정합니다. 실적 변동 25% 초과, 부채 3배 초과(금융은 자본 여유 3%p 미만), 경기 정상화 방식, 추정 폭 50% 초과에 각각 5%p를 더합니다.')))};
 }
 const model=worksheet();
 function update(){
  describeChanges();model.compare();
  const short=root.querySelector('[data-k=value-open] [data-ram-price]');
  if(short&&V.path.company===id)short.textContent=fairSummary70();
  const x=PRICES[id],fair=number(draft.fair),target=number(draft.target),valid=goalOK(draft.target);
  picks.forEach((el,i)=>el.setAttribute('aria-pressed',String(valid&&target===(i+1)*10)));
  estimate.textContent=eps===null?'상대가치 보류 · '+(facts.why||facts.epsWhy):
   facts.eps.source+' · '+facts.eps.text+'달러\n'+(implied()?'상대가치 '+money(Number(implied())):'적용할 양수 PER을 입력하세요.');
  const lines=[];
  if(!fairOK(draft.fair)){result.textContent='주당 내재가치 추정액을 0보다 큰 숫자로 입력하세요. 최소 0.10달러 · 소수 둘째 자리까지';return;}
  if(draft.source)lines.push('적용 가정 · '+draft.source);
  // Integer cents and tenths of a percent avoid rounding a review threshold upward.
  const limit=valid?Math.floor(Math.round(fair*100)*(1000-Math.round(target*10))/1000)/100:null;
  if(valid)lines.push(limit>0?'재검토 가격 '+money(limit):'기준 가격이 1센트 미만입니다.');
  else if(draft.target.trim())lines.push('목표는 0% 이상 100% 미만으로 입력하세요. 소수 첫째 자리까지');
  if(privSignedIn()&&priceHeld(x)&&priceStands(P,x)&&x.value&&x.value.currency==='USD'){
   const bars=x.value.bars||[],b=bars[bars.length-1],close=b&&Number(b.close);
   if(b&&close>0&&Number.isFinite(close)&&b.day===x.value.price_day){
    lines.push(b.day+' 종가 '+money(close)+baselineBeside());
    if(x.state==='STALE')lines.push('갱신 지연 · 안전마진 계산 보류');
    else{
     lines.push('안전마진 '+finNum((1-close/fair)*100,1)+'%');
     if(limit>0)lines.push(close<=limit?'재검토 기준 도달 · 종가가 기준 이하입니다.':'재검토 가격보다 '+money(close-limit)+' 높습니다.');
    }
   }else lines.push('가격 기준일의 유효한 종가 없음 · 계산 보류');
  }else lines.push('달러 종가 확인 전 · 안전마진 계산 보류');
  result.textContent=lines.join('\n');
 }
 const labels={business:'기업',note:'안전마진',tech:'기술',why:'판단 근거'};
 // Keep the selected stance visible in the editable reason and in existing personal files.
 const stances=['기록만','관망','추가 검토','유지','축소 검토'];
 const prefix=s=>'['+s+']';
 const stance=()=>stances.find(s=>draft.why===prefix(s)||draft.why.startsWith(prefix(s)+'\n'));
 const changes=ram('');
 const decisions=stances.map((s,i)=>chip('stance-'+i,s,false,()=>{
  const before=stance(),note=before?draft.why.slice(prefix(before).length+1):draft.why;
  const next=(s===stances[0]?'':prefix(s)+(note?'\n':''))+note;
  if(next.length>400){status.textContent='판단과 변경 이유를 합쳐 400자까지 기록할 수 있습니다.';return;}
  draft.why=fields.why.value=next;status.textContent='기록 전 변경 있음';update();
 }));
 function describeChanges(){
  const active=stance()||stances[0];
  decisions.forEach((el,i)=>el.setAttribute('aria-pressed',String(stances[i]===active)));
  const prev=draft.history[0]?.values;
  const names={fair:'주당 가치',target:'목표 마진',per:'PER',source:'평가 출처',...labels};
  const diff=Object.keys(names).filter(k=>draft[k].trim()!==(prev?.[k]||'')).map(k=>names[k]);
  if((prev&&prev.model!==draft.model)||JSON.stringify(draft.assume)!==JSON.stringify(prev?.assume||{}))diff.push('모형 가정');
  changes.textContent=diff.length?(prev?'변경 항목 · ':'첫 기록 · ')+diff.join(' · '):prev?'최근 기록과 같은 입력입니다.':'기록할 항목을 입력하세요.';
 }
 function written(records=draft.history){
  return records.map(({at,values:v})=>({at,note:v.note,business:v.business,tech:v.tech,why:v.why,target:v.target,
   fair:v.source&&v.source!=='개인 파일에서 불러옴'?'':v.fair,per:v.per})).filter(x=>x.fair||x.per||x.target||x.note||x.business||x.tech||x.why);
 }
 function canKeepNotes(next){
  const rows=written(next);
  return next.length<=500&&noteRows70(rows)&&new Blob([JSON.stringify({schema:'personal-judgment/1',subject:id,rows})]).size<=1024*1024;
 }
 function mergeNotes(list){
  const before=new Set(written().map(v=>JSON.stringify(v)));
  const add=[];
  for(const item of list){
   const v=item.values,key=JSON.stringify({at:item.at,note:v.note,business:v.business,tech:v.tech,why:v.why,target:v.target,fair:v.fair,per:v.per});
   if(before.has(key))continue;
   add.push(item);before.add(key);
  }
  if(!canKeepNotes([...draft.history,...add]))return '기록 한도(500건·1MB)를 초과해 추가하지 않았습니다.';
  draft.history.push(...add);history();return add.length+'건 추가 · 이력에서 불러올 가정을 선택하세요.';
 }
 const comparison=h('div',null);
 function compareJudgments(){
  const rows=draft.history;
  comparison.replaceChildren();
  if(rows.length<2){
   if(rows.length)comparison.append(reason('두 번째 판단을 기록하면 가정과 메모의 변화를 비교할 수 있습니다.'));
   return;
  }
  // Imported timestamps are free text. Compare in the chosen order, never parse or assume chronology.
  const pick=(key,index)=>{
   const el=h('select',{dataset:{k:'judgment-'+key},onchange:paint},
    ...rows.map(({at},i)=>h('option',{value:String(i)},'#'+(i+1)+' · '+at)));
   el.value=String(index);return el;
  };
  const from=pick('from',1),to=pick('to',0),out=h('div',{'aria-live':'polite'});
  function paint(){
   if(!privSignedIn()||PV.assumptions!==saved||id!==V.path.company)return;
   if(from.value===to.value){out.replaceChildren(reason('서로 다른 두 기록을 선택하세요.'));return;}
   const pair=[rows[from.value].values,rows[to.value].values];
   const metric=(label,read,percent=false)=>{
    const [a,b]=pair.map(read);
    const fmt=(n,delta=false)=>n===null?'—':(delta&&n>0?'+':n<0?'−':'')+
     (percent?finNum(Math.abs(n)/10,1)+(delta?'%p':'%'):money(Math.abs(n)/100));
    return h('tr',null,h('th',{scope:'row'},label),...[
     fmt(a),fmt(b),fmt(a===null||b===null?null:b-a,true)].map(x=>h('td',null,ram(x))));
   };
   const cents=v=>fairOK(v.fair)?Math.round(number(v.fair)*100):null;
   const goal=v=>goalOK(v.target)?Math.round(number(v.target)*10):null;
   const threshold=v=>{
    if(cents(v)===null||goal(v)===null)return null;
    return Math.floor(cents(v)*(1000-goal(v))/1000)||null;
   };
   out.replaceChildren(h('table',{'aria-label':'내 판단 전후 비교'},
    h('thead',null,h('tr',null,...['항목','이전','이후','증감'].map(t=>h('th',{scope:'col'},t)))),
    h('tbody',null,metric('주당 가치',cents),metric('목표 마진',goal,true),metric('재검토가',threshold))),
    ...pair.map((v,i)=>h('div',{class:'sc-judgment-note'},h('b',null,i?'변경 후':'변경 전'),
     ram([rows[i?to.value:from.value].at,v.source||'직접 입력',...Object.keys(labels).filter(k=>v[k]).map(k=>labels[k]+' · '+v[k])].join('\n')))));
  }
  comparison.append(h('section',{class:'sc-judgment70'},h('strong',null,'내 판단 비교'),
   h('div',{class:'sc-value-inputs'},h('label',null,'이전',from),h('label',null,'이후',to)),
   reason('선택한 순서로 비교합니다. 파일에서 빠진 자동 산출값은 —로 표시합니다.'),out));
  paint();
 }
 function history(){
  describeChanges();compareJudgments();
  const price=reviewClose70(P,id);
  entries.replaceChildren(...draft.history.map(({at,values:v},i)=>{
   const lines=['가치 '+(v.fair?money(number(v.fair)):'미입력')+' · 목표 '+(v.target?v.target+'%':'미입력'),v.source||'직접 입력'];
   for(const k of Object.keys(labels))if(v[k])lines.push(labels[k]+' · '+v[k]);
   if(fairOK(v.fair)&&goalOK(v.target)){
    const limit=Math.floor(Math.round(number(v.fair)*100)*(1000-Math.round(number(v.target)*10))/1000)/100;
    const usable=limit>0&&Number.isFinite(price);
    lines.push(limit>0?'재검토가 '+money(limit)+' · '+(usable?PRICES[id].value.price_day+' 종가 기준 '+(price<=limit?'도달':'미도달'):'현재 판정 보류'):'재검토가 1센트 미만');
   }
   return h('details',null,h('summary',null,'#'+(i+1)+' · '+at),ram(lines.join('\n')),
    btn('assume-use-'+i,'이 가정 불러오기',()=>restore(v,'기록을 불러왔습니다. 현재 종가로 다시 계산합니다.')));
  }));
  if(!draft.history.length)entries.append(reason('이 종목에 기록한 판단이 없습니다.'));
 }
 function restore(values,message){
  Object.assign(draft,values,{manual:!!values.model,model:values.model||suggestion.method||'dcf',assume:{...values.assume},auto:{...values.auto}});model.form();
  for(const [k,el] of Object.entries(fields))el.value=draft[k];
  status.textContent=message;update();
 }
 function record(){
  if(!privSignedIn()||PV.assumptions!==saved||id!==V.path.company)return;
  const values=blank();
  for(const k of Object.keys(values))values[k]=draft[k].trim();
  if(values.fair&&!fairOK(values.fair)||values.target&&!goalOK(values.target)){
   status.textContent='주당 가치와 목표 비율의 입력 범위를 확인하세요.';return;
  }
  if(!values.fair&&!values.target&&!Object.keys(labels).some(k=>values[k])&&!Object.values(draft.assume).some(Boolean)){
   status.textContent='가정이나 메모를 먼저 입력하세요.';return;
  }
  values.model=draft.model;values.assume={...draft.assume};values.auto={...draft.auto};
  const prev=draft.history[0];
  if(prev&&Object.keys(values).every(k=>JSON.stringify(prev.values[k])===JSON.stringify(values[k]))){status.textContent='최근 판단과 같습니다.';return;}
  const next={values,at:new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST'};
  if(!canKeepNotes([next,...draft.history])){status.textContent='기록 한도(500건·1MB)와 PER 입력을 확인하세요.';return;}
  draft.history.unshift(next);
  history();status.textContent='이번 접속에만 기록했습니다 · '+draft.history.length+'건';
 }
 update();history();
 return h('div',{class:'sc-value-box'},reason('개인 가정 · QGV 제외 · 자료 다시 읽기·새로고침·연결 종료 시 가정과 이력 삭제'),
  model.node,
  h('div',{class:'sc-value-inputs'},input('fair','주당 내재가치 ($)'),input('target','목표 안전마진 (%)')),
  h('div',{class:'sc-row',role:'group','aria-label':'목표 안전마진 선택'},...picks),
  h('div',{role:'status'},result),
  h('details',null,h('summary',null,'공시 EPS × 내 PER로 비교하기'),
   reason('시장 상대가치입니다. 과거·동종 PER과 현금흐름 모형은 검증된 입력 자료가 없어 자동 산출을 보류합니다.'),
   h('div',{class:'sc-value-inputs'},input('per','내 PER (배)'),btn('assume-apply','가치에 적용',()=>{
    const v=implied();if(!v){status.textContent='EPS와 PER을 확인하세요.';return;}
    draft.fair=v;fields.fair.value=v;draft.source=source();status.textContent='비교값을 주당 가치에 적용했습니다.';update();
   })),estimate),
  h('details',null,h('summary',null,'계산 방법과 위험 점검'),
   reason('안전마진 = (1 − 종가 ÷ 주당 내재가치) × 100%. 재검토 가격 = 내재가치 × (1 − 목표 비율). 센트 미만은 버립니다.'),
   reason('실적 안정성, 부채 부담, 경기 민감도와 추정 오차를 확인해 목표를 선택하세요. 종가 도달 여부는 이 화면에서만 확인합니다.')),
  h('details',{class:'sc-memo70',ontoggle:e=>{draft.open=e.target.open;},open:!!draft.open},h('summary',null,'통합 메모 · 판단 이력'),
   h('div',{class:'sc-row',role:'group','aria-label':'내 판단'},decisions),changes,
   input('note','안전마진 근거',true),input('business','기업 분석',true),input('tech','기술적 분석',true),input('why','변경 이유와 재검토 조건',true),
   h('div',{class:'sc-row'},btn('assume-save','판단 기록',record),btn('assume-undo','되돌리기',()=>restore(draft.history[0]?.values||blank(),'마지막 기록으로 되돌렸습니다.'))),
   personalFile70('judgment',id,written,noteRows70,mergeNotes),
   h('strong',{class:'sc-history70',tabindex:'-1'},'이전 판단'),h('div',null,comparison,entries),
   h('details',null,h('summary',null,'이 종목의 가정과 이력 삭제'),btn('assume-delete','모두 삭제 확인',e=>{
    draft.history.length=0;restore(blank(),'이 종목의 기록을 삭제했습니다.');history();e.currentTarget.closest('details').open=false;
   }))),
  h('div',{'aria-live':'polite'},status));
}
// Standalone fiscal quarters only. No manufactured quarters, forward fills or return extrapolation.
function revenue70(r,f){
 const P=privSignedIn();if(!P||!f.x||f.x.trends.status!=='READY')return null;
 const rows=f.x.trends.rows.filter(x=>x.metric==='revenue'&&x.frequency==='FQ').sort((a,b)=>a.fiscal_period.end.localeCompare(b.fiscal_period.end));
 if(!rows.length)return reason('분기별 매출·주가 비교는 분기 공시 자료가 필요합니다.');
 const cv=h('canvas',{width:640,height:260,role:'img','aria-label':'분기별 매출과 종가 지수 · 값은 아래 목록에 있습니다'});
 const x=PRICES[r.company_id],bars=priceHeld(x)&&priceStands(P,x)&&x.value&&Array.isArray(x.value.bars)?x.value.bars:[],day=86400000;
 const samples=rows.map(row=>{
  const end=row.fiscal_period.end;
  const bar=bars.findLast(b=>b.day<=end);
  const price=bar&&Number.isFinite(Number(bar.close))&&Date.parse(end)-Date.parse(bar.day)<=day*6&&Number(bar.close)>0?Number(bar.close):null;
  return{end,price,rev:row.value,row};
 });
 const base=samples.find(s=>s.price>0&&s.rev>0);
 const same=rows.every((v,i)=>v.scope===rows[0].scope&&v.currency===rows[0].currency&&v.unit===rows[0].unit&&(!i||v.fiscal_period.start>rows[i-1].fiscal_period.end));
 const data=base?samples.slice(samples.indexOf(base)):[];
 const usable=same&&data.filter(s=>Number.isFinite(s.price)&&s.rev!==null&&Number.isFinite(Number(s.rev))).length>=2;
 const text=ram(!same?'매출 단위·범위 불일치 또는 기간 중복 · 지수 비교 보류':!usable?'매출과 종가가 함께 있는 분기가 2개 이상 필요합니다.':
  base.end+' = 100 · 실선 매출 / 점선 종가'+(x.state==='STALE'?' · 가격 갱신 지연':''));
 const values=ram(samples.map(s=>s.end+' · '+(s.rev===null?finWhy(s.row.reason):finVal(s.rev,s.row.unit,s.row.currency))+' / '+(s.price===null?'종가 없음':finNum(s.price,2)+' '+x.value.currency)).join('\n'));
 const select=h('select',{'aria-label':'매출과 주가 조회 분기'},...rows.map((v,i)=>h('option',{value:String(i)},v.fiscal_period.end.slice(0,7))));
 const ranges=[8,20,32].filter(n=>samples.length>n).concat(samples.length);
 let chosen=samples.length-1,period=ranges[0],xs=[];
 const buttons=ranges.map(n=>chip('rev-range-'+n,(n===samples.length?'전체 ':'')+n+'분기',n===period,()=>{period=n;inspect(Math.max(chosen,samples.length-n));}));
 const read=[ram(''),ram('')],g=cv.getContext('2d');
 const index=(v,b)=>v===null||!b?null:v/b*100;
 const delta=(a,b)=>a===null||!(b>0)?'—':((a>b?'+':'')+finNum((a/b-1)*100,1)+'%');
 function inspect(i){
  if(!Number.isInteger(i)||i<0||i>=samples.length)return;
  chosen=i;select.value=String(i);
  if(i<samples.length-period)period=ranges.find(n=>i>=samples.length-n);
  buttons.forEach((el,j)=>{el.classList.toggle('on',period===ranges[j]);el.setAttribute('aria-pressed',String(period===ranges[j]));});
  const current=samples[i],prior=(num,key)=>{
   const d=num===1?91:365;
   const match=samples.slice(0,i).filter(s=>Math.abs((Date.parse(current.end)-Date.parse(s.end))/day-d)<=18);
   return match.length===1?match[0][key]:null;
  };
  ['rev','price'].forEach((key,j)=>{
   const now=current[key],idx=usable&&i>=samples.indexOf(base)?index(now,base[key]):null;
   read[j].textContent=idx===null?'—':finNum(idx,1)+'\n전분기 '+delta(now,prior(1,key))+'\n전년 동기 '+delta(now,prior(4,key));
  });
  if(!g)return;
  g.clearRect(0,0,640,260);
  if(!usable){canvasNote(g,640,260,'비교 자료 확인 전');return;}
  const style=W.getComputedStyle(root),ink=style.getPropertyValue('--ink').trim(),accent=style.getPropertyValue('--q').trim();
  const series=samples.slice(-period),time=series.map(s=>Date.parse(s.end));
  const [a,b]=['rev','price'].map(k=>series.map(s=>s.end<base.end?null:index(s[k],base[k])));
  const points=a.concat(b).filter(Number.isFinite),lo=Math.min(100,...points),hi=Math.max(100,...points);
  const X=j=>76+503*(time[j]-time[0])/(time.at(-1)-time[0]||1),Y=v=>hi===lo?110:202-175*(v-lo)/(hi-lo);
  xs=series.map((_,j)=>X(j));
  g.save();g.font='22px sans-serif';g.fillStyle=ink;g.strokeStyle=ink;
  g.globalAlpha=.16;
  for(const y of new Set([Y(hi),Y(lo),Y(100)]))g.fillRect(76,y,503,2);
  g.fillRect(X(i-samples.length+period)-2,12,4,205);g.globalAlpha=1;
  g.fillText(finNum(hi,0),2,Y(hi)+6,68);if(lo!==hi)g.fillText(finNum(lo,0),2,Y(lo)+6,68);
  g.textAlign='center';
  let last=-100;
  xs.forEach((pos,j)=>{
   if(j===xs.length-1||pos-last>107&&xs.at(-1)-pos>107){g.fillText(series[j].end.slice(2,7),pos,246);last=pos;}
  });
  for(const [line,color,dash] of [[a,ink,[]],[b,accent,[10,6]]]){
   g.strokeStyle=color;g.fillStyle=color;g.lineWidth=3;g.setLineDash(dash);
   line.forEach((v,j)=>{
    if(!Number.isFinite(v))return;
    if(j&&Number.isFinite(line[j-1])&&time[j]-time[j-1]<130*day){
     g.beginPath();g.moveTo(X(j-1),Y(line[j-1]));g.lineTo(X(j),Y(v));g.stroke();
    }
    const radius=i===j+samples.length-period?7:4;
    if(line===b)g.fillRect(X(j)-radius,Y(v)-radius,2*radius,2*radius);
    else{g.beginPath();g.arc(X(j),Y(v),radius,0,Math.PI*2);g.fill();}
   });
  }
  g.restore();
 }
 cv.addEventListener('click',e=>{
  if(!xs.length)return;
  const rect=cv.getBoundingClientRect(),pos=(e.clientX-rect.left)*640/rect.width;
  inspect(samples.length-period+xs.reduce((best,v,j)=>Math.abs(v-pos)<Math.abs(xs[best]-pos)?j:best,0));
 });
 select.addEventListener('change',()=>inspect(Number(select.value)));inspect(chosen);
 return h('div',{class:'sc-rev70'},h('h3',{class:'sc-fc-title'},'매출·주가 추이'),text,
  h('div',{class:'sc-row',role:'group','aria-label':'조회 기간'},...buttons),
  h('div',{class:'sc-read70','aria-live':'polite'},select,...read.map((v,j)=>h('div',null,h('b',null,j?'■ 주가':'● 매출'),v))),cv,
  h('details',null,h('summary',null,'분기 마감일별 매출 / 종가'),values),
  reason('분기 말까지 7일 이내 마지막 관측 종가 · 주식 분할 등의 영향 가능 · 매출은 해당 분기의 사후 공시값'+baselineBeside()));
}
// Compare only two reports already accepted by the current signed-in reader.
// Fiscal end months must match. Never replace a missing quarter with an annual figure.
function peerQuarter70(r){
 if(!privOnly()||!privSignedIn())return null;
 const id=r.company_id,ref=PV.comparison70,other=ref&&M.byId.get(ref);
 const pin=btn('compare-pin',ref===id?'비교 기준 해제':other?'이 기업으로 기준 변경':'비교 기준으로 선택',()=>{
  PV.comparison70=ref===id?null:id;render();
 });
 if(!other||id===ref)return h('div',null,pin,ref===id?reason('다른 기업을 검색하면 두 기업의 점수와 같은 달에 마감한 분기 실적을 비교합니다.'):null);
 const grid=(labels,rows)=>h('div',{class:'tbl-wrap',dataset:{pairGrid:''}},h('table',{class:'sc-stats sc-co-scores'},
  h('thead',null,h('tr',null,...labels.map(t=>h('th',{scope:'col'},t)))),
  h('tbody',null,...rows.map(([name,a,b])=>h('tr',null,h('th',{scope:'row'},name),h('td',null,ram(a)),h('td',null,ram(b)))))));
 const heads=['항목',codeOf(other),codeOf(r)],score=(c,k)=>c[k]!=null&&c[k]!==''&&Number.isFinite(Number(c[k]))?fx(Number(c[k]),1):'—';
 const scores=grid(heads,['total','q','g','v'].map((k,i)=>[['종합','품질','성장','가치'][i],score(other,k),score(r,k)]));
 const get=c=>(finOf(c).x?.trends?.rows||[]).filter(x=>x.frequency==='FQ'&&x.metric===(V.finTrend||'revenue'));
 const a=get(other),b=get(r);
 const match=x=>a.filter(y=>y.fiscal_period.end.slice(0,7)===x.fiscal_period.end.slice(0,7)&&y.scope===x.scope&&y.currency===x.currency&&y.unit===x.unit&&x.period_basis===y.period_basis);
 const show=x=>x.value===null?'—':finVal(x.value,x.unit,x.currency);
 const rows=b.slice().sort((x,y)=>y.fiscal_period.end.localeCompare(x.fiscal_period.end)).flatMap(x=>{
  const hits=match(x);
  return hits.length===1?[[x.fiscal_period.end.slice(0,7),show(hits[0]),show(x)]]:[];
 });
 return h('div',{class:'sc-fc'},h('h3',{class:'sc-fc-title'},'기업 비교 · '+other.display_name+' / '+r.display_name),
  scores,h('p',{class:'reason'},'분기 마감월 · '+FIN_KO[V.finTrend||'revenue']+((V.finTrend==='roic')?' · 최근 4분기':'')+' · 아래 추세에서 지표 선택'),
  rows.length?grid(['마감월',...heads.slice(1)],rows):reason('마감월·단위·통화·범위가 일치하는 분기가 없습니다.'),
  h('div',{class:'sc-row'},pin,btn('compare-clear','비교 종료',()=>{PV.comparison70=null;render();})));
}
function coreCharts(company){
 const item=(k,no,title,q,body)=>h('div',{class:'sc-fc sc-cc',dataset:{coreChart:k}},h('h3',{class:'sc-fc-title'},no+' '+title),h('p',{class:'sc-fc-line'},q),...body);
 // A reason that holds for the whole company (no file, outside it, example data) is said once here; the frames show a dash.
 const f=finOf(company);
 return card('core',{label:'핵심 차트'},head('핵심 차트'),reason('실적 → 경쟁력 → 주가 반응 → 실적 기대'),peerQuarter70(company),privOnly()&&M.live?null:revenue70(company,f),
  f.x?null:h('p',{class:'pending',dataset:{finWhy:''}},'① · ② · ④ '+f.why),
  h('div',{class:'sc-five'},
   item('fund','①','펀더멘털 추세','실적이 길게 좋아지고 있는가 · 매출, EPS, 영업이익률, FCF 마진, ROIC',finTrend(company)),
   item('comp','②','경쟁 성장 비교',privOnly()&&M.live?'분기 지수와 연간 성장률을 구분해 비교합니다.':'경쟁자보다 빠르게 성장하는가 · 최근 3년 연평균 성장률',finGrowth(company)),
   eventsBlock(),
   item('guide','④','실적 기대','회사 전망 대비 실제',finGuide(company))));
}
function analysisCards(){
 const item=(k,title,line,to,label,cls)=>h('div',{class:'sc-fc'+(cls?' '+cls:''),dataset:{analysis:k}},h('h3',{class:'sc-fc-title'},title),h('p',{class:'sc-fc-line'},line),
  btn('an-'+k,'→ '+label,()=>tab(to),{class:'sc-go'}));
 return card('analysis',{label:'다섯 가지 분석'},head('다섯 가지 분석'),reason('QGV는 위 요약 카드 · 나머지 네 가지'),
  h('div',{class:'sc-five'},
   item('technical','기술적 분석',pz('가격에서 나온 값은 비공개 구역에만 나옵니다.','가격에서 나온 지표와 차트는 기술 탭에서 봅니다.'),'technical','지표 · 차트'),
   item('macro','매크로',macroBrief(),'macro','근거 · 내 판단'),
   item('news','이 기업 소식',newsBrief(),'news','공시 · 뉴스'),
   item('portfolio','내 포트폴리오에서','보유와 비중은 포트폴리오 탭에서 봅니다 · 연결 전','portfolio','보유 · 비중','sc-mine')));
}
function moreCard(){
 const sec=(k,title,...kids)=>h('details',{class:'sc-more-item',dataset:{more:k}},h('summary',null,title),h('div',{class:'sc-more-body'},...kids));
 return card('more',{label:'기업 더 알기'},head('기업 더 알기'),reason('QGV 점수에는 들어가지 않습니다.'),
  sec('business','사업·미션',slot('business','무엇을 팔고 누구에게서 돈을 받는지, 회사가 밝힌 장기 목표')),
  sec('intangible','무형가치·정성 분석',slot('intangible','경영진·자본배분, 기업문화, 혁신·기술력, 브랜드·고객관계 · 즐겨찾기와 보유 기업만')),
  sec('margin','안전마진',valueBox70()),
  sec('regions','매출 지역 비중',slot('regions','연례 보고서의 부문 자료에서 뽑음')));
}
/* ---------- 관계망 (시안 v47 relMini · relCard; Codex part relationshipView #768) ----------
   Public relation facts only: the part accepts a file whose every line is FACT and publicAllowed, so this card shows no count
   of inferred or unverified relations (there is none to count). Read once per visit through the site's own reader
   (IS2Scope.live.loadRelations, Main's read path; this bundle names no data file). Company home: the 1단계 picture and a way to
   the 뉴스·공시 tab; 뉴스·공시 tab with a company: the big picture (1단계 · 2단계), kind chips, a list view, zoom, drag, and the
   facts of the picked dot or line. Not a score input; no good/bad or probability words. */
const REL_KINDS=[['ownership_5pct','5% 이상 보유',{w:3},'굵은 실선 · 보유자 → 기업'],['subsidiary','모회사·자회사',{w:3,arrow:1},'굵은 화살표 · 모회사 → 자회사'],
 ['manager_holding','운용사 보유',{w:1.6,dash:'8 3'},'긴 점선 · 운용사 → 기업'],['supplier_customer','사 오는 곳·파는 곳',{w:1.6,arrow:1},'가는 화살표 · 가리키는 쪽이 고객'],
 ['competitor','경쟁',{w:1.6,dash:'3 5'},'점선 · 서로 경쟁']];
const REL_KIND=new Map(REL_KINDS.map(k=>[k[0],k]));
let REL={state:'idle',reason:null,doc:null,api:null};
V.rel={depth:1,off:new Set(),sel:null,edge:null,view:'graph',zoom:1};
const relLive=()=>!!(M&&M.live&&S.live&&typeof S.live.loadRelations==='function');
function askRel(){
 if(REL.state!=='idle'||!relLive())return;
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.relationshipView;
 if(!Part||typeof Part.load!=='function'||typeof Part.around!=='function'){REL={state:'failed',reason:'RELATION_READER_MISSING',doc:null,api:null};return;}
 REL={state:'loading',reason:null,doc:null,api:null};
 const done=(r)=>{REL=r&&r.ok&&r.doc?{state:'ready',reason:null,doc:r.doc,api:Part}:{state:'failed',reason:r&&r.reason?r.reason:'RELATION_UNAVAILABLE',doc:null,api:null};
  if(V.tab==='news'||(V.path.company!==null&&V.tab==='leaderboard'))render();};
 S.live.loadRelations({Part,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
// The part's picture around this company, or a sentence why there is none.
function relOf(company,depth){
 if(!M||!M.live)return{why:'예시 자료에는 관계가 없습니다'};
 if(!relLive())return{why:'준비 중 · 관계 자료 게시 전'};
 if(REL.state==='idle'||REL.state==='loading')return{why:'읽는 중'};
 if(REL.state!=='ready')return{why:'관계 자료를 읽지 못했습니다'};
 let g=null;try{g=REL.api.around(REL.doc,company.company_id,depth);}catch(_){g=null;}
 return g?{g}:{why:'관계 자료 대상이 아닌 기업입니다'};
}
const REL_STATE={NOT_COLLECTED:'아직 모으지 않은 기업입니다',PARTIAL:'일부 문서만 모았습니다',UNAVAILABLE:'자료를 확인할 수 없습니다',REVIEWED:null};
// What is drawn: the part's lines of the kinds left on, and the dots still reachable from the centre through them.
// The kind chips live on the 뉴스·공시 card only; the company home's small picture always takes every kind (off = none).
function relView(g,off){
 const edges=g.edges.filter(e=>!off.has(e.kind)),dist=new Map([[g.centerId,0]]);
 for(let changed=true;changed;){changed=false;for(const e of edges){const a=dist.get(e.from),b=dist.get(e.to);
  if(a!==undefined&&b===undefined){dist.set(e.to,a+1);changed=true;}else if(b!==undefined&&a===undefined){dist.set(e.from,b+1);changed=true;}}}
 const byId=new Map(g.nodes.map(n=>[n.id,n]));
 const nodes=[...dist.keys()].filter(id=>byId.has(id)).map(id=>({...byId.get(id),d:dist.get(id)}));
 const keep=new Set(nodes.map(n=>n.id));
 return{nodes,edges:edges.filter(e=>keep.has(e.from)&&keep.has(e.to)),byId:new Map(nodes.map(n=>[n.id,n])),me:g.centerId};
}
// Words for a line seen from one of its two dots.
function relWord(e,from){
 const mine=e.from===from;
 switch(e.kind){
  case 'supplier_customer':return mine?'파는 곳':'사 오는 곳';
  case 'subsidiary':return mine?'자회사':'모회사';
  case 'ownership_5pct':return mine?'5% 이상 보유 중':'5% 이상 보유자';
  case 'manager_holding':return mine?'보유 보고한 기업':'보고한 운용사';
  default:return '경쟁';
 }
}
// Positions by dot id in prototype-free stores: a summary id such as constructor or __proto__ must not find an inherited value.
const REL_POS=Object.create(null);
function relLayout(view,w,hh,key){
 const P=REL_POS[key]||(REL_POS[key]=Object.create(null)),cx=w/2,cy=hh/2;let fresh=false;
 view.nodes.forEach((n,i)=>{if(P[n.id])return;fresh=true;if(n.d===0){P[n.id]={x:cx,y:cy};return;}
  const a=i*2.399963+(n.d-1)*0.7,rd=(n.d===1?0.30:0.44)*Math.min(w,hh*1.25);P[n.id]={x:cx+Math.cos(a)*rd,y:cy+Math.sin(a)*rd*0.82};});
 const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 if(fresh)for(let it=0;it<260;it++)for(const n of view.nodes){
  if(n.d===0)continue;const pa=P[n.id];let fx=0,fy=0;
  for(const o of view.nodes){if(o===n)continue;const pb=P[o.id],dx=pa.x-pb.x,dy=(pa.y-pb.y)*1.9,d2=dx*dx+dy*dy+0.01,f=Math.min(7600/d2,7),d=Math.sqrt(d2);fx+=dx/d*f;fy+=dy/d*f;}
  for(const e of view.edges){const other=e.from===n.id?e.to:e.to===n.id?e.from:null;if(!other)continue;const po=P[other],dx=po.x-pa.x,dy=po.y-pa.y,d=Math.sqrt(dx*dx+dy*dy)||1,L0=n.d===2||view.byId.get(other).d===2?70:104;fx+=dx/d*(d-L0)*0.05;fy+=dy/d*(d-L0)*0.05;}
  pa.x=clamp(pa.x+fx,34,w-34);pa.y=clamp(pa.y+fy,18,hh-30);
 }
 return P;
}
function relIcon(kind){
 const t=REL_KIND.get(kind)[2];
 return h('svg:svg',{width:'28',height:'10','aria-hidden':'true',class:'sc-rel-ico'},
  h('svg:line',{x1:'1',y1:'5',x2:t.arrow?'20':'27',y2:'5',stroke:'currentColor','stroke-width':String(t.w),...(t.dash?{'stroke-dasharray':t.dash}:{})}),
  t.arrow?h('svg:path',{d:'M19 1l8 4-8 4z',fill:'currentColor'}):null);
}
const relCut=(s,m)=>s.length>m?s.slice(0,m-1)+'…':s;
const relRad=(n)=>n.d===0?17:n.d===2?7:11;
const relNodeCls=(n)=>n.kind==='issuer'?'':String(n.kind).indexOf('manager')>=0?' mgr':' ext';
function relSvg(company,view,size){
 const big=size==='big',w=340,hh=big?(V.rel.depth===2?520:380):240,key=company.company_id+'|'+size+'|'+(big?V.rel.depth:1)+'|'+(big?[...V.rel.off].sort().join(','):''),P=relLayout(view,w,hh,key);
 const sel=big?V.rel.sel:null,se=big?V.rel.edge:null,any=!!(sel||se);
 const near=(id)=>!any||id===sel||(sel&&view.edges.some(e=>(e.from===sel&&e.to===id)||(e.to===sel&&e.from===id)))||(se&&view.edges.some(e=>e.id===se&&(e.from===id||e.to===id)));
 const lines=[],labels=[],dots=[];
 for(const e of view.edges){
  const a=P[e.from],b=P[e.to],t=REL_KIND.get(e.kind)[2],dx=b.x-a.x,dy=b.y-a.y,d=Math.sqrt(dx*dx+dy*dy)||1,ra=relRad(view.byId.get(e.from))+2,rb=relRad(view.byId.get(e.to))+(t.arrow?5:2);
  const x1=a.x+dx/d*ra,y1=a.y+dy/d*ra,x2=b.x-dx/d*rb,y2=b.y-dy/d*rb,hot=(sel&&(e.from===sel||e.to===sel))||se===e.id;
  const at={x1:x1.toFixed(1),y1:y1.toFixed(1),x2:x2.toFixed(1),y2:y2.toFixed(1)};
  lines.push(h('svg:line',{class:'sc-rel-e'+(se===e.id?' on':'')+(any&&!hot?' dimd':''),dataset:{relFrom:e.from,relTo:e.to},'stroke-width':String(t.w),...(t.dash?{'stroke-dasharray':t.dash}:{}),...at,...(t.arrow?{'marker-end':'url(#sc-rel-ah-'+size+')'}:{})}));
  if(big)lines.push(h('svg:line',{class:'sc-rel-hit',dataset:{relEdge:e.id,relFrom:e.from,relTo:e.to},...at,onclick:()=>{V.rel.edge=V.rel.edge===e.id?null:e.id;V.rel.sel=null;render();}}));
  if(big&&hot)labels.push(h('svg:text',{class:'sc-rel-elab',x:((x1+x2)/2).toFixed(1),y:(Math.abs(y1-y2)<65?Math.max(14,Math.min(y1,y2)-15):(y1+y2)/2-5).toFixed(1),'text-anchor':'middle'},REL_KIND.get(e.kind)[1]));
 }
 const slot=new Map(view.nodes.map((n,i)=>[n.id,i]));
 for(const n of [...view.nodes].sort((a,b)=>b.d-a.d)){
  const p=P[n.id],r=relRad(n);
  const pick=()=>{if(!big){tab('news');return;}V.rel.sel=V.rel.sel===n.id?null:n.id;V.rel.edge=null;render();};
  const g=h('svg:g',{class:'sc-rel-nd'+(n.d===0?' me':'')+relNodeCls(n)+(n.d===2?' far':'')+(sel===n.id?' sel':'')+(near(n.id)?'':' dimd'),dataset:{relNode:n.id,k:'rel'+size+'-'+slot.get(n.id)},
   transform:'translate('+p.x.toFixed(1)+','+p.y.toFixed(1)+')',role:'button',tabindex:'0','aria-label':n.label+(big?'':' · 뉴스·공시·관계망에서 크게 보기'),
   onkeydown:(ev)=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pick();}}},
   h('svg:circle',{r:String(r)}),relNodeCls(n)===' mgr'?h('svg:circle',{class:'in',r:String(r-3.5)}):null,
   h('svg:text',{y:String(r+12),'text-anchor':'middle'},relCut(n.label,n.d===0?9:n.d===2?5:7)));
  relDrag(g,n.id,P,w,hh,pick);
  dots.push(g);
 }
 const vb='0 0 '+w+' '+hh;
 const svg=h('svg:svg',{class:'sc-rel-g',dataset:{relSvg:size},viewBox:vb,role:'group','aria-label':company.display_name+' 관계 그림'},
  h('svg:defs',null,h('svg:marker',{id:'sc-rel-ah-'+size,viewBox:'0 0 10 10',refX:'9',refY:'5',markerWidth:'7',markerHeight:'7',markerUnits:'userSpaceOnUse',orient:'auto'},h('svg:path',{class:'sc-rel-ah',d:'M0 0L10 5L0 10z'}))),
  ...lines,...labels,...dots);
 if(big)relNavigate70(svg,w,hh,any);
 const zoom=(k,label,f)=>h('button',{type:'button',dataset:{k:'relzoom-'+k},'aria-label':label,onclick:()=>{V.rel.zoom=f(V.rel.zoom);if(k==='fit')V.rel.pan=null;render();}},k==='in'?'+':k==='out'?'−':'⤢');
 return h('div',{class:'sc-rel-stage'},svg,big?h('div',{class:'sc-rel-zoom'},zoom('in','확대',z=>Math.min(3,z*1.25)),zoom('out','축소',z=>Math.max(0.6,z/1.25)),zoom('fit','전체 보기',()=>1)):null,big?reason('배경 드래그 · 두 손가락 또는 휠로 확대 · 방향키로 이동'):null);
}
// Keep the camera separate from individual dot positions. Only the full graph navigates.
function relNavigate70(svg,w,hh,selected){
 const state=V.rel,points=new Map(),center=state.pan||(state.pan={x:w/2,y:hh/2});
 const paint=()=>{
  const dx=w/state.zoom,dy=hh/state.zoom;
  center.x=Math.max(0,Math.min(w,center.x));center.y=Math.max(0,Math.min(hh,center.y));
  svg.setAttribute('viewBox',[center.x-dx/2,center.y-dy/2,dx,dy].map(n=>n.toFixed(1)).join(' '));
 };
 paint();
 const zoomAt=(factor,x,y)=>{
  const p=svg.createSVGPoint();p.x=x;p.y=y;
  const m=svg.getScreenCTM();if(!m)return;
  const q=p.matrixTransform(m.inverse()),old=state.zoom;
  state.zoom=Math.max(.6,Math.min(3,old*factor));
  center.x+=(q.x-center.x)*(1-old/state.zoom);center.y+=(q.y-center.y)*(1-old/state.zoom);
  paint();
 };
 svg.addEventListener('wheel',e=>{
  if(e.ctrlKey||!e.deltaY)return;
  e.preventDefault();zoomAt(e.deltaY<0?1.1:1/1.1,e.clientX,e.clientY);
 },{passive:false});
 svg.setAttribute('tabindex','0');
 svg.addEventListener('keydown',e=>{
  const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'),dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp');
  if(!dx&&!dy)return;
  e.preventDefault();center.x+=32*dx/state.zoom;center.y+=32*dy/state.zoom;paint();
 });
 let moved=false;
 svg.addEventListener('pointerdown',e=>{
  if(e.button!==0||points.size>=2||e.target.closest('[data-rel-node],[data-rel-edge]'))return;
  points.set(e.pointerId,e);moved=points.size>1;
  try{svg.setPointerCapture(e.pointerId);}catch(_){}
 });
 svg.addEventListener('pointermove',e=>{
  const prev=points.get(e.pointerId);if(!prev)return;
  const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
  if(!moved&&Math.hypot(dx,dy)<5)return;
  moved=true;points.set(e.pointerId,e);
  if(points.size===2){
   const other=[...points.values()].find(pt=>pt.pointerId!==e.pointerId);
   const dist=pt=>Math.hypot(pt.clientX-other.clientX,pt.clientY-other.clientY);
   if(dist(prev)>1)zoomAt(dist(e)/dist(prev),(e.clientX+other.clientX)/2,(e.clientY+other.clientY)/2);
  }else{
   const m=svg.getScreenCTM();if(!m||!m.a)return;
   center.x-=dx/m.a;center.y-=dy/m.a;paint();
  }
 });
 const end=e=>{
  if(!points.delete(e.pointerId))return;
  if(e.type==='pointerup'&&!moved&&selected){state.sel=null;state.edge=null;render();}
 };
 for(const kind of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(kind,end);
 if(!selected)for(const g of svg.querySelectorAll('[data-rel-node]')){
  g.addEventListener('pointerenter',e=>{
   if(e.pointerType!=='mouse'||e.buttons)return;
   const id=g.dataset.relNode,adj=new Set([id]);
   for(const line of svg.querySelectorAll('.sc-rel-e')){
    const {relFrom:a,relTo:b}=line.dataset;
    if(a===id||b===id){adj.add(a);adj.add(b);}else line.classList.add('dimd');
   }
   for(const node of svg.querySelectorAll('[data-rel-node]'))if(!adj.has(node.dataset.relNode))node.classList.add('dimd');
  });
  g.addEventListener('pointerleave',()=>{for(const el of svg.querySelectorAll('.dimd'))el.classList.remove('dimd');});
 }
}
// Drag moves that dot only (its lines follow); a press that hardly moved counts as a tap.
function relDrag(g,id,P,w,hh,tap){
 g.addEventListener('pointerdown',(ev)=>{
  const svg=g.ownerSVGElement;if(!svg)return;const box=svg.getBoundingClientRect(),vb=svg.viewBox.baseVal,k=box.width?vb.width/box.width:1;
  let x0=ev.clientX,y0=ev.clientY,moved=false;const pid=ev.pointerId;try{g.setPointerCapture(pid);}catch(_){}
  const move=(e)=>{if(e.pointerId!==pid)return;const dx=e.clientX-x0,dy=e.clientY-y0;if(!moved&&dx*dx+dy*dy<36)return;moved=true;e.preventDefault();
   const p=P[id];p.x=Math.max(30,Math.min(w-30,p.x+dx*k));p.y=Math.max(14,Math.min(hh-14,p.y+dy*k));x0=e.clientX;y0=e.clientY;
   g.setAttribute('transform','translate('+p.x.toFixed(1)+','+p.y.toFixed(1)+')');
   for(const l of svg.querySelectorAll('line[data-rel-from]')){if(l.dataset.relFrom===id){l.setAttribute('x1',p.x);l.setAttribute('y1',p.y);}if(l.dataset.relTo===id){l.setAttribute('x2',p.x);l.setAttribute('y2',p.y);}}};
  const up=(e)=>{if(e.pointerId!==pid)return;g.removeEventListener('pointermove',move);g.removeEventListener('pointerup',up);g.removeEventListener('pointercancel',up);if(moved)render();else if(e.type==='pointerup')tap();};
  g.addEventListener('pointermove',move,{passive:false});g.addEventListener('pointerup',up);g.addEventListener('pointercancel',up);
  ev.preventDefault();
 });
 // A tap without a pointer (keyboard is handled by keydown) still selects.
 g.addEventListener('click',(ev)=>{if(ev.detail===0)tap();});
}
// Focus keys are positions, never the summary's ids (the page restores focus by a [data-k="…"] lookup).
function relLine(e,from,view){
 const other=view.byId.get(e.from===from?e.to:e.from);
 return h('li',null,h('button',{type:'button',dataset:{k:'relline-'+view.edges.indexOf(e),relLine:e.id},onclick:()=>{V.rel.edge=e.id;V.rel.sel=null;render();}},
  h('span',{class:'pill'},relWord(e,from)),h('span',null,other.label+' · 근거 문서일 '+e.documentDate)));
}
function relInfo(view){
 const se=V.rel.edge&&view.edges.find(e=>e.id===V.rel.edge);
 if(se){const a=view.byId.get(se.from),b=view.byId.get(se.to);
  return h('div',{class:'sc-rel-info',dataset:{relInfo:'edge'},'aria-live':'polite'},h('h3',{class:'sc-rel-sec'},a.label+(se.kind==='competitor'?' — ':' → ')+b.label),
   h('p',null,h('span',{class:'pill'},REL_KIND.get(se.kind)[1]),' 확인된 사실'),h('p',{class:'reason'},'근거 문서일 '+se.documentDate),
   h('div',{class:'sc-row'},btn('relsel-a',a.label,()=>{V.rel.sel=a.id;V.rel.edge=null;render();}),btn('relsel-b',b.label,()=>{V.rel.sel=b.id;V.rel.edge=null;render();})));}
 const id=V.rel.sel&&view.byId.has(V.rel.sel)?V.rel.sel:view.me,n=view.byId.get(id),es=view.edges.filter(e=>e.from===id||e.to===id);
 const co=n.companyId&&M.byId.has(n.companyId)&&id!==view.me?n.companyId:null;
 return h('div',{class:'sc-rel-info',dataset:{relInfo:'node'},'aria-live':'polite'},h('h3',{class:'sc-rel-sec'},n.label),
  h('p',{class:'reason'},(id===view.me?'지금 가운데 기업':'가운데에서 '+n.d+'단계')+' · 이어진 곳 '+es.length+'개'+(V.rel.sel?'':' · 점이나 선을 눌러 보세요')+(n.kind==='issuer'?'':' · 목록 밖')),
  es.length?h('ul',{class:'sc-rel-list'},es.map(e=>relLine(e,id,view))):null,
  co?h('div',{class:'sc-row'},btn('relopen','여기를 가운데로 · 기업 열기',()=>{V.rel.sel=null;V.rel.edge=null;openCompany(co);},{class:'btn solid sc-btn'})):null);
}
// The list view: every line drawn, one row each (the same facts as the picture, readable without it).
function relList(view){
 return h('ul',{class:'sc-rel-list',dataset:{relListView:''}},view.edges.map((e,i)=>{const a=view.byId.get(e.from),b=view.byId.get(e.to);
  return h('li',null,h('button',{type:'button',dataset:{k:'relrow-'+i,relRow:e.id},onclick:()=>{V.rel.edge=e.id;V.rel.sel=null;V.rel.view='graph';render();}},
   h('span',{class:'pill'},REL_KIND.get(e.kind)[1]),h('span',null,a.label+(e.kind==='competitor'?' — ':' → ')+b.label+' · '+e.documentDate)));}));
}
const relCutNote=(g)=>{const n=Object.values(g.truncated||{}).reduce((s,x)=>s+(Number(x)||0),0);return n?reason('점은 가운데 포함 40곳까지만 · 더 있는 선 '+n+'건은 그리지 않았습니다'):null;};
function relEmpty(g,view){
 const st=REL_STATE[g.collectionState];
 if(view.edges.length)return st?reason(st):null;
 return h('p',{class:'pending',dataset:{relEmpty:g.collectionState}},st||(g.edges.length?'고른 종류에 해당하는 관계가 없습니다':'검토한 범위 안에서 확인된 관계 0건'));
}
const REL_NOTE_Z='관계망은 QGV 점수에 들어가지 않습니다 · 공개 구역에는 근거 문서가 확인된 사실만 나옵니다 · 색이 아니라 선 모양과 이름표로 종류를 구분합니다';
const REL_NOTE_P='관계망은 QGV 점수에 들어가지 않습니다 · 근거 문서가 확인된 사실만 나옵니다 · 색이 아니라 선 모양과 이름표로 종류를 구분합니다';
// Company home: the 1단계 picture, small.
function relMini(company){
 const r=relOf(company,1),go=h('div',{class:'sc-row'},btn('relgo','→ 뉴스·공시·관계망에서 크게 보기',()=>tab('news'),{class:'btn sc-btn sc-go'}));
 if(!r.g)return card('rel',{label:'관계망',cls:'sc-rel'},head('관계망'),h('p',{class:'pending',dataset:{relWhy:''}},r.why));
 const view=relView(r.g,new Set());
 return card('rel',{label:'관계망',cls:'sc-rel'},head('관계망',h('span',{class:'sub',dataset:{relCount:''}},'관계 '+view.edges.length+'건')),
  view.edges.length?relSvg(company,view,'mini'):null,relEmpty(r.g,view),go);
}
// 뉴스·공시 tab with a company: the big picture.
function relCard(company){
 if(V.rel.co!==company.company_id){V.rel.co=company.company_id;V.rel.sel=null;V.rel.edge=null;V.rel.zoom=1;V.rel.pan=null;}
 const r=relOf(company,V.rel.depth);
 if(!r.g)return card('rel',{label:'관계망',cls:'sc-rel'},head('관계망 · '+company.display_name),h('p',{class:'pending',dataset:{relWhy:''}},r.why),reason(pz(REL_NOTE_Z,REL_NOTE_P)));
 const view=relView(r.g,V.rel.off);
 const seg=(k,label,on,f)=>h('button',{type:'button',dataset:{k},'aria-pressed':String(on),onclick:f},label);
 return card('rel',{label:'관계망',cls:'sc-rel'},head('관계망 · '+company.display_name,h('span',{class:'sub',dataset:{relCount:''}},'관계 '+view.edges.length+'건')),
  h('div',{class:'sc-row'},
   h('div',{class:'sc-seg',role:'group','aria-label':'보기'},seg('relv-graph','그림',V.rel.view==='graph',()=>{V.rel.view='graph';render();}),seg('relv-list','목록',V.rel.view==='list',()=>{V.rel.view='list';render();})),
   h('div',{class:'sc-seg',role:'group','aria-label':'범위'},seg('reld-1','1단계',V.rel.depth===1,()=>{V.rel.depth=1;V.rel.pan=null;V.rel.zoom=1;V.rel.sel=null;V.rel.edge=null;render();}),seg('reld-2','2단계',V.rel.depth===2,()=>{V.rel.depth=2;V.rel.pan=null;V.rel.zoom=1;V.rel.sel=null;V.rel.edge=null;render();}))),
  h('div',{class:'sc-row sc-rel-kinds',role:'group','aria-label':'관계 종류'},REL_KINDS.map(k=>chip('relk-'+k[0],[relIcon(k[0]),k[1],h('small',{'aria-label':'직접 관계 건수'},String(r.g.edges.filter(e=>e.kind===k[0]&&(e.from===view.me||e.to===view.me)).length))],!V.rel.off.has(k[0]),()=>{V.rel.off.has(k[0])?V.rel.off.delete(k[0]):V.rel.off.add(k[0]);V.rel.sel=null;V.rel.edge=null;render();},{title:k[3]}))),
  relEmpty(r.g,view),
  view.edges.length?(V.rel.view==='list'?relList(view):h('div',{class:'sc-rel-grid'},relSvg(company,view,'big'),relInfo(view))):null,
  relCutNote(r.g),reason(pz(REL_NOTE_Z,REL_NOTE_P)));
}
/* ---------- 관계 요약 (시안 v47 뉴스·공시 · 전체 시장; Codex relationshipView.sectorPairs #786) ----------
   Supplier → customer facts across the whole public relation file, counted by sector pair (published classification: each row's
   sector_id, names from M.sectors). The public zone shows facts only, so this card never shows inferred or unverified counts
   (시안's 추론 · 미확인 numbers belong to no public card). No company rows, no price. While the classification is not published
   the card says it cannot group by sector instead of guessing. */
function relSectorMap(){
 const m=new Map();
 for(const r of M.rows)if(r&&r.company_id&&r.sector_id&&M.sectors&&M.sectors.has(r.sector_id))m.set(r.company_id,r.sector_id);
 return m;
}
function relSummaryCard(){
 if(scope().kind!=='market'||!M||!M.live)return null;
 const P=W.IS2ScopeParts&&W.IS2ScopeParts.relationshipView;
 const head2=h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},'관계 요약'),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',rsChip:''}},'사고파는 관계 · 사실만'));
 const why=(t)=>card('relsum',{label:'관계 요약'},head2,h('p',{class:'pending',dataset:{rsWhy:''}},t));
 if(!relLive())return why('준비 중 · 관계 자료 게시 전');
 if(REL.state==='idle'||REL.state==='loading')return why('읽는 중');
 if(REL.state!=='ready'||!P)return why('관계 자료를 읽지 못했습니다');
 if(typeof P.sectorPairs!=='function')return why('준비 중 · 관계 요약 부품 게시 전');
 const map=relSectorMap();
 if(!map.size)return why('섹터 분류가 아직 게시되지 않아 섹터끼리 묶을 수 없습니다');
 let res=null;try{res=P.sectorPairs(REL.doc,map);}catch(_){res=null;}
 if(!res)return why('관계 자료를 읽지 못했습니다');
 const name=(id)=>M.sectors.get(id)?M.sectors.get(id).name:id,total=res.pairs.reduce((s,p)=>s+p.count,0);
 const top=[...res.pairs].sort((a,b)=>b.count-a.count||(a.fromSector<b.fromSector?-1:a.fromSector>b.fromSector?1:a.toSector<b.toSector?-1:1)).slice(0,8);
 return card('relsum',{label:'관계 요약'},head2,
  h('p',{class:'sc-rs-total',dataset:{rsTotal:''}},'공급 관계 ',h('b',null,(total+res.unclassified)+'건'),' · 섹터로 묶인 '+total+'건'+(res.unclassified?' · 섹터 미확인 '+res.unclassified+'건':'')),
  top.length?[h('p',{class:'sub'},'섹터 사이의 흐름 (파는 섹터 → 사 가는 섹터)'),
   h('ul',{class:'sc-rs-list'},top.map(p=>h('li',{dataset:{rsPair:p.fromSector+'>'+p.toSector}},h('span',null,name(p.fromSector)+' → '+name(p.toSector)+(p.fromSector===p.toSector?' (같은 섹터 안)':'')),h('b',null,p.count+'건'))))]
   :h('p',{class:'pending',dataset:{rsEmpty:''}},'섹터끼리 묶인 공급 관계가 없습니다'),
  reason('근거 문서가 확인된 공급 사실만 셉니다(선 하나가 1건) · 이 범위에서는 그물 그림을 그리지 않습니다. 기업을 열면 그 기업을 가운데 둔 관계를 볼 수 있습니다 · 관계는 점수에 들어가지 않습니다'));
}
/* ---------- 뉴스·공시 (spec v7 §6, owner 12/5; public zone, real data): one list, newest first, of 공시·확정 (SEC 8-K) and
   뉴스·신호 (GDELT, company IR) for the companies of this scope, read by the site's own readers (IS2Scope.live.loadNews). Title,
   link, time, company and classification only; no score is touched. The public files cover a fixed company list today, so the
   card says how many companies are collected; a company outside it says so instead of showing an empty list as "no news". */
const NEWS_PAGE=30;
const utc=(v)=>typeof v==='string'&&v.length>=16?v.slice(0,16).replace('T',' ')+' UTC':'시각 없음';
function newsBasis(){
 if(NEWS.state==='ready'){const a=[NEWS.sec&&NEWS.sec.as_of,NEWS.news&&NEWS.news.as_of].filter(Boolean).sort();return a.length?'수집 기준 '+utc(a[a.length-1]):'수집 기준 없음';}
 return NEWS.state==='failed'?'읽지 못함':'읽는 중';
}
function askOperating(){
 if(OP.state!=='idle')return;
 OP={state:'loading',reason:null,data:null,api:null};
 const done=(r)=>{OP=r&&r.ok?{state:'ready',reason:null,data:r.data,api:r.api}:{state:'failed',reason:r&&r.reason?r.reason:'OPERATING_UNAVAILABLE',data:null,api:null};if(V.tab==='news'||(V.tab==='leaderboard'&&V.path.company!==null))render();};
 S.live.loadOperating({Part:W.IS2ScopeParts&&W.IS2ScopeParts.operatingDisclosures,fetch:W.fetch.bind(W),pin:OPERATING_ROSTER}).then(done,()=>done(null));
}
// The operating roster the filing list must be made for (Main, #437 12/6: the universe list of 504 securities). A file made
// for another roster is refused by the part. Main names a new value here when the roster version changes.
const OPERATING_ROSTER=Object.freeze({roster_sha256:'5ca3a43896a2b049b534fea7b305cb1d2d0ad0d458a69968422a15c4f346c342',roster_size:504});
const opLive=()=>!!(M&&M.live&&S.live&&typeof S.live.loadOperating==='function');
// A filing's class in words: the site's own reader's labels; the two classes only this file has are named here.
const OP_CLASS={PERIODIC_FILING:'정기 보고서',FOREIGN_FILING:'외국 발행사 공시'};
function opClass(f){
 if(Object.hasOwn(OP_CLASS,f.classification))return OP_CLASS[f.classification];
 try{const t=W.SecDisclosures.classLabel(f.classification,false,f.items||[]);return typeof t==='string'&&t?t:'분류 없음';}catch(_){return'분류 없음';}
}
const OP_STATE={STALE:'수령 지연',SOURCE_FAILED:'원천 읽기 실패',NOT_COLLECTED:'아직 수령 전',PARTIAL:'일부 기업 수령 전',OUT_OF_SCOPE:'공시 목록 범위 밖',UNAVAILABLE:'발행사 연결 전'};
const opDay=(v)=>typeof v==='string'&&v.length>=10?v.slice(0,10):'날짜 없음';
/* 핵심 차트 ③ 주가·사건, the public part (decision 93): this company's latest five events from the operating filing list,
   the rest behind 펼치기. An event is the original filing with its linked amendments. What is not known is said, never 0:
   not collected yet, source failure, late receipt (with the day it was last received), no issuer link, outside the list.
   The price reaction stays in the private zone. */
function eventsBlock(){
 const wrap=(...kids)=>h('div',{class:'sc-fc sc-cc',dataset:{coreChart:'price'}},h('h3',{class:'sc-fc-title'},'③ 주가·사건'),h('p',{class:'sc-fc-line'},pz('주가가 어떤 사건에 반응했는가 · 공개 구역에는 사건 날짜만','주가가 어떤 사건에 반응했는가')),V.path.company!==null?priceBlock(M.byId.get(V.path.company)):null,...kids);
 const wait=(t,attrs={})=>h('p',{class:'pending sc-cc-wait',...attrs},t);
 if(!opLive())return wrap(wait(pz('준비 중 · 사건 목록 연결 전 (가격은 비공개 구역)','준비 중 · 사건 목록 연결 전')));
 if(OP.state==='idle'||OP.state==='loading')return wrap(wait('사건 목록을 읽는 중입니다',{role:'status',dataset:{evLoading:''}}));
 if(OP.state==='failed')return wrap(wait('사건 목록을 읽지 못했습니다 · 아직 게시 전이거나 파일을 받아들일 수 없습니다 ('+OP.reason+')',{dataset:{evFailed:OP.reason}}),
  btn('ev-retry','다시 읽기',()=>{OP={state:'idle',reason:null,data:null,api:null};render();}));
 const id=V.path.company,open=V.evOpen===id,r=OP.api.companyEvents(OP.data,id,open);
 const signed=privSignedIn();
 const basis='목록 기준 '+utc(OP.data.asOf)+' · 최근 90일 SEC 공시';
 if(r.state==='OUT_OF_SCOPE'||r.state==='UNAVAILABLE'||(r.state==='NOT_COLLECTED'&&!r.events.length))
  return wrap(wait(OP_STATE[r.state]+(r.reason&&r.reason!==r.state?' ('+r.reason+')':'')+' · 사건이 없다는 뜻이 아닙니다',{dataset:{evUnknown:r.state}}),reason(basis));
 const late=r.state==='STALE'||r.state==='SOURCE_FAILED'?h('p',{class:'reason',dataset:{evLate:r.state}},h('span',{class:'sc-badge sc-badge-late'},OP_STATE[r.state]),' 마지막 수령 '+(r.acquiredAt?utc(r.acquiredAt):'없음')+(r.reason?' ('+r.reason+')':'')+' · 그 뒤의 공시는 아직 없을 수 있습니다'):null;
 const row=(e)=>{
  const first=e.filings.find(f=>!f.amended)||e.filings[0],fixes=e.filings.filter(f=>f.amended).length;
  return h('li',{class:'sc-ev',dataset:{ev:e.eventId}},
   h('p',{class:'sc-news-meta'},h('time',null,opDay(first.filing_date)),' 접수',first.event_date?' · 사건일 '+opDay(first.event_date):null,first.earningsDate?' · 실적 발표 '+opDay(first.earningsDate):null,fixes?' · 최근 정정 '+opDay(e.filings[0].filing_date):null),
   h('p',{class:'sc-news-title'},first.form,' · ',opClass(first),fixes?h('span',{class:'sc-badge sc-badge-late'},'정정 '+fixes+'건'):null),
   h('p',{class:'sc-news-sub'},...e.filings.map((f,i)=>[i?' · ':null,outLink(f.filing_url,(f.amended?'정정 ':'SEC 원문 ')+opDay(f.filing_date),'ev-filing')]).flat().filter(Boolean)),
   // private zone: the price response of this event, one RAM sentence (the same element for every event)
   signed?h('p',{class:'sc-ev-price',dataset:{evPrice:''}},ram(evPriceText(signed,e,id))):null);
 };
 const count=r.totalEvents!==null?'최근 90일 사건 '+r.totalEvents+'건':'보관된 사건 '+(r.retainedEvents===null?'수 확인 불가':r.retainedEvents+'건')+' · 전체 수는 확인 불가';
 const extra=[r.omittedFilings?'게시 한도로 생략한 공시 '+r.omittedFilings+'건':null,r.unlinked.length?'원공시를 찾지 못한 정정 '+r.unlinked.length+'건':null].filter(Boolean);
 return wrap(
  h('p',{class:'sc-fc-line',dataset:{evCount:r.totalEvents===null?'':String(r.totalEvents)}},count,extra.length?' · '+extra.join(' · '):null),late,
  // An empty list is a real empty period only when the part counts zero events; otherwise the history is not known.
  // private zone: one sentence for the whole list (a company-wide reason, or how each row reads); the same element always
  signed?h('p',{class:'sc-ev-price',dataset:{evCommon:''}},ram(evCommon(signed,id)||'주가 반응은 사건마다 아래 줄에 적습니다')):null,
  r.events.length?h('ol',{class:'sc-ev-list',dataset:{evList:String(r.events.length)}},...r.events.map(row))
   :r.totalEvents===0?wait('이 기간에 접수된 공시가 없습니다',{dataset:{evEmpty:''}})
   :wait('보여 줄 사건이 없습니다 · 목록을 다 확인하지 못해 공시가 없다고 단정하지 않습니다',{dataset:{evUnknown:r.state}}),
  open?btn('ev-less','최근 5건만 보기',()=>{V.evOpen=null;render();}):r.hiddenRetained>0?btn('ev-more','앞선 사건 '+r.hiddenRetained+'건 펼치기',()=>{V.evOpen=id;render();}):null,
  reason(basis+(signed||privOnly()?'':' · 주가 반응은 비공개 구역(가격)에서 봅니다')));
}
/* 핵심 차트 ③, the private part: this company's daily closes from the private hookup (section company_prices, one read per
   company and session), drawn on a canvas, with the public filing days of the event list marked. A canvas keeps the prices
   out of the document: no attribute or text of the page is made from them except the one [data-ram-price] sentence under it.
   The block is the same two elements whatever the answer is (read, late, not published, a code that cannot be asked): only
   the sentence and the pixels differ. No return or reaction is computed here (that rule is a calculation contract to come). */
const PRICE_SYMBOL=/^[A-Z][A-Z0-9-]{0,9}$/;
function priceSymbol(r){const t=codeOf(r).toUpperCase().replace(/\./g,'-');return PRICE_SYMBOL.test(t)?t:null;}
/* What is kept for a company stands only while the hookup itself still holds it for the session of now: a value while the
   hookup's own answer (peek, which judges the session first) is still a value, a read in flight while it is still in flight.
   A sign-out and sign-in between two draws, or a session replaced between two looks of the watch, leaves peek empty, and
   the kept entry is dropped and read again under the new session. A failure holds no value, and the hookup keeps none: it
   stands for one visit of the company screen (read again on the next visit), and an interrupted read is asked once more. */
const priceHeld=(x)=>!!x&&(x.state==='AVAILABLE'||x.state==='STALE');
function priceStands(P,x){
 if(!x.symbol)return true;
 let k=null;try{k=P.peek('company_prices',{symbol:x.symbol});}catch(_){k=null;}
 if(priceHeld(x)){if(!priceHeld(k))return false;x.state=k.state;x.asOf=k.asOf;x.value=k.value;return true;}
 if(x.state==='LOADING')return!!k&&k.state==='LOADING';
 return!(x.reason==='CANCELED'&&!x.again)&&x.visit===PRICE_VISIT;
}
// For the watch: the price entry of the company on the screen no longer stands, or its state moved (read → late): draw again.
function priceMoved(P){const x=V.path.company!==null?PRICES[V.path.company]:null;if(!priceHeld(x))return false;const was=x.state;return!priceStands(P,x)||x.state!==was;}
function askPrices(P,r){
 const id=r.company_id,was=PRICES[id];
 if(was&&priceStands(P,was))return;
 const symbol=priceSymbol(r),mine=PRICES,visit=PRICE_VISIT,again=!!was&&was.reason==='CANCELED'&&was.visit===visit;
 if(!symbol){PRICES[id]={state:'FAILED',reason:'REQUEST_INVALID',asOf:null,value:null,symbol:null,visit,again};return;}
 const now={state:'LOADING',reason:null,asOf:null,value:null,symbol,visit,again};PRICES[id]=now;
 // The read is started here, in the draw, so that the hookup already answers "in flight" when this entry is looked at again.
 let asked;try{asked=Promise.resolve(P.read('company_prices',{symbol}));}catch(e){asked=Promise.reject(e);}
 asked.then(x=>({state:x.state,reason:x.reason,asOf:x.asOf,value:x.value}),()=>({state:'FAILED',reason:'PRIVATE_READ_FAILED',asOf:null,value:null}))
  .then(x=>{if(PRICES!==mine||mine[id]!==now)return;mine[id]=Object.assign(x,{symbol,visit,again});if(V.zone==='private'&&V.path.company===id)render();});
}
function priceBlock(r){
 const P=privSignedIn();if(!P)return null;
 if(PRICE_AT!==r.company_id){PRICE_AT=r.company_id;PRICE_VISIT++;}
 askPrices(P,r);
 const x=PRICES[r.company_id],ok=x.state==='AVAILABLE'||x.state==='STALE',bars=ok&&x.value&&Array.isArray(x.value.bars)?x.value.bars:[];
 const closes=bars.filter(b=>b&&b.close!==null&&Number.isFinite(Number(b.close)));
 const text=x.state==='LOADING'?'가격을 읽는 중입니다'
  :!ok?'가격을 읽지 못했습니다 · '+(privWhy(x.reason)||x.state)
  :!closes.length?'받은 일봉에 종가가 없습니다'
  :'일봉 '+bars.length+'개 · '+bars[0].day+' ~ '+bars[bars.length-1].day+' · 마지막 종가 '+closes[closes.length-1].close+(x.value.currency?' '+x.value.currency:'')+' ('+closes[closes.length-1].day+')'+(x.state==='STALE'?' · 갱신 지연':'')+' · 세로선은 공시 접수일';
 return h('div',{class:'sc-priv-price',dataset:{privPrice:''}},
  h('canvas',{class:'sc-priv-chart',width:'640',height:'200',dataset:{privChart:''},role:'img','aria-label':'비공개 일봉 종가 선 · 값은 아래 문장에 있습니다'}),
  h('p',{class:'reason'},ram(text)));
}
/* ---------- 스탯 레이더 (private zone, company home; owner 12/6: four lines — the company and the medians of its market,
   sector and sub-industry) ----------
   The radar part (IS2ScopeParts.statRadarValues) projects the producer's record read through the hookup (readRadar, section
   stat_radar): six axes of 0~100 display scores — Q, G, V and three made from prices. Nothing is recomputed here and nothing
   reaches a score. The picture is a canvas; every value, name, count and reason is the text of a [data-ram-price] element.
   The card is the same elements whatever the record says (four legend lines, six axis rows): only text and pixels differ. */
const RADAR_AXES=[['q','Q 품질'],['g','G 성장'],['v','V 가치'],['price_stability','가격 안정'],['drawdown_defense','낙폭 방어'],['relative_strength','상대강도']];
const RADAR_LINES=[['company','기업'],['market','시장'],['sector','섹터'],['subindustry','하위 산업']];
const RADAR_WHY={PEER_COUNT_LT_5:'비교 기업 5곳 미만',INDUSTRY_UNASSIGNED:'하위 산업 미배정',SECTOR_UNASSIGNED:'섹터 미배정',MEDIAN_NOT_PUBLISHED:'중앙값 게시 전',MARKET_COMPARISON_PENDING:'시장 비교 게시 전',
 TYPE_UNCONFIRMED:'유형 미확정',PRICE_PHASE_PENDING:'가격 축 생산 전',NOT_IN_PACK:'비공개 자료에 이 기업이 없습니다',RADAR_VIEW_INVALID:'형식이 맞지 않아 받지 않았습니다',RADAR_READ_FAILED:'읽지 못했습니다',RADAR_PART_MISSING:'레이더 부품을 읽지 못했습니다'};
const missingLabel=(state,reason)=>state==='OUT_OF_SCOPE'||reason==='PRIVATE_COMPANY_NOT_FOUND'?'범위 밖'
 :state==='NOT_COLLECTED'||reason==='NOT_PUBLISHED'?'자료 없음 · 아직 게시 전'
 :['PRIVATE_NOT_READY','ROUTE_NOT_FOUND','READER_PENDING'].includes(reason)?'준비 중':'조회 실패';
const radarWhy=(code)=>RADAR_WHY[code]||privWhy(code)||'사유 없음';
function askRadar(P,r){
 const id=r.company_id,sec=PV.results.stat_radar,under=sec?sec.state:null,was=RADAR[id];
 if(was&&was.under===under)return;
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.statRadarValues,now={under,out:null};RADAR[id]=now;
 if(!Part||typeof Part.load!=='function'){now.out={state:'UNAVAILABLE',reason:'RADAR_PART_MISSING'};return;}
 if(under===null||under==='LOADING')return;   // the section's own read is still in flight: asked again when it settles
 const mine=RADAR;
 Promise.resolve().then(()=>Part.load({companyId:id,readRadar:(c)=>P.readRadar(c)})).then(o=>o,()=>({state:'UNAVAILABLE',reason:'RADAR_READ_FAILED'}))
  .then(o=>{if(RADAR!==mine||mine[id]!==now)return;now.out=o&&typeof o.state==='string'?o:{state:'UNAVAILABLE',reason:'RADAR_VIEW_INVALID'};if(V.zone==='private'&&V.path.company===id)render();});
}
const radarOk=(o)=>!!o&&(o.state==='LIVE'||o.state==='STALE')&&Array.isArray(o.lines);
// Keep the same elements and attributes across private responses. Only a user action
// changes aria-expanded. The reason for missing data always stays outside the fold.
function emptyRows(key,label,waiting,...rows){
 const id='sc-rows-'+key;
 // A later response can redraw the page while the reader is viewing the list.
 const previous=root.querySelector('[data-k="rows-'+key+'"]');
 const expanded=previous&&previous.getAttribute('aria-expanded')==='true';
 const toggle=btn('rows-'+key,ram(waiting?label+(expanded?' 접기':' 펼치기'):''),e=>{
  const b=e.currentTarget,open=b.getAttribute('aria-expanded')!=='true';
  b.setAttribute('aria-expanded',String(open));
  b.firstChild.textContent=label+(open?' 접기':' 펼치기');
 },{class:'btn sc-btn sc-rows-toggle','aria-expanded':String(!!expanded),'aria-controls':id});
 return h('div',null,toggle,h('div',{id},...rows));
}
function radarCard(r){
 const P=privSignedIn();if(!P)return null;
 askRadar(P,r);
 const o=RADAR[r.company_id].out,ok=radarOk(o),wait=!o?'비공개 자료를 읽는 중입니다':ok?null:'레이더를 읽지 못했습니다 · '+missingLabel(o.state,o.reason)+(o.reason?' · '+radarWhy(o.reason):'');
 const line=(scope)=>ok?o.lines.find(l=>l.scope===scope)||null:null;
 const cell=(l,i)=>{if(!l||!l.axes)return'NA'+(l&&l.reason?' · '+radarWhy(l.reason):'');const c=l.axes[i];return c.value!==null?fx(c.value,0)+(c.n!==undefined?' (유효 '+c.n+')':''):'NA · '+radarWhy(c.reason)+(c.n!==undefined?' ('+c.n+'곳)':'');};
 // The wait or failure sentence is said once (above the legend); the ten lines below keep their places with a dash.
 const legend=(scope,ko,mark)=>{const l=line(scope);return wait?'—':(mark+' '+ko+(l&&l.name?' · '+l.name:'')+(scope!=='company'&&l&&l.members!==null?' · 비교 기업 '+l.members+'곳 · 중앙값':'')+(l&&!l.axes?' · NA · '+radarWhy(l.reason):''));};
 const title='스탯 레이더 · '+r.display_name;
 const peer=V.radarPeer||'sector',groups=RADAR_LINES.slice(1);
 const numeric=(key,i)=>line(key)?.axes?.[i]?.value;
 const detail=h('div',{class:'tbl-wrap'},h('table',{class:'sc-stats sc-co-scores'},
  h('caption',null,'기업과 비교군 중앙값 · 점수 차이'),
  h('thead',null,h('tr',null,...['항목','기업',groups.find(([k])=>k===peer)[1],'차이'].map(t=>h('th',{scope:'col'},t)))),
  h('tbody',null,...RADAR_AXES.map(([,label],i)=>{
   const own=numeric('company',i),ref=numeric(peer,i);
   const value=n=>Number.isFinite(n)?fx(n,1):'—';
   const delta=Number.isFinite(own)&&Number.isFinite(ref)?(own>ref?'+':'')+value(own-ref):'—';
   return h('tr',null,h('th',{scope:'row'},label),...[value(own),value(ref),delta].map(t=>h('td',null,ram(t))));
  }))));

 return card('radar',{label:title},privHead(title,'스탯'),
  h('p',{class:'reason'},ram(wait||('평가일 '+o.asOf+(o.state==='STALE'?' · 갱신 지연':'')+' · 점수는 0~100 표시 점수 · 가격에서 나온 축 포함'))),
  emptyRows('radar','레이더 6개 축',wait,
  h('canvas',{class:'sc-priv-chart sc-radar-chart',width:'440',height:'400',dataset:{radarChart:''},role:'img','aria-label':'비공개 스탯 레이더 · 값은 아래 줄에 있습니다'}),
  h('div',{class:'sc-radar-legend',dataset:{radarLegend:''}},...RADAR_LINES.map(([scope,ko],i)=>h('p',{class:'sc-radar-line',dataset:{radarLine:scope}},ram(legend(scope,ko,['━━','╌╌','┈┈','─ ·'][i]))))),
  h('div',{class:'sc-row',role:'group','aria-label':'스탯 비교 기준'},...groups.map(([k,label])=>chip('radar-vs-'+k,label,peer===k,()=>{V.radarPeer=k;render();}))),
  detail,
  h('div',{class:'sc-tech-list',dataset:{radarAxes:''}},...RADAR_AXES.map(([id,ko],i)=>h('div',{class:'sc-tech-row',dataset:{radarAxis:id}},h('b',null,ko),
   h('p',{class:'sc-tech-val'},ram(wait?'—':RADAR_LINES.map(([scope,name])=>name+' '+cell(line(scope),i)).join(' · ')))))),
  ),
  h('p',{class:'reason'},'기업과 세 비교군(시장 · 섹터 · 하위 산업)의 중앙값입니다 · 공식 점수와 순위는 그대로이고 여기서 다시 계산하지 않습니다'));
}
function drawRadar(c){
 const g=c.getContext&&c.getContext('2d');if(!g)return;
 const Wd=c.width,Ht=c.height,cx=Wd/2,cy=Ht/2+4,R=Math.min(Wd,Ht)/2-52,css=W.getComputedStyle(root),tok=(n,d)=>css.getPropertyValue(n).trim()||d,ink=tok('--ink','#161616'),hair=tok('--hair','#D6D6D6'),muted=tok('--muted','#5C5C5C');
 const at=(i,v)=>{const a=-Math.PI/2+i*Math.PI/3,rr=R*v/100;return[cx+rr*Math.cos(a),cy+rr*Math.sin(a)];};
 g.clearRect(0,0,Wd,Ht);g.setLineDash([]);g.lineWidth=1;g.strokeStyle=hair;
 for(const lv of[20,40,60,80,100]){g.beginPath();for(let i=0;i<6;i++){const[x,y]=at(i,lv);i?g.lineTo(x,y):g.moveTo(x,y);}g.closePath();g.stroke();}
 for(let i=0;i<6;i++){g.beginPath();g.moveTo(cx,cy);g.lineTo(...at(i,100));g.stroke();}
 // the axis names are fixed words of the screen (not data)
 g.fillStyle=muted;g.font='600 13px sans-serif';g.textBaseline='middle';
 RADAR_AXES.forEach(([,ko],i)=>{const[x,y]=at(i,118);g.textAlign=Math.abs(x-cx)<8?'center':x<cx?'right':'left';g.fillText(ko,Math.abs(x-cx)<8?x:x+(x<cx?12:-12),y);});
 const id=V.path.company,o=id!==null&&RADAR[id]?RADAR[id].out:null;if(!radarOk(o))return;
 const dash=[[],[7,4],[2,3],[9,3,2,3]];
 RADAR_LINES.forEach(([scope],k)=>{const l=o.lines.find(x=>x.scope===scope);if(!l||!l.axes)return;
  const color=k?tok(['','--q','--g','--v-ink'][k],ink):ink;
  g.strokeStyle=color;g.fillStyle=color;g.lineWidth=k?1.5:2.5;g.setLineDash(dash[k]);
  // a missing vertex is left open: the line is drawn only between neighbouring axes that both have a value
  for(let i=0;i<6;i++){const a=l.axes[i],b=l.axes[(i+1)%6];if(a.value===null||b.value===null)continue;g.beginPath();g.moveTo(...at(i,a.value));g.lineTo(...at((i+1)%6,b.value));g.stroke();}
  g.setLineDash([]);
  // the company's vertices are dots; a comparison vertex that stands alone (no valued neighbour to join) is a small ring, so
  // one valid axis is still seen
  for(let i=0;i<6;i++){const a=l.axes[i];if(a.value===null)continue;const[x,y]=at(i,a.value);
   if(!k){g.beginPath();g.arc(x,y,3.5,0,Math.PI*2);g.fill();}
   else if(l.axes[(i+5)%6].value===null&&l.axes[(i+1)%6].value===null){g.save();g.strokeStyle=ink;g.lineWidth=2;g.beginPath();g.arc(x,y,4,0,Math.PI*2);g.stroke();g.restore();}}});
 g.setLineDash([]);g.lineWidth=1;
}
/* ---------- 주식시장 위치 · 순환매 (private zone, 매크로 tab; spec decisions 105 and 105-1: a value that changes) ----------
   The market phase part (IS2ScopeParts.privateMarketPhase) computes from the hookup's market_snapshot section: where the market
   stands against its 200-day average and whether more companies are rising than a month ago, which sector group leads now
   and a month ago, how long that has lasted and what changed before. It is said as of its session day, as 잠정 ◇ until the
   owner chooses the confirmation rule (the four candidate rules are listed with what each says today). Every word made from
   prices is the text of a [data-ram-price] element; the rows (four lines, ten sectors) are fixed here and do not depend on it. */
const PHASE_KO={BOTTOMING:'바닥권',RISING:'상승',TOPPING:'고점권',FALLING:'하락'},STAGE_KO={EARLY:'초입',MIDDLE:'중반',LATE:'후반'};
const CYCLE_GROUP_KO={EARLY:'초기',MID:'중기',LATE:'후기',DEFENSIVE:'방어'},SECTOR_STATE_KO={LEADING:'주도',IMPROVING:'개선',WEAKENING:'약화',LAGGING:'부진'};
const RULE_KO=[['NONE','바로 확정'],['TEN_SESSIONS','10거래일 연속'],['SMA_BAND','장기선 ±2% 띠'],['MONTH_END','월말 판정']];
const PHASE_SECTORS=[['FINANCIALS','금융','EARLY'],['CONSUMER_DISCRETIONARY','경기소비재','EARLY'],['INFORMATION_TECHNOLOGY','정보기술','MID'],['INDUSTRIALS','산업재','MID'],['TELECOMMUNICATIONS','통신서비스','MID'],
 ['ENERGY','에너지','LATE'],['MATERIALS','소재','LATE'],['CONSUMER_STAPLES','필수소비재','DEFENSIVE'],['HEALTH_CARE','헬스케어','DEFENSIVE'],['UTILITIES','유틸리티','DEFENSIVE']];
const PHASE_WHY={CUTOFF_OR_CALENDAR:'기준 시각이나 거래일 자료가 맞지 않음',INDEX_HISTORY_LT_200:'지수 이력이 200거래일보다 짧음',INDEX_INPUT_MISSING:'지수 종가가 빠짐',INVALID_ROSTER:'명부가 맞지 않음',BREADTH_COVERAGE:'비교할 기업 수가 모자람',
 ON_BOUNDARY:'경계 위에 있어 판정하지 않음',SECTOR_OR_MARKET_INPUT:'섹터나 시장 지수가 빠짐',SECTOR_HISTORY_LT_64:'섹터 이력이 짧음',PRIOR_HISTORY_LT_85:'한 달 전 판정에 쓸 이력이 짧음',PRIOR_GROUP_COVERAGE:'한 달 전 묶음 자료가 모자람',
 PRIOR_CUTOFF:'한 달 전 기준 시각 자료 없음',GROUP_COVERAGE:'묶음 자료가 모자람',OWNER_SELECTION_PENDING:'확정 기준 선택 전',PRIVATE_ONLY:'비공개 전용'};
const phaseWhy=(c)=>PHASE_WHY[c]||c||'사유 없음';
const PHASE_MEMO=new WeakMap();
function phaseModel(P){
 let res=null;try{res=P.peek('market_snapshot');}catch(_){res=null;}
 if(!res||(res.state!=='AVAILABLE'&&res.state!=='STALE')){const kept=PV.results.market_snapshot;return{wait:kept&&kept.state==='LOADING'?'비공개 자료를 읽는 중입니다':'시장 위치를 읽지 못했습니다 · '+missingLabel(kept&&kept.state,kept&&kept.reason)+(kept&&kept.reason?' · '+(privWhy(kept.reason)||kept.reason):'')};}
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.privateMarketPhase;
 if(!Part||typeof Part.calculate!=='function')return{wait:'시장 위치 계산 부품을 읽지 못했습니다'};
 let out=PHASE_MEMO.get(res.value);
 if(!out){try{out=Part.calculate('PRIVATE',res.value.snapshot,res.value.history);}catch(_){out={status:'UNAVAILABLE',reason:'CALCULATION_ERROR'};}PHASE_MEMO.set(res.value,out);}
 return out&&out.session_day?{out,late:res.state==='STALE'}:{wait:'시장 위치 미산출 · '+phaseWhy(out&&out.reason)};
}
const pp=(n,d=1)=>Number.isFinite(n)?(n>0?'+':n<0?'−':'')+fx(Math.abs(n),d)+'%p':'NA';
// The 매크로 tab: the private card stands on its own input (a sign-in and the hookup's market section); the public cards keep
// their own condition (the public publication and its macro files), and the tab's placeholder stands in for them otherwise.
/* ---------- 내 판단 (시안 v47 매크로 · 전체 시장; owner approval 12/12 07:26 KST) ----------
   The user's own reading of the economy, kept on this device only, through the device store's existing macro estimate record
   (IS2.store.macroEstimates: the old ring's key and schema macro-cycle-user-estimate/2, validated by MacroCycleRing, already in
   the opt-in device backup /5) — no new storage key. One record per save click: a phase (stored as the old ring's whole-phase
   interval 초입 → 후반) and the user's reason (200 characters, the schema's limit). No price, no score, no private value; never
   sent, never mixed with the public lights or any official judgement. Typing stays in this visit's memory until 「이 기기에 저장」. */
const JUDGE_RING='economy',JUDGE_MAX=200,JUDGE_SHOW=3;
// Display words of 시안 v47; the record keeps the old ring's vocabulary (침체 is stored as 수축, the same phase).
const JUDGE_PHASES=[['회복','회복'],['확장','확장'],['둔화','둔화'],['침체','수축']];
// The card's own chip: its basis is this device's record, not the macro files' generation time.
const judgeHead=()=>h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},'내 판단'),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',judgeChip:''}},'이 기기 기록'));
const judgeWord=(stored)=>{const p=JUDGE_PHASES.find(x=>x[1]===stored);return p?p[0]:stored;};
// A record saved here is one whole phase (초입 → 후반) and reads as one word; an older record from the ring may span phases or
// parts and is shown with both ends, as stored.
const judgeSpan=(e)=>e.from.phase===e.to.phase&&e.from.part==='초입'&&e.to.part==='후반'?judgeWord(e.from.phase):judgeWord(e.from.phase)+' '+e.from.part+' → '+judgeWord(e.to.phase)+' '+e.to.part;
V.judge={phase:null,note:'',msg:null};
function judgeStore(){const I=globalThis.IS2,s=I&&I.store,m=s&&s.macroEstimates;return m&&typeof m.read==='function'&&typeof m.add==='function'&&typeof m.remove==='function'&&globalThis.MacroCycleRing?m:null;}
function judgeRead(){
 const m=judgeStore();if(!m)return{state:'NONE',list:[]};
 let r=null;try{r=m.read();}catch(_){r=null;}
 if(!r||r.state==='INVALID')return{state:'INVALID',list:[]};
 const list=(r.value&&r.value.rings&&r.value.rings[JUDGE_RING])||[];
 return{state:'OK',list:[...list].reverse()};
}
function judgeSave(event){
 const m=judgeStore(),j=V.judge;if(!m||!j.phase)return;
 try{m.add(event,JUDGE_RING,{from:{phase:j.phase,part:'초입'},to:{phase:j.phase,part:'후반'},note:j.note.slice(0,JUDGE_MAX)});V.judge={phase:null,note:'',msg:'이 기기에 저장했습니다'};}
 catch(_){V.judge={...j,msg:'저장하지 못했습니다 · 이 기기 저장 공간을 쓸 수 없거나 가득 찼습니다 · 이미 있던 기록은 그대로입니다'};}
 render();
}
function judgeRemove(event,seq){
 const m=judgeStore();if(!m)return;
 try{m.remove(event,JUDGE_RING,seq);V.judge={...V.judge,msg:'기록 하나를 지웠습니다'};}catch(_){V.judge={...V.judge,msg:'지우지 못했습니다 · 기록은 그대로입니다'};}
 render();
}
function judgeCard(){
 // 전체 시장 only (시안): not on a company's 매크로 tab.
 if(scope().kind!=='market'||V.path.company!==null)return null;
 const r=judgeRead(),j=V.judge;
 if(r.state!=='OK')return card('judge',{label:'내 판단',cls:'sc-judge'},judgeHead(),
  h('p',{class:'pending',dataset:{judgeWhy:r.state}},r.state==='INVALID'?'이 기기에 저장된 기록을 읽을 수 없어 덮어쓰지 않습니다':'이 기기 저장소를 쓸 수 없어 기록하지 못합니다'));
 const count=h('span',{class:'sub',dataset:{judgeCount:''}},j.note.length+'/'+JUDGE_MAX);
 const note=h('textarea',{class:'sc-judge-note',dataset:{k:'judge-note'},maxlength:String(JUDGE_MAX),rows:'3','aria-label':'판단 근거',placeholder:'판단 근거를 적어 두세요',
  oninput:(e)=>{V.judge.note=e.target.value.slice(0,JUDGE_MAX);count.textContent=V.judge.note.length+'/'+JUDGE_MAX;}});
 note.value=j.note;
 const last=r.list.slice(0,JUDGE_SHOW);
 const current=EC.state==='ready'?EC.doc.months[EC.doc.months.length-1]:null;
 return card('judge',{label:'내 판단',cls:'sc-judge'},judgeHead(),
  h('div',{class:'mine sc-judge-box'},
   h('p',{class:'sc-judge-lead'},'저장 버튼을 누른 판단만 이 기기에 남습니다.'),
   last.length?h('p',{class:'sub'},'최근 저장 · '+String(last[0].saved_at||'').slice(0,10)+' · '+judgeSpan(last[0])):null,
   h('div',{class:'sc-judge70','aria-live':'polite'},
    h('span',null,current?'경기 · '+current.month:'경기 국면',h('b',null,current?current.confirmed||'판정 없음':'자료 미연결')),
    h('span',null,'내 판단',h('b',null,j.phase?judgeWord(j.phase):'미선택'))),
   h('div',{class:'sc-row',role:'group','aria-label':'지금 경기 국면'},JUDGE_PHASES.map(([word,stored])=>chip('judge-'+stored,word,j.phase===stored,()=>{V.judge={...V.judge,phase:V.judge.phase===stored?null:stored,msg:null};render();}))),
   note,
   h('div',{class:'sc-row sc-judge-foot'},count,j.phase?btn('judge-save','이 기기에 저장',(e)=>judgeSave(e),{class:'btn solid sc-btn'}):h('span',{class:'sub',dataset:{judgeHint:''}},'국면을 고르면 저장할 수 있습니다'))),
  j.msg?h('p',{class:'reason',role:'status',dataset:{judgeMsg:''}},j.msg):null,
  last.length?h('div',{dataset:{judgeList:''}},h('h3',{class:'sc-rel-sec'},'이 기기의 기록 '+r.list.length+'개 · 최근 '+last.length+'개'),
   h('ul',{class:'sc-judge-list'},last.map((e)=>h('li',null,h('span',{class:'pill'},judgeSpan(e)),
    h('span',null,String(e.saved_at||'').slice(0,10)+(e.note?' · '+e.note:'')),
    btn('judge-del-'+e.seq,'지우기',(ev)=>judgeRemove(ev,e.seq),{class:'btn sc-btn sc-judge-del','aria-label':String(e.saved_at||'').slice(0,10)+' 기록 지우기'}))))):null,
  reason('내 판단은 공식 판정이 아닙니다 · 점수와 순위에 들어가지 않습니다 · 이 기기 밖으로 보내지 않습니다(기기 백업 파일을 직접 만들 때만 함께 담김)'));
}
// The existing owner evidence contains observations, not historical gate decisions.
// Never infer a phase, fill a missing calendar month or treat a revised value as vintage.
function macroObservations70(){
 const p=MACRO.payload;
 if(!privOnly()||!privSignedIn()||MACRO.state!=='ready'||!p||p.state==='NOT_AVAILABLE'||EC.state==='ready')return null;
 const all=[];
 for(const ind of p.indicators){
  if(!ind.cycles.includes('economy'))continue;
  for(const id of ind.series){
   const row=p.series[id];
   if(row.frequency!=='M'||row.state!=='LIVE'||!row.obs.length)continue;
   const obs=new Map();
   for(const [month,value] of row.obs){
    if(!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)||obs.has(month)||!Number.isFinite(value)){obs.clear();break;}
    obs.set(month,value);
   }
   if(obs.size)all.push({ind,id,row,obs});
  }
 }
 if(!all.length)return null;
 const area=h('div',{class:'sc-month-body70'});
 const choice=h('select',{'aria-label':'미국 경기 월별 지표',dataset:{k:'obs-series'},onchange:()=>{V.obsSeries70=choice.selectedIndex;V.obsBack70=0;paint();}},
  all.map(({ind,id},i)=>h('option',{value:i},ind.name+(ind.series.length>1?' · '+id:''))));
 choice.selectedIndex=all[V.obsSeries70]?V.obsSeries70:0;
 function paint(){
  const {ind,id,row,obs}=all[choice.selectedIndex],tail=[...obs.keys()].sort().at(-1);
  const end=Number(tail.slice(0,4))*12+Number(tail.slice(5))-1;
  const month=back=>String(Math.floor((end-back)/12)).padStart(4,'0')+'-'+String((end-back)%12+1).padStart(2,'0');
  const back=V.obsBack70||0,at=month(back),unit=typeof ind.unit==='string'?ind.unit:'';
  const fmt=x=>Number.isFinite(x)?x.toLocaleString('ko-KR',{maximumFractionDigits:5})+' '+unit:'관측 없음';
  const release=p.releases.filter(r=>r.series===id&&r.period===at).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
  const source=typeof ind.source.source==='string'?ind.source.source:id;
  const notes=(Array.isArray(p.attributions)?p.attributions:[]).filter(a=>a&&Array.isArray(a.series)&&a.series.includes(id)&&typeof a.text==='string');
  // 'current' is one condition from the checked evidence. Never backfill earlier months.
  const cur=row.current,edge=back===0&&!row.delayed&&cur?.latest===tail&&['up','down'].includes(cur.state)?ind.edges[cur.state]:null;
  const candidate=edge?.candidate==='WARNING'?'경고 후보':edge?.candidate==='IMPROVING'?'개선 후보':null;
  const badge=h('span',{class:'sc-badge'},'탐색 전용 · 미검증');
  if(candidate)badge.append(' · '+candidate+' · '+edge.label);
  const canvas=h('canvas',{width:960,height:324,role:'img','aria-label':'월별 관측 그래프 · 아래 월별 표에 동일한 수치가 있습니다'});
  const points=Array.from({length:24},(_,i)=>obs.get(month(23-i)));
  const data=points.filter(Number.isFinite),hi=Math.max(...data),lo=Math.min(...data);
  const g=canvas.getContext('2d'),css=W.getComputedStyle(root);
  if(g){
   const x=i=>10+i*300/23,y=v=>hi===lo?45:77-(v-lo)/(hi-lo)*64;
   g.scale(3,3);g.strokeStyle=css.getPropertyValue('--edge');g.lineWidth=1;
   g.beginPath();for(const t of [13,45,77]){g.moveTo(10,t);g.lineTo(310,t);}g.stroke();
   g.strokeStyle=css.getPropertyValue('--q');g.setLineDash([3,3]);
   g.beginPath();g.moveTo(x(23-back),4);g.lineTo(x(23-back),84);g.stroke();g.setLineDash([]);
   g.fillStyle=g.strokeStyle=css.getPropertyValue('--ink');g.lineWidth=1.35;
   points.forEach((v,i)=>{
    if(!Number.isFinite(v))return;
    if(Number.isFinite(points[i-1])){g.beginPath();g.moveTo(x(i-1),y(points[i-1]));g.lineTo(x(i),y(v));g.stroke();}
    g.beginPath();g.arc(x(i),y(v),i===23-back?3.5:1.6,0,Math.PI*2);g.fill();
   });
   g.fillStyle=css.getPropertyValue('--muted');g.font='11px sans-serif';
   g.fillText(month(23),6,101);g.textAlign='center';g.fillText(month(12),x(11),101);g.textAlign='right';g.fillText(tail,314,101);
  }
  const choose=n=>{V.obsBack70=n;paint();focusKey('obs-back-'+n);};
  area.replaceChildren(
   h('div',{class:'sc-row',role:'group','aria-label':'마지막 관측월과 비교'},
    [0,3,6,12].map(n=>chip('obs-back-'+n,n?n+'개월 전':'최근',back===n,()=>choose(n)))),
   h('p',{'aria-live':'polite',dataset:{obsValue:''}},ram(at+'　'+fmt(obs.get(at))+(back?' · 최근 '+tail+'　'+fmt(obs.get(tail)):'')+(row.delayed?' · 갱신 지연':''))),
   badge,canvas,
   h('p',{class:'reason'},ram('최근 24개월 중 '+data.length+'개월 · 최저 '+fmt(lo)+' · 최고 '+fmt(hi))),
   h('details',null,h('summary',null,'월별 표와 출처'),
    h('p',null,ram(source)),
    h('p',null,ram(release?(release.kind==='REVISION'?'수정':'최초')+' 기록 '+new Date(release.at).toISOString().slice(0,16).replace('T',' ')+' UTC · '+(release.basis==='COLLECTION_TIME'?'수집 시각 기준':'제공처 기록 기준'):'선택 월의 공표 기록 없음')),
    h('table',{class:'sc-stats'},h('thead',null,h('tr',null,h('th',{scope:'col'},'관측월'),h('th',{scope:'col'},'값'))),
     h('tbody',null,points.slice().reverse().map((v,i)=>h('tr',null,h('th',{scope:'row'},ram(month(i))),h('td',null,ram(fmt(v)))))))),
   ...notes.map(a=>h('p',{class:'reason',lang:'en'},a.text)));
 }
 paint();
 return card('obs-months',{label:'미국 경기 월별 관측',cls:'sc-obs70'},privHead('미국 경기 · 월별 관측','근거선'),
  reason('수정 반영 · '+macroBasis()+' · 경기 국면과 월별 경고등은 별도 자료가 필요합니다.'),choice,area);
}
const macroCards=()=>privSignedIn()?[economyCard(),phaseCard(),macroObservations70(),macroLive()?(MW.state==='ready'?monthlyCard():lightsCard()):null,
 cycleCard(),sectorCycleCard(),chainCard(),sensCard(),macroLive()?macroCard():placeholder(V.tab),judgeCard()]:[economyCard(),cycleCard(),sectorCycleCard(),chainCard(),sensCard(),phaseCard(),...(macroLive()?[MW.state==='ready'?monthlyCard():lightsCard(),macroCard()]:[placeholder(V.tab)]),judgeCard()].filter(Boolean);
// Compare only archived observations at the calendar's own month ends.
// No reconstruction with today's roster, no substitutions for missing months.
function rotationPast70(P,day,back){
 if(!day||!back)return null;
 const month=new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7)-1-back,1)).toISOString().slice(0,7);
 const missing={text:month+' 월말 · 보관된 판정 없음',market:null};
 let section;
 try{section=P.peek('market_snapshot');}catch(_){return missing;}
 if(!section||!['AVAILABLE','STALE'].includes(section.state))return missing;
 const v=section.value,hist=v&&v.history,snap=v&&v.snapshot;
 if(!hist||!snap||!Array.isArray(snap.sessions)||snap.session_day!==day||!Array.isArray(hist.monthEnds))return missing;
 const ends=hist.monthEnds.filter(d=>typeof d==='string'&&d.slice(0,7)===month&&snap.sessions.includes(d));
 if(ends.length!==1)return missing;
 const d=ends[0],r=hist.rotations?.[d],m=hist.observations?.[d];
 const stamp=typeof r?.as_of==='string'?Date.parse(r.as_of):NaN;
 const ok=r?.session_day===d&&Number.isFinite(stamp)&&r.as_of.slice(0,10)===d&&
  new Date(stamp).toISOString().replace('.000Z','Z')===r.as_of;
 const group=ok&&r.status==='ROTATING'&&Object.hasOwn(CYCLE_GROUP_KO,r.current)?CYCLE_GROUP_KO[r.current]:
  ok&&r.status==='INDISTINCT'&&r.current===null?'뚜렷하지 않음':'자료 없음';
 const market=m&&m.status==='ESTIMATED'&&Object.hasOwn(PHASE_KO,m.phase)&&Number.isFinite(m.distance_from_sma200_pct)?m:null;
 return{leader:ok&&r.status==='ROTATING'&&Object.hasOwn(CYCLE_GROUP_KO,r.current)?r.current:null,text:d+' · 주도 '+group+' · 시장 '+(market?PHASE_KO[market.phase]:'자료 없음'),market,day:d};
}
// Match the four sectors of the V70 ring. Readings affect canvas pixels only.
// The four accessible choices are fixed. Only a user choice filters the rows.
function rotationRing70(rot,back,past){
 const names=Object.keys(CYCLE_GROUP_KO);
 const select=k=>{V.rotationGroup=V.rotationGroup===k?null:k;render();};
 const canvas=h('canvas',{class:'sc-ring70',width:'1020',height:'624',role:'img',
  'aria-label':'순환매 · 위쪽부터 시계 방향으로 초기, 중기, 후기, 방어. 아래 단추로 묶음 선택',
  onclick:e=>{
   const b=e.currentTarget.getBoundingClientRect(),x=(e.clientX-b.left)*340/b.width-170,y=(e.clientY-b.top)*208/b.height-104;
   const r=Math.hypot(x,y);
   if(r>=40&&r<=86)select(names[(Math.round(Math.atan2(y,x)*2/Math.PI)+5)%4]);
  }});
 const ctx=canvas.getContext('2d'),cur=rot?.status==='ROTATING'?rot.current:null,prior=back?past?.leader:rot?.previous;
 if(ctx){
  const style=W.getComputedStyle(root),ink=style.getPropertyValue('--ink').trim(),bg=style.getPropertyValue('--bg').trim();
  ctx.scale(3,3);ctx.translate(170,104);ctx.textAlign='center';ctx.textBaseline='middle';
  const label=(word,x,y,strong=false,color=ink)=>{
   ctx.font=(strong?'700 ':'500 ')+'12px sans-serif';ctx.fillStyle=color;ctx.fillText(word,x,y);
  };
  const ready=rot&&['ROTATING','INDISTINCT'].includes(rot.status);
  if(!ready&&!prior)label('순환매 판정 자료 없음',0,0);
  else{
   names.forEach((key,i)=>{
    const a=(i-1)*Math.PI/2,d=42*Math.PI/180,now=key===cur,then=key===prior;
    ctx.strokeStyle=ink;ctx.lineWidth=key===V.rotationGroup?3.5:2;
    ctx.setLineDash(then&&!now?[5,4]:[]);ctx.beginPath();
    ctx.arc(0,0,80,a-d,a+d);ctx.arc(0,0,46,a+d,a-d,true);ctx.closePath();
    ctx.fillStyle=now?ink:bg;ctx.fill();ctx.stroke();
    label(CYCLE_GROUP_KO[key],63*Math.cos(a),63*Math.sin(a),true,now?bg:ink);
    if(now||then)label(now?'지금 주도':back?back+'개월 전':'한 달 전',[0,120,0,-120][i],[ -94,0,94,0 ][i],now);
   });
   label('순환매',0,-8,true);
   label(cur?'진행 중':ready?'뚜렷하지 않음':'현재 자료 없음',0,9);
  }
 }
 return h('div',{class:'sc-ring-wrap70'},canvas,
  h('div',{class:'sc-row sc-time70',role:'group','aria-label':'순환매 섹터 묶음'},
   names.map(k=>chip('rot-group-'+k,CYCLE_GROUP_KO[k],V.rotationGroup===k,()=>select(k)))),
  h('p',{class:'sc-note70',role:'status'},V.rotationGroup?CYCLE_GROUP_KO[V.rotationGroup]+' 묶음 · 다시 누르면 전체 표시':'묶음을 누르면 해당 섹터만 표시합니다.'));
}
function phaseCard(){
 const P=privSignedIn();if(!P)return null;
 const m=phaseModel(P),o=m.out||null,wait=m.wait||null,mk=o?o.market:null,rot=o?o.rotation:null,cf=o?o.confirmation:null;
 const mark=(confirmed)=>confirmed?'◆ 확정':'◇ 잠정';
 const days=(n,lower)=>n===null||n===undefined?'일수 확인 불가':n+'거래일'+(lower?' 이상':'째');
 const DASH='\u2014';
 const position=wait?DASH:(mk.status!=='ESTIMATED'?'시장 위치 미산출 · '+phaseWhy(mk.reason)
  :'시장 위치 '+PHASE_KO[mk.phase]+' · '+(STAGE_KO[mk.stage]||mk.stage)+' '+mark(cf&&cf.confirmed)+(cf&&Number.isInteger(cf.provisional_sessions)?' · '+cf.provisional_sessions+'거래일째':'')
   +' · 200일 평균보다 '+sgn(mk.distance_from_sma200_pct)+' · 오른 기업 비율 '+pp(mk.breadth_change_pp)+' ('+mk.rising+'/'+mk.eligible+', 한 달 전 '+mk.priorRising+'/'+mk.eligible+')');
 const leader=(g)=>g?CYCLE_GROUP_KO[g]||g:'뚜렷하지 않음';
 const rotation=wait?DASH:(rot.status==='UNAVAILABLE'?'순환매 위치 미산출 · '+phaseWhy(rot.reason)
  :(rot.status==='ROTATING'?'순환매 진행 중':'순환매 뚜렷하지 않음')+' · 한 달 전 주도 '+leader(rot.previous)+' → 지금 '+leader(rot.current)+' '+mark(rot.confirmed)+' · '+days(rot.consecutive_sessions,rot.consecutive_is_lower_bound));
 const END={NEXT_CHANGE:'다음 변경까지',DATA_GAP:'이후 자료 없음',ONGOING:'진행 중'};
 const history=wait?DASH:(!rot.changes||!rot.changes.length?'변화 이력 · 관측을 시작한 뒤 주도 변경 없음'
  :'변화 이력 · '+rot.changes.slice(-3).map(c=>c.day+' '+leader(c.from)+' → '+leader(c.to)+' ('+c.sessions+'거래일'+(c.end_reason==='DATA_GAP'?' 이상':'')+' · '+(END[c.end_reason]||c.end_reason)+')').join(' / '));
 const rules=wait?DASH:('확정 기준 후보별 오늘 판정 (선택 전) · 시장 위치: '+RULE_KO.map(([k,ko])=>ko+' '+(cf&&cf.candidates&&cf.candidates[k]?PHASE_KO[cf.candidates[k]]||cf.candidates[k]:'미확정')).join(' / ')
  +' · 주도 묶음: '+RULE_KO.map(([k,ko])=>{const c=rot&&rot.candidates?rot.candidates[k]:null;return ko+' '+(c?leader(c.leader)+(c.confirmed_day?' ('+c.confirmed_day+'부터)':''):'미확정');}).join(' / '));
 const sector=(id)=>{if(wait)return DASH;const x=rot&&rot.sectors?rot.sectors[id]:null;if(!x||x.status!=='ESTIMATED')return'미산출 · '+phaseWhy(x&&x.reason);
  return(SECTOR_STATE_KO[x.state]||x.state)+' (한 달 전 '+(SECTOR_STATE_KO[x.previous_state]||'미산출')+') · 시장 대비 1개월 '+pp(x.excess_1m_pp)+' · 3개월 '+pp(x.excess_3m_pp);};
 const title='주식시장 위치 · 순환매';
 const back=V.rotationBack||0,past=rotationPast70(P,o?.session_day,back);
 const table=h('table',{class:'sc-compare sc-co-scores','aria-label':'섹터별 시장 대비 초과 수익률'},
  h('thead',null,h('tr',null,...['섹터','현재','1개월','3개월'].map(t=>h('th',{scope:'col'},t)))),
  h('tbody',null,...PHASE_SECTORS.map(([id,ko,g])=>{
   const x=rot?.sectors?.[id],ok=x?.status==='ESTIMATED';
   return h('tr',{dataset:{phaseSector:id},hidden:!!V.rotationGroup&&V.rotationGroup!==g},
    h('th',{scope:'row'},ko,h('span',{class:'sr-only'},' · '+CYCLE_GROUP_KO[g]+' 묶음'),
     h('span',{class:'sr-only sc-tech-val'},ram(sector(id)))),
    h('td',null,ram(ok?SECTOR_STATE_KO[x.state]||DASH : DASH)),
    h('td',null,ram(ok?pp(x.excess_1m_pp):DASH)),
    h('td',null,ram(ok?pp(x.excess_3m_pp):DASH)));
  })));
 const separate=scope().kind!=='market'||EC.state!=='ready';
 return card('phase',{label:title},privHead(title,'시장 위치'),
  h('p',{class:'reason'},ram(wait||('기준일 '+o.session_day+(m.late?' · 갱신 지연':'')+' · 정보가 갱신되면 바뀌는 값입니다'))),
  separate?[macroMode70(),macroMarket70()]:null,
  emptyRows('phase','시장 위치와 섹터 '+PHASE_SECTORS.length+'개',wait,
  h('p',{class:'sc-phase-line',dataset:{phaseLine:'market'}},ram(position)),
  h('p',{class:'sc-phase-line',dataset:{phaseLine:'rotation'}},ram(rotation)),
  h('div',{class:'sc-row sc-time70',role:'group','aria-label':'순환매 월말 비교'},
   [0,3,6,12].map(n=>chip('rot-back-'+n,n?n+'개월 전':'지금',n===back,()=>{V.rotationBack=n;render();}))),
  h('p',{class:'sub','aria-live':'polite'},ram(past?past.text:back?DASH:'지난 월말의 주도 묶음과 시장 국면을 비교할 수 있습니다.')),
  rotationRing70(rot,back,past),
  h('div',{dataset:{phaseSectors:''}},h('h3',{class:'sc-rel-sec'},'최근 거래일 기준 · 시장 대비'),table),
  h('details',{class:'sc-more-item'},h('summary',null,'한 달 전 상태와 미산출 사유'),
   PHASE_SECTORS.map(([id,ko,g])=>h('p',{class:'sc-tech-val'},h('b',null,ko+' · '+CYCLE_GROUP_KO[g]+' 묶음 '),ram(sector(id))))),
  h('details',{class:'sc-more-item'},h('summary',null,'주도 변화 이력과 확정 기준'),
   h('p',{class:'sc-phase-line',dataset:{phaseLine:'history'}},ram(history)),
   h('p',{class:'sc-phase-line',dataset:{phaseLine:'rules'}},ram(rules))),
  ),
  h('p',{class:'reason'},'연구 기준 · 검증 전 · 200일 평균과 오른 기업 비율로 본 위치이고 전망이 아닙니다 · 확정 기준(네 후보)은 오너 선택 전이라 모두 ◇ 잠정으로 적습니다'));
}
// 기업 홈의 한 줄 (private zone): the same model as the 매크로 tab's card, said in one line; the detail stays on that tab.
function phaseBrief(){
 const P=privSignedIn();if(!P)return null;
 const m=phaseModel(P),o=m.out||null,mk=o?o.market:null,rot=o?o.rotation:null,cf=o?o.confirmation:null;
 const leader=(g)=>g?CYCLE_GROUP_KO[g]||g:'뚜렷하지 않음';
 const text=m.wait||('기준일 '+o.session_day+(m.late?' · 갱신 지연':'')+' · '
  +(mk.status!=='ESTIMATED'?'시장 위치 미산출 · '+phaseWhy(mk.reason):'시장 위치 '+PHASE_KO[mk.phase]+' · '+(STAGE_KO[mk.stage]||mk.stage)+' '+(cf&&cf.confirmed?'◆ 확정':'◇ 잠정'))+' · '
  +(rot.status==='UNAVAILABLE'?'순환매 위치 미산출 · '+phaseWhy(rot.reason):(rot.status==='ROTATING'?'순환매 진행 중':'순환매 뚜렷하지 않음')+' · 지금 주도 '+leader(rot.current)+' '+(rot.confirmed?'◆ 확정':'◇ 잠정')));
 const title='주식시장 위치 한 줄';
 return card('phase-brief',{label:title},privHead(title,'시장 위치'),
  h('p',{class:'sc-phase-line',dataset:{phaseBrief:''}},ram(text)),
  h('p',{class:'reason'},'연구 기준 · 검증 전 · 시장 전체의 위치이고 이 기업의 평가가 아닙니다 · 섹터별 상태와 근거는 매크로 탭'));
}
/* 사건 줄의 주가 반응 (private zone; Codex part event-price-response, decision-free arithmetic): the close-to-close change from
   the session before the filing day to one and five sessions after it, by date (the calendar has no closing times, so whether
   the filing day's close already saw the filing depends on the hour). The sessions and the market series come from the
   hookup's market_snapshot, the bars from company_prices. What cannot be said is said with its reason: unadjusted bars
   without a confirmed split history, a benchmark whose currency and return kind the pack does not state yet, no sector. */
const EV_WHY={ORIGINAL_UNAVAILABLE:'원공시를 찾지 못함',FILING_DATE_MISSING:'접수일 없음',INVALID_CALENDAR:'거래일 자료가 맞지 않음',CALENDAR_COVERAGE:'거래일 자료 범위 밖',WINDOW_TOO_SHORT:'아직 그만큼 지나지 않음',
 SERIES_MISSING:'가격 없음',BASIS_UNKNOWN:'가격 기준 미확인',SPLIT_HISTORY_UNKNOWN:'분할 이력 미확인',CORPORATE_ACTION_IN_WINDOW:'기간 안에 분할이 있음',TRADING_HALT:'거래 정지',BAR_MISSING:'그날 봉 없음',DUPLICATE_BAR:'봉이 겹침',
 INVALID_CLOSE:'종가가 맞지 않음',INVALID_RETURN:'계산할 수 없음',BENCHMARK_BASIS_UNCONFIRMED:'비교 지수의 기준 미확인',BAR_INCOMPLETE:'지수 봉 미완결',BAR_NOT_AVAILABLE:'지수 봉이 기준 시각 뒤에 나옴',SECTOR_UNASSIGNED:'분류 연결 전'};
// The company-wide reasons (the same for every event of the company): said once above the list, a dash on each row.
function evCommon(P,id){
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.eventPriceResponse,x=PRICES[id];
 if(!Part||typeof Part.calculate!=='function')return'주가 반응 · 계산 부품을 읽지 못했습니다';
 if(!x||x.state==='LOADING')return'주가 반응 · 가격을 읽는 중입니다';
 if(!priceHeld(x)||!x.value)return'주가 반응 · 가격을 읽지 못했습니다';
 let snap=null;try{snap=P.peek('market_snapshot');}catch(_){snap=null;}
 if(!snap||(snap.state!=='AVAILABLE'&&snap.state!=='STALE')){const kept=PV.results.market_snapshot;return kept&&kept.state==='LOADING'?'주가 반응 · 거래일 자료를 읽는 중입니다':'주가 반응 · 거래일 자료를 읽지 못했습니다'+(kept&&kept.reason?' · '+(privWhy(kept.reason)||kept.reason):'');}
 return null;
}
function evPriceText(P,e,id){
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.eventPriceResponse,x=PRICES[id];
 if(evCommon(P,id))return'주가 반응 \u2014';
 let snap=null;try{snap=P.peek('market_snapshot');}catch(_){snap=null;}
 if(!snap||(snap.state!=='AVAILABLE'&&snap.state!=='STALE')){const kept=PV.results.market_snapshot;return kept&&kept.state==='LOADING'?'주가 반응 · 거래일 자료를 읽는 중입니다':'주가 반응 · 거래일 자료를 읽지 못했습니다'+(kept&&kept.reason?' · '+(privWhy(kept.reason)||kept.reason):'');}
 let out=null;try{out=Part.calculate(e,snap.value.snapshot,x.value,{});}catch(_){out=null;}
 if(!out)return'주가 반응 NA · 계산할 수 없음';
 if(out.reason||!Array.isArray(out.windows)||!out.windows.length)return'주가 반응 NA · '+(EV_WHY[out.reason]||out.reason||'사유 없음');
 const say=(c,unit)=>c&&c.value!==null&&Number.isFinite(c.value)?(c.value>0?'+':c.value<0?'−':'')+fx(Math.abs(c.value*100),1)+unit:'NA ('+(c?EV_WHY[c.reason]||c.reason:'사유 없음')+')';
 // The stock change of each window, then the market comparison: once when every window has the same reason for having none,
 // per window otherwise.
 const ex=out.windows.map(w=>say(w.marketExcess,'%p')),same=ex.every(t=>t===ex[0]&&t.startsWith('NA'));
 return'공시 뒤 주가 (날짜 기준 · 배당 미반영) · 전날 → '+out.windows.map(w=>'+'+w.offset+'거래일 '+say(w.stock,'%')).join(' · ')
  +' · 시장 대비 '+(same?ex[0]:out.windows.map((w,i)=>'+'+w.offset+'거래일 '+ex[i]).join(' · '))+' · 섹터 대비 NA ('+EV_WHY.SECTOR_UNASSIGNED+')'+(snap.state==='STALE'||x.state==='STALE'?' · 갱신 지연':'');
}
/* ---------- 기술적 분석 탭 (private zone, a company; owner 12/5 chart-fixed layout: the chart stays on top, 지표 then 차트 패턴) ----------
   The company's daily bars (hookup section company_prices, the same read as the price line of the company home) go through
   the chart engine of the old screen, reused unchanged: ResearchIndicators (average lines, RSI, MACD, bands, ATR) and
   PatternEngine with the frozen rules (구간, 박스권 돌파·이탈, 이중 바닥·천장). Nothing is computed for a score.
   Everything made from prices is pixels of the canvas or the text of a [data-ram-price] element. The rows, buttons, classes
   and attributes are fixed lists written here: they are the same whatever the bars are (a read in flight, no bars, a failure
   and a full year give the same elements). What the viewer switches (range, lines, marks) is the viewer's choice, not data. */
const TECH_RANGES=[['1m',21,'1개월'],['3m',63,'3개월'],['6m',126,'6개월'],['1y',252,'1년'],['5y',1260,'5년'],['all',0,'전체']];
const techSpan=()=>TECH_RANGES.find(t=>t[0]===V.techRange)?.[1]??126;
const hasVolume=b=>Number.isFinite(b.v)&&b.v>=0;
function techWindow(m){
 const span=techSpan(),view=m.bars.slice(-span),last=view[view.length-1];
 const period='표시 '+view.length+'거래일'+(span>view.length?' (보유 기간만)':'');
 if(!V.techVolume)return period;
 const missing=view.filter(b=>!hasVolume(b)).length;
 return period+' · 마지막 거래량 '+(hasVolume(last)?fx(last.v,0):'자료 없음')+(missing?' · 거래량 미제공 '+missing+'일':'');
}
const TECH_LINES=[['SMA_20','20일 평균'],['SMA_60','60일 평균'],['SMA_120','120일 평균'],['BOLL','볼린저 밴드']];
const TECH_MARKS=[['zone','지지·저항 구간'],['box','박스권'],['dbl','이중 바닥·천장']];
const TECH_ROWS=[['ma','이동평균선','종가가 평균선 위에 있는지, 얼마나 떨어져 있는지'],['rsi','RSI (14일)','최근 오른 폭과 내린 폭의 비율 · 0~100'],
 ['macd','MACD (12 · 26 · 9)','빠른 평균과 느린 평균의 차이와 그 신호선'],['boll','볼린저 밴드 (20일 · 2σ)','평균에서 표준편차 두 배 위아래 띠 안의 위치'],['atr','ATR (14일)','하루 평균 움직임 폭']];
const TECH_NEW=['이격도','52주 고점·저점 대비 위치','ADX','일목균형표','스토캐스틱','다이버전스','밴드 폭 좁아짐','고점 대비 최대 낙폭','베타','상대강도 선','OBV','거래대금','매물대','MFI','10일 효율비'];
const TECH_PAT_ROWS=[['zone','지지·저항 구간','가격이 여러 번 멈춘 자리'],['box','박스권 돌파·이탈','갇혀 있던 범위를 벗어남'],['dbl','이중 바닥·천장','같은 가격에서 두 번 되돌아섬']];
const TECH_PAT_WAIT=['추세선·채널','갭','되돌림 (재시험)','돌파 실패','머리어깨·역머리어깨','삼중 바닥·천장','원형 바닥·천장','쐐기','삼각 수렴','깃발·페넌트','컵과 손잡이','장악형','망치형·유성형','도지','샛별·저녁별','인사이드 바 상향 확인','NR7 수축'];
const TECH_MEMO=new WeakMap();
const fx=(n,d=2)=>Number.isFinite(n)?(n<0?'−':'')+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'NA';
const pct=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b!==0?(a/b-1)*100:NaN;
const sgn=(n,d=1)=>Number.isFinite(n)?(n>0?'+':n<0?'−':'')+fx(Math.abs(n),d)+'%':'NA';
// The engine's view of the bars kept for this company, made once per value (the hookup hands the same frozen value back).
function techModel(x){
 if(!priceHeld(x)||!x.value||!Array.isArray(x.value.bars))return null;
 const hit=TECH_MEMO.get(x.value);if(hit)return hit;
 const num=(v)=>v===null||v===undefined||v===''?null:Number(v),ts=(d)=>Date.parse(d+'T00:00:00Z')/1000;
 const bars=x.value.bars.map(b=>({day:b.day,t:ts(b.day),o:num(b.open),h:num(b.high),l:num(b.low),c:num(b.close),v:num(b.volume)}));
 // A day counts for the close-based lines (averages, RSI, MACD, bands) when its close is there, whatever else is missing;
 // the candle and the pattern engine need the whole bar.
 const pos=(n)=>Number.isFinite(n)&&n>0,whole=(b)=>[b.o,b.h,b.l,b.c].every(pos);
 const m={bars,ind:null,indWhy:null,run:null,runWhy:null,basis:x.value.basis||null,currency:x.value.currency||null};
 const RI=W.ResearchIndicators,PE=W.PatternEngine,RULES=W.PatternConfigDefaults;
 try{
  if(!RI||typeof RI.calculate!=='function')m.indWhy='ENGINE_MISSING';
  else{const r=RI.calculate(bars.map(b=>({timestamp:b.t,session_status:pos(b.c)?'COMPLETE':'UNKNOWN',open:pos(b.o)?b.o:null,high:pos(b.h)?b.h:null,low:pos(b.l)?b.l:null,close:pos(b.c)?b.c:null,adjusted_close:null})));
   if(r.state==='NOT_AVAILABLE')m.indWhy=r.reason_code||'NOT_AVAILABLE';else m.ind=Object.fromEntries(r.indicators.map(i=>[i.indicator_id,i]));}
 }catch(_){m.ind=null;m.indWhy='CALCULATION_ERROR';}
 try{
  if(!PE||typeof PE.run!=='function'||!RULES)m.runWhy='ENGINE_MISSING';
  else{m.series={schema:'chart-bars/1',timeframe:'D',symbol:x.symbol||'',bars:bars.map(b=>({state:'COMPLETE',ohlc:whole(b)?'PRESENT':'MISSING',session_date:b.day,timestamp:b.t,
   open:b.o,high:b.h,low:b.l,close:b.c,volume:b.v,volume_state:Number.isFinite(b.v)?'REPORTED':'MISSING'}))};m.run=PE.run(m.series,RULES,undefined);}
 }catch(_){m.run=null;m.runWhy='CALCULATION_ERROR';}
 TECH_MEMO.set(x.value,m);return m;
}
const techLast=(m,id)=>{const i=m&&m.ind?m.ind[id]:null;return i&&i.values.length?i.values[i.values.length-1]:null;};
// The live objects of a pattern family with what the engine said when each was formed (levels) and its state now.
/* 민감도 (per pattern family, the viewer's choice: 민감 · 보통 · 완만 = how many bars on each side make a high or a low). With
   every family on 보통 the list is the engine's own run. Otherwise the sensitivity part (IS2ScopeParts.chartSensitivity) runs
   the same engine once per chosen setting and hands back each family's objects; that run is the viewer's setting, not the
   official detection, and is said so. Kept in RAM per bars and choice. */
const TECH_SENS=[['sensitive','민감'],['standard','보통'],['smooth','완만']];
const SENS_MEMO=new WeakMap();
const sensKey=(c=V.techSens)=>['zone','box','dbl'].map(k=>c[k]).join('|');
function techSource(x,m,fam){
 if(!m||!m.run)return{src:null,wait:null};
 const key=sensKey();
 if(key==='standard|standard|standard')return{src:m.run,wait:null};
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.chartSensitivity;
 if(!Part||typeof Part.load!=='function'||!m.series)return{src:null,wait:'민감도 계산 부품을 읽지 못했습니다'};
 let map=SENS_MEMO.get(x.value);if(!map){map=new Map();SENS_MEMO.set(x.value,map);}
 let e=map.get(key);
 if(!e){e={out:null};map.set(key,e);const id=V.path.company,again=()=>{if(V.zone==='private'&&V.path.company===id&&V.tab==='technical')render();};
  // (the choice this entry is kept under is the one copy the calculation gets — read now, not when the calculation starts)
  const chosen={zone:V.techSens.zone,box:V.techSens.box,double:V.techSens.dbl};
  Promise.resolve().then(()=>Part.load({settings:chosen,// (the part signs its input: every field it names must be there — the price basis, no receipt time, no corporate actions)
   readBars:()=>({state:x.state==='STALE'?'STALE':'LIVE',series:{...m.series,basis:m.basis||null,read_at:null},actions:null})}))
   .then(o=>{e.out=o&&typeof o.state==='string'?o:{state:'UNAVAILABLE',reason:'EXPLORATION_INPUT_INVALID'};again();},()=>{e.out={state:'UNAVAILABLE',reason:'EXPLORATION_INPUT_INVALID'};again();});}
 if(!e.out)return{src:null,wait:'고른 민감도로 다시 찾는 중입니다'};
 const g=e.out.groups?e.out.groups[fam==='dbl'?'double':fam]:null;
 return g?{src:g,wait:null}:{src:null,wait:'고른 민감도로 찾지 못했습니다 · '+(e.out.reason||e.out.state)};
}
function techObjects(m,fam,src=m&&m.run){
 if(!m||!src)return[];
 const of={zone:['SUPPORT_RESISTANCE_ZONE'],box:['BOX_BREAKOUT_UP','BOX_BREAKDOWN'],dbl:['DOUBLE_BOTTOM','DOUBLE_TOP']}[fam],formed=new Map();
 for(const tr of src.transitions)if(of.includes(tr.pattern)&&(tr.event==='FORMED'||tr.event==='ACTIVE')&&!formed.has(tr.object_id))formed.set(tr.object_id,tr);
 // (a confirmed signal whose observation window has ended keeps the state CONFIRMED in the engine's output: it is history, not live)
 return src.objects.filter(o=>of.includes(o.pattern)&&['ACTIVE','FORMED','CONFIRMED'].includes(o.state)&&o.last_event!=='OBSERVATION_ENDED'&&formed.has(o.object_id)).map(o=>({o,f:formed.get(o.object_id)}));
}
const TECH_WHY={ENGINE_MISSING:'차트 계산 부품을 읽지 못했습니다',CALCULATION_ERROR:'계산 중 오류',INVALID_DAILY_INPUT:'받은 일봉의 형식이 맞지 않습니다',INVALID_OHLC:'받은 일봉의 고가·저가가 맞지 않습니다',BASIS_UNCONFIRMED:'가격 기준을 확인하지 못했습니다',WARMUP:'봉이 모자랍니다'};
function techIndText(m,id,why){
 if(why)return why;
 if(!m.ind)return'계산하지 못했습니다 · '+(TECH_WHY[m.indWhy]||m.indWhy||'사유 없음');
 const last=m.bars.length?m.bars[m.bars.length-1]:null,c=last?last.c:null;
 if(id==='ma'){const parts=[['SMA_5','5일'],['SMA_20','20일'],['SMA_60','60일'],['SMA_120','120일']].map(([k,ko])=>{const v=techLast(m,k);return ko+' '+(v===null?'NA (봉 부족)':fx(v)+' · 종가가 '+sgn(pct(c,v)));});return parts.join(' / ');}
 if(id==='rsi'){const v=techLast(m,'RSI_14');return v===null?'NA · 봉이 모자랍니다':fx(v,1)+' · '+(v>=70?'70 이상 (오른 폭이 큼)':v<=30?'30 이하 (내린 폭이 큼)':'30 ~ 70 사이');}
 if(id==='macd'){const a=techLast(m,'MACD_12_26'),b=techLast(m,'MACD_SIGNAL_9'),hh=techLast(m,'MACD_HISTOGRAM_12_26_9');return a===null||b===null?'NA · 봉이 모자랍니다':'MACD '+fx(a)+' · 신호선 '+fx(b)+' · 막대 '+fx(hh)+(hh>0?' (신호선 위)':hh<0?' (신호선 아래)':'');}
 if(id==='boll'){const u=techLast(m,'BOLL_UPPER_20_2'),l=techLast(m,'BOLL_LOWER_20_2'),mid=techLast(m,'BOLL_MIDDLE_20');return u===null||l===null?'NA · 봉이 모자랍니다':'상단 '+fx(u)+' · 가운데 '+fx(mid)+' · 하단 '+fx(l)+(Number.isFinite(c)&&u>l?' · 종가는 띠의 '+fx((c-l)/(u-l)*100,0)+'% 높이':'');}
 const v=techLast(m,'ATR_14');return v===null?'NA · 봉이 모자랍니다':fx(v)+(Number.isFinite(c)&&c>0?' · 종가의 '+fx(v/c*100,1)+'%':'');
}
const TECH_STATE={ACTIVE:'살아 있음',FORMED:'형성 · 확인 대기',CONFIRMED:'확인 · 관찰 중'};
function techPatText(m,fam,why,x){
 if(why)return why;
 if(!m.run)return'찾지 못했습니다 · '+(TECH_WHY[m.runWhy]||m.runWhy||'사유 없음');
 const from=techSource(x,m,fam);if(from.wait)return from.wait;
 const list=techObjects(m,fam,from.src);
 if(!list.length)return'지금 살아 있는 것이 없습니다';
 // (decision 120: one found object per line — the lines are one RAM text with line breaks, so the elements stay the same whatever is found)
 const open=list.some(({o})=>o.judgement&&o.judgement.state!=='CONFIRMED')?'\n가격 연속성 미확인 (분할 이력을 받지 못함)':'';
 if(fam==='zone')return list.length+'개 · 최근 3개까지 적습니다\n'+list.slice(-3).map(({f})=>({SUPPORT:'지지',RESISTANCE:'저항',MIXED:'지지·저항'}[f.detail.role]||'구간')+' '+fx(f.detail.low)+' ~ '+fx(f.detail.high)+' (닿은 횟수 '+f.detail.touches+')').join('\n')+open;
 const KO={BOX_BREAKOUT_UP:'상향 돌파',BOX_BREAKDOWN:'하향 이탈',DOUBLE_BOTTOM:'이중 바닥',DOUBLE_TOP:'이중 천장'};
 return list.slice(-3).map(({o,f})=>KO[o.pattern]+' · '+TECH_STATE[o.state]+' · 확인선 '+fx(f.detail.confirm_level)+' · 무효선 '+fx(f.detail.invalidation_level)+' · 형성 '+f.known_at).join('\n')+open;
}
/* 일일 기술 지표 (private zone, contract 5.9 technical_indicators): the producer's table of the operating companies — one row per
   company, a {value, reason} cell per column, ranks and shares of the market, sector and industry where the producer made
   them. The screen only words the chosen company's row: one RAM text, one column per line (the columns are the pack's, so
   they are lines of one text and never elements). A missing value is said with its reason and is never shown as 0. */
// (the five fixed columns of the rank table keep the pack's own key as their name here: the artifact guard does not let
// this bundle spell those field names, so their wording has to come with the pack — asked of Main as a column name field)
const DAILY_KO={'range_52w.position':'52주 범위 안 위치 (0 저점 ~ 1 고점)','range_52w.from_high':'52주 고점 대비','range_52w.from_low':'52주 저점 대비','adx.adx':'ADX (추세의 세기)',
 'ichimoku.cloud_mid_distance':'일목 구름 중심 대비','stochastic.k':'스토캐스틱 %K','stochastic.d':'스토캐스틱 %D','divergence.rsi':'다이버전스 (RSI)','divergence.macd':'다이버전스 (MACD)',
 'efficiency10.ratio':'10일 효율비','atr.price':'ATR','atr.normalized':'ATR ÷ 종가','band_width.width':'밴드 폭','max_drawdown.loss':'고점 대비 최대 낙폭','beta.beta':'베타',
 'relative_strength.rebased':'상대강도 (기준 100)','obv.normalized_change':'OBV 변화','turnover.mean':'하루 평균 거래대금','volume_profile.modal_distance':'매물대 중심 대비','mfi.mfi':'MFI'};
const DAILY_WHY={HISTORY_SHORT:'이력이 짧음',SESSION_GAP:'거래일이 빠짐',SOURCE_MISSING:'자료 없음',BASIS_UNCONFIRMED:'가격 기준 미확인',INVALID_VALUE:'값이 맞지 않음',INVALID_BAR:'봉이 맞지 않음',
 ZERO_DENOMINATOR:'움직임이 없어 계산할 수 없음',BENCHMARK_MISSING:'비교 지수 없음',CONFIRMED_PIVOT_PAIR_MISSING:'확정된 두 전환점이 없음',PIVOT_PAIR_TOO_FAR:'두 전환점이 63거래일보다 멂',
 PIVOT_CONFIRMATION_STALE:'확정 뒤 21거래일이 지남',TRADE_SCOPE_UNCONFIRMED:'거래 범위 미확인',TRADE_SCOPE_OR_CURRENCY_UNCONFIRMED:'거래 범위나 통화 미확인',SERIES_UNBOUND:'가격 계열 연결 전',
 MEASURES_UNAVAILABLE:'측정값 없음',FEWER_THAN_5_VALID:'유효 5곳 미만',CLASSIFICATION_MISSING:'분류 연결 전'};
const dailyWhy=(c)=>c?(DAILY_WHY[c]||'사유 코드')+' ('+c+')':'사유 없음';
const BASIS_KO={market:'시장',sector:'섹터',industry:'산업'};
function dailyValue(unit,v){
 const signed=(d)=>(v>0?'+':v<0?'−':'')+fx(Math.abs(v),d);
 if(unit==='PERCENT')return signed(1)+'%';
 if(unit==='PERCENT_PER_DAY')return fx(v,2)+'% / 일';
 if(unit==='USD_PER_TRADING_DAY'){const a=Math.abs(v);return(a>=1e9?fx(v/1e9,2)+'십억':a>=1e6?fx(v/1e6,1)+'백만':fx(v,0))+' USD / 거래일';}
 if(unit==='SIGN')return v>0?'상승 쪽 (+1)':v<0?'하락 쪽 (−1)':'없음 (0)';
 if(unit==='INDEX')return fx(v,1);
 return fx(v,2);
}
function privSection(P,id,what){
 let res=null;try{res=P.peek(id);}catch(_){res=null;}
 if(res&&(res.state==='AVAILABLE'||res.state==='STALE'))return{value:res.value,asOf:res.asOf,late:res.state==='STALE'};
 const kept=PV.results[id];
 return{wait:kept&&kept.state==='LOADING'?'비공개 자료를 읽는 중입니다':what+' · '+(kept&&kept.reason?privWhy(kept.reason)||kept.reason:'읽지 못했습니다')};
}
function techDailyText(P,r){
 const s=privSection(P,'technical_indicators','일일 지표 준비 중');if(s.wait)return s.wait;
 const t=s.value,row=t.rows.find(x=>x.company_id===r.company_id),head='기준일 '+t.evaluation_day+(s.late?' · 갱신 지연':'')+' · 운영 기업 '+t.rows.length+'곳 가운데';
 if(!row)return head+'\n이 기업은 표에 없습니다';
 if(row.reason)return head+'\n이 기업은 평가하지 못했습니다 · '+dailyWhy(row.reason);
 const rank=(m)=>m.rank===null?'비교 불가 · '+dailyWhy(m.reason):m.rank+'위 / '+m.valid_n+'곳 · 상위 '+fx(m.top_pct_numerator/m.top_pct_denominator,1)+'%';
 return head+'\n'+t.columns.map(c=>{const cell=row.cells[c.key],name=(DAILY_KO[c.key.replace(/\.(market|sector|industry)$/,'')]||c.key)+(c.comparison_basis?' · '+BASIS_KO[c.comparison_basis]+' 기준':'');
  const cmp=cell.comparisons?Object.keys(BASIS_KO).filter(k=>cell.comparisons[k]).map(k=>BASIS_KO[k]+' '+rank(cell.comparisons[k])):[];
  const days=cell.confirmed_day?' · 전환점 '+cell.first_pivot_day+' → '+cell.last_pivot_day+' · 확정 '+cell.confirmed_day:'';
  return name+': '+(cell.value===null?'NA · '+dailyWhy(cell.reason):dailyValue(c.unit,cell.value))+days+(cmp.length?' · '+cmp.join(' · '):'')+(c.label?' · '+c.label:'')+(c.settings_label?' · '+c.settings_label:'');}).join('\n');
}
/* 패턴 필터 (private zone, contract 5.10 pattern_rows, scope level of the 기술적 분석 tab): the producer's one row per operating
   company, read by Codex's patternFilter part. The viewer picks a pattern, its direction and state, and where the price
   stands now; the screen says how many companies meet all of it, how many could be judged at all, and which. A company
   that could not be judged is counted apart with its reason and is never counted as "does not meet". The answer is one
   RAM text (the names are lines of it): which companies meet a private condition is itself a private judgement. */
const PATF_KINDS=[['BOX','박스권']],PATF_DIRS=[['ANY','전체'],['UP','▲ 상승 쪽'],['DOWN','▼ 하락 쪽']],PATF_STATES=[['ANY','전체'],['FORMED','형성 중'],['CONFIRMED_OBSERVING','확인 뒤 관찰 중']];
const PATF_NOW=[['NEAR_SUPPORT','지지 가까이'],['NEAR_RESISTANCE','저항 가까이'],['INSIDE_ZONE','구간 안'],['NO_UPPER_RESISTANCE','위쪽 저항 없음']];
const PATF_WHY={SOURCE_MISSING:'자료 없음',EVALUATION_DAY_MISMATCH:'평가일이 다름',SESSION_GAP:'거래일이 빠짐',PRICE_UNCONFIRMED:'가격 미확인',PATTERN_SOURCE_MISSING:'패턴 자료 없음',INVALID_GEOMETRY:'도형이 맞지 않음',
 RULE_PROFILE_PENDING:'기준 숫자 확정 전',PARTIAL_PATTERN_INPUT:'일부 패턴만 평가',ZONE_SOURCE_MISSING:'구간 자료 없음',ZONE_INPUT_INVALID:'구간이 맞지 않음'};
const PATF_MAX=30;
function patFilterText(P){
 const s=privSection(P,'pattern_rows','패턴 판정 표 준비 중');if(s.wait)return s.wait;
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.patternFilter;
 if(!Part||typeof Part.matchPattern!=='function')return'패턴 필터 부품을 읽지 못했습니다';
 const f=V.patF,rows=s.value.pattern_rows,now=PATF_NOW.filter(([k])=>f.now.has(k));
 const results=rows.map(row=>[Part.matchPattern(row,f.kind,f.dir,f.st),...now.map(([k])=>Part.current(row,k))]);
 const n=Part.counts(results),met=[],why=new Map();
 rows.forEach((row,i)=>{const c=results[i];
  if(c.every(x=>x===true))met.push(row.company_id);
  else if(!c.every(x=>typeof x==='boolean')){const code=row.reason||(c[0]===null?'PATTERN_NOT_EVALUATED':[row.support.reason,row.resistance.reason].find(Boolean)||'ZONE_SOURCE_MISSING');why.set(code,(why.get(code)||0)+1);}});
 const name=(id)=>{const r=M.byId.get(id);return r?shortName(r):id;},names=met.map(name).sort((a,b)=>a.localeCompare(b,'ko'));
 const unjudged=n.total-n.evaluable;
 return'기준일 '+s.value.asOf+(s.late?' · 갱신 지연':'')+' · 충족 '+n.matched+'곳 / 판정 가능 '+n.evaluable+'곳 / 전체 '+n.total+'곳'
  +(unjudged?'\n판정 불가 '+unjudged+'곳 (충족 안 함으로 세지 않음) · '+[...why].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1)).map(([c,k])=>(c==='PATTERN_NOT_EVALUATED'?'이 패턴을 평가하지 않음':PATF_WHY[c]||c)+' '+k).join(' · '):'')
  +'\n'+(names.length?'충족 기업\n'+names.slice(0,PATF_MAX).join('\n')+(names.length>PATF_MAX?'\n외 '+(names.length-PATF_MAX)+'곳':''):'충족 기업 없음');
}
function patFilterCard(){
 const P=privSignedIn();if(!P)return null;
 const f=V.patF,set=(patch)=>{V.patF={...f,...patch};render();},title='패턴 필터 · 운영 기업';
 return card('patf',{label:title},privHead(title,'패턴 판정'),
  h('p',{class:'reason'},'고른 조건을 모두 채우는 기업 수와 이름입니다 · 형태가 맞는 것과 오를 확률은 다릅니다 · 연구 기본값 · 투자 유용성 미검증 · 판정하지 못한 기업은 따로 셉니다'),
  h('p',{class:'sc-sub-title sc-patf-label'},'패턴'),
  seg('패턴','sc-patf-seg',...PATF_KINDS.map(([k,ko])=>segBtn('patf-kind-'+k.toLowerCase(),ko,f.kind===k,()=>set({kind:k})))),
  h('p',{class:'sc-sub-title sc-patf-label'},'방향'),
  seg('방향','sc-patf-seg',...PATF_DIRS.map(([k,ko])=>segBtn('patf-dir-'+k.toLowerCase(),ko,f.dir===k,()=>set({dir:k})))),
  h('p',{class:'sc-sub-title sc-patf-label'},'상태'),
  seg('상태','sc-patf-seg',...PATF_STATES.map(([k,ko])=>segBtn('patf-st-'+k.toLowerCase().replace(/_/g,'-'),ko,f.st===k,()=>set({st:k})))),
  h('p',{class:'sc-sub-title sc-patf-label'},'지금 가격의 자리 (여러 개 고르면 모두 채워야 함)'),
  h('div',{class:'sc-row',dataset:{patfNow:''}},...PATF_NOW.map(([k,ko])=>chip('patf-now-'+k.toLowerCase().replace(/_/g,'-'),ko,f.now.has(k),()=>{const now=new Set(f.now);now.has(k)?now.delete(k):now.add(k);set({now});}))),
  h('p',{class:'sc-tech-val sc-patf-out',dataset:{patfOut:''}},ram(patFilterText(P))),
  h('p',{class:'reason'},'「가까이」는 지금 종가에서 3% 안입니다 · 다른 패턴은 생산 쪽 평가가 붙는 대로 고를 수 있습니다 · 이름은 가나다순, 최대 '+PATF_MAX+'곳'));
}
/* 운영 팩 줄 (시안 v47 기업 요약 · 리더보드 범위 카드; 결정 124). The owner's operating pack (signed in, private) is read only
   through Codex's part IS2ScopeParts.operatingView, which maps the pack's own column names; this bundle names none of them.
   Every rank, return, level and count here is private: it is written only as one [data-ram-price] text (and the index line as
   canvas pixels), and the elements around it are the same whatever the pack holds. A missing value keeps its reason code. */
const OPV=()=>W.IS2ScopeParts&&W.IS2ScopeParts.operatingView||null;
const opNum=(v)=>v===null||v===undefined?null:Number(v);
const opPct=(c)=>{const v=opNum(c.value);return v===null||!Number.isFinite(v)?'값 없음'+(c.reason?' ('+c.reason+')':''):(v>0?'+':v<0?'−':'')+fx(Math.abs(v),1)+'%';};
const opRank=(c)=>c.rank===null||c.rank===undefined?'비교 불가'+(c.reason?' ('+c.reason+')':''):c.rank+' / '+c.n;
const opScore=(c)=>{const v=opNum(c.value);return v===null||!Number.isFinite(v)?'값 없음'+(c.reason?' ('+c.reason+')':''):fx(v,1);};
function opCompanyText(P,r){
 const s=privSection(P,'operating_pack','운영 기업 묶음 준비 중');if(s.wait)return s.wait;
 const api=OPV();if(!api)return'운영 묶음을 읽는 부품이 없습니다';
 let x=null;try{x=api.company(s.value,r.company_id);}catch(_){x=null;}
 if(!x)return'이 기업은 운영 묶음에 없습니다';
 return['기준일 '+x.day+(s.late?' · 갱신 지연':''),
  '순위 · 전체 '+opRank(x.ranks.market)+' · 섹터 안 '+opRank(x.ranks.sector)+' · 하위 산업 안 '+opRank(x.ranks.industry),
  '섹터별 기준 순위 '+opRank(x.ranks.sectorModel)+' · 종합 '+opScore(x.sectorModel.total)+' · Q '+opScore(x.sectorModel.q)+' · G '+opScore(x.sectorModel.g)+' · V '+opScore(x.sectorModel.v),
  '6개월 '+opPct(x.returns.m6)+' · 오늘 '+opPct(x.returns.today)].join('\n');
}
function opCompanyBlock(r){
 const P=privSignedIn();
 return h('div',{class:'sc-co-priv',dataset:{coPriv:''}},h('p',{class:'sc-sub-title'},'비공개 · KIS 기준'),h('p',{class:'sc-tech-val'},ram(opCompanyText(P,r))));
}
// The group index of the scope on screen; the drawn line reads the same days from GIDX.
// Each canvas keeps its own series so a later card cannot replace an earlier line.
const groupSeries70=new WeakMap();
// The ratio is drawn in the canvas, never in style, class, width or an ARIA attribute.
const groupRatios70=new WeakMap();
function groupRatio70(label,count,total,accent){
 const ok=Number.isInteger(count)&&Number.isInteger(total)&&total>0&&count>=0&&count<=total;
 const cv=h('canvas',{width:'320',height:'10',class:'sc-track70','aria-hidden':'true'});
 groupRatios70.set(cv,{ratio:ok?count/total:null,accent});
 return h('span',{class:'sc-ratio70'},h('span',{class:'sc-comparerow70'},label,h('b',null,ram(ok?Math.round(count*100/total)+'%':'—'))),
  cv,h('span',{class:'sc-count70'},ram(ok?total+'곳 중 '+count+'곳':'자료 없음')));
}
function groupSpark70(sc,rows,technical){
 const P=privSignedIn(),k=sc.kind,id=k==='industry'?sc.industry:sc.sector;
 const canvas=h('canvas',{width:'320',height:'78',class:'sc-spark70','aria-hidden':'true'});
 const s=privSection(P,'operating_pack','지수 확인 전');
 let x=null,companies=null;
 if(s.value&&(k==='industry'||k==='sector')){
  try{x=OPV().index(s.value,k,id);}catch(_){x=null;}
  if(technical)try{companies=OPV().companies(s.value,rows.map(r=>r.company_id));}catch(_){companies=null;}
 }
 const days=x&&!x.reason?x.days.slice(-40):[],last=days[days.length-1];
 const n=last?opNum(last.change):null;
 const ret=Number.isFinite(n)?(n>0?'▲ +':n<0?'▼ −':'')+fx(Math.abs(n),2)+'%':'—';
 const valid=(companies||[]).map(c=>opNum(c.returns.m6.value)).filter(Number.isFinite);
 groupSeries70.set(canvas,days);
 return h('span',{class:'sc-spark-block'},
  h('span',{class:'sc-comparerow70'},'전일 대비',h('strong',null,ram(ret))),canvas,
  groupRatio70('상승 기업',last?.up,last?.evaluable,'--q'),
  technical?groupRatio70('6개월 수익률 > 0%',valid.filter(a=>a>0).length,valid.length,'--g'):null,
  h('span',{class:'sc-spark-day70'},ram((last?last.day+' · '+days.length+'일':s.wait||x?.reason||'지수 미제공')+(s.late?' · 갱신 지연':'')+baselineBeside())));
}
function drawGroupRatio70(c){
 const g=c.getContext('2d'),m=groupRatios70.get(c);if(!g||!m)return;
 g.clearRect(0,0,c.width,c.height);
 if(m.ratio!==null){g.fillStyle=W.getComputedStyle(root).getPropertyValue(m.accent).trim()||'#4984b8';g.fillRect(0,0,c.width*m.ratio,c.height);}
}
// A window must end at the displayed session. Never compress holes in the series.
function groupMetric70(series,i,n,kind){
 const count=n+(kind==='ma'?0:1);
 if(i+1<count)return null;
 const a=series.slice(i-count+1,i+1);
 if(a.some(v=>!Number.isFinite(v)||v<=0))return null;
 const sum=xs=>xs.reduce((acc,v)=>acc+v,0);
 if(kind==='ma')return sum(a)/n;
 if(kind==='mom')return (a[n]/a[0]-1)*100;
 const changes=a.slice(1).map((v,j)=>v-a[j]);
 if(kind==='rsi'){
  const movement=sum(changes.map(Math.abs));
  return movement?100*sum(changes.filter(v=>v>0))/movement:50;
 }
 const ret=changes.map((v,j)=>100*v/a[j]),mean=sum(ret)/n;
 return Math.sqrt(sum(ret.map(v=>(v-mean)**2))/(n-1));
}
const indexOptions70=new WeakMap();
// Keep derived membership in one session-only text node, independent of table geometry and URLs.
const momRules70=[['positive','0% 초과'],['above','중앙값 이상'],['below','중앙값 이하'],['top','상위 30%']];
function toggleMomentum70(months){
 PV.positiveMonths=PV.positiveMonths===months?null:months;
 PV.momRule='positive';render();
}
function momentumMatches70(sc,months){
 const section=privSection(privSignedIn(),'technical_indicators','일일 지표 준비 중');
 if(section.wait)return section.wait;
 const t=section.value,cols=t.columns.filter(c=>c.component_id==='value'&&c.unit==='PERCENT'&&c.indicator_id===['momentum',months+'m'].join('_'));
 if(cols.length!==1)return '이 기간의 모멘텀 자료가 없습니다.';
 const rows=rowsOf(sc),byId=new Map(t.rows.map(r=>[r.company_id,r]));
 const valid=[];
 for(const r of rows){
  const item=byId.get(r.company_id),cell=item?.cells[cols[0].key];
  if(!item||item.reason||!cell||cell.reason||!Number.isFinite(cell.value))continue;
  valid.push([r,cell.value]);
 }
 valid.sort((a,b)=>b[1]-a[1]);
 const n=valid.length,day=t.evaluation_day+(section.late?' · 갱신 지연':'');
 if(!n)return day+' · 판정할 수 있는 기업이 없습니다.';
 const rule=PV.momRule||'positive',median=(valid[Math.floor(n/2)][1]+valid[Math.floor((n-1)/2)][1])/2;
 if(rule!=='positive'&&!A.statsAllowed(sc))return day+' · 분류 전 범위에서는 중앙값과 상위 비율을 비교하지 않습니다.';
 if(rule==='top'&&n<10)return day+' · 상위 30%는 유효한 기업이 10곳 이상일 때 비교합니다.';
 const limit=rule==='top'?valid[Math.ceil(n*3/10)-1][1]:median;
 const allowed=new Set(result().f.met);
 const hits=valid.filter(([r,v])=>allowed.has(r.company_id)&&(rule==='positive'?v>0:rule==='below'?v<=limit:v>=limit));
 const fmt=v=>dailyValue('PERCENT',v);
 return [day,'충족 '+hits.length+' / 모멘텀 판정 가능 '+n+' / 전체 '+rows.length,
  A.statsAllowed(sc)?'최소 '+fmt(valid[n-1][1])+' · 중앙 '+fmt(median)+' · 최대 '+fmt(valid[0][1]):'분류 전 · 분포 제외',
  rule==='top'?'경계 '+fmt(limit)+' · 동점 포함':'자료가 없는 기업 제외 · 수익률순',
  ...hits.map(([r,v])=>codeOf(r)+'　'+fmt(v))].join('\n');
}
function momentumPanel70(sc){
 const m=PV.positiveMonths;
 if(!m||!privSignedIn())return null;
 const rule=PV.momRule||'positive';
 return card('mom-results',{label:'모멘텀 충족 기업'},privHead(m+'개월 모멘텀 · '+momRules70.find(([k])=>k===rule)[1],'일일 지표'),
  h('div',{class:'sc-row'},...[3,6,12].map(n=>chip('mom-length-'+n,n+'개월',m===n,()=>{PV.positiveMonths=n;render();}))),
  h('div',{class:'sc-row'},...momRules70.map(([k,title])=>chip('mom-rule-'+k,title,k===rule,()=>{PV.momRule=k;render();}))),
  reason('분포는 현재 범위 기준 · 아래 목록은 QGV·분류 조건도 함께 적용 · 순위표는 그대로 유지'),
  btn('clear-mom','모멘텀 조건 해제',()=>{delete PV.positiveMonths;delete PV.momRule;render();}),
  h('p',{class:'sc-tech-val sc-positive70'},ram(momentumMatches70(sc,m))));
}
function scopeIndicators70(canvas,days,sc){
 const settings=PV.groupSettings||(PV.groupSettings=new Map());
 const parent=sc.kind==='market'?'market':'sector:'+sc.sector,key=sc.kind==='industry'?'industry:'+sc.industry:parent;
 const from=settings.get(key)||settings.get(parent)||settings.get('market')||{ma:2,rsi:1,mom:1,vol:1,hidden:{}};
 const prefs={...from,hidden:{...from.hidden}};
 const levels=days.map(d=>opNum(d.level)),end=levels.length-1;
 const query=(k,n,i=end)=>groupMetric70(levels,i,n,k);
 const tail=(k,n)=>levels.slice(-60).map((_,i,a)=>query(k,n,end-a.length+1+i));
 const pair=[[5,20],[10,40],[20,60]][prefs.ma],rsi=[[9,65,35],[14,70,30],[21,75,25]][prefs.rsi];
 const avg=pair.map(n=>tail('ma',n));
 indexOptions70.set(canvas,{ma:prefs.hidden.ma?[]:pair,averages:prefs.hidden.ma?[]:avg});
 const num=(x,suffix='')=>Number.isFinite(x)?fx(x,2)+suffix:'—';
 const row=(k,title,detail,choices)=>{
  const off=!!prefs.hidden[k],keyBtn='gopt-'+k;
  const select=(id,fn)=>{fn();settings.set(key,prefs);render();root.querySelector('[data-k="'+id+'"]')?.focus({preventScroll:true});};
  return h('div',{class:'sc-gopt-row'},
   chip(keyBtn,title,!off,()=>select(keyBtn,()=>{prefs.hidden[k]=!off;}),{'aria-label':title+' 표시'}),
   h('div',{class:'sc-gopt-choices',role:'group','aria-label':title+' 계산 조건'},...choices.map((name,i)=>chip(keyBtn+i,name,prefs[k]===i,()=>select(keyBtn+i,()=>{prefs[k]=i;})))),
   off?null:h('div',{class:'sc-gopt-detail'},ram(detail)));
 };
 const windows=[63,126,252],mom=windows[prefs.mom],vol=windows[prefs.vol];
 const rsiCanvas=h('canvas',{class:'sc-priv-chart sc-gidx-chart',width:'720',height:'128',dataset:{gidxChart:''},role:'img','aria-label':'RSI 0~100 · 상하 기준선과 최근 최대 60일'});
 groupSeries70.set(rsiCanvas,tail('rsi',rsi[0]).map(level=>({level})));
 indexOptions70.set(rsiCanvas,{averages:[],bounds:rsi.slice(1)});
 return h('div',{class:'sc-gopt'},
  h('div',{class:'sc-comparerow70'},h('strong',null,'지표 설정'),settings.has(key)?btn('gopt-reset','설정 초기화',()=>{settings.delete(key);render();}):h('small',null,sc.kind==='market'?'기본 설정':'상위 설정 적용')),
  row('ma','이동평균',pair.map(n=>n+'일 '+num(query('ma',n))).join('  /  '),['5·20일','10·40일','20·60일']),
  row('rsi','RSI',rsi[0]+'일 '+num(query('rsi',rsi[0]))+' · 기준 '+rsi[1]+' / '+rsi[2],['9일','14일','21일']),
  prefs.hidden.rsi?null:rsiCanvas,
  row('mom','모멘텀',mom+'거래일 수익률 '+num(query('mom',mom),'%'),['3개월','6개월','12개월']),
  row('vol','변동성',vol+'거래일 · 일간 표준편차 '+num(query('vol',vol),'%'),['63일','126일','252일']),
  h('small',null,'지표명으로 켜고 끄기 · 민감 → 보통 → 완만 · — 는 연속 자료 부족'),
  chip('gopt-positive',([3,6,12][prefs.mom])+'개월 모멘텀 · '+(PV.positiveMonths===[3,6,12][prefs.mom]?'조건 해제':'리더보드에 표시'),PV.positiveMonths===[3,6,12][prefs.mom],()=>{
   const m=[3,6,12][prefs.mom];
   toggleMomentum70(m);
  }));
}
function opIndexText(P,sc,canvas,history){
 const s=privSection(P,'operating_pack','운영 기업 묶음 준비 중');if(s.wait)return s.wait;
 const api=OPV();if(!api)return'운영 묶음을 읽는 부품이 없습니다';
 const kind=sc.kind==='industry'?'industry':sc.kind==='sector'?'sector':'market',id=kind==='industry'?sc.industry:kind==='sector'?sc.sector:null;
 let x=null;try{x=api.index(s.value,kind,id);}catch(_){x=null;}
 if(!x)return'그룹 지수를 읽지 못했습니다';
 if(x.reason)return'그룹 지수 없음 ('+x.reason+')';
 // The latest session is the pack's last row even when its level is missing (bot #770): it is then said so, never replaced
 // by an earlier session's reading.
 const ok=(d)=>opNum(d.level)!==null&&Number.isFinite(opNum(d.level)),days=x.days.filter(ok);
 if(!x.days.length||!days.length)return'그룹 지수 값이 없습니다';
 if(history)history.days=x.days;
 groupSeries70.set(canvas,x.days.slice(-60));
 const last=x.days[x.days.length-1],prev=days[days.length-1],chg=opNum(last.change),num=(v)=>v===null||v===undefined?'값 없음':v;
 return[(ok(last)?'지수 '+fx(opNum(last.level),1):'지수 값 없음 · 마지막 값 '+fx(opNum(prev.level),1)+' ('+prev.day+')')+' (첫날 '+days[0].day+' = 100) · 오늘 '+(chg===null||!Number.isFinite(chg)?'값 없음':(chg>0?'+':chg<0?'−':'')+fx(Math.abs(chg),2)+'%'),
  '상승 '+num(last.up)+' / 평가 가능 '+num(last.evaluable)+' · 구성 '+last.members+'곳 · 기준일 '+last.day+(s.late?' · 갱신 지연':''),
  (x.label||'')+' · 값 있는 날 '+days.length+'일'].join('\n');
}
function opIndexBlock(sc,technical=false){
 const canvas=h('canvas',{class:'sc-priv-chart sc-gidx-chart',width:'720',height:'200',dataset:{gidxChart:''},role:'img','aria-label':'비공개 그룹 지수와 이동평균 · 지수 값은 위 문장에 있습니다'});
 const history={},P=privSignedIn(),text=opIndexText(P,sc,canvas,history);
 const controls=technical?scopeIndicators70(canvas,history.days||[],sc):null;
 const ma=technical?indexOptions70.get(canvas).ma:[5,20];
 return h('div',{class:'sc-gidx',dataset:{gidx:''}},h('p',{class:'sc-sub-title'},'그룹 지수 · 비공개 · KIS 기준'),
  h('p',{class:'sc-tech-val'},ram(text)),
  h('div',{class:'sc-idx-pair70'},groupChanges70(canvas),
   h('div',null,h('div',{class:'sc-idx-key70'},h('b',null,'지수'),...ma.map(n=>h('span',null,n+'일')),'최대 60일'),canvas)),controls);
}
function groupChanges70(series){
 const cv=h('canvas',{class:'sc-priv-chart sc-changes70',width:'720',height:'200',role:'img','aria-label':'최근 최대 30거래일 등락률 · 위는 상승, 아래는 하락'});
 groupSeries70.set(cv,(groupSeries70.get(series)||[]).slice(-30));
 return h('div',null,h('div',{class:'sc-idx-key70'},'일별 등락률 · 최대 30일'),cv);
}
function drawChanges70(c){
 const g=c.getContext('2d');if(!g)return;
 const w=c.width,y=c.height/2,css=W.getComputedStyle(root);
 g.clearRect(0,0,w,c.height);
 const d=(groupSeries70.get(c)||[]).map(a=>opNum(a.change)),valid=d.filter(Number.isFinite);
 if(!valid.length){canvasNote(g,w,c.height,'등락률 미제공');return;}
 const step=(w-24)/d.length,max=Math.max(...valid.map(Math.abs))||1;
 g.fillStyle=css.getPropertyValue('--dash').trim()||'#999';g.fillRect(12,y-1,w-24,2);
 d.forEach((v,i)=>{
  if(!Number.isFinite(v))return;
  g.fillStyle=css.getPropertyValue(v<0?'--q':v>0?'--prob':'--ink').trim()||'#777';
  g.fillRect(12+(i+.13)*step,y,step*.74,v===0?2:-(y-12)*v/max);
 });

}
function drawGroupIndex(c){
 const g=c.getContext&&c.getContext('2d');if(!g)return;
 const Wd=c.width,Ht=c.height,css=W.getComputedStyle(root),ink=css.getPropertyValue('--ink').trim()||'#161616',hair=css.getPropertyValue('--hair').trim()||'#D6D6D6';
 g.clearRect(0,0,Wd,Ht);g.lineWidth=1;g.strokeStyle=hair;g.beginPath();g.moveTo(12,Ht-14.5);g.lineTo(Wd-12,Ht-14.5);g.stroke();
 // Every session keeps its place on the axis; a session without a level breaks the line (Codex #770), and a lone value
 // between two gaps is a dot. Nothing is drawn across a missing session.
 // A single session is a valid reading too (Codex #770): one dot in the middle; an empty or all-missing series draws nothing.
 const d=groupSeries70.get(c)||[];if(!d.length){if(!c.classList.contains('sc-spark70'))canvasNote(g,Wd,Ht,'차트 없음 · 설명 참고');return;}
 const v=d.map(x=>{const n=opNum(x.level);return n!==null&&Number.isFinite(n)?n:null;}),have=v.filter(y=>y!==null);if(!have.length){if(!c.classList.contains('sc-spark70'))canvasNote(g,Wd,Ht,'차트 없음 · 설명 참고');return;}
 const opt=indexOptions70.get(c),averages=opt?opt.averages:c.classList.contains('sc-spark70')?[]:['ma5','ma20'].map(k=>d.map((x,i)=>v[i]===null?null:opNum(x[k])));
 const all=opt?.bounds?[0,100]:have.concat(...averages).filter(Number.isFinite);
 const lo=Math.min(...all),hi=Math.max(...all),X=i=>d.length<2?Wd/2:12+(Wd-24)*i/(d.length-1),Y=y=>Ht-20-(Ht-36)*(hi===lo?.5:(y-lo)/(hi-lo));
 const plot=(values,color,dash)=>{
 g.strokeStyle=g.fillStyle=css.getPropertyValue(color).trim()||ink;g.lineWidth=1.8;g.lineJoin='round';g.setLineDash(dash);
 let run=[];const flush=()=>{if(run.length===1){g.beginPath();g.arc(X(run[0]),Y(values[run[0]]),2.5,0,7);g.fill();}else if(run.length>1){g.beginPath();run.forEach((i,k)=>k?g.lineTo(X(i),Y(values[i])):g.moveTo(X(i),Y(values[i])));g.stroke();}run=[];};
 values.forEach((y,i)=>{if(!Number.isFinite(y))flush();else run.push(i);});flush();
 };
 if(opt?.bounds)opt.bounds.forEach(n=>plot(v.map(()=>n),'--muted',[5,6]));
 averages.forEach((line,i)=>plot(line,i?'--g':'--v-ink',i?[9,5]:[]));
 plot(v,'--tech-price',[]);
}
/* 비공개 순위표 (위임 판단 8; 시안 v47 「V · 비공개 · KIS 기준」). Ordered by the owner's pack through Codex's operatingView:
   the order lives only in memory (PRT.ids). Every row is the same element with the same attributes whatever company it holds;
   the rank, name, scores and the favourite mark are each one [data-ram-price] text. A row or its name button opens the company
   the memory order puts there; the star button keeps one fixed name and toggles that company. Row count is the scope's public
   member count (and the page), so it says nothing private. Filters, the PC preview highlight and disabled stars are left out
   here because each would differ by row position. Null when the pack cannot order this scope: the public table is shown. */
const PRT_KEYS=[['total','종합'],['q','Q'],['g','G'],['v','V'],['display_name','기업']];
let PRT={ids:[],sig:''};
function privRankTable(rows,sc){
 const P=privSignedIn(),s=privSection(P,'operating_pack','');if(s.wait)return null;
 const api=OPV();if(!api||!api.order)return null;
 const sort=V.psort||(V.psort={key:'total',dir:'desc'}),inScope=new Set(rows.map(r=>r.company_id));
 let all=[];try{all=api.order(s.value,sort.key,sort.dir);}catch(_){all=[];}
 if(!all.length)return null;
 // The private table only when the pack orders every company of this public scope (Codex #772): a partial or empty
 // overlap keeps the public table rather than showing fewer rows than the scope holds.
 // Checked before paging (Codex #772): the scope's ordered IDs are unique and cover every public member, else the public table.
 const ids=all.filter(id=>inScope.has(id)),seen=new Set(ids);if(!ids.length||seen.size!==ids.length||seen.size!==inScope.size||[...inScope].some(id=>!seen.has(id)))return null;
 const kind=sc.kind==='industry'?'industry':sc.kind==='sector'?'sector':'market';
 const sig=JSON.stringify([V.path,sort]);if(sig!==PRT.sig){PRT.sig=sig;V.ppage=1;}
 const pages=Math.max(1,Math.ceil(ids.length/PAGE)),page=Math.min(Math.max(1,V.ppage||1),pages);V.ppage=page;
 const shown=ids.slice((page-1)*PAGE,page*PAGE);PRT.ids=shown;
 // One read of the page (Codex #775); a page the part cannot read whole falls back to the public table.
 let recs=null;try{recs=api.companies?api.companies(s.value,shown):shown.map(id=>api.company(s.value,id));}catch(_){recs=null;}
 if(!recs||recs.length!==shown.length||recs.some(x=>!x))return null;
 const cell=(i,f)=>f(recs[i]);
 const nameOf=(id)=>{const r=M.byId.get(id);return r?shortName(r):id;};
 const open=(i)=>()=>{const id=PRT.ids[i];if(id)openCompany(id);};
 const star=(i)=>(e)=>{e.stopPropagation();const id=PRT.ids[i];if(!id)return;const on=V.favs.has(id);
  if(!on&&V.favs.size>=FAV_MAX){V.prtNote='즐겨찾기는 '+FAV_MAX+'개까지입니다';render();return;}V.prtNote=null;
  deviceWrite(e,'toggleFavorite',id,()=>{if(on)V.favs.delete(id);else V.favs.add(id);});render();};
 const tr=(id,i)=>h('tr',{class:'sc-prt-row',onclick:open(i)},
  h('td',null,ram(cell(i,x=>opRank(x.ranks[kind])))),
  h('td',{class:'sc-nm'},h('button',{type:'button',class:'sc-name',dataset:{k:'prt-open-'+i},'aria-label':'이 줄의 기업 열기',onclick:(e)=>{e.stopPropagation();open(i)();}},ram(nameOf(id)))),
  h('td',{class:'sc-total'},ram(cell(i,x=>opScore(x.scores.total)))),h('td',{class:'ax-q'},ram(cell(i,x=>opScore(x.scores.q)))),
  h('td',{class:'ax-g'},ram(cell(i,x=>opScore(x.scores.g)))),h('td',{class:'ax-v'},ram(cell(i,x=>opScore(x.scores.v)))),
  h('td',{class:'sc-prt-fav'},h('button',{type:'button',class:'btn sc-btn sc-prt-star',dataset:{k:'prt-fav-'+i},'aria-label':'이 줄의 기업 즐겨찾기 바꾸기',onclick:star(i)},ram(V.favs.has(id)?'★':'☆'))));
 const th=(key,label,cls)=>h('th',{scope:'col',class:cls||null,'aria-sort':sort.key===key?(sort.dir==='asc'?'ascending':'descending'):null},
  h('button',{type:'button',class:'sc-sort',dataset:{k:'psort-'+key},onclick:()=>{V.psort=sort.key===key?{key,dir:sort.dir==='asc'?'desc':'asc'}:{key,dir:key==='display_name'?'asc':'desc'};render();}},label));
 const pg=(n,label,k)=>h('button',{type:'button',class:'sc-pgarrow',dataset:{k},disabled:n<1||n>pages,'aria-label':label,onclick:()=>{V.ppage=n;render();}},k==='ppage-prev'?'‹':'›');
 const rankHead=kind==='market'?'순위':kind==='sector'?'섹터 안 순위':'하위 산업 안 순위';
 return card('table',{label:'기업 순위표'},h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},'기업 순위표'),h('span',{class:'pill'},'비공개 · KIS 기준')),
  h('p',{class:'reason sc-caption',dataset:{caption:'',prtCaption:''}},M.population.name+' · 기준일 '+s.value.evaluation_day+(s.late?' · 갱신 지연':'')+' · '+ST.title(M,V.path)+' · '+ids.length+'곳 · 비공개 V로 계산한 순위와 점수'),
  V.prtNote?h('p',{class:'pending',role:'status'},V.prtNote):null,
  h('div',{class:'tbl-wrap'},h('table',{class:'tbl sc-tbl',dataset:{rankTable:'',prt:''}},h('caption',{class:'sr-only'},'비공개 기업 순위표'),
   h('thead',null,h('tr',null,h('th',{scope:'col'},rankHead),th('display_name','기업','sc-nm'),th('total','종합'),th('q','Q','ax-q'),th('g','G','ax-g'),th('v','V','ax-v'),h('th',{scope:'col'},'즐겨찾기'))),
   h('tbody',null,...shown.map(tr)))),
  h('nav',{class:'sc-pager',dataset:{pager:''},'aria-label':'순위표 쪽'},pg(page-1,'앞 쪽','ppage-prev'),h('span',{class:'sc-pgx'},page+' / '+pages),pg(page+1,'다음 쪽','ppage-next')),
  h('p',{class:'reason'},'조건 필터와 내 설정 열은 비공개 순위표에서 아직 쓰지 않습니다 · 공개 구역에서 쓸 수 있습니다'));
}
function techCard(r){
 const P=privSignedIn();if(!P)return null;
 if(PRICE_AT!==r.company_id){PRICE_AT=r.company_id;PRICE_VISIT++;}
 askPrices(P,r);
 const x=PRICES[r.company_id],m=techModel(x),pat=V.techSub==='pat';
 const why=x.state==='LOADING'?'가격을 읽는 중입니다':!priceHeld(x)?'가격을 읽지 못했습니다 · '+(privWhy(x.reason)||x.state):!m||!m.bars.length?'받은 일봉이 없습니다':null;
 const last=m&&m.bars.length?m.bars[m.bars.length-1]:null;
 const headline=why||('일봉 '+m.bars.length+'개 · '+m.bars[0].day+' ~ '+last.day+' · 마지막 종가 '+fx(last.c)+(m.currency?' '+m.currency:'')+' · 가격 기준 '+(m.basis==='SPLIT_ADJUSTED'?'분할 조정':'미조정')+(x.state==='STALE'?' · 갱신 지연':'')+baselineBeside());
 const title='기술적 분석 · '+r.display_name;
 return card('tech',{label:title},privHead(title,'KIS 일봉'),
  h('div',{class:'sc-tech-fixed',dataset:{techFixed:''}},
   h('canvas',{class:'sc-priv-chart sc-tech-chart',width:'720',height:'392',dataset:{techChart:''},role:'img','aria-label':'비공개 일봉 차트 · 값은 아래 문장과 줄에 있습니다'}),
   h('p',{class:'reason sc-tech-head'},ram(headline)),h('p',{class:'reason'},ram(why?'':techWindow(m))),
   seg('차트 기간','sc-tech-ranges',...TECH_RANGES.map(([k,,ko])=>segBtn('tech-range-'+k,ko,V.techRange===k,()=>{V.techRange=k;render();})))),
  h('div',{class:'sc-tech-tools'},
   seg('가격 표시',null,segBtn('tech-candle','일봉',!V.techClose,()=>{V.techClose=false;render();}),segBtn('tech-close','종가선',V.techClose,()=>{V.techClose=true;render();})),
   chip('tech-volume','거래량',V.techVolume,()=>{V.techVolume=!V.techVolume;render();}),
   seg('보기',null,segBtn('tech-ind','지표',!pat,()=>{V.techSub='ind';render();}),segBtn('tech-pat','차트 패턴',pat,()=>{V.techSub='pat';render();}))),
  h('p',{class:'reason'},pat?(sensKey()==='standard|standard|standard'?'공식 감지 기준(보통)':'내 설정 포함 · 공식 아님')+' · 연구 기본값 · 투자 유용성 미검증 · 스위치를 켜면 차트에 그려집니다 (회색 띠 구간 · 긴 점선 확인선 · 짧은 점선 무효선 · 동그라미 두 바닥/천장) · 민감도는 고점·저점으로 보는 앞뒤 봉 수(민감 2 · 보통 3 · 완만 5)':'평균선과 밴드를 눌러 표시·해제합니다. 점수와 순위에는 쓰지 않습니다.'),
  pat?h('div',{class:'sc-row',dataset:{techSwitch:'marks'}},...TECH_MARKS.map(([k,ko])=>chip('tech-mark-'+k,ko,V.techMarks.has(k),()=>{V.techMarks.has(k)?V.techMarks.delete(k):V.techMarks.add(k);render();})))
   :h('div',{class:'sc-row',dataset:{techSwitch:'lines'}},...TECH_LINES.map(([k,ko])=>chip('tech-line-'+k.toLowerCase().replace(/_/g,'-'),ko,V.techLines.has(k),()=>{V.techLines.has(k)?V.techLines.delete(k):V.techLines.add(k);render();}))),
  h('div',{class:'sc-tech-list',dataset:{techList:pat?'pat':'ind'}},
   ...(pat?TECH_PAT_ROWS:TECH_ROWS).map(([id,name,what])=>h('div',{class:'sc-tech-row',dataset:{techRow:id}},h('b',null,name),h('span',{class:'sc-tech-what'},what),
    h('p',{class:'sc-tech-val'},ram(why?'\u2014':pat?techPatText(m,id,why,x):techIndText(m,id,why))),
    pat?seg(name+' 민감도','sc-tech-sens',...TECH_SENS.map(([k,ko])=>segBtn('tech-sens-'+id+'-'+k,ko,V.techSens[id]===k,()=>{V.techSens={...V.techSens,[id]:k};render();}))):null)),
   pat?null:h('div',{class:'sc-tech-row',dataset:{techDaily:''}},h('b',null,'일일 지표 · 순위'),h('span',{class:'sc-tech-what'},'생산 쪽에서 운영 기업 전체를 같은 날 같은 기준으로 계산한 값'),h('p',{class:'sc-tech-val'},ram(techDailyText(P,r)))),// (its own section: shown whether or not the chart's prices arrived)
   h('p',{class:'sc-sub-title'},pat?'기준 대기 · 계산은 준비됐고 세부 기준 숫자를 정하는 중':'아래 지표는 생산 쪽 계산이 비공개 자료에 실리는 대로 위 「일일 지표」 줄에 값과 순위로 나옵니다'),
   h('div',{class:'sc-row',dataset:{techWait:pat?'pat':'ind'}},...(pat?TECH_PAT_WAIT:TECH_NEW).map(n=>h('span',{class:'chip sc-chip sc-tech-wait'},n))),
   h('p',{class:'reason'},pat?'인사이드 바 · NR7 · 그 밖의 15종은 「투자 유용성 미검증」 표시와 함께 붙습니다':'다이버전스 한도(두 점 사이 63거래일 · 확정 뒤 21거래일)는 「연구 기본값 · 검증 전」입니다')));
}
// The chart of the 기술적 분석 tab: candles, the lines switched on, and the marks of the pattern families switched on.
function drawTechChart(c){
 const g=c.getContext&&c.getContext('2d');if(!g)return;
 const Wd=c.width,Ht=c.height,id=V.path.company,x=id!==null?PRICES[id]:null,m=x?techModel(x):null,css=W.getComputedStyle(root),tok=(n,d)=>css.getPropertyValue(n).trim()||d;
 const ink=tok('--ink','#161616'),hair=tok('--hair','#D6D6D6'),dash=tok('--dash','#808080'),bg=tok('--bg','#ffffff'),soft=tok('--soft','#F4F4F4');
 g.clearRect(0,0,Wd,Ht);g.setLineDash([]);g.lineWidth=1;
 if(!m||m.bars.length<2){if(!c.classList.contains('sc-spark70'))canvasNote(g,Wd,Ht,'차트 없음 · 아래 문장 참고');return;}
 const span=techSpan(),from=span?Math.max(0,m.bars.length-span):0,view=m.bars.slice(from),n=view.length;
 // Only the candle needs the whole bar: the price range and the lines are made from whatever is there (closes, line values).
 const ok=view.filter(b=>[b.o,b.h,b.l,b.c].every(Number.isFinite));
 const series=(k)=>m.ind&&m.ind[k]?m.ind[k].values.slice(from):[];
 const lines=[];
 if(V.techSub!=='pat')for(const[k]of TECH_LINES)if(V.techLines.has(k)){
  if(k==='BOLL')lines.push([series('BOLL_UPPER_20_2'),[3,5],'band'],[series('BOLL_LOWER_20_2'),[3,5],'band']);
  else lines.push([series(k),k==='SMA_20'?[]:k==='SMA_60'?[12,5]:[2,4],k.slice(4)]);
 }
 let lo=Infinity,hi=-Infinity;
 if(!V.techClose)for(const b of ok){lo=Math.min(lo,b.l);hi=Math.max(hi,b.h);}
 for(const b of view)if(Number.isFinite(b.c)){lo=Math.min(lo,b.c);hi=Math.max(hi,b.c);}
 for(const[vals]of lines)for(const v of vals)if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v);}
 if(!Number.isFinite(lo)||!Number.isFinite(hi))return;
 const pad=(hi-lo)*.04||1;lo-=pad;hi+=pad;
 // Axes share the candle coordinates. Keep all prices and trading days in canvas pixels.
 const font=Math.min(32,Math.max(16,Math.ceil(12*Wd/(c.clientWidth||Wd))));
 const digits=Math.max(2,Math.min(8,Math.ceil(-Math.log10((hi-lo)/4))));
 const ticks=[hi,(hi+lo)/2,lo].map(v=>fx(v,digits));
 g.save();g.font=font+'px sans-serif';
 const measure=t=>g.measureText(t).width;
 const gutter=Math.min(Wd*.34,Math.ceil(Math.max(...ticks.map(measure),measure(m.currency||'')))+22);
 const vmax=V.techVolume?view.reduce((v,b)=>hasVolume(b)?Math.max(v,b.v):v,null):null;
 const base=Ht-font*1.7;
 const L=12,R=Wd-gutter,T=font*1.8,B=base-(vmax===null?0:76),step=(R-L)/n,X=i=>L+step*(i+.5),Y=v=>B-(B-T)*(v-lo)/(hi-lo),at=(day)=>{const i=view.findIndex(b=>b.day>=day);return i<0?null:i;};
 g.fillStyle=tok('--muted','#5C5C5C');g.textAlign='right';g.textBaseline='middle';
 if(m.currency)g.fillText(m.currency,Wd-10,font*.65,gutter-18);
 ticks.forEach((label,i)=>{
  const y=Math.round(T+(B-T)*i/2)+.5;
  g.strokeStyle=hair;g.beginPath();g.moveTo(L,y);g.lineTo(R,y);g.stroke();
  g.fillText(label,Wd-10,y,gutter-18);
 });
 // Use actual bar dates, never interpolated calendar dates across a market closure.
 const dayWidth=measure('0000-00-00'),count=Math.min(n,Math.max(2,Math.min(4,Math.floor((Wd-20)/(dayWidth+font)))));
 let end=0;
 for(let j=0;j<count;j++){
  const i=Math.round(j*(n-1)/(count-1)),day=view[i].day;
  const x=Math.min(Wd-10-dayWidth,Math.max(10,X(i)-dayWidth/2));
  if(x<end)continue;
  g.textAlign='left';g.fillText(day,x,Ht-font*.72);end=x+dayWidth+8;
 }
 g.restore();
 // marks under the candles: zones as bands, a box as its two edges, a double as its two points and the middle line
 if(V.techSub==='pat'){
  if(V.techMarks.has('zone'))for(const{f}of techObjects(m,'zone',techSource(x,m,'zone').src)){const y1=Y(f.detail.high),y2=Y(f.detail.low);if(y2<T||y1>B)continue;g.fillStyle=soft;g.fillRect(L,Math.max(T,y1),R-L,Math.max(2,Math.min(B,y2)-Math.max(T,y1)));g.strokeStyle=dash;g.setLineDash([4,3]);g.strokeRect(L+.5,Math.round(Math.max(T,y1))+.5,R-L-1,Math.max(2,Math.round(Math.min(B,y2)-Math.max(T,y1))));g.setLineDash([]);}
  const level=(v,d)=>{if(!Number.isFinite(v)||v<lo||v>hi)return;g.strokeStyle=ink;g.setLineDash(d);g.beginPath();g.moveTo(L,Math.round(Y(v))+.5);g.lineTo(R,Math.round(Y(v))+.5);g.stroke();g.setLineDash([]);};
  if(V.techMarks.has('box'))for(const{f}of techObjects(m,'box',techSource(x,m,'box').src)){level(f.detail.confirm_level,[8,4]);level(f.detail.invalidation_level,[2,4]);}
  if(V.techMarks.has('dbl'))for(const{f}of techObjects(m,'dbl',techSource(x,m,'dbl').src)){level(f.detail.confirm_level,[8,4]);level(f.detail.invalidation_level,[2,4]);
   for(const[d,v]of[[f.detail.p1_at,f.detail.p1],[f.detail.p2_at,f.detail.p2]]){const i=d?at(d):null;if(i===null||!Number.isFinite(v)||view[i].day!==d)continue;g.strokeStyle=ink;g.lineWidth=2;g.beginPath();g.arc(X(i),Y(v),6,0,Math.PI*2);g.stroke();g.lineWidth=1;}}
 }
 // Volume is scaled against the largest reported volume in this window, on the same trading-day axis.
 if(vmax!==null){
  g.fillStyle=tok('--tech-volume','#4476b7');
  const width=Math.min(14,Math.max(1,step*.74));
  view.forEach((b,i)=>{
   if(!hasVolume(b))return;
   const h=vmax?60*b.v/vmax:0;
   if(h>0)g.fillRect(X(i)-width/2,base-h,width,h);
   else g.fillRect(X(i)-width/2,base,width,1);
  });
  g.strokeStyle=hair;g.beginPath();g.moveTo(L,B+8);g.lineTo(R,B+8);g.stroke();
 }
 function plot(vals,d,color,width){
  g.strokeStyle=color;g.lineWidth=width;g.setLineDash(d);g.beginPath();let pen=false;
  vals.forEach((v,i)=>{if(!Number.isFinite(v)){pen=false;return;}pen?g.lineTo(X(i),Y(v)):g.moveTo(X(i),Y(v));pen=true;});
  g.stroke();g.setLineDash([]);g.lineWidth=1;
 }
 if(V.techClose)plot(view.map(b=>b.c),[],tok('--tech-price',ink),1.7);
 else{
 // candles: a rising day is hollow, a falling day is filled (one ink, no colour needed to read them)
 const w=Math.max(1,Math.min(9,Math.floor(step*.7)));
 view.forEach((b,i)=>{if(![b.o,b.h,b.l,b.c].every(Number.isFinite))return;const cx=Math.round(X(i))+.5,up=b.c>=b.o,y1=Y(Math.max(b.o,b.c)),y2=Y(Math.min(b.o,b.c)),hh=Math.max(1,y2-y1);
  g.strokeStyle=ink;g.beginPath();g.moveTo(cx,Y(b.h));g.lineTo(cx,Y(b.l));g.stroke();
  if(w>=3){g.fillStyle=up?bg:ink;g.fillRect(cx-w/2,y1,w,hh);g.strokeRect(cx-w/2,y1,w,hh);}});
 }
 for(const[vals,d,key]of lines)plot(vals,d,tok('--tech-'+key,ink),key==='band'?1.5:2.5);
}
// A chart with nothing to draw says so in its own pixels (fixed words; the reason is the sentence under it), not a blank box.
function canvasNote(g,Wd,Ht,text){
 const css=W.getComputedStyle(root),muted=css.getPropertyValue('--muted').trim()||'#5C5C5C';
 g.save();g.fillStyle=muted;g.font='600 '+Math.round(Ht/9)+'px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,Wd/2,Ht/2);g.restore();
}
// The current tab stays inside the tab row (시안: the chosen tab is brought into view): the row is new on every render and starts
// at its left end, so a tab past the right edge (뉴스 · 포트폴리오 · 프롬프트 on a phone) is scrolled into the middle.
function keepTabInView(){
 const row=root.querySelector('.sc-tabs-row'),on=row&&row.querySelector('.sc-tab-on');if(!row||!on)return;
 const a=row.getBoundingClientRect(),b=on.getBoundingClientRect();
 if(b.left<a.left||b.right>a.right)row.scrollLeft+=b.left-a.left-(a.width-b.width)/2;
}
// Draws every private chart on the page from RAM (after each render; a canvas holds pixels, not document text or attributes).
W.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(root.querySelector('.sc-wave70,.sc-rev70,.sc-ring70,.sc-obs70'))render();else if(privSignedIn())drawPrivateCharts();});
function drawPrivateCharts(){
 for(const c of root.querySelectorAll('canvas[data-tech-chart]'))drawTechChart(c);
 for(const c of root.querySelectorAll('canvas[data-radar-chart]'))drawRadar(c);
 for(const c of root.querySelectorAll('canvas.sc-track70'))drawGroupRatio70(c);
 for(const c of root.querySelectorAll('canvas.sc-changes70'))drawChanges70(c);
 for(const c of root.querySelectorAll('canvas[data-gidx-chart],canvas.sc-spark70'))drawGroupIndex(c);
 for(const c of root.querySelectorAll('canvas[data-priv-chart]')){
  const g=c.getContext&&c.getContext('2d');if(!g)continue;
  const Wd=c.width,Ht=c.height,id=V.path.company,x=id!==null?PRICES[id]:null,css=W.getComputedStyle(root),ink=css.getPropertyValue('--ink').trim()||'#161616',hair=css.getPropertyValue('--hair').trim()||'#D6D6D6',dash=css.getPropertyValue('--dash').trim()||'#808080';
  g.clearRect(0,0,Wd,Ht);g.lineWidth=1;g.strokeStyle=hair;g.beginPath();g.moveTo(12,Ht-14.5);g.lineTo(Wd-12,Ht-14.5);g.stroke();
  const bars=x&&(x.state==='AVAILABLE'||x.state==='STALE')&&x.value&&Array.isArray(x.value.bars)?x.value.bars:[];
  const pts=bars.map((b,i)=>({i,day:b.day,v:b&&b.close!==null?Number(b.close):NaN})).filter(p=>Number.isFinite(p.v));
  if(pts.length<2){if(!c.classList.contains('sc-spark70'))canvasNote(g,Wd,Ht,'차트 없음 · 아래 문장 참고');continue;}
  const lo=Math.min(...pts.map(p=>p.v)),hi=Math.max(...pts.map(p=>p.v)),n=bars.length-1,X=i=>12+(Wd-24)*(n?i/n:0),Y=v=>Ht-20-(Ht-36)*(hi===lo?.5:(v-lo)/(hi-lo));
  // Filing days of the event list (public), each at the first bar on or after it.
  if(OP.state==='ready'&&id!==null){
   let ev=null;try{ev=OP.api.companyEvents(OP.data,id,true);}catch(_){ev=null;}
   const days=ev?[...new Set(ev.events.flatMap(e=>e.filings.map(f=>f.filing_date)))]:[];
   g.strokeStyle=dash;g.setLineDash([4,3]);
   for(const d of days){const at=bars.findIndex(b=>b.day>=d);if(at<0||d<bars[0].day)continue;g.beginPath();g.moveTo(Math.round(X(at))+.5,10);g.lineTo(Math.round(X(at))+.5,Ht-15);g.stroke();}
   g.setLineDash([]);
  }
  g.strokeStyle=css.getPropertyValue('--tech-price').trim()||ink;g.lineWidth=1.6;g.lineJoin='round';g.beginPath();pts.forEach((p,k)=>k?g.lineTo(X(p.i),Y(p.v)):g.moveTo(X(p.i),Y(p.v)));g.stroke();
 }
}
/* 뉴스·공시 tab: the operating filing list of the scope on the screen — every operating company's SEC filings of the last 90
   days (metadata only), 30 at a time. The whole market and one company come from the part's select(); a sector or industry
   is the same rows narrowed to its companies' issuers. A count is shown only where the part says it is complete. */
function operatingCard(){
 const title='공시 목록 · 운영 기업 전체 · '+ST.title(M,V.path),box=(...kids)=>card('filings',{label:'공시 목록'},head(title),...kids);
 if(OP.state==='idle'||OP.state==='loading')return box(h('p',{class:'pending',role:'status',dataset:{opLoading:''}},'공시 목록을 읽는 중입니다'));
 if(OP.state==='failed')return box(h('p',{class:'pending',dataset:{opFailed:OP.reason}},'공시 목록을 읽지 못했습니다 · 아직 게시 전이거나 파일을 받아들일 수 없습니다 ('+OP.reason+')'),
  btn('op-retry','다시 읽기',()=>{OP={state:'idle',reason:null,data:null,api:null};render();}));
 const data=OP.data,api=OP.api,company=V.path.company!==null?M.byId.get(V.path.company):null,whole=!company&&V.path.sector===null&&!V.path.other;
 const cikOf=(id)=>{const x=data.securities.get(id);return x?x.issuer_cik:null;},byCik=new Map();
 for(const r of M.rows){const c=cikOf(r.company_id);if(c&&!byCik.has(c))byCik.set(c,r);}
 let res,events,note=null;
 if(company||whole){res=api.select(data,company?company.company_id:null,V.opMore);events=res.events;}
 else{
  const mine=rowsOf(scope()),ciks=new Set(mine.map(r=>cikOf(r.company_id)).filter(Boolean)),all=api.select(data,null,3000);
  const rows=all.events.filter(e=>ciks.has(e.issuer_cik)),states=[...ciks].map(c=>data.issuers.get(c)).filter(Boolean);
  const unlinked=mine.filter(r=>!cikOf(r.company_id)).length,waiting=states.filter(x=>x.state==='NOT_COLLECTED'||x.state==='SOURCE_FAILED').length,incomplete=unlinked>0||waiting>0;
  res={state:incomplete?'PARTIAL':states.some(x=>x.state==='STALE')?'STALE':'LIVE',reason:null,count:incomplete?null:states.reduce((n,x)=>n+x.eligible_count,0),omitted:incomplete?null:states.reduce((n,x)=>n+x.omitted_count,0)};
  events=rows.slice(0,V.opMore);res.shownOf=rows.length;
  note=[unlinked?'발행사 연결 전 '+unlinked+'곳':null,waiting?'수령 전·실패 '+waiting+'곳':null].filter(Boolean).join(' · ')||null;
 }
 const basis=h('p',{class:'reason',dataset:{opBasis:res.state}},'목록 기준 '+utc(data.asOf)+' · 최근 90일 · 본문·가격 없음, 서식과 날짜와 SEC 링크만 · 점수에 반영하지 않음');
 if(company&&(res.state==='OUT_OF_SCOPE'||res.state==='UNAVAILABLE'||(res.state==='NOT_COLLECTED'&&!events.length)))
  return box(basis,h('p',{class:'pending',dataset:{opUnknown:res.state}},OP_STATE[res.state]+(res.reason&&res.reason!==res.state?' ('+res.reason+')':'')+' · 공시가 없다는 뜻이 아닙니다'));
 const count=res.count!==null?'접수된 공시 '+res.count+'건'+(res.omitted?' · 그중 게시 한도로 생략 '+res.omitted+'건':''):'전체 건수는 확인 불가'+(OP_STATE[res.state]?' · '+OP_STATE[res.state]:'');
 const stateLine=h('p',{class:'sc-counts',dataset:{opCount:res.count===null?'':String(res.count)}},count,note?' · '+note:null,
  res.state==='STALE'?h('span',{class:'sc-badge sc-badge-late'},'수령 지연 기업 있음'):null,company&&res.acquiredAt?' · 마지막 수령 '+utc(res.acquiredAt):null);
 const row=(f)=>{
  const c=company&&cikOf(company.company_id)===f.issuer_cik?company:byCik.get(f.issuer_cik);
  return h('li',{class:'sc-news-row',dataset:{filing:f.eventId}},
   h('p',{class:'sc-news-meta'},h('span',{class:'sc-badge sc-badge-d'},'공시·확정'),' ',f.amended?h('span',{class:'sc-badge sc-badge-late'},'정정'):null,' ',h('time',null,utc(f.accepted_at))),
   h('p',{class:'sc-news-title'},c?btn('op-co-'+c.company_id,c.display_name,()=>openCompany(c.company_id),{class:'sc-news-co'}):h('span',{class:'sc-news-co-out'},'발행사 '+f.issuer_cik),' · ',f.form,' · ',opClass(f)),
   h('p',{class:'sc-news-sub'},outLink(f.filing_url,'SEC 원문 목록','op-filing'),f.event_date?' · 사건일 '+opDay(f.event_date):null));
 };
 const more=company||whole?(events.length>=V.opMore&&(res.count===null||res.count-(res.omitted||0)>events.length)):res.shownOf>events.length;
 return box(basis,stateLine,
  events.length?h('ol',{class:'sc-news-list',dataset:{opList:String(events.length)}},...events.map(row)):h('p',{class:'pending',dataset:{opEmpty:res.count===0?'known':'unknown'}},res.count===0?'이 기간에 접수된 공시가 없습니다':'보여 줄 공시가 없습니다 · 수령 전인 기업이 있어 없다고 단정하지 않습니다'),
  more?btn('op-more','더 보기 (30건씩)',()=>{V.opMore+=30;render();}):null);
}
function askNews(){
 if(NEWS.state!=='idle')return;
 NEWS={state:'loading',reason:null,sec:null,news:null};
 const done=(r)=>{NEWS=r&&r.ok?{state:'ready',reason:null,sec:r.sec,news:r.news}:{state:'failed',reason:r&&r.reason?r.reason:'NEWS_UNAVAILABLE',sec:null,news:null};if(V.tab==='news'||(V.tab==='leaderboard'&&V.path.company!==null))render();};
 S.live.loadNews({SecDisclosures:W.SecDisclosures,NewsSignals:W.NewsSignals,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
const outLink=(url,text,k)=>typeof url==='string'&&/^https?:\/\/[^\s<>"']+$/.test(url)?h('a',{class:'sc-news-link',href:url,target:'_blank',rel:'noopener noreferrer',dataset:{newsLink:k}},text,' ↗'):h('span',null,text);
function newsRow(row,byKey){
 const D=W.SecDisclosures,N=W.NewsSignals,c=byKey.get(row.company_id);
 const who=c?btn('news-co-'+row.company_id,c.display_name,()=>openCompany(c.company_id),{class:'sc-news-co'}):h('span',{class:'sc-news-co-out'},String(row.company_id).toUpperCase());
 if(row.channel==='DISCLOSURE'&&row.source==='SEC'){
  const e=row.event,x=e.exhibit_99_1;
  return h('li',{class:'sc-news-row',dataset:{news:'disclosure'}},
   h('p',{class:'sc-news-meta'},h('span',{class:'sc-badge sc-badge-d'},'공시·확정'),' ',h('span',{class:'sc-badge'},e.occurrence==='NEW'?'새 공시':'정정·반복'),' ',h('time',null,utc(row.time))),
   h('p',{class:'sc-news-title'},who,' · ',e.form,' · ',D.classLabel(e.classification,false,e.items)),
   x&&x.state==='AVAILABLE'?h('p',{class:'sc-news-sub'},outLink(x.url,x.title,'exhibit'),' · 첨부 보도자료'):null,
   h('p',{class:'sc-news-sub'},outLink(e.link,'SEC 원문 목록','filing'),row.related&&row.related.length?' · 같은 내용의 회사 보도자료 '+row.related.length+'건':null));
 }
 if(row.channel==='NEWS'&&row.item){
  const i=row.item,cls=N.CLASSES&&N.CLASSES[i.classification]?N.CLASSES[i.classification][0]:'기타';
  return h('li',{class:'sc-news-row',dataset:{news:'news'}},
   h('p',{class:'sc-news-meta'},h('span',{class:'sc-badge sc-badge-n'},'뉴스·신호'),' ',h('span',{class:'sc-badge'},cls),' ',h('time',null,utc(row.time))),
   h('p',{class:'sc-news-title'},who,' · ',outLink(i.link,i.title,'article')),
   h('p',{class:'sc-news-sub'},i.source==='IR'?'회사 IR':'GDELT',row.repeats&&row.repeats.length?' · 같은 소식 '+row.repeats.length+'건 더':null));
 }
 return null;
}
// The compact header uses the same readers and dates as the macro tab.
function newsEconomy70(){
 const rows=EC.state==='ready'?EC.doc.months:[],last=rows.at(-1),pick=Math.max(0,rows.length-1-V.ec.back);
 let lights='';
 if(MW.state==='ready'){
  const d=MW.doc,i=d.months.length-1;
  const phases=d.indicators.filter(x=>x.importance!=='background').map(x=>x.history[i]?.phase).filter(p=>MW_PHASE[p]);
  const count=p=>phases.filter(x=>x===p).length;
  lights=d.months[i]+' · '+(phases.length?'경고 '+count('WARNING')+' · 주의 '+count('CAUTION')+' / 판정 '+phases.length:'판정 없음');
 }else if(LIGHTS.state==='ready')lights=macroBrief().split(' (')[0];
 const summary='미국 경기'+(last?' · '+last.month+' '+(last.confirmed||'판정 없음'):'')+(lights?' · '+lights:'');
 const fold=h('details',{class:'sc-more-item',open:!!V.newsEconomyOpen,
  ontoggle:e=>{if(e.currentTarget.isConnected)V.newsEconomyOpen=e.currentTarget.open;}},
  h('summary',null,summary),
  macroMode70(),
  V.ec.view==='direction'?macroWave70(rows,rows.length?pick:-1):[
   last?ecChart(rows,pick):reason(EC.state==='loading'?'경기 이력을 읽고 있습니다.':'경기 월별 국면 자료 미연결'),
   privSignedIn()?opIndexBlock({kind:'market'}):null],
  btn('go-macro-70','매크로 상세 보기',()=>tab('macro')));
 return fold;
}
function newsCard(){
 const title='뉴스·공시 · '+ST.title(M,V.path),box=(...kids)=>card('news',{label:'뉴스·공시'},head(title),newsEconomy70(),...kids);
 if(NEWS.state==='idle'||NEWS.state==='loading')return box(h('p',{class:'pending',role:'status',dataset:{newsLoading:''}},'공시와 뉴스를 읽는 중입니다'));
 if(NEWS.state==='failed')return box(h('p',{class:'pending',dataset:{newsFailed:NEWS.reason}},'공시와 뉴스를 읽지 못했습니다 ('+NEWS.reason+')'),
  btn('news-retry','다시 읽기',()=>{NEWS={state:'idle',reason:null,sec:null,news:null};render();}));
 const D=W.SecDisclosures,N=W.NewsSignals,sec=NEWS.sec,news=NEWS.news;
 // Row -> reader key by the readers' own issuer list (never by guessing from the ticker when the issuer is listed).
 const byCik=new Map(Object.entries(D&&D.CIKS?D.CIKS:{}).map(([id,cik])=>[cik,id])),ciks=M.data.ciks||{};
 const keyOf=(r)=>S.live.newsKey(r.company_id,ciks[r.company_id]||null,byCik),byKey=new Map(M.rows.map(r=>[keyOf(r),r]));
 const secIds=sec?new Set(Object.keys(sec.companies)):null,newsIds=news?new Set([...Object.keys(news.sources.GDELT||{}),...Object.keys(news.sources.IR||{})]):null;
 const covered=new Set([...(secIds||[]),...(newsIds||[])]);
 const company=V.path.company!==null?M.byId.get(V.path.company):null,key=company?keyOf(company):null;
 const ids=company?[key]:V.path.sector===null&&!V.path.other?null:rowsOf(scope()).map(keyOf);
 const cover=h('p',{class:'reason',dataset:{newsCover:String(covered.size)}},'수집 범위: 기업 '+covered.size+'개'+(sec?' · 공시 최근 '+sec.window_days+'일':' · 공시 읽지 못함')+(news?' · 뉴스 최근 '+news.window_days+'일':' · 뉴스 읽지 못함')+' · 운영 기업 전체는 수집 확대 뒤 · 점수에 반영하지 않음');
 /* What is known per kind (#676 review): a count only when its file was read and, for one company, that company was
    collected. 'unread' (file not read), 'pending' (listed, not collected yet) and 'outside' (file read, company not listed)
    are never shown as 0. */
 const got=(src,id)=>!!src&&!!src[id]&&src[id].acquired_at!==null&&src[id].acquired_at!==undefined;
 // In a scope (no company): known only when at least one company in view was collected; a file of uncollected companies
 // has not established an empty period (#676 review 2).
 const inView=(set)=>ids?ids.filter(id=>set.has(id)):[...set];
 const anyD=sec?inView(secIds).some(id=>got(sec.companies,id)):false,anyN=news?inView(newsIds).some(id=>got(news.sources.GDELT,id)||got(news.sources.IR,id)):false;
 const stateD=!sec?'unread':!company?(anyD?'known':'pending'):!secIds.has(key)?'outside':got(sec.companies,key)?'known':'pending';
 const stateN=!news?'unread':!company?(anyN?'known':'pending'):!newsIds.has(key)?'outside':got(news.sources.GDELT,key)||got(news.sources.IR,key)?'known':'pending';
 const WHY={unread:'파일을 읽지 못함',pending:company?'이 기업은 수집 전':'수집된 기업 없음',outside:'이 기업은 수집 범위 밖'};
 if(company&&stateD==='outside'&&stateN==='outside')return box(cover,h('p',{class:'pending',dataset:{newsOutside:''}},opLive()?'이 기업은 아직 뉴스 수집 범위 밖입니다 · 소식이 없다는 뜻이 아닙니다 · 공시는 아래 「공시 목록」에서 봅니다':'이 기업은 아직 수집 범위 밖입니다 · 소식이 없다는 뜻이 아닙니다'));
 const all=N.timeline({sec,news},{companyIds:ids}).filter(r=>r.channel==='NEWS'||r.source==='SEC');
 const nD=all.filter(r=>r.channel==='DISCLOSURE').length,nN=all.length-nD;
 const rows=all.filter(r=>V.newsKind==='all'||(V.newsKind==='disclosure')===(r.channel==='DISCLOSURE'));
 const word=(st,n)=>st==='known'?String(n):st==='outside'?'범위 밖':'확인 불가';
 const kind=(k,label,st)=>chip('news-'+k,label,V.newsKind===k,()=>{V.newsKind=V.newsKind===k?'all':k;V.newsMore=NEWS_PAGE;render();},{'data-news-state':st});
 const partial=[stateD!=='known'?'공시 '+word(stateD)+' ('+WHY[stateD]+')':null,stateN!=='known'?'뉴스 '+word(stateN)+' ('+WHY[stateN]+')':null].filter(Boolean);
 // Refresh failures (#676 review): a fresh file can carry old items; the readers' own per-source results say so.
 const now=Date.now(),late=(p)=>!!p&&now-Date.parse(p.as_of)>p.stale_after_seconds*1000;
 const failed=news&&typeof N.refreshStatus==='function'&&typeof N.refreshText==='function'?N.refreshStatus(news,{companyIds:ids}).filter(st=>st.kind==='RECORDED'&&st.failed>0):[];
 const secView=sec?(ids?ids.filter(id=>secIds.has(id)):[...secIds]).map(id=>sec.companies[id]):[];
 const secStale=secView.filter(c=>c.state==='STALE').length,secPending=company?0:secView.filter(c=>c.acquired_at===null).length;
 const warn=[late(sec)||late(news)?'갱신 지연 · '+[late(sec)?'공시':null,late(news)?'뉴스':null].filter(Boolean).join('·')+' 파일이 오래됐습니다':null,
  secStale?'공시 갱신 지연 기업 '+secStale+'개':null,secPending?'공시 수집 전 기업 '+secPending+'개 (건수에 없음)':null,...failed.map(st=>N.refreshText(st))].filter(Boolean);
 const shown=rows.slice(0,V.newsMore).map(r=>newsRow(r,byKey)).filter(Boolean);
 const st=V.newsKind==='disclosure'?stateD:V.newsKind==='news'?stateN:stateD==='known'&&stateN==='known'?'known':'partial';
 const empty=st==='known'?h('p',{class:'pending',dataset:{newsEmpty:''}},'이 기간에 수집된 소식이 없습니다')
  :h('p',{class:'pending',dataset:{newsUnknown:st}},st==='partial'?'확인된 소식이 없습니다 · '+partial.join(' · '):(V.newsKind==='disclosure'?'공시':'뉴스')+' 건수를 확인할 수 없습니다 · '+WHY[st]);
 return box(cover,
  warn.length?h('ul',{class:'sc-news-warn',dataset:{newsWarn:String(warn.length)}},...warn.map(x=>h('li',null,x))):null,
  h('div',{class:'sc-row',role:'group','aria-label':'종류'},kind('all','전체 '+all.length+(partial.length?' · 일부 확인 불가':''),partial.length?'partial':'known'),kind('disclosure','공시 '+word(stateD,nD),stateD),kind('news','뉴스 '+word(stateN,nN),stateN)),
  partial.length&&shown.length?h('p',{class:'reason',dataset:{newsPartial:''}},partial.join(' · ')):null,
  shown.length?h('ol',{class:'sc-news-list',dataset:{newsList:String(rows.length)}},...shown):empty,
  rows.length>V.newsMore?btn('news-more','더 보기 ('+(rows.length-V.newsMore)+'건 남음)',()=>{V.newsMore+=NEWS_PAGE;render();}):null,
  news&&N.ATTRIBUTION&&N.ATTRIBUTION.GDELT?h('p',{class:'reason sc-news-attr',dataset:{newsAttr:''}},'뉴스 출처: ',outLink(N.ATTRIBUTION.GDELT.url,N.ATTRIBUTION.GDELT.name,'gdelt'),' · 회사 IR · 제목과 링크만 표시하며 기사는 각 언론사의 것입니다'):null);
}
/* ---------- 매크로 경고등 (spec v7 §5, owner 12/5; public zone, real data): the three public lights (고용, 물가, 금리 곡선)
   as the site's own reader gives them (IS2Scope.live.loadLights -> MacroLights.load). The two price-based lights (시장, 신용)
   are not loaded here and are said to belong to the private zone; the state is the reader's own value for the lights it has,
   shown with how many lights it rests on. v1 · UNCALIBRATED; it paces buying only and is never a sell signal. Nothing is
   recomputed here. */
const LIGHT_KO={employment:'고용 악화',inflation:'물가 과열',curve:'금리 곡선 역전',market:'시장 스트레스',credit:'신용 스트레스'};
const LIGHT_STATE={NORMAL:'정상',WARNING:'경고',CRISIS:'위기'};
function askLights(){
 if(LIGHTS.state!=='idle')return;
 LIGHTS={state:'loading',reason:null,value:null};
 const done=(r)=>{LIGHTS=r&&r.ok?{state:'ready',reason:null,value:r.value}:{state:'failed',reason:r&&r.reason?r.reason:'LIGHTS_UNAVAILABLE',value:null};if(V.tab==='macro'||V.tab==='news'||(V.tab==='leaderboard'&&V.path.company!==null))render();};
 S.live.loadLights({MacroLights:W.MacroLights,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
/* ---------- 경고등 · 월별 (시안 v47 경고등; Codex contract #780 monthly-warning-card/1) ----------
   Public macro states only (no device market/credit values, no price, no holdings). Read once per visit through Main's read path
   IS2Scope.live.loadMonthlyWarnings and Codex's part monthlyWarningCard (which validates the file; this bundle names none). While it
   is missing, unread or refused, the current three-light card stays; the two are never shown together, and no current snapshot is
   copied into past months. GOOD and NORMAL share the 정상 look and keep their own word (양호 · 정상); every state is also a glyph
   and a word, never colour alone. Importance is a display grouping only (not a weight). */
let MW={state:'idle',reason:null,doc:null};
V.mw={month:null,ind:null};
const mwLive=()=>!!(M&&M.live&&S.live&&typeof S.live.loadMonthlyWarnings==='function'&&W.IS2ScopeParts&&W.IS2ScopeParts.monthlyWarningCard);
function askMonthly(){
 if(MW.state!=='idle'||!mwLive())return;
 MW={state:'loading',reason:null,doc:null};
 const done=(r)=>{MW=r&&r.ok&&r.doc?{state:'ready',reason:null,doc:r.doc}:{state:'failed',reason:r&&r.reason?r.reason:'MONTHLY_UNAVAILABLE',doc:null};if(V.tab==='macro'||V.tab==='news')render();};
 S.live.loadMonthlyWarnings({Part:W.IS2ScopeParts.monthlyWarningCard,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
const MW_PHASE={WARNING:['경고','●','warn'],CAUTION:['주의','◐','caution'],NORMAL:['정상','○','ok'],GOOD:['양호','○','ok']};
const MW_NONE=['판정 없음','–','none'];
// Reasons of #703 · #715 and evidence_sources (contract #780), in plain words; a new code is kept and shown as it is.
const MW_WHY={NO_PUBLIC_VINTAGE:'그 달 공개판 없음',CONFLICTING_VINTAGES:'공개판끼리 다름',DIGEST_MISMATCH:'원문 확인값 불일치',PUBLICATION_TIME_INVALID:'공개 시각 오류',
 STALE_SNAPSHOT:'보관판이 오래됨',INVALID_SNAPSHOT:'보관판 형식 오류',RIGHTS_UNVERIFIED:'이용 권리 확인 전',CONTEXT_ONLY:'참고용 지표',NO_OBSERVATIONS:'관측치 없음',
 ACQUISITION_TIME_INVALID:'받은 시각 오류',STALE:'자료가 오래됨',INSUFFICIENT_HISTORY:'과거 자료 부족',SOURCE_NOT_COLLECTED:'아직 모으지 않음',
 SOURCE_NOT_AVAILABLE:'원천에서 받을 수 없음',SOURCE_TEMPORARILY_UNAVAILABLE:'원천 일시 장애',SOURCE_KEY_NOT_CONFIGURED:'수집 설정 전',SCHEMA_MISMATCH:'형식 불일치',
 SERIES_NOT_FOUND:'계열 없음',MISSING_SOURCE:'원천 없음',CONFLICTING_DUPLICATE:'같은 달 값이 서로 다름',PROVIDER_ERROR:'제공처 오류',UNSAFE_XML:'안전하지 않은 형식이라 거절',TERMS_UNVERIFIED:'이용 조건 확인 전'};
const mwWhy=(c)=>c&&c.reason?(Object.hasOwn(MW_WHY,c.reason)?MW_WHY[c.reason]:c.reason):'사유 없음';
const mwPh=(c)=>c&&MW_PHASE[c.phase]||MW_NONE;
const MW_IMP=[['high','중요도 높음'],['normal','중요도 보통'],['low','중요도 낮음'],['background','배경 · 계산 제외']];
const mwMonth=(ym)=>String(Number(String(ym).slice(5,7)))+'월';
function mwRun(ind,last){
 const c=ind.history[ind.history.length-1];
 if(!last||!c||!MW_PHASE[c.phase]||ind.current_run_months===null||ind.current_run_months===undefined)return'';
 return ' '+(ind.run_is_lower_bound?'최소 '+ind.current_run_months+'개월':ind.current_run_months+'개월째');
}
function monthlyCard(){
 const d=MW.doc,months=d.months,last=months.length-1,mi=V.mw.month!==null&&V.mw.month>=0&&V.mw.month<=last?V.mw.month:last,isLast=mi===last;
 const judged=d.indicators.filter(x=>x.importance!=='background');
 const at=(ind)=>ind.history[mi];
 const count=(k)=>judged.filter(x=>{const c=at(x);return k==='ok'?c&&(c.phase==='NORMAL'||c.phase==='GOOD'):k==='none'?!c||!MW_PHASE[c.phase]:c&&c.phase===k;}).length;
 const bg=d.indicators.length-judged.length;
 const sum=h('p',{class:'sc-mw-sum',dataset:{mwSum:''}},'판정하는 지표 '+judged.length+'개 · ',h('b',null,'● 경고 '+count('WARNING')),' · ',h('b',null,'◐ 주의 '+count('CAUTION')),' · ○ 정상 '+count('ok'),
  count('none')?' · – 판정 없음 '+count('none'):'',bg?h('span',{class:'sub'},' · 배경 '+bg+'개는 판정 없음'):null);
 const high=judged.filter(x=>x.importance==='high'),lit=high.filter(x=>{const c=at(x);return c&&(c.phase==='WARNING'||c.phase==='CAUTION');});
 const hi=high.length?h('p',{class:'sc-mw-high',dataset:{mwHigh:''}},'중요도 높은 지표 '+high.length+'개 · 켜진 것 '+lit.length+': ',
  high.map((x,i)=>[i?' · ':'',x.name+' '+mwPh(at(x))[1]+' '+mwPh(at(x))[0]])):null;
 // One column per month: dark units for 경고, light units for 주의; the picked month is outlined.
 // The last 12 months as bars (시안); a tile's own flow shows every month of the file.
 const first=Math.max(0,months.length-12);
 const bars=h('div',{class:'sc-mw-bars',role:'group','aria-label':'달별 켜진 지표 수'},months.map((ym,i)=>{if(i<first)return null;
  const w=judged.filter(x=>x.history[i]&&x.history[i].phase==='WARNING').length,c=judged.filter(x=>x.history[i]&&x.history[i].phase==='CAUTION').length;
  return h('button',{type:'button',class:'sc-mw-col'+(i===mi?' on':''),dataset:{k:'mw-month-'+i,mwMonth:ym},'aria-pressed':String(i===mi),'aria-label':ym+' · 경고 '+w+' · 주의 '+c,
   onclick:()=>{V.mw.month=i===last?null:i;V.mw.ind=null;
    if(EC.state==='ready'){
     const rows=EC.doc.months,j=rows.findIndex(r=>r.month===ym);
     if(j>=0&&rows.length-j<=120){V.ec.back=rows.length-1-j;V.ec.phase=null;}
    }
    render();}},
   h('span',{class:'sc-mw-stack','aria-hidden':'true'},...Array.from({length:c},()=>h('i',{class:'c'})),...Array.from({length:w},()=>h('i',{class:'w'}))),
   h('span',{class:'sc-mw-m'},mwMonth(ym)));}));
 const tile=(ind)=>{const c=at(ind),p=mwPh(c),open=V.mw.ind===ind.id;
  return h('li',null,h('button',{type:'button',class:'sc-mw-ind sc-mw-'+p[2],dataset:{k:'mw-ind-'+ind.id,mwInd:ind.id,mwPhase:c&&c.phase?c.phase:'NONE'},'aria-expanded':String(open),
   onclick:()=>{V.mw.ind=open?null:ind.id;render();}},h('span',{class:'sc-mw-g','aria-hidden':'true'},p[1]),
   h('span',null,h('b',null,ind.name+(ind.importance==='background'?' · 배경':'')),h('span',{class:'sub'},p[0]+(MW_PHASE[c&&c.phase]?mwRun(ind,isLast):' · '+mwWhy(c))))),
   open?mwFlow(ind,months):null);};
 const groups=MW_IMP.map(([k,label])=>{const list=d.indicators.filter(x=>x.importance===k);return list.length?h('div',{dataset:{mwGroup:k}},h('h3',{class:'sc-rel-sec'},label+' '+list.length+'개'),h('ul',{class:'sc-mw-grid'},list.map(tile))):null;});
 const other=d.indicators.filter(x=>!MW_IMP.some(([k])=>k===x.importance));
 return card('lights',{label:'매크로 경고등'},h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},'경고등'),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',mwChip:d.as_of_month}},d.as_of_month+' 월말 기준')),
  sum,hi,bars,
  h('p',{class:'sub','aria-live':'polite'},'선택한 경고등 기준월 · '+months[mi]),
  reason('막대는 그 달에 켜진 지표 수입니다(진한 칸 경고, 연한 칸 주의). 달을 누르면 아래가 그 달의 상태로 바뀝니다.'+(isLast?'':' · 지금 '+months[mi]+' 월말을 보고 있습니다')),
  ...groups,other.length?h('div',{dataset:{mwGroup:'other'}},h('h3',{class:'sc-rel-sec'},'중요도 미정 '+other.length+'개'),h('ul',{class:'sc-mw-grid'},other.map(tile))):null,
  reason('지표를 누르면 '+months.length+'개월 흐름과 판정 사유가 나옵니다 · 중요도는 연구에서 가져온 임시 구분이며 경고 계산의 가중치가 아닙니다 · 공개 통계의 상태만 씁니다'));
}
// One indicator's months, oldest first: glyph and word per month, and the reason when a month has no judgement.
function mwFlow(ind,months){
 return h('ol',{class:'sc-mw-flow',dataset:{mwFlow:ind.id}},ind.history.map((c,i)=>{const p=mwPh(c);
  return h('li',{class:'sc-mw-'+p[2]},h('span',{class:'sc-mw-m'},months[i]),h('span',null,p[1]+' '+p[0]+(MW_PHASE[c&&c.phase]?'':' · '+mwWhy(c))));}));
}
/* ---------- 섹터 사이클 한눈에 (시안 v47 매크로 · 전체 시장; Codex part quarterlyCycle #783) ----------
   Each sector's own cycle from public SEC results, in quarters: one bar per sector whose four cells are that sector's usual
   (median) length of 회복 · 확장 · 둔화 · 침체, and a mark where it stands now. Read once per visit through Main's read path
   IS2Scope.live.loadQuarterlyCycles (file shape proposed on #783; this bundle names no file) and summarized by the part. A
   sector with a phase that never ended inside the record gets no bar and no mark, only its words. No price, no score. */
let QC={state:'idle',reason:null,doc:null};
V.qc={pick:null};
const QC_ORDER=['RECOVERY','EXPANSION','SLOWDOWN','CONTRACTION'];
const QC_WORD={RECOVERY:'회복',EXPANSION:'확장',SLOWDOWN:'둔화',CONTRACTION:'침체'};
const qcLive=()=>!!(M&&M.live&&S.live&&typeof S.live.loadQuarterlyCycles==='function'&&W.IS2ScopeParts&&W.IS2ScopeParts.quarterlyCycle&&typeof W.IS2ScopeParts.quarterlyCycle.summarize==='function');
function askCycles(){
 if(QC.state!=='idle'||!qcLive())return;
 QC={state:'loading',reason:null,doc:null};
 const done=(r)=>{QC=r&&r.ok&&r.doc?{state:'ready',reason:null,doc:r.doc}:{state:'failed',reason:r&&r.reason?r.reason:'CYCLE_UNAVAILABLE',doc:null};if(V.tab==='macro')render();};
 S.live.loadQuarterlyCycles({Part:W.IS2ScopeParts.quarterlyCycle,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
const qcNum=(x)=>Number.isInteger(x)?String(x):x.toFixed(1);
// The sectors of the file with the part's summary; a sector the part refuses is kept with no summary (said, not hidden).
function qcSectors(){
 const P=W.IS2ScopeParts.quarterlyCycle;
 return QC.doc.scopes.filter(s=>s&&s.kind==='sector').map(s=>{let sum=null;try{sum=P.summarize(s.rows);}catch(_){sum=null;}return{id:s.id,name:s.name||s.id,rows:s.rows,sum};});
}
function qcNow(sum){
 if(!sum)return'자료를 읽지 못함';
 if(!sum.phase)return'이번 분기 미산출';
 return QC_WORD[sum.phase]+' '+(sum.current_is_lower_bound?'최소 '+sum.observed_current_length+'분기':sum.observed_current_length+'분기째');
}
// The bar (SVG, so sizes need no inline style): four cells sized by the medians; the mark sits inside the current cell at how far
// the run has gone, capped at the cell's end.
function qcBar(sum){
 const meds=QC_ORDER.map(p=>sum.phases[p].median),total=sum.typical_cycle,W0=100,H0=14,gap=1;
 let at=0,mark=null;const cells=[];
 QC_ORDER.forEach((p,i)=>{const w=meds[i]/total*W0;
  cells.push(h('svg:rect',{class:'sc-qc-'+p.toLowerCase(),x:(at+gap/2).toFixed(2),y:'2',width:Math.max(w-gap,0.5).toFixed(2),height:String(H0-4),rx:'1.5',dataset:{qcW:w.toFixed(2)}}));
  if(p===sum.phase&&sum.observed_current_length)mark=at+Math.min(sum.observed_current_length/meds[i],1)*w;
  at+=w;});
 return h('svg:svg',{class:'sc-qc-bar',viewBox:'-1 0 '+(W0+2)+' '+H0,preserveAspectRatio:'none','aria-hidden':'true'},...cells,
  mark===null?null:h('svg:line',{class:'sc-qc-mark',x1:mark.toFixed(2),x2:mark.toFixed(2),y1:'0',y2:String(H0),dataset:{qcMark:mark.toFixed(2)}}));
}
function cycleCard(){
 // 전체 시장 only (시안): a company's 매크로 tab gets 「산업 사이클 위의 기업」 instead, once the classification is published.
 if(scope().kind!=='market'||V.path.company!==null||QC.state!=='ready')return null;
 const list=qcSectors(),pick=list.find(s=>s.id===V.qc.pick)||list[0];
 if(!list.length)return card('qc',{label:'섹터 사이클 한눈에'},qcHead(),h('p',{class:'pending'},'섹터 자료가 없습니다'));
 const rows=list.map(s=>{const ok=s.sum&&s.sum.typical_cycle!==null;
  return h('li',null,h('button',{type:'button',class:'sc-qc-row'+(s===pick?' on':''),dataset:{k:'qc-'+s.id,qcSector:s.id},'aria-pressed':String(s===pick),onclick:()=>{V.qc.pick=s.id;render();}},
   h('span',{class:'sc-qc-top'},h('b',null,s.name),h('span',{dataset:{qcNow:''}},qcNow(s.sum))),
   h('span',{class:'sc-qc-bot'},ok?qcBar(s.sum):h('span',{class:'sub',dataset:{qcNoBar:''}},'끝까지 지난 구간이 모자라 막대 없음'),
    h('span',{class:'sub',dataset:{qcCycle:''}},ok?'한 바퀴 '+qcNum(s.sum.typical_cycle)+'분기':'한 바퀴 미산출'))));});
 return card('qc',{label:'섹터 사이클 한눈에'},qcHead(),
  reason('막대 하나가 그 섹터 자신의 한 바퀴입니다. 막대의 길이는 모두 같고, 안의 네 칸 너비만 섹터마다 다릅니다. 칸 너비는 그 섹터에서 각 구간이 보통 이어진 기간(중앙값)입니다.'),
  h('ul',{class:'sc-qc-list'},rows),
  h('p',{class:'sc-qc-legend'},h('i',{class:'sc-qc-cell sc-qc-recovery'}),' 회복 ',h('i',{class:'sc-qc-cell sc-qc-expansion'}),' 확장 ',h('i',{class:'sc-qc-cell sc-qc-slowdown'}),' 둔화 ',h('i',{class:'sc-qc-cell sc-qc-contraction'}),' 침체 · 세로 표시가 지금 자리입니다.'),
  qcDetail(pick),
  reason('끝까지 지나간 기록이 없는 구간이 있는 섹터는 막대와 자리를 내지 않습니다 · 「최소 n분기」는 앞 기록이 끊겨 그보다 길 수 있다는 뜻입니다 · 공개 SEC 실적에서 만든 국면이며 점수에 들어가지 않습니다'));
}
// A sector's own page (시안 v47 cycCard, sector part): the same file's row for this sector — where it stands, its usual cycle and the
// last 20 quarters — once the public classification puts companies in sectors. No price, no score.
function sectorCycleCard(){
 const sc=scope();
 if(sc.kind!=='sector'||V.path.company!==null||QC.state!=='ready')return null;
 const s=qcSectors().find(x=>x.id===sc.sector);
 if(!s)return null;
 const title=s.name+' 실적 사이클',ok=s.sum&&s.sum.typical_cycle!==null;
 return card('qc-sector',{label:title},h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},title),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:''}},(QC.doc.as_of_quarter||'')+' 기준')),
  h('div',{class:'sc-qc-row on'},h('span',{class:'sc-qc-top'},h('b',null,s.name),h('span',{dataset:{qcNow:''}},qcNow(s.sum))),
   h('span',{class:'sc-qc-bot'},ok?qcBar(s.sum):h('span',{class:'sub',dataset:{qcNoBar:''}},'끝까지 지난 구간이 모자라 막대 없음'),h('span',{class:'sub',dataset:{qcCycle:''}},ok?'한 바퀴 '+qcNum(s.sum.typical_cycle)+'분기':'한 바퀴 미산출'))),
  qcDetail(s,{here:true}),
  reason('공개 SEC 실적에서 만든 이 섹터 자신의 국면이며 점수에 들어가지 않습니다 · 「최소 n분기」는 앞 기록이 끊겨 그보다 길 수 있다는 뜻입니다'));
}
const qcHead=()=>h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},'섹터 사이클 한눈에'),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',qcChip:QC.doc&&QC.doc.as_of_quarter||''}},(QC.doc&&QC.doc.as_of_quarter||'')+' 기준'));
function qcDetail(s,{here=false}={}){
 // The last 20 calendar quarters ending at the file's quarter; a quarter the file leaves out is drawn as 미산출, never closed up.
 const by=new Map(s.rows.map(r=>[r.quarter,r.phase])),end=QC.doc.as_of_quarter,n0=Number(end.slice(0,4))*4+Number(end[6])-1;
 const last=Array.from({length:20},(_,i)=>{const n=n0-19+i,q=Math.floor(n/4)+'-Q'+(n%4+1);return{quarter:q,phase:by.has(q)?by.get(q):null};});
 const sum=s.sum,go2=!here&&M.sectors&&M.sectors.has(s.id);
 return h('div',{class:'sc-qc-detail',dataset:{qcDetail:s.id},'aria-live':'polite'},
  h('h3',{class:'sc-rel-sec'},s.name+' · '+qcNow(sum)),
  h('p',{class:'sub'},s.name+'의 최근 20분기 실제 흐름 ('+last[0].quarter+' ~ '+end+')'),
  h('ol',{class:'sc-qc-flow'},last.map(r=>h('li',{class:'sc-qc-cell sc-qc-'+(r.phase?r.phase.toLowerCase():'none'),dataset:{qcQ:r.quarter},title:r.quarter+' '+(r.phase?QC_WORD[r.phase]:'미산출'),'aria-label':r.quarter+' '+(r.phase?QC_WORD[r.phase]:'미산출')}))),
  sum?h('dl',{class:'sc-qc-dl'},h('dt',null,'한 바퀴'),h('dd',{dataset:{qcTypical:''}},sum.typical_cycle===null?'미산출':'약 '+qcNum(sum.typical_cycle)+'분기('+qcNum(Math.round(sum.typical_cycle/4*10)/10)+'년)'),
   h('dt',null,'구간별 보통'),h('dd',{dataset:{qcMedians:''}},QC_ORDER.map(p=>QC_WORD[p]+' '+(sum.phases[p].median===null?'–':qcNum(sum.phases[p].median))).join(' · ')+' (분기, 중앙값 · 끝난 구간 '+QC_ORDER.map(p=>sum.phases[p].count).join(' · ')+'개)')):null,
  go2?h('div',{class:'sc-row'},btn('qc-go',s.name+'(으)로 이동',()=>{go({...V.path,sector:s.id,industry:null,company:null});render();},{class:'btn sc-btn'})):null);
}
/* ---------- 연쇄 효과 · (섹터)와 함께 움직인 변수 (시안 v47 매크로; 연구 D 계약 #789, 위임 판단 12 · 오너 12/15 「멈추지 말고」) ----------
   One public macro variable against one sector's public SEC earnings growth, quarter by quarter over the last 20 calendar quarters:
   whether they moved the same way or the opposite way in the same quarter (Pearson sign and size, LOW < 0.30 ≤ MEDIUM < 0.60 ≤ HIGH,
   at least 12 pairs). 시안's 「유리 · 불리」 is not used: this is co-movement, never a cause, a forecast or a price reaction. Read once
   per visit through Main's read path IS2Scope.live.loadSectorSensitivity and the part sectorSensitivity.parse (both still to come;
   publication waits for the public classification), so on the live site the cards stay away until then. File shape proposed on the PR:
   {schema, as_of_quarter, window_quarters, indicators:[{id,name,unit,change}], sectors:[{id,name}], rows:[contract rows]}. */
let CH={state:'idle',reason:null,doc:null};
V.ch={ind:null};
const CH_DIR={POSITIVE:'같은 방향',NEGATIVE:'반대 방향',ZERO:'선형 동행 방향 없음'};
const CH_MAG={LOW:'약함',MEDIUM:'보통',HIGH:'강함'};
const CH_WHY={INSUFFICIENT_PAIRS:'같은 분기 쌍이 12개보다 적어 계산하지 않음',CONSTANT_SERIES:'한쪽 값이 변하지 않아 계산하지 않음'};
const chLive=()=>!!(M&&M.live&&S.live&&typeof S.live.loadSectorSensitivity==='function'&&W.IS2ScopeParts&&W.IS2ScopeParts.sectorSensitivity&&typeof W.IS2ScopeParts.sectorSensitivity.parse==='function');
function askChain(){
 if(CH.state!=='idle'||!chLive())return;
 CH={state:'loading',reason:null,doc:null};
 const done=(r)=>{CH=r&&r.ok&&r.doc&&Array.isArray(r.doc.indicators)&&Array.isArray(r.doc.sectors)&&Array.isArray(r.doc.rows)?{state:'ready',reason:null,doc:r.doc}:{state:'failed',reason:r&&r.reason?r.reason:'SENSITIVITY_UNAVAILABLE',doc:null};if(V.tab==='macro')render();};
 S.live.loadSectorSensitivity({Part:W.IS2ScopeParts.sectorSensitivity,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
const chRow=(ind,sec)=>CH.doc.rows.find(r=>r&&r.indicator===ind&&r.sector===sec)||null;
const chNum=(x)=>(x>0?'+':x<0?'−':'')+Math.abs(x).toFixed(2);
// What one row says, in words: direction · strength (coefficient), or why there is none. Never 유리/불리.
function chSay(r){
 if(!r)return'자료 없음';
 if(r.coefficient===null||r.coefficient===undefined)return CH_WHY[r.reason]||'계산하지 않음';
 if(r.direction==='ZERO')return CH_DIR.ZERO;
 return (CH_DIR[r.direction]||'')+' · '+(CH_MAG[r.magnitude]||'')+' ('+chNum(r.coefficient)+')';
}
const chPairs=(r)=>r&&Number.isInteger(r.pairs)?'같은 분기 '+r.pairs+'쌍'+(r.first&&r.last?' ('+r.first+' ~ '+r.last+')':''):'';
// A centred bar from −1 to +1 (SVG, no inline style): right of the middle = same way, left = opposite way. No colour judgement.
function chBar(r){
 const W0=100,H0=12,mid=W0/2,c=r&&typeof r.coefficient==='number'?r.coefficient:null;
 const w=c===null?0:Math.abs(c)*mid;
 return h('svg:svg',{class:'sc-ch-bar',viewBox:'0 0 '+W0+' '+H0,preserveAspectRatio:'none','aria-hidden':'true'},
  h('svg:rect',{class:'sc-ch-track',x:'0',y:String(H0/2-1),width:String(W0),height:'2'}),
  c===null?null:h('svg:rect',{class:'sc-ch-fill',x:(c<0?mid-w:mid).toFixed(2),y:'2',width:Math.max(w,0.5).toFixed(2),height:String(H0-4),rx:'1.5',dataset:{chW:w.toFixed(2)}}),
  h('svg:line',{class:'sc-ch-mid',x1:String(mid),x2:String(mid),y1:'0',y2:String(H0)}));
}
// Strongest first (|coefficient|), the rows with no coefficient last in file order: said, never hidden.
const chOrder=(list,get)=>list.map((x,i)=>({x,i,r:get(x)})).sort((a,b)=>{const p=a.r&&typeof a.r.coefficient==='number'?Math.abs(a.r.coefficient):-1,q=b.r&&typeof b.r.coefficient==='number'?Math.abs(b.r.coefficient):-1;return q-p||a.i-b.i;});
const chHead=(title)=>h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},title),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',chChip:CH.doc.as_of_quarter||''}},(CH.doc.as_of_quarter||'')+' 기준 · 최근 '+(CH.doc.window_quarters||20)+'분기'));
const chNote=()=>reason('같은 분기에 변수의 변화와 섹터의 공개 SEC 실적 성장률이 같은 방향 또는 반대 방향으로 움직였는지입니다 · 원인이나 앞으로의 실적 · 가격을 뜻하지 않습니다 · 강함 0.60 이상 · 보통 0.30 이상 · 약함 그 아래 · 점수에 들어가지 않습니다');
const chDef=(ind)=>h('p',{class:'sub',dataset:{chDef:ind.id}},ind.name+(ind.unit?' · '+ind.unit:'')+(ind.change?' · '+ind.change:''));
function chainCard(){
 // 전체 시장: pick a variable, see every sector's co-movement with it.
 if(scope().kind!=='market'||V.path.company!==null||CH.state!=='ready')return null;
 const inds=CH.doc.indicators,ind=inds.find(x=>x.id===V.ch.ind)||inds[0];
 if(!ind)return card('chain',{label:'연쇄 효과'},chHead('연쇄 효과'),h('p',{class:'pending'},'변수 자료가 없습니다'));
 const rows=chOrder(CH.doc.sectors,(sec)=>chRow(ind.id,sec.id));
 return card('chain',{label:'연쇄 효과'},chHead('연쇄 효과'),
  h('p',{class:'sc-sub-title'},'변수를 고르면 섹터마다 같은 분기에 함께 움직인 방향이 나옵니다'),
  h('div',{class:'sc-row',role:'group','aria-label':'매크로 변수'},...inds.map(x=>chip('ch-'+x.id,x.name,x===ind,()=>{V.ch.ind=x.id;render();}))),
  chDef(ind),
  h('ul',{class:'sc-ch-list',dataset:{chList:ind.id}},...rows.map(({x:sec,r})=>{const go2=M.sectors&&M.sectors.has(sec.id);
   const inner=[h('span',{class:'sc-ch-top'},h('b',null,sec.name||sec.id),h('span',{dataset:{chSay:''}},chSay(r))),chBar(r),h('span',{class:'sub',dataset:{chPairs:''}},chPairs(r))];
   return h('li',{dataset:{chSector:sec.id}},go2?h('button',{type:'button',class:'sc-ch-row',dataset:{k:'ch-go-'+sec.id},onclick:()=>{go({...V.path,sector:sec.id,industry:null,company:null});render();}},...inner):h('div',{class:'sc-ch-row'},...inner));})),
  h('p',{class:'sc-qc-legend'},'가운데 선 오른쪽 = 같은 방향 · 왼쪽 = 반대 방향 · 막대 길이 = 크기(0 ~ 1)'),
  chNote());
}
// 와/과 by the last syllable's final consonant; a name not ending in Hangul keeps both.
const josaWa=(w)=>{const c=w.charCodeAt(w.length-1);return c>=0xAC00&&c<=0xD7A3?((c-0xAC00)%28?'과':'와'):'와(과)';};
function sensCard(){
 // A sector's page: every variable against this sector (시안 「(섹터)를 움직이는 변수」, worded as co-movement).
 const sc=scope();
 if(sc.kind!=='sector'||V.path.company!==null||CH.state!=='ready')return null;
 const sec=CH.doc.sectors.find(x=>x.id===sc.sector);
 if(!sec)return null;
 const name=sec.name||(M.sectors.get(sc.sector)||{}).name||sc.sector,title=name+josaWa(name)+' 함께 움직인 변수';
 const rows=chOrder(CH.doc.indicators,(ind)=>chRow(ind.id,sec.id));
 return card('chain-sector',{label:title},chHead(title),
  h('ul',{class:'sc-ch-list',dataset:{chSectorList:sec.id}},...rows.map(({x:ind,r})=>h('li',{dataset:{chInd:ind.id}},h('div',{class:'sc-ch-row'},
   h('span',{class:'sc-ch-top'},h('b',null,ind.name),h('span',{dataset:{chSay:''}},chSay(r))),chBar(r),h('span',{class:'sub',dataset:{chPairs:''}},chPairs(r)),chDef(ind))))),
  chNote());
}
/* ---------- 경기와 주식시장의 위치 · 경기 쪽 (시안 v47 매크로 · 전체 시장; Codex part economyHistoryCard #782) ----------
   Public government statistics only: the monthly economy position (level line, confirmed-phase bands, 지금 · 3 · 6 · 12개월 전) and
   40-year phase durations, read once per visit through Main's read path IS2Scope.live.loadEconomyHistory and the part's parse. The
   stock-market side needs prices and stays in the private zone (not drawn here). A missing month keeps its place: no line, no band,
   and a chip landing on it says so instead of borrowing a neighbour. The provisional stage is shown only next to the provisional
   phase, never as the confirmed one. */
let EC={state:'idle',reason:null,doc:null};
V.ec={back:0,view:'level',phase:null};
const EC_PHASES=['회복','확장','둔화','침체'];
const EC_SAY={회복:'지표가 낮지만 나아지기 시작한 구간',확장:'지표가 높고 계속 좋아지는 구간',둔화:'지표가 아직 높지만 나빠지기 시작한 구간',침체:'지표가 낮고 계속 나빠지는 구간'};
const EC_WHY={NO_PUBLIC_VINTAGE:'그 달 공개판 없음',CONFLICTING_VINTAGES:'공개판끼리 다름',DIGEST_MISMATCH:'원문 확인값 불일치',PUBLICATION_TIME_INVALID:'공개 시각 오류',
 STALE_SNAPSHOT:'보관판이 오래됨',INVALID_SNAPSHOT:'보관판 형식 오류',INSUFFICIENT_COMMON_FAMILIES:'함께 볼 지표가 모자람',AXIS_TIE:'축이 0이라 위치를 정할 수 없음',AWAITING_CONFIRMATION:'두 달 확인 전'};
const ecWhy=(r)=>r&&r.reason?(Object.hasOwn(EC_WHY,r.reason)?EC_WHY[r.reason]:r.reason):'사유 없음';
const ecLive=()=>!!(M&&M.live&&S.live&&typeof S.live.loadEconomyHistory==='function'&&W.IS2ScopeParts&&W.IS2ScopeParts.economyHistoryCard);
function askEconomy(){
 if(EC.state!=='idle'||!ecLive())return;
 EC={state:'loading',reason:null,doc:null};
 const done=(r)=>{EC=r&&r.ok&&r.doc?{state:'ready',reason:null,doc:r.doc}:{state:'failed',reason:r&&r.reason?r.reason:'ECONOMY_UNAVAILABLE',doc:null};if(V.tab==='macro'||V.tab==='news')render();};
 S.live.loadEconomyHistory({Part:W.IS2ScopeParts.economyHistoryCard,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
const ecNum=(x)=>!Number.isFinite(x)?'–':Number.isInteger(x)?String(x):x.toFixed(1);
const ecYm=(m)=>m.slice(2,4)+'.'+String(Number(m.slice(5,7)));
// How long the confirmed phase of month i has run, counting back; a missing month or the file's start makes it a lower bound.
function ecRun(rows,i){
 const p=rows[i].confirmed;if(!p)return null;let n=0,j=i;
 while(j>=0&&rows[j].confirmed===p){n++;j--;}
 return{n,lower:j<0||rows[j].confirmed===null};
}
function ecChart(rows,pick){
 const N=Math.min(rows.length,120),from=rows.length-N,show=rows.slice(from),W0=320,H0=150,top=18,bot=22,key=V.ec.view==='level'?'level':'direction';
 const vals=show.map(r=>r[key]).filter(v=>v!==null),lo=Math.min(0,...vals,-0.2),hi=Math.max(0,...vals,0.2);
 const x=(i)=>(i+0.5)/N*W0,y=(v)=>top+(hi-v)/(hi-lo)*(H0-top-bot);
 const bands=[],labels=[];let i=0;
 while(i<N){const p=show[i].confirmed;let j=i;while(j+1<N&&show[j+1].confirmed===p)j++;
  if(p){bands.push(h('svg:rect',{class:'sc-ec-band sc-ec-'+EC_PHASES.indexOf(p),x:(i/N*W0).toFixed(1),y:String(top),width:((j-i+1)/N*W0).toFixed(1),height:String(H0-top-bot),dataset:{ecBand:p}}));
   if((j-i+1)/N*W0>=34)labels.push(h('svg:text',{class:'sc-ec-blab',x:(((i+j+1)/2)/N*W0).toFixed(1),y:'12','text-anchor':'middle'},p));}
  i=j+1;}
 const paths=[];let cur=[];
 show.forEach((r,k)=>{if(r[key]===null){if(cur.length)paths.push(cur);cur=[];}else cur.push(x(k).toFixed(1)+','+y(r[key]).toFixed(1));});
 if(cur.length)paths.push(cur);
 const pi=pick-from,pr=rows[pick];
 // Up to five month labels at distinct indices inside the drawn months (a 1- or 2-month file has 1 or 2).
 const tk=[...new Set([0,N/4,N/2,3*N/4,N-1].map(k=>Math.max(0,Math.min(N-1,Math.round(k)))))];
 const ticks=tk.map((k,t)=>{const edge=tk.length>1&&t===0?'start':tk.length>1&&t===tk.length-1?'end':'middle';
  return h('svg:text',{class:'sc-ec-tick',x:edge==='start'?'2':edge==='end'?String(W0-2):x(k).toFixed(1),y:String(H0-6),'text-anchor':edge,dataset:{ecTick:show[k].month}},ecYm(show[k].month));});
 const svg=h('svg:svg',{class:'sc-ec-chart',viewBox:'0 0 '+W0+' '+H0,role:'img','aria-label':'경기 '+(key==='level'?'흐름':'파동')+' '+show[0].month+'부터 '+show[N-1].month+'까지',dataset:{ecChart:key},
   onclick:(ev)=>{const b=ev.currentTarget.getBoundingClientRect();const k=Math.max(0,Math.min(N-1,Math.floor((ev.clientX-b.left)/b.width*N)));selectEconomy70(rows.length-1-(from+k));}},
  ...bands,...labels,h('svg:line',{class:'sc-ec-zero',x1:'0',x2:String(W0),y1:y(0).toFixed(1),y2:y(0).toFixed(1)}),h('svg:text',{class:'sc-ec-tick',x:'4',y:(y(0)-4).toFixed(1)},'평소'),
  ...paths.map(p=>p.length>1?h('svg:polyline',{class:'sc-ec-line',points:p.join(' ')}):h('svg:circle',{class:'sc-ec-dot',cx:p[0].split(',')[0],cy:p[0].split(',')[1],r:'2'})),
  pi>=0?h('svg:line',{class:'sc-ec-pick',x1:x(pi).toFixed(1),x2:x(pi).toFixed(1),y1:String(top),y2:String(H0-bot),dataset:{ecPick:pr.month}}):null,
  pi>=0&&pr[key]!==null?h('svg:circle',{class:'sc-ec-pdot',cx:x(pi).toFixed(1),cy:y(pr[key]).toFixed(1),r:'4'}):null,...ticks);
 return svg;
}
// The level and direction are published monthly series. Wave markers denote
// categories, not measured amplitude, forecast dates or inferred lead time.
// A trading-session reading has no backfilled monthly history. Its as-of
// date must stay next to the market, separate from the economic month.
function macroMode70(){
 return h('div',{class:'sc-seg sc-mode70',role:'group','aria-label':'차트 보기'},
  [['level','실질 흐름'],['direction','파동']].map(([key,label])=>h('button',{
   type:'button',dataset:{k:'ec-v-'+key},'aria-pressed':String(V.ec.view===key),
   onclick:()=>{V.ec.view=key;render();}},label)));
}
function macroWave70(rows,pick){
 const P=privSignedIn(),model=P?phaseModel(P):null,out=model&&model.out;
 const market=out&&out.market,stage=market&&STAGE_KO[market.stage];
 const valid=market&&market.status==='ESTIMATED'&&PHASE_KO[market.phase]&&stage;
 const back=rows.length?rows.length-1-pick:V.rotationBack||0;
 const prior=rotationPast70(P,out?.session_day,back);
 // A phase with no stage can be named, but has no exact position to mark.
 const pastPoint=prior?.market&&Object.hasOwn(STAGE_KO,prior.market.stage)?prior.market:null;
 const slotOf=m=>['BOTTOMING','RISING','TOPPING','FALLING'].indexOf(m.phase);
 const wavePoint=m=>(slotOf(m)+({EARLY: -1, MIDDLE: 0, LATE: 1}[m.stage]||0)/3+4)%4/4;
 const canvas=h('canvas',{class:'sc-wave70',width:'960',height:'324',role:'img',
  'aria-label':'주기 내 위치 · 선 높이는 구분용이며 시간이나 수익률을 표시하지 않습니다'});
 const g=canvas.getContext('2d'),last=rows.length-1;
 const current=rows[last],past=rows[pick];
 const economy=r=>r&&r.confirmed?EC_PHASES.indexOf(r.confirmed)/4+0.125:null;
 const a=economy(current),b=economy(past);
 const mine=P&&V.judge.phase?EC_PHASES.indexOf(judgeWord(V.judge.phase)):-1;
 if(g){
  const css=W.getComputedStyle(root),get=k=>css.getPropertyValue(k).trim();
  const x=u=>13+294*u,y=(u,s)=>54+(s?18:38)*Math.cos(2*Math.PI*u);
  g.scale(3,3);g.strokeStyle=get('--muted');g.globalAlpha=.4;g.setLineDash([2,4]);g.beginPath();
  for(const u of [0.25,0.5,0.75]){g.moveTo(x(u),8);g.lineTo(x(u),100);}
  g.moveTo(13,54);g.lineTo(307,54);g.stroke();g.globalAlpha=1;g.setLineDash([]);
  const trace=(s,u,previous)=>{
   const ink=get(s?'--q':'--tech-price')||get('--ink');
   g.lineWidth=1.6;g.strokeStyle=ink;g.setLineDash(s?[5,4]:[]);g.beginPath();
   for(let i=0;i<=120;i++)g.lineTo(x(i/120),y(i/120,s));
   g.stroke();g.setLineDash([]);
   const mark=(at,old)=>{
    if(at===null)return;
    g.save();g.translate(x(at),y(at,s));g.beginPath();
    const r=old?6:4;
    if(s){g.rotate(Math.PI/4);g.rect(-r,-r,2*r,2*r);}
    else g.arc(0,0,r,0,2*Math.PI);
    g.fillStyle=old?get('--bg'):ink;g.fill();g.lineWidth=old?1.7:1;
    g.strokeStyle=old?ink:get('--bg');g.stroke();g.restore();
   };
   mark(previous,true);mark(u,false);
  };
  if(a!==null||b!==null||mine>=0)trace(false,a,pick===last?null:b);
  if(valid||pastPoint)trace(true,valid?wavePoint(market):null,pastPoint?wavePoint(pastPoint):null);
  if(mine>=0){
   const u=mine/4+.125;
   g.strokeStyle=get('--v-ink');g.setLineDash([2,2]);g.beginPath();
   g.arc(x(u),y(u,false),10,0,2*Math.PI);g.stroke();g.setLineDash([]);
  }
  if(!valid&&!pastPoint&&a===null&&b===null&&mine<0)canvasNote(g,320,108,'표시할 국면 없음');
 }
 const word=r=>r.month+' '+(r.confirmed||'판정 없음');
 const previous=prior?.market?(pastPoint?'◇ ':'단계 미확인 · ')+prior.day+' '+PHASE_KO[prior.market.phase]+' → ':'해당 월말 자료 없음 → ';
 return h('div',{class:'sc-phase70'},
  h('div',{class:'sc-series70'},h('b',null,h('i'),'● 경기'),
   h('span',null,current&&pick!==last?'○ '+word(past)+' → ':'',h('strong',null,current?word(current):'경기 월별 국면 자료 미연결'))),
  P?h('div',{class:'sc-series70 sc-market70'},h('b',null,h('i'),'◆ 주식시장'),
   h('span',null,ram(back?previous:''),h('strong',null,ram(valid?out.session_day+' '+PHASE_KO[market.phase]+' '+stage+
    (out.confirmation&&out.confirmation.confirmed?' · 확정':' · 잠정')+(model.late?' · 갱신 지연':''):'시장 국면 미산출')))):null,
  canvas,
  h('div',{class:'sc-legend70'},back?(P?'○ ◇ ':'○ ')+back+'개월 전　':'',P?'● ◆ 현재':'● 현재',
   mine>=0?'　점선 원 · 내 판단 '+EC_PHASES[mine]:''),
  h('div',{class:'sc-note70'},'가로축은 주기 내 위치입니다.'+(P?' 선 높이는 구분용입니다.':''),
   h('details',null,h('summary',null,'위치와 시점 읽는 법'),
    '경기 원은 확정 구간의 중앙에 놓습니다.'+
    (P?' 시장은 최근 거래일 기준이며 빈 표식은 각 자료 기준월에서 같은 개월 수만큼 앞선 시점입니다.':'')+' 예측이 아닙니다.')));
}
function macroMarket70(){
 if(!privSignedIn())return null;
 return V.ec.view==='direction'?macroWave70([],-1):[
  h('p',{class:'sub'},'미국 경기 월별 국면 자료 미연결 · 아래는 전체 시장 지수입니다.'),
  opIndexBlock({kind:'market'})];
}
// Link only identical calendar months. Never use a neighbouring release.
function selectEconomy70(back){
 V.ec.back=back;V.ec.phase=null;
 if(MW.state==='ready'&&EC.state==='ready'){
  const r=EC.doc.months[EC.doc.months.length-1-back];
  const i=r?MW.doc.months.indexOf(r.month):-1;
  if(i>=Math.max(0,MW.doc.months.length-12)){V.mw.month=i;V.mw.ind=null;}
 }
 render();
}
function economyCard(){
 if(scope().kind!=='market'||EC.state!=='ready')return null;
 const d=EC.doc,rows=d.months,last=rows.length-1,backs=[[0,'지금'],[3,'3개월 전'],[6,'6개월 전'],[12,'12개월 전']].filter(([b])=>b<=last);
 const pick=last-Math.min(V.ec.back,last),r=rows[pick],F=d.forty_years,P=F.phases,run=ecRun(rows,pick);
 const ph=r.confirmed,sel=V.ec.phase&&EC_PHASES.includes(V.ec.phase)?V.ec.phase:ph;
 const head2=h('h3',{class:'sc-ec-now',dataset:{ecNow:r.month}},'경기 ',r.confirmed?['● ',h('b',null,r.confirmed)]:'– 판정 없음',
  r.provisional?h('span',{class:'sc-ec-prov'},'◇ 잠정 '+r.provisional+' '+r.stage):null,
  !r.confirmed?h('span',{class:'sub'},' · '+ecWhy(r)):null,h('span',{class:'sub'},' · '+r.month));
 const total=P?EC_PHASES.reduce((s,p)=>s+(P[p].median||0),0):0;
 // Cell widths follow the medians (시안), set through the style object (CSSOM — no style attribute, which the CSP refuses), with a
 // floor of 14% of the cycle so a short phase keeps room for its words.
 const cells=P?h('div',{class:'sc-ec-cells',role:'group','aria-label':'구간별 보통 기간'},EC_PHASES.map(p=>{
   const grow=Math.max(P[p].median||0,total*0.14)||1;
   const b=h('button',{type:'button',class:'sc-ec-cell sc-ec-'+EC_PHASES.indexOf(p)+(p===sel?' on':''),
   dataset:{k:'ec-ph-'+EC_PHASES.indexOf(p),ecCell:p,ecGrow:grow.toFixed(2)},'aria-pressed':String(p===sel),onclick:()=>{V.ec.phase=p;render();}},
   h('b',null,p),h('span',null,'중앙 '+ecNum(P[p].median)),h('span',null,'평균 '+ecNum(P[p].mean)));
   b.style.flexGrow=String(grow);return b;})):null;
 const cyc=P&&EC_PHASES.every(p=>P[p].median!==null)?total:null,cycMean=P&&EC_PHASES.every(p=>P[p].mean!==null)?EC_PHASES.reduce((s,p)=>s+P[p].mean,0):null;
 const line=h('p',{class:'sc-ec-line-text',dataset:{ecLine:''}},
  r.confirmed&&run?[pick===last?'지금 ':'그때 ',h('b',null,r.confirmed+' '+(run.lower?'최소 '+run.n+'개월':run.n+'개월째'))]:'이 달은 확정 국면 없음',
  P&&r.confirmed?' · 보통 '+ecNum(P[r.confirmed].median)+'개월(중앙값), 평균 '+ecNum(P[r.confirmed].mean)+'개월 · 지난 40년 '+P[r.confirmed].entries+'번'+(cyc?' · 한 바퀴 약 '+ecNum(Math.round(cyc/12*10)/10)+'년'+(cycMean?'(평균 '+ecNum(Math.round(cycMean/12*10)/10)+'년)':''):''):'',
  P?'':' · 수록 '+F.months_present+'개월 · 유효 '+F.months_valid+'개월이라 40년 통계를 내지 않음');
 const box=sel&&P?h('div',{class:'sc-ec-box',dataset:{ecBox:sel},'aria-live':'polite'},h('h3',{class:'sc-rel-sec'},'경기 · '+sel,sel===ph?h('span',{class:'pill'},'고른 달 위치'):null),
  h('p',{class:'sc-ec-say'},EC_SAY[sel]),h('dl',{class:'sc-qc-dl'},h('dt',null,'이어진 기간'),h('dd',null,'중앙값 '+ecNum(P[sel].median)+'개월 · 평균 '+ecNum(P[sel].mean)+'개월 (끝난 구간 '+P[sel].samples+'개)'),
   h('dt',null,'지난 40년'),h('dd',null,P[sel].entries+'번 들어섬'))):null;
 return card('econ',{label:'경기와 주식시장의 위치'},h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},'경기와 주식시장의 위치'),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',ecChip:d.as_of_month}},d.as_of_month+' 월말 기준')),
  macroMode70(),
  h('div',{class:'sc-row sc-time70',role:'group','aria-label':'비교 시점'},backs.map(([b,label])=>chip('ec-back-'+b,label,V.ec.back===b,()=>selectEconomy70(b)))),
  V.ec.view==='direction'?macroWave70(rows,pick):null,
  head2,V.ec.view==='direction'?[
   h('details',null,h('summary',null,'월별 방향 지표 보기'),ecChart(rows,pick))]:
   [ecChart(rows,pick),h('p',{class:'sc-note70','aria-live':'polite'},ecYm(r.month)+' · 경기 수준 '+ecNum(r.level)+' · 방향 '+ecNum(r.direction))],
  cells,line,
  privSignedIn()&&V.ec.view==='level'?[h('h3',{class:'sc-ec-now'},'주식시장'),opIndexBlock({kind:'market'})]:null,
  box,
  privSignedIn()?null:h('p',{class:'sc-ec-stock',dataset:{ecStock:''}},pz('주식시장 위치는 가격이 필요해 로그인한 비공개 구역에서만 봅니다','주식시장 위치는 다음 단계에서 연결합니다 (가격 필요)')),
  h('details',{class:'sc-more-item'},h('summary',null,'왜 이 위치인가 · 근거'),
   h('dl',{class:'sc-qc-dl'},h('dt',null,r.month+' 수준'),h('dd',null,ecNum(r.level)),
    h('dt',null,'경기 방향'),h('dd',null,ecNum(r.direction))),
   reason('월별 차트의 바탕 띠는 그때의 확정 구간입니다(짙을수록 나쁜 구간). 경기는 월 1회 판정하고 2개월 연속 바뀌면 확정합니다. ◇ 잠정은 그달 점의 위치와 단계입니다. 구간 칸의 너비와 숫자는 그 구간이 보통 이어진 기간(중앙값, 짧은 칸은 글자가 들어갈 만큼은 넓힘)이고 단위는 개월입니다. 평균은 유난히 길었던 한 번에 끌려가므로 중앙값을 기준으로 삼습니다. 지나간 기록일 뿐 이번 사이클의 길이를 뜻하지 않습니다 · 정부 통계만 씁니다')));
}
function lightsCard(){
 // Its own basis chip (the lights' file, not the evidence file's time the tab chip shows).
 const basis=LIGHTS.state==='ready'?(LIGHTS.value.as_of?'기준 '+String(LIGHTS.value.as_of).slice(0,10):'기준 없음'):LIGHTS.state==='failed'?'읽지 못함':'읽는 중';
 const box=(...kids)=>card('lights',{label:'매크로 경고등'},h('div',{class:'sc-card-head'},h('h2',{class:'sc-title'},'매크로 · 경고등'),h('span',{class:'sc-ex sc-basis',dataset:{basisChip:'',lightsChip:LIGHTS.state}},basis)),...kids);
 if(LIGHTS.state==='idle'||LIGHTS.state==='loading')return box(h('p',{class:'pending',role:'status',dataset:{lightsLoading:''}},'경고등을 읽는 중입니다'));
 if(LIGHTS.state==='failed')return box(h('p',{class:'pending',dataset:{lightsFailed:LIGHTS.reason}},LIGHTS.reason==='LIGHTS_NOT_PUBLISHED'?'경고등이 아직 게시되지 않았습니다':'경고등을 읽지 못했습니다 ('+LIGHTS.reason+')'),
  btn('lights-retry','다시 읽기',()=>{LIGHTS={state:'idle',reason:null,value:null};render();}));
 const v=LIGHTS.value,ML=W.MacroLights,names=ML&&ML.LIGHTS?ML.LIGHTS:Object.keys(LIGHT_KO),pub=new Set(ML&&ML.PUBLIC_LIGHTS?ML.PUBLIC_LIGHTS:['employment','inflation','curve']);
 const n=(x,d)=>typeof x==='number'&&Number.isFinite(x)?x.toFixed(d):null,pct=(x,d)=>typeof x==='number'&&Number.isFinite(x)?(x*100).toFixed(d)+'%':null;
 const detail=(name,r)=>{
  if(r.lit===null||r.lit===undefined)return pub.has(name)?'자료 없음 · 사유 '+r.reason:pz('가격을 쓰는 신호라 비공개 구역에서만 계산합니다','가격을 쓰는 신호라 다음 단계에서 계산합니다');
  if(name==='employment')return[r.period,'3개월 평균 '+n(r.avg3,2)+'%','12개월 저점 '+n(r.low12,2)+'%','차이 '+n(r.gap,2)+'%p'].join(' · ');
  if(name==='inflation')return[r.period,'전년 대비 '+pct(r.yoy,1),'비교 기준 '+r.base_period].join(' · ');
  if(name==='curve')return[r.date,'10년 '+n(r.ten_year,2)+'%','3개월 '+n(r.three_month,2)+'%','차이 '+n(r.spread,2)+'%p','역전 '+r.run_days+'일째'].join(' · ');
  return'';};
 const row=(name)=>{const r=v.lights[name]||{lit:null,reason:'NO_DATA'},st=r.lit===true?'on':r.lit===false?'off':'none';
  // A light whose input arrived late keeps the reader's value and count but says so on its own row (#681 review): the
  // file can be LIVE while one row is STALE.
  const late=r.state==='STALE';
  return h('li',{class:'sc-light sc-light-'+st,dataset:{light:name,lit:st,late:String(late)}},h('span',{class:'sc-badge'+(st==='on'?' sc-badge-d':'')},st==='on'?'켜짐':st==='off'?'꺼짐':pub.has(name)?'자료 없음':'비공개'),
   late?h('span',{class:'sc-badge sc-badge-late',dataset:{lightLate:''}},'갱신 지연'):null,
   h('b',null,LIGHT_KO[name]||name),h('p',null,detail(name,r)+(late?' · 이 신호의 자료 수령이 늦어지고 있습니다':'')));};
 const avail=names.filter(x=>pub.has(x)&&v.lights[x]&&v.lights[x].lit!==null&&v.lights[x].lit!==undefined).length,lit=names.filter(x=>pub.has(x)&&v.lights[x]&&v.lights[x].lit===true).length;
 const state=v.available_count>0&&LIGHT_STATE[v.state]?LIGHT_STATE[v.state]:'확인 불가';
 const lateN=names.filter(x=>pub.has(x)&&v.lights[x]&&v.lights[x].state==='STALE').length;
 return box(
  h('p',{class:'sc-light-state',dataset:{lightsState:v.available_count>0?v.state:'NONE',lit:String(lit),available:String(avail)}},h('b',null,state),' · 공개 신호 '+pub.size+'개 중 확인 '+avail+'개, 켜짐 '+lit+'개'+(lateN?' (갱신 지연 '+lateN+'개 포함)':'')),
  h('p',{class:'reason',dataset:{lightsNote:''}},pz('공개 신호만으로 본 상태입니다 · 시장·신용 신호는 비공개 구역 · ','정부 통계 신호만으로 본 상태입니다 · 시장·신용 신호는 다음 단계 · ')+(ML&&ML.CONFIG&&ML.CONFIG.marker?ML.CONFIG.marker:'v1 · UNCALIBRATED')+(v.low_confidence?' · 신뢰 낮음':'')),
  h('ul',{class:'sc-lights',dataset:{lightsList:''}},...names.map(row)),
  reason('매수 속도를 조절하는 참고 신호입니다 · 매도 판단에는 쓰지 않습니다 · 점수와 순위에 닿지 않습니다'));
}
/* ---------- 매크로 근거선 (spec v7 §5, owner 12/5; public zone, real data): the published evidence lines of government
   statistics, read by the site's own reader (IS2Scope.live.loadMacro -> MacroEvidence.read). An exploration view: candidate
   rules (v0, unvalidated) and candidate interpretations (not approved); nothing here is an official judgement, a probability,
   the macro gate or a score, and nothing is recomputed. The same for every scope and company (macro is market-wide). The
   warning lights and 내 판단 are not connected yet and the card says so. */
const MACRO_PAGE=10;
function macroBasis(){
 if(MACRO.state==='ready')return MACRO.payload.generated_at?'생성 '+utc(MACRO.payload.generated_at.replace('Z','+00:00')):'생성 시각 없음';
 return MACRO.state==='failed'?'읽지 못함':'읽는 중';
}
function askMacro(){
 if(MACRO.state!=='idle')return;
 MACRO={state:'loading',reason:null,payload:null};
 const done=(r)=>{MACRO=r&&r.ok?{state:'ready',reason:null,payload:r.payload}:{state:'failed',reason:r&&r.reason?r.reason:'MACRO_UNAVAILABLE',payload:null};if(V.tab==='macro')render();};
 S.live.loadMacro({MacroEvidence:W.MacroEvidence,fetch:W.fetch.bind(W)}).then(done,()=>done(null));
}
function macroCard(){
 const box=(...kids)=>card('macro',{label:'매크로'},head('매크로 · 근거선'),...kids);
 if(MACRO.state==='idle'||MACRO.state==='loading')return box(h('p',{class:'pending',role:'status',dataset:{macroLoading:''}},'매크로 근거를 읽는 중입니다'));
 if(MACRO.state==='failed')return box(h('p',{class:'pending',dataset:{macroFailed:MACRO.reason}},'매크로 근거를 읽지 못했습니다 ('+MACRO.reason+')'),
  btn('macro-retry','다시 읽기',()=>{MACRO={state:'idle',reason:null,payload:null};render();}));
 // Nothing collected yet (the file is readable, its state is NOT_AVAILABLE): the family counts and the event count are
 // unknown, never 0 (seen on the published site 12/5; the same rule as 뉴스·공시).
 if(MACRO.payload.state==='NOT_AVAILABLE')return box(h('p',{class:'reason',dataset:{macroScope:''}},(MACRO.payload.labels.scope||'탐색 화면 전용')+' · 규칙 '+(MACRO.payload.labels.rule||'v0 · 미검증')),
  h('p',{class:'pending',dataset:{macroNone:''}},'근거 지표가 아직 수집되지 않았습니다 · 계열 요약과 사건 건수를 확인할 수 없습니다'));
 const E=W.MacroEvidence,p=MACRO.payload,cycle=V.macroCycle,ind=new Map(p.indicators.map(i=>[i.id,i]));
 const inCycle=p.indicators.filter(i=>i.cycles.includes(cycle)),sum=E.summary(p,cycle);
 // A family is shown by the names of its published indicators in this cycle (the file's own names; no name is made here).
 const fam=(codes)=>codes.length?codes.map(f=>inCycle.filter(i=>i.family===f).map(i=>i.name).join(' · ')||f).join(' / '):'없음';
 const side=(k,label,codes)=>h('div',{class:'sc-macro-side',dataset:{macroSide:k,count:String(codes.length)}},h('b',null,label+' '+codes.length),h('p',null,fam(codes)));
 const list=E.events({cycle},p),shown=list.slice(0,V.macroMore);
 const row=(e)=>{const i=ind.get(e.indicator),edge=i&&i.edges[e.direction]?i.edges[e.direction]:null;
  // 경고/개선 is the file's own candidate of that edge, never read off the direction (a fall can be the improving side).
  // A revision that removed a condition carries the OLD direction (#678 review): it is shown as cleared, never as that
  // direction's warning or improvement; a condition met by a revision says so (the reader's own eventLabel wording).
  const cleared=e.kind==='REVISION_CLEARED',cand=!cleared&&edge&&typeof edge.candidate==='string'?edge.candidate:null;
  // A notice the file attaches to this indicator's series (macro-evidence/2, e.g. Census's terms) is shown on its row, verbatim.
  const notes=i&&Array.isArray(i.series)&&Array.isArray(p.attributions)?p.attributions.filter(a=>a&&typeof a.text==='string'&&Array.isArray(a.series)&&a.series.some(x=>i.series.includes(x))):[];
  return h('li',{class:'sc-news-row',dataset:{macroEvent:e.indicator}},
   h('p',{class:'sc-news-meta'},h('span',{class:'sc-badge'+(cand==='WARNING'?' sc-badge-d':''),dataset:{macroCand:cleared?'CLEARED':cand||'NONE'}},cleared?'조건 해제':cand==='WARNING'?'경고 후보':cand==='IMPROVING'?'개선 후보':e.direction==='down'?'하향':'상향'),' ',h('time',null,utc(String(e.at).replace('Z','+00:00'))),
    e.basis==='COLLECTION_TIME'?' · '+(p.labels.collection_time||'수집 시각 기준'):null),
   h('p',{class:'sc-news-title'},i?i.name:e.indicator),
   h('p',{class:'sc-news-sub'},cleared?'수정 발표로 조건 해제: '+(edge?edge.label:e.direction):(e.cause==='REVISION'?'수정 발표로 조건 성립: ':'')+(edge?edge.label+' · '+edge.interpretation+' ('+(p.labels.interpretation||'해석 후보 · 미승인')+')':'방향 '+e.direction),
    typeof e.period==='string'?' · 기준 기간 '+e.period:null),
   ...notes.map(a=>h('p',{class:'sc-news-sub',dataset:{macroAttr:''}},'출처 고지 · ',h('span',{lang:'en'},a.text))));};
 const tabBtn=([c,ko])=>chip('macro-'+c,ko,cycle===c,()=>{V.macroCycle=c;V.macroMore=MACRO_PAGE;render();});
 return box(
  h('p',{class:'reason',dataset:{macroScope:''}},(p.labels.scope||'탐색 화면 전용')+' · 규칙 '+(p.labels.rule||'v0 · 미검증')),
  p.state!=='LIVE'?h('p',{class:'reason',dataset:{macroState:p.state}},p.state==='PARTIAL'?'일부 지표만 수집됨':'수집된 지표 없음'):null,
  h('div',{class:'sc-row',role:'group','aria-label':'순환'},...E.TABS.map(tabBtn)),
  h('div',{class:'sc-macro-sum',dataset:{macroSummary:cycle}},side('warning','경고 쪽 계열',sum.warning),side('improving','개선 쪽 계열',sum.improving),side('mixed','엇갈린 계열',sum.mixed)),
  reason(sum.label),
  h('h3',{class:'sc-fc-title'},'최근 근거 사건 '+list.length+'건'),
  shown.length?h('ol',{class:'sc-news-list',dataset:{macroList:String(list.length)}},...shown.map(row)):h('p',{class:'pending',dataset:{macroEmpty:''}},'이 순환에 기록된 근거 사건이 없습니다'),
  list.length>V.macroMore?btn('macro-more','더 보기 ('+(list.length-V.macroMore)+'건 남음)',()=>{V.macroMore+=MACRO_PAGE;render();}):null,
  h('p',{class:'reason',dataset:{macroNot:''}},pz('시장·신용 경고등과 내 판단 기록은 비공개 구역 단계에서 연결합니다 · ','시장·신용 경고등과 내 판단 기록은 다음 단계에서 연결합니다 · ')+(p.labels.market_price||'가격 기반 근거는 공개하지 않습니다')));
}
/* ---------- 프롬프트 (spec v7 §8, owner 12/5; 7th tab): the frozen prompt library read through the site's own reader
   (IS2.promptsLive: library, check, fillCompany, todayKST; the content and the check rules are that file's, nothing is
   re-written here). Copy-first: the app calls no AI. The user fills a prompt, checks it and copies it into the AI they use;
   the answer is theirs to review, never a system result. Typed values live in this visit's memory only (nothing is stored
   or sent). The current scope picks the default list (a company → company prompts with its name and code filled in). */
const PROMPT_PAGE=12;
const PROMPT_WHY=[['placeholder braces','값에 {{ 또는 }}를 넣지 마세요'],['not an ISO date','YYYY-MM-DD 날짜를 입력하세요'],['lies in the future','기준 날짜는 미래일 수 없습니다'],
 ['strictly before as_of','이전 분석 날짜는 기준 날짜보다 앞서야 합니다'],['not a positive integer','1 이상의 정수를 입력하세요'],['not in SYSTEM_CONTEXT','분석 방식을 고르세요']];
const promptWhy=(s)=>{const hit=PROMPT_WHY.find(([k])=>s.includes(k));return hit?hit[1]:'입력 형식을 확인하세요';};
const promptScope=()=>V.pr.scope!==null?V.pr.scope:V.path.company!==null?'COMPANY':V.path.sector!==null?'INDUSTRY':'';
function promptValues(p){
 const P=W.IS2.promptsLive;
 // One draft per prompt AND company context (#680 review): a draft typed for one company is never shown, checked or copied
 // under another company; without a company the draft is the scope-free one.
 const key=p.prompt_id+'|'+(V.path.company!==null?'c:'+V.path.company:'-');
 if(!V.pr.vals[key]){
  const c=V.path.company!==null?M.byId.get(V.path.company):null,v=Object.create(null);
  // The opened company's name and code as the screen shows them; the user can change both.
  // (the screen's title is 「이름 · 코드」; the prompt gets the name without the repeated code)
  if(c&&typeof P.fillCompany==='function'){const code=codeOf(c),full=String(c.display_name),tail=' · '+code;Object.assign(v,P.fillCompany(p,{name:full.endsWith(tail)&&full.length>tail.length?full.slice(0,-tail.length):full,ticker:code}));}
  if(p.variables.some(x=>x.name==='as_of')&&typeof P.todayKST==='function')v.as_of=P.todayKST(new Date());
  V.pr.vals[key]=v;
 }
 return V.pr.vals[key];
}
function promptCopy(text){
 const done=(ok)=>{V.notice=ok?'복사했습니다 ('+[...text].length+'자) · 쓰는 AI에 붙여 넣으세요':'복사하지 못했습니다 · 아래 미리보기를 길게 눌러 전체를 복사하세요';render();
  if(!ok){const box=root.querySelector('[data-prompt-preview]');if(box){box.focus();box.select();}}};
 try{const c=W.navigator&&W.navigator.clipboard;if(!W.isSecureContext||!c||typeof c.writeText!=='function'){done(false);return;}
  Promise.resolve(c.writeText(text)).then(()=>done(true),()=>done(false));}catch(_){done(false);}
}
/* Copy guard (spec §5.8, #680 review): text that looks like personal data (holdings, account details, keys) is copied only
   after an explicit confirmation of that exact text. The detector is the site reader's own findPrivate (the old prompt
   screen's rule); when the reader does not offer it, every copy needs the confirmation (fail closed), so typed values never
   leave unchecked. Any change of the text asks again (the confirmation is kept for one exact text only). */
function promptGuard(p,vals,r,label){
 if(!r.ready)return[btn('pr-copy','복사',()=>{},{disabled:true,title:'필수 입력과 형식을 먼저 맞추세요'})];
 const P=W.IS2.promptsLive,has=typeof P.findPrivate==='function';
 let found=null;
 if(has){try{found=P.findPrivate(p.variables.map(v=>({label:label(v.name),text:vals[v.name]===undefined?'':String(vals[v.name])})));}catch(_){found=null;}}
 const known=Array.isArray(found),need=!known||found.length>0,okNow=!need||V.pr.confirmed===r.text;
 const lines=known?[...new Set(found.map(f=>f.label+': '+f.what))]:[];
 return[
  need?h('div',{class:'sc-pr-guard',dataset:{promptGuard:known?'found':'unchecked',count:String(lines.length)}},
   h('p',{class:'sc-pr-guard-title'},known?'개인 자료로 보이는 내용이 있습니다':'개인 자료 검사를 할 수 없어 복사 전에 확인이 필요합니다'),
   lines.length?h('ul',null,...lines.map(x=>h('li',null,x))):null,
   h('label',{class:'sc-check sc-pr-confirm'},h('input',{type:'checkbox',checked:okNow,dataset:{k:'pr-confirm'},onchange:e=>{V.pr.confirmed=e.target.checked?r.text:null;render();}}),
    '이 글을 외부 AI에 붙여 넣는다는 것을 확인했습니다 (보유·계좌·열쇠 값이 없는지 봤습니다)')):null,
  btn('pr-copy','복사',()=>{if(!need||V.pr.confirmed===r.text)promptCopy(r.text);},okNow?{}:{disabled:true,title:'위 확인을 먼저 해 주세요'})];
}
function promptDetail(lib,p){
 const P=W.IS2.promptsLive,G=lib.meta.guides,vals=promptValues(p),dom=new Map(P.DOMAINS||[]);
 const field=(v)=>{
  const g=G[v.name]||{label:v.name,description:'',placeholder:'',source:''},id='sc-pr-'+v.name,set=(e)=>{vals[v.name]=e.target.value;if(V.pr.checked){V.pr.checked=false;render();}};
  const common={id,dataset:{k:'pr-f-'+v.name,promptField:v.name},oninput:set,'aria-describedby':id+'-d'};
  const input=v.kind==='INPUT_MODE'?h('select',{...common,onchange:set},h('option',{value:''},'고르기'),...['SYSTEM_CONTEXT','STANDALONE'].map(m=>h('option',{value:m,selected:vals[v.name]===m},m==='SYSTEM_CONTEXT'?'시스템 결과 읽기':'자료 직접 제공')))
   :v.kind==='TEXT'&&!/company|ticker|market|period|horizon/.test(v.name)?h('textarea',{...common,rows:3,placeholder:g.placeholder},vals[v.name]||'')
   :h('input',{...common,type:'text',inputmode:v.kind==='POSITIVE_INT'?'numeric':'text',autocomplete:'off',placeholder:g.placeholder,value:vals[v.name]||''});
  return h('div',{class:'sc-pr-field',dataset:{promptRow:v.name}},h('label',{for:id},g.label,' ',h('small',null,v.required?'필수':'선택'),v.owner?h('small',{class:'sc-pr-owner'},' · 앱 결과에서 복사'):null),
   input,h('p',{class:'reason',id:id+'-d'},g.description+(v.owner&&g.source?' · '+g.source:'')));
 };
 let result=null;
 if(V.pr.checked){
  const r=P.check(p,vals,{nowIso:new Date().toISOString(),notProvided:lib.meta.not_provided||'NOT_PROVIDED'}),label=(n)=>(G[n]&&G[n].label)||n;
  const problems=[...r.missing.map(n=>label(n)+': 필수 입력입니다'),...r.invalid.map(s=>label(s.split(':')[0])+': '+promptWhy(s))];
  result=h('div',{class:'sc-pr-result',dataset:{promptResult:r.ready?'ready':'blocked'}},
   problems.length?h('ul',{class:'sc-news-warn',dataset:{promptProblems:String(problems.length)}},...problems.map(x=>h('li',null,x))):h('p',{class:'reason',dataset:{promptReady:''}},'채우기 완료 · '+[...r.text].length+'자'),
   h('textarea',{class:'sc-pr-preview',readonly:true,rows:10,'aria-label':'미리보기',dataset:{promptPreview:'',k:'pr-preview'}},r.text),
   ...promptGuard(p,vals,r,label));
 }
 return[btn('pr-back','← 목록',()=>{V.pr.open=null;V.pr.checked=false;render();}),
  h('h3',{class:'sc-fc-title',dataset:{promptOpen:p.prompt_id}},p.title),h('p',{class:'reason'},p.prompt_code+' · '+(dom.get(p.domain)||p.domain)),
  h('div',{class:'sc-pr-fields'},...p.variables.map(field)),
  btn('pr-check','확인하고 미리보기',()=>{V.pr.checked=true;render();},{class:'btn solid sc-btn'}),result];
}
function promptCard(){
 const lib=promptLib(),box=(...kids)=>card('prompts',{label:'프롬프트'},head('프롬프트 · '+ST.title(M,V.path)),...kids);
 if(!lib)return box(h('p',{class:'pending',dataset:{promptFailed:''}},'프롬프트 고정본을 읽지 못했습니다'));
 const P=W.IS2.promptsLive,note=reason('질문을 채워 복사한 뒤 쓰는 AI에 붙여 넣습니다 · 앱은 AI를 부르지 않습니다 · 답은 시스템 결과가 아닙니다');
 const open=V.pr.open!==null?lib.byId.get(V.pr.open):null;
 if(open)return box(note,...promptDetail(lib,open));
 // 묶음 (시안 v47 「묶음 · 순서대로 이어 묻는 질문 세트」): the frozen library's own bundles, each a fixed order of questions.
 // Picking one lists exactly those questions in that order, numbered; the other filters step aside while it is on.
 const bundles=Array.isArray(lib.bundles)?lib.bundles:[],bundle=bundles.find(b=>String(b.number)===V.pr.bundle)||null;
 const scope=bundle?'':promptScope(),f={kw:bundle?'':V.pr.keyword||'',domain:bundle?'':V.pr.domain,role:'',scope,starter:bundle?false:V.pr.starter,bundle:bundle?String(bundle.number):''};
 const list=typeof P.filter==='function'?P.filter(lib,f):lib.prompts.filter(p=>(!f.domain||p.domain===f.domain)&&(!f.scope||p.scopes.includes(f.scope))&&(!f.starter||lib.starters.includes(p.prompt_id)));
 const keywords=f.kw.toLowerCase().trim().split(/\s+/).filter(Boolean);
 const priority=p=>keywords.every(k=>(p.prompt_code+' '+p.title).toLowerCase().includes(k))?0:1;
 if(keywords.length)list.sort((a,b)=>priority(a)-priority(b));
 const pick=(k,label,on,fn)=>chip(k,label,on,()=>{fn();V.pr.more=PROMPT_PAGE;render();}),dom=new Map(P.DOMAINS||[]);
 const code=(id)=>{const q=lib.byId.get(id);return q?q.prompt_code:id;};
 const sets=bundles.length?h('div',{class:'sc-pr-sets',dataset:{promptSets:''}},h('p',{class:'sc-pr-sets-h'},h('b',null,'묶음'),' · 순서대로 이어 묻는 질문 세트'),
  h('ul',{class:'sc-pr-setlist'},...bundles.map(b=>h('li',null,h('button',{type:'button',class:'sc-pr-set'+(bundle===b?' on':''),'aria-pressed':String(bundle===b),dataset:{k:'pr-b-'+b.number,promptSet:String(b.number)},
   onclick:()=>{V.pr.bundle=bundle===b?'':String(b.number);V.pr.more=PROMPT_PAGE;render();}},h('b',null,b.name),h('small',null,b.prompt_ids.map(code).join(' → '))))))):null;
 const item=(p,i,seq)=>h('li',null,h('button',{type:'button',class:'sc-pr-item',dataset:{k:'pr-open-'+p.prompt_id,prompt:p.prompt_id},onclick:()=>{V.pr.open=p.prompt_id;V.pr.checked=false;render();}},
  h('b',null,seq?h('span',{class:'sc-pr-no',dataset:{promptNo:String(i+1)}},(i+1)+'. '):null,p.title),h('small',null,p.prompt_code+' · '+(dom.get(p.domain)||p.domain)+(lib.starters.includes(p.prompt_id)?' · 바로 쓰기':''))));
 if(bundle)return box(note,sets,
  h('p',{class:'reason',dataset:{promptCount:String(list.length),promptBundleOn:String(bundle.number)}},'묶음 「'+bundle.name+'」 · '+list.length+'개를 이 순서대로 · 묶음을 한 번 더 누르면 전체 목록으로 돌아갑니다'),
  h('ol',{class:'sc-pr-list sc-pr-seq',dataset:{promptList:''}},...list.map((p,i)=>item(p,i,true))));
 const query=h('input',{class:'sc-pr-query',type:'search',autocomplete:'off',maxlength:90,value:f.kw,placeholder:'제목·코드·키워드 검색','aria-label':'질문 검색',dataset:{k:'pr-search'},
  oninput:e=>{V.pr.keyword=e.target.value;V.pr.more=PROMPT_PAGE;
   const results=root.querySelector('.sc-pr-results');
   if(results)results.replaceWith(promptCard().querySelector('.sc-pr-results'));
  }});
 const recommended=list.filter(p=>lib.starters.includes(p.prompt_id)).slice(0,3);
 const quick=!f.starter&&!keywords.length&&recommended.length?h('details',{class:'sc-more-item'},
  h('summary',null,'추천 질문 '+recommended.length+'개'),
  h('ol',{class:'sc-pr-list'},...recommended.map((p,i)=>h('li',null,btn('pr-recommend-'+i,p.title,()=>{
   V.pr.open=p.prompt_id;V.pr.checked=false;render();
  },{class:'sc-pr-item'}))))):null;
 return box(note,query,
  h('div',{class:'sc-row',role:'group','aria-label':'대상'},pick('pr-s-all','전체',scope==='',()=>{V.pr.scope='';}),...(P.SCOPES||[]).map(([id,ko])=>pick('pr-s-'+id,ko,scope===id,()=>{V.pr.scope=scope===id?'':id;}))),
  h('div',{class:'sc-row',role:'group','aria-label':'분야'},pick('pr-d-all','모든 분야',V.pr.domain==='',()=>{V.pr.domain='';}),...(P.DOMAINS||[]).map(([id,ko])=>pick('pr-d-'+id,ko,V.pr.domain===id,()=>{V.pr.domain=V.pr.domain===id?'':id;})),
   pick('pr-starter','바로 쓰기 '+lib.starters.length,V.pr.starter,()=>{V.pr.starter=!V.pr.starter;})),
  h('div',{class:'sc-pr-results'},quick,h('p',{class:'reason',role:'status',dataset:{promptCount:String(list.length)}},lib.prompts.length+'개 중 '+list.length+'개'),
  list.length?h('ol',{class:'sc-pr-list',dataset:{promptList:''}},...list.slice(0,V.pr.more).map((p,i)=>item(p,i,false))):h('p',{class:'pending',dataset:{promptEmpty:''}},'이 조건에 맞는 프롬프트가 없습니다'),
  list.length>V.pr.more?btn('pr-more','더 보기 ('+(list.length-V.pr.more)+'개 남음)',()=>{V.pr.more+=PROMPT_PAGE;render();}):null),sets);
}
// 이 기업으로 질문 만들기 (시안 v47 askCard): the frozen library's bundles that hold company questions, each opening the 프롬프트
// tab on that bundle in order; the full list for this company stays one tap away.
// Each way in from the card starts clean: the count on the button is what opens (no 분야 or 바로 쓰기 filter left from an earlier
// visit to the 프롬프트 tab, no bundle, the first page).
function askReset(){V.pr.keyword='';V.pr.scope=null;V.pr.open=null;V.pr.bundle='';V.pr.domain='';V.pr.starter=false;V.pr.more=PROMPT_PAGE;}
function askCard(company){
 const lib=promptLib(),n=lib?lib.prompts.filter(p=>p.scopes.includes('COMPANY')).length:0;
 const mine=lib&&Array.isArray(lib.bundles)?lib.bundles.filter(b=>b.prompt_ids.some(id=>{const q=lib.byId.get(id);return q&&q.scopes.includes('COMPANY');})):[];
 const code=(id)=>{const q=lib.byId.get(id);return q?q.prompt_code:id;};
 return card('ask',{label:'이 기업으로 질문 만들기'},head('이 기업으로 질문 만들기',h('span',{class:'sub'},'기업과 기준일이 채워진 프롬프트')),
  mine.length?h('ul',{class:'sc-pr-setlist sc-ask-sets',dataset:{askSets:String(mine.length)}},...mine.map(b=>h('li',null,h('button',{type:'button',class:'sc-pr-set',dataset:{k:'ask-b-'+b.number,askSet:String(b.number)},
   onclick:()=>{askReset();V.pr.bundle=String(b.number);tab('prompts');}},h('b',null,b.name),h('small',null,b.prompt_ids.map(code).join(' → ')))))):null,
  btn('ask-open',lib?'→ 이 기업 질문 전체 ('+n+'개)':'→ 프롬프트 탭',()=>{askReset();tab('prompts');},{class:'sc-go'}),
  reason('묶음은 순서대로 이어 묻는 질문 세트입니다 · 쓰는 AI에 붙여 넣습니다 · 앱은 AI를 부르지 않습니다'));
}
// Session-only allocation worksheet. No inferred holdings, prices, FX or external writes.
// Weights are integer hundredths of a percentage point. Scores come from the signed-in edition.
// Explicitly selected personal fields only. Never serialize the screen, a data pack or a valuation model.
function personalFile70(kind,id,read,preview,apply){
 if(!privOnly()||!M.live||!privSignedIn())return null;
 const owner=PV,sig=AUTH.sig,edition=M;
 const status=ram(''),slot=h('div',{class:'sc-row'}),weights=kind==='allocation';
 const name=weights?'비중':'판단 기록';
 let pending=null,request=0;
 const same=()=>box.isConnected&&M===edition&&PV===owner&&sig!==null&&sig===sigNow()&&AUTH.mode==='live'&&privSignedIn()&&V.path.company===id;
 const file=h('input',{type:'file',accept:'.txt,text/plain','aria-label':name+' 파일 선택',dataset:{k:kind+'-read'}});
 const schema='personal-'+kind+'/1',maxBytes=1024*1024;
 const subject=weights?null:id;
 const say=t=>{status.textContent=t;};
 function save(e){
  if(!same())return;
  try{
   W.IS2.action.run(e,'WRITE',()=>{
    const rows=read();
    if(!weights&&rows.length&&!noteRows70(rows)){say('저장할 수 없습니다. 기록 수(최대 500개)와 입력한 PER을 확인하세요.');return;}
    if(!rows.length){say('저장할 '+name+'이 없습니다. 먼저 입력을 반영하세요.');return;}
    const blob=new Blob([JSON.stringify({schema,subject,rows})],{type:'text/plain'});
    if(blob.size>maxBytes){say('파일이 1MB를 넘어 저장할 수 없습니다.');return;}
    const url=URL.createObjectURL(blob);
    try{const link=h('a',{href:url,download:'investment-'+kind+'.txt'});link.click();say('파일 저장을 요청했습니다. 다운로드 목록을 확인하세요.');}
    finally{W.setTimeout(()=>URL.revokeObjectURL(url),15000);}
   });
  }catch(_){say('파일 저장을 시작할 수 없습니다. 브라우저 설정을 확인하세요.');}
 }
 file.onchange=async()=>{
  const f=file.files?.[0],seq=++request;
  pending=null;slot.replaceChildren();file.value='';
  if(!f||!same())return;
  say('파일 확인 중');
  try{
   if(f.size>maxBytes||!f.size)throw Error();
   const doc=JSON.parse(await f.text());
   if(seq!==request||!same())return;
   if(!doc||doc.schema!==schema||doc.subject!==subject||Object.keys(doc).length!==3||!Array.isArray(doc.rows)||!doc.rows.length)throw Error();
   const parsed=preview(doc.rows);
   if(!parsed)throw Error();
   pending=parsed;
   say(name+' '+doc.rows.length+'건 확인 · '+(weights?'기존 입력을 유지하고 겹치지 않는 종목만 추가합니다.':'현재 입력은 그대로 두고 이력에 추가합니다.'));
   slot.replaceChildren(btn(kind+'-import','확인 후 추가',e=>{
    if(!e.isTrusted||!same()||!pending)return;
    const next=pending;pending=null;slot.replaceChildren();say(apply(next));
   }),btn(kind+'-cancel','취소',()=>{pending=null;slot.replaceChildren();say('가져오기를 취소했습니다.');}));
  }catch(_){if(seq===request&&same())say('가져올 수 없습니다. 파일 종류·종목·항목과 1MB 제한을 확인하세요.');}
 };
 const box=h('details',{class:'sc-file70'},h('summary',{dataset:{k:kind+'-files'}},name+' 파일 저장·불러오기'),
  reason((weights?'직접 입력한 종목 코드와 비중만':'기록한 종목 코드, 메모, 목표, 직접 입력한 주당 가치와 PER만')+' 텍스트 파일(.txt)으로 저장합니다. 공용 기기에서는 저장하지 마세요. 비공개 시세·계정 정보는 메모에 적지 마세요.'),
  btn(kind+'-export',name+' 파일 저장',save),h('label',null,'이 기기에서 불러오기',file),h('div',{role:'status'},status),slot);
 return box;
}
function noteRows70(rows){
 const keys=['at','note','business','tech','why','target','fair','per'];
 if(rows.length>500||!rows.every(v=>v&&Object.keys(v).length===keys.length&&keys.every(k=>typeof v[k]==='string'&&v[k].length<=400)&&
  v.at.length>0&&v.at.length<=64&&(!v.target||/^\d{1,2}(?:\.\d)?$/.test(v.target))&&
  (!v.fair||(/^\d{1,9}(?:\.\d{1,2})?$/.test(v.fair)&&Number(v.fair)>=.1))&&(!v.per||/^\d{1,12}(?:\.\d+)?$/.test(v.per)&&v.per.length<=15)))return null;
 return rows.map(({at,...v})=>({at,values:{...v,model:'dcf',assume:{},source:'개인 파일에서 불러옴'}}));
}
function pfDraft70(){
 const id=V.path.company,selected=id&&M.byId.get(id);
 const draft=PV.pf70||(PV.pf70={weights:new Map(),code:'',weight:'',message:'',owner:null});
 const weights=draft.weights;
 if(draft.owner!==id){
  draft.owner=id;draft.code=selected?codeOf(selected):'';
  draft.weight=weights.has(id)?String(weights.get(id)/100):'';draft.message='';
 }
 const pct=n=>(n/100).toFixed(2).replace(/\.?0+$/,'')+'%';
 const all=[...weights].map(([key,w])=>({r:M.byId.get(key),w})).filter(x=>x.r).sort((a,b)=>b.w-a.w);
 const sum=xs=>xs.reduce((n,x)=>n+x.w,0),total=sum(all);
 const status=ram(draft.message),choices=h('div',{class:'sc-row'});
 const field=(key,name,label)=>{const f=h('input',{type:'text',inputmode:key==='code'?'text':'decimal',autocomplete:'off',
  maxlength:'80',dataset:{k:'pf-'+key},'aria-label':name,placeholder:label});
  f.value=draft[key];return f;};
 const code=field('code','기업명 또는 코드','기업명·코드'),weight=field('weight','가정 비중 (%)','0.01 ~ 100');
 const say=text=>{draft.message=text;status.textContent=text;};
 function edit(r){
  code.value=draft.code=codeOf(r);
  weight.value=draft.weight=weights.has(r.company_id)?String(weights.get(r.company_id)/100):'';
  choices.replaceChildren();say(r.display_name+' · '+(weights.has(r.company_id)?'비중 수정':'신규 추가'));weight.focus();
 }
 code.oninput=()=>{
  draft.code=code.value;draft.weight=weight.value='';say('');
  const hits=searchHits(draft.code)||[];
  choices.replaceChildren(...hits.slice(0,4).map((r,i)=>btn('pf-pick-'+i,ram(codeOf(r)+' · '+shortName(r)),()=>edit(r))));
 };
 weight.oninput=()=>{draft.weight=weight.value;say('');};
 function applyWeight(){
  const q=code.value.trim().toLowerCase(),byCode=M.rows.filter(r=>codeOf(r).toLowerCase()===q);
  const matched=byCode.length?byCode:M.rows.filter(r=>String(r.display_name).toLowerCase()===q||shortName(r).toLowerCase()===q);
  if(!q||matched.length!==1){say('목록에서 기업을 선택하거나 정확한 코드를 입력하세요.');return;}
  const r=matched[0],key=r.company_id,raw=weight.value.trim().replace(',','.'),w=Math.round(Number(raw)*100);
  if(!/^\d{1,3}(?:\.\d{1,2})?$/.test(raw)||w<1||w>10000){say('0.01~100% 사이로 소수점 두 자리까지 입력하세요.');return;}
  const limit=10000-total+(weights.get(key)||0);
  if(w>limit){say('전체 비중은 100%까지입니다. 이 종목은 최대 '+pct(limit)+'까지 가능합니다.');return;}
  weights.set(key,w);draft.code=draft.weight='';draft.message=codeOf(r)+' · '+pct(w)+' 반영';render();
 }
 weight.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();applyWeight();}};
 const editor=h('div',{class:'sc-value-box'},
  h('div',{class:'sc-value-inputs'},h('label',null,'기업명·코드',code),h('label',null,'가정 비중 (%)',weight)),
  choices,btn('pf-apply','추가 · 수정',applyWeight),h('div',{role:'status'},status));
 const keys=['total','q','g','v'];
 const line=(label,value)=>h('div',{class:'sc-pf-source'},h('dt',null,ram(label)),h('dd',null,ram(value)));
 const sc=scope(),members=new Set(rowsOf(sc).map(r=>r.company_id));
 const inside=all.filter(({r})=>selected?r.company_id===id:members.has(r.company_id));
 const canNarrow=!!selected||sc.kind!=='market',narrow=canNarrow&&!!draft.narrow;
 const shown=narrow?inside:all,shownTotal=sum(shown),highest=shown[0]?.w||1;
 const pick=(key,label,v)=>chip(key,label,narrow===v,()=>{draft.narrow=v;render();});
 const stats=keys.map(key=>{
  const valid=shown.filter(({r})=>r[key]!=null&&r[key]!==''&&Number.isFinite(Number(r[key]))),base=sum(valid);
  return {value:base?fx(valid.reduce((v,x)=>v+Number(x.r[key])*x.w,0)/base,1):'—',base};
 });
 const scoreTable=h('table',{class:'sc-stats'},
  h('thead',null,h('tr',null,...['점수','종합','Q','G','V'].map(x=>h('th',{scope:'col'},x)))),
  h('tbody',null,h('tr',null,h('th',{scope:'row'},'가중평균'),...stats.map(x=>h('td',null,ram(x.value)))),
   h('tr',null,h('th',{scope:'row'},'반영 비중'),...stats.map(x=>h('td',null,ram(pct(x.base)))))));
 const meter=(w,max)=>h('span',{class:'sc-weight-track','aria-hidden':'true'},h('i',{style:{width:(100*w/max)+'%'}}));
 const split=(key,groups,label)=>{
  const pieces=new Map();
  for(const {r,w} of shown){const k=r[key];pieces.set(k,(pieces.get(k)||0)+w);}
  return h('details',null,h('summary',null,label+'별 비중 · '+pieces.size+'개'),
   ...[...pieces].sort((a,b)=>b[1]-a[1]).map(([k,w])=>h('div',{class:'sc-weight-line'},ram(groups.get(k)?.name||'분류 미제공'),meter(w,10000),ram(pct(w)))));
 };
 const rows=shown.map(({r,w},i)=>h('tr',null,
  h('th',{scope:'row'},btn('pf-home-'+i,ram(codeOf(r)),()=>{V.tab='leaderboard';openCompany(r.company_id);})),
  h('td',null,ram(pct(w)),meter(w,highest)),...keys.map(k=>h('td',null,ram(r[k]==null||r[k]===''?'—':num(r[k])??'—')))));
 const list=shown.map(({r,w},i)=>h('li',null,
  h('strong',null,ram(shortName(r)+'　'+pct(w))),
  h('div',{class:'sc-row'},btn('pf-edit-'+i,'수정',()=>edit(r)),btn('pf-remove-'+i,'제거',()=>{
   weights.delete(r.company_id);draft.message=codeOf(r)+' 제거';draft.weight=draft.code='';render();
  }))));
 function parseWeights(rows){
  if(rows.length>M.rows.length)return null;
  const map=new Map();let subtotal=0;
  for(const row of rows){
   if(!Array.isArray(row)||row.length!==2||!M.byId.has(row[0])||map.has(row[0])||!Number.isInteger(row[1])||row[1]<1)return null;
   map.set(row[0],row[1]);subtotal+=row[1];
  }
  return subtotal<=10000?map:null;
 }
 function addWeights(map){
  const incoming=[...map].filter(([key])=>!weights.has(key));
  if(!incoming.length)return '이미 입력한 종목입니다. 기존 비중은 유지했습니다.';
  if(total+incoming.reduce((a,[,v])=>a+v,0)>10000)return '전체 비중이 100%를 넘어 가져오지 않았습니다.';
  for(const [key,v] of incoming)weights.set(key,v);
  draft.message=incoming.length+'종목 추가 · 기존 비중 유지';draft.narrow=false;render();
  return draft.message;
 }
 const metric=(label,value)=>h('div',null,h('small',null,label),h('b',null,ram(value)));
 return h('div',{class:'sc-weights70'},h('h3',null,'내 포트폴리오 · 직접 입력'),
  reason('계정 장부와 분리된 개인 가정입니다. 다시 읽기·새로고침·로그아웃 전에 파일로 저장하세요.'),
  canNarrow?h('div',{class:'sc-row'},pick('pf-all','전체',false),pick('pf-scope',selected?codeOf(selected):'현재 범위',true)):null,
  h('div',{class:'sc-pf-stats70'},metric('입력 종목',shown.length+'개'),metric('전체 대비',pct(shownTotal)),
   metric(shown.length>=3?'상위 3종목':'최대 종목',shown.length?pct(sum(shown.slice(0,shown.length>=3?3:1))):'—')),
  shown.length?[split('sector_id',M.sectors,'섹터'),split('industry_id',M.industries,'산업'),
   h('div',{class:'scroll'},scoreTable),reason('공통 점수 · '+M.population.evaluation_day+' · 점수가 있는 종목의 비중 합으로 나눕니다.'),
   h('div',{class:'scroll sc-pf-table70',tabindex:'0',role:'region','aria-label':'종목별 비중과 점수'},
    h('table',{class:'sc-stats'},h('thead',null,h('tr',null,...['기업','비중','종합','Q','G','V'].map(k=>h('th',{scope:'col'},k)))),h('tbody',null,...rows))),
   reason('기업 코드를 누르면 기업 홈으로 이동합니다. 종목 막대는 목록 내 최대 비중이 기준입니다.')]:reason(narrow?'선택한 범위에 입력한 종목이 없습니다.':'기업과 비중을 입력하면 점수와 집중도가 표시됩니다.'),
  h('dl',null,line('전체 미배정',pct(10000-total))),editor,
  personalFile70('allocation',id,()=>[...weights],parseWeights,addWeights),
  h('ul',{class:'sc-fin-guide'},...list));
}
function portfolioReadiness(){
 const P=privSignedIn();
 const sources=[['holdings','계정 장부'],['quotes','평가용 종가'],['operating_pack','공식 평가판'],['peer_comparisons','비교 자료']];
 const rows=sources.map(([id,label])=>{
  const state=PV.results[id]?.state;
  const value=P&&['AVAILABLE','STALE'].includes(state)?privSection(P,id,'').value:null;
  const status=state==='FAILED'?'조회 실패':state==='STALE'?'갱신 지연':state==='AVAILABLE'?(value==null?'자료 미제공':'수신 완료'):state==='LOADING'?'읽는 중':'확인 필요';
  return h('div',{class:'sc-pf-source'},h('dt',null,label),h('dd',null,status));
 });
 return card('portfolio',{label:'포트폴리오'},privHead('포트폴리오','소유자 전용'),
  pfDraft70(),h('p',{class:'pending'},'계정 평가 비중은 산출 전입니다 · 보유가 없다는 뜻이 아닙니다'),h('details',null,h('summary',null,'계정 장부 연결 상태'),h('dl',{class:'sc-pf-sources'},...rows),reason('종목 식별과 통화 환산이 검증되기 전에는 계정 비중과 가중 점수를 표시하지 않습니다.')));
}
function placeholder(tabId){
 if(tabId==='portfolio'&&M.live&&privOnly()&&privSignedIn())return portfolioReadiness();
 const t=ST.TABS.find(x=>x.id===tabId);
 const line=tabId==='technical'?pz('기술적 분석은 비공개 구역 전용입니다 (가격에서 나온 값).','기술적 분석은 로그인 뒤 비공개 자료에서 봅니다 (가격에서 나온 값).'):M.live&&privOnly()?'준비 중 · 보유와 비중은 아직 연결 전입니다 · 보유가 없다는 뜻이 아닙니다':'0단계 뼈대에는 이 탭의 내용이 없습니다 · 준비 중';
 return card('placeholder',{label:t.ko},head(t.ko+' · '+ST.title(M,V.path)),h('p',{class:'pending',dataset:{notReady:''}},line));
}
/* ---------- 비공개 구역 (private hookup, docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md) ----------
   One reader, view.private.read(section): the published part IS2ScopeParts.privateHookup over one supplier, chosen here and
   nowhere else (contract §9). The supplier is the owner-private reader (IS2.kisPrivate) with the client the part's ownerClient
   makes from the site's app-config.js (loaded by name; this bundle names no host and sends nothing itself). Without that
   configuration there is no client and every section reads LOCKED · SUPPLIER_NOT_CONFIGURED. With it, nothing is requested
   until a click: view.private.connect() (called from a click only) loads Google's sign-in style and script on the first click,
   as the old screen's 「구글 로그인 준비」 does, and opens the sign-in on the next; it never signs in on its own. Before a
   sign-in the client sends nothing (AUTH_REQUIRED). Values stay in RAM: nothing
   private goes into a data attribute, storage, the address or a log; a private value is drawn only as the text of a
   [data-ram-price] element. */
let PRIV=null,PV={asked:false,results:Object.create(null),login:null,gate:null};
// One company's daily bars (hookup section company_prices), read once per company and session; kept in RAM only and dropped
// with everything else when the session gate changes (privReset).
let PRICES=Object.create(null),PRICE_VISIT=0,PRICE_AT=null;
// One company's stat radar (the radar part over the hookup's stat_radar section), kept in RAM under the state the section
// had when it was read; dropped with everything else when the session gate changes.
let RADAR=Object.create(null);
// Where the session stands now, by the hookup's own answer (peek judges the supplier and the session before anything kept):
// locked, signed out, or signed in. What the screen keeps belongs to the gate it was asked under.
function privGate(P){let k=null;try{k=P.peek('operating_pack');}catch(_){return'IN';}return!k?'IN':k.state==='LOCKED'?'LOCKED':k.state==='NOT_SIGNED_IN'?'OUT':'IN';}
function privateView(){
 if(PRIV)return PRIV;
 const HK=W.IS2ScopeParts&&W.IS2ScopeParts.privateHookup;
 if(!HK||typeof HK.createHookup!=='function'||typeof HK.kisSupplier!=='function')return null;
 const K=W.IS2&&W.IS2.kisPrivate?W.IS2.kisPrivate:null;
 let supplier=null,client=null;
 try{client=typeof HK.ownerClient==='function'?HK.ownerClient({win:W,kisPrivate:K,config:W.InvestmentAppConfig}):null;}catch(_){client=null;}
 try{supplier=HK.kisSupplier({kisPrivate:K,client});}catch(_){supplier=null;}
 try{PRIV=HK.createHookup({supplier});}catch(_){PRIV=null;}
 return PRIV;
}
// Each section is read once per sign-in session; the answers are kept here so that a failure (which the hookup does not keep)
// is not asked again on every draw. 다시 읽기, sign-in and sign-out start over.
const PRIV_SECTIONS=[['operating_pack','운영 기업 묶음'],['market_snapshot','주식시장 위치 · 순환매'],['valuation_rows','개인 V · 배수'],['stat_radar','스탯 레이더'],
 ['peer_comparisons','포트폴리오 비교'],['quotes','보유 평가용 종가'],['technical_indicators','일일 기술 지표'],['pattern_rows','패턴 판정 표'],['holdings','보유 장부']];
function askPrivate(){
 const P=privateView();if(!P||PV.asked)return;
 PV.asked=true;PV.gate=privGate(P);const mine=PV;
 for(const[id]of PRIV_SECTIONS){
  mine.results[id]={state:'LOADING',reason:null,asOf:null};
  Promise.resolve().then(()=>P.read(id)).then(r=>({state:r.state,reason:r.reason,asOf:r.asOf}),()=>({state:'FAILED',reason:'PRIVATE_READ_FAILED',asOf:null}))
   .then(r=>{if(PV!==mine)return;mine.results[id]=r;if(V.zone==='private')render();});
 }
}
const privReset=(login=null)=>{PV={asked:false,results:Object.create(null),login,gate:null};PRICES=Object.create(null);RADAR=Object.create(null);};
const PRIV_WHY={PUBLIC_AUDIENCE:'공개 화면',SUPPLIER_NOT_CONFIGURED:'로그인 연결 전 · 비공개 서버 설정을 읽지 못했습니다',READER_PENDING:'판독기 준비 전',PUBLIC_SUPPLIER_NOT_APPROVED:'공개 가격 공급처 승인 전',
 AUTH_REQUIRED:'로그인이 필요합니다',AUTH_FORBIDDEN:'이 계정은 볼 수 없습니다',LOGIN_CANCELED:'로그인을 취소했습니다',LOGIN_REFUSED:'로그인이 거부됐습니다',LOGIN_UNAVAILABLE:'로그인을 쓸 수 없습니다',LOGIN_READY:'로그인 준비가 끝났습니다 · 로그인을 한 번 더 누르세요',
 NOT_PUBLISHED:'아직 게시 전',ROUTE_NOT_FOUND:'서버 경로 준비 전',SECTION_INVALID:'형식이 맞지 않아 받지 않았습니다',CANCELED:'읽기가 중단됐습니다',RATE_LIMITED:'요청이 많아 잠시 뒤 다시',UPSTREAM_UNAVAILABLE:'서버가 응답하지 않습니다',NETWORK_UNAVAILABLE:'연결할 수 없습니다',
 AUTH_UNAVAILABLE:'로그인을 확인할 수 없습니다',PRIVATE_NOT_READY:'준비 중',PRIVATE_COMPANY_NOT_FOUND:'이 기업은 자료 범위 밖',PRIVATE_ROOT_INVALID:'형식이 맞지 않아 받지 않았습니다',
 PRIVATE_SHARD_INVALID:'형식이 맞지 않아 받지 않았습니다',PRIVATE_ASSET_INVALID:'형식이 맞지 않아 받지 않았습니다',REQUEST_INVALID:'요청 형식이 맞지 않습니다',LIVE_MODEL_INVALID:'형식이 맞지 않아 받지 않았습니다',PRIVATE_READ_FAILED:'읽지 못했습니다'};
// 로그인 ② (login step two, on Main's ① wiring): the two steps of the sign-in said in plain words. These two are progress notes,
// not failures, so they carry no reason code in brackets. The button names what the next press does.
const LOGIN_NOTE={LOGIN_READY:'준비 끝 · 「구글 로그인 창 열기」를 누르면 로그인 창이 열립니다',LOGIN_WORKING:'진행 중 · 구글 로그인 창이 열리면 계정을 고르세요'};
const PRIV_STATE={LOCKED:'잠김',NOT_SIGNED_IN:'로그인 필요',LOADING:'읽는 중',AVAILABLE:'읽음',STALE:'갱신 지연',FAILED:'읽지 못함'};
const privWhy=(code)=>code?(PRIV_WHY[code]||'사유 코드')+' ('+code+')':null;
Object.assign(PRIV_WHY,{OFFICIAL_INVALID:'공식 판 형식이 맞지 않아 받지 않았습니다',PRIVATE_DOC_INVALID:'형식이 맞지 않아 받지 않았습니다',
 PRIVATE_PRICE_SOURCE_MISMATCH:'가격 출처 표시가 맞지 않아 받지 않았습니다',PRIVATE_VALIDATOR_MISSING:'KIS 공식 판 확인 장치가 아직 없어 받지 않았습니다',
 PRIVATE_EDITION_CHANGED:'읽는 사이 기준판이 바뀌었습니다',LIVE_READER_MISSING:'판독기를 불러오지 못했습니다',LIVE_PAYLOAD_INVALID:'형식이 맞지 않아 받지 않았습니다'});
/* The sign-in card's headline after a refused read (12/20 지시 1): one of a few plain states, the code stays on the line below.
   A refused official edition is never shown as one, and nothing older or made-up is put up in its place: the card stays. */
function gateFail(code){
 if(code==='PRIVATE_NOT_READY'||code==='NOT_PUBLISHED'||code==='ROUTE_NOT_FOUND')return'로그인됨 · 공식 자료 준비 중';
 if(/^TOKEN_|EXPIRED/.test(code))return'권한 만료 · 다시 로그인해 주세요';
 if(code==='AUTH_FORBIDDEN')return'허용되지 않은 계정 · 허용된 계정으로 다시 로그인해 주세요';
 if(code==='AUTH_UNAVAILABLE'||code==='NETWORK_UNAVAILABLE'||code==='RATE_LIMITED'||/^UPSTREAM_/.test(code))return'연결 오류 · 다시 읽기를 눌러 주세요';
 if(/INVALID|MISMATCH|VALIDATOR_MISSING|EDITION_CHANGED|READER_MISSING/.test(code))return'자료 형식 검증 실패 · 화면에 올리지 않았습니다';
 return'읽지 못함';
}
const gateExpired=(code)=>!!code&&/^(권한 만료|허용되지 않은)/.test(gateFail(code));
function privSync(P){
 const holds=(id)=>{const r=PV.results[id];if(!r||(r.state!=='AVAILABLE'&&r.state!=='STALE'))return true;let k=null;try{k=P.peek(id);}catch(_){k=null;}
  if(!k||(k.state!=='AVAILABLE'&&k.state!=='STALE'))return false;PV.results[id]={state:k.state,reason:k.reason,asOf:k.asOf};return true;};
 // The same for answers without a value (a failure, 로그인 필요): they stand only while the session stands where it stood when
 // they were asked (a sign-out or expiry elsewhere after seven failures shows 로그인 필요, not the old failures).
 if(PV.asked&&(PV.gate!==privGate(P)||!PRIV_SECTIONS.every(([id])=>holds(id))))privReset();
 askPrivate();
}
/* A session can end while a private screen stays open (expiry, a sign-out elsewhere). Nothing redraws the screen then, so
   while the private zone is signed in the gate and the kept value states are looked at every second; when the session is
   gone (or a value no longer holds) the screen is drawn again at once and every private number leaves the page without any
   user action. The watch stops with the zone or the session. */
let PRIV_WATCH=null;
function privWatch(){
 const P=V.zone==='private'?privateView():null,on=!!P&&PV.asked&&PV.gate==='IN';
 if(!on){if(PRIV_WATCH!==null){W.clearInterval(PRIV_WATCH);PRIV_WATCH=null;}return;}
 if(PRIV_WATCH!==null)return;
 PRIV_WATCH=W.setInterval(()=>{
  const Q=V.zone==='private'?privateView():null;
  if(!Q||!PV.asked||PV.gate!=='IN'){W.clearInterval(PRIV_WATCH);PRIV_WATCH=null;return;}
  const lost=privGate(Q)!=='IN'||PRIV_SECTIONS.some(([id])=>{const r=PV.results[id];if(!r||(r.state!=='AVAILABLE'&&r.state!=='STALE'))return false;let k=null;try{k=Q.peek(id);}catch(_){k=null;}return!k||k.state!==r.state;})
   ||priceMoved(Q);
  if(lost)render();
 },1000);
}
const privSignedIn=()=>{if(V.zone!=='private')return null;const P=privateView();return P&&privGate(P)==='IN'?P:null;};
const privSourceText=(P)=>P.priceSource==='SYNTHETIC'?'합성 자료 · 실제 값 아님':P.priceSource==='KIS'?'가격 출처 KIS · 소유자 전용':'가격 출처 없음';
const privEnd=(P)=>{try{P.disconnect();}catch(_){/* nothing to end */}privReset();V.privBoard=false;render();};
/* Signed in, the private zone is the same screens with the private values added where they belong (spec: 비공개 = 같은 화면 +
   가격에서 나온 값). A strip on top says where the values come from and how the seven sections stand; the full board opens
   from it. Locked or signed out, the zone is the sign-in card and the board alone (privateZone). */
function privateStrip(P){
 const rs=PRIV_SECTIONS.map(([id])=>PV.results[id]||{state:'LOADING'}),n=(st)=>rs.filter(r=>r.state===st).length;
 const sum=[['AVAILABLE','읽음'],['STALE','갱신 지연'],['FAILED','읽지 못함'],['LOADING','읽는 중']].filter(([st])=>n(st)).map(([st,ko])=>ko+' '+n(st)).join(' · ');
 return h('section',{class:'sc-priv-strip',dataset:{privStrip:P.priceSource||''},'aria-label':'비공개 자료'},
  h('span',{class:'chip'},'비공개'),h('span',{class:'sc-priv-strip-text'},privSourceText(P)+' · '+sum+(privOnly()&&!n('FAILED')&&!n('LOADING')?' · 조회 실패 0건':'')),
  btn('priv-board',V.privBoard?'상태 접기':'상태 보기',()=>{V.privBoard=!V.privBoard;render();},{'aria-expanded':String(!!V.privBoard)}),
  btn('priv-logout',pz('연결 끊기','로그아웃'),()=>privEnd(P)));
}
function privateBoard(P){
 const rs=PRIV_SECTIONS.map(([id,ko])=>[id,ko,PV.results[id]||{state:'LOADING',reason:null,asOf:null}]);
 const reasons=new Set(rs.map(x=>x[2].reason)),common=reasons.size===1&&!reasons.has(null)?[...reasons][0]:null;
 const row=([id,ko,r])=>h('li',{class:'sc-priv-row',dataset:{privSection:id,privState:r.state}},
  h('span',{class:'sc-priv-name'},ko),
  h('span',{class:'sc-badge'+(r.state==='AVAILABLE'?' sc-badge-d':r.state==='STALE'?' sc-badge-late':'')},PRIV_STATE[r.state]||r.state),
  r.asOf?h('span',{class:'sc-priv-day'},'기준일 ',h('span',{dataset:{ramPrice:''}},r.asOf)):null,
  r.reason&&!common?h('span',{class:'sc-priv-why'},privWhy(r.reason)):null);
 return card('private',{label:'비공개 자료 상태'},head('비공개 자료 상태'),
  reason('구역마다 한 번 읽습니다 · 읽지 못한 것은 0이나 빈 값으로 채우지 않고 사유를 적습니다'),
  common?h('p',{class:'pending',dataset:{privCommon:common}},privWhy(common)):null,
  h('ul',{class:'sc-priv-list',dataset:{privList:''}},...rs.map(row)),
  h('div',{class:'sc-row'},btn('priv-reload','다시 읽기',()=>{privReset();render();})),
  reason('기업 가격은 기업 화면에서 그 기업만 따로 읽습니다 · 개인 V와 배수는 기업의 QGV 설정 탭 「QGV 상세」에 나옵니다'));
}
function privateZone(){
 const P=privateView();
 const loginCard=(text,...kids)=>h('section',{class:'sk sc-login',dataset:{login:''},'aria-label':'비공개'},h('div',{class:'sc-welcome'},h('strong',null,'투자시스템'),h('span',{class:'chip'},'비공개')),h('p',{class:'sc-login-text'},h('b',null,text)),...kids);
 if(!P)return h('div',{class:'sc-layout'},loginCard('로그인 필요',h('p',{class:'reason',dataset:{privMissing:''}},'비공개 연결점을 불러오지 못했습니다')));
 // A session can end without this screen's 연결 끊기 (expiry, a sign-out elsewhere): what was read then is not shown as read
 // now. Each value state kept here is checked against the hookup's own current answer (peek, which re-judges the session and
 // the day); when one no longer holds, everything kept is dropped and the sections are asked again.
 privSync(P);
 const rs=PRIV_SECTIONS.map(([id,ko])=>[id,ko,PV.results[id]||{state:'LOADING',reason:null,asOf:null}]),states=new Set(rs.map(x=>x[2].state));
 const signedOut=states.has('NOT_SIGNED_IN'),locked=!signedOut&&[...states].every(s=>s==='LOCKED'),open=!signedOut&&!locked&&!states.has('LOADING');
 const word=locked?'로그인 연결 전':signedOut?'로그인 필요':states.has('LOADING')?'읽는 중':'비공개 자료';
 // One reason shared by every section is said once at the top, not seven times.
 const reasons=new Set(rs.map(x=>x[2].reason)),common=reasons.size===1&&!reasons.has(null)?[...reasons][0]:null;
 const source=P.priceSource==='SYNTHETIC'?'합성 자료 · 실제 값 아님':P.priceSource==='KIS'?'가격 출처 KIS · 소유자 전용':'가격 출처 없음';
 // Google's sign-in script stays loaded for the tab once the first press brought it: after 연결 끊기 or a cancel the next
 // press opens the window at once, so the button and the hint say one press then (Codex #762).
 const gis=!!(W.google&&W.google.accounts&&W.google.accounts.oauth2),ready=PV.login==='LOGIN_READY'||gis;
 const act=signedOut?btn('priv-login',ready?'구글 로그인 창 열기':'로그인',()=>{privReset('LOGIN_WORKING');render();Promise.resolve().then(()=>P.connect()).then((r)=>{privReset(r&&r.prepared===true?'LOGIN_READY':null);render();},(e)=>{const c=e&&typeof e.message==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(e.message)?e.message:'LOGIN_UNAVAILABLE';privReset(c);render();});},{class:'btn solid sc-btn'})
  :open?h('div',{class:'sc-row'},btn('priv-reload','다시 읽기',()=>{privReset();render();}),btn('priv-logout',pz('연결 끊기','로그아웃'),()=>{try{P.disconnect();}catch(_){/* nothing to end */}privReset();render();})):null;
 const row=([id,ko,r])=>h('li',{class:'sc-priv-row',dataset:{privSection:id,privState:r.state}},
  h('span',{class:'sc-priv-name'},ko),
  h('span',{class:'sc-badge'+(r.state==='AVAILABLE'?' sc-badge-d':r.state==='STALE'?' sc-badge-late':'')},PRIV_STATE[r.state]||r.state),
  r.asOf?h('span',{class:'sc-priv-day'},'기준일 ',h('span',{dataset:{ramPrice:''}},r.asOf)):null,
  r.reason&&!common?h('span',{class:'sc-priv-why'},privWhy(r.reason)):null);
 return h('div',{class:'sc-layout'},h('div',{class:'sc-center'},
  loginCard(word,h('p',{class:'reason',dataset:{privSource:P.priceSource||''}},source+' · 값은 이 화면의 메모리에만 있고 새로 고치면 사라집니다'),
   common?h('p',{class:'pending',dataset:{privCommon:common}},privWhy(common)):null,
   PV.login?h('p',{class:'pending',dataset:{privLogin:PV.login},role:'status'},LOGIN_NOTE[PV.login]||privWhy(PV.login)):null,act,
   signedOut&&P.priceSource==='KIS'?h('p',{class:'reason',dataset:{privLoginHow:ready?'one':'two'}},ready?'누르면 구글 로그인 창이 열립니다 · 자동 로그인은 없습니다':'두 번 누릅니다: 첫 번째는 구글 로그인 파일을 불러오고, 두 번째에 로그인 창이 열립니다 · 자동 로그인은 없습니다'):null),
  card('private',{label:'비공개 자료 상태'},head('비공개 자료 상태'),
   reason('구역마다 한 번 읽습니다 · 읽지 못한 것은 0이나 빈 값으로 채우지 않고 사유를 적습니다'),
   h('ul',{class:'sc-priv-list',dataset:{privList:''}},...rs.map(row)),
   reason('기업 가격은 기업 화면에서 그 기업만 따로 읽습니다 · 화면별 내용(스탯 레이더, 개인 V, 시장 위치)은 다음 단계에서 붙습니다'))));
}
/* 비공개 전용 첫 화면 (P2): the sign-in card and nothing read behind it. The sign-in is the hookup's own (two presses the
   first time: Google's sign-in file, then its window; never on its own). After it the reader is asked once for the session. */
function gateScreen(){
 const P=privateView(),gate=P?privGate(P):null,signed=gate==='IN',locked=gate==='LOCKED';
 const word=!P||locked?'로그인 연결 전':AUTH.busy?'로그인됨 · 공식 자료 읽는 중':AUTH.reason&&(signed||gateExpired(AUTH.reason))?gateFail(AUTH.reason):signed?'로그인 확인 필요':'로그인 필요';
 const gis=!!(W.google&&W.google.accounts&&W.google.accounts.oauth2),ready=PV.login==='LOGIN_READY'||gis;
 const login=()=>{privReset('LOGIN_WORKING');render();Promise.resolve().then(()=>P.connect()).then((r)=>{
   if(!(r&&r.prepared===true)){privReset(null);render();return;}
   // Google's sign-in file is here. While the browser still counts this as the same press (userActivation) the window opens
   // now; otherwise, or when the browser held the window back, the button asks for the second press as before. connect()
   // makes the same check itself, so nothing ever opens without a press.
   const u=W.navigator&&W.navigator.userActivation,again=()=>{privReset('LOGIN_READY');render();};
   if(!u||u.isActive!==true){again();return;}
   Promise.resolve().then(()=>P.connect()).then(()=>{privReset(null);render();},(e)=>{if(e&&e.message==='LOGIN_REFUSED'){privReset('LOGIN_REFUSED');render();}else again();});},
  (e)=>{const c=e&&typeof e.message==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(e.message)?e.message:'LOGIN_UNAVAILABLE';privReset(c);render();});};
 return h('div',{class:'sc-layout'},h('div',{class:'sc-center'},
  h('section',{class:'sk sc-login',dataset:{login:'',gate:''},'aria-label':'로그인'},h('div',{class:'sc-welcome'},h('strong',null,'투자시스템'),h('span',{class:'chip'},'비공개')),h('p',{class:'sc-login-text'},h('b',null,word)),
   h('p',{class:'reason'},'투자 자료는 모두 소유자 전용입니다 · 로그인 전에는 아무 자료도 읽지 않습니다 · 값은 이 화면의 메모리에만 있고 로그아웃하면 지워집니다'),
   !P?h('p',{class:'reason',dataset:{privMissing:''}},'비공개 연결점을 불러오지 못했습니다'):locked?h('p',{class:'pending'},privWhy('SUPPLIER_NOT_CONFIGURED')):null,
   AUTH.reason&&!AUTH.busy&&(signed||gateExpired(AUTH.reason))?h('p',{class:'pending',role:'status',dataset:{gateWhy:''}},privWhy(AUTH.reason)):null,
   PV.login?h('p',{class:'pending',dataset:{privLogin:PV.login},role:'status'},LOGIN_NOTE[PV.login]||privWhy(PV.login)):null,
   h('div',{class:'sc-row'},
    P&&!locked&&!signed?btn('gate-login',ready?'구글 로그인 창 열기':'로그인',login,{class:'btn solid sc-btn'}):null,
    signed&&!AUTH.busy?btn('gate-reload','다시 읽기',()=>{if(AUTH.busy)return;askLoad(true);render();}):null,
    signed?btn('gate-logout','로그아웃',()=>{try{P.disconnect();}catch(_){/* nothing to end */}render();}):null,
    btn('gate-example','예시 화면 보기',()=>{M=EXAMPLE;V.path=ST.parseHash(M,'').path;AUTH.mode='example';V.zone='public';fromHash();focusKey('gate-back');})),
   P&&!locked&&!signed?h('p',{class:'reason',dataset:{privLoginHow:ready?'one':'two'}},ready?'누르면 구글 로그인 창이 열립니다 · 자동 로그인은 없습니다':'누르면 구글 로그인 창이 열립니다 · 창이 바로 열리지 않으면 바뀐 단추를 한 번 더 누르세요 · 자동 로그인은 없습니다'):null,
   h('p',{class:'reason'},'예시 화면은 실제 기업과 숫자가 아닌 묶음 안의 예시 자료만 보여 줍니다'))));
}
// The reader is asked once per session number; a later answer of an older session is dropped.
const liveG=()=>({QgvOfficial:W.QgvOfficial,EntitySearch:W.EntitySearch,fetch:W.fetch.bind(W)});
function askLoad(force){
 const s=sigNow();
 if(!force&&AUTH.asked===s)return;
 AUTH.asked=s;AUTH.busy=true;AUTH.reason=null;
 const back=(r)=>{if(AUTH.asked!==s)return;AUTH.busy=false;start(r,s);};
 let q;try{q=Promise.resolve(S.live.load(liveG()));}catch(e){q=Promise.reject(e);}
 q.then(back,()=>back(null));
}
// Leaving a signed-in session: nothing of it is left on the page, then the page loads again (every reply and every cache of
// the session goes with the old page; the new one starts at the sign-in card).
function endLive(){
 V.q=''; // Drop the search draft even if the browser refuses to reload.
 M=null;privReset();CO=Object.create(null);
 root.replaceChildren(h('p',{class:'pending',role:'status',dataset:{ended:''}},'로그인이 끝나 화면의 자료를 지웠습니다'));
 try{W.location.reload();}catch(_){/* the page stays empty */}
}
let AUTH_WATCH=null;
function authWatch(){
 if(AUTH_WATCH!==null||!privOnly())return;
 AUTH_WATCH=W.setInterval(()=>{if(AUTH.mode==='live'&&sigNow()!==AUTH.sig){W.clearInterval(AUTH_WATCH);AUTH_WATCH=null;endLive();}},1000);
}
// One company's three private files: each read once per session when the company is opened; a failure is asked again only on
// a press. The words: 준비 중 · 이 기업은 자료 범위 밖 · 읽지 못함.
// A charts answer is read by the part as it arrives: a body that does not read (charts:null, another schema, not one issuer) is a
// failed read with 다시 읽기, never a 읽음 with an empty chart (Codex #807). The parsed document is kept with it.
function coAccept(kind,doc,r,key){
 if(kind!=='charts')return{state:'ready',reason:null,doc};
 // Every refusal of a body the reader kept drops that one answer in the reader (#806 invalidate), so 다시 읽기 asks the server again.
 const refuse=()=>{try{if(S.live&&typeof S.live.invalidate==='function')S.live.invalidate(kind,key);}catch(_){}return{state:'failed',reason:'PRIVATE_DOC_INVALID',doc:null};};
 // A company with no CIK of its own in the edition has no SEC charts here: said as out of range, not retried (Codex #807).
 const own=(M&&M.data&&M.data.ciks||{})[r.company_id]||null;
 if(!own)return{state:'failed',reason:'PRIVATE_COMPANY_NOT_FOUND',doc:null};
 const Part=W.IS2ScopeParts&&W.IS2ScopeParts.companyFinancialCharts,body=doc&&typeof doc==='object'?doc.charts:null;
 let d=null;try{d=Part&&typeof Part.parse==='function'&&body&&typeof body==='object'?Part.parse(JSON.parse(JSON.stringify(body))):null;}catch(_){d=null;}
 if(!d||!Array.isArray(d.issuers)||d.issuers.length!==1||d.issuers[0].issuer_id!==own)return refuse();
 let c=null;try{c=Part.company(d,own);}catch(_){c=null;}
 return c&&c.status==='READY'?{state:'ready',reason:null,doc,fin:d,co:c}:refuse();
}
function askCompany(kind,r){
 const key=priceSymbol(r),k=kind+'|'+r.company_id;
 if(CO[k])return;
 if(!key){CO[k]={state:'failed',reason:'REQUEST_INVALID',doc:null};return;}
 const now={state:'loading',reason:null,doc:null},mine=CO,id=r.company_id;CO[k]=now;
 let q;try{q=Promise.resolve(S.live.loadCompany(kind,key,liveG()));}catch(e){q=Promise.reject(e);}
 q.then(x=>x&&x.ok&&x.doc?coAccept(kind,x.doc,r,key):{state:'failed',reason:x&&typeof x.reason==='string'?x.reason:'PRIVATE_READ_FAILED',doc:null},()=>({state:'failed',reason:'PRIVATE_READ_FAILED',doc:null}))
  .then(x=>{if(CO!==mine||mine[k]!==now)return;mine[k]=x;if(V.path.company===id)render();});
}
const coWord=(x)=>!x||x.state==='loading'?'읽는 중':x.state==='ready'?'읽음':x.reason==='PRIVATE_NOT_READY'?'준비 중':x.reason==='PRIVATE_COMPANY_NOT_FOUND'?'이 기업은 자료 범위 밖':'읽지 못함';
function coRoutes(r){
 const xs=CO_KINDS.map(([k,ko])=>[k,ko,CO[k+'|'+r.company_id]]),again=xs.filter(([,,x])=>x&&x.state==='failed'&&x.reason!=='PRIVATE_COMPANY_NOT_FOUND');
 return h('div',{class:'sc-co-routes',dataset:{coRoutes:''}},h('p',{class:'reason'},'이 기업의 비공개 자료 · ',
  ...xs.map(([k,ko,x],i)=>[i?' · ':'',ko,' ',h('span',{dataset:{coRoute:k}},coWord(x))])),
  again.length?btn('co-reload','다시 읽기',()=>{for(const[k]of again){const c=CO[k+'|'+r.company_id];if(c&&c.state==='failed')delete CO[k+'|'+r.company_id];}render();}):null);
}
function layout(center,left,right){
 if(!PC.matches)return h('div',{class:'sc-layout'},h('div',{class:'sc-center'},...center));
 const rs=right.filter(Boolean);
 return h('div',{class:'sc-layout sc-pc'+(rs.length?'':' sc-no-right')},h('aside',{class:'sc-left','aria-label':'아래 범위'},left),h('div',{class:'sc-center'},...center),rs.length?h('aside',{class:'sc-right','aria-label':'필터와 미리보기'},...rs):null);
}
function screen(){
 if(V.zone!=='private')return publicScreen();
 const P=privSignedIn();
 if(!P)return privateZone();
 privSync(P);
 // privSync may have found the session gone: then the sign-in card, nothing of the last session.
 if(privGate(P)!=='IN')return privateZone();
 return h('div',{class:'sc-priv-wrap'},privateStrip(P),V.privBoard?h('div',{class:'sc-layout'},h('div',{class:'sc-center'},privateBoard(P))):null,publicScreen());
}
function publicScreen(){
 const sc=scope(),company=V.path.company!==null?M.byId.get(V.path.company):null;
 if(company){
  const rows=rowsOf(sc),focus=company.company_id,name=sc.kind==='industry'?M.industries.get(sc.industry).name:sc.kind==='sector'?M.sectors.get(sc.sector).name:ST.OTHER_NAME;
  // Outside the official classification: no peer table (excluded from sector and sub-industry comparison, #642).
  const peers=company.classification_status==='unpublished'?h('p',{class:'pending',dataset:{noPeers:''}},pz('공개 분류 게시 전이라 같은 산업 순위표가 없습니다 · 전체 시장 순위는 위에 있습니다','분류 게시 전이라 같은 산업 순위표가 없습니다 · 전체 시장 순위는 위에 있습니다'))
   :company.classification_status==='outside'?h('p',{class:'pending',dataset:{noPeers:''}},'분류 대상 밖 · 섹터와 하위 산업 비교에서 제외되어 같은 산업 순위표가 없습니다')
   :rankTable({rows,sc,focus,title:'같은 산업 순위표 · '+name});
  const center=V.tab==='leaderboard'?[companyCard(company),privOnly()&&M.live?coRoutes(company):null,radarCard(company),phaseBrief(),coreCharts(company),analysisCards(),relMini(company),moreCard(),askCard(company),peers]:V.tab==='qgv'?[qgvCompanyLine(company),decompCard(company),personalCard(company),qgvDetailCard(company)]:V.tab==='technical'&&privSignedIn()?[techCard(company)]:promptTab()?[promptCard()]:newsLive()?[newsCard(),opLive()?operatingCard():null,relCard(company)].filter(Boolean):V.tab==='news'?[placeholder(V.tab),relCard(company)]:V.tab==='macro'?macroCards():[placeholder(V.tab)];
  return layout(center,h('p',{class:'reason sc-left-none'},'기업 화면입니다 · 위 경로로 범위로 돌아갑니다'),[]);
 }
 if(V.tab==='leaderboard'){
  const rows=rowsOf(sc);
  // Private-only: the edition itself is the owner's (V from KIS closes), so its own table with the filter and 내 설정 is the table.
 const prt=privSignedIn()&&!privOnly()?privRankTable(rows,sc):null;
  return layout([momentumPanel70(sc),bigCard(),PC.matches?null:smallCards(false),prt||rankTable({rows,sc})],PC.matches?smallCards(true):null,[filterPanel(false),previewCard()]);
 }
 if(V.tab==='qgv'){
  if(sc.kind==='other')return layout([card('qgv',{label:'QGV 설정'},head('QGV 설정 · '+ST.OTHER_NAME),h('p',{class:'pending'},'「그 밖 (분류 전)」 묶음은 따로 설정하지 않습니다'))],smallCards(true),[]);
  return layout([qgvCard(),cmpCard(),personalCard(null)],smallCards(true),[]);
 }
 if(V.tab==='technical'&&privSignedIn()){
  const group=sc.kind==='other'?null:card('tech-scope',{label:ST.title(M,V.path)},head(ST.title(M,V.path)),opIndexBlock(sc,true));
  return layout([group,PC.matches?null:smallCards(false),patFilterCard()],PC.matches?smallCards(true):null,[]);
 }
 return layout(promptTab()?[promptCard()]:newsLive()?[newsCard(),relSummaryCard(),opLive()?operatingCard():null].filter(Boolean):V.tab==='news'?[placeholder(V.tab),relSummaryCard()].filter(Boolean):V.tab==='macro'?macroCards():[placeholder(V.tab)],smallCards(true),[]);
}
// Phone: the 필터 button sits in its own bottom bar (owner 12/5: it must not cover card text); the page ends above the bar.
function fab(){
 if(PC.matches||(V.zone!=='public'&&!privSignedIn())||V.tab!=='leaderboard'||V.path.company!==null)return null;
 const{f}=result();
 return h('div',{class:'sc-fabbar',role:'region','aria-label':'순위표 필터',dataset:{fabbar:''}},h('span',{class:'sc-fab-counts'},counts(f)),
  h('button',{type:'button',class:'btn solid sc-fab',dataset:{k:'fab'},'aria-haspopup':'dialog',onclick:()=>{V.sheet=true;render();focusSheet();}},'필터'+(V.conditions.length?' · '+V.conditions.length:'')));
}

/* The open filter sheet is modal (#643 review 3): Tab and Shift+Tab cycle inside it, Escape closes it and returns the focus
   to the 필터 button, and the rest of the page is inert while it is open. */
function closeSheet(){V.sheet=false;render();focusKey('fab');}
function sheetKeys(e){
 if(!V.sheet||PC.matches)return;
 const sheetEl=root.querySelector('[data-sheet]');if(!sheetEl)return;
 if(e.key==='Escape'){e.preventDefault();closeSheet();return;}
 if(e.key!=='Tab')return;
 const items=[...sheetEl.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled&&!x.hidden&&x.getClientRects().length);
 if(!items.length)return;
 const first=items[0],last=items[items.length-1],at=document.activeElement,inside=sheetEl.contains(at);
 if(e.shiftKey&&(!inside||at===first)){e.preventDefault();last.focus();}
 else if(!e.shiftKey&&(!inside||at===last)){e.preventDefault();first.focus();}
}
document.addEventListener('keydown',sheetKeys,true);

/* ---------- render ---------- */
function focusKey(k){const el=root.querySelector('[data-k="'+k+'"]');if(el)el.focus({preventScroll:true});}
function focusSheet(){const el=root.querySelector('[data-sheet] button, [data-sheet] input, [data-sheet] select');if(el)el.focus({preventScroll:true});}
function render(){
 if(privOnly()){
  if(AUTH.mode==='live'&&sigNow()!==AUTH.sig){endLive();return;}
  if(AUTH.mode!=='live'&&AUTH.mode!=='example'){
   askLoad();
   root.replaceChildren(h('main',{class:'sc-main',id:'scope-main',dataset:{zone:'gate'}},h('h1',{class:'sr-only',dataset:{pageTitle:''}},'투자 시스템 · 로그인'),gateScreen()));
   return;
  }
  if(AUTH.mode==='live'&&V.tab==='leaderboard'&&V.path.company!==null&&M.byId.has(V.path.company))for(const[k]of CO_KINDS)askCompany(k,M.byId.get(V.path.company));
 }
 if(newsLive()){askNews();if(opLive())askOperating();askMonthly();askEconomy();if(typeof S.live.loadLights==='function')askLights();}
 if(macroLive()){askMacro();askLights();}
 // Company home on the real data: the two one-line summaries (each file once per visit).
 if(M&&M.live&&(V.zone==='public'||privSignedIn())&&V.tab==='leaderboard'&&V.path.company!==null&&S.live){if(typeof S.live.loadLights==='function')askLights();askAxes();if(!privOnly())askFin();if(typeof S.live.loadNews==='function')askNews();if(opLive())askOperating();}
 if(M&&M.live&&V.tab==='macro'){askMonthly();askCycles();askEconomy();askChain();}
 // 관계망: the company home's small picture and the 뉴스·공시 tab's big one share one read per visit.
 if(M&&M.live&&(V.zone==='public'||privSignedIn())&&((V.path.company!==null&&(V.tab==='leaderboard'||V.tab==='news'))||(V.tab==='news'&&scope().kind==='market')))askRel();
 if(!M){root.replaceChildren(h('p',{class:'pending',role:'status',dataset:{loading:''}},'공식 게시본을 읽는 중입니다'));return;}
 if(V.path.company===null||V.zone!=='private')PRICE_AT=null;   // leaving the company's private screen ends the visit (a failed price read is asked again next time)
 const keepValueOpen=root.querySelector('[data-more="margin"][open]')&&V.valueOwner===V.path.company;
 V.valueOwner=V.path.company;
 const active=document.activeElement&&root.contains(document.activeElement)&&document.activeElement.dataset?document.activeElement.dataset.k:null;
 const sheetBody=root.querySelector('.sc-sheet-body'),sheetTop=sheetBody?sheetBody.scrollTop:0,y=W.scrollY;
 root.replaceChildren(...[top(),h('main',{class:'sc-main',id:'scope-main',dataset:{zone:V.zone,tab:V.tab,scope:scope().kind}},
  // One page heading for screen readers (axe page-has-heading-one); the cards keep their h2.
  h('h1',{class:'sr-only',dataset:{pageTitle:''}},'투자 시스템 · '+ST.title(M,V.path)),crumbs(),h('div',{role:'region','aria-label':'자료 상태',dataset:{bandRegion:''}},band()),V.notice?h('p',{class:'reason',role:'status'},V.notice):null,screen()),fab(),V.zone==='public'||privSignedIn()?sheet():null].filter(Boolean));
 const valuePanel=root.querySelector('[data-more="margin"]');
 if(keepValueOpen&&valuePanel&&privSignedIn())valuePanel.open=true;
 const body=root.querySelector('.sc-sheet-body');if(body)body.scrollTop=sheetTop;
 const s=root.querySelector('[data-sheet]');if(s)W.requestAnimationFrame(()=>s.classList.add('sc-sheet-up'));
 // While the sheet is open, everything else in the app is inert (no focus, no click), so the dialog is the only target.
 for(const child of root.children)if(!child.matches('[data-sheet-wrap]'))child.inert=!!s;
 if(Math.abs(W.scrollY-y)>1)W.scrollTo(0,y);
 if(active)focusKey(active);
 fitPager();
 keepTabInView();
 fitTop();
 drawPrivateCharts();
 privWatch();
}
// The height of the fixed top bar, for what sticks under it (the chart of 기술적 분석): a layout number of the page itself,
// set through the style object (allowed by the page's style policy), never made from data.
let TOP_H=null;
function fitTop(){const t=document.querySelector('.sc-top'),hh=t?Math.round(t.getBoundingClientRect().height):0;if(hh!==TOP_H){TOP_H=hh;document.documentElement.style.setProperty('--sc-top-h',hh+'px');}}
// How many page numbers the pager row holds: its measured width less the two arrows and two … marks (13px each), in targets
// of the size the row really has (44px on a touch screen), between 3 and 7. Draws again only when that number changes (it depends on the width alone, so it settles).
function fitPager(){
 const n=root.querySelector('[data-pager]');if(!n||!n.clientWidth)return;
 const tap=n.querySelector('button').offsetWidth||44,slots=Math.max(3,Math.min(7,Math.floor((n.clientWidth-2*tap-26)/tap)));
 if(slots!==V.pageSlots){V.pageSlots=slots;render();}
}
// Where each view was left (12/20 flow walk): a view opened by a tab, a link or a company starts at the top; one come back to
// (the browser's back, or its tab again) starts where it was left. Positions only; nothing of the page's data.
let LAST_HASH=location.hash;const HASH_Y=Object.create(null);
function fromHash(){if(!M)return;const prev=LAST_HASH,now=location.hash;HASH_Y[prev]=W.scrollY;LAST_HASH=now;fromHashAt();if(prev!==now)W.scrollTo(0,HASH_Y[now]||0);}
function fromHashAt(){const r=ST.parseHash(M,location.hash);V.tab=r.tab;const before=scope();V.path=r.path;if(!sameScope(before,scope())){V.conditions=V.conditions.filter(c=>c.kind!=='sector'&&c.kind!=='industry');V.more=PAGE;V.opMore=30;}V.preview=null;render();}
W.addEventListener('hashchange',fromHash);
PC.addEventListener('change',()=>{V.sheet=false;V.preview=null;render();});
W.addEventListener('resize',()=>{const c=root.querySelector('canvas[data-tech-chart]');if(c)drawTechChart(c);});
W.addEventListener('resize',fitPager);W.addEventListener('resize',fitTop);
function start(res,s){
 if(privOnly()){
  if(s!==sigNow()){askLoad();render();return;}
  let m=null;
  if(res&&res.ok){try{m=ST.model(res.data);}catch(_){res={ok:false,reason:'LIVE_MODEL_INVALID'};}}
  // A path left from the other model (an example company, a live company in the address after a reload) is reset to the top
  // against the new model before the address is read (Codex r4992891107).
  if(m){M=m;V.path=ST.parseHash(M,'').path;AUTH.mode='live';AUTH.sig=s;AUTH.reason=null;V.zone='private';LOAD={state:'live',reason:null};authWatch();fromHash();return;}
  // A refused or thrown read is a fixed failure word (never 읽는 중 left on); 다시 읽기 asks once more in the same session.
  AUTH.reason=!res||res.ok?'PRIVATE_READ_FAILED':typeof res.reason!=='string'||!/^[A-Z][A-Z0-9_]{1,63}$/.test(res.reason)?'PRIVATE_READ_FAILED':res.reason==='AUTH_REQUIRED'?null:res.reason;
  if(AUTH.mode!=='example')AUTH.mode='gate';
  render();return;
 }
 if(res&&res.ok){try{M=ST.model(res.data);LOAD={state:'live',reason:null};}catch(_){M=null;res={ok:false,reason:'LIVE_MODEL_INVALID'};}}
 if(!M){M=EXAMPLE;LOAD={state:'failed',reason:res&&res.reason?res.reason:'LIVE_FAILED'};}
 fromHash();
}
loadDevice();
render();
// The private-only screen asks the reader from render(), once per session number.
if(!privOnly()&&S.live&&typeof S.live.load==='function'&&typeof W.fetch==='function')
 S.live.load({QgvOfficial:W.QgvOfficial,EntitySearch:W.EntitySearch,fetch:W.fetch.bind(W)}).then(start,()=>start(null));
else start(null);
})();
