/* ===========================================================
   _smoke_lang.cjs — 语言（繁體显示层，2026-11-21）带反向对照
   跑法：node tools/_smoke_lang.cjs（自起 8798 server）

   量这些：
   1. 出厂简体：settings.lang 缺键＝'s'，屏上原样，XZ.lang.on() === false。
   2. 「这台设备」册里有「语言」一行（.dv-row[data-k="lang"]），点开是整页语言面板，
      两枚 chip（简体 / 繁體），出厂落在简体。
   3. 切繁體（XZ.lang.set('t')，就地转、不刷新）：
      html lang 保持 zh-CN（标点留左下角，不切 zh-Hant）、settings.lang='t'、on() === true。
   4. 抽屉/设备册/搜索框 placeholder 全转繁（字卡庫 / 語言 / 屏幕適配 / 搜一句話裡的字…）。
   5. 聊天正文转繁：气泡是「回覆設置在哪？夜間模式怎麼開？」，场景词不转（谷子仍是谷子）。
   6. 存档一字不动：XZ.chat / localStorage 里的消息仍是简体原文（反向对照的核心）。
   7. 动态插入也转：输入框打简体、点发送——新气泡是繁體，data 里新消息仍是简体；
      输入框自己的值不被转。
   8. 搜索归一化：繁体查询词「回覆」能搜到简体原文；XZ.lang.norm('回覆') === '回复'。
   9. 复制跟显示走：XZ.lang.conv('回复设置') === '回覆設置'。
  10. 【反向对照】切回简体（重载）：抽屉回「字卡库」、html lang='zh-CN'、data 原样。
  11. 老档走向：没有 settings.lang 的存档加载后不炸、按简体算。
  12. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8798;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lang-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const langJsSrc = fs.readFileSync(path.join(ROOT, 'js/lang.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
ok('源码：lang.js 不再把 <html lang> 写成 zh-Hant，英文档也不切 lang=en（标点居中根因）',
  !/document\.documentElement\.lang\s*=\s*['"]zh-Hant['"]/.test(langJsSrc) &&
  !/document\.documentElement\.lang\s*=\s*['"]en['"]/.test(langJsSrc) &&
  /document\.documentElement\.lang\s*=\s*['"]zh-CN['"]/.test(langJsSrc) &&
  /setAttribute\('data-lang', 'en'\)/.test(langJsSrc));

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
    const page = (list || []).find(t => t.type === 'page');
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

    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    /* 换档会 location.reload：等**新文档**里那个只可能在切换后成立的条件
       （旧的文档在 unload 前状态相反，不会提前满足）。
       ⚠ 不再要求 `.view.cx`（2026-12-03）：设置自 v153 起是**路由页** `#/settings`，
         从这里切语言，reload 之后落回的就是设置页——那一页没有 `.view.cx`，
         旧判据会把「已经好了」判成「没起来」（一跑必红，跟语言本身无关）。
         现在只认「新文档里 XZ 与 lang 都在」＋各自那条谓词。 */
    const waitReload = async (pred) => {
      for (let i = 0; i < 120; i++) {
        const ready = await ev(`(function(){ try { return typeof XZ === 'object' && !!XZ.lang && (${pred}); } catch (e) { return false; } })()`).catch(() => false);
        if (ready) { await sleep(450); return; }
        await sleep(150);
      }
      throw new Error('重载后页面没起来（' + pred + '）');
    };
    /* 简→繁 2026-12-03 起**就地转**，不换文档：只等状态到位（别等 .view.cx，
       语言面板还开在设置页上）。 */
    const waitLang = async (pred) => {
      for (let i = 0; i < 120; i++) {
        const ready = await ev(`(function(){ try { return typeof XZ === 'object' && !!XZ.lang && (${pred}); } catch (e) { return false; } })()`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('切档后状态没到位（' + pred + '）');
    };

    console.log('\n=== 语言（繁體显示层）===');

    /* -- 干净存档：一位、一条带转换点的我方消息 -- */
    await nav();
    await ev(`(function(){
      var raw = {};
      raw.ver = 30;
      raw.contacts = [{ id:'c0', name:'宝宝', sign:'', avatar:'' }];
      raw.activeChat = 'c0';
      raw.chats = { c0: { id:'c0', msgs: [
        { id:'m1', from:'me', text:'回复设置在哪？夜间模式怎么开？谷子', t: Date.now(), date: new Date().toDateString() }
      ] } };
      /* 一张正文正好是「名称」的卡：英文档里「名称」是工具栏的键（→ Name），
         正文必须被内容闸挡住（_smoke_lang 12b 段的反向对照就靠这一张）。 */
      raw.groups = [{ id:'g1', name:'日常', scope:'public', category:'主字卡', cards:[
        { id:'k1', cat:'主字卡', text:'名称' },
        { id:'k2', cat:'主字卡', text:'早呀' }
      ] }];
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();

    /* 1. 出厂简体 */
    ok('出厂：settings.lang 缺键按简体算', (await ev(`XZ.lang.get()`)) === 's');
    ok('出厂：XZ.lang.on() === false', (await ev(`XZ.lang.on()`)) === false);
    ok('出厂：conv 原样返回', (await ev(`XZ.lang.conv('回复设置')`)) === '回复设置');
    ok('出厂：html lang === zh-CN', (await ev(`document.documentElement.lang`)) === 'zh-CN');

    /* 2. 设备册 → 语言面板 */
    await ev(`XZ.openDevicePanel()`); await sleep(320);
    ok('「这台设备」册里有「语言」一行', await ev(`!!document.querySelector('.dv-row[data-k="lang"]')`));
    const langSub = await ev(`(document.querySelector('.dv-row[data-k="lang"] small') || {}).textContent || ''`);
    ok('语言行副标题写「界面文字 · 简体 / 繁體」', String(langSub).indexOf('界面文字') >= 0, JSON.stringify(langSub));
    await ev(`document.querySelector('.dv-row[data-k="lang"]').click()`); await sleep(350);
    const chips = await ev(`[...document.querySelectorAll('#stLang [data-lang]')].map(b => b.dataset.lang + ':' + b.classList.contains('on'))`);
    ok('语言面板整页壳：三枚 chip（简/繁/英）', Array.isArray(chips) && chips.length === 3, JSON.stringify(chips));
    ok('英文 chip 在（2026-12-07 用户口径「切换语言我还想做英文」）',
      Array.isArray(chips) && chips[2] === 'en:false', JSON.stringify(chips));
    ok('出厂落在「简体中文」', Array.isArray(chips) && chips[0] === 's:true', JSON.stringify(chips));
    ok('面板是整页壳（.sheet-full）', await ev(`!!document.querySelector('.sheet-full #stLang')`));
    await ev(`XZ.closeSheet()`); await sleep(200);

    /* 3. 切繁體（真路径：点 chip → set → 就地转，不刷新） */
    await ev(`XZ.openDevicePanel()`); await sleep(280);
    await ev(`document.querySelector('.dv-row[data-k="lang"]').click()`); await sleep(320);
    await ev(`document.querySelector('#stLang [data-lang="t"]').click()`);
    await waitLang('XZ.lang.on() === true');
    ok('就地切完 panel 的 chip 跟着亮（不刷新）',
      (await ev(`(document.querySelector('#stLang [data-lang="t"]') || {}).className`)) === 'on');
    ok('切繁體后 html lang 仍为 zh-CN（2026-12-19：不切 zh-Hant，免得系统 TC 字体把标点居中）', (await ev(`document.documentElement.lang`)) === 'zh-CN');
    ok('settings.lang === t 存下来了', (await ev(`XZ.lang.get()`)) === 't');
    ok('XZ.lang.on() === true', (await ev(`XZ.lang.on()`)) === true);

    /* 4. 抽屉 / 设备册 / placeholder 全转繁 */
    /* 观察器是微任务批处理：点开/注入之后要等它跑完再读（同一次 eval 里同步读是旧字）。 */
    await ev(`XZ.openDrawer()`); await sleep(220);
    const drawerTxt = await ev(`document.querySelector('.drawer').textContent`);
    ok('抽屉文案转繁（字卡庫 / 聯繫人）', String(drawerTxt).indexOf('字卡庫') >= 0 && String(drawerTxt).indexOf('聯繫人') >= 0, String(drawerTxt).slice(0, 60));
    ok('抽屉里简体写法已不在（反向对照）', String(drawerTxt).indexOf('字卡库') < 0, String(drawerTxt).slice(0, 60));
    await ev(`XZ.closeDrawer()`); await sleep(150);
    await ev(`XZ.openDevicePanel()`); await sleep(320);
    const dvTxt = await ev(`document.querySelector('.dv-list').textContent`);
    /* 「安裝到桌面」那行 2026-11-22 已按用户口径撤掉（浏览器菜单本来就能装），
       量具跟着改：这一册只认留下的十行，反向对照那行确实不在。
       2026-12-03 又搬走三行（屏幕適配／底欄按鈕／開屏圖片 → 美化設置的「屏幕」页签）：
       所以这条转繁只认「語言」与「這臺設備」两组里还在的那几行，
       屏幕適配改到**反向对照**里守（这一册里不该再有它）。 */
    ok('设备册文案转繁（語言 / 這臺設備）',
      String(dvTxt).indexOf('語言') >= 0 && String(dvTxt).indexOf('這臺設備') >= 0,
      String(dvTxt).slice(0, 80));
    ok('屏幕適配已搬去美化設置，设备册里不再有它（反向对照）',
      String(dvTxt).indexOf('屏幕適配') < 0 && String(dvTxt).indexOf('屏幕适配') < 0,
      String(dvTxt).slice(0, 80));
    ok('设备册没有已撤的安裝到桌面行（反向对照）',
      String(dvTxt).indexOf('安裝到桌面') < 0, String(dvTxt).slice(0, 80));
    await ev(`XZ.closeSheet()`); await sleep(150);
    /* v153：设置是**路由页**了（#/settings），不是弹层——验气泡前先回聊天页。 */
    await ev(`XZ.go('home')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#chatScroll .msg-bubble')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(300);

    /* 5. 聊天正文转繁（场景词「谷子」不转） */
    const bubble = await ev(`document.querySelector('#chatScroll .msg-bubble').textContent`);
    ok('气泡正文转繁', bubble === '回覆設置在哪？夜間模式怎麼開？谷子', JSON.stringify(bubble));

    /* 6. 存档一字不动 */
    ok('data 里仍是简体原文', (await ev(`XZ.chat('c0').msgs[0].text`)) === '回复设置在哪？夜间模式怎么开？谷子');
    ok('localStorage 里仍是简体原文',
      (await ev(`JSON.parse(localStorage.getItem('xuzika-v1')).chats.c0.msgs[0].text`)) === '回复设置在哪？夜间模式怎么开？谷子');

    /* 7. 动态插入也转：输入简体并发送 */
    await ev(`(function(){ var i=document.querySelector('#cxInput'); i.value='明天几点到'; return i.value; })()`);
    await ev(`document.querySelector('#cxSend').click()`); await sleep(600);
    /* TA 可能已经回了一条（列表末位是空气泡/新气泡），按「集合里有没有」判，别钉末位。 */
    const bubbles = await ev(`[...document.querySelectorAll('#chatScroll .msg-bubble')].map(b => b.textContent)`);
    ok('新消息气泡是繁體（观察器接住动态插入）',
      bubbles.indexOf('明天幾點到') >= 0 && bubbles.indexOf('明天几点到') < 0, JSON.stringify(bubbles).slice(0, 160));
    ok('新消息在 data 里仍是简体',
      (await ev(`XZ.chat('c0').msgs[XZ.chat('c0').msgs.length-1].text`)) === '明天几点到');
    ok('输入框自己的值不被转（清空/不回写）', (await ev(`document.querySelector('#cxInput').value`)) === '');

    /* 8. 搜索归一化 */
    ok('norm：回覆 → 回复', (await ev(`XZ.lang.norm('回覆')`)) === '回复');
    await ev(`XZ.openChatSearch('c0', '回覆')`); await sleep(450);
    const hitN = await ev(`document.querySelectorAll('.cs-row[data-mid]').length`);
    ok('繁体查询词能搜到简体原文', hitN > 0, 'rows=' + hitN);
    ok('搜索框 placeholder 转繁（属性观察）',
      (await ev(`(document.querySelector('#csQ') || {}).placeholder`)) === '搜一句話裡的字…',
      JSON.stringify(await ev(`(document.querySelector('#csQ') || {}).placeholder`)));
    await ev(`XZ.closeSheet()`); await sleep(200);

    ok('match：繁体查询命中简体原文', await ev(`XZ.lang.match('回复设置在哪？','回覆設置在哪？')`) === true);
    const nativeNotice = await ev(`(function(){
      var old = XZ.native;
      XZ.native = { available:true, permCache:function(){return 'granted';}, notify:function(o){ window.__langNative = o; } };
      XZ.notify.bg({ title:'回复设置', body:'夜间模式怎么开', cid:'c0', src:'chat' });
      XZ.native = old;
      return window.__langNative;
    })()`);
    ok('APK 原生通知标题转繁（带【聊天】前缀）', nativeNotice && nativeNotice.title === '【聊天】回覆設置', JSON.stringify(nativeNotice));
    ok('APK 原生通知正文转繁', nativeNotice && nativeNotice.body === '夜間模式怎麼開', JSON.stringify(nativeNotice));

    await ev(`(function(){
      XZ.letters().push({ id:'lt-lang', cid:'c0', from:'ta', text:'回复设置在哪？', t:Date.now(), read:false });
      XZ.touch(); XZ.go('letter'); return true;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('#ltQ')`)) break;
      await sleep(100);
    }
    await ev(`(function(){ var q=document.querySelector('#ltQ'); q.value='回覆設置在哪？'; q.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await sleep(350);
    const letterHit = await ev(`(function(){ var rows=[].slice.call(document.querySelectorAll('.mail-row')); return {n:rows.length,txt:rows.map(function(r){return r.textContent;}).join('|')}; })()`);
    ok('信箱繁体搜索命中简体信件', letterHit.n > 0 && letterHit.txt.indexOf('回覆設置在哪？') >= 0, JSON.stringify(letterHit).slice(0, 160));
    await ev(`XZ.go('home')`); await sleep(400);

    /* 9. 复制跟显示走 */
    ok('conv：回复设置 → 回覆設置', (await ev(`XZ.lang.conv('回复设置')`)) === '回覆設置');

    /* 10. 反向对照：切回简体 */
    await ev(`XZ.lang.set('s')`);
    await waitReload('XZ.lang.on() === false');
    ok('【反向对照】切回简体后 html lang === zh-CN', (await ev(`document.documentElement.lang`)) === 'zh-CN');
    ok('【反向对照】简体档 match 不再做繁简归一', await ev(`XZ.lang.match('回复设置','回覆設定')`) === false);
    await ev(`XZ.openDrawer()`); await sleep(220);
    ok('【反向对照】抽屉回到「字卡库」',
      (await ev(`document.querySelector('.drawer').textContent`)).indexOf('字卡库') >= 0);
    await ev(`XZ.closeDrawer()`); await sleep(100);
    ok('【反向对照】气泡回到简体',
      (await ev(`document.querySelector('#chatScroll .msg-bubble').textContent`)) === '回复设置在哪？夜间模式怎么开？谷子');
    ok('来回切档后 data 依旧原样',
      (await ev(`JSON.parse(localStorage.getItem('xuzika-v1')).chats.c0.msgs[0].text`)) === '回复设置在哪？夜间模式怎么开？谷子');

    /* 11. 老档没有 settings.lang */
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      delete raw.settings.lang;
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    ok('老档（无 settings.lang）加载后不炸、按简体算',
      (await ev(`XZ.lang.get()`)) === 's' && (await ev(`document.querySelector('#chatScroll .msg-bubble').textContent`)) === '回复设置在哪？夜间模式怎么开？谷子');

    /* 12. 英文外壳档（2026-12-07）——
       只翻壳：抽屉/设备册/页面标题/字卡库页头；聊天与字卡内容一个字都不许动。 */
    ok('英文档词表本身：整串「设置」→ Settings', (await ev(`XZ.lang.conv('设置')`)) === '设置'); /* 还没切，先证明简体档不动 */
    await ev(`XZ.lang.set('en')`);
    await waitReload(`XZ.lang.get() === 'en'`);
    ok('切 English 后 lang 仍是 zh-CN、data-lang === en（标点不被系统英/繁字形居中）',
      (await ev(`document.documentElement.lang`)) === 'zh-CN' &&
      (await ev(`document.documentElement.getAttribute('data-lang')`)) === 'en');
    ok('XZ.lang.en() === true 且 on() === false',
      (await ev(`XZ.lang.en()`)) === true && (await ev(`XZ.lang.on()`)) === false);
    ok('英文档：conv 整串换（设置 → Settings）', (await ev(`XZ.lang.conv('设置')`)) === 'Settings');
    ok('英文档：句子不翻（内容闸）', (await ev(`XZ.lang.conv('我把设置调好了')`)) === '我把设置调好了');
    await ev(`XZ.openDrawer()`); await sleep(320);
    const enDrawer = await ev(`document.querySelector('.drawer').textContent`);
    ok('抽屉转英文（Card library / Letters）',
      String(enDrawer).indexOf('Card library') >= 0 && String(enDrawer).indexOf('Letters') >= 0,
      String(enDrawer).slice(0, 80));
    /* ⚠ 判到**行本身**，别整张抽屉找「字卡库」：抽屉里还有一处空态说明
       「字卡库空着，点这里去添几句」（内容，不在词表里，照旧留在中文）。 */
    const enCardsRow = await ev(`(document.querySelector('.drawer-item[data-k="cards"] .dl') || {}).textContent || ''`);
    const enLetterRow = await ev(`(document.querySelector('.drawer-item[data-k="letter"] .dl') || {}).textContent || ''`);
    ok('抽屉里「字卡库」那一行换成 Card library（反向对照行名）',
      String(enCardsRow).indexOf('Card library') === 0 && String(enCardsRow).indexOf('字卡库') < 0, JSON.stringify(enCardsRow));
    ok('抽屉里「信箱」那一行换成 Letters（反向对照行名）',
      String(enLetterRow).indexOf('Letters') === 0 && String(enLetterRow).indexOf('信箱') < 0, JSON.stringify(enLetterRow));
    await ev(`XZ.closeDrawer()`); await sleep(150);
    await ev(`XZ.go('home')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#chatScroll .msg-bubble')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(300);
    ok('英文档：聊天正文一个字不动（内容不翻）',
      (await ev(`document.querySelector('#chatScroll .msg-bubble').textContent`)) === '回复设置在哪？夜间模式怎么开？谷子');
    ok('英文档：data 依旧简体原文',
      (await ev(`XZ.chat('c0').msgs[0].text`)) === '回复设置在哪？夜间模式怎么开？谷子');
    await ev(`XZ.openDevicePanel()`); await sleep(340);
    const enDv = await ev(`document.querySelector('.dv-list').textContent`);
    ok('设备册转英文（Language / This device）',
      String(enDv).indexOf('Language') >= 0 && String(enDv).indexOf('This device') >= 0, String(enDv).slice(0, 80));
    await ev(`XZ.closeSheet()`); await sleep(150);
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#libBook')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(320);
    /* 字卡库头部去重（2026-12-07）：眉标（#libEyebrow，曾写死 CARDS）整条撤了，
       书名只写名字，张数/组数只在三本册子上报一次。 */
    const enBook = await ev(`(document.querySelector('#libBook') || {}).textContent || ''`);
    const enTabsTxt = await ev(`(document.querySelector('#libTabs') || {}).textContent || ''`);
    ok('英文档：书名只写名字（Public，不再复读张数）', /^Public$/.test(String(enBook)), JSON.stringify(enBook));
    /* 三层版 v552（2026-12-27）：三本书签收成单行「名＋N 张」（组数改放 title），英文档报 N cards。 */
    ok('英文档：页签里仍报读数（N cards，全英文）',
      /cards/.test(String(enTabsTxt)) && !/[\u4e00-\u9fa5]/.test(String(enTabsTxt)), JSON.stringify(enTabsTxt).slice(0, 80));
    ok('字卡库头部不再有眉标（#libEyebrow 已撤）',
      (await ev(`!document.querySelector('#libEyebrow')`)) === true);

    /* 12b. 字卡库工具栏与分类胶囊（2026-12-08）：这类短标签进词表；
        但**卡片正文与组名不进**——下面用一张正文写着「名称」的卡做反向对照。 */
    /* 三层版 v552（2026-12-27）：排序收进 ⋯ 菜单——「列表排序」那行的按钮报当前排序（英文档 Default），
       点开小面板三选一（Default|Name|Cards）全英文。 */
    await ev(`document.querySelector('.lib-bar [data-act="more"]').click(); 1`);
    await sleep(400);
    const sortRowTxt = await ev(`(function(){
      var b = document.querySelector('[data-a="sort"]');
      return b ? b.textContent.trim() : '';
    })()`);
    ok('⋮ 菜单「列表排序」当前项转英文（Default）', sortRowTxt === 'Default', JSON.stringify(sortRowTxt));
    await ev(`document.querySelector('[data-a="sort"]').click(); 1`);
    await sleep(400);
    const sortTxt = await ev(`[].slice.call(document.querySelectorAll('#libSortPick [data-lsort]')).map(function(b){return b.textContent;}).join('|')`);
    ok('排序小面板转英文（Default|Name|Cards）', sortTxt === 'Default|Name|Cards', JSON.stringify(sortTxt));
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);
    ok('「＋ 新建分组」转英文',
      (await ev(`(document.querySelector('#libNew')||{}).textContent||''`)).indexOf('New group') === 0,
      JSON.stringify(await ev(`(document.querySelector('#libNew')||{}).textContent||''`)));
    const catTxt = await ev(`[...document.querySelectorAll('#libCats button')].map(b=>b.textContent.trim()).join('|')`);
    ok('分类胶囊整排转英文（不含 emoji 那一枚）',
      /Stickers/.test(String(catTxt)) && /Voice/.test(String(catTxt)) && /Main/.test(String(catTxt)), JSON.stringify(catTxt));
    /* 打开第一组，读卡片正文：正文是内容，一个字都不许被「名称/图片」这类词换掉 */
    await ev(`(function(){ var r=document.querySelector('.lib-brow'); if(r) r.click(); })()`);
    for (let i = 0; i < 50; i++) {
      if (await ev(`!!document.querySelector('.lib-card .tx')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(350);
    const cardTxts = await ev(`[...document.querySelectorAll('.lib-card .tx')].map(x=>x.textContent)`);
    ok('卡片正文不翻（正文写着「名称」也原样）',
      Array.isArray(cardTxts) && cardTxts.indexOf('名称') >= 0, JSON.stringify(cardTxts));
    ok('卡片正文里的普通句子原样（早呀）',
      Array.isArray(cardTxts) && cardTxts.indexOf('早呀') >= 0, JSON.stringify(cardTxts));

    /* 12c. 占卜页（2026-12-09）：设置那几行与牌副名是壳，牌名/牌意仍是内容 */
    await ev(`XZ.go('divine')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#dvSetup')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(320);
    const dvLb = await ev(`[...document.querySelectorAll('.dv-setup .dv-lb')].map(x=>x.textContent.trim()).join('|')`);
    ok('占卜设置行转英文（Deck / Who draws / Cards）',
      dvLb === 'Deck|Who draws|Cards', JSON.stringify(dvLb));
    const dvDecks = await ev(`[...document.querySelectorAll('#dvDecks button')].map(x=>x.textContent.trim()).join('|')`);
    ok('牌副名转英文（Tarot / Lenormand）', dvDecks === 'Tarot|Lenormand', JSON.stringify(dvDecks));
    ok('问句提示转英文（placeholder）',
      /^What do you want to ask/.test(String(await ev(`(document.querySelector('#dvAsk')||{}).placeholder||''`))),
      String(await ev(`(document.querySelector('#dvAsk')||{}).placeholder||''`)));
    ok('占卜主按钮与牌副副标也跟着翻（Start draw / 78 cards）',
      (await ev(`(document.querySelector('#dvStart')||{}).textContent||''`)) === 'Start draw' &&
      /78 cards/.test(await ev(`(document.querySelector('#dvDecks .dv-deck-opt small')||{}).textContent||''`)));

    /* 13. 反向对照：切回简体，壳回到中文、书名回到「公用字卡」 */
    await ev(`XZ.lang.set('s')`);
    await waitReload(`XZ.lang.get() === 's'`);
    ok('【反向对照】切回简体后 html lang === zh-CN', (await ev(`document.documentElement.lang`)) === 'zh-CN');
    await ev(`XZ.openDrawer()`); await sleep(220);
    ok('【反向对照】抽屉回到「字卡库」',
      (await ev(`document.querySelector('.drawer').textContent`)).indexOf('字卡库') >= 0);
    await ev(`XZ.closeDrawer()`); await sleep(120);
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#libBook')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(300);
    const zhBook = await ev(`(document.querySelector('#libBook') || {}).textContent || ''`);
    ok('【反向对照】简体档书名回到「公用字卡」且不带读数', /^公用字卡$/.test(String(zhBook)), JSON.stringify(zhBook));

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
