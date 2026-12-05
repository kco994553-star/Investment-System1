"""Offline cross-population reconciliation for the two prepared screen pack assets."""

from datetime import date
from decimal import Decimal
import gzip
from hashlib import sha256
from io import BytesIO
import re

from ..product.public_engine_screens import parse_json
from ._private_artifacts import MAX_BYTES, digest

SCORES = ('q', 'g', 'v', 'total')
CLASSIFICATION = ('sector_id', 'industry_id', 'classification_status', 'incorporation_code',
                  'headquarters_code', 'reporting_form', 'country_tags_available')


def _score(value):
    if value is None:
        return None
    if not isinstance(value, str) or not re.fullmatch(r'-?[0-9]+(?:\.[0-9]+)?', value):
        raise ValueError('PACK_SCORE_FORMAT')
    return Decimal(value)


def _read(asset, population, reference):
    if not 0 < len(asset) <= MAX_BYTES or sha256(asset).hexdigest() != reference['sha256']:
        raise ValueError('PACK_ASSET_SIZE_OR_PIN')
    raw = asset
    if asset.startswith(b'\x1f\x8b'):
        with gzip.GzipFile(fileobj=BytesIO(asset)) as stream:
            raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError('PACK_JSON_SIZE')
    pack = parse_json(raw.decode('utf-8'))
    schemas = ('screen-population-pack/1', 'screen-population-pack/2') if population == 'operating' else ('screen-population-pack/1',)
    if pack['schema'] not in schemas or pack['population_id'] != population:
        raise ValueError('PACK_POPULATION')
    cols = pack['companies']['columns']
    if (not isinstance(cols, list) or any(not isinstance(col, str) for col in cols)
            or len(set(cols)) != len(cols) or not {'company_id', 'is_operating', *SCORES, *CLASSIFICATION} <= set(cols)):
        raise ValueError('PACK_COMPANY_COLUMNS')
    rows = {}
    for values in pack['companies']['rows']:
        if not isinstance(values, list) or len(values) != len(cols):
            raise ValueError('PACK_COMPANY_ROW')
        row = dict(zip(cols, values))
        key = row['company_id']
        if not isinstance(key, str) or not key or key in rows or type(row['is_operating']) is not bool:
            raise ValueError('PACK_COMPANY_ID_OR_MEMBERSHIP')
        if type(row['country_tags_available']) is not bool:
            raise ValueError('PACK_COUNTRY_TAG_STATE')
        for field in SCORES:
            row[field] = _score(row[field])
        if row['total'] is not None and any(row[field] is None for field in ('q', 'g', 'v')):
            raise ValueError('PACK_PARTIAL_TOTAL')
        rows[key] = row
    if not rows or digest(sorted(rows)) != reference['company_ids_sha256']:
        raise ValueError('PACK_FROZEN_ROSTER')
    sizes = dict(stored_bytes=len(asset), json_bytes=len(raw), companies=len(rows))
    return pack, rows, sizes


def reconcile_candidate_pack(operating_asset, candidate_asset, *, operating_reference, candidate_reference):
    """Compare delivery bytes with independently frozen asset and representative roster pins.

    The input must be two prepared packs. Never derives a candidate population or its scores
    from the operating pack. The receipt is aggregate-only and does not measure Worker CPU.
    """
    op, operating, op_sizes = _read(operating_asset, 'operating', operating_reference)
    cand, candidate, cand_sizes = _read(candidate_asset, 'candidate', candidate_reference)
    for key in ('generation_id', 'evaluation_day', 'data_kind', 'classification_version', 'country_dictionary_version'):
        if not isinstance(op[key], str) or not op[key] or op[key] != cand[key]:
            raise ValueError('PACK_COMPARISON_BASIS')
    if date.fromisoformat(op['evaluation_day']).isoformat() != op['evaluation_day']:
        raise ValueError('PACK_EVALUATION_DAY')
    if not all(isinstance(p['score_reference_id'], str) and p['score_reference_id'] for p in (op, cand)):
        raise ValueError('PACK_SCORE_REFERENCE')
    if not operating.keys() <= candidate.keys() or not all(r['is_operating'] for r in operating.values()):
        raise ValueError('PACK_OPERATING_ROSTER')
    same_reference = op['score_reference_id'] == cand['score_reference_id']
    coverage = {group: dict.fromkeys(SCORES, 0) for group in ('operating_overlap', 'candidate_only')}
    for key, row in candidate.items():
        member = key in operating
        if row['is_operating'] != member:
            raise ValueError('PACK_OPERATING_FLAG')
        if member:
            other = operating[key]
            if any(row[f] != other[f] for f in CLASSIFICATION):
                raise ValueError('PACK_CLASSIFICATION_MISMATCH')
            if same_reference and any(row[f] != other[f] for f in SCORES):
                raise ValueError('PACK_SHARED_SCORE_MISMATCH')
        counts = coverage['operating_overlap' if member else 'candidate_only']
        for field in SCORES:
            counts[field] += row[field] is not None
    return dict(operating=op_sizes, candidate=cand_sizes, candidate_only=len(candidate) - len(operating),
                same_score_reference=same_reference, candidate_valid_scores=coverage,
                operating_sha256=operating_reference['sha256'], candidate_sha256=candidate_reference['sha256'],
                operating_roster_sha256=operating_reference['company_ids_sha256'],
                candidate_roster_sha256=candidate_reference['company_ids_sha256'])
