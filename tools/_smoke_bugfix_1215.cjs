/* ===========================================================
   _smoke_bugfix_1215.cjs — 2026-12-15 多机型反馈修复回归
   跑法：node tools/_smoke_bugfix_1215.cjs（自起 9003，不占常用口）

   覆盖这一轮改到的根因：
   1. 外卖橱窗卡 SVG 源码被转义（三台设备都见）／外卖卡状态卡在「接单中」
   2. 聊天美化挑的 TA 气泡色被装扮池内联变量压住；自定义气泡 CSS 被冬季霜玻璃压住
   3. 上传气泡 CSS 含 font-size 把字号压小（v312 守护）
   4. 从美化设置返回天气消失（预览克隆里也有 .view.cx，天气层被搬进克隆里）
   5. 夜间邀请卡白底白字（冬季霜玻璃规则要排除 .invitec）
   6. 引用跳转的 .msg-hit 被别的 xz:data 重画冲掉
   7. 未来时间戳的消息让未读永远清不掉；日程 nextAt 拨回过去导致刷屏
   8. 网页小窗拖动被 700ms 同步重画拽回；心形特效关键帧在旧 Safari 里的写法
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 9003;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-smoke-bugfix1215-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const lum = (c) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || '') ||
    /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(c || '');
  if (!m) return -1;
  const arr = /color\(srgb/.test(c) ? [+m[1] * 255, +m[2] * 255, +m[3] * 255] : [+m[1], +m[2], +m[3]];
  return arr[0] * .299 + arr[1] * .587 + arr[2] * .114;
};

(async () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  const vcSrc = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const winterSrc = fs.readFileSync(path.join(ROOT, 'js', 'winter.js'), 'utf8');
  const sparksSrc = fs.readFileSync(path.join(ROOT, 'js', 'sparks.js'), 'utf8');
  const mediaSrc = fs.readFileSync(path.join(ROOT, 'js', 'media.js'), 'utf8');
  const artSrc = fs.readFileSync(path.join(ROOT, 'js', 'takeout-art.js'), 'utf8');
  const winterCss = fs.readFileSync(path.join(ROOT, 'css', 'winter.css'), 'utf8');
  const mvCss = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const javaSrc = fs.readFileSync(path.join(ROOT, 'android-app', 'android', 'app', 'src', 'main', 'java', 'com', 'xuzika', 'app', 'XzChatFloat.java'), 'utf8');

  console.log('\n[1] 静态：根因都在位');
  ok('外卖橱窗卡店招图标不再套 XZ.esc', !/XZ\.esc\(wShop \? XZ\.takeoutMotifIcon/.test(vcSrc) && /wShop \? XZ\.takeoutMotifIcon\(wShop\) : '🍱'/.test(vcSrc));
  ok('takeout-art 不再有 ry="undefined"', artSrc.indexOf('ry="undefined"') < 0);
  ok('天气层只认 #stage > .view.cx（不搬进预览克隆）', /#stage > \.view\.cx/.test(winterSrc) && winterSrc.indexOf("'#stage .view.cx'") < 0);
  ok('winter.css 冬季气泡排除 .invitec 且让位给自定义方案', /html\[data-skin="snow"\]:not\(\[data-bub-css="1"\]\):not\(\[data-user-css="1"\]\) \.msg-bubble:is\([\s\S]*?not\(\.invitec\)\)/.test(winterCss));
  ok('v312 字号守护带 !important', /font-size:calc\(var\(--chat-f,15px\) \+ var\(--chat-text-adj,0px\)\)!important/.test(mvCss));
  ok('applyDeco 里聊天美化的 TA 气色优先', /lookTaSet/.test(vcSrc) && /if \(lookTaSet\) \{ put\('--msg-in-bg', null\)/.test(vcSrc));
  ok('media 暴露同步缓存读数', /cached: cached/.test(mediaSrc) && /function cached\(key\)/.test(mediaSrc));
  ok('XZ.bubCssApply 标 data-bub-css', /data-bub-css/.test(coreSrc));
  ok('XZ.CustomLook 标 data-user-css', /data-user-css/.test(fs.readFileSync(path.join(ROOT, 'js', 'custom-look.js'), 'utf8')));
  ok('sparks 关键帧不再写 calc(var()*数字)', !/\*\.08/.test(mvCss) && /--riseneg/.test(sparksSrc) && /--d10/.test(sparksSrc) && /--tiltn/.test(sparksSrc));
  ok('Java 悬浮窗：kbLifted 防旧 baseY 拽回、换一位包 ScrollView、收起时藏通话条', /kbLifted/.test(javaSrc) && /new ScrollView\(ctx\)/.test(javaSrc) && /callState != null && !callState\.isEmpty\(\) && !pickOpen/.test(javaSrc));
  ok('iOS 保活提示位在', /stKeepIos/.test(appSrc) && /iOS 后台已挂起/.test(appSrc));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const SERVE_DIR = (process.env.XZ_SERVE === 'dist') ? path.join(ROOT, 'dist') : ROOT;
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE_DIR, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,852', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' + String((d && d.exception && d.exception.description) || '').split('\n')[0]);
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(150); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    await until('!!window.XZ && !!window.XZ.data && !!window.XZ.applyLook', 8000);
    await sleep(1400);

    console.log('\n[2] 运行期：外卖橱窗卡与状态修复');
    const wish = await ev(`(function(){
      var cid = XZ.contactId();
      var m = XZ.push('ta', '给你看看 · 屋檐小馆', { kind:'wish', wish:{ domain:'takeout', form:'shop', shop:'屋檐小馆', shopId:'wms_noodle', items:[], fen:0, ask:0, status:'open', ts:Date.now() } }, cid);
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var cards = document.querySelectorAll('.view.cx .wish-card');
          var card = cards[cards.length-1];
          var ico = card && card.querySelector('.wish-shop-ico');
          var raw = card ? card.textContent : '';
          res({ svg: !!(ico && ico.querySelector('svg')), code: raw.indexOf('ejoin=') >= 0 || raw.indexOf('path d=') >= 0 });
        }, 500);
      });
    })()`);
    ok('整店外卖橱窗卡渲染成 SVG 图标而不是源码文本', wish.svg === true && wish.code === false, JSON.stringify(wish));

    const tk = await ev(`(function(){
      var cid = XZ.contactId();
      var step = [Date.now()-90000, Date.now()-60000, Date.now()-30000];
      XZ.takeoutAdd(cid, { id:'wm_reg_1', shopId:'wms_noodle', shop:'巷口面馆', items:[{id:'x',name:'面',qty:1,fen:100}], fen:100, to:'me', by:'ta', placedAt:Date.now()-120000, stepAt:step, status:'arrived', replied:true });
      XZ.push('ta', '巷口面馆 · 面', { kind:'takeout', takeout:{ id:'wm_reg_1', shopId:'wms_noodle', shop:'巷口面馆', items:[{id:'x',name:'面',qty:1,fen:100}], fen:100, to:'me', by:'ta', placedAt:Date.now()-120000, stepAt:step, status:'placed', arrivedAt:0 } }, cid);
      XZ.push('ta', '失账订单', { kind:'takeout', takeout:{ id:'wm_reg_lost', shopId:'wms_noodle', shop:'无账店', items:[{id:'y',name:'汤',qty:1,fen:100}], fen:100, to:'me', placedAt:Date.now()-120000, stepAt:step, status:'placed', arrivedAt:0 } }, cid);
      XZ.takeoutSettle(cid);
      var ms = XZ.chat(cid).msgs, a = null, b = null;
      for (var i = 0; i < ms.length; i++) {
        if (ms[i].takeout && ms[i].takeout.id === 'wm_reg_1') a = ms[i];
        if (ms[i].takeout && ms[i].takeout.id === 'wm_reg_lost') b = ms[i];
      }
      return { a: a && a.takeout.status, b: b && b.takeout.status };
    })()`);
    ok('订单已 arrived 而卡还是 placed → 逐拍对齐修回 arrived', tk.a === 'arrived', String(tk.a));
    ok('订单账本缺失但卡在聊天里 → 按卡片 stepAt 推到 arrived', tk.b === 'arrived', String(tk.b));

    console.log('\n[3] 运行期：气泡颜色与字号');
    const col = await ev(`(function(){
      var cid = XZ.contactId();
      var L = XZ.data.settings.look = XZ.data.settings.look || {};
      L.ta = 4; L.cust = null;
      XZ.decoOf(cid).bub.ta = 6;
      var mm = XZ.push('ta', '气泡颜色回归', null, cid);
      XZ.save(); XZ.applyLook(cid); XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var b = document.querySelector('.msg[data-mid="' + mm.id + '"] .msg-bubble');
          var cx = document.querySelector('#stage > .view.cx');
          res({ inline: cx && cx.style.getPropertyValue('--msg-in-bg'), html: getComputedStyle(document.documentElement).getPropertyValue('--msg-in-bg').trim(),
            bg: b ? getComputedStyle(b).backgroundColor : '' });
        }, 500);
      });
    })()`);
    ok('美化里挑了 TA 气泡色后，装扮池（墨）不再压住它', col.inline === '' && col.html === '#eaf1f6' && lum(col.bg) > 200, JSON.stringify(col));

    const scheme = await ev(`(function(){
      var cid = XZ.contactId();
      var mm = XZ.push('ta', '方案底色回归', null, cid);
      var d = XZ.decoOf(cid); d.bub.pool = [{ n:'测', css:'.msg-in .msg-bubble{background:#123456}' }]; d.bub.at = 0;
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var b = document.querySelector('.msg[data-mid="' + mm.id + '"] .msg-bubble');
          res({ bg: b ? getComputedStyle(b).backgroundColor : '', attr: document.documentElement.getAttribute('data-bub-css') });
          d.bub.at = -1; d.bub.pool = []; XZ.touch();
        }, 550);
      });
    })()`);
    ok('装扮池自定义气泡方案能盖过冬季霜玻璃底色', scheme.bg === 'rgb(18, 52, 86)' && scheme.attr === '1', JSON.stringify(scheme));

    const fsz = await ev(`(function(){
      var cid = XZ.contactId();
      var mm = XZ.push('ta', '字号守护回归', null, cid);
      XZ.touch();
      var c = XZ.CustomLook.cfg();
      c.on = true; c.css = '.msg-out .msg-bubble{font-size:12px}\\n.msg-in .msg-bubble{font-size:12px}';
      XZ.CustomLook.apply();
      return new Promise(function(res){
        setTimeout(function(){
          var b = document.querySelector('.msg[data-mid="' + mm.id + '"] .msg-bubble');
          var got = b ? getComputedStyle(b).fontSize : '';
          c.css = ''; c.on = false; XZ.CustomLook.apply();
          res({ got: got });
        }, 450);
      });
    })()`);
    ok('上传气泡 CSS 写死 font-size:12px，气泡仍按滑杆 15px（不被压小）', fsz.got === '15px', fsz.got);

    console.log('\n[4] 运行期：美化设置返回天气仍在（不再被带进预览克隆）');
    const wx = await ev(`(function(){
      XZ.season.setWeather('snow');
      return new Promise(function(res){
        setTimeout(function(){
          XZ.go('appearance');
          setTimeout(function(){
            XZ.go('home');
            setTimeout(function(){
              var atmo = document.querySelector('#stage > .view.cx > .atmo');
              var ps = atmo ? atmo.getAnimations({ subtree: true }).slice(0,1).map(function(a){return a.playState}) : [];
              res({ inChat: !!atmo, n: document.querySelectorAll('.atmo').length, ps: ps, view: XZ.view });
            }, 1100);
          }, 900);
        }, 400);
      });
    })()`);
    ok('去美化设置再回聊天：天气层还在聊天页里且动画在跑', wx.inChat === true && wx.n === 1 && wx.ps[0] === 'running', JSON.stringify(wx));

    console.log('\n[5] 运行期：夜间邀请卡可读');
    const inv = await ev(`(function(){
      XZ.data.settings.theme = 'night'; XZ.applyTheme();
      var L = XZ.data.settings.look = XZ.data.settings.look || {}; L.ta = 1; XZ.applyLook(); // TA 气泡=素白，最容易撞白底白字
      var cid = XZ.contactId();
      XZ.push('ta', '雪还在下，陪我踩两分钟？', { kind:'invite', invite:{ state:'wait' } }, cid);
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var card = document.querySelector('.view.cx .msg-bubble.invitec');
          var line = card && card.querySelector('.ivc-line');
          res({ bg: card ? getComputedStyle(card).backgroundColor : '', bgImg: card ? getComputedStyle(card).backgroundImage : '', ink: line ? getComputedStyle(line).color : '' });
        }, 500);
      });
    })()`);
    ok('夜间邀请卡走自己的深纸规则（霜玻璃已让位）、字是浅色不是白底白字', inv.bgImg === 'none' && /rgba\(/.test(inv.bg) && lum(inv.ink) > 160, JSON.stringify(inv));

    console.log('\n[6] 运行期：引用跳转高亮 + 未读 + 日程防刷屏');
    const hit = await ev(`(function(){
      var cid = XZ.contactId();
      var m1 = XZ.push('me', '被引用的那一句', null, cid);
      var m2 = XZ.push('ta', '引用回复回归', { quote:{ from:'me', text:'被引用的那一句', mid:m1.id } }, cid);
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var q = document.querySelector('.msg[data-mid="' + m2.id + '"] .msg-quote');
          if (q) q.click();
          setTimeout(function(){
            XZ.touch();
            setTimeout(function(){
              var r2 = document.querySelector('.msg[data-mid="' + m1.id + '"]');
              res({ hit: !!(r2 && r2.classList.contains('msg-hit')) });
            }, 120);
          }, 150);
        }, 400);
      });
    })()`);
    ok('跳引用后别的 xz:data 重画一轮，.msg-hit 仍在', hit.hit === true, JSON.stringify(hit));

    const un = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.push('ta', '未来时间戳', { t: Date.now() + 3600000 }, cid);
      var before = XZ.chatUnread(cid);
      XZ.markChatSeen(cid);
      return { before: before, after: XZ.chatUnread(cid) };
    })()`);
    ok('时间戳比本机快的消息，切进来看过一次性清未读', un.before > 0 && un.after === 0, JSON.stringify(un));

    const sched = await ev(`(function(){
      var cid = XZ.contactId();
      var d = XZ.data.dailylife || (XZ.data.dailylife = {});
      d[cid] = { cur: { whole:'量具日程', t: Date.now() - 60000, nextAt: Date.now() - 5000 }, log: [] };
      var n0 = XZ.chat(cid).msgs.length;
      XZ.dlTick();
      var cur = XZ.data.dailylife[cid].cur;
      return { added: XZ.chat(cid).msgs.length - n0, nextOk: cur.nextAt > Date.now() + 60000 };
    })()`);
    ok('日程 nextAt 被拨回过期时不立刻又推一条（30 分钟内最多一次）', sched.added === 0 && sched.nextOk === true, JSON.stringify(sched));

    console.log('\n[7] 运行期：网页小窗拖动不再被 700ms 重画拽回');
    const wf = await ev(`(function(){
      try { localStorage.setItem('xuzika-apk-float','1'); } catch(e){}
      if (XZ.apkFloatSet) XZ.apkFloatSet(true);
      XZ.go('settings');
      return new Promise(function(res){
        setTimeout(function(){
          try { XZ.webFloatSync(); } catch(e){}
          setTimeout(function(){
            var el = document.querySelector('#xzWebFloat');
            if (!el) return res({ noEl: true });
            var hd = el.querySelector('.wf-hd') || el;
            var r = el.getBoundingClientRect();
            function pe(type, x, y){ (type==='pointerdown' ? hd : el).dispatchEvent(new PointerEvent(type, { bubbles:true, cancelable:true, clientX:x, clientY:y, pointerId:1, pointerType:'touch', isPrimary:true })); }
            pe('pointerdown', r.left + 60, r.top + 14);
            pe('pointermove', r.left + 90, r.top + 110);
            setTimeout(function(){
              pe('pointerup', r.left + 90, r.top + 110);
              var p1 = { l: el.style.left, t: el.style.top };
              setTimeout(function(){
                res({ p1: p1, p2: { l: el.style.left, t: el.style.top } });
              }, 900);
            }, 120);
          }, 400);
        }, 600);
      });
    })()`);
    ok('拖动松手后跨过 700ms 同步拍位置不跳', !wf.noEl && wf.p1 && wf.p1.l === wf.p2.l && wf.p1.t === wf.p2.t, JSON.stringify(wf));

    console.log('\n[8] 运行期：爱心手动口能挂出图标节点');
    const hrt = await ev(`(function(){
      XZ.go('home');
      return new Promise(function(res){
        setTimeout(function(){
          var before = XZ.Sparks.heartCount();
          var r = XZ.Sparks.hearts(XZ.contactId(), true, true);
          setTimeout(function(){
            var el = document.querySelector('.cx-sparks .cx-ht');
            res({ ok: r, n: XZ.Sparks.heartCount(), has: !!el, riseneg: el ? el.style.getPropertyValue('--riseneg') : '', d10: el ? el.style.getPropertyValue('--d10') : '' });
          }, 120);
        }, 900);
      });
    })()`);
    ok('手动放爱心挂出 .cx-ht 且关键帧用的变量都写齐', hrt.ok === true && hrt.has === true && !!hrt.riseneg && !!hrt.d10, JSON.stringify(hrt));

    console.log('\n[9] 控制台');
    ok('全程零 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n=============================');
  console.log('结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('跑挂了：', e); process.exit(1); });
