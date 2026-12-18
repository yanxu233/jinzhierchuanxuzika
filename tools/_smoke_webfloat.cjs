/* ===========================================================
   _smoke_webfloat.cjs — 网页版站内小窗：上滚不被拉回 · 吃美化令牌 · 键盘上方留位
   （2026-12-02，用户：IQOO Neo7 · 雨见浏览器）
   用户报三件事：
     ① 小窗里无法向上滚动查看之前的消息；
     ② 小窗时设置的美化不显示；
     ③ 输入信息的时候输入栏有时候会遮住最后一条消息。

   守这几件事：
     A. 源码：重画按内容签名去抖、贴底才跟随、美化令牌/壁纸进小窗、可见区夹高度；
     B. 运行期：上滚两拍仍在原位；没新消息时不重建 DOM；翻历史时来新消息不跳回底部；
        贴底时来新消息继续贴底；美化变量真的落到气泡上；壁纸铺进聊天区；
     C. 键盘：合成 focus（无头页面拿不到真实 focus 事件）→ 视口压到 320 高，
        小窗整个在键盘上方、输入栏可见、贴底露出最后一条；
     D. 全程零异常。
   跑法：node tools/_smoke_webfloat.cjs（自起 8861 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8861;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-webfloat-' + Date.now());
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
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  /* 2026-12-04：js/app.js 是从发布包找回、经 esbuild 格式化的一份（见 AGENTS 磁盘事故那段）——
     这些守卫原来钉的是可读源码的名字（wfBodySig / wfFollow / wfApplyLook / wfViewBox…），
     现在全部改成认**结构**：字符串字面量、类名、算式（`scrollTop < 48`、`Math.max(150, Math.min(… - 24))`）。
     这样可读源码回来时也照样成立。 */
  ok('重画按签名去抖（sig !== 上一份签名）',
    /["']\|["'] \+[\s\S]{0,220}if \([\w$]+ !== [\w$]+\) \{/.test(appSrc));
  ok('贴底跟随态存在（签名/来源/跟随三个初值）',
    /var [\w$]+ = ["']{2}, [\w$]+ = ["']{2}, [\w$]+ = true/.test(appSrc));
  ok('滚动监听更新跟随态',
    /addEventListener\(["']scroll["'][\s\S]{0,220}scrollHeight - [\w$.]+clientHeight - [\w$.]+scrollTop\)? < 48/.test(appSrc));
  ok('内容没变不重写 DOM', !/body\.innerHTML = html;\s*body\.scrollTop = body\.scrollHeight;/.test(appSrc));
  ok('翻历史时来消息保留原位置',
    /scrollTop = [\w$]+[\s\S]{0,160}?= false/.test(appSrc));
  ok('小窗吃美化令牌（--msg-in-bg 随这一位走）',
    /["']--msg-in-bg["'], [\w$]+ \? [\w$.]+\.bg : null/.test(appSrc));
  ok('小窗气泡带 .msg-bubble/.msg 类（自定义方案可铺）',
    /class="wf-bub msg-bubble"/.test(appSrc) &&
    /wf-row--["'] \+ \(?[\w$]+ \? ["']me["'] : ["']ta["']\) \+ ["'] msg ["']/.test(appSrc));
  ok('bubCssApply 同时铺 #xzWebFloat', /scopeRules\(s, '#xzWebFloat', cardBubGuard\(\)\)/.test(coreSrc));
  ok('可见区按 visualViewport 夹', /visualViewport[\s\S]{0,300}offsetTop[\s\S]{0,120}offsetLeft/.test(appSrc));
  ok('聚焦时整窗挪到可见区左上并夹高度',
    /if \(focusFit && mode === 'chat'\) \{[\s\S]{0,200}Math\.max\(150, Math\.min\(/.test(appSrc) ||
    /&& [\w$]+ === ["']chat["'] && \([\s\S]{0,120}Math\.max\(150, Math\.min\(/.test(appSrc));
  ok('键盘/窗口变化会重画',
    /addEventListener\(["']xz:vp["'][\s\S]{0,200}addEventListener\(["']resize["']/.test(appSrc));
  ok('CSS v278 段存在', cssSrc.includes('v278 · 网页版站内小窗'));
  ok('CSS：TA 气泡走 --msg-in-bg / --msg-in-ink', /\.wf-bub\{[\s\S]{0,400}var\(--msg-in-bg/.test(cssSrc) && /var\(--msg-in-ink/.test(cssSrc));
  ok('CSS：我气泡走 --msg-out-bg / --msg-out-ink', /\.wf-row--me \.wf-bub\{[\s\S]{0,300}var\(--msg-out-bg/.test(cssSrc));
  ok('CSS：圆角走 --chat-bubble-radius', /\.wf-bub\{[\s\S]{0,400}border-radius:var\(--chat-bubble-radius/.test(cssSrc));
  ok('CSS：聊天区铺 --cx-img 壁纸', /\.wf-body\{[\s\S]{0,300}var\(--cx-img,none\)/.test(cssSrc));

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
    /* 2026-12-05：有的机器 Chrome 会带一个 chrome-extension://…/audio.html（type 也是 page），
       取第一枚 page 会连到扩展页，导航与 evaluate 都不响应。只认 about:blank 或 http。 */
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
      if (await ev(`typeof XZ === 'object' && !!XZ.data`)) { ready = true; break; }
      await sleep(200);
    }
    ok('页面启动', ready);
    if (!ready) throw new Error('页面 32 秒内没起来');
    await ev(`(function(){ try{ XZ.gate&&XZ.gate.open&&XZ.gate.open(); }catch(e){}
      var ok=document.querySelector('.hello-ok'); if(ok) ok.click();
      try{ XZ.confirmClose&&XZ.confirmClose(); }catch(e){}
      return 1; })()`);
    await sleep(1200);

    /* 开小窗、造一段够长的聊天、去商城页让小窗浮出来 */
    const setup = await ev(`(function(){
      try{ localStorage.setItem('xuzika-chatfloat','1'); }catch(e){}
      try{ XZ.apkFloatSetMode('chat'); }catch(e){}
      var cid = XZ.data.activeChat || (XZ.contacts()[0]||{}).id;
      if(!cid) return {err:'no cid'};
      XZ.switchContact && XZ.switchContact(cid);
      for(var i=0;i<22;i++){ XZ.quickSay && XZ.quickSay(cid, '历史消息第'+i+'条，用来确认小窗能否向上翻'); }
      try{ XZ.data.cxReplyAtByCid = {}; }catch(e){}
      try{ XZ.cxReplay = function(){}; }catch(e){}
      XZ.go('shop');
      XZ.webFloatSync && XZ.webFloatSync();
      return {cid:cid};
    })()`);
    await sleep(1400);
    const base = await ev(`(function(){
      var el=document.getElementById('xzWebFloat');
      if(!el) return null;
      var body=el.querySelector('.wf-body');
      return {cls:el.className, disp:getComputedStyle(el).display,
        nBub:el.querySelectorAll('.wf-bub').length,
        bodyH:body.clientHeight, bodySH:body.scrollHeight, top:body.scrollTop};
    })()`);
    ok('小窗已浮出且是聊天档', !!base && base.cls.indexOf('wf--chat') >= 0, base && base.cls);
    ok('聊天区有内容', !!base && base.nBub > 5, base && ('nBub=' + base.nBub));
    ok('初始贴底', !!base && (base.bodySH - base.bodyH - base.top) < 48);
    if (!base) throw new Error('小窗没浮出来');

    /* ---------- B. 上滚 / 重画 / 美化 ---------- */
    console.log('\n[B] 上滚与重画');
    await ev(`(function(){ var b=document.querySelector('#xzWebFloat .wf-body'); b.scrollTop=40; return b.scrollTop; })()`);
    const nodeId = await ev(`(function(){ window.__wfFirst = document.querySelector('#xzWebFloat .wf-bub'); return window.__wfFirst ? window.__wfFirst.textContent.slice(0,8) : ''; })()`);
    void nodeId;
    /* 同一刻连着重画：先把可能变化的「正在输入」清掉走一拍，再连画两次——
       内容签名没变就该一个节点都不换。 */
    const sameTick = await ev(`(function(){
      try{ XZ.data.cxReplyAtByCid = {}; }catch(e){}
      XZ.webFloatSync();
      var mid = document.querySelector('#xzWebFloat .wf-bub');
      XZ.webFloatSync(); XZ.webFloatSync();
      return {same: document.querySelector('#xzWebFloat .wf-bub') === mid};
    })()`);
    await sleep(1800);   /* 走过两拍 700ms tick */
    const afterScroll = await ev(`(function(){
      var b=document.querySelector('#xzWebFloat .wf-body');
      return {top:b.scrollTop};
    })()`);
    ok('上滚两拍后仍在原位（不再被拉回底部）', Math.abs(afterScroll.top - 40) <= 2, 'top=' + afterScroll.top);
    ok('没有新消息时不重建 DOM 节点', sameTick.same === true, JSON.stringify(sameTick));

    /* 翻历史时来一条新消息：不清签名就停在原处（内容重建但 keepTop 保留） */
    const beforeTop = afterScroll.top;
    await ev(`(function(){ var cid=XZ.data.activeChat; XZ.quickSay(cid,'翻历史时来的新消息'); try{ XZ.data.cxReplyAtByCid={}; }catch(e){} return 1; })()`);
    await sleep(900);
    const afterNew = await ev(`(function(){ var b=document.querySelector('#xzWebFloat .wf-body'); return {top:b.scrollTop, gap:b.scrollHeight-b.clientHeight-b.scrollTop}; })()`);
    ok('翻历史时来新消息不跳回底部', Math.abs(afterNew.top - beforeTop) <= 4 && afterNew.gap > 100, JSON.stringify(afterNew));

    /* 滚回底部后，再来一条要跟着到底 */
    await ev(`(function(){ var b=document.querySelector('#xzWebFloat .wf-body'); b.scrollTop=b.scrollHeight; return 1; })()`);
    await sleep(200);
    await ev(`(function(){ var cid=XZ.data.activeChat; XZ.quickSay(cid,'贴底时来的新消息'); try{ XZ.data.cxReplyAtByCid={}; }catch(e){} return 1; })()`);
    await sleep(900);
    const followRes = await ev(`(function(){ var b=document.querySelector('#xzWebFloat .wf-body'); return {gap:b.scrollHeight-b.clientHeight-b.scrollTop}; })()`);
    ok('贴底时来新消息继续贴底', followRes.gap <= 48, 'gap=' + Math.round(followRes.gap));

    console.log('\n[C] 美化令牌');
    await ev(`(function(){
      document.documentElement.style.setProperty('--msg-in-bg','rgb(1,2,3)');
      document.documentElement.style.setProperty('--msg-in-ink','rgb(4,5,6)');
      document.documentElement.style.setProperty('--msg-out-bg','rgb(7,8,9)');
      document.documentElement.style.setProperty('--chat-bubble-radius','7px');
      document.documentElement.style.setProperty('--bub-op','100%');
      XZ.webFloatSync && XZ.webFloatSync();
      return 1;
    })()`);
    await sleep(200);
    const beauty = await ev(`(function(){
      var el=document.getElementById('xzWebFloat');
      var ta=el.querySelector('.wf-row--ta .wf-bub'), me=el.querySelector('.wf-row--me .wf-bub');
      if(!ta||!me) return null;
      return {taBg:getComputedStyle(ta).backgroundColor, taInk:getComputedStyle(ta).color,
        meBg:getComputedStyle(me).backgroundColor, rad:getComputedStyle(ta).borderRadius};
    })()`);
    /* Chrome 把 color-mix 算成 color(srgb …)，两种写法都收。 */
    const chan = (s) => {
      let m = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(String(s));
      if (m) return [+m[1], +m[2], +m[3]];
      m = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(String(s));
      if (m) return [Math.round(m[1] * 255), Math.round(m[2] * 255), Math.round(m[3] * 255)];
      return null;
    };
    const nearRgb = (s, r, g, b) => {
      const c = chan(s);
      return !!c && Math.abs(c[0] - r) <= 1 && Math.abs(c[1] - g) <= 1 && Math.abs(c[2] - b) <= 1;
    };
    ok('TA 气泡底色跟 --msg-in-bg', !!beauty && nearRgb(beauty.taBg, 1, 2, 3), beauty && beauty.taBg);
    ok('TA 气泡字色跟 --msg-in-ink', !!beauty && /^rgb\(4, 5, 6\)/.test(beauty.taInk), beauty && beauty.taInk);
    ok('我气泡底色跟 --msg-out-bg', !!beauty && nearRgb(beauty.meBg, 7, 8, 9), beauty && beauty.meBg);
    ok('气泡圆角跟 --chat-bubble-radius', !!beauty && beauty.rad === '7px', beauty && beauty.rad);

    const wall = await ev(`(function(){
      var u='url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%278%27 height=%278%27%3E%3Crect width=%278%27 height=%278%27 fill=%27%23abcdef%27/%3E%3C/svg%3E")';
      document.documentElement.style.setProperty('--cx-img', u);
      XZ.webFloatSync && XZ.webFloatSync();
      var b=document.querySelector('#xzWebFloat .wf-body');
      var bg=getComputedStyle(b).backgroundImage;
      return {has: bg.indexOf('abcdef') >= 0 || bg.indexOf('data:image/svg') >= 0, bg: bg.slice(0,80)};
    })()`);
    ok('壁纸铺进小窗聊天区', wall.has === true, wall.bg);

    /* ---------- D. 键盘 / 矮窗 ---------- */
    console.log('\n[D] 键盘与矮窗');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 760, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    await ev(`(function(){
      var el=document.getElementById('xzWebFloat'); var i=el.querySelector('.wf-input');
      /* 无头页面拿不到真实 focus 事件（文档没有焦点）：合成一次走同一条处理器。 */
      i.focus(); i.dispatchEvent(new Event('focus'));
      return 1;
    })()`);
    await sleep(300);
    const focused = await ev(`(function(){ var el=document.getElementById('xzWebFloat'); var r=el.getBoundingClientRect(); return {t:Math.round(r.top), l:Math.round(r.left)}; })()`);
    ok('聚焦后整窗挪到可见区左上', focused.t <= 16 && focused.l <= 16, JSON.stringify(focused));

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 320, deviceScaleFactor: 2, mobile: true });
    await sleep(1200);
    const kb = await ev(`(function(){
      var el=document.getElementById('xzWebFloat');
      var inp=el.querySelector('.wf-in'), body=el.querySelector('.wf-body');
      var r=el.getBoundingClientRect(), ri=inp.getBoundingClientRect();
      return {vw:innerWidth, vh:innerHeight,
        float:{t:Math.round(r.top), b:Math.round(r.bottom), h:Math.round(r.height)},
        input:{t:Math.round(ri.top), b:Math.round(ri.bottom)},
        gap:Math.round(body.scrollHeight-body.clientHeight-body.scrollTop)};
    })()`);
    ok('小窗整个在键盘上方', kb.float.b <= kb.vh && kb.float.t >= 0, JSON.stringify(kb.float) + ' vh=' + kb.vh);
    ok('输入栏在键盘上方可见', kb.input.b <= kb.vh && kb.input.t >= 0, JSON.stringify(kb.input));
    ok('键盘弹起后仍贴底露出最后一条', kb.gap <= 48, 'gap=' + kb.gap);
    ok('高度夹到可见区内', kb.float.h <= kb.vh - 20, 'h=' + kb.float.h);

    /* 失焦复原 */
    await ev(`(function(){ var i=document.querySelector('#xzWebFloat .wf-input'); i.dispatchEvent(new Event('blur')); return 1; })()`);
    await send('Emulation.clearDeviceMetricsOverride');
    await sleep(500);
    const blurred = await ev(`(function(){ var el=document.getElementById('xzWebFloat'); var r=el.getBoundingClientRect(); return {t:Math.round(r.top), b:Math.round(r.bottom), vh:innerHeight}; })()`);
    ok('失焦后回到原位（不再钉在左上）', blurred.t > 16, JSON.stringify(blurred));

    ok('全程零异常', errs.length === 0, errs.length ? errs.slice(0, 2).join(' | ') : '0');
  } finally {
    killAll();
  }
  console.log('\n===== ' + pass + ' pass / ' + fail + ' fail =====');
  if (fail) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
