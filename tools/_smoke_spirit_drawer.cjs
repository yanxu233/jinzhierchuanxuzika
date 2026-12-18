/* ===========================================================
   _smoke_spirit_drawer.cjs — 侧边栏顶部「TA 的精神体」图标钮
   2026-12-05 用户口径：原来只从聊天页长按头像进，太隐蔽 ⇒ 侧边栏常驻入口，
   点开带**当前这一位**进 #/spirit。
   2026-12-16 用户口径：「把ta的精神体的按钮和搜索聊天记录的按钮，放在侧边栏顶部」
   （截图右上角并排两枚小方块）⇒ 从 .dw-watchrow 搬到 .dw-top 最上面 .dw-quickrow，
   与搜索并排靠右；.dw-watchrow 只剩「监视」一行。

   判据：
   静态：① app.js 的 drawerQuickHTML 里有 data-k="spirit" 的 .dw-qbtn，图标 DI.spirit，
             标题/读屏名「TA 的精神体」；它和 data-k="search" 并排在 .dw-top 里；
         ② 群聊时不渲染它（!XZ.isGroup() && drawerFeatOn('spirit')）；
         ③ 点击分支走 drawerGo('spirit?cid=' + encodeURIComponent(XZ.contactId()))；
         ④ 长按头像老入口（armAvaNav → #/spirit）没被拆；
         ⑤ .dw-watchrow 不再摆它、「其他功能」组里也没有它（不留两处）。
   反向（静态）：把上面三处改回「没有这枚钮」的旧源码形状，同样的检测必须全红——
         防止断言写成恒真、空转绿。
   运行期：⑥ 单聊里这枚钮在 .dw-top 的 .dw-quickrow 里、与搜索钮并排靠右；
         ⑦ 真点这枚钮 → 落到 #/spirit?cid=<当前这位>，.view.sppage 起来；
         ⑧ 换一位联系人再点，cid 跟着换（不是写死 c0）；
         ⑨ 群里这枚钮不出现（反向对照：同一份 DOM 里「设置」行还在、搜索钮还在）；
         ⑩ 精神体页「名字改了就存」：打字后不 blur 直接程序关面板，名字仍在（用户报「无法设置名字」）；
         ⑪ 点页面上的名字＝开设定，且落在这一只的页签上；
         ⑫ 顶栏标题＝换一位：真点摊名单，选另一位 → 当前联系人与 hash 都跟着换。
   用法：node tools/_smoke_spirit_drawer.cjs（自起 8967；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8967;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-spirit-drawer-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

/* 静态检测写成纯函数，正向跑真源码、反向跑「旧形状」——同一把尺子 */
function shapeOf(src) {
  var q = src.indexOf('function drawerQuickHTML');
  var qblock = q >= 0 ? src.slice(q, src.indexOf('function dwItem', q)) : '';
  var w = src.indexOf('<div class="dw-watchrow">');
  var block = w >= 0 ? src.slice(w, src.indexOf('leanHintHTML', w)) : '';
  return {
    row: qblock.indexOf("class=\"dw-qbtn\"") >= 0 &&
      /data-k="spirit"[\s\S]{0,120}DI\.spirit/.test(qblock) &&
      qblock.indexOf('TA 的精神体') >= 0,
    pair: /data-k="spirit"/.test(qblock) && /data-k="search"/.test(qblock),
    inWatch: block.indexOf("k: 'spirit'") >= 0 || /dwItem\(\{ k: 'spirit'/.test(src),
    inGroup: /\n\s*\{ k: 'spirit', ic: DI\.spirit/.test(src),
    gate: /if \(!XZ\.isGroup\(\) && drawerFeatOn\('spirit'\)\)/.test(qblock),
    click: /k === 'spirit'\) \{\s*XZ\.drawerGo\('spirit\?cid=' \+ encodeURIComponent\(XZ\.contactId\(\)\)\)/.test(src),
    oldHold: /armAvaNav/.test(src) && /location\.hash = '#\/spirit\?cid='/.test(src)
  };
}

(function staticChecks() {
  console.log('[0] 静态接线（带反向对照）');
  /* 静态永远读源码：dist 是 minify 过的，正则量不了（XZ_SERVE=dist 只换服务目录）。 */
  const SRC_DIR = path.join(__dirname, '..');
  const src = fs.readFileSync(path.join(SRC_DIR, 'js', 'app.js'), 'utf8');
  const cx = fs.readFileSync(path.join(SRC_DIR, 'js', 'view-chuanxun.js'), 'utf8');
  const s = shapeOf(src);
  s.oldHold = /armAvaNav/.test(cx) && /location\.hash = '#\/spirit\?cid='/.test(cx);
  ok('顶部抽屉有 data-k="spirit" 的 .dw-qbtn，图标 DI.spirit，读屏名「TA 的精神体」', s.row);
  ok('与搜索钮并排（drawerQuickHTML 里两枚都在）', s.pair);
  ok('联系人常驻块里不再摆它、「其他功能」组里也没有它', s.inWatch === false && s.inGroup === false);
  ok('群聊不渲染这枚钮', s.gate);
  ok('点击带当前 cid 走 drawerGo', s.click);
  ok('长按头像的老入口没拆', s.oldHold);

  /* 反向：把新增的三处改回「没有这枚钮」的旧形状，同一把尺子必须量出「不在」 */
  let old = src;
  old = old.replace(/\s*if \(!XZ\.isGroup\(\) && drawerFeatOn\('spirit'\)\) \{\s*html \+= '<button class="dw-qbtn"[\s\S]*?;\s*\}/, '');
  old = old.replace(/\s*if \(k === 'spirit'\) \{\s*XZ\.drawerGo\('spirit\?cid=' \+ encodeURIComponent\(XZ\.contactId\(\)\)\);\s*return;\s*\}/g, '');
  const o = shapeOf(old);
  o.oldHold = s.oldHold;   /* 反向只抹新增的口，老手势归它的源文件管，不该被抹掉 */
  ok('反向：旧源码里没有这枚钮', o.row === false);
  ok('反向：旧源码里没有群聊闸', o.gate === false);
  ok('反向：旧源码里没有点击分叉', o.click === false);
  ok('反向对照没有误伤老手势', o.oldHold === true);

  const log = fs.readFileSync(path.join(SRC_DIR, 'js', 'changelog.js'), 'utf8');
  ok('更新记录写了这一条', /侧边栏能直接进「TA 的精神体」了/.test(log));
})();

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const mouseClick = async (sel) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})()`);
      if (!r) throw new Error('点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    };

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'spdrawer' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    /* 开屏卡：先按真钮逐一收（直接 remove 会让它自己重挂，真点就被挡住） */
    for (let i = 0; i < 6; i++) {
      const hit = await ev(`(function(){var s=['.hello-ok','.hello-x','.confirm .confirm-acts button:last-child','#boot button'];for(var i=0;i<s.length;i++){var b=document.querySelector(s[i]);if(b){b.click();return s[i]}}return ''})()`).catch(() => '');
      if (!hit) break;
      await sleep(200);
    }
    for (let i = 0; i < 12; i++) {
      if (!(await ev(`!!document.querySelector('.hello,#boot,.confirm')`).catch(() => true))) break;
      await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide(true)}catch(e){}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var b=document.getElementById('boot');if(b){b.classList.add('boot--out');b.style.display='none'}return 1})()`).catch(() => {});
      await sleep(200);
    }
    await ev(`(function(){try{XZ.closeSheet()}catch(e){}return 1})()`);
    await sleep(250);
    /* 反向确认浮层不挡点击面：.hello 常驻容器留着没关系，关键是 elementFromPoint 不命中它 */
    ok('浮层不挡点击面（真点不会空转）', !(await ev(`(function(){var h=document.querySelector('.hello,#boot,.confirm');if(!h)return false;var s=getComputedStyle(h);return s.display!=='none'&&s.visibility!=='hidden'&&parseFloat(s.opacity)>0.05})()`)));

    console.log('\n[1] 单聊：顶部快速钮里有它，真点进去');
    await ev(`XZ.openDrawer()`); await sleep(350);
    const row = await ev(`(function(){var b=document.querySelector('.dw-top .dw-quickrow .dw-qbtn[data-k="spirit"]');if(!b)return null;return {label:b.getAttribute('aria-label'),title:b.getAttribute('title'),icon:!!b.querySelector('svg')};})()`);
    ok('抽屉顶部有「TA 的精神体」图标钮', !!row, JSON.stringify(row));
    ok('读屏名与标题对', row && row.label === 'TA 的精神体' && row.title === 'TA 的精神体', row && row.label);
    ok('钮里带图标', row && row.icon === true);
    const where = await ev(`(function(){
      var quick=document.querySelector('.dw-top .dw-quickrow');
      var sp=document.querySelector('.dw-qbtn[data-k="spirit"]'), se=document.querySelector('.dw-qbtn[data-k="search"]');
      var wr=document.querySelector('.dw-watchrow');
      var r=function(e){if(!e)return null;var x=e.getBoundingClientRect();return {x:Math.round(x.left),y:Math.round(x.top),w:Math.round(x.width),h:Math.round(x.height)};};
      return {first:!!(quick && quick.parentNode && quick.parentNode.classList.contains('dw-top') && quick.parentNode.firstElementChild===quick),
        pair:!!(sp&&se), spR:r(sp), seR:r(se), wxR:r(document.querySelector('.dw-wxrow')),
        watchKs:wr?[].map.call(wr.querySelectorAll('.drawer-item'),function(b){return b.dataset.k}).join(','):'',
        inGroup:!!document.querySelector('.dw-grp .dw-qbtn[data-k="spirit"]')};
    })()`);
    ok('两枚钮在 .dw-top 第一行、并排靠右、在天气小组件上面',
      where && where.first && where.pair && where.spR && where.seR && where.wxR &&
      Math.abs(where.spR.y - where.seR.y) <= 1 && where.seR.x >= where.spR.x + where.spR.w - 1 &&
      where.seR.x + where.seR.w > where.wxR.x && where.spR.y < where.wxR.y,
      JSON.stringify(where));
    ok('联系人常驻块只剩「监视」，顶部那枚不在组里重复', where && where.watchKs === 'watch' && where.inGroup === false, where && where.watchKs);
    const cidA = await ev(`XZ.contactId()`);
    await mouseClick('.dw-top .dw-quickrow .dw-qbtn[data-k="spirit"]');
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.view.sppage')`).catch(() => false)) break; await sleep(150); }
    await sleep(250);
    const hashA = await ev(`location.hash`);
    ok('真点落到 #/spirit?cid=<当前这位>', hashA === '#/spirit?cid=' + encodeURIComponent(cidA), hashA + ' / ' + cidA);
    ok('精神体整页起来了', await ev(`!!document.querySelector('.view.sppage')`));
    ok('抽屉已收走（没盖在整页上）', !(await ev(`!!document.querySelector('.drawer-ov')`)));

    console.log('\n[1b] 名字：点名字开设定；打字后直接关面板也要留下（用户报「无法设置名字」）');
    await mouseClick('.view.sppage .sp-nm [data-name="ta"]');
    await sleep(500);
    const setState = await ev(`(function(){var ta=document.querySelector('#spSetTabs .sp-tab[data-t="ta"]'),me=document.querySelector('#spSetTabs .sp-tab[data-t="me"]');
      return {title:(document.querySelector('.ov .sheet-hd b')||{}).textContent||'',ta:!!(ta&&ta.classList.contains('sel')),meSel:!!(me&&me.classList.contains('sel')),taOpen:!!(document.querySelector('#spFormTa')&&!document.querySelector('#spFormTa').hidden),name:!!document.querySelector('#spSetName-ta')};})()`);
    ok('点名字打开的就是「虚拟精神体 · 设定」', /虚拟精神体 · 设定/.test(setState.title), setState.title);
    ok('落在 TA 那一只的页签上（表单也摊着）', setState.ta && !setState.meSel && setState.taOpen && setState.name, JSON.stringify(setState));
    /* 只派 input（不 blur、不派 change），然后程序关面板——手机上按返回键就是这条 */
    await ev(`(function(){var i=document.querySelector('#spSetName-ta');i.value='名字存住了';i.dispatchEvent(new Event('input',{bubbles:true}));return i.value})()`);
    await sleep(150);
    await ev(`XZ.closeSheet()`); await sleep(450);
    ok('打字后直接关面板：名字已落账（不再等失焦）', await ev(`XZ.Spirit.cfg(${JSON.stringify(cidA)}).name === '名字存住了'`));
    ok('页面上的名牌跟着换', await ev(`(document.querySelector('.view.sppage .sp-nm').textContent||'').indexOf('名字存住了') === 0`));

    console.log('\n[2] 换一位再点：cid 跟着换，不是写死 c0');
    await ev(`location.hash='#/home'`); await sleep(400);
    const cidB = await ev(`(function(){var c=XZ.addContact({name:'抽屉精神体乙',gender:'she'});XZ.switchContact(c.id);return c.id})()`);
    ok('换到了另一位', !!cidB && cidB !== cidA, cidA + ' → ' + cidB);
    await ev(`XZ.openDrawer()`); await sleep(350);
    await mouseClick('.dw-top .dw-quickrow .dw-qbtn[data-k="spirit"]');
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.view.sppage')`).catch(() => false)) break; await sleep(150); }
    await sleep(250);
    const hashB = await ev(`location.hash`);
    ok('这一回落到新那位的 cid', hashB === '#/spirit?cid=' + encodeURIComponent(cidB), hashB + ' / ' + cidB);

    console.log('\n[2b] 顶栏标题＝换一位（侧边栏进来的这一页要能切联系人）');
    await mouseClick('.view.sppage .tb-title-who');
    await sleep(500);
    const aSel = '.sp-who-row[data-wcid="' + cidA + '"]';
    const who = await ev(`(function(){var rows=document.querySelectorAll('.sp-who-row');if(!rows.length)return null;
      return {n:rows.length,title:(document.querySelector('.ov .sheet-hd b')||{}).textContent||'',
        cur:(document.querySelector('.sp-who-row.on .sp-who-nm')||{}).textContent||'',
        a:!!document.querySelector(${JSON.stringify(aSel)})};})()`);
    ok('标题摊开「看谁的精神体」名单', !!who && /看谁的精神体/.test(who.title) && who.n >= 2, JSON.stringify(who));
    ok('当前这一位在名单里标着', !!who && !!who.cur);
    ok('名单里找得到另一位', !!who && who.a === true);
    await mouseClick(aSel);
    for (let i = 0; i < 60; i++) {
      if (await ev(`location.hash === '#/spirit?cid=' + encodeURIComponent(${JSON.stringify(cidA)}) && XZ.contactId() === ${JSON.stringify(cidA)}`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(300);
    ok('选了另一位：hash 与当前联系人都换过去',
      await ev(`location.hash === '#/spirit?cid=' + encodeURIComponent(${JSON.stringify(cidA)}) && XZ.contactId() === ${JSON.stringify(cidA)}`),
      await ev(`location.hash + ' / ' + XZ.contactId()`));
    ok('换完还是精神体整页', await ev(`!!document.querySelector('.view.sppage')`));

    console.log('\n[3] 反向对照：群里没有这一行');
    await ev(`location.hash='#/home'`); await sleep(400);
    const gid = await ev(`(function(){var g=XZ.addContact({name:'抽屉精神体群',kind:'group',members:[{id:'c0',name:'联系人'},{id:${JSON.stringify(cidB)},name:'抽屉精神体乙'}]});XZ.switchContact(g.id);return g.id})()`);
    ok('切到群了', await ev(`XZ.isGroup(XZ.contactId())`) === true, gid);
    await ev(`XZ.openDrawer()`); await sleep(350);
    ok('群里没有「TA 的精神体」钮', !(await ev(`!!document.querySelector('.dw-qbtn[data-k="spirit"]')`)));
    ok('反向没误伤：同一抽屉里搜索钮与「设置」钮还在', await ev(`!!document.querySelector('.dw-qbtn[data-k="search"]') && !!document.querySelector('.dw-tool[data-k="device"]')`));

    console.log('\n[4] 零异常');
    ok('无控制台异常', errors.length === 0, errors.slice(0, 2).join(' | '));

    console.log('\n—— ' + pass + ' PASS / ' + fail + ' FAIL ——');
  } catch (e) {
    fail++; console.log('  FAIL 量具异常：' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    if (server) { try { server.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
  process.exitCode = fail ? 1 : 0;
})();
