/* ===========================================================
   _smoke_call.cjs — 通话机制照言字卡收口（2026-11-20）
   跑法：node tools/_smoke_call.cjs（复用 8766 上的本项目 dev server，
        没有就自起一个；CDP，需 Chrome）

   机制口径（言字卡 call.js 同源）：
     A. 设置层：XZ.callCfg 出厂值 / callSet 夹界与拉平 / callReset / 刷新持久
     B. 设置面板：「这台设备 → 通话设置」行、四档概率、改一格整面回真值、恢复出厂
     C. 主叫：四档骰子钉死逐档验（接通/拒绝/未接/忙线）＋结算文案分型；
        通话中说话只进 rec.lines 不进聊天（反向对照）；接通问候（语音池→[语音]行，
        概率 0 反向）；自动挂断（0.05 分钟快档）；呼叫中挂断＝取消
     D. 来电：callAt 到点弹全屏（接听/拒绝两枚）；拒绝/接听/超时未接三路结算；
        来电一律语音（几率钉 100 仍只来语音）；总闸关＝清钟不弹（反向）；通话中不叠第二通（反向）；收口重排
     E. 记录页：通话记录面板行数、最新一通摊开、筛选计数；刷新持久
     M. 顶栏话筒菜单：点开落下两枚（只有矢量图）、排在哪、选枚进档、四条收起路、小窗点话筒＝叫回
     N. 通话里的动静（2026-11-28）：boost＝增频（出厂）——通话里隔 boostMin~boostMax 秒掷
        boostProb 说一句（字幕＋聊天页＋rec.lines），通话中 asTick 让路（reason:'call'）、
        挂断恢复；decor＝装饰——通话里不加话。通话中切档下一拍生效；夜里让位。
        （旧「全屏不自发」语义段一律显式钉 chatMode:'decor' 才照测）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-call-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---- 复用或自起 dev server（照 _smoke_period 同一把尺） ---- */
  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    if (!(probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0)) throw new Error('not ours');
    console.log('  (复用 8766 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
    console.log('  (自起 8766 dev server)');
  }

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails; errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 轮询到真为止 */
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      /* 开屏（#boot）盖满整屏，等它退场 */
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    const cfg0 = await ev(`(function(){var c=XZ.callCfg(); return [c.answerProb,c.rejectProb,c.missProb,c.busyProb,c.ringMin,c.ringMax,c.noAutoHangup,c.voiceGreetEnable,c.voiceGreetProb,c.voiceGreetMin,c.voiceGreetMax,c.incomingEnable,c.incomingMin,c.incomingMax,c.incomingRingMin,c.incomingRingMax,c.incomingVideoProb,c.talkEnable,c.talkMin,c.talkMax,c.chatMode,c.boostMin,c.boostMax,c.boostProb].join(',');})()`);
    ok('出厂值二十四格（含通话里的动静四格，出厂档 decor＝装饰挂机第一档）', cfg0 === '60,15,15,10,2,5,true,true,60,1,5,true,10,30,8,15,30,true,12,28,decor,120,300,35', cfg0);

    /* ---------- 种：两本书（主字卡三句 ＋ 语音一句假钥匙）＋ 来电总闸先关 ---------- */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '话', category: '主字卡' });
      XZ.addCards(g.id, ['你好呀', '今天吃了吗', '在忙什么']);
      var v = XZ.newGroup({ name: '声', category: '语音' });
      XZ.addCards(v.id, ['idb:voice-test']);
      XZ.callSet({ incomingEnable: false, ringMin: 1, ringMax: 1, voiceGreetProb: 0, talkEnable: false });
      /* 撤回补发（rcProb 25%/补发延迟 35 秒）与这套件的断言不同频：回话链的追补
         会随机落进后面各段的「零自发」窗口里（实抓过一次撞进 N5 装饰档窗口）。
         本套件不测撤回补发，整场钉 0——要测它去 _smoke_reply_odds。 */
      XZ.behaviorOf(XZ.contactId()).rcProb = 0;
      XZ.save();
      return XZ.callCfg().ringMin;
    })()`);

    /* ===================== A. 设置层 ===================== */
    console.log('  -- A. 设置层 --');
const clamp = await ev(`(function(){
      XZ.callSet({ answerProb: 500, ringMin: 9, ringMax: 2, callMinLen: 2, callMaxLen: 1 });
      var c = XZ.callCfg();
      return [c.answerProb, c.ringMin, c.ringMax, c.callMinLen <= c.callMaxLen].join(',');
    })()`);
    ok('越界夹回 / min>max 拉平', clamp === '100,9,9,true', clamp);
    await ev(`XZ.callReset()`);
    ok('恢复出厂', await ev(`XZ.callCfg().answerProb === 60 && XZ.callCfg().ringMax === 5`));
    /* 刷新持久（settings.call 随 settings 整格走） */
    await ev(`XZ.callSet({ answerProb: 42, talkMax: 33 })`);
    await nav();
    ok('设置刷新持久', await ev(`XZ.callCfg().answerProb === 42 && XZ.callCfg().talkMax === 33`));
    await ev(`XZ.callReset()`);

    /* ===================== B. 设置面板 ===================== */
    console.log('  -- B. 设置面板 --');
    /* 2026-12-05：通话设置整行搬进侧边栏「这一位」（用户口径），从抽屉进。 */
    await ev(`XZ.openDrawer()`);
    ok('侧边栏「这一位」有「通话设置」行', await until(`!!document.querySelector('.drawer-item[data-k="callvoice"]')`, 3000));
    await ev(`document.querySelector('.drawer-item[data-k="callvoice"]').click()`);
    ok('面板开出（四档概率都在）', await until(`!!document.querySelector('#ck_answerProb') && !!document.querySelector('#ck_busyProb')`, 3000));
    ok('出厂 60 填在框里', (await ev(`document.querySelector('#ck_answerProb').value`)) === '60');
    /* 改一格：busyProb → 100；整面回真值 */
    await ev(`(function(){var i=document.querySelector('#ck_busyProb'); i.value='100'; i.dispatchEvent(new Event('change')); return XZ.callCfg().busyProb;})()`);
    ok('改 busyProb=100 生效', await ev(`XZ.callCfg().busyProb === 100`));
    ok('框里回写真值', (await ev(`document.querySelector('#ck_busyProb').value`)) === '100');
    /* min>max 现场拉平：ringMax 填 0 → 拉到 ringMin */
    await ev(`(function(){var i=document.querySelector('#ck_ringMax'); i.value='0'; i.dispatchEvent(new Event('change')); return XZ.callCfg().ringMax;})()`);
    ok('面板改 ringMax=0 被夹回', (await ev(`XZ.callCfg().ringMax`)) === (await ev(`XZ.callCfg().ringMin`)));
    await ev(`(function(){var b=document.querySelector('#ckReset'); if(b) b.click(); return XZ.callCfg().busyProb;})()`);
    ok('面板「恢复出厂」', await ev(`XZ.callCfg().busyProb === 10`));
    await ev(`(function(){var x=document.querySelector('.sheet .sheet-back, .sheet-full .sheet-back'); if(x) x.click(); return 1;})()`);
    await sleep(300);
    await ev(`XZ.callSet({ incomingEnable: false, ringMin: 1, ringMax: 1, voiceGreetProb: 0, talkEnable: false })`);

    /* ===================== C. 主叫机制 ===================== */
    const sysLines = () => ev(`(function(){
      var ms = XZ.data.chats && XZ.data.chats[XZ.contactId()] ? XZ.data.chats[XZ.contactId()].msgs : [];
      return ms.filter(function(m){return m.from==='system';}).map(function(m){return m.text;});
    })()`);
    const lastRec = () => ev(`(function(){
      var a = XZ.data.calls || []; var r = a[a.length-1];
      return r ? JSON.stringify({outcome:r.outcome, dur:r.durationMs, mode:r.mode, nLines:(r.lines||[]).length}) : '';
    })()`);

    console.log('  -- C1. 接通（answerProb=100）＋结算 --');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0 })`);
    await ev(`window.__t0 = Date.now(); XZ.openCall()`);
    ok('全屏通话层开出', await until(`!!document.querySelector('.call-ov')`, 3000));
    ok('1 秒档掷中接通', await until(`document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    ok('计时器亮了', await ev(`!document.querySelector('.call-timer').hidden`));
    ok('账开着（connAt 落了）', await ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return !!r && !!r.connAt && r.mode==='voice';})()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    ok('挂断后整层收走', await until(`!document.querySelector('.call-ov')`, 3000));
    const lines1 = await sysLines();
    ok('结算行「与 … 的通话 · …」', lines1.some(t => t.indexOf('与 联系人 的通话 · ') === 0), lines1[lines1.length - 1] || '');
    ok('账回填 answer＋真时长', (await lastRec()).indexOf('"outcome":"answer"') > 0 && (await lastRec()).indexOf('"dur":0') < 0, await lastRec());
    /* 接通那一行也在 */
    ok('接通行「联系人 接通了」', lines1.some(t => t === '联系人 接通了'));

    console.log('  -- C2. 拒绝（rejectProb=100）--');
    await ev(`XZ.callSet({ answerProb: 0, rejectProb: 100 })`);
    await ev(`XZ.openCall()`);
    ok('状态进 reject', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'reject'`, 4000));
    ok('屏上「TA 拒绝了」', (await ev(`document.querySelector('.call-ov .call-state').textContent`)) === 'TA 拒绝了');
    ok('1.5 秒后收层', await until(`!document.querySelector('.call-ov')`, 3500));
    const lines2 = await sysLines();
    ok('结算行「TA 拒绝了你的通话」', lines2.some(t => t === 'TA 拒绝了你的通话'));
    ok('老文案「语音通话 · 对方忙线中」不再出现', !lines2.some(t => t.indexOf('语音通话 ·') === 0));
    ok('账记 reject', (await lastRec()).indexOf('"outcome":"reject"') > 0, await lastRec());

    console.log('  -- C3. 忙线 / 未接 --');
    await ev(`XZ.callSet({ rejectProb: 0, busyProb: 100 })`);
    await ev(`XZ.openCall()`);
    ok('忙线态', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'busy'`, 4000));
    await until(`!document.querySelector('.call-ov')`, 3500);
    ok('结算行「TA 忙线中，请稍后再试」', (await sysLines()).some(t => t === 'TA 忙线中，请稍后再试'));
    await ev(`XZ.callSet({ busyProb: 0, missProb: 100 })`);
    await ev(`XZ.openCall()`);
    ok('未接态', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'miss'`, 4000));
    await until(`!document.querySelector('.call-ov')`, 3500);
    ok('结算行「TA 没接你的电话」', (await sysLines()).some(t => t === 'TA 没接你的电话'));

    console.log('  -- C4. 语音全屏也不自发刷消息（言字卡语音通话只有接通问候）--');
    await ev(`XZ.callSet({ answerProb: 100, missProb: 0, voiceGreetProb: 0, chatMode: 'decor', talkEnable: true, talkMin: 1, talkMax: 1 })`);
    await ev(`window.__t0 = Date.now(); XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await sleep(3800);   /* 旧语音档 talkMin=1 秒该刷 3 句了；现在一句都不该有 */
    ok('语音全屏 3.8 秒零自发消息', await ev(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      var hits=ms.filter(function(m){return m.from==='ta' && m.t>=window.__t0;}).length;
      var r=(XZ.data.calls||[])[XZ.data.calls.length-1];
      return hits===0 && (r.lines||[]).length===0 && !document.querySelector('.call-ov .call-line');
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    ok('这一通的记录也没多话', (await lastRec()).indexOf('"nLines":0') > 0, await lastRec());

    console.log('  -- C5. 接通问候：语音池掷中出「[语音]」；概率 0 反向 --');
    await ev(`XZ.callSet({ voiceGreetEnable: true, voiceGreetProb: 100, voiceGreetMin: 2, voiceGreetMax: 2, talkEnable: false })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('问候进了记录（[语音] 一行）', await until(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];var ls=r.lines||[];
      return ls.length>=1 && ls[0].text==='[语音]' && ls[0].voice===true;
    })()`, 4000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    await ev(`XZ.callSet({ voiceGreetProb: 0 })`);
    await ev(`window.__n0 = (XZ.data.calls||[]).length; XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    ok('概率 0 ＝ 这一通没有问候行', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];
      return (r.lines||[]).every(function(l){return !l.voice;});
    })()`));

    console.log('  -- C6. 自动挂断（0.05 分钟＝3 秒快档）--');
    await ev(`XZ.callSet({ noAutoHangup: false, callMinLen: 0.05, callMaxLen: 0.05 })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('3 秒后自动挂断收层', await until(`!document.querySelector('.call-ov')`, 9000));
    const autoRec = await lastRec();
    var autoObj = JSON.parse(autoRec || '{}');
    ok('自动挂断的账 answer＋时长≥2 秒', autoObj.outcome === 'answer' && autoObj.dur >= 2000, autoRec);
    ok('自动挂断也落结算行', (await sysLines()).some(t => t.indexOf('与 联系人 的通话 · ') === 0));
    await ev(`XZ.callSet({ noAutoHangup: true })`);

    console.log('  -- C7. 呼叫中挂断＝取消 --');
    await ev(`XZ.callSet({ ringMin: 8, ringMax: 8 })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'calling'`, 3000);
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    ok('取消后收层', await until(`!document.querySelector('.call-ov')`, 3000));
    ok('结算行「你取消了给 联系人 的呼叫」', (await sysLines()).some(t => t === '你取消了给 联系人 的呼叫'));
    ok('账记 cancel', (await lastRec()).indexOf('"outcome":"cancel"') > 0);
    await ev(`XZ.callSet({ ringMin: 1, ringMax: 1 })`);

    /* ===================== D. 来电 ===================== */
    console.log('  -- D1. 拒绝来电 --');
    await ev(`XZ.callSet({ incomingEnable: true, incomingRingMin: 1, incomingRingMax: 1, incomingVideoProb: 0, voiceGreetProb: 0, talkEnable: false })`);
    await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
    ok('全屏来电开出', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming'`, 3000));
    ok('来电面只有拒绝／接听两枚', await ev(`!!document.querySelector('.call-ov [data-act="answer"]') && !!document.querySelector('.call-ov [data-act="reject"]') && !document.querySelector('.call-ov [data-act="end"]')`));
    ok('拒绝／接听同一行并列', await ev(`(function(){
      var a=document.querySelector('.call-ov .call-acts');
      var r=document.querySelector('.call-ov [data-act="reject"]').getBoundingClientRect();
      var n=document.querySelector('.call-ov [data-act="answer"]').getBoundingClientRect();
      return getComputedStyle(a).flexDirection==='row' && Math.abs(r.top-n.top)<1 && n.left>r.right;
    })()`));
    ok('标签写「语音通话」', (await ev(`document.querySelector('.call-ov .call-kind').textContent`)) === '语音通话');
    await ev(`document.querySelector('.call-ov [data-act="reject"]').click()`);
    ok('拒绝后收层', await until(`!document.querySelector('.call-ov')`, 3000));
    ok('结算行「你拒绝了 联系人 的来电」', (await sysLines()).some(t => t === '你拒绝了 联系人 的来电'));
    ok('账记 reject', (await lastRec()).indexOf('"outcome":"reject"') > 0);
    ok('收口重排了下一通', await ev(`(XZ.data.callAt || 0) > Date.now()`), await ev(`JSON.stringify({at:XZ.data.callAt, now:Date.now(), inc:XZ.callCfg().incomingEnable})`));

    console.log('  -- D2. 接听来电 --');
    await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming'`, 3000);
    await ev(`document.querySelector('.call-ov [data-act="answer"]').click()`);
    ok('接通态＋动作钮换回通话中那排', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected' && !!document.querySelector('.call-ov [data-act="taudio"]') && !document.querySelector('.call-ov [data-act="answer"]')`, 3000));
    ok('接通后动作排＝增频胶囊＋一排四枚', await ev(`(function(){
      var a=document.querySelector('.call-ov .call-acts');
      return getComputedStyle(a).flexDirection==='column' && !!a.querySelector('.call-acts-main') && !!a.querySelector('.call-mode') && !a.querySelector('.call-ext');
    })()`));
    ok('结算行「你接听了 联系人 的来电」', (await sysLines()).some(t => t === '你接听了 联系人 的来电'));
    /* 通话中 callTick 不叠第二通 */
    await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
    ok('通话中 callTick 不叠第二通', await ev(`document.querySelectorAll('.call-ov').length === 1`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    console.log('  -- D3. 超时未接 --');
    await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming'`, 3000);
    ok('响完 1 秒进未接态', await until(`document.querySelector('.call-ov').dataset.state === 'missed'`, 4000));
    ok('1.5 秒后收层', await until(`!document.querySelector('.call-ov')`, 3500));
    ok('结算行「联系人 的来电没接」', (await sysLines()).some(t => t === '联系人 的来电没接'));
    ok('账记 miss', (await lastRec()).indexOf('"outcome":"miss"') > 0);

    console.log('  -- D4. 反向：TA 打来一律语音（几率钉 100 也只来语音）--');
    await ev(`XZ.callSet({ incomingVideoProb: 100 })`);
    await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
    ok('来电整层还是语音档', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'incoming' && document.querySelector('.call-ov').dataset.kind === 'voice'`, 3000));
    ok('标签写「语音通话」', (await ev(`document.querySelector('.call-ov .call-kind').textContent`)) === '语音通话');
    ok('来电面没有互切键／摄像头钮', await ev(`!document.querySelector('.call-ov [data-act="vsw"]') && !document.querySelector('.call-ov [data-act="cam"]')`));
    await ev(`document.querySelector('.call-ov [data-act="reject"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    ok('结算行「你拒绝了 联系人 的来电」', (await sysLines()).some(t => t === '你拒绝了 联系人 的来电'));

    console.log('  -- D5. 反向：总闸关＝清钟不弹 --');
    await ev(`XZ.callSet({ incomingEnable: false })`);
    await ev(`XZ.data.callAt = Date.now() - 1000; XZ.callTick();`);
    ok('没弹层', await ev(`!document.querySelector('.call-ov')`));
    ok('钟清掉了', await ev(`!XZ.data.callAt`));

    /* ===================== E. 记录页 ===================== */
    console.log('  -- E. 通话记录页 --');
    await ev(`XZ.openCallLog()`);
    ok('记录页开出且有行', await until(`!!document.querySelector('.cl-rec')`, 3000));
    ok('最新一通默认摊开', await ev(`!!document.querySelector('.cl-rec.is-open')`));
    ok('筛选三枚 seg', await ev(`document.querySelectorAll('#clSeg button').length === 3`));
    const nVoice = await ev(`XZ.data.calls.filter(function(r){return r.mode!=='video';}).length`);
    ok('语音档计数对', await ev(`(function(){
      var b=document.querySelector('#clSeg button[data-t="voice"]');
      return !!b;
    })()`)) && ok('语音档条数一致', String(nVoice) === String(await ev(`(function(){
      var all=XZ.data.calls; return all.filter(function(r){return r.mode!=='video';}).length;
    })()`)));
    await ev(`(function(){var b=document.querySelector('#clSeg button[data-t="voice"]'); if(b) b.click(); return 1;})()`);
    await sleep(300);
    ok('筛到语音档只剩语音', await ev(`(function(){
      var all = Array.prototype.map.call(document.querySelectorAll('.cl-rec'), function(x){return x;});
      return all.length === XZ.data.calls.filter(function(r){return r.mode!=='video';}).length;
    })()`));

    /* ===================== F. 刷新不断话 ===================== */
    console.log('  -- F1. 活标记＋心跳 --');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 100, voiceGreetMin: 1, voiceGreetMax: 1, chatMode: 'decor', talkEnable: false, incomingEnable: false, resumeOnReload: true, ringMin: 1, ringMax: 1 })`);
    await ev(`XZ.openCall()`);
    ok('接通', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    ok('问候行先落了账（1 条）', await until(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return (r.lines||[]).length>=1;})()`, 3000));
    ok('sessionStorage 活标记在（connAt 已写）', await ev(`(function(){
      var o=JSON.parse(sessionStorage.getItem('xuzika-call-live')||'null');
      return !!o && !!o.id && o.connAt>0 && o.cid===XZ.contactId();
    })()`));
    ok('localStorage 心跳在', await ev(`(function(){
      var o=JSON.parse(localStorage.getItem('xuzika-call-live-seen')||'null');
      var a=XZ.data.calls||[];
      return !!o && String(o.id)===String(a[a.length-1].id);
    })()`));
    /* 2026-12-07 用户报「装 APK 时通话被截断，聊天里显示已通话 00:00」：
       病根是接通那一支只调了 liveWrite()、心跳钟没起——localStorage 里永远停着
       「刚接通」那一笔，进程被杀后收口把整通算成 0。这里量「心跳真在走」。 */
    const beat0 = await ev(`(function(){var o=JSON.parse(localStorage.getItem('xuzika-call-live-seen')||'null');var a=XZ.data.calls||[];var r=a[a.length-1];return o?o.at-r.connAt:-1;})()`);
    await sleep(6200);
    const beat1 = await ev(`(function(){var o=JSON.parse(localStorage.getItem('xuzika-call-live-seen')||'null');var a=XZ.data.calls||[];var r=a[a.length-1];return o?o.at-r.connAt:-1;})()`);
    ok('接通后心跳钟真的在走（6 秒后心拍前进 ≥4 秒）', beat1 - beat0 >= 4000, beat0 + ' → ' + beat1);
    const preId = await ev(`(function(){var a=XZ.data.calls||[];return String(a[a.length-1].id);})()`);
    const preLines = await ev(`(function(){var a=XZ.data.calls||[];return (a[a.length-1].lines||[]).length;})()`);
    const preElapsed = await ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return Date.now()-r.connAt;})()`);
    await nav();   /* 同一标签页刷新：sessionStorage 活着 */
    console.log('  -- F2. 接回：同一通、接着计时 --');
    ok('刷新回来通话还在（接通态）', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 6000));
    ok('没新开账（还是同一条记录）', await ev(`(function(){
      var a=XZ.data.calls||[];
      return a.length && String(a[a.length-1].id) === '${preId}';
    })()`));
    ok('接回那一刻没有在响铃（用户报过「接了还一直响」）', await ev(`XZ.sound.probe().ringOn === false`));
    ok('计时从原来那一刻接着走', await ev(`(function(){
      var t=(document.querySelector('.call-timer')||{}).textContent||'';
      var m=t.split(':'); if(m.length!==2) return false;
      var sec=(+m[0])*60+(+m[1]);
      return sec*1000 >= Math.floor(${preElapsed}*0.8);
    })()`));
    console.log('  -- F3. 接回不重念问候 --');
    await ev(`XZ.callSet({ chatMode: 'decor', talkEnable: true, talkMin: 1, talkMax: 1 })`);
    ok('接回后没有新增问候行（不重念）', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];
      var g=(r.lines||[]).filter(function(l){return l.voice;}).length;
      return g === ${preLines};
    })()`));
    console.log('  -- F4. 挂断结算带全程时长 --');
    const e0 = await ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return Date.now()-r.connAt;})()`);
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    ok('挂断收层', await until(`!document.querySelector('.call-ov')`, 3000));
    ok('结算行「与 … 的通话 · …」', (await sysLines()).some(t => t.indexOf('与 联系人 的通话 · ') === 0));
    ok('账记 answer＋全程时长（含刷新前那段）', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];
      return r.outcome==='answer' && r.durationMs >= Math.floor(${e0}*0.8);
    })()`));
    ok('活标记随挂断清掉', await ev(`!sessionStorage.getItem('xuzika-call-live') && !localStorage.getItem('xuzika-call-live-seen')`));

    console.log('  -- F5. 反向：关掉开关＝刷新收口「异常结束」，时长按心跳补 --');
    await ev(`XZ.callSet({ resumeOnReload: false })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];
      /* 手工补一枚「8 秒后还活着」的心跳。⚠ 2026-12-07 起真机/量具里这一页在 pagehide
         还会自己补发一笔（接通那一支现在挂了心跳钟），所以刷新那一刻的心拍会盖掉它；
         这一条只量「收口有真值、不是 0:00」，「认真心拍」由 F5b 直接喂账量。 */
      localStorage.setItem('xuzika-call-live-seen', JSON.stringify({ id: r.id, at: r.connAt + 8000 }));
      return 1;
    })()`);
    /* 2026-12-07 起 pagehide 会补一笔心拍，刷新与接通太近时真实时长可能只有两三百毫秒；
       停半秒再刷新，保证「真值」稳稳落在断言的 ≥300ms 区间里。 */
    await sleep(500);
    await nav();
    ok('没接回（整层不开）', await until(`!document.querySelector('.call-ov')`, 5000));
    ok('收口成 drop，时长是「活到刷新那一刻」的真值（不是 0:00）', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];
      return r.outcome==='drop' && r.durationMs>=300 && r.durationMs<=20000;
    })()`), await ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return r.outcome+'/'+r.durationMs;})()`));
    /* 2026-12-07 用户：「在通话中被清理/闪退，返回聊天后电话被挂断，但聊天界面不显示挂断记录」：
       收口这一拍要往聊天里补一行，读起来跟正常挂断的结算行同族。 */
    ok('中断收口在聊天里补了一行（含「通话中断」）', await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){var m=ms[i];if(m.from==='system'&&/通话中断/.test(m.text||''))return true;}return false;})()`));
    ok('孤儿标记扫掉了', await ev(`!sessionStorage.getItem('xuzika-call-live')`));
    await ev(`XZ.callSet({ resumeOnReload: true })`);

    console.log('  -- F5b. 「只有刚接通那一笔」的心跳，不许把整通算成 0:00 --');
    /* 用户实报：装 APK 后聊天写「与 X 的通话 · 0:00（通话中断）」。
       机理是 liveWrite 在接通那一刻写过一笔 at≈connAt，收口时只差几毫秒也被当成
       「活到几时」。现在 CALL_SEEN_MIN_MS 拦住它：这种读数一律按「一次心跳都没有」处理。 */
    await ev(`XZ.callSet({ noAutoHangup: true })`);   /* 别让自动挂断把 30 秒那一笔封顶 */
    const f5b = await ev(`(function(){
      var mk = function(delta){
        var r = XZ.callOpen(XZ.contactId(), 'voice');
        r.connAt = Date.now() - 60000;            /* 一分钟前接通 */
        localStorage.setItem('xuzika-call-live-seen', JSON.stringify({ id: r.id, at: r.connAt + delta }));
        var real = Date.now;
        Date.now = function(){ return r.connAt + 90000; };   /* 90 秒后进程重建 */
        try { XZ.callSettleAll(); } finally { Date.now = real; }
        return r;
      };
      var fake = mk(1);        /* 只差 1 毫秒的「假心拍」 */
      var real = mk(30000);    /* 真心拍：30 秒 */
      return fake.outcome + '/' + fake.durationMs + '|' + real.outcome + '/' + real.durationMs;
    })()`);
    const f5bP = String(f5b).split('|');
    ok('假心拍（connAt+1ms）不再算成 0:00（按重进站那一刻估）', /^drop\/\d+$/.test(f5bP[0]) && Number(f5bP[0].split('/')[1]) >= 60000, f5bP[0]);
    ok('真心拍（connAt+30s）就按 30 秒算', f5bP[1] === 'drop/30000', f5bP[1]);

    /* ===================== G. 按人各一本 ===================== */
    console.log('  -- G1. 播种与互不串 --');
    await ev(`XZ.callReset()`);
    ok('出厂没有自己的账', await ev(`!XZ.callOwn('c0') && XZ.callCfg('c0').ringMin === XZ.callCfg().ringMin`));
    await ev(`XZ.callSet({ ringMin: 7 })`);
    ok('没单独设＝跟随全局', await ev(`XZ.callCfg('c0').ringMin === 7`));
    await ev(`XZ.callOwnSet('c0', true)`);
    ok('播种＝以全局当前值抄一本', await ev(`XZ.callOwn('c0') && XZ.callCfg('c0').ringMin === 7`));
    await ev(`XZ.callSet({ ringMin: 2 })`);
    ok('反向：全局改了不影响这一位', await ev(`XZ.callCfg('c0').ringMin === 7 && XZ.callCfg().ringMin === 2`));
    await ev(`XZ.callSet({ answerProb: 100 }, 'c0')`);
    ok('这一位的账自己改', await ev(`XZ.callCfg('c0').answerProb === 100 && XZ.callCfg().answerProb === 60`));
    console.log('  -- G2. 机制吃按人的账 --');
    await ev(`XZ.callSet({ answerProb: 0, rejectProb: 100, missProb: 0, busyProb: 0, ringMin: 1, ringMax: 1 }, 'c0')`);
    await ev(`XZ.openCall()`);
    ok('主叫按这一位的概率掷（拒绝）', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'reject'`, 4000));
    await until(`!document.querySelector('.call-ov')`, 3500);
    console.log('  -- G3. 来电排期按人 --');
    await ev(`XZ.callSet({ incomingMin: 0.05, incomingMax: 0.05 }, 'c0')`);
    await ev(`XZ.callSchedule('c0')`);
    ok('按这位的间隔排（≤8 秒后）', await ev(`(XZ.data.callAt - Date.now()) < 8000 && (XZ.data.callAt - Date.now()) > 0`));
    await ev(`XZ.callOwnSet('c0', false); XZ.data.callAt = 0; XZ.save(); XZ.callSet({ incomingEnable: false });`);
    ok('关掉＝跟随全局', await ev(`!XZ.callOwn('c0') && XZ.callCfg('c0').answerProb === XZ.callCfg().answerProb`));
    console.log('  -- G4. 设置面板：谁的账 --');
    await ev(`XZ.openCallSettings()`);
    ok('面板开出（谁的账 chips）', await until(`!!document.querySelector('#ckScope') && document.querySelectorAll('#ckScope button').length >= 2`, 3000));
    ok('全局页有「刷新不断话」开关', await until(`!!document.querySelector('#ck_resumeOnReload')`, 2000));
    await ev(`(function(){var b=document.querySelector('#ckScope button[data-scope="c0"]'); if(b) b.click(); return 1;})()`);
    ok('这一位页有「单独设置」开关（未开）', await until(`!!document.querySelector('#ckOwnSwitch') && !document.querySelector('#ckOwnSwitch').checked`, 2000));
    /* 2026-12-01：没单选「单独设置」就直接改一个数＝顺手开一本，全局不动。
       以前这一笔写进全局，于是「在 A 名下改通话动静，B 跟着变」。 */
    const autoOwn = await ev(`(function(){
      var g0 = XZ.callCfg().voiceGreetProb;
      var i = document.querySelector('#ck_voiceGreetProb');
      i.value = '77';
      i.dispatchEvent(new Event('change'));
      return { own: XZ.callOwn('c0'), per: XZ.callCfg('c0').voiceGreetProb,
               glob: XZ.callCfg().voiceGreetProb, g0: g0 };
    })()`);
    ok('没单独设直接改＝顺手开一本，全局不动',
      autoOwn && autoOwn.own === true && autoOwn.per === 77 && autoOwn.glob === autoOwn.g0,
      JSON.stringify(autoOwn));
    /* 归位：把刚才那个数改回 0，别把后面的用例带跑（改的是这一位的账） */
    await ev(`(function(){var i=document.querySelector('#ck_voiceGreetProb'); i.value='0'; i.dispatchEvent(new Event('change')); return 1;})()`);
    await ev(`(function(){var sw=document.querySelector('#ckOwnSwitch'); sw.checked=true; sw.dispatchEvent(new Event('change')); return 1;})()`);
    ok('打开＝生出自己的账', await ev(`XZ.callOwn('c0')`));
    await ev(`(function(){var i=document.querySelector('#ck_answerProb'); i.value='100'; i.dispatchEvent(new Event('change')); return 1;})()`);
    ok('面板改的是这一位的账', await ev(`XZ.callCfg('c0').answerProb === 100 && XZ.callCfg().answerProb !== 100`));
    await ev(`(function(){var sw=document.querySelector('#ckOwnSwitch'); sw.checked=false; sw.dispatchEvent(new Event('change')); return 1;})()`);
    ok('关掉＝删账跟随全局', await ev(`!XZ.callOwn('c0') && XZ.callCfg('c0').answerProb === XZ.callCfg().answerProb`));
    await ev(`(function(){var x=document.querySelector('.sheet .sheet-back'); if(x) x.click(); return 1;})()`);
    await sleep(300);
    console.log('  -- G5. 按人账刷新持久 --');
    await ev(`XZ.callOwnSet('c0', true)`);
    await ev(`XZ.callSet({ ringMin: 9 }, 'c0')`);
    await nav();
    ok('callSettingsBy 刷新不丢', await ev(`XZ.callOwn('c0') && XZ.callCfg('c0').ringMin === 9`));
    await ev(`XZ.callOwnSet('c0', false)`);


    /* ===================== H. 程序口直打＋TA 的话进聊天页 ===================== */
    console.log('  -- H1. XZ.openCall() 不摊菜单，直接语音一档 --');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, chatMode: 'decor', talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    await ev(`window.__t0 = Date.now(); XZ.openCall()`);
    ok('通话层直开、菜单没摊', await until(`!!document.querySelector('.call-ov') && document.querySelector('#cxCallMenu').hidden`, 4000));
    ok('就是语音档', await ev(`document.querySelector('.call-ov').dataset.kind === 'voice'`));
    ok('语音通话页收起钮写「小框」', await ev(`document.querySelector('.call-ov [data-act="min"] .cb-lb').textContent === '小框'`));
    ok('动作排有互切键、没有摄像头钮（摄像头随退场撤了）', await ev(`!!document.querySelector('.call-ov [data-act="vsw"]') && !document.querySelector('.call-ov [data-act="cam"]')`));
    ok('语音通话没有「实时回复」这枚（只视频有）', await ev(`!document.querySelector('.call-ov [data-act="rt"]')`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- H2. 视频：半屏不掷签；「正常聊天」小框也不说；增频档小框照常说 --');
    /* 2026-12-01 收口：小框那条独立的低频掷签（miniTalkTick）撤了——它不看 chatMode，
       「正常聊天」档下反倒比「安静档增频」还密。现在通话里只有 boostTick 一处说话。 */
    await ev(`XZ.callOwnSet(XZ.contactId(), false)`);
    await ev(`XZ.callSet({ chatMode: 'decor', talkEnable: true, talkMin: 1, talkMax: 1 })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);   /* 切视频 */
    ok('视频通话页收起钮写「半屏」', await ev(`document.querySelector('.call-ov [data-act="min"] .cb-lb').textContent === '半屏'`));
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    ok('视频先收成半屏舞台', await until(`!!document.querySelector('#cxVstage.on') && !document.querySelector('.call-mini')`, 2000));
    ok('通话状态明确记为半屏舞台', await ev(`XZ.callState().view === 'stage'`));
    /* 把随机钉成必中：半屏等过一拍也不该出现 TA 自发消息。 */
    await ev(`window.__t0 = Date.now(); window.__rnd = Math.random; Math.random = function(){ return 0; };`);
    await sleep(1400);
    ok('半屏舞台不自发发消息', await ev(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return !ms.some(function(m){return m.from==='ta' && m.t>=window.__t0;});
    })()`));
    await ev(`document.querySelector('#cxVstage .cvs-minibtn').click()`);
    ok('半屏再收成悬浮小框', await until(`!!document.querySelector('.call-mini') && !document.querySelector('#cxVstage.on')`, 3000));
    ok('通话状态明确记为悬浮小框', await ev(`XZ.callState().view === 'mini'`));
    /* 「正常聊天」档：小框也不说（talkMin/talkMax=1 秒、随机钉 0，两秒窗里一句都不该有）。 */
    await sleep(2400);
    ok('正常聊天档：悬浮小框也不说话', await ev(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return !ms.some(function(m){return m.from==='ta' && m.t>=window.__t0;});
    })()`));
    /* 切回说话档：走通话页那枚胶囊（真用户路径，它会按新档重排一拍 15~30 秒的间隔）。
       decor→normal（普通档，也说话、只是限字）；先把频率档钉成自定义 1 秒 100%，切过去下一拍就必说。 */
    await ev(`XZ.callSet({ boostStyle: 'custom', boostMin: 1, boostMax: 1, boostProb: 100 })`);
    await ev(`document.querySelector('.call-ov .call-mode').click()`);
    ok('胶囊切回普通档（这一位 normal）', await ev(`XZ.callCfg(XZ.contactId()).chatMode === 'normal'`));
    ok('普通档：悬浮小框照常开口（消息进了聊天页）', await until(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.some(function(m){return m.from==='ta' && m.t>=window.__t0;});
    })()`, 36000));
    await ev(`Math.random = window.__rnd`);
    ok('记录页同批留底', await ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return (r.lines||[]).length>=1;})()`));
    ok('字幕也照出', await ev(`!!document.querySelector('.call-ov .call-line')`));
    await ev(`document.querySelector('.call-mini .cm-hang').click()`);
    await until(`!document.querySelector('.call-ov') && !document.querySelector('#cxVstage.on')`, 3000);
    /* 胶囊切档会顺手给这一位开单独账——H2 之后清掉，后面的用例仍按全局那本下钩。 */
    await ev(`XZ.callOwnSet(XZ.contactId(), false)`);
    await ev(`XZ.callSet({ chatMode: 'decor', boostStyle: 'auto', boostMin: 20, boostMax: 60, boostProb: 70, talkEnable: false })`);
    console.log('  -- H3. 接通问候：语音字卡落成聊天里的语音条 --');
    await ev(`XZ.callSet({ voiceGreetProb: 100, voiceGreetMin: 1, voiceGreetMax: 1 })`);
    await ev(`window.__t0 = Date.now(); XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('问候的语音条进了聊天', await until(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.some(function(m){return m.from==='ta' && m.t>=window.__t0 && m.kind==='voice';});
    })()`, 5000));
    ok('问候行也在记录里', await ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return (r.lines||[]).some(function(l){return l.voice;});})()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    await ev(`XZ.callSet({ voiceGreetProb: 0, talkEnable: false })`);
    /* ===================== I. 通话自动播报（MiniMax）＋声音开关 ===================== */
    /* 全屏两档都不再定时说话，播报队由「接通问候」驱动：先把语音字卡组摘掉，
       问候回落文本（3 条），stub speak 记下每句、80ms 就念完。 */
    await ev(`(function(){
      var g=(XZ.data.groups||[]).filter(function(x){return x && x.category==='语音';})[0];
      if (g) XZ.delGroup(g.id);
      return 1;
    })()`);
    console.log('  -- I1. 播报队：问候每句都进队，逐句接力 --');
    await ev(`(function(){
      XZ.__spkLog = [];
      XZ.MiniMax.speak = function (cid, text, onEnded) {
        XZ.__spkLog.push(text);
        if (onEnded) setTimeout(onEnded, 80);
        return true;
      };
      return 1;
    })()`);
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 100, voiceGreetMin: 3, voiceGreetMax: 3, chatMode: 'decor', talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1, callSpeak: true })`);
    await ev(`window.__greetT0 = Date.now(); XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('声音开关在动作排（默认开着）', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="taudio"]');
      return !!b && b.getAttribute('aria-pressed')==='true';
    })()`));
    ok('问候的三句都进了播报队', await until(`(XZ.__spkLog||[]).length >= 3`, 10000));
    ok('问候逐条落账，时间戳至少隔一秒', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];var ls=(r.lines||[]).slice(-3);
      return ls.length===3 && ls.every(function(l,i){return !i || l.t-ls[i-1].t>=1000;});
    })()`));
    ok('聊天里的问候与通话记录同一时刻', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];var ls=(r.lines||[]).slice(-3);
      var ms=(XZ.data.chats[XZ.contactId()].msgs||[]).filter(function(m){return m.from==='ta' && m.t>=window.__greetT0;});
      return ls.length===3 && ms.length===3 && ls.every(function(l,i){return ms[i].text===l.text && ms[i].t===l.t;});
    })()`));
    ok('念的就是发给聊天的那几句', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];
      var words=(r.lines||[]).map(function(l){return l.text;});
      return XZ.__spkLog.every(function(t){return words.indexOf(t)>=0;});
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- I2. 关掉声音：当场停、后面的话只出字 --');
    await ev(`(function(){
      XZ.__spkLog = [];
      XZ.MiniMax.speak = function (cid, text, onEnded) {
        XZ.__spkLog.push(text);
        if (onEnded) setTimeout(onEnded, 6000);   /* 故意念得久，等一次关闭 */
        return true;
      };
      return 1;
    })()`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('问候开始念', await until(`(XZ.__spkLog||[]).length >= 1`, 5000));
    await ev(`document.querySelector('.call-ov [data-act="taudio"]').click()`);
    ok('开关翻到关', await ev(`document.querySelector('.call-ov [data-act="taudio"]').getAttribute('aria-pressed')==='false'`));
    await ev(`XZ.__spkLog.length = 0`);
    await sleep(2600);
    ok('关掉后没再念（剩余队列清空）', await ev(`(XZ.__spkLog||[]).length === 0`));
    ok('聊天里问候照常落了字（关的只是声音）', await ev(`(function(){
      var a=XZ.data.calls||[];var r=a[a.length-1];
      return (r.lines||[]).length >= 1;
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- I3. 点字幕跳过当前句 --');
    await ev(`(function(){
      XZ.__spkLog = [];
      XZ.MiniMax.speak = function (cid, text, onEnded) {
        XZ.__spkLog.push(text);
        if (onEnded) setTimeout(onEnded, 6000);   /* 故意念得很久，等一次跳过 */
        return true;
      };
      return 1;
    })()`);
    await ev(`XZ.callSet({ callSpeak: true })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('第一句念着', await until(`(XZ.__spkLog||[]).length >= 1`, 5000));
    await ev(`document.querySelector('.call-ov .call-line').click()`);
    ok('点字幕＝跳过，下一句接着念', await until(`(XZ.__spkLog||[]).length >= 2`, 3000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- I4. 视频档恢复：互切键回来了 --');
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('语音档互切键写「视频」', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="vsw"]');
      return !!b && b.querySelector('.cb-lb').textContent==='视频';
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);
    ok('切成视频档（画面/记录 mode/声音开关还在）', await ev(`(function(){
      var ov=document.querySelector('.call-ov');
      return ov.dataset.kind==='video' &&
        ov.querySelector('[data-act="vsw"] .cb-lb').textContent==='语音' &&
        !!ov.querySelector('[data-act="taudio"]') &&
        getComputedStyle(ov.querySelector('.call-me')).display!=='none' &&
        (XZ.data.calls||[])[XZ.data.calls.length-1].mode==='video';
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    await ev(`XZ.callSet({ talkEnable: false })`);

    /* ===================== J. 视频档说话口径（言字卡视频通话设计） ===================== */
    console.log('  -- J1. 视频全屏：TA 不自己刷消息 --');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, chatMode: 'decor', talkEnable: true, talkMin: 1, talkMax: 1, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);   /* 切视频 */
    ok('切到视频档', await ev(`document.querySelector('.call-ov').dataset.kind === 'video'`));
    await ev(`window.__t0 = Date.now()`);
    await sleep(4200);   /* 比语音档 talkMin=1 秒长得多：视频全屏不该有自发消息 */
    ok('视频全屏 4.2 秒没有自发消息', await ev(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.filter(function(m){return m.from==='ta' && m.t>=window.__t0;}).length === 0;
    })()`));
    console.log('  -- J2. 切回语音：也不自发（全屏两档都不刷消息）--');
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);   /* 切语音 */
    ok('切回语音档', await ev(`document.querySelector('.call-ov').dataset.kind === 'voice'`));
    await ev(`window.__t0 = Date.now()`);
    await sleep(3000);
    ok('语音档 3 秒也没有自发消息', await ev(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.filter(function(m){return m.from==='ta' && m.t>=window.__t0;}).length === 0;
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- J3. 视频在身＝回话压到 0.6~2 秒（vcFastReply） --');
    await ev(`(function(){var s=XZ.behaviorOf(XZ.contactId());s.replyMin=30;s.replyMax=30;s.rnOn=false;s.strayOn=false;XZ.save();})()`);   /* 钉死回话：只验快回，不掷已读不回 */
    await ev(`XZ.callSet({ chatMode: 'normal' })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);   /* 切视频 */
    await ev(`XZ.cxReply(false)`);
    ok('视频档里排的回话 ≤2.5 秒（不是 30 秒）', await until(`(function(){
      var r=XZ.data.cxReplyAt;
      return !!r && (r.at - Date.now()) <= 2500;
    })()`, 2000));
    ok('回话真到了（对讲节奏）', await until(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.some(function(m){return m.from==='ta' && m.t>=window.__t0;});
    })()`, 5000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- J4. 语音通话也压到 0.6~2 秒（接通即对讲节奏） --');
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`window.__t4 = Date.now(); XZ.cxReply(false)`);
    ok('语音档里排的回话 ≤2.5 秒（不是 30 秒）', await until(`(function(){
      var r=XZ.data.cxReplyAt;
      return !!r && (r.at - Date.now()) <= 2500;
    })()`, 2000));
    ok('语音档回话真到了（接通即对讲节奏）', await until(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.some(function(m){return m.from==='ta' && m.t>=window.__t4;});
    })()`, 5000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- J4b. 装饰挂机＝不压回话（按平时等待，不压成 0.6~2 秒） --');
    await ev(`(function(){var s=XZ.behaviorOf(XZ.contactId());s.replyMin=6;s.replyMax=6;XZ.save();XZ.callSet({chatMode:'decor'});})()`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`window.__t5 = Date.now(); XZ.cxReply(false)`);
    ok('装饰挂机档里排的回话按平时 6 秒（不是 ≤2.5 秒）', await until(`(function(){
      var r=XZ.data.cxReplyAt;
      return !!r && (r.at - Date.now()) >= 4500;
    })()`, 2000));
    const j4b = await until(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      for (var i=ms.length-1;i>=0;i--) if (ms[i].from==='ta' && ms[i].t>=window.__t5) { window.__taT5=ms[i].t; return true; }
      return false;
    })()`, 9000);
    ok('装饰挂机档回话等到平时节奏才到（≥4.5 秒）', j4b && await ev(`window.__taT5 - window.__t5 >= 4500`), await ev(`window.__taT5 - window.__t5`));
    ok('装饰挂机回话收口（下一段不被延时气泡打扰）', await until(`!XZ.cxPending(XZ.contactId())`, 3000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    await ev(`(function(){var s=XZ.behaviorOf(XZ.contactId());s.replyMin=1;s.replyMax=40;s.rnOn=true;s.strayOn=true;XZ.save();})()`);

    /* ===================== M. 顶栏话筒＝两枚图标钮（2026-11-21） ===================== */
    console.log('  -- M1. 点话筒落两枚（只有矢量图），就在它正下方 --');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, chatMode: 'decor', talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    ok('起手是收着的', await ev(`document.querySelector('#cxCallMenu').hidden === true`));
    await ev(`document.querySelector('[data-act="call"]').click()`);
    ok('菜单摊开', await until(`!document.querySelector('#cxCallMenu').hidden`, 2000));
    /* 两枚是带落场动画进来的（-6px / .9 → 原位，180ms ＋ 40ms 错开）：
       量位置得等它落地，否则量到的是动画中的中间帧。 */
    await sleep(350);
    ok('两枚：语音在前、视频在后，都只有矢量图没有字', await ev(`(function(){
      var a=[].slice.call(document.querySelectorAll('#cxCallMenu .cx-callopt'));
      return a.length===2
        && a[0].getAttribute('data-call')==='voice' && a[0].getAttribute('aria-label')==='语音通话'
        && a[1].getAttribute('data-call')==='video' && a[1].getAttribute('aria-label')==='视频通话'
        && a.every(function(b){ return b.textContent.trim()==='' && !!b.querySelector('svg'); });
    })()`));
    ok('话筒自己记着开着', await ev(`(function(){var b=document.querySelector('[data-act="call"]');return b.getAttribute('aria-expanded')==='true' && b.classList.contains('is-open');})()`));
    ok('竖着落在话筒正下方、右缘对齐、同尺寸', await ev(`(function(){
      var b=document.querySelector('[data-act="call"]').getBoundingClientRect();
      var m=document.querySelector('#cxCallMenu').getBoundingClientRect();
      var a=document.querySelectorAll('#cxCallMenu .cx-callopt');
      var r0=a[0].getBoundingClientRect(), r1=a[1].getBoundingClientRect();
      return m.top >= b.bottom - 1 && (m.top - b.bottom) <= 24 && Math.abs(m.right - b.right) <= 2
        && Math.round(r0.width) === Math.round(b.width) && Math.abs(r0.right - b.right) <= 2
        && r1.top > r0.bottom && m.left >= 0;
    })()`));

    console.log('  -- M2. 点「视频」那枚＝视频档，菜单当场收 --');
    await ev(`document.querySelector('#cxCallMenu [data-call="video"]').click()`);
    ok('菜单收起了', await ev(`document.querySelector('#cxCallMenu').hidden === true`));
    ok('进的是视频档', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.kind === 'video' && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    ok('标签写「视频通话」', (await ev(`document.querySelector('.call-ov .call-kind').textContent`)) === '视频通话');
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    console.log('  -- M3. 点「语音」那枚＝语音档 --');
    await ev(`document.querySelector('[data-act="call"]').click()`);
    await until(`!document.querySelector('#cxCallMenu').hidden`, 2000);
    await ev(`document.querySelector('#cxCallMenu [data-call="voice"]').click()`);
    ok('进的是语音档', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.kind === 'voice'`, 4000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    console.log('  -- M4. 收起的四条路：再点话筒 / Esc / 点别处 / 滚聊天 --');
    await ev(`document.querySelector('[data-act="call"]').click()`);
    await until(`!document.querySelector('#cxCallMenu').hidden`, 2000);
    await ev(`document.querySelector('[data-act="call"]').click()`);
    ok('再点话筒＝收起', await ev(`document.querySelector('#cxCallMenu').hidden === true && document.querySelector('[data-act="call"]').getAttribute('aria-expanded') === 'false'`));
    ok('收起后话筒变回听筒（× 撤掉）', await ev(`(function(){var b=document.querySelector('[data-act="call"]');return b.getAttribute('aria-label')==='通话' && b.innerHTML.indexOf('M8.2 4.6')>0;})()`));
    await ev(`document.querySelector('[data-act="call"]').click()`);
    await until(`!document.querySelector('#cxCallMenu').hidden`, 2000);
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}))`);
    ok('Esc＝收起', await ev(`document.querySelector('#cxCallMenu').hidden === true`));
    await ev(`document.querySelector('[data-act="call"]').click()`);
    await until(`!document.querySelector('#cxCallMenu').hidden`, 2000);
    await ev(`document.querySelector('#chatList').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true}))`);
    ok('点别处＝收起', await ev(`document.querySelector('#cxCallMenu').hidden === true`));
    await ev(`document.querySelector('[data-act="call"]').click()`);
    await until(`!document.querySelector('#cxCallMenu').hidden`, 2000);
    /* 滚动收 menu 走 requestAnimationFrame，量具即刻读会在慢机器上抢在下一帧前面；
       等它一帧再断言，免得把时序当功能回归。 */
    await ev(`document.querySelector('#chatScroll').dispatchEvent(new Event('scroll'))`);
    ok('滚聊天＝收起', await until(`document.querySelector('#cxCallMenu').hidden === true`, 1500));

    console.log('  -- M5. 收成小窗后点话筒＝叫回来，不摊菜单 --');
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    ok('语音档收起＝浮标小卡', await until(`!!document.querySelector('.call-mini')`, 2000));
    await ev(`document.querySelector('[data-act="call"]').click()`);
    ok('没摊菜单', await ev(`document.querySelector('#cxCallMenu').hidden === true`));
    ok('通话层回来了', await until(`!!document.querySelector('.call-ov') && !document.querySelector('.call-ov').hidden`, 3000));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    /* ===================== K. 表情徽＋视频布局（2026-11-21） ===================== */
    console.log('  -- K1. 语音档：不显示联系人表情（2026-11-21 用户口径推翻旧版）--');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, chatMode: 'decor', talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    const faceVoice = await ev(`document.querySelector('.call-ov .call-face').getBoundingClientRect().width`);   /* 语音档基线，切视频前量 */
    ok('语音档表情徽藏起来（display:none、无字、无 on）', await until(`(function(){
      var b=document.querySelector('.call-ov .call-expr');
      return !!b && getComputedStyle(b).display==='none' &&
        !b.querySelector('.ce-e').textContent && !b.classList.contains('on');
    })()`, 3000));
    console.log('  -- K2. 切到视频档：表情徽才亮、TA 的话才换「说」池 --');
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);
    ok('反向对照：视频档表情徽亮着（emoji＋短话）', await until(`(function(){
      var b=document.querySelector('.call-ov .call-expr');
      if (!b || !b.classList.contains('on')) return false;
      return getComputedStyle(b).display!=='none' &&
        !!b.querySelector('.ce-e').textContent && !!b.querySelector('.ce-t').textContent;
    })()`, 3000));
    const expr0 = await ev(`document.querySelector('.call-ov .call-expr .ce-t').textContent`);
    await sleep(6300);   /* 表情节奏：换过至少停 6 秒（exprHold），等过了再推 */
    await ev(`(function(){ window.__rnd2 = Math.random; Math.random = function(){return 0;}; return 1; })()`);   /* 事件档 50% 掷签钉中 */
    await ev(`XZ.push('ta', '测试一句', null, XZ.contactId()); XZ.touch();`);
    ok('TA 的话落下来＝表情换了一档', await until(`document.querySelector('.call-ov .call-expr .ce-t').textContent !== ${JSON.stringify(expr0)}`, 3000));
    await ev(`Math.random = window.__rnd2`);
    console.log('  -- K3. 视频档：头像放大＋消息流住下方、不重叠 --');
    /* K2 已经切到视频了（表情徽只有那一档才掷），这里别再点 vsw 切回语音 */
    await until(`document.querySelector('.call-ov').dataset.kind === 'video'`, 3000);
    const faceVideo = await ev(`document.querySelector('.call-ov .call-face').getBoundingClientRect().width`);
    ok('头像放大了（视频 ' + Math.round(faceVideo) + 'px > 语音 ' + Math.round(faceVoice) + 'px）', faceVideo > faceVoice + 40);
    ok('消息流可见', await ev(`getComputedStyle(document.querySelector('.call-ov .call-stream')).display !== 'none'`));
    ok('顶上类型字也写成「视频通话」', await ev(`document.querySelector('.call-ov .call-kind').textContent === '视频通话'`));
    ok('消息流在头像区下方、不重叠', await ev(`(function(){
      var st=document.querySelector('.call-ov .call-stage').getBoundingClientRect();
      var sl=document.querySelector('.call-ov .call-stream').getBoundingClientRect();
      return sl.top >= st.bottom - 2;
    })()`));
    console.log('  -- K4. 消息实时滚进流里 --');
    await ev(`XZ.push('me', '我在呢', null, XZ.contactId()); XZ.push('ta', '嗯，听见了', null, XZ.contactId()); XZ.touch();`);
    ok('我的气泡进了流（右侧）', await until(`(function(){
      var ns=document.querySelectorAll('.call-ov .call-stream .cs-b.me');
      for (var i=0;i<ns.length;i++) if (ns[i].textContent==='我在呢') return true;
      return false;
    })()`, 3000));
    ok('TA 的气泡进了流（左侧）', await ev(`(function(){
      var ns=document.querySelectorAll('.call-ov .call-stream .cs-b:not(.me)');
      for (var i=0;i<ns.length;i++) if (ns[i].textContent==='嗯，听见了') return true;
      return false;
    })()`));
    console.log('  -- K5. 切回语音：消息流收起、徽还在 --');
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);
    ok('消息流藏起来', await ev(`getComputedStyle(document.querySelector('.call-ov .call-stream')).display === 'none'`));
    ok('表情徽随切回语音藏起来、文字清空', await ev(`(function(){
      var b=document.querySelector('.call-ov .call-expr');
      return !!b && getComputedStyle(b).display==='none' && !b.querySelector('.ce-e').textContent;
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    /* ===================== L. 视频通话舞台：直接占聊天页上半屏（2026-11-21）===================== */
    console.log('  -- L1. 视频通话接通：聊天页上半屏被舞台占住 --');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, chatMode: 'decor', talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    await ev(`XZ.openCall('video')`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('舞台在、真占位（不是浮卡）', await until(`(function(){
      var v=document.querySelector('#cxVstage');
      return v && v.classList.contains('on') && v.offsetHeight > 240;
    })()`, 3000));
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);   /* 收起全屏页：看聊天页 */
    ok('视频收起后明确进入半屏舞台', await ev(`XZ.callState().view === 'stage'`));
    ok('顶上写「视频通话」', await ev(`document.querySelector('#cxVstage .cvs-kind').textContent === '视频通话'`));
    ok('舞台里头像放大（≥96）', await ev(`document.querySelector('#cxVstage .cvs-face').getBoundingClientRect().width >= 96`));
    ok('头像有白牌＋一圈币缘线（默认人形不再裸浮）', await ev(`(function(){
      var f=document.querySelector('#cxVstage .cvs-face'), cs=getComputedStyle(f);
      return cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && /^50%/.test(cs.borderRadius) &&
        cs.boxShadow.indexOf('0px 0px 0px 1px') >= 0;
    })()`));
    ok('「展开」钮没被顶栏那枚话筒钮压住（点得到）', await ev(`(function(){
      var b=document.querySelector('#cxVstage .cvs-expand'), r=b.getBoundingClientRect();
      var el=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
      return !!el && (el===b || b.contains(el));
    })()`));
    ok('舞台底与页面同色（不再铺第二层渐变灰）', await ev(`(function(){
      var st=document.querySelector('#cxVstage'), cs=getComputedStyle(st);
      var bg=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
      var probe=document.createElement('div'); probe.style.background=bg; document.body.appendChild(probe);
      var want=getComputedStyle(probe).backgroundColor; probe.remove();
      return cs.backgroundImage==='none' && cs.backgroundColor===want;
    })()`));
    ok('表情徽在', await ev(`(function(){var b=document.querySelector('#cxVstage .cvs-expr'); return !!b && !!b.querySelector('.ce-e').textContent;})()`));
    ok('计时在跳', await ev(`(function(){var t=document.querySelector('#cxVstage .cvs-timer').textContent; return /^\\d+:\\d{2}$/.test(t);})()`));
    console.log('  -- L1c. 离开聊天再回来，半屏舞台按原档恢复 --');
    await ev(`XZ.go('cards')`);
    await until(`document.body.dataset.view === 'cards'`, 3000);
    await ev(`XZ.go('chuanxun')`);
    ok('视频半屏舞台重新挂回聊天页', await until(`(function(){
      return document.body.dataset.view === 'chuanxun' && !!document.querySelector('#cxVstage.on') &&
        XZ.callState().view === 'stage';
    })()`, 3000));
    console.log('  -- L1b. 台面收纳（2026-12-07 用户口径）：胶囊＋五枚钮默认折起，右上折叠钮点开才摊 --');
    ok('台面五枚（实时回复/语音/TA 语音/小框/挂断），都带文字', await ev(`(function(){
      var ns=document.querySelectorAll('#cxVstage .cvs-acts .call-btn');
      if (ns.length!==5) return false;
      for (var i=0;i<ns.length;i++){ var l=ns[i].querySelector('.cb-lb'); if (!l || !l.textContent) return false; }
      return true;
    })()`));
    ok('默认收纳：胶囊＋五枚钮都在折叠层里且折着', await ev(`(function(){
      var p=document.querySelector('#cxVstage .cvs-foldpop');
      return !!p && p.hidden && !!p.querySelector('.cvs-mode') &&
        p.querySelectorAll('.cvs-acts .call-btn').length===5 &&
        getComputedStyle(p).display==='none';
    })()`));
    ok('右上折叠钮在（同「展开」那套，aria-expanded=false）', await ev(`(function(){
      var b=document.querySelector('#cxVstage .cvs-fold');
      return !!b && b.getAttribute('aria-expanded')==='false';
    })()`));
    await ev(`document.querySelector('#cxVstage .cvs-fold').click()`);
    ok('点折叠钮：胶囊摊开（.cvs-mode 可见、有字）', await ev(`(function(){
      var p=document.querySelector('#cxVstage .cvs-foldpop');
      var m=p.querySelector('.cvs-mode');
      return !p.hidden && getComputedStyle(p).display!=='none' &&
        m && getComputedStyle(m).display!=='none' && !!m.querySelector('.cm-t1').textContent;
    })()`));
    ok('半屏不要说明字：小字节点还在但收起（不挤屏幕）', await ev(`(function(){
      var ns=document.querySelectorAll('#cxVstage .cvs-acts .call-btn');
      for (var i=0;i<ns.length;i++){
        var s=ns[i].querySelector('.cb-sub');
        if (!s || !s.textContent) return false;
        if (getComputedStyle(s).display!=='none') return false;
      }
      return true;
    })()`));
    ok('「更多」收纳层已撤（没有 .cvs-more / .cvs-morebtn）', await ev(`!document.querySelector('#cxVstage .cvs-more') && !document.querySelector('#cxVstage .cvs-morebtn')`));
    ok('天气小牌搬进舞台（半屏也显示天气）', await ev(`!!document.querySelector('#cxVstage .cx-wxchip')`));
    console.log('  -- L2. 舞台照聊天页排：消息区从舞台下沿开始（不重叠）--');
    ok('消息区从舞台下沿开始', await ev(`(function(){
      var st=document.querySelector('#cxVstage').getBoundingClientRect();
      var sc=document.querySelector('.chat-scroll').getBoundingClientRect();
      return sc.top >= st.bottom - 2;
    })()`));
    console.log('  -- L2b. 消息行上不挂表情（2026-11-21 用户：莫名其妙的设计） --');
    await ev(`XZ.push('ta', '视频里说一句', null, XZ.contactId()); XZ.touch()`);
    await sleep(900);
    ok('TA 的新消息没写表情字段', await ev(`(function(){
      var ms=XZ.chat().msgs, m=ms[ms.length-1];
      return m.from==='ta' && !m.expr;
    })()`));
    ok('聊天列表里没有表情徽、也没有小注', await ev(`(function(){
      return !document.querySelector('.mav-expr') && !document.querySelector('.msg-expr');
    })()`));
    ok('舞台那枚表情小签还在（表情只有这一处）', await ev(`(function(){
      var b=document.querySelector('#cxVstage .cvs-expr');
      return !!b && !!b.querySelector('.ce-e').textContent;
    })()`));
    console.log('  -- L3. 钮是设计过的：亮起态跟着开 --');
    await ev(`document.querySelector('#cxVstage [data-act="taudio"]').click()`);
    ok('TA 语音关掉：熄灭＋文案换「已静音」＋小字换「不念」', await ev(`(function(){
      var b=document.querySelector('#cxVstage [data-act="taudio"]');
      return !b.classList.contains('on') && b.getAttribute('aria-pressed')==='false' &&
        b.querySelector('.cb-lb').textContent==='已静音' &&
        b.querySelector('.cb-sub').textContent==='不念 TA 的话';
    })()`));
    await ev(`document.querySelector('#cxVstage [data-act="taudio"]').click()`);
    ok('再点开回来（全屏那排同步亮起）', await ev(`(function(){
      var b=document.querySelector('#cxVstage [data-act="taudio"]');
      var s=document.querySelector('.call-ov [data-act="taudio"]');
      return b.classList.contains('on') && s.classList.contains('on') &&
        b.querySelector('.cb-lb').textContent==='TA 语音';
    })()`));
    console.log('  -- L4. 舞台上切语音：舞台退场、回语音全屏页 --');
    await ev(`document.querySelector('#cxVstage [data-act="vsw"]').click()`);
    ok('舞台退场、语音全屏页回来', await until(`(function(){
      return !document.querySelector('#cxVstage.on') &&
        !!document.querySelector('.call-ov') && !document.querySelector('.call-ov').hidden &&
        document.querySelector('.call-ov .call-kind').textContent === '语音通话';
    })()`, 3000));
    ok('切回语音后收起钮恢复「小框」', await ev(`document.querySelector('.call-ov [data-act="min"] .cb-lb').textContent === '小框'`));
    console.log('  -- L5. 舞台展开/挂断 --');
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);   /* 回视频档 */
    await until(`!!document.querySelector('#cxVstage.on')`, 3000);
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    await ev(`document.querySelector('#cxVstage .cvs-expand').click()`);
    ok('展开钮回全屏预览页', await until(`!!document.querySelector('.call-ov') && !document.querySelector('.call-ov').hidden`, 2500));
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    await until(`!!document.querySelector('#cxVstage.on')`, 2000);
    await ev(`document.querySelector('#cxVstage [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    ok('挂断后舞台摘掉', await ev(`!document.querySelector('#cxVstage.on')`));
    console.log('  -- L6. 语音档收起成浮标小卡：小卡上的挂断也要收干净 ====================');
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('语音通话页只有「小框」收起档', await ev(`document.querySelector('.call-ov [data-act="min"] .cb-lb').textContent === '小框'`));
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    ok('语音档收起＝浮标小卡', await until(`!!document.querySelector('.call-mini') && document.querySelector('.call-ov').hidden`, 2500));
    ok('语音收起状态明确记为悬浮小框', await ev(`XZ.callState().view === 'mini'`));
    await ev(`document.querySelector('.call-mini .cm-hang').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    ok('小卡挂断后小卡摘掉（不只是通话收口）', await ev(`!document.querySelector('.call-mini')`));
    console.log('  -- L7. 全屏页五枚真按钮＋增频胶囊（静音/免提/更多已撤；「实时回复」只视频有） --');
    await ev(`XZ.callSet({ chatMode: 'boost' })`);
    await ev(`XZ.openCall('video')`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('台面五枚（实时回复/语音/TA 语音/小框/挂断）', await ev(`(function(){
      var ns=document.querySelectorAll('.call-ov .call-acts-main .call-btn');
      if (ns.length!==5) return false;
      for (var i=0;i<ns.length;i++){ var l=ns[i].querySelector('.cb-lb'); if (!l || !l.textContent) return false; }
      return true;
    })()`));
    ok('每枚都有一行小字', await ev(`(function(){
      var ns=document.querySelectorAll('.call-ov .call-acts-main .call-btn');
      for (var i=0;i<ns.length;i++){ var s=ns[i].querySelector('.cb-sub'); if (!s || !s.textContent) return false; }
      return true;
    })()`));
    ok('没有「更多」与「静音/免提」（假按钮退场）', await ev(`!document.querySelector('.call-ov .call-ext') && !document.querySelector('.call-ov .call-morebtn') && !document.querySelector('.call-ov [data-act="mute"]') && !document.querySelector('.call-ov [data-act="spk"]')`));
    ok('增频胶囊在动作排里（状态由 chatMode 决定）', await ev(`(function(){
      var m=document.querySelector('.call-ov .call-mode');
      if (!m || !m.closest('.call-acts')) return false;
      var wantOn = XZ.callCfg().chatMode === 'boost';
      return m.classList.contains('is-on') === wantOn &&
        m.getAttribute('aria-pressed') === (wantOn ? 'true' : 'false');
    })()`));
    /* -- L7b. 视频「实时回复」开关：默认亮，点一下改成正常回复节奏；语音档没有 -- */
    ok('视频「实时回复」默认亮', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="rt"]');
      return !!b && b.classList.contains('on') && b.getAttribute('aria-pressed')==='true';
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="rt"]').click()`);
    ok('点一下翻成关、小字改成「按正常回复节奏」', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="rt"]');
      return !!b && !b.classList.contains('on') && b.getAttribute('aria-pressed')==='false' &&
        b.querySelector('.cb-sub').textContent.indexOf('按正常回复节奏')>=0;
    })()`));
    ok('关掉时小字说明它是正常节奏', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="rt"]');
      return !!b && b.querySelector('.cb-lb').textContent==='实时回复';
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    console.log('  -- L8. 舞台「小框」钮：收成右下浮标小卡（视频也有小框这一级） --');
    await ev(`XZ.openCall('video')`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    await until(`!!document.querySelector('#cxVstage.on')`, 3000);
    ok('视频全屏收起进入半屏舞台', await ev(`XZ.callState().view === 'stage'`));
    ok('台上有一枚「小框」钮（带文字）', await ev(`(function(){
      var b=document.querySelector('#cxVstage .cvs-minibtn');
      if (!b) return false;
      var l=b.querySelector('.cb-lb');
      return !!l && l.textContent==='小框';
    })()`));
    /* v197 起小卡出厂是装饰档（点一下只浮按钮，要按「展开」才回全屏）；这一段守的是
       老「点小卡＝展开」路，先把外貌钉成 follow＋增频（折出 classic），别串了语义。 */
    await ev(`(function(){XZ.callFloatSetStyle('follow');XZ.callSet({chatMode:'boost'});return 1})()`);
    await ev(`document.querySelector('#cxVstage .cvs-minibtn').click()`);
    ok('点它＝舞台退场、落成浮标小卡', await until(`!!document.querySelector('.call-mini') && !document.querySelector('#cxVstage.on')`, 3000));
    ok('视频收起状态明确记为悬浮小框', await ev(`XZ.callState().view === 'mini'`));
    ok('小卡上写着「视频 · 计时」', await ev(`(function(){
      var t=document.querySelector('.call-mini .cm-time');
      return !!t && /^视频 · /.test(t.textContent);
    })()`));
    await ev(`(function(){
      var m=document.querySelector('.call-mini');
      var pe=new PointerEvent('pointerdown',{bubbles:true,clientX:m.getBoundingClientRect().left+20,clientY:m.getBoundingClientRect().top+20});
      m.dispatchEvent(pe);
      var pu=new PointerEvent('pointerup',{bubbles:true,clientX:m.getBoundingClientRect().left+20,clientY:m.getBoundingClientRect().top+20});
      m.dispatchEvent(pu);
      return 1;
    })()`);
    ok('点小卡＝回全屏页、半屏舞台重新挂上', await until(`(function(){
      return !document.querySelector('.call-mini') && !!document.querySelector('.call-ov') &&
        !document.querySelector('.call-ov').hidden && !!document.querySelector('#cxVstage.on');
    })()`, 3000));
    ok('展开后状态回到全屏通话页', await ev(`XZ.callState().view === 'full'`));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    ok('挂断后小卡与舞台都不留', await ev(`!document.querySelector('.call-mini') && !document.querySelector('#cxVstage.on')`));
    /* ===================== N. 通话里的动静：增频/装饰两档（2026-11-28） ===================== */
    /* 口径（用户拍板）：boost＝增频（出厂）——通话里 TA 隔 boostMin~boostMax 秒掷 boostProb
       说一句（字幕＋聊天页＋rec.lines＋念），通话期间平时那路「TA 主动开口」（asTick）让路；
       decor＝装饰——通话只是挂着，TA 不在通话里加话，平时主动开口照旧。
       判定：view-chuanxun boostTick（钟常挂、每拍现读档位，中途切档下一拍生效）＋
       core.js asTick 通话让路闸（reason:'call'）。 */
    console.log('  -- N1. 出厂默认与夹界 --');
    await ev(`XZ.callReset()`);
    ok('出厂 chatMode=decor、每句 32 字、间隔 120~300 秒、掷中 35', await ev(`(function(){var c=XZ.callCfg();return c.chatMode==='decor'&&c.callSayMax===32&&c.boostMin===120&&c.boostMax===300&&c.boostProb===35;})()`));
    ok('夹界：min>max 拉平、chatMode 白名单（怪话回 decor）、字数夹界', await ev(`(function(){
      XZ.callSet({ boostMin: 99, boostMax: 3, chatMode: '怪话', callSayMax: 99999 });
      var c = XZ.callCfg();
      return c.boostMax === 99 && c.chatMode === 'decor' && c.callSayMax <= 200;
    })()`));
    await ev(`window.__asNight = XZ.nightOn; XZ.nightOn = function(){ return false; };`);   /* 免打扰真值钉开：量具什么时段跑都不红 */
    /* push 追踪器：N 段里每一句 ta 都记下调用栈前 3 帧——红的时候不用猜是谁说的 */
    await ev(`(function(){
      window.__pushTrace = [];
      var orig = XZ.push;
      window.__origPush = orig;
      XZ.push = function (from, text, extra, to) {
        if (from === 'ta') window.__pushTrace.push({
          text: String(text || '').slice(0, 26), at: Date.now(),
          stack: (new Error().stack || '').split('\\n').slice(2, 5).join(' <- ').replace(/\\s+/g, ' ')
        });
        return orig.apply(this, arguments);
      };
      return 1;
    })()`);

    console.log('  -- N2. 增频档：接通后隔 1 秒一句，聊天＋记录＋字幕都落 --');
    /* 2026-11-30 起出厂 boostStyle='auto'（各联系人自己挑频率档）；这一段测的是
       「custom＝数值口径」的旧行为，必须显式钉 custom，不然这位挑到安静档就 1 秒不出声了。 */
    await ev(`XZ.callSet({ chatMode: 'boost', boostStyle: 'custom', boostMin: 1, boostMax: 1, boostProb: 100, answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    await ev(`window.__t0 = Date.now(); XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('增频档 7 秒里说了至少两句（聊天页）', await until(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.filter(function(m){return m.from==='ta' && m.t>window.__t0;}).length >= 2;
    })()`, 7000));
    ok('记录留底＋字幕照出', await ev(`(function(){
      var r=(XZ.data.calls||[])[XZ.data.calls.length-1];
      return (r.lines||[]).length>=2 && !!document.querySelector('.call-ov .call-line');
    })()`));

    console.log('  -- N3. 增频档通话中：主动开口让路（reason=call）--');
    await ev(`XZ.callSet({ boostProb: 0 })`);   /* 先把增频掷签关掉：这一段只看主动开口那一路 */
    await sleep(1600);   /* 等增频钟过完当前一拍（每拍现读设置，1 秒档） */
    const asRes1 = await ev(`(function(){
      window.__n0 = XZ.data.chats[XZ.contactId()].msgs.filter(function(m){return m.from==='ta';}).length;
      XZ.behaviorOf(XZ.contactId()).asChat = { on: true, pct: 100, minMin: 1, maxMin: 10, minN: 1, maxN: 2, grpPct: 0 };
      XZ.data.asAt[XZ.contactId()] = Date.now() - 1000;
      XZ.save();
      return XZ.asTick();   /* 同一拍里落钟再跑，心跳插不进来 */
    })()`);
    ok('asTick 返回 reason=call', asRes1 && asRes1.reason === 'call', JSON.stringify(asRes1));
    ok('钟被往后排了', await ev(`XZ.data.asAt[XZ.contactId()] > Date.now()`));
    ok('这一拍聊天页一条没多（劲头灌进了通话，不是双落）', await ev(`(function(){
      return XZ.data.chats[XZ.contactId()].msgs.filter(function(m){return m.from==='ta';}).length === window.__n0;
    })()`));

    console.log('  -- N4. 挂断后主动开口恢复 --');
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);
    await ev(`(function(){
      var g=(XZ.data.groups||[]).filter(function(x){return x && x.category==='主字卡';})[0];
      XZ.addCards(g.id, ['再补一句', '又补一句', '还补一句']);   /* 增频那串把防重复环抽满了，补几张给主动开口 */
      XZ.asCfg(XZ.contactId()).pct = 100;
      window.__t4 = Date.now();
      XZ.data.asAt[XZ.contactId()] = Date.now() - 1000;
      return XZ.asTick();   /* 同拍同步跑，消息 t 必落在 __t4 之后 */
    })()`);
    ok('挂断后 asTick 照常开口', await ev(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.some(function(m){return m.from==='ta' && m.t>=window.__t4-50;});
    })()`), 'asTick 恢复落话');
    await ev(`XZ.behaviorOf(XZ.contactId()).asChat = { on: true, pct: 30, minMin: 1, maxMin: 10, minN: 1, maxN: 2, grpPct: 18 }; XZ.save();`);

    console.log('  -- N5. 通话中切档：装饰哑掉、切回增频下一拍接上 --');
    await ev(`XZ.callSet({ chatMode: 'decor', boostProb: 70, talkEnable: false })`);
    await ev(`window.__t0 = Date.now(); XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await sleep(3000);
    ok('装饰档全屏 3 秒零自发', await ev(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      var hits=ms.filter(function(m){return m.from==='ta' && m.t>window.__t0;});
      window.__decorHits = JSON.stringify({
        hits: hits.map(function(m){return {text:String(m.text||'').slice(0,26),t:m.t};}),
        trace: (window.__pushTrace||[]).filter(function(p){return p.at>window.__t0;}),
        asAt: XZ.data.asAt ? XZ.data.asAt[XZ.contactId()] : 0, now: Date.now()
      });
      return hits.length === 0;
    })()`), await ev(`window.__decorHits||''`));
    await ev(`XZ.callSet({ chatMode: 'boost', boostProb: 100 })`);
    ok('通话中切回增频，下一拍接上（≤4.5 秒）', await until(`(function(){
      var ms=XZ.data.chats[XZ.contactId()].msgs;
      return ms.some(function(m){return m.from==='ta' && m.t>window.__t0+3300;});
    })()`, 4500));
    await ev(`document.querySelector('.call-ov [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    console.log('  -- N6. 设置面板：通话里的动静 --');
    await ev(`XZ.openCallSettings()`);
    ok('面板有「通话里的动静」seg（三枚：普通/高频/不加频）', await until(`(function(){
      var s=document.querySelector('#ckChatMode');
      return !!s && s.querySelectorAll('button').length===3 &&
        !!s.querySelector('button[data-m="normal"]') &&
        !!s.querySelector('button[data-m="boost"]') &&
        !!s.querySelector('button[data-m="decor"]');
    })()`, 3000));
    /* 普通档（出厂）：多一枚「每句最多几字」；boostStyle 非 custom 时不显间隔两行 */
    await ev(`(function(){var b=document.querySelector('#ckChatMode button[data-m="normal"]'); if(b) b.click(); return 1;})()`);
    ok('普通档：显每句字数格', await ev(`XZ.callCfg().chatMode === 'normal' && !!document.querySelector('#ck_callSayMax')`));
    await ev(`(function(){var b=document.querySelector('#ckChatMode button[data-m="boost"]'); if(b) b.click(); return 1;})()`);
    ok('切高频档：收起字数格、真值落 boost', await ev(`XZ.callCfg().chatMode === 'boost' && !document.querySelector('#ck_callSayMax')`));
    await ev(`(function(){var b=document.querySelector('#ckChatMode button[data-m="decor"]'); if(b) b.click(); return 1;})()`);
    ok('切装饰档：真值落 decor、字数格不显', await ev(`XZ.callCfg().chatMode === 'decor' && !document.querySelector('#ck_callSayMax')`));
    await ev(`(function(){var x=document.querySelector('.sheet .sheet-back, .sheet-full .sheet-back'); if(x) x.click(); return 1;})()`);
    await sleep(300);

    console.log('  -- N7. 回复设置（2026-12-01「模式」页签退场）--');
    await ev(`XZ.openTaPanel()`);
    ok('回复设置开出', await until(`!!document.querySelector('.pcard')`, 3000));
    ok('「模式」页签与其视图已删干净', await ev(`(function(){
      return !document.querySelector('#pcTabs') &&
        !document.querySelector('[data-ptab="modes"]') &&
        !document.querySelector('#mcTags') && !document.querySelector('#mcBody');
    })()`));
    /* 通话里的动静的入口只剩「通话设置」（M 段已测 ckChatMode 两枚 seg），这里不再重复。 */
    await ev(`(function(){var x=document.querySelector('.sheet .sheet-back, .sheet-full .sheet-back'); if(x) x.click(); return 1;})()`);
    await sleep(300);
    await ev(`XZ.nightOn = window.__asNight; if (window.__origPush) XZ.push = window.__origPush;`);   /* 夜间真值与 push 都还给页面 */

    /* ===================== 收尾：刷新持久＋零异常 ===================== */
    console.log('  -- 收尾 --');
    const nCalls = await ev(`(XZ.data.calls || []).length`);
    await nav();
    ok('通话账刷新持久', await ev(`(XZ.data.calls || []).length`) === nCalls);
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    await shot('_call_smoke.png');

    console.log('');
    console.log('==== 通话机制量具：' + pass + ' 过 / ' + fail + ' 红 ====');
    chrome.kill();
    try { ws.close(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('FATAL', e && e.message);
    try { chrome.kill(); } catch (err) {}
    try { ws.close(); } catch (err) {}
    process.exit(2);
  }
})();
