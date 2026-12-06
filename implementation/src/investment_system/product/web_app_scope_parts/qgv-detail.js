// Company QGV detail. Return display values from the publication and the SEC file it identifies.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.IS2ScopeParts ||= {}).qgvDetail = api;
})(globalThis, function () {
  'use strict';
  const SEC_FILE = 'sec-qgv2-official.json';
  const MAX_BYTES = 2 * 1024 * 1024;

  async function readSource(view, publication) {
    try {
      const response = await view.fetch(SEC_FILE, {
        mode: 'same-origin', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', cache: 'no-store',
      });
      if (response.status === 404) return { state: 'SOURCE_NOT_PUBLISHED' };
      if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES)
        return { state: 'SOURCE_UNAVAILABLE' };
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > MAX_BYTES) return { state: 'SOURCE_UNAVAILABLE' };
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const hex = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
      const pin = publication.inputs[0];
      if (hex !== pin.sha256) return { state: 'SOURCE_VERSION_DIFFERS' };
      const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const source = view.SecQgv2.toInputs(JSON.parse(decoded));
      if (source.as_of !== pin.as_of || source.calc_version !== pin.calc_version)
        return { state: 'SOURCE_VERSION_DIFFERS' };
      return { state: 'AVAILABLE', rows: source.records };
    } catch {
      return { state: 'SOURCE_UNAVAILABLE' };
    }
  }

  const metricLabels = Object.freeze({
    roic: '투하자본이익률(ROIC)',
    gross_profit_to_assets: '매출총이익 ÷ 자산',
    moat_proxy: '해자 대리값',
    accruals_to_assets: '발생액 ÷ 자산',
    fcf_to_net_income: 'FCF ÷ 순이익',
    net_debt_to_ebitda: '순부채 ÷ EBITDA',
    interest_coverage: '이자보상배율',
    dilution_3y: '3년 주식 수 증가',
    incremental_roic_5y: '5년 증분 ROIC',
    eps_cagr_3y: 'EPS 3년 연평균 성장',
    fcf_per_share_cagr_3y: '주당 FCF 3년 연평균 성장',
    incremental_roic_3y: '3년 증분 ROIC',
    revenue_cagr_3y: '매출 3년 연평균 성장',
    revenue_positive_growth_share: '매출이 늘어난 해의 비율',
    revenue_growth_volatility: '매출 성장 변동성',
    revenue_acceleration: '최근 매출 가속',
    roe: '자기자본이익률(ROE)',
    roa: '총자산이익률(ROA)',
    net_interest_income_to_assets: '순이자이익 ÷ 자산',
    equity_to_assets: '자본 ÷ 자산',
    incremental_roe_5y: '5년 증분 ROE',
    book_value_per_share_cagr_3y: '주당 장부가 3년 연평균 성장',
    incremental_roe_3y: '3년 증분 ROE',
    roic_avg_3y: 'ROIC 3년 평균',
    ebit_estimated_years: 'EBIT를 추정해 쓴 연수',
    ebit_estimated_fiscal_years: 'EBIT를 추정해 쓴 회계연도',
    moat_return_mean_5y: '수익률 5년 평균',
    moat_return_std_5y: '수익률 5년 표준편차',
    moat_return_years: '수익률 계산에 쓴 연수',
    operating_margin_std_5y_pp: '영업이익률 5년 변동',
    revenue_growth_std_5y: '매출 성장 5년 표준편차',
    revenue_ttm_growth: '최근 12개월 매출 성장',
    ebit_yield: 'EBIT 수익률',
    fcf_yield: 'FCF 수익률',
    own_history: '자기 과거 대비 위치',
    gap: '기대 격차',
    implied_growth: '주가에 담긴 성장률',
    realized_growth: '실제 성장률',
    per: 'PER',
    ev_ebitda: 'EV/EBITDA',
    peg: 'PEG',
    p_fcf: 'P/FCF',
    pbr: 'PBR',
    psr: 'PSR',
    dividend_yield: '배당수익률',
    revenue_volatility_5y_rank_pct: '5년 매출 성장률 변동성 백분위',
  });
  function metricLabel(id) {
    return Object.hasOwn(metricLabels, id) ? metricLabels[id] : null;
  }

  function describeMetrics(factor, record, definitions, state) {
    if (factor.startsWith('v_')) return { state: 'RAW_NOT_PUBLIC', metrics: [] };
    if (!record || !['LIVE', 'STALE'].includes(state)) return { state, metrics: [] };
    const spec = definitions[record.profile]?.[factor];
    if (!Array.isArray(spec)) return { state: 'SOURCE_UNAVAILABLE', metrics: [] };
    if (!spec.length) return { state: 'NOT_APPLICABLE_PROFILE', metrics: [] };
    return { state, metrics: spec.map(([id]) => {
      const value = record.metrics[id];
      return Number.isFinite(value) ? { id, label: metricLabel(id), value, state } : { id, label: metricLabel(id), value: null, state: 'METRIC_MISSING' };
    }) };
  }

  // The other SEC fields are descriptors from v2_factors, never additional official weights.
  const descriptors = {
    q_profitability: ['roic_avg_3y', 'ebit_estimated_years', 'ebit_estimated_fiscal_years'],
    q_moat_proxy: ['moat_return_mean_5y', 'moat_return_std_5y', 'moat_return_years'],
    q_financial_safety: ['operating_margin_std_5y_pp'],
    g_consistency: ['revenue_growth_std_5y', 'revenue_volatility_5y_rank_pct'],
    g_recent_acceleration: ['revenue_ttm_growth'],
  };
  const valueInputs = {
    v_earnings_yield: ['ebit_yield'],
    v_fcf_yield: ['fcf_yield'],
    v_vs_industry: ['ebit_yield'],
    v_vs_own_history: ['own_history'],
    v_expectation_check: ['gap', 'implied_growth', 'realized_growth'],
  };
  const multiples = {
    v_earnings_yield: ['per','ev_ebitda','peg'], v_fcf_yield: ['p_fcf'],
    v_vs_industry: ['pbr','psr'], shareholder_return: ['dividend_yield'],
  };
  const units = {
    per: 'MULTIPLE', ev_ebitda: 'MULTIPLE', peg: 'MULTIPLE', p_fcf: 'MULTIPLE',
    pbr: 'MULTIPLE', psr: 'MULTIPLE', dividend_yield: 'PERCENT',
    interest_coverage: 'MULTIPLE', net_debt_to_ebitda: 'MULTIPLE',
    fcf_to_net_income: 'MULTIPLE', moat_return_years: 'COUNT', ebit_estimated_years: 'COUNT',
    ebit_estimated_fiscal_years: 'FISCAL_YEARS', operating_margin_std_5y_pp: 'PERCENTAGE_POINTS',
    revenue_volatility_5y_rank_pct: 'PERCENTILE_0_100', own_history: 'PERCENTILE_0_100',
  };
  function period(id) {
    if (Object.values(multiples).some(ids => ids.includes(id))) return 'VALUATION_AS_OF';
    if (id.startsWith('ebit_estimated_')) return 'LAST_6_FISCAL_YEARS';
    if (id === 'revenue_acceleration') return 'TTM_YOY_MINUS_3Y_CAGR';
    if (id === 'revenue_ttm_growth') return 'TTM_YOY';
    if (id === 'own_history') return 'FISCAL_PERIODS_WITH_MATCHED_MONTH_CLOSE';
    if (id === 'realized_growth') return '3_FISCAL_YEARS';
    if (['gap', 'implied_growth', 'ebit_yield', 'fcf_yield'].includes(id)) return 'VALUATION_AS_OF';
    if (id.includes('3y')) return '3_FISCAL_YEARS';
    if (id.includes('5y') || id.startsWith('moat_') || ['revenue_growth_volatility', 'revenue_positive_growth_share'].includes(id))
      return '5_FISCAL_YEARS';
    return 'LATEST_FISCAL_YEAR';
  }

  function definitions(reader, factor, profile) {
    const meta = (id, officialInput, applicable, role) => ({
      id, label: metricLabel(id), officialInput, applicable, role, unit: units[id] || 'RATIO', period: period(id),
    });
    if (Object.hasOwn(valueInputs, factor) || factor === 'shareholder_return') {
      const active = (valueInputs[factor] || []).map(id => meta(id, profile === 'GENERAL' &&
        !['realized_growth','implied_growth'].includes(id), profile === 'GENERAL', 'VALUATION_INPUT'));
      return active.concat((multiples[factor] || []).map(id => meta(id, false, true, 'PERSONAL_MULTIPLE')));
    }
    const specs = reader?.SUBMETRICS || {};
    const active = new Set((specs[profile]?.[factor] || []).map(entry => entry[0]));
    const candidates = new Set(Object.values(specs).flatMap(p => (p[factor] || []).map(entry => entry[0])));
    const items = Array.from(candidates, id => meta(id, active.has(id), active.has(id), 'FACTOR_INPUT'));
    for (const id of descriptors[factor] || []) {
      const allowed = reader?.EXTRA_METRICS?.[id];
      items.push(meta(id, false, Boolean(profile) && (!allowed || allowed.includes(profile)), 'DESCRIPTOR'));
    }
    return items;
  }

  function sourceFor(row, id, source, publication) {
    if (source.state !== 'AVAILABLE') return { state: source.state, record: null };
    const record = source.rows[id];
    if (!record || record.cik !== row.cik || record.profile !== row.profile || record.acquired_at !== row.acquired_at)
      return { state: 'SOURCE_IDENTITY_DIFFERS', record: null };
    if (['LIVE', 'STALE'].includes(record.state) && record.calc_version !== publication.calc_version)
      return { state: 'SOURCE_VERSION_DIFFERS', record: null };
    return { state: record.state, record };
  }

  function metricValue(item, source) {
    if (item.role === 'PERSONAL_MULTIPLE') return { value: null, reason: 'PUBLIC_MULTIPLE_NOT_PUBLISHED' };
    if (item.role === 'VALUATION_INPUT') return { value: null, reason: 'RAW_NOT_PUBLIC' };
    if (!['LIVE', 'STALE'].includes(source.state)) return { value: null, reason: source.state };
    if (!item.applicable) return { value: null, reason: 'NOT_APPLICABLE_PROFILE' };
    const v = source.record.metrics[item.id];
    if (Number.isFinite(v) || (item.unit === 'FISCAL_YEARS' && Array.isArray(v)))
      return { value: Array.isArray(v) ? [...v] : v, reason: null };
    return { value: null, reason: 'METRIC_MISSING' };
  }

  function groupSummary(scope, group, members, reason) {
    const valid = members.filter(member => Number.isFinite(member.value));
    const output = { scope, groupId: group?.id ?? null, name: group?.name ?? null,
      memberCount: group ? members.length : null, validCount: group && !reason ? valid.length : null,
      mean: null, median: null, members: [], reason: reason || null };
    if (!reason && valid.length < 5) output.reason = 'FEWER_THAN_5_VALID';
    if (output.reason) return output;
    const sorted = valid.map(row => row.value).sort((a,b) => a-b);
    const n = sorted.length;
    output.mean = sorted.reduce((sum, value) => sum + value/n, 0);
    output.median = n % 2 ? sorted[(n-1)/2] : sorted[n/2-1]/2 + sorted[n/2]/2;
    output.members = members;
    return output;
  }

  function validClass(group) {
    return group === null || (typeof group?.id === 'string' && group.id.length > 0 &&
      typeof group.name === 'string' && group.name.trim().length > 0);
  }

  // Caller supplies a normalized, reviewed assignment snapshot for exactly the score evaluation day.
  function checkedClassification(snapshot, publication) {
    if (!snapshot || snapshot.publicationId !== publication.publication_id ||
        snapshot.evaluationDay !== publication.times.price_basis_date ||
        typeof snapshot.version !== 'string' || !snapshot.version || !snapshot.byCompany ||
        Array.isArray(snapshot.byCompany) || typeof snapshot.byCompany !== 'object') return null;
    const labels = { sector: new Map(), industry: new Map() };
    for (const [key, groups] of Object.entries(snapshot.byCompany)) {
      if (!Object.hasOwn(publication.rows, key) || key.startsWith('TARGET:') || !groups) return null;
      for (const scope of ['sector', 'industry']) {
        const group = groups[scope];
        if (!validClass(group)) return null;
        if (!group) continue;
        if (labels[scope].has(group.id) && labels[scope].get(group.id) !== group.name) return null;
        labels[scope].set(group.id, group.name);
      }
    }
    return structuredClone(snapshot.byCompany);
  }

  function detailApi(view, publication, source, classification) {
    const groups = checkedClassification(classification, publication);
    const official = publication.rows;
    const keys = Object.keys(official).filter(k => !k.startsWith('TARGET:'));
    function inventory(companyId, selection = {}) {
      if (!keys.includes(companyId)) return { state: 'OUTSIDE_SCOPE' };
      const row = official[companyId], src = sourceFor(row, companyId, source, publication);
      const entries = [...Object.entries(row.factors), ['shareholder_return', {score:null, reason:'PERSONAL_ONLY'}]];
      const factors = entries.map(([factorId, f]) => ({
        id: factorId, score: f.score, reason: f.reason,
        options: definitions(view.SecQgv2, factorId, row.profile).map(item => ({
          ...item, ...metricValue(item, src),
          selected: Array.isArray(selection?.[factorId]) ? selection[factorId].includes(item.id) : item.officialInput,
          score: null, scoreReason: 'SUBMETRIC_SCORE_NOT_PUBLISHED',
          fiscalYearEnd: row.fiscal_year_end, acquiredAt: row.acquired_at,
        })),
      }));
      return { state: 'IN_SCOPE', companyId, factors };
    }
    function detail(companyId, factorId, metricId) {
      const selected = inventory(companyId);
      if (selected.state !== 'IN_SCOPE') return selected;
      const item = selected.factors.find(f => f.id === factorId)?.options.find(m => m.id === metricId);
      if (!item) return { state: 'UNKNOWN_METRIC' };
      const target = groups?.[companyId];
      const summaries = {};
      for (const scope of ['market','sector','industry']) {
        const group = scope === 'market' ? { id: 'operating', name: '운영 504' } : target?.[scope];
        const cohort = !group ? [] : keys.filter(k => scope === 'market' || groups[k]?.[scope]?.id === group.id);
        const members = cohort.map(key => {
          const row = official[key], src = sourceFor(row, key, source, publication);
          const meta = definitions(view.SecQgv2, factorId, row.profile).find(m => m.id === metricId);
          return {companyId: key, ...metricValue(meta, src)};
        });
        const reason = !group ? 'CLASSIFICATION_MISSING' : item.role === 'PERSONAL_MULTIPLE' ? 'PUBLIC_MULTIPLE_NOT_PUBLISHED' : item.role === 'VALUATION_INPUT' ? 'RAW_NOT_PUBLIC'
          : item.unit === 'FISCAL_YEARS' ? 'NON_NUMERIC_METADATA' : source.state !== 'AVAILABLE' ? source.state : null;
        summaries[scope] = groupSummary(scope, group, members, reason);
      }
      return { state: 'IN_SCOPE', companyId, factorId, metric: item, groups: summaries };
    }
    return { inventory, detail };
  }

  async function load(view, { publication, classification } = {}) {
    try {
      if (publication && view.QgvOfficial.state(publication) !== 'OFFICIAL')
        return { state: 'UNAVAILABLE' };
      const { state, payload } = publication ? { state: 'OFFICIAL', payload: publication }
        : await view.QgvOfficial.load(view);
      if (state !== 'OFFICIAL') return { state: 'NOT_COLLECTED' };
      const source = await readSource(view, payload);
      return { state: 'AVAILABLE', publicationId: payload.publication_id, ...detailApi(view, payload, source, classification), company(companyId) {
        if (typeof companyId !== 'string' || companyId.startsWith('TARGET:') ||
            !Object.hasOwn(payload.rows, companyId)) return { state: 'OUTSIDE_SCOPE' };
        const row = payload.rows[companyId];
        const {state: sourceState, record} = sourceFor(row, companyId, source, payload);
        const factors = Object.entries(row.factors).map(([id, factor]) => ({
          id, score: factor.score, reason: factor.reason, basis: factor.basis,
          ...describeMetrics(id, record, view.SecQgv2?.SUBMETRICS, sourceState),
        }));
        return { state: 'IN_SCOPE', companyId, factors, sourceState,
          sourceReasons: row.source_reason_codes.slice(), acquiredAt: row.acquired_at };
      } };
    } catch {
      return { state: 'UNAVAILABLE' };
    }
  }
  // Only the authenticated private screen calls this pure adapter on its producer's verified in-memory rows.
  function privateDetail(snapshot, expected, companyId, factorId, metricId) {
    const unavailable = { state: 'PRIVATE_SOURCE_UNAVAILABLE' };
    if (!expected || !snapshot || !['OWNER_PRIVATE','SYNTHETIC'].includes(expected.boundary) ||
        snapshot.boundary !== expected.boundary || !expected.publicationId ||
        snapshot.publicationId !== expected.publicationId || !/^\d{4}-\d{2}-\d{2}$/.test(expected.priceDay) ||
        snapshot.priceDay !== expected.priceDay || snapshot.priceSource !==
          (expected.boundary === 'OWNER_PRIVATE' ? 'KIS' : 'SYNTHETIC') ||
        !Array.isArray(snapshot.rows)) return unavailable;
    if (!(Object.hasOwn(valueInputs,factorId) && valueInputs[factorId].includes(metricId)) && !(Object.hasOwn(multiples,factorId) && multiples[factorId].includes(metricId)))
      return {state:'UNKNOWN_METRIC'};
    const rows = new Map();
    const values = new Map();
    const labels = { sector: new Map(), industry: new Map() };
    for (const row of snapshot.rows) {
      if (!row || typeof row.companyId !== 'string' || !row.companyId || row.companyId.startsWith('TARGET:') ||
          rows.has(row.companyId) || row.priceDay !== snapshot.priceDay || row.publicationId !== snapshot.publicationId ||
          !row.metrics || typeof row.metrics !== 'object' || Array.isArray(row.metrics)) return unavailable;
      for (const scope of ['sector','industry']) {
        const g = row[scope];
        if (!validClass(g) || (g && labels[scope].has(g.id) && labels[scope].get(g.id) !== g.name)) return unavailable;
        if (g) labels[scope].set(g.id,g.name);
      }
      let point = row.metrics[metricId];
      const producer = row.multipleView;
      if (producer && (multiples[factorId] || []).includes?.(metricId)) {
        if (producer.schema !== 'valuation-multiple-view/1' || producer.audience !== 'PRIVATE' ||
            producer.price_source !== 'KIS' || producer.price_day !== expected.priceDay ||
            !expected.cutoff || producer.cutoff !== expected.cutoff) return unavailable;
        const raw = producer.metrics?.[metricId];
        if (!raw || raw.unit !== (metricId === 'dividend_yield' ? 'percent' : 'multiple') ||
            (raw.value !== null && (typeof raw.value !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(raw.value)))) return unavailable;
        point = {value:raw.value === null ? null : Number(raw.value), reason:raw.reason};
      }
      if (point && !((Number.isFinite(point.value) && point.reason === null) ||
          (point.value === null && typeof point.reason === 'string' && point.reason.length))) return unavailable;
      rows.set(row.companyId,row);
      values.set(row.companyId,point || {value:null,reason:'METRIC_MISSING'});
    }
    const target = rows.get(companyId);
    if (!target) return {state:'OUTSIDE_SCOPE'};
    const value = row => values.get(row.companyId);
    const summaries = {};
    for (const scope of ['market','sector','industry']) {
      const group = scope === 'market' ? {id:'operating',name:'운영 504'} : target[scope];
      const members = group ? [...rows.values()].filter(row => scope === 'market' || row[scope]?.id === group.id)
        .map(row => ({companyId:row.companyId,value:value(row).value,reason:value(row).reason})) : [];
      summaries[scope] = groupSummary(scope,group,members,group ? null : 'CLASSIFICATION_MISSING');
    }
    return {state:'IN_SCOPE',companyId,factorId,metric:{id:metricId,label:metricLabel(metricId),unit:units[metricId] || 'RATIO',
      period:period(metricId),value:value(target).value,reason:value(target).reason,
      score:null,scoreReason:'SUBMETRIC_SCORE_NOT_PUBLISHED'},groups:summaries};
  }
  return Object.freeze({ load, privateDetail });
});
