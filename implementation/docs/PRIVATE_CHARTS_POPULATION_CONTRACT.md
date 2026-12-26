# /private/charts — confirmed population basis of a one-company document (Main contract, 2026-12-20)

Status: Main contract proposal (#807 comment 7880772664 item 3; Codex: the peer population contract is Main's). Adds one
block to the per-company document of `PRIVATE_ROUTES_CONTRACT_P1.md` §`/private/charts`. No check is loosened, no Worker,
guard, workflow or methodology change, and no peer raw value reaches the screen.

## Problem

`web_app_scope_parts/company-financial-charts.js` caps a comparison cell's `eligible` at `doc.issuers.length - 1`. The
whole file (`company-financial-charts/2`) carries every roster issuer, so the cap is the roster size minus one. A
`/private/charts?company=<KEY>` document carries one issuer, so the cap is 0 and every real comparison (for example
`eligible = 8`) fails the parse.

## Contract

The per-company document keeps the whole file's header unchanged (`as_of`, `population_id`, `population_version`,
`roster_day`, `roster_sha256`, the v2 column headers) and its one `issuers[0]` entry. It adds:

```
"population": {
  "population_id":      <= the header population_id ('operating'),
  "population_version": <= the header population_version,
  "roster_day":         <= the header roster_day,
  "roster_sha256":      <= the header roster_sha256,
  "member_count":       <= issuers.length of the whole file it was cut from (integer, 1..2048)
}
```

Rules for the reader part (Codex, DC-118 parts PR):

1. `population` has exactly these five keys. The first four equal the same header fields of the document; otherwise
   the document is refused.
2. `member_count` is a safe integer with `issuers.length <= member_count <= 2048`.
3. The peer cap becomes `population.member_count - 1`. All other checks stay as they are, including
   `group.eligible <= market.eligible` and `n <= eligible`.
4. A whole file (no `population` block) keeps today's cap `issuers.length - 1`. A one-issuer document without the
   block is refused (no default).

Only counts travel. The peer means and medians are the producer's aggregates already in the cells; no peer issuer,
id or raw value is added.

## Who supplies it

- Producer `universe/company_financial_charts.py`: the whole file already writes `population_id`, `population_version`,
  `roster_day` and `roster_sha256`, and `member_count` = `len(doc['issuers'])`. The producer needs no change.
- Private assembly (`assembly/private_assembly.py`, private repo): there is no charts route yet (v1 has only macro and
  disclosures). When the charts route is added, it cuts each company's entry out of the pinned whole file and copies
  the header plus `member_count = len(whole['issuers'])` into `population`. The assembly's own check is that the
  block equals the pinned whole file's header.
- Worker and `kis-private.js`: unchanged. They return the envelope as it is (schema, edition_day, key).
