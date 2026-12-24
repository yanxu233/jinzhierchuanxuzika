/* ===========================================================
   _smoke_game_diff.cjs — 打雪仗 / 吹泡泡难度设置（2026-12-23）
   用户：「打雪仗和吹泡泡功能都无法设置难度。那完全是我在碾压」。
   量四件事：
     ① 静态：core 出厂 fightDiff/bubDiff=normal 进按人标量键；两模块四档表＋HUD 难度钮；
        app 回复设置两行四档分段、小册两行分段；CSS v493。
     ② 打雪仗：四档参数单调（简单→地狱越来越难）、按人落账、准头偏移（普通原样）；
        开局带难度、HUD 按钮点一下循环切换、难档会躲雪球、普通档照旧打中。
     ③ 吹泡泡：四档参数单调（TA 戳得更勤/泡泡更密更快）、按人落账；开局 HUD 按钮循环切换。
     ④ 界面：回复设置两行分段可切；一起解压小册两行分段可切并更新副标；320 窄屏不横溢。
   用法：node tools/_smoke_game_diff.cjs（XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const ROOT_DIR = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gamediff-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}
process.on('exit', () => {
  for (let i = 0; i < 6; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
  }
});

/* ---------- 静态 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const read = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
  const srcRead = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const core = srcRead('js/core.js'), tg = srcRead('js/together.js'), bub = srcRead('js/bubbles.js');
  const app = srcRead('js/app.js'), css = srcRead('css/muse-views.css');
  ok('core：出场难度 fightDiff/bubDiff=normal 且进标量键',
    /fightDiff:\s*'normal'/.test(core) && /bubDiff:\s*'normal'/.test(core) &&
    /'fightDiff',\s*'bubDiff'/.test(core));
  ok('together：四档表＋diffOf/setDiff/cycleDiff＋HUD 难度钮',
    /FIGHT_DIFFS\s*=\s*\{/.test(tg) && /function diffOf\(/.test(tg) && /function setDiff\(/.test(tg) &&
    /function cycleDiff\(/.test(tg) && /data-sf="diff"/.test(tg) && /taDodge/.test(tg));
  ok('bubbles：四档表＋diffOf/setDiff/cycleDiff＋HUD 难度钮',
    /BUB_DIFFS\s*=\s*\{/.test(bub) && /function diffOf\(/.test(bub) && /function setDiff\(/.test(bub) &&
    /function cycleDiff\(/.test(bub) && /data-bub="diff"/.test(bub) && /cx-bub-diff/.test(bub));
  ok('app：回复设置两行四档分段＋小册难度分段',
    /id:\s*'fightDiff',\s*name:\s*'打雪仗难度'/.test(app) && /id:\s*'bubDiff',\s*name:\s*'吹泡泡难度'/.test(app) &&
    /data-diff-seg="bubbles"/.test(app) && /data-diff-seg="fight"/.test(app) &&
    /fightSub\(\)/.test(app));
  ok('CSS v493：难度钮与小册分段样式都在',
    /v493 · 小游戏难度/.test(css) && /\.sf-diff\{/.test(css) && /\.cx-bub-diff\{/.test(css) &&
    /\.calm-diffbox\{/.test(css) && /\.calm-diffrow\{/.test(css));
})();

(async () => {
  let srv = null;
  srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(ROOT_DIR, p);
    if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', BASE + '#/home'], { stdio: 'ignore' });
  let ws, errors = [];
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let page = null;
    for (let i = 0; i < 60 && !page; i++) {
      try { const list = await getJSON('/json/list'); page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {}
      if (!page) await sleep(250);
    }
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params = {}) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails) + ' ← ' + String(expr).slice(0, 180));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const click = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    };
    const clickSel = async (sel) => {
      const r = await ev(`(function(){ var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
      if (!r) throw new Error('点不到：' + sel);
      await click(r.x, r.y);
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ === 'object' && !!XZ.Together && !!XZ.Bubbles && !!document.querySelector('#chatList')`)) break;
      await sleep(150);
    }
    await sleep(450);
    await ev(`(function(){ try{ XZ.closeSheet && XZ.closeSheet(); }catch(e){} var hs=document.querySelectorAll('.hello,.hello-ov,.hello-note,.confirm'); for(var i=0;i<hs.length;i++) hs[i].remove(); var b=document.getElementById('boot'); if(b) b.remove(); return 1; })()`);
    await sleep(250);

    console.log('\n[1] 默认值与四档参数');
    const r0 = await ev(`(function(){
      var cid = XZ.contactId();
      return {
        cid: cid,
        fdef: XZ.Together.diffOf(cid), bdef: XZ.Bubbles.diffOf(cid),
        fnames: XZ.Together.diffs.map(function(d){ return d.name; }).join('|'),
        bnames: XZ.Bubbles.diffs.map(function(d){ return d.name; }).join('|'),
        fd: ['easy','normal','hard','hell'].map(function(k){ XZ.Together.setDiff(cid,k); return XZ.Together.diffCfg(cid); }),
        bd: ['easy','normal','hard','hell'].map(function(k){ XZ.Bubbles.setDiff(cid,k); return XZ.Bubbles.diffCfg(cid); })
      };
    })()`);
    ok('出厂都是普通，四档顺序 简单/普通/困难/地狱', r0.fdef === 'normal' && r0.bdef === 'normal' &&
      r0.fnames === '简单|普通|困难|地狱' && r0.bnames === '简单|普通|困难|地狱', { f: r0.fdef, b: r0.bdef, fn: r0.fnames, bn: r0.bnames });
    const fds = r0.fd || [], bds = r0.bd || [];
    ok('打雪仗四档单调：越难扔得越勤、飞得越快、圈越大、挪得越快、还会躲',
      fds.length === 4 && fds[0].gapMin > fds[1].gapMin && fds[1].gapMin > fds[2].gapMin && fds[2].gapMin > fds[3].gapMin &&
      fds[0].ballDur > fds[1].ballDur && fds[1].ballDur > fds[2].ballDur && fds[2].ballDur > fds[3].ballDur &&
      fds[0].hitR < fds[1].hitR && fds[1].hitR < fds[2].hitR && fds[2].hitR < fds[3].hitR &&
      fds[0].dodge === 0 && fds[2].dodge > 0 && fds[3].dodge > fds[2].dodge, fds.map(function(c){ return [c.key, c.gapMin, c.ballDur, c.hitR, c.dodge]; }));
    ok('吹泡泡四档单调：越难 TA 戳得越勤、泡泡越密、升得越快',
      bds.length === 4 && bds[0].taMin > bds[1].taMin && bds[1].taMin > bds[2].taMin && bds[2].taMin > bds[3].taMin &&
      bds[0].spawnMul > bds[1].spawnMul && bds[1].spawnMul > bds[2].spawnMul && bds[2].spawnMul > bds[3].spawnMul &&
      bds[0].durMul > bds[1].durMul && bds[1].durMul > bds[2].durMul && bds[2].durMul > bds[3].durMul, bds.map(function(c){ return [c.key, c.taMin, c.spawnMul, c.durMul]; }));

    console.log('\n[2] 按人落账与 API');
    const r1 = await ev(`(function(){
      var cid = XZ.contactId();
      var out = [];
      ['easy','normal','hard','hell'].forEach(function(v){
        var fv = XZ.Together.setDiff(cid, v);
        var bv = XZ.Bubbles.setDiff(cid, v);
        var so = XZ.settingsOf(cid);
        out.push({ v: v, f: fv, b: bv, sf: so.fightDiff, sb: so.bubDiff, fa: XZ.Together.diffOf(cid), ba: XZ.Bubbles.diffOf(cid) });
      });
      return out;
    })()`);
    ok('四档都能写进按人设置并由模块读回', r1.length === 4 && r1.every(function(x){ return x.f === x.v && x.b === x.v && x.sf === x.v && x.sb === x.v && x.fa === x.v && x.ba === x.v; }), r1);
    await ev(`(function(){ var cid=XZ.contactId(); XZ.Together.setDiff(cid,'normal'); XZ.Bubbles.setDiff(cid,'normal'); XZ.Together.setAim(cid,55); return 1; })()`);

    console.log('\n[3] 打雪仗：开局带难度、HUD 切换、难档会躲');
    await ev(`(function(){ var cid=XZ.Together && XZ.contactId(); XZ.Together.reset(); XZ.permSet('calm', true, cid); XZ.season.setWeather('snow'); XZ.Together.setAim(cid, 55); XZ.Together.setDiff(cid, 'hard'); return 1; })()`);
    await sleep(700);
    const f0 = await ev(`(function(){
      var r = XZ.Together.startFight(XZ.contactId()); var f = XZ.Together.fight();
      var b = document.querySelector('.sf-diff');
      return { ok: r && r.ok, diff: f.diff, aim: f.aim, label: b ? b.textContent : '', hud: (document.querySelector('.sf-hd')||{}).textContent || '' };
    })()`);
    ok('困难档开局：diff=hard、准头 55+30=85、页头写「难度 · 困难」', f0.ok === true && f0.diff === 'hard' && f0.aim === 85 && /困难/.test(f0.label) && f0.aim === 85, f0);
    await clickSel('.sf-diff');
    await sleep(180);
    const f1 = await ev(`(function(){
      var f = XZ.Together.fight(); var b = document.querySelector('.sf-diff');
      return { diff: f.diff, aim: f.aim, label: b ? b.textContent : '', stored: XZ.settingsOf(XZ.contactId()).fightDiff };
    })()`);
    ok('点页头难度钮：困难 → 地狱、准头 100、落账', f1.diff === 'hell' && f1.aim === 100 && /地狱/.test(f1.label) && f1.stored === 'hell', f1);
    await clickSel('.sf-diff');
    await sleep(180);
    const f2 = await ev(`(function(){ var f = XZ.Together.fight(); var b = document.querySelector('.sf-diff'); return { diff: f.diff, aim: f.aim, label: b ? b.textContent : '', stored: XZ.settingsOf(XZ.contactId()).fightDiff }; })()`);
    ok('再点一下：地狱 → 简单（循环回去）、准头 20', f2.diff === 'easy' && f2.aim === 20 && /简单/.test(f2.label) && f2.stored === 'easy', f2);
    /* 简单档不会躲：朝他扔必中 */
    const h0 = await ev(`(function(){ var f=XZ.Together.fight(); var keep=Math.random; Math.random=function(){ return .01; }; try { XZ.Together.fightThrow(f.taX, f.taY); } finally { setTimeout(function(){ Math.random=keep; }, 360); } return { mine:f.mine }; })()`);
    await sleep(430);
    const h1 = await ev(`XZ.Together.fight().mine`);
    ok('简单档朝他扔：打中 +1', h1 === h0.mine + 1, { before: h0.mine, after: h1 });
    /* 地狱档会躲：Math.random 压成 0 必定触发躲闪，这一下不记分且他挪了位置 */
    await ev(`XZ.Together.setDiff(XZ.contactId(), 'hell')`);
    await sleep(120);
    const d0 = await ev(`(function(){
      var f = XZ.Together.fight();
      var keep = Math.random; Math.random = function(){ return .001; };
      try { XZ.Together.fightThrow(f.taX, f.taY); } finally { setTimeout(function(){ Math.random = keep; }, 380); }
      return { mine: f.mine, x: f.taX, y: f.taY };
    })()`);
    await sleep(460);
    const d1 = await ev(`(function(){ var f=XZ.Together.fight(); return { mine:f.mine, x:f.taX, y:f.taY }; })()`);
    ok('地狱档会躲雪球：这一下不记分、他换到别处去了',
      d1.mine === d0.mine && Math.hypot(d1.x - d0.x, d1.y - d0.y) > 60, { before: d0, after: d1 });
    await ev(`XZ.Together.endFight('left')`);
    await sleep(200);

    console.log('\n[4] 吹泡泡：开局带难度、HUD 切换');
    await ev(`(function(){ var cid=XZ.contactId(); XZ.Bubbles.setDiff(cid,'hard'); XZ.Bubbles.start(); return 1; })()`);
    await sleep(300);
    const b0 = await ev(`(function(){
      var db = document.querySelector('.cx-bub-diff');
      return { playing: XZ.Bubbles.playing(), diff: XZ.settingsOf(XZ.contactId()).bubDiff, label: db ? db.textContent : '', hud: (document.querySelector('.cx-bub-hud')||{}).textContent || '' };
    })()`);
    ok('困难档开局：HUD 写「难度·困难」', b0.playing === true && b0.diff === 'hard' && /困难/.test(b0.label), b0);
    await clickSel('.cx-bub-diff');
    await sleep(180);
    const b1 = await ev(`(function(){ var db=document.querySelector('.cx-bub-diff'); return { playing:XZ.Bubbles.playing(), diff:XZ.settingsOf(XZ.contactId()).bubDiff, label:db?db.textContent:'' }; })()`);
    ok('点 HUD 难度钮：困难 → 地狱、局照常开着', b1.playing === true && b1.diff === 'hell' && /地狱/.test(b1.label), b1);
    await ev(`XZ.Bubbles.stop()`);
    await sleep(200);

    console.log('\n[5] 回复设置：两行四档分段');
    await ev(`(function(){ var cid=XZ.contactId(); XZ.Together.setDiff(cid,'normal'); XZ.Bubbles.setDiff(cid,'normal'); XZ.openTaPanel(); return 1; })()`);
    await sleep(550);
    const s0 = await ev(`(function(){
      var g = document.querySelector('#pcGroups [data-tg="3"]'); if (g) g.click();
      var fr = document.querySelector('.ta-row[data-ta="fightDiff"]'), br = document.querySelector('.ta-row[data-ta="bubDiff"]');
      function info(row){ if(!row) return null; var seg=row.querySelector('.ta-seg'); return { name:(row.querySelector('.ta-k b')||{}).textContent||'', btns:seg?seg.querySelectorAll('button').length:0, txt:row.textContent.replace(/\\s+/g,' ').trim() }; }
      return { fr:info(fr), br:info(br) };
    })()`);
    ok('回复设置 → 小玩意：打雪仗难度 / 吹泡泡难度两行都有四档按钮',
      s0.fr && s0.fr.btns === 4 && /打雪仗难度/.test(s0.fr.txt) && s0.br && s0.br.btns === 4 && /吹泡泡难度/.test(s0.br.txt), s0);
    const s1 = await ev(`(function(){
      var fr = document.querySelector('.ta-row[data-ta="fightDiff"]');
      var b = fr && fr.querySelector('.ta-seg button[data-v="hard"]'); if(b) b.click();
      var br = document.querySelector('.ta-row[data-ta="bubDiff"]');
      var b2 = br && br.querySelector('.ta-seg button[data-v="easy"]'); if(b2) b2.click();
      return { fight: XZ.settingsOf(XZ.contactId()).fightDiff, bub: XZ.settingsOf(XZ.contactId()).bubDiff,
        fsum: (document.querySelector('.ta-row[data-ta="fightDiff"] .ta-sum')||{}).textContent||'',
        bsum: (document.querySelector('.ta-row[data-ta="bubDiff"] .ta-sum')||{}).textContent||'' };
    })()`);
    ok('点分段真的改难度并刷新摘要', s1.fight === 'hard' && s1.bub === 'easy' && /困难/.test(s1.fsum) && /简单/.test(s1.bsum), s1);
    await ev(`XZ.closeSheet(); 1`); await sleep(250);
    await ev(`(function(){ var cid=XZ.contactId(); XZ.Together.setDiff(cid,'normal'); XZ.Bubbles.setDiff(cid,'normal'); return 1; })()`);

    console.log('\n[6] 一起解压小册：难度分段与副标');
    await ev(`XZ.openCalmSheet()`); await sleep(450);
    const k0 = await ev(`(function(){
      var bs = document.querySelector('[data-diff-seg="bubbles"]'), fs = document.querySelector('[data-diff-seg="fight"]');
      function cnt(s){ return s ? s.querySelectorAll('button').length : 0; }
      return { b: cnt(bs), f: cnt(fs), bsub: (document.querySelector('[data-toy="bubbles"] .ca-tx small')||{}).textContent||'',
        fsub: (document.querySelector('[data-calm-act="fight"] .ca-tx small')||{}).textContent||'' };
    })()`);
    ok('小册两行难度、每行四档；副标都写了难度', k0.b === 4 && k0.f === 4 && /难度 普通/.test(k0.bsub) && /难度 普通/.test(k0.fsub), k0);
    await ev(`(function(){
      var b = document.querySelector('[data-diff-seg="bubbles"] button[data-v="hard"]'); if(b) b.click();
      var f = document.querySelector('[data-diff-seg="fight"] button[data-v="hell"]'); if(f) f.click();
      return 1;
    })()`);
    await sleep(160);
    const k1 = await ev(`(function(){
      return { bub: XZ.settingsOf(XZ.contactId()).bubDiff, fight: XZ.settingsOf(XZ.contactId()).fightDiff,
        bsub: (document.querySelector('[data-toy="bubbles"] .ca-tx small')||{}).textContent||'',
        fsub: (document.querySelector('[data-calm-act="fight"] .ca-tx small')||{}).textContent||'',
        bon: !!document.querySelector('[data-diff-seg="bubbles"] button[data-v="hard"].on'),
        fon: !!document.querySelector('[data-diff-seg="fight"] button[data-v="hell"].on') };
    })()`);
    ok('小册点分段：按人落账、按钮选中、行副标当场改成 困难 / 地狱', k1.bub === 'hard' && k1.fight === 'hell' && k1.bon && k1.fon && /难度 困难/.test(k1.bsub) && /难度 地狱/.test(k1.fsub), k1);
    /* 320 窄屏：小册与两个 HUD 都不横溢 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
    await sleep(320);
    const w0 = await ev(`(function(){
      var sh = document.querySelector('.sheet') || document.querySelector('.sheet-bd') || document.querySelector('.calm-sheet');
      var db = document.querySelector('.calm-diffbox');
      return { doc: document.documentElement.scrollWidth, vw: window.innerWidth, box: db ? Math.round(db.getBoundingClientRect().right) : 0, sh: sh ? Math.round(sh.getBoundingClientRect().right) : 0 };
    })()`);
    ok('320 宽小册不横溢（难度框在视口内）', w0.doc <= 320 && w0.box <= 320 && (w0.sh <= 320 || w0.sh === 0), w0);
    await ev(`XZ.closeSheet(); 1`); await sleep(220);
    await ev(`(function(){ var cid=XZ.contactId(); XZ.Together.setDiff(cid,'normal'); XZ.Bubbles.setDiff(cid,'normal'); XZ.Together.reset(); XZ.permSet('calm',true,cid); XZ.season.setWeather('snow'); return 1; })()`);
    await sleep(600);
    const hw = await ev(`(function(){
      var f = XZ.Together.startFight(XZ.contactId()); var l = document.querySelector('.cx-sf');
      return { ok: f && f.ok, doc: document.documentElement.scrollWidth, vw: innerWidth,
        head: l ? Math.round(l.querySelector('.sf-head').getBoundingClientRect().right) : 0,
        diffR: l ? Math.round(l.querySelector('.sf-diff').getBoundingClientRect().right) : 0 };
    })()`);
    ok('320 宽雪仗页头/难度钮不横溢', hw.ok === true && hw.doc <= 320 && hw.head <= 320 && hw.diffR <= 320, hw);
    await ev(`XZ.Together.endFight('left')`); await sleep(180);
    await ev(`XZ.Bubbles.start()`); await sleep(300);
    const hb = await ev(`(function(){ var h=document.querySelector('.cx-bub-hud'); return { doc:document.documentElement.scrollWidth, vw:innerWidth, hud:h?Math.round(h.getBoundingClientRect().right):0, left:h?Math.round(h.getBoundingClientRect().left):0 }; })()`);
    ok('320 宽吹泡泡计分条（含难度钮）不横溢', hb.doc <= 320 && hb.hud <= 320 && hb.left >= 0, hb);
    await ev(`XZ.Bubbles.stop()`);
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await sleep(200);

    console.log('\n[7] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('运行期无未捕获异常', realErr.length === 0, realErr.join(' | ').slice(0, 260));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv && srv.close(); } catch (e) {}
  }
})();
