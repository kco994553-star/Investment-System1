from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from investment_system.macro import evidence_lines as el

SID = 'FED:G17:IP.B50001.S'
OTHER = 'BLS:LNS14000000'
START = datetime(2026, 10, 1, 10, tzinfo=timezone.utc)
DAY = timedelta(days=1)


def build(previous, now, acquired, values):
    captures = {SID: {'rows': values, 'acquired_at': acquired},
                OTHER: {'rows': {'2026-06': 4}, 'acquired_at': now}}
    out = el.build(captures, previous=previous,
                   previous_state='LOADED' if previous else 'NO_LIVE', now=now)
    el.require_macro_evidence(out)
    assert out['series'][OTHER]['state'] == 'LIVE'
    return out


@pytest.fixture
def previous():
    first = build(None, START, START, {'2026-06': 100})
    return build(first, START + DAY, START + DAY, {'2026-06': 101})


@pytest.mark.parametrize('offset', [-1, 0, 1, 3])
def test_invalid_revision_keeps_previous_series(previous, offset):
    out = build(previous, START + 2 * DAY, START + offset * DAY, {'2026-06': 102})
    row = out['series'][SID]
    assert (row['state'], row['reason']) == ('NOT_AVAILABLE', 'SCHEMA_MISMATCH')
    for key in ('obs', 'history', 'last_success_at', 'baseline_at'):
        assert row[key] == previous['series'][SID][key]
    for key in ('releases', 'events'):
        assert out[key] == previous[key]


def test_same_instant_replay_and_later_revision(previous):
    now = START + 2 * DAY
    same = (START + DAY).astimezone(timezone(timedelta(hours=9)))
    replay = build(previous, now, same, {'2026-06': 101})
    assert replay['series'][SID] == previous['series'][SID]
    assert replay['releases'] == previous['releases']
    revised = build(replay, now, now, {'2026-06': 102})
    assert [r['v'] for r in revised['series'][SID]['history']['2026-06']] == [100, 101, 102]


def test_same_instant_cannot_add_period(previous):
    out = build(previous, START + 2 * DAY, START + DAY, {'2026-07': 102})
    assert out['series'][SID]['state'] == 'NOT_AVAILABLE'
    assert out['series'][SID]['obs'] == previous['series'][SID]['obs']


def test_future_baseline_is_not_accepted():
    out = build(None, START, START + timedelta(microseconds=1), {'2026-06': 100})
    assert out['series'][SID]['obs'] == []
    assert out['series'][SID]['last_success_at'] is None


@pytest.mark.parametrize('fold', [0, 1])
def test_repeated_hour_replay_and_conflict(fold):
    local = datetime(2026, 11, 1, 1, 30, tzinfo=ZoneInfo('America/New_York'), fold=fold)
    t = local.astimezone(timezone.utc)
    before = t - timedelta(microseconds=1)
    first = build(None, before, before, {'2026-06': 100})
    previous = build(first, t, t, {'2026-06': 101})
    now = t + timedelta(hours=2)
    replay = build(previous, now, local, {'2026-06': 101})
    assert replay['series'][SID] == previous['series'][SID]
    conflict = build(previous, now, local, {'2026-06': 102})
    assert conflict['series'][SID]['state'] == 'NOT_AVAILABLE'
    for key in ('obs', 'history', 'last_success_at'):
        assert conflict['series'][SID][key] == previous['series'][SID][key]
    assert conflict['releases'] == previous['releases']


def test_repeated_hour_is_ordered_by_instant():
    first = datetime(2026, 11, 1, 1, 30, tzinfo=ZoneInfo('America/New_York'))
    second = first.replace(fold=1)
    future = build(None, first, second, {'2026-06': 100})
    assert future['series'][SID]['obs'] == []
    valid = build(None, second, first, {'2026-06': 100})
    revised = build(valid, second, second, {'2026-06': 101})
    assert revised['series'][SID]['last_success_at'] == '2026-11-01T06:30:00Z'
    assert revised['series'][SID]['obs'] == [['2026-06', 101]]


def test_release_in_second_fold_is_after_first_collection():
    first = datetime(2026, 11, 1, 1, 30, tzinfo=ZoneInfo('America/New_York'))
    capture = {'acquired_at': first, 'release': {'at': first.replace(fold=1)}}
    assert el._timing(capture, None)['basis'] == 'COLLECTION_TIME'


def test_naive_capture_is_isolated():
    out = build(None, START, START.replace(tzinfo=None), {'2026-06': 100})
    assert out['series'][SID]['state'] == 'NOT_AVAILABLE'


def test_naive_generation_clock_is_rejected_before_series_processing():
    with pytest.raises(ValueError, match='MACRO_EVIDENCE_TIME'):
        build(None, START.replace(tzinfo=None), START, {'2026-06': 100})
