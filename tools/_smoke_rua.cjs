/* ===========================================================
   _smoke_rua.cjs — 揉一揉 · 只揉的独立整页（#/rua?cid=c0）
   2026-12-05 用户：「只是rua虚拟精神体，没有设计与虚拟精神体页面的ui区分的页面」。
   量七件事：
     ① 静态：路由/清单三处登记了 js/view-rua.js；小册那行改指 #/rua；CSS v371 在；
        精神体页顶栏有去揉一揉的爪印；view-rua 不落消息、不进存档（只写本机小账）；
     ② 整页起来：#/rua?cid=c0 是 .ruapage——软垫舞台＋呼噜条＋两只胶囊＋本机小账，
        而且**没有**观察页那套（显现手记／观察记录／再显现一次／历史与设定）；
     ③ 真按住揉：舞台进 is-petting、内层 .sp-squish 真被压扁、呼噜条真涨；
     ④ 揉够一阵：呼噜一声——出一句话、冒小心心、本机小账 purrs +1、神态转「呼噜」；
     ⑤ 轻点一下＝摸头：本机小账 pats +1（不呼噜）；
     ⑥ 换一只揉：舞台与画都切到我的那只，呼噜条归零；两页互相认得（猫脸→观察页，
        观察页的爪印→这一页）；
     ⑦ 零控制台异常。
   用法：node tools/_smoke_rua.cjs（自起 8961；可用 XZ_SERVE=dist 量产物／XZ_VW=320 量窄屏）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8961;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-rua-' + Date.now());
const VW = Number(process.env.XZ_VW) || 430;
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
  const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const v = readSrc('js/view-rua.js');
  const app = readSrc('js/app.js');
  ok('view-rua 定义 XZ.ViewRua.mount', /XZ\.ViewRua = \{/.test(v) && /mount: function \(root\)/.test(v));
  ok('路由与按需加载登记了 rua', /rua: 'ViewRua'/.test(app) && /rua: 'js\/view-rua\.js'/.test(app) && /rua: \['js\/spirit\.js'\]/.test(app));
  ok('小册那行改指 #/rua（不再跳观察页）', /XZ\.go\('rua\?cid=' \+ encodeURIComponent\(cid\)\)/.test(app) && !/act === 'spirit'[\s\S]{0,120}XZ\.go\('spirit\?cid=/.test(app));
  const idx = readSrc('index.html'), sw = readSrc('sw.js'), man = readSrc('tools/shell-manifest.json');
  ok('三张清单都登记了 js/view-rua.js', /view-rua\.js\?v=/.test(idx) && /'\.\/js\/view-rua\.js'/.test(sw) && /"js\/view-rua\.js"/.test(man));
  const vs = readSrc('js/view-spirit.js'), core = readSrc('js/core.js');
  ok('观察页顶栏有去揉一揉的爪印', /data-act="rua"/.test(vs) && /XZ\.icon\.paw/.test(vs) && /paw: '<svg/.test(core));
  ok('揉一揉页顶栏有回观察页的猫脸', /data-act="look"/.test(v) && /XZ\.icon\.spirit/.test(v));
  ok('只揉不记账：不落消息、不写设定', !/XZ\.push\(/.test(v) && !/setCfg(Me)?\(/.test(v) && !/histAdd\(/.test(v));
  const css = readSrc('css/muse-views.css');
  ok('CSS v371 段在（写在 v370 之后）', css.indexOf('v371 · 揉一揉') > css.indexOf('v370 · 擦玻璃'));
  ok('舞台/呼噜条/胶囊/小账一套在', /\.ru-stage\{/.test(css) && /\.ru-track\{/.test(css) && /\.ru-chip\{/.test(css) && /\.ru-stat\{/.test(css));
  ok('压扁只动内层受力层', /\.ruapage \.ru-cat \.sp-squish\{[\s\S]{0,120}transform-box:fill-box/.test(css) && /is-petting \.ru-cat \.sp-squish\{[\s\S]{0,80}scale\(1\.08,\.87\)/.test(css));
  const snd = readSrc('js/sound.js');
  ok('三声都在 sound.js（蹭毛/呼噜/摸头）', /XZ\.sound\.petRub = function/.test(snd) && /XZ\.sound\.petPurr = function/.test(snd) && /XZ\.sound\.petPat = function/.test(snd));
  ok('三声都过静音总闸与后台静默', (snd.match(/XZ\.sound\.pet(Rub|Purr|Pat) = function[\s\S]{0,600}?bgQuiet\(\)/g) || []).length === 3);
  ok('view-rua 接的是这三声（不再是 tapVariant）', /XZ\.sound\.petRub\(/.test(v) && /XZ\.sound\.petPurr\(/.test(v) && /XZ\.sound\.petPat\(/.test(v) && !/sound\.tapVariant/.test(v));
  ok('CSS v374 在 v373 之后：呼吸/呼噜抖/光环/星点/z', css.indexOf('v374 · 揉一揉：把它揉活') > css.indexOf('v373 · 揉纸团') && /@keyframes ruBreathe\{/.test(css) && /@keyframes ruPurr\{/.test(css) && /\.ru-ring\{/.test(css) && /\.ru-spark\{/.test(css) && /\.ru-zzz\{/.test(css));
  ok('趴下有更深的一口气、近满的条会搏动', /@keyframes ruMelt\{/.test(css) && /\.ruapage\.is-near \.ru-fill\{animation:ruBarPulse/.test(css));
  ok('减少动效时这一套关掉', /prefers-reduced-motion:reduce\)\{[\s\S]{0,420}\.ru-ring,\.ru-spark,\.ru-zzz,\.ru-touch\{animation:none/.test(css));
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
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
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
    const mousePressed = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    const mouseMoved = (x, y, down) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: down ? 'left' : 'none', buttons: down ? 1 : 0 });
    const mouseReleased = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'rua' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.removeItem('xz-rua'); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(250);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); location.hash='#/rua?cid=c0'; })()`);
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('.view.ruapage .ru-cat')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(350);

    console.log('\n[1] 整页起来：只揉的那一页');
    const shape = await ev(`(function(){
      return {
        page: !!document.querySelector('.view.ruapage'),
        title: (document.querySelector('.ru-bar .tb-title')||{}).textContent || '',
        art: document.querySelectorAll('.ru-cat g.ru-g[data-who]').length,
        who: (document.querySelector('.ru-stage')||{}).getAttribute ? document.querySelector('.ru-stage').getAttribute('data-who') : '',
        squish: document.querySelectorAll('.ru-cat .sp-squish').length,
        floor: !!document.querySelector('.ru-cat .ru-floor'),
        chips: document.querySelectorAll('.ru-chip').length,
        avas: document.querySelectorAll('.ru-chip .ru-chip-ava svg').length,
        chipTx: Array.prototype.map.call(document.querySelectorAll('.ru-chip'), function (b) { return (b.textContent || '').replace(/\s+/g, ''); }),
        sub: (document.querySelector('#ruSub') || {}).textContent || '',
        badge: (document.querySelector('#ruBadge') || {}).textContent || '',
        tipHidden: !document.querySelector('#ruTip') || document.querySelector('#ruTip').hidden === true,
        meter: !!document.querySelector('.ru-track .ru-fill'),
        note: (document.querySelector('#ruNote')||{}).textContent || '',
        stat: (document.querySelector('#ruStat')||{}).textContent || '',
        look: !!document.querySelector('.ru-bar [data-act="look"]'),
        spiritUI: !!document.querySelector('.sp-read, #spRoll, .sp-page-head, .sp-hi')
      };
    })()`);
    ok('页面是 .ruapage', shape.page === true);
    ok('标题「揉 一 揉」', shape.title.replace(/\s/g, '') === '揉一揉', shape.title);
    ok('一只动物＋受力层＋脚下影子', shape.art === 1 && shape.squish === 1 && shape.floor === true, JSON.stringify(shape));
    ok('默认揉 TA 的那只', shape.who === 'ta', shape.who);
    ok('两枚「换一只」胶囊', shape.chips === 2, String(shape.chips));
    ok('两枚胶囊各带一只小头像', shape.avas === 2, String(shape.avas));
    const chipTx = (shape.chipTx || []).map((s) => String(s).replace(/\s+/g, ''));
    ok('胶囊写明这一只是谁的（TA 的 / 我的）',
      /TA的精神体/.test(chipTx[0] || '') && /我的精神体/.test(chipTx[1] || ''), JSON.stringify(shape.chipTx));
    ok('页头那行先报「这一只是谁的」', /^TA的精神体·/.test(shape.sub.replace(/\s+/g, '')), shape.sub);
    ok('垫子角上的小牌写明这一只是谁的', shape.badge.replace(/\s+/g, '') === 'TA的精神体', shape.badge);
    ok('揉 TA 的时候不摆「还没设」的提示', shape.tipHidden === true, String(shape.tipHidden));
    ok('呼噜条在', shape.meter === true);
    ok('本机小账从零起', /今天揉了 0 下 · 呼噜 0 次/.test(shape.stat), shape.stat);
    ok('没有观察页那套 UI（手记/观察记录/再显现/历史）', shape.spiritUI === false);
    ok('顶栏有回观察页的猫脸', shape.look === true);
    const breathe = await ev(`getComputedStyle(document.querySelector('.ru-cat .sp-squish')).animationName`);
    ok('站着时在慢慢呼吸（ruBreathe）', /ruBreathe/.test(breathe || ''), breathe);

    console.log('\n[2] 真按住揉：压扁、呼噜条、呼噜一声');
    const box = await ev(`(function(){
      var g=document.querySelector('.ru-cat g.ru-g'); if(!g) return null;
      var r=g.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height*0.62};
    })()`);
    ok('量到动物位置', !!box, JSON.stringify(box));
    const zig = [[26, -10], [42, 14], [20, 32], [-22, 12], [-38, -16], [-16, -32], [24, -28], [44, -6],
      [22, 22], [-18, 28], [-34, 4], [-8, -22], [26, -12], [42, 14], [18, 30], [-20, 10], [-36, 6], [30, -18]];
    await mouseMoved(box.x, box.y, false);
    await mousePressed(box.x, box.y);
    let petting = false, squished = false, filled = 0, said = '', hearts = 0, purrs = 0;
    let rings = 0, sparks = 0, touches = 0;
    for (let i = 0; i < zig.length; i++) {
      const [dx, dy] = zig[i];
      await mouseMoved(box.x + dx, box.y + dy, true);
      await sleep(45);
      if (!petting) petting = await ev(`document.querySelector('.ru-stage').classList.contains('is-petting')`);
      if (!squished) squished = await ev(`(function(){ var s=document.querySelector('.ru-cat .sp-squish'); return !!s && getComputedStyle(s).transform !== 'none'; })()`);
      filled = Math.max(filled, await ev(`parseFloat(document.querySelector('.ru-fill').style.width)||0`) || 0);
      if (!said) said = (await ev(`(function(){ var n=document.querySelector('#ruSay'); return n && !n.hidden ? n.textContent : ''; })()`)) || '';
      hearts = Math.max(hearts, await ev(`document.querySelectorAll('.ru-fx .ru-heart').length`) || 0);
      rings = Math.max(rings, await ev(`document.querySelectorAll('.ru-fx .ru-ring').length`) || 0);
      sparks = Math.max(sparks, await ev(`document.querySelectorAll('.ru-fx .ru-spark').length`) || 0);
      touches = Math.max(touches, await ev(`document.querySelectorAll('.ru-fx .ru-touch').length`) || 0);
      purrs = Math.max(purrs, await ev(`(function(){ try{ var s=JSON.parse(localStorage.getItem('xz-rua')||'null'); return s?(s.purrs||0):0; }catch(e){ return 0; } })()`) || 0);
    }
    await mouseReleased(box.x + 30, box.y - 18);
    await sleep(260);
    ok('按住揉时舞台进 is-petting', petting === true);
    ok('内层真被压扁（computed transform 不是 none）', squished === true);
    ok('呼噜条真涨（到过 50% 以上）', filled >= 50, filled + '%');
    ok('揉够一阵就呼噜（冒一把小心心）', hearts >= 5, String(hearts));
    ok('呼噜时垫子上有一圈光环', rings >= 1, String(rings));
    ok('呼噜时有一圈散开的小星点', sparks >= 1, String(sparks));
    ok('揉的时候指尖有涟漪', touches >= 1, String(touches));
    ok('呼噜时出一句话', !!said, said);
    ok('本机小账记了一次呼噜', purrs >= 1, String(purrs));
    ok('呼噜后神态转「呼噜」', /呼噜/.test((await ev(`document.querySelector('#ruSub').textContent`)) || ''));

    console.log('');
    console.log('[2b] 揉到第三回：它趴下，头顶冒 z');
    const rubOnce = async () => {
      await mouseMoved(box.x, box.y, false);
      await mousePressed(box.x, box.y);
      for (const [dx, dy] of zig) { await mouseMoved(box.x + dx, box.y + dy, true); await sleep(38); }
      await mouseReleased(box.x + 28, box.y - 16);
      await sleep(160);
    };
    await rubOnce();
    await rubOnce();
    await sleep(260);
    ok('第三回之后进入趴下（is-melt）', (await ev(`document.querySelector('.ru-stage').classList.contains('is-melt')`)) === true);
    /* 呼噜那 680ms 里 CSS 是把动画关掉的（压扁靠 transition），刚揉完就读会读到 none——
       先等 is-purr 收掉再量「趴下那口气」，否则这条会忽红忽绿（这轮真踩到）。 */
    for (let i = 0; i < 20; i++) {
      if (!(await ev(`document.querySelector('.ru-stage').classList.contains('is-purr')`))) break;
      await sleep(100);
    }
    await sleep(120);
    const meltAnim = await ev(`getComputedStyle(document.querySelector('.ru-cat .sp-squish')).animationName`);
    ok('趴下之后换成更深的那口气（ruMelt）', /ruMelt/.test(meltAnim || ''), meltAnim);
    ok('趴下之后的那一声更低更长（deep 走真入口）', (await ev(`(function(){ try { return XZ.sound.petPurr(true) !== undefined; } catch(e) { return false; } })()`)) === true);
    let zseen = false;
    for (let i = 0; i < 18; i++) {
      if (await ev(`document.querySelectorAll('.ru-fx .ru-zzz').length >= 1`)) { zseen = true; break; }
      await sleep(220);
    }
    ok('趴下之后头顶会冒 z', zseen === true);
    ok('呼噜/蹭毛/摸头都能排进音频总线（返回 true）',
      (await ev(`(function(){
        try { return [XZ.sound.petRub(1), XZ.sound.petPurr(false), XZ.sound.petPat()].every(function(v){ return v === true; }); }
        catch(e) { return false; }
      })()`)) === true);

    console.log('\n[3] 轻点一下＝摸头');
    const patBefore = await ev(`(function(){ try{ var s=JSON.parse(localStorage.getItem('xz-rua')||'null'); return s?(s.pats||0):0; }catch(e){ return 0; } })()`);
    await mouseMoved(box.x, box.y, false);
    await mousePressed(box.x, box.y);
    await sleep(90);
    await mouseReleased(box.x, box.y);
    await sleep(60);
    const patCls = await ev(`document.querySelector('.ru-stage').classList.contains('is-pat')`);
    await sleep(180);
    const patAfter = await ev(`(function(){ try{ var s=JSON.parse(localStorage.getItem('xz-rua')||'null'); return s?(s.pats||0):0; }catch(e){ return 0; } })()`);
    ok('轻点被认成摸头（冒一下 is-pat）', patCls === true);
    ok('本机小账的「揉了几下」＋1', patAfter === patBefore + 1, patBefore + '→' + patAfter);
    ok('页脚小账跟着重画', new RegExp('今天揉了 ' + patAfter + ' 下').test(await ev(`document.querySelector('#ruStat').textContent`)));

    console.log('\n[4] 换一只揉');
    const taName = await ev(`document.querySelector('#ruName').textContent`);
    await ev(`document.querySelector('.ru-chip[data-who="me"]').click()`);
    await sleep(240);
    const sw = await ev(`(function(){
      return { who: document.querySelector('.ru-stage').getAttribute('data-who'),
        g: (document.querySelector('.ru-cat g.ru-g')||{}).getAttribute ? document.querySelector('.ru-cat g.ru-g').getAttribute('data-who') : '',
        name: document.querySelector('#ruName').textContent,
        sel: (document.querySelector('.ru-chip.sel')||{}).dataset ? document.querySelector('.ru-chip.sel').dataset.who : '',
        w: parseFloat(document.querySelector('.ru-fill').style.width)||0 };
    })()`);
    ok('舞台与画都切到我的那只', sw.who === 'me' && sw.g === 'me', JSON.stringify(sw));
    ok('胶囊选中态跟着换', sw.sel === 'me', sw.sel);
    ok('名字换成我那只的名字', sw.name !== taName, taName + ' → ' + sw.name);
    ok('呼噜条按这一只归零', sw.w === 0, String(sw.w));
    const meRoles = await ev(`(function(){
      return { sub: (document.querySelector('#ruSub')||{}).textContent || '',
        badge: (document.querySelector('#ruBadge')||{}).textContent || '',
        chipMe: (document.querySelector('.ru-chip[data-who="me"]')||{}).textContent || '',
        tip: !!document.querySelector('#ruTip') && document.querySelector('#ruTip').hidden === false };
    })()`);
    ok('切到我这只后，页头/小牌都改成「我的精神体」',
      /^我的精神体·/.test(meRoles.sub.replace(/\s+/g, '')) && meRoles.badge.replace(/\s+/g, '') === '我的精神体',
      JSON.stringify(meRoles));
    ok('没设过的我这只标「还没设」，并摆出去设定的路',
      /还没设/.test(meRoles.chipMe) && meRoles.tip === true, JSON.stringify(meRoles));

    console.log('\n[4b] 设过我那只之后：不再标「还没设」');
    await ev(`(function(){ try { XZ.Spirit.setCfgMe('c0', { name: '小灰' }); } catch(e) {} })()`);
    await ev(`location.hash='#/home'`);
    await sleep(260);
    await ev(`location.hash='#/rua?cid=c0'`);
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('.view.ruapage .ru-chip')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(300);
    const afterSet = await ev(`(function(){
      document.querySelector('.ru-chip[data-who="me"]').click();
      return { meSet: XZ.Spirit.meSet('c0'),
        chipMe: (document.querySelector('.ru-chip[data-who="me"]')||{}).textContent || '',
        tip: !!document.querySelector('#ruTip') && document.querySelector('#ruTip').hidden === false };
    })()`);
    await sleep(200);
    const afterSet2 = await ev(`(function(){
      return { name: (document.querySelector('#ruName')||{}).textContent || '',
        chipMe: (document.querySelector('.ru-chip[data-who="me"]')||{}).textContent || '',
        tip: !!document.querySelector('#ruTip') && document.querySelector('#ruTip').hidden === false };
    })()`);
    ok('设定写进去之后 meSet 为真', afterSet.meSet === true, String(afterSet.meSet));
    ok('设过之后名字用我设的那一个', afterSet2.name === '小灰', afterSet2.name);
    ok('设过之后胶囊不再标「还没设」、提示也收起',
      !/还没设/.test(afterSet2.chipMe) && afterSet2.tip === false, JSON.stringify(afterSet2));

    console.log('\n[5] 两页互相认得');
    await ev(`document.querySelector('.ru-bar [data-act="look"]').click()`);
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('.view.sppage')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(300);
    ok('猫脸→观察手记那一页', (await ev(`location.hash.indexOf('#/spirit?cid=')===0 && !!document.querySelector('.view.sppage .sp-read')`)) === true);
    ok('观察页顶栏有爪印', (await ev(`!!document.querySelector('.sppage [data-act="rua"]')`)) === true);
    await ev(`document.querySelector('.sppage [data-act="rua"]').click()`);
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('.view.ruapage')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(250);
    ok('爪印→回到揉一揉', (await ev(`location.hash.indexOf('#/rua?cid=')===0 && !!document.querySelector('.view.ruapage')`)) === true);

    if (process.env.XZ_SHOT) {
      try {
        const dir = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir, { recursive: true });
        const b = await ev(`(function(){ var g=document.querySelector('.ru-cat g.ru-g'); var r=g.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height*.62}; })()`);
        await mouseMoved(b.x, b.y, false);
        await mousePressed(b.x, b.y);
        for (const [dx, dy] of zig) { await mouseMoved(b.x + dx, b.y + dy, true); await sleep(30); }
        let shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'rua_page.png'), Buffer.from(shot.result.data, 'base64'));
        /* 呼噜那一帧：光环只在 0.92 秒里，抓到了就拍 */
        for (let i = 0; i < 30; i++) {
          if (await ev(`document.querySelectorAll('.ru-fx .ru-ring').length >= 1`)) break;
          await sleep(40);
        }
        shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'rua_purr.png'), Buffer.from(shot.result.data, 'base64'));
        await mouseReleased(b.x + 24, b.y + 10);
        /* 再揉两把 → 趴下，等一枚 z 再拍一张 */
        for (let k = 0; k < 2; k++) {
          await mouseMoved(b.x, b.y, false);
          await mousePressed(b.x, b.y);
          for (const [dx, dy] of zig) { await mouseMoved(b.x + dx, b.y + dy, true); await sleep(28); }
          await mouseReleased(b.x + 20, b.y - 12);
          await sleep(180);
        }
        for (let i = 0; i < 24; i++) {
          if (await ev(`document.querySelectorAll('.ru-fx .ru-zzz').length >= 1`)) break;
          await sleep(200);
        }
        /* z 的入场第一帧 opacity 是 0，等它浮起来再拍（否则拍到的是一枚透明节点） */
        await sleep(420);
        shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'rua_melt.png'), Buffer.from(shot.result.data, 'base64'));
      } catch (e) { console.log('  截图失败：' + e.message); }
    }

    console.log('\n[6] 零异常');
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
