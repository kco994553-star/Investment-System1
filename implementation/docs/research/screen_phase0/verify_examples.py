"""Verify the synthetic screen contract vectors. Uses the standard library only."""
import gzip
import json
import re
from collections import Counter
from decimal import Decimal
from pathlib import Path
from statistics import median

EXAMPLES = Path(__file__).resolve().parent / "examples"
LIMIT = 1_800_000
PUBLIC_COLUMNS = (
    "company_id sector_id industry_id classification_status incorporation_code "
    "headquarters_code reporting_form country_tags_available"
).split()


def read(name):
    raw = (EXAMPLES / f"{name}.json").read_bytes()
    assert 0 < len(raw) <= LIMIT and len(gzip.compress(raw, mtime=0)) <= LIMIT
    return json.loads(raw)


def records(table):
    columns = table["columns"]
    assert len(columns) == len(set(columns))
    return [dict(zip(columns, row, strict=True)) for row in table["rows"]]


def scoped(rows, scope):
    kind, key = scope
    if kind == "market":
        assert key == "*"
        return rows
    field = {"sector": "sector_id", "industry": "industry_id"}[kind]
    return [row for row in rows if row[field] == key]


def ordered(rows, metric):
    return sorted((Decimal(row[metric]), row["company_id"])
                  for row in rows if row[metric] is not None)


def deciles(values):
    if len(values) < 10:
        return None
    size, remainder = divmod(len(values), 10)
    groups = []
    start = 0
    for index in range(10):
        end = start + size + (index < remainder)
        groups.append([key for _, key in values[start:end]])
        start = end
    return groups


FACTORS = (
    "q_profitability q_moat_proxy q_earnings_quality q_financial_safety q_capital_allocation "
    "g_revenue_growth g_per_share_growth g_growth_efficiency g_consistency g_recent_acceleration "
    "v_earnings_yield v_fcf_yield v_vs_industry v_vs_own_history v_expectation_check"
).split()


def decimal_field(value):
    assert value is None or (isinstance(value, str) and re.fullmatch(r"-?[0-9]+(?:\.[0-9]+)?", value))


def check_membership(row, parents):
    status = row["classification_status"]
    sector, industry = row["sector_id"], row["industry_id"]
    if status == "assigned":
        assert industry in parents and parents[industry] == sector
    elif status == "sector_only":
        assert sector in parents.values() and industry is None
    else:
        assert status in {"unclassified", "conflict", "outside"}
        assert sector is None and industry is None
    assert type(row["country_tags_available"]) is bool
    if not row["country_tags_available"]:
        assert all(row[k] is None for k in ("incorporation_code", "headquarters_code", "reporting_form"))


def reference_ranks(rows):
    """The producer supplies the official representative and resolved symbol for each row."""
    eligible = []
    for row in rows:
        if row["rank_key"] == row["representative_key"] and row["total"] is not None:
            assert all(row[axis] is not None for axis in ("q", "g", "v"))
            eligible.append(row)
    eligible.sort(key=lambda r: (-Decimal(r["total"]), r["rank_symbol"], r["rank_key"]))
    return {row["rank_key"]: index for index, row in enumerate(eligible, 1)}


def check_pack(name):
    pack = read(name)
    assert pack["schema"] == "screen-population-pack/1" and pack["data_kind"] == "SYNTHETIC"
    assert pack["population_id"] == name and pack["population_name"] and pack["evaluation_day"]
    rows = records(pack["companies"])
    ids = {row["company_id"] for row in rows}
    assert len(rows) == len(ids)
    assert all(row["company_id"].startswith("EX-") and row["display_name"].startswith("예시기업 ") for row in rows)
    assert pack["rank_policy"] == "official-ticker-key/1"
    assert len({row["rank_key"] for row in rows}) == len(rows)
    parents = {industry: sector["sector_id"] for sector in records(pack["sector_dictionary"])
               for industry in sector["industry_ids"]}
    for row in rows:
        check_membership(row, parents)
        for field in ("total", "q", "g", "v", "momentum_3m", "momentum_6m", "momentum_12m",
                      "volatility_6m", "dollar_volume_6m", "daily_return_pct", "q_profitability"):
            decimal_field(row[field])
        for field in ("private_rank_market", "private_rank_sector", "private_rank_industry", "sector_model_rank"):
            assert row[field] is None or type(row[field]) is int and row[field] > 0
    representatives = {r["rank_key"] for r in rows if r["representative_key"] == r["rank_key"]}
    aliases = records(pack["rank_aliases"])
    assert len({r["listing_key"] for r in aliases}) == len(aliases)
    for alias in aliases:
        assert alias["representative_key"] in representatives and alias["listing_key"] not in representatives
    for kind in ("market", "sector", "industry"):
        groups = {"*"} if kind == "market" else {row[kind + "_id"] for row in rows}
        for key in groups:
            peers = scoped(rows, [kind, key])
            ranks = reference_ranks(peers) if key is not None else {}
            for row in peers:
                assert row["private_rank_" + kind] == ranks.get(row["rank_key"])
    series = records(pack["group_index"])
    assert len(series) == len({(p["scope"], p["scope_id"], p["day"]) for p in series})
    for point in series:
        assert point["base_day"] <= point["day"] <= pack["evaluation_day"]
        assert point["scope"] in {"market", "sector", "industry"}
        kind, key = point["scope"], point["scope_id"]
        allowed = {"market": {"*"}, "sector": set(parents.values()), "industry": set(parents)}
        assert key in allowed[kind]
        for field in ("level", "daily_return_pct", "ma5", "ma20"):
            decimal_field(point[field])
        members = scoped(rows, [kind, key])
        assert point["member_count"] == len(members)
        if point["day"] == point["base_day"]:
            assert point["level"] == "100" and point["daily_return_pct"] is None
        else:
            assert 0 <= point["up_count"] <= point["evaluable_count"] <= len(members)
    for scope in {(r["scope"], r["scope_id"]) for r in series}:
        levels = []
        for point in sorted((r for r in series if (r["scope"], r["scope_id"]) == scope), key=lambda r: r["day"]):
            if point["level"] is None:
                levels.clear()
            else:
                levels.append(Decimal(point["level"]))
            for size in (5, 20):
                actual = point["ma" + str(size)]
                want = sum(levels[-size:]) / size if len(levels) >= size else None
                assert (None if actual is None else Decimal(actual)) == want
    return pack, rows


def check_public_preview():
    pack = read("public-preview")
    expected = read("public-preview-expected")
    assert set(pack) == {"schema", "data_kind", "data_label", "population_id", "population_name",
                         "evaluation_day", "classification_version", "rank_policy", "sectors",
                         "industries", "companies", "pending_reason_counts"}
    assert (pack["schema"], pack["data_kind"], pack["data_label"], pack["rank_policy"]) == (
        "screen-public-preview/1", "SYNTHETIC", "예시 자료", "official-ticker-key/1")
    assert pack["companies"]["columns"] == (
        "company_id display_name sector_id industry_id classification_status incorporation_code "
        "headquarters_code reporting_form q g v total official_rank_market official_rank_sector "
        "official_rank_industry country_tags_available official_tie_order").split() + FACTORS + ["qg_reference_total", "qg_reference_order"]
    sectors = {r["sector_id"] for r in records(pack["sectors"])}
    parents = {r["industry_id"]: r["sector_id"] for r in records(pack["industries"])}
    assert len(sectors) == 10 and len(parents) == 25 and sectors == set(parents.values())
    assert 1 in Counter(parents.values()).values()
    rows = records(pack["companies"])
    ids = {row["company_id"] for row in rows}
    assert len(rows) == len(ids) == 120 and ids == {f"example-{n:03}" for n in range(1, 121)}
    assert len({row["display_name"] for row in rows}) == 120
    for row in rows:
        sector, industry = row["sector_id"], row["industry_id"]
        assert row["display_name"].startswith("예시")
        assert sector is None or sector in sectors
        assert industry is None or (industry in parents and parents[industry] == sector)
        check_membership(row, parents)
        for field in ("total", "q", "g", "v", "qg_reference_total", *FACTORS):
            decimal_field(row[field])
        for field in ("official_rank_market", "official_rank_sector", "official_rank_industry", "qg_reference_order"):
            assert row[field] is None or type(row[field]) is int and row[field] > 0
        assert type(row["official_tie_order"]) is int
    assert {r["official_tie_order"] for r in rows} == set(range(1, 121))
    assert Counter(r["classification_status"] for r in rows) == {
        status: expected["classified" if status == "assigned" else status]
        for status in ("assigned", "sector_only", "unclassified", "conflict", "outside")}
    assert pack["population_name"] and pack["evaluation_day"]
    assert {r["name"] for r in records(pack["sectors"]) if r["sector_id"] == "TELECOMMUNICATIONS"} == {"통신서비스"}
    assert {r["reporting_form"] for r in rows} >= {None, "OTHER", "10-K", "20-F", "40-F"}
    for field, count in expected["valid_by_axis"].items():
        assert sum(r[field] is not None for r in rows) == count

    group_sizes = Counter(r["industry_id"] for r in rows if r["industry_id"] is not None)
    assert min(group_sizes.values()) < 10 and max(group_sizes.values()) >= 12

    # The opaque ordinal preserves official tie order for custom scores as well.
    def official_order(row):
        return -Decimal(row["total"]), row["official_tie_order"]

    for kind in ("market", "sector", "industry"):
        keys = {"*"} if kind == "market" else {r[kind + "_id"] for r in rows}
        for key in keys:
            peers = scoped(rows, (kind, key))
            eligible = [r for r in reversed(peers) if r["total"] is not None and key is not None]
            ranks = {r["company_id"]: n for n, r in enumerate(sorted(eligible, key=official_order), 1)}
            for r in peers:
                assert r["official_rank_" + kind] == ranks.get(r["company_id"])

    qg = sorted((r for r in rows if r["qg_reference_total"] is not None),
                key=lambda r: (-Decimal(r["qg_reference_total"]), r["official_tie_order"]))
    assert qg and [r["qg_reference_order"] for r in qg] == list(range(1, len(qg) + 1))
    assert all(r["total"] is None and r["official_rank_market"] is None for r in qg)
    for case in expected["pending"]:
        kind, key = case["scope"]
        if kind == "pending_sector":
            members = [r for r in rows if r["classification_status"] in ("unclassified", "conflict")]
            reasons = pack["pending_reason_counts"]["market"]
        else:
            members = [r for r in rows if r["classification_status"] == "sector_only" and r["sector_id"] == key]
            reasons = pack["pending_reason_counts"]["sectors"][key]
        assert [[r["company_id"], r["official_rank_market"], r["official_rank_sector"]]
                for r in members] == case["rows"]
        assert reasons == case["reasons"] and sum(reasons.values()) == len(members)
    assert expected["pending_policy"] == dict(mean=None, median=None, buckets=None, index=None,
                                               baseline_enabled=False, deciles_enabled=False,
                                               value_range_enabled=True, classification_enabled=True)
    by_id = {r["company_id"]: r for r in rows}
    filtered = expected["filtered"]
    matches = [r for r in scoped(rows, filtered["scope"])
               if r[filtered["metric"]] is not None and Decimal(filtered["minimum"]) <=
               Decimal(r[filtered["metric"]]) <= Decimal(filtered["maximum"])]
    assert [[r["company_id"], r["official_rank_market"], r["official_rank_industry"]]
            for r in matches] == filtered["rows"]
    tie = expected["custom_tie"]
    scores = dict(zip(tie["members"], map(Decimal, tie["custom_totals"]), strict=True))
    assert sorted(scores, key=lambda k: (-scores[k], by_id[k]["official_tie_order"])) == tie["expected_order"]
    for cid, rank in expected["tied_market_ranks"]:
        assert by_id[cid]["official_rank_market"] == rank
    for case in expected["stats"]:
        members = scoped(rows, case["scope"])
        values = ordered(members, case["metric"])
        assert (len(members), len(values)) == (case["members"], case["valid"])
        assert (median(v for v, _ in values) if values else None) == (
            Decimal(case["median"]) if case["median"] is not None else None)
        assert deciles(values) == case["buckets"]


def main():
    check_public_preview()
    expected = read("expected")
    packs = {name: check_pack(name) for name in ("operating", "candidate")}
    unavailable = expected["candidate_unavailable"]
    available = {name: packs[name][0] for name in unavailable["available"]}
    assert available.get(unavailable["selected"]) is unavailable["result"] is None
    ma = expected["group_ma"]
    for pack, _ in packs.values():
        points = [r for r in records(pack["group_index"]) if [r["scope"], r["scope_id"]] == ma["scope"]]
        last = max(points, key=lambda p: p["day"])
        assert [last["ma5"], last["ma20"]] == ma["tail"]
    for case in expected["cases"]:
        rows = scoped(packs[case["pack"]][1], case["scope"])
        values = ordered(rows, case["metric"])
        numbers = [value for value, _ in values]
        assert (len(rows), len(numbers)) == (case["members"], case["valid"]), case["case"]
        assert (str(sum(numbers)) if numbers else None) == case["sum"], case["case"]
        assert (str(median(numbers)) if numbers else None) == case["median"], case["case"]
        assert deciles(values) == case["buckets"], case["case"]
        assert ordered(list(reversed(rows)), case["metric"]) == values

    case = expected["filtered"]
    rows = scoped(packs[case["pack"]][1], case["scope"])
    values = ordered(rows, case["metric"])
    matching = sorted((row["private_rank_market"], row["company_id"]) for row in rows
                      if row[case["metric"]] is not None and Decimal(case["minimum"]) <= Decimal(row[case["metric"]]) <= Decimal(case["maximum"]))
    assert [[key, rank] for rank, key in matching] == case["rows"]
    assert (len(matching), len(values), len(rows)) == (case["matches"], case["evaluable"], case["members"])
    assert median(val for val, _ in values) == Decimal(case["median"])

    maps = {name: {r["company_id"]: r for r in rows} for name, (_, rows) in packs.items()}
    operating, candidate = packs["operating"][0], packs["candidate"][0]
    for field in ("generation_id", "evaluation_day", "classification_version", "country_dictionary_version"):
        assert operating[field] == candidate[field]
    switch = expected["switch"]
    for name in packs:
        row = maps[name][switch["company_id"]]
        assert {"total": row["total"], "rank": row["private_rank_market"]} == switch[name]
    assert maps["operating"].keys() <= maps["candidate"].keys()
    for key, row in maps["candidate"].items():
        assert row["is_operating"] is (key in maps["operating"])
        if row["is_operating"]:
            assert all(row[a] == maps["operating"][key][a] for a in PUBLIC_COLUMNS)
            if operating["score_reference_id"] == candidate["score_reference_id"]:
                assert all(row[a] == maps["operating"][key][a] for a in ("total", "q", "g", "v"))
    tie = expected["rank_tie"]
    assert [maps[tie["pack"]][key]["private_rank_market"] for key in tie["ids"]] == tie["market_ranks"]

    order_case = expected["official_order"]
    samples = records(order_case["input"])
    for sample_order in (samples, samples[::-1]):
        ranks = reference_ranks(sample_order)
        assert {r["rank_key"]: ranks.get(r["rank_key"]) for r in samples} == order_case["expected_by_key"]

    public = read("public-classification")
    assert set(public) == {"schema", "data_kind", "population_id", "evaluation_day", "classification_version",
                           "country_dictionary_version", "companies", "population_name", "population_version", "publication_id"}
    assert public["data_kind"] == "SYNTHETIC" and public["population_id"] == "operating"
    assert public["companies"]["columns"] == PUBLIC_COLUMNS
    for field in ("classification_version", "country_dictionary_version", "evaluation_day"):
        assert public[field] == packs["operating"][0][field]
    assert public["population_name"] == operating["population_name"] and public["population_version"] and public["publication_id"]
    assert records(public["companies"]) == [{k: row[k] for k in PUBLIC_COLUMNS} for row in packs["operating"][1]]
    examples = expected["missing_membership"]
    assert maps["operating"][examples["market_pending"]]["sector_id"] is None
    row = maps["operating"][examples["sector_pending"]]
    assert row["sector_id"] and row["industry_id"] is None
    dictionary = records(packs["operating"][0]["sector_dictionary"])
    assert next(r["industry_ids"] for r in dictionary if r["sector_id"] == examples["single_sector"]) == [examples["single_industry"]]
    print("PASS: 120 public preview companies, two population packs, public projection and all reference vectors")


if __name__ == "__main__":
    main()
