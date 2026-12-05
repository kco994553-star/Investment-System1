"""Count the effect of a proposed SEC reader on the private common 23.1 batch."""
from collections import defaultdict

from ..qgv.qgv_v2 import FACTORS
from ._private_artifacts import digest
from .private_kis_reference import official_reference
from .private_qgv_ranks import ranked_reference


def _inputs(row):
    # This percentile comes from the cross section after extraction.
    metrics = {k: v for k, v in row['metrics'].items() if k != 'revenue_volatility_5y_rank_pct'}
    return metrics, row['v_inputs_v2']


def _matched_population(before, after):
    if {k: v for k, v in before.items() if k not in ('records', 'target')} != {
            k: v for k, v in after.items() if k not in ('records', 'target')}:
        raise ValueError('READER_COMPARISON_BASIS')
    companies = defaultdict(list)
    changed = set()
    unresolved = 0
    universe = {r['cik'] for r in before['records'].values() if r['cik']}
    for group in ('records', 'target'):
        if before[group].keys() != after[group].keys():
            raise ValueError('READER_COMPARISON_POPULATION')
        for key, a in before[group].items():
            b = after[group][key]
            immutable = a.keys() | b.keys()
            immutable -= {'metrics', 'v_inputs_v2', 'axes', 'factors'}
            if any(k not in a or k not in b or a[k] != b[k] for k in immutable):
                raise ValueError('READER_COMPARISON_ROW_BASIS')
            different = _inputs(a) != _inputs(b)
            cik = a['cik']
            if different and (not cik or not a['source_sha256']['companyfacts']):
                raise ValueError('READER_COMPARISON_SOURCE_REQUIRED')
            if group == 'records' and not cik:
                unresolved += 1
            if cik in universe:
                companies[cik].append(key if group == 'records' else 'TARGET:' + key)
                if different:
                    changed.add(cik)
    return companies, changed, unresolved


def _counts(companies, changed, before, after):
    fields = ('Q', 'G', 'V', 'total')
    values = dict.fromkeys(fields, 0)
    factors = dict.fromkeys(FACTORS, 0)
    ranks = dict.fromkeys(('gained', 'lost', 'moved', 'unchanged_ranked', 'unchanged_unranked'), 0)
    coverage = dict.fromkeys(('factor_changed', 'factor_only', 'score_changed', 'rank_changed', 'rank_only', 'score_or_rank_changed',
                              'score_or_rank_changed_without_input_change'), 0)
    for cik, keys in companies.items():
        rows = [(before[k], after[k]) for k in keys]
        changed_factors = [factor for factor in FACTORS
                           if any(a['factors'][factor]['score'] != b['factors'][factor]['score'] for a, b in rows)]
        for factor in changed_factors:
            factors[factor] += 1
        changed_scores = {axis for axis in fields[:-1]
                          if any(a['axes'][axis]['score'] != b['axes'][axis]['score'] for a, b in rows)}
        if any(a['total'] != b['total'] for a, b in rows):
            changed_scores.add('total')
        for field in changed_scores:
            values[field] += 1
        old, new = ([packet[k]['private_rank_market'] for k in keys if packet[k]['private_rank_market'] is not None]
                    for packet in (before, after))
        if len(old) > 1 or len(new) > 1:
            raise ValueError('DUPLICATE_MARKET_REPRESENTATIVE')
        if old == new:
            transition = 'unchanged_ranked' if old else 'unchanged_unranked'
        elif not old:
            transition = 'gained'
        elif not new:
            transition = 'lost'
        else:
            transition = 'moved'
        ranks[transition] += 1
        affected = bool(changed_scores) or old != new
        coverage['factor_changed'] += bool(changed_factors)
        coverage['factor_only'] += bool(changed_factors) and not affected
        coverage['score_changed'] += bool(changed_scores)
        coverage['rank_changed'] += old != new
        coverage['rank_only'] += old != new and not changed_scores
        coverage['score_or_rank_changed'] += affected
        coverage['score_or_rank_changed_without_input_change'] += affected and cik not in changed
    return dict(issuers=len(companies), extracted_input_changed=len(companies.keys() & changed),
                factor_fields=factors, score_fields=values,
                market_rank=ranks, **coverage)


def _unranked_groups(cohort, companies, baseline, before, after, changed):
    """The caller freezes security keys from the original general-unranked investigation."""
    groups = {'v_only': {}, 'q_or_g_missing': {}}
    members = cohort['securities']
    if not isinstance(members, list) or not members or members != sorted(set(members)):
        raise ValueError('READER_COMPARISON_COHORT_MEMBERS')
    for key in members:
        record = baseline['records'].get(key)
        if not record or record['profile'] != 'GENERAL' or record['cik'] not in companies:
            raise ValueError('READER_COMPARISON_COHORT_IDENTITY')
        cik = record['cik']
        keys = companies[cik]
        if any(before[k]['private_rank_market'] is not None for k in keys):
            raise ValueError('READER_COMPARISON_COHORT_ALREADY_RANKED')
        missing = {axis for axis in ('Q', 'G', 'V') if before[key]['axes'][axis]['score'] is None}
        if not missing:
            raise ValueError('READER_COMPARISON_COHORT_AXES_COMPLETE')
        group = 'v_only' if missing == {'V'} else 'q_or_g_missing'
        groups[group][cik] = keys
    if groups['v_only'].keys() & groups['q_or_g_missing'].keys():
        raise ValueError('READER_COMPARISON_COHORT_SHARE_CLASS_CONFLICT')
    expected = cohort['expected_issuers']
    if (not isinstance(expected, dict) or expected.keys() != groups.keys()
            or any(type(expected[k]) is not int or expected[k] != len(groups[k]) for k in groups)):
        raise ValueError('READER_COMPARISON_COHORT_COUNT')
    return {name: _counts(subset, changed, before, after) for name, subset in groups.items()}


def reader_impact(baseline, shadow, contracts, links, classification, *, day, calculated_at,
                  baseline_sha256, shadow_sha256, baseline_packet_sha256, classification_sha256,
                  links_sha256, contract_hashes, monthends, monthends_sha256,
                  unranked_general=None, unranked_general_sha256=None):
    """Run both complete source-pinned universes with identical prices and V4 off.

    Pass the archived masked /1 digest for the baseline. Caller prepares the shadow
    with the candidate reader on the same retained SEC files and the original scorer.
    Only aggregate counts and evidence pins leave this function.
    """
    if digest(monthends) != monthends_sha256:
        raise ValueError('READER_COMPARISON_MONTHEND_PIN')
    companies, changed, unresolved = _matched_population(baseline, shadow)
    results = []
    for payload, pin in ((baseline, baseline_sha256), (shadow, shadow_sha256)):
        packet = official_reference(payload, contracts, links, day=day, calculated_at=calculated_at,
                                    expected_payload_hash=pin, expected_links_hash=links_sha256,
                                    expected_contract_hashes=contract_hashes, monthends=monthends)
        # Match the stored kis_stock_journal /1 view, including its omission of raw detail.
        del packet['private_raw_detail']
        packet['raw_detail_state'] = 'REBUILDABLE_NOT_IN_VIEW'
        packet_pin = digest(packet)
        if not results and packet_pin != baseline_packet_sha256:
            raise ValueError('READER_COMPARISON_ARCHIVED_BASELINE_MISMATCH')
        ranked = ranked_reference(packet, payload, classification, packet_sha256=packet_pin,
                                  classification_sha256=classification_sha256)
        results.append(ranked['rows'])
    comparison = _counts(companies, changed, *results)
    if unranked_general is not None or unranked_general_sha256 is not None:
        if (not isinstance(unranked_general, dict) or digest(unranked_general) != unranked_general_sha256
                or unranked_general['baseline_packet_sha256'] != baseline_packet_sha256):
            raise ValueError('READER_COMPARISON_COHORT_PIN')
        comparison['unranked_general_sha256'] = unranked_general_sha256
        comparison['unranked_general'] = _unranked_groups(unranked_general, companies, baseline, *results, changed)
    return dict(price_basis_date=day, calculated_at=calculated_at, calc_version=baseline['calc_version'],
                baseline_sha256=baseline_sha256, shadow_sha256=shadow_sha256,
                baseline_packet_sha256=baseline_packet_sha256, classification_sha256=classification_sha256,
                lookup_sha256=links_sha256, monthends_sha256=monthends_sha256, price_contract_set_sha256=digest(contract_hashes),
                universe_securities=len(baseline['records']), unresolved_securities=unresolved,
                **comparison)
