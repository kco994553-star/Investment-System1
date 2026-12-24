from copy import deepcopy
from pathlib import Path
import runpy

import pytest

from investment_system.research.operating_technical_values import digest, fixed_technical_values


@pytest.fixture(scope='module')
def original():
    handoff_fixtures = runpy.run_path(str(Path(__file__).parents[2] / 'tools/kis_contract_fixture.py'))['handoff_fixtures']
    return handoff_fixtures()['normal-result.json']['measures']


def project(document):
    source = digest(document)
    rows = [dict(company_id='A', series_id='SYNTHETIC:REQUEST:1', symbol='SYN', measures_sha256=source),
            dict(company_id='B', series_id=None, symbol=None, measures_sha256=None),
            dict(company_id='C', series_id='another', symbol='C', measures_sha256=None)]
    roster = dict(evaluation_day='2026-11-13', companies=rows)
    return fixed_technical_values(roster, {source: document}, roster_sha256=digest(roster))


def test_fixed_values_preserve_precision_and_independent_missing_reasons(original):
    out = project(original)
    assert out['columns'][1:] == ['momentum_3m', 'momentum_6m', 'momentum_12m', 'volatility_6m', 'dollar_volume_6m']
    assert out['rows'][0] == ['A', '6.2862669245647969052224371373307543520309477756286', None, None, None, None]
    assert out['null_reasons'][0][1] == []
    assert 'TRADE_SCOPE_UNCONFIRMED' in out['null_reasons'][0][-1]
    assert out['rows'][1][1:] == out['rows'][2][1:] == [None] * 5
    assert out['null_reasons'][1][1] == ['SERIES_UNBOUND']
    assert out['null_reasons'][2][1] == ['MEASURES_UNAVAILABLE']


@pytest.mark.parametrize('changes', [
    {'settings_sha256': '0' * 64}, {'settings_version': 'other'}, {'publication_scope': 'PUBLIC'},
    {'series_id': 'wrong'}, {'symbol': 'other'}, {'evaluation_day': '2026-11-12'}, {'data_asof': '2026-11-12'},
])
def test_incompatible_document_is_rejected(original, changes):
    with pytest.raises(ValueError):
        project(original | changes)


def test_diagnostics_never_fill_a_missing_value(original):
    document = deepcopy(original)
    metric = document['metrics']['dollar_volume_6m']
    metric.update(raw_value='123', reference_value='123')
    assert project(document)['rows'][0][-1] is None
    metric.update(value='123')
    with pytest.raises(ValueError, match='METRIC_CONTRACT'):
        project(document)


def test_reject_duplicate_series_and_extra_or_missing_source(original):
    pin = digest(original)
    binding = dict(company_id='A', series_id=original['series_id'], symbol=original['symbol'], measures_sha256=pin)
    roster = dict(evaluation_day=original['signal_day'], companies=[binding])
    for sources, reason in [({}, 'MEASURES_PIN'), ({pin: original, 'extra': original}, 'EXTRA_SOURCE')]:
        with pytest.raises(ValueError, match=reason):
            fixed_technical_values(roster, sources, roster_sha256=digest(roster))
    with pytest.raises(ValueError, match='ROSTER_PIN'):
        fixed_technical_values(roster, {pin: original}, roster_sha256='0' * 64)
    roster['companies'].append(binding | {'company_id': 'B'})
    with pytest.raises(ValueError, match='SERIES_BINDING'):
        fixed_technical_values(roster, {pin: original}, roster_sha256=digest(roster))


@pytest.mark.parametrize('state', ['VALUE', 'UNKNOWN', None])
def test_missing_value_requires_a_missing_metric_state(original, state):
    document = deepcopy(original)
    metric = document['metrics']['momentum_12m']
    assert metric['value'] is None and metric['null_reasons']
    metric['state'] = state
    with pytest.raises(ValueError, match='TECHNICAL_METRIC_CONTRACT'):
        project(document)


@pytest.fixture(scope='module')
def technical_cases():
    fixture = runpy.run_path(str(Path(__file__).parents[2] / 'tools/kis_contract_fixture.py'))
    return fixture['handoff_fixtures']()


@pytest.mark.parametrize('case', ['normal', 'split'])
@pytest.mark.parametrize('rounding', ['ROUND_CEILING', 'ROUND_UP', 'ROUND_DOWN', 'ROUND_FLOOR',
                                      'ROUND_HALF_EVEN', 'ROUND_HALF_DOWN', 'ROUND_HALF_UP', 'ROUND_05UP'])
def test_technical_rounding_is_local(technical_cases, case, rounding):
    from decimal import localcontext
    from investment_system.research.technical_handoff import prepare_technical

    expected = technical_cases[case + '-result.json']['measures']
    with localcontext() as caller:
        caller.rounding = rounding
        actual = prepare_technical(**technical_cases[case + '-job.json']['arguments'])['measures']
        assert caller.rounding == rounding
    assert digest(actual) == digest(expected)
    assert project(actual) == project(expected)


@pytest.mark.parametrize('case', ['normal', 'split'])
def test_technical_inexact_trap_is_local(technical_cases, case):
    from decimal import Inexact, getcontext, localcontext
    from investment_system.research.private_technical_board import measure_contract

    with localcontext() as caller:
        caller.traps[Inexact] = True
        caller.clear_flags()
        actual = measure_contract(**technical_cases[case + '-job.json']['arguments'])
        assert getcontext() is caller and caller.traps[Inexact] and not caller.flags[Inexact]
    assert actual == technical_cases[case + '-result.json']['measures']
