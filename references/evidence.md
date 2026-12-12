# Evidence

Two kinds, both required when the claim is "it works".

## Click-through

Drives local Edge or Chrome headless over CDP, real mouse coordinates.

```js
import { Browser } from '../scripts/cdp-browser.mjs';

const b = new Browser({ width: 1440, height: 900 });
await b.launch();
await b.goto(process.env.MC_URL ?? 'http://127.0.0.1:7700/');
await b.waitForText('服务端', 15000);

await b.clickText('参数');                 // find by visible label, like a human
await b.waitForText('服务器标语', 8000);
await b.screenshot(out, '04-config');

const txt = await b.eval('document.body.innerText');
if (!txt.includes('不在 server.properties 里')) throw new Error('缺少分组说明');
await b.close();
```

Why real coordinates: `el.click()` fires on a hidden element, a covered element, and a zero-size element with equal success. `dispatchMouseEvent` at the centre yields what the user yields.

Rules:

- **One screenshot per step**, numbered, named after the step.
- **One assertion per step**, thrown, not logged.
- **Screenshot before the state ends.** A dialog cancelled at the end of its step photographs as the page behind it — an empty evidence slot that looks like a screenshot.
- **Non-zero exit on failure.** A run that prints `✗` but exits 0 will pass in CI forever.

Runner shape:

```js
const step = async (name, fn) => {
  const t = Date.now();
  await fn();
  await b.screenshot(OUT, `${String(++n).padStart(2, '0')}-${name}`);
  console.log(`✓ ${name}  ${Date.now() - t}ms`);
};
```

## Data-level, across a restart

For anything written to disk, the click is not the proof. The restart is.

```text
write  →  stop  →  start  →  read back  →  assert equal
```

Real sequence that caught a false claim of success:

| Step | Command | Evidence |
|---|---|---|
| Write | `time set 1000` | `Set the time to 1000` |
| Stop | stop button | exit 0, `All dimensions are saved` |
| Restart | start | `Done (9.4s)` |
| Read back | `time query daytime` | `The time is 1008` — 1000 plus elapsed ticks |
| Filesystem | stat world dir | `level.dat` mtime 967ms after stop |

The filesystem check matters when the app logs look right but the write may have gone nowhere.

## Traps per domain

| Trap | Symptom | Fix |
|---|---|---|
| `data get block` on a plain block | "not a block entity" | `execute if block <pos> <id> run say OK` |
| `setblock` on an identical block | "Could not set the block" | set `air` first, then the target |
| Chunks not loaded, no players | "That position is not loaded" | `forceload add <x> <z>` first |
| Dialog cancelled before screenshot | Empty evidence | Screenshot inside the step, before closing |
| Assertion passes on an empty page | `includes('')` or a missing element returns `null` | Assert on positive, specific text |
| Test harness dispatches an extra click | Feature reported broken | When a step fails, check the script before the product |

## When the console shows nothing

Packaged or detached children can fail with zero output. Write the failure to a file with the fields you will need later:

```text
time | executable | pid | exit code | cwd | parent | args tail
```

One such line — `code=5, 24ms, args correct, cwd correct` — turned a week of guessing into a single variable to test. Without it the failure is indistinguishable from "it just didn't work".

## What evidence is not

- A screenshot of a successful page is not evidence the action happened.
- A passing test suite is not evidence the feature is reachable.
- A log line saying "done" is not evidence the write landed.
- Your own description of what you saw is not evidence at all.
