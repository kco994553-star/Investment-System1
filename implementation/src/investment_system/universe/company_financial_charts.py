"""Public file `company-financial-charts.json` (schema company-financial-charts/1): FIRST DRAFT producer.

Contract: product/web_app_scope_parts/COMPANY_FINANCIAL_CHARTS.md; reader/validator company-financial-charts.js.
This draft fills only the `trends` section. `guidance` is NOT_COLLECTED (AI extraction comes later) and `growth` is
NOT_COLLECTED / GROWTH_COMPARISON_PENDING. Nothing here fetches anything: callers pass the SEC companyfacts and
submissions bytes they already hold (the same bytes as sec_qgv2.build_row).

Conventions (as sec_qgv2 / qgv.v2_factors):
- facts are read through `v2_factors._Facts`: taxonomy/currency of the latest annual anchor, facts filed after the
  cutoff ignored, annual spans only from annual forms and YTD spans only from 10-Q forms, the latest filing wins and a
  same-day conflict drops the period; within one metric/period every number comes from ONE concept (first concept of
  the v2_factors list that has all the needed facts);
- a missing value is `null` with one fixed UPPER_SNAKE reason (REASONS); a reported 0 stays 0; never 0-filled;
- untrusted content never raises out of `build_trends`: it becomes a section-level reason.

Evidence (`evidence_refs[]`): one entry per distinct filing used: `accession` of the companyfacts fact, `sha256` of the
companyfacts bytes the value was read from (the per-filing document is not fetched), `published_at` = the filing's
EDGAR acceptanceDateTime from the submissions bytes. A filing not found in the given submissions pages
(PUBLICATION_TIME_UNRESOLVED) or accepted after `as_of` (NOT_PUBLIC_AS_OF) gives a null value: `filed` dates are never
turned into invented times.

Metric definitions (PROVISIONAL, methodology needs owner approval; see "Open questions"):
- revenue: v2_factors CONCEPTS['revenue'] (incl. ISSUER_CONCEPT_EXCEPTIONS), as reported, currency unit.
- diluted_eps: EarningsPerShareDiluted (…BasicAndDiluted) as reported, `<CUR>/shares`; never split-adjusted here
  (row metadata `share_basis: AS_REPORTED`). FQ uses the discrete three-month fact of the quarter (EPS is not
  additive, so YTD EPS is never differenced); Q4 has no discrete 10-Q fact -> QUARTER_EPS_NOT_REPORTED.
- operating_margin = OperatingIncomeLoss / revenue of the same period (ratio, 6 significant digits); revenue <= 0 ->
  REVENUE_NONPOSITIVE. No EBIT substitute (pretax + interest) in this file.
- fcf = operating cash flow - capital expenditure (CONCEPTS['capital_expenditure'] only: PP&E or productive assets);
  the sec-qgv2 capex fallback lines and capitalized-software add-on are NOT applied in this draft.
- fcf_margin = fcf / revenue of the same period (revenue <= 0 -> REVENUE_NONPOSITIVE).
- roic (FY) = NOPAT / average invested capital, the sec-qgv2 definition: NOPAT = EBIT * (1 - t), t = income tax /
  pretax income clamped to [0, 0.5] when pretax > 0, else 21%; invested capital = equity + debt - cash
  (v2_factors._Company.invested_capital, incl. its debt lines and zero-debt rule), > 0 at BOTH the opening (prior FY
  end) and the closing balance sheet, else INVESTED_CAPITAL_UNAVAILABLE (no closing-only fallback). Financial SIC
  6000-6499: ROIC_NOT_APPLICABLE_FINANCIAL.
- roic (FQ) has period_basis TTM over the four quarters ending at the quarter end; the averaging method of invested
  capital over a TTM window is not decided, so every FQ ROIC row is null with ROIC_METHOD_PENDING.

FQ standalone quarters (producer-side differencing): fiscal year (S, E) from the annual anchor facts; quarter ends
e1 < e2 < e3 are the ends of 10-Q YTD facts starting at S. Q1 = YTD(S, e1); Qn = YTD(S, en) - YTD(S, en-1);
Q4 = FY(S, E) - YTD(S, e3); minuend and subtrahend from the same concept. A missing component ->
YTD_COMPONENT_MISSING. The current (incomplete) fiscal year contributes its reported quarters.

Open questions (owner/Codex): the FCF/ROIC definitions above; the FQ TTM ROIC averaging rule; share-basis (split)
adjustment of EPS; whether amended filings (form) belong in row metadata; how many FY/FQ periods fit the 1.8 MB budget
(the repeated 64-hex sha256 per evidence ref dominates the size); older accessions outside submissions `recent`.

Schema 2 (`company-financial-charts/2`, `to_v2` / `build_document_v2`): the same logical rows with a per-issuer
`trends.evidence` table and fixed-column row arrays (`trend_columns`, `evidence_columns`); `restore_v1_document` is the
reference decoder. Schema 1 stays the default output until the reader understands schema 2.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import math
import re

from ..qgv import v2_factors as vf

FILENAME = 'company-financial-charts.json'
SCHEMA = 'company-financial-charts/1'
SCHEMA_V2 = 'company-financial-charts/2'
TREND_COLUMNS = ('metric', 'frequency', 'period_basis', 'period_start', 'period_end', 'scope', 'unit', 'currency',
                 'value', 'reason', 'share_basis', 'evidence')
EVIDENCE_COLUMNS = ('accession', 'sha256', 'published_at')
MAX_BYTES = 1_800_000
POPULATION_ID = 'operating'
METRICS = ('revenue', 'diluted_eps', 'operating_margin', 'fcf', 'fcf_margin', 'roic')
SCOPE = 'consolidated'
RATIO_UNIT = 'ratio'
DEFAULT_FY_YEARS = 4
DEFAULT_FQ_QUARTERS = 4
QUARTER_TOLERANCE_DAYS = vf.YTD_TOLERANCE_DAYS

# Row-level reasons (value null).
REASONS = ('SEC_FACT_MISSING', 'YTD_COMPONENT_MISSING', 'QUARTER_EPS_NOT_REPORTED', 'REVENUE_NONPOSITIVE',
           'INVESTED_CAPITAL_UNAVAILABLE', 'ROIC_METHOD_PENDING', 'ROIC_NOT_APPLICABLE_FINANCIAL',
           'PUBLICATION_TIME_UNRESOLVED', 'NOT_PUBLIC_AS_OF')
# Section-level reasons.
NOT_COLLECTED = 'SEC_FACTS_NOT_COLLECTED'          # status NOT_COLLECTED: no bytes for the issuer in this run
SECTION_REASONS = ('INVALID_INPUT', 'NO_ANNUAL_SEC_FINANCIALS')   # status UNAVAILABLE
GUIDANCE_REASON = 'AI_EXTRACTION_PENDING'
GROWTH_REASON = 'GROWTH_COMPARISON_PENDING'
INVALID = 'COMPANY_FINANCIAL_CHARTS_INVALID'
TOO_LARGE = 'COMPANY_FINANCIAL_CHARTS_TOO_LARGE'
_ERRORS = (ValueError, TypeError, KeyError, AttributeError, OverflowError, RecursionError, ZeroDivisionError, UnicodeError)


class _Missing(Exception):
    """A metric value that is null for a fixed reason."""

    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason


def _need(condition, code=INVALID):
    if not condition:
        raise ValueError(code)


def _iso(value):
    return value.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def _aware(value):
    return isinstance(value, datetime) and value.utcoffset() is not None


def _cik_ok(value):
    return type(value) is str and re.fullmatch(r'[0-9]{10}', value) is not None and value != '0000000000'


def _parse(body):
    def pairs(items):
        out = {}
        for key, value in items:
            _need(key not in out)
            out[key] = value
        return out

    def constant(_):
        raise ValueError(INVALID)
    return json.loads(body.decode('utf-8', errors='strict'), object_pairs_hook=pairs, parse_constant=constant)


def _accession(value):
    digits = re.sub(r'-', '', value) if isinstance(value, str) else ''
    return f'{digits[:10]}-{digits[10:12]}-{digits[12:]}' if re.fullmatch(r'[0-9]{18}', digits) else None


def acceptance_times(cik, submissions):
    """{accession: acceptance instant (UTC, whole seconds)} from parsed submissions payloads (the main document and any
    `filings.files` pages, already fetched by the caller). Rows with a bad accession or time are skipped; an accession
    seen with two different times is dropped (ambiguous). Sub-second times round UP (never earlier than EDGAR)."""
    out, dropped = {}, set()
    for payload in submissions:
        if not isinstance(payload, dict):
            continue
        if 'cik' in payload and str(payload.get('cik')).zfill(10) != cik:
            raise ValueError(INVALID)
        filings = payload.get('filings')
        recent = filings.get('recent') if isinstance(filings, dict) else payload   # extra pages are flat column dicts
        if not isinstance(recent, dict):
            continue
        accns, times = recent.get('accessionNumber'), recent.get('acceptanceDateTime')
        if not isinstance(accns, list) or not isinstance(times, list) or len(accns) != len(times):
            continue
        for accn, when in zip(accns, times):
            accn = _accession(accn)
            if accn is None or not isinstance(when, str):
                continue
            try:
                moment = datetime.fromisoformat(when.replace('Z', '+00:00'))
            except ValueError:
                continue
            if moment.utcoffset() is None:
                continue
            if moment.microsecond:
                moment = moment.replace(microsecond=0) + timedelta(seconds=1)
            stamp = _iso(moment)
            if out.setdefault(accn, stamp) != stamp:
                dropped.add(accn)
    for accn in dropped:
        out.pop(accn, None)
    return out


def _number(value):
    """Flows keep SEC integers exactly; a float result is trimmed to 12 significant digits (difference noise)."""
    if type(value) is int:
        return value
    out = float(f'{value:.12g}')
    return int(out) if out.is_integer() and abs(out) < 2 ** 53 else out


class _Issuer:
    def __init__(self, payload, cutoff, sic, times, sha, as_of):
        taxonomy, currency = vf._taxonomy_and_currency(payload, cutoff)
        self.ok = taxonomy is not None
        if not self.ok:
            return
        self.f = vf._Facts(payload, taxonomy, currency, cutoff)
        self.currency, self.times, self.sha, self.as_of = currency, times, sha, as_of
        self.financial = vf.profile_for_sic(sic) == 'FINANCIAL'

    # ---- periods ----
    def fiscal_years(self):
        """[(start, end)] of the fiscal years with an annual anchor fact, ascending, near-duplicate ends merged."""
        ends = set()
        for item in vf.ANCHOR_ITEMS:
            ends |= self.f.annual_ends(item)
        years = []
        for end in sorted(ends, reverse=True):
            if years and abs((years[-1][1] - end).days) <= vf.YEAR_TOLERANCE_DAYS:
                continue
            for item in vf.ANCHOR_ITEMS:
                hit = self.f.annual(item, end)
                if hit is not None:
                    years.append((hit[1], hit[2]))
                    break
        return sorted(years)

    def _ytd_ends(self, start, limit):
        ends = set()
        for item in vf.ANCHOR_ITEMS:
            for table in self.f.items[item]:
                ends.update(e for (s, e) in table if s is not None and vf.YTD_DAYS[0] <= (e - s).days <= vf.YTD_DAYS[1]
                            and abs((s - start).days) <= QUARTER_TOLERANCE_DAYS
                            and (limit is None or e < limit - timedelta(days=QUARTER_TOLERANCE_DAYS)))
        merged = []
        for end in sorted(ends):
            if not merged or (end - merged[-1]).days > QUARTER_TOLERANCE_DAYS:
                merged.append(end)
        return merged[:3]

    def quarters(self, years):
        """[(fiscal start S, previous YTD end or None, quarter end, fiscal year end if Q4 else None)], ascending."""
        out = []
        spans = list(years)
        if spans:
            spans.append((spans[-1][1] + timedelta(days=1), None))   # current fiscal year, 10-Qs only
        for start, end in spans:
            ends = self._ytd_ends(start, end)
            previous = None
            for n, quarter_end in enumerate(ends):
                if n > 0 and (quarter_end - ends[n - 1]).days > 120:
                    break   # a skipped quarter: later boundaries are unknown
                out.append((start, previous, quarter_end, None))
                previous = quarter_end
            if end is not None and len(ends) == 3 and previous == ends[2]:
                out.append((start, previous, end, end))
        return out

    # ---- evidence ----
    def _refs(self, filings):
        refs = {}
        for filing in filings:
            accn = _accession(filing[0]) if filing else None
            when = self.times.get(accn) if accn else None
            if when is None:
                raise _Missing('PUBLICATION_TIME_UNRESOLVED')
            if when > self.as_of:
                raise _Missing('NOT_PUBLIC_AS_OF')
            refs[accn] = {'accession': accn, 'sha256': self.sha, 'published_at': when}
        return [refs[k] for k in sorted(refs)]

    # ---- one concept per value ----
    def fy_flow(self, item, start, end):
        for table, source in zip(self.f.items[item], self.f.sources[item]):
            hit = self.f.annual(item, end, [table])
            if hit is not None and abs((hit[1] - start).days) <= QUARTER_TOLERANCE_DAYS:
                return hit[0], [source.get((hit[1], hit[2]))]
        raise _Missing('SEC_FACT_MISSING')

    def fq_flow(self, item, start, previous, end, fy_end):
        partial = False
        for table, source in zip(self.f.items[item], self.f.sources[item]):
            one = [table]
            if fy_end is not None:
                cur = self.f.annual(item, fy_end, one)
                cur = cur if cur is not None and abs((cur[1] - start).days) <= QUARTER_TOLERANCE_DAYS else None
            else:
                cur = self.f.ytd(item, start, end, one)
            if cur is None:
                continue
            if previous is None:
                return cur[0], [source.get((cur[1], cur[2]))]
            prev = self.f.ytd(item, start, previous, one)
            if prev is None:
                partial = True
                continue
            return _number(cur[0] - prev[0]), [source.get((cur[1], cur[2])), source.get((prev[1], prev[2]))]
        raise _Missing('YTD_COMPONENT_MISSING' if partial else 'SEC_FACT_MISSING')

    def flow(self, item, period):
        kind, start, previous, end, fy_end = period
        return self.fy_flow(item, start, end) if kind == 'FY' else self.fq_flow(item, start, previous, end, fy_end)

    def eps(self, period):
        kind, start, previous, end, fy_end = period
        if kind == 'FY':
            return self.fy_flow('eps_diluted', start, end)
        if fy_end is not None:
            raise _Missing('QUARTER_EPS_NOT_REPORTED')
        first = start if previous is None else previous + timedelta(days=1)
        for table, source in zip(self.f.items['eps_diluted'], self.f.sources['eps_diluted']):
            hit = self.f.ytd('eps_diluted', first, end, [table])
            if hit is not None and (hit[2] - hit[1]).days <= 100:
                return hit[0], [source.get((hit[1], hit[2]))]
        raise _Missing('QUARTER_EPS_NOT_REPORTED' if previous is not None else 'SEC_FACT_MISSING')

    def fcf(self, period):
        ocf, a = self.flow('operating_cash_flow', period)
        capex, b = self.flow('capital_expenditure', period)
        return _number(ocf - capex), a + b

    def margin(self, numerator, period):
        num, a = numerator(period)
        revenue, b = self.flow('revenue', period)
        if revenue <= 0:
            raise _Missing('REVENUE_NONPOSITIVE')
        return vf._round(num / revenue), a + b

    def _instant_filings(self, target):
        out = []
        for item in ('equity', 'cash_and_equivalents') + vf.DEBT_ITEMS:
            for table, source in zip(self.f.items[item], self.f.sources[item]):
                hits = sorted((abs((end - target).days), end) for (_, end) in table
                              if abs((end - target).days) <= vf.YEAR_TOLERANCE_DAYS)
                if hits:
                    out.append(source.get((None, hits[0][1])))
                    break
        return out

    def roic_fy(self, start, end):
        if self.financial:
            raise _Missing('ROIC_NOT_APPLICABLE_FINANCIAL')
        ebit, refs = self.fy_flow('ebit', start, end)
        rate = vf.DEFAULT_TAX_RATE
        try:
            pretax, a = self.fy_flow('pretax_income', start, end)
            tax, b = self.fy_flow('income_tax', start, end)
            if pretax > 0:
                rate = min(vf.TAX_RATE_BOUNDS[1], max(vf.TAX_RATE_BOUNDS[0], tax / pretax))
                refs = refs + a + b
        except _Missing:
            pass
        company = vf._Company(self.f, end)
        closing, opening = company.invested_capital(0), company.invested_capital(1)
        if closing is None or opening is None:
            raise _Missing('INVESTED_CAPITAL_UNAVAILABLE')
        refs = refs + self._instant_filings(end) + self._instant_filings(company.end(1))
        return vf._round(ebit * (1.0 - rate) / ((closing + opening) / 2.0)), refs

    # ---- rows ----
    def row(self, metric, period):
        kind, start, previous, end, fy_end = period
        basis = 'TTM' if kind == 'FQ' and metric == 'roic' else kind
        if metric in ('revenue', 'fcf'):
            unit = self.currency
        elif metric == 'diluted_eps':
            unit = self.currency + '/shares'
        else:
            unit = RATIO_UNIT
        if basis == 'TTM':
            start = vf._shift_years(end, 1) + timedelta(days=1)
        elif kind == 'FQ' and previous is not None:
            start = previous + timedelta(days=1)
        out = {'metric': metric, 'frequency': kind, 'period_basis': basis,
               'fiscal_period': {'start': start.isoformat(), 'end': end.isoformat()}, 'scope': SCOPE, 'unit': unit,
               'currency': self.currency, 'value': None, 'reason': None, 'evidence_refs': []}
        if metric == 'diluted_eps':
            out['share_basis'] = 'AS_REPORTED'
        try:
            if metric == 'revenue':
                value, filings = self.flow('revenue', period)
            elif metric == 'diluted_eps':
                value, filings = self.eps(period)
            elif metric == 'operating_margin':
                value, filings = self.margin(lambda p: self.flow('ebit', p), period)
            elif metric == 'fcf':
                value, filings = self.fcf(period)
            elif metric == 'fcf_margin':
                value, filings = self.margin(self.fcf, period)
            elif kind == 'FY':
                value, filings = self.roic_fy(period[1], end)
            else:
                raise _Missing('ROIC_NOT_APPLICABLE_FINANCIAL' if self.financial else 'ROIC_METHOD_PENDING')
            if value is None or not vf._finite(value):
                raise _Missing('SEC_FACT_MISSING')
            refs = self._refs(filings)
        except _Missing as missing:
            out['reason'] = missing.reason
            return out
        out['value'], out['evidence_refs'] = value, refs
        return out


def _section(status, reason, rows=()):
    return {'status': status, 'reason': reason, 'rows': list(rows)}


def build_trends(*, cik, companyfacts_body, submissions_bodies, as_of, fy_years=DEFAULT_FY_YEARS,
                 fq_quarters=DEFAULT_FQ_QUARTERS):
    """The `trends` section of one issuer from its SEC companyfacts bytes and submissions bytes (main document first,
    then any `filings.files` pages). Never raises for bad content: INVALID_INPUT / NO_ANNUAL_SEC_FINANCIALS."""
    _need(_cik_ok(cik) and _aware(as_of) and type(fy_years) is int and type(fq_quarters) is int
          and fy_years >= 0 and fq_quarters >= 0)
    if type(companyfacts_body) is not bytes or not isinstance(submissions_bodies, (list, tuple)) or not submissions_bodies \
            or any(type(b) is not bytes for b in submissions_bodies):
        return _section('UNAVAILABLE', 'INVALID_INPUT')
    stamp = _iso(as_of)
    try:
        facts = _parse(companyfacts_body)
        subs = [_parse(b) for b in submissions_bodies]
        if not isinstance(facts, dict) or str(facts.get('cik')).zfill(10) != cik:
            return _section('UNAVAILABLE', 'INVALID_INPUT')
        if not isinstance(subs[0], dict) or str(subs[0].get('cik')).zfill(10) != cik:
            return _section('UNAVAILABLE', 'INVALID_INPUT')
        times = acceptance_times(cik, subs)
        sic = subs[0].get('sic') if isinstance(subs[0].get('sic'), str) else None
        issuer = _Issuer(facts, as_of.astimezone(timezone.utc).date(), sic, times,
                         hashlib.sha256(companyfacts_body).hexdigest(), stamp)
        if not issuer.ok:
            return _section('UNAVAILABLE', 'NO_ANNUAL_SEC_FINANCIALS')
        years = issuer.fiscal_years()
        if not years:
            return _section('UNAVAILABLE', 'NO_ANNUAL_SEC_FINANCIALS')
        periods = [('FY', s, None, e, None) for s, e in years[-fy_years:]] if fy_years else []
        quarters = issuer.quarters(years)
        periods += [('FQ',) + q for q in quarters[-fq_quarters:]] if fq_quarters else []
        rows = [issuer.row(metric, period) for metric in METRICS for period in periods]
    except _ERRORS:
        return _section('UNAVAILABLE', 'INVALID_INPUT')
    return _section('READY', None, rows)


# ---------------- document ----------------
def _instant_ok(value):
    return type(value) is str and re.fullmatch(r'\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z', value) is not None


def _day_ok(value):
    try:
        return type(value) is str and re.fullmatch(r'\d{4}-\d\d-\d\d', value) is not None and bool(date.fromisoformat(value))
    except ValueError:
        return False


def _text(value):
    return type(value) is str and value.strip() != ''


def _code(value):
    return type(value) is str and re.fullmatch(r'[A-Z][A-Z0-9_]{0,79}', value) is not None


def _trend_ok(row, as_of):
    period = row.get('fiscal_period') if type(row) is dict else None
    _need(type(row) is dict and row.get('metric') in METRICS and row.get('frequency') in ('FY', 'FQ'))
    _need(type(period) is dict and _day_ok(period.get('start')) and _day_ok(period.get('end'))
          and period['start'] <= period['end'] <= as_of[:10])
    _need(_text(row.get('unit')) and _text(row.get('scope')) and type(row.get('currency')) is str
          and re.fullmatch(r'[A-Z]{3}', row['currency']) is not None)
    _need(row.get('period_basis') == ('TTM' if row['frequency'] == 'FQ' and row['metric'] == 'roic' else row['frequency']))
    value, refs = row.get('value'), row.get('evidence_refs')
    if value is None:
        _need(_code(row.get('reason')))
    else:
        _need(type(value) in (int, float) and math.isfinite(value) and row.get('reason') is None)
    _need(type(refs) is list and (value is None or refs))
    for ref in refs:
        _need(type(ref) is dict and _text(ref.get('accession')) and type(ref.get('sha256')) is str
              and re.fullmatch(r'[a-f0-9]{64}', ref['sha256']) is not None and _instant_ok(ref.get('published_at'))
              and ref['published_at'] <= as_of)


def _section_ok(section, check):
    _need(type(section) is dict and set(section) == {'status', 'reason', 'rows'} and type(section['rows']) is list)
    if section['status'] == 'READY':
        _need(section['reason'] is None)
        for row in section['rows']:
            check(row)
    else:
        _need(section['status'] in ('NOT_COLLECTED', 'UNAVAILABLE') and _code(section['reason']) and section['rows'] == [])


def require_document(doc):
    """Producer-side check of what this draft writes (a subset of company-financial-charts.js `parse`): fails closed.
    Schema 2 is checked by decoding it to schema 1 (indices in range, non-negative, integer) and checking that."""
    if type(doc) is dict and doc.get('schema') == SCHEMA_V2:
        require_document(restore_v1_document(doc))
        return doc
    try:
        _need(type(doc) is dict and doc.get('schema') == SCHEMA and _instant_ok(doc.get('as_of')))
        _need(doc.get('population_id') == POPULATION_ID and _text(doc.get('population_version')))
        _need(_day_ok(doc.get('roster_day')) and doc['roster_day'] <= doc['as_of'][:10])
        _need(type(doc.get('roster_sha256')) is str and re.fullmatch(r'[a-f0-9]{64}', doc['roster_sha256']) is not None)
        _need(type(doc.get('issuers')) is list)
        seen = set()
        for issuer in doc['issuers']:
            _need(type(issuer) is dict and set(issuer) == {'issuer_id', 'trends', 'guidance', 'growth'})
            _need(_cik_ok(issuer['issuer_id']) and issuer['issuer_id'] not in seen)
            seen.add(issuer['issuer_id'])
            _section_ok(issuer['trends'], lambda r: _trend_ok(r, doc['as_of']))
            _need(issuer['guidance']['status'] != 'READY' and issuer['growth']['status'] != 'READY')
            _section_ok(issuer['guidance'], lambda r: None)
            _section_ok(issuer['growth'], lambda r: None)
    except _ERRORS + (AttributeError,):
        raise ValueError(INVALID) from None
    return doc


def build_document(*, as_of, population_version, roster_day, roster_sha256, issuer_ids, trends_by_issuer,
                   guidance_reason=GUIDANCE_REASON):
    """The whole file: one entry per roster issuer (every linked issuer of the roster, in roster order). An issuer
    without a trends section of this run is NOT_COLLECTED (SEC_FACTS_NOT_COLLECTED); a section for an issuer outside
    the roster is an error."""
    _need(_aware(as_of) and type(issuer_ids) in (list, tuple) and type(trends_by_issuer) is dict)
    _need(len(set(issuer_ids)) == len(issuer_ids) and all(_cik_ok(i) for i in issuer_ids))
    _need(set(trends_by_issuer) <= set(issuer_ids) and _code(guidance_reason))
    issuers = [{'issuer_id': issuer_id,
                'trends': json.loads(json.dumps(trends_by_issuer.get(issuer_id) or _section('NOT_COLLECTED', NOT_COLLECTED))),
                'guidance': _section('NOT_COLLECTED', guidance_reason),
                'growth': _section('NOT_COLLECTED', GROWTH_REASON)} for issuer_id in issuer_ids]
    doc = {'schema': SCHEMA, 'as_of': _iso(as_of), 'population_id': POPULATION_ID,
           'population_version': population_version, 'roster_day': roster_day, 'roster_sha256': roster_sha256,
           'issuers': issuers}
    return require_document(doc)


# ---------------- schema 2: per-issuer evidence table + fixed-column row arrays ----------------
def _ref_key(ref):
    return tuple(ref[c] for c in EVIDENCE_COLUMNS)


def to_v2(doc):
    """The same logical document as schema 2. Per issuer, `trends.evidence` lists each distinct evidence entry once
    (as a row array in EVIDENCE_COLUMNS order, first-use order); an index is shared only when every evidence field is
    identical. Each trend row is an array in TREND_COLUMNS order whose `evidence` cell lists 0-based indices into that
    issuer's table in the v1 `evidence_refs` order (role/order of multi-source evidence kept). `share_basis` null means
    the v1 row has no such key. guidance/growth sections are unchanged."""
    require_document(doc)
    issuers = []
    for issuer in doc['issuers']:
        trends = issuer['trends']
        table, index, rows = [], {}, []
        for row in trends['rows']:
            refs = []
            for ref in row['evidence_refs']:
                key = _ref_key(ref)
                if key not in index:
                    index[key] = len(table)
                    table.append(list(key))
                refs.append(index[key])
            cells = {'period_start': row['fiscal_period']['start'], 'period_end': row['fiscal_period']['end'],
                     'share_basis': row.get('share_basis'), 'evidence': refs}
            rows.append([cells[c] if c in cells else row[c] for c in TREND_COLUMNS])
        issuers.append({'issuer_id': issuer['issuer_id'],
                        'trends': {'status': trends['status'], 'reason': trends['reason'], 'evidence': table,
                                   'rows': rows},
                        'guidance': issuer['guidance'], 'growth': issuer['growth']})
    out = {k: v for k, v in doc.items() if k != 'issuers'}
    out.update(schema=SCHEMA_V2, trend_columns=list(TREND_COLUMNS), evidence_columns=list(EVIDENCE_COLUMNS),
               issuers=issuers)
    return json.loads(json.dumps(out))


def _index_ok(value, size):
    return type(value) is int and 0 <= value < size


def _restore_trends(trends):
    """v1 trends section from a schema-2 one; bad shape or index -> ValueError(INVALID). No value checks here."""
    _need(type(trends) is dict and set(trends) == {'status', 'reason', 'evidence', 'rows'})
    table, rows = trends['evidence'], trends['rows']
    _need(type(table) is list and type(rows) is list)
    for entry in table:
        _need(type(entry) is list and len(entry) == len(EVIDENCE_COLUMNS))
    _need(len({tuple(map(json.dumps, e)) for e in table}) == len(table))   # one entry per distinct field set
    used, out = set(), []
    for cells in rows:
        _need(type(cells) is list and len(cells) == len(TREND_COLUMNS))
        row = dict(zip(TREND_COLUMNS, cells))
        refs = row['evidence']
        _need(type(refs) is list and all(_index_ok(i, len(table)) for i in refs))
        used.update(refs)
        v1 = {'metric': row['metric'], 'frequency': row['frequency'], 'period_basis': row['period_basis'],
              'fiscal_period': {'start': row['period_start'], 'end': row['period_end']}, 'scope': row['scope'],
              'unit': row['unit'], 'currency': row['currency'], 'value': row['value'], 'reason': row['reason'],
              'evidence_refs': [dict(zip(EVIDENCE_COLUMNS, table[i])) for i in refs]}
        if row['share_basis'] is not None:
            _need(_code(row['share_basis']))
            v1['share_basis'] = row['share_basis']
        out.append(v1)
    _need(used == set(range(len(table))))   # no unreferenced entries
    return {'status': trends['status'], 'reason': trends['reason'], 'rows': json.loads(json.dumps(out))}


def restore_v1_document(doc):
    """Reference decoder: the schema-1 document a schema-2 document stands for (structure/indices checked here; the
    values are checked by require_document on the result)."""
    try:
        _need(type(doc) is dict and doc.get('schema') == SCHEMA_V2 and type(doc.get('issuers')) is list)
        _need(doc.get('trend_columns') == list(TREND_COLUMNS) and doc.get('evidence_columns') == list(EVIDENCE_COLUMNS))
        out = {k: v for k, v in doc.items() if k not in ('issuers', 'trend_columns', 'evidence_columns')}
        out['schema'] = SCHEMA
        out['issuers'] = []
        for issuer in doc['issuers']:
            _need(type(issuer) is dict and set(issuer) == {'issuer_id', 'trends', 'guidance', 'growth'})
            out['issuers'].append(dict(issuer, trends=_restore_trends(issuer['trends'])))
    except _ERRORS:
        raise ValueError(INVALID) from None
    return json.loads(json.dumps(out))


def restore_v1_rows(doc):
    """{issuer_id: v1 trend rows} of a schema-2 document (reference decoder for equivalence tests)."""
    return {i['issuer_id']: i['trends']['rows'] for i in restore_v1_document(doc)['issuers']}


def build_document_v2(**kwargs):
    """build_document(...) written as schema 2 (same arguments)."""
    return require_document(to_v2(build_document(**kwargs)))


def encode(doc):
    """UTF-8 bytes of the checked document (schema 1 or 2); over MAX_BYTES (uncompressed) -> ValueError(TOO_LARGE)."""
    require_document(doc)
    body = json.dumps(doc, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')
    if len(body) > MAX_BYTES:
        raise ValueError(TOO_LARGE)
    return body
