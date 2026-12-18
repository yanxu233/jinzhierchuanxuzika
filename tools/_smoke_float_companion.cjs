/* ===========================================================
   _smoke_float_companion.cjs — 小窗三种陪伴样子（2026-12-05）
   用户：「序字卡的悬浮框要更多陪伴模式，不同模式，比如联系人的监视状态」。
   守这几件事：
     A. 源码：六档白名单同口径；floatCompanionOf 三份正文；载荷带 watch/breathe/night；
        网页站内小窗有陪伴 DOM 与绘制；设置六枚模式钮；CSS v359；Java 六档与陪伴窗；
     B. 运行期：watch 报「正在翻看 · 还剩 N 分钟」；关闭监视报「监视关着」；
        隐私档不署名；breathe 有呼吸动画且不塞气泡；night 报时长；
     C. 设置里六枚钮真能切档、切换后浮窗跟着换；
     D. 「只在新消息时」不会收起陪伴样子（反向：聊天档会收）；
     E. 全程零异常。
   跑法：node tools/_smoke_float_companion.cjs（自起 8875 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8875;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-floatcomp-' + Date.now());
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
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const javaSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const chgSrc = fs.readFileSync(path.join(ROOT, 'js/changelog.js'), 'utf8');
  const manifestSrc = fs.readFileSync(path.join(ROOT, 'tools/shell-manifest.json'), 'utf8');

  ok('六档白名单同口径', /XZ\.FLOAT_MODES = \['chat', 'caption', 'card', 'watch', 'breathe', 'night'\]/.test(appSrc));
  ok('getter / setter 都吃这份白名单',
    /apkChoice\(KEY_APK_FLOAT_MODE, XZ\.FLOAT_MODES, 'chat'\)/.test(appSrc) &&
    /apkChoiceSet\(KEY_APK_FLOAT_MODE, v, XZ\.FLOAT_MODES, 'chat'\)/.test(appSrc));
  ok('floatCompanionOf 交 watch/breathe/night 三份', /return \{ watch: w, breathe: b, night: n \};/.test(appSrc) &&
    /function floatCompanionOf\(cid, lock\)/.test(appSrc));
  ok('载荷带陪伴字段', /watch: comp\.watch,[\s\S]{0,120}breathe: comp\.breathe,[\s\S]{0,120}breatheLines: comp\.breathe\.lines,[\s\S]{0,80}night: comp\.night,/.test(appSrc));
  ok('网页站内窗有陪伴 DOM', /class="wf-comp-ava"/.test(appSrc) && /class="wf-halo"/.test(appSrc) &&
    /class="wf-comp-t"/.test(appSrc) && /class="wf-comp-s"/.test(appSrc));
  ok('网页站内窗按三档画正文', /mode === 'watch' \|\| mode === 'breathe' \|\| mode === 'night'/.test(appSrc));
  ok('设置面板六枚模式钮', (appSrc.match(/data-cf-mode="/g) || []).length === 6);
  ok('陪伴样子不受「只在新消息时」收起',
    /when === 'new' && !unread && !pend && !wfCompanion/.test(appSrc) &&
    /XZ\.apkFloatWhen\(\) === 'new' && !callLive && !cComp/.test(appSrc));
  ok('CSS v359 段', cssSrc.includes('v359 · 小窗三种陪伴样子'));
  ok('CSS：陪伴窗与呼吸动画', /\.wf--watch \.wf-comp,/.test(cssSrc) && /@keyframes wf-breathe/.test(cssSrc) &&
    /\.wf--breathe \.wf-halo\{animation:wf-breathe/.test(cssSrc));
  ok('CSS：设置三枚线条图标', /\.xf-mi--watch::before/.test(cssSrc) && /\.xf-mi--breathe::before/.test(cssSrc) && /\.xf-mi--night::before/.test(cssSrc));
  ok('Java：normMode 收三种陪伴', /"watch"\.equals\(m\) \|\| "breathe"\.equals\(m\) \|\| "night"\.equals\(m\)/.test(javaSrc));
  ok('Java：陪伴窗与呼吸钟', /private void buildCompanion\(\)/.test(javaSrc) && /private void paintCompanion\(\)/.test(javaSrc) &&
    /private final Runnable breatheTick/.test(javaSrc) && /private void startBreatheHalo\(\)/.test(javaSrc));
  ok('Java：tap 进聊天', /"night"\.equals\(mode\)\) openMainChat\(\);/.test(javaSrc));
  /* ⚠ 不写死版本号与戳（并行线会接着抬号）：只钉「这一版的 changelog 条目在」
     与「index 的 ?v= 跟壳清单同一代」两件事。 */
  ok('版本记录与资源戳一致',
    /v: '0\.3\.500'/.test(chgSrc) &&
    Number((idxSrc.match(/\?v=(\d+)/) || [])[1]) === Number((manifestSrc.match(/"assetVersion":\s*(\d+)/) || [])[1] || -1));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,760', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  process.on('exit', killAll);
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
    /* ⚠ 这台机器上 Chrome 会带一个策略扩展（chrome-extension://…/audio.html，type 也是 page）：
       直接取第一枚 page 会连到扩展页，导航与 evaluate 都静默不响应。只认 about:blank 或 http。 */
    const page = (list || []).find(t => t.type === 'page' && t.url === 'about:blank') ||
      (list || []).find(t => t.type === 'page' && !/^(chrome|devtools|chrome-extension):/.test(t.url));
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
    const send = (method, params) => new Promise((res, rej) => {
      const mid = ++id; waits.set(mid, res);
      setTimeout(() => { if (waits.has(mid)) { waits.delete(mid); rej(new Error('CDP timeout: ' + method)); } }, 8000);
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
      if (await ev(`typeof XZ === 'object' && !!XZ.data && !!XZ.contacts`)) { ready = true; break; }
      await sleep(200);
    }
    ok('页面启动', ready);
    if (!ready) throw new Error('页面 32 秒内没起来');
    await ev(`(function(){ try{ XZ.gate&&XZ.gate.open&&XZ.gate.open(); }catch(e){}
      var ok=document.querySelector('.hello-ok'); if(ok) ok.click();
      try{ XZ.confirmClose&&XZ.confirmClose(); }catch(e){}
      return 1; })()`);
    await sleep(1200);

    const setup = await ev(`(function(){
      try{ localStorage.setItem('xuzika-chatfloat','1'); localStorage.setItem('xuzika-chatfloat-when','always'); }catch(e){}
      XZ.apkFloatSet(true);
      var cid = XZ.data.activeChat || (XZ.contacts()[0]||{}).id;
      if(!cid) return {err:'no cid'};
      XZ.switchContact && XZ.switchContact(cid);
      if(!XZ.chat(cid).msgs.length) XZ.quickSay(cid, '在吗');
      /* 监视开着、这一位正在翻看（真的走 watchStartNow，让它顺手种一条 seen） */
      XZ.watchSet({ on: true });
      XZ.watchOnSet(cid, true);
      XZ.watchStartNow(cid);
      /* 种一条确定的「最近看到」：不然新会话里 seed 抽不到旧话，副行只剩剩余分钟。 */
      XZ.watchMarkSeen({ kind: 'old', cid: cid, text: '翻了你早前说过的话' }, cid);
      XZ.apkFloatSetMode('watch');
      XZ.go('shop');
      XZ.webFloatSync && XZ.webFloatSync();
      return {cid:cid, peeking: !!(XZ.watchOn && XZ.watchOn(cid)), seen: XZ.watchSeenText ? XZ.watchSeenText(cid) : ''};
    })()`);
    await sleep(1500);
    ok('监视已进入翻看窗（前置条件）', !!setup && setup.peeking === true, JSON.stringify(setup));

    const readComp = () => ev(`(function(){
      var el=document.getElementById('xzWebFloat');
      if(!el) return null;
      var comp=el.querySelector('.wf-comp');
      return {cls:el.className, disp:getComputedStyle(el).display,
        compDisp:comp?getComputedStyle(comp).display:'',
        t:(el.querySelector('.wf-comp-t')||{}).textContent||'',
        s:(el.querySelector('.wf-comp-s')||{}).textContent||'',
        chatDisp:(function(){var c=el.querySelector('.wf-chat');return c?getComputedStyle(c).display:'';})(),
        haloAnim:(function(){var h=el.querySelector('.wf-halo');return h?getComputedStyle(h).animationName:'';})(),
        bubs:el.querySelectorAll('.wf-bub').length};
    })()`);
    const pushFloat = () => ev(`(function(){ XZ.webFloatSync && XZ.webFloatSync(); return 1; })()`);

    console.log('\n[B] 三种陪伴样子');
    let c = await readComp();
    ok('watch 档浮窗在、正文是陪伴块', !!c && c.cls.indexOf('wf--watch') >= 0 && c.compDisp === 'flex', c && c.cls);
    ok('watch 报「正在翻看 · 还剩 N 分钟」', !!c && /正在翻看/.test(c.t) && /还剩\s*\d+\s*分钟/.test(c.s), c && (c.t + ' | ' + c.s));
    ok('watch 不画聊天气泡', !!c && c.chatDisp === 'none' && c.bubs === 0);
    ok('watch 副行带「最近看到」', !!c && /翻了你早前说过的话/.test(c.s), c && c.s);

    await ev(`(function(){ XZ.apkFloatSetMode('breathe'); XZ.go('shop'); XZ.webFloatSync(); return 1; })()`);
    await sleep(600);
    c = await readComp();
    const breathePool = ['这么晚还没睡', '别熬太久，我在', '忙完这点就睡吧', '夜里安静，我陪你',
      '早，慢慢来', '醒这么早', '先喝点水再忙', '今天也不用太用力',
      '我在', '忙你的，我就在旁边', '累了就停一下', '想说什么随时',
      '忙完了吗', '今天辛苦了', '晚点也陪你', '回来就好'];
    ok('breathe 档切过去了', !!c && c.cls.indexOf('wf--breathe') >= 0);
    ok('breathe 第一行是钟点短句', !!c && breathePool.indexOf(c.t) >= 0, c && c.t);
    ok('breathe 头像真在呼吸（animation-name=wf-breathe）', !!c && c.haloAnim === 'wf-breathe', c && c.haloAnim);
    ok('breathe 第二行不空', !!c && !!c.s, c && c.s);

    await ev(`(function(){ XZ.apkFloatSetMode('night'); XZ.go('shop'); XZ.webFloatSync(); return 1; })()`);
    await sleep(600);
    c = await readComp();
    const expectNight = await ev(`(function(){ var h=new Date().getHours(); return (h>=23||h<5)?'陪你熬着':'夜里见'; })()`);
    ok('night 档切过去了', !!c && c.cls.indexOf('wf--night') >= 0);
    ok('night 标题按钟点（陪你熬着 / 夜里见）', !!c && c.t === expectNight, c && (c.t + ' 期望 ' + expectNight));
    ok('night 报今天用了多久', !!c && /今天/.test(c.s) && /(分钟|小时|还没怎么用)/.test(c.s), c && c.s);

    console.log('\n[C] 监视关闭 / 隐私档');
    await ev(`(function(){ XZ.apkFloatSetMode('watch'); XZ.watchSet({on:false}); XZ.go('shop'); XZ.webFloatSync(); return 1; })()`);
    await sleep(500);
    c = await readComp();
    ok('监视关着时说实话', !!c && c.t.indexOf('监视关着') >= 0, c && (c.t + ' | ' + c.s));
    await ev(`(function(){ XZ.watchSet({on:true}); XZ.data.settings.notifyLock='hidden'; XZ.touch(); XZ.go('shop'); XZ.webFloatSync(); return 1; })()`);
    await sleep(500);
    c = await readComp();
    ok('隐私档不署名', !!c && c.t === '在看着你' && c.s.indexOf('隐私') >= 0, c && (c.t + ' | ' + c.s));
    await ev(`(function(){ XZ.data.settings.notifyLock='full'; XZ.touch();
      XZ.watchStartNow(${JSON.stringify(setup.cid)});
      XZ.watchMarkSeen({ kind: 'old', cid: ${JSON.stringify(setup.cid)}, text: '翻了你早前说过的话' }, ${JSON.stringify(setup.cid)});
      XZ.go('shop'); XZ.webFloatSync(); return 1; })()`);
    await sleep(500);

    console.log('\n[D] 设置面板与「只在新消息时」');
    const panel = await ev(`(function(){
      if(XZ.closeSheet) XZ.closeSheet();
      XZ.openChatFloatPanel();
      var btns=document.querySelectorAll('#cfMode [data-cf-mode]').length;
      var b=document.querySelector('#cfMode [data-cf-mode="night"]');
      if(b) b.click();
      return {n:btns, mode:XZ.apkFloatMode(), mock:(document.querySelector('.cf-mock')||{}).className||''};
    })()`);
    ok('设置里六枚模式钮', panel && panel.n === 6, panel && ('n=' + panel.n));
    ok('点「夜间陪你」真落账并换预览', !!panel && panel.mode === 'night' && /cf-mock--night/.test(panel.mock), panel && panel.mode);
    await ev(`(function(){ if(XZ.closeSheet) XZ.closeSheet(); return 1; })()`);

    /* 只在新消息时：陪伴档照样浮；聊天档（没有未读）收起 */
    await ev(`(function(){
      localStorage.setItem('xuzika-chatfloat-when','new');
      try{ var cid=(XZ.data.activeChat||''); XZ.markChatSeen&&XZ.markChatSeen(cid); }catch(e){}
      XZ.apkFloatSetMode('breathe'); XZ.go('shop'); XZ.webFloatSync(); return 1;
    })()`);
    await sleep(900);
    let vis = await ev(`(function(){ var el=document.getElementById('xzWebFloat'); return !!el && getComputedStyle(el).display!=='none'; })()`);
    ok('「只在新消息时」不收起陪伴样子', vis === true);
    await ev(`(function(){
      /* 反向对照要确定「没有未读、也没有排着的回话」：前面 quickSay 的答复可能刚到，
         不先结清这一拍就会因为真有一条未读而浮出来（与「不收起陪伴」无关）。 */
      var cid=(XZ.data.activeChat||'');
      try{ XZ.data.cxReplyAtByCid={}; }catch(e){}
      XZ.markChatSeen && XZ.markChatSeen(cid);
      XZ.apkFloatSetMode('chat'); XZ.go('shop'); XZ.webFloatSync(); return 1;
    })()`);
    await sleep(900);
    vis = await ev(`(function(){ var el=document.getElementById('xzWebFloat'); return !!el && getComputedStyle(el).display!=='none'; })()`);
    ok('反向：聊天档没有未读时照样收', vis === false);

    console.log('\n[E] 异常');
    ok('零未捕获异常', errs.length === 0, errs.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    killAll();
  }
})().catch((e) => { console.error(e); process.exit(1); });
