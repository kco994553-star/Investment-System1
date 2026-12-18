"""News signals (GDELT DOC 2.0 + company IR feeds): rules, providers, public file, tool, workflow, JS == Python.

Synthetic transports only: GDELT, company IR sites and sec.gov are never contacted.
"""
from datetime import datetime, timedelta, timezone
import copy
import importlib
import io
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import urllib.error

import pytest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))

from investment_system.markets.us import US_LISTINGS
from investment_system.product import news_signals as ns
from investment_system.product import sec_disclosures as sd
from investment_system.providers import news_feeds as nf

NOW = datetime(2026, 10, 11, 22, 40, tzinfo=timezone.utc)
JS = ROOT / 'src/investment_system/product/web_assets/news-signals.js'
SEC_JS = ROOT / 'src/investment_system/product/web_assets/sec-disclosures.js'
NODE = shutil.which('node')


def at(text):
    return datetime.fromisoformat(text).replace(tzinfo=timezone.utc)


def acc(n, cik='0001045810'):
    return f'{cik}-26-{n:06d}'


MSFT_CIK = '0000789019'


def sec_payload():
    """Validated sec-disclosures.json: NVDA results 8-K with a generic EX-99.1 title, MSFT agreement 8-K with a specific one."""
    rows = {
        'nvda': [{'accession': acc(101), 'form': '8-K', 'filing_date': '2026-10-08', 'event_date': '2026-10-08',
                  'accepted_at': '2026-10-08T20:20:31+00:00', 'items': ['2.02', '9.01']}],
        'msft': [{'accession': acc(160, MSFT_CIK), 'form': '8-K', 'filing_date': '2026-10-09', 'event_date': '2026-10-09',
                  'accepted_at': '2026-10-09T13:00:00+00:00', 'items': ['1.01', '9.01']}],
    }
    exhibits = {
        acc(101): {'title': 'PRESS RELEASE, DATED OCTOBER 8, 2026',
                   'url': 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/q3pr.htm'},
        acc(160, MSFT_CIK): {'title': 'Microsoft and Contoso announce strategic cloud agreement',
                             'url': 'https://www.sec.gov/Archives/edgar/data/789019/000078901926000160/ex991.htm'},
    }
    collected = {cid: {'acquired_at': NOW - timedelta(minutes=20), 'rows': r} for cid, r in rows.items()}
    return sd.merge(None, collected, as_of=NOW - timedelta(minutes=10), exhibits=exhibits)


GDELT_ROWS = {
    'nvda': [
        ('Nvidia posts record quarterly revenue on AI demand', 'https://news.example.com/nvda-record', '2026-10-08T21:00:00'),
        ('Nvidia posts record quarterly revenue as AI demand surges', 'https://wire.example.org/nvda-revenue', '2026-10-09T02:00:00'),
        ('Nvidia posts record quarterly revenue on AI demand', 'https://copy.example.net/same-title', '2026-10-09T03:00:00'),
        ('Nvidia copy with tracking parameters', 'https://news.example.com/nvda-record?utm_source=feed#top', '2026-10-09T04:00:00'),
        ('Nvidia sued over chip patent in Delaware court', 'https://law.example.com/nvda-suit', '2026-10-10T09:15:00'),
        ('Nvidia posts record quarterly revenue on AI demand, again', 'https://late.example.com/nvda', '2026-10-11T22:00:00'),
        ('Nvidia old story outside the window', 'https://old.example.com/nvda', '2026-09-20T00:00:00'),
        ('Some unrelated headline', 'https://x.example.com/unrelated', '2026-10-10T00:00:00'),
        ('<b>Nvidia</b> markup title', 'https://x.example.com/markup', '2026-10-10T00:00:00'),
        ('Nvidia on an ftp link', 'ftp://x.example.com/file', '2026-10-10T00:00:00'),
    ],
    'googl': [('Google unveils new Pixel phone lineup', 'https://tech.example.com/pixel', '2026-10-10T15:00:00')],
    'amzn': [('Amazon rainforest deforestation hits record', 'https://env.example.com/amazon', '2026-10-10T15:00:00'),
             ('AWS launches new AI chips for Amazon cloud customers', 'https://tech.example.com/aws', '2026-10-10T16:00:00')],
    'rtx': [('Nvidia GeForce RTX 5090 review', 'https://games.example.com/rtx', '2026-10-10T15:00:00'),
            ('RTX wins Army missile contract', 'https://defense.example.com/rtx', '2026-10-10T15:30:00')],
    'intc': [('Intel officials warn of new threat', 'https://world.example.com/intel', '2026-10-10T15:00:00'),
             ('Intel to acquire AI chip startup', 'https://biz.example.com/intel', '2026-10-10T17:00:00')],
    'hanmi': [('Hanmi Semiconductor wins TC bonder order', 'https://kr.example.com/hanmi', '2026-10-10T01:00:00')],
}
IR_ROWS = {
    'nvda': [('NVIDIA Announces Financial Results for Third Quarter Fiscal 2027',
              'https://investor.nvidia.com/news/press-release-details/2026/q3/default.aspx', '2026-10-08T20:25:00'),
             ('NVIDIA unveils new robotics platform', 'https://nvidianews.nvidia.com/news/robotics', '2026-10-02T15:00:00'),
             ('Phishing copy on a foreign domain', 'https://nvidia.com.evil.example/x', '2026-10-05T15:00:00')],
    'msft': [('Microsoft and Contoso announce strategic cloud agreement',
              'https://news.microsoft.com/2026/10/09/contoso/', '2026-10-09T13:05:00'),
             ('Microsoft announces quarterly dividend', 'https://news.microsoft.com/2026/09/30/dividend/', '2026-09-30T20:00:00')],
}


def raw(rows):
    return [{'title': t, 'link': link, 'published_at': at(when)} for t, link, when in rows]


def collected():
    return {'GDELT': {cid: {'acquired_at': NOW - timedelta(minutes=5), 'rows': raw(r)} for cid, r in GDELT_ROWS.items()},
            'IR': {cid: {'acquired_at': NOW - timedelta(minutes=3), 'rows': raw(r)} for cid, r in IR_ROWS.items()}}


def payload(sec=True):
    counts = {}
    p = ns.merge(None, collected(), as_of=NOW, sec=sec_payload() if sec else None, counts=counts)
    return p, counts


# --- rules and tables -----------------------------------------------------------------------------

def test_tables_are_normalized_and_cover_target():
    assert set(ns.GDELT_COMPANIES) == set(US_LISTINGS) | {'tokyo_electron', 'hanmi'} and len(ns.GDELT_COMPANIES) == 19
    assert set(ns.IR_COMPANIES) == set(US_LISTINGS) and set(ns.IR_FEEDS) <= set(US_LISTINGS)
    assert len(ns.GDELT_COMPANIES) <= nf.GDELT_REQUEST_BUDGET and len(ns.IR_FEEDS) <= nf.IR_REQUEST_BUDGET
    assert nf.GDELT_MIN_INTERVAL >= 5
    for cid, rule in ns.MATCH.items():
        for phrase in rule['names'] + rule['exclude']:
            assert ' '.join(ns.tokens(phrase)) == phrase, (cid, phrase)
        assert all(re.fullmatch(r'[A-Za-z]{2,10}', s) for s in rule['symbols'])
        assert rule['names'] or rule['symbols']
        assert 'sourcelang' not in rule['query']
        assert nf.gdelt_url(cid).startswith('https://api.gdeltproject.org/api/v2/doc/doc?query=')
        assert 'mode=artlist&format=json&maxrecords=75&timespan=7d' in nf.gdelt_url(cid)
    for cid, feed in ns.IR_FEEDS.items():
        assert feed['status'] == 'UNVERIFIED_URL' and feed['url'].startswith('https://')
        host = feed['url'].split('/')[2]
        assert any(host == d or host.endswith('.' + d) for d in feed['domains']), cid


@pytest.mark.parametrize('cid,title,expected', [
    ('googl', 'Alphabet shares rise', True), ('googl', 'Google unveils Pixel', True), ('googl', 'GOOGL climbs', True),
    ('googl', 'alphabet soup recipe', False), ('googl', 'Googleplex tour', False),
    ('amd', 'AMD launches new GPU', True), ('amd', 'amd in lowercase is not a ticker', False),
    ('amd', 'AMD drug slows macular degeneration', False), ('amd', 'Advanced Micro Devices beats', True),
    ('amzn', 'Amazon rainforest fires spread', False), ('amzn', 'Amazon to hire 100,000', True), ('amzn', 'AWS outage', True),
    ('rtx', 'RTX wins Army contract', True), ('rtx', 'Nvidia RTX 5090 tested', False), ('rtx', 'Pratt & Whitney engine order', True),
    ('intc', 'Intel cuts jobs', True), ('intc', 'US intel officials say', False), ('intc', 'intel report on Russia', False),
    ('etn', 'Eaton Vance fund closes', False), ('etn', 'Eaton fire victims sue utility', False), ('etn', 'Eaton raises outlook', True),
    ('stry', 'Stryker brigade deploys', False), ('stry', 'Stryker recalls hip implant', True),
    ('rok', 'Rockwell Automation Q4 results', True), ('rok', 'ROK military drill', False),
    ('klac', 'KLA beats estimates', True), ('klac', 'kla in lowercase', False),
    ('hanmi', 'Hanmi Semiconductor order', True), ('hanmi', 'Hanmi Financial bank results', False),
    ('tokyo_electron', 'Tokyo Electron raises forecast', True), ('nvda', "NVIDIA's new chip", True),
])
def test_relevance_rule_v0(cid, title, expected):
    assert ns.relevant(cid, title) is expected


@pytest.mark.parametrize('title,expected', [
    ('Nvidia sued over patent', 'LEGAL'), ('EU antitrust probe into Google', 'LEGAL'),
    ('Microsoft to acquire gaming studio', 'MA'), ('Intel takes stake in startup', 'MA'),
    ('Broadcom quarterly revenue beats estimates', 'EARNINGS'), ('Qualcomm raises dividend', 'EARNINGS'),
    ('Google unveils Pixel', 'PRODUCT'), ('AWS launches chips', 'PRODUCT'),
    ('Microsoft CEO speaks at conference', 'OTHER'), ('Court blocks Amazon acquisition', 'LEGAL'),
])
def test_classification_v0(title, expected):
    assert ns.classify(title) == expected


@pytest.mark.parametrize('link,expected', [
    ('HTTPS://News.Example.COM/a/b?id=1&utm_source=x#frag', 'https://news.example.com/a/b?id=1'),
    ('http://example.com', 'http://example.com'), ('https://user:pass' + chr(64) + 'example.com/', None), ('ftp://example.com/x', None),
    ('javascript:alert(1)', None), ('https://example.com/a b', None), ('https://exämple.com/', None),
    ('https://example.com:8443/x', 'https://example.com:8443/x'), ('https://localhost/x', None),
])
def test_canonical_link(link, expected):
    assert ns.canonical_link(link) == expected


# --- providers -------------------------------------------------------------------------------------

def gdelt_body(rows):
    return json.dumps({'articles': [{'url': link, 'url_mobile': '', 'title': title, 'seendate': at(when).strftime('%Y%m%dT%H%M%SZ'),
                                     'socialimage': 'https://img.example.com/x.jpg', 'domain': 'example.com',
                                     'language': 'English', 'sourcecountry': 'United States'}
                                    for title, link, when in rows]}).encode()


def rss_body(rows):
    items = ''.join(f'<item><title><![CDATA[{t}]]></title><link>{link}</link>'
                    f'<pubDate>{at(when).strftime("%a, %d %b %Y %H:%M:%S +0000")}</pubDate>'
                    f'<description>Body text that must never be stored</description></item>' for t, link, when in rows)
    return f'<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>x</title>{items}</channel></rss>'.encode()


def test_parse_gdelt_reads_title_link_time_only():
    rows = nf.parse_gdelt(gdelt_body([('A &amp; B Nvidia', 'https://e.example.com/x', '2026-10-10T01:02:03')]))
    assert rows == [{'title': 'A & B Nvidia', 'link': 'https://e.example.com/x', 'published_at': at('2026-10-10T01:02:03')}]
    assert nf.parse_gdelt(b'') == [] and nf.parse_gdelt(b'{}') == []
    for body, code in ((b'Please limit requests to one every 5 seconds', 'GDELT_RATE_LIMITED'),
                       (b'Your search contained a phrase that was too short', 'GDELT_RESPONSE_INVALID'),
                       (b'[1,2]', 'GDELT_RESPONSE_INVALID'), (b'\xff', 'GDELT_RESPONSE_INVALID'),
                       (b'{"articles":{}}', 'GDELT_RESPONSE_INVALID')):
        with pytest.raises(ValueError, match=code):
            nf.parse_gdelt(body)
    bad_date = json.loads(gdelt_body([('Nvidia', 'https://e.example.com/x', '2026-10-10T01:02:03')]))
    bad_date['articles'][0]['seendate'] = '2026-10-10'
    assert nf.parse_gdelt(json.dumps(bad_date).encode())[0]['published_at'] is None


def test_parse_feed_rss_atom_and_unsafe_xml():
    rows = nf.parse_feed(rss_body(IR_ROWS['msft']))
    assert [r['title'] for r in rows] == [t for t, _, _ in IR_ROWS['msft']]
    assert rows[0]['published_at'] == at('2026-10-09T13:05:00') and set(rows[0]) == {'title', 'link', 'published_at'}
    atom = (b'<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>x</title><entry><title>Atom release</title>'
            b'<link rel="enclosure" href="https://e.example.com/img.png"/><link href="https://ir.amd.com/news/1"/>'
            b'<updated>2026-10-10T12:00:00Z</updated><content>never stored</content></entry></feed>')
    assert nf.parse_feed(atom) == [{'title': 'Atom release', 'link': 'https://ir.amd.com/news/1', 'published_at': at('2026-10-10T12:00:00')}]
    for body in (b'<!DOCTYPE rss [<!ENTITY x "y">]><rss><channel><item><title>&x;</title></item></channel></rss>',
                 b'<?xml version="1.0"?><!doctype rss SYSTEM "http://e.example.com/x.dtd"><rss/>',
                 b'<rss><channel><item><title>&undefined;</title></item></channel></rss>',
                 b'<html><body>not a feed</body></html>', b'<rss>', b'x' * (nf.MAX_BODY_BYTES + 1), b'<rss version="2.0"/>'):
        with pytest.raises(ValueError, match='IR_FEED_INVALID'):
            nf.parse_feed(body)


class Clock:
    def __init__(self):
        self.t, self.sleeps = 0.0, []

    def sleep(self, seconds):
        self.sleeps.append(seconds)
        self.t += seconds

    def time(self):
        return self.t


class Transport:
    """URL -> NewsResponse; records calls (URL and headers)."""

    def __init__(self, routes):
        self.routes, self.calls = routes, []

    def __call__(self, url, *, headers, timeout, max_body_bytes):
        self.calls.append((url, dict(headers)))
        found = self.routes.get(url)
        if callable(found):
            found = found()
        if isinstance(found, Exception):
            raise found
        if found is None:
            return nf.NewsResponse(404, b'', url)
        status, body = found if isinstance(found, tuple) else (200, found)
        return nf.NewsResponse(status, body, url)


def client(transport, clock, *, interval=nf.GDELT_MIN_INTERVAL, budget=nf.GDELT_REQUEST_BUDGET):
    return nf.PacedClient(min_interval=interval, budget=budget, transport=transport, sleep=clock.sleep, monotonic=clock.time,
                          now=lambda: NOW)


def test_paced_client_interval_budget_retry_and_fixed_urls():
    urls = [nf.gdelt_url(c) for c in ('nvda', 'amd', 'msft')]
    clock = Clock()
    transport = Transport({urls[0]: b'{}', urls[1]: iter([(429, b''), (200, b'{}')]).__next__, urls[2]: (500, b'')})
    c = client(transport, clock)
    assert c.get(urls[0], accept='application/json') == (b'{}', NOW)
    assert c.get(urls[1], accept='application/json')[0] == b'{}'
    with pytest.raises(nf.NewsFetchError, match='HTTP_500'):
        c.get(urls[2], accept='application/json')
    assert c.used == 5
    starts = []
    clock2 = Clock()

    def stamp(url, **kw):
        starts.append(clock2.t)
        return nf.NewsResponse(200, b'{}', url)
    c2 = client(stamp, clock2)
    for url in urls:
        c2.get(url, accept='application/json')
    assert all(b - a >= nf.GDELT_MIN_INTERVAL for a, b in zip(starts, starts[1:]))
    assert transport.calls[0][1]['User-Agent'] == nf.USER_AGENT
    with pytest.raises(nf.NewsFetchError, match='URL_NOT_ALLOWED'):
        c.get('https://example.com/', accept='x')
    small = client(Transport({urls[0]: b'{}'}), Clock(), budget=1)
    small.get(urls[0], accept='x')
    with pytest.raises(nf.NewsFetchError, match='BUDGET_EXHAUSTED'):
        small.get(urls[0], accept='x')
    moved = client(lambda url, **kw: nf.NewsResponse(200, b'{}', url + 'x'), Clock())
    with pytest.raises(nf.NewsFetchError, match='RESPONSE_INVALID'):
        moved.get(urls[0], accept='x')
    redirect = client(lambda url, **kw: (_ for _ in ()).throw(nf.NewsFetchError('REDIRECT_REJECTED')), Clock())
    with pytest.raises(nf.NewsFetchError, match='REDIRECT_REJECTED'):
        redirect.get(urls[0], accept='x')
    with pytest.raises(nf.NewsFetchError, match='URL_NOT_ALLOWED'):
        nf.default_transport('https://evil.example.com/', headers={}, timeout=5, max_body_bytes=10)


# --- public payload --------------------------------------------------------------------------------

def by_link(p):
    return {i['link']: i for i in p['items']}


def test_merge_relevance_dedupe_grouping_and_8k_relation():
    p, counts = payload()
    items = by_link(p)
    assert p['state'] == 'LIVE' and p['channel'] == 'NEWS' and p['score_effect'] == 'NONE'
    assert p['attribution']['GDELT']['url'] == 'https://www.gdeltproject.org/'
    assert all(set(i) == set(ns.ITEM_KEYS) for i in p['items'])
    record, repeat = items['https://news.example.com/nvda-record'], items['https://wire.example.org/nvda-revenue']
    assert record['occurrence'] == 'NEW' and repeat['occurrence'] == 'REPEAT' and repeat['group_id'] == record['group_id']
    assert record['group_id'] == 'news:nvda:20261008T210000Z:0' and record['classification'] == 'EARNINGS'
    # more than 72h after the group's first item: a new group even though the title is similar
    assert items['https://late.example.com/nvda']['occurrence'] == 'NEW'
    assert items['https://law.example.com/nvda-suit']['classification'] == 'LEGAL'
    assert 'https://copy.example.net/same-title' not in items and counts['duplicates'] == 2
    assert not any('utm_' in link or '#' in link for link in items)
    assert counts['irrelevant'] == 4 and counts['out_of_window'] == 1 and counts['invalid'] == 2 and counts['foreign_link'] == 1
    assert {i['company_id'] for i in p['items'] if i['source'] == 'GDELT'} == {'nvda', 'googl', 'amzn', 'rtx', 'intc', 'hanmi'}
    # IR: rule B (generic EX-99.1 title, RESULTS 8-K, EARNINGS release, within 24h) and rule A (similar titles)
    nv = items['https://investor.nvidia.com/news/press-release-details/2026/q3/default.aspx']
    assert (nv['relation'], nv['related_8k_accession'], nv['group_id'], nv['occurrence']) == (
        'RELATED_TO_8K', acc(101), 'nvda:' + acc(101), 'REPEAT')
    ms = items['https://news.microsoft.com/2026/10/09/contoso/']
    assert ms['relation'] == 'RELATED_TO_8K' and ms['related_8k_accession'] == acc(160, MSFT_CIK)
    dividend = items['https://news.microsoft.com/2026/09/30/dividend/']
    assert dividend['relation'] == 'NONE' and dividend['related_8k_accession'] is None and dividend['occurrence'] == 'NEW'
    assert p['sources']['IR']['nvda']['feed_status'] == 'UNVERIFIED_URL'
    assert p['sources']['IR']['googl'] == {'state': 'NOT_AVAILABLE', 'acquired_at': None, 'reason_code': 'NO_OFFICIAL_FEED_KNOWN',
                                           'feed_status': 'NOT_AVAILABLE', 'last_result': None, 'last_result_code': None}
    # asml was not in this run's collection (and no failure was given): NOT_RUN / NOT_COLLECTED, never success
    assert p['sources']['GDELT']['asml'] == {'state': 'NOT_AVAILABLE', 'acquired_at': None, 'reason_code': 'NOT_COLLECTED',
                                             'last_result': 'NOT_RUN', 'last_result_code': 'NOT_COLLECTED'}
    body = ns.encode(p).decode()
    for forbidden in ('never be stored', 'socialimage', 'img.example.com', 'price', 'description'):
        assert forbidden not in body
    assert len(ns.encode(p)) < 20_000
    # without the SEC file the releases stay plain news (no relation guessed)
    q, _ = payload(sec=False)
    assert all(i['relation'] == 'NONE' for i in q['items'])


def test_related_8k_rules_need_time_window_and_single_generic_candidate():
    sec = sec_payload()
    item = {'company_id': 'nvda', 'source': 'IR', 'title': 'NVIDIA Announces Financial Results for Third Quarter Fiscal 2027',
            'link': 'https://investor.nvidia.com/x', 'published_at': '2026-10-09T21:00:00+00:00', 'classification': 'EARNINGS'}
    assert ns.related_8k(item, sec['events']) is None  # more than 24h later
    item['published_at'] = '2026-10-08T10:00:00+00:00'
    assert ns.related_8k(item, sec['events']) == (acc(101), 'nvda:' + acc(101))
    assert ns.related_8k(dict(item, classification='PRODUCT'), sec['events']) is None
    twin = copy.deepcopy(sec['events'][-1] if sec['events'][-1]['company_id'] == 'nvda' else sec['events'][0])
    twin.update(accession=acc(102), group_id='nvda:' + acc(102))
    assert ns.related_8k(item, sec['events'] + [twin]) is None  # ambiguous generic match
    assert ns.generic_exhibit_title('nvda', 'Press release issued by NVIDIA Corporation on October 8, 2026')
    assert not ns.generic_exhibit_title('msft', 'Microsoft and Contoso announce strategic cloud agreement')


def test_rolling_window_carry_forward_caps_and_preserve():
    p, _ = payload()
    later = NOW + timedelta(days=3)
    # GDELT nvda collected again (one new row), everything else not collected: carried with old acquisition times
    again = {'GDELT': {'nvda': {'acquired_at': later, 'rows': raw([('Nvidia opens new Taiwan office', 'https://n.example.com/tw',
                                                                    '2026-10-14T10:00:00')])}}}
    q = ns.merge(p, again, as_of=later)
    assert q['sources']['GDELT']['nvda']['state'] == 'LIVE' and q['sources']['GDELT']['googl']['state'] == 'STALE'
    assert q['state'] == 'LIVE' and 'https://n.example.com/tw' in by_link(q)
    assert by_link(q)['https://news.microsoft.com/2026/10/09/contoso/']['relation'] == 'RELATED_TO_8K'  # kept without SEC file
    cutoff = later - timedelta(days=ns.WINDOW_DAYS)
    assert len(q['items']) == sum(datetime.fromisoformat(i['published_at']) >= cutoff for i in p['items']) + 1
    assert 'https://news.microsoft.com/2026/09/30/dividend/' not in by_link(q)  # left the 14-day window
    # 14-day window
    r = ns.merge(q, {}, as_of=NOW + timedelta(days=20))
    assert all(datetime.fromisoformat(i['published_at']) >= NOW + timedelta(days=6) for i in r['items'])
    assert r['state'] == 'STALE' and r['reason_codes'] == ['STALE_INPUT']
    many = {'GDELT': {'nvda': {'acquired_at': NOW, 'rows': raw([(f'Nvidia topic {n} alpha{n} beta{n}', f'https://m.example.com/{n}',
                                                                 (NOW - timedelta(hours=n + 1)).replace(tzinfo=None).isoformat())
                                                                for n in range(60)])}}}
    capped = ns.merge(None, many, as_of=NOW)
    assert len(capped['items']) == ns.PER_COMPANY_MAX['GDELT']
    assert ns.merge(None, {}, as_of=NOW)['state'] == 'NOT_AVAILABLE'


def bad_payloads():
    def first(source):
        return lambda p: next(i for i in p['items'] if i['source'] == source)
    g, r = first('GDELT'), first('IR')
    related = lambda p: next(i for i in p['items'] if i['relation'] == 'RELATED_TO_8K')
    return [
        lambda p: g(p).update(body='article text'), lambda p: g(p).update(price=1), lambda p: p.update(score_effect='Q'),
        lambda p: p['items'].reverse(), lambda p: g(p).update(title='Unrelated headline'), lambda p: g(p).update(title='<b>Nvidia</b>'),
        lambda p: g(p).update(link='javascript:alert(1)'), lambda p: r(p).update(link='https://evil.example.com/x'),
        lambda p: g(p).update(classification='OTHER'), lambda p: g(p).update(occurrence='REPEAT'),
        lambda p: related(p).update(related_8k_accession=None), lambda p: g(p).update(relation='RELATED_TO_8K'),
        lambda p: g(p).update(published_at='2026-09-01T00:00:00+00:00'), lambda p: g(p).update(published_at='2026-10-11T23:59:00+00:00'),
        lambda p: p['attribution']['GDELT'].update(url='https://example.com/'), lambda p: p.update(channel='DISCLOSURE'),
        lambda p: p['sources']['IR']['googl'].update(feed_status='VERIFIED'), lambda p: p['sources']['GDELT'].pop('asml'),
        lambda p: p['sources']['GDELT']['nvda'].update(state='STALE'), lambda p: p['items'].append(dict(p['items'][0])),
        lambda p: p.update(state='STALE'), lambda p: p['items'][0].update(group_id='news:x'),
        # schema 2 refresh outcome: forged success, missing failure reason, inconsistent summaries
        lambda p: p['refresh'].update(result='UPDATED'), lambda p: p.update(reason_codes=[]),
        lambda p: p['sources']['GDELT']['asml'].update(last_result='NO_NEW_ITEMS', last_result_code=None),
        lambda p: p['sources']['GDELT']['nvda'].update(last_result_code='HTTP_429'),
        lambda p: p['sources']['GDELT']['asml'].update(last_result='FAILED', last_result_code='bad code'),
        lambda p: p['sources']['IR']['googl'].update(last_result='FAILED', last_result_code='HTTP_FAILED'),
        lambda p: p['refresh']['sources']['GDELT'].update(new_items=-1), lambda p: p['refresh']['sources']['IR'].update(new_items=0),
        lambda p: p['refresh']['sources']['GDELT'].update(last_success_at=None),
        lambda p: p['refresh']['sources']['GDELT'].update(items_carried_from='2026-10-11T22:00:00+00:00'),
        lambda p: p['refresh']['sources']['GDELT']['companies'].update(failed=1),
        lambda p: p['refresh'].update(attempted_at='2026-10-11T22:00:00+00:00'), lambda p: p.pop('refresh'),
        lambda p: p.update(schema_version=3),
    ]


def as_v1(p):
    """The same payload as published before schema 2 (no run results, no refresh, base reason codes)."""
    q = copy.deepcopy(p)
    q['schema_version'] = 1
    q.pop('refresh')
    q['reason_codes'] = [] if q['state'] == 'LIVE' else ['STALE_INPUT'] if q['state'] == 'STALE' else ['NO_ELIGIBLE_INPUT']
    for entries in q['sources'].values():
        for entry in entries.values():
            entry.pop('last_result')
            entry.pop('last_result_code')
    return q


@pytest.mark.parametrize('mutate', bad_payloads())
def test_validator_fails_closed(mutate):
    p, _ = payload()
    mutate(p)
    with pytest.raises(ValueError, match='NEWS_SIGNALS_INVALID'):
        ns.require_news_signals(p)


def test_schema_1_copies_stay_readable_and_are_carried_into_schema_2():
    p, _ = payload()
    v1 = ns.require_news_signals(as_v1(p))
    assert v1['schema_version'] == 1 and 'refresh' not in v1
    bad = as_v1(p)
    bad['refresh'] = None
    with pytest.raises(ValueError):
        ns.require_news_signals(bad)
    later = NOW + timedelta(hours=1)
    q = ns.merge(v1, {}, as_of=later, failures={('GDELT', ns.GDELT_COMPANIES[0]): ('FAILED', 'HTTP_429')})
    assert q['schema_version'] == ns.SCHEMA_VERSION == 2 and {i['link'] for i in q['items']} == {i['link'] for i in p['items']}


# --- refresh outcome (schema 2) --------------------------------------------------------------------

def test_company_results_updated_no_new_items_failed_not_run_and_carried_items():
    p, _ = payload()
    later = NOW + timedelta(hours=20)
    run = {'GDELT': {'nvda': {'acquired_at': later - timedelta(minutes=5),
                              'rows': raw([('Nvidia opens new Taiwan office', 'https://n.example.com/tw', '2026-10-12T10:00:00')])},
                     'googl': {'acquired_at': later - timedelta(minutes=4), 'rows': raw(GDELT_ROWS['googl'])}},  # nothing new
           'IR': {'msft': {'acquired_at': later - timedelta(minutes=3), 'rows': []}}}  # answered, empty feed
    failures = {('GDELT', 'amd'): ('FAILED', 'HTTP_429')}
    failures.update({('GDELT', cid): ('NOT_RUN', 'HTTP_429') for cid in ns.GDELT_COMPANIES if cid not in ('amd', 'nvda', 'googl')})
    failures.update({('IR', cid): ('FAILED', 'REDIRECT_REJECTED' if cid == 'amzn' else 'HTTP_FAILED') for cid in ns.IR_FEEDS if cid != 'msft'})
    q = ns.merge(p, run, as_of=later, failures=failures)
    g, ir = q['sources']['GDELT'], q['sources']['IR']
    assert (g['nvda']['last_result'], g['nvda']['last_result_code']) == ('UPDATED', None)
    assert (g['googl']['last_result'], g['googl']['last_result_code']) == ('NO_NEW_ITEMS', None)
    assert (g['amd']['last_result'], g['amd']['last_result_code']) == ('FAILED', 'HTTP_429')
    assert (g['intc']['last_result'], g['intc']['last_result_code']) == ('NOT_RUN', 'HTTP_429')
    # failed / not run companies keep their previous rows and acquisition time; nothing is restamped as a success
    assert g['intc']['acquired_at'] == p['sources']['GDELT']['intc']['acquired_at'] and g['intc']['state'] == 'LIVE'
    assert g['asml']['acquired_at'] is None and g['asml']['last_result'] == 'NOT_RUN'
    assert {i['link'] for i in p['items']} <= {i['link'] for i in q['items']}
    assert (ir['msft']['last_result'], ir['nvda']['last_result'], ir['amzn']['last_result_code']) == ('NO_NEW_ITEMS', 'FAILED', 'REDIRECT_REJECTED')
    assert ir['googl']['last_result'] is None  # no listed feed
    gs, irs = q['refresh']['sources']['GDELT'], q['refresh']['sources']['IR']
    assert gs == {'last_attempt_at': ns.instant(later), 'last_success_at': ns.instant(later - timedelta(minutes=4)),
                  'last_result': 'PARTIAL_FAILED', 'last_result_code': 'HTTP_429',
                  'items_carried_from': p['sources']['GDELT']['intc']['acquired_at'],
                  'companies': {'succeeded': 2, 'failed': 1, 'not_run': 16}, 'new_items': 1}
    assert irs['last_result'] == 'PARTIAL_FAILED' and irs['last_result_code'] == 'HTTP_FAILED'  # first listed failure (amd)
    assert irs['companies'] == {'succeeded': 1, 'failed': 9, 'not_run': 0} and irs['new_items'] == 0
    assert irs['items_carried_from'] == p['sources']['IR']['nvda']['acquired_at']
    assert q['state'] == 'LIVE' and q['refresh']['result'] == 'PARTIAL_FAILED' and q['reason_codes'] == ['REFRESH_PARTIAL_FAILED']


def test_all_sources_failed_keeps_items_and_never_reads_as_a_plain_live_refresh():
    p, _ = payload()
    later = NOW + timedelta(hours=20)
    failures = {('GDELT', ns.GDELT_COMPANIES[0]): ('FAILED', 'HTTP_429')}
    failures.update({('GDELT', cid): ('NOT_RUN', 'HTTP_429') for cid in ns.GDELT_COMPANIES[1:]})
    failures.update({('IR', cid): ('FAILED', 'HTTP_FAILED') for cid in ns.IR_FEEDS})
    q = ns.merge(p, {}, as_of=later, failures=failures)
    assert [i['link'] for i in q['items']] == [i['link'] for i in p['items']]  # every previous item kept
    assert q['state'] == 'LIVE' and q['reason_codes'] == ['REFRESH_FAILED'] and q['refresh']['result'] == 'FAILED'
    g = q['refresh']['sources']['GDELT']
    assert (g['last_result'], g['last_result_code'], g['new_items']) == ('FAILED', 'HTTP_429', 0)
    assert g['last_success_at'] == max(c['acquired_at'] for c in p['sources']['GDELT'].values() if c['acquired_at'])
    assert g['last_attempt_at'] == ns.instant(later) and g['companies'] == {'succeeded': 0, 'failed': 1, 'not_run': 18}
    # past 48h without a success: STALE as before, and the failed refresh is still named
    r = ns.merge(q, {}, as_of=NOW + timedelta(days=3), failures=failures)
    assert r['state'] == 'STALE' and r['reason_codes'] == ['STALE_INPUT', 'REFRESH_FAILED']
    # a build copy (no run) has no refresh record
    assert ns.merge(None, {}, as_of=NOW)['refresh'] is None and ns.merge(p, {}, as_of=later)['refresh'] is None


def test_no_new_items_and_request_failure_are_different_results():
    p, _ = payload()
    later = NOW + timedelta(hours=20)
    quiet = ns.merge(p, {'GDELT': {cid: {'acquired_at': later, 'rows': []} for cid in ns.GDELT_COMPANIES},
                         'IR': {cid: {'acquired_at': later, 'rows': []} for cid in ns.IR_FEEDS}}, as_of=later, failures={})
    assert quiet['refresh']['result'] == 'NO_NEW_ITEMS' and quiet['reason_codes'] == []
    assert all(c['last_result'] == 'NO_NEW_ITEMS' for c in quiet['sources']['GDELT'].values())
    assert all(s['new_items'] == 0 and s['last_success_at'] == ns.instant(later) and s['items_carried_from'] is None
               for s in quiet['refresh']['sources'].values())
    failed = ns.merge(p, {}, as_of=later, failures={(s, cid): ('FAILED', 'HTTP_FAILED') for s in ns.SOURCES
                                                   for cid in (ns.GDELT_COMPANIES if s == 'GDELT' else ns.IR_FEEDS)})
    assert failed['refresh']['result'] == 'FAILED' and failed['reason_codes'] == ['REFRESH_FAILED']
    assert all(s['last_success_at'] != ns.instant(later) for s in failed['refresh']['sources'].values())


def test_verified_feed_status_stays_valid():
    p, _ = payload()
    p['sources']['IR']['nvda']['feed_status'] = 'VERIFIED'
    ns.require_news_signals(p)


def test_guard_accepts_valid_and_rejects_invalid(tmp_path):
    guard = importlib.import_module('pages_artifact_guard')
    from build_pages_cockpit import build_public_cockpit
    site = tmp_path / 'site'
    build_public_cockpit(site)
    assert json.loads((site / ns.FILENAME).read_text())['state'] == 'NOT_AVAILABLE'
    assert ns.FILENAME in guard.ALLOWED_NAMES and 'news-signals.js' in guard.APPROVED_SHA256
    p, _ = payload()
    (site / ns.FILENAME).write_bytes(ns.encode(p))
    assert guard.scan_artifact(site)['pages_artifact_guard'] == 'PASS'
    p['items'][0]['price'] = 1
    (site / ns.FILENAME).write_bytes(ns.encode(p))
    receipt = guard.scan_artifact(site)
    assert receipt['violations'].get('sensitive_json_fields') and receipt['violations'].get('news_signals_boundary')


# --- tool -------------------------------------------------------------------------------------------

def opener(status=404, body=None, exc=None):
    def open_(request, timeout):
        if exc is not None:
            raise exc
        if status != 200:
            raise urllib.error.HTTPError(request.full_url, status, 'x', {}, None)

        class R(io.BytesIO):
            def __init__(self):
                super().__init__(body)
                self.status = 200

            def geturl(self):
                return request.full_url
        return R()
    return open_


def routes(gdelt=None, ir=None):
    gdelt = GDELT_ROWS if gdelt is None else gdelt
    ir = IR_ROWS if ir is None else ir
    out = {nf.gdelt_url(cid): gdelt_body(gdelt.get(cid, [])) for cid in ns.GDELT_COMPANIES}
    out.update({ns.IR_FEEDS[cid]['url']: rss_body(ir.get(cid, [])) for cid in ns.IR_FEEDS})
    return out


def run_tool(tmp_path, capsys, *, previous=opener(), transport=None, live=True, preserve=False, sec=True):
    t = importlib.import_module('news_signals')
    if sec:
        (tmp_path / sd.FILENAME).write_bytes(sd.encode(sec_payload()))
    transport = transport or Transport(routes())
    clock = Clock()
    kwargs = {'transport': transport, 'sleep': clock.sleep, 'monotonic': clock.time, 'now': lambda: NOW}
    code = t.run(tmp_path, live=live, preserve_only=preserve, now=lambda: NOW, gdelt_kwargs=kwargs, ir_kwargs=kwargs, gdelt_start=0,
                 open_previous=previous)
    return code, capsys.readouterr().out, transport, clock


def test_tool_live_writes_validated_file_and_prints_codes_only(tmp_path, capsys):
    code, out, transport, clock = run_tool(tmp_path, capsys)
    assert code == 0
    p = ns.require_news_signals(json.loads((tmp_path / ns.FILENAME).read_text()))
    assert p['state'] == 'LIVE' and sum(i['relation'] == 'RELATED_TO_8K' for i in p['items']) == 2
    assert 'NEWS_SIGNALS gdelt_companies=19 gdelt_collected=19 gdelt_requests=19 gdelt_budget=40 ir_feeds=10 ir_collected=10' in out
    assert 'sec_reference=AVAILABLE' in out and 'related_8k=2' in out
    gdelt_calls = [u for u, _ in transport.calls if u.startswith(nf.GDELT_API)]
    assert len(gdelt_calls) == 19 <= nf.GDELT_REQUEST_BUDGET
    assert min(clock.sleeps) > 0 and sum(s >= nf.GDELT_MIN_INTERVAL - 1e-9 for s in clock.sleeps) >= 18
    for secret in ('Nvidia', 'nvda', 'NVDA', 'example.com', 'gdeltproject', 'microsoft', 'record'):
        assert secret not in out


def test_tool_failures_never_block_and_previous_paths(tmp_path, capsys):
    # network failure reading the previous copy (owner 2026-11-22, the #613 rule): a fresh collection whose reset is
    # recorded in the file and the log, exit 0 (SEC deploy continues); never the silent empty placeholder
    code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(exc=urllib.error.URLError('down')))
    assert code == 0 and 'NEWS_SIGNALS PREVIOUS_FETCH_FAILED\n' in out
    assert 'NEWS_SIGNALS HISTORY_RESET reason=PREVIOUS_UNAVAILABLE resets=1 previous_as_of=-' in out
    assert '::warning title=News signals history reset::reason=PREVIOUS_UNAVAILABLE, resets so far=1' in out
    fresh = ns.require_news_signals(json.loads((tmp_path / ns.FILENAME).read_text()))
    assert fresh['resets'] == [{'at': ns.instant(NOW), 'reason': 'PREVIOUS_UNAVAILABLE', 'previous_as_of': None}]
    # invalid previous copy: discarded, fresh collection proceeds, reset recorded
    code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(200, b'{"kind":"NEWS_SIGNALS"}'))
    assert code == 0 and 'PREVIOUS_DISCARDED' in out and 'HISTORY_RESET reason=PREVIOUS_DISCARDED resets=1' in out
    # the empty build placeholder as the live copy: not carried, recorded with its as_of
    placeholder = ns.encode(ns.merge(None, {}, as_of=NOW - timedelta(hours=5)))
    code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(200, placeholder))
    assert code == 0 and 'HISTORY_RESET reason=PREVIOUS_PLACEHOLDER resets=1' in out
    assert json.loads((tmp_path / ns.FILENAME).read_text())['resets'][0]['previous_as_of'] == ns.instant(NOW - timedelta(hours=5))
    # a discarded copy keeps its own valid reset log; the new entry is appended
    broken = json.loads((tmp_path / ns.FILENAME).read_text())
    broken['items'] = 'x'
    code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(200, json.dumps(broken).encode()))
    assert code == 0 and 'HISTORY_RESET reason=PREVIOUS_DISCARDED resets=2' in out
    assert [r['reason'] for r in json.loads((tmp_path / ns.FILENAME).read_text())['resets']] == [
        'PREVIOUS_PLACEHOLDER', 'PREVIOUS_DISCARDED']
    # the file cannot be built: the live copy is carried byte for byte over the placeholder
    first = json.loads((tmp_path / ns.FILENAME).read_text())
    del first['resets']  # a copy that never reset has the earlier shape
    previous = ns.encode(ns.require_news_signals(first))
    t = importlib.import_module('news_signals')
    t.emit_empty(tmp_path, now=lambda: NOW)
    real_merge = ns.merge
    try:
        ns.merge = lambda *a, **k: (_ for _ in ()).throw(RuntimeError('synthetic'))
        code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(200, previous))
    finally:
        ns.merge = real_merge
    assert code == 1 and 'OUTPUT_FAILED nothing_written' in out and 'PREVIOUS_CARRIED' in out
    assert (tmp_path / ns.FILENAME).read_bytes() == previous
    # a carried run that does not reset writes no `resets` key
    code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(200, previous))
    assert code == 0 and 'HISTORY_RESET' not in out and 'resets' not in json.loads((tmp_path / ns.FILENAME).read_text())
    # Owner 12/4 retest: one rate-limited company does not stop GDELT; the next company is still requested
    single = routes()
    single[nf.gdelt_url(ns.GDELT_COMPANIES[1])] = b'Please limit requests to one every 5 seconds or contact us'
    transport = Transport(single)
    code, out, transport, _ = run_tool(tmp_path, capsys, previous=opener(200, previous), transport=transport)
    assert code == 0 and 'NEWS_SIGNALS_FAILURE source=GDELT company_index=2 code=GDELT_RATE_LIMITED' in out
    assert 'NOT_RUN_GDELT_RATE_LIMITED' not in out
    assert len([u for u, _ in transport.calls if u.startswith(nf.GDELT_API)]) == len(ns.GDELT_COMPANIES)
    # GDELT rate limit on GDELT_STOP_AFTER companies in a row: the rest are not requested and keep previous rows; IR still runs
    limited = routes()
    for cid in ns.GDELT_COMPANIES[1:1 + nf.GDELT_STOP_AFTER]:
        limited[nf.gdelt_url(cid)] = b'Please limit requests to one every 5 seconds or contact us'
    transport = Transport(limited)
    code, out, transport, _ = run_tool(tmp_path, capsys, previous=opener(200, previous), transport=transport)
    assert code == 0 and 'NEWS_SIGNALS_FAILURE source=GDELT company_index=2 code=GDELT_RATE_LIMITED' in out
    assert 'NEWS_SIGNALS_FAILURE source=GDELT company_index=3 code=GDELT_RATE_LIMITED' in out
    assert 'company_index=4 code=NOT_RUN_GDELT_RATE_LIMITED' in out
    assert len([u for u, _ in transport.calls if u.startswith(nf.GDELT_API)]) == 1 + nf.GDELT_STOP_AFTER
    carried = ns.require_news_signals(json.loads((tmp_path / ns.FILENAME).read_text()))
    assert len(carried['items']) == len(json.loads(previous)['items'])
    first_ok, limited_id, skipped = ns.GDELT_COMPANIES[0], ns.GDELT_COMPANIES[2], ns.GDELT_COMPANIES[3]
    assert carried['sources']['GDELT'][first_ok]['last_result'] == 'NO_NEW_ITEMS'
    assert (carried['sources']['GDELT'][limited_id]['last_result'], carried['sources']['GDELT'][limited_id]['last_result_code']) == (
        'FAILED', 'GDELT_RATE_LIMITED')
    assert (carried['sources']['GDELT'][skipped]['last_result'], carried['sources']['GDELT'][skipped]['last_result_code']) == (
        'NOT_RUN', 'GDELT_RATE_LIMITED')
    assert carried['refresh']['sources']['GDELT']['last_result'] == 'PARTIAL_FAILED' and carried['reason_codes'] == ['REFRESH_PARTIAL_FAILED']
    assert 'refresh=PARTIAL_FAILED gdelt_result=PARTIAL_FAILED:GDELT_RATE_LIMITED gdelt_added=0 ir_result=NO_NEW_ITEMS ir_added=0' in out
    # every source down, no previous copy: NOT_AVAILABLE file, exit 0
    (tmp_path / ns.FILENAME).unlink()
    dead = Transport({})
    code, out, _, _ = run_tool(tmp_path, capsys, transport=dead, sec=False)
    assert code == 0 and 'ALL_SOURCES_FAILED not_available' in out and 'code=HTTP_404' in out
    dead_file = json.loads((tmp_path / ns.FILENAME).read_text())
    assert dead_file['state'] == 'NOT_AVAILABLE' and dead_file['reason_codes'] == ['NO_ELIGIBLE_INPUT', 'REFRESH_FAILED']
    assert dead_file['refresh']['sources']['GDELT']['last_result'] == 'FAILED' and dead_file['refresh']['sources']['GDELT']['last_success_at'] is None
    # preserve-only: no source requests, previous restated; 404 / failures keep the build copy
    quiet = Transport({})
    code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(200, previous), transport=quiet, live=False, preserve=True)
    assert code == 0 and 'PREVIOUS_RESTORED items=' in out and quiet.calls == []
    for prev, text in ((opener(404), 'PREVIOUS_NOT_AVAILABLE'), (opener(200, b'[]'), 'PREVIOUS_DISCARDED')):
        code, out, _, _ = run_tool(tmp_path, capsys, previous=prev, transport=quiet, live=False, preserve=True)
        assert code == 0 and text in out
    # the live copy cannot be read in a UI deploy: withheld (exit 1) instead of the placeholder over the live copy
    before = (tmp_path / ns.FILENAME).read_bytes()
    code, out, _, _ = run_tool(tmp_path, capsys, previous=opener(exc=urllib.error.URLError('x')), transport=quiet, live=False,
                               preserve=True)
    assert code == 1 and 'PREVIOUS_FETCH_FAILED nothing_written deploy_withheld' in out and '::warning' in out
    assert (tmp_path / ns.FILENAME).read_bytes() == before
    code, out, _, _ = run_tool(tmp_path, capsys, live=False)
    assert code == 1 and 'LIVE_OPT_IN_REQUIRED' in out
    with pytest.raises(SystemExit):
        importlib.import_module('news_signals').main(['--out', str(tmp_path), '--bogus'])
    assert capsys.readouterr().out == 'NEWS_SIGNALS ARGUMENTS_INVALID\n'


def test_tool_observed_429_run_records_failures_and_keeps_previous_items(tmp_path, capsys):
    # 2026-10-19 shape, owner 12/4 stop rule: GDELT companies 1 and 2 answer 429 twice each (one retry), companies 3-19
    # not requested; IR feeds fail.
    code, out, _, _ = run_tool(tmp_path, capsys)
    previous = (tmp_path / ns.FILENAME).read_bytes()
    limited = routes()
    for cid in ns.GDELT_COMPANIES[:nf.GDELT_STOP_AFTER]:
        limited[nf.gdelt_url(cid)] = (429, b'')
    for cid in sorted(ns.IR_FEEDS)[1:]:
        limited[ns.IR_FEEDS[cid]['url']] = (503, b'')
    transport = Transport(limited)
    code, out, transport, clock = run_tool(tmp_path, capsys, previous=opener(200, previous), transport=transport)
    assert code == 0 and 'source=GDELT company_index=1 code=HTTP_429' in out and 'company_index=19 code=NOT_RUN_HTTP_429' in out
    assert 'gdelt_collected=0 gdelt_requests=%d gdelt_budget=40' % (2 * nf.GDELT_STOP_AFTER) in out
    assert clock.sleeps.count(nf.GDELT_RETRY_WAIT) >= nf.GDELT_STOP_AFTER  # the tool's GDELT client waits GDELT_RETRY_WAIT before retrying
    assert 'refresh=PARTIAL_FAILED gdelt_result=FAILED:HTTP_429 gdelt_added=0 ir_result=PARTIAL_FAILED:HTTP_503 ir_added=0' in out
    assert 'occurrence_new=' in out and ' new=' not in out
    p = ns.require_news_signals(json.loads((tmp_path / ns.FILENAME).read_text()))
    old = json.loads(previous)
    assert [i['link'] for i in p['items']] == [i['link'] for i in old['items']]
    g = p['refresh']['sources']['GDELT']
    assert (g['last_result'], g['last_result_code'], g['companies']) == ('FAILED', 'HTTP_429', {'succeeded': 0, 'failed': nf.GDELT_STOP_AFTER, 'not_run': len(ns.GDELT_COMPANIES) - nf.GDELT_STOP_AFTER})
    assert g['last_success_at'] == old['refresh']['sources']['GDELT']['last_success_at'] == g['items_carried_from']
    assert p['state'] == 'LIVE' and p['reason_codes'] == ['REFRESH_PARTIAL_FAILED']


def test_retry_after_is_honoured_without_extra_requests():
    url = nf.gdelt_url('nvda')
    for header, waits, used, ok in (('30', [30.0], 2, True), (None, [nf.RETRY_WAIT], 2, True), ('3', [nf.RETRY_WAIT], 2, True),
                                    ('120', [], 1, False), ('soon', [nf.RETRY_WAIT], 2, True),
                                    ('Sun, 11 Oct 2026 22:40:45 GMT', [45.0], 2, True)):
        answers = iter([nf.NewsResponse(429, b'', url, header), nf.NewsResponse(200, b'{}', url)])
        clock = Clock()
        c = client(lambda u, **kw: next(answers), clock, interval=1.0)
        if ok:
            assert c.get(url, accept='x')[0] == b'{}'
        else:
            with pytest.raises(nf.NewsFetchError, match='HTTP_429'):
                c.get(url, accept='x')
        assert [w for w in clock.sleeps if w != 1.0] == waits and c.used == used, header
    # owner 12/4 retest: the GDELT client waits GDELT_RETRY_WAIT before its one retry (a longer Retry-After still wins)
    for header, waits in ((None, [nf.GDELT_RETRY_WAIT]), ('45', [45.0]), ('3', [nf.GDELT_RETRY_WAIT])):
        answers = iter([nf.NewsResponse(429, b'', url, header), nf.NewsResponse(200, b'{}', url)])
        clock = Clock()
        c = nf.PacedClient(min_interval=1.0, budget=2, transport=lambda u, **kw: next(answers), sleep=clock.sleep,
                           monotonic=clock.time, now=lambda: NOW, retry_wait=nf.GDELT_RETRY_WAIT)
        assert c.get(url, accept='x')[0] == b'{}' and [w for w in clock.sleeps if w != 1.0] == waits and c.used == 2, header
    assert nf.GDELT_RETRY_WAIT <= nf.MAX_RETRY_AFTER and nf.GDELT_STOP_AFTER >= 1
    assert nf.GDELT_REQUEST_BUDGET >= 2 * len(ns.GDELT_COMPANIES)  # every company can retry once inside the unchanged budget
    assert nf.retry_after_seconds('Sun, 11 Oct 2026 22:39:00 GMT', NOW) == 0.0 and nf.retry_after_seconds('x' * 65, NOW) is None
    # the default transport passes the header through from an HTTP error
    assert 'retry_after' in nf.NewsResponse.__dataclass_fields__ and nf.MAX_RETRY_AFTER <= 60


def test_long_retry_after_stops_later_gdelt_requests_and_short_one_paces_the_next_company(tmp_path, capsys):
    # Codex #646 review: a server Retry-After binds the next company's request, not only the retry of the same URL.
    # Over MAX_RETRY_AFTER, no further GDELT request is sent in this run and IR (other hosts) continues.
    def scripted(first_header, last_header):
        clock = Clock()
        sent = []
        base = Transport(routes())

        def transport(url, **kw):
            if not url.startswith(nf.GDELT_API):
                return base(url, **kw)
            sent.append(clock.time())
            header = first_header if len(sent) == 1 else last_header
            return nf.NewsResponse(429, b'', url, header)
        return clock, sent, base, transport

    for first, last in (('120', '120'), (None, '120')):  # long wait on the first answer, or only on the last retry
        clock, sent, base, transport = scripted(first, last)
        kwargs = {'transport': transport, 'sleep': clock.sleep, 'monotonic': clock.time, 'now': lambda: NOW}
        (tmp_path / sd.FILENAME).write_bytes(sd.encode(sec_payload()))
        code = importlib.import_module('news_signals').run(tmp_path, live=True, preserve_only=False, now=lambda: NOW, gdelt_start=0,
                                                         gdelt_kwargs=kwargs, ir_kwargs=kwargs, open_previous=opener())
        out = capsys.readouterr().out
        first_company = 1 if first == '120' else 2  # a long first answer is not retried
        assert code == 0 and len(sent) == first_company, (first, last, sent)
        assert 'source=GDELT company_index=1 code=HTTP_429' in out
        assert 'source=GDELT company_index=2 code=NOT_RUN_RETRY_AFTER_EXCEEDED' in out
        assert 'source=GDELT company_index=19 code=NOT_RUN_RETRY_AFTER_EXCEEDED' in out
        assert sum(u.startswith(tuple(f['url'] for f in ns.IR_FEEDS.values())) for u, _ in base.calls) == len(ns.IR_FEEDS)
        p = ns.require_news_signals(json.loads((tmp_path / ns.FILENAME).read_text()))
        g = p['refresh']['sources']['GDELT']
        assert g['companies'] == {'succeeded': 0, 'failed': 1, 'not_run': len(ns.GDELT_COMPANIES) - 1}
        (tmp_path / ns.FILENAME).unlink()

    # A Retry-After within MAX_RETRY_AFTER on the last answer: the next company waits for it (not just 15 s).
    url_a, url_b = nf.gdelt_url('nvda'), nf.gdelt_url('amd')
    clock, times = Clock(), []
    answers = iter([nf.NewsResponse(429, b'', url_a, None), nf.NewsResponse(429, b'', url_a, '45'),
                    nf.NewsResponse(200, b'{}', url_b)])

    def paced(url, **kw):
        times.append(clock.time())
        return next(answers)
    c = nf.PacedClient(min_interval=nf.GDELT_MIN_INTERVAL, budget=4, transport=paced, sleep=clock.sleep,
                       monotonic=clock.time, now=lambda: NOW, retry_wait=nf.GDELT_RETRY_WAIT)
    with pytest.raises(nf.NewsFetchError, match='HTTP_429'):
        c.get(url_a, accept='x')
    assert c.get(url_b, accept='x')[0] == b'{}'
    assert times[2] - times[1] >= 45.0 and c.used == 3
    # A long wait from one host does not hold another host back (IR feeds share one client across hosts).
    ir_url = ns.IR_FEEDS[sorted(ns.IR_FEEDS)[0]]['url']
    assert urlsplit(ir_url).netloc != urlsplit(url_a).netloc
    clock = Clock()
    answers = iter([nf.NewsResponse(429, b'', url_a, '120'), nf.NewsResponse(200, b'<rss/>', ir_url)])
    c = nf.PacedClient(min_interval=1.0, budget=4, transport=lambda u, **kw: next(answers), sleep=clock.sleep,
                       monotonic=clock.time, now=lambda: NOW)
    with pytest.raises(nf.NewsFetchError, match='HTTP_429'):
        c.get(url_a, accept='x')
    assert c.get(ir_url, accept='x')[0] == b'<rss/>' and clock.t < 2.0
    with pytest.raises(nf.NewsFetchError, match='RETRY_AFTER_EXCEEDED'):
        c.get(url_b, accept='x')
    assert c.used == 2  # the refused request was never sent


def test_tool_drops_secret_like_rows(tmp_path, capsys):
    rows = dict(GDELT_ROWS, msft=[('Microsoft leak: password = "hunter2" found', 'https://s.example.com/x', '2026-10-10T10:00:00')])
    code, out, _, _ = run_tool(tmp_path, capsys, transport=Transport(routes(gdelt=rows)))
    assert code == 0 and 'rows_secret_like=1' in out
    assert 'hunter2' not in (tmp_path / ns.FILENAME).read_text()


def test_workflows_add_one_live_step_and_one_preserve_line():
    daily = (ROOT.parent / '.github/workflows/sec-daily-public-inputs.yml').read_text()
    pages = (ROOT.parent / '.github/workflows/cockpit-pages.yml').read_text()
    live = 'python implementation/tools/news_signals.py --live --out "$RUNNER_TEMP/public-cockpit"'
    assert daily.count(live) == 1 and daily.count('news_signals.py') == 1
    assert daily.index('sec_disclosures.py --live') < daily.index(live) < daily.index('actions/upload-pages-artifact')
    step = daily[daily.rindex('- name:', 0, daily.index(live)):daily.index(live) + 200]
    assert 'pages_artifact_guard.py' in step and 'secrets.' not in step
    assert pages.count('news_signals.py --preserve-only --out "$RUNNER_TEMP/public-cockpit"') == 1 and pages.count('news_signals.py') == 1
    assert pages.index('sec_disclosures.py --preserve-only') < pages.index('news_signals.py --preserve-only') < pages.index('actions/upload-pages-artifact')


# --- JS == Python ---------------------------------------------------------------------------------

def node(script, data):
    result = subprocess.run([NODE, '-e', script], input=json.dumps(data), capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr[-2000:]
    return json.loads(result.stdout)


TITLES = [t for rows in list(GDELT_ROWS.values()) + list(IR_ROWS.values()) for t, _, _ in rows] + [
    'Alphabet shares rise', 'alphabet soup recipe', 'AMD drug slows macular degeneration', 'US intel officials say',
    'Pratt & Whitney engine order', 'KLA beats estimates', 'kla in lowercase', 'Ünïcödé Nvidia ÄRGER', 'İntel', 'Nvidia’s RTX',
    'EU antitrust probe into Google', 'Court blocks Amazon acquisition', 'a b', ' padded', 'two  spaces', 'x' * 201]


@pytest.mark.skipif(NODE is None, reason='node not installed')
def test_js_reader_matches_python_vectors():
    p, _ = payload()
    cases = {'valid': p, 'empty': ns.merge(None, {}, as_of=NOW), 'v1': as_v1(p),
             'failed': ns.merge(p, {}, as_of=NOW + timedelta(hours=1), failures={('GDELT', 'amd'): ('FAILED', 'HTTP_429')})}
    for i, mutate in enumerate(bad_payloads()):
        bad = copy.deepcopy(p)
        mutate(bad)
        cases[f'bad{i}'] = bad
    links = ['https://news.example.com/a?id=1', 'http://example.com', 'https://example.com:8443/x', 'https://localhost/x',
             'https://Example.com/x', 'https://example.com/a b', 'https://example.com/#x', 'javascript:alert(1)',
             'https://investor.nvidia.com/x', 'https://nvidia.com.evil.example/x', 'http://investor.nvidia.com/x']
    script = ("const api=require(%s);let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const c=JSON.parse(s),out={};"
              "for(const[k,v]of Object.entries(c.cases)){try{api.validate(v);out[k]=true;}catch(_){out[k]=false;}}"
              "out.tokens=c.titles.map(api.tokens);out.classify=c.titles.map(api.classify);out.validTitle=c.titles.map(api.validTitle);"
              "out.relevant=c.titles.map(t=>Object.keys(api.MATCH).filter(id=>api.relevant(id,t)));"
              "out.similar=c.titles.map(a=>c.titles.map(b=>api.similar(api.significant(a),api.significant(b))));"
              "out.hosts=c.links.map(api.linkHost);out.ir=c.links.map(l=>api.irLinkAllowed('nvda',l));"
              "out.groups=api.groups(c.cases.valid.items);out.match=api.MATCH;out.domains=api.IR_DOMAINS;out.rules=api.CLASS_RULES;"
              "out.stop=[...api.STOPWORDS].sort();out.attribution=api.ATTRIBUTION;out.gdelt=api.GDELT_COMPANIES;out.irc=api.IR_COMPANIES;"
              "process.stdout.write(JSON.stringify(out));});") % json.dumps(str(JS))
    out = node(script, {'cases': cases, 'titles': TITLES, 'links': links})
    assert out.pop('validTitle') == [ns.valid_title(t) for t in TITLES]
    assert out.pop('tokens') == [ns.tokens(t) for t in TITLES]
    assert out.pop('classify') == [ns.classify(t) for t in TITLES]
    assert out.pop('relevant') == [[cid for cid in sorted(ns.MATCH) if ns.relevant(cid, t)] for t in TITLES]
    assert out.pop('similar') == [[ns.similar(ns.significant(a), ns.significant(b)) for b in TITLES] for a in TITLES]
    assert out.pop('hosts') == [list(ns.link_host(l)) if ns.link_host(l) else None for l in links]
    assert out.pop('ir') == [ns.ir_link_allowed('nvda', l) for l in links]
    assert out.pop('groups') == [{'group_id': i['group_id'], 'occurrence': i['occurrence']} for i in p['items']]
    assert out.pop('match') == {cid: [list(r['names']), list(r['symbols']), list(r['exclude'])] for cid, r in ns.MATCH.items()}
    assert out.pop('domains') == {cid: list(f['domains']) for cid, f in ns.IR_FEEDS.items()}
    assert out.pop('rules') == [[name, list(phrases)] for name, phrases in ns.CLASS_RULES]
    assert out.pop('stop') == sorted(ns.STOPWORDS) and out.pop('attribution') == ns.ATTRIBUTION
    assert out.pop('gdelt') == list(ns.GDELT_COMPANIES) and out.pop('irc') == list(ns.IR_COMPANIES)
    assert out.pop('valid') is True
    assert out.pop('empty') is True and out.pop('v1') is True and out.pop('failed') is True
    assert all(v is False for v in out.values()), out


@pytest.mark.skipif(NODE is None, reason='node not installed')
def test_js_timeline_nests_related_ir_under_8k_and_collapses_repeats():
    p, _ = payload()
    sec = sec_payload()
    script = ("const api=require(%s);let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const c=JSON.parse(s);"
              "const rows=api.timeline({sec:c.sec,news:c.news});process.stdout.write(JSON.stringify(rows.map(r=>[r.channel,r.source,r.time,"
              "r.channel==='NEWS'?r.item.link:r.event.accession,(r.related||[]).map(i=>i.link),(r.repeats||[]).map(i=>i.link)])));});") % json.dumps(str(JS))
    rows = node(script, {'sec': sec, 'news': p})
    times = [r[2] for r in rows]
    assert times == sorted(times, reverse=True)
    sec_rows = {r[3]: r for r in rows if r[0] == 'DISCLOSURE'}
    assert sec_rows[acc(101)][4] == ['https://investor.nvidia.com/news/press-release-details/2026/q3/default.aspx']
    assert sec_rows[acc(160, MSFT_CIK)][4] == ['https://news.microsoft.com/2026/10/09/contoso/']
    news = {r[3]: r for r in rows if r[0] == 'NEWS'}
    assert news['https://news.example.com/nvda-record'][5] == ['https://wire.example.org/nvda-revenue']
    assert 'https://wire.example.org/nvda-revenue' not in news
    assert all(r[3] not in news for r in [('', '', '', link) for link in sec_rows[acc(101)][4]])


def reset_cases(valid, validate):
    """Reset-log shapes for one payload: name -> (payload, accepted by the Python validator)."""
    at = valid['as_of']
    entry = {'at': at, 'reason': 'PREVIOUS_UNAVAILABLE', 'previous_as_of': None}
    shapes = {
        'none': None,
        'one': [entry],
        'two': [dict(entry, reason='NO_LIVE', at='2026-01-01T00:00:00+00:00'), dict(entry, previous_as_of='2025-12-31T00:00:00+00:00')],
        'empty_list': [],
        'bad_reason': [dict(entry, reason='OTHER')],
        'future': [dict(entry, at='2999-01-01T00:00:00+00:00')],
        'out_of_order': [entry, dict(entry, at='2026-01-01T00:00:00+00:00')],
        'extra_key': [dict(entry, note='x')],
        'prev_after_at': [dict(entry, previous_as_of='2999-01-01T00:00:00+00:00')],
        'not_list': {'at': at},
        'too_many': [entry] * 501,
        'bad_instant': [dict(entry, at='2026-01-01')],
    }
    out = {}
    for name, value in shapes.items():
        p = copy.deepcopy(valid)
        if value is not None:
            p['resets'] = value
        try:
            validate(copy.deepcopy(p))
            ok = True
        except ValueError:
            ok = False
        out[name] = (p, ok)
    return out


def test_reset_log_is_optional_and_checked_the_same_in_python_and_js():
    cases = reset_cases(payload()[0], ns.require_news_signals)
    expected = {name: ok for name, (_, ok) in cases.items()}
    assert expected == {'none': True, 'one': True, 'two': True, 'empty_list': False, 'bad_reason': False, 'future': False,
                        'out_of_order': False, 'extra_key': False, 'prev_after_at': False, 'not_list': False,
                        'too_many': False, 'bad_instant': False}
    if NODE is None:
        pytest.skip('node not installed')
    script = ("const api=require(%s);let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const c=JSON.parse(s),out={};"
              "for(const[k,v]of Object.entries(c)){try{api.validate(v);out[k]=true;}catch(_){out[k]=false;}}"
              "process.stdout.write(JSON.stringify(out));});") % json.dumps(str(JS))
    assert node(script, {name: p for name, (p, _) in cases.items()}) == expected


def test_every_failure_keeps_its_own_reason():
    """Owner 12/4: a failed feed records why (HTTP status number, timeout, DNS, TLS, connection), so the 5-run retest
    can be judged per source; nothing collapses into an unexplained code."""
    import socket
    import ssl
    from urllib.error import URLError
    cases = {
        URLError(socket.timeout('timed out')): 'TIMEOUT', TimeoutError(): 'TIMEOUT',
        URLError(socket.gaierror(-2, 'Name or service not known')): 'DNS_FAILED',
        URLError(ssl.SSLError('bad handshake')): 'TLS_FAILED',
        URLError(ConnectionRefusedError()): 'CONNECTION_FAILED', ConnectionResetError(): 'CONNECTION_FAILED',
        URLError('other'): 'TRANSPORT_FAILED', OSError(): 'TRANSPORT_FAILED',
    }
    tool = importlib.import_module('news_signals')
    feeds = sorted(ns.IR_FEEDS)
    for error, code in cases.items():
        assert nf.transport_code(error) == code, error
        url = ns.IR_FEEDS[feeds[0]]['url']
        clock = Clock()
        c = client(Transport({url: error}), clock, interval=nf.IR_MIN_INTERVAL, budget=nf.IR_REQUEST_BUDGET)
        with pytest.raises(nf.NewsFetchError, match='^' + code + '$'):
            c.get(url, accept='application/rss+xml')
        assert c.used == nf.MAX_ATTEMPTS  # one retry, then the reason
        assert tool._code(nf.NewsFetchError(code)) == code
    for status, code in ((403, 'HTTP_403'), (404, 'HTTP_404'), (503, 'HTTP_503'), (429, 'HTTP_429'), (999, 'HTTP_FAILED')):
        assert nf.http_code(status) == code
        assert tool._code(nf.NewsFetchError(code)) == code
    assert tool._code(nf.NewsFetchError('HTTP_42')) == 'NEWS_SOURCE_FAILED'
    assert tool._code(nf.NewsFetchError('SOMETHING_ELSE')) == 'NEWS_SOURCE_FAILED'


def test_one_ir_feed_with_an_unknown_encoding_fails_only_that_feed(tmp_path, capsys, monkeypatch):
    # Codex #646 (12/5): an XML declaration naming an encoding the parser does not know raised LookupError, which
    # collect() did not catch, so the run recorded GDELT and IR as one ALL / NEWS_SOURCE_FAILED and dropped what it had
    # already collected. Now the second IR feed alone fails with a fixed code and the rest are kept.
    second = sorted(ns.IR_FEEDS)[1]
    for encoding in ('x-unknown-encoding', 'Windows-31J'):
        table = routes()
        table[ns.IR_FEEDS[second]['url']] = (f'<?xml version="1.0" encoding="{encoding}"?>'
                                             '<rss version="2.0"><channel></channel></rss>').encode()
        code, out, transport, _ = run_tool(tmp_path, capsys, transport=Transport(table))
        assert code == 0, encoding
        assert 'source=ALL' not in out
        assert [line for line in out.splitlines() if line.startswith('NEWS_SIGNALS_FAILURE')] == [
            'NEWS_SIGNALS_FAILURE source=IR company_index=2 code=IR_FEED_INVALID']
        p = ns.require_news_signals(json.loads((tmp_path / ns.FILENAME).read_text()))
        assert p['refresh']['sources']['GDELT']['companies'] == {'succeeded': 19, 'failed': 0, 'not_run': 0}
        assert p['refresh']['sources']['IR']['companies'] == {'succeeded': 9, 'failed': 1, 'not_run': 0}
        assert p['sources']['IR'][second]['last_result_code'] == 'IR_FEED_INVALID'
        (tmp_path / ns.FILENAME).unlink()

    # Any other unexpected error inside one feed's step is that feed's NEWS_SOURCE_FAILED; the next feed still runs.
    real = nf.parse_feed
    calls = []

    def flaky(body):
        calls.append(1)
        if len(calls) == 3:
            raise KeyError('a value that must never be printed')
        return real(body)
    monkeypatch.setattr(nf, 'parse_feed', flaky)
    code, out, _, _ = run_tool(tmp_path, capsys)
    assert code == 0 and 'source=ALL' not in out and 'must never' not in out
    assert 'NEWS_SIGNALS_FAILURE source=IR company_index=3 code=NEWS_SOURCE_FAILED' in out
    p = ns.require_news_signals(json.loads((tmp_path / ns.FILENAME).read_text()))
    assert p['refresh']['sources']['IR']['companies'] == {'succeeded': 9, 'failed': 1, 'not_run': 0}
    assert p['refresh']['sources']['GDELT']['companies']['succeeded'] == 19


def test_gdelt_order_rotates_daily_and_keeps_company_index():
    t = importlib.import_module('news_signals')
    n = len(ns.GDELT_COMPANIES)
    base = list(enumerate(ns.GDELT_COMPANIES, start=1))
    assert t.gdelt_order(0) == base and t.gdelt_order(n) == base
    rotated = t.gdelt_order(3)
    assert rotated[0] == base[3] and sorted(rotated) == base  # same (index, company) pairs, only the order moves
    day = NOW.date()
    starts = {t.gdelt_start_for(day + timedelta(days=k)) % n for k in range(n)}
    assert starts == set(range(n))  # every company leads once in n consecutive days
