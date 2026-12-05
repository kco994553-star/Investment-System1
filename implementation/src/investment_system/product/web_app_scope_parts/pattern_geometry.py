"""Reference geometry on already confirmed anchors and complete OHLC bars; prices stay private."""
from math import isfinite


def line(a, b):
    x1, y1 = a
    x2, y2 = b
    if not all(isfinite(x) for x in (*a, *b)) or x2 <= x1:
        return None
    slope = (y2 - y1) / (x2 - x1)
    return [slope, y1 - slope * x1]


def apex(upper, lower):
    if upper is None or lower is None or upper[0] == lower[0]:
        return None
    return (lower[1] - upper[1]) / (upper[0] - lower[0])


def candle(bar):
    o, h, lo, c = bar
    if not all(isfinite(x) for x in bar) or h < max(o, c) or lo > min(o, c):
        return None
    return [abs(c - o), h - max(o, c), min(o, c) - lo, h - lo]


def gap(previous, current):
    if candle(previous) is None or candle(current) is None:
        return None
    return max(0, current[2] - previous[1]) - max(0, previous[2] - current[1])


def live_objects(transitions, as_of, rule_version, params_sha256):
    """Fold eligible, ordered producer transitions for one symbol/timeframe at its last complete bar."""
    objects = {}
    for row in transitions:
        if row['rule_version'] != rule_version or row['params_sha256'] != params_sha256:
            raise ValueError('RULE_MISMATCH')
        if row['known_at'] <= as_of and row['object_kind'] == 'SIGNAL':
            objects[row['object_id']] = row
    formed, observing, ended = [], [], 0
    for key, row in sorted(objects.items()):
        if row['event'] == 'OBSERVATION_ENDED':
            ended += 1
        elif row['state'] == 'FORMED':
            formed.append(key)
        elif row['state'] == 'CONFIRMED':
            observing.append(key)
    return {'formed_ids': formed, 'confirmed_observing_ids': observing, 'ended_count': ended}
