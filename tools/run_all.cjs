#!/usr/bin/env node
/* ===========================================================
   序字卡 · 全量回归 runner（tools/run_all.cjs）
   -----------------------------------------------------------
   一键跑全部 smoke 量具：按序执行、逐个计时、汇总红绿。

     node tools/run_all.cjs                    # 全量
     node tools/run_all.cjs --only msg,quote   # 子串挑量具
     node tools/run_all.cjs --skip pl,mail     # 跳过某些
     node tools/run_all.cjs --timeout=600      # 单量具超时秒（默认 300）
     node tools/run_all.cjs --list             # 只列名单不跑

   口径（摸底 2026-11-19）：
   · 端口两种来路：一批量具「需 8766 在跑」（脚本头写着，如 perm_center /
     msg_menu / media_size / notify_click），runner 统一起一条
     python -m http.server 8766；若端口上已经有本项目在服务就直接复用、
     不抢不杀。自起端口的量具（8793 / 8794 / 8796…）照旧自己起，互不相干。
     端口 8766 被别的程序占着且不是本项目 → 直接报错退出，别让那批量具
     全部假红假绿。
   · 判红不只看退出码：bank_migrate / deskpop / gesture_page / mail_tools /
     no_flicker / notify_click / profile_letter / quote_style 这 8 个量具
     没接退出码（退出恒 0）——runner 同时数输出里的「  FAIL  」行；
     一条 PASS 都没有也判红（防脚本起不来还静默绿）。
   · 每个量具的完整输出落 _scratch/run_all/<名>.log，汇总里失败项
     只留名字与出错行，详情看 log。
   · 单量具超时 → taskkill 整棵进程树（headless chrome 是它的孙进程，
     只 kill node 收不掉）。
   ============================================================ */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const PORT = 8766;
const BASE = 'http://127.0.0.1:' + PORT;
const LOG_DIR = path.join(__dirname, '..', '_scratch', 'run_all');
const CHROME_HINT = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

/* ---------- 参数（--k=v 与 --k v 两种写法都收） ---------- */
let only = [], skip = [], timeoutS = 300, listOnly = false;
const argv = process.argv.slice(2);
const NEEDS_VALUE = { only: 1, skip: 1, timeout: 1 };
for (let i = 0; i < argv.length; i++) {
  const m = argv[i].match(/^--(\w+)(?:=(.*))?$/);
  if (!m) { console.error('不认识的参数：' + argv[i]); process.exit(2); }
  const k = m[1];
  const v = m[2] !== undefined ? m[2] : (NEEDS_VALUE[k] ? argv[++i] : true);
  if (k === 'only') only = String(v).split(',').filter(Boolean);
  else if (k === 'skip') skip = String(v).split(',').filter(Boolean);
  else if (k === 'timeout') timeoutS = Math.max(10, parseInt(v, 10) || 300);
  else if (k === 'list') listOnly = true;
  else { console.error('不认识的参数：--' + k); process.exit(2); }
}

/* ---------- 找量具 ---------- */
const tools = fs.readdirSync(path.join(ROOT, 'tools'))
  .filter(f => /^_smoke_.*\.cjs$/.test(f))
  .sort()
  .filter(f => !only.length || only.some(s => f.includes(s)))
  .filter(f => !skip.some(s => f.includes(s)))
  .map(f => path.join(ROOT, 'tools', f));

if (listOnly) {
  console.log(tools.map((f, i) => String(i + 1).padStart(2) + '  ' + path.basename(f)).join('\n'));
  console.log('\n共 ' + tools.length + ' 个（--only / --skip 按文件名子串挑）');
  process.exit(0);
}
if (!tools.length) { console.error('--only / --skip 筛完一个不剩'); process.exit(2); }
if (!fs.existsSync(CHROME_HINT)) {
  console.error('没找到 headless chrome：' + CHROME_HINT + '\n量具里写死了这个路径，先确认 Chrome 装在默认位置。');
  process.exit(2);
}

/* ---------- 共享 8766 ---------- */
function probe() {
  return new Promise(res => {
    const req = http.get(BASE + '/index.html', { timeout: 1500 }, r => {
      let s = '';
      r.on('data', d => { if (s.length < 4096) s += d; });
      r.on('end', () => res(r.statusCode === 200 && /序字卡/.test(s) && /js\/(core|app)\.js/.test(s)));
      r.on('error', () => res(false));
    });
    req.on('timeout', () => { req.destroy(); res(false); });
    req.on('error', () => res(false));
  });
}

let server = null, serverMine = false;
async function startServer() {
  if (await probe()) return;                       // 已有本项目在服务：复用
  server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  serverMine = true;
  for (let i = 0; i < 20; i++) {                   // 最多等 10 秒
    await new Promise(r => setTimeout(r, 500));
    if (await probe()) return;
  }
  console.error('8766 端口起不来（被别的程序占了？）——「需 8766」那批量具没法跑。\n' +
    ' freeing：先关掉占 8766 的进程，或者用 --only 挑自起端口的那批（box / cd_draw / stk_fav / ts_attach / layer_keys …）。');
  try { server.kill(); } catch (e) {}
  process.exit(2);
}

/* ---------- 跑一个量具 ---------- */
function killTree(pid) {
  if (process.platform === 'win32') {
    try { spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
  } else {
    try { process.kill(-pid, 'SIGKILL'); } catch (e) { try { process.kill(pid, 'SIGKILL'); } catch (e2) {} }
  }
}

function runTool(tool, logPath) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const child = spawn(process.execPath, [tool], { cwd: ROOT });
    let out = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; killTree(child.pid); }, timeoutS * 1000);
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('close', code => {
      clearTimeout(timer);
      const dur = ((Date.now() - t0) / 1000);
      try { fs.writeFileSync(logPath, out); } catch (e) {}
      /* 判红三路：退出码非 0 ／ 有 FAIL 行 ／ 一条 PASS 都没有（脚本起不来）。 */
      const failItems = out.split('\n').filter(l => /^\s*(?:FAIL|✗)\s+\S/.test(l)).map(l => l.trim());
      const passN = out.split('\n').filter(l => /^\s*(?:PASS|ok|✓)\s+\S/.test(l)).length;
      let verdict = 'ok', why = '';
      if (timedOut) { verdict = 'timeout'; why = '超时 ' + timeoutS + 's（进程树已杀，详情 ' + path.basename(logPath) + '）'; }
      else if (code !== 0) {
        verdict = 'crash'; why = '退出码 ' + code;
        if (/EADDRINUSE/.test(out)) why += '（端口被占）';
      }
      else if (failItems.length) { verdict = 'fail'; why = failItems.length + ' 项 FAIL'; }
      else if (!passN) { verdict = 'empty'; why = '没有任何 PASS 输出（脚本没跑起来？）'; }
      resolve({ dur, passN, failItems, verdict, why, out });
    });
  });
}

/* ---------- 自绑 8766 的量具（quote_style 这一支）----------
   它们自己在 node 里 listen(8766)，跟共享 server 撞口。
   runner 自己起的能让路：先杀、跑完再起；8766 是外部进程（你的 dev server）
   就让不了——这类量具标 skip，不算红。
   ⚠ 判定认**真绑 8766**（listen(8766 或 PORT=8766+listen(PORT），不认「源码里
   出现过 8766」——曾有量具源里带 createServer（自家 mock 绑端口 0）＋字符串
   8766（BASE 常量），首版启发式把它误判成自绑，全量时被让路杀了共享 server，
   自己反而「页面没挂起来」（2026-11-20 实抓）。 */
function selfBinds8766(tool) {
  try {
    const src = fs.readFileSync(tool, 'utf8');
    /* 先探活再决定是否 listen 的脚本本来就能复用外部 server；
       不能因为源码里留着一条 fallback listen 就把整支跳过。 */
    if (/const probe\s*=\s*await new Promise/.test(src) && /server\.listen\(/.test(src)) return false;
    if (/\breuse\b/.test(src) && /\.listen\(/.test(src)) return false;
    if (/function startServer\(/.test(src) && /fetch\(BASE\)/.test(src)) return false;
    if (/spawn\('python'/.test(src) && /8766/.test(src)) return true;   // 自起 python 且要 8766
    if (/\.listen\(\s*8766\b/.test(src)) return true;                   // node 直接 listen(8766)
    if (/PORT\s*=\s*8766\b/.test(src) && /\.listen\(\s*PORT\b/.test(src)) return true;
    return false;
  } catch (e) { return false; }
}

async function stopServer() {
  if (!server) return;
  try { server.kill(); } catch (e) {}
  server = null;
  for (let i = 0; i < 12; i++) {              // 等端口真放手（最多 3 秒）
    if (!(await probe())) return;
    await new Promise(r => setTimeout(r, 250));
  }
}

async function ensureServer() {
  if (await probe()) return true;             // 端口上有活的（可能是量具自己起的残留？不——只可能是共享的回来了）
  if (!serverMine) return false;
  server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (await probe()) return true;
  }
  return false;
}

/* ---------- 主流程 ---------- */
(async () => {
  await startServer();
  fs.mkdirSync(LOG_DIR, { recursive: true });
  console.log('序字卡 · 全量回归  ' + tools.length + ' 个量具  server:8766（' +
    (serverMine ? 'runner 起' : '复用已在跑的') + '）  超时:' + timeoutS + 's\n');

  const results = [];
  const t0 = Date.now();
  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    const name = path.basename(tool, '.cjs');
    process.stdout.write('[' + String(i + 1).padStart(String(tools.length).length) + '/' + tools.length + '] ' + name.padEnd(34));
    const logPath = path.join(LOG_DIR, name + '.log');

    let r;
    if (selfBinds8766(tool) && !serverMine) {
      /* 端口是外部进程的（你的 dev server），让不了路：标跳过，不算红。 */
      const why = '它要自绑 8766，而 8766 正被外部进程占着——关掉你那条 http.server 再跑全量';
      results.push({ name, dur: 0, passN: 0, failItems: [], verdict: 'skip', why, out: '' });
      console.log('⊘  跳过（' + why + '）');
      continue;
    }
    if (selfBinds8766(tool) && serverMine) {
      await stopServer();                     // 让出端口给它自己绑
    }
    r = await runTool(tool, logPath);
    if (serverMine && !server) await ensureServer();   // 跑完把共享 server 站回来
    results.push({ name, ...r });
    const mark = r.verdict === 'ok' ? '✓' : (r.verdict === 'skip' ? '⊘' : '✗');
    let line = mark + '  ' + r.passN + ' PASS' + (r.failItems.length ? '  ' + r.failItems.length + ' FAIL' : '') +
      '  ' + r.dur.toFixed(1) + 's';
    if (r.verdict !== 'ok' && r.verdict !== 'skip') line += '   ← ' + r.verdict + '：' + r.why;
    console.log(line);
  }

  /* ---------- 汇总 ---------- */
  const bad = results.filter(r => r.verdict !== 'ok' && r.verdict !== 'skip');
  const skipped = results.filter(r => r.verdict === 'skip');
  const wall = ((Date.now() - t0) / 1000);
  console.log('\n' + '─'.repeat(64));
  console.log('通过 ' + (results.length - bad.length - skipped.length) + ' / 失败 ' + bad.length +
    (skipped.length ? ' / 跳过 ' + skipped.length : '') +
    '  ·  总耗时 ' + Math.floor(wall / 60) + 'm' + Math.round(wall % 60) + 's' +
    '  ·  全量 log：_scratch/run_all/');

  if (bad.length) {
    console.log('\n失败量具（详情看各自 .log）：');
    for (const b of bad) {
      console.log('  ✗ ' + b.name + '  (' + b.verdict + '：' + b.why + ')');
      for (const f of b.failItems.slice(0, 6)) console.log('      ' + f);
      if (b.failItems.length > 6) console.log('      …还有 ' + (b.failItems.length - 6) + ' 条');
    }
  }
  for (const s of skipped) console.log('  ⊘ 跳过 ' + s.name + '：' + s.why);

  /* 历史一行 + 最近一次的机读结果 */
  try {
    const line = new Date().toISOString().replace('T', ' ').slice(0, 16) +
      '  ' + (results.length - bad.length - skipped.length) + '/' + results.length +
      (bad.length ? '  FAIL: ' + bad.map(b => b.name).join(',') : '') +
      (skipped.length ? '  skip: ' + skipped.map(s => s.name).join(',') : '') + '\n';
    fs.appendFileSync(path.join(LOG_DIR, 'history.log'), line);
    fs.writeFileSync(path.join(LOG_DIR, 'last.json'), JSON.stringify({
      date: new Date().toISOString(), serverMine,
      ok: results.length - bad.length, total: results.length,
      items: results.map(r => ({ name: r.name, verdict: r.verdict, pass: r.passN, fails: r.failItems.length, sec: +r.dur.toFixed(1) }))
    }, null, 1));
  } catch (e) {}

  if (serverMine) { try { server.kill(); } catch (e) {} }
  process.exit(bad.length ? 1 : 0);
})().catch(e => {
  console.error('runner 自身出错：', e && e.stack || e);
  if (serverMine) { try { server.kill(); } catch (e2) {} }
  process.exit(2);
});

/* Ctrl-C：杀掉在跑的量具与共享 server 再走。 */
process.on('SIGINT', () => {
  console.log('\n中断。');
  if (serverMine) { try { server.kill(); } catch (e) {} }
  process.exit(130);
});
