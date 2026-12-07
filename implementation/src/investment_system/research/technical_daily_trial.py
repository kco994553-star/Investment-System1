"""Private-only research scalars, evaluated on a producer-pinned trading calendar."""
from datetime import timedelta
from math import isfinite
from statistics import fmean, pstdev

from .technical_indicator_contract import SETTINGS


class Missing(ValueError):
    """A defined reason for an unevaluable component."""


def smooth(values, n, alpha):
    out = [None] * len(values)
    if len(values) >= n:
        out[n-1] = fmean(values[:n])
        for i in range(n, len(values)):
            out[i] = out[i-1] + alpha * (values[i] - out[i-1])
    return out


def ratio(a, b):
    if b == 0:
        raise Missing('ZERO_DENOMINATOR')
    return a / b


def calculate(audience, calendar, bars, indices, *, day, listed, basis, usd_vwap_scope):
    """day is the last closed session. Inputs are the frozen vintages available at its cutoff."""
    if audience != 'PRIVATE':
        return {'status': 'PRIVATE_ONLY'}
    days = [d for d in calendar if listed <= d <= day]
    if days != sorted(set(days)):
        raise ValueError('INVALID_CALENDAR')
    out = []
    pivot_dates = {}

    def window(n, fields, end=None):
        if not basis:
            raise Missing('BASIS_UNCONFIRMED')
        if not days or days[-1] != day:
            raise Missing('SESSION_GAP')
        dates = days if end is None else days[:end]
        if len(dates) < n:
            raise Missing('HISTORY_SHORT')
        rows = []
        for d in dates[-n:]:
            bar = bars.get(d)
            if not bar or bar.get('complete') is not True:
                raise Missing('SESSION_GAP')
            row = [bar.get(f) for f in fields]
            if any(type(x) not in (int, float) or not isfinite(x) for x in row):
                raise Missing('SOURCE_MISSING')
            if any(x < 0 if f == 'volume' else x <= 0 for f, x in zip(fields, row)):
                raise Missing('INVALID_VALUE')
            if {'high','low','close'} <= set(fields) and not bar['low'] <= bar['close'] <= bar['high']:
                raise Missing('INVALID_BAR')
            rows.append(row)
        return rows

    def scalar(key, component, unit, fn, state, scope=None):
        try:
            value = fn()
            tag, reason = state(value) if state else None, None
        except Missing as e:
            value, tag, reason = None, None, str(e)
        out.append(dict(indicator_id=key, component_id=component, day=day.isoformat(),
                        settings_id='standard', comparison_basis=scope, unit=unit,
                        value=value, filter_state=tag, reason=reason))

    def closes(n):
        return [c for c, in window(n,['close'])]

    def extremes(n, end=None):
        rows = window(n,['high','low','close'],end)
        return max(r[0] for r in rows), min(r[1] for r in rows)

    def range52(component):
        vals = []
        for lag in range(3 if component == 'position' else 1):
            close = closes(lag+1)[0]
            end = len(days)-lag
            start = days[end-1]-timedelta(weeks=52)
            if listed > start or calendar[0] > start:
                raise Missing('HISTORY_SHORT')
            hi, lo = extremes(sum(start < d <= days[end-1] for d in days[:end]), end)
            vals.append(ratio(close-lo,hi-lo) if component=='position' else
                        100*(close/(hi if component=='from_high' else lo)-1))
        return fmean(vals)

    def directional(adx):
        n = SETTINGS['adx' if adx else 'atr'][1]
        rows = window(max(min(len(days), 252),2*n if adx else n+1),['high','low','close'])
        tr, plus, minus = [], [], []
        for (h,l,c),(hh,ll,_) in zip(rows,rows[1:]):
            tr.append(max(hh-ll,abs(hh-c),abs(ll-c)))
            up, down = hh-h,l-ll
            plus.append(up if up>max(down,0) else 0)
            minus.append(down if down>max(up,0) else 0)
        if not adx:
            return smooth(tr,n,1/n)[-1]
        pos, neg = (smooth(v,n,1/n)[n-1:] for v in (plus,minus))
        dx = [100*ratio(abs(a-b),a+b) for a,b in zip(pos,neg)]
        return smooth(dx,n,1/n)[-1]

    def cloud():
        end=len(days)-26
        levels=[fmean(extremes(n,end)) for n in (9,26,52)]
        return closes(1)[0]/fmean([fmean(levels[:2]),levels[2]])-1

    def stochastic(lag):
        end=len(days)-lag
        hi,lo=extremes(14,end)
        return 100*ratio(closes(lag+1)[0]-lo,hi-lo)

    def divergence(which):
        cs=closes(max(min(len(days), 252),34 if which=='macd' else 15))
        dates=days[-len(cs):]
        if which=='rsi':
            diff=[b-a for a,b in zip(cs,cs[1:])]
            g,l=(smooth([max(0,sign*x) for x in diff],14,1/14) for sign in (1,-1))
            osc=[None]+[100*a/(a+b) if a is not None and a+b else None for a,b in zip(g,l)]
        else:
            fast,slow=(smooth(cs,n,2/(n+1)) for n in (12,26))
            line=[a-b for a,b in zip(fast[25:],slow[25:])]
            osc=[None]*25+[a-b if b is not None else None for a,b in zip(line,smooth(line,9,.2))]
        events=[]
        for sign in (1,-1):
            piv=[]
            for i in range(3,len(cs)-3):
                if all(sign*cs[i]>sign*cs[j] for j in range(i-3,i+4) if i!=j):
                    piv.append(i)
            if len(piv)>=2:
                a,b=piv[-2:]
                if osc[a] is not None and osc[b] is not None:
                    events.append((b,a,-sign if sign*(cs[b]-cs[a])>0 and sign*(osc[b]-osc[a])<0 else 0))
        if not events:
            raise Missing('CONFIRMED_PIVOT_PAIR_MISSING')
        b,a,signal=max(events)
        pivot_dates[which] = dict(first_pivot_day=dates[a].isoformat(), last_pivot_day=dates[b].isoformat(),
                                 confirmed_day=dates[b+3].isoformat())
        if b-a > 63:
            raise Missing('PIVOT_PAIR_TOO_FAR')
        if len(cs)-1-(b+3) > 21:
            raise Missing('PIVOT_CONFIRMATION_STALE')
        return signal

    def efficiency10():
        prices = closes(11)
        distance = sum(abs(b - a) for a, b in zip(prices, prices[1:]))
        return ratio(abs(prices[-1] - prices[0]), distance)

    def drawdown():
        peak=worst=0
        for c in closes(126):
            peak=max(peak,c)
            worst=max(worst,1-c/peak)
        return worst

    def indexed(scope,beta):
        n=126 if beta else 63
        cs=closes(n+1)
        series=indices.get(scope,{})
        ix=[series.get(d) for d in days[-n-1:]]
        if any(type(x) not in (int,float) or not isfinite(x) or x<=0 for x in ix):
            raise Missing('BENCHMARK_MISSING')
        if not beta:
            return 100*(cs[-1]/cs[0])/(ix[-1]/ix[0])
        a,b=([v/u-1 for u,v in zip(x,x[1:])] for x in (cs,ix))
        ma,mb=fmean(a),fmean(b)
        return ratio(sum((x-ma)*(y-mb) for x,y in zip(a,b)),sum((y-mb)**2 for y in b))

    def obv():
        rows=window(21,['close','volume'])
        return ratio(sum(((b>a)-(b<a))*v for (a,_),(b,v) in zip(rows,rows[1:])),sum(v for _,v in rows[1:]))

    def turnover():
        if not usd_vwap_scope:
            raise Missing('TRADE_SCOPE_OR_CURRENCY_UNCONFIRMED')
        return fmean(p*v for p,v in window(20,['vwap','volume']))

    def profile():
        rows=window(60,['high','low','close','volume'])
        hi=max(r[0] for r in rows)
        lo=min(r[1] for r in rows)
        width=(hi-lo)/20
        buckets=[0]*20
        for h,l,c,v in rows:
            buckets[min(19,int(ratio(fmean([h,l,c])-lo,width)))]+=v
        if not max(buckets):
            raise Missing('ZERO_DENOMINATOR')
        return rows[-1][2]/(lo+(buckets.index(max(buckets))+.5)*width)-1

    def mfi():
        flows=[(fmean([h,l,c]),v) for h,l,c,v in window(15,['high','low','close','volume'])]
        pos=sum(p*v for (q,_),(p,v) in zip(flows,flows[1:]) if p>q)
        neg=sum(p*v for (q,_),(p,v) in zip(flows,flows[1:]) if p<q)
        return 100*ratio(pos,pos+neg)

    def label(center):
        return lambda x: 'ABOVE' if x>center else 'BELOW' if x<center else 'AT'
    for k in ('position','from_high','from_low'):
        scalar('range_52w',k,'RATIO' if k=='position' else 'PERCENT',lambda:range52(k),label(.5 if k=='position' else 0))
    scalar('adx','adx','INDEX',lambda:directional(True),label(25))
    scalar('ichimoku','cloud_mid_distance','RATIO',cloud,label(0))
    for k,n in [('k',1),('d',3)]:
        scalar('stochastic',k,'PERCENT',lambda:fmean(stochastic(i) for i in range(n)),label(50))
    for k in ('rsi','macd'):
        scalar('divergence',k,'SIGN',lambda:divergence(k),label(0))
        out[-1]['settings_label'] = '연구 기본값 · 검증 전'
        out[-1].update(pivot_dates.get(k, dict(first_pivot_day=None,last_pivot_day=None,confirmed_day=None)))
    scalar('efficiency10','ratio','RATIO',efficiency10,None)
    out[-1]['label'] = '투자 유용성 미검증'
    scalar('atr','price','PRICE',lambda:directional(False),None)
    scalar('atr','normalized','RATIO',lambda:directional(False)/closes(1)[0],None)
    scalar('band_width','width','RATIO',lambda:4*pstdev(closes(20))/fmean(closes(20)),None)
    scalar('max_drawdown','loss','RATIO',drawdown,None)
    for scope in ('market','sector','industry'):
        scalar('beta','beta','RATIO',lambda:indexed(scope,True),label(1),scope)
        scalar('relative_strength','rebased','INDEX',lambda:indexed(scope,False),label(100),scope)
    scalar('obv','normalized_change','RATIO',obv,label(0))
    scalar('turnover','mean','USD_PER_TRADING_DAY',turnover,None)
    scalar('volume_profile','modal_distance','RATIO',profile,label(0))
    scalar('mfi','mfi','INDEX',mfi,label(50))
    return out
