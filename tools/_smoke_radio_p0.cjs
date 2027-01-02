/* 电台 P0 冒烟量具（源码静态 + 无头 Chrome，带反向对照）
   P0-1 听感：朗读时声景闪避 / 念完缓回 / 睡眠最后 30 秒晚安＋渐隐 / 生成中不硬切
   P0-2 闭环：本期收尾一问「回进聊天」→ 主聊天落一问一答 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8878;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-radiop0-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (detail !== undefined ? '  → ' + detail : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

const radio = fs.readFileSync(path.join(ROOT, 'js/view-radio.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
const lang = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

const SHOW_REPLY = '今晚灯还亮着，窗外的风把树枝吹得很轻。｜我记得你窗台上那只玻璃杯，路过时总多看一眼。｜‖｜先不急着说这天过得怎么样，坐一会儿就好。｜上次那只杯子后来买了吗？';
const REACT_REPLY = '买了就好，放在窗台上，天黑时刚好接住一点光。';
const GOODNIGHT = '今天就陪你听到这儿，把灯留一盏，晚安。';

(function staticChecks() {
  console.log('[0] 静态：听感 / 睡眠 / 待切入 / 回进聊天 / CSS v513 / 英译（含反向对照）');
  const duckOK = s =>
    /var BED_DUCK = 0\.35/.test(s) &&
    /var BED_DUCK_BACK_MS = 400/.test(s) &&
    /function bedGain\(\)/.test(s) &&
    s.indexOf('bedTarget() * (state.bedDuck ? BED_DUCK : 1)') >= 0 &&
    /function setBedDuck\(on\)/.test(s) &&
    s.indexOf('setBedDuck(!!vr.ok);') >= 0 &&
    s.indexOf('XZ.native.radioBedLevel({ level: bedGain() })') >= 0 &&
    s.indexOf("}, BED_DUCK_BACK_MS);") >= 0;
  ok('P0-1a：声景闪避（朗读压至 35% / 念完 400ms 缓回 / 原生同步）', duckOK(radio));
  ok('反向对照：退回去掉 bedGain 闪避的旧实现，判据抓出', !duckOK(
    radio.replace(/function bedGain\(\)[\s\S]*?\n      \}/, 'function bedGain() { return bedTarget(); }')
      .replace('setBedDuck(!!vr.ok);', '')));

  const sleepOK = s =>
    /var SLEEP_FADE_MS = 30000/.test(s) &&
    s.indexOf("var GOODNIGHT_LINE = '今天就陪你听到这儿，把灯留一盏，晚安。';") >= 0 &&
    /function sleepGoodnight\(\)/.test(s) &&
    s.indexOf('state.sleepFade = Math.max(0, state.sleepLeft / SLEEP_FADE_MS);') >= 0 &&
    s.indexOf('if (!state.sleepFading) sleepGoodnight();') >= 0 &&
    s.indexOf('state.sleepFade = 1;') >= 0;
  ok('P0-1b：睡眠最后 30 秒主播晚安＋声景渐隐＋到点收播', sleepOK(radio));
  ok('反向对照：旧直接 pause 的睡眠定时，判据抓出', !sleepOK(
    radio.replace(/function sleepGoodnight\(\)[\s\S]*?\n      \}/, '')
      .replace('if (!state.sleepFading) sleepGoodnight();', '')));

  const pendingOK = s =>
    s.indexOf('id="rdAiPending"') >= 0 && s.indexOf('id="rdAiTake"') >= 0 &&
    /function takePending\(\)/.test(s) &&
    s.indexOf('if (state.playing) {') >= 0 &&
    s.indexOf("state.aiPending = { lines: lines") >= 0 &&
    s.indexOf("if (pending) pending.hidden = !state.aiPending || state.aiBusy;") >= 0;
  ok('P0-1c：生成中不硬切 + 「从这一期开始听」待切入提示', pendingOK(radio));
  ok('反向对照：旧生成完直接 applyShow 的硬切实现，判据抓出', !pendingOK(
    radio.replace("state.aiPending = { lines: lines", "applyShow(lines, Date.now(), parsed.pauses, angle); // old")));

  const chatOK = s =>
    s.indexOf('id="rdLineAsk"') >= 0 &&
    /function closingQuestion\(\)/.test(s) &&
    s.indexOf('paintAskBtn();') >= 0 &&
    s.indexOf("state.reactKind = 'chat';") >= 0 &&
    s.indexOf("hostReact(line, v, kind);") >= 0 &&
    s.indexOf("if (kind === 'chat' && XZ.push)") >= 0 &&
    s.indexOf("XZ.push('ta', q, { kind: 'text', src: 'radio' }, cid);") >= 0 &&
    s.indexOf("XZ.push('me', userText.slice(0, 200), { kind: 'text', src: 'radio' }, cid);") >= 0 &&
    s.indexOf("XZ.push('ta', r, { kind: 'text', src: 'radio' }, cid);") >= 0;
  ok('P0-2：收尾一问「回进聊天」一问一答落主聊天（同时保留电台侧记录）', chatOK(radio));
  ok('反向对照：旧只落电台 CHAT_KEY 的回一句，判据抓出', !chatOK(
    radio.replace("if (kind === 'chat' && XZ.push) {", 'if (false) {')
      .replace("XZ.push('ta', q, { kind: 'text', src: 'radio' }, cid);", '')));

  ok('CSS v513：待切入条 / 回进聊天按钮 / 隐藏防御',
    /v513 · 电台听感与聊天闭环/.test(css) &&
    /\.rd-page \.rd-aipending\[hidden\]\{display:none!important\}/.test(css) &&
    /body\[data-view="radio"\] \.rd-acts \.rd-act\[hidden\]\{display:none!important\}/.test(css));
  ok('英译补齐：回进聊天 / 待切入 / 晚安 / 回进聊天 toast',
    lang.indexOf("'回进聊天': 'Reply in chat'") >= 0 &&
    lang.indexOf("'从这一期开始听': 'Play this episode'") >= 0 &&
    lang.indexOf("'今天就陪你听到这儿，把灯留一盏，晚安。'") >= 0 &&
    lang.indexOf('[/^已回进和「(.+)」的聊天。$/,') >= 0);
  ok('cleanup 清干净：duckTimer / aiPending / sleepFade',
    /return function cleanup\(\)[\s\S]{0,900}state\.duckTimer[\s\S]{0,200}state\.aiPending = null[\s\S]{0,120}state\.sleepFade = 1/.test(radio));
})();

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ct = path.extname(fp) === '.html' ? 'text/html' : path.extname(fp) === '.js' ? 'text/javascript' : path.extname(fp) === '.css' ? 'text/css' : 'application/octet-stream';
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
    const getJSON = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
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
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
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
      while (Date.now() < end) { if (await ev(expr).catch(() => false)) return true; await sleep(100); }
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
    const enterRadio = async () => {
      await ev(`XZ.go('home'); XZ.go('radio'); 1`); await sleep(320); await clearOverlays();
    };
    const stubAudio = () => ev(`(function(){
      window.__p0Levels=[]; window.__p0Speaks=[]; window.__p0Done=null;
      XZ.native = XZ.native || {};
      XZ.native.radioBedStart=function(o){window.__p0Levels.push({op:'start',level:o.level});return true;};
      XZ.native.radioBedLevel=function(o){window.__p0Levels.push({op:'level',level:o.level});return true;};
      XZ.native.radioBedStop=function(){window.__p0Levels.push({op:'stop'});return true;};
      XZ.MiniMax.usable=function(){return true;};
      XZ.MiniMax.voiceFor=function(){return 'voice_stub';};
      XZ.MiniMax.chatUsable=function(){return true;};
      XZ.MiniMax.why=function(){return '';};
      XZ.MiniMax.speak=function(cid,text,done){window.__p0Speaks.push(text);window.__p0Done=done||null;};
      XZ.MiniMax.stop=function(){};
      document.dispatchEvent(new Event('xz:data'));
      return 1;
    })()`);
    const stubChat = (showReply, reactReply) => ev(`(function(){
      window.__p0Show=0; window.__p0React=0; window.__p0Msgs=[];
      XZ.MiniMax.chat=function(msgs,opts){
        window.__p0Msgs.push(msgs);
        var isReact=String(msgs[0].content).indexOf('此刻你在电台里正念着一句')>=0;
        if(isReact) window.__p0React++; else window.__p0Show++;
        return Promise.resolve(isReact ? ${JSON.stringify(reactReply)} : ${JSON.stringify(showReply)});
      };
      return 1;
    })()`);

    const tok = 'p0' + Date.now();
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_ms=' + tok + '#/home' });
    if (!await waitFor(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) {
      throw new Error('聊天页没起来');
    }
    await sleep(350); await clearOverlays();

    console.log('\n[1] 运行期：朗读声景闪避与念完缓回');
    await enterRadio();
    await stubAudio();
    await ev(`(function(){var v=document.querySelector('#rdVoice');if(v.getAttribute('aria-pressed')!=='true')v.click();return 1})()`);
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(300);
    const duck1 = await ev(`JSON.stringify({levels:window.__p0Levels, speaks:window.__p0Speaks.length})`);
    const d1 = JSON.parse(duck1);
    const startLv = d1.levels.filter(x => x.op === 'start').map(x => x.level)[0] || 0;
    const ducked = d1.levels.filter(x => typeof x.level === 'number' && x.level > 0).map(x => x.level);
    ok('朗读时声景压至约 35% 且真调了 TA 音色朗读',
      d1.speaks >= 1 && startLv > 0 && ducked.some(v => Math.abs(v / startLv - 0.35) < 0.03), duck1);
    await ev(`window.__p0Done && window.__p0Done();1`); await sleep(470);
    const back = await ev(`JSON.stringify(window.__p0Levels.slice(-3))`);
    ok('念完 400ms 后声景缓回原音量', JSON.parse(back).some(x => x.level && Math.abs(x.level / startLv - 1) < 0.03), back);
    await sleep(300);
    const nextDuck = await ev(`JSON.stringify(window.__p0Levels.slice(-3))`);
    ok('下一句开始重新闪避（不一直低着）', JSON.parse(nextDuck).some(x => x.level && Math.abs(x.level / startLv - 0.35) < 0.03), nextDuck);
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(120);

    console.log('\n[2] 运行期：睡眠最后 30 秒主播晚安＋声景渐隐');
    /* 先离一次让 cleanup 落盘，再改存档并整页重载（cleanup 不会再覆写测试初值） */
    await enterRadio();
    await ev(`(function(){
      var s=JSON.parse(localStorage.getItem('xuzika-radio-v1')||'{}');
      s.sleepMin=15; s.sleepLeft=2000; localStorage.setItem('xuzika-radio-v1',JSON.stringify(s));
      return 1;
    })()`);
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_ms=' + tok + 'b#/home' });
    if (!await waitFor(`location.search.indexOf(${JSON.stringify(tok + 'b')}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) throw new Error('重载首页没起来');
    await sleep(300); await clearOverlays();
    await enterRadio();
    await stubAudio();
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(550);
    const fade = await ev(`JSON.stringify({line:document.querySelector('#rdLine').textContent,
      speaks:window.__p0Speaks, levels:window.__p0Levels.slice(-4), sleep:document.querySelector('#rdSleep .rd-tool-s').textContent})`);
    const f = JSON.parse(fade);
    ok('最后 30 秒：主播念晚安句、屏幕换成晚安、声景渐隐',
      f.speaks.indexOf(GOODNIGHT) >= 0 && f.line === GOODNIGHT &&
      f.levels.some(x => x.level > 0 && x.level < startLv * 0.2), fade);
    if (!await waitFor(`document.querySelector('#rdState').getAttribute('data-on')==='0'`, 5000)) throw new Error('睡眠到点没停播');
    ok('睡眠到点自动停播且定时归零',
      await ev(`document.querySelector('#rdSleep').getAttribute('aria-pressed')==='false' && document.querySelector('#rdState').getAttribute('data-on')==='0'`));

    console.log('\n[3] 运行期：生成中不硬切 + 「从这一期开始听」');
    await enterRadio();
    await stubAudio();
    await stubChat(SHOW_REPLY, REACT_REPLY);
    const beforeLine = await ev(`document.querySelector('#rdLine').textContent`);
    await ev(`document.querySelector('#rdPlay').click();1`); await sleep(200);
    await ev(`document.querySelector('#rdAiGen').click();1`);
    if (!await waitFor(`document.querySelector('#rdAiPending').hidden===false`, 8000)) throw new Error('待切入提示没出现');
    const pend = await ev(`JSON.stringify({line:document.querySelector('#rdLine').textContent,
      pend:document.querySelector('#rdAiPending').hidden, txt:document.querySelector('#rdAiPendingTxt').textContent,
      take:document.querySelector('#rdAiTake').textContent})`);
    ok('生成完正在播：不换当前句，给「从这一期开始听」提示',
      JSON.parse(pend).line === beforeLine && JSON.parse(pend).pend === false &&
      JSON.parse(pend).take === '从这一期开始听', pend);
    await ev(`document.querySelector('#rdAiTake').click();1`); await sleep(200);
    ok('点「从这一期开始听」→ 切到 AI 首句、提示收起',
      await ev(`document.querySelector('#rdLine').textContent.indexOf('今晚灯还亮着')>=0 && document.querySelector('#rdAiPending').hidden===true`));

    console.log('\n[4] 运行期：收尾一问「回进聊天」（含反向对照）');
    ok('反向对照：当前句不是收尾一问时，「回进聊天」隐藏',
      await ev(`document.querySelector('#rdLineAsk').hidden===true`));
    const lastQi = await ev(`document.querySelectorAll('#rdQueue .rd-qi').length-1`);
    await ev(`document.querySelectorAll('#rdQueue .rd-qi')[${lastQi}].click();1`); await sleep(150);
    const q = await ev(`document.querySelector('#rdLine').textContent`);
    ok('跳到本期收尾一问 → 「回进聊天」出现',
      await ev(`document.querySelector('#rdLineAsk').hidden===false`) && /[？?]\s*$/.test(q), q);
    const chatBefore = await ev(`(function(){var cid=XZ.contactId();return (XZ.data.chats[cid].msgs||[]).length})()`);
    await ev(`document.querySelector('#rdLineAsk').click();1`); await sleep(100);
    const qPush = await ev(`(function(){var cid=XZ.contactId(),ms=XZ.data.chats[cid].msgs;
      var m=ms[ms.length-1];return JSON.stringify({n:ms.length,from:m.from,src:m.src,text:m.text,bar:!document.querySelector('#rdReplyBar').hidden});})()`);
    const qp = JSON.parse(qPush);
    ok('点「回进聊天」：这一问以 TA 名义落主聊天、回复条打开',
      qp.n === chatBefore + 1 && qp.from === 'ta' && qp.src === 'radio' && qp.text === q && qp.bar, qPush);
    await ev(`(function(){document.querySelector('#rdReplyIn').value='买了，就在窗台上';return 1})()`);
    await ev(`document.querySelector('#rdReplyGo').click();1`);
    if (!await waitFor(`window.__p0React>=1`, 8000)) throw new Error('接话没调 chat');
    await sleep(150);
    const ans = await ev(`(function(){var cid=XZ.contactId(),ms=XZ.data.chats[cid].msgs;
      return JSON.stringify({n:ms.length, me:ms[ms.length-2], ta:ms[ms.length-1],
        hostLine:[].slice.call(document.querySelectorAll('#rdQueue .rd-qt')).some(function(x){return x.textContent.indexOf('主播：')>=0;})});})()`);
    const a = JSON.parse(ans);
    ok('回答后「我回的」＋「主播接的」一并落进主聊天，电台侧也留着',
      a.n === chatBefore + 3 && a.me.from === 'me' && a.me.src === 'radio' &&
      a.me.text === '买了，就在窗台上' && a.ta.from === 'ta' && a.ta.src === 'radio' &&
      a.ta.text.indexOf('窗台上') >= 0 && a.hostLine, ans);
    ok('群聊反向对照：群聊时「回进聊天」不产生主聊天消息', await ev(`(function(){
      var cid=XZ.contactId(); XZ.isGroup=function(){return true;};
      var n=(XZ.data.chats[cid].msgs||[]).length;
      document.querySelector('#rdLineAsk').click();
      return (XZ.data.chats[cid].msgs||[]).length===n;
    })()`));

    console.log('\n[5] 收尾');
    await ev(`XZ.go('home');1`); await sleep(250);
    ok('全程零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n合计：' + pass + ' 过 / ' + fail + ' 挂');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('量具异常：', e); process.exit(1); });
