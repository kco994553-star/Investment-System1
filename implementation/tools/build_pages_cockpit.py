"""Export public cockpit metadata for Pages; never accept holdings or demo input."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
# Sibling pipeline tools (public_screens_pipeline, universe_domains_pipeline) also when loaded by file path.
if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.append(str(Path(__file__).resolve().parent))
from investment_system.product.web_mvp import build, repository_bundle

# Stage-0 scope screen preview (app-scope.html, app-scope.js, app-scope.css; tools/build_scope_preview.py, owner 11/30).
# PUBLISHED (PR-C, owner 12/4 DC-101): the deploy build (this file's CLI, run by cockpit-pages.yml and
# sec-daily-public-inputs.yml) writes the three files, pinned in pages_artifact_guard.py APPROVED_SHA256. There is no CLI
# flag or environment switch for it on purpose. Tests may pass scope_preview=False to build the artifact without them.
SCOPE_PREVIEW_PUBLISH = True

# Operating display axes (#437 7549076692, delegated decision 4): the committed public pack, read by the scope part
# display-axes.js from the Pages root. Copied byte for byte only at its pinned SHA-256 (also pinned in pages_artifact_guard.py),
# on every build: the preserve-only and replay deploy steps only replace their own files, so this copy reaches every deploy.
OPERATING_DISPLAY_AXES_SOURCE = (Path(__file__).resolve().parents[1]
                                 / 'src/investment_system/research/data/operating-display-axes.json')
OPERATING_DISPLAY_AXES_NAME = 'operating-display-axes.json'
OPERATING_DISPLAY_AXES_SHA256 = '015f974c23fe925bf555216a70560bbddc04075cbd2122ea5cc0f0b80e951e75'


def emit_operating_display_axes(out: Path, source: Path = OPERATING_DISPLAY_AXES_SOURCE) -> None:
    payload = Path(source).read_bytes()
    if hashlib.sha256(payload).hexdigest() != OPERATING_DISPLAY_AXES_SHA256:
        raise ValueError('operating display axes differ from the pinned file')
    (Path(out) / OPERATING_DISPLAY_AXES_NAME).write_bytes(payload)


def build_public_cockpit(out: Path, *, sec_m2_candidate=None, preview: bool = True, scope_preview: bool | None = None) -> Path:
    out = Path(out)
    if out.is_symlink() or (out.exists() and (not out.is_dir() or any(out.iterdir()))):
        raise ValueError('Pages output must be an empty regular directory')
    bundle = repository_bundle()
    result = build(out, bundle=bundle, sec_m2_candidate=sec_m2_candidate)
    assets = Path(__file__).resolve().parents[1] / 'src/investment_system/product/web_assets'
    # Licence texts for the vendored chart renderer (lightweight-charts 5.2.1), pinned by the guard.
    # Self-hosted OFL fonts (IA-11): WOFF2 subsets and their licence texts, also pinned by exact name and hash.
    for name in ('manifest.json', 'icon-192.png', 'icon-512.png', 'lightweight-charts-5.2.1.LICENSE.txt',
                 'lightweight-charts-5.2.1.NOTICE.txt', 'third-party-notices.txt',
                 'jua-regular-ksx1001.woff2', 'gaegu-regular-ksx1001.woff2', 'jua-OFL.txt', 'gaegu-OFL.txt'):
        shutil.copyfile(assets / name, out / name)
    # Price-free Universe504 code list for the Google sheet Universe tab (validated by the guard).
    from investment_system.universe.universe_codes import FILENAME as UNIVERSE_CODES, public_payload
    (out / UNIVERSE_CODES).write_text(json.dumps(public_payload(), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    # Reviewed Korean company-name table (KR-NAMES): display and search only, validated by the guard against the reviewed file.
    from investment_system.universe.company_names_ko import FILENAME as COMPANY_NAMES, public_payload as names_payload
    (out / COMPANY_NAMES).write_text(json.dumps(names_payload(), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    # Company domains and local PNG logo bundle; the browser never contacts logo providers.
    from universe_domains_pipeline import emit as emit_domains
    emit_domains(out)
    from company_logos_pipeline import emit as emit_logos
    emit_logos(out)
    from public_screens_pipeline import emit
    emit(out)
    from public_classification_pipeline import emit as emit_classification
    emit_classification(out)
    from dart_daily import emit as emit_dart
    emit_dart(out)
    from sec_disclosures import emit_empty as emit_disclosures
    emit_disclosures(out)
    from news_signals import emit_empty as emit_news
    emit_news(out)
    from macro_evidence import emit_empty as emit_macro_evidence
    emit_macro_evidence(out)
    emit_operating_display_axes(out)
    # Public preview of the new frontend (DC-51, owner 2026-11-14): app.html beside index.html, pinned by the guard.
    # The development build (build_web_app.py) replaces the current screens instead, so it builds without it.
    if preview:
        from web_app_preview import emit as emit_preview
        emit_preview(out)
        # Beside it, the stage-0 scope preview: when SCOPE_PREVIEW_PUBLISH is on (PR-C), unless a test asks otherwise.
        if SCOPE_PREVIEW_PUBLISH if scope_preview is None else scope_preview:
            from build_scope_preview import emit as emit_scope
            emit_scope(out)
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', required=True)
    parser.add_argument('--sec-m2-candidate', help='Explicit private M2 JSON, projected into price-free research candidates')
    args = parser.parse_args()
    try:
        from investment_system.product.sec_m2_candidates import load_candidates
        candidate = load_candidates(args.sec_m2_candidate) if args.sec_m2_candidate else None
        build_public_cockpit(Path(args.out), sec_m2_candidate=candidate)
    except (OSError, ValueError):
        print('Pages public build failed', file=sys.stderr)
        return 1
    print('Pages public cockpit built')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
