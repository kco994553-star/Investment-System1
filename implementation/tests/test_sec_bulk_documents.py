"""Offline tests for the SEC bulk documents collector (contract sec-bulk-documents/1, owner 2026-12-05).

Every fixture is SYNTHETIC: made-up CIKs in the 999000xxxx range. No network: each HTTPS request is answered by an
in-process urllib handler that replaces the HTTPS handler; redirects are refused by the collector's own handler.
"""
import email.message
import gzip
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import re
import sys
import zipfile
from urllib.request import HTTPSHandler
from urllib.response import addinfourl

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))
from investment_system.providers import sec_bulk_documents as m  # noqa: E402
from investment_system.providers import sec_issuer_sic as sic  # noqa: E402

_SPEC = importlib.util.spec_from_file_location('sec_bulk_documents_tool', ROOT / 'tools' / 'sec_bulk_documents.py')
tool = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(tool)

UA = 'Synthetic Test Collector ' + 'synthetic-contact' + chr(64) + 'example.com'
COLLECTOR = 'a' * 40
CANARY = 'CANARYVALUE-7f3a'
A, B, C, D = '9990000001', '9990000002', '9990000003', '9990000004'


def facts(cik, **over):
    body = {'cik': int(cik), 'entityName': f'SYNTHETIC {CANARY}', 'facts': {'us-gaap': {}}}
    body.update(over)
    return json.dumps(body).encode()


def subs(cik):
    return json.dumps({'cik': cik, 'name': f'SYNTHETIC {CANARY}', 'filings': {'recent': {}}}).encode()


def bundle(members):
    # A fixed member time: writestr(name, ...) stamps the current clock, so two calls that cross a 2-second step built
    # different bytes and the source_sha256 check failed by chance (base build of #665, 12/5).
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, data in members:
            archive.writestr(zipfile.ZipInfo(name, date_time=(2026, 1, 2, 3, 4, 6)), data, compress_type=zipfile.ZIP_DEFLATED)
    return buffer.getvalue()


def test_the_synthetic_bundle_is_the_same_bytes_at_any_time(monkeypatch):
    first = bundle([('CIK9990000001.json', b'{}')])
    monkeypatch.setattr('time.localtime', lambda *a: __import__('time').struct_time((2030, 6, 7, 8, 9, 10, 0, 0, 0)))
    assert bundle([('CIK9990000001.json', b'{}')]) == first


class FakeSec(HTTPSHandler):
    """Answers each HTTPS request from a URL -> (status, body) table; records the calls; never touches the network."""

    def __init__(self, table, url_override=None):
        super().__init__()
        self.table, self.url_override = table, url_override
        self.calls = []

    def https_open(self, req):
        self.calls.append((req.full_url, {k.lower(): v for k, v in req.header_items()}))
        status, data = self.table[req.full_url]
        response = addinfourl(io.BytesIO(data), email.message.Message(), self.url_override or req.full_url, status)
        response.msg = 'SYNTHETIC'
        return response


def table():
    return {
        m.COMPANYFACTS_BUNDLE_URL: (200, bundle([
            (f'CIK{A}.json', facts(A)), (f'CIK{B}.json', facts(B)), (f'CIK{C}.json', facts('9990000099')),
            (f'CIK{D}.json', facts(D)), ('README.txt', b'x')])),
        sic.BUNDLE_URL: (200, bundle([
            (f'CIK{A}.json', subs(A)), (f'CIK{A}-submissions-001.json', b'{}'), (f'CIK{B}.json', b'{not json')])),
    }


def run_tool(tmp_path, handler, ciks=(A, B, C), *, environ=None, live=True, body=None):
    lines = []
    tmp_path.mkdir(parents=True, exist_ok=True)
    path = tmp_path / 'ciks.txt'
    path.write_bytes(body if body is not None else ''.join(c + '\n' for c in ciks).encode())
    env = {'SEC_USER_AGENT': UA} if environ is None else environ
    code = tool.run(tmp_path / 'out', tmp_path / 'work', path, live=live, collector_commit=COLLECTOR, environ=env,
                    client_kwargs={'handlers': [handler]}, emit=lines.append)
    return code, lines


def assert_fixed_lines(lines):
    assert lines
    for line in lines:
        assert any(p.fullmatch(line) for p in tool.LOG_FORMATS), line
        for secret in (UA, CANARY, 'SYNTHETIC', '999000', 'sec.gov'):
            assert secret not in line, line


def test_two_requests_listed_issuers_only_checked_and_gzipped(tmp_path):
    handler = FakeSec(table())
    code, lines = run_tool(tmp_path, handler)
    assert code == 0
    assert [url for url, _ in handler.calls] == [m.COMPANYFACTS_BUNDLE_URL, sic.BUNDLE_URL]
    assert all(h['user-agent'] == UA and h['accept-encoding'] == 'identity' for _, h in handler.calls)
    assert_fixed_lines(lines)
    out = tmp_path / 'out'
    assert sorted(p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file()) == [
        f'companyfacts/{A}.json.gz', f'companyfacts/{B}.json.gz', 'manifest.json', f'submissions/{A}.json.gz']
    assert gzip.decompress((out / 'companyfacts' / f'{A}.json.gz').read_bytes()) == facts(A)
    manifest = json.loads((out / 'manifest.json').read_bytes())
    assert manifest['complete'] is True and manifest['requests'] == 2 and manifest['collector_commit'] == COLLECTOR
    cf, sb = manifest['endpoints']['companyfacts'], manifest['endpoints']['submissions']
    # D is in the bundle but not listed: never read or written. C names another CIK: counted, not written.
    assert cf['counts'] == dict(members=4, skipped_pages=0, skipped_other=1, wanted=3, found=3, written=2, missing=0,
                                invalid_json=0, cik_mismatch=1, too_large=0)
    assert sb['counts'] == dict(members=2, skipped_pages=1, skipped_other=0, wanted=3, found=2, written=1, missing=1,
                                invalid_json=1, cik_mismatch=0, too_large=0)
    assert cf['source_url'] == m.COMPANYFACTS_BUNDLE_URL and sb['source_url'] == sic.BUNDLE_URL
    assert cf['source_sha256'] == hashlib.sha256(table()[m.COMPANYFACTS_BUNDLE_URL][1]).hexdigest()
    assert manifest['documents']['companyfacts'][A] == {'sha256': hashlib.sha256(facts(A)).hexdigest(),
                                                        'bytes': len(facts(A))}
    assert manifest['ciks_count'] == 3
    assert not (tmp_path / 'work').exists()  # the bundles are never kept
    assert CANARY.encode() not in (out / 'manifest.json').read_bytes()


def test_cik_list_must_be_sorted_unique_ten_digits(tmp_path):
    for body in (b'', b'9990000002\n9990000001\n', b'9990000001\n9990000001\n', b'999000001\n', b'9990000001',
                 b'0000000000\n', b'9990000001\r\n'):
        handler = FakeSec(table())
        code, lines = run_tool(tmp_path / hashlib.sha256(body).hexdigest()[:8], handler, body=body)
        assert code == 1 and handler.calls == [] and lines[-1].startswith('SEC_BULK_DOCUMENTS STOP code=CIK_LIST_INVALID')


def test_a_failed_second_request_keeps_nothing_and_does_not_retry(tmp_path):
    t = table()
    t[sic.BUNDLE_URL] = (503, b'')
    handler = FakeSec(t)
    code, lines = run_tool(tmp_path, handler)
    assert code == 1 and len(handler.calls) == 2
    assert lines[-1] == 'SEC_BULK_DOCUMENTS STOP code=SEC_HTTP_503 requests=2'
    assert_fixed_lines(lines)
    out = tmp_path / 'out'
    assert [p.name for p in out.iterdir()] == ['manifest.json']
    assert json.loads((out / 'manifest.json').read_bytes())['complete'] is False


def test_a_redirected_response_is_refused(tmp_path):
    handler = FakeSec(table(), url_override='https://www.sec.gov/elsewhere.zip')
    code, lines = run_tool(tmp_path, handler)
    assert code == 1 and len(handler.calls) == 1
    assert lines[-1] == 'SEC_BULK_DOCUMENTS STOP code=SEC_RESPONSE_URL_MISMATCH requests=1'


def test_only_the_two_fixed_addresses_and_no_user_agent_no_request(tmp_path):
    client = m.BulkBundleClient(UA)
    with pytest.raises(m.BulkDocumentsStop) as stop:
        client.download_bundle('https://www.sec.gov/other.zip', tmp_path / 'x.zip')
    assert stop.value.code == 'BUNDLE_URL_INVALID' and client.requests == 0
    handler = FakeSec(table())
    code, lines = run_tool(tmp_path / 'n', handler, environ={})
    assert code == 1 and handler.calls == [] and 'SEC_USER_AGENT_MISSING' in lines[-1]
    code, _ = run_tool(tmp_path / 'l', handler, live=False)
    assert code == 1 and handler.calls == []


def test_duplicate_primary_member_stops(tmp_path):
    t = table()
    t[m.COMPANYFACTS_BUNDLE_URL] = (200, bundle([(f'CIK{A}.json', facts(A)), (f'CIK{A}.json', facts(A))]))
    code, lines = run_tool(tmp_path, FakeSec(t))
    assert code == 1 and 'BUNDLE_MEMBER_DUPLICATE' in lines[-1]


def test_source_has_two_fixed_addresses_no_retry_no_print():
    provider = (ROOT / 'src/investment_system/providers/sec_bulk_documents.py').read_text()
    source = (ROOT / 'tools/sec_bulk_documents.py').read_text()
    assert re.findall(r"https://[A-Za-z0-9./_-]+", provider) == [m.COMPANYFACTS_BUNDLE_URL]
    assert re.findall(r"https://[A-Za-z0-9./_-]+", source) == []
    for word in ('urlopen(', 'requests.', 'subprocess', 'MAX_ATTEMPTS', 'print('):
        assert word not in provider, word
    assert 'print(' not in source.replace('emit=print', '')
    assert 'environ.get(SEC_USER_AGENT_SLOT' in source and 'del agent' in source
    workflows = ROOT.parent / '.github' / 'workflows'
    for path in workflows.glob('*.yml'):
        assert 'sec_bulk_documents' not in path.read_text(), path.name
