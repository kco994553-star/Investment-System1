# Private routes contract (P1, D-1216-6-4)

Status: the Worker code follows this document (`worker/src/index.js`, tests in `worker/tests/private-assembly.test.mjs`).
Nothing is deployed yet; deployment goes through the `private-worker` environment with the owner's Approve. The run link is posted on #437
(owner request 12/16 18:37 KST).

Scope comes from owner approval 7758997998 (D-1216-6-4) and the Codex asset list, version 3, which Codex passed with
0 blockers (7768091549). The rest stays as it is. The public Pages app shell and its public files do not change here.
P2 (screen switch), P3 (removing data from Pages) and P4 (tidying the public schedules) each need their own approval.

## 1. Routes

There are six routes. Each one accepts `GET` only, needs the owner sign-in, and returns `Cache-Control: no-store`.

| Route | Query | Answer | Cap |
|---|---|---|---|
| `/private/qgv` | none | The private official QGV edition. V uses the verified KIS regular-session close (D-1216-6-5); the cutoff is defined in §4. | 1,800,000 B |
| `/private/classification` | none | The classification, including the KEYWORD theme memberships that left the public file. | 1,800,000 B |
| `/private/macro` | none | Macro evidence lines and screen summary, including any series held back from the dated public release. | 1,800,000 B |
| `/private/charts` | `?company=<KEY>` | One company's `company-financial-charts` trends v2 section (#793, `FINANCIAL_CHART_METHODS.md`). | 262,144 B per company |
| `/private/relations` | `?company=<KEY>` | One company's relations: verified facts plus the inferred relations kept private. | 262,144 B per company |
| `/private/disclosures` | `?company=<KEY>` | One company's disclosure list (SEC metadata only). | 262,144 B per company |

`<KEY>` uses the same syntax and membership rules as `/kis/stock?symbol=`. The raw query string must match exactly, so
there are no other parameters, no fragment and no alternate encoding. Membership is decided by the pinned shard, never
by the Worker.

## 2. Where the bytes come from

- **Repository and branch.** The private repository `investment-system1-kis-private`, branch `data`, read with the
  existing read-only token `PRIVATE_REPO_READ_TOKEN`. No new secret is added, and no token is placed in the public
  repository.
- **Root file.** `views/private-assembly.json`, at most 262,144 B, schema `private-assembly-root/1`:

  ```json
  {"schema": "private-assembly-root/1", "publication_scope": "OWNER_PRIVATE_ONLY",
   "edition_day": "YYYY-MM-DD", "release_tag": "private-assembly-YYYYMMDD", "generation_sha256": "<64 hex>",
   "buckets": 64, "bucket_rule": "sha256(key)[0]>>2",
   "whole": {"qgv": PIN, "classification": PIN, "macro": PIN},
   "per_company": {"charts": {"asset": PIN, "shards": {"NN.json": SHARD_PIN}}, "relations": {...}, "disclosures": {...}},
   "inputs": [{"name": "<public file name>", "sha256": "<64 hex>", "origin": "PUBLIC_RELEASE|PAGES_ROLLING", "tag_or_as_of": "..."}]}
  ```

  - `PIN` is `{"asset_id": int, "bytes": int, "sha256": hex64}` and names an asset of the private release `release_tag`.
  - Each per-company route has exactly one release asset, `per_company.<route>.asset` (a `PIN` of `release_tag`; the
    Worker never reads the whole asset, only one member by Range). Every member of that route lives inside it.
  - `SHARD_PIN` is `{"bytes": int, "sha256": hex64}` for `views/private-assembly/<route>/NN.json`. A shard is at most
    262,144 B. It has exactly the keys `{"route", "asset_id", "members"}`. `route` and `asset_id` must equal the route
    name and `per_company.<route>.asset.asset_id`, otherwise `PRIVATE_SHARD_INVALID`. `members` maps `<KEY>` to
    `{"offset", "bytes", "sha256"}` inside that asset, with `offset + bytes <= asset.bytes` and `bytes <= 262,144`,
    the same way `/kis/pack` resolves a member from its pack entry.
- **Reads per request.** A whole route takes three GitHub reads: root, asset API, then the asset. A per-company route
  takes four: root, shard (pinned), the asset API for `per_company.<route>.asset.asset_id`, then one Range read of the
  member. These are the same read counts and the same 302 handling as `/kis/stock`.
- **Verification before any byte goes out.** Size and sha256 must equal the pin. A member must equal its shard entry.
  The root's `publication_scope` must be `OWNER_PRIVATE_ONLY`.
- **Answer bytes.** Each asset and each member is gzip-compressed JSON. The Worker sends the verified bytes unchanged
  with `Content-Type: application/json` and `Content-Encoding: gzip`, the same way `/kis/stock` answers.
- **`inputs`.** This records which public files the assembly used and where each came from (P1 list, version 3):
  - Included files (17) come from the dated public release.
  - Held files (7) and the out-of-scope `actual-catalog.json` come from the Pages rolling copy (`PAGES_ROLLING`).

  The Worker does not check `inputs`; the assembly job and the Codex review do.

## 3. Failures (fixed codes, no body text from upstream)

| Code | HTTP | When |
|---|---|---|
| `AUTH_FORBIDDEN` / `AUTH_UNAVAILABLE` | 403 / 503 | Same as the existing routes. |
| `PRIVATE_NOT_READY` | 503 | The root is absent (404), or the route's entry is absent from the root. |
| `PRIVATE_ROOT_INVALID` | 502 | The root fails the schema above, or `publication_scope` is wrong. |
| `PRIVATE_SHARD_INVALID` | 502 | A shard's size or sha256 differs from its pin, or the shard fails its schema. |
| `PRIVATE_COMPANY_NOT_FOUND` | 404 | The key is not in its bucket's shard. |
| `PRIVATE_ASSET_INVALID` | 502 | The asset is over its cap, or its size or sha256 differs from its pin. |
| `REQUEST_INVALID` | 400 | Any other query, method or encoding. |
| `TOKEN_*`, `UPSTREAM_*`, `REPO_MOVED` | as today | Same read-token handling as `/kis/*` (`kisTokenDate`, `kisUpstreamState`). |

Nothing is cached, logged or redirected. The token, asset URLs and upstream bodies never appear in a response.

## 4. `/private/qgv` price cutoff (D-1216-6-5, Codex 7760836920)

- **Evaluation day.** For a US trading day d, the edition uses only the KIS regular-session closes of d that the
  designated daily collection run stored and verified in the private repository by **05:45 UTC on the calendar day after
  d**. A Friday is cut off on Saturday.
- **Missing closes.** A company without such a receipt gets the price input `NA`. V, gates and ranks then follow the
  existing calc 23.1 missing-value rules. Nothing is filled with 0 or with an earlier close.
- **Late bars.** Bars that arrive later, and corrected bars, go only into later editions. An edition that has been
  issued is never rewritten.
- **Skipped editions.** A failed, locked or `review_required` collection means no edition for d. The reason is
  recorded separately from the per-company `NA`s of a successful edition.
- **First edition.** Take the time of the first successful assembly, convert it to the US exchange date, and the next
  trading day is the first d. Before that there is no private official edition. The 11/11 baseline stays.
- **Public central QGV.** It keeps its existing rules.

## 5. What the implementation PR must test

1. Each route accepts only its exact path, method and query. Any other form gives `REQUEST_INVALID`.
2. With no root, or with the route missing from the root, the answer is `PRIVATE_NOT_READY`.
3. A pin, shard or member mismatch of one byte gives the fixed code, and no bytes are sent. A shard whose `route` or
   `asset_id` differs from the root, or a member outside its asset, gives `PRIVATE_SHARD_INVALID`.
4. Over-cap assets are refused before they are fully read.
5. Without sign-in the answer is `AUTH_FORBIDDEN`, and no GitHub read happens.
6. The existing routes (`/history`, `/kis/*`, `/private/data`) answer exactly as before.
7. The response headers never include a token, an asset URL or `Location`.

## 6. Not in this contract

- The assembly workflow in the private repository is a separate private PR, and its first run is reported on #437.
- The dated public release attachment step in `sec-daily-public-inputs.yml` is a separate PR. Codex reviews that the
  attached files match the 17-file list, that held macro series are absent from both the evidence file and the screen
  summary, and that the Census attribution text is kept.
- Screen use of these routes is P2 and needs its own approval.
