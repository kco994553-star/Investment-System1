"""Private runner adapter. The caller supplies receipt-verified SEC pairs for the pinned operating roster."""
import json
from collections import Counter
from datetime import timezone

from ..product import sec_valuation_inputs as valuation
from ..providers.sec_m1 import build_universe_input
from ..qgv import v2_factors, v2_scoring
from ..qgv.sec_m2 import _current_ambiguity
from ..universe import sec_qgv2
from .company_display import PUBLIC_TYPES, TYPE_VERSION, dcf_scenarios, public_display_types


def _counts(values):
    totals = Counter(values)
    return dict(matched=totals[True], unmatched=totals[False], unknown=totals[None])


def type_counts(records):
    published = public_display_types(records)['rows']
    return {name: _counts(row[name]['member'] for row in published.values()) for name in PUBLIC_TYPES}


def cyclical_rate_check(counts):
    matched = counts['matched']
    decided = matched + counts['unmatched']
    if not decided:
        status = 'NO_DECIDED_CASES'
    elif 100 * matched < 5 * decided:
        status = 'BELOW_5_PERCENT'
    elif 100 * matched > 30 * decided:
        status = 'ABOVE_30_PERCENT'
    else:
        status = 'IN_RANGE'
    return {**counts, 'decided': decided, 'rate_pct': 100 * matched / decided if decided else None,
            'status': status, 'notify_owner': status in ('BELOW_5_PERCENT', 'ABOVE_30_PERCENT')}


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
    counts = type_counts(records)
    return {'rows': len(records), 'type_version': TYPE_VERSION, 'types': counts,
            'cyclical_rate_check': cyclical_rate_check(counts['cyclical']),
            'dcf_reasons': dict(Counter(outcomes[cik] for cik in roster.values())),
            'value_status': 'PRIVATE_KIS_RECEIPT_REQUIRED'}
