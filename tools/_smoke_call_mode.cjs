/* ===========================================================
   _smoke_call_mode.cjs — 通话页：按钮说人话＋增频/正常聊就地切（2026-12-01）
   跑法：node tools/_smoke_call_mode.cjs（复用 8766 上的本项目 dev server，
        没有就自起一个；CDP，需 Chrome）

   口径（用户：「图上功能有什么作用不明显，比如静音我是关闭自动播放联系人语音的
   功能。现在用户一眼望去都不知道这些按钮有什么用。」＋「而且无法在这个页面切换。
   是通话时增加联系人主动发消息的频率，还是切换为挂机模式，就是正常聊天不会增加
   联系人主动发消息的频率。」）：
     M1. 动作排＝四枚真按钮＋小字；「静音（麦克风）/免提/更多」这些空转按钮退场；
         TA 语音开着写「自动念 TA 的话」，关掉写「已静音 / 不念 TA 的话」。
     M2. 胶囊切档：点一下 chatMode boost→decor，只写**这一位联系人**（顺手开单独账），
         全局不动；文案/点/aria 跟着翻；刷新持久。
     M3. 行为（带反向对照）：decor＋custom 1s/100% 八秒 0 句、记录 0 行；
         点回增频后先给一拍短间隔，12 秒内 ≥1 句并落进记录。
     M4. 视频半屏舞台那枚胶囊与全屏页同一份真值，点哪边两边一起翻。
     M5. 群通话不摆胶囊（增频对群本就空转）；零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callmode-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    if (!(probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0)) throw new Error('not ours');
    console.log('  (复用 8766 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
    console.log('  (自起 8766 dev server)');
  }

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* ---------- 种：主字卡三句 ＋ 杂音全关 ---------- */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '话', category: '主字卡' });
      XZ.addCards(g.id, ['你好呀', '今天吃了吗', '在忙什么']);
      window.__cidA = XZ.contactId();
      window.__cidB = XZ.addContact({ name: '小乙' }).id;
      XZ.setContact(window.__cidA);
      XZ.callSet({ incomingEnable: false, ringMin: 1, ringMax: 1, voiceGreetProb: 0, talkEnable: false,
                   answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0 });
      /* 「TA 主动开口」在 decor 下会接管——整套钉 0，本件只量通话增频那一口 */
      [window.__cidA, window.__cidB].forEach(function (cid) {
        XZ.behaviorOf(cid).rcProb = 0;
        XZ.behaviorOf(cid).asChat = { on: false, pct: 0, minMin: 1, maxMin: 10, minN: 1, maxN: 2, grpPct: 0 };
      });
      window.__asNight = XZ.nightOn; XZ.nightOn = function(){ return false; };
      localStorage.setItem('__cmCids', JSON.stringify({ a: window.__cidA, b: window.__cidB }));
      XZ.save();
      return 1;
    })()`);
    const reseed = () => ev(`(function(){
      var c = JSON.parse(localStorage.getItem('__cmCids') || '{}');
      window.__cidA = c.a || XZ.contactId();
      window.__cidB = c.b || (XZ.data.contacts || []).filter(function(x){return x && x.name === '小乙';})[0].id;
      XZ.data.activeChat = window.__cidA;
      XZ.nightOn = function(){ return false; };
      return 1;
    })()`);

    const openVoice = async () => {
      await ev(`XZ.data.activeChat = window.__cidA; XZ.openCall()`);
      return until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    };
    const hangup = async () => {
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return 1;})()`);
      await until(`!document.querySelector('.call-ov')`, 3000);
    };

    /* ===================== M1. 动作排说人话 ===================== */
    console.log('  -- M1. 四枚真按钮＋小字，假按钮退场 --');
    await ev(`XZ.callSet({ chatMode: 'boost', boostStyle: 'steady' })`);
    ok('语音通话开出', await openVoice());
    ok('动作排＝增频胶囊＋一排四枚', await ev(`(function(){
      var a=document.querySelector('.call-ov .call-acts');
      return getComputedStyle(a).flexDirection==='column' && !!a.querySelector('.call-mode') &&
        a.querySelectorAll('.call-acts-main .call-btn').length===4;
    })()`));
    ok('四枚都带小字说明', await ev(`(function(){
      var ns=document.querySelectorAll('.call-ov .call-acts-main .call-btn');
      var got=[];
      for (var i=0;i<ns.length;i++){ var s=ns[i].querySelector('.cb-sub'); if (!s || !s.textContent) return false; got.push(s.textContent); }
      window.__subs = got;
      return true;
    })()`));
    const subs = await ev(`window.__subs.join('|')`);
    ok('小字把用途写在脸上（自动念 / 换视频 / 收小窗 / 结束这通）',
      subs.indexOf('自动念 TA 的话') >= 0 && subs.indexOf('换成视频') >= 0 &&
      subs.indexOf('收成小窗') >= 0 && subs.indexOf('结束这通') >= 0, subs);
    ok('「静音(麦克风)/免提/更多」这些空转按钮全没了', await ev(`(function(){
      var ov=document.querySelector('.call-ov');
      return !ov.querySelector('[data-act="mute"]') && !ov.querySelector('[data-act="spk"]') &&
        !ov.querySelector('.call-ext') && !ov.querySelector('.call-morebtn');
    })()`));
    ok('TA 语音开着：主标签「TA 语音」、小字「自动念 TA 的话」', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="taudio"]');
      return b.classList.contains('on') && b.getAttribute('aria-pressed')==='true' &&
        b.querySelector('.cb-lb').textContent==='TA 语音' &&
        b.querySelector('.cb-sub').textContent==='自动念 TA 的话';
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="taudio"]').click()`);
    ok('关掉＝「已静音 / 不念 TA 的话」（用户说的那个功能一眼认得出）', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="taudio"]');
      return !b.classList.contains('on') && b.getAttribute('aria-pressed')==='false' &&
        b.querySelector('.cb-lb').textContent==='已静音' &&
        b.querySelector('.cb-sub').textContent==='不念 TA 的话';
    })()`));
    await ev(`document.querySelector('.call-ov [data-act="taudio"]').click()`);   /* 开回来 */
    ok('胶囊亮着、写「高频通话」＋「偶尔主动整卡 · 回复很快」', await ev(`(function(){
      var m=document.querySelector('.call-ov .call-mode');
      return m.classList.contains('is-on') && m.getAttribute('aria-pressed')==='true' &&
        m.querySelector('.cm-t1').textContent==='高频通话' &&
        m.querySelector('.cm-t2').textContent.indexOf('偶尔主动整卡') >= 0 &&
        m.querySelector('.cm-t2').textContent.indexOf('回复很快') >= 0;
    })()`));

    /* ===================== M2. 就地切档：只写这一位 ===================== */
    console.log('  -- M2. 胶囊切档：只写这一位、全局不动、刷新持久 --');
    const before = await ev(`JSON.stringify({ a: XZ.callCfg(window.__cidA).chatMode, g: XZ.callCfg().chatMode, own: XZ.callOwn(window.__cidA) })`);
    ok('切之前：这一位 boost、全局 boost、没有单独账', before === '{"a":"boost","g":"boost","own":false}', before);
    await ev(`document.querySelector('.call-ov .call-mode').click()`);
    const after = await ev(`JSON.stringify({ a: XZ.callCfg(window.__cidA).chatMode, g: XZ.callCfg().chatMode, own: XZ.callOwn(window.__cidA), b: XZ.callCfg(window.__cidB).chatMode })`);
    ok('按一下＝这一位 decor，顺手开单独账；全局与小乙照旧 boost',
      after === '{"a":"decor","g":"boost","own":true,"b":"boost"}', after);
    ok('胶囊翻面：不亮、写「装饰挂机」＋「不增加主动开口频率 · 回复按平时等待」', await ev(`(function(){
      var m=document.querySelector('.call-ov .call-mode');
      return !m.classList.contains('is-on') && m.getAttribute('aria-pressed')==='false' &&
        m.querySelector('.cm-t1').textContent==='装饰挂机' &&
        m.querySelector('.cm-t2').textContent.indexOf('不增加主动开口频率') >= 0 &&
        m.querySelector('.cm-t2').textContent.indexOf('回复按平时等待') >= 0;
    })()`));
    ok('装饰挂机胶囊加长文案在屏内、不裁字（393 宽）', await ev(`(function(){
      var m=document.querySelector('.call-ov .call-mode'), t2=m.querySelector('.cm-t2');
      var r=m.getBoundingClientRect();
      return r.left>=0 && r.right<=window.innerWidth && t2.scrollWidth<=t2.clientWidth+1;
    })()`));
    await hangup();
    await nav();
    await reseed();
    ok('刷新后仍是「装饰挂机」（记在这一位名下）', await ev(`XZ.callCfg(window.__cidA).chatMode==='decor' && XZ.callOwn(window.__cidA)`));

    /* ===================== M3. 行为：decor 真压住增频那一口钟 ===================== */
    console.log('  -- M3. 行为：decor 八秒 0 句；切回说话档三十秒内开口 --');
    /* 反向基线档：custom＋1s/100%，若还在 boost 必会立刻开口 */
    await ev(`XZ.callSet({ boostStyle: 'custom', boostMin: 1, boostMax: 1, boostProb: 100 }, window.__cidA)`);
    await ev(`XZ.callSet({ boostStyle: 'custom', boostMin: 1, boostMax: 1, boostProb: 100 })`);
    ok('带着 decor 开会话', await openVoice());
    await ev(`window.__t2 = Date.now()`);
    await sleep(8000);   /* 真等满 8 秒再看：早退的 until 会把「0 句」测成永远通过 */
    ok('decor：8 秒窗 0 句（正常聊天不加电话增频）', await ev(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      return ms.filter(function(m){return m.from==='ta' && m.t>window.__t2;}).length === 0;
    })()`));
    ok('decor：这一通记录 0 行', await ev(`(function(){
      var r = (XZ.data.calls || [])[XZ.data.calls.length - 1];
      return (r.lines || []).length === 0;
    })()`));
    /* 点回说话档：三态循环 decor→normal（普通档，也说话、只是限字），胶囊先给一拍 15~30 秒的间隔，35 秒内必须开口 */
    await ev(`document.querySelector('.call-ov .call-mode').click()`);
    ok('点回说话档：这一位回到 normal（全局照旧 boost）', await ev(`XZ.callCfg(window.__cidA).chatMode==='normal' && XZ.callCfg().chatMode==='boost'`));
    ok('切回说话档后 35 秒内 ≥1 句（不用等一个完整周期）', await until(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      return ms.filter(function(m){return m.from==='ta' && m.t>window.__t2;}).length >= 1;
    })()`, 36000));
    ok('记录跟着落 ≥1 行', await ev(`(function(){
      var r = (XZ.data.calls || [])[XZ.data.calls.length - 1];
      return (r.lines || []).length >= 1;
    })()`));
    await hangup();

    /* ===================== M4. 视频半屏舞台那枚胶囊 ===================== */
    console.log('  -- M4. 半屏舞台胶囊与全屏页同一份真值 --');
    await ev(`XZ.openCall('video')`);
    ok('视频通话开出', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    ok('收进半屏舞台', await until(`!!document.querySelector('#cxVstage.on')`, 3000));
    ok('舞台上也有胶囊，且亮着（跟这一位的 normal 一致）', await ev(`(function(){
      var m=document.querySelector('#cxVstage .cvs-mode');
      return !!m && m.classList.contains('is-on') && m.querySelector('.cm-t1').textContent==='普通通话';
    })()`));
    ok('半屏舞台不显示说明字：小字与胶囊说明行都收起（不挤压屏幕）', await ev(`(function(){
      var s=document.querySelector('#cxVstage');
      var subs=s.querySelectorAll('.cb-sub');
      if (!subs.length) return false;
      for (var i=0;i<subs.length;i++){ if (getComputedStyle(subs[i]).display!=='none') return false; }
      var t2=s.querySelector('.call-mode .cm-t2');
      return !!t2 && getComputedStyle(t2).display==='none';
    })()`));
    ok('全屏页说明字也收起（只留图标＋名字，节点仍在）', await ev(`(function(){
      var subs=document.querySelectorAll('.call-ov .cb-sub');
      if (subs.length!==5) return false;
      for (var i=0;i<subs.length;i++){
        if (getComputedStyle(subs[i]).display!=='none') return false;
        if (!subs[i].textContent) return false;
      }
      return true;
    })()`));
    await ev(`document.querySelector('#cxVstage .cvs-mode').click()`);
    ok('在舞台上点它：这一位变 boost，全屏页那枚一起翻', await ev(`(function(){
      var a=document.querySelector('.call-ov .call-mode');
      return XZ.callCfg(window.__cidA).chatMode==='boost' && a.classList.contains('is-on') &&
        a.querySelector('.cm-t1').textContent==='高频通话';
    })()`));
    await ev(`document.querySelector('#cxVstage [data-act="end"]').click()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    /* ===================== M4b. 小框也服从切档（2026-12-01 用户实报） =====================
       用户：「通话切换…没有实际应用，联系人一直在发消息频率过高」。
       病根是视频小框那条独立的 miniTalkTick 只按 talkEnable 放行、不看 chatMode——
       切到「正常聊天」反倒比「安静档增频」还密。撤掉后：decor 小框 0 句，boost 小框照常说。 */
    console.log('  -- M4b. 悬浮小框：decor 一句不说、boost 照常说 --');
    await ev(`XZ.callOwnSet(window.__cidA, true)`);
    await ev(`XZ.callSet({ chatMode: 'decor', boostStyle: 'custom', boostMin: 1, boostMax: 1,
                 boostProb: 100, talkEnable: true, talkMin: 1, talkMax: 1 }, window.__cidA)`);
    await ev(`XZ.data.activeChat = window.__cidA; XZ.openCall('video')`);
    ok('视频通话开出（收小框前）', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    await ev(`document.querySelector('.call-ov [data-act="min"]').click()`);
    await until(`!!document.querySelector('#cxVstage.on')`, 3000);
    await ev(`document.querySelector('#cxVstage .cvs-minibtn').click()`);
    ok('收成悬浮小框', await until(`!!document.querySelector('.call-mini') && (XZ.callState()||{}).view === 'mini'`, 3000));
    await ev(`window.__mt0 = Date.now()`);
    await sleep(3000);
    ok('装饰挂机档：小框 3 秒 0 句（talkEnable/talkMin=1 也压住）', await ev(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      return !ms.some(function(m){ return m.from === 'ta' && m.t >= window.__mt0; });
    })()`));
    await ev(`document.querySelector('.call-ov .call-mode').click()`);
    ok('收起态也能用胶囊切回说话档 normal（只写这一位）', await ev(`XZ.callCfg(window.__cidA).chatMode === 'normal'`));
    ok('普通档：小框 35 秒内开口（切档先给一拍 15~30 秒的间隔）', await until(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      return ms.some(function(m){ return m.from === 'ta' && m.t >= window.__mt0; });
    })()`, 36000));
    await ev(`document.querySelector('.call-mini .cm-hang').click()`);
    await until(`!document.querySelector('.call-ov') && !document.querySelector('.call-mini')`, 3000);

    /* ===================== M5. 群通话不摆胶囊 ===================== */
    console.log('  -- M5. 群通话不摆胶囊（增频对群空转） --');
    await ev(`(function(){
      window.__gid = XZ.addContact({ name: '量具群', kind: 'group', members: [{ id: window.__cidA, name: XZ.contactName(window.__cidA) }] }).id;
      XZ.data.activeChat = window.__gid;
      return 1;
    })()`);
    await ev(`XZ.callSet({ chatMode: 'boost' })`);
    await ev(`XZ.openCall('voice', window.__cidA)`);
    ok('群通话开出', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    ok('群通话没有增频胶囊，但四枚按钮照旧', await ev(`(function(){
      var ov=document.querySelector('.call-ov');
      return !ov.querySelector('.call-mode') && ov.querySelectorAll('.call-acts-main .call-btn').length===4;
    })()`));
    await hangup();

    ok('全程零异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' ok / ' + fail + ' FAIL');
    if (server) server.close();
    chrome.kill();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('量具崩了：', e && e.message || e);
    if (errors.length) console.error('页面异常：', errors.slice(0, 5).join('\n'));
    if (server) server.close();
    try { chrome.kill(); } catch (e2) {}
    process.exit(2);
  }
})();
