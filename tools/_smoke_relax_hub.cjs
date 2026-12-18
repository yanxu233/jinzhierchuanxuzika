/* ===========================================================
   _smoke_relax_hub.cjs — 抽屉顶「一起解压」＝小互动入口的小册
   2026-12-05 用户：「需要在图片圈起来的地方设计一个按钮，点击进入就是侧边栏，
   然后可以看到里面的小互动类功能：1 吹泡泡 2 揉纸团·折纸飞机 3 擦玻璃 4 揉一揉精神体」；
   量五件事：
     ① 静态：顶栏那枚 .dw-relax 的副标把五件都写出来；小册里 4 个 data-toy
        （泡泡/纸团/精神体）＋ 2 个 data-calm-act（擦玻璃/踩一脚）；CSS 分组标签在；
     ② 真点顶栏：小册开出来，五件都在、擦玻璃与踩一脚仍可点；
     ③ 真点泡泡/纸团：小册收起、对应玩具开局；真点精神体：去 #/rua?cid=（只揉的独立页，
       2026-12-05 起不再跳观察手记的 #/spirit）；
     ④ 群聊里没有「揉一揉精神体」（群没有单独的一位 TA），另四件照旧；
     ⑤ 零控制台异常。
   用法：node tools/_smoke_relax_hub.cjs（自起 8954；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8954;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-hub-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(function staticChecks() {
  console.log('[0] 静态接线');
  const SRC = path.join(__dirname, '..');
  const app = fs.readFileSync(path.join(SRC, 'js', 'app.js'), 'utf8');
  ok('小册里有四个小互动名', ['吹泡泡', '揉纸团 · 折纸飞机', '擦玻璃', '揉一揉精神体'].every(function (t) { return app.indexOf(t) >= 0; }));
  ok('三行玩具走 data-toy', /data-toy="' \+ act/.test(app) && /toyRow\('bubbles'/.test(app) && /toyRow\('paper'/.test(app) && /toyRow\('spirit'/.test(app));
  ok('擦玻璃与踩一脚仍是 data-calm-act', /actRow\('fog'/.test(app) && /actRow\('step'/.test(app));
  ok('抽屉顶「一起解压」不再写副标（没有 small、没有 relaxSub）',
    !/<span class="dwr-tx">一起解压<small>/.test(app) && !/function relaxSub\(\)/.test(app) &&
    /'<span class="dwr-tx">一起解压<\/span>'/.test(app));
  ok('小册分组：互动功能 / 小游戏（calm-group + 两组标签）',
    /data-calm-group="interact"/.test(app) && /data-calm-group="games"/.test(app) &&
    /<span>互动功能<\/span>/.test(app) && /<span>小游戏<\/span>/.test(app));
  ok("群聊里不放「揉一揉精神体」", /XZ\.isGroup\(\)[^?]*\? '' :\s*\n?\s*toyRow\('spirit'/.test(app));
  const css = fs.readFileSync(path.join(SRC, 'css', 'muse-views.css'), 'utf8');
  ok('CSS 分组标签 .calm-sec 与 .calm-group', /\.calm-sec\{/.test(css) && /\.calm-group\{/.test(css));
})();

(async () => {
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'hb' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(300);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); })()`);
    await sleep(300);

    console.log('\n[1] 抽屉顶那枚与它的小册');
    await ev(`XZ.openDrawer()`); await sleep(320);
    const top = await ev(`(function(){ var b=document.querySelector('.drawer .dw-relax'); return b?{tx:b.textContent.replace(/\s+/g,' ').trim(), aria:b.getAttribute('aria-label'), small:!!b.querySelector('small')}:null; })()`);
    ok('顶栏按钮还在', !!top && top.aria === '一起解压', JSON.stringify(top));
    ok('顶栏不再显示功能描述副标', !!top && top.small === false && /^一起解压/.test(top.tx) && !/吹泡泡|揉纸团|擦玻璃|精神体/.test(top.tx), top && top.tx);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    const sheet = await ev(`(function(){
      var bd=document.querySelector('.calm-sheet'); if(!bd) return {none:true};
      var groups=[].map.call(bd.querySelectorAll('.calm-group'),function(g){
        return { k:g.getAttribute('data-calm-group'),
          sec:((g.querySelector('.calm-sec span')||{}).textContent||'').trim(),
          toys:[].map.call(g.querySelectorAll('[data-toy]'),function(b){return b.getAttribute('data-toy');}),
          acts:[].map.call(g.querySelectorAll('[data-calm-act]'),function(b){return b.getAttribute('data-calm-act')+(b.disabled?':off':':on');}) };
      });
      return {
        toys:[].map.call(bd.querySelectorAll('[data-toy]'),function(b){return b.getAttribute('data-toy');}),
        acts:[].map.call(bd.querySelectorAll('[data-calm-act]'),function(b){return b.getAttribute('data-calm-act')+(b.disabled?':off':':on');}),
        secs:[].map.call(bd.querySelectorAll('.calm-sec'),function(n){return n.textContent;}),
        groups:groups,
        title:(document.querySelector('.ov .sheet-hd b')||{}).textContent||''
      };
    })()`);
    ok('小册开着、标题仍是「一起解压」', !sheet.none && /一\s*起\s*解\s*压/.test(sheet.title), JSON.stringify(sheet));
    ok('互动功能组：擦玻璃／精神体／邀你／踩一脚',
      sheet.groups && sheet.groups[0] && sheet.groups[0].k === 'interact' && sheet.groups[0].sec === '互动功能' &&
      sheet.groups[0].toys.join(',') === 'spirit' && sheet.groups[0].acts[0].indexOf('fog:') === 0 && sheet.groups[0].acts.slice(1).join(',') === 'invite:on,step:on', JSON.stringify(sheet.groups && sheet.groups[0]));
    ok('小游戏组：吹泡泡／纸团／打雪仗',
      sheet.groups && sheet.groups[1] && sheet.groups[1].k === 'games' && sheet.groups[1].sec === '小游戏' &&
      sheet.groups[1].toys.join(',') === 'bubbles,paper' && sheet.groups[1].acts.join(',') === 'fight:on', JSON.stringify(sheet.groups && sheet.groups[1]));
    ok('两组标签：互动功能 / 小游戏', sheet.groups && sheet.groups.map(function(g){return g.sec;}).join(',') === '互动功能,小游戏', JSON.stringify(sheet.secs));
    if (process.env.XZ_SHOT) {
      try {
        const dir = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir, { recursive: true });
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'relax_hub.png'), Buffer.from(shot.result.data, 'base64'));
        await ev(`document.documentElement.setAttribute('data-theme','night')`);
        await sleep(380);
        const shot2 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'relax_hub_night.png'), Buffer.from(shot2.result.data, 'base64'));
        await ev(`document.documentElement.removeAttribute('data-theme')`);
      } catch (e) { console.log('  截图失败：' + e.message); }
    }

    console.log('\n[2] 真点：泡泡 / 纸团 / 精神体');
    /* 「平时飘」开关随入口搬进小册：长按吹泡泡那行翻转，跟来的 click 被吞。 */
    const bubR = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="bubbles"]'); b.scrollIntoView({block:'center'}); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bubR.x, y: bubR.y, button: 'left', clickCount: 1 });
    await sleep(700);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bubR.x, y: bubR.y, button: 'left', clickCount: 1 });
    await sleep(240);
    ok('长按吹泡泡那行关掉「平时飘」', (await ev(`XZ.Bubbles.on()`)) === false);
    ok('长按后没顺手开局', (await ev(`XZ.Bubbles.playing()`)) === false);
    const hbubSub = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="bubbles"]'); return b?b.querySelector('.ca-tx small').textContent:''; })()`);
    ok('副标当场改成「不飘」', String(hbubSub).indexOf('不飘') >= 0, String(hbubSub));
    await ev(`document.querySelector('.calm-sheet [data-toy="bubbles"]').click()`); await sleep(500);
    ok('点吹泡泡：小册收起、泡泡开局', (await ev(`!document.querySelector('.calm-sheet') && XZ.Bubbles.playing()`)) === true);
    await ev(`XZ.Bubbles.stop()`);
    await ev(`XZ.Bubbles.setOn(true)`);
    await sleep(200);
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    await ev(`document.querySelector('.calm-sheet [data-toy="paper"]').click()`); await sleep(500);
    ok('点揉纸团：小册收起、纸团开局', (await ev(`!document.querySelector('.calm-sheet') && XZ.PaperToy.playing()`)) === true);
    await ev(`XZ.PaperToy.stop()`);
    await sleep(200);
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`); await sleep(460);
    await ev(`document.querySelector('.calm-sheet [data-toy="spirit"]').click()`); await sleep(900);
    ok('点揉精神体：去「揉一揉」那一页', (await ev(`location.hash.indexOf('#/rua?cid=') === 0 && !!document.querySelector('.view.ruapage') && !document.querySelector('.view.sppage')`)) === true);
    await ev(`location.hash = '#/home'`); await sleep(600);

    console.log('\n[3] 群聊：没有「揉一揉精神体」');
    const gid = await ev(`(function(){
      var cid = XZ.contactId();
      var g = XZ.addContact({ kind:'group', name:'小互动测试群', members:[{id:cid,name:'甲'}] }).id;
      window.__hubHome = XZ.data.activeChat; XZ.data.activeChat = g; XZ.touch();
      XZ.openDrawer(); return g;
    })()`);
    await sleep(360);
    await ev(`document.querySelector('.drawer .dw-relax').click()`);
    await sleep(480);
    const gSheet = await ev(`(function(){
      var bd=document.querySelector('.calm-sheet');
      var out={toys:[].map.call(bd.querySelectorAll('[data-toy]'),function(b){return b.getAttribute('data-toy');}),
        acts:[].map.call(bd.querySelectorAll('[data-calm-act]'),function(b){return { a:b.getAttribute('data-calm-act'), d:b.disabled };})};
      XZ.closeSheet();
      XZ.data.activeChat = window.__hubHome; delete window.__hubHome;
      XZ.data.contacts = XZ.data.contacts.filter(function(c){ return c.id !== ${JSON.stringify(gid)}; });
      XZ.touch();
      return out;
    })()`);
    ok('群里没有精神体那一行', gSheet.toys.indexOf('spirit') < 0, JSON.stringify(gSheet));
    ok('泡泡与纸团在群里照旧能点', gSheet.toys.indexOf('bubbles') >= 0 && gSheet.toys.indexOf('paper') >= 0, JSON.stringify(gSheet));
    /* 小册后来多了「让 TA 来邀你」「打雪仗」两行（0.3.516 前后）：群里四行都该灰着，
       擦玻璃与踩一脚仍在其中。旧判据只数 2 行，已随小册长出来的行同步。 */
    ok('群里四行动作都灰着（擦玻璃与踩一脚在其中）',
      gSheet.acts.length === 4 && gSheet.acts.every(function (x) { return x.d === true; }) &&
      gSheet.acts.some(function (x) { return x.a === 'fog'; }) && gSheet.acts.some(function (x) { return x.a === 'step'; }),
      JSON.stringify(gSheet.acts));

    console.log('\n[4] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('控制台无异常', realErr.length === 0, realErr.join(' | ').slice(0, 260));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
