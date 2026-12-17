import hashlib
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import public_dated_release as pdr  # noqa: E402

COMMIT = 'a' * 40


def _artifact(tmp_path, *, census_text=True, extra_series=None):
    art = tmp_path / 'art'
    art.mkdir()
    for name in pdr.INCLUDED:
        if name != pdr.MACRO_EVIDENCE:
            (art / name).write_text(json.dumps({'name': name}))
    (art / 'sec-public-inputs.json').write_text(json.dumps({'collection': {'run_day': '2026-12-16'}}))
    for name in ('forward-validation-ledger.json', 'macro-screen.json', 'news-signals.json', 'data.json',
                 'sec-m2-candidates.json', 'company-classification.json', 'app.js'):
        (art / name).write_text('{}')
    series = {'BLS:CES3000000007': {}, 'CENSUS:M3:NXA:NO:SA': {}}
    series.update(extra_series or {})
    census = [s for s in series if s.startswith('CENSUS:')]
    macro = {'schema': 'macro-evidence/2', 'series': series, 'indicators': [],
             'attributions': [{'id': 'CENSUS_API', 'text': pdr.CENSUS_ATTRIBUTION if census_text else 'x',
                               'series': census}]}
    (art / pdr.MACRO_EVIDENCE).write_text(json.dumps(macro))
    return art


def test_build_attaches_only_the_allowlist(tmp_path):
    m = pdr.build(_artifact(tmp_path), tmp_path / 'out', COMMIT, '7')
    names = {f['name'] for f in m['files']}
    assert names == set(pdr.INCLUDED)
    assert {p.name for p in (tmp_path / 'out').iterdir()} == names | {pdr.MANIFEST}
    for f in m['files']:
        assert hashlib.sha256((tmp_path / 'out' / f['name']).read_bytes()).hexdigest() == f['sha256']
    assert m['tag'] == 'public-inputs-20261216' and m['withheld'] == []


def test_macro_evidence_withheld_without_census_text(tmp_path):
    m = pdr.build(_artifact(tmp_path, census_text=False), tmp_path / 'out', COMMIT, '7')
    assert m['withheld'] == [{'name': pdr.MACRO_EVIDENCE, 'reason': 'CENSUS_ATTRIBUTION_MISSING'}]
    assert len(m['files']) == 16 and not (tmp_path / 'out' / pdr.MACRO_EVIDENCE).exists()


def test_macro_evidence_withheld_when_a_series_is_not_public(tmp_path):
    m = pdr.build(_artifact(tmp_path, extra_series={'FED:H41:UNKNOWN': {}}), tmp_path / 'out', COMMIT, '7')
    assert m['withheld'][0]['reason'] == 'MACRO_SERIES_NOT_PUBLIC'


def test_live_macro_registry_has_census_series():
    assert any(s.startswith('CENSUS:') for s in pdr.macro_sources.SERIES_IDS)


def test_required_file_missing_stops(tmp_path):
    art = _artifact(tmp_path)
    (art / 'sec-public-inputs.json').unlink()
    with pytest.raises(pdr.ReleaseError, match='REQUIRED_FILE_MISSING'):
        pdr.build(art, tmp_path / 'out', COMMIT, '7')


def test_optional_file_absent_is_skipped(tmp_path):
    art = _artifact(tmp_path)
    (art / 'qgv-official.json').unlink()
    m = pdr.build(art, tmp_path / 'out', COMMIT, '7')
    assert 'qgv-official.json' not in {f['name'] for f in m['files']}


@pytest.mark.parametrize('commit,run', [('x', '7'), (COMMIT, 'a')])
def test_bad_args_refused(tmp_path, commit, run):
    with pytest.raises(pdr.ReleaseError, match='BUILD_ARGS_INVALID'):
        pdr.build(_artifact(tmp_path), tmp_path / 'out', commit, run)


@pytest.mark.parametrize('body', [b'{}', b'{"indicators":[1]}', b'[]', b'not json', b'\xff',
                                  b'{"schema":"macro-evidence/1","series":{},"indicators":[]}',
                                  b'{"schema":"macro-evidence/1","series":{"BLS:CES3000000007":{}},"indicators":[{"series":"x"}]}',
                                  b'{"schema":"other/1","series":{"BLS:CES3000000007":{}},"indicators":[]}'])
def test_unreadable_macro_evidence_is_withheld_alone(tmp_path, body):
    art = _artifact(tmp_path)
    (art / pdr.MACRO_EVIDENCE).write_bytes(body)
    m = pdr.build(art, tmp_path / 'out', COMMIT, '7')
    assert m['withheld'] == [{'name': pdr.MACRO_EVIDENCE, 'reason': 'MACRO_EVIDENCE_INVALID'}] and len(m['files']) == 16


def test_census_sentence_only_counts_in_the_attributions_field(tmp_path):
    art = _artifact(tmp_path)
    doc = json.loads((art / pdr.MACRO_EVIDENCE).read_text())
    doc['labels'] = {'source': pdr.CENSUS_ATTRIBUTION}
    for variant in ({**doc, 'attributions': []}, {**doc, 'schema': 'macro-evidence/1', 'attributions': doc['attributions']},
                    {**doc, 'attributions': [{**doc['attributions'][0], 'series': []}]}):
        assert pdr.macro_evidence_reason(json.dumps(variant).encode()) == 'CENSUS_ATTRIBUTION_MISSING'
    assert pdr.macro_evidence_reason(json.dumps(doc).encode()) is None


def test_edition_day_comes_from_the_artifact_not_the_clock(tmp_path):
    art = _artifact(tmp_path)
    first = pdr.build(art, tmp_path / 'a', COMMIT, '7')
    second = pdr.build(art, tmp_path / 'b', COMMIT, '7')   # a retry, whatever the date then
    assert first['tag'] == second['tag'] == 'public-inputs-20261216' and first['edition_day'] == '20261216'
    assert (tmp_path / 'a' / pdr.MANIFEST).read_bytes() == (tmp_path / 'b' / pdr.MANIFEST).read_bytes()


@pytest.mark.parametrize('collection', [{}, {'run_day': '20261216'}, {'run_day': 5}, None])
def test_missing_run_day_stops(tmp_path, collection):
    art = _artifact(tmp_path)
    (art / 'sec-public-inputs.json').write_text(json.dumps({'collection': collection}))
    with pytest.raises(pdr.ReleaseError, match='EDITION_DAY_MISSING'):
        pdr.build(art, tmp_path / 'out', COMMIT, '7')


class FakeGitHub:
    def __init__(self, existing=None):
        self.release = None if existing is None else {'id': 9, 'assets': existing}
        self.uploads = []

    def __call__(self, method, url, *, data=None, headers=None, auth=True):
        if method == 'GET' and '/releases/tags/' in url:
            return (200, {}, json.dumps(self.release).encode()) if self.release else (404, {}, b'')
        if method == 'POST' and url.endswith('/releases'):
            body = json.loads(data)
            assert body['target_commitish'] == COMMIT and body['make_latest'] == 'false'
            self.release = {'id': 9, 'assets': []}
            return 201, {}, json.dumps(self.release).encode()
        if method == 'POST' and 'uploads.github.com' in url:
            self.uploads.append(url.split('name=')[1])
            return 201, {}, b'{}'
        raise AssertionError((method, url))


def _staged(tmp_path, **kw):
    pdr.build(_artifact(tmp_path, **kw), tmp_path / 'out', COMMIT, '7')
    return tmp_path / 'out'


def test_publish_creates_release_and_uploads_manifest_last(tmp_path):
    gh = FakeGitHub()
    r = pdr.publish('o/r', _staged(tmp_path), COMMIT, call=gh)
    assert r['uploaded'] == 18 and gh.uploads[-1] == pdr.MANIFEST


def test_publish_completes_an_interrupted_attempt(tmp_path):
    staged = _staged(tmp_path)
    data = (staged / 'sec-public-inputs.json').read_bytes()
    gh = FakeGitHub([{'id': 1, 'name': 'sec-public-inputs.json',
                      'digest': 'sha256:' + hashlib.sha256(data).hexdigest()}])
    r = pdr.publish('o/r', staged, COMMIT, call=gh)
    assert r['uploaded'] == 17 and 'sec-public-inputs.json' not in gh.uploads


@pytest.mark.parametrize('asset', [{'id': 1, 'name': 'sec-public-inputs.json', 'digest': 'sha256:' + '0' * 64},
                                   {'id': 1, 'name': 'forward-validation-ledger.json', 'digest': 'sha256:' + '0' * 64}])
def test_publish_never_overwrites(tmp_path, asset):
    gh = FakeGitHub([asset])
    with pytest.raises(pdr.ReleaseError, match='PUBLIC_RELEASE_EXISTS_DIFFERENT'):
        pdr.publish('o/r', _staged(tmp_path), COMMIT, call=gh)
    assert gh.uploads == []


def test_publish_refuses_a_tampered_stage(tmp_path):
    staged = _staged(tmp_path)
    (staged / 'universe-codes.json').write_text('{"changed": 1}')
    with pytest.raises(pdr.ReleaseError, match='STAGED_SHA_MISMATCH'):
        pdr.publish('o/r', staged, COMMIT, call=FakeGitHub())


def test_publish_refuses_an_extra_staged_file(tmp_path):
    staged = _staged(tmp_path)
    (staged / 'news-signals.json').write_text('{}')
    with pytest.raises(pdr.ReleaseError, match='STAGED_SET_MISMATCH'):
        pdr.publish('o/r', staged, COMMIT, call=FakeGitHub())


def test_allowlist_is_inside_the_pages_guard_names():
    import pages_artifact_guard as guard
    assert set(pdr.INCLUDED) <= guard.ALLOWED_NAMES
    held = {'forward-validation-ledger.json', 'macro-screen.json', 'news-signals.json', 'dart-disclosures.json',
            'dart-financials.json', 'company-logos.json', 'company-classification.json', 'sec-m2-candidates.json',
            'data.json', 'entities.json', 'actual-catalog.json', 'operating-display-axes.json'}
    assert not held & set(pdr.INCLUDED)
