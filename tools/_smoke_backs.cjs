/* ===========================================================
   _smoke_backs.cjs —— 全站每一页顶栏「‹」的落点体检（2026-11-21）

   缘起：用户报「精神体页点返回，回到了联系人主页，不是聊天页」。
   病根不是某一页手滑，是一整族的错法——页面里把「上一页是谁」写死成
   一个具体页名。入口一改（撤钮、多一条进路），那句写死的话就退错一层。
   本轮改成 XZ.back(兜底)：能回上一页就回上一页，没有上一页才落兜底。
   这个量具把**每条真实入口**都走一遍，点「‹」看落到哪。

   判据（每条都同时量 hash 与 XZ.view，缺一不算过）：
     从聊天页进 → 回聊天页
     从联系人页进 → 回联系人页
     从周边页进展柜 → 回周边页
     没有上一页（刷新/深链）→ 落这一页自己的兜底页
   反向对照：任一页若把「上一页」写死，对应那条必须红。

   用法：先 python -m http.server 8766，再 node tools/_smoke_backs.cjs
   ⚠ 真鼠标点之前要等 html.xz-vt 摘掉（切页过渡里点下去会被快照吃掉，
     全站同一条规矩），helper click() 里已经等过。
   ⚠ 有几条入口在真实 UI 里要先把抽屉里那一格翻出来，量具改用「先真点进
     来源页、再改 hash」——XZ.from 只认「上一页是谁」，两种走法等价。
   =========================================================== */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const APP_PORT = 8766;
const BASE = 'http://127.0.0.1:' + APP_PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-backs-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const pass = [], fail = [];
const ok = (n, x) => { pass.push(n); console.log('  PASS  ' + n + (x ? '  ' + x : '')); };
const no = (n, x) => { fail.push(n); console.log('  FAIL  ' + n + (x ? '  ' + x : '')); };

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=430,900', BASE
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && new RegExp('127\\.0\\.0\\.1:' + APP_PORT).test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errs.push(((d.exception && d.exception.description) || d.text || '').split('\n')[0]);
      }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception && (d.exception.description || d.exception.value) || '') + ' :: ' + expr.slice(0, 180));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const hashNow = () => ev('location.hash');
    const viewNow = () => ev('XZ.view');
    const settle = async () => {          /* 等切页过渡摘类，别在快照还盖着时点 */
      for (let i = 0; i < 20; i++) {
        if (!(await ev('document.documentElement.classList.contains("xz-vt")')) &&
            !(await ev('!!document.querySelector(".xz-page-ghost")'))) return;
        await sleep(100);
      }
    };
    const waitView = async (name, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 3000)) {
        if ((await viewNow()) === name) { await sleep(120); await settle(); return true; }
        await sleep(80);
      }
      await settle();
      return false;
    };
    /* 真鼠标点：按元素中心发 mousePressed/Released */
    const click = async (sel, opt) => {
      await settle();
      const r = await ev(`(function(){
        var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return null;
        var b = el.getBoundingClientRect();
        if (!b.width || !b.height) return null;
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      })()`);
      if (!r) { if (opt && opt.soft) return false; throw new Error('点不到：' + sel); }
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(120);
      return true;
    };
    const goHash = async (h, view) => {
      await ev('location.hash = ' + JSON.stringify(h));
      if (view) await waitView(view);
      else await settle();
      return hashNow();
    };
    /* 回首页（下一次「从聊天页进」的起点） */
    const toHome = async () => {
      await ev('location.hash = "#/home"');
      await waitView('chuanxun');
      await ev('XZ.closeDrawer && XZ.closeDrawer()');
      await sleep(150);
      await settle();
    };
    /* 开抽屉（只有聊天页左上那枚）并点开某一格 */
    const drawerOpen = async () => {
      await click('.cx-fab[data-act="menu"]');
      for (let i = 0; i < 20; i++) {
        if (await ev('!!document.querySelector(".drawer-ov:not([hidden]) .drawer")')) break;
        await sleep(80);
      }
      await sleep(220);   /* 抽屉滑出 */
    };
    /* 2026-11-30：展柜/周边/抽字符进了联系人页（头像下面那条玩链），从聊天页点头像进页再点。 */
    const openProfile = async () => { await click('#cxAva'); await waitView('profile'); };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    let ready = false;
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ && document.querySelector("#chatList"))').catch(() => false)) { ready = true; break; } await sleep(250); }
    if (!ready) throw new Error('聊天页未启动');
    /* 开屏先退干净：它盖着的时候 hit test 会打到 #boot 上 */
    for (let i = 0; i < 20; i++) {
      if (await ev('(function(){var b=document.getElementById("boot");return !b || parseFloat(getComputedStyle(b).opacity)===0;})()')) break;
      await sleep(250);
    }
    await ev('(function(){var b=document.getElementById("boot");if(b)b.remove();return true})()');
    await settle();

    /* 一条一条量：进 → 点「‹」→ 读落点 */
    const caseBack = async (title, enter, backSel, expHash, expView) => {
      await enter();
      const hIn = await hashNow();
      const vIn = await viewNow();
      await click(backSel);
      const t0 = Date.now();
      while (Date.now() - t0 < 2500) {
        if ((await hashNow()) !== hIn) break;
        await sleep(80);
      }
      await settle();
      await sleep(200);
      const h = await hashNow(), v = await viewNow();
      (h === expHash && v === expView)
        ? ok(title, '进 ' + vIn + ' → 回 ' + h)
        : no(title, '进 ' + vIn + '（' + hIn + '）→ 回 ' + h + ' / view=' + v + '，期望 ' + expHash + ' / ' + expView);
    };
    const BACK = '.topbar [data-go]';
    const BACK_ACT = '.topbar [data-act="back"]';

    console.log('\n[1] 从聊天页抽屉进 → 必须回聊天页');
    await caseBack('联系人页·展柜 → 回联系人页',
      async () => { await toHome(); await openProfile(); await click('.pf-play-b[data-k="cabinet"]'); await waitView('cabinet'); },
      BACK, '#/profile?cid=c0', 'profile');

    await caseBack('联系人页·周边 → 回联系人页',
      async () => { await toHome(); await openProfile(); await click('.pf-play-b[data-k="box"]'); await waitView('box'); },
      BACK, '#/profile?cid=c0', 'profile');

    await caseBack('抽屉·字卡库 → 回聊天页',
      async () => { await toHome(); await drawerOpen(); await click('[data-k="cards"]'); await waitView('cards'); },
      BACK, '#/home', 'chuanxun');

    await caseBack('抽屉·信箱 → 回聊天页',
      async () => { await toHome(); await drawerOpen(); await click('[data-k="letter"]'); await waitView('letter'); },
      BACK, '#/home', 'chuanxun');

    await caseBack('联系人页·抽字符 → 回联系人页',
      async () => { await toHome(); await openProfile(); await click('.pf-play-b[data-k="glyph"]'); await waitView('glyph'); },
      BACK, '#/profile?cid=c0', 'profile');

    await caseBack('抽屉·占卜 → 回聊天页',
      async () => { await toHome(); await drawerOpen(); await click('[data-k="divine"]'); await waitView('divine'); },
      BACK, '#/home', 'chuanxun');

    await caseBack('抽屉·经期 → 回聊天页',
      async () => { await toHome(); await drawerOpen(); await click('[data-k="period"]'); await waitView('period'); },
      BACK, '#/home', 'chuanxun');

    console.log('\n[2] 从别的页进 → 必须回那一页（不许多退/吞一层）');
    await caseBack('周边页「记录」→ 回周边页',
      async () => { await toHome(); await openProfile(); await click('.pf-play-b[data-k="box"]'); await waitView('box'); await click('[data-act="more"]'); await click('[data-box-rec]'); await waitView('box/log'); },
      BACK, '#/box', 'box');

    await caseBack('周边页「消息」→ 回周边页',
      async () => { await toHome(); await openProfile(); await click('.pf-play-b[data-k="box"]'); await waitView('box'); await click('[data-act="more"]'); await click('[data-box-notices]'); await waitView('box/notices'); },
      BACK, '#/box', 'box');

    await caseBack('周边页 → 展柜 → 回周边页',
      async () => { await goHash('#/box', 'box'); await goHash('#/cabinet', 'cabinet'); },
      BACK, '#/box', 'box');

    await caseBack('联系人页 · 字卡库 → 回联系人页',
      async () => { await toHome(); await click('#cxAva'); await waitView('profile'); await goHash('#/cards?scope=default&cat=%E4%B8%BB%E5%AD%97%E5%8D%A1', 'cards'); },
      BACK, '#/profile?cid=c0', 'profile');

    await caseBack('联系人页 · 回信 → 回联系人页',
      async () => { await toHome(); await click('#cxAva'); await waitView('profile'); await goHash('#/letter', 'letter'); },
      BACK, '#/profile?cid=c0', 'profile');

    console.log('\n[3] 从聊天页进的两条手势入口');
    await caseBack('长按头像 → 精神体 → 回聊天页',
      async () => {
        await toHome();
        await ev(`(function(){
          var el = document.querySelector('#cxAva'); var b = el.getBoundingClientRect();
          el.dispatchEvent(new PointerEvent('pointerdown', { bubbles:true, cancelable:true, button:0, buttons:1, pointerId:1,
            clientX: b.left + b.width/2, clientY: b.top + b.height/2 }));
          return true;
        })()`);
        await sleep(850);
        await ev(`(function(){
          var el = document.querySelector('#cxAva'); if(!el) return false;
          var b = el.getBoundingClientRect();
          el.dispatchEvent(new PointerEvent('pointerup', { bubbles:true, cancelable:true, button:0, buttons:0, pointerId:1,
            clientX: b.left + b.width/2, clientY: b.top + b.height/2 }));
          return true;
        })()`);
        await sleep(260);
        await waitView('spirit');
      },
      BACK, '#/home', 'chuanxun');

    await caseBack('点头像 → 联系人页 × → 回聊天页',
      async () => { await toHome(); await click('#cxAva'); await waitView('profile'); },
      '[data-act="close"]', '#/home', 'chuanxun');

    console.log('\n[4] 没有上一页（刷新/深链）→ 落这一页自己的兜底');
    await caseBack('展柜无来路 → 兜底周边页',
      async () => { await toHome(); await goHash('#/cabinet', 'cabinet'); await ev('XZ.from = ""; XZ.fromHash = ""'); },
      BACK, '#/box', 'box');

    await caseBack('信箱无来路 → 兜底聊天页',
      async () => { await toHome(); await goHash('#/letter', 'letter'); await ev('XZ.from = ""; XZ.fromHash = ""'); },
      BACK, '#/home', 'chuanxun');

    console.log('\n通过 ' + pass.length + ' / 失败 ' + fail.length);
    const real = errs.filter(e => !/view-letter/.test(e));
    if (real.length) console.log('控制台异常：\n  ' + real.join('\n  '));
    else console.log('控制台异常：无');
    if (fail.length) process.exitCode = 1;
  } catch (e) {
    console.error('量具出错：', e.message);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})();
