/* _smoke_upd_opt.cjs — 更新公告 / 版本更新：可读性与窄屏再收一档（2026-12-24）
   用户：「还能怎么优化吗？」四件：
     ① 公告抬头版名与列表第一组重复 → 多版时去掉顶部那行（单版保留）；
     ② 公告 9~10.5px / 版本页 10~10.5px 小字统一抬到 ≥11px；
     ③ 320 宽分类胶囊 3+1 落单 → 2×2 等宽网格；
     ④ 滚动提示胶囊不再在玻璃卡内叠第二层模糊；版本页卡片标题改「线上版本」不再重复页名。
   跑法：node tools/_smoke_upd_opt.cjs（源码；XZ_SERVE=dist 跑 dist） */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PROFILE = path.join(os.tmpdir(), 'xz-upd-opt-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
const src = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

(async () => {
  console.log('\n[1] 源码口径');
  const boot = src('js/boot.js'), app = src('js/app.js'), mv = src('css/muse-views.css'), en = src('js/lang-en.js');
  ok('公告多版去重：e.name && list.length <= 1 才出 .hello-upd-name',
    /e\.name && list\.length <= 1 \? '<p class="hello-upd-name">'/.test(boot));
  ok('版本页卡片标题改「线上版本」+ 英译 Online version',
    /<span class="ver-upd-tt">线上版本<\/span>/.test(app) && /'线上版本': 'Online version'/.test(en));
  const v520 = mv.slice(mv.indexOf('v520 · 更新公告 / 版本更新：可读性与窄屏再收一档'));
  ok('CSS v520：公告/版本页小字全部抬到 ≥11px（分类胶囊/列表/版本组头/展开钮/合计/检查更新/签名/同意话术/滚动提示/版本状态/提示/日期计数/版本号行/展开全部）',
    v520.length > 800 &&
    /\.hello-ver\{font-size:11px\}/.test(v520) && /\.hello-upd-v\{font-size:11px\}/.test(v520) &&
    /\.hello-upd-cat\{font-size:11px;height:28px\}/.test(v520) && /\.hello-upd-cat i\{font-size:11px\}/.test(v520) &&
    /\.hello-upd-fold\{font-size:11px\}/.test(v520) && /\.hello-upd-list li\{font-size:11\.5px;line-height:1\.72\}/.test(v520) &&
    /\.hello-upd-ver b\{font-size:11px/.test(v520) && /\.hello-upd-more\{font-size:11px\}/.test(v520) &&
    /\.hello-upd-sum\{font-size:11px\}/.test(v520) && /\.hello-chk\{font-size:11px\}/.test(v520) &&
    /\.hello-sig\{font-size:11px\}/.test(v520) && /\.hello-agree\{font-size:11px\}/.test(v520) &&
    /\.hello-scrollhint,\.hello-scrollhint span\{font-size:11px\}/.test(v520) &&
    /\.sheet-full \.ver-wrap \.ver-meta\{font-size:11px\}/.test(v520) &&
    /\.sheet-full \.ver-wrap \.ver-day-n\{font-size:11px\}/.test(v520) &&
    /\.sheet-full \.ver-wrap \.ver-v\{font-size:11px\}/.test(v520) &&
    /\.sheet-full \.ver-wrap \.ver-all\{font-size:11px\}/.test(v520) &&
    /\.ver-upd-st\{font-size:11px\}/.test(v520) && /\.ver-upd-hint\{font-size:11px/.test(v520));
  ok('CSS v520：≤350 宽分类胶囊 2×2 等宽网格（不落单）',
    /@media \(max-width:350px\)\{\s*\.hello-upd-cats\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:5px\}/.test(v520) &&
    /\.hello-upd-cat\{justify-content:center;width:100%\}/.test(v520));
  ok('CSS v514：滚动提示胶囊在玻璃卡内不再挂 backdrop-filter，渐隐 72%',
    /html\[data-glass="1"\] \.hello-scrollhint\{[\s\S]*?var\(--paper\) 72%, transparent/.test(mv) &&
    !/\.hello-scrollhint span\{[^}]*backdrop-filter/.test(mv.slice(mv.indexOf('v514 · 更新公告 / 版本更新'))));

  if (process.env.XZ_STATIC_ONLY === '1') {
    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }

  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(d); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port, URL = 'http://127.0.0.1:' + PORT + '/index.html';
  let dp = 0;
  const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', URL + '#/home'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 100 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page'); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params && m.params.exceptionDetails; errs.push((d && d.exception && d.exception.description) || (d && d.text) || 'err'); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: URL + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`).catch(() => false)) break; await sleep(150); }
    await sleep(450);
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide()}catch(e){};document.querySelectorAll('#boot,.hello,.hello-ov,.gate,.confirm').forEach(function(e){e.remove()});return 1})()`);
    await sleep(200);

    const tinyJudge = `(function(root){
      if(!root) return ['no-root'];
      var out=[];
      [].slice.call(root.querySelectorAll('*')).forEach(function(e){
        var has=false;
        for(var i=0;i<e.childNodes.length;i++){var n=e.childNodes[i]; if(n.nodeType===3&&n.textContent.trim()) has=true;}
        if(!has) return;
        var cs=getComputedStyle(e);
        if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0) return;
        var r=e.getBoundingClientRect(); if(r.width<1||r.height<1) return;
        var fs=parseFloat(cs.fontSize);
        if(fs>0&&fs<10.95){var c=String(e.className||'').split(/\\s+/).slice(0,2).join('.');out.push(e.tagName.toLowerCase()+(c?'.'+c:'')+' '+fs+'px "'+e.textContent.trim().slice(0,10)+'"');}
      });
      return out;
    })`;

    console.log('\n[2] 430 宽：公告去重 · 小字 ≥11px · 提示胶囊不叠模糊');
    await ev(`(function(){ if(XZ.splash&&XZ.splash.hello) XZ.splash.hello(); return 1; })()`);
    await sleep(850);
    const h430 = await ev(`(function(){
      var multi = ((XZ.CHANGELOG_HEAD&&XZ.CHANGELOG_HEAD.today)||[]).length > 1;
      var nameEl = document.querySelector('.hello-upd-name');
      var firstVer = document.querySelector('.hello-upd-list li.hello-upd-ver');
      var headName = (XZ.CHANGELOG_HEAD&&XZ.CHANGELOG_HEAD.name)||'';
      var pill = document.querySelector('.hello-scrollhint span');
      var cp = pill?getComputedStyle(pill):null;
      var hint = document.querySelector('.hello-scrollhint');
      var cs = hint?getComputedStyle(hint):null;
      return { multi: multi, hasName: !!nameEl, firstVer: firstVer?firstVer.textContent.trim():'',
        headName: headName, nameCount: (document.querySelector('.hello-upd')?document.querySelector('.hello-upd').textContent.split(headName).length-1:0),
        pillBf: cp?(cp.backdropFilter||cp.webkitBackdropFilter||''):null,
        pillFs: cp?(parseFloat(cp.fontSize)||0):0,
        hintBi: cs?cs.backgroundImage:'',
        tiny: (${tinyJudge})(document.querySelector('.hello')) };
    })()`);
    ok('公告多版时不再重复版名（顶部 .hello-upd-name 收起，列表第一组写明 v…＋版名，正文里版名只出现一次）',
      h430.multi && h430.hasName === false && h430.firstVer.indexOf(h430.headName) >= 0 && h430.nameCount === 1, { firstVer: h430.firstVer.slice(0, 32), nameCount: h430.nameCount });
    ok('公告可见文字全部 ≥11px', Array.isArray(h430.tiny) && h430.tiny.length === 0, h430.tiny);
    ok('滚动提示胶囊不再挂第二层模糊、渐隐是半透纸色 72%',
      !/blur/.test(h430.pillBf || '') && h430.pillFs >= 11 && /color\(srgb|rgba?\(/.test(h430.hintBi || '') && !/rgb\(255, 255, 255\)/.test(h430.hintBi || ''),
      { pillBf: h430.pillBf, pillFs: h430.pillFs, hintBi: (h430.hintBi || '').slice(0, 60) });

    console.log('\n[3] 版本更新面板：标题不重复 · 小字 ≥11px · 卡片仍是玻璃');
    await ev(`(function(){var b=document.querySelector('.hello-ver'); if(b) b.click(); return 1;})()`);
    await sleep(1000);
    const v430 = await ev(`(function(){
      var tt = document.querySelector('.ver-upd-tt');
      var upd = document.querySelector('.ver-upd'); var us = upd?getComputedStyle(upd):null;
      return { tt: tt?tt.textContent.trim():'', updBg: us?us.backgroundColor:'', updBf: us?(us.backdropFilter||us.webkitBackdropFilter||''):'',
        tiny: (${tinyJudge})(document.querySelector('.ver-wrap')) };
    })()`);
    ok('版本卡标题是「线上版本」（不再和面板标题「版本更新」重复）', v430.tt === '线上版本', v430.tt);
    ok('版本更新面板可见文字全部 ≥11px', Array.isArray(v430.tiny) && v430.tiny.length === 0, v430.tiny);
    ok('版本更新卡仍吃玻璃（半透＋模糊）', /color\(srgb/.test(v430.updBg || '') && /blur/.test(v430.updBf || ''), { bg: v430.updBg, bf: v430.updBf });

    console.log('\n[4] 320 宽：公告分类胶囊 2×2 不落单、无横向溢出');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true });
    await ev(`(function(){try{XZ.closeSheet&&XZ.closeSheet();}catch(e){} document.querySelectorAll('.hello').forEach(function(e){e.remove()}); return 1})()`);
    await sleep(300);
    await ev(`(function(){ if(XZ.splash&&XZ.splash.hello) XZ.splash.hello(); return 1; })()`);
    await sleep(850);
    const h320 = await ev(`(function(){
      var cats=[].slice.call(document.querySelectorAll('.hello-upd-cat'));
      var rows={}; cats.forEach(function(e){var t=Math.round(e.getBoundingClientRect().top); (rows[t]=rows[t]||[]).push(e.textContent.trim());});
      var arr=Object.keys(rows).sort(function(a,b){return a-b;}).map(function(k){return rows[k];});
      var card=document.querySelector('.hello-card'); var cr=card?card.getBoundingClientRect():null;
      return { rows: arr, overflowX: document.documentElement.scrollWidth>innerWidth+1, cardW: cr?Math.round(cr.width):0,
        tiny: (${tinyJudge})(document.querySelector('.hello')) };
    })()`);
    ok('320 宽分类胶囊 2×2 两行、每行两枚（不再 3+1 落单）',
      h320.rows.length === 2 && h320.rows[0].length === 2 && h320.rows[1].length === 2, h320.rows);
    ok('320 宽公告不横向溢出、可见文字仍 ≥11px', h320.overflowX === false && Array.isArray(h320.tiny) && h320.tiny.length === 0, { overflowX: h320.overflowX, tiny: h320.tiny });

    console.log('\n[5] 零异常');
    ok('全程无运行时异常', errs.length === 0, errs.slice(0, 3));
    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    console.error('ERR', e && e.stack || e); fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 400);
  }
  process.exit(fail ? 1 : 0);
})();
