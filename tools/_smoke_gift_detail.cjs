/* ===========================================================
   _smoke_gift_detail.cjs — 礼物屋「点商品→独立详情页→赠送」新流程
   跑法：node tools/_smoke_gift_detail.cjs（需 8766 端口在跑）

   量这些：
   0. 清单面板只管挑：#giftPanel 里没有留言框、没有送按钮；
   1. 点一件 → 面板原地换页进详情（#giftPanel 内容换成详情），**不开第二层弹层**
      （没有 .ov/.sheet——整页版和抽屉摞层版都被用户退回），
      大 emoji/名字/价格/本来那句齐，抬头＝「‹ 回商场」＋商品名＋收起；
   2. 留言 #gfWish 在详情体里、送按钮 gf-send 在面板底部 .gf-foot 常驻行；
   3. 自定义留言随卡送出、余额照扣、面板收起回聊天；
   4. 「‹ 回商场」返回清单（选中件还亮着）；
   5. 换类只筛格子、清掉不在新类的选中；控制台无异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-gift-detail-' + Date.now());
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
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    console.log('\n[0] 清单面板只管挑：没有留言框、没有送按钮');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(250);
    const panel = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      return {open:!!p&&!p.hidden, wish:!!p.querySelector('#gfWish'), send:!!p.querySelector('[data-act="gf-send"]'),
        grid:p.querySelectorAll('.gift-item').length};
    })()`);
    ok('清单面板打开', panel.open === true);
    ok('清单里没有留言输入框（搬到详情页）', panel.wish === false);
    ok('清单里没有送按钮（搬到详情页）', panel.send === false);
    ok('清单里有商品格子', panel.grid > 0, 'grid=' + panel.grid);

    console.log('\n[1] 点一件 → 面板原地换页进详情，不开第二层弹层');
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(250);
    const d1 = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      var bd=p.querySelector('.rp-body .gd-view');
      var first=XZ.GIFTS.filter(function(g){return g.cat===XZ.GIFT_CATS[0];})[0];
      return {
        panelOpen:!!p&&!p.hidden,
        noSheet:!!(document.querySelector('.ov')||document.querySelector('.sheet')),
        back:p.querySelector('[data-act="gf-back"]')?p.querySelector('[data-act="gf-back"]').textContent.trim():'', close:!!p.querySelector('[data-act="gf-close"]'),
        title:p.querySelector('.stk-t')?p.querySelector('.stk-t').textContent:'',
        emoji:bd?(bd.querySelector('.gd-emoji').textContent || (bd.querySelector('.gd-emoji svg')?'[art]':'')):'',
        name:bd?bd.querySelector('.gd-name').textContent:'',
        price:bd?bd.querySelector('.gd-price').textContent:'',
        say:bd?bd.querySelector('.gd-say').textContent:'',
        wantName:first.name, wantSay:first.wish||'一份心意'
      };
    })()`);
    ok('面板还开着（详情在面板内换页）', d1.panelOpen === true);
    ok('没有第二层弹层（无 .ov/.sheet）', d1.noSheet === false);
    ok('抬头有「‹ 回商场」返回', d1.back === '‹ 回商场', d1.back);
    ok('抬头有「收起」', d1.close === true);
    ok('抬头标题＝商品名', d1.title === d1.wantName, d1.title + ' / ' + d1.wantName);
    ok('大图在（emoji 或插画）', !!d1.emoji, d1.emoji);
    ok('名字对得上清单第一件', d1.name === d1.wantName, d1.name);
    ok('价格档在', !!d1.price, d1.price);
    ok('「本来想跟你说」＝出厂那句', d1.say === d1.wantSay, d1.say);

    console.log('\n[2] 留言在详情体里、送按钮钉在面板底部 .gf-foot');
    const d2 = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      var bd=p.querySelector('.rp-body'), ft=p.querySelector('.gf-foot');
      return {wishInBd:!!bd.querySelector('#gfWish'), sendInFt:!!(ft&&ft.querySelector('[data-act="gf-send"]')),
        sendInBd:!!bd.querySelector('[data-act="gf-send"]'), sendText:ft?ft.querySelector('[data-act="gf-send"]').textContent:''};
    })()`);
    ok('留言输入框在详情体里', d2.wishInBd === true);
    ok('送按钮在 .gf-foot 常驻行', d2.sendInFt === true);
    ok('送按钮不在滚动 body 里', d2.sendInBd === false);
    ok('送按钮文案＝送给 TA', d2.sendText.indexOf('送给') === 0, d2.sendText);

    console.log('\n[3] 自定义留言随卡送出、余额照扣、面板收起');
    const w0 = await ev(`(function(){window.__firstFen=XZ.GIFTS.filter(function(g){return g.cat===XZ.GIFT_CATS[0];})[0].fen;return XZ.rpWallet().my;})()`);
    await ev(`(function(){document.querySelector('#giftPanel #gfWish').value='量具自定义的那句';return true;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-send"]').click()`);
    await sleep(400);
    const d3 = await ev(`(function(){
      var ms=XZ.chat().msgs, m=ms[ms.length-1];
      return {wish:m.gift&&m.gift.wish, top:m.gift&&m.gift.name,
        ov:!!document.querySelector('.ov'), panelOpen:!!(document.querySelector('#giftPanel')&&!document.querySelector('#giftPanel').hidden),
        wallet:XZ.rpWallet().my, firstFen:window.__firstFen};
    })()`);
    ok('卡上留言＝详情页填的那句', d3.wish === '量具自定义的那句', d3.wish);
    ok('送出后没有弹层残留', d3.ov === false);
    ok('送出后面板收起', d3.panelOpen === false);
    ok('余额按商品价格扣了', w0 - d3.wallet === d3.firstFen, w0 + '→' + d3.wallet + ' 应扣 ' + d3.firstFen);

    console.log('\n[4] 「‹ 回商场」返回清单、选中件还亮');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(200);
    await ev(`document.querySelectorAll('#giftPanel .gift-item')[1].click()`);
    await sleep(200);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(300);
    const d4 = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      return {ov:!!document.querySelector('.ov'), panelOpen:!!p&&!p.hidden,
        backList:!!p.querySelector('.gift-grid'), detail:!!p.querySelector('.gd-view'),
        selCount:p?p.querySelectorAll('.gift-item.sel').length:0};
    })()`);
    ok('返回后没有弹层', d4.ov === false);
    ok('返回后清单还开着', d4.panelOpen === true);
    ok('回的是清单（商品格回来了）', d4.backList === true && d4.detail === false);
    ok('选中件还亮着', d4.selCount === 1, 'sel=' + d4.selCount);

    console.log('\n[5] 换类只筛格子、清掉不在新类的选中');
    const d5 = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      var before=p.querySelectorAll('.gift-item.sel').length;
      var cats=p.querySelectorAll('[data-gfcat]');
      cats[1].click();
      return {before:before, after:document.querySelector('#giftPanel').querySelectorAll('.gift-item.sel').length};
    })()`);
    await sleep(150);
    ok('换类后选中件清空（不在新类里）', (await ev(`document.querySelector('#giftPanel').querySelectorAll('.gift-item.sel').length`)) === 0);
    ok('换类前有选中', d5.before === 1);

    ok('控制台无异常', errors.length === 0, errors.join(' | '));
    console.log('\n_result ' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('ERR', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    if (ws) try { ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
