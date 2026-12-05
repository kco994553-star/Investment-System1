"""SEC issuer SIC collection CLI (contract sec-issuer-sic/2, public PR #631 at 41c433bf). Manual runs only.

Collection runs only in the private raw repository (contract 41c433bf): its manual workflow checks out this public
code at the owner-approved full SHA and passes that SHA as --collector-commit, which the manifest records as
collection.collector_commit. A missing or malformed value stops the run before any request. The public repository has
no collection workflow and no artifact path.

Scope (owner decision 2026-11-29): only issuers with at least one ticker get a row; every other filer, individuals
included, is excluded and only counted (manifest collection.excluded_no_ticker_count).

One request: SEC's nightly bulk submissions.zip, streamed into --work (a private temporary directory that is removed at
the end, success or failure). --out receives exactly two files, issuers.ndjson and manifest.json; on a stop it receives
manifest.json only, with complete=false and the fixed stop code, and no table. The SEC bytes are never copied to --out.

Only the secret slot name SEC_USER_AGENT is read; its value is never printed. Every log line is one of the fixed
formats in LOG_FORMATS: fixed codes, counts, hashes and exception type names only, never a response value.
No retry: a failure stops the run (exit 1). A rerun needs approval.
"""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import re
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
from investment_system.providers.sec_collection import MIN_REQUEST_INTERVAL, SEC_USER_AGENT_SLOT
from investment_system.providers.sec_issuer_sic import (METHOD, BulkSubmissionsClient, IssuerSicStop, build_table,
                                                        stop_manifest, stored_observed_at, write_manifest,
                                                        write_outputs)

PREFIX = 'SEC_ISSUER_SIC'
LOG_FORMATS = (
    re.compile(r'SEC_ISSUER_SIC START method=SEC_BULK_SUBMISSIONS_ZIP requests_planned=1 min_interval_s=0\.2'),
    re.compile(r'SEC_ISSUER_SIC DOWNLOADED requests=1 bytes=[0-9]+ sha256=[0-9a-f]{64}'),
    re.compile(r'SEC_ISSUER_SIC TABLE issuers=[0-9]+ listings=[0-9]+ missing_sic=[0-9]+ no_listing=[0-9]+ '
               r'excluded_no_ticker=[0-9]+ members=[0-9]+ skipped_pages=[0-9]+ skipped_other=[0-9]+'),
    re.compile(r'SEC_ISSUER_SIC EXCEPTIONS sic_not_four_digits=[0-9]+ listing_ticker_blank=[0-9]+ '
               r'listings_unpaired_issuers=[0-9]+ recent_form_no_eligible=[0-9]+ recent_form_undetermined=[0-9]+'),
    re.compile(r'SEC_ISSUER_SIC DONE complete=true requests=1 issuers_sha256=[0-9a-f]{64}'),
    re.compile(r'SEC_ISSUER_SIC STOP code=[A-Z0-9_]+ requests=[01]( exception=[A-Za-z_][A-Za-z0-9_]*)?'),
)
COLLECTOR_COMMIT = re.compile(r'[0-9a-f]{40}')


def _commit(value) -> str | None:
    """The public collector code SHA actually used, passed explicitly (never read from GITHUB_SHA)."""
    return value if isinstance(value, str) and COLLECTOR_COMMIT.fullmatch(value) else None


def _empty_dir(path: Path, code: str) -> Path:
    if path.is_symlink() or (path.exists() and (not path.is_dir() or any(path.iterdir()))):
        raise IssuerSicStop(code)
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError:
        raise IssuerSicStop(code) from None
    return path


def run(out, work, *, live: bool, collector_commit=None, environ=None, client_kwargs=None, emit=print) -> int:
    environ = os.environ if environ is None else environ
    commit = _commit(collector_commit)
    client = None
    out_dir = None
    work_dir = None
    try:
        if not live:
            raise IssuerSicStop('LIVE_FLAG_REQUIRED')
        out_path, work_path = Path(out).resolve(), Path(work).resolve()
        if out_path.is_relative_to(work_path) or work_path.is_relative_to(out_path):
            raise IssuerSicStop('WORK_DIR_INVALID')
        out_dir = _empty_dir(Path(out), 'OUT_DIR_INVALID')
        work_dir = _empty_dir(Path(work), 'WORK_DIR_INVALID')
        if commit is None:
            raise IssuerSicStop('COLLECTOR_COMMIT_INVALID')
        agent = environ.get(SEC_USER_AGENT_SLOT, '')
        if not agent:
            raise IssuerSicStop('SEC_USER_AGENT_MISSING')
        client = BulkSubmissionsClient(agent, **(client_kwargs or {}))
        del agent
        emit(f'{PREFIX} START method={METHOD} requests_planned=1 min_interval_s={MIN_REQUEST_INTERVAL}')
        bundle = work_dir / 'submissions.zip'
        source_sha256, source_bytes, acquired = client.download(bundle)
        acquired = stored_observed_at(acquired)  # fixed first; written and used for the form cutoff alike
        emit(f'{PREFIX} DOWNLOADED requests={client.requests} bytes={source_bytes} sha256={source_sha256}')
        lines, counts = build_table(bundle, acquired)
        manifest = write_outputs(out_dir, lines, counts, source_sha256=source_sha256, source_bytes=source_bytes,
                                 collected_at=acquired, requests=client.requests, collector_commit=commit)
        exceptions = counts['exception_counts']
        emit(f"{PREFIX} TABLE issuers={counts['issuer_count']} listings={counts['listing_count']} "
             f"missing_sic={counts['missing_sic_count']} no_listing={counts['no_listing_count']} "
             f"excluded_no_ticker={counts['excluded_no_ticker_count']} "
             f"members={counts['source_member_count']} skipped_pages={counts['skipped_page_member_count']} "
             f"skipped_other={counts['skipped_other_member_count']}")
        emit(f'{PREFIX} EXCEPTIONS ' + ' '.join(f'{key}={exceptions[key]}' for key in exceptions))
        emit(f"{PREFIX} DONE complete=true requests={client.requests} issuers_sha256={manifest['issuers_sha256']}")
        return 0
    except Exception as error:  # every path ends in one fixed line; no message or value is printed
        requests = client.requests if client is not None else 0
        if isinstance(error, IssuerSicStop):
            line = f'{PREFIX} STOP code={error.code} requests={requests}'
            code = error.code
        else:
            line = f'{PREFIX} STOP code=INTERNAL_ERROR requests={requests} exception={type(error).__name__}'
            code = 'INTERNAL_ERROR'
        if out_dir is not None:
            for name in ('issuers.ndjson', 'manifest.json'):
                try:
                    (out_dir / name).unlink(missing_ok=True)
                except OSError:
                    pass
            try:
                write_manifest(out_dir, stop_manifest(code, requests, commit))
            except IssuerSicStop:
                pass
        emit(line)
        return 1
    finally:
        if work_dir is not None:
            shutil.rmtree(work_dir, ignore_errors=True)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='SEC issuer SIC table from the bulk submissions.zip (one request).')
    parser.add_argument('--live', action='store_true', help='required: make the one SEC request')
    parser.add_argument('--out', required=True, help='empty directory for issuers.ndjson and manifest.json')
    parser.add_argument('--work', required=True, help='empty private directory for the bundle; removed at the end')
    parser.add_argument('--collector-commit', default='',
                        help='required: full 40-hex SHA of the public collector code actually checked out')
    args = parser.parse_args(argv)
    return run(args.out, args.work, live=args.live, collector_commit=args.collector_commit)


if __name__ == '__main__':
    raise SystemExit(main())
