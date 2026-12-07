"""Price-free classification input from an already retained SEC companyfacts record."""
from datetime import date

from .v2_factors import ANNUAL_DAYS, _Facts, _taxonomy_and_currency


def _cik(value):
    digits = str(value)
    if digits.isascii() and digits.isdigit() and len(digits) <= 10 and int(digits) > 0:
        return digits.zfill(10)
    return None


def annual_income_sign(companyfacts, *, expected_cik, fiscal_year_end, cutoff):
    """Use the operating row's fiscal year and the SEC filing cutoff; return only sign and dates."""
    if type(cutoff) is not date or type(fiscal_year_end) is not date or fiscal_year_end > cutoff:
        raise ValueError('INVALID_ASSESSMENT_DATE')
    cell = dict(fiscal_year_end=fiscal_year_end.isoformat(), filed_on=None, sign=None, reason=None)
    issuer = _cik(expected_cik)
    if issuer is None or not isinstance(companyfacts, dict) or issuer != _cik(companyfacts.get('cik')):
        return dict(cell, reason='ISSUER_UNCONFIRMED')
    taxonomy, currency = _taxonomy_and_currency(companyfacts, cutoff)
    if taxonomy is None:
        return dict(cell, reason='ANNUAL_SOURCE_UNAVAILABLE')
    facts = _Facts(companyfacts, taxonomy, currency, cutoff)
    for table, sources in zip(facts.items['net_income'], facts.sources['net_income']):
        periods = [(start, end) for start, end in table if start is not None and end == fiscal_year_end
                   and ANNUAL_DAYS[0] <= (end - start).days <= ANNUAL_DAYS[1]]
        if len(periods) > 1:
            return dict(cell, reason='ANNUAL_PERIOD_AMBIGUOUS')
        if periods:
            period = periods[0]
            value = table[period]
            sign = 'NEGATIVE' if value < 0 else 'POSITIVE' if value > 0 else 'ZERO'
            return dict(cell, filed_on=sources[period][1].isoformat(), sign=sign)
    return dict(cell, reason='ANNUAL_NET_INCOME_MISSING')
