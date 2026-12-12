# AGENTS.md

## The gate

```bash
python scripts/report_lint.py report.md
```

Exit code is non-zero on errors: a missing section, an adjective where a number belongs, a multiple with no denominator, an empty "what stayed broken" section. Run it before delivering a report. Warnings print and never block, because style is not an incident.

To see what it checks without a file:

```bash
python scripts/report_lint.py --list-rules
```

## When to apply the skill

| Trigger | Read |
|---|---|
| "faster", "optimize", "10× this" | `references/hotspots.md`, then `references/measurement.md` |
| "prove it", "click through it" | `references/evidence.md` |
| "why is it broken" | `references/debugging.md` |
| writing the delivery note | `references/reporting.md` |

Before claiming a fix: apply `references/debugging.md` §"N green rounds is not a fix". A fix that passes six rounds and fails on the seventh is a mitigation, and the report must say so.

## Editing this repository

The skill's own claims are subject to the skill. Two consequences:

- Every number in `README.md` and `references/` came from a command that can be re-run. Do not add a multiple without the command that produced it.
- `examples/report-after.md` must keep passing `report_lint.py` at 100/100. `examples/report-before.md` must keep failing. They are the gate's own test fixture:

```bash
python scripts/report_lint.py examples/report-after.md || echo "FIXTURE BROKEN: should pass"
python scripts/report_lint.py examples/report-before.md && echo "FIXTURE BROKEN: should fail"
```

- Scripts stay dependency-free. `cdp-browser.mjs` speaks CDP over Node's built-in WebSocket; adding Playwright would turn a 200-line file into a node_modules tree and make the skill unusable in a fresh clone.
- `report_lint.py` uses the standard library only. No `pip install` in the install path, or the gate stops being free.

## Voice

Same rules the skill enforces on reports: verb first, one idea per sentence, a number instead of an adjective, limitations stated plainly. A skill about checkable claims that hedges its own claims is not worth installing.

Chinese and English both appear in this repository — references and examples carry Chinese because the source project and its reports were Chinese. Keep whichever language the source material was in; do not machine-translate a number's context.
