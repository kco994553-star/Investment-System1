from datetime import datetime, timedelta, timezone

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
