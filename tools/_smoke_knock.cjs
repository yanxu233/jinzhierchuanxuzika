/* ===========================================================
   _smoke_knock.cjs — 聊天页「有人敲门」（2026-12-05）
   量八件事：
     ① 静态：knock.js 进了 index.html／壳清单／sw，聊天页 mount/cleanup 成对接线、
        发消息那一拍报 onUserSend，监视页有「来敲门」四格与「现在敲一次」，
        core 的 watchNorm 收着 knock 四格，sound.js 有 XZ.sound.knock，CSS 齐；
     ② 层：.cx-knock 是 .view.cx 的子节点，absolute、pointer-events:none、z=8、默认 hidden；
     ③ 出厂：settings 里还没有 knock 这一格时，XZ.Knock.cfg() 给出厂四格；
     ④ 监视页：四个框读到同一份配置；改概率只动概率（其余三格不被清回出厂）；
        点「现在敲一次」会跳到聊天页并真把门敲上；
     ⑤ 门卡：头像/名字/两枚按钮齐；真点「开门」切到敲门那位、门收起、
        对方进来先说一句；真点「等下」收起并把这一位记进 20 分钟不再敲；
     ⑥ 概率闸：pct=0 掷不中；pct=100 掷得中；刚敲过再掷被冷却拦住；
        候选都收回 / 当前是群 / 监视总开关关着 —— 三种都不敲；
     ⑦ 离开聊天页层收干净、回来重新挂上；
     ⑧ 零控制台异常。
   用法：node tools/_smoke_knock.cjs（自起 8955；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8955;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-knock-' + Date.now());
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

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const SRC = path.join(__dirname, '..');
  const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  ok('index.html 引入 knock.js', /js\/knock\.js\?v=\d+/.test(html));
  const man = JSON.parse(readSrc('tools/shell-manifest.json'));
  ok('壳清单登记 knock.js', man.scripts.indexOf('js/knock.js') >= 0);
  ok('sw.js SHELL 登记 knock.js', readSrc('sw.js').indexOf("./js/knock.js") >= 0);
  const cx = readSrc('js/view-chuanxun.js');
  ok('聊天页 mount 调 Knock.mount', /XZ\.Knock\s*&&\s*XZ\.Knock\.mount/.test(cx));
  ok('聊天页 cleanup 调 Knock.leave', /XZ\.Knock\s*&&\s*XZ\.Knock\.leave/.test(cx));
  ok('发消息那一拍报 onUserSend', /XZ\.Knock\.onUserSend\(sendCid\)/.test(cx));
  const watch = readSrc('js/watch.js');
  ok('监视页有概率格', /id="wvKnockPct"/.test(watch) && /wireKnockNum\('wvKnockPct'/.test(watch));
  ok('监视页有「现在敲一次」', /id="wvKnockTest"/.test(watch) && /XZ\.Knock\.test\(\)/.test(watch));
  ok('第一屏也有「试一次敲门」', /data-knock-test>试一次敲门/.test(watch));
  ok('来敲门块带本机小账', /id="wvKnockStat"/.test(watch) && /今天已敲/.test(watch));
  ok('「被监视」层也有敲门钮', /id="watchKnockTest"/.test(cx) && /watchKnockTest[\s\S]{0,220}XZ\.Knock\.test/.test(cx));
  const core = readSrc('js/core.js');
  ok('watchNorm 收着 knock 四格', /knock:\s*\{\s*\n\s*on:\s*kn\.on !== false/.test(core) && /daily:\s*mailNum\(kn\.daily/.test(core));
  ok('sound.js 有 XZ.sound.knock', /XZ\.sound\.knock = function/.test(readSrc('js/sound.js')));
  const css = readSrc('css/muse-views.css');
  ok('CSS 层与卡', /\.cx-knock\{[\s\S]{0,200}z-index:8/.test(css) && /\.cx-knock-card\{/.test(css));
  ok('CSS 抖动与涟漪关键帧', /@keyframes cxKnockRap/.test(css) && /@keyframes cxKnockRing/.test(css));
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
    const mouseReleased = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    const clickAt = async (expr) => {
      const has = await ev(`(function(){ var n=${expr}; if(!n) return false; n.scrollIntoView({block:'center'}); return true; })()`);
      if (!has) return false;
      await sleep(260);
      const p = await ev(`(function(){ var n=${expr}; if(!n) return null; var r=n.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
      if (!p) return false;
      await mousePressed(p.x, p.y);
      await mouseReleased(p.x, p.y);
      return true;
    };

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'kn' + Date.now();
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

    /* 种子：现有 c0 之外再添两位单聊 + 一个群（群成员含 c0）。 */
    const seed = await ev(`(function(){
      var a = XZ.addContact({ name: '阿青' });
      var b = XZ.addContact({ name: '阿白' });
      var g = XZ.addContact({ name: '小群', kind: 'group', members: [{ id: XZ.contacts()[0].id }] });
      XZ.switchContact(XZ.contacts()[0].id);
      XZ.go('chuanxun');
      return { a:a.id, b:b.id, g:g.id, cur:XZ.contactId(), n:XZ.contacts().length };
    })()`);
    await sleep(900);
    ok('种子：三位单聊 + 一个群', seed.n === 4 && seed.cur !== seed.a && seed.cur !== seed.g, JSON.stringify(seed));

    console.log('\n[1] 层');
    const layerInfo = await ev(`(function(){
      var cx=document.querySelector('.view.cx'), l=document.querySelector('.cx-knock');
      if(!l) return {none:true};
      var cs=getComputedStyle(l);
      return { childOfCx: l.parentNode===cx, pos: cs.position, pe: cs.pointerEvents, z: cs.zIndex, hidden: l.hidden };
    })()`);
    ok('.cx-knock 挂上了', !layerInfo.none, JSON.stringify(layerInfo));
    ok('是 .view.cx 的子节点', !!layerInfo.childOfCx);
    ok('absolute 且层不吃点击、z=8', layerInfo.pos === 'absolute' && layerInfo.pe === 'none' && layerInfo.z === '8', JSON.stringify(layerInfo));
    ok('默认收着（hidden）', layerInfo.hidden === true);

    console.log('\n[2] 出厂四格与声音');
    const cfg0 = await ev(`(function(){ var c=XZ.Knock.cfg(); return {c:c, sound:typeof XZ.sound.knock, raw: XZ.data.settings.watch && XZ.data.settings.watch.knock}; })()`);
    ok('出厂：开 · 15% · 8 分 · 4 次', cfg0.c.on === true && cfg0.c.pct === 15 && cfg0.c.coolMin === 8 && cfg0.c.daily === 4, JSON.stringify(cfg0.c));
    ok('XZ.sound.knock 是函数', cfg0.sound === 'function');

    console.log('\n[3] 监视页那一块');
    await ev(`XZ.go('watch')`);
    await sleep(800);
    const ui = await ev(`(function(){
      var q=function(s){return document.querySelector(s)};
      return { on:!!q('#wvKnockOn'), pct:q('#wvKnockPct')?q('#wvKnockPct').value:'', cool:q('#wvKnockCool')?q('#wvKnockCool').value:'',
        daily:q('#wvKnockDaily')?q('#wvKnockDaily').value:'', test:!!q('#wvKnockTest'), checked:q('#wvKnockOn')?q('#wvKnockOn').checked:null,
        btns:document.querySelectorAll('[data-knock-test]').length, stat:q('#wvKnockStat')?q('#wvKnockStat').textContent:'' };
    })()`);
    ok('四个框 + 试一次都在', ui.on && ui.test && ui.pct === '15' && ui.cool === '8' && ui.daily === '4' && ui.checked === true, JSON.stringify(ui));
    ok('两处「试一次」（第一屏＋来敲门块）', ui.btns === 2, String(ui.btns));
    ok('来敲门块带本机小账', /今天已敲/.test(ui.stat), ui.stat);
    await ev(`(function(){ var el=document.querySelector('#wvKnockPct'); el.value='40'; el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(200);
    const cfg1 = await ev(`(function(){ var k=XZ.watchCfg().knock; return {k:k, box:document.querySelector('#wvKnockPct').value}; })()`);
    ok('改概率只动概率（其余三格保留）', cfg1.k.pct === 40 && cfg1.k.coolMin === 8 && cfg1.k.daily === 4 && cfg1.k.on === true, JSON.stringify(cfg1.k));
    ok('落账后回写框里', cfg1.box === '40', cfg1.box);
    await ev(`(function(){ var el=document.querySelector('#wvKnockPct'); el.value='999'; el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(200);
    const cfg2 = await ev(`(function(){ return {k:XZ.watchCfg().knock, box:document.querySelector('#wvKnockPct').value}; })()`);
    ok('越界值被夹回 100 并写回框里', cfg2.k.pct === 100 && cfg2.box === '100', JSON.stringify(cfg2));

    console.log('\n[4] 第一屏那枚「试一次敲门」→ 跳到聊天页敲门');
    await clickAt(`document.querySelector('.wv-card [data-knock-test]')`);
    await sleep(1500);
    const afterTest = await ev(`(function(){
      var l=document.querySelector('.cx-knock');
      return { view:XZ.view, vis:!!(l&&!l.hidden), nm:(document.querySelector('.cx-knock-nm')||{}).textContent,
        probe:XZ.Knock.probe(), hash:location.hash };
    })()`);
    ok('跳到聊天页并真把门敲上', afterTest.view === 'chuanxun' && afterTest.vis === true, JSON.stringify({view:afterTest.view,vis:afterTest.vis,hash:afterTest.hash}));
    ok('门卡上是别的一位单聊', afterTest.probe.cid === seed.a || afterTest.probe.cid === seed.b, JSON.stringify(afterTest.probe));
    ok('名字与头像都画了', (afterTest.nm === '阿青' || afterTest.nm === '阿白') &&
      (await ev(`!!document.querySelector('.cx-knock-ava img, .cx-knock-ava svg')`)) === true, afterTest.nm);
    ok('两枚按钮在', (await ev(`!!document.querySelector('.cx-knock-open') && !!document.querySelector('.cx-knock-later')`)) === true);
    const geo = await ev(`(function(){ var r=document.querySelector('.cx-knock-card').getBoundingClientRect(); return {w:Math.round(r.width),top:Math.round(r.top)}; })()`);
    ok('卡在顶栏之下、宽度合理', geo.top > 80 && geo.top < 220 && geo.w > 240 && geo.w <= 360, JSON.stringify(geo));

    console.log('\n[5] 真点「开门」');
    const knockCid = afterTest.probe.cid;
    const opened = await clickAt(`document.querySelector('.cx-knock-open')`);
    ok('点到了开门键', opened === true);
    await sleep(1200);
    const openState = await ev(`(function(){
      var ms=XZ.chat().msgs, m=ms[ms.length-1];
      var l=document.querySelector('.cx-knock');
      return { cur:XZ.contactId(), hidden:!!(l&&l.hidden), last:m?{from:m.from,text:m.text}:null };
    })()`);
    ok('切到敲门那位', openState.cur === knockCid, openState.cur + '/' + knockCid);
    ok('门收起', openState.hidden === true);
    ok('对方进来先说一句', !!openState.last && openState.last.from === 'ta' && String(openState.last.text).length > 0, JSON.stringify(openState.last));
    ok('敲门在聊天里落了系统行', (await ev(`(function(){
      var ms=XZ.chat().msgs||[];
      for (var i=ms.length-1;i>=0;i--){ var m=ms[i];
        if (m && m.from==='system' && /来敲过门/.test(String(m.text||''))) return true; }
      return false;
    })()`)) === true);

    console.log('\n[6] 概率闸与冷却');
    await ev(`(function(){ localStorage.removeItem('xz-knock'); XZ.switchContact(${JSON.stringify(seed.cur)}); XZ.watchSet({ knock:{ on:true, pct:0, coolMin:1, daily:5 } }); })()`);
    await sleep(300);
    ok('pct=0 掷不中', (await ev(`XZ.Knock.tryNow()`)) === false);
    ok('没中的时候门收着', (await ev(`document.querySelector('.cx-knock').hidden`)) === true);
    await ev(`(function(){ localStorage.removeItem('xz-knock'); XZ.watchSet({ knock:{ on:true, pct:100, coolMin:1, daily:5 } }); })()`);
    await sleep(200);
    ok('pct=100 掷得中', (await ev(`XZ.Knock.tryNow()`)) === true);
    ok('门真的开了', (await ev(`!document.querySelector('.cx-knock').hidden`)) === true);
    ok('刚敲过再掷被冷却拦住', (await ev(`XZ.Knock.tryNow()`)) === false);
    ok('日账记了这一回', (await ev(`(function(){ var o=JSON.parse(localStorage.getItem('xz-knock')||'null'); return !!o && o.n===1 && o.last>0; })()`)) === true);

    console.log('\n[7] 真点「等下」');
    const laterCid = await ev(`XZ.Knock.probe().cid`);
    await clickAt(`document.querySelector('.cx-knock-later')`);
    await sleep(400);
    const laterState = await ev(`(function(){ var l=document.querySelector('.cx-knock'); var o=JSON.parse(localStorage.getItem('xz-knock')||'null'); return { hidden:!!(l&&l.hidden), ig:o&&o.ig?o.ig[${JSON.stringify(laterCid)}]||0:0, now:Date.now() }; })()`);
    ok('点「等下」门收起', laterState.hidden === true);
    ok('这一位记进 20 分钟不再敲', laterState.ig > laterState.now, JSON.stringify(laterState));

    console.log('\n[7.5] 监视页小账 ＋ 聊天页「被监视」层里的敲门钮');
    await ev(`XZ.go('watch')`);
    await sleep(900);
    const statTxt = await ev(`(function(){ var n=document.querySelector('#wvKnockStat'); return n?n.textContent:''; })()`);
    ok('监视页报「今天已敲 N 次」', /今天已敲 1 次/.test(statTxt), statTxt);
    ok('小账带最近一位与结果', /最近：/.test(statTxt) && /（没应）|（开了）/.test(statTxt), statTxt);
    /* 清掉本机日账（「等下」记的 20 分钟 + 5 分钟刚聊过的过滤都归零），
       下一段才有候选可敲——这本身也验证了「没候选时 test 不会硬敲」。 */
    await ev(`localStorage.removeItem('xz-knock')`);
    await ev(`XZ.go('chuanxun')`);
    await sleep(900);
    await ev(`XZ.openWatchInfo()`);
    await sleep(400);
    const sheetBtn = await ev(`(function(){ var b=document.querySelector('#watchKnockTest'); return b?b.textContent.trim():''; })()`);
    ok('「被监视」层里有敲门钮', sheetBtn === '敲一次门', sheetBtn);
    await clickAt(`document.querySelector('#watchKnockTest')`);
    await sleep(700);
    const afterSheet = await ev(`(function(){ var l=document.querySelector('.cx-knock'); return { sheet:!!document.querySelector('.sheet-ov, .sheet'), vis:!!(l&&!l.hidden) }; })()`);
    ok('点它：层收起、门敲上', afterSheet.vis === true, JSON.stringify(afterSheet));
    await clickAt(`document.querySelector('.cx-knock-later')`);
    await sleep(400);

    console.log('\n[8] 三种情况都不敲');
    /* ① 候选都收回（只留当前这位开着） */
    await ev(`(function(){
      localStorage.removeItem('xz-knock');
      XZ.watchSet({ knock:{ on:true, pct:100, coolMin:1, daily:5 } });
      XZ.contacts().forEach(function(c){ if(c.id!==XZ.contactId()) XZ.watchOnSet(c.id, false); });
    })()`);
    await sleep(300);
    ok('候选都收回了就不敲', (await ev(`XZ.Knock.tryNow()`)) === false);
    ok('候选人名册为空', (await ev(`XZ.Knock.probe().candidates.length`)) === 0);
    /* ② 群聊里不敲（先把候选放回来） */
    await ev(`(function(){
      localStorage.removeItem('xz-knock');
      XZ.contacts().forEach(function(c){ if(c.kind!=='group') XZ.watchOnSet(c.id, true); });
      XZ.switchContact(${JSON.stringify(seed.g)});
    })()`);
    await sleep(500);
    ok('群聊里不敲', (await ev(`XZ.Knock.tryNow()`)) === false);
    /* ③ 监视总开关关着 */
    await ev(`(function(){ localStorage.removeItem('xz-knock'); XZ.switchContact(${JSON.stringify(seed.cur)}); XZ.watchSet({ on:false, knock:{ on:true, pct:100, coolMin:1, daily:5 } }); })()`);
    await sleep(500);
    ok('监视总开关关着就不敲', (await ev(`XZ.Knock.tryNow()`)) === false);
    await ev(`(function(){ XZ.watchSet({ on:true, knock:{ on:true, pct:15, coolMin:8, daily:4 } }); localStorage.removeItem('xz-knock'); })()`);
    await sleep(300);

    if (process.env.XZ_SHOT) {
      try {
        await ev(`XZ.push('me','今天有点累。'); XZ.push('ta','那就早点休息。'); XZ.touch();`);
        await sleep(300);
        await ev(`XZ.Knock._showFor(${JSON.stringify(seed.b)})`);
        await sleep(600);
        const dir = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir, { recursive: true });
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'knock.png'), Buffer.from(shot.result.data, 'base64'));
        await ev(`document.documentElement.setAttribute('data-theme','night')`);
        await sleep(380);
        const shot2 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'knock_night.png'), Buffer.from(shot2.result.data, 'base64'));
        await ev(`document.documentElement.removeAttribute('data-theme')`);
      } catch (e) { console.log('  截图失败：' + e.message); }
    }

    console.log('\n[9] 离开聊天页收干净、回来重新挂上');
    await ev(`XZ.go('cards')`);
    await sleep(900);
    ok('离开后层没了', (await ev(`!document.querySelector('.cx-knock')`)) === true);
    await ev(`XZ.go('chuanxun')`);
    await sleep(900);
    ok('回聊天页重新挂上', (await ev(`!!document.querySelector('.cx-knock')`)) === true);

    console.log('\n[10] 零异常');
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
