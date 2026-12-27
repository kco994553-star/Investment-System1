"""Synthetic input boundaries for research measures and raw liquidity."""
from decimal import Decimal

import pytest

from investment_system.research.exp_deciles import liquidity, technical_measures as tech


@pytest.mark.parametrize("parse", [tech.number, liquidity._number])
def test_decimal_components_are_not_input_numbers(parse):
    # Decimal accepts a (sign, digits, exponent) sequence, including JSON lists.
    assert parse([0, [1, 2], -1]) is None
    assert parse((0, (1, 2), -1)) is None
    assert parse("1.2") == parse(Decimal("1.2")) == Decimal("1.2")
    assert parse(2) == 2
    assert parse(True) is None and parse(1.2) is None


@pytest.mark.parametrize("field,value", [
    ("close", "4"), ("volume", "4"), ("vwap", "4"), ("quality_reasons", ["VOLUME_INVALID"]),
])
def test_raw_duplicates_across_price_and_liquidity_inputs(field, value):
    day = "2026-12-21"
    row = dict(returned_symbol="TEST", date=day, price_basis="RAW", source_sha256="a" * 64,
               source_timestamp=day + "T05:00:00Z", close="2", volume="3", vwap="2", quality_reasons=[])
    other = {**row, field: value}

    def measure(prices, volumes):
        return tech.measure(prices, signal_day=day, symbol="TEST", series_id="test",
                            evidence={"price_basis": prices[0]["price_basis"]}, liquidity_rows=volumes)

    for prices, volumes in [([row, other], None), ([row], [row, other]), ([row], [other])]:
        with pytest.raises(ValueError, match="^CONFLICTING_DAY$"):
            measure(prices, volumes)
    assert measure([dict(row, price_basis="SPLIT_ADJUSTED")], [other])["metrics"]
    assert measure([row], [dict(row, source_sha256="b" * 64)]) == measure([row], None)


@pytest.mark.parametrize("field", ["close", "volume", "vwap"])
@pytest.mark.parametrize("invalid", [True, 1.0])
@pytest.mark.parametrize("reverse", [False, True])
@pytest.mark.parametrize("location", ["prices", "liquidity", "across"])
def test_equal_raw_values_with_different_numeric_validity_conflict(field, invalid, reverse, location):
    day = "2026-12-21"
    valid = dict(returned_symbol="TEST", date=day, price_basis="RAW", source_sha256="a" * 64,
                 source_timestamp=day + "T05:00:00Z", close=1, volume=1, vwap=1, quality_reasons=[])
    # Python equality alone cannot distinguish 1 from True or 1.0.
    first, second = valid, {**valid, field: invalid}
    if reverse:
        first, second = second, first
    prices, volumes = {
        "prices": ([first, second], None),
        "liquidity": ([dict(valid, price_basis="SPLIT_ADJUSTED")], [first, second]),
        "across": ([first], [second]),
    }[location]
    with pytest.raises(ValueError, match="^CONFLICTING_DAY$"):
        tech.measure(prices, signal_day=day, symbol="TEST", series_id="test",
                     evidence={"price_basis": prices[0]["price_basis"]}, liquidity_rows=volumes)
