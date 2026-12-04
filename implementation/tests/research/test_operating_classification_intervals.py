from copy import deepcopy

import pytest

from investment_system.research.common_classification.intervals import as_of, public_history


def review(when, *, issuer="one", industry="one-group", **kwargs):
    return dict(company_id="listing", issuer_id=issuer, review_kind="OPERATING_CONFIRMATION",
                confirmed_at=when + "T15:00:00Z", evidence_available_at=when + "T12:00:00Z",
                review_sha256="1" * 64, status="ASSIGNED", sector_id="s", industry_id=industry,
                incorporation_country="US", headquarters_country=None, **kwargs)


def get(file, date, issuer="one", asof=None):
    return as_of(file, {"listing": issuer}, date, asof or date + "T23:00:00Z")["listing"]


def test_public_contract_half_open_no_backfill_and_no_private_evidence():
    first = review("2026-12-04", private_notes="synthetic private evidence")
    second = review("2026-12-10", industry="next-group")
    h = public_history([second, first], ["one-group", "next-group"])
    assert get(h, "2026-11-04") is None
    assert get(h, "2026-12-03", asof="2026-12-12T23:00:00Z") is None
    assert get(h, "2026-12-04", asof="2026-12-04T14:00:00Z") is None
    assert get(h, "2026-12-09")["industry_id"] == "one-group"
    assert h["rows"][0]["valid_to"] == "2026-12-10"
    assert get(h, "2026-12-10")["industry_id"] == "next-group"
    assert get(h, "2027-01-01")["valid_to"] is None
    assert "review_sha256" not in h["rows"][0] and "private_notes" not in h["rows"][0]


def test_new_filing_pending_and_listing_reuse_leave_real_gaps():
    first = review("2026-12-04", valid_to="2026-12-06")
    pending = review("2026-12-08") | dict(status="PENDING_REVIEW", sector_id=None, industry_id=None)
    new = review("2026-12-10", issuer="two")
    h = public_history([first, pending, new], ["one-group"])
    assert get(h, "2026-12-06") is None
    assert get(h, "2026-12-08")["industry_id"] is None
    assert get(h, "2026-12-11") is None
    assert get(h, "2026-12-11", "two")["industry_id"] == "one-group"


def test_legacy_grade_future_evidence_overlap_and_same_day_ambiguity_rejected():
    row = review("2026-12-04")
    for changes in ({"review_kind": "EVALUATION_ONLY"}, {"review_sha256": ""},
                    {"evidence_available_at": "2026-12-12T00:00:00Z"}):
        with pytest.raises(ValueError):
            public_history([row | changes], ["one-group"])
    with pytest.raises(ValueError):
        public_history([row, deepcopy(row)], ["one-group"])
    with pytest.raises(ValueError, match="OVERLAP"):
        public_history([row | {"valid_to": "2026-12-14"}, review("2026-12-10")], ["one-group"])
