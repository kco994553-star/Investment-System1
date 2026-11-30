"""Stage-0 scope screen preview (SCREEN_SPEC_20261129.md v4 §10-§11; owner 11/30): app-scope.html, app-scope.js, app-scope.css.

Two jobs, both offline and deterministic:

1. `data`: builds web_app_scope/scope-example-data.js, the screen's bundled example data (예시 자료), FROM Codex's public
   contract examples (#642, implementation/docs/research/screen_phase0/examples/). No company is made up here: every row,
   name, score and classification comes from those files. Only public columns are copied (identity, classification, country
   tags, the official-publication stand-in scores Q·G·V and total, and the official tie keys). The KIS-private ranks, every
   price-derived value and the group index stay out (the public zone shows 「로그인 필요」 only, owner 11/30). The example
   ranks are derived here with the official tie rule and must equal the contract's own rank columns (a consistency check).
   `--check` fails when the committed file differs from a fresh build.
   TODO(#642): Codex adds 120 synthetic companies with expected values; rerun `data` on that file. Until then the current
   examples (10 operating companies, sectors A and B) are used, with the interim label map INTERIM_EXAMPLE_IDS below.
2. `emit --out DIR`: adds the three files to a finished Pages build (tools/build_pages_cockpit.py output). The page reuses
   the current site's core.js, parts.js, app.css and qgv-v2.js by name; they must be there byte-identical to their source.
   A name the build already holds fails instead of being replaced. app.html and index.html are never touched.

Publishing is OFF (PR-B): build_pages_cockpit.SCOPE_PREVIEW_PUBLISH is False, so the deploy build does not call emit and
the deployed artifact stays as it is. PR-C flips that one constant and moves the three pins of pages_artifact_guard.py
EXAMPLE_PREVIEW_SHA256 into APPROVED_SHA256.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from decimal import Decimal
from html.parser import HTMLParser
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
IMPL = TOOLS.parent
PRODUCT = IMPL / 'src/investment_system/product'
SCOPE = PRODUCT / 'web_app_scope'
WEB_APP, WEB_ASSETS = PRODUCT / 'web_app', PRODUCT / 'web_assets'
EXAMPLES = IMPL / 'docs/research/screen_phase0/examples'

PAGE, SCRIPT, STYLE = 'app-scope.html', 'app-scope.js', 'app-scope.css'
FILES = (PAGE, SCRIPT, STYLE)
DATA_FILE = 'scope-example-data.js'
# The bundle, in this exact order (one list, like loader.js LOAD_ORDER): data first, then the rules, the state, the screens.
SOURCES = (DATA_FILE, 'scope-aggregate.js', 'scope-state.js', 'scope-screens.js')
CSS_SOURCE = 'scope.css'
# Current site files the page loads by name (scripts in this order, then the page's own bundle); never copied again.
REUSED_SCRIPTS = (('core.js', WEB_APP), ('parts.js', WEB_APP), ('qgv-v2.js', WEB_ASSETS))
REUSED_STYLES = (('app.css', WEB_APP),)
# app.css loads the self-hosted Jua subset by name; it is a current file too.
REUSED_OTHER = (('jua-regular-ksx1001.woff2', WEB_APP),)
# Stricter than app.html (owner 11/30): no connection at all, so no Worker, KIS, Google or data-file request can be made.
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'none'; img-src 'self' data:; "
       "frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
ROBOTS = 'noindex, nofollow'
MARKER = '예시 자료'

SOURCE_PR = 642
SOURCE_COMMIT = '4cda74dfc6f4d0a0fedf83d8865f29f0834a9f84'
PACK_SCHEMA, CLASSIFICATION_SCHEMA = 'screen-population-pack/1', 'screen-public-classification/1'
STATUSES = ('assigned', 'sector_only', 'unclassified')
# Public columns of the pack that the bundle keeps, in this order (the rank columns are added after them).
PUBLIC_COLUMNS = ('company_id', 'display_name', 'sector_id', 'industry_id', 'classification_status', 'incorporation_code',
                  'headquarters_code', 'reporting_form', 'total', 'q', 'g', 'v', 'q_profitability', 'rank_symbol', 'rank_key',
                  'representative_key')
RANK_COLUMNS = ('rank_market', 'rank_sector', 'rank_industry')
CLASS_COLUMNS = ('company_id', 'sector_id', 'industry_id', 'classification_status', 'incorporation_code', 'headquarters_code',
                 'reporting_form')

# The 25 sub-industry card names (spec appendix A) with their dictionary ids (common-subindustry/3, Codex #632 9ac196e8).
SUBINDUSTRIES = (
    ('CONSUMER_DISCRETIONARY', 'consumer_products', '자동차·내구재·의류'),
    ('CONSUMER_DISCRETIONARY', 'consumer_distribution', '선택소비 유통'),
    ('CONSUMER_DISCRETIONARY', 'dining_leisure', '외식·숙박·여가'),
    ('CONSUMER_DISCRETIONARY', 'media_content', '미디어·콘텐츠'),
    ('CONSUMER_STAPLES', 'staple_manufacturing', '식품·생활용품 제조'),
    ('CONSUMER_STAPLES', 'staple_supply', '필수품 유통'),
    ('ENERGY', 'fuel_chain', '석유·가스'),
    ('FINANCIALS', 'bank_credit', '은행·대출'),
    ('FINANCIALS', 'risk_insurance', '보험'),
    ('FINANCIALS', 'financial_transactions', '결제·투자서비스'),
    ('FINANCIALS', 'property_income', '부동산 투자·임대'),
    ('HEALTH_CARE', 'therapeutics', '의약품·바이오'),
    ('HEALTH_CARE', 'clinical_equipment', '의료·진단장비'),
    ('HEALTH_CARE', 'care_delivery', '의료서비스·유통'),
    ('INDUSTRIALS', 'production_equipment', '산업기계·부품'),
    ('INDUSTRIALS', 'transport_equipment', '항공·방산·운송장비'),
    ('INDUSTRIALS', 'freight_mobility', '운송·물류'),
    ('INDUSTRIALS', 'business_operations', '건설·사업지원'),
    ('INFORMATION_TECHNOLOGY', 'it_hardware', '컴퓨팅·통신장비'),
    ('INFORMATION_TECHNOLOGY', 'chips_components', '반도체·전자부품'),
    ('INFORMATION_TECHNOLOGY', 'software_information', '소프트웨어·정보서비스'),
    ('MATERIALS', 'chemical_inputs', '화학·농업 원료'),
    ('MATERIALS', 'physical_materials', '금속·건설·포장재'),
    ('TELECOMMUNICATIONS', 'network_access', '유무선 통신'),
    ('UTILITIES', 'utility_supply', '전력·가스·수도'),
)
# TODO(#642): the current contract examples use the placeholder ids A / A1 and B / B1 / B2. Until Codex's 120-company file
# carries the common ids, they are shown under these labels, chosen so the §11 walkthrough (전체 시장 → 정보기술 →
# 반도체·전자부품) and the single-sub-industry skip (A has one sub-industry, like 에너지) can be exercised. Only the label
# changes: membership, counts and scores are the contract's. An id found neither here nor in the dictionaries fails the build.
INTERIM_EXAMPLE_IDS = {
    'A': ('ENERGY', {'A1': 'fuel_chain'}),
    'B': ('INFORMATION_TECHNOLOGY', {'B1': 'chips_components', 'B2': 'it_hardware'}),
}


def sector_names() -> dict[str, str]:
    """The common 10-sector names, read from the published reader web_app/common-taxonomy.js (its DATA literal)."""
    text = (WEB_APP / 'common-taxonomy.js').read_text(encoding='utf-8')
    found = re.findall(r'^const DATA=(\{.*\});$', text, re.M)
    if len(found) != 1:
        raise ValueError('common-taxonomy.js must hold one DATA literal')
    return {s['id']: s['name'] for s in json.loads(found[0])['sectors']}


def _read(name: str) -> tuple[dict, str]:
    raw = (EXAMPLES / f'{name}.json').read_bytes()
    return json.loads(raw), hashlib.sha256(raw).hexdigest()


def _records(table: dict) -> list[dict]:
    columns = table['columns']
    if len(columns) != len(set(columns)):
        raise ValueError('duplicate column')
    rows = []
    for row in table['rows']:
        if len(row) != len(columns):
            raise ValueError('row length')
        rows.append(dict(zip(columns, row)))
    return rows


def official_ranks(rows: list[dict]) -> dict[str, int]:
    """The official tie rule (Codex official-ticker-key/1): representative rows with a total, total descending, then the
    official symbol, then the row key; 1, 2, 3 …"""
    eligible = [r for r in rows if r['rank_key'] == r['representative_key'] and r['total'] is not None]
    eligible.sort(key=lambda r: (-Decimal(r['total']), r['rank_symbol'], r['rank_key']))
    return {r['rank_key']: i for i, r in enumerate(eligible, 1)}


def _label_maps(dictionary: list[dict]) -> tuple[dict, dict]:
    names = sector_names()
    known_industries = {i: s for s, i, _ in SUBINDUSTRIES}
    sector_map, industry_map = {}, {}
    for entry in dictionary:
        source = entry['sector_id']
        if source in names:
            target, sub = source, {}
        elif source in INTERIM_EXAMPLE_IDS:
            target, sub = INTERIM_EXAMPLE_IDS[source]
        else:
            raise ValueError(f'unknown example sector id: {source}')
        sector_map[source] = target
        for industry in entry['industry_ids']:
            mapped = industry if industry in known_industries else sub.get(industry)
            if mapped is None or known_industries.get(mapped) != target:
                raise ValueError(f'unknown example sub-industry id: {industry}')
            industry_map[industry] = mapped
    if len(set(sector_map.values())) != len(sector_map) or len(set(industry_map.values())) != len(industry_map):
        raise ValueError('two example ids map to one label')
    return sector_map, industry_map


def example_data() -> dict:
    pack, pack_sha = _read('operating')
    public, public_sha = _read('public-classification')
    if pack.get('schema') != PACK_SCHEMA or pack.get('data_kind') != 'SYNTHETIC' or pack.get('population_id') != 'operating':
        raise ValueError('the operating example pack is not the screen-population-pack/1 SYNTHETIC operating pack')
    if public.get('schema') != CLASSIFICATION_SCHEMA or public.get('data_kind') != 'SYNTHETIC':
        raise ValueError('the public classification example is not screen-public-classification/1 SYNTHETIC')
    for field in ('population_id', 'evaluation_day', 'classification_version', 'country_dictionary_version'):
        if public[field] != pack[field]:
            raise ValueError(f'the two examples disagree on {field}')
    rows = _records(pack['companies'])
    classified = {r['company_id']: r for r in _records(public['companies'])}
    if [r['company_id'] for r in rows] != list(classified) or len({r['company_id'] for r in rows}) != len(rows):
        raise ValueError('the examples do not list the same companies once each')
    for r in rows:
        if any(r[c] != classified[r['company_id']][c] for c in CLASS_COLUMNS):
            raise ValueError('the public classification differs from the pack')
        if not str(r['display_name']).startswith('예시'):
            raise ValueError('every example name starts with 예시')
        if r['classification_status'] not in STATUSES:  # TODO(#642): outside / conflict once the contract shows them
            raise ValueError(f'classification status not handled in stage 0: {r["classification_status"]}')
    dictionary = _records(pack['sector_dictionary'])
    sector_map, industry_map = _label_maps(dictionary)
    sectors_by_id, sub_names = sector_names(), {i: n for _, i, n in SUBINDUSTRIES}
    # Example ranks by the official tie rule; they must equal the contract's own rank columns (same rule, same rows).
    ranks = {'rank_market': official_ranks(rows)}
    for kind, field in (('rank_sector', 'sector_id'), ('rank_industry', 'industry_id')):
        ranks[kind] = {}
        for key in {r[field] for r in rows if r[field] is not None}:
            ranks[kind].update(official_ranks([r for r in rows if r[field] == key]))
    contract = {'rank_market': 'private_rank_market', 'rank_sector': 'private_rank_sector', 'rank_industry': 'private_rank_industry'}
    out_rows = []
    for r in rows:
        row = {c: r[c] for c in PUBLIC_COLUMNS}
        row['sector_id'] = sector_map[r['sector_id']] if r['sector_id'] is not None else None
        row['industry_id'] = industry_map[r['industry_id']] if r['industry_id'] is not None else None
        for kind in RANK_COLUMNS:
            row[kind] = ranks[kind].get(r['rank_key'])
            if row[kind] != r[contract[kind]]:
                raise ValueError(f'the official tie rule disagrees with the contract rank: {r["company_id"]} {kind}')
        out_rows.append([row[c] for c in PUBLIC_COLUMNS + RANK_COLUMNS])
    countries = sorted({r[c] for r in rows for c in ('incorporation_code', 'headquarters_code') if r[c] is not None})
    return {
        'example': True,
        'marker': MARKER,
        'source': {'pr': SOURCE_PR, 'commit': SOURCE_COMMIT, 'pack_schema': PACK_SCHEMA, 'classification_schema': CLASSIFICATION_SCHEMA,
                   'data_kind': 'SYNTHETIC', 'sha256': {'operating': pack_sha, 'public-classification': public_sha},
                   'interim_labels': sorted(k for k in sector_map if k not in sectors_by_id)},
        'population': {'id': pack['population_id'], 'name': pack['population_name'], 'evaluation_day': pack['evaluation_day'],
                       'generation_id': pack['generation_id'], 'classification_version': pack['classification_version']},
        'sectors': [{'id': sector_map[e['sector_id']], 'name': sectors_by_id[sector_map[e['sector_id']]],
                     'industries': [{'id': industry_map[i], 'name': sub_names[industry_map[i]]} for i in e['industry_ids']]}
                    for e in dictionary],
        'countries': [{'code': code, 'name': '예시 나라 ' + code.removeprefix('EX-')} for code in countries],
        # TODO(#642): reason counts for 「그 밖 (분류 전)」 are not in the contract examples; shown as NA until they are.
        'other_reasons': None,
        'columns': list(PUBLIC_COLUMNS + RANK_COLUMNS),
        'rows': out_rows,
    }


def data_js(data: dict | None = None) -> str:
    payload = json.dumps(example_data() if data is None else data, ensure_ascii=False, separators=(',', ':'))
    return (
        "/* GENERATED by implementation/tools/build_scope_preview.py data. Do not edit by hand: the --check run compares.\n"
        "   예시 자료 of the stage-0 scope screen, from Codex's public contract examples (#642, examples operating and\n"
        "   public-classification). Public columns only; no KIS-private value, price-derived value or group index. */\n"
        "(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;"
        "else{const S=root.IS2Scope=root.IS2Scope||{};S.exampleData=api;}})(typeof globalThis==='object'?globalThis:this,function(){\n"
        "'use strict';\n"
        f"const DATA={payload};\n"
        "const deep=v=>{if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);Object.values(v).forEach(deep);}return v;};\n"
        "return deep(DATA);\n"
        "});\n"
    )


class _Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts, self.styles, self.metas, self.inline = [], [], [], 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'script':
            if a.get('src'):
                self.scripts.append(a['src'])
            else:
                self.inline += 1
        elif tag == 'link' and a.get('rel') == 'stylesheet':
            self.styles.append(a.get('href'))
        elif tag == 'meta':
            self.metas.append(a)


def page_refs(text: str) -> _Page:
    page = _Page()
    page.feed(text)
    page.close()
    return page


def page_bytes() -> bytes:
    """app-scope.html: web_app_scope/index.html as is, after checking its load list, CSP, robots and marker."""
    text = (SCOPE / 'index.html').read_text(encoding='utf-8')
    page = page_refs(text)
    if page.inline:
        raise ValueError('app-scope.html must have no inline script')
    if page.scripts != [n for n, _ in REUSED_SCRIPTS] + [SCRIPT]:
        raise ValueError('app-scope.html must load exactly the reused scripts, then app-scope.js')
    if page.styles != [n for n, _ in REUSED_STYLES] + [STYLE]:
        raise ValueError('app-scope.html must link exactly app.css, then app-scope.css')
    csp = [m.get('content') for m in page.metas if m.get('http-equiv') == 'Content-Security-Policy']
    robots = [m.get('content') for m in page.metas if m.get('name') == 'robots']
    if csp != [CSP] or robots != [ROBOTS] or MARKER not in text:
        raise ValueError('app-scope.html must carry the fixed CSP, noindex and the 예시 자료 marker')
    return text.encode('utf-8')


def bundle_bytes() -> bytes:
    """app-scope.js: the SOURCES joined in order, under one header. No eval, no inline script."""
    names = sorted(p.name for p in SCOPE.glob('*.js'))
    if names != sorted(SOURCES):
        raise ValueError(f'web_app_scope scripts must be exactly SOURCES: {names}')
    if (SCOPE / DATA_FILE).read_text(encoding='utf-8') != data_js():
        raise ValueError(f'{DATA_FILE} is stale: run build_scope_preview.py data')
    head = ('/* app-scope.js: stage-0 scope screen preview bundle (예시 자료, SCREEN_SPEC_20261129.md v4). Built by\n'
            '   implementation/tools/build_scope_preview.py from web_app_scope/: ' + ', '.join(SOURCES) + '. Do not edit. */\n')
    parts = [head] + [(SCOPE / name).read_text(encoding='utf-8').rstrip('\n') + '\n' for name in SOURCES]
    text = ''.join(parts)
    if re.search(r'\beval\s*\(|new\s+Function\s*\(', text):
        raise ValueError('the bundle must not use eval')
    return text.encode('utf-8')


def style_bytes() -> bytes:
    return (SCOPE / CSS_SOURCE).read_bytes()


def outputs() -> dict[str, bytes]:
    return {PAGE: page_bytes(), SCRIPT: bundle_bytes(), STYLE: style_bytes()}


def reused() -> list[tuple[str, Path]]:
    return list(REUSED_SCRIPTS + REUSED_STYLES + REUSED_OTHER)


def emit(out: Path) -> list[str]:
    """Adds the three files to a finished Pages build; returns the names written. Reused files must be there unchanged."""
    out = Path(out)
    for name, folder in reused():
        if not (out / name).is_file() or (out / name).read_bytes() != (folder / name).read_bytes():
            raise ValueError(f'the scope preview reuses a current file that the build did not publish byte-identical: {name}')
    plan = outputs()
    for name in plan:
        if (out / name).exists():
            raise ValueError(f'a scope preview file would replace a current file: {name}')
    for name, payload in plan.items():
        (out / name).write_bytes(payload)
    return sorted(plan)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n', 1)[0])
    sub = parser.add_subparsers(dest='command', required=True)
    data = sub.add_parser('data', help='write web_app_scope/scope-example-data.js from the #642 examples')
    data.add_argument('--check', action='store_true', help='fail when the committed file differs from a fresh build')
    em = sub.add_parser('emit', help='add the three preview files to a finished Pages build (tests; publishing is off)')
    em.add_argument('--out', required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == 'data':
            fresh, target = data_js(), SCOPE / DATA_FILE
            if args.check:
                if not target.is_file() or target.read_text(encoding='utf-8') != fresh:
                    print(f'{DATA_FILE} is stale: run build_scope_preview.py data', file=sys.stderr)
                    return 1
                print(f'{DATA_FILE} is fresh')
                return 0
            target.write_text(fresh, encoding='utf-8')
            print(f'wrote {DATA_FILE}')
            return 0
        print('\n'.join(emit(Path(args.out))))
        return 0
    except (OSError, ValueError) as error:
        print(f'scope preview build failed: {error}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
