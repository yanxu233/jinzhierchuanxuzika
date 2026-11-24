/* ===========================================================
   _smoke_profile_letter.cjs — 联系人页「信件」面板 + 顶栏名字
   验两处（2026-11-18 圈图直派 ＋ 2026-11-20 「跟其他页面视觉统一」）：
   1. 顶栏不再顶着「这 一 位」，写的是联系人自己的名字。
   2. 信件面板跟日程／状态同一个形制：只有「往来信」节标题 ＋ 一条一条的清单
      （2026-11-20 用户口径：撤掉面板头的「去写信」胶囊与今天那封大纸卡）；
      今天的信也落在清单里，点一条走整页读信层、读后不换形制。
   跑法：node tools/_smoke_profile_letter.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8773;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-letter-' + Date.now());
const VW = 430, VH = 920;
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
    '--no-proxy-server',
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
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    /* ⚠ 冷启动一律落回聊天页（app.js boot，2026-11-20）：Page.navigate 带着
       #/profile 打开会被 replaceState 抹平、永远等不到 .pfpage。
       所以先落聊天，再站内写 hash 进联系人页（跟人的路子一样）。 */
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object'`);
        if (up) break;
        await sleep(150);
      }
      if (hash && hash !== '#/home') { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(150); }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!document.querySelector('.view')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('页面没就绪');
    };

    await nav('#/profile?cid=c0');
    /* ⚠ boot 的首帧会 replaceState 抹 hash（app.js）：机器慢／开屏还在跑时，
       刚写下的 #/profile 会被抹回聊天页。这里没等到 .pfpage 就再写一次，
       别只看一眼就当页面坏了（2026-11-20 夜里这台机器上连红七条的真因）。 */
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.pfpage')`)) break;
      if (i === 18 || i === 36) await ev(`location.hash = '#/profile?cid=c0'; 1`);
      await sleep(150);
    }
    await sleep(300);

    /* 1. 顶栏不再写名字（2026-11-20 用户口径：昵称页里已有一处，顶栏那枚换成
       玩一玩的钮；2026-11-20 晚抽字符搬去抽屉顶栏、精神体改走聊天页长按头像，
       最后那枚抽周边当夜也搬去抽屉顶栏（改叫「周边」）——那一排连壳一起摘掉，
       联系人页顶栏只剩左 × / 右日历；头像下面那行 #pfName 才是名字） */
    const cname = await ev(`XZ.contact('c0').name`);
    const bar = await ev(`(function(){
      var t = document.querySelector('#pfTitle');
      var acts = document.querySelectorAll('.pf-baracts [data-k]');
      var shell = document.querySelector('#pfBarActs');
      var n = document.querySelector('#pfName');
      return { noTitle: !t, acts: acts.length, shell: !!shell,
        name: n ? n.textContent : '' };
    })()`);
    ok('顶栏不再写联系人名字（昵称只在头像下面留一处）', bar.noTitle, JSON.stringify(bar));
    ok('顶栏那排玩卡钮整块撤掉（抽字符与周边都搬去抽屉顶栏）', bar.acts === 0 && !bar.shell, JSON.stringify(bar));
    ok('名字仍写在头像下面那行（#pfName）', bar.name === cname, 'name=' + JSON.stringify(bar.name));

    /* 切到信件面板 */
    await ev(`(function(){var b=document.querySelector('.pf-tab[data-k=letter]');if(b)b.click();return !!b})()`);
    await sleep(200);

    /* 2. 空册：只给一句空态；不再有「去写信」胶囊与今天那封大纸卡（2026-11-20 用户口径：
       信件面板跟日程／状态一样，只留节标题＋清单，写信走抽屉「信箱」）。
       2026-11-21：面板头统一成一枚时间大标题（今天），跟礼物／日程同一形制。 */
    ok('信件面板跟日程同一形制：一枚时间大标题＋清单',
      await ev(`(function(){
        var h = document.querySelector('#pfPane .dl-dayhd #ltDay');
        return !!h && h.textContent.length > 0 && !!document.querySelector('#ltList') &&
               !document.querySelector('.lt-old-hd') &&
               !document.querySelector('.pf-panehead');
      })()`));
    ok('空册只给一句空态（不再摆「今天还没写信」纸卡，也没有「去写信」钮）',
      await ev(`(function(){
        var e = document.querySelector('#ltList .pf-empty');
        return !!e && e.textContent.indexOf('还没通过信') >= 0 &&
               !document.querySelector('.lt-today') && !document.querySelector('#ltGo');
      })()`));

    /* 3. 注一封 TA 今天写来的未读信 → 落进往来信清单，跟其他信一个模子 */
    await ev(`(function(){
      XZ.letters().push({id:'l_probe_today', from:'ta', kind:'proactive', cid:'c0',
        text:'今天路过小店，想起你上次说喜欢的那支钢笔。\\n等你回来一起去看看。', t:Date.now(), read:false});
      XZ.save(); XZ.touch(); return true;
    })()`);
    await sleep(350);
    const row = await ev(`(function(){
      var r = document.querySelector('#ltList .lt-item');
      if (!r) return null;
      return { id:r.getAttribute('data-id'),
        tt:(r.querySelector('.lt-tt')||{}).textContent||'',
        sub:(r.querySelector('.lt-sub')||{}).textContent||'',
        tm:!!r.querySelector('.lt-tm') };
    })()`);
    ok('今天的信也落进往来信清单（不再单独摊一张纸卡）', !!row && row.id === 'l_probe_today');
    ok('清单行写明是谁写来的', !!row && /写来的/.test(row.tt || ''), 'tt=' + JSON.stringify(row && row.tt));
    ok('清单行直接看得见正文', !!row && /钢笔/.test(row.sub || ''));
    ok('清单行带日期（跟日程同模子）', !!row && row.tm === true);

    /* 4. 点一条 → 整页读信层摊开、信被标读 */
    await ev(`document.querySelector('#ltList .lt-item[data-id="l_probe_today"]').click()`);
    await sleep(500);
    const sheetOpen = await ev(`!!document.querySelector('.ov') && !!document.querySelector('.letter-full')`);
    ok('点清单摊开整页读信层', sheetOpen);
    const readFlag = await ev(`(function(){var l=XZ.letters().filter(function(x){return x.id==='l_probe_today'})[0];return !!(l&&l.read)})()`);
    ok('摊开即已读', readFlag);
    await ev(`XZ.closeSheet()`);
    await sleep(350);
    ok('读后清单行还在（不再有「再读一遍」角标）',
      await ev(`(function(){
        return !!document.querySelector('#ltList .lt-item[data-id="l_probe_today"]') &&
               !document.querySelector('.lt-today-go');
      })()`));

    /* 5. 只有这一封（清单没有重复行） */
    const histCnt = await ev(`document.querySelectorAll('#ltList .lt-item').length`);
    ok('往来信清单不多不少就这一条', histCnt === 1, 'rows=' + histCnt);

    /* 6. 面板没有横向溢出 */
    const ovf = await ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    ok('这一页没有横向溢出', ovf <= 0, 'overflow=' + ovf);

    /* 可选截图：SHOT=路径 时把信件面板拍下来肉眼过一遍 */
    if (process.env.SHOT) {
      /* 开屏层在无头里偶发不退场：只影响截图、不影响 DOM，拍之前摘掉 */
      await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true})()`);
      await sleep(120);
      await send('Page.captureScreenshot', { format: 'png' }).then((r) => {
        if (r.result && r.result.data) fs.writeFileSync(process.env.SHOT, Buffer.from(r.result.data, 'base64'));
      });
    }

    ok('全程无控制台异常', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : '');

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('BOOT FAIL', e && e.message || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
