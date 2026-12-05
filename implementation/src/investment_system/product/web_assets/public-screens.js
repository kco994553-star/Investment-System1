/* Canonical price-free projection reader. Values are display evidence, never ranks. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PublicScreens=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const FILES={'macro-screen.json':'MACRO','sec-13f-changes.json':'SEC_13F','sec-filing-windows.json':'SEC_FILING_WINDOWS','sec-qg-factors.json':'SEC_QG_FACTORS','company-types-pricefree.json':'COMPANY_TYPES_PRICEFREE'};
const IDS=['asml','lrcx','klac','tokyo_electron','hanmi','nvda','amd','avgo','qcom','intc','msft','googl','amzn','rtx','stry','etn','hubb','gev','rok'];
const FACTORS=['competitive_advantage','eps_fcf_per_share_growth','excess_growth_vs_industry','fcf_quality','financial_health','growth_durability','growth_efficiency','management_quality','margin_quality','market_position','next_3_5y_growth','revenue_growth','roic_wacc'];
const AXES=['Growth','Inflation','Liquidity','Monetary Policy','Credit','Labor','Fiscal','FX'],DIMENSIONS=['Level','Direction','Momentum','Surprise','Stress','Confidence'];
const TYPES=['growth','quality','cyclical','defensive'],METRICS=['revenue_cagr_3y','roic'],STATES=['LIVE','STALE','NOT_AVAILABLE'];
const REASONS=['NO_ELIGIBLE_INPUT','SOURCE_NOT_AVAILABLE','SYNTHETIC_INPUT_NOT_PUBLIC','SOURCE_AFTER_AS_OF','STALE_INPUT','UPSTREAM_NOT_AVAILABLE','TYPE_ENGINE_PENDING_MERGE','CRITERIA_UNDEFINED','PUBLIC_FX_EXCLUDED','UNAPPROVED_ENGINE_INPUT_MAPPING'];
const LEVEL={Growth:['BEA:NIPA:T10106:1:Q'],Inflation:['BLS:CUSR0000SA0','BLS:CUUR0000SA0'],Labor:['BLS:CES0000000001','BLS:LNS14000000'],'Monetary Policy':['TREASURY:daily_treasury_yield_curve:BC_10YEAR']};
const REGISTRY={'BLS:CUSR0000SA0':['BLS','Inflation'],'BLS:CUUR0000SA0':['BLS','Inflation'],'BLS:CES0000000001':['BLS','Labor'],'BLS:LNS14000000':['BLS','Labor'],'BEA:NIPA:T10106:1:Q':['BEA','Growth'],'BEA:NIPA:T10101:1:Q':['BEA','Growth'],'TREASURY:daily_treasury_yield_curve:BC_10YEAR':['TREASURY','Monetary Policy']};
// Macro v0 Growth/Inflation inputs (user decision 2026-10-11): defaults, v0 · UNCALIBRATED, editable later.
const V0={config:{id:'MACRO_V0_GROWTH_INFLATION/1',marker:'v0 · UNCALIBRATED',calibration:'UNCALIBRATED',status:'DEFAULT_EDITABLE',decided_on:'2026-10-11'},
 meta:{Growth:{agency:'BEA',source_series_id:'BEA:NIPA:T10101:1:Q',source_series_code:'A191RL',frequency:'Q',seasonal_adjustment:'SAAR',transform:'PUBLISHED_PERCENT_DIV_100'},Inflation:{agency:'BLS',source_series_id:'BLS:CUUR0000SA0',source_series_code:'CUUR0000SA0',frequency:'M',seasonal_adjustment:'NSA',transform:'YOY_INDEX_RATIO_MINUS_1'}},
 keys:{Growth:['state','value','period','published_percent','agency','source_series_id','source_series_code','frequency','seasonal_adjustment','transform','release_at','release_basis','acquired_at','source_sha256','reason_codes'],Inflation:['state','value','period','base_period','index_value','base_index_value','agency','source_series_id','source_series_code','frequency','seasonal_adjustment','transform','release_at','release_basis','acquired_at','source_sha256','reason_codes']},
 detail:['value','period','published_percent','base_period','index_value','base_index_value'],
 reasons:['SOURCE_NOT_COLLECTED','SOURCE_NOT_AVAILABLE','SOURCE_KEY_NOT_CONFIGURED','SYNTHETIC_INPUT_NOT_PUBLIC','SOURCE_AFTER_AS_OF','INVALID_RECEIPT','PROVIDER_ERROR','SCHEMA_MISMATCH','MISSING_SOURCE','INVALID_VALUE','CONFLICTING_DUPLICATE','BASE_MONTH_MISSING','AXIS_NOT_AVAILABLE','EIGHT_AXIS_MAPPING_NOT_ADOPTED']};
// Macro v0 raw display of the remaining axes (user decision 2026-10-11): values only, no state/threshold/regime; FX never public.
const RAW={config:{id:'MACRO_V0_RAW_AXES/1',marker:'v0 · 원자료 표시 · 국면 판정 보류',calibration:'UNCALIBRATED',status:'RAW_DISPLAY_ONLY',decided_on:'2026-10-11'},
 axes:['Labor','Monetary Policy','Liquidity','Credit','Fiscal','FX'],
 meta:{Labor:{agency:'BLS',source_series_id:'BLS:LNS14000000',frequency:'M',seasonal_adjustment:'SA',transform:'PUBLISHED_PERCENT_DIV_100',value_unit:'RATIO'},'Monetary Policy':{agency:'FED_H15',source_series_id:'FED:H15:RIFSPFF_N.B',frequency:'B',seasonal_adjustment:'NSA',transform:'MONTHLY_MEAN_PERCENT_DIV_100',value_unit:'RATIO'},Liquidity:{agency:'FED_H41',source_series_id:'FED:H41:TOTAL_ASSETS_LESS_ELIMINATIONS:WEDNESDAY_LEVEL',frequency:'W',seasonal_adjustment:'NSA',transform:'RATIO_TO_52_WEEKS_EARLIER_MINUS_1',value_unit:'RATIO'},Credit:{agency:'FED_H8',source_series_id:'FED:H8:BANK_CREDIT:ALL_COMMERCIAL_BANKS:SA:MONTHLY',frequency:'M',seasonal_adjustment:'SA',transform:'RATIO_TO_12_MONTHS_EARLIER_MINUS_1',value_unit:'RATIO'},Fiscal:{agency:'TREASURY_MTS',source_series_id:'TREASURY:MTS:mts_table_1:current_month_dfct_sur_amt',frequency:'M',seasonal_adjustment:'NSA',transform:'TRAILING_12_MONTH_SUM',value_unit:'CURRENCY_AS_PUBLISHED'},FX:{agency:'FED_H10',source_series_id:'FED:H10:JRXWTFB_N.M',frequency:'M',seasonal_adjustment:'NSA',transform:'RATIO_TO_12_MONTHS_EARLIER_MINUS_1',value_unit:'RATIO'}},
 fixed:{Labor:'LNS14000000','Monetary Policy':'RIFSPFF_N.B',Fiscal:'current_month_dfct_sur_amt',FX:'JRXWTFB_N.M'},matched:{Liquidity:/^H41\/H41\/[A-Z0-9_.]{1,40}$/,Credit:/^H8\/H8\/[A-Z0-9_.]{1,40}$/},
 keys:['state','value','value_unit','period','base_period','published_value','base_value','observation_count','agency','source_series_id','source_series_code','frequency','seasonal_adjustment','transform','release_at','release_basis','acquired_at','source_sha256','reason_codes'],
 detail:['value','period','base_period','published_value','base_value','observation_count'],
 reasons:['SOURCE_NOT_COLLECTED','SOURCE_NOT_AVAILABLE','SERIES_NOT_CONFIGURED','SYNTHETIC_INPUT_NOT_PUBLIC','SOURCE_AFTER_AS_OF','PROVIDER_ERROR','SCHEMA_MISMATCH','SERIES_NOT_FOUND','MISSING_SOURCE','INVALID_VALUE','CONFLICTING_DUPLICATE','BASE_PERIOD_MISSING','INCOMPLETE_PERIOD','PUBLIC_FX_EXCLUDED','REGIME_JUDGEMENT_DEFERRED','SOURCE_HELD']};
const MAX=2*1024*1024,hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v),number=v=>typeof v==='number'&&Number.isFinite(v);
function need(v){if(!v)throw Error('PUBLIC_SCREEN_INVALID');}
function object(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}
function keys(v,ks){need(object(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k)));}
function clock(v){need(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v));const n=Date.parse(v);need(Number.isFinite(n));return n;}
function day(v){need(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v);return v;}
function thirteenFDetails(d,r,cut){
 if(d===null){need(r.state==='NOT_AVAILABLE');return;}
 keys(d,['scope','previous','current']);need(r.state!=='NOT_AVAILABLE'&&d.scope==='SEC_REPORTED_LONG_SH_NONOPTION');
 for(const side of ['previous','current']){const snap=d[side];keys(snap,['filing_date','reported_holdings']);need(day(snap.filing_date)>=r[side+'_quarter']&&snap.filing_date<=new Date(cut).toISOString().slice(0,10)&&Array.isArray(snap.reported_holdings)&&snap.reported_holdings.length<=30000);const seen=new Set();
  for(const h of snap.reported_holdings){keys(h,['cusip','security_key','issuer_names','reported_quantity','reported_value','reported_value_basis']);need(typeof h.cusip==='string'&&/^[0-9A-Z*@#]{9}$/.test(h.cusip)&&hash(h.security_key)&&!seen.has(h.security_key));seen.add(h.security_key);
   need(Number.isSafeInteger(h.reported_quantity)&&h.reported_quantity>0&&Number.isSafeInteger(h.reported_value)&&h.reported_value>=0&&['USD_DOLLARS','USD_THOUSANDS'].includes(h.reported_value_basis));
   need(Array.isArray(h.issuer_names)&&h.issuer_names.length>0&&h.issuer_names.length<=100&&new Set(h.issuer_names).size===h.issuer_names.length&&h.issuer_names.every(n=>typeof n==='string'&&n.length>0&&n.length<=150&&/^[A-Za-z0-9 !\\#$(),.:;`='\-{}|/&]+$/.test(n)));}
 }
}
function aggregate(states){return states.includes('LIVE')?'LIVE':states.includes('STALE')?'STALE':'NOT_AVAILABLE';}
function score(v,max=100){need(v===null||number(v)&&v>=0&&v<=max);}
// Optional 13F manager verification records: exact SEC name + recent 13F-HR, else NOT_AVAILABLE with a fixed reason.
const MANAGER_KEYS=['id','cik','state','reason_code','matched_name','verified_at','latest_13f_accession','capture_reason','comparison_reasons'];
const MANAGER_REASONS=['CIK_NOT_CONFIGURED','SUBMISSIONS_UNAVAILABLE','SUBMISSIONS_INVALID','CIK_MISMATCH','NAME_MISMATCH','NO_RECENT_13F_HR'];
const CAPTURE_REASONS=['INSUFFICIENT_13F_HISTORY','FILING_INDEX_UNAVAILABLE','INFOTABLE_NOT_IDENTIFIED','COVER_UNAVAILABLE','COVER_INVALID','INFOTABLE_UNAVAILABLE','PUBLIC_SIZE_LIMIT'];
function managerRecords(list,cut){need(Array.isArray(list)&&list.length<=20);const ids=new Set(),verified=new Set();
 for(const m of list){keys(m,MANAGER_KEYS);need(typeof m.id==='string'&&/^[a-z][a-z0-9_]{0,47}$/.test(m.id)&&!ids.has(m.id));ids.add(m.id);
  need(m.cik===null||typeof m.cik==='string'&&/^\d{10}$/.test(m.cik)&&Number(m.cik)>0);
  need(Array.isArray(m.comparison_reasons)&&m.comparison_reasons.length<=16&&new Set(m.comparison_reasons).size===m.comparison_reasons.length&&m.comparison_reasons.every(r=>typeof r==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(r)));
  if(m.state==='VERIFIED'){need(m.cik!==null&&!verified.has(m.cik)&&m.reason_code===null&&typeof m.matched_name==='string'&&m.matched_name.length>0&&m.matched_name.length<=150&&!/[\u0000-\u001f<>]/.test(m.matched_name)&&clock(m.verified_at)<=cut&&typeof m.latest_13f_accession==='string'&&/^\d{10}-\d{2}-\d{6}$/.test(m.latest_13f_accession)&&(m.capture_reason===null||CAPTURE_REASONS.includes(m.capture_reason)));verified.add(m.cik);}
  else need(m.state==='NOT_AVAILABLE'&&MANAGER_REASONS.includes(m.reason_code)&&m.matched_name===null&&m.verified_at===null&&m.latest_13f_accession===null&&m.capture_reason===null&&!m.comparison_reasons.length&&(m.reason_code==='CIK_NOT_CONFIGURED')===(m.cik===null));}
 return verified;}
function dec(v){return typeof v==='string'&&/^[+-]?\d+(?:\.\d+)?$/.test(v)&&Number.isFinite(Number(v));}
function macroV0(b,sources,fresh,states){
 keys(b,['config','axes','engine','regime']);keys(b.config,Object.keys(V0.config));for(const[k,v]of Object.entries(V0.config))need(b.config[k]===v);keys(b.axes,['Growth','Inflation']);
 for(const axis of ['Growth','Inflation']){const r=b.axes[axis];keys(r,V0.keys[axis]);for(const[k,v]of Object.entries(V0.meta[axis]))need(r[k]===v);
  need(STATES.includes(r.state)&&r.release_at===null&&r.release_basis==='NOT_VERIFIED'&&Array.isArray(r.reason_codes)&&r.reason_codes.length<=4&&r.reason_codes.every(c=>V0.reasons.includes(c))&&(r.acquired_at===null)===(r.source_sha256===null));
  let stamp=null;if(r.source_sha256!==null){need(hash(r.source_sha256));stamp=clock(r.acquired_at);need(sources.get(r.agency+':'+r.source_sha256)===stamp);}
  if(r.state==='NOT_AVAILABLE')need(V0.keys[axis].filter(k=>V0.detail.includes(k)).every(k=>r[k]===null)&&r.reason_codes.length>0);
  else{need(stamp!==null&&r.reason_codes.length===0&&r.state===fresh(stamp)&&dec(r.value));
   if(axis==='Growth')need(typeof r.period==='string'&&/^\d{4}Q[1-4]$/.test(r.period)&&dec(r.published_percent)&&Math.abs(Number(r.value)-Number(r.published_percent)/100)<1e-12);
   else need(typeof r.period==='string'&&/^\d{4}-(?:0[1-9]|1[0-2])$/.test(r.period)&&r.base_period===String(Number(r.period.slice(0,4))-1).padStart(4,'0')+r.period.slice(4)&&dec(r.index_value)&&dec(r.base_index_value)&&Number(r.base_index_value)>0&&Math.abs(Number(r.value)-(Number(r.index_value)/Number(r.base_index_value)-1))<1e-9);}
  states.push(r.state);}
 const e=b.engine;keys(e,['name','version','state','rule_label','reason_codes']);need(e.name==='MacroEngine'&&e.version==='v0.1.1'&&Array.isArray(e.reason_codes));
 if(Object.values(b.axes).some(r=>r.state==='NOT_AVAILABLE'))need(e.state==='NOT_AVAILABLE'&&e.rule_label===null&&JSON.stringify(e.reason_codes)==='["AXIS_NOT_AVAILABLE"]');
 else need(({NEUTRAL:'NORMAL',EXPANSION:'NORMAL',STAGFLATION_RISK:'WARNING',INFLATION_SHOCK:'EMERGENCY'})[e.rule_label]===e.state&&e.reason_codes.length===0);
 keys(b.regime,['state','value','reason_codes']);need(b.regime.state==='NOT_AVAILABLE'&&b.regime.value===null&&JSON.stringify(b.regime.reason_codes)==='["EIGHT_AXIS_MAPPING_NOT_ADOPTED"]');
}
function monthBack(period,n){const i=Number(period.slice(0,4))*12+Number(period.slice(5,7))-1-n;return String(Math.floor(i/12)).padStart(4,'0')+'-'+String(i%12+1).padStart(2,'0');}
function macroRaw(b,sources,fresh,states){
 keys(b,['config','axes','regime']);keys(b.config,Object.keys(RAW.config));for(const[k,v]of Object.entries(RAW.config))need(b.config[k]===v);
 keys(b.regime,['state','value','reason_codes']);need(b.regime.state==='NOT_AVAILABLE'&&b.regime.value===null&&JSON.stringify(b.regime.reason_codes)==='["REGIME_JUDGEMENT_DEFERRED"]');
 keys(b.axes,RAW.axes);const month=/^\d{4}-(?:0[1-9]|1[0-2])$/;
 for(const axis of RAW.axes){const r=b.axes[axis];keys(r,RAW.keys);for(const[k,v]of Object.entries(RAW.meta[axis]))need(r[k]===v);
  need(STATES.includes(r.state)&&r.release_at===null&&r.release_basis==='NOT_VERIFIED'&&Array.isArray(r.reason_codes)&&r.reason_codes.length<=4&&r.reason_codes.every(c=>RAW.reasons.includes(c))&&(r.acquired_at===null)===(r.source_sha256===null));
  if(axis==='FX')need(r.state==='NOT_AVAILABLE'&&JSON.stringify(r.reason_codes)==='["PUBLIC_FX_EXCLUDED"]'&&r.source_sha256===null);
  if(Object.hasOwn(RAW.fixed,axis))need(r.source_series_code===RAW.fixed[axis]);
  let stamp=null;if(r.source_sha256!==null){need(hash(r.source_sha256));stamp=clock(r.acquired_at);need(sources.get(r.agency+':'+r.source_sha256)===stamp);}
  if(r.state==='NOT_AVAILABLE'){need(RAW.detail.every(k=>r[k]===null)&&r.reason_codes.length>0);if(RAW.matched[axis])need(r.source_series_code===null);}
  else{need(stamp!==null&&r.reason_codes.length===0&&r.state===fresh(stamp)&&dec(r.value)&&typeof r.period==='string');
   if(RAW.matched[axis])need(typeof r.source_series_code==='string'&&RAW.matched[axis].test(r.source_series_code));
   if(r.transform==='PUBLISHED_PERCENT_DIV_100'||r.transform==='MONTHLY_MEAN_PERCENT_DIV_100'){need(month.test(r.period)&&r.base_period===null&&r.base_value===null&&dec(r.published_value)&&Math.abs(Number(r.value)-Number(r.published_value)/100)<1e-12);need(axis==='Labor'?r.observation_count===null:Number.isInteger(r.observation_count)&&r.observation_count>=1&&r.observation_count<=23);}
   else if(r.transform==='TRAILING_12_MONTH_SUM')need(month.test(r.period)&&r.base_period===monthBack(r.period,11)&&r.observation_count===12&&r.published_value===null&&r.base_value===null);
   else{if(axis==='Liquidity'){day(r.period);need(new Date(r.period+'T00:00:00Z').getUTCDay()===3&&r.base_period===new Date(Date.parse(r.period+'T00:00:00Z')-364*864e5).toISOString().slice(0,10));}
    else need(month.test(r.period)&&r.base_period===monthBack(r.period,12));
    need(r.observation_count===null&&dec(r.published_value)&&dec(r.base_value)&&Number(r.published_value)>0&&Number(r.base_value)>0&&Math.abs(Number(r.value)-(Number(r.published_value)/Number(r.base_value)-1))<1e-9);}}
  states.push(r.state);}
}
function validate(name,p){
 need(Object.hasOwn(FILES,name)&&new TextEncoder().encode(JSON.stringify(p)).length<=MAX);
 keys(p,['schema_version','kind','as_of','state','sources','reason_codes','freshness_basis','stale_after_seconds','data']);
 need(p.schema_version===1&&p.kind===FILES[name]&&STATES.includes(p.state)&&p.freshness_basis==='SOURCE_ACQUISITION'&&number(p.stale_after_seconds)&&p.stale_after_seconds>0);
 const cut=clock(p.as_of),fresh=stamp=>cut-stamp>p.stale_after_seconds*1000?'STALE':'LIVE';
 need(Array.isArray(p.reason_codes)&&p.reason_codes.every(r=>REASONS.includes(r))&&Array.isArray(p.sources)&&p.sources.length<=10000);
 const agencies=name==='macro-screen.json'?['BLS','BEA','TREASURY','FED_H41','FED_H8','FED_H10','TREASURY_MTS','FED_H15']:name==='sec-13f-changes.json'?['SEC_13F']:['SEC_COMPANYFACTS','SEC_SUBMISSIONS'],sources=new Map(),states=[];
 for(const s of p.sources){keys(s,['agency','sha256','acquired_at']);need(agencies.includes(s.agency)&&hash(s.sha256));const stamp=clock(s.acquired_at),key=s.agency+':'+s.sha256;need(stamp<=cut&&(!sources.has(key)||sources.get(key)===stamp));sources.set(key,stamp);}
 function refs(row,map){need(object(row.source_hashes)&&Object.keys(row.source_hashes).every(k=>Object.hasOwn(map,k)));for(const [key,value]of Object.entries(row.source_hashes))need(hash(value)&&sources.has(map[key]+':'+value));if(row.state!=='NOT_AVAILABLE'){keys(row.source_hashes,Object.keys(map));const last=Object.keys(map).at(-1);need(row.state===fresh(sources.get(map[last]+':'+row.source_hashes[last])));}}
 const d=p.data;
 if(name==='sec-qg-factors.json'||name==='company-types-pricefree.json'||name==='sec-filing-windows.json'){
  keys(d,name==='sec-filing-windows.json'?['companies']:['companies','method_status','availability_basis']);keys(d.companies,IDS);
  if(name!=='sec-filing-windows.json')need(d.method_status==='PROVISIONAL_UNCALIBRATED'&&d.availability_basis==='OBSERVED_CAPTURE_ONLY');
  for(const r of Object.values(d.companies)){
   keys(r,name==='sec-qg-factors.json'?['state','factors','source_hashes']:name==='company-types-pricefree.json'?['state','memberships','config_version','source_hashes',...(Object.hasOwn(r,'metrics')?['metrics']:[])]:['state','role','confirmed_earnings_date','groups','source_hashes',...(Object.hasOwn(r,'earnings_confirmation')?['earnings_confirmation']:[]),...(Object.hasOwn(r,'qgv2_ttm_periods')?['qgv2_ttm_periods']:[])]);need(STATES.includes(r.state));states.push(r.state);refs(r,{companyfacts:'SEC_COMPANYFACTS',submissions:'SEC_SUBMISSIONS'});
   if(name==='sec-qg-factors.json'){keys(r.factors,FACTORS);for(const f of Object.values(r.factors)){keys(f,['score','state']);score(f.score);need(STATES.includes(f.state)&&(f.state==='NOT_AVAILABLE')===(f.score===null)&&['NOT_AVAILABLE',r.state].includes(f.state));}need(r.state===aggregate(Object.values(r.factors).map(f=>f.state)));}
   else if(name==='company-types-pricefree.json'){keys(r.memberships,TYPES);need([null,'type_config/1'].includes(r.config_version));Object.values(r.memberships).forEach(v=>score(v,1));need((r.state==='NOT_AVAILABLE')===Object.values(r.memberships).every(v=>v===null));if(Object.hasOwn(r,'metrics')){keys(r.metrics,METRICS);for(const v of Object.values(r.metrics))need(v===null||number(v)&&Math.abs(v)<=100);}}
   else{need(r.role==='ESTIMATED_PATTERN_NOT_CONFIRMED'&&Array.isArray(r.groups)&&(r.state==='NOT_AVAILABLE')===(r.groups.length===0));for(const g of r.groups){keys(g,['form','report_month_day','observation_count','observed_filing_windows']);need(['10-K','10-Q'].includes(g.form));day('2000-'+g.report_month_day);need(Number.isSafeInteger(g.observation_count)&&g.observation_count>0&&Array.isArray(g.observed_filing_windows));for(const w of g.observed_filing_windows){keys(w,['month','day_min','day_max','count']);need(Object.values(w).every(Number.isSafeInteger)&&w.month>=1&&w.month<=12&&w.day_min>=1&&w.day_min<=w.day_max&&w.day_max<=31&&w.count>0);}}confirmation(r,cut);if(Object.hasOwn(r,'qgv2_ttm_periods')){keys(r.qgv2_ttm_periods,['revenue','ebit']);keys(r.source_hashes,['companyfacts','submissions']);need(Object.values(r.qgv2_ttm_periods).some(v=>v!==null));for(const v of Object.values(r.qgv2_ttm_periods))if(v!==null)need(Date.parse(day(v)+'T00:00:00Z')<=cut);}}
  }
 }else if(name==='macro-screen.json'){
  keys(d,['axes','dimensions','cells','observations','regime','pit_status',...['growth_inflation_v0','raw_axes_v0','macro_lights_v1'].filter(k=>object(d)&&Object.hasOwn(d,k))]);need(JSON.stringify(d.axes)===JSON.stringify(AXES)&&JSON.stringify(d.dimensions)===JSON.stringify(DIMENSIONS)&&d.regime===null&&['OBSERVED_BOUND_ONLY','NOT_VERIFIED'].includes(d.pit_status)&&Array.isArray(d.cells)&&d.cells.length===48&&Array.isArray(d.observations)&&d.observations.length<=10000);
  for(const [i,c]of d.cells.entries()){keys(c,['axis','dimension','state']);need(c.axis===AXES[Math.floor(i/6)]&&c.dimension===DIMENSIONS[i%6]&&['RAW_EVIDENCE','NOT_AVAILABLE'].includes(c.state)&&(c.dimension==='Level'||c.state==='NOT_AVAILABLE')&&(c.axis!=='FX'||c.state==='NOT_AVAILABLE'));}
  for(const o of d.observations){keys(o,['provider','axis','source_id','observation_period','value','unit','unit_scale','binding_sha256','available_at','source_response_sha256']);need(agencies.includes(o.provider)&&AXES.includes(o.axis)&&o.axis!=='FX'&&typeof o.source_id==='string'&&/^[A-Za-z0-9_:. -]{1,80}$/.test(o.source_id)&&typeof o.observation_period==='string'&&/^\d{4}(?:Q[1-4]|-\d{2}(?:-\d{2})?)$/.test(o.observation_period)&&typeof o.value==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(o.value)&&Number.isFinite(Number(o.value))&&typeof o.unit==='string'&&(['index 1982-84=100','thousands','percent','Percent','Billions','Currency','Millions of USD'].includes(o.unit)||/^Billions of [Cc]hained /.test(o.unit))&&hash(o.binding_sha256));if(['BLS','BEA','TREASURY'].includes(o.provider))need(REGISTRY[o.source_id]?.[0]===o.provider&&REGISTRY[o.source_id]?.[1]===o.axis);else need(o.source_id===o.provider+'_SUPPLIED_BINDING'&&({FED_H41:'Liquidity',FED_H8:'Credit',TREASURY_MTS:'Fiscal'})[o.provider]===o.axis);keys(o.unit_scale,['kind','value']);const s=o.unit_scale;need(s.kind==='UNSPECIFIED'?s.value===null:s.kind==='POWER_OF_TEN'?Number.isInteger(s.value)&&Math.abs(s.value)<=30:s.kind==='MULTIPLIER'&&typeof s.value==='string'&&number(Number(s.value))&&Number(s.value)>0);const stamp=clock(o.available_at);need(stamp<=cut&&hash(o.source_response_sha256)&&sources.get(o.provider+':'+o.source_response_sha256)===stamp);states.push(fresh(stamp));}
  const present=new Set(d.observations.map(o=>o.source_id));for(const c of d.cells){const eligible=LEVEL[c.axis]?LEVEL[c.axis].every(id=>present.has(id)):d.observations.some(o=>o.axis===c.axis);need(c.state===(c.dimension==='Level'&&eligible?'RAW_EVIDENCE':'NOT_AVAILABLE'));}
  need(d.pit_status===(d.observations.length?'OBSERVED_BOUND_ONLY':'NOT_VERIFIED'));
  if(Object.hasOwn(d,'growth_inflation_v0'))macroV0(d.growth_inflation_v0,sources,fresh,states);
  if(Object.hasOwn(d,'raw_axes_v0'))macroRaw(d.raw_axes_v0,sources,fresh,states);
  if(Object.hasOwn(d,'macro_lights_v1')){const L=lightsApi();need(L!==null);L.requirePublicBlock(d.macro_lights_v1,sources,cut,p.stale_after_seconds,states,clock);}
 }else{
  need(object(d)&&Object.hasOwn(d,'reports')&&Object.hasOwn(d,'role')&&(Object.keys(d).length===2||Object.keys(d).length===3&&Object.hasOwn(d,'managers')));need(d.role==='REPORTED_QUANTITY_CHANGE_NOT_TRADES'&&Array.isArray(d.reports)&&d.reports.length<=20);
  const verified=Object.hasOwn(d,'managers')?managerRecords(d.managers,cut):null;
  for(const r of d.reports){keys(r,['manager_cik','previous_quarter','current_quarter','state','changes','source_hashes',...(Object.hasOwn(r,'details')?['details']:[])]);need((verified===null||verified.has(r.manager_cik))&&typeof r.manager_cik==='string'&&/^\d{10}$/.test(r.manager_cik)&&Number(r.manager_cik)>0&&day(r.previous_quarter)<day(r.current_quarter)&&r.current_quarter<=p.as_of.slice(0,10)&&STATES.includes(r.state)&&Array.isArray(r.changes)&&(r.state!=='NOT_AVAILABLE'||!r.changes.length));states.push(r.state);refs(r,{previous:'SEC_13F',current:'SEC_13F'});
   if(Object.hasOwn(r,'details'))thirteenFDetails(r.details,r,cut);
   for(const c of r.changes){keys(c,['cusip','security_key','unit','kind','reported_before','reported_after','reported_delta']);need(typeof c.cusip==='string'&&/^[0-9A-Z*@#]{9}$/.test(c.cusip)&&hash(c.security_key)&&['SH','PRN'].includes(c.unit)&&[c.reported_before,c.reported_after,c.reported_delta].every(Number.isSafeInteger)&&c.reported_before>=0&&c.reported_after>=0&&c.reported_delta===c.reported_after-c.reported_before);const a=c.reported_before,b=c.reported_after;need(c.kind===(a===0&&b>0?'NEW':b===0&&a>0?'EXIT':b>a&&a>0?'ADD':a>b&&b>0?'REDUCE':null));}
  }
 }
 need(p.state===aggregate(states));return p;
}
// One public file, read and checked exactly as load() does (20 s limit, MAX bytes, strict UTF-8, validate). LOADED with the
// payload; NOT_AVAILABLE when it could not be read (absent, network, timeout, too large); INVALID when it was read but refused.
// The caller's signal also stops it. Added 2026-12-05 so the new screen can read one file (MacroLights.load); load() is unchanged.
async function loadFile(view,name,{signal}={}){need(Object.hasOwn(FILES,name));const control=new AbortController(),timer=setTimeout(()=>control.abort(),20000),stop=()=>control.abort();if(signal){if(signal.aborted)control.abort();else signal.addEventListener('abort',stop,{once:true});}
 const none=Object.freeze({status:'NOT_AVAILABLE',payload:null});let text;
 try{const r=await view.fetch(name,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:control.signal});if(!r.ok)return none;const chunks=[];let size=0;if(r.body?.getReader){const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});try{while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>MAX){await reader.cancel();return none;}chunks.push(decoder.decode(item.value,{stream:true}));}chunks.push(decoder.decode());}finally{reader.releaseLock();}}else{const t=await r.text();if(new TextEncoder().encode(t).length>MAX)return none;chunks.push(t);}text=chunks.join('');}
 catch(_){return none;}finally{clearTimeout(timer);if(signal)signal.removeEventListener('abort',stop);}
 try{return Object.freeze({status:'LOADED',payload:validate(name,JSON.parse(text))});}catch(_){return Object.freeze({status:'INVALID',payload:null});}}
async function load(view){const result={};await Promise.all(Object.keys(FILES).map(async name=>{const r=await loadFile(view,name);if(r.payload)result[name]=r.payload;}));return result;}
// Earnings date (queue 2.2 a): estimated window -> confirmed only by an 8-K Item 2.02 released after the latest estimated period end (mirrors Python earnings_confirmation).
const CONFIRM_MAX_DAYS=120;
function latestPeriodEnd(groups,today){let best=null;const y=Number(today.slice(0,4));for(const g of groups||[])for(const year of [y-1,y]){const v=String(year).padStart(4,'0')+'-'+g.report_month_day,d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)continue;if(v<=today&&(best===null||v>best))best=v;}return best;}
const addDays=(v,n)=>new Date(Date.parse(v+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
function confirmation(r,cut){if(!Object.hasOwn(r,'earnings_confirmation')||r.earnings_confirmation===null){need(r.confirmed_earnings_date===null);return;}const c=r.earnings_confirmation;keys(c,['basis','period_end','accession','accepted_at']);
 need(r.state!=='NOT_AVAILABLE'&&c.basis==='SEC_8K_ITEM_2_02'&&typeof c.accession==='string'&&/^\d{10}-\d{2}-\d{6}$/.test(c.accession));const accepted=clock(c.accepted_at),today=new Date(cut).toISOString().slice(0,10),released=day(r.confirmed_earnings_date),acceptedDay=new Date(accepted).toISOString().slice(0,10);day(c.period_end);
 need(accepted<=cut&&latestPeriodEnd(r.groups,today)===c.period_end&&c.period_end<released&&released<=addDays(c.period_end,CONFIRM_MAX_DAYS)&&released<=today&&(acceptedDay===released||acceptedDay===addDays(released,1)));}
// Display status for the current quarter: CONFIRMED while the confirmation's period is still the latest estimated period end, otherwise the next ESTIMATED window.
function earningsStatus(record,now=new Date()){const today=now.toISOString().slice(0,10),c=record?.earnings_confirmation;if(c&&record.confirmed_earnings_date&&latestPeriodEnd(record.groups,today)===c.period_end)return{status:'CONFIRMED',date:record.confirmed_earnings_date,period_end:c.period_end,accession:c.accession,basis:c.basis};const w=nextFilingWindow(record,now);return w?{status:'ESTIMATED',window:w}:null;}
// Filing-pattern windows are estimated timing (ESTIMATED_PATTERN_NOT_CONFIRMED), never a confirmed date.
function windowDates(record,year){const out=[];for(const g of record?.groups||[])for(const w of g.observed_filing_windows||[]){const start=new Date(Date.UTC(year,w.month-1,w.day_min)),end=new Date(Date.UTC(year,w.month-1,w.day_max));if(start.getUTCMonth()!==w.month-1||end.getUTCMonth()!==w.month-1)continue;out.push({form:g.form,start,end});}return out;}
function nextFilingWindow(record,now=new Date()){const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());const all=[...windowDates(record,now.getUTCFullYear()),...windowDates(record,now.getUTCFullYear()+1)].filter(w=>w.end.getTime()>=today).sort((a,b)=>a.start-b.start||a.end-b.end);if(!all.length)return null;const w=all[0],md=d=>String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');return{form:w.form,start:md(w.start),end:md(w.end),days_until_start:Math.max(0,Math.round((w.start.getTime()-today)/86400000)),role:'ESTIMATED_PATTERN_NOT_CONFIRMED'};}
function windowThisWeek(record,now=new Date()){const w=nextFilingWindow(record,now);return w!==null&&w.days_until_start<=6;}
// 13F: reported quantity changes only. Investor stars are device choices; the app recommends no investors.
const STAR_KEY='investment.web.v1.investor-stars';
function readStars(storage){try{const v=JSON.parse(storage.getItem(STAR_KEY)||'[]');return Array.isArray(v)?v.filter(x=>typeof x==='string'&&/^\d{10}$/.test(x)).slice(0,50):[];}catch(_){return [];}}
function toggleStar(storage,cik){need(/^\d{10}$/.test(cik));const stars=readStars(storage),next=stars.includes(cik)?stars.filter(x=>x!==cik):[...stars,cik].slice(0,50);storage.setItem(STAR_KEY,JSON.stringify(next));return next;}
function bySecurity(reports){const map=new Map();for(const r of reports)for(const c of r.changes){if(!map.has(c.cusip))map.set(c.cusip,[]);map.get(c.cusip).push({manager_cik:r.manager_cik,kind:c.kind,reported_before:c.reported_before,reported_after:c.reported_after,unit:c.unit,current_quarter:r.current_quarter});}return [...map.entries()].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);}
// 13F manager styles come from the user-editable v0 config (manager-styles-v0.js): a general-assessment label, never a recommendation.
const LIMITS={ko:'13F 한계: 분기 종료 후 최대 45일 지연된 자료입니다. 미국 상장 주식(13F 대상 증권)의 매수 포지션만 담깁니다. 퀀트·매크로 기관은 13F가 전략 전체를 보여 주지 않아 참고용입니다.',en:'13F limits: filed up to 45 days after quarter end (delayed). Only long positions in US-listed equities (13F securities) are included. Quant and macro managers are reference only because 13F does not show their whole strategy.'};
const MANAGER_REASON_TEXT={CIK_NOT_CONFIGURED:['CIK 미설정','CIK not configured'],SUBMISSIONS_UNAVAILABLE:['SEC 조회 실패','SEC lookup failed'],SUBMISSIONS_INVALID:['SEC 응답 형식 오류','Invalid SEC response'],CIK_MISMATCH:['CIK 불일치','CIK mismatch'],NAME_MISMATCH:['SEC 등록명 불일치','SEC name mismatch'],NO_RECENT_13F_HR:['최근 13F-HR 없음','No recent 13F-HR'],VERIFICATION_NOT_RUN:['CIK 확인 전','CIK not verified yet']};
// Macro lights v1 (PLAYBOOK_V1 13-5) validator lives with the pure light functions; fail closed when it is absent.
function lightsApi(){try{const m=typeof module==='object'&&module.exports?require('./macro-lights.js'):globalThis.MacroLights;return m&&typeof m.requirePublicBlock==='function'?m:null;}catch(_){return null;}}
function quarterApi(){try{const q=typeof module==='object'&&module.exports?require('./thirteenf-quarter.js'):globalThis.ThirteenFQuarter;return q&&typeof q.summarizeReport==='function'?q:null;}catch(_){return null;}}
function managerStyles(){try{const c=typeof module==='object'&&module.exports?require('./manager-styles-v0.js'):globalThis.ManagerStylesV0;return c&&Array.isArray(c.managers)&&Array.isArray(c.styles)?c:null;}catch(_){return null;}}
// A configured manager shows reports only when the published record verified exactly its configured CIK.
function managerRows(config,p){if(!config)return [];const d=p&&p.data||{},records=new Map((d.managers||[]).map(m=>[m.id,m])),reports=d.reports||[];
 return config.managers.map(m=>{const rec=records.get(m.id)||null,same=!!rec&&rec.cik===m.candidate_cik,verified=same&&rec.state==='VERIFIED';
  return {manager:m,record:same?rec:null,verified,reason:verified?null:m.candidate_cik===null?'CIK_NOT_CONFIGURED':same?rec.reason_code:'VERIFICATION_NOT_RUN',report:verified?reports.find(r=>r.manager_cik===rec.cik)||null:null};});}
function filterManagerRows(rows,selected){const s=Array.isArray(selected)?selected:[];return s.length?rows.filter(r=>r.manager.styles.some(id=>s.includes(id))):rows;}
function render13F(section,p,el,en,{view='investor',storage=null,styles:selected=[],catalog=null,interests=[],rerender=()=>{}}={}){
 section.append(el('p',en?'Source SEC EDGAR · free · filed up to 45 days after quarter end (deadline, not a freshness guarantee)':'출처 SEC EDGAR·무료 · 분기 종료 후 최대 45일 제출 기한(최신성 보장 아님)',{class:'meta'}));
 section.append(el('p',en?'Before reading: only long positions held at quarter end are reported; no shorts, bonds or cash. Reported quantity changes, not actual trades or current holdings. Not an investment signal.':'읽기 전에: 분기 말 보유분만 담기고 공매도·채권·현금은 없습니다. 보고 수량 변화이며 실제 매매·현재 보유가 아닙니다. 투자 신호 아님.',{class:'banner','data-13f-warning':''}));
 section.append(el('p',en?LIMITS.en:LIMITS.ko,{class:'banner','data-13f-limits':''}));
 const stars=storage?readStars(storage):[],tabs=el('div',undefined,{class:'chips screen-tabs',role:'group'});for(const[id,label]of [['investor',en?'By investor':'투자자별'],['security',en?'By security':'종목별'],['overlap',en?'Overlap with mine':'내 종목과 겹침']]){const b=el('button',label,{type:'button','data-13f-view':id,'aria-pressed':String(view===id)});b.onclick=()=>rerender({view:id,styles:selected});tabs.append(b);}section.append(tabs);
 const reports=p.data.reports,config=managerStyles(),rows=managerRows(config,p),styleById=new Map((config?config.styles:[]).map(s=>[s.id,s])),label=s=>en?s.label_en:s.label_ko;
 const attached=new Set(rows.filter(r=>r.report).map(r=>r.report.manager_cik)),nameOf=cik=>{const row=rows.find(r=>r.report&&r.report.manager_cik===cik);return row?row.manager.display_name:cik;};
 if(!reports.length){section.append(el('p','NOT_AVAILABLE · '+(en?'No selected investor reports connected.':'연결된 투자자 보고서가 없습니다.'),{class:'empty'}));}
 const Q=quarterApi(),targets=Q?Q.targetSecurities(catalog):[],labelOf=id=>{const t=targets.find(x=>x.company_id===id);return t?(/^\d+$/.test(t.ticker)&&t.label?t.label:t.ticker):id.toUpperCase();};
 if(view==='overlap'){if(!Q){section.append(el('p','NOT_AVAILABLE · '+(en?'13F quarter view is not loaded.':'13F 분기 보기를 불러오지 못했습니다.'),{'data-13f-overlap':''}));return;}
  if(!catalog)section.append(el('p','NOT_AVAILABLE · CATALOG_NOT_AVAILABLE · '+(en?'Public TARGET catalog not loaded.':'공개 TARGET 목록을 불러오지 못했습니다.'),{class:'small','data-13f-catalog-na':''}));
  Q.renderOverlap(section,Q.targetOverlap(reports.map(r=>Q.summarizeReport(r,targets)),targets),{el,en,nameOf,labelOf,interests});return;}
 if(view==='security'){for(const[cusip,list]of bySecurity(reports)){const article=el('article',undefined,{'data-13f-security':cusip}),hit=targets.find(t=>t.cusip===cusip);article.append(el('h3',cusip+(hit?' · '+labelOf(hit.company_id)+' · TARGET':'')));for(const r of list)article.append(el('p',nameOf(r.manager_cik)+' · '+r.kind+' · '+r.reported_before+' → '+r.reported_after+' '+r.unit));section.append(article);}return;}
 if(!config)section.append(el('p','NOT_AVAILABLE · '+(en?'Manager style config is not loaded.':'기관 유형 설정을 불러오지 못했습니다.'),{class:'empty'}));
 else{section.append(el('p',(en?config.label_en:config.label_ko)+' · '+config.config_version,{class:'badge','data-13f-style-label':''}));
  const filter=el('div',undefined,{class:'chips style-filter',role:'group','aria-label':en?'Filter by style (any selected style matches)':'유형으로 거르기(선택한 유형 중 하나라도 해당)','data-13f-style-filter':''}),all=el('button',en?'All':'전체',{type:'button','data-13f-style-all':'','aria-pressed':String(!selected.length)});all.onclick=()=>rerender({view,styles:[]});filter.append(all);
  for(const s of config.styles){const on=selected.includes(s.id),b=el('button',label(s),{type:'button','data-13f-style':s.id,'aria-pressed':String(on)});b.onclick=()=>rerender({view,styles:on?selected.filter(x=>x!==s.id):[...selected,s.id]});filter.append(b);}section.append(filter);}
 const starButton=(cik,name)=>{const starred=cik!==null&&stars.includes(cik),star=el('button',starred?'★':'☆',{type:'button','data-investor-star':cik||'','aria-pressed':String(starred),'aria-label':(en?'Star investor ':'투자자 별표 ')+name});star.disabled=!storage||cik===null;star.onclick=()=>{try{toggleStar(storage,cik);}catch(_){}rerender({view,styles:selected});};return star;};
 const reportBody=(article,r)=>{if(Q){Q.renderReport(article,Q.summarizeReport(r,targets),{el,en,labelOf});return;}const counts={NEW:0,ADD:0,REDUCE:0,EXIT:0};for(const c of r.changes)if(Object.hasOwn(counts,c.kind))counts[c.kind]++;
  article.append(el('p',r.previous_quarter+' → '+r.current_quarter+' · '+r.state),el('p',Object.entries(counts).map(([k,v])=>k+' '+v).join(' · '),{class:'small'}));
  for(const c of r.changes)article.append(el('p',c.cusip+' · '+c.kind+' · '+c.reported_before+' → '+c.reported_after+' '+c.unit));};
 const panels=[];
 const managerCard=row=>{const m=row.manager,panelId='mgr-panel-'+m.id,article=el('article',undefined,{class:'mgr-card','data-13f-config-manager':m.id});if(row.report)article.setAttribute('data-13f-manager',row.report.manager_cik);
  const head=el('div',undefined,{class:'mgr-head'}),wrap=el('div',undefined,{class:'mgr-style'}),panel=el('div',undefined,{id:panelId,class:'style-panel',role:'region','aria-label':(en?'Style description: ':'유형 설명: ')+m.display_name,'data-style-panel':m.id}),controls=[];panel.hidden=true;
  const reference=m.styles.some(id=>styleById.get(id)&&styleById.get(id).reference_only);
  for(const id of m.styles){const s=styleById.get(id);controls.push(el('button',s?label(s):id,{type:'button',class:'style-badge'+(s&&s.reference_only?' reference':''),'aria-expanded':'false','aria-controls':panelId,'data-style-badge':id}));}
  const info=el('button','ⓘ',{type:'button',class:'style-info','aria-expanded':'false','aria-controls':panelId,'aria-label':(en?'Style description: ':'유형 설명 보기: ')+m.display_name,'data-style-info':m.id});controls.push(info);
  const set=(open,focus)=>{panel.hidden=!open;for(const c of controls)c.setAttribute('aria-expanded',String(open));if(!open&&focus)focus.focus();};
  for(const c of controls)c.onclick=()=>set(panel.hidden);panels.push({panel,close:()=>set(false,info)});
  panel.append(el('p',en?config.label_en:config.label_ko,{class:'small'}),el('p',en?m.description_en:m.description_ko,{'data-style-description':m.id}));
  if(reference)panel.append(el('p',en?'Quant/macro manager: 13F is reference only.':'퀀트·매크로 기관: 13F는 참고용입니다.',{class:'small'}));
  wrap.append(...controls);head.append(el('h3',m.display_name),wrap,starButton(m.candidate_cik,m.display_name),panel);article.append(head);
  if(reference)article.append(el('p',en?'Reference only':'참고용',{class:'badge partial','data-13f-reference':m.id}));
  if(!row.verified){article.append(el('p','NOT_AVAILABLE · '+row.reason+' · '+(MANAGER_REASON_TEXT[row.reason]||['',''])[en?1:0],{class:'badge NOT_AVAILABLE','data-13f-unverified':m.id}));return article;}
  const rec=row.record;article.append(el('p',(en?'SEC verified · ':'SEC 확인 · ')+rec.matched_name+' · CIK '+rec.cik+' · '+(en?'checked ':'확인 ')+rec.verified_at.slice(0,10)+' · '+(en?'latest 13F ':'최근 13F ')+rec.latest_13f_accession,{class:'small','data-13f-verified':m.id}));
  if(row.report){reportBody(article,row.report);if(row.report.state==='NOT_AVAILABLE'&&rec.comparison_reasons.length)article.append(el('p','NOT_AVAILABLE · '+rec.comparison_reasons.join(', '),{class:'small','data-13f-comparison':m.id}));}
  else article.append(el('p','NOT_AVAILABLE · '+(rec.capture_reason||(en?'No comparable report':'비교 가능한 보고서 없음')),{class:'small','data-13f-comparison':m.id}));
  return article;};
 const cards=filterManagerRows(rows,selected).map(row=>({cik:row.manager.candidate_cik,node:managerCard(row)}));
 // Reports outside the verified configured managers keep their bare CIK; they carry no style and are hidden while a style filter is on.
 if(!selected.length)for(const r of reports.filter(r=>!attached.has(r.manager_cik))){const article=el('article',undefined,{'data-13f-manager':r.manager_cik}),head=el('div',undefined,{class:'mgr-head'});head.append(el('h3',r.manager_cik),starButton(r.manager_cik,r.manager_cik));article.append(head);reportBody(article,r);cards.push({cik:r.manager_cik,node:article});}
 cards.map((c,i)=>({c,i,s:c.cik!==null&&stars.includes(c.cik)?0:1})).sort((a,b)=>a.s-b.s||a.i-b.i).forEach(({c})=>section.append(c.node));
 if(!cards.length)section.append(el('p','NOT_AVAILABLE · '+(en?'No manager matches the selected styles.':'선택한 유형에 해당하는 기관이 없습니다.'),{class:'empty','data-13f-filter-empty':''}));
 const doc=section.ownerDocument,onKey=e=>{if(!section.isConnected){doc.removeEventListener('keydown',onKey);return;}if(e.key==='Escape')for(const item of panels)if(!item.panel.hidden){e.preventDefault();item.close();}};doc.addEventListener('keydown',onKey);
 section.append(el('p',en?'Investor stars are stored only on this device and are included in the device backup (Settings). The app does not recommend investors; style labels are a general-assessment v0 classification you can edit.':'투자자 ★는 이 기기에만 저장되고 기기 백업(설정)에 포함됩니다. 앱이 투자자를 추천하지 않습니다. 유형 표시는 사용자가 수정할 수 있는 일반적 평가 기반 v0 분류입니다.',{class:'small'}));
}
// Government statistics, not prices. Engine output uses the existing v0.1.1 thresholds only; the regime stays NOT_AVAILABLE.
function renderMacroV0(b,el,en){const card=el('article',undefined,{class:'card','data-macro-v0':''});
 card.append(el('h3',en?'Growth · Inflation inputs':'Growth·Inflation 입력'),el('p',en?'v0 default · UNCALIBRATED (editable later)':'v0 기본값 · UNCALIBRATED (나중에 변경 가능)',{class:'badge','data-macro-v0-marker':b.config.marker}));
 const label={Growth:en?'published q/q annualized ÷ 100':'발표된 전기비 연율 ÷ 100',Inflation:en?'index ÷ same month a year earlier − 1':'지수 ÷ 전년 동월 지수 − 1'};
 for(const[axis,r]of Object.entries(b.axes)){const shown=r.state==='NOT_AVAILABLE'?'NOT_AVAILABLE · '+r.reason_codes.join(', '):r.period+' · '+r.value+' ('+(Number(r.value)*100).toFixed(2)+'%) · '+r.state;card.append(el('p',axis+' · '+r.source_series_id+' ('+r.source_series_code+' · '+r.seasonal_adjustment+' · '+label[axis]+') · '+shown,{'data-macro-v0-axis':axis,'data-macro-v0-state':r.state}));}
 // The v0.1.1 engine result is the previous rule: shown only under [자세히] as 이전 기준(v0.1.1) (macro lights v1 decide the state).
 const legacy=el('details',undefined,{'data-macro-v0-legacy':''});legacy.append(el('summary',en?'Details':'자세히'),el('p',(en?'Previous rule (v0.1.1) · MacroEngine ':'이전 기준(v0.1.1) · MacroEngine ')+b.engine.version+(en?' · existing thresholds, 2 axes: ':' · 기존 임계값·2축 결과: ')+b.engine.state+(b.engine.rule_label?' · '+b.engine.rule_label:''),{'data-macro-v0-engine':b.engine.state}));card.append(legacy);
 card.append(el('p',(en?'Regime ':'국면 ')+'NOT_AVAILABLE · '+(en?'8-axis mapping not adopted':'8축 대응표 미채택'),{'data-macro-v0-regime':b.regime.state}));
 card.append(el('p',en?'Release time not verified; acquisition time is the upper bound. Government statistics, not prices.':'발표 시각 미확인, 수집 시각이 상한입니다. 정부 통계이며 가격이 아닙니다.',{class:'small'}));return card;}
// Raw official values only, marked v0 · 원자료 표시 · 국면 판정 보류: no state, threshold or regime. FX stays excluded (price boundary).
function renderMacroRaw(b,el,en){const card=el('article',undefined,{class:'card','data-macro-raw':''});
 card.append(el('h3',en?'Other 6 axes · raw values':'나머지 6축 · 원자료'),el('p',b.config.marker,{class:'badge','data-macro-raw-marker':b.config.marker}));
 const label={PUBLISHED_PERCENT_DIV_100:en?'published % ÷ 100':'발표 % ÷ 100',MONTHLY_MEAN_PERCENT_DIV_100:en?'monthly mean of business days ÷ 100':'영업일 월평균 ÷ 100',RATIO_TO_52_WEEKS_EARLIER_MINUS_1:en?'level ÷ 52 weeks earlier − 1':'잔액 ÷ 52주 전 잔액 − 1',RATIO_TO_12_MONTHS_EARLIER_MINUS_1:en?'level ÷ 12 months earlier − 1':'수준 ÷ 12개월 전 수준 − 1',TRAILING_12_MONTH_SUM:en?'sum of latest 12 months, units as published':'최근 12개월 합계, 발표 단위 그대로'};
 const list=el('div',undefined,{class:'table-wrap'}),table=el('table'),head=el('tr'),body=el('tbody');
 for(const h of en?['Axis','Series · source','Transform','Period','Value','State','Acquired','Source sha256']:['축','Series · 출처','변환','기간','값','상태','수집 시각','원본 sha256'])head.append(el('th',h,{scope:'col'}));
 const thead=el('thead');thead.append(head);table.append(thead,body);list.append(table);
 for(const[axis,r]of Object.entries(b.axes)){const tr=el('tr',undefined,{'data-macro-raw-axis':axis,'data-macro-raw-state':r.state});
  const shown=r.state==='NOT_AVAILABLE'?'—':r.value_unit==='RATIO'?r.value+' ('+(Number(r.value)*100).toFixed(2)+'%)':r.value;
  const period=r.period===null?'—':(r.base_period?r.base_period+' → ':'')+r.period+(r.observation_count?' · n='+r.observation_count:'');
  // Owner 2026-11-23: a held axis (SOURCE_HELD) reads in words, never as a code.
  const held=r.state==='NOT_AVAILABLE'&&r.reason_codes.includes('SOURCE_HELD');
  const state=held?(en?'Held · provider path being retired':'보류 · 공급처 경로 폐지 예정'):r.state==='NOT_AVAILABLE'?'NOT_AVAILABLE · '+r.reason_codes.join(', '):r.state;
  for(const c of [axis,r.source_series_id+(r.source_series_code?' ('+r.source_series_code+')':'')+' · '+r.agency+' · '+r.seasonal_adjustment,label[r.transform]||r.transform,period,shown,state,r.acquired_at||'—',r.source_sha256?r.source_sha256.slice(0,12)+'…':'—'])tr.append(el('td',String(c)));
  body.append(tr);}
 card.append(list);
 card.append(el('p',(en?'Regime ':'국면 ')+'NOT_AVAILABLE · '+(en?'state judgement deferred':'국면 판정 보류'),{'data-macro-raw-regime':b.regime.state}));
 card.append(el('p',en?'FX is not shown: the public price boundary excludes price-derived values (PUBLIC_FX_EXCLUDED). Release time not verified; acquisition time is the upper bound.':'FX는 공개 가격 경계에 따라 표시하지 않습니다(PUBLIC_FX_EXCLUDED). 발표 시각 미확인, 수집 시각이 상한입니다.',{class:'small'}));return card;}
function mount(host,bundle,options={}){const {kind,companyId,companyIds,locale}=options;
 if(!host)return;const doc=host.ownerDocument,en=locale==='en-US',el=(tag,text,attrs={})=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;for(const[k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;},section=el('section',undefined,{class:'card','data-public-screen':kind});
 const title={qg:'Q·G leaf scores / Q·G 개별 점수',types:'Company types / 가격 불필요 유형',filings:'Filing windows / 실적 예상 시기',macro:'Macro / 매크로',thirteenf:'SEC 13F'};
 section.append(el('h2',title[kind]||kind));
 const name={qg:'sec-qg-factors.json',types:'company-types-pricefree.json',filings:'sec-filing-windows.json',macro:'macro-screen.json',thirteenf:'sec-13f-changes.json'}[kind],p=bundle?.[name];
 section.append(el('p',p?.state||'NOT_AVAILABLE',{class:'badge','data-public-state':p?.state||'NOT_AVAILABLE'}));
 if(!p){section.append(el('p',en?'Public input is not connected.':'공개 입력이 연결되지 않았습니다.',{class:'empty'}));host.replaceChildren(section);return;}
 const aged=Date.now()-Date.parse(p.as_of)>p.stale_after_seconds*1000;if(aged&&p.state!=='NOT_AVAILABLE')section.append(el('p','STALE · '+(en?'Acquisition refresh overdue':'수집 갱신 시각 경과'),{class:'warning','data-public-stale':''}));
 section.append(el('p',(en?'As of: ':'기준: ')+p.as_of,{class:'meta'}));
 if(kind==='qg'||kind==='types'){section.append(el('p',en?'Provisional · Uncalibrated · No prices':'보정 전·가격 미포함',{class:'badge'}),el('p','V · NOT_AVAILABLE'));const rows=companyId?[[companyId,p.data.companies[companyId]]]:Object.entries(p.data.companies).filter(([id])=>!companyIds||companyIds.includes(id));for(const[id,r]of rows){if(!r)continue;const article=el('article',undefined,{'data-screen-company':id});article.append(el('a',id.toUpperCase(),{href:'#company/'+encodeURIComponent(id)}));const values=kind==='qg'?Object.entries(r.factors).map(([k,v])=>[k,v.score]):Object.entries(r.memberships);const list=el('dl');for(const[k,v]of values)list.append(el('dt',k),el('dd',v===null?'NOT_AVAILABLE':String(v)));article.append(list);section.append(article);}}
 else if(kind==='filings'){section.append(el('p','확정일 아님',{class:'badge'}));const rows=companyId?[[companyId,p.data.companies[companyId]]]:Object.entries(p.data.companies).filter(([id])=>!companyIds||companyIds.includes(id));for(const[id,r]of rows){if(!r)continue;const article=el('article');article.append(el('a',id.toUpperCase(),{href:'#company/'+encodeURIComponent(id)}));if(!r.groups.length)article.append(el('p','NOT_AVAILABLE'));const status=earningsStatus(r),next=status&&status.status==='ESTIMATED'?status.window:null;if(status&&status.status==='CONFIRMED')article.append(el('p',(en?'Earnings release confirmed ':'실적 발표 확인 ')+status.date+' · 8-K Item 2.02',{'data-earnings-confirmed':status.date}));if(next)article.append(el('p',(en?'Next estimated window ':'다음 예상 시기 ')+next.start+'–'+next.end+' · '+(en?'estimated · not a confirmed date':'추정 · 확정일 아님'),{'data-next-window':next.start}));for(const g of r.groups)article.append(el('p',g.form+' · '+g.report_month_day+' · '+g.observed_filing_windows.map(w=>w.month+'/'+w.day_min+'–'+w.day_max+' ('+w.count+')').join(', ')));section.append(article);}}
 else if(kind==='macro'){section.append(el('p',en?'Raw evidence · Regime NOT_AVAILABLE':'원자료 참고 · 국면 NOT_AVAILABLE'));if(p.data.growth_inflation_v0)section.append(renderMacroV0(p.data.growth_inflation_v0,el,en));if(p.data.raw_axes_v0)section.append(renderMacroRaw(p.data.raw_axes_v0,el,en));const grid=el('div',undefined,{class:'axis-grid'});for(const axis of AXES){const card=el('article',undefined,{class:'card axis-card','data-macro-axis':axis});card.append(el('h3',axis));const list=el('dl');for(const c of p.data.cells.filter(c=>c.axis===axis)){list.append(el('dt',c.dimension),el('dd',c.state,{'data-macro-state':c.dimension}));}for(const o of p.data.observations.filter(o=>o.axis===axis))card.append(el('p',o.source_id+' · '+o.observation_period+' · '+o.value+' '+o.unit));card.append(list);grid.append(card);}section.append(grid);}
 else{let storage=null;try{storage=doc.defaultView.localStorage;storage.getItem(STAR_KEY);}catch(_){storage=null;}render13F(section,p,el,en,{...options,storage,rerender:patch=>mount(host,bundle,{...options,...patch})});}
 host.replaceChildren(section);
}
return Object.freeze({FILES,STAR_KEY,LIMITS,validate,load,loadFile,mount,nextFilingWindow,windowThisWeek,latestPeriodEnd,earningsStatus,readStars,toggleStar,bySecurity,managerStyles,managerRows,filterManagerRows});
});
