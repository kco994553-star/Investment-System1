"""Stage-0 scope screen preview (owner 11/30; tools/build_scope_preview.py): the publish gate, the bundle, the example data
built from Codex's #642 examples, and the three files' place in the Pages artifact (189 of 192 once PR-C publishes)."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

IMPL = Path(__file__).resolve().parents[1]
TOOLS = IMPL / 'tools'
SCOPE = IMPL / 'src/investment_system/product/web_app_scope'
SPEC = IMPL / 'docs/frontend_v2/SCREEN_SPEC_20261129.md'


def load(name: str, alias: str | None = None):
    if str(TOOLS) not in sys.path:
        sys.path.insert(0, str(TOOLS))
    spec = importlib.util.spec_from_file_location(alias or name, TOOLS / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ScopePreviewTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.builder, cls.tool, cls.guard = load('build_pages_cockpit'), load('build_scope_preview'), load('pages_artifact_guard')
        cls.default, cls.scoped = Path(cls.tmp.name) / 'default', Path(cls.tmp.name) / 'scoped'
        cls.builder.build_public_cockpit(cls.default)
        cls.builder.build_public_cockpit(cls.scoped, scope_preview=True)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    # ---- publishing is off ----
    def test_publishing_is_off_and_the_deploy_build_writes_none_of_the_three_files(self):
        self.assertIs(self.builder.SCOPE_PREVIEW_PUBLISH, False)
        for name in self.tool.FILES:
            self.assertFalse((self.default / name).exists(), name)
        # The deploy workflows run the CLI: it has no switch for the preview and writes none of the files either.
        out = Path(self.tmp.name) / 'cli'
        subprocess.run([sys.executable, str(TOOLS / 'build_pages_cockpit.py'), '--out', str(out)], check=True, capture_output=True)
        self.assertEqual(sorted(p.name for p in out.iterdir()), sorted(p.name for p in self.default.iterdir()))
        cli = (TOOLS / 'build_pages_cockpit.py').read_text(encoding='utf-8')
        self.assertNotIn('scope_preview=', cli.split('def main', 1)[1])
        self.assertNotIn('--scope', cli)
        workflows = IMPL.parent / '.github/workflows'
        for wf in workflows.glob('*.yml'):
            self.assertNotIn('build_scope_preview', wf.read_text(encoding='utf-8'), wf.name)

    def test_the_preview_only_adds_three_files_and_leaves_app_and_index_byte_identical(self):
        added = {p.name for p in self.scoped.iterdir()} - {p.name for p in self.default.iterdir()}
        self.assertEqual(added, set(self.tool.FILES))
        self.assertEqual({p.name for p in self.default.iterdir()} - {p.name for p in self.scoped.iterdir()}, set())
        for p in self.default.iterdir():
            if p.suffix != '.json':  # public data carry their own build time; the preview writes none of them
                self.assertEqual((self.scoped / p.name).read_bytes(), p.read_bytes(), p.name)
        for name in ('app.html', 'index.html'):
            self.assertEqual(hashlib.sha256((self.scoped / name).read_bytes()).hexdigest(), self.guard.APPROVED_SHA256[name], name)

    def test_file_count_fits_the_unchanged_cap(self):
        receipt = self.guard.scan_artifact(self.scoped)
        self.assertEqual(receipt['pages_artifact_guard'], 'PASS', receipt)
        live_only = {n for n in self.guard.ALLOWED_NAMES if n.endswith('.json')} - {p.name for p in self.scoped.iterdir()}
        self.assertEqual((receipt['files_scanned'], len(live_only)), (182, 7))  # 189 of 192 once published; 186 deployed today
        self.assertEqual(self.guard.scan_artifact(self.default)['files_scanned'], 179)
        self.assertEqual(self.guard.MAX_ENTRIES, 192)

    # ---- the three files ----
    def test_pins_equal_the_built_bytes(self):
        for name, payload in self.tool.outputs().items():
            self.assertEqual(self.guard.EXAMPLE_PREVIEW_SHA256[name], hashlib.sha256(payload).hexdigest(), name)
            self.assertEqual((self.scoped / name).read_bytes(), payload, name)

    def test_page_csp_noindex_marker_and_load_list(self):
        self.assertEqual(self.tool.CSP, self.guard.EXAMPLE_PREVIEW_CSP)
        self.assertEqual(self.tool.ROBOTS, self.guard.EXAMPLE_PREVIEW_ROBOTS)
        text = (self.scoped / self.tool.PAGE).read_text(encoding='utf-8')
        page = self.tool.page_refs(text)
        self.assertEqual(page.inline, 0)
        self.assertEqual(page.scripts, ['core.js', 'parts.js', 'qgv-v2.js', 'app-scope.js'])
        self.assertEqual(page.styles, ['app.css', 'app-scope.css'])
        self.assertEqual([m['content'] for m in page.metas if m.get('http-equiv') == 'Content-Security-Policy'], [self.tool.CSP])
        self.assertEqual([m['content'] for m in page.metas if m.get('name') == 'robots'], ['noindex, nofollow'])
        self.assertIn("connect-src 'none'", self.tool.CSP)
        self.assertNotIn('unsafe', self.tool.CSP)
        self.assertIn('예시 자료', text)
        # Every reference is a plain local name the site publishes.
        for name in page.scripts + page.styles:
            self.assertTrue((self.scoped / name).is_file(), name)

    def test_bundle_is_the_sources_in_their_literal_order(self):
        self.assertEqual(self.tool.SOURCES, ('scope-example-data.js', 'scope-aggregate.js', 'scope-state.js', 'scope-screens.js'))
        text = self.tool.bundle_bytes().decode('utf-8')
        at = 0
        for name in self.tool.SOURCES:
            body = (SCOPE / name).read_text(encoding='utf-8').rstrip('\n')
            found = text.index(body, at)
            self.assertGreaterEqual(found, at, name)
            at = found + len(body)
        self.assertNotRegex(text, r'\beval\s*\(|new\s+Function\s*\(|localStorage|sessionStorage|indexedDB|fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket')
        self.assertEqual(sorted(p.name for p in SCOPE.iterdir()), sorted(self.tool.SOURCES + ('index.html', 'scope.css')))

    def test_reused_current_files_must_be_byte_identical_and_no_file_is_replaced(self):
        site = Path(self.tmp.name) / 'clash'
        shutil.copytree(self.default, site)
        (site / 'app-scope.js').write_text('x', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'replace a current file'):
            self.tool.emit(site)
        (site / 'app-scope.js').unlink()
        (site / 'core.js').write_bytes((site / 'core.js').read_bytes() + b'\n')
        with self.assertRaisesRegex(ValueError, 'byte-identical: core.js'):
            self.tool.emit(site)
        self.assertFalse((site / 'app-scope.html').exists())

    # ---- example data from #642 ----
    def test_example_data_is_fresh_and_built_from_the_642_examples(self):
        result = subprocess.run([sys.executable, str(TOOLS / 'build_scope_preview.py'), 'data', '--check'], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = self.tool.example_data()
        self.assertIs(data['example'], True)
        self.assertEqual(data['source']['pr'], 642)
        examples = IMPL / 'docs/research/screen_phase0/examples'
        pack = json.loads((examples / 'operating.json').read_text(encoding='utf-8'))
        self.assertEqual([r[0] for r in data['rows']], [r[0] for r in pack['companies']['rows']])
        self.assertTrue(all(r[1].startswith('예시') for r in data['rows']))
        self.assertTrue(data['population']['name'].startswith('예시'))
        for banned in ('private_rank_market', 'momentum_6m', 'volatility_6m', 'daily_return_pct', 'dollar_volume_6m'):
            self.assertNotIn(banned, data['columns'])
        self.assertNotIn('group_index', data)
        # NA stays null (never 0): the company without scores keeps null scores and null ranks.
        row = dict(zip(data['columns'], data['rows'][-1]))
        self.assertEqual([row[k] for k in ('total', 'q', 'g', 'v', 'rank_market')], [None] * 5)

    def test_the_generator_refuses_what_the_contract_does_not_give(self):
        examples = Path(self.tmp.name) / 'examples'
        original = self.tool.EXAMPLES

        def run(mutate):
            shutil.rmtree(examples, ignore_errors=True)
            shutil.copytree(original, examples)
            pack = json.loads((examples / 'operating.json').read_text(encoding='utf-8'))
            public = json.loads((examples / 'public-classification.json').read_text(encoding='utf-8'))
            mutate(pack, public)
            (examples / 'operating.json').write_text(json.dumps(pack, ensure_ascii=False), encoding='utf-8')
            (examples / 'public-classification.json').write_text(json.dumps(public, ensure_ascii=False), encoding='utf-8')
            self.tool.EXAMPLES = examples
            try:
                self.tool.example_data()
            finally:
                self.tool.EXAMPLES = original

        cols = json.loads((original / 'operating.json').read_text(encoding='utf-8'))['companies']['columns']
        at = {c: i for i, c in enumerate(cols)}

        public_at = {c: i for i, c in enumerate(self.tool.CLASS_COLUMNS)}

        def setcell(company, column, value):
            def mutate(p, q):
                for row in p['companies']['rows']:
                    if row[0] == company:
                        row[at[column]] = value
                for row in q['companies']['rows']:
                    if row[0] == company and column in public_at:
                        row[public_at[column]] = value
            return mutate
        cases = {
            'unknown example sector id': lambda p, q: p['sector_dictionary']['rows'].append(['C', ['C1']]),
            'every example name starts with': setcell('EX-01', 'display_name', 'Company'),
            'not handled in stage 0': setcell('EX-01', 'classification_status', 'outside'),
            'disagrees with the contract rank': setcell('EX-01', 'private_rank_market', 1),
            'SYNTHETIC': lambda p, q: p.__setitem__('data_kind', 'REAL'),
            'differs from the pack': lambda p, q: q['companies']['rows'][0].__setitem__(1, 'B'),
        }
        for message, mutate in cases.items():
            with self.assertRaisesRegex(ValueError, message):
                run(mutate)

    def test_labels_are_the_spec_names_and_the_common_sectors(self):
        table = SPEC.read_text(encoding='utf-8').split('## 부록 A', 1)[1]
        names = self.tool.sector_names()
        spec = {}
        for line in table.splitlines():
            m = re.fullmatch(r'\| (\S+) \| (.+) \|', line.strip())
            if m and m.group(1) not in ('섹터', '---'):
                spec[m.group(1)] = [x.strip() for x in m.group(2).split(' / ')]
        ours = {}
        for sector, _, name in self.tool.SUBINDUSTRIES:
            ours.setdefault(names[sector], []).append(name)
        self.assertEqual(ours, spec)
        self.assertEqual(len(self.tool.SUBINDUSTRIES), 25)
        # TODO(#642): the interim labels go away once the contract examples carry the common ids.
        self.assertEqual(set(self.tool.INTERIM_EXAMPLE_IDS), {'A', 'B'})


if __name__ == '__main__':
    unittest.main()
