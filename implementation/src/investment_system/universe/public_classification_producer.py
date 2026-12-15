"""Draft producer for the public operating classification file (screen-public-classification/1).

Pure and offline: the caller hands in the frozen operating roster for one as-of day together with its
pinned SHA-256 and row count, the confirmed listing-to-issuer linkage, the dated classification
decisions and the review triggers known to the batch. Only ``OPERATING_CONFIRMATION`` decisions are
projected (``common_classification.intervals``, #651 / #729); every other review kind, including the
evaluation-only assignment of an earlier day, is left out and counted in the receipt, so nothing is
carried forward from it.

Public row semantics (one row per roster company, the official count is never reduced):

* no operating confirmation valid at the as-of time, or a review gap after a roster change or a new
  annual filing -> ``classification_status`` null, sector and sub-industry null;
* confirmed but unresolved (``UNKNOWN`` / ``PENDING_REVIEW``) -> ``unclassified``, or ``sector_only``
  when only the parent sector was confirmed;
* delisting confirmed as of the day (``NOT_APPLICABLE``) -> ``outside``;
* ``CONFLICT`` -> ``conflict``; ``ASSIGNED`` -> ``assigned``.

Only result columns are published: no evidence, review reasons, receipts, links, prices or scores.
The producer builds no file on disk and publishes nothing; guard listing is a separate approval.
"""
from collections import Counter
from datetime import timedelta, timezone
import re

from ..research._private_artifacts import digest, json_bytes
from ..research.common_classification import intervals
from ..research.common_classification._core import day, timestamp
from ..research.common_classification.subindustry import load_dictionary
from ..research.common_classification.subindustry_scope import PARENT_SECTOR
from ..research.sector_qgv_registry import SECTORS

SCHEMA = 'screen-public-classification/1'
CLASSIFICATION_VERSION = 'common-subindustry/3'
COUNTRY_VERSION = 'edgar-countries/2'
POPULATION_ID = 'operating'
DATA_KINDS = ('SYNTHETIC', 'OPERATING')
OPERATING_REVIEW = 'OPERATING_CONFIRMATION'
TOP_LEVEL = ('schema', 'data_kind', 'population_id', 'evaluation_day', 'classification_version',
             'country_dictionary_version', 'companies', 'population_name', 'population_version', 'publication_id')
COLUMNS = ('company_id', 'sector_id', 'industry_id', 'classification_status', 'incorporation_code',
           'headquarters_code', 'reporting_form', 'country_tags_available')
STATUSES = ('assigned', 'sector_only', 'unclassified', 'conflict', 'outside')
REPORTING_FORMS = ('10-K', '20-F', '40-F', 'OTHER')
ROSTER_KEYS = ('population_id', 'evaluation_day', 'rows')
ROSTER_FIELDS = ('company_id', 'issuer_id', 'reporting_form')
LINK_FIELDS = ('company_id', 'issuer_id', 'linked_at')
TRIGGER_FIELDS = ('company_id', 'kind', 'available_at')
TRIGGER_KINDS = ('ROSTER_CHANGE', 'ANNUAL_FILING')
_STATUS = {'ASSIGNED': 'assigned', 'CONFLICT': 'conflict', 'NOT_APPLICABLE': 'outside',
           'UNKNOWN': 'unclassified', 'PENDING_REVIEW': 'unclassified'}
_COUNTRY = re.compile(r'[A-Z]{2}')
_HASH = re.compile(r'[0-9a-f]{64}')


def require(ok, code):
    if not ok:
        raise ValueError('PUBLIC_CLASSIFICATION_' + code)


def _text(value):
    return isinstance(value, str) and value.strip() == value and bool(value)


def _day(value, code):
    try:
        parsed = day(value)
    except (TypeError, ValueError):
        raise ValueError('PUBLIC_CLASSIFICATION_' + code) from None
    require(parsed.isoformat() == value, code)
    return parsed


def _moment(value, code):
    try:
        return timestamp(value).astimezone(timezone.utc)
    except (AttributeError, TypeError, ValueError):
        raise ValueError('PUBLIC_CLASSIFICATION_' + code) from None


def dictionary_parents():
    """The fixed public contract: 10 sectors and the 25 sub-industries of common-subindustry/3."""
    source = load_dictionary()
    parents = {row['id']: row['parent_sector'] for row in source['industries']}
    require(source['version'] == CLASSIFICATION_VERSION and len(source['industries']) == len(parents) == 25,
            'DICTIONARY_VERSION')
    require(parents == PARENT_SECTOR and len(SECTORS) == 10 and set(parents.values()) == set(SECTORS),
            'DICTIONARY_CHANGED')
    return dict(parents)


def roster_digest(roster):
    return digest(roster)


def _roster(roster, roster_sha256, expected_rows, evaluation_day):
    require(isinstance(roster, dict) and tuple(sorted(roster)) == tuple(sorted(ROSTER_KEYS)), 'ROSTER_SHAPE')
    require(roster['population_id'] == POPULATION_ID and roster['evaluation_day'] == evaluation_day, 'ROSTER_DAY')
    require(isinstance(roster_sha256, str) and _HASH.fullmatch(roster_sha256) is not None, 'ROSTER_PIN')
    require(roster_digest(roster) == roster_sha256, 'ROSTER_HASH')
    rows = roster['rows']
    require(type(expected_rows) is int and expected_rows > 0, 'ROSTER_COUNT_PIN')
    require(isinstance(rows, list) and len(rows) == expected_rows, 'ROSTER_COUNT')
    out = {}
    for row in rows:
        require(isinstance(row, dict) and set(row) == set(ROSTER_FIELDS), 'ROSTER_FIELDS')
        require(_text(row['company_id']) and _text(row['issuer_id']), 'ROSTER_IDENTITY')
        require(row['reporting_form'] is None or row['reporting_form'] in REPORTING_FORMS, 'REPORTING_FORM')
        require(row['company_id'] not in out, 'ROSTER_DUPLICATE')
        out[row['company_id']] = row
    return out


def _linkage(linkage, roster, cutoff):
    require(isinstance(linkage, list), 'LINKAGE_SHAPE')
    seen = {}
    for row in linkage:
        require(isinstance(row, dict) and set(row) == set(LINK_FIELDS), 'LINKAGE_FIELDS')
        require(row['company_id'] not in seen, 'LINKAGE_DUPLICATE')
        require(_moment(row['linked_at'], 'LINKAGE_TIME') <= cutoff, 'LINKAGE_NOT_YET_CONFIRMED')
        seen[row['company_id']] = row['issuer_id']
    require(seen.keys() == roster.keys(), 'LINKAGE_ROSTER')
    require(all(seen[key] == roster[key]['issuer_id'] for key in roster), 'LINKAGE_ISSUER')
    return seen


def _review_gaps(triggers, roster, cutoff, evaluation):
    """Latest roster change or new annual filing per company, known by the cutoff and on or before the day."""
    require(isinstance(triggers, list), 'TRIGGER_SHAPE')
    latest = {}
    for row in triggers:
        require(isinstance(row, dict) and set(row) == set(TRIGGER_FIELDS) and row['kind'] in TRIGGER_KINDS,
                'TRIGGER_FIELDS')
        require(row['company_id'] in roster, 'TRIGGER_ROSTER')
        at = _moment(row['available_at'], 'TRIGGER_TIME')
        if at <= cutoff and at.date() <= evaluation:
            latest[row['company_id']] = max(at, latest.get(row['company_id'], at))
    return latest


def _row(key, entry, roster_row):
    if entry is None:
        return [key, None, None, None, None, None, None, False]
    sector, industry = entry['sector_id'], entry['industry_id']
    status = _STATUS[entry['status']]
    if status == 'unclassified' and sector is not None:
        status = 'sector_only'
    return [key, sector, industry, status, entry['incorporation_country'], entry['headquarters_country'],
            roster_row['reporting_form'], True]


def build(roster, *, roster_sha256, expected_rows, linkage, confirmations, review_triggers, evaluation_day,
          knowledge_as_of, now, publication_id, population_name, population_version, data_kind='SYNTHETIC'):
    """Return (public document, private receipt). Raises on any input that is not the pinned roster."""
    parents = dictionary_parents()
    require(data_kind in DATA_KINDS, 'DATA_KIND')
    require(all(_text(v) for v in (publication_id, population_name, population_version)), 'PUBLICATION_IDENTITY')
    evaluation = _day(evaluation_day, 'EVALUATION_DAY')
    cutoff, clock = _moment(knowledge_as_of, 'CUTOFF'), _moment(now, 'NOW')
    require(cutoff <= clock, 'FUTURE_CUTOFF')
    require(evaluation <= cutoff.date() < evaluation + timedelta(days=2), 'CUTOFF_DAY')
    members = _roster(roster, roster_sha256, expected_rows, evaluation_day)
    issuers = _linkage(linkage, members, cutoff)
    require(isinstance(confirmations, list) and all(isinstance(r, dict) for r in confirmations), 'DECISIONS')
    operating = [r for r in confirmations if r.get('review_kind') == OPERATING_REVIEW]
    history = intervals.public_history(operating, list(parents), now=clock.isoformat())
    selected, missing = intervals.resolve(history, issuers, evaluation_day, cutoff.isoformat(), now=clock.isoformat())
    gaps = _review_gaps(review_triggers, members, cutoff, evaluation)
    reasons = Counter()
    rows = []
    for key in sorted(members):
        entry = selected[key]
        if entry is not None and key in gaps and gaps[key] > _moment(entry['confirmed_at'], 'CONFIRMED_AT'):
            entry, missing[key] = None, 'REVIEW_GAP'
        if entry is None:
            reasons[missing[key]] += 1
        rows.append(_row(key, entry, members[key]))
    document = {'schema': SCHEMA, 'data_kind': data_kind, 'population_id': POPULATION_ID,
                'evaluation_day': evaluation_day, 'classification_version': CLASSIFICATION_VERSION,
                'country_dictionary_version': COUNTRY_VERSION, 'population_name': population_name,
                'population_version': population_version, 'publication_id': publication_id,
                'companies': {'columns': list(COLUMNS), 'rows': rows}}
    validate(document)
    receipt = {'schema': SCHEMA + '#receipt', 'evaluation_day': evaluation_day,
               'knowledge_as_of': cutoff.isoformat().replace('+00:00', 'Z'),
               'roster_sha256': roster_sha256, 'roster_rows': len(members), 'linkage_sha256': digest(linkage),
               'classification_schema': intervals.VERSION, 'classification_sha256': digest(history),
               'operating_decisions': len(operating), 'excluded_decisions': len(confirmations) - len(operating),
               'status_counts': dict(sorted(Counter(str(r[3]) for r in rows).items())),
               'null_reason_counts': dict(sorted(reasons.items())), 'document_sha256': digest(document)}
    return document, receipt


def validate(document):
    """Strict reader-side check of one public document; returns it unchanged."""
    parents = dictionary_parents()
    require(isinstance(document, dict) and set(document) == set(TOP_LEVEL), 'TOP_LEVEL')
    require(document['schema'] == SCHEMA and document['data_kind'] in DATA_KINDS
            and document['population_id'] == POPULATION_ID, 'SCHEMA')
    require(document['classification_version'] == CLASSIFICATION_VERSION
            and document['country_dictionary_version'] == COUNTRY_VERSION, 'VERSION')
    _day(document['evaluation_day'], 'EVALUATION_DAY')
    require(all(_text(document[k]) for k in ('population_name', 'population_version', 'publication_id')),
            'PUBLICATION_IDENTITY')
    table = document['companies']
    require(isinstance(table, dict) and set(table) == {'columns', 'rows'} and table['columns'] == list(COLUMNS),
            'COLUMNS')
    require(isinstance(table['rows'], list) and table['rows'], 'ROWS')
    previous = None
    for raw in table['rows']:
        require(isinstance(raw, list) and len(raw) == len(COLUMNS), 'ROW_LENGTH')
        row = dict(zip(COLUMNS, raw))
        require(_text(row['company_id']) and (previous is None or previous < row['company_id']), 'ROW_ORDER')
        previous = row['company_id']
        status, sector, industry = row['classification_status'], row['sector_id'], row['industry_id']
        require(sector is None or sector in SECTORS, 'UNKNOWN_SECTOR')
        require(industry is None or industry in parents, 'UNKNOWN_INDUSTRY')
        if status == 'assigned':
            require(industry is not None and parents[industry] == sector, 'SCOPE')
        elif status == 'sector_only':
            require(sector is not None and industry is None, 'SCOPE')
        else:
            require(status is None or status in STATUSES, 'STATUS')
            require(sector is None and industry is None, 'SCOPE')
        require(type(row['country_tags_available']) is bool, 'COUNTRY_FLAG')
        for field in ('incorporation_code', 'headquarters_code'):
            require(row[field] is None or (isinstance(row[field], str) and _COUNTRY.fullmatch(row[field])),
                    'COUNTRY_CODE')
        require(row['reporting_form'] is None or row['reporting_form'] in REPORTING_FORMS, 'REPORTING_FORM')
        if status is None or not row['country_tags_available']:
            require(row['country_tags_available'] is (status is not None)
                    and all(row[k] is None for k in ('incorporation_code', 'headquarters_code', 'reporting_form')),
                    'NULL_ROW')
    return document


def encode(document):
    """Deterministic UTF-8 bytes: canonical JSON (sorted keys, no spaces) and one trailing newline."""
    return json_bytes(validate(document))
