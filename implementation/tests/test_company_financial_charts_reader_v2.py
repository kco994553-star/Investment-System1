"""The screen's chart reader (web_app_scope_parts/company-financial-charts.js) against the producer's schema-2 format.

decodeV2 in the reader is a port of restore_v1_document; these tests hold the two together: every valid schema-2
document the producer can write decodes to exactly the producer's own v1 projection, and every document the producer
calls INVALID is refused by the reader (decodeV2 or the schema-1 checks after it). Restated values carry
`restated: true` (owner 12/16: the latest value with a 「정정됨」 mark) and nothing else differs.
"""
import copy
import json
from pathlib import Path
import shutil
import subprocess

import pytest

from investment_system.universe import company_financial_charts as cfc
from tests.test_company_financial_charts import (BAD, CIK, FORMAT_EXAMPLE_TRENDS, _restated_v2_with_original_only_row,
                                                 _same_filing_facts, document, mixed_kwargs, trends)

PART = Path(__file__).resolve().parents[1] / 'src/investment_system/product/web_app_scope_parts/company-financial-charts.js'
NODE = shutil.which('node')
pytestmark = pytest.mark.skipif(NODE is None, reason='node is not installed')

SCRIPT = r"""
const part = require(process.argv[1]);
const docs = JSON.parse(require('fs').readFileSync(0, 'utf8'));
const out = docs.map(doc => {
  const v1 = part.decodeV2(doc);
  const restated = v1 === null ? null : v1.issuers.map(i => (i.trends.rows || []).map(r => r.restated === true));
  if (v1 !== null) for (const i of v1.issuers) for (const r of i.trends.rows || []) delete r.restated;
  return {v1, restated, parsed: part.parse(JSON.parse(JSON.stringify(doc))) !== null};
});
process.stdout.write(JSON.stringify(out));
"""


def read(docs):
    run = subprocess.run([NODE, '-e', SCRIPT, str(PART)], input=json.dumps(docs), capture_output=True, text=True,
                         check=True, timeout=120)
    return json.loads(run.stdout)


def restated_flags(doc):
    """Per issuer, per v1 row: whether any operand of the row is a restated fact (has an `original` key)."""
    return [[any('original' in o for o in ops) for ops in i] for i in
            ([restore for restore in cfc.restore_operands(doc).values()])]


def _example():
    doc = cfc.to_v2(document(trends_by_issuer={}))
    doc['issuers'][0]['trends'] = FORMAT_EXAMPLE_TRENDS
    return doc


def _two_roles():
    section = trends(_same_filing_facts(), fq_quarters=8, operands=True)
    return cfc.build_document_v2(**dict(mixed_kwargs(), trends_by_issuer={CIK: section}))


def good_documents():
    return {
        'mixed (recorded roles, legacy issuer, not collected)': cfc.build_document_v2(**mixed_kwargs()),
        'legacy v1 input (UNKNOWN roles)': cfc.to_v2(cfc.build_document(**mixed_kwargs())),
        'format note example': _example(),
        'two roles of one filing': _two_roles(),
        'restated, original-only evidence row': _restated_v2_with_original_only_row('2025-02-14T20:05:02Z')[0],
        'restated, original with its own hash': _restated_v2_with_original_only_row('2025-02-14T20:05:02Z',
                                                                                    hash_value='e' * 64)[0],
    }


def test_valid_documents_decode_to_the_producers_v1_projection():
    docs = good_documents()
    for doc in docs.values():
        cfc.require_document(doc)          # the producer accepts each one
    for (name, doc), got in zip(docs.items(), read(list(docs.values()))):
        assert got['v1'] == cfc.restore_v1_document(doc), name
        assert got['parsed'], name
        assert got['restated'] == restated_flags(doc), name
    assert any(any(i) for i in read([docs['restated, original-only evidence row']])[0]['restated'])   # the mark is reached


# The reader sees JSON, where 0.0 and 0 are the same number: that one producer case is not a reader case.
JSON_ONLY = {'float operand index'}


def bad_documents():
    out = {}
    for name in sorted(set(BAD) - JSON_ONLY):
        doc = cfc.build_document_v2(**mixed_kwargs())
        BAD[name](doc['issuers'][0]['trends'])
        out['BAD ' + name] = doc
    for key, value in (('roles', list(cfc.ROLES)[::-1]), ('metrics', list(cfc.METRICS)[:5]),
                       ('evidence_columns', ['accession', 'sha256', 'published_at']), ('cell_columns', None)):
        doc = cfc.build_document_v2(**mixed_kwargs())
        doc[key] = value
        out['header ' + key] = doc
    for when in ('2099-01-01T00:00:00Z', 'x', '2025-02-14', '2025-02-14T20:05:01+00:00', None, 0):
        out[f'original-only published_at {when!r}'] = _restated_v2_with_original_only_row(when)[0]
    doc, superseding = _restated_v2_with_original_only_row('2025-02-14T20:05:02Z')
    out['original not before the superseding filing'] = _restated_v2_with_original_only_row(superseding)[0]
    for h in ('x' * 64, 'E' * 64, 'e' * 63, 7):
        out[f'original-only hash {h!r}'] = _restated_v2_with_original_only_row('2025-02-14T20:05:02Z', hash_value=h)[0]
    extra = cfc.build_document_v2(**mixed_kwargs())
    extra['issuers'][0]['colour'] = 'red'
    out['issuer key'] = extra
    zero = cfc.build_document_v2(**mixed_kwargs())
    zero['issuers'][0]['issuer_id'] = '0000000000'
    out['issuer id zero'] = zero
    return out


def test_invalid_documents_are_refused_like_the_producer():
    docs = bad_documents()
    for name, doc in docs.items():
        with pytest.raises((ValueError, TypeError, KeyError), match=None):
            cfc.require_document(copy.deepcopy(doc))
    for (name, doc), got in zip(docs.items(), read(list(docs.values()))):
        assert not got['parsed'], name


def _ordered(original, superseding):
    """The restated fixture with the original-only evidence row at `original` and the superseding filing at
    `superseding` (two instants of the same second that sort differently as text and as time)."""
    doc, _ = _restated_v2_with_original_only_row(original)
    t = doc['issuers'][0]['trends']
    op = next(o for o in cfc._expand_operands(t['operands']) if len(o) == 4 and o[3] is not None)
    t['evidence'][op[2]][1] = superseding
    return doc


def test_instants_are_compared_as_times_not_text():
    """Codex #802 7835517970: inside one second, text order and time order differ ("…01.500Z" > "…01Z" as text, and
    also later in time; "…01Z" < "…01.500Z"). The reader orders by time: an original 500 ms after its superseding
    filing is refused, one 500 ms before is accepted, the same instant is refused. (The producer's reference decoder
    compares text, so these vectors check the reader alone.)"""
    late = _ordered('2026-02-13T20:05:01.500Z', '2026-02-13T20:05:01Z')    # original 500 ms AFTER the superseding one
    early = _ordered('2026-02-13T20:05:01Z', '2026-02-13T20:05:01.500Z')   # original 500 ms BEFORE
    same = _ordered('2026-02-13T20:05:01.000Z', '2026-02-13T20:05:01Z')    # the same instant written two ways
    got = read([late, early, same])
    assert [g['parsed'] for g in got] == [False, True, False]


def test_evidence_after_as_of_by_milliseconds_is_refused():
    """The same rule for evidence <= as_of: an evidence row 500 ms after as_of is refused, the as_of instant itself
    (written with .000) is accepted."""
    def at(suffix):
        doc, _ = _restated_v2_with_original_only_row('2025-02-14T20:05:02Z')
        assert doc['as_of'].endswith(':00Z') or doc['as_of'].endswith('Z')
        t = doc['issuers'][0]['trends']
        op = next(o for o in cfc._expand_operands(t['operands']) if len(o) == 4 and o[3] is not None)
        t['evidence'][op[2]][1] = doc['as_of'][:-1] + suffix
        return doc
    got = read([at('.500Z'), at('.000Z')])
    assert [g['parsed'] for g in got] == [False, True]
