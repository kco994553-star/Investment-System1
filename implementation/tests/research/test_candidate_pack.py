"""Synthetic collection-switch cases using the existing screen v4 pack vectors."""
import gzip
from hashlib import sha256
import json
from pathlib import Path

import pytest

from investment_system.research.candidate_pack import MAX_BYTES, digest, reconcile_candidate_pack


EXAMPLES = Path(__file__).resolve().parents[2] / 'docs/research/screen_phase0/examples'


def fixture():
    return tuple(json.loads((EXAMPLES / (n + '.json')).read_bytes()) for n in ('operating', 'candidate'))


def asset(pack):
    return gzip.compress(json.dumps(pack, ensure_ascii=False).encode(), mtime=0)


def ref(pack):
    table = pack['companies']
    ids = sorted(row[table['columns'].index('company_id')] for row in table['rows'])
    return {'sha256': sha256(asset(pack)).hexdigest(), 'company_ids_sha256': digest(ids)}


def check(op, candidate, **pins):
    return reconcile_candidate_pack(asset(op), asset(candidate), operating_reference=ref(op),
                                    candidate_reference=ref(candidate) | pins)


def test_existing_vectors_with_population_specific_ranks():
    op, candidate = fixture()
    result = check(op, candidate)
    assert result['same_score_reference'] and result['candidate_only'] == 2
    assert result['operating']['companies'] == 10 and result['candidate']['companies'] == 12
    assert result['candidate']['json_bytes'] == len(gzip.decompress(asset(candidate)))
    assert result['candidate']['stored_bytes'] == len(asset(candidate))
    for field in ('q', 'g', 'v', 'total'):
        idx = candidate['companies']['columns'].index(field)
        for group, member in [('operating_overlap', True), ('candidate_only', False)]:
            flag = candidate['companies']['columns'].index('is_operating')
            expected = sum(row[idx] is not None and row[flag] is member for row in candidate['companies']['rows'])
            assert result['candidate_valid_scores'][group][field] == expected


@pytest.mark.parametrize('pin', ['sha256', 'company_ids_sha256'])
def test_reject_wrong_asset_or_external_roster(pin):
    with pytest.raises(ValueError, match='PIN|ROSTER'):
        check(*fixture(), **{pin: '0' * 64})


def test_candidate_truncation_and_incorrect_membership():
    op, candidate = fixture()
    original = ref(candidate)['company_ids_sha256']
    table = candidate['companies']
    marker = table['columns'].index('is_operating')
    table['rows'].pop(next(i for i, r in enumerate(table['rows']) if not r[marker]))
    with pytest.raises(ValueError, match='FROZEN_ROSTER'):
        check(op, candidate, company_ids_sha256=original)
    table['rows'][0][marker] = not table['rows'][0][marker]
    with pytest.raises(ValueError, match='OPERATING_FLAG'):
        check(op, candidate)


def test_shared_score_comparison_distinguishes_null_zero_and_reference_change():
    op, candidate = fixture()
    table = candidate['companies']
    row = next(r for r in table['rows'] if r[table['columns'].index('is_operating')]
               and r[table['columns'].index('total')] is not None)
    idx = table['columns'].index('total')
    row[idx] += '.000' if '.' not in row[idx] else '0'
    assert check(op, candidate)['same_score_reference']
    row[idx] = None
    with pytest.raises(ValueError, match='SHARED_SCORE'):
        check(op, candidate)
    candidate['score_reference_id'] += '-different'
    assert not check(op, candidate)['same_score_reference']
    row[idx] = '0'
    counts = check(op, candidate)['candidate_valid_scores']['operating_overlap']
    row[idx] = None
    assert check(op, candidate)['candidate_valid_scores']['operating_overlap']['total'] == counts['total'] - 1


def test_json_limit_even_when_gzip_is_small_and_at_the_boundary():
    op, candidate = fixture()
    raw = json.dumps(candidate).encode()
    def run(size):
        compressed = gzip.compress(raw.ljust(size), mtime=0)
        pin = ref(candidate) | {'sha256': sha256(compressed).hexdigest()}
        return reconcile_candidate_pack(asset(op), compressed, operating_reference=ref(op), candidate_reference=pin)
    assert run(MAX_BYTES)['candidate']['json_bytes'] == MAX_BYTES
    with pytest.raises(ValueError, match='JSON_SIZE'):
        run(MAX_BYTES + 1)


def test_missing_candidate_scores_stay_out_of_candidate_only_coverage():
    op, candidate = fixture()
    table = candidate['companies']
    for row in table['rows']:
        if not row[table['columns'].index('is_operating')]:
            for field in ('q', 'g', 'v', 'total'):
                row[table['columns'].index(field)] = None
    counts = check(op, candidate)['candidate_valid_scores']
    assert counts['candidate_only'] == dict(q=0, g=0, v=0, total=0)
    assert counts['operating_overlap'] == dict(q=9, g=9, v=9, total=9)


@pytest.mark.parametrize('field', ['evaluation_day', 'generation_id', 'classification_version'])
def test_different_basis_is_not_comparable(field):
    op, candidate = fixture()
    candidate[field] = 'different'
    with pytest.raises(ValueError, match='COMPARISON_BASIS'):
        check(op, candidate)
