"""Offline reference for pinned, normalized relationship records. Uses no provider or client."""
from collections import Counter
from datetime import date
from hashlib import sha256
from math import isfinite
import re

KINDS = ('ownership_5pct', 'subsidiary', 'manager_holding', 'supplier_customer', 'competitor')
STATUSES = ('FACT', 'INFERENCE', 'UNVERIFIED')
ORDER = ('depth ASC', 'kind round-robin in KINDS order', 'comparable value first', 'sortValue DESC', 'documentDate DESC', 'id ASC')
NODE = ('id', 'kind', 'issuerRef', 'label', 'resolution', 'companyLink')
EDGE = ('id', 'from', 'to', 'kind', 'direction', 'label', 'directness', 'securityClass', 'value',
        'basis', 'validFrom', 'validTo', 'asOf', 'evidenceIds')
EVIDENCE = ('id', 'accession', 'form', 'filedAt', 'documentDate', 'availableAt', 'locator', 'publicUrl', 'sourceDigest')


def project(row, fields):
    return {key: row[key] for key in fields}


def unique(rows):
    result = {row['id']: row for row in rows}
    if len(result) != len(rows):
        raise ValueError('duplicate id')
    return result


def select_managers(rows, quarter, cutoff):
    """One effective filing per manager from a pre-resolved filing lineage, USD normalized."""
    seen, eligible = set(), []
    for row in rows:
        if row['quarter'] != quarter or row['availableAt'] > cutoff or not row['effective']:
            continue
        cik = row['cik']
        if not re.fullmatch(r'[0-9]{10}', cik) or cik in seen:
            raise ValueError('invalid or ambiguous effective manager')
        seen.add(cik)
        value = row['discretionaryUsd']
        if row['complete'] and row['attributionVerified'] and type(value) is int and value > 0:
            eligible.append((value, cik))
    ordered = sorted(eligible, key=lambda pair: (-pair[0], pair[1]))
    return [cik for _, cik in ordered[:10]]


def verified_quote(ev, documents):
    """Private UTF-8 source text; offsets in Unicode code points, end exclusive."""
    doc = documents.get(ev['sourceDigest'])
    if doc is None or doc['accession'] != ev['accession']:
        return False
    source = doc['text']
    if sha256(source.encode('utf-8')).hexdigest() != ev['sourceDigest']:
        return False
    start, end, excerpt = ev.get('start'), ev.get('end'), ev.get('excerpt')
    return (type(start) is int and type(end) is int and 0 <= start < end <= len(source)
            and isinstance(excerpt, str) and bool(excerpt.strip()) and source[start:end] == excerpt and bool(ev.get('locator')))


def assess(edge, nodes, evidence, documents):
    status = edge['status']
    if edge['kind'] not in KINDS or status not in STATUSES:
        raise ValueError('unknown relationship or status')
    endpoints = [nodes[key] for key in (edge['from'], edge['to'])]
    refs = [evidence[key] for key in edge['evidenceIds']]
    if status == 'FACT':
        verified = (edge['linked'] is True and edge['contextReviewed'] is True and refs
                    and all(ev['verified'] is True for ev in refs))
        if edge['kind'] in ('supplier_customer', 'competitor'):
            verified = verified and all(verified_quote(ev, documents) for ev in refs)
        if not verified:
            status = 'UNVERIFIED'
    public = (status == 'FACT' and edge['rightsApproved'] is True
              and all(row['publicApproved'] is True for row in endpoints + refs))
    return status, public


def receipt(events, edges, nodes, evidence, documents, *, population_version, as_of, window):
    """Each event describes one document and the relation kinds sharing it."""
    rows = {}
    for kind in KINDS:
        source = [evt for evt in events if kind in evt['kinds']]
        claims = [edge for edge in edges if edge['kind'] == kind]
        decisions = [assess(edge, nodes, evidence, documents) for edge in claims]
        linked = sum(edge['linked'] is True for edge in claims)
        rows[kind] = dict(documents=len({evt['documentId'] for evt in source}),
                          requests=sum(evt['requests'] for evt in source),
                          observations=len(claims), linked=linked, unresolved=len(claims) - linked,
                          statuses={s: sum(status == s for status, _ in decisions) for s in STATUSES},
                          publishAllowed=sum(ok for _, ok in decisions))
    if any(type(e['requests']) is not int or e['requests'] < 0 or not e['kinds']
           or not set(e['kinds']) <= set(KINDS) for e in events):
        raise ValueError('invalid document event')
    unique(events)
    unique(edges)
    return dict(schema='relationship-receipt/1', population='operating-504', populationVersion=population_version,
                asOf=as_of, window=window, kinds=rows, uniqueDocuments=len({e['documentId'] for e in events}),
                requests=sum(e['requests'] for e in events))


def query(center, depth, node_limit, nodes, edges, evidence, documents, *, audience, collection_state, evidence_state,
          roster_issuer_refs=frozenset()):
    if audience not in ('PUBLIC', 'PRIVATE') or depth not in (1, 2) or not 1 <= node_limit <= 40:
        raise ValueError('invalid view')
    unique(edges)
    allowed, assessments = [], {}
    for edge in edges:
        status, public = assess(edge, nodes, evidence, documents)
        if audience == 'PRIVATE' or public:
            allowed.append(edge)
            assessments[edge['id']] = dict(status=status, publicAllowed=public)
    if center not in nodes or (audience == 'PUBLIC' and nodes[center]['publicApproved'] is not True):
        raise ValueError('center unavailable')

    def order(edge):
        value = edge['sortValue']
        if value is not None and (type(value) not in (int, float) or not isfinite(value)):
            raise ValueError('invalid comparable value')
        dates = [date.fromisoformat(evidence[key]['documentDate']).toordinal() for key in edge['evidenceIds']]
        return value is None, -(value or 0), -max(dates, default=0), edge['id']

    # First enumerate the eligible neighbourhood without the display cap. Hidden records cannot affect depth or counts.
    frontier, visited, ranked = {center}, {center}, []
    for _ in range(depth):
        adjacent = [e for e in allowed if e['from'] in frontier or e['to'] in frontier]
        groups = [sorted((e for e in adjacent if e['kind'] == k), key=order) for k in KINDS]
        layer = [group[i] for i in range(max(map(len, groups))) for group in groups if i < len(group)]
        ids = {e['id'] for e in layer}
        ranked.append((frontier, layer))
        allowed = [e for e in allowed if e['id'] not in ids]
        next_nodes = {e[k] for e in layer for k in ('from', 'to')} - visited
        visited |= next_nodes
        frontier = {node_id for node_id in next_nodes
                    if nodes[node_id]['kind'] == 'issuer' and nodes[node_id]['resolution'] == 'confirmed'
                    and nodes[node_id]['issuerRef'] in roster_issuer_refs}
    selected, kept = {center}, []
    truncated = Counter({kind: 0 for kind in KINDS})
    for origins, layer in ranked:
        previous = selected.intersection(origins)
        for edge in layer:
            ends = {edge['from'], edge['to']}
            if not previous.intersection(ends) or len(selected | ends) > node_limit:
                truncated[edge['kind']] += 1
                continue
            selected |= ends
            kept.append(edge)
    refs = sorted({key for edge in kept for key in edge['evidenceIds']})
    return dict(centerId=center, collectionState=collection_state, evidenceState=evidence_state,
                nodes=[project(nodes[k], NODE) for k in sorted(selected)],
                edges=[{**project(e, EDGE), **assessments[e['id']]} for e in kept],
                evidence=[project(evidence[k], EVIDENCE) for k in refs], orderKey=list(ORDER),
                unresolved=sum(not edge['linked'] for edge in kept), truncated=dict(truncated))
