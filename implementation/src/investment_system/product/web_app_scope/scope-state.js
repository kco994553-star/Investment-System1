/* Stage-0 scope screen: the three independent choices (spec §1) and the address. zone (공개 | 비공개), tab (six tabs) and
   scope (전체 시장 → 섹터 → 하위 산업 → 기업) change one at a time; the other two stay. The zone is never in the address: the
   page always opens public (spec §1). The address holds tab and scope only (#/<tab>/s/<sector>/i/<industry>/o/c/<company>), so
   back and forward work; nothing is stored on the device and nothing is sent. Pure (node-requirable): IS2Scope.state. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{const S=root.IS2Scope=root.IS2Scope||{};S.state=api;}})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const TABS=Object.freeze([
 {id:'leaderboard',ko:'리더보드'},{id:'qgv',ko:'QGV 설정'},{id:'technical',ko:'기술적 분석'},
 {id:'macro',ko:'매크로'},{id:'news',ko:'뉴스·공시·관계망'},{id:'portfolio',ko:'포트폴리오'},
 {id:'prompts',ko:'프롬프트'},
].map(Object.freeze));
const OTHER_NAME='그 밖 (분류 전)';
const MARKET_ONLY=new Set(['outside','unpublished']);

/* The data as one model: rows as objects, sectors in dictionary order. Either the bundled example data (example:true) or the
   public zone's real data built by IS2Scope.live.fromOfficial (live:true); anything else is refused. */
function model(data){
 if(!data||(data.example!==true&&data.live!==true))throw Error('SCOPE_DATA_REQUIRED');
 const rows=data.rows.map(r=>Object.freeze(Object.fromEntries(data.columns.map((c,i)=>[c,r[i]]))));
 const sectors=new Map(data.sectors.map(s=>[s.id,s])),industries=new Map();
 for(const s of data.sectors)for(const i of s.industries)industries.set(i.id,{...i,sector:s.id});
 const byId=new Map(rows.map(r=>[r.company_id,r])),countries=new Map(data.countries.map(c=>[c.code,c.name]));
 return Object.freeze({data,rows,sectors,industries,byId,countries,population:data.population,live:data.live===true});
}
// A sector with one sub-industry in the dictionary skips that step (spec §2.2): read from the dictionary, never from rows.
function single(m,sector){const s=m.sectors.get(sector);return!!s&&s.industries.length===1;}

/* path = {sector, industry, other, company}: other=true is 「그 밖 (분류 전)」 at the level of `sector` (market when null). */
const EMPTY=Object.freeze({sector:null,industry:null,other:false,company:null});
function normal(m,p){
 let{sector=null,industry=null,other=false,company=null}=p||{};
 if(company!==null){
  const r=m.byId.get(company);if(!r)return EMPTY;
  return companyPath(m,r);
 }
 if(sector!==null&&!m.sectors.has(sector))return EMPTY;
 if(industry!==null&&(!m.industries.has(industry)||m.industries.get(industry).sector!==sector))industry=null;
 if(sector!==null&&single(m,sector))industry=null;
 if(industry!==null)other=false;
 return Object.freeze({sector,industry,other:!!other,company:null});
}
function companyPath(m,r){
 const sector=r.sector_id!==null&&m.sectors.has(r.sector_id)?r.sector_id:null;
 const industry=sector!==null&&!single(m,sector)&&r.industry_id!==null&&m.industries.has(r.industry_id)?r.industry_id:null;
 // outside the official classification, or the public classification not published yet ('unpublished', real data before the
 // public classification file): the market list only, so its path is 전체 시장 › 기업 (no 「그 밖」 step).
 const other=!MARKET_ONLY.has(r.classification_status)&&(sector===null||(r.classification_status==='sector_only'&&!single(m,sector)));
 return Object.freeze({sector,industry:other?null:industry,other,company:r.company_id});
}
/* The aggregate scope of a path. A company's own table is its sub-industry, else its sector (sub-industry not decided, or a
   single-sub-industry sector), else the 「그 밖」 group of the whole market (spec §2.4). */
function scopeOf(m,p){
 if(p.company!==null){
  const r=m.byId.get(p.company);
  if(MARKET_ONLY.has(r.classification_status))return{kind:'market'};
  if(r.sector_id===null||!m.sectors.has(r.sector_id))return{kind:'other',sector:null};
  if(r.industry_id!==null&&!single(m,r.sector_id)&&r.classification_status!=='sector_only')return{kind:'industry',sector:r.sector_id,industry:r.industry_id};
  return{kind:'sector',sector:r.sector_id};
 }
 if(p.other)return{kind:'other',sector:p.sector};
 if(p.industry!==null)return{kind:'industry',sector:p.sector,industry:p.industry};
 if(p.sector!==null)return{kind:'sector',sector:p.sector};
 return{kind:'market'};
}
// Which bundled rank column belongs to a scope (the in-scope rank, official tie rule); 「그 밖」 has no rank of its own.
function rankColumn(scope){return scope.kind==='industry'?'rank_industry':scope.kind==='sector'?'rank_sector':scope.kind==='market'?'rank_market':null;}
// The next scopes down (the small cards): sectors (+ 그 밖) at market, sub-industries (+ 그 밖) in a sector with several.
function children(m,p){
 if(p.company!==null||p.other||p.industry!==null)return[];
 const out=[];
 if(p.sector===null){
  for(const s of m.sectors.values())out.push({path:normal(m,{sector:s.id}),name:s.name,scope:{kind:'sector',sector:s.id},single:single(m,s.id)?s.industries[0].name:null});
  if(m.rows.some(r=>r.classification_status==='unclassified'||r.classification_status==='conflict'))out.push({path:normal(m,{other:true}),name:OTHER_NAME,scope:{kind:'other',sector:null},other:true});
 }else if(!single(m,p.sector)){
  for(const i of m.sectors.get(p.sector).industries)out.push({path:normal(m,{sector:p.sector,industry:i.id}),name:i.name,scope:{kind:'industry',sector:p.sector,industry:i.id}});
  if(m.rows.some(r=>r.sector_id===p.sector&&r.classification_status==='sector_only'))out.push({path:normal(m,{sector:p.sector,other:true}),name:OTHER_NAME,scope:{kind:'other',sector:p.sector},other:true});
 }
 return out;
}
/* Breadcrumb (spec §1): [{name, path}] from 전체 시장. The market step names the example population and its date (spec §2.1);
   a single-sub-industry sector has no sub-industry step (spec §2.2). */
function crumbs(m,p){
 const out=[{name:'전체 시장',path:EMPTY,market:true}];
 if(p.sector!==null)out.push({name:m.sectors.get(p.sector).name,path:normal(m,{sector:p.sector})});
 if(p.industry!==null)out.push({name:m.industries.get(p.industry).name,path:normal(m,{sector:p.sector,industry:p.industry})});
 if(p.other)out.push({name:OTHER_NAME,path:normal(m,{sector:p.sector,other:true})});
 if(p.company!==null)out.push({name:m.byId.get(p.company).display_name,path:p});
 return out;
}
function title(m,p){const c=crumbs(m,p);return c[c.length-1].name;}

function toHash(tab,p){
 const parts=['#',tab];
 if(p.company!==null)parts.push('c',p.company);
 else{if(p.sector!==null)parts.push('s',p.sector);if(p.industry!==null)parts.push('i',p.industry);if(p.other)parts.push('o');}
 return parts.map(encodeURIComponent).join('/').replace(/^%23/,'#');
}
function parseHash(m,hash){
 const parts=String(hash||'').replace(/^#\/?/,'').split('/').filter(Boolean).map(x=>{try{return decodeURIComponent(x);}catch(_){return'';}});
 const tab=TABS.some(t=>t.id===parts[0])?parts[0]:'leaderboard',p={sector:null,industry:null,other:false,company:null};
 for(let i=1;i<parts.length;i++){
  const k=parts[i];
  if(k==='o')p.other=true;
  else if(k==='s'||k==='i'||k==='c'){const v=parts[++i];if(v===undefined)break;if(k==='s')p.sector=v;else if(k==='i')p.industry=v;else p.company=v;}
 }
 return{tab,path:normal(m,p)};
}

return Object.freeze({TABS,OTHER_NAME,EMPTY,model,single,normal,companyPath,scopeOf,rankColumn,children,crumbs,title,toHash,parseHash});
});
