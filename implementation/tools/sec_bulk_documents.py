"""SEC bulk documents CLI (contract sec-bulk-documents/1, owner decision 2026-12-05). Manual runs only.

Collection runs only in the private raw repository: its manual workflow checks out this public code at the approved
full SHA and passes that SHA as --collector-commit (recorded as collector_commit). The public repository has no
collection workflow and no artifact path.

Two requests in total, one per SEC nightly bulk file, in this order: companyfacts.zip, then submissions.zip. Each is
streamed into --work (a private temporary directory), the primary members of the CIKs listed in --ciks are checked
and written gzip-compressed to --out/<endpoint>/<cik>.json.gz, and the bundle file is deleted before the next request.
--work is removed at the end, success or failure. --out receives the two endpoint folders and manifest.json; on a stop
it receives manifest.json only, with complete=false and the fixed stop code.

Only the secret slot name SEC_USER_AGENT is read; its value is never printed. Every log line is one of the fixed
formats in LOG_FORMATS: fixed codes, counts, hashes and exception type names only, never a response value or a CIK.
No retry: a failure stops the run (exit 1). A rerun needs approval.
"""
from __future__ import annotations

import argparse
import hashlib
import os
from pathlib import Path
import re
import shutil
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
from investment_system.providers.sec_collection import MIN_REQUEST_INTERVAL, SEC_USER_AGENT_SLOT
from investment_system.providers.sec_bulk_documents import (ENDPOINTS, EXTRACT_COUNTERS, METHOD, BulkBundleClient,
                                                            BulkDocumentsStop, extract, manifest, read_cik_list,
                                                            source, stop_manifest, write_manifest)

PREFIX = 'SEC_BULK_DOCUMENTS'
LOG_FORMATS = (
    re.compile(r'SEC_BULK_DOCUMENTS START method=SEC_BULK_ZIPS requests_planned=2 min_interval_s=0\.2 '
               r'ciks=[0-9]+ ciks_sha256=[0-9a-f]{64}'),
    re.compile(r'SEC_BULK_DOCUMENTS DOWNLOADED endpoint=(companyfacts|submissions) requests=[12] bytes=[0-9]+ '
               r'sha256=[0-9a-f]{64}'),
    re.compile(r'SEC_BULK_DOCUMENTS EXTRACTED endpoint=(companyfacts|submissions)'
               + ''.join(r' %s=[0-9]+' % key for key in EXTRACT_COUNTERS)),
    re.compile(r'SEC_BULK_DOCUMENTS DONE complete=true requests=2 manifest_sha256=[0-9a-f]{64}'),
    re.compile(r'SEC_BULK_DOCUMENTS STOP code=[A-Z0-9_]+ requests=[012]( exception=[A-Za-z_][A-Za-z0-9_]*)?'),
)
COLLECTOR_COMMIT = re.compile(r'[0-9a-f]{40}')


def _empty_dir(path: Path, code: str) -> Path:
    if path.is_symlink() or (path.exists() and (not path.is_dir() or any(path.iterdir()))):
        raise BulkDocumentsStop(code)
    try:
        path.mkdir(parents=True, exist_ok=True)
    except OSError:
        raise BulkDocumentsStop(code) from None
    return path


def run(out, work, ciks_path, *, live: bool, collector_commit=None, environ=None, client_kwargs=None, emit=print) -> int:
    environ = os.environ if environ is None else environ
    commit = collector_commit if isinstance(collector_commit, str) and COLLECTOR_COMMIT.fullmatch(collector_commit) else None
    client = None
    out_dir = None
    work_dir = None
    try:
        if not live:
            raise BulkDocumentsStop('LIVE_FLAG_REQUIRED')
        out_path, work_path = Path(out).resolve(), Path(work).resolve()
        if out_path.is_relative_to(work_path) or work_path.is_relative_to(out_path):
            raise BulkDocumentsStop('WORK_DIR_INVALID')
        out_dir = _empty_dir(Path(out), 'OUT_DIR_INVALID')
        work_dir = _empty_dir(Path(work), 'WORK_DIR_INVALID')
        if commit is None:
            raise BulkDocumentsStop('COLLECTOR_COMMIT_INVALID')
        try:
            body = Path(ciks_path).read_bytes()
        except OSError:
            raise BulkDocumentsStop('CIK_LIST_INVALID') from None
        ciks = read_cik_list(body)
        ciks_sha256 = hashlib.sha256(body).hexdigest()
        agent = environ.get(SEC_USER_AGENT_SLOT, '')
        if not agent:
            raise BulkDocumentsStop('SEC_USER_AGENT_MISSING')
        client = BulkBundleClient(agent, **(client_kwargs or {}))
        del agent
        emit(f'{PREFIX} START method={METHOD} requests_planned=2 min_interval_s={MIN_REQUEST_INTERVAL} '
             f'ciks={len(ciks)} ciks_sha256={ciks_sha256}')
        sources, extracted, documents = {}, {}, {}
        for endpoint, url in ENDPOINTS:
            bundle = work_dir / (endpoint + '.zip')
            digest, size, acquired = client.download_bundle(url, bundle)
            emit(f'{PREFIX} DOWNLOADED endpoint={endpoint} requests={client.requests} bytes={size} sha256={digest}')
            sources[endpoint] = source(url, digest, size, acquired)
            try:
                extracted[endpoint], documents[endpoint] = extract(bundle, endpoint, ciks, out_dir)
            finally:
                bundle.unlink(missing_ok=True)  # the bundle is never kept
            counts = extracted[endpoint]
            emit(f'{PREFIX} EXTRACTED endpoint={endpoint} ' + ' '.join(f'{key}={counts[key]}' for key in EXTRACT_COUNTERS))
        digest = write_manifest(out_dir, manifest(collector_commit=commit, ciks_sha256=ciks_sha256, ciks_count=len(ciks),
                                                  sources=sources, extracted=extracted, documents=documents,
                                                  requests=client.requests))
        emit(f'{PREFIX} DONE complete=true requests={client.requests} manifest_sha256={digest}')
        return 0
    except Exception as error:  # every path ends in one fixed line; no message or value is printed
        requests = client.requests if client is not None else 0
        if isinstance(error, BulkDocumentsStop):
            line = f'{PREFIX} STOP code={error.code} requests={requests}'
            code = error.code
        else:
            line = f'{PREFIX} STOP code=INTERNAL_ERROR requests={requests} exception={type(error).__name__}'
            code = 'INTERNAL_ERROR'
        if out_dir is not None:
            for child in list(out_dir.iterdir()) if out_dir.exists() else []:
                if child.is_dir() and not child.is_symlink():
                    shutil.rmtree(child, ignore_errors=True)
                else:
                    child.unlink(missing_ok=True)
            try:
                write_manifest(out_dir, stop_manifest(code, requests, commit))
            except BulkDocumentsStop:
                pass
        emit(line)
        return 1
    finally:
        if work_dir is not None:
            shutil.rmtree(work_dir, ignore_errors=True)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='SEC companyfacts and submissions for a CIK list from the two bulk '
                                                 'ZIP files (two requests).')
    parser.add_argument('--live', action='store_true', help='required: make the two SEC requests')
    parser.add_argument('--ciks', required=True, help='file of sorted unique 10-digit CIKs, one per line')
    parser.add_argument('--out', required=True, help='empty directory for the documents and manifest.json')
    parser.add_argument('--work', required=True, help='empty private directory for the bundles; removed at the end')
    parser.add_argument('--collector-commit', default='',
                        help='required: full 40-hex SHA of the public collector code actually checked out')
    args = parser.parse_args(argv)
    return run(args.out, args.work, args.ciks, live=args.live, collector_commit=args.collector_commit)


if __name__ == '__main__':
    raise SystemExit(main())
