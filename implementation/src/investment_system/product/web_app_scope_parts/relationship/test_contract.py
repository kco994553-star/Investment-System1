"""Synthetic relationship documents and identifiers only."""
import json
import unittest
from copy import deepcopy
from hashlib import sha256

from contract import KINDS, assess, query, receipt, select_managers, unique


def fixture():
    text = 'A sells components to B.'
    digest = sha256(text.encode()).hexdigest()
    nodes = unique([dict(id=k, kind='issuer', issuerRef=k, label=k, resolution='confirmed',
                         companyLink=None, publicApproved=True) for k in ('a', 'b', 'c', 'private-node')])
    docs = {digest: dict(accession='test-1', text=text)}
    ev = dict(id='p1', accession='test-1', form='10-K', filedAt='2026-09-01', documentDate='2026-08-31',
              availableAt='2026-09-01', locator='section 1, paragraph 2', publicUrl=None,
              sourceDigest=digest, start=0, end=len(text), excerpt=text, verified=True, publicApproved=True)
    edge = dict(id='ab', kind='supplier_customer', direction='supplier_to_customer', label='reported supplier',
                directness='direct', securityClass=None, value=None, basis=None, validFrom=None, validTo=None,
                asOf='2026-09-01', evidenceIds=['p1'], status='FACT', linked=True, contextReviewed=True,
                rightsApproved=True, sortValue=None, **{'from': 'a', 'to': 'b'})
    return nodes, {'p1': ev}, docs, edge


class Contract(unittest.TestCase):
    def test_verbatim_gate(self):
        n, e, d, line = fixture()
        for kind in ('competitor', 'supplier_customer'):
            line['kind'] = kind
            self.assertEqual(assess(line,n,e,d), ('FACT',True))
            for key, bad in [('excerpt','A sells to B'),('start',1),('locator',''),('accession','wrong')]:
                changed = deepcopy(e)
                changed['p1'][key] = bad
                self.assertEqual(assess(line,n,changed,d), ('UNVERIFIED',False))
            d[next(iter(d))]['text'] += '?'
            self.assertEqual(assess(line,n,e,d), ('UNVERIFIED',False))
            d[next(iter(d))]['text'] = e['p1']['excerpt']

    def test_private_graph_is_filtered_before_traversal_and_limit(self):
        n,e,d,line = fixture()
        secret = dict(line, id='secret-edge', evidenceIds=['secret-evidence'], status='INFERENCE',
                      **{'to':'private-node'})
        e['secret-evidence'] = dict(e['p1'], id='secret-evidence', locator='private location')
        edges = [secret, line]
        def view(audience):
            return query('a',2,40,n,edges,e,d,audience=audience,collection_state='PARTIAL',evidence_state='PARTIAL')
        public, private = view('PUBLIC'), view('PRIVATE')
        self.assertEqual(len(public['edges']),1)
        for token in ['secret-', 'private-node', 'private location', e['p1']['excerpt']]:
            self.assertNotIn(token, json.dumps(public))
        self.assertEqual(public['edges'][0]['publicAllowed'],True)
        self.assertEqual(public['truncated'][line['kind']],0)
        self.assertEqual({x['id']:x['publicAllowed'] for x in private['edges']}, {'ab':True,'secret-edge':False})
        line['rightsApproved'] = False
        self.assertEqual(view('PUBLIC')['edges'],[])
        self.assertEqual(view('PUBLIC')['evidence'],[])

    def test_truncation_sort_and_depth(self):
        n,e,d,line = fixture()
        edges = [dict(line, id='later', sortValue=None, **{'to':'c'}), dict(line, sortValue=2),
                 dict(line,id='bc',**{'from':'b','to':'c'})]
        def view(depth, limit, items):
            return query('a',depth,limit,n,items,e,d,audience='PUBLIC',collection_state='REVIEWED',evidence_state='FACT',
                         roster_issuer_refs={'a','b','c'})
        cut = view(2,2,edges)
        self.assertEqual(cut,view(2,2,list(reversed(edges))))
        self.assertEqual([x['id'] for x in cut['edges']],['ab'])
        self.assertEqual(cut['truncated'][line['kind']],2)
        self.assertEqual(set(cut['truncated']),set(KINDS))
        self.assertEqual(len(view(1,40,edges)['edges']),2)
        self.assertEqual(len(view(2,40,edges)['edges']),3)

    def test_only_confirmed_roster_issuers_bridge_to_depth_two(self):
        n, e, d, template = fixture()
        for key in ('manager', 'outside', 'unknown', 'child-m', 'child-o', 'child-u', 'child-b'):
            n[key] = dict(n['a'], id=key, issuerRef=key)
        n['manager']['kind'] = 'manager'
        n['unknown']['resolution'] = 'unresolved'
        def edge(a, b, value):
            return dict(template, id=a+'-'+b, sortValue=value, **{'from': a, 'to': b})
        direct = [edge('a', key, value) for key, value in
                  [('manager', 4), ('outside', 3), ('unknown', 2), ('b', 1)]]
        sides = [edge('manager','child-m',1), edge('outside','child-o',1),
                 edge('unknown','child-u',1), edge('b','child-b',1), edge('b','manager',2)]
        for audience in ('PRIVATE','PUBLIC'):
            def view(cap, depth=2, **options):
                return query('a',depth,cap,n,direct+sides,e,d,audience=audience,
                             collection_state='REVIEWED', evidence_state='FACT', **options)
            scope = {'roster_issuer_refs': {'a','manager','unknown','b'}}
            full = view(40, **scope)
            self.assertEqual({x['id'] for x in full['edges']},
                             {x['id'] for x in direct} | {'b-child-b','b-manager'})
            self.assertEqual(sum(full['truncated'].values()), 0)
            self.assertEqual(view(40),view(40,depth=1))
            # The manager at depth one is retained. The legitimate bridge b was capped;
            # its link back to that manager cannot resurrect b at depth two.
            cut = view(2, **scope)
            self.assertEqual([x['id'] for x in cut['edges']], ['a-manager'])
            self.assertEqual(sum(cut['truncated'].values()),5)

    def test_shared_document_count_and_requests(self):
        n,e,d,line = fixture()
        edge2 = dict(line,id='other',kind='competitor',linked=False)
        events = [dict(id='lookup',documentId='doc',kinds=[line['kind'],'competitor'],requests=0),
                  dict(id='retry-group',documentId='doc',kinds=[line['kind'],'competitor'],requests=2)]
        r = receipt(events,[line,edge2],n,e,d,population_version='synth',as_of='2026-09-02',window='2026Q2')
        self.assertEqual((len(r['kinds']),r['uniqueDocuments'],r['requests']), (5,1,2))
        self.assertEqual(r['kinds']['competitor']['unresolved'],1)
        self.assertEqual(r['kinds']['competitor']['publishAllowed'],0)
        self.assertEqual(r['kinds'][line['kind']]['publishAllowed'],1)
        self.assertEqual(r['kinds']['subsidiary']['documents'],0)

    def test_top_ten_managers_and_ambiguous_lineage(self):
        rows = [dict(cik=f'{i:010}',quarter='2026Q2',availableAt='2026-08-01T00:00:00Z',effective=True,
                     discretionaryUsd=100,complete=True,attributionVerified=True) for i in range(15)]
        rows[0]['attributionVerified'] = False
        rows[1]['availableAt'] = '2026-10-01T00:00:00Z'
        rows[2]['complete'] = False
        rows[-1]['discretionaryUsd'] = 1000
        args = ('2026Q2','2026-09-01T00:00:00Z')
        winners = select_managers(list(reversed(rows)),*args)
        self.assertEqual(winners,[rows[-1]['cik']] + [rows[i]['cik'] for i in range(3,12)])
        with self.assertRaises(ValueError):
            select_managers(rows + [rows[-1]],*args)
