// Real mouse clicks and screenshots over CDP, using local Edge/Chrome headless. Zero dependencies.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EDGE_PATHS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];

export function findBrowser() {
  for (const p of EDGE_PATHS) if (existsSync(p)) return p;
  throw new Error('找不到 Edge/Chrome');
}

export class Browser {
  constructor({ port = 9222, width = 1440, height = 900 } = {}) {
    this.port = port;
    this.width = width;
    this.height = height;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }

  async launch() {
    const exe = findBrowser();
    this.userData = mkdtempSync(path.join(os.tmpdir(), 'mcpanel-cdp-'));
    this.proc = spawn(exe, [
      '--headless=new',
      `--remote-debugging-port=${this.port}`,
      `--user-data-dir=${this.userData}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      `--window-size=${this.width},${this.height}`,
      'about:blank',
    ], { stdio: ['ignore', 'ignore', 'ignore'] });

    const deadline = Date.now() + 20000;
    let ver = null;
    while (Date.now() < deadline) {
      try {
        const r = await fetch(`http://127.0.0.1:${this.port}/json/version`);
        ver = await r.json();
        break;
      } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
    if (!ver) throw new Error('浏览器调试端口未就绪');

    const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (!page) throw new Error('没有可用页面');

    this.ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: this.width, height: this.height, deviceScaleFactor: 1, mobile: false,
    });
    return this;
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 超时: ${method}`));
        }
      }, 30000);
    });
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, 600));
    await this.waitFor('document.readyState === "complete"');
  }

  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`页面脚本错误: ${r.exceptionDetails.text}`);
    return r.result.value;
  }

  async waitFor(expr, timeoutMs = 15000, label = expr) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await this.eval(`!!(${expr})`)) return true;
      } catch { /* 页面可能在导航 */ }
      await new Promise((r) => setTimeout(r, 120));
    }
    throw new Error(`等待超时：${label}`);
  }

  async waitForText(text, timeoutMs = 15000) {
    return this.waitFor(`document.body.innerText.includes(${JSON.stringify(text)})`, timeoutMs, `文本「${text}」`);
  }

  async rect(selector) {
    const r = await this.eval(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;const b=el.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2,w:b.width,h:b.height};})()`);
    if (!r) throw new Error(`找不到元素: ${selector}`);
    return r;
  }

  async click(selector, { settle = 260 } = {}) {
    const r = await this.rect(selector);
    const p = { x: Math.round(r.x), y: Math.round(r.y), button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p });
    await new Promise((res) => setTimeout(res, settle));
  }

  // 按可见文本点击（人类找按钮的方式）
  async clickText(text, { settle = 260, tag = 'button, a, .nav-item' } = {}) {
    const ok = await this.eval(`(()=>{
      const els=[...document.querySelectorAll(${JSON.stringify(tag)})];
      const el=els.find(e=>e.innerText.trim().startsWith(${JSON.stringify(text)}));
      if(!el) return false;
      el.scrollIntoView({block:'center'});
      return true;
    })()`);
    if (!ok) throw new Error(`找不到可点击元素：${text}`);
    await new Promise((r) => setTimeout(r, 120));
    const p = await this.eval(`(()=>{
      const els=[...document.querySelectorAll(${JSON.stringify(tag)})];
      const el=els.find(e=>e.innerText.trim().startsWith(${JSON.stringify(text)}));
      const b=el.getBoundingClientRect();
      return {x:Math.round(b.x+b.width/2), y:Math.round(b.y+b.height/2)};
    })()`);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await new Promise((r) => setTimeout(r, settle));
  }

  async focus(selector) {
    await this.eval(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(el){el.focus();el.select&&el.select();}})()`);
  }

  async type(text) {
    await this.send('Input.insertText', { text });
    await new Promise((r) => setTimeout(r, 120));
  }

  async pressKey(key, code = key) {
    for (const type of ['keyDown', 'keyUp']) {
      await this.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode(key) });
    }
    await new Promise((r) => setTimeout(r, 120));
  }

  async screenshot(dir, name) {
    mkdirSync(dir, { recursive: true });
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const file = path.join(dir, `${name}.png`);
    writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }

  async close() {
    try { this.ws?.close(); } catch { /* ignore */ }
    try { this.proc?.kill(); } catch { /* ignore */ }
  }
}

function keyCode(k) {
  if (k === 'Enter') return 13;
  if (k === 'Escape') return 27;
  if (k === 'Tab') return 9;
  if (k === 'ArrowUp') return 38;
  if (k === 'ArrowDown') return 40;
  return 0;
}
