import json
from hashlib import sha256

import pytest

from investment_system.research.sector_peer_inventory import sic_review_counts


def test_review_counts_cli_pins_both_receipts(tmp_path):
    from tools.sector_qgv import run

    def pinned(name, value):
        payload = json.dumps(value).encode()
        path = tmp_path / name
        path.write_bytes(payload)
        return {"path": str(path), "sha256": sha256(payload).hexdigest()}

    hist = pinned("hist.json", {"unreviewed_issuers": 5, "codes": [
        {"sic": "2430", "issuers": 4}, {"sic": "9999", "issuers": 1}]})
    outcomes = pinned("outcomes.json", {"histogram_sha256": hist["sha256"], "codes": [
        {"sic": "9999", "newly_confirmed": 0, "pending": 1},
        {"sic": "2430", "newly_confirmed": 2, "pending": 2}]})
    job = dict(mode="sic-review-counts", data_kind="SYNTHETIC", histogram=hist, outcomes=outcomes)
    result = run(job, tmp_path / "unused", synthetic=True)
    assert result == dict(unreviewed_issuers=5, pre_reviewed_codes=dict(issuers=4, newly_confirmed=2, pending=2),
                          other_codes=dict(issuers=1, newly_confirmed=0, pending=1),
                          histogram_sha256=hist["sha256"], outcomes_sha256=outcomes["sha256"])
    (tmp_path / "outcomes.json").write_text("{}")
    with pytest.raises(ValueError, match="INPUT_HASH_MISMATCH"):
        run(job, tmp_path / "unused", synthetic=True)


def test_reconcile_rejects_wrong_pin_code_population_and_invalid_counts():
    hist = dict(unreviewed_issuers=1, codes=[dict(sic="2430", issuers=1)])
    row = dict(sic="2430", newly_confirmed=1, pending=0)
    for codes in ([], [row, row], [dict(row, sic="9999")], [dict(row, newly_confirmed=True)],
                  [dict(row, pending=-1)], [dict(row, pending=1)]):
        with pytest.raises(ValueError, match="SIC_REVIEW"):
            sic_review_counts(hist, dict(histogram_sha256="ref", codes=codes), "ref")
    with pytest.raises(ValueError, match="BASELINE_MISMATCH"):
        sic_review_counts(hist, dict(histogram_sha256="other", codes=[row]), "ref")
    with pytest.raises(ValueError, match="INVALID_SIC_HISTOGRAM"):
        sic_review_counts(dict(hist, unreviewed_issuers=True), dict(histogram_sha256="ref", codes=[row]), "ref")

@pytest.mark.parametrize(("row", "reason"), [
    ({"sic": [], "newly_confirmed": 1, "pending": 0}, "SIC_REVIEW_CODE_SET_MISMATCH"),
    ({"newly_confirmed": 1, "pending": 0}, "SIC_REVIEW_CODE_SET_MISMATCH"),
    ({"sic": "2430", "pending": 0}, "SIC_REVIEW_OUTCOME_MISMATCH"),
    ({"sic": "2430", "newly_confirmed": 1}, "SIC_REVIEW_OUTCOME_MISMATCH"),
])
def test_malformed_outcome_row_has_receipt_reason(row, reason):
    histogram = {"unreviewed_issuers": 1, "codes": [{"sic": "2430", "issuers": 1}]}
    with pytest.raises(ValueError, match=f"^{reason}$"):
        sic_review_counts(histogram, {"histogram_sha256": "ref", "codes": [row]}, "ref")
