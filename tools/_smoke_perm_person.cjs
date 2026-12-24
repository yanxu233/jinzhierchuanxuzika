/* ===========================================================
   _smoke_perm_person.cjs — 功能开关真收起 + 「这一位的权限」（2026-12-08）
   跑法：node tools/_smoke_perm_person.cjs（自起临时端口；XZ_SERVE=dist 量产物）

   用户口径：
   1. 「侧边栏的【功能开关】和【监视】功能联系人的权限没有结合啊，看不懂联系人
      到底有什么权限」→ 每位一页：TA 能做什么 / 能看见什么 / 能用哪些功能；
   2. 「我是想要真的可以关闭使用隐藏功能卸载不需要的功能的功能」→ 侧边栏行、
      这一位工具、底栏与主页页签都能整枚收起；深链也进不去；数据一张不删。

   守这些事：
     A. 源码：FEATS 23 枚与 per 标记 / featOn 双参 / featSet 写 byCid / FEAT_ROUTE /
        抽屉过滤 / VIEWS 两个地址 / 权限页三段钩子 / CSS v421；
     B. 按人：只对 A 收日程 → A 主页无日程、B 仍有；全局仍然是开着的；
     C. 权限页：三段在一个地址里；打开 asChat 只写 A；五格范围只写 A；
     D. 真收起：收占卜/字卡库 → 抽屉行不摆、#/divine 与 #/cards 被弹回聊天页、
        数据一张不删；
     E. 零未捕获异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-permperson-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('nf'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  console.log('=== 功能开关真收起 + 这一位的权限（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const watch = fs.readFileSync(path.join(ROOT, 'js/watch.js'), 'utf8');
  const profile = fs.readFileSync(path.join(ROOT, 'js/view-profile.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

  const nFeat = (core.match(/\{ id: '[a-z]+',\s+g: '(?:chat|tab|drawer|tool)'/g) || []).length;
  ok('FEATS 23 枚', nFeat === 23, '实际 ' + nFeat);
  ok('per 标记只给日程/状态/信件/存款/精神体', /id: 'sched',[\s\S]{0,120}per: true/.test(core) &&
    /id: 'spirit',[\s\S]{0,120}per: true/.test(core));
  ok('featOn 认 cid', /XZ\.featOn = function \(id, cid\)/.test(core));
  ok('featSet 认 cid 并写 byCid.feats', /XZ\.featSet = function \(id, on, cid\)/.test(core) && /byCid\[cid\]/.test(core));
  ok('深链表：spirit→spirit；cards 走 lib/cardlib 双闸', /spirit: 'spirit'/.test(core) && /raw === 'cards'/.test(app) && /XZ\.featOn\('lib'\) \|\| XZ\.featOn\('cardlib'\)/.test(app));
  ok('permOn 的闸带 cid', /XZ\.featOn\(gate, cid\)/.test(core));
  ok('抽屉有 DRAWER_FEAT 与过滤', /var DRAWER_FEAT = \{/.test(app) && /drawerFeatOn\(m\.k\)/.test(app));
  ok('抽屉不再单列「这一位的权限」，监视页带联系人权限页签', !/k: 'power'/.test(app) && /data-wtab="people"[^>]*>联系人权限/.test(watch) && /data-wperm=/.test(watch));
  ok('功能开关页只留入口、不再嵌按联系人名单', /id="ftGoPerm"/.test(app) && !/data-ppl=/.test(app) && !/data-feat-ppl/.test(app));
  ok('VIEWS 两个地址都挂着', /'watch\/contact': 'ViewWatchPerson'/.test(app) && /perm: 'ViewPermPerson'/.test(app));
  ok('同一页两个名字（不复制实现）', /XZ\.ViewPermPerson = XZ\.ViewWatchPerson/.test(watch));
  ok('权限页三段与两组权限', /data-pseg-body="act"/.test(watch) && /data-pseg-body="see"/.test(watch) && /data-pseg-body="use"/.test(watch) && /PERM_GROUPS/.test(watch));
  ok('权限页按人写 permSet / featSet', /XZ\.permSet\(inp\.getAttribute\('data-pperm'\), inp\.checked, cid\)/.test(watch) && /XZ\.featSet\(inp\.getAttribute\('data-pfeat'\), inp\.checked, cid\)/.test(watch));
  ok('权限页有翻字卡动画卡：开关/概率/冷却/打开按钮', /id="wvpCardAnim"/.test(watch) && /id="wvpCardAuto"/.test(watch) &&
    /id="wvpCardPct"/.test(watch) && /id="wvpCardCool"/.test(watch) && /id="wvpCardPlay"/.test(watch) &&
    /XZ\.cxCardSearchPreview/.test(watch) && /cardSearchAutoOn/.test(watch) && /cardSearchPct/.test(watch));
  ok('主页页签按 cid 过滤', /XZ\.featOn\(t\.k, cid\)/.test(profile));
  ok('CSS v421 藏抽屉行', /data-feat-divine="0"\] \.drawer-item\[data-k="divine"\]/.test(css));
  ok('CSS v421 藏一起解压里的精神体', /data-feat-spirit="0"\] \[data-toy="spirit"\]/.test(css));

  /* ---------- 起服务与浏览器 ---------- */
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'],
    { stdio: 'ignore', env: Object.assign({}, process.env, { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(160);
      }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev("typeof XZ==='object'&&typeof XZ.contactId==='function'&&!!document.querySelector('.view.cx')").catch(() => false)) break;
      await sleep(200);
    }
    await sleep(500);

    /* ---------- B. 按人：只对 A 收日程 ---------- */
    console.log('\n[B] 按人收起');
    const ids = await ev(`(function(){var a=XZ.contactId();var b=XZ.addContact({name:'乙'}).id;XZ.switchContact(a);return {a:a,b:b};})()`);
    await ev(`XZ.featSet('sched', false, ${JSON.stringify(ids.a)}); XZ.touch();`);
    ok('A 的日程收着', (await ev(`XZ.featOn('sched', ${JSON.stringify(ids.a)})`)) === false);
    ok('B 的日程仍开着', (await ev(`XZ.featOn('sched', ${JSON.stringify(ids.b)})`)) === true);
    ok('整台设备仍装着日程（反向）', (await ev(`XZ.featOn('sched')`)) === true);
    ok('例外落在 A 的 byCid.feats', (await ev(`XZ.data.settings.byCid[${JSON.stringify(ids.a)}].feats.sched`)) === false);

    await ev(`XZ.switchContact(${JSON.stringify(ids.a)}); location.hash='#/profile?cid=' + encodeURIComponent(${JSON.stringify(ids.a)}); 1`);
    await until(`!!document.querySelector('.pf-tabs') || !!document.querySelector('.pf-featempty')`, 5000);
    ok('A 的主页没有日程页签', (await ev(`!document.querySelector('.pf-tab[data-k="sched"]')`)) === true);
    ok('A 的主页仍有状态页签（反向）', (await ev(`!!document.querySelector('.pf-tab[data-k="status"]')`)) === true);
    await ev(`XZ.switchContact(${JSON.stringify(ids.b)}); location.hash='#/profile?cid=' + encodeURIComponent(${JSON.stringify(ids.b)}); 1`);
    await until(`!!document.querySelector('.pf-tabs') || !!document.querySelector('.pf-featempty')`, 5000);
    ok('B 的主页仍有日程页签', (await ev(`!!document.querySelector('.pf-tab[data-k="sched"]')`)) === true);

    /* ---------- C. 这一位的权限（归在 监视 → 联系人权限） ---------- */
    console.log('\n[C] 监视 → 联系人权限');
    await ev(`XZ.switchContact(${JSON.stringify(ids.a)}); XZ.go('watch'); 1`);
    await until(`!!document.querySelector('.wv-tabs') && !!document.querySelector('[data-wtab-body="people"]')`, 6000);
    ok('监视页有「联系人权限」页签（共七枚，含 TA 的日记与提醒）', (await ev(`document.querySelectorAll('[data-wtab]').length`)) === 7 &&
      /联系人权限/.test(await ev(`(document.querySelector('[data-wtab="people"]')||{}).textContent||''`)));
    await ev(`document.querySelector('[data-wtab="people"]').click()`);
    await sleep(240);
    ok('切到联系人权限页签，列出单聊联系人', (await ev(`!document.querySelector('[data-wtab-body="people"]').hidden`)) === true &&
      (await ev(`!!document.querySelector('[data-wperm="${ids.a}"]') && !!document.querySelector('[data-wperm="${ids.b}"]')`)) === true);
    ok('每位读出能做/能看见/能用', /能做 \d+ 项 · 能看见 .+ · 能用 \d+\/\d+/.test(await ev(`(document.querySelector('[data-wperm="${ids.a}"]')||{}).textContent||''`)));
    ok('深链 #/watch?tab=people 直接落这页签', await (async function () {
      await ev(`location.hash='#/watch?tab=people'; 1`);
      await until(`!!document.querySelector('.wv-tabs') && !document.querySelector('[data-wtab-body="people"]').hidden`, 5000);
      return await ev(`!document.querySelector('[data-wtab-body="people"]').hidden`);
    })());
    await ev(`document.querySelector('[data-wperm="${ids.a}"]').click()`);
    await until(`location.hash.indexOf('#/perm?cid=') === 0 && !!document.querySelector('#wvpOn') && !!document.querySelector('#wvpSegs')`, 6000);
    ok('点一位进他的权限页（仍在监视下）', (await ev(`location.hash`)).indexOf('#/perm?cid=' + encodeURIComponent(ids.a)) === 0, await ev(`location.hash`));
    ok('页面标题写成「名字 · 权限」', /· 权限$/.test(await ev(`(document.querySelector('.tb-title')||{}).textContent||''`)), await ev(`(document.querySelector('.tb-title')||{}).textContent||''`));
    const segN = await ev(`document.querySelectorAll('#wvpBody .pg-seg').length`);
    ok('三段齐（能做/能看见/能用）', segN === 3, '实际 ' + segN);
    ok('能做段里有 TA 行为开关', (await ev(`document.querySelectorAll('input[data-pperm]').length`)) >= 20);
    ok('能看见段有五格范围 + 监视开关', (await ev(`document.querySelectorAll('[data-wvps]').length`)) === 5 && (await ev(`!!document.querySelector('#wvpOn')`)) === true);
    ok('能用段里有按人功能开关', (await ev(`!!document.querySelector('[data-pfeat="sched"]') && !!document.querySelector('[data-pfeat="spirit"]')`)) === true);
    ok('A 的日程在「能用」里是关着的', (await ev(`document.querySelector('input[data-pfeat="sched"]').checked`)) === false);

    /* 改 asChat：只落 A */
    await ev(`(function(){var i=document.querySelector('input[data-pperm="asChat"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('关掉 A 的「TA 主动开口」', (await ev(`XZ.permOn('asChat', ${JSON.stringify(ids.a)})`)) === false);
    ok('B 的「TA 主动开口」不受影响', (await ev(`XZ.permOn('asChat', ${JSON.stringify(ids.b)})`)) === true);
    ok('写进 A 的 asChat.on', (await ev(`XZ.settingsOf(${JSON.stringify(ids.a)}).asChat.on`)) === false);

    /* 五格范围：只落 A */
    await ev(`(function(){var i=document.querySelector('[data-wvps="cross"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('A 的跨会话关掉', (await ev(`XZ.watchScopeOf(${JSON.stringify(ids.a)}).cross`)) === false);
    ok('B 的跨会话仍开着', (await ev(`XZ.watchScopeOf(${JSON.stringify(ids.b)}).cross`)) === true);

    /* 按人功能：在页里开回日程 */
    await ev(`(function(){var i=document.querySelector('input[data-pfeat="sched"]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('在权限页把 A 的日程开回来', (await ev(`XZ.featOn('sched', ${JSON.stringify(ids.a)})`)) === true);

    /* ---------- C2. 权限页里的翻字卡动画（2026-12-24） ---------- */
    console.log('\n[C2] 权限页里的翻字卡动画');
    const animCard = await ev(`({card:!!document.querySelector('#wvpCardAnim'), play:!!document.querySelector('#wvpCardPlay'), auto:!!document.querySelector('#wvpCardAuto'), pct:!!document.querySelector('#wvpCardPct'), cool:!!document.querySelector('#wvpCardCool')})`);
    ok('能做段有翻字卡动画卡（开关/概率/冷却/打开按钮）', animCard.card && animCard.play && animCard.auto && animCard.pct && animCard.cool, JSON.stringify(animCard));
    await ev(`(function(){var i=document.querySelector('#wvpCardPct'); i.value='40'; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('改自动翻开概率写进这一位', (await ev(`XZ.settingsOf(${JSON.stringify(ids.a)}).cardSearchPct`)) === 40);
    ok('另一位概率不受影响（反向）', (await ev(`!(XZ.data.settings.byCid[${JSON.stringify(ids.b)}] && XZ.data.settings.byCid[${JSON.stringify(ids.b)}].cardSearchPct != null)`)) === true);
    await ev(`(function(){var i=document.querySelector('#wvpCardCool'); i.value='9999'; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('冷却越界夹到 1440 分', (await ev(`XZ.settingsOf(${JSON.stringify(ids.a)}).cardSearchCoolMin`)) === 1440);
    await ev(`(function(){var i=document.querySelector('#wvpCardCool'); i.value='5'; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('冷却改回 5 分', (await ev(`XZ.settingsOf(${JSON.stringify(ids.a)}).cardSearchCoolMin`)) === 5);
    await ev(`(function(){var i=document.querySelector('#wvpCardAuto'); i.checked=false; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('权限页可以关掉 TA 自己翻字卡', (await ev(`XZ.settingsOf(${JSON.stringify(ids.a)}).cardSearchAutoOn`)) === false);
    ok('关掉后卡片提示只保留手动点开', /只保留你手动点开/.test(await ev(`(document.querySelector('#wvpCardAnim')||{}).textContent||''`)));
    await ev(`(function(){var i=document.querySelector('#wvpCardAuto'); i.checked=true; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(260);
    ok('再打开写回这一位', (await ev(`XZ.settingsOf(${JSON.stringify(ids.a)}).cardSearchAutoOn`)) === true);
    await ev(`document.querySelector('#wvpCardPlay').click()`);
    const playedOk = await until(`XZ.view==='chuanxun' && !!XZ.cxCardSearchProbe && XZ.cxCardSearchProbe().open`, 5000);
    const played = await ev(`({view:XZ.view, cid:XZ.contactId(), open:!!(XZ.cxCardSearchProbe && XZ.cxCardSearchProbe().open)})`);
    ok('点打开翻字卡动画回聊天页并按这一位打开', playedOk && played.view === 'chuanxun' && played.cid === ids.a && played.open, JSON.stringify(played));
    ok('手动打开不落自动提示', (await ev(`XZ.chat(${JSON.stringify(ids.a)}).msgs.filter(function(m){return m && m.from==='system' && m.cardSearch;}).length`)) === 0);
    await ev(`XZ.cxCardSearchClose(true)`);
    await ev(`XZ.go('perm?cid=' + encodeURIComponent(${JSON.stringify(ids.a)}))`);
    await until(`!!document.querySelector('#wvpCardAnim') && !!document.querySelector('[data-ppall="0"]')`, 6000);

    /* 全部关 / 全部开 */
    await ev(`document.querySelector('[data-ppall="0"]').click()`);
    await sleep(320);
    ok('「全部关」把 A 的 TA 行为都关了', (await ev(`XZ.PERMS.filter(function(p){return p.group!=='entry'&&XZ.permOn(p.id, ${JSON.stringify(ids.a)});}).length`)) === 0);
    ok('B 的 TA 行为不受影响（反向）', (await ev(`XZ.permOn('asChat', ${JSON.stringify(ids.b)})`)) === true);
    await ev(`document.querySelector('[data-ppall="1"]').click()`);
    await sleep(320);
    ok('「全部开」回来（装饰权除外）', (await ev(`XZ.permOn('asChat', ${JSON.stringify(ids.a)})`)) === true && (await ev(`XZ.permOn('deco', ${JSON.stringify(ids.a)})`)) === false);

    /* 功能开关页的入口：切到 监视 → 联系人权限 */
    await ev(`XZ.go('feats')`);
    await until(`!!document.querySelector('#ftGoPerm')`, 6000);
    await ev(`document.querySelector('#ftGoPerm').click()`);
    await until(`location.hash.indexOf('#/watch?tab=people') === 0 && !!document.querySelector('[data-wtab-body="people"]') && !document.querySelector('[data-wtab-body="people"]').hidden`, 6000);
    ok('功能开关页的入口切到「监视 → 联系人权限」', (await ev(`location.hash.indexOf('#/watch?tab=people') === 0`)) === true && (await ev(`!document.querySelector('[data-wtab-body="people"]').hidden`)) === true, await ev(`location.hash`));

    /* ---------- D. 真收起 ---------- */
    console.log('\n[D] 真收起');
    await ev(`XZ.go('home')`);
    await until(`!!document.querySelector('.view.cx')`, 6000);
    await ev(`XZ.switchContact(${JSON.stringify(ids.a)}); 1`);
    await sleep(260);
    const cardsBefore = await ev(`XZ.cardCount()`);
    await ev(`(function(){ XZ.featSet('lib', false); XZ.featSet('cardlib', false); XZ.featSet('divine', false); XZ.touch(); })()`);
    await sleep(200);
    await ev(`XZ.openDrawer()`);
    await sleep(420);
    const gone = await ev(`(function(){
      return {
        lib: !document.querySelector('.drawer-item[data-k="cards"]'),
        divine: !document.querySelector('.drawer-item[data-k="divine"]'),
        letter: !!document.querySelector('.drawer-item[data-k="letter"]'),
        power: !document.querySelector('.drawer-item[data-k="power"]'),
        watch: !!document.querySelector('.drawer-item[data-k="watch"]')
      };
    })()`);
    ok('收字卡库（lib 与 cardlib 都收）：抽屉行不摆', gone && gone.lib === true, JSON.stringify(gone));
    ok('收占卜：抽屉行不摆', gone && gone.divine === true);
    ok('抽屉不再单列「这一位的权限」（反向），监视行还在', gone && gone.power === true && gone.watch === true);
    await ev(`XZ.closeDrawer()`);
    await ev(`location.hash='#/divine'; 1`);
    await sleep(900);
    ok('#/divine 被弹回聊天页', (await ev(`location.hash.replace(/^#\\/?/,'').split('?')[0]`)) === 'home', await ev(`location.hash`));
    await ev(`location.hash='#/cards'; 1`);
    await sleep(900);
    ok('#/cards 被弹回聊天页', (await ev(`location.hash.replace(/^#\\/?/,'').split('?')[0]`)) === 'home', await ev(`location.hash`));
    ok('关闭不清数据：字卡库张数原样保留（开关不是销毁）', (await ev(`XZ.cardCount()`)) === cardsBefore, cardsBefore + ' → ' + (await ev(`XZ.cardCount()`)));
    ok('关闭后字卡池与取卡都停（用户/TA 都拿不到）', await ev(`XZ.pool('main').length===0 && XZ.pick('main')==='' && XZ.poolAt(${JSON.stringify(ids.a)}).length===0`));
    await ev(`(function(){ XZ.featSet('lib', true); XZ.featSet('cardlib', true); XZ.featSet('divine', true); XZ.touch(); })()`);

    console.log('\n[E] 异常');
    ok('零未捕获异常', errors.length === 0, errors.join(' | '));

    console.log('\n合计：' + pass + ' 过 / ' + fail + ' 败');
    if (fail) process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }
})();
