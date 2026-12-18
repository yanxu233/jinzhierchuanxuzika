/* ===========================================================
   _smoke_relax_games.cjs — 解压小游戏升级：胜负 1 分钟 / 3 回合雪仗 / 10 球挑战 / 挑战书 / 主页角标
   2026-12-16 用户口径：
     · 打雪仗：3 回合计分、TA 准头性格参数、结束带胜负聊天消息、连胜雪地专属痕迹；
     · 揉纸团投篮：10 球挑战（TA 会捣乱/帮扶纸篓），成绩落联系人主页小角标；
     · 吹泡泡、接纸飞机各有本机最高分和 TA 的挑战书（「他昨天破了 14 个」）。
   跑法：node tools/_smoke_relax_games.cjs（自起 8977，CDP，需 Chrome）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8977;
const ROOT = path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-relaxgames-' + Date.now());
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
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const core = read('js/core.js'), tg = read('js/together.js'), paper = read('js/paper.js');
  const bub = read('js/bubbles.js'), app = read('js/app.js'), vp = read('js/view-profile.js');
  const css = read('css/muse-views.css');
  ok('core：小游戏本机榜与 TA 挑战书 helper', /XZ\.toyBest = function/.test(core) && /XZ\.toyChallenge = function/.test(core) && /XZ\.toyBasketSet = function/.test(core));
  ok('core：打雪仗准头默认 55 且进按人标量键', /taAim:\s*55/.test(core) && /'taAim'/.test(core));
  ok('together：3 回合计分 / 准头 / 挡圈 / 连胜留痕', /FIGHT_ROUNDS = 3/.test(tg) && /function aimOf/.test(tg) && /function blockMark/.test(tg) && /sf-winmark/.test(tg) && /atmo-winwrap/.test(tg));
  ok('paper：10 球挑战 / TA 扶纸篓或捣乱 / 主页角标成绩', /BALL_TOTAL = 10/.test(paper) && /chooseTaAct/.test(paper) && /toyBasketSet/.test(paper) && /taActNext/.test(paper));
  ok('bubbles：1 分钟一局 / 本机最高与挑战书落账', /GAME_MS = 60000/.test(bub) && /toyBestSet\('bubbles'/.test(bub) && /toyChallenge\('bubbles'/.test(bub));
  ok('app：小册写挑战书、3 回合与准头；回复设置有准头行', /ca-chal/.test(app) && /3 回合计分/.test(app) && /id:\s*'taAim'/.test(app) && /stTaAim:\s*'taAim'/.test(app));
  ok('profile：主页小角标 pf-badge 与预览', /pfBasketBadge/.test(vp) && /pf-badge/.test(vp));
  ok('CSS：v452 新面板/角标/连胜痕迹样式', /v452/.test(css) && /\.pf-badge\{/.test(css) && /\.sf-winmark\{/.test(css) && /\.pt-hud-chal\{/.test(css) && /\.ca-chal/.test(css));
})();

(async () => {
  let server = null;
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws, PORT = 0;
  const errors = [];
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(PORT, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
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
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 3000)) { if (await ev('!!(' + expr + ')')) return true; await sleep(80); }
      return false;
    };
    const mousePressed = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    const mouseMoved = (x, y, down) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: down ? 'left' : 'none', buttons: down ? 1 : 0 });
    const mouseReleased = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    const click = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    };
    const rectOf = (sel) => ev(`(function(){ var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const tok = 'rg' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(450); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok', '.hello-x']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var hs=document.querySelectorAll('.hello,.hello-ov,.hello-note,.confirm'); for(var i=0;i<hs.length;i++) hs[i].remove(); var b=document.getElementById('boot'); if(b) b.remove(); })()`);
    await sleep(250);

    console.log('\n[1] 设置与数据：准头 / 本机榜 / 挑战书');
    const c0 = await ev(`(function(){
      var cid = XZ.contactId();
      var ch = XZ.toyChallenge('bubbles', cid);
      var ch2 = XZ.toyChallenge('planes', cid);
      XZ.Together.setAim(cid, 84);
      return { cid: cid, ch: ch, ch2: ch2, aim0: XZ.Together.aimOf(cid), stored: XZ.settingsOf(cid).taAim, best0: XZ.toyBest('bubbles', cid) };
    })()`);
    ok('TA 挑战书首次生成带日期（昨天/今天）且含「破了 N 个」', /(昨天|今天).*破了 \d+ 个/.test(c0.ch) && /(昨天|今天).*破了 \d+ 个/.test(c0.ch2), c0);
    ok('TA 准头性格参数落账（setAim 84 → 按人读取）', c0.aim0 === 84 && c0.stored === 84, c0);
    ok('新档本机最高从 0 起', c0.best0 === 0, c0.best0);

    console.log('\n[2] 小册与回复设置');
    await ev(`XZ.openCalmSheet()`); await sleep(400);
    const sheet = await ev(`(function(){
      var b=document.querySelector('.calm-sheet');
      if(!b) return {none:true};
      var bub=b.querySelector('[data-toy="bubbles"]'), pap=b.querySelector('[data-toy="paper"]'), f=b.querySelector('[data-calm-act="fight"]');
      return {
        bubChal:(bub && bub.querySelector('.ca-chal') || {}).textContent || '',
        papChal:(pap && pap.querySelector('.ca-chal') || {}).textContent || '',
        bubSub:(bub && bub.querySelector('small') || {}).textContent || '',
        papSub:(pap && pap.querySelector('small') || {}).textContent || '',
        fightSub:(f && f.querySelector('small') || {}).textContent || ''
      };
    })()`);
    ok('小册吹泡泡/纸飞机各有挑战书（破了 N 个）', /破了 \d+ 个/.test(sheet.bubChal) && /破了 \d+ 个/.test(sheet.papChal), sheet);
    ok('小册写 1 分钟一局 / 本机最高', /1 分钟一局/.test(sheet.bubSub) && /本机最高/.test(sheet.bubSub) && /10 球挑战/.test(sheet.papSub) && /本机最高/.test(sheet.papSub), sheet);
    ok('打雪仗那行写 3 回合计分与 TA 准头', /3 回合计分/.test(sheet.fightSub) && /准头 84/.test(sheet.fightSub), sheet.fightSub);
    await ev(`XZ.closeSheet()`);
    await ev(`XZ.openTaPanel()`); await sleep(500);
    const aimUI = await ev(`(function(){
      var g=document.querySelector('#pcGroups [data-tg="3"]'); if(g) g.click();
      var row=document.querySelector('.ta-row[data-ta="taAim"]');
      if(!row) return {row:false};
      var k=row.querySelector('.ta-k'); if(k) k.click();
      var inp=document.querySelector('#stTaAim');
      var before=inp && inp.value;
      if(inp){ inp.value='30'; inp.dispatchEvent(new Event('change',{bubbles:true})); }
      return { row:true, ks:(row.querySelector('.ta-k b')||{}).textContent||'', before:before, sum:(row.querySelector('.ta-sum')||{}).textContent||'',
        stored:XZ.settingsOf(XZ.contactId()).taAim, api:XZ.Together.aimOf(XZ.contactId()) };
    })()`);
    ok('回复设置「小玩意」里有打雪仗准头行，改数字真落账', aimUI.row && /准头/.test(aimUI.ks) && aimUI.stored === 30 && aimUI.api === 30 && /30 \/ 100/.test(aimUI.sum), aimUI);
    await ev(`XZ.closeSheet()`); await sleep(200);

    console.log('\n[3] 打雪仗：3 回合 / 挡圈 / 准头 / 胜负 / 连胜痕迹');
    await ev(`(function(){ var cid=XZ.contactId(); XZ.Together.reset(); XZ.Together.setAim(cid, 55); XZ.permSet('calm', true, cid); XZ.season.setWeather('snow'); return 1; })()`);
    await sleep(800);
    await ev(`XZ.Together.startFight(XZ.contactId())`); await sleep(450);
    const f0 = await ev(`(function(){ var f=XZ.Together.fight(); var l=document.querySelector('.cx-sf');
      return { ok:f.on, round:f.round, aim:f.aim, roundTxt:(document.querySelector('.sf-round-n')||{}).textContent,
        hud:document.querySelector('.sf-hud').textContent.replace(/\\s+/g,' ').trim(), hasHint:/点圈挡下/.test(document.querySelector('.sf-hd').textContent) }; })()`);
    ok('开局是第 1/3 回、带准头参数、HUD 写 3 回与点圈挡下', f0.ok && f0.round === 1 && f0.aim === 55 && f0.roundTxt === '1' && /3 回/.test(f0.hud) && f0.hasHint, f0);
    const gotMark = await until(`document.querySelector('.sf-mark')`, 5200);
    const markRect = await ev(`(function(){ var m=document.querySelector('.sf-mark'); if(!m) return null; var r=m.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    const beforeBlock = await ev(`(function(){ var f=XZ.Together.fight(); return {theirs:f.theirs,blocks:f.blocks}; })()`);
    if (markRect) await click(markRect.x, markRect.y);
    await sleep(300);
    const afterBlock = await ev(`(function(){ var f=XZ.Together.fight(); return {theirs:f.theirs,blocks:f.blocks,mark:!!document.querySelector('.sf-mark')}; })()`);
    ok('真点落点圈挡下：挡球 +1、TA 不进分、圈收走', gotMark && !!markRect && afterBlock.blocks === beforeBlock.blocks + 1 && afterBlock.theirs === beforeBlock.theirs && afterBlock.mark === false, { gotMark, markRect, beforeBlock, afterBlock });
    const hit0 = await ev(`(function(){ var f=XZ.Together.fight(); XZ.Together.fightThrow(f.taX, f.taY); return {mine:f.mine}; })()`);
    await sleep(430);
    const hit1 = await ev(`(function(){ var f=XZ.Together.fight(); return {mine:f.mine, roundMine:f.roundMine}; })()`);
    ok('朝他扔打中：你 +1（同时记本回）', hit1.mine === hit0.mine + 1 && hit1.roundMine >= 1, { hit0, hit1 });
    const r2ok = await until(`XZ.Together.fight().round === 2`, 21500);
    const r2 = await ev(`(function(){ var f=XZ.Together.fight(); return { round:f.round, rounds:f.rounds, pop:(document.querySelector('.sf-roundpop')||{}).textContent||'', roundTxt:(document.querySelector('.sf-round-n')||{}).textContent }; })()`);
    ok('20 秒到点进第 2 回：上一回比分记进 rounds 并给了回合横幅', r2ok && r2.round === 2 && r2.rounds.length === 1 && /第 1 回/.test(r2.pop) && r2.roundTxt === '2', r2);
    /* 静默收掉上面那场（20 秒里被 TA 糊过几脸，不拿来算胜负）；另开两场干净胜利验连胜痕迹 */
    await ev(`XZ.Together.endFight('left')`); await sleep(220);
    async function winOnce() {
      await ev(`XZ.Together.startFight(XZ.contactId())`); await sleep(280);
      for (let i = 0; i < 4; i++) {
        await ev(`(function(){ var f=XZ.Together.fight(); if(f.on) XZ.Together.fightThrow(f.taX, f.taY); return 1; })()`);
        await sleep(330);
      }
      await ev(`XZ.Together.endFight('time')`); await sleep(400);
      return await ev(`(function(){
        var cid=XZ.contactId(); var ms=XZ.chat().msgs; var sys='', last='';
        for (var i=ms.length-1;i>=0;i--){ if(!sys && ms[i].from==='system' && /雪仗 /.test(ms[i].text||'')) sys=ms[i].text; if(!last && ms[i].from==='ta') last=ms[i].text||''; }
        var wrap=document.querySelector('.atmo-winwrap');
        return { streak:XZ.Together.streak(cid).streak, sys:sys, last:last,
          marks:wrap?wrap.querySelectorAll('.atmo-winmark').length:0, wrap:!!wrap };
      })()`);
    }
    const win1 = await winOnce();
    ok('第一场胜利：系统行带比分/胜负/回合，TA 那句也带胜负', /雪仗 [1-9]\d* : \d+ · 你赢了/.test(win1.sys) && /（回 /.test(win1.sys) && /输|赢|雪仗|不打了|准/.test(win1.last) && win1.streak === 1, win1);
    const win2 = await winOnce();
    ok('连胜 2 场：雪地图层留下专属痕迹（atmo-winwrap + 2 枚）并写进聊天系统行', win2.streak === 2 && win2.wrap && win2.marks >= 2 && /连胜 2 场/.test(win2.sys) && /专属痕迹/.test(win2.sys), win2);
    await ev(`XZ.Together.startFight(XZ.contactId())`); await sleep(420);
    const streakFight = await ev(`(function(){ var w=document.querySelector('.sf-streak'); return { n:w?w.querySelectorAll('.sf-winmark').length:0, lab:w?(w.querySelector('.sf-streaklab')||{}).textContent||'':'' }; })()`);
    ok('下一场雪仗雪地上也画着连胜专属痕迹与标签', streakFight.n >= 2 && /连胜 2/.test(streakFight.lab), streakFight);
    await ev(`XZ.Together.leave(true)`); await sleep(250);

    console.log('\n[4] 揉纸团 · 10 球挑战与 TA 干扰/帮忙');
    await ev(`XZ.PaperToy.start()`); await sleep(400);
    const p0 = await ev(`(function(){ var h=document.querySelector('.pt-hud'); return {vis:!h.hidden, chal:(document.querySelector('.pt-hud-chal')||{}).textContent||'', left:(document.querySelector('.pt-hud-left')||{}).textContent||'', t:(document.querySelector('.pt-hud-t')||{}).textContent||''}; })()`);
    ok('10 球挑战开局：计分条写 10 球/10、计时 60 秒', p0.vis && /10 球/.test(p0.chal) && p0.left === '10' && /^(5[89]|60)\.\d+s$/.test(p0.t), p0);
    async function throwBallFromSheet() {
      const pr = await rectOf('.pt-paper');
      if (!pr) return false;
      await mouseMoved(pr.x, pr.y, false);
      await mousePressed(pr.x, pr.y);
      const zig = [[32, -18], [58, 12], [22, 42], [-26, 16], [-52, -20], [-22, -46], [26, -40], [56, -10], [30, 26], [-20, 36], [-46, 6], [-10, -30], [34, -16], [52, 18]];
      for (const [dx, dy] of zig) { await mouseMoved(pr.x + dx, pr.y + dy, true); await sleep(30); }
      await mouseReleased(pr.x + 34, pr.y - 16);
      await sleep(320);
      const br = await rectOf('.pt-paper');
      if (!br) return false;
      await mouseMoved(br.x, br.y, false);
      await mousePressed(br.x, br.y);
      await mouseMoved(br.x, br.y - 150, true);
      await sleep(60);
      await mouseReleased(br.x, br.y - 150);
      await sleep(1100);
      return true;
    }
    await ev(`XZ.PaperToy.taActNext('help')`);
    const t1 = await throwBallFromSheet();
    const a1 = await ev(`(function(){ var b=document.querySelector('.pt-basket'); return { attempts:XZ.PaperToy.attempts(), act:XZ.PaperToy.lastTaAct(), help:b.classList.contains('is-help'), score:XZ.PaperToy.score(), left:(document.querySelector('.pt-hud-left')||{}).textContent||'' }; })()`);
    ok('第一球 TA 来帮扶纸篓：attempts=1、is-help、剩 9 球', t1 && a1.attempts === 1 && a1.act === 'help' && a1.help === true && a1.left === '9', a1);
    await sleep(500);
    await ev(`XZ.PaperToy.taActNext('mess')`);
    const t2 = await throwBallFromSheet();
    const a2 = await ev(`(function(){ var b=document.querySelector('.pt-basket'); return { attempts:XZ.PaperToy.attempts(), act:XZ.PaperToy.lastTaAct(), mess:b.classList.contains('is-mess'), score:XZ.PaperToy.score() }; })()`);
    ok('第二球 TA 来捣乱：attempts=2、is-mess', t2 && a2.attempts === 2 && a2.act === 'mess' && a2.mess === true, a2);
    await ev(`XZ.PaperToy.stop()`); await sleep(260);
    const pb = await ev(`(function(){
      var cid=XZ.contactId(); var rec=XZ.toyBasketOf(cid);
      return { rec:rec, raw:localStorage.getItem('xz-toy-basket:'+cid), planeBest:XZ.PaperToy.planeBest(cid), chal:XZ.PaperToy.challenge('planes', cid) };
    })()`);
    ok('10 球挑战成绩落本机；纸飞机挑战书也在', !!pb.rec && pb.rec.attempts >= 2 && pb.rec.made >= 1 && !!pb.raw && /(昨天|今天).*破了 \d+ 个/.test(pb.chal), pb);

    console.log('\n[5] 吹泡泡本机最高分与挑战书');
    await ev(`(function(){ XZ.Bubbles.start(); XZ.Bubbles.spawn(1); return 1; })()`); await sleep(360);
    const b0 = await ev(`(function(){ var h=document.querySelector('.cx-bub-hud'); return {vis:!h.hidden, t:(document.querySelector('.cx-bub-hud-t')||{}).textContent||''}; })()`);
    ok('吹泡泡 1 分钟一局', b0.vis && /^(5[89]|60)\.\d+s$/.test(b0.t), b0);
    await ev(`(function(){ var b=document.querySelector('.cx-bub'); if(b) b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:1,clientY:1,pointerId:8,isPrimary:true})); return 1; })()`);
    await sleep(220);
    const bs = await ev(`XZ.Bubbles.score()`);
    await ev(`XZ.Bubbles.stop()`); await sleep(240);
    const b1 = await ev(`(function(){ var cid=XZ.contactId(); return { scoreBest:XZ.toyBest('bubbles', cid), legacy:localStorage.getItem('xz-bub-best'), apiBest:XZ.Bubbles.best(), chal:XZ.Bubbles.challenge(cid) }; })()`);
    ok('吹泡泡戳破记分并落本机最高分（按人 + 旧键兼容）', bs >= 1 && b1.scoreBest >= 1 && Number(b1.legacy) >= 1 && b1.apiBest >= 1, { bs, b1 });
    ok('吹泡泡挑战书是本机 TA 成绩（昨天/今天破了 N 个）', /(昨天|今天).*破了 \d+ 个/.test(b1.chal), b1.chal);

    console.log('\n[6] 联系人主页角标');
    await ev(`(function(){ location.hash = '#/profile?cid=' + encodeURIComponent(XZ.contactId()); return 1; })()`);
    await sleep(700);
    const prof = await ev(`(function(){ var b=document.querySelector('#pfBadge'); var pg=document.querySelector('.pfpage'); var cid=XZ.contactId(); var rec=XZ.toyBasketOf(cid);
      return { page:!!pg, has:!!b, hidden:b?b.hidden:true, text:b?b.textContent:'',
        badgeFn:typeof XZ.pfBasketBadge==='function' ? XZ.pfBasketBadge(cid) : '',
        preview:(XZ.pfPreviewHTML && XZ.pfPreviewHTML(cid) || '').indexOf('pf-badge') >= 0, rec:rec }; })()`);
    ok('联系人主页显示 10 球挑战小角标（投篮 made/attempts），预览也带', prof.page && prof.has && prof.hidden === false && /^投篮 \d+\/\d+$/.test(prof.text) && prof.badgeFn === prof.text && prof.preview, prof);
    await ev(`location.hash = '#/home'`); await sleep(400);

    console.log('\n=== 零异常 ===');
    const realErr = errors.filter(e => !/favicon|ResizeObserver|Script error\.?$/i.test(e));
    ok('控制台无未捕获异常', realErr.length === 0, realErr.slice(0, 5));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('SMOKE CRASH:', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
