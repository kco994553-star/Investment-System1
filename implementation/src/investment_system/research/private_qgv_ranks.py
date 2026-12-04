"""Opt-in offline kis-qgv/2 producer for an existing private common-score batch."""

from collections import Counter
from datetime import datetime
from math import isfinite

from ..qgv import qgv_official as official
from ..qgv import qgv2_inputs, v2_factors
from ._private_artifacts import digest
from .common_classification import intervals


def _finite(value):
    return type(value) in (int, float) and isfinite(value)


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
        if (classification['version'] != 'common-subindustry/3' or classification['grade'] != 'EVALUATED'
                or max(classification['valuation_date'], classification['reviewed_on']) > packet['price_basis_date']):
            raise ValueError('PRIVATE_RANK_CLASSIFICATION_VERSION_OR_DATE')
        by_listing = {r['company_id']: r for r in classification['rows']}
        if len(by_listing) != len(classification['rows']) or set(by_listing) != set(population):
            raise ValueError('PRIVATE_RANK_CLASSIFICATION_POPULATION')
        for key, row in by_listing.items():
            if financial['records'][key]['cik'] != row['issuer_id']:
                raise ValueError('PRIVATE_RANK_CLASSIFICATION_ISSUER')
            sector, industry = row['sector_id'], row['industry_id']
            if not ((row['status'] == 'ASSIGNED' and sector and industry in classification['groups'])
                    or (row['status'] == 'UNKNOWN' and industry is None)
                    or (row['status'] in ('NOT_APPLICABLE', 'CONFLICT') and sector is None and industry is None)):
                raise ValueError('PRIVATE_RANK_CLASSIFICATION_SCOPE')
        use_assignments = classification['valuation_date'] == packet['price_basis_date']
        classification_ref = {k: classification[k] for k in ('version', 'grade', 'valuation_date', 'reviewed_on')}

    records = qgv2_inputs.from_published(financial, datetime.fromisoformat(packet['calculated_at']))['records']
    if set(records) != set(packet['rows']):
        raise ValueError('PRIVATE_RANK_ROW_SET_MISMATCH')
    ranking = {}
    for key, record in records.items():
        row = packet['rows'][key]
        if row['total'] is not None and not (_finite(row['total']) and all(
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
    if classification['version'] == intervals.VERSION:
        for key, row in results.items():
            row['scope_rank_reason'] = missing_class.get(official.listing_code(key))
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
                industry_counts[sector, industry] += 1
                results[key]['private_rank_industry'] = industry_counts[sector, industry]

    return dict(packet, schema='kis-qgv/2', rank_policy='official-ticker-key/1',
                rank_reason=None, rank_source_sha256=packet_sha256,
                scope_rank_reason=None if use_assignments else 'EVALUATION_ONLY_DATE_MISMATCH',
                rank_classification=classification_ref | {'sha256': classification_sha256},
                rows={key: row | results[key] for key, row in packet['rows'].items()})
