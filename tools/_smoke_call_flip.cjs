/* ===========================================================
   _smoke_call_flip.cjs — 通话里换档：TA 自己翻「增频 / 正常聊」（2026-12-07）
   跑法：node tools/_smoke_call_flip.cjs（自起 8793 dev server；CDP，需 Chrome）

   口径（用户：「当用户在是这个通话的联系人的聊天里发送消息或者这个联系人
   主动发送消息时，有概率触发联系人切换【通话增频】和【正常聊天】的频率，
   并且发送系统消息到聊天里。这个联系人触发的概率放在通话设置里。用户可以
   自由调整概率或关闭联系人的使用权限。」）：
     F1. 出厂与规整：modeFlipEnable=true / modeFlipProb=2（2026-12-18 下调为小概率）；越界夹回 0~100。
     F2. 反向·没在通话：prob 100 也绝不翻、不落系统消息。
     F3. 反向·权限关：这一位 modeFlipEnable=false，通话里发消息不翻。
     F4. 正向·我发的话：通话里 XZ.push('me') 掷中 → 翻到 decor、
         系统消息（callFlip:true）落在那句后面；只写这一位（全局／小乙不动）。
     F4b. 三档循环：decor → normal、normal → boost（普通/高频/不加频都能换到）。
     F5. 胶囊跟随：翻档事件后通话页胶囊当场翻面（不用手动点）。
     F6. 反向·冷却：翻完 2 分钟内再中也不再翻；刷新（冷却只在内存）后能再翻。
     F7. 正向·TA 的话：通话里 XZ.push('ta') 掷中 → 照样翻＋系统消息（cause:'ta'）。
     F8. 群不参与：callFlipDo(群) 返回 ''。
     F9. 面板：通话设置里有「通话里换档」一段（开关＋几率格，出厂 2），关掉开关全局生效。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8793;
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callflip-' + Date.now());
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
  /* 静态：老档一次性迁移（旧出厂 20/60/70、换档 10 → 新出厂 60/150/50、2） */
  {
    const coreSrc = fs.readFileSync(path.join(rootDir, 'js', 'core.js'), 'utf8');
    ok('老档一次性迁移：boostMin/boostMax/boostProb/modeFlipProb 旧出厂值挪新值',
      /xz-call-freq-20261218/.test(coreSrc) &&
      /Number\(c\.boostMin\) === 20\) \{ c\.boostMin = 60/.test(coreSrc) &&
      /Number\(c\.boostMax\) === 60\) \{ c\.boostMax = 150/.test(coreSrc) &&
      /Number\(c\.boostProb\) === 70\) \{ c\.boostProb = 50/.test(coreSrc) &&
      /Number\(c\.modeFlipProb\) === 10\) \{ c\.modeFlipProb = 2/.test(coreSrc));
    ok('老档二次迁移：60/150/50 → 120/300/35（2026-12-23）',
      /xz-call-freq-20261223/.test(coreSrc) &&
      /Number\(c\.boostMin\) === 60 && Number\(c\.boostMax\) === 150 && Number\(c\.boostProb\) === 50\)/.test(coreSrc) &&
      /c\.boostMin = 120; c\.boostMax = 300; c\.boostProb = 35/.test(coreSrc));
  }
  const server = http.createServer((req, res) => {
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
  await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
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

    /* ---------- F1. 出厂与规整（趁账还没被种子写过） ---------- */
    console.log('  -- F1. 出厂 true/2，越界夹回 --');
    ok('出厂：modeFlipEnable=true、modeFlipProb=2',
      await ev(`JSON.stringify([XZ.callCfg().modeFlipEnable, XZ.callCfg().modeFlipProb])`) === '[true,2]');
    await ev(`XZ.callSet({ modeFlipProb: 150 })`);
    ok('几率越界 150 → 夹回 100', await ev(`XZ.callCfg().modeFlipProb === 100`));
    await ev(`XZ.callSet({ modeFlipProb: 10 })`);
    ok('几率 0 合法（0＝从不翻）', await ev(`XZ.callSet({ modeFlipProb: 0 }) && XZ.callCfg().modeFlipProb === 0`));
    ok('冷却常量 2 分钟', await ev(`XZ.CALL_FLIP_COOL_MS === 120000`));

    /* ---------- 种：主字卡三句 ＋ 杂音全关 ＋ 量具豁免 webdriver 闸 ---------- */
    await ev(`(function(){
      /* 量具豁免（与泡泡 taMaybe 同一条闸）：本件要量真实掷点，把 webdriver 按成 false */
      try { Object.defineProperty(navigator, 'webdriver', { get: function(){ return false; }, configurable: true }); } catch (e) {}
      var g = XZ.newGroup({ name: '话', category: '主字卡' });
      XZ.addCards(g.id, ['你好呀', '今天吃了吗', '在忙什么']);
      window.__cidA = XZ.contactId();
      window.__cidB = XZ.addContact({ name: '小乙' }).id;
      XZ.setContact(window.__cidA);
      XZ.callSet({ incomingEnable: false, ringMin: 1, ringMax: 1, voiceGreetProb: 0, talkEnable: false,
                   answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0,
                   boostStyle: 'custom', boostMin: 120, boostMax: 120, boostProb: 0 });
      /* 「TA 主动开口」整套钉 0：本件只量换档那一口，别让别的杂话来掷 */
      [window.__cidA, window.__cidB].forEach(function (cid) {
        XZ.behaviorOf(cid).rcProb = 0;
        XZ.behaviorOf(cid).asChat = { on: false, pct: 0, minMin: 1, maxMin: 10, minN: 1, maxN: 2, grpPct: 0 };
      });
      window.__asNight = XZ.nightOn; XZ.nightOn = function(){ return false; };
      localStorage.setItem('__cfCids', JSON.stringify({ a: window.__cidA, b: window.__cidB }));
      XZ.save();
      return 1;
    })()`);
    const reseed = () => ev(`(function(){
      try { Object.defineProperty(navigator, 'webdriver', { get: function(){ return false; }, configurable: true }); } catch (e) {}
      var c = JSON.parse(localStorage.getItem('__cfCids') || '{}');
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
    /* 系统换档消息条数（带可选时间窗） */
    const flipMsgs = () => ev(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      return ms.filter(function(m){ return m.from === 'system' && m.callFlip === true; }).length;
    })()`);

    /* ===================== F2. 反向·没在通话 ===================== */
    console.log('  -- F2. 反向：没在通话，prob 100 也不翻 --');
    await ev(`XZ.callSet({ modeFlipProb: 100, modeFlipEnable: true, chatMode: 'boost' })`);
    const noCallMsgs = await flipMsgs();
    await ev(`XZ.push('me', '喂？', null, window.__cidA)`);
    ok('没通话：不翻档、不落系统消息',
      await ev(`XZ.callCfg(window.__cidA).chatMode === 'boost' && XZ.callFlipMaybe(window.__cidA, 'me') === ''`) &&
      (await flipMsgs()) === noCallMsgs);

    /* ===================== F8. 群不参与 ===================== */
    console.log('  -- F8. 群不参与 --');
    await ev(`window.__gid = XZ.addContact({ name: '量具群', kind: 'group', members: [{ id: window.__cidA, name: XZ.contactName(window.__cidA) }] }).id`);
    ok('callFlipDo(群) 返回空、不落账', await ev(`XZ.callFlipDo(window.__gid) === '' && XZ.callCfg(window.__gid).chatMode === 'boost'`));

    /* ===================== F3+F4+F5. 通话里：权限关不翻；开着，我发的话掷中翻档 ===================== */
    console.log('  -- F3/F4/F5. 通话里：权限、掷中、胶囊跟随 --');
    ok('语音通话开出', await openVoice());
    await ev(`XZ.callSet({ modeFlipEnable: false, modeFlipProb: 100, chatMode: 'boost' }, window.__cidA)`);
    const m0 = await flipMsgs();
    await ev(`XZ.push('me', '在吗？', null, window.__cidA)`);
    ok('权限关（这一位）：发消息不翻、不落系统消息',
      await ev(`XZ.callCfg(window.__cidA).chatMode === 'boost'`) && (await flipMsgs()) === m0);
    await ev(`XZ.callSet({ modeFlipEnable: true }, window.__cidA)`);
    await ev(`window.__lastMe = XZ.data.chats[window.__cidA].msgs.length`);
    await ev(`XZ.push('me', '你那边吵不吵？', null, window.__cidA)`);
    ok('我发的话掷中：这一位翻到 decor',
      await ev(`XZ.callCfg(window.__cidA).chatMode === 'decor'`));
    ok('只写这一位：全局与小乙照旧 boost',
      await ev(`XZ.callCfg().chatMode === 'boost' && XZ.callCfg(window.__cidB).chatMode === 'boost' && XZ.callOwn(window.__cidA)`));
    ok('系统消息落在那句后面、带 callFlip 标记与 mode:decor', await ev(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      var i = -1;
      for (var k = ms.length - 1; k >= 0; k--) if (ms[k].from === 'me') { i = k; break; }
      if (i < 0) return false;
      var s = ms[i + 1];
      return !!s && s.from === 'system' && s.callFlip === true && s.mode === 'decor' && s.cause === 'me' && !!s.text;
    })()`));
    ok('胶囊跟随翻面：不亮、写「装饰挂机」（不用手动点）', await ev(`(function(){
      var m = document.querySelector('.call-ov .call-mode');
      return !m.classList.contains('is-on') && m.querySelector('.cm-t1').textContent === '装饰挂机';
    })()`));

    /* ===================== F4b. 三档循环：decor → normal → boost ===================== */
    console.log('  -- F4b. 三档循环：装饰挂机 / 普通 / 高频都能换到 --');
    ok('decor + 强制口 → normal', await ev(`XZ.callFlipDo(window.__cidA, 'me') === 'normal' && XZ.callCfg(window.__cidA).chatMode === 'normal'`));
    ok('系统消息 mode=normal、胶囊回到「普通通话」亮着', await ev(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      var last = null;
      for (var k = ms.length - 1; k >= 0; k--) if (ms[k].callFlip === true) { last = ms[k]; break; }
      var m = document.querySelector('.call-ov .call-mode');
      return !!last && last.mode === 'normal' && !!last.text &&
        m.classList.contains('is-on') && m.querySelector('.cm-t1').textContent === '普通通话';
    })()`));
    ok('normal + 强制口 → boost', await ev(`XZ.callFlipDo(window.__cidA, 'me') === 'boost' && XZ.callCfg(window.__cidA).chatMode === 'boost'`));
    ok('系统消息 mode=boost、胶囊回到「高频通话」', await ev(`(function(){
      var ms = XZ.data.chats[window.__cidA].msgs;
      var last = null;
      for (var k = ms.length - 1; k >= 0; k--) if (ms[k].callFlip === true) { last = ms[k]; break; }
      var m = document.querySelector('.call-ov .call-mode');
      return !!last && last.mode === 'boost' && !!last.text &&
        m.classList.contains('is-on') && m.querySelector('.cm-t1').textContent === '高频通话';
    })()`));

    /* ===================== F6. 冷却：翻完两分钟内不再翻 ===================== */
    console.log('  -- F6. 反向：冷却期内不翻；刷新后能再翻 --');
    await ev(`XZ.callSet({ chatMode: 'boost' }, window.__cidA)`);
    const m1 = await flipMsgs();
    await ev(`XZ.push('me', '再说一句', null, window.__cidA)`);
    ok('冷却期内掷中也不再翻（prob 100 也压住）',
      await ev(`XZ.callCfg(window.__cidA).chatMode === 'boost'`) && (await flipMsgs()) === m1);
    await hangup();
    await nav();
    await reseed();
    ok('刷新后档位还在（记在这一位名下）', await ev(`XZ.callCfg(window.__cidA).chatMode === 'boost'`));
    ok('语音通话开出（第二轮）', await openVoice());
    await ev(`XZ.push('me', '刷新后再说一句', null, window.__cidA)`);
    ok('刷新（冷却只在内存）后掷中：翻到 decor',
      await ev(`XZ.callCfg(window.__cidA).chatMode === 'decor'`));

    /* ===================== F7. TA 自己说的话也掷 ===================== */
    console.log('  -- F7. TA 的话掷中照样翻 --');
    await hangup();
    await nav();
    await reseed();
    await ev(`XZ.callSet({ chatMode: 'boost' }, window.__cidA)`);
    ok('语音通话开出（第三轮）', await openVoice());
    await ev(`XZ.push('ta', '嗯，还行。', null, window.__cidA)`);
    ok('TA 说的话掷中：翻到 decor、系统消息 cause=ta', await ev(`(function(){
      if (XZ.callCfg(window.__cidA).chatMode !== 'decor') return false;
      var ms = XZ.data.chats[window.__cidA].msgs;
      for (var k = ms.length - 1; k >= 0; k--) {
        if (ms[k].from === 'system' && ms[k].callFlip === true) return ms[k].cause === 'ta' && ms[k].mode === 'decor';
        if (ms[k].from === 'ta') break;
      }
      return false;
    })()`));
    ok('全局照旧不动', await ev(`XZ.callCfg().chatMode === 'boost'`));
    await hangup();

    /* ===================== F9. 通话设置面板 ===================== */
    console.log('  -- F9. 通话设置：换档一段可调可关 --');
    await ev(`XZ.callReset()`);
    await ev(`XZ.openCallSettings()`);
    ok('面板有「通话里换档」一段：开关（默认开）＋几率格（默认 2）', await until(`(function(){
      var sw = document.querySelector('#ck_modeFlipEnable');
      var num = document.querySelector('#ck_modeFlipProb');
      return !!sw && sw.checked && !!num && num.value === '2';
    })()`, 3000));
    await ev(`document.querySelector('#ck_modeFlipEnable').click()`);
    ok('关掉开关＝全局 modeFlipEnable=false', await ev(`XZ.callCfg().modeFlipEnable === false`));
    await ev(`(function(){ var n = document.querySelector('#ck_modeFlipProb'); n.value = '33'; n.dispatchEvent(new Event('change')); return 1; })()`);
    ok('几率格改成 33 落账', await ev(`XZ.callCfg().modeFlipProb === 33`));
    ok('面板里翻档说明与「2 分钟」冷却提示在', await ev(`(function(){
      var h = document.body.textContent;
      return h.indexOf('通话里换档') >= 0 && h.indexOf('2 分钟') >= 0;
    })()`));

    ok('全程零异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' ok / ' + fail + ' FAIL');
    server.close();
    chrome.kill();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('量具崩了：', e && e.message || e);
    if (errors.length) console.error('页面异常：', errors.slice(0, 5).join('\n'));
    server.close();
    try { chrome.kill(); } catch (e2) {}
    process.exit(2);
  }
})();
