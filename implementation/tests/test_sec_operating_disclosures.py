"""Operating-504 filing list (screen part B, owner instruction 2026-12-06): extraction from the Universe shard's submissions,
merge with the live copy, the strict reader, the tool, the guard, the workflow lines and the JS part reading the output.
Synthetic SEC data only."""
from datetime import date, datetime, timedelta, timezone
import copy
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.error

import pytest

from investment_system.product import sec_disclosures_operating as op
from investment_system.providers.sec_collection import SecResponse

ROOT = Path(__file__).resolve().parents[1]
PART = ROOT / 'src/investment_system/product/web_app_scope_parts/operating-disclosures.js'
NODE = shutil.which('node')
NOW = datetime(2026, 12, 5, 23, 0, tzinfo=timezone.utc)
CODES = op.roster_codes()
UA = 'Synthetic Tester ' + 'synthetic-contact' + chr(64) + 'example.com'


def load_tool(name):
    tools = str(ROOT / 'tools')
    if tools not in sys.path:
        sys.path.insert(0, tools)
    spec = importlib.util.spec_from_file_location('_op_' + name, ROOT / 'tools' / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def cik(n):
    return str(n).zfill(10)


def acc(n, issuer=1):
    return f'{cik(issuer)}-26-{n:06d}'


def submissions(issuer, rows):
    """rows: (form, accession, filingDate, reportDate, acceptanceDateTime, items)."""
    cols = ('form', 'accessionNumber', 'filingDate', 'reportDate', 'acceptanceDateTime', 'items', 'primaryDocument')
    recent = {c: [] for c in cols}
    for row in rows:
        for c, v in zip(cols, tuple(row) + ('doc.htm',)):
            recent[c].append(v)
    return {'cik': issuer, 'filings': {'recent': recent}}


ROWS_1 = [
    ('8-K', acc(10), '2026-11-20', '2026-11-19', '2026-11-20T21:05:00.000Z', '2.02,9.01'),
    ('8-K/A', acc(11), '2026-11-25', '2026-11-19', '2026-11-25T12:00:00.000Z', '2.02'),
    ('10-Q', acc(9), '2026-11-01', '2026-09-30', '2026-11-01T20:30:00.000Z', ''),
    ('10-Q/A', acc(12), '2026-11-28', '2026-09-30', '2026-11-28T13:00:00.000Z', ''),
    ('8-K', acc(8), '2026-10-01', '2026-10-02', '2026-10-01T13:00:00.000Z', '5.02,99.99'),  # report date after filing
    ('S-8', acc(7), '2026-11-02', '', '2026-11-02T13:00:00.000Z', ''),                      # not a listed form
    ('8-K', acc(6), '2026-06-01', '2026-06-01', '2026-06-01T13:00:00.000Z', '8.01'),        # before the lookback
    ('8-K', acc(5), '2026-12-06', '2026-12-06', '2026-12-06T13:00:00.000Z', '8.01'),        # after the acquisition
]


def links(linked=None):
    """Roster links: the first codes to synthetic CIKs (codes 0 and 1 share issuer 1, a dual class), the rest unresolved."""
    linked = linked or {0: 1, 1: 1, 2: 2, 3: 3}
    return [[code, cik(linked[i]) if i in linked else None, None if i in linked else ('IDENTITY_CONFLICT' if i == 4 else 'CIK_UNRESOLVED')]
            for i, code in enumerate(CODES)]


def stage(collected=None, failed=None, securities=None, as_of=NOW):
    collected = {cik(1): (NOW - timedelta(hours=1), op.extract(cik(1), submissions(1, ROWS_1), NOW - timedelta(hours=1)))} \
        if collected is None else collected
    return op.stage_payload(as_of=as_of, securities=securities or links(), collected=collected, failed=failed or {})


def first():
    return op.merge(None, stage(failed={cik(2): 'SEC_HTTP_404'}), as_of=NOW)


# ---- extraction --------------------------------------------------------------------------------------------------

def test_extract_keeps_listed_forms_dates_items_and_links_amendments():
    rows = op.extract(cik(1), json.dumps(submissions(1, ROWS_1)).encode(), NOW - timedelta(hours=1))
    by = {r[1]: dict(zip(op.EVENT_COLUMNS, r)) for r in rows}
    assert set(by) == {acc(10), acc(11), acc(9), acc(12), acc(8)}
    assert [r[1] for r in rows] == [acc(12), acc(11), acc(10), acc(9), acc(8)]  # latest acceptance first
    assert by[acc(10)]['classification'] == 'RESULTS' and by[acc(10)]['items'] == ['2.02', '9.01']
    assert by[acc(10)]['event_date'] == '2026-11-19' and by[acc(10)]['accepted_at'] == '2026-11-20T21:05:00Z'
    assert by[acc(11)]['amends'] == acc(10) and by[acc(12)]['amends'] == acc(9)
    assert by[acc(9)]['classification'] == 'PERIODIC_FILING' and by[acc(9)]['items'] == [] and by[acc(9)]['event_date'] is None
    assert by[acc(8)]['event_date'] is None and by[acc(8)]['items'] == ['5.02'] and by[acc(8)]['classification'] == 'OFFICERS_DIRECTORS'
    assert by[acc(10)]['filing_url'] == 'https://www.sec.gov/Archives/edgar/data/1/000000000126000010/0000000001-26-000010-index.htm'


def test_extract_ambiguous_amendment_conflicts_and_identity():
    rows = ROWS_1[:2] + [('8-K', acc(13), '2026-11-21', '2026-11-19', '2026-11-21T10:00:00.000Z', '8.01'),
                         ('6-K', acc(14), '2026-11-22', '', '2026-11-22T10:00:00.000Z', ''),
                         ('8-K', acc(15), '2026-11-23', '', '2026-11-23T10:00:00.000Z', '8.01'),
                         ('8-K', acc(15), '2026-11-23', '', '2026-11-23T10:00:00.000Z', '7.01')]
    out = {r[1]: r for r in op.extract(cik(1), submissions(1, rows), NOW)}
    assert out[acc(11)][8] is None                     # two originals on the same report date: never guessed
    assert out[acc(14)][7] == 'FOREIGN_FILING' and out[acc(14)][6] == []
    assert acc(15) not in out                          # same accession, different metadata: dropped
    with pytest.raises(ValueError):
        op.extract(cik(2), submissions(1, rows), NOW)


# ---- merge and the strict reader -------------------------------------------------------------------------------------

def test_first_publication_states_counts_and_roster():
    p = first()
    assert p['schema'] == op.SCHEMA and p['roster_size'] == 504 == len(p['securities'])
    assert p['roster_sha256'] == op.roster_sha256() and p['roster_as_of'] == '2026-12-05'
    issuers = {r[0]: r for r in p['issuers']}
    assert issuers[cik(1)] == [cik(1), 'LIVE', None, '2026-12-05T22:00:00Z', 5, 0]
    assert issuers[cik(2)] == [cik(2), 'SOURCE_FAILED', 'SEC_HTTP_404', None, None, None]
    assert issuers[cik(3)] == [cik(3), 'NOT_COLLECTED', 'NOT_YET_COLLECTED', None, None, None]
    assert len(p['events']) == 5 and p['securities'][4] == [CODES[4], None, 'IDENTITY_CONFLICT']
    assert op.require_operating_disclosures(op.parse_json(op.encode(p))) == p


def test_carry_rewindows_stale_and_failure_keeps_prior_rows():
    p = first()
    later = NOW + timedelta(days=3)
    q = op.merge(p, stage(collected={}, failed={}, as_of=later), as_of=later)
    issuers = {r[0]: r for r in q['issuers']}
    assert issuers[cik(1)][1:] == ['STALE', 'RECEIPT_DELAY', '2026-12-05T22:00:00Z', 5, 0]
    assert issuers[cik(2)][1:3] == ['SOURCE_FAILED', 'SEC_HTTP_404']
    much_later = NOW + timedelta(days=50)   # 2026-10-01 leaves the 90-day window
    r = op.merge(q, stage(collected={}, failed={cik(1): 'SEC_TRANSPORT_FAILED'}, as_of=much_later), as_of=much_later)
    issuers = {x[0]: x for x in r['issuers']}
    assert issuers[cik(1)][1:] == ['SOURCE_FAILED', 'SEC_TRANSPORT_FAILED', '2026-12-05T22:00:00Z', 4, 0]
    assert acc(8) not in {e[1] for e in r['events']}
    # Collected again: LIVE with the new rows only.
    again = NOW + timedelta(days=51)
    s = op.merge(r, stage(collected={cik(1): (again, op.extract(cik(1), submissions(1, ROWS_1), again))}, as_of=again), as_of=again)
    assert {x[0]: x for x in s['issuers']}[cik(1)][1] == 'LIVE'


def many(issuer, n, start=datetime(2026, 11, 1, 12, tzinfo=timezone.utc)):
    rows = []
    for i in range(n):
        when = start + timedelta(hours=6 * i)
        rows.append(('8-K', acc(100 + i, issuer), when.date().isoformat(), '', when.strftime('%Y-%m-%dT%H:%M:%S.000Z'), '8.01'))
    return op.extract(cik(issuer), submissions(issuer, rows), NOW)


def test_twenty_per_issuer_and_window_recount_rules():
    p = op.merge(None, stage(collected={cik(1): (NOW, many(1, 23))}), as_of=NOW)
    row = {r[0]: r for r in p['issuers']}[cik(1)]
    assert row[4:] == [23, 3] and len(p['events']) == 20
    # Next day: no retained row leaves the window, the window start moved -> the omitted count is not restated.
    nxt = NOW + timedelta(days=1)
    q = op.merge(p, stage(collected={}, as_of=nxt), as_of=nxt)
    assert {r[0]: r for r in q['issuers']}[cik(1)][1:3] == ['SOURCE_FAILED', 'WINDOW_RECOUNT_UNCONFIRMED']
    # Same day: unchanged.
    same = op.merge(p, stage(collected={}, as_of=NOW + timedelta(minutes=30)), as_of=NOW + timedelta(minutes=30))
    assert {r[0]: r for r in same['issuers']}[cik(1)][1:] == ['LIVE', None, p['issuers'][0][3], 23, 3]
    # A retained row leaves the window: every omitted (older) filing has left too.
    far = datetime(2027, 2, 1, 23, tzinfo=timezone.utc)   # window starts 2026-11-03: the 3 oldest retained rows leave
    r = op.merge(q, stage(collected={}, as_of=far), as_of=far)
    row = {x[0]: x for x in r['issuers']}[cik(1)]
    assert row[1:] == ['STALE', 'RECEIPT_DELAY', p['issuers'][0][3], 17, 0] and len(r['events']) == 17
    with pytest.raises(ValueError):   # never back in time
        op.merge(r, stage(collected={}, as_of=NOW), as_of=NOW)


def test_file_cap_round_robin_and_byte_trim(monkeypatch):
    monkeypatch.setattr(op, 'MAX_EVENTS', 25)
    linked = {i: i + 1 for i in range(4)}
    collected = {cik(n): (NOW, many(n, 10)) for n in (1, 2, 3, 4)}
    p = op.merge(None, stage(collected=collected, securities=links(linked)), as_of=NOW)
    counts = {r[0]: (r[4], r[5]) for r in p['issuers']}
    assert len(p['events']) == 25
    assert counts == {cik(1): (10, 3), cik(2): (10, 4), cik(3): (10, 4), cik(4): (10, 4)}
    size = len(op.encode(p))
    monkeypatch.setattr(op, 'MAX_BYTES', size - 1000)
    trimmed = op.merge(None, stage(collected=collected, securities=links(linked)), as_of=NOW)
    assert len(op.encode(trimmed)) <= size - 1000 and len(trimmed['events']) < 25
    assert sum(r[5] for r in trimmed['issuers']) == 40 - len(trimmed['events'])


BAD = [
    lambda p: p['events'].reverse(),
    lambda p: p['events'][0].__setitem__(9, p['events'][0][9] + '?x'),
    lambda p: p['events'][0].__setitem__(3, '2026-09-05'),
    lambda p: p['events'][0].__setitem__(4, '2026-12-05T23:00:01Z'),
    lambda p: p['events'][0].__setitem__(7, 'OTHER'),
    lambda p: p['securities'].pop(),
    lambda p: p['securities'].__setitem__(0, [CODES[1], cik(1), None]),
    lambda p: p['issuers'][0].__setitem__(4, 99),
    lambda p: p['issuers'].pop(),
    lambda p: p['issuers'][0].__setitem__(1, 'STALE'),
    lambda p: p.__setitem__('roster_sha256', 'a' * 64),
    lambda p: p.__setitem__('price', 1),
    lambda p: p['events'].append(p['events'][0]),
]


@pytest.mark.parametrize('mutate', BAD)
def test_strict_reader_fails_closed(mutate):
    p = copy.deepcopy(first())
    mutate(p)
    with pytest.raises(ValueError):
        op.require_operating_disclosures(p)


# ---- the screen part reads the producer output --------------------------------------------------------------------

def node(script, payload):
    result = subprocess.run([NODE, '-e', script], input=json.dumps(payload), capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr[-2000:]
    return json.loads(result.stdout)


@pytest.mark.skipif(NODE is None, reason='node not installed')
def test_part_b_reads_the_producer_output_and_refuses_what_python_refuses():
    p = first()
    later = NOW + timedelta(days=3)
    cases = {'valid': p, 'later': op.merge(p, stage(collected={}, as_of=later), as_of=later)}
    for i, mutate in enumerate(BAD):
        bad = copy.deepcopy(p)
        mutate(bad)
        cases[f'bad{i}'] = bad
    # The screen binds the approved roster with load(view, pin); without a pin the part reads the file's own roster_size and
    # accepts any digest (bad10, a changed roster_sha256): the producer and the guard pin the digest to the reviewed list.
    pin = {'roster_sha256': op.roster_sha256(), 'roster_size': 504}
    script = ("const api=require(%s);let s='';process.stdin.on('data',d=>s+=d).on('end',async()=>{const {cases,pin}=JSON.parse(s),out={};"
              "const read=(v,p)=>api.load({fetch:async()=>new Response(JSON.stringify(v))},p);"
              "for(const[k,v]of Object.entries(cases)){const data=await read(v,pin);"
              "out[k]=data!==null;if(k==='valid'){const a=api.select(data,%s),b=api.select(data,%s),c=api.companyEvents(data,%s);"
              "out.dual=JSON.stringify(a)===JSON.stringify(b);out.issuer=[a.state,a.count,a.omitted,a.eventCount,a.unresolvedAmendments,a.events.length];"
              "out.market=[api.select(data).state,api.select(data).count];out.failed=[api.select(data,%s).state,api.select(data,%s).count];"
              "out.unresolved=api.select(data,%s).reason;out.home=[c.totalEvents,c.events.length,c.events[0].filings.length];}"
              "if(k==='later')out.stale=api.select(data,%s).state;}"
              "out.unpinned=[await read(cases.valid,null)!==null,await read(cases.bad10,null)!==null];"
              "process.stdout.write(JSON.stringify(out));});") % tuple(json.dumps(x) for x in (
                  str(PART), CODES[0], CODES[1], CODES[0], CODES[2], CODES[2], CODES[5], CODES[0]))
    out = node(script, {'cases': cases, 'pin': pin})
    assert out.pop('valid') is True and out.pop('later') is True and out.pop('dual') is True
    assert out.pop('issuer') == ['LIVE', 5, 0, 3, 0, 5]   # 5 filings, two amendments linked to their originals
    assert out.pop('market') == ['PARTIAL', None]
    assert out.pop('failed') == ['SOURCE_FAILED', None]
    assert out.pop('unresolved') == 'CIK_UNRESOLVED'
    assert out.pop('home') == [3, 3, 2]
    assert out.pop('stale') == 'STALE'
    assert out.pop('unpinned') == [True, True]
    assert [k for k, v in out.items() if v] == [], out


# ---- tool, Universe shard hook, guard, workflows ----------------------------------------------------------------------

class Response:
    def __init__(self, url, body, status=200):
        self.url, self.body, self.status = url, body, status

    def geturl(self):
        return self.url

    def read(self, n=-1):
        return self.body if n < 0 else self.body[:n]

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


def missing(request, **_):
    raise urllib.error.HTTPError(request.full_url, 404, '', {}, None)


def live(body):
    return lambda request, **_: Response(request.full_url, body)


def broken(request, **_):
    raise urllib.error.URLError('down')


def test_tool_paths(tmp_path, capsys):
    tool = load_tool('sec_operating_disclosures')
    stage_dir, out = tmp_path / 'stage', tmp_path / 'out'
    out.mkdir()
    tool.write_stage(stage_dir, stage(failed={cik(2): 'SEC_HTTP_404'}))
    assert tool.run(out, stage_dir=stage_dir, now=lambda: NOW, open_previous=missing) == 0
    body = (out / op.FILENAME).read_bytes()
    assert op.require_operating_disclosures(op.parse_json(body))['events']
    printed = capsys.readouterr().out
    assert 'collected_issuers=1 failed_issuers=1 previous=NONE' in printed and cik(1) not in printed and 'sec.gov' not in printed
    # No stage: the live copy is carried byte for byte.
    other = tmp_path / 'other'
    other.mkdir()
    assert tool.run(other, stage_dir=tmp_path / 'none', now=lambda: NOW, open_previous=live(body)) == 1
    assert (other / op.FILENAME).read_bytes() == body and 'PREVIOUS_CARRIED' in capsys.readouterr().out
    # Preserve-only: byte for byte; unreadable live copy withholds the UI deploy; 404 writes nothing.
    keep = tmp_path / 'keep'
    keep.mkdir()
    assert tool.run(keep, preserve_only=True, open_previous=live(body)) == 0 and (keep / op.FILENAME).read_bytes() == body
    empty = tmp_path / 'empty'
    empty.mkdir()
    assert tool.run(empty, preserve_only=True, open_previous=broken) == 1
    assert tool.run(empty, preserve_only=True, open_previous=missing) == 0 and not any(empty.iterdir())
    # An invalid live copy is never carried, and the stage alone never replaces it (#718 Codex): nothing is written.
    assert tool.run(empty, preserve_only=True, open_previous=live(b'{"price":1}')) == 0 and not any(empty.iterdir())
    assert tool.run(empty, stage_dir=stage_dir, now=lambda: NOW, open_previous=live(b'{"price":1}')) == 1
    assert not any(empty.iterdir()) and 'PREVIOUS_DISCARDED nothing_written' in capsys.readouterr().out


# ---- #718 Codex: only a confirmed 404 starts a first publication; any other previous-copy failure keeps the live copy ----

EARLIER = NOW - timedelta(days=1)


def server_error(request, **_):
    raise urllib.error.HTTPError(request.full_url, 503, '', {}, None)


def reset(request, **_):
    raise OSError('connection reset')


def redirected(request, **_):
    return Response(request.full_url + '-moved', b'{}')


def other_status(request, **_):
    return Response(request.full_url, b'{}', status=203)


def live_three(when=EARLIER):
    """The live copy after earlier shards: issuers 1, 2 and 3 collected (three LIVE issuers)."""
    collected = {cik(n): (when, op.extract(cik(n), submissions(n, ROWS_1 if n == 1 else []), when)) for n in (1, 2, 3)}
    return op.encode(op.merge(None, stage(collected=collected, as_of=when), as_of=when))


@pytest.mark.parametrize('opener', [reset, broken, server_error, redirected, other_status, live(b'{"price":1}'),
                                    live(b'not json'), live(b'{}')])
def test_a_previous_copy_failure_other_than_404_writes_nothing(tmp_path, capsys, opener):
    # Reproduction of the Codex case: today's shard holds issuer 1 only; before the fix an unreadable live copy built a new
    # file from the stage alone (issuer 1 LIVE, issuers 2 and 3 NOT_COLLECTED) that replaced the other shards' rows.
    tool = load_tool('sec_operating_disclosures')
    stage_dir, out = tmp_path / 'stage', tmp_path / 'out'
    out.mkdir()
    tool.write_stage(stage_dir, stage())
    assert tool.run(out, stage_dir=stage_dir, now=lambda: NOW, open_previous=opener) == 1
    printed = capsys.readouterr().out
    assert not any(out.iterdir())
    assert 'nothing_written' in printed and 'collected_issuers' not in printed and 'http' not in printed


def test_only_a_confirmed_404_starts_a_first_publication(tmp_path, capsys):
    tool = load_tool('sec_operating_disclosures')
    stage_dir, out = tmp_path / 'stage', tmp_path / 'out'
    out.mkdir()
    tool.write_stage(stage_dir, stage())
    assert tool.run(out, stage_dir=stage_dir, now=lambda: NOW, open_previous=missing) == 0
    states = {r[0]: r[1] for r in op.parse_json((out / op.FILENAME).read_bytes())['issuers']}
    assert (states[cik(1)], states[cik(2)], states[cik(3)]) == ('LIVE', 'NOT_COLLECTED', 'NOT_COLLECTED')
    assert 'previous=NONE' in capsys.readouterr().out
    # With the live copy readable, the same stage keeps issuers 2 and 3 as they were (carried, never NOT_COLLECTED).
    kept = tmp_path / 'kept'
    kept.mkdir()
    assert tool.run(kept, stage_dir=stage_dir, now=lambda: NOW, open_previous=live(live_three())) == 0
    rows = {r[0]: r for r in op.parse_json((kept / op.FILENAME).read_bytes())['issuers']}
    assert rows[cik(2)][3] == rows[cik(3)][3] == EARLIER.strftime('%Y-%m-%dT%H:%M:%SZ')


def pages(body=None, failure=None):
    """The live Pages site for the deploy's freshness guard: only the operating file (every other file 404)."""
    source = load_tool('sec_operating_disclosures').SOURCE

    def opener(request, **_):
        if request.full_url.split('?', 1)[0] == source:
            if failure is not None:
                return failure(request)
            if body is not None:
                return Response(request.full_url, body)
        raise urllib.error.HTTPError(request.full_url, 404, '', {}, None)
    return opener


def freshness(folder, site, capsys):
    capsys.readouterr()
    code = load_tool('pages_freshness_guard').run(folder, open_response=site,
                                                  environ={'GITHUB_RUN_ID': '7', 'GITHUB_RUN_ATTEMPT': '1'})
    return code, capsys.readouterr().out


def test_deploy_freshness_guard_keeps_the_live_copy(tmp_path, capsys):
    tool = load_tool('sec_operating_disclosures')
    stage_dir = tmp_path / 'stage'
    tool.write_stage(stage_dir, stage())
    body = live_three()
    line = 'PAGES_FRESHNESS file=sec-disclosures-operating.json section=issuers '
    # (1) The producer could not read the live copy and wrote nothing: the deploy is refused, the live copy stays.
    empty = tmp_path / 'empty'
    empty.mkdir()
    assert tool.run(empty, stage_dir=stage_dir, now=lambda: NOW, open_previous=reset) == 1
    code, out = freshness(empty, pages(body), capsys)
    assert code == 1 and line + 'verdict=REFUSED kind=MISSING compared=0 regressed=0' in out
    # (2) A file built from the stage alone over a valid live copy (the pre-fix output) is refused issuer by issuer.
    partial = tmp_path / 'partial'
    partial.mkdir()
    assert tool.run(partial, stage_dir=stage_dir, now=lambda: NOW, open_previous=missing) == 0
    code, out = freshness(partial, pages(body), capsys)
    assert code == 1 and line + 'verdict=REFUSED kind=ROWS compared=3 regressed=2' in out
    for n in (2, 3):
        assert f'PAGES_FRESHNESS_REGRESSION file={op.FILENAME} section=issuers cik={cik(n)} kind=LOST_RECORD artifact=NONE' in out
    # (3) An earlier acquisition than the live one is refused (OLDER).
    older = tmp_path / 'older'
    older.mkdir()
    (older / op.FILENAME).write_bytes(live_three(EARLIER - timedelta(days=1)))
    code, out = freshness(older, pages(body), capsys)
    assert code == 1 and line + 'verdict=REFUSED kind=ROWS compared=3 regressed=3' in out and 'kind=OLDER' in out
    # (4) The normal merge on the readable live copy passes.
    merged = tmp_path / 'merged'
    merged.mkdir()
    assert tool.run(merged, stage_dir=stage_dir, now=lambda: NOW, open_previous=live(body)) == 0
    code, out = freshness(merged, pages(body), capsys)
    assert code == 0 and line + 'verdict=PASS kind=ROWS compared=3 regressed=0' in out
    # (5) An artifact file failing the strict reader is refused over a valid live copy.
    bad = tmp_path / 'bad'
    bad.mkdir()
    (bad / op.FILENAME).write_bytes(b'{"price":1}')
    code, out = freshness(bad, pages(body), capsys)
    assert code == 1 and line + 'verdict=REFUSED kind=ARTIFACT_INVALID' in out
    # (6) An invalid live copy: the producer wrote nothing and the file alone is withheld; the deploy goes on.
    code, out = freshness(empty, pages(b'{"price":1}'), capsys)
    assert code == 0 and f'PAGES_FRESHNESS_PUBLICATION_WITHHELD file={op.FILENAME} kind=LIVE_INVALID deploy=CONTINUES' in out
    # (7) Live 404: a first publication or no file passes, and no check is counted for it.
    for folder in (empty, partial):
        code, out = freshness(folder, pages(), capsys)
        assert code == 0 and line + 'verdict=NO_LIVE kind=NO_LIVE' in out
        assert 'PAGES_FRESHNESS_PASS checks=11 refused=0 no_live=11 ' in out  # the other 11 checks, none added
    # (8) An unreachable live read is refused.
    code, out = freshness(merged, pages(body, failure=server_error), capsys)
    assert code == 1 and f'PAGES_FRESHNESS_LIVE_UNREACHABLE file={op.FILENAME} deploy=REFUSED' in out


ISSUERS = {'0000000001': ('ADBE', 'Nasdaq'), '0000000002': ('BRK-B', 'NYSE'), '0000000003': ('MMM', 'NYSE')}


def test_universe_shard_writes_the_stage_from_the_same_submissions(tmp_path, capsys):
    shares = load_tool('sec_universe_shares')
    from investment_system.providers.sec_universe_collection import universe_registry, daily_partition
    ticker = json.dumps({'fields': ['cik', 'name', 'ticker', 'exchange'],
                         'data': [[int(c), 'Synthetic', t, e] for c, (t, e) in ISSUERS.items()]}).encode()
    registry = universe_registry(ticker)
    day = next(date(2026, 12, 1) + timedelta(days=i) for i in range(7)
               if any(x.cik == cik(1) for x in daily_partition(registry, shard_count=7, shard_index=(date(2026, 12, 1) + timedelta(days=i)).toordinal() % 7)))
    when = datetime(day.year, day.month, day.day, 22, 30, tzinfo=timezone.utc)
    rows = [('8-K', acc(10), (day - timedelta(days=3)).isoformat(), (day - timedelta(days=3)).isoformat(),
             (day - timedelta(days=3)).isoformat() + 'T21:00:00.000Z', '2.02,9.01')]
    calls = []

    def transport(url, *, headers, timeout, max_body_bytes):
        calls.append(url)
        if url.endswith('company_tickers_exchange.json'):
            return SecResponse(200, ticker, final_url=url)
        if '/Archives/' in url:
            return SecResponse(404, b'', final_url=url)
        number = url.split('CIK')[-1].split('.')[0]
        if 'companyfacts' in url:
            return SecResponse(200, json.dumps({'cik': int(number), 'facts': {}}).encode(), final_url=url)
        return SecResponse(200, json.dumps(submissions(int(number), rows if number == cik(1) else [])).encode(), final_url=url)

    clock = [0.0]
    kwargs = {'transport': transport, 'sleep': lambda s: clock.__setitem__(0, clock[0] + s), 'monotonic': lambda: clock[0],
              'now': lambda: when}
    stage_dir, out = tmp_path / 'stage', tmp_path / 'out'
    out.mkdir()
    code = shares.run(out, live=True, environ={'SEC_USER_AGENT': UA}, now=lambda: when, client_kwargs=kwargs,
                      open_previous=missing, operating_stage=stage_dir)
    printed = capsys.readouterr().out
    assert code == 0 and 'SEC_OPERATING_DISCLOSURES STAGE_WRITTEN' in printed
    assert op.FILENAME not in {p.name for p in out.iterdir()}        # the stage never sits in the artifact
    tool = load_tool('sec_operating_disclosures')
    staged = tool.read_stage(stage_dir)
    assert staged['collected'][cik(1)]['events'][0][1] == acc(10)
    before = len(calls)
    assert tool.run(out, stage_dir=stage_dir, now=lambda: when, open_previous=missing) == 0
    assert len(calls) == before                                          # no SEC request in the producer
    p = op.require_operating_disclosures(json.loads((out / op.FILENAME).read_text()))
    assert {r[0]: r[1] for r in p['securities'] if r[1]}.get('NASDAQ:ADBE') == cik(1)


def test_guard_allows_the_file_and_refuses_a_tampered_one(tmp_path):
    guard = load_tool('pages_artifact_guard')
    builder = load_tool('build_pages_cockpit')
    site = tmp_path / 'site'
    builder.build_public_cockpit(site)
    assert op.FILENAME in guard.ALLOWED_NAMES and op.FILENAME not in guard.APPROVED_SHA256
    (site / op.FILENAME).write_bytes(op.encode(first()))
    assert guard.scan_artifact(site)['pages_artifact_guard'] == 'PASS'
    bad = first()
    bad['events'][0][3] = '2026-01-01'
    (site / op.FILENAME).write_bytes(op.encode(bad))
    receipt = guard.scan_artifact(site)
    assert receipt['violations'] == {'operating_disclosures_boundary': 1}
    bad = first()
    bad['issuers'][0].append({'price': 1})
    (site / op.FILENAME).write_bytes(op.encode(bad))
    receipt = guard.scan_artifact(site)
    assert receipt['violations'].get('sensitive_json_fields') and receipt['violations'].get('operating_disclosures_boundary')


def test_workflows_add_the_stage_flag_one_producer_step_and_one_preserve_line():
    daily = (ROOT.parent / '.github/workflows/sec-daily-public-inputs.yml').read_text()
    pages = (ROOT.parent / '.github/workflows/cockpit-pages.yml').read_text()
    shard = 'python implementation/tools/sec_universe_shares.py --live --out "$RUNNER_TEMP/public-cockpit" --operating-stage "$RUNNER_TEMP/operating-disclosures-stage" $ALL_SHARDS_FLAG'
    produce = 'python implementation/tools/sec_operating_disclosures.py --stage "$RUNNER_TEMP/operating-disclosures-stage" --out "$RUNNER_TEMP/public-cockpit"'
    assert daily.count(shard) == 1 and daily.count(produce) == 1
    assert daily.index(shard) < daily.index(produce) < daily.index('actions/upload-pages-artifact')
    step = daily[daily.rindex('- name:', 0, daily.index(produce)):daily.index(produce) + 600]
    assert 'continue-on-error: true' in step and 'secrets.' not in step and 'pages_artifact_guard.py' in step
    assert pages.count('sec_operating_disclosures.py --preserve-only --out "$RUNNER_TEMP/public-cockpit"') == 1
    assert pages.index('sec_operating_disclosures.py --preserve-only') < pages.index('actions/upload-pages-artifact')


@pytest.mark.parametrize("count", [20, 21, 23, 24])
@pytest.mark.parametrize("failure", ["SEC_HTTP_404", "SEC_TRANSPORT_FAILED"])
@pytest.mark.parametrize("order", [1, -1])
@pytest.mark.parametrize("hours", [48, 49])
def test_uncollected_window_recount_cannot_clear_source_failure(count, failure, order, hours):
    issuer = cik(1)

    def step(previous, at, *, failed=None, collected=None):
        update = stage(collected=collected or {}, failed=failed, as_of=at)
        return op.merge(previous, update, as_of=at)

    events = many(1, count, NOW - timedelta(days=89, hours=11))[::order]
    initial = step(None, NOW, collected={issuer: (NOW, events)})
    failed = step(initial, NOW + timedelta(minutes=30), failed={issuer: failure})
    midway = step(failed, NOW + timedelta(days=1))
    end = NOW + timedelta(hours=hours)
    direct = step(failed, end)
    via_midway = step(midway, end)
    assert direct['events'] == via_midway['events']
    for snapshot in (midway, direct, via_midway):
        row = next(r for r in snapshot['issuers'] if r[0] == issuer)
        assert row[1:3] == ['SOURCE_FAILED', failure]
    received = end + timedelta(hours=1)
    recovered = step(via_midway, received, collected={issuer: (received, [])})
    row = next(r for r in recovered['issuers'] if r[0] == issuer)
    assert row[1:3] == ['LIVE', None]
    assert row[4:] == [0, 0]
