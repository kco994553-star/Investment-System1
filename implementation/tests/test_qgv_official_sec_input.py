"""Pinned SEC input of the central QGV publication (owner approval 2026-12-06, A-2).

`sec-qgv2-official.json` = the exact `sec-qgv2.json` bytes the publication in the same artifact was scored from, published beside
the daily-refreshed live `sec-qgv2.json` so the QGV detail screen part can show the raw factors of that publication. The part's
check (sha256, as_of, calc_version equal to `inputs[0]`) is unchanged; only the file it reads is this one.

- qgv_official.require_sec_input: exact bytes only (sha256 = inputs[0].sha256, strict sec-qgv2 reader, as_of / calc_version);
- tools/qgv_official_publish.py: written last for the publication then in the artifact (this run's bytes for NEW / KEPT_SAME_ID,
  the live copy beside a kept publication), absent otherwise; --preserve-only carries the live copy the same way;
- tools/pages_artifact_guard.py: an allowed optional name with the strict sec-qgv2 validator and the cross-file pin check (both
  modes); no publication beside it -> refused;
- tools/pages_freshness_guard.py: present -> must be the artifact publication's pinned input (PIN_MISMATCH refused); absent
  while the live site serves that same publication's input -> MISSING refused; otherwise absent -> no line, no verdict;
- only a confirmed 404 of the live input means "absent": any other read failure withholds the manual deploy (exit 1).

Synthetic payloads (tests/test_qgv_official.py builders), no network.
"""
import json
import shutil
import tarfile
from collections import Counter

import pytest

from investment_system.qgv import qgv_official as qo
from investment_system.universe import sec_qgv2
from tests.test_public_price_boundary import prohibit_network  # noqa: F401  (autouse: every test here is offline)
from tests.test_qgv_official import KEY, NOW, base_payload, build, synthetic_day, tool as publisher
from tests.test_qgv_official_guards import ARTIFACT_GUARD, _tar
from tests.test_pages_freshness_guard import guard, served, write

SEC = qo.SEC_INPUT_FILENAME


@pytest.fixture(scope='module')
def pinned():
    """(official, pinned bytes): the publication of tests/test_qgv_official.build pins json.dumps(payload)."""
    payload = base_payload()
    o = build(payload)[0]
    o['times']['verified_at'] = qo.iso(NOW)
    qo.require_qgv_official(o)
    return o, json.dumps(payload).encode()


@pytest.fixture(scope='module')
def site(tmp_path_factory):
    out = tmp_path_factory.mktemp('cockpit') / 'site'
    from tests.test_qgv_official_guards import _load
    _load('build_pages_cockpit').build_public_cockpit(out)
    return out


def _other_bytes(body):
    """The same sec-qgv2 content in other bytes (a valid file, another sha256)."""
    return json.dumps(json.loads(body), indent=1).encode()


# ---- the validator ------------------------------------------------------------------------------------------------------
def test_require_sec_input_accepts_only_the_pinned_bytes(pinned):
    official, body = pinned
    assert SEC == 'sec-qgv2-official.json' and SEC != sec_qgv2.FILENAME
    assert qo.require_sec_input(official, body)['as_of'] == official['inputs'][0]['as_of']
    for bad in (body + b'\n', _other_bytes(body), b'{}', b'', 'text'):
        with pytest.raises(ValueError, match='SEC_INPUT_PIN_INVALID'):
            qo.require_sec_input(official, bad)
    # the right hash is not enough: as_of and calc_version must be the pinned ones too (and the file name)
    for field, value in (('as_of', '2026-01-01T00:00:00Z'), ('calc_version', 'qgv2-calc/2026-10-23.0'), ('file', 'x.json')):
        other = json.loads(json.dumps(official))
        other['inputs'][0][field] = value
        with pytest.raises(ValueError, match='SEC_INPUT_PIN_INVALID'):
            qo.require_sec_input(other, body)
    with pytest.raises(ValueError, match='SEC_INPUT_PIN_INVALID'):
        qo.require_sec_input(None, body)


# ---- the publisher ------------------------------------------------------------------------------------------------------
def _artifact(tmp_path, body):
    out = tmp_path / 'artifact'
    out.mkdir()
    (out / sec_qgv2.FILENAME).write_bytes(body)
    parser = tmp_path / 'parser'
    parser.write_text('')
    return out, str(parser)


def _run(out, parser, *, previous=None, previous_sec_input=None, day=None, fail=None):
    def fetch_day(keys, basis, parser=None, workdir=None):
        if fail:
            from investment_system.providers import iex_hist
            raise iex_hist.IexHistError(fail)
        return day
    return publisher.run(out=out, parser=parser, monthend_stamp='20261023', monthend_shards=6, previous=previous, raw_token='t',
                         hmac_key=KEY, now=NOW, workdir=out.parent / 'w', fetch_day=fetch_day, read_store=lambda s, n: {},
                         clock=lambda: NOW, previous_sec_input=previous_sec_input)


def test_publisher_pins_this_runs_bytes_then_carries_the_live_copy_beside_a_kept_publication(tmp_path):
    payload = base_payload()
    first = sec_qgv2.encode(payload)
    out, parser = _artifact(tmp_path, first)
    s = _run(out, parser, day=synthetic_day(payload))
    assert (s['published'], s['sec_input']) == ('NEW', 'PINNED')
    assert (out / SEC).read_bytes() == first == (out / sec_qgv2.FILENAME).read_bytes()
    official = qo.parse((out / qo.FILENAME).read_bytes())
    assert official['inputs'][0]['sha256'] == qo.sha256_bytes((out / SEC).read_bytes())
    live, live_sec = tmp_path / 'live.json', tmp_path / 'live-sec.json'
    live.write_bytes((out / qo.FILENAME).read_bytes())
    live_sec.write_bytes(first)
    # next day: sec-qgv2.json is refreshed (other bytes) and the IEX day fails: the publication is kept, so is its input
    (out / sec_qgv2.FILENAME).write_bytes(_other_bytes(first))
    s = _run(out, parser, previous=str(live), previous_sec_input=str(live_sec), fail='MD5_MISMATCH')
    assert (s['published'], s['sec_input']) == ('KEPT_LAST_GOOD', 'PINNED') and (out / SEC).read_bytes() == first
    # without a live copy of the input (first deploy of this rule) the kept publication goes out without it
    s = _run(out, parser, previous=str(live), previous_sec_input=None, fail='MD5_MISMATCH')
    assert (s['published'], s['sec_input']) == ('KEPT_LAST_GOOD', 'NONE') and not (out / SEC).exists()
    # a live copy that is not the pinned input is never carried
    live_sec.write_bytes(_other_bytes(first))
    s = _run(out, parser, previous=str(live), previous_sec_input=str(live_sec), fail='MD5_MISMATCH')
    assert s['sec_input'] == 'NONE' and not (out / SEC).exists()
    # no publication at all: a stale file in the folder is removed
    (out / SEC).write_bytes(first)
    s = _run(out, parser, fail='MD5_MISMATCH')
    assert (s['published'], s['sec_input']) == ('NONE', 'NONE') and not (out / SEC).exists()


def test_publisher_same_id_keeps_the_pin_from_this_runs_identical_bytes(tmp_path):
    payload = base_payload()
    body = sec_qgv2.encode(payload)
    out, parser = _artifact(tmp_path, body)
    day = synthetic_day(payload)
    assert _run(out, parser, day=day)['published'] == 'NEW'
    live = tmp_path / 'live.json'
    live.write_bytes((out / qo.FILENAME).read_bytes())
    s = _run(out, parser, previous=str(live), day=day)
    assert (s['published'], s['sec_input']) == ('KEPT_SAME_ID', 'PINNED') and (out / SEC).read_bytes() == body


def test_preserve_carries_the_pinned_input_only_beside_the_kept_publication(tmp_path, pinned):
    official, body = pinned
    live, status, live_sec = tmp_path / 'live.json', tmp_path / 'status.json', tmp_path / 'live-sec.json'
    live.write_bytes(qo.encode(official))
    live_sec.write_bytes(body)
    status.write_text('{}')
    dest = tmp_path / 'manual'
    dest.mkdir()
    assert publisher.preserve(dest, str(live), str(status), previous_sec_input=str(live_sec)) == qo.FILENAME + '+' + SEC
    assert (dest / SEC).read_bytes() == body
    live_sec.write_bytes(_other_bytes(body))                                   # not the pinned bytes
    assert publisher.preserve(dest, str(live), str(status), previous_sec_input=str(live_sec)) == qo.FILENAME
    assert not (dest / SEC).exists()
    live_sec.write_bytes(body)
    live.write_text('{"broken":1}')                                            # no publication kept -> no input either
    assert publisher.preserve(dest, str(live), str(status), previous_sec_input=str(live_sec)) == 'NONE'
    assert not (dest / SEC).exists()


def test_main_reads_the_live_pinned_input_from_the_pages_site_by_default():
    assert publisher.LIVE_SEC_INPUT_URL == publisher.PAGES + 'sec-qgv2-official.json'
    src = (publisher.ROOT / 'tools/qgv_official_publish.py').read_text()
    assert "default=LIVE_SEC_INPUT_URL" in src and 'previous_sec_input=a.previous_sec_input or None' in src


# ---- pages_artifact_guard ------------------------------------------------------------------------------------------------
def test_guard_allows_the_name_optionally_with_the_strict_reader():
    assert SEC in ARTIFACT_GUARD.ALLOWED_NAMES and SEC not in ARTIFACT_GUARD.APPROVED_SHA256
    assert ARTIFACT_GUARD.PUBLIC_SCORE_PATHS.keys() == {qo.FILENAME}           # no new sensitive-key exception
    violations = Counter()
    ARTIFACT_GUARD._check_payload(SEC, b'{"schema":"x"}', violations)
    assert violations == Counter({'qgv_official_sec_input_boundary': 1})


def _scan_both(folder, tmp_path):
    receipt = ARTIFACT_GUARD.scan_artifact(folder)
    assert ARTIFACT_GUARD.validate_pages_tar(_tar(folder, tmp_path / (folder.name + '.tar'))) == receipt
    return receipt


def test_guard_pin_check_in_directory_and_tar_mode(tmp_path, site, pinned):
    official, body = pinned

    def artifact(name, files):
        folder = tmp_path / name
        shutil.copytree(site, folder)
        for n, b in files.items():
            (folder / n).write_bytes(b)
        return folder
    ok = _scan_both(artifact('ok', {qo.FILENAME: qo.encode(official), SEC: body}), tmp_path)
    assert ok['pages_artifact_guard'] == 'PASS' and ok['violations'] == {}
    assert ok['files_scanned'] == sum(1 for _ in site.iterdir()) + 2
    # the publication alone still passes (the input is optional)
    assert _scan_both(artifact('alone', {qo.FILENAME: qo.encode(official)}), tmp_path)['pages_artifact_guard'] == 'PASS'
    # an input without the publication, another valid sec-qgv2 file, or one beside an invalid publication: refused
    for name, files, expected in (
            ('orphan', {SEC: body}, {'qgv_official_sec_input_pin': 1}),
            ('other', {qo.FILENAME: qo.encode(official), SEC: _other_bytes(body)}, {'qgv_official_sec_input_pin': 1}),
            ('broken', {qo.FILENAME: b'{}', SEC: body}, {'qgv_official_boundary': 1, 'qgv_official_sec_input_pin': 1})):
        receipt = _scan_both(artifact(name, files), tmp_path)
        assert receipt['pages_artifact_guard'] == 'FAIL' and receipt['violations'] == expected, name


# ---- pages_freshness_guard ------------------------------------------------------------------------------------------------
def _pin_line(out):
    lines = [l for l in out.splitlines() if l.startswith(f'PAGES_FRESHNESS file={SEC} ')]
    return dict(p.split('=', 1) for p in lines[0].split()[1:]) if lines else None


def test_freshness_guard_checks_the_pin_only_when_the_file_is_present(tmp_path, capsys, pinned):
    official, body = pinned
    live = qo.encode(official)
    code, out = guard(write(tmp_path / 'a', {qo.FILENAME: live, SEC: body}), served({qo.FILENAME: live}), capsys)
    assert code == 0 and _pin_line(out) == {'file': SEC, 'section': 'pin', 'verdict': 'PASS', 'kind': 'PINNED'}
    assert ' checks=' in out
    code, out = guard(write(tmp_path / 'b', {qo.FILENAME: live}), served({qo.FILENAME: live}), capsys)
    assert code == 0 and _pin_line(out) is None                              # absent: no line, no verdict
    for name, files in (('c', {qo.FILENAME: live, SEC: _other_bytes(body)}), ('d', {SEC: body})):
        code, out = guard(write(tmp_path / name, files), served({qo.FILENAME: live}), capsys)
        assert code == 1 and _pin_line(out) == {'file': SEC, 'section': 'pin', 'verdict': 'REFUSED', 'kind': 'PIN_MISMATCH'}, name
    # an artifact file that is the pinned input passes whatever the live copy is (a broken live copy is not compared)
    site = served({qo.FILENAME: live, SEC: b'{not json'})
    code, out = guard(write(tmp_path / 'e', {qo.FILENAME: live, SEC: body}), site, capsys)
    assert code == 0 and _pin_line(out)['kind'] == 'PINNED'


def test_freshness_guard_refuses_dropping_a_live_input_of_the_same_publication(tmp_path, capsys, pinned):
    """Codex review of #719: the live site serves the valid input of the publication the artifact carries, but the artifact
    lacks it (a passing read failure of the producer) -> MISSING, refused, so the published input is never dropped."""
    official, body = pinned
    live = qo.encode(official)
    code, out = guard(write(tmp_path / 'a', {qo.FILENAME: live}), served({qo.FILENAME: live, SEC: body}), capsys)
    assert code == 1 and _pin_line(out) == {'file': SEC, 'section': 'pin', 'verdict': 'REFUSED', 'kind': 'MISSING'}
    assert 'PAGES_FRESHNESS_REFUSED ' in out
    # live 404, a broken live copy or a live copy that is not this publication's input: nothing required (no line, no verdict)
    for name, live_sec in (('b', None), ('c', b'{not json'), ('d', _other_bytes(body))):
        site = served({qo.FILENAME: live, **({} if live_sec is None else {SEC: live_sec})})
        code, out = guard(write(tmp_path / name, {qo.FILENAME: live}), site, capsys)
        assert code == 0 and _pin_line(out) is None, name
    # an artifact without any publication does not need the input either
    code, out = guard(write(tmp_path / 'e', {}), served({SEC: body}), capsys)
    assert _pin_line(out) is None


def test_freshness_guard_refuses_when_the_live_input_cannot_be_read(tmp_path, capsys, pinned):
    import urllib.error
    from tests.test_pages_freshness_guard import Site
    official, body = pinned
    live = qo.encode(official)

    class Down(Site):
        def __call__(self, request, **kw):
            if SEC in request.full_url:
                raise urllib.error.HTTPError(request.full_url, 503, '', {}, None)
            return super().__call__(request, **kw)
    code, out = guard(write(tmp_path / 'a', {qo.FILENAME: live, SEC: body}), Down({qo.FILENAME: live}), capsys)
    assert code == 1 and out == f'PAGES_FRESHNESS_LIVE_UNREACHABLE file={SEC} deploy=REFUSED\n'


def test_preserve_never_reads_a_failed_live_input_as_absent(tmp_path, pinned):
    """Codex review of #719: the publication reads fine and only the input read fails (not a 404): --preserve-only returns
    SEC_INPUT_LIVE_UNREACHABLE and main exits 1 (the manual deploy is withheld); a confirmed 404 is the only "absent"."""
    from tests.test_qgv_official import pages
    official, body = pinned
    live = qo.encode(official)
    dest = tmp_path / 'manual'
    dest.mkdir()
    for failure in ('timeout', 500, 503, 'redirect', 403):
        o = pages({qo.FILENAME: [live], qo.STATUS_FILENAME: [404], SEC: [failure]})
        assert publisher.preserve(dest, publisher.LIVE_URL, publisher.LIVE_STATUS_URL, previous_sec_input=publisher.LIVE_SEC_INPUT_URL,
                                  open_response=o, sleep=lambda s: None) == publisher.SEC_INPUT_LIVE_UNREACHABLE, failure
        assert not (dest / SEC).exists()
    o = pages({qo.FILENAME: [live], qo.STATUS_FILENAME: [404], SEC: [500, 'timeout', body]})     # recovers on a retry
    assert publisher.preserve(dest, publisher.LIVE_URL, publisher.LIVE_STATUS_URL, previous_sec_input=publisher.LIVE_SEC_INPUT_URL,
                              open_response=o, sleep=lambda s: None) == qo.FILENAME + '+' + SEC
    assert (dest / SEC).read_bytes() == body
    o = pages({qo.FILENAME: [live], qo.STATUS_FILENAME: [404], SEC: [404]})                      # confirmed 404: absent, exit 0
    assert publisher.preserve(dest, publisher.LIVE_URL, publisher.LIVE_STATUS_URL, previous_sec_input=publisher.LIVE_SEC_INPUT_URL,
                              open_response=o, sleep=lambda s: None) == qo.FILENAME
    assert not (dest / SEC).exists()


def test_preserve_only_main_exits_1_when_the_live_input_cannot_be_read(tmp_path, pinned, monkeypatch, capsys):
    official, body = pinned
    out = tmp_path / 'out'
    out.mkdir()
    monkeypatch.setattr(publisher, 'preserve', lambda *a, **k: publisher.SEC_INPUT_LIVE_UNREACHABLE)
    assert publisher.main(['--out', str(out), '--preserve-only']) == 1
    assert capsys.readouterr().out == 'QGV_OFFICIAL preserve=SEC_INPUT_LIVE_UNREACHABLE\n'
    monkeypatch.setattr(publisher, 'preserve', lambda *a, **k: qo.FILENAME)
    assert publisher.main(['--out', str(out), '--preserve-only']) == 0


def test_daily_run_reports_an_unreachable_live_input(tmp_path, pinned):
    from tests.test_qgv_official import pages
    payload = base_payload()
    first = sec_qgv2.encode(payload)
    out, parser = _artifact(tmp_path, first)
    assert _run(out, parser, day=synthetic_day(payload))['published'] == 'NEW'
    live = (out / qo.FILENAME).read_bytes()
    (out / sec_qgv2.FILENAME).write_bytes(_other_bytes(first))
    s = publisher.run(out=out, parser=parser, monthend_stamp='20261023', monthend_shards=6, previous=publisher.LIVE_URL,
                      raw_token='t', hmac_key=KEY, now=NOW, workdir=out.parent / 'w',
                      fetch_day=lambda *a, **k: (_ for _ in ()).throw(__import__('investment_system.providers.iex_hist',
                                                                                     fromlist=['x']).IexHistError('MD5_MISMATCH')),
                      read_store=lambda s, n: {}, clock=lambda: NOW, sleep=lambda s: None,
                      open_response=pages({qo.FILENAME: [live], SEC: [503]}), previous_sec_input=publisher.LIVE_SEC_INPUT_URL)
    assert (s['published'], s['sec_input']) == ('KEPT_LAST_GOOD', 'LIVE_UNREACHABLE') and not (out / SEC).exists()


# ---- the workflow and the screen part -------------------------------------------------------------------------------------
def test_the_v_step_removes_the_input_with_the_v_files():
    text = (publisher.ROOT.parent / '.github/workflows/sec-daily-public-inputs.yml').read_text()
    assert 'rm -f "$RUNNER_TEMP"/public-cockpit/.qgv-official* "$RUNNER_TEMP"/public-cockpit/.sec-qgv2-official*; }' in text
    assert ('rm -f "$RUNNER_TEMP/public-cockpit/qgv-official.json" "$RUNNER_TEMP/public-cockpit/qgv-official-status.json" '
            '"$RUNNER_TEMP/public-cockpit/sec-qgv2-official.json"; refused=1; }') in text


def test_the_screen_part_reads_the_pinned_file_and_keeps_its_check():
    part = (publisher.ROOT / 'src/investment_system/product/web_app_scope_parts/qgv-detail.js').read_text()
    assert "const SEC_FILE = 'sec-qgv2-official.json';" in part
    assert "if (hex !== pin.sha256) return { state: 'SOURCE_VERSION_DIFFERS' };" in part
    assert 'source.as_of !== pin.as_of || source.calc_version !== pin.calc_version' in part
