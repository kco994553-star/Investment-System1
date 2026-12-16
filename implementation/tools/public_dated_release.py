#!/usr/bin/env python3
"""Attach the day's checked public Pages data files to a dated GitHub Release (P1, D-1216-6-3/6-4).

Run by sec-daily-public-inputs.yml after deploy, on exactly the artifact deploy published. Only the files on the P1
asset list (Codex 0, #437 7768091549) are attached, plus a manifest of name, bytes and sha256. Everything else in the
artifact (held, excluded and out-of-scope files, code, fonts) is never attached.

macro-evidence.json is attached only when every series in it is PUBLIC in the macro registry and, when a Census
series is present, the Census attribution sentence is present in the file as a string value. Otherwise it is
withheld and the manifest names it with a fixed reason (an unreadable or unexpected document too); the other files are still attached.

Never overwrite: a release for the tag that already exists must hold only assets equal (name, sha256) to this build.
Missing assets of an earlier, interrupted attempt are added; any differing asset stops the step with
PUBLIC_RELEASE_EXISTS_DIFFERENT and nothing is replaced or deleted.

Token: env PUBLIC_RELEASE_TOKEN only (the job's GITHUB_TOKEN with contents: write). It is never printed.
Output: fixed lines with counts only.

  build   --artifact-dir DIR --out DIR --commit SHA --run-id N   (edition day = collection.run_day of sec-public-inputs.json)
  publish --repo OWNER/NAME --staged DIR --commit SHA
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
from investment_system.macro import evidence_sources as macro_sources  # noqa: E402

API = 'https://api.github.com'
UPLOADS = 'https://uploads.github.com'
SCHEMA = 'public-inputs-release/1'
MANIFEST = 'public-inputs-manifest.json'
TAG_PREFIX = 'public-inputs-'
MACRO_EVIDENCE = 'macro-evidence.json'
CENSUS_ATTRIBUTION = ('This product uses the Census Bureau Data API but is not endorsed or certified by the '
                      'Census Bureau.')

# P1 asset list v3 (#437 7766946369, Codex 0 7768091549): the 17 included files.
INCLUDED = (
    'sec-public-inputs.json', 'sec-universe-shares.json', 'sec-universe-qg.json', 'sec-qgv2.json',
    'sec-qg-factors.json', 'sec-valuation-inputs.json', 'sec-filing-windows.json', 'sec-disclosures.json',
    'sec-disclosures-operating.json', 'sec-13f-changes.json', 'company-types-pricefree.json', 'universe-codes.json',
    'company-names-ko.json', 'universe-domains.json', 'qgv-official.json', 'qgv-official-status.json',
    MACRO_EVIDENCE,
)
# Required every day; the others may be absent before their first publication and are then simply not attached.
REQUIRED = ('sec-public-inputs.json', 'sec-universe-shares.json', 'sec-universe-qg.json')
_DAY = re.compile(r'20\d{6}')
_SHA = re.compile(r'[0-9a-f]{40}')


class ReleaseError(RuntimeError):
    pass


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


MACRO_SCHEMAS = ('macro-evidence/1', 'macro-evidence/2')


def _census_attributed(doc: dict, census: set) -> bool:
    """macro-evidence/2 only (#437 7776903542): a top-level attributions entry holding the Census sentence verbatim
    and naming every Census series in the file. v1 files have no attributions field, so they never pass."""
    if doc.get('schema') != 'macro-evidence/2':
        return False
    entries = doc.get('attributions')
    if not isinstance(entries, list):
        return False
    for entry in entries:
        if (isinstance(entry, dict) and entry.get('text') == CENSUS_ATTRIBUTION and isinstance(entry.get('series'), list)
                and all(isinstance(s, str) for s in entry['series']) and census <= set(entry['series'])):
            return True
    return False


def macro_evidence_reason(data: bytes) -> str | None:
    """None when macro-evidence.json may be attached, else a fixed reason code. Never raises."""
    try:
        doc = json.loads(data)
    except (ValueError, RecursionError):
        return 'MACRO_EVIDENCE_INVALID'
    if not isinstance(doc, dict) or doc.get('schema') not in MACRO_SCHEMAS:
        return 'MACRO_EVIDENCE_INVALID'
    series_map, indicators = doc.get('series'), doc.get('indicators')
    if not isinstance(series_map, dict) or not series_map or not isinstance(indicators, list):
        return 'MACRO_EVIDENCE_INVALID'
    series = set(series_map)
    for ind in indicators:
        if not isinstance(ind, dict) or not isinstance(ind.get('series'), list) \
                or not all(isinstance(s, str) for s in ind['series']):
            return 'MACRO_EVIDENCE_INVALID'
        series.update(ind['series'])
    for sid in series:
        ind_id = macro_sources.SERIES_INDICATOR.get(sid)
        if ind_id is None or macro_sources.BY_ID[ind_id].get('publication') != 'PUBLIC':
            return 'MACRO_SERIES_NOT_PUBLIC'
    census = {s for s in series if macro_sources.BY_ID[macro_sources.SERIES_INDICATOR[s]].get('agency') == 'CENSUS'
              or s.startswith('CENSUS:')}
    if census and not _census_attributed(doc, census):
        return 'CENSUS_ATTRIBUTION_MISSING'
    return None


_RUN_DAY = re.compile(r'(20\d\d)-(\d\d)-(\d\d)')


def edition_day(artifact_dir: Path) -> str:
    """The run day the collect job wrote into sec-public-inputs.json (collection.run_day), so a retry of the same
    artifact after UTC midnight names the same edition and tag."""
    try:
        doc = json.loads((artifact_dir / 'sec-public-inputs.json').read_bytes())
        match = _RUN_DAY.fullmatch(doc['collection']['run_day'])
    except (OSError, ValueError, KeyError, TypeError):
        match = None
    if not match:
        raise ReleaseError('EDITION_DAY_MISSING')
    return ''.join(match.groups())


def build(artifact_dir: Path, out: Path, commit: str, run_id: str) -> dict:
    if not (artifact_dir / REQUIRED[0]).is_file():
        raise ReleaseError('REQUIRED_FILE_MISSING')
    day = edition_day(artifact_dir)
    if not _DAY.fullmatch(day) or not _SHA.fullmatch(commit) or not run_id.isdigit():
        raise ReleaseError('BUILD_ARGS_INVALID')
    out.mkdir(parents=True, exist_ok=False)
    files, withheld = [], []
    for name in INCLUDED:
        path = artifact_dir / name
        if path.is_symlink() or (path.exists() and not path.is_file()):
            raise ReleaseError('ARTIFACT_ENTRY_INVALID')
        if not path.exists():
            if name in REQUIRED:
                raise ReleaseError('REQUIRED_FILE_MISSING')
            continue
        data = path.read_bytes()
        if name == MACRO_EVIDENCE:
            reason = macro_evidence_reason(data)
            if reason:
                withheld.append({'name': name, 'reason': reason})
                continue
        (out / name).write_bytes(data)
        files.append({'name': name, 'bytes': len(data), 'sha256': sha256(data)})
    manifest = {'schema': SCHEMA, 'tag': TAG_PREFIX + day, 'edition_day': day, 'commit': commit,
                'source_run_id': int(run_id), 'publication_scope': 'PUBLIC', 'files': files, 'withheld': withheld}
    (out / MANIFEST).write_bytes(json.dumps(manifest, ensure_ascii=False, sort_keys=True, indent=1).encode() + b'\n')
    return manifest


def staged_assets(staged: Path) -> tuple[dict, dict[str, bytes]]:
    manifest_bytes = (staged / MANIFEST).read_bytes()
    manifest = json.loads(manifest_bytes)
    if manifest.get('schema') != SCHEMA or not str(manifest.get('tag', '')).startswith(TAG_PREFIX):
        raise ReleaseError('MANIFEST_INVALID')
    assets = {MANIFEST: manifest_bytes}
    for entry in manifest['files']:
        name = entry['name']
        if name not in INCLUDED:
            raise ReleaseError('MANIFEST_NAME_NOT_ALLOWED')
        data = (staged / name).read_bytes()
        if sha256(data) != entry['sha256'] or len(data) != entry['bytes']:
            raise ReleaseError('STAGED_SHA_MISMATCH')
        assets[name] = data
    if set(p.name for p in staged.iterdir()) != set(assets):
        raise ReleaseError('STAGED_SET_MISMATCH')
    return manifest, assets


def _token() -> str:
    token = os.environ.get('PUBLIC_RELEASE_TOKEN', '')
    if not token:
        raise ReleaseError('PUBLIC_RELEASE_TOKEN_MISSING')
    return token


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # redirects are followed explicitly, never with the token
        return None


def http(method: str, url: str, *, data: bytes | None = None, headers: dict | None = None, auth: bool = True):
    headers = dict(headers or {})
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header('Accept', headers.pop('Accept', 'application/vnd.github+json'))
    req.add_header('X-GitHub-Api-Version', '2022-11-28')
    for k, v in headers.items():
        req.add_header(k, v)
    if auth:
        req.add_header('Authorization', 'Bearer ' + _token())
    try:
        with urllib.request.build_opener(_NoRedirect).open(req, timeout=300) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), e.read() if e.fp else b''


def _existing_sha(repo: str, asset: dict, call) -> str:
    digest = asset.get('digest') or ''
    if digest.startswith('sha256:'):
        return digest[7:]
    status, headers, body = call('GET', f'{API}/repos/{repo}/releases/assets/{asset["id"]}',
                                 headers={'Accept': 'application/octet-stream'})
    if status in (301, 302, 303, 307, 308):
        location = headers.get('Location') or headers.get('location') or ''
        if urllib.parse.urlparse(location).scheme != 'https':
            raise ReleaseError('ASSET_REDIRECT_INVALID')
        status, _, body = call('GET', location, headers={'Accept': 'application/octet-stream'}, auth=False)
    if status != 200:
        raise ReleaseError(f'ASSET_READ_FAILED http={status}')
    return sha256(body)


def publish(repo: str, staged: Path, commit: str, *, call=http) -> dict:
    manifest, assets = staged_assets(staged)
    if manifest['commit'] != commit:
        raise ReleaseError('MANIFEST_COMMIT_MISMATCH')
    tag = manifest['tag']
    status, _, body = call('GET', f'{API}/repos/{repo}/releases/tags/{urllib.parse.quote(tag)}')
    if status == 200:
        release = json.loads(body)
    elif status == 404:
        payload = json.dumps({'tag_name': tag, 'target_commitish': commit, 'name': tag, 'draft': False,
                              'prerelease': False, 'make_latest': 'false',
                              'body': 'Checked public Pages data files of this edition. See ' + MANIFEST + '.'}).encode()
        status, _, body = call('POST', f'{API}/repos/{repo}/releases', data=payload,
                               headers={'Content-Type': 'application/json'})
        if status != 201:
            raise ReleaseError(f'RELEASE_CREATE_FAILED http={status}')
        release = json.loads(body)
    else:
        raise ReleaseError(f'RELEASE_LOOKUP_FAILED http={status}')
    existing = {a['name']: a for a in release.get('assets', [])}
    for name, asset in existing.items():
        if name not in assets or _existing_sha(repo, asset, call) != sha256(assets[name]):
            raise ReleaseError('PUBLIC_RELEASE_EXISTS_DIFFERENT')
    uploaded = 0
    # The manifest goes last: a reader that finds the manifest finds every file it names.
    for name in sorted(n for n in assets if n != MANIFEST) + [MANIFEST]:
        if name in existing:
            continue
        url = f'{UPLOADS}/repos/{repo}/releases/{release["id"]}/assets?name={urllib.parse.quote(name)}'
        status, _, _ = call('POST', url, data=assets[name], headers={'Content-Type': 'application/json'})
        if status != 201:
            raise ReleaseError(f'ASSET_UPLOAD_FAILED http={status}')
        uploaded += 1
    return {'tag': tag, 'files': len(manifest['files']), 'withheld': len(manifest['withheld']),
            'uploaded': uploaded, 'already_present': len(existing)}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='cmd', required=True)
    b = sub.add_parser('build')
    b.add_argument('--artifact-dir', type=Path, required=True)
    b.add_argument('--out', type=Path, required=True)
    b.add_argument('--commit', required=True)
    b.add_argument('--run-id', required=True)
    p = sub.add_parser('publish')
    p.add_argument('--repo', required=True)
    p.add_argument('--staged', type=Path, required=True)
    p.add_argument('--commit', required=True)
    args = parser.parse_args(argv)
    try:
        if args.cmd == 'build':
            m = build(args.artifact_dir, args.out, args.commit, args.run_id)
            reasons = ','.join(w['reason'] for w in m['withheld']) or 'none'
            print(f'PUBLIC_RELEASE_BUILD files={len(m["files"])} withheld={len(m["withheld"])} reasons={reasons}')
        else:
            r = publish(args.repo, args.staged, args.commit)
            print(f'PUBLIC_RELEASE_PUBLISH files={r["files"]} withheld={r["withheld"]} uploaded={r["uploaded"]} '
                  f'already_present={r["already_present"]}')
    except (ReleaseError, OSError, ValueError, KeyError) as e:
        code = str(e) if isinstance(e, ReleaseError) else type(e).__name__
        print(f'::error title=PUBLIC_RELEASE_FAILED::PUBLIC_RELEASE_FAILED {code}')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
