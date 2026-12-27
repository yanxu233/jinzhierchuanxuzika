/* ===========================================================
   _smoke_book_pct_who.cjs — 取卡占比面板能换一位联系人（2026-12-06 用户口径）
   跑法：node tools/_smoke_book_pct_who.cjs（自起 8798 server）

   用户原话：「字卡库无法调整不同联系人，应该都可以取卡比例，现在只显示一个联系人」。
   量这些：
   1. 面板顶上有「改哪一位」，列出全部单聊联系人（群不列）；
   2. 默认落在当前会话那一位，滑杆是他那一份；
   3. 点另一位：滑杆换成他那份、落款换成他的名字，正在打开的聊天不变；
   4. 改第二位：只落在第二位（settings.byCid），第一位原样；
   5. 切回第一位：滑杆还是原来那份；
   6. 关掉面板：字卡库那行仍显示当前会话那一位的百分比（反向对照）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
/* XZ_SERVE=dist：跑构建产物（静态判据永远读源码，只换服务目录）。 */
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PORT_HTTP = 8798;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bpwho-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8798/.test(t.url || '')) ||
      (list || []).find(t => t.type === 'page');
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
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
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
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 取卡占比：换一位联系人 ===');

    /* 静态：源码与样式都在 */
    const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    ok('源码里有换人那一排（data-bpwho / bp-whobtn）',
      /data-bpwho/.test(src) && /bp-whobtn/.test(src));
    ok('样式有 v383 的 .bp-who / .bp-whobtn',
      /v383/.test(css) && /\.bp-who\b/.test(css) && /\.bp-whobtn\b/.test(css));
    ok('那行的名字只截名字、窄屏不摆（.lb-who 有 max-width 与窄档隐藏）',
      /\.lb-who\{[^}]*max-width:44px/.test(css) && /max-width:350px\)\{\.lib-pctbtn \.lb-who\{display:none\}/.test(css));
    ok('面板不再固定用 XZ.contactId 当被改的人',
      !/function openBookPct\(\) \{\s*var cid = XZ\.contactId\(\);/.test(src));

    /* 23:00 后开屏会弹「夜里免打扰」的 .confirm（z90，整屏），它会把点击全吃掉；
       量具起手先收掉（只收这一种壳，不碰别的弹层）。 */
    const sweepNight = async () => {
      await ev(`(function(){
        var b = document.getElementById('boot'); if (b) b.remove();
        var hs = document.querySelectorAll('.hello, .hello-ov, .hello-note');
        for (var i = 0; i < hs.length; i++) hs[i].remove();
        var c = document.querySelector('.confirm');
        if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
          var cancel = c.querySelector('[data-r="0"]');
          if (cancel) cancel.click(); else c.remove();
        }
        return 1;
      })()`);
    };

    await nav();
    /* 一位人 + 第二位人 + 一个群（群不该出现在那一排） */
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.dailyByCid = {}; raw.dailyLogByCid = {}; raw.settings = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    await sweepNight();
    const cid2 = await ev(`(function(){
      var c = XZ.addContact({ name: '阿澈' });
      XZ.chat('c0');
      XZ.flush();
      return c.id;
    })()`);
    await ev(`(function(){
      var g = XZ.addContact({ name: '小群', kind: 'group' });
      XZ.chat('c0');
      XZ.flush();
      return g.id;
    })()`);
    ok('联系人已建好（两位单聊 + 一个群）', await ev(`XZ.contacts().length === 3 && XZ.contacts().filter(function(c){return c.kind==='group';}).length === 1`));

    /* 两份不同的占比 */
    await ev(`XZ.bookPctSet('c0', { mass: 40, public: 40, own: 20 })`);
    await ev(`XZ.bookPctSet(${JSON.stringify(cid2)}, { mass: 10, public: 20, own: 70 })`);

    await ev(`(function(){ location.hash = '#/cards'; return 1; })()`);
    await sleep(900);
    await sweepNight();
    ok('字卡库那行默认显示当前会话（c0）的占比',
      await ev(`(function(){
        var t = document.querySelector('.lib-pctbtn').textContent.replace(/\\s/g,'');
        return t.indexOf('大众40%') >= 0 && t.indexOf('公用40%') >= 0 && t.indexOf('专属20%') >= 0;
      })()`));

    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('面板顶上有「改哪一位」',
      await ev(`!!document.querySelector('.bp-who-hd') && !!document.querySelector('#bpWho')`));
    ok('那一排只有两位单聊（群不列）',
      await ev(`document.querySelectorAll('#bpWho [data-bpwho]').length === 2`));
    ok('默认选中的是当前会话那一位',
      await ev(`(function(){
        var b = document.querySelector('#bpWho .bp-whobtn.on');
        return !!b && b.dataset.bpwho === 'c0' && b.getAttribute('aria-pressed') === 'true';
      })()`));
    ok('滑杆是他那一份（40/40/20）',
      await ev(`+document.querySelector('#bpR-mass').value === 40 &&
        +document.querySelector('#bpR-public').value === 40 &&
        +document.querySelector('#bpR-own').value === 20`));
    ok('落款写的是他的名字',
      await ev(`document.querySelector('#bpFoot').textContent.indexOf('宝宝') >= 0`));

    /* 切到第二位 */
    await ev(`(function(){
      var b = document.querySelector('#bpWho [data-bpwho="${cid2}"]');
      b.click();
      return 1;
    })()`);
    await sleep(200);
    ok('点另一位：滑杆换成他那份（10/20/70）',
      await ev(`+document.querySelector('#bpR-mass').value === 10 &&
        +document.querySelector('#bpR-public').value === 20 &&
        +document.querySelector('#bpR-own').value === 70`));
    ok('选中的格子换过去了',
      await ev(`(function(){
        var on = document.querySelectorAll('#bpWho .bp-whobtn.on');
        return on.length === 1 && on[0].dataset.bpwho === ${JSON.stringify(cid2)};
      })()`));
    ok('落款换成他的名字', await ev(`document.querySelector('#bpFoot').textContent.indexOf('阿澈') >= 0`));
    ok('正在打开的聊天没有跟着换（仍是 c0）', await ev(`XZ.contactId() === 'c0'`));

    /* 改第二位：只落第二位 */
    await ev(`(function(){
      var i = document.querySelector('#bpR-mass');
      i.value = 100;
      i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(200);
    ok('改第二位：他变成 100/0/0',
      await ev(`(function(){
        var v = XZ.bookPct(${JSON.stringify(cid2)});
        return v.mass === 100 && v.public === 0 && v.own === 0;
      })()`));
    ok('第一位原样没动（40/40/20）',
      await ev(`(function(){
        var v = XZ.bookPct('c0');
        return v.mass === 40 && v.public === 40 && v.own === 20;
      })()`));

    /* 关掉：那行报的是刚改过的那一位（带名字），不是还死认当前会话 */
    await ev(`XZ.closeSheet()`);
    await sleep(300);
    ok('改完别人关掉面板：那行报的是刚改过的那位（阿澈 100/0/0）',
      await ev(`(function(){
        var t = document.querySelector('.lib-pctbtn').textContent.replace(/\\s/g,'');
        return t.indexOf('阿澈') >= 0 && t.indexOf('大众100%') >= 0;
      })()`));

    /* 再点开：默认还落在刚改过的那一位 */
    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('再点开：默认落回刚改过的那位（100/0/0）',
      await ev(`(function(){
        var on = document.querySelector('#bpWho .bp-whobtn.on');
        return !!on && on.dataset.bpwho === ${JSON.stringify(cid2)} &&
          +document.querySelector('#bpR-mass').value === 100;
      })()`));

    /* 切回第一位 */
    await ev(`document.querySelector('#bpWho [data-bpwho="c0"]').click()`);
    await sleep(200);
    ok('切回第一位：滑杆还是原来那份（40/40/20）',
      await ev(`+document.querySelector('#bpR-mass').value === 40 &&
        +document.querySelector('#bpR-public').value === 40 &&
        +document.querySelector('#bpR-own').value === 20`));

    /* 关掉：那行回到 c0 */
    await ev(`XZ.closeSheet()`);
    await sleep(300);
    ok('关掉面板：字卡库那行写成宝宝与她的百分比',
      await ev(`(function(){
        var t = document.querySelector('.lib-pctbtn').textContent.replace(/\\s/g,'');
        return t.indexOf('宝宝') >= 0 && t.indexOf('大众40%') >= 0 && t.indexOf('专属20%') >= 0;
      })()`));

    /* ---------- 第 2 件：专属书「这一位从哪儿取卡」跟着这一页选中的人走 ---------- */
    ok('源码里专属书的取卡总闸按 libWho 读写（含抽屉张数）',
      /function effectiveDrawerCount\(d\) \{[\s\S]{0,80}var who = libWho\(\);/.test(src) &&
      /XZ\.setSrc\(b\.dataset\.src, [^;]*who\)/.test(src) &&
      /function whoChipsHTML\(/.test(src));
    ok('样式有 v384 的 .lib-whorow',
      /v384/.test(css) && /\.lib-whorow\{/.test(css));

    await ev(`(function(){ var b=document.querySelector('.lib-tab[data-s="own"]'); if (b) b.click(); return 1; })()`);
    await sleep(500);
    ok('专属书顶上有「这一位」一排（两个人都在）',
      await ev(`document.querySelectorAll('#libWho [data-bpwho]').length === 2`));
    ok('默认选中的是当前会话那一位（宝宝）',
      await ev(`(function(){
        var on = document.querySelector('#libWho .bp-whobtn.on');
        return !!on && on.dataset.bpwho === 'c0';
      })()`));
    /* 三层版 v552（2026-12-27）：从哪儿取卡的标签不再复读人名（左边「这一位」芯片已点名），
       只写「从哪儿取卡」；人看 #libWho .bp-whobtn.on。 */
    ok('取卡总闸那一行标签写「从哪儿取卡」（不复读人名），这一位选中宝宝', await ev(`(function(){
      var k = document.querySelector('.lib-src .k');
      var on = document.querySelector('#libWho .bp-whobtn.on');
      return !!k && k.textContent === '从哪儿取卡' && k.textContent.indexOf('宝宝') < 0 &&
        !!on && on.dataset.bpwho === 'c0';
    })()`));

    /* 在这一页切到阿澈：总闸跟过去，聊天没跟着换 */
    await ev(`document.querySelector('#libWho [data-bpwho="${cid2}"]').click()`);
    await sleep(400);
    ok('点阿澈：这一页选中换人、聊天仍是 c0',
      await ev(`XZ.contactId() === 'c0' && (function(){
        var on = document.querySelector('#libWho .bp-whobtn.on');
        return !!on && on.dataset.bpwho === ${JSON.stringify(cid2)};
      })()`));
    ok('总闸跟着换到阿澈（这一位选中阿澈、标签仍「从哪儿取卡」）',
      await ev(`(function(){
        var on = document.querySelector('#libWho .bp-whobtn.on');
        return !!on && on.dataset.bpwho === ${JSON.stringify(cid2)} &&
          document.querySelector('.lib-src .k').textContent === '从哪儿取卡';
      })()`));

    /* 替阿澈关掉「公用」：只落他那份 */
    await ev(`document.querySelector('[data-src="pub"]').click()`);
    await sleep(350);
    ok('替阿澈关「公用」：只落他的账，宝宝的原样',
      await ev(`XZ.srcOf(${JSON.stringify(cid2)}).pub === false && XZ.srcOf('c0').pub === true`));
    ok('按钮跟着显示「公用 关」',
      await ev(`document.querySelector('[data-src="pub"]').textContent.replace(/\\s/g,'') === '公用关'`));

    /* 切回宝宝：总闸读到的是宝宝那一份（公用仍开） */
    await ev(`document.querySelector('#libWho [data-bpwho="c0"]').click()`);
    await sleep(400);
    ok('切回宝宝：总闸显示宝宝那份（公用 开）',
      await ev(`document.querySelector('[data-src="pub"]').textContent.replace(/\\s/g,'') === '公用开'`));

    /* 面板里换人 → 关掉面板，专属书这一页也跟着换 */
    await ev(`document.querySelector('#libBookPctGo').click()`);
    await sleep(350);
    await ev(`document.querySelector('#bpWho [data-bpwho="${cid2}"]').click()`);
    await sleep(200);
    await ev(`XZ.closeSheet()`);
    await sleep(450);
    ok('面板里换到阿澈再关掉：专属书这一排也停在阿澈',
      await ev(`(function(){
        var on = document.querySelector('#libWho .bp-whobtn.on');
        return !!on && on.dataset.bpwho === ${JSON.stringify(cid2)} &&
          document.querySelector('.lib-src .k').textContent === '从哪儿取卡';
      })()`));

    /* ---------- [G] 群聊：这一排只列群成员，抽屉也读成员那一叠 ----------
       用户口径：「群聊里的联系人用的当然还是单聊联系人的字卡，应该只是把
       单聊现有的联系人拉进来」——群不单独占一份字卡；群成员＝单聊联系人。 */
    const cid3 = await ev(`(function(){
      var c = XZ.addContact({ name: '局外人' });
      XZ.switchContact('c0');
      XZ.flush();
      return c.id;
    })()`);
    const gid = await ev(`(function(){
      var g = XZ.addContact({ name: '小群', kind: 'group', members: [{ id: 'c0' }, { id: ${JSON.stringify(cid2)} }] });
      XZ.switchContact(g.id);
      XZ.drawerNew('own', '成员抽屉', { cid: 'c0' });
      XZ.drawerNew('own', '群抽屉', { cid: g.id });
      XZ.flush();
      return g.id;
    })()`);
    await ev(`XZ.go('home')`);
    await sleep(350);
    await ev(`XZ.go('cards')`);
    await sleep(700);
    await sweepNight();
    ok('切到群聊后字卡库重挂（activeChat 是群）', await ev(`XZ.contactId() === ${JSON.stringify(gid)}`));
    await ev(`(function(){ var b=document.querySelector('.lib-tab[data-s="own"]'); if (b) b.click(); return 1; })()`);
    await sleep(500);
    ok('群聊里那一排只列群成员（2 位；局外人不在）',
      await ev(`(function(){
        var ids = [].map.call(document.querySelectorAll('#libWho [data-bpwho]'), function (b) { return b.dataset.bpwho; });
        return ids.length === 2 && ids.indexOf('c0') >= 0 &&
          ids.indexOf(${JSON.stringify(cid2)}) >= 0 && ids.indexOf(${JSON.stringify(cid3)}) < 0;
      })()`));
    ok('群聊里默认落在群成员身上（不是通讯录第一位）',
      await ev(`(function(){
        var on = document.querySelector('#libWho .bp-whobtn.on');
        return !!on && (on.dataset.bpwho === 'c0' || on.dataset.bpwho === ${JSON.stringify(cid2)});
      })()`));
    ok('群聊里标题写成「群里这一位」',
      await ev(`(document.querySelector('.lib-whok') || {}).textContent === '群里这一位'`));
    ok('专属抽屉读的是成员那一叠（有「成员抽屉」、没有「群抽屉」）',
      await ev(`(function(){
        var t = document.querySelector('#libDwBar').textContent;
        return t.indexOf('成员抽屉') >= 0 && t.indexOf('群抽屉') < 0;
      })()`));
    ok('成员抽屉的可用张数按这位成员算（不是群的）',
      await ev(`(function(){
        var b = document.querySelector('#libDwBar .lib-dw');
        return !!b && /\\d+ 张/.test(b.textContent);
      })()`));
    /* 反向对照：群那本抽屉确实还在（只是这一页不读它） */
    ok('反向：群自己那本抽屉仍在档里（只是页面不读）',
      await ev(`XZ.drawerCfg('own', ${JSON.stringify(gid)}).list.some(function (d) { return d.name === '群抽屉'; })`));
    ok('反向：成员那本抽屉也在档里',
      await ev(`XZ.drawerCfg('own', 'c0').list.some(function (d) { return d.name === '成员抽屉'; })`));

    /* 群聊里点开占比面板：名单同样只有成员 */
    await ev(`document.querySelector('#libBookPctGo').click()`);
    await sleep(400);
    ok('群聊里占比面板只列成员（2 位，抬头「改群里的哪一位」）',
      await ev(`(function(){
        var ids = [].map.call(document.querySelectorAll('#bpWho [data-bpwho]'), function (b) { return b.dataset.bpwho; });
        var hd = document.querySelector('.bp-who-hd');
        return ids.length === 2 && ids.indexOf(${JSON.stringify(cid3)}) < 0 &&
          !!hd && hd.textContent === '改群里的哪一位';
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(350);

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
