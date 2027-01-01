/* ===========================================================
   _smoke_ios_reports.cjs — iPhone 12 两条反馈（2026-12-02）
   ------------------------------------------------------------
   ① 「底部导航栏点了加号只出现发图片的按钮」
      先量（_scratch/xz_ios_dock_probe.cjs）：出厂态 #cxNavPop 六枚都在（2026-12-02 曾追加一枚「粘贴文字」成七枚，2026-12-03 按用户口径撤掉，回到六枚）；
      打开精简入口（html[data-perm-lean="1"]）后，老规则把 cards/gift/takeout/rp/ask
      五枚一起藏了，只剩最左那枚「发图片」——一枚钮占满整条胶囊，看着像坏了。
      口径改成：精简入口收常驻那一排与抽屉目录；「+」是用户自己点的，弹出层照旧给全部。
   ② 「后台弹窗按测试没反应」
      #stBgTest 就在消息提醒整页面板里，而 fg() 遇到 .ov 在位会「让路」返回 null，
      于是按下去一条横幅都画不出来。test()/处理函数改走 force，绕开让路。

   守这几件事（源码 6 项 + 运行期 8 项 + 零异常）：
     A. 源码：fg 的 force 分支／test 带 force／处理函数 'fg' 早退＋force／CSS v281 三条；
     B. 运行期：出厂弹出层六枚／精简入口下弹出层六枚＋常驻行收起＋外卖面板可开／
        面板开着点「测一下」真弹一条横幅（且只一条）／关掉面板后 fg 照旧；
     C. 零未捕获异常。
   跑法：node tools/_smoke_ios_reports.cjs（自起 8997 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8997;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-iosrep-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const notifySrc = fs.readFileSync(path.join(ROOT, 'js/notify.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('fg 的让路有 force 出口', /if \(!o\.force && layerBusy\(\)\) return null;/.test(notifySrc));
  ok('test() 前台横幅带 force', /uid: 'test', force: true/.test(notifySrc));
  ok('测一下：fg 结果早退不叠第二条', /\n\s+if \(r === 'fg'\) return;/.test(appSrc));
  ok('测一下：结果横幅带 force', /XZ\.notify\.fg\(\{ title: '通知测试', body: msg, force: true \}\)/.test(appSrc));
  ok('CSS v281 段在', /v281 · 精简入口下「\+」仍请出整排功能/.test(cssSrc));
  ok('CSS：外卖放行带 !important', /\.cx \.cx-nav-pop \[data-act="takeout"\]\{display:grid !important\}/.test(cssSrc));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=390,844', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 160; i++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('#cxInput')`)) { ready = true; break; }
      await sleep(200);
    }
    ok('聊天页已挂载', ready);
    if (!ready) throw new Error('32 秒内没挂起来');
    await ev(`(function(){ try{ var ok=document.querySelector('.hello-ok'); if(ok) ok.click(); }catch(e){}
      try{ XZ.confirmClose && XZ.confirmClose(); }catch(e){} return 1; })()`);
    await sleep(1200);

    /* ---------- B. 运行期 ---------- */
    console.log('\n[B] 运行期');
    const popActs = () => ev(`(function(){
      var p=document.querySelector('#cxNavPop'); if(!p) return null;
      return Array.prototype.map.call(p.children,function(b){
        return b.getAttribute('data-act')+':'+getComputedStyle(b).display;
      });
    })()`);
    await ev(`(function(){ document.querySelector('[data-act="image"]').click(); return 1; })()`);
    await sleep(280);
    const base = await popActs();
    ok('出厂：弹出层七枚都在（含拍照）', Array.isArray(base) && base.length === 7 &&
      base.every(x => /:grid$/.test(x)), JSON.stringify(base));
    await ev(`(function(){ document.querySelector('#cxNavPop').hidden = true; XZ.permSet('lean', true); return 1; })()`);
    await sleep(260);
    await ev(`(function(){ document.querySelector('[data-act="image"]').click(); return 1; })()`);
    await sleep(280);
    const leanPop = await popActs();
    ok('精简入口：弹出层七枚仍都在（含拍照）', Array.isArray(leanPop) && leanPop.length === 7 &&
      leanPop.every(x => /:grid$/.test(x)), JSON.stringify(leanPop));
    ok('精简入口：常驻那一排整行收起',
      await ev(`getComputedStyle(document.querySelector('.cx-nav:not(.cx-nav-pop)')).display === 'none'`));
    ok('精简入口：外卖面板可以开',
      await ev(`getComputedStyle(document.querySelector('#takeoutPanel')).display !== 'none'`));
    ok('精简入口：+ / 表情包照旧在',
      await ev(`getComputedStyle(document.querySelector('.composer-row [data-act="image"]')).display !== 'none' &&
        getComputedStyle(document.querySelector('.composer-row [data-act="sticker"]')).display !== 'none'`));

    /* 恢复出厂（这个 profile 是本量具自己的，别把 lean 留进后面的面板段） */
    await ev(`(function(){ XZ.permSet('lean', false); document.querySelector('#cxNavPop').hidden = true; return 1; })()`);
    await sleep(220);

    await ev(`XZ.openNotifySettings();1`);
    await sleep(700);
    ok('消息提醒面板打开、测一下找得到', await ev(`!!document.querySelector('#stBgTest')`));
    await ev(`document.querySelector('#stBgTest').click();1`);
    await sleep(400);
    const t1 = await ev(`(function(){
      var els=document.querySelectorAll('.fg');
      return { n:els.length, tx:(els[0]&&els[0].querySelector('.fg-tx')||{}).textContent||'',
               nm:(els[0]&&els[0].querySelector('.fg-nm')||{}).textContent||'' };
    })()`);
    ok('面板开着按测一下：真弹出一条横幅', t1.n === 1, JSON.stringify(t1));
    ok('横幅是「通知测试」那一句', t1.nm === '通知测试' && t1.tx.indexOf('前台横幅') >= 0, t1.tx);
    ok('只弹一条，不叠第二条', t1.n === 1, 'n=' + t1.n);

    await ev(`(function(){ XZ.closeSheet && XZ.closeSheet(); return 1; })()`);
    await sleep(600);
    const t2 = await ev(`(function(){ var el=XZ.notify.fg({title:'通知测试',body:'无面板前的最后一条',uid:'probe2'}); return !!el; })()`);
    ok('关掉面板后 fg 照旧画得出来', t2 === true);

    /* ---------- C. 异常 ---------- */
    console.log('\n[C] 异常');
    ok('零未捕获异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } finally {
    killAll();
    await sleep(300);
  }

  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
