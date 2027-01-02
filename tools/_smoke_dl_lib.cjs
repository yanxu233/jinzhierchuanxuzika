/* ===========================================================
   _smoke_dl_lib.cjs — 日程字卡库（带反向对照）
   跑法：node tools/_smoke_dl_lib.cjs（自起 8774 server）

   2026-11-18 用户报「其他功能里缺少日程字卡库」，同日删掉联系人页
   日程面板里那枚「给日常字卡添几句」，并定名「日程」不写「日常」。
   2026-11-20 用户再报：缺 mochi 那样的系统预设/自行添加 tag，
   也缺公用/专属 tag——面板重排成三层标签：
     分类（在哪里／在做什么／想对你说）
     来源（系统预设／我的添加）
     归属（公用／专属；系统预设固定公用）
   自添卡改成「书 × 三类 × 分组」，老档 dlCustom 自动搬进专属「常用」。

   量这些：
   1. 抽屉入口、整页壳、三层标签在位；系统预设只读且标「公用／系统」。
   2. 我的添加落专属/公用两本书，按组收；建组/改名/删组/删卡都通。
   3. 系统预设＋公用＋专属合并抽取；公用对每位联系人都抽得到。
   4. 硬隔离：日程卡不进 XZ.pool('main')、不算 cardCount。
   5. 「换一条」换掉当前日程并落历史；刷新后两本书与分组都在。
   6. 联系人页日程面板（2026-11-20 晚：一天一条清单）：「今天」节标题＋#dlHist 的
      .dl-item 一条一条；#dlAddBtn 不存在、正文没有「日常」二字。
   7. 老档 data.dlCustom 迁进专属「常用」组，旧桶摘掉。
   8. 反向对照：
      a) 把日程句注进主池 → 「不进 pool」断言必须翻红；
      b) 往日程面板塞回一枚 #dlAddBtn → 「按钮不存在」断言必须翻红。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8774;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dl-lib-' + Date.now());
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
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(160);
    };
    const addLines = async (text) => {
      const got = await ev(`(function(){
        var t = document.querySelector('#dlNew'); if (!t) return false;
        t.value = ${JSON.stringify(text)};
        t.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#dlbAdd').click();
        return true;
      })()`);
      if (!got) throw new Error('找不到日程添加框');
      await sleep(200);
    };
    const searchFor = async (text) => {
      await ev(`(function(){
        var row = document.querySelector('#dlSearchRow');
        if (row && row.hidden) {
          var b = document.querySelector('#dlSearchBtn');
          if (b) b.click();
        }
        return true;
      })()`);
      await sleep(160);
      await ev(`(function(){
        var i = document.querySelector('#dlSearch'); if (!i) return false;
        i.value = ${JSON.stringify(text)};
        i.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`);
      await sleep(200);
    };
    const searchClear = async () => {
      await ev(`(function(){
        var b = document.querySelector('#dlSearchCancel');
        if (b) b.click();
        return true;
      })()`);
      await sleep(180);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    /* 联系人页：⚠ 冷启动一律落回聊天页（app.js boot 里 2026-11-20 定的口径：
       重新进来先看聊天），所以**不能**拿 #/profile 当入口深链——那样只会停在聊天
       （实测 hash 被 replaceState 抹平，等多久都不会长出 .pfpage）。
       照用户的路子走：先落聊天，再点开这一位（XZ.openProfile）。 */
    const navProfile = async () => {
      await nav('#/home');
      const got = await ev(`(function(){
        if (!window.XZ || !XZ.openProfile) return false;
        XZ.openProfile();
        return true;
      })()`);
      if (!got) throw new Error('XZ.openProfile 不在');
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('.pfpage')`)) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('联系人页导航超时');
    };

    console.log('\n=== 日程字卡库 ===');
    await nav();

    /* -- 1. 入口、整页壳、三层标签 -- */
    ok('新档没有老平铺桶，dlLib 已立起来',
      await ev(`XZ.data.dlCustom === undefined && !!XZ.data.dlLib && XZ.data.dlLib.v === 1`));
    await ev(`XZ.openDrawer()`);
    await sleep(250);
    ok('抽屉里只剩一行「字卡库」（日程与状态已并入，旧两行不再各摆）',
      await ev(`(function(){
        var b = document.querySelector('.drawer-item[data-k="cards"]');
        return !!b && b.textContent.indexOf('字卡库') >= 0 &&
          !document.querySelector('.drawer-item[data-k="cardlib"]') &&
          !document.querySelector('.drawer-item[data-k="dllib"]') &&
          !document.querySelector('.drawer-item[data-k="statuslib"]');
      })()`));
    await click('.drawer-item[data-k="cards"]');
    await sleep(420);
    ok('点开落到字卡库页（#/cards），顶部四页签「聊天字卡 | 日程 | 状态 | 小玩意」，默认聊天字卡',
      await ev(`(function(){
        var t = document.querySelector('#libUsePage');
        return !!document.querySelector('.view.lib') && !!t &&
          t.querySelectorAll('[data-u]').length === 4 &&
          t.querySelector('[data-u="chat"]').classList.contains('on') &&
          !t.querySelector('[data-u="dl"]').classList.contains('on') &&
          !t.querySelector('[data-u="st"]').classList.contains('on') &&
          !t.querySelector('[data-u="toy"]').classList.contains('on');
      })()`));
    ok('字卡库页底「使用说明」默认折叠；点开可见全文，再点收起',
      await ev(`(function(){
        var d = document.querySelector('.lib-help');
        if (!d) return false;
        var closed = !d.open, txt = d.querySelector('.lib-hint').textContent;
        d.querySelector('summary').click();
        var opened = d.open && d.querySelector('.lib-hint').offsetHeight > 0;
        d.querySelector('summary').click();
        return closed && txt.indexOf('跟着抽屉走') >= 0 && opened && !d.open;
      })()`));
    await click('#libUsePage [data-u="dl"]');
    await sleep(320);
    ok('点「日程」是整页壳（.sheet-full），不是半截抽屉',
      await ev(`!!document.querySelector('.ov .sheet-full')`));
    ok('页眉标题统一写「字卡库」（与字卡库页同一顶栏，不再重复「日程」）',
      await ev(`(document.querySelector('.ov.lib-sheet .sheet-hd b') || {}).textContent === '字卡库'`));
    ok('四页签切换不重播入场动画（ov-quiet；否则整页一动＝屏幕抖动）',
      await ev(`(function(){
        var ov=document.querySelector('.ov'), s=document.querySelector('.sheet-full');
        return !!ov && ov.classList.contains('ov-quiet') && ov.classList.contains('lib-sheet') &&
          !!s && getComputedStyle(s).animationName === 'none';
      })()`));
    ok('四页签纵向位置对齐：字卡库页与面板里的页签按钮顶部相差 ≤1px',
      await ev(`(function(){
        var a=document.querySelector('#libUsePage [data-u="chat"]').getBoundingClientRect().top;
        var b=document.querySelector('#libUse [data-u="dl"]').getBoundingClientRect().top;
        return Math.abs(a-b) <= 1;
      })()`));
    ok('页内顶部有「用途」三格（聊天字卡／日程／状态），默认落日程',
      await ev(`(function(){
        var a = Array.from(document.querySelectorAll('#libUse [data-u]'));
        return a.length === 4 &&
          !!document.querySelector('#libUse [data-u="dl"].on') &&
          !document.querySelector('#libUse [data-u="chat"].on') &&
          !document.querySelector('#libUse [data-u="st"].on') &&
          !document.querySelector('#libUse [data-u="toy"].on') &&
          !!document.querySelector('#dlKinds');
      })()`));
    ok('面板顶部「说明」默认折叠，点开可见全文（首屏让给此刻卡）',
      await ev(`(function(){
        var d = document.querySelector('.dlc-leadbox');
        if (!d) return false;
        var closed = !d.open, txt = d.querySelector('.dlc-lead').textContent;
        d.querySelector('summary').click();
        var opened = d.open && d.querySelector('.dlc-lead').offsetHeight > 0;
        d.querySelector('summary').click();
        return closed && txt.indexOf('不会进聊天回话池') >= 0 && opened && !d.open;
      })()`));
    ok('「取卡来源」默认收成一行摘要（不带两行开关）；点开展开两行、再点收起',
      await ev(`(function(){
        var box = document.querySelector('#dlDrawerBox');
        if (!box) return false;
        var sum = box.querySelector('[data-srcsum]'), rows = box.querySelector('.dlc-srcrows');
        if (!sum || !rows) return false;
        var closed = rows.hidden && sum.getAttribute('aria-expanded') === 'false';
        sum.click();
        var box2 = document.querySelector('#dlDrawerBox');
        var sum2 = box2.querySelector('[data-srcsum]'), rows2 = box2.querySelector('.dlc-srcrows');
        var opened = !rows2.hidden && sum2.getAttribute('aria-expanded') === 'true' &&
          box2.querySelectorAll('[data-d]').length === 2;
        sum2.click();
        var box3 = document.querySelector('#dlDrawerBox');
        var sum3 = box3.querySelector('[data-srcsum]'), rows3 = box3.querySelector('.dlc-srcrows');
        return closed && opened && rows3.hidden && sum3.getAttribute('aria-expanded') === 'false';
      })()`));
    /* 同一个入口里切过去再切回来：两册的面板与存档都还在原位 */
    await click('#libUse [data-u="st"]');
    await sleep(320);
    ok('切「状态」：页眉与正文换成状态册（仍不重播动画、页签位置不动）',
      await ev(`(function(){
        var s = document.querySelector('.ov .sheet-full');
        var t = (s || {}).textContent || '';
        return t.indexOf('字卡库') >= 0 && !!document.querySelector('#stgSrc') && !document.querySelector('#dlKinds') &&
          getComputedStyle(s).animationName === 'none' &&
          document.querySelector('.ov').classList.contains('ov-quiet');
      })()`));
    await click('#libUse [data-u="dl"]');
    await sleep(320);
    ok('切回「日程」：分类页签与面板原样回来',
      await ev(`!!document.querySelector('#dlKinds') && !document.querySelector('#stgSrc')`));
    /* 从面板点「聊天字卡」回字卡库页（2026-12-15 三页签往返） */
    await click('#libUse [data-u="chat"]');
    await sleep(480);
    ok('点「聊天字卡」：面板收起，回到字卡库页且聊天字卡选中',
      await ev(`!document.querySelector('.ov .sheet-full') && !!document.querySelector('.view.lib') &&
        !!document.querySelector('#libUsePage [data-u="chat"].on')`));
    await ev(`XZ.openDlLib()`);
    await sleep(400);
    const tabs = await ev(`(function(){
      var g = function(sel){ return Array.from(document.querySelectorAll(sel)).map(function(b){ return b.textContent.trim(); }); };
      return {
        kinds: g('#dlKinds button'),
        srcs: g('#dlSrc button'),
        books: g('#dlBooksRow button'),
        onKind: (document.querySelector('#dlKinds button.on') || {}).getAttribute && document.querySelector('#dlKinds button.on').getAttribute('data-k'),
        onSrc: (document.querySelector('#dlSrc button.on') || {}).getAttribute && document.querySelector('#dlSrc button.on').getAttribute('data-s'),
        onBook: (document.querySelector('#dlBooksRow button.on') || {}).getAttribute && document.querySelector('#dlBooksRow button.on').getAttribute('data-b')
      };
    })()`);
    ok('三层标签在位：分类 4（含图片）／来源 2／归属 2',
      tabs.kinds.length === 4 && tabs.srcs.length === 2 && tabs.books.length === 2 &&
      tabs.kinds.join('|').indexOf('在哪里') >= 0 && tabs.kinds.join('|').indexOf('在做什么') >= 0 &&
      tabs.kinds.join('|').indexOf('想对你说') >= 0 && tabs.kinds.join('|').indexOf('图片') >= 0 &&
      tabs.srcs.join('|').indexOf('系统预设') >= 0 && tabs.srcs.join('|').indexOf('我的添加') >= 0 &&
      tabs.books.join('|').indexOf('公用') >= 0 && tabs.books.join('|').indexOf('专属') >= 0,
      JSON.stringify(tabs));
    ok('默认落「系统预设 · 公用」',
      tabs.onKind === 'place' && tabs.onSrc === 'sys' && tabs.onBook === 'pub');
    ok('分类页签带可用张数（＝三路合并池）',
      await ev(`(function(){
        var a = Array.from(document.querySelectorAll('#dlKinds button'));
        return a.length === 4 && a.every(function(b){
          var n = Number((b.querySelector('i') || {}).textContent);
          return n === XZ.dlPoolOf(b.getAttribute('data-k'), 'c0').length;
        });
      })()`));
    ok('面板文案写「日程」，全页没有「日常」二字',
      await ev(`(function(){
        var t = document.querySelector('.ov .sheet-full').textContent;
        return t.indexOf('日程') >= 0 && t.indexOf('日常') < 0;
      })()`));

    /* -- 2. 系统预设只读，逐句开关＋总闸 -- */
    ok('系统预设按当前分类整册摊开，每句都有圆点开关',
      await ev(`(function(){
        var rows = document.querySelectorAll('#dlPane .dlc-prow');
        return rows.length === XZ.DL_DEF.place.length &&
          rows[0].textContent.indexOf(XZ.DL_DEF.place[0]) >= 0 &&
          !!document.querySelector('#dlKindAll');
      })()`));
    await click('#dlPane .dlc-prow');
    ok('逐句开关关掉后落 dlPreset.off，再开回来就摘掉',
      await ev(`(function(){
        var card = XZ.DL_DEF.place[0];
        var off1 = (XZ.dlPreset().off.place || []).indexOf(card) >= 0;
        document.querySelector('#dlPane .dlc-prow').click();
        var off2 = (XZ.dlPreset().off.place || []).indexOf(card) < 0;
        return off1 && off2;
      })()`));
    await ev(`XZ.dlPresetSet(false)`);
    ok('总闸关掉后 dlGen 不再抽系统预设',
      await ev(`(function(){
        if (XZ.dlPreset().use !== false) return false;
        var def = XZ.DL_DEF.place;
        for (var i = 0; i < 500; i++) {
          if (def.indexOf(XZ.dlGen('c0', null).place) >= 0) return false;
        }
        return true;
      })()`));
    await ev(`XZ.dlPresetSet(true)`);

    /* -- 2b. 本类全关/全开 ＋ 空池提示 ＋ 换一条拦截（2027-01-02：缺一类不拦，三类全空才拦） -- */
    const placeTotal = await ev(`XZ.DL_DEF.place.length`);
    await click('#dlKindAll');
    const oneOff = await ev(`(function(){
      var b = document.querySelector('#dlKindAll');
      var n0 = XZ.dlLogOf('c0').length;
      document.querySelector('#dlbRoll').click();
      var cur = XZ.dlOf('c0');
      return {
        off: (XZ.dlPreset().off.place || []).length,
        pool: XZ.dlPoolOf('place','c0').length,
        warn: !document.querySelector('#dlWarn').hidden,
        on: b ? b.classList.contains('on') : null,
        kindCount: Number((document.querySelector('#dlKinds [data-k="place"] i') || {}).textContent),
        grew: XZ.dlLogOf('c0').length === n0 + 1,
        noPlace: !cur.place,
        hasOther: !!(cur.action || cur.msg || cur.whole)
      };
    })()`);
    ok('本类全关：这一类全关、分类张数归 0；缺这一类不拦，「换一条」照抽其他类',
      oneOff.off === placeTotal && oneOff.pool === 0 && oneOff.kindCount === 0 &&
      oneOff.on === false && !oneOff.warn && oneOff.grew && oneOff.noPlace && oneOff.hasOther,
      JSON.stringify(oneOff));
    await click('#dlKinds [data-k="action"]');
    await click('#dlKindAll');
    await click('#dlKinds [data-k="msg"]');
    await click('#dlKindAll');
    const allOff = await ev(`(function(){
      return {
        warn: !document.querySelector('#dlWarn').hidden,
        warnText: document.querySelector('#dlWarn').textContent
      };
    })()`);
    ok('三类全关：空池提示才露面',
      allOff.warn && allOff.warnText.indexOf('现在抽不出日程') >= 0, JSON.stringify(allOff));
    const rollGuard = await ev(`(function(){
      var n0 = XZ.dlLogOf('c0').length;
      document.querySelector('#dlbRoll').click();
      return { same: XZ.dlLogOf('c0').length === n0, n0: n0 };
    })()`);
    ok('三类空池时「换一条」不生成空日程', rollGuard.same === true, JSON.stringify(rollGuard));
    await click('#dlKinds [data-k="place"]');
    await click('#dlKindAll');
    ok('本类全开：池子、张数、提示和总闸都回来',
      await ev(`XZ.dlPoolOf('place','c0').length === XZ.DL_DEF.place.length &&
        Number((document.querySelector('#dlKinds [data-k="place"] i') || {}).textContent) === XZ.DL_DEF.place.length &&
        document.querySelector('#dlWarn').hidden &&
        document.querySelector('#dlKindAll').classList.contains('on')`));

    /* -- 2c. 空池提示里的两枚动作真的能点 -- */
    await click('#dlKindAll');
    const warnBtns = await ev(`(function(){
      var el = document.querySelector('#dlWarn');
      return { n: el.querySelectorAll('.dl-warn-acts button').length,
        add: !!el.querySelector('[data-w="add"]'), preset: !!el.querySelector('[data-w="preset"]') };
    })()`);
    ok('空池提示带两枚可点动作', warnBtns.n === 2 && warnBtns.add && warnBtns.preset, JSON.stringify(warnBtns));
    await click('#dlWarn [data-w="add"]');
    await sleep(200);
    const addFocus = await ev(`(function(){
      var s = document.querySelector('#dlSrc button.on');
      var b = document.querySelector('#dlBooksRow button.on');
      return { src: s && s.getAttribute('data-s'), book: b && b.getAttribute('data-b'),
        active: document.activeElement ? document.activeElement.id : '' };
    })()`);
    ok('「去添一句」切到我的添加·专属并聚焦输入框',
      addFocus.src === 'mine' && addFocus.book === 'own' && addFocus.active === 'dlNew',
      JSON.stringify(addFocus));
    await click('#dlWarn [data-w="preset"]');
    await sleep(200);
    ok('「把预设打开」恢复池子并收起提示',
      await ev(`XZ.dlPoolOf('place','c0').length === XZ.DL_DEF.place.length &&
        document.querySelector('#dlWarn').hidden`));
    await click('#dlSrc [data-s="sys"]');

    await click('#dlKinds [data-k="action"]');
    ok('切分类后系统预设换成「在做什么」',
      await ev(`(function(){
        var rows = document.querySelectorAll('#dlPane .dlc-prow');
        return rows.length === XZ.DL_DEF.action.length &&
          rows[0].textContent.indexOf(XZ.DL_DEF.action[0]) >= 0;
      })()`));
    await click('#dlKinds [data-k="place"]');

    /* -- 3. 我的添加：默认专属书 -- */
    await click('#dlSrc [data-s="mine"]');
    ok('切「我的添加」默认落专属书，分组区与添加框在位',
      await ev(`(function(){
        var on = document.querySelector('#dlBooksRow button.on');
        return !!on && on.getAttribute('data-b') === 'own' &&
          !!document.querySelector('#dlGroups') && !!document.querySelector('#dlNew') &&
          !!document.querySelector('#dlbAdd');
      })()`));

    /* -- 4. 专属 place 添两句（同批去重、自动建「常用」组） -- */
    await addLines('在验收小屋里\n在验收小屋里\n在另一间小屋');
    ok('专属 place 两句落账，同批重复只收一次',
      await ev(`(function(){
        var arr = XZ.dlCustom('c0','place');
        return arr.filter(function(s){ return s === '在验收小屋里'; }).length === 1 &&
          arr.indexOf('在另一间小屋') >= 0;
      })()`));
    ok('自动建「常用」组，chips 当场列出',
      await ev(`(function(){
        var g = XZ.dlGroups('own','place','c0')[0];
        return !!g && g.name === '常用' && g.cards.length === 2 &&
          document.querySelectorAll('#dlPane .dlc-erow').length === 2;
      })()`));
    ok('自添卡把当前这本的分类张数一起抬上去',
      await ev(`(function(){
        var n = Number((document.querySelector('#dlKinds [data-k="place"] i') || {}).textContent);
        return n === 2 && n === XZ.dlCards('own','place','c0').length;
      })()`));

    /* -- 5. 三类各自落账 -- */
    await click('#dlKinds [data-k="action"]');
    await addLines('在跑量具脚本');
    await click('#dlKinds [data-k="msg"]');
    await addLines('脚本跑完就来看你');
    ok('三类各有自己的专属账',
      await ev(`XZ.dlCustom('c0','action').indexOf('在跑量具脚本') >= 0 &&
        XZ.dlCustom('c0','msg').indexOf('脚本跑完就来看你') >= 0`));

    /* -- 6. 合并抽取 -- */
    const seen = await ev(`(function(){
      var hit = { place: false, action: false, msg: false };
      for (var i = 0; i < 800 && !(hit.place && hit.action && hit.msg); i++) {
        var g = XZ.dlGen('c0', null);
        if (g.place === '在验收小屋里') hit.place = true;
        if (g.action === '在跑量具脚本') hit.action = true;
        if (g.msg === '脚本跑完就来看你') hit.msg = true;
      }
      return hit;
    })()`);
    ok('系统预设＋专属合并抽取，三类都能抽到',
      seen.place && seen.action && seen.msg, JSON.stringify(seen));

    /* -- 6b. 搜卡：系统预设与我的添加各搜一次，点结果跳组并闪一下 -- */
    await click('#dlKinds [data-k="place"]');
    await click('#dlSrc [data-s="sys"]');
    await searchFor('在窗边晒到太阳');
    const sysSearch = await ev(`(function(){
      var rows = document.querySelectorAll('#dlResults .dlc-rrow');
      return { paneHidden: document.querySelector('#dlPane').hidden,
        n: rows.length,
        tag: rows[0] ? rows[0].querySelector('.dlc-rtag').textContent : '',
        mark: rows[0] ? !!rows[0].querySelector('mark.lib-hit') : false,
        input: document.querySelector('#dlSearch').value };
    })()`);
    ok('搜卡：系统预设命中，命中字标出、带「系统」标签',
      sysSearch.paneHidden && sysSearch.n === 1 && sysSearch.tag.indexOf('系统') >= 0 &&
      sysSearch.mark && sysSearch.input === '在窗边晒到太阳', JSON.stringify(sysSearch));
    await click('#dlResults .dlc-rrow');
    await sleep(120);
    const sysJump = await ev(`(function(){
      var s = document.querySelector('#dlSrc button.on');
      return { src: s && s.getAttribute('data-s'),
        pane: !document.querySelector('#dlPane').hidden,
        results: document.querySelector('#dlResults').hidden,
        input: document.querySelector('#dlSearch').value,
        flash: !!document.querySelector('#dlPane .lib-flash') };
    })()`);
    ok('点系统结果回到系统预设并闪一下',
      sysJump.src === 'sys' && sysJump.pane && sysJump.results && sysJump.input === '' && sysJump.flash,
      JSON.stringify(sysJump));

    await click('#dlSrc [data-s="mine"]');
    await click('#dlBooksRow [data-b="own"]');
    await searchFor('在另一间');
    const mineSearch = await ev(`(function(){
      var rows = document.querySelectorAll('#dlResults .dlc-rrow');
      return { n: rows.length,
        tag: rows[0] ? rows[0].querySelector('.dlc-rtag').textContent : '',
        mark: rows[0] ? !!rows[0].querySelector('mark.lib-hit') : false };
    })()`);
    ok('搜卡：我的添加命中，带「专属 · 组名」标签',
      mineSearch.n === 1 && mineSearch.tag.indexOf('专属') >= 0 &&
      mineSearch.tag.indexOf('常用') >= 0 && mineSearch.mark, JSON.stringify(mineSearch));
    await click('#dlResults .dlc-rrow');
    await sleep(120);
    const mineJump = await ev(`(function(){
      var s = document.querySelector('#dlSrc button.on');
      var g = document.querySelector('#dlGroups .dlc-gchip.on');
      return { src: s && s.getAttribute('data-s'),
        group: g ? g.textContent : '',
        pane: !document.querySelector('#dlPane').hidden,
        flash: !!document.querySelector('#dlPane .dlc-erow.lib-flash') };
    })()`);
    ok('点我的添加结果跳到那一组并闪一下',
      mineJump.src === 'mine' && mineJump.group.indexOf('常用') >= 0 &&
      mineJump.pane && mineJump.flash, JSON.stringify(mineJump));

    await searchFor('zzz这句不存在');
    ok('搜不到有话，不把正常面板弄丢',
      await ev(`(function(){
        var e = document.querySelector('#dlResults .dlc-sempty');
        return !!e && e.textContent.indexOf('没有找到') >= 0 &&
          document.querySelector('#dlPane').hidden;
      })()`));
    await searchClear();
    ok('取消搜索回到正常面板',
      await ev(`!document.querySelector('#dlPane').hidden && document.querySelector('#dlResults').hidden`));

    /* -- 7. 公用书 -- */
    await click('#dlKinds [data-k="place"]');
    await click('#dlBooksRow [data-b="pub"]');
    ok('切到公用书：独立分组、空态指路',
      await ev(`(function(){
        var on = document.querySelector('#dlBooksRow button.on');
        return !!on && on.getAttribute('data-b') === 'pub' &&
          XZ.dlGroups('pub','place','c0').length === 0 &&
          !document.querySelector('#dlPane .dlc-erow');
      })()`));
    await addLines('在任何联系人的地方');
    ok('公用卡落 pub 书',
      await ev(`XZ.dlCards('pub','place','c0').indexOf('在任何联系人的地方') >= 0`));
    const pubSeen = await ev(`(function(){
      var a = false, b = false;
      for (var i = 0; i < 1500 && !(a && b); i++) {
        if (XZ.dlGen('c0', null).place === '在任何联系人的地方') a = true;
        if (XZ.dlGen('cX', null).place === '在任何联系人的地方') b = true;
      }
      return { c0: a, cX: b };
    })()`);
    ok('公用卡对每位联系人都抽得到（c0 与 cX 都抽到）',
      pubSeen.c0 && pubSeen.cX, JSON.stringify(pubSeen));

    /* -- 8. 建组 / 改名 / 添卡 / 删组 -- */
    await click('#dlBooksRow [data-b="own"]');
    await click('#dlNewGrp');
    await ev(`(function(){
      var n = document.querySelector('#dlGroupName');
      if (!n) return false;
      n.value = '验收组';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(220);
    ok('新建分组并改名',
      await ev(`XZ.dlGroups('own','place','c0').some(function(g){ return g.name === '验收组'; })`));
    await addLines('在验收组里');
    ok('新组里添的卡落在这一组',
      await ev(`(function(){
        var g = XZ.dlGroups('own','place','c0').filter(function(x){ return x.name === '验收组'; })[0];
        return !!g && g.cards.indexOf('在验收组里') >= 0;
      })()`));
    await click('#dlGroupDel');
    await click('.confirm [data-r="1"]');
    await sleep(200);
    ok('删组连卡一起走',
      await ev(`!XZ.dlGroups('own','place','c0').some(function(g){ return g.name === '验收组'; }) &&
        XZ.dlCustom('c0','place').indexOf('在验收组里') < 0`));

    /* -- 8b. 点开改一句（手机端不另挂小按钮） -- */
    await click('#dlNewGrp');
    await ev(`(function(){
      var n = document.querySelector('#dlGroupName');
      if (!n) return false;
      n.value = '改字验收';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(200);
    await addLines('原来那一句');
    const editOpen = await ev(`(function(){
      var b = document.querySelector('#dlPane .dlc-etx');
      if (!b) return null;
      b.click();
      var inp = document.querySelector('#dlChipIn');
      return { has: !!inp, val: inp ? inp.value : '' };
    })()`);
    ok('点字卡展开输入行，原句带进来',
      editOpen && editOpen.has && editOpen.val === '原来那一句', JSON.stringify(editOpen));
    await ev(`(function(){
      var inp = document.querySelector('#dlChipIn');
      inp.value = '改好的一句';
      document.querySelector('[data-act="ok"]').click();
      return true;
    })()`);
    await sleep(200);
    ok('改一句落账，旧句换成新句',
      await ev(`(function(){
        var g = XZ.dlGroups('own','place','c0').filter(function(x){ return x.name === '改字验收'; })[0];
        return !!g && g.cards.indexOf('改好的一句') >= 0 && g.cards.indexOf('原来那一句') < 0 &&
          XZ.dlCustom('c0','place').indexOf('改好的一句') >= 0 &&
          XZ.dlCustom('c0','place').indexOf('原来那一句') < 0;
      })()`));
    await click('#dlGroupDel');
    await click('.confirm [data-r="1"]');
    await sleep(200);
    ok('改字用的临时组删掉，回到「常用」',
      await ev(`!XZ.dlGroups('own','place','c0').some(function(g){ return g.name === '改字验收'; }) &&
        XZ.dlCustom('c0','place').indexOf('改好的一句') < 0`));

    /* -- 9. 单删一张 -- */
    const delBefore = await ev(`XZ.dlCustom('c0','place').length`);
    await ev(`document.querySelector('#dlPane .dlc-edel[data-i]').click()`);
    await sleep(120);
    await click('.confirm [data-r="1"]');
    await sleep(200);
    const delOne = await ev(`(function(){
      return { before: ${delBefore}, after: XZ.dlCustom('c0','place').length,
        gone: XZ.dlCustom('c0','place').indexOf('在验收小屋里') < 0 };
    })()`);
    ok('点 × 单删一张，确认后账里跟着少一条',
      delOne && delOne.after === delOne.before - 1 && delOne.gone, JSON.stringify(delOne));

    /* -- 10. 硬隔离 -- */
    ok('日程卡不进 TA 回话池（XZ.pool("main")）',
      await ev(`(function(){
        var pool = XZ.pool('main');
        return ['在另一间小屋','在跑量具脚本','脚本跑完就来看你','在任何联系人的地方']
          .every(function(s){ return pool.indexOf(s) < 0; });
      })()`));
    ok('添日程卡不算进 cardCount',
      await ev(`(function(){
        var before = XZ.cardCount();
        XZ.dlAddTo('own','place','', '绝不会进主池的一句日程', 'c0');
        var after = XZ.cardCount();
        var gs = XZ.dlGroups('own','place','c0');
        gs.forEach(function(g){
          var i = g.cards.indexOf('绝不会进主池的一句日程');
          if (i >= 0) XZ.dlDelAt('own','place',g.id,i,'c0');
        });
        return before === after;
      })()`));

    /* -- 11. 换一条 -- */
    const rolled = await ev(`(function(){
      var n0 = XZ.dlLogOf('c0').length;
      document.querySelector('#dlbRoll').click();
      var n1 = XZ.dlLogOf('c0').length;
      return { grew: n1 === n0 + 1, cur: !!XZ.dlOf('c0').t };
    })()`);
    ok('「换一条」换掉当前日程、落一条历史', rolled.grew && rolled.cur, JSON.stringify(rolled));

    /* -- 12. 刷新持久 -- */
    await ev(`(function(){ var b=document.querySelector('.ov .sheet-x, .ov [aria-label="关闭"]'); if(b) b.click(); return true; })()`);
    await nav();
    ok('刷新后两本书与分组都还在',
      await ev(`XZ.dlCustom('c0','place').indexOf('在另一间小屋') >= 0 &&
        XZ.dlCards('pub','place','c0').indexOf('在任何联系人的地方') >= 0 &&
        XZ.dlGroups('own','place','c0')[0].name === '常用' &&
        XZ.data.dlCustom === undefined`));

    /* -- 12b. 重开面板回到上次的层（分类/来源/归属/分组） -- */
    await ev(`XZ.openDlLib()`);
    await sleep(300);
    await click('#dlKinds [data-k="action"]');
    await click('#dlSrc [data-s="mine"]');
    await click('#dlBooksRow [data-b="own"]');
    await click('#dlNewGrp');
    await ev(`(function(){
      var n = document.querySelector('#dlGroupName');
      if (!n) return false;
      n.value = '记住组';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(200);
    await ev(`XZ.closeSheet()`);
    await sleep(150);
    await ev(`XZ.openDlLib()`);
    await sleep(300);
    const viewAfter = await ev(`(function(){
      var k = document.querySelector('#dlKinds button.on');
      var s = document.querySelector('#dlSrc button.on');
      var b = document.querySelector('#dlBooksRow button.on');
      var g = document.querySelector('#dlGroups .dlc-gchip.on');
      return { kind: k && k.getAttribute('data-k'), src: s && s.getAttribute('data-s'),
        book: b && b.getAttribute('data-b'), group: g ? g.textContent : '' };
    })()`);
    ok('重开面板回到上次的分类/来源/归属/分组',
      viewAfter.kind === 'action' && viewAfter.src === 'mine' && viewAfter.book === 'own' &&
      viewAfter.group.indexOf('记住组') >= 0, JSON.stringify(viewAfter));

    /* -- 13. 联系人页日程面板（2026-11-20 晚起是「今天」＋一天一条清单） -- */
    await navProfile();
    ok('日程面板默认就在（「今天」节标题 ＋ 一条一条的清单）',
      await ev(`(function(){
        var d = document.querySelector('.pf-pane #dlDay');
        var h = document.querySelector('.pf-pane #dlHist');
        if (!d || !h || d.textContent !== '今天') return false;
        var it = h.querySelectorAll('.dl-item');
        return it.length >= 1 && !!it[0].querySelector('.dl-title') && !!it[0].querySelector('.dl-ico');
      })()`));
    ok('「给日常字卡添几句」按钮已删（#dlAddBtn 不存在）',
      await ev(`!document.querySelector('#dlAddBtn')`));
    ok('日程面板正文没有「日常」二字',
      await ev(`(function(){
        var t = document.querySelector('.pf-pane').textContent;
        return t.indexOf('日常') < 0 && t.indexOf('今天') >= 0;
      })()`));

    /* ---- 反向对照 a：把日程句注进主池，「不进 pool」必须翻红 ---- */
    const revertPool = await ev(`(function(){
      var line = XZ.dlCustom('c0','place')[0];
      var g = XZ.newGroup({ name: '脏组', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, [line]);
      var hit = XZ.pool('main').indexOf(line) >= 0;
      XZ.delGroup(g.id);
      return hit;
    })()`);
    ok('【反向对照】注进主池后，隔离断言必须失败', revertPool === true);

    /* ---- 反向对照 b：塞回一枚假 #dlAddBtn，「按钮不存在」必须翻红 ---- */
    const revertBtn = await ev(`(function(){
      var b = document.createElement('button');
      b.id = 'dlAddBtn';
      document.querySelector('.pf-pane').appendChild(b);
      var bad = !!document.querySelector('#dlAddBtn');
      b.remove();
      return bad;
    })()`);
    ok('【反向对照】塞回按钮后，「不存在」断言必须失败', revertBtn === true);

    /* -- 14. 系统预设开关刷新后还在（白名单） -- */
    await ev(`(function(){
      XZ.dlPresetCardSet('place', XZ.DL_DEF.place[0], false);
      XZ.flush();
      return true;
    })()`);
    await nav();
    ok('系统预设逐句开关刷新后还在（dlPreset 在白名单）',
      await ev(`XZ.dlPreset().off.place.indexOf(XZ.DL_DEF.place[0]) >= 0`));

    /* -- 15. 老档 dlCustom 迁移 -- */
    await ev(`XZ.flush()`);
    await ev(`(function(){
      localStorage.setItem('xuzika-v1', JSON.stringify({ ver: 8,
        dlCustom: { c0: {
          place: ['旧档搬来的地方'],
          action: ['旧档搬来的动作'],
          msg: ['旧档搬来的话']
        } } }));
      return true;
    })()`);
    await nav();
    ok('老档 dlCustom 迁进专属「常用」组，旧桶摘掉',
      await ev(`XZ.dlCustom('c0','place').indexOf('旧档搬来的地方') >= 0 &&
        XZ.dlCustom('c0','action').indexOf('旧档搬来的动作') >= 0 &&
        XZ.dlCustom('c0','msg').indexOf('旧档搬来的话') >= 0 &&
        XZ.data.dlCustom === undefined &&
        XZ.dlGroups('own','place','c0')[0].name === '常用'`));

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
