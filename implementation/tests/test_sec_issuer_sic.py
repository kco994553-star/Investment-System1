"""Offline tests for the SEC issuer SIC collector (contract sec-issuer-sic/2, public PR #631).

Every fixture is SYNTHETIC: made-up CIKs in the 999000xxxx range, names that say "SYNTHETIC", made-up tickers. No network:
the one HTTPS request is answered by an in-process urllib handler that replaces the HTTPS handler; the redirect refusal
under test is the collector's own _RejectRedirects running inside urllib's real redirect machinery.
"""
from datetime import datetime, timezone
import email.message
import hashlib
import io
import importlib.util
import json
import re
from pathlib import Path
import sys
import zipfile
from urllib.error import URLError
from urllib.request import HTTPSHandler
from urllib.response import addinfourl

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))
from investment_system.providers import sec_issuer_sic as m  # noqa: E402

_SPEC = importlib.util.spec_from_file_location('sec_issuer_sic_tool', ROOT / 'tools' / 'sec_issuer_sic.py')
tool = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(tool)

# Built from parts, as tests/test_sec_disclosures.py does, so no address-shaped literal is in the file.
UA = 'Synthetic Test Collector ' + 'synthetic-contact' + chr(64) + 'example.com'
OBSERVED = datetime(2026, 11, 29, 9, 0, 0, tzinfo=timezone.utc)
CANARY = 'CANARYVALUE-7f3a'
# Synthetic SHAs: the public collector code used, and a different workflow commit of the private run.
COLLECTOR = 'a' * 40
WORKFLOW_SHA = 'b' * 40


def issuer(number, **over):
    """A synthetic submissions JSON object (shape of data.sec.gov/submissions/CIK##########.json)."""
    cik = number
    body = {
        'cik': str(cik), 'entityType': 'operating', 'sic': '3571', 'sicDescription': 'Synthetic Description',
        'name': f'SYNTHETIC ISSUER {cik} (TEST FIXTURE)', 'tickers': ['SYNA', 'SYNB'], 'exchanges': ['Nasdaq', 'NYSE'],
        'stateOfIncorporation': 'DE', 'stateOfIncorporationDescription': 'DE',
        'addresses': {'mailing': {'stateOrCountry': 'NY'}, 'business': {'stateOrCountry': 'CA'}},
        'filings': {'recent': {
            'accessionNumber': ['9990000001-26-000003', '9990000001-26-000002', '9990000001-25-000001'],
            'acceptanceDateTime': ['2026-11-20T21:00:00.000Z', '2026-08-01T12:00:00.000Z', '2026-02-01T12:00:00.000Z'],
            'form': ['4', '10-Q', '10-K'], 'filingDate': ['2026-11-20', '2026-08-01', '2026-02-01']},
            'files': [{'name': f'CIK{cik:010d}-submissions-001.json'}]},
    }
    body.update(over)
    return body


def raw(obj):
    return json.dumps(obj).encode()


def bundle_bytes(members):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        for name, data in members:
            archive.writestr(name, data)
    return buffer.getvalue()


def write_bundle(tmp_path, members):
    path = tmp_path / 'fixture.zip'
    path.write_bytes(bundle_bytes(members))
    return path


def counters():
    return dict.fromkeys(m.EXCEPTION_COUNTERS, 0)


class _Body(io.BytesIO):
    def __init__(self, data):
        super().__init__(data)
        self.reads = 0

    def read(self, *args):
        self.reads += 1
        return super().read(*args)


class FakeSec(HTTPSHandler):
    """Answers every HTTPS request in process. Records each call; never touches the network."""

    def __init__(self, status=200, body=b'', headers=None, url=None, raise_error=None):
        super().__init__()
        self.status, self.data, self.extra, self.url, self.raise_error = status, body, headers or {}, url, raise_error
        self.calls = []
        self.bodies = []

    def https_open(self, req):
        self.calls.append((req.full_url, {k.lower(): v for k, v in req.header_items()}))
        if self.raise_error is not None:
            raise self.raise_error
        headers = email.message.Message()
        for key, value in self.extra.items():
            headers[key] = value
        fp = _Body(self.data)
        self.bodies.append(fp)
        response = addinfourl(fp, headers, self.url or req.full_url, self.status)
        response.msg = 'SYNTHETIC'
        return response


def run_tool(tmp_path, handler, *, environ=None, live=True):
    lines = []
    env = {'SEC_USER_AGENT': UA, 'GITHUB_SHA': WORKFLOW_SHA} if environ is None else environ
    code = tool.run(tmp_path / 'out', tmp_path / 'work', live=live, collector_commit=COLLECTOR, environ=env,
                    client_kwargs={'handlers': [handler]}, emit=lines.append)
    return code, lines


def assert_fixed_lines(lines):
    assert lines
    for line in lines:
        assert any(p.fullmatch(line) for p in tool.LOG_FORMATS), line
        for secret in (UA, CANARY, 'SYNTHETIC', 'SYN', '999000', 'sec.gov'):
            assert secret not in line


# ---------------------------------------------------------------- parsing


def test_issuer_row_has_the_contract_fields_in_order_and_copies_values_verbatim():
    body = raw(issuer(9990000001, name='  Synthetic  Mixed Case Inc. '))
    row = m.issuer_row('CIK9990000001.json', '9990000001', body, OBSERVED, counters())
    assert tuple(row) == m.FIELDS
    assert row == {
        'cik': '9990000001', 'issuer_name': '  Synthetic  Mixed Case Inc. ', 'sic': '3571', 'sic_raw': '3571',
        'sic_description': 'Synthetic Description',
        'listings': [{'ticker': 'SYNA', 'exchange': 'Nasdaq'}, {'ticker': 'SYNB', 'exchange': 'NYSE'}],
        'incorporation_code': 'DE', 'business_address_code': 'CA', 'recent_reporting_form': '10-Q',
        'observed_at': '2026-11-29T09:00:00Z', 'source_url': m.BUNDLE_URL, 'source_member': 'CIK9990000001.json',
        'source_sha256': hashlib.sha256(body).hexdigest()}


@pytest.mark.parametrize('value', [None, '', '   ', '\t\n'])
def test_v2_geography_codes_are_null_for_absent_null_empty_or_blank(value):
    over = {'stateOfIncorporation': value, 'addresses': {'mailing': {'stateOrCountry': 'NY'},
                                                         'business': {'stateOrCountry': value}}}
    row = m.issuer_row('CIK9990000002.json', '9990000002', raw(issuer(9990000002, **over)), OBSERVED, counters())
    assert row['incorporation_code'] is None and row['business_address_code'] is None
    payload = issuer(9990000002)
    del payload['stateOfIncorporation']
    payload['addresses'] = {'mailing': {'stateOrCountry': 'NY'}}  # the mailing address is never a substitute
    row = m.issuer_row('CIK9990000002.json', '9990000002', raw(payload), OBSERVED, counters())
    assert row['incorporation_code'] is None and row['business_address_code'] is None


def test_codes_keep_case_and_spelling():
    over = {'stateOfIncorporation': 'x0', 'addresses': {'business': {'stateOrCountry': ' A0 '}}}
    row = m.issuer_row('CIK9990000003.json', '9990000003', raw(issuer(9990000003, **over)), OBSERVED, counters())
    assert row['incorporation_code'] == 'x0' and row['business_address_code'] == ' A0 '


@pytest.mark.parametrize('raw_value,expected', [('100', '0100'), ('200', '0200'), ('700', '0700'), ('800', '0800'),
                                                ('900', '0900')])
def test_only_the_five_listed_three_digit_codes_get_one_leading_zero(raw_value, expected):
    seen = counters()
    row = m.issuer_row('CIK9990000010.json', '9990000010', raw(issuer(9990000010, sic=raw_value)), OBSERVED, seen)
    assert (row['sic_raw'], row['sic']) == (raw_value, expected)
    assert seen['sic_not_four_digits'] == 0  # the five normalized codes are not format errors


@pytest.mark.parametrize('raw_value', ['300', '110', '010', '99', '1', '12345', ' 100', '100 ', '0100 ', '６７７０', '35A1'])
def test_other_values_give_null_sic_keep_the_raw_string_and_are_counted(raw_value):
    seen = counters()
    row = m.issuer_row('CIK9990000011.json', '9990000011', raw(issuer(9990000011, sic=raw_value)), OBSERVED, seen)
    assert (row['sic_raw'], row['sic']) == (raw_value, None)
    assert seen['sic_not_four_digits'] == 1


def test_sic_raw_keeps_leading_zeros_and_whitespace_exactly():
    for raw_value, sic in (('0100', '0100'), ('0900', '0900'), ('  ', None), ('', None), ('\t3571', None)):
        seen = counters()
        row = m.issuer_row('CIK9990000012.json', '9990000012', raw(issuer(9990000012, sic=raw_value)), OBSERVED, seen)
        assert (row['sic_raw'], row['sic']) == (raw_value, sic)
        # an empty or whitespace-only raw value is missing, not malformed
        assert seen['sic_not_four_digits'] == (1 if raw_value == '\t3571' else 0)


@pytest.mark.parametrize('number,text,expected', [(100, '100', '0100'), (900, '900', '0900'), (3571, '3571', '3571'),
                                                  (3571.0, '3571', '3571'), (0, '0000', '0000')])
def test_a_json_number_sic_stops_while_the_same_digits_as_a_string_are_used(number, text, expected):
    row = m.issuer_row('CIK9990000013.json', '9990000013', raw(issuer(9990000013, sic=text)), OBSERVED, counters())
    assert (row['sic_raw'], row['sic']) == (text, expected)
    with pytest.raises(m.IssuerSicStop) as caught:
        m.issuer_row('CIK9990000013.json', '9990000013', raw(issuer(9990000013, sic=number)), OBSERVED, counters())
    assert caught.value.code == 'MEMBER_FIELD_TYPE_INVALID'


def test_other_non_string_sic_types_stop():
    for bad in (True, False, ['3571'], {'v': '3571'}):
        with pytest.raises(m.IssuerSicStop) as caught:
            m.issuer_row('CIK9990000013.json', '9990000013', raw(issuer(9990000013, sic=bad)), OBSERVED, counters())
        assert caught.value.code == 'MEMBER_FIELD_TYPE_INVALID'


def test_a_numeric_sic_in_the_bundle_leaves_only_the_incomplete_manifest(tmp_path):
    members = [('CIK9990000701.json', raw(issuer(9990000701, sic='100'))),
               ('CIK9990000702.json', raw(issuer(9990000702, sic=100)))]
    code, lines = run_tool(tmp_path, FakeSec(body=bundle_bytes(members)))
    assert code == 1
    assert_stopped(tmp_path, lines, 'MEMBER_FIELD_TYPE_INVALID', 1)
    assert [p.name for p in (tmp_path / 'out').iterdir()] == ['manifest.json']


def test_absent_or_null_sic_gives_null_raw_and_null_sic():
    payload = issuer(9990000016)
    del payload['sic'], payload['sicDescription']
    for body in (raw(payload), raw(issuer(9990000016, sic=None))):
        seen = counters()
        row = m.issuer_row('CIK9990000016.json', '9990000016', body, OBSERVED, seen)
        assert (row['sic_raw'], row['sic']) == (None, None) and seen['sic_not_four_digits'] == 0
    assert m.issuer_row('CIK9990000016.json', '9990000016', raw(payload), OBSERVED, counters())['sic_description'] is None


def recent(forms, times, accessions):
    return {'filings': {'recent': {'form': forms, 'acceptanceDateTime': times, 'accessionNumber': accessions}}}


A1, A2, A3 = '9990000001-26-000001', '9990000001-26-000002', '9990000001-26-000003'


def test_form_rule_takes_the_latest_eligible_acceptance_and_includes_amendments():
    payload = recent(['10-K', '8-K/A', '4', 'S-1'],
                     ['2026-01-01T00:00:00.000Z', '2026-06-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z',
                      '2026-11-02T00:00:00.000Z'], [A1, A2, A3, A3])
    assert m.recent_reporting_form(payload, OBSERVED) == ('8-K/A', None)


@pytest.mark.parametrize('form', sorted(m.REPORTING_FORMS))
def test_every_listed_form_is_eligible(form):
    assert m.recent_reporting_form(recent([form], ['2026-01-01T00:00:00Z'], [A1]), OBSERVED) == (form, None)


@pytest.mark.parametrize('form', ['10-K405', '10-KT', '10-K/A/A', '10-k', '20-F ', 'DEF 14A', '13F-HR', '6-K/A2'])
def test_other_forms_are_not_eligible(form):
    assert m.recent_reporting_form(recent([form], ['2026-01-01T00:00:00Z'], [A1]), OBSERVED) == (None, 'NO_ELIGIBLE')


def test_form_rule_breaks_time_ties_by_accession_descending_and_skips_later_acceptances():
    payload = recent(['10-Q', '6-K', '20-F'], ['2026-05-01T10:00:00.000Z', '2026-05-01T10:00:00.000Z',
                                               '2026-11-29T09:00:01.000Z'], [A1, A2, A3])
    assert m.recent_reporting_form(payload, OBSERVED) == ('6-K', None)
    at_observed = recent(['40-F'], ['2026-11-29T09:00:00.000Z'], [A1])
    assert m.recent_reporting_form(at_observed, OBSERVED) == ('40-F', None)


def test_form_rule_is_null_when_columns_differ_or_an_eligible_row_is_malformed():
    times = ['2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z']
    assert m.recent_reporting_form(recent(['10-K', '10-Q'], times, [A1]), OBSERVED) == (None, 'UNDETERMINED')
    assert m.recent_reporting_form(recent(['10-K', '10-Q'], [times[0], '2026-02-01 00:00:00'], [A1, A2]),
                                   OBSERVED) == (None, 'UNDETERMINED')
    assert m.recent_reporting_form(recent(['10-K', '10-Q'], times, [A1, '999-26-1']), OBSERVED) == (None, 'UNDETERMINED')
    assert m.recent_reporting_form(recent(['10-K', '10-Q'], [times[0], '2026-02-30T00:00:00Z'], [A1, A2]),
                                   OBSERVED) == (None, 'UNDETERMINED')
    # a malformed row of a form outside the rule does not block the choice
    assert m.recent_reporting_form(recent(['10-K', '4'], [times[0], 'bad'], [A1, None]), OBSERVED) == ('10-K', None)


def test_form_rule_is_null_without_recent_filings():
    assert m.recent_reporting_form({}, OBSERVED) == (None, 'NO_ELIGIBLE')
    assert m.recent_reporting_form({'filings': {'recent': {}}}, OBSERVED) == (None, 'UNDETERMINED')
    assert m.recent_reporting_form(recent([], [], []), OBSERVED) == (None, 'NO_ELIGIBLE')


def test_listings_pair_by_position_only_when_lengths_match():
    seen = counters()
    assert m.listings({'tickers': ['SYNA', 'SYNB'], 'exchanges': ['Nasdaq', None]}, seen) == [
        {'ticker': 'SYNA', 'exchange': 'Nasdaq'}, {'ticker': 'SYNB', 'exchange': None}]
    assert m.listings({'tickers': ['SYNA', 'SYNB'], 'exchanges': ['Nasdaq']}, seen) == [
        {'ticker': 'SYNA', 'exchange': None}, {'ticker': 'SYNB', 'exchange': None}]
    assert m.listings({'tickers': ['SYNA'], 'exchanges': None}, seen) == [{'ticker': 'SYNA', 'exchange': None}]
    assert m.listings({'tickers': ['SYN-A', ' '], 'exchanges': ['OTC', 'NYSE']}, seen) == [
        {'ticker': 'SYN-A', 'exchange': 'OTC'}]
    assert m.listings({}, seen) == [] and m.listings({'tickers': [], 'exchanges': []}, seen) == []
    assert seen['listings_unpaired_issuers'] == 2 and seen['listing_ticker_blank'] == 1


def test_wrong_types_cik_mismatch_and_bad_json_stop_with_fixed_codes():
    cases = [
        (raw(issuer(9990000021, tickers='SYNA')), 'MEMBER_FIELD_TYPE_INVALID'),
        (raw(issuer(9990000021, stateOfIncorporation=7)), 'MEMBER_FIELD_TYPE_INVALID'),
        (raw(issuer(9990000021, addresses=[CANARY])), 'MEMBER_FIELD_TYPE_INVALID'),
        (raw(issuer(9990000021, name=None)), 'MEMBER_FIELD_TYPE_INVALID'),
        (raw(issuer(9990000022)), 'MEMBER_CIK_MISMATCH'),
        (raw(issuer(9990000021, cik='0009990000021')), 'MEMBER_CIK_MISMATCH'),
        (b'{"cik": "9990000021", "cik": "9990000021"}', 'MEMBER_JSON_INVALID'),
        (b'{"cik": NaN}', 'MEMBER_JSON_INVALID'),
        (b'[1]', 'MEMBER_JSON_INVALID'),
        (b'\xff\xfe' + CANARY.encode(), 'MEMBER_TEXT_INVALID'),
    ]
    for body, code in cases:
        with pytest.raises(m.IssuerSicStop) as caught:
            m.issuer_row('CIK9990000021.json', '9990000021', body, OBSERVED, counters())
        assert caught.value.code == code and CANARY not in str(caught.value)
    for reported in (9990000021, '9990000021'):
        m.issuer_row('CIK9990000021.json', '9990000021', raw(issuer(9990000021, cik=reported)), OBSERVED, counters())


def test_unknown_codes_become_internal_error():
    assert m.IssuerSicStop(CANARY).code == 'INTERNAL_ERROR'


# ---------------------------------------------------------------- bundle


def test_table_is_one_row_per_primary_member_sorted_by_cik_and_skips_overflow_pages(tmp_path):
    members = [(f'CIK{cik:010d}.json', raw(issuer(cik))) for cik in (9990000300, 9990000100, 9990000200)]
    members += [('CIK9990000100-submissions-001.json', b'not even json'), ('README.txt', b'x')]
    lines, counts = m.build_table(write_bundle(tmp_path, members), OBSERVED)
    ciks = [json.loads(line)['cik'] for line in lines]
    assert ciks == ['9990000100', '9990000200', '9990000300']
    assert all(line.endswith(b'\n') and line.count(b'\n') == 1 for line in lines)
    assert counts['issuer_count'] == 3 and counts['listing_count'] == 6 and counts['no_listing_count'] == 0
    assert counts['skipped_page_member_count'] == 1 and counts['skipped_other_member_count'] == 1


def test_rows_without_sic_are_kept_and_filers_without_a_ticker_are_only_counted(tmp_path):
    members = [('CIK9990000401.json', raw(issuer(9990000401, sic=''))),
               ('CIK9990000402.json', raw(issuer(9990000402, tickers=[], exchanges=[]))),
               ('CIK9990000403.json', raw({'cik': '9990000403', 'name': 'SYNTHETIC PERSON (TEST FIXTURE)'})),
               ('CIK9990000404.json', raw(issuer(9990000404, tickers=[' ', ''], exchanges=['NYSE', None]))),
               ('CIK9990000405.json', raw(issuer(9990000405, tickers=None, stateOfIncorporation=7, name=None)))]
    lines, counts = m.build_table(write_bundle(tmp_path, members), OBSERVED)
    rows = [json.loads(line) for line in lines]
    assert [r['cik'] for r in rows] == ['9990000401'] and rows[0]['sic'] is None and rows[0]['listings']
    assert counts['issuer_count'] == 1 and counts['excluded_no_ticker_count'] == 4
    assert counts['source_member_count'] == 5 and counts['no_listing_count'] == 0 and counts['missing_sic_count'] == 1
    # an excluded filer adds nothing to the exception counters (its blank tickers are not counted)
    assert counts['exception_counts'] == dict.fromkeys(m.EXCEPTION_COUNTERS, 0)


def test_excluded_filers_are_still_checked_for_bundle_integrity(tmp_path):
    for index, (body, code) in enumerate(((raw({'cik': '9990000499', 'name': 'SYNTHETIC PERSON'}), 'MEMBER_CIK_MISMATCH'),
                                          (b'{"cik": "9990000498",', 'MEMBER_JSON_INVALID'),
                                          (raw({'cik': '9990000498', 'tickers': 'SYN'}), 'MEMBER_FIELD_TYPE_INVALID'))):
        path = tmp_path / f'{index}.zip'
        path.write_bytes(bundle_bytes([('CIK9990000401.json', raw(issuer(9990000401))), ('CIK9990000498.json', body)]))
        with pytest.raises(m.IssuerSicStop) as caught:
            m.build_table(path, OBSERVED)
        assert caught.value.code == code


def test_a_bundle_without_any_ticker_issuer_stops(tmp_path):
    path = write_bundle(tmp_path, [('CIK9990000403.json', raw({'cik': '9990000403', 'name': 'SYNTHETIC PERSON'}))])
    with pytest.raises(m.IssuerSicStop) as caught:
        m.build_table(path, OBSERVED)
    assert caught.value.code == 'BUNDLE_NO_ISSUERS'


def test_duplicate_members_and_bad_bundles_stop(tmp_path):
    body = raw(issuer(9990000501))
    with pytest.warns(UserWarning):
        path = write_bundle(tmp_path, [('CIK9990000501.json', body), ('CIK9990000501.json', body)])
    with pytest.raises(m.IssuerSicStop) as caught:
        m.build_table(path, OBSERVED)
    assert caught.value.code == 'ISSUER_CIK_DUPLICATE'
    bad = tmp_path / 'bad.zip'
    bad.write_bytes(b'PK' + CANARY.encode())
    with pytest.raises(m.IssuerSicStop) as caught:
        m.build_table(bad, OBSERVED)
    assert caught.value.code == 'BUNDLE_INVALID'
    empty = write_bundle(tmp_path, [('README.txt', b'x')])
    with pytest.raises(m.IssuerSicStop) as caught:
        m.build_table(empty, OBSERVED)
    assert caught.value.code == 'BUNDLE_NO_ISSUERS'


# ---------------------------------------------------------------- end to end (offline)


def good_bundle():
    members = [(f'CIK{cik:010d}.json', raw(issuer(cik))) for cik in (9990000020, 9990000010)]
    members.append(('CIK9990000010-submissions-001.json', raw({'accessionNumber': []})))
    members.append(('CIK9990000015.json', raw({'cik': 9990000015, 'name': 'SYNTHETIC PERSON (TEST FIXTURE)'})))
    return members, bundle_bytes(members)


def test_run_writes_exactly_the_table_and_manifest_with_hashes_and_counts(tmp_path):
    members, data = good_bundle()
    handler = FakeSec(body=data, headers={'Content-Length': str(len(data))})
    code, lines = run_tool(tmp_path, handler)
    assert code == 0
    assert len(handler.calls) == 1
    url, headers = handler.calls[0]
    assert url == m.BUNDLE_URL and headers['user-agent'] == UA and headers['accept-encoding'] == 'identity'
    out = tmp_path / 'out'
    assert sorted(p.name for p in out.iterdir()) == ['issuers.ndjson', 'manifest.json']
    assert not (tmp_path / 'work').exists()
    table = (out / 'issuers.ndjson').read_bytes()
    assert table.endswith(b'\n') and not table.endswith(b'\n\n') and b'\r' not in table
    rows = [json.loads(line) for line in table.decode('utf-8').splitlines()]
    assert [r['cik'] for r in rows] == ['9990000010', '9990000020']
    by_name = dict(members)
    for row in rows:
        assert row['source_sha256'] == hashlib.sha256(by_name[row['source_member']]).hexdigest()
        assert row['source_url'] == m.BUNDLE_URL
    manifest = json.loads((out / 'manifest.json').read_text())
    assert manifest['schema_version'] == 'sec-issuer-sic/2' and manifest['complete'] is True
    assert manifest['issuers_sha256'] == hashlib.sha256(table).hexdigest()
    assert manifest['source_sha256'] == hashlib.sha256(data).hexdigest()
    assert (manifest['issuer_count'], manifest['listing_count'], manifest['missing_sic_count'],
            manifest['no_listing_count']) == (2, 4, 0, 0)
    assert manifest['collection']['excluded_no_ticker_count'] == 1 and manifest['collection']['source_member_count'] == 3
    assert 'excluded_no_ticker_count' not in manifest and manifest['no_listing_count'] == 0
    assert manifest['country_dictionary_version'] == 'edgar-countries/2'
    assert set(manifest['collection']) == {
        'method', 'request_count', 'min_request_interval_s', 'source_bytes', 'source_member_count',
        'skipped_page_member_count', 'skipped_other_member_count', 'exception_counts', 'collector_commit',
        'excluded_no_ticker_count'}
    assert manifest['collection']['method'] == 'SEC_BULK_SUBMISSIONS_ZIP'
    assert manifest['collection']['min_request_interval_s'] == 0.2
    assert manifest['collection']['source_bytes'] == len(data)
    assert set(manifest['collection']['exception_counts']) == set(m.EXCEPTION_COUNTERS)
    assert '9990000015' not in table.decode()
    assert manifest['collection']['request_count'] == 1 and manifest['collection']['skipped_page_member_count'] == 1
    assert manifest['collection']['collector_commit'] == COLLECTOR != WORKFLOW_SHA
    assert manifest['snapshot_id'].startswith('sec-issuer-sic-') and manifest['snapshot_id'].endswith(
        manifest['source_sha256'][:12])
    assert rows[0]['observed_at'] == manifest['collected_at']
    assert_fixed_lines(lines)
    assert lines[-1].startswith('SEC_ISSUER_SIC DONE complete=true requests=1 ')


def assert_stopped(tmp_path, lines, code, requests):
    assert lines[-1].startswith(f'SEC_ISSUER_SIC STOP code={code} requests={requests}')
    assert_fixed_lines(lines)
    out = tmp_path / 'out'
    if out.exists():
        assert [p.name for p in out.iterdir()] == ['manifest.json']
        manifest = json.loads((out / 'manifest.json').read_text())
        assert manifest['complete'] is False and manifest['issuers_sha256'] is None
        assert manifest['collection']['stop_code'] == code and manifest['collection']['request_count'] == requests
        assert set(manifest['collection']) == {'method', 'request_count', 'stop_code', 'collector_commit'}
        assert manifest['collection']['method'] == 'SEC_BULK_SUBMISSIONS_ZIP'
        assert manifest['country_dictionary_version'] == 'edgar-countries/2'
        assert 'excluded_no_ticker_count' not in manifest
    assert not (tmp_path / 'work').exists()


def test_a_redirect_is_refused_and_never_followed(tmp_path):
    handler = FakeSec(status=302, body=CANARY.encode(), headers={'Location': 'https://www.sec.gov/elsewhere.zip'})
    code, lines = run_tool(tmp_path, handler)
    assert code == 1 and len(handler.calls) == 1  # the Location target was never requested
    assert_stopped(tmp_path, lines, 'SEC_REDIRECT_REJECTED', 1)


@pytest.mark.parametrize('status', [403, 404, 429, 500, 503])
def test_http_error_stops_at_once_without_retry_or_reading_the_body(tmp_path, status):
    handler = FakeSec(status=status, body=CANARY.encode() * 10, headers={'Retry-After': '1'})
    code, lines = run_tool(tmp_path, handler)
    assert code == 1 and len(handler.calls) == 1
    assert all(body.reads == 0 for body in handler.bodies)
    assert_stopped(tmp_path, lines, f'SEC_HTTP_{status}', 1)


def test_transport_error_stops_without_retry(tmp_path):
    handler = FakeSec(raise_error=URLError(CANARY))
    code, lines = run_tool(tmp_path, handler)
    assert code == 1 and len(handler.calls) == 1
    assert_stopped(tmp_path, lines, 'SEC_TRANSPORT_FAILED', 1)


def test_short_body_wrong_final_url_and_oversize_stop(tmp_path):
    _, data = good_bundle()
    cases = [(FakeSec(body=data[:-10], headers={'Content-Length': str(len(data))}), 'SEC_RESPONSE_TRUNCATED', {}),
             (FakeSec(body=data, url='https://www.sec.gov/other.zip'), 'SEC_RESPONSE_URL_MISMATCH', {}),
             (FakeSec(body=data, headers={'Content-Length': '99999999999'}), 'SEC_RESPONSE_TOO_LARGE', {}),
             (FakeSec(body=data), 'SEC_RESPONSE_TOO_LARGE', {'max_bytes': 100}),
             (FakeSec(body=b''), 'SEC_RESPONSE_EMPTY', {}),
             (FakeSec(body=b'PK' + CANARY.encode()), 'BUNDLE_INVALID', {})]
    for index, (handler, expected, extra) in enumerate(cases):
        case_dir = tmp_path / str(index)
        lines = []
        code = tool.run(case_dir / 'out', case_dir / 'work', live=True, collector_commit=COLLECTOR, environ={'SEC_USER_AGENT': UA},
                        client_kwargs={'handlers': [handler], **extra}, emit=lines.append)
        assert code == 1 and len(handler.calls) == 1, expected
        assert_stopped(case_dir, lines, expected, 1)


def test_a_bad_member_stops_the_whole_run_and_leaves_no_table(tmp_path):
    members = [('CIK9990000601.json', raw(issuer(9990000601))),
               ('CIK9990000602.json', raw(issuer(9990000602, name=[CANARY])))]
    data = bundle_bytes(members)
    code, lines = run_tool(tmp_path, FakeSec(body=data))
    assert code == 1
    assert_stopped(tmp_path, lines, 'MEMBER_FIELD_TYPE_INVALID', 1)


def test_no_request_without_live_flag_or_a_valid_user_agent(tmp_path):
    for index, (env, live, expected) in enumerate((({'SEC_USER_AGENT': UA}, False, 'LIVE_FLAG_REQUIRED'),
                                                   ({}, True, 'SEC_USER_AGENT_MISSING'),
                                                   ({'SEC_USER_AGENT': 'no contact ' + CANARY}, True,
                                                    'SEC_USER_AGENT_INVALID'))):
        handler = FakeSec(body=b'x')
        case_dir = tmp_path / str(index)
        lines = []
        code = tool.run(case_dir / 'out', case_dir / 'work', live=live, collector_commit=COLLECTOR, environ=env,
                        client_kwargs={'handlers': [handler]}, emit=lines.append)
        assert code == 1 and handler.calls == []
        assert_stopped(case_dir, lines, expected, 0)


def test_existing_output_is_never_touched(tmp_path):
    out = tmp_path / 'out'
    out.mkdir()
    (out / 'keep.txt').write_text('keep')
    handler = FakeSec(body=b'x')
    code, lines = run_tool(tmp_path, handler)
    assert code == 1 and handler.calls == [] and (out / 'keep.txt').read_text() == 'keep'
    assert sorted(p.name for p in out.iterdir()) == ['keep.txt']
    assert lines == ['SEC_ISSUER_SIC STOP code=OUT_DIR_INVALID requests=0']
    nested = tool.run(tmp_path / 'o2', tmp_path / 'o2' / 'w', live=True, collector_commit=COLLECTOR, environ={'SEC_USER_AGENT': UA},
                      client_kwargs={'handlers': [handler]}, emit=lines.append)
    assert nested == 1 and lines[-1] == 'SEC_ISSUER_SIC STOP code=WORK_DIR_INVALID requests=0'


def test_unexpected_errors_print_the_type_name_only(tmp_path, monkeypatch):
    def boom(*_args, **_kwargs):
        raise RuntimeError(CANARY)
    monkeypatch.setattr(tool, 'build_table', boom)
    _, data = good_bundle()
    code, lines = run_tool(tmp_path, FakeSec(body=data))
    assert code == 1 and lines[-1] == 'SEC_ISSUER_SIC STOP code=INTERNAL_ERROR requests=1 exception=RuntimeError'
    assert_fixed_lines(lines)


def test_the_one_address_is_the_documented_official_bundle():
    assert m.BUNDLE_URL == 'https://www.sec.gov/Archives/edgar/daily-index/bulkdata/submissions.zip'
    assert m.MIN_REQUEST_INTERVAL >= 0.2  # at most 5 requests per second, below SEC's 10


def test_abort_manifest_carries_the_collector_commit(tmp_path):
    handler = FakeSec(status=503)
    code, lines = run_tool(tmp_path, handler)
    manifest = json.loads((tmp_path / 'out' / 'manifest.json').read_text())
    assert code == 1 and manifest['complete'] is False
    assert manifest['collection'] == {'method': 'SEC_BULK_SUBMISSIONS_ZIP', 'request_count': 1,
                                      'stop_code': 'SEC_HTTP_503', 'collector_commit': COLLECTOR}


def test_the_manifest_records_the_collector_sha_not_the_workflow_sha(tmp_path):
    _, data = good_bundle()
    lines = []
    code = tool.run(tmp_path / 'out', tmp_path / 'work', live=True, collector_commit='c' * 40,
                    environ={'SEC_USER_AGENT': UA, 'GITHUB_SHA': WORKFLOW_SHA},
                    client_kwargs={'handlers': [FakeSec(body=data)]}, emit=lines.append)
    assert code == 0
    manifest = json.loads((tmp_path / 'out' / 'manifest.json').read_text())
    assert manifest['collection']['collector_commit'] == 'c' * 40
    assert WORKFLOW_SHA not in (tmp_path / 'out' / 'manifest.json').read_text()


@pytest.mark.parametrize('value', [None, '', 'c' * 39, 'c' * 41, 'C' * 40, 'g' * 40, ' ' + 'c' * 40, 'main'])
def test_a_missing_or_malformed_collector_sha_stops_before_any_request(tmp_path, value):
    handler = FakeSec(body=b'x')
    lines = []
    code = tool.run(tmp_path / 'out', tmp_path / 'work', live=True, collector_commit=value,
                    environ={'SEC_USER_AGENT': UA, 'GITHUB_SHA': WORKFLOW_SHA},
                    client_kwargs={'handlers': [handler]}, emit=lines.append)
    assert code == 1 and handler.calls == []
    assert_stopped(tmp_path, lines, 'COLLECTOR_COMMIT_INVALID', 0)
    manifest = json.loads((tmp_path / 'out' / 'manifest.json').read_text())
    assert manifest['collection']['collector_commit'] is None


def test_the_cli_takes_the_collector_sha_as_an_argument(monkeypatch, tmp_path):
    seen = {}
    monkeypatch.setattr(tool, 'run', lambda out, work, **kw: seen.update(kw) or 0)
    assert tool.main(['--live', '--out', 'o', '--work', 'w', '--collector-commit', 'd' * 40]) == 0
    assert seen['collector_commit'] == 'd' * 40 and seen['live'] is True
    assert tool.main(['--live', '--out', 'o', '--work', 'w']) == 0 and seen['collector_commit'] == ''



# ---------------------------------------------------------------- observation time and the form cutoff


def _boundary_bundle():
    # the 10-Q is accepted at .500 s of the same second the bundle is acquired (.750 s); an older 10-K exists
    with_older = issuer(9990000801)
    with_older['filings']['recent'] = {'form': ['10-Q', '10-K'], 'accessionNumber': [A2, A1],
                                       'acceptanceDateTime': ['2026-11-29T09:00:00.500Z', '2026-02-01T12:00:00.000Z']}
    only_boundary = issuer(9990000802)
    only_boundary['filings']['recent'] = {'form': ['8-K'], 'accessionNumber': [A3],
                                          'acceptanceDateTime': ['2026-11-29T09:00:00.500Z']}
    return {'CIK9990000801.json': with_older, 'CIK9990000802.json': only_boundary}


def test_the_form_choice_is_recomputed_identically_from_the_recorded_observed_at(tmp_path):
    payloads = _boundary_bundle()
    acquired = datetime(2026, 11, 29, 9, 0, 0, 750000, tzinfo=timezone.utc)
    lines = []
    code = tool.run(tmp_path / 'out', tmp_path / 'work', live=True, collector_commit=COLLECTOR, environ={'SEC_USER_AGENT': UA},
                    client_kwargs={'handlers': [FakeSec(body=bundle_bytes([(k, raw(v)) for k, v in payloads.items()]))],
                                   'now': lambda: acquired}, emit=lines.append)
    assert code == 0
    rows = {r['source_member']: r for r in map(json.loads, (tmp_path / 'out' / 'issuers.ndjson').read_text().splitlines())}
    manifest = json.loads((tmp_path / 'out' / 'manifest.json').read_text())
    assert manifest['collected_at'] == '2026-11-29T09:00:00Z'
    for member, row in rows.items():
        assert row['observed_at'] == manifest['collected_at']
        recorded = datetime.fromisoformat(row['observed_at'].replace('Z', '+00:00'))
        assert m.recent_reporting_form(payloads[member], recorded)[0] == row['recent_reporting_form']
    # the boundary filing is after the recorded second's start, so neither the first choice nor the recomputation uses it
    assert rows['CIK9990000801.json']['recent_reporting_form'] == '10-K'
    assert rows['CIK9990000802.json']['recent_reporting_form'] is None


def test_the_stored_time_is_truncated_never_rounded_up():
    for micro in (0, 1, 499999, 500000, 999999):
        moment = datetime(2026, 11, 29, 9, 0, 0, micro, tzinfo=timezone.utc)
        stored = m.stored_observed_at(moment)
        assert stored == datetime(2026, 11, 29, 9, 0, 0, tzinfo=timezone.utc) and stored <= moment
        assert m.rfc3339(stored) == m.rfc3339(moment) == '2026-11-29T09:00:00Z'
    row = m.issuer_row('CIK9990000802.json', '9990000802', raw(_boundary_bundle()['CIK9990000802.json']),
                       datetime(2026, 11, 29, 9, 0, 0, 750000, tzinfo=timezone.utc), counters())
    assert row['recent_reporting_form'] is None and row['observed_at'] == '2026-11-29T09:00:00Z'



# ---------------------------------------------------------------- static checks of the collector itself

TOOL_SOURCE = (ROOT / 'tools/sec_issuer_sic.py').read_text()
PROVIDER_SOURCE = (ROOT / 'src/investment_system/providers/sec_issuer_sic.py').read_text()


def test_the_collector_refuses_redirects_and_has_one_address_and_no_retry():
    assert 'build_opener(_RejectRedirects(), *self._handlers)' in PROVIDER_SOURCE
    for word in ('urlopen(', 'requests.', 'subprocess', 'HTTPRedirectHandler'):
        assert word not in PROVIDER_SOURCE and word not in TOOL_SOURCE, word
    assert re.findall(r"https://[A-Za-z0-9./_-]+", PROVIDER_SOURCE) == [m.BUNDLE_URL]
    assert 'MAX_ATTEMPTS' not in PROVIDER_SOURCE


def test_the_collector_prints_only_fixed_lines_and_never_reads_github_sha():
    emits = re.findall(r'\bemit\((.*)', TOOL_SOURCE)
    assert emits and all(e.startswith(("f'{PREFIX} ", 'f"{PREFIX} ', 'line)')) for e in emits), emits
    assert 'print(' not in TOOL_SOURCE.replace('emit=print', '')
    assert 'print(' not in PROVIDER_SOURCE and 'logging' not in PROVIDER_SOURCE
    assert "exception={type(error).__name__}'" in TOOL_SOURCE and 'str(error)' not in TOOL_SOURCE
    assert "environ.get('GITHUB_SHA'" not in TOOL_SOURCE and 'ARTIFACT' not in TOOL_SOURCE
    assert 'environ.get(SEC_USER_AGENT_SLOT' in TOOL_SOURCE and 'del agent' in TOOL_SOURCE


def test_the_public_repository_has_no_collection_workflow():
    workflows = ROOT.parent / '.github' / 'workflows'
    assert not (workflows / 'sec-issuer-sic.yml').exists()
    for path in workflows.glob('*.yml'):
        assert 'sec_issuer_sic' not in path.read_text(), path.name
