/* ===========================================================
   _smoke_cd_qdraw.cjs — 抽字卡页「字卡抽屉」：贴底半屏 · 搜字卡 · 点一张发进聊天
   跑法：node tools/_smoke_cd_qdraw.cjs（自起 8797 server）
        XZ_SERVE=dist node tools/_smoke_cd_qdraw.cjs（量产物；静态仍读源码，产物已 minify）

   2026-12-12 用户：「序字卡的抽字卡页面 需要可以打开字卡抽屉，可以搜索字卡，
   类似言字卡的心讯的字卡抽屉」。形制照言字卡 xinxun.js 的 .xn-qpane：
   贴底半屏／透明遮罩／收起胶囊／Esc／搜索词跨开合／直接发·多选两档。
   池子照 XZ.libGroups（我能挑出来发的：公用＋大众＋这一位专属的主字卡，
   停用组也还在），搜索范围＝正文＋分组名＋分类。

   ⚠ 必须带反向对照：搜不到、别位专属、非主字卡、多选收起后残留勾选、
     面板收走后遮罩不许留——这些是这条功能最容易空转的地方。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_ROOT = path.resolve(__dirname, '..');
const ROOT = process.env.XZ_SERVE === 'dist' ? path.join(SRC_ROOT, 'dist') : SRC_ROOT;
const PORT_HTTP = 8797;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-cdqdraw-' + Date.now());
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
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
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
    const nav = async (hash, sel) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector(${JSON.stringify(sel || '.view.cx')})`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    /* 真鼠标点（el.click 会绕开 pointer-events，入口必须验一次真能点到） */
    const realClick = async (sel) => {
      const pt = await ev(`(function(){
        var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null;
        var r=e.getBoundingClientRect(); var x=r.left+r.width/2, y=r.top+r.height/2;
        var t=document.elementFromPoint(x,y);
        return {x:x,y:y,hit:!!(t && (t===e || e.contains(t))), tag:t?t.tagName:''};
      })()`);
      if (!pt || !pt.hit) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      return true;
    };
    const sweep = () => ev(`(function(){
      document.querySelectorAll('.confirm,.hello-card,#boot').forEach(function(e){ e.style.display='none'; });
      return true;
    })()`);
    const openCards = async () => {
      if (await ev(`!!document.querySelector('#cdPanel:not([hidden]) .cd-pane')`)) return;
      if (!(await ev(`!!document.querySelector('.view.cx')`))) await nav('#/home', '.view.cx');
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b) b.click(); return true;})()`);
      await sleep(350);
    };
    const remountCards = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b&&b.classList.contains('on')) b.click(); return true;})()`);
      await sleep(200);
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b) b.click(); return true;})()`);
      await sleep(350);
    };
    const state = () => ev(`XZ.cdQState ? XZ.cdQState() : null`);
    const cardTexts = () => ev(`Array.from(document.querySelectorAll('.cdq-card')).map(function(b){return b.dataset.t;})`);
    const msgCount = () => ev(`XZ.chat(XZ.contactId()).msgs.length`);
    const lastMsg = () => ev(`(function(){var a=XZ.chat(XZ.contactId()).msgs; var m=a[a.length-1]; return m?m.from+'|'+m.text:'';})()`);

    console.log('\n=== 抽字卡页 · 半屏字卡抽屉（搜索／直接发／多选） ===');
    await nav('#/home', '.view.cx');
    await sweep();
    /* ---------- 静态源码：入口、开合、CSS、面板收起时的清理 ---------- */
    const srcProfile = fs.readFileSync(path.join(SRC_ROOT, 'js/view-profile.js'), 'utf8');
    const srcChat = fs.readFileSync(path.join(SRC_ROOT, 'js/view-chuanxun.js'), 'utf8');
    const css = fs.readFileSync(path.join(SRC_ROOT, 'css/muse-views.css'), 'utf8');
    ok('入口挂在抽字卡面板的抽控行（data-act="cd-qopen"）',
      /data-act="cd-qopen"/.test(srcProfile) && /cd-qlib/.test(srcProfile));
    ok('抽屉走单例开合口（XZ.cdQOpen / XZ.cdQClose）',
      /XZ\.cdQOpen\s*=/.test(srcProfile) && /XZ\.cdQClose\s*=/.test(srcProfile));
    ok('【反向对照】面板收起时单独收半屏浮层（否则遮罩留在屏上拦手）',
      /hidePanels\(\)/.test(srcChat) && /XZ\.cdQClose\(\)/.test(srcChat));
    ok('CSS v434 那一族在（底距吃 --xzk-kb、不写死高度）',
      /v434 · 抽字卡页/.test(css) && /\.cdq-pane\{position:fixed/.test(css) && /bottom:var\(--xzk-kb/.test(css));
    ok('【反向对照】宽屏不横贯整个视口（照 v301 收回 430 居中）',
      /@media \(min-width:520px\) and \(hover:hover\)\{\s*\.cdq-pane\{left:50%;right:auto;width:430px/.test(css));

    /* ---------- 造局面：公用／这一位专属／别位专属／非主字卡／停用组 ---------- */
    await ev(`(function(){
      function mk(name, scope, tag, cards, cid){
        var g = XZ.newGroup({ name: name, category: '主字卡', scope: scope, contactId: cid || '' });
        XZ.addCards(g.id, cards.map(function(t){return tag+t;}));
        return g;
      }
      mk('公用册', 'public', '公用记号', ['甲','乙','丙','丁']);
      mk('专属册', 'own', '专属记号', ['甲','乙'], XZ.contactId());
      var g = XZ.newGroup({ name:'特别分组', category:'主字卡', scope:'public', contactId:'' });
      XZ.addCards(g.id, ['独一份的句子']);
      mk('别位专属', 'own', '别位记号', ['甲','乙'], 'c9');
      var ka = mk('颜文字册', 'public', '颜文字记号', ['甲']);
      XZ.setGroup(ka.id, { category:'颜文字' });
      var off = mk('停用册', 'public', '停用记号', ['甲']);
      XZ.setGroup(off.id, { off: true });
      XZ.touch(); return true;
    })()`);
    await sleep(250);
    await openCards();
    ok('面板里多了一枚「字卡抽屉」入口，且四屉 chip 仍是四枚',
      await ev(`!!document.querySelector('#cdPanel [data-act="cd-qopen"]')`) &&
      (await ev(`document.querySelectorAll('#cdPanel [data-act="cd-draw"]').length`)) === 4);

    /* ---------- 真点入口：半屏浮层出来（el.click 会绕 pointer-events） ---------- */
    await sweep();
    const clicked = await realClick('#cdPanel [data-act="cd-qopen"]');
    await sleep(300);
    ok('入口真鼠标点得到（不是被别的层盖着）', clicked === true);
    /* 可选截图：CDQ_SHOT=/tmp/cdq.png node tools/_smoke_cd_qdraw.cjs（只为肉眼验版式） */
    if (process.env.CDQ_SHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.CDQ_SHOT, Buffer.from(shot.result.data, 'base64'));
    }
    ok('打开贴底半屏：遮罩＋面板都在，入口 aria-expanded=true',
      (await state()).open === true &&
      await ev(`!!document.querySelector('.cdq-pane:not([hidden])')`) &&
      await ev(`!!document.querySelector('.cdq-mask:not([hidden])')`) &&
      await ev(`document.querySelector('#cdPanel [data-act="cd-qopen"]').getAttribute('aria-expanded')`) === 'true');
    const geo = await ev(`(function(){var e=document.querySelector('.cdq-pane'); var r=e.getBoundingClientRect(); return {h:r.height,w:r.width,bottom:Math.round(window.innerHeight-r.bottom)};})()`);
    ok('半屏几何：贴底、有可见高、不整页盖脸',
      geo.h > 100 && geo.h <= VH * 0.43 && geo.bottom <= 2 && geo.w === VW, JSON.stringify(geo));
    const st0 = await state();
    ok('池子＝我能挑的主字卡（含停用组，排除别位专属与非主字卡）',
      st0.pool === 8 && st0.hand === 8, JSON.stringify(st0));
    {
      const all = await cardTexts();
      ok('【反向对照】别位专属／颜文字册不进抽屉',
        !all.some(t => /别位记号/.test(t)) && !all.some(t => /颜文字记号/.test(t)));
      ok('停用组的卡仍翻得到（我手动挑，不走 TA 取卡闸）', all.some(t => /停用记号/.test(t)));
    }

    /* ---------- 搜索：正文／分组名／分类，反向对照搜不到 ---------- */
    const search = async (q) => {
      await ev(`(function(){var e=document.querySelector('.cdq-input'); e.value=${JSON.stringify(q)}; e.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
      await sleep(260);
    };
    await search('独一份的句子');
    ok('搜正文：只留下那一句', (await state()).hand === 1 &&
      JSON.stringify(await cardTexts()) === JSON.stringify(['独一份的句子']));
    ok('搜索框清空 × 出现', await ev(`!document.querySelector('.cdq-clear').hidden`));
    await search('特别分组');
    ok('搜分组名也搜得到（与心讯 xnCardHay 同尺）', (await state()).hand === 1);
    await search('主字卡');
    ok('搜分类：主字卡整本都在', (await state()).hand === st0.pool);
    await search('这句根本不存在xyz');
    ok('【反向对照】搜不到＝空态，不是把整本摊回来',
      (await state()).hand === 0 &&
      /没搜到这一张/.test(await ev(`document.querySelector('.cdq-grid').textContent`)));
    await ev(`document.querySelector('.cdq-clear').click()`);
    await sleep(260);
    ok('点 × 清空：整本回来、输入框空',
      (await state()).hand === st0.pool && (await ev(`document.querySelector('.cdq-input').value`)) === '');

    /* ---------- 收起三路 + 搜索词跨开合 ---------- */
    await search('公用记号');
    await ev(`document.querySelector('[data-cdq="fold"]').click()`);
    await sleep(150);
    ok('收起胶囊收面板，入口 aria 熄掉',
      (await state()).open === false &&
      await ev(`!!document.querySelector('.cdq-pane[hidden]')`) &&
      await ev(`document.querySelector('#cdPanel [data-act="cd-qopen"]').getAttribute('aria-expanded')`) === 'false');
    await openCards();
    await ev(`document.querySelector('#cdPanel [data-act="cd-qopen"]').click()`);
    await sleep(250);
    ok('搜索词跨开合活（收起再开接着挑，不用重搜）',
      (await state()).q === '公用记号' &&
      (await ev(`document.querySelector('.cdq-input').value`)) === '公用记号' &&
      (await state()).hand === 4);
    await ev(`document.querySelector('.cdq-mask').click()`);
    await sleep(150);
    ok('点面板外面那层透明遮罩也收', (await state()).open === false);
    await ev(`document.querySelector('#cdPanel [data-act="cd-qopen"]').click()`);
    await sleep(250);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(150);
    ok('Esc 也收抽屉', (await state()).open === false);

    /* ---------- 直接发：点一张落进聊天，当场收起；面板还开着 ---------- */
    await ev(`document.querySelector('#cdPanel [data-act="cd-qopen"]').click()`);
    await sleep(250);
    const pick = await ev(`(function(){var b=document.querySelector('.cdq-card'); return b?b.dataset.t:'';})()`);
    const n0 = await msgCount();
    await ev(`document.querySelector('.cdq-card').click()`);
    await sleep(250);
    ok('搜完点一张＝发进聊天并当场收起（心讯四批同口径）',
      (await msgCount()) === n0 + 1 && (await lastMsg()) === 'me|' + pick &&
      (await state()).open === false,
      JSON.stringify((await lastMsg()).slice(0, 40)));
    ok('发完抽字卡面板自己不收（四屉还在）',
      await ev(`!!document.querySelector('#cdPanel:not([hidden]) .cd-pane')`));

    /* ---------- 多选：攒几张一起发；收起后不留勾 ---------- */
    await ev(`document.querySelector('#cdPanel [data-act="cd-qopen"]').click()`);
    await sleep(250);
    await ev(`document.querySelector('[data-cdq="mode"]').click()`);
    await sleep(150);
    ok('切到多选：钮变「多选」、推钮出现且未选中时禁用',
      (await state()).mode === 'multi' &&
      (await ev(`document.querySelector('[data-cdq="mode"]').textContent`)) === '多选' &&
      await ev(`!document.querySelector('[data-cdq="push"]').hidden`) &&
      await ev(`document.querySelector('[data-cdq="push"]').disabled`));
    const two = await ev(`(function(){
      var a=document.querySelectorAll('.cdq-card'); if(a.length<2) return [];
      a[0].click(); a[1].click();
      return [a[0].dataset.t,a[1].dataset.t];
    })()`);
    await sleep(150);
    ok('点两张挂选中态，推钮报数',
      (await state()).picks.length === 2 &&
      /2/.test(await ev(`document.querySelector('[data-cdq="push"]').textContent`)) &&
      (await ev(`document.querySelectorAll('.cdq-card.on').length`)) === 2);
    const n1 = await msgCount();
    await ev(`document.querySelector('[data-cdq="push"]').click()`);
    await sleep(250);
    const tail = await ev(`(function(){var a=XZ.chat(XZ.contactId()).msgs; return a.slice(${n1}).map(function(m){return m.from+'|'+m.text;});})()`);
    ok('一起发：两张都落进聊天、抽屉收起',
      (await msgCount()) === n1 + 2 && JSON.stringify(tail) === JSON.stringify(two.map(t => 'me|' + t)) &&
      (await state()).open === false, JSON.stringify(tail).slice(0, 70));
    await ev(`document.querySelector('#cdPanel [data-act="cd-qopen"]').click()`);
    await sleep(250);
    ok('【反向对照】收起清空选中：重开没有残留的勾',
      (await state()).picks.length === 0 &&
      (await ev(`document.querySelectorAll('.cdq-card.on').length`)) === 0);

    /* ---------- 面板收走时，半屏浮层跟着收（不留透明遮罩拦住聊天） ---------- */
    await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b&&b.classList.contains('on')) b.click(); return true;})()`);
    await sleep(200);
    ok('【反向对照】收抽字卡面板＝半屏抽屉与遮罩一起收',
      (await state()).open === false &&
      await ev(`!!document.querySelector('.cdq-mask[hidden]')`) &&
      await ev(`!!document.querySelector('.cdq-pane[hidden]')`));

    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n==== _smoke_cd_qdraw : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 300);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
