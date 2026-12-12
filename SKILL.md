---
name: perf-proof
description: Makes performance claims and completion claims checkable. Use when asked to speed code up, to prove a fix works, or to verify a feature by actually using it. Covers baseline measurement, the four moves that produce large speedups, browser click-through evidence, and the report format a reviewer can re-run.
agent_created: true
---

# perf-proof

A speedup that cannot be re-run is a story. So is a fix. This skill turns both into commands someone else can execute and get the same result.

The whole method rests on one finding from real work: **large multiples come from one place — a program doing the same expensive thing over and over.** Tuning the loop body, rewriting the function, adding a cache key: the ceiling is 1.5–3×. Stopping the repetition: 25–1125× was what actually got measured.

## Three ways in

| What was asked | What you do |
|---|---|
| "Make it faster" / "10× this" | Baseline, then count repetitions, then one of the four moves |
| "Prove it works" / "click through it yourself" | Real clicks via CDP, assertion per step, screenshot per step |
| "Why is it broken" | Elimination matrix first, root cause second, fix third |

One question, once, when the target is genuinely ambiguous: what would you click to see this working? Otherwise read the codebase and start.

## Baseline before anything

```bash
node scripts/perf-ab.mjs          # edit boot() to return your two variants
```

Two variants in one process, warmup round discarded, N alternating rounds, report average and best. A single run is not a measurement — JIT, page cache and connection pools are all cold on the first pass.

**Done when** the same command run three times moves less than 10%.

## Count the repetitions

Not the loop optimizations — the repetitions. For every request or poll, list what gets redone:

| Redone per call | Measured ceiling | Seen in practice |
|---|---|---|
| Read the same files | 2–10× | 0.355ms → 0.181ms |
| Parse the same text N times | 10–30× | 4.58ms → 0.183ms (24 fields, 30 parses) |
| Scan a large archive | 100–1000× | 2.25ms → 0.002ms (41MB jar) |
| Spawn a process | 100×+ | one java spawn per poll → 0ms cached |
| Recompute a full set | 100–500× | 14.15ms → 0.031ms (40k log lines) |
| Re-read static files | 1.5–3× | 4617 → 7323 req/s |

If one expensive action appears N times per call, **your theoretical ceiling is N.** Print that N before editing anything.

`references/hotspots.md` carries the four moves, the invalidation rules, and the seven cases where caching is the wrong answer.

**Done when** you can say "per request it redoes X, N times, at Y ms each" without looking at the code again.

## The four moves

Ordered by return, all of them in `references/hotspots.md`:

1. **Fingerprint cache** — key on `path + mtime + size`, invalidate on write, never cache failures.
2. **Short TTL memo** — 1–2s for expensive-but-stable work; 1000× for a poll, no staleness worth naming.
3. **Event-driven increment** — replace "re-scan everything on query" with "process one line on arrival".
4. **Preload** — small fixed assets into memory. Bounded by the OS page cache; expect 1.5–2×, not 100×.

## Reporting the number

Four columns, no exceptions: before, after, multiple, mechanism. Plus the measurement context in the same row — "40k log lines, 100 new per round" — because a multiple without a denominator is not a claim.

When the number is small, print the small number. A 1.6× static-asset result went into the report unchanged, with the reason: local disk reads were already 0.05ms thanks to the page cache, so the bottleneck had moved to the network boundary. `references/measurement.md` has the full protocol and the three ways a multiple gets inflated by accident.

## Evidence, not screenshots of nothing

```bash
node scripts/cdp-browser.mjs        # library, not a CLI: see examples/
```

No Playwright needed. Drives local Edge/Chrome headless over CDP with real mouse coordinates — not `el.click()`, which cannot fail on an overlay, a disabled button, or a one-pixel offset.

Two rules that decide whether the evidence is worth anything:

- **Screenshot while the state is still alive.** A dialog cancelled at the end of a step photographs as an empty page.
- **Every step asserts.** `waitForText` then `if (!found) throw`. A run that ends green without assertions is a run that proves nothing.

For anything written to disk, restart and read it back. `references/evidence.md` has the sequence and the field-specific traps (`data get block` only works on block entities; `setblock` on an identical block reports failure).

**Done when** the report contains a step table with timings and assertions, not a paragraph saying it worked.

## The gate

```bash
python scripts/report_lint.py report.md
```

Scores the delivery report, names the line, exits non-zero on errors: missing sections, a perf table without the four columns, an adjective standing where a number belongs, a "known issue" section that claims nothing is known. Style-only findings are warnings and never block.

Run it before delivering. It catches the failure this skill exists to prevent: a confident paragraph with nothing behind it.

## Handing it back

```text
/api/state      9.99ms → 1.04ms   9.6×   detect memo + parse cache
readAllFields   4.58ms → 0.183ms  25×    one parse shared by 24 fields
static          4617 → 7323 req/s 1.6×   preload; bottleneck moved to network

Fixed:  #22 retry never fired — flag read after the side effect that set it
Unfixed: exit 5 after repeated start/stop on packaged build; retry ×2 + restart hint
Rerun:  node scripts/perf-ab.mjs && node scripts/e2e-ui.mjs
```

Two lines on what stayed broken, because the honest gap is the part a reviewer checks first.

## What this does not do

- Does not tell you whether a feature is worth building, only whether the claim holds.
- Does not replace a profiler. Sampling is faster for finding the unknown hotspot; this skill starts after you know which function.
- The gate reads a report, not a program. A well-formatted report of a badly measured number passes.
