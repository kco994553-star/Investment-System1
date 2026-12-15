"""Synthetic-only tests for the draft public operating classification producer."""
from copy import deepcopy
import hashlib
import json

import pytest

from investment_system.universe import public_classification_producer as pcp

DAY = "2026-12-15"
AS_OF = DAY + "T23:00:00Z"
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
                incorporation_country="US", headquarters_country="US",
                **({} if {"covered_trigger_ids", "covered_triggers_sha256"} & extra.keys() else {"covered_trigger_ids": []}), **extra)


def trig(n, kind, at, trigger_id=None):
    return {"trigger_id": trigger_id or f"T-{n:03d}-{kind}-{at}", "company_id": f"SYN-{n:03d}", "kind": kind,
            "available_at": at}


# Raw EDGAR codes (edgar-countries/2) for the ISO codes the tests read back; anything else is passed raw.
RAW = {"US": "DE", "KY": "E9", "HK": "K3", "IE": "L2", "BM": "D0"}


def tag(n, inc="US", hq="US", at="2026-12-01T00:00:00Z", issuer=None, valid_from=None, valid_to=None,
        evidence_at=None, supersedes=None, source=None):
    """A sec-issuer-sic/2 style row: raw codes, observed_at, source member and hash; optional date evidence."""
    raw_inc, raw_hq = RAW.get(inc, inc), RAW.get(hq, hq)
    row = {"cik": issuer or f"SYN-ISSUER-{n:03d}", "incorporation_code": raw_inc, "business_address_code": raw_hq,
           "observed_at": at, "source_member": f"CIK{n:010d}.json",
           "source_sha256": source or hashlib.sha256(f"{n}|{at}|{raw_inc}|{raw_hq}".encode()).hexdigest()}
    if valid_from is not None:
        row["date_evidence"] = {"valid_from": valid_from, "valid_to": valid_to, "source_sha256": "d" * 64,
                                "available_at": evidence_at or at}
    if supersedes is not None:
        row["supersedes_sha256"] = supersedes
    return row


def run(roster=None, decisions=(), triggers=(), tags=(), **overrides):
    roster = roster or roster_doc()
    args = dict(roster_sha256=pcp.roster_digest(roster), expected_rows=len(roster["rows"]), linkage=links(roster),
                confirmations=list(decisions), review_triggers=list(triggers), country_tags=list(tags),
                evaluation_day=roster["evaluation_day"], data_as_of=AS_OF, now=NOW,
                publication_id="synthetic-publication",
                population_name="합성 운영", population_version="synthetic-roster-1", data_kind="SYNTHETIC")
    args.update(overrides)
    return pcp.build(roster, **args)


def by_id(document):
    columns = document["companies"]["columns"]
    return {row[0]: dict(zip(columns, row)) for row in document["companies"]["rows"]}


def statuses(document, count):
    rows = by_id(document)
    return [rows[f"SYN-{n:03d}"]["classification_status"] for n in range(1, count + 1)]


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
    document, receipt = run(decisions=decisions, tags=[tag(n) for n in range(1, 6)])
    rows = by_id(document)
    assert statuses(document, 6) == ["assigned", "sector_only", "unclassified", "conflict", "outside", None]
    assert rows["SYN-001"]["industry_id"] == "bank_credit" and rows["SYN-001"]["sector_id"] == "FINANCIALS"
    assert rows["SYN-002"]["sector_id"] == "HEALTH_CARE" and rows["SYN-002"]["industry_id"] is None
    # No confirmation and no collected tags: classification and country null, the roster form still shown.
    assert rows["SYN-006"] == {"company_id": "SYN-006", "sector_id": None, "industry_id": None,
                               "classification_status": None, "incorporation_code": None, "headquarters_code": None,
                               "reporting_form": "10-K", "country_tags_available": False}
    assert rows["SYN-001"]["reporting_form"] == "10-K" and rows["SYN-001"]["country_tags_available"] is True
    assert set(document) == set(pcp.TOP_LEVEL) and document["classification_version"] == "common-subindustry/3"
    assert document["data_kind"] == "SYNTHETIC"
    assert receipt["roster_rows"] == 6 and receipt["null_reason_counts"] == {"NO_RECORD": 1}
    text = pcp.encode(document).decode()
    for private in ("review_sha256", "evidence", "confirmed_at", "SYN-ISSUER", "valid_from", "observed_at",
                    "source_member", "CIK", "NO_RECORD", "REVIEW_GAP"):
        assert private not in text


def test_pending_review_is_unclassified_not_null():
    document, _ = run(decisions=[decision(1, "2026-12-10", status="PENDING_REVIEW", sector=None, industry=None)])
    assert by_id(document)["SYN-001"]["classification_status"] == "unclassified"


def test_country_tags_follow_their_own_collection_evidence():
    # 1 not collected, 2 collected but unknown, 3 confirmed country, 4 collected only after the as-of time,
    # 5 a newer collection replaces the older one. None of them has a classification review.
    tags = [tag(2, inc=None, hq=None), tag(3, inc="KY", hq="HK"), tag(4, at="2026-12-15T23:30:00Z"),
            tag(5, inc="US", hq="US", at="2026-11-01T00:00:00Z"), tag(5, inc="IE", hq="US", at="2026-12-02T00:00:00Z")]
    document, receipt = run(tags=tags)
    rows = by_id(document)
    country = lambda n: [rows[f"SYN-{n:03d}"][k] for k in ("incorporation_code", "headquarters_code",
                                                           "country_tags_available")]
    assert country(1) == [None, None, False]
    assert country(2) == [None, None, True]
    assert country(3) == ["KY", "HK", True]
    assert country(4) == [None, None, False]
    assert country(5) == ["IE", "US", True]
    assert statuses(document, 5) == [None] * 5 and receipt["country_tags_collected"] == 3
    # The Codex reproduction row: not classified, nothing collected -> valid.
    pcp.validate(dict(document, companies={"columns": list(pcp.COLUMNS),
                                            "rows": [["SYN", None, None, "unclassified", None, None, None, False]]}))
    # Country tags stay on a classification review gap and on an issuer mismatch of the decision.
    gap = run(decisions=[decision(1, "2026-12-01"), decision(2, "2026-12-01", issuer="SYN-ISSUER-OLD")],
              triggers=[trig(1, "ANNUAL_FILING", "2026-12-08T00:00:00Z")],
              tags=[tag(1, inc="BM", hq="US"), tag(2, inc=None, hq="US")])[0]
    rows = by_id(gap)
    assert rows["SYN-001"]["classification_status"] is None and rows["SYN-001"]["incorporation_code"] == "BM"
    assert rows["SYN-002"]["classification_status"] is None and rows["SYN-002"]["headquarters_code"] == "US"


@pytest.mark.parametrize("bad, code", [
    (tag(1, inc="ZZ9"), "COUNTRY_CODE"),
    (tag(1, inc="de"), "COUNTRY_CODE"),
    (tag(1, inc="L2 "), "COUNTRY_CODE"),
    (dict(tag(1), extra="x"), "COUNTRY_FIELDS"),
    ({k: v for k, v in tag(1).items() if k != "source_sha256"}, "COUNTRY_FIELDS"),
    (dict(tag(1), source_sha256="x"), "COUNTRY_SOURCE"),
    (dict(tag(1), source_member=""), "COUNTRY_SOURCE"),
    (dict(tag(1), supersedes_sha256="x"), "COUNTRY_SUPERSEDES"),
    (tag(1, at="2026-12-16T02:00:00Z"), "FUTURE_COUNTRY"),
    (tag(1, valid_from="2026-11-01", evidence_at="2026-12-16T02:00:00Z"), "FUTURE_COUNTRY"),
    (dict(tag(1), date_evidence={"valid_from": "2026-11-01"}), "COUNTRY_DATE_EVIDENCE"),
])
def test_country_tag_input_errors(bad, code):
    with pytest.raises(ValueError, match=code):
        run(tags=[bad])
    with pytest.raises(ValueError, match="COUNTRY_DUPLICATE"):
        run(tags=[tag(1), tag(1, inc="IE")])


def test_country_input_matches_the_real_sec_issuer_sic_row_fields():
    from investment_system.providers import sec_issuer_sic
    assert set(pcp.COUNTRY_FIELDS) | set(pcp.COUNTRY_PASSTHROUGH) == set(sec_issuer_sic.FIELDS)
    assert sec_issuer_sic.COUNTRY_DICTIONARY_VERSION == pcp.COUNTRY_VERSION
    # A full extraction row (with its other fields) is accepted; raw codes go through edgar-countries/2:
    # raw KY is Kentucky (US), E9 is the Cayman Islands, XX is a source code without a country.
    full = dict(tag(1, inc="KY", hq="XX"), issuer_name="Synthetic", sic="6022", sic_raw="6022",
                sic_description="x", listings=[], recent_reporting_form="10-K", source_url="https://example.invalid")
    rows = by_id(run(tags=[full])[0])
    assert [rows["SYN-001"][k] for k in ("incorporation_code", "headquarters_code")] == ["KY", None]
    kentucky = by_id(run(tags=[dict(tag(3), incorporation_code="KY")])[0])["SYN-003"]
    assert kentucky["incorporation_code"] == "US"
    # Records for issuers outside the roster (the extraction covers every listed issuer) are counted only.
    document, receipt = run(tags=[tag(9), tag(1, issuer="SYN-ISSUER-OLD")])
    assert receipt["country_records_outside_roster"] == 2 and receipt["country_tags_collected"] == 0


def test_country_tags_follow_the_evaluation_day_and_the_as_of_separately():
    # 1: country changed on 12-10 with a validity date; 2: changed, collected on 12-12 without one;
    # 3: only a tag collected after 12-08 without validity; 4: a tag that ended on 12-05.
    tags = [tag(1, inc="US", hq="US", at="2026-11-01T00:00:00Z"),
            tag(1, inc="IE", hq="US", at="2026-12-12T00:00:00Z", valid_from="2026-12-10"),
            tag(2, inc="US", hq="US", at="2026-11-01T00:00:00Z"),
            tag(2, inc="KY", hq="HK", at="2026-12-12T00:00:00Z"),
            tag(3, inc="BM", hq="US", at="2026-12-12T00:00:00Z"),
            tag(4, inc="US", hq="US", at="2026-11-01T00:00:00Z", valid_from="2026-11-01", valid_to="2026-12-05")]
    codes = lambda doc, n: [by_id(doc)[f"SYN-{n:03d}"][k] for k in ("incorporation_code", "headquarters_code",
                                                                    "country_tags_available")]
    # Day after the change, data as of that day: both new tags apply.
    after, receipt = run(tags=tags)
    assert codes(after, 1) == ["IE", "US", True] and codes(after, 2) == ["KY", "HK", True]
    assert codes(after, 3) == ["BM", "US", True] and codes(after, 4) == [None, None, False]
    assert receipt["country_tags_not_on_day"] == 1
    # Day before the change (12-08), data as of the same day: the later tags were not known yet.
    before_roster = roster_doc(day="2026-12-08")
    before = run(before_roster, tags=tags, data_as_of="2026-12-08T23:00:00Z")[0]
    assert codes(before, 1) == ["US", "US", True] and codes(before, 2) == ["US", "US", True]
    assert codes(before, 3) == [None, None, False] and codes(before, 4) == [None, None, False]
    # Late replay of 12-08 with data as of 12-20: the later tags are known, but only the one with a
    # validity date covering 12-09..; nothing collected after 12-08 without validity reaches the past row.
    replay = run(before_roster, tags=tags, data_as_of="2026-12-20T00:00:00Z", now="2027-01-05T00:00:00Z")[0]
    assert pcp.encode(replay) == pcp.encode(before)
    day_11 = roster_doc(day="2026-12-11")
    late = run(day_11, tags=tags, data_as_of="2026-12-20T00:00:00Z", now="2027-01-05T00:00:00Z")
    assert codes(late[0], 1) == ["IE", "US", True]                 # validity date says it applied on 12-11
    assert codes(late[0], 2) == ["US", "US", True]                 # no validity date: the older tag stays
    assert codes(late[0], 3) == [None, None, False] and late[1]["country_tags_not_on_day"] == 2
    on_time = run(day_11, tags=tags, data_as_of="2026-12-11T23:00:00Z", now="2026-12-12T00:00:00Z")[0]
    assert codes(on_time, 1) == ["US", "US", True]                 # change not known by that as-of time
    with pytest.raises(ValueError, match="COUNTRY_VALIDITY"):
        run(tags=[tag(1, valid_from="2026-12-10", valid_to="2026-12-10")])
    with pytest.raises(ValueError, match="COUNTRY_VALIDITY"):
        run(tags=[tag(1, valid_from="2026-12-1")])


def test_country_latest_start_wins_and_same_start_conflicts_need_supersede_evidence():
    codes = lambda doc, n: [by_id(doc)[f"SYN-{n:03d}"][k] for k in ("incorporation_code", "headquarters_code",
                                                                    "country_tags_available")]
    first = tag(1, inc="US", at="2026-12-05T01:00:00Z")
    rival = tag(1, inc="IE", at="2026-12-05T09:00:00Z")            # same observation day, different value
    same = tag(2, inc="US", at="2026-12-05T01:00:00Z"), tag(2, inc="US", at="2026-12-05T09:00:00Z")
    correction = tag(3, inc="IE", at="2026-12-05T09:00:00Z")
    corrected = [tag(3, inc="US", at="2026-12-05T01:00:00Z"), dict(correction)]
    corrected[1]["supersedes_sha256"] = corrected[0]["source_sha256"]
    # 4: a later observation dated back by explicit evidence to an earlier start than another record.
    dated = [tag(4, inc="BM", at="2026-12-03T00:00:00Z"),
             tag(4, inc="KY", hq="HK", at="2026-12-12T00:00:00Z", valid_from="2026-12-01")]
    document, receipt = run(tags=[first, rival, *same, *corrected, *dated])
    assert codes(document, 1) == [None, None, True]                # unresolved: no code published
    assert codes(document, 2) == ["US", "US", True]                # same value is not a conflict
    assert codes(document, 3) == ["IE", "US", True]                # explicit correction chooses
    assert codes(document, 4) == ["BM", "US", True]                # latest start (12-03) wins over 12-01
    assert receipt["country_tags_unresolved"] == ["SYN-001"]
    # Date evidence only counts once it is known by the as-of time.
    late_evidence = tag(5, inc="KY", at="2026-12-12T00:00:00Z", valid_from="2026-12-01",
                        evidence_at="2026-12-20T00:00:00Z")
    early = roster_doc(day="2026-12-08")
    assert codes(run(early, tags=[late_evidence], data_as_of="2026-12-15T00:00:00Z",
                     now="2026-12-21T00:00:00Z")[0], 5) == [None, None, False]
    replay = run(early, tags=[late_evidence], data_as_of="2026-12-20T00:00:00Z", now="2026-12-21T00:00:00Z")[0]
    assert codes(replay, 5) == ["KY", "US", True]
    # A classification validity does not date a country record back.
    old = decision(6, "2026-11-01")
    assert codes(run(early, decisions=[old], tags=[tag(6, at="2026-12-12T00:00:00Z")],
                     data_as_of="2026-12-15T00:00:00Z")[0], 6) == [None, None, False]


def test_reporting_form_follows_the_roster_not_the_classification():
    roster = roster_doc(3)
    roster["rows"][1]["reporting_form"] = "20-F"
    roster["rows"][2]["reporting_form"] = None
    rows = by_id(run(roster, decisions=[decision(3, "2026-12-10")])[0])
    assert [rows[f"SYN-00{n}"]["reporting_form"] for n in (1, 2, 3)] == ["10-K", "20-F", None]
    assert rows["SYN-002"]["classification_status"] is None and rows["SYN-003"]["classification_status"] == "assigned"


@pytest.mark.parametrize("change, code", [
    (lambda a, r: a.update(roster_sha256="0" * 64), "ROSTER_HASH"),
    (lambda a, r: a.update(roster_sha256="not-a-hash"), "ROSTER_PIN"),
    (lambda a, r: a.update(expected_rows=504), "ROSTER_COUNT"),
    (lambda a, r: a.update(expected_rows=True), "ROSTER_COUNT_PIN"),
    (lambda a, r: r["rows"].pop(), "ROSTER_HASH"),
    (lambda a, r: a.update(evaluation_day="2026-12-14", data_as_of="2026-12-14T23:00:00Z"), "ROSTER_DAY"),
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
    unlinked = roster_doc()
    unlinked["rows"][0]["issuer_id"] = None
    with pytest.raises(ValueError, match="ROSTER_IDENTITY"):
        run(unlinked)


def test_linkage_duplicate_missing_or_mismatch_stops_the_whole_build():
    roster = roster_doc()
    linkage = links(roster)
    linkage[0]["issuer_id"] = "SYN-ISSUER-999"
    with pytest.raises(ValueError, match="LINKAGE_ISSUER"):
        run(roster, linkage=linkage)
    with pytest.raises(ValueError, match="LINKAGE_ROSTER"):
        run(roster, linkage=links(roster)[:-1])
    with pytest.raises(ValueError, match="LINKAGE_ROSTER"):
        run(roster, linkage=links(roster) + links(roster_doc(7))[-1:])
    with pytest.raises(ValueError, match="LINKAGE_DUPLICATE"):
        run(roster, linkage=links(roster) + links(roster)[:1])
    with pytest.raises(ValueError, match="LINKAGE_NOT_YET_CONFIRMED"):
        run(roster, linkage=links(roster, at="2026-12-16T00:00:00Z"))


def test_decision_issuer_mismatch_and_review_gap_are_distinct_row_reasons():
    decisions = [decision(1, "2026-12-10", issuer="SYN-ISSUER-OLD"), decision(2, "2026-12-01")]
    triggers = [trig(2, "ROSTER_CHANGE", "2026-12-05T00:00:00Z")]
    document, receipt = run(decisions=decisions, triggers=triggers)
    assert statuses(document, 2) == [None, None]
    assert receipt["null_reason_counts"] == {"ISSUER_CHANGED": 1, "NO_RECORD": 4, "REVIEW_GAP_ROSTER_CHANGE": 1}


def test_as_of_validity_window_of_confirmations():
    decisions = [
        decision(1, "2026-12-15", hour="22"),                       # known before the as-of time
        decision(2, "2026-12-15", hour="23", industry="risk_insurance"),  # same second as the as-of: applies
        decision(3, "2026-12-16", hour="00"),                       # confirmed after the as-of: not applied
        decision(4, "2026-12-01", valid_to="2026-12-12", end_known_at="2026-12-12T09:00:00Z"),  # ended before
        decision(5, "2026-12-01", valid_to="2026-12-16", end_known_at="2026-12-16T00:30:00Z"),  # ends after the day
    ]
    rows = by_id(run(decisions=decisions)[0])
    assert rows["SYN-001"]["industry_id"] == "bank_credit"
    assert rows["SYN-002"]["industry_id"] == "risk_insurance"
    assert rows["SYN-003"]["classification_status"] is None
    assert rows["SYN-004"]["classification_status"] is None
    assert rows["SYN-005"]["classification_status"] == "assigned"
    # The same decisions read for an earlier day and as-of time: nothing from later confirmations leaks back.
    earlier = roster_doc(day="2026-12-11")
    document = run(earlier, decisions=decisions, data_as_of="2026-12-11T23:00:00Z")[0]
    assert statuses(document, 5) == [None, None, None, "assigned", "assigned"]


def test_explicit_day_and_as_of_late_replay_without_next_day_limit():
    decisions = [decision(1, "2026-12-01", valid_to="2026-12-14", end_known_at="2026-12-14T09:00:00Z"),
                 decision(1, "2026-12-14", industry="risk_insurance"),
                 decision(2, "2026-12-01"), decision(3, "2026-12-09", hour="10")]
    triggers = [trig(2, "ANNUAL_FILING", "2026-12-10T00:00:00Z")]
    old = roster_doc(day="2026-12-08")
    # Evaluation day 12-08 read with data as of 12-08, and read again much later with the same as-of time.
    fixed = dict(decisions=decisions, triggers=triggers, data_as_of="2026-12-08T23:00:00Z")
    known_then = [decision(1, "2026-12-01"), decision(2, "2026-12-01")]
    first = run(old, now="2026-12-09T00:00:00Z", decisions=known_then, data_as_of="2026-12-08T23:00:00Z")
    replay = run(old, now="2027-03-01T00:00:00Z", **fixed)
    assert statuses(replay[0], 3) == ["assigned", "assigned", None]
    assert by_id(replay[0])["SYN-001"]["industry_id"] == "bank_credit"
    assert pcp.encode(first[0]) == pcp.encode(replay[0])
    again = run(old, now="2028-01-01T00:00:00Z", **fixed)
    assert again == replay                                        # same fixed inputs and times: identical
    # A later as-of time for the same day may use what became known later, without any next-day limit.
    later = run(old, now="2027-03-01T00:00:00Z", decisions=decisions, triggers=triggers,
                data_as_of="2026-12-20T00:00:00Z")
    assert later[1]["data_as_of"] == "2026-12-20T00:00:00Z"
    with pytest.raises(ValueError, match="FUTURE_AS_OF"):
        run(data_as_of="2026-12-16T02:00:00Z")
    with pytest.raises(ValueError, match="AS_OF_BEFORE_DAY"):
        run(data_as_of="2026-12-14T23:00:00Z", now="2026-12-14T23:30:00Z")
    with pytest.raises(ValueError, match="FUTURE_TRIGGER"):
        run(triggers=[trig(1, "ANNUAL_FILING", "2026-12-17T00:00:00Z")])


def test_review_gap_after_roster_change_or_new_annual_filing_is_null():
    triggers = [
        trig(1, "ANNUAL_FILING", "2026-12-08T12:00:00Z"),
        trig(2, "ROSTER_CHANGE", "2026-12-15T09:00:00Z"),
        trig(3, "ANNUAL_FILING", "2026-11-20T00:00:00Z"),  # before review, pinned by the receipt
        trig(4, "ANNUAL_FILING", "2026-12-15T23:30:00Z"),  # after as-of
        trig(5, "ROSTER_CHANGE", "2026-12-01T00:00:00Z"),  # inside the evidence, pinned by the receipt
        trig(6, "ANNUAL_FILING", "2026-11-20T00:00:00Z"),  # available before the review but not pinned
    ]
    decisions = [decision(n, "2026-12-01") for n in (1, 2, 4, 6)]
    decisions += [decision(n, "2026-12-01", covered_trigger_ids=[triggers[n - 1]["trigger_id"]]) for n in (3, 5)]
    document, receipt = run(decisions=decisions, triggers=triggers)
    assert statuses(document, 6) == [None, None, "assigned", "assigned", "assigned", None]
    assert receipt["null_reason_counts"]["REVIEW_GAP_ANNUAL_FILING"] == 2
    assert receipt["null_reason_counts"]["REVIEW_GAP_ROSTER_CHANGE"] == 1
    coverage = {r["company_id"]: r for r in receipt["review_coverage"]}
    assert sorted(coverage) == ["SYN-001", "SYN-002", "SYN-003", "SYN-005", "SYN-006"]
    assert coverage["SYN-003"]["uncovered_trigger_ids"] == [] and coverage["SYN-003"]["coverage_mode"] == "ids"
    assert coverage["SYN-006"]["uncovered_trigger_ids"] == [triggers[5]["trigger_id"]]
    # A fresh operating confirmation that pins the new filing closes the gap.
    fresh = decision(1, "2026-12-12", industry="risk_insurance", covered_trigger_ids=[triggers[0]["trigger_id"]])
    rows = by_id(run(decisions=decisions + [fresh], triggers=triggers)[0])
    assert rows["SYN-001"]["industry_id"] == "risk_insurance"
    with pytest.raises(ValueError, match="TRIGGER_FIELDS"):
        run(triggers=[trig(1, "PRICE_MOVE", AS_OF)])


def test_missing_end_record_stays_a_gap_until_reconfirmed_on_the_new_evidence():
    trigger = trig(1, "ROSTER_CHANGE", "2026-12-10T08:00:00Z")
    old = decision(1, "2026-12-01")                                # no valid_to / end record for the change
    assert statuses(run(decisions=[old], triggers=[trigger])[0], 1) == [None]
    # Reconfirmed after the change but on evidence gathered before it: still a gap, and it cannot pin it.
    stale = decision(1, "2026-12-12", industry="risk_insurance")
    stale["evidence_available_at"] = "2026-12-09T00:00:00Z"
    document, receipt = run(decisions=[old, stale], triggers=[trigger])
    assert statuses(document, 1) == [None] and receipt["null_reason_counts"]["REVIEW_GAP_ROSTER_CHANGE"] == 1
    with pytest.raises(ValueError, match="COVERED_TRIGGER_AFTER_EVIDENCE"):
        run(decisions=[old, dict(stale, covered_trigger_ids=[trigger["trigger_id"]])], triggers=[trigger])
    # Newer evidence alone is not enough: the receipt must pin the trigger.
    later = dict(stale, evidence_available_at="2026-12-10T08:00:00Z")
    assert statuses(run(decisions=[old, later], triggers=[trigger])[0], 1) == [None]
    fresh = dict(later, covered_trigger_ids=[trigger["trigger_id"]])
    assert by_id(run(decisions=[old, fresh], triggers=[trigger])[0])["SYN-001"]["industry_id"] == "risk_insurance"


def test_trigger_at_the_same_instant_as_the_confirmation():
    at = "2026-12-10T15:00:00Z"
    trigger = trig(1, "ANNUAL_FILING", at)
    excluded = decision(1, "2026-12-10")                           # evidence as of 00:00, confirmed at 15:00
    assert statuses(run(decisions=[excluded], triggers=[trigger])[0], 1) == [None]
    available = dict(excluded, evidence_available_at=at)           # available to the evidence, not pinned
    assert statuses(run(decisions=[available], triggers=[trigger])[0], 1) == [None]
    included = dict(available, covered_trigger_ids=[trigger["trigger_id"]])
    assert statuses(run(decisions=[included], triggers=[trigger])[0], 1) == ["assigned"]


def test_two_triggers_at_the_same_instant_only_one_reviewed_is_a_gap():
    at = "2026-12-09T12:00:00Z"
    first, second = trig(1, "ANNUAL_FILING", at, "T-A"), trig(1, "ROSTER_CHANGE", at, "T-B")
    one = decision(1, "2026-12-10", covered_trigger_ids=["T-A"])
    one["evidence_available_at"] = at
    document, receipt = run(decisions=[one], triggers=[first, second])
    assert statuses(document, 1) == [None]
    assert receipt["null_reason_counts"]["REVIEW_GAP_ROSTER_CHANGE"] == 1
    record = receipt["review_coverage"][0]
    assert record["applicable_trigger_ids"] == ["T-A", "T-B"] and record["covered_trigger_ids"] == ["T-A"]
    assert record["uncovered_trigger_ids"] == ["T-B"]
    assert record["applicable_triggers_sha256"] == pcp.trigger_set_digest([first, second])
    both = dict(one, covered_trigger_ids=["T-B", "T-A"])
    assert statuses(run(decisions=[both], triggers=[first, second])[0], 1) == ["assigned"]
    # Hash pin of the normalized trigger set: the full set covers, a one-trigger set leaves the gap.
    hashed = {k: v for k, v in one.items() if k != "covered_trigger_ids"}
    full = dict(hashed, covered_triggers_sha256=pcp.trigger_set_digest([second, first]))
    document, receipt = run(decisions=[full], triggers=[first, second])
    assert statuses(document, 1) == ["assigned"] and receipt["review_coverage"][0]["coverage_mode"] == "sha256"
    # Normalization: the same instant written with an offset hashes the same.
    assert pcp.trigger_set_digest([dict(first, available_at="2026-12-09T21:00:00+09:00"), second]) == \
        full["covered_triggers_sha256"]
    partial = dict(hashed, covered_triggers_sha256=pcp.trigger_set_digest([first]))
    document, receipt = run(decisions=[partial], triggers=[first, second])
    record = receipt["review_coverage"][0]
    assert statuses(document, 1) == [None] and receipt["null_reason_counts"] == {"REVIEW_GAP_SET_UNVERIFIED": 1,
                                                                                 "NO_RECORD": 5}
    # A hash mismatch cannot name the missing trigger: failed set verification and the unresolved count.
    assert record["set_verified"] is False and record["unresolved_trigger_count"] == 2
    assert "uncovered_trigger_ids" not in record
    assert run(decisions=[full], triggers=[first, second])[1]["review_coverage"][0]["set_verified"] is True


def test_future_trigger_claimed_by_hash_gives_the_same_error_as_by_id():
    # Confirmation on 12-10 (evidence as of 12-10), annual filing A available only on 12-11.
    trigger = trig(1, "ANNUAL_FILING", "2026-12-11T00:00:00Z", "A")
    base = {k: v for k, v in decision(1, "2026-12-10").items() if k != "covered_trigger_ids"}
    for pin in ({"covered_trigger_ids": ["A"]}, {"covered_triggers_sha256": pcp.trigger_set_digest([trigger])}):
        with pytest.raises(ValueError, match="COVERED_TRIGGER_AFTER_EVIDENCE"):
            run(decisions=[dict(base, **pin)], triggers=[trigger])
    # The same holds for a non-selected (superseded) confirmation, and for a hash of another company's set.
    later = dict(base, confirmed_at="2026-12-12T15:00:00Z", evidence_available_at="2026-12-12T00:00:00Z",
                 covered_trigger_ids=["A"])
    with pytest.raises(ValueError, match="COVERED_TRIGGER_AFTER_EVIDENCE"):
        run(decisions=[dict(base, covered_triggers_sha256=pcp.trigger_set_digest([trigger])), later],
            triggers=[trigger])
    other = trig(2, "ANNUAL_FILING", "2026-12-09T00:00:00Z", "B")
    with pytest.raises(ValueError, match="COVERED_TRIGGER_COMPANY"):
        run(decisions=[dict(base, covered_triggers_sha256=pcp.trigger_set_digest([other]))], triggers=[other])
    # With evidence that already had A, both forms assign.
    fresh = dict(base, evidence_available_at="2026-12-11T00:00:00Z", confirmed_at="2026-12-11T15:00:00Z")
    for pin in ({"covered_trigger_ids": ["A"]}, {"covered_triggers_sha256": pcp.trigger_set_digest([trigger])}):
        assert statuses(run(decisions=[dict(fresh, **pin)], triggers=[trigger])[0], 1) == ["assigned"]


def test_empty_trigger_set_accepts_only_its_exact_hash():
    base = {k: v for k, v in decision(1, "2026-12-10").items() if k != "covered_trigger_ids"}
    wrong = dict(base, covered_triggers_sha256="b" * 64)
    document, receipt = run(decisions=[wrong])
    assert statuses(document, 1) == [None] and receipt["null_reason_counts"]["REVIEW_GAP_SET_UNVERIFIED"] == 1
    record = receipt["review_coverage"][0]
    assert record["applicable_trigger_ids"] == [] and record["set_verified"] is False
    assert record["unresolved_trigger_count"] == 0
    exact = dict(base, covered_triggers_sha256=pcp.trigger_set_digest([]))
    document, receipt = run(decisions=[exact])
    assert statuses(document, 1) == ["assigned"] and receipt["review_coverage"][0]["set_verified"] is True
    # A trigger that does not apply yet (after the as-of time) is not part of the pinned set.
    future = trig(1, "ANNUAL_FILING", "2026-12-15T23:30:00Z")
    assert statuses(run(decisions=[exact], triggers=[future])[0], 1) == ["assigned"]


@pytest.mark.parametrize("change, code", [
    (lambda d: d.pop("covered_trigger_ids"), "COVERED_TRIGGERS"),
    (lambda d: d.update(covered_triggers_sha256="b" * 64), "COVERED_TRIGGERS"),
    (lambda d: d.update(covered_trigger_ids="T-A"), "COVERED_TRIGGERS"),
    (lambda d: d.update(covered_trigger_ids=["T-A", "T-A"]), "COVERED_TRIGGERS"),
    (lambda d: d.update(covered_trigger_ids=["T-UNKNOWN"]), "COVERED_TRIGGER_UNKNOWN"),
    (lambda d: d.update(covered_trigger_ids=["T-OTHER"]), "COVERED_TRIGGER_COMPANY"),
])
def test_coverage_pin_input_errors(change, code):
    bad = decision(1, "2026-12-10", covered_trigger_ids=["T-A"])
    change(bad)
    triggers = [trig(1, "ANNUAL_FILING", "2026-12-09T00:00:00Z", "T-A"),
                trig(2, "ANNUAL_FILING", "2026-12-09T00:00:00Z", "T-OTHER")]
    with pytest.raises(ValueError, match=code):
        run(decisions=[bad], triggers=triggers)
    hashed = decision(1, "2026-12-10", covered_triggers_sha256="not-a-hash")
    with pytest.raises(ValueError, match="COVERED_TRIGGERS"):
        run(decisions=[hashed], triggers=triggers)
    with pytest.raises(ValueError, match="TRIGGER_DUPLICATE"):
        run(triggers=[trig(1, "ANNUAL_FILING", "2026-12-09T00:00:00Z", "T-A"),
                      trig(2, "ROSTER_CHANGE", "2026-12-09T00:00:00Z", "T-A")])


def test_delisting_only_from_an_evidenced_not_applicable_decision():
    roster = roster_doc(3)
    decisions = [decision(1, "2026-12-15", status="NOT_APPLICABLE", sector=None, industry=None, hour="20"),
                 decision(2, "2026-12-01"),
                 decision(7, "2026-12-01")]                        # not on the roster: no row, no outside
    triggers = [trig(2, "ROSTER_CHANGE", "2026-12-15T09:00:00Z")]
    document, receipt = run(roster, decisions=decisions, triggers=triggers)
    assert statuses(document, 3) == ["outside", None, None] and len(document["companies"]["rows"]) == 3
    assert receipt["status_counts"] == {"None": 2, "outside": 1}
    unevidenced = dict(decisions[0])
    del unevidenced["review_sha256"]
    with pytest.raises(ValueError, match="OPERATING_REVIEW_RECEIPT_REQUIRED"):
        run(roster, decisions=[unevidenced])


def test_earlier_assignment_is_not_carried_forward_and_review_kind_is_strict():
    legacy = decision(1, "2026-11-04", kind="EVALUATION_ONLY")
    ended = decision(2, "2026-11-04", valid_to="2026-12-02", end_known_at="2026-12-02T06:00:00Z")
    document, receipt = run(decisions=[legacy, ended])
    assert statuses(document, 2) == [None, None]
    assert receipt["excluded_decisions"] == {"EVALUATION_ONLY": 1} and receipt["operating_decisions"] == 1
    # On the original day the operating record applied; the legacy one never does.
    old = roster_doc(day="2026-11-04")
    document = run(old, decisions=[legacy, ended], data_as_of="2026-11-04T23:00:00Z")[0]
    assert statuses(document, 2) == [None, "assigned"]
    missing = dict(legacy)
    del missing["review_kind"]
    for bad in (missing, dict(legacy, review_kind="EVALUATION-ONLY"), dict(legacy, review_kind="operating_confirmation"),
                dict(legacy, review_kind=None), dict(legacy, review_kind="BACKFILL"),
                dict(legacy, review_kind="LEGACY_EVALUATION"), dict(legacy, review_kind="OPERATING")):
        with pytest.raises(ValueError, match="REVIEW_KIND"):
            run(decisions=[ended, bad])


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
    ("classification_status", "Assigned", "STATUS"),
    ("incorporation_code", "usa", "COUNTRY_CODE"),
    ("incorporation_code", "XX", "COUNTRY_CODE"),
    ("reporting_form", "8-K", "REPORTING_FORM"),
    ("country_tags_available", 1, "COUNTRY_FLAG"),
])
def test_validator_rejects_unknown_codes_and_values(column, value, code):
    document, _ = run(decisions=[decision(1, "2026-12-10")], tags=[tag(1)])
    bad = deepcopy(document)
    bad["companies"]["rows"][0][pcp.COLUMNS.index(column)] = value
    with pytest.raises(ValueError, match=code):
        pcp.validate(bad)


def test_validator_rejects_extra_fields_order_and_uncollected_country_leaks():
    document, _ = run(decisions=[decision(1, "2026-12-10")])
    for mutate, code in [
        (lambda d: d.update(review_receipt="x"), "TOP_LEVEL"),
        (lambda d: d["companies"]["columns"].append("score"), "COLUMNS"),
        (lambda d: d["companies"]["rows"].reverse(), "ROW_ORDER"),
        (lambda d: d["companies"]["rows"][1].__setitem__(4, "US"), "COUNTRY_NOT_COLLECTED"),
        (lambda d: d["companies"]["rows"][1].__setitem__(5, "US"), "COUNTRY_NOT_COLLECTED"),
        (lambda d: d.update(classification_version="common-subindustry/2"), "VERSION"),
        (lambda d: d.update(data_kind="LIVE"), "SCHEMA"),
    ]:
        bad = deepcopy(document)
        mutate(bad)
        with pytest.raises(ValueError, match=code):
            pcp.validate(bad)
    for data_kind in pcp.DATA_KINDS:
        assert pcp.validate(dict(document, data_kind=data_kind))


def test_receipt_pins_full_roster_hash_and_sorted_company_ids():
    roster = roster_doc(3)
    _, receipt = run(roster)
    assert receipt["roster_sha256"] == pcp.roster_digest(roster)
    assert receipt["company_ids_sha256"] == pcp.company_ids_digest(["SYN-001", "SYN-002", "SYN-003"])
    for mutate in (lambda r: r["rows"][0].update(issuer_id="SYN-ISSUER-NEW"),
                   lambda r: r["rows"][0].update(reporting_form="20-F")):
        changed = deepcopy(roster)
        mutate(changed)
        _, other = run(changed)
        assert other["company_ids_sha256"] == receipt["company_ids_sha256"]
        assert other["roster_sha256"] != receipt["roster_sha256"]
    for key in ("roster_sha256", "company_ids_sha256", "linkage_sha256", "confirmations_sha256",
                "review_triggers_sha256", "country_tags_sha256", "classification_sha256", "document_sha256",
                "document_bytes_sha256"):
        assert len(receipt[key]) == 64
    triggers = [trig(1, "ANNUAL_FILING", "2026-12-08T12:00:00Z")]
    assert run(roster, triggers=triggers)[1]["review_triggers_sha256"] != receipt["review_triggers_sha256"]


def test_byte_identical_rerun_independent_of_input_order():
    decisions = [decision(1, "2026-12-10"), decision(2, "2026-12-10", status="UNKNOWN", sector="ENERGY", industry=None),
                 decision(3, "2026-12-01", valid_to="2026-12-05", end_known_at="2026-12-05T00:00:00Z"),
                 decision(3, "2026-12-05", industry="property_income")]
    triggers = [trig(4, "ANNUAL_FILING", "2026-12-08T12:00:00Z"),
                trig(5, "ROSTER_CHANGE", "2026-12-09T12:00:00Z")]
    tags = [tag(1), tag(2, inc="KY", hq=None)]
    first, receipt = run(decisions=decisions, triggers=triggers, tags=tags)
    roster = roster_doc()
    shuffled = dict(roster, rows=roster["rows"][::-1])
    second, receipt_2 = run(shuffled, decisions=decisions[::-1], linkage=links(roster)[::-1],
                            triggers=triggers[::-1], tags=tags[::-1])
    assert pcp.encode(first) == pcp.encode(second) == pcp.encode(json.loads(pcp.encode(first)))
    assert receipt["document_bytes_sha256"] == receipt_2["document_bytes_sha256"]
    for key in ("company_ids_sha256", "linkage_sha256", "confirmations_sha256", "review_triggers_sha256",
                "country_tags_sha256", "classification_sha256"):
        assert receipt[key] == receipt_2[key]
    assert receipt["roster_sha256"] != receipt_2["roster_sha256"]  # the pin covers the frozen row order too
    assert pcp.encode(first).endswith(b"\n") and b" " not in pcp.encode(first).replace("합성 운영".encode(), b"")


def test_outside_roster_records_are_counted_before_their_values_are_read():
    # The same issuer outside the roster, once with a mapped code and once with an unmapped one.
    mapped, mapped_receipt = run(tags=[tag(99, inc="US")])
    unmapped, unmapped_receipt = run(tags=[tag(99, inc="SYN-UNMAPPED")])
    assert pcp.encode(mapped) == pcp.encode(unmapped)
    assert mapped_receipt["country_records_outside_roster"] == unmapped_receipt["country_records_outside_roster"] == 1
    assert mapped_receipt["document_sha256"] == unmapped_receipt["document_sha256"]
    # Other values of an outside record are not read either (times, evidence, corrections).
    odd = dict(tag(98, hq="SYN-UNMAPPED", at="not-a-time"), supersedes_sha256="x",
               date_evidence={"valid_from": "2026-11-01"})
    other, receipt = run(tags=[odd, tag(97, at="2026-12-16T02:00:00Z")])
    assert pcp.encode(other) == pcp.encode(mapped) and receipt["country_records_outside_roster"] == 2
    # Identity and linkage are still checked first, for every record.
    for bad, code in ((dict(tag(99), cik=""), "COUNTRY_SOURCE"), (dict(tag(99), source_member=""), "COUNTRY_SOURCE"),
                      (dict(tag(99), source_sha256="x"), "COUNTRY_SOURCE"), (dict(tag(99), extra="x"), "COUNTRY_FIELDS")):
        with pytest.raises(ValueError, match=code):
            run(tags=[bad])
    # The unmapped value on a roster issuer still stops the build.
    with pytest.raises(ValueError, match="COUNTRY_CODE"):
        run(tags=[tag(1, inc="SYN-UNMAPPED")])


def test_a_correction_names_an_earlier_source_of_the_same_issuer():
    first = tag(3, inc="US", at="2026-12-05T01:00:00Z")
    fix = dict(tag(3, inc="IE", at="2026-12-05T09:00:00Z"), supersedes_sha256=first["source_sha256"])
    assert by_id(run(tags=[first, fix])[0])["SYN-003"]["incorporation_code"] == "IE"
    other_issuer = tag(4, inc="US", at="2026-12-05T01:00:00Z")
    later = tag(3, inc="US", at="2026-12-05T10:00:00Z")
    for tags in ([dict(fix)],                                                         # source not handed in
                 [other_issuer, dict(fix, supersedes_sha256=other_issuer["source_sha256"])],  # other issuer
                 [later, dict(fix, supersedes_sha256=later["source_sha256"])]):           # not earlier
        with pytest.raises(ValueError, match="COUNTRY_SUPERSEDES"):
            run(tags=tags)
