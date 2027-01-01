/* ===========================================================
   _smoke_deco.cjs — 装扮权限（2026-11-19，联系人页第七枚入口「装扮」）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_deco.cjs（CDP，需 Chrome）

   六族（全带反向对照）：
   A 出厂与懒补厂：decoCfg 缺档兜底；decoOf 形状清洗。
   B 白名单持久（dailylife 漏登记＝刷新即丢，同一课）：
     data.deco 存进去了、刷新还在；对照桶（不在白名单）刷新即丢。
   C 面板：#/profile 第七枚入口「装扮」真的在、点开整块面板在；
     总闸/概率/间隔写进 settings.deco；昵称添加与逐项授权开关真的写账。
   D decoChange：全关＝''；池子 ≥2＋授权 → 换上并落 system 行、
     昵称/头像真镜像进联系人；池子只有 1 个＝''（反向）；
     文本按原文去重（反向）；气泡只从 LOOK 色板挑。
   E decoTick：首拍只排期；到点 pct=100 必换；pct=0 / on=false 反向；
     过点十分钟照常兑现换一样并重排未来；间隔落在 [minMin,maxMin]。
   F 聊天页接线：bub 色板/圆角挂 .cx 那一层（随主题＝摘掉，反向）；
     背景挂 .deco-cx；TA 换头像后聊天页旧气泡跟着换（红线 #10 同族）；
     手改头像/昵称＝脱离池子（at 清空）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-deco-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
/* 2027-01-01：旧 PNG2 夹具 CRC 是坏的（F28 随机抽到它时 img onerror 回退人形＝偶发红）；
   换成像素库同款合法 1×1 PNG。 */
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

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
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    const goProfile = async () => {
      await ev(`location.hash = '#/profile?cid=c0'`);
      for (let i = 0; i < 50; i++) {
        const ready = await ev(`!!document.querySelector('#pfTabs')`);
        if (ready) { await sleep(200); return; }
        await sleep(150);
      }
      throw new Error('联系人页没挂起来');
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    console.log('— A 出厂与懒补厂 —');

    const cfg0 = await ev(`(() => { const c = XZ.decoCfg(); return { on:c.on, pace:c.pace, rate:c.rate, minMin:c.minMin, maxMin:c.maxMin }; })()`);
    ok('A1 decoCfg 缺档兜底＝开·按聊天热度·偶尔·120~360 分（2027-01-01 改事件驱动）',
      cfg0 && cfg0.on === true && cfg0.pace === 'event' && cfg0.rate === 2 && cfg0.minMin === 120 && cfg0.maxMin === 360,
      JSON.stringify(cfg0));

    const shape = await ev(`(() => { const d = XZ.decoOf('c0');
      /* 签名池 2026-11-20 按用户口径删除（DECO_ITEMS 不再有 sign），断言跟着改口径 */
      return { a:Array.isArray(d.ava.pool), as:d.ava.at, ao:d.ava.on, n:d.nick.on,
        bt:d.bub.ta, br:d.bub.radius, bo:d.bub.on, g:d.bg.on, next:typeof d.nextAt }; })()`);
    ok('A2 decoOf 形状清洗：各桶空、逐项授权默认开、bub 0/0、nextAt 是数', shape && shape.a && shape.as === '' && shape.ao === true &&
      shape.n === true && shape.bt === 0 && shape.br === 0 && shape.bo === true && shape.g === true && shape.next === 'number',
      JSON.stringify(shape));

    console.log('— B 白名单持久（刷新即丢的老课） —');
    await ev(`(() => {
      XZ.decoCfg('c0').rate = 3;
      XZ.decoCfg('c0').pace = 'interval';
      XZ.data.deco.c0.nick.pool = ['阿序', '小序'];
      XZ.data.deco.c0.nextAt = Date.now() + 60000;   /* 得是「还没到点的时刻」，否则 boot 那一拍按过期重排 */
      XZ.data.decoX = { a: 1 };   /* 对照桶：不在白名单 */
      XZ.flush();
      return true; })()`);
    await nav();
    const kept = await ev(`(() => ({ p: XZ.decoCfg('c0').rate, pace: XZ.decoCfg('c0').pace,
      n: (XZ.data.deco.c0 && XZ.data.deco.c0.nick && XZ.data.deco.c0.nick.pool || []).join(','),
      next: XZ.data.deco.c0 && XZ.data.deco.c0.nextAt, x: XZ.data.decoX }))()`);
    ok('B3 settings.deco 与 data.deco（节奏/池子/钟）刷新都在', kept && kept.p === 3 && kept.pace === 'interval' && kept.n === '阿序,小序' && kept.next > Date.now(),
      JSON.stringify(kept));
    ok('B4 反向：不在白名单的桶刷新即丢', kept && kept.x === undefined, JSON.stringify(kept && kept.x));

    console.log('— C 面板（顶部栏最左那枚抽屉 → 这一位 → 装扮权限） —');
    await goProfile();
    /* 只断言「装扮不占快捷入口」这一条不变量；枚数随别的功能线增减（八枚是抽字符/抽盲盒那条线的账），别锁死 */
    const noDecoTab = await ev(`(function(){ var n = document.querySelectorAll('.pf-tab').length;
      return { no: !document.querySelector('.pf-tab[data-k="deco"]'), n: n }; })()`);
    ok('C5 反向：装扮不占联系人页快捷入口（现在 ' + (noDecoTab && noDecoTab.n) + ' 枚，没有装扮那枚）',
      noDecoTab && noDecoTab.no === true, 'tabs=' + (noDecoTab && noDecoTab.n));
    await ev(`location.hash = '#/home'`);
    await sleep(500);
    /* 顶部栏最左那枚按钮打开的页面：抽屉。2026-11-28 起装扮并进「美化设置」（原「外观」）
       当页签，抽屉里不再有独立的 deco 行——入口改成 美化设置 → 装扮。
       2026-12-01 用户口径：「外观功能改名为美化设置」。 */
    await ev(`document.querySelector('.cx-fab[data-act="menu"]').click()`);
    await sleep(400);
    const inDrawer = await ev(`(function(){ var b = document.querySelector('.drawer-item[data-k="appearance"]');
      return { row: !!b && b.textContent.indexOf('美化设置') >= 0,
               gone: !document.querySelector('.drawer-item[data-k="deco"]') }; })()`);
    ok('C5b 抽屉里只剩「美化设置」一枚（反向：deco 那行已收）',
      inDrawer && inDrawer.row === true && inDrawer.gone === true, JSON.stringify(inDrawer));
    await ev(`document.querySelector('.drawer-item[data-k="appearance"]').click()`);
    await sleep(380);
    await ev(`document.querySelector('.sheet-tabs [data-tk="deco"]').click()`);
    await sleep(450);
    /* 2026-11-19 三改：五项池子分进三枚页签，逐页翻着验（页签状态存 root.dataset.dkTab）。 */
    const pane = await ev(`(() => ({ full: !!document.querySelector('.sheet-full'),
      on: !!document.querySelector('#dkOn'),
      pace: !!document.querySelector('#dkPace'), rate: !!document.querySelector('#dkRate'),
      state: !!document.querySelector('#dkState'), test: !!document.querySelector('#dkTest'),
      avaPool: !!document.querySelector('#dkAvaPool'), bubTa: !!document.querySelector('#dkBubTa'),
      bgPool: !!document.querySelector('#dkBgPool'),
      cells: document.querySelectorAll('#dkNickPool .dk-cell').length }))()`);
    ok('C6 点开装扮权限：整页壳 + 总闸/节奏/频率/状态/测试钮/TA 页池子都在，昵称池带着存档里那两个',
      pane && pane.full && pane.on && pane.pace && pane.rate && pane.state && pane.test && pane.avaPool && pane.cells === 2,
      JSON.stringify(pane));
    const bubTab = await ev(`(() => { const b = document.querySelector('.dk-tab[data-tab="bub"]'); if (b) b.click();
      return { bubTa: !!document.querySelector('#dkBubTa'), bgPool: !!document.querySelector('#dkBgPool'),
        cssPool: !!document.querySelector('#dkBubCssPool') }; })()`);
    ok('C6b 「气泡 · 背景」页签：色板/背景池/CSS 方案池都在',
      bubTab && bubTab.bubTa && bubTab.bgPool && bubTab.cssPool, JSON.stringify(bubTab));
    await ev(`(() => { const b = document.querySelector('.dk-tab[data-tab="ta"]'); if (b) b.click(); return 1; })()`);
    await sleep(200);

    const togOn = await ev(`(() => { const el = document.querySelector('#dkOn'); const b0 = XZ.decoCfg('c0').on;
      el.click(); const a1 = XZ.decoCfg('c0').on; el.click(); const a2 = XZ.decoCfg('c0').on;
      return { b0: b0, a1: a1, a2: a2 }; })()`);
    const onSaved = await ev(`XZ.decoCfg('c0').on`);
    ok('C7 总闸开关写进 settings.deco（默认开，点一下关、再点一下开）',
      togOn && togOn.b0 === true && togOn.a1 === false && togOn.a2 === true && onSaved === true, JSON.stringify(togOn));

    await ev(`(() => { const b = document.querySelector('#dkRate .dk-rateb[data-dk-rate="1"]'); if (b) b.click(); return true; })()`);
    const rateSaved = await ev(`XZ.decoCfg().rate`);
    ok('C8 频率按钮写账（很少=1）', rateSaved === 1, 'rate=' + rateSaved);
    await ev(`(() => { const b = document.querySelector('#dkPace [data-dk-pace="interval"]'); if (b) b.click(); return true; })()`);
    const paceSaved = await ev(`({ p: XZ.decoCfg().pace, gapHidden: document.querySelector('#dkGap').hidden })`);
    ok('C8b 切「按时间」写 pace 并露出间隔输入', paceSaved && paceSaved.p === 'interval' && paceSaved.gapHidden === false, JSON.stringify(paceSaved));
    await ev(`(() => { const b = document.querySelector('#dkPace [data-dk-pace="event"]'); if (b) b.click(); return true; })()`);
    const togNick = await ev(`(() => { const el = document.querySelector('#dkNickOn'); const b0 = XZ.decoOf('c0').nick.on;
      el.click(); const a1 = XZ.decoOf('c0').nick.on; el.click(); return { b0: b0, a1: a1, a2: XZ.decoOf('c0').nick.on }; })()`);
    ok('C9 逐项授权开关写进那一桶（点一下切换、再点回来）',
      togNick && togNick.b0 === true && togNick.a1 === false && togNick.a2 === true, JSON.stringify(togNick));

    console.log('— D decoChange —');
    const none = await ev(`(() => { /* 先把所有授权关掉 */ const d = XZ.decoOf('c0');
      d.ava.on = d.nick.on = d.bub.on = d.bg.on = false; XZ.flush();
      return XZ.decoChange('c0'); })()`);
    ok('D10 全关＝没得换', none === '', 'item=' + JSON.stringify(none));

    const nickItem = await ev(`(() => { const d = XZ.decoOf('c0'); d.nick.on = true;
      const before = XZ.contactName('c0'); const item = null;
      return XZ.decoChange('c0','nick').then(function (it) {
        const msgs = XZ.chat('c0').msgs; const last = msgs[msgs.length - 1];
        return { it: it, name: XZ.contactName('c0'), pool: d.nick.pool.join(','),
          sys: last && last.from === 'system' ? last.text : '' };
      }); })()`);
    ok('D11 昵称：换上池里的一个、聊天落一行 system', nickItem && nickItem.it === 'nick' &&
      nickItem.pool.indexOf(nickItem.name) >= 0 && /昵称换成了「.+」/.test(nickItem.sys),
      JSON.stringify(nickItem));

    const oneOnly = await ev(`(() => { const d = XZ.decoOf('c0');
      /* 先把别的项全关掉，单看「池子只有一个」这一档（签名池退役后拿昵称做同型断言） */
      d.ava.on = d.bub.on = d.bg.on = false;
      d.nick.on = true; d.nick.pool = ['唯一一句'];
      return XZ.decoChange('c0'); })()`);
    ok('D12 反向：池子只有一个＝跳过', oneOnly === '', 'item=' + JSON.stringify(oneOnly));
    /* D12 把昵称池换成了「唯一一句」——还原成小节 B 种下的两名，D13 的「再添同名词」才有前提 */
    await ev(`(() => { XZ.decoOf('c0').nick.pool = ['阿序', '小序']; XZ.flush(); return true; })()`);

    const dupAdd = await ev(`(() => { const d = XZ.decoOf('c0'); const n0 = d.nick.pool.length;
      return XZ.decoPoolAdd('c0','nick','阿序').then(function () { return { a: d.nick.pool.length, n0: n0 }; }); })()`);
    ok('D13 文本按原文去重：再添同一个名字不进两遍', dupAdd && dupAdd.a === dupAdd.n0, JSON.stringify(dupAdd));

    const avaRefs = await ev(`(() => { const d = XZ.decoOf('c0'); d.ava.on = true;
      return XZ.decoPoolAdd('c0','ava', ${JSON.stringify(PNG)}).then(function (r1) {
        return XZ.decoPoolAdd('c0','ava', ${JSON.stringify(PNG2)}).then(function (r2) {
          return { a: d.ava.pool.length, r1: r1.slice(0, 4), r2: r2.slice(0, 4) }; });
      }); })()`);
    ok('D14 头像两张进池：真图存本机（idb: 钥匙）', avaRefs && avaRefs.a === 2 && avaRefs.r1 === 'idb:' && avaRefs.r2 === 'idb:',
      JSON.stringify(avaRefs));

    const avaItem = await ev(`(() => { return XZ.decoChange('c0','ava').then(function (it) {
      const msgs = XZ.chat('c0').msgs; const last = msgs[msgs.length - 1];
      return { it: it, ava: XZ.contact('c0').avatar.slice(0, 22), sys: last && last.from === 'system' ? last.text : '' };
    }); })()`);
    ok('D15 头像：取回真图镜像进联系人、落一行 system', avaItem && avaItem.it === 'ava' &&
      avaItem.ava.indexOf('data:image') === 0 && /换了一枚新头像/.test(avaItem.sys),
      JSON.stringify(avaItem));

    const bubItem = await ev(`(() => { const d = XZ.decoOf('c0'); d.bub.on = true;
      const b = { ta: d.bub.ta, r: d.bub.radius };
      return XZ.decoChange('c0','bub').then(function (it) {
        return { it: it, ta: d.bub.ta, r: d.bub.radius, bta: b.ta, br: b.r,
          nTa: (XZ.LOOK && XZ.LOOK.ta || []).length };
      }); })()`);
    ok('D16 气泡：从 LOOK 色板挑一档（颜色或圆角动了一处）', bubItem && bubItem.it === 'bub' &&
      (bubItem.ta !== bubItem.bta || bubItem.r !== bubItem.br) && bubItem.nTa >= 2,
      JSON.stringify(bubItem));

    const bgItem = await ev(`(() => { const d = XZ.decoOf('c0'); d.bg.on = true;
      return XZ.decoPoolAdd('c0','bg', ${JSON.stringify(PNG)}).then(function () {
        return XZ.decoPoolAdd('c0','bg', ${JSON.stringify(PNG2)}).then(function () {
          return XZ.decoChange('c0','bg').then(function (it) {
            return { it: it, at: d.bg.at.slice(0, 4), inPool: d.bg.pool.indexOf(d.bg.at) >= 0 };
          });
        });
      }); })()`);
    ok('D17 背景：换上池里一张的钥匙', bgItem && bgItem.it === 'bg' && bgItem.at === 'idb:' && bgItem.inPool,
      JSON.stringify(bgItem));

    const manual = await ev(`(() => { const d = XZ.decoOf('c0');
      return XZ.decoUse('c0','nick', 1).then(function (ok) {
        return { ok: ok, name: XZ.contactName('c0'), at: d.nick.at };
      }); })()`);
    ok('D18 我自己点一个＝现在就用（镜像进联系人）', manual && manual.ok === true && manual.at && manual.name === manual.at,
      JSON.stringify(manual));

    console.log('— E decoTick（事件驱动，2027-01-01）—');
    await ev(`(() => { XZ.nightOn = function(){ return false; };
      const d = XZ.decoOf('c0'), c = XZ.decoCfg('c0');
      c.on = true; c.pace = 'event'; c.rate = 2;
      d.ava.on = d.bub.on = d.bg.on = d.meAva.on = d.meNick.on = false; d.nick.on = true;
      d.nick.pool = ['阿序', '小序']; d.nick.at = '';
      d.heat = 0; d.day = ''; d.dayN = 0; d.last = 0; d.nextAt = 0;
      XZ.flush(); return true; })()`);
    const sched = await ev(`(() => { const n0 = XZ.chat('c0').msgs.length;
      const r = XZ.decoTick();
      return { reason: r.reason, changed: r.changed, msgs: XZ.chat('c0').msgs.length - n0 }; })()`);
    ok('E19 热度不够（0/25）：这一拍不换，reason=heat',
      sched && sched.reason === 'heat' && sched.changed === '' && sched.msgs === 0, JSON.stringify(sched));

    const hit = await ev(`(() => { const d = XZ.decoOf('c0'), c = XZ.decoCfg('c0');
      c.on = true; c.pace = 'event'; c.rate = 2;
      d.heat = 25; d.day = ''; d.dayN = 0; d.last = 0;
      const n0 = XZ.chat('c0').msgs.length; const name0 = XZ.contactName('c0');
      const r = XZ.decoTick();
      return { changed: r.changed, heat: d.heat, dayN: d.dayN, last: d.last > 0,
        n: XZ.chat('c0').msgs.length - n0, nameMoved: XZ.contactName('c0') !== name0 }; })()`);
    ok('E20 攒够 25 点（偶尔档）＝换一样并清热度、记次数与冷却',
      hit && hit.changed === 'c0' && hit.heat === 0 && hit.dayN >= 1 && hit.last === true &&
      hit.n === 1 && hit.nameMoved === true, JSON.stringify(hit));

    const cool = await ev(`(() => { const d = XZ.decoOf('c0');
      d.heat = 999; d.last = Date.now() - 5 * 60000;   /* 冷却 60 分钟内 */
      const name0 = XZ.contactName('c0');
      const r = XZ.decoTick();
      return { reason: r.reason, same: XZ.contactName('c0') === name0, heat: d.heat }; })()`);
    ok('E21 反向：60 分钟冷却窗内热度再高也不换（reason=cool、热度留着）',
      cool && cool.reason === 'cool' && cool.same === true && cool.heat === 999, JSON.stringify(cool));

    const off = await ev(`(() => { const d = XZ.decoOf('c0'), c = XZ.decoCfg('c0');
      c.on = false; d.last = 0; d.heat = 999; const name0 = XZ.contactName('c0');
      const r = XZ.decoTick();
      return { reason: r.reason, same: XZ.contactName('c0') === name0 }; })()`);
    ok('E22 反向：总闸关＝off', off && off.reason === 'off' && off.same === true, JSON.stringify(off));

    const daily = await ev(`(() => { const d = XZ.decoOf('c0'), c = XZ.decoCfg('c0');
      var t = new Date(); var key = t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate();
      c.on = true; d.last = 0; d.heat = 999; d.day = key; d.dayN = 2;
      const name0 = XZ.contactName('c0');
      const r = XZ.decoTick();
      return { reason: r.reason, same: XZ.contactName('c0') === name0 }; })()`);
    ok('E23 反向：偶尔档一天最多 2 次，超了＝daily 且不换',
      daily && daily.reason === 'daily' && daily.same === true, JSON.stringify(daily));

    const stale = await ev(`(() => { const d = XZ.decoOf('c0'), c = XZ.decoCfg('c0');
      c.on = true; c.pace = 'interval'; c.minMin = 10; c.maxMin = 20; c.pct = 0;
      d.last = 0; d.heat = 0; d.nextAt = Date.now() - 1000;
      const name0 = XZ.contactName('c0');
      const r = XZ.decoTick();
      const g = (d.nextAt - Date.now()) / 60000;
      return { changed: r.changed, moved: XZ.contactName('c0') !== name0,
        ahead: d.nextAt > Date.now(), gap: Math.round(g * 10) / 10 }; })()`);
    ok('E24 按时间档：过点照常换一样并重排到 [10,20] 分（不再掷旧 pct=0）',
      stale && stale.changed === 'c0' && stale.moved === true && stale.ahead === true && stale.gap >= 9 && stale.gap <= 21,
      JSON.stringify(stale));

    const dayNight = await ev(`(() => { const d = XZ.decoOf('c0'), c = XZ.decoCfg('c0');
      XZ.nightOn = function(){ return true; };
      c.on = true; c.pace = 'event'; d.last = 0; d.heat = 999; d.day = ''; d.dayN = 0;
      const name0 = XZ.contactName('c0');
      const r = XZ.decoTick();
      const at = d.nextAt > Date.now();
      XZ.nightOn = function(){ return false; };
      return { reason: r.reason, same: XZ.contactName('c0') === name0, at: at }; })()`);
    ok('E25 反向：夜里不换（reason=night、热度留着）',
      dayNight && dayNight.reason === 'night' && dayNight.same === true && dayNight.at === true, JSON.stringify(dayNight));

    console.log('— F 聊天页接线 —');
    await ev(`(() => { const d = XZ.decoOf('c0'); d.bub.on = false; XZ.decoCfg('c0').on = false; XZ.flush(); return true; })()`);
    await ev(`location.hash = '#/home'`);
    await sleep(500);

    const bubVar = await ev(`(() => { const d = XZ.decoOf('c0'); d.bub.ta = 2; d.bub.radius = 3; XZ.touch(); return true; })()`);
    await sleep(400);
    const bubCss = await ev(`(() => { const el = document.querySelector('.view.cx');
      const taBg = XZ.LOOK.ta[2].bg, rad = XZ.LOOK.radius[3].v;
      return { bg: el.style.getPropertyValue('--msg-in-bg'), txt: el.style.getPropertyValue('--msg-in-ink'),
        rad: el.style.getPropertyValue('--chat-bubble-radius'), wantBg: taBg, wantRad: rad }; })()`);
    ok('F25 气泡颜色/圆角挂上 .cx（只染聊天这一页）', bubCss && bubCss.bg === bubCss.wantBg && bubCss.rad === bubCss.wantRad,
      JSON.stringify(bubCss));

    const bubBack = await ev(`(() => { const d = XZ.decoOf('c0'); d.bub.ta = 0; d.bub.radius = 0; XZ.touch(); return true; })()`);
    await sleep(400);
    const bubZero = await ev(`(() => { const el = document.querySelector('.view.cx');
      return { bg: el.style.getPropertyValue('--msg-in-bg'), rad: el.style.getPropertyValue('--chat-bubble-radius') }; })()`);
    ok('F26 反向：0 号「随主题」＝变量摘掉，跟全局那套走', bubZero && bubZero.bg === '' && bubZero.rad === '',
      JSON.stringify(bubZero));

    const bgCls = await ev(`(() => { const d = XZ.decoOf('c0'); return !!d.bg.at && d.bg.at.indexOf('idb:') === 0; })()`);
    await ev(`(() => { XZ.touch(); return true; })()`);
    await sleep(500);
    const bgCls2 = await ev(`(() => { const el = document.querySelector('.view.cx');
      return { has: el.className.indexOf('deco-cx') >= 0, img: el.style.getPropertyValue('--cx-img') }; })()`);
    ok('F27 背景那张挂 .deco-cx、--cx-img 落到 .cx（异步取图也等到了）',
      bgCls && bgCls2 && bgCls2.has &&
      (bgCls2.img.indexOf('url("data:image') === 0 || bgCls2.img.indexOf('url("blob:') === 0),
      JSON.stringify(bgCls2));

    /* TA 换头像后，聊天页旧气泡旁的头像跟着换（红线 #10：avaKey 进 ctx 签名） */
    await ev(`(() => { XZ.push('ta', '看看头像换没换', null, 'c0'); return true; })()`);
    await ev(`(() => { const d = XZ.decoOf('c0'); d.ava.on = true;
      XZ.decoPoolAdd('c0','ava', ${JSON.stringify(PNG2)}).then(function () { XZ.touch(); }); return true; })()`);
    await sleep(600);
    await ev(`(() => { return XZ.decoChange('c0','ava').then(function (it) { XZ.touch(); return it; }); })()`);
    await sleep(600);
    const avaFollow = await ev(`(async function () {
      for (var i = 0; i < 20; i++) {
        var el = document.querySelector('.msg.msg-in .mav img');
        if (el) return { has: true, same: el.getAttribute('src') === XZ.contact('c0').avatar };
        await new Promise(function (r) { setTimeout(r, 50); });
      }
      return { has: false, same: false };
    })()`);
    ok('F28 TA 换头像后，聊天页旧气泡旁跟着换（avaKey 那条保险）', avaFollow && avaFollow.has && avaFollow.same,
      JSON.stringify(avaFollow));

    const detach = await ev(`(() => { const d = XZ.decoOf('c0');
      const nAt0 = d.nick.at; const aAt0 = d.ava.at;
      XZ.setContact('c0', { name: '手改的名字' });
      XZ.setContact('c0', { avatar: 'data:image/png;base64,AAAA' });
      return { n: d.nick.at, a: d.ava.at, nAt0: nAt0, aAt0: aAt0 }; })()`);
    ok('F29 手改昵称/头像＝脱离池子（at 清空）', detach && detach.n === '' && detach.a === '' &&
      (detach.nAt0 !== '' || detach.aAt0 !== ''), JSON.stringify(detach));
    const keepAt = await ev(`(() => { const d = XZ.decoOf('c0');
      /* 签名池退役后这条改在昵称上做：把现值原样存一下，不能断链 */
      const at0 = d.nick.at; XZ.setContact('c0', { name: XZ.contactName('c0') }); return { at0: at0, at: d.nick.at }; })()`);
    ok('F30 反向：值没变（存了一下而已）不断链', keepAt && keepAt.at === keepAt.at0, JSON.stringify(keepAt));

    console.log('');
    console.log('装扮权限：' + pass + ' PASS / ' + fail + ' FAIL');
    if (errors.length) {
      console.log('console 异常 ' + errors.length + ' 条：');
      errors.slice(0, 10).forEach(e => console.log('  ' + e));
    } else {
      console.log('console 异常：无');
    }
    if (fail || errors.length) process.exitCode = 1;
  } catch (e) {
    console.error('跑挂了：' + (e && e.message));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})();
