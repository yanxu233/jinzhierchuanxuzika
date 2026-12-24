/* ===========================================================
   _smoke_spirit_custom.cjs — 精神体文案进字卡库 + 自定义展示（2026-12-23）
   量：
     ① 静态：TOY_KINDS 含 spirit、SEED_TOY.spirit 分类组齐全、spirit.js 走
        toyPool('spirit')、customHTML/hydrateCustom、u/r 两页自定义分支与 CSS v494；
     ② 字卡库 → 小玩意 → 精神体：系统预设能列出、我的添加组可选抽用范围、
        关掉预设后抽到自添句（显现）；purr 分类同理；
     ③ 设定面板「自 定 义」：勾「不显示原来的动物」+ 写文字 + 放图片（IDB）；
     ④ 精神体页：隐藏 TA 动物 → 该侧显示自定义文字/图片，另一侧动物照旧；
     ⑤ 揉一揉页：自定义块仍走 .ru-g/.sp-squish，按住拖动能进 is-petting，
        切到未自定义的一侧仍是原动物；
     ⑥ 零控制台异常。
   用法：node tools/_smoke_spirit_custom.cjs（自起 8979；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8979;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-spcust-' + Date.now());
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
  const core = readSrc('js/core.js');
  ok('core: TOY_KINDS 含 spirit、TOY_NAMES 有精神体、默认桶有 spirit',
    /TOY_KINDS = \[[^\]]*'rua', 'star', 'petal', 'kiss', 'spirit',/.test(core) && /spirit: '精神体'/.test(core) &&
    /toy: \{[^}]*rua: \[\], star: \[\], petal: \[\], kiss: \[\], spirit: \[\],/.test(core));
  const seed = readSrc('js/seed.js');
  ok('SEED_TOY.spirit 分类组齐全（manifest/common/猫兔狐/揉/摸头/pet）',
    /\bspirit:\s*\[/.test(seed) && /toy-sp-manifest/.test(seed) && /toy-sp-cat-link/.test(seed) &&
    /toy-sp-rabbit-mutual/.test(seed) && /toy-sp-fox-taSelf/.test(seed) &&
    /toy-sp-purr-ta/.test(seed) && /toy-sp-pat-me/.test(seed) && /toy-sp-pet-ta/.test(seed));
  const sp = readSrc('js/spirit.js');
  ok('spirit.js：走 toyPool(spirit, cid, dir)、有 customHTML/hydrateCustom',
    /toyPool\('spirit'/.test(sp) && /customHTML: function/.test(sp) && /hydrateCustom: function/.test(sp) &&
    /\.hide = !!d\.hide/.test(sp) && /imgInline/.test(sp));
  const vs = readSrc('js/view-spirit.js');
  const vr = readSrc('js/view-rua.js');
  ok('view-spirit：自定义设定卡 + 自定义侧渲染/揉捏',
    /data-role="hide"/.test(vs) && /data-role="imgPick"/.test(vs) && /sp-cust-pair/.test(vs) &&
    /XZ\.Spirit\.customHTML\(c\)/.test(vs));
  ok('view-rua：自定义块 ru-g/sp-squish 与字卡库 purr/pat 抽取',
    /ru-custom/.test(vr) && /XZ\.Spirit\.customHTML\(cfg\)/.test(vr) && /toyPool\('spirit', cid, dir\)/.test(vr));
  const app = readSrc('js/app.js');
  ok('app.js：精神体册、抽用范围选择器与分组标签',
    /spirit: '精神体'/.test(app) && /SP_DIRS/.test(app) && /id="toySpDir"/.test(app) && /dlc-kindssep/.test(app));
  const css = readSrc('css/muse-views.css');
  ok('CSS v494：自定义展示/设定卡/字卡库抽用范围样式在',
    /v494 · 精神体自定义展示/.test(css) && /\.sp-cust-pair\{/.test(css) && /\.ru-custom\{/.test(css) &&
    /\.dlc-spdir\{/.test(css));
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
    const mousePressed = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    const mouseMoved = (x, y, down) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: down ? 'left' : 'none', buttons: down ? 1 : 0 });
    const mouseReleased = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'sc' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/spirit?cid=c0' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.Spirit && !!document.querySelector('.view.sppage')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(120);
    }
    await sleep(300);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); location.hash='#/spirit?cid=c0'; })()`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.view.sppage .sp-cat-svg')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(300);

    console.log('\n[1] 字卡库 → 精神体册：系统预设 / 自添组 / 抽用范围');
    await ev(`XZ.openToyLib('spirit')`); await sleep(450);
    const lib0 = await ev(`(function(){
      var kinds=[].map.call(document.querySelectorAll('#toyKinds [data-tk]'), function(b){return b.getAttribute('data-tk');});
      var tabs=[].map.call(document.querySelectorAll('#toyKinds .dlc-kindssep'), function(b){return b.textContent;});
      return { kindOn:!!document.querySelector('#toyKinds [data-tk="spirit"].on'), kinds:kinds, tabs:tabs,
        groups:XZ.toyPresetGroups('spirit').length,
        hasManifest:!!XZ.toyPresetGroups('spirit').filter(function(g){return g.id==='toy-sp-manifest';})[0],
        cur:document.querySelector('#toyGroups .dlc-gchip.on') ? document.querySelector('#toyGroups .dlc-gchip.on').getAttribute('data-g') : '' };
    })()`);
    ok('字卡库精神体册打开：18 册页签、分组标签含「精神体」、系统预设多组',
      lib0.kindOn && lib0.kinds.length === 18 && lib0.tabs.indexOf('精神体') >= 0 &&
      lib0.groups >= 20 && lib0.hasManifest && lib0.cur === 'toy-sp-manifest', JSON.stringify({ n: lib0.groups, tabs: lib0.tabs }));
    await ev(`document.querySelector('#toySrc [data-s="mine"]').click()`); await sleep(350);
    await ev(`(function(){ var n=document.querySelector('#toyNewGrp'); if(n) n.click(); })()`); await sleep(350);
    const hasDir = await ev(`!!document.querySelector('#toySpDir') && [].map.call(document.querySelectorAll('#toySpDir option'), function(o){return o.value;}).indexOf('manifest') >= 0`);
    ok('我的添加：新组出现「抽用范围」选择器（含 manifest）', hasDir);
    const made = await ev(`(function(){
      var gs=XZ.toyGroups('spirit'); var g=gs[gs.length-1];
      var sel=document.querySelector('#toySpDir'); sel.value='manifest'; sel.dispatchEvent(new Event('change',{bubbles:true}));
      return { gid:g?g.id:'', n:gs.length };
    })()`); await sleep(300);
    const dirSaved = await ev(`(function(){ var g=XZ.toyGroup('spirit', ${JSON.stringify(made.gid)}); return g && g.dir; })()`);
    ok('抽用范围落账（自添组 dir=manifest）', dirSaved === 'manifest', String(dirSaved));
    await ev(`XZ.toyAdd('spirit', '【CUSTOM-MANIFEST】它在门口等你。', ${JSON.stringify(made.gid)}); 1`);
    await ev(`XZ.toyPresetGroupSet('spirit', 'toy-sp-manifest', false); XZ.toyPresetCardsReset && 0; 1`);
    const pool1 = await ev(`XZ.toyPool('spirit','c0','manifest')`);
    ok('关掉显现预设后：manifest 池只剩自添句', Array.isArray(pool1) && pool1.length === 1 && pool1[0] === '【CUSTOM-MANIFEST】它在门口等你。', JSON.stringify(pool1));
    const line1 = await ev(`(function(){ XZ.Spirit.resetRecent(); var out=[]; for(var i=0;i<3;i++) out.push(XZ.Spirit.line('manifest','cat','c0').text); return out; })()`);
    ok('XZ.Spirit.line 抽到自添显现句', line1.every(t => t === '【CUSTOM-MANIFEST】它在门口等你。'), JSON.stringify(line1));
    /* 恢复显现预设、删掉测试组 */
    await ev(`XZ.toyPresetGroupSet('spirit','toy-sp-manifest',true); XZ.toyDelGroup('spirit', ${JSON.stringify(made.gid)}); XZ.closeSheet(); 1`);
    await sleep(300);

    console.log('\n[2] 设定面板：不显示原动物 + 文字 + 图片');
    await ev(`(function(){ var b=document.querySelector('.view.sppage [data-act="set"]'); if(b) b.click(); })()`); await sleep(450);
    const set0 = await ev(`(function(){
      var f=document.querySelector('#spFormTa'); if(!f) return null;
      return { hide:!!f.querySelector('[data-role="hide"]'), text:!!f.querySelector('#spCustText-ta'),
        pick:!!f.querySelector('[data-role="imgPick"]'), del:!!f.querySelector('[data-role="imgDel"]'),
        prev:!!f.querySelector('[data-role="customPrev"]') };
    })()`);
    ok('设定面板 TA 侧有「不显示原动物 / 文字 / 图片 / 预览」',
      set0 && set0.hide && set0.text && set0.pick && set0.del && set0.prev, JSON.stringify(set0));
    await ev(`(function(){
      var f=document.querySelector('#spFormTa');
      var tx=f.querySelector('[data-role="text"]'); tx.value='【MY-TEXT】它在这里'; tx.dispatchEvent(new Event('input',{bubbles:true}));
      var h=f.querySelector('[data-role="hide"]'); h.checked=true; h.dispatchEvent(new Event('change',{bubbles:true}));
    })()`); await sleep(400);
    const set1 = await ev(`(function(){
      var c=XZ.Spirit.cfg('c0');
      var pv=document.querySelector('#spFormTa [data-role="customPrev"]');
      return { hide:c.hide, text:c.text, prevHidden:pv?pv.hidden:true, prevTx:pv?pv.textContent:'' };
    })()`);
    ok('文字边打边存、勾隐藏落账、预览出现', set1.hide === true && set1.text === '【MY-TEXT】它在这里' &&
      set1.prevHidden === false && set1.prevTx.indexOf('【MY-TEXT】它在这里') >= 0, JSON.stringify(set1));
    await ev(`XZ.closeSheet()`); await sleep(450);
    const page1 = await ev(`(function(){
      return { pair:!!document.querySelector('.sp-cust-pair'),
        taTx:(document.querySelector('.sp-cust-ta .sp-cust-tx')||{}).textContent||'',
        taAnimal:!!document.querySelector('.sp-cust-ta g[data-who="ta"]'),
        meAnimal:!!document.querySelector('.sp-animal-side g[data-who="me"]') };
    })()`);
    ok('精神体页：TA 侧换成自定义文字、不再画原动物；我侧仍是动物',
      page1.pair && page1.taTx.indexOf('【MY-TEXT】它在这里') >= 0 && !page1.taAnimal && page1.meAnimal,
      JSON.stringify(page1));
    /* 图片：写本机 IDB，设钥匙，重进页面看 <img> 真加载 */
    await ev(`(async function(){
      await XZ.idbSet('spcustimg', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lkQ5SAAAAABJRU5ErkJggg==');
      XZ.Spirit.setCfg('c0', { img: 'spcustimg', imgInline: '' });
      return 1;
    })()`);
    await ev(`location.hash='#/rua?cid=c0'`); await sleep(700);
    await ev(`location.hash='#/spirit?cid=c0'`); await sleep(800);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} })()`); await sleep(400);
    let imgOk = false;
    for (let i = 0; i < 30; i++) {
      imgOk = await ev(`(function(){ var im=document.querySelector('.sp-cust-ta [data-sp-img]'); return !!(im && im.getAttribute('src')); })()`).catch(() => false);
      if (imgOk) break;
      await sleep(150);
    }
    ok('自定义图片在精神体页真的加载（data: src）', imgOk);

    console.log('\n[3] 揉一揉页：自定义块仍可揉、切回另一侧还是动物');
    await ev(`location.hash='#/rua?cid=c0'`); await sleep(800);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.view.ruapage')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(350);
    const rua0 = await ev(`(function(){
      return { who:document.querySelector('.ru-stage') ? document.querySelector('.ru-stage').getAttribute('data-who') : '',
        custom:!!document.querySelector('.ru-custom .ru-g') || !!document.querySelector('.ru-g.ru-custom'),
        sq:!!document.querySelector('.ru-custom .sp-squish'),
        tx:(document.querySelector('.ru-cust-in .sp-cust-tx')||{}).textContent||'',
        img:!!document.querySelector('.ru-cust-in [data-sp-img]'),
        cat:!!document.querySelector('.ru-cat'),
        chip:!!document.querySelector('.ru-chip[data-who="ta"] .ru-chip-cust') };
    })()`);
    ok('揉一揉页 TA 侧：自定义文字/图片 + .ru-g/.sp-squish、无原动物、胶囊改自定义头像',
      rua0.custom && rua0.sq && rua0.tx.indexOf('【MY-TEXT】它在这里') >= 0 && rua0.img && !rua0.cat && rua0.chip,
      JSON.stringify(rua0));
    const rc = await ev(`(function(){ var r=document.querySelector('.ru-custom').getBoundingClientRect(); return { x:r.left+r.width/2, y:r.top+r.height/2 }; })()`);
    await mousePressed(rc.x, rc.y);
    await mouseMoved(rc.x + 18, rc.y, true); await sleep(60);
    await mouseMoved(rc.x + 44, rc.y + 6, true); await sleep(80);
    const petting = await ev(`document.querySelector('.ru-stage').classList.contains('is-petting')`);
    await mouseReleased(rc.x + 44, rc.y + 6);
    ok('按住自定义块拖动＝照常进入揉一揉（is-petting）', petting === true);
    await ev(`document.querySelector('.ru-chip[data-who="me"]').click()`); await sleep(420);
    const rua1 = await ev(`(function(){
      return { who:document.querySelector('.ru-stage').getAttribute('data-who'),
        cat:!!document.querySelector('.ru-cat'), custom:!!document.querySelector('.ru-custom') };
    })()`);
    ok('切到「我的精神体」：仍是原有动物（.ru-cat）', rua1.who === 'me' && rua1.cat && !rua1.custom, JSON.stringify(rua1));

    console.log('\n[4] 揉一揉呼噜文案走字卡库');
    const purr = await ev(`(function(){
      var n0=XZ.toyPool('spirit','c0','purr:ta').length;
      var g=XZ.toyNewGroup('spirit','测试呼噜','public','purr:ta');
      XZ.toyAdd('spirit','【CUSTOM-PURR】它眯眼蹭了蹭你。', g.id);
      XZ.toyPresetGroupSet('spirit','toy-sp-purr-ta',false);
      var pool=XZ.toyPool('spirit','c0','purr:ta');
      XZ.toyPresetGroupSet('spirit','toy-sp-purr-ta',true);
      XZ.toyDelGroup('spirit', g.id);
      return { n0:n0, pool:pool };
    })()`);
    ok('呼噜分类自添组：可被 purr:ta 抽到', purr.n0 >= 6 && Array.isArray(purr.pool) &&
      purr.pool.length === 1 && purr.pool[0] === '【CUSTOM-PURR】它眯眼蹭了蹭你。', JSON.stringify(purr.pool));

    console.log('\n[5] 零异常');
    ok('控制台无异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL 运行异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    if (server) server.close();
  }
  console.log('\n==== _smoke_spirit_custom : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  process.exit(fail ? 1 : 0);
})();
