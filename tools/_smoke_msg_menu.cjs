/* ===========================================================
   _smoke_msg_menu.cjs — 长按消息菜单：复制 / 引用 / 撤回 / 删除
   跑法：node tools/_smoke_msg_menu.cjs（需 8766 端口在跑）

   长按 500ms（桌面右键同款）浮出小菜单（2026-11-18）：
     复制＝有纯文本才显示；引用＝所有消息都能被引（没字的落 [图片] 占位）；
     撤回＝只认自己发的（微信口径）；删除＝settings.msgDelete 打开了才出现
     （照 mochi：有损操作不默认给）。待领红包卡保留自己的手势（长按＝退回）。

   量这些：
   1. 长按我的文本消息 → 菜单出现，项＝复制/引用/撤回（默认无删除）；
   2. TA 的消息无「撤回」、图片消息无「复制」（反向对照）；
   3. 删除开关：默认关着 → 无删除项（反向）；打开 → 有；确认框 ok 才删得掉、
      取消不删（反向）；
   4. 撤回：原气泡消失、落 .msg.sys.revoke「你撤回了一条消息」、data kind=revoke；
   5. 引用：引用条出现（名字+原文）、发送后 m.quote 落账且气泡带 .msg-quote、
      ✕ 取消后发送不带 quote（反向）；
   6. 复制：剪贴板收到原文、toast「已复制」；
   7. 红包例外：TA 待领红包长按＝退回确认（不是菜单）；已领的能出菜单（反向）；
      我的待领红包右键也不出菜单；
   8. 增量分支不破：发一条新话，老节点还是原来那枚（没整表重画）；
   9. 换页收走菜单；控制台无异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-msg-menu-' + Date.now());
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
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    /* --- 页内小工具 --- */
    /* 长按：对 selector 按住 pressMs（pointerdown → 等 → pointerup） */
    const longPress = async (sel, pressMs) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(pressMs || 650);
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(80);
      return true;
    };
    const rightClick = (sel) => ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;var b=el.getBoundingClientRect();el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:Math.round(b.left+b.width/2),clientY:Math.round(b.top+b.height/2)}));return true;})()`);
    const menuItems = () => ev(`(function(){var m=document.querySelector('body > .msg-menu');if(!m)return null;return [].map.call(m.querySelectorAll('.mm-i'),function(b){return b.textContent.trim();});})()`);
    const menuGone = () => ev(`!document.querySelector('body > .msg-menu')`);
    const closeMenuByOutside = async () => {
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:5,clientY:5,button:0,pointerId:9,isPrimary:true}))`);
      await sleep(80);
    };
    const clickItem = async (act) => {
      await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm=${JSON.stringify(act)}]');if(b)b.click();return !!b;})()`);
      await sleep(120);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 夜里免打扰的询问框（2026-11-20 并行线加的：23:00–07:00 进站就弹一枚 .confirm）
       会占住 querySelector('.confirm') 的第一个位置，[7] 删除确认的文案断言会读错层。
       进站先「先不用」收掉它——量具不测那一档，那里有它自己的量具。 */
    await ev(`(function(){
      var c = document.querySelector('.confirm');
      if (c && c.textContent.indexOf('夜里免打扰') >= 0) {
        var b = c.querySelector('[data-r="off"]');
        if (b) b.click();
      }
      return 1;
    })()`);
    await sleep(150);

    /* --- 造几条各形态的消息 --- */
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).pokeProb = 0;      /* 量具别被拍一拍打断 */
      XZ.behaviorOf(XZ.contactId()).msgDelete = false; /* 出厂：删除关着 */
      XZ.push('ta', '量具-今天降温了你多穿点', null);
      XZ.push('me', '量具-知道啦我刚加了外套', null);
      XZ.push('ta', '', { kind:'image', imgKind:'image', inline:'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
      XZ.push('ta', '心意', { kind:'rp', rp:{ fen:520, wish:'心意', status:'pending', ts:Date.now(), cover:0 } });
      XZ.push('me', '心意', { kind:'rp', rp:{ fen:100, wish:'心意', status:'pending', ts:Date.now(), cover:0 } });
      XZ.push('ta', '心意', { kind:'rp', rp:{ fen:66, wish:'心意', status:'received', ts:Date.now(), cover:0 } });
      XZ.touch();
    })()`);
    await sleep(300);

    /* id 在造档那一刻一次抓全：后面 [7] 会删掉一条，数组下标会挪位，
       按下标找消息的写法在删过之后全是坑——一律用这里的稳定 id。 */
    const M = await ev(`(function(){var a=XZ.chat().msgs;return {ta:a[0].id, me:a[1].id, img:a[2].id, rpTa:a[3].id, rpMy:a[4].id, rpOk:a[5].id};})()`);
    const myMid = M.me;

    console.log('\n[0] 回复设置【聊天】里的「删除消息」开关接线（真用户路径）');
    await ev(`XZ.openReplySettings && XZ.openReplySettings()`);
    await sleep(300);
    ok('面板里有这枚开关', await ev(`!!document.querySelector('#stMsgDel')`) === true);
    await ev(`(function(){var el=document.querySelector('#stMsgDel');el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(100);
    ok('打开后写进 settings.msgDelete', await ev(`XZ.behaviorOf(XZ.contactId()).msgDelete === true`) === true);
    await ev(`(function(){var el=document.querySelector('#stMsgDel');el.checked=false;el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(100);
    ok('关回去也写进 settings（反向）', await ev(`XZ.behaviorOf(XZ.contactId()).msgDelete === false`) === true);
    await ev(`XZ.closeSheet && XZ.closeSheet()`);
    await sleep(250);

    console.log('\n[1] 长按我的文本消息：菜单出现，项＝复制/引用/多选/撤回（删除默认关着＝没有）');
    /* 2026-11-28 手势收编：计时到只置旗，手指还按着不许往 body 挂菜单。 */
    {
      const r = await ev(`(function(){var el=document.querySelector('.msg[data-mid="${myMid}"] .msg-bubble');if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      await ev(`(function(){var el=document.querySelector('.msg[data-mid="${myMid}"] .msg-bubble');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(650);
      ok('按住不松手不出菜单（置旗不执行）', await menuGone());
      await ev(`(function(){var el=document.querySelector('.msg[data-mid="${myMid}"] .msg-bubble');if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(80);
    }
    /* 「从别处引用」的出场条件 2026-12-03 改过：以前只在**监视期**（有人正看着）里出现，
       现在常驻监视（watchAlways）开着的这一位随时都能跨会话引用。所以这里不再钉死
       「一定没有那一项」，而是先问页面当前状态，再分别守住正／反向两条。 */
    const xq = await ev(`(function(){
      var cur = XZ.contactId();
      var other = (XZ.contacts ? XZ.contacts() : []).some(function (c) { return c && c.id && c.id !== cur; });
      return !!(XZ.watchAlways && XZ.watchAlways(cur) && other);
    })()`);
    const myExpect = xq ? ['复制', '编辑', '引用', '从别处引用', '多选', '撤回'] : ['复制', '编辑', '引用', '多选', '撤回'];
    let its = await menuItems();
    ok('菜单出现', Array.isArray(its), JSON.stringify(its));
    ok('项＝复制/编辑/引用/(从别处引用)/多选/撤回（无删除）', JSON.stringify(its) === JSON.stringify(myExpect), JSON.stringify(its) + ' xq=' + xq);
    ok('「从别处引用」跟着常驻监视走，且要真有第二段对话可挑（正／反向对照）',
      xq ? (its || []).indexOf('从别处引用') >= 0 : (its || []).indexOf('从别处引用') < 0, JSON.stringify(its));
    ok('反向：删除默认关着时不出现', !its || its.indexOf('删除') < 0, JSON.stringify(its));

    console.log('\n[2] TA 的消息没有「撤回」；图片消息没有「复制」（反向对照）');
    await closeMenuByOutside();
    const taMid = M.ta;
    await longPress(`.msg[data-mid="${taMid}"] .msg-bubble`, 650);
    its = await menuItems();
    ok('TA 文本消息项＝复制/引用/(从别处引用)/多选',
      JSON.stringify(its) === JSON.stringify(xq ? ['复制', '引用', '从别处引用', '多选'] : ['复制', '引用', '多选']), JSON.stringify(its));
    ok('反向：TA 的消息没有撤回', !its || its.indexOf('撤回') < 0, JSON.stringify(its));
    await closeMenuByOutside();
    const imgMid = M.img;
    await longPress(`.msg[data-mid="${imgMid}"] .msg-bubble`, 650);
    its = await menuItems();
    ok('图片消息项＝引用/(从别处引用)/多选',
      JSON.stringify(its) === JSON.stringify(xq ? ['引用', '从别处引用', '多选'] : ['引用', '多选']), JSON.stringify(its));
    ok('反向：图片消息没有复制', !its || its.indexOf('复制') < 0, JSON.stringify(its));
    await closeMenuByOutside();
    ok('点外面菜单收起', await menuGone());

    console.log('\n[1b] 单联系人不出「从别处引用」；真有第二段对话才出（2026-12-24）');
    {
      /* 干净现场：总开关与这一位的常驻监视都开着（出厂就是这样） */
      await ev(`(function(){ XZ.watchSet({ on: true }); XZ.watchOnSet(XZ.contactId(), true); return 1; })()`);
      await sleep(120);
      const soloN = await ev(`XZ.contacts().length`);
      if (soloN === 1) {
        await longPress(`.msg[data-mid="${myMid}"] .msg-bubble`, 650);
        its = await menuItems();
        ok('单联系人：常驻监视开着也没有「从别处引用」', Array.isArray(its) && its.indexOf('从别处引用') < 0, JSON.stringify(its));
        await closeMenuByOutside();
        const otherCid = await ev(`(function(){ var c = XZ.addContact({ name: '量具乙' }); XZ.touch(); return c.id; })()`);
        await sleep(180);
        await longPress(`.msg[data-mid="${myMid}"] .msg-bubble`, 650);
        its = await menuItems();
        ok('两位联系人：长按菜单多出「从别处引用」', Array.isArray(its) && its.indexOf('从别处引用') >= 0, JSON.stringify(its));
        await closeMenuByOutside();
        await ev(`XZ.delContact(${JSON.stringify(otherCid)}); XZ.touch();`);
        await sleep(180);
        await longPress(`.msg[data-mid="${myMid}"] .msg-bubble`, 650);
        its = await menuItems();
        ok('删回一位后「从别处引用」又收起（反向）', Array.isArray(its) && its.indexOf('从别处引用') < 0, JSON.stringify(its));
        await closeMenuByOutside();
      } else {
        ok('量具环境应是单联系人（跳过多联系人对照）', false, 'contacts=' + soloN);
      }
    }

    console.log('\n[3] 桌面右键同款');
    await rightClick(`.msg[data-mid="${myMid}"] .msg-bubble`);
    await sleep(120);
    its = await menuItems();
    ok('右键也出菜单', Array.isArray(its) && its.length === myExpect.length, JSON.stringify(its));
    await closeMenuByOutside();

    console.log('\n[4] 引用：引用条 + 发送带 m.quote；✕ 取消后不带（反向）');
    await longPress(`.msg[data-mid="${taMid}"] .msg-bubble`, 650);
    await clickItem('quote');
    let bar = await ev(`(function(){var b=document.querySelector('#quoteBar');return b && !b.hidden ? b.textContent.replace(/\\s+/g,' ').trim() : '';})()`);
    ok('引用条出现（名字+原文）', /量具-今天降温了你多穿点/.test(bar) && bar.length > 10, bar);
    ok('引用条里写着 TA 的名字', bar.indexOf(await ev(`XZ.contactName()`)) === 0, bar);
    /* ✕ 取消（反向）：发出去的这句不该带 quote */
    await ev(`(function(){document.querySelector('#quoteBar .qb-x').click();})()`);
    await sleep(80);
    ok('✕ 之后引用条收起', await ev(`!document.querySelector('#quoteBar') || document.querySelector('#quoteBar').hidden`) === true);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具-不带引用的一句';document.querySelector('#cxSend').click();})()`);
    await sleep(250);
    let lastNoQ = await ev(`(function(){var a=XZ.chat().msgs;return a[a.length-1];})()`);
    ok('反向：取消后发送的那句不带 quote', lastNoQ && !lastNoQ.quote, JSON.stringify(lastNoQ && lastNoQ.quote));
    /* 再来一次：真的引用发送 */
    await longPress(`.msg[data-mid="${taMid}"] .msg-bubble`, 650);
    await clickItem('quote');
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具-回你这一句';document.querySelector('#cxSend').click();})()`);
    await sleep(250);
    const lastQ = await ev(`(function(){var a=XZ.chat().msgs;return a.slice().reverse().find(function(m){return m.from==='me'&&m.text==='量具-回你这一句'});})()`);
    ok('发送的那句带 m.quote.from/text', !!(lastQ && lastQ.quote && lastQ.quote.from === 'ta' && /量具-今天降温了你多穿点/.test(lastQ.quote.text)), JSON.stringify(lastQ && lastQ.quote));
    ok('气泡里画了 .msg-quote', await ev(`!!document.querySelector('.msg[data-mid="${lastQ.id}"] .msg-quote')`) === true);
    ok('引用条发完收起', await ev(`!document.querySelector('#quoteBar') || document.querySelector('#quoteBar').hidden`) === true);
    /* 引用一条图片消息：落 [图片] 占位（用户口径：所有消息都能引用） */
    await longPress(`.msg[data-mid="${imgMid}"] .msg-bubble`, 650);
    await clickItem('quote');
    bar = await ev(`(function(){var b=document.querySelector('#quoteBar');return b && !b.hidden ? b.textContent : '';})()`);
    ok('图片消息引用条落 [图片] 占位', bar.indexOf('[图片]') >= 0, bar);
    await ev(`(function(){var x=document.querySelector('#quoteBar .qb-x');if(x)x.click();})()`);
    await closeMenuByOutside();

    console.log('\n[5] 复制：剪贴板收到原文 + toast 已复制');
    await ev(`(function(){window.__copied=null;window.__cp=false;try{if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText=function(t){window.__copied=t;return Promise.resolve();};window.__cp=true;}}catch(e){}})()`);
    await longPress(`.msg[data-mid="${taMid}"] .msg-bubble`, 650);
    await clickItem('copy');
    await sleep(150);
    if (await ev(`window.__cp`)) {
      ok('剪贴板收到原文', (await ev(`window.__copied`)) === '量具-今天降温了你多穿点', String(await ev(`window.__copied`)));
    } else {
      ok('（这台 headless 没有 clipboard API，跳过剪贴板断言）', true);
    }
    ok('toast「已复制」', await ev(`(function(){var t=[].slice.call(document.querySelectorAll('.toast'));return t.some(function(x){return x.textContent.indexOf('已复制')>=0;});})()`) === true);
    await closeMenuByOutside();

    console.log('\n[6] 撤回：原气泡消失、落一行「你撤回了一条消息」');
    /* 撤回第 1 条我的话（量具-知道啦我刚加了外套） */
    await longPress(`.msg[data-mid="${myMid}"] .msg-bubble`, 650);
    await clickItem('revoke');
    await sleep(200);
    ok('DOM 落 .msg.sys.revoke 那一行', await ev(`(function(){var r=document.querySelector('.msg.sys.revoke');return r && r.textContent.indexOf('你撤回了一条消息')>=0;})()`) === true);
    ok('原气泡没了', await ev(`!document.querySelector('.msg[data-mid="${myMid}"] .msg-bubble')`) === true);
    ok('data：kind=revoke、正文已清', await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(myMid)})m=x;});return m&&m.kind==='revoke'&&!m.text;})()`) === true);
    ok('撤回行不可再长按（无 data-mid）', await ev(`!document.querySelector('.msg.sys.revoke[data-mid]')`) === true);

    console.log('\n[7] 删除：开关打开才出现；确认 ok 才删、取消不删（反向）');
    await ev(`(function(){XZ.behaviorOf(XZ.contactId()).msgDelete=true;XZ.save();})()`);
    const delMid = M.ta;
    await longPress(`.msg[data-mid="${delMid}"] .msg-bubble`, 650);
    its = await menuItems();
    ok('开关打开后出现「删除」', its && its.indexOf('删除') === its.length - 1, JSON.stringify(its));
    await clickItem('del');
    await sleep(150);
    ok('点删除先出站内确认框', await ev(`!!document.querySelector('.confirm')`) === true);
    ok('确认框文案说清后果', await ev(`(function(){var c=document.querySelector('.confirm');return c&&c.textContent.indexOf('收不回来')>=0;})()`) === true);
    /* 反向：先点取消，消息必须还在 */
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="0"]');if(b)b.click();})()`);
    await sleep(150);
    ok('反向：取消后消息还在', await ev(`!!document.querySelector('.msg[data-mid="${delMid}"]')`) === true);
    /* 再删一次，这次点 ok */
    await longPress(`.msg[data-mid="${delMid}"] .msg-bubble`, 650);
    await clickItem('del');
    await sleep(150);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();})()`);
    await sleep(250);
    ok('确认后消息从 DOM 消失', await ev(`!document.querySelector('.msg[data-mid="${delMid}"]')`) === true);
    ok('确认后消息从 data 消失', await ev(`(function(){var f=false;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(delMid)})f=true;});return !f;})()`) === true);
    await ev(`(function(){XZ.behaviorOf(XZ.contactId()).msgDelete=false;XZ.save();})()`);
    await longPress(`.msg[data-mid="${imgMid}"] .msg-bubble`, 650);
    its = await menuItems();
    ok('反向：开关关回去后「删除」消失', its && its.indexOf('删除') < 0, JSON.stringify(its));
    await closeMenuByOutside();

    console.log('\n[8] 红包卡例外：待领的保留自己的手势，已领的能出菜单');
    const rpTaMid = M.rpTa;
    await longPress(`.msg[data-mid="${rpTaMid}"] .rp-card`, 700);
    ok('TA 的待领红包长按不出菜单', await menuGone());
    ok('出来的是红包自己的退回确认（老手势还在）', await ev(`!!document.querySelector('.confirm')`) === true);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="0"]');if(b)b.click();})()`);
    await sleep(120);
    const rpMyMid = M.rpMy;
    await rightClick(`.msg[data-mid="${rpMyMid}"] .rp-card`);
    await sleep(120);
    ok('我的待领红包右键也不出菜单', await menuGone());
    const rpOkMid = M.rpOk;
    await longPress(`.msg[data-mid="${rpOkMid}"] .rp-card`, 700);
    its = await menuItems();
    ok('反向：已领取的红包能出菜单（引用/删除……）', Array.isArray(its) && its.indexOf('引用') >= 0, JSON.stringify(its));
    await closeMenuByOutside();

    console.log('\n[9] 增量分支不破：发一条新话，老节点还是原来那枚');
    const markMid = M.img;
    await ev(`(function(){var n=document.querySelector('.msg[data-mid="${markMid}"]');if(n)n.__mk='k1';})()`);
    await ev(`(function(){XZ.push('system','量具-旁注一行',null);XZ.touch();})()`);
    await sleep(250);
    ok('老节点没被整表重画（增量追加）', await ev(`(function(){var n=document.querySelector('.msg[data-mid="${markMid}"]');return !!(n&&n.__mk==='k1');})()`) === true);
    ok('新话已落', await ev(`[].slice.call(document.querySelectorAll('.msg')).some(function(n){return n.textContent.indexOf('量具-旁注一行')>=0;})`) === true);

    console.log('\n[10] 滚动只认「人翻的」：程序化贴底不收菜单，人翻收');
    await longPress(`.msg[data-mid="${imgMid}"] .msg-bubble`, 650);
    ok('菜单开着', !(await menuGone()));
    /* TA 的话落地 → bottom() 程序化贴底 → 菜单不许被这一下收走（曾复现过的闪断） */
    await ev(`(function(){XZ.push('ta','量具-程序滚动时来的话',null);XZ.touch();})()`);
    await sleep(300);
    ok('回话落地（程序化贴底）菜单还在', !(await menuGone()));
    /* 人翻历史：scrollTop 直接被改走（不在 250ms 保护窗内）→ 菜单收 */
    await sleep(300);
    await ev(`(function(){var sc=document.querySelector('#chatScroll');if(sc)sc.scrollTop=Math.max(0,sc.scrollTop-260);})()`);
    await sleep(150);
    ok('人翻动列表菜单收起', await menuGone());
    /* 滚动改回去，别影响后面的量 */
    await ev(`(function(){var sc=document.querySelector('#chatScroll');if(sc)sc.scrollTop=sc.scrollHeight;})()`);
    await sleep(150);

    console.log('\n[11] 换页收走菜单');
    await longPress(`.msg[data-mid="${imgMid}"] .msg-bubble`, 650);
    ok('菜单开着', !(await menuGone()));
    await ev(`location.hash='#/letter'`);
    await sleep(900);
    ok('切去信箱页菜单被 cleanup 收走', await menuGone());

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
