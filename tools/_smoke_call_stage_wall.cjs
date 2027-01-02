/* ===========================================================
   _smoke_call_stage_wall.cjs — 视频通话半屏舞台透出聊天壁纸（2027-01-02）
   用户口径：「视频通话是半框时，里面应该透出聊天页面的背景图片，
             使其与聊天页面为一体」。
   守：
     [1] 静态：muse-views.css 文末 v578 规则把 .cx-vstage.on 的底色归零、底边线撤掉。
     [2] 运行期：给聊天页挂一张自己的壁纸（data-cx=user / --cx-img），
         开视频通话再收成半屏舞台后：舞台底透明、无底边线；壁纸层 .cx-wall
         仍盖住整个舞台区域、位于下一层；舞台控件照旧在上面。
   跑法：node tools/_smoke_call_stage_wall.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT_HTTP = 9199;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callstagewall-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGM4UWFzosKGAUIBACvOBfFN/kCrAAAAAElFTkSuQmCC';

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 360) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 360) : '')); }
}

function staticChecks() {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  ok('S1 CSS 文末有 v578 半屏舞台透明规则',
    /v578 · 视频通话半屏舞台透出聊天壁纸/.test(css) &&
    /\.cx-vstage\.on\{background:transparent;border-bottom:0\}/.test(css));
  ok('S2 原 .cx-vstage.on 仍然真占位（flex 列里的一块）',
    /\.cx-vstage\.on\{\s*display:flex;flex-direction:column;align-items:center;position:relative;/.test(css));
  ok('S3 CSS 文末 v580 玻璃化收口规则齐全',
    /v580 · 视频通话半屏舞台：透壁纸后的玻璃化收口/.test(css) &&
    /\.cx-vstage \.cvs-kind\{[^}]*var\(--chrome-bg\)/.test(css) &&
    /\.cx-vstage \.cvs-id\{[^}]*var\(--chrome-bg\)/.test(css) &&
    /\.cx-vstage \.cvs-timer\{[^}]*var\(--chrome-bg\)/.test(css) &&
    /\.cx-vstage \.cvs-foldpop\{[^}]*var\(--chrome-bg\)/.test(css) &&
    /\.cx-vstage \.cx-wxchip\{[^}]*var\(--chrome-bg\)/.test(css) &&
    /\.cx-vstage \.cvs-foldpop\{[^}]*var\(--chrome-bg\)/.test(css) &&
    (css.match(/var\(--chrome-blur\)/g) || []).length >= 20);
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  staticChecks();

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: SERVE, stdio: 'ignore' });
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
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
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
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      for (let i = 0; i < Math.ceil(ms / 150); i++) {
        if ((await ev(expr)) === true) return true;
        await sleep(150);
      }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_sw=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) {
          for (let j = 0; j < 40; j++) {
            const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
            if (gone) break;
            await sleep(200);
          }
          await sleep(400);
          return;
        }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(function(){var h=document.querySelector('.hello, #hello, #helloScreen'); if(h) h.remove(); return 1;})()`);
    await sleep(200);

    console.log('\n=== 1. 给聊天页挂一张自己的壁纸 ===');
    await ev(`(function(){
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="430" height="920">' +
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="#29435c"/><stop offset=".55" stop-color="#7c9db0"/>' +
        '<stop offset="1" stop-color="#d8c6a8"/></linearGradient></defs>' +
        '<rect width="430" height="920" fill="url(#g)"/>' +
        '<circle cx="330" cy="130" r="70" fill="#f2d9a6" opacity=".7"/>' +
        '<path d="M0 620 L120 480 L230 570 L340 430 L430 560 L430 920 L0 920Z" fill="#1d2c39" opacity=".55"/></svg>';
      XZ.pics().chuanxun = 'data:image/svg+xml,' + encodeURIComponent(svg);
      if (XZ.save) XZ.save();
      XZ.applyChatPic();
      return 1;
    })()`);
    ok('html 挂上 data-cx=user', await until(`document.documentElement.getAttribute('data-cx') === 'user'`, 2500));
    ok('.cx-wall 真的铺上这张壁纸', await ev(`(function(){
      var w=document.querySelector('.view.cx > .cx-wall');
      return !!w && /url\\(/.test(getComputedStyle(w).backgroundImage);
    })()`));

    console.log('\n=== 2. 视频通话收成半屏舞台：舞台透明、壁纸层仍罩住舞台 ===');
    await ev(`XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, voiceGreetProb: 0, chatMode: 'decor', talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 })`);
    await ev(`XZ.openCall('video')`);
    await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 5000);
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    ok('进入半屏舞台（#cxVstage.on）', await until(`!!document.querySelector('#cxVstage.on') && XZ.callState().view === 'stage'`, 3500));
    await until(`!document.querySelector('.call-ov') || document.querySelector('.call-ov').hidden`, 2500);
    await sleep(300);
    if (process.env.XZ_SHOT === '1') {
      await ev(`(function(){var b=document.querySelector('.hello-ok'); if(b) b.click(); var h=document.querySelector('.hello'); if(h) h.remove(); return 1;})()`);
      await sleep(500);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', '_call_stage_wall.png'), Buffer.from(r.result.data, 'base64'));
      await ev(`document.querySelector('#cxVstage .cvs-fold').click()`);
      await sleep(300);
      const r2 = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ROOT, '_shots', '_call_stage_wall_open.png'), Buffer.from(r2.result.data, 'base64'));
      await ev(`document.querySelector('#cxVstage .cvs-fold').click()`);
      await sleep(200);
    }

    const st = await ev(`(function(){
      var v=document.querySelector('#cxVstage'), cs=getComputedStyle(v);
      return { bg:cs.backgroundColor, img:cs.backgroundImage, bb:cs.borderBottomWidth, bw:cs.borderBottomStyle };
    })()`);
    ok('舞台底完全透明（不再铺 --bg 实底）', st && st.bg === 'rgba(0, 0, 0, 0)' && st.img === 'none', JSON.stringify(st));
    ok('舞台底边发丝线已撤（与聊天页连成一体）', st && st.bb === '0px' && st.bw === 'none', JSON.stringify(st));

    const geo = await ev(`(function(){
      var v=document.querySelector('#cxVstage'), w=document.querySelector('.view.cx > .cx-wall');
      if (!v || !w) return null;
      var vr=v.getBoundingClientRect(), wr=w.getBoundingClientRect();
      var wcs=getComputedStyle(w);
      return {
        covers: wr.left <= vr.left + 1 && wr.right >= vr.right - 1 &&
                wr.top <= vr.top + 1 && wr.bottom >= vr.bottom - 1,
        z: wcs.zIndex,
        wallImg: /url\\(/.test(wcs.backgroundImage),
        vh: Math.round(vr.height), wh: Math.round(wr.height)
      };
    })()`);
    ok('壁纸层覆盖整个舞台区域（从顶贯穿到消息区）', geo && geo.covers && geo.wallImg, JSON.stringify(geo));
    ok('壁纸层仍在舞台下面一层（z-index:-1，不带底不挡控件）', geo && geo.z === '-1', JSON.stringify(geo));

    const glass = await ev(`(function(){
      var g=function(s){var e=document.querySelector(s); return e ? getComputedStyle(e) : null;};
      var k=g('#cxVstage .cvs-kind'), id=g('#cxVstage .cvs-id'), tm=g('#cxVstage .cvs-timer'), wx=g('#cxVstage .cx-wxchip');
      return {
        k: k && k.backgroundColor, kb: k && k.borderRadius, kf: k && k.backdropFilter,
        id: id && id.backgroundColor, idb: id && id.borderRadius, idf: id && id.backdropFilter,
        tm: tm && tm.backgroundColor, tmf: tm && tm.backdropFilter,
        wx: wx && wx.backgroundColor, wxf: wx && wx.backdropFilter
      };
    })()`);
    ok('视频通话小标/名字/计时/天气都收进半透明胶囊、圆角成丸（字在任意壁纸上可读）',
      glass && /rgba\(255, 255, 255, 0\.66\)|rgba\(45, 45, 45, 0\.66\)/.test(glass.k) && glass.kb === '999px' &&
      /rgba\(255, 255, 255, 0\.66\)|rgba\(45, 45, 45, 0\.66\)/.test(glass.id) && glass.idb === '999px' &&
      /rgba\(255, 255, 255, 0\.66\)|rgba\(45, 45, 45, 0\.66\)/.test(glass.tm) &&
      /rgba\(255, 255, 255, 0\.66\)|rgba\(45, 45, 45, 0\.66\)/.test(glass.wx), JSON.stringify(glass));

    await ev(`document.querySelector('#cxVstage .cvs-fold').click()`);
    await sleep(200);
    const tray = await ev(`(function(){
      var p=document.querySelector('#cxVstage .cvs-foldpop'), st=document.querySelector('#cxVstage');
      if (!p || p.hidden) return { hidden:true };
      var pc=getComputedStyle(p), r=p.getBoundingClientRect(), sr=st.getBoundingClientRect();
      return { hidden:false, bg:pc.backgroundColor, l:r.left, r:r.right, sl:sr.left, sr:sr.right, w:r.width };
    })()`);
    ok('摊开的台面收进轻玻璃托盘，且不横溢舞台',
      tray && !tray.hidden &&
      /rgba\(255, 255, 255, 0\.66\)|rgba\(45, 45, 45, 0\.66\)/.test(tray.bg) &&
      tray.l >= tray.sl - 1 && tray.r <= tray.sr + 1, JSON.stringify(tray));
    await ev(`document.querySelector('#cxVstage .cvs-fold').click()`);
    await sleep(150);
    ok('舞台控件照旧在上面可点（头像/展开钮仍在）', await until(`(function(){
      var f=document.querySelector('#cxVstage .cvs-face'), b=document.querySelector('#cxVstage .cvs-expand');
      if (!f || !b) return false;
      var r=b.getBoundingClientRect();
      var el=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
      return !!el && (el===b || b.contains(el));
    })()`, 3000));

    console.log('\n=== 3. 没设壁纸时也回落到页面底色，不闪色 ===');
    await ev(`(function(){ XZ.pics().chuanxun = ''; XZ.applyChatPic(); return 1; })()`);
    ok('清掉壁纸后 data-cx 摘掉', await until(`!document.documentElement.hasAttribute('data-cx')`, 2000));
    ok('舞台仍透明、壁纸层无图、页面底照旧', await ev(`(function(){
      var v=document.querySelector('#cxVstage'), cs=getComputedStyle(v);
      var w=document.querySelector('.view.cx > .cx-wall');
      return cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none' &&
        getComputedStyle(w).backgroundImage === 'none';
    })()`));

    await ev(`document.querySelector('#cxVstage [data-act="end"]').click()`);
    ok('挂断后舞台摘掉', await until(`!document.querySelector('#cxVstage.on') && !document.querySelector('.call-ov')`, 3500));

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n===== ' + pass + ' pass / ' + fail + ' fail =====');
  } catch (e) {
    fail++;
    console.log('  FAIL 探针异常：' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
