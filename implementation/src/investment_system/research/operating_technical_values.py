"""Offline projection of dated private technical measures for the operating company table."""

from hashlib import sha256

from ._private_artifacts import digest
from .common_classification._core import day
from .exp_deciles import schedule, technical_measures as measures


UNITS = ('PERCENT', 'PERCENT', 'PERCENT', 'PERCENT_PER_DAY', 'USD_PER_TRADING_DAY')


def fixed_technical_values(roster, sources, *, roster_sha256):
    """Join the reviewed roster to canonical measures objects pinned by its bindings."""
    if digest(roster) != roster_sha256:
        raise ValueError('TECHNICAL_ROSTER_PIN')
    signal = roster['evaluation_day']
    session = day(signal)
    if session.isoformat() != signal or not schedule.is_session(session):
        raise ValueError('TECHNICAL_SESSION')
    rows, reason_rows = [], []
    companies, bound_series, consumed = set(), set(), set()
    for binding in roster['companies']:
        key, series, symbol = (binding[field] for field in ('company_id', 'series_id', 'symbol'))
        if not isinstance(key, str) or not key.strip() or key in companies:
            raise ValueError('TECHNICAL_COMPANY_BINDING')
        companies.add(key)
        pin = binding['measures_sha256']
        if series is not None:
            if not all(isinstance(v, str) and v.strip() for v in (series, symbol)) or series in bound_series:
                raise ValueError('TECHNICAL_SERIES_BINDING')
            bound_series.add(series)
        if pin is None:
            if series is None and symbol is not None:
                raise ValueError('TECHNICAL_SERIES_BINDING')
            reason = 'SERIES_UNBOUND' if series is None else 'MEASURES_UNAVAILABLE'
            rows.append([key] + [None] * len(UNITS))
            reason_rows.append([key] + [[reason] for _ in UNITS])
            continue
        document = sources.get(pin)
        if document is None or digest(document) != pin:
            raise ValueError('TECHNICAL_MEASURES_PIN')
        consumed.add(pin)
        if (not series or document['series_id'] != series or document['symbol'] != symbol
                or document['schema'] != 'kis-technical-measures/1' or document['publication_scope'] != 'OWNER_PRIVATE_ONLY'
                or document['signal_day'] != signal or document['evaluation_day'] != signal):
            raise ValueError('TECHNICAL_MEASURES_BINDING')
        basis = document['chart_basis']
        config, config_bytes = measures.settings_for_basis(basis)
        if (document['settings_version'] != config['settings_version']
                or document['settings_sha256'] != sha256(config_bytes).hexdigest()):
            raise ValueError('TECHNICAL_SETTINGS_MISMATCH')
        values, reasons = [key], [key]
        for metric_id, unit in zip(measures.METRIC_IDS, UNITS, strict=True):
            metric = document['metrics'][metric_id]
            value, missing = metric['value'], metric['null_reasons']
            if (metric['unit'] != unit or metric['window_end'] != signal or not isinstance(missing, list)
                    or not all(isinstance(reason, str) and reason for reason in missing)
                    or (value is None) != bool(missing)
                    or (value is None and metric.get('state') not in ('DIAGNOSTIC', 'NOT_COMPUTED'))):
                raise ValueError('TECHNICAL_METRIC_CONTRACT')
            if value is not None and (not isinstance(value, str) or measures.number(value) is None
                                      or document['data_asof'] != signal or metric['state'] != 'VALUE'):
                raise ValueError('TECHNICAL_METRIC_VALUE')
            values.append(value)
            reasons.append(list(missing))
        rows.append(values)
        reason_rows.append(reasons)
    if consumed != sources.keys():
        raise ValueError('TECHNICAL_EXTRA_SOURCE')
    return dict(publication_scope='OWNER_PRIVATE_ONLY', evaluation_day=signal,
                settings_policy='DC-58', roster_sha256=roster_sha256,
                columns=['company_id', *measures.METRIC_IDS], units=[None, *UNITS],
                rows=rows, null_reasons=reason_rows)
