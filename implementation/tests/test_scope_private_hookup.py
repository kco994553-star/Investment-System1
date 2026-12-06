"""The scope screen's private hookup (docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md): its adapter and synthetic pack live in the
parts folder. Since DC-109 P2 the adapter is published and pinned as scope-part-private-hookup.js before the page loads it
(build_scope_preview PUBLISHED_UNLOADED_PARTS, the #707 step); the synthetic pack is NOT published, and the Pages guard would
refuse it if it were put in an artifact (not an allowed name). The node tests are private-hookup.test.js."""
from __future__ import annotations

import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

IMPL = Path(__file__).resolve().parents[1]
TOOLS = IMPL / 'tools'
PARTS = IMPL / 'src/investment_system/product/web_app_scope_parts'
# The synthetic pack is a module that builds the pack at run time; no pack JSON is committed (autonomy gate A device-actual guard).
FILES = ('private-hookup.js', 'private-pack-synthetic.js')
PUBLISHED = {'private-hookup.js': 'scope-part-private-hookup.js'}
UNPUBLISHED = ('private-pack-synthetic.js',)


def load(name: str):
    if str(TOOLS) not in sys.path:
        sys.path.insert(0, str(TOOLS))
    spec = importlib.util.spec_from_file_location(name, TOOLS / f'{name}.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class PrivateHookupNotPublishedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tool, cls.guard = load('build_scope_preview'), load('pages_artifact_guard')

    def test_files_exist_in_the_parts_folder(self):
        for name in FILES:
            self.assertTrue((PARTS / name).is_file(), name)

    def test_the_scope_build_publishes_the_adapter_only(self):
        outputs = self.tool.part_outputs()
        # The adapter: published and, since the screen wiring (contract 8절 C1, 12/7), loaded by the page by name — after the
        # owner reader it is given (kis-private.js) and before the page's own bundle. Byte-identical to its source and pinned.
        scripts = self.tool.page_refs(self.tool.page_bytes().decode('utf-8')).scripts
        for source, name in PUBLISHED.items():
            self.assertIn((name, source), self.tool.PUBLISHED_PARTS)
            self.assertNotIn(source, {s for _, s in self.tool.PUBLISHED_UNLOADED_PARTS})
            self.assertEqual(outputs[name], (PARTS / source).read_bytes())
            self.assertEqual(self.guard.APPROVED_SHA256[name], hashlib.sha256(outputs[name]).hexdigest())
            self.assertIn(name, scripts)
            self.assertLess(scripts.index('kis-private.js'), scripts.index(name))
            self.assertLess(scripts.index(name), scripts.index(self.tool.SCRIPT))
        # The synthetic pack is never published, under any name.
        sources = {source for _, source in self.tool.PUBLISHED_PARTS + self.tool.PUBLISHED_UNLOADED_PARTS}
        published = set(outputs) | set(self.tool.FILES)
        for name in UNPUBLISHED:
            self.assertNotIn(name, sources)
            self.assertNotIn(name, published)
            self.assertNotIn('scope-part-' + name, published)
        # The bundle reads web_app_scope/ only, never the parts folder: it names the part's global (IS2ScopeParts.privateHookup)
        # to use it, but carries none of the adapter's or the synthetic pack's own code (their schema name, the synthetic
        # supplier, the pack maker), and no test switch that would choose a supplier.
        bundle = self.tool.bundle_bytes()
        for inner in (b'scope-hookup-pack/1', b'syntheticSupplier', b'syntheticPack', b'private-pack-synthetic'):
            self.assertNotIn(inner, bundle)

    def test_the_guard_refuses_the_synthetic_pack_and_the_adapter_under_its_source_name(self):
        for name in FILES:
            self.assertNotIn(name, self.guard.ALLOWED_NAMES)
        self.assertNotIn('scope-part-private-pack-synthetic.js', self.guard.ALLOWED_NAMES)
        self.assertIn('scope-part-private-hookup.js', self.guard.ALLOWED_NAMES)
        with tempfile.TemporaryDirectory() as tmp:
            for name in FILES:
                (Path(tmp) / name).write_bytes((PARTS / name).read_bytes())
            (Path(tmp) / 'scope-part-private-pack-synthetic.js').write_bytes((PARTS / 'private-pack-synthetic.js').read_bytes())
            receipt = self.guard.scan_artifact(tmp)
        self.assertEqual(receipt['pages_artifact_guard'], 'FAIL')
        self.assertEqual(receipt['violations'].get('unexpected_entries'), len(FILES) + 1)

    def test_no_worker_path_kis_marker_or_private_schema_in_them(self):
        for name in FILES:
            text = (PARTS / name).read_text(encoding='utf-8')
            self.assertEqual(self.guard.private_code_paths(text), 0, name)
            self.assertEqual(self.guard.kis_marker_count(text), 0, name)
            self.assertEqual(self.guard.private_schema_names(text), 0, name)

    def test_the_synthetic_pack_is_marked_and_fake(self):
        self.assertFalse((PARTS / 'private-pack-synthetic.json').exists(), 'no committed pack file')
        node = shutil.which('node')
        if node is None:
            self.skipTest('node is not installed')
        built = subprocess.run([node, '-e', "process.stdout.write(JSON.stringify(require(process.argv[1]).syntheticPack()))",
                                str(PARTS / 'private-pack-synthetic.js')], capture_output=True, text=True, check=True, timeout=60)
        pack = json.loads(built.stdout)
        self.assertEqual((pack['schema'], pack['data_kind'], pack['boundary'], pack['price_source']),
                         ('scope-hookup-pack/1', 'SYNTHETIC', 'SYNTHETIC', 'SYNTHETIC'))
        self.assertIn('합성', pack['data_label'])
        self.assertTrue(pack['evaluation_day'].startswith('2099-'))
        ids = {r['companyId'] for r in pack['sections']['valuation_rows']['rows']}
        ids |= {m['issuer_id'] for m in pack['sections']['market_snapshot']['snapshot']['members']}
        self.assertTrue(ids and all(i.startswith('SYN') for i in ids))


if __name__ == '__main__':
    unittest.main()
