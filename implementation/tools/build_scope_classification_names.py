"""The scope screen's classification name dictionary (Codex #794 decision 5, issue comment 7737311931; consultant's question
7736231061): the public classification file screen-public-classification/1 carries ids only, so the screen joins it with this
display dictionary, generated at build time from the fixed source and embedded in the screen bundle (app-scope.js); no new
published file name and no change to the classification contract.

Source (read, never edited here):
- 10 sectors: research.sector_qgv_registry.SECTORS (ids and order) and research.common_classification.catalog.SECTOR_DEFINITIONS
  (display name, investment-system-common-10-sector/1; TELECOMMUNICATIONS = 통신서비스);
- 25 sub-industries: research/common_classification/subindustries_v3 (common-subindustry/3; display name = short_name_ko, the owner's
  11/28 card name) with the parent from research.common_classification.subindustry_scope.PARENT_SECTOR.
Names and parents only: no definition, includes/excludes or SIC code.

The shape is exactly what IS2Scope.live.joinClassification(data, doc, names, opts) takes (#792):
  names = {sectors:[{id,name}], industries:[{id,name,parent}]}, plus top-level version fields it does not read.
In the browser the bundle sets IS2Scope.classificationNames; under node the block is requirable on its own (module.exports).

  python implementation/tools/build_scope_classification_names.py [--check]

Without --check it prints the dictionary (JSON). --check validates the source (a missing or extra id, a duplicate id or name, a
wrong or unknown parent, a version mismatch, an empty name) and that the built bundle embeds the fresh block; it fails with each
problem on its own line.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
SRC = TOOLS.parent / 'src'
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from investment_system.research.common_classification import catalog, subindustry, subindustry_scope  # noqa: E402
from investment_system.research import sector_qgv_registry  # noqa: E402

SCHEMA = 'scope-classification-names/1'
CLASSIFICATION_VERSION = 'common-subindustry/3'
SECTOR_VERSION = 'investment-system-common-10-sector/1'
SECTOR_COUNT, INDUSTRY_COUNT = 10, 25
GLOBAL = 'IS2Scope.classificationNames'


def problems(sectors, definitions, dictionary, parents, *, sector_version=None, module_version=None) -> list[str]:
    """Every defect of the source, as short codes with the id; empty when the dictionary can be built."""
    out: list[str] = []
    sector_ids = list(sectors)
    if len(sector_ids) != SECTOR_COUNT:
        out.append(f'SECTOR_COUNT {len(sector_ids)} != {SECTOR_COUNT}')
    if set(definitions) != set(sector_ids):
        out += [f'SECTOR_NAME_MISSING {s}' for s in sector_ids if s not in definitions]
        out += [f'SECTOR_NAME_UNKNOWN {s}' for s in definitions if s not in sector_ids]
    names = [definitions[s][0] if s in definitions else None for s in sector_ids]
    out += [f'SECTOR_NAME_EMPTY {s}' for s, n in zip(sector_ids, names) if s in definitions and not (isinstance(n, str) and n.strip())]
    seen = [n for n in names if isinstance(n, str)]
    out += [f'SECTOR_NAME_DUPLICATE {n}' for n in sorted({n for n in seen if seen.count(n) > 1})]
    if sector_version not in (None, SECTOR_VERSION):
        out.append(f'SECTOR_VERSION {sector_version} != {SECTOR_VERSION}')
    if module_version not in (None, CLASSIFICATION_VERSION):
        out.append(f'CLASSIFICATION_VERSION {module_version} != {CLASSIFICATION_VERSION}')
    if not isinstance(dictionary, dict) or not isinstance(dictionary.get('industries'), list):
        return out + ['INDUSTRY_DICTIONARY_INVALID']
    if dictionary.get('version') != CLASSIFICATION_VERSION:
        out.append(f'CLASSIFICATION_VERSION {dictionary.get("version")} != {CLASSIFICATION_VERSION}')
    rows = dictionary['industries']
    if len(rows) != INDUSTRY_COUNT:
        out.append(f'INDUSTRY_COUNT {len(rows)} != {INDUSTRY_COUNT}')
    ids = [r.get('id') if isinstance(r, dict) else None for r in rows]
    out += [f'INDUSTRY_DUPLICATE {i}' for i in sorted({i for i in ids if isinstance(i, str) and ids.count(i) > 1})]
    out += [f'INDUSTRY_MISSING {i}' for i in parents if i not in ids]
    short = []
    for r in rows:
        if not isinstance(r, dict) or not isinstance(r.get('id'), str) or not r['id']:
            out.append('INDUSTRY_ID_INVALID')
            continue
        i = r['id']
        if i not in parents:
            out.append(f'INDUSTRY_UNKNOWN {i}')
        if r.get('version') != CLASSIFICATION_VERSION:
            out.append(f'INDUSTRY_VERSION {i} {r.get("version")} != {CLASSIFICATION_VERSION}')
        if r.get('parent_sector') not in sector_ids:
            out.append(f'INDUSTRY_PARENT_UNKNOWN {i} {r.get("parent_sector")}')
        if i in parents and r.get('parent_sector') != parents[i]:
            out.append(f'INDUSTRY_PARENT_MISMATCH {i} {r.get("parent_sector")} != {parents[i]}')
        if parents.get(i) is not None and parents[i] not in sector_ids:
            out.append(f'INDUSTRY_PARENT_UNKNOWN {i} {parents[i]}')
        name = r.get('short_name_ko')
        if not (isinstance(name, str) and name.strip()):
            out.append(f'INDUSTRY_NAME_EMPTY {i}')
        else:
            short.append(name)
    out += [f'INDUSTRY_NAME_DUPLICATE {n}' for n in sorted({n for n in short if short.count(n) > 1})]
    return out


def build(sectors, definitions, dictionary, parents, **versions) -> dict:
    found = problems(sectors, definitions, dictionary, parents, **versions)
    if found:
        raise ValueError('classification names: ' + '; '.join(found))
    return {
        'schema': SCHEMA,
        'classification_version': CLASSIFICATION_VERSION,
        'sector_version': SECTOR_VERSION,
        'sectors': [{'id': s, 'name': definitions[s][0]} for s in sectors],
        'industries': [{'id': r['id'], 'name': r['short_name_ko'], 'parent': r['parent_sector']} for r in dictionary['industries']],
    }


def source():
    return ((sector_qgv_registry.SECTORS, catalog.SECTOR_DEFINITIONS, subindustry.load_dictionary(), subindustry_scope.PARENT_SECTOR),
            {'sector_version': catalog.DEFINITION_VERSION, 'module_version': subindustry.VERSION})


def names() -> dict:
    args, versions = source()
    return build(*args, **versions)


def render(value: dict | None = None) -> str:
    """The block the bundle embeds (after the example data, before the rules). No data-file name, no eval."""
    payload = json.dumps(names() if value is None else value, ensure_ascii=False, separators=(',', ':'))
    return (
        "/* GENERATED at build time by implementation/tools/build_scope_classification_names.py (Codex #794 decision 5): the display\n"
        "   name dictionary the public classification (ids only) is joined with, IS2Scope.live.joinClassification(data, doc, names).\n"
        "   10 sectors (investment-system-common-10-sector/1) and 25 sub-industries (common-subindustry/3): id, name, parent. */\n"
        "(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;"
        "else{const S=root.IS2Scope=root.IS2Scope||{};S.classificationNames=api;}})(typeof globalThis==='object'?globalThis:this,function(){\n"
        "'use strict';\n"
        f"const NAMES={payload};\n"
        "const deep=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(deep);}return v;};\n"
        "return deep(NAMES);\n"
        "});\n"
    )


def check() -> list[str]:
    args, versions = source()
    found = problems(*args, **versions)
    if found:
        return found
    import build_scope_preview  # noqa: PLC0415 (tools folder; imported late so the source check runs on its own)
    bundle = build_scope_preview.bundle_bytes().decode('utf-8')
    if bundle.count(render()) != 1:
        return ['BUNDLE_STALE app-scope.js does not embed the fresh name dictionary exactly once']
    return []


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n', 1)[0])
    parser.add_argument('--check', action='store_true', help='validate the source and the bundled copy')
    args = parser.parse_args(argv)
    if str(TOOLS) not in sys.path:
        sys.path.insert(0, str(TOOLS))
    try:
        if args.check:
            found = check()
            if found:
                print('\n'.join('SCOPE_CLASSIFICATION_NAMES ' + p for p in found), file=sys.stderr)
                return 1
            print('SCOPE_CLASSIFICATION_NAMES ok')
            return 0
        print(json.dumps(names(), ensure_ascii=False, indent=1))
        return 0
    except (OSError, ValueError) as error:
        print(f'SCOPE_CLASSIFICATION_NAMES failed: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
