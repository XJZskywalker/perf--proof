# Measurement

## Protocol

1. **Same machine, same data, same process.** Two variants booted in one process, differing by one flag. Two machines or two runs on different data produces a comparison of the weather.
2. **Warmup round, discarded.** First pass has a cold JIT, cold page cache, cold connection pool.
3. **Alternate.** before, after, before, after — not "all before" then "all after". Machine state drifts over minutes.
4. **Report average and best.** Best alone flatters; average alone hides variance. Both, every time.
5. **Component and end to end.** A microbenchmark proves the function changed; an HTTP or UI measurement proves the user feels it. The two differ by an order of magnitude regularly.
6. **State the denominator.** "455×" is meaningless. "455× — 40k lines resident, 100 new per round" can be argued with.

## The three ways a multiple gets inflated

| Inflation | How it happens | Guard |
|---|---|---|
| Denominator shrink | Report "1 line per round" while comparing against "40k lines per round" | Count what a normal call actually does |
| Cold vs warm | After-side measured warm, before-side measured cold | Same warmup for both |
| Cherry-picked round | Best-of-ten compared to worst-of-ten | Alternate rounds, report both statistics |

If a multiple needs a footnote to survive, the footnote is the result.

## Commands

Component level — same function, cache cold vs hot:

```bash
node -e "
import('./src/core/x.js').then(async (m) => {
  const { performance } = await import('node:perf_hooks');
  m.f();
  const t = performance.now();
  for (let i = 0; i < 2000; i++) m.f();
  console.log('warm', ((performance.now() - t) / 2000).toFixed(3), 'ms');
});"
```

End to end — two variants, alternating rounds: `scripts/perf-ab.mjs`.

Real user path — time the click, not the function:

```js
const t = Date.now();
await b.clickText('立即备份');
await b.waitForText('备份完成', 60000);
console.log('click to done', Date.now() - t, 'ms');
```

## Reading the shape, not just the number

| Symptom | Meaning |
|---|---|
| Same number before and after | You optimized a path that does not run |
| Improves under load, not single-shot | Contention, not work — different fix |
| Improves only on the second call | Pure cache hit; report the cold number too |
| Improves in the microbenchmark, not in the app | Something else dominates; go measure the app |
| High variance across rounds | The metric is not stable enough to report a multiple; report a range |

## When not to measure

- The change is a correctness fix. Say what it fixes; a speed number here is decoration.
- The workload is unknown and unrepresentative. Better to state the assumption than to publish an unusable number.
- The measurement itself changes behaviour. Profiling overhead that inverts the ranking means you are measuring the profiler.

## A number you cannot reproduce

Delete it. A number with no command behind it invites a reviewer to spend an hour and find nothing, which costs more than the honest "not measured".
