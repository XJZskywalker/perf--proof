# perf-proof

A skill for making performance claims and completion claims checkable. It covers the four moves that produce large speedups, how to measure them so the number survives review, how to prove a feature works by actually clicking it, and the report format that lets a reviewer re-run everything.

Built from real work on a Minecraft server management panel: 62 tests, a 21-step click-through, and eight rounds of debugging an intermittent `exit 5`.

## What it says that most perf advice does not

> Large multiples come from one place: a program doing the same expensive thing over and over.

Measured, not asserted:

| Redone per call | Measured |
|---|---|
| Parse the same 6 files 30 times | 4.58ms → 0.183ms, 25× |
| Re-read a 41MB archive per poll | 2.25ms → 0.002ms, 1125× |
| Re-scan 40k log lines per poll | 14.15ms → 0.031ms, 455× |
| Re-read static files | 4617 → 7323 req/s, **1.6×** |

The last row is in the table on purpose. When the answer is 1.6×, the skill says to write 1.6× and name where the bottleneck moved. A methodology that cannot report a small number is not measuring.

## Install

```bash
git clone https://github.com/XJZskywalker/perf--proof.git perf-proof
mkdir -p ~/.workbuddy/skills
cp -r perf-proof ~/.workbuddy/skills/perf-proof
```

Requirements: Node 18+ for the two `.mjs` scripts, Python 3.9+ for the gate, local Edge or Chrome for click-through evidence. No npm install, no Playwright.

## Use

| Asked | Entry |
|---|---|
| "Make it faster" | `references/hotspots.md` — count repetitions before editing |
| "Prove it works" | `references/evidence.md` — CDP clicks, one assertion per step |
| "Why is it broken" | `references/debugging.md` — elimination matrix first |
| "Write it up" | `references/reporting.md` + `python scripts/report_lint.py report.md` |

One command to see the gate disagree with a bad report:

```bash
python scripts/report_lint.py examples/report-before.md   # 42/100, exit 1
python scripts/report_lint.py examples/report-after.md    # 100/100, exit 0
```

## Layout

```text
SKILL.md                    the procedure
AGENTS.md                   repo conventions and when to apply it
references/
  hotspots.md               four moves, invalidation rules, when caching is wrong
  measurement.md            A/B protocol, three ways a multiple gets inflated
  evidence.md               click-through, restart read-back, per-domain traps
  debugging.md              elimination matrix, order-of-effects bug, N-rounds rule
  reporting.md              six sections, four table shapes, wording rules
scripts/
  cdp-browser.mjs           real clicks over CDP, zero dependencies
  perf-ab.mjs               two variants, alternating rounds, average and best
  report_lint.py            scores a report, exits non-zero on errors
examples/
  report-before.md          a report the gate rejects
  report-after.md           a report the gate accepts
```

## What it does not do

- Does not find the hotspot. A profiler does that faster; this starts once you know which function.
- Does not judge whether a feature is worth building, only whether the claim holds.
- The gate reads a report, not a program. A well-formatted report of a badly measured number passes.

## License

MIT. See `LICENSE`.
