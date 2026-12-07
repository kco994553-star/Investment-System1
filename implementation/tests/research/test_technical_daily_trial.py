from collections import Counter
from datetime import date, timedelta
from math import isclose, sin

from investment_system.research.technical_daily_trial import calculate
from investment_system.research.technical_candidates_trial import screen
from investment_system.research.technical_indicator_contract import rank_scopes


def fixture():
    start=date(2024,1,1)
    days=[start+timedelta(days=i) for i in range(410) if (start+timedelta(days=i)).weekday()<5]
    bars={}
    for i,d in enumerate(days):
        c=100+i/10+3*sin(i/4)
        spread=1+(i%7)/10
        bars[d]={'day':d.isoformat(),'complete':True,'high':c+spread,'low':c-spread,
                 'close':c,'volume':100+i,'vwap':c}
    return days,bars


def trial(days,bars,**overrides):
    benchmark={d:r['close'] for d,r in bars.items() if r}
    opts=dict(day=days[-1],listed=days[0],basis=True,usd_vwap_scope=True)
    rows=calculate('PRIVATE',days,bars,{'market':benchmark},**(opts|overrides))
    return {(r['indicator_id'],r['component_id'],r['comparison_basis']):r for r in rows}


def test_defaults_and_scope_specific_ranks():
    days,bars=fixture()
    rows=trial(days,bars)
    assert len({k[0] for k in rows})==15
    assert all(r['reason'] is None for k,r in rows.items() if k[2] in (None,'market'))
    assert all(r['day']==days[-1].isoformat() for r in rows.values())
    assert isclose(rows['beta','beta','market']['value'],1)
    assert isclose(rows['relative_strength','rebased','market']['value'],100)
    for key in ['market','industry','sector']:
        r=rows['beta','beta',key]
        assert (r['value'] is None)==(key!='market')
    beta={k:rows['beta','beta',k] for k in ('market','sector','industry')}
    values={k:str(r['value']) if r['value'] is not None else None for k,r in beta.items()}
    reasons={k:r['reason'] for k,r in beta.items()}
    ranked=rank_scopes([(str(i),'A','B',values,reasons) for i in range(5)],edition='synthetic',
        evaluation_day=days[-1].isoformat(),settings_id='standard',scope_specific=True)
    assert ranked['0']['market']['valid_n']==5 and ranked['0']['sector']['reason']=='BENCHMARK_MISSING'


def test_price_and_volume_formulas_on_linear_input():
    days,bars=fixture()
    for i,r in enumerate(bars.values()):
        r.update(close=100+i,high=101+i,low=99+i,vwap=100+i,volume=2)
    rows=trial(days,bars)
    c=bars[days[-1]]['close']
    assert rows['efficiency10','ratio',None]['filter_state'] is None
    assert rows['efficiency10','ratio',None]['label'] == '투자 유용성 미검증'
    expected={'efficiency10':('ratio',1),'adx':('adx',100),'atr':('price',2),'obv':('normalized_change',1),
              'turnover':('mean',2*(c-9.5)),'mfi':('mfi',100),'stochastic':('k',100*14/15),
              'max_drawdown':('loss',0),'ichimoku':('cloud_mid_distance',c/((c-26-8.25+c-26-25.5)/2)-1)}
    for key,(comp,val) in expected.items():
        assert isclose(rows[key,comp,None]['value'],val),key
    assert rows['divergence','rsi',None]['reason']=='CONFIRMED_PIVOT_PAIR_MISSING'


def test_missing_listing_cutoff_and_flat_input():
    days,bars=fixture()
    assert calculate('PUBLIC',None,None,None,day=None,listed=None,basis=None,usd_vwap_scope=None)=={'status':'PRIVATE_ONLY'}
    rows=trial(days,bars,listed=days[-2])
    assert rows['atr','price',None]['reason']=='HISTORY_SHORT'
    rows=trial(days,bars,basis=False)
    assert all(r['reason']=='BASIS_UNCONFIRMED' for r in rows.values())
    original=trial(days,bars,day=days[-2])
    bars[days[-1]]['complete']=False
    assert trial(days,bars,day=days[-2])==original
    assert trial(days,bars)['stochastic','k',None]['reason']=='SESSION_GAP'
    for r in bars.values():
        r.update(high=100,low=100,close=100,complete=True)
    assert trial(days,bars)['efficiency10','ratio',None]['reason']=='ZERO_DENOMINATOR'
    assert trial(days,bars)['volume_profile','modal_distance',None]['reason']=='ZERO_DENOMINATOR'
    assert trial(days,bars,usd_vwap_scope=False)['turnover','mean',None]['value'] is None


def candidate_counts():
    rows=list(fixture()[1].values())
    rows[51]=dict(rows[50],day=rows[51]['day'],high=rows[50]['high']-.1,low=rows[50]['low']+.1)
    rows[52]=dict(rows[52],close=rows[51]['high']+1,high=rows[51]['high']+2)
    counts=Counter()
    for i in range(len(rows)):
        result=screen('PRIVATE', rows[:i+1])
        assert result['day']==rows[i]['day']
        assert set(result)=={'day','label','inside_breakout','narrowest_seven'}
        for key,threshold in [('inside_breakout',1),('narrowest_seven',1)]:
            val=result[key]['value']
            counts[key]+=int(val is not None and val>=threshold)
    return len(rows),dict(counts)

def test_candidate_detection_counts_are_reproducible():
    assert screen('PUBLIC',None)=={'status':'PRIVATE_ONLY'}
    assert candidate_counts()==(294,{'inside_breakout':1,'narrowest_seven':40})


def test_confirmed_pivot_dates_and_expiry():
    days,bars=fixture()
    def set_peaks(indices):
        for i,d in enumerate(days):
            price=100+i*.01+(5 if i in indices else 0)
            bars[d].update(close=price,high=price+1,low=price-1)
    for a,b,reason in [(-67,-4,None),(-68,-4,'PIVOT_PAIR_TOO_FAR'),(-45,-25,None),(-45,-26,'PIVOT_CONFIRMATION_STALE'),(-75,-4,'PIVOT_PAIR_TOO_FAR')]:
        set_peaks({len(days)+a,len(days)+b})
        for kind in ('rsi','macd'):
            r=trial(days,bars)['divergence',kind,None]
            assert r['settings_label'] == '연구 기본값 · 검증 전'
            assert r['first_pivot_day']==days[a].isoformat()
            assert r['last_pivot_day']==days[b].isoformat()
            assert r['confirmed_day']==days[b+3].isoformat()
            assert r['reason']==reason
            assert (r['value'] is None)==(reason is not None)
    bars[days[0]]['complete']=False
    assert trial(days,bars)['atr','price',None]['value'] is not None
