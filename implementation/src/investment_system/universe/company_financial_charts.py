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

Metric definitions (owner decision 2026-12-16, contract FINANCIAL_CHART_METHODS.md #796):
- revenue: v2_factors CONCEPTS['revenue'] (incl. ISSUER_CONCEPT_EXCEPTIONS), as reported, currency unit.
- diluted_eps: EarningsPerShareDiluted (…BasicAndDiluted), `<CUR>/shares`, restated to the share basis of the latest
  fiscal year (row metadata `share_basis: SPLIT_ADJUSTED`) by v2_factors rule SPLIT (`_Company.share_factor`): the
  reported value is divided by the factor linking its filing to the basis filing through periods both report; a value
  the filer already restated links with factor 1 (a split is never applied twice). No confirmed link ->
  EPS_SPLIT_BASIS_UNRESOLVED. A factor other than 1 adds operand `diluted_shares.basis` (the basis filing). FQ uses the discrete three-month fact of the quarter (EPS is not
  additive, so YTD EPS is never differenced); Q4 has no discrete 10-Q fact -> QUARTER_EPS_NOT_REPORTED.
- operating_margin = OperatingIncomeLoss / revenue of the same period (ratio, 6 significant digits); revenue <= 0 ->
  REVENUE_NONPOSITIVE. No EBIT substitute (pretax + interest) in this file.
- fcf = operating cash flow - capital expenditure (CONCEPTS['capital_expenditure'] only: PP&E or productive assets);
  the sec-qgv2 capex fallback lines and capitalized-software add-on are NOT applied in this draft. Every capex
  concept is a payment (outflow), so its magnitude is used: a negative-tagged outflow counts as positive (#796). A
  quarter differenced from two YTD capex facts of opposite signs cannot be read -> FCF_CAPEX_UNRESOLVED.
- fcf_margin = fcf / revenue of the same period (revenue <= 0 -> REVENUE_NONPOSITIVE).
- roic (FY) = NOPAT / average invested capital, the sec-qgv2 definition: NOPAT = EBIT * (1 - t), t = income tax /
  pretax income clamped to [0, 0.5] when pretax > 0, 21% only for a reported pretax <= 0 (its operand kept); pretax
  not reported, or pretax > 0 without a reported income tax -> ROIC_OPERAND_UNRESOLVED (no silent 21%, #796); invested capital = equity + debt - cash
  (v2_factors._Company.invested_capital, incl. its debt lines and zero-debt rule), > 0 at BOTH the opening (prior FY
  end) and the closing balance sheet, else INVESTED_CAPITAL_UNAVAILABLE (no closing-only fallback). Financial SIC
  6000-6499: ROIC_NOT_APPLICABLE_FINANCIAL. Operands: the facts invested_capital actually selected at each balance
  sheet (own end date and filing; `<item>.closing|opening`), the debt line actually used (total long-term, noncurrent
  [+ current maturities], noncurrent + DebtCurrent, short-term; a line without an operand was unreported and counted
  0 by that formula), a NODEBT lease substitute (finance_lease_*), or the NODEBT zero-debt assumption
  (`debt.closing|opening_zero_rule`, no filing). When the nearest fact alone does not pin an operand (two different
  ends equally near the balance-sheet date, or the traced facts do not give v2_factors' value) the value is null with
  ROIC_OPERAND_UNRESOLVED.
- roic (FQ) has period_basis TTM over the four quarters ending at the quarter end: the sum of the four consecutive
  standalone quarters' NOPAT (each EBIT * (1 - t), t from that quarter's tax / pretax by the FY rule) over the
  average of invested capital one year before the quarter end and at the quarter end, each > 0, else
  INVESTED_CAPITAL_UNAVAILABLE. Fewer than four consecutive quarters on file, a window not starting one year before
  the end, or a quarter without EBIT -> ROIC_TTM_INCOMPLETE; a quarter whose pretax/tax cannot be read by the FY rule
  -> ROIC_OPERAND_UNRESOLVED. Operands: every quarter's flows, then both balance sheets.

FQ standalone quarters (producer-side differencing): fiscal year (S, E) from the annual anchor facts; quarter ends
e1 < e2 < e3 are the ends of 10-Q YTD facts starting at S. Q1 = YTD(S, e1); Qn = YTD(S, en) - YTD(S, en-1);
Q4 = FY(S, E) - YTD(S, e3); minuend and subtrahend from the same concept. A missing component ->
YTD_COMPONENT_MISSING. The current (incomplete) fiscal year contributes its reported quarters.

Restatements: a fact whose period was reported earlier (same concept, unit, period; filed earlier) with another value
is restated; its operand keeps the superseding filing (the value used, latest filing wins) and `original` = the
filing that first reported the period. `original` is null (unconfirmed) when that filing cannot be placed in time
(not in submissions), when its first day holds two different rows, or when the fact comes from an amendment (*/A)
with no earlier row. A same-value re-report is not a restatement. Replay as of `as_of`: a row accepted after `as_of`
is dropped when an earlier public row of the same period exists (the earlier value stands); a late row with no
earlier one still gives NOT_PUBLIC_AS_OF. v1 evidence_refs list only the filings of the values used (not originals).
Screen display: the latest public value with a "restated" mark from `original` (owner 12/16); operating wiring and publication need a separate report.

Open questions (owner/Codex): whether amended filings (form) belong in row metadata; how many FY/FQ periods fit the 1.8 MB budget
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
  ["role","span","evidence","original"], `evidence_columns` = ["accession","published_at","hash"], `roles` = ROLES
  (<item>.value|minuend|subtrahend for flows, <item>.closing|opening for instants, the
  assumption roles debt.closing_zero_rule|opening_zero_rule, then "UNKNOWN").
- issuers[i] = {issuer_id, trends, guidance, growth}; guidance/growth as in v1. trends has exactly the keys
  status, reason, scope, currency, hashes, evidence, spans, periods, operands, grid. All indices are 0-based ints.
  - hashes: [sha256 hex]: distinct companyfacts hashes of the issuer.
  - evidence: [[accession, published_at]] when len(hashes) == 1 (hash = hashes[0]), else
    [[accession, published_at, hash index]]. accession is written without its 10-digit prefix ("YY-NNNNNN") exactly
    when that prefix equals the issuer_id; any other prefix (filing agent) keeps the full number; a full number with
    the issuer's prefix is invalid (one encoding). Lossless: decode "YY-NNNNNN" as issuer_id + "-" + it.
  - spans: [[start | null, end]] days as ints YYYYMMDD (decoded to ISO days); start null = a balance-sheet instant.
  - periods: [[frequency "FY"|"FQ", span index]] = the grid columns; the span start is never null.
  - operands: [[role index, span index | null (only for UNKNOWN), evidence index | null (only for an assumption
    role)]] or, for a restated fact, [..., original] with original = evidence index of the original filing (not the
    operand's own) or null = original unconfirmed. Evidence reached only as an original is valid. A row without
    original whose span and evidence equal the previous row's is written as its role index alone (always; the first
    row is never compacted).
  - grid: len(metrics) rows x len(periods) cells; a cell is null (no such row) or [value, reason, [operand entries]]
    or [value, reason, [operand entries], overrides]. Cells restore metric-major, then column order. An operand entry
    is an operand index, a run [first, count >= 3] (first, first+1, ...), or a reference [metric row, period column,
    offset, count >= 2] = that slice of the decoded operand list of an EARLIER cell in restore order (a TTM ROIC cell
    re-uses the quarters it shares with the previous one; its tax, pretax and invested-capital operands and the
    quarters before the first column are listed where first used). The entry form is the encoder's choice; the
    decoded list is what counts.
  - scope, currency: issuer-common values (those of the first row).
  - Left-out values of a cell (overrides object only when a value differs; a redundant or empty one is invalid):
    period_basis = "TTM" if metric roic and frequency FQ else frequency; period_start = span start, or for TTM
    (end - 1 year) + 1 day; period_end = span end (no override); scope/currency = the section's; unit = currency for
    revenue/fcf, currency + "/shares" for diluted_eps, "ratio" otherwise (from the cell's own currency); share_basis =
    "SPLIT_ADJUSTED" for diluted_eps else absent (override null = absent).
  - v1 evidence_refs of a cell = the distinct (accession, sha256, published_at) of its operands, sorted.
  - Not READY (or no rows): scope, currency null and every table/grid [].
  - Invalid: wrong keys/widths, an index out of range / not an int / bool, a duplicate entry in any table, an entry no
    cell reaches (hash, evidence, span, period column, operand), an operand repeated in one cell, an assumption role
    with evidence or a fact role without, an original on an assumption/UNKNOWN role or equal to the own evidence, an
    original not published strictly before the operand's own (superseding) filing, a run shorter than 3, a reference
  shorter than 2, to a later/absent cell or past its end, a span day that is not an int day, an uncompacted or
  compacted-first operand row, and in ANY evidence row (also one
    reached only as an original) a published_at that is not a UTC instant or is after as_of, or a hash that is not 64
    lowercase hex. Two roles pointing at the same evidence index are valid.
  Tiny example (revenue FY 1000; fcf FY 170 = OCF 210 - capex 40 of one 10-K; other metrics absent):
    "trends": {"status": "READY", "reason": null, "scope": "consolidated", "currency": "USD", "hashes": ["eee...e"],
      "evidence": [["26-000001", "2026-02-13T20:05:01Z"]], "spans": [[20250101, 20251231]],
      "periods": [["FY", 0]], "operands": [[0, 0, 0], 9, 12],
      "grid": [[[1000, null, [0]]], [null], [null], [[170, null, [1, 2]]], [null], [null]]}
  (roles 0 revenue.value, 9 operating_cash_flow.value, 12 capital_expenditure.value; test vector
  FORMAT_EXAMPLE_TRENDS; issuer_id 0000000042.) Size (uncompressed UTF-8): 504 synthetic issuers x 4 FY + 4 FQ, with
  quarterly balance sheets so TTM ROIC cells carry their operands: friendly 1,762,130 B; mixed worst-ish (two hashes,
  comparatives re-reported and annual ones restated, 8% facts missing, 12-13 digit flows) 1,784,921 B <= MAX_BYTES.
  Without references, runs, compact rows and int days: 1,982,882 / 1,868,034 B. The same worst-ish file with NO facts
  missing is 2,135,743 B (it was 1,846,816 B before TTM ROIC, also over): measure real data before wiring.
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
NINE_MONTH_MIN_DAYS = 240   # a YTD end at least this far from the fiscal start is the 9M boundary (never H1)
QUARTER_TOLERANCE_DAYS = vf.YTD_TOLERANCE_DAYS
FLOW_ITEMS = ('revenue', 'eps_diluted', 'ebit', 'operating_cash_flow', 'capital_expenditure', 'pretax_income',
              'income_tax')
INSTANT_ITEMS = ('equity', 'cash_and_equivalents') + vf.DEBT_ITEMS \
    + ('finance_lease_total', 'finance_lease_noncurrent', 'finance_lease_current')   # NODEBT lease substitute
UNKNOWN_ROLE = 'UNKNOWN'
# Operand roles: <v2_factors item>.<part>. A flow is `value` (one fact) or `minuend`/`subtrahend` (YTD differencing,
# Q4 = FY - 9M); a balance-sheet instant is `closing`/`opening`. Assumption roles (no filing; evidence null):
# `debt.<closing|opening>_zero_rule` = no debt line reported, rule NODEBT of v2_factors gave debt 0 (a lease
# substitute instead appears as finance_lease_* operands). UNKNOWN: legacy v1 input (roles not recorded).
ASSUMPTION_ROLES = ('debt.closing_zero_rule', 'debt.opening_zero_rule')
BASIS_ROLES = ('diluted_shares.basis',)   # the filing whose share basis split-adjusted EPS is restated to
ROLES = tuple(f'{i}.{p}' for i in FLOW_ITEMS for p in ('value', 'minuend', 'subtrahend')) \
    + tuple(f'{i}.{p}' for i in INSTANT_ITEMS for p in ('closing', 'opening')) + ASSUMPTION_ROLES + BASIS_ROLES + (UNKNOWN_ROLE,)
CELL_COLUMNS = ('value', 'reason', 'operands')            # optional 4th element: overrides object
OPERAND_COLUMNS = ('role', 'span', 'evidence', 'original')   # optional 4th element: restated operand only
EVIDENCE_COLUMNS = ('accession', 'published_at', 'hash')   # `hash` present only when the issuer has >1 hash
TRENDS_V2_KEYS = ('status', 'reason', 'scope', 'currency', 'hashes', 'evidence', 'spans', 'periods', 'operands', 'grid')
OVERRIDES = ('period_basis', 'period_start', 'scope', 'currency', 'unit', 'share_basis')

# Row-level reasons (value null).
REASONS = ('SEC_FACT_MISSING', 'YTD_COMPONENT_MISSING', 'QUARTER_EPS_NOT_REPORTED', 'REVENUE_NONPOSITIVE',
           'INVESTED_CAPITAL_UNAVAILABLE', 'ROIC_NOT_APPLICABLE_FINANCIAL',
           'PUBLICATION_TIME_UNRESOLVED', 'NOT_PUBLIC_AS_OF', 'ROIC_OPERAND_UNRESOLVED', 'ROIC_TTM_INCOMPLETE',
           'EPS_SPLIT_BASIS_UNRESOLVED', 'FCF_CAPEX_UNRESOLVED')
SHARE_BASIS = 'SPLIT_ADJUSTED'   # every diluted_eps row: restated to the latest fiscal year's share basis (rule SPLIT)
ASSUMED = 'ASSUMED'   # internal filing marker of an assumption operand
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
        group = payload.get('facts', {}).get(taxonomy) if isinstance(payload.get('facts'), dict) else None
        self.group, self._histories = group if isinstance(group, dict) else {}, {}
        self.currency, self.times, self.sha, self.as_of = currency, times, sha, as_of
        self.financial = vf.profile_for_sic(sic) == 'FINANCIAL'
        self.basis_end, self.all_quarters = None, []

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
                if n == 0 and (quarter_end - start).days > 120:
                    previous = quarter_end   # Q1 YTD missing: a 6/9-month total is a boundary, never a quarter
                    continue
                out.append((start, previous, quarter_end, None))
                previous = quarter_end
            nine = ends[-1] if ends and (ends[-1] - start).days >= NINE_MONTH_MIN_DAYS else None
            if end is not None and nine is not None and (end - nine).days <= 120:
                out.append((start, nine, end, end))   # Q4 = FY - 9M, whatever earlier boundaries are missing
        return out

    # ---- evidence ----
    def _operands(self, operands):
        """[(role, start|None, end, filing, original)] in computation order -> operand dicts (one per operand, duplicates
        of a filing kept: two roles may share it). An assumption operand (filing ASSUMED) has no filing: accession,
        sha256 and published_at None. `original` (key present only for a restated fact): the filing that first reported
        the period, or None when that original cannot be confirmed."""
        out = []
        for role, start, end, filing, original in operands:
            entry = {'role': role, 'period_start': None if start is None else start.isoformat(),
                     'period_end': end.isoformat(), 'accession': None, 'sha256': None, 'published_at': None}
            if filing != ASSUMED:
                accn = _accession(filing[0]) if filing else None
                when = self.times.get(accn) if accn else None
                if when is None:
                    raise _Missing('PUBLICATION_TIME_UNRESOLVED')
                if when > self.as_of:
                    raise _Missing('NOT_PUBLIC_AS_OF')
                entry.update(accession=accn, sha256=self.sha, published_at=when)
            if original is not False:
                entry['original'] = self._original_ref(original)
            out.append(entry)
        return out

    def _original_ref(self, filing):
        accn = _accession(filing[0]) if filing else None
        when = self.times.get(accn) if accn else None
        if when is None or when > self.as_of:
            return None   # the original filing cannot be placed in time: original unconfirmed
        return {'accession': accn, 'sha256': self.sha, 'published_at': when}

    def _history(self, item, n, key):
        """[(filed, accession, value, form)] of every companyfacts row of concept n of `item` for period `key` that
        v2_factors._Facts._table would read (same unit, cutoff, form and span rules), before its latest-filing-wins."""
        concept = self.f.concepts[item][n]
        cache = self._histories.setdefault((item, n), None)
        if cache is None:
            cache = self._histories[(item, n)] = {}
            node = self.group.get(concept)
            rows = node.get('units', {}).get(self.f._unit(item)) \
                if isinstance(node, dict) and isinstance(node.get('units'), dict) else None
            instant = item in vf.INSTANT_ITEMS
            for row in rows if isinstance(rows, list) else ():
                if not isinstance(row, dict):
                    continue
                form, filed, value, end = row.get('form'), vf._day(row.get('filed')), row.get('val'), vf._day(row.get('end'))
                if end is None or filed is None or filed > self.f.cutoff or not vf._finite(value):
                    continue
                if instant:
                    if form not in vf.INSTANT_FORMS or row.get('start') is not None and vf._day(row.get('start')) is not None:
                        continue
                    k = (None, end)
                else:
                    start = vf._day(row.get('start'))
                    if start is None:
                        continue
                    days = (end - start).days
                    if not (vf.ANNUAL_DAYS[0] <= days <= vf.ANNUAL_DAYS[1] and form in vf.ANNUAL_FORMS
                            or vf.YTD_DAYS[0] <= days <= vf.YTD_DAYS[1] and form in vf.QUARTER_FORMS):
                        continue
                    k = (start, end)
                accn = row.get('accn') if isinstance(row.get('accn'), str) else None
                cache.setdefault(k, []).append((filed, accn, value, form))
        return cache.get(key, [])

    def _restatement(self, item, n, key, kept):
        """False: not restated. Else the original filing (accession, filed) of a restated fact, or None (unconfirmed).
        Restated = an earlier-filed row of the same concept and period has another value (the kept, latest filing
        supersedes it), or the kept filing is an amendment (form */A) and no earlier row exists. The original is the
        earliest-filed row; two rows of that day with different values or filings leave it unconfirmed."""
        if kept is None:
            return False
        rows = self._history(item, n, key)
        value = self.f.items[item][n][key]
        earlier = [r for r in rows if r[0] < kept[1]]
        if earlier:
            if all(r[2] == value for r in earlier):
                return False
            first = min(r[0] for r in earlier)
            day = {(r[1], r[2]) for r in earlier if r[0] == first}
            if len(day) != 1:
                return None
            return (next(iter(day))[0], first)
        forms = {r[3] for r in rows if r[0] == kept[1] and r[1] == kept[0]}
        return None if any(isinstance(f, str) and f.endswith('/A') for f in forms) else False

    def _op(self, item, part, hit, n):
        key = (hit[1], hit[2])
        filing = self.f.sources[item][n].get(key)
        return (f'{item}.{part}', hit[1], hit[2], filing, self._restatement(item, n, key, filing))

    # ---- one concept per value ----
    def fy_flow(self, item, start, end, magnitude=False):
        for n, table in enumerate(self.f.items[item]):
            hit = self.f.annual(item, end, [table])
            if hit is not None and abs((hit[1] - start).days) <= QUARTER_TOLERANCE_DAYS:
                return (abs(hit[0]) if magnitude else hit[0]), [self._op(item, 'value', hit, n)]
        raise _Missing('SEC_FACT_MISSING')

    def fq_flow(self, item, start, previous, end, fy_end, magnitude=False):
        partial = False
        for n, table in enumerate(self.f.items[item]):
            one = [table]
            if fy_end is not None:
                cur = self.f.annual(item, fy_end, one)
                cur = cur if cur is not None and abs((cur[1] - start).days) <= QUARTER_TOLERANCE_DAYS else None
            else:
                cur = self.f.ytd(item, start, end, one)
            if cur is None:
                continue
            if previous is None:
                return (abs(cur[0]) if magnitude else cur[0]), [self._op(item, 'value', cur, n)]
            prev = self.f.ytd(item, start, previous, one)
            if prev is None:
                partial = True
                continue
            a, b = cur[0], prev[0]
            if magnitude:
                if a < 0 < b or b < 0 < a:
                    raise _Missing('FCF_CAPEX_UNRESOLVED')   # one span positive, the other negative: sign unknown
                a, b = abs(a), abs(b)
            return _number(a - b), [self._op(item, 'minuend', cur, n),
                                               self._op(item, 'subtrahend', prev, n)]
        raise _Missing('YTD_COMPONENT_MISSING' if partial else 'SEC_FACT_MISSING')

    def flow(self, item, period, magnitude=False):
        kind, start, previous, end, fy_end = period
        return self.fy_flow(item, start, end, magnitude) if kind == 'FY' \
            else self.fq_flow(item, start, previous, end, fy_end, magnitude)

    def eps(self, period):
        value, refs = self._eps_reported(period)
        return self._split_adjust(value, refs)

    def _split_adjust(self, value, refs):
        """Restate a reported diluted EPS to the share basis of the latest fiscal year (v2_factors rule SPLIT,
        `_Company.share_factor`): divide by the factor linking the EPS filing to the basis filing. A filing already on
        that basis (the split restated by the filer) gives 1, so a split is never applied twice. No confirmed link ->
        EPS_SPLIT_BASIS_UNRESOLVED. A factor other than 1 adds the basis filing as operand `diluted_shares.basis`."""
        company = vf._Company(self.f, self.basis_end)
        basis = company._basis()
        factor = company.share_factor(refs[0][3], basis)
        if factor is None or not vf._finite(factor) or factor <= 0:
            raise _Missing('EPS_SPLIT_BASIS_UNRESOLVED')
        if factor == 1.0:
            return value, refs
        hit = self.f.annual('diluted_shares', self.basis_end) or self.f.annual('eps_diluted', self.basis_end)
        if hit is None or basis is None:
            raise _Missing('EPS_SPLIT_BASIS_UNRESOLVED')
        return vf._round(value / factor), refs + [('diluted_shares.basis', hit[1], hit[2], basis, False)]

    def _eps_reported(self, period):
        kind, start, previous, end, fy_end = period
        if kind == 'FY':
            return self.fy_flow('eps_diluted', start, end)
        if fy_end is not None:
            raise _Missing('QUARTER_EPS_NOT_REPORTED')
        first = start if previous is None else previous + timedelta(days=1)
        for n, table in enumerate(self.f.items['eps_diluted']):
            hit = self.f.ytd('eps_diluted', first, end, [table])
            if hit is not None and (hit[2] - hit[1]).days <= 100:
                return hit[0], [self._op('eps_diluted', 'value', hit, n)]
        raise _Missing('QUARTER_EPS_NOT_REPORTED' if previous is not None else 'SEC_FACT_MISSING')

    def fcf(self, period):
        ocf, a = self.flow('operating_cash_flow', period)
        capex, b = self.flow('capital_expenditure', period, magnitude=True)
        return _number(ocf - capex), a + b

    def margin(self, numerator, period):
        num, a = numerator(period)
        revenue, b = self.flow('revenue', period)
        if revenue <= 0:
            raise _Missing('REVENUE_NONPOSITIVE')
        return vf._round(num / revenue), a + b

    # ---- invested capital: the facts v2_factors._Company.invested_capital actually selected ----
    def _instant(self, item, target, part):
        """(value, operand) of v2_factors._Facts.instant(item, target): the first concept with a fact within
        YEAR_TOLERANCE_DAYS, nearest end. None when not reported. Two different ends equally near -> the nearest fact
        alone does not pin the operand: ROIC_OPERAND_UNRESOLVED."""
        for n, table in enumerate(self.f.items[item]):
            hits = sorted((abs((end - target).days), end) for (_, end) in table
                          if abs((end - target).days) <= vf.YEAR_TOLERANCE_DAYS)
            if hits:
                if len(hits) > 1 and hits[1][0] == hits[0][0]:
                    raise _Missing('ROIC_OPERAND_UNRESOLVED')
                end = hits[0][1]
                return table[(None, end)], self._op(item, part, (None, None, end), n)
        return None

    def _debt(self, target, part):
        """(debt, operands) following v2_factors._Company.debt_at, then rule NODEBT (debt_rule); None when neither
        gives a debt (then invested_capital is None as well). A debt_at line without an operand was not reported and
        counts as 0 in that formula (which lines that is follows from the operands present: total long-term [+ short];
        noncurrent [+ current maturities] [+ short]; noncurrent + DebtCurrent; short alone), so it is not written."""
        inst = lambda item: self._instant(item, target, part)
        total = inst('debt_total_long_term')
        if total is not None:
            long_term, ops = total[0], [total[1]]
        else:
            noncurrent, current = inst('debt_noncurrent'), inst('debt_current_maturities')
            if current is None and noncurrent is not None:
                combined = inst('debt_current_total')
                if combined is not None:
                    return noncurrent[0] + combined[0], [noncurrent[1], combined[1]]
            if noncurrent is None:
                long_term, ops = None, []
            else:
                long_term = noncurrent[0] + (current[0] if current is not None else 0.0)
                ops = [noncurrent[1]] + ([current[1]] if current is not None else [])
        short = inst('debt_short_term')
        if long_term is not None or short is not None:
            ops = ops + ([short[1]] if short is not None else [])
            return (long_term if long_term is not None else 0.0) + (short[0] if short is not None else 0.0), ops
        debt = vf._Company(self.f, target).debt_rule(target)
        if debt is None:
            return None
        lease_total = inst('finance_lease_total')
        parts = (inst('finance_lease_noncurrent'), inst('finance_lease_current'))
        if lease_total is None and all(p is None or p[0] == 0 for p in parts):
            return 0.0, [(f'debt.{part}_zero_rule', None, target, ASSUMED, False)]
        if lease_total is not None:
            return float(lease_total[0]), [lease_total[1]]
        return float(parts[0][0] + parts[1][0]), [parts[0][1], parts[1][1]]

    def _invested_capital(self, target, part, expected):
        """Operands of invested capital = equity + debt - cash at one balance sheet. The traced operands must give the
        value v2_factors computed (`expected`), else the operands are not pinned: ROIC_OPERAND_UNRESOLVED."""
        equity, debt, cash = (self._instant('equity', target, part), self._debt(target, part),
                              self._instant('cash_and_equivalents', target, part))
        if None in (equity, debt, cash):
            raise _Missing('ROIC_OPERAND_UNRESOLVED')
        value = equity[0] + debt[0] - cash[0]
        if not math.isclose(value, expected, rel_tol=1e-12, abs_tol=1e-9):
            raise _Missing('ROIC_OPERAND_UNRESOLVED')
        return [equity[1]] + debt[1] + [cash[1]]

    def roic_fy(self, start, end):
        if self.financial:
            raise _Missing('ROIC_NOT_APPLICABLE_FINANCIAL')
        ebit, refs = self.fy_flow('ebit', start, end)
        rate, more = self._tax_rate(('FY', start, None, end, None))
        refs = refs + more
        company = vf._Company(self.f, end)
        closing, opening = company.invested_capital(0), company.invested_capital(1)
        if closing is None or opening is None:
            raise _Missing('INVESTED_CAPITAL_UNAVAILABLE')
        refs = refs + self._invested_capital(company.end(0), 'closing', closing) \
            + self._invested_capital(company.end(1), 'opening', opening)
        return vf._round(ebit * (1.0 - rate) / ((closing + opening) / 2.0)), refs

    def _nopat_quarter(self, quarter):
        """NOPAT of one standalone quarter: EBIT * (1 - t), t = income tax / pretax income of the same quarter clamped
        to TAX_RATE_BOUNDS when pretax > 0, else DEFAULT_TAX_RATE (the FY rule applied to the quarter)."""
        period = ('FQ',) + quarter
        try:
            ebit, refs = self.flow('ebit', period)
        except _Missing:
            raise _Missing('ROIC_TTM_INCOMPLETE') from None
        rate, more = self._tax_rate(period)
        return ebit * (1.0 - rate), refs + more

    def _tax_rate(self, period):
        """(t, operands) of NOPAT for one period (#796): pretax income of the period must be reported. Pretax > 0 ->
        income tax / pretax clamped to TAX_RATE_BOUNDS (the income tax must be reported); pretax <= 0 (confirmed) ->
        DEFAULT_TAX_RATE with the pretax operand as its evidence. Pretax or (with pretax > 0) income tax missing ->
        ROIC_OPERAND_UNRESOLVED: no silent 21%."""
        try:
            pretax, a = self.flow('pretax_income', period)
        except _Missing:
            raise _Missing('ROIC_OPERAND_UNRESOLVED') from None
        if pretax <= 0:
            return vf.DEFAULT_TAX_RATE, a
        try:
            tax, b = self.flow('income_tax', period)
        except _Missing:
            raise _Missing('ROIC_OPERAND_UNRESOLVED') from None
        return min(vf.TAX_RATE_BOUNDS[1], max(vf.TAX_RATE_BOUNDS[0], tax / pretax)), a + b

    def roic_fq(self, period):
        """TTM ROIC at a quarter end (owner 12/16, #796): the sum of the NOPAT of the four consecutive standalone
        quarters ending at it, over the average of invested capital one year before the quarter end (the TTM window's
        opening) and at the quarter end, each > 0. Fewer than four consecutive quarters, or a quarter without EBIT ->
        ROIC_TTM_INCOMPLETE."""
        if self.financial:
            raise _Missing('ROIC_NOT_APPLICABLE_FINANCIAL')
        end = period[3]
        index = [q[2] for q in self.all_quarters].index(end)
        window = self.all_quarters[index - 3:index + 1] if index >= 3 else []
        if len(window) != 4 or any((b[2] - a[2]).days > 120 for a, b in zip(window, window[1:])):
            raise _Missing('ROIC_TTM_INCOMPLETE')
        first = window[0][1] + timedelta(days=1) if window[0][1] is not None else window[0][0]
        if abs((first - (vf._shift_years(end, 1) + timedelta(days=1))).days) > QUARTER_TOLERANCE_DAYS:
            raise _Missing('ROIC_TTM_INCOMPLETE')
        total, refs = 0.0, []
        for quarter in window:
            nopat, more = self._nopat_quarter(quarter)
            total, refs = total + nopat, refs + more
        company = vf._Company(self.f, end)
        closing, opening = company.invested_capital(0), company.invested_capital(1)
        if closing is None or opening is None:
            raise _Missing('INVESTED_CAPITAL_UNAVAILABLE')
        refs = refs + self._invested_capital(company.end(0), 'closing', closing) \
            + self._invested_capital(company.end(1), 'opening', opening)
        return vf._round(total / ((closing + opening) / 2.0)), refs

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
            out['share_basis'] = SHARE_BASIS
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
                value, filings = self.roic_fq(period)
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


def _exclude_late_restatements(facts, times, stamp):
    """Replay as of `stamp`: a companyfacts row whose filing was accepted after `stamp` is dropped when the same
    concept, unit and period also has a row whose filing was accepted by `stamp` (a later restatement or re-report is
    not part of that-time data; the earlier value stands). A late row with no earlier public row is kept, so its value
    stays null with NOT_PUBLIC_AS_OF. Rows of unknown acceptance time are kept. Mutates the parsed payload."""
    groups = facts.get('facts') if isinstance(facts.get('facts'), dict) else {}
    for group in groups.values():
        for node in group.values() if isinstance(group, dict) else ():
            units = node.get('units') if isinstance(node, dict) else None
            for unit, rows in units.items() if isinstance(units, dict) else ():
                if not isinstance(rows, list):
                    continue
                when = [times.get(_accession(r.get('accn'))) if isinstance(r, dict) else None for r in rows]
                public = {(r.get('start'), r.get('end')) for r, w in zip(rows, when) if w is not None and w <= stamp}
                units[unit] = [r for r, w in zip(rows, when)
                               if not (w is not None and w > stamp and (r.get('start'), r.get('end')) in public)]
    return facts


def _drop_unpublished_share_links(facts, times, stamp):
    """Facts that link an EPS filing to the share basis (`share_factor`: split ratios vf.SPLIT_RATIO_CONCEPTS and every
    diluted-share concept of vf.CONCEPTS, any taxonomy) must be public by `stamp`, or an unconfirmed filing could act
    as a bridge: a row whose filing was accepted after `stamp`, or whose acceptance time is unknown and filed date is
    not before `stamp`'s day, is dropped (the link then stays EPS_SPLIT_BASIS_UNRESOLVED). Mutates the parsed payload."""
    groups = facts.get('facts') if isinstance(facts.get('facts'), dict) else {}
    for taxonomy, group in groups.items():
        if not isinstance(group, dict):
            continue
        concepts = tuple(vf.CONCEPTS.get(taxonomy, {}).get('diluted_shares', ()))
        if taxonomy == 'us-gaap':
            concepts += vf.SPLIT_RATIO_CONCEPTS
        for concept in concepts:
            node = group.get(concept)
            units = node.get('units') if isinstance(node, dict) else None
            for unit, rows in units.items() if isinstance(units, dict) else ():
                if not isinstance(rows, list):
                    continue
                keep = []
                for r in rows:
                    when = times.get(_accession(r.get('accn'))) if isinstance(r, dict) else None
                    filed = r.get('filed') if isinstance(r, dict) else None
                    if when is not None and when <= stamp or when is None and isinstance(filed, str) and filed < stamp[:10]:
                        keep.append(r)
                units[unit] = keep


def _section(status, reason, rows=()):
    return {'status': status, 'reason': reason, 'rows': list(rows)}


def build_trends(*, cik, companyfacts_body, submissions_bodies, as_of, fy_years=DEFAULT_FY_YEARS,
                 fq_quarters=DEFAULT_FQ_QUARTERS, operands=False):
    """The `trends` section of one issuer from its SEC companyfacts bytes and submissions bytes (main document first,
    then any `filings.files` pages). Never raises for bad content: INVALID_INPUT / NO_ANNUAL_SEC_FINANCIALS.
    operands=True adds to every row `operands`: [{role, period_start, period_end, accession, sha256, published_at
    [, original]}] in computation order (input of build_document_v2; build_document drops it)."""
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
        facts = _exclude_late_restatements(facts, times, stamp)
        _drop_unpublished_share_links(facts, times, stamp)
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
        issuer.basis_end, issuer.all_quarters = years[-1][1], quarters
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
    unique = {_ev_key(o): o for o in operands if o['accession'] is not None}   # assumption operands: no filing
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
            'currency': currency, 'unit': unit, 'share_basis': SHARE_BASIS if metric == 'diluted_eps' else None}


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


_FULL_ACCESSION = re.compile(r'([0-9]{10})-([0-9]{2}-[0-9]{6})')
_SHORT_ACCESSION = re.compile(r'[0-9]{2}-[0-9]{6}')


def _pack_accession(accession, issuer_id):
    """Lossless: an accession whose 10-digit prefix equals the issuer's CIK exactly is written without it
    ("YY-NNNNNN"); any other prefix (a filing agent) keeps the full number. A text that already has the short form is
    not representable (it would decode with the issuer prefix)."""
    full = _FULL_ACCESSION.fullmatch(accession)
    if full and full.group(1) == issuer_id:
        return full.group(2)
    _need(_SHORT_ACCESSION.fullmatch(accession) is None)
    return accession


def _unpack_accession(text, issuer_id):
    _need(type(text) is str)
    if _SHORT_ACCESSION.fullmatch(text):
        return f'{issuer_id}-{text}'
    full = _FULL_ACCESSION.fullmatch(text)
    _need(full is None or full.group(1) != issuer_id)   # one encoding: the issuer prefix is always left out
    return text


def _encode_trends(trends, operand_lists, issuer_id):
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
    earlier = []   # (metric row, period column, operand index list) of the cells already written, restore order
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

            def filing(ref):
                if ref is None:
                    return None
                return evidence.add([_pack_accession(ref['accession'], issuer_id), ref['published_at'],
                                     hashes.add(ref['sha256'])])
            for op in ops:
                if op['role'] == UNKNOWN_ROLE:
                    span = None
                else:
                    span = spans.add([op['period_start'], op['period_end']])
                e = None if op['role'] in ASSUMPTION_ROLES else filing(op)
                entry = [ROLES.index(op['role']), span, e]
                if 'original' in op:
                    entry.append(filing(op['original']))
                i = operands.add(entry)
                _need(i not in idx)
                idx.append(i)
            cell = [row['value'], row['reason'], _reference_operands(idx, earlier)]
            earlier.append((m, p, idx))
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
            'hashes': hashes.rows, 'evidence': entries, 'spans': [[_pack_day(d) for d in s] for s in spans.rows],
            'periods': periods.rows,
            'operands': _compact_operands(operands.rows), 'grid': grid}


def _pack_day(text):
    """ISO day "YYYY-MM-DD" -> int YYYYMMDD (null stays null)."""
    return None if text is None else int(text.replace('-', ''))


def _unpack_day(value):
    if value is None:
        return None
    _need(type(value) is int and 10000101 <= value <= 99991231)
    text = f'{value // 10000:04d}-{value // 100 % 100:02d}-{value % 100:02d}'
    _need(_day_ok(text))
    return text


def _compact_operands(rows):
    """Operand table rows: a row without `original` whose span and evidence equal those of the row before it is
    written as its role index alone (one encoding: such a row is never written in full)."""
    out = []
    for n, row in enumerate(rows):
        prev = rows[n - 1] if n else None
        out.append(row[0] if prev is not None and len(row) == 3 and row[1:3] == prev[1:3] else row)
    return out


def _expand_operands(rows):
    _need(type(rows) is list)
    out = []
    for row in rows:
        if type(row) is int:
            _need(bool(out))
            row = [row, out[-1][1], out[-1][2]]
        else:
            _need(type(row) is list and len(row) in (3, 4)
                  and not (out and len(row) == 3 and row[1:3] == out[-1][1:3]))   # must have been compacted
        out.append(row)
    return out


def _reference_operands(idx, earlier):
    """Cell operand list with references: each maximal stretch of >= 2 operand indices that appears, in the same
    order, inside the list of an earlier cell (restore order) becomes [metric row, period column, offset, count] when
    that is shorter as JSON; other indices stay ints. Lossless (option 1 of #793 7756226321, Codex 7756319804): a TTM
    ROIC cell re-uses the quarters it shares with the previous TTM cell, a quarter's EBIT operands those of its
    operating-margin cell; tax, pretax and both invested-capital ends of a cell, and the quarters before the first
    displayed one, stay listed where they first occur."""
    out, i = [], 0
    while i < len(idx):
        best = None
        for m, p, prior in earlier:
            for j, x in enumerate(prior):
                if x != idx[i]:
                    continue
                n = 1
                while i + n < len(idx) and j + n < len(prior) and prior[j + n] == idx[i + n]:
                    n += 1
                if n >= 2 and (best is None or n > best[3]):
                    best = [m, p, j, n]
        if best is not None and len(json.dumps(best, separators=(',', ':'))) \
                < len(json.dumps(idx[i:i + best[3]], separators=(',', ':'))):
            out.append(best)
            i += best[3]
        else:
            out.append(idx[i])
            i += 1
    return _runs(out)


def _runs(entries):
    """Each stretch of >= 3 consecutive ascending operand indices (k, k+1, ...) among the int entries becomes
    [first, count] (general run-length addition to the references; shorter as JSON from 3 on)."""
    out, i = [], 0
    while i < len(entries):
        n = 1
        if type(entries[i]) is int:
            while i + n < len(entries) and type(entries[i + n]) is int and entries[i + n] == entries[i] + n:
                n += 1
        if n >= 3:
            out.append([entries[i], n])
        else:
            n = 1
            out.append(entries[i])
        i += n
    return out


def _cell_indices(entries, expanded, size):
    """Operand indices of one cell from its encoded list: ints, runs [first, count >= 3] and references
    [metric row, period column, offset, count >= 2] into the decoded list of an EARLIER cell (`expanded`, keyed by
    (row, column), filled in restore order). `size` = length of the operand table: a run must end inside it and the
    decoded list may never grow past it (a cell lists each operand once), both checked BEFORE the list is extended.
    Bad shape, an out-of-table run, an over-long list or a reference to a later/absent cell -> INVALID."""
    _need(type(entries) is list and len(entries) <= size)
    idx = []
    for entry in entries:
        if type(entry) is list and len(entry) == 2:
            _need(all(type(x) is int for x in entry) and entry[1] >= 3 and entry[0] >= 0
                  and entry[0] + entry[1] <= size and len(idx) + entry[1] <= size)
            idx.extend(range(entry[0], entry[0] + entry[1]))
        elif type(entry) is list:
            _need(len(entry) == 4 and all(type(x) is int for x in entry))
            prior = expanded.get((entry[0], entry[1]))
            _need(prior is not None and entry[3] >= 2 and 0 <= entry[2] and entry[2] + entry[3] <= len(prior)
                  and len(idx) + entry[3] <= size)
            idx.extend(prior[entry[2]:entry[2] + entry[3]])
        else:
            _need(len(idx) + 1 <= size)
            idx.append(entry)
    return idx


def expand_tables(trends):
    """Readable view of an encoded schema-2 trends section (tests, debugging): spans as ISO days, the operand table
    with every compacted row written out, and each grid cell's operand list as plain indices. No other validation."""
    out = dict(trends, spans=[[_unpack_day(d) for d in s] for s in trends['spans']],
               operands=_expand_operands(trends['operands']))
    expanded, grid = {}, []
    for m, line in enumerate(trends['grid']):
        new = []
        for p, cell in enumerate(line):
            if cell is None:
                new.append(None)
                continue
            idx = expanded[(m, p)] = _cell_indices(cell[2], expanded, len(out['operands']))
            new.append([cell[0], cell[1], idx] + list(cell[3:]))
        grid.append(new)
    out['grid'] = grid
    return out


def _index_ok(value, size):
    return type(value) is int and 0 <= value < size


def _unique(entries):
    _need(len({json.dumps(e) for e in entries}) == len(entries))   # no duplicate dictionary entries


def _decode_trends(trends, issuer_id, as_of):
    """Rows (v1 keys + `operands`) of a schema-2 trends section; bad shape, index, duplicate or unreferenced entry ->
    ValueError(INVALID). Every evidence row (also one reached only as an `original`, which the v1 projection drops) must
    have a well-formed published_at <= as_of and a well-formed hash, and an original must precede the filing that
    supersedes it. Values are checked afterwards on the v1 projection."""
    _need(type(trends) is dict and tuple(sorted(trends)) == tuple(sorted(TRENDS_V2_KEYS)))
    hashes, evidence, spans, periods, operands, grid = (trends[k] for k in TRENDS_V2_KEYS[4:])
    _need(all(type(t) is list for t in (hashes, evidence, spans, periods, operands, grid)))
    operands = _expand_operands(operands)
    _need(all(type(s) is list and len(s) == 2 for s in spans))
    spans = [[_unpack_day(d) for d in s] for s in spans]
    base = {'status': trends['status'], 'reason': trends['reason']}
    if not periods:
        _need(trends['scope'] is None and trends['currency'] is None
              and not (hashes or evidence or spans or operands or grid))
        return dict(base, rows=[])
    for table in (hashes, evidence, spans, periods, operands):
        _unique(table)
    _need(all(type(h) is str and re.fullmatch(r'[a-f0-9]{64}', h) is not None for h in hashes)
          and (len(hashes) == 0) == (len(evidence) == 0))
    width = 2 if len(hashes) == 1 else 3
    for e in evidence:
        _need(type(e) is list and len(e) == width and type(e[0]) is str and _instant_ok(e[1]) and e[1] <= as_of
              and (width == 2 or _index_ok(e[2], len(hashes))))
    accessions = [_unpack_accession(e[0], issuer_id) for e in evidence]
    _need(width == 2 or {e[2] for e in evidence} == set(range(len(hashes))))
    for span in spans:
        _need(type(span) is list and len(span) == 2 and (span[0] is None or _day_ok(span[0])) and _day_ok(span[1])
              and (span[0] is None or span[0] <= span[1]))
    for period in periods:
        _need(type(period) is list and len(period) == 2 and period[0] in ('FY', 'FQ') and _index_ok(period[1], len(spans))
              and spans[period[1]][0] is not None)
    for op in operands:
        _need(type(op) is list and len(op) in (3, 4) and _index_ok(op[0], len(ROLES)))
        role = ROLES[op[0]]
        _need(op[1] is None if role == UNKNOWN_ROLE else _index_ok(op[1], len(spans)))
        _need(op[2] is None if role in ASSUMPTION_ROLES else _index_ok(op[2], len(evidence)))
        # original: only on a fact operand; an evidence index of another filing, or null = original unconfirmed
        _need(len(op) == 3 or role not in ASSUMPTION_ROLES + (UNKNOWN_ROLE,)
              and (op[3] is None or _index_ok(op[3], len(evidence)) and op[3] != op[2]
                   and evidence[op[3]][1] < evidence[op[2]][1]))   # the original precedes the superseding filing
    used_spans = {p[1] for p in periods} | {o[1] for o in operands if o[1] is not None}
    used_evidence = {o[2] for o in operands if o[2] is not None} | {o[3] for o in operands if len(o) == 4 and o[3] is not None}
    _need(used_spans == set(range(len(spans))) and used_evidence == set(range(len(evidence))))
    _need(len(grid) == len(METRICS) and all(type(line) is list and len(line) == len(periods) for line in grid))
    rows, used_ops, used_periods, expanded = [], set(), set(), {}   # expanded: decoded cell lists, restore order
    for m, (metric, line) in enumerate(zip(METRICS, grid)):
        for p, cell in enumerate(line):
            if cell is None:
                continue
            _need(type(cell) is list and len(cell) in (3, 4) and type(cell[2]) is list)
            idx = expanded[(m, p)] = _cell_indices(cell[2], expanded, len(operands))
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

            def ref(e):
                return {'accession': None, 'sha256': None, 'published_at': None} if e is None else \
                    {'accession': accessions[e], 'sha256': hashes[0 if width == 2 else evidence[e][2]],
                     'published_at': evidence[e][1]}
            for i in idx:
                role, op_span, e = operands[i][:3]
                op_start, op_end = (None, None) if op_span is None else spans[op_span]
                op = dict({'role': ROLES[role], 'period_start': op_start, 'period_end': op_end}, **ref(e))
                if len(operands[i]) == 4:
                    op['original'] = None if operands[i][3] is None else ref(operands[i][3])
                ops.append(op)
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
    _need(type(doc) is dict and doc.get('schema') == SCHEMA_V2 and type(doc.get('issuers')) is list
          and _instant_ok(doc.get('as_of')))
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
            _need(_cik_ok(issuer['issuer_id']))
            out.append(dict(issuer, trends=_decode_trends(issuer['trends'], issuer['issuer_id'], doc['as_of'])))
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
                        'trends': _encode_trends(trends, operands_by_issuer.get(issuer['issuer_id']), issuer['issuer_id']),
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
