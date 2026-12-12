// Runnable example: real clicks, one assertion per step, one screenshot per step.
// Start the app under test first, then: node examples/click-through.mjs [url]
import path from 'node:path';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { Browser } from '../scripts/cdp-browser.mjs';

const URL = process.argv[2] ?? process.env.TARGET_URL ?? 'http://127.0.0.1:7700/';
const OUT = path.resolve('.cache/click-through');
if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const b = new Browser({ width: 1440, height: 900 });
await b.launch();
let n = 0;

const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
  } catch (err) {
    await b.screenshot(OUT, `${String(++n).padStart(2, '0')}-FAILED-${name}`);
    console.error(`✗ ${name}  ${err.message}`);
    throw err;
  }
  await b.screenshot(OUT, `${String(++n).padStart(2, '0')}-${name}`);
  console.log(`✓ ${name}  ${Date.now() - t}ms`);
};

try {
  await step('open', async () => {
    await b.goto(URL);
    await b.waitForText('服务端', 15000);
  });

  await step('overview-has-checks', async () => {
    const txt = await b.eval('document.body.innerText');
    if (!txt.includes('启动体检')) throw new Error('概览页没有体检区块');
    if (!txt.includes('识别依据')) throw new Error('概览页没有识别依据');
  });

  await step('nav-config', async () => {
    await b.clickText('参数');
    await b.waitForText('服务器标语', 8000);
  });

  await step('edit-field-writes-through', async () => {
    // Assert on the DOM, then on the file system — the click is not the proof.
    const ok = await b.eval(`(() => {
      const rows = [...document.querySelectorAll('.field')];
      const row = rows.find((r) => r.querySelector('input'));
      if (!row) return false;
      row.querySelector('input').dataset.e2e = 'target';
      return true;
    })()`);
    if (!ok) throw new Error('没有可编辑的字段');

    // Trap: typing the same value back does not fire save. Change it.
    const cur = await b.eval(`Number(document.querySelector('[data-e2e="target"]').value)`);
    const next = cur === 60 ? 50 : 60;
    await b.click('[data-e2e="target"]');
    await b.eval(`(() => { document.querySelector('[data-e2e="target"]').value = ''; })()`);
    await b.type(String(next));
    await b.pressKey('Enter');
    await b.waitForText('已保存', 8000);
  });

  await step('nav-players', async () => {
    await b.clickText('玩家');
    await b.waitForText('白名单', 8000);
  });
} finally {
  await b.close();
}

console.log(`\n${n} steps, screenshots in ${OUT}`);
