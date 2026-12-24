/* ===========================================================
   _smoke_watch_forward.cjs — 被监视状态 / 跨会话引用 / 多选转发（2026-11-30）
   跑法：node tools/_smoke_watch_forward.cjs（复用 8766 上的本项目 dev server，
        没有就自起一个；CDP，需 Chrome）

   口径：
     [1] 回复设置「被监视状态」行：开关、七枚参数、只写全局 settings.watch、
         不写这一位的 byCid；关掉时清 until / watchNextAt。
     [2] 监视期左上角露一枚「被监视」小标；点开说明层；结束自己收起。
     [3] 跨会话引用：监视期长按菜单多「从别处引用」→ 选择器 → 引用条 →
         发送后 m.quote.xcid/xname 落账、气泡画 .msg-quote.xchat/.qx-src。
     [4] 自动跨会话引用 helper：监视期从别处取一句；期外不串（反向）。
     [5] TA 转来：force 落一张 kind:'fwd' / fwd.leak 卡；3 分钟冷却挡住连着转。
     [6] 多选：长按进多选、跨会话累积（切人计数不丢）、并成一张转发卡；
         转发后多选态收场、勾选清空。
     [7] 零页面异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-watch-fwd-' + Date.now());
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
    /* 并行会话多时启动会慢半拍：等到真挂起来再往下走，别把竞态当成产品缺陷 */
    await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 10000);

    /* 夜里免打扰的询问框先收掉（与本套件无关） */
    await ev(`(function(){
      var c = document.querySelector('.confirm');
      if (c && c.textContent.indexOf('夜里免打扰') >= 0) {
        var b = c.querySelector('[data-r="off"]');
        if (b) b.click();
      }
      return 1;
    })()`);
    await sleep(150);
    /* 开屏公告（.hello）会盖在弹层与截图上：先等它出现再关掉，别让它污染截图 */
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(320);

    const longPress = async (sel, ms) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:9,isPrimary:true}));})()`);
      await sleep(ms || 650);
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:9,isPrimary:true}));})()`);
      await sleep(140);
      return true;
    };
    const menuItems = () => ev(`[].map.call(document.querySelectorAll('body > .msg-menu .mm-i span'), function(e){return e.textContent;})`);
    const clickMenu = async (act) => {
      await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm=${JSON.stringify(act)}]');if(b)b.click();return !!b;})()`);
      await sleep(160);
    };

    /* ============================================================
       [0] 监视钟：到点就开一段、到点结束（没有概率闸）
       ============================================================ */
    console.log('\n[0] 监视钟：开一段 / 结束再排期');
    await ev(`XZ.watchSet({on:true, minMin:1, maxMin:1, durMin:1, durMax:1}); XZ.data.watch.until = 0; XZ.data.watchNextAt = Date.now() - 500;`);
    const tOn = await ev(`XZ.watchTick()`);
    ok('到点直接开一段', !!(tOn && tOn.on === true && tOn.reason === 'start') && await ev(`XZ.watchOn()`), JSON.stringify(tOn));
    await ev(`XZ.data.watch.until = Date.now() - 1;`);
    const tEnd = await ev(`XZ.watchTick()`);
    ok('到点结束并排下一次露相', !!(tEnd && tEnd.reason === 'end') && await ev(`!XZ.watchOn() && XZ.data.watchNextAt > Date.now()`), JSON.stringify(tEnd));
    await ev(`XZ.watchSet({on:true, minMin:30, maxMin:120, durMin:5, durMax:15})`);

    /* ============================================================
       [1] 回复设置里的「被监视状态」行
       ============================================================ */
    console.log('\n[1] 设置行：总开关 + 去监视页');
    await ev(`XZ.openReplySettings()`);
    await until(`!!document.querySelector('.ta-row[data-ta="watch"]')`, 5000);
    ok('「监视」行在', await ev(`!!document.querySelector('.ta-row[data-ta="watch"]')`));
    const sum0 = await ev(`(function(){var e=document.querySelector('.ta-row[data-ta="watch"] .ta-sum');return e?e.textContent.trim():'';})()`);
    ok('行有全局摘要', /位|监视/.test(sum0), sum0);
    await ev(`document.querySelector('.ta-row[data-ta="watch"] .ta-k').click()`);
    ok('参数区展开', await ev(`!document.querySelector('.ta-row[data-ta="watch"] .ta-body').hidden`));
    ok('有去监视页的入口', await ev(`!!document.querySelector('#stWatchGo')`));
    await ev(`document.querySelector('#stWatchGo').click()`);
    await until(`!!document.querySelector('.wv-page')`, 6000);
    ok('监视页打开', await ev(`!!document.querySelector('.wv-page')`));
    ok('页上有联系人开关', await ev(`document.querySelectorAll('.wv-person').length >= 1`));
    await ev(`XZ.go('home')`);
    await until(`!!document.querySelector('#chatList')`, 8000);
    await ev(`XZ.openReplySettings()`);
    await until(`!!document.querySelector('.ta-row[data-ta="watch"]')`, 5000);
    ok('没有写进这一位的 byCid（反向）', await ev(`!(XZ.data.settings.byCid[XZ.contactId()] || {}).watch`));
    await ev(`(function(){var i=document.querySelector('.ta-row[data-ta="watch"] .ta-sw');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    ok('关掉：全局 on=false', await ev(`XZ.watchCfg().on === false`));
    ok('关掉：监视期与下次点检一并清空', await ev(`!(XZ.data.watch.until > 0) && !(XZ.data.watchNextAt > 0)`));
    await ev(`XZ.watchSet({on:true, durMin:1, durMax:1}); XZ.watchStartNow();`);
    await sleep(180);
    ok('现在翻看一次立刻生效', await ev(`XZ.watchOn() && XZ.data.watch.until > Date.now() + 30000`));
    ok('监视期 body 状态类挂上', await ev(`document.body.classList.contains('xz-watch-on')`));
    await ev(`XZ.openDrawer()`);
    await sleep(300);
    ok('抽屉齿轮不再挂监视点（2026-12-03 晚撤场，用户圈图：设置右上角那个点删掉）',
      await ev(`!document.querySelector('.dw-tool[data-k="device"].has-watch')`));
    ok('齿轮 ::before 不画点（反向对照在 _smoke_watch_dot_gone 第 3b 节）',
      await ev(`(function(){var g=document.querySelector('.dw-tool[data-k="device"]');if(!g)return false;var cs=getComputedStyle(g,'::before');return cs.content === 'none' || !(parseFloat(cs.width) > 0);})()`));
    await ev(`XZ.closeDrawer()`);
    await sleep(200);
    await ev(`XZ.data.watch.until = 0; XZ.watchTick()`);
    await ev(`XZ.watchSet({on:true, durMin:5, durMax:15})`);
    await ev(`XZ.closeSheet()`);
    await sleep(220);

    /* ============================================================
       [2] 造两段会话与几条可引的话
       ============================================================ */
    console.log('\n[2] 两段会话：c0 有你一句、TA 一句；c1 有你一句');
    const ids = await ev(`(function(){
      var c0 = XZ.contacts()[0].id;
      var b = XZ.addContact({ name: '乙' });
      XZ.push('ta', '把外套穿上', null, c0);
      XZ.push('me', '今天风大', null, c0);
      XZ.push('ta', '心意', { kind:'rp', rp:{ fen:520, wish:'心意', status:'received', ts:Date.now(), cover:0 } }, c0);
      XZ.push('ta', '', { kind:'image', imgKind:'image', inline:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' }, b.id);
      XZ.push('ta', '心意', { kind:'rp', rp:{ fen:880, wish:'乙的心意', status:'received', ts:Date.now(), cover:0 } }, b.id);
      XZ.push('me', '明天早点到', null, b.id);
      [c0, b.id].forEach(function (cid) {
        var bo = XZ.behaviorOf(cid);
        bo.replyMin = 600; bo.replyMax = 600;
        bo.pokeProb = 0; bo.quoteProb = 0; bo.rcProb = 0; bo.rnOn = false;
        XZ.settingPatch(cid, 'asChat', { on: false });
      });
      XZ.switchContact(c0);
      XZ.touch();
      function midOf(cid, text) {
        var a = XZ.chat(cid).msgs;
        for (var i = 0; i < a.length; i++) if (a[i].text === text) return a[i].id;
        return '';
      }
      function byKind(cid, kind) {
        var a = XZ.chat(cid).msgs;
        for (var i = a.length - 1; i >= 0; i--) if (a[i].kind === kind) return a[i].id;
        return '';
      }
      return { c0: c0, c1: b.id, me: midOf(c0, '今天风大'), ta: midOf(c0, '把外套穿上'), x: midOf(b.id, '明天早点到'), rp: byKind(c0, 'rp'), img: byKind(b.id, 'image'), rp2: (function(){var a=XZ.chat(b.id).msgs;for(var i=a.length-1;i>=0;i--)if(a[i].kind==='rp')return a[i].id;return '';})() };
    })()`);
    await sleep(320);
    ok('两段会话与六条消息就位（两边的话＋红包＋图片）', !!(ids && ids.me && ids.ta && ids.x && ids.rp && ids.img && ids.rp2), JSON.stringify(ids));

    /* ============================================================
       [3] 监视期露标 + 说明层
       ============================================================ */
    console.log('\n[3] 露相窗露标；点开是说明层；露相结束就收起');
    await ev(`XZ.data.watch.until = Date.now() + 600000; XZ.touch();`);
    await until(`!document.querySelector('#cxWatch').hidden`, 4000);
    ok('监视期露「被监视」小标', await ev(`!document.querySelector('#cxWatch').hidden`));
    await shot('_watch_chip.png');
    ok('title 带剩余分钟', /还剩/.test(await ev(`document.querySelector('#cxWatch').title`)) && /分钟/.test(await ev(`document.querySelector('#cxWatch').title`)), await ev(`document.querySelector('#cxWatch').title`));
    await ev(`document.querySelector('#cxWatch').click()`);
    await until(`!!document.querySelector('.sheet .watch-info')`, 4000);
    ok('说明层说清常驻范围与群聊例外', await ev(`(function(){var t=document.querySelector('.watch-info').textContent;return t.indexOf('全部单聊')>=0 && t.indexOf('群聊不参与')>=0;})()`));
    ok('说明层带当前状态', await ev(`(function(){var e=document.querySelector('.watch-info .watch-sum span');return !!e && (e.textContent.indexOf('正在翻看')>=0 || e.textContent.indexOf('在看')>=0);})()`));
    await sleep(320);
    await shot('_watch_info.png');
    await ev(`XZ.closeSheet()`);
    await sleep(180);
    /* 屏幕适配里隐藏顶栏（.cx-hero display:none）时，标是兄弟节点，不能跟着消失 */
    await ev(`document.querySelector('.cx-hero').classList.add('cx-hero--hide')`);
    await sleep(120);
    ok('隐藏顶栏时「被监视」标仍在', await ev(`(function(){var e=document.querySelector('#cxWatch');return !!e && !e.hidden && e.getBoundingClientRect().height>0;})()`));
    await ev(`document.querySelector('.cx-hero').classList.remove('cx-hero--hide')`);
    await ev(`(function(){XZ.data.watch.until=0;XZ.data.watchNextAt=0;var b=XZ.data.watch.byCid&&XZ.data.watch.byCid[XZ.contactId()];if(b){b.until=0;b.peekNextAt=0;}XZ.touch();})()`);
    await sleep(420);
    ok('露相结束标收起（不再常驻）', await ev(`document.querySelector('#cxWatch').hidden`));

    /* ============================================================
       [4] 跨会话引用：长按 → 从别处引用 → 发送落 xcid
       ============================================================ */
    console.log('\n[4] 跨会话引用：菜单项 / 选择器 / 引用条 / m.quote.xcid');
    await ev(`XZ.data.watch.until = Date.now() + 600000; XZ.watchSet({quotePct:100}); XZ.touch();`);
    await longPress(`.msg[data-mid="${ids.me}"] .msg-bubble`, 650);
    let its = await menuItems();
    ok('监视期菜单多「从别处引用」', its.indexOf('从别处引用') >= 0, JSON.stringify(its));
    await clickMenu('xquote');
    await until(`!!document.querySelector('.wq-c')`, 4000);
    ok('选择器列出另一段（排除当前）', await ev(`!!document.querySelector('.wq-c[data-wcid="${ids.c1}"]') && !document.querySelector('.wq-c[data-wcid="${ids.c0}"]')`));
    await ev(`(function(){var sec=document.querySelector('.wq-c[data-wcid="${ids.c1}"]');var b=sec&&sec.querySelector('.wq-hd');if(b)b.click();})()`);
    ok('展开后看得到那句', await ev(`(function(){var m=document.querySelector('.wq-c[data-wcid="${ids.c1}"] .wq-ms');return m && !m.hidden && m.textContent.indexOf('明天早点到')>=0;})()`));
    await ev(`(function(){var sec=document.querySelector('.wq-c[data-wcid="${ids.c1}"]');var b=sec&&sec.querySelector('.wq-m');if(b)b.click();})()`);
    await until(`!document.querySelector('#quoteBar').hidden`, 4000);
    const bar = await ev(`(function(){var b=document.querySelector('#quoteBar');return b&&!b.hidden?b.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    ok('引用条：来自与 + 原话', bar.indexOf('来自与') >= 0 && bar.indexOf('明天早点到') >= 0, bar);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具-跨会话引一句';document.querySelector('#cxSend').click();})()`);
    await sleep(380);
    const lastQ = await ev(`(function(){var a=XZ.chat(${JSON.stringify(ids.c0)}).msgs;for(var i=a.length-1;i>=0;i--){if(a[i]&&a[i].from==='me'&&a[i].text==='量具-跨会话引一句')return a[i];}return null;})()`);
    ok('m.quote 落 xcid（来自另一段）', !!(lastQ && lastQ.quote && lastQ.quote.xcid === ids.c1 && lastQ.quote.text === '明天早点到'), JSON.stringify(lastQ && lastQ.quote));
    ok('气泡画 .msg-quote.xchat .qx-src', await ev(`!!document.querySelector('.msg[data-mid="${lastQ.id}"] .msg-quote.xchat .qx-src')`));
    const qsrc = await ev(`(function(){var e=document.querySelector('.msg[data-mid="${lastQ.id}"] .msg-quote.xchat .qx-src');return e?e.textContent:'';})()`);
    ok('来源行写「来自与「乙」的对话」', qsrc.indexOf('来自与') >= 0 && qsrc.indexOf('乙') >= 0, qsrc);

    /* ============================================================
       [5] 自动跨会话引用 helper
       ============================================================ */
    console.log('\n[5] 自动跨会话引用：全天监视取到别处的话；收回后不串');
    const auto = await ev(`(function(){var q=XZ.watchLeakQuote(${JSON.stringify(ids.c0)}, ${JSON.stringify(ids.c1)});return q?{xcid:q.xcid,text:q.text}:null;})()`);
    ok('监视期自动引用取到别处的话', !!(auto && auto.xcid === ids.c1 && !!auto.text), JSON.stringify(auto));
    /* 2026-12-06：引用/转来不再挑露相窗——反向改成「收回这一位的监视之后才不串」。 */
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, false); XZ.touch()`);
    ok('收回监视后不串（反向）', await ev(`XZ.watchLeakQuote(${JSON.stringify(ids.c0)}) === null`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.data.watch.until = 0; XZ.touch()`);

    /* ============================================================
       [5b] 回话链真的挂上跨会话引用（不是只有 helper）
       ============================================================ */
    console.log('\n[5b] 回话链：监视期 TA 的第一条回话挂别处的引用');
    await ev(`(function(){
      var g = XZ.newGroup({ name: '话', category: '主字卡' });
      XZ.addCards(g.id, ['嗯，我在听', '你说。']);
      var bo = XZ.behaviorOf(${JSON.stringify(ids.c0)});
      bo.replyMin = 1; bo.replyMax = 1; bo.bubbles = 1;
      bo.quoteProb = 0; bo.stickerProb = 0; bo.imageProb = 0; bo.voiceProb = 0;
      bo.emojiProb = 0; bo.kaomojiProb = 0; bo.rcProb = 0; bo.pokeProb = 0; bo.rnOn = false;
      XZ.settingPatch(${JSON.stringify(ids.c0)}, 'multiCard', { on: false });
      XZ.watchSet({ quotePct: 100, leakPct: 0 });
      XZ.data.watch.until = Date.now() + 600000;
      var wb = XZ.data.watch.byCid[${JSON.stringify(ids.c0)}];
      if (wb) wb.lastLeakAt = 0;
      /* 自动引用现在全天都可能，但量具环境（webdriver）里不掷：这一节要量回话链，临时按回 false */
      try { Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false }); } catch (e) {}
      XZ.save();
      XZ.touch();
    })()`);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具-触发跨会话回话';document.querySelector('#cxSend').click();})()`);
    let got = null;
    for (let i = 0; i < 36; i++) {
      got = await ev(`(function(){var a=XZ.chat(${JSON.stringify(ids.c0)}).msgs;for(var i=a.length-1;i>=0;i--){if(a[i]&&a[i].from==='ta'&&a[i].quote)return {id:a[i].id,xcid:a[i].quote.xcid,text:a[i].quote.text};}return null;})()`);
      if (got) break;
      await sleep(200);
    }
    await ev(`(function(){try{delete navigator.webdriver}catch(e){}return 1;})()`);
    ok('TA 回话带别处的引用（回话链）', !!(got && got.xcid === ids.c1 && !!got.text), JSON.stringify(got));
    ok('气泡画跨会话来源行', !!(got && await ev(`!!document.querySelector('.msg[data-mid="${got.id}"] .msg-quote.xchat .qx-src')`)));
    await ev(`(function(){var bo=XZ.behaviorOf(${JSON.stringify(ids.c0)});bo.replyMin=600;bo.replyMax=600;XZ.save();XZ.data.watch.until=0;XZ.touch();})()`);

    /* 对方说的话也能被自动跨会话引用（微信转发不挑说话人） */
    await ev(`XZ.data.watch.until = Date.now() + 600000; XZ.touch();`);
    const cid3 = await ev(`(function(){var c=XZ.addContact({ name:'丙' });XZ.push('ta','丙说的一句',null,c.id);XZ.touch();return c.id;})()`);
    const autoTa = await ev(`(function(){var q=XZ.watchLeakQuote(${JSON.stringify(ids.c0)}, ${JSON.stringify(cid3)});return q?{from:q.from,text:q.text,xcid:q.xcid}:null;})()`);
    ok('对方说的话也能被自动跨会话引用', !!(autoTa && autoTa.from === 'ta' && autoTa.text === '丙说的一句'), JSON.stringify(autoTa));
    await ev(`XZ.delContact(${JSON.stringify(cid3)}); XZ.data.watch.until = 0; XZ.touch();`);

    /* ============================================================
       [6] TA 转来一段（泄漏转发）
       ============================================================ */
    console.log('\n[6] TA 转来：force 落一张 fwd 卡；冷却挡住连着转');
    await ev(`XZ.data.watch.until = Date.now() + 600000; XZ.watchSet({leakPct:100, leakCoolMin:10}); XZ.touch();`);
    const lk = await ev(`(function(){var m=XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true);XZ.touch();return m?{id:m.id,kind:m.kind,from:m.from,leak:!!(m.fwd&&m.fwd.leak),n:(m.fwd&&m.fwd.items||[]).length,fname:(m.fwd&&m.fwd.fname)||''}:null;})()`);
    ok('漏话卡落账（ta / fwd / leak）', !!(lk && lk.kind === 'fwd' && lk.from === 'ta' && lk.leak && lk.n >= 1), JSON.stringify(lk));
    await until(`!!document.querySelector('.msg[data-mid="${lk.id}"] .fwd-card.leak')`, 4000);
    const lcard = await ev(`(function(){var e=document.querySelector('.msg[data-mid="${lk.id}"] .fwd-card');return e?e.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    ok('卡片写「转来」与来源', lcard.indexOf('转来') >= 0 && lcard.indexOf('来自与') >= 0, lcard.slice(0, 90));
    ok('冷却中：立刻再来不落（反向）', await ev(`XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}) === null`));
    const lkBoth = await ev(`(function(){var m=XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true, ${JSON.stringify(ids.c1)});XZ.touch();return m?{froms:(m.fwd.items||[]).map(function(x){return (x.m&&x.m.from)||'';})}:null;})()`);
    ok('转来卡同时含我和对方的话（不挑说话人）', !!(lkBoth && lkBoth.froms.indexOf('me') >= 0 && lkBoth.froms.indexOf('ta') >= 0), JSON.stringify(lkBoth));

    /* ============================================================
       [6b] 全天监视：露相窗外也能转来 + 冷却格（2026-12-06）
       用户口径：「监视是全天监视」——转发不该只在正在翻看时才发生。
       ============================================================ */
    console.log('\n[6b] 全天监视：窗外也能转来；冷却格管节奏');
    const cool = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      if (XZ.data.settings && XZ.data.settings.watch) delete XZ.data.settings.watch.leakCoolMin;
      var out = { def: XZ.watchCfg().leakCoolMin };
      XZ.watchSet({ leakCoolMin: 10 });
      var b = XZ.data.watch.byCid[cid]; if (!b) b = XZ.data.watch.byCid[cid] = {};
      b.lastLeakAt = Date.now();
      out.cooled = XZ.watchLeakReady(cid);
      XZ.watchSet({ leakCoolMin: 0 });
      out.open = XZ.watchLeakReady(cid);
      XZ.watchSet({ leakCoolMin: 10 });
      return out;
    })()`);
    ok('冷却格出厂 0（无冷却）', !!(cool && cool.def === 0), JSON.stringify(cool));
    ok('手填 10 分：刚转过时冷却挡住（反向）', !!(cool && cool.cooled === false), JSON.stringify(cool));
    ok('拨到 0 就不限（正向对照）', !!(cool && cool.open === true), JSON.stringify(cool));

    await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      var g = XZ.addContact({ name: '全天群', kind: 'group', members: [{ id: c0, name: '甲' }] });
      var grp = XZ.newGroup({ name: '全天话', category: '主字卡', scope: 'public' });
      XZ.addCards(grp.id, ['嗯，我在', '你说。']);
      var sb = XZ.behaviorOf(g.id);
      sb.replyMin = 1; sb.replyMax = 1; sb.bubbles = 1; sb.rnProb = 0; sb.pokeProb = 0; sb.quoteProb = 0;
      sb.rcProb = 0; sb.stickerProb = 0; sb.imageProb = 0; sb.voiceProb = 0; sb.emojiProb = 0; sb.kaomojiProb = 0;
      XZ.groupMemberSet(g.id, c0, 'replyMin', 1);
      XZ.groupMemberSet(g.id, c0, 'replyMax', 1);
      XZ.groupMemberSet(g.id, c0, 'bubbles', 1);
      XZ.groupMemberSet(g.id, c0, 'speakPct', 100);
      var bo = XZ.behaviorOf(c0);
      bo.replyMin = 1; bo.replyMax = 1; bo.bubbles = 1; bo.quoteProb = 0;
      XZ.settingPatch(c0, 'multiCard', { on: false });
      XZ.watchSet({ on: true, quotePct: 0, leakPct: 100, leakCoolMin: 0, minMin: 30, maxMin: 120, durMin: 5, durMax: 15 });
      XZ.watchOnSet(c0, true);
      /* 关键：把露相窗关掉（until=0）——只有全天监视开着。 */
      XZ.data.watch.until = 0;
      var b = XZ.data.watch.byCid[c0];
      if (b) { b.until = 0; b.lastLeakAt = 0; }
      /* 自动转来在量具环境不掷：这一节要量回话链，临时按回 false（量完摘掉） */
      try { Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false }); } catch (e) {}
      XZ.touch(); window.__allDayGid = g.id; return g.id;
    })()`);
    await ev(`XZ.switchContact(window.__allDayGid); XZ.go('chuanxun')`);
    await sleep(260);
    ok('窗外：watchOn 假、watchAlways 真', await ev(`!XZ.watchOn(${JSON.stringify(ids.c0)}) && XZ.watchAlways(${JSON.stringify(ids.c0)})`));
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具-全天也能转';document.querySelector('#cxSend').click();return 1;})()`);
    let allDay = null;
    for (let i = 0; i < 30; i++) {
      allDay = await ev(`(function(){var a=XZ.chat(window.__allDayGid).msgs||[];for(var j=a.length-1;j>=0;j--)if(a[j]&&a[j].kind==='fwd'&&a[j].from==='ta')return {id:a[j].id,sender:a[j].sender};return null;})()`);
      if (allDay) break;
      await sleep(250);
    }
    await ev(`(function(){try{delete navigator.webdriver}catch(e){}return 1;})()`);
    ok('露相窗外真落一张转来卡', !!allDay, JSON.stringify(allDay));
    ok('卡上署开着监视的那一位', !!(allDay && allDay.sender === ids.c0), JSON.stringify(allDay));
    /* 回填：别把 leakCoolMin=0 留给后面的冷却反向对照 */
    await ev(`XZ.watchSet({ leakCoolMin: 10, leakPct: 25, quotePct: 40 }); XZ.data.watch.until = 0; XZ.switchContact(${JSON.stringify(ids.c0)}); XZ.go('chuanxun'); XZ.touch();`);
    await sleep(280);

    /* ============================================================
       [7] 多选跨会话 + 转发
       ============================================================ */
    console.log('\n[7] 多选：跨会话累积，最后并成一张转发卡');
    await ev(`XZ.data.watch.until = 0; XZ.touch();`);
    await longPress(`.msg[data-mid="${ids.me}"] .msg-bubble`, 650);
    its = await menuItems();
    ok('平时菜单也有「多选」', its.indexOf('多选') >= 0, JSON.stringify(its));
    ok('常驻监视下平时也有「从别处引用」', its.indexOf('从别处引用') >= 0, JSON.stringify(its));
    await clickMenu('sel');
    await until(`document.querySelector('.view.cx').classList.contains('sel-mode')`, 4000);
    ok('进多选态：条出现、composer 收起', await ev(`(function(){var b=document.querySelector('#cxSelBar');var c=document.querySelector('.cx .composer');return !!b && !b.hidden && getComputedStyle(c).display === 'none';})()`));
    ok('按下的那条已勾上', await ev(`document.querySelector('.msg[data-mid="${ids.me}"]').classList.contains('sel')`));
    ok('计数：已选 1 条', (await ev(`document.querySelector('#cxSelN').textContent`)).indexOf('已选 1 条') >= 0, await ev(`document.querySelector('#cxSelN').textContent`));
    await shot('_watch_sel.png');
    await ev(`document.querySelector('.msg[data-mid="${ids.ta}"]').click()`);
    await sleep(120);
    ok('再勾一条：2 条', (await ev(`document.querySelector('#cxSelN').textContent`)).indexOf('已选 2 条') >= 0, await ev(`document.querySelector('#cxSelN').textContent`));
    await ev(`document.querySelector('.msg[data-mid="${ids.rp}"]').click()`);
    await sleep(120);
    ok('红包卡也能勾上：3 条', (await ev(`document.querySelector('#cxSelN').textContent`)).indexOf('已选 3 条') >= 0, await ev(`document.querySelector('#cxSelN').textContent`));
    await ev(`XZ.switchContact(${JSON.stringify(ids.c1)})`);
    await sleep(500);
    ok('切会话后条还在、计数不丢', await ev(`(function(){var b=document.querySelector('#cxSelBar');return !!b && !b.hidden && b.querySelector('#cxSelN').textContent.indexOf('已选 3 条')>=0;})()`), await ev(`document.querySelector('#cxSelN').textContent`));
    await ev(`document.querySelector('.msg[data-mid="${ids.x}"]').click()`);
    await sleep(160);
    ok('跨两段：4 条 · 2 段对话', (await ev(`document.querySelector('#cxSelN').textContent`)).indexOf('4 条 · 2 段对话') >= 0, await ev(`document.querySelector('#cxSelN').textContent`));
    await ev(`document.querySelector('.msg[data-mid="${ids.img}"]').click()`);
    await sleep(160);
    ok('图片也能勾上：5 条 · 2 段对话', (await ev(`document.querySelector('#cxSelN').textContent`)).indexOf('5 条 · 2 段对话') >= 0, await ev(`document.querySelector('#cxSelN').textContent`));
    await ev(`document.querySelector('.msg[data-mid="${ids.rp2}"]').click()`);
    await sleep(160);
    ok('对方会话里的红包也能勾上：6 条', (await ev(`document.querySelector('#cxSelN').textContent`)).indexOf('已选 6 条') >= 0, await ev(`document.querySelector('#cxSelN').textContent`));
    /* 跨页面保活：去设置页再回来，勾选还在 */
    await ev(`XZ.go('settings')`);
    await sleep(420);
    await ev(`XZ.go('home')`);
    await until(`!!document.querySelector('#chatList') && !!document.querySelector('#cxSelBar')`, 6000);
    ok('去别的页再回来：勾选还在', await ev(`(function(){var b=document.querySelector('#cxSelBar');return !!b && !b.hidden && b.querySelector('#cxSelN').textContent.indexOf('已选 6 条')>=0;})()`));
    /* 抽屉联系人行尾看得到每段各勾了几条 */
    await ev(`XZ.openDrawer()`);
    await sleep(350);
    ok('抽屉联系人行有「已选 N」', await ev(`(function(){var rows=document.querySelectorAll('.dw-clist .c-row');var a=[];rows.forEach(function(r){var s=r.querySelector('.c-sel');if(s)a.push(s.textContent.trim());});return a.join('|');})()`) === '已选 3|已选 3');
    await shot('_watch_sel_drawer.png');
    await ev(`XZ.closeDrawer()`);
    await sleep(250);
    /* 整页刷新也接回来（sessionStorage） */
    await nav();
    await until(`!!document.querySelector('#chatList')`, 8000);
    /* 刷新后开屏公告会再落一次，先关掉，别糊在详情截图上 */
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(280);
    ok('刷新后勾选还在（sessionStorage）', await ev(`XZ.fwdSelState().n === 6`));
    ok('刷新后多选条与标记回来了', await ev(`(function(){var b=document.querySelector('#cxSelBar');return !!b && !b.hidden && document.querySelectorAll('.msg.sel').length>=1;})()`));
    await ev(`document.querySelector('[data-sel="fwd"]').click()`);
    await until(`!!document.querySelector('.fwd-picks')`, 4000);
    ok('转发目标列出两段以上', await ev(`document.querySelectorAll('.fwd-pick').length >= 2`));
    await ev(`document.querySelector('.fwd-pick[data-fwd="${ids.c0}"]').click()`);
    await sleep(550);
    const fw = await ev(`(function(){var a=XZ.chat(${JSON.stringify(ids.c0)}).msgs;for(var i=a.length-1;i>=0;i--){if(a[i]&&a[i].kind==='fwd'&&a[i].from==='me')return {id:a[i].id,n:a[i].fwd.items.length,srcs:(a[i].fwd.srcs||[]).slice(),froms:(a[i].fwd.items||[]).map(function(x){return (x.m&&x.m.from)||'';})};}return null;})()`);
    ok('转发卡落进 c0：6 条、两个来源', !!(fw && fw.n === 6 && fw.srcs.length === 2), JSON.stringify(fw));
    ok('转发内容含我和联系人双方的话', !!(fw && fw.froms.indexOf('me') >= 0 && fw.froms.indexOf('ta') >= 0), JSON.stringify(fw && fw.froms));
    ok('转发后多选态收场、勾选清空', await ev(`!document.querySelector('.view.cx').classList.contains('sel-mode') && XZ.fwdSelState().n === 0`));
    await ev(`XZ.switchContact(${JSON.stringify(ids.c0)})`);
    await sleep(500);
    ok('转发卡在 c0 画出来', await ev(`!!document.querySelector('.msg[data-mid="${fw.id}"] .fwd-card')`));
    const fcard = await ev(`(function(){var e=document.querySelector('.msg[data-mid="${fw.id}"] .fwd-card');return e?e.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    ok('卡头写「来自 2 段对话」', fcard.indexOf('来自 2 段对话') >= 0, fcard.slice(0, 90));

    const kinds = await ev(`(function(){var a=XZ.chat(${JSON.stringify(ids.c0)}).msgs;for(var i=a.length-1;i>=0;i--){if(a[i]&&a[i].kind==='fwd'&&a[i].from==='me')return (a[i].fwd.items||[]).map(function(x){return x.m&&x.m.kind||x.kind;});}return [];})()`);
    ok('转发项存了原生载荷（rp / image）', Array.isArray(kinds) && kinds.indexOf('rp') >= 0 && kinds.indexOf('image') >= 0, JSON.stringify(kinds));
    ok('列表里是收起的转发卡（只有提要）', await ev(`(function(){var c=document.querySelector('.msg[data-mid="${fw.id}"] .fwd-card');return !!c && c.hasAttribute('data-fwd-open') && !c.querySelector('.fwd-native') && c.textContent.indexOf('点开看完整')>=0;})()`));
    await ev(`(function(){var c=document.querySelector('.msg[data-mid="${fw.id}"] .fwd-card');if(c)c.click();return 1;})()`);
    await until(`!!document.querySelector('.fwd-detail')`, 4000);
    ok('点开是整页转发记录：6 条齐全', await ev(`document.querySelectorAll('.fwd-detail .fwd-detail-row').length === 6`));
    ok('详情按来源会话分成 2 组', await ev(`document.querySelectorAll('.fwd-detail .fwd-dgroup').length === 2`));
    ok('分组抬头有来源名与头像', await ev(`(function(){var hs=document.querySelectorAll('.fwd-dgroup-hd');if(hs.length!==2)return false;var t=hs[0].textContent+hs[1].textContent;return t.indexOf('联系人')>=0 && t.indexOf('乙')>=0 && document.querySelectorAll('.fwd-dgroup-ava').length===2;})()`));
    ok('详情里红包卡的落款按来源会话写「乙 发出」', await ev(`[].some.call(document.querySelectorAll('.fwd-detail .rp-card'), function(c){return c.textContent.indexOf('乙 发出')>=0;})`));
    /* 详情里的图可以点开看大图 */
    await until(`(function(){var i=document.querySelector('.fwd-detail .msg-bubble.pic img');return !!i && !!i.getAttribute('src');})()`, 5000);
    await ev(`document.querySelector('.fwd-detail .msg-bubble.pic img').click()`);
    await sleep(220);
    ok('详情里点图片看大图', await ev(`!!document.getElementById('xzFwdLight')`));
    await ev(`(function(){var d=document.getElementById('xzFwdLight');if(d)d.remove();})()`);
    /* 转发时 inline 图转存 IndexedDB 换钥匙，不复制 base64 */
    const imgItem = await ev(`(function(){var a=XZ.chat(${JSON.stringify(ids.c0)}).msgs;for(var i=a.length-1;i>=0;i--){if(a[i]&&a[i].kind==='fwd'&&a[i].from==='me'){var it=(a[i].fwd.items||[]).filter(function(x){return x.m&&x.m.kind==='image';});var x=it[0];if(!x)return null;return {media:x.m.media||'',inline:x.m.inline||'',img:x.img||''};}}return null;})()`);
    ok('转发时 inline 图转存成 media 钥匙', !!(imgItem && imgItem.media && !imgItem.inline && imgItem.img === imgItem.media), JSON.stringify(imgItem));
    ok('转存的图片字节在本机读得到', !!(imgItem && imgItem.media && await ev(`XZ.idbGet(${JSON.stringify(imgItem.media)}, true).then(function(v){return !!v;})`)));
    ok('整页里画出原生红包卡', await ev(`!!document.querySelector('.fwd-detail .rp-card')`));
    ok('整页里画出原生图片', await ev(`!!document.querySelector('.fwd-detail .msg-bubble.pic img')`));
    await ev(`(function(){var box=document.querySelector('.fwd-detail .fwd-detail-body');var b=document.createElement('button');b.textContent='量具';box.appendChild(b);window.__tBtn=b;return 1;})()`);
    ok('详情页里的卡片按钮不可误触（反向）', await ev(`getComputedStyle(window.__tBtn).pointerEvents === 'none'`));
    await ev(`window.__tBtn.remove()`);
    await ev(`(function(){var c=document.querySelector('.fwd-detail .rp-card');if(c)c.click();return 1;})()`);
    await sleep(150);
    ok('点详情页里的红包不会弹领取确认（反向）', await ev(`!document.querySelector('.confirm')`));
    /* 详情里点语音走播放链：本机没有字节时给一句人话 */
    await ev(`(function(){var d=document.createElement('div');d.className='msg-bubble voice';d.id='fwdVoiceProbe';d.setAttribute('data-voice','voice-missing');document.querySelector('.fwd-detail-body').appendChild(d);d.click();return 1;})()`);
    await sleep(350);
    ok('详情里点语音会走播放链（缺字节给话）', await ev(`document.body.textContent.indexOf('这段语音已经不在本机上了')>=0`));
    await ev(`(function(){var d=document.getElementById('fwdVoiceProbe');if(d)d.remove();})()`);
    await sleep(1600);
    await shot('_watch_fwd_detail.png');
    await ev(`XZ.closeSheet()`);
    await sleep(220);

    /* ============================================================
       [7b] 转发的「转发卡」：里面的消息要摊平带走（2026-12-09）
       用户报「图上转发的消息不显示内容」：转来/转发一张本身是聊天记录的卡，
       旧快照只剩一句「[转发] N 条消息」，点开也是空的。
       ============================================================ */
    console.log('\n[7b] 转发一张转发卡：里面的消息摊平；老快照回源展开');
    const nestedId = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var a = XZ.chat(cid).msgs;
      function find(id){ for (var i=0;i<a.length;i++) if (a[i] && a[i].id===id) return a[i]; return null; }
      function snap(m){ return {
        who: m.from==='me' ? (XZ.meName(cid)||'我') : XZ.contactName(cid),
        text: m.text||'', kind: m.kind||'', t: m.t,
        m: { id:m.id, from:m.from, t:m.t, text:m.text||'', kind:m.kind||'', __srcCid:cid }
      }; }
      var inner = [snap(find(${JSON.stringify(ids.me)})), snap(find(${JSON.stringify(ids.ta)}))];
      var m = XZ.push('me','',{kind:'fwd', fwd:{items:inner, srcs:[XZ.contactName(cid)], fcid:cid, fname:XZ.contactName(cid), at:Date.now()}}, cid);
      XZ.touch();
      return m.id;
    })()`);
    ok('播种：c0 里落一张含 2 条原话的转发卡', !!nestedId, String(nestedId));
    await ev(`XZ.switchContact(${JSON.stringify(ids.c0)}); XZ.go('home'); XZ.touch();`);
    await sleep(320);
    await until(`!!document.querySelector('.msg[data-mid="${nestedId}"] .fwd-card')`, 5000);
    await longPress(`.msg[data-mid="${nestedId}"] .fwd-card`, 650);
    its = await menuItems();
    await clickMenu('sel');
    await until(`document.querySelector('.view.cx').classList.contains('sel-mode')`, 4000);
    await ev(`document.querySelector('[data-sel="fwd"]').click()`);
    await until(`!!document.querySelector('.fwd-picks')`, 4000);
    await ev(`document.querySelector('.fwd-pick[data-fwd="${ids.c1}"]').click()`);
    await sleep(650);
    const nestFw = await ev(`(function(){
      var a = XZ.chat(${JSON.stringify(ids.c1)}).msgs;
      for (var i=a.length-1;i>=0;i--) if (a[i] && a[i].kind==='fwd' && a[i].from==='me')
        return { id:a[i].id, n:(a[i].fwd.items||[]).length,
          texts:(a[i].fwd.items||[]).map(function(x){return x.text||'';}),
          kinds:(a[i].fwd.items||[]).map(function(x){return x.m ? (x.m.kind||'text') : 'none';}) };
      return null;
    })()`);
    ok('新卡里摊平了里面的 2 条（不是 1 条提要）', !!(nestFw && nestFw.n === 2), JSON.stringify(nestFw));
    ok('摊平的是原文，不再抄「[转发] N 条消息」', !!nestFw && nestFw.texts.indexOf('今天风大') >= 0 && nestFw.texts.indexOf('把外套穿上') >= 0 &&
      nestFw.texts.join('').indexOf('[转发]') < 0, JSON.stringify(nestFw && nestFw.texts));
    await ev(`XZ.switchContact(${JSON.stringify(ids.c1)}); XZ.go('home'); XZ.touch();`);
    await sleep(360);
    await until(`!!document.querySelector('.msg[data-mid="${nestFw.id}"] .fwd-card')`, 5000);
    const nestPrev = await ev(`(function(){var c=document.querySelector('.msg[data-mid="${nestFw.id}"] .fwd-card');return c?c.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    ok('列表提要卡直接读得到原文', nestPrev.indexOf('今天风大') >= 0 || nestPrev.indexOf('把外套穿上') >= 0, nestPrev.slice(0, 80));
    await ev(`(function(){var c=document.querySelector('.msg[data-mid="${nestFw.id}"] .fwd-card');if(c)c.click();return 1;})()`);
    await until(`!!document.querySelector('.fwd-detail')`, 4000);
    ok('点开也是 2 条原文各一行', await ev(`document.querySelectorAll('.fwd-detail .fwd-detail-row').length === 2 && document.querySelector('.fwd-detail').textContent.indexOf('今天风大')>=0`));
    await ev(`XZ.closeSheet()`);
    await sleep(220);
    /* 老快照：只抄了「[转发] 2 条消息」，靠 it.m.id＋__srcCid 回源展开 */
    const oldFwId = await ev(`(function(){
      var c1 = ${JSON.stringify(ids.c1)};
      var it = { who: XZ.contactName(${JSON.stringify(ids.c0)}), text: '[转发] 2 条消息', kind: 'fwd', t: Date.now(),
        m: { id: ${JSON.stringify(nestedId)}, from:'me', t: Date.now(), text:'[转发] 2 条消息', kind:'fwd', __srcCid: ${JSON.stringify(ids.c0)} } };
      var m = XZ.push('me','',{kind:'fwd', fwd:{items:[it], srcs:[XZ.contactName(c1)], fcid:c1, fname:XZ.contactName(c1), at:Date.now()}}, c1);
      XZ.touch(); return m.id;
    })()`);
    await sleep(420);
    await until(`!!document.querySelector('.msg[data-mid="${oldFwId}"] .fwd-card')`, 5000);
    const oldPrev = await ev(`(function(){var c=document.querySelector('.msg[data-mid="${oldFwId}"] .fwd-card');return c?c.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    ok('老快照的提要卡也回源读得到原文', oldPrev.indexOf('今天风大') >= 0 || oldPrev.indexOf('把外套穿上') >= 0, oldPrev.slice(0, 80));
    await ev(`(function(){var c=document.querySelector('.msg[data-mid="${oldFwId}"] .fwd-card');if(c)c.click();return 1;})()`);
    await until(`!!document.querySelector('.fwd-detail')`, 4000);
    ok('老快照点开是 2 条原文（不是一条空提要）', await ev(`document.querySelectorAll('.fwd-detail .fwd-detail-row').length === 2 && document.querySelector('.fwd-detail').textContent.indexOf('今天风大')>=0`));
    await ev(`XZ.closeSheet()`);
    await sleep(220);

    /* ============================================================
       [8] 单联系人：监视者点名 + 翻自己的时间纵深（2026-11-30）
       口径：只有一位联系人时跨会话池子恒空，监视期不能空转——
       by 落在这位；取料回落到「同一会话的过去」与「你撤回的那句」。
       ============================================================ */
    console.log('\n[8] 单联系人：监视者有名有姓，偷看对象是「你自己的过去」');
    await ev(`XZ.switchContact(${JSON.stringify(ids.c0)}); XZ.go('home');`);
    await sleep(300);
    await until(`!!document.querySelector('#cxWatch')`, 5000);
    /* 只留一位：delContact 不许删到零，这里把 contacts() 截成第一位来模拟单联系人设备 */
    await ev(`window.__oc = XZ.contacts; XZ.contacts = function(){ return window.__oc().slice(0,1); };`);
    const seedOne = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var old = XZ.push('me', '三天前说过的那句', null, cid);
      old.t = Date.now() - 3 * 86400000;
      var rv = XZ.push('me', '撤回前的那句', null, cid);
      XZ.revokeMsg(rv); rv.t = Date.now() - 3600000;
      for (var i = 0; i < 13; i++) XZ.push('ta', '填充' + i, null, cid);
      XZ.touch();
      return { n: XZ.chat(cid).msgs.length };
    })()`);
    ok('播种：一条老话 + 一条撤回 + 13 条新的', !!(seedOne && seedOne.n > 15), JSON.stringify(seedOne));
    /* 2026-12-24：单联系人下「别处」没有第二段对话可挑，长按菜单不摆「从别处引用」 */
    await sleep(320);
    {
      const soloMid = await ev(`(function(){
        var cid = ${JSON.stringify(ids.c0)};
        var m = XZ.push('me', '量具-单联系人菜单', null, cid);
        XZ.touch(); return m.id;
      })()`);
      await sleep(320);
      await longPress(`.msg[data-mid="${soloMid}"] .msg-bubble`, 650);
      const soloIts = await menuItems();
      ok('单联系人：长按菜单没有「从别处引用」', Array.isArray(soloIts) && soloIts.indexOf('从别处引用') < 0, JSON.stringify(soloIts));
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:5,clientY:5,button:0,pointerId:9,isPrimary:true}))`);
      await sleep(120);
    }
    await ev(`XZ.watchSet({on:true, minMin:1, maxMin:1, durMin:30, durMax:30, quotePct:100}); XZ.data.watch.until = 0; XZ.data.watchNextAt = Date.now() - 500;`);
    const solo = await ev(`XZ.watchTick()`);
    ok('单联系人：监视者落在这一位', !!(solo && solo.reason === 'start') && await ev(`XZ.watchBy() === ${JSON.stringify(ids.c0)}`), JSON.stringify(solo));
    ok('监视者能报到名字', await ev(`!!XZ.watchByName()`), await ev(`XZ.watchByName()`));
    const pools = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var out = { recall: 0, old: 0, recent: 0, tagoMax: 0 };
      for (var i = 0; i < 40; i++) {
        /* 引用现在有 leakCoolMin 冷却：这里在量「池子里有什么」，每轮把钟拨回 0。 */
        var wb = XZ.data.watch.byCid[cid];
        if (wb) wb.lastLeakAt = 0;
        var q = XZ.watchLeakQuote(cid);
        if (!q) continue;
        if (q.recall) out.recall++;
        if (q.tago) { out.old++; if (q.tago > out.tagoMax) out.tagoMax = q.tago; }
        if (/填充/.test(q.text || '')) out.recent++;
      }
      return out;
    })()`);
    ok('单联系人也能取到料（不再空转）', !!(pools && (pools.recall + pools.old) > 0), JSON.stringify(pools));
    ok('撤回的那句进入偷看池', !!(pools && pools.recall > 0), JSON.stringify(pools));
    ok('三天前的老话进入偷看池（tago≈3 天）', !!(pools && pools.old > 0 && pools.tagoMax >= 2 * 86400000), JSON.stringify(pools));
    ok('刚说的填充句不会被当成偷看（反向）', !!(pools && pools.recent === 0), JSON.stringify(pools));
    const seen = await ev(`(function(){var s=XZ.watchSeen();return s?{kind:s.kind,line:XZ.watchSeenText()}:null;})()`);
    ok('记下这一轮看了什么', !!(seen && (seen.kind === 'recall' || seen.kind === 'old') && !!seen.line), JSON.stringify(seen));
    await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      XZ.push('ta', '刚翻到你这句', { quote: { from: 'me', text: '撤回前的那句', recall: true } }, cid);
      XZ.touch();
    })()`);
    await sleep(340);
    ok('气泡上画出「你撤回的那句」来源行', await ev(`[].some.call(document.querySelectorAll('#chatList .qx-src'), function(e){return e.textContent.indexOf('你撤回的那句')>=0;})`));
    /* 2026-12-16：TA 自己撤回的那句被翻出来引用时，来源行署联系人名，不写「你撤回的」 */
    const taRecallBubble = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var t = XZ.push('ta', 'TA 撤回的那句', null, cid);
      XZ.revokeMsg(t);
      var m = XZ.push('ta', '刚翻到你这句', { quote: { from: 'ta', text: 'TA 撤回的那句', recall: true } }, cid);
      XZ.touch(); return m.id;
    })()`);
    await sleep(340);
    const taRecallSrc = await ev(`(function(){
      var nm = XZ.contactName(${JSON.stringify(ids.c0)});
      var e = document.querySelector('.msg[data-mid="${taRecallBubble}"] .qx-src');
      return { want: nm + '撤回的那句', got: e ? e.textContent : '' };
    })()`);
    ok('TA 撤回的那句署联系人名（不写「你撤回的」）', !!(taRecallSrc && taRecallSrc.got === taRecallSrc.want), JSON.stringify(taRecallSrc));
    ok('聊天页小标点名「正在翻看」', await ev(`(function(){var e=document.querySelector('#cxWatch .cwx-tx');return !!e && e.textContent.indexOf('正在翻看')>=0;})()`), await ev(`(function(){var e=document.querySelector('#cxWatch .cwx-tx');return e?e.textContent:'';})()`));
    ok('小标 aria 也点名（正在翻看）', await ev(`(function(){var e=document.querySelector('#cxWatch');return !!e && /正在翻看/.test(e.getAttribute('aria-label')||'');})()`));
    await ev(`XZ.openWatchInfo()`);
    await sleep(240);
    ok('说明层写「最近看到」', await ev(`(function(){var b=document.querySelector('.watch-info');return !!b && b.textContent.indexOf('最近看到')>=0;})()`));
    ok('说明层写清群聊不参与', await ev(`(function(){var b=document.querySelector('.watch-info');return !!b && b.textContent.indexOf('群聊不参与')>=0;})()`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    /* 网页小窗（浏览器/PWA 那一支）：眼睛 + 一行「X 正在看你」
       —— APK 的原生浮窗是 Java 侧，这轮不动，只钉网页版。 */
    await ev(`XZ.go('settings');`);
    await sleep(280);
    await ev(`localStorage.setItem('xuzika-chatfloat','1'); XZ.data.watch.until = Date.now() + 600000; XZ.touch();`);
    await sleep(150);
    await ev(`XZ.webFloatSync()`);
    await sleep(220);
    ok('浮窗挂出在监视那位', await ev(`!!document.getElementById('xzWebFloat')`));
    ok('浮窗头像旁有眼睛', await ev(`(function(){var e=document.querySelector('#xzWebFloat .wf-eye');return !!e && !e.hidden;})()`));
    ok('浮窗气泡流写「正在看你」', await ev(`(function(){var e=document.querySelector('#xzWebFloat .wf-watch');return !!e && e.textContent.indexOf('正在看你')>=0;})()`), await ev(`(function(){var e=document.querySelector('#xzWebFloat .wf-watch');return e?e.textContent:'';})()`));
    await ev(`localStorage.removeItem('xuzika-chatfloat'); XZ.webFloatSync(); XZ.go('home');`);
    await sleep(260);
    /* 还原：contacts 打桩与监视期 */
    await ev(`XZ.contacts = window.__oc; delete window.__oc; XZ.data.watch.until = 0; XZ.watchSet({on:true, minMin:30, maxMin:120, durMin:5, durMax:15, quotePct:40}); XZ.touch();`);
    await sleep(200);

    /* ============================================================
       收尾
       ============================================================ */
    console.log('  -- 收尾 --');
    const theme0 = await ev(`(XZ.data.settings && XZ.data.settings.theme) || 'auto'`);
    await ev(`XZ.data.settings.theme = 'night'; XZ.applyTheme(); XZ.data.watch.until = Date.now() + 600000; XZ.touch();`);
    await sleep(450);
    await shot('_watch_forward_night.png');
    await ev(`XZ.data.settings.theme = ${JSON.stringify('__THEME__')}; XZ.applyTheme(); XZ.data.watch.until = 0; XZ.touch();`.replace('__THEME__', theme0));
    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    await sleep(1900);
    await shot('_watch_forward.png');

    console.log('');
    console.log('==== 被监视 / 多选转发量具：' + pass + ' 过 / ' + fail + ' 红 ====');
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
