"""Fail closed on the GSQ-010 price-free public Pages artifact.

Byte/canonical hashes protect reviewed assets. The independent public bundle
contract rejects legacy ranks, membership order, prices and arbitrary nested
values even if a legacy or modified payload hash is repinned. Private device
quotation code is an asset, never permission to publish device data.

GSQ-024 (owner decision 2026-10-23, guard PR approved separately): the central QGV publication `qgv-official.json` and its
attempt record `qgv-official-status.json` are allowed names with their own strict validators, and the ONE sensitive-key
exception is the official rank at the exact path rows.<code>.rank of `qgv-official.json` (PUBLIC_SCORE_PATHS below).
Pinned SEC input (owner approval 2026-12-06, A-2): `sec-qgv2-official.json` is one more allowed name, optional, never in
APPROVED_SHA256. Its own validator is the strict sec-qgv2.json one (require_qgv2), and across files (_check_official_sec_input)
its bytes must be exactly the input the `qgv-official.json` of the same artifact pins (sha256 = inputs[0].sha256, as_of and
calc_version equal); without a valid publication in the artifact the file is refused. No other rule changes.

Private area (owner approval 2026-10-31, design docs/private_area/PRIVATE_AREA_KIS_DESIGN_20261031.md §7, §18.3, §20.1):
KIS markers, private-area schema names and private Worker paths fail the build in every public file (added checks only).
The one narrow exception (owner approval 2026-11-15, design §20.1 "파일 하나·주소 하나로 좁힌 예외"): the owner-private
reader kis-private.js at the artifact root, at its pinned bytes, may name exactly its listed Worker paths and schema names
(PAGES_PRIVATE_EXCEPTIONS below). Every other file, every other path or name, and any other bytes keep every rule unchanged.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
from html.parser import HTMLParser
import io
import json
import math
import os
from pathlib import Path
import re
import stat
import struct
import tarfile
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from investment_system.public_price_boundary import require_public_bundle, require_public_catalog, PublicPriceBoundaryError


from investment_system.product.sec_m2_candidates import require_public_candidates
from investment_system.product.dart_public import FILENAMES as DART_FILENAMES, require_public as require_dart_public
from investment_system.product.news_signals import FILENAME as NEWS_SIGNALS_FILENAME, require_news_signals
from investment_system.product.sec_disclosures import FILENAME as DISCLOSURES_FILENAME, require_sec_disclosures
from investment_system.product.sec_disclosures_operating import (FILENAME as OPERATING_DISCLOSURES_FILENAME,
                                                                 require_operating_disclosures)
from investment_system.universe.sec_qgv2 import FILENAME as QGV2_FILENAME, require_qgv2
sys.path.insert(0, str(Path(__file__).resolve().parent))
from public_sec_inputs import FILENAME as SEC_PUBLIC_FILENAME, require_public_inputs
from investment_system.product.public_engine_screens import FILENAMES as SCREEN_FILENAMES, require_public_screen
from investment_system.universe.sec_universe_shares import FILENAME as UNIVERSE_SHARES_FILENAME, require_universe_shares
from investment_system.universe.sec_universe_qg import FILENAME as UNIVERSE_QG_FILENAME, require_universe_qg
from investment_system.validation.forward_ledger import FILENAME as FORWARD_LEDGER_FILENAME, require_ledger as require_forward_ledger
from investment_system.product.public_classification import FILENAME as CLASSIFICATION_FILENAME, require_public_classification
from investment_system.universe.universe_codes import FILENAME as UNIVERSE_CODES_FILENAME, require_universe_codes
from investment_system.universe.company_names_ko import FILENAME as COMPANY_NAMES_FILENAME, require_company_names_ko
from investment_system.universe.universe_domains import FILENAME as UNIVERSE_DOMAINS_FILENAME, require_universe_domains
from investment_system.product.company_logos import FILENAME as COMPANY_LOGOS_FILENAME, require_company_logos
from investment_system.macro.evidence_lines import FILENAME as MACRO_EVIDENCE_FILENAME, require_macro_evidence
from investment_system.qgv.qgv_official import (FILENAME as QGV_OFFICIAL_FILENAME, STATUS_FILENAME as QGV_OFFICIAL_STATUS_FILENAME,
                                                SEC_INPUT_FILENAME as QGV_OFFICIAL_SEC_INPUT_FILENAME, parse as parse_qgv_official,
                                                require_qgv_official, require_sec_input as require_qgv_official_sec_input,
                                                require_status as require_qgv_official_status)

# Reviewed public output, not hashes derived from potentially changed inputs.
APPROVED_SHA256 = {
    "qgv-official.js": "ee03457b4cc83775cd31ce8fb07438149e32706c234f27adb497a9f430efea70",
    "target-v1-builder.js": "d1311c2285168519a6559149da2803a58ca86f8b9aca3ab521a7ba3a21f38a2a",
    "target-v1-config-defaults.js": "192422a1b4ae1d24c909d85d232e6e20e0fcedd89fd8fa8cb8974824563265cd",
    "target-v1-screen.js": "07f70767fbff90ee7ba30acf20cedba1180b277fa55bc3b9560b0f72f0db2b20",
    "playbook-engine.js": "b708a1772b4cd8e1af731cffdacbfab478d03c9c4e1e5fd663537babd64ee7d8",
    "playbook-config-defaults.js": "3f236c1bb29d4effc7cc325f820bb0a1f7cbd1e0e291849873f9b1760ef64816",
    "virtual-trading-compare.js": "700054fd105b979b505c09ec0dad862b0ce435c0179d2ddbe9f85b5b9c23c3f7",
    "tradingview-widgets.js": "e78e43406d480bb743b5c23aacb99435c3470c0e709ac1e3fcc2cec805366efc",
    "company-logos.js": "63aceb4033f17bba403f62b6c4887a8a9c5dd64b8a6f8180b063ab704ce38581",
    "report-benchmarks.js": "7a274ba8467880791df30deb17145396111e38c2d2598f7c654a0564c00aa6e9",
    "virtual-trading-runner.js": "ee6d2591e48a167fca3875fa0c2e4c7cf892e7506356c0f22c22fa3c3cf529a0",
    "virtual-ledger-sheets.js": "4fda9c5505c6525b92a9b60ec170a9412abdcae4644ef83cbca59c270e03e4ec",
    "thirteenf-quarter.js": "0f95d210026f41c14c18ceb833a7df32cfa0e35604643b37cb0c5c1bc3c50b49",
    "worker-quote-fallback.js": "e72a72d1885a23c2a35706c8d4f333060b0c451d32a00e501dc63a30416b754c",
    "holdings-capture-view.js": "4566a5007bed186edf1353037d0656661f3beb99e5b13e55e40d3a8f7bcd5e59",
    "holdings-capture.js": "a0fbd647c36d4714e743badbf445e2d3bf6b47c504766beaa14a93fdbf900d95",
    "table-sort.js": "cd483582e80b7df2b5a5ffb16af84e7200ebfa841ed40fa5cee89bd3d8c338db",
    "pc-layout.css": "d3a270238df767d49ef23ea3d53d60fca62d65dc017af19338269602190af2b4",
    "share-class-groups.js": "088bbfaec559937753533572330a6be3c2f9280910f9f6cf62b53f39119c0997",
    "forward-validation.js": "f346e98e7e15f6e357d9c7e0e608a0a90adfbca9a8f05863588bf12f79e9a7cb",
    "daily-report.js": "d0fcf7e637418f3a5440df349d626fd2c882d1cc8af857e3ae187fdc1c1805ae",
    "sec-universe-shares.js": "7a64bf6c280b81258ebd13e78b6761876f7056565f18ba9e64da897d953f600d",
    "virtual-trading-v-history.js": "944124763c2682dff373f9ec86e8b938ee2400f3084b5e3d62d8b44c8bd8099f",
    "virtual-trading-signals.js": "b8d73d216d9697bea31f15f0061831f81a144b518b5aa5cc54ba4620dafbe6ef",
    "sec-universe-qg.js": "92664e67228854456739880f2314b77da73155227995065e63d9711207fa3a2c",
    "sec-qgv2.js": "60523663f70dd37905bcc3271a6bfc2d24a2da09ecfb9c8dc4980328d2d41106",
    "device-valuation.js": "06669cda863cd4dfa87108f54e03b75c9321989967da7ed54b03c921143cfedf",
    "dcf-parameters-defaults.js": "3f9498ef6177b9dcd3c4fa80077c8480750be93668f57bd5ed5ed3b5509a8473",
    "classification-screens.js": "23ed7302742bf769068ef128dc48075fe6c88d6610585356e6b4e88d14db0a8f",
    "manager-styles-v0.js": "b32f434b17ba00d6ec1e4813517884e5caded996779df9b1976dfc38964ab38e",
    "screen-detail.js": "d4bed4772a5d70daf6d03491fbc0acfbd0b878789b55de2fdfdf13706f2f354b",
    "common-taxonomy.js": "4caba2c2ef18b5db015a10c06e3e1cf0cdc17d7b1a0eafa02c7ee83c991c926e",  # common 10-sector dictionary reader (owner 2026-11-22, from #526; names only, not loaded by a screen)
    "virtual-trading.js": "c7f7cb4833d9065039adca7e199b1d036fad2e75d88f211b015525deba2f304e",
    "technical-cards.js": "7f4fb2ce3a586a9f024c6edc212c65893a7acc44a3fd58b611f2f38616b660b3",
    "leaderboard-screen.js": "b09c4a9f4d0eea0854939c293f763958fb393811cd092a93462a79f58c12e5f0",
    "portfolio-screen.js": "ad124080f72de5354362f97f9048d2fbcb91733134d3b0945f7ec6baae3fe8c8",
    "company-screen.js": "48f2c13f5bfaa585b920cb0c7873ff5be3fc996552f2c9a02b0c6506d7872dd6",
    "ops-status.js": "bccccba913e0887ee2bb3c38fd61f27fcc2a6d37acb67aeeffea227df422c7a9",
    "type-config-defaults.js": "8b287dde54fb194469bd13d62c356e51eb78c4c04c415eafc6f5091935fed131",
    "private-subset-view.js": "bd93b7d5cd7d5c13950d5786a77fabb6a9c1d2d41cfdd328773c1e941d982237",
    "watchlist.js": "6d707c1f7beb0d4ceaf32cea18320049bbd1ba768bf91578ba6a664596f536cf",
    "sec-m3-adapter.js": "04c835ddbf7f7c5b9e5ebd77571d8fdac70444f673b00092579f3bef4e341de6",
    "private-subset.js": "8016f30888b77c3b92ce1b5e0c11e542505a04ad6865c169c9525c78ebf4bd71",
    "engine-preview.js": "4aac27a64e569b7d6b15335384581e7f33fb51163a1bffc4a541270fc075dfa0",
    "profile-defaults.js": "4481bff54856e506f52342beb9e3747eb1dd167639b40a0d7af99290d32af3cc",
    "device-profiles.js": "86004a7abcd88eeeb35fef369cbe070baedddab1890104963049d3c700d5ca74",
    "public-screens.js": "660f0cc08e7ab381c5b7b376cbacffa0d987632f6a38164283ba8d37fe706977",
    "pwa.js": "84f1225bacd8c41fd0a82b65c19d28cc02e0e739ae384614df35a9801da418b0",
    "service-worker.js": "130c082cfd1fd50d68441a05daa9cf41450ea6822f2576dd949adb19561d81d8",
    "icon-512.png": "7a19587556ba133a21622288ec66a48095b933461f10475e96cf7b3a43afee88",
    "icon-192.png": "31510ec0c9a07bb7e9de51f8769189d21f69b66c4cdb8a39d996373dce828e3b",
    "manifest.json": "b4a949507c0859ee3ec158f0a6eaa6ec9cefc5c0e7e630715336817b9c248f8c",
    "offline.html": "84dabe85364d57ca5ab49018e195871504df443a714e819fdb6a3c614be79bb5",
    "sec-reported.js": "ec1bf6645f8a02412df68a7a5147b3d68f8467e8a742bc781ec25678f21ad7f2",
    "google-sheet-setup.js": "24d8c0bb60310c104b7d5ec08292330d62d1a32f33a61eae4e76b5489747f471",
    "private-trades.js": "86d59b4c5ef341ab47f1892fe65b483ca8256e367cfde06e1c9a0b580530fb9f",
    "technical-chart.js": "64b581fd186cdcb39f31def58412052dfa777dc2920a4f2432c1842b19c65eb8",
    "chart-indicators.js": "30cf6571f32c0496acd247099feb5f71fce0acf8870dcd78781018b872291fcc",
    "chart-bars.js": "eca373c58fe78c9a0135962ef6fe3421c441345e91bb7cebe6c4de9927efa01b",
    "pattern-config-defaults.js": "fe02afed1c54b1be999620d34666cddadb42fee751be581db1134466ffb8a324",
    "pattern-engine.js": "1e23afd43c9b4c8aa658371dd742f9cc6059bfbe73ee697870c36d0d011c9a5d",
    "pattern-history.js": "ae60f0458a11550152d76c50981ae786bffc1d678589feb2062c638d0a925f45",
    "device-backup.js": "27e58a096ea0d846d29fc7a796c4b6f684727b2c51025a83eee7936948862e8e",
    "sec-m2-candidates.json": "3499f945e45bdc61b627148755cb017008568e49d6cc1276c9a2b780c412b816",
    "actual-catalog.json": "f73548d955a722e91e732074cfc3686e2c1e5dc70784b4134e9294ba46e7256e",
    "app-config.js": "5dc9cbd509264e88b827c96ddf0bd888637c9bcdfd16235c3e38c2086e91b82b",
    "app.js": "4038fbe9854a7417f275840bd49fd8160f8b13b1a7bd109a1b82c22cc5b46c4a",
    "data.json": "7afba9f30d4322ae67593cba3866db78d0d0f7822c32e2eff375497156b5b7e1",
    "device-actual.css": "f3797e596786fe7a80471703f7c1b5993fda1969ed5afb3a15f5664e50528d67",
    "device-actual.js": "aa9acb0cd0f8a48ed6a7370a9e2e9372d5c90db609f57a973ebbf4197a617dc1",
    "device-market.js": "c0824cb68bc2121ea88b2cd10081336f394736b773189c3f2ba865fa799261a7",
    "entities.json": "8a452006b4821bb0c1fed05de17a2a81da7457fe546f6d9161a1d8b4bda16ac2",
    "entity-search.js": "97d54a29f9336cfbc67a10c886ab8de5676a542a0b59cb122d77ba2ab861319a",
    "google-sheet-core.js": "9825b81e6f81c87c2608979b533f2ad5e7bfba63c4e88d6ce292940958be624c",
    "google-sheet-quotes.js": "59c8bab257051b7b5b4982ba4bedfa998a2e14c63852caef643aee6072f249b2",
    "google-sheet-quotes.css": "5e37d704c69891893a8ca81a9a41d7f268696be210774609cc9c1d7ac7db5237",
    "index.html": "275b0916c42a5dac8917c8e1cc5660009a8681c4383f7d14f6a016cd6673107b",
    "locale.js": "f3537029f859a0958c9d2440b7fcc021fef96b2845ff3320ad8b8ae045f09dc2",
    "private-history.css": "d4ce930e901e2b67b2eb6d57c8795f77be3b9f1650efa85dad6e524419c42028",
    "private-history.js": "289a8a2c1053a0d280504cd785d188316b5ac9fd99eaa5590a3aa57c82e3958c",
    "research.html": "eb5f673078ded25737b85b532c6d8c88f457d14bf1c433299e7e70be022aa57c",
    "style.css": "f60bb384fb8f6c490cfb4b19675ced7c85c9819472f444cdd59951ed20ef1619",
    "sec-disclosures.js": "ddabdc5d49cfa2a1691b69f1ba94248ed70a4e516345c663ec47fffb03ab631a",
    "sec-qgv2.js": "60523663f70dd37905bcc3271a6bfc2d24a2da09ecfb9c8dc4980328d2d41106",
    "price-store.js": "4596b34faea8ab7c3f142fe15df04f6ca9ef9c8e4ed6227eef0f511aef78971a",
    "qgv2-inputs.js": "f53cc206b1655f7a8602f8f0aab12d8199cd58a4818561eff02a9c18294c251f",
    "scoring-default.js": "02eae2182de717bf0620e9616fe2aabd78c7ec8484c60d65f4231262df868beb",
    "qgv-v2.js": "0f06a8904b156e18f503c47844b540b4b12f3368933ff21bc3157afe482b3717",
    "qgv-scores.js": "aa69f7963fb32e04e5b5255828639c4f0012d60908d86b3c74eb83486da270c6",
    "playbook-screen.js": "0136e38cfc0e30deea773c2e7fed41314905ad57bf4f043be5b2334627da39aa",
    "news-signals.js": "fc5fe76cb081291cc6d181d0a1e70867a8653e9c3b98bfd87374b947aa0a6248",
    "dart-disclosures.js": "7ea88fa32ffa0be446e28f3b91532532bf2b98073f31d4ec1d62db8e73d7efdf",
    "macro-lights.js": "a464765abf1322b4ef067e12cd5646f775904eae99774a7440d8674cb532d57b",
    "macro-cycle-ring.js": "cacb0a4a21774e9c18d29c9831d13862b9866a187ebadbe0d71084472232b012",
    "macro-cycle-ring.css": "14567f0ec84436066b814a448efe3c16bc98c8066cf23cd21d40835d049510ca",
    "sec-disclosures.js": "ddabdc5d49cfa2a1691b69f1ba94248ed70a4e516345c663ec47fffb03ab631a",
    "theme-boot.js": "4aaf08ecd900e1216a95159a277f8a7c51c32e41784f1ac9530ecf1dc77a6f2c",
    "theme.css": "4cd7dc3f0c69a9f99cf946aa61f76f3cefa12e4d529b3d22b8fb7721f63b932c",
    "app-shell.js": "a14db1ca7b0db3039bf9b8daeb13d967ce6536a45e8db72b0a4f84a2a83bc1a2",
    "home-screen.js": "aa1f67ee52b3a13566d218bb79c40b0f7cb41b3b89fedfaf5c7bc710631a7b79",
    "home-quotes.js": "46487b40e170c3291b023bebcb0fd01da19bb3beb53bfad3006be6377cfe3a96",
    "doodles.js": "413afcb07c5ef5f4edcb0ab544ba61a7d19954db0951ccdf85742c04cf5bb57e",
    "ia-screens.js": "d7e23a16dd220621a27a464c88b58665f2e3bc48c98e367fcdf45c507256d3cb",
    "universe-company.js": "c7fe99e2898ddac56e90c35c6e62bee36f5369577379a2c6b5763ff6c76f24a8",
    "universe-company.css": "5b1b0236290f91c95b7f25d49bc93d032bf1718754c1cfae7789e92bb74b11b8",
    "stat-radar.js": "3279e06d1600be93df5c349a1b828e7cf9694c828961821e7db3bd31c25fc071",
    "stat-radar.css": "4e97ce82a74c0d761860d773b69188bcb6285e57d0d5ff8b885450205a30a557",
    "v-coverage.js": "4525f0cf34861ce904bac8115e29dd32797298d72f6cbad398d32d76f311e65d",
    "price-time.js": "9b786d04615f3a8907f8f936db78ab3fd477808eadc27814e615ffbb7dddbc0f",
    "data-refresh.js": "ee4d9745536dd0c698518820d1c82be297d3b28f2e0075601c21c5d000a0a76d",
    "v-coverage.css": "185302f9f5aa9542d2caadfa03363f084bf837e8e1ea2998da49fa1db8af9364",
    "macro-evidence.js": "a3fb90b2f7a6067750ec4677597f626af7e7278febbda9763fa7451f1310ac73",
    "macro-evidence.css": "29cdedcdde166003fb4bac34497fe5d6abcb4bb9e7b8af18349cc9de8f10fc2c",
    # Self-hosted chart renderer (P1-7): lightweight-charts 5.2.1 npm file unmodified, upstream LICENSE/NOTICE, third-party notices.
    "chart-renderer.js": "c6053c2633788813d363d3346833f416fa954fbf8db7e1e18252b191c0dd040b",
    "chart-workbench.js": "35c6774782005044bede4aa8df85bef8d7e4e99563d5224fb0c0b5cefc217a58",
    "chart-workbench.css": "971b983df28bef4015cedd87eaf918cd2b93e09200440892041d4281e73f80cb",
    "lightweight-charts-5.2.1.standalone.js": "e21cc5caa0226ef30bd8549c50b9ef926615f2a4ee6b4e486353477a55f598cf",
    "lightweight-charts-5.2.1.LICENSE.txt": "70c9d5382506dd184465425c08a99ad9bd6d9ac1313c252968ba0b585e5ef823",
    "lightweight-charts-5.2.1.NOTICE.txt": "f76c6afab94884448f0426e30d6e9d555ca7247894cd3484e477d2f87513036e",
    "third-party-notices.txt": "6f24b5e4df26683877769364a388c8eac361de2c6a1caab169270d3b8b400cff",
    # Self-hosted SIL OFL 1.1 fonts (IA-11, owner "호스팅해" 2026-10-20): google/fonts 47d54ca1 Jua/Gaegu Regular, subset to
    # Latin + KS X 1001 Hangul as WOFF2 (binary, see FONT_FILES), and the unmodified upstream OFL texts.
    "jua-regular-ksx1001.woff2": "2699d0318876afef41d823cec84d30d08d98ab6723d9958b6d5f79f57ade1cc2",
    "gaegu-regular-ksx1001.woff2": "91e086f4668132cd51a70ba2b6d7d9706da87f8a7f8be4b198f968ddb69894c0",
    "jua-OFL.txt": "44a7c6e4c5572392ae122d3b1d8c6ba6fd640a7797e675384585d947f2773e3c",
    "gaegu-OFL.txt": "53a9ce47085d9fef613c7ecb3730dc80d25962510bbea231b89564f58240f251",
    # Public preview of the new frontend (DC-51; owner 2026-11-14 "공개 주소로 게시해도 된다"): app.html next to the
    # current index.html, its banner style, and the web_app files it loads (web_app_preview.py; screen-detail.js published
    # as app-screen-detail.js). Pinned by exact name and hash like every other screen file: a web_app change re-pins here.
    "action.js": "4145391c72bbe02f8dc52f50a168792cd079f918a2f9ac493dfd6e09d193c67d",
    "app-screen-detail.js": "06f330d9eeb2916cacfbb7e9fe136a1d4698b33ee80525f5d16a957dc8b2d466",
    "app.css": "7cbb9756f03eefaede06ed93159b2dfeb6834a250b541cfbffd60f8421262531",
    "app.html": "e9a0c6ca77c316a3ac744b4b8ed5d79e28770e9d5f0efff2b17471408afb88e7",
    "boot.js": "e7555a72fb00f3e32fe4bf14a059e663efe69e8ce8b58d47b8657acd9c10b557",
    "companies.js": "72d2ef000b2b87c7889c407b1eb8ad359ac65e844f72572662f257ab5bf33c43",
    "core.js": "dc46e17b32e26777319c9008bab971e69fdc12a454abe0afc43e5bb433c3e5c0",
    "data.js": "5a06bf6ceb49997b7f2aed31411e9c4a5eebafb0122f1d87eee9c926c6ac51ff",
    "engines.js": "6e3604dfe4c347d29b8e66fce01c8330f7a6f7823481a7132184767112ab27a2",
    "lab.js": "91e1b57ab4face44e07cb3db3ef9f3b243084202160f25082146d6ffe5f3168c",
    "kis-private.js": "e29367a8cb4efb094e8fe7928bc8b6f15d1a4b68a699ac45fe7d6fe2c10539ab",
    "loader.js": "ce732575e50d641540db36b07bf5df63da09e05806a2c27ee39cfed7b543edbb",
    "parts.js": "a694af6901b87c7688ed2ecaff3987a1c1fa3d3ec63d44e5200de7260b241254",
    "preview-banner.css": "c56a62e02c54b684efd456d8b7bf7f1f0d250127705d2d8b7e3954ece5e36e17",
    "prices.js": "62bca0e075eda8ada730a5f29fb823d0cd7d8aab7a82ee60f6badc5dee6273f5",
    "private-expand-live.js": "dc08ae6be5d53582adeb82d327271632019c444c6964f508bc4640c9d6476c87",
    "private.js": "e37ffe513a4e90db9e5688c8ddcaab2cf4794d2aa0bb81f804142cdf6bbd9c92",
    "qgv.js": "527fee2b8395b721f9d2d8d348fea98a6976ee6f0d66274d6d1a5900c7dec091",
    "screen-lab-live.js": "eeb5d00c6b93108f656dc0ba7da55f0a0d236805d2a0ed06250edf9f070d7d21",
    "screen-lab.js": "87161d829ec4bc32ba8e116b8d9a0933d44d4876d892897b4087f8d063e14f2f",
    "screen-macro-live.js": "377f9aa100706318906099a792fc2e1e62fce1097bcaab2a0df8ae64ef728dd9",
    "screen-macro.js": "f03af6c1f929cae00916afb150ef3337db4d13fe285aa24bd023690698add307",
    "screen-menus.js": "f756c079b888546a797a7f9f791e3b089faf42ee08ad2ec5ba536ce21096e7a1",
    "screen-news-live.js": "77bddc7f9d9ea0dc3b5d8f89dd5b6720adebcdadb47d9b0b965985b3148e030f",
    "screen-news.js": "85cb18fd09ad1f232d8763c9a4ae730afb190cd810d9441bcca6ffa663ae07f4",
    "screen-portfolio.js": "5ed50a2eb923c18c110cb1ae2812563b1bcffda8664a9bd1b43b07e3d9728bde",
    "screen-prompts-live.js": "a2749392696432436d8baed9d5c8b98424968e96f0e195cdac17115e8bf11765",
    "screen-prompts.js": "5d8144efad3722565951d595f75f85544b56ed82d4f0d9876b8e23c1ece5105d",
    "screen-qgv-live.js": "99ab35df025df9b5dee75f54e296a3236f60f260d9978429889ea9b85dca1f54",
    "screen-qgv.js": "3bee5fa3560803f7a04e058abe6177dc7101229943f01eeaeeffc0306530a2c1",
    "screen-search-live.js": "dd0bc3ae835466557e110acb967c06ea9a139d726e88442fc0082fe1ff3bcb94",
    "screen-search.js": "b3f148cdd10a2dd7c9cc3269b5382531232d6dc305ed9b11df24ea6bd06b73d0",
    "screen-tech-filter-live.js": "5f07add2e18deff3b9527ce37107b840f3b10a6f659c30c26badefb7fea43e78",
    "screen-technical-live.js": "f8c5d02b5f7aeb15a1b702130a1542b5cc215ae49ab2adbbcb7c0a6cfb12bedb",
    "screen-technical.js": "d9909ed763f5c95fe7ac116c54a7851245bcddb426661246b93a5a9290fb57ae",
    "screen-tree-live.js": "b6654ee7b83824a21a6a499c3e593735b387a8440a354fc73da60b7f474bea2e",
    "screen-tree.js": "81b4f21c1236f7b7a4da5693b0b0e75315598b49836147be69e39489971b6e78",
    "search-part-live.js": "1aa817a706778f9e8475ac720224bd5fd4a257fcf5d5b6c78b09ca0b611f4afb",
    "shell.js": "29b0fc0cf86c0a829ec0d1030f56dfdf88248ab7297a78af6b19bac9bae2a4f2",
    "store.js": "3e507e1cb64b27134f8eff1f5698fb3b4608af558191497ba6ca3f9673eca014",
    "tech-screen.js": "663891a183e88355fd7d8a8ac0858aa4ee3fdab2ba4b8282f05c42c6972fce8c",
    # Scope screen preview (PR-C publishes it; owner 12/4: public zone partly real data, see EXAMPLE_PREVIEW_FILES below).
    "app-scope.css": "687267b70b423352895a46292eadd80014309bbe3b78431f3c9aa4808516832e",
    "app-scope.html": "30680fc9376e39df112ebc0c58493761943f2581b91f785ddf6e725c016e1062",
    "app-scope.js": "8a061c3df1ddfa3488d262b0406466ce86e599238f515af273a1024681730b1b",
    # Screen parts published beside the scope preview (DC-118; build_scope_preview.PUBLISHED_PARTS): the exact bytes of the
    # parts-folder source. Not EXAMPLE_PREVIEW_FILES: every general rule runs on them unchanged.
    "scope-part-qgv-detail.js": "f17e228178258e679bfcea6a9e99a27ba13b80e3e4419fc8e8441d3a82316139",
    # Part B (operating 504 filing list; build_scope_preview.PUBLISHED_UNLOADED_PARTS, owner 12/6): published and pinned before
    # the page loads it, like scope-part-qgv-detail.js in #707. It reads sec-disclosures-operating.json.
    "scope-part-operating-disclosures.js": "b7dcf581e5e00f6be28532b3a4a33392321a8804cadfb6d7bf24553dff197622",
    # The private hookup (docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md; DC-109 P2): published and pinned before the page loads
    # it, like part B. It names no Worker route, KIS marker or private schema; the synthetic pack module is not published.
    # Login step (DC-109): its ownerClient gives the existing client its network call (configured Worker origin only) and adds
    # Google's sign-in style and script from a sign-in click (the page CSP's GIS sources).
    "scope-part-private-hookup.js": "7266e4257683a2eea093e5953d7a9672b65315329c173f5c8aa99ca5a440bcb1",
    # Owner 12/7 (#437 7481684342 / 7482170412): three more parts published and pinned before the page loads them, within the
    # 200-entry cap: two single parts, and the chart family joined into one file (build_scope_preview.PUBLISHED_BUNDLED_PARTS).
    "scope-part-stat-radar-values.js": "0ed067a283849edb750d671ef7bbb950148baadb94e91803f2c470b6885bb15d",
    "scope-part-event-price-response.js": "b51d67d212a040bf166097c5e0e652a9f9ea21b525f9ad4ada16978d9d1513ce",
    "scope-part-technical.js": "affd0f863f9b363aef00664d6d6f0e665d785c6fc69caa5ada6093c27d3d7a2d",
    # The market phase part, once #745 gave it a browser wrapper (consultant #745 review af5c20ab, 0 blockers).
    "scope-part-private-market-phase.js": "e88df7dede407cabaf6b374b5a30c39bdeff442d4dbb901df4634d74139738a7",
    # the private reader (D-1216-6 P2, #806): published before the page loads it (#807 adds the tag and the install call); it
    # names no Worker route, KIS marker or private schema
    "scope-part-private-live.js": "0ff743c4a580c28cd6d010ee25d681c53e2ca5cd1d7dd4c6baa9ba0847c723ab",
}
# Stage-0 scope screen preview (owner 11/30; SCREEN_SPEC_20261129.md §10, DC-95): three root files that hold 예시 자료
# only (tools/build_scope_preview.py). Published since PR-C (build_pages_cockpit.SCOPE_PREVIEW_PUBLISH is True; owner 12/4
# DC-101: publish after a 0-finding independent review): their pins are in APPROVED_SHA256 above, so they are required like
# every other approved file (absence is missing_files, other bytes are unapproved_content). On top of every other rule, which
# runs on them unchanged (KIS markers, private schema names and paths, secret patterns, size, the entry cap), they must pass
# example_preview_boundary below. They are not PAGES_PRIVATE_EXCEPTIONS.
EXAMPLE_PREVIEW_FILES = frozenset({"app-scope.css", "app-scope.html", "app-scope.js"})
if not EXAMPLE_PREVIEW_FILES <= APPROVED_SHA256.keys():
    raise RuntimeError("every stage-0 preview file must be pinned in APPROVED_SHA256")
# example_preview_boundary, for these three names only (added checks; nothing else changes):
# - the 「예시 자료」 marker in the page and the bundle;
# - the page: exactly one Content-Security-Policy meta equal to EXAMPLE_PREVIEW_CSP (connect-src 'self', owner 12/4: only this
#   site's own published files; since DC-109 bundle A item 2 (owner 12/5, BUNDLE_A_PRIVATE_READS_20261204.md §3, narrowed as
#   it allows) plus the private Worker origin EXAMPLE_PREVIEW_WORKER_ORIGIN only in connect-src, and since the login step the
#   three Google sign-in (GIS) sources of the same §3 value: script-src https://accounts.google.com/gsi/client, style-src
#   https://accounts.google.com/gsi/style, frame-src https://accounts.google.com; the §3 connect-src https://oauth2.googleapis.com
#   is left out (unused, narrowing); no KIS or other host), exactly one robots meta equal to EXAMPLE_PREVIEW_ROBOTS, no inline
#   script;
# - all three: no data-file name (every public data file is a .json name), no exchange-code shape (NYSE:ABC, any 2-8 capital
#   letters, a colon and a capital or digit; or a known exchange name and a colon in any case), no Worker host, and none of the
#   private pack's KIS-rank, price-derived or group-index column names.
# The one Worker-host exception (DC-109 bundle A §3 guard item 3, "가드는 필요한 최소만 푼다"): in app-scope.html only, the exact
# attribute content="<EXAMPLE_PREVIEW_CSP>" is skipped by the refused patterns when it is there exactly once (and the page's one
# CSP meta equals the constant). Any other Worker host in the page (another meta, a comment, a script src, a second copy of the
# CSP), and any in app-scope.js / app-scope.css, still counts.
EXAMPLE_PREVIEW_MARKER = "예시 자료"
EXAMPLE_PREVIEW_MARKED = frozenset({"app-scope.html", "app-scope.js"})
EXAMPLE_PREVIEW_PAGE = "app-scope.html"
EXAMPLE_PREVIEW_WORKER_ORIGIN = "https://private-investment-history.kco994553.workers.dev"
EXAMPLE_PREVIEW_CSP = ("default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; "
                       "style-src 'self' https://accounts.google.com/gsi/style; connect-src 'self' " + EXAMPLE_PREVIEW_WORKER_ORIGIN
                       + "; img-src 'self' data:; frame-src https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'none'")
EXAMPLE_PREVIEW_CSP_ATTRIBUTE = 'content="' + EXAMPLE_PREVIEW_CSP + '"'
EXAMPLE_PREVIEW_ROBOTS = "noindex, nofollow"
EXAMPLE_PREVIEW_REFUSED = (
    re.compile(r"[A-Za-z0-9_.-]*\.json(?![A-Za-z0-9_])", re.I),
    re.compile(r"(?<![A-Za-z0-9_.-])[A-Z]{2,8}:[A-Z0-9]"),
    re.compile(r"(?i)(?<![a-z0-9])(?:nyse|nasdaq|amex|bats|arca|cboe|otc|krx|kospi|kosdaq)\s*:"),
    re.compile(r"(?i)workers\.dev"),
    re.compile(r"(?i)private_rank|momentum_\d|volatility_\d|dollar_volume|daily_return|group_index"),
)


class _PreviewPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.csp, self.robots, self.inline = [], [], 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and (a.get("http-equiv") or "").casefold() == "content-security-policy":
            self.csp.append(a.get("content"))
        elif tag == "meta" and (a.get("name") or "").casefold() == "robots":
            self.robots.append(a.get("content"))
        elif tag == "script" and not a.get("src"):
            self.inline += 1


def example_preview_violations(name: str, text: str) -> int:
    """example_preview_boundary hits in one of the three EXAMPLE_PREVIEW_FILES (see above); 0 for any other name."""
    if name not in EXAMPLE_PREVIEW_FILES:
        return 0
    count = int(name in EXAMPLE_PREVIEW_MARKED and EXAMPLE_PREVIEW_MARKER not in text)
    page = None
    if name == EXAMPLE_PREVIEW_PAGE:
        page = _PreviewPage()
        page.feed(text)
        page.close()
    # The Worker origin's one allowed place (see above): the page's single pinned CSP attribute, there exactly once.
    rest = text
    if page is not None and page.csp == [EXAMPLE_PREVIEW_CSP] and text.count(EXAMPLE_PREVIEW_CSP_ATTRIBUTE) == 1:
        rest = text.replace(EXAMPLE_PREVIEW_CSP_ATTRIBUTE, 'content=""')
    count += sum(len(pattern.findall(rest)) for pattern in EXAMPLE_PREVIEW_REFUSED)
    if page is not None:
        count += int(page.csp != [EXAMPLE_PREVIEW_CSP]) + int(page.robots != [EXAMPLE_PREVIEW_ROBOTS]) + page.inline
    return count


# Font exception (IA-11, owner approval 2026-10-20, exact scope): the ONLY binary files besides the two PWA icons are
# these two names, and only at the artifact root. Both scan modes match the full relative path against ALLOWED_NAMES
# (the directory scan reads root entries only; a tar member under a directory keeps its directory in the name), so the
# same file name anywhere else, or any other *.woff2 name, is an unexpected entry. No extension-wide allowance exists.
# For these two files only, the UTF-8 decode and the text secret-pattern scan are skipped (binary payload); instead each
# must pass the tighter FONT_MAX_BYTES cap, a structural WOFF2 header check and its pinned SHA-256. Every other file,
# including the fonts' OFL licence texts, still goes through all text checks.
FONT_FILES = frozenset({"jua-regular-ksx1001.woff2", "gaegu-regular-ksx1001.woff2"})
FONT_MAX_BYTES = 256 * 1024  # pinned subsets are 187,292 and 83,968 bytes; tighter than MAX_FILE_BYTES on purpose
# The two central QGV files (GSQ-024) and the pinned SEC input (A-2, 2026-12-06) are optional: absent before the first
# publication, never in APPROVED_SHA256.
# sec-disclosures-operating.json (screen part B, owner instruction 2026-12-06): optional too (absent until the daily run
# writes it), never pinned, always checked by its strict reader below (operating_disclosures_boundary). Added name only.
# Operating display axes (owner, #437 7549076692, delegated decision 4): the committed public pack
# research/data/operating-display-axes.json, copied byte for byte by build_pages_cockpit.py and read by the scope part
# display-axes.js. One added name with its own raw-bytes hash pin, a size cap and a strict schema check (no numbers, closed
# word sets). Required like the APPROVED_SHA256 files (absence is missing_files). Every general rule still runs on it.
OPERATING_DISPLAY_AXES_FILENAME = "operating-display-axes.json"
OPERATING_DISPLAY_AXES_SHA256 = "015f974c23fe925bf555216a70560bbddc04075cbd2122ea5cc0f0b80e951e75"
OPERATING_DISPLAY_AXES_MAX_BYTES = 64 * 1024
OPERATING_DISPLAY_AXES_VERSION = "operating-display-axes/1"
OPERATING_DISPLAY_AXES_RECORDS = 504
_DISPLAY_AXES_GROWTH = frozenset({"low", "medium", "high", None})
_DISPLAY_AXES_CYCLE = frozenset({"cyclical", "not_cyclical", None})
_DISPLAY_AXES_TAGS = frozenset({"fast_grower", "stalwart", "slow_grower", "earnings_decline", "cyclical", "reit_asset_review"})
_DISPLAY_AXES_REASONS = frozenset({"SOURCE_UNAVAILABLE", "REVENUE_CAGR_MISSING", "CYCLICAL_UNRESOLVED"})


def _display_axes_words(value: object, allowed: frozenset) -> bool:
    return (isinstance(value, list) and len(value) == len(set(map(repr, value)))
            and all(isinstance(word, str) and word in allowed for word in value))


def require_operating_display_axes(value: object) -> None:
    """Strict: exactly {version, as_of, records}; 504 records of exactly {growth, cycle, tags, stale, reasons}; no numbers."""
    if not isinstance(value, dict) or set(value) != {"version", "as_of", "records"}:
        raise ValueError("display axes envelope")
    if value["version"] != OPERATING_DISPLAY_AXES_VERSION or not isinstance(value["as_of"], str) or not value["as_of"]:
        raise ValueError("display axes version")
    records = value["records"]
    if not isinstance(records, dict) or len(records) != OPERATING_DISPLAY_AXES_RECORDS:
        raise ValueError("display axes records")
    for code, row in records.items():
        if not isinstance(code, str) or not code or not isinstance(row, dict) \
                or set(row) != {"growth", "cycle", "tags", "stale", "reasons"}:
            raise ValueError("display axes record")
        growth, cycle = row["growth"], row["cycle"]
        if not (growth is None or isinstance(growth, str)) or growth not in _DISPLAY_AXES_GROWTH:
            raise ValueError("display axes growth")
        if not (cycle is None or isinstance(cycle, str)) or cycle not in _DISPLAY_AXES_CYCLE:
            raise ValueError("display axes cycle")
        if not isinstance(row["stale"], bool):
            raise ValueError("display axes stale")
        if not _display_axes_words(row["tags"], _DISPLAY_AXES_TAGS) \
                or not _display_axes_words(row["reasons"], _DISPLAY_AXES_REASONS):
            raise ValueError("display axes words")

    def numbers(node: object) -> bool:
        if isinstance(node, bool):
            return False
        if isinstance(node, (int, float)):
            return True
        if isinstance(node, dict):
            return any(numbers(key) or numbers(child) for key, child in node.items())
        if isinstance(node, list):
            return any(numbers(child) for child in node)
        return False

    if numbers(value):
        raise ValueError("display axes number")


ALLOWED_NAMES = frozenset(APPROVED_SHA256) | {SEC_PUBLIC_FILENAME, UNIVERSE_SHARES_FILENAME, UNIVERSE_QG_FILENAME, CLASSIFICATION_FILENAME, FORWARD_LEDGER_FILENAME, UNIVERSE_CODES_FILENAME, COMPANY_NAMES_FILENAME, UNIVERSE_DOMAINS_FILENAME, COMPANY_LOGOS_FILENAME, QGV2_FILENAME, DISCLOSURES_FILENAME, OPERATING_DISCLOSURES_FILENAME, NEWS_SIGNALS_FILENAME, MACRO_EVIDENCE_FILENAME, QGV_OFFICIAL_FILENAME, QGV_OFFICIAL_STATUS_FILENAME, QGV_OFFICIAL_SEC_INPUT_FILENAME, OPERATING_DISPLAY_AXES_FILENAME} | set(SCREEN_FILENAMES) | set(DART_FILENAMES) | EXAMPLE_PREVIEW_FILES
MAX_FILE_BYTES = 2 * 1024 * 1024
# 8 MiB (was 4 MiB, owner approval 2026-10-23): the price-free build alone reached about 4.0 MiB as a tar, so screen
# PRs hit the old ceiling. This limit only applies to the tar mode below (raw artifact.tar checks and tests); the deploy
# guard runs in directory mode with the per-file 2 MiB and 200-entry limits, which stay. Above the 6 MiB warning line the
# check still passes but the CLI prints a CI warning so the growth is reported.
MAX_ARCHIVE_BYTES = 8 * 1024 * 1024
ARCHIVE_WARN_BYTES = 6 * 1024 * 1024
# 200 (was 192, owner approval 2026-12-06 16:57 KST, #437): the operating-504 filing list (#718), the pinned official SEC
# input (#719) and screen part A reach 193–195 entries. Before that 192 (was 128, owner approval 2026-10-20). Only the entry
# count changes; the allow-list, pinned hashes, size limits and price/personal checks stay.
MAX_ENTRIES = 200
MAX_JSON_DEPTH = 64

SENSITIVE_KEYS = frozenset({
    "rank", "marketcaprank", "rankislowerbound", "vscore", "totalscore",
    "periodreturn", "realizedreturn", "dailyreturn", "performance",
    "quantity", "quantities", "averagecost", "avgcost", "amount", "cash",
    "balance", "account", "accountnumber", "accountid", "marketvalue",
    "money", "moneyvalue", "mcap", "cutoffmcap", "marketcap",
    "marketcapitalization", "costbasis", "purchaseprice", "networth",
    "holdings", "positions", "actualholdings", "investedamount",
    "totalcost", "cost", "price", "valueamount", "cashbalance",
    "spreadsheetid", "spreadsheeturl", "accesstoken", "refreshtoken", "clientsecret",
})
# GSQ-024 (owner decision 2026-10-23; design CENTRAL_V_PUBLICATION_DESIGN_20261018.md §12-3-4): the ONLY sensitive-key
# exception, by exact path, never by renaming a key. In qgv-official.json, and only there, the official rank sits at
# rows.<code>.rank: `rows` at the top level, <code> a public Universe code or TARGET:<id> (the publication's own row-key pattern),
# the key spelled exactly `rank`, its value an integer >= 1 or null. SENSITIVE_KEYS itself is unchanged: `rank` anywhere else
# (another file, another depth or parent, `Rank` or any other spelling, a list in between) and every price, market cap, cash,
# cost or amount key anywhere in this file still count as sensitive_json_fields. require_qgv_official additionally checks that
# each rank follows the total order, one per CIK, and that no price-derived key exists anywhere.
_OFFICIAL_CODE = re.compile(r'(?:[A-Z]{2,8}:[A-Z0-9][A-Z0-9.\-]{0,15}|TARGET:[a-z][a-z0-9_]{0,63})', re.ASCII)
PUBLIC_SCORE_PATHS = {QGV_OFFICIAL_FILENAME: (("rows", _OFFICIAL_CODE, "rank"),)}


def _public_score_path(name: str | None, path: tuple, key: str, child: object) -> bool:
    for pattern in PUBLIC_SCORE_PATHS.get(name, ()):
        *parents, leaf = pattern
        if key != leaf or len(path) != len(parents):
            continue
        if not all(isinstance(part, str) and (part == want if isinstance(want, str) else want.fullmatch(part) is not None)
                   for part, want in zip(path, parents)):
            continue
        if child is None or (type(child) is int and child >= 1):
            return True
    return False


SECRET_PATTERNS = (
    re.compile(r"(?i)(?<![a-z0-9._%+\-])[a-z0-9._%+\-]+@[a-z0-9][a-z0-9.\-]*\.[a-z]{2,}"),
    re.compile(r"(?<![A-Za-z0-9_])ya29\.[A-Za-z0-9._~-]+"),
    re.compile(r"https://docs\.google\.com/spreadsheets/(?:u/\d+/)?d/[A-Za-z0-9_-]{20,100}"),
    re.compile(r"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----"),
    re.compile(
        r"(?i)(?<!\w)(?:api[_-]?key|access[_-]?token|refresh[_-]?token|"
        r"auth[_-]?token|client[_-]?secret|private[_-]?key|password|secret|token)"
        r"\s*[\"']?\s*[:=]\s*[\"'][^\"'\r\n]+[\"']"
    ),
    re.compile(r"(?i)authorization\s*:\s*[\"']?bearer\s+[a-z0-9._~+/=-]{8,}"),
)

# Private area boundary (owner approval 2026-10-31; design PRIVATE_AREA_KIS_DESIGN_20261031.md §7, §18.3, §20.1). Added checks
# only, nothing above is relaxed: "공개 저장소, Pages, 공개 Actions 로그·결과물에는 KIS 자료를 절대 넣지 않는다."
# - kis_markers: any KIS host, KIS TR id or KIS Secret name, in the raw text of every text file and in every decoded JSON key
#   and string (a JSON escape cannot hide it). TR ids: the quotation families (5 letters + 8 digits, e.g. the overseas period
#   quote of design §3.2) and the order / balance families KIS_ORDER_TR_FAMILIES (4 letters + 4 digits + 1 letter), any letter
#   case. An order / balance id counts only when no letter or digit touches it on either side (security review B3, 10/31):
#   real ids are delimited (quotes, `=`, spaces), while long base64 such as company-logos.json could otherwise contain one by
#   chance and fail a daily deploy.
# - private_area_schema: a schema name with the `kis-` or `private-` prefix. JSON: the value of any schema / schema_version key
#   at any depth. Other text (code): a versioned schema name `kis-…/N` / `private-…/N` or a `schema: '…'` assignment. The one
#   exception is the existing device price-history Worker answer `private-history/1` (/history path, device RAM only, older
#   than the private area), exact spelling, only inside the pinned assets of LEGACY_PRIVATE_SCHEMA_FILES that read it today.
# - private_area_paths: the private Worker paths /kis/*, /lab/*, /private/*. Code: `/kis/`, `/lab/`, `/private/`, or `/kis` /
#   `/private` right before a quote, `?` or `#` (`'/lab'` alone stays: it is the app's own hash route). JSON strings: a URL or
#   path whose FIRST path segment is one of them (a third-party link with a deeper `/lab/` segment, e.g. a news article, is
#   not a private Worker path). An absolute URL (`scheme://host/...` or `//host/...`) counts only when its host is a Worker
#   host (`*.workers.dev`) or the Pages origin PAGES_ORIGIN_HOST; a relative path always counts (security review B3, 10/31:
#   a news link such as `https://<publisher>/lab/<story>` in news-signals.json is not a private Worker path).
# The patterns below are matched against casefolded text (any letter case counts); call the helpers, not the patterns.
KIS_HOST = re.compile(r"koreainvestment\.com")
KIS_QUOTE_TR_FAMILIES = ("hhdfs", "hhkst", "fhkst", "fhksw", "fhpst", "fhkup")
# A literal copy of investment_system.private_area.kis_routes.ORDER_TR_FAMILIES (public workflows never import that package);
# tests/test_research_request.py asserts the two tuples are equal, so the guard and the route gate cannot drift apart.
KIS_ORDER_TR_FAMILIES = ("TTTC", "VTTC", "TTTS", "VTTS", "TTTT", "VTTT", "JTTT", "TTTO", "VTTO", "CTRP", "VTRP", "CTSC", "CTOS")
_ORDER_TR_FOLDED = tuple(family.casefold() for family in KIS_ORDER_TR_FAMILIES)
KIS_TR_ID = re.compile(r"(?:" + "|".join(KIS_QUOTE_TR_FAMILIES) + r")\d{8}"
                       r"|(?<![a-z0-9])(?:" + "|".join(_ORDER_TR_FOLDED) + r")\d{4}[a-z](?![a-z0-9])")
KIS_SECRET_NAME = re.compile(r"kis_app_?(?:key|secret)")  # the two KIS Secret names, with or without the second underscore
KIS_MARKERS = (KIS_HOST, KIS_TR_ID, KIS_SECRET_NAME)
_KIS_HINTS = ("koreainvestment", "kis_app") + KIS_QUOTE_TR_FAMILIES + _ORDER_TR_FOLDED  # literal prefilter, same coverage
PRIVATE_SCHEMA_PREFIXES = ("kis-", "private-")
# (the two schema patterns run on the original text with IGNORECASE, so the legacy exception sees the real spelling)
PRIVATE_SCHEMA_NAME = re.compile(r"(?i)(?<![a-z0-9_-])(?:kis|private)-[a-z0-9][a-z0-9_.-]*/\d+")
PRIVATE_SCHEMA_FIELD = re.compile(r"""(?i)schema(?:_version)?["']?\s*[:=]\s*["'`]\s*((?:kis|private)-[^"'`\s]*)""")
LEGACY_PRIVATE_SCHEMA = "private-history/1"
LEGACY_PRIVATE_SCHEMA_FILES = frozenset({"chart-bars.js", "chart-workbench.js", "price-store.js", "private-history.js",
                                         "virtual-trading-runner.js", "worker-quote-fallback.js"})
PRIVATE_PATH_CODE = re.compile(r"/(?:kis|lab|private)/|/(?:kis|private)(?=[\"'`?#])")
# group 1 = the `scheme://authority` / `//authority` part of an absolute URL (absent for a relative path), group 2 = authority.
PRIVATE_PATH_VALUE = re.compile(r"(?:^|[\s\"'(<\[,;=])((?:[a-z][a-z0-9+.-]*:)?//([a-z0-9._~%@:\[\]-]*))?"
                                r"/(?:kis|lab|private)(?![a-z0-9_.-])")
PAGES_ORIGIN_HOST = "kco994553-star.github.io"
# If the private Worker ever gets a custom domain, add that host here in the same PR (a custom-domain /kis/ URL in a JSON
# string would otherwise pass this one check; code files are still caught by PRIVATE_PATH_CODE).
PRIVATE_URL_HOST = re.compile(r"(?:[a-z0-9-]+\.)*workers\.dev|" + re.escape(PAGES_ORIGIN_HOST))
_PATH_HINTS = ("/kis", "/lab", "/private")

# Owner-private panels on Pages (owner approval 2026-11-15; design PRIVATE_AREA_KIS_DESIGN_20261031.md §20.1 "파일 하나·주소 하나로
# 좁힌 예외를 오너 승인과 함께 더한다"; docs/private_area/PRIVATE_AREA_INTEGRATION_20261115.md). The ONLY exception to
# private_area_paths and private_area_schema, by exact artifact-relative name, pinned bytes and two fixed lists:
# - name: the full relative name, so the same file in a directory or under another name is not excepted (an unexpected entry);
# - sha256: the raw bytes as published (equal to its APPROVED_SHA256 pin). Other bytes get no exception at all: every rule runs
#   on the whole file, so a byte change without a re-pin fails with private_area_paths / private_area_schema as well as
#   unapproved_content;
# - paths: each Worker path must be there exactly once as a single-quoted literal ('/kis/status'); then those literals, and only
#   they, are blanked (their quotes stay) before the unchanged private_code_paths rule runs on the rest. A path missing,
#   repeated or in other quotes excuses nothing; any other private path (another /kis/ route, /lab/, /private/) still counts;
# - schemas: private_schema_names runs unchanged except that a hit is excused when it is exactly a listed name: a schema-name
#   hit as a whole token (no letter, digit or any of _ . / - touching it on either side, so `kis-bars/1/analysis` is its own
#   name and `kis-qgv/1.2` or `xkis-qgv/1` is not a listed one), a `schema: '…'` value as its whole value. Any other kis- /
#   private- schema name, or a listed one in another spelling, still counts.
# KIS markers, secret patterns, size and entry limits, the hash pin and every other rule are not touched by this exception.
# private-expand-live.js (the panel component) needs no exception: it names no private path or schema.
PAGES_PRIVATE_EXCEPTIONS = {
    "kis-private.js": {
        "sha256": "e29367a8cb4efb094e8fe7928bc8b6f15d1a4b68a699ac45fe7d6fe2c10539ab",
        # owner 2026-12-05 (DC-117, docs/frontend_v2/ACCOUNT_STORAGE_DESIGN_20261205.md §7 item 2): the account data route.
        # owner 2026-12-05 (DC-109 bundle A §5 item 3; docs/scope/PRIVATE_HOOKUP_CONTRACT_20261206.md P1): the screen pack route.
        # PROPOSED, owner approval pending (D-1216-6 P2, PRIVATE_ROUTES_CONTRACT_P1.md): the six assembly routes and their
        # document schemas, read by the private-only screen's reader (web_app_scope_parts/private-live.js through privateGet).
        "paths": ("/kis/status", "/kis/stock", "/private/data", "/kis/pack",
                  "/private/qgv", "/private/classification", "/private/macro", "/private/charts", "/private/relations",
                  "/private/disclosures"),
        "schemas": ("kis-bars/1", "kis-bars/1/analysis", "kis-technical-measures/1", "kis-qgv/1", "kis-status/1", "kis-stock-view/1",
                    "private-qgv/1", "private-classification/1", "private-macro/1", "private-charts/1", "private-relations/1",
                    "private-disclosures/1"),
    },
}
_SCHEMA_TOKEN_CHARS = frozenset("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_./-")


def _pages_private_exception(name: str, payload: bytes) -> dict | None:
    """The exception record for `name` when its bytes equal the pin, else None (the full rules apply)."""
    record = PAGES_PRIVATE_EXCEPTIONS.get(name)
    if record is None or hashlib.sha256(payload).hexdigest() != record["sha256"]:
        return None
    return record


def _excepted_path_rest(text: str, record: dict) -> str:
    """`text` with the exception's single-quoted path literals blanked (quotes kept), only when each is there exactly once."""
    literals = ["'" + path + "'" for path in record["paths"]]
    if all(text.count(literal) == 1 for literal in literals):
        for literal in literals:
            text = text.replace(literal, "''")
    return text


def _whole_token(text: str, start: int, end: int) -> str | None:
    """The whole name token that starts at `start` and runs at least to `end`, or None when a name character precedes it."""
    if start > 0 and text[start - 1] in _SCHEMA_TOKEN_CHARS:
        return None
    while end < len(text) and text[end] in _SCHEMA_TOKEN_CHARS:
        end += 1
    return text[start:end]


def _kis_count_folded(folded: str, markers: tuple = KIS_MARKERS) -> int:
    if not any(hint in folded for hint in _KIS_HINTS):
        return 0
    return sum(len(pattern.findall(folded)) for pattern in markers)


def kis_marker_count(text: str, markers: tuple = KIS_MARKERS) -> int:
    """KIS hosts, TR ids and Secret names in `text` (any letter case); `markers` narrows to a subset of KIS_MARKERS."""
    return _kis_count_folded(text.casefold(), markers)


def private_schema_names(text: str, legacy_ok: bool = False, folded: str | None = None,
                         allowed: frozenset | tuple = ()) -> int:
    """`kis-` / `private-` schema names in code text; `legacy_ok` admits the exact LEGACY_PRIVATE_SCHEMA spelling only;
    `allowed` = the listed names of a PAGES_PRIVATE_EXCEPTIONS record (exact whole tokens / whole values only; empty for
    every other file)."""
    folded = text.casefold() if folded is None else folded
    if "kis-" not in folded and "private-" not in folded:
        return 0
    found = [(m.group(0), _whole_token(text, m.start(), m.end()) if allowed else None) for m in PRIVATE_SCHEMA_NAME.finditer(text)]
    found += [(m.group(1), m.group(1)) for m in PRIVATE_SCHEMA_FIELD.finditer(text)]
    # The exceptions compare the exact spelling: `Private-History/1` is not the legacy name.
    return sum(1 for name, token in found
               if not (legacy_ok and name == LEGACY_PRIVATE_SCHEMA) and not (allowed and token in allowed))


def private_code_paths(text: str, folded: str | None = None) -> int:
    """Private Worker paths requested from code text (/kis/, /lab/, /private/, or '/kis' / '/private' ending a literal)."""
    folded = text.casefold() if folded is None else folded
    if not any(hint in folded for hint in _PATH_HINTS):
        return 0
    return len(PRIVATE_PATH_CODE.findall(folded))


def _private_url_host(authority: str) -> bool:
    host = authority.rsplit("@", 1)[-1]                        # drop user info
    host = re.sub(r":[0-9]*$", "", host).rstrip(".")           # drop the port and a trailing root dot
    return PRIVATE_URL_HOST.fullmatch(host) is not None


def private_value_path(value: str) -> bool:
    """A JSON string that is, or contains, a relative path whose first segment is /kis, /lab or /private, or an absolute URL
    with such a first segment on a Worker host (*.workers.dev) or the Pages origin (see the notes above)."""
    folded = value.casefold()
    if not any(hint in folded for hint in _PATH_HINTS):
        return False
    return any(match.group(1) is None or _private_url_host(match.group(2)) for match in PRIVATE_PATH_VALUE.finditer(folded))


def _private_area_text(name: str, text: str, violations: Counter, exception: dict | None = None) -> bool:
    """Raw-text private-area checks. JSON files get only the KIS markers here; their schema and path checks are structural
    (_inspect_json), so third-party links and titles inside public data are judged as values, not as code.
    `exception` = the PAGES_PRIVATE_EXCEPTIONS record of a pinned code file (see there), or None.
    Returns whether a JSON file needs the per-string checks: only when it has an escape (backslash) or a hint in its raw
    text, since without an escape every decoded key and string is a verbatim piece of the raw text."""
    folded = text.casefold()
    markers = _kis_count_folded(folded)
    if markers:
        violations["kis_markers"] += markers
    if name.endswith(".json"):
        return "\\" in text or any(hint in folded for hint in _KIS_HINTS + _PATH_HINTS)
    allowed = frozenset(exception["schemas"]) if exception is not None else frozenset()
    schemas = private_schema_names(text, legacy_ok=name in LEGACY_PRIVATE_SCHEMA_FILES, folded=folded, allowed=allowed)
    if schemas:
        violations["private_area_schema"] += schemas
    if exception is not None:
        text = _excepted_path_rest(text, exception)
        folded = text.casefold()
    paths = private_code_paths(text, folded=folded)
    if paths:
        violations["private_area_paths"] += paths
    return False


def _receipt(violations: Counter, files_scanned: int) -> dict:
    return {
        "pages_artifact_guard": "FAIL" if violations else "PASS",
        "files_scanned": files_scanned,
        "violations": dict(sorted(violations.items())),
    }


def _unique_pairs(pairs: list[tuple[str, object]]) -> dict:
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def _reject_constant(_value: str) -> None:
    raise ValueError("nonfinite JSON number")


# Account holdings markers (owner 2026-12-05 DC-117, ACCOUNT_STORAGE_DESIGN_20261205.md §6.2, §7 item 3): the account copy of
# the holdings ledger never lands in public build output, like device-actual-holdings/ (_inspect_json). JSON values only, as for the
# device ledger: published code may name the schema (the screen converts in memory), never carry a ledger.
ACCOUNT_HOLDINGS_SCHEMA = re.compile(r"account[-_]actual[-_]holdings(?:/|$)", re.I)
ACCOUNT_HOLDINGS_OWNERSHIP = "USER_ACCOUNT_PRIVATE"


def _populated(value: object) -> bool:
    # Zero and false are populated. Container contents need not be numeric.
    return value is not None and value != "" and value != [] and value != {}


def _inspect_json(value: object, violations: Counter, depth: int = 0, *, name: str | None = None, path: tuple = (),
                  strings: bool = True) -> None:
    """`name` = the artifact file name (only for PUBLIC_SCORE_PATHS); `path` = the keys down to `value` (a list adds an index);
    `strings` = run the private-area per-string checks (see _private_area_text)."""
    if depth > MAX_JSON_DEPTH:
        raise ValueError("JSON nesting limit")
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError("nonfinite JSON number")
    if isinstance(value, dict):
        for key, child in value.items():
            normalized = re.sub(r"[^a-z0-9]", "", key.casefold())
            if normalized in SENSITIVE_KEYS and _populated(child) and not _public_score_path(name, path, key, child):
                violations["sensitive_json_fields"] += 1
            if key in {"schema", "schema_version"} and isinstance(child, str):
                if re.search(r"device[-_]actual[-_](?:holdings|export)(?:/|$)", child, re.I):
                    violations["private_device_schema"] += 1
            # Account holdings (owner 2026-12-05, ACCOUNT_STORAGE_DESIGN_20261205.md §6.2, §7 item 3; added check only): the
            # account ledger schema under any spelling of the key.
            if normalized in {"schema", "schemaversion"} and isinstance(child, str) and ACCOUNT_HOLDINGS_SCHEMA.search(child):
                violations["private_device_schema"] += 1
            # Private area: a `kis-` / `private-` schema name under any spelling of the key, no exception in JSON.
            if normalized in {"schema", "schemaversion"} and isinstance(child, str) \
                    and child.strip().casefold().startswith(PRIVATE_SCHEMA_PREFIXES):
                violations["private_area_schema"] += 1
            if strings and kis_marker_count(key):
                violations["kis_markers"] += 1
            _inspect_json(child, violations, depth + 1, name=name, path=path + (key,), strings=strings)
    elif isinstance(value, list):
        for index, child in enumerate(value):
            _inspect_json(child, violations, depth + 1, name=name, path=path + (index,), strings=strings)
    elif isinstance(value, str):
        # The account ledger's ownership value, as any string value under any key (design §6.2; added check only).
        if value.strip().upper() == ACCOUNT_HOLDINGS_OWNERSHIP:
            violations["private_device_schema"] += 1
        # JSON escapes must not hide a contact address from the raw-text scan.
        if SECRET_PATTERNS[0].search(value):
            violations["secret_patterns"] += 1
        # Nor a KIS marker or a private Worker path (an escaped slash or letter decodes back before this check).
        if strings and kis_marker_count(value):
            violations["kis_markers"] += 1
        if strings and private_value_path(value):
            violations["private_area_paths"] += 1


def _valid_woff2_header(payload: bytes) -> bool:
    """WOFF2 table directory header (W3C WOFF2 5.1): 48 bytes, big-endian.

    Signature wOF2, a single-font TrueType or CFF flavor (no collection), declared length equal to the real size,
    a sane table count, zero reserved field, a compressed block inside the file, and no extended-metadata or
    private-data block (nothing that could carry extra payload beside the glyph tables).
    """
    if len(payload) < 48:
        return False
    (signature, flavor, length, num_tables, reserved, total_sfnt_size, total_compressed_size, _major, _minor,
     meta_offset, meta_length, meta_orig_length, priv_offset, priv_length) = struct.unpack(">4sIIHHIIHHIIIII", payload[:48])
    return (
        signature == b"wOF2"
        and flavor in (0x00010000, 0x4F54544F)  # TrueType outlines or 'OTTO'
        and length == len(payload)
        and 0 < num_tables <= 64
        and reserved == 0
        and total_sfnt_size > 0
        and 0 < total_compressed_size < length - 48
        and meta_offset == meta_length == meta_orig_length == 0
        and priv_offset == priv_length == 0
    )


def _check_payload(name: str, payload: bytes, violations: Counter) -> None:
    try:
        if name in {'icon-192.png', 'icon-512.png'}:
            if not payload.startswith(b'\x89PNG\r\n\x1a\n') or hashlib.sha256(payload).hexdigest() != APPROVED_SHA256[name]:
                violations['unapproved_content'] += 1
            return
        if name in FONT_FILES:
            # Binary font exception (see FONT_FILES): size cap, WOFF2 structure, pinned hash; no text scans.
            if len(payload) > FONT_MAX_BYTES:
                violations['oversized_files'] += 1
            elif not _valid_woff2_header(payload):
                violations['invalid_font'] += 1
            elif hashlib.sha256(payload).hexdigest() != APPROVED_SHA256[name]:
                violations['unapproved_content'] += 1
            return
        if name == OPERATING_DISPLAY_AXES_FILENAME:
            # Raw bytes as committed: size cap and hash pin first; every text rule and the schema check below still run.
            if len(payload) > OPERATING_DISPLAY_AXES_MAX_BYTES:
                violations["oversized_files"] += 1
            if hashlib.sha256(payload).hexdigest() != OPERATING_DISPLAY_AXES_SHA256:
                violations["unapproved_content"] += 1
        text = payload.decode("utf-8", errors="strict")
        if any(ord(character) < 32 and character not in "\t\n\r" for character in text):
            raise ValueError("binary control character")
        violations["secret_patterns"] += sum(len(pattern.findall(text)) for pattern in SECRET_PATTERNS)
        if not violations["secret_patterns"]:
            del violations["secret_patterns"]
        per_string = _private_area_text(name, text, violations, _pages_private_exception(name, payload))
        preview = example_preview_violations(name, text)
        if preview:
            violations["example_preview_boundary"] += preview
        if name.endswith(".json"):
            value = json.loads(text, object_pairs_hook=_unique_pairs, parse_constant=_reject_constant)
            _inspect_json(value, violations, name=name, strings=per_string)
            if name == "sec-m2-candidates.json":
                try:
                    require_public_candidates(value)
                except ValueError:
                    violations["m2_candidate_boundary"] += 1
            if name in {'data.json', 'entities.json', 'actual-catalog.json'}:
                try:
                    if name == 'data.json':
                        require_public_bundle(value)
                    else:
                        require_public_catalog(name, value)
                except PublicPriceBoundaryError:
                    violations['public_price_boundary'] += 1
            payload = json.dumps(
                value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False,
            ).encode("utf-8", errors="strict")
        if name == SEC_PUBLIC_FILENAME:
            try:
                require_public_inputs(value)
            except ValueError:
                violations["sec_public_boundary"] += 1
        elif name == CLASSIFICATION_FILENAME:
            try: require_public_classification(value)
            except ValueError: violations['classification_boundary'] += 1
        elif name in SCREEN_FILENAMES:
            try: require_public_screen(name, value)
            except ValueError: violations['public_screen_boundary'] += 1
        elif name == UNIVERSE_SHARES_FILENAME:
            try: require_universe_shares(value)
            except ValueError: violations['universe_shares_boundary'] += 1
        elif name == UNIVERSE_CODES_FILENAME:
            try: require_universe_codes(value)
            except ValueError: violations['universe_codes_boundary'] += 1
        elif name == COMPANY_NAMES_FILENAME:
            try: require_company_names_ko(value)
            except ValueError: violations['company_names_boundary'] += 1
        elif name == QGV2_FILENAME:
            try: require_qgv2(value)
            except ValueError: violations['qgv2_boundary'] += 1
        elif name == QGV_OFFICIAL_SEC_INPUT_FILENAME:
            try: require_qgv2(value)
            except ValueError: violations['qgv_official_sec_input_boundary'] += 1
        elif name == COMPANY_LOGOS_FILENAME:
            try: require_company_logos(value)
            except ValueError: violations['company_logos_boundary'] += 1
        elif name == UNIVERSE_DOMAINS_FILENAME:
            try: require_universe_domains(value)
            except ValueError: violations['universe_domains_boundary'] += 1
        elif name == UNIVERSE_QG_FILENAME:
            try: require_universe_qg(value)
            except ValueError: violations['universe_qg_boundary'] += 1
        elif name == DISCLOSURES_FILENAME:
            try: require_sec_disclosures(value)
            except ValueError: violations['sec_disclosures_boundary'] += 1
        elif name == OPERATING_DISCLOSURES_FILENAME:
            try: require_operating_disclosures(value)
            except ValueError: violations['operating_disclosures_boundary'] += 1
        elif name == NEWS_SIGNALS_FILENAME:
            try: require_news_signals(value)
            except ValueError: violations['news_signals_boundary'] += 1
        elif name == MACRO_EVIDENCE_FILENAME:
            try: require_macro_evidence(value)
            except ValueError: violations['macro_evidence_boundary'] += 1
        elif name in DART_FILENAMES:
            try: require_dart_public(name, value)
            except ValueError: violations['dart_public_boundary'] += 1
        elif name == FORWARD_LEDGER_FILENAME:
            try: require_forward_ledger(value)
            except ValueError: violations['forward_ledger_boundary'] += 1
        elif name == QGV_OFFICIAL_FILENAME:
            try: require_qgv_official(value)
            except ValueError: violations['qgv_official_boundary'] += 1
        elif name == QGV_OFFICIAL_STATUS_FILENAME:
            try: require_qgv_official_status(value)
            except ValueError: violations['qgv_official_status_boundary'] += 1
        elif name == OPERATING_DISPLAY_AXES_FILENAME:
            try: require_operating_display_axes(value)
            except ValueError: violations['operating_display_axes_boundary'] += 1
        elif hashlib.sha256(payload).hexdigest() != APPROVED_SHA256[name]:
            violations["unapproved_content"] += 1
    except (ValueError, UnicodeError, RecursionError, OverflowError):
        violations["invalid_format"] += 1


# Files whose raw bytes the cross-file check below needs (A-2): the publication and the SEC input it pins.
PINNED_PAIR = (QGV_OFFICIAL_FILENAME, QGV_OFFICIAL_SEC_INPUT_FILENAME)


def _check_official_sec_input(payloads: dict, violations: Counter) -> None:
    """A-2 (owner approval 2026-12-06): `sec-qgv2-official.json` only beside a valid `qgv-official.json` of the same artifact,
    and only as exactly the bytes that publication pins (qgv_official.require_sec_input). Absent file: nothing to check."""
    body = payloads.get(QGV_OFFICIAL_SEC_INPUT_FILENAME)
    if body is None:
        return
    try:
        official = parse_qgv_official(payloads[QGV_OFFICIAL_FILENAME])
        require_qgv_official_sec_input(official, body)
    except (KeyError, ValueError):
        violations['qgv_official_sec_input_pin'] += 1


def _read_regular(fd: int, limit: int, violations: Counter) -> bytes | None:
    metadata = os.fstat(fd)
    if not stat.S_ISREG(metadata.st_mode):
        violations["nonregular_entries"] += 1
        return None
    if metadata.st_size > limit:
        violations["oversized_files"] += 1
        return None
    with os.fdopen(fd, "rb", closefd=False) as handle:
        payload = handle.read(limit + 1)
    if len(payload) > limit:
        violations["oversized_files"] += 1
        return None
    return payload


def scan_artifact(artifact_dir: str | Path) -> dict:
    """Return only category counts; never return artifact paths or contents."""
    violations = Counter()
    files_scanned = 0
    seen = set()
    pinned = {}
    try:
        # Directory fd and no-follow child opens also prevent check/open races.
        root_fd = os.open(artifact_dir, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            with os.scandir(root_fd) as entries:
                for index, entry in enumerate(entries):
                    if index >= MAX_ENTRIES:
                        violations["excessive_entries"] += 1
                        break
                    name = entry.name
                    if name not in ALLOWED_NAMES:
                        violations["unexpected_entries"] += 1
                    else:
                        seen.add(name)
                    if not entry.is_file(follow_symlinks=False):
                        violations["nonregular_entries"] += 1
                        continue
                    if name not in ALLOWED_NAMES:
                        continue
                    try:
                        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=root_fd)
                        try:
                            payload = _read_regular(fd, MAX_FILE_BYTES, violations)
                        finally:
                            os.close(fd)
                        if payload is not None:
                            files_scanned += 1
                            _check_payload(name, payload, violations)
                            if name in PINNED_PAIR:
                                pinned[name] = payload
                    except OSError:
                        violations["unreadable_entries"] += 1
        finally:
            os.close(root_fd)
        _check_official_sec_input(pinned, violations)
        missing = len((APPROVED_SHA256.keys() | {OPERATING_DISPLAY_AXES_FILENAME}) - seen)
        if missing:
            violations["missing_files"] += missing
    except (OSError, ValueError):
        violations["invalid_artifact_directory"] += 1
    return _receipt(violations, files_scanned)


def _plain_tar_layout(payload: bytes, violations: Counter) -> bool:
    """Inspect physical headers too: tarfile otherwise hides extension records.

    The upload step must set TAR_OPTIONS='--owner=0 --group=0 --numeric-owner'.
    Only ordinary GNU/USTAR headers, zero padding and the zero EOF trailer are
    accepted. Owner names may also be 'root' for equivalent local GNU fixtures.
    """
    block_size = tarfile.BLOCKSIZE
    if len(payload) % block_size or len(payload) < block_size * 2:
        violations["invalid_archive"] += 1
        return False
    offset = 0
    for _ in range(MAX_ENTRIES + 1):
        block = payload[offset:offset + block_size]
        if block == bytes(block_size):
            if len(payload) - offset < block_size * 2 or any(payload[offset:]):
                violations["invalid_archive"] += 1
                return False
            return True
        if len(block) != block_size:
            violations["invalid_archive"] += 1
            return False
        member = tarfile.TarInfo.frombuf(block, encoding="utf-8", errors="strict")
        if member.type not in {tarfile.REGTYPE, tarfile.AREGTYPE, tarfile.DIRTYPE}:
            violations["nonregular_entries"] += 1
            if member.type in {tarfile.XHDTYPE, tarfile.XGLTYPE,
                               tarfile.GNUTYPE_LONGNAME, tarfile.GNUTYPE_LONGLINK}:
                violations["unsupported_archive_metadata"] += 1
            return False
        if member.type == tarfile.DIRTYPE and member.name not in {".", "./"}:
            violations["nonregular_entries"] += 1
            return False
        name_field = block[:100]
        name_bytes = name_field.split(b"\0", 1)[0]
        owner_fields = ((265, member.uname), (297, member.gname))
        metadata_valid = (
            block[257:265] in {b"ustar  \0", b"ustar\00000"}
            and member.uid == 0 and member.gid == 0
            and member.devmajor == 0 and member.devminor == 0
            and member.mode in {
                0o600, 0o644, 0o700, 0o755,
                stat.S_IFREG | 0o600, stat.S_IFREG | 0o644,
                stat.S_IFDIR | 0o700, stat.S_IFDIR | 0o755,
            }
            and not member.linkname and block[157:257] == bytes(100)
            and name_field == name_bytes.ljust(100, b"\0")
            and not any(block[345:])
        )
        for start, owner in owner_fields:
            metadata_valid = metadata_valid and owner in {"", "root"}
            metadata_valid = metadata_valid and block[start:start + 32] == owner.encode().ljust(32, b"\0")
        for start, length in ((100, 8), (108, 8), (116, 8), (124, 12),
                              (136, 12), (148, 8), (329, 8), (337, 8)):
            field = block[start:start + length]
            number, separator, padding = field.partition(b"\0")
            # No ignored bytes after a terminator; GNU checksum ends NUL-space.
            metadata_valid = metadata_valid and bool(re.fullmatch(rb" *[0-7]* *", number))
            metadata_valid = metadata_valid and (not separator or all(byte in b" \0" for byte in padding))
        if not metadata_valid:
            violations["unsupported_archive_metadata"] += 1
            return False
        if member.size < 0 or member.size > MAX_FILE_BYTES:
            violations["oversized_files"] += 1
            return False
        if member.type == tarfile.DIRTYPE and member.size:
            violations["invalid_archive"] += 1
            return False
        data_end = offset + block_size + member.size
        next_offset = ((data_end + block_size - 1) // block_size) * block_size
        if next_offset > len(payload) or any(payload[data_end:next_offset]):
            violations["invalid_archive"] += 1
            return False
        offset = next_offset
    violations["excessive_entries"] += 1
    return False


def validate_pages_tar(archive_path: str | Path) -> dict:
    """Check a raw GitHub Pages artifact.tar in place, without extracting it."""
    violations = Counter()
    files_scanned = 0
    seen = set()
    pinned = {}
    root_seen = False
    try:
        fd = os.open(archive_path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            metadata = os.fstat(fd)
            if not stat.S_ISREG(metadata.st_mode):
                violations["nonregular_entries"] += 1
                return _receipt(violations, files_scanned)
            if metadata.st_size > MAX_ARCHIVE_BYTES:
                violations["oversized_archive"] += 1
                return _receipt(violations, files_scanned)
            with os.fdopen(fd, "rb", closefd=False) as handle:
                payload = handle.read(MAX_ARCHIVE_BYTES + 1)
                if len(payload) > MAX_ARCHIVE_BYTES:
                    violations["oversized_archive"] += 1
                    return _receipt(violations, files_scanned)
                if not _plain_tar_layout(payload, violations):
                    return _receipt(violations, files_scanned)
                # Pages upload uses an uncompressed tar. Compression and PAX
                # metadata are outside the approved transport shape.
                with tarfile.open(fileobj=io.BytesIO(payload), mode="r:") as archive:
                    for index, member in enumerate(archive):
                        if index >= MAX_ENTRIES:
                            violations["excessive_entries"] += 1
                            break
                        if archive.pax_headers or member.pax_headers:
                            violations["unsupported_archive_metadata"] += 1
                        if member.name in {".", "./"} and member.type == tarfile.DIRTYPE:
                            if root_seen:
                                violations["duplicate_entries"] += 1
                            root_seen = True
                            continue
                        name = member.name[2:] if member.name.startswith("./") else member.name
                        if name not in ALLOWED_NAMES:
                            violations["unexpected_entries"] += 1
                        elif name in seen:
                            violations["duplicate_entries"] += 1
                        else:
                            seen.add(name)
                        if member.type not in {tarfile.REGTYPE, tarfile.AREGTYPE}:
                            violations["nonregular_entries"] += 1
                            continue
                        if name not in ALLOWED_NAMES:
                            continue
                        if member.size < 0 or member.size > MAX_FILE_BYTES:
                            violations["oversized_files"] += 1
                            continue
                        source = archive.extractfile(member)
                        if source is None:
                            violations["invalid_archive"] += 1
                            continue
                        with source:
                            payload = source.read(MAX_FILE_BYTES + 1)
                        if len(payload) != member.size:
                            violations["invalid_archive"] += 1
                            continue
                        files_scanned += 1
                        _check_payload(name, payload, violations)
                        if name in PINNED_PAIR:
                            pinned[name] = payload
                _check_official_sec_input(pinned, violations)
        finally:
            os.close(fd)
        missing = len((APPROVED_SHA256.keys() | {OPERATING_DISPLAY_AXES_FILENAME}) - seen)
        if missing:
            violations["missing_files"] += missing
    except (OSError, ValueError, tarfile.TarError, UnicodeError, RecursionError, OverflowError):
        violations["invalid_archive"] += 1
    return _receipt(violations, files_scanned)


class _SafeArgumentParser(argparse.ArgumentParser):
    def error(self, _message: str) -> None:
        print(json.dumps(_receipt(Counter({"invalid_arguments": 1}), 0), sort_keys=True))
        raise SystemExit(1)


def main(argv: list[str] | None = None) -> int:
    parser = _SafeArgumentParser(description=__doc__)
    inputs = parser.add_mutually_exclusive_group(required=True)
    inputs.add_argument("--artifact-dir")
    inputs.add_argument("--pages-artifact")
    args = parser.parse_args(argv)
    receipt = scan_artifact(args.artifact_dir) if args.artifact_dir else validate_pages_tar(args.pages_artifact)
    print(json.dumps(receipt, sort_keys=True))
    if args.pages_artifact and receipt["pages_artifact_guard"] == "PASS":
        size = os.stat(args.pages_artifact).st_size
        if size > ARCHIVE_WARN_BYTES:
            print(f"::warning title=Pages artifact size::{size} bytes is above the {ARCHIVE_WARN_BYTES} byte warning line "
                  f"(limit {MAX_ARCHIVE_BYTES})", file=sys.stderr)
    return 0 if receipt["pages_artifact_guard"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
