/* ===========================================================
   _smoke_chat_img_view.cjs — 聊天点图看大图：指针通道兜底 · 灯箱可缩放（2026-12-20）
   跑法：node tools/_smoke_chat_img_view.cjs（自起随机端口 + 无头 Chrome；不出网；XZ_SERVE=dist 量产物）

   用户口径：「用户在聊天里发送的图片无法点击查看。放大」。

   守这些：
     A 静态：view-chuanxun.js 的指针通道（picTap*）、气泡留白可点、click 去重；
       灯箱 imgvOpen（缩放／层栈／换页收走）；app.js 小窗那盏改走 XZ.imgLight；CSS v488
     B 真实触摸点开：我方 / TA 方 / 表情包档 / 图文一条 / 多图网格 / 本机库字节（blob）
     C 没放大时点图收起（等一拍看是不是双击）；聊天里连点两下＝开灯并放大，不是「开了又关」
     D 灯箱缩放：双击 2.5 倍＋读数、拖动、双指捏合按比例、捏回 1 归位、放大后点图不收、点暗底收
     E 鼠标：点开不重开、滚轮缩放、双击切回、程序 .click() 点暗底收
     F 兜底：合成 click 被吞仍开；按住那一拍整表重画换了节点仍开；长按／滑动不算点；
       多选态点图＝勾选不开灯
     G 层栈：安卓返回键那口（XZ.topLayer）关灯、Esc 关灯
     H 换页收走；转发详情那盏同样能放大；网页小窗那盏走同一盏；320 窄屏不出框；减少动效不过渡
     I 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-chat-img-view-' + Date.now());
const VW = 430, VH = 900;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const cxSrc = src('js/view-chuanxun.js');
const appSrc = src('js/app.js');
const cssSrc = src('css/muse-views.css');

console.log('=== 聊天点图看大图（' + (process.env.XZ_SERVE === 'dist' ? 'dist 产物' : '源码') + '） ===');

console.log('\n[A] 静态接线');
ok('指针通道：按下／挪动／松手三枚捕获监听挂在聊天列表上',
  /function picTapDown\(/.test(cxSrc) && /function picTapMove\(/.test(cxSrc) && /function picTapUp\(/.test(cxSrc) &&
  /addEventListener\('pointerdown', picTapDown, true\)/.test(cxSrc) &&
  /addEventListener\('pointermove', picTapMove, true\)/.test(cxSrc) &&
  /addEventListener\('pointerup', picTapUp, true\)/.test(cxSrc) &&
  /addEventListener\('pointercancel', function \(\) \{ picTap = null; \}, true\)/.test(cxSrc));
ok('时长口径：450ms 内松手是点图（长按菜单仍是 500ms）、蹭出 10px 不算',
  /PIC_TAP_MS = 450, PIC_TAP_SLOP = 10, PIC_DEDUPE_MS = 400/.test(cxSrc) &&
  /Date\.now\(\) - p\.t >= PIC_TAP_MS\) return;/.test(cxSrc));
ok('click 那条路留作第二条：400ms 内不重开',
  /if \(Date\.now\(\) - picOpenedAt > 400\) openChatLight\(cxPicTap, \{ x: e\.clientX, y: e\.clientY \}\);/.test(cxSrc));
ok('气泡留白也算点图（纯图气泡）；引用缩略图不算',
  /function bubblePicOf\(t\)/.test(cxSrc) && /bub\.classList\.contains\('with-txt'\)/.test(cxSrc) &&
  /img\.classList\.contains\('q-thumb'\) \|\| img\.closest\('\.msg-quote'\)/.test(cxSrc));
ok('按住那一拍整表重画：按消息 id＋第几张找回现在这张',
  /picTap = \{ img: img, mid: row \?/.test(cxSrc) && /if \(!img\.isConnected && p\.mid\) \{/.test(cxSrc));
ok('灯箱：模块层一盏会缩放的 imgvOpen，全站共用（XZ.imgLight）',
  /function imgvOpen\(u, id, seed\)/.test(cxSrc) && /XZ\.imgLight = imgvOpen;/.test(cxSrc) &&
  /XZ\.imgLightCloseAll = imgvCloseAll;/.test(cxSrc) &&
  /imgvOpen\(u, 'xzChatLight', seed\)/.test(cxSrc) && /imgvOpen\(u, 'xzFwdLight', seed\)/.test(cxSrc));
ok('灯箱走全站层栈（安卓返回键／Esc 认最上层），关层 drop',
  /if \(XZ\.pushLayer\) XZ\.pushLayer\(close, d\);/.test(cxSrc) && /if \(XZ\.dropLayer\) XZ\.dropLayer\(close\);/.test(cxSrc));
ok('换页 cleanup 把灯收走', /imgvCloseAll\(\);\n\s*picTap = null;/.test(cxSrc));
ok('缩放口径：上限 6 倍、双击 2.5 倍、双击 300ms/36px、开灯那一下 420ms、没放大点图等 260ms',
  /IMGV_MAX = 6, IMGV_DBL = 2\.5, IMGV_EDGE = 56/.test(cxSrc) && /IMGV_SEED_MS = 420/.test(cxSrc) &&
  /\(seeded \? IMGV_SEED_MS : 300\)/.test(cxSrc) &&
  /Math\.abs\(e\.clientX - lastTapX\) < 36/.test(cxSrc) && /\}, 260\);/.test(cxSrc));
ok('开灯那一下算双击的第一下：第二下落在暗底也放大，不当成点暗底收',
  /if \(near && \(p\.onImg \|\| seeded\)\) \{/.test(cxSrc) &&
  /if \(!p\.onImg\) \{ close\(\); return; \}/.test(cxSrc));
ok('真手指的 click 不拿它当「点暗底」（设了指针捕获会改派到 d）',
  /if \(ev\.isTrusted && imgvHasPE\) return;/.test(cxSrc));
ok('网页小窗那盏灯改走同一盏', /if \(XZ\.imgLight\) \{ XZ\.imgLight\(u, 'xzWfLight'\); return; \}/.test(appSrc));
(() => {
  const a = cxSrc.indexOf('var imgvLights = Object.create(null)');
  const b = cxSrc.indexOf('XZ.imgLightCloseAll = imgvCloseAll;');
  const blk = a >= 0 && b > a ? cxSrc.slice(a, b) : '';
  ok('灯箱那一段是 ES5（不挑 WebView 年纪）',
    !!blk && !/=>|\bconst |\blet |\bclass |Math\.hypot|Array\.from\(/.test(blk));
})();
ok('CSS v488：整层 touch-action:none、读数、提示、减少动效',
  /v488 · 看图灯箱会缩放/.test(cssSrc) && /\.wf-light\.imgv\{touch-action:none/.test(cssSrc) &&
  /\.imgv-zoom\{/.test(cssSrc) && /\.imgv-hint\{/.test(cssSrc) &&
  /\.wf-light\.imgv img\.is-anim\{transition:transform \.22s/.test(cssSrc) &&
  /\.wf-light\.imgv img,\.imgv-zoom,\.imgv-hint\{transition:none!important\}/.test(cssSrc));
ok('老灯箱骨架没动：仍是 fixed / z90（_smoke_overlay_css_fallback 同口径）',
  /\.wf-light\{\n\s*position:fixed;inset:0;z-index:90;/.test(cssSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const SPORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + SPORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    const metrics = async (w, h) => {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    };
    await metrics(VW, VH);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_iv=' + navToken + '#/home' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) break;
        await sleep(150);
      }
      /* 开屏公告（.hello）首屏分片晚挂，会盖住聊天区：等到它出现就点掉，再兜一手摘干净 */
      for (let i = 0; i < 30; i++) {
        const has = await ev(`!!document.querySelector('.hello .hello-x')`);
        if (has) break;
        await sleep(200);
      }
      await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
      await sleep(400);
      await ev(`(function(){['#boot','.hello','.gate','.confirm'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){e.remove();});});return 1;})()`);
      await sleep(300);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    const SVG = (w, h, fill) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/><text x="24" y="${Math.round(h / 2)}" font-size="80" fill="#334">放大看这些字</text></svg>`);
    const G = SVG(1000, 600, '#c9d6e5');

    /* ---------- 输入小工具（全部走 CDP 真事件，不用 el.click()） ---------- */
    const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(p => ({ x: p.x, y: p.y, id: p.id, radiusX: 6, radiusY: 6, force: 1 })) });
    const tapAt = async (x, y, hold) => {
      await touch('touchStart', [{ x, y, id: 1 }]);
      await sleep(hold == null ? 60 : hold);
      await touch('touchEnd', []);
    };
    const mouse = (type, x, y, extra) => send('Input.dispatchMouseEvent', Object.assign({ type, x, y, button: 'left', clickCount: 1 }, extra || {}));
    const clickAt = async (x, y, cc) => {
      await mouse('mouseMoved', x, y, { button: 'none' });
      await mouse('mousePressed', x, y, cc ? { clickCount: cc } : {});
      await sleep(50);
      await mouse('mouseReleased', x, y, cc ? { clickCount: cc } : {});
    };
    /* 某条消息里第 n 张气泡图的屏心（先滚进来） */
    const centerOf = (mid, nth) => ev(`(function(){
      var row = document.querySelector('#chatList .msg[data-mid="${mid}"]');
      if (!row) return null;
      var imgs = row.querySelectorAll('.msg-bubble.pic img');
      var im = imgs[${nth || 0}];
      if (!im) return null;
      im.scrollIntoView({block:'center'});
      var r = im.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
      return { x: r.left + r.width/2, y: r.top + r.height/2, w: Math.round(r.width), h: Math.round(r.height),
        hitIsImg: hit === im, out: row.classList.contains('msg-out'), sel: row.classList.contains('sel') };
    })()`);
    /* 灯箱现状（哪一盏就读哪一盏） */
    const light = (lid) => ev(`(function(){
      var d = document.getElementById(${JSON.stringify(lid || 'xzChatLight')});
      if (!d) return null;
      var im = d.querySelector('img');
      var tf = getComputedStyle(im).transform, sc = 1, tx = 0, ty = 0;
      var m = tf && tf.match(/matrix\\(([^)]+)\\)/);
      if (m) { var a = m[1].split(',').map(Number); sc = +a[0].toFixed(3); tx = +a[4].toFixed(1); ty = +a[5].toFixed(1); }
      var r = im.getBoundingClientRect(), x = d.querySelector('.wf-light-x'), z = d.querySelector('.imgv-zoom');
      var xr = x ? x.getBoundingClientRect() : null;
      return { cls: d.className, sc, tx, ty, inline: im.style.transform, zoom: z ? z.textContent : '', hint: !!d.querySelector('.imgv-hint'),
        w: Math.round(r.width), h: Math.round(r.height), role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'),
        anim: im.classList.contains('is-anim'), src: String(im.getAttribute('src') || '').slice(0, 22),
        top: !!(XZ.topLayer && XZ.topLayer() && XZ.topLayer().node === d), layers: XZ.layerCount(),
        layerOpen: document.documentElement.classList.contains('xz-layer-open'),
        x: xr ? { x: xr.left + xr.width / 2, y: xr.top + xr.height / 2 } : null };
    })()`);
    const lightCenter = (lid) => ev(`(function(){var d=document.getElementById(${JSON.stringify(lid || 'xzChatLight')});if(!d)return null;var r=d.querySelector('img').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    const closeBg = async (lid) => { await tapAt(8, VH - 8); await sleep(160); return !(await light(lid)); };
    const baseLayers = await ev(`XZ.layerCount()`);

    /* 造消息：全是 inline dataURL（不等本机库）；另走一条真实发送链路（字节进本机库） */
    const ids = await ev(`(function(){
      var G = ${JSON.stringify(G)};
      function put(who, extra){ return (XZ.push(who, '', extra) || {}).id; }
      var o = {};
      o.me  = put('me', { kind:'image', imgKind:'image',  media:'', inline:G });
      o.ta  = put('ta', { kind:'image', imgKind:'image',  media:'', inline:G });
      o.stk = put('me', { kind:'image', imgKind:'sticker',media:'', inline:G });
      o.txt = put('me', { kind:'image', imgKind:'image',  media:'', inline:G, text:'配一句话看看' });
      o.grid= put('me', { kind:'image', imgKind:'image',  media:'', inline:G, imgs:[{k:'',in:G},{k:'',in:G}] });
      XZ.touch();
      return XZ.media.putData(G).then(function(r){
        o.idb = put('me', { kind:'image', imgKind:'image', media:(r && r.key) || '', inline:'' });
        XZ.touch();
        return o;
      });
    })()`);
    await sleep(900);

    console.log('\n[B] 真实触摸点开（我方 / TA 方 / 表情包档 / 图文一条 / 多图网格 / 本机库字节）');
    const cases = [
      ['我发的图', 'me', 0, 'data:image/svg+xml;'],
      ['TA 发的图', 'ta', 0, 'data:image/svg+xml;'],
      ['表情包档（110 小图）', 'stk', 0, 'data:image/svg+xml;'],
      ['图文一条（正文在上、图在下）', 'txt', 0, 'data:image/svg+xml;'],
      ['多图网格的第二张', 'grid', 1, 'data:image/svg+xml;'],
      ['真实发送链路（字节在本机库 → blob:）', 'idb', 0, 'blob:']
    ];
    for (const [name, key, nth, srcHead] of cases) {
      const c = await centerOf(ids[key], nth);
      await sleep(260);
      await tapAt(c.x, c.y);
      await sleep(340);
      const L = await light();
      ok(name + '：点一下开灯（wf-light imgv / dialog / aria-modal / 层栈最上层）',
        !!L && L.cls.indexOf('wf-light imgv') === 0 && L.role === 'dialog' && L.modal === 'true' && L.top && L.layers === baseLayers + 1,
        L && { cls: L.cls, role: L.role, top: L.top, layers: L.layers, base: baseLayers, hitIsImg: c.hitIsImg });
      ok(name + '：灯里是整张图的原数据、适应屏幕（≤92vw）、没放大没读数',
        !!L && L.src.indexOf(srcHead) === 0 && L.w <= Math.floor(VW * 0.92) + 1 && L.inline === '' && L.cls.indexOf('is-zoomed') < 0 && L.zoom === '',
        L && { src: L.src, w: L.w, h: L.h, inline: L.inline });
      const closed = await closeBg();
      const layersAfter = await ev(`XZ.layerCount()`);
      ok(name + '：点暗底收起、层栈归位', closed && layersAfter === baseLayers, { closed, layers: layersAfter });
    }
    ok('我方那几条确实渲染在右侧（msg-out）', !!(await centerOf(ids.me, 0)).out);

    console.log('\n[C] 点图收起 / 聊天里连点两下');
    {
      let c = await centerOf(ids.me, 0);
      await sleep(260);
      await tapAt(c.x, c.y);
      await sleep(520);
      ok('开灯后不碰它：不自己收', !!(await light()));
      const lc = await lightCenter();
      await tapAt(lc.x, lc.y);
      await sleep(110);
      const stillOpen = !!(await light());
      await sleep(520);
      const goneLater = !(await light());
      ok('没放大时点图＝收起（等 260ms 看过不是双击才收，不是立刻）', stillOpen && goneLater, { stillOpen, goneLater });
      await sleep(300);

      /* 连点两下：第一下在聊天里开灯，第二下落进灯里 → 按双击算＝放大 */
      c = await centerOf(ids.me, 0);
      await sleep(260);
      await tapAt(c.x, c.y);
      await sleep(120);
      await tapAt(c.x, c.y);
      await sleep(420);
      const L = await light();
      ok('聊天里连点两下：灯开着并且已放大 2.5 倍（不是「开了又关」）',
        !!L && L.sc > 2.4 && L.sc < 2.6 && L.cls.indexOf('is-zoomed') >= 0 && L.zoom === '250%', L && { sc: L.sc, zoom: L.zoom });
      const L2 = await light();
      await tapAt(L2.x.x, L2.x.y);
      await sleep(200);
      ok('点右上角 × 收起', !(await light()));
      await sleep(200);
    }

    console.log('\n[D] 灯箱缩放：双击 / 拖动 / 双指捏合');
    {
      const c = await centerOf(ids.ta, 0);
      await sleep(260);
      await tapAt(c.x, c.y);
      await sleep(600);                       /* 过了双击窗口再动它 */
      let L = await light();
      ok('单点开灯：适应屏幕、没放大', !!L && L.inline === '' && L.sc === 1, L && { inline: L.inline, sc: L.sc });
      let lc = await lightCenter();
      await tapAt(lc.x, lc.y); await sleep(110); await tapAt(lc.x, lc.y);
      await sleep(340);
      L = await light();
      ok('灯里双击：放大到 2.5 倍，读数「250%」', !!L && Math.abs(L.sc - 2.5) < 0.02 && L.zoom === '250%' && L.cls.indexOf('is-zoomed') >= 0, L && { sc: L.sc, zoom: L.zoom });
      ok('双击缩放以手指点的位置为中心（点屏心 → 图心不偏）', !!L && Math.abs(L.tx) < 1.5 && Math.abs(L.ty) < 1.5, L && { tx: L.tx, ty: L.ty });

      /* 放大后单指拖动 */
      await touch('touchStart', [{ x: lc.x, y: lc.y, id: 1 }]);
      for (let k = 1; k <= 4; k++) { await touch('touchMove', [{ x: lc.x - 15 * k, y: lc.y - 10 * k, id: 1 }]); await sleep(24); }
      await touch('touchEnd', []);
      await sleep(120);
      L = await light();
      ok('放大后拖动：图跟着手指挪（-60,-40）', !!L && Math.abs(L.tx + 60) < 2 && Math.abs(L.ty + 40) < 2 && L.sc > 2.4, L && { tx: L.tx, ty: L.ty, sc: L.sc });
      ok('拖动收尾不带过渡类（捏合／拖动跟手）', !!L && !L.anim, L && { anim: L.anim });

      /* 双指捏合：两指从 60px 张到 96px → ×1.6 */
      const s0 = L.sc;
      await touch('touchStart', [{ x: lc.x - 30, y: lc.y, id: 1 }]);
      await sleep(40);
      await touch('touchStart', [{ x: lc.x - 30, y: lc.y, id: 1 }, { x: lc.x + 30, y: lc.y, id: 2 }]);
      await sleep(40);
      for (let k = 1; k <= 3; k++) {
        await touch('touchMove', [{ x: lc.x - 30 - 6 * k, y: lc.y, id: 1 }, { x: lc.x + 30 + 6 * k, y: lc.y, id: 2 }]);
        await sleep(24);
      }
      await sleep(80);
      L = await light();
      ok('双指捏合按比例放大（×1.6）', !!L && Math.abs(L.sc - s0 * 1.6) < 0.06 && L.zoom === Math.round(s0 * 160) + '%', L && { sc: L.sc, want: s0 * 1.6, zoom: L.zoom });
      /* 抬一根、再抬一根：不误判成点 */
      await touch('touchEnd', [{ x: lc.x - 48, y: lc.y, id: 1 }]);
      await sleep(60);
      await touch('touchEnd', []);
      await sleep(400);
      ok('捏完松手：灯还开着、放大态留着', !!(await light()) && (await light()).sc > 2);

      /* 捏回去：两指从 120px 并到 20px → 缩回 1 倍归位 */
      await touch('touchStart', [{ x: lc.x - 60, y: lc.y, id: 1 }]);
      await sleep(40);
      await touch('touchStart', [{ x: lc.x - 60, y: lc.y, id: 1 }, { x: lc.x + 60, y: lc.y, id: 2 }]);
      await sleep(40);
      for (let k = 1; k <= 4; k++) {
        await touch('touchMove', [{ x: lc.x - 60 + 13 * k, y: lc.y, id: 1 }, { x: lc.x + 60 - 13 * k, id: 2, y: lc.y }]);
        await sleep(24);
      }
      await touch('touchEnd', []);
      await sleep(160);
      L = await light();
      ok('捏回 1 倍：归位到适应屏幕（transform 清空、不挂放大态）', !!L && L.sc === 1 && L.inline === '' && L.cls.indexOf('is-zoomed') < 0, L && { sc: L.sc, inline: L.inline });

      /* 放大后点图不收 */
      await sleep(350);
      await tapAt(lc.x, lc.y); await sleep(110); await tapAt(lc.x, lc.y);
      await sleep(340);
      L = await light();
      ok('再双击：又放大', !!L && L.sc > 2.4, L && { sc: L.sc });
      await tapAt(lc.x, lc.y);
      await sleep(500);
      ok('放大后点图：不收（看细节时不误触）', !!(await light()));
      /* 放大后双击：切回适应屏幕 */
      await sleep(200);
      await tapAt(lc.x, lc.y); await sleep(110); await tapAt(lc.x, lc.y);
      await sleep(340);
      L = await light();
      ok('放大后双击：切回 1 倍', !!L && L.sc === 1 && L.inline === '', L && { sc: L.sc, inline: L.inline });
      ok('放大后点暗底照收', await closeBg());
      await sleep(200);
    }

    console.log('\n[E] 鼠标');
    {
      const c = await centerOf(ids.me, 0);
      await sleep(260);
      await clickAt(c.x, c.y);
      await sleep(150);
      const L1 = await light();
      ok('鼠标点一下开灯', !!L1, L1);
      await ev(`(function(){var d=document.getElementById('xzChatLight');if(d)d.__probeMark=7;return 1;})()`);
      await sleep(500);
      const same = await ev(`(function(){var d=document.getElementById('xzChatLight');return !!d && d.__probeMark===7;})()`);
      ok('随后的 click 不重开（同一盏节点还在）', same, same);
      const lc = await lightCenter();
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: lc.x, y: lc.y, deltaX: 0, deltaY: -120 });
      await sleep(160);
      const L2 = await light();
      ok('滚轮向上：放大到 1.25 倍', !!L2 && Math.abs(L2.sc - 1.25) < 0.02 && L2.zoom === '125%', L2 && { sc: L2.sc, zoom: L2.zoom });
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: lc.x, y: lc.y, deltaX: 0, deltaY: 120 });
      await sleep(160);
      const L3 = await light();
      ok('滚轮向下：缩回 1 倍', !!L3 && L3.sc === 1 && L3.inline === '', L3 && { sc: L3.sc });
      await clickAt(lc.x, lc.y);
      await sleep(90);
      await clickAt(lc.x, lc.y, 2);
      await sleep(340);
      const L4 = await light();
      ok('鼠标双击：放大到 2.5 倍', !!L4 && Math.abs(L4.sc - 2.5) < 0.02, L4 && { sc: L4.sc });
      await ev(`(function(){var d=document.getElementById('xzChatLight');if(d)d.click();return 1;})()`);
      await sleep(120);
      ok('程序 .click() 点暗底照旧收（老量具那条路）', !(await light()));
      await sleep(200);
    }

    console.log('\n[F] 兜底：吞 click / 按住时重画 / 长按 / 滑动 / 多选态');
    {
      /* F1：有人把聊天列表上的合成 click 整个吞了（长按菜单吞点／个别 WebView 不合成） */
      await ev(`(function(){
        var l=document.getElementById('chatList');
        window.__eatClick=function(e){ e.preventDefault(); e.stopPropagation(); };
        l.addEventListener('click', window.__eatClick, true);
        return 1;
      })()`);
      let c = await centerOf(ids.me, 0);
      await sleep(260);
      await tapAt(c.x, c.y);
      await sleep(340);
      ok('合成 click 被吞：真实触摸照样开灯（指针通道）', !!(await light()));
      await ev(`(function(){var l=document.getElementById('chatList');l.removeEventListener('click', window.__eatClick, true);return 1;})()`);
      await closeBg();
      await sleep(200);

      /* F2：按住那一拍列表重画、节点被换掉 */
      c = await centerOf(ids.ta, 0);
      await sleep(260);
      await touch('touchStart', [{ x: c.x, y: c.y, id: 1 }]);
      await sleep(120);
      const swapped = await ev(`(function(){
        var im=document.querySelector('#chatList .msg[data-mid="${ids.ta}"] .msg-bubble.pic img');
        if(!im) return 'no-img';
        im.setAttribute('src', ${JSON.stringify(SVG(1000, 600, '#e5c9c9'))});
        im.outerHTML = im.outerHTML;          /* 节点整个换掉（整表重画的效果） */
        XZ.push('ta','刚发的那张看不清',{});
        XZ.touch();
        return 'ok';
      })()`);
      await sleep(260);
      await touch('touchEnd', []);
      await sleep(340);
      const L = await light();
      ok('按住那一拍节点被换：松手仍开灯，开的是现在那张（同一消息同一张）',
        swapped === 'ok' && !!L && L.src.indexOf('data:image/svg+xml;') === 0, { swapped, L: L && { src: L.src } });
      await closeBg();
      await sleep(200);

      /* F3：按久了是长按菜单，不是点图 */
      c = await centerOf(ids.me, 0);
      await sleep(260);
      await tapAt(c.x, c.y, 760);
      await sleep(260);
      const menu = await ev(`!!document.querySelector('body > .msg-menu .mm-i')`);
      ok('按住 760ms 松手：出长按菜单，不开灯', menu && !(await light()), { menu });

      /* F4：多选态点图＝勾选 */
      const entered = await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm="sel"]');if(b)b.click();return !!b;})()`);
      await sleep(260);
      c = await centerOf(ids.stk, 0);
      await sleep(200);
      await tapAt(c.x, c.y);
      await sleep(340);
      const row = await ev(`(function(){var r=document.querySelector('#chatList .msg[data-mid="${ids.stk}"]');return { sel: !!(r && r.classList.contains('sel')), n: XZ.fwdSelState ? XZ.fwdSelState().n : -1, mode: !!document.querySelector('.view.cx.sel-mode') };})()`);
      ok('多选态里点图：这一条被勾选，不开灯', entered && row.sel && row.n >= 1 && !(await light()), { entered, row });
      await ev(`(function(){var b=document.querySelector('#cxSelBar [data-sel="cancel"]');if(b)b.click();return 1;})()`);
      await sleep(260);
      ok('退出多选态后点图恢复开灯', await (async () => {
        const c2 = await centerOf(ids.stk, 0);
        await sleep(200);
        await tapAt(c2.x, c2.y);
        await sleep(340);
        const o = !!(await light());
        if (o) await closeBg();
        return o;
      })());
      await sleep(200);

      /* F5：手指蹭走＝滚屏，不是点 */
      c = await centerOf(ids.me, 0);
      await sleep(260);
      await touch('touchStart', [{ x: c.x, y: c.y, id: 1 }]);
      for (let k = 1; k <= 4; k++) { await touch('touchMove', [{ x: c.x, y: c.y + 16 * k, id: 1 }]); await sleep(24); }
      await touch('touchEnd', []);
      await sleep(360);
      ok('从图上滑走：是滚屏，不开灯', !(await light()));
      await ev(`(function(){var r=document.querySelector('#chatList');if(r)r.scrollTop=r.scrollHeight;return 1;})()`);
    }

    console.log('\n[G] 层栈：安卓返回键那口 / Esc');
    {
      let c = await centerOf(ids.me, 0);
      await sleep(300);
      await tapAt(c.x, c.y);
      await sleep(340);
      let L = await light();
      ok('开灯＝层栈最上层（XZ.topLayer 指到灯）', !!L && L.top && L.layers === baseLayers + 1 && L.layerOpen, L && { top: L.top, layers: L.layers });
      await ev(`(function(){XZ.topLayer().close();return 1;})()`);
      await sleep(160);
      L = await light();
      const layerOpenStale = await ev(`document.documentElement.classList.contains('xz-layer-open')`);
      ok('返回键走的那口（topLayer().close）关灯、层栈归位', !L && (await ev(`XZ.layerCount()`)) === baseLayers && !layerOpenStale);
      await sleep(300);
      c = await centerOf(ids.me, 0);
      await tapAt(c.x, c.y);
      await sleep(340);
      ok('再开一次', !!(await light()));
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await sleep(200);
      ok('Esc 关灯', !(await light()) && (await ev(`XZ.layerCount()`)) === baseLayers);
      await sleep(200);
    }

    console.log('\n[H] 换页收走 / 转发详情 / 网页小窗 / 320 窄屏 / 减少动效');
    {
      let c = await centerOf(ids.me, 0);
      await sleep(300);
      await tapAt(c.x, c.y);
      await sleep(340);
      ok('换页前灯开着', !!(await light()));
      await ev(`XZ.go('cards')`);
      await sleep(900);
      ok('离开聊天页：灯收走、层栈归位', !(await light()) && (await ev(`XZ.layerCount()`)) === baseLayers, await ev(`XZ.layerCount()`));
      await ev(`XZ.go('home')`);
      await sleep(900);
      await ev(`(function(){['#boot','.hello','.gate','.confirm'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){e.remove();});});return 1;})()`);

      /* 转发详情里那盏 */
      await ev(`(function(){ var G=${JSON.stringify(G)}; XZ.openForwardDetail({ items:[{ who:'我', text:'', m:{ kind:'image', imgKind:'image', media:'', inline:G, from:'me', t:Date.now() } }] }); return 1; })()`);
      for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('.fwd-detail .fwd-detail-body img')`)) break; await sleep(150); }
      const fr = await ev(`(function(){var im=document.querySelector('.fwd-detail .fwd-detail-body img');if(!im)return null;im.scrollIntoView({block:'center'});var r=im.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await sleep(260);
      await tapAt(fr.x, fr.y);
      await sleep(340);
      let L = await light('xzFwdLight');
      ok('转发详情里点图：同一盏灯（xzFwdLight / imgv）', !!L && L.cls.indexOf('wf-light imgv') === 0, L && L.cls);
      const fc = await lightCenter('xzFwdLight');
      await tapAt(fc.x, fc.y); await sleep(110); await tapAt(fc.x, fc.y);
      await sleep(340);
      L = await light('xzFwdLight');
      ok('转发详情那盏也能双击放大', !!L && L.sc > 2.4, L && { sc: L.sc });
      await ev(`(function(){var d=document.getElementById('xzFwdLight');if(d)d.click();return 1;})()`);
      await sleep(160);
      ok('转发详情那盏：程序 .click() 照旧收', !(await light('xzFwdLight')));
      if (await ev(`typeof XZ.closeSheet === 'function'`)) await ev(`XZ.closeSheet()`);
      await sleep(400);

      /* 网页小窗那盏：同一盏灯 */
      await ev(`(function(){ XZ.imgLight(${JSON.stringify(G)}, 'xzWfLight'); return 1; })()`);
      await sleep(160);
      L = await light('xzWfLight');
      ok('网页小窗那盏（xzWfLight）：同一盏会缩放的灯', !!L && L.cls.indexOf('wf-light imgv') === 0 && L.role === 'dialog', L && L.cls);
      await ev(`(function(){var d=document.getElementById('xzWfLight');if(d)d.click();return 1;})()`);
      await sleep(160);
      ok('网页小窗那盏：点暗底收', !(await light('xzWfLight')));

      /* 320 窄屏 */
      await metrics(320, 640);
      await sleep(400);
      c = await centerOf(ids.me, 0);
      await sleep(300);
      await tapAt(c.x, c.y);
      await sleep(420);
      L = await light();
      ok('320 窄屏：灯里的图不出框（≤92vw=294）、页面不横溢',
        !!L && L.w <= 295 && (await ev(`document.documentElement.scrollWidth <= 320`)), L && { w: L.w, sw: await ev(`document.documentElement.scrollWidth`) });
      await closeBg();
      await metrics(VW, VH);
      await sleep(400);

      /* 减少动效 */
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await sleep(200);
      c = await centerOf(ids.me, 0);
      await sleep(300);
      await tapAt(c.x, c.y);
      await sleep(600);
      const lc = await lightCenter();
      await tapAt(lc.x, lc.y); await sleep(110); await tapAt(lc.x, lc.y);
      await sleep(90);
      L = await light();
      ok('系统「减少动效」：双击缩放照样到位，但不挂过渡类', !!L && L.sc > 2.4 && !L.anim, L && { sc: L.sc, anim: L.anim });
      await send('Emulation.setEmulatedMedia', { features: [] });
      await closeBg();
    }

    console.log('\n[I] 控制台');
    ok('没有控制台异常', exceptions.length === 0, exceptions.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill();
    server.close();
  }
})();
