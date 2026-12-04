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
