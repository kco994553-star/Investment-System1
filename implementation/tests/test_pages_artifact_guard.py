"""Public artifact checks use temporary synthetic mutations, never private exports."""
import contextlib
from collections import Counter
from copy import deepcopy
import hashlib
import importlib.util
import base64
import io
import json
import re
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tarfile
import unittest
import warnings

from investment_system.product.web_mvp import build, repository_bundle


GUARD_PATH = Path(__file__).resolve().parents[1] / "tools" / "pages_artifact_guard.py"


class PagesArtifactGuardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.baseline_temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.baseline_temp.cleanup)
        cls.baseline = Path(cls.baseline_temp.name) / "site"
        bundle = deepcopy(repository_bundle())
        builder_spec = importlib.util.spec_from_file_location('public_cockpit_builder', GUARD_PATH.with_name('build_pages_cockpit.py'))
        builder = importlib.util.module_from_spec(builder_spec)
        builder_spec.loader.exec_module(builder)
        builder.build_public_cockpit(cls.baseline)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.site = Path(self.temp.name) / "site"
        shutil.copytree(self.baseline, self.site)

    def cli(self, site=None):
        return subprocess.run(
            [sys.executable, str(GUARD_PATH), "--artifact-dir", str(site or self.site)],
            capture_output=True, text=True, check=False,
        )

    def test_approved_public_build_passes_cli(self):
        result = self.cli()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        receipt = json.loads(result.stdout)
        self.assertEqual(receipt["pages_artifact_guard"], "PASS")
        self.assertEqual(receipt["files_scanned"], 191)  # 190 + scope-part-private-live.js (#806); 189 + operating-display-axes.json (#437 7549076692, delegated decision 4); 188 + scope-part-private-market-phase.js (browser wrapper from #745, 12/7); 185 + scope-part-stat-radar-values.js, scope-part-event-price-response.js and scope-part-technical.js (published before the page loads them, owner 12/7); 184 + scope-part-private-hookup.js (the private hookup published before the page loads it, DC-109 P2); 183 + scope-part-operating-disclosures.js (part B published before the page loads it, owner 12/6); 182 + scope-part-qgv-detail.js (DC-118 screen part published beside the scope preview, #437 12/6); 179 + the stage-0 scope preview app-scope.html/.js/.css (PR-C, owner 12/4 DC-101); 178 + common-taxonomy.js (owner 2026-11-22, common dictionary reader moved from #526); 176 + the owner-private panels kis-private.js and private-expand-live.js (owner 2026-11-15 narrow Pages guard exception, PAGES_PRIVATE_EXCEPTIONS); 137 + the public preview (DC-51, owner 2026-11-14): app.html, preview-banner.css, app-screen-detail.js and 36 web_app files (tests/test_web_app_preview.py); 136 + qgv-official.js (central V reader, PR-D, owner decision D8 (b)); 133 + three TARGET v1 assets (#248); 129 + self-hosted OFL fonts (IA-11, 2026-10-20): jua/gaegu WOFF2 subsets + jua-OFL.txt/gaegu-OFL.txt; 129 = 126 + macro evidence (#351, owner approval 2026-10-20): macro-evidence.js/.css/.json; 119 (macro-cycle-ring.js/.css; incl. TA P1 modules chart-bars.js, pattern-config-defaults.js, pattern-engine.js, pattern-history.js, 2026-10-20) + chart renderer (P1-7/P1-8, 2026-10-20): chart-renderer.js, chart-workbench.js/.css, vendored lightweight-charts 5.2.1 + LICENSE/NOTICE/third-party notices; before that: 106 - the four removed home-bg-*.svg (2026-10-18) + universe-company.js/.css + doodles.js + ia-screens.js (owner IA 2026-10-18) + company-names-ko.json (KR-NAMES 2026-10-18) + stat-radar.js/.css + v-coverage.js/.css + price-time.js (D10 price time 2026-10-18) + data-refresh.js (2026-10-18)
        self.assertEqual(receipt["violations"], {})
        self.assertEqual(result.stderr, "")

    def test_entry_count_above_the_cap_is_rejected(self):
        guard = self.guard()
        self.assertEqual(guard.MAX_ENTRIES, 200)
        present = sum(1 for _ in self.site.iterdir())
        for n in range(guard.MAX_ENTRIES - present + 1):
            (self.site / f"extra-{n}.txt").write_text("x", encoding="utf-8")
        self.assert_rejected("excessive_entries")

    def scan(self, site=None):
        return self.guard().scan_artifact(site or self.site)

    def guard(self):
        spec = importlib.util.spec_from_file_location("pages_artifact_guard", GUARD_PATH)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def write_json(self, mutate, name="data.json"):
        path = self.site / name
        data = json.loads(path.read_text(encoding="utf-8"))
        mutate(data)
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

    def assert_rejected(self, category=None):
        receipt = self.scan()
        self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
        self.assertTrue(receipt["violations"])
        if category:
            self.assertGreater(receipt["violations"].get(category, 0), 0)
        return receipt

    def test_importable_scan_accepts_approved_catalog_and_ui_sources(self):
        catalog = json.loads((self.site / "actual-catalog.json").read_text())
        self.assertEqual(len(catalog["instruments"]), 19)
        self.assertTrue(all("target_units" in row for row in catalog["instruments"]))
        self.assertEqual(self.scan()["pages_artifact_guard"], "PASS")

    def test_default_build_is_price_free_and_accepted(self):
        shutil.rmtree(self.site)
        spec = importlib.util.spec_from_file_location('public_cockpit_builder', GUARD_PATH.with_name('build_pages_cockpit.py'))
        builder = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(builder)
        builder.build_public_cockpit(self.site)
        self.assertEqual(self.scan()["pages_artifact_guard"], "PASS")
        data = json.loads((self.site / "data.json").read_text())
        self.assertEqual(data["companies"], [])
        self.assertIsNone(data["universe"]["data"])

    def test_pwa_icon_bytes_are_allowlisted_without_allowing_hidden_binary_data(self):
        for name in ('icon-192.png', 'icon-512.png'):
            with self.subTest(name=name):
                icon = self.site / name
                original = icon.read_bytes()
                icon.write_bytes(original + b'SYNTHETIC_PRIVATE_ICON_CANARY')
                self.assert_rejected('unapproved_content')
                icon.write_bytes(original)

    FONTS = ('jua-regular-ksx1001.woff2', 'gaegu-regular-ksx1001.woff2')

    def tar_of_site(self, extra=(), names=None):
        archive = Path(self.temp.name) / 'site.tar'
        with tarfile.open(archive, 'w', format=tarfile.USTAR_FORMAT) as handle:
            members = [('./' + path.name, path.read_bytes()) for path in sorted(self.site.iterdir())
                       if names is None or path.name in names] + list(extra)
            for name, body in members:
                info = tarfile.TarInfo(name)
                info.size, info.mode, info.uid, info.gid, info.uname, info.gname = len(body), 0o644, 0, 0, '', ''
                handle.addfile(info, io.BytesIO(body))
        return archive

    def test_font_exception_is_exactly_two_root_files_with_pinned_woff2_bytes(self):
        guard = self.guard()
        self.assertEqual(guard.FONT_FILES, frozenset(self.FONTS))
        self.assertLess(guard.FONT_MAX_BYTES, guard.MAX_FILE_BYTES)
        # Text decoding and text secret patterns are skipped for these two binary files only.
        self.assertEqual({n for n in guard.ALLOWED_NAMES if n.endswith('.woff2')}, set(self.FONTS))
        self.assertEqual(self.tar_receipt(self.tar_of_site()), self.scan())

    def tar_receipt(self, archive):
        return self.guard().validate_pages_tar(archive)

    def test_tampered_fonts_are_rejected(self):
        guard = self.guard()
        # The pinned files plus the required operating-display-axes.json.
        missing = len((guard.APPROVED_SHA256.keys() | {guard.OPERATING_DISPLAY_AXES_FILENAME}) - set(self.FONTS))
        # A focused transport fixture is deliberately incomplete, never publishable.
        # Valid font bytes must produce only the exact missing-file rejection.
        self.assertEqual(self.tar_receipt(self.tar_of_site(names=self.FONTS)),
                         {'pages_artifact_guard': 'FAIL', 'files_scanned': len(self.FONTS),
                          'violations': {'missing_files': missing}})
        for name in self.FONTS:
            font = self.site / name
            original = font.read_bytes()
            self.assertTrue(original.startswith(b'wOF2'))
            body_flip = bytearray(original)
            body_flip[len(original) // 2] ^= 0xFF  # header stays valid: only the pinned hash catches it
            header = bytearray(original)
            header[4:8] = b'ttcf'  # collection flavor
            wrong_length = bytearray(original)
            wrong_length[8:12] = (len(original) + 4).to_bytes(4, 'big')
            meta = bytearray(original)
            meta[28:32] = (len(original) - 4).to_bytes(4, 'big')  # extended metadata block declared
            private = bytearray(original)
            private[44:48] = (4).to_bytes(4, 'big')  # private data block declared
            cases = {
                'unapproved_content': bytes(body_flip),
                'invalid_font': [original + b'SYNTHETIC_PRIVATE_FONT_CANARY', b'wOFF' + original[4:], bytes(header),
                                 bytes(wrong_length), bytes(meta), bytes(private), b'wOF2' + os.urandom(len(original) - 4), b'wOF2', b''],
                'oversized_files': b'wOF2' + bytes(self.guard().FONT_MAX_BYTES),
            }
            for category, payloads in cases.items():
                for payload in payloads if isinstance(payloads, list) else [payloads]:
                    with self.subTest(name=name, category=category, size=len(payload), head=payload[:12]):
                        font.write_bytes(payload)
                        receipt = self.assert_rejected(category)
                        # Keep the complete directory check above. Isolate the two font
                        # entries in the transport check so growing UI assets cannot make
                        # the independent 4 MiB archive cap mask a font-specific failure.
                        archive = self.tar_of_site(names=self.FONTS)
                        self.assertLessEqual(archive.stat().st_size, self.guard().MAX_ARCHIVE_BYTES)
                        self.assertEqual(self.tar_receipt(archive),
                                         {**receipt, 'files_scanned': len(self.FONTS),
                                          'violations': {**receipt['violations'], 'missing_files': missing}})
            font.write_bytes(original)
        self.assertEqual(self.scan()["pages_artifact_guard"], "PASS")

    def test_font_names_elsewhere_or_other_woff2_names_are_rejected(self):
        font = (self.site / self.FONTS[0]).read_bytes()
        # Same file name in a subdirectory: directory scan (root only) and tar both refuse the path.
        nested = self.site / 'sub' / 'dir'
        nested.mkdir(parents=True)
        (nested / self.FONTS[0]).write_bytes(font)
        receipt = self.assert_rejected('unexpected_entries')
        self.assertIn('nonregular_entries', receipt['violations'])
        shutil.rmtree(self.site / 'sub')
        archive = self.tar_of_site([('./sub/dir/' + self.FONTS[0], font)], names=self.FONTS)
        self.assertLessEqual(archive.stat().st_size, self.guard().MAX_ARCHIVE_BYTES)
        tar_receipt = self.tar_receipt(archive)
        self.assertEqual(tar_receipt['pages_artifact_guard'], 'FAIL')
        self.assertIn('unexpected_entries', tar_receipt['violations'])
        # Another *.woff2 name with the approved bytes: no extension-wide allowance.
        for other in ('extra-ksx1001.woff2', 'Jua-Regular-KSX1001.woff2', 'jua-regular-ksx1001.woff'):
            with self.subTest(other=other):
                (self.site / other).write_bytes(font)
                self.assert_rejected('unexpected_entries')
                archive = self.tar_of_site([(other, font)], names=self.FONTS)
                self.assertLessEqual(archive.stat().st_size, self.guard().MAX_ARCHIVE_BYTES)
                tar_receipt = self.tar_receipt(archive)
                self.assertIn('unexpected_entries', tar_receipt['violations'])
                (self.site / other).unlink()

    def test_font_provenance_script_matches_guard_pins_and_css(self):
        spec = importlib.util.spec_from_file_location('font_subset_ksx1001', GUARD_PATH.with_name('font_subset_ksx1001.py'))
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)  # fontTools is imported only when subsetting
        guard = self.guard()
        self.assertEqual(set(script.FONTS), set(guard.FONT_FILES))
        for name, (_upstream, _source_digest, output_digest) in script.FONTS.items():
            self.assertEqual(guard.APPROVED_SHA256[name], output_digest)
        for name, (_upstream, digest) in script.LICENCES.items():
            self.assertEqual(guard.APPROVED_SHA256[name], digest)
        self.assertEqual(len(script.ksx1001_hangul()), 2350)
        theme = (self.baseline / 'theme.css').read_text(encoding='utf-8')
        self.assertEqual(theme.count('unicode-range: ' + script.UNICODE_RANGE + ';'), 2)
        notices = (self.baseline / 'third-party-notices.txt').read_text(encoding='utf-8')
        self.assertIn(script.UPSTREAM_COMMIT, notices)

    def test_text_checks_still_apply_to_every_non_font_file(self):
        font = (self.site / self.FONTS[0]).read_bytes()
        # Font bytes under a pinned text name (the fonts' own licence text) fail the text decode.
        (self.site / 'jua-OFL.txt').write_bytes(font)
        self.assert_rejected('invalid_format')
        shutil.copyfile(self.baseline / 'jua-OFL.txt', self.site / 'jua-OFL.txt')
        # A contact address in the licence text is still caught by the text secret patterns.
        text = (self.site / 'gaegu-OFL.txt').read_text(encoding='utf-8')
        (self.site / 'gaegu-OFL.txt').write_text(text + '\n' + 'synthetic-contact' + '@' + 'example.invalid' + '\n', encoding='utf-8')
        self.assert_rejected('secret_patterns')

    def test_legacy_ranked_membership_is_rejected_in_directory_and_tar(self):
        self.write_json(lambda data: data["universe"].update({"data": {
            "members": [{"company_id": "invented", "rank": 1}], "cutoff_mcap": 12345}}))
        receipt = self.assert_rejected("public_price_boundary")
        archive = Path(self.temp.name) / 'legacy.tar'
        with tarfile.open(archive, 'w', format=tarfile.USTAR_FORMAT) as handle:
            for path in sorted(self.site.iterdir()):
                info = handle.gettarinfo(str(path), arcname='./' + path.name)
                info.uid = info.gid = 0
                info.uname = info.gname = ''
                with path.open('rb') as body:
                    handle.addfile(info, body)
        self.assertEqual(self.guard().validate_pages_tar(archive), receipt)

    def test_altered_assets_with_unrecognized_data_fail_pinned_manifest(self):
        for name in ("app.js", "index.html", "style.css", "research.html",
                     "device-actual.js", "device-market.js", "locale.js", "entity-search.js", "device-actual.css",
                     "private-history.js", "private-history.css"):
            with self.subTest(asset=name):
                path = self.site / name
                original = path.read_bytes()
                path.write_bytes(original + b'\n/* arbitrary renamed synthetic payload */\n')
                self.assert_rejected("unapproved_content")
                path.write_bytes(original)

    def test_renamed_or_stringified_holdings_fail_in_all_public_json(self):
        for name in ("data.json", "entities.json", "actual-catalog.json"):
            for payload in ({"renamed": [{"unrecognized": "synthetic"}]},
                            json.dumps({"quantity": "99123.4567", "average_cost": "88765.4321"})):
                with self.subTest(file=name, kind=type(payload).__name__):
                    path = self.site / name
                    original = path.read_bytes()
                    self.write_json(lambda data: data.update({"unreviewed": payload}), name)
                    self.assert_rejected("unapproved_content")
                    path.write_bytes(original)

    def test_unknown_json_fields_fail_even_when_values_are_empty(self):
        self.write_json(lambda data: data.update({"unknown_future_field": None}))
        self.assert_rejected("unapproved_content")

    def test_public_contacts_and_json_escaped_contacts_are_redacted_and_rejected(self):
        contact = "synthetic-contact" + "@" + "example.invalid"
        path = self.site / "data.json"
        original = path.read_bytes()
        for escaped in (False, True):
            with self.subTest(escaped=escaped):
                data = json.loads(original)
                data["contact"] = contact
                content = json.dumps(data)
                if escaped:
                    content = content.replace("@", "\\u0040")
                path.write_text(content)
                receipt = self.scan()
                self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
                self.assertTrue(receipt["violations"].get("secret_patterns"))
                self.assertNotIn(contact, json.dumps(receipt))
        path.write_bytes(original)

    def test_existing_json_fields_deletions_and_array_order_are_pinned(self):
        mutations = (
            ("data.json", lambda data: data["companies"].append({"name": "SYNTHETIC_RENAMED_ONLY"})),
            ("entities.json", lambda data: data.update({"schema_version": 999})),
            ("actual-catalog.json", lambda data: data["instruments"][0].update({"target_units": 999})),
            ("data.json", lambda data: data.pop("changes")),
            ("actual-catalog.json", lambda data: data["instruments"].reverse()),
        )
        for name, mutate in mutations:
            with self.subTest(file=name):
                original = (self.site / name).read_bytes()
                self.write_json(mutate, name)
                self.assert_rejected("unapproved_content")
                (self.site / name).write_bytes(original)

    def test_populated_sensitive_fields_are_reported_in_nested_json(self):
        cases = ("quantity", "average_cost", "averageCost", "amount", "cash", "balance",
                 "account", "account_number", "market_value", "marketValue", "money",
                 "money_value", "mcap", "cutoff_mcap", "cost_basis", "purchase_price",
                 "net_worth", "holdings", "positions", "actual_holdings")
        original = (self.site / "data.json").read_bytes()
        for key in cases:
            with self.subTest(key=key):
                self.write_json(lambda data: data.update({"nested": [{key: "99123.4567"}]}))
                self.assert_rejected("sensitive_json_fields")
                (self.site / "data.json").write_bytes(original)

    def test_zero_false_and_nested_values_are_populated_sensitive_fields(self):
        original = (self.site / "data.json").read_bytes()
        for value in (0, "0", False, {"renamed": None}, [None]):
            with self.subTest(value_type=type(value).__name__):
                self.write_json(lambda data: data.update({"quantity": value}))
                self.assert_rejected("sensitive_json_fields")
                (self.site / "data.json").write_bytes(original)

    def test_empty_sensitive_fields_still_fail_hash_without_false_populated_count(self):
        for value in (None, "", [], {}):
            with self.subTest(value_type=type(value).__name__):
                original = (self.site / "data.json").read_bytes()
                self.write_json(lambda data: data.update({"quantity": value}))
                receipt = self.assert_rejected("unapproved_content")
                self.assertNotIn("sensitive_json_fields", receipt["violations"])
                (self.site / "data.json").write_bytes(original)

    def test_private_device_schema_fails_without_any_amount_fields(self):
        for schema in ("device-actual-holdings/1", "device-actual-export/1"):
            with self.subTest(schema=schema):
                original = (self.site / "data.json").read_bytes()
                self.write_json(lambda data: data.update({"nested": {"schema": schema}}))
                self.assert_rejected("private_device_schema")
                (self.site / "data.json").write_bytes(original)

    def test_account_holdings_markers_fail_in_public_build_output(self):
        # Owner 2026-12-05 (DC-117, ACCOUNT_STORAGE_DESIGN_20261205.md §6.2, §7 item 3): the account holdings schema (any key
        # spelling, any letter case) and its ownership value USER_ACCOUNT_PRIVATE (any key, nested or in a list) are refused in
        # published JSON, like the device ledger; nothing else needed.
        for label, change in (
                ("schema", lambda data: data.update({"nested": {"schema": "account-actual-holdings/1"}})),
                ("schema_version", lambda data: data.update({"nested": {"schema_version": "account-actual-holdings/2"}})),
                ("Schema spelling", lambda data: data.update({"nested": {"Schema": "ACCOUNT_ACTUAL_HOLDINGS/1"}})),
                ("ownership", lambda data: data.update({"nested": {"ownership": "USER_ACCOUNT_PRIVATE"}})),
                ("owner.storage", lambda data: data.update({"nested": {"owner": {"role": "USER", "storage": "USER_ACCOUNT_PRIVATE"}}})),
                ("in a list, any case", lambda data: data.update({"nested": ["x", " user_account_private "]}))):
            with self.subTest(label=label):
                original = (self.site / "data.json").read_bytes()
                self.write_json(change)
                self.assert_rejected("private_device_schema")
                violations = Counter()
                self.guard()._check_payload("data.json", (self.site / "data.json").read_bytes(), violations)
                self.assertEqual(violations["private_device_schema"], 1)
                (self.site / "data.json").write_bytes(original)
        # Narrowing only: the current build still passes, and other values are untouched.
        guard = self.guard()
        for value in ({"schema": "account-favorites/1"}, {"ownership": "USER_ACCOUNT"}, {"note": "account actual holdings"}):
            violations = Counter()
            guard._inspect_json(value, violations)
            self.assertNotIn("private_device_schema", violations, value)
        self.assertEqual(self.scan()["pages_artifact_guard"], "PASS")

    def test_secret_injection_in_html_js_css_and_json_fails_without_leaking(self):
        canary = "SYNTHETIC_" + "CANARY_99123_88765_ONLY"
        samples = ('-----BEGIN PRIVATE KEY-----\n' + canary + '\n-----END PRIVATE KEY-----',
                   'api_key="' + canary + '"', 'access_token: "' + canary + '"',
                   'Authorization: Bearer ' + canary)
        for name in ("index.html", "app.js", "style.css"):
            original = (self.site / name).read_bytes()
            for sample in samples:
                with self.subTest(file=name, kind=sample.split()[0]):
                    (self.site / name).write_bytes(original + sample.encode())
                    receipt = self.assert_rejected("secret_patterns")
                    self.assertNotIn(canary, json.dumps(receipt))
                    (self.site / name).write_bytes(original)
        self.write_json(lambda data: data.update({"api_key": canary}))
        self.assert_rejected("secret_patterns")

    def test_extra_repo_environment_archive_and_local_files_fail_safe_diagnostics(self):
        for name in ("README.md", ".env", "private-canary.zip", "local/sensitive-canary.json",
                     ".git/config", "nested/extra.js"):
            with self.subTest(kind=Path(name).suffix):
                path = self.site / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text("SYNTHETIC_ONLY", encoding="utf-8")
                receipt = self.assert_rejected("unexpected_entries")
                diagnostic = json.dumps(receipt)
                self.assertNotIn(name, diagnostic)
                self.assertNotIn("SYNTHETIC_ONLY", diagnostic)
                path.unlink()
                if path.parent != self.site:
                    path.parent.rmdir()

    def test_missing_expected_file_fails(self):
        (self.site / "actual-catalog.json").unlink()
        self.assert_rejected("missing_files")

    def test_symlink_file_and_directory_fail_without_following_targets(self):
        outside = Path(self.temp.name) / "outside"
        outside.mkdir()
        (outside / "synthetic-private.json").write_text('{"quantity":"99123.4567"}')
        (self.site / "outside-link").symlink_to(outside, target_is_directory=True)
        self.assert_rejected("nonregular_entries")
        (self.site / "outside-link").unlink()
        (self.site / "data.json").unlink()
        (self.site / "data.json").symlink_to(outside / "synthetic-private.json")
        receipt = self.assert_rejected("nonregular_entries")
        self.assertNotIn("sensitive_json_fields", receipt["violations"])

    def test_symlink_artifact_root_fails(self):
        link = Path(self.temp.name) / "site-link"
        link.symlink_to(self.site, target_is_directory=True)
        self.assertEqual(self.scan(link)["pages_artifact_guard"], "FAIL")

    def test_nonregular_fifo_fails_without_opening(self):
        os.mkfifo(self.site / "injected-fifo")
        self.assert_rejected("nonregular_entries")

    def test_missing_or_nondirectory_root_fails_cli_without_paths_or_traceback(self):
        for path in (Path(self.temp.name) / "absent-private-canary", self.site / "app.js"):
            with self.subTest(kind=path.exists()):
                result = self.cli(path)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(json.loads(result.stdout)["pages_artifact_guard"], "FAIL")
                self.assertEqual(result.stderr, "")
                self.assertNotIn(str(path), result.stdout)

    def test_invalid_json_duplicate_keys_and_nonfinite_numbers_fail(self):
        for payload in ('{broken', '{"quantity":null,"quantity":"99123.4567"}',
                        '{"quantity":null,"\\u0071uantity":"SYNTHETIC_ONLY"}',
                        '{"unrecognized":NaN}', '{"unrecognized":Infinity}',
                        '{"unrecognized":1e999}', '{"unrecognized":"\\ud800"}'):
            with self.subTest(kind=payload[:15]):
                (self.site / "data.json").write_text(payload, encoding="utf-8")
                self.assert_rejected("invalid_format")

    def test_invalid_utf8_and_binary_text_files_fail(self):
        for name, payload in (("data.json", b'\xff'), ("app.js", b'\xff'),
                              ("index.html", b'\x00binary'), ("style.css", b'\x01binary')):
            with self.subTest(file=name):
                original = (self.site / name).read_bytes()
                (self.site / name).write_bytes(payload)
                self.assert_rejected("invalid_format")
                (self.site / name).write_bytes(original)

    def test_oversized_and_extremely_nested_payloads_fail_safely(self):
        (self.site / "app.js").write_bytes(b"x" * (2 * 1024 * 1024 + 1))
        self.assert_rejected("oversized_files")
        (self.site / "app.js").write_bytes((self.baseline / "app.js").read_bytes())
        (self.site / "data.json").write_text("[" * 1200 + "0" + "]" * 1200)
        self.assert_rejected("invalid_format")

    def test_canonical_json_reformatting_remains_approved(self):
        for name in ("data.json", "entities.json", "actual-catalog.json"):
            self.write_json(lambda data: None, name)
            path = self.site / name
            path.write_text(json.dumps(json.loads(path.read_text()), indent=2, sort_keys=True))
        self.assertEqual(self.scan()["pages_artifact_guard"], "PASS")

    def test_cli_malformed_json_never_emits_parser_values_or_paths(self):
        for payload in ('{"SYNTHETIC_CANARY_99123_ONLY":',
                        '{"quantity":null,"\\u0071uantity":"SYNTHETIC_CANARY_99123_ONLY"}',
                        '{"unrecognized":"\\ud800"}', "[" * 1200 + "0" + "]" * 1200):
            with self.subTest(kind=payload[:2]):
                (self.site / "data.json").write_text(payload)
                result = self.cli()
                self.assertEqual(result.returncode, 1)
                receipt = json.loads(result.stdout)
                self.assertGreater(receipt["violations"].get("invalid_format", 0), 0)
                self.assertNotIn("SYNTHETIC_CANARY", result.stdout)
                self.assertNotIn(str(self.site), result.stdout)
                self.assertEqual(result.stderr, "")

    def test_cli_failure_diagnostics_contain_only_status_and_counts(self):
        canary = "SYNTHETIC_" + "PRIVATE_99123_88765_ONLY"
        self.write_json(lambda data: data.update({"quantity": canary}))
        result = self.cli()
        self.assertEqual(result.returncode, 1)
        receipt = json.loads(result.stdout)
        self.assertEqual(set(receipt), {"pages_artifact_guard", "files_scanned", "violations"})
        self.assertTrue(all(isinstance(count, int) for count in receipt["violations"].values()))
        self.assertNotIn(canary, result.stdout + result.stderr)
        self.assertNotIn(str(self.site), result.stdout + result.stderr)
        self.assertEqual(result.stderr, "")

    def test_invalid_cli_arguments_fail_without_echoing_paths_or_values(self):
        for args in ([], ["--artifact-dir"],
                     ["--artifact-dir", str(self.site), "--pages-artifact", "SYNTHETIC_PRIVATE_ARG_ONLY"],
                     ["--artifact-dir", str(self.site), "SYNTHETIC_PRIVATE_ARG_ONLY"]):
            with self.subTest(argument_count=len(args)):
                result = subprocess.run(
                    [sys.executable, str(GUARD_PATH), *args],
                    capture_output=True, text=True, check=False,
                )
                self.assertEqual(result.returncode, 1)
                receipt = json.loads(result.stdout)
                self.assertEqual(receipt["violations"], {"invalid_arguments": 1})
                self.assertNotIn("SYNTHETIC_PRIVATE_ARG_ONLY", result.stdout)
                self.assertNotIn(str(self.site), result.stdout)
                self.assertEqual(result.stderr, "")

    def make_tar(self, *, extras=(), omit=(), root=True, format=tarfile.GNU_FORMAT):
        archive_path = Path(self.temp.name) / "artifact.tar"
        with tarfile.open(archive_path, "w", format=format) as archive:
            if root:
                info = tarfile.TarInfo("./")
                info.type = tarfile.DIRTYPE
                archive.addfile(info)
            for path in sorted(self.site.iterdir()):
                if path.name in omit:
                    continue
                info = tarfile.TarInfo("./" + path.name)
                payload = path.read_bytes()
                info.size = len(payload)
                archive.addfile(info, io.BytesIO(payload))
            for info, payload in extras:
                archive.addfile(info, io.BytesIO(payload))
        return archive_path

    def tar_receipt(self, path=None):
        return self.guard().validate_pages_tar(path or self.make_tar())

    def test_github_pages_tar_shape_passes_same_guard(self):
        receipt = self.tar_receipt()
        self.assertEqual(receipt["pages_artifact_guard"], "PASS")
        self.assertEqual(receipt["files_scanned"], 191)  # 190 + scope-part-private-live.js (#806); 189 + operating-display-axes.json; 188 + scope-part-private-market-phase.js (browser wrapper from #745, 12/7); 185 + scope-part-stat-radar-values.js, scope-part-event-price-response.js and scope-part-technical.js (published before the page loads them, owner 12/7); 184 + scope-part-private-hookup.js (the private hookup published before the page loads it, DC-109 P2); 183 + scope-part-operating-disclosures.js (part B published before the page loads it, owner 12/6); 182 + scope-part-qgv-detail.js (DC-118 screen part published beside the scope preview, #437 12/6); 179 + the stage-0 scope preview app-scope.html/.js/.css (PR-C, owner 12/4 DC-101); 178 + common-taxonomy.js (owner 2026-11-22, common dictionary reader moved from #526); 176 + the owner-private panels kis-private.js and private-expand-live.js (owner 2026-11-15 narrow Pages guard exception, PAGES_PRIVATE_EXCEPTIONS); 137 + the public preview (DC-51, owner 2026-11-14): app.html, preview-banner.css, app-screen-detail.js and 36 web_app files (tests/test_web_app_preview.py); 136 + qgv-official.js (central V reader, PR-D, owner decision D8 (b)); 133 + three TARGET v1 assets (#248); 129 + self-hosted OFL fonts (IA-11, 2026-10-20): jua/gaegu WOFF2 subsets + jua-OFL.txt/gaegu-OFL.txt; 129 = 126 + macro evidence (#351, owner approval 2026-10-20): macro-evidence.js/.css/.json; 119 (macro-cycle-ring.js/.css; incl. TA P1 modules chart-bars.js, pattern-config-defaults.js, pattern-engine.js, pattern-history.js, 2026-10-20) + chart renderer (P1-7/P1-8, 2026-10-20): chart-renderer.js, chart-workbench.js/.css, vendored lightweight-charts 5.2.1 + LICENSE/NOTICE/third-party notices; before that: 106 - the four removed home-bg-*.svg (2026-10-18) + universe-company.js/.css + doodles.js + ia-screens.js (owner IA 2026-10-18) + company-names-ko.json (KR-NAMES 2026-10-18) + stat-radar.js/.css + v-coverage.js/.css + price-time.js (D10 price time 2026-10-18) + data-refresh.js (2026-10-18)
        self.assertEqual(receipt["violations"], {})
        size = self.make_tar().stat().st_size
        if size > self.guard().ARCHIVE_WARN_BYTES:  # owner decision 2026-10-23: pass, but report the growth
            warnings.warn(f"Pages build tar is {size} bytes, above the 6 MiB warning line (limit 8 MiB)")

    def test_exact_upload_action_tar_command_with_normalized_owners_passes(self):
        archive_path = Path(self.temp.name) / "action-artifact.tar"
        environment = os.environ.copy()
        environment["TAR_OPTIONS"] = "--owner=0 --group=0 --numeric-owner"
        subprocess.run(
            ["tar", "--dereference", "--hard-dereference", "--directory", str(self.site),
             "-cf", str(archive_path), "--exclude=.git", "--exclude=.github", "."],
            env=environment, capture_output=True, check=True,
        )
        self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "PASS")

    def test_tar_cli_passes_and_emits_only_same_safe_receipt(self):
        archive_path = self.make_tar()
        result = subprocess.run(
            [sys.executable, str(GUARD_PATH), "--pages-artifact", str(archive_path)],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["pages_artifact_guard"], "PASS")
        self.assertEqual(result.stderr, "")

    def test_tar_cli_warns_above_the_warning_line_and_still_passes(self):
        guard = self.guard()
        self.assertEqual((guard.ARCHIVE_WARN_BYTES, guard.MAX_ARCHIVE_BYTES), (6 * 1024 * 1024, 8 * 1024 * 1024))
        archive_path = self.make_tar()
        guard.ARCHIVE_WARN_BYTES = archive_path.stat().st_size - 1
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = guard.main(["--pages-artifact", str(archive_path)])
        self.assertEqual(code, 0)
        self.assertEqual(json.loads(out.getvalue())["pages_artifact_guard"], "PASS")
        self.assertTrue(err.getvalue().startswith("::warning title=Pages artifact size::"), err.getvalue())
        self.assertNotIn(str(archive_path), err.getvalue())

    def test_tar_file_names_without_dot_prefix_are_allowed(self):
        archive_path = Path(self.temp.name) / "artifact.tar"
        with tarfile.open(archive_path, "w", format=tarfile.GNU_FORMAT) as archive:
            for path in self.site.iterdir():
                info = tarfile.TarInfo(path.name)
                payload = path.read_bytes()
                info.size = len(payload)
                archive.addfile(info, io.BytesIO(payload))
        self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "PASS")

    def test_tar_rejects_absolute_traversal_nested_and_unknown_paths_without_extracting(self):
        for name in ("/tmp/private-canary.json", "../outside.json", "./../outside.json",
                     "./local/holdings.json", "./.git/config", "./.env", "./extra.zip",
                     "./nested/../app.js", ".//app.js", "././app.js", "app.js/"):
            with self.subTest(kind=name[:5]):
                payload = b'{"quantity":"99123.4567"}'
                info = tarfile.TarInfo(name)
                info.size = len(payload)
                archive_path = self.make_tar(extras=((info, payload),))
                receipt = self.tar_receipt(archive_path)
                self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
                self.assertNotIn(name, json.dumps(receipt))
                self.assertFalse((Path(self.temp.name) / "outside.json").exists())

    def test_tar_rejects_duplicate_expected_files_even_if_both_are_approved(self):
        # Keep the complete, otherwise valid archive. Duplicate a small approved
        # asset so the independent 4 MiB transport cap cannot mask this check.
        payload = (self.site / "app-config.js").read_bytes()
        files = len(list(self.site.iterdir()))
        for name in ("app-config.js", "./app-config.js"):
            with self.subTest(prefix=name[:2]):
                info = tarfile.TarInfo(name)
                info.size = len(payload)
                archive = self.make_tar(extras=((info, payload),))
                self.assertLessEqual(archive.stat().st_size, self.guard().MAX_ARCHIVE_BYTES)
                self.assertEqual(self.tar_receipt(archive), {
                    "pages_artifact_guard": "FAIL", "files_scanned": files + 1,
                    "violations": {"duplicate_entries": 1},
                })

    def test_tar_rejects_symlink_hardlink_directory_fifo_and_sparse_members(self):
        for type_ in (tarfile.SYMTYPE, tarfile.LNKTYPE, tarfile.DIRTYPE,
                      tarfile.FIFOTYPE, tarfile.GNUTYPE_SPARSE):
            with self.subTest(type=type_):
                info = tarfile.TarInfo("./app.js")
                info.type = type_
                info.linkname = "../outside-private-canary"
                receipt = self.tar_receipt(self.make_tar(extras=((info, b""),), omit=("app.js",)))
                self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
                self.assertGreater(receipt["violations"].get("nonregular_entries", 0), 0)

    def test_tar_rejects_changed_private_json_and_missing_public_catalog(self):
        self.write_json(lambda data: data.update({"quantity": "99123.4567"}))
        receipt = self.tar_receipt()
        self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
        self.assertGreater(receipt["violations"].get("sensitive_json_fields", 0), 0)
        shutil.copyfile(self.baseline / "data.json", self.site / "data.json")
        receipt = self.tar_receipt(self.make_tar(omit=("actual-catalog.json",)))
        self.assertGreater(receipt["violations"].get("missing_files", 0), 0)

    def test_tar_rejects_pax_metadata_and_compressed_archives(self):
        payload = (self.site / "app.js").read_bytes()
        info = tarfile.TarInfo("./app.js")
        info.size = len(payload)
        info.pax_headers = {"comment": "SYNTHETIC_PRIVATE_CANARY_ONLY"}
        archive_path = self.make_tar(extras=((info, payload),), omit=("app.js",), format=tarfile.PAX_FORMAT)
        self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")
        with tarfile.open(archive_path, "w:gz") as archive:
            archive.add(self.site, arcname=".")
        self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")

    def test_tar_rejects_hidden_gnu_longname_and_longlink_metadata(self):
        for type_, metadata in ((tarfile.GNUTYPE_LONGNAME, b"./app.js\x00"),
                                (tarfile.GNUTYPE_LONGLINK, b"SYNTHETIC_PRIVATE_CANARY\x00")):
            with self.subTest(type=type_):
                hidden = tarfile.TarInfo("././@LongLink")
                hidden.type = type_
                hidden.size = len(metadata)
                approved = tarfile.TarInfo("./app.js")
                payload = (self.site / "app.js").read_bytes()
                approved.size = len(payload)
                archive_path = self.make_tar(
                    extras=((hidden, metadata), (approved, payload)), omit=("app.js",),
                )
                self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")

    def test_tar_rejects_unchecked_trailing_data_and_member_padding(self):
        archive_path = self.make_tar()
        archive_path.write_bytes(archive_path.read_bytes() + b'{"quantity":"SYNTHETIC_ONLY"}')
        with self.subTest(kind="trailing"):
            self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")
        archive_path = self.make_tar()
        with tarfile.open(archive_path, "r:") as archive:
            member = next(member for member in archive if member.isfile() and member.size % 512)
            padding_offset = member.offset_data + member.size
        payload = bytearray(archive_path.read_bytes())
        payload[padding_offset] = ord("X")
        archive_path.write_bytes(payload)
        with self.subTest(kind="padding"):
            self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")

    def test_tar_rejects_private_data_in_regular_header_metadata(self):
        payload = (self.site / "app.js").read_bytes()
        for field in ("uname", "gname", "linkname"):
            with self.subTest(field=field):
                info = tarfile.TarInfo("./app.js")
                info.size = len(payload)
                setattr(info, field, "SYNTHETIC_PRIVATE_CANARY_ONLY")
                receipt = self.tar_receipt(self.make_tar(extras=((info, payload),), omit=("app.js",)))
                self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
                self.assertNotIn("SYNTHETIC_PRIVATE_CANARY", json.dumps(receipt))

    def test_tar_rejects_ignored_numeric_suffixes_and_unused_device_numbers(self):
        for start, field in ((108, b"0\x00123456"), (136, b"0\x001234567\x00\x00\x00"),
                             (329, b"1234567\x00"), (337, b"1234567\x00")):
            with self.subTest(header_field_offset=start):
                archive_path = self.make_tar()
                with tarfile.open(archive_path, "r:") as archive:
                    offset = next(member.offset for member in archive if member.name.endswith("/app.js"))
                payload = bytearray(archive_path.read_bytes())
                payload[offset + start:offset + start + len(field)] = field
                payload[offset + 148:offset + 156] = b" " * 8
                checksum = sum(payload[offset:offset + 512])
                payload[offset + 148:offset + 156] = f"{checksum:06o}".encode() + b"\x00 "
                archive_path.write_bytes(payload)
                self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")

    def test_tar_missing_symlink_binary_oversized_and_truncated_archives_fail_safely(self):
        archive_path = Path(self.temp.name) / "missing-private-canary.tar"
        self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")
        archive_path.symlink_to(self.make_tar())
        self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")
        archive_path.unlink()
        for payload in (b"not an archive", b"x" * (8 * 1024 * 1024 + 1)):
            archive_path.write_bytes(payload)
            receipt = self.tar_receipt(archive_path)
            self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
            if len(payload) > 8 * 1024 * 1024:
                self.assertEqual(self.guard().MAX_ARCHIVE_BYTES, 8 * 1024 * 1024)  # owner approval 2026-10-23 (was 4 MiB)
                self.assertEqual(receipt, {'pages_artifact_guard': 'FAIL', 'files_scanned': 0,
                                           'violations': {'oversized_archive': 1}})
        valid = self.make_tar()
        archive_path.write_bytes(valid.read_bytes()[:10000])
        self.assertEqual(self.tar_receipt(archive_path)["pages_artifact_guard"], "FAIL")

    # ---- private area boundary (owner approval 2026-10-31; PRIVATE_AREA_KIS_DESIGN_20261031.md §7, §18.3, §20.1) ----------
    # Canaries are assembled at run time so this file carries no KIS marker itself (tests/test_private_boundary_static.py
    # scans every tracked file). All values are synthetic.
    KIS_CANARIES = (
        'openapi.korea' + 'investment.com', 'https://OPENAPIVTS.Korea' + 'Investment.com:29443/oauth2/tokenP',
        'HHDFS' + '76240000', 'FHKST' + '03010100', 'FHKSW' + '00000001', 'hhdfs' + '76950200',
        'TTTC' + '0802U', 'CTRP' + '6504R', 'KIS_APP' + '_KEY', 'kis_app' + '_secret',
    )
    PRIVATE_SCHEMA_CANARIES = ('const S="private' + '-bars/1";', "x = {schema: 'k" + "is-us-daily'};",
                               "'private" + "-liquidity/1'", "if (v.schema === 'K" + "IS-x/2') {}")
    PRIVATE_PATH_CANARIES = ("fetch(W + '/k" + "is/us-daily')", "'/lab" + "/backtest'", "u + '/priv" + "ate'",
                             "'/k" + "is'", "'https://x.workers.dev/k" + "is?x=1'")

    def check(self, name, payload):
        violations = Counter()
        self.guard()._check_payload(name, payload, violations)
        return violations

    def test_current_build_carries_no_private_area_marker(self):
        guard = self.guard()
        receipt = self.scan()
        self.assertEqual(receipt["pages_artifact_guard"], "PASS")
        for category in ("kis_markers", "private_area_schema", "private_area_paths"):
            self.assertNotIn(category, receipt["violations"])
        # The legacy exception is exactly the files that read the device price-history answer today, nothing more.
        readers = {path.name for path in self.baseline.iterdir() if path.suffix != '.woff2' and path.suffix != '.png'
                   and guard.LEGACY_PRIVATE_SCHEMA in path.read_text(encoding='utf-8')}
        self.assertEqual(readers, guard.LEGACY_PRIVATE_SCHEMA_FILES)
        self.assertTrue(guard.LEGACY_PRIVATE_SCHEMA_FILES <= set(guard.APPROVED_SHA256))

    def test_kis_markers_fail_in_every_text_kind_and_never_leak(self):
        for marker in self.KIS_CANARIES:
            for name in ("index.html", "app.js", "style.css", "third-party-notices.txt", "research.html"):
                with self.subTest(marker=marker[:9], file=name):
                    original = (self.baseline / name).read_bytes()
                    violations = self.check(name, original + ("\n/* " + marker + " */\n").encode())
                    self.assertGreater(violations["kis_markers"], 0)
        # Directory and CLI mode: the category fails the build and the receipt never repeats the marker.
        marker = self.KIS_CANARIES[1]
        (self.site / "app.js").write_bytes((self.baseline / "app.js").read_bytes() + marker.encode())
        receipt = self.assert_rejected("kis_markers")
        self.assertNotIn(marker, json.dumps(receipt))
        result = self.cli()
        self.assertEqual(result.returncode, 1)
        self.assertNotIn(marker, result.stdout + result.stderr)
        self.assertIn("kis_markers", json.loads(result.stdout)["violations"])

    def test_kis_markers_in_json_values_and_keys_fail_even_when_escaped(self):
        original = (self.baseline / "data.json").read_text(encoding="utf-8")
        for marker in self.KIS_CANARIES:
            for place in ("value", "key", "escaped"):
                with self.subTest(marker=marker[:9], place=place):
                    data = json.loads(original)
                    data["nested"] = {marker: 1} if place == "key" else {"note": "PLACEHOLDER"}
                    text = json.dumps(data)
                    hidden = marker if place != "escaped" else "".join("\\u%04x" % ord(c) for c in marker)
                    text = text.replace("PLACEHOLDER", hidden)
                    self.assertGreater(self.check("data.json", text.encode())["kis_markers"], 0)

    def test_private_schema_names_fail_in_json_at_any_depth_and_in_code(self):
        original = (self.baseline / "data.json").read_text(encoding="utf-8")
        legacy = self.guard().LEGACY_PRIVATE_SCHEMA  # no JSON exception, not even for the legacy name
        for key in ("schema", "schema_version", "Schema", "SCHEMA-VERSION"):
            for value in ("k" + "is-us-daily/1", "private" + "-bars/1", " K" + "IS-x", "private" + "-quote/1", legacy):
                with self.subTest(key=key, value=value):
                    data = json.loads(original)
                    data["nested"] = [{"deeper": {key: value}}]
                    self.assertEqual(self.check("data.json", json.dumps(data).encode())["private_area_schema"], 1)
        for sample in self.PRIVATE_SCHEMA_CANARIES:
            for name in ("app.js", "index.html", "chart-bars.js"):
                with self.subTest(sample=sample[:12], file=name):
                    payload = (self.baseline / name).read_bytes() + ("\n" + sample + "\n").encode()
                    self.assertGreater(self.check(name, payload)["private_area_schema"], 0)

    def test_legacy_private_history_name_is_admitted_only_exactly_and_only_in_its_readers(self):
        guard = self.guard()
        legacy = guard.LEGACY_PRIVATE_SCHEMA
        for name in sorted(guard.LEGACY_PRIVATE_SCHEMA_FILES):
            with self.subTest(file=name):
                payload = (self.baseline / name).read_bytes()
                self.assertNotIn("private_area_schema", self.check(name, payload + ("\n'" + legacy + "'\n").encode()))
                for other in (legacy.replace("p", "P", 1), legacy.upper(), legacy.replace("/1", "/2"), "private" + "-history-v2/1"):
                    self.assertEqual(self.check(name, payload + ("\n'" + other + "'\n").encode())["private_area_schema"], 1)
        for name in ("app.js", "company-screen.js", "index.html", "style.css"):
            with self.subTest(file=name):
                payload = (self.baseline / name).read_bytes() + ("\n'" + legacy + "'\n").encode()
                self.assertEqual(self.check(name, payload)["private_area_schema"], 1)

    def test_private_worker_paths_fail_in_code(self):
        for sample in self.PRIVATE_PATH_CANARIES:
            for name in ("app.js", "index.html", "private-history.js", "service-worker.js"):
                with self.subTest(sample=sample[:14], file=name):
                    payload = (self.baseline / name).read_bytes() + ("\n" + sample + "\n").encode()
                    self.assertGreater(self.check(name, payload)["private_area_paths"], 0)
        # The app's own hash route '/lab' and prose such as public/private are not Worker paths.
        for sample in ("{id:'lab',path:'/lab'}", "/* public/private split */", "'/laboratory'", "'/private-subset-root'"):
            with self.subTest(sample=sample):
                payload = (self.baseline / "app.js").read_bytes() + ("\n" + sample + "\n").encode()
                self.assertNotIn("private_area_paths", self.check("app.js", payload))

    def test_private_worker_paths_fail_in_json_values_even_when_escaped(self):
        original = (self.baseline / "data.json").read_text(encoding="utf-8")
        # Security review B3 (10/31): an absolute URL counts only on a Worker host or the Pages origin; relative paths always.
        # ("see https://x.invalid/LAB/y" moved from failing to passing with that rule; the same text on the Worker host and on
        # the Pages origin still fails.)
        failing = ("/k" + "is/us-daily", "https://x.workers.dev/k" + "is/us-daily", "//x.workers.dev/lab" + "/backtest",
                   "/priv" + "ate", "see https://x.workers.dev/LAB" + "/y", "/k" + "is?x=1",
                   "see https://kco994553-star.github.io/LAB" + "/y", "HTTPS://A.B.Workers.Dev:443/priv" + "ate/x",
                   "https://example.invalid/news, /k" + "is/us-daily")
        passing = ("https://news.invalid/en-us/research/lab/x", "https://ex.invalid/private-equity/x", "public/private",
                   "lab results", "see https://x.invalid/LAB" + "/y", "https://www.example.com/lab" + "/2026/10/chip-story",
                   "https://ir.example.invalid/k" + "is/annual-report", "//cdn.example.invalid/priv" + "ate/x",
                   "https://workers.dev.example.invalid/k" + "is/x", "https://x.workers.dev" + "@" + "news.invalid/lab" + "/x")  # user info split: no address-shaped literal (EMAIL_PATTERN)
        for value in failing + passing:
            for escaped in (False, True):
                with self.subTest(value=value, escaped=escaped):
                    data = json.loads(original)
                    data["nested"] = {"link": value}
                    text = json.dumps(data)
                    if escaped:
                        text = text.replace("/", "\\/")
                    count = self.check("data.json", text.encode())["private_area_paths"]
                    self.assertEqual(count, 1 if value in failing else 0)

    def test_news_link_with_a_lab_first_segment_passes_and_the_worker_kis_url_fails(self):
        # Security review B3 (10/31): the live news-signals.json can hold any publisher link; only the Worker host counts.
        guard = self.guard()
        news = "https://www.example.com/lab" + "/2026/10/chip-story"
        worker = "https://private-investment-history.example-account.workers.dev/k" + "is/us-daily"
        self.assertFalse(guard.private_value_path(news))
        self.assertTrue(guard.private_value_path(worker))
        original = (self.baseline / "data.json").read_text(encoding="utf-8")
        for link, expected in ((news, 0), (worker, 1)):
            with self.subTest(link=link):
                data = json.loads(original)
                data["nested"] = {"articles": [{"url": link, "title": "x"}]}
                self.assertEqual(self.check("data.json", json.dumps(data).encode())["private_area_paths"], expected)

    def test_order_tr_ids_need_a_delimiter_so_random_base64_scores_zero(self):
        guard = self.guard()
        # 2 MB of deterministic random base64 (the company-logos.json shape) carries no KIS marker.
        blob = base64.b64encode(random_bytes(1_500_000, seed=20261031)).decode("ascii")
        self.assertGreaterEqual(len(blob), 2_000_000)
        self.assertEqual(guard.kis_marker_count(blob), 0)
        order = "TTTC" + "0802U"
        for text in (order, "tr_id=" + order, "'" + order + "'", '"' + order.lower() + '"', "x " + order + "\n",
                     "+" + order + "/"):
            with self.subTest(text=text):
                self.assertEqual(guard.kis_marker_count(text), 1)
        for text in ("x" + order, order + "9", "A" + order + "b"):     # touched by a letter or digit: not an id
            with self.subTest(text=text):
                self.assertEqual(guard.kis_marker_count(text), 0)
        self.assertEqual(guard.kis_marker_count("HHDFS" + "76240000const"), 1)   # quotation ids keep the old match

    def test_order_tr_families_match_the_route_gate_and_catch_every_family(self):
        guard = self.guard()
        from investment_system.private_area import kis_routes
        self.assertEqual(guard.KIS_ORDER_TR_FAMILIES, kis_routes.ORDER_TR_FAMILIES)
        # Security review B4 (10/31): US orders, futures / options orders and the account inquiries the guard missed.
        for tr_id in ("TTTT" + "1002U", "TTTT" + "1006U", "TTTO" + "1101U", "CTSC" + "9115R", "CTOS" + "4001R",
                      "VTTO" + "1101U"):
            with self.subTest(tr_id=tr_id):
                self.assertEqual(guard.kis_marker_count("tr_id: " + tr_id), 1)
                self.assertGreater(self.check("app.js", (self.baseline / "app.js").read_bytes()
                                              + ("\n'" + tr_id + "'\n").encode())["kis_markers"], 0)
        for family in kis_routes.ORDER_TR_FAMILIES:
            with self.subTest(family=family):
                self.assertEqual(guard.kis_marker_count(family + "0001A"), 1)
                self.assertIsNotNone(kis_routes.FORBIDDEN_TR_FAMILIES.search(family + "0001A"))

    def test_private_area_markers_fail_the_tar_mode_with_the_same_receipt(self):
        (self.site / "app.js").write_bytes((self.baseline / "app.js").read_bytes()
                                           + ("\n" + self.KIS_CANARIES[2] + self.PRIVATE_SCHEMA_CANARIES[0]
                                              + self.PRIVATE_PATH_CANARIES[0] + "\n").encode())
        receipt = self.scan()
        for category in ("kis_markers", "private_area_schema", "private_area_paths"):
            self.assertGreater(receipt["violations"].get(category, 0), 0)
        self.assertEqual(self.tar_receipt(self.make_tar()), receipt)

    # ---- the one narrow exception: owner-private panels on Pages (owner approval 2026-11-15; PAGES_PRIVATE_EXCEPTIONS) ------
    # The two paths (owner 2026-11-22: status and stock; the four older per-file routes no panel read are dropped) and the
    # schema names are assembled at run time.
    EXCEPTED = "kis-private.js"
    # Owner 2026-12-05 (DC-117, ACCOUNT_STORAGE_DESIGN_20261205.md §7 item 2): the account data route joins the two KIS routes.
    ACCOUNT_PATH = "/" + "priv" + "ate/data"
    # Owner 2026-12-05 (DC-109 bundle A §5 item 3, PRIVATE_HOOKUP_CONTRACT_20261206.md P1): the screen pack route joins them.
    KIS_PATHS = tuple("/" + "k" + "is/" + route for route in ("status", "stock")) + (ACCOUNT_PATH, "/" + "k" + "is/pack")
    # Proposed with the private-only screen's reader (D-1216-6 P2, owner approval pending): the six assembly routes.
    ASSEMBLY = ("qgv", "classification", "macro", "charts", "relations", "disclosures")
    KIS_PATHS += tuple("/" + "priv" + "ate/" + route for route in ASSEMBLY)
    # The approved bytes of kis-private.js (the screen pack reader, DC-109 P1).
    EXCEPTED_SHA256 = "e29367a8cb4efb094e8fe7928bc8b6f15d1a4b68a699ac45fe7d6fe2c10539ab"
    KIS_SCHEMAS = tuple("k" + "is-" + name for name in ("bars/1", "bars/1/analysis", "technical-measures/1", "qgv/1", "status/1", "stock-view/1"))
    KIS_SCHEMAS += tuple("priv" + "ate-" + route + "/1" for route in ASSEMBLY)

    def repinned(self, guard, name, payload, exception=True):
        """Pin `payload` as the approved bytes of `name` (and as the exception's bytes when `exception`), on this guard copy."""
        digest = hashlib.sha256(payload).hexdigest()
        guard.APPROVED_SHA256[name] = digest
        if exception and name in guard.PAGES_PRIVATE_EXCEPTIONS:
            guard.PAGES_PRIVATE_EXCEPTIONS[name]["sha256"] = digest
        return guard

    def check_with(self, guard, name, payload):
        violations = Counter()
        guard._check_payload(name, payload, violations)
        return violations

    def test_pages_private_exception_is_one_file_with_fixed_lists_and_pinned_bytes(self):
        guard = self.guard()
        self.assertEqual(set(guard.PAGES_PRIVATE_EXCEPTIONS), {self.EXCEPTED})
        record = guard.PAGES_PRIVATE_EXCEPTIONS[self.EXCEPTED]
        self.assertEqual(set(record), {"sha256", "paths", "schemas"})
        self.assertEqual(record["paths"], self.KIS_PATHS)
        self.assertEqual(record["schemas"], self.KIS_SCHEMAS)
        published = (self.baseline / self.EXCEPTED).read_bytes()
        source = GUARD_PATH.parents[1] / "src/investment_system/product/web_app" / self.EXCEPTED
        self.assertEqual(published, source.read_bytes(), "published byte-identical to the source")
        self.assertEqual(record["sha256"], hashlib.sha256(published).hexdigest())
        self.assertEqual(record["sha256"], guard.APPROVED_SHA256[self.EXCEPTED])
        self.assertEqual(record["sha256"], self.EXCEPTED_SHA256)
        # Exactly the names in the file: every whole schema-name token the guard's own patterns find is listed, and every
        # listed name is there (no stale entry). Each path is there exactly once as a single-quoted literal.
        text = published.decode("utf-8")
        tokens = {guard._whole_token(text, m.start(), m.end()) for m in guard.PRIVATE_SCHEMA_NAME.finditer(text)}
        tokens |= {m.group(1) for m in guard.PRIVATE_SCHEMA_FIELD.finditer(text)}
        self.assertEqual(tokens, set(self.KIS_SCHEMAS))
        for path in self.KIS_PATHS:
            self.assertEqual(text.count("'" + path + "'"), 1, path)
        # Without the exception the same bytes fail both rules: 10 paths and 17 schema-name hits (the published build passes).
        self.assertEqual(guard.private_code_paths(text), 10)
        # The private routes are named nowhere else in the file (no other spelling, comment or concatenation): the account
        # route and the six assembly routes, once each.
        self.assertEqual(len(re.findall(r"/priv" + r"ate(?![a-z0-9_.-])", text.casefold())), 7)
        self.assertEqual(guard.private_schema_names(text), 17)
        self.assertEqual(self.check_with(guard, self.EXCEPTED, published), Counter())
        # private-expand-live.js needs no exception: it trips no rule, and only kis-private.js is excepted.
        expand = (self.baseline / "private-expand-live.js").read_bytes().decode("utf-8")
        self.assertEqual((guard.private_code_paths(expand), guard.private_schema_names(expand), guard.kis_marker_count(expand)),
                         (0, 0, 0))
        self.assertEqual(self.check_with(guard, "private-expand-live.js", expand.encode("utf-8")), Counter())
        # Nothing else moves: limits stay.
        self.assertEqual((guard.MAX_FILE_BYTES, guard.MAX_ENTRIES), (2 * 1024 * 1024, 200))

    def test_pages_private_exception_fails_an_extra_kis_path_even_when_repinned(self):
        published = (self.baseline / self.EXCEPTED).read_bytes()
        for extra, expected in (("f('/" + "k" + "is/news')", 1), ("f('/" + "k" + "is/status/x')", 1), ("'/lab" + "/x'", 1),
                                ("'/priv" + "ate/x'", 1), ("'/K" + "IS/STATUS'", 1), ('"' + self.KIS_PATHS[0] + '"', 1),
                                ("'" + self.KIS_PATHS[0] + "'", 11),  # a listed path named twice excuses none of the ten
                                *(("f('/" + "k" + "is/" + old + "')", 1) for old in ("chart", "analysis", "technical", "qgv"))):
            with self.subTest(extra=extra):
                payload = published + ("\n" + extra + "\n").encode()
                guard = self.repinned(self.guard(), self.EXCEPTED, payload)
                self.assertEqual(dict(self.check_with(guard, self.EXCEPTED, payload)), {"private_area_paths": expected})
                (self.site / self.EXCEPTED).write_bytes(payload)
                receipt = guard.scan_artifact(self.site)
                self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
                self.assertEqual(receipt["violations"], {"private_area_paths": expected})

    def test_pages_private_exception_fails_an_extra_schema_name_even_when_repinned(self):
        published = (self.baseline / self.EXCEPTED).read_bytes()
        k, p = "k" + "is", "private"
        for extra in ("const X='" + k + "-news/1';", "const X='" + p + "-bars/1';", "const X='" + k.upper() + "-QGV/1';",
                      "'" + k + "-qgv/1.2'", "'" + k + "-qgv/2'", "x='a." + k + "-qgv/1'", "x={schema:'" + k + "-qgv/1," + k + "-x'}",
                      "x={schema:'" + k + "-other'}", "'" + k + "-bars/1/other'"):
            with self.subTest(extra=extra):
                payload = published + ("\n" + extra + "\n").encode()
                guard = self.repinned(self.guard(), self.EXCEPTED, payload)
                self.assertEqual(dict(self.check_with(guard, self.EXCEPTED, payload)), {"private_area_schema": 1})
                (self.site / self.EXCEPTED).write_bytes(payload)
                self.assertEqual(guard.scan_artifact(self.site)["violations"], {"private_area_schema": 1})
        # A listed name repeated in prose is still the listed name.
        payload = published + ("\n/* " + self.KIS_SCHEMAS[3] + " again */\n").encode()
        self.assertEqual(self.check_with(self.repinned(self.guard(), self.EXCEPTED, payload), self.EXCEPTED, payload), Counter())

    def test_pages_private_exception_fails_a_changed_byte_without_a_repin(self):
        published = (self.baseline / self.EXCEPTED).read_bytes()
        changed = published.replace(b"Owner-private", b"Owner-Private", 1)
        self.assertNotEqual(changed, published)
        # Neither pin moved: no exception at all, every rule on the whole file, and the hash pin fails.
        guard = self.guard()
        both = {"private_area_paths": 10, "private_area_schema": 17}
        self.assertEqual(dict(self.check_with(guard, self.EXCEPTED, changed)), {**both, "unapproved_content": 1})
        (self.site / self.EXCEPTED).write_bytes(changed)
        self.assertEqual(guard.scan_artifact(self.site)["violations"], {**both, "unapproved_content": 1})
        self.assertEqual(self.tar_receipt(self.tar_of_site())["violations"], {**both, "unapproved_content": 1})
        # Only APPROVED_SHA256 re-pinned: the exception's own pin still binds it to the old bytes.
        guard = self.repinned(self.guard(), self.EXCEPTED, changed, exception=False)
        self.assertEqual(dict(self.check_with(guard, self.EXCEPTED, changed)), both)
        # Only the exception re-pinned: the hash pin fails.
        guard = self.guard()
        guard.PAGES_PRIVATE_EXCEPTIONS[self.EXCEPTED]["sha256"] = hashlib.sha256(changed).hexdigest()
        self.assertEqual(dict(self.check_with(guard, self.EXCEPTED, changed)), {"unapproved_content": 1})
        # Both re-pinned (an approved change): passes.
        self.assertEqual(self.check_with(self.repinned(self.guard(), self.EXCEPTED, changed), self.EXCEPTED, changed), Counter())

    def test_pages_private_exception_strings_fail_in_every_other_file(self):
        published = (self.baseline / self.EXCEPTED).read_bytes()
        literals = "const R={" + ",".join("a%d:'%s'" % (i, path) for i, path in enumerate(self.KIS_PATHS)) + "};" \
                   + "const S={" + ",".join("b%d:'%s'" % (i, name) for i, name in enumerate(self.KIS_SCHEMAS)) + "};"
        for name in ("private-expand-live.js", "screen-qgv-live.js", "loader.js", "app.js", "app.html", "index.html"):
            with self.subTest(file=name):
                # The whole excepted file under another published name, re-pinned there: no exception.
                guard = self.repinned(self.guard(), name, published)
                self.assertEqual(dict(self.check_with(guard, name, published)), {"private_area_paths": 10, "private_area_schema": 17})
                # The listed strings alone, appended to that file and re-pinned: each counts (kis-bars/1/analysis holds one hit).
                payload = (self.baseline / name).read_bytes() + ("\n" + literals + "\n").encode()
                guard = self.repinned(self.guard(), name, payload)
                self.assertEqual(dict(self.check_with(guard, name, payload)), {"private_area_paths": 10, "private_area_schema": 12})
                (self.site / name).write_bytes(payload)
                self.assertEqual(guard.scan_artifact(self.site)["violations"], {"private_area_paths": 10, "private_area_schema": 12})
                (self.site / name).write_bytes((self.baseline / name).read_bytes())
        # In JSON there is no exception either.
        data = json.loads((self.baseline / "data.json").read_text(encoding="utf-8"))
        data["nested"] = {"schema": self.KIS_SCHEMAS[3], "link": self.KIS_PATHS[0]}
        violations = self.check("data.json", json.dumps(data).encode())
        self.assertEqual((violations["private_area_schema"], violations["private_area_paths"]), (1, 1))

    def test_account_route_fails_in_every_other_public_file(self):
        # DC-117: only kis-private.js may name the account data route; any other published file that does is refused, in any
        # quoting, as a full Worker URL, or as a JSON value.
        account = self.ACCOUNT_PATH
        for name in ("private-expand-live.js", "prices.js", "app-scope.js", "app-scope.html", "loader.js", "app.js", "index.html"):
            for source in ("f('" + account + "')", 'f("' + account + '/favorites")', "f(`" + account + "`)",
                           "f('https://x.workers.dev" + account + "/holdings')"):
                with self.subTest(file=name, source=source):
                    payload = (self.baseline / name).read_bytes() + ("\n" + source + "\n").encode()
                    guard = self.repinned(self.guard(), name, payload)
                    self.assertGreaterEqual(self.check_with(guard, name, payload)["private_area_paths"], 1)
        data = json.loads((self.baseline / "data.json").read_text(encoding="utf-8"))
        data["nested"] = {"link": account + "/recent"}
        self.assertEqual(self.check("data.json", json.dumps(data).encode())["private_area_paths"], 1)

    def test_pages_private_exception_file_at_another_location_fails(self):
        published = (self.baseline / self.EXCEPTED).read_bytes()
        guard = self.guard()
        # Directory mode: in a subdirectory, or under another name, it is an unexpected entry and the root file is missing.
        for place in ("owner/" + self.EXCEPTED, "kis-private-2.js", "KIS-PRIVATE.JS", self.EXCEPTED + ".js"):
            with self.subTest(place=place):
                with tempfile.TemporaryDirectory() as folder:
                    site = Path(folder) / "site"
                    shutil.copytree(self.baseline, site)
                    (site / self.EXCEPTED).unlink()
                    (site / place).parent.mkdir(parents=True, exist_ok=True)
                    (site / place).write_bytes(published)
                    receipt = guard.scan_artifact(site)
                    self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
                    self.assertGreater(receipt["violations"].get("unexpected_entries", 0), 0)
                    self.assertEqual(receipt["violations"].get("missing_files"), 1)
        # Tar mode: the root member passes with the same receipt as the directory; a nested member is unexpected.
        self.assertEqual(self.scan()["pages_artifact_guard"], "PASS")
        self.assertEqual(self.tar_receipt(self.tar_of_site()), self.scan())
        names = {p.name for p in self.site.iterdir()} - {self.EXCEPTED}
        for member in ("./owner/" + self.EXCEPTED, "owner/" + self.EXCEPTED, "./a/../" + self.EXCEPTED):
            with self.subTest(member=member):
                receipt = self.tar_receipt(self.tar_of_site(extra=((member, published),), names=names))
                self.assertEqual(receipt["pages_artifact_guard"], "FAIL")
                self.assertGreater(receipt["violations"].get("unexpected_entries", 0), 0)
                self.assertNotIn("private_area_paths", receipt["violations"])  # an unexpected entry is never read as the file


def random_bytes(size, seed):
    import random
    return random.Random(seed).randbytes(size)


class OperatingDisplayAxesGuardTests(unittest.TestCase):
    """operating-display-axes.json: one added name, raw-bytes hash pin, 64 KiB cap, strict schema (#437 7549076692)."""
    NAME = "operating-display-axes.json"
    SOURCE = Path(__file__).resolve().parents[1] / "src/investment_system/research/data/operating-display-axes.json"
    FIXTURE = Path(__file__).resolve().parent / "fixtures/public-sec-operating-20261206.json"

    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location("pages_artifact_guard_axes", GUARD_PATH)
        cls.guard = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.guard)
        cls.committed = cls.SOURCE.read_bytes()

    def check(self, payload):
        violations = Counter()
        self.guard._check_payload(self.NAME, payload, violations)
        return dict(violations)

    @staticmethod
    def dump(value):
        return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")

    def mutated(self, mutate):
        value = json.loads(self.committed)
        mutate(value)
        return self.dump(value)

    def first(self, value):
        return value["records"][sorted(value["records"])[0]]

    def test_pins_and_limits(self):
        self.assertEqual(hashlib.sha256(self.committed).hexdigest(), self.guard.OPERATING_DISPLAY_AXES_SHA256)
        self.assertEqual(self.guard.OPERATING_DISPLAY_AXES_SHA256,
                         "015f974c23fe925bf555216a70560bbddc04075cbd2122ea5cc0f0b80e951e75")
        self.assertEqual(len(self.committed), 51416)
        self.assertEqual(self.guard.OPERATING_DISPLAY_AXES_MAX_BYTES, 64 * 1024)
        self.assertIn(self.NAME, self.guard.ALLOWED_NAMES)
        self.assertNotIn(self.NAME, self.guard.APPROVED_SHA256)
        self.assertEqual(self.guard.MAX_ENTRIES, 200)

    def test_the_exact_committed_file_is_accepted(self):
        self.assertEqual(self.check(self.committed), {})
        self.guard.require_operating_display_axes(json.loads(self.committed))

    def test_a_round_trip_of_the_same_value_is_the_same_bytes(self):
        self.assertEqual(self.dump(json.loads(self.committed)), self.committed)

    def test_wrong_hash_is_rejected(self):
        # Same value, other bytes (no trailing newline): schema passes, the raw pin does not.
        self.assertEqual(self.check(self.committed.rstrip(b"\n")), {"unapproved_content": 1})
        changed = self.mutated(lambda v: self.first(v).update(stale=not self.first(v)["stale"]))
        self.assertEqual(self.check(changed), {"unapproved_content": 1})

    def test_numeric_value_is_rejected(self):
        for mutate in (lambda v: self.first(v).update(stale=1),
                       lambda v: self.first(v).update(growth=0.2),
                       lambda v: self.first(v).update(tags=[1]),
                       lambda v: v.update(as_of=20261206),
                       lambda v: v.update(version=1)):
            violations = self.check(self.mutated(mutate))
            self.assertEqual(violations.get("operating_display_axes_boundary"), 1, violations)
            self.assertEqual(violations.get("unapproved_content"), 1, violations)
            with self.assertRaises(ValueError):
                self.guard.require_operating_display_axes(json.loads(self.mutated(mutate)))

    def test_extra_or_missing_field_is_rejected(self):
        for mutate in (lambda v: self.first(v).update(score="high"),
                       lambda v: self.first(v).pop("reasons"),
                       lambda v: v.update(extra=None),
                       lambda v: v.pop("as_of"),
                       lambda v: v["records"].pop(sorted(v["records"])[0])):
            violations = self.check(self.mutated(mutate))
            self.assertEqual(violations.get("operating_display_axes_boundary"), 1, violations)

    def test_unknown_or_repeated_word_is_rejected(self):
        for mutate in (lambda v: self.first(v).update(growth="very_high"),
                       lambda v: self.first(v).update(cycle="defensive"),
                       lambda v: self.first(v).update(tags=["turnaround"]),
                       lambda v: self.first(v).update(tags=["stalwart", "stalwart"]),
                       lambda v: self.first(v).update(reasons=["PRICE_MISSING"]),
                       lambda v: self.first(v).update(reasons=["SOURCE_UNAVAILABLE", "SOURCE_UNAVAILABLE"]),
                       lambda v: self.first(v).update(stale="false"),
                       lambda v: v.update(version="operating-display-axes/2")):
            violations = self.check(self.mutated(mutate))
            self.assertEqual(violations.get("operating_display_axes_boundary"), 1, violations)

    def test_oversized_file_is_rejected(self):
        padded = self.committed[:-1] + b" " * (64 * 1024) + b"\n"
        violations = self.check(padded)
        self.assertEqual(violations.get("oversized_files"), 1, violations)

    def test_built_artifact_carries_it_and_its_absence_is_missing(self):
        with tempfile.TemporaryDirectory() as folder:
            site = Path(folder) / "site"
            spec = importlib.util.spec_from_file_location('public_cockpit_builder_axes', GUARD_PATH.with_name('build_pages_cockpit.py'))
            builder = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(builder)
            builder.build_public_cockpit(site)
            self.assertEqual((site / self.NAME).read_bytes(), self.committed)
            self.assertEqual(self.guard.scan_artifact(site)["pages_artifact_guard"], "PASS")
            (site / self.NAME).unlink()
            self.assertEqual(self.guard.scan_artifact(site)["violations"], {"missing_files": 1})
            (site / self.NAME).write_bytes(self.mutated(lambda v: self.first(v).update(growth="very_high")))
            self.assertEqual(self.guard.scan_artifact(site)["violations"],
                             {"operating_display_axes_boundary": 1, "unapproved_content": 1})

    def test_the_committed_file_reproduces_from_the_public_fixture(self):
        from investment_system.research.six_display_types import operating_display_pack
        fixture_bytes = self.FIXTURE.read_bytes()
        self.assertEqual(hashlib.sha256(fixture_bytes).hexdigest(),
                         "7db74a643b526a849265e1af3366deb1c5d5a70356cd09920c50270ee4c981f6")
        fixture = json.loads(fixture_bytes)
        roster = json.loads((Path(__file__).resolve().parents[1]
                             / "src/investment_system/universe/universe_codes_v1.json").read_text(encoding="utf-8"))
        pack = operating_display_pack(fixture["records"], roster, as_of=fixture["as_of"])
        self.assertEqual(self.dump(pack), self.committed)


class ExamplePreviewGuardTests(unittest.TestCase):
    """example_preview_boundary (owner 11/30): the stage-0 scope preview's three root files, pinned in APPROVED_SHA256 since
    PR-C (required). Mutations are re-pinned on a guard copy so each rule is seen on its own."""
    NAMES = ("app-scope.html", "app-scope.js", "app-scope.css")

    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.site = Path(cls.temp.name) / "site"
        spec = importlib.util.spec_from_file_location("public_cockpit_builder_scope", GUARD_PATH.with_name("build_pages_cockpit.py"))
        builder = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(builder)
        builder.build_public_cockpit(cls.site, scope_preview=True)

    def guard(self):
        spec = importlib.util.spec_from_file_location("pages_artifact_guard", GUARD_PATH)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def check(self, name, payload, repin=True):
        guard = self.guard()
        if repin:
            guard.APPROVED_SHA256[name] = hashlib.sha256(payload).hexdigest()
        violations = Counter()
        guard._check_payload(name, payload, violations)
        return violations

    def mutated(self, name, old, new, count=1):
        text = (self.site / name).read_text(encoding="utf-8")
        self.assertEqual(text.count(old), count, (name, old))
        return text.replace(old, new).encode("utf-8")

    def test_published_preview_passes_and_is_pinned_and_required(self):
        guard = self.guard()
        receipt = guard.scan_artifact(self.site)
        self.assertEqual(receipt, {"pages_artifact_guard": "PASS", "files_scanned": 191, "violations": {}})  # + scope-part-private-live.js (#806); + operating-display-axes.json
        self.assertFalse(hasattr(guard, "EXAMPLE_PREVIEW_SHA256"))  # PR-C moved the three pins into APPROVED_SHA256
        self.assertEqual(guard.EXAMPLE_PREVIEW_FILES, frozenset(self.NAMES))
        for name in self.NAMES:
            self.assertEqual(guard.APPROVED_SHA256[name], hashlib.sha256((self.site / name).read_bytes()).hexdigest())
            self.assertIn(name, guard.ALLOWED_NAMES)
            self.assertNotIn(name, guard.PAGES_PRIVATE_EXCEPTIONS)  # no private exception
            self.assertEqual(self.check(name, (self.site / name).read_bytes(), repin=False), Counter())
        self.assertEqual(guard.MAX_ENTRIES, 200)
        # Absent: each one is missing_files now that it is required.
        for name in self.NAMES:
            (self.site / name).rename(Path(self.temp.name) / name)
            try:
                receipt = guard.scan_artifact(self.site)
                self.assertEqual(receipt["pages_artifact_guard"], "FAIL", name)
                self.assertEqual(receipt["violations"], {"missing_files": 1}, name)
            finally:
                (Path(self.temp.name) / name).rename(self.site / name)

    def test_changed_bytes_without_a_new_pin_are_unapproved(self):
        payload = (self.site / "app-scope.js").read_bytes() + b"\n"
        self.assertEqual(self.check("app-scope.js", payload, repin=False), Counter({"unapproved_content": 1}))

    def test_marker_is_required_in_page_and_bundle(self):
        for name in ("app-scope.html", "app-scope.js"):
            text = (self.site / name).read_text(encoding="utf-8").replace("예시 자료", "예시")
            self.assertEqual(self.check(name, text.encode("utf-8"))["example_preview_boundary"], 1, name)

    def test_page_needs_the_fixed_csp_noindex_and_no_inline_script(self):
        guard = self.guard()
        csp = guard.EXAMPLE_PREVIEW_CSP
        # Owner 12/4: connect-src 'self'; DC-109 (bundle A item 2): + the Worker origin in connect-src and (login step) the three
        # GIS sources of §3. Any other host, the §3 oauth2 value it leaves out, the pre-login value or none at all is refused.
        worker = guard.EXAMPLE_PREVIEW_WORKER_ORIGIN
        self.assertEqual(worker, "https://private-investment-history.kco994553." + "workers" + ".dev")
        self.assertEqual(csp, "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; "
                              "style-src 'self' https://accounts.google.com/gsi/style; connect-src 'self' " + worker + "; "
                              "img-src 'self' data:; frame-src https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'none'")
        gis_script, gis_style, gis_frame = ("script-src 'self' https://accounts.google.com/gsi/client", "style-src 'self' https://accounts.google.com/gsi/style",
                                            "frame-src https://accounts.google.com;")
        cases = {
            "weaker csp": self.mutated("app-scope.html", "connect-src 'self' " + worker, "connect-src 'self' " + worker + " https://oauth2.googleapis.com"),
            "pre-login csp": self.mutated("app-scope.html", f'content="{csp}"', 'content="' + csp.replace(gis_script, "script-src 'self'").replace(
                gis_style, "style-src 'self'").replace(gis_frame, "frame-src 'none';") + '"'),
            "wider gis script": self.mutated("app-scope.html", gis_script, "script-src 'self' https://accounts.google.com"),
            "apis script": self.mutated("app-scope.html", gis_script, gis_script + " https://apis.google.com/js/api.js"),
            "wider frame": self.mutated("app-scope.html", gis_frame, "frame-src https://accounts.google.com https://docs.google.com;"),
            "frame self": self.mutated("app-scope.html", gis_frame, "frame-src 'self' https://accounts.google.com;"),
            "sheets connect": self.mutated("app-scope.html", "connect-src 'self' " + worker, "connect-src 'self' https://sheets.googleapis.com " + worker),
            "stage-0 csp": self.mutated("app-scope.html", "connect-src 'self' " + worker, "connect-src 'self'"),
            "old csp": self.mutated("app-scope.html", "connect-src 'self' " + worker, "connect-src 'none'"),
            "another worker": self.mutated("app-scope.html", worker, "https://other.kco994553." + "workers" + ".dev"),
            "no csp": self.mutated("app-scope.html", f'<meta http-equiv="Content-Security-Policy" content="{csp}" />', ""),
            "two csp": self.mutated("app-scope.html", '<meta name="robots"', f'<meta http-equiv="Content-Security-Policy" content="{csp}" />\n<meta name="robots"'),
            "no noindex": self.mutated("app-scope.html", '<meta name="robots" content="noindex, nofollow" />', ""),
            "index allowed": self.mutated("app-scope.html", "noindex, nofollow", "index, follow"),
            "inline script": self.mutated("app-scope.html", "</body>", "<script>1</script></body>"),
        }
        for label, payload in cases.items():
            self.assertGreaterEqual(self.check("app-scope.html", payload)["example_preview_boundary"], 1, label)

    def test_worker_origin_is_allowed_only_once_inside_the_page_csp_meta(self):
        # DC-109 bundle A §3 guard item 3 ("가드는 필요한 최소만 푼다"): the published page passes with the Worker origin in its
        # one CSP meta; the same origin anywhere else, or a second copy of the CSP, is refused.
        guard = self.guard()
        worker, csp = guard.EXAMPLE_PREVIEW_WORKER_ORIGIN, guard.EXAMPLE_PREVIEW_CSP
        page = (self.site / "app-scope.html").read_text(encoding="utf-8")
        self.assertEqual(page.count(worker), 1)
        self.assertEqual(page.count('content="' + csp + '"'), 1)
        self.assertEqual(self.check("app-scope.html", page.encode("utf-8"), repin=False), Counter())
        self.assertEqual(guard.example_preview_violations("app-scope.html", page), 0)
        # Without the exception the page would hit the Worker-host refusal once (the allowed position is the only one).
        self.assertEqual(sum(len(p.findall(page)) for p in guard.EXAMPLE_PREVIEW_REFUSED), 1)
        refused = {
            "comment": page.replace("</body>", "<!-- " + worker + " --></body>"),
            "script src": page.replace("</body>", '<script defer src="' + worker + '/x.js"></script></body>'),
            "other meta": page.replace('<meta name="robots"', '<meta name="x" content="' + worker + '" />\n<meta name="robots"'),
            "title": page.replace("<title>", "<title>" + worker + " "),
            "second csp copy in a comment": page.replace("</body>", '<!-- content="' + csp + '" --></body>'),
            "bare host": page.replace("</body>", "private-investment-history.kco994553." + "workers" + ".dev</body>"),
        }
        for label, text in refused.items():
            with self.subTest(position=label):
                self.assertNotEqual(text, page, label)
                self.assertGreaterEqual(self.check("app-scope.html", text.encode("utf-8"))["example_preview_boundary"], 1, label)
        # The same origin or the whole CSP attribute in the bundle or the stylesheet: still refused there (page only).
        for name in ("app-scope.js", "app-scope.css"):
            for extra in (worker, 'content="' + csp + '"'):
                with self.subTest(file=name, extra=extra[:20]):
                    text = (self.site / name).read_text(encoding="utf-8") + "\n/* " + extra + " */\n"
                    self.assertGreaterEqual(self.check(name, text.encode("utf-8"))["example_preview_boundary"], 1)
        # Other pages are not EXAMPLE_PREVIEW_FILES: the exception does not reach them (their own rules are unchanged).
        self.assertNotIn("app.html", guard.EXAMPLE_PREVIEW_FILES)
        self.assertEqual(guard.example_preview_violations("app.html", page), 0)

    def test_data_names_exchange_codes_worker_host_and_private_columns_are_refused(self):
        host = "example." + "workers" + ".dev"
        for name in self.NAMES:
            for extra in ("sec-qgv2.json", "qgv-official" + ".json", "NY" + "SE:ABC", "nasdaq" + ": x", host,
                          "private" + "_rank_market", "momentum" + "_6m", "daily" + "_return_pct", "group" + "_index"):
                text = (self.site / name).read_text(encoding="utf-8") + "\n/* " + extra + " */\n"
                self.assertGreaterEqual(self.check(name, text.encode("utf-8"))["example_preview_boundary"], 1, (name, extra))

    def test_every_existing_rule_still_runs_on_the_three_files(self):
        base = (self.site / "app-scope.js").read_text(encoding="utf-8")
        cases = {
            "kis_markers": "korea" + "investment.com",
            "private_area_paths": "'/" + "kis/status'",
            "private_area_schema": "'" + "kis-" + "qgv/2'",
            "secret_patterns": "owner" + "@" + "example.com",
        }
        for rule, extra in cases.items():
            violations = self.check("app-scope.js", (base + "\nconst z=" + extra + ";\n").encode("utf-8"))
            self.assertGreaterEqual(violations[rule], 1, rule)
        # A file of the same name inside a folder is an unexpected entry, as for every other name.
        nested = Path(self.temp.name) / "nested"
        shutil.copytree(self.site, nested)
        (nested / "sub").mkdir()
        shutil.copyfile(self.site / "app-scope.js", nested / "sub" / "app-scope.js")
        self.assertIn("unexpected_entries", self.guard().scan_artifact(nested)["violations"])


if __name__ == "__main__":
    unittest.main()
