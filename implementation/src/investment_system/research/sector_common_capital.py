"""Exact common-capital SEC observations from research PR #527 (e76d402b)."""
from datetime import date, timedelta
import math

from investment_system.qgv import v2_factors as vf


def _day(value):
    try:
        return date.fromisoformat(value) if isinstance(value, str) and len(value) == 10 else None
    except ValueError:
        return None


def _finite(value):
    try:
        return type(value) in (int, float) and math.isfinite(value)
    except OverflowError:
        return False


def _balance_observations(payload, concepts, unit, cutoff, *, history_days):
    """One value per exact balance/filing/accession; retain rejected pointers.

    Shared by the existing numerator extractor and its component audit. No
    cross-period, cross-filing, currency, issued-share or weighted-share fallback.
    """
    from investment_system.qgv.v2_factors import INSTANT_FORMS
    tax = payload.get('facts', {}).get('us-gaap', {})
    grouped, rejected, present = {}, [], False
    for concept in concepts:
        present |= concept in tax
        for observed_unit, rows in tax.get(concept, {}).get('units', {}).items():
            for index, row in enumerate(rows):
                pointer = '/facts/us-gaap/' + concept + '/units/' + observed_unit.replace('~', '~0').replace('/', '~1') + '/' + str(index)
                end, filed = _day(row.get('end')), _day(row.get('filed'))
                reasons = []
                if observed_unit != unit: reasons.append('UNIT_MISMATCH')
                if row.get('start') is not None: reasons.append('INSTANT_REQUIRED')
                if end is None or not 0 <= (cutoff-end).days <= history_days: reasons.append('PERIOD_NOT_ELIGIBLE')
                if filed is None: reasons.append('FILING_DATE_INVALID')
                elif filed > cutoff: reasons.append('FILED_AFTER_CUTOFF')
                if end is not None and filed is not None and end > filed: reasons.append('END_AFTER_FILING')
                if row.get('form') not in INSTANT_FORMS: reasons.append('FORM_NOT_ELIGIBLE')
                if not row.get('accn'): reasons.append('ACCESSION_MISSING')
                if not _finite(row.get('val')): reasons.append('NONFINITE_VALUE')
                if reasons:
                    rejected.append({'json_pointer': pointer, 'reasons': reasons})
                    continue
                key = (end, filed, row['accn'])
                grouped.setdefault(key, []).append((row['val'], pointer))
    accepted = {}
    for key, values in grouped.items():
        if len({v for v, _ in values}) != 1:
            rejected.extend({'json_pointer': p, 'balance_key': [str(v) for v in key],
                             'reasons': ['CONFLICTING_OBSERVATIONS']} for _, p in values)
        else:
            accepted[key] = {'value': values[0][0], 'json_pointers': [p for _, p in values]}
    return accepted, rejected, present


def _common_components(payload, record, reference, facts, company, fields, reasons, put):
    """Explicit common-holder concepts; reuse existing fiscal and balance parsers."""
    cutoff=facts.cutoff;currency=facts.currency
    tax=payload.get('facts',{}).get('us-gaap',{})
    if facts.taxonomy!='us-gaap':
        reasons['common_inputs']={'cause':'TRANSFORM_NOT_CONNECTED','detail':'IFRS_COMMON_ATTRIBUTION_NOT_MAPPED'}
        return
    tag='NetIncomeLossAvailableToCommonStockholdersBasic'
    table,source=facts._table(tax.get(tag),currency,False)
    facts.items['net_income_common']=[table];facts.sources['net_income_common']=[source]
    facts.concepts['net_income_common']=(tag,)
    hit=company.ttm('net_income_common');latest=facts.latest_duration('net_income_common')
    if hit and not (latest and latest[1]>hit[1]):
        put('net_income_common',hit[0],'TTM',hit[1],start=vf._shift_years(hit[1],1)+timedelta(days=1))
        fields['net_income_common'].update(equity_basis='COMMON_EXCLUDING_PREFERRED_NCI',
            filing_evidence=[{'concept':tag,'start':str(k[0]),'end':str(k[1]),'accession':v[0],
                              'filed':str(v[1])} for k,v in source.items()
                             if vf._shift_years(hit[1],2)<=k[1]<=hit[1]])
    else:reasons['net_income_common']={'cause':'VALIDATION_FAILED' if tag in tax else 'VALUE_ABSENT_IN_EXAMINED_SOURCE',
                                      'detail':'EXACT_COMMON_INCOME_TTM_REQUIRED_NO_NET_INCOME_SUBSTITUTE'}
    specs={'direct':(('CommonStockholdersEquity',),currency),
           'parent':(('StockholdersEquity',),currency),
           'preferred':(('PreferredStockSharesOutstanding',),'shares'),
           'shares':(('CommonStockSharesOutstanding',),'shares')}
    history_days=max(0,(cutoff-company.end(3)).days)
    observed={k:_balance_observations(payload,tags,unit,cutoff,history_days=history_days)
              for k,(tags,unit) in specs.items()}
    def common_at(end):
        keys=set(observed['direct'][0])|set(observed['parent'][0])
        # Conflict rows passed date/unit/form checks but were removed by the
        # balance parser. Retain their filing anchors when choosing the latest
        # observation so an older accepted value cannot hide a newer conflict.
        for kind in ('direct','parent'):
            for rejected in observed[kind][1]:
                key=rejected.get('balance_key')
                if key:keys.add((date.fromisoformat(key[0]),date.fromisoformat(key[1]),key[2]))
        keys=[k for k in keys if k[0]==end]
        # Invalid newer direct observations must not fall back to an older filing.
        if not keys:return None,None,None
        filed=max(k[1] for k in keys);keys=[k for k in keys if k[1]==filed]
        if len(keys)!=1:return None,None,None
        key=keys[0];common=observed['direct'][0].get(key)
        if any(x.get('balance_key')==[str(v) for v in key] for x in observed['direct'][1]):
            return None,key,None
        if common is None and observed['preferred'][0].get(key,{}).get('value')==0:
            common=observed['parent'][0].get(key)
        return common,key,observed['shares'][0].get(key)
    end=max(facts.instant_ends('total_assets'),default=None)
    for field,at in [('common_equity_end',end),('common_equity_begin',vf._shift_years(end,1) if end else None)]:
        common,key,_=common_at(at)
        if common:
            put(field,common['value'],'INSTANT',at)
            fields[field].update(equity_basis='COMMON_EXCLUDING_PREFERRED_NCI',
                source_detail={'accession':key[2],'filed':str(key[1]),'json_pointers':common['json_pointers'],
                  'preferred_zero_evidence':observed['preferred'][0].get(key) if key not in observed['direct'][0] else None})
        else:reasons[field]={'cause':'VALIDATION_FAILED' if observed['direct'][2] else 'VALUE_ABSENT_IN_EXAMINED_SOURCE',
                            'detail':'EXACT_PERIOD_COMMON_ATTRIBUTION_REQUIRED','period_end':str(at) if at else None,
                            'rejected':{k:v[1] for k,v in observed.items() if v[1]}}
    # Raw per-share fiscal components are retained, but no class, ADR or split
    # continuity is inferred from issuer-level XBRL. The kernel rejects missing basis.
    for k in range(4):
        at=company.end(k);common,key,shares=common_at(at)
        if common and shares and shares['value']>0:
            field='common_bps_fy'+(str(k) if k else '')
            put(field,common['value']/shares['value'],'FY' if k==0 else 'FY_MINUS_'+str(k),at,unit=currency+'/share')
            fields[field]['source_detail']={'accession':key[2],'filed':str(key[1]),
                'common_equity':common,'instant_common_shares':shares}
        else:
            field='common_bps_fy'+(str(k) if k else '')
            reasons[field]={'cause':'VALUE_ABSENT_IN_EXAMINED_SOURCE' if not observed['direct'][2] else 'VALIDATION_FAILED',
                'detail':'EXACT_ANNUAL_COMMON_EQUITY_AND_SAME_FILING_INSTANT_SHARES_REQUIRED',
                'period_end':str(at)}
    reasons['common_bps_cagr_3y']='COMMON_SHARE_BASIS_UNCONFIRMED; annual class/ADR/split continuity required'
