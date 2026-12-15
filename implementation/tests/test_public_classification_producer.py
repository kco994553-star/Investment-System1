"""Synthetic-only tests for the draft public operating classification producer."""
from copy import deepcopy
import json

import pytest

from investment_system.universe import public_classification_producer as pcp

DAY = "2026-12-15"
CUTOFF = DAY + "T23:00:00Z"
NOW = "2026-12-16T01:00:00Z"


def member(n, form="10-K"):
    return {"company_id": f"SYN-{n:03d}", "issuer_id": f"SYN-ISSUER-{n:03d}", "reporting_form": form}


def roster_doc(count=6, day=DAY):
    return {"population_id": "operating", "evaluation_day": day, "rows": [member(n) for n in range(1, count + 1)]}


def links(roster, at=None):
    at = at or roster["evaluation_day"] + "T00:00:00Z"
    return [{"company_id": r["company_id"], "issuer_id": r["issuer_id"], "linked_at": at} for r in roster["rows"]]


def decision(n, when, *, status="ASSIGNED", sector="FINANCIALS", industry="bank_credit",
             kind="OPERATING_CONFIRMATION", issuer=None, hour="15", **extra):
    return dict(company_id=f"SYN-{n:03d}", issuer_id=issuer or f"SYN-ISSUER-{n:03d}", review_kind=kind,
                confirmed_at=f"{when}T{hour}:00:00Z", evidence_available_at=f"{when}T00:00:00Z",
                review_sha256="a" * 64, status=status, sector_id=sector, industry_id=industry,
                incorporation_country="US", headquarters_country="US", **extra)


def run(roster=None, decisions=(), triggers=(), **overrides):
    roster = roster or roster_doc()
    args = dict(roster_sha256=pcp.roster_digest(roster), expected_rows=len(roster["rows"]), linkage=links(roster),
                confirmations=list(decisions), review_triggers=list(triggers), evaluation_day=roster["evaluation_day"],
                knowledge_as_of=CUTOFF, now=NOW, publication_id="synthetic-publication",
                population_name="합성 운영", population_version="synthetic-roster-1", data_kind="SYNTHETIC")
    args.update(overrides)
    return pcp.build(roster, **args)


def by_id(document):
    columns = document["companies"]["columns"]
    return {row[0]: dict(zip(columns, row)) for row in document["companies"]["rows"]}


def test_dictionary_is_the_fixed_ten_sector_twenty_five_subindustry_contract():
    parents = pcp.dictionary_parents()
    assert len(parents) == 25 and len(set(parents.values())) == 10


def test_full_mapping_of_statuses_and_public_shape():
    decisions = [
        decision(1, "2026-12-10"),
        decision(2, "2026-12-10", status="UNKNOWN", sector="HEALTH_CARE", industry=None),
        decision(3, "2026-12-10", status="UNKNOWN", sector=None, industry=None),
        decision(4, "2026-12-10", status="CONFLICT", sector=None, industry=None),
        decision(5, "2026-12-15", status="NOT_APPLICABLE", sector=None, industry=None, hour="20"),
    ]
    document, receipt = run(decisions=decisions)
    rows = by_id(document)
    assert [rows[f"SYN-00{n}"]["classification_status"] for n in range(1, 7)] == [
        "assigned", "sector_only", "unclassified", "conflict", "outside", None]
    assert rows["SYN-001"]["industry_id"] == "bank_credit" and rows["SYN-001"]["sector_id"] == "FINANCIALS"
    assert rows["SYN-002"]["sector_id"] == "HEALTH_CARE" and rows["SYN-002"]["industry_id"] is None
    assert rows["SYN-006"] == {"company_id": "SYN-006", "sector_id": None, "industry_id": None,
                               "classification_status": None, "incorporation_code": None, "headquarters_code": None,
                               "reporting_form": None, "country_tags_available": False}
    assert rows["SYN-001"]["reporting_form"] == "10-K" and rows["SYN-001"]["country_tags_available"] is True
    assert set(document) == set(pcp.TOP_LEVEL) and document["classification_version"] == "common-subindustry/3"
    assert receipt["roster_rows"] == 6 and receipt["null_reason_counts"] == {"NO_RECORD": 1}
    text = pcp.encode(document).decode()
    for private in ("review_sha256", "evidence", "confirmed_at", "SYN-ISSUER", "valid_from"):
        assert private not in text


def test_pending_review_is_unclassified_not_null():
    document, _ = run(decisions=[decision(1, "2026-12-10", status="PENDING_REVIEW", sector=None, industry=None)])
    assert by_id(document)["SYN-001"]["classification_status"] == "unclassified"


@pytest.mark.parametrize("change, code", [
    (lambda a, r: a.update(roster_sha256="0" * 64), "ROSTER_HASH"),
    (lambda a, r: a.update(roster_sha256="not-a-hash"), "ROSTER_PIN"),
    (lambda a, r: a.update(expected_rows=504), "ROSTER_COUNT"),
    (lambda a, r: a.update(expected_rows=True), "ROSTER_COUNT_PIN"),
    (lambda a, r: r["rows"].pop(), "ROSTER_HASH"),
    (lambda a, r: a.update(evaluation_day="2026-12-14", knowledge_as_of="2026-12-14T23:00:00Z"), "ROSTER_DAY"),
])
def test_roster_hash_and_row_count_fail_closed(change, code):
    roster = roster_doc()
    args = dict(roster_sha256=pcp.roster_digest(roster), expected_rows=6)
    change(args, roster)
    with pytest.raises(ValueError, match=code):
        run(roster, **args)


def test_roster_of_504_rows_and_duplicate_or_extra_fields():
    roster = roster_doc(504)
    document, receipt = run(roster)
    assert len(document["companies"]["rows"]) == 504 and receipt["status_counts"] == {"None": 504}
    duplicate = roster_doc()
    duplicate["rows"][1] = dict(duplicate["rows"][0])
    with pytest.raises(ValueError, match="ROSTER_DUPLICATE"):
        run(duplicate)
    extra = roster_doc()
    extra["rows"][0]["symbol"] = "X"
    with pytest.raises(ValueError, match="ROSTER_FIELDS"):
        run(extra)


def test_linkage_must_be_confirmed_complete_and_match_the_roster():
    roster = roster_doc()
    linkage = links(roster)
    linkage[0]["issuer_id"] = "SYN-ISSUER-999"
    with pytest.raises(ValueError, match="LINKAGE_ISSUER"):
        run(roster, linkage=linkage)
    with pytest.raises(ValueError, match="LINKAGE_ROSTER"):
        run(roster, linkage=links(roster)[:-1])
    with pytest.raises(ValueError, match="LINKAGE_NOT_YET_CONFIRMED"):
        run(roster, linkage=links(roster, at="2026-12-16T00:00:00Z"))


def test_issuer_change_on_the_listing_makes_the_old_confirmation_null():
    document, receipt = run(decisions=[decision(1, "2026-12-10", issuer="SYN-ISSUER-OLD")])
    assert by_id(document)["SYN-001"]["classification_status"] is None
    assert receipt["null_reason_counts"]["ISSUER_CHANGED"] == 1


def test_as_of_validity_window_of_confirmations():
    decisions = [
        decision(1, "2026-12-15", hour="22"),                       # known before the cutoff
        decision(2, "2026-12-15", hour="23", industry="risk_insurance"),  # same second as cutoff: applies
        decision(3, "2026-12-16", hour="00"),                       # confirmed after the cutoff: not applied
        decision(4, "2026-12-01", valid_to="2026-12-12", end_known_at="2026-12-12T09:00:00Z"),  # ended before
        decision(5, "2026-12-01", valid_to="2026-12-16", end_known_at="2026-12-16T00:30:00Z"),  # ends after the day
    ]
    rows = by_id(run(decisions=decisions)[0])
    assert rows["SYN-001"]["industry_id"] == "bank_credit"
    assert rows["SYN-002"]["industry_id"] == "risk_insurance"
    assert rows["SYN-003"]["classification_status"] is None
    assert rows["SYN-004"]["classification_status"] is None
    assert rows["SYN-005"]["classification_status"] == "assigned"
    # The same decisions read for an earlier as-of day: nothing from later confirmations leaks back.
    earlier = roster_doc(day="2026-12-11")
    rows = by_id(run(earlier, decisions=decisions, knowledge_as_of="2026-12-11T23:00:00Z")[0])
    assert [rows[f"SYN-00{n}"]["classification_status"] for n in range(1, 6)] == [
        None, None, None, "assigned", "assigned"]


def test_cutoff_must_follow_the_day_and_precede_the_run_clock():
    with pytest.raises(ValueError, match="FUTURE_CUTOFF"):
        run(knowledge_as_of="2026-12-16T02:00:00Z")
    with pytest.raises(ValueError, match="CUTOFF_DAY"):
        run(knowledge_as_of="2026-12-14T23:00:00Z")
    with pytest.raises(ValueError, match="CUTOFF_DAY"):
        run(knowledge_as_of="2026-12-20T00:00:00Z", now="2026-12-20T01:00:00Z")


def test_review_gap_after_roster_change_or_new_annual_filing_is_null():
    decisions = [decision(1, "2026-12-01"), decision(2, "2026-12-01"), decision(3, "2026-12-01"),
                 decision(4, "2026-12-01")]
    triggers = [
        {"company_id": "SYN-001", "kind": "ANNUAL_FILING", "available_at": "2026-12-08T12:00:00Z"},
        {"company_id": "SYN-002", "kind": "ROSTER_CHANGE", "available_at": "2026-12-15T09:00:00Z"},
        {"company_id": "SYN-003", "kind": "ANNUAL_FILING", "available_at": "2026-11-20T00:00:00Z"},  # before review
        {"company_id": "SYN-004", "kind": "ANNUAL_FILING", "available_at": "2026-12-16T00:10:00Z"},  # after cutoff
    ]
    document, receipt = run(decisions=decisions, triggers=triggers)
    rows = by_id(document)
    assert [rows[f"SYN-00{n}"]["classification_status"] for n in range(1, 5)] == [None, None, "assigned", "assigned"]
    assert receipt["null_reason_counts"]["REVIEW_GAP"] == 2
    # A fresh operating confirmation after the filing closes the gap.
    rows = by_id(run(decisions=decisions + [decision(1, "2026-12-12", industry="risk_insurance")],
                     triggers=triggers)[0])
    assert rows["SYN-001"]["industry_id"] == "risk_insurance"
    with pytest.raises(ValueError, match="TRIGGER_FIELDS"):
        run(triggers=[{"company_id": "SYN-001", "kind": "PRICE_MOVE", "available_at": CUTOFF}])


def test_earlier_assignment_is_not_carried_forward():
    legacy = decision(1, "2026-11-04", kind="EVALUATION_ONLY")
    ended = decision(2, "2026-11-04", valid_to="2026-12-02", end_known_at="2026-12-02T06:00:00Z")
    document, receipt = run(decisions=[legacy, ended])
    rows = by_id(document)
    assert rows["SYN-001"]["classification_status"] is None and rows["SYN-002"]["classification_status"] is None
    assert receipt["excluded_decisions"] == 1 and receipt["operating_decisions"] == 1
    # On the original day the operating record applied; the legacy one never does.
    old = roster_doc(day="2026-11-04")
    rows = by_id(run(old, decisions=[legacy, ended], knowledge_as_of="2026-11-04T23:00:00Z")[0])
    assert rows["SYN-001"]["classification_status"] is None
    assert rows["SYN-002"]["classification_status"] == "assigned"


@pytest.mark.parametrize("changes", [
    {"sector": "REAL_ESTATE", "industry": None, "status": "UNKNOWN"},
    {"industry": "banks_and_more"},
    {"sector": "UTILITIES"},                       # valid ids, wrong parent
    {"status": "CONFLICT"},                        # conflict must not keep a scope
])
def test_unknown_sector_and_subindustry_codes_rejected_by_builder(changes):
    with pytest.raises(ValueError, match="CLASSIFICATION_SCOPE"):
        run(decisions=[decision(1, "2026-12-10", **changes)])


@pytest.mark.parametrize("column, value, code", [
    ("sector_id", "REAL_ESTATE", "UNKNOWN_SECTOR"),
    ("industry_id", "banks_and_more", "UNKNOWN_INDUSTRY"),
    ("sector_id", "UTILITIES", "SCOPE"),
    ("classification_status", "UNKNOWN", "STATUS"),
    ("classification_status", "unpublished", "STATUS"),
    ("incorporation_code", "usa", "COUNTRY_CODE"),
    ("reporting_form", "8-K", "REPORTING_FORM"),
    ("country_tags_available", 1, "COUNTRY_FLAG"),
])
def test_validator_rejects_unknown_codes_and_values(column, value, code):
    document, _ = run(decisions=[decision(1, "2026-12-10")])
    bad = deepcopy(document)
    bad["companies"]["rows"][0][pcp.COLUMNS.index(column)] = value
    with pytest.raises(ValueError, match=code):
        pcp.validate(bad)


def test_validator_rejects_extra_fields_order_and_null_row_leaks():
    document, _ = run(decisions=[decision(1, "2026-12-10")])
    for mutate, code in [
        (lambda d: d.update(review_receipt="x"), "TOP_LEVEL"),
        (lambda d: d["companies"]["columns"].append("score"), "COLUMNS"),
        (lambda d: d["companies"]["rows"].reverse(), "ROW_ORDER"),
        (lambda d: d["companies"]["rows"][1].__setitem__(4, "US"), "NULL_ROW"),
        (lambda d: d["companies"]["rows"][1].__setitem__(7, True), "NULL_ROW"),
        (lambda d: d.update(classification_version="common-subindustry/2"), "VERSION"),
        (lambda d: d.update(data_kind="LIVE"), "SCHEMA"),
    ]:
        bad = deepcopy(document)
        mutate(bad)
        with pytest.raises(ValueError, match=code):
            pcp.validate(bad)


def test_byte_identical_rerun_independent_of_input_order():
    decisions = [decision(1, "2026-12-10"), decision(2, "2026-12-10", status="UNKNOWN", sector="ENERGY", industry=None),
                 decision(3, "2026-12-01", valid_to="2026-12-05", end_known_at="2026-12-05T00:00:00Z"),
                 decision(3, "2026-12-05", industry="property_income")]
    first, receipt = run(decisions=decisions)
    roster = roster_doc()
    shuffled = dict(roster, rows=roster["rows"][::-1])
    second, receipt_2 = run(shuffled, decisions=decisions[::-1], linkage=links(roster)[::-1])
    assert pcp.encode(first) == pcp.encode(second) == pcp.encode(json.loads(pcp.encode(first)))
    assert receipt["document_sha256"] == receipt_2["document_sha256"]
    assert receipt["roster_sha256"] != receipt_2["roster_sha256"]  # the pin covers the frozen row order too
    assert pcp.encode(first).endswith(b"\n") and b" " not in pcp.encode(first).replace("합성 운영".encode(), b"")
