# Debugging discipline

The expensive part is not fixing. It is attributing.

## Elimination matrix

List the variables that could explain the failure, then remove them one at a time. Read code only after one remains.

| Variable | Isolation | What it proved |
|---|---|---|
| Path encoding | Chinese path vs pure ASCII path | Both failed → encoding irrelevant |
| Run mode | Source process vs packaged binary | Source 6/6 passed, binary failed from 2nd try → packaged mode |
| Invocation | Shell directly vs program spawning it | Shell fine → not the target program |
| Arguments | Minimal set vs full set | Both failed → not arguments |
| Resource state | Port busy vs port free | Free still failed → not the port |

Worked example: a packaged binary failed to start a child process with `exit 5`, zero output, 24ms. Three earlier attempts blamed Java version, port conflict, and a launcher wrapper — all wrong. The matrix above reduced it to `windowsHide` in the packaged build in four experiments.

## Order of effects

**Any flag used for a decision must be read before the side effect that changes it.**

Real bug: the "died silently" check ran after the code that pushed a diagnostic line into the log. The check was `totalLines === 0`. The diagnostic line made it 1. The retry logic never fired once — for weeks of real use — while looking correct in review.

```js
// wrong
if (silent) pushDiagnostic();          // totalLines becomes 1
const diedSilently = totalLines === 0; // never true

// right
const diedSilently = totalLines === 0;
if (diedSilently) { record(exitInfo.silent = true); pushDiagnostic(); }
```

Corollary: when a guard "doesn't seem to trigger", print the inputs at the guard, not the outcome.

## N green rounds is not a fix

- Run at least six rounds after a fix.
- Then change one triggering condition — different directory, different entry point, different load — and run again.
- If the fix only pushed the trigger further out, say "mitigated, not fixed".
- When truly unfixed, three actions: retry automatically, give the user a recovery path they can execute ("close the window, reopen the app"), and list it under known issues.

A fix that passed six rounds and failed on the seventh was reported as fixed in this repository's history. That report was wrong, and it cost more trust than the bug.

## Attribution rules

| Bad attribution | Why it survives | Replace with |
|---|---|---|
| "The version is too new" | Unfalsifiable | A/B the version, or drop the claim |
| "Environment issue" | Names nothing | Which variable, which value, which experiment |
| "Probably a race" | Feels sophisticated | Make it fail on demand, then you have a race |
| "It works now" | No causal link | What changed, and did it change before or after |
| "Intermittent" | True but useless | Frequency, conditions, and what makes it reliable |

If two runs disagree, the failure is conditional. Find the condition; frequency is not a diagnosis.

## Cheap habits that pay

- **Fix the smallest thing that reproduces.** A 3-line script that fails is worth more than the app that fails.
- **Change one variable per run.** Two changes, one result, zero information.
- **Keep the failing case after the fix.** It becomes the regression test; without it, the same bug returns with the same confidence.
- **Write the cause into the code as a comment** where the constraint lives, not into the commit message. The next reader sees the code.
