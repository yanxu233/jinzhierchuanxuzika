/* ===========================================================
   _smoke_group_proactive.cjs —— 成员主动消息落群（2026-11-28，言字卡 #216 同口径）
   ＋ 专属字卡组绑群（groupUsableFor 的 chat 语境）

   判据（全部带反向对照）：
     [1] asCfg 出厂 grpPct=18；脏值 clamp（-5→0、250→100）
     [2] asGroupSeats：在群→座位含群；不在群→空；群 id 自己→空（群不占钟）
     [3] 落点 grpPct=100：到点开口落进群、sender=开口这位、单聊无新账
     [4] 落群取群专属：其余组停用后，群里的正文＝绑给这个群的专属卡
         （groupUsableFor 第三参 chat 的读侧判据）
     [5] grpPct=0 反向：落回单聊，群账不动
     [6] asSpeak 直调群：显式 sender ＋ 横幅 body 前缀「成员名：」、title=群名
     [7] #577 反向：绑给成员的专属在群里只归他——另一位抽不到
     [8] 回复设置 UI：#stAsGrp 在、改档落盘、越界 clamp；行摘要带「群 N%」
     [9] 字卡库 UI（群会话）：这组的设置里「改专属」真绑到群（不再是实话句）
     [10] 日程/状态库守卫（群会话）：专属 chip 不摆＋hint 显；单聊反向两 chip、hint 隐
     [11] 删群转公用（绑群组跟人走同一口径）
     [12] 刷新持久：grpPct、转公用的组都在

   用法：node tools/_smoke_group_proactive.cjs   （自起 8771 端口）
   =========================================================== */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const PORT = 8771;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-grppro-' + Date.now());
process.on('exit', function () {
  try { srv && srv.kill('SIGKILL'); } catch (e) {}
  try { chrome && chrome.kill('SIGKILL'); } catch (e) {}
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const pass = [], fail = [];
const ok = (n, x) => { pass.push(n); console.log('  PASS  ' + n + (x ? '  ' + x : '')); };
const no = (n, x) => { fail.push(n); console.log('  FAIL  ' + n + (x ? '  ' + x : '')); };

const srv = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
  { cwd: path.resolve(__dirname, '..'), stdio: 'ignore' });
let chrome = null;

let DEV = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: DEV, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', BASE
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80 && !DEV; i++) {
      try { DEV = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!DEV) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('127.0.0.1:' + PORT) >= 0) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errs.push(((d.exception && d.exception.description) || d.text || '').split('\n')[0]);
      }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception && (d.exception.description || d.exception.value) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const mouseClick = async (sel) => {
      /* 真点前先验命中：前台横幅（.fg）浮在最上层，点它的头条＝openChat 切页——
         [9] 第一次跑就栽在这上面（dbg9：hash 变 #/chuanxun、书签 .on 不在）。 */
      const aim = async () => ev(`(function(){
        var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return null;
        var b = el.getBoundingClientRect();
        var hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { x: b.left + b.width / 2, y: b.top + b.height / 2,
                 ok: hit === el || (hit && el.contains(hit)),
                 hit: hit ? hit.tagName + '.' + (hit.className || '') : 'null' };
      })()`);
      let r = await aim();
      if (r && !r.ok) {
        /* 被横幅/toast 盖住：摘掉活横幅再试一回（量具场景没有「要点横幅」的判据） */
        await ev(`(function(){ var s = document.querySelector('.fg-stack'); if (s) s.parentNode.removeChild(s); return 1; })()`);
        await sleep(150);
        r = await aim();
      }
      if (!r) throw new Error('点不到：' + sel);
      if (!r.ok) throw new Error('点被挡（' + r.hit + '）：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    };
    const until = async (expr, ms, step) => {
      const deadline = Date.now() + (ms || 8000);
      let v = false;
      while (Date.now() < deadline) {
        v = await ev(expr).catch(() => false);
        if (v) return v;
        await sleep(step || 250);
      }
      return v;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ && document.querySelector("#chatList"))').catch(() => false)) break; await sleep(250); }
    await sleep(1000);
    for (let i = 0; i < 40; i++) {
      /* 退场判据认 pointer-events:none（spirit_back 同一条课）：opacity 0 只是看得见没了，
         boot--out 挂上之前它照样把真鼠标全吞了。 */
      if (await ev('(function(){var b=document.getElementById("boot");return !b || b.parentNode === null || (parseFloat(getComputedStyle(b).opacity) === 0 && getComputedStyle(b).pointerEvents === "none");})()').catch(() => false)) break;
      await sleep(250);
    }
    /* 真时钟过 23 点：新档弹夜间免打扰问询（.confirm）会盖住后续真点击。
       这一支量的是群主动开口，先按「先不用」关掉它。 */
    await ev(`(function(){for(var i=0;i<8;i++){var c=document.querySelector('.confirm');if(!c)break;var bs=[].slice.call(c.querySelectorAll('button'));var b=bs.filter(function(x){return /先不用|别再问我|不用了/.test(x.textContent);})[0]||bs[bs.length-1];if(!b)break;b.click();}return 1;})()`);
    await sleep(200);
    /* 公告卡（2026-12-01 起不点不关）盖住页面中段：真点会打在 .hello-note 上
       （[8d]/[9a] 的「点被挡」就是它）。⚠ 卡是开屏退场之后才创建的，
       固定时点去点会扑空——轮询到它出现再点，并等退场动画走完。 */
    for (let i = 0; i < 14; i++) {
      const st = await ev(`(function(){var o=document.querySelector('.hello-ok'); if(o){o.click(); return 'ok';} return document.querySelector('.hello')?'wait':'none';})()`);
      if (st === 'ok') break;
      await sleep(200);
    }
    await sleep(500);

    console.log('\n[0] 铺底：主联系人 ＋ 两位成员 ＋ 一位外人 ＋ 一个群（程序口，normContact 落形）');
    const cA = await ev(`XZ.addContact({ name: '小甲', gender: 'she' }).id`);
    const cB = await ev(`XZ.addContact({ name: '小乙', gender: 'he' }).id`);
    const cC = await ev(`XZ.addContact({ name: '小丙', gender: 'he' }).id`);
    const gid = await ev(`(function(){
      var c = XZ.contact('${cA}');
      return XZ.addContact({ name: '山頂的群', kind: 'group',
        members: [{ id: '${cA}', name: '小甲' }, { id: '${cB}', name: '小乙' }] }).id;
    })()`);
    await ev(`(function(){
      XZ.behaviorOf('${cA}').asChat = { on: false, pct: 30, minMin: 1, maxMin: 10, minN: 1, maxN: 1, grpPct: 18 };
      XZ.save();
      return 1;
    })()`);

    console.log('\n[1] asCfg：出厂 grpPct=18 ＋ 脏值 clamp');
    const cfg0 = await ev(`XZ.asCfg('${cA}').grpPct`);
    (cfg0 === 18 ? ok : no)('[1a] 出厂 grpPct=18', 'got ' + cfg0);
    const cfg1 = await ev(`(function(){
      XZ.asCfg('${cA}').grpPct = -5; var a = XZ.asCfg('${cA}').grpPct;
      XZ.asCfg('${cA}').grpPct = 250; var b = XZ.asCfg('${cA}').grpPct;
      XZ.asCfg('${cA}').grpPct = 18; XZ.asCfg('${cA}');
      return [a, b];
    })()`);
    (cfg1 && cfg1[0] === 0 && cfg1[1] === 100 ? ok : no)('[1b] clamp -5→0 / 250→100', JSON.stringify(cfg1));

    console.log('\n[2] asGroupSeats');
    const seatsA = await ev(`XZ.asGroupSeats('${cA}')`);
    (Array.isArray(seatsA) && seatsA.indexOf(gid) >= 0 ? ok : no)('[2a] 小甲的座位含这个群', JSON.stringify(seatsA));
    const seatsC = await ev(`XZ.asGroupSeats('${cC}')`);
    (Array.isArray(seatsC) && seatsC.length === 0 ? ok : no)('[2b] 外人没座位', JSON.stringify(seatsC));
    const seatsG = await ev(`XZ.asGroupSeats('${gid}')`);
    (Array.isArray(seatsG) && seatsG.length === 0 ? ok : no)('[2c] 群 id 自己没座位（群不占钟）', JSON.stringify(seatsG));

    console.log('\n[3][4] 落点掷 grpPct=100：落群 ＋ 取群专属');
    /* 三组卡：公用／绑甲的专属／绑群的专属。判 [4] 时把前两组停用，池里只剩群专属。 */
    const gPub = await ev(`(function(){
      var g = XZ.newGroup({ name: '公卡', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['公用卡AAA', '公用卡BBB']);
      return g.id;
    })()`);
    const gOwnA = await ev(`(function(){
      var g = XZ.newGroup({ name: '甲私', category: '主字卡', scope: 'own', contactId: '${cA}' });
      XZ.addCards(g.id, ['甲的私房话ZZZ']);
      return g.id;
    })()`);
    const gOwnG = await ev(`(function(){
      var g = XZ.newGroup({ name: '群私', category: '主字卡', scope: 'own', contactId: '${gid}' });
      XZ.addCards(g.id, ['群专属卡XYZ']);
      return g.id;
    })()`);
    const before = {
      g: await ev(`XZ.chat('${gid}').msgs.length`),
      a: await ev(`XZ.chat('${cA}').msgs.length`)
    };
    await ev(`(function(){
      XZ.setGroup('${gPub}', { off: true });
      XZ.setGroup('${gOwnA}', { off: true });
      XZ.behaviorOf('${cA}').asChat = { on: true, pct: 100, minMin: 1, maxMin: 1, minN: 1, maxN: 1, grpPct: 100 };
      XZ.data.asAt['${cA}'] = Date.now() - 1000;
      XZ.save();
      return 1;
    })()`);
    const r3 = await ev(`XZ.asTick()`);
    const gMsgs = await ev(`(function(){
      var ms = XZ.chat('${gid}').msgs;
      var m = ms[ms.length - 1] || {};
      return { n: ms.length, from: m.from, sender: m.sender, text: m.text };
    })()`);
    const aAfter = await ev(`XZ.chat('${cA}').msgs.length`);
    (r3 && r3.spoke === cA && gMsgs.n === before.g + 1 ? ok : no)('[3a] 到点开口落进群（非单聊）', JSON.stringify(r3) + ' 群账 ' + before.g + '→' + gMsgs.n);
    (gMsgs.from === 'ta' && gMsgs.sender === cA ? ok : no)('[3b] 署名＝开口这位（不随机抽）', JSON.stringify(gMsgs));
    /* 池里此刻只剩这一张卡；拼句会把同一张接几遍（cardsPerBubble），看包含 */
    (String(gMsgs.text).indexOf('群专属卡XYZ') >= 0 ? ok : no)('[4a] 正文取自绑给这个群的专属组（chat 语境读侧）', gMsgs.text);
    (aAfter === before.a ? ok : no)('[4b] 单聊无新账', before.a + '→' + aAfter);
    await ev(`(function(){
      XZ.setGroup('${gPub}', { off: false });
      XZ.setGroup('${gOwnA}', { off: false });
      return 1;
    })()`);

    console.log('\n[5] grpPct=0 反向：落回单聊');
    const mid = { g: await ev(`XZ.chat('${gid}').msgs.length`) };
    await ev(`(function(){
      XZ.asCfg('${cA}').grpPct = 0; XZ.asCfg('${cA}');
      XZ.data.asAt['${cA}'] = Date.now() - 1000;
      XZ.save();
      return 1;
    })()`);
    const r5 = await ev(`XZ.asTick()`);
    const aMsgs = await ev(`(function(){
      var ms = XZ.chat('${cA}').msgs;
      var m = ms[ms.length - 1] || {};
      return { n: ms.length, from: m.from, sender: m.sender || '', text: m.text };
    })()`);
    const gAfter = await ev(`XZ.chat('${gid}').msgs.length`);
    (r5 && r5.spoke === cA && aMsgs.n > before.a ? ok : no)('[5a] 落回自己的单聊', JSON.stringify(r5) + ' 单聊 ' + before.a + '→' + aMsgs.n);
    (!aMsgs.sender ? ok : no)('[5b] 单聊不署 sender', aMsgs.sender);
    (gAfter === mid.g ? ok : no)('[5c] 群账没动', mid.g + '→' + gAfter);

    console.log('\n[6] asSpeak 直调群：sender ＋ 横幅前缀');
    /* 聊天页上 notifyFor 才是横幅的口（正看着这一位会被「会话级判据」压掉，
       但 o 在进 notifyFor 之前已经拼好）——两口都抓，断言 payload 本身。 */
    const cap6 = await ev(`(function(){
      var caught = [];
      var os = XZ.notify.send, of = XZ.notifyFor;
      XZ.notify.send = function (o) { caught.push({ title: o && o.title, body: o && o.body }); return os && os.apply(this, arguments); };
      XZ.notifyFor = function (v, o) { caught.push({ title: o && o.title, body: o && o.body }); return of && of.call(this, v, o); };
      try { XZ.asSpeak('${cA}', ['主动群言一句'], '${gid}'); } finally { XZ.notify.send = os; XZ.notifyFor = of; }
      var ms = XZ.chat('${gid}').msgs;
      var m = ms[ms.length - 1];
      return { caught: caught, sender: m && m.sender, text: m && m.text };
    })()`);
    (cap6 && cap6.sender === cA && cap6.text === '主动群言一句' ? ok : no)('[6a] asSpeak 显式 sender', JSON.stringify(cap6).slice(0, 120));
    (cap6 && cap6.caught.some(function (o) { return o.title === '山頂的群' && String(o.body).indexOf('小甲：') === 0; }) ? ok : no)('[6b] 横幅 title=群名、body 前缀成员名', JSON.stringify(cap6.caught));

    console.log('\n[7] #577 反向：绑甲的专属，乙在群里抽不到');
    const t7 = await ev(`(function(){
      var pa = XZ.pool('main', '${cA}', '${gid}');
      var pb = XZ.pool('main', '${cB}', '${gid}');
      var solo = XZ.pool('main', '${cB}');
      return {
        aHas: pa.indexOf('甲的私房话ZZZ') >= 0,
        bNo: pb.indexOf('甲的私房话ZZZ') < 0,
        gHas: pb.indexOf('群专属卡XYZ') >= 0,
        soloNo: solo.indexOf('群专属卡XYZ') < 0 && solo.indexOf('甲的私房话ZZZ') < 0
      };
    })()`);
    (t7 && t7.aHas ? ok : no)('[7a] 甲自己抽得到绑甲的专属', JSON.stringify(t7));
    (t7 && t7.bNo ? ok : no)('[7b] 乙抽不到绑甲的专属（#577 收窄）', JSON.stringify(t7));
    (t7 && t7.gHas ? ok : no)('[7c] 乙抽得到绑群的专属（群支）', JSON.stringify(t7));
    (t7 && t7.soloNo ? ok : no)('[7d] 乙的单聊两本都抽不到', JSON.stringify(t7));

    console.log('\n[8] 回复设置 UI：#stAsGrp');
    await ev(`(function(){ XZ.data.activeChat='${cA}';XZ.asCfg('${cA}').grpPct = 18; XZ.save(); return 1; })()`);
    await ev(`XZ.openTaPanel()`);
    (await until(`!!document.querySelector('.sheet-full #stAsGrp')`) ? ok : no)('[8a] 行体里有「落进群聊的概率」');
    const t8 = await ev(`(function(){
      var el = document.querySelector('.sheet-full #stAsGrp');
      var v0 = el.value;
      el.value = '66';
      el.dispatchEvent(new Event('change', { bubbles: true }));
      var v1 = XZ.asCfg('${cA}').grpPct;
      el.value = '250';
      el.dispatchEvent(new Event('change', { bubbles: true }));
      var v2 = XZ.asCfg('${cA}').grpPct;
      var sumTxt = (document.querySelector('.sheet-full') || document.body).textContent.indexOf('群 100%') >= 0;
      return { v0: v0, v1: v1, v2: v2, sumTxt: sumTxt };
    })()`);
    (t8 && t8.v0 === '18' ? ok : no)('[8b] 输入初值=现值 18', JSON.stringify(t8));
    (t8 && t8.v1 === 66 && t8.v2 === 100 ? ok : no)('[8c] 改档落盘＋越界 clamp 66→100', JSON.stringify(t8));
    (t8 && t8.sumTxt ? ok : no)('[8d] 行摘要带「群 N%」');
    await ev(`XZ.closeSheet()`); await sleep(200);

    console.log('\n[9] 字卡库 UI（群会话）：改专属绑到群');
    await ev(`(function(){ XZ.data.activeChat = '${gid}'; XZ.save(); return 1; })()`);
    await ev(`location.hash = '#/cards'`);
    await until(`location.hash.indexOf('#/cards') === 0 && !!document.querySelector('.lib-row[data-g]')`, 8000);
    /* 群私是专属组：先切到专属书再点它那行（data-g 定位，别靠行序） */
    await mouseClick(`.lib-tab[data-s="own"]`);
    await until(`!!document.querySelector('.lib-row[data-g="${gOwnG}"]')`, 8000);
    await mouseClick(`.lib-row[data-g="${gOwnG}"]`);
    await until(`!!document.querySelector('#lgSet')`, 8000);
    await mouseClick(`#lgSet`);
    await until(`!!document.querySelector('#gsScopeSeg')`, 8000);
    const t9a = await ev(`(function(){
      var sheet = document.querySelector('.sheet-ovl') || document.body;
      var seg = sheet.querySelector('#gsScopeSeg');
      return {
        has: !!seg,
        n: seg ? seg.querySelectorAll('[data-v]').length : 0,
        ownOn: !!(seg && seg.querySelector('[data-v="own"].on')),
        hintP: !!sheet.querySelector('p.hint')
      };
    })()`);
    (t9a && t9a.has && t9a.n === 3 && t9a.ownOn ? ok : no)('[9a] 群会话下专属组有真正的三本书切换', JSON.stringify(t9a).slice(0, 120));
    await mouseClick(`#gsScopeSeg [data-v="public"]`);
    await sleep(300);
    const t9c = await ev(`(function(){
      var g = XZ.groupById('${gOwnG}');
      return { scope: g.scope, contactId: g.contactId };
    })()`);
    (t9c && t9c.scope === 'public' && !t9c.contactId ? ok : no)('[9c] 专属→转公用（点的是「公用」）', JSON.stringify(t9c));
    /* 新 UI 选公用后设置层不自动关；关掉它，回到组视图再切公用书。 */
    await ev(`XZ.closeSheet()`); await sleep(200);
    await until(`!!document.querySelector('#lgBack')`, 8000);
    await mouseClick(`#lgBack`);
    await until(`!!document.querySelector('.lib-tab[data-s="public"]')`, 8000);
    await mouseClick(`.lib-tab[data-s="public"]`);
    await until(`!!document.querySelector('.lib-row[data-g="${gOwnG}"]')`, 8000);
    await mouseClick(`.lib-row[data-g="${gOwnG}"]`);
    await until(`!!document.querySelector('#lgSet')`, 8000);
    await mouseClick(`#lgSet`);
    await until(`!!document.querySelector('#gsScopeSeg')`, 8000);
    const t9b = await ev(`(function(){
      var sheet = document.querySelector('.sheet-ovl') || document.body;
      var seg = sheet.querySelector('#gsScopeSeg');
      return { has: !!seg, publicOn: !!(seg && seg.querySelector('[data-v="public"].on')) };
    })()`);
    (t9b && t9b.has && t9b.publicOn ? ok : no)('[9b] 公用组设置能改专属（分段在位）', JSON.stringify(t9b));
    await mouseClick(`#gsScopeSeg [data-v="own"]`);
    /* 2026-12-01 起「改专属」先挑人再落账；群会话的绑定列表末尾补了「这个群」一行。 */
    await until(`!!document.querySelector('[data-bind="${gid}"]')`, 4000);
    const bindRow = await ev(`(function(){
      var b = document.querySelector('[data-bind="${gid}"]');
      var row = b ? b.closest('.row') : null;
      return { txt: row ? row.textContent : '' };
    })()`);
    (bindRow && bindRow.txt.indexOf('这个群') >= 0 ? ok : no)('[9b2] 绑定列表里有「这个群」', JSON.stringify(bindRow).slice(0, 120));
    await mouseClick(`[data-bind="${gid}"]`);
    await sleep(300);
    const t9d = await ev(`(function(){
      var g = XZ.groupById('${gOwnG}');
      return { scope: g.scope, contactId: g.contactId };
    })()`);
    (t9d && t9d.scope === 'own' && t9d.contactId === gid ? ok : no)('[9d] 改专属真绑到群 id', JSON.stringify(t9d));
    await ev(`XZ.closeSheet()`); await sleep(200);

    console.log('\n[10] 日程/状态库守卫（群会话）');
    await ev(`XZ.openMiscLib('status')`);
    await until(`!!document.querySelector('.sheet-full #stgBooksRow')`, 8000);
    const t10a = await ev(`(function(){
      var sheet = document.querySelector('.sheet-ovl') || document.body;
      var hint = sheet.querySelector('#stgGrpHint');
      return { btns: sheet.querySelectorAll('#stgBooksRow button').length, hintHidden: hint ? hint.hidden : null };
    })()`);
    (t10a && t10a.btns === 1 ? ok : no)('[10a] 状态库群会话：专属 chip 不摆', JSON.stringify(t10a));
    (t10a && t10a.hintHidden === false ? ok : no)('[10b] 状态库 hint 显');
    await ev(`XZ.closeSheet()`); await sleep(200);
    await ev(`XZ.openDlLib()`);
    await until(`!!document.querySelector('.sheet-full #dlBooksRow')`, 8000);
    const t10b = await ev(`(function(){
      var sheet = document.querySelector('.sheet-ovl') || document.body;
      var hint = sheet.querySelector('#dlGrpHint');
      return { btns: sheet.querySelectorAll('#dlBooksRow button').length, hintHidden: hint ? hint.hidden : null };
    })()`);
    (t10b && t10b.btns === 1 ? ok : no)('[10c] 日程库群会话：专属 chip 不摆', JSON.stringify(t10b));
    (t10b && t10b.hintHidden === false ? ok : no)('[10d] 日程库 hint 显');
    await ev(`XZ.closeSheet()`); await sleep(200);
    /* 单聊反向 */
    await ev(`(function(){ XZ.data.activeChat = '${cA}'; XZ.save(); return 1; })()`);
    await ev(`XZ.openMiscLib('status')`);
    await until(`!!document.querySelector('.sheet-full #stgBooksRow')`, 8000);
    const t10c = await ev(`(function(){
      var sheet = document.querySelector('.sheet-ovl') || document.body;
      var hint = sheet.querySelector('#stgGrpHint');
      return { btns: sheet.querySelectorAll('#stgBooksRow button').length, hintHidden: hint ? hint.hidden : null };
    })()`);
    (t10c && t10c.btns === 2 && t10c.hintHidden === true ? ok : no)('[10e] 单聊反向：两 chip、hint 隐', JSON.stringify(t10c));
    await ev(`XZ.closeSheet()`); await sleep(200);

    console.log('\n[11] 删群转公用');
    await ev(`XZ.delContact('${gid}')`);
    const t11 = await ev(`(function(){
      var g = XZ.groupById('${gOwnG}');
      return { scope: g.scope, contactId: g.contactId || '' };
    })()`);
    (t11 && t11.scope === 'public' && t11.contactId === '' ? ok : no)('[11a] 删群后绑群组转公用', JSON.stringify(t11));

    console.log('\n[12] 刷新持久');
    await send('Page.reload', {}); await sleep(2500);
    for (let i = 0; i < 40; i++) { if (await ev('!!(window.XZ && document.querySelector("#chatList"))').catch(() => false)) break; await sleep(250); }
    const t12 = await ev(`(function(){
      var g = XZ.groupById('${gOwnG}');
      return { grpPct: XZ.asCfg('${cA}').grpPct, scope: g.scope };
    })()`);
    (t12 && t12.grpPct === 100 && t12.scope === 'public' ? ok : no)('[12a] grpPct 与转公用都落了盘', JSON.stringify(t12));

    console.log('\n控制台异常：' + (errs.length ? errs.join(' | ') : '无'));
    (errs.length === 0 ? ok : no)('[13] 无控制台异常', String(errs.length));
  } catch (e) {
    no('流程中断', e && e.message);
    console.log(e && e.stack);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    console.log('\n==============================');
    console.log('PASS ' + pass.length + ' / FAIL ' + fail.length);
    if (fail.length) { console.log('失败项：\n  - ' + fail.join('\n  - ')); process.exitCode = 1; }
    try { process.exit(0); } catch (e) {}
  }
})();
