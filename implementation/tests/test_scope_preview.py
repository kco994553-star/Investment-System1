"""Stage-0 scope screen preview (owner 11/30; tools/build_scope_preview.py): the publish gate, the bundle, the example data
built from Codex's #642 examples, and the three files' place in the Pages artifact (190 of 200 with the first published part; 189 once PR-C publishes)."""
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
        # default: the artifact without the scope preview; scoped: the deploy build, which publishes it since PR-C.
        cls.builder.build_public_cockpit(cls.default, scope_preview=False)
        cls.builder.build_public_cockpit(cls.scoped)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    # ---- screen parts published beside it (DC-118, #437 12/6) ----
    def test_published_parts_are_the_parts_folder_bytes_and_pinned(self):
        self.assertEqual(self.tool.PUBLISHED_PARTS, (('scope-part-qgv-detail.js', 'qgv-detail.js'),
                                                     ('scope-part-operating-disclosures.js', 'operating-disclosures.js'),
                                                     ('scope-part-private-hookup.js', 'private-hookup.js'),
                                                     ('scope-part-stat-radar-values.js', 'stat-radar-values.js'),
                                                     ('scope-part-event-price-response.js', 'event-price-response.js'),
                                                     ('scope-part-private-market-phase.js', 'private-market-phase.js'),
                                                     ('scope-part-private-live.js', 'private-live.js')))
        for name, source in self.tool.PUBLISHED_PARTS:
            payload = (self.tool.PARTS / source).read_bytes()
            self.assertFalse((self.default / name).exists(), name)
            self.assertEqual((self.scoped / name).read_bytes(), payload, name)
            self.assertEqual(hashlib.sha256(payload).hexdigest(), self.guard.APPROVED_SHA256[name], name)
            self.assertNotIn(name, self.guard.EXAMPLE_PREVIEW_FILES)
            # The page loads it by name, after the reused readers and before its own bundle.
            scripts = self.tool.page_refs((self.scoped / self.tool.PAGE).read_text(encoding='utf-8')).scripts
            self.assertIn(name, scripts)
            self.assertLess(scripts.index('sec-qgv2.js'), scripts.index(name))
            self.assertLess(scripts.index(name), scripts.index(self.tool.SCRIPT))

    def test_bundled_chart_parts_are_the_parts_folder_bytes_in_order_and_pinned(self):
        # Owner 12/7 (#437 7482170412): one file for the chart family (the 200-entry cap). The settings line first, then each
        # source byte for byte in the consultant's order; chart-sensitivity reads IS2ScopeParts.indicatorSettings when it installs.
        self.assertEqual(self.tool.PUBLISHED_BUNDLED_PARTS, (('scope-part-technical.js', 'indicator-settings.json',
                                                             ('pattern-geometry.js', 'pattern-followup.js', 'pattern-filter.js',
                                                              'chart-sensitivity.js', 'display-axes.js',
                                                              'operating-view.js', 'relationship-view.js',
                                                              'company-financial-charts.js')),))
        scripts = self.tool.page_refs((self.scoped / self.tool.PAGE).read_text(encoding='utf-8')).scripts
        for name, settings, sources in self.tool.PUBLISHED_BUNDLED_PARTS:
            payload = (self.scoped / name).read_bytes()
            self.assertEqual(payload, self.tool.bundled_part(settings, sources))
            self.assertFalse((self.default / name).exists(), name)
            self.assertEqual(hashlib.sha256(payload).hexdigest(), self.guard.APPROVED_SHA256[name], name)
            self.assertNotIn(name, self.guard.EXAMPLE_PREVIEW_FILES)
            # loaded by the page now (the 기술적 분석 tab's sensitivity), after the pattern engine and the frozen rules it reads
            self.assertIn(name, self.tool.LOADED_BUNDLED_PARTS)
            self.assertLess(scripts.index('pattern-engine.js'), scripts.index(name))
            self.assertLess(scripts.index('pattern-config-defaults.js'), scripts.index(name))
            self.assertLess(scripts.index(name), scripts.index(self.tool.SCRIPT))
            head, rest = payload.split(b'\n', 2)[1], payload
            value = json.loads(head.decode('utf-8').split('Object.freeze(', 1)[1].rsplit(');', 1)[0])
            self.assertEqual(value, json.loads((self.tool.PARTS / settings).read_text(encoding='utf-8')))
            at = 0
            for source in sources:
                part = (self.tool.PARTS / source).read_bytes()
                found = rest.find(part, at)
                self.assertGreater(found, at, source)
                at = found + len(part)

    def test_unloaded_parts_are_published_and_pinned_before_the_page_loads_them(self):
        # The #707 step: a part is published and pinned before the page loads it; the screen PR then adds the script tag and
        # moves the pair into PUBLISHED_PARTS. Part B (operating filing list) and the private hookup (DC-109 P2,
        # docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md) moved on 12/7; nothing waits here now. The synthetic pack module is never published.
        # Owner 12/7 (#437 7481684342 / 7482170412): the market phase part waits here (added after #745), and the chart family as
        # one bundled file. The stat radar and the event response parts are loaded by the page now (the private zone's radar card
        # and event rows).
        # D-1216-6 P2 (#806, option 1 of #437 7888771171 / 7888842908): the private reader waits here; #807 loads it.
        # #807 loads it now (tag after scope-part-private-market-phase.js; installed by the public reader's loader line).
        self.assertEqual(self.tool.PUBLISHED_UNLOADED_PARTS, ())
        self.assertEqual(self.tool.PUBLISHED_PARTS[-3:], (('scope-part-event-price-response.js', 'event-price-response.js'),
                                                          ('scope-part-private-market-phase.js', 'private-market-phase.js'),
                                                          ('scope-part-private-live.js', 'private-live.js')))
        self.assertNotIn('private-pack-synthetic.js', {s for _, s in self.tool.PUBLISHED_PARTS + self.tool.PUBLISHED_UNLOADED_PARTS})
        # private-market-phase.js got its browser wrapper in #745 (IS2ScopeParts.privateMarketPhase) and waits here too.
        scripts = self.tool.page_refs((self.scoped / self.tool.PAGE).read_text(encoding='utf-8')).scripts
        for name, source in self.tool.PUBLISHED_UNLOADED_PARTS:
            payload = (self.tool.PARTS / source).read_bytes()
            self.assertFalse((self.default / name).exists(), name)
            self.assertEqual((self.scoped / name).read_bytes(), payload, name)
            self.assertEqual(hashlib.sha256(payload).hexdigest(), self.guard.APPROVED_SHA256[name], name)
            self.assertNotIn(name, self.guard.EXAMPLE_PREVIEW_FILES)
            self.assertNotIn(name, scripts)
            self.assertNotIn(name, {n for n, _ in self.tool.PUBLISHED_PARTS})
        # Part B reads SecDisclosures: the reused reader is loaded before it.
        self.assertIn('sec-disclosures.js', {n for n, _ in self.tool.REUSED_SCRIPTS})
        self.assertLess(scripts.index('sec-disclosures.js'), scripts.index('scope-part-operating-disclosures.js'))

    # ---- publishing is on (PR-C, owner 12/4 DC-101) ----
    def test_publishing_is_on_and_the_deploy_build_writes_the_three_files(self):
        self.assertIs(self.builder.SCOPE_PREVIEW_PUBLISH, True)
        for name in self.tool.FILES:
            self.assertFalse((self.default / name).exists(), name)
            self.assertTrue((self.scoped / name).is_file(), name)
        # The deploy workflows run the CLI: it has no switch for the preview and writes the same files as the deploy build.
        out = Path(self.tmp.name) / 'cli'
        subprocess.run([sys.executable, str(TOOLS / 'build_pages_cockpit.py'), '--out', str(out)], check=True, capture_output=True)
        self.assertEqual(sorted(p.name for p in out.iterdir()), sorted(p.name for p in self.scoped.iterdir()))
        for name in self.tool.FILES:
            self.assertEqual((out / name).read_bytes(), (self.scoped / name).read_bytes(), name)
        cli = (TOOLS / 'build_pages_cockpit.py').read_text(encoding='utf-8')
        self.assertNotIn('scope_preview=', cli.split('def main', 1)[1])
        self.assertNotIn('--scope', cli)
        workflows = IMPL.parent / '.github/workflows'
        for wf in workflows.glob('*.yml'):
            self.assertNotIn('build_scope_preview', wf.read_text(encoding='utf-8'), wf.name)

    def test_the_preview_only_adds_three_files_and_leaves_app_and_index_byte_identical(self):
        added = {p.name for p in self.scoped.iterdir()} - {p.name for p in self.default.iterdir()}
        self.assertEqual(added, set(self.tool.FILES) | {name for name, _ in self.tool.PUBLISHED_PARTS + self.tool.PUBLISHED_UNLOADED_PARTS}
                         | {name for name, _, _ in self.tool.PUBLISHED_BUNDLED_PARTS})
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
        self.assertEqual((receipt['files_scanned'], len(live_only)), (191, 9))  # 200 of 200 (#806: + scope-part-private-live.js); 199 of 200 (#437 7549076692: + operating-display-axes.json; 12/7: + market phase part after #745) deployed (12/7: + the three parts published before the page loads them; 12/6 DC-109 P2: + scope-part-private-hookup.js; 12/6 A-2: + the live-only sec-qgv2-official.json; 12/6: + scope-part-operating-disclosures.js and the live-only sec-disclosures-operating.json; 186 before PR-C, 189 before the first published part)
        self.assertEqual(self.guard.scan_artifact(self.default)['files_scanned'], 180)  # 179 + operating-display-axes.json
        self.assertEqual(self.guard.MAX_ENTRIES, 200)

    # ---- the three files ----
    def test_pins_equal_the_built_bytes(self):
        for name, payload in self.tool.outputs().items():
            self.assertEqual(self.guard.APPROVED_SHA256[name], hashlib.sha256(payload).hexdigest(), name)
            self.assertEqual((self.scoped / name).read_bytes(), payload, name)

    def test_page_csp_noindex_marker_and_load_list(self):
        self.assertEqual(self.tool.CSP, self.guard.EXAMPLE_PREVIEW_CSP)
        self.assertEqual(self.tool.ROBOTS, self.guard.EXAMPLE_PREVIEW_ROBOTS)
        text = (self.scoped / self.tool.PAGE).read_text(encoding='utf-8')
        page = self.tool.page_refs(text)
        self.assertEqual(page.inline, 0)
        self.assertEqual(page.scripts, ['core.js', 'parts.js', 'qgv-v2.js', 'type-config-defaults.js', 'dcf-parameters-defaults.js',
                                        'forward-validation.js', 'qgv-official.js', 'entity-search.js', 'sec-disclosures.js', 'news-signals.js', 'public-screens.js', 'macro-lights.js',
                                        'macro-evidence.js', 'screen-prompts-live.js', 'macro-cycle-ring.js', 'action.js', 'data.js', 'store.js', 'sec-qgv2.js',
                                        # DC-109 login step: the site's public config (client id, Worker address), then
                                        # DC-109 P2: the owner-private reader the private hookup's kisSupplier is given
                                        'app-config.js', 'kis-private.js', 'chart-bars.js', 'chart-indicators.js', 'pattern-config-defaults.js', 'pattern-engine.js',
                                        'scope-part-qgv-detail.js', 'scope-part-operating-disclosures.js',
                                        'scope-part-private-hookup.js', 'scope-part-stat-radar-values.js', 'scope-part-event-price-response.js', 'scope-part-private-market-phase.js', 'scope-part-private-live.js', 'scope-part-technical.js', 'app-scope.js'])
        self.assertEqual(page.styles, ['app-scope.css'])
        self.assertEqual([m['content'] for m in page.metas if m.get('http-equiv') == 'Content-Security-Policy'], [self.tool.CSP])
        self.assertEqual([m['content'] for m in page.metas if m.get('name') == 'robots'], ['noindex, nofollow'])
        # Owner 12/4: this site's own files (connect-src 'self'); DC-109 (bundle A item 2, §3 value narrowed): + the private Worker
        # origin in connect-src and, for the login step, the three Google sign-in (GIS) sources of §3; oauth2.googleapis.com
        # (§3 connect-src) stays out because no code path uses it. No KIS or other host, no wildcard, nothing beyond §3.
        worker = 'https://private-investment-history.kco994553.workers.dev'
        self.assertEqual(self.guard.EXAMPLE_PREVIEW_WORKER_ORIGIN, worker)
        self.assertEqual(self.tool.CSP, "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; "
                                        "style-src 'self' https://accounts.google.com/gsi/style; connect-src 'self' " + worker + "; "
                                        "img-src 'self' data:; frame-src https://accounts.google.com; object-src 'none'; "
                                        "base-uri 'none'; form-action 'none'")
        self.assertEqual(re.findall(r'https?:[^ ;]*', self.tool.CSP),
                         ['https://accounts.google.com/gsi/client', 'https://accounts.google.com/gsi/style', worker, 'https://accounts.google.com'])
        # A subset of bundle A §3 (the approved value): every directive's sources are among the §3 ones.
        approved = ("default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' "
                    "https://accounts.google.com/gsi/style; connect-src 'self' https://oauth2.googleapis.com " + worker + "; "
                    "img-src 'self' data:; frame-src https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'none'")
        parse = lambda v: {d.split()[0]: set(d.split()[1:]) for d in v.split('; ')}
        mine, allowed = parse(self.tool.CSP), parse(approved)
        self.assertEqual(set(mine), set(allowed))
        for directive, sources in mine.items():
            self.assertLessEqual(sources, allowed[directive], directive)
        self.assertEqual(allowed['connect-src'] - mine['connect-src'], {'https://oauth2.googleapis.com'})
        self.assertNotIn('oauth2', self.tool.CSP)
        self.assertNotIn('*', self.tool.CSP)
        self.assertNotIn('unsafe', self.tool.CSP)
        # Nothing off this site is loaded by the page itself: GIS comes only from the bundle's sign-in click.
        for name in page.scripts + page.styles:
            self.assertNotIn(':', name, name)
        self.assertIn('예시 자료', text)
        # Every reference is a plain local name the site publishes.
        for name in page.scripts + page.styles:
            self.assertTrue((self.scoped / name).is_file(), name)

    def test_bundle_is_the_sources_in_their_literal_order(self):
        self.assertEqual(self.tool.SOURCES, ('scope-example-data.js', 'scope-aggregate.js', 'scope-state.js', 'scope-public-live.js',
                                             'scope-screens.js'))
        text = self.tool.bundle_bytes().decode('utf-8')
        at = 0
        for name in self.tool.SOURCES:
            body = (SCOPE / name).read_text(encoding='utf-8').rstrip('\n')
            found = text.index(body, at)
            self.assertGreaterEqual(found, at, name)
            at = found + len(body)
        self.assertNotRegex(text, r'\beval\s*\(|new\s+Function\s*\(|localStorage|sessionStorage|indexedDB|fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket')
        # Owner 12/4: the one request path is IS2Scope.live.sameOrigin (a bare file name of this site, fixed options), used by the
        # site's own readers; the bundle names no host and no data file.
        self.assertEqual(text.count("mode:'same-origin',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'"), 1)
        self.assertNotRegex(text, r'https?://|\.json\b')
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
    def test_example_data_is_fresh_and_built_from_the_642_public_preview(self):
        result = subprocess.run([sys.executable, str(TOOLS / 'build_scope_preview.py'), 'data', '--check'], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = self.tool.example_data()
        source = IMPL / 'docs/research/screen_phase0/examples/public-preview.json'
        pack = json.loads(source.read_text(encoding='utf-8'))
        self.assertIs(data['example'], True)
        self.assertEqual(data['source'], {'pr': 642, 'commit': self.tool.SOURCE_COMMIT, 'file': 'public-preview',
                                          'schema': 'screen-public-preview/1', 'data_kind': 'SYNTHETIC',
                                          'sha256': hashlib.sha256(source.read_bytes()).hexdigest()})
        self.assertEqual(data['marker'], pack['data_label'])
        cols = pack['companies']['columns']
        src = [dict(zip(cols, r)) for r in pack['companies']['rows']]
        got = [dict(zip(data['columns'], r)) for r in data['rows']]
        self.assertEqual(len(got), 120)
        for a, b in zip(got, src):
            for k in ('company_id', 'display_name', 'sector_id', 'industry_id', 'classification_status', 'total', 'q', 'g', 'v'):
                self.assertEqual(a[k], b[k], (a['company_id'], k))
            for k in ('market', 'sector', 'industry'):
                self.assertEqual(a['rank_' + k], b['official_rank_' + k], (a['company_id'], k))
            self.assertTrue(a['display_name'].startswith('예시'))
        self.assertTrue(data['population']['name'].startswith('예시'))
        for banned in ('private_rank_market', 'momentum_6m', 'volatility_6m', 'daily_return_pct', 'dollar_volume_6m', 'rank_symbol'):
            self.assertNotIn(banned, data['columns'])
        self.assertNotIn('group_index', data)
        # NA stays null (never 0).
        missing = [r for r in got if r['total'] is None]
        self.assertEqual(len(missing), 3)
        self.assertTrue(all(r['rank_market'] is None and r['v'] is None for r in missing))

    def test_the_generator_refuses_what_the_contract_does_not_give(self):
        examples = Path(self.tmp.name) / 'examples'
        original = self.tool.EXAMPLES
        cols = json.loads((original / 'public-preview.json').read_text(encoding='utf-8'))['companies']['columns']
        at = {c: i for i, c in enumerate(cols)}

        def run(mutate):
            shutil.rmtree(examples, ignore_errors=True)
            shutil.copytree(original, examples)
            pack = json.loads((examples / 'public-preview.json').read_text(encoding='utf-8'))
            mutate(pack)
            (examples / 'public-preview.json').write_text(json.dumps(pack, ensure_ascii=False), encoding='utf-8')
            self.tool.EXAMPLES = examples
            try:
                self.tool.example_data()
            finally:
                self.tool.EXAMPLES = original

        def swap_tie(i, j):
            def mutate(p):
                rows, k = p['companies']['rows'], at['official_tie_order']
                rows[i][k], rows[j][k] = rows[j][k], rows[i][k]
            return mutate

        def cell(row, column, value):
            return lambda p: p['companies']['rows'][row].__setitem__(at[column], value)
        cases = {
            'not screen-public-preview/1': lambda p: p.__setitem__('data_kind', 'REAL'),
            'other columns than the contract': lambda p: p['companies']['columns'].append('price'),
            'every example name starts with': cell(0, 'display_name', 'Company 001'),
            'not in the contract': cell(5, 'classification_status', 'merged'),
            'country tags must be absent': cell(12, 'headquarters_code', 'US'),
            'official_tie_order must number': cell(0, 'official_tie_order', 1),
            'qg_reference_order is 1..n': cell(0, 'qg_reference_order', 9),
            r'\(market\) do not match the rows': lambda p: p['pending_reason_counts']['market'].__setitem__('미분류', 5),
            # #643 review 5: the same total with the reasons moved between keys is refused.
            r'\(market\) do not match': lambda p: p['pending_reason_counts'].__setitem__('market', {'미분류': 0, '분류 충돌': 3}),
            r'\(INFORMATION_TECHNOLOGY\) do not match': lambda p: p['pending_reason_counts']['sectors'].__setitem__(
                'INFORMATION_TECHNOLOGY', {'미분류': 2}),
            'whole counts only': lambda p: p['pending_reason_counts']['market'].__setitem__('기타', 0),
            'unknown sector': lambda p: p['pending_reason_counts']['sectors'].__setitem__('NOPE', {}),
            'do not follow the official tie rule': swap_tie(3, 4),
            'does not match the dictionary': cell(0, 'industry_id', 'fuel_chain'),
            'not a decimal string': cell(0, 'total', 12),
            'ranks are not 1..n': cell(0, 'official_rank_market', 999),
            'list each company once': lambda p: p['companies']['rows'].append(list(p['companies']['rows'][0])),
        }
        for message, mutate in cases.items():
            with self.assertRaisesRegex(ValueError, message):
                run(mutate)

    def test_labels_come_from_the_file_and_match_the_spec(self):
        data = self.tool.example_data()
        table = SPEC.read_text(encoding='utf-8').split('## 부록 A', 1)[1]
        spec = {}
        for line in table.splitlines():
            m = re.fullmatch(r'\| (\S+) \| (.+) \|', line.strip())
            if m and m.group(1) not in ('섹터', '---'):
                spec[m.group(1)] = [x.strip() for x in m.group(2).split(' / ')]
        ours = {s['name']: [i['name'] for i in s['industries']] for s in data['sectors']}
        self.assertEqual(sum(map(len, ours.values())), 25)
        # Sector and sub-industry card names (from the file) equal spec appendix A, 통신서비스 included.
        self.assertEqual(spec, ours)
        self.assertEqual([s['id'] for s in data['sectors'] if len(s['industries']) == 1], ['ENERGY', 'TELECOMMUNICATIONS', 'UTILITIES'])

if __name__ == '__main__':
    unittest.main()
