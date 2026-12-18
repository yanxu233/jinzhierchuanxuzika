/* 三本书的顺序（2026-12-04 用户口径：大众字卡 → 公用字卡 → 专属字卡）：
   ① 字卡库抬头三枚页签        ② 导入预览的书 chips ＋ 预览列表按书分组的先后
   ③ 本次导入回看的书 chips 与「移到」三枚钮
   ④ 分组长按快捷层的「这本书」  ⑤ 组设置的「这本书」  ⑥ 新建分组的「归谁」
   ⑦ 表情包面板抬头四本          ⑧ 拍一拍面板抬头四本
   ＋ 反向对照：把 DOM 顺序对调，判据必须翻红。
   临时 profile，自起 8838。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8838;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-book-order-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function P(x) { return JSON.stringify(x); }

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = [];
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list.length) break; } catch (e) {} await sleep(200); }
    const page = list.find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push(d.text + ' ' + ((d.exception && d.exception.description) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error(d.text + ' :: ' + ((d.exception && d.exception.description) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result.result.value;
    };
    const click = async sel => {
      const done = await ev(`(function(){var e=document.querySelector(${P(sel)});if(!e)return false;e.click();return true;})()`);
      if (!done) throw new Error('点不到 ' + sel);
      await sleep(200);
    };
    const waitFor = async (expr, ms) => {
      const t = Date.now();
      while (Date.now() - t < (ms || 5000)) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(120);
      }
      return false;
    };
    const shot = async name => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
    };
    const closeSheet = async () => {
      await ev(`(function(){try{XZ.closeSheet()}catch(e){}return true})()`);
      await sleep(300);
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_bookorder=' + Date.now() });
    await waitFor(`typeof XZ==='object' && !!document.querySelector('.view.cx')`, 15000);
    await ev(`XZ.splash.hide()`);
    await ev(`(function(){var x=document.querySelector('.hello-x');if(x)x.click();var b=document.querySelector('#boot');if(b)b.remove();return true;})()`);
    await sleep(400);

    /* 预置：三本书各有主字卡 / 表情包 / 拍一拍各一组 */
    await ev(`(function(){
      XZ.data.groups = [];
      XZ.data.contacts = XZ.data.contacts || [];
      if (!XZ.data.contacts.some(function(c){return c.id==='c0';})) XZ.data.contacts.push({id:'c0',name:'联系人',kind:'single'});
      function mk(scope, cat, name, cards){
        var g = XZ.newGroup({ name: name, category: cat, scope: scope, contactId: scope === 'own' ? 'c0' : '' });
        XZ.addCards(g.id, cards);
        return g.id;
      }
      window.__g = {
        mainMass: mk('mass','主字卡','大主',['大众一句']),
        mainPub:  mk('public','主字卡','公主',['公用一句']),
        mainOwn:  mk('own','主字卡','专主',['专属一句']),
        stkMass:  mk('mass','表情包','大表',['idb:bo-mass-1']),
        stkPub:   mk('public','表情包','公表',['idb:bo-pub-1']),
        stkOwn:   mk('own','表情包','专表',['idb:bo-own-1']),
        pkMass:   mk('mass','拍一拍','大拍',['弹了弹']),
        pkPub:    mk('public','拍一拍','公拍',['碰了碰']),
        pkOwn:    mk('own','拍一拍','专拍',['打了打'])
      };
      XZ.touch();
      XZ.go('cards');
      return true;
    })()`);
    await waitFor(`!!document.querySelector('.view.lib') && document.querySelectorAll('#libTabs .lib-tab').length === 3`, 10000);

    console.log('\n=== [1] 字卡库抬头三本 ===');
    const tabOrder = await ev(`Array.from(document.querySelectorAll('#libTabs .lib-tab .bt')).map(function(b){return b.textContent.trim();})`);
    ok('字卡库页签：大众字卡 / 公用字卡 / 专属字卡', JSON.stringify(tabOrder) === JSON.stringify(['大众字卡', '公用字卡', '专属字卡']), JSON.stringify(tabOrder));
    /* 反向对照：DOM 里把前两枚对调，同一条判据必须翻红 */
    const rev = await ev(`(function(){
      var box = document.querySelector('#libTabs');
      var bs = Array.prototype.slice.call(box.querySelectorAll('.lib-tab'));
      box.insertBefore(bs[1], bs[0]);
      var now = Array.prototype.slice.call(box.querySelectorAll('.lib-tab .bt')).map(function(b){return b.textContent.trim();});
      var same = JSON.stringify(now) === JSON.stringify(['大众字卡','公用字卡','专属字卡']);
      box.insertBefore(bs[0], bs[1]);
      return { now: now, same: same };
    })()`);
    ok('【反向对照】页签对调后判据翻红', rev.same === false, JSON.stringify(rev.now));

    console.log('\n=== [2] 新建分组「归谁」 ===');
    await click('#libNew');
    await waitFor(`!!document.querySelector('#ngScope')`, 4000);
    const ngOrder = await ev(`Array.from(document.querySelectorAll('#ngScope button')).map(function(b){return b.textContent.trim();})`);
    ok('新建分组：大众 / 公用 / 专属', JSON.stringify(ngOrder) === JSON.stringify(['大众', '公用', '专属']), JSON.stringify(ngOrder));
    await closeSheet();

    console.log('\n=== [3] 导入预览的书 chips 与列表先后 ===');
    const pkg = {
      app: 'xuzika-cards', v: 2, time: Date.now(), groups: [
        { name: 'P-公用', category: '主字卡', scope: 'public', contactId: '', ask: false, cards: ['p1'] },
        { name: 'P-大众', category: '主字卡', scope: 'mass', contactId: '', ask: false, cards: ['p2'] },
        { name: 'P-专属', category: '主字卡', scope: 'own', contactId: 'c0', ask: false, cards: ['p3'] }
      ]
    };
    await click('[data-act="more"]');
    await waitFor(`!!document.querySelector('.sheet')`, 4000);
    await click('.sheet [data-a="import"]');
    await waitFor(`!!document.querySelector('#imText')`, 5000);
    await ev(`(function(){
      var t = document.querySelector('#imText');
      t.value = ${P(JSON.stringify(pkg))};
      t.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await click('#imGo');
    await waitFor(`document.querySelectorAll('#imPrevList .xp-row').length === 3`, 6000);
    const imBooks = await ev(`Array.from(document.querySelectorAll('#imBookChips button')).map(function(b){return b.textContent.replace(/[0-9]+$/,'').trim();})`);
    ok('导入预览书 chips：全部 / 大众 / 公用 / 专属', JSON.stringify(imBooks) === JSON.stringify(['全部', '大众', '公用', '专属']), JSON.stringify(imBooks));
    const prevOrder = await ev(`Array.from(document.querySelectorAll('#imPrevList .xp-row .xp-k')).map(function(b){return (b.textContent||'').trim().slice(0,6);})`);
    ok('预览列表也按 大众 → 公用 → 专属 排（包里写的是另一种顺序）',
      prevOrder.length === 3 && prevOrder[0].indexOf('P-大众') === 0 && prevOrder[1].indexOf('P-公用') === 0 && prevOrder[2].indexOf('P-专属') === 0,
      JSON.stringify(prevOrder));
    await shot('_book_order_import.png');
    await closeSheet();

    console.log('\n=== [4] 本次导入回看 ===');
    await ev(`(function(){
      var g = window.__g;
      localStorage.setItem('xz-lib-import', JSON.stringify({ at: Date.now(), ids: [g.mainMass, g.mainPub, g.mainOwn], newIds: [] }));
      XZ.go('chuanxun');
      return true;
    })()`);
    await sleep(700);
    await ev(`XZ.go('cards')`);
    await waitFor(`!!document.querySelector('.view.lib') && !!document.querySelector('#libImpOpen')`, 8000);
    await click('#libImpOpen');
    await waitFor(`!!document.querySelector('#irBookChips')`, 4000);
    const irBooks = await ev(`Array.from(document.querySelectorAll('#irBookChips button')).map(function(b){return b.textContent.replace(/[0-9]+$/,'').trim();})`);
    ok('回看书 chips：全部 / 大众 / 公用 / 专属', JSON.stringify(irBooks) === JSON.stringify(['全部', '大众', '公用', '专属']), JSON.stringify(irBooks));
    const irMove = await ev(`(function(){
      var bd = document.querySelector('#irMoveMass').parentNode;
      return Array.prototype.slice.call(bd.querySelectorAll('button')).map(function(b){return b.textContent.trim();});
    })()`);
    ok('回看「移到」三枚：大众 / 公用 / 专属', JSON.stringify(irMove) === JSON.stringify(['大众', '公用', '专属']), JSON.stringify(irMove));
    await closeSheet();
    await ev(`localStorage.removeItem('xz-lib-import')`);

    console.log('\n=== [5] 分组长按快捷层与组设置 ===');
    await ev(`XZ.go('cards')`);
    await waitFor(`!!document.querySelector('.lib-brow[data-g="' + (await ev('window.__g.mainPub')) + '"]')`, 6000);
    const gid = await ev(`window.__g.mainPub`);
    /* 先切到公用那本，长按它的组行 */
    await click('#libTabs [data-s="public"]');
    await sleep(300);
    await ev(`(function(){
      var row=document.querySelector('.lib-brow[data-g=${P(gid)}]');
      var r=row.getBoundingClientRect();
      row.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',button:0,clientX:r.left+20,clientY:r.top+20}));
      return true;
    })()`);
    await sleep(650);
    await ev(`(function(){var row=document.querySelector('.lib-brow[data-g=${P(gid)}]');if(row)row.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',button:0}));return true;})()`);
    ok('长按开快捷层', await waitFor(`!!document.querySelector('#qkScope')`, 4000));
    const qkOrder = await ev(`Array.from(document.querySelectorAll('#qkScope button')).map(function(b){return b.textContent.trim();})`);
    ok('快捷层「这本书」：大众 / 公用 / 专属', JSON.stringify(qkOrder) === JSON.stringify(['大众', '公用', '专属']), JSON.stringify(qkOrder));
    await click('#qkSet');
    ok('组设置打开', await waitFor(`!!document.querySelector('#gsScopeSeg')`, 4000));
    const gsOrder = await ev(`Array.from(document.querySelectorAll('#gsScopeSeg button')).map(function(b){return b.textContent.trim();})`);
    ok('组设置「这本书」：大众 / 公用 / 专属', JSON.stringify(gsOrder) === JSON.stringify(['大众', '公用', '专属']), JSON.stringify(gsOrder));
    await closeSheet();

    console.log('\n=== [6] 表情包面板 ===');
    await ev(`XZ.go('chuanxun')`);
    await waitFor(`!!document.querySelector('#chatList')`, 8000);
    await sleep(300);
    await click('[data-act="sticker"]');
    ok('表情包面板打开', await waitFor(`!!document.querySelector('#stkPanel') && !document.querySelector('#stkPanel').hidden`, 5000));
    const stkBooks = await ev(`Array.from(document.querySelectorAll('#stkPanel .stk-books button')).map(function(b){return b.textContent.trim();})`);
    ok('表情包抬头：大众 / 公用 / 专属 / 我的', JSON.stringify(stkBooks) === JSON.stringify(['大众', '公用', '专属', '我的']), JSON.stringify(stkBooks));
    await shot('_book_order_stk.png');
    await ev(`(function(){var b=document.querySelector('#stkPanel [data-act="stk-close"]');if(b)b.click();return true})()`);
    await sleep(400);

    console.log('\n=== [7] 拍一拍面板 ===');
    await ev(`(function(){ if(XZ.push){ XZ.push('ta','测试一句'); XZ.touch(); } return true })()`);
    await sleep(600);
    await ev(`(function(){var a=document.querySelector('.msg.msg-in .mav')||document.querySelector('#chatList .mav');if(a)a.click();return true})()`);
    ok('拍一拍面板打开', await waitFor(`!!document.querySelector('#pokePanel') && !document.querySelector('#pokePanel').hidden`, 6000));
    const pkBooks = await ev(`Array.from(document.querySelectorAll('#pokePanel .stk-books button')).map(function(b){return b.textContent.trim();})`);
    ok('拍一拍抬头：大众 / 公用 / 专属 / 我的', JSON.stringify(pkBooks) === JSON.stringify(['大众', '公用', '专属', '我的']), JSON.stringify(pkBooks));
    await shot('_book_order_poke.png');

    console.log('\n=== [8] JS 异常 ===');
    ok('全程无脚本异常', errors.length === 0, P(errors.slice(0, 2)));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n==== _probe_book_order : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  process.exit(fail ? 1 : 0);
})();
