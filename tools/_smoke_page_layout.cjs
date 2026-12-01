/* ===========================================================
   _smoke_page_layout.cjs — 逐页版式体检（2026-11-29）
   由 _scratch/xz_page_audit.cjs 提成正式量具；自己起 HTTP（默认 8795，XZ_AUDIT_PORT 可改）。
   跑法：node tools/_smoke_page_layout.cjs
        XZ_AUDIT_SHOT=1 node tools/_smoke_page_layout.cjs   # 顺带出图到 _shots/audit2/

   钉三条规矩，防改版退回去：
   ① 正文与标签 ≥11px；只有 mono 小戳（font-family 落在 monospace 栈、且 ≥9.5px）可以例外。
   ② 非横滚容器不横向溢出：右缘超视口的元素必须落在 overflow-x:auto/scroll/hidden 的祖先里
      （.bx-tags / .shop-cats 这类横滚胶囊是合法溢出）。
   ③ 超过 2 屏的整页必须有分组/跳组控件（.pc-quick / .pc-tabs / .mc-tags），不许一长条摊到底。
   每一页另外报指标：几屏 / pcard / row / 横向溢出数 / 最小字号数。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.XZ_AUDIT_PORT || 8795);
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-layout-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'audit2');
const SHOT = !!process.env.XZ_AUDIT_SHOT;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  if (SHOT) fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(), errors = [];
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.text));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async name => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, '_' + name + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(4200);
    await ev(`(function(){
      var h=document.querySelector('.hello');if(h)h.remove();
      for(var i=0;i<8;i++){var c=document.querySelector('.confirm');if(!c)break;var bs=[].slice.call(c.querySelectorAll('button'));var b=bs.filter(function(x){return /先不用|别再问我|不用了/.test(x.textContent);})[0]||bs[bs.length-1];if(!b)break;b.click();}
      try{XZ.season&&XZ.season.setWeather&&XZ.season.setWeather('none');}catch(e){}
      try{localStorage.setItem('xuzika-boot-skip','1');}catch(e){}
      return 1;
    })()`);

    const metrics = async label => {
      const m = await ev(`(function(){
        var stage=document.querySelector('.stage');
        var scroller=null, best=0;
        [].forEach.call(document.querySelectorAll('.vbody,.sheet-bd,.pd-body,.lib-page,.lt-scroll'),function(e){
          if(e.scrollHeight>best){best=e.scrollHeight;scroller=e;}
        });
        var vh=window.innerHeight||920;
        /* 横向溢出：右缘超视口，且不在横滚/裁切容器里 */
        var over=[], badOver=[];
        [].forEach.call(document.querySelectorAll('.stage *'),function(e){
          if(e.closest('[hidden]')) return;
          var r=e.getBoundingClientRect();
          if(!(r.width>0 && r.height>0 && r.right>window.innerWidth+1 && r.width<window.innerWidth*1.5)) return;
          var p=e.parentElement, clipped=false, clipKind='';
          while(p && p!==stage){
            var ox=getComputedStyle(p).overflowX;
            if(ox==='auto'||ox==='scroll'||ox==='hidden'){clipped=true;clipKind=ox;break;}
            p=p.parentElement;
          }
          var tag=(e.className||e.tagName)+':'+Math.round(r.right);
          over.push(tag);
          if(!clipped) badOver.push(tag);
        });
        /* 最小可见字号：记下字体族，mono 小戳才允许 <11px */
        var tiny=[], badTiny=[];
        [].forEach.call(document.querySelectorAll('.stage *'),function(e){
          if(!e.childNodes.length || e.closest('[hidden]')) return;
          var hasText=false;
          for(var i=0;i<e.childNodes.length;i++){if(e.childNodes[i].nodeType===3&&e.childNodes[i].textContent.trim())hasText=true;}
          if(!hasText) return;
          var cs=getComputedStyle(e), fs=parseFloat(cs.fontSize)||0;
          if(!fs || fs>=11) return;
          var mono=/mono/i.test(cs.fontFamily);
          var item={fs:fs, fam:cs.fontFamily.slice(0,28), tag:String(e.className||e.tagName)};
          tiny.push(fs+':'+(e.className||e.tagName));
          if(!mono || fs<9.5) badTiny.push(item);
        });
        return { vh:vh, scroll:best, screens:+(best/vh).toFixed(2),
          pcard:document.querySelectorAll('.pcard').length,
          row:document.querySelectorAll('.row').length,
          drow:document.querySelectorAll('.dv-row,.drawer-item').length,
          btns:document.querySelectorAll('button:not([hidden])').length,
          groups:!!document.querySelector('.pc-quick,.pc-tabs,.mc-tags'),
          over:over.slice(0,4), overN:over.length, badOver:badOver.slice(0,4), badOverN:badOver.length,
          tinyN:tiny.length, tiny:tiny.slice(0,5), badTiny:badTiny.slice(0,4), badTinyN:badTiny.length };
      })()`);
      if (m && m.__err) throw new Error(label + '：' + m.__err);
      console.log('  ' + label.padEnd(11) + JSON.stringify({ screens: m.screens, pcard: m.pcard, row: m.row,
        drow: m.drow, btns: m.btns, overN: m.overN, tinyN: m.tinyN }));
      ok(label + '：正文/标签都 ≥11px（mono 小戳除外）', m.badTinyN === 0, JSON.stringify(m.badTiny));
      ok(label + '：没有非横滚容器的横向溢出', m.badOverN === 0, JSON.stringify(m.badOver));
      if (m.screens > 2) ok(label + '：超 2 屏有分组/跳组控件', m.groups === true, 'screens=' + m.screens);
      await shot(label);
    };

    const routes = ['cards', 'letter', 'divine', 'box', 'cabinet', 'glyph', 'period', 'settings'];
    for (const r of routes) {
      await ev(`location.hash = '#/${r}'`);
      await sleep(1200);
      await metrics(r);
    }
    await ev(`location.hash = '#/profile?cid=' + XZ.contactId()`);
    await sleep(1200);
    await metrics('profile');
    await ev(`location.hash = '#/home'`); await sleep(800);
    for (const [name, fn] of [['records', 'XZ.openRecords()'], ['stats', 'XZ.openChatStats()'],
      ['calllog', 'XZ.openCallLog()'], ['appearance', 'XZ.openAppearance()'], ['ta', 'XZ.openTaPanel()']]) {
      await ev(`${fn}`); await sleep(900);
      await metrics(name);
      await ev(`XZ.closeSheet()`); await sleep(250);
    }
    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.error('  量具异常：', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
