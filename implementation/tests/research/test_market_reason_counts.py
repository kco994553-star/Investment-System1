"""Offline regression cases for counts-only full-market research output."""
from collections import Counter
import json
import unittest

from investment_system.research.common_classification.market_candidates import (
    PRIMARY_REASONS, classify_market,
)
from investment_system.research.common_classification.subindustry import load_dictionary


class MarketReasonCountsTest(unittest.TestCase):
    def test_scope_priority_tags_and_exceptions(self):
        master, issuers, proof = [], [], {}

        def add(symbol, sic, kind, currency="USD", tags=("CA", "A0", "10-K/A")):
            cik = str(len(issuers) + 1).zfill(10)
            row = dict(cik=cik, sic=sic, listings=[dict(ticker=symbol, exchange="NASDAQ")])
            if tags:
                row.update(zip(("incorporation_code", "business_address_code", "recent_reporting_form"), tags))
            issuers.append(row)
            master.append(("NAS", symbol, "2", currency, "N"))
            if kind:
                proof["NAS", symbol, cik] = {kind}
            return row

        known = add("FULL", "7372", "COMMON")
        known["listings"].append(dict(ticker="SECOND", exchange="NASDAQ"))
        master.extend([("NAS", "SECOND", "2", "USD", "N"), ("NAS", "NO-LINK", "2", "USD", "N")])
        add("NO-SIC", None, "WARRANT", tags=("A0", "XX", "20-F/A"))
        add("HELD", "6321", None, tags=("XX", None, "40-F"))
        add("ONE-SECTOR", "7990", "WARRANT", tags=("new-code", "CA", "6-K"))
        add("EXCLUDED", "7372", "WARRANT", tags=None)
        add("UNMAPPED", "0000", "COMMON")
        add("CURRENCY", "7372", "COMMON", "EUR")
        rows, counts = classify_market(master, issuers, proof)
        self.assertEqual(counts["stock_rows"], 9)
        by_tag = counts["stock_rows_by_tag"]
        self.assertEqual(by_tag["incorporation"], dict(US=4, CA=1, SOURCE_UNKNOWN=1, UNMAPPED=1,
                                                        MISSING=1, UNLINKED=1))
        self.assertEqual(by_tag["headquarters"], dict(CA=4, US=1, SOURCE_UNKNOWN=1, MISSING=2, UNLINKED=1))
        self.assertEqual(by_tag["reporting_form"], {"10-K": 4, "20-F": 1, "40-F": 1, "OTHER": 3})
        for scope, unverified in (("strict", 1), ("issuer_candidate", 0)):
            summary = counts[scope]
            histogram = summary["unclassified_reason_rows"]
            self.assertEqual(histogram, dict(zip(PRIMARY_REASONS, [1, 1, 1, 1, unverified, 1])))
            self.assertEqual(summary["unclassified_reason_exceptions"], {"SIC_UNMAPPED": 1, "CURRENCY_UNVERIFIED": 1})
            self.assertFalse(summary["unclassified_reasons_complete"])
            self.assertEqual(summary["industry_rows"] + sum(histogram.values()) + 2, counts["stock_rows"])
            for axis in by_tag:
                self.assertEqual(sum(summary["unclassified_rows_by_tag"][axis].values()), summary["remaining_rows"])
                for reason, size in histogram.items():
                    self.assertEqual(sum(summary["unclassified_by_reason_and_tag"][reason][axis].values()), size)
        self.assertIsNone(rows[0]["primary_unclassified_reason"])
        self.assertEqual(rows[1]["primary_unclassified_reason"], "SECURITY_TYPE_UNVERIFIED")
        self.assertIsNone(rows[1]["issuer_candidate"]["primary_unclassified_reason"])
        self.assertNotIn("SECOND", json.dumps(counts))
        self.assertNotIn(known["cik"], json.dumps(counts))

    def test_every_guarded_code_is_counted_once(self):
        parents, guarded = {}, set()
        for industry in load_dictionary()["industries"]:
            guarded.update(industry["sic_requires_activity"])
            for code in industry["sic_codes"] + industry["sic_requires_activity"]:
                parents.setdefault(code, set()).add(industry["parent_sector"])
        codes = sorted(guarded)
        issuers = [dict(cik=s.zfill(10), sic=s, listings=[dict(ticker=s, exchange="NYSE")]) for s in codes]
        master = [("NYS", s, "2", "USD", "") for s in codes]
        rows, counts = classify_market(master, issuers, {})
        expected = ["SECTOR_ONLY" if len(parents[s]) == 1 else "SECTOR_DEFERRED" for s in codes]
        self.assertEqual(Counter(expected), {"SECTOR_ONLY": 24, "SECTOR_DEFERRED": 9})
        self.assertEqual([r["primary_unclassified_reason"] for r in rows], expected)
        for scope in ("strict", "issuer_candidate"):
            self.assertTrue(counts[scope]["unclassified_reasons_complete"])
            self.assertEqual(sum(counts[scope]["unclassified_reason_rows"].values()), 33)

    def test_scope_reasons_without_security_type_evidence(self):
        cases = [("BLANK", "6770", "USD"), ("NO-MAP", "0000", "USD"),
                 ("NON-USD", "7372", "EUR"), ("ORDINARY", "7372", "USD")]
        master = [("NAS", symbol, "2", currency, "N") for symbol, _, currency in cases]
        issuers = [dict(cik=str(i).zfill(10), sic=sic, listings=[dict(ticker=symbol, exchange="NASDAQ")])
                   for i, (symbol, sic, _) in enumerate(cases, 1)]
        _, counts = classify_market(master, issuers, {})
        for scope in ("strict", "issuer_candidate"):
            self.assertEqual(counts[scope]["unclassified_reason_rows"]["OUT_OF_SCOPE"], 1)
            self.assertFalse(counts[scope]["unclassified_reasons_complete"])
        self.assertEqual(counts["strict"]["unclassified_reason_rows"]["SECURITY_TYPE_UNVERIFIED"], 2)
        self.assertEqual(counts["strict"]["unclassified_reason_exceptions"], {"CURRENCY_UNVERIFIED": 1})
        self.assertEqual(counts["issuer_candidate"]["unclassified_reason_rows"]["SECURITY_TYPE_UNVERIFIED"], 0)
        self.assertEqual(counts["issuer_candidate"]["unclassified_reason_exceptions"],
                         {"CURRENCY_UNVERIFIED": 1, "SIC_UNMAPPED": 1})

    def test_empty_market_keeps_zero_categories(self):
        _, counts = classify_market([], [], {})
        for scope in ("strict", "issuer_candidate"):
            self.assertEqual(counts[scope]["unclassified_reason_rows"], dict.fromkeys(PRIMARY_REASONS, 0))
            self.assertTrue(counts[scope]["unclassified_reasons_complete"])
        self.assertEqual(counts["stock_rows_by_tag"]["reporting_form"], dict.fromkeys(("10-K", "20-F", "40-F", "OTHER"), 0))
