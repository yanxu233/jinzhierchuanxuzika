/* ===========================================================
   _smoke_continue_say.cjs — 「让对方继续说」点顶部昵称触发（2026-11-18）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_continue_say.cjs（CDP，需 Chrome）

   言字卡 continueChat 同口径搬进序字卡：唯一入口＝点聊天页顶部 TA 的名字。
   csNormal 关（出厂）＝立即快速回**一条**；开＝按正常回复时间与条数；
   在途再点＝记一笔，这一封落地后补一轮（点了没反应是零容忍一族）。

   量这些（带反向对照）：
   0. **真手指能不能点到名字**（2026-11-19 用户实报「点顶部昵称什么反应也没有」）：
      .cx-hero 是 pointer-events:none，名牌没显式写 auto 就继承 none——手型与 title 都挂着，
      真按下去却穿到下面的消息上。程序调 el.click() 绕得过 pointer-events，所以这一节
      必须走 elementFromPoint ＋ Input.dispatchMouseEvent，不能再用 el.click() 充数。
      反向对照：把 pointer-events 按回 none（复刻旧 CSS 的形状）→ 命中不是名字、真点没话。
   1. 出厂（csTriggerName 开）：名字有手型与提示；点一下 → 1~4 秒内 TA 落**一条**话（封顶生效）。
   2. 反向对照 a（入口关 csTriggerName=false）：手型/提示摘掉；点一下 2.5 秒内**没有**任何新话。
   3. 反向对照 b（csNormal 开）：回复速度拉到 2.5~3 秒——1.8 秒时还没落（快速档那时早该到了），
      5.5 秒前落下来＝真按正常回复时间在等，不是走的快速档。
   4. 反向对照 c（在途记一笔）：第一封在途 1.5 秒后再点（过了 1.2s 防重入闸），
      两封**都**落地＝补轮生效；只落一封＝这条量具直接红。
   5. planReply 封顶单测：bubbles=5 时 planReply(1) 60 次全 1 条；planReply() 不给 cap 照旧能多条。
   6. 行为面板那一行在：（2026-11-19 用户报「根本没有这个功能」——行得画出来、开关能关、
      关掉就必须真不触发，不许只画个样子）。
      2026-12-03 用户：「需要在回复设置里新增，可以切换这个功能的模式，是立即发送消息，
      还是切换为按回复时长」——回法从参数区里那枚复选框搬到行上常驻的两段开关
      （.ta-seg#csNormal，立即回一条 / 按回复时长）。这里守：它是行的直接子层、
      两枚都写着、独占一行、320 宽下仍一行写完、真点点得动、档位真落进 csNormal。
   6b. 320 宽最窄一档：两枚胶囊都不折行、整枚不越右缘（别把行名挤成一字一行）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-continue-say-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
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
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    await nav();
    /* 开局清干净：主档镜像（localStorage）＋ IndexedDB 正本（archClear）
       ＋ 年轮备份（vaultClear）。
       2026-12-03：只清 localStorage 的话，IDB 里的年轮会让 boot 判成
       「主档与快照都没了，但另一份本机备份还在」，每拍弹一次
       「找到更早的自动备份」确认框——它盖住顶栏，[0] 量不到昵称、
       回复设置面板里真点也落在它身上。 */
    await ev(`(async function(){
      localStorage.clear();
      try { if (XZ.archClear) await XZ.archClear(); } catch (e) {}
      try { if (XZ.vaultClear) await XZ.vaultClear(); } catch (e) {}
      return true;
    })()`);
    await nav();

    /* 出厂档收干随机性：凡是会自己往聊天里塞话的，一律先掐掉——
       拍一拍、多字卡、图文并发、颜文字、引用、撤回补发、已读不回、话没说出口、
       主动开口、自动红包，全关。不然一轮里 TA 自己冒一句，
       「点了没反应」「1.8 秒时还没落」这两条反向对照就会误红（2026-11-19 踩过：
       撤回补发在 1.5~3.5 秒后补一句，正好落进 2.5 秒窗口）。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.bubbles = 1;
      s.rnProb = 0; s.strayProb = 0;
      s.rcProb = 0; s.rcRefix = 0;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0;
      s.kaomojiProb = 0; s.quoteProb = 0; s.tsOn = false; s.stkLikePct = 0;
      if (s.mail) s.mail.on = false;
      XZ.permSetMany({ rpAuto: false, dlAuto: false, glyph: false, box: false });
      if (XZ.asCfg) { var a = XZ.asCfg(); a.on = false; s.asChat = a; }
      if (XZ.multiCfg) { var m = XZ.multiCfg(); m.on = false; s.multiCard = m; }
      XZ.touch();
    })()`);
    /* 主字卡也要有一组（2026-11-21 补，出厂空库同批）：pool 为空时 planReply 返回
       空数组＝一条都不落，下面「真点一下就落话」整段全是空断言。给几句普通话。 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '日常', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['嗯嗯，我在听。', '那后来呢？', '今天也想见你。']);
      XZ.touch();
    })()`);
    await sleep(300);
    /* 开屏（#boot）盖满整屏，撤干净之前 elementFromPoint 摸到的是它，不是名字。 */
    for (let i = 0; i < 30; i++) {
      const gone = await ev(`(function(){ var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none' || +s.opacity===0; })()`);
      if (gone) break;
      await sleep(300);
    }

    /* 真时钟过了 23 点：新档会按 ask 档弹夜间免打扰问询（.confirm 盖住名字）。
       量的是昵称点击，不是这个弹窗——先把它关掉（「先不用」）。
       2026-12-03：这里原来兜底点「最后那枚按钮」——本机年轮备份的提示
       （找到更早的自动备份，末枚是「查看备份」）会被误点，弹出一整页备份面板
       盖住聊天页顶栏，[0] 与后面的面板量具全红。兜底只点取消类文案，
       其它一律不点；再顺手收掉可能残留的整页面板（下面 clearOverlays 同一副）。 */
    const clearOverlays = () => ev(`(function(){
      var log = { clicked: [], sheets: 0, hello: false };
      for (var i = 0; i < 8; i++) {
        var c = document.querySelector('.confirm'); if (!c) break;
        var bs = [].slice.call(c.querySelectorAll('button'));
        /* 取消钮：标准确认框里就是 data-r="0"（见 XZ.confirm）。
           文案兜底时先压掉半角空格——取消键的文案本身带空格（'再 想 想'）。
           ⚠ 这段跑在 ev() 的模板字符串里：别写正则的 \s 转义，
             模板里会退化成 s，'再 想 想' 永远匹配不上（2026-12-03 踩过）。 */
        var b = bs.filter(function (x) {
          if (x.getAttribute('data-r') === '0') return true;
          return /再想想|先不用|别再问我|不用了|取消|关闭|知道了/.test(String(x.textContent || '').split(' ').join(''));
        })[0];
        if (!b) break;
        log.clicked.push(String(b.textContent || '').split(' ').join(''));
        b.click();
      }
      /* 开屏公告卡（z 110）压在回复设置面板（z 100）上面：不点掉它，
         面板里真点会落在 .hello-bd 上（2026-12-03 量具在这里逮到过）。 */
      var hb = document.querySelector('.hello .hello-ok') || document.querySelector('.hello .hello-x');
      if (hb) { hb.click(); log.hello = true; }
      /* 残留的整页面板（备份库/存储页…）收掉：量 [0] 与开回复设置前都要干净。 */
      try {
        if (document.querySelector('.sheet, .ov') && XZ.closeSheet) { XZ.closeSheet(); log.sheets++; }
      } catch (e) {}
      log.left = !!document.querySelector('.confirm');
      return log;
    })()`);
    await clearOverlays();
    await sleep(150);
    const taCount = () => ev(`(function(){
      var c = XZ.data.chats[XZ.contactId()];
      var m = (c && c.msgs) || [];
      var n = 0;
      for (var i = 0; i < m.length; i++) if (m[i].from === 'ta') n++;
      return n;
    })()`);
    const nameState = () => ev(`(function(){
      var el = document.querySelector('#cxName');
      if (!el) return { missing: true };
      return {
        cursor: getComputedStyle(el).cursor,
        title: el.title || '',
        csOn: el.classList.contains('cs-on')
      };
    })()`);
    const clickName = () => ev(`(function(){ var el = document.querySelector('#cxName'); if (el) el.click(); return true; })()`);
    /* 名字正中那一点：真手指落在谁身上。取 75% 高度处——上缘那 7px 被头像压着，
       那里本来就该归头像（点头像开名片）。 */
    const nameHit = () => ev(`(function(){
      var el=document.querySelector('#cxName');
      if(!el) return {missing:true};
      var r=el.getBoundingClientRect();
      var x=r.left+r.width/2, y=r.top+r.height*0.75;
      var h=document.elementFromPoint(x,y);
      var cf = h && h.closest ? h.closest('.confirm') : null;
      return {x:x, y:y, hit:h?(h.id||h.className||h.tagName):'',
        hitHTML: h ? String(h.outerHTML||'').slice(0,160) : '',
        hello: !!document.querySelector('.hello'),
        confirm: cf ? cf.textContent.replace(/\s+/g,' ').slice(0,120) : '',
        ok:!!(h && (h===el || (h.closest && h.closest('#cxName'))))};
    })()`);
    const realClick = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };

    console.log('\n[0] 真手指：名字得能点到（光挂 cursor:pointer 不算数）');
    /* 年轮备份的提示是延后弹的（存档写下去之后才判「主档没了但备份还在」），
       上面那一拍不一定赶上；量之前再清一次，免得它的整页面板压在顶栏上。 */
    await clearOverlays();
    await sleep(250);
    /* 那个提示可能刚好在「清完」和「量」之间落下来：量不到就再清一拍，
       最多 3.5 秒。清完还是量不到＝真被别的东西挡了，照常红。 */
    const cleanLog = [];
    let hit = await nameHit();
    for (let i = 0; i < 10 && hit.ok !== true; i++) {
      cleanLog.push(await clearOverlays());
      await sleep(300);
      hit = await nameHit();
    }
    if (cleanLog.length) hit.cleanLog = cleanLog;
    ok('elementFromPoint 命中昵称', hit.ok === true, JSON.stringify(hit));
    let before0 = await taCount();
    await realClick(hit.x, hit.y);
    let got0 = 0;
    for (let i = 0; i < 20; i++) {
      await sleep(250);
      got0 = (await taCount()) - before0;
      if (got0 > 0) break;
    }
    ok('真点一下 TA 就落了话', got0 === 1, '新增 ' + got0 + ' 条');
    /* 反向对照：把 pointer-events 按回 none（复刻「名牌继承 hero 的 none」那版旧 CSS）。
       ⚠ v163 起整枚 .cx-namecard 都是可点区（名字只是它里面的一行字）：
         只摘 #cxName 的 pointer-events，命中会落到父层胶囊上，照样触发——
         那不是旧病复发，是这枚对照写旧了。要复刻旧形状就摘胶囊。 */
    /* 两层都要摘：CSS 里 `.cx-name.cs-on{pointer-events:auto}` 会盖过父层的 none。 */
    await ev(`(function(){
      var c=document.querySelector('.cx-namecard'); if(c) c.style.pointerEvents='none';
      var n=document.querySelector('#cxName'); if(n) n.style.pointerEvents='none';
    })()`);
    const hitRev = await nameHit();
    ok('反向：pointer-events 摘掉后命中不再是昵称', hitRev.ok === false, JSON.stringify(hitRev));
    before0 = await taCount();
    await realClick(hitRev.x, hitRev.y);
    await sleep(2200);
    ok('反向：那样点下去没有新话', (await taCount()) === before0, 'before=' + before0);
    await ev(`(function(){
      var c=document.querySelector('.cx-namecard'); if(c) c.style.pointerEvents='';
      var n=document.querySelector('#cxName'); if(n) n.style.pointerEvents='';
    })()`);
    await sleep(200);

    console.log('\n[1] 出厂（入口开 · 快速一条）：点昵称 → TA 很快落一条');
    let st = await nameState();
    ok('名字有可点态（cursor:pointer）', st.cursor === 'pointer', JSON.stringify(st));
    ok('名字有提示（title 含「继续说」）', /继续说/.test(st.title), st.title);
    let before = await taCount();
    await clickName();
    let got1 = -1;
    for (let i = 0; i < 24; i++) {          /* 最多 6 秒 */
      await sleep(250);
      const n = await taCount();
      if (n > before) { got1 = n - before; break; }
    }
    ok('TA 落了话', got1 >= 1, '新增 ' + got1 + ' 条');
    ok('快速档只回一条（planReply(1) 封顶）', got1 === 1, '新增 ' + got1 + ' 条');

    console.log('\n[2] 反向对照 a：入口关（csTriggerName=false）→ 点了没话');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).csTriggerName = false; XZ.touch(); })()`);
    await sleep(300);
    st = await nameState();
    ok('手型已摘（cursor 不再是 pointer）', st.cursor !== 'pointer', JSON.stringify(st));
    ok('提示已摘', !st.title, JSON.stringify(st));
    before = await taCount();
    await clickName();
    await sleep(2500);
    ok('反向：2.5 秒内没有新话', (await taCount()) === before, 'before=' + before);
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).csTriggerName = true; XZ.touch(); })()`);
    await sleep(300);

    console.log('\n[3] 反向对照 b：csNormal 开＝按正常回复时间等（2.5~3 秒）');
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).csNormal = true;
      XZ.behaviorOf(XZ.contactId()).replyMin = 2.5;
      XZ.behaviorOf(XZ.contactId()).replyMax = 3;
      XZ.touch();
    })()`);
    await sleep(300);
    before = await taCount();
    await clickName();
    await sleep(1800);
    const midCount = await taCount();
    ok('反向：1.8 秒时还没落（快速档那时早该到了）', midCount === before, 'before=' + before + ' mid=' + midCount);
    let got3 = -1;
    for (let i = 0; i < 24; i++) {
      await sleep(250);
      const n = await taCount();
      if (n > before) { got3 = n - before; break; }
    }
    ok('正常档一封落地（bubbles=1 → 一条）', got3 === 1, '新增 ' + got3 + ' 条');

    console.log('\n[4] 反向对照 c：在途再点＝记一笔，落地后补一轮');
    before = await taCount();
    await clickName();                       /* 第一封：2.5~3 秒后落 */
    await sleep(1500);                       /* 过了 1.2s 防重入闸，仍在途 */
    await clickName();                       /* 记一笔 */
    let got4 = -1;
    for (let i = 0; i < 40; i++) {           /* 最多 10 秒 */
      await sleep(250);
      const n = await taCount();
      if (n > before) { got4 = n - before; break; }
    }
    /* 等补轮那封也落 */
    for (let i = 0; i < 24 && got4 < 2; i++) {
      await sleep(250);
      const n = await taCount();
      got4 = n - before;
    }
    ok('两封都落（第一封＋补的一封）', got4 === 2, '新增 ' + got4 + ' 条');
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).csNormal = false;
      XZ.behaviorOf(XZ.contactId()).replyMin = 1;
      XZ.behaviorOf(XZ.contactId()).replyMax = 6;
      XZ.touch();
    })()`);
    await sleep(300);

    console.log('\n[5] planReply 封顶单测（不点屏，直接量函数）');
    const capTest = await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).bubbles = 5;
      var bad = 0, wide = 0;
      for (var i = 0; i < 60; i++) if (XZ.planReply(1).length !== 1) bad++;
      for (var i = 0; i < 60; i++) { var n = XZ.planReply().length; if (n < 1 || n > 5) wide++; }
      return { bad: bad, wide: wide };
    })()`);
    ok('bubbles=5 时 planReply(1) 60 次全 1 条', capTest.bad === 0, JSON.stringify(capTest));
    ok('不给 cap 照旧 1~5 条', capTest.wide === 0, JSON.stringify(capTest));

    console.log('\n[6] 行为面板那一行：「点名字让 TA 接着说」在、开关真管用');
    await clearOverlays();
    await sleep(200);
    await ev(`XZ.openTaPanel()`);
    await sleep(500);
    const panel = await ev(`(function(){
      var row=document.querySelector('.ta-row[data-ta="cont"]');
      var names=Array.prototype.map.call(document.querySelectorAll('.ta-row .ta-k b'),function(b){return b.textContent;});
      if(!row) return {missing:true, names:names};
      var sw=row.querySelector('#csName');
      var sum=(row.querySelector('.ta-sum')||{}).textContent||'';
      /* 2026-12-03：回法从「点开行才露的复选框」搬到行上常驻的两段开关。
         量具这里守新口径：它得在行的直接子层、独占一行、两枚都写着、出厂第一档 on；
         并且不再有参数区（body）——旧复选框那格被这枚 seg 接管（id 仍叫 csNormal）。 */
      var seg=row.querySelector('.ta-seg#csNormal');
      var btns=seg?Array.prototype.map.call(seg.querySelectorAll('button[data-v]'),function(b){
        return {v:b.getAttribute('data-v'),t:(b.textContent||'').trim(),on:b.classList.contains('on')};
      }):[];
      var sr=seg?seg.getBoundingClientRect():null, rr=row.getBoundingClientRect();
      return {
        named: names.indexOf('点名字让 TA 接着说') >= 0,
        sw: !!sw, swChecked: !!(sw && sw.checked),
        sum: sum,
        seg: !!seg,
        inRow: !!(seg && seg.parentNode === row),
        noOldBox: !row.querySelector('input#csNormal'),
        noBody: !row.querySelector('.ta-body'),
        btns: btns,
        segW: sr?Math.round(sr.width):0,
        rowW: Math.round(rr.width)
      };
    })()`);
    ok('面板里有这一行', panel.named === true, JSON.stringify(panel.names || panel));
    ok('行尾开关在且出厂是开', panel.sw === true && panel.swChecked === true, JSON.stringify(panel));
    ok('摘要说的是「这样选之后会怎样」（不复读档位名）', /点完马上答一句/.test(panel.sum || ''), panel.sum);
    ok('回法在行上常驻（.ta-seg#csNormal 是行的直接子层）',
      panel.seg === true && panel.inRow === true, JSON.stringify(panel));
    ok('两段写着「立即回一条 / 按回复时长」，出厂第一档 on',
      panel.btns.length === 2 && panel.btns[0].t === '立即回一条' && panel.btns[1].t === '按回复时长' &&
      panel.btns[0].on === true && panel.btns[1].on === false, JSON.stringify(panel.btns));
    ok('不再是「点开行才露的复选框」：无 input#csNormal、无参数区',
      panel.noOldBox === true && panel.noBody === true, JSON.stringify(panel));
    ok('独占一行（宽度≈行宽，320 下也不挤成一字一行）',
      panel.rowW > 0 && Math.abs(panel.segW - panel.rowW) <= 6,
      'seg=' + panel.segW + ' row=' + panel.rowW);
    /* 320 宽（最窄一档）再量一遍：两枚都得一行写完、不出行、不出右缘。
       判行数用 Range 的 client rects——button 的 scrollWidth 只说横向溢出，
       文字折行是纵向的，量不出来。 */
    console.log('\n[6b] 320 宽：两段开关不折行、不越界');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    const narrow = await ev(`(function(){
      var seg=document.querySelector('.ta-row[data-ta="cont"] .ta-seg#csNormal');
      var row=seg&&seg.closest('.ta-row');
      if(!seg||!row) return {missing:true};
      var rr=row.getBoundingClientRect(), sr=seg.getBoundingClientRect();
      var btns=[].slice.call(seg.querySelectorAll('button[data-v]')).map(function(b){
        var r=document.createRange(); r.selectNodeContents(b);
        var tops={}, n=0;
        [].slice.call(r.getClientRects()).forEach(function(x){ var k=Math.round(x.top); if(!tops[k]){tops[k]=1;n++;} });
        return {t:(b.textContent||'').trim(), lines:n, w:Math.round(b.getBoundingClientRect().width)};
      });
      return {
        segW:Math.round(sr.width), rowW:Math.round(rr.width),
        right:Math.round(sr.right), vw:innerWidth, btns:btns
      };
    })()`);
    ok('320：开关还在行的整行宽里、不越右缘',
      !narrow.missing && Math.abs(narrow.segW - narrow.rowW) <= 6 && narrow.right <= narrow.vw,
      JSON.stringify(narrow));
    ok('320：两枚都一行写完（各 lines=1）、宽度够',
      !narrow.missing && narrow.btns.length === 2 && narrow.btns[0].lines === 1 && narrow.btns[1].lines === 1 &&
      narrow.btns[0].w >= 96 && narrow.btns[1].w >= 96, JSON.stringify(narrow.btns));
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    /* 点「按回复时长」→ 真写进 csNormal，摘要与 .on 当场跟上；再点回来复原。
       坐标那一点先问 elementFromPoint：被公告卡/延后弹的确认框盖住就不点
       （真点上别的东西会读出「点了没反应」的假象），清掉再量，最多试 5 拍。 */
    let modeHit = { missing: true };
    for (let i = 0; i < 5; i++) {
      modeHit = await ev(`(function(){
        var seg=document.querySelector('.ta-row[data-ta="cont"] .ta-seg#csNormal');
        if(!seg) return {missing:true};
        var b=Array.prototype.filter.call(seg.querySelectorAll('button[data-v]'),function(x){return x.getAttribute('data-v')==='normal';})[0];
        if(!b) return {missing:true};
        var r=b.getBoundingClientRect();
        var x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
        var h=document.elementFromPoint(x,y);
        return {x:x, y:y, hit:h?(h.id||h.className||h.tagName):'',
          hitHTML:h?String(h.outerHTML||'').slice(0,140):'',
          inSeg:!!(h && (h===b || (b.contains && b.contains(h)) || (h.closest && h.closest('.ta-seg#csNormal'))))};
      })()`);
      if (modeHit.inSeg === true) break;
      await clearOverlays();
      await sleep(300);
    }
    if (modeHit.inSeg === true) await realClick(modeHit.x, modeHit.y);
    await sleep(350);
    const modeOn = await ev(`(function(){
      var row=document.querySelector('.ta-row[data-ta="cont"]');
      var seg=row&&row.querySelector('.ta-seg#csNormal');
      var on=seg?Array.prototype.filter.call(seg.querySelectorAll('button[data-v]'),function(x){return x.classList.contains('on');}).map(function(x){return x.getAttribute('data-v');}):[];
      return {v:XZ.behaviorOf(XZ.contactId()).csNormal, on:on, sum:((row&&row.querySelector('.ta-sum'))||{}).textContent||''};
    })()`);
    ok('点「按回复时长」写进 settings.csNormal=true', modeOn.v === true, JSON.stringify({ hit: modeHit, res: modeOn }));
    ok('选中态与摘要跟着换', modeOn.on.length === 1 && modeOn.on[0] === 'normal' && /照「回话节奏」等/.test(modeOn.sum), JSON.stringify(modeOn));
    await ev(`(function(){
      var seg=document.querySelector('.ta-row[data-ta="cont"] .ta-seg#csNormal');
      var b=seg&&Array.prototype.filter.call(seg.querySelectorAll('button[data-v]'),function(x){return x.getAttribute('data-v')==='fast';})[0];
      if(b) b.click();
    })()`);
    await sleep(300);
    const modeBack = await ev(`(function(){
      var s=XZ.behaviorOf(XZ.contactId());
      return {v:s.csNormal, saved:!!(XZ.data.settings.byCid[XZ.contactId()]&&XZ.data.settings.byCid[XZ.contactId()].csNormal===false)};
    })()`);
    ok('点回「立即回一条」＝csNormal=false 并落档', modeBack.v === false && modeBack.saved === true, JSON.stringify(modeBack));
    /* 关掉 → 真不触发（不是只把开关画成灰） */
    await ev(`(function(){
      var sw=document.querySelector('.ta-row[data-ta="cont"] #csName');
      sw.checked=false; sw.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await sleep(300);
    const offState = await ev(`({v:XZ.behaviorOf(XZ.contactId()).csTriggerName})`);
    ok('关掉写进 settings.csTriggerName=false', offState.v === false, JSON.stringify(offState));
    await ev(`XZ.closeSheet()`);
    await sleep(400);
    const stOff = await nameState();
    ok('关掉后名字摘掉可点态', stOff.cursor !== 'pointer' && !stOff.csOn, JSON.stringify(stOff));
    let before6 = await taCount();
    const hit6 = await nameHit();
    await realClick(hit6.x, hit6.y);
    await sleep(2200);
    ok('关掉后真点也没话', (await taCount()) === before6, 'before=' + before6);
    /* 开回来：面板再点一下 → 名字又能点 */
    await ev(`(function(){ if(!document.querySelector('.ta-row[data-ta="cont"]')) XZ.openTaPanel(); })()`);
    await sleep(400);
    await ev(`(function(){
      var sw=document.querySelector('.ta-row[data-ta="cont"] #csName');
      sw.checked=true; sw.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await sleep(300);
    await ev(`XZ.closeSheet()`);
    await sleep(400);
    const stOn = await nameState();
    ok('开回来名字恢复可点态', stOn.cursor === 'pointer' && stOn.csOn === true, JSON.stringify(stOn));

    /* ---- [7] 整枚名牌都点得动（2026-11-28 用户报「点昵称无法触发」） ----
       v156 把名字与天气合成 .cx-namecard 之后，可点区域没跟着长：实心胶囊 67×42，
       pointer-events:auto 只有里面 38×15 那行字，观众去点的 padding 全穿到消息上。
       这里按「观众真正会点的地方」量：胶囊左内距／下内距各按一下，都得落话。 */
    console.log('\n[7] 整枚名牌（名字＋天气那层胶囊）都点得动');
    const cardGeo = await ev(`(function(){
      var c=document.querySelector('.cx-namecard'), n=document.querySelector('#cxName');
      if(!c) return {missing:true};
      var r=c.getBoundingClientRect(), nr=n.getBoundingClientRect();
      function hit(x,y){ var e=document.elementFromPoint(x,y); return e?{tag:(e.id||e.className||e.tagName),inCard:!!e.closest('.cx-namecard')}:null; }
      return { csOn:c.classList.contains('cs-on'),
        pe:getComputedStyle(c).pointerEvents,
        padX:Math.round(nr.left-r.left), padBottom:Math.round(r.bottom-nr.bottom),
        left:hit(r.left+r.width/2, r.top+3), right:hit(r.left+6, r.top+r.height/2), bottom:hit(r.left+r.width/2, r.bottom-3),
        rect:{x:r.left,y:r.top,w:r.width,h:r.height} };
    })()`);
    ok('名牌挂了 cs-on 且开口（pointer-events:auto）',
      !cardGeo.missing && cardGeo.csOn === true && cardGeo.pe === 'auto', JSON.stringify(cardGeo.pe));
    ok('左内距／下内距命中名牌（不再穿到消息上）',
      !cardGeo.missing && cardGeo.right && cardGeo.right.inCard === true &&
      cardGeo.bottom && cardGeo.bottom.inCard === true, JSON.stringify({ r: cardGeo.right, b: cardGeo.bottom }));
    /* 名牌整枚在 sound.js 的 TAP_SEL 里：点它除了让 TA 回话，还得跟别的按钮一样
       有那一记触点音（普通按钮音走 XZ.sound.play('tap')，tapVariant 只管发送/开关/整行那几个特例）。
       开关关着时 .cs-on 被摘掉，两样一起没有。 */
    await ev(`(function(){
      window.__tapPlays = 0;
      XZ.__playOrig = XZ.sound.play;
      XZ.sound.play = function(k){ if (k === 'tap') window.__tapPlays++; return XZ.__playOrig.apply(XZ.sound, arguments); };
    })()`);
    let before7 = await taCount();
    await realClick(cardGeo.rect.x + 6, cardGeo.rect.y + cardGeo.rect.h / 2);
    let got7 = 0;
    for (let i = 0; i < 20; i++) {
      await sleep(250);
      got7 = (await taCount()) - before7;
      if (got7 > 0) break;
    }
    ok('真点胶囊左内距：TA 落话', got7 === 1, '新增 ' + got7 + ' 条');
    ok('点名牌也有一记按钮音', (await ev(`window.__tapPlays`)) >= 1, 'plays=' + await ev(`window.__tapPlays`));
    /* 反向对照：入口关着时整枚名牌一起闭嘴 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).csTriggerName=false; XZ.touch(); window.__tapPlays=0; })()`);
    await sleep(300);
    const offGeo = await ev(`(function(){
      var c=document.querySelector('.cx-namecard'); var r=c.getBoundingClientRect();
      var e=document.elementFromPoint(r.left+6, r.top+r.height/2);
      return { pe:getComputedStyle(c).pointerEvents, inCard:!!(e&&e.closest&&e.closest('.cx-namecard')), csOn:c.classList.contains('cs-on') };
    })()`);
    ok('反向：入口关掉后名牌整枚摘掉可点态', offGeo.csOn === false && offGeo.pe === 'none' && offGeo.inCard === false, JSON.stringify(offGeo));
    let before7b = await taCount();
    await realClick(cardGeo.rect.x + 6, cardGeo.rect.y + cardGeo.rect.h / 2);
    await sleep(2000);
    ok('反向：那样点下去没有新话', (await taCount()) === before7b, 'before=' + before7b);
    ok('反向：关掉后也没有按钮音', (await ev(`window.__tapPlays`)) === 0, 'plays=' + await ev(`window.__tapPlays`));
    await ev(`(function(){ XZ.sound.play = XZ.__playOrig; XZ.behaviorOf(XZ.contactId()).csTriggerName=true; XZ.touch(); })()`);
    await sleep(200);

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
