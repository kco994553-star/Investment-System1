"""Private runner adapter. The caller supplies receipt-verified SEC pairs for the pinned operating roster."""
import json
from collections import Counter
from datetime import timezone

from ..product import sec_valuation_inputs as valuation
from ..providers.sec_m1 import build_universe_input
from ..qgv import playbook, v2_factors, v2_scoring
from ..qgv.sec_m2 import _current_ambiguity
from ..universe import sec_qgv2
from .company_display import PUBLIC_TYPES, dcf_scenarios, public_display_types, type_inputs


def stricter_cyclical(code, row, config):
    """Counterfactual only: (cyclical industry OR semiconductor subgroup) AND high volatility."""
    if row['state'] not in ('LIVE', 'STALE'):
        return None
    metrics = type_inputs(code, row, config)
    group = playbook.sic_candidate(config, metrics['sic'])
    subgroup = metrics['sector_subgroup']
    if group == 'CYCLICAL' or subgroup in ('semiconductors', 'semi_equipment'):
        industry = True
    else:
        industry = False if group is not None and subgroup is not None else None
    rank = metrics['revenue_volatility_5y_rank_pct']
    high = None if rank is None else rank >= 0.7
    if industry is False or high is False:
        return False
    return True if industry is True and high is True else None


def _counts(values):
    totals = Counter(values)
    return dict(matched=totals[True], unmatched=totals[False], unknown=totals[None])


def type_counts(records):
    published = public_display_types(records)['rows']
    counts = {name: _counts(row[name]['member'] for row in published.values()) for name in PUBLIC_TYPES}
    current = counts['cyclical']
    if current['matched'] > current['unmatched']:
        cfg = playbook.load_config()
        counts['cyclical_and_proposal'] = _counts(stricter_cyclical(k, r, cfg) for k, r in records.items())
    return counts


def bulk_counts(roster, load_verified_pair, acquired_at, as_of):
    """504 code→CIK bindings at as_of. Loader returns two verified byte bodies, or None if missing.

    A caller must bind the roster, source manifest, readback and evaluation time in its receipt.
    Only aggregate counts leave the runner. No network, issuer output, price or private value judgement.
    """
    if len(roster) != 504 or acquired_at.utcoffset() is None or as_of.utcoffset() is None or acquired_at > as_of:
        raise ValueError('ROSTER_OR_CUTOFF_INVALID')
    issuer_rows = {}
    outcomes = {}
    for cik in set(roster.values()):
        pair = load_verified_pair(cik) if cik else None
        if pair is None:
            issuer_rows[cik] = sec_qgv2.empty_record(cik=cik)
            outcomes[cik] = 'BULK_PAIR_MISSING'
            continue
        facts, submissions = pair
        row = sec_qgv2.build_row(cik=cik, companyfacts_body=facts, submissions_body=submissions, acquired_at=acquired_at)
        issuer_rows[cik] = row
        if 'INVALID_INPUT' in row['reason_codes']:
            raise ValueError('BULK_PAIR_INVALID')
        facts_json = json.loads(facts)
        m1 = build_universe_input(cik, facts_json, json.loads(submissions), acquired_at, as_of)
        projected = valuation.project_row(m1, 'LIVE', row['source_sha256'],
                                          _current_ambiguity(m1) if m1['status'] == 'READY' else False,
                                          valuation.revenue_cagr_3y(facts_json, acquired_at.astimezone(timezone.utc).date()))
        scenarios = dcf_scenarios(projected, as_of.isoformat())['scenarios'].values()
        outcomes[cik] = ('POSITIVE_ALL_THREE' if all(s['margin_reason'] == 'PRIVATE_PRICE_PENDING' for s in scenarios)
                         else next(s['valuation_reasons'][0] if s['valuation_reasons'] else s['margin_reason']
                                   for s in scenarios if s['margin_reason'] != 'PRIVATE_PRICE_PENDING'))
    records = {code: dict(issuer_rows[cik], metrics=dict(issuer_rows[cik]['metrics'])) for code, cik in roster.items()}
    ranks = v2_scoring.volatility_rank_rows(records, calc_version=v2_factors.CALC_VERSION)
    for key, row in records.items():
        row['metrics']['revenue_volatility_5y_rank_pct'] = ranks['universe', key]
    return {'rows': len(records), 'types': type_counts(records),
            'dcf_reasons': dict(Counter(outcomes[cik] for cik in roster.values())),
            'value_status': 'PRIVATE_KIS_RECEIPT_REQUIRED'}
