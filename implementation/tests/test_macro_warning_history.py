import calendar

from investment_system.macro.warning_history import (
    activation_summary, month_index, monthly_candidates, recession_timing, sector_difference,
)
from tests.test_macro_economy_position import vintage


def dates(n):
    return [f'{2027+i//12}-{1+i%12:02}-{calendar.monthrange(2027+i//12,1+i%12)[1]}T23:59:59Z'
            for i in range(n)]


def test_archive_three_thresholds():
    stamps = dates(6)
    archives = [vintage(s, rising=i in (0,5)) for i,s in enumerate(stamps) if i != 4]
    out = monthly_candidates(archives, stamps)
    assert len(out) == 13
    for n in (1,2,3):
        rows = out['E09'][n]
        assert [r['phase'] for r in rows] == ['NORMAL']+['CAUTION']*(n-1)+['WARNING']*(4-n)+[None,'NORMAL']
        assert activation_summary(rows)['WARNING']['observed_months'] == 4-n
        assert [r['phase'] for r in out['E36'][n]] == ['GOOD']+[r['phase'] for r in rows[1:5]]+['GOOD']
        assert all(r['phase'] is None for r in out['E01'][n])
        assert all(r['source_hash'] for r in rows if r['phase'] is not None)


def test_signed_lead_lag_and_false_alarm():
    rows = [dict(day=s,phase='WARNING' if i in (10,38,93) else 'NORMAL') for i,s in enumerate(dates(130))]
    start = month_index(rows[0]['day'])
    result = recession_timing(rows,[start+40,start+90],start,start+129)
    assert result == dict(recessions=2,leading=1,matched=2,offset_median=.5,
                          offset_range=[-2,3],nearest_offsets=[-2,3],onset_counts=[1,1],false_alarms=1)


def test_quarters_with_complete_inputs_only():
    rows = [dict(day=s,phase='WARNING' if i//3%2 else 'NORMAL') for i,s in enumerate(dates(48))]
    start = month_index(rows[0]['day'])//3
    growth = {start+i: i%2*2 for i in range(16)}
    assert sector_difference(rows,growth) == dict(on=8,off=8,difference_pp=2)
    rows[0]['phase']=None
    assert sector_difference(rows,growth) == dict(on=8,off=7,difference_pp=None)

def test_early_warning_survives_later_reactivation():
    rows = [dict(day=s,phase='WARNING' if 22 <= i < 28 or i == 42 else 'NORMAL')
            for i,s in enumerate(dates(80))]
    start = month_index(rows[0]['day'])
    result = recession_timing(rows,[start+40],start,start+79)
    assert (result['offset_median'], result['leading']) == (-18,1)
    assert result['nearest_offsets'] == [2] and result['onset_counts'] == [2]
    stats = activation_summary(rows)['WARNING']
    assert stats['completed_count'] == 2 and stats['completed_median'] == 3.5
    assert activation_summary(rows[22:25])['WARNING']['current_is_lower_bound'] is True
