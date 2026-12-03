"""Compare screen contract fixtures with the official rank producer."""
import json
from pathlib import Path
import runpy

from investment_system.qgv.qgv_official import assign_ranks

CONTRACT = Path(__file__).resolve().parents[2] / "docs/research/screen_phase0"


def test_screen_vectors():
    runpy.run_path(str(CONTRACT / "verify_examples.py"))["main"]()


def test_public_preview_matches_official_producer():
    pack = json.loads((CONTRACT / "examples/public-preview.json").read_text())
    table = pack["companies"]
    companies = [dict(zip(table["columns"], r, strict=True)) for r in table["rows"]]
    for scope in ("market", "sector", "industry"):
        groups = {}
        for row in companies:
            n = int(row["company_id"][-3:])
            membership = "*" if scope == "market" else row[scope + "_id"]
            if membership is None:
                assert row["official_rank_" + scope] is None
                continue
            # Only the test expands the synthetic symbol/key order into comparable strings.
            key = f"DEMO{n:03}:EXAMPLE{(120 - n) // 4:03}"
            total = row["total"] if row["v"] is not None else row["qg_reference_total"]
            groups.setdefault(membership, {})[key] = {
                "cik": str(n).zfill(10), "in_cross_section": True,
                "total": None if total is None else float(total),
                "axes": {"V": {"score": None if row["v"] is None else float(row["v"])}},
                "rank": None, "qg_reference_order": None, "fixture": row,
            }
        for group in groups.values():
            assign_ranks(group)
            for key, actual in group.items():
                fixture = actual["fixture"]
                assert actual["rank"] == fixture["official_rank_" + scope]
                if scope == "market":
                    assert actual["qg_reference_order"] == fixture["qg_reference_order"]
                assert actual["rank_row"] == key


def test_share_class_references_official_representative():
    data = json.loads((CONTRACT / "examples/expected.json").read_text())["official_order"]
    t = data["input"]
    rows = {}
    for fields in t["rows"]:
        r = dict(zip(t["columns"], fields, strict=True))
        rows[r["rank_key"]] = {
            "cik": r["representative_key"], "in_cross_section": r["rank_key"] == r["representative_key"],
            "total": float(r["total"]), "axes": {"V": {"score": float(r["v"])}},
            "rank": None, "qg_reference_order": None,
        }
    assign_ranks(rows)
    assert {k: r["rank"] for k, r in rows.items()} == data["expected_by_key"]
    assert all(r["rank_row"] == r["cik"] for r in rows.values())
