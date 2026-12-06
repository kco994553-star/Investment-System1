#!/usr/bin/env python3
"""Public `sec-disclosures-operating.json` (screen part B, operating 504) from the Universe shard's submissions metadata.

Owner instruction 2026-12-06. No SEC request here: tools/sec_universe_shares.py --operating-stage DIR writes, from the
submissions JSON it already fetches for the day's shard, a private stage file (filing metadata only) into a runner temp
folder outside the Pages artifact. This tool merges that stage into the live Pages copy (product.sec_disclosures_operating)
and writes the checked file into --out. Rules:

- live copy 404 (confirmed) -> first publication from the stage (issuers outside today's shard are NOT_COLLECTED, never
  guessed). Any other previous-copy failure writes nothing and exits 1: unreadable (network, 5xx, redirect, other status)
  -> PREVIOUS_FETCH_FAILED nothing_written; served but failing the strict reader -> PREVIOUS_DISCARDED nothing_written. The
  deploy's freshness guard then keeps a valid live copy (MISSING refused) or withholds an invalid one, so a shard never
  replaces the other shards' filings;
- stage missing or invalid, or the merge fails -> the validated live copy is carried byte for byte (exit 1);
- --preserve-only (cockpit-pages.yml UI-only deploys): the validated live copy byte for byte, no stage; a live copy that
  cannot be read exits 1 so the UI deploy is withheld rather than drop the file; an invalid one writes nothing (exit 0)
  and the freshness guard withholds the file (WITHHELD), the same as the daily path.

Only fixed codes and counts are printed: no CIK, accession, URL or value.
"""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import tempfile
import urllib.error
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
from investment_system.product import sec_disclosures_operating as op

SOURCE = 'https://kco994553-star.github.io/Investment-System1/' + op.FILENAME
STAGE_NAME = 'sec-disclosures-operating-stage.json'
PREFIX = 'SEC_OPERATING_DISCLOSURES'


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class SafeParser(argparse.ArgumentParser):
    def error(self, message):
        print(PREFIX + ' ARGUMENTS_INVALID')
        raise SystemExit(2)


def _utc_now():
    return datetime.now(timezone.utc)


def fetch_previous(open_response=None):
    """(validated payload, live bytes); (None, None) on 404. Network errors raise OSError, invalid copies ValueError."""
    request = urllib.request.Request(SOURCE, headers={'Accept': 'application/json', 'Cache-Control': 'no-cache'})
    fetch = open_response or urllib.request.build_opener(NoRedirect()).open
    try:
        with fetch(request, timeout=20) as response:
            if response.status != 200 or response.geturl() != SOURCE:
                raise OSError('PREVIOUS_FETCH_FAILED')
            body = response.read(op.MAX_BYTES + 1)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None, None
        raise OSError('PREVIOUS_FETCH_FAILED') from None
    except (urllib.error.URLError, OSError, ValueError):
        raise OSError('PREVIOUS_FETCH_FAILED') from None
    return op.require_operating_disclosures(op.parse_json(body)), body


def write_bytes(directory, body):
    directory = Path(directory)
    destination = directory / op.FILENAME
    if directory.is_symlink() or not directory.is_dir() or destination.is_symlink() or len(body) > op.MAX_BYTES:
        raise ValueError('SEC_OPERATING_DISCLOSURES_OUTPUT_INVALID')
    with tempfile.NamedTemporaryFile(dir=directory, prefix='.sec-operating-', delete=False) as handle:
        temporary = Path(handle.name)
        handle.write(body)
    try:
        temporary.replace(destination)
    finally:
        temporary.unlink(missing_ok=True)
    return body


def write_stage(directory, stage):
    """Called by sec_universe_shares.py: the validated stage into a private folder (created if needed)."""
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    if directory.is_symlink() or (directory / STAGE_NAME).is_symlink():
        raise ValueError('SEC_OPERATING_DISCLOSURES_STAGE_INVALID')
    (directory / STAGE_NAME).write_bytes(op.encode(op.require_stage(stage)))


def read_stage(directory):
    path = Path(directory) / STAGE_NAME
    if path.is_symlink() or not path.is_file():
        raise ValueError('SEC_OPERATING_DISCLOSURES_STAGE_MISSING')
    body = path.read_bytes()
    if len(body) > 16 * 1024 * 1024:
        raise ValueError('SEC_OPERATING_DISCLOSURES_STAGE_INVALID')
    return op.require_stage(json.loads(body.decode('utf-8')))


def _carry(out, body):
    if body is None:
        print(PREFIX + ' NOTHING_WRITTEN no_live_copy')
        return
    try:
        write_bytes(out, body)
        print(PREFIX + ' PREVIOUS_CARRIED')
        print('::warning title=SEC operating disclosures not rebuilt::the live copy was carried unchanged')
    except Exception:
        print(PREFIX + ' PREVIOUS_CARRY_FAILED')


def summary(payload):
    states = [row[1] for row in payload['issuers']]
    return (f"securities={len(payload['securities'])} linked_securities={sum(r[1] is not None for r in payload['securities'])} "
            f"issuers={len(states)} live={states.count('LIVE')} stale={states.count('STALE')} "
            f"source_failed={states.count('SOURCE_FAILED')} not_collected={states.count('NOT_COLLECTED')} "
            f"events={len(payload['events'])} omitted={sum(r[5] or 0 for r in payload['issuers'])}")


def run(out, *, stage_dir=None, preserve_only=False, now=_utc_now, open_previous=None):
    # Only a confirmed 404 (fetch_previous -> (None, None)) starts a first publication. A shard collects about a seventh of
    # the issuers, so a file built without a readable live copy would replace the other shards' filings with NOT_COLLECTED:
    # an unreadable (network, 5xx, redirect) or invalid live copy writes nothing, and the deploy's freshness guard keeps the
    # live copy (pages_freshness_guard.py compare_operating: MISSING over a valid live copy is refused).
    try:
        previous, previous_body = fetch_previous(open_previous)
    except ValueError:
        print(PREFIX + ' PREVIOUS_DISCARDED nothing_written')
        print('::warning title=SEC operating disclosures::the live copy failed the strict reader; nothing was written')
        return 0 if preserve_only else 1
    except Exception:
        if preserve_only:
            print(PREFIX + ' PREVIOUS_FETCH_FAILED nothing_written deploy_withheld')
            return 1
        print(PREFIX + ' PREVIOUS_FETCH_FAILED nothing_written')
        print('::warning title=SEC operating disclosures::the live copy could not be read; nothing was written')
        return 1
    if preserve_only:
        if previous_body is None:
            print(PREFIX + ' PREVIOUS_NOT_AVAILABLE')
            return 0
        try:
            write_bytes(out, previous_body)
        except Exception:
            print(PREFIX + ' OUTPUT_FAILED stage=restore')
            return 1
        print(PREFIX + ' PREVIOUS_RESTORED ' + summary(previous))
        return 0
    if stage_dir is None:
        print(PREFIX + ' STAGE_NOT_GIVEN')
        _carry(out, previous_body)
        return 1
    try:
        stage = read_stage(stage_dir)
    except Exception:
        print(PREFIX + ' STAGE_NOT_AVAILABLE')
        _carry(out, previous_body)
        return 1
    try:
        payload = op.merge(previous, stage, as_of=now())
        body = op.encode(payload)
        write_bytes(out, body)
    except Exception:
        print(PREFIX + ' OUTPUT_FAILED')
        _carry(out, previous_body)
        return 1
    print(f"{PREFIX} collected_issuers={len(stage['collected'])} failed_issuers={len(stage['failed'])} "
          f"previous={'NONE' if previous is None else 'READ'} bytes={len(body)} "
          + summary(payload))
    if len(body) > op.WARN_BYTES:
        print(f'::warning title=SEC operating disclosures size::{len(body)} bytes is above the {op.WARN_BYTES} B warning line '
              f'(limit {op.MAX_BYTES} B)')
    return 0


def main(argv=None):
    parser = SafeParser(description=__doc__)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--stage', type=Path)
    parser.add_argument('--preserve-only', action='store_true')
    args = parser.parse_args(argv)
    return run(args.out, stage_dir=args.stage, preserve_only=args.preserve_only)


if __name__ == '__main__':
    raise SystemExit(main())
