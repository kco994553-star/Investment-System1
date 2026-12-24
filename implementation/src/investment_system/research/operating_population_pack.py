"""Offline producer for the private operating asset. Inputs are already approved batch data."""
from collections import defaultdict
from decimal import Decimal
import gzip
import re
from hashlib import sha256

from ..macro import macro_lights_v1 as lights
from ..qgv import qgv_official, qgv_v2
from ._private_artifacts import MAX_BYTES, digest, json_bytes
from .common_classification import intervals
from .common_classification._core import day, timestamp
from .common_classification.subindustry_scope import PARENT_SECTOR
from .current_group_index import LABEL, METHOD, PACK_COLUMNS, composition_digest, screen_group_index
from .exp_deciles import schedule
from .operating_technical_values import fixed_technical_values, measures

SCHEMA = 'screen-population-pack/2'
MODEL = 'sector-qgv-default/0.2.0'
RANKS = ('private_rank_market', 'private_rank_sector', 'private_rank_industry', 'sector_model_rank')
AXES = ('Q', 'G', 'V')
COLUMNS = ('company_id', 'display_name', 'is_operating', 'rank_key', 'rank_symbol', 'representative_key',
           'sector_id', 'industry_id', 'classification_status', 'classification_reason', 'confirmed_at',
           'valid_from', 'valid_to', 'incorporation_code', 'headquarters_code', 'country_tags_available',
           'reporting_form', 'total', 'q', 'g', 'v', *RANKS, *(k + '_n' for k in RANKS),
           'sector_model_total', 'sector_model_q', 'sector_model_g', 'sector_model_v',
           *measures.METRIC_IDS, 'daily_return_pct', *qgv_v2.FACTORS, 'null_reasons')


def require(ok, code):
    if not ok:
        raise ValueError('OPERATING_PACK_' + code)


def decimal_text(value):
    require(type(value) in (int, float, str, Decimal), 'NUMBER')
    n = Decimal(str(value))
    require(n.is_finite(), 'NUMBER')
    return format(n, 'f')


def scored(row, field, value, reason):
    if value is None:
        require(isinstance(reason, str) and reason.strip(), 'NULL_REASON')
        row['null_reasons'][field] = reason
        row[field] = None
    else:
        row[field] = decimal_text(value)


def sector_rows(result, reference, roster, evaluation):
    require(reference['valuation_date'] == evaluation and reference['universe_id']
            and reference['universe_version'], 'REFERENCE')
    if result is None:
        return {}
    require(re.fullmatch(r'[a-f0-9]{64}', reference.get('sha256') or '') is not None, 'REFERENCE_PIN')
    require(result['model_version'] == MODEL and result['schema_version'] == 'sector-qgv-market-cohort/1'
            and result['rank_scope'] == 'OPERATING_UNIVERSE' and result['phase'] in ('QG', 'QGV')
            and result['valuation_date'] == evaluation and result['reference_population'] == reference
            and result['as_of'] == reference['as_of']
            and result['display_members_sha256'] == digest(sorted(roster)), 'SECTOR_BASIS')
    if result['phase'] == 'QGV':
        require(re.fullmatch(r'[a-f0-9]{64}', result.get('price_clearance_sha256') or '') is not None, 'PRICE_CLEARANCE')
    rows = {r['company_id']: r for r in result['rows']}
    require(len(rows) == len(result['rows']) and rows.keys() == roster.keys(), 'SECTOR_ROSTER')
    for key, src in rows.items():
        require((src['issuer_id'], src['security_id']) == (roster[key]['issuer_id'], roster[key]['security_id']),
                'SECTOR_IDENTITY')
        require(src['total'] is None or all(src['axes'][a] is not None for a in AXES), 'SECTOR_PARTIAL_TOTAL')
        if result['phase'] == 'QG':
            require(src['axes']['V'] is None and src['total'] is None, 'SECTOR_PHASE')
        require((src['total'] is None) == (src['universe_rank'] is None), 'SECTOR_RANK')
    return rows


def assign_denominators(rows):
    """Validate pre-filter ranks in their own populations and emit their denominators."""
    for rank, group in zip(RANKS, (None, 'sector_id', 'industry_id', None), strict=True):
        groups = defaultdict(list)
        for row in rows:
            key = row[group] if group else '*'
            n = row[rank]
            if n is not None:
                require(key is not None and type(n) is int and n > 0, 'RANK')
                groups[key].append(n)
        for values in groups.values():
            require(sorted(values) == list(range(1, len(values) + 1)), 'RANK_SEQUENCE')
        for row in rows:
            key = row[group] if group else '*'
            row[rank + '_n'] = None if key is None else len(groups[key])
            if key is None:
                row['null_reasons'][rank + '_n'] = row['classification_reason'] or 'SCOPE_UNAVAILABLE'


def sort_orders(rows):
    """Intern equal permutations. Both directions keep missing cells last and ties stable."""
    fields = ('display_name', 'total', 'q', 'g', 'v', *RANKS, 'sector_model_total', 'sector_model_q',
              'sector_model_g', 'sector_model_v', *measures.METRIC_IDS, 'daily_return_pct', *qgv_v2.FACTORS)
    ties = sorted(range(len(rows)), key=lambda i: (rows[i]['rank_symbol'], rows[i]['rank_key']))
    ids, orders, by_field = {}, [], {}
    for field in fields:
        present = [i for i in ties if rows[i][field] is not None]
        missing = [i for i in ties if rows[i][field] is None]
        key = (lambda i: rows[i][field]) if field == 'display_name' else (lambda i: Decimal(rows[i][field]))
        by_field[field] = {}
        for direction in ('asc', 'desc'):
            order = tuple(sorted(present, key=key, reverse=direction == 'desc') + missing)
            if order not in ids:
                ids[order] = len(orders)
                orders.append(list(order))
            by_field[field][direction] = ids[order]
    return dict(orders=orders, by_field=by_field)


def price_lights(source, evaluation):
    require(set(source) <= set(lights.DEVICE_LIGHTS), 'PRICE_LIGHT_ID')
    rows = []
    for key in lights.DEVICE_LIGHTS:
        signal = source.get(key, lights.unavailable(key, 'NO_DATA'))
        lit, basis, reason = (signal[k] for k in ('lit', 'date', 'reason'))
        require(basis is None or day(basis) <= day(evaluation), 'LIGHT_DATE')
        if lit is None:
            require(reason in lights.REASONS and reason not in ('LIT', 'NOT_LIT'), 'LIGHT_REASON')
        else:
            require(type(lit) is bool and basis and reason == ('LIT' if lit else 'NOT_LIT'), 'LIGHT_STATE')
        rows.append([key, basis, lit, reason])
    return dict(columns=['light_id', 'basis_day', 'lit', 'reason'], rows=rows)


def index_table(index_source, roster, history, evaluation, cutoff, selected):
    reps = {k: (m['issuer_id'], m['security_id']) for k, m in roster.items()}
    sessions = [day(evaluation)]
    require(schedule.is_session(sessions[0]), 'SESSION')
    for _ in range(59):
        sessions.append(schedule.previous_session(sessions[-1]))
    days = [s.isoformat() for s in reversed(sessions)]
    closes = index_source['closes']
    require(bool(index_source['close_basis']), 'CLOSE_BASIS')
    # Multiple listings belong in the company table. Without a unique issuer representative,
    # withhold the entire index instead of picking a listing by iteration order.
    if (all(issuer and security for issuer, security in reps.values())
            and len({issuer for issuer, _ in reps.values()}) == len(reps)):
        group = screen_group_index(history, reps, evaluation, cutoff, days, closes,
                                   close_basis=index_source['close_basis'])
        group['null_reason'] = None if group['rows'] else 'NO_USABLE_CLOSE'
    else:
        # A subset cannot stand in for the frozen market. Publish the rest of the asset.
        group = dict(method_version=METHOD, use='DISPLAY_INDEX_ONLY', composition_as_of=evaluation,
                     composition_sha256=composition_digest(history, reps, evaluation, selected),
                     display_label=LABEL, close_basis=index_source['close_basis'], columns=list(PACK_COLUMNS),
                     rows=[], series_revision=None, null_reason='REPRESENTATIVE_IDENTITY_INCOMPLETE')
    return group, days[-2:]


def company_identity(key, info, common, entry, missing_reason, cutoff):
    sector_id, industry = entry.get('sector_id'), entry.get('industry_id')
    status = ('assigned' if industry else 'sector_only' if sector_id else
              {'CONFLICT': 'conflict', 'NOT_APPLICABLE': 'outside'}.get(entry.get('status'), 'unclassified'))
    end = entry.get('valid_to')
    if end and timestamp(entry['end_known_at']) > timestamp(cutoff):
        end = None
    row = dict(company_id=key, display_name=info['display_name'], is_operating=True, rank_key=info['rank_key'],
               rank_symbol=common['rank_symbol'], representative_key=common['representative_key'],
               sector_id=sector_id, industry_id=industry, classification_status=status,
               classification_reason=missing_reason, confirmed_at=entry.get('confirmed_at'),
               valid_from=entry.get('valid_from'), valid_to=end, incorporation_code=entry.get('incorporation_country'),
               headquarters_code=entry.get('headquarters_country'), country_tags_available=bool(entry),
               reporting_form=info['reporting_form'], null_reasons={})
    return row


def common_scores(row, common):
    scored(row, 'total', common['total'], common['total_reason'])
    for axis in AXES:
        value = common['axes'][axis]
        scored(row, axis.lower(), value['score'], value['reason'])
    require(row['total'] is None or all(row[a.lower()] is not None for a in AXES), 'PARTIAL_TOTAL')
    for factor in qgv_v2.FACTORS:
        value = common['factors'][factor]
        scored(row, factor, value['score'], value['reason'])
    require(common['private_rank_market'] is None or (row['total'] is not None and
            common['representative_key'] == row['rank_key']), 'RANK_WITHOUT_TOTAL')
    for name, scope in ((RANKS[1], 'sector_id'), (RANKS[2], 'industry_id')):
        require((common[name] is not None) == (row[scope] is not None and common[RANKS[0]] is not None), 'SCOPE_RANK')
    for name in RANKS[:3]:
        row[name] = common[name]
        if row[name] is None:
            row['null_reasons'][name] = (common['total_reason'] or (common['scope_rank_reason'] if name != RANKS[0] else None)
                                         or 'NOT_RANKED')


def sector_scores(row, book):
    if book and any(v is not None for v in book['axes'].values()):
        require(row['sector_id'] and row['sector_id'] == book['sector_id'], 'SECTOR_CLASSIFICATION')
    for axis in (*AXES, 'total'):
        value = (book['total'] if axis == 'total' else book['axes'][axis]) if book else None
        reason = book['primary_reason'].get(axis) if book else 'SECTOR_BATCH_PENDING'
        scored(row, 'sector_model_' + axis.lower(), value, reason)
    row['sector_model_rank'] = book['universe_rank'] if book else None
    if row['sector_model_rank'] is None:
        row['null_reasons']['sector_model_rank'] = row['null_reasons']['sector_model_total']


def build_pack(bundle, *, input_sha256, public_classification_version=None):
    """Assemble one pinned generation. No fetching, persistent state or screen calculation."""
    require(digest(bundle) == input_sha256, 'INPUT_PIN')
    meta, packet, history = (bundle[k] for k in ('generation', 'common', 'classification'))
    roster, evaluation, cutoff = meta['companies'], meta['evaluation_day'], packet['calculated_at']
    if public_classification_version is not None:
        require(meta['classification_version'] == public_classification_version, 'CLASSIFICATION_VERSION_MISMATCH')
    require(roster and meta['generation_id'] and meta['classification_version'] and meta['score_reference_id']
            and meta['data_kind'] in ('SYNTHETIC', 'OWNER_PRIVATE'), 'GENERATION')
    require(packet['schema'] == 'kis-qgv/2' and packet['layer'] == 'OWNER_PRIVATE'
            and packet['total_policy'] == 'THREE_AXES_REQUIRED_PRIVATE_OUTPUT'
            and packet['official_publication_replaced'] is False and packet['TARGET_modified'] is False
            and packet['rank_policy'] == 'official-ticker-key/1' and packet['price_basis_date'] == evaluation
            and packet['rank_classification'] == dict(version=intervals.VERSION, valuation_date=evaluation,
                                                       sha256=digest(history)), 'COMMON_BASIS')
    issuers = {k: i['issuer_id'] for k, i in roster.items()}
    selected, missing = intervals.resolve(history, issuers, evaluation, cutoff)
    ranks = packet['rows']
    require(meta['company_ids_sha256'] == digest(sorted(roster)), 'ROSTER_PIN')
    rank_keys = {m['rank_key'] for m in roster.values()}
    require(len(rank_keys) == len(roster) and rank_keys <= ranks.keys(), 'COMMON_ROSTER')
    for tech_binding in bundle['technical_roster']['companies']:
        if tech_binding['series_id'] is not None:
            require(tech_binding['symbol'] == roster[tech_binding['company_id']]['symbol'], 'TECHNICAL_SYMBOL')
    for k, src in ranks.items():
        require(src['private_rank_market'] is None or k in rank_keys, 'RANKED_REPRESENTATIVE_MISSING')
    model = bundle['sector']
    sector = sector_rows(model, meta['sector_reference'], roster, evaluation)
    if model:
        require(timestamp(model['as_of']) <= timestamp(cutoff), 'SECTOR_FUTURE')
    tech_input = bundle['technical_roster']
    require(tech_input['evaluation_day'] == evaluation, 'TECHNICAL_DAY')
    tech = fixed_technical_values(tech_input, bundle['technical_sources'], roster_sha256=digest(tech_input))
    tech_rows = {r[0]: (r[1:], reasons[1:]) for r, reasons in zip(tech['rows'], tech['null_reasons'], strict=True)}
    require(tech_rows.keys() == roster.keys(), 'TECHNICAL_ROSTER')
    index_source = bundle['index_input']
    group, last_days = index_table(index_source, roster, history, evaluation, cutoff, selected)
    rows = []
    for key, info in roster.items():
        rank_key = info['rank_key']
        common = ranks[rank_key]
        require(qgv_official.listing_code(rank_key) == key and common['rank_key'] == rank_key
                and common['representative_key'] in (None, rank_key), 'REPRESENTATIVE')
        row = company_identity(key, info, common, selected[key] or {}, missing.get(key), cutoff)
        common_scores(row, common)
        sector_scores(row, sector.get(key))
        values, reasons = tech_rows[key]
        for field, value, codes in zip(measures.METRIC_IDS, values, reasons, strict=True):
            row[field] = value
            if codes:
                row['null_reasons'][field] = codes
        prices = index_source['closes'].get(info['security_id'], {}) if info['security_id'] else {}
        previous, today = (prices.get(d) for d in last_days)
        for close in (previous, today):
            if close is not None:
                require(Decimal(decimal_text(close)) > 0, 'CLOSE')
        daily = None if previous is None or today is None else (Decimal(str(today)) / Decimal(str(previous)) - 1) * 100
        scored(row, 'daily_return_pct', daily, 'ADJACENT_CLOSE_MISSING')
        rows.append(row)
    assign_denominators(rows)
    rows.sort(key=lambda r: (r['private_rank_market'] is None, r['private_rank_market'], r['rank_symbol'], r['rank_key']))
    aliases = sorted([k, v['representative_key']] for k, v in ranks.items()
                     if k != v['representative_key'] and v['representative_key'] in rank_keys)
    dictionary = defaultdict(list)
    for industry in sorted(history['groups']):
        dictionary[PARENT_SECTOR[industry]].append(industry)
    return dict(schema=SCHEMA, population_id='operating', population_name='운영', input_sha256=input_sha256,
                **{k: meta[k] for k in ('data_kind', 'evaluation_day', 'generation_id', 'classification_version',
                                        'country_dictionary_version', 'score_reference_id')},
                classification_schema=intervals.VERSION, classification_sha256=digest(history), known_at=cutoff,
                common_calc_version=packet['calc_version'], rank_source=packet['schema'], rank_policy=packet['rank_policy'], rank_label='비공개 · KIS 기준 · 공식 아님',
                sector_model=dict(version=MODEL, reference=meta['sector_reference'],
                                  phase=model['phase'] if model else 'PENDING',
                                  price_clearance_sha256=model.get('price_clearance_sha256') if model else None,
                                  rank_scope='OPERATING_UNIVERSE'),
                technical_settings=tech['settings_policy'], group_index_version=group['method_version'], group_index=group,
                sector_dictionary=dict(columns=['sector_id', 'industry_ids'], rows=sorted(map(list, dictionary.items()))),
                sort_orders=sort_orders(rows),
                companies=dict(columns=list(COLUMNS), rows=[[r[k] for k in COLUMNS] for r in rows]),
                sector_model_order=[r['company_id'] for r in sorted(rows, key=lambda r: (
                    r['sector_model_rank'] is None, r['sector_model_rank'], r['company_id']))],
                rank_aliases=dict(columns=['listing_key', 'representative_key'], rows=aliases),
                price_lights=price_lights(bundle['price_lights'], evaluation))


def encode_pack(pack):
    """Return deterministic gzip bytes and an aggregate receipt for the private publisher."""
    raw = json_bytes(pack)
    require(len(raw) <= MAX_BYTES, 'JSON_SIZE')
    stored = gzip.compress(raw, mtime=0)
    require(len(stored) <= MAX_BYTES, 'STORED_SIZE')
    return stored, dict(json_bytes=len(raw), stored_bytes=len(stored), json_sha256=sha256(raw).hexdigest(),
                        sha256=sha256(stored).hexdigest(), exceeds_half=len(raw) > MAX_BYTES // 2)
