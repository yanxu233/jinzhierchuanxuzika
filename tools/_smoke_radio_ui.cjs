/* ===========================================================
   _smoke_radio_ui.cjs — 电台页 UI（2026-12-18 初版；2026-12-27 v551 按重排整体改写）
   跑法：node tools/_smoke_radio_ui.cjs（自起 8997；XZ_SERVE=dist 指向 dist）
   量这些（静态一律读源码；运行期按 XZ_SERVE）：
   1. 静态：DOM 顺序 播放台 → 换台条 → 今日节目单卡 → 页签 → 点播/收藏/主播面板；
      「更多设置」折叠已撤、声景/睡眠/循环常驻播放台；迷你条 / 白胶囊 / 页签的接线；
      CSS v551 段在；收藏单状态标示（v474）仍在；英译补了新壳文案。
      反向对照：构造旧顺序（主播夹在播放台与换台条之间）时顺序判据必须失败。
   2. 运行期：真进 #/radio
      · 区块顺序与旧钩子都在（.rd-hero / 六枚 .rd-chan / #rdQueue / #rdFavSec …）；
      · 四枚工具钮＋声景滑杆默认可见（不再折起来）；
      · 换台条：选中那枚有白胶囊托着（胶囊＝选中钮的外框），换台后胶囊滑到新台，
        未选中钮是透明底——修掉「玻璃模式下选中没选中一个样」；
      · 走带圆钮：播放钮 aria-label 播放↔暂停、根节点 is-playing、状态胶囊 正在播出/已暂停；
      · 节目单自己滚：有高度上限、点靠后的句子只有单子滚、整页 scrollTop 不动；
      · 页签：点播/收藏/主播一次只摊开一格、记本机、重进还在那一格；
      · 迷你条：播放台滚出去才浮出来、回顶部收回、上面那枚播放钮能用；
      · 当前句字号 19px（320 档 17px）；430/320 不横溢；零异常。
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

/* 源码顺序判据：播放台 → 换台条 → 节目单卡 → 页签 → 点播 / 收藏 / 主播三格面板（主播最后）。 */
function sourceOrderOK(src) {
  const hero = src.indexOf("'<section class=\"rd-hero\">'");
  const chans = src.indexOf('id="rdChans"');
  const queue = src.indexOf('id="rdQueue"');
  const tabs = src.indexOf("'<div class=\"rd-tabs\" role=\"tablist\"");
  const req = src.indexOf('id="rdReqSec"');
  const fav = src.indexOf('id="rdFavSec"');
  const host = src.indexOf('id="rdHostSec"');
  if ([hero, chans, queue, tabs, req, fav, host].some(x => x < 0)) return false;
  return hero < chans && chans < queue && queue < tabs && tabs < req && req < fav && fav < host;
}

(function staticChecks() {
  console.log('[0] 静态：DOM 顺序 / 常驻控件 / 迷你条·白胶囊·页签接线 / CSS / 英译（含反向对照）');
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const radio = read('js/view-radio.js');
  const css = read('css/muse-views.css');
  const lang = read('js/lang-en.js');

  ok('源码区块顺序：播放台 → 换台条 → 节目单卡 → 页签 → 点播 → 收藏 → 主播', sourceOrderOK(radio));
  /* 反向对照：把「主播面板」标记挪到「换台条」之前，构造旧布局的最小形状 */
  const reversed = (function () {
    const h = radio.indexOf('id="rdHostSec"');
    const c = radio.indexOf('id="rdChans"');
    if (h < 0 || c < 0) return radio;
    return radio.slice(0, c) + 'id="rdHostSec"' + radio.slice(c, h) + 'id="rdChans"' + radio.slice(h);
  })();
  ok('反向对照：旧顺序（主播夹在播放台与换台条之间）被判据抓住', !sourceOrderOK(reversed));

  const heroAt = radio.indexOf("'<section class=\"rd-hero\">'");
  const chansAt = radio.indexOf('id="rdChans"');
  const inHero = (needle) => radio.indexOf(needle) > heroAt && radio.indexOf(needle) < chansAt;
  ok('「更多设置」折叠已撤：源码里没有 #rdMore / rdMoreBox',
    radio.indexOf('id="rdMore"') < 0 && radio.indexOf('rdMoreBox') < 0 && radio.indexOf('rd-favrow') < 0);
  ok('声景滑杆 / 睡眠 / 循环 / 朗读 / 收藏 常驻播放台（都在 <section class="rd-hero"> 里、换台条之前）',
    inHero('id="rdVol"') && inHero("tool('rdSleep'") && inHero("tool('rdLoop'") &&
    inHero("tool('rdVoice'") && inHero("tool('rdFav'"));
  ok('反向对照：播音/换台顺序是「换台条紧跟播放台」（换台条在节目单、页签之前）',
    chansAt > 0 && chansAt < radio.indexOf("'<section class=\"rd-sec rd-listcard\">'"));
  ok('走带是三枚圆钮（.rd-skip / .rd-play）＋ 播放态只从 setPlaying 翻（唯一一处赋值 state.playing = on）',
    /class="rd-skip" id="rdPrev"/.test(radio) && /class="rd-skip" id="rdNext"/.test(radio) &&
    /class="rd-play" id="rdPlay"/.test(radio) && /function setPlaying\(on\) \{\s*state\.playing = on;/.test(radio) &&
    !/state\.playing = (true|false);/.test(radio) && (radio.match(/state\.playing = /g) || []).length === 1);
  ok('换台条：白胶囊 #rdThumb 跟着 .rd-chan.on 走、溢出时把选中那枚滚到中间、resize 重对',
    /id="rdThumb"/.test(radio) && /function paintTuner\(/.test(radio) &&
    /elThumb\.style\.transform = 'translateX\(' \+ left \+ 'px\)'/.test(radio) &&
    /elChans\.scrollWidth > cw \+ 1/.test(radio) && /addEventListener\('resize', onResize\)/.test(radio));
  ok('页签：switchTab 翻 .rd-tab/.rd-panel 并记本机 tab 键',
    /function switchTab\(name\)/.test(radio) && /p\.hidden = p\.getAttribute\('data-panel'\) !== name/.test(radio) &&
    /tab: \(o\.tab === 'fav' \|\| o\.tab === 'host'\) \? o\.tab : 'req'/.test(radio) &&
    /aiAuto: state\.aiAuto, aiAngle: state\.aiAngle, tab: state\.tab/.test(radio));
  ok('迷你条：#rdMini 以 .rd-body 为根量播放台是否滚出、点文字回顶部、cleanup 断开',
    /id="rdMini"/.test(radio) && /new IntersectionObserver/.test(radio) && /\{ root: elBody, threshold: 0 \}/.test(radio) &&
    /elBody\.scrollTo\(\{ top: 0, behavior: 'smooth' \}\)/.test(radio) && /heroIO\.disconnect\(\)/.test(radio) &&
    /window\.removeEventListener\('resize', onResize\)/.test(radio));
  ok('节目单只滚自己：followQueue 只改 #rdQList.scrollTop、不用 scrollIntoView',
    /function followQueue\(\)/.test(radio) && /elQList\.scrollTop = Math\.max\(0, top - \(vh - h\) \/ 2\)/.test(radio) &&
    !/elQueue[^\n]*scrollIntoView/.test(radio));
  ok('CSS v551：播放台 / 换台条素排＋白胶囊 / 节目单高度上限 / 页签 / 迷你条 / 每台环境光',
    /v551 · 电台页重做/.test(css) &&
    /body\[data-view="radio"\] \.rd-hero\{position:relative;isolation:isolate;overflow:hidden/.test(css) &&
    /body\[data-view="radio"\] \.rd-chans \.rd-chan\{[^}]*background:transparent;background-image:none/.test(css) &&
    /\.rd-thumb\{position:absolute;top:0;bottom:0;left:0/.test(css) &&
    /body\[data-view="radio"\] \.rd-qlist\{position:relative;margin-top:10px;max-height:min\(46vh,360px\)/.test(css) &&
    /body\[data-view="radio"\] \.rd-panel\[hidden\]\{display:none!important\}/.test(css) &&
    /\.rd-mini\.on\{opacity:1;pointer-events:auto;transform:none\}/.test(css) &&
    /\.rd-page\[data-ch="rain"\]\{--rd-ga:rgba\(124,156,182,.27\)/.test(css) &&
    /html\[data-glass="0"\] body\[data-view="radio"\] \.rd-hero::before/.test(css));
  ok('CSS v551：当前句仍是 v475 的 19px（≤360 宽 17px），旧段没动',
    /\.rd-page \.rd-line\{font-size:19px;line-height:1\.55\}/.test(css) &&
    /max-width:360px\)\{\s*\.rd-page \.rd-line\{font-size:17px\}\s*\.rd-page \.rd-ctrl \.rd-btn\{font-size:12\.5px/.test(css));
  ok('CSS v574：播放台台面（台色点 / 频率小窗 / 调频刻度尺 / 工具凹槽 / 墨底迷你条）＋主播条与纸面气泡',
    /v574 · 电台页 UI 完整重做/.test(css) &&
    /body\[data-view="radio"\] \.rd-stn::before\{/.test(css) &&
    /body\[data-view="radio"\] \.rd-dial\{/.test(css) &&
    /body\[data-view="radio"\] \.rd-dial-nd\{/.test(css) &&
    /body\[data-view="radio"\] \.rd-tools\{[\s\S]{0,160}border-radius:16px/.test(css) &&
    /body\[data-view="radio"\] \.rd-tool\.on\{background:var\(--paper\)/.test(css) &&
    /\.rd-mini\{[\s\S]{0,220}background-color:var\(--ink-fill\)/.test(css) &&
    /body\[data-view="radio"\] \.rd-listcard\{[\s\S]{0,160}border-radius:20px/.test(css) &&
    /body\[data-view="radio"\] \.rd-listcard \.rd-aibox\{/.test(css) &&
    /body\[data-view="radio"\] \.rd-msg\.is-me\{[^}]*background:var\(--ink-fill\)/.test(css));
  ok('播放台源码含调频刻度尺 .rd-dial（纯装饰 aria-hidden、指针 span）',
    radio.indexOf('<div class="rd-dial" aria-hidden="true"><span class="rd-dial-nd"></span></div>') >= 0);
  ok('收藏模式状态标示：paintChannel 改呼号/副标 + chip + 节高亮（v474）仍在',
    radio.indexOf("state.favMode ? 'FM · 收藏' : st.freq") >= 0 &&
    radio.indexOf("state.favMode ? '正在播你的收藏单' : st.sub") >= 0 &&
    radio.indexOf("id=\"rdFavMode\"") >= 0 && radio.indexOf("fm.hidden = !state.favMode") >= 0 &&
    /v474 · 电台收藏单状态标示/.test(css) &&
    lang.indexOf("'FM · 收藏': 'FM · Favorites'") >= 0);
  ok('反向对照：旧代码（呼号恒 st.freq）被判据抓住',
    !/elFreq\.textContent = st\.freq;[\s\S]{0,80}elSub\.textContent = st\.sub;/.test(radio));
  ok('英译补了新壳文案（播放/暂停、四枚工具钮名与状态、页签、收藏单、回到播放台）',
    lang.indexOf("'播放': 'Play'") >= 0 && lang.indexOf("'暂停': 'Pause'") >= 0 &&
    lang.indexOf("'朗读': 'Voice'") >= 0 && lang.indexOf("'收藏': 'Favorite'") >= 0 &&
    lang.indexOf("'睡眠': 'Sleep'") >= 0 && lang.indexOf("'循环': 'Repeat'") >= 0 &&
    lang.indexOf("'开': 'On'") >= 0 && lang.indexOf("'关': 'Off'") >= 0 &&
    lang.indexOf("'已收藏': 'Favorited'") >= 0 && lang.indexOf("'单句': 'One line'") >= 0 &&
    lang.indexOf("'收藏单': 'Favorites'") >= 0 && lang.indexOf("'回到播放台': 'Back to the player'") >= 0 &&
    lang.indexOf("'今日节目单': 'Today’s schedule'") >= 0 &&
    /\[\/\^睡眠 · \(\\d\+\):\(\\d\+\)（到点自动停播；再点一下换下一档）\$\//.test(lang));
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
          document.querySelectorAll('[class^="xz-upd"]').forEach(function(n){if(n.parentNode)n.parentNode.removeChild(n);});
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
    /* 干净的电台本机档：页签回点播 */
    await ev(`localStorage.removeItem('xuzika-radio-v1');1`);
    await ev(`XZ.go('radio'); 1`);
    if (!await waitFor(`location.hash.indexOf('#/radio')===0 && !!document.querySelector('.view.rd-page')`, 8000)) {
      throw new Error('电台页没起来');
    }
    await sleep(300);
    await clearOverlays();

    /* 运行期区块顺序判据（与静态同源） */
    const ORDER_EXPR = `(function(){
      var kids=[].slice.call(document.querySelector('.rd-body').children);
      var k=kids.map(function(s){return s.className;});
      var ix=function(w){return k.findIndex(function(c){return c.indexOf(w)>=0;});};
      var hero=ix('rd-hero'), chan=ix('rd-chans'), list=ix('rd-listcard'), tabs=ix('rd-tabs');
      var req=kids.indexOf(document.querySelector('#rdReqSec')), fav=kids.indexOf(document.querySelector('#rdFavSec')), host=kids.indexOf(document.querySelector('#rdHostSec'));
      return { hero:hero, chan:chan, list:list, tabs:tabs, req:req, fav:fav, host:host, n:kids.length,
               ok: hero===0 && chan===1 && list===2 && tabs===3 && req===4 && fav===5 && host===6 && kids.length===7,
               k:k };
    })()`;

    console.log('\n[1] 运行期：顺序 / 旧钩子 / 常驻控件');
    const o = await ev(ORDER_EXPR);
    ok('DOM 顺序：播放台 → 换台条 → 节目单卡 → 页签 → 点播 → 收藏 → 主播（.rd-body 直接子级恰好 7 个）', o && o.ok === true, JSON.stringify(o && o.k));
    ok('旧钩子都在：.rd-hero / 六枚 .rd-chan / #rdQueue / #rdFavSec / #rdHostLine / #rdChatLog / #rdVoiceNote',
      await ev(`(function(){var q=function(s){return !!document.querySelector(s);};
        return !!document.querySelector('.rd-hero') && document.querySelectorAll('.rd-chan').length===6 &&
          q('#rdQueue') && q('#rdFavSec') && q('#rdHostLine') && q('#rdChatLog') && q('#rdVoiceNote') && q('#rdAiGen') && q('#rdAiAuto');})()`));
    ok('「更多设置」折叠撤掉了：页面上没有 #rdMore / #rdMoreBox',
      await ev(`!document.querySelector('#rdMore') && !document.querySelector('#rdMoreBox')`));
    ok('挂载后默认停在「点播」页签（收藏/主播两格藏着）',
      await ev(`!document.querySelector('#rdReqSec').hidden && document.querySelector('#rdFavSec').hidden && document.querySelector('#rdHostSec').hidden &&
        document.querySelector('#rdTabReq').getAttribute('aria-selected')==='true' && document.querySelectorAll('.rd-tab.on').length===1 &&
        JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}').tab === 'req'`));
    ok('四枚工具钮＋声景滑杆默认可见、都在播放台里（不用再点开什么）',
      await ev(`(function(){
        var hero=document.querySelector('.rd-hero');
        return ['rdVoice','rdFav','rdSleep','rdLoop','rdVol'].every(function(id){
          var b=document.getElementById(id);return !!b && hero.contains(b) && b.getBoundingClientRect().height>20 && getComputedStyle(b).visibility!=='hidden';}) &&
          ['rdVoice','rdFav','rdSleep','rdLoop'].every(function(id){return document.getElementById(id).parentNode===document.querySelector('.rd-tools');});
      })()`));
    ok('工具钮是「名字＋状态」两行小字：睡眠 关 / 循环 关 / 朗读 未接通 / 收藏 本句',
      await ev(`(function(){var s=function(id){var e=document.querySelector('#'+id+' .rd-tool-s');return e?e.textContent:null;};
        return s('rdSleep')==='关' && s('rdLoop')==='关' && s('rdVoice')==='未接通' && s('rdFav')==='本句' &&
          document.querySelector('#rdSleep').getAttribute('aria-label')==='睡眠 · 关';})()`));

    console.log('\n[2] 换台条：选中那枚看得出来');
    const tuner = await ev(`(function(){
      var on=document.querySelector('.rd-chan.on'), off=document.querySelector('.rd-chan:not(.on)'), th=document.querySelector('#rdThumb');
      var a=on.getBoundingClientRect(), b=th.getBoundingClientRect();
      return { onCh:on.getAttribute('data-ch'), onBg:getComputedStyle(on).backgroundColor, offBg:getComputedStyle(off).backgroundColor,
        thBg:getComputedStyle(th).backgroundColor, dx:Math.abs(a.left-b.left), dw:Math.abs(a.width-b.width), dh:Math.abs(a.height-b.height),
        onW:a.width, offColor:getComputedStyle(off).color, onColor:getComputedStyle(on).color,
        pageCh:document.querySelector('.rd-page').getAttribute('data-ch'), noAnim:th.classList.contains('no-anim') };
    })()`);
    ok('选中台：白胶囊正好托着它（左右宽高差 ≤1px）、胶囊是纸白、选中/未选中钮都是透明底、字色分得开',
      tuner.onCh === 'night' && tuner.thBg === 'rgb(255, 255, 255)' && tuner.onBg === 'rgba(0, 0, 0, 0)' && tuner.offBg === 'rgba(0, 0, 0, 0)' &&
      tuner.dx <= 1 && tuner.dw <= 1 && tuner.dh <= 1 && tuner.onColor !== tuner.offColor && !tuner.noAnim,
      JSON.stringify(tuner));
    ok('换台条 430 宽一行放下六个台（不横滚），选中那枚在条里',
      await ev(`(function(){var c=document.querySelector('#rdChans');var a=document.querySelector('.rd-chan.on').getBoundingClientRect(), b=c.getBoundingClientRect();
        return c.scrollWidth <= c.clientWidth + 1 && a.left >= b.left - 1 && a.right <= b.right + 1;})()`));
    await ev(`document.querySelector('.rd-chan[data-ch="rain"]').click();1`); await sleep(450);
    const tuner2 = await ev(`(function(){
      var on=document.querySelector('.rd-chan.on'), th=document.querySelector('#rdThumb');
      var a=on.getBoundingClientRect(), b=th.getBoundingClientRect();
      return { onCh:on.getAttribute('data-ch'), dx:Math.abs(a.left-b.left), dw:Math.abs(a.width-b.width),
        pageCh:document.querySelector('.rd-page').getAttribute('data-ch'), freq:document.querySelector('#rdFreq').textContent,
        name:document.querySelector('#rdChanName').textContent, pressed:on.getAttribute('aria-pressed'),
        others:[].filter.call(document.querySelectorAll('.rd-chan'),function(x){return x!==on;}).every(function(x){return x.getAttribute('aria-pressed')==='false';}) };
    })()`);
    ok('点「雨天台」→ 白胶囊滑到它底下、台名/频率/data-ch 同步、aria-pressed 只它一枚 true',
      tuner2.onCh === 'rain' && tuner2.dx <= 1 && tuner2.dw <= 1 && tuner2.pageCh === 'rain' && tuner2.freq === 'FM 86.4' &&
      tuner2.name === '雨天台' && tuner2.pressed === 'true' && tuner2.others === true, JSON.stringify(tuner2));
    await ev(`document.querySelector('.rd-chan[data-ch="night"]').click();1`); await sleep(400);

    console.log('\n[3] 走带圆钮 / 状态胶囊');
    ok('没播：播放钮读「播放」、根节点没挂 is-playing、状态胶囊「未开播」',
      await ev(`document.querySelector('#rdPlay').getAttribute('aria-label')==='播放' && !document.querySelector('.rd-page').classList.contains('is-playing') &&
        document.querySelector('#rdState').textContent==='未开播' && document.querySelector('#rdState').getAttribute('data-on')==='0'`));
    ok('播放钮里是播放/暂停两枚矢量，没播时露播放、暂停藏着',
      await ev(`(function(){var p=document.querySelector('#rdPlay');
        return p.querySelector('svg') && getComputedStyle(p.querySelector('.i-play')).display!=='none' && getComputedStyle(p.querySelector('.i-pause')).display==='none';})()`));
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(340); /* 状态胶囊底色有 .2s 过渡，等它落定再量 */
    const playOn = await ev(`(function(){var s=getComputedStyle(document.querySelector('#rdState'));
        return document.querySelector('#rdPlay').getAttribute('aria-label')==='暂停' && document.querySelector('.rd-page').classList.contains('is-playing') &&
          getComputedStyle(document.querySelector('#rdPlay .i-play')).display==='none' && getComputedStyle(document.querySelector('#rdPlay .i-pause')).display!=='none' &&
          document.querySelector('#rdState').textContent==='正在播出' && s.backgroundColor==='rgb(76, 76, 76)';})()`);
    const playProbe = await ev(`(function(){var e=document.querySelector('#rdState');return {bg:getComputedStyle(e).backgroundColor,on:e.getAttribute('data-on'),lab:document.querySelector('#rdPlay').getAttribute('aria-label'),ip:getComputedStyle(document.querySelector('#rdPlay .i-pause')).display};})()`);
    ok('点播放 → 读「暂停」、is-playing、暂停图标露出来、状态胶囊「正在播出」墨底', playOn === true, JSON.stringify(playProbe));
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(120);
    ok('再点 → 读「播放」、状态胶囊「已暂停」、is-playing 摘掉',
      await ev(`document.querySelector('#rdPlay').getAttribute('aria-label')==='播放' && document.querySelector('#rdState').textContent==='已暂停' &&
        !document.querySelector('.rd-page').classList.contains('is-playing')`));
    ok('走带三枚都是圆钮：播放钮 64px 墨底、两侧 46px、同一行',
      await ev(`(function(){var r=function(s){var e=document.querySelector(s);var b=e.getBoundingClientRect();return {w:b.width,h:b.height,t:b.top,c:getComputedStyle(e).backgroundColor,rad:getComputedStyle(e).borderRadius};};
        var p=r('#rdPlay'), a=r('#rdPrev'), b=r('#rdNext');
        return p.w===64 && p.h===64 && p.c==='rgb(76, 76, 76)' && a.w===46 && b.w===46 && p.rad==='50%' && Math.abs(a.t + a.h/2 - (p.t + p.h/2)) < 1 && Math.abs(b.t + b.h/2 - (p.t + p.h/2)) < 1;})()`));

    console.log('\n[4] 节目单收进卡里自己滚');
    const ql = await ev(`(function(){var q=document.querySelector('#rdQList'), b=document.querySelector('.rd-body');
      return { n:document.querySelectorAll('#rdQueue .rd-qi').length, ch:q.clientHeight, sh:q.scrollHeight, pageH:b.scrollHeight, inCard:!!q.closest('.rd-listcard'),
        aiInCard:!!document.querySelector('#rdAiBox').closest('.rd-listcard'), aiBg:getComputedStyle(document.querySelector('#rdAiBox')).backgroundColor,
        heroH:document.querySelector('.rd-hero').getBoundingClientRect().height, chanH:document.querySelector('#rdChans').getBoundingClientRect().height };})()`);
    ok('深夜台 20+ 句都在、单子有高度上限（≤360）且内容比它高、整页不到 1400（旧版 2421）',
      ql.n >= 18 && ql.ch <= 361 && ql.sh > ql.ch && ql.pageH < 1400 && ql.inCard, JSON.stringify(ql));
    ok('主播现写收在节目单卡头下（自己不再铺卡底）；换台条一行 ≤44px、播放台 ≤430px',
      ql.aiInCard && ql.aiBg === 'rgba(0, 0, 0, 0)' && ql.chanH <= 44 && ql.heroH <= 430, JSON.stringify({ heroH: ql.heroH, chanH: ql.chanH }));
    const before = await ev(`document.querySelector('.rd-body').scrollTop`);
    await ev(`document.querySelectorAll('#rdQueue .rd-qi')[17].click();1`); await sleep(150);
    const follow = await ev(`(function(){var q=document.querySelector('#rdQList'), row=document.querySelectorAll('#rdQueue .rd-qi')[17];
      var a=row.getBoundingClientRect(), b=q.getBoundingClientRect();
      return { qs:q.scrollTop, page:document.querySelector('.rd-body').scrollTop, inView:a.top >= b.top - 1 && a.bottom <= b.bottom + 1,
        onIdx:[].indexOf.call(document.querySelectorAll('#rdQueue .rd-qi'), document.querySelector('#rdQueue .rd-qi.on')),
        past:document.querySelectorAll('#rdQueue .rd-qi.is-past').length, line:document.querySelector('#rdLine').textContent===row.querySelector('.rd-qt').textContent,
        pos:document.querySelector('#rdPos').textContent };})()`);
    ok('点靠后的第 18 句 → 单子自己滚到它、整页 scrollTop 一动不动、它成了当前句',
      follow.onIdx === 17 && follow.qs > 0 && follow.page === before && follow.inView === true && follow.past === 17 && follow.line === true && follow.pos === '18 / ' + ql.n,
      JSON.stringify(follow));

    console.log('\n[5] 收藏单状态（v474 回归）');
    await ev(`document.querySelector('#rdFav').click();1`); await sleep(100);
    ok('收藏本句：工具钮亮起、状态小字「已收藏」、收藏页签带条数、收藏清单一行',
      await ev(`(function(){var f=document.querySelector('#rdFav');
        return f.classList.contains('on') && f.getAttribute('aria-pressed')==='true' && f.querySelector('.rd-tool-s').textContent==='已收藏' &&
          document.querySelector('#rdTabFavN').textContent==='1' && document.querySelectorAll('#rdFavList .rd-fav-row').length===1;})()`));
    await ev(`document.querySelector('#rdTabFav').click();1`); await sleep(80);
    await ev(`document.querySelector('#rdFavList .rd-fav-t').click();1`); await sleep(380);
    const favProbe = await ev(`(function(){var g=function(s){var e=document.querySelector(s);return e?e.textContent:null;};
      return { freq:g('#rdFreq'), name:g('#rdChanName'), sub:g('#rdChanSub'), title:g('#rdListTitle'),
        favModeHidden:document.querySelector('#rdFavMode').hidden, favOn:document.querySelector('#rdFavSec').classList.contains('on'),
        chanOn:document.querySelectorAll('.rd-chan.on').length, thumbOp:getComputedStyle(document.querySelector('#rdThumb')).opacity,
        aiDisp:getComputedStyle(document.querySelector('#rdAiBox')).display, isFav:document.querySelector('.rd-page').classList.contains('is-fav') };})()`);
    ok('收藏模式：呼号改「FM · 收藏」、台名「收藏单」、副标明说、chip 显示、收藏节高亮、六个台全灭、白胶囊收起',
      favProbe.freq === 'FM · 收藏' && favProbe.name === '收藏单' && favProbe.sub === '正在播你的收藏单' && favProbe.title === '正在播收藏单' &&
      favProbe.favModeHidden === false && favProbe.favOn === true && favProbe.chanOn === 0 && parseFloat(favProbe.thumbOp) < 0.05 &&
      favProbe.aiDisp === 'none', JSON.stringify(favProbe));
    /* 点回一个频道退出收藏模式，状态复位 */
    await ev(`document.querySelector('.rd-chan[data-ch="rain"]').click();1`); await sleep(400);
    ok('退出收藏模式（点频道）→ 呼号/台名/副标/chip 复位、白胶囊回来、主播现写回来',
      await ev(`document.querySelector('#rdFreq').textContent==='FM 86.4' && document.querySelector('#rdChanName').textContent==='雨天台' &&
        document.querySelector('#rdChanSub').textContent==='窗外下雨的时候听' && document.querySelector('#rdListTitle').textContent==='今日节目单' &&
        document.querySelector('#rdFavMode').hidden===true && !document.querySelector('#rdFavSec').classList.contains('on') &&
        parseFloat(getComputedStyle(document.querySelector('#rdThumb')).opacity) > 0.95 &&
        getComputedStyle(document.querySelector('#rdAiBox')).display!=='none'`));

    console.log('\n[6] 页签：点播 / 收藏 / 主播');
    const tabState = () => ev(`(function(){var h=function(s){return document.querySelector(s).hidden;};
      return { req:h('#rdReqSec'), fav:h('#rdFavSec'), host:h('#rdHostSec'),
        on:[].map.call(document.querySelectorAll('.rd-tab.on'),function(b){return b.getAttribute('data-tab');}),
        sel:[].map.call(document.querySelectorAll('.rd-tab'),function(b){return b.getAttribute('aria-selected');}) };})()`);
    /* 上一段点过收藏页签；先点回「点播」再量「只摊开这一格」 */
    await ev(`document.querySelector('#rdTabReq').click();1`); await sleep(60);
    const t0 = await tabState();
    ok('点「点播」→ 只摊开点播那格、页签 aria-selected 跟着（默认档也是它：挂载时 req 可见已在 [1] 段量过）', t0.req === false && t0.fav === true && t0.host === true && t0.on.join() === 'req' && t0.sel.join() === 'true,false,false', JSON.stringify(t0));
    await ev(`document.querySelector('#rdTabFav').click();1`); await sleep(80);
    const t1 = await tabState();
    ok('点「收藏」→ 只摊开收藏那格', t1.req === true && t1.fav === false && t1.host === true && t1.on.join() === 'fav' && t1.sel.join() === 'false,true,false', JSON.stringify(t1));
    await ev(`document.querySelector('#rdTabHost').click();1`); await sleep(80);
    const t2 = await tabState();
    ok('点「主播」→ 只摊开主播那格；聊天区就在主播卡下面、和 TA 聊话题 / 编辑设定都在这一格里',
      t2.req === true && t2.fav === true && t2.host === false && t2.on.join() === 'host' &&
      await ev(`(function(){var h=document.querySelector('#rdHostSec');return h.contains(document.querySelector('#rdChatSec')) && h.contains(document.querySelector('#rdTopicIn')) &&
        h.contains(document.querySelector('#rdChatJump')) && h.contains(document.querySelector('#rdHostEdit')) && !!document.querySelector('#rdHostAva svg, #rdHostAva img');})()`), JSON.stringify(t2));
    ok('页签记进本机档（tab:host）', await ev(`(JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}').tab)==='host'`));
    await ev(`XZ.go('home'); XZ.go('radio'); 1`); await sleep(400); await clearOverlays();
    const t3 = await tabState();
    ok('重进电台 → 还停在「主播」那一格', t3.on.join() === 'host' && t3.host === false, JSON.stringify(t3));
    await ev(`document.querySelector('#rdTabReq').click();1`); await sleep(80);

    console.log('\n[7] 吸底迷你播放条');
    await ev(`document.querySelector('.rd-body').scrollTop = 0;1`); await sleep(250);
    ok('播放台在屏里：迷你条不露出（没 .on、点不到）',
      await ev(`(function(){var m=document.querySelector('#rdMini');return !m.classList.contains('on') && getComputedStyle(m).pointerEvents==='none';})()`));
    await ev(`document.querySelector('.rd-body').scrollTop = 99999;1`); await sleep(900); /* IntersectionObserver 下一帧才翻 + 浮出 .28s */
    const mini = await ev(`(function(){var m=document.querySelector('#rdMini');var b=m.getBoundingClientRect(), vb=document.querySelector('.rd-page').getBoundingClientRect();
      return { on:m.classList.contains('on'), pe:getComputedStyle(m).pointerEvents, op:parseFloat(getComputedStyle(m).opacity),
        inView:b.top >= vb.top && b.bottom <= vb.bottom + 1 && b.left >= 0 && b.right <= innerWidth + 1, h:b.height,
        stn:document.querySelector('#rdMiniStn').textContent, line:document.querySelector('#rdMiniLine').textContent };})()`);
    ok('滚到底 → 迷你条浮出来、整条在屏内（约 56px 高）、写着台名与当前句',
      mini.on && mini.pe === 'auto' && mini.op > 0.95 && mini.inView && mini.h >= 54 && mini.h <= 58 && mini.stn === '雨天台' && mini.line === await ev(`document.querySelector('#rdLine').textContent`), JSON.stringify(mini));
    await ev(`document.querySelector('#rdMiniNext').click();1`); await sleep(120);
    const step = await ev(`document.querySelector('#rdLine').textContent`);
    await ev(`document.querySelector('#rdMiniPrev').click();1`); await sleep(120);
    ok('迷你条上的上一句/下一句真的换句、条上的当前句跟着换', step !== mini.line && await ev(`document.querySelector('#rdMiniLine').textContent`) === mini.line);
    await ev(`document.querySelector('#rdMiniPlay').click();1`); await sleep(150);
    ok('迷你条上的播放钮 → 开播（主播放钮同步成暂停态）',
      await ev(`document.querySelector('.rd-page').classList.contains('is-playing') && document.querySelector('#rdPlay').getAttribute('aria-label')==='暂停' &&
        document.querySelector('#rdState').textContent==='正在播出'`));
    await ev(`document.querySelector('#rdMiniPlay').click();1`); await sleep(100);
    await ev(`document.querySelector('#rdMiniGo').click();1`);
    ok('点迷你条文字 → 平滑滚回顶部，播放台一露头迷你条就收回',
      await waitFor(`document.querySelector('.rd-body').scrollTop <= 1 && !document.querySelector('#rdMini').classList.contains('on')`, 3000),
      JSON.stringify(await ev(`({ top: document.querySelector('.rd-body').scrollTop, on: document.querySelector('#rdMini').classList.contains('on') })`)));

    console.log('\n[9] v574 电台完整设计');
    const v574 = await ev(`(function(){
      var q=function(s){return document.querySelector(s);};
      var hero=getComputedStyle(q('.rd-hero')), list=getComputedStyle(q('.rd-listcard')), tools=getComputedStyle(q('.rd-tools')), mini=getComputedStyle(q('#rdMini'));
      var dial=q('.rd-dial'), nd=q('.rd-dial-nd');
      var a=nd.getBoundingClientRect(), b=dial.getBoundingClientRect();
      var chans=q('#rdChans').getBoundingClientRect(), last=q('.rd-chan[data-ch="whisper"]').getBoundingClientRect();
      var f=getComputedStyle(q('#rdFreq'));
      var ch=q('.rd-page').getAttribute('data-ch');
      var exp={night:.06,rain:.25,fire:.42,sea:.59,dawn:.76,whisper:.91}[ch];
      return { ch:ch, exp:exp, dial:!!dial, ndLeft:(a.left-b.left)/b.width,
        heroRadius:hero.borderRadius, heroBg:hero.backgroundColor,
        listRadius:list.borderRadius, listBg:list.backgroundColor,
        toolsBg:tools.backgroundColor, miniBg:mini.backgroundColor, miniColor:mini.color,
        freqBg:f.backgroundColor, freqRadius:f.borderRadius,
        allIn:last.right <= chans.right - 1 && last.left >= chans.left };
    })()`);
    ok('v574 播放台：刻度尺与指针按台位（±.02）、频率收进圆角小窗、纸白卡 24px 圆角',
      v574.dial && Math.abs(v574.ndLeft - v574.exp) <= .02 && v574.heroRadius === '24px' &&
      v574.heroBg === 'rgb(255, 255, 255)' && v574.freqBg !== 'rgba(0, 0, 0, 0)' && v574.freqRadius === '10px',
      JSON.stringify(v574));
    ok('v574 工具凹槽与纸卡：四枚开关收进圆角凹槽、节目单实纸白 20px 圆角、换台条六枚都在条内',
      v574.toolsBg !== 'rgba(0, 0, 0, 0)' && v574.listRadius === '20px' && v574.listBg === 'rgb(255, 255, 255)' && v574.allIn,
      JSON.stringify({ toolsBg: v574.toolsBg, listRadius: v574.listRadius, listBg: v574.listBg, allIn: v574.allIn }));
    ok('v574 吸底迷你条墨底纸字（与播放钮同一枚墨）',
      v574.miniBg === 'rgb(76, 76, 76)' && v574.miniColor !== 'rgb(36, 36, 36)',
      JSON.stringify({ bg: v574.miniBg, color: v574.miniColor }));


    console.log('\n[8] 字号 / 不横溢 / 反向对照');
    ok('当前句字号 19px（v475 主角强化，430 宽）',
      await ev(`getComputedStyle(document.querySelector('#rdLine')).fontSize === '19px'`),
      JSON.stringify(await ev(`getComputedStyle(document.querySelector('#rdLine')).fontSize`)));
    const bad = await ev(`(function(){var out=[];[].forEach.call(document.querySelectorAll('.rd-page *'),function(e){
      if(e.closest('[hidden]')||e.classList.contains('rd-sr'))return;var cs=getComputedStyle(e);if(cs.display==='none'||cs.visibility==='hidden')return;
      var r=e.getBoundingClientRect();if(!(r.width>2&&r.height>2))return;var t=false;for(var i=0;i<e.childNodes.length;i++){if(e.childNodes[i].nodeType===3&&e.childNodes[i].textContent.trim())t=true;}if(!t)return;
      var fs=parseFloat(cs.fontSize)||0;if(fs>=11)return;if(/mono/i.test(cs.fontFamily)&&fs>=9.5)return;out.push((e.className||e.tagName)+' '+fs+' "'+e.textContent.trim().slice(0,10)+'"');});return out;})()`);
    ok('页面上没有 <11px 的可见小字（四枚工具钮的状态、页签条数、点播小签都补齐了）',
      Array.isArray(bad) && bad.length === 0, JSON.stringify(bad));
    const lay430 = await ev(`(function(){var b=document.querySelector('.rd-body');return {sw:b.scrollWidth, cw:b.clientWidth, vw:innerWidth, dw:document.documentElement.scrollWidth};})()`);
    ok('430 宽：整页不横溢', lay430.sw <= lay430.cw + 1 && lay430.dw <= lay430.vw + 1, JSON.stringify(lay430));

    /* 反向对照（运行期）：把主播面板挪到换台条前，顺序判据必须由真变假 */
    await ev(`(function(){
      var body=document.querySelector('.rd-body');
      body.insertBefore(document.querySelector('#rdHostSec'), document.querySelector('#rdChans'));
      return 1;
    })()`);
    await sleep(80);
    const oReverse = await ev(ORDER_EXPR);
    ok('反向对照：运行期把主播面板挪回换台条前 → 顺序判据由真变假', oReverse && oReverse.ok === false, JSON.stringify(oReverse && oReverse.k));
    await ev(`XZ.go('home'); XZ.go('radio'); 1`); await sleep(300);
    await clearOverlays();

    /* 320 窄屏 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 780, deviceScaleFactor: 1, mobile: true });
    await sleep(700);
    const lay320 = await ev(`(function(){
      var b=document.querySelector('.rd-body');
      var fs=getComputedStyle(document.querySelector('#rdLine')).fontSize;
      var c=document.querySelector('#rdChans'), on=document.querySelector('.rd-chan.on'), th=document.querySelector('#rdThumb');
      var a=on.getBoundingClientRect(), d=th.getBoundingClientRect();
      return {sw:b.scrollWidth, cw:b.clientWidth, fs:fs, dw:document.documentElement.scrollWidth, vw:innerWidth,
        stripScroll:c.scrollWidth > c.clientWidth + 1, onInStrip:(function(){var r=c.getBoundingClientRect();return a.left>=r.left-1 && a.right<=r.right+1;})(),
        dx:Math.abs(a.left-d.left), toolsRow:(function(){var t=document.querySelector('.rd-tools').getBoundingClientRect();return t.right<=innerWidth+1;})()};
    })()`);
    ok('320 宽：当前句 17px、不横溢、换台条自己横滚且选中那枚在条里、四枚工具钮一行在屏内',
      lay320.fs === '17px' && lay320.sw <= lay320.cw + 1 && lay320.dw <= lay320.vw + 1 && lay320.stripScroll && lay320.onInStrip && lay320.dx <= 1 && lay320.toolsRow,
      JSON.stringify(lay320));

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
