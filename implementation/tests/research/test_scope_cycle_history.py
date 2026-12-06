from investment_system.research.scope_cycle_history import completed_periods, group_history
import pytest


def test_runs_require_two_observed_transitions_and_exclude_gaps():
    seq = ['RECOVERY','EXPANSION','EXPANSION','SLOWDOWN',None,'RECOVERY','EXPANSION','RECOVERY']
    rows = [dict(day=f'2025-{i:02}-01',phase=s) for i,s in zip([1,2,3,4,5,7,8,9],seq)]
    stats = completed_periods(rows,'MONTH')
    assert stats['phases']['EXPANSION'] == dict(count=2,median=1.5,mean=1.5,minimum=1,maximum=2)
    assert stats['phases']['SLOWDOWN']['median'] is None and stats['typical_cycle'] is None
    assert stats['observed_current_length'] == 1
    with pytest.raises(ValueError):
        completed_periods(rows+rows,'MONTH')


def test_quarterly_coverage_and_asof():
    quarters = []
    for i in range(10):
        day = f'{2020+i//4}-{1+3*(i%4):02}-01'
        obs = dict(quarter=day,scope='PUBLIC_SEC',available_at=day+'T12:00:00Z',source_hash='a'*64,growth_pp=i)
        members = {str(j):dict(obs,issuer=str(j)) for j in range(5)}
        quarters.append(dict(day=day,cutoff=day+'T17:00:00Z',roster_hash='b'*64,members=members))
    quarters[-1]['members']['0']['available_at']='2030-01-01T00:00:00Z'
    out = group_history(quarters)
    assert out['history'][8]['phase']=='EXPANSION' and out['history'][8]['baseline']==3.5
    assert out['history'][9]['reason']=='ISSUER_COVERAGE' and out['history'][9]['valid']==4
    assert out['clarity'] is None


def test_monthly_vintages_and_public_price_boundary():
    from investment_system.research.scope_cycle_history import monthly_history
    assert monthly_history('MARKET','PUBLIC',None) == {'reason':'PRIVATE_ONLY'}
    src = dict(kind='ECONOMY',day='2025-01-31',audience='PUBLIC',method='AS_KNOWN',
               available_at='2025-01-31T12:00:00Z',sha256='b'*64,value=.5,
               provisional='RECOVERY',confirmed=None)
    packet = dict(day=src['day'], cutoff='2025-01-31T23:00:00Z',source=src)
    assert monthly_history('ECONOMY','PUBLIC',[packet])['history'][0]['provisional']=='RECOVERY'
    src['available_at']='2025-02-01T00:00:00Z'
    assert monthly_history('ECONOMY','PUBLIC',[packet])['history'][0]['value'] is None


def test_impulses_require_prior_baseline_and_observed_following_quarter():
    from investment_system.research.scope_cycle_history import sensitivity
    rows = [dict(day=f'{2000+i//4}-{1+3*(i%4):02}-01',driver_change=(-1)**i,
                 growth_pp=4*(i%2)) for i in range(24)]
    assert sensitivity(rows)==dict(events=15, matching=15, effect_pp=4, grade='LARGE', reason=None)
    assert sensitivity(rows[:12])['reason']=='FEWER_THAN_8_EVENTS'


@pytest.mark.parametrize('months, phases, expected', [
    ([1, 2], ['SLOWDOWN']*2, True),
    ([1, 2], [None, 'SLOWDOWN'], True),
    ([1, 3], ['RECOVERY', 'SLOWDOWN'], True),
    ([1, 2], ['RECOVERY', 'SLOWDOWN'], False),
    ([1, 2], ['RECOVERY', None], None),
])
def test_current_duration_bound(months, phases, expected):
    rows = [dict(day=f'2025-{m:02}-01', phase=p) for m, p in zip(months, phases)]
    assert completed_periods(rows, 'MONTH')['current_is_lower_bound'] is expected


def noisy_quarters():
    from math import pi, sin
    from random import Random
    rng = Random(3)
    quarters = []
    for i in range(68):
        day = f'{2000+i//4}-{3+3*(i%4):02}-28'
        cutoff = day+'T23:00:00Z'
        members = {str(j): dict(issuer=str(j), scope='PUBLIC_SEC', quarter=day,
                   source_hash='a'*64, available_at=cutoff,
                   growth_pp=6*sin(2*pi*i/20)+rng.gauss(0,4)) for j in range(12)}
        quarters.append(dict(day=day,cutoff=cutoff,roster_hash='b'*64,members=members))
    return quarters


def test_known_noisy_cycle_research_candidate():
    sample = noisy_quarters()
    rules = dict(direction_lag=2, baseline_window=40, confirm=True)
    result = group_history(sample, **rules)
    assert abs(result['durations']['typical_cycle']-20) <= 3
    assert group_history(sample[:36], **rules)['history'] == result['history'][:36]


def test_good_warning_is_preserved_as_observed_phase():
    from investment_system.research.scope_cycle_history import monthly_history
    packets = []
    for month, state in enumerate(['NORMAL', 'GOOD', 'GOOD', 'CAUTION'], 1):
        day = f'2026-{month:02}-28'
        cutoff = day+'T15:00:00Z'
        source = dict(day=day, kind='WARNING', audience='PUBLIC', method='AS_KNOWN',
                      available_at=cutoff, sha256='b'*64, value=1, state=state)
        packets.append(dict(day=day, cutoff=cutoff, source=source))
    result = monthly_history('WARNING','PUBLIC',packets)
    assert result['durations']['phases']['GOOD']['median'] == 2
    assert [r['phase'] for r in result['history']] == ['NORMAL','GOOD','GOOD','CAUTION']


def test_zero_effect_has_no_comparison_direction():
    from investment_system.research.scope_cycle_history import sensitivity
    rows = [dict(day=f'{2000+i//4}-{1+3*(i%4):02}-01', driver_change=(-1)**i,
                 growth_pp=0) for i in range(24)]
    result = sensitivity(rows)
    assert result['events'] == 15 and result['effect_pp'] == 0 and result['matching'] is None


def test_duration_phase_basis():
    assert group_history([],confirm=True)['durations']['phase_basis'] == 'CONFIRMED'
    assert group_history([])['durations']['phase_basis'] == 'PROVISIONAL'
