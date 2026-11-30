"""Verify the synthetic screen contract vectors. Uses the standard library only."""
import gzip
import json
from decimal import Decimal
from pathlib import Path
from statistics import median

EXAMPLES = Path(__file__).resolve().parent / "examples"
LIMIT = 1_800_000
PUBLIC_COLUMNS = (
    "company_id sector_id industry_id classification_status incorporation_code "
    "headquarters_code reporting_form"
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
        members = scoped(rows, [point["scope"], point["scope_id"]])
        assert point["member_count"] == len(members)
        if point["day"] == point["base_day"]:
            assert point["level"] == "100" and point["daily_return_pct"] is None
        else:
            assert 0 <= point["up_count"] <= point["evaluable_count"] <= len(members)
    return pack, rows


def main():
    expected = read("expected")
    packs = {name: check_pack(name) for name in ("operating", "candidate")}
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
                      if row[case["metric"]] is not None and Decimal(row[case["metric"]]) >= Decimal(case["minimum"]))
    assert [[key, rank] for rank, key in matching] == case["rows"]
    assert (len(matching), len(values), len(rows)) == (case["matches"], case["evaluable"], case["members"])
    assert median(val for val, _ in values) == Decimal(case["median"])

    maps = {name: {r["company_id"]: r for r in rows} for name, (_, rows) in packs.items()}
    switch = expected["switch"]
    for name in packs:
        row = maps[name][switch["company_id"]]
        assert {"total": row["total"], "rank": row["private_rank_market"]} == switch[name]
    assert maps["operating"].keys() <= maps["candidate"].keys()
    for key, row in maps["candidate"].items():
        assert row["is_operating"] is (key in maps["operating"])
        if row["is_operating"]:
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
                           "country_dictionary_version", "companies"}
    assert public["data_kind"] == "SYNTHETIC" and public["population_id"] == "operating"
    assert public["companies"]["columns"] == PUBLIC_COLUMNS
    for field in ("classification_version", "country_dictionary_version", "evaluation_day"):
        assert public[field] == packs["operating"][0][field]
    assert records(public["companies"]) == [{k: row[k] for k in PUBLIC_COLUMNS} for row in packs["operating"][1]]
    examples = expected["missing_membership"]
    assert maps["operating"][examples["market_pending"]]["sector_id"] is None
    row = maps["operating"][examples["sector_pending"]]
    assert row["sector_id"] and row["industry_id"] is None
    dictionary = records(packs["operating"][0]["sector_dictionary"])
    assert next(r["industry_ids"] for r in dictionary if r["sector_id"] == examples["single_sector"]) == [examples["single_industry"]]
    print("PASS: two population packs, public projection and all reference vectors")


if __name__ == "__main__":
    main()
