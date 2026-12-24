import pytest

from investment_system.research.current_group_index import display_index
from investment_system.research.common_classification.intervals import as_of, public_history


def test_current_members_only_for_display_and_gap_handling():
    decisions = [dict(company_id=k, issuer_id=k, status="ASSIGNED", sector_id="FINANCIALS", industry_id="bank_credit",
                      review_kind="OPERATING_CONFIRMATION", confirmed_at="2026-10-30T12:00:00Z",
                      evidence_available_at="2026-10-30T10:00:00Z", review_sha256="a"*64,
                      incorporation_country=None, headquarters_country=None) for k in ("A", "B")]
    dates = ["2026-10-23", "2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30"]
    prices = {"one": dict(zip(dates, [None, 10, 12, None, 15, 15])),
              "two": dict(zip(dates, [None, 20, 16, None, None, 20]))}
    def compute():
        return display_index(public_history(decisions, ["bank_credit", "risk_insurance"]), {"A": ["A","one"], "B": ["B","two"]},
                             dates[-1], dates[-1]+"T12:05:00Z", dates, prices, close_basis="synthetic-adjusted/1")
    p = compute()
    assert all(row is None for row in as_of(public_history(decisions, ["bank_credit"]), {"A":"A","B":"B"},
                                            dates[1], dates[-1]+"T12:05:00Z").values())
    rows = [r for r in p["rows"] if r[0]=="sector_id"]
    assert [r[3] for r in rows] == [None, 100, 100, None, 125, 125]
    assert rows[4][4] is None and rows[4][7:10] == [1, dates[2], dates[1]]
    assert rows[5][4] == 0 and rows[5][7] == 1
    decisions[0]["industry_id"] = "risk_insurance"
    assert compute()["series_revision"] != p["series_revision"]
    prices["one"][dates[1]] = 0
    with pytest.raises(ValueError, match="CLOSE_INVALID"):
        compute()


def test_market_pack_uses_all_current_members_and_consecutive_session_means():
    from datetime import date, timedelta
    from decimal import Decimal
    from investment_system.research.current_group_index import screen_group_index
    days = [(date(2026, 8, 1) + timedelta(days=i)).isoformat() for i in range(100)
            if (date(2026, 8, 1) + timedelta(days=i)).weekday() < 5][-61:]
    prices = {"a": dict.fromkeys(days, 100), "b": dict.fromkeys(days, 100)}
    for security in prices:
        prices[security][days[-4]] = None
    prices["a"][days[-2]] = 110
    prices["b"][days[-2]] = 110
    result = screen_group_index(public_history([], []), {"a": ["one", "a"], "b": ["two", "b"]},
                                days[-1], days[-1]+"T20:00:00Z", days, prices, close_basis="test/1")
    rows = [dict(zip(result["columns"], r)) for r in result["rows"]]
    assert len(rows) == 60 and all((r["scope"], r["scope_id"], r["member_count"]) == ("market", "*", 2) for r in rows)
    assert rows[0]["base_day"] == days[1] and rows[0]["up_count"] is None
    assert rows[4]["ma5"] == rows[19]["ma20"] == "100"
    assert rows[-4]["level"] is None and rows[-3]["level"] == "100"
    assert rows[-3]["daily_return_pct"] is None and rows[-3]["evaluable_count"] == 0
    assert rows[-2]["up_count"] == 2 and Decimal(rows[-2]["daily_return_pct"]) == 10
    assert rows[-1]["ma5"] is None


def test_composition_pin_tracks_groups_known_at_the_cutoff():
    from investment_system.research.current_group_index import screen_group_index

    day = "2026-10-30"
    decision = dict(company_id="A", issuer_id="issuer", status="ASSIGNED", sector_id="FINANCIALS",
                    industry_id="bank_credit", review_kind="OPERATING_CONFIRMATION",
                    confirmed_at=day + "T12:00:00Z", evidence_available_at=day + "T10:00:00Z",
                    review_sha256="a" * 64, incorporation_country=None, headquarters_country=None)
    history = public_history([decision], ["bank_credit"])

    def at(hour):
        return screen_group_index(history, {"A": ["issuer", "security"]}, day, day + hour,
                                  [day], {"security": {day: 10}}, close_basis="synthetic/1")

    before, confirmed, later = (at(hour) for hour in ("T11:59:59Z", "T12:00:00Z", "T13:00:00Z"))
    assert {row[0] for row in before["rows"]} == {"market"}
    assert {row[0] for row in confirmed["rows"]} == {"market", "sector", "industry"}
    assert before["composition_sha256"] != confirmed["composition_sha256"]
    assert confirmed["composition_sha256"] == later["composition_sha256"]


@pytest.mark.parametrize("precision,rounding", [(34, "ROUND_HALF_EVEN"), (28, "ROUND_DOWN")])
def test_screen_index_is_independent_of_caller_decimal_context(precision, rounding):
    from datetime import date, timedelta
    from decimal import Context, ROUND_HALF_EVEN, localcontext
    from investment_system.research.current_group_index import screen_group_index

    start = date(2026, 8, 3)
    days = [(start + timedelta(days=i)).isoformat() for i in range(84) if i % 7 < 5]
    prices = {"a": {day: None if i == 29 else 100 + i for i, day in enumerate(days)}}

    def compute():
        return screen_group_index(public_history([], []), {"a": ["one", "a"]},
                                  days[-1], days[-1] + "T20:00:00Z", days, prices, close_basis="test/1")

    with localcontext(Context(prec=28, rounding=ROUND_HALF_EVEN)):
        baseline = compute()
    with localcontext(Context(prec=precision, rounding=rounding)) as caller:
        result = compute()
        assert (caller.prec, caller.rounding) == (precision, rounding)
    assert result["series_revision"] == baseline["series_revision"]
    assert result == baseline
