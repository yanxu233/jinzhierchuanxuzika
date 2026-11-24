/* ===========================================================
   _smoke_gift_claim.cjs — 礼物卡：领取 / 卡上回复 / 回礼出卡
   跑法：node tools/_smoke_gift_claim.cjs（需 8766 端口在跑）

   2026-11-19 照 mochi 手感改的口径（用户拍的板）：
     送出 → 卡带「待TA收」；TA 必领（XZ.giftRespond，量具直接驱动不等定时器）；
     领取后 60% 在卡上回一句（话术＝60% GIFT_THX 预设 ＋ 40% XZ.pick('main')，
     同时经 giftReply 落礼物柜同一件上）＋ 60% 回一件（出一张待我领的卡）；
     我点 TA 的卡领取（XZ.giftClaim）→ 50% 1.2~2s 后在卡上补一句。

   量这些（带反向对照）：
   0. 商品库：113 件、id 无重、七类件数齐（出门 17 其余 16）、回礼池 9 件；
   1. 礼物屋真路径送出 → 卡 pend＋「待TA收」＋价格档＋蜡印「赠」；末尾追加不整表重画；
   2. giftRespond 双中（rand=0）→ status received、卡上 .gift-reps 一句（预设池）、
      册子同件 replies 同步长、回礼出卡（TA 的 pending 卡、lid 对得上）；
   3. 反向（rand=0.99）→ 领了但一句不回、一件不回；
   4. 我点 TA 的待领卡 → 领取；rand=0 → 1.2~2s 后补一句落卡也落册；
   5. 反向 → 领了不补；再点已领卡不重复动作；
   6. 老档兼容：m.gift 无 status 按已领渲染（无 pend）；kind:'gift' 无 payload
      （联系人页旧文字口径）仍是普通气泡；
   7. 我的待领卡点击只提醒不改状态（反向）；礼物卡长按仍出消息菜单
      （区别于红包卡例外）；控制台无异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-gift-claim-' + Date.now());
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

    /* --- 页内小工具：长按、菜单（照 _smoke_msg_menu 那套） --- */
    const longPress = async (sel, pressMs) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(pressMs || 650);
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(80);
      return true;
    };
    const menuItems = () => ev(`(function(){var m=document.querySelector('body > .msg-menu');if(!m)return null;return [].map.call(m.querySelectorAll('.mm-i'),function(b){return b.textContent.trim();});})()`);
    const closeMenuByOutside = async () => {
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:5,clientY:5,button:0,pointerId:9,isPrimary:true}))`);
      await sleep(80);
    };
    /* 掷骰子stub：把 Math.random 钉成一个定值再恢复（概率分支两支都要量） */
    const stubRand = (v) => ev(`(function(){if(!window.__mrReal)window.__mrReal=Math.random;Math.random=function(){return ${v};};return true;})()`);
    const restoreRand = () => ev(`(function(){if(window.__mrReal){Math.random=window.__mrReal;window.__mrReal=null;}return true;})()`);
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    /* toast 侦听：XZ.toast 说了什么——必须装在两次 nav 之后，
       第二次 nav 是整页重载，装早了会把包装连同 window 一起冲掉。 */
    await ev(`(function(){window.__toasts=[];var _t=XZ.toast;XZ.toast=function(s){window.__toasts.push(String(s));return _t.apply(this,arguments);};return true;})()`);
    await ev(`XZ.data.settings.pokeProb = 0; XZ.touch()`);
    await sleep(200);

    console.log('\n[0] 商品库静态：>=180 件、id 无重、12 类每类有货、回礼池 9 件');
    const cat = await ev(`(function(){
      var by={};XZ.GIFTS.forEach(function(g){by[g.cat]=(by[g.cat]||0)+1;});
      var ids=XZ.GIFTS.map(function(g){return g.id;});
      return {total:XZ.GIFTS.length, unique:new Set(ids).size, by:by, back:XZ.GIFT_BACK.length};
    })()`);
    /* 件数只设下限（2026-11-22 扩到 12 类 313 件），写死具体数只会让下次扩库假红。
       原七类每类 >=25，新五类（睡眠/照顾/书房/花草/运动）每类 >=16。 */
    ok('XZ.GIFTS >= 180 件', cat.total >= 180, 'total=' + cat.total);
    ok('id 无重', cat.unique === cat.total, 'unique=' + cat.unique + ' total=' + cat.total);
    const OLD7 = ['日常','出门','陪伴','吃饭','喝的','茶点','水果'];
    const NEW5 = ['睡眠','照顾','书房','花草','运动'];
    ok('12 类每类都有货（原七类 >=25，新五类 >=16）',
       Object.keys(cat.by).length === 12 &&
       OLD7.every(function(c){return (cat.by[c] || 0) >= 25;}) &&
       NEW5.every(function(c){return (cat.by[c] || 0) >= 16;}), JSON.stringify(cat.by));
    ok('回礼池 9 件', cat.back === 9, 'back=' + cat.back);
    ok('预设话术池 GIFT_THX 在且非空', await ev(`Array.isArray(XZ.GIFT_THX) && XZ.GIFT_THX.length >= 6`) === true);

    console.log('\n[1] 礼物屋真路径送出 → 卡 pend＋待TA领取；末尾追加不整表重画');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(120);
    /* 第一件＝当前第一类的第一件，取它的实际价格做动态期望（分类顺序会调整） */
    await ev(`(function(){window.__pickFen=XZ.GIFTS.filter(function(g){return g.cat===XZ.GIFT_CATS[0];})[0].fen;return true;})()`);
    /* 标记当前第一条消息的节点：送出后它必须还是同一枚 DOM */
    await ev(`(function(){var n=document.querySelector('#chatList .msg');if(n)window.__firstTag=(window.__firstTag||0)+1,n.__giftTag=window.__firstTag;return true;})()`);
    const w0 = await ev(`XZ.rpWallet().my`);
    await ev(`document.querySelector('[data-act="gf-send"]').click()`);
    await sleep(400);
    const g1 = await ev(`(function(){
      var ms=XZ.chat().msgs;var m=ms[ms.length-1];
      var el=document.querySelector('#chatList .msg[data-mid="'+m.id+'"] .gift-card');
      return {id:m.id, from:m.from, status:m.gift.status, lid:!!m.gift.lid,
        pend:!!(el&&el.classList.contains('pend')),
        state:el?el.querySelector('.gift-state').textContent:'',
        price:el?el.querySelector('.gift-price').textContent:'',
        seal:el?((el.querySelector('.gift-seal')||{}).textContent||''):'',
        sign:el?((el.querySelector('.gift-sign')||{}).textContent||''):'',
        firstSame:(function(){var n=document.querySelector('#chatList .msg');return !!(n&&n.__giftTag===window.__firstTag);})(),
        pickFen:window.__pickFen, pickFenText:XZ.rpFen(window.__pickFen),
        wallet:XZ.rpWallet().my};
    })()`);
    ok('送出落一条我发的礼物卡', g1.from === 'me' && g1.status === 'pending');
    ok('m.gift 带 lid（卡挂上册子）', g1.lid === true);
    ok('卡带 pend 档', g1.pend === true);
    ok('状态字＝待TA收', g1.state === '待' + (await ev(`XZ.taWord()`)) + '收', g1.state);
    ok('价格档＝选中件的价格', g1.price === g1.pickFenText, g1.price + ' 应=' + g1.pickFenText);
    ok('待领＝蜡印「赠」', g1.seal === '赠', g1.seal);
    ok('落款带日期（月.日）', /·\s*\d{1,2}\.\d{2}$/.test(g1.sign), g1.sign);
    ok('从余额扣了选中件的价格', w0 - g1.wallet === g1.pickFen, w0 + '→' + g1.wallet + ' 应扣 ' + g1.pickFen);
    ok('末尾追加不整表重画（首节点没换）', g1.firstSame === true);

    console.log('\n[2] giftRespond 双中（rand=0）→ 必领＋卡上回一句＋回一件出卡');
    await stubRand(0);
    const res2 = await ev(`XZ.giftRespond(XZ.contactId(), ${JSON.stringify(g1.id)})`);
    await sleep(400);
    const s2 = await ev(`(function(){
      var cid=XZ.contactId();
      var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(g1.id)})m=x;});
      var out=null,back=null;
      XZ.giftsOf(cid).forEach(function(e){if(e.id===m.gift.lid)out=e;});
      var b=XZ.chat().msgs[XZ.chat().msgs.length-1];
      if(b&&b.kind==='gift'&&b.gift&&b.from==='ta'){
        XZ.giftsOf(cid).forEach(function(e){if(e.id===b.gift.lid)back={m:b,e:e};});
      }
      return {
        status:m.gift.status, reps:(m.gift.reps||[]).map(function(r){return {who:r.who,text:r.text};}),
        outReplies:out?out.replies.map(function(r){return r.who+':'+r.text;}):null,
        backCard:back?{status:back.m.gift.status,lid:!!back.m.gift.lid,wish:back.m.gift.wish,side:back.e.side}:null
      };
    })()`);
    ok('返回 claimed=true', res2 && res2.claimed === true);
    ok('状态转 received', s2.status === 'received');
    ok('卡上回了一句（预设池第 0 句）', s2.reps.length === 1 && s2.reps[0].who === 'ta' && s2.reps[0].text === '收下啦，我很喜欢。', JSON.stringify(s2.reps));
    ok('册子同件 replies 同步长（ta 落账）', s2.outReplies && s2.outReplies.length === 1 && s2.outReplies[0] === 'ta:收下啦，我很喜欢。', JSON.stringify(s2.outReplies));
    ok('回一件出了卡（TA 发、pending、挂 lid）', !!s2.backCard && s2.backCard.status === 'pending' && s2.backCard.lid === true && s2.backCard.side === 'in', JSON.stringify(s2.backCard));
    ok('回礼那件也进了册子（side=in）', s2.backCard && s2.backCard.wish === (await ev(`XZ.GIFT_BACK[0].wish`)));
    await restoreRand();

    console.log('\n[3] 反向（rand=0.99）→ 必领但一句不回、一件不回');
    const mid3 = await ev(`(function(){
      var cid=XZ.contactId();
      var e=XZ.giftAdd(cid,'out','量具-反向件','🎁','量具wish',0);
      XZ.push('me','量具wish',{kind:'gift',gift:{lid:e.id,name:'量具-反向件',emoji:'🎁',fen:0,wish:'量具wish',ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch(); /* push 不派发重画，量具里手造的卡得自己 touch */
      return XZ.chat().msgs[XZ.chat().msgs.length-1].id;
    })()`);
    await stubRand(0.99);
    const before = await ev(`XZ.chat().msgs.length`);
    const res3 = await ev(`XZ.giftRespond(XZ.contactId(), ${JSON.stringify(mid3)})`);
    await sleep(200);
    const s3 = await ev(`(function(){
      var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(mid3)})m=x;});
      return {status:m.gift.status, reps:(m.gift.reps||[]).length, count:XZ.chat().msgs.length};
    })()`);
    ok('必领：状态仍转 received', s3.status === 'received');
    ok('反向：不回一句', res3.replied === false && s3.reps === 0);
    ok('反向：不回一件（消息数没多）', res3.back === null && s3.count === before);
    await restoreRand();

    console.log('\n[4] 我点 TA 的待领卡 → 领取；rand=0 → 1.2~2s 后补一句（落卡也落册）');
    /* 用 [2] 里出的那张回礼卡 */
    const backMid = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){var m=ms[i];if(m.kind==='gift'&&m.from==='ta'&&m.gift&&m.gift.status==='pending')return m.id;}return null;})()`);
    ok('手头有一张 TA 的待领卡', !!backMid);
    await stubRand(0);
    await ev(`(function(){var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(backMid)}]');if(el)el.click();return !!el;})()`);
    await sleep(300);
    const s4a = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(backMid)})m=x;});
      var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(backMid)}]');
      return {status:m.gift.status, state:el?el.querySelector('.gift-state').textContent:'', pend:el.classList.contains('pend')};})()`);
    ok('点了就领：status received、pend 摘了', s4a.status === 'received' && s4a.pend === false);
    ok('状态字变「已收」', s4a.state === '已收', s4a.state);
    await sleep(1600); /* 补一句的定时器 1.2~2s */
    const s4b = await ev(`(function(){
      var cid=XZ.contactId();var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(backMid)})m=x;});
      var e=null;XZ.giftsOf(cid).forEach(function(x){if(x.id===m.gift.lid)e=x;});
      var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(backMid)}]');
      return {reps:(m.gift.reps||[]).map(function(r){return r.text;}),
        ledger:e?e.replies.map(function(r){return r.who+':'+r.text;}):null,
        domReps:el?el.querySelectorAll('.gift-rep').length:0};
    })()`);
    ok('1.2~2s 后卡上补了一句（rand=0 必中）', s4b.reps.length === 1 && s4b.reps[0] === '收下啦，我很喜欢。', JSON.stringify(s4b.reps));
    ok('同一句也落进册子那件', s4b.ledger && s4b.ledger.length === 1 && s4b.ledger[0] === 'ta:收下啦，我很喜欢。');
    ok('DOM 上画了 .gift-rep 行', s4b.domReps === 1);
    await restoreRand();

    console.log('\n[5] 反向：rand=0.99 领了不补；再点已领卡不重复动作');
    const mid5 = await ev(`(function(){
      var cid=XZ.contactId();
      var e=XZ.giftAdd(cid,'in','量具-反向回件','🎁','量具back',0);
      XZ.push('ta','量具back',{kind:'gift',gift:{lid:e.id,name:'量具-反向回件',emoji:'🎁',fen:0,wish:'量具back',ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch(); /* push 不派发重画，量具里手造的卡得自己 touch */
      return XZ.chat().msgs[XZ.chat().msgs.length-1].id;
    })()`);
    await sleep(300); /* 等 onData 把新卡画出来，别对着旧 DOM 空点 */
    await stubRand(0.99);
    await ev(`(function(){var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(mid5)}]');if(el)el.click();return !!el;})()`);
    await sleep(200);
    const st5 = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(mid5)})m=x;});return m.gift.status;})()`);
    ok('rand=0.99 也领（领取不掷骰子）', st5 === 'received', 'status=' + st5);
    await sleep(1700);
    const rp5 = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(mid5)})m=x;});return (m.gift.reps||[]).length;})()`);
    ok('反向：不补留言', rp5 === 0, 'reps=' + rp5);
    /* 再点已领卡：不重复动作 */
    const before5 = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(mid5)}]');if(el)el.click();return true;})()`);
    await sleep(200);
    const s5 = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(mid5)})m=x;});return {count:XZ.chat().msgs.length, reps:(m.gift.reps||[]).length};})()`);
    ok('再点已领卡：啥也不发生', s5.count === before5 && s5.reps === 0);
    await restoreRand();

    console.log('\n[6] 老档兼容：无 status 按已领；无 payload 仍走普通气泡');
    await ev(`(function(){
      XZ.push('me','老卡',{kind:'gift',gift:{name:'老卡',emoji:'🎁',fen:0,wish:'老口径',ts:Date.now()}});
      XZ.push('me','送出一件礼物：旧文字口径',{kind:'gift'});
      XZ.touch();
    })()`);
    await sleep(300);
    const old = await ev(`(function(){
      var ms=XZ.chat().msgs;var a=ms[ms.length-2],b=ms[ms.length-1];
      var ea=document.querySelector('#chatList .msg[data-mid="'+a.id+'"]');
      var eb=document.querySelector('#chatList .msg[data-mid="'+b.id+'"]');
      return {
        oldCard:ea?{pend:!!ea.querySelector('.gift-card.pend'),state:(ea.querySelector('.gift-state')||{}).textContent}:null,
        noPayload:{isBub:!!(eb&&eb.querySelector('.msg-bubble')),isCard:!!(eb&&eb.querySelector('.gift-card'))}
      };
    })()`);
    ok('老档 m.gift 无 status → 无 pend、按已收渲染', old.oldCard && old.oldCard.pend === false && /已收/.test(old.oldCard.state), JSON.stringify(old.oldCard));
    ok('kind:gift 无 payload → 普通气泡不出卡（联系人页旧消息口径）', old.noPayload && old.noPayload.isBub === true && old.noPayload.isCard === false, JSON.stringify(old.noPayload));

    console.log('\n[7] 我的待领卡点击只提醒；礼物卡长按仍出菜单（红包例外之外的口径）');
    const myPend = await ev(`(function(){
      var cid=XZ.contactId();
      var e=XZ.giftAdd(cid,'out','量具-我的待领','🎁','量具w',0);
      var m=XZ.push('me','量具w',{kind:'gift',gift:{lid:e.id,name:'量具-我的待领',emoji:'🎁',fen:0,wish:'量具w',ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch();return m.id;
    })()`);
    await sleep(300);
    await ev(`window.__toasts=[]`);
    await ev(`(function(){var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(myPend)}]');if(el)el.click();return !!el;})()`);
    await sleep(200);
    const s7a = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(myPend)})m=x;});
      return {status:m.gift.status, toasts:window.__toasts};})()`);
    ok('我的待领卡点击 → 只提醒不改状态', s7a.status === 'pending' && s7a.toasts.some(function (t) { return t.indexOf('等待') >= 0; }), JSON.stringify(s7a.toasts));
    ok('提醒那句跟着称呼走（等待 TA 领取）', s7a.toasts.some(function (t) { return t === '等待 ' + 'TA' + ' 领取' || t.indexOf('领取') > 0; }), JSON.stringify(s7a.toasts));
    await longPress(`.msg[data-mid="${myPend}"] .gift-card`, 650);
    const its7 = await menuItems();
    ok('礼物卡长按仍出消息菜单（复制/引用/撤回）', Array.isArray(its7) && its7.join() === '复制,引用,撤回', JSON.stringify(its7));
    ok('不是红包那枚退回确认（菜单不是 confirm）', await ev(`!document.querySelector('.xz-confirm, .sheet-confirm')`) === true);
    await closeMenuByOutside();

    ok('控制台无异常', errors.length === 0, errors.join(' | ').slice(0, 200));
  } catch (e) {
    console.error('RUNFAIL', e);
    fail++;
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
  console.log('\n_result ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
