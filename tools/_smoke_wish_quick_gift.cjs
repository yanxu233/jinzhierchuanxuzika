/* ===========================================================
   _smoke_wish_quick_gift.cjs — 橱窗卡长按「买下送TA」（2026-12-26）
   跑法：node tools/_smoke_wish_quick_gift.cjs（自起 8974 server，430×900）

   用户口径：「联系人在聊天里发送给我看的礼物，长按以后可以有快捷购买并赠送的功能」
   守这些：
     · 静态：core 有 wishQuickGift（shop 扣我的钱落礼物册＋我送礼物卡；
       takeout 走 takeoutAutoOrder to:ta by:me pay:me），ask=1 转 wishBuyTa；
       view 长按菜单只给 TA 发来的有货 wish 卡加「买下送TA」，doMsgAct 调 core。
     · 运行期：
       1) TA 发来的「给你看看」商场橱窗卡（ask=0）本来没有动作钮；
          长按菜单多出「买下送TA」，点它扣钱、礼物册落 out 一条、聊天落我送的礼物卡；
          原卡仍 ask=0、不改成求购卡状态机的 accepted；
       2) 外卖橱窗卡长按同一项 → 下一单送到 TA 那边（to=ta, by=me）且从我的账扣；
       3) TA 求购卡（ask=1）未应时也有这一项，点了照 wishBuyTa 应下；
          已应下的求购卡不再出这一项（反向对照）；
       4) 普通 TA 文本消息 / 我发的橱窗卡 / 功能关掉时不出这一项（反向对照）；
       5) 控制台零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC = path.resolve(__dirname, '..');
const ROOT = path.resolve(process.env.XZ_ROOT || SRC);
const PORT = 8974;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wish-quick-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function strip(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }

const CORE = strip(fs.readFileSync(path.join(SRC, 'js/core.js'), 'utf8'));
const VIEW = strip(fs.readFileSync(path.join(SRC, 'js/view-chuanxun.js'), 'utf8'));

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== 源码 ===');
  ok('core 有 wishQuickGift', /XZ\.wishQuickGift = function/.test(CORE));
  ok('求购卡转回 wishBuyTa', /if \(w\.ask\) return XZ\.wishBuyTa\(cid, mid\)/.test(CORE));
  ok('商场档扣我的钱 + 礼物册 out + 我送礼物卡',
    /XZ\.rpWalletAdd\('my', -total, cid\)/.test(CORE) &&
    /XZ\.giftAdd\(cid, 'out', name/.test(CORE) &&
    /XZ\.push\('me', wishPick\(XZ\.WISH_SAY\.yesShop\)/.test(CORE));
  ok('外卖档送到 TA 那边、由我买、我付账',
    /to: 'ta', by: 'me', pay: 'me'/.test(CORE) &&
    /XZ\.takeoutAutoOrder\(cid, \{[\s\S]{0,200}shopId: w\.shopId/.test(CORE));
  ok('view 有 wishQuickGiftOk 判断', /function wishQuickGiftOk\(m\)/.test(VIEW) &&
    /m\.kind !== 'wish' \|\| !m\.wish \|\| m\.from !== 'ta'/.test(VIEW) &&
    /!Array\.isArray\(w\.items\) \|\| !w\.items\.length/.test(VIEW));
  ok('长按菜单多出「买下送TA」（act=wishgift）',
    /if \(wishQuickGiftOk\(m\)\) its\.push\(\{ act: 'wishgift', label: '买下送TA', icon: I\.gift \}\)/.test(VIEW));
  ok('doMsgAct 调 wishQuickGift', /act === 'wishgift'[\s\S]{0,220}XZ\.wishQuickGift\(XZ\.contactId\(\), m && m\.id\)/.test(VIEW));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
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
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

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
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    await send('Page.navigate', { url: BASE + '?_ms=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(600); break; }
      await sleep(150);
    }
    const dismiss = () => ev(`(function(){['.gate','.hello','#boot','.confirm','.ov'].forEach(function(s){
      document.querySelectorAll(s).forEach(function(n){ if(!n.classList.contains('cx')) n.remove(); }); }); return true;})()`);
    await dismiss();

    const setup = await ev(`(function(){
      XZ._cxReplyOrig = XZ.cxReply;
      XZ.cxReply = null;
      XZ._nightOrig = XZ.nightOn;
      XZ.nightOn = function(){ return false; };
      XZ._giftRespondOrig = XZ.giftRespond;
      XZ.giftRespond = null;
      XZ._sceneSayOrig = XZ.sceneSay;
      XZ.sceneSay = null;
      return { cid: XZ.contactId(), my: XZ.rpWallet(XZ.contactId()).my };
    })()`);
    const cid = setup.cid;
    const walletMy = () => ev(`XZ.rpWallet(${JSON.stringify(cid)}).my`);
    const lastMsg = () => ev(`(function(){var ms=XZ.chat(${JSON.stringify(cid)}).msgs;return ms[ms.length-1];})()`);

    const longPress = async (sel) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(650);
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(120);
      return true;
    };
    const menuActs = () => ev(`(function(){var m=document.querySelector('body > .msg-menu');if(!m)return null;return [].map.call(m.querySelectorAll('.mm-i'),function(b){return {act:b.getAttribute('data-mm'),label:b.textContent.trim()};});})()`);
    const closeMenu = async () => {
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:5,clientY:5,button:0,pointerId:9,isPrimary:true}))`);
      await sleep(60);
    };
    const clickMenu = async (act) => {
      await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm=${JSON.stringify(act)}]');if(b)b.click();return !!b;})()`);
      await sleep(250);
    };

    console.log('\n=== [1] TA 发来的商场橱窗卡（给你看看）长按买下送TA ===');
    const shareA = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var gs = XZ.allGifts().filter(function(g){ return (g.fen||0) > 0; });
      var g = gs[0];
      var m = XZ.wishSend(cid, { domain:'shop', ask:0,
        items:[XZ.wishGoodItem(g, 1)], note:'顺手发给你看看。' }, { by:'ta', silent:true });
      if (!m) return null;
      return { id:m.id, ask:m.wish.ask, fen:m.wish.fen, name:m.wish.items[0].name };
    })()`);
    ok('造出一张 TA 的橱窗卡（ask=0）', !!shareA && shareA.ask === 0 && shareA.fen > 0, JSON.stringify(shareA));
    await sleep(300);
    await dismiss();
    ok('橱窗卡上没有实体动作钮（只有求购卡才有）',
      await ev(`document.querySelectorAll('[data-wish="${shareA.id}"] .wish-act').length`) === 0);
    const lp1 = await longPress(`[data-wish="${shareA.id}"]`);
    ok('长按橱窗卡能开出菜单', lp1 && !!(await menuActs()));
    const acts1 = await menuActs();
    ok('菜单里有「买下送TA」', !!acts1 && acts1.some(a => a.act === 'wishgift' && a.label === '买下送TA'), JSON.stringify(acts1));
    const before1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      return { my:XZ.rpWallet(cid).my, gifts:XZ.giftsOf(cid).length, msgs:XZ.chat(cid).msgs.length };
    })()`);
    await clickMenu('wishgift');
    await sleep(400);
    const after1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ms=XZ.chat(cid).msgs, last=ms[ms.length-1];
      var gs=XZ.giftsOf(cid);
      var m=null; ms.forEach(function(x){ if(x.id===${JSON.stringify(shareA.id)}) m=x; });
      return { my:XZ.rpWallet(cid).my, gifts:gs.length, g0:gs[0], lastKind:last.kind,
        lastFrom:last.from, g:last.gift, status:m.wish.status, ask:m.wish.ask,
        ref:m.wish.ref, bananas:gs.filter(function(x){return x.side==='out'&&x.name===${JSON.stringify(shareA.name)};}).length };
    })()`);
    ok('扣了我的钱（按卡上价）', after1.my === before1.my - shareA.fen, before1.my + ' → ' + after1.my + ' 价 ' + shareA.fen);
    ok('礼物册落了 out 一条（名字/价格对）',
      after1.gifts === before1.gifts + 1 && after1.g0 && after1.g0.side === 'out' &&
      after1.g0.name === shareA.name && after1.g0.price === shareA.fen, JSON.stringify(after1.g0));
    ok('聊天落了一张我送的礼物卡（待领）',
      after1.lastKind === 'gift' && after1.lastFrom === 'me' && after1.g &&
      after1.g.status === 'pending' && after1.g.name === shareA.name && after1.g.fen === shareA.fen &&
      after1.g.lid === after1.g0.id, JSON.stringify(after1.g));
    ok('原卡仍 ask=0、不改成 accepted，只记 ref', after1.ask === 0 && after1.status === 'open' && !!after1.ref,
      JSON.stringify({ ask: after1.ask, status: after1.status, ref: after1.ref }));
    ok('toast 说清买下并送出', await ev(`document.body.textContent.indexOf('买下了，送给') >= 0`));

    console.log('\n=== [2] TA 发来的外卖橱窗卡长按买下送TA（送到 TA 那边） ===');
    const wmBefore = await ev(`XZ.takeoutOf(${JSON.stringify(cid)}).length`);
    const tkCard = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var shop = XZ.takeoutShops()[0];
      var it = shop.items[0];
      var m = XZ.wishSend(cid, { domain:'takeout', ask:0, shopId:shop.id, shop:shop.name,
        items:[XZ.wishDishItem(it, 2, '', 0)], note:'这家的招牌' }, { by:'ta', silent:true });
      return m ? { id:m.id, fen:m.wish.fen, name:it.name, shop:shop.name } : null;
    })()`);
    ok('造出一张 TA 的外卖橱窗卡', !!tkCard && tkCard.fen > 0, JSON.stringify(tkCard));
    await sleep(300);
    await dismiss();
    await longPress(`[data-wish="${tkCard.id}"]`);
    const acts2 = await menuActs();
    ok('外卖橱窗卡长按也有「买下送TA」', !!acts2 && acts2.some(a => a.act === 'wishgift'), JSON.stringify(acts2));
    const myBefore2 = await walletMy();
    await clickMenu('wishgift');
    await sleep(500);
    const after2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var os=XZ.takeoutOf(cid), o=os[os.length-1], ms=XZ.chat(cid).msgs, last=ms[ms.length-1];
      var m=null; ms.forEach(function(x){ if(x.id===${JSON.stringify(tkCard.id)}) m=x; });
      return { n:os.length, to:o.to, by:o.by, fen:o.fen, items:(o.items||[]).length,
        my:XZ.rpWallet(cid).my, lastKind:last.kind, lastFrom:last.from,
        ask:m.wish.ask, status:m.wish.status, ref:m.wish.ref };
    })()`);
    ok('真下了一单：送到 TA、由我买、按卡上份数',
      after2.n === wmBefore + 1 && after2.to === 'ta' && after2.by === 'me' &&
      after2.items >= 1 && after2.fen === tkCard.fen, JSON.stringify(after2));
    ok('外卖钱从我的账扣', after2.my === myBefore2 - tkCard.fen, myBefore2 + ' → ' + after2.my);
    ok('落的是我发的外卖小票卡', after2.lastKind === 'takeout' && after2.lastFrom === 'me');
    ok('外卖橱窗原卡仍 ask=0、不转 accepted', after2.ask === 0 && after2.status === 'open' && !!after2.ref);

    console.log('\n=== [3] 求购卡（ask=1）：未应有这一项、应下后不再出（反向） ===');
    const askCard = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      (XZ.data.wishTaAsk = XZ.data.wishTaAsk || {})[cid] = { d: new Date().toDateString(), n: 0, sh: 0 };
      var m = XZ.wishTaTry(cid, 'shop', 100);
      if (!m) return null;
      m = XZ.chat(cid).msgs[XZ.chat(cid).msgs.length-1];
      return { id:m.id, fen:m.wish.fen };
    })()`);
    ok('造出一张 TA 的求购卡（ask=1/open）', !!askCard, JSON.stringify(askCard));
    await sleep(300);
    await dismiss();
    await longPress(`[data-wish="${askCard.id}"]`);
    const acts3 = await menuActs();
    ok('求购卡未应时长按菜单也有「买下送TA」', !!acts3 && acts3.some(a => a.act === 'wishgift'), JSON.stringify(acts3));
    const myBefore3 = await walletMy();
    await clickMenu('wishgift');
    await sleep(400);
    const after3 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ms=XZ.chat(cid).msgs, m=null; ms.forEach(function(x){ if(x.id===${JSON.stringify(askCard.id)}) m=x; });
      var last=ms[ms.length-1];
      return { status:m.wish.status, my:XZ.rpWallet(cid).my, lastKind:last.kind, lastFrom:last.from, tail:ms.slice(-4).map(function(x){return x.from+':'+(x.kind||'txt')+':'+String(x.text||'').slice(0,12);}) };
    })()`);
    ok('点了照 wishBuyTa 应下：卡转 accepted、落我送的礼物卡、扣我钱',
      after3.status === 'accepted' && after3.lastKind === 'gift' && after3.lastFrom === 'me' &&
      after3.my === myBefore3 - askCard.fen, JSON.stringify(after3));
    await sleep(250);
    await longPress(`[data-wish="${askCard.id}"]`);
    const acts4 = await menuActs();
    ok('应下后的求购卡不再出「买下送TA」',
      !!acts4 && !acts4.some(a => a.act === 'wishgift'), JSON.stringify(acts4));
    await closeMenu();

    console.log('\n=== [4] 反向：普通 TA 文本 / 我发的橱窗卡 / 功能关掉 ===');
    const plain = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m = XZ.push('ta', '普通一句话', null, cid); XZ.touch();
      return m.id;
    })()`);
    await sleep(300);
    await dismiss();
    await longPress(`.msg[data-mid="${plain}"]`);
    const actsP = await menuActs();
    ok('普通 TA 文本消息菜单没有「买下送TA」',
      !!actsP && !actsP.some(a => a.act === 'wishgift'), JSON.stringify(actsP));
    await closeMenu();

    const mine = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var shop = XZ.takeoutShops()[0];
      var m = XZ.wishSend(cid, { domain:'shop', ask:0,
        items:[{ name:'我分享的一件', emoji:'🎁', fen:100, qty:1 }], ask:0 }, { silent:true });
      return m ? m.id : '';
    })()`);
    await sleep(300);
    await dismiss();
    await longPress(`[data-wish="${mine}"]`);
    const actsM = await menuActs();
    ok('我自己发的橱窗卡长按菜单没有「买下送TA」',
      !!actsM && !actsM.some(a => a.act === 'wishgift'), JSON.stringify(actsM));
    await closeMenu();

    const offRes = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      (XZ.data.wishTaAsk = XZ.data.wishTaAsk || {})[cid] = { d: new Date().toDateString(), n: 0, sh: 0 };
      var m = XZ.wishTaShare(cid, 'shop', 100);
      XZ.featSet('gift', false);
      return m ? m.id : '';
    })()`);
    await sleep(300);
    await dismiss();
    await longPress(`[data-wish="${offRes}"]`);
    const actsOff = await menuActs();
    ok('gift 功能关掉后不出「买下送TA」',
      !!actsOff && !actsOff.some(a => a.act === 'wishgift'), JSON.stringify(actsOff));
    await closeMenu();
    await ev(`XZ.featSet('gift', true); true`);

    console.log('\n=== [5] 零异常 ===');
    ok('控制台无异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n合计：' + pass + ' 过 / ' + fail + ' 挂');
  process.exit(fail ? 1 : 0);
})().catch(function (e) {
  console.error(e && e.stack || e);
  process.exit(1);
});
