/* ===========================================================
   _smoke_call_normal.cjs — 普通通话频率档（2026-12-12）
   跑法：node tools/_smoke_call_normal.cjs（复用 8766 上的本项目 dev server，
        没有就自起一个；CDP，需 Chrome）

   口径（用户：「通话频率时应该像聊天一样出字，因为一个字卡可能很多字，
   堆起来几百字非常不合理……设计新的普通通话频率模式。原通话频率不要删除，
   修改为高频通话模式」）：
     S. 静态源码：三档白名单 normal/boost/decor、出厂 normal、callSayMax 出厂 32、
        callTalks、taSayLine 调 callSayText、面板三枚 seg、callSayText 断句/限字。
     T. 工具纯函数：callTalks 三档；callSayText 断句取第一句、无标点硬截到上限+省略号、
        自定义上限、空串、英文逗号；反向对照——同一长卡 boost 档 taSayLine 整张吐。
     M. 真通话：normal 档说出的每句 ≤ 上限+1（省略号）；切到 boost 再说一句＝整张卡。
     C. 胶囊三态循环文案 normal→boost→decor→normal，只写这一位；刷新持久。
     Z. 零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
/* 静态特征串仍读源码（产物已 minify）；运行期 XZ_SERVE=dist 时由 dist 目录供页 */
const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-smoke-call-normal-' + Date.now());
const LONG = '今天早上出门的时候看见楼下那棵树又长高了一截我记得去年这个时候它才刚到我肩膀现在都比窗户还高了真是不可思议';  /* 48 字，无标点 */
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); }
}

module.exports = async function run() {
  /* ---------- 静态源码检查（不依赖浏览器） ---------- */
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const view = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  console.log('S. 静态源码');
  ok('S1 chatMode 出厂 decor（装饰挂机第一档）', /chatMode:\s*'decor'/.test(core));
  ok('S2 三档白名单 normal/boost/decor', /\['normal',\s*'boost',\s*'decor'\]/.test(core));
  ok('S3 callSayMax 出厂 32 且进规整', /callSayMax:\s*32/.test(core) && /k === 'callSayMax'/.test(core));
  ok('S4 callTalks 认 normal+boost', /XZ\.callTalks\s*=\s*function[\s\S]{0,160}normal[\s\S]{0,80}boost/.test(core));
  ok('S5 callSayText 断句+硬截+省略号', /XZ\.callSayText\s*=\s*function/.test(core) && /slice\(0,\s*max\)/.test(core) && /return head \+ '…'/.test(core));
  ok('S6 asTick 让路走 callTalks', /XZ\.callTalks\(XZ\.callCfg\(who\)\.chatMode\)/.test(core));
  ok('S7 taSayLine 普通档调 callSayText', /cm === 'normal' && XZ\.callSayText/.test(view));
  ok('S8 boostSpan/boostTick 走 callTalks', (view.match(/XZ\.callTalks\(cc\.chatMode\)/g) || []).length >= 2);
  ok('S9 胶囊三态循环 MODE_NEXT（装饰挂机→普通→高频）', /MODE_NEXT\s*=\s*\{\s*decor:\s*'normal',\s*normal:\s*'boost',\s*boost:\s*'decor'/.test(view));
  ok('S10 面板三枚 seg（装饰挂机·不加频 / 普通通话·偶尔一句 / 高频通话·偶尔整卡）',
    /data-m="decor"[\s\S]{0,140}装饰挂机 · 不加频/.test(app) &&
    /data-m="normal"[\s\S]{0,140}普通通话 · 偶尔一句/.test(app) &&
    /data-m="boost"[\s\S]{0,140}高频通话 · 偶尔整卡/.test(app));
  ok('S11 boostText 报普通档字数', /普通通话（偶尔说一句，每句最多 ' \+ c\.callSayMax/.test(app));
  ok('S12 换档三档文案池（toNormal/toBoost/toDecor）且循环从 decor 起',
    /toNormal:\s*\[/.test(core) && /toBoost:\s*\[/.test(core) && /toDecor:\s*\[/.test(core) &&
    /callFlipDo = function[\s\S]{0,360}cur === 'decor' \? 'normal'/.test(core));
  ok('S13 回话快慢跟档位：callFastReply 只给普通/高频快回（装饰挂机按平时等待）',
    /function callFastReply\(cid\)/.test(view) && /callModeTalks\(sess\)/.test(view) &&
    /if \(callFastReply\(cid\)\) delay = Math\.min/.test(view));
  ok('S14 三档说明写清「装饰挂机默认＝不增加主动开口频率」「按平时等待」「普通/高频回复很快」',
    /装饰挂机（默认第一档）：/.test(app) && /不会压成 1~2 秒/.test(app) && /不会刷屏/.test(app) &&
    /不增加主动开口的频率/.test(app) && /回复很快/.test(app) &&
    /不增加主动开口频率 · 回复按平时等待/.test(view) && /偶尔主动一句 · 回复很快/.test(view));

  /* ---------- 浏览器 ---------- */
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  let server = null, PORT = 0, ws = null, chrome = null;
  const errors = [];
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  function getJSON(p) {
    return new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
  }
  try {
    let ours = false;
    try {
      const probe = await new Promise((res) => {
        http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
          let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
        }).on('error', () => res(''));
      });
      ours = probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0;
    } catch (e) {}
    if (ours) { console.log('  (复用 8766 dev server)'); }
    else {
      server = http.createServer((req, res) => {
        let p = decodeURIComponent(req.url.split('?')[0]);
        if (p === '/') p = '/index.html';
        const fp = path.join(SERVE_ROOT, p);
        if (!fp.startsWith(SERVE_ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
        const ext = path.extname(fp);
        const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
        fs.createReadStream(fp).pipe(res);
      });
      await new Promise(r => server.listen(8766, '127.0.0.1', r));
      console.log('  (自起 8766 dev server)');
    }

    chrome = spawn(CHROME, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
      '--window-size=393,800', '--no-proxy-server', 'about:blank'
    ], { stdio: 'ignore' });
    /* PORT 复用为 CDP 端口：spawn 时还是 0（Chrome 自选），从 DevToolsActivePort 读回。
       服务端口 8766 只在 BASE URL 里写死，不占 PORT——否则 getJSON('/json/list') 会打到静态服务器。 */
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    console.log('  (CDP port ' + PORT + ')');
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    console.log('  (CDP ws 已连)');
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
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
      while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(180); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 800, deviceScaleFactor: 2, mobile: true });
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };
    await nav(); await ev(`localStorage.clear()`); await nav();
    console.log('  (导航完成)');
    /* 首次开屏的 hello 引导层会盖住通话胶囊（真点命中 hello-ok），先点掉再直接移除残留。 */
    const sweepHello = async () => {
      for (let i = 0; i < 22; i++) { if (await ev(`!!document.querySelector('.hello')`)) break; await sleep(150); }
      for (let i = 0; i < 8; i++) {
        const gone = await ev(`(function(){var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x');if(!x)return true;x.click();return false;})()`);
        if (gone) break;
        await sleep(200);
      }
      await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var hs=document.querySelectorAll('.hello,.hello-ov,.hello-note,.confirm');for(var i=0;i<hs.length;i++)hs[i].remove();return 1;})()`);
    };
    await sweepHello();

    /* ---------- T. 纯函数 ---------- */
    console.log('T. 工具纯函数');
    ok('T0 出厂档 decor / callSayMax 32', await ev(`(function(){var c=XZ.callCfg();return c.chatMode==='decor'&&c.callSayMax===32;})()`));
    ok('T1 callTalks：normal/boost 说、decor 不说', await ev(
      `XZ.callTalks('normal')===true&&XZ.callTalks('boost')===true&&XZ.callTalks('decor')===false`));
    ok('T2 callSayText 断句取第一句', await ev(`XZ.callSayText('你好呀，今天怎么样？')==='你好呀，'`),
      await ev(`XZ.callSayText('你好呀，今天怎么样？')`));
    ok('T3 长卡无标点硬截到 32 字 + 省略号', await ev(`(function(){var s=XZ.callSayText(${JSON.stringify(LONG)});return s.length===33&&s.slice(-1)==='…';})()`),
      await ev(`XZ.callSayText(${JSON.stringify(LONG)})`));
    /* 反向对照：自定义上限 10 → 截到 11 字 */
    ok('T4 反向对照：callSayMax=10 截到 11 字', await ev(`(function(){XZ.callSet({callSayMax:10});var s=XZ.callSayText(${JSON.stringify(LONG)});XZ.callSet({callSayMax:32});return s.length===11&&s.slice(-1)==='…';})()`));
    ok('T5 空串返回空', await ev(`XZ.callSayText('')===''&&XZ.callSayText(null)===''`));
    ok('T6 英文逗号也断句', await ev(`XZ.callSayText('hello, how are you')==='hello,'`), await ev(`XZ.callSayText('hello, how are you')`));
    ok('T7 怪话档回落 decor、怪话 data 不污染', await ev(`(function(){XZ.callSet({chatMode:'怪话'});var v=XZ.callCfg().chatMode;XZ.callSet({chatMode:'decor'});return v==='decor';})()`));

    /* ---------- 种子：一张长卡 + 关掉所有杂音 ---------- */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '话', category: '主字卡' });
      XZ.addCards(g.id, [${JSON.stringify(LONG)}]);
      window.__cidA = XZ.contactId();
      XZ.callSet({ incomingEnable: false, ringMin: 1, ringMax: 1, voiceGreetProb: 0,
                   answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0,
                   modeFlipEnable: false, callSayMax: 32 });
      XZ.behaviorOf(window.__cidA).rcProb = 0;
      XZ.behaviorOf(window.__cidA).asChat = { on:false, pct:0, minMin:1, maxMin:10, minN:1, maxN:2, grpPct:0 };
      window.__asNight = XZ.nightOn; XZ.nightOn = function(){ return false; };
      return 1;
    })()`);
    const sayIn = async (mode) => {
      /* custom 1s/100%，接通后抓第一条普通档 TA 消息 */
      await ev(`(function(){
        XZ.callOwnSet(window.__cidA, true);
        XZ.callSet({ chatMode: ${JSON.stringify(mode)}, boostStyle: 'custom', boostMin: 1, boostMax: 1, boostProb: 100 }, window.__cidA);
        XZ.data.activeChat = window.__cidA;
        XZ.openCall(); return 1;
      })()`);
      const connected = await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
      if (!connected) return null;
      await ev(`window.__t0 = Date.now()`);
      const got = await until(`(function(){
        var ms = XZ.data.chats[window.__cidA].msgs;
        for (var i=ms.length-1;i>=0;i--) if (ms[i].from==='ta' && ms[i].t>=window.__t0 && ms[i].text && ms[i].text.length>4) { window.__said = ms[i].text; return true; }
        return false;
      })()`, 9000);
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return 1;})()`);
      await until(`!document.querySelector('.call-ov')`, 3000);
      return got ? await ev(`window.__said`) : null;
    };

    /* ---------- M. 真通话出字 ---------- */
    console.log('M. 真通话：普通截短 / 高频整卡（反向对照）');
    const saidNormal = await sayIn('normal');
    ok('M1 普通档开口了', !!saidNormal, saidNormal);
    ok('M2 普通档每句 ≤ 上限+1（32 字 + 省略号）', !!saidNormal && saidNormal.length <= 33, saidNormal && saidNormal.length);
    ok('M3 普通档确实被截短（不是整张 48 字卡）', !!saidNormal && saidNormal.length < LONG.length, saidNormal && saidNormal.length);
    const saidHigh = await sayIn('boost');
    ok('M4 高频档开口了', !!saidHigh, saidHigh);
    ok('M5 反向对照：高频档整张吐（48 字，逐字不变）', saidHigh === LONG, { len: saidHigh && saidHigh.length, long: LONG.length });

    /* ---------- C. 胶囊三态循环（真点，含反向对照） ---------- */
    console.log('C. 胶囊三态循环：装饰挂机→普通→高频→装饰挂机');
    await ev(`(function(){ XZ.callSet({ chatMode:'decor', boostStyle:'custom', boostMin:1, boostMax:1, boostProb:100 }, window.__cidA); XZ.data.activeChat=window.__cidA; XZ.openCall(); return 1; })()`);
    ok('C0 接通', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    await sweepHello();  /* 通话重绘会重挂 hello 层，真点前再清一次 */
    const cap = () => ev(`(function(){var m=document.querySelector('.call-ov .call-mode');return m?m.querySelector('.cm-t1').textContent:'NO';})()`);
    ok('C1 起步「装饰挂机」', await cap() === '装饰挂机');
    /* 真点：elementFromPoint + Input.dispatchMouseEvent（el.click 绕得过 pointer-events） */
    const realTap = async (sel) => {
      const xy = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return null;var r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!xy) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: xy.x, y: xy.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: xy.x, y: xy.y, button: 'left', clickCount: 1 });
      return true;
    };
    const whoHit = await ev(`(function(){var b=document.querySelector('.call-ov .call-mode');var r=b.getBoundingClientRect();var e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e?(e.className||e.tagName):'NONE';})()`);
    await realTap('.call-ov .call-mode');
    const c2cap = await cap(), c2mode = await ev(`XZ.callCfg(window.__cidA).chatMode`);
    ok('C2 点一下→「普通通话」且这一位 normal', c2cap === '普通通话' && c2mode === 'normal', { cap: c2cap, mode: c2mode, hit: whoHit });
    await realTap('.call-ov .call-mode');
    const c3cap = await cap(), c3mode = await ev(`XZ.callCfg(window.__cidA).chatMode`);
    ok('C3 再点→「高频通话」且这一位 boost', c3cap === '高频通话' && c3mode === 'boost', { cap: c3cap, mode: c3mode });
    await realTap('.call-ov .call-mode');
    ok('C4 再点→回「装饰挂机」（三态循环闭合）', await cap() === '装饰挂机' && await ev(`XZ.callCfg(window.__cidA).chatMode==='decor'`));
    ok('C5 切档只写这一位：全局仍出厂 decor', await ev(`XZ.callCfg().chatMode==='decor'`));
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return 1;})()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    /* ---------- R. 回话节奏按档：装饰挂机按平时等待 / 普通通话快回 / 视频实时回复自动跟档 ---------- */
    console.log('R. 回话节奏：装饰挂机按平时等待 · 普通通话快回 · 视频实时回复自动跟档');
    await ev(`(function(){
      XZ.callOwnSet(window.__cidA, true);
      XZ.callSet({ chatMode:'decor' }, window.__cidA);
      var s = XZ.behaviorOf(window.__cidA); s.replyMin = 6; s.replyMax = 6; s.rnOn = false; s.strayOn = false; XZ.touch();
      XZ.data.activeChat = window.__cidA;
      XZ.openCall('video'); return 1;
    })()`);
    ok('R0 视频通话接通', await until(`!!document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    ok('R1 装饰挂机视频：实时回复默认灭（按正常回复节奏）', await ev(`(function(){
      var b=document.querySelector('.call-ov [data-act="rt"]');
      return !!b && !b.classList.contains('on') && b.getAttribute('aria-pressed')==='false' &&
        b.querySelector('.cb-sub').textContent==='按正常回复节奏';
    })()`));
    await ev(`window.__r0 = Date.now(); XZ.cxReply(false)`);
    ok('R2 装饰挂机：排的回话是平时 6 秒（不是 ≤2.5 秒）', await until(`(function(){
      var r=XZ.data.cxReplyAt;
      return !!r && (r.at - Date.now()) >= 4500;
    })()`, 2000));
    const r3 = await until(`(function(){
      var ms=XZ.data.chats[window.__cidA].msgs;
      for (var i=ms.length-1;i>=0;i--) if (ms[i].from==='ta' && ms[i].t>=window.__r0) { window.__rTa=ms[i].t; return true; }
      return false;
    })()`, 9000);
    ok('R3 装饰挂机回话真到且等了 ≥4.5 秒', r3 && await ev(`window.__rTa - window.__r0 >= 4500`), await ev(`window.__rTa - window.__r0`));
    ok('R3b 上一轮回话收口', await until(`!XZ.cxPending(window.__cidA)`, 3000));
    /* R3c 2026-12-27 口径订正：装饰挂机＝通话不增加主动开口频率，不是「不主动开口」——
       平时聊天那路主动开口（asTick）照常按这位自己的间隔与概率落话。 */
    const r3c = await ev(`(function(){
      var cid=window.__cidA;
      XZ.callSet({ chatMode:'decor' }, cid);
      var s=XZ.asCfg(cid); s.on=true; s.pct=100; s.minN=1; s.maxN=1; s.grpPct=0;
      XZ.behaviorOf(cid).asChat=s;
      XZ.data.asAt[cid]=Date.now()-1000;
      var before=XZ.data.chats[cid].msgs.length;
      var r=XZ.asTick();
      return { spoke:r.spoke, reason:r.reason, added:XZ.data.chats[cid].msgs.length-before, cid:cid };
    })()`);
    ok('R3c 装饰挂机通话中：平时聊天主动开口照常落话（不增加频率、不是不开口）',
      r3c && r3c.spoke === r3c.cid && r3c.added >= 1, r3c);
    await ev(`document.querySelector('.call-ov .call-mode').click()`);
    ok('R4 点胶囊→普通通话：实时回复自动亮、胶囊写清「回复很快」', await ev(`(function(){
      var m=document.querySelector('.call-ov .call-mode'), b=document.querySelector('.call-ov [data-act="rt"]');
      return XZ.callCfg(window.__cidA).chatMode==='normal' &&
        m.querySelector('.cm-t1').textContent==='普通通话' &&
        m.querySelector('.cm-t2').textContent.indexOf('回复很快')>=0 &&
        !!b && b.classList.contains('on') && b.getAttribute('aria-pressed')==='true' &&
        b.querySelector('.cb-sub').textContent==='快到近零点几秒';
    })()`));
    await ev(`window.__r1 = Date.now(); XZ.cxReply(false)`);
    ok('R5 普通通话里排的回话 ≤2.5 秒', await until(`(function(){
      var r=XZ.data.cxReplyAt;
      return !!r && (r.at - Date.now()) <= 2500;
    })()`, 2000));
    const r6 = await until(`(function(){
      var ms=XZ.data.chats[window.__cidA].msgs;
      for (var i=ms.length-1;i>=0;i--) if (ms[i].from==='ta' && ms[i].t>=window.__r1) { window.__rTb=ms[i].t; return true; }
      return false;
    })()`, 5000);
    ok('R6 普通通话回话确实很快到（≤4 秒）', r6 && await ev(`window.__rTb - window.__r1 <= 4000`), await ev(`window.__rTb - window.__r1`));
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return 1;})()`);
    await until(`!document.querySelector('.call-ov')`, 3000);

    ok('Z. 全程零异常', errors.length === 0, errors.slice(0, 3));
  } catch (e) {
    fail++;
    console.error('  量具崩了：', e && e.message || e);
    if (errors.length) console.error('  页面异常：', errors.slice(0, 5).join('\n'));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    if (chrome) { try { chrome.kill(); } catch (e) {} }
    if (server) { try { server.close(); } catch (e) {} }
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
    }
  }
  console.log('\n结果：' + pass + ' ok / ' + fail + ' FAIL');
  return fail;
};

if (require.main === module) {
  module.exports().then((f) => process.exit(f ? 1 : 0)).catch((e) => { console.error(e); process.exit(2); });
}
