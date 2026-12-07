"""Replay the December 7 aggregate comparison against the pinned public operating pack."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

from investment_system.research.company_display import public_display_types

PACK_SHA = '7db74a643b526a849265e1af3366deb1c5d5a70356cd09920c50270ee4c981f6'
ROSTER = Path(__file__).resolve().parents[1] / 'src/investment_system/universe/universe_codes_v1.json'


def classify(row, cyclical):
    if row['state'] != 'LIVE':
        return 'unclassified:' + row['state'], (), 'unknown', 'unknown'
    metrics = row['metrics']
    sales = metrics.get('revenue_cagr_3y')
    eps = metrics.get('eps_cagr_3y')
    if sales is None or cyclical is None:
        missing = [label for label, value in [('growth', sales), ('variation', cyclical)] if value is None]
        cell = 'unclassified:' + '+'.join(missing)
    else:
        growth = 'low' if sales < .05 else 'medium' if sales < .10 else 'high'
        cell = growth + '/' + ('cyclical' if cyclical else 'stable')

    tags = []
    if cyclical is True:
        tags.append('cyclical')
    if eps is not None and sales is not None and min(eps, sales) >= 0:
        if eps >= .20 and sales >= .10:
            tags.append('fast_grower')
        elif eps >= .10 and sales >= .05:
            tags.append('stalwart')
        elif eps < .10:
            tags.append('slow_grower')
    if sales is not None and (eps is None or eps < 0):
        tags.append('turnaround_review')
    if str(row.get('sic')) == '6798':
        tags.append('asset_review')
    roa = metrics.get('roa')
    if roa is not None:
        loss = 'yes' if roa < 0 else 'no'
    elif metrics.get('fcf_to_net_income') is not None:
        loss = 'no'  # Published only for a strictly positive net-income denominator.
    else:
        loss = 'unknown'
    return cell, tuple(sorted(tags)), loss, 'unknown'


def summarize(rows):
    cells, tags, multiplicity, losses, assets = (Counter() for _ in range(5))
    for cell, labels, loss, asset in rows:
        cells[cell] += 1
        tags.update(labels)
        multiplicity[len(labels)] += 1
        losses[loss] += 1
        assets[asset] += 1
    return dict(cells=cells, tags=tags, multiplicity=multiplicity, recent_loss=losses, asset_weight=assets)


def compare(path):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != PACK_SHA:
        raise ValueError('PACK_MISMATCH')
    records = json.loads(data)['records']
    roster = json.loads(ROSTER.read_text())
    if len(roster) != 504 or set(roster) != set(records) or len(records) != 504:
        raise ValueError('ROSTER_MISMATCH')
    flags = public_display_types(records)['rows']
    groups = defaultdict(set)
    results = []
    for code in roster:
        row = records[code]
        result = classify(row, flags[code]['cyclical']['member'])
        results.append(result)
        if not row.get('cik'):
            raise ValueError('ISSUER_MISSING')
        groups[row['cik']].add(result)
    if any(len(values) != 1 for values in groups.values()):
        raise ValueError('ISSUER_CLASS_CONFLICT')
    return {'securities': summarize(results), 'issuers': summarize(next(iter(v)) for v in groups.values())}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('pack', type=Path)
    print(json.dumps(compare(parser.parse_args().pack), indent=2))
