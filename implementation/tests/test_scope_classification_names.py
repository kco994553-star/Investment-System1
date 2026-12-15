"""The scope screen's classification name dictionary (tools/build_scope_classification_names.py; Codex #794 decision 5): built from
the fixed source (10 sectors, 25 common-subindustry/3 sub-industries), shaped as IS2Scope.live.joinClassification takes `names`,
embedded in app-scope.js (no new published file), and --check catches a missing or duplicate id, a wrong parent and a version
mismatch."""
from __future__ import annotations

import copy
import importlib.util
import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

IMPL = Path(__file__).resolve().parents[1]
TOOLS = IMPL / 'tools'
EXAMPLES = IMPL / 'docs/research/screen_phase0/examples'


def load(name: str):
    if str(TOOLS) not in sys.path:
        sys.path.insert(0, str(TOOLS))
    spec = importlib.util.spec_from_file_location(name, TOOLS / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ClassificationNamesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tool, cls.preview, cls.guard = load('build_scope_classification_names'), load('build_scope_preview'), load('pages_artifact_guard')
        cls.args, cls.versions = cls.tool.source()

    def defects(self, mutate=None, **versions):
        sectors, definitions, dictionary, parents = (copy.deepcopy(a) for a in self.args)
        if mutate:
            mutate(sectors, definitions, dictionary, parents)
        return self.tool.problems(sectors, definitions, dictionary, parents, **{**self.versions, **versions})

    # ---- the dictionary ----
    def test_shape_is_what_join_classification_takes(self):
        names = self.tool.names()
        self.assertEqual(set(names), {'schema', 'classification_version', 'sector_version', 'sectors', 'industries'})
        self.assertEqual(names['schema'], 'scope-classification-names/1')
        self.assertEqual(names['classification_version'], 'common-subindustry/3')
        self.assertEqual(names['sector_version'], 'investment-system-common-10-sector/1')
        self.assertEqual(len(names['sectors']), 10)
        self.assertEqual(len(names['industries']), 25)
        self.assertTrue(all(set(s) == {'id', 'name'} for s in names['sectors']))
        self.assertTrue(all(set(i) == {'id', 'name', 'parent'} for i in names['industries']))
        sector_ids = [s['id'] for s in names['sectors']]
        self.assertEqual(sector_ids, list(self.args[0]))  # registry order
        self.assertTrue(all(i['parent'] in sector_ids for i in names['industries']))
        self.assertEqual({s['id'] for s in names['sectors']}, {i['parent'] for i in names['industries']})  # every sector has one
        self.assertEqual(dict(zip(sector_ids, (s['name'] for s in names['sectors'])))['TELECOMMUNICATIONS'], '통신서비스')

    def test_names_and_parents_follow_the_fixed_source_only(self):
        names = self.tool.names()
        _, definitions, dictionary, parents = self.args
        self.assertEqual({s['id']: s['name'] for s in names['sectors']}, {k: v[0] for k, v in definitions.items()})
        self.assertEqual({i['id']: i['parent'] for i in names['industries']}, dict(parents))
        self.assertEqual([i['id'] for i in names['industries']], [r['id'] for r in dictionary['industries']])
        self.assertEqual({i['id']: i['name'] for i in names['industries']}, {r['id']: r['short_name_ko'] for r in dictionary['industries']})
        text = json.dumps(names, ensure_ascii=False)
        for left_out in ('definition', 'includes', 'excludes', 'sic_codes', 'name_ko'):
            self.assertNotIn(left_out, text)

    def test_matches_the_public_preview_example_dictionary(self):
        # #642's synthetic example carries the same ids, names and parents (the screen's example data is built from it).
        pack = json.loads((EXAMPLES / 'public-preview.json').read_text(encoding='utf-8'))
        names = self.tool.names()
        self.assertEqual(pack['classification_version'], names['classification_version'])
        self.assertEqual([[s['id'], s['name']] for s in names['sectors']], pack['sectors']['rows'])
        self.assertEqual([[i['id'], i['parent'], i['name']] for i in names['industries']], pack['industries']['rows'])

    # ---- --check: defects ----
    def test_source_has_no_defect(self):
        self.assertEqual(self.defects(), [])
        self.assertEqual(self.tool.check(), [])
        self.assertEqual(self.tool.main(['--check']), 0)

    def test_missing_industry(self):
        found = self.defects(lambda s, d, x, p: x['industries'].pop(3))
        self.assertIn('INDUSTRY_COUNT 24 != 25', found)
        self.assertIn('INDUSTRY_MISSING media_content', found)

    def test_extra_unknown_industry(self):
        def extra(s, d, x, p):
            x['industries'].append({**x['industries'][0], 'id': 'made_up', 'short_name_ko': '새 이름'})
        found = self.defects(extra)
        self.assertIn('INDUSTRY_UNKNOWN made_up', found)
        self.assertIn('INDUSTRY_COUNT 26 != 25', found)

    def test_duplicate_industry_id_and_name(self):
        def dup(s, d, x, p):
            x['industries'][1] = copy.deepcopy(x['industries'][0])
        found = self.defects(dup)
        self.assertIn('INDUSTRY_DUPLICATE consumer_products', found)
        self.assertIn('INDUSTRY_MISSING consumer_distribution', found)
        self.assertTrue(any(f.startswith('INDUSTRY_NAME_DUPLICATE') for f in found))

    def test_wrong_parent(self):
        found = self.defects(lambda s, d, x, p: x['industries'][0].update(parent_sector='ENERGY'))
        self.assertEqual(found, ['INDUSTRY_PARENT_MISMATCH consumer_products ENERGY != CONSUMER_DISCRETIONARY'])
        found = self.defects(lambda s, d, x, p: p.update(fuel_chain='UTILITIES'))
        self.assertEqual(found, ['INDUSTRY_PARENT_MISMATCH fuel_chain ENERGY != UTILITIES'])
        found = self.defects(lambda s, d, x, p: x['industries'][0].update(parent_sector='REAL_ESTATE'))
        self.assertIn('INDUSTRY_PARENT_UNKNOWN consumer_products REAL_ESTATE', found)

    def test_version_mismatch(self):
        self.assertEqual(self.defects(lambda s, d, x, p: x.update(version='common-subindustry/4')),
                         ['CLASSIFICATION_VERSION common-subindustry/4 != common-subindustry/3'])
        self.assertEqual(self.defects(lambda s, d, x, p: x['industries'][5].update(version='common-subindustry/2')),
                         ['INDUSTRY_VERSION staple_supply common-subindustry/2 != common-subindustry/3'])
        self.assertEqual(self.defects(module_version='common-subindustry/4'),
                         ['CLASSIFICATION_VERSION common-subindustry/4 != common-subindustry/3'])
        self.assertEqual(self.defects(sector_version='investment-system-common-10-sector/2'),
                         ['SECTOR_VERSION investment-system-common-10-sector/2 != investment-system-common-10-sector/1'])

    def test_sector_defects(self):
        self.assertIn('SECTOR_NAME_MISSING ENERGY', self.defects(lambda s, d, x, p: d.pop('ENERGY')))
        self.assertIn('SECTOR_NAME_EMPTY ENERGY', self.defects(lambda s, d, x, p: d.update(ENERGY=(' ',) + tuple(d['ENERGY'][1:]))))
        self.assertIn('SECTOR_NAME_DUPLICATE 금융', self.defects(lambda s, d, x, p: d.update(ENERGY=('금융',) + tuple(d['ENERGY'][1:]))))
        found = self.defects(lambda s, d, x, p: s.pop('UTILITIES'))
        self.assertIn('SECTOR_COUNT 9 != 10', found)
        self.assertIn('INDUSTRY_PARENT_UNKNOWN utility_supply UTILITIES', found)

    def test_build_refuses_a_defect(self):
        sectors, definitions, dictionary, parents = (copy.deepcopy(a) for a in self.args)
        dictionary['industries'][0]['parent_sector'] = 'ENERGY'
        with self.assertRaisesRegex(ValueError, 'INDUSTRY_PARENT_MISMATCH'):
            self.tool.build(sectors, definitions, dictionary, parents, **self.versions)

    # ---- in the bundle ----
    def test_bundle_embeds_the_block_once_after_the_example_data(self):
        bundle = self.preview.bundle_bytes().decode('utf-8')
        block = self.tool.render()
        self.assertEqual(bundle.count(block), 1)
        data = (self.preview.SCOPE / self.preview.DATA_FILE).read_text(encoding='utf-8').rstrip('\n') + '\n'
        nxt = (self.preview.SCOPE / self.preview.SOURCES[1]).read_text(encoding='utf-8')
        self.assertIn(data + block + nxt.rstrip('\n'), bundle)
        # no file is added to web_app_scope/ and no published name is added
        self.assertEqual(sorted(p.name for p in self.preview.SCOPE.glob('*.js')), sorted(self.preview.SOURCES))
        self.assertEqual(self.preview.FILES, ('app-scope.html', 'app-scope.js', 'app-scope.css'))

    def test_stale_bundle_fails_check(self):
        import build_scope_preview as imported  # the module check() reads
        original = imported.bundle_bytes
        try:
            imported.bundle_bytes = lambda: b'/* without the dictionary */'
            self.assertEqual([f.split(' ', 1)[0] for f in self.tool.check()], ['BUNDLE_STALE'])
        finally:
            imported.bundle_bytes = original

    def test_block_passes_the_example_preview_refused_patterns(self):
        block = self.tool.render()
        for pattern in self.guard.EXAMPLE_PREVIEW_REFUSED:
            self.assertIsNone(pattern.search(block), pattern.pattern)
        self.assertNotRegex(block, r'\beval\s*\(|new\s+Function\s*\(')

    @unittest.skipUnless(shutil.which('node'), 'node not installed')
    def test_browser_global_and_node_module(self):
        script = (
            "const vm=require('node:vm');const src=require('node:fs').readFileSync(0,'utf8');"
            "const ctx={};ctx.globalThis=ctx;vm.runInNewContext(src,ctx);const g=ctx.IS2Scope.classificationNames;"
            "const m={exports:{}};new vm.Script(src).runInNewContext({module:m,globalThis:{}});"
            "process.stdout.write(JSON.stringify({keys:Object.keys(ctx.IS2Scope),frozen:Object.isFrozen(g)&&Object.isFrozen(g.industries[0]),"
            "same:JSON.stringify(g)===JSON.stringify(m.exports),names:g}));")
        out = subprocess.run(['node', '-e', script], input=self.tool.render(), capture_output=True, text=True, check=True)
        got = json.loads(out.stdout)
        self.assertEqual(got['keys'], ['classificationNames'])
        self.assertTrue(got['frozen'])
        self.assertTrue(got['same'])
        self.assertEqual(got['names'], self.tool.names())


if __name__ == '__main__':
    unittest.main()
