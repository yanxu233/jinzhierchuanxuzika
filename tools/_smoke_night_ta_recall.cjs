/* ===========================================================
   _smoke_night_ta_recall.cjs — 夜间模式两处可读性回归（2026-12-18）
   跑法：node tools/_smoke_night_ta_recall.cjs
         XZ_SERVE=dist node tools/_smoke_night_ta_recall.cjs（量构建产物）

   守：
     ① 回复设置路由页（#/ta · body[data-view="ta"]）的 .pcard 夜里不再被 v416 的
        写死 #fff 顶成白底浅字：改吃 --paper / --edge-line / --shadow-1，昼纸夜玻璃；
        白天仍是浅纸深字、夜里是深玻璃浅字，两种模式对比度都够。
     ② 字卡撤回辅助文字「撤回了 N 张字卡 ▾」跟气泡墨色 --q-ink 走，
        不再吃页面 --text-3：夜里浅气泡色板（素白/米/浅灰…）上不再白字白底；
        默认夜景深气泡、日景浅气泡、以及夜里深色气泡（墨）双向都可读。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-nightfix-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function staticChecks() {
  const cssRaw = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
  const pcard = css.match(/body\[data-view="ta"\] \.pcard\{([^}]*)\}/);
  ok('S1 回复设置路由卡改吃主题令牌（不再写死 #fff）',
    !!pcard && /background\s*:\s*var\(--paper\)/.test(pcard[1]) &&
    /border-color\s*:\s*var\(--edge-line\)/.test(pcard[1]) &&
    /box-shadow\s*:\s*var\(--shadow-1\)/.test(pcard[1]) &&
    !/#fff|rgb\(255,255,255\)/i.test(pcard[1]), pcard && pcard[1].replace(/\s+/g, ' ').slice(0, 90));
  const cr = css.match(/\.msg-bubble \.card-recall\{([^}]*)\}/);
  ok('S2 撤字卡辅助钮颜色跟着气泡墨色 --q-ink（不再吃页面 --text-3）',
    !!cr && /--q-ink/.test(cr[1]) && /color\s*:\s*color-mix\(/.test(cr[1]) &&
    !/color\s*:\s*var\(--text-3\)/.test(cr[1]));
  const crOn = css.match(/\.msg-bubble \.card-recall\[aria-expanded="true"\]\{([^}]*)\}/);
  ok('S3 展开态同走 --q-ink（不吃 --text-2）',
    !!crOn && /--q-ink/.test(crOn[1]) && !/--text-2/.test(crOn[1]));
}

(async () => {
  staticChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp'
  };
  const server = http.createServer((req, res) => {
    let rel = (req.url || '/').split('?')[0];
    if (rel === '/') rel = '/index.html';
    const f = path.join(SERVE, decodeURIComponent(rel).replace(/^\/+/, ''));
    fs.readFile(f, (e, d) => {
      if (e) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(d);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const WEB = server.address().port;
  const BASE = 'http://127.0.0.1:' + WEB + '/index.html';

  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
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
      await sleep(200);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    const errors = [];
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result && r.result.result.value;
    };

    await send('Page.enable'); await send('Runtime.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE });

    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(150); }
    for (let i = 0; i < 60; i++) {
      if (await ev(`!document.querySelector('#boot')||getComputedStyle(document.querySelector('#boot')).opacity==='0'||document.querySelector('#boot').classList.contains('hide')`)) break;
      await sleep(150);
    }
    await ev(`(function(){ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); document.querySelectorAll('.hello-x').forEach(function(x){x.click();}); var h=document.querySelector('.hello'); if(h&&h.parentNode)h.parentNode.removeChild(h); return 1; })()`);
    await sleep(350);

    const contrastFn = `
      function parseCol(s){
        var m=String(s||'').match(/^color\\(srgb\\s+([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*\\/\\s*([\\d.]+))?\\)$/);
        if(m) return [m[1]*255,m[2]*255,m[3]*255,m[4]===undefined?1:+m[4]];
        m=String(s||'').match(/rgba?\\(([^)]+)\\)/);
        if(!m) return null;
        var a=m[1].split(/[,\\s\\/]+/).filter(Boolean).map(parseFloat);
        return [a[0],a[1],a[2],a.length>3?a[3]:1];
      }
      function lum(c){ function f(v){ v/=255; return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4); } return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]); }
      function over(fg,bg){ var a=fg[3]; return [fg[0]*a+bg[0]*(1-a),fg[1]*a+bg[1]*(1-a),fg[2]*a+bg[2]*(1-a),1]; }
      function ratio(fg,bg){ var l1=lum(fg),l2=lum(bg); return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05); }
      function bgOf(el, base){
        var chain=[], n=el;
        while(n){ var c=parseCol(getComputedStyle(n).backgroundColor); if(c&&c[3]>0) chain.unshift(c); n=n.parentElement; }
        var out=base||[255,255,255,1];
        for(var i=0;i<chain.length;i++) out=over(chain[i],out);
        return out;
      }
      var PAGE=[244,243,245,1];
    `;

    /* ============ [1] 回复设置路由页 · 夜间 ============ */
    console.log('\n[1] 回复设置 #/ta 夜间：卡片深玻璃底、正文浅字可读');
    await ev(`(function(){ XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme(); return 1; })()`);
    await ev(`location.hash='#/ta'`);
    await sleep(1100);
    const taNight = await ev(`(function(){
      ${contrastFn}
      var view=document.querySelector('.view.pane-page');
      var card=document.querySelector('.pcard');
      var b=card?card.querySelector('.ta-k b'):null;
      var small=card?card.querySelector('.ta-k small'):null;
      if(!card) return {missing:true,view:XZ.view};
      var cs=getComputedStyle(card);
      var bg=bgOf(card,[27,27,29,1]);
      return { view:XZ.view, theme:document.documentElement.getAttribute('data-theme'),
        bodyView:document.body.getAttribute('data-view'),
        cardBg:cs.backgroundColor, cardImg:cs.backgroundImage.slice(0,80),
        pageBg:view?getComputedStyle(view).backgroundColor:'',
        bgLum:lum(bg), bg:bg.slice(0,3).map(Math.round),
        ink:b?getComputedStyle(b).color:'', ratio:b?ratio(parseCol(getComputedStyle(b).color),bg):0,
        smallRatio:small?ratio(parseCol(getComputedStyle(small).color),bg):0,
        wide:document.documentElement.scrollWidth>innerWidth+1 };
    })()`);
    ok('夜间路由 #/ta 命中、卡片不再白底',
      taNight && taNight.view === 'ta' && taNight.bodyView === 'ta' && taNight.bgLum < .12 &&
      !/255,\s*255,\s*255/.test(taNight.cardBg || ''), JSON.stringify(taNight));
    ok('夜间行名/行说明对比度都够', taNight && taNight.ratio >= 4.5 && taNight.smallRatio >= 4.5,
      taNight && ('b=' + Math.round(taNight.ratio * 10) / 10 + ' small=' + Math.round(taNight.smallRatio * 10) / 10));
    ok('夜间回复设置页不横溢', taNight && taNight.wide === false);

    /* ============ [2] 回复设置路由页 · 白天对照（别把白天改坏） ============ */
    console.log('\n[2] 回复设置 #/ta 白天：浅纸深字仍可读');
    await ev(`(function(){ XZ.data.settings.theme='glass'; XZ.save(); XZ.applyTheme(); return 1; })()`);
    await sleep(400);
    const taDay = await ev(`(function(){
      ${contrastFn}
      var card=document.querySelector('.pcard');
      var b=card?card.querySelector('.ta-k b'):null;
      if(!card) return {missing:true};
      var bg=bgOf(card,[244,243,245,1]);
      return { bgLum:lum(bg), ratio:b?ratio(parseCol(getComputedStyle(b).color),bg):0,
        cardBg:getComputedStyle(card).backgroundColor, wide:document.documentElement.scrollWidth>innerWidth+1 };
    })()`);
    ok('白天卡片仍是浅底（没被夜里深纸规则带跑）', taDay && taDay.bgLum > .7, JSON.stringify(taDay));
    ok('白天正文对比度够且不横溢', taDay && taDay.ratio >= 4.5 && taDay.wide === false);

    /* ============ [3] 字卡撤回辅助文字 · 夜间素白气泡（病根场景） ============ */
    console.log('\n[3] 字卡撤回辅助文字：夜间 + 浅气泡色板（素白）');
    const mkRecall = async (taPalette) => ev(`(function(){
      XZ.data.settings.theme='night';
      XZ.data.settings.look=XZ.data.settings.look||{};
      XZ.data.settings.look.ta=${taPalette};
      XZ.save(); XZ.applyTheme(); XZ.applyLook();
      var s=XZ.behaviorOf(XZ.contactId());
      s.pokeProb=0; s.stickerProb=0; s.imageProb=0; s.voiceProb=0; s.emojiProb=0; s.kaomojiProb=0;
      s.quoteProb=0; s.rcProb=0; s.rcRefix=0; s.rnOn=false; s.tsOn=false;
      if(s.mail) s.mail.on=false;
      var m=XZ.push('ta','甲卡 乙卡 丙卡 丁卡');
      XZ.revokeCards(m);
      XZ.touch();
      return {id:m.id, retired:(m.cardRetracted||[]).slice()};
    })()`);
    await ev(`location.hash='#/home'`);
    await sleep(500);
    const pal1 = await mkRecall(1);
    await sleep(600);
    const r1 = await ev(`(function(){
      ${contrastFn}
      var bubble=document.querySelector('.msg-bubble.has-card-recall');
      if(!bubble) return {missing:true};
      var btn=bubble.querySelector('.card-recall');
      if(!btn) return {missingBtn:true};
      var bg=bgOf(bubble,[35,35,35,1]);
      var btnCol=parseCol(getComputedStyle(btn).color);
      var eff=over(btnCol,bg);
      var expanded=null;
      btn.click();
      var peek=document.querySelector('.cr-peek .msg-bubble.cr-list, .cr-peek .msg-bubble');
      if(peek){ var pbg=bgOf(peek,[35,35,35,1]); expanded={bgLum:lum(pbg), ratio:ratio(over(parseCol(getComputedStyle(peek).color),pbg),pbg)}; }
      return { bubbleBg:getComputedStyle(bubble).backgroundColor, bgLum:lum(bg),
        btnColor:getComputedStyle(btn).color, ratio:ratio(eff,bg),
        expanded:expanded, txt:btn.textContent };
    })()`);
    ok('素白气泡在夜里确实是浅底（病根场景还原）', r1 && !r1.missing && r1.bgLum > .55 && pal1.retired.length >= 1,
      r1 && ('bgLum=' + Math.round(r1.bgLum * 100) / 100 + ' retired=' + pal1.retired.length));
    ok('「撤回了 N 张字卡」不再白字白底：按气泡墨色走、对比度够',
      r1 && r1.ratio >= 4.5, r1 && ('color=' + r1.btnColor + ' ratio=' + Math.round(r1.ratio * 10) / 10));
    ok('点开撤件清单同样可读', r1 && r1.expanded && r1.expanded.ratio >= 4.5,
      r1 && r1.expanded && ('ratio=' + Math.round(r1.expanded.ratio * 10) / 10));

    /* ============ [4] 字卡撤回辅助文字 · 夜间默认深气泡（回归） ============ */
    console.log('\n[4] 字卡撤回辅助文字：夜间默认随主题气泡');
    const pal0 = await mkRecall(0);
    await sleep(600);
    const r0 = await ev(`(function(){
      ${contrastFn}
      document.querySelectorAll('.cr-peek').forEach(function(x){ if(x.parentNode)x.parentNode.removeChild(x); });
      var bubbles=document.querySelectorAll('.msg-bubble.has-card-recall');
      var bubble=bubbles[bubbles.length-1];
      if(!bubble) return {missing:true};
      var btn=bubble.querySelector('.card-recall');
      if(!btn) return {missingBtn:true};
      var bg=bgOf(bubble,[35,35,35,1]);
      var ratio1=ratio(over(parseCol(getComputedStyle(btn).color),bg),bg);
      btn.click();
      var peek=document.querySelector('.cr-peek .msg-bubble.cr-list, .cr-peek .msg-bubble');
      var exp=null;
      if(peek){ var pbg=bgOf(peek,[35,35,35,1]); exp=ratio(over(parseCol(getComputedStyle(peek).color),pbg),pbg); }
      return { bgLum:lum(bg), ratio:ratio1, exp:exp };
    })()`);
    ok('夜间默认深气泡：辅助钮仍可读（没被改坏）',
      r0 && !r0.missing && r0.bgLum < .2 && r0.ratio >= 4.5 && r0.exp >= 4.5,
      r0 && ('bgLum=' + Math.round(r0.bgLum * 100) / 100 + ' ratio=' + Math.round(r0.ratio * 10) / 10));

    /* ============ [5] 白天气泡对照 + 反向深气泡（墨） ============ */
    console.log('\n[5] 字卡撤回辅助文字：白天浅气泡 / 夜间深气泡（墨）双向');
    await ev(`(function(){ XZ.data.settings.theme='glass'; XZ.save(); XZ.applyTheme(); XZ.applyLook(); return 1; })()`);
    await sleep(500);
    const rDay = await ev(`(function(){
      ${contrastFn}
      var bubbles=document.querySelectorAll('.msg-bubble.has-card-recall');
      var bubble=bubbles[bubbles.length-1];
      var btn=bubble&&bubble.querySelector('.card-recall');
      if(!btn) return {missing:true};
      var bg=bgOf(bubble,[244,243,245,1]);
      return { bgLum:lum(bg), ratio:ratio(over(parseCol(getComputedStyle(btn).color),bg),bg) };
    })()`);
    ok('白天浅气泡：辅助钮仍是深字可读', rDay && rDay.bgLum > .55 && rDay.ratio >= 4.5,
      rDay && ('bgLum=' + Math.round(rDay.bgLum * 100) / 100 + ' ratio=' + Math.round(rDay.ratio * 10) / 10));

    await ev(`(function(){ XZ.data.settings.theme='night'; XZ.data.settings.look.ta=6; XZ.save(); XZ.applyTheme(); XZ.applyLook(); return 1; })()`);
    await sleep(500);
    const rDark = await ev(`(function(){
      ${contrastFn}
      var bubbles=document.querySelectorAll('.msg-bubble.has-card-recall');
      var bubble=bubbles[bubbles.length-1];
      var btn=bubble&&bubble.querySelector('.card-recall');
      if(!btn) return {missing:true};
      var bg=bgOf(bubble,[35,35,35,1]);
      return { bgLum:lum(bg), ratio:ratio(over(parseCol(getComputedStyle(btn).color),bg),bg) };
    })()`);
    ok('夜间「墨」深气泡：辅助钮在深底上是浅字可读', rDark && rDark.bgLum < .15 && rDark.ratio >= 4.5,
      rDark && ('bgLum=' + Math.round(rDark.bgLum * 100) / 100 + ' ratio=' + Math.round(rDark.ratio * 10) / 10));

    ok('全程零运行时异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n  ' + (fail ? 'FAIL' : 'PASS') + '  ' + pass + ' pass / ' + fail + ' fail' +
      (process.env.XZ_SERVE === 'dist' ? '  [dist]' : ''));
    process.exit(fail ? 1 : 0);
  }
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
