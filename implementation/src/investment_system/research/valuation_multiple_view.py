"""Offline display multiples and optional private personal scoring on pinned observations."""
from datetime import date, datetime
from statistics import median
from decimal import Decimal, InvalidOperation, localcontext
import re

from investment_system.qgv import qgv_v2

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
    if metric in ('per', 'ev_ebitda', 'p_fcf') and denominator <= 0:
        reason = 'LOSS' if denominator < 0 else 'ZERO_FUNDAMENTAL'
        return None, reason, format(denominator / numerator, 'f')
    if denominator <= 0:
        raise Missing('NONPOSITIVE_FUNDAMENTAL')
    display = numerator / denominator
    signal = display if metric == 'dividend_yield' else denominator / numerator
    return format(display, 'f'), None, format(signal, 'f')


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
                if basis['audience'] == 'PUBLIC':
                    raise Missing('PUBLIC_PRICE_NOT_APPROVED')
                specs = CATALOG[variant]['inputs']
                values = {s['field']: read_field(s, snapshot, basis) for s in specs}
                ttm_periods = {(snapshot['fields'][s['field']]['period_start'],
                                snapshot['fields'][s['field']]['period_end']) for s in specs if s['period'] == 'TTM'}
                if len(ttm_periods) > 1 or any(not 350 <= (date.fromisoformat(end) - date.fromisoformat(start)).days + 1 <= 378
                                              for start, end in ttm_periods):
                    raise Missing('PERIOD_OR_UNIT_MISMATCH')
                value, reason, signal = ratio(metric, values)
        except Missing as exc:
            value, reason, signal = None, str(exc), None
        except (KeyError, TypeError, ValueError, InvalidOperation):
            value, reason, signal = None, 'INVALID_INPUT', None
        output[metric] = {'value': value, 'reason': reason, 'personal_signal': signal, 'unit': 'percent' if metric == 'dividend_yield' else 'multiple'}
    return {'schema': SCHEMA, 'audience': basis['audience'], 'price_day': basis['price_day'],
            'price_source': PRICE_SOURCES[basis['audience']], 'cutoff': basis['cutoff'], 'metrics': output}


def select_personal(slot, metric):
    if metric not in SLOTS.get(slot, ()):
        raise ValueError('INVALID_DISPLAY_SELECTION')
    return {'schema': SCHEMA, 'scope': 'PERSONAL_PREVIEW', 'official': False,
            'label': '내 설정 · 공식 아님', 'slot': slot, 'metric': metric}


REPLACEMENTS = {'earnings': 'v_earnings_yield', 'cash_flow': 'v_fcf_yield',
                'industry_value': 'v_vs_industry', 'shareholder_return': 'v_expectation_check'}


def loss_years(snapshot, basis):
    """Count losses only for a complete five-FY window ending at the supplied fiscal year."""
    if not snapshot or basis['audience'] != 'PRIVATE':
        return None
    end = snapshot.get('latest_fy')
    records = snapshot.get('annual_eps', {})
    if type(end) is not int or not isinstance(records, dict):
        return None
    loss = 0
    spec = {'field': 'eps_diluted', 'period': 'FY', 'unit': 'currency/share'}
    previous = None
    try:
        for fy in range(end - 4, end + 1):
            record = records[str(fy)]
            start, finish = map(date.fromisoformat, (record['period_start'], record['period_end']))
            if (record['fy'] != fy or not 350 <= (finish-start).days + 1 <= 378
                    or (previous is not None and (start-previous).days != 1)):
                return None
            eps = read_field(spec, dict(snapshot, fields={'eps_diluted': record}), basis)
            loss += eps < 0
            previous = finish
    except (Missing, KeyError, TypeError, ValueError, InvalidOperation):
        return None
    return loss


def score_personal_multiples(companies, quotes, snapshots, basis, slot, metric, **engine_options):
    """Evaluate an explicit personal selection on one pinned, unfiltered issuer roster in RAM."""
    selection = select_personal(slot, metric)
    if basis.get('audience') != 'PRIVATE':
        raise ValueError('PRIVATE_PRICE_REQUIRED')
    if (basis.get('population') != 'operating-504' or not basis.get('roster_version')
            or (len(companies) != 504 and basis.get('synthetic_fixture') is not True)
            or set(snapshots) - set(companies) or set(quotes) - set(companies)):
        raise ValueError('INVALID_POPULATION')
    reference = {}
    for key, company in companies.items():
        issuer = company.get('cik')
        if not isinstance(issuer, str) or not issuer:
            raise ValueError('INVALID_ISSUER')
        if company.get('in_cross_section') is not False:
            if issuer in reference:
                raise ValueError('DUPLICATE_REPRESENTATIVE')
            reference[issuer] = key
    for key, quote in quotes.items():
        if quote is None:
            continue
        if (quote.get('source') != 'KIS' or quote.get('receipt') != basis['price_receipt']
                or quote.get('price_day') != basis['price_day'] or quote.get('issuer_id') != companies[key]['cik']
                or quote.get('currency') != basis['currency']):
            raise ValueError('QUOTE_BASIS_MISMATCH')
        price = (snapshots.get(key) or {}).get('fields', {}).get('price', {}).get('value')
        if price is not None and quote.get('price') is not None and Decimal(str(quote['price'])) != Decimal(price):
            raise ValueError('QUOTE_PRICE_MISMATCH')
    baseline = qgv_v2.score_universe(companies, quotes, **engine_options)
    signals, reasons, groups, populations = {}, {}, {}, {}
    group_stats = {}
    for key, company in companies.items():
        snapshot = snapshots.get(key)
        group = company.get('industry_group') if slot == 'industry_value' else 'operating-504'
        groups[key] = group
        reason = None
        signal = None
        if key != reference.get(company['cik']):
            reason = 'NOT_REPRESENTATIVE'
        elif not group:
            reason = 'INDUSTRY_MISSING'
        elif snapshot is None:
            reason = 'INPUT_MISSING'
        elif snapshot['issuer_id'] != company['cik']:
            reason = 'ISSUER_MISMATCH'
        else:
            metrics = display_row(snapshot, basis)['metrics']
            observation = metrics[metric]
            raw_signal = observation['personal_signal']
            signal = Decimal(raw_signal) if raw_signal is not None else None
            eps_signal = metrics['per']['personal_signal']
            stats = group_stats.setdefault(group, {'values': [], 'losses': 0, 'known': 0})
            if eps_signal is not None:
                eps = Decimal(eps_signal)
                stats['known'] += 1
                stats['losses'] += eps < 0
                if eps > 0 and observation['value'] is not None:
                    stats['values'].append(Decimal(observation['value']))
            reason = observation['reason'] if signal is None else None
        signals[key], reasons[key] = signal, reason
        if signal is not None:
            populations.setdefault(group, []).append(signal)
    rows = {}
    target = REPLACEMENTS[slot]
    inner = (engine_options.get('weights') or {}).get('inner', {}).get('V')
    for key, base in baseline.items():
        pool = populations.get(groups[key], [])
        reason = reasons[key]
        if reason is None and len(pool) < qgv_v2.MIN_UNIVERSE:
            reason = 'INSUFFICIENT_COHORT'
        factor = None if reason else qgv_v2.percentile(signals[key], pool)
        factors = {f: base['factors'][f]['score'] for f in qgv_v2.WEIGHTS['V']}
        factors[target] = factor
        v = qgv_v2.axis_score(factors, 'V', inner)
        axes = {a: base['axes'][a]['score'] for a in ('Q', 'G')}
        axes['V'] = v['score']
        available = [a for a in axes if axes[a] is not None]
        included = [a for a in available if a != 'V' or not base['value_trap_gate']]
        weights = base['weights']
        denominator = sum(weights[a] for a in included)
        total = None
        if denominator and sum(weights[a] for a in available) >= 100 * qgv_v2.MIN_AXIS_WEIGHT:
            total = sum(weights[a] * axes[a] for a in included) / denominator
        rows[key] = {'cohort': groups[key], 'valid_issuers': len(pool), 'signal': str(signals[key])
                     if signals[key] is not None else None, 'reason': reason, 'percentile': factor,
                     'floor_applied': False,
                     'loss_years_5fy': loss_years(snapshots.get(key), basis)
                     if (snapshots.get(key) or {}).get('issuer_id') == companies[key]['cik'] else None,
                     'official_earnings_basis': base['detail']['earnings_basis'],
                     'personal_v': v, 'personal_total': total, 'gate': base['value_trap_gate']}
    summaries = {}
    for group, stats in group_stats.items():
        values = stats['values']
        summaries[group] = {'profitable_valid': len(values), 'known_profitability': stats['known'],
                            'loss_count': stats['losses'],
                            'loss_ratio': stats['losses'] / stats['known'] if stats['known'] else None,
                            'mean': str(sum(values) / len(values)) if values else None,
                            'median': str(median(values)) if values else None}
    return {'cohort_summary': summaries, 'selection': selection, 'replaced_factor': target, 'rows': rows,
            'price_receipt': basis['price_receipt'], 'price_day': basis['price_day'],
            'cutoff': basis['cutoff'], 'roster_version': basis['roster_version']}
