/* 验：① mochi 默认聊天字卡包能整包落进序字卡「大众字卡」；
        ② 聊天底栏「表情包」「拍一拍」面板多了「大众」这本书，且点进去能看到刚导入的卡。
   临时 profile，不碰用户本机存档。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8831;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mass-books-' + Date.now());
const PKG = path.join(ROOT, '序字卡-大众字卡-mochi默认聊天字卡.json');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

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
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + ((m.params.exceptionDetails.exception || {}).description || ''));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' :: ' + (r.result.exceptionDetails.exception || {}).description || '');
      return r.result.result.value;
    };
    const click = async sel => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) throw new Error('点不到 ' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(160);
    };
    const jclick = async sel => {
      const okc = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.click();return true;})()`);
      if (!okc) throw new Error('点不到 ' + sel);
      await sleep(180);
    };
    const shot = async name => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_mass_books=' + Date.now() });
    for (let i = 0; i < 100; i++) {
      if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`XZ.splash.hide()`);
    await ev(`(function(){var x=document.querySelector('.hello-x');if(x)x.click();var b=document.querySelector('#boot');if(b)b.remove();return true;})()`);
    await sleep(500);

    /* cardio.js 是懒加载（进字卡库/导出时才取）：先进一次字卡库再回来量导入。 */
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 100; i++) { if (await ev(`!!(XZ.io && XZ.io.read)`).catch(() => false)) break; await sleep(150); }
    ok('cardio.js 已就绪', await ev(`!!(XZ.io && XZ.io.read)`));
    /* 新档聊天是空的：先让 TA 说一句，拍一拍的入口是 TA 消息旁那枚头像。 */
    await ev(`XZ.push('ta','在呢'); XZ.touch(); true`);
    await ev(`XZ.go('chuanxun')`);
    for (let i = 0; i < 80; i++) { if (await ev(`document.querySelectorAll('#chatList .msg').length > 0`).catch(() => false)) break; await sleep(100); }
    console.log('  INFO  chat msgs=' + await ev(`document.querySelectorAll('#chatList .msg').length`) +
      ' mav=' + await ev(`document.querySelectorAll('#chatList .mav').length`) +
      ' msgs=' + await ev(`(XZ.data.msgs||[]).length`));

    const pkgText = fs.readFileSync(PKG, 'utf8');
    const pkg = JSON.parse(pkgText);
    ok('包抬头是序字卡格式', pkg.app === 'xuzika-cards' && Array.isArray(pkg.groups));
    ok('包内全部是大众书', pkg.groups.every(g => g.scope === 'mass'));
    const byCat = {};
    pkg.groups.forEach(g => { byCat[g.category] = (byCat[g.category] || 0) + g.cards.length; });
    ok('四类齐全且张数对', byCat['主字卡'] === 4601 && byCat['颜文字'] === 493 && byCat['emoji'] === 108 && byCat['拍一拍'] === 54, JSON.stringify(byCat));

    const readInfo = await ev(`(function(){
      var res = XZ.io.read(${JSON.stringify(pkgText)});
      return { kind: res.kind, mass: res.groups.mass.length, pub: res.groups.public.length, own: res.groups.own.length,
        cards: res.groups.mass.reduce(function(n,g){return n+g.cards.length;},0) };
    })()`);
    ok('io.read 认成序字卡包并全部落大众桶', readInfo.kind === 'xuzika' && readInfo.mass === pkg.groups.length && readInfo.pub === 0 && readInfo.own === 0, JSON.stringify(readInfo));
    ok('io.read 后卡数一张不少', readInfo.cards === 5256, String(readInfo.cards));

    const merged = await ev(`(function(){
      XZ.data.groups = [];
      /* 公用书先放一组表情包：面板默认落在「公用/表情包」，点大众时必须自己切到有货的类。 */
      var pg = XZ.newGroup({ name: '公用表情', category: '表情包', scope: 'public' });
      XZ.addCards(pg.id, ['idb:probe-public-sticker']);
      var res = XZ.io.read(${JSON.stringify(pkgText)});
      var list = res.groups.public.concat(res.groups.mass, res.groups.own);
      return XZ.io.merge(list, { conflict: 'merge' }).then(function(r){
        var gs = XZ.groups();
        var mass = gs.filter(function(g){return g.scope==='mass';});
        var cats = {};
        mass.forEach(function(g){ cats[g.category]=(cats[g.category]||0)+g.cards.length; });
        return { r:r, total: gs.length, mass: mass.length, pub: gs.filter(function(g){return g.scope==='public';}).length,
          own: gs.filter(function(g){return g.scope==='own';}).length, cats: cats };
      });
    })()`);
    ok('导入后 325 组全在大众书（公用那组原样不动）', merged.mass === 325 && merged.pub === 1 && merged.own === 0, JSON.stringify(merged));
    ok('导入后 5256 张按类落齐', merged.cats['主字卡'] === 4601 && merged.cats['颜文字'] === 493 && merged.cats['emoji'] === 108 && merged.cats['拍一拍'] === 54, JSON.stringify(merged.cats));

    /* ---------- 表情包面板 ---------- */
    await jclick('[data-act="sticker"]');
    await sleep(300);
    ok('表情包面板打开', await ev(`!document.querySelector('#stkPanel').hidden`));
    const stkBooks = await ev(`Array.from(document.querySelectorAll('#stkPanel .stk-books button')).map(function(b){return b.textContent.trim();})`);
    ok('表情包抬头有大众/公用/专属/我的四本', JSON.stringify(stkBooks) === JSON.stringify(['大众', '公用', '专属', '我的']), JSON.stringify(stkBooks));
    const massCount = await ev(`(function(){var b=document.querySelector('#stkPanel [data-book="mass"]');return b?b.textContent.trim():'';})()`);
    ok('大众书在面板里可点', !!massCount);
    const before = await ev(`(function(){var p=document.querySelector('#stkPanel');var on=p.querySelector('.stk-books button.on');var c=p.querySelector('.stk-cats button.on');return {book:on&&on.textContent.trim(),cat:c&&c.textContent.trim()};})()`);
    ok('开面板先落在公用/表情包（有货的那一格）', before.book === '公用' && before.cat && before.cat.indexOf('表情包') === 0, JSON.stringify(before));
    await jclick('#stkPanel [data-book="mass"]');
    await sleep(250);
    const massState = await ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var on=p.querySelector('.stk-books button.on');
      var cats=Array.from(p.querySelectorAll('.stk-cats button')).map(function(b){return b.textContent.trim();});
      var chips=Array.from(p.querySelectorAll('.stk-gchips .pk-chip')).slice(0,4).map(function(b){return b.textContent.trim();});
      var body=p.querySelector('.stk-body').textContent.slice(0,80);
      return { book:on&&on.textContent.trim(), cats:cats, chips:chips, body:body, gid:p.querySelector('.stk-grp')?1:0 };
    })()`);
    ok('点「大众」后选中的是大众书', massState.book === '大众', JSON.stringify(massState));
    ok('大众书只摆有货的两类（颜文字/emoji）', massState.cats.length === 2 && massState.cats[0].indexOf('颜文字') === 0 && massState.cats[1].indexOf('emoji') === 0, JSON.stringify(massState.cats));
    ok('大众书里有分组与卡', massState.gid === 1 && massState.chips.length > 0, JSON.stringify(massState.chips));
    await shot('_mass_books_stk.png');

    /* 切到公用应当没有导入的大众组：拿一个只可能来自大众包的长组名对照 */
    await jclick('#stkPanel [data-book="public"]');
    await sleep(200);
    const pubHasMass = await ev(`document.querySelector('#stkPanel .stk-body').textContent.indexOf('哄你') >= 0`);
    ok('公用书不混入大众卡（反向对照）', pubHasMass === false);

    /* ---------- 拍一拍面板 ---------- */
    await jclick('#stkPanel [data-act="stk-close"]');
    await sleep(200);
    const avatarSel = await ev(`(function(){
      var all=Array.from(document.querySelectorAll('#chatList .mav'));
      var hit=all.filter(function(x){return x.closest('.row.ta')||x.closest('.ta');})[0]||all[0];
      if(!hit) return '';
      hit.setAttribute('data-probe-avatar','1'); return '[data-probe-avatar="1"]';
    })()`);
    if (!avatarSel) throw new Error('没有找到可点的 TA 头像');
    await jclick(avatarSel);
    await sleep(350);
    ok('拍一拍面板打开', await ev(`!document.querySelector('#pokePanel').hidden`));
    const pokeBooks = await ev(`Array.from(document.querySelectorAll('#pokePanel .stk-books button')).map(function(b){return b.textContent.trim();})`);
    ok('拍一拍抬头有大众/公用/专属/我的四本', JSON.stringify(pokeBooks) === JSON.stringify(['大众', '公用', '专属', '我的']), JSON.stringify(pokeBooks));
    await jclick('#pokePanel [data-book="mass"]');
    await sleep(250);
    const pokeState = await ev(`(function(){
      var p=document.querySelector('#pokePanel');
      var on=p.querySelector('.stk-books button.on');
      var chips=Array.from(p.querySelectorAll('.pk-chips .pk-chip')).map(function(b){return b.textContent.trim();});
      return { book:on&&on.textContent.trim(), chips:chips, body:p.querySelector('.pk-body').textContent.slice(0,120) };
    })()`);
    ok('点「大众」后拍一拍选中的是大众书', pokeState.book === '大众', JSON.stringify(pokeState));
    ok('大众书里有两组拍一拍（哄你/默认拍一拍）', pokeState.chips.length === 2 && pokeState.chips.some(t => t.indexOf('哄你') === 0), JSON.stringify(pokeState.chips));
    await shot('_mass_books_poke.png');

    /* ---------- 宽度：393 / 320 下书页签不溢出 ---------- */
    for (const w of [393, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 1, mobile: true });
      await sleep(250);
      const m = await ev(`(function(){
        var p=document.querySelector('#pokePanel');
        var hd=p.querySelector('.stk-hd'), books=p.querySelector('.stk-books');
        var r=books.getBoundingClientRect();
        return { w: Math.round(r.width), right: Math.round(r.right), hd: Math.round(hd.getBoundingClientRect().width), scroll: books.scrollWidth, client: books.clientWidth };
      })()`);
      ok(w + ' 宽下书页签不被裁（' + m.w + 'px，四枚全在）', m.scroll <= m.client + 1 && m.w > 100, JSON.stringify(m));
      await shot('_mass_books_poke_' + w + '.png');
    }

    ok('全程无脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    console.log('\n==== _probe_mass_books : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 500);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
