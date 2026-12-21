"""Stage-0 scope screen preview (SCREEN_SPEC_20261129.md v4 §10-§11; owner 11/30): app-scope.html, app-scope.js, app-scope.css.

Two jobs, both offline and deterministic:

1. `data`: builds web_app_scope/scope-example-data.js, the screen's bundled example data (예시 자료), FROM Codex's public
   preview example (#642 `screen-public-preview/1`, implementation/docs/research/screen_phase0/examples/public-preview).
   No company is made up here: every row, name, score, classification, dictionary label and rank comes from that file, and
   the file is read with its own contract rules (exact columns, unique ids, parents, status, names 예시). It holds public
   synthetic values only (no KIS value, price-derived value or group index); the ranks are the file's precomputed public ranks,
   checked here against the total order and the file's official_tie_order (read, never recomputed).
   `--check` fails when the committed file differs from a fresh build.
   The contract is a draft under review (#642, pinned at SOURCE_COMMIT): on a new head, vendor its files byte-identical,
   update SOURCE_COMMIT, rerun `data` and re-pin the guard.
2. `emit --out DIR`: adds the three files to a finished Pages build (tools/build_pages_cockpit.py output). The page reuses
   the current site's core.js, parts.js and qgv-v2.js by name; they must be there byte-identical to their source. Since the owner's
   12/5 decision (DC-106) the page has its own style only (app-scope.css, the 시안 look) and no longer links the old app.css.
   A name the build already holds fails instead of being replaced. app.html and index.html are never touched.

The bundle also embeds the classification name dictionary (IS2Scope.classificationNames, Codex #794 decision 5), generated at
build time by build_scope_classification_names.py right after the example data; its --check validates the source and the copy.

Published since PR-C: build_pages_cockpit.SCOPE_PREVIEW_PUBLISH is True, so the deploy build calls emit, and the three
pins are in pages_artifact_guard.py APPROVED_SHA256 (required).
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
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import build_scope_classification_names as classification_names  # noqa: E402
PRODUCT = IMPL / 'src/investment_system/product'
SCOPE = PRODUCT / 'web_app_scope'
WEB_APP, WEB_ASSETS = PRODUCT / 'web_app', PRODUCT / 'web_assets'
# Screen parts (DC-118) that read a published file themselves through the fetch the screen passes in, so they cannot sit in the
# bundle (it names no data file and never fetches): published beside it as separate files, copied byte for byte from the parts
# folder and pinned by the guard; the page loads them by name like a current reader (#437 12/6).
PARTS = PRODUCT / 'web_app_scope_parts'
PUBLISHED_PARTS = (('scope-part-qgv-detail.js', 'qgv-detail.js'), ('scope-part-operating-disclosures.js', 'operating-disclosures.js'),
                   ('scope-part-private-hookup.js', 'private-hookup.js'),
                   # loaded by the page from the private zone's 스탯 레이더 card and the event rows (published by #740 first)
                   ('scope-part-stat-radar-values.js', 'stat-radar-values.js'),
                   ('scope-part-event-price-response.js', 'event-price-response.js'),
                   # loaded from the private zone's 주식시장 위치 · 순환매 card on the 매크로 tab
                   ('scope-part-private-market-phase.js', 'private-market-phase.js'),
                   ('scope-part-private-live.js', 'private-live.js'))
# Parts published and pinned before the page loads them (the #707 step; owner 12/6 "기반을 만들어"): the consultant's screen PR
# adds each script tag (after sec-disclosures.js, which part B reads as SecDisclosures) and moves the pair into PUBLISHED_PARTS.
# The private hookup (docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md, DC-109 P2) is published and pinned the same way before the
# page loads it; its synthetic pack module (private-pack-synthetic.js, tests only) is never published.
# Owner 12/7 (#437 7481684342 / 7482170412, consultant agreed): two more parts the same way, one entry each.
# The private reader (D-1216-6 P2, #806; option 1 of #437 7888771171 / 7888842908): published and pinned here first; the screen PR
# (#807) adds its script tag after scope-part-private-market-phase.js, calls IS2ScopeParts.privateLive.install(window) once the
# public reader is ready and before the screen starts, and moves the pair into PUBLISHED_PARTS. It names no route or private schema.
PUBLISHED_UNLOADED_PARTS = ()  # #807 loads the private reader (its tag after scope-part-private-market-phase.js)
# The chart family as ONE published file (the 200-entry cap, owner 12/6): the parts-folder sources joined in this fixed order,
# each byte for byte, after one line that sets IS2ScopeParts.indicatorSettings to indicator-settings.json (chart-sensitivity
# reads it when it installs). The page needs PatternEngine and PatternConfigDefaults (REUSED_SCRIPTS) before this file.
# Not loaded by the page yet: the consultant's screen PR adds the script tag and moves the entry into a loaded list.
PUBLISHED_BUNDLED_PARTS = (('scope-part-technical.js', 'indicator-settings.json',
                            ('pattern-geometry.js', 'pattern-followup.js', 'pattern-filter.js', 'chart-sensitivity.js',
                             # 기업 성격 두 축 reader (Codex #757): joined here so the published entry count stays put (cap 200)
                             'display-axes.js',
                             # 운영 팩 읽기 (Codex operatingView): owner pack column names stay in the part
                             'operating-view.js',
                             # 공개 관계망 읽기 (Codex relationshipView #768): the 관계망 cards read it through IS2Scope.live.loadRelations
                             'relationship-view.js',
                             # 핵심 차트 ①②④ reader (Codex companyFinancialCharts): joined here too, the entry count stays put
                             'company-financial-charts.js')),)
# The bundled files the page loads (after the single parts; the 기술적 분석 tab's per-family sensitivity reads
# IS2ScopeParts.chartSensitivity). The published bytes are unchanged: only the script tag is new.
LOADED_BUNDLED_PARTS = ('scope-part-technical.js',)
EXAMPLES = IMPL / 'docs/research/screen_phase0/examples'

PAGE, SCRIPT, STYLE = 'app-scope.html', 'app-scope.js', 'app-scope.css'
FILES = (PAGE, SCRIPT, STYLE)
DATA_FILE = 'scope-example-data.js'
# The bundle, in this exact order (one list, like loader.js LOAD_ORDER): data first, then the rules, the state, the screens.
SOURCES = (DATA_FILE, 'scope-aggregate.js', 'scope-state.js', 'scope-public-live.js', 'scope-screens.js')
CSS_SOURCE = 'scope.css'
# The generated classification name dictionary sits in the bundle right after this source (build_scope_classification_names).
NAMES_AFTER = DATA_FILE
# Current site files the page loads by name (scripts in this order, then the page's own bundle); never copied again.
# Owner 12/4 (public zone real data): the central publication and the company names are read by the site's own readers, loaded
# by name (qgv-official.js with the three files it reads defaults and the NYSE calendar from, entity-search.js).
REUSED_SCRIPTS = (('core.js', WEB_APP), ('parts.js', WEB_APP), ('qgv-v2.js', WEB_ASSETS), ('type-config-defaults.js', WEB_ASSETS),
                  ('dcf-parameters-defaults.js', WEB_ASSETS), ('forward-validation.js', WEB_ASSETS), ('qgv-official.js', WEB_ASSETS),
                  ('entity-search.js', WEB_ASSETS), ('sec-disclosures.js', WEB_ASSETS), ('news-signals.js', WEB_ASSETS),
                  ('public-screens.js', WEB_ASSETS), ('macro-lights.js', WEB_ASSETS),
                  ('macro-evidence.js', WEB_ASSETS), ('screen-prompts-live.js', WEB_APP),
                  # the old ring's user-estimate validator, which IS2.store.macroEstimates needs (내 판단, owner 12/12): loading
                  # it has no side effect (store.js header); the screen mounts no ring
                  ('macro-cycle-ring.js', WEB_ASSETS),
                  # the device store over the action gate (recent searches, ★ favourites): action.js, then data.js, then store.js
                  ('action.js', WEB_APP), ('data.js', WEB_APP), ('store.js', WEB_APP),
                  # the SEC factor reader the QGV detail part (scope-part-qgv-detail.js) is given
                  ('sec-qgv2.js', WEB_ASSETS),
                  # the site's public configuration (sign-in client id, Worker address), read for the owner-private client as
                  # the old screen reads it (prices.js); the screen writes no address itself (DC-109 login step)
                  ('app-config.js', WEB_ASSETS),
                  # the owner-private reader (IS2.kisPrivate) the private hookup's kisSupplier is given (DC-109 P2): the one
                  # file that names the Worker routes; it requests nothing until a click signs in
                  ('kis-private.js', WEB_APP),
                  # the chart engine of the old screen, reused unchanged by the private 기술적 분석 tab (decision 12/7): bar model,
                  # indicator lines, the frozen pattern rules and the pattern engine, in the order they depend on each other
                  ('chart-bars.js', WEB_ASSETS), ('chart-indicators.js', WEB_ASSETS), ('pattern-config-defaults.js', WEB_ASSETS),
                  ('pattern-engine.js', WEB_ASSETS))
# Owner 12/5 (DC-106): no style of the old screen; app-scope.css carries the 시안 style itself.
REUSED_STYLES: tuple[tuple[str, Path], ...] = ()
# app-scope.css loads the self-hosted Jua subset by name (the same file the old screen publishes); it is a current file too.
REUSED_OTHER = (('jua-regular-ksx1001.woff2', WEB_APP),)
# Owner 12/4: connect-src 'self' (was 'none', owner 11/30) so the public zone reads this site's own published files; no
# KIS, Google or other host.
# DC-109 (owner approval of bundle A, item 2; BUNDLE_A_PRIVATE_READS_20261204.md §3): + the private Worker origin in connect-src, for
# the owner-private reads of kis-private.js, and (login step) the three Google sign-in (GIS) sources of the §3 value: the script
# https://accounts.google.com/gsi/client, its style https://accounts.google.com/gsi/style and frame-src https://accounts.google.com,
# loaded only from a sign-in click. The §3 value's connect-src https://oauth2.googleapis.com stays out: no code path of this page
# calls it (kis-private.js signs out in memory, no token revoke), so leaving it out is narrowing (§6 Q7, no new approval).
CSP = ("default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' https://accounts.google.com/gsi/style; "
       "connect-src 'self' https://private-investment-history.kco994553.workers.dev; "
       "img-src 'self' data:; frame-src https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'none'")
ROBOTS = 'noindex, nofollow'
MARKER = '예시 자료'

SOURCE_PR = 642
SOURCE_COMMIT = '909f48c4b57262218f541d35dcbff9b33fc1e773'
SOURCE_FILE = 'public-preview'
PREVIEW_SCHEMA = 'screen-public-preview/1'
PREVIEW_KEYS = {'schema', 'data_kind', 'data_label', 'population_id', 'population_name', 'evaluation_day',
                'classification_version', 'rank_policy', 'sectors', 'industries', 'companies', 'pending_reason_counts'}
# The 15 QGV detail factors (calc 23.1 factor ids, the same as QgvV2.FACTORS), in the file's column order.
FACTORS = ('q_profitability', 'q_moat_proxy', 'q_earnings_quality', 'q_financial_safety', 'q_capital_allocation',
           'g_revenue_growth', 'g_per_share_growth', 'g_growth_efficiency', 'g_consistency', 'g_recent_acceleration',
           'v_earnings_yield', 'v_fcf_yield', 'v_vs_industry', 'v_vs_own_history', 'v_expectation_check')
PREVIEW_COLUMNS = ('company_id', 'display_name', 'sector_id', 'industry_id', 'classification_status', 'incorporation_code',
                   'headquarters_code', 'reporting_form', 'q', 'g', 'v', 'total', 'official_rank_market', 'official_rank_sector',
                   'official_rank_industry', 'country_tags_available', 'official_tie_order') + FACTORS + (
                   'qg_reference_total', 'qg_reference_order')
# conflict: listed in the whole-market 「그 밖 (분류 전)」; outside: outside the official classification, market list only.
STATUSES = ('assigned', 'sector_only', 'unclassified', 'conflict', 'outside')
PENDING_REASONS = {'market': ('unclassified', 'conflict'), 'sector': ('sector_only',)}
# The reason names the contract uses as keys of pending_reason_counts (#642 README), per classification status.
REASON_LABEL = {'unclassified': '미분류', 'conflict': '분류 충돌', 'sector_only': '하위 산업 미확정'}
# The bundle's columns, in this order (the file's official_rank_* become rank_*).
COLUMNS = ('company_id', 'display_name', 'sector_id', 'industry_id', 'classification_status', 'country_tags_available',
           'incorporation_code', 'headquarters_code', 'reporting_form', 'total', 'q', 'g', 'v', 'rank_market', 'rank_sector',
           'rank_industry', 'official_tie_order', 'qg_reference_order') + FACTORS
RANKS = (('rank_market', 'official_rank_market', None), ('rank_sector', 'official_rank_sector', 'sector_id'),
         ('rank_industry', 'official_rank_industry', 'industry_id'))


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


def _check_ranks(rows: list[dict]) -> None:
    """The file's public ranks, per scope: 1..k without gaps for exactly the rows with a total (and a known scope), in the
    official tie rule's order (total descending, then official_tie_order ascending)."""
    for column, source, field in RANKS:
        keys = {None} if field is None else {r[field] for r in rows if r[field] is not None}
        for key in keys:
            peers = rows if field is None else [r for r in rows if r[field] == key]
            ranked = sorted((r for r in peers if r[source] is not None), key=lambda r: r[source])
            if [r[source] for r in ranked] != list(range(1, len(ranked) + 1)):
                raise ValueError(f'{source}: ranks are not 1..n in {key}')
            if {r['company_id'] for r in ranked} != {r['company_id'] for r in peers if r['total'] is not None}:
                raise ValueError(f'{source}: a rank without a total, or a total without a rank, in {key}')
            rule = sorted((r for r in peers if r['total'] is not None), key=lambda r: (-Decimal(r['total']), r['official_tie_order']))
            if [r['company_id'] for r in ranked] != [r['company_id'] for r in rule]:
                raise ValueError(f'{source}: the ranks do not follow the official tie rule in {key}')
        if field is not None and any(r[source] is not None for r in rows if r[field] is None):
            raise ValueError(f'{source}: a rank for a company outside any {field}')


def _decimal(value) -> bool:
    return value is None or (isinstance(value, str) and re.fullmatch(r'-?\d+(?:\.\d+)?', value) is not None)


def example_data() -> dict:
    pack, sha = _read(SOURCE_FILE)
    if set(pack) != PREVIEW_KEYS or pack['schema'] != PREVIEW_SCHEMA or pack['data_kind'] != 'SYNTHETIC' \
            or pack['data_label'] != MARKER or pack['rank_policy'] != 'official-ticker-key/1':
        raise ValueError('the public preview example is not screen-public-preview/1 SYNTHETIC 예시 자료')
    if tuple(pack['companies']['columns']) != PREVIEW_COLUMNS:
        raise ValueError('the public preview example has other columns than the contract')
    sectors = _records(pack['sectors'])
    industries = _records(pack['industries'])
    sector_ids = [s['sector_id'] for s in sectors]
    parents = {i['industry_id']: i['sector_id'] for i in industries}
    if len(set(sector_ids)) != len(sector_ids) or len(parents) != len(industries) or not set(parents.values()) <= set(sector_ids):
        raise ValueError('the public preview dictionary has duplicate ids or an unknown parent')
    rows = _records(pack['companies'])
    if len({r['company_id'] for r in rows}) != len(rows) or len({r['display_name'] for r in rows}) != len(rows):
        raise ValueError('the examples do not list each company once')
    for r in rows:
        if not isinstance(r['display_name'], str) or not r['display_name'].startswith('예시'):
            raise ValueError('every example name starts with 예시')
        if r['classification_status'] not in STATUSES:
            raise ValueError(f'classification status not in the contract: {r["classification_status"]}')
        sector, industry = r['sector_id'], r['industry_id']
        status = 'assigned' if industry else 'sector_only' if sector else None
        if (sector is not None and sector not in sector_ids) or (industry is not None and parents.get(industry) != sector) \
                or (r['classification_status'] != status if status else r['classification_status'] not in ('unclassified', 'conflict', 'outside')):
            raise ValueError(f'classification does not match the dictionary: {r["company_id"]}')
        if type(r['country_tags_available']) is not bool or (not r['country_tags_available'] and any(
                r[k] is not None for k in ('incorporation_code', 'headquarters_code', 'reporting_form'))):
            raise ValueError(f'country tags must be absent when not collected: {r["company_id"]}')
        if not all(_decimal(r[k]) for k in ('q', 'g', 'v', 'total', 'qg_reference_total') + FACTORS):
            raise ValueError(f'a score is not a decimal string or null: {r["company_id"]}')
        if r['total'] is not None and any(r[k] is None for k in ('q', 'g', 'v')):
            raise ValueError(f'a total without all three axes: {r["company_id"]}')
    orders = [r['official_tie_order'] for r in rows]
    if any(type(o) is not int for o in orders) or sorted(orders) != list(range(1, len(rows) + 1)):
        raise ValueError('official_tie_order must number every row 1..n once')
    _check_ranks(rows)
    qg = sorted((r for r in rows if r['qg_reference_order'] is not None), key=lambda r: r['qg_reference_order'])
    if [r['qg_reference_order'] for r in qg] != list(range(1, len(qg) + 1)) or any(r['total'] is not None for r in qg):
        raise ValueError('qg_reference_order is 1..n and only for companies without a total')
    reasons = pack['pending_reason_counts']
    if set(reasons) != {'market', 'sectors'} or not isinstance(reasons['market'], dict) \
            or not isinstance(reasons['sectors'], dict):
        raise ValueError('pending_reason_counts must hold market and sectors')
    # Each reason's count is read from the rows and must equal the input exactly (#643 review 5): a summary whose reasons
    # moved between keys (same total) is refused, as is a key the contract does not name or a count that is not a count.
    def counted(statuses, keep):
        out = {}
        for status in statuses:
            n = sum(r['classification_status'] == status and keep(r) for r in rows)
            if n:
                out[REASON_LABEL[status]] = n
        return out

    def given(summary):
        if not isinstance(summary, dict) or any(k not in REASON_LABEL.values() or type(v) is not int or v < 0
                                                for k, v in summary.items()):
            raise ValueError('pending_reason_counts hold reason names with whole counts only')
        return {k: v for k, v in summary.items() if v}

    if given(reasons['market']) != counted(PENDING_REASONS['market'], lambda r: True):
        raise ValueError('pending_reason_counts (market) do not match the rows')
    if not set(reasons['sectors']) <= set(sector_ids):
        raise ValueError('pending_reason_counts name an unknown sector')
    for s in sector_ids:
        if given(reasons['sectors'].get(s, {})) != counted(PENDING_REASONS['sector'], lambda r, s=s: r['sector_id'] == s):
            raise ValueError(f'pending_reason_counts ({s}) do not match the rows')
    countries = sorted({r[c] for r in rows for c in ('incorporation_code', 'headquarters_code') if r[c] is not None})
    out_rows = []
    for r in rows:
        row = dict(r)
        for column, source, _ in RANKS:
            row[column] = r[source]
        out_rows.append([row[c] for c in COLUMNS])
    return {
        'example': True,
        'marker': MARKER,
        'source': {'pr': SOURCE_PR, 'commit': SOURCE_COMMIT, 'file': SOURCE_FILE, 'schema': PREVIEW_SCHEMA,
                   'data_kind': 'SYNTHETIC', 'sha256': sha},
        'population': {'id': pack['population_id'], 'name': pack['population_name'], 'evaluation_day': pack['evaluation_day'],
                       'classification_version': pack['classification_version']},
        'sectors': [{'id': s['sector_id'], 'name': s['name'],
                     'industries': [{'id': i['industry_id'], 'name': i['name']} for i in industries if i['sector_id'] == s['sector_id']]}
                    for s in sectors],
        'countries': [{'code': code, 'name': '예시 나라 ' + code.removeprefix('EX-')} for code in countries],
        'other_reasons': {'market': reasons['market'], 'sectors': reasons['sectors']},
        'factors': list(FACTORS),
        'columns': list(COLUMNS),
        'rows': out_rows,
    }


def data_js(data: dict | None = None) -> str:
    payload = json.dumps(example_data() if data is None else data, ensure_ascii=False, separators=(',', ':'))
    return (
        "/* GENERATED by implementation/tools/build_scope_preview.py data. Do not edit by hand: the --check run compares.\n"
        "   예시 자료 of the stage-0 scope screen, from Codex's public preview example (#642 screen-public-preview/1).\n"
        "   Public synthetic values only; no KIS-private value, price-derived value or group index. */\n"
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
    if page.scripts != [n for n, _ in REUSED_SCRIPTS] + [n for n, _ in PUBLISHED_PARTS] + list(LOADED_BUNDLED_PARTS) + [SCRIPT]:
        raise ValueError('app-scope.html must load exactly the reused scripts, the published parts, then app-scope.js')
    if page.styles != [n for n, _ in REUSED_STYLES] + [STYLE]:
        raise ValueError('app-scope.html must link exactly app-scope.css')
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
            '   implementation/tools/build_scope_preview.py from web_app_scope/: ' + ', '.join(SOURCES) + ',\n'
            '   with the generated classification name dictionary after ' + NAMES_AFTER + '. Do not edit. */\n')
    parts = [head] + [(SCOPE / name).read_text(encoding='utf-8').rstrip('\n') + '\n' for name in SOURCES]
    # The classification name dictionary (Codex #794 decision 5), generated here from the fixed source and embedded right
    # after the example data (IS2Scope.classificationNames): no file in web_app_scope/ and no new published name.
    parts.insert(1 + SOURCES.index(NAMES_AFTER) + 1, classification_names.render())
    text = ''.join(parts)
    if re.search(r'\beval\s*\(|new\s+Function\s*\(', text):
        raise ValueError('the bundle must not use eval')
    return text.encode('utf-8')


def style_bytes() -> bytes:
    return (SCOPE / CSS_SOURCE).read_bytes()


def outputs() -> dict[str, bytes]:
    return {PAGE: page_bytes(), SCRIPT: bundle_bytes(), STYLE: style_bytes()}


def bundled_part(settings: str, sources: tuple[str, ...]) -> bytes:
    """One published file from several parts: the settings line, then each source's exact bytes, in order."""
    value = json.loads((PARTS / settings).read_text(encoding='utf-8'))
    head = ('// Published by build_scope_preview.PUBLISHED_BUNDLED_PARTS: ' + settings + ', then ' + ', '.join(sources)
            + ' (parts folder, unchanged).\n(globalThis.IS2ScopeParts ||= {}).indicatorSettings = Object.freeze('
            + json.dumps(value, ensure_ascii=True, sort_keys=True, separators=(',', ':')) + ');\n')
    out = head.encode('utf-8')
    for source in sources:
        payload = (PARTS / source).read_bytes()
        out += b';\n' + payload + (b'' if payload.endswith(b'\n') else b'\n')
    return out


def part_outputs() -> dict[str, bytes]:
    """The published screen parts (loaded or not yet loaded by the page), each the exact bytes of its parts-folder source,
    and the bundled chart family (bundled_part)."""
    out = {name: (PARTS / source).read_bytes() for name, source in PUBLISHED_PARTS + PUBLISHED_UNLOADED_PARTS}
    out.update({name: bundled_part(settings, sources) for name, settings, sources in PUBLISHED_BUNDLED_PARTS})
    return out


def reused() -> list[tuple[str, Path]]:
    return list(REUSED_SCRIPTS + REUSED_STYLES + REUSED_OTHER)


def emit(out: Path) -> list[str]:
    """Adds the three files to a finished Pages build; returns the names written. Reused files must be there unchanged."""
    out = Path(out)
    for name, folder in reused():
        if not (out / name).is_file() or (out / name).read_bytes() != (folder / name).read_bytes():
            raise ValueError(f'the scope preview reuses a current file that the build did not publish byte-identical: {name}')
    plan = {**outputs(), **part_outputs()}
    for name in plan:
        if (out / name).exists():
            raise ValueError(f'a scope preview file would replace a current file: {name}')
    for name, payload in plan.items():
        (out / name).write_bytes(payload)
    return sorted(plan)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split('\n', 1)[0])
    sub = parser.add_subparsers(dest='command', required=True)
    data = sub.add_parser('data', help='write web_app_scope/scope-example-data.js from the #642 public preview example')
    data.add_argument('--check', action='store_true', help='fail when the committed file differs from a fresh build')
    em = sub.add_parser('emit', help='add the three preview files to a finished Pages build without them (the deploy build calls emit itself since PR-C)')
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
