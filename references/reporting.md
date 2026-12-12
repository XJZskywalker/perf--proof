# Report format

The report is the deliverable. Everything else is raw material for it.

## Six sections

```markdown
## 结论
## 证据
## 修了什么
## 没做到什么
## 怎么复现
## 下一步
```

| Section | Contents | Fails when |
|---|---|---|
| 结论 | One sentence: done, partly done, not done, how far | Contains an adjective |
| 证据 | Tables: perf, steps, assertions | Prose instead of a table |
| 修了什么 | Bug table: symptom → root cause → fix | Root cause is "environment" |
| 没做到什么 | Known issues, with status | Empty when something is known |
| 怎么复现 | Commands and paths | Missing |
| 下一步 | Max 3, ordered by return | A wish list |

## Table shapes

**Performance** — four columns plus context:

| Path | Before | After | Multiple | Mechanism | Context |
|---|---|---|---|---|---|
| `detectServer` | 2.25ms | 0.002ms | 1125× | 1.5s TTL memo | 2000 calls, averaged |
| static assets | 4617 req/s | 7323 req/s | 1.6× | preload | 16 concurrent × 3000 req × 5 rounds |

**Steps** — what was clicked, how long, what proved it worked:

| Step | Action | Time | Assertion |
|---|---|---|---|
| `edit-spawn-limit` | type 50, Enter | 581ms | "已保存" appears; `bukkit.yml` shows 50 |

**Bugs** — numbered, continuous across sessions:

| # | Symptom | Root cause | Fix |
|---|---|---|---|
| 22 | crash in 20ms, no log | flag read after the side effect that set it | read first, store in exitInfo |

**Known issues** — never empty when something is known:

| Issue | Scope | Status |
|---|---|---|
| exit 5 after repeated start/stop | packaged Windows build only | retry ×2 + restart hint; **not fixed** |

## Wording rules

- No "smooth", "significant", "substantially", "much faster". A number or nothing.
- A multiple never travels without its denominator.
- "Not fixed" is a complete sentence. Decorate it and it reads as an excuse.
- The gap goes near the top, not in a footnote at the bottom.

## Calibrating a claim

Before writing "optimized", check the claim against this table:

| Written | Reader can | Verdict |
|---|---|---|
| "Significantly faster" | Nothing | Rejected by the gate |
| "9.6× faster" | Ask for the command | Half-accepted |
| "9.99ms → 1.04ms (9.6×), 200 calls averaged, detect memo + parse cache" | Reproduce it | Accepted |
| "9.99ms → 1.04ms, and here is why it is not 100×: the remaining 1ms is the HTTP round trip" | Reproduce it and argue with the reasoning | Accepted |

## Delivery note

Three lines, always:

```text
Changed: 4 files, 2 interfaces, no schema change
Verified: 21 steps, 3 assertions per page, restart read-back
Not verified: cold start on a machine without Java installed
```

"Not verified" is the line reviewers trust most, because it is the only one they cannot get from reading the diff.
