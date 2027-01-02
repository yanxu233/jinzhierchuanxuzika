/* 序字卡 · 翻字卡动画实装量具
   守一轮回复只播一次：手动点三点、概率自动触发、首条落地关闭、多条不重播、
   已读不回/拍一拍不自动播、换页清理、设置与音效口、零异常。
   用法：node tools/_smoke_card_search.cjs（自起随机端口） */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SHOT_ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VW = Math.max(280, Math.min(768, Number(process.env.XZ_VW) || 430));
const VH = Math.max(640, Math.min(1200, Number(process.env.XZ_VH) || 900));
const REDUCED = process.env.XZ_REDUCED === '1';
const PROFILE = path.join(os.tmpdir(), 'xz-card-search-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, (r) => {
    let s = ''; r.on('data', (d) => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(async () => {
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
  const chromeArgs = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH];
  if (REDUCED) chromeArgs.push('--force-prefers-reduced-motion');
  chromeArgs.push('about:blank');
  const chrome = spawn(CHROME, chromeArgs, { stdio: 'ignore' });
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
    const clickRect = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    };
    const clearConfirm = async () => {
      for (let i = 0; i < 12; i++) {
        const n = await ev(`(function(){var c=document.querySelector('.confirm'); if(!c) return false; var b=c.querySelector('[data-r="off"]') || Array.prototype.find.call(c.querySelectorAll('button'), function(x){return /先不用|暂时/.test(x.textContent||'');}); if(b){b.click(); return true;} return false;})()`).catch(() => false);
        if (!n) break;
        await sleep(100);
      }
    };
    const clearHello = async () => {
      for (let i = 0; i < 12; i++) {
        const n = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok') || h.querySelector('.hello-x'); if(b){b.click(); return true;} return false;})()`).catch(() => false);
        if (!n) break;
        await sleep(120);
      }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    for (let i = 0; i < 40; i++) {
      const gone = await ev(`!document.querySelector('.hello-ok') || getComputedStyle(document.querySelector('.hello-ok')).display === 'none'`).catch(() => false);
      if (gone) break;
      await ev(`var b=document.querySelector('.hello-ok'); if(b) b.click();`).catch(() => {});
      await sleep(120);
    }
    for (let i = 0; i < 60; i++) {
      const bootGone = await ev(`(function(){var b=document.querySelector('#boot,.boot'); if(!b) return true; var s=getComputedStyle(b); return s.pointerEvents==='none' || b.classList.contains('boot--out');})()`).catch(() => false);
      if (bootGone) break;
      await sleep(120);
    }
    await clearConfirm();
    await clearHello();

    console.log('\n[0] 静态：头像尺寸与翻本动画');
    const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    const jsSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
    const avaImg = cssSrc.indexOf('.cxcs-ava img{');
    ok('头像图片有尺寸与裁切', avaImg >= 0 && /\.cxcs-ava img\{[^}]*width:100%[^}]*height:100%[^}]*object-fit:cover/.test(cssSrc), String(avaImg));
    const riffleAt = cssSrc.indexOf('.cx-cardsearch.is-searching .cxcs-card{animation:cxcsRiffle');
    const flipAt = cssSrc.indexOf('.cx-cardsearch.is-bookflip .cxcs-card{animation:cxcsBookIn');
    const pickCardAt = cssSrc.indexOf('.cx-cardsearch.is-picking .cxcs-card{');
    ok('翻本动画写在 riffle 之后、is-picking 之前', riffleAt >= 0 && flipAt > riffleAt && pickCardAt > flipAt, JSON.stringify({ riffleAt, flipAt, pickCardAt }));
    ok('翻本进场关键帧存在', /@keyframes cxcsBookIn\{/.test(cssSrc));
    ok('减少动效时翻本不播动画', /prefers-reduced-motion:reduce\)\{\r?\n\s*\.cx-cardsearch\.is-searching[^\n]*is-bookflip/.test(cssSrc));
    ok('换本走真重铺（csFanPaint / csDeck / 翻回整池）', jsSrc.indexOf('function csFanPaint(') >= 0 && jsSrc.indexOf('function csDeck(') >= 0 && jsSrc.indexOf("csDeck('', true)") >= 0, '');
    ok('粘卡动画盯挑中的那张（旧假组名 临时想起 已清）', /\.cx-cardsearch\.is-stuck \.cxcs-card\[data-pick="1"\]\{animation:cxcsStuck/.test(cssSrc) && cssSrc.indexOf('[data-group="临时想起"]') < 0, '');
    ok('翻牌循环 / 犹豫关键帧带 rotateY（真翻面手感）', /@keyframes cxcsRiffle\{[\s\S]*?rotateY\(-16deg\)/.test(cssSrc) && /@keyframes cxcsHesitate\{[\s\S]*?rotateY\(-12deg\)/.test(cssSrc), '');
    ok('挑中印章有落印动画且减少动效时关掉', /@keyframes cxcsSealPop\{/.test(cssSrc) && /\.cx-cardsearch\.is-selected \.cxcs-card\[data-pick="1"\] \.cxcs-seal\{[^}]*animation:cxcsSealPop/.test(cssSrc) && /prefers-reduced-motion:reduce\)\{[\s\S]{0,220}cxcs-seal\{animation:none\}/.test(cssSrc), '');
    ok('书签可点（翻找中自己翻到那一本）', /closest\(['"]#cxCardSearchBooks \[data-cs-book\]['"]\)/.test(jsSrc), '');
    ok('挑中卡可点摊开长文', /\.cx-cardsearch\.is-selected \.cxcs-card\[data-pick="1"\]\{[^}]*pointer-events:auto[^}]*cursor:pointer/.test(cssSrc) && /closest\('\.cxcs-card\[data-pick="1"\]'\)/.test(jsSrc), '');
    const winterSrc = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
    const flowRuleAt = winterSrc.search(/html\[data-flow=("on"|on)\]:not\(\[data-user-css=("1"|1)\]\):not\(\[data-bub-css=("1"|1)\]\) body\[data-view=("chuanxun"|chuanxun)\] \.view\.cx \*/);
    const flowFixAt = winterSrc.indexOf('.cx-cardsearch.is-searching .cxcs-card{animation-duration:1.25s');
    ok('流畅模式仍压制聊天页动效总规则', flowRuleAt >= 0, String(flowRuleAt));
    ok('翻字卡子树在流畅模式里还原动画（规则在总规则之后）', flowFixAt > flowRuleAt &&
      /\.cx-cardsearch\.is-searching \.cxcs-card\{animation-duration:1\.25s ?!important;animation-iteration-count:infinite ?!important\}/.test(winterSrc) &&
      /\.cx-cardsearch \.cx-cardsearch-panel\{transition-duration:\.34s ?!important\}/.test(winterSrc) &&
      /\.cx-cardsearch \.cxcs-ellipsis::?after\{animation-duration:1\.4s ?!important;animation-iteration-count:infinite ?!important\}/.test(winterSrc), String(flowFixAt));

    const init = await ev(`(function(){
      var cid = XZ.contacts()[0].id;
      var g = XZ.newGroup({ name: '翻卡量具', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['今天也想和你多待一会儿。','晚饭后去走走吧。','这句话从字卡库里来。']);
      var s = XZ.behaviorOf(cid);
      s.replyMin = 6; s.replyMax = 6; s.rnOn = false; s.pokeProb = 0; s.bubbles = 1;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0; s.tsOn = false;
      s.cardSearchAutoOn = true; s.cardSearchPct = 0; s.cardSearchCoolMin = 0;
      if (XZ.sound && XZ.sound.setCfg) XZ.sound.setCfg('cardSearch', { on: false });
      XZ.touch();
      return { cid: cid, gid: g.id };
    })()`);
    if (!init || !init.cid) throw new Error('seed failed');
    const cid = JSON.stringify(init.cid);
    const probe = () => ev(`(function(){
      var p = XZ.cxCardSearchProbe ? XZ.cxCardSearchProbe() : {};
      var list = document.querySelector('#chatList');
      return {
        cid: XZ.contactId(), typing: !!XZ.cxTyping(${cid}), pending: !!XZ.cxPending(),
        dots: !!(list && list.querySelector('.msg-bubble.dots')),
        panel: p, hidden: document.querySelector('#cxCardSearch') ? document.querySelector('#cxCardSearch').hidden : true,
        msgs: XZ.chat(${cid}).msgs.length
      };
    })()`);
    const start = (wait) => ev(`XZ.cxReply({ rearm:true, cid:${cid}, wait:${wait}, dice:false, silent:'' })`);
    const waitIdle = async () => {
      let last = await probe();
      for (let i = 0; i < 80; i++) {
        last = await probe();
        if (!last.pending) return last;
        await sleep(150);
      }
      return last;
    };

    console.log('\n[1] 手动点三点打开，首条落地收起');
    await ev(`XZ.behaviorOf(${cid}).cardSearchAutoOn = false; XZ.behaviorOf(${cid}).cardSearchCoolMin = 10; XZ.save();`);
    await start(9000);
    await sleep(300);
    let st = await probe();
    ok('准备回复时三点出现', st.typing && st.dots, JSON.stringify(st));
    ok('概率 0 不自动打开', !st.panel.open, JSON.stringify(st.panel));
    await clearConfirm();
    await clearHello();
    let rect = await ev(`(function(){var n=document.querySelector('[data-cx-cardsearch]'); if(!n) return null; var r=n.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    if (!rect) throw new Error('typing row not clickable');
    const hit = await ev(`(function(){var e=document.elementFromPoint(${rect.x},${rect.y}); return e ? (e.className || e.tagName) + '|' + !!(e.closest && e.closest('[data-cx-cardsearch]')) : 'none';})()`);
    console.log('  click hit: ' + hit + ' @ ' + JSON.stringify(rect));
    await clickRect(rect.x, rect.y);
    await sleep(350);
    st = await probe();
    ok('真点三点打开翻卡面板', st.panel.open && st.panel.cid === init.cid, JSON.stringify(st.panel));
    const hint0 = await ev(`XZ.chat(${cid}).msgs.filter(function(m){return m && m.from==='system' && m.cardSearch;}).length`);
    ok('手动点开不落小字提示', hint0 === 0, String(hint0));
    ok('进入翻找状态', /is-searching/.test(st.panel.cls), JSON.stringify(st.panel.cls));
    const fanReal = await ev(`(function(){
      var cards=Array.prototype.slice.call(document.querySelectorAll('#cxCardSearch .cxcs-card'));
      return cards.map(function(c){
        var t=c.querySelector('.cxcs-realtext');
        return {g:(c.querySelector('.cxcs-group')||{}).textContent||'',t:t?t.textContent:'',shown:!!t&&getComputedStyle(t).display!=='none'&&t.clientHeight>0,lines:!!c.querySelector('.cxcs-lines')};
      });
    })()`);
    const seedLines = ['今天也想和你多待一会儿。','晚饭后去走走吧。','这句话从字卡库里来。'];
    ok('台上每张卡都写该组真实可回的候选句（不是占位线条）', fanReal.length > 0 && fanReal.every(function(c){ return seedLines.indexOf(c.t) >= 0 && c.shown && !c.lines; }), JSON.stringify(fanReal));
    const layout = await ev(`(function(){var box=document.querySelector('#cxCardSearch'); var p=document.querySelector('.cx-cardsearch-panel'); var c=document.querySelector('.cxcs-card'); var e=document.querySelector('.cxcs-ellipsis'); var saved=box?box.className:''; if(box){box.classList.remove('is-picking','is-stuck','is-hesitate');} var cs=c?getComputedStyle(c):null; var ps=p?getComputedStyle(p):null; var es=e?getComputedStyle(e,'::after'):null; var out={vw:innerWidth,doc:document.documentElement.scrollWidth,panel:p?p.scrollWidth:0,client:p?p.clientWidth:0,anim:cs?cs.animationName:'none',animDur:cs?cs.animationDuration:'',animIter:cs?cs.animationIterationCount:'',panelTrans:ps?ps.transitionDuration:'',ellDur:es?es.animationDuration:'',flow:document.documentElement.getAttribute('data-flow'),reduced:!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)}; if(box){box.className=saved;} return out;})()`);
    ok('翻卡面板无横向溢出', layout.doc <= layout.vw + 1 && layout.panel <= layout.client + 1, JSON.stringify(layout));
    if (REDUCED) ok('减少动画时翻卡不播放循环动画', layout.reduced && layout.anim === 'none', JSON.stringify(layout));
    /* 流畅模式（出厂默认）不再把翻卡动画压成 .001ms（2027-01-02 用户「翻字卡动画卡住了」）。 */
    if (!REDUCED) {
      const known = (layout.anim === 'cxcsRiffle' && layout.animDur === '1.25s' && layout.animIter === 'infinite') ||
        (layout.anim === 'cxcsHesitate' && layout.animDur === '0.68s') ||
        (layout.anim === 'cxcsBookIn' && (layout.animDur === '0.5s' || layout.animDur === '0.42s')) ||
        (layout.anim === 'cxcsStuck' && layout.animDur === '0.58s');
      ok('流畅模式下翻牌照常循环播放（不被压成 .001ms）', layout.flow === 'on' && known && layout.ellDur === '1.4s' && layout.panelTrans === '0.34s', JSON.stringify(layout));
    }
    ok('面板显示真实组数与张数', /共 \d+ 组 · \d+ 张字卡/.test(st.panel.meta || ''), JSON.stringify(st.panel.meta));
    const focused = await ev(`!!document.activeElement && document.activeElement.classList.contains('cxcs-x')`);
    ok('打开后焦点在关闭钮', focused === true, String(focused));
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    const trapped = await ev(`!!document.activeElement && !!document.activeElement.closest('#cxCardSearch')`);
    ok('Tab 不跑出面板', trapped === true, String(trapped));
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(350);
    st = await probe();
    const returnedInfo = await ev(`(function(){var a=document.activeElement; return {hit:!!(a&&a.closest&&a.closest('[data-cx-cardsearch]')), tag:a?a.tagName:'', cls:a?a.className:'', inList:!!(a&&a.closest&&a.closest('#chatList'))};})()`);
    ok('Esc 关闭面板', !st.panel.open && st.hidden, JSON.stringify(st.panel));
    ok('关闭后焦点回三点', returnedInfo && returnedInfo.hit === true, JSON.stringify(returnedInfo));
    await clearHello();
    rect = await ev(`(function(){var n=document.querySelector('[data-cx-cardsearch]'); if(!n) return null; var r=n.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    if (!rect) throw new Error('typing row missing before reopen');
    const hit2 = await ev(`(function(){var e=document.elementFromPoint(${rect.x},${rect.y}); return e ? (e.className || e.tagName) + '|' + !!(e.closest && e.closest('[data-cx-cardsearch]')) : 'none';})()`);
    console.log('  reopen hit: ' + hit2 + ' @ ' + JSON.stringify(rect));
    await clickRect(rect.x, rect.y);
    await sleep(350);
    st = await probe();
    ok('手动重开成功', st.panel.open, JSON.stringify(st.panel));
    for (let i = 0; i < 100; i++) {
      st = await probe();
      if (/is-selected/.test(st.panel.cls)) break;
      await sleep(120);
    }
    ok('动画能走到抽中', /is-selected/.test(st.panel.cls), JSON.stringify(st.panel.cls));
    const pickText = await ev(`(document.querySelector('.cxcs-card[data-pick="1"] .cxcs-realtext') || {}).textContent || ''`);
    const pickGroup = await ev(`(document.querySelector('.cxcs-card[data-pick="1"] .cxcs-group') || {}).textContent || ''`);
    ok('揭晓真实字卡正文', ['今天也想和你多待一会儿。','晚饭后去走走吧。','这句话从字卡库里来。'].indexOf(pickText) >= 0, JSON.stringify(pickText));
    ok('揭晓真实分组名', pickGroup === '翻卡量具', JSON.stringify(pickGroup));
    await clearHello();
    if (process.env.XZ_SHOT === '1') {
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      if (shot.result && shot.result.data) {
        fs.mkdirSync(path.join(SHOT_ROOT, '_shots', 'probe'), { recursive: true });
        fs.writeFileSync(path.join(SHOT_ROOT, '_shots', 'probe', 'card_search_live.png'), Buffer.from(shot.result.data, 'base64'));
        console.log('  shot → _shots/probe/card_search_live.png');
      }
    }
    st = await probe();
    const waitDump = await ev(`(function(){var a=XZ.chat(${cid}).msgs; return a.map(function(m){return {from:m.from,text:(m.text||'').slice(0,30),kind:m.kind||'',cardSearch:!!m.cardSearch};});})()`);
    const preReply = waitDump.filter(function(m){ return m.from === 'ta' && m.kind !== 'daily'; });
    ok('挑中后等待真实回复，面板不提前收', st.panel.open && st.typing && preReply.length === 0, JSON.stringify({st:st,dump:waitDump}));
    for (let i = 0; i < 60; i++) { st = await probe(); if (!st.typing && st.msgs >= 1) break; await sleep(150); }
    st = await probe();
    const sentText = await ev(`(function(){var a=XZ.chat(${cid}).msgs; for(var i=a.length-1;i>=0;i--) if(a[i] && a[i].from==='ta') return a[i].text || ''; return '';})()`);
    ok('第一条落地后三点收起', !st.typing && !st.dots, JSON.stringify(st));
    ok('实际回复使用同一张字卡', sentText === pickText, JSON.stringify({pickText:pickText,sentText:sentText}));
    st = await waitIdle();
    ok('单条轮次收口', !st.pending, JSON.stringify(st));

    console.log('\n[2] 概率 100 自动打开 + 冷却');
    await ev(`XZ.behaviorOf(${cid}).cardSearchAutoOn = true; XZ.behaviorOf(${cid}).cardSearchPct = 100; XZ.behaviorOf(${cid}).cardSearchCoolMin = 0; XZ.save();`);
    await start(6500);
    await sleep(350);
    st = await probe();
    ok('自动翻开命中', st.panel.open && st.panel.cid === init.cid, JSON.stringify(st.panel));
    ok('按真实回复时长展开', st.panel.fast === false && st.panel.remaining > 5000, JSON.stringify(st.panel));
    const hintInfo = await ev(`(function(){
      var a=XZ.chat(${cid}).msgs;
      var h=a.filter(function(m){return m && m.from==='system' && m.cardSearch;});
      var el=document.querySelector('.msg.sys.sys-cardsearch');
      return {n:h.length, text:h.length ? h[h.length-1].text : '', dom:!!el, click:!!(el && el.getAttribute('data-cx-cardsearch')==='1')};
    })()`);
    ok('自动打开时聊天里补小字提示', hintInfo.n === 1 && hintInfo.text.indexOf('自己翻起了字卡') >= 0 && hintInfo.dom && hintInfo.click, JSON.stringify(hintInfo));
    ok('小字提示写明是联系人自己翻的', hintInfo.text.indexOf('小猫咪') >= 0 || hintInfo.text.length > 8, JSON.stringify(hintInfo.text));
    await ev(`XZ.cxCardSearchClose(true)`);
    st = await waitIdle();
    ok('自动轮次正常收口', !st.pending, JSON.stringify(st));
    await ev(`(function(){var el=document.querySelector('.msg.sys.sys-cardsearch'); if(el) el.click();})()`);
    await sleep(350);
    st = await probe();
    ok('点聊天里的小字提示重开动画', st.panel.open && st.panel.cid === init.cid, JSON.stringify(st.panel));
    await ev(`XZ.cxCardSearchClose(true)`);
    await ev(`XZ.behaviorOf(${cid}).cardSearchCoolMin = 10; XZ.save();`);
    await start(6500);
    await sleep(350);
    st = await probe();
    ok('冷却中不自动翻开', !st.panel.open, JSON.stringify(st.panel));
    const hintCool = await ev(`XZ.chat(${cid}).msgs.filter(function(m){return m && m.from==='system' && m.cardSearch;}).length`);
    ok('冷却中不重复补小字提示', hintCool === 1, String(hintCool));
    st = await waitIdle();
    await ev(`XZ.behaviorOf(${cid}).cardSearchAutoOn = false; XZ.behaviorOf(${cid}).cardSearchCoolMin = 0; XZ.save();`);
    await start(6500);
    await sleep(350);
    st = await probe();
    ok('总开关关掉后不自动翻开', !st.panel.open, JSON.stringify(st.panel));
    const hintOff = await ev(`XZ.chat(${cid}).msgs.filter(function(m){return m && m.from==='system' && m.cardSearch;}).length`);
    ok('总开关关掉后不补小字提示', hintOff === 1, String(hintOff));
    st = await waitIdle();
    await ev(`XZ.behaviorOf(${cid}).cardSearchAutoOn = true; XZ.save();`);

    console.log('\n[3] 多条回复只播一次');
    await ev(`XZ.behaviorOf(${cid}).bubbles = 3; XZ.planReply = function(){ return ['第一条','第二条','第三条']; }; XZ.save();`);
    const before = (await probe()).msgs;
    await start(7000);
    await sleep(350);
    st = await probe();
    ok('多条轮次自动打开', st.panel.open, JSON.stringify(st.panel));
    for (let i = 0; i < 70; i++) { st = await probe(); if (!st.typing && st.msgs >= before + 1) break; await sleep(150); }
    for (let i = 0; i < 30; i++) { st = await probe(); if (!st.panel.open && st.hidden) break; await sleep(100); }
    st = await probe();
    ok('首条落地时动画同步收口', !st.panel.open && st.hidden, JSON.stringify(st.panel));
    await sleep(1700);
    st = await probe();
    ok('后续两条继续落下', st.msgs >= before + 3, JSON.stringify(st));
    ok('后续消息没有重播面板', !st.panel.open, JSON.stringify(st.panel));
    st = await waitIdle();
    ok('多条轮次完整收口', !st.pending, JSON.stringify(st));

    console.log('\n[4] 已读不回 / 拍一拍不自动播');
    await ev(`XZ.behaviorOf(${cid}).rnOn = true; XZ.behaviorOf(${cid}).rnProb = 100; XZ.behaviorOf(${cid}).replyMin = 1; XZ.behaviorOf(${cid}).replyMax = 1; XZ.save();`);
    await start(1000);
    await sleep(250);
    st = await probe();
    ok('已读不回不自动翻卡', !st.panel.open, JSON.stringify(st.panel));
    await waitIdle();
    await ev(`XZ.behaviorOf(${cid}).rnOn = false; XZ.behaviorOf(${cid}).pokeProb = 100; XZ.save();`);
    await start(1000);
    await sleep(250);
    st = await probe();
    ok('拍一拍不自动翻卡', !st.panel.open, JSON.stringify(st.panel));
    await waitIdle();

    console.log('\n[4b] 自动翻开场景闸门');
    await ev(`XZ.behaviorOf(${cid}).cardSearchPct = 100; XZ.behaviorOf(${cid}).cardSearchCoolMin = 0; XZ.save();`);
    const plannedOk = `{silentKind:'',poke:false,grpNone:false,emptyText:false}`;
    let why = await ev(`XZ.cxCardSearchAutoWhy(${cid},6500,${plannedOk})`);
    ok('正常场景放行', why === '', String(why));
    await ev(`document.querySelector('#cxInput').focus()`);
    why = await ev(`XZ.cxCardSearchAutoWhy(${cid},6500,${plannedOk})`);
    ok('输入中不自动翻开', why === 'input', String(why));
    await ev(`document.querySelector('#cxInput').blur()`);
    await ev(`(function(){var n=XZ.chat(${cid}).msgs.length; window.__histN=n; for(var i=0;i<80;i++) XZ.push('ta','历史'+i); XZ.touch();})()`);
    await sleep(350);
    await ev(`document.querySelector('#chatScroll').scrollTop=0`);
    why = await ev(`XZ.cxCardSearchAutoWhy(${cid},6500,${plannedOk})`);
    ok('翻历史时不自动翻开', why === 'history', String(why));
    await ev(`(function(){var a=XZ.chat(${cid}).msgs; a.splice(window.__histN); XZ.touch();})()`);
    await sleep(250);
    await ev(`(function(){var sc=document.querySelector('#chatScroll'); if(sc) sc.scrollTop=sc.scrollHeight;})()`);
    await sleep(200);
    why = await ev(`XZ.cxCardSearchAutoWhy(${cid},6500,${plannedOk})`);
    ok('清理历史后恢复放行', why === '', String(why));
    await ev(`window.__oldCallState=XZ.callState; XZ.callState=function(){return {state:'connected'}}`);
    why = await ev(`XZ.cxCardSearchAutoWhy(${cid},6500,${plannedOk})`);
    ok('通话中不自动翻开', why === 'call', String(why));
    await ev(`XZ.callState=window.__oldCallState`);
    await ev(`document.querySelector('#stkPanel').hidden=false`);
    why = await ev(`XZ.cxCardSearchAutoWhy(${cid},6500,${plannedOk})`);
    ok('其它面板打开时不自动翻开', why === 'panel', String(why));
    await ev(`document.querySelector('#stkPanel').hidden=true`);

    console.log('\n[4c] 长时间等待与回复钟同步');
    await ev(`XZ.behaviorOf(${cid}).pokeProb = 0; XZ.behaviorOf(${cid}).cardSearchAutoOn = true; XZ.behaviorOf(${cid}).cardSearchPct = 100; XZ.behaviorOf(${cid}).cardSearchCoolMin = 0; XZ.save();`);
    await ev(`(function(){if(document.activeElement && document.activeElement.blur) document.activeElement.blur(); var sc=document.querySelector('#chatScroll'); if(sc) sc.scrollTop=sc.scrollHeight;})()`);
    await sleep(250);
    why = await ev(`XZ.cxCardSearchAutoWhy(${cid},10000,{silentKind:'',poke:false,grpNone:false,emptyText:false})`);
    ok('长回复场景放行', why === '', String(why));
    await start(10000);
    await sleep(1800);
    for (let i = 0; i < 20; i++) { st = await probe(); if (st.panel.hesitating) break; await sleep(100); }
    ok('长回复前保持翻卡并随机犹豫', st.panel.open && st.panel.hesitating && st.panel.remaining > 4000, JSON.stringify(st.panel));
    ok('动画结束时刻贴近真实回复钟', Math.abs(st.panel.endAt - (Date.now() + st.panel.remaining)) < 50, JSON.stringify(st.panel));
    await ev(`XZ.cxCardSearchClose(true)`);
    st = await waitIdle();

    console.log('\n[5] 换页清理与设置/音效口');
    await ev(`XZ.behaviorOf(${cid}).pokeProb = 0; XZ.behaviorOf(${cid}).cardSearchPct = 0; XZ.save();`);
    await start(8000);
    await sleep(250);
    await ev(`XZ.cxCardSearchOpen(${cid}, { auto:false })`);
    await sleep(250);
    st = await probe();
    ok('手动打开成功', st.panel.open, JSON.stringify(st.panel));
    await ev(`XZ.go('cards')`);
    await sleep(450);
    const left = await ev(`(function(){var p=document.querySelector('#cxCardSearch'); return {hidden:!p || p.hidden, api:typeof XZ.cxCardSearchOpen, empty:!XZ.cxCardSearchOpen};})()`);
    ok('离开聊天页面板清理', left.hidden && left.empty, JSON.stringify(left));
    await ev(`XZ.go('home')`);
    await sleep(450);
    const api = await ev(`typeof XZ.sound.cardSearch === 'function' && typeof XZ.cxCardSearchOpen === 'function'`);
    ok('翻卡音效与面板接口存在', api === true, String(api));
    await ev(`XZ.openTaPanel()`);
    await sleep(350);
    const settings = await ev(`({auto:!!document.querySelector('#stCardSearchAutoOn'),pct:!!document.querySelector('#stCardSearchPct'),cool:!!document.querySelector('#stCardSearchCoolMin'),oldSound:!!document.querySelector('#stCardSearchSound')})`);
    ok('回复设置含总开关、概率与冷却', settings.auto && settings.pct && settings.cool && !settings.oldSound, JSON.stringify(settings));
    await ev(`(function(){var el=document.querySelector('#stCardSearchAutoOn'); if(el){el.checked=false; el.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
    const autoOff = await ev(`XZ.behaviorOf(${cid}).cardSearchAutoOn === false`);
    ok('总开关真写进这一位设置', autoOff === true, String(autoOff));
    const previewBtn = await ev(`!!document.querySelector('#stCardSearchPreview')`);
    ok('回复设置有试看按钮', previewBtn === true, String(previewBtn));
    await ev(`document.querySelector('#stCardSearchPreview').click()`);
    await sleep(900);
    const preview = await ev(`({view:XZ.view,open:!!(XZ.cxCardSearchProbe && XZ.cxCardSearchProbe().open)})`);
    ok('试看按钮真打开动画', preview.view === 'chuanxun' && preview.open, JSON.stringify(preview));
    await ev(`XZ.cxCardSearchClose(true)`);
    const soundCfg = await ev(`(function(){var c=XZ.sound.cfg('cardSearch'); return {on:c.on,vol:c.vol,key:XZ.sound.keys.indexOf('cardSearch')>=0};})()`);
    ok('翻卡声有独立配置', soundCfg.key && typeof soundCfg.on === 'boolean' && soundCfg.vol === 70, JSON.stringify(soundCfg));
    await ev(`XZ.openSoundSettings()`);
    await sleep(350);
    const soundUi = await ev(`!!document.querySelector('[data-card="cardSearch"]') && !!document.querySelector('#sndVol-cardSearch')`);
    ok('音效设置有翻卡声与独立音量', soundUi === true, String(soundUi));
    await ev(`XZ.closeSheet()`);
    await waitIdle();
    const grp = await ev(`(function(){
      var b = XZ.addContact({name:'翻卡成员乙'}).id;
      var g = XZ.addContact({name:'翻卡群',kind:'group',members:[{id:${cid},name:'群成员甲'},{id:b,name:'群成员乙'}]}).id;
      XZ.switchContact(g);
      var s = XZ.behaviorOf(g); s.cardSearchAutoOn=true; s.cardSearchPct=100; s.cardSearchCoolMin=0; s.rnOn=false; s.pokeProb=0; s.bubbles=1; XZ.save();
      return {gid:g,bid:b};
    })()`);
    await ev(`XZ.cxReply({rearm:true,cid:${JSON.stringify(grp.gid)},wait:7000,dice:false,silent:'',primary:${JSON.stringify(grp.bid)}})`);
    await sleep(400);
    const groupPanel = await ev(`({name:(document.querySelector('#cxCardSearchName')||{}).textContent||'',open:!!(XZ.cxCardSearchProbe&&XZ.cxCardSearchProbe().open)})`);
    ok('群聊翻卡显示实际发言人', groupPanel.open && groupPanel.name.indexOf('翻卡成员乙') >= 0, JSON.stringify(groupPanel));
    await ev(`XZ.cxCardSearchClose(true)`);
    await waitIdle();
    await ev(`XZ.switchContact(${cid})`);
    await sleep(250);
    const mediaKey = await ev(`XZ.media.putData('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6n3sAAAAASUVORK5CYII=')`);
    const mediaKeyId = mediaKey && mediaKey.key ? mediaKey.key : String(mediaKey || '');
    const mediaCid = await ev(`(function(){
      var c = XZ.addContact({name:'媒体联系人'}).id;
      XZ.switchContact(c);
      var g = XZ.newGroup({name:'媒体卡组',category:'主字卡',scope:'public'});
      XZ.data.groups = [g]; XZ.addCards(g.id, ['这张卡其实会变成图片。']); XZ.touch();
      var s = XZ.behaviorOf(c); s.cardSearchAutoOn=true; s.cardSearchPct=100; s.cardSearchCoolMin=0; s.rnOn=false; s.pokeProb=0; s.bubbles=1; XZ.save();
      window.__oldBubbleMedia=XZ.bubbleMedia;
      XZ.bubbleMedia=function(){return {text:'',extra:{kind:'image',imgKind:'image',media:${JSON.stringify(mediaKeyId)}},label:'[图片]',cat:'图片',card:'idb:${mediaKeyId}',book:'public'}};
      return c;
    })()`);
    await ev(`XZ.cxReply({rearm:true,cid:${JSON.stringify(mediaCid)},wait:7000,dice:false,silent:''})`);
    for (let i = 0; i < 70; i++) { st = await probe(); if (/is-selected/.test(st.panel.cls)) break; await sleep(120); }
    const mediaReveal = await ev(`(function(){var m=document.querySelector('.cxcs-media'); var img=document.querySelector('.cxcs-media img'); return {text:m?m.textContent:'',key:img?img.getAttribute('data-media'):''};})()`);
    ok('首条换图时揭晓媒体提示', mediaReveal.text.indexOf('[图片]') >= 0 && mediaReveal.key === mediaKeyId, JSON.stringify(mediaReveal));
    for (let i = 0; i < 60; i++) { const done = await ev(`!XZ.cxTyping(${JSON.stringify(mediaCid)}) && XZ.chat(${JSON.stringify(mediaCid)}).msgs.some(function(m){return m && m.from==='ta';})`); if (done) break; await sleep(150); }
    const mediaSent = await ev(`(function(){var a=XZ.chat(${JSON.stringify(mediaCid)}).msgs; for(var i=a.length-1;i>=0;i--) if(a[i] && a[i].from==='ta') return {kind:a[i].kind,media:a[i].media||''}; return {};})()`);
    ok('实际首条确实使用同一媒体载荷', mediaSent.kind === 'image' && mediaSent.media === mediaKeyId, JSON.stringify(mediaSent));
    await ev(`XZ.bubbleMedia=window.__oldBubbleMedia; XZ.switchContact(${cid})`);
    await sleep(250);
    const longText = '这是一张需要展开才能读完的长字卡，'.repeat(12) + '最后一句也在这里。';
    const longCid = await ev(`(function(){
      var c = XZ.addContact({name:'长卡联系人'}).id;
      XZ.switchContact(c);
      var g = XZ.newGroup({name:'长卡组',category:'主字卡',scope:'public'});
      XZ.data.groups = [g]; XZ.addCards(g.id, [${JSON.stringify(longText)}]); XZ.touch();
      return c;
    })()`);
    await ev(`XZ.cxCardSearchPreview()`);
    for (let i = 0; i < 60; i++) { st = await probe(); if (/is-selected/.test(st.panel.cls)) break; await sleep(120); }
    if (!/is-selected/.test(st.panel.cls)) console.log('  long preview debug: ' + JSON.stringify(st.panel));
    let longBefore = await ev(`(function(){var t=document.querySelector('.cxcs-card[data-pick="1"] .cxcs-realtext'); var b=document.querySelector('#cxCardSearchExpand'); return {clamped:!!t && t.scrollHeight > t.clientHeight + 2,shown:!!b && !b.hidden,text:t?t.textContent:'',cls:(document.querySelector('#cxCardSearch')||{}).className||''};})()`);
    for (let i = 0; i < 10 && !longBefore.shown; i++) { await sleep(50); longBefore = await ev(`(function(){var t=document.querySelector('.cxcs-card[data-pick="1"] .cxcs-realtext'); var b=document.querySelector('#cxCardSearchExpand'); return {clamped:!!t && t.scrollHeight > t.clientHeight + 2,shown:!!b && !b.hidden,text:t?t.textContent:'',cls:(document.querySelector('#cxCardSearch')||{}).className||''};})()`); }
    ok('长字卡默认四行预览并提供展开', longBefore.clamped && longBefore.shown, JSON.stringify(longBefore));
    await ev(`document.querySelector('#cxCardSearchExpand').click()`);
    const expanded = await ev(`(function(){var p=document.querySelector('#cxCardSearch'); var b=document.querySelector('#cxCardSearchExpand'); var t=document.querySelector('.cxcs-card[data-pick="1"] .cxcs-realtext'); return {on:p.classList.contains('is-expanded'),text:b.textContent,scroll:!!t && t.scrollHeight > t.clientHeight};})()`);
    ok('展开全文可读完整内容', expanded.on && expanded.text === '收起全文' && expanded.scroll, JSON.stringify(expanded));
    await ev(`document.querySelector('#cxCardSearchExpand').click()`);
    const collapsed = await ev(`(function(){var p=document.querySelector('#cxCardSearch'); var b=document.querySelector('#cxCardSearchExpand'); return {on:p.classList.contains('is-expanded'),text:b.textContent};})()`);
    ok('再点收起全文', !collapsed.on && collapsed.text === '展开全文', JSON.stringify(collapsed));
    await ev(`(function(){var c=document.querySelector('.cxcs-card[data-pick="1"]'); if(c) c.click();})()`);
    const cardTap = await ev(`(function(){var p=document.querySelector('#cxCardSearch'); var b=document.querySelector('#cxCardSearchExpand'); return {on:p.classList.contains('is-expanded'),text:b.textContent};})()`);
    ok('挑中卡本身也可点开长文', cardTap.on && cardTap.text === '收起全文', JSON.stringify(cardTap));
    await ev(`(function(){var c=document.querySelector('.cxcs-card[data-pick="1"]'); if(c) c.click();})()`);
    await ev(`XZ.cxCardSearchClose(true)`);
    await ev(`XZ.switchContact(${cid})`);
    await sleep(250);
    await ev(`XZ.data.groups = []; XZ.touch();`);
    await sleep(250);
    await ev(`XZ.cxCardSearchOpen(${cid}, { auto:false })`);
    await sleep(300);
    const empty = await ev(`!!document.querySelector('.cxcs-empty') && !document.querySelector('.cxcs-card')`);
    ok('空库显示真实空态', empty === true, String(empty));
    await ev(`XZ.cxCardSearchClose(true)`);

    console.log('\n[5b] 面板头像与翻本动画');
    const avaSetup = await ev(`(function(){
      var cv=document.createElement('canvas'); cv.width=180; cv.height=180;
      var cx=cv.getContext('2d'); var gd=cx.createLinearGradient(0,0,180,180);
      gd.addColorStop(0,'#ffb6d5'); gd.addColorStop(1,'#7fb7ff');
      cx.fillStyle=gd; cx.fillRect(0,0,180,180);
      var url=cv.toDataURL('image/png');
      XZ.setContact(${cid}, { avatar: url });
      XZ.data.groups = [];
      var a=XZ.newGroup({name:'大众甲',category:'主字卡',scope:'mass'});
      var b=XZ.newGroup({name:'公用甲',category:'主字卡',scope:'public'});
      var c2=XZ.newGroup({name:'专属甲',category:'主字卡',scope:'own'});
      XZ.addCards(a.id,['大众句一。','大众句二。']);
      XZ.addCards(b.id,['公用句一。','公用句二。']);
      XZ.addCards(c2.id,['专属句一。']);
      XZ.touch();
      return { len: url.length };
    })()`);
    if (!avaSetup || !avaSetup.len) throw new Error('avatar seed failed');
    await ev(`XZ.switchContact(${cid})`);
    await sleep(250);
    await ev(`XZ.cxCardSearchPreview()`);
    await sleep(320);
    const avaBox = await ev(`(function(){
      var w=document.querySelector('.cxcs-ava'); var i=w&&w.querySelector('img');
      var r=w?w.getBoundingClientRect():null; var ir=i?i.getBoundingClientRect():null;
      return {tag:i?i.tagName:'',w:r?[Math.round(r.width),Math.round(r.height)]:null,i:ir?[Math.round(ir.width),Math.round(ir.height)]:null,
        fit:i?getComputedStyle(i).objectFit:'',off:ir&&r?[Math.round(ir.left-r.left),Math.round(ir.top-r.top)]:null};
    })()`);
    ok('面板头像铺满圆框（图片有尺寸与裁切）', avaBox.tag === 'IMG' && avaBox.w && avaBox.i && Math.abs(avaBox.i[0] - avaBox.w[0]) <= 2 && Math.abs(avaBox.i[1] - avaBox.w[1]) <= 2 && avaBox.fit === 'cover', JSON.stringify(avaBox));
    const fan5b = await ev(`(function(){
      var gmap={}; XZ.data.groups.forEach(function(g){ gmap[g.name]=g; });
      return Array.prototype.slice.call(document.querySelectorAll('#cxCardSearch .cxcs-card')).map(function(c){
        var gn=(c.querySelector('.cxcs-group')||{}).textContent||'';
        var t=c.querySelector('.cxcs-realtext');
        var tx=t?t.textContent:'';
        var g=gmap[gn];
        return {g:gn,t:tx,shown:!!t&&getComputedStyle(t).display!=='none',own:!!g&&(g.cards||[]).indexOf(tx)>=0,lines:!!c.querySelector('.cxcs-lines')};
      });
    })()`);
    ok('台上每张卡写的是该组的真实可回候选句', fan5b.length > 0 && fan5b.every(function(c){ return c.shown && c.t && c.own && !c.lines; }), JSON.stringify(fan5b));
    const bookTap = await ev(`(function(){
      var b=document.querySelector('#cxCardSearchBooks [data-cs-book="mass"]');
      if(!b) return null; b.click();
      var on=document.querySelector('#cxCardSearchBooks span.on');
      return {on:on?on.getAttribute('data-cs-book'):'',
        groups:Array.prototype.map.call(document.querySelectorAll('#cxCardSearch .cxcs-card .cxcs-group'),function(n){return n.textContent;}).join('|'),
        texts:Array.prototype.map.call(document.querySelectorAll('#cxCardSearch .cxcs-card .cxcs-realtext'),function(n){return n.textContent;}).join('|')};
    })()`);
    ok('翻找中点书签可自己翻到那一本', bookTap && bookTap.on === 'mass' && bookTap.groups === '大众甲' && /大众句[一二]。/.test(bookTap.texts), JSON.stringify(bookTap));
    let sawFlip = false, sawAnim = false, tabsSeen = {}, decksSeen = {};
    for (let i = 0; i < 40; i++) {
      const s = await ev(`(function(){var el=document.querySelector('#cxCardSearch'); if(!el) return null; var b=el.querySelector('.cxcs-books span.on'); var c=el.querySelector('.cxcs-card');
        return {tab:b?b.getAttribute('data-cs-book'):'', groups:Array.prototype.map.call(el.querySelectorAll('.cxcs-card .cxcs-group'),function(n){return n.textContent;}).join('|'),
          flip:el.classList.contains('is-bookflip'), anim:c?getComputedStyle(c).animationName:'', dur:c?getComputedStyle(c).animationDuration:''};})()`);
      if (s) {
        if (s.flip) sawFlip = true;
        if (s.anim === 'cxcsBookIn' && (s.dur === '0.5s' || s.dur === '0.42s')) sawAnim = true;
        if (s.tab) tabsSeen[s.tab] = 1;
        if (s.groups) decksSeen[s.groups] = 1;
      }
      if (sawFlip && sawAnim && Object.keys(tabsSeen).length >= 2 && Object.keys(decksSeen).length >= 2) break;
      await sleep(60);
    }
    ok('换本时整摞真翻一次（is-bookflip + cxcsBookIn）', sawFlip && sawAnim, JSON.stringify({ sawFlip, sawAnim }));
    ok('书签换到别的本', Object.keys(tabsSeen).length >= 2, JSON.stringify(Object.keys(tabsSeen)));
    ok('台上的组名跟着换（不是同一副假牌）', Object.keys(decksSeen).length >= 2, JSON.stringify(Object.keys(decksSeen).map(function (k) { return k.slice(0, 40); })));
    for (let i = 0; i < 60; i++) { st = await probe(); if (/is-selected/.test(st.panel.cls)) break; await sleep(120); }
    const flipReveal = await ev(`(function(){var k=document.querySelector('.cxcs-card[data-pick="1"]'); var t=k?k.querySelector('.cxcs-realtext'):null;
      return {card:!!k,text:t?t.textContent:'',shown:!!t && getComputedStyle(t).display !== 'none'};})()`);
    ok('翻过别的本之后仍能挑中并揭晓', flipReveal.card && flipReveal.text.length > 0 && flipReveal.shown, JSON.stringify(flipReveal));
    await ev(`XZ.cxCardSearchClose(true)`);
    await sleep(200);

    console.log('\n[5c] 台面候选句：真实可回 · 随机 · 过滤停用与非本位专属');
    await ev(`(function(){
      XZ.cxCardSearchClose(true);
      XZ.data.groups = [];
      var g=XZ.newGroup({name:'候选甲',category:'主字卡',scope:'public'});
      XZ.addCards(g.id,['留着的一句。','停用的一句。']);
      XZ.setCardOff(g.id,'停用的一句。',true);
      var g2=XZ.newGroup({name:'候选乙',category:'主字卡',scope:'public'});
      XZ.addCards(g2.id,['乙组一句。']);
      var other=XZ.addContact({name:'别位专属'}).id;
      var g3=XZ.newGroup({name:'别位专属组',category:'主字卡',scope:'own'});
      g3.contactId=other;
      for (var i=0;i<6;i++){ var gi=XZ.newGroup({name:'候选'+i,category:'主字卡',scope:'public'}); XZ.addCards(gi.id,['第'+i+'组句。']); }
      XZ.touch();
      return true;
    })()`);
    let fanSeen = {}, fanBad = [], fanCountOk = true;
    for (let k = 0; k < 3; k++) {
      await ev(`XZ.cxCardSearchPreview()`);
      await sleep(180);
      const snap = await ev(`(function(){
        var gmap={}; XZ.data.groups.forEach(function(g){ gmap[g.name]=g; });
        return Array.prototype.slice.call(document.querySelectorAll('#cxCardSearch .cxcs-card')).map(function(c){
          var gn=(c.querySelector('.cxcs-group')||{}).textContent||'';
          var t=c.querySelector('.cxcs-realtext');
          var g=gmap[gn];
          return {g:gn,t:t?t.textContent:'',shown:!!t&&getComputedStyle(t).display!=='none',pick:c.hasAttribute('data-pick'),
            valid:!!g&&!!t&&(g.cards||[]).indexOf(t.textContent)>=0&&!XZ.cardIsOff(g,t.textContent)};
        });
      })()`);
      if (!snap || snap.length !== 6) fanCountOk = false;
      snap.forEach(function(c){ if (!c.valid || !c.shown) fanBad.push(c); if (!c.pick) fanSeen[c.g + ':' + c.t] = 1; });
      fanSeen['__order' + k] = snap.map(function(c){ return c.g + ':' + c.t; }).join('|');
      await ev(`XZ.cxCardSearchClose(true)`);
      await sleep(60);
    }
    const orders = [fanSeen['__order0'], fanSeen['__order1'], fanSeen['__order2']];
    ok('8 组里随机摆 6 张，每张都是该组真实可回候选句', fanCountOk && fanBad.length === 0 && Object.keys(fanSeen).filter(function(k){ return k.indexOf('__order') < 0; }).length > 0, JSON.stringify({ fanCountOk: fanCountOk, fanBad: fanBad.slice(0, 4), seen: Object.keys(fanSeen).filter(function(k){ return k.indexOf('__order') < 0; }).slice(0, 6) }));
    ok('停用卡与非本位专属组不会上候选台面', !Object.keys(fanSeen).some(function(k){ return k.indexOf('停用的一句') >= 0 || k.indexOf('别位专属') >= 0; }), JSON.stringify(Object.keys(fanSeen).slice(0, 8)));
    ok('每次翻开台面顺序 / 选句都不一样（完全随机）', orders[0] !== orders[1] || orders[1] !== orders[2], JSON.stringify(orders));

    console.log('\n[6] 零异常');
    ok('控制台无异常', errors.length === 0, errors.join(' | ').slice(0, 260));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e)); process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
