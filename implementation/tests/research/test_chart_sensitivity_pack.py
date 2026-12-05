"""The five packed technical columns accept only the producer's fixed DC-58 identity."""
import json
from pathlib import Path
import runpy
import subprocess

import pytest

from investment_system.research.operating_technical_values import digest, fixed_technical_values

IMPLEMENTATION = Path(__file__).resolve().parents[2]
PARTS = IMPLEMENTATION / 'src/investment_system/product/web_app_scope_parts'


def test_user_exploration_cannot_replace_any_packed_technical_column():
    fixtures = runpy.run_path(str(IMPLEMENTATION / 'tools/kis_contract_fixture.py'))
    source = fixtures['handoff_fixtures']()['normal-result.json']['measures']

    def projection(doc):
        pin = digest(doc)
        roster = dict(evaluation_day=doc['evaluation_day'], companies=[dict(
            company_id='SYN', series_id=doc['series_id'], symbol=doc['symbol'], measures_sha256=pin)])
        return fixed_technical_values(roster, {pin: doc}, roster_sha256=digest(roster))

    before = projection(source)
    assert len(before['columns'][1:]) == 5 and any(v is not None for v in before['rows'][0][1:])
    script = """
      const part = require('./chart-sensitivity');
      const bars = require('../web_assets/chart-bars');
      const vectors = require('../../../../tests/fixtures/pattern_engine_reference_v1.json');
      const input = vectors.cases.find(x => x.id === 'pivots_zigzag_daily').input;
      const readBars = () => ({state:'LIVE', series:bars.normalize(input.history), actions:input.actions});
      Promise.all(['sensitive', 'smooth'].map(profile => part.load({profile, readBars})))
        .then(results => console.log(JSON.stringify(results.map(r => r.metadata))));
    """
    result = subprocess.run(['node', '-e', script], cwd=PARTS, capture_output=True, text=True, check=True)
    profiles = json.loads(result.stdout)
    assert [meta['settings']['zone']['profile'] for meta in profiles] == ['sensitive', 'smooth']
    for meta in profiles:
        assert meta['run_mode'] == 'USER_SETTINGS'
        for changes in [{'settings_version': meta['pattern_rules']['zone']['rule_version']}, {'settings_sha256': meta['pattern_rules']['zone']['params_sha256']}]:
            with pytest.raises(ValueError, match='TECHNICAL_SETTINGS_MISMATCH'):
                projection(source | changes)
        assert projection(source) == before
