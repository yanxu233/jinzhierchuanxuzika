/* ===========================================================
   _smoke_radio_ai.cjs — 电台「AI 生成一期节目」（2026-12-19）
   跑法：node tools/_smoke_radio_ai.cjs（自起 8763；XZ_SERVE=dist 指向 dist）
   量这些：
   1. 静态：AI_KEY / aiAuto 默认关 / #rdAiGen #rdAiRedo #rdAiAuto / 三种分隔解析 /
      buildPlaylist 感知缓存 / cleanup abort / 英译 / CSS v476。
      反向对照：把 buildPlaylist 的 AI 分支与 aiAuto 默认关构造掉，判据必须失败。
   2. 运行期（stub XZ.MiniMax.chat，不碰真实网络）：
      未接通→按钮禁用；接通→点生成节目单换成 AI 句+缓存落地；换一期→重调；
      当天缓存→回电台不重调、点生成直接载入；三种分隔符都能切句；
      坏回复（<3 句）→不切换+报错（反向对照）；群聊→按钮禁用；
      取消→状态复位不缓存；开关→存档；全程零异常。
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
const PORT = 8763;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ra-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

/* 静态判据：AI 生成这条链是否接全 */
function aiChainOK(src) {
  return src.indexOf("var AI_KEY = 'xuzika-radio-ai-v1'") >= 0 &&
    /aiAuto:\s*o\.aiAuto === true/.test(src) &&
    src.indexOf('id="rdAiGen"') >= 0 &&
    src.indexOf('id="rdAiRedo"') >= 0 &&
    src.indexOf('id="rdAiAuto"') >= 0 &&
    src.indexOf('function parseShowLines') >= 0 &&
    /split\(\/\[｜\|\]\+\/\)/.test(src) &&          // 竖线
    /split\(\/\[\\n；;\]\+\/\)/.test(src) &&        // 换行/分号
    src.indexOf('/[。！？!?]/.test(s.charAt(q))') >= 0 &&  // 句末标点兜底
    src.indexOf('var ai = getAIShow(chKey, cid);') >= 0 &&
    src.indexOf('if (ai) {') >= 0 &&
    src.indexOf('generateShow(false, false)') >= 0 &&
    src.indexOf('generateShow(true, false)') >= 0 &&
    src.indexOf('state.aiSeq++;') >= 0 &&
    src.indexOf('state.aiAbort.abort()') >= 0 &&
    src.indexOf('navigator && navigator.webdriver') >= 0;
}

(function staticChecks() {
  console.log('[0] 静态：AI 链 / 缓存 / 开关 / 英译 / CSS（含反向对照）');
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const radio = read('js/view-radio.js');
  const css = read('css/muse-views.css');
  const lang = read('js/lang-en.js');

  ok('AI 链接全：AI_KEY / 默认关 / 三控件 / 三分隔解析 / 缓存分支 / 换一期 / 取消 / webdriver 闸', aiChainOK(radio));

  // 反向对照：把「AI 分支」与「默认关」抹掉后，判据必须由真变假
  const reversed = radio
    .replace('var ai = getAIShow(chKey, cid);', 'var ai = null; /* reversed */')
    .replace(/aiAuto:\s*o\.aiAuto === true/, 'aiAuto: o.aiAuto === true || true /* reversed */');
  ok('反向对照：拆掉 AI 缓存分支 + 默认开后，判据抓住', !aiChainOK(reversed));

  ok('AI 节目单提示词要求用全角竖线分隔（否则 chatTextOf 压换行会失效）',
    /句与句之间用一个全角竖线「｜」隔开/.test(radio) &&
    /句与句用全角竖线「｜」隔开连成一行/.test(radio));
  const smartOK = (s) =>
    /function showContext\(\)/.test(s) &&
    /【最近聊过的原话/.test(s) &&
    /var SHOW_ANGLES = \[/.test(s) &&
    /【本期切入角度】/.test(s) &&
    /【节目结构（仍按一条用｜隔开输出，不写段落标题）】/.test(s) &&
    /主段 4~6 句：至少两句必须化用/.test(s) &&
    /避开这些套话/.test(s) &&
    /【上一期已经说过，这次别重复开场和意象】/.test(s) &&
    /maxTokens: 1200/.test(s);
  ok('智能化：真实原话采集 + 节目结构 + 禁套话 + 切入角度轮换 + 换一期避重', smartOK(radio));
  ok('反向对照：复刻旧薄料提示词（只给 6 条统计句、无结构无避重），判据抓住',
    !smartOK('function showUserPrompt(){var dl=dataLines(cid).slice(0,6);return "写8~12句"+dl.join(" ")}'));
  ok('未接通/群聊/失败都有状态提示，不静默假成功',
    radio.indexOf("aiStatus('群聊里没有单独的主播") >= 0 &&
    radio.indexOf('aiStatus(why, true)') >= 0 &&
    radio.indexOf("aiStatus('没生成出来：") >= 0);
  ok('CSS v476 样式段存在（AI 按钮整行 + 状态提示 + 错误态）',
    /v476 · 电台 AI 生成一期节目/.test(css) &&
    /\.rd-page \.rd-airow #rdAiGen/.test(css) &&
    /\.rd-page \.rd-aihint\.is-err/.test(css));
  /* v509 · AI 节目卡：告别纯灰（反向对照：旧纯灰 tint + opacity 必须被抓） */
  const aicardOK = (s) =>
    /v509 · 电台 AI 节目卡/.test(s) &&
    /\.rd-page \.rd-aibox\{[^}]*border-radius:16px/.test(s) &&
    /\.rd-page \.rd-airow #rdAiGen\{[\s\S]{0,220}background:var\(--accent\)/.test(s) &&
    /\.rd-page \.rd-airow #rdAiGen\.is-off,[\s\S]{0,120}opacity:1/.test(s) &&
    /\.rd-page \.rd-aihd\{/.test(s) &&
    /\.rd-page \.rd-aistate\.on\{/.test(s) &&
    /html\[data-glass="1"\] :is\(\.rd-aibox\)/.test(s);
  ok('CSS v509：玻璃承托 + 墨黑主角按钮 + 未接通不灰掉 + 状态徽标', aicardOK(css));
  ok('反向对照：复刻旧纯灰 tint + disabled opacity:.5，v509 判据必须抓出',
    !aicardOK('.rd-page .rd-airow #rdAiGen{flex:1 1 0;background:var(--tint)}' +
      '.rd-btn:disabled{opacity:.5}'));
  ok('HTML：AI 节目卡含卡头与状态徽标',
    radio.indexOf('class="rd-aibox" id="rdAiBox"') >= 0 &&
    radio.indexOf('id="rdAiBadge"') >= 0 &&
    radio.indexOf('class="rd-aititle"') >= 0 &&
    radio.indexOf("badge.classList.toggle('on', !off)") >= 0);
  ok('英译补齐：生成/换一期/开关/状态/徽标',
    lang.indexOf("'✦ AI 生成一期节目': '✦ Generate an episode with AI'") >= 0 &&
    lang.indexOf("'✦ 接通后可生成': '✦ Connect to generate'") >= 0 &&
    lang.indexOf("'✦ 主播现写': '✦ Host writes live'") >= 0 &&
    lang.indexOf("'待接通': 'Not connected'") >= 0 &&
    lang.indexOf("'换一期': 'New episode'") >= 0 &&
    lang.indexOf("'开播自动生成 · 开': 'Auto-generate · on'") >= 0 &&
    lang.indexOf("'开播自动生成 · 关': 'Auto-generate · off'") >= 0);

  /* P0 三项：真实素材扩容 / ‖ 转场呼吸 / 多期回切 + 角度持久 */
  const p0OK = (s) =>
    /function msgLabel\(m\)/.test(s) &&
    /k === 'image'/.test(s) && /k === 'voice'/.test(s) &&
    /XZ\.dailyLog/.test(s) && /XZ\.letterBook/.test(s) &&
    /XZ\.giftsOf/.test(s) && /XZ\.takeoutOf/.test(s) &&
    /slice\(0, 2200\)/.test(s) &&
    /【呼吸记号】/.test(s) && /s\.replace\(\/\[｜\|\]\*‖\[｜\|\]\*\/g, BR \+ '｜'\)/.test(s) &&
    /pauses\.push\(br \? 1 : 0\)/.test(s) &&
    /var BREATH_GAP_MS = 1600/.test(s) &&
    /BREATH_GAP_MS/.test(s) &&
    /var AI_MAX_EP = 3/.test(s) &&
    /function setAIShowCur/.test(s) &&
    /aiAngle: saved\.aiAngle/.test(s) &&
    /state\.listPauses = state\.list\.map/.test(s) &&
    s.indexOf('id="rdAiNav"') >= 0 && s.indexOf('id="rdAiPrev"') >= 0 && s.indexOf('id="rdAiNext"') >= 0;
  ok('P0：非文本/留言/信/礼物/外卖素材 + ‖ 呼吸点 + 3 期回切 + 角度持久', p0OK(radio));
  ok('反向对照：复刻旧薄料+无呼吸+单期缓存实现，P0 判据必须抓出', !p0OK(
    'function showContext(){var bits=[];bits.push(dataLines(cid).slice(0,6).join(" "));return bits.join("\\n").slice(0,1600)}' +
    'function parseShowLines(s){return s.split(/[｜|]+/)}' +
    'function putAIShow(ch,cid,lines){localStorage.setItem(AI_KEY,JSON.stringify({lines:lines}))}'));
  ok('CSS v511 + 英译补齐：多期回切条与 ‖ 呼吸分隔',
    /v511 · 电台 AI 节目/.test(css) &&
    /\.rd-page \.rd-ainav\[hidden\]\{display:none\}/.test(css) &&
    /\.rd-page \.rd-queue \.rd-qi\.is-breath\{/.test(css) &&
    lang.indexOf("'‹ 上一期': '‹ Previous'") >= 0 &&
    lang.indexOf("'下一期 ›': 'Next ›'") >= 0 &&
    lang.indexOf('[/^这一台今天存了') >= 0);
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
    const S0 = '深夜里灯还亮着｜风从窗缝里溜进来｜这一句写给还没睡的人｜明天的事明天再想｜水杯凉了记得加热的｜夜很长但不难熬｜听一会儿什么也不做都行｜说一句晚安给明天';
    const S1 = '窗外的雨小了一点｜屋檐还在滴水｜今天走过的地方都还在｜把没说完的话留到下一场雨｜伞收在门口慢慢晾着｜雨声替你盖住心事';
    const stubChat = (reply) => ev(`(function(){
      window.__aiCalls=0; window.__aiMsgs=null;
      XZ.MiniMax.chatUsable=function(){return true;};
      XZ.MiniMax.usable=function(){return true;};
      XZ.MiniMax.chat=function(msgs,opts){ window.__aiCalls++; window.__aiMsgs=msgs; return Promise.resolve(${JSON.stringify(reply)}); };
      XZ.MiniMax.why=function(e){ return (e&&e.message)||'没接通'; };
      return 1;
    })()`);
    const enterRadio = async () => {
      await ev(`XZ.go('home'); XZ.go('radio'); 1`); await sleep(320); await clearOverlays();
    };
    const waitNotBusy = async () => waitFor(`document.querySelector('#rdAiGen') && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    const tok = 'rai' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    if (!await waitFor(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) {
      throw new Error('聊天页没起来');
    }
    await sleep(350);
    await clearOverlays();

    console.log('\n[1] 运行期：未接通态');
    await enterRadio();
    ok('三控件都在节目单区、开播自动生成默认关', await ev(`(function(){
      var box=document.querySelector('#rdAiBox');
      var g=document.querySelector('#rdAiGen'), r=document.querySelector('#rdAiRedo'), a=document.querySelector('#rdAiAuto');
      return !!box && box.querySelector('#rdAiGen')===g && box.querySelector('#rdAiRedo')===r &&
        !!a && a.textContent.indexOf('关')>=0 && a.getAttribute('aria-pressed')==='false';
    })()`));
    ok('未接通时生成按钮禁用 + 提示去配 API Key', await ev(`(function(){
      var g=document.querySelector('#rdAiGen');
      return g.disabled===true && document.querySelector('#rdAiHint').textContent.indexOf('API Key')>=0;
    })()`));
    /* v509 视觉：AI 卡有玻璃承托、按钮不再纯灰也不再 opacity:.5、徽标待接通 */
    const visualProbe = `(function(){
      var box=document.querySelector('.rd-listcard'), g=document.querySelector('#rdAiGen'), b=document.querySelector('#rdAiBadge');
      var bs=getComputedStyle(box), gs=getComputedStyle(g);
      function lum(c){var m=(c||'').match(/[\\d.]+/g);if(!m||m.length<3)return -1;return (+m[0])*0.299+(+m[1])*0.587+(+m[2])*0.114;}
      return JSON.stringify({
        cardBg:bs.backgroundColor, cardRadius:bs.borderRadius, inCard:!!document.querySelector('#rdAiBox').closest('.rd-listcard'),
        btnBg:gs.backgroundColor, btnFg:gs.color, btnOpacity:gs.opacity, btnH:g.getBoundingClientRect().height,
        badge:b.textContent, badgeOn:b.classList.contains('on'),
        contrast:Math.abs(lum(gs.backgroundColor)-lum(gs.color))
      });
    })()`;
    const vOff = JSON.parse(await ev(visualProbe));
    /* v551（2026-12-27 重排）：主播现写不再是单独一张卡，收进「今日节目单」卡头下——玻璃承托量外面那张卡 */
    ok('视觉：主播现写收在节目单卡里（20px 圆角 + 非透底），按钮不灰掉（opacity=1、非 #f4f4f5、≥44px）',
      vOff.inCard && vOff.cardBg !== 'rgba(0, 0, 0, 0)' && vOff.cardRadius === '20px' &&
      vOff.btnOpacity === '1' && vOff.btnBg !== 'rgb(244, 244, 245)' && vOff.btnH >= 44 &&
      vOff.badge === '待接通' && !vOff.badgeOn, JSON.stringify(vOff));
    /* 反向对照：注入旧纯灰 + opacity:.5 规则，视觉判据必须抓出 */
    await ev(`(function(){var s=document.createElement('style');s.id='__oldAiStyle';s.textContent=
      '.rd-listcard{background:transparent!important;border:0!important}' +
      '.rd-page .rd-airow #rdAiGen{background:var(--tint)!important;opacity:.5!important}';
      document.head.appendChild(s);return 1})()`);
    const vRev = JSON.parse(await ev(visualProbe));
    ok('反向对照：复刻旧纯灰按钮 + 透明无卡，视觉判据抓住',
      !(vRev.cardBg !== 'rgba(0, 0, 0, 0)' && vRev.btnOpacity === '1' && vRev.btnBg !== 'rgb(244, 244, 245)'),
      JSON.stringify({ cardBg: vRev.cardBg, btnBg: vRev.btnBg, btnOpacity: vRev.btnOpacity }));
    await ev(`(function(){var s=document.getElementById('__oldAiStyle');if(s)s.remove();return 1})()`);

    console.log('\n[2] 运行期：生成 / 缓存 / 换一期');
    /* 预置真实账本：文字 + 非文本消息 + 今日留言 + 信 + 礼物 + 外卖，量「AI 是否真的吃进具体素材」 */
    await ev(`(function(){
      var cid=XZ.contactId(), now=Date.now();
      XZ.data.chats=XZ.data.chats||{};
      XZ.data.chats[cid]=XZ.data.chats[cid]||{};
      XZ.data.chats[cid].msgs=[
        {from:'me',text:'今天把阳台那盆薄荷搬进屋了，叶子被风吹得歪歪的',t:now-60000,kind:'text'},
        {from:'ta',text:'我下午路过那家店，看见你上次提的玻璃杯还在货架上',t:now-30000,kind:'text'},
        {from:'me',text:'刚拍了张窗台上的雪，白得晃眼',t:now-20000,kind:'image',imgKind:'image'},
        {from:'ta',text:'',t:now-10000,kind:'voice',dur:7},
        {from:'me',text:'',t:now-5000,kind:'ordinal'}
      ];
      XZ.data.dailyLogByCid=XZ.data.dailyLogByCid||{};
      XZ.data.dailyLogByCid[cid]=[{d:new Date().toDateString(),text:'',mine:'今日留言里写过想喝热可可',ta:'我也想'}];
      XZ.data.letters=[{cid:cid,from:'ta',text:'今天路过那家旧书店，替你留了张明信片\\n第二行',t:now-90000}];
      XZ.data.gifts=XZ.data.gifts||{};
      XZ.data.gifts[cid]=[{id:'gf1',name:'玻璃风铃',side:'out'}];
      XZ.data.takeout=XZ.data.takeout||{};
      XZ.data.takeout[cid]=[{shop:'巷口面馆',items:[{name:'热汤面'}],by:'ta',placedAt:now-120000}];
      return 1;
    })()`);
    await stubChat(S0);
    await ev(`document.dispatchEvent(new Event('xz:data'));1`); await sleep(80);
    ok('接通后生成按钮可用、提示改写', await ev(`(function(){
      var g=document.querySelector('#rdAiGen');
      return g.disabled===false && document.querySelector('#rdAiHint').textContent.indexOf('现写一期')>=0;
    })()`));
    const vOn = JSON.parse(await ev(visualProbe));
    ok('视觉：接通后墨黑主角按钮（深底浅字对比≥80、徽标亮起「可现写」）',
      vOn.btnBg !== 'rgb(244, 244, 245)' && vOn.contrast >= 80 &&
      vOn.badge === '可现写' && vOn.badgeOn, JSON.stringify(vOn));

    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`window.__aiCalls===1 && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('生成没回来');
    await sleep(120);
    const gen = await ev(`(function(){
      var qi=[].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).map(function(n){return n.textContent;});
      var cache=JSON.parse(localStorage.getItem('xuzika-radio-ai-v1')||'{}');
      var slot=Object.keys(cache)[0];
      return { n:qi.length, first:qi[0], hasFirst:qi.indexOf('深夜里灯还亮着')>=0,
               calls:window.__aiCalls, cacheN:slot?cache[slot].lines.length:0,
               sys:(window.__aiMsgs[0].content||'').indexOf('全角竖线')>=0 };
    })()`);
    ok('点生成→chat 调用 1 次、节目单换成 AI 的 8 句', gen.calls === 1 && gen.hasFirst && gen.n === 8, JSON.stringify(gen));
    ok('节目单缓存落地（当天该台一份、8 句）', gen.cacheN === 8, JSON.stringify(gen));
    ok('系统提示词带全角竖线分隔要求', gen.sys === true);
    const u1 = await ev(`window.__aiMsgs[1].content`);
    ok('智能化：真实聊天原话（具体物件/动作）+ 切入角度进提示词，不再是统计句',
      u1.indexOf('薄荷') >= 0 && u1.indexOf('玻璃杯') >= 0 &&
      u1.indexOf('【最近聊过的原话') >= 0 && u1.indexOf('【本期切入角度】') >= 0 &&
      u1.indexOf('已经说了') < 0, u1.slice(0, 120));
    ok('P0 素材：图片/语音/字卡 + 今日留言 + 信 + 礼物 + 外卖都进提示词',
      u1.indexOf('[发了一张图片] 刚拍了张窗台上的雪') >= 0 &&
      u1.indexOf('[发了一条语音，7 秒]') >= 0 &&
      u1.indexOf('[发了字卡]') >= 0 &&
      u1.indexOf('热可可') >= 0 &&
      u1.indexOf('旧书店') >= 0 &&
      u1.indexOf('玻璃风铃') >= 0 &&
      u1.indexOf('巷口面馆') >= 0 && u1.indexOf('热汤面') >= 0,
      u1.slice(-220));

    await ev(`document.querySelector('#rdAiRedo').click();1`);
    if (!await waitFor(`window.__aiCalls===2`, 8000)) throw new Error('换一期没调 chat');
    await sleep(100);
    ok('换一期→重新调接口（第 2 次）', await ev(`window.__aiCalls===2`));
    const u2 = await ev(`window.__aiMsgs[1].content`);
    const a1 = (u1.match(/【本期切入角度】([^\n]+)/) || [])[1];
    const a2 = (u2.match(/【本期切入角度】([^\n]+)/) || [])[1];
    ok('换一期→切入角度轮换 + 附上一期开场避重',
      !!a1 && !!a2 && a1 !== a2 &&
      u2.indexOf('【上一期已经说过，这次别重复开场和意象】') >= 0 &&
      u2.indexOf('深夜里灯还亮着') >= 0, a1 + ' → ' + a2);
    /* 反向对照：抽掉全部真实账本后，提示词里不再出现那些具体细节 */
    await ev(`(function(){var cid=XZ.contactId();
      XZ.data.chats[cid].msgs=[];
      XZ.data.dailyLogByCid[cid]=[];
      XZ.data.letters=[];
      XZ.data.gifts[cid]=[];
      XZ.data.takeout[cid]=[];
      return 1})()`);
    await ev(`document.querySelector('#rdAiRedo').click();1`);
    if (!await waitFor(`window.__aiCalls===3`, 8000)) throw new Error('反向对照换一期没调 chat');
    const u3 = await ev(`window.__aiMsgs[1].content`);
    ok('反向对照：清空全部真实账本后，提示词不再带那些具体细节',
      ['薄荷','玻璃杯','窗台上的雪','热可可','旧书店','玻璃风铃','巷口面馆','热汤面']
        .every(function (w) { return u3.indexOf(w) < 0; }));

    console.log('\n[3] 运行期：当天缓存不重调 + 三种分隔符');
    await stubChat(S1);  // 重置计数，回电台不该调（缓存命中）
    await enterRadio();
    ok('回电台→当天缓存命中、不重调接口', await ev(`window.__aiCalls===0 && document.querySelector('#rdAiRedo').hidden===false`));
    await ev(`document.querySelector('#rdAiGen').click();1`); await sleep(150);
    const cached = await ev(`(function(){
      return JSON.stringify({calls:window.__aiCalls, qs:document.querySelectorAll('#rdQueue .rd-qt').length,
        hint:document.querySelector('#rdAiHint').textContent.slice(0,40)});
    })()`);
    ok('已有缓存时点生成→只载入不重调', await ev(`window.__aiCalls===0`) === true && await ev(`document.querySelectorAll('#rdQueue .rd-qt').length>0`) === true, cached);

    // 换行分隔（chatTextOf 压换行前 stub 直给，验证解析分支）
    await ev(`localStorage.removeItem('xuzika-radio-ai-v1');1`);
    await stubChat('第一句足够长的一行字\n第二句足够长的一行字\n第三句足够长的一行字\n第四句足够长的一行字');
    await enterRadio();
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`window.__aiCalls===1 && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('换行用例没回来');
    await sleep(100);
    ok('换行分隔也能切成 4 句', await ev(`document.querySelectorAll('#rdQueue .rd-qt').length===4`));

    // 句末标点兜底
    await ev(`localStorage.removeItem('xuzika-radio-ai-v1');1`);
    await stubChat('第一句足够长了。第二句足够长了。第三句足够长了。第四句足够长了。');
    await enterRadio();
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`window.__aiCalls===1 && document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('标点用例没回来');
    await sleep(100);
    ok('无分隔符时用中文句号兜底切成 4 句', await ev(`document.querySelectorAll('#rdQueue .rd-qt').length===4`));

    console.log('\n[3b] 运行期：‖ 转场呼吸 / 3 期回切 / 角度跨会话持久（含反向对照）');
    await ev(`localStorage.removeItem('xuzika-radio-ai-v1');localStorage.removeItem('xuzika-radio-v1');1`);
    const SB = '开场第一句写给你听｜主段一句提到窗台上的雪‖转场这句轻轻挪开｜收尾这一句留给你';
    await stubChat(SB);
    await enterRadio();
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`window.__aiCalls===1`, 8000)) throw new Error('呼吸用例没回来');
    await sleep(120);
    const br = await ev(`(function(){
      var slot=Object.keys(JSON.parse(localStorage.getItem('xuzika-radio-ai-v1')||'{}'))[0];
      var ep=JSON.parse(localStorage.getItem('xuzika-radio-ai-v1'))[slot];
      var qi=[].slice.call(document.querySelectorAll('#rdQueue .rd-qi'));
      var qs=[].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).map(function(n){return n.textContent;});
      return JSON.stringify({pauses:ep.pauses, n:qs.length, anyBar:qs.join('').indexOf('‖')>=0,
        breath:qi.filter(function(n){return n.classList.contains('is-breath');}).map(function(n){return n.getAttribute('data-qi');})});
    })()`);
    const brO = JSON.parse(br);
    ok('‖ 呼吸点：替代该处 ｜，主段末句与转场句仍各成一句、呼吸落在主段末句',
      JSON.stringify(brO.pauses) === '[0,1,0,0]' && brO.n === 4 && !brO.anyBar &&
      JSON.stringify(brO.breath) === '["1"]', br);

    // 反向对照：无 ‖ 的回复不带呼吸点
    await stubChat(S1);
    await ev(`document.querySelector('#rdAiRedo').click();1`);
    if (!await waitFor(`window.__aiCalls===1`, 8000)) throw new Error('无呼吸对照没回来');
    await sleep(120);
    const noBr = await ev(`(function(){
      var slot=Object.keys(JSON.parse(localStorage.getItem('xuzika-radio-ai-v1')||'{}'))[0];
      var ep=JSON.parse(localStorage.getItem('xuzika-radio-ai-v1'))[slot];
      var cur=ep.list[ep.cur];
      return JSON.stringify({pauses:cur.pauses, breath:document.querySelectorAll('#rdQueue .rd-qi.is-breath').length,
        page:document.querySelector('#rdAiPage').textContent, navHidden:document.querySelector('#rdAiNav').hidden});
    })()`);
    const nbO = JSON.parse(noBr);
    ok('反向对照：不带 ‖ 的回复无呼吸点、多期导航显形',
      (nbO.pauses || []).every(function (x) { return x === 0; }) && nbO.breath === 0 &&
      nbO.page === '第 2 / 2 期' && nbO.navHidden === false, noBr);

    // 再换两期共 4 次 → 缓存封顶 3 期，回切不重调接口
    await stubChat(S0);
    await ev(`document.querySelector('#rdAiRedo').click();1`);
    if (!await waitFor(`window.__aiCalls===1`, 8000)) throw new Error('第3期没回来');
    await stubChat(S1);
    await ev(`document.querySelector('#rdAiRedo').click();1`);
    if (!await waitFor(`window.__aiCalls===1`, 8000)) throw new Error('第4期没回来');
    await sleep(120);
    const ep3 = await ev(`(function(){
      var slot=Object.keys(JSON.parse(localStorage.getItem('xuzika-radio-ai-v1')||'{}'))[0];
      var ep=JSON.parse(localStorage.getItem('xuzika-radio-ai-v1'))[slot];
      return JSON.stringify({len:ep.list.length, page:document.querySelector('#rdAiPage').textContent,
        prevDis:document.querySelector('#rdAiPrev').disabled, nextDis:document.querySelector('#rdAiNext').disabled});
    })()`);
    const e3 = JSON.parse(ep3);
    ok('换一期留最近 3 期、最新期翻到底时「下一期」禁用',
      e3.len === 3 && e3.page === '第 3 / 3 期' && e3.prevDis === false && e3.nextDis === true, ep3);

    await stubChat('未该被调用'); // 重置计数：回切不该触网
    await ev(`document.querySelector('#rdAiPrev').click();1`); await sleep(120);
    const back1 = await ev(`(function(){
      return JSON.stringify({calls:window.__aiCalls, page:document.querySelector('#rdAiPage').textContent,
        first:document.querySelector('#rdQueue .rd-qt').textContent});
    })()`);
    const b1 = JSON.parse(back1);
    ok('点「上一期」→切回第 2 期内容、不重调接口',
      b1.calls === 0 && b1.page === '第 2 / 3 期' && b1.first === '深夜里灯还亮着', back1);
    await ev(`document.querySelector('#rdAiPrev').click();1`); await sleep(120);
    ok('翻到第 1 / 3 期后「上一期」禁用', await ev(`(function(){
      return document.querySelector('#rdAiPrev').disabled===true && document.querySelector('#rdAiPage').textContent==='第 1 / 3 期';
    })()`));
    await ev(`document.querySelector('#rdAiNext').click();1`); await sleep(120);
    ok('点「下一期」→回到第 2 / 3 期', await ev(`document.querySelector('#rdAiPage').textContent==='第 2 / 3 期'`));

    const angBefore = await ev(`JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}').aiAngle`);
    await enterRadio();
    await ev(`document.querySelector('#rdAiRedo').click();1`);
    if (!await waitFor(`window.__aiCalls===1`, 8000)) throw new Error('角度持久换一期没回来');
    await sleep(100);
    const angAfter = await ev(`JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}').aiAngle`);
    ok('角度跨会话持久：退出重进电台后换一期仍在上次角度 +1',
      typeof angBefore === 'number' && angBefore >= 3 && angAfter === angBefore + 1,
      JSON.stringify({ before: angBefore, after: angAfter }));

    console.log('\n[4] 运行期：坏回复 / 群聊 / 取消 / 开关（含反向对照）');
    // 反向对照：坏回复（<3 句）不该被当成节目单，也不该缓存
    await ev(`localStorage.removeItem('xuzika-radio-ai-v1');1`);
    const before = await ev(`document.querySelector('#rdQueue').innerHTML`);
    await stubChat('只有一句。');
    await enterRadio();
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0`, 8000)) throw new Error('坏回复用例没回来');
    await sleep(100);
    ok('反向对照：坏回复→不切换节目单、不缓存、报错提示',
      await ev(`(function(){
        return document.querySelector('#rdQueue').innerHTML===${JSON.stringify(before)} &&
          !localStorage.getItem('xuzika-radio-ai-v1') &&
          document.querySelector('#rdAiHint').classList.contains('is-err') &&
          document.querySelector('#rdAiHint').textContent.indexOf('没生成出来')>=0;
      })()`));

    // 群聊：重进电台清掉坏回复留下的 aiErr，再 stub XZ.isGroup→true 派 xz:data 刷新按钮
    await enterRadio();
    await ev(`(function(){
      XZ.isGroup=function(){return true;};
      document.dispatchEvent(new Event('xz:data'));
      return 1;
    })()`); await sleep(80);
    const grpState = await ev(`(function(){
      var g=document.querySelector('#rdAiGen'), a=document.querySelector('#rdAiAuto');
      return JSON.stringify({gd:g.disabled, ad:a.disabled, hint:document.querySelector('#rdAiHint').textContent.slice(0,40), isGroup:XZ.isGroup&&XZ.isGroup('c0')});
    })()`);
    ok('群聊→生成/开关都禁用 + 提示回单聊', await ev(`(function(){
      var g=document.querySelector('#rdAiGen'), a=document.querySelector('#rdAiAuto');
      return g.disabled===true && a.disabled===true &&
        document.querySelector('#rdAiHint').textContent.indexOf('回单聊')>=0;
    })()`) === true, grpState);
    await ev(`(function(){ XZ.isGroup=function(){return false;}; document.dispatchEvent(new Event('xz:data')); return 1; })()`); await sleep(80);

    // 取消：chat 永不 resolve，生成中点一下取消
    await ev(`(function(){
      XZ.MiniMax.chat=function(){ return new Promise(function(){}); };
      document.dispatchEvent(new Event('xz:data'));
      return 1;
    })()`);
    await ev(`document.querySelector('#rdAiGen').click();1`); await sleep(120);
    const busy = await ev(`document.querySelector('#rdAiGen').textContent.indexOf('生成中')>=0`);
    await ev(`document.querySelector('#rdAiGen').click();1`); await sleep(120);
    ok('生成中点一下→取消、状态复位（不缓存）', busy && await ev(`(function(){
      return document.querySelector('#rdAiGen').textContent.indexOf('生成中')<0 &&
        document.querySelector('#rdAiGen').disabled===false;
    })()`));

    // 开关写盘
    await stubChat(S0);
    await ev(`document.dispatchEvent(new Event('xz:data'));1`); await sleep(60);
    await ev(`document.querySelector('#rdAiAuto').click();1`); await sleep(80);
    ok('开播自动生成点开→写盘 aiAuto=true、按钮开', await ev(`(function(){
      var s=JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}');
      return s.aiAuto===true && document.querySelector('#rdAiAuto').textContent.indexOf('开')>=0 &&
        document.querySelector('#rdAiAuto').getAttribute('aria-pressed')==='true';
    })()`));
    await ev(`document.querySelector('#rdAiAuto').click();1`); await sleep(80);
    ok('再点关→写盘 aiAuto=false', await ev(`JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}').aiAuto===false`));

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
