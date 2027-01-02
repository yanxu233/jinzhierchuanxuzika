/* ===========================================================
   _smoke_feats.cjs — 功能开关（#/feats，2026-12-03）
   跑法：node tools/_smoke_feats.cjs（自起 8974 server，430×920）

   用户口径（两张截图 + 两句话）：
   1. 「帮我把底部栏圈起来的按钮删掉，粘贴功能是手机键盘自带的，
       不需要专门设计一个功能」→「+」弹层里那枚「粘贴文字」撤场；
   2. 「帮我设计类似之前做的精简模式那样，可以隐藏功能和关闭我和联系人使用的功能，
       因为现在底部导航栏点击 + 里的功能，还有点击联系人头像打开的功能，
       里面有用户可能不需要」→ 新页 #/feats，一枚功能一行，收了入口也停 TA 的动作。

   守这些事：
     A. 源码：粘贴钮与它的绑定都不在了（反向：全站长按粘贴那两条真路还在）／
        FEATS 表 11 枚／permOn 的功能闸／featSet 落 settings.feats／
        featsApply 挂 html／CSS 藏 nav 与 pf-tab／联系人页按 feat 生成页签／
        抽屉一行 + 路由一条；
     B. 运行期：出厂 html 上 data-feat-* 全是 1／#/feats 十一行两组／
        拨掉「抽字卡」→ attr=0、行标 is-off、聊天页那枚钮 display:none（gift 仍是 grid）／
        TA 那边跟着停（gift 收起来后 permOn('giftAuto')=false）／
        回联系人页页签少一枚／「全部打开」回到 11 枚全开；
     C. 反向对照：只收一枚时其余几枚照旧看得见；开回来那枚当场回来；
     D. 零未捕获异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8974;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-feats-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const CORE = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const CX = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const PF = fs.readFileSync(path.join(ROOT, 'js/view-profile.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  ok('「+」弹层里不再有粘贴钮', !/data-act="paste"/.test(CX));
  ok('那枚 paste 的绑定也撤了', !/bindNavAct\('paste'/.test(CX));
  ok('全站长按粘贴两条真路还在（反向）', /XZ\.clipboardText = function/.test(CORE) && /XZ\.pasteInto = function/.test(CORE));
  const featCount = (CORE.match(/\{ id: '[a-z]+',\s+g: '(?:chat|tab|drawer|tool)'/g) || []).length;
  ok('FEATS 二十三枚（底栏七 + 页签四 + 侧边栏七 + 工具五）', featCount === 23, '实际 ' + featCount);
  ok('permOn 先过功能闸（按人判）', /var gate = PERM_FEAT\[id\];\s*\n\s*if \(gate && !XZ\.featOn\(gate, cid\)\) return false;/.test(CORE));
  ok('featSet 落 owner.feats（非破坏性开关，不清数据）', /owner\.feats/.test(CORE) && !/featUninstallData/.test(CORE));
  ok('featSet 也能落这一位的 feats 例外', /byCid\[cid\]\.feats|owner\.feats/.test(CORE));
  ok('featOn 认第二个参数 cid', /XZ\.featOn = function \(id, cid\)/.test(CORE));
  ok('深链守卫表在（FEAT_ROUTE / featRouteOf）', /var FEAT_ROUTE = \{/.test(CORE) && /XZ\.featRouteOf = function/.test(CORE));
  ok('featsApply 挂 html[data-feat-*]', /setAttribute\('data-feat-' \+ m\.id/.test(CORE));
  ok('permApply 顺带挂一次功能属性', /XZ\.permApply = function \(\) \{[\s\S]{0,220}XZ\.featsApply\(\)/.test(CORE));
  ok('CSS 藏底栏那几枚（带 !important）', /html\[data-feat-cards="0"\] \[data-navkey="cards"\][\s\S]{0,900}display:none!important/.test(CSS));
  ok('CSS 藏联系人页签', /html\[data-feat-sched="0"\] \.pf-tab\[data-k="sched"\]/.test(CSS));
  ok('CSS 藏侧边栏新收的几行', /html\[data-feat-divine="0"\] \.drawer-item\[data-k="divine"\]/.test(CSS) && /html\[data-feat-lib="0"\]\[data-feat-cardlib="0"\] \.drawer-item\[data-k="cards"\]/.test(CSS) && /html\[data-feat-minimax="0"\]\[data-feat-callset="0"\] \.drawer-item\[data-k="callvoice"\]/.test(CSS) && /html\[data-feat-search="0"\] \.dw-qbtn\[data-k="search"\]/.test(CSS) && /html\[data-feat-spirit="0"\] \.dw-qbtn\[data-k="spirit"\]/.test(CSS) && /html\[data-feat-radio="0"\] \.dw-qbtn\[data-k="radio"\]/.test(CSS) && /html\[data-feat-records="0"\] \.dw-qbtn\[data-k="records"\]/.test(CSS));
  ok('联系人页按 feat 生成页签（带 cid）', /TABS_ALL\.filter\(function \(t\) \{[\s\S]{0,80}XZ\.featOn\(t\.k, cid\)/.test(PF));
  /* 2026-12-04：app.js 一度是压缩版、现已恢复可读源码——两套写法都收（引号、`XZ.` 或短别名）。 */
  ok('抽屉里有一行「功能开关」', /\{ k: ["']feats["'], ic: [\w$]+\.feats, name: ["']功能开关["']/.test(APP));
  ok('抽屉不再单列「这一位的权限」，监视行还在', !/\{ k: ["']power["']/.test(APP) && /\{ k: ["']watch["'], ic: [\w$]+\.watch, name: ["']监视["']/.test(APP));
  ok('路由 feats / perm 挂着视图', /feats: ["']ViewFeats["']/.test(APP) && /perm: ["']ViewPermPerson["']/.test(APP) && /\.ViewPermPerson = XZ\.ViewWatchPerson/.test(fs.readFileSync(path.join(ROOT, 'js/watch.js'), 'utf8')));
  ok('回复设置里被连带的行会置灰指路', /ta-gate/.test(APP) && /featGateOf/.test(APP));
  ok('路由有深链守卫', /XZ\.featRouteOf\(raw\)|featRouteOf\(raw\)/.test(APP));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
    for (let i = 0; i < 90; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(450); break; }
      await sleep(150);
    }

    console.log('\n[B] 运行期');
    ok('出厂二十三枚全开（html 上全是 1）', await ev(`(function(){
      return XZ.FEATS.every(function(m){ return document.documentElement.getAttribute('data-feat-'+m.id)==='1'; });
    })()`));
    ok('弹层里那枚粘贴钮真的没了', await ev(`!document.querySelector('#cxNavPop [data-act="paste"]')`));
    ok('弹层回到七枚（图片＋拍一张＋原五枚）', await ev(`JSON.stringify(Array.from(document.querySelectorAll('#cxNavPop [data-navkey]')).map(function(b){return b.getAttribute('data-navkey');}))`) === JSON.stringify(['pic', 'camera', 'cards', 'gift', 'takeout', 'rp', 'ask']));
    /* 2026-12-15：功能开关搬进设置页「这台设备」首行；侧边栏不再摆它。 */
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    await sleep(420);
    const dwLean = await ev(`(function(){
      XZ.closeDrawer();
      XZ.permSet('lean', true);
      XZ.openDrawer();
      var b=document.querySelector('.drawer-item[data-k="feats"]');
      var grpOff = !document.querySelector('.dw-grp .drawer-item[data-k="divine"]');
      XZ.closeDrawer();
      XZ.permSet('lean', false);
      return { drawerHasFeats: !!b, grpOff: grpOff };
    })()`);
    await sleep(320);
    ok('侧边栏不再有「功能开关」行', dwLean && dwLean.drawerHasFeats === false, JSON.stringify(dwLean));
    ok('同一拍里「其他功能」那一格确实收起来了（反向）', dwLean && dwLean.grpOff === true);
    await ev(`XZ.go('settings')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#dvList .dv-row[data-k="feats"]')`).catch(() => false)) break;
      await sleep(120);
    }
    ok('设置页「这台设备」里有功能开关入口', await ev(`!!document.querySelector('#dvList .dv-grp[data-grp="dev"] .dv-row[data-k="feats"]')`));
    await ev(`document.querySelector('#dvList .dv-row[data-k="feats"]').click(); 1`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#ftAll')`).catch(() => false)) break;
      await sleep(120);
    }
    ok('从设置点功能开关落到 #/feats', (await ev(`location.hash.indexOf('#/feats') === 0 && !!document.querySelector('#ftAll')`)) === true, await ev(`location.hash`));
    await ev(`XZ.go('home'); 1`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#cxNavPop')`).catch(() => false)) { await sleep(200); break; }
      await sleep(120);
    }

    ok('抽字卡与商场出厂看得见', await ev(`(function(){
      var a=document.querySelector('#cxNavPop [data-navkey="cards"]'), b=document.querySelector('#cxNavPop [data-navkey="gift"]');
      return getComputedStyle(a).display!=='none' && getComputedStyle(b).display!=='none';
    })()`));

    /* ---- 进 #/feats ---- */
    await ev(`(function(){ location.hash='#/feats'; return 1; })()`);
    for (let i = 0; i < 60; i++) {
      const ready = await ev(`!!document.querySelector('#ftAll')`).catch(() => false);
      if (ready) break;
      await sleep(120);
    }
    const rows = await ev(`document.querySelectorAll('.ta-row[data-feat]').length`);
    ok('功能开关页二十三行', rows === 23, '实际 ' + rows);
    ok('四组（聊天底栏 / 联系人主页 / 侧边栏 / 这一位的工具）', (await ev(`document.querySelectorAll('[data-feat-grp]').length`)) === 4);
    ok('行尾都是开关（role=switch，全部按时 checked）', await ev(`(function(){
      var a=Array.from(document.querySelectorAll('[data-feat-toggle]'));
      return a.length===23 && a.every(function(b){return b.type==='checkbox' && b.getAttribute('role')==='switch' && b.checked;});
    })()`));
    ok('页脚写着「共 23 项 · 全部开启」且「全部开启」置灰', await ev(`(function(){
      var b=document.querySelector('#ftAll');
      return document.querySelector('#ftCount').textContent === '共 23 项 · 全部开启' && !!b && b.disabled;
    })()`));
    ok('页底只有去「监视 → 联系人权限」的入口，不再嵌按联系人名单', await ev(`!!document.querySelector('#ftGoPerm') && !document.querySelector('[data-feat-ppl]') && !document.querySelector('[data-ppl]')`));

    /* ---- 拨掉「抽字卡」开关：立即关闭 → 行原地变关闭态 ---- */
    await ev(`document.querySelector('[data-feat-toggle="cards"]').click(); 1`);
    await sleep(280);
    ok('拨开关后 core 里读作已关闭', (await ev(`XZ.featOn('cards')`)) === false);
    ok('html 上那枚属性变 0', (await ev(`document.documentElement.getAttribute('data-feat-cards')`)) === '0');
    ok('那一行原地变关闭态（不搬走）', await ev(`(function(){
      var r=document.querySelector('.ta-row[data-feat="cards"]');
      return !!r && r.getAttribute('data-feat-state')==='off' && r.classList.contains('is-off') && /已关闭/.test(r.textContent);
    })()`));
    ok('页脚报「已关闭 1 项 · 开启 22 项」', (await ev(`document.querySelector('#ftCount').textContent`)) === '已关闭 1 项 · 开启 22 项');
    ok('存档里落的是 false', (await ev(`XZ.data.settings.feats && XZ.data.settings.feats.cards`)) === false);
    /* 反向对照：只关一枚，别的照旧 */
    ok('只关一枚时其余二十二枚照旧开着', await ev(`(function(){
      return XZ.FEATS.filter(function(m){return m.id!=='cards';}).every(function(m){return XZ.featOn(m.id);});
    })()`));

    /* ---- 回聊天页：底栏那枚真藏起来、别的还在 ---- */
    await ev(`(function(){ location.hash='#/home'; return 1; })()`);
    for (let i = 0; i < 60; i++) {
      const ready = await ev(`!!document.querySelector('#cxNavPop')`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(120);
    }
    ok('聊天页：抽字卡那枚 display:none', (await ev(`(function(){
      var b=document.querySelector('#cxNavPop [data-navkey="cards"]');
      return !!b && getComputedStyle(b).display==='none';
    })()`)) === true);
    ok('反向：商场那枚还看得见', (await ev(`(function(){
      var b=document.querySelector('#cxNavPop [data-navkey="gift"]');
      return !!b && getComputedStyle(b).display!=='none';
    })()`)) === true);

    /* ---- 关「商场」：入口藏 + TA 那边也停 + 数据保留（开关不是销毁） ---- */
    ok('没收之前 TA 会自己挑礼物', (await ev(`XZ.permOn('giftAuto')`)) === true);
    await ev(`(function(){
      XZ.data.gifts = { c0: [{id:'g1', name:'一件礼物'}] };
      XZ.data.giftStock = { g_a: 2 };
      XZ.featSet('gift', false); return 1;
    })()`);
    await sleep(220);
    ok('关了商场：TA 不再自动送礼物', (await ev(`XZ.permOn('giftAuto')`)) === false);
    ok('回复设置里那行会置灰指路', (await ev(`XZ.featGateOf('giftAuto')`)) === 'gift');
    ok('关闭不清数据：礼物历史与库存原样保留', await ev(`(function(){
      return XZ.data.gifts && XZ.data.gifts.c0 && XZ.data.gifts.c0.length===1 && XZ.data.giftStock.g_a===2;
    })()`));
    ok('关闭后用户触发器也拦住（giftGuard 返回 false）', (await ev(`XZ.featGuard('gift')`)) === false);
    await ev(`(function(){ XZ.featSet('gift', true); return 1; })()`);
    await sleep(200);
    ok('开回来：TA 又照常，数据原样还在', await ev(`(function(){
      return XZ.permOn('giftAuto') && XZ.data.gifts.c0.length===1 && XZ.data.giftStock.g_a===2;
    })()`));

    /* ---- 联系人主页：页签跟着少 ---- */
    await ev(`(function(){ XZ.featSet('cards', false); XZ.featSet('gift', false); XZ.featSet('letter', false); XZ.featSet('takeout', false); return 1; })()`);
    await sleep(200);
    await ev(`(function(){ location.hash='#/profile?cid=' + encodeURIComponent(XZ.contactId()); return 1; })()`);
    for (let i = 0; i < 60; i++) {
      const ready = await ev(`!!document.querySelector('.pf-tabs') || !!document.querySelector('.pf-featempty')`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(120);
    }
    const tabKeys = await ev(`JSON.stringify(Array.from(document.querySelectorAll('.pf-tab')).map(function(b){return b.dataset.k;}))`);
    ok('联系人页只剩三枚页签（日程/状态/存款）', tabKeys === JSON.stringify(['sched', 'status', 'bank']), tabKeys);
    ok('默认停的第一枚是还开着的', (await ev(`(document.querySelector('.pf-tab.on')||{}).dataset ? document.querySelector('.pf-tab.on').dataset.k : ''`)) === 'sched');
    ok('收掉的那块没有硬塞回来', (await ev(`!document.querySelector('.pf-tab[data-k="gift"]')`)) === true);

    /* ---- 侧边栏与深链：功能卸载是真消失，不是只剩一行灰字（2026-12-08） ---- */
    const cardsBefore = await ev(`XZ.cardCount()`);
    await ev(`(function(){ XZ.data.cardSrc = { c0: { pub: true, own: true } }; XZ.featSet('lib', false); XZ.featSet('cardlib', false); XZ.featSet('divine', false); XZ.featSet('spirit', false); return 1; })()`);
    await sleep(160);
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    await sleep(420);
    const drawerGone = await ev(`(function(){
      var d = document.querySelector('.drawer');
      return {
        lib: !document.querySelector('.drawer-item[data-k="cards"]'),
        divine: !document.querySelector('.drawer-item[data-k="divine"]'),
        spirit: !document.querySelector('.dw-qbtn[data-k="spirit"]'),
        letter: !document.querySelector('.drawer-item[data-k="letter"]'),
        power: !document.querySelector('.drawer-item[data-k="power"]'),
        watch: !!document.querySelector('.drawer-item[data-k="watch"]')
      };
    })()`);
    ok('收字卡库（lib 与 cardlib 都收）：抽屉「字卡库」那行不摆', drawerGone && drawerGone.lib === true, JSON.stringify(drawerGone));
    ok('收占卜：抽屉「占卜」那行不摆', drawerGone && drawerGone.divine === true);
    ok('收精神体：抽屉顶部「TA 的精神体」钮不摆', drawerGone && drawerGone.spirit === true);
    ok('抽屉不再单列「这一位的权限」（反向），监视行还在', drawerGone && drawerGone.power === true && drawerGone.watch === true);
    await ev(`XZ.closeDrawer()`);
    /* 反向：只收一枚时合并后的「字卡库」行还得摆（另一册的门没堵死）。 */
    await ev(`(function(){ XZ.featSet('lib', false); XZ.featSet('cardlib', true); return 1; })()`);
    await sleep(140);
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    await sleep(260);
    ok('只收 lib（cardlib 开着）：合并行仍摆', await ev(`!!document.querySelector('.drawer-item[data-k="cards"]')`));
    await ev(`XZ.closeDrawer()`);
    await ev(`(function(){ XZ.featSet('lib', true); XZ.featSet('cardlib', false); return 1; })()`);
    await sleep(140);
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    await sleep(260);
    ok('只收 cardlib（lib 开着）：合并行仍摆', await ev(`!!document.querySelector('.drawer-item[data-k="cards"]')`));
    await ev(`XZ.closeDrawer()`);
    await ev(`(function(){ XZ.featSet('lib', false); XZ.featSet('cardlib', false); return 1; })()`);
    await sleep(140);
    /* 深链：收起后直接开 #/cards 必须被弹回聊天页，数据一张不少。 */
    await ev(`(function(){ location.hash='#/cards'; return 1; })()`);
    await sleep(900);
    ok('收字卡库后 #/cards 被弹回聊天页', (await ev(`location.hash.replace(/^#\\/?/,'').split('?')[0]`)) === 'home', await ev(`location.hash`));
    ok('关闭不清数据：字卡库取卡设置与张数原样保留', await ev(`(function(){
      return Object.keys(XZ.data.cardSrc||{}).length>0 && XZ.cardCount()===${JSON.stringify(cardsBefore)};
    })()`), cardsBefore + ' → ' + (await ev(`XZ.cardCount()`)));
    ok('字卡库关了：抽卡池与取卡都拿不到卡', await ev(`XZ.pool('main').length===0 && XZ.pick('main')===''`));
    await ev(`(function(){ XZ.featSet('lib', true); XZ.featSet('cardlib', true); XZ.featSet('divine', true); XZ.featSet('spirit', true); return 1; })()`);
    await sleep(160);

    /* ---- 通话设置与 MiniMax 语音（2026-12-15 合并一行）：两枚都收才藏，任一开着仍摆 ---- */
    await ev(`(function(){ XZ.featSet('callset', false); XZ.featSet('minimax', false); return 1; })()`);
    await sleep(160);
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    await sleep(280);
    ok('收通话设置与 MiniMax 语音（两枚都收）：抽屉合并行不摆', await ev(`!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    await ev(`XZ.closeDrawer()`);
    await ev(`(function(){ XZ.featSet('callset', false); XZ.featSet('minimax', true); return 1; })()`);
    await sleep(140);
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    await sleep(260);
    ok('只收 callset（minimax 开着）：合并行仍摆', await ev(`!!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    await ev(`XZ.closeDrawer()`);
    await ev(`XZ.openCallVoicePanel()`); await sleep(420);
    ok('只收 callset：合并面板只列 MiniMax 语音一枚页签并直接落它',
      await ev(`document.querySelectorAll('.ov .sheet-tabs [data-tk]').length === 1 && document.querySelector('.ov .sheet-tabs [data-tk]').dataset.tk === 'voice' && !!document.querySelector('.ov #mmKey')`));
    await ev(`XZ.closeSheet()`); await sleep(200);
    await ev(`(function(){ XZ.featSet('callset', true); XZ.featSet('minimax', false); return 1; })()`);
    await sleep(140);
    await ev(`(function(){ XZ.openDrawer(); return 1; })()`);
    await sleep(260);
    ok('只收 minimax（callset 开着）：合并行仍摆', await ev(`!!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    await ev(`XZ.closeDrawer()`);
    await ev(`XZ.openCallVoicePanel()`); await sleep(420);
    ok('只收 minimax：合并面板只列通话设置一枚页签并落在通话页',
      await ev(`document.querySelectorAll('.ov .sheet-tabs [data-tk]').length === 1 && document.querySelector('.ov .sheet-tabs [data-tk]').dataset.tk === 'call' && !!document.querySelector('.ov #ckScope')`));
    await ev(`XZ.closeSheet()`); await sleep(200);
    await ev(`(function(){ XZ.featSet('callset', true); XZ.featSet('minimax', true); return 1; })()`);
    await sleep(140);

    /* ---- 关闭：联系人没有使用权限 · 监视里不再出现（2026-12-19 关闭开关） ---- */
    await ev(`XZ.featsReset(); 1`);
    await sleep(150);
    const vcid = await ev(`XZ.contactId()`);
    await ev(`(function(){
      XZ.data.period = { cycles: [{ id: 'p1', start: '2026-01-01', end: '2026-01-05', note: 'x' }], cycleLen: 28, periodLen: 5 };
      XZ.data.spirit = { x: { name: '团子' } };
      XZ.featSet('sched', false, XZ.contactId());
      return 1;
    })()`);
    await ev(`(function(){
      XZ.featSet('sched', false);
      XZ.featSet('spirit', false);
      XZ.featSet('period', false);
      XZ.featSet('gift', false);
      return 1;
    })()`);
    await sleep(220);
    ok('设备关闭保留这位的按人例外（重开后可恢复）', await ev(`(function(){
      var o = XZ.data.settings.byCid[${JSON.stringify(vcid)}] || {};
      var f = o.feats || {};
      return Object.prototype.hasOwnProperty.call(f, 'sched');
    })()`));
    ok('已关闭功能不能再给某一位单独开权限', (await ev(`XZ.featSet('sched', true, ${JSON.stringify(vcid)})`)) === false);
    ok('关闭不清数据：经期记录与精神体数据都还在', await ev(`(function(){
      return XZ.data.period.cycles.length === 1 && Object.keys(XZ.data.spirit || {}).length === 1;
    })()`));
    await ev(`XZ.go('watch?tab=people')`);
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('[data-wtab-body="people"]') && !document.querySelector('[data-wtab-body="people"]').hidden`).catch(() => false)) break;
      await sleep(120);
    }
    const vrow = await ev(`(document.querySelector('[data-wperm="${vcid}"] small') || {}).textContent || ''`);
    ok('监视 → 联系人权限：能用计数只算装着的 3 枚（3/3）', /能用 3\/3/.test(vrow), vrow);
    await ev(`document.querySelector('[data-wperm="${vcid}"]').click(); 1`);
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('#wvpBody')`).catch(() => false)) break;
      await sleep(120);
    }
    ok('这一位权限页：「能用」只剩装着的按人功能，已卸载的不出现', await ev(`(function(){
      return !document.querySelector('input[data-pfeat="sched"]') &&
             !document.querySelector('input[data-pfeat="spirit"]') &&
             !!document.querySelector('input[data-pfeat="status"]');
    })()`));
    ok('这一位权限页：已卸载功能衍生的权限行也不出现（商场→自动送礼物）', await ev(`(function(){
      return !document.querySelector('[data-pprow="giftAuto"]') && !!document.querySelector('[data-pprow="asChat"]');
    })()`));
    ok('这一位权限页：设备共用 chips 不再列已卸载的商场', await ev(`(function(){
      var c = document.querySelector('.pp-chips');
      return !!c && c.textContent.indexOf('商场') < 0 && c.textContent.indexOf('抽字卡') >= 0;
    })()`));
    ok('这一位权限页顶部读数「能用 3/3」', await ev(`(function(){
      var el = document.querySelector('.pp-stats');
      return !!el && /3\\/3/.test(el.textContent);
    })()`), await ev(`(document.querySelector('.pp-stats')||{}).textContent||''`));
    await ev(`XZ.featsReset(); 1`);

    /* ---- 全部装回 ---- */
    await ev(`(function(){ location.hash='#/feats'; return 1; })()`);
    for (let i = 0; i < 60; i++) {
      const ready = await ev(`!!document.querySelector('#ftAll')`).catch(() => false);
      if (ready) break;
      await sleep(120);
    }
    await ev(`(function(){ document.querySelector('#ftAll').click(); return 1; })()`);
    await sleep(200);
    if (await ev(`!!document.querySelector('.confirm [data-r="1"]')`).catch(() => false)) {
      await ev(`document.querySelector('.confirm [data-r="1"]').click(); 1`);
    }
    await sleep(260);
    ok('「全部装回」回到二十三枚全开', await ev(`(function(){
      return XZ.featsOffCount()===0 && XZ.FEATS.every(function(m){return XZ.featOn(m.id);});
    })()`));
    ok('存档里的例外桶也清空了', (await ev(`XZ.data.settings.feats`)) === undefined || (await ev(`Object.keys(XZ.data.settings.feats||{}).length`)) === 0);

    console.log('\n[D] 异常');
    ok('零未捕获异常', errors.length === 0, errors.join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n========== ' + pass + ' / ' + (pass + fail) + ' ==========');
  if (fail) process.exitCode = 1;
})().catch((e) => { console.error('量具自己炸了：' + (e && e.stack || e)); process.exitCode = 1; });
