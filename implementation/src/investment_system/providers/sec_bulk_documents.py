"""SEC companyfacts and submissions documents for a given issuer list, contract sec-bulk-documents/1.

Owner decision 2026-12-05: SEC financial documents for the issuers mapped from the frozen 11/23 STOCK roster come from
SEC's two official nightly bulk files only (SEC "EDGAR Application Programming Interfaces" page, Bulk Data), two
requests in total:

- companyfacts: COMPANYFACTS_BUNDLE_URL, "all the data from the XBRL Frame API and the XBRL Company Facts API";
- submissions: sec_issuer_sic.BUNDLE_URL, "the public EDGAR filing history for all filers from the Submissions API".

Collection runs only in the private raw repository, with the public code at an approved SHA. Importing this module
performs no request or environment lookup. Each bundle is streamed to a caller-owned private work file by the
existing BulkSubmissionsClient (declared User-Agent, pacing at MIN_REQUEST_INTERVAL, redirects refused, error bodies
never read, no retry), then only the primary members ``CIK##########.json`` of the listed issuers are read. Each is
checked with sec_collection._validate_body (strict JSON, the CIK it names binds to the member's CIK) and written
gzip-compressed to the output; the bundle file is removed by the caller right after extraction. A listed issuer that
is absent from a bundle, fails the check or exceeds MAX_DOCUMENT_BYTES is only counted, never written.

Every failure is a BulkDocumentsStop whose only content is a fixed code. No value from a response (body, name, ticker,
CIK, header) is ever placed in an error or a log line.
"""
from __future__ import annotations

from datetime import datetime
import gzip
import hashlib
import json
from pathlib import Path
import re
import zipfile
import zlib

from .sec_collection import SecCollectionError, _validate_body
from .sec_issuer_sic import (BUNDLE_URL, PAGE_MEMBER, PRIMARY_MEMBER, STOP_CODES as SIC_STOP_CODES,
                             BulkSubmissionsClient, IssuerSicStop, rfc3339, stored_observed_at)

SCHEMA_VERSION = 'sec-bulk-documents/1'
METHOD = 'SEC_BULK_ZIPS'
COMPANYFACTS_BUNDLE_URL = 'https://www.sec.gov/Archives/edgar/daily-index/xbrl/companyfacts.zip'
# Download order; one request each.
ENDPOINTS = (('companyfacts', COMPANYFACTS_BUNDLE_URL), ('submissions', BUNDLE_URL))
MANIFEST_NAME = 'manifest.json'
MAX_CIKS = 20000
MAX_DOCUMENT_BYTES = 512 * 1024 ** 2
MAX_TOTAL_DOCUMENT_BYTES = 192 * 1024 ** 3
CIK_LIST = re.compile(rb'(?:[0-9]{10}\n){1,20000}')
EXTRACT_COUNTERS = ('members', 'skipped_pages', 'skipped_other', 'wanted', 'found', 'written', 'missing',
                    'invalid_json', 'cik_mismatch', 'too_large')
STOP_CODES = SIC_STOP_CODES | {'CIK_LIST_INVALID', 'BUNDLE_MEMBER_DUPLICATE', 'BUNDLE_URL_INVALID'}


class BulkDocumentsStop(Exception):
    """One fixed stop code; never a response value."""

    def __init__(self, code: str) -> None:
        super().__init__(code if code in STOP_CODES else 'INTERNAL_ERROR')

    @property
    def code(self) -> str:
        return self.args[0]


class BulkBundleClient(BulkSubmissionsClient):
    """One BulkSubmissionsClient (one pacing clock, one request counter) for the two fixed SEC bulk addresses in
    ENDPOINTS, requested one after the other; no other address is accepted."""

    def __init__(self, user_agent: str, **kwargs) -> None:
        try:
            super().__init__(user_agent, **kwargs)
        except IssuerSicStop as stop:
            raise BulkDocumentsStop(stop.code) from None

    def download_bundle(self, url: str, dest: Path):
        """Stream one bundle to dest. Returns (sha256 hex, byte count, UTC acquisition time)."""
        if url not in dict(ENDPOINTS).values():
            raise BulkDocumentsStop('BUNDLE_URL_INVALID')
        self._url = url
        try:
            return self.download(dest)
        except IssuerSicStop as stop:
            raise BulkDocumentsStop(stop.code) from None


def read_cik_list(body: bytes) -> list[str]:
    """Sorted, unique, 10-digit CIKs, one per line with a final newline; anything else stops."""
    if CIK_LIST.fullmatch(body) is None:
        raise BulkDocumentsStop('CIK_LIST_INVALID')
    ciks = body.decode('ascii').split('\n')[:-1]
    if any(a >= b for a, b in zip(ciks, ciks[1:])) or '0000000000' in ciks:
        raise BulkDocumentsStop('CIK_LIST_INVALID')
    return ciks


def extract(bundle: Path, endpoint: str, wanted: list[str], out_dir: Path) -> tuple[dict, dict]:
    """Write out_dir/<endpoint>/<cik>.json.gz for each listed issuer whose checked primary member is in the bundle.

    Returns (counts, documents) where documents maps CIK -> {sha256, bytes} of the uncompressed member.
    """
    counts = dict.fromkeys(EXTRACT_COUNTERS, 0)
    counts['wanted'] = len(wanted)
    targets = set(wanted)
    documents = {}
    folder = out_dir / endpoint
    try:
        folder.mkdir(parents=True, exist_ok=False)
    except OSError:
        raise BulkDocumentsStop('OUT_DIR_INVALID') from None
    try:
        with zipfile.ZipFile(bundle) as archive:
            chosen, seen = [], set()
            for info in archive.infolist():
                match = PRIMARY_MEMBER.fullmatch(info.filename)
                if match is None:
                    counts['skipped_pages' if PAGE_MEMBER.fullmatch(info.filename) else 'skipped_other'] += 1
                    continue
                counts['members'] += 1
                cik = match.group(1)
                if cik in seen:
                    raise BulkDocumentsStop('BUNDLE_MEMBER_DUPLICATE')
                seen.add(cik)
                if cik not in targets:
                    continue
                if info.flag_bits & 0x1:
                    raise BulkDocumentsStop('BUNDLE_MEMBER_ENCRYPTED')
                counts['found'] += 1
                if info.file_size > MAX_DOCUMENT_BYTES:
                    counts['too_large'] += 1
                    continue
                chosen.append((cik, info))
            if sum(info.file_size for _, info in chosen) > MAX_TOTAL_DOCUMENT_BYTES:
                raise BulkDocumentsStop('BUNDLE_TOO_LARGE_UNCOMPRESSED')
            for cik, info in chosen:
                with archive.open(info) as handle:
                    body = handle.read(MAX_DOCUMENT_BYTES + 1)
                if len(body) > MAX_DOCUMENT_BYTES:
                    counts['too_large'] += 1
                    continue
                try:
                    _validate_body(body, cik)
                except SecCollectionError as error:
                    counts['cik_mismatch' if error.args and error.args[0] == 'SEC_CIK_MISMATCH' else 'invalid_json'] += 1
                    continue
                try:
                    with (folder / (cik + '.json.gz')).open('xb') as raw, gzip.GzipFile(fileobj=raw, mode='wb', mtime=0) as gz:
                        gz.write(body)
                except OSError:
                    raise BulkDocumentsStop('WRITE_FAILED') from None
                documents[cik] = {'sha256': hashlib.sha256(body).hexdigest(), 'bytes': len(body)}
                counts['written'] += 1
    except BulkDocumentsStop:
        raise
    except (zipfile.BadZipFile, zlib.error, EOFError, NotImplementedError, OSError, ValueError):
        raise BulkDocumentsStop('BUNDLE_INVALID') from None
    counts['missing'] = counts['wanted'] - counts['found']
    return counts, documents


def manifest(*, collector_commit: str, ciks_sha256: str, ciks_count: int, sources: dict, extracted: dict,
             documents: dict, requests: int) -> dict:
    """The complete-run manifest: sources, counts and per-document hashes (CIK-keyed; no response value)."""
    return {'schema_version': SCHEMA_VERSION, 'method': METHOD, 'complete': True, 'requests': requests,
            'collector_commit': collector_commit, 'ciks_sha256': ciks_sha256, 'ciks_count': ciks_count,
            'endpoints': {name: dict(sources[name], counts=extracted[name]) for name, _ in ENDPOINTS},
            'documents': {name: dict(sorted(documents[name].items())) for name, _ in ENDPOINTS}}


def stop_manifest(code: str, requests: int, collector_commit) -> dict:
    return {'schema_version': SCHEMA_VERSION, 'method': METHOD, 'complete': False, 'stop_code': code,
            'requests': requests, 'collector_commit': collector_commit}


def source(url: str, sha256: str, size: int, acquired: datetime) -> dict:
    return {'source_url': url, 'source_sha256': sha256, 'source_bytes': size,
            'acquired_at': rfc3339(stored_observed_at(acquired))}


def write_manifest(out_dir: Path, data: dict) -> str:
    body = json.dumps(data, sort_keys=True, indent=1, ensure_ascii=True).encode('ascii') + b'\n'
    try:
        (out_dir / MANIFEST_NAME).write_bytes(body)
    except OSError:
        raise BulkDocumentsStop('WRITE_FAILED') from None
    return hashlib.sha256(body).hexdigest()
