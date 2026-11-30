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


def check_pack(name):
    pack = read(name)
    assert pack["schema"] == "screen-population-pack/1" and pack["data_kind"] == "SYNTHETIC"
    assert pack["population_id"] == name and pack["population_name"] and pack["evaluation_day"]
    rows = records(pack["companies"])
    ids = {row["company_id"] for row in rows}
    assert len(rows) == len(ids)
    assert all(row["company_id"].startswith("EX-") and row["display_name"].startswith("예시기업 ") for row in rows)
    for kind in ("market", "sector", "industry"):
        for row in rows:
            key = "*" if kind == "market" else row[kind + "_id"]
            rank = row["private_rank_" + kind]
            if key is None or row["total"] is None:
                assert rank is None
            else:
                assert all(row[axis] is not None for axis in ("q", "g", "v"))
                peers = ordered(scoped(rows, [kind, key]), "total")
                assert rank == 1 + sum(val > Decimal(row["total"]) for val, _ in peers)
    series = records(pack["group_index"])
    assert len(series) == len({(p["scope"], p["scope_id"], p["day"]) for p in series})
    for point in series:
        assert point["base_day"] <= point["day"] <= pack["evaluation_day"]
        if point["scope"] == "pending_sector":
            members = [r for r in rows if r["classification_status"] == "unclassified"]
        elif point["scope"] == "pending_industry":
            members = [r for r in rows if r["sector_id"] == point["scope_id"] and r["industry_id"] is None]
        else:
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
