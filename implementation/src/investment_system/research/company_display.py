"""Company-detail research outputs. Official score and rank producers do not consume these fields."""
from math import isfinite

from ..qgv import playbook
from ..qgv.dcf import two_stage_dcf
from ..qgv.dcf_parameters import load_default_dcf_parameters
from ..qgv.device_valuation import device_value_view
from ..qgv.qgv2_inputs import from_published, symbol_of

TYPE_VERSION = 'company-display-type/2026-12-05.3'
PUBLIC_TYPES = ('quality', 'cyclical', 'defensive')
RULE_LABEL = '규칙 초안'
PRIVATE_LABEL = '비공개 구역에서 제공'


def type_inputs(code, record, config):
    sic = record.get('sic')
    metrics = record.get('metrics') or {}
    percentile = metrics.get('revenue_volatility_5y_rank_pct')
    rank = percentile / 100 if type(percentile) in (int, float) and 0 <= percentile <= 100 else None
    return {**{key: metrics.get(key) for key in ('roic_avg_3y', 'operating_margin_std_5y_pp',
                                                  'net_debt_to_ebitda')}, 'sic': sic,
            'sector_subgroup': playbook.sector_for(config, symbol_of(code), sic=sic)['sector'],
            'revenue_volatility_5y_rank_pct': rank}


def _decision(member, reasons):
    return {'member': member, 'badge': RULE_LABEL if member is True else None,
            'reasons': reasons if member is None else []}


def _display_cyclical(config, metrics):
    group = playbook.sic_candidate(config, metrics['sic'])
    subgroup = metrics['sector_subgroup']
    designated = group == 'CYCLICAL' or subgroup in ('semiconductors', 'semi_equipment')
    rank = metrics['revenue_volatility_5y_rank_pct']
    if (not designated and group is not None) or (rank is not None and rank < 0.70):
        return _decision(False, [])
    missing = []
    if not designated:
        missing.append('DESIGNATED_INDUSTRY_UNKNOWN')
    if rank is None:
        missing.append('REVENUE_VOLATILITY_5Y_RANK_MISSING')
    return _decision(None if missing else True, missing)


def public_display_types(records, *, enabled=True):
    """Accept normalized operating records only. Price-dependent fields never enter the projection."""
    if not enabled:
        return {'version': TYPE_VERSION, 'rows': {}}
    config = playbook.load_config()
    results = {}
    for code, row in records.items():
        metrics = type_inputs(code, row, config)
        decisions = playbook.classify_types_v0(config, metrics)
        entries = {}
        for name in PUBLIC_TYPES:
            result = decisions[name]
            if row['state'] not in ('LIVE', 'STALE'):
                entries[name] = _decision(None, [row['state']])
            elif name == 'cyclical':
                entries[name] = _display_cyclical(config, metrics)
            else:
                entries[name] = _decision(result['member'], result['missing'])
        entries['value'] = {'member': None, 'badge': None, 'message': PRIVATE_LABEL,
                            'reasons': ['PRIVATE_ONLY']}
        results[code] = entries
    return {'version': TYPE_VERSION, 'rows': results}


def company_detail_projection(publication, financials, as_of, *, enable_display_types):
    """Read-only company detail response. Source dates are independent of the display toggle."""
    inputs = from_published(financials, as_of)['records']
    operating = {code: inputs[code] for code in financials['records']}
    return {'official': publication, 'display_as_of': as_of.isoformat(),
            'display_types': public_display_types(operating, enabled=enable_display_types)}


def private_value_type(sector_pe_discount, own_pe_discount):
    """Private runner only. Inputs are compatible KIS P/E discounts, in fractions, or None."""
    comparisons = {'SECTOR_PE_DISCOUNT_MISSING': sector_pe_discount,
                   'OWN_5Y_PE_DISCOUNT_MISSING': own_pe_discount}
    if any(x is not None and (type(x) not in (int, float) or not isfinite(x)) for x in comparisons.values()):
        raise ValueError('PE_DISCOUNT_INVALID')
    missing = [reason for reason, value in comparisons.items() if value is None]
    if any(value >= 0.2 for value in comparisons.values() if value is not None):
        return _decision(True, [])
    return _decision(None if missing else False, missing)


def same_type_average(issuer_id, confirmed_types, values, *, display_types=None, representative_codes=None):
    """Inputs keyed by unique issuer at one effective date and for one metric."""
    group = confirmed_types.get(issuer_id)
    if group not in ('growth', 'value', 'dividend', 'quality', 'cyclical', 'defensive', 'leader', 'theme'):
        return {'value': None, 'n': 0, 'reason': 'TYPE_UNCONFIRMED'}

    if group == 'value':
        return {'value': None, 'n': 0, 'reason': 'PRIVATE_ONLY'}

    def eligible(other):
        if confirmed_types.get(other) != group:
            return False
        if group not in PUBLIC_TYPES:
            return True
        if not display_types or display_types['version'] != TYPE_VERSION or not representative_codes:
            return False
        row = display_types['rows'].get(representative_codes.get(other), {})
        return row.get(group, {}).get('member') is True

    if not eligible(issuer_id):
        return {'value': None, 'n': 0, 'reason': 'TYPE_UNCONFIRMED'}
    peers = [value for other, value in values.items() if other != issuer_id and
             eligible(other) and type(value) in (int, float) and isfinite(value)]
    if len(peers) < 5:
        return {'value': None, 'n': len(peers), 'reason': 'PEER_COUNT_LT_5'}
    return {'value': sum(peers) / len(peers), 'n': len(peers), 'reason': None}


def dcf_scenarios(row, valuation_as_of):
    """Price-free phase. No KIS quote or official V factor in the output."""
    params = load_default_dcf_parameters()
    base = device_value_view(row=row, parameters=params, quote=None)
    h = base['explicit_growth']['value']
    result = {'valuation_as_of': valuation_as_of, 'price_as_of': None,
              'label': '시나리오 안전마진 · 공식 V 점수와 별개',
              'assumptions': {'years': params['explicit_years'], 'discount_rate': params['discount_rate'],
                              'terminal_growth': params['terminal_growth'], 'growth_shift_pp': [-3, 0, 3],
                              'growth_bounds_pct': [0, 15], 'growth_basis': 'REVENUE_CAGR_3Y_CLAMP'},
              'scenarios': {}}
    for name, shift in [('conservative', -0.03), ('base', 0.0), ('optimistic', 0.03)]:
        growth = None if h is None else max(0.0, min(0.15, h + shift))
        value = None
        reasons = list(base['dcf']['reason_codes'])
        if base['dcf']['value_per_share'] is not None:
            fcfe = row['fcfe']
            dcf = two_stage_dcf(cashflow_per_share=fcfe['fcfe_per_share'], growth_rate=growth,
                                parameters=params, cashflow_currency=fcfe['currency'])
            value = dcf.value_per_share
            reasons = list(dcf.reason_codes)
        result['scenarios'][name] = {'growth': growth, 'value_per_share': value,
                                     'margin_pct': None, 'margin_reason': (
                                         'PRIVATE_PRICE_PENDING' if value is not None and value > 0 else
                                         'NON_POSITIVE_DCF' if value is not None else 'DCF_UNAVAILABLE'),
                                     'valuation_reasons': reasons}
    return result
