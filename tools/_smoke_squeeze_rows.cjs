/* 全站「字被挤成竖排」的两处收口（v282，2026-12-02）
   ------------------------------------------------------------
   用户：「设置里天气的详情页面，左侧文字排版变成了一字一行」（v138 修的是天气那行）；
   随后「帮我检查还有没有其他页面有这种问题」——全站量了一遍，又抓到两处同款：
     ① 聊天美化 → 圆角/阴影/字号 那几行：.lk-tx 是 nowrap、胶囊又能收缩，
        360 宽下「随主题」被压到 38.7px —— 三行字塞进 28px 的丸子里（scrollHeight 35 > 27）。
     ② 夜间免打扰 → 「到点怎么办」那行：.row 默认 nowrap、右侧 .seg 不收缩，
        左侧 .k 被压到 5.8px ＝ 35 行（320 宽）。
   量具做三件事：
     · 源码：v282 三条规则都在，且 .lk-tx 没被改回 nowrap；
     · 真测（320/360/390）：胶囊不溢出、夜间那行标签 ≥ 100px；
     · **反向对照**：现场把这套规则改回旧样子，必须量出「竖排/溢出」——不然量具可能是空转。
   ⚠ 别把「胶囊宽 32px」当缺陷：圆点档与小/中/大 本来就是一枚一字。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8881, CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-squeeze-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); } }
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b); });
});

/* ---- 源码口径 ---- */
const cssRaw = read('css/muse-views.css');
/* ⚠ 注释里也写着「.lk-tx{flex-wrap:nowrap}」这句旧样子（说明用），
   所以判据必须先把注释剥掉，否则负向断言永远为假。 */
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
const appJs = read('js/app.js');
chk('源码：v282 段在（标题在注释里，读未剥注释的原文件）', /v282 · 又两处「字被挤成竖排」收口/.test(cssRaw));
chk('源码：档位胶囊允许换行（不是 nowrap）', /\.lk-tx\{[^}]*flex-wrap:wrap/.test(css) && !/\.lk-tx\{[^}]*flex-wrap:nowrap/.test(css));
chk('源码：档位胶囊不收缩、文字不折行', /\.lk-tx \.lk-b\{flex:0 0 auto;white-space:nowrap\}/.test(css));
chk('源码：夜间那行允许换行', /\.row\.night-mode-row\{flex-wrap:wrap\}/.test(css));
chk('源码：夜间那行标签 basis 不是 0', /\.row\.night-mode-row \.k\{flex:1 1 auto;min-width:0\}/.test(css));
chk('源码：夜里那行挂了 night-mode-row 这个钩子', /class="row night-mode-row"/.test(appJs));

const MEASURE = String.raw`(function(){
  var out={chips:[],night:null};
  var bs=document.querySelectorAll('.lk-tx .lk-b');
  for(var i=0;i<bs.length;i++){
    var b=bs[i],cs=getComputedStyle(b),r=b.getBoundingClientRect();
    if(r.width<1)continue;
    var t=(b.textContent||'').trim(); if(!t)continue;
    out.chips.push({t:t,w:+r.width.toFixed(1),sh:b.scrollHeight,ch:b.clientHeight,
      fs:parseFloat(cs.fontSize)||11});
  }
  var row=document.querySelector('.row.night-mode-row');
  if(row){
    var k=row.querySelector('.k'),seg=row.querySelector('.seg');
    var kr=k.getBoundingClientRect(),rr=row.getBoundingClientRect();
    var rg=document.createRange();rg.selectNodeContents(k);
    var tops={};
    [].slice.call(rg.getClientRects()).forEach(function(q){if(q.width>0.5)tops[Math.round(q.top)]=1});
    out.night={kw:+kr.width.toFixed(1),rw:+rr.width.toFixed(1),lines:Object.keys(tops).length,
      segW:seg?+seg.getBoundingClientRect().width.toFixed(1):0,
      segRight:seg?+seg.getBoundingClientRect().right.toFixed(1):0,rowRight:+rr.right.toFixed(1)};
  }
  return out;
})()`;

/* 反向对照：把 v282 的三条规则现场改回旧样子 */
const OLD = String.raw`(function(){
  var st=document.createElement('style');st.id='xz-old-squeeze';
  st.textContent='.lk-tx{flex-wrap:nowrap!important}'+
    '.lk-tx .lk-b{flex:1 1 auto!important;white-space:normal!important}'+
    '.row.night-mode-row{flex-wrap:nowrap!important}'+
    '.row.night-mode-row .k{flex:1 1 0%!important;min-width:0!important}';
  document.head.appendChild(st);return 1})()`;

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) { try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result.result.value;
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 12000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(200); } return false; };
    await send('Runtime.enable'); await send('Page.enable');

    const boot = async (W) => {
      await send('Emulation.setDeviceMetricsOverride', { width: W, height: 900, deviceScaleFactor: 2, mobile: true });
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?a=' + Date.now() + '#/home' });
      await waitFor(`!!document.querySelector('.cx-nav')`);
      await ev(`(function(){if(XZ.splash)XZ.splash.hide();var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
        for(var i=0;i<6;i++){var c=document.querySelector('.confirm');if(!c)break;var bs=[].slice.call(c.querySelectorAll('button'));if(!bs.length)break;bs[0].click();}
        return 1})()`);
      await sleep(350);
    };

    for (const W of [320, 360, 390]) {
      await boot(W);

      /* ① 聊天美化：档位胶囊 */
      await ev(`XZ.openFgBeauty()`);
      await sleep(700);
      await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('button');if(b)b.click();return 1}return 0})()`);
      await sleep(250);
      const m = await ev(MEASURE);
      const chips = (m && m.chips) || [];
      chk(`W=${W} 档位胶囊都在（量到 ${chips.length} 枚）`, chips.length >= 10, chips.length);
      const vert = chips.filter(c => c.sh > c.ch + 1);
      chk(`W=${W} 没有一枚胶囊把字竖着塞（scrollHeight 不超 clientHeight）`, vert.length === 0, vert.slice(0, 3));
      const narrow = chips.filter(c => c.t.length >= 2 && c.w < c.fs * (c.t.length - 0.4));
      chk(`W=${W} 多字胶囊宽度够（不被压成一条）`, narrow.length === 0, narrow.slice(0, 3));

      /* 反向对照：改回旧样子，必须复现「字塞不下」 */
      await ev(OLD);
      await sleep(160);
      const mOld = await ev(MEASURE);
      const chipsOld = (mOld && mOld.chips) || [];
      const vertOld = chipsOld.filter(c => c.sh > c.ch + 1);
      /* 390 一档旧规则也塞不爆（这正是用户 390 看不到这毛病的原因），不作判据 */
      if (W <= 360) chk(`W=${W} 反向对照：旧规则下确实有胶囊把字塞爆（${vertOld.length} 枚）`, vertOld.length > 0, vertOld.slice(0, 2));
      await ev(`(function(){var s=document.getElementById('xz-old-squeeze');if(s)s.remove();return 1})()`);
      await sleep(120);

      /* ② 夜间免打扰：到点怎么办 */
      await ev(`(function(){XZ.closeSheet&&XZ.closeSheet();return 1})()`);
      await sleep(220);
      await ev(`XZ.openNightPanel()`);
      await sleep(700);
      await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('button');if(b)b.click();return 1}return 0})()`);
      await sleep(250);
      const n = (await ev(MEASURE)).night;
      chk(`W=${W} 夜间那行在位`, !!n, n);
      if (n) {
        chk(`W=${W} 夜间标签不再被压扁（≥100px，实测 ${n.kw}）`, n.kw >= 100, n.kw);
        /* 标签是一句说明，两三行正常；这条只拦「一字一行」那类（几十行） */
        chk(`W=${W} 夜间标签行数正常（实测 ${n.lines} 行）`, n.lines <= 6, n.lines);
        chk(`W=${W} 三枚胶囊落在行内不越右缘`, n.segRight <= n.rowRight + 1, { seg: n.segRight, row: n.rowRight });
      }
      /* 反向对照 */
      await ev(OLD);
      await sleep(160);
      const nOld = (await ev(MEASURE)).night;
      chk(`W=${W} 反向对照：旧规则下标签被压成竖排（宽 ${nOld ? nOld.kw : '?'}，新规则 ${n.kw}）`,
        !!(nOld && n.kw && nOld.kw < n.kw * 0.55), nOld);
      await ev(`(function(){var s=document.getElementById('xz-old-squeeze');if(s)s.remove();return 1})()`);
      await ev(`(function(){XZ.closeSheet&&XZ.closeSheet();return 1})()`);
      await sleep(150);
    }

    chk('零异常', exceptions.length === 0, exceptions);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.close();
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
