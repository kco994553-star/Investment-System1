"""Unadopted daily-bar candidates. Input is a contiguous, pinned complete-bar prefix."""
from math import isfinite


def screen(audience, rows):
    if audience != "PRIVATE":
        return {"status":"PRIVATE_ONLY"}
    def component(n, fn):
        if len(rows) < n:
            return {'value': None, 'reason':'HISTORY_SHORT'}
        window = rows[-n:]
        for r in window:
            if r is None or r.get('complete') is not True:
                return {'value':None, 'reason':'SESSION_GAP'}
            if any(type(r.get(k)) not in (int,float) or not isfinite(r[k]) for k in ('high','low','close')):
                return {'value':None, 'reason':'SOURCE_MISSING'}
            if not 0 < r['low'] <= r['close'] <= r['high']:
                return {'value':None, 'reason':'INVALID_BAR'}
        value = fn(window)
        return {'value':value,'reason':'ZERO_DENOMINATOR' if value is None else None}

    def inside(rs):
        a,b,c=rs
        return b['high'] < a['high'] and b['low'] > a['low'] and c['close'] > b['high']

    def nr7(rs):
        widths=[r['high']-r['low'] for r in rs]
        return widths[-1] < min(widths[:-1])

    def efficiency(rs):
        cs=[r['close'] for r in rs]
        distance=sum(abs(b-a) for a,b in zip(cs,cs[1:]))
        return abs(cs[-1]-cs[0])/distance if distance else None

    def close_location(rs):
        r=rs[-1]
        if r['high']!=r['low']:
            return (r['close']-r['low'])/(r['high']-r['low'])

    return {'day':rows[-1].get('day') if rows and rows[-1] else None,
            'inside_breakout':component(3,inside),'narrowest_seven':component(7,nr7),
            'efficiency10':component(11,efficiency),'close_location':component(1,close_location)}
