"""Offline raw display values over a pinned snapshot. No provider, score or publication writer."""
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, localcontext
import re

from .sector_qgv_registry import CATALOG

SCHEMA = 'valuation-multiple-view/1'
VARIANTS = {'per': 'ep_ttm_diluted', 'pbr': 'common_bp', 'psr': 'sales_mcap',
            'ev_ebitda': 'ebitda_ev', 'p_fcf': 'fcf_mcap', 'peg': 'peg_historical',
            'dividend_yield': 'dividend_yield_ttm'}
SLOTS = {'earnings': ('per', 'ev_ebitda', 'peg'), 'cash_flow': ('p_fcf',),
         'industry_value': ('pbr', 'psr'), 'shareholder_return': ('dividend_yield',)}
PRICE_FIELDS = frozenset(('price', 'enterprise_value', 'issuer_mcap'))
PRICE_SOURCES = {'PUBLIC': 'PUBLIC_CENTRAL_V', 'PRIVATE': 'KIS'}


class Missing(ValueError):
    pass


def stamp(value):
    dt = datetime.fromisoformat(value)
    if dt.utcoffset() is None:
        raise ValueError('timezone required')
    return dt


def read_field(spec, snapshot, basis):
    name = spec['field']
    record = snapshot['fields'].get(name)
    if not record or record.get('value') is None:
        raise Missing('INPUT_MISSING')
    if record['unit'] != spec['unit'] or record['period'] != spec['period']:
        raise Missing('PERIOD_OR_UNIT_MISMATCH')
    end = date.fromisoformat(record['period_end'])
    if end > date.fromisoformat(basis['price_day']) or stamp(record['available_at']) > stamp(basis['cutoff']):
        raise Missing('FUTURE_INPUT')
    if record.get('source_scope') not in ('PUBLIC', 'PRIVATE') or (
            basis['audience'] == 'PUBLIC' and record['source_scope'] != 'PUBLIC'):
        raise Missing('SOURCE_SCOPE_MISMATCH')
    if record.get('issuer_id') != snapshot['issuer_id']:
        raise Missing('ISSUER_MISMATCH')
    if spec['unit'] != 'decimal' and record.get('currency') != basis['currency']:
        raise Missing('CURRENCY_MISMATCH')
    if (spec['unit'] == 'currency/share' or name == 'eps_growth_3y') and record.get('share_basis') != snapshot['share_basis']:
        raise Missing('SHARE_BASIS_MISMATCH')
    if name in PRICE_FIELDS and (record.get('price_source') != PRICE_SOURCES[basis['audience']]
            or record['source_scope'] != basis['audience'] or record.get('price_receipt') != basis['price_receipt']
            or record['period_end'] != basis['price_day']):
        raise Missing('PRICE_BASIS_MISMATCH')
    value = record['value']
    if not isinstance(value, str) or not re.fullmatch(r'-?\d{1,24}(?:\.\d{1,18})?', value):
        raise Missing('INVALID_NUMBER')
    return Decimal(value)


def ratio(metric, x):
    if any(x[k] <= 0 for k in PRICE_FIELDS if k in x):
        raise Missing('NONPOSITIVE_PRICE_OR_CAPITAL')
    if metric == 'per':
        numerator, denominator = x['price'], x['eps_ttm_diluted']
    elif metric == 'pbr':
        numerator, denominator = x['price'], x['common_bps']
    elif metric == 'psr':
        numerator, denominator = x['issuer_mcap'], x['revenue']
    elif metric == 'ev_ebitda':
        if x['da'] < 0:
            raise Missing('INVALID_DA_SIGN')
        numerator, denominator = x['enterprise_value'], x['ebit'] + x['da']
    elif metric == 'p_fcf':
        if x['capex'] < 0:
            raise Missing('INVALID_CAPEX_SIGN')
        numerator, denominator = x['issuer_mcap'], x['cfo'] - x['capex']
    elif metric == 'peg':
        if x['eps_ttm_diluted'] <= 0 or x['eps_growth_3y'] <= 0:
            raise Missing('NONPOSITIVE_EPS_OR_GROWTH')
        numerator, denominator = x['price'], x['eps_ttm_diluted'] * x['eps_growth_3y'] * 100
    else:
        if x['common_dps_ttm'] < 0:
            raise Missing('NEGATIVE_DIVIDEND')
        numerator, denominator = 100 * x['common_dps_ttm'], x['price']
    if denominator <= 0:
        raise Missing('NONPOSITIVE_FUNDAMENTAL')
    return format(numerator / denominator, 'f')


def display_row(snapshot, basis):
    """basis is the caller-approved PUBLIC central release or a separate PRIVATE KIS receipt."""
    if (basis.get('audience') not in PRICE_SOURCES or not re.fullmatch(r'[a-f0-9]{64}', basis.get('price_receipt', ''))
            or not re.fullmatch(r'[A-Z]{3}', basis.get('currency', ''))
            or not snapshot.get('issuer_id') or not snapshot.get('share_basis')
            or date.fromisoformat(basis['price_day']) > stamp(basis['cutoff']).date()):
        raise ValueError('INVALID_BASIS')
    output = {}
    for metric, variant in VARIANTS.items():
        try:
            with localcontext() as ctx:
                ctx.prec = 28
                specs = CATALOG[variant]['inputs']
                values = {s['field']: read_field(s, snapshot, basis) for s in specs}
                ttm_periods = {(snapshot['fields'][s['field']]['period_start'],
                                snapshot['fields'][s['field']]['period_end']) for s in specs if s['period'] == 'TTM'}
                if len(ttm_periods) > 1 or any(not 350 <= (date.fromisoformat(end) - date.fromisoformat(start)).days + 1 <= 378
                                              for start, end in ttm_periods):
                    raise Missing('PERIOD_OR_UNIT_MISMATCH')
                value, reason = ratio(metric, values), None
        except Missing as exc:
            value, reason = None, str(exc)
        except (KeyError, TypeError, ValueError, InvalidOperation):
            value, reason = None, 'INVALID_INPUT'
        output[metric] = {'value': value, 'reason': reason, 'unit': 'percent' if metric == 'dividend_yield' else 'multiple'}
    return {'schema': SCHEMA, 'audience': basis['audience'], 'price_day': basis['price_day'],
            'price_source': PRICE_SOURCES[basis['audience']], 'cutoff': basis['cutoff'], 'metrics': output}


def select_personal(slot, metric):
    if metric not in SLOTS.get(slot, ()):
        raise ValueError('INVALID_DISPLAY_SELECTION')
    return {'schema': SCHEMA, 'scope': 'PERSONAL_DISPLAY_ONLY', 'official': False,
            'label': '내 설정 · 공식 아님', 'slot': slot, 'metric': metric}
