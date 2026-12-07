"""Price-free classification input from an already retained SEC companyfacts record."""
from datetime import date

from .v2_factors import ANNUAL_DAYS, ANNUAL_FORMS, CONCEPTS, YEAR_TOLERANCE_DAYS, _day, _finite


def _cik(value):
    digits = str(value)
    if digits.isascii() and digits.isdigit() and len(digits) <= 10 and int(digits) > 0:
        return digits.zfill(10)
    return None


def _annual_rows(units, cutoff):
    for currency, rows in units.items():
        if not (isinstance(currency, str) and len(currency) == 3 and currency.isascii()
                and currency.isalpha() and currency.isupper() and isinstance(rows, list)):
            continue
        for row in rows:
            if not isinstance(row, dict) or row.get('form') not in ANNUAL_FORMS or not _finite(row.get('val')):
                continue
            start, end, filed = (_day(row.get(key)) for key in ('start', 'end', 'filed'))
            if start and end and filed and end <= filed <= cutoff and ANNUAL_DAYS[0] <= (end-start).days <= ANNUAL_DAYS[1]:
                yield currency, start, end, filed, row['val']


def annual_income_sign(companyfacts, *, expected_cik, fiscal_year_end, cutoff):
    """Select only the requested year, and resolve revisions before taking the sign."""
    cell = dict(fiscal_year_end=fiscal_year_end.isoformat() if type(fiscal_year_end) is date else None,
                filed_on=None, sign=None, reason=None)
    if type(cutoff) is not date or type(fiscal_year_end) is not date or fiscal_year_end > cutoff:
        return dict(cell, reason='INVALID_ASSESSMENT_DATE')
    issuer = _cik(expected_cik)
    if issuer is None or not isinstance(companyfacts, dict) or issuer != _cik(companyfacts.get('cik')):
        return dict(cell, reason='ISSUER_UNCONFIRMED')
    facts = companyfacts.get('facts')
    near_end = False
    for taxonomy in ('us-gaap', 'ifrs-full'):
        group = facts.get(taxonomy) if isinstance(facts, dict) else None
        if not isinstance(group, dict):
            continue
        for concept in CONCEPTS[taxonomy]['net_income']:
            node = group.get(concept)
            units = node.get('units') if isinstance(node, dict) else None
            if not isinstance(units, dict):
                continue
            hits = []
            for currency, start, end, filed, value in _annual_rows(units, cutoff):
                if end == fiscal_year_end:
                    hits.append((currency, start, filed, value))
                elif abs((end - fiscal_year_end).days) <= YEAR_TOLERANCE_DAYS:
                    near_end = True
            if not hits:
                continue
            latest = max(filed for _, _, filed, _ in hits)
            current = [(currency, start, value) for currency, start, filed, value in hits if filed == latest]
            if len({start for _, start, _ in current}) != 1:
                return dict(cell, reason='ANNUAL_PERIOD_AMBIGUOUS')
            latest_rows = [(currency, value) for currency, _, value in current]
            if len(set(latest_rows)) != len({currency for currency, _ in latest_rows}):
                return dict(cell, reason='ANNUAL_VALUE_CONFLICT')
            signs = {'NEGATIVE' if value < 0 else 'POSITIVE' if value > 0 else 'ZERO' for _, value in latest_rows}
            if len(signs) != 1:
                return dict(cell, reason='ANNUAL_VALUE_CONFLICT')
            return dict(cell, filed_on=latest.isoformat(), sign=signs.pop())
    return dict(cell, reason='FISCAL_YEAR_END_MISMATCH' if near_end else 'ANNUAL_NET_INCOME_MISSING')
