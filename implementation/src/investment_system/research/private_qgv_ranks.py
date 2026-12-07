"""Opt-in offline kis-qgv/2 producer for an existing private common-score batch."""

from collections import Counter
from datetime import datetime
from math import isfinite

from ..qgv import qgv_official as official
from ..qgv import qgv2_inputs, v2_factors
from ._private_artifacts import digest
from .common_classification import intervals
from .common_classification._core import day
from .common_classification.subindustry_scope import valid_scope


def _finite(value):
    return type(value) in (int, float) and isfinite(value)


def _evaluation_bindings(classification, financial, basis_date):
    evaluation, review, basis = (day(value) for value in
                                 (classification['valuation_date'], classification['reviewed_on'], basis_date))
    if (classification['version'] != 'common-subindustry/3' or classification['grade'] != 'EVALUATED'
            or not evaluation <= review <= basis or evaluation.isoformat() != classification['valuation_date']
            or review.isoformat() != classification['reviewed_on'] or basis.isoformat() != basis_date):
        raise ValueError('PRIVATE_RANK_CLASSIFICATION_VERSION_OR_DATE')
    if evaluation != basis:
        return {}, False
    rows = classification['rows']
    bindings = {row['company_id']: row for row in rows}
    if len(bindings) != len(rows) or bindings.keys() != financial['records'].keys():
        raise ValueError('PRIVATE_RANK_CLASSIFICATION_POPULATION')
    for key, row in bindings.items():
        if financial['records'][key]['cik'] != row['issuer_id']:
            raise ValueError('PRIVATE_RANK_CLASSIFICATION_ISSUER')
        if row['status'] == 'PENDING_REVIEW' or not valid_scope(row, classification['groups']):
            raise ValueError('PRIVATE_RANK_CLASSIFICATION_SCOPE')
    return bindings, True


def ranked_reference(packet, financial, classification, *, packet_sha256, classification_sha256):
    """Return a separate private /2 packet. Input pins are hashes of canonical JSON."""
    if digest(packet) != packet_sha256 or digest(classification) != classification_sha256:
        raise ValueError('PRIVATE_RANK_INPUT_PIN_MISMATCH')
    if (packet['schema'] != 'kis-qgv/1' or packet['layer'] != 'OWNER_PRIVATE'
            or packet['total_policy'] != 'THREE_AXES_REQUIRED_PRIVATE_OUTPUT'
            or packet['official_publication_replaced'] is not False or packet['TARGET_modified'] is not False):
        raise ValueError('PRIVATE_MASKED_REFERENCE_REQUIRED')
    if (digest(financial) != packet['input_sha256'] or financial['as_of'] != packet['financial_input_as_of']
            or financial['calc_version'] != packet['calc_version'] or financial['calc_version'] != v2_factors.CALC_VERSION):
        raise ValueError('PRIVATE_RANK_FINANCIAL_INPUT_MISMATCH')
    population = sorted(financial['records'])
    if packet['population'] != population or packet['population_sha256'] != digest(population):
        raise ValueError('PRIVATE_RANK_POPULATION_MISMATCH')
    if classification['version'] == intervals.VERSION:
        issuers = {key: financial['records'][key]['cik'] for key in population}
        by_listing, missing_class = intervals.resolve(classification, issuers, packet['price_basis_date'], packet['calculated_at'])
        use_assignments = True
        classification_ref = {'version': intervals.VERSION, 'valuation_date': packet['price_basis_date']}
    else:
        by_listing, use_assignments = _evaluation_bindings(classification, financial, packet['price_basis_date'])
        missing_class = {listing: row['status'] for listing, row in by_listing.items() if row['status'] != 'ASSIGNED'}
        classification_ref = {k: classification[k] for k in ('version', 'grade', 'valuation_date', 'reviewed_on')}

    records = qgv2_inputs.from_published(financial, datetime.fromisoformat(packet['calculated_at']))['records']
    if set(records) != set(packet['rows']):
        raise ValueError('PRIVATE_RANK_ROW_SET_MISMATCH')
    ranking = {}
    for key, record in records.items():
        row = packet['rows'][key]
        if row['total'] is None and not (
                isinstance(row['total_reason'], str) and official._REASON.fullmatch(row['total_reason'])):
            raise ValueError('PRIVATE_RANK_INCOMPLETE_TOTAL')
        if row['total'] is not None and not (row['total_reason'] is None and _finite(row['total']) and all(
                _finite(row['axes'][axis]['score']) for axis in ('Q', 'G', 'V'))):
            raise ValueError('PRIVATE_RANK_INCOMPLETE_TOTAL')
        reason = 'CALC_VERSION_MISMATCH' if record.get('calc_version_mismatch') else row['total_reason']
        ranking[key] = dict(cik=record['cik'], state=record['state'], in_cross_section=record['in_cross_section'],
                            total=row['total'], total_reason=reason, axes=row['axes'],
                            rank=None, rank_row=None, qg_reference_order=None)
    official.assign_ranks(ranking)
    results = {key: dict(private_rank_market=row['rank'], private_rank_sector=None, private_rank_industry=None,
                         rank_key=key, rank_symbol=official._symbol(key), representative_key=row['rank_row'])
               for key, row in ranking.items()}
    for key, row in results.items():
        row['scope_rank_reason'] = (missing_class.get(official.listing_code(key)) if use_assignments
                                    else 'EVALUATION_ONLY_DATE_MISMATCH')
    # Filtering an already ordered representative population preserves every official tie break.
    ordered = sorted((row['rank'], key) for key, row in ranking.items() if row['rank'] is not None)
    # EVALUATED assignments are valid for their evaluation day only. Other dates
    # can still use the market rank, which does not depend on classification.
    sector_counts, industry_counts = Counter(), Counter()
    if use_assignments:
        for _, key in ordered:
            group = by_listing.get(official.listing_code(key))
            if group is None and classification['version'] == intervals.VERSION:
                continue
            if group is None or group['issuer_id'] != records[key]['cik']:
                raise ValueError('PRIVATE_RANK_REPRESENTATIVE_CLASSIFICATION')
            sector, industry = group['sector_id'], group['industry_id']
            if sector is not None:
                sector_counts[sector] += 1
                results[key]['private_rank_sector'] = sector_counts[sector]
            if industry is not None:
                industry_counts[industry] += 1
                results[key]['private_rank_industry'] = industry_counts[industry]

    return dict(packet, schema='kis-qgv/2', rank_policy='official-ticker-key/1',
                rank_reason=None, rank_source_sha256=packet_sha256,
                scope_rank_reason=None if use_assignments else 'EVALUATION_ONLY_DATE_MISMATCH',
                rank_classification=classification_ref | {'sha256': classification_sha256},
                rows={key: row | results[key] for key, row in packet['rows'].items()})
