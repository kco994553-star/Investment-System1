"""Published parameter choices and their compatibility with the fixed display."""
import json
from pathlib import Path

import pytest

from investment_system.research import technical_display
from investment_system.technical import research_display


CATALOG = json.loads(Path(technical_display.__file__).with_name('chart_display_presets.json').read_bytes())


def test_standard_matches_the_adopted_company_chart():
    assert CATALOG['version'] == 'company-chart-sensitivity/1'
    assert CATALOG['scope'] == 'PRIVATE_COMPANY_CHART'
    assert CATALOG['default'] == 'standard'
    assert set(CATALOG['profiles']) == {'sensitive', 'standard', 'smooth'}
    row = CATALOG['profiles']['standard']
    fast, slow, signal = (row[key] for key in ('macd_fast', 'macd_slow', 'macd_signal'))
    expected = {f'SMA_{n}' for n in row['moving_average_periods']} | {
        f"RSI_{row['rsi_period']}", f'BOLL_UPPER_{row["bollinger_period"]}_{row["bollinger_standard_deviations"]}',
        f'MACD_{fast}_{slow}', f'MACD_SIGNAL_{signal}', f'MACD_HISTOGRAM_{fast}_{slow}_{signal}'}
    assert expected <= set(technical_display.PRICE_IDS)


@pytest.mark.parametrize(('profile', 'warmup', 'first_ma'), [
    ('sensitive', 17, 5.5), ('standard', 34, 10.5), ('smooth', 52, 15.5),
])
def test_profiles_on_consecutive_synthetic_session_closes(profile, warmup, first_ma):
    settings = CATALOG['profiles'][profile]
    closes = list(range(1, 181))
    period = settings['moving_average_periods'][0]
    sma, _ = research_display._sma(closes, period)
    assert sma[:period - 1] == [None] * (period - 1)
    assert sma[period - 1] == first_ma
    fast, _ = research_display._ema(closes, settings['macd_fast'])
    slow, _ = research_display._ema(closes, settings['macd_slow'])
    line = [None if a is None or b is None else a-b for a, b in zip(fast, slow)]
    signal, _ = research_display._ema(line, settings['macd_signal'])
    assert signal[:warmup - 1] == [None] * (warmup - 1)
    assert signal[warmup - 1] == pytest.approx((settings['macd_slow'] - settings['macd_fast']) / 2)
