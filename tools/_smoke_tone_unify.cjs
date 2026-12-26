/* 序字卡 · 信箱 / 聊天配色并入全站玻璃体系量具（2026-12-26 · CSS v539）
   用户：「颜色还能怎么优化，感觉信箱页面和我聊天界面的风格还有全站风格不符合」。
   守：① 信箱撤掉旧信笺装饰（页名竖标/信箱横标/稿纸抬头双线/斜盖蜡印/虚线），
       稿纸与读信纸收成 66% 纸白玻璃＋环境灰渐变；未读行比已读行实一档；
       ② 聊天顶栏浮钮/名字牌/底栏胶囊从「亮白三段高光＋重影」换回全站卡片的
       纸白＋发丝边＋轻影（仍实底不透消息，自定义 --chrome-head-bg 仍作数）；
       ③ 夜档、关玻璃、320 窄屏与零异常。
   跑法：node tools/_smoke_tone_unify.cjs（XZ_ROOT=dist 走产物）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tone-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
const alphaOf = (c) => {
  const s = String(c || '');
  let m = s.match(/\/\s*([\d.]+)\s*\)/);
  if (m) return parseFloat(m[1]);
  m = s.match(/rgba\([^)]*,\s*([\d.]+)\s*\)/);
  if (m) return parseFloat(m[1]);
  if (/^rgb\(|^color\(/.test(s) || /^#/.test(s)) return 1;
  return 0;
};
function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(async () => {
  console.log('\n[S] 静态：v539 段落与选择器');
  const cssSrc = fs.readFileSync(path.join(SRC, 'css/muse-views.css'), 'utf8');
  const v539 = (cssSrc.match(/v539 · 信箱 \/ 聊天配色并入全站玻璃体系[\s\S]*?(?=\n\/\* =|\n$)/) || [''])[0];
  ok('CSS v539 段在', !!v539 && /v539 · 信箱 \/ 聊天配色并入全站玻璃体系/.test(cssSrc));
  ok('撤旧信笺装饰（竖标/横标/抬头单线/蜡印不旋转）', /\.lt-title::before[\s\S]*?content:none/.test(v539)
    && /\.lt-boxhd \.t::before\{content:none/.test(v539)
    && /border-top:0;border-bottom:1px solid var\(--edge-hair\)/.test(v539)
    && /\.wax[\s\S]*?transform:none/.test(v539));
  ok('稿纸/读信纸 66% 玻璃＋环境灰渐变（夜 68%）', /color-mix\(in srgb, var\(--paper\) 66%, transparent\)/.test(v539)
    && /radial-gradient\(120% 82% at 100% 0%/.test(v539) && /var\(--paper\) 68%, transparent/.test(v539));
  ok('未读/已读按玻璃浓度分层（.82）', /\.mail-row\.unread\{\s*background-color:color-mix\(in srgb, var\(--paper\) 82%, transparent\)/.test(v539));
  ok('聊天浮件换纸白＋发丝边＋轻影（不再 shadow-float/三段亮白）', /\.cx-fab[\s\S]*?var\(--chrome-head-bg, var\(--paper\)\)/.test(v539)
    && /box-shadow:var\(--shadow-1\), inset 0 1px 0 var\(--edge-paper-hi\)/.test(v539)
    && !/rgba\(255,255,255,\.94\)/.test(v539));
  ok('名字牌/底栏胶囊同口径发丝边＋轻影', /\.cx-namecard\{[\s\S]*?border-color:var\(--edge-hair\)/.test(v539)
    && /\.composer-row[\s\S]*?box-shadow:var\(--shadow-1\), inset 0 1px 0 var\(--edge-paper-hi\)/.test(v539));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('no page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async name => {
      if (!process.env.SHOT_DIR) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) { fs.mkdirSync(process.env.SHOT_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOT_DIR, name + '.png'), Buffer.from(r.result.data, 'base64')); }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object' && !!document.querySelector('.view')`).catch(() => false)) break; await sleep(150); }
    await sleep(500);
    await ev(`(function(){
      var s=document.createElement('style'); s.textContent='.confirm,#boot,.hello-card,.toast-stack{display:none!important}'; document.head.appendChild(s);
      XZ.data.contacts=[{id:'c0',name:'阿甲',sign:'慢一点也没关系',avatar:''},{id:'c1',name:'阿乙',sign:'',avatar:''}];
      XZ.data.activeChat='c0';
      XZ.data.chats={c0:{id:'c0',msgs:[
        {id:'m1',from:'ta',text:'今天也有好好吃饭吗？',t:Date.now()-3600000},
        {id:'m2',from:'me',text:'吃了，楼下的面。',t:Date.now()-3500000}
      ]},c1:{id:'c1',msgs:[]}};
      var now=Date.now();
      XZ.data.letters=[
        {id:'P1',from:'ta',kind:'proactive',cid:'c0',text:'今天路过那家书店，想起你说过想看的一本旧书，就顺手带回来了。',t:now-1000,read:false},
        {id:'P3',from:'me',kind:'sent',cid:'c0',text:'写给阿甲的一封信，放在这里等你拆开。',t:now-2*86400000,read:true}
      ];
      XZ.flush(); XZ.touch(); return true;})()`);
    await sleep(200);
    await ev(`location.hash='#/letter'`);
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.view.lt .mail-row[data-id="P1"]')`).catch(() => false)) break; await sleep(150); }
    await sleep(450);

    console.log('\n[1] 430 日间 · 信箱页');
    const lt = await ev(`(function(){
      function cs(sel, pseudo){var e=document.querySelector(sel); if(!e)return null; var s=getComputedStyle(e,pseudo); return {bg:s.backgroundColor,img:s.backgroundImage,bf:s.backdropFilter||s.webkitBackdropFilter||'',color:s.color,borderTop:s.borderTopWidth,borderBottom:s.borderBottomWidth,borderBottomColor:s.borderBottomColor,borderTopStyle:s.borderTopStyle,ff:s.fontFamily,fs:parseFloat(s.fontSize),w:s.width,h:s.height,tr:s.transform,sh:s.boxShadow,content:pseudo?s.content:undefined};}
      return {
        titleBefore:cs('.lt-title','::before'), boxBefore:cs('.lt-boxhd .t','::before'),
        paper:cs('.lt-scroll > .lt-paper'), hd:cs('.lt-scroll > .lt-paper .lt-hd'),
        to:cs('.lt-scroll > .lt-paper .lt-hd .to'), wax:cs('.lt-paper .wax'),
        tools:cs('.lt-paper-tools'),
        un:cs('.mail-row.unread'), rd:cs('.mail-row:not(.unread)'),
        docOv:document.documentElement.scrollWidth-document.documentElement.clientWidth
      };
    })()`);
    ok('页名竖标 / 信箱横标已撤（无旧信笺装饰）', lt.titleBefore && lt.titleBefore.content === 'none' && lt.boxBefore && lt.boxBefore.content === 'none',
      JSON.stringify({ t: lt.titleBefore && lt.titleBefore.content, b: lt.boxBefore && lt.boxBefore.content }));
    ok('稿纸 = 66% 纸白玻璃＋高光/环境灰双渐变＋模糊', lt.paper && Math.abs(alphaOf(lt.paper.bg) - 0.66) < 0.02
      && /linear-gradient/.test(lt.paper.img) && /radial-gradient/.test(lt.paper.img) && /blur/.test(lt.paper.bf || ''),
      lt.paper && { bg: lt.paper.bg, img: lt.paper.img.slice(0, 90), bf: lt.paper.bf });
    ok('稿纸抬头单条发丝线（上 0、下发丝），称呼 sans 14px', lt.hd && lt.hd.borderTop === '0px' && parseFloat(lt.hd.borderBottom) > 0.5
      && lt.to && /sans-serif|-apple-system/.test(lt.to.ff) && lt.to.fs === 14,
      lt.hd && { bt: lt.hd.borderTop, bb: lt.hd.borderBottom, to: lt.to && lt.to.ff.slice(0, 24), fs: lt.to && lt.to.fs });
    ok('蜡印 = 26px 中性玻璃小印（不斜盖、sans 11px）', lt.wax && lt.wax.tr === 'none' && parseFloat(lt.wax.w) === 26
      && /sans-serif|-apple-system/.test(lt.wax.ff) && lt.wax.fs === 11,
      lt.wax && { tr: lt.wax.tr, w: lt.wax.w, ff: lt.wax.ff.slice(0, 24), fs: lt.wax.fs });
    ok('工具分隔改实线发丝（不再虚线）', lt.tools && lt.tools.borderTopStyle === 'solid', lt.tools && lt.tools.borderTopStyle);
    ok('未读行比已读行更实（玻璃 0.82 vs 0.72）', lt.un && lt.rd && alphaOf(lt.un.bg) > alphaOf(lt.rd.bg) + 0.05,
      { un: lt.un && lt.un.bg, rd: lt.rd && lt.rd.bg });
    ok('信箱页无横向溢出', lt.docOv === 0, lt.docOv);
    await shot('tone_letter_day');

    console.log('\n[2] 读信层同口径');
    await ev(`(function(){ XZ.openLetterSheet(XZ.letterById('P1'), { goMailbox: true }); return 1; })()`);
    for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('.letter-full.lt-read')`).catch(() => false)) break; await sleep(120); }
    await sleep(350);
    const rd = await ev(`(function(){
      function cs(sel){var e=document.querySelector(sel); if(!e)return null; var s=getComputedStyle(e); return {bg:s.backgroundColor,img:s.backgroundImage,bf:s.backdropFilter||s.webkitBackdropFilter||'',borderTop:s.borderTopWidth,borderBottom:s.borderBottomWidth,ff:s.fontFamily,fs:parseFloat(s.fontSize),tr:s.transform,w:s.width};}
      return {paper:cs('.letter-full.lt-read'), hd:cs('.letter-full.lt-read .lt-hd .to'), wax:cs('.letter-full.lt-read .wax')};
    })()`);
    ok('读信纸同为 66% 玻璃＋环境灰渐变＋模糊', rd.paper && Math.abs(alphaOf(rd.paper.bg) - 0.66) < 0.02
      && /radial-gradient/.test(rd.paper.img) && /blur/.test(rd.paper.bf || ''), rd.paper && rd.paper.bg);
    ok('读信抬头 sans 14px、蜡印不斜盖', rd.hd && /sans-serif|-apple-system/.test(rd.hd.ff) && rd.hd.fs === 14
      && rd.wax && rd.wax.tr === 'none' && parseFloat(rd.wax.w) === 26, JSON.stringify({ ff: rd.hd && rd.hd.ff.slice(0, 20), fs: rd.hd && rd.hd.fs, tr: rd.wax && rd.wax.tr }));
    await shot('tone_read_day');
    await ev(`(function(){ XZ.closeSheet(); return 1; })()`);
    await sleep(250);

    console.log('\n[3] 430 日间 · 聊天页');
    await ev(`location.hash='#/home'`);
    for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('.view.cx .msg .msg-bubble')`).catch(() => false)) break; await sleep(150); }
    await sleep(450);
    const cx = await ev(`(function(){
      function cs(sel){var e=document.querySelector(sel); if(!e)return null; var s=getComputedStyle(e); return {bg:s.backgroundColor,img:s.backgroundImage,bf:s.backdropFilter||s.webkitBackdropFilter||'',borderColor:s.borderColor,sh:s.boxShadow,color:s.color};}
      return {fab:cs('.cx-hero .cx-fab'), name:cs('.cx-namecard'), comp:cs('.composer-row'), nav:cs('.cx-nav'),
        inB:cs('.msg.msg-in .msg-bubble'), outB:cs('.msg.msg-out .msg-bubble')};
    })()`);
    ok('顶栏浮钮：纸白实底（不变透）＋发丝边＋轻影（不再是 shadow-float）', cx.fab && alphaOf(cx.fab.bg) === 1
      && /^rgba\(32, 32, 32, 0\.08\)$/.test(cx.fab.borderColor) && /0px 1px 3px/.test(cx.fab.sh) && !/10px 28px/.test(cx.fab.sh) && cx.fab.bf === 'none' && /linear-gradient/.test(cx.fab.img),
      cx.fab);
    ok('名字牌：发丝边＋轻影（与全站顶栏 .tb 同族）', cx.name && /^rgba\(32, 32, 32, 0\.08\)$/.test(cx.name.borderColor)
      && /0px 1px 3px/.test(cx.name.sh), cx.name);
    ok('底栏两枚玻璃胶囊：发丝边＋轻影（白边/重影退场）', cx.comp && cx.nav
      && /^rgba\(32, 32, 32, 0\.08\)$/.test(cx.comp.borderColor) && /0px 1px 3px/.test(cx.comp.sh)
      && /^rgba\(32, 32, 32, 0\.08\)$/.test(cx.nav.borderColor) && /0px 1px 3px/.test(cx.nav.sh),
      JSON.stringify({ cb: cx.comp && cx.comp.borderColor, cs: cx.comp && cx.comp.sh, nb: cx.nav && cx.nav.borderColor, ns: cx.nav && cx.nav.sh }));
    ok('聊天气泡仍是玻璃（TA / 我各 0.3~0.9 半透＋模糊）', cx.inB && cx.outB
      && alphaOf(cx.inB.bg) > 0.3 && alphaOf(cx.inB.bg) < 0.9 && /blur/.test(cx.inB.bf)
      && alphaOf(cx.outB.bg) > 0.3 && alphaOf(cx.outB.bg) < 0.9 && /blur/.test(cx.outB.bf),
      { in: cx.inB && cx.inB.bg, out: cx.outB && cx.outB.bg });
    await shot('tone_chat_day');

    console.log('\n[4] 夜档 / 自定义顶栏色');
    await ev(`(function(){ document.documentElement.dataset.theme='night'; return 1; })()`);
    await sleep(350);
    const cn = await ev(`(function(){
      function cs(sel){var e=document.querySelector(sel); if(!e)return null; var s=getComputedStyle(e); return {bg:s.backgroundColor,bf:s.backdropFilter||s.webkitBackdropFilter||'',borderColor:s.borderColor,sh:s.boxShadow,img:s.backgroundImage};}
      return {fab:cs('.cx-hero .cx-fab'), name:cs('.cx-namecard'), paper:getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()};
    })()`);
    ok('夜档浮钮回纸深底（#2e2e2e）＋低白发丝边＋轻影', cn.fab && /46,\s*46,\s*46|0\.180392/.test(cn.fab.bg) && cn.fab.bf === 'none'
      && /^rgba\(255, 255, 255, 0\.1\)$/.test(cn.fab.borderColor) && /0px 1px 3px/.test(cn.fab.sh),
      { fab: cn.fab, paper: cn.paper });
    ok('夜档名字牌低白发丝边＋轻影', cn.name && /^rgba\(255, 255, 255, 0\.1\)$/.test(cn.name.borderColor) && /0px 1px 3px/.test(cn.name.sh), cn.name && cn.name.borderColor);
    await shot('tone_chat_night');
    await ev(`(function(){ document.documentElement.dataset.theme='glass'; return 1; })()`);
    await sleep(300);

    await ev(`(function(){ document.documentElement.style.setProperty('--chrome-head-bg','#203040'); return 1; })()`);
    await sleep(320);
    const custom = await ev(`(function(){
      var bg=getComputedStyle(document.querySelector('.cx-hero .cx-fab')).backgroundColor;
      document.documentElement.style.removeProperty('--chrome-head-bg');
      return bg;
    })()`);
    ok('自定义顶栏底色仍生效（--chrome-head-bg #203040）', /32,\s*48,\s*64|0\.12549/.test(String(custom)), custom);
    await sleep(240);

    console.log('\n[5] 320 窄屏与反向');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const c320 = await ev(`(function(){return {docOv:document.documentElement.scrollWidth-document.documentElement.clientWidth, fab:getComputedStyle(document.querySelector('.cx-hero .cx-fab')).backgroundColor};})()`);
    ok('320 聊天页不横溢、浮钮仍实底', c320.docOv === 0 && alphaOf(c320.fab) === 1, c320);
    const rev = await ev(`(function(){
      var st=document.createElement('style'); st.id='xz-tone-rev';
      st.textContent='.cx-hero .cx-fab{box-shadow:var(--shadow-float)!important;transition:none!important}'; document.head.appendChild(st);
      var bad=String(getComputedStyle(document.querySelector('.cx-hero .cx-fab')).boxShadow).indexOf('10px 28px')>=0;
      st.remove(); return bad;
    })()`);
    ok('反向对照：把旧 shadow-float 注回去能被抓到', rev === true);
    await ev(`location.hash='#/letter'`);
    for (let i = 0; i < 50; i++) { if (await ev(`!!document.querySelector('.view.lt .lt-paper')`).catch(() => false)) break; await sleep(150); }
    await sleep(350);
    const l320 = await ev(`(function(){return {docOv:document.documentElement.scrollWidth-document.documentElement.clientWidth, paper:getComputedStyle(document.querySelector('.lt-paper')).backgroundColor};})()`);
    ok('320 信箱页不横溢、稿纸仍 66% 玻璃', l320.docOv === 0 && Math.abs(alphaOf(l320.paper) - 0.66) < 0.02, l320);

    console.log('\n[G] 全局守卫');
    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return 1; })()`);
    ok('读信层关闭后文档无横溢', await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth===0`));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    await sleep(250);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
