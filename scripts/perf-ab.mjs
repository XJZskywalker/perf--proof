// 通用 A/B 性能对比骨架：同一进程内起两份实现，同一份负载，交替打 N 轮。
// 用法：改 boot() 与请求路径，然后 node tools/perf-ab.mjs
// 关键纪律：先预热、交替跑、报「平均」和「最好」，不只报一个好看的数字。
import http from 'node:http';

const CONCURRENCY = 16;   // 并发连接数
const REQUESTS = 3000;    // 每轮请求数
const ROUNDS = 5;         // 交替轮数
const PATH = '/';

// —— 改这里：返回 { app, port, close } ——
// 两个变体必须是"同一份代码、只差一个开关"，否则对比无意义。
async function boot(_variant) {
  throw new Error('请先实现 boot(variant)，variant 为 "before" / "after"');
}

function hammer(port, total = REQUESTS, concurrency = CONCURRENCY) {
  return new Promise((resolve) => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });
    let done = 0;
    let errors = 0;
    const t0 = process.hrtime.bigint();
    const finish = () => {
      const ns = Number(process.hrtime.bigint() - t0);
      agent.destroy();
      resolve({ ms: ns / 1e6, rps: Math.round(done / (ns / 1e9)), errors });
    };
    const fire = () => {
      if (done + errors >= total) return;
      const req = http.get({ host: '127.0.0.1', port, path: PATH, agent }, (res) => {
        res.resume();
        res.on('end', () => {
          done++;
          if (done + errors >= total) finish(); else fire();
        });
      });
      req.on('error', () => {
        errors++;
        if (done + errors >= total) finish(); else fire();
      });
    };
    for (let i = 0; i < concurrency; i++) fire();
  });
}

const stat = (arr, k) => {
  const v = arr.map((x) => x[k]).filter((x) => x > 0);
  if (!v.length) return { avg: 0, best: 0 };
  return { avg: Math.round(v.reduce((a, b) => a + b, 0) / v.length), best: Math.max(...v) };
};

const before = await boot('before');
const after = await boot('after');

// 预热：第一轮数据永远不可信（JIT、page cache、连接池都是冷的）
await hammer(before.port, 300, 8);
await hammer(after.port, 300, 8);

const b = [];
const a = [];
for (let i = 0; i < ROUNDS; i++) {
  b.push(await hammer(before.port));
  a.push(await hammer(after.port));
}

const sb = stat(b, 'rps');
const sa = stat(a, 'rps');
console.log(`优化前  平均 ${sb.avg} req/s，最好 ${sb.best}，错误 ${b.reduce((x, y) => x + y.errors, 0)}`);
console.log(`优化后  平均 ${sa.avg} req/s，最好 ${sa.best}，错误 ${a.reduce((x, y) => x + y.errors, 0)}`);
console.log(`提升    ${(sa.avg / (sb.avg || 1)).toFixed(1)}x（按平均）`);

await before.close?.();
await after.close?.();
process.exit(0);
