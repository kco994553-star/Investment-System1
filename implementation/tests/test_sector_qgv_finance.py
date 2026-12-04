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
