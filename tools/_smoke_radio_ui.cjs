/* ===========================================================
   _smoke_radio_ui.cjs — 电台页 UI 重排（2026-12-18）
   跑法：node tools/_smoke_radio_ui.cjs（自起 8997；XZ_SERVE=dist 指向 dist）
   量这些：
   1. 静态：源码里 hero → 频道 → 节目单 → 点播 → 收藏 → 主播 → 聊天的顺序；
      #rdMore / #rdMoreBox 折叠接线与「更多设置/收起设置」英译；CSS v471 字号/折叠闸。
      带反向对照：构造旧顺序（主播/聊天夹在播放台后）时顺序判据必须失败。
   2. 运行期：真进 #/radio，读 .rd-body 直接子 section 的 class 序列断言顺序；
      折叠默认关、点开展开、再点收回；当前句字号 18px（430/320 各一遍，320 档 17px）；
      430/320 不横溢、展开后也不横溢、按钮在屏；零异常。
      反向对照：运行期把 hostsec 挪回频道前，顺序判据必须由真变假。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const ROOT_DIR = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8997;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-rui-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

/* 源码顺序判据：hero 后紧跟的 section 必须含 rd-chans（频道），
   且 rd-hostsec / rd-chatsec 必须是最后两段。 */
function sourceOrderOK(src) {
  const hero = src.indexOf("'<section class=\"rd-hero\">'");
  const chans = src.indexOf('id="rdChans"');
  const queue = src.indexOf('id="rdQueue"');
  const req = src.indexOf('id="rdReqIn"');
  const fav = src.indexOf('id="rdFavList"');
  const host = src.indexOf('class="rd-sec rd-hostsec"');
  const chat = src.indexOf('class="rd-sec rd-chatsec"');
  if ([hero, chans, queue, req, fav, host, chat].some(x => x < 0)) return false;
  return hero < chans && chans < queue && queue < req && req < fav && fav < host && host < chat;
}

(function staticChecks() {
  console.log('[0] 静态：DOM 顺序 / 折叠接线 / CSS / 英译（含反向对照）');
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const radio = read('js/view-radio.js');
  const css = read('css/muse-views.css');
  const lang = read('js/lang-en.js');

  ok('源码区块顺序：hero → 频道 → 节目单 → 点播 → 收藏 → 主播 → 聊天', sourceOrderOK(radio));
  const oldOrder = radio
    .replace('class="rd-sec rd-hostsec"', 'class="rd-sec rd-hostsec"')  // 原顺序：主播段紧跟 hero
    .replace(/(id="rdFavList"[\s\S]{0,40})/, '$1');
  // 反向对照：把「主播段」标记挪到「频道」之前，构造旧布局的最小形状
  const reversed = (function () {
    const h = radio.indexOf('class="rd-sec rd-hostsec"');
    const c = radio.indexOf('id="rdChans"');
    if (h < 0 || c < 0) return radio;
    // 交换两个锚点的相对先后：把 hostsec 标记改名插到频道标记前
    return radio.slice(0, c) + 'class="rd-sec rd-hostsec"' + radio.slice(c, h) + 'id="rdChans"' + radio.slice(h);
  })();
  ok('反向对照：旧顺序（主播夹在播放台与频道之间）被判据抓住', !sourceOrderOK(reversed));

  ok('折叠开关接线：#rdMore / #rdMoreBox hidden / aria-expanded / 文字切换',
    radio.indexOf("querySelector('#rdMore')") >= 0 &&
    radio.indexOf("querySelector('#rdMoreBox')") >= 0 &&
    radio.indexOf('box.hidden') >= 0 && radio.indexOf("'aria-expanded'") >= 0 &&
    radio.indexOf("'更多设置'") >= 0 && radio.indexOf("'收起设置'") >= 0);
    ok('通用控件仍在（声景/睡眠/循环进折叠区，收藏留首屏）',
    radio.indexOf('id="rdVol"') >= 0 && radio.indexOf('id="rdSleep"') >= 0 &&
    radio.indexOf('id="rdLoop"') >= 0 && radio.indexOf('id="rdFav"') >= 0 &&
    radio.indexOf('class="rd-favrow"') >= 0);
  ok('收藏按钮在折叠区之外（默认可见，高频动作不降级）',
    radio.indexOf('id="rdFav"') < radio.indexOf('id="rdMoreBox"'));
  ok('CSS v471：当前句字号 18px + 折叠闸 [hidden] display:none',
    /v471 · 电台页重排/.test(css) && /\.rd-page \.rd-line\{font-size:18px\}/.test(css) &&
    /\.rd-page \.rd-morebox\[hidden\]\{display:none\}/.test(css) &&
    /max-width:360px[\s\S]{0,160}\.rd-page \.rd-line\{font-size:17px\}/.test(css));
  ok('英译补「更多设置 / 收起设置」',
    lang.indexOf("'更多设置': 'More settings'") >= 0 && lang.indexOf("'收起设置': 'Less'") >= 0);
  ok('收藏模式状态标示：paintChannel 改呼号/副标 + chip + 节高亮（v474）',
    radio.indexOf("state.favMode ? 'FM · 收藏' : st.freq") >= 0 &&
    radio.indexOf("state.favMode ? '正在播你的收藏单' : st.sub") >= 0 &&
    radio.indexOf("id=\"rdFavMode\"") >= 0 && radio.indexOf("fm.hidden = !state.favMode") >= 0 &&
    /v474 · 电台收藏单状态标示/.test(css) &&
    lang.indexOf("'FM · 收藏': 'FM · Favorites'") >= 0);
  ok('反向对照：旧代码（呼号恒 st.freq）被判据抓住',
    !/elFreq\.textContent = st\.freq;[\s\S]{0,80}elSub\.textContent = st\.sub;/.test(radio));
  ok('v475 美化：朗读移进次排、vnote 收进折叠区、展开区纵向分行',
    /v475 · 电台美化/.test(css) &&
    radio.indexOf("'<button class=\"rd-chip\" id=\"rdVoice\"") >= 0 &&
    radio.indexOf('id="rdVoice"') < radio.indexOf('id="rdFav"') &&
    radio.indexOf('id="rdFav"') < radio.indexOf('id="rdMore"') &&
    radio.indexOf('id="rdVoiceNote"') > radio.indexOf('id="rdMoreBox"') &&
    /\.rd-page \.rd-line\{font-size:19px/.test(css) &&
    /\.rd-page \.rd-morebox \.rd-opt-row/.test(css));
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT_DIR, p);
    if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 6000);
      while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(120); }
      return false;
    };
    const clearOverlays = async () => {
      for (let i = 0; i < 40; i++) {
        const had = await ev(`(function(){
          var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
          var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);
          var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
          return !!h;})()`).catch(() => false);
        if (had) return;
        await sleep(100);
      }
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const tok = 'rui' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    if (!await waitFor(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) {
      throw new Error('聊天页没起来');
    }
    await sleep(350);
    await clearOverlays();
    await ev(`XZ.go('radio'); 1`);
    if (!await waitFor(`location.hash.indexOf('#/radio')===0 && !!document.querySelector('.view.rd-page')`, 8000)) {
      throw new Error('电台页没起来');
    }
    await sleep(300);
    await clearOverlays();

    /* 运行期区块顺序判据（与静态同源） */
    const ORDER_EXPR = `(function(){
      var ss=[].slice.call(document.querySelectorAll('.rd-body > section'));
      var k=ss.map(function(s){return s.className;});
      var qi=k.findIndex(function(c){return c.indexOf('rd-hero')>=0;});
      var secs=ss.map(function(s){return (s.querySelector('h2.rd-h')||{}).textContent||'';});
      var chan=secs.findIndex(function(t){return t.replace(/\\s/g,'')==='频道';});
      var prog=secs.findIndex(function(t){return t.replace(/\\s/g,'')==='今日节目单';});
      var req =secs.findIndex(function(t){return t.replace(/\\s/g,'')==='点播';});
      var fav =secs.findIndex(function(t){return t.replace(/\\s/g,'').indexOf('我的收藏')>=0;});
      var flat=secs.map(function(t){return t.replace(/\\s/g,'');});
      var hostI=flat.findIndex(function(t){return t.indexOf('主播')>=0 && t.indexOf('·')>=0;});
      var chatI=flat.findIndex(function(t){return t.indexOf('和主播聊聊')>=0;});
      return { qi:qi, chan:chan, prog:prog, req:req, fav:fav, host:hostI, chat:chatI,
               ok: qi>=0 && chan===qi+1 && prog>chan && req>prog && fav>req && hostI>fav && chatI>hostI,
               secs:secs };
    })()`;

    console.log('\n[1] 运行期：顺序 / 折叠 / 字号');
    const o = await ev(ORDER_EXPR);
    ok('DOM 顺序：hero → 频道 → 节目单 → 点播 → 收藏 → 主播 → 聊天', o && o.ok === true, JSON.stringify(o && o.secs));
    ok('六枚频道按钮都在（回归）', await ev(`document.querySelectorAll('.rd-chan').length === 6`));

    ok('v475 布局：朗读/收藏/更多同排、vnote 在折叠区内、朗读按钮不换行',
      await ev(`(function(){
        var v=document.querySelector('#rdVoice'), f=document.querySelector('#rdFav'), m=document.querySelector('#rdMore');
        var row=v.parentNode;
        return row===f.parentNode && row===m.parentNode &&
          document.querySelector('#rdMoreBox').contains(document.querySelector('#rdVoiceNote')) &&
          v.getBoundingClientRect().height < 44 &&
          document.querySelector('#rdMoreBox').hidden === true;
      })()`));

    /* 收藏模式状态标示：先收藏一句，点收藏列表进入，看呼号/副标/chip/节高亮 */
    await ev(`document.querySelector('#rdFav').click();1`); await sleep(100);
    ok('收藏模式：呼号改「FM · 收藏」、副标明说、chip 显示、收藏节高亮、频道全灭',
      await ev(`(function(){
        document.querySelector('#rdFavList .rd-fav-t').click();
        return document.querySelector('#rdFreq').textContent==='FM · 收藏' &&
          document.querySelector('#rdChanSub').textContent==='正在播你的收藏单' &&
          document.querySelector('#rdFavMode').hidden===false &&
          document.querySelector('#rdFavSec').classList.contains('on') &&
          document.querySelectorAll('.rd-chan.on').length===0;
      })()`));
    /* 点回一个频道退出收藏模式，状态复位 */
    await ev(`document.querySelector('.rd-chan[data-ch="rain"]').click();1`); await sleep(100);
    ok('退出收藏模式（点频道）→ 呼号/副标/chip 复位',
      await ev(`document.querySelector('#rdFreq').textContent==='FM 86.4' &&
        document.querySelector('#rdChanSub').textContent==='窗外下雨的时候听' &&
        document.querySelector('#rdFavMode').hidden===true &&
        !document.querySelector('#rdFavSec').classList.contains('on')`));

    ok('折叠默认关：#rdMoreBox hidden、按钮 aria-expanded=false、写「更多设置」',
      await ev(`document.querySelector('#rdMoreBox').hidden === true &&
        document.querySelector('#rdMore').getAttribute('aria-expanded') === 'false' &&
        document.querySelector('#rdMore').textContent === '更多设置'`));
    ok('收藏按钮默认可见（折叠区外，高频动作一键可达）',
      await ev(`document.querySelector('#rdFav').offsetParent !== null &&
        !document.querySelector('#rdMoreBox').contains(document.querySelector('#rdFav'))`));
    await ev(`document.querySelector('#rdMore').click(); 1`); await sleep(80);
    ok('点开「更多设置」→ 展开、写「收起设置」、声景滑杆可见',
      await ev(`document.querySelector('#rdMoreBox').hidden === false &&
        document.querySelector('#rdMore').getAttribute('aria-expanded') === 'true' &&
        document.querySelector('#rdMore').textContent === '收起设置' &&
        document.querySelector('#rdVol').getBoundingClientRect().height > 0`));
    await ev(`document.querySelector('#rdMore').click(); 1`); await sleep(80);
    ok('再点「收起设置」→ 收回、按钮复位',
      await ev(`document.querySelector('#rdMoreBox').hidden === true &&
        document.querySelector('#rdMore').textContent === '更多设置'`));

    ok('当前句字号 19px（v475 主角强化，430 宽）',
      await ev(`getComputedStyle(document.querySelector('#rdLine')).fontSize === '19px'`),
      JSON.stringify(await ev(`getComputedStyle(document.querySelector('#rdLine')).fontSize`)));

    /* 430 宽布局：折叠态 + 展开态都不横溢 */
    const lay430 = await ev(`(function(){
      var b=document.querySelector('.rd-body');
      var box=document.querySelector('#rdMoreBox');
      var hero=document.querySelector('.rd-hero').getBoundingClientRect();
      document.querySelector('#rdMore').click();
      var open={sw:document.querySelector('.rd-hero').scrollWidth,cw:document.querySelector('.rd-hero').clientWidth};
      document.querySelector('#rdMore').click();
      return {sw:b.scrollWidth, cw:b.clientWidth, heroSW:hero.width, open:open,
              bodyVW:b.getBoundingClientRect().width};
    })()`);
    ok('430 宽：整页不横溢、折叠区展开也不横溢',
      lay430.sw <= lay430.cw + 1 && lay430.open.sw <= lay430.open.cw + 1, JSON.stringify(lay430));

    /* 反向对照（运行期）：把主播段挪回频道前，顺序判据必须由真变假 */
    await ev(`(function(){
      var body=document.querySelector('.rd-body');
      var host=body.querySelector('.rd-hostsec');
      var chans=[].slice.call(body.querySelectorAll(':scope > section')).find(function(s){return (((s.querySelector('h2.rd-h')||{}).textContent)||'').replace(/\\s/g,'')==='频道';});
      if(host&&chans) body.insertBefore(host, chans);
      return 1;
    })()`);
    await sleep(80);
    const oReverse = await ev(ORDER_EXPR);
    ok('反向对照：运行期把主播段挪回频道前 → 顺序判据由真变假', oReverse && oReverse.ok === false, JSON.stringify(oReverse && oReverse.secs));
    await ev(`XZ.go('home'); XZ.go('radio'); 1`); await sleep(300);
    await clearOverlays();

    /* 320 窄屏 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
    await sleep(200);
    const lay320 = await ev(`(function(){
      var b=document.querySelector('.rd-body');
      var fs=getComputedStyle(document.querySelector('#rdLine')).fontSize;
      document.querySelector('#rdMore').click();
      var heroT={r:document.querySelector('#rdMore').getBoundingClientRect().right,w:innerWidth};
      document.querySelector('#rdMore').click();
      return {sw:b.scrollWidth, cw:b.clientWidth, fs:fs, btnR:heroT.r, vw:heroT.w};
    })()`);
    ok('320 宽：当前句 17px、不横溢、更多按钮在屏内',
      lay320.fs === '17px' && lay320.sw <= lay320.cw + 1 && lay320.btnR <= lay320.vw + 1, JSON.stringify(lay320));

    ok('全程零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n[result] pass=' + pass + ' fail=' + fail);
  } catch (e) {
    fail++; console.error('FATAL', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
    console.log('[result] pass=' + pass + ' fail=' + fail);
    if (fail) process.exitCode = 1;
  }
})();
