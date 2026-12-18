/* ===========================================================
   _smoke_reply_resume.cjs — TA 一批话说到一半被截断，回来接着说完
   跑法：node tools/_smoke_reply_resume.cjs（自起 8791 静态服务 + 无头 Chrome）

   为什么要有这条（2026-12-01，用户：「我一次发送多条消息时，看起来我发消息
   会打断联系人发送消息」「联系人本来漏出了一点消息的字…变成了3个点的动画」）：
   回话钟本身是纯 setTimeout：一轮 2~5 条气泡，每笔隔 300~950ms；**第一笔落笔时
   在途档就被摘了**。这期间只要页面重载（手机浏览器回收标签页、APK WebView 被系统
   杀掉、渲染进程崩溃重启），剩下的几笔就凭空消失——用户看到「TA 说到一半停住」。
   修法：气泡链每说完一笔就把「还剩几条」写回在途档（plan），boot 的 cxReplay
   见到 plan 就**接着说完**，而不是从「回不回」重掷一轮。

   量八件事：
   1. 第一笔落地后，在途档带 plan（剩下 3 条），且 at 在未来；
   2. 重载后续发：剩余 3 条全到、文本与顺序对得上、没有重复；
   3. 这批说完后存档摘干净（cxReplyAtByCid 里没有这一位）；
   4. 反向：说完了再重载，不会又补一轮；
   5. 老档（没有 plan）照旧按骰子补一轮——旧路径没被改坏；
   6. 单笔落账抛错（通知层）不许把整批带走：4 条照样全落；
   7. 群聊续发沿用存档里的主答（不中途换一张脸）；
   8. 零控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8791;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-reply-resume-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
        let s = '';
        r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params.exceptionDetails || {}).text || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let token = '';
    const nav = async () => {
      token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_to=' + token + '#/home' });
      for (let i = 0; i < 90; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`)) {
          await sleep(300);
          return;
        }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    const seed = () => ev(`(function(){
      var g = XZ.newGroup({ name: '量具-续发', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['续发甲','续发乙','续发丙','续发丁','续发戊','续发己']);
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 1; s.replyMax = 1; s.bubbles = 4;
      s.rnOn = false; s.rnProb = 0; s.pokeProb = 0; s.quoteProb = 0; s.rcProb = 0;
      if (s.multiCard) s.multiCard.on = false;
      XZ.bubbleMedia = function(){ return null; };
      XZ.tsAttach = function(){ return null; };
      XZ.giftAutoTry = function(){};
      window.__origRand = Math.random;
      Math.random = function(){ return 0.9; };   /* 固定 4 条 + 笔间 885ms */
      XZ.save();
      return XZ.contactId();
    })()`);
    const sendText = (t) => ev(`(function(){
      var i = document.querySelector('#cxInput');
      i.value = ${JSON.stringify(t)};
      i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
      return true;
    })()`);
    /* 只数「回话轮」的气泡：kind:'daily' 是 2026-12-04 新加的「今日留言卡」
       （每位联系人每天一张、5~10 张卡拼成一句），它走 dailyCardTick，不属这一批续发；
       写这条量具时还没有它，混进来会把「4 条」判成 5 条（既有红，2026-12-05 修量具）。 */
    const taTexts = () => ev(`XZ.chat(XZ.contactId()).msgs.filter(function(m){ return m.from === 'ta' && m.kind !== 'daily'; }).map(function(m){ return m.text; })`);
    const recOf = (cid) => ev(`(function(){
      var r = XZ.data.cxReplyAtByCid && XZ.data.cxReplyAtByCid[${JSON.stringify(cid)}];
      return r ? { at: r.at, plan: Array.isArray(r.plan) ? r.plan.slice() : null,
                   primary: r.primary || '', left: r.at - Date.now() } : null;
    })()`);

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    const cid = await seed();

    /* ---------- [1] 第一笔落地：在途档带剩下 3 条 ---------- */
    console.log('\n[1] 一批话说到一半：在途档记下「还剩几条」');
    await sendText('量具第一句');
    let rec = null;
    for (let i = 0; i < 60; i++) {
      const n = (await taTexts()).length;
      rec = await recOf(cid);
      if (n >= 1 && rec && rec.plan) break;
      await sleep(120);
    }
    ok('第一笔已落账', (await taTexts()).length >= 1);
    ok('在途档带着 plan（这一批还没说完）', !!rec && Array.isArray(rec.plan), JSON.stringify(rec));

    const firstRound = await taTexts();
    const plannedAll = firstRound.concat(rec.plan);
    ok('plan 只算还没说出口的那几条', !!rec && rec.plan.length === 4 - firstRound.length,
      'plan=' + (rec ? rec.plan.length : 'none') + ' spoken=' + firstRound.length);
    ok('plan 非空、在途档的 at 在未来（下一笔的时刻）',
      !!rec && rec.plan.length >= 1 && rec.left > 0,
      rec ? 'left=' + rec.left + 'ms' : 'none');

    /* ---------- [2] 重载：剩下 3 条接着说完 ---------- */
    console.log('\n[2] 重载后续发：剩下的几条不丢、不重复');
    await nav();
    await ev(`(function(){ window.__origRand = window.__origRand || Math.random; Math.random = function(){ return 0.9; }; })()`);
    let done = [];
    for (let i = 0; i < 80; i++) {
      done = await taTexts();
      if (done.length >= 4 && !(await ev(`XZ.cxPending()`))) break;
      await sleep(200);
    }
    ok('续发后这一批总数对得上（4 条）', done.length === 4, 'got=' + done.length);
    ok('剩余 3 条按原顺序落账', JSON.stringify(done) === JSON.stringify(plannedAll),
      JSON.stringify(done) + ' vs ' + JSON.stringify(plannedAll));
    ok('没有重复落同一句', new Set(done).size === done.length, JSON.stringify(done));

    /* ---------- [3] 说完了：存档摘干净 ---------- */
    console.log('\n[3] 这批说完：在途档摘干净');
    ok('cxReplyAtByCid 里没有这一位', (await recOf(cid)) === null, JSON.stringify(await recOf(cid)));

    /* ---------- [4] 反向：说完了再重载，不会又补一轮 ---------- */
    console.log('\n[4] 反向：说完之后再重载，不再补一轮');
    const beforeReload = (await taTexts()).length;
    await nav();
    await sleep(2500);
    ok('重载后没有多出一轮气泡', (await taTexts()).length === beforeReload,
      'before=' + beforeReload + ' after=' + (await taTexts()).length);

    /* ---------- [5] 老档（没有 plan）照旧补钟 ---------- */
    console.log('\n[5] 老档没有 plan：照旧按补钟落一轮（旧路径没改坏）');
    await nav();
    const t5Before = (await taTexts()).length;
    await ev(`(function(){
      /* 手工塞一条「在途、无 plan」的老档：到点已过一点，回来当场补一轮 */
      XZ.cxReplySet(XZ.contactId(), { at: Date.now() - 100, dice: false, silent: '' });
      XZ.save();
    })()`);
    await nav();
    await ev(`(function(){ window.__origRand = window.__origRand || Math.random; Math.random = function(){ return 0.9; }; })()`);
    let oldGot = 0;
    for (let i = 0; i < 60; i++) {
      oldGot = (await taTexts()).length - t5Before;
      if (oldGot >= 1) break;
      await sleep(200);
    }
    ok('无 plan 的老档仍能补出一轮', oldGot >= 1, 'new=' + oldGot);

    /* ---------- [6] 单笔落账抛错：整批照样说完 ---------- */
    console.log('\n[6] 单笔落账抛错（通知层）：剩下的不许被带走');
    for (let i = 0; i < 60; i++) { if (!(await ev(`XZ.cxPending()`))) break; await sleep(150); }
    /* 取基线前先等这批真的安静下来（连续两拍数量不变）：上一轮的气泡链是
       300~950ms 一笔，只看 pending 会在两轮交接处取到「少一条」的基线。 */
    {
      let last = -1, calm = 0;
      for (let i = 0; i < 60; i++) {
        const n = (await taTexts()).length;
        if (n === last) calm++; else calm = 0;
        last = n;
        if (calm >= 2 && !(await ev(`XZ.cxPending()`))) break;
        await sleep(600);
      }
    }
    const t6 = await ev(`(function(){
      /* 只让「这一轮的第二笔」在通知处抛一次；第一笔之后立刻触发重载＝最坏时序 */
      window.__origNotifyFor = XZ.notifyFor;
      window.__thrown = 0;
      XZ.notifyFor = function(){ if (window.__thrown === 0) { window.__thrown++; throw new Error('量具注入:通知失败'); } return window.__origNotifyFor.apply(XZ, arguments); };
      /* 基线必须与 taTexts 同口径（排除 kind:'daily' 的今日留言卡），
         否则基线多算一张、差值就少 1（2026-12-05 的 got=3 就是这么来的）。 */
      var before = XZ.chat(XZ.contactId()).msgs.filter(function(m){ return m.from === 'ta' && m.kind !== 'daily'; }).length;
      return before;
    })()`);
    await sendText('量具-异常那一句');
    let got6 = 0;
    /* 200 拍（每拍 150ms ＋ CDP 往返）＝给 4 条 × 885ms 的气泡链留足余量；
       本机慢时 80 拍会在第 4 条落地前就数完（2026-12-05 实测 got=3 但随后 dump 到 4 条）。 */
    for (let i = 0; i < 200; i++) {
      const n = (await taTexts()).length - t6;
      got6 = n;
      if (n >= 4 && !(await ev(`XZ.cxPending()`))) break;
      await sleep(150);
    }
    ok('通知抛错后整批 4 条照样落完', got6 === 4, 'got=' + got6 + ' t0=' + t6 + ' ' + JSON.stringify(await ev(`XZ.chat(XZ.contactId()).msgs.filter(function(m){return m.from==='ta'&&m.kind!=='daily';}).map(function(m){return m.t+':'+m.text;})`)));
    ok('注入的异常只抛了一次（后续照常走）', (await ev(`window.__thrown`)) === 1);
    await ev(`(function(){ if (window.__origNotifyFor) XZ.notifyFor = window.__origNotifyFor; })()`);

    /* ---------- [7] 群聊续发：主答不换人 ---------- */
    console.log('\n[7] 群聊续发：沿用存档里的主答');
    /* 前面为了钉住「4 条 + 笔间 885ms」把 Math.random 固定过；建群/建成员要用真随机
       （uid 的随机尾巴被钉死时，同一毫秒里两次 addContact 会撞同一个 id）。 */
    await ev(`(function(){ if (window.__origRand) Math.random = window.__origRand; })()`);
    const g7 = await ev(`(function(){
      var m = XZ.addContact({ name: '量具成员甲' });
      var g = XZ.addContact({ name: '量具群-续发', kind: 'group', members: [{ id: m.id, name: m.name }] });
      var bg = XZ.newGroup({ name: '量具群字卡', category: '主字卡', scope: 'public' });
      XZ.addCards(bg.id, ['群里续发一','群里续发二','群里续发三']);
      XZ.bubbleMedia = function(){ return null; };
      XZ.tsAttach = function(){ return null; };
      return { gid: g.id, mid: m.id, live: XZ.liveMembers(g.id).length, isG: XZ.isGroup(g.id) };
    })()`);
    ok('群与成员建好了', g7.live === 1 && g7.isG === true, JSON.stringify(g7));
    const g7ok = await (async () => {
      await ev(`(function(){
        XZ.cxReply({ rearm: true, resume: true, cid: ${JSON.stringify(g7.gid)},
          plan: ['群续一', '群续二'], primary: ${JSON.stringify(g7.mid)}, wait: 120 });
      })()`);
      for (let i = 0; i < 50; i++) {
        const s = await ev(`XZ.chat(${JSON.stringify(g7.gid)}).msgs.map(function(m){ return { from: m.from, sender: m.sender || '', text: m.text || '' }; })`);
        if (s.length >= 2) {
          const ta = s.filter(x => x.from === 'ta');
          return ta.length >= 2 && ta.every(x => x.sender === g7.mid) &&
            ta[0].text === '群续一' && ta[1].text === '群续二';
        }
        await sleep(120);
      }
      return false;
    })();
    ok('群聊续发的两条都署存档里的主答、顺序不乱', g7ok);

    ok('零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} }, 300);
  }
})();
