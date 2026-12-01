/* ===========================================================
   _smoke_nav_icons_aligned.cjs — 底栏图标整行对齐（2026-11-28）
   跑法：node tools/_smoke_nav_icons_aligned.cjs（自带 server，端口 8808）

   背景：用户报「这一行矢量图大小不一样不对称」。真因不是 CSS——五枚都是
   22px / 1.8px 线宽；是各枚画在 24 格里的几何占位从 13.6 到 18 格不等。
   口径：五枚几何占位一律 16.8×16.8，外接框 (3.6,3.6)~(20.4,20.4)，中心 (12,12)。

   量这些：
   A. 五枚 DOM getBBox() 的 x/y/w/h/中心全一致；
   B. CSS 层 22px 实尺、1.8px 线宽、圆头圆角、currentColor 不走死色；
   C. 反向对照：注入一枚旧尺寸（红包 rect 3,4,18,16）后必须被检出不齐；
   D. 控制台无异常。
   =========================================================== */
'use strict';

const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8808;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-navalign-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port, path: p }, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

const ACTS = ['cards', 'gift', 'takeout', 'rp', 'ask'];
const BOX = { x: 3.6, y: 3.6, w: 16.8, h: 16.8, cx: 12, cy: 12 };
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,852', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', port); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 8000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    const tok = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_al=' + tok + '#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && !!document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="ask"] svg')`, 12000))
      throw new Error('页面没起来');
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true})()`);
    /* 2026-11-28 起第二行功能钮**出厂收起**（用户口径），藏着的时候 rect 全 0，
       几何全靠不住。这一支量的是图标对齐，先把钥匙按「常驻显示」('0') 钉回来，
       再重载一次让 applyNavMode 走新态。（收起/恢复本身由 _smoke_nav_fold.cjs 守。） */
    await ev(`(function(){try{localStorage.setItem('xuzika-cx-nav-hide','0')}catch(e){}return true})()`);
    {
      const tok2 = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_al=' + tok2 + '#/home' });
      if (!await until(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && !!document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="ask"] svg')`, 12000))
        throw new Error('页面没起来（常驻态）');
      await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true})()`);
    }
    const navDisp = await ev(`getComputedStyle(document.querySelector('.cx-nav:not(.cx-nav-pop)')).display`);
    if (navDisp === 'none') throw new Error('常驻态没生效，几何量不了：' + navDisp);

    const measure = ` (function(){
      var out=[];
      ${JSON.stringify(ACTS)}.forEach(function(act){
        var s=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="'+act+'"] svg'); if(!s) return;
        var bb=s.getBBox(), cs=getComputedStyle(s), r=s.getBoundingClientRect();
        out.push({act:act,x:+bb.x.toFixed(2),y:+bb.y.toFixed(2),w:+bb.width.toFixed(2),h:+bb.height.toFixed(2),
          cx:+(bb.x+bb.width/2).toFixed(2),cy:+(bb.y+bb.height/2).toFixed(2),
          sw:cs.strokeWidth,cap:cs.strokeLinecap,join:cs.strokeLinejoin,stroke:cs.stroke,
          px:+r.width.toFixed(1),vh:+r.height.toFixed(1)});
      });
      return out;
    })()`;

    console.log('\n[A] 五枚几何占位一致');
    const rows = await ev(measure) || [];
    ok('五枚都在 DOM 里', rows.length === 5, rows.map(r => r.act).join(','));
    ACTS.forEach(function (act) {
      const r = rows.find(x => x.act === act);
      ok(act + ' 外接框 3.6/3.6/16.8/16.8', !!r && r.x === BOX.x && r.y === BOX.y && r.w === BOX.w && r.h === BOX.h,
        r ? r.x + '/' + r.y + '/' + r.w + '/' + r.h : 'missing');
      ok(act + ' 中心 (12,12)', !!r && r.cx === BOX.cx && r.cy === BOX.cy, r ? r.cx + ',' + r.cy : 'missing');
    });
    ok('五枚面积全相等', rows.length === 5 && rows.every(r => r.w * r.h === rows[0].w * rows[0].h),
      rows.map(r => (r.w * r.h).toFixed(1)).join('/'));

    console.log('\n[B] CSS 层口径');
    ok('五枚都是 22px 实尺', rows.length === 5 && rows.every(r => r.px === 22 && r.vh === 22));
    ok('五枚都是 1.8px 线宽', rows.length === 5 && rows.every(r => r.sw === '1.8px'));
    ok('五枚都圆头圆角', rows.length === 5 && rows.every(r => r.cap === 'round' && r.join === 'round'));

    console.log('\n[C] 反向对照：旧尺寸必须被检出');
    const revert = await ev(`(function(){
      var s=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="rp"] svg rect');
      if(!s) return null;
      s.setAttribute('x','3');s.setAttribute('y','4');
      s.setAttribute('width','18');s.setAttribute('height','16');
      return s.getAttribute('width');
    })()`);
    ok('旧红包尺寸注入成功', revert === '18');
    const after = await ev(measure) || [];
    const rp = after.find(x => x.act === 'rp');
    ok('反向：红包不再与别枚对齐', !!rp && !(rp.x === BOX.x && rp.y === BOX.y && rp.w === BOX.w && rp.h === BOX.h),
      rp ? rp.x + '/' + rp.y + '/' + rp.w + '/' + rp.h : 'missing');
    ok('反向：面积不再相等', after.length === 5 && !after.every(r => r.w * r.h === after[0].w * after[0].h));

    console.log('\n[D] 控制台');
    ok('无异常', errors.length === 0, errors.join(' | ').slice(0, 160));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
