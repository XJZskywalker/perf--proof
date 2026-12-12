# Hotspots: where the multiple comes from

## The one-line thesis

A multiple is the number of times one expensive action repeats per call. Nothing else scales to three digits.

Worked example, from a settings panel that polled once per second:

```text
/api/state  9.99ms
  ├─ detect server type            2.25ms   re-reads 41MB jar central directory
  ├─ read 24 config fields         4.58ms   parses the same 6 files 30 times
  ├─ probe java                    60ms     spawns a process (cached after 1st call)
  └─ port check                    0.3ms
after:  1.04ms    9.6×
```

Each of the three was a repetition, not a slow algorithm. None of them got faster code — they got *called less*.

## Move 1: fingerprint cache

Cache the parsed result, key on the inputs that make it stale.

```js
function openCodec(file) {
  const st = statSync(file);                       // one stat, ~5µs
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.codec;
  const codec = parse(readFileSync(file, 'utf8'));
  cache.set(file, { codec, mtimeMs: st.mtimeMs, size: st.size });
  return codec;
}
```

Rules that are not optional:

- **Invalidate on write.** A cache that survives its own writes is a bug with a good benchmark.
- **Never cache a failure.** One flaky probe failure, cached, becomes a permanent "not found" — this shipped as a real bug: the UI insisted Java was missing while the CLI found it.
- **Cache the parse, not the text.** Text caching gave 2×; the parse was 25×.
- **One handle per call, not per field.** 24 fields sharing 6 parsed documents beat 24 fields each opening a file.

## Move 2: short TTL memo

For work that is expensive but changes slowly and is polled often.

```js
let memo = null;
function detect(dir, { fresh = false } = {}) {
  if (!fresh && memo && Date.now() - memo.at < 1500) return memo.result;
  const result = detectUncached(dir);
  memo = { at: Date.now(), result };
  return result;
}
```

2.25ms → 0.002ms, a 1125× that is not a trick: the caller was polling, and the answer could not change within the poll interval. Pass `fresh: true` on user-initiated actions (start, switch, reload) so the TTL never delays a deliberate change.

## Move 3: event-driven increment

The one that produced 455×.

```js
class OnlineTracker {
  constructor() { this.online = new Set(); }
  push(line) {                                  // called once per arriving line
    const j = /(\w{1,16}) joined the game/.exec(line);   if (j) this.online.add(j[1]);
    const l = /(\w{1,16}) (?:left|lost connection)/.exec(line); if (l) this.online.delete(l[1]);
  }
  list() { return [...this.online].sort(); }    // query is O(n log n) on players, not lines
}
```

- Naive: re-scan 40,000 lines per poll → 14.15ms.
- This: process 100 new lines per poll → 0.031ms.
- Same output. When quoting the multiple, quote the denominator too: "40k lines resident, 100 new per round".

The pattern generalizes: counters, rolling windows, connection state, "who is online", "how many errors since boot". Anything where the query is a fold over history.

## Move 4: preload

Read small fixed assets once at boot; serve from memory.

4617 → 7323 req/s, **1.6×**. Not a hundred. The OS page cache already made `readFile` 0.05ms; removing 0.05ms from a 0.2ms request cannot produce a large number. Report it as 1.6× and say why.

Worth doing anyway when the asset also has to exist inside a packaged binary — then the preload is not an optimization, it is the loading path.

## When caching is the wrong answer

| Situation | Why caching hurts |
|---|---|
| Query must see its own writes | Stale read right after save destroys trust faster than 5ms helps |
| Value is user-visible and changes on human timescale | A 1.5s TTL shows the old number after the user hits save |
| Memory is the constraint | A cache of large buffers trades a speed bug for an OOM |
| The real cost is output, not computation | Serializing 20k lines per frame is the bottleneck; cache nothing, batch instead |
| Access pattern is once per process | Cache hit rate 0, invalidation risk 100% |
| You cannot name the key | If the staleness condition is unclear, the cache will be wrong |
| You have not measured | Guessing which call is hot is how a 1.02× change gets shipped as a win |

## Reading a number

- **Below 1.5×** — you optimized something that was not the bottleneck. Go back to counting.
- **1.5–3×** — plausible for removing one I/O layer or one re-serialization.
- **10–30×** — a parse or read removed from a per-call path.
- **100×+** — a process, a full scan, or a large archive scan removed. Verify twice; numbers this large are usually real and usually have an invalidation caveat.
- **Above 1000×** — you are measuring a cache hit against a cold path. Say so, and report the cold number separately.
