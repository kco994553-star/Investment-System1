"""Measure a proposed compact display file with only deterministic synthetic values."""
import gzip
import hashlib
import json
import statistics

import pytest

from investment_system.qgv.v2_factors import EXTRA_METRIC_KEYS, METRIC_KEYS


KEYS = sorted(METRIC_KEYS + EXTRA_METRIC_KEYS)


def sample(company, metric, salt):
    data = f'{company}:{metric}:{salt}'.encode()
    return int.from_bytes(hashlib.sha256(data).digest()[:4], 'big')


def synthetic_row(company, sparse):
    values, scores, reasons = [], [], []
    for column, key in enumerate(KEYS):
        present = not sparse or sample(company, column, 0) % 16632 < 10460
        value, score = None, None
        if present and key == 'ebit_estimated_fiscal_years':
            value = [2022, 2024]
        elif present:
            value = round((sample(company, column, 1) % 20000001 - 10000000) / 10000, 4)
            score = round((sample(company, column, 2) % 10001) / 100, 2)
        values.append(value)
        scores.append(score)
        reasons.append(0 if present else 1)
    return [f'EXAMPLE:{company:04}', company % 10, company % 25, values, scores, reasons]


def summaries(rows):
    result = []
    for column in range(len(KEYS)):
        values = [row[3][column] for row in rows if type(row[3][column]) in (int, float)]
        if len(values) < 5:
            result.append([len(values), None, None])
        else:
            result.append([len(values), round(statistics.mean(values), 4), round(statistics.median(values), 4)])
    return result


@pytest.mark.parametrize(('sparse', 'expected'), [(True, (294615, 103297)), (False, (326411, 129939))])
def test_qgv_display_size_estimate(sparse, expected):
    rows = [synthetic_row(i, sparse) for i in range(504)]
    groups = [rows]
    groups.extend([r for r in rows if r[1] == sector] for sector in range(10))
    groups.extend([r for r in rows if r[2] == industry] for industry in range(25))
    document = {'keys': KEYS, 'reason_codes': ['OK', 'INPUT_MISSING'], 'rows': rows,
                'groups': [summaries(group) for group in groups]}
    body = json.dumps(document, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
    sizes = len(body), len(gzip.compress(body, compresslevel=9, mtime=0))
    print('504 synthetic raw/gzip bytes:', sizes)
    # gzip output can vary across compatible zlib encoders; the uncompressed contract size is exact.
    assert sizes[0] == expected[0]
    assert abs(sizes[1] - expected[1]) <= 1024
