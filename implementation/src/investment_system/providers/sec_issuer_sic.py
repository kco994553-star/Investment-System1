"""SEC issuer SIC table, contract sec-issuer-sic/2 (public PR #631), from SEC's nightly bulk submissions.zip.

Importing this module performs no request or environment lookup. One run makes exactly one request, to the one fixed
official address BUNDLE_URL (SEC "EDGAR Application Programming Interfaces" page, bulk data: "the public EDGAR filing
history for all filers from the Submissions API", republished nightly at about 03:00 ET). The bytes are streamed to a
caller-owned private work file and hashed; they are never published. The table is built from the primary members
``CIK##########.json`` (the same JSON as data.sec.gov/submissions/CIK##########.json); the overflow members
``CIK##########-submissions-###.json`` are not read, because the contract uses filings.recent only.

Contract v2 at public commit 96248eda (owner decision 2026-11-29):
- Scope: a row is written only for an issuer whose submissions JSON lists at least one ticker with a non-whitespace
  character. Every other filer, individuals included, is excluded; only their count is kept
  (collection.excluded_no_ticker_count). Output counts are over the written rows, so no_listing_count is 0 in a
  complete file.
- SIC: sic_raw copies SEC's string exactly (whitespace and leading zeros kept; absent or null gives null). Any other
  JSON type (number, boolean, list, object) stops the run with MEMBER_FIELD_TYPE_INVALID. sic keeps an exact 4 ASCII digit string; only the five 3-digit raw values in
  SIC_THREE_DIGIT get one leading zero; anything else gives sic=null and counts as sic_not_four_digits (an empty or
  whitespace-only raw value is missing, not malformed, and is not counted).
- manifest.json carries country_dictionary_version (COUNTRY_DICTIONARY_VERSION). The collector applies no code table:
  both geography codes are copied raw; the consumer looks them up in that pinned dictionary.
- Observation time: the acquisition time is first fixed to the whole UTC second it falls in (stored_observed_at),
  and that stored value is both written (rows' observed_at, manifest collected_at) and used for the recent-form
  cutoff, so recomputing the choice from the recorded observed_at always gives the same form.

Rules kept from the existing SEC clients (sec_collection.py, sec_13f_managers.py): the declared User-Agent comes from
the caller (SEC_USER_AGENT slot) and is validated by SecCollectionClient; requests are paced at no more than one per
MIN_REQUEST_INTERVAL (0.2 s, at most 5 per second, below SEC's 10 per second); redirects are refused (_RejectRedirects);
HTTP error bodies are never read. Unlike those clients there is no retry: any failure stops the run with one fixed code
(owner rule: stop, report, rerun only after approval).

Every failure is an IssuerSicStop whose only content is a fixed code from STOP_CODES. No value from a response (body,
name, ticker, CIK, header) is ever placed in an error or a log line.
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import http.client
import json
import re
import zipfile
import zlib
from pathlib import Path
from typing import Iterable
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener

from .sec_collection import MIN_REQUEST_INTERVAL, SecCollectionClient, SecCollectionError, _RejectRedirects

BUNDLE_URL = 'https://www.sec.gov/Archives/edgar/daily-index/bulkdata/submissions.zip'
SCHEMA_VERSION = 'sec-issuer-sic/2'
METHOD = 'SEC_BULK_SUBMISSIONS_ZIP'
TABLE_NAME = 'issuers.ndjson'
MANIFEST_NAME = 'manifest.json'
# The repository's own runner measurement (IEX_UNIVERSE_PLAN_20261030.md) was 1.57 GB in 15 s; SEC states no size.
MAX_BUNDLE_BYTES = 4 * 1024 ** 3
MAX_MEMBER_BYTES = 64 * 1024 ** 2
MAX_TOTAL_MEMBER_BYTES = 128 * 1024 ** 3
READ_TIMEOUT = 60.0
DOWNLOAD_DEADLINE = 1200.0
CHUNK_BYTES = 1 << 20
REPORTING_FORMS = frozenset({'10-K', '10-K/A', '10-Q', '10-Q/A', '8-K', '8-K/A',
                             '20-F', '20-F/A', '40-F', '40-F/A', '6-K', '6-K/A'})
PRIMARY_MEMBER = re.compile(r'CIK([0-9]{10})\.json')
PAGE_MEMBER = re.compile(r'CIK[0-9]{10}-submissions-[0-9]{1,6}\.json')
ACCESSION = re.compile(r'[0-9]{10}-[0-9]{2}-[0-9]{6}')
ACCEPTANCE = re.compile(r'([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.([0-9]{1,6}))?Z')
SIC = re.compile(r'[0-9]{4}')
# SEC's official SIC list prints these five codes with three digits; contract v2 maps each to one leading zero.
SIC_THREE_DIGIT = {'100': '0100', '200': '0200', '700': '0700', '800': '0800', '900': '0900'}
# Pinned dictionary: public commit 9ac196e8, research/common_classification/edgar_countries_v2.csv (contract v2).
COUNTRY_DICTIONARY_VERSION = 'edgar-countries/2'
FIELDS = ('cik', 'issuer_name', 'sic', 'sic_raw', 'sic_description', 'listings', 'incorporation_code', 'business_address_code',
          'recent_reporting_form', 'observed_at', 'source_url', 'source_member', 'source_sha256')
EXCEPTION_COUNTERS = ('sic_not_four_digits', 'listing_ticker_blank', 'listings_unpaired_issuers',
                      'recent_form_no_eligible', 'recent_form_undetermined')
STOP_CODES = frozenset({
    'LIVE_FLAG_REQUIRED', 'SEC_USER_AGENT_MISSING', 'SEC_USER_AGENT_INVALID', 'SEC_CONFIG_INVALID', 'SEC_CLOCK_INVALID',
    'SEC_SLEEP_FAILED', 'SEC_REDIRECT_REJECTED', 'SEC_RESPONSE_URL_MISMATCH', 'SEC_HTTP_FAILED', 'SEC_TRANSPORT_FAILED',
    'SEC_RESPONSE_TOO_LARGE', 'SEC_RESPONSE_TRUNCATED', 'SEC_RESPONSE_EMPTY', 'SEC_DOWNLOAD_DEADLINE',
    'WORK_DIR_INVALID', 'OUT_DIR_INVALID', 'COLLECTOR_COMMIT_INVALID', 'WRITE_FAILED', 'BUNDLE_INVALID', 'BUNDLE_MEMBER_ENCRYPTED',
    'BUNDLE_MEMBER_TOO_LARGE', 'BUNDLE_TOO_LARGE_UNCOMPRESSED', 'BUNDLE_NO_ISSUERS', 'MEMBER_JSON_INVALID',
    'MEMBER_TEXT_INVALID', 'MEMBER_FIELD_TYPE_INVALID', 'MEMBER_CIK_MISMATCH', 'ISSUER_CIK_DUPLICATE', 'INTERNAL_ERROR',
}) | {f'SEC_HTTP_{status}' for status in range(100, 600)}


class IssuerSicStop(Exception):
    """One fixed stop code; never a response value."""

    def __init__(self, code: str) -> None:
        super().__init__(code if code in STOP_CODES else 'INTERNAL_ERROR')

    @property
    def code(self) -> str:
        return self.args[0]


def stored_observed_at(moment: datetime) -> datetime:
    """The observation time as it is recorded: UTC, truncated to the whole second (the RFC 3339 field's precision).

    The recent-form cutoff uses this same value, so the choice is reproducible from the recorded observed_at. Truncation
    never moves the cutoff after the real acquisition.
    """
    return moment.astimezone(timezone.utc).replace(microsecond=0)


def rfc3339(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


class BulkSubmissionsClient(SecCollectionClient):
    """One paced, redirect-refusing, retry-free streaming download of BUNDLE_URL.

    The User-Agent validation, pacing clock and UTC clock are SecCollectionClient's. ``handlers`` are extra urllib
    handlers for offline tests only; _RejectRedirects is always installed first and cannot be removed.
    _url is the one address requested; only sec_bulk_documents.BulkBundleClient sets another fixed SEC bulk address.
    """

    _url = BUNDLE_URL

    def __init__(self, user_agent: str, *, handlers: Iterable = (), deadline: float = DOWNLOAD_DEADLINE,
                 max_bytes: int = MAX_BUNDLE_BYTES, **kwargs) -> None:
        try:
            super().__init__(user_agent, **kwargs)
        except SecCollectionError as error:
            raise IssuerSicStop(error.args[0] if error.args and error.args[0] in STOP_CODES
                                else 'SEC_CONFIG_INVALID') from None
        self._handlers = tuple(handlers)
        self._deadline = deadline
        self._max_bytes = max_bytes
        self.requests = 0

    def download(self, dest: Path) -> tuple[str, int, datetime]:
        """Stream the bundle to dest. Returns (sha256 hex, byte count, UTC acquisition time)."""
        with self._lock:
            try:
                self._pace()
            except SecCollectionError as error:
                raise IssuerSicStop(error.args[0]) from None
            try:
                out = open(dest, 'xb')
            except OSError:
                raise IssuerSicStop('WORK_DIR_INVALID') from None
            with out:
                return self._stream(out)

    def _stream(self, out) -> tuple[str, int, datetime]:
        try:
            started = self._time()
        except SecCollectionError:
            raise IssuerSicStop('SEC_CLOCK_INVALID') from None
        request = Request(self._url, headers={'User-Agent': self._user_agent, 'Accept': 'application/zip, */*',
                                                'Accept-Encoding': 'identity'})
        opener = build_opener(_RejectRedirects(), *self._handlers)
        self.requests += 1
        try:
            response = opener.open(request, timeout=READ_TIMEOUT)
        except SecCollectionError:
            raise IssuerSicStop('SEC_REDIRECT_REJECTED') from None
        except HTTPError as error:
            status = error.code if type(error.code) is int and 100 <= error.code <= 599 else None
            error.close()  # the error body is never read
            raise IssuerSicStop(f'SEC_HTTP_{status}' if status else 'SEC_HTTP_FAILED') from None
        except (URLError, OSError, ValueError, http.client.HTTPException):
            raise IssuerSicStop('SEC_TRANSPORT_FAILED') from None
        digest = hashlib.sha256()
        total = 0
        try:
            with response:
                if response.status != 200:
                    raise IssuerSicStop(f'SEC_HTTP_{response.status}' if 100 <= response.status <= 599
                                        else 'SEC_HTTP_FAILED')
                if response.geturl() != self._url:
                    raise IssuerSicStop('SEC_RESPONSE_URL_MISMATCH')
                header = response.headers.get('Content-Length')
                expected = int(header) if header is not None and re.fullmatch(r'[0-9]{1,13}', header) else None
                if header is not None and expected is None:
                    raise IssuerSicStop('SEC_HTTP_FAILED')
                if expected is not None and expected > self._max_bytes:
                    raise IssuerSicStop('SEC_RESPONSE_TOO_LARGE')
                while True:
                    chunk = response.read(CHUNK_BYTES)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > self._max_bytes:
                        raise IssuerSicStop('SEC_RESPONSE_TOO_LARGE')
                    if self._time() - started > self._deadline:
                        raise IssuerSicStop('SEC_DOWNLOAD_DEADLINE')
                    digest.update(chunk)
                    try:
                        out.write(chunk)
                    except OSError:
                        raise IssuerSicStop('WRITE_FAILED') from None
        except IssuerSicStop:
            raise
        except SecCollectionError as error:
            raise IssuerSicStop(error.args[0] if error.args and error.args[0] in STOP_CODES
                                else 'SEC_TRANSPORT_FAILED') from None
        except (OSError, ValueError, http.client.HTTPException):
            raise IssuerSicStop('SEC_TRANSPORT_FAILED') from None
        if total == 0:
            raise IssuerSicStop('SEC_RESPONSE_EMPTY')
        if expected is not None and total != expected:
            raise IssuerSicStop('SEC_RESPONSE_TRUNCATED')
        try:
            acquired = self._utc()
        except SecCollectionError:
            raise IssuerSicStop('SEC_CLOCK_INVALID') from None
        return digest.hexdigest(), total, acquired


def _strict_json(body: bytes):
    def unique(pairs):
        out = {}
        for key, value in pairs:
            if key in out:
                raise ValueError('duplicate')
            out[key] = value
        return out

    def reject(_value):
        raise ValueError('constant')
    return json.loads(body.decode('utf-8'), object_pairs_hook=unique, parse_constant=reject)


def _text(value) -> str | None:
    """v2 rule: an absent key, null, '' or whitespace-only value is null; any other string is copied verbatim."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise IssuerSicStop('MEMBER_FIELD_TYPE_INVALID')
    return value if value.strip() else None


def _bound_cik(reported, cik: str) -> bool:
    # Same three encodings sec_collection._validate_body accepts for one CIK.
    return ((type(reported) is int and 0 < reported < 10 ** 10 and str(reported).zfill(10) == cik)
            or (isinstance(reported, str) and re.fullmatch(r'[0-9]{10}', reported) is not None and reported == cik)
            or (isinstance(reported, str) and re.fullmatch(r'[1-9][0-9]{0,8}', reported) is not None
                and reported.zfill(10) == cik))


def _acceptance(value) -> datetime | None:
    if not isinstance(value, str):
        return None
    match = ACCEPTANCE.fullmatch(value)
    if match is None:
        return None
    year, month, day, hour, minute, second, fraction = match.groups()
    try:
        return datetime(int(year), int(month), int(day), int(hour), int(minute), int(second),
                        int((fraction or '0').ljust(6, '0')), tzinfo=timezone.utc)
    except ValueError:
        return None


def recent_reporting_form(payload: dict, observed_at: datetime) -> tuple[str | None, str | None]:
    """Contract v2 rule. Returns (form, None) or (None, 'NO_ELIGIBLE' | 'UNDETERMINED').

    form, acceptanceDateTime and accessionNumber of the same filings.recent are bound by position. Eligible: the 12
    forms of REPORTING_FORMS (exact strings) accepted at or before observed_at. Order: acceptance time descending, then
    accessionNumber descending. Unequal column lengths, or an eligible-form row whose time or accession number is
    malformed, make the choice undeterminable (null). No overflow page is read.
    """
    filings = payload.get('filings')
    recent = filings.get('recent') if isinstance(filings, dict) else None
    if not isinstance(recent, dict):
        return None, 'NO_ELIGIBLE'
    columns = [recent.get(key) for key in ('form', 'acceptanceDateTime', 'accessionNumber')]
    if not all(isinstance(column, list) for column in columns) or len({len(column) for column in columns}) != 1:
        return None, 'UNDETERMINED'
    best = None
    for form, accepted, accession in zip(*columns):
        if not isinstance(form, str) or form not in REPORTING_FORMS:
            continue
        moment = _acceptance(accepted)
        if moment is None or not isinstance(accession, str) or ACCESSION.fullmatch(accession) is None:
            return None, 'UNDETERMINED'
        if moment > observed_at:
            continue
        key = (moment, accession)
        if best is None or key > best[0]:
            best = (key, form)
    return (best[1], None) if best else (None, 'NO_ELIGIBLE')


def listings(payload: dict, counters: dict) -> list[dict]:
    """Ticker/exchange pairs by position. Unequal or missing exchanges: every ticker keeps exchange null."""
    tickers = payload.get('tickers')
    exchanges = payload.get('exchanges')
    if tickers is None:
        tickers = []
    if not isinstance(tickers, list) or not (exchanges is None or isinstance(exchanges, list)):
        raise IssuerSicStop('MEMBER_FIELD_TYPE_INVALID')
    paired = exchanges is not None and len(exchanges) == len(tickers)
    if tickers and not paired:
        counters['listings_unpaired_issuers'] += 1
    out = []
    for index, raw in enumerate(tickers):
        ticker = _text(raw)
        exchange = _text(exchanges[index]) if paired else None
        if ticker is None:
            counters['listing_ticker_blank'] += 1
            continue
        out.append({'ticker': ticker, 'exchange': exchange})
    return out


def sic_fields(payload: dict) -> tuple:
    """(sic_raw, sic) under contract v2. sic_raw is SEC's string unchanged or None; any other JSON type stops."""
    raw = payload.get('sic')
    if raw is None:
        return None, None
    if not isinstance(raw, str):
        raise IssuerSicStop('MEMBER_FIELD_TYPE_INVALID')
    if SIC.fullmatch(raw):
        return raw, raw
    return raw, SIC_THREE_DIGIT.get(raw)


def issuer_row(member: str, cik: str, body: bytes, observed_at: datetime, counters: dict) -> dict | None:
    """One NDJSON object (FIELDS order) from one primary member's original bytes, or None for a filer without ticker.

    Owner decision (2026-11-29): only issuers with at least one non-blank ticker are kept; every other filer,
    individuals included, is excluded and only counted. An excluded member is still bound to its CIK and must be
    well-formed JSON with well-typed tickers/exchanges (bundle integrity), but none of its other fields is read and
    it adds nothing to the exception counters.
    """
    observed_at = stored_observed_at(observed_at)
    try:
        payload = _strict_json(body)
    except UnicodeError:
        raise IssuerSicStop('MEMBER_TEXT_INVALID') from None
    except (ValueError, RecursionError):
        raise IssuerSicStop('MEMBER_JSON_INVALID') from None
    if not isinstance(payload, dict):
        raise IssuerSicStop('MEMBER_JSON_INVALID')
    if not _bound_cik(payload.get('cik'), cik):
        raise IssuerSicStop('MEMBER_CIK_MISMATCH')
    scratch = dict.fromkeys(EXCEPTION_COUNTERS, 0)
    pairs = listings(payload, scratch)
    if not pairs:
        return None
    for key, value in scratch.items():
        counters[key] += value
    name = payload.get('name')
    if not isinstance(name, str):
        raise IssuerSicStop('MEMBER_FIELD_TYPE_INVALID')
    sic_raw, sic = sic_fields(payload)
    if sic is None and sic_raw is not None and not (isinstance(sic_raw, str) and not sic_raw.strip()):
        counters['sic_not_four_digits'] += 1
    addresses = payload.get('addresses')
    if addresses is not None and not isinstance(addresses, dict):
        raise IssuerSicStop('MEMBER_FIELD_TYPE_INVALID')
    business = (addresses or {}).get('business')
    if business is not None and not isinstance(business, dict):
        raise IssuerSicStop('MEMBER_FIELD_TYPE_INVALID')
    form, reason = recent_reporting_form(payload, observed_at)
    if reason == 'NO_ELIGIBLE':
        counters['recent_form_no_eligible'] += 1
    elif reason == 'UNDETERMINED':
        counters['recent_form_undetermined'] += 1
    return {'cik': cik, 'issuer_name': name, 'sic': sic, 'sic_raw': sic_raw, 'sic_description': _text(payload.get('sicDescription')),
            'listings': pairs,
            'incorporation_code': _text(payload.get('stateOfIncorporation')),
            'business_address_code': _text((business or {}).get('stateOrCountry')),
            'recent_reporting_form': form, 'observed_at': rfc3339(observed_at), 'source_url': BUNDLE_URL,
            'source_member': member, 'source_sha256': hashlib.sha256(body).hexdigest()}


def _line(row: dict) -> bytes:
    try:
        return json.dumps(row, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8') + b'\n'
    except (UnicodeError, ValueError):
        raise IssuerSicStop('MEMBER_TEXT_INVALID') from None


def build_table(bundle: Path, observed_at: datetime) -> tuple[list[bytes], dict]:
    """Rows sorted by CIK ascending (one per primary member) and the counts. Any anomaly in the bundle stops."""
    observed_at = stored_observed_at(observed_at)
    counters = dict.fromkeys(EXCEPTION_COUNTERS, 0)
    counts = {'source_member_count': 0, 'skipped_page_member_count': 0, 'skipped_other_member_count': 0}
    rows: list[tuple[str, bytes]] = []
    seen: set[str] = set()
    issuers = listings_total = missing_sic = no_listing = excluded = 0
    try:
        with zipfile.ZipFile(bundle) as archive:
            infos = archive.infolist()
            primary = []
            for info in infos:
                match = PRIMARY_MEMBER.fullmatch(info.filename)
                if match is None:
                    key = 'skipped_page_member_count' if PAGE_MEMBER.fullmatch(info.filename) else 'skipped_other_member_count'
                    counts[key] += 1
                    continue
                if match.group(1) in seen:
                    raise IssuerSicStop('ISSUER_CIK_DUPLICATE')
                seen.add(match.group(1))
                if info.flag_bits & 0x1:
                    raise IssuerSicStop('BUNDLE_MEMBER_ENCRYPTED')
                if info.file_size > MAX_MEMBER_BYTES:
                    raise IssuerSicStop('BUNDLE_MEMBER_TOO_LARGE')
                primary.append((match.group(1), info))
            if sum(info.file_size for _, info in primary) > MAX_TOTAL_MEMBER_BYTES:
                raise IssuerSicStop('BUNDLE_TOO_LARGE_UNCOMPRESSED')
            for cik, info in primary:
                with archive.open(info) as handle:
                    body = handle.read(MAX_MEMBER_BYTES + 1)
                if len(body) > MAX_MEMBER_BYTES:
                    raise IssuerSicStop('BUNDLE_MEMBER_TOO_LARGE')
                row = issuer_row(info.filename, cik, body, observed_at, counters)
                if row is None:
                    excluded += 1
                    continue
                rows.append((cik, _line(row)))
                issuers += 1
                listings_total += len(row['listings'])
                missing_sic += row['sic'] is None
                no_listing += not row['listings']
    except IssuerSicStop:
        raise
    except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, OSError, ValueError):
        raise IssuerSicStop('BUNDLE_INVALID') from None
    if not rows:
        raise IssuerSicStop('BUNDLE_NO_ISSUERS')
    rows.sort(key=lambda item: item[0])
    if no_listing:
        raise IssuerSicStop('INTERNAL_ERROR')  # every written row has a listing by construction
    counts['source_member_count'] = issuers + excluded
    counts.update({'excluded_no_ticker_count': excluded, 'issuer_count': issuers, 'listing_count': listings_total,
                   'missing_sic_count': missing_sic, 'no_listing_count': no_listing, 'exception_counts': counters})
    return [line for _, line in rows], counts


def write_outputs(out_dir: Path, lines: list[bytes], counts: dict, *, source_sha256: str, source_bytes: int,
                  collected_at: datetime, requests: int, collector_commit: str | None) -> dict:
    """issuers.ndjson (UTF-8, LF, final LF) and manifest.json. Returns the manifest."""
    digest = hashlib.sha256()
    try:
        with open(out_dir / TABLE_NAME, 'xb') as table:
            for line in lines:
                digest.update(line)
                table.write(line)
    except OSError:
        raise IssuerSicStop('WRITE_FAILED') from None
    stamp = collected_at.astimezone(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    manifest = {
        'schema_version': SCHEMA_VERSION, 'snapshot_id': f'sec-issuer-sic-{stamp}-{source_sha256[:12]}',
        'collected_at': rfc3339(collected_at), 'issuers_sha256': digest.hexdigest(),
        'issuer_count': counts['issuer_count'], 'listing_count': counts['listing_count'],
        'missing_sic_count': counts['missing_sic_count'], 'no_listing_count': counts['no_listing_count'],
        'source_url': BUNDLE_URL, 'source_sha256': source_sha256, 'complete': True,
        'country_dictionary_version': COUNTRY_DICTIONARY_VERSION,
        'collection': {'method': METHOD, 'request_count': requests, 'min_request_interval_s': MIN_REQUEST_INTERVAL,
                       'source_bytes': source_bytes, 'source_member_count': counts['source_member_count'],
                       'skipped_page_member_count': counts['skipped_page_member_count'],
                       'skipped_other_member_count': counts['skipped_other_member_count'],
                       'exception_counts': counts['exception_counts'], 'collector_commit': collector_commit,
                       'excluded_no_ticker_count': counts['excluded_no_ticker_count']},
    }
    write_manifest(out_dir, manifest)
    return manifest


def write_manifest(out_dir: Path, manifest: dict) -> None:
    try:
        (out_dir / MANIFEST_NAME).write_bytes(json.dumps(manifest, sort_keys=True, ensure_ascii=True, indent=1,
                                                         allow_nan=False).encode() + b'\n')
    except OSError:
        raise IssuerSicStop('WRITE_FAILED') from None


def stop_manifest(code: str, requests: int, collector_commit: str | None) -> dict:
    """Contract: an incomplete run is recorded complete=false and carries no table."""
    return {'schema_version': SCHEMA_VERSION, 'snapshot_id': None, 'collected_at': None, 'issuers_sha256': None,
            'issuer_count': None, 'listing_count': None, 'missing_sic_count': None, 'no_listing_count': None,
            'source_url': BUNDLE_URL, 'source_sha256': None, 'complete': False,
            'country_dictionary_version': COUNTRY_DICTIONARY_VERSION,
            'collection': {'method': METHOD, 'request_count': requests, 'stop_code': code,
                           'collector_commit': collector_commit}}

