import json
import subprocess
import sys
from hashlib import sha256
from pathlib import Path

import pytest
from investment_system.research.sector_qgv import digest
from investment_system.research.sector_qgv_finance import financial_cohort
from .test_sector_qgv import snapshot


def fixture(template="BANK", n=21, cohort_size=2):
    data = snapshot(n)
    for row in data["rows"]:
        row.update(sector_id="FINANCIALS", accounting_template=template)
    members = [{key: row[key] for key in ("company_id", "issuer_id", "security_id", "accounting_template")}
               | {"evidence_refs": ["synthetic:subtype"]} for row in data["rows"][:cohort_size]]
    return data, {"valuation_date": data["valuation_date"], "snapshot_hash": digest(data), "rows": members}


@pytest.mark.parametrize("template", ["BANK", "BROKER", "INSURANCE", "ASSET_MANAGER", "MORTGAGE_REIT"])
def test_registered_templates_use_full_universe(template):
    data, cohort = fixture(template)
    receipt = financial_cohort(data, cohort, "test", expected_count=2)
    row = receipt["rows"][0]
    assert receipt["coverage"]["V"]["valid"] == 2
    assert row["factors"]["common_bp"]["valid_n"] == 21
    assert row["axes"]["V"] == pytest.approx(
        0.6 * row["factors"]["ep_ttm_diluted"]["score"] + 0.4 * row["factors"]["common_bp"]["score"])
    assert row["universe_rank"] is not None


def test_provisional_rows_do_not_contribute_to_peer_count():
    data, cohort = fixture(n=20)
    cohort["rows"][0].update(accounting_template=None, reason="TYPE_UNCONFIRMED")
    out = financial_cohort(data, cohort, "test", expected_count=2)
    assert out["rows"][1]["factors"]["common_bp"]["valid_n"] == 19
    assert out["coverage"]["V"]["primary_reasons"] == {"TYPE_UNCONFIRMED": 1, "PEER_SAMPLE_SMALL": 1}
    assert out["rows"][0]["universe_rank"] is None


def test_separate_v_total_and_overlapping_diagnostics():
    data, cohort = fixture()
    data["rows"][0]["gate"] = None
    data["rows"][1]["observations"].pop("common_bp")
    data["rows"][1]["gate"] = None
    cohort["snapshot_hash"] = digest(data)
    out = financial_cohort(data, cohort, "test", expected_count=2)
    assert out["coverage"]["V"]["valid"] == 1
    assert out["coverage"]["total"]["primary_reasons"] == {"GATE_UNKNOWN": 1, "MISSING_INPUT": 1}
    assert out["coverage"]["total"]["diagnostics"] == {"GATE_UNKNOWN": 2, "MISSING_INPUT": 1}


@pytest.mark.parametrize("change", ["date", "hash", "duplicate", "issuer", "evidence"])
def test_rejects_inconsistent_bindings(change):
    data, cohort = fixture()
    if change == "date":
        cohort["valuation_date"] = "2026-11-03"
    elif change == "hash":
        data["members"].reverse()
    elif change == "duplicate":
        cohort["rows"][1] = cohort["rows"][0]
    elif change == "issuer":
        cohort["rows"][0]["issuer_id"] = "other"
    else:
        cohort["rows"][0]["evidence_refs"] = []
    with pytest.raises(ValueError, match="FINANCE"):
        financial_cohort(data, cohort, "test", expected_count=2)


def test_offline_job_writes_private_rows_and_prints_counts(tmp_path):
    data, cohort = fixture()
    job = {"mode": "finance-cohort", "data_kind": "SYNTHETIC", "request_id": "job", "expected_count": 2}
    for name, value in (("snapshot", data), ("cohort", cohort)):
        path = tmp_path / (name + ".json")
        body = json.dumps(value).encode()
        path.write_bytes(body)
        job[name] = {"path": str(path), "sha256": sha256(body).hexdigest()}
    spec = tmp_path / "job.json"
    spec.write_text(json.dumps(job))
    script = Path(__file__).resolve().parents[1] / "tools" / "sector_qgv.py"
    output = tmp_path / "result"
    cmd = [sys.executable, str(script), "--job", str(spec), "--output", str(output), "--synthetic"]
    result = subprocess.run(cmd, capture_output=True, check=True, text=True)
    assert json.loads(result.stdout)["coverage"]["V"]["valid"] == 2
    assert "issuer-0" not in result.stdout
    receipt = output / "finance-receipt.json"
    assert receipt.stat().st_mode & 0o777 == 0o600
    assert len(json.loads(receipt.read_text())["rows"]) == 2


def test_separate_market_pool_changes_only_displayed_finance():
    data, cohort = fixture(n=4)
    ref, _ = fixture(n=21)
    cohort.update(display_members_sha256=digest(sorted(data["members"])), display_financial_count=2)
    for row in ref["rows"]:
        row["template_status"] = "CONFIRMED"
    ref["universe_id"] = "verified-market"
    contract = {k: ref[k] for k in ("universe_id", "universe_version", "valuation_date", "as_of")}
    def run():
        return financial_cohort(data, cohort, "expanded", expected_count=2, reference=ref,
                                reference_contract=dict(contract, sha256=digest(ref)))
    assert financial_cohort(data, cohort, "base", expected_count=2)["coverage"]["V"]["valid"] == 0
    out = run()
    assert out["model_version"] == "sector-qgv-default/0.2.0"
    assert out["coverage"]["V"]["valid"] == 2 and len(out["rows"]) == 2
    assert out["rows"][0]["factors"]["common_bp"]["valid_n"] == 21
    ref["rows"][-1]["template_status"] = "PROVISIONAL"
    assert run()["rows"][0]["factors"]["common_bp"]["valid_n"] == 20
    ref["rows"][-1]["template_status"] = "CONFIRMED"
    # Exactly 19 distinct valid peers after a shared issuer has no representative.
    ref["rows"][1]["issuer_id"] = ref["rows"][0]["issuer_id"]
    assert run()["coverage"]["V"]["valid"] == 0
    contract["valuation_date"] = "2026-11-03"
    with pytest.raises(ValueError, match="REFERENCE_PIN"):
        run()


def test_inventory_counts_each_endpoint_once_per_confirmed_issuer():
    from investment_system.research.sector_qgv_finance import peer_inventory
    bank = dict(issuer_id="a", sector_id="FINANCIALS", accounting_template="BANK", template_status="CONFIRMED",
                valid_factors=["common_bp"], endpoint_usable={"companyfacts": False, "submissions": True})
    inv = dict(universe_id="m", universe_version="1", valuation_date="2026-11-02",
               issuers=[bank, dict(bank, issuer_id="b"), dict(bank, issuer_id="c", template_status="PROVISIONAL")])
    out = peer_inventory(inv)
    assert out["groups"][0]["issuers"] == 2
    assert out["groups"][0]["held_valid"]["common_bp"] == 2
    assert out["groups"][0]["requests"] == {"companyfacts": 2, "submissions": 0}
    assert out["unresolved_type_issuers"] == 1
    inv["issuers"].append(bank)
    with pytest.raises(ValueError, match="DUPLICATE"):
        peer_inventory(inv)


def test_all_sector_inventory_reconciles_every_issuer_without_scoring():
    from investment_system.research.sector_qgv_finance import peer_inventory
    general = dict(issuer_id="a", sector_id="INDUSTRIALS", accounting_template="GENERAL",
                   template_status="CONFIRMED", annual_notes_needed=False, sic_first_pass="EXACT_SECTOR_AND_TEMPLATE",
                   valid_factors=["ep_ttm_diluted"], endpoint_usable={"companyfacts": False, "submissions": True})
    unresolved = dict(general, issuer_id="b", sector_id="FINANCIALS", accounting_template=None,
                      template_status="PENDING", annual_notes_needed=True, sic_first_pass="SECTOR_ONLY", assignment_reason="TEMPLATE_NOT_DEFINED")
    reviewed = dict(general, issuer_id="c", sic_first_pass="AMBIGUOUS")
    inv = dict(universe_id="held", universe_version="1", valuation_date="2026-12-03",
               issuers=[general, unresolved, reviewed])
    out = peer_inventory(inv, all_sectors=True)
    assert out["operation"] == "ESTIMATE_ONLY"
    assert len(out["groups"]) == 1 and out["groups"][0]["issuers"] == 2
    assert out["groups"][0]["requests"] == {"companyfacts": 2, "submissions": 0}
    assert out["groups"][0]["held_valid"]["ep_ttm_diluted"] == 2
    assert sum(out["sic_first_pass"].values()) == out["issuer_count"] == 3
    assert out["unassigned_by_reason"] == {"TEMPLATE_NOT_DEFINED": 1}
    assert out["unassigned_requests"] == {"companyfacts": 1, "submissions": 0}
    assert out["annual_notes_issuers"] == 1 and out["groups"][0]["reusable"]["submissions"] == 2


def test_peer_inventory_uses_only_matching_dated_held_sources():
    import hashlib
    import json
    from investment_system.research.sector_peer_inventory import issuer_inventory
    as_of = "2026-12-03T18:00:00Z"
    def source(payload, **overrides):
        body = json.dumps(payload).encode()
        return dict(body=body, sha256=hashlib.sha256(body).hexdigest(),
                    acquired_at=as_of, reusable=True) | overrides
    sic = dict(cik="4", sic="6022", observed_at=as_of)
    facts = source(dict(cik=4, facts={}))
    submissions = source(dict(cik="0000000004", sic="6022"))
    bank = issuer_inventory(sic, facts, submissions, as_of)
    assert bank["accounting_template"] == "BANK" and bank["valid_factors"] == []
    assert bank["endpoint_usable"] == {"companyfacts": True, "submissions": True}
    assert bank["factor_status"] and "FISCAL_ANCHOR_UNAVAILABLE" in bank["reasons"]
    assert issuer_inventory(sic, None, source(dict(cik=4, sic="6411")), as_of)["sic_first_pass"] == "EVIDENCE_CONFLICT"
    assert issuer_inventory(dict(sic, sic="6411"), None, None, as_of)["assignment_reason"] == "TEMPLATE_NOT_DEFINED"
    assert not issuer_inventory(sic, dict(facts, reusable=False), None, as_of)["endpoint_usable"]["companyfacts"]
    assert not issuer_inventory(sic, dict(facts, acquired_at="2027-01-01T00:00:00Z"), None, as_of)["endpoint_usable"]["companyfacts"]
    with pytest.raises(ValueError, match="ISSUER_MISMATCH"):
        issuer_inventory(sic, source(dict(cik=3)), None, as_of)
    with pytest.raises(ValueError, match="HASH_MISMATCH"):
        issuer_inventory(sic, dict(facts, sha256="0"*64), None, as_of)


def test_full_market_held_financial_statements_yield_factors_without_prices():
    import hashlib
    import json
    from tests.test_sec_qgv2 import simple_company
    from investment_system.research.sector_peer_inventory import issuer_inventory
    raw = json.dumps(simple_company()).encode()
    as_of = "2026-06-01T20:00:00Z"
    source = dict(body=raw, sha256=hashlib.sha256(raw).hexdigest(), acquired_at=as_of, reusable=True)
    from investment_system.research.sector_peer_inventory import issuer_research_inputs
    from investment_system.research.sector_qgv import _validated_observation
    r, obs = issuer_research_inputs(dict(cik=1, sic="3674", observed_at=as_of), source, None, as_of)
    assert r == issuer_inventory(dict(cik=1, sic="3674", observed_at=as_of), source, None, as_of)
    for variant in r["valid_factors"]:
        value, status, _, _ = _validated_observation(dict(r, observations=obs), variant,
                                                      dict(as_of=as_of, valuation_date=as_of[:10]))
        assert value == obs[variant]["value"] and status == obs[variant]["status"]
    assert r["template_status"] == "CONFIRMED"
    assert "roa_improvement_3y" in r["valid_factors"]
    assert r["factor_status"]["ep_ttm_diluted"] == "MISSING_INPUT"


def test_market_general_qg_same_sector_and_type_only():
    data, cohort = fixture(template="GENERAL", n=2, cohort_size=2)
    for row in data["rows"]:
        row["sector_id"] = "TELECOMMUNICATIONS"
    reference, _ = fixture(template="GENERAL", n=23)
    for row in reference["rows"]:
        row.update(template_status="CONFIRMED", sector_id="TELECOMMUNICATIONS")
    reference["universe_id"] = "all-market"
    reference["rows"][-3]["sector_id"] = "INDUSTRIALS"
    reference["rows"][-2]["accounting_template"] = "BANK"
    reference["rows"][-1].update(template_status="PENDING", assignment_reason="PRIMARY_ACTIVITY_MIXED")
    cohort.update(snapshot_hash=digest(data), display_count=2, display_members_sha256=digest(sorted(data["members"])))

    def run(phase="QG", **kwargs):
        contract = {k: reference[k] for k in ("universe_id", "universe_version", "valuation_date", "as_of")}
        return financial_cohort(data, cohort, "market", expected_count=2, reference=reference,
                                reference_contract=dict(contract, sha256=digest(reference)),
                                all_sectors=True, phase=phase, **kwargs)

    out = run()
    assert out["reference_coverage"]["eligible_issuers"] == 22
    assert out["reference_coverage"]["excluded_by_reason"] == {"PRIMARY_ACTIVITY_MIXED": 1}
    assert out["coverage"]["Q"]["valid"] == 2
    assert out["coverage"]["G"]["valid"] == 2
    assert out["coverage"]["total"]["primary_reasons"] == {"PRICE_PHASE_PENDING": 2}
    assert out["rows"][0]["universe_rank"] is None
    groups = out["reference_coverage"]["groups"]
    group = next(g for g in groups if g["sector_id"] == "TELECOMMUNICATIONS" and g["accounting_template"] == "GENERAL")
    assert group["factors"]["revenue_cagr_3y"] == {"valid_issuers": 20, "strict20": True}
    peer = reference["rows"][0]
    for field, other in (("sector_id", "INDUSTRIALS"), ("accounting_template", "BANK")):
        previous = peer[field]
        peer[field] = other
        with pytest.raises(ValueError, match="REFERENCE_CLASSIFICATION_CONFLICT"):
            run()
        peer[field] = previous
    peer.update(template_status="PENDING", assignment_reason="PRIMARY_ACTIVITY_MIXED")
    excluded = run()["rows"][0]
    assert excluded["primary_reason"] == dict.fromkeys(("Q", "G", "V", "total"), "PRIMARY_ACTIVITY_MIXED")
    assert excluded["universe_rank"] is None
    peer["template_status"] = "CONFIRMED"
    peer.pop("assignment_reason")
    peer["mapping"]["valid_to"] = reference["valuation_date"]
    assert run()["rows"][0]["primary_reason"]["V"] == "MAPPING_NOT_VALID_AT_VALUATION"
    peer["mapping"]["valid_to"] = None
    reference["rows"][0]["observations"].pop("revenue_cagr_3y")
    assert run()["coverage"]["G"]["primary_reasons"] == {"PEER_SAMPLE_SMALL": 2}
    with pytest.raises(ValueError, match="FINAL_MARKET_PRICE"):
        run("QGV")
    clearance = dict(status="FINAL_RECONCILED", valuation_date=data["valuation_date"],
                     display_sha256=digest(data), reference_sha256=digest(reference),
                     final_reconciliation_sha256="b"*64, market_prices_sha256="c"*64)
    assert run("QGV", price_clearance=clearance)["coverage"]["V"]["valid"] == 2
    for field in ("final_reconciliation_sha256", "market_prices_sha256"):
        digits = "1" * 64
        assert run("QGV", price_clearance={**clearance, field: digits})["coverage"]["V"]["valid"] == 2
        with pytest.raises(ValueError, match="FINAL_MARKET_PRICE_RECEIPT_REQUIRED"):
            run("QGV", price_clearance={**clearance, field: int(digits)})
    reference["rows"][0]["issuer_id"] = reference["rows"][1]["issuer_id"]
    with pytest.raises(ValueError, match="ONE_ROW_PER_ISSUER"):
        run()


@pytest.mark.parametrize(("sic", "activity", "template"), [
    ("6798", "EQUITY_REIT_PROPERTY_OPERATIONS", "EQUITY_REIT"),
    ("6798", "MORTGAGE_REIT_FINANCING", "MORTGAGE_REIT"),
    ("6282", "CLIENT_ASSET_MANAGEMENT_FEES", "ASSET_MANAGER"),
])
def test_reviewed_primary_activity_with_frozen_evidence(sic, activity, template):
    from investment_system.research.sector_peer_inventory import issuer_inventory
    as_of = "2026-12-04T12:00:00Z"
    origin = dict(body=b"synthetic primary activity", cik=4, accession="syn-1", available_at=as_of)
    origin["sha256"] = sha256(origin["body"]).hexdigest()
    decision = json.dumps(dict(cik=4, sic=sic, accession="syn-1", status="CONFIRMED", reviewer="review-1",
                               primary_activity=activity, locator="Item 1", source_sha256=origin["sha256"])).encode()
    packet = dict(sec_document=origin, decision=dict(body=decision, sha256=sha256(decision).hexdigest(),
                                                      acquired_at=as_of, reusable=True))
    row = dict(cik=4, sic=sic, observed_at=as_of)
    assert issuer_inventory(row, None, None, as_of)["accounting_template"] is None
    resolved = issuer_inventory(row, None, None, as_of, activity_review=packet)
    assert resolved["accounting_template"] == template
    assert resolved["sic_first_pass"] == "AMBIGUOUS"
    for field, invalid in (("reviewer", "  "), ("locator", "\t"), ("locator", 1)):
        body = json.dumps(json.loads(decision) | {field: invalid}).encode()
        invalid_review = dict(packet, decision=dict(packet["decision"], body=body, sha256=sha256(body).hexdigest()))
        with pytest.raises(ValueError, match="PRIMARY_ACTIVITY_REVIEW_REQUIRED"):
            issuer_inventory(row, None, None, as_of, activity_review=invalid_review)
    origin["body"] = b"other"
    with pytest.raises(ValueError, match="MISMATCH"):
        issuer_inventory(row, None, None, as_of, activity_review=packet)


def test_review_queue_prioritizes_issuers_and_preserves_unreviewed_codes():
    from investment_system.research.sector_peer_inventory import issuer_inventory, sic_review_queue
    totals = dict(unreviewed_issuers=14, codes=[dict(sic="2430", issuers=5), dict(sic="9999", issuers=9)])
    queue = sic_review_queue(totals)
    assert [r["issuers"] for r in queue] == [9, 5]
    assert [r["reviewed_sector"] for r in queue] == [None, "MATERIALS"]
    row = dict(cik=1, sic="2430", observed_at="2026-12-04T12:00:00Z")
    assert issuer_inventory(row, None, None, row["observed_at"])["accounting_template"] == "GENERAL"
    totals["unreviewed_issuers"] += 1
    with pytest.raises(ValueError, match="TOTAL_MISMATCH"):
        sic_review_queue(totals)


def _common_capital_fixture():
    tax = {}
    for tag, value in [('NetIncomeLoss', 12), ('NetIncomeLossAvailableToCommonStockholdersBasic', 10),
                       ('NetCashProvidedByUsedInOperatingActivities', 15), ('Revenues', 100)]:
        tax[tag] = {'units': {'USD': [dict(val=value + year-2022, start=f'{year}-01-01',
            end=f'{year}-12-31', filed=f'{year+1}-02-01', form='10-K', accn=f'syn-{year}')
            for year in range(2022, 2026)]}}
    for tag, value, unit in [('Assets', 200, 'USD'), ('CommonStockholdersEquity', 100, 'USD'),
                              ('CommonStockSharesOutstanding', 10, 'shares')]:
        tax[tag] = {'units': {unit: [dict(val=value, end=f'{year}-12-31',
            filed=f'{year+1}-02-01', form='10-K', accn=f'syn-{year}') for year in range(2021, 2026)]}}
    record = dict(cik='0000000001', acquired_at='2026-02-02T12:00:00Z',
                  fiscal_year_end='2025-12-31', profile='FINANCIAL', sic='6021', state='LIVE')
    return {'cik': 1, 'facts': {'us-gaap': tax}}, record



def test_market_inventory_counts_common_capital_only_with_filing_evidence():
    from investment_system.research.sector_peer_inventory import issuer_inventory
    payload, record = _common_capital_fixture()
    as_of = record["acquired_at"]
    def run():
        body = json.dumps(payload).encode()
        facts = dict(body=body, sha256=sha256(body).hexdigest(), acquired_at=as_of, reusable=True)
        return issuer_inventory(dict(cik=1, sic="6211", observed_at=as_of), facts, None, as_of)

    assert {"roe_common_ttm", "common_equity_assets"} <= set(run()["valid_factors"])
    del payload["facts"]["us-gaap"]["NetIncomeLossAvailableToCommonStockholdersBasic"]
    assert "roe_common_ttm" not in run()["valid_factors"]


@pytest.mark.parametrize("phase", ["QG", "QGV"])
def test_all_sector_phase_cli_accepts_null_type_and_writes_counts_only(tmp_path, phase):
    data, cohort = fixture(template="GENERAL", n=2, cohort_size=2)
    cohort["rows"][1].update(accounting_template=None, reason="TYPE_UNCONFIRMED")
    cohort.update(display_count=2, display_members_sha256=digest(sorted(data["members"])))
    ref, _ = fixture(template="GENERAL", n=21)
    ref["universe_id"] = "market"
    for row in ref["rows"]:
        row["template_status"] = "CONFIRMED"
    ref["rows"][1].update(template_status="PENDING", assignment_reason="TYPE_UNCONFIRMED")
    job = dict(data_kind="SYNTHETIC", mode="all-sector-cohort", phase=phase, expected_count=2, request_id="synthetic",
               reference_population={k: ref[k] for k in ("universe_id", "universe_version", "valuation_date", "as_of")}
                                    | {"sha256": digest(ref)})
    files = {"snapshot": data, "cohort": cohort, "reference": ref}
    if phase == "QGV":
        clearance = dict(status="FINAL_RECONCILED", valuation_date=data["valuation_date"],
                         display_sha256=digest(data), reference_sha256=digest(ref))
        for name in ("final_reconciliation", "market_prices"):
            files[name] = {"synthetic": name}
            clearance[name + "_sha256"] = sha256(json.dumps(files[name]).encode()).hexdigest()
        files["price_clearance"] = clearance
    for name, value in files.items():
        path = tmp_path / (name + ".json")
        path.write_text(json.dumps(value))
        job[name] = {"path": str(path), "sha256": sha256(path.read_bytes()).hexdigest()}
    spec = tmp_path / "job.json"
    spec.write_text(json.dumps(job))
    output = tmp_path / "private"
    script = Path(__file__).parents[1] / "tools" / "sector_qgv.py"
    cmd = [sys.executable, str(script), "--job", str(spec), "--output", str(output), "--synthetic"]
    result = subprocess.run(cmd, capture_output=True, check=True, text=True)
    assert "issuer-0" not in result.stdout
    assert json.loads(result.stdout)["coverage"]["Q"]["primary_reasons"] == {"TYPE_UNCONFIRMED": 1}
    private = output / "sector-receipt.json"
    assert private.stat().st_mode & 0o777 == 0o600
    rows = json.loads(private.read_text())["rows"]
    assert rows[1]["total"] is None
    assert (rows[0]["total"] is not None) == (phase == "QGV")


@pytest.mark.parametrize("all_sectors", [False, True])
@pytest.mark.parametrize("peer_template", ["BANK", "INSURANCE"])
def test_expired_display_mapping_rejects_confirmed_reference(all_sectors, peer_template):
    data, cohort = fixture(n=2)
    data["rows"][0]["mapping"]["valid_to"] = data["valuation_date"]
    ref, _ = fixture(n=20)
    ref["universe_id"] = "market"
    for peer in ref["rows"]:
        peer["template_status"] = "CONFIRMED"
    ref["rows"][0]["accounting_template"] = peer_template
    cohort.update(snapshot_hash=digest(data), display_members_sha256=digest(sorted(data["members"])),
                  display_count=2, display_financial_count=2)
    pin = {key: ref[key] for key in ("universe_id", "universe_version", "valuation_date", "as_of")}
    with pytest.raises(ValueError, match="REFERENCE_CLASSIFICATION_CONFLICT"):
        financial_cohort(data, cohort, "expired-display", expected_count=2, reference=ref,
                         reference_contract=dict(pin, sha256=digest(ref)),
                         all_sectors=all_sectors, phase="QG" if all_sectors else None)


def test_unresolved_issuer_can_omit_the_display_binding_identifier():
    data, cohort = fixture(n=2)
    data["rows"][0]["issuer_id"] = None
    entry = cohort["rows"][0]
    del entry["issuer_id"]
    entry.update(accounting_template=None, reason="ISSUER_UNRESOLVED")
    ref, _ = fixture(n=20)
    ref["universe_id"] = "market"
    for peer in ref["rows"]:
        peer["template_status"] = "CONFIRMED"
    cohort.update(snapshot_hash=digest(data), display_members_sha256=digest(sorted(data["members"])), display_count=2)
    pin = {key: ref[key] for key in ("universe_id", "universe_version", "valuation_date", "as_of")}
    result = financial_cohort(data, cohort, "missing-issuer", expected_count=2, reference=ref,
                              reference_contract=dict(pin, sha256=digest(ref)), all_sectors=True, phase="QG")
    assert result["rows"][0]["primary_reason"]["Q"] == "ISSUER_UNRESOLVED"


@pytest.mark.parametrize("expanded", [True, False])
def test_shared_issuer_conflicts_and_strict20(expanded):
    data, cohort = fixture(n=2)
    ref, _ = fixture(n=20)
    ref["universe_id"] = "market"
    for peer in ref["rows"]:
        peer["template_status"] = "CONFIRMED"
    cohort.update(display_members_sha256=digest(sorted(data["members"])), display_financial_count=2, display_count=2)
    def run(bad_pin=False):
        pin = {k: ref[k] for k in ("universe_id", "universe_version", "valuation_date", "as_of")}
        return financial_cohort(data, cohort, "test", expected_count=2, reference=ref,
                                reference_contract=dict(pin, sha256="0"*64 if bad_pin else digest(ref)),
                                all_sectors=expanded, phase="QG" if expanded else None)
    assert run()["coverage"]["Q"]["valid"] == 2
    peer = ref["rows"][0]
    peer["accounting_template"] = "INSURANCE"
    with pytest.raises(ValueError, match="REFERENCE_CLASSIFICATION_CONFLICT"):
        run()
    with pytest.raises(ValueError, match="REFERENCE_PIN_MISMATCH"):
        run(bad_pin=True)
    peer.update(accounting_template="BANK", template_status="PROVISIONAL", assignment_reason="TYPE_UNCONFIRMED")
    out = run()
    assert out["coverage"]["Q"]["primary_reasons"] == {"TYPE_UNCONFIRMED": 1, "PEER_SAMPLE_SMALL": 1}
    cohort["rows"][0].update(accounting_template=None, reason="TYPE_CONFLICT")
    assert run()["coverage"]["Q"]["primary_reasons"] == {"TYPE_CONFLICT": 1, "PEER_SAMPLE_SMALL": 1}
    peer["template_status"] = "CONFIRMED"
    with pytest.raises(ValueError, match="REFERENCE_CLASSIFICATION_CONFLICT"):
        run()


@pytest.mark.parametrize("n", [19, 20])
@pytest.mark.parametrize("phase,axis_id,factor", [
    ("QG", "Q", "roa_ttm"), ("QG", "G", "common_bps_cagr_3y"),
    ("QGV", "Q", "roa_ttm"), ("QGV", "G", "common_bps_cagr_3y"), ("QGV", "V", "common_bp"),
])
def test_missing_display_input_and_same_factor_peer_shortage(n, phase, axis_id, factor):
    data, cohort = fixture(n=2)
    data["rows"][0]["observations"].pop(factor)
    cohort.update(snapshot_hash=digest(data), display_count=2, display_members_sha256=digest(sorted(data["members"])))
    ref, _ = fixture(n=21)
    ref["universe_id"] = "market"
    for i, row in enumerate(ref["rows"]):
        row["template_status"] = "CONFIRMED"
        if i >= n:
            row["observations"].pop(factor)
    pin = {k: ref[k] for k in ("universe_id", "universe_version", "valuation_date", "as_of")}
    receipt = dict(status="FINAL_RECONCILED", valuation_date=data["valuation_date"],
                   display_sha256=digest(data), reference_sha256=digest(ref),
                   final_reconciliation_sha256="a"*64, market_prices_sha256="b"*64)
    out = financial_cohort(data, cohort, "market", expected_count=2, reference=ref, all_sectors=True,
                           reference_contract=dict(pin, sha256=digest(ref)), phase=phase,
                           price_clearance=receipt if phase == "QGV" else None)
    if phase == "QG":
        for pending in ("V", "total"):
            assert out["coverage"][pending]["diagnostics"] == {"PRICE_PHASE_PENDING": 2}
    for axis in ([axis_id, "total"] if phase == "QGV" else [axis_id]):
        assert out["rows"][0]["primary_reason"][axis] == "MISSING_INPUT"
        assert out["coverage"][axis]["diagnostics"] == ({"MISSING_INPUT": 1, "PEER_SAMPLE_SMALL": 2}
                                                        if n == 19 else {"MISSING_INPUT": 1})


@pytest.mark.parametrize("field", ["final_reconciliation_sha256", "market_prices_sha256"])
@pytest.mark.parametrize("bad", [None, True, 1.0, 10**63, [], {}, "a"*63, "b"*65, "A"*64, "f"*64+"\n"])
def test_price_receipt_requires_exact_lowercase_string(field, bad):
    from investment_system.research.sector_qgv_finance import check_price_clearance

    data, _ = fixture(n=2)
    reference, _ = fixture(n=20)
    receipt = dict(status="FINAL_RECONCILED", valuation_date=data["valuation_date"],
                   display_sha256=digest(data), reference_sha256=digest(reference),
                   final_reconciliation_sha256="1"*64, market_prices_sha256="f"*64)
    check_price_clearance(data, reference, receipt)
    with pytest.raises(ValueError, match="FINAL_MARKET_PRICE_RECEIPT_REQUIRED"):
        check_price_clearance(data, reference, {**receipt, field: bad})


@pytest.mark.parametrize("phase", ["QG", "QGV"])
def test_multiple_short_factors_count_once_and_skip_pending_classification(phase):
    data, cohort = fixture(n=2)
    ref, _ = fixture(n=20)
    ref["universe_id"] = "market"
    for peer in ref["rows"]:
        peer["template_status"] = "CONFIRMED"
    ref["rows"][1].update(template_status="PENDING", assignment_reason="TYPE_UNCONFIRMED")
    cohort["rows"][1].update(accounting_template=None, reason="TYPE_UNCONFIRMED")
    data["rows"][0]["observations"] = {}
    cohort.update(snapshot_hash=digest(data), display_count=2, display_members_sha256=digest(sorted(data["members"])))
    pin = {k: ref[k] for k in ("universe_id", "universe_version", "valuation_date", "as_of")}
    receipt = dict(status="FINAL_RECONCILED", valuation_date=data["valuation_date"],
                   display_sha256=digest(data), reference_sha256=digest(ref),
                   final_reconciliation_sha256="a"*64, market_prices_sha256="b"*64)
    out = financial_cohort(data, cohort, "market", expected_count=2, reference=ref, all_sectors=True,
                           reference_contract=dict(pin, sha256=digest(ref)), phase=phase,
                           price_clearance=receipt if phase == "QGV" else None)
    first, held = out["rows"]
    for axis in ("Q", "G", "V", "total"):
        assert held["diagnostics"][axis] == ["TYPE_UNCONFIRMED"]
        if phase == "QG" and axis in ("V", "total"):
            assert first["diagnostics"][axis] == ["PRICE_PHASE_PENDING"]
        else:
            assert first["primary_reason"][axis] == "MISSING_INPUT"
            assert first["diagnostics"][axis].count("PEER_SAMPLE_SMALL") == 1
            assert out["coverage"][axis]["diagnostics"]["PEER_SAMPLE_SMALL"] == 1
