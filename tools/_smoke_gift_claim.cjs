/* ===========================================================
   _smoke_gift_claim.cjs — 礼物卡：领取 / 卡上回复 / 独立自动送礼
   跑法：node tools/_smoke_gift_claim.cjs（需 8766 端口在跑）

   2026-11-28 照 mochi 心意集市拆开两条机制：
     我送礼 → TA 必领，60% 在卡上回一句，绝不立即回赠；
     TA 自动送礼 → 用户发消息后独立掷一次，默认 5%、每天最多 3 件。
   我点 TA 的卡领取（XZ.giftClaim）→ 50% 1.2~2s 后在卡上补一句。

   量这些（带反向对照）：
   0. 商品库与旧回礼池兼容；
   1. 礼物屋真路径送出 → 卡 pend＋「待TA收」＋价格档＋A－1 尺寸；
   2. giftRespond（rand=0）→ 必领＋卡上回一句，消息数与礼物册都不多出一件；
   3. 反向（rand=0.99）→ 领了但一句不回，也不回赠；
   4. 我点 TA 的待领卡 → 领取；rand=0 → 1.2~2s 后补一句落卡也落册；
   5. 反向 → 领了不补；再点已领卡不重复动作；
   6. 老档兼容：m.gift 无 status 按已收渲染；无 payload 仍走普通气泡；
   7. 我的待领卡点击只提醒；礼物卡长按仍出消息菜单；
   8. giftAutoTry：默认值、概率 0、权限关、命中扣 TA 余额、日额度与群聊闸；
   9. 发消息独立调用自动送礼；自建商品有图显示图片、无图/缺图回落 emoji。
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
    await ev(`XZ.behaviorOf(XZ.contactId()).pokeProb = 0; XZ.touch()`);
    /* 2026-12-06：预设话术那两段（[2]/[4]）要把「收礼后留言用字卡」的概率钉成 0，
       否则 stubRand(0) 会让每一句都走字卡分支，预设断言全落空。字卡那段自己抬到 100。 */
    await sleep(200);

    console.log('\n[0] 商品库静态：>=180 件、id 无重、17 类每类有货、旧回礼池兼容 9 件');
    const cat = await ev(`(function(){
      var by={};XZ.GIFTS.forEach(function(g){by[g.cat]=(by[g.cat]||0)+1;});
      var ids=XZ.GIFTS.map(function(g){return g.id;});
      return {total:XZ.GIFTS.length, unique:new Set(ids).size, by:by, back:XZ.GIFT_BACK.length};
    })()`);
    /* 件数只设下限（2026-11-24 扩到 17 类 403 件），写死具体数只会让下次扩库假红。
       原七类每类 >=25，新十类每类 >=16。 */
    ok('XZ.GIFTS >= 180 件', cat.total >= 180, 'total=' + cat.total);
    ok('id 无重', cat.unique === cat.total, 'unique=' + cat.unique + ' total=' + cat.total);
    const OLD7 = ['日常','出门','陪伴','吃饭','喝的','茶点','水果'];
    const NEW10 = ['睡眠','照顾','书房','花草','运动','穿戴','香气','洗护','数码','手作'];
    ok('17 类每类都有货（原七类 >=25，新十类 >=16）',
       Object.keys(cat.by).length === 17 &&
       OLD7.every(function(c){return (cat.by[c] || 0) >= 25;}) &&
       NEW10.every(function(c){return (cat.by[c] || 0) >= 16;}), JSON.stringify(cat.by));
    ok('旧回礼池仍保留 9 件（兼容，不再自动触发）', cat.back === 9, 'back=' + cat.back);
    ok('预设话术池 GIFT_THX 在且非空', await ev(`Array.isArray(XZ.GIFT_THX) && XZ.GIFT_THX.length >= 6`) === true);
    /* 2026-12-06：TA 送我 → 我收下，他说的是**送礼方**的话，不能再用道谢池。 */
    ok('送礼方话术池 GIFT_GIVE_SAY 在且与道谢池不重句',
      await ev(`(function(){var a=XZ.GIFT_GIVE_SAY||[];return Array.isArray(a)&&a.length>=6&&a.every(function(s){return XZ.GIFT_THX.indexOf(s)<0;});})()`) === true);
    /* 2026-12-06：收礼后的留言可以按概率走字卡，拼法与正常聊天同一套。 */
    const coreSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'core.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'css', 'muse-views.css'), 'utf8');
    ok('卡上留言的 white-space 规则在（v388 段，写在基础 .gift-rep 之后）',
      cssSrc.indexOf('.gift-rep{white-space:pre-wrap}') > cssSrc.indexOf('.gift-rep{margin:0;font-family:var(--f-fang)'));
    ok('字卡留言走正常回话那套（cardsPerBubble + joinCards）',
      /XZ\.giftCardText = function/.test(coreSrc) &&
      /XZ\.cardsPerBubble\(cid\)/.test(coreSrc) &&
      /joinCards\(parts, false, cid\)/.test(coreSrc));
    ok('cardPct 进夹取、出厂 40',
      /cardPct: isFinite\(cardPct\) \? Math\.max\(0, Math\.min\(100, cardPct\)\) : 40/.test(coreSrc));
    ok('回复设置有「互动后随机回话」礼物格并接线（替代旧收礼字卡格）',
      /id: 'sceneReply'/.test(appSrc) && /stSceneGiftPct/.test(appSrc) && /stSceneGiftPre/.test(appSrc));
    ok('出厂 cardPct=40、可真改', await ev(`(function(){var a=XZ.giftAutoCfg();return a.cardPct;})()`) === 40);
    /* 预设话术那几段（[2]/[4]）要把字卡概率钉成 0，否则 stubRand(0) 全走字卡分支。 */
    await ev(`XZ.giftAutoCfg().cardPct = 0; XZ.save()`);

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
        source:el?((el.querySelector('.gift-source')||{}).textContent||''):'',
        stage:!!(el&&el.querySelector('.gift-stage')),
        cardW:el?+el.getBoundingClientRect().width.toFixed(1):0,
        cardH:el?+el.getBoundingClientRect().height.toFixed(1):0,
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
    ok('A－1 商品海报图区在', g1.stage === true);
    ok('A－1 卡宽＝262px', Math.abs(g1.cardW - 262) < 1, 'cardW=' + g1.cardW);
    ok('A－1 卡高收在 263px 档', g1.cardH >= 250 && g1.cardH <= 280, 'cardH=' + g1.cardH);
    ok('来源写明商场与商品分类', /^商场 · /.test(g1.source), g1.source);
    ok('待领＝蜡印「赠」', g1.seal === '赠', g1.seal);
    ok('落款带日期（月.日）', /·\s*\d{1,2}\.\d{2}$/.test(g1.sign), g1.sign);
    ok('从余额扣了选中件的价格', w0 - g1.wallet === g1.pickFen, w0 + '→' + g1.wallet + ' 应扣 ' + g1.pickFen);
    ok('末尾追加不整表重画（首节点没换）', g1.firstSame === true);

    console.log('\n[2] giftRespond（rand=0）→ 必领＋卡上回一句，绝不回赠');
    const before2 = await ev(`(function(){var cid=XZ.contactId();return {msgs:XZ.chat(cid).msgs.length,inGifts:XZ.giftsOf(cid).filter(function(e){return e.side==='in';}).length};})()`);
    await stubRand(0);
    const res2 = await ev(`XZ.giftRespond(XZ.contactId(), ${JSON.stringify(g1.id)})`);
    await sleep(400);
    const s2 = await ev(`(function(){
      var cid=XZ.contactId();
      var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(g1.id)})m=x;});
      var out=null;
      XZ.giftsOf(cid).forEach(function(e){if(e.id===m.gift.lid)out=e;});
      return {
        status:m.gift.status, reps:(m.gift.reps||[]).map(function(r){return {who:r.who,text:r.text};}),
        outReplies:out?out.replies.map(function(r){return r.who+':'+r.text;}):null,
        msgs:XZ.chat(cid).msgs.length,
        inGifts:XZ.giftsOf(cid).filter(function(e){return e.side==='in';}).length
      };
    })()`);
    ok('返回 claimed=true', res2 && res2.claimed === true);
    ok('状态转 received', s2.status === 'received');
    ok('卡上回了一句（预设池第 0 句）', s2.reps.length === 1 && s2.reps[0].who === 'ta' && s2.reps[0].text === '收下啦，我很喜欢。', JSON.stringify(s2.reps));
    ok('册子同件 replies 同步长（ta 落账）', s2.outReplies && s2.outReplies.length === 1 && s2.outReplies[0] === 'ta:收下啦，我很喜欢。', JSON.stringify(s2.outReplies));
    ok('收礼不回赠：返回 back=null', res2.back === null);
    ok('收礼不回赠：聊天消息数不增加', s2.msgs === before2.msgs, s2.msgs + ' 应=' + before2.msgs);
    ok('收礼不回赠：收到礼物册不增加', s2.inGifts === before2.inGifts, s2.inGifts + ' 应=' + before2.inGifts);
    await restoreRand();

    console.log('\n[3] 反向（rand=0.99）→ 必领但一句不回，也不回赠');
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
    const backMid = await ev(`(function(){
      var cid=XZ.contactId();
      var e=XZ.giftAdd(cid,'in','量具-TA送件','🎁','量具back',0);
      XZ.push('ta','量具back',{kind:'gift',gift:{lid:e.id,name:'量具-TA送件',emoji:'🎁',fen:0,wish:'量具back',ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch();
      return XZ.chat().msgs[XZ.chat().msgs.length-1].id;
    })()`);
    await sleep(300);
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
    ok('1.2~2s 后卡上补了一句（rand=0 必中，送礼方第 0 句）', s4b.reps.length === 1 && s4b.reps[0] === '合手就好，我还怕挑错了。', JSON.stringify(s4b.reps));
    ok('补的这句不是道谢池（不再说「我收下了」）', s4b.reps.length === 1 && (await ev(`XZ.GIFT_THX.indexOf(${JSON.stringify(s4b.reps[0])}) < 0`)) === true);
    ok('同一句也落进册子那件', s4b.ledger && s4b.ledger.length === 1 && s4b.ledger[0] === 'ta:合手就好，我还怕挑错了。');
    ok('DOM 上画了 .gift-rep 行', s4b.domReps === 1);
    /* 2026-12-07：卡上留言要跟聊天气泡同一套 white-space，换行不被折成空格。 */
    ok('卡上留言保留换行（pre-wrap，与 .msg-bubble 同一口径）',
      await ev(`(function(){var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(backMid)}] .gift-rep');
        return !!el && getComputedStyle(el).whiteSpace === 'pre-wrap';})()`) === true);
    await restoreRand();

    console.log('\n[4b] 收礼后的留言按概率走字卡：张数与拼接跟正常聊天同一套（两向都量）');
    /* 出厂字卡库是空的（2026-11-20 口径），量具得自己灌一组主字卡，否则池空只能回落预设。
       量完原样恢复。 */
    const gsOld = await ev(`JSON.stringify(XZ.data.groups||[])`);
    await ev(`(function(){
      var gs=XZ.data.groups=XZ.data.groups||[];
      gs.push({id:'g_gift_card_probe', name:'量具主卡', category:'主字卡', scope:'public', contactId:'',
        cards:['今天降温了你多穿点','窗开了一条缝留给你','我把今天折起来夹在书里了']});
      XZ.touch(); return true;
    })()`);
    /* 先把多字卡钉成「必中 2 张、空格拼」：字卡那句就必须是两张主字卡拼出来的，
       而不是一张裸卡。 */
    const mcOld = await ev(`JSON.stringify(XZ.multiCfg())`);
    await ev(`(function(){
      XZ.settingPatch(XZ.contactId(),'multiCard',{on:true,pct:100,min:2,max:2,rand:false,syms:[' ']});
      XZ.giftAutoCfg().cardPct = 100; XZ.save(); return true;
    })()`);
    await stubRand(0);
    const cardLine = await ev(`(function(){
      var cid=XZ.contactId();
      var pool=XZ.pool('main',cid);
      function shaped(s){
        return !!s && s.indexOf(' ')>0 &&
          pool.some(function(p){return s.indexOf(p)===0;}) &&
          pool.some(function(p){return s.length>p.length && s.indexOf(p,s.length-p.length)>=0;});
      }
      var sayIn=XZ.giftSay(cid,'in'), sayOut=XZ.giftSay(cid);
      return {inSay:sayIn, outSay:sayOut, inOk:shaped(sayIn), outOk:shaped(sayOut),
        dbg:{pct:XZ.giftAutoCfg().cardPct, pool:pool.length, card:XZ.giftCardText(cid)},
        inHit:XZ.GIFT_GIVE_SAY.indexOf(sayIn)>=0||XZ.GIFT_THX.indexOf(sayIn)>=0,
        outHit:XZ.GIFT_THX.indexOf(sayOut)>=0||XZ.GIFT_GIVE_SAY.indexOf(sayOut)>=0};
    })()`);
    ok('cardPct=100 → TA 送的那张走字卡（两张主字卡拼成）', cardLine.inOk === true && cardLine.inHit === false, JSON.stringify(cardLine).slice(0, 180));
    ok('cardPct=100 → 我送的那张也走字卡（两向同一套）', cardLine.outOk === true && cardLine.outHit === false, JSON.stringify(cardLine).slice(0, 180));
    /* 没掷中时各自回落自己的预设池（1% 对 0.5＝不中）。 */
    await ev(`XZ.giftAutoCfg().cardPct = 1; XZ.save()`);
    await stubRand(0.5);
    const cardMiss = await ev(`(function(){var cid=XZ.contactId();
      return {inSay:XZ.giftSay(cid,'in'), outSay:XZ.giftSay(cid)};})()`);
    ok('没掷中 → 回落到送礼方预设池', await ev(`XZ.GIFT_GIVE_SAY.indexOf(${JSON.stringify(cardMiss.inSay)}) >= 0`) === true, cardMiss.inSay);
    ok('没掷中 → 回落到道谢预设池', await ev(`XZ.GIFT_THX.indexOf(${JSON.stringify(cardMiss.outSay)}) >= 0`) === true, cardMiss.outSay);
    await restoreRand();
    await ev(`(function(){XZ.settingPatch(XZ.contactId(),'multiCard',JSON.parse(${JSON.stringify(mcOld)}));
      XZ.data.groups = JSON.parse(${JSON.stringify(gsOld)});
      XZ.giftAutoCfg().cardPct = 0; XZ.touch(); XZ.save(); return true;})()`);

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
    /* 菜单项跟着「常驻监视」走（2026-12-03）：开着的那一位能跨会话引用，
       长按菜单里就会多一枚「从别处引用」，别把清单钉死成四项。
       2026-12-24 起单联系人（没有第二段对话可挑）不摆这一项。 */
    const xq7 = await ev(`(function(){
      var cur = XZ.contactId();
      var other = (XZ.contacts ? XZ.contacts() : []).some(function (c) { return c && c.id && c.id !== cur; });
      return !!(XZ.watchAlways && XZ.watchAlways(cur) && other);
    })()`);
    ok('礼物卡长按仍出消息菜单（复制/引用/(从别处引用)/多选/撤回）',
      Array.isArray(its7) && its7.join() === (xq7 ? '复制,引用,从别处引用,多选,撤回' : '复制,引用,多选,撤回'),
      JSON.stringify(its7));
    ok('不是红包那枚退回确认（菜单不是 confirm）', await ev(`!document.querySelector('.xz-confirm, .sheet-confirm')`) === true);
    await closeMenuByOutside();

    console.log('\n[8] TA 自动送礼：独立概率、日额度、余额与闸门');
    const autoCfg = await ev(`(function(){var c=XZ.giftAutoCfg();return {pct:c.pct,daily:c.daily};})()`);
    ok('出厂自动送礼＝5% / 每天 10 件', autoCfg.pct === 5 && autoCfg.daily === 10, JSON.stringify(autoCfg));
    await ev(`XZ.giftAutoCfg().pct=0;XZ.giftAutoCfg().daily=10;XZ.data.giftAutoDay={};XZ.save()`);
    ok('概率 0 → 不送', await ev(`XZ.giftAutoTry(XZ.contactId())`) === null);
    await ev(`XZ.giftAutoCfg().pct=100;XZ.permSet('giftAuto',false);XZ.save()`);
    ok('权限关 → 不送', await ev(`XZ.giftAutoTry(XZ.contactId())`) === null);
    await ev(`XZ.permSet('giftAuto',true);XZ.giftAutoCfg().daily=1;XZ.save()`);
    const autoBefore = await ev(`(function(){var cid=XZ.contactId();return {msgs:XZ.chat(cid).msgs.length,inGifts:XZ.giftsOf(cid).filter(function(e){return e.side==='in';}).length,ta:XZ.rpWallet(cid).ta};})()`);
    /* 2026-12-04：TA 那一侧多了「只发看看 / 求我买」两条姊妹分支，命中概率按人各一天一次。
       这一段量的是「真送礼」那一支，先把两条姊妹分支的概率钉成 0，别让随机走到那边。 */
    await ev(`(function(){window.__wSh=XZ.wishTaCfg().share;window.__wAsk=XZ.wishTaCfg().ask;
      XZ.wishTaSet(XZ.contactId(), {share:0, ask:0});return true;})()`);
    await stubRand(0);
    const autoHit = await ev(`XZ.giftAutoTry(XZ.contactId())`);
    const autoAfterDecision = await ev(`(function(){var cid=XZ.contactId();return {msgs:XZ.chat(cid).msgs.length,inGifts:XZ.giftsOf(cid).filter(function(e){return e.side==='in';}).length,ta:XZ.rpWallet(cid).ta,day:XZ.data.giftAutoDay[cid]};})()`);
    ok('命中 → 返回礼物与延迟', !!autoHit && autoHit.delay >= 1500 && autoHit.delay <= 4000, JSON.stringify(autoHit));
    ok('命中当场记日额度', autoAfterDecision.day && autoAfterDecision.day.n === 1, JSON.stringify(autoAfterDecision.day));
    ok('命中扣 TA 余额', autoAfterDecision.ta < autoBefore.ta, autoBefore.ta + '→' + autoAfterDecision.ta);
    ok('命中先收进收到礼物册', autoAfterDecision.inGifts === autoBefore.inGifts + 1);
    ok('日额度满 → 不再送', await ev(`XZ.giftAutoTry(XZ.contactId())`) === null);
    await sleep(1700);
    const autoAfterDelay = await ev(`(function(){var cid=XZ.contactId(),ms=XZ.chat(cid).msgs,m=ms[ms.length-1];return {count:ms.length,last:m&&m.kind==='gift'&&m.from==='ta'&&m.gift&&m.gift.status==='pending'};})()`);
    ok('延迟后落一张 TA 的待领卡', autoAfterDelay.count === autoBefore.msgs + 1 && autoAfterDelay.last === true, JSON.stringify(autoAfterDelay));
    await ev(`XZ.giftAutoCfg().daily=10;XZ.data.giftAutoDay={};XZ.save()`);
    await ev(`(function(){window.__isGroup=XZ.isGroup;XZ.isGroup=function(){return true;};return true;})()`);
    ok('群聊闸 → 不送', await ev(`XZ.giftAutoTry(XZ.contactId())`) === null);
    await ev(`(function(){XZ.isGroup=window.__isGroup;delete window.__isGroup;return true;})()`);
    await ev(`(function(){window.__nightOn=XZ.nightOn;XZ.nightOn=function(){return true;};return true;})()`);
    ok('夜间免打扰闸 → 不送', await ev(`XZ.giftAutoTry(XZ.contactId())`) === null);
    await ev(`(function(){XZ.nightOn=window.__nightOn;delete window.__nightOn;return true;})()`);
    await restoreRand();
    await ev(`(function(){XZ.wishTaSet(XZ.contactId(), {share:window.__wSh, ask:window.__wAsk});
      delete window.__wSh;delete window.__wAsk;return true;})()`);
    await ev(`XZ.giftAutoCfg().pct=5;XZ.giftAutoCfg().daily=10;XZ.save()`);

    console.log('\n[9] 发消息会独立调用自动送礼，不经过 giftRespond');
    await ev(`(function(){window.__giftAutoCalls=[];window.__giftAutoOld=XZ.giftAutoTry;XZ.giftAutoTry=function(cid){window.__giftAutoCalls.push(cid);return null;};return true;})()`);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具自动送礼接线';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true;})()`);
    await sleep(2700);
    const autoWire = await ev(`(function(){var out={calls:window.__giftAutoCalls.slice(),cid:XZ.contactId()};XZ.giftAutoTry=window.__giftAutoOld;delete window.__giftAutoOld;delete window.__giftAutoCalls;return out;})()`);
    ok('发送后调用 giftAutoTry(cid)', autoWire.calls.length === 1 && autoWire.calls[0] === autoWire.cid, JSON.stringify(autoWire));

    console.log('\n[10] 自建商品图片：有图显示图片，缺图回落 emoji');
    const testImgRef = await ev(`(function(){
      var svg='<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" rx="18" fill="#d9d9d9"/><circle cx="60" cy="52" r="22" fill="#777"/><path d="M28 104c4-22 20-32 32-32s28 10 32 32" fill="#777"/></svg>';
      return XZ.shopImgPut('g_custom_test_img','data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));
    })()`);
    ok('测试商品图已落 IDB', typeof testImgRef === 'string' && testImgRef.indexOf('idb:') === 0, testImgRef);
    await ev(`XZ.myShopGoodsUpsert({id:'g_custom_test_img',name:'量具图片商品',emoji:'🧸',fen:1234,cat:'日常',wish:'这是图片测试',imgRef:${JSON.stringify(testImgRef)}});XZ.save();document.querySelector('[data-act="gift"]').click()`);
    await sleep(250);
    await ev(`(function(){var q=document.querySelector('#gfQ');q.value='量具图片商品';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(350);
    await ev(`(function(){var el=document.querySelector('.gift-item[data-gfid="g_custom_test_img"]');if(el)el.click();return !!el;})()`);
    await sleep(150);
    await ev(`document.querySelector('[data-act="gf-send"]').click()`);
    await sleep(650);
    const imgCard = await ev(`(function(){
      var cid=XZ.contactId(),ms=XZ.chat(cid).msgs,m=ms[ms.length-1];
      var card=m&&m.gift?document.querySelector('.gift-card[data-gift="'+m.id+'"]'):null;
      var img=card&&card.querySelector('.gift-img'),stk=card&&card.querySelector('.gift-stk');
      return {ref:m&&m.gift?m.gift.imgRef:'',hasImg:!!(card&&card.classList.contains('has-img')),
        opacity:img?getComputedStyle(img).opacity:'',fit:img?getComputedStyle(img).objectFit:'',
        src:img?img.getAttribute('src'):'',natural:img?img.naturalWidth:0,
        emojiDisplay:stk?getComputedStyle(stk).display:''};
    })()`);
    ok('送礼消息带走 imgRef', imgCard.ref === testImgRef, imgCard.ref);
    ok('卡片显示真实图片', imgCard.hasImg === true && imgCard.opacity === '1' && imgCard.natural > 0, JSON.stringify(imgCard));
    ok('图片完整显示不裁切', imgCard.fit === 'contain', imgCard.fit);
    ok('有图时 emoji 退场', imgCard.emojiDisplay === 'none', imgCard.emojiDisplay);

    const missingMid = await ev(`(function(){
      var cid=XZ.contactId();
      var m=XZ.push('me','缺图回落',{kind:'gift',gift:{id:'g_custom_missing',name:'缺图商品',emoji:'🛠️',fen:0,wish:'图没了也要看见礼物',imgRef:'idb:shopimg-no-such',ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch();return m.id;
    })()`);
    await sleep(450);
    const missingCard = await ev(`(function(){
      var card=document.querySelector('.gift-card[data-gift="${missingMid}"]');
      var img=card&&card.querySelector('.gift-img'),stk=card&&card.querySelector('.gift-stk');
      return {hasImg:!!(card&&card.classList.contains('has-img')),opacity:img?getComputedStyle(img).opacity:'',
        missing:img?img.classList.contains('is-missing'):false,
        emojiDisplay:stk?getComputedStyle(stk).display:'',emoji:stk?stk.textContent:''};
    })()`);
    ok('缺图不显示破图', missingCard.hasImg === false && missingCard.opacity === '0' && missingCard.missing === true, JSON.stringify(missingCard));
    ok('缺图回落 emoji', missingCard.emojiDisplay !== 'none' && missingCard.emoji === '🛠️', JSON.stringify(missingCard));

    await ev(`XZ.myShopGoodsRemove('g_custom_test_img');XZ.touch()`);
    await sleep(350);
    const keptImg = await ev(`XZ.shopImgGet(${JSON.stringify(testImgRef)})`);
    ok('撤架不清已送礼卡片的图片', !!keptImg, keptImg ? 'bytes kept' : 'missing');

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
