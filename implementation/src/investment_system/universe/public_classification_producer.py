"""Draft producer for the public operating classification file (screen-public-classification/1).

Pure and offline: the caller hands in the frozen operating roster for one evaluation day together with
its pinned SHA-256 and row count, the confirmed listing-to-issuer linkage, the dated classification
decisions, the review triggers and the collected country tags known to the batch, plus the evaluation
day and the data as-of time explicitly. The run clock (``now``) only rejects a future as-of time; it
never changes the output, so a late replay over the same fixed inputs and times is byte-identical.

Only ``OPERATING_CONFIRMATION`` decisions are projected (``classification.intervals``, #651 /
#729) at the evaluation day and the as-of time. Known evaluation-only records are left out and counted
in the receipt; a missing or unknown ``review_kind`` is an input error.

Public row semantics (one row per roster company, the official count is never reduced). The
classification columns, the country columns and the reporting form each follow their own evidence:

* classification: no operating confirmation valid at the time, a different issuer, or a review gap
  (a roster change or new annual filing that the confirmation's receipt does not pin) ->
  ``classification_status``, sector and sub-industry null, the reason kept in the receipt only;
  ``ASSIGNED`` -> ``assigned``; ``UNKNOWN`` with a confirmed parent sector -> ``sector_only``;
  ``UNKNOWN`` / ``PENDING_REVIEW`` without one -> ``unclassified``; ``CONFLICT`` -> ``conflict``;
  an evidenced ``NOT_APPLICABLE`` operating decision (listing ended as of the day) -> ``outside``.
  Absence from a roster is never read as a delisting.
* country: ``country_tags_available`` is true only when a country record for the linked issuer applies
  on the evaluation day and was observed by the as-of time; observed but unknown (source code without
  a country, or an unresolved same-day conflict) keeps it true with null codes; otherwise false with
  null codes. Independent of the sector review.
* reporting form: taken from the frozen roster row (null when the roster does not know it).

Review coverage: the selected operating confirmation must pin the full set of triggers that apply to
the row (no inheritance from an earlier confirmation in this version), either by listing every
``trigger_id`` in ``covered_trigger_ids`` or by ``covered_triggers_sha256`` exactly equal to
``trigger_set_digest`` of that set (the empty set included: it accepts only its own exact hash). Both
forms are held to the same member checks: a pinned trigger must belong to the confirmation's company and
must have been available to its evidence (``COVERED_TRIGGER_AFTER_EVIDENCE`` otherwise). A hash that
does not match leaves the row a gap (``REVIEW_GAP_SET_UNVERIFIED``) and the receipt records the failed
set verification and the number of unresolved triggers, since a hash cannot name the missing member.
Timestamps only prove that a trigger was available; two triggers at the same instant with only one
pinned leave a gap.

Country records follow the sec-issuer-sic/2 extraction rows (``cik``, raw ``incorporation_code`` and
``business_address_code``, ``observed_at``, ``source_member``, ``source_sha256``; no validity days). The
raw codes are looked up in edgar-countries/2. A record applies from its observation day; an earlier
start needs an explicit ``date_evidence`` (``valid_from``, ``valid_to``, ``source_sha256``,
``available_at``), used only when that evidence is known by the as-of time. Classification validity
never implies country validity. Among the records that apply on the evaluation day and were observed by
the as-of time, the latest start wins; conflicting values with the same start are chosen only when the
other records are named by ``supersedes_sha256`` (explicit correction), otherwise the row is unresolved
and no code is published. ``supersedes_sha256`` must name the ``source_sha256`` of an earlier observed
record of the same issuer in the same input. Identity and linkage are checked first: a record whose
``cik`` is not a roster issuer is counted (``country_records_outside_roster``) before its codes, times or
evidence are read; the same identity errors on a roster issuer's record stop the build. A record observed after the evaluation day without date evidence is not used
for the past row, even in a late replay.

Only result columns are published: no evidence, review reasons, receipts, links, prices or scores.
The producer builds no file on disk and publishes nothing; real assignment and posting need approval.
"""
from collections import Counter
import hashlib
from datetime import timezone

from ..classification import intervals
from ..classification._core import day, digest, json_bytes, timestamp
from ..classification.dictionary import edgar_country_rows, load_dictionary
from ..classification.sectors import SECTOR_IDS as SECTORS
from ..classification.subindustry_scope import PARENT_SECTOR

SCHEMA = 'screen-public-classification/1'
CLASSIFICATION_VERSION = 'common-subindustry/3'
COUNTRY_VERSION = 'edgar-countries/2'
POPULATION_ID = 'operating'
DATA_KINDS = ('SYNTHETIC', 'OPERATING')
OPERATING_REVIEW = 'OPERATING_CONFIRMATION'
EVALUATION_ONLY_REVIEWS = ('EVALUATION_ONLY',)
TOP_LEVEL = ('schema', 'data_kind', 'population_id', 'evaluation_day', 'classification_version',
             'country_dictionary_version', 'companies', 'population_name', 'population_version', 'publication_id')
COLUMNS = ('company_id', 'sector_id', 'industry_id', 'classification_status', 'incorporation_code',
           'headquarters_code', 'reporting_form', 'country_tags_available')
STATUSES = ('assigned', 'sector_only', 'unclassified', 'conflict', 'outside')
REPORTING_FORMS = ('10-K', '20-F', '40-F', 'OTHER')
ROSTER_KEYS = ('population_id', 'evaluation_day', 'rows')
ROSTER_FIELDS = ('company_id', 'issuer_id', 'reporting_form')
LINK_FIELDS = ('company_id', 'issuer_id', 'linked_at')
TRIGGER_FIELDS = ('trigger_id', 'company_id', 'kind', 'available_at')
TRIGGER_KINDS = ('ROSTER_CHANGE', 'ANNUAL_FILING')
# sec-issuer-sic/2 row fields (providers/sec_issuer_sic.py FIELDS): required here, and the rest of that row allowed.
COUNTRY_FIELDS = ('cik', 'incorporation_code', 'business_address_code', 'observed_at', 'source_member',
                  'source_sha256')
COUNTRY_PASSTHROUGH = ('issuer_name', 'sic', 'sic_raw', 'sic_description', 'listings', 'recent_reporting_form',
                       'source_url')
COUNTRY_OPTIONAL = ('date_evidence', 'supersedes_sha256')
DATE_EVIDENCE_FIELDS = ('valid_from', 'valid_to', 'source_sha256', 'available_at')
COVERAGE_IDS = 'covered_trigger_ids'
COVERAGE_HASH = 'covered_triggers_sha256'
_STATUS = {'ASSIGNED': 'assigned', 'CONFLICT': 'conflict', 'NOT_APPLICABLE': 'outside',
           'UNKNOWN': 'unclassified', 'PENDING_REVIEW': 'unclassified'}
_HASH_CHARS = frozenset('0123456789abcdef')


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


def _iso(moment):
    return moment.isoformat().replace('+00:00', 'Z')


def _set_digest(rows):
    """Order-independent hash of a list of JSON records."""
    return digest(sorted(rows, key=json_bytes))


def dictionary_parents():
    """The fixed public contract: 10 sectors and the 25 sub-industries of common-subindustry/3."""
    source = load_dictionary()
    parents = {row['id']: row['parent_sector'] for row in source['industries']}
    require(source['version'] == CLASSIFICATION_VERSION and len(source['industries']) == len(parents) == 25,
            'DICTIONARY_VERSION')
    require(parents == PARENT_SECTOR and len(SECTORS) == 10 and set(parents.values()) == set(SECTORS),
            'DICTIONARY_CHANGED')
    return dict(parents)


def country_codes():
    """ISO codes of edgar-countries/2 (the public country dictionary)."""
    return frozenset(r['country_code'] for r in edgar_country_rows() if r['country_code'])


def edgar_country_map():
    """Raw EDGAR code -> ISO code (None for a source code without a country) of edgar-countries/2."""
    return {r['edgar_code']: r['country_code'] or None for r in edgar_country_rows()}


def roster_digest(roster):
    """Full roster document hash: covers ids, issuer linkage, reporting form and row order."""
    return digest(roster)


def company_ids_digest(company_ids):
    """The existing pin convention: SHA-256 of the sorted company id list."""
    return digest(sorted(company_ids))


def _roster(roster, roster_sha256, expected_rows, evaluation_day):
    require(isinstance(roster, dict) and tuple(sorted(roster)) == tuple(sorted(ROSTER_KEYS)), 'ROSTER_SHAPE')
    require(roster['population_id'] == POPULATION_ID and roster['evaluation_day'] == evaluation_day, 'ROSTER_DAY')
    require(isinstance(roster_sha256, str) and len(roster_sha256) == 64 and set(roster_sha256) <= _HASH_CHARS,
            'ROSTER_PIN')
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


def _linkage(linkage, roster, as_of):
    """Every roster listing linked to exactly its roster issuer by the as-of time, or the build stops."""
    require(isinstance(linkage, list), 'LINKAGE_SHAPE')
    seen = {}
    for row in linkage:
        require(isinstance(row, dict) and set(row) == set(LINK_FIELDS), 'LINKAGE_FIELDS')
        require(_text(row['company_id']) and _text(row['issuer_id']), 'LINKAGE_IDENTITY')
        require(row['company_id'] not in seen, 'LINKAGE_DUPLICATE')
        require(_moment(row['linked_at'], 'LINKAGE_TIME') <= as_of, 'LINKAGE_NOT_YET_CONFIRMED')
        seen[row['company_id']] = row['issuer_id']
    require(seen.keys() == roster.keys(), 'LINKAGE_ROSTER')
    require(all(seen[key] == roster[key]['issuer_id'] for key in roster), 'LINKAGE_ISSUER')
    return seen


def _is_hash(value):
    return isinstance(value, str) and len(value) == 64 and set(value) <= _HASH_CHARS


def _normal_trigger(row):
    return {'trigger_id': row['trigger_id'], 'company_id': row['company_id'], 'kind': row['kind'],
            'available_at': _iso(_moment(row['available_at'], 'TRIGGER_TIME'))}


def trigger_set_digest(triggers):
    """Order-independent hash of a normalized trigger set (ids, company, kind, UTC availability time)."""
    return _set_digest([_normal_trigger(row) for row in triggers])


def _decisions(confirmations):
    """Split by review kind: operating records are projected, known evaluation-only ones are counted.

    Only ``EVALUATION_ONLY`` is a known exclusion; any other kind, or none, is an input error."""
    require(isinstance(confirmations, list) and all(isinstance(r, dict) for r in confirmations), 'DECISIONS')
    operating, excluded = [], Counter()
    for row in confirmations:
        kind = row.get('review_kind')
        require(kind == OPERATING_REVIEW or kind in EVALUATION_ONLY_REVIEWS, 'REVIEW_KIND')
        if kind == OPERATING_REVIEW:
            operating.append(row)
        else:
            excluded[kind] += 1
    evidence = {}
    for row in operating:
        key = (row.get('company_id'), row.get('issuer_id'), row.get('confirmed_at'))
        require(key not in evidence, 'DECISION_DUPLICATE')
        evidence[key] = row
    return operating, excluded, evidence


def _review_triggers(triggers, roster, as_of, now, evaluation):
    """All triggers by id, and per company those available by the as-of time and on or before the day."""
    require(isinstance(triggers, list), 'TRIGGER_SHAPE')
    by_id, applicable = {}, {}
    for row in triggers:
        require(isinstance(row, dict) and set(row) == set(TRIGGER_FIELDS) and row['kind'] in TRIGGER_KINDS,
                'TRIGGER_FIELDS')
        require(_text(row['trigger_id']), 'TRIGGER_ID')
        require(row['trigger_id'] not in by_id, 'TRIGGER_DUPLICATE')
        require(row['company_id'] in roster, 'TRIGGER_ROSTER')
        at = _moment(row['available_at'], 'TRIGGER_TIME')
        require(at <= now, 'FUTURE_TRIGGER')
        by_id[row['trigger_id']] = (at, row)
        if at <= as_of and at.date() <= evaluation:
            applicable.setdefault(row['company_id'], []).append(row)
    return by_id, applicable


def _hashed_sets(triggers_by_id, applicable):
    """Trigger sets a hash pin can be resolved to: per company, its applicable set and all its triggers.

    The empty set is not listed: it has no member to check, and matching is done on the exact hash."""
    by_company = {}
    for _, trigger in triggers_by_id.values():
        by_company.setdefault(trigger['company_id'], []).append(trigger)
    sets = {}
    for group in (applicable, by_company):
        for rows in group.values():
            if rows:
                sets.setdefault(trigger_set_digest(rows), [r['trigger_id'] for r in rows])
    return sets


def _coverage_pins(operating, triggers_by_id, applicable):
    """Each operating confirmation pins the triggers it reviewed: ids, or the hash of the trigger set.

    Both forms pass the same member checks: once a hash resolves to a known trigger set, every member is
    checked like a listed id (company key, availability to the evidence)."""
    sets = _hashed_sets(triggers_by_id, applicable)
    for row in operating:
        has_ids, has_hash = COVERAGE_IDS in row, COVERAGE_HASH in row
        require(has_ids != has_hash, 'COVERED_TRIGGERS')
        if has_hash:
            require(_is_hash(row[COVERAGE_HASH]), 'COVERED_TRIGGERS')
            ids = sets.get(row[COVERAGE_HASH], [])
        else:
            ids = row[COVERAGE_IDS]
            require(isinstance(ids, list) and all(_text(i) for i in ids) and len(set(ids)) == len(ids),
                    'COVERED_TRIGGERS')
        evidence_at = _moment(row.get('evidence_available_at'), 'EVIDENCE_TIME')
        for trigger_id in ids:
            require(trigger_id in triggers_by_id, 'COVERED_TRIGGER_UNKNOWN')
            at, trigger = triggers_by_id[trigger_id]
            require(trigger['company_id'] == row.get('company_id'), 'COVERED_TRIGGER_COMPANY')
            # A receipt cannot claim a trigger that was not yet available to its evidence.
            require(at <= evidence_at, 'COVERED_TRIGGER_AFTER_EVIDENCE')


def _review_coverage(key, confirmation, pending):
    """(gap reason or None, private coverage record) for the selected confirmation of one row."""
    applicable = sorted(pending, key=lambda r: r['trigger_id'])
    ids = [r['trigger_id'] for r in applicable]
    record = {'company_id': key, 'confirmed_at': _iso(_moment(confirmation['confirmed_at'], 'EVIDENCE_TIME')),
              'applicable_trigger_ids': ids, 'applicable_triggers_sha256': trigger_set_digest(applicable)}
    if COVERAGE_HASH in confirmation:
        # Exact hash or nothing, whatever the size of the set (the empty set included). A mismatch cannot
        # name the missing member: the receipt keeps the failed verification and the unresolved count.
        verified = confirmation[COVERAGE_HASH] == record['applicable_triggers_sha256']
        record['coverage_mode'] = 'sha256'
        record[COVERAGE_HASH] = confirmation[COVERAGE_HASH]
        record['set_verified'] = verified
        record['unresolved_trigger_count'] = 0 if verified else len(applicable)
        return (None if verified else 'REVIEW_GAP_SET_UNVERIFIED'), record
    else:
        pinned = set(confirmation[COVERAGE_IDS])
        record['coverage_mode'] = 'ids'
        record[COVERAGE_IDS] = sorted(pinned)
        uncovered = [r for r in applicable if r['trigger_id'] not in pinned]
    record['uncovered_trigger_ids'] = [r['trigger_id'] for r in uncovered]
    if not uncovered:
        return None, record
    latest = max(uncovered, key=lambda r: (_moment(r['available_at'], 'TRIGGER_TIME'), r['kind'], r['trigger_id']))
    return 'REVIEW_GAP_' + latest['kind'], record


def _date_evidence(value, now):
    """(start day, end day or None, available time) of an explicit date evidence, or None."""
    if value is None:
        return None
    require(isinstance(value, dict) and set(value) == set(DATE_EVIDENCE_FIELDS), 'COUNTRY_DATE_EVIDENCE')
    require(_is_hash(value['source_sha256']), 'COUNTRY_DATE_EVIDENCE')
    start = _day(value['valid_from'], 'COUNTRY_VALIDITY')
    end = None if value['valid_to'] is None else _day(value['valid_to'], 'COUNTRY_VALIDITY')
    require(end is None or start < end, 'COUNTRY_VALIDITY')
    at = _moment(value['available_at'], 'COUNTRY_TIME')
    require(at <= now, 'FUTURE_COUNTRY')
    return start, end, at


def _pick_country(candidates):
    """The latest-start record; a same-start conflict only through explicit supersede evidence."""
    start = max(c[0] for c in candidates)
    tied = [c for c in candidates if c[0] == start]
    if len({c[2] for c in tied}) > 1:
        superseded = {c[3]['supersedes_sha256'] for c in tied if c[3].get('supersedes_sha256')}
        tied = [c for c in tied if c[3]['source_sha256'] not in superseded]
        if not tied or len({c[2] for c in tied}) > 1:
            return None
    return max(tied, key=lambda c: c[1])[2]


def _country_tags(tags, roster, evaluation, as_of, now, mapping):
    """Per issuer, the country codes that apply on the evaluation day and are known by the as-of time.

    Returns ({issuer: (incorporation, headquarters) or None when unresolved}, issuers with known records
    none of which applies on the day, records for issuers outside the roster)."""
    require(isinstance(tags, list), 'COUNTRY_SHAPE')
    issuers = {row['issuer_id'] for row in roster.values()}
    allowed = set(COUNTRY_FIELDS) | set(COUNTRY_PASSTHROUGH) | set(COUNTRY_OPTIONAL)
    candidates, seen, known, outside, sources = {}, set(), set(), 0, {}
    for row in tags:
        # Identity and linkage first: the record shape, its issuer key and its source. A record whose
        # issuer is not a roster issuer is then only counted, before any of its values is read, so an
        # unmapped or malformed value outside the roster never stops the build.
        require(isinstance(row, dict) and set(COUNTRY_FIELDS) <= set(row) <= allowed, 'COUNTRY_FIELDS')
        cik = row['cik']
        require(_text(cik) and _text(row['source_member']) and _is_hash(row['source_sha256']), 'COUNTRY_SOURCE')
        if cik not in issuers:
            outside += 1
            continue
        supersedes = row.get('supersedes_sha256')
        require(supersedes is None or (_is_hash(supersedes) and supersedes != row['source_sha256']),
                'COUNTRY_SUPERSEDES')
        codes = []
        for field in ('incorporation_code', 'business_address_code'):
            require(row[field] is None or row[field] in mapping, 'COUNTRY_CODE')
            codes.append(None if row[field] is None else mapping[row[field]])
        at = _moment(row['observed_at'], 'COUNTRY_TIME')
        require(at <= now, 'FUTURE_COUNTRY')
        dated = _date_evidence(row.get('date_evidence'), now)
        require((cik, at) not in seen, 'COUNTRY_DUPLICATE')
        seen.add((cik, at))
        sources.setdefault(cik, []).append((at, row))
        if at > as_of:
            continue
        known.add(cik)
        # Without date evidence known by the as-of time, a record applies only from its observation day.
        start, end = (dated[0], dated[1]) if dated is not None and dated[2] <= as_of else (at.date(), None)
        if start > evaluation or (end is not None and evaluation >= end):
            continue
        candidates.setdefault(cik, []).append((start, at, tuple(codes), row))
    # A correction names an identifiable earlier source of the same issuer among the records handed in.
    for cik, records in sources.items():
        for at, row in records:
            target = row.get('supersedes_sha256')
            require(target is None or any(r['source_sha256'] == target and t < at for t, r in records),
                    'COUNTRY_SUPERSEDES')
    picked = {cik: _pick_country(rows) for cik, rows in candidates.items()}
    return picked, known - picked.keys(), outside


def _row(key, entry, roster_row, tag, has_tag):
    sector = industry = status = None
    if entry is not None:
        sector, industry, status = entry['sector_id'], entry['industry_id'], _STATUS[entry['status']]
        if status == 'unclassified' and sector is not None:
            status = 'sector_only'
    incorporation, headquarters = tag or (None, None)
    return [key, sector, industry, status, incorporation, headquarters, roster_row['reporting_form'], has_tag]


def build(roster, *, roster_sha256, expected_rows, linkage, confirmations, review_triggers, country_tags,
          evaluation_day, data_as_of, now, publication_id, population_name, population_version,
          data_kind='SYNTHETIC'):
    """Return (public document, private receipt). Raises on any input that is not the pinned roster."""
    parents = dictionary_parents()
    require(data_kind in DATA_KINDS, 'DATA_KIND')
    require(all(_text(v) for v in (publication_id, population_name, population_version)), 'PUBLICATION_IDENTITY')
    evaluation = _day(evaluation_day, 'EVALUATION_DAY')
    as_of, clock = _moment(data_as_of, 'AS_OF'), _moment(now, 'NOW')
    require(as_of <= clock, 'FUTURE_AS_OF')
    require(evaluation <= as_of.date(), 'AS_OF_BEFORE_DAY')
    members = _roster(roster, roster_sha256, expected_rows, evaluation_day)
    issuers = _linkage(linkage, members, as_of)
    operating, excluded, evidence = _decisions(confirmations)
    triggers_by_id, triggers = _review_triggers(review_triggers, members, as_of, clock, evaluation)
    _coverage_pins(operating, triggers_by_id, triggers)
    history = intervals.public_history(operating, list(parents), now=_iso(clock))
    selected, missing = intervals.resolve(history, issuers, evaluation_day, _iso(as_of), now=_iso(clock))
    tags, tags_not_on_day, tags_outside = _country_tags(country_tags, members, evaluation, as_of, clock,
                                                        edgar_country_map())
    reasons = Counter()
    rows, coverage = [], []
    for key in sorted(members):
        entry = selected[key]
        if entry is not None:
            confirmation = evidence[(key, entry['issuer_id'], entry['confirmed_at'])]
            gap, record = _review_coverage(key, confirmation, triggers.get(key, ()))
            if record['applicable_trigger_ids'] or COVERAGE_HASH in confirmation:
                coverage.append(record)
            if gap is not None:
                entry, missing[key] = None, gap
        if entry is None:
            reasons[missing[key]] += 1
        issuer = members[key]['issuer_id']
        rows.append(_row(key, entry, members[key], tags.get(issuer), issuer in tags))
    document = {'schema': SCHEMA, 'data_kind': data_kind, 'population_id': POPULATION_ID,
                'evaluation_day': evaluation_day, 'classification_version': CLASSIFICATION_VERSION,
                'country_dictionary_version': COUNTRY_VERSION, 'population_name': population_name,
                'population_version': population_version, 'publication_id': publication_id,
                'companies': {'columns': list(COLUMNS), 'rows': rows}}
    encoded = encode(document)
    receipt = {'schema': SCHEMA + '#receipt', 'data_kind': data_kind, 'evaluation_day': evaluation_day,
               'data_as_of': _iso(as_of),
               'roster_sha256': roster_sha256, 'company_ids_sha256': company_ids_digest(members),
               'roster_rows': len(members),
               'linkage_sha256': _set_digest(linkage),
               'confirmations_sha256': _set_digest(confirmations),
               'review_triggers_sha256': _set_digest(review_triggers),
               'country_tags_sha256': _set_digest(country_tags),
               'classification_schema': intervals.VERSION, 'classification_sha256': digest(history),
               'operating_decisions': len(operating), 'excluded_decisions': dict(sorted(excluded.items())),
               'status_counts': dict(sorted(Counter(str(r[3]) for r in rows).items())),
               'null_reason_counts': dict(sorted(reasons.items())),
               'review_coverage': coverage,
               'country_tags_collected': sum(1 for r in rows if r[7]),
               'country_tags_not_on_day': sum(1 for r in members.values() if r['issuer_id'] in tags_not_on_day),
               'country_tags_unresolved': sorted(k for k, r in members.items()
                                                 if r['issuer_id'] in tags and tags[r['issuer_id']] is None),
               'country_records_outside_roster': tags_outside,
               'document_sha256': digest(document), 'document_bytes_sha256': hashlib.sha256(encoded).hexdigest()}
    return document, receipt


def validate(document):
    """Strict reader-side check of one public document; returns it unchanged."""
    parents = dictionary_parents()
    codes = country_codes()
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
            require(row[field] is None or (isinstance(row[field], str) and row[field] in codes), 'COUNTRY_CODE')
        if not row['country_tags_available']:
            require(row['incorporation_code'] is None and row['headquarters_code'] is None, 'COUNTRY_NOT_COLLECTED')
        require(row['reporting_form'] is None or row['reporting_form'] in REPORTING_FORMS, 'REPORTING_FORM')
    return document


def encode(document):
    """Deterministic UTF-8 bytes: canonical JSON (sorted keys, no spaces) and one trailing newline."""
    return json_bytes(validate(document))
