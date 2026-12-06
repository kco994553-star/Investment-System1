"""Operating-504 SEC filing list -> public `sec-disclosures-operating.json` (schema sec-disclosures-operating/1).

Owner instruction 2026-12-06 ("기반을 만들어"): Main produces the file screen part B (web_app_scope_parts/operating-disclosures.js,
contract operating-disclosures.md and docs/daily_data_pipeline/OPERATING_DISCLOSURES_PROPOSAL_20261205.md) reads, from the
public SEC collection that already runs: the Universe504 daily shard (tools/sec_universe_shares.py) fetches one submissions
JSON per issuer of the day's shard (about 1/7 of the issuers per day). No new request, host or secret.

- Roster: the reviewed Universe504 code list (universe/universe_codes_v1.json, 504 codes). `roster_sha256` is the SHA-256 of
  that list as compact JSON; each code is linked to the CIK the day's SEC ticker/exchange registry binds to it (one CIK only),
  else null with CIK_UNRESOLVED or IDENTITY_CONFLICT. No name or lower-case ticker guess.
- Rows: metadata only (form, accession, dates, acceptance time, 8-K item codes, classification, the SEC index link). Forms
  8-K, 10-K, 10-Q, 20-F, 6-K and their /A. 8-K items use the existing display classification (providers.sec_8k_disclosures
  classify, the same order as sec-disclosures.js); periodic forms are PERIODIC_FILING, 6-K FOREIGN_FILING, both without items.
  `event_date` is the 8-K reportDate when it is not later than the filing date, else null; other forms null. `amends` is the
  single original of the same base form, issuer and reportDate accepted no later than the amendment; otherwise null.
- Window: as_of.date - 90 days <= filing_date <= as_of.date (UTC dates, both ends included); accepted_at <= the issuer's
  acquisition time <= as_of. Order: accepted_at, accession, CIK descending. Latest 20 per issuer, 3,000 per file allotted round
  robin (each issuer's next latest filing, CIKs ascending), then trimmed from the last allotment until the compact UTF-8 bytes
  fit 1,800,000 B (warning above 900,000 B). eligible = retained + omitted for every collected issuer.
- States: LIVE (acquired within 48 hours of as_of), STALE (older, reason RECEIPT_DELAY), SOURCE_FAILED (the last attempt failed; prior rows kept with
  their acquisition time, counts not shown by the reader), NOT_COLLECTED (never collected yet). An issuer not in today's shard
  keeps its previous rows and acquisition time; its rows are re-windowed. When an issuer had omitted filings and the window moved
  without dropping a retained row, the omitted count cannot be restated exactly: SOURCE_FAILED WINDOW_RECOUNT_UNCONFIRMED until
  the next collection of that issuer (never a guessed count).
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import re
from pathlib import Path

from ..providers.sec_8k_disclosures import classify, parse_items

FILENAME = 'sec-disclosures-operating.json'
SCHEMA = 'sec-disclosures-operating/1'
STAGE_SCHEMA = 'sec-disclosures-operating-stage/1'
WINDOW_DAYS = 90
MAX_BYTES = 1_800_000
WARN_BYTES = 900_000
MAX_EVENTS = 3000
MAX_PER_ISSUER = 20
STALE_AFTER = timedelta(hours=48)
LOOKBACK_DAYS = WINDOW_DAYS + 7
SECURITY_COLUMNS = ('security_key', 'issuer_cik', 'reason')
ISSUER_COLUMNS = ('issuer_cik', 'state', 'reason', 'acquired_at', 'eligible_count', 'omitted_count')
EVENT_COLUMNS = ('issuer_cik', 'accession', 'form', 'filing_date', 'accepted_at', 'event_date', 'items', 'classification',
                 'amends', 'filing_url')
TOP_KEYS = ('schema', 'as_of', 'roster_as_of', 'roster_sha256', 'roster_size', 'window_days', 'security_columns',
            'issuer_columns', 'event_columns', 'securities', 'issuers', 'events')
STATES = ('LIVE', 'STALE', 'NOT_COLLECTED', 'SOURCE_FAILED')
BASE_FORMS = ('8-K', '10-K', '10-Q', '20-F', '6-K')
FORMS = BASE_FORMS + tuple(form + '/A' for form in BASE_FORMS)
URL = 'https://www.sec.gov/Archives/edgar/data/{cik}/{folder}/{accession}-index.htm'
_CIK = re.compile(r'(?!0000000000$)[0-9]{10}')
_ACCESSION = re.compile(r'[0-9]{10}-[0-9]{2}-[0-9]{6}')
_DAY = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}')
_INSTANT = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z')
_SEC_ACCEPTANCE = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?(?:Z|[+-][0-9]{2}:[0-9]{2})')
_REASON = re.compile(r'[A-Z][A-Z0-9_]{0,79}')
_KEY = re.compile(r'[A-Z0-9._-]+:[A-Z0-9._-]+')
_ITEM = re.compile(r'[0-9]\.[0-9]{2}')
_ROSTER_SOURCE = Path(__file__).resolve().parents[1] / 'universe' / 'universe_codes_v1.json'


def _need(condition):
    if not condition:
        raise ValueError('SEC_OPERATING_DISCLOSURES_INVALID')


def instant(value: datetime) -> str:
    """UTC, whole seconds (truncated), 'Z'."""
    _need(isinstance(value, datetime) and value.utcoffset() is not None)
    return value.astimezone(timezone.utc).replace(microsecond=0).strftime('%Y-%m-%dT%H:%M:%SZ')


def _clock(value) -> datetime:
    _need(isinstance(value, str) and _INSTANT.fullmatch(value) is not None)
    return datetime.strptime(value, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)


def _day(value) -> date:
    _need(isinstance(value, str) and _DAY.fullmatch(value) is not None)
    return date.fromisoformat(value)


def roster_codes() -> tuple[str, ...]:
    codes = json.loads(_ROSTER_SOURCE.read_text(encoding='utf-8'))
    _need(isinstance(codes, list) and len(codes) == len(set(codes)) == 504 and all(isinstance(c, str) and _KEY.fullmatch(c) for c in codes))
    return tuple(codes)


def roster_sha256(codes=None) -> str:
    codes = roster_codes() if codes is None else codes
    return hashlib.sha256(json.dumps(list(codes), separators=(',', ':')).encode('utf-8')).hexdigest()


def filing_url(cik: str, accession: str) -> str:
    return URL.format(cik=int(cik), folder=accession.replace('-', ''), accession=accession)


def _classification(form: str, items: list) -> str:
    base = form.removesuffix('/A')
    if base == '8-K':
        return classify(items)
    return 'FOREIGN_FILING' if base == '6-K' else 'PERIODIC_FILING'


def _sec_accepted(value):
    if not isinstance(value, str) or _SEC_ACCEPTANCE.fullmatch(value) is None:
        return None
    try:
        moment = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None
    return moment.astimezone(timezone.utc).replace(microsecond=0) if moment.utcoffset() is not None else None


def _sec_day(value):
    if not isinstance(value, str) or _DAY.fullmatch(value) is None:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def extract(cik: str, submissions, acquired_at: datetime) -> list[list]:
    """One issuer's submissions JSON (bytes or parsed) -> event rows (EVENT_COLUMNS order) filed in the lookback.

    Rows accepted after the acquisition or filed after its UTC day are excluded; the same accession twice with different
    metadata is dropped (conflict). The amendment link is decided over every valid row of the recent list, before the
    lookback cut, so an original outside the window still links."""
    _need(isinstance(cik, str) and _CIK.fullmatch(cik) is not None)
    _need(isinstance(acquired_at, datetime) and acquired_at.utcoffset() is not None)
    if isinstance(submissions, (bytes, bytearray)):
        submissions = json.loads(bytes(submissions).decode('utf-8'))
    _need(isinstance(submissions, dict) and str(submissions.get('cik', '')).zfill(10) == cik)
    filings = submissions.get('filings')
    recent = filings.get('recent') if isinstance(filings, dict) else None
    columns = ('form', 'accessionNumber', 'filingDate', 'reportDate', 'acceptanceDateTime', 'items')
    _need(isinstance(recent, dict) and all(isinstance(recent.get(c), list) for c in columns))
    size = len(recent['form'])
    _need(all(len(recent[c]) == size for c in columns))
    acquired = acquired_at.astimezone(timezone.utc)
    seen, conflicts = {}, set()
    for index in range(size):
        form = recent['form'][index]
        if form not in FORMS:
            continue
        accession = recent['accessionNumber'][index]
        filed, accepted = _sec_day(recent['filingDate'][index]), _sec_accepted(recent['acceptanceDateTime'][index])
        if (not isinstance(accession, str) or _ACCESSION.fullmatch(accession) is None or filed is None or accepted is None
                or accepted > acquired or filed > acquired.date()):
            continue
        base = form.removesuffix('/A')
        items = parse_items(recent['items'][index])[0] if base == '8-K' else []
        report = _sec_day(recent['reportDate'][index])
        row = {'accession': accession, 'form': form, 'filed': filed, 'accepted': accepted, 'report': report, 'items': items}
        if accession in seen:
            if seen[accession] != row:
                conflicts.add(accession)
            continue
        seen[accession] = row
    for accession in conflicts:
        del seen[accession]
    originals = {}
    for row in seen.values():
        if not row['form'].endswith('/A') and row['report'] is not None:
            originals.setdefault((row['form'], row['report']), []).append(row)
    since = acquired.date() - timedelta(days=LOOKBACK_DAYS)
    out = []
    for row in seen.values():
        if row['filed'] < since:
            continue
        amends = None
        if row['form'].endswith('/A') and row['report'] is not None:
            matches = [o for o in originals.get((row['form'].removesuffix('/A'), row['report']), [])
                       if o['accepted'] <= row['accepted'] and o['accession'] != row['accession']]
            amends = matches[0]['accession'] if len(matches) == 1 else None
        event = row['report'] if row['form'].removesuffix('/A') == '8-K' and row['report'] is not None and row['report'] <= row['filed'] else None
        out.append([cik, row['accession'], row['form'], row['filed'].isoformat(), instant(row['accepted']),
                    event.isoformat() if event else None, row['items'], _classification(row['form'], row['items']), amends,
                    filing_url(cik, row['accession'])])
    out.sort(key=lambda r: (r[4], r[1]), reverse=True)
    return out


# ---- the stage file (written by tools/sec_universe_shares.py --operating-stage, never published) ----

def stage_payload(*, as_of: datetime, securities: list, collected: dict, failed: dict) -> dict:
    """securities: [[code, cik|None, reason|None]] in roster order; collected: {cik: (acquired_at, rows)}; failed: {cik: code}."""
    stage = {'schema': STAGE_SCHEMA, 'as_of': instant(as_of), 'securities': securities,
             'collected': {cik: {'acquired_at': instant(acquired), 'events': rows} for cik, (acquired, rows) in sorted(collected.items())},
             'failed': {cik: code for cik, code in sorted(failed.items()) if cik not in collected}}
    return require_stage(stage)


def roster_links(registry) -> list:
    """Code -> CIK rows from a validated providers.sec_universe_collection.UniverseRegistry, in roster order."""
    bound = {code: issuer.cik for issuer in registry.issuers for code in issuer.codes}
    conflicts = set(getattr(registry, 'conflicting_codes', ()))
    return [[code, bound[code], None] if code in bound else
            [code, None, 'IDENTITY_CONFLICT' if code in conflicts else 'CIK_UNRESOLVED'] for code in roster_codes()]


def require_stage(stage):
    try:
        _need(isinstance(stage, dict) and set(stage) == {'schema', 'as_of', 'securities', 'collected', 'failed'})
        _need(stage['schema'] == STAGE_SCHEMA)
        as_of = _clock(stage['as_of'])
        linked = _securities(stage['securities'])
        _need(isinstance(stage['collected'], dict) and isinstance(stage['failed'], dict))
        for cik, entry in stage['collected'].items():
            _need(cik in linked and isinstance(entry, dict) and set(entry) == {'acquired_at', 'events'})
            acquired = _clock(entry['acquired_at'])
            _need(acquired <= as_of and isinstance(entry['events'], list))
            for row in entry['events']:
                _event_shape(row)
                _need(row[0] == cik and _clock(row[4]) <= acquired)
        for cik, code in stage['failed'].items():
            _need(cik in linked and cik not in stage['collected'] and isinstance(code, str) and _REASON.fullmatch(code))
        return stage
    except (TypeError, KeyError, AttributeError, OverflowError, RecursionError):
        raise ValueError('SEC_OPERATING_DISCLOSURES_INVALID') from None


# ---- merge ----

def _window(as_of: datetime) -> tuple[date, date]:
    end = as_of.astimezone(timezone.utc).date()
    return end - timedelta(days=WINDOW_DAYS), end


def _order_key(row):
    return (row[4], row[1], row[0])


def merge(previous, stage, *, as_of: datetime) -> dict:
    """previous: validated payload or None; stage: validated stage. Returns the next validated payload (see module doc)."""
    _need(stage is not None)
    as_of_text = instant(as_of)
    as_of = _clock(as_of_text)
    _need(_clock(stage['as_of']) <= as_of)
    start, end = _window(as_of)
    securities = [list(row) for row in stage['securities']]
    linked = sorted({row[1] for row in securities if row[1] is not None})
    prev_issuers, prev_rows, prev_start = {}, {}, None
    if previous is not None:
        _need(_clock(previous['as_of']) <= as_of)
        prev_start = _window(_clock(previous['as_of']))[0]
        for row in previous['issuers']:
            prev_issuers[row[0]] = row
        for row in previous['events']:
            prev_rows.setdefault(row[0], []).append(row)
    issuers, kept = {}, {}
    for cik in linked:
        if cik in stage['collected']:
            entry = stage['collected'][cik]
            rows = [r for r in entry['events'] if start <= _day(r[3]) <= end]
            rows.sort(key=_order_key, reverse=True)
            eligible = len(rows)
            kept[cik] = rows[:MAX_PER_ISSUER]
            issuers[cik] = ['LIVE', None, entry['acquired_at'], eligible, eligible - len(kept[cik])]
            continue
        prior = prev_issuers.get(cik)
        failed = stage['failed'].get(cik)
        if prior is None or prior[3] is None:
            if failed is not None:
                issuers[cik] = ['SOURCE_FAILED', failed, None, None, None]
            elif prior is not None:
                issuers[cik] = [prior[1], prior[2], None, None, None]
            else:
                issuers[cik] = ['NOT_COLLECTED', 'NOT_YET_COLLECTED', None, None, None]
            kept[cik] = []
            continue
        old = sorted(prev_rows.get(cik, []), key=_order_key, reverse=True)
        rows = [r for r in old if start <= _day(r[3]) <= end]
        dropped = len(rows) < len(old)
        omitted, state, reason = prior[5], None, None
        if omitted and dropped:
            omitted = 0
        elif omitted and start != prev_start:
            state, reason = 'SOURCE_FAILED', 'WINDOW_RECOUNT_UNCONFIRMED'
        if failed is not None:
            state, reason = 'SOURCE_FAILED', failed
        elif state is None and prior[1] == 'SOURCE_FAILED' and not (prior[2] == 'WINDOW_RECOUNT_UNCONFIRMED' and omitted == 0):
            # A failure stays until the issuer is collected again; a recount doubt ends once no omitted filing is left.
            state, reason = 'SOURCE_FAILED', prior[2]
        kept[cik] = rows
        issuers[cik] = [state, reason, prior[3], len(rows) + omitted, omitted]
    for cik, row in issuers.items():
        if row[0] is None or row[0] in ('LIVE', 'STALE'):
            row[0] = 'STALE' if as_of - _clock(row[2]) > STALE_AFTER else 'LIVE'
            row[1] = 'RECEIPT_DELAY' if row[0] == 'STALE' else None
    # File cap: round robin over issuers (CIK ascending), each issuer's next latest filing.
    allotted, depth = [], 0
    while len(allotted) < MAX_EVENTS:
        added = False
        for cik in linked:
            if depth < len(kept[cik]):
                allotted.append(kept[cik][depth])
                added = True
                if len(allotted) == MAX_EVENTS:
                    break
        if not added:
            break
        depth += 1
    total = sum(len(v) for v in kept.values())
    removed = {}
    chosen = {(r[0], r[1]) for r in allotted}
    for cik in linked:
        for r in kept[cik]:
            if (r[0], r[1]) not in chosen:
                removed[cik] = removed.get(cik, 0) + 1
    _need(total - len(allotted) == sum(removed.values()))

    def build(rows, extra):
        issuer_rows = []
        for cik in linked:
            state, reason, acquired, eligible, omitted = issuers[cik]
            if omitted is not None:
                omitted += extra.get(cik, 0)
            issuer_rows.append([cik, state, reason, acquired, eligible, omitted])
        return {'schema': SCHEMA, 'as_of': as_of_text, 'roster_as_of': stage['as_of'][:10], 'roster_sha256': roster_sha256(),
                'roster_size': len(securities), 'window_days': WINDOW_DAYS, 'security_columns': list(SECURITY_COLUMNS),
                'issuer_columns': list(ISSUER_COLUMNS), 'event_columns': list(EVENT_COLUMNS), 'securities': securities,
                'issuers': issuer_rows, 'events': sorted(rows, key=_order_key, reverse=True)}

    payload = build(allotted, removed)
    size = len(encode(payload))
    while size > MAX_BYTES:
        _need(allotted)
        cut = max(1, min(len(allotted), (size - MAX_BYTES) // 150 + 1))
        for row in allotted[-cut:]:
            removed[row[0]] = removed.get(row[0], 0) + 1
        allotted = allotted[:-cut]
        payload = build(allotted, removed)
        size = len(encode(payload))
    return require_operating_disclosures(payload)


# ---- the strict reader (mirrors web_app_scope_parts/operating-disclosures.js decode(), with the roster pinned) ----

def _securities(rows):
    codes = roster_codes()
    _need(isinstance(rows, list) and len(rows) == len(codes))
    linked = set()
    for row, code in zip(rows, codes):
        _need(isinstance(row, list) and len(row) == 3 and row[0] == code)
        if row[1] is None:
            _need(isinstance(row[2], str) and _REASON.fullmatch(row[2]) is not None)
        else:
            _need(isinstance(row[1], str) and _CIK.fullmatch(row[1]) is not None and row[2] is None)
            linked.add(row[1])
    return linked


def _event_shape(row):
    _need(isinstance(row, list) and len(row) == len(EVENT_COLUMNS))
    cik, accession, form, filed, accepted, event, items, classification, amends, url = row
    _need(isinstance(cik, str) and _CIK.fullmatch(cik) is not None)
    _need(isinstance(accession, str) and _ACCESSION.fullmatch(accession) is not None)
    _need(form in FORMS)
    filed_day = _day(filed)
    _clock(accepted)
    _need(isinstance(items, list) and all(isinstance(i, str) and _ITEM.fullmatch(i) for i in items) and len(set(items)) == len(items))
    base = form.removesuffix('/A')
    if base != '8-K':
        _need(items == [])
    _need(classification == _classification(form, items))
    if event is not None:
        _need(base == '8-K' and _day(event) <= filed_day)
    _need(amends is None or (form.endswith('/A') and isinstance(amends, str) and _ACCESSION.fullmatch(amends) is not None
                             and amends != accession))
    _need(url == filing_url(cik, accession))


def _require(p):
    _need(isinstance(p, dict) and set(p) == set(TOP_KEYS))
    _need(p['schema'] == SCHEMA and p['window_days'] == WINDOW_DAYS)
    as_of = _clock(p['as_of'])
    start, end = _window(as_of)
    _need(_day(p['roster_as_of']) <= end and p['roster_sha256'] == roster_sha256())
    _need(type(p['roster_size']) is int and p['roster_size'] == len(roster_codes()))
    _need(p['security_columns'] == list(SECURITY_COLUMNS) and p['issuer_columns'] == list(ISSUER_COLUMNS)
          and p['event_columns'] == list(EVENT_COLUMNS))
    linked = _securities(p['securities'])
    _need(isinstance(p['issuers'], list) and isinstance(p['events'], list) and len(p['events']) <= MAX_EVENTS)
    issuers, order = {}, []
    for row in p['issuers']:
        _need(isinstance(row, list) and len(row) == len(ISSUER_COLUMNS))
        cik, state, reason, acquired, eligible, omitted = row
        _need(cik in linked and cik not in issuers and state in STATES)
        order.append(cik)
        prior = acquired is not None
        if prior:
            _need(_clock(acquired) <= as_of)
        if state in ('LIVE', 'STALE'):
            _need(prior and ((as_of - _clock(acquired) > STALE_AFTER) == (state == 'STALE')))
        if state == 'LIVE':
            _need(reason is None)
        else:
            _need(isinstance(reason, str) and _REASON.fullmatch(reason) is not None)
        if state == 'NOT_COLLECTED':
            _need(not prior)
        if prior:
            _need(type(eligible) is int and type(omitted) is int and eligible >= 0 and omitted >= 0)
        else:
            _need(eligible is None and omitted is None)
        issuers[cik] = {'acquired': _clock(acquired) if prior else None, 'eligible': eligible, 'omitted': omitted, 'rows': 0}
    _need(set(issuers) == linked and order == sorted(order))
    seen, previous = {}, None
    for row in p['events']:
        _event_shape(row)
        cik, accession, form, filed = row[0], row[1], row[2], _day(row[3])
        accepted = _clock(row[4])
        issuer = issuers.get(cik)
        _need(issuer is not None and issuer['acquired'] is not None and accepted <= issuer['acquired'] and accepted <= as_of)
        _need(start <= filed <= end)
        _need((cik, accession) not in seen)
        seen[(cik, accession)] = row
        key = _order_key(row)
        _need(previous is None or previous > key)
        previous = key
        issuer['rows'] += 1
    for row in p['events']:
        original = seen.get((row[0], row[8])) if row[8] is not None else None
        if original is not None:
            _need(original[2] + '/A' == row[2] and _clock(original[4]) <= _clock(row[4]))
    for issuer in issuers.values():
        _need(issuer['rows'] <= MAX_PER_ISSUER)
        if issuer['acquired'] is None:
            _need(issuer['rows'] == 0)
        else:
            _need(issuer['rows'] + issuer['omitted'] == issuer['eligible'])
    _need(len(encode(p)) <= MAX_BYTES)
    return p


def require_operating_disclosures(payload):
    try:
        return _require(payload)
    except (TypeError, KeyError, AttributeError, OverflowError, RecursionError):
        raise ValueError('SEC_OPERATING_DISCLOSURES_INVALID') from None


def encode(payload) -> bytes:
    return json.dumps(payload, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')


def parse_json(body):
    def pairs(items):
        out = {}
        for key, value in items:
            if key in out:
                raise ValueError('SEC_OPERATING_DISCLOSURES_INVALID')
            out[key] = value
        return out

    def constant(_value):
        raise ValueError('SEC_OPERATING_DISCLOSURES_INVALID')
    try:
        if not isinstance(body, (bytes, bytearray)) or len(body) > MAX_BYTES:
            raise ValueError
        return json.loads(bytes(body).decode('utf-8'), object_pairs_hook=pairs, parse_constant=constant)
    except (ValueError, UnicodeError, RecursionError):
        raise ValueError('SEC_OPERATING_DISCLOSURES_INVALID') from None
