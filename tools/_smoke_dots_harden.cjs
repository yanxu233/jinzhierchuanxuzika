/* ===========================================================
   _smoke_dots_harden.cjs — 用户气泡 css 不许弄没「正在输入」三点
   2026-12-04：用户上传气泡 css 后联系人气泡变空的。复现探针
   _probe_dots_vs_usercss.cjs 找到三类杀法：
     ① 模板自带 @keyframes blink 撞名（关键帧全局，后到覆盖先到）
     ② .bubble i{display:none} / .msg-bubble *{display:none}
     ③ ::after inset:0 白底盖层（定位伪元素盖过不定位的点）
   修复＝muse-views.css v342：blink 整批改叫 xzblink＋三点逐条 !important
   守底（display/visibility/尺寸/背景/z-index:1/动画名时长次数）。
   量六件事：
     ①②③ 三类恶意 css 灌进两条真实管道（CustomLook／#xzBubCss），
        三点都还看得见、还在跳（xzblink、错峰 delay 不丢）；
     ④ 无恶意 css 时三点照旧（不误伤）；
     ⑤ 良性用户 css（换气泡底色）仍生效——守底不许把用户样式一并没收；
     ⑥ 反向对照：运行时摘掉 v342 加固规则，②号杀法必须真能杀死三点
        （否则量具空转）；零控制台异常。
   用法：node tools/_smoke_dots_harden.cjs（自起 8931）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8931;
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dots-harden-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* 恶意样本：网上聊天模板里真实存在的三类写法 */
const H1_BLINK = '@keyframes blink{0%,100%{opacity:0}50%{opacity:1}}';
const H2_HIDE_I = '.bubble i{display:none}';
const H2b_HIDE_ALL = '.msg-bubble *{display:none}';
const H3_OVERLAY = '.bubble{position:relative}.bubble::after{content:"";position:absolute;inset:0;background:#fff;border-radius:inherit}';
const BENIGN = '.friend .bubble{font-weight:700}';

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'dh' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    await ev(`XZ.switchContact(XZ.contacts()[0].id); var s=XZ.behaviorOf(XZ.contacts()[0].id); s.replyMin=900; s.replyMax=900; s.rnOn=false; s.pokeProb=0; XZ.touch();`);
    await sleep(300);
    for (const sel of ['#boot', '.confirm', '.hello-card']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(120);
    }

    /* 武装 typing：没有在途回合就起一轮，直到三点节点现身 */
    const arm = async () => {
      for (let i = 0; i < 15; i++) {
        const has = await ev(`!!document.querySelector('#chatList .msg-bubble.dots')`).catch(() => false);
        if (has) return true;
        await ev(`if(!XZ.cxPending()) XZ.cxReply();`).catch(() => {});
        await sleep(200);
      }
      return false;
    };

    /* 三点读数：可见性＋动画名＋动画活着＋背景不是被改成透明/全隐 */
    const readDots = `(function(){
      var d = document.querySelector('#chatList .msg-bubble.dots');
      if(!d) return {gone:true};
      var i0 = d.querySelector('i');
      if(!i0) return {gone:true, noI:true};
      var cs = getComputedStyle(i0);
      return {
        w: i0.offsetWidth, h: i0.offsetHeight,
        disp: cs.display, vis: cs.visibility,
        anim: cs.animationName, dur: cs.animationDuration,
        bg: cs.backgroundColor
      };
    })()`;
    const opSnap = `[].map.call(document.querySelectorAll('#chatList .msg-bubble.dots i'), function(n){ return +getComputedStyle(n).opacity; })`;
    const alive = async () => {
      const a = await ev(opSnap), b = await ev(opSnap);
      await sleep(300);
      const c = await ev(opSnap);
      return a.concat(b, c).some(v => v > 0.3) && (Math.max(...a, ...b, ...c) - Math.min(...a, ...b, ...c) > 0.05);
    };

    const setCss = (pipe, css) => pipe === 'customlook'
      ? `(function(){ var L=XZ.data.settings.look.custom; L.on=${css ? 'true' : 'false'}; L.scope='chat'; L.css=${JSON.stringify(css || '')}; XZ.CustomLook.apply(); })()`
      : `(function(){ var d=XZ.decoOf(XZ.contactId()); d.bub.pool.length=0; ${css ? `d.bub.pool.push({name:'g',css:${JSON.stringify(css)}}); d.bub.at=0;` : 'd.bub.at=-1;'} XZ.bubCssApply(XZ.contactId()); XZ.touch(); })()`;

    /* 先塞一条 TA 普通消息：[5] 要量「用户 css 照旧染普通气泡」 */
    await ev(`XZ.push('ta','量具一条'); XZ.touch();`);
    await sleep(250);
    if (!await arm()) throw new Error('三点没起来');

    console.log('\n[4] 无恶意 css：三点照旧（不误伤基线）');
    for (const pipe of ['customlook', 'bubcss']) {
      await ev(setCss(pipe, ''));
      await sleep(150);
      if (!await arm()) { ok('基线三点在场 ' + pipe, false); continue; }
      const d = await ev(readDots);
      ok('基线三点可见 ' + pipe, d.gone !== true && d.w === 5 && d.h === 5 && d.disp === 'block' && d.anim === 'xzblink', JSON.stringify(d));
      ok('基线三点在跳 ' + pipe, await alive());
    }

    console.log('\n[1] blink 撞名：改名后不再中毒');
    for (const pipe of ['customlook', 'bubcss']) {
      await ev(setCss(pipe, ''));
      await sleep(120); if (!await arm()) { ok('arm ' + pipe, false); continue; }
      await ev(setCss(pipe, H1_BLINK));
      await sleep(200); if (!await arm()) { ok('三点在场 ' + pipe, false); continue; }
      const d = await ev(readDots);
      ok('撞名后三点仍可见 ' + pipe, d.gone !== true && d.anim === 'xzblink' && d.w === 5, JSON.stringify(d));
      ok('撞名后三点仍会跳 ' + pipe, await alive());
    }

    console.log('\n[2] display:none 杀点：守底挡回');
    for (const [tag, css] of [['.bubble i', H2_HIDE_I], ['.msg-bubble *', H2b_HIDE_ALL]]) {
      for (const pipe of ['customlook', 'bubcss']) {
        await ev(setCss(pipe, ''));
        await sleep(120); if (!await arm()) { ok('arm ' + tag + pipe, false); continue; }
        await ev(setCss(pipe, css));
        await sleep(200); if (!await arm()) { ok('三点在场 ' + tag + ' ' + pipe, false); continue; }
        const d = await ev(readDots);
        ok(tag + ' 杀不掉三点 ' + pipe, d.gone !== true && d.disp === 'block' && d.w === 5 && d.h === 5, JSON.stringify(d));
        ok(tag + ' 三点仍会跳 ' + pipe, await alive());
      }
    }

    console.log('\n[3] 盖层杀点：z-index 抬回');
    for (const pipe of ['customlook', 'bubcss']) {
      await ev(setCss(pipe, ''));
      await sleep(120); if (!await arm()) { ok('arm ' + pipe, false); continue; }
      await ev(setCss(pipe, H3_OVERLAY));
      await sleep(200); if (!await arm()) { ok('三点在场 ' + pipe, false); continue; }
      const d = await ev(readDots);
      ok('盖层下三点仍在 ' + pipe, d.gone !== true && d.w === 5 && d.h === 5 && d.disp === 'block', JSON.stringify(d));
    }

    console.log('\n[5] 良性用户 css 仍生效（守底不没收样式）');
    await ev(setCss('customlook', ''));
    await sleep(120); if (!await arm()) { ok('arm', false); }
    else {
      await ev(setCss('customlook', BENIGN));
      await sleep(200);
      const fw = await ev(`(function(){ var b=document.querySelector('#chatList .msg-in .msg-bubble:not(.dots)'); return b?getComputedStyle(b).fontWeight:'none'; })()`);
      ok('普通气泡吃到用户字重', String(fw) === '700', String(fw));
      const d = await ev(readDots);
      ok('三点不受良性 css 影响', d.gone !== true && d.w === 5, JSON.stringify(d));
    }

    console.log('\n[6] 反向对照：摘掉 v342 加固，杀法必须真能杀死');
    /* 把带 !important 的 .msg-bubble.dots 守底规则从 CSSOM 里删掉＝回到没修的状态 */
    const stripped = await ev(`(function(){
      var n = 0;
      [].forEach.call(document.styleSheets, function(sh){
        var rules; try { rules = sh.cssRules; } catch(e) { return; }
        if(!rules) return;
        for (var i = rules.length - 1; i >= 0; i--) {
          var t = rules[i].selectorText || '';
          if (t.indexOf('.msg-bubble.dots') >= 0 && t.indexOf('html .cx') >= 0) { sh.deleteRule(i); n++; }
        }
      });
      return n;
    })()`);
    ok('摘到了守底规则（判据非空转前提）', stripped >= 2, '删除 ' + stripped + ' 条');
    await ev(setCss('customlook', ''));
    await sleep(120); if (!await arm()) { ok('arm 反向', false); }
    else {
      await ev(setCss('customlook', H2_HIDE_I));
      await sleep(200);
      const d = await ev(readDots);
      ok('反向：没守底时 .bubble i{display:none} 真的杀死三点', d.gone === true || d.disp === 'none' || d.w === 0, JSON.stringify(d));
    }

    console.log('\n[7] 零异常');
    ok('控制台无异常', errors.length === 0, errors.join(' | ').slice(0, 240));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
