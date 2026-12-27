"""Synthetic evidence archive only. No collection, screen, keys or runtime clock."""
import hashlib
import json
from itertools import permutations
from dataclasses import replace
from datetime import timedelta
from fractions import Fraction

import pytest

from investment_system.macro import economy_position as econ
from investment_system.macro import evidence_lines as el
from investment_system.macro import evidence_sources as es


def vintage(stamp, rising):
    at = el.parse_iso(stamp)
    last_month = econ.months_before(at, 1)
    months = [econ.months_before(last_month, i).strftime("%Y-%m") for i in reversed(range(28))]
    captures = {}
    for sid in es.SERIES_IDS:
        identity = es.SERIES_INDICATOR[sid]
        freq = es.SERIES_FREQUENCY[sid]
        if freq == "M":
            periods = months
        elif freq == "Q":
            completed = [s for s in months if int(s[5:]) % 3 == 0]
            periods = [p[:4] + "Q" + str(int(p[5:]) // 3) for p in completed]
        elif freq == "W":
            periods = [(at - timedelta(weeks=i)).date().isoformat() for i in reversed(range(30))]
        else:
            periods = [(at - timedelta(days=i)).date().isoformat() for i in (6, 2)]
        reverse = identity in ("E14", "E36")
        vals = [200 + (i if rising != reverse else -i) for i in range(len(periods))]
        if identity in ("E25", "E36", "E09"):
            vals = [1 if rising != reverse else -1 for _ in periods]
        if identity == "E13":
            vals = [4.] * len(periods)
        captures[sid] = {"rows": dict(zip(periods, vals)), "acquired_at": at, "release": {}}
    snapshot = el.build(captures, now=at, previous=None, previous_state="NO_LIVE")
    raw = json.dumps(snapshot).encode()
    return econ.Vintage(stamp, hashlib.sha256(raw).hexdigest(), raw)


def test_archive_end_to_end_and_no_release_leak():
    before = vintage("2027-03-30T09:00:00Z", False)
    now = vintage("2027-06-30T09:00:00Z", True)
    revision = vintage("2027-06-30T09:00:01Z", False)
    points = econ.economy_positions([revision, now, before], now.available_at)["points"]
    assert points[0]["phase"] == "확장"
    assert points[0]["vintages"][0]["hash"] == now.sha256
    assert points[0]["families"] == ["BK", "C", "HO", "LD", "LU", "MO", "PO"]
    assert len(points[0]["evidence"]) == 13
    diagnostics = {r["id"]: r for r in points[0]["evidence"]}
    assert diagnostics["E01"]["current_reason"] == "RIGHTS_UNVERIFIED"
    assert diagnostics["E39"]["current_reason"] == diagnostics["E40"]["current_reason"] == "CONTEXT_ONLY"
    assert all(p["phase"] is None for p in points[1:])
    assert points[-1]["reason"] == "NO_PUBLIC_VINTAGE"
    assert econ.economy_positions([before, now], now.available_at)["points"] == points


def test_archive_refusals_and_leap_calendar():
    item = vintage("2027-06-30T09:00:00Z", True)
    at = el.parse_iso(item.available_at)
    assert econ._vintage_at([replace(item, sha256="bad")], at)[1] == "DIGEST_MISMATCH"
    assert econ._vintage_at([item, replace(item, sha256="bad")], at)[1] == "CONFLICTING_VINTAGES"
    assert econ._vintage_at([item], at + timedelta(days=8))[1] == "STALE_SNAPSHOT"
    assert econ.months_before(el.parse_iso("2028-05-31T11:00:00Z"), 3).isoformat() == "2028-02-29T11:00:00+00:00"


@pytest.mark.parametrize("level,direction,phase", [(-1, 1, "회복"), (1, 1, "확장"), (1, -1, "둔화"), (-1, -1, "침체")])
def test_quadrants_all_thirds(level, direction, phase):
    sizes = ((1, 4), (1, 2), (2, 1)) if level == direction else ((4, 1), (2, 1), (1, 2))
    for (a, b), stage in zip(sizes, ("초입", "중반", "후반")):
        assert econ._phase(Fraction(a * level), Fraction(b * direction)) == (phase, stage, None)
    assert econ._phase(0, 1) == econ._phase(1, 0) == (None, None, "AXIS_TIE")


def test_unchanged_inputs_and_insufficient_common_panel():
    at = el.parse_iso("2027-06-30T09:00:00Z")
    point, _ = econ._vintage_at([vintage(el.iso(at), True)], at)
    assert econ._position((point, None), (point, None), at, at)["reason"] == "AXIS_TIE"
    restricted = dict(point, indicators=dict(point["indicators"]))
    for identity in ("E22", "E25"):
        restricted["indicators"][identity] = (None, "STALE")
    out = econ._position((point, None), (restricted, None), at, at)
    assert out["reason"] == "INSUFFICIENT_COMMON_FAMILIES"
    assert "PO" not in out["families"]
    assert out["level"] is None


def test_incomplete_latest_window_and_rights_date():
    at = el.parse_iso("2027-06-30T09:00:00Z")
    item = vintage(el.iso(at), True)
    payload = json.loads(item.content)
    views = {view["id"]: view for view in payload["indicators"]}
    series = payload["series"]
    e22 = views["E22"]
    row = series[e22["series"][0]]
    del row["obs"][-13]
    assert econ._indicator(e22, series, at) == (None, "INSUFFICIENT_HISTORY")
    row["delayed"] = True
    assert econ._indicator(e22, series, at) == (None, "STALE")
    assert econ._indicator(views["E09"], series, el.parse_iso("2026-12-03T23:59:59Z")) == (None, "RIGHTS_UNVERIFIED")


def test_direction_uses_identical_indicators_within_each_family():
    at = el.parse_iso("2027-06-30T09:00:00Z")
    point, _ = econ._vintage_at([vintage(el.iso(at), True)], at)
    previous = dict(point, indicators=dict(point["indicators"]))
    previous["indicators"]["E22"] = (None, "NO_OBSERVATIONS")
    current = dict(point, indicators=dict(point["indicators"]))
    current["indicators"]["E22"] = (-1, None)
    out = econ._position((current, None), (previous, None), at, at)
    assert "PO" in out["families"]
    assert out["direction"] == 0


def test_month_confirmation_requires_adjacent_valid_months(monkeypatch):
    phases = iter(["확장", "확장", "둔화", None, "둔화", "둔화", "둔화"])
    monkeypatch.setattr(econ, "_position", lambda *args: {"phase": next(phases), "reason": None})
    cutoffs = [f"2026-{m:02}-01T00:00:00Z" for m in [1, 2, 3, 4, 5, 7, 8]]
    rows = econ.confirmed_economy([], cutoffs)
    assert [r["pending_months"] for r in rows] == [1, 0, 1, 0, 1, 1, 0]
    assert [r["confirmed"] for r in rows] == [None, "확장", "확장", "확장", "확장", "확장", "둔화"]


@pytest.mark.parametrize("rising,phase", [(True, "확장"), (False, "침체")])
@pytest.mark.parametrize("case", ["tampered", "identical", "conflicting", "future"])
def test_latest_vintage_order_independence(rising, phase, case):
    before = vintage("2027-03-30T09:00:00Z", not rising)
    current = vintage("2027-06-30T09:00:00Z", rising)
    altered = replace(current, content=current.content + b" ")
    duplicate, reason = {
        "tampered": (altered, "DIGEST_MISMATCH"),
        "identical": (replace(current), None),
        "conflicting": (vintage(current.available_at, not rising), "CONFLICTING_VINTAGES"),
        "future": (replace(altered, available_at="2027-06-30T09:00:01Z"), None),
    }[case]
    for archive in permutations([before, current, duplicate]):
        point = econ.economy_positions(archive, current.available_at)["points"][0]
        assert point["phase"] == (None if reason else phase)
        if reason:
            assert point["reason"] == reason
