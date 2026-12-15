"""Fixed dictionary files: common-subindustry/3 and edgar-countries/2."""
import csv
import json
from pathlib import Path

_HERE = Path(__file__).parent


def load_dictionary():
    return json.loads((_HERE / "subindustries_v3.json").read_bytes())


def edgar_country_rows():
    """Rows of edgar-countries/2 (edgar_code, country_code, country_name_ko, ...) as read from the CSV."""
    with (_HERE / "edgar_countries_v2.csv").open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))
