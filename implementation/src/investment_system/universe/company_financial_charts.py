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
(see the size line of the schema 2 format); older accessions outside submissions `recent`.

Evidence meaning: v1 `evidence_refs` is the list of UNIQUE filings of a row (sorted by accession, sha256,
published_at); operand roles cannot be read from it. Schema 2 records, at computation time, every operand of a value
with its role, its own period and its evidence index; a filing used under two roles (e.g. OCF - capex of one 10-K, or
H1 - Q1 both reported in one 10-Q) is two operands pointing at the same evidence index, and its v1 projection is ONE
filing. A schema-2 file made from v1 input only (`to_v2`) has role UNKNOWN with a null span on every operand.

Schema 2 format (`company-financial-charts/2`; build_document_v2 / to_v2; reference decoder restore_v1_document,
restore_operands). Schema 1 stays the default output until the reader understands schema 2.
- Document = the v1 header keys (schema "company-financial-charts/2") plus fixed vocabularies that must equal:
  `metrics` = METRICS (grid row order), `cell_columns` = ["value","reason","operands"], `operand_columns` =
  ["role","span","evidence"], `evidence_columns` = ["accession","published_at","hash"], `roles` = ROLES
  (<item>.value|minuend|subtrahend for flows, <item>.closing|opening for instants, then "UNKNOWN").
- issuers[i] = {issuer_id, trends, guidance, growth}; guidance/growth as in v1. trends has exactly the keys
  status, reason, scope, currency, hashes, evidence, spans, periods, operands, grid. All indices are 0-based ints.
  - hashes: [sha256 hex]: distinct companyfacts hashes of the issuer.
  - evidence: [[accession, published_at]] when len(hashes) == 1 (hash = hashes[0]), else
    [[accession, published_at, hash index]].
  - spans: [[start | null, end]] ISO days; start null = a balance-sheet instant.
  - periods: [[frequency "FY"|"FQ", span index]] = the grid columns; the span start is never null.
  - operands: [[role index, span index | null (only for UNKNOWN), evidence index]].
  - grid: len(metrics) rows x len(periods) cells; a cell is null (no such row) or [value, reason, [operand indices]]
    or [value, reason, [operand indices], overrides]. Cells restore metric-major, then column order.
  - scope, currency: issuer-common values (those of the first row).
  - Left-out values of a cell (overrides object only when a value differs; a redundant or empty one is invalid):
    period_basis = "TTM" if metric roic and frequency FQ else frequency; period_start = span start, or for TTM
    (end - 1 year) + 1 day; period_end = span end (no override); scope/currency = the section's; unit = currency for
    revenue/fcf, currency + "/shares" for diluted_eps, "ratio" otherwise (from the cell's own currency); share_basis =
    "AS_REPORTED" for diluted_eps else absent (override null = absent).
  - v1 evidence_refs of a cell = the distinct (accession, sha256, published_at) of its operands, sorted.
  - Not READY (or no rows): scope, currency null and every table/grid [].
  - Invalid: wrong keys/widths, an index out of range / not an int / bool, a duplicate entry in any table, an entry no
    cell reaches (hash, evidence, span, period column, operand), an operand repeated in one cell. Two roles pointing
    at the same evidence index are valid.
  Tiny example (revenue FY 1000; fcf FY 170 = OCF 210 - capex 40 of one 10-K; other metrics absent):
    "trends": {"status": "READY", "reason": null, "scope": "consolidated", "currency": "USD", "hashes": ["eee...e"],
      "evidence": [["0000000042-26-000001", "2026-02-13T20:05:01Z"]], "spans": [["2025-01-01", "2025-12-31"]],
      "periods": [["FY", 0]], "operands": [[0, 0, 0], [9, 0, 0], [12, 0, 0]],
      "grid": [[[1000, null, [0]]], [null], [null], [[170, null, [1, 2]]], [null], [null]]}
  (roles 0 revenue.value, 9 operating_cash_flow.value, 12 capital_expenditure.value; test vector
  FORMAT_EXAMPLE_TRENDS.) Size: 504 synthetic issuers x 4 FY + 4 FQ: friendly 1,695,542 B; mixed worst-ish (two
  hashes, comparatives re-reported, 8% facts missing, 12-13 digit flows) 1,827,639 B > MAX_BYTES -> TOO_LARGE.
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
MAX_BYTES = 1_800_000
POPULATION_ID = 'operating'
METRICS = ('revenue', 'diluted_eps', 'operating_margin', 'fcf', 'fcf_margin', 'roic')
SCOPE = 'consolidated'
RATIO_UNIT = 'ratio'
DEFAULT_FY_YEARS = 4
DEFAULT_FQ_QUARTERS = 4
QUARTER_TOLERANCE_DAYS = vf.YTD_TOLERANCE_DAYS
FLOW_ITEMS = ('revenue', 'eps_diluted', 'ebit', 'operating_cash_flow', 'capital_expenditure', 'pretax_income',
              'income_tax')
INSTANT_ITEMS = ('equity', 'cash_and_equivalents') + vf.DEBT_ITEMS
UNKNOWN_ROLE = 'UNKNOWN'
# Operand roles: <v2_factors item>.<part>. A flow is `value` (one fact) or `minuend`/`subtrahend` (YTD differencing,
# Q4 = FY - 9M); a balance-sheet instant is `closing`/`opening`. UNKNOWN: legacy v1 input (roles not recorded).
ROLES = tuple(f'{i}.{p}' for i in FLOW_ITEMS for p in ('value', 'minuend', 'subtrahend')) \
    + tuple(f'{i}.{p}' for i in INSTANT_ITEMS for p in ('closing', 'opening')) + (UNKNOWN_ROLE,)
CELL_COLUMNS = ('value', 'reason', 'operands')            # optional 4th element: overrides object
OPERAND_COLUMNS = ('role', 'span', 'evidence')
EVIDENCE_COLUMNS = ('accession', 'published_at', 'hash')   # `hash` present only when the issuer has >1 hash
TRENDS_V2_KEYS = ('status', 'reason', 'scope', 'currency', 'hashes', 'evidence', 'spans', 'periods', 'operands', 'grid')
OVERRIDES = ('period_basis', 'period_start', 'scope', 'currency', 'unit', 'share_basis')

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
    def __init__(self, payload, cutoff, sic, times, sha, as_of, with_operands=False):
        self.with_operands = with_operands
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
    def _operands(self, operands):
        """[(role, start|None, end, filing)] in computation order -> operand dicts (one per operand, duplicates of a
        filing kept: two roles may share it)."""
        out = []
        for role, start, end, filing in operands:
            accn = _accession(filing[0]) if filing else None
            when = self.times.get(accn) if accn else None
            if when is None:
                raise _Missing('PUBLICATION_TIME_UNRESOLVED')
            if when > self.as_of:
                raise _Missing('NOT_PUBLIC_AS_OF')
            out.append({'role': role, 'period_start': None if start is None else start.isoformat(),
                        'period_end': end.isoformat(), 'accession': accn, 'sha256': self.sha, 'published_at': when})
        return out

    @staticmethod
    def _op(item, part, hit, source):
        return (f'{item}.{part}', hit[1], hit[2], source.get((hit[1], hit[2])))

    # ---- one concept per value ----
    def fy_flow(self, item, start, end):
        for table, source in zip(self.f.items[item], self.f.sources[item]):
            hit = self.f.annual(item, end, [table])
            if hit is not None and abs((hit[1] - start).days) <= QUARTER_TOLERANCE_DAYS:
                return hit[0], [self._op(item, 'value', hit, source)]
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
                return cur[0], [self._op(item, 'value', cur, source)]
            prev = self.f.ytd(item, start, previous, one)
            if prev is None:
                partial = True
                continue
            return _number(cur[0] - prev[0]), [self._op(item, 'minuend', cur, source),
                                               self._op(item, 'subtrahend', prev, source)]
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
                return hit[0], [self._op('eps_diluted', 'value', hit, source)]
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

    def _instant_filings(self, target, part):
        out = []
        for item in INSTANT_ITEMS:
            for table, source in zip(self.f.items[item], self.f.sources[item]):
                hits = sorted((abs((end - target).days), end) for (_, end) in table
                              if abs((end - target).days) <= vf.YEAR_TOLERANCE_DAYS)
                if hits:
                    out.append(self._op(item, part, (None, None, hits[0][1]), source))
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
        refs = refs + self._instant_filings(end, 'closing') + self._instant_filings(company.end(1), 'opening')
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
            operands = self._operands(filings)
        except _Missing as missing:
            out['reason'] = missing.reason
            if self.with_operands:
                out['operands'] = []
            return out
        out['value'], out['evidence_refs'] = value, project_evidence(operands)
        if self.with_operands:
            out['operands'] = operands
        return out


def _section(status, reason, rows=()):
    return {'status': status, 'reason': reason, 'rows': list(rows)}


def build_trends(*, cik, companyfacts_body, submissions_bodies, as_of, fy_years=DEFAULT_FY_YEARS,
                 fq_quarters=DEFAULT_FQ_QUARTERS, operands=False):
    """The `trends` section of one issuer from its SEC companyfacts bytes and submissions bytes (main document first,
    then any `filings.files` pages). Never raises for bad content: INVALID_INPUT / NO_ANNUAL_SEC_FINANCIALS.
    operands=True adds to every row `operands`: [{role, period_start, period_end, accession, sha256, published_at}] in
    computation order (input of build_document_v2; build_document drops it)."""
    _need(_cik_ok(cik) and _aware(as_of) and type(fy_years) is int and type(fq_quarters) is int
          and fy_years >= 0 and fq_quarters >= 0 and type(operands) is bool)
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
                         hashlib.sha256(companyfacts_body).hexdigest(), stamp, operands)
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
    _need('share_basis' not in row or _code(row['share_basis']))
    for ref in refs:
        _need(type(ref) is dict and _text(ref.get('accession')) and type(ref.get('sha256')) is str
              and re.fullmatch(r'[a-f0-9]{64}', ref['sha256']) is not None and _instant_ok(ref.get('published_at'))
              and ref['published_at'] <= as_of)
    _need(refs == project_evidence(refs))   # v1 evidence_refs = the unique filings, sorted (operand roles not kept)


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
                'trends': _v1_section(trends_by_issuer.get(issuer_id) or _section('NOT_COLLECTED', NOT_COLLECTED)),
                'guidance': _section('NOT_COLLECTED', guidance_reason),
                'growth': _section('NOT_COLLECTED', GROWTH_REASON)} for issuer_id in issuer_ids]
    doc = {'schema': SCHEMA, 'as_of': _iso(as_of), 'population_id': POPULATION_ID,
           'population_version': population_version, 'roster_day': roster_day, 'roster_sha256': roster_sha256,
           'issuers': issuers}
    return require_document(doc)


# ---------------- evidence projection (v1) ----------------
def _ev_key(ref):
    return (ref['accession'], ref['sha256'], ref['published_at'])


def project_evidence(operands):
    """v1 `evidence_refs` of a row: one entry per distinct (accession, sha256, published_at) of its operands, sorted.
    Two operands from one filing (e.g. two roles of the same filing) give ONE entry; roles cannot be read back."""
    unique = {_ev_key(o): o for o in operands}
    return [{'accession': k[0], 'sha256': k[1], 'published_at': k[2]} for k in sorted(unique)]


def _v1_section(section):
    """A trends section without the producer-only `operands` row key (a deep copy)."""
    out = json.loads(json.dumps(section))
    for row in out.get('rows', []) if type(out) is dict and type(out.get('rows')) is list else ():
        if type(row) is dict:
            row.pop('operands', None)
    return out


# ---------------- schema 2: per-issuer tables + metric x period grid ----------------
def _ttm_start(end):
    return (vf._shift_years(date.fromisoformat(end), 1) + timedelta(days=1)).isoformat()


def _defaults(metric, frequency, start, end, scope, currency):
    """Values a v2 cell leaves out (see the format note). `share_basis` None = no such v1 key."""
    basis = 'TTM' if frequency == 'FQ' and metric == 'roic' else frequency
    if metric in ('revenue', 'fcf'):
        unit = currency
    elif metric == 'diluted_eps':
        unit = f'{currency}/shares'
    else:
        unit = RATIO_UNIT
    return {'period_basis': basis, 'period_start': _ttm_start(end) if basis == 'TTM' else start, 'scope': scope,
            'currency': currency, 'unit': unit, 'share_basis': 'AS_REPORTED' if metric == 'diluted_eps' else None}


class _Table:
    """First-use ordered dictionary of distinct entries."""

    def __init__(self):
        self.rows, self.index = [], {}

    def add(self, entry):
        key = json.dumps(entry)
        if key not in self.index:
            self.index[key] = len(self.rows)
            self.rows.append(entry)
        return self.index[key]


def _legacy_operands(row):
    return [dict(ref, role=UNKNOWN_ROLE, period_start=None, period_end=None) for ref in row['evidence_refs']]


def _encode_trends(trends, operand_lists):
    empty = {'status': trends['status'], 'reason': trends['reason'], 'scope': None, 'currency': None, 'hashes': [],
             'evidence': [], 'spans': [], 'periods': [], 'operands': [], 'grid': []}
    rows = trends['rows']
    if not rows:
        return empty
    scope, currency = rows[0]['scope'], rows[0]['currency']
    hashes, evidence, spans, periods, operands = _Table(), _Table(), _Table(), _Table(), _Table()
    # periods: (frequency, own start, end) of the non-TTM rows first; a TTM row sits in the FQ column of its end.
    where = [None] * len(rows)
    for n, row in enumerate(rows):
        if _defaults(row['metric'], row['frequency'], None, row['fiscal_period']['end'], scope, currency)['period_basis'] != 'TTM':
            span = spans.add([row['fiscal_period']['start'], row['fiscal_period']['end']])
            where[n] = periods.add([row['frequency'], span])
    for n, row in enumerate(rows):
        if where[n] is None:
            end = row['fiscal_period']['end']
            hits = [p for p, (freq, span) in enumerate(periods.rows) if freq == 'FQ' and spans.rows[span][1] == end]
            where[n] = hits[0] if hits else periods.add(['FQ', spans.add([row['fiscal_period']['start'], end])])
    grid = [None] * len(METRICS)
    cells = {}
    for n, row in enumerate(rows):
        _need((row['metric'], where[n]) not in cells)   # one row per metric x period
        cells[(row['metric'], where[n])] = n
    for m, metric in enumerate(METRICS):
        line = []
        for p in range(len(periods.rows)):
            n = cells.get((metric, p))
            if n is None:
                line.append(None)
                continue
            row = rows[n]
            ops = operand_lists[n] if operand_lists and operand_lists[n] is not None else _legacy_operands(row)
            idx = []
            for op in ops:
                if op['role'] == UNKNOWN_ROLE:
                    span = None
                else:
                    span = spans.add([op['period_start'], op['period_end']])
                h = hashes.add(op['sha256'])
                entry = [op['accession'], op['published_at'], h]
                e = evidence.add(entry)
                i = operands.add([ROLES.index(op['role']), span, e])
                _need(i not in idx)
                idx.append(i)
            cell = [row['value'], row['reason'], idx]
            freq, span = periods.rows[p]
            default = _defaults(metric, freq, spans.rows[span][0], spans.rows[span][1], scope, currency)
            default['unit'] = _defaults(metric, freq, None, spans.rows[span][1], scope, row['currency'])['unit']
            actual = {'period_basis': row['period_basis'], 'period_start': row['fiscal_period']['start'],
                      'scope': row['scope'], 'currency': row['currency'], 'unit': row['unit'],
                      'share_basis': row.get('share_basis')}
            overrides = {k: actual[k] for k in OVERRIDES if actual[k] != default[k]}
            if overrides:
                cell.append(overrides)
            line.append(cell)
        grid[m] = line
    entries = [e[:2] for e in evidence.rows] if len(hashes.rows) == 1 else evidence.rows
    return {'status': trends['status'], 'reason': trends['reason'], 'scope': scope, 'currency': currency,
            'hashes': hashes.rows, 'evidence': entries, 'spans': spans.rows, 'periods': periods.rows,
            'operands': operands.rows, 'grid': grid}


def _index_ok(value, size):
    return type(value) is int and 0 <= value < size


def _unique(entries):
    _need(len({json.dumps(e) for e in entries}) == len(entries))   # no duplicate dictionary entries


def _decode_trends(trends):
    """Rows (v1 keys + `operands`) of a schema-2 trends section; bad shape, index, duplicate or unreferenced entry ->
    ValueError(INVALID). Values are checked afterwards on the v1 projection."""
    _need(type(trends) is dict and tuple(sorted(trends)) == tuple(sorted(TRENDS_V2_KEYS)))
    hashes, evidence, spans, periods, operands, grid = (trends[k] for k in TRENDS_V2_KEYS[4:])
    _need(all(type(t) is list for t in (hashes, evidence, spans, periods, operands, grid)))
    base = {'status': trends['status'], 'reason': trends['reason']}
    if not periods:
        _need(trends['scope'] is None and trends['currency'] is None
              and not (hashes or evidence or spans or operands or grid))
        return dict(base, rows=[])
    for table in (hashes, evidence, spans, periods, operands):
        _unique(table)
    _need(all(type(h) is str for h in hashes) and (len(hashes) == 0) == (len(evidence) == 0))
    width = 2 if len(hashes) == 1 else 3
    for e in evidence:
        _need(type(e) is list and len(e) == width and type(e[0]) is str and type(e[1]) is str
              and (width == 2 or _index_ok(e[2], len(hashes))))
    _need(width == 2 or {e[2] for e in evidence} == set(range(len(hashes))))
    for span in spans:
        _need(type(span) is list and len(span) == 2 and (span[0] is None or _day_ok(span[0])) and _day_ok(span[1])
              and (span[0] is None or span[0] <= span[1]))
    for period in periods:
        _need(type(period) is list and len(period) == 2 and period[0] in ('FY', 'FQ') and _index_ok(period[1], len(spans))
              and spans[period[1]][0] is not None)
    for op in operands:
        _need(type(op) is list and len(op) == 3 and _index_ok(op[0], len(ROLES)) and _index_ok(op[2], len(evidence)))
        _need(op[1] is None if ROLES[op[0]] == UNKNOWN_ROLE else _index_ok(op[1], len(spans)))
    used_spans = {p[1] for p in periods} | {o[1] for o in operands if o[1] is not None}
    _need(used_spans == set(range(len(spans))) and {o[2] for o in operands} == set(range(len(evidence))))
    _need(len(grid) == len(METRICS) and all(type(line) is list and len(line) == len(periods) for line in grid))
    rows, used_ops, used_periods = [], set(), set()
    for metric, line in zip(METRICS, grid):
        for p, cell in enumerate(line):
            if cell is None:
                continue
            _need(type(cell) is list and len(cell) in (3, 4) and type(cell[2]) is list)
            idx = cell[2]
            _need(all(_index_ok(i, len(operands)) for i in idx) and len(set(idx)) == len(idx))
            overrides = cell[3] if len(cell) == 4 else {}
            _need(type(overrides) is dict and set(overrides) <= set(OVERRIDES) and (len(cell) == 3 or overrides))
            used_ops.update(idx)
            used_periods.add(p)
            freq, span = periods[p]
            start, end = spans[span]
            scope = overrides.get('scope', trends['scope'])
            currency = overrides.get('currency', trends['currency'])
            default = _defaults(metric, freq, start, end, trends['scope'], trends['currency'])
            default['unit'] = _defaults(metric, freq, start, end, scope, currency)['unit']
            _need(all(overrides[k] != default[k] for k in overrides))   # one encoding: no redundant override
            value = dict(default, **overrides)
            ops = []
            for i in idx:
                role, op_span, e = operands[i]
                accession, published_at = evidence[e][0], evidence[e][1]
                op_start, op_end = (None, None) if op_span is None else spans[op_span]
                ops.append({'role': ROLES[role], 'period_start': op_start, 'period_end': op_end, 'accession': accession,
                            'sha256': hashes[0 if width == 2 else evidence[e][2]], 'published_at': published_at})
            row = {'metric': metric, 'frequency': freq, 'period_basis': value['period_basis'],
                   'fiscal_period': {'start': value['period_start'], 'end': end}, 'scope': value['scope'],
                   'unit': value['unit'], 'currency': value['currency'], 'value': cell[0], 'reason': cell[1],
                   'evidence_refs': project_evidence(ops)}
            if value['share_basis'] is not None:
                row['share_basis'] = value['share_basis']
            row['operands'] = ops
            rows.append(row)
    _need(used_ops == set(range(len(operands))) and used_periods == set(range(len(periods))))
    return dict(base, rows=rows)


def _header_ok(doc):
    _need(type(doc) is dict and doc.get('schema') == SCHEMA_V2 and type(doc.get('issuers')) is list)
    _need(doc.get('metrics') == list(METRICS) and doc.get('cell_columns') == list(CELL_COLUMNS)
          and doc.get('operand_columns') == list(OPERAND_COLUMNS) and doc.get('evidence_columns') == list(EVIDENCE_COLUMNS)
          and doc.get('roles') == list(ROLES))


def _decode(doc):
    """[(issuer dict with decoded trends incl. operands)] of a schema-2 document."""
    try:
        _header_ok(doc)
        out = []
        for issuer in doc['issuers']:
            _need(type(issuer) is dict and set(issuer) == {'issuer_id', 'trends', 'guidance', 'growth'})
            out.append(dict(issuer, trends=_decode_trends(issuer['trends'])))
    except _ERRORS:
        raise ValueError(INVALID) from None
    return out


_V2_HEADER = ('metrics', 'cell_columns', 'operand_columns', 'evidence_columns', 'roles')


def restore_v1_document(doc):
    """Reference decoder: the schema-1 document a schema-2 document stands for (its v1 projection: operand roles and
    periods dropped, evidence_refs = unique filings). Values are checked by require_document on the result."""
    issuers = _decode(doc)
    out = {k: v for k, v in doc.items() if k not in ('issuers',) + _V2_HEADER}
    out['schema'] = SCHEMA
    out['issuers'] = [dict(i, trends=_v1_section(i['trends'])) for i in issuers]
    return json.loads(json.dumps(out))


def restore_v1_rows(doc):
    """{issuer_id: v1 trend rows} of a schema-2 document."""
    return {i['issuer_id']: i['trends']['rows'] for i in restore_v1_document(doc)['issuers']}


def restore_operands(doc):
    """{issuer_id: [operands of each row]} of a schema-2 document (row order = restore_v1_rows order)."""
    return {i['issuer_id']: [r['operands'] for r in i['trends']['rows']] for i in _decode(doc)}


def _to_v2(doc, operands_by_issuer):
    require_document(doc)
    issuers = []
    for issuer in doc['issuers']:
        trends = issuer['trends']
        issuers.append({'issuer_id': issuer['issuer_id'],
                        'trends': _encode_trends(trends, operands_by_issuer.get(issuer['issuer_id'])),
                        'guidance': issuer['guidance'], 'growth': issuer['growth']})
    out = {k: v for k, v in doc.items() if k != 'issuers'}
    out.update(schema=SCHEMA_V2, metrics=list(METRICS), cell_columns=list(CELL_COLUMNS),
               operand_columns=list(OPERAND_COLUMNS), evidence_columns=list(EVIDENCE_COLUMNS), roles=list(ROLES),
               issuers=issuers)
    out = json.loads(json.dumps(out))
    # Self-check: the encoding must stand for exactly this document (row order, evidence, recorded operands).
    _need(restore_v1_document(out) == doc)
    for issuer_id, ops in restore_operands(out).items():
        given = operands_by_issuer.get(issuer_id)
        if given is not None:
            _need(ops == given)
    return out


def to_v2(doc):
    """A schema-1 document as schema 2. v1 carries no operand roles, so every operand is UNKNOWN (one per v1 evidence
    ref, span null). Raises INVALID when the v1 rows are not in grid order (metric order, then period column order) or
    two rows share a metric x period cell."""
    return _to_v2(doc, {})


def build_document_v2(**kwargs):
    """build_document(...) written as schema 2 (same arguments). Rows built with build_trends(operands=True) keep their
    operand roles/periods; sections without `operands` are legacy (UNKNOWN roles)."""
    doc = build_document(**kwargs)
    given = {}
    for issuer_id, section in kwargs['trends_by_issuer'].items():
        rows = section.get('rows') if type(section) is dict else None
        if rows and all(type(r) is dict and 'operands' in r for r in rows):
            given[issuer_id] = json.loads(json.dumps([r['operands'] for r in rows]))
    try:
        return require_document(_to_v2(doc, given))
    except _ERRORS:
        raise ValueError(INVALID) from None


def encode(doc):
    """UTF-8 bytes of the checked document (schema 1 or 2); over MAX_BYTES (uncompressed) -> ValueError(TOO_LARGE)."""
    require_document(doc)
    body = json.dumps(doc, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')
    if len(body) > MAX_BYTES:
        raise ValueError(TOO_LARGE)
    return body
