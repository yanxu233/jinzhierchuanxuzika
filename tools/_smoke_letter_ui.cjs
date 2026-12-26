/* 序字卡 · 读信底栏动作条排版量具（2026-12-26）
   用户：「来信的ui还能怎么优化，底部按钮排版突兀」。
   旧底栏按钮 flex:0 0 auto、11px 小药丸全缩在左侧，430 屏右边空掉大半条，
   2 枚（聊天里摊开：去信箱｜回一封信）像被甩在角落，点击热区只有 29px。
   v532 后：主按钮「回一封信」墨底吃右端余宽，次级药丸均分其余空间，
   整条铺满、全部 44px 高、间距 8px；主按钮唯一墨底；夜档低白、关玻璃回实纸。
   本量具守：S 静态规则/顺序 · 430 四钮 / 两钮铺满与热区 · 320 不溢出不断字
   · 夜档与关玻璃 · 反向对照（改回 flex:0 0 auto 能被抓到）· 零异常。
   跑法：node tools/_smoke_letter_ui.cjs（XZ_ROOT=dist 走产物）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-letter-ui-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
const cssSrc = fs.readFileSync(path.join(SRC, 'css/muse-views.css'), 'utf8');
const coreSrc = fs.readFileSync(path.join(SRC, 'js/core.js'), 'utf8');

function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, (r) => {
    let s = ''; r.on('data', (d) => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(async () => {
  console.log('\n[S] 静态：v532 段 / 铺满规则 / 主次顺序');
  const v532 = (cssSrc.match(/v532 · 读信底栏动作条重排[\s\S]*$/) || [''])[0];
  ok('CSS v532 段在', !!v532 && /v532 · 读信底栏动作条重排/.test(cssSrc));
  ok('动作条整行 flex 且宽 100%', /\.sheet-ft \.lf-acts\{[\s\S]*?display:flex;align-items:stretch;flex-wrap:nowrap;gap:8px;[\s\S]*?width:100%/.test(v532));
  ok('各枚药丸统一 min-height:44px 且均分', /\.sheet-ft \.lf-acts \.pbtn\{[\s\S]*?flex:1 1 0;[\s\S]*?min-height:44px;height:44px;/.test(v532));
  ok('主按钮 #lfReply 吃更大余宽（flex:1.65）且唯一墨底', /#lfReply\{[\s\S]*?flex:1\.65 1 0;[\s\S]*?background-color:var\(--ink-fill\)/.test(v532));
  ok('夜档与关玻璃各有兜底段', /html\[data-theme="night"\] \.sheet-ft \.lf-acts #lfReply/.test(v532)
    && /html\[data-glass="0"\] \.sheet-ft \.lf-acts \.pbtn/.test(v532));
  ok('窄屏 359 有字号/间距收紧且仍 ≥11px', /@media \(max-width:359px\)\{[\s\S]*?font-size:11\.5px/.test(v532));
  const actsAt = coreSrc.indexOf("var acts = '';");
  const sheetAt = coreSrc.indexOf('XZ.sheet(mine ?', actsAt);
  const actsBlock = actsAt >= 0 && sheetAt > actsAt ? coreSrc.slice(actsAt, sheetAt) : '';
  const order = ['id="lfGo"', 'id="lfFav"', 'id="lfUnread"', 'id="lfDel"', 'id="lfReply"'].map((k) => actsBlock.indexOf(k));
  ok('DOM 顺序：次级在前、唯一主按钮「回一封信」压轴且排在最后',
    order.every((n) => n >= 0) && order[0] < order[1] && order[1] < order[2] && order[2] < order[3] && order[3] < order[4],
    JSON.stringify(order));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    if (!devPort) throw new Error('Chrome devtools did not start');
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(200);
    }
    const page = (list || []).find((t) => t.type === 'page');
    if (!page) throw new Error('No page target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + ((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      fs.mkdirSync(process.env.SHOT_DIR, { recursive: true });
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) fs.writeFileSync(path.join(process.env.SHOT_DIR, name + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    const tap = async (sel) => {
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el){try{el.scrollIntoView({block:'center',inline:'nearest'})}catch(e){}}return !!el})()`);
      await sleep(120);
      const box = await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null;
        var r=el.getBoundingClientRect(); if(!r.width||!r.height) return null;
        var x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2), t=document.elementFromPoint(x,y);
        return {x:x,y:y,hit:!!(t&&(t===el||el.contains(t)))};
      })()`);
      if (!box || !box.hit) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', buttons: 0, clickCount: 1 });
      return true;
    };

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await sleep(300);
    await ev(`(function(){
      var s=document.createElement('style');
      s.textContent='.confirm,.boot,.hello-card,.toast-stack,.ov:not(.ov-full){display:none!important}';
      document.head.appendChild(s);
      XZ.data.contacts=[{id:'c0',name:'阿甲',sign:'',avatar:''},{id:'c1',name:'阿乙',sign:'',avatar:''}];
      XZ.data.activeChat='c0';
      XZ.data.chats={c0:{id:'c0',msgs:[]},c1:{id:'c1',msgs:[]}};
      var now=Date.now();
      XZ.data.letters=[
        {id:'P1',from:'ta',kind:'proactive',cid:'c0',text:'阿甲写来的一封信',t:now-1000,read:false},
        {id:'P3',from:'ta',kind:'proactive',cid:'c0',text:'另一封',t:now-3000,read:true}
      ];
      XZ.flush(); XZ.touch();
      location.hash='#/letter';
      return true;
    })()`);
    for (let i = 0; i < 60; i++) {
      const ready = await ev(`location.hash==='#/letter' && !!document.querySelector('.mail-row[data-id="P1"]')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await sleep(300);

    /* 读底栏量尺：一次把四/两枚按钮的几何、颜色、字号、可点性都量出来 */
    const measure = () => ev(`(function(){
      var foot=document.querySelector('.sheet-ft'), row=document.querySelector('.sheet-ft .lf-acts');
      if(!foot||!row) return null;
      var fr=foot.getBoundingClientRect(), rr=row.getBoundingClientRect(), fs=getComputedStyle(foot);
      var btns=Array.prototype.map.call(row.querySelectorAll('.pbtn'), function(b){
        var r=b.getBoundingClientRect(), s=getComputedStyle(b);
        var cx=Math.round(r.left+r.width/2), cy=Math.round(r.top+r.height/2), hit=document.elementFromPoint(cx,cy);
        return { id:b.id, text:b.textContent, left:+r.left.toFixed(2), right:+r.right.toFixed(2),
          top:+r.top.toFixed(2), w:+r.width.toFixed(2), h:+r.height.toFixed(2),
          bg:s.backgroundColor, fg:s.color, fs:parseFloat(s.fontSize), lh:s.lineHeight,
          sw:b.scrollWidth, cw:b.clientWidth, hit:!!(hit&&(hit===b||b.contains(hit))),
          order:Array.prototype.indexOf.call(row.children,b) };
      });
      return { foot:{left:fr.left,right:fr.right,top:fr.top,pl:parseFloat(fs.paddingLeft),pr:parseFloat(fs.paddingRight)},
        row:{left:+rr.left.toFixed(2),right:+rr.right.toFixed(2),w:+rr.width.toFixed(2)},
        btns:btns, docOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth };
    })()`);
    const dark = (c) => {
      const m = String(c || '').match(/[\d.]+/g) || [];
      if (m.length === 4 && +m[3] === 0) return false;
      if (m.length === 4 && +m[3] < 0.35) return false;
      return m.length >= 3 && +m[0] < 120 && +m[1] < 120 && +m[2] < 120;
    };
    const near = (a, b, eps) => Math.abs(a - b) <= (eps == null ? 1 : eps);
    const gapsOf = (bs) => bs.slice(1).map((b, i) => +(b.left - bs[i].right).toFixed(2));

    console.log('\n[1] 430 宽 · 信箱读信四钮');
    ok('P1 真点得开', await tap('.mail-row[data-id="P1"]'));
    for (let i = 0; i < 40; i++) {
      const open = await ev(`!!document.querySelector('.sheet .letter-full.lt-read')`).catch(() => false);
      if (open) break;
      await sleep(120);
    }
    await sleep(250);
    const m4 = await measure();
    ok('四枚动作都在：收藏 / 标未读 / 删除 / 回一封信',
      m4 && m4.btns.map((b) => b.id).join(',') === 'lfFav,lfUnread,lfDel,lfReply',
      m4 && m4.btns.map((b) => b.id).join(','));
    ok('全部 44px 高、同一顶线', m4 && m4.btns.every((b) => near(b.h, 44, 0.6) && near(b.top, m4.btns[0].top, 0.6)),
      m4 && JSON.stringify(m4.btns.map((b) => ({ id: b.id, h: b.h, top: b.top }))));
    ok('动作条铺满底栏内容宽（左右留白 20/20）',
      m4 && near(m4.row.left, m4.foot.left + m4.foot.pl, 1.2) && near(m4.row.right, m4.foot.right - m4.foot.pr, 1.2),
      m4 && JSON.stringify({ row: m4.row, foot: m4.foot }));
    ok('四枚间距相等（8px）', m4 && gapsOf(m4.btns).every((g) => near(g, 8, 0.8)), m4 && JSON.stringify(gapsOf(m4.btns)));
    ok('主按钮比任一一次级药丸宽', m4 && m4.btns[3].w > Math.max(m4.btns[0].w, m4.btns[1].w, m4.btns[2].w) + 10,
      m4 && JSON.stringify(m4.btns.map((b) => ({ id: b.id, w: b.w }))));
    ok('只有「回一封信」是墨底，其余是浅纸药丸',
      m4 && dark(m4.btns[3].bg) && m4.btns.slice(0, 3).every((b) => !dark(b.bg)),
      m4 && JSON.stringify(m4.btns.map((b) => ({ id: b.id, bg: b.bg }))));
    ok('每枚文字 ≥11px 且不裁字', m4 && m4.btns.every((b) => b.fs >= 11 && b.sw <= b.cw + 1),
      m4 && JSON.stringify(m4.btns.map((b) => ({ id: b.id, fs: b.fs, sw: b.sw, cw: b.cw }))));
    ok('每枚中心都真点得到（无遮挡）', m4 && m4.btns.every((b) => b.hit));
    await shot('letter_ui_430');

    console.log('\n[2] 430 宽 · 聊天里摊开两钮（去信箱｜回一封信）');
    await ev(`(function(){ XZ.closeSheet(); return true; })()`);
    await sleep(250);
    await ev(`(function(){
      window.__letterReply = 0;
      XZ.openLetterSheet(XZ.letterById('P1'), { goMailbox: true, onReply: function(){ window.__letterReply++; } });
      return true;
    })()`);
    await sleep(450);
    const m2 = await measure();
    ok('两钮顺序：去信箱在左、回一封信在右',
      m2 && m2.btns.map((b) => b.id).join(',') === 'lfGo,lfReply',
      m2 && m2.btns.map((b) => b.id).join(','));
    ok('两钮也铺满整条（无左下缩成一团）',
      m2 && near(m2.row.left, m2.foot.left + m2.foot.pl, 1.2) && near(m2.row.right, m2.foot.right - m2.foot.pr, 1.2)
      && m2.btns[0].left <= m2.row.left + 1 && m2.btns[1].right >= m2.row.right - 1,
      m2 && JSON.stringify({ row: m2.row, btns: m2.btns.map((b) => ({ id: b.id, l: b.left, r: b.right })) }));
    ok('两钮同高 44px、间距 8px、主按钮更宽',
      m2 && m2.btns.every((b) => near(b.h, 44, 0.6)) && near(gapsOf(m2.btns)[0], 8, 0.8)
      && m2.btns[1].w > m2.btns[0].w + 20,
      m2 && JSON.stringify(m2.btns.map((b) => ({ id: b.id, w: b.w, h: b.h }))));
    ok('主按钮唯一墨底、去信箱是轻药丸', m2 && dark(m2.btns[1].bg) && !dark(m2.btns[0].bg),
      m2 && JSON.stringify(m2.btns.map((b) => ({ id: b.id, bg: b.bg }))));
    ok('两钮中心都真点得到', m2 && m2.btns.every((b) => b.hit));
    await shot('letter_ui_2btn');
    ok('真点「回一封信」触发回调并关层', await tap('#lfReply'));
    await sleep(250);
    ok('回调落地、层已关', await ev(`window.__letterReply===1 && !document.querySelector('.sheet')`));

    console.log('\n[3] 320 窄屏 · 四钮仍一行铺满不断字');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    await sleep(300);
    ok('320 再开四钮信', await tap('.mail-row[data-id="P1"]'));
    for (let i = 0; i < 40; i++) {
      const open = await ev(`!!document.querySelector('.sheet .letter-full.lt-read')`).catch(() => false);
      if (open) break;
      await sleep(120);
    }
    await sleep(280);
    const m320 = await measure();
    ok('320 四钮全在且一行（同一顶线）',
      m320 && m320.btns.length === 4 && m320.btns.every((b) => near(b.top, m320.btns[0].top, 0.6)),
      m320 && JSON.stringify(m320.btns.map((b) => ({ id: b.id, top: b.top }))));
    ok('320 动作条仍铺满底栏内容宽', m320 && near(m320.row.left, m320.foot.left + m320.foot.pl, 1.2)
      && near(m320.row.right, m320.foot.right - m320.foot.pr, 1.2),
      m320 && JSON.stringify({ row: m320.row, foot: m320.foot }));
    ok('320 每枚字不裁（scrollWidth≤clientWidth+1）且 ≥11px',
      m320 && m320.btns.every((b) => b.sw <= b.cw + 1 && b.fs >= 11),
      m320 && JSON.stringify(m320.btns.map((b) => ({ id: b.id, fs: b.fs, sw: b.sw, cw: b.cw }))));
    ok('320 全页无横向溢出', m320 && m320.docOverflow === 0, m320 && 'overflow=' + m320.docOverflow);
    const hd320 = await ev(`(function(){
      var to=document.querySelector('.letter-full.lt-read .lt-hd .to');
      var em=document.querySelector('.letter-full.lt-read .lt-hd em');
      var hd=document.querySelector('.letter-full.lt-read .lt-hd');
      var paper=document.querySelector('.letter-full.lt-read');
      if(!to||!em||!hd||!paper) return null;
      var h=r2(hd.getBoundingClientRect()), p=r2(paper.getBoundingClientRect());
      function r2(x){return {l:+x.left.toFixed(1),r:+x.right.toFixed(1),t:+x.top.toFixed(1),b:+x.bottom.toFixed(1),w:+x.width.toFixed(1),h:+x.height.toFixed(1)}}
      return { toClip:to.scrollWidth<=to.clientWidth+1, toText:to.textContent, toW:h.w,
        emRight:em.getBoundingClientRect().right, paperRight:p.r, hdRight:h.r,
        wrapped: em.getBoundingClientRect().top > to.getBoundingClientRect().top + 2,
        overflow:hd.scrollWidth<=hd.clientWidth+1, font:parseFloat(getComputedStyle(em).fontSize) };
    })()`);
    ok('320 写信人名字读得全（不再截成「阿…」）', hd320 && hd320.toClip && /阿甲/.test(hd320.toText),
      JSON.stringify(hd320));
    ok('320 抬头日期折到第二行且不冲出信纸', hd320 && hd320.wrapped
      && hd320.emRight <= hd320.paperRight + 0.5 && hd320.overflow && hd320.font >= 11,
      JSON.stringify(hd320));
    await shot('letter_ui_320');
    ok('反向对照：把次级改回 flex:0 0 auto 就铺不满（旧缺陷能被抓到）', await ev(`(function(){
      var st=document.createElement('style'); st.id='xz-oldflex';
      st.textContent='.sheet-ft .lf-acts .pbtn{flex:0 0 auto!important}';
      document.head.appendChild(st);
      var row=document.querySelector('.sheet-ft .lf-acts').getBoundingClientRect();
      var last=document.getElementById('lfReply').getBoundingClientRect();
      st.remove();
      return row.right-last.right > 40;
    })()`));

    console.log('\n[4] 夜档与关玻璃');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await sleep(250);
    await ev(`(function(){ window.__oldGlass=document.documentElement.dataset.glass||'';
      document.documentElement.dataset.theme='night'; document.documentElement.dataset.glass='1'; return true; })()`);
    await sleep(220);
    const mNight = await measure();
    ok('夜档主钮换成浅墨底深字（仍与次级分明）',
      mNight && mNight.btns[3].bg.indexOf('212') >= 0 && !dark(mNight.btns[0].bg)
      && mNight.btns[3].bg !== mNight.btns[0].bg,
      mNight && JSON.stringify(mNight.btns.map((b) => ({ id: b.id, bg: b.bg, fg: b.fg }))));
    ok('夜档次级是低白轻药丸（不是白块）', mNight && mNight.btns.slice(0, 3).every((b) => !dark(b.bg) && /rgba|color/.test(b.bg)),
      mNight && JSON.stringify(mNight.btns.slice(0, 3).map((b) => b.bg)));
    await shot('letter_ui_night');
    await ev(`(function(){ document.documentElement.dataset.theme='light';
      var old=window.__oldGlass; if(old) document.documentElement.dataset.glass=old; else delete document.documentElement.dataset.glass;
      return true; })()`);
    await sleep(200);
    await ev(`(function(){ document.documentElement.dataset.glass='0'; return true; })()`);
    await sleep(220);
    const mNoGlass = await measure();
    ok('关玻璃：次级药丸回实纸底（不透明、无透明叠层）',
      mNoGlass && mNoGlass.btns.slice(0, 3).every((b) => /^rgba\(255, 255, 255, 1\)$/.test(b.bg) || /^rgb\(255, 255, 255\)$/.test(b.bg)),
      mNoGlass && JSON.stringify(mNoGlass.btns.slice(0, 3).map((b) => b.bg)));
    ok('关玻璃：主钮仍是墨底纸字', mNoGlass && dark(mNoGlass.btns[3].bg));
    await ev(`(function(){ document.documentElement.dataset.glass='1'; return true; })()`);
    await sleep(150);
    ok('关玻璃再打开后主次层级照旧', await ev(`(function(){
      var a=getComputedStyle(document.getElementById('lfReply')).backgroundColor;
      var b=getComputedStyle(document.getElementById('lfFav')).backgroundColor;
      return a!==b;
    })()`));

    console.log('\n[G] 全局守卫');
    ok('读信层与文档全程无横向溢出', await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth===0`));
    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    ok('CSS v532 段在（只加不删）', /v532 · 读信底栏动作条重排/.test(cssSrc));

  } catch (e) {
    fail++; console.log('  FAIL  运行异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
