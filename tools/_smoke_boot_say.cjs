/* ===========================================================
   _smoke_boot_say.cjs — 开屏寄语点播（MiniMax，2026-12-01）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_boot_say.cjs（自起 8874）

   用户原话：「新增当添加了minimax语音，开屏每天随机的一句话，可以播放语音；
   如果有多个联系人就是多个联系人的音色随机挑选」。

   实现：
     · js/minimax.js：splashSpeak（音色从绑了 voice_id 的联系人里现掷一枚，
       合成/缓存与聊天点播同一条线）＋ splashAvail ＋ voicePool；
       rawCfg 在 XZ.data 还没挂（开屏跑在 load 前）时自己读 localStorage 原档，
       不写 XZ.data。
     · js/boot.js：mountSay 只造一只游离按钮当状态位（2026-12-01 晚起不 append 进页面，
       开屏不摆喇叭）；开屏一挂就自动念；念着时清兜底钟、hide() 见 sayHold 让路，
       念完（或念不出）自己收；dismiss 顺手停声。
     · css/muse.css：.boot-note .boot-say 那段已撤场。

   A. 静态：四处落点 + play 被拦时也回 onEnded。
   B. 动态（CDP）：
      B 段 音色池（去重/空值滤掉/raw 路径不靠 XZ.data）；
      C 段 关着不发、开着自动发起、页面始终不摆按钮、念着时 splash.hide() 让路、
          念完自己退场；splashSpeak 发往接口的 voice_id 落在音色池里（fetch 拦截，不真联网）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8874;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-boot-say-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const mmJs = read('js/minimax.js');
const bootJs = read('js/boot.js');
const museCss = read('css/muse.css');

(async () => {
  try {
    console.log('\nA. 静态');
    ok('A1 minimax：splashSpeak／splashAvail／voicePool 三口都在',
      /function splashSpeak\(words\) \{/.test(mmJs) &&
      /function splashAvail\(\) \{/.test(mmJs) &&
      /function voicePool\(\) \{ return voicePoolOf\(rawCfg\(\)\); \}/.test(mmJs) &&
      /splashAvail: splashAvail, splashSpeak: splashSpeak, voicePool: voicePool,/.test(mmJs));
    ok('A2 rawCfg 只读原档不写 XZ.data（开屏跑在 load 前）',
      /localStorage\.getItem\('xuzika-v1'\)/.test(mmJs) &&
      !/XZ\.data = /.test(mmJs) &&
      /if \(XZ\.data && XZ\.data\.minimax && typeof XZ\.data\.minimax === 'object'\) return cfg\(\);/.test(mmJs));
    ok('A3 音色池：绑了 voice_id 的联系人各出一枚，去重、滤空',
      /function voicePoolOf\(v\) \{/.test(mmJs) &&
      /var id = String\(m\[k\] \|\| ''\)\.trim\(\);/.test(mmJs) &&
      /if \(id && !seen\[id\]\) \{ seen\[id\] = 1; out\.push\(id\); \}/.test(mmJs));
    ok('A4 boot：mountSay 只造游离按钮（不 append 进页面）；开着就自动发起（sayPlay(sayBtn, true)＋兜底钟顺延 7s）',
      /note\.innerHTML = saySpans\(\);\s*\n\s*var sayBtn = mountSay\(note\);/.test(bootJs) &&
      !/note\.appendChild\(b\)/.test(bootJs) &&
      /if \(sayBtn\) \{[\s\S]*?sayPlay\(sayBtn, true\);[\s\S]*?7000\);/.test(bootJs) &&
      /if \(bootTimer\) \{ clearTimeout\(bootTimer\); bootTimer = 0; \}/.test(bootJs) &&
      /if \(hideTimer\) \{ clearTimeout\(hideTimer\); hideTimer = 0; \}/.test(bootJs));
    ok('A5 boot：手点那发 hide() 让路、自动播不拦退场；dismiss 只收手点声、不掐自动寄语',
      /if \(sayHold && !force\) return;/.test(bootJs) &&
      /if \(!auto\) \{[\s\S]{0,120}?if \(bootTimer\)/.test(bootJs) &&
      /if \(!sayAuto\) \{ try \{ if \(XZ\.MiniMax && XZ\.MiniMax\.stop\) XZ\.MiniMax\.stop\(\); \} catch \(e\) \{\} \}/.test(bootJs));
    ok('A6 minimax.play：onError 分支排在 toast 之前（自动播被拦≠念完了）；播成功回 onStarted',
      /if \(onError\) \{ onError\(\); return; \}/.test(mmJs) &&
      /if \(XZ\.toast\) XZ\.toast\('浏览器把这个音频拦下了。'\);/.test(mmJs) &&
      /if \(onStarted\) onStarted\(\);/.test(mmJs));
    ok('A7 CSS：小喇叭那段已撤场（开屏不再有 .boot-say 样式）',
      !/\.boot-note \.boot-say\{/.test(museCss) &&
      !/@keyframes bs-say-busy/.test(museCss));
    ok('A8 排查落点与慢网兜底：sayTrace 落 localStorage；兜底钟合成还在飞（sayBusy）顺延不硬关；没资格摆记 unavail',
      /function sayTrace\(step\) \{/.test(bootJs) &&
      /localStorage\.setItem\(k, JSON\.stringify\(v\)\);/.test(bootJs) &&
      /if \(sayBusy\) \{ bootTimer = setTimeout\(sayOut, 3000\); return; \}/.test(bootJs) &&
      /sayTrace\('auto-kick'\)/.test(bootJs) &&
      /sayTrace\('unavail'\); return null;/.test(bootJs) &&
      /sayTrace\('synth-ok'\)/.test(bootJs) &&
      /sayTrace\('play-start'\)/.test(bootJs) &&
      /sayTrace\('play-blocked'\)/.test(bootJs) &&
      /sayTrace\('synth-err:'/.test(bootJs));

    const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
      { cwd: ROOT, stdio: 'ignore' });
    const errors = [];
    const chrome = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--no-proxy-server', '--disable-extensions',
      /* ⚠ 别加 --autoplay-policy=no-user-action-required：本机这版官方构建直接
         FATAL 崩（check.cc NOTREACHED）。点播有真手势，不需要这枚旗子。 */
      '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
      '--window-size=430,900', 'about:blank'
    ], { stdio: 'ignore' });

    let ws;
    try {
      for (let i = 0; i < 80; i++) {
        try {
          await new Promise((res, rej) => {
            http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
          });
          break;
        } catch (e) { await sleep(150); }
      }
      let devPort = 0;
      for (let i = 0; i < 80 && !devPort; i++) {
        try {
          devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0;
        } catch (e) {}
        if (!devPort) await sleep(150);
      }
      const getJSON = (p) => new Promise((res, rej) => {
        http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
          let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
        }).on('error', rej);
      });
      let list = null;
      for (let i = 0; i < 40; i++) {
        try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
        await sleep(250);
      }
      const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url))
        || (list || []).find(t => t.type === 'page');
      if (!page) throw new Error('找不到页面目标');

      ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
      await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
      let id = 0;
      const waits = new Map();
      ws.on('message', (raw) => {
        const m = JSON.parse(raw);
        if (m.method === 'Runtime.exceptionThrown') {
          const d = (m.params && m.params.exceptionDetails) || {};
          errors.push(String((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception'));
        }
        if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
          errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
        }
        if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      });
      const send = (method, params) => new Promise((res) => {
        const mid = ++id; waits.set(mid, res);
        ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
      });
      const ev = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.error) return { __err: String(r.error.message || JSON.stringify(r.error)) };
        if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
        return r.result && r.result.result ? r.result.result.value : undefined;
      };

      await send('Runtime.enable');
      await send('Page.enable');
      await send('Page.navigate', { url: BASE });
      let ready = false;
      for (let i = 0; i < 100 && !ready; i++) {
        ready = await ev("!!(window.XZ&&XZ.data&&XZ.MiniMax&&XZ.splash&&XZ.splash.again)");
        if (!ready) await sleep(250);
      }
      ok('B0 页面就绪（XZ.data／MiniMax／splash 都在）', ready === true, JSON.stringify(ready));

      console.log('\nB. 音色池');
      const pool = await ev(`(function(){
        XZ.data.minimax = { on: true, key: 'test-key', group: '', host: '', model: '', speed: 1,
          emotionOn: true,
          voiceByCid: { c1: 'voiceA', c2: 'voiceB', c3: 'voiceA', c4: '', c5: '   ' } };
        return XZ.MiniMax.voicePool();
      })()`);
      ok('B1 音色池＝绑了 voice_id 的联系人各一枚，去重滤空（4 个 cid → 2 枚）',
        JSON.stringify(pool) === JSON.stringify(['voiceA', 'voiceB']), JSON.stringify(pool));
      ok('B2 开着＋有音色 → splashAvail 为真',
        await ev('XZ.MiniMax.splashAvail()') === true);

      const rawPath = await ev(`(function(){
        /* 先把内存档同步落盘（XZ.flush），再模拟「load 还没跑」：XZ.data 不在时
           rawCfg 自己读 localStorage 原档，一样能判。
           ⚠ 2026-12-01 起开局空档有 snapHold 落盘闸（core.js persist）：快照问题
           未答（最迟 8 秒自解）之前 persist 直接 return，writeBoot 不会跑——
           在窗口里 flush 会白 flush。这里等闸解除再落，量的是 rawCfg 不是这枚闸。 */
        return new Promise(function (res) {
          var n = 0;
          (function wait() {
            if (!window.XZ.snapHold || !window.XZ.snapHold() || n++ > 60) { go(); }
            else { setTimeout(wait, 200); }
          })();
          function go() {
            XZ.data.minimax.on = true;
            XZ.flush();
            var d = XZ.data; XZ.data = null;
            var avail = XZ.MiniMax.splashAvail();
            var p = XZ.MiniMax.voicePool();
            XZ.data = d;
            res({ avail: avail, pool: p, restored: !!XZ.data && !!XZ.data.minimax });
          }
        });
      })()`);
      ok('B3 raw 路径：XZ.data 缺席也读得到原档（avail true、池同、档还原）',
        rawPath && rawPath.avail === true &&
        JSON.stringify(rawPath.pool) === JSON.stringify(['voiceA', 'voiceB']) &&
        rawPath.restored === true, JSON.stringify(rawPath));

      const off = await ev(`(function(){
        XZ.data.minimax.on = false;
        var avail = XZ.MiniMax.splashAvail();
        XZ.splash.again();
        var has = !!document.querySelector('.boot-note .boot-say');
        XZ.data.minimax.on = true;
        return { avail: avail, has: has };
      })()`);
      ok('B4 MiniMax 关着 → 不摆喇叭', off && off.avail === false && off.has === false, JSON.stringify(off));

      const noVoice = await ev(`(function(){
        XZ.data.minimax.voiceByCid = {};
        var avail = XZ.MiniMax.splashAvail();
        XZ.data.minimax.voiceByCid = { c1: 'voiceA', c2: 'voiceB', c3: 'voiceA' };
        return avail;
      })()`);
      ok('B5 开着但没人绑音色 → 也不摆', noVoice === false, JSON.stringify(noVoice));

      console.log('\nC. 自动播与点播');
      /* ⚠ 开屏一挂就自动发起点播（sayPlay auto）——所以任何 splash.again()
         之前必须先把 splashSpeak/play stub 掉，不然真发请求打 MiniMax。
         音色池那两条（真 splashSpeak）不重放开屏、直呼函数，放在最前。 */

      /* splashSpeak 真发请求会被 fetch 拦下（不真联网），记下发往接口的 voice_id */
      const caught = await ev(`(function(){
        window.__mmReq = null;
        window.fetch = function(url, opt) {
          window.__mmReq = { url: String(url), body: opt && opt.body ? JSON.parse(opt.body) : null };
          /* 返回一段合法回包：hex 随便给，这条不真播放，只验 voice_id */
          return Promise.resolve({ json: function() {
            return Promise.resolve({ base_resp: { status_code: 0 }, data: { audio: '00ff10' } });
          } });
        };
        return XZ.MiniMax.splashSpeak(XZ.splash.hi()).then(function(u) {
          return { ok: true, isUrl: String(u).indexOf('data:audio/mpeg') === 0, req: window.__mmReq };
        }, function(e) { return { ok: false, err: String(e && e.message || e) }; });
      })()`);
      ok('C1 splashSpeak 发往 /v1/t2a_v2，voice_id 落在音色池里',
        caught && caught.ok === true && caught.isUrl === true &&
        /\/v1\/t2a_v2/.test(caught.req.url) &&
        ['voiceA', 'voiceB'].indexOf(caught.req.body.voice_setting.voice_id) >= 0,
        JSON.stringify(caught && { url: caught.req && caught.req.url, voice: caught.req && caught.req.body && caught.req.body.voice_setting }));

      /* 连发六发（每发话尾不同＝缓存必不命中，六发全走接口）：
         voice_id 始终在池里（多联系人的音色随机挑） */
      const many = await ev(`(function(){
        var seq = [];
        window.fetch = function(url, opt) {
          seq.push(JSON.parse(opt.body).voice_setting.voice_id);
          return Promise.resolve({ json: function() {
            return Promise.resolve({ base_resp: { status_code: 0 }, data: { audio: '00ff10' } });
          } });
        };
        var chain = Promise.resolve();
        for (var i = 0; i < 6; i++) {
          (function(n) {
            chain = chain.then(function() {
              /* 句尾带序号：同句同音色落缓存是正确行为（省额度），这里要每一发都真发 */
              return XZ.MiniMax.splashSpeak(XZ.splash.hi() + ' 第' + n + '遍').then(function() {});
            });
          })(i);
        }
        return chain.then(function() {
          return { seq: seq, inPool: seq.every(function(v) { return v === 'voiceA' || v === 'voiceB'; }) };
        });
      })()`);
      ok('C2 六连发：每一发的音色都在「voiceA／voiceB」池里',
        many && many.inPool === true && many.seq.length === 6, JSON.stringify(many && many.seq));
      /* 收掉 fetch stub，别影响后面的播放测试 */
      await ev('delete window.fetch;');

      /* 自动播接线：stub splashSpeak 回一小段真 wav、stub play 照真口径摆
         playing／调 onStarted／600ms 后回 onEnded，记下「是不是自动那一发」
         （boot.js 对自动播带 onError＋onStarted 两个回调）。 */
      const STUBS = `(function(){
        function tinyWav() {
          var sr = 8000, n = 800;
          var buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
          var ws = function(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
          ws(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
          v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
          v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
          v.setUint16(32, 2, true); v.setUint16(34, 16, true);
          ws(36, 'data'); v.setUint32(40, n * 2, true);
          for (var i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(12000 * Math.sin(i / 8)), true);
          var b = new Uint8Array(buf), s = '';
          for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
          return 'data:audio/wav;base64,' + btoa(s);
        }
        window.__sayCalls = 0;
        window.__playCalls = [];
        XZ.MiniMax.splashSpeak = function() { window.__sayCalls++; return Promise.resolve(tinyWav()); };
        XZ.MiniMax.play = function(u, b, cb, err, started) {
          window.__playCalls.push({
            isAudio: String(u).indexOf('data:audio/') === 0, hadBtn: !!b,
            hadCb: typeof cb === 'function',
            isAuto: typeof err === 'function' && typeof started === 'function'
          });
          window.__mmPlay = window.__playCalls[window.__playCalls.length - 1];
          b.classList.add('playing');
          if (started) started();
          setTimeout(cb, 600);
        };
        return true;
      })()`;

      const mounted = await ev(`(function(){
        ${STUBS}
        XZ.splash.again();
        var b = document.querySelector('.boot-note .boot-say');
        return { has: !!b, kicked: window.__sayCalls >= 1 };
      })()`);
      ok('C3 开屏一挂就自动发起（合成已发起），且页面不摆喇叭按钮（用户：开屏不需要那个按钮）',
        mounted && mounted.has === false && mounted.kicked === true,
        JSON.stringify(mounted));

      let autoPlay = null;
      for (let i = 0; i < 20 && !autoPlay; i++) {
        await sleep(100);
        autoPlay = await ev("(function(){var p=window.__mmPlay;return (window.__sayCalls>=1&&p)?p:null;})()");
      }
      ok('C4 自动播那一发：合成完接 play（dataURL＋状态位按钮＋onEnded＋onError/onStarted）',
        autoPlay && autoPlay.isAudio === true && autoPlay.hadBtn === true && autoPlay.hadCb === true && autoPlay.isAuto === true,
        JSON.stringify(autoPlay));

      const guarded = await ev(`(function(){
        XZ.splash.hide();   /* 首页挂好那一下的 hide()：念着时不许收 */
        return { out: document.getElementById('boot').classList.contains('boot--out') };
      })()`);
      ok('C5 念着时 XZ.splash.hide() 让路（开屏不退）',
        guarded && guarded.out === false, JSON.stringify(guarded));

      let faded = false;
      for (let i = 0; i < 30 && !faded; i++) {
        await sleep(120);
        faded = await ev("document.getElementById('boot').classList.contains('boot--out')");
      }
      ok('C6 念完（onEnded）那一拍自己退场', faded === true, JSON.stringify(faded));

      /* C5b（2026-12-19 iQOO Neo7「开屏时间莫名其妙变长」）：自动寄语 3.2 秒的
         长语音也不许拖住开屏——照 minMs 退场，退场那下不调 stop 掐断它。 */
      await ev(`(function(){
        window.__stopCalls = 0;
        var orig = XZ.MiniMax.stop;
        XZ.MiniMax.stop = function(){ window.__stopCalls++; return orig.apply(this, arguments); };
        XZ.MiniMax.play = function(u, b, cb, err, started) {
          window.__longPlay = { ended: false };
          if (started) started();
          setTimeout(function(){ window.__longPlay.ended = true; if (cb) cb(); }, 3200);
        };
        XZ.splash.again();
        return true;
      })()`);
      await sleep(250);
      const tLong = Date.now();
      let longOut = false;
      for (let i = 0; i < 35 && !longOut; i++) {
        await sleep(100);
        longOut = await ev("(function(){var b=document.getElementById('boot');return !!b && b.classList.contains('boot--out');})()");
      }
      const longAt = Date.now() - tLong + 250;
      const longState = await ev("(function(){return {ended: !!(window.__longPlay && window.__longPlay.ended), stops: window.__stopCalls};})()");
      /* 余量按 minMs 2600（2026-12-20 用户「动画做长了一点，开屏可以默认时间长一点点」）给到 3.3s：
         要点是「不等 3.2s 的语音念完就退」，不是卡某个毫秒数。 */
      ok('C5b 自动寄语要念 3.2s：开屏仍按 minMs（2600）退场（不等语音念完）', longOut === true && longAt < 3300, { atMs: longAt });
      ok('C5b 开屏退场不掐断自动寄语（stop 未调用、音频还没念完）', longState.stops === 0 && longState.ended === false, JSON.stringify(longState));

      /* 被拦路径（网页冷启动没手势的写照）：stub play 只调 onError——
         页面不摆按钮，静默补一拍退场钟（2.5s）照常收。 */
      await ev(`(function(){
        try { XZ.MiniMax.stop(); } catch (e) {}
        XZ.MiniMax.play = function(u, b, cb, err) {
          window.__playCalls.push({ isAudio: true, isAuto: typeof err === 'function' });
          if (err) err();
        };
        XZ.splash.again();
        return true;
      })()`);
      await sleep(250);   /* 自动播那一发的合成微任务要一拍才跑完，别同步读 */
      const afterBlock = await ev("(function(){return {has:!!document.querySelector('.boot-note .boot-say'),out:document.getElementById('boot').classList.contains('boot--out')};})()");
      ok('C7 被拦那一下：页面仍不摆按钮，开屏先留着（照 minMs 退）',
        afterBlock && afterBlock.has === false && afterBlock.out === false,
        JSON.stringify(afterBlock));

      let bFaded = false;
      for (let i = 0; i < 40 && !bFaded; i++) {
        await sleep(150);
        bFaded = await ev("document.getElementById('boot').classList.contains('boot--out')");
      }
      ok('C8 被拦后开屏照常退场（minMs 到点退场）', bFaded === true, JSON.stringify(bFaded));

      /* 念不出（stub 成 reject）也要收场：页面不摆按钮、开屏退、不挂着。 */
      await ev(`(function(){
        XZ.MiniMax.splashSpeak = function() { return Promise.reject(new Error('连不上 MiniMax')); };
        XZ.splash.again();
        return true;
      })()`);
      await sleep(250);
      const errFail = await ev("(function(){return {has:!!document.querySelector('.boot-note .boot-say')};})()");
      ok('C9 念不出的时候也不摆按钮（静默收场，不给人留一枚点不响的钮）',
        errFail && errFail.has === false, JSON.stringify(errFail));

      let errOut = false, errState = null;
      for (let i = 0; i < 30 && !errOut; i++) {
        await sleep(120);
        errState = await ev("(function(){var b=document.querySelector('.boot-note .boot-say');return {has:!!b,out:document.getElementById('boot').classList.contains('boot--out')};})()");
        errOut = !!(errState && errState.out);
      }
      ok('C10 念不出 → 开屏照旧按 minMs 退场（boot--out）',
        errOut === true, JSON.stringify(errState));

      ok('E1 全程零异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    } catch (e) {
      fail++; console.log('  FAIL E0 量具本身抛错：' + (e && e.stack || e));
    } finally {
      try { if (ws) ws.close(); } catch (e) {}
      try { chrome.kill(); } catch (e) {}
      try { server.kill(); } catch (e) {}
    }
  } catch (e) {
    fail++; console.log('  FAIL E0 量具本身抛错：' + (e && e.stack || e));
  }

  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
