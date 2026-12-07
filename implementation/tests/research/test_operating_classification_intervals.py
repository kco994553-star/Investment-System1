from copy import deepcopy

import pytest

from investment_system.research.common_classification.intervals import as_of, public_history as produce, resolve


CLOCK = "2027-01-01T23:59:00Z"


def public_history(decisions, groups):
    return produce(decisions, groups, now=CLOCK)


def review(when, *, issuer="one", industry="bank_credit", **kwargs):
    return dict(company_id="listing", issuer_id=issuer, review_kind="OPERATING_CONFIRMATION",
                confirmed_at=when + "T15:00:00Z", evidence_available_at=when + "T12:00:00Z",
                review_sha256="1" * 64, status="ASSIGNED", sector_id="FINANCIALS", industry_id=industry,
                incorporation_country="US", headquarters_country=None, **kwargs)


def get(file, date, issuer="one", asof=None):
    return as_of(file, {"listing": issuer}, date, asof or date + "T23:00:00Z", now=CLOCK)["listing"]


def test_public_contract_half_open_no_backfill_and_no_private_evidence():
    first = review("2026-12-04", private_notes="synthetic private evidence")
    second = review("2026-12-10", industry="risk_insurance")
    h = public_history([second, first], ["bank_credit", "risk_insurance"])
    assert get(h, "2026-11-04") is None
    assert get(h, "2026-12-03", asof="2026-12-12T23:00:00Z") is None
    assert get(h, "2026-12-04", asof="2026-12-04T14:00:00Z") is None
    assert get(h, "2026-12-09")["industry_id"] == "bank_credit"
    assert h["rows"][0]["valid_to"] == "2026-12-10"
    assert get(h, "2026-12-10")["industry_id"] == "risk_insurance"
    assert get(h, "2027-01-01")["valid_to"] is None
    assert "review_sha256" not in h["rows"][0] and "private_notes" not in h["rows"][0]


def test_new_filing_pending_and_listing_reuse_leave_real_gaps():
    first = review("2026-12-04", valid_to="2026-12-06", end_known_at="2026-12-06T05:00:00Z")
    pending = review("2026-12-08") | dict(status="PENDING_REVIEW", sector_id=None, industry_id=None)
    new = review("2026-12-10", issuer="two")
    h = public_history([first, pending, new], ["bank_credit"])
    assert get(h, "2026-12-06") is None
    assert get(h, "2026-12-08")["industry_id"] is None
    assert get(h, "2026-12-11") is None
    assert get(h, "2026-12-11", "two")["industry_id"] == "bank_credit"


def test_legacy_grade_future_evidence_overlap_and_same_day_ambiguity_rejected():
    row = review("2026-12-04")
    for changes in ({"review_kind": "EVALUATION_ONLY"}, {"review_sha256": ""},
                    {"evidence_available_at": "2026-12-12T00:00:00Z"}):
        with pytest.raises(ValueError):
            public_history([row | changes], ["bank_credit"])
    with pytest.raises(ValueError):
        public_history([row, deepcopy(row)], ["bank_credit"])
    with pytest.raises(ValueError, match="OVERLAP"):
        public_history([row | {"valid_to": "2026-12-14", "end_known_at": "2026-12-14T00:00:00Z"}, review("2026-12-10")], ["bank_credit"])


def test_resolution_reasons_and_clock_are_explicit():
    h = public_history([review("2026-12-04", valid_to="2026-12-06", end_known_at="2026-12-06T12:00:00Z")], ["bank_credit"])
    for listing, issuer, date, hour, expected in [
        ("none", "one", "2026-12-05", "10", "NO_RECORD"), ("listing", "one", "2026-12-03", "10", "BEFORE_CONFIRM"),
        ("listing", "two", "2026-12-05", "10", "ISSUER_CHANGED"), ("listing", "one", "2026-12-04", "10", "NOT_YET_KNOWN"),
        ("listing", "one", "2026-12-06", "18", "GAP"), ("listing", "one", "2026-12-06", "08", None),
    ]:
        _, reasons = resolve(h, {listing: issuer}, date, date+"T"+hour+":00:00Z", now=CLOCK)
        assert reasons.get(listing) == expected
    with pytest.raises(ValueError, match="FUTURE_CUTOFF"):
        as_of(h, {}, "2030-01-01", "2030-01-01T12:00:00Z", now=CLOCK)
    with pytest.raises(ValueError, match="FUTURE_CONFIRMATION"):
        public_history([review("2030-01-01")], ["bank_credit"])


def test_rank_and_display_history_reject_wrong_industry_parent():
    row = review("2026-12-04") | {"sector_id": "UTILITIES"}
    with pytest.raises(ValueError, match="CLASSIFICATION_SCOPE"):
        public_history([row], ["bank_credit"])


def test_successor_confirmation_is_the_latest_allowed_predecessor_end_knowledge():
    first = review("2026-12-04", valid_to="2026-12-06", end_known_at="2026-12-06T15:00:00Z")
    second = review("2026-12-06", industry="risk_insurance")
    groups = ["bank_credit", "risk_insurance"]
    history = public_history([second, first], groups)
    assert get(history, "2026-12-06", asof="2026-12-06T14:59:59Z")["industry_id"] == "bank_credit"
    assert get(history, "2026-12-06", asof=second["confirmed_at"])["industry_id"] == "risk_insurance"

    late = "2026-12-06T15:00:01Z"
    with pytest.raises(ValueError, match="CLASSIFICATION_KNOWLEDGE_OVERLAP"):
        public_history([second, first | {"end_known_at": late}], groups)
    history["rows"][0]["end_known_at"] = late
    with pytest.raises(ValueError, match="CLASSIFICATION_KNOWLEDGE_OVERLAP"):
        get(history, "2026-12-06", asof=second["confirmed_at"])


def test_explicit_end_must_be_known_when_published():
    first = review("2026-12-04", valid_to="2026-12-06", end_known_at="2026-12-06T15:00:00Z")
    with pytest.raises(ValueError, match="CLASSIFICATION_FUTURE_END"):
        produce([first], ["bank_credit"], now="2026-12-06T14:59:59Z")
    history = produce([first], ["bank_credit"], now=first["end_known_at"])
    assert get(history, "2026-12-06", asof=first["end_known_at"]) is None
