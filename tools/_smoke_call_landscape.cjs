/* ===========================================================
   _smoke_call_landscape.cjs — 横屏/矮视口里视频通话的动作排不越界（2026-12-04）
   ------------------------------------------------------------
   多机型审计：640×320 触屏横屏，视频档的圆牌取 min(66vw,260px)＝260，
   名字/计时 + 动作排整块比视口高 200 多像素；`.call-ov` 又是 overflow:hidden，
   「语音/视频、免提、实时回复、自动念、挂断」整排掉到屏外——挂断都点不到。
   修法（CSS v314）：max-height:560px 档收圆牌（30vh/≤160）、名字/计时/内距，
   并给 .call-ov 补 overflow-y:auto 兜底。

   守这些：
     A 源码：v314 在、圆牌按 vh 收、overlay 可滚兜底
     B 640×320 / 740×360 / 568×320（触屏媒体特性）视频档：每枚动作钮都在屏内、
       中心点命中自己（真点得到）、按钮数 ≥4
     C 同尺寸语音档不回归：四枚都在屏内
     D 竖屏 360×640 视频档：仍用原来那档（动作排整排可见）
     E 反向对照：注回旧圆牌/旧内距/overflow:hidden，640×320 必须越界
   跑法：node tools/_smoke_call_landscape.cjs   （自起 8999）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8999;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-call-land-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
console.log('[A] 源码');
ok('v314 矮视口段在', /v314 · 矮视口（横屏）里视频通话/.test(css));
ok('视频圆牌按视口高收', /\.call-ov\[data-kind="video"\] \.call-orb\{width:min\(30vh,160px\)/.test(css));
ok('溢出时才挂滚动类（CSS + JS）', /\.call-ov\.is-scroll\{overflow-x:hidden;overflow-y:auto/.test(css) && /function fitCallScroll\(\)/.test(require('fs').readFileSync(path.join(ROOT,'js/view-chuanxun.js'),'utf8')));
ok('v320 整屏可滚（极端字号也能拿到挂断）', /v320 · 通话整屏/.test(css) && /\.call-ov\.is-scroll\{/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((q, s) => { const u = new URL(q.url, 'http://x'); let p = decodeURIComponent(u.pathname); if (p === '/' || !p) p = '/index.html'; fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); s.end(b); }); });

const MEASURE = `(function(){
  var hh=document.querySelector('.hello');if(hh&&hh.parentNode)hh.parentNode.removeChild(hh);
  var vh=window.innerHeight, vw=window.innerWidth, out={vh:vh,vw:vw,btns:[],doc:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth};
  var list=[].slice.call(document.querySelectorAll('.call-acts-main .call-btn'));
  out.n=list.length;
  out.btns=list.map(function(b){
    var r=b.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
    var hit=document.elementFromPoint(Math.min(vw-1,Math.max(0,cx)),Math.min(vh-1,Math.max(0,cy)));
    return {lb:(b.textContent||'').trim().slice(0,8), t:+r.top.toFixed(1), b:+r.bottom.toFixed(1),
            l:+r.left.toFixed(1), r:+r.right.toFixed(1),
            hit: !!(hit && (hit===b || b.contains(hit))),
            hd: hit ? (hit.tagName + '.' + (typeof hit.className === 'string' ? hit.className : '')) : null};
  });
  return out;
})()`;

const ZOOM = (z) => `(function(z){var a=document.querySelectorAll('.app *'),v=[];for(var i=0;i<a.length;i++){var f=parseFloat(getComputedStyle(a[i]).fontSize)||0;if(f>0)v.push([a[i],f]);}for(var j=0;j<v.length;j++)v[j][0].style.fontSize=(v[j][1]*z)+'px';return v.length;})(${z})`;

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=640,320', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { } if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text); return r.result && r.result.result ? r.result.result.value : undefined; };
    const touch = async () => {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'hover', value: 'none' }, { name: 'pointer', value: 'coarse' }, { name: 'any-hover', value: 'none' }, { name: 'any-pointer', value: 'coarse' }] });
    };
    const size = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 3, mobile: true }); await touch(); await sleep(260); };
    const open = async (kind) => {
      await ev(`try{XZ.callFloatAction&&XZ.callFloatAction('hangup')}catch(e){}`);
      await sleep(250);
      await ev(`XZ.openCall(${JSON.stringify(kind)})`);
      await sleep(560);
      /* 开屏公告卡（.hello）是用户要点掉的一层；它会盖住窄屏底排，量之前先收掉。 */
      await ev(`(function(){var h=document.querySelector('.hello');if(!h)return 1;var b=h.querySelector('.hello-ok');if(b)b.click();if(h.parentNode)h.parentNode.removeChild(h);return 1})()`);
      await sleep(200);
    };

    await size(640, 320);
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() });
    for (let i = 0; i < 90; i++) { if (await ev('!!(window.XZ&&document.body.dataset.view)')) break; await sleep(200); }
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b){b.classList.add('boot--out');if(b.parentNode)b.parentNode.removeChild(b);}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1})()`);
    await sleep(400);

    for (const [w, h] of [[640, 320], [740, 360], [568, 320]]) {
      console.log('\n[B] ' + w + '×' + h + ' 视频档（触屏）');
      await size(w, h);
      await open('video');
      const m = await ev(MEASURE);
      const bad = m ? m.btns.filter(b => b.t < -1 || b.b > m.vh + 1 || !b.hit) : [];
      ok('至少四枚动作钮', m && m.n >= 4, m && m.n);
      ok('每枚都在屏内', m && bad.length === 0, bad);
      ok('每枚中心点都命中自己（真点得到）', m && m.btns.every(b => b.hit), m && m.btns.filter(b => !b.hit));
      ok('页面无横向溢出', m && m.doc <= 1, m && m.doc);
      await ev(`try{XZ.callFloatAction&&XZ.callFloatAction('hangup')}catch(e){}`);
      await sleep(300);
    }

    console.log('\n[C] 640×320 语音档不回归');
    await size(640, 320);
    await open('voice');
    const v = await ev(MEASURE);
    ok('语音档四枚都在屏内', v && v.n >= 4 && v.btns.every(b => b.t >= -1 && b.b <= v.vh + 1), v && v.btns);
    await ev(`try{XZ.callFloatAction&&XZ.callFloatAction('hangup')}catch(e){}`);
    await sleep(300);

    console.log('\n[D] 竖屏 360×640 视频档');
    await size(360, 640);
    await open('video');
    const p = await ev(MEASURE);
    ok('竖屏五枚都在屏内', p && p.n >= 4 && p.btns.every(b => b.t >= -1 && b.b <= p.vh + 1), p && p.btns);
    await ev(`try{XZ.callFloatAction&&XZ.callFloatAction('hangup')}catch(e){}`);
    await sleep(300);

    console.log('\n[E] 反向对照：注回旧圆牌/旧内距/overflow:hidden');
    await size(640, 320);
    await open('video');
    await ev(`(function(){var s=document.createElement('style');s.id='clOld';s.textContent='@media (max-height:560px){.call-ov{overflow-y:hidden!important}.call-ov[data-kind="video"] .call-orb{width:min(66vw,260px)!important;height:min(66vw,260px)!important;margin-bottom:12px!important}.call-ov[data-kind="video"] .call-name{font-size:19px!important}.call-ov[data-kind="video"] .call-timer{font-size:22px!important;margin-top:10px!important}.call-acts{padding:8px 0 40px!important}}';document.head.appendChild(s);return 1})()`);
    await sleep(300);
    const e = await ev(MEASURE);
    ok('反向：动作排确实越出视口（判据非空转）', !!e && e.btns.some(b => b.b > e.vh + 1 || !b.hit), e && e.btns);
    await ev(`(function(){var s=document.getElementById('clOld');if(s)s.remove();try{XZ.callFloatAction&&XZ.callFloatAction('hangup')}catch(e){}})()`);

    console.log('\n[G] 320×568 · 字号 ×1.35：一滑到挂断');
    await size(320, 568);
    await open('video');
    await ev(ZOOM(1.35));
    /* 字号的跟手由 JS 在 resize 里重量（真机上 textZoom 在开页前就生效） */
    await ev(`window.dispatchEvent(new Event('resize')); 1`);
    await sleep(340);
    const g0 = await ev(MEASURE);
    ok('放大后确实有按钮越出（这一档才需要滚）', !!g0 && g0.btns.some(b => b.b > g0.vh + 1), g0 && g0.btns.filter(b => b.b > g0.vh + 1));
    await ev(`(function(){var ov=document.querySelector('.call-ov');if(ov)ov.scrollTop=9999;return 1})()`);
    await sleep(260);
    const g1 = await ev(MEASURE);
    ok('滚到底后每枚动作钮都在屏内', !!g1 && g1.btns.length >= 4 && g1.btns.every(b => b.t >= -1 && b.b <= g1.vh + 1), g1 && g1.btns);
    ok('滚到底后中心点命中自己', !!g1 && g1.btns.every(b => b.hit), g1 && g1.btns.filter(b => !b.hit));
    await ev(`(function(){var a=document.querySelectorAll('.app *');for(var i=0;i<a.length;i++)a[i].style.fontSize='';try{XZ.callFloatAction&&XZ.callFloatAction('hangup')}catch(e){}})()`);
    await sleep(250);

    console.log('\n[F] 收尾');
    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常 → ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill('SIGKILL'); } catch (e) { }
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    try { server.close(); } catch (e) { }
  }
  console.log('\n==== 横屏通话动作排：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})();
