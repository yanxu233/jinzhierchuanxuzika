/* ===========================================================
   _smoke_group_contact_guard.cjs — 群聊不是联系人（2026-12-15）
   跑法：node tools/_smoke_group_contact_guard.cjs（自起随机端口 server）
   守：① 群聊里点顶栏头像＝群聊设置（「这个群」），绝不进 #/profile；
       ② 直接路由 #/profile?cid=<群 id> 退回聊天页，群没有联系人主页/每日留言；
       ③ 群里不投今日留言卡，XZ.openDailyMsg(群) 也不开面板；
       ④ 核心日程/状态 API 不给群建账、抽状态、写历史；
       ⑤ 状态/日程字卡库的「现在」在群里落到上一个单聊联系人；
       ⑥ 主页美化在群里落到上一个单聊联系人；聊天统计范围不含群聊；
       ⑦ 单聊反向对照照旧；零页面异常。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-grpg-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

function staticChecks() {
  const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const prof = read('js/view-profile.js');
  const chat = read('js/view-chuanxun.js');
  const app = read('js/app.js');
  const core = read('js/core.js');
  ok('S1 主页 mount 有群聊守卫（直接路由退回 #/home）',
    /mount:\s*function\s*\(root\)\s*\{[\s\S]{0,300}XZ\.isGroup\s*&&\s*XZ\.isGroup\(c0\.id\)[\s\S]{0,120}#\/home/.test(prof));
  ok('S2 openDailyMsg 入口直接挡群聊（toast，不开面板）',
    /XZ\.openDailyMsg\s*=\s*function[\s\S]{0,260}XZ\.isGroup\s*&&\s*XZ\.isGroup\(cid\)[\s\S]{0,160}return;/.test(prof));
  ok('S3 openProfileLook 群聊回落到 heroContactId（单聊联系人）',
    /XZ\.openProfileLook\s*=\s*function[\s\S]{0,500}isGroup\(cid\)[\s\S]{0,220}heroContactId/.test(prof));
  ok('S4 聊天顶栏头像：群聊只开群编辑器，标签写群聊设置',
    /function\s+openAvaTarget\s*\(\)[\s\S]{0,260}openGroupEditor[\s\S]{0,180}openProfile/.test(chat) &&
    /avaLabel\s*=\s*\(XZ\.isGroup && XZ\.isGroup\(\)\)\s*\?\s*'群聊设置'\s*:\s*'联系人主页'/.test(chat));
  ok('S5 聊天统计范围只认单聊（statsContacts 过滤 group；all 也走它）',
    /function statsContacts\(\)[\s\S]{0,160}kind\s*!==\s*'group'/.test(app) &&
    /statsContacts\(\)\.forEach/.test(app) && /statsContacts\(\)\.map/.test(app));
  ok('S6 core 状态：statusOf / rollStatus / statusLogOf 都挡群',
    /XZ\.statusOf\s*=\s*function[\s\S]{0,320}c\.kind === 'group'/.test(core) &&
    /XZ\.rollStatus\s*=\s*function[\s\S]{0,300}c\.kind === 'group'/.test(core) &&
    /XZ\.statusLogOf\s*=\s*function[\s\S]{0,220}isGroup[\s\S]{0,120}return \[\]/.test(core));
  ok('S7 core 日程：dlOf / dlMissing / dlGen / dlLogOf / dlRefresh / dlTick 都挡群',
    /XZ\.dlMissing\s*=\s*function[\s\S]{0,200}isGroup/.test(core) &&
    /XZ\.dlGen\s*=\s*function[\s\S]{0,200}isGroup/.test(core) &&
    /XZ\.dlOf\s*=\s*function[\s\S]{0,220}isGroup/.test(core) &&
    /XZ\.dlLogOf\s*=\s*function[\s\S]{0,220}isGroup/.test(core) &&
    /XZ\.dlRefresh\s*=\s*function[\s\S]{0,220}isGroup/.test(core) &&
    /Object\.keys\(d\)\.forEach\(function \(cid\) \{\s*\n\s*if \(XZ\.isGroup && XZ\.isGroup\(cid\)\) return;/.test(core));
  ok('S8 两张字卡库的「现在」在群里用 heroContactId，不把群名当这一位',
    (app.match(/var nowCid = \(XZ\.isGroup && XZ\.isGroup\(\)\)/g) || []).length >= 2);
  ok('S9 回复设置：ViewTa 深链与 openTaPanel 都挡群聊',
    /XZ\.ViewTa = \{[\s\S]{0,220}if \(XZ\.isGroup && XZ\.isGroup\(\)\) \{ location\.hash = '#\/home'; return; \}/.test(app) &&
    /XZ\.openTaPanel = function \(\) \{[\s\S]{0,320}isGroup\(XZ\.contactId\(\)\)[\s\S]{0,160}return;/.test(app));
  ok('S10 通话设置/通话设置与 MiniMax 面板/ MiniMax 面板都挡群',
    /Z\.openCallVoicePanel[\s\S]{0,400}isGroup\(\)[\s\S]{0,140}return;/.test(app) &&
    /function openPanel\(\) \{[\s\S]{0,420}if \(XZ\.isGroup && XZ\.isGroup\(\)\) \{[\s\S]{0,180}return;/.test(read('js/minimax.js')));
  ok('S11 通话设置按人范围只列单聊联系人（scope chips 过滤 group）',
    /\(XZ\.data\.contacts \|\| \[\]\)\.filter\(function \(x\) \{ return x && x\.id && x\.kind !== 'group'; \}\)\.map\(function \(x\) \{\s*\n\s*return '<button type="button" data-scope="/.test(app));
  ok('S12 聊天统计：通话/占卜/时光线都排除群聊',
    /function stCallsHTML\(scope\) \{[\s\S]{0,220}isGroup\(r\.cid\)/.test(app) &&
    /if \(scope === 'all'\) \{[\s\S]{0,260}isGroup\(k\)/.test(app) &&
    /XZ\.calls\(\)\.forEach\(function \(r\) \{[\s\S]{0,160}isGroup\(r\.cid\)/.test(app));
  ok('S13 占卜页 mount 挡群（toast 并退回聊天页，不建群占卜账）',
    /XZ\.ViewDivine = \{[\s\S]{0,280}isGroup\(\)[\s\S]{0,260}#\/home/.test(read('js/view-xinxun.js')));
  ok('S14 导出聊天列表：群聊带「群聊 ·」标记，卡头说「某一位 / 某个群」',
    /只导某一位 \/ 某个群的聊天/.test(app) && /c\.kind === 'group' \? '群聊 · ' : ''/.test(app));
}

(async () => {
  staticChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };
  let PORT = 0;
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p.replace(/^\/+/, ''));
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => { PORT = server.address().port; r(); }));
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 100 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40 && !list; i++) { try { list = await getJSON('/json/list'); } catch (e) { await sleep(200); } }
    const page = (list || []).find((t) => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push(String((d.exception && d.exception.description) || d.text || '').split('\n')[0]);
      }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'eval err') + ' :: ' + (d.exception && (d.exception.description || d.exception.value) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const mouseClick = async (sel) => {
      const r = await ev(`(function(){
        var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return null;
        var b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      })()`);
      if (!r) throw new Error('点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    };
    const until = async (expr, ms, step) => {
      const end = Date.now() + (ms || 7000);
      let v = false;
      while (Date.now() < end) {
        v = await ev(expr).catch(() => false);
        if (v) return v;
        await sleep(step || 180);
      }
      return v;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 100; i++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false)) break;
      await sleep(180);
    }
    await sleep(1300);
    for (let i = 0; i < 14; i++) {
      const st = await ev(`(function(){var o=document.querySelector('.hello-ok');if(o){o.click();return 'ok';}return document.querySelector('.hello')?'wait':'none';})()`);
      if (st === 'ok') break;
      await sleep(200);
    }
    await sleep(500);
    await ev(`document.querySelectorAll('.confirm,.night-ask').forEach(function(e){e.remove();}); 1`);
    /* view-profile.js 按需加载：先预取，后面才能直接调 XZ.openDailyMsg / openProfileLook。 */
    await ev(`Promise.resolve(XZ.preloadRoute ? XZ.preloadRoute('profile') : null).then(function(){return true;})`);
    await sleep(320);

    console.log('\n[1] 铺底：两位单聊 + 一个群，切到群里');
    const ids = await ev(`(function(){
      var c0 = XZ.contact('c0');
      c0.name = '阿甲';
      var c1 = XZ.addContact({ name: '小乙', gender: 'she' });
      var g = XZ.addContact({ kind: 'group', name: '测试群', members: [
        { id: 'c0', name: '阿甲' }, { id: c1.id, name: '小乙' }
      ] });
      XZ.data.misc = XZ.data.misc || {};
      XZ.data.misc.statusPreset = null;
      XZ.data.misc.statusRepair2 = 1;
      XZ.data.misc.statusRepair3 = 1;
      XZ.miscPreset('status').use = true;
      XZ.switchContact(g.id);
      XZ.save();
      return { c0: 'c0', c1: c1.id, gid: g.id };
    })()`);
    await sleep(650);
    ok('铺底完成，当前是群聊', await ev(`XZ.isGroup() && XZ.contactId() === ${JSON.stringify(ids.gid)}`), JSON.stringify(ids));

    console.log('\n[2] 群聊点顶栏头像：只开群聊设置，不进联系人主页');
    const labelG = await ev(`(function(){var a=document.querySelector('#cxAva');return a?{aria:a.getAttribute('aria-label'),title:a.title}:null;})()`);
    ok('群聊顶栏头像 aria/title＝群聊设置（不是联系人主页）',
      labelG && labelG.aria === '群聊设置' && labelG.title === '群聊设置', JSON.stringify(labelG));
    await mouseClick('#cxAva');
    await sleep(700);
    const clickG = await ev(`(function(){
      return { hash: location.hash, view: XZ.view, pf: !!document.querySelector('.pfpage'),
        sheet: !!document.querySelector('.sheet'), title: ((document.querySelector('.sheet .sheet-hd b')||{}).textContent||'').trim() };
    })()`);
    ok('真点群头像：开「这个群」sheet，hash 不进 #/profile，也不出 .pfpage',
      clickG.sheet && clickG.title.replace(/\s+/g, '') === '这个群' && clickG.hash.indexOf('#/profile') < 0 && !clickG.pf,
      JSON.stringify(clickG));
    await ev(`XZ.closeSheet(); 1`); await sleep(220);
    await ev(`XZ.openProfile(${JSON.stringify(ids.gid)}); 1`); await sleep(450);
    ok('XZ.openProfile(群) 仍只开群编辑器、不落 #/profile',
      await ev(`location.hash.indexOf('#/profile') < 0 && !document.querySelector('.pfpage') && !!document.querySelector('.sheet')`));
    await ev(`XZ.closeSheet(); 1`); await sleep(220);

    console.log('\n[3] 群聊没有每日留言：入口挡住、不投卡、直链也不出主页');
    const dmBefore = await ev(`({ forms: document.querySelectorAll('#dmForm,.dm-form').length })`);
    await ev(`XZ.openDailyMsg(${JSON.stringify(ids.gid)}); 1`); await sleep(420);
    const dmAfter = await ev(`(function(){
      var s=document.querySelector('.sheet');
      return { sheet: !!s, title: ((s&&s.querySelector('.sheet-hd b')||{}).textContent||'').trim(),
        form: !!document.querySelector('#dmForm,.dm-form'), toast: (function(){var t=[].slice.call(document.querySelectorAll('.toast'));return (t[t.length-1]||{}).textContent||'';})() };
    })()`);
    ok('XZ.openDailyMsg(群) 不开留言面板（toast 说明群聊没有每日留言）',
      !dmAfter.sheet && !dmAfter.form && dmBefore.forms === 0 && /群聊没有每日留言/.test(dmAfter.toast),
      JSON.stringify(dmAfter));
    const dmPush = await ev(`(function(){
      var g = ${JSON.stringify(ids.gid)};
      XZ.push('ta', '群里的老留言', { kind: 'daily', daily: { d: new Date().toDateString(), text: '群里的老留言', mine: '', ta: '' } }, g);
      XZ.touch();
      return XZ.chat(g).msgs.filter(function(m){return m.kind==='daily';}).length;
    })()`);
    await sleep(650);
    const dmDom = await ev(`(function(){
      var txt = document.body.textContent;
      return { dmc: document.querySelectorAll('.dmc-card').length, hasText: txt.indexOf('群里的老留言') >= 0 };
    })()`);
    ok('群聊里就算有老 kind:daily 消息也不画 .dmc-card（只作普通文字）',
      dmPush >= 1 && dmDom.dmc === 0 && dmDom.hasText, JSON.stringify(dmDom));

    const profileRoute = await ev(`(function(){
      location.hash = '#/profile?cid=' + encodeURIComponent(${JSON.stringify(ids.gid)});
      return location.hash;
    })()`);
    await sleep(850);
    const afterRoute = await ev(`(function(){
      return { hash: location.hash, view: XZ.view, pf: !!document.querySelector('.pfpage'),
        dmForm: !!document.querySelector('.dm-form'), dmc: document.querySelectorAll('.dmc-card').length,
        title: document.title };
    })()`);
    ok('直接路由 #/profile?cid=<群> 退回聊天页，绝不渲染联系人主页',
      afterRoute.hash === '#/home' && afterRoute.view === 'chuanxun' && !afterRoute.pf && afterRoute.dmc === 0,
      JSON.stringify({ from: profileRoute, after: afterRoute }));

    console.log('\n[4] 核心日程/状态 API 不给群建账、抽状态、写历史');
    await ev(`XZ.switchContact(${JSON.stringify(ids.gid)}); XZ.save(); 1`);
    await sleep(350);
    const coreG = await ev(`(function(){
      var g = ${JSON.stringify(ids.gid)};
      var dlBefore = JSON.stringify((XZ.data.dailylife || {})[g] || null);
      var logBefore = (XZ.data.misc.statusLog || []).length;
      var c = XZ.contact(g);
      c.status = '旧档群状态';
      var st0 = XZ.statusOf(g);
      delete c.status;
      var rolled = XZ.rollStatus(g);
      var dlCur = XZ.dlOf(g);
      var dlRef = XZ.dlRefresh(g, false);
      var dlLog = XZ.dlLogOf(g);
      var miss = XZ.dlMissing(g);
      var gen = XZ.dlGen(g, null);
      var dlAfter = JSON.stringify((XZ.data.dailylife || {})[g] || null);
      var logAfter = (XZ.data.misc.statusLog || []).filter(function(x){return x && x.cid === g;}).length;
      return { st0: st0, rolled: rolled, statusOf: XZ.statusOf(g), statusLog: XZ.statusLogOf(g).length,
        hasLogG: logAfter, dlBefore: dlBefore, dlAfter: dlAfter,
        dlLog: dlLog.length, dlCurT: dlCur && dlCur.t, dlRefT: dlRef && dlRef.t,
        miss: miss.length, gen: gen };
    })()`);
    ok('statusOf / rollStatus / statusLogOf 对群全空，且不落群的状态历史',
      coreG.st0 === '' && coreG.rolled === '' && coreG.statusOf === '' && coreG.statusLog === 0 && coreG.hasLogG === 0,
      JSON.stringify(coreG));
    ok('dlOf / dlRefresh / dlLogOf / dlMissing / dlGen 对群不建 dailylife 账、不出日程',
      coreG.dlBefore === 'null' && coreG.dlAfter === 'null' && coreG.dlLog === 0 &&
      !coreG.dlCurT && !coreG.dlRefT && coreG.miss === 3 && !coreG.gen.place && !coreG.gen.whole,
      JSON.stringify(coreG));
    const coreS = await ev(`(function(){
      var before = XZ.statusOf('c0');
      var t = XZ.rollStatus('c0');
      return { before: before, after: XZ.statusOf('c0'), t: t, log: XZ.statusLogOf('c0').length };
    })()`);
    ok('单聊反向对照：rollStatus(c0) 照旧抽得出并落状态历史', !!coreS.t && coreS.after === coreS.t && coreS.log >= 1, JSON.stringify(coreS));

    console.log('\n[5] 主页美化 / 状态字卡库 / 日程字卡库：群里都落到上一个单聊联系人');
    await ev(`XZ.contact('c0').status = '单聊此刻'; XZ.save(); XZ.openProfileLook(${JSON.stringify(ids.gid)}); 1`);
    await sleep(520);
    const pfLook = await ev(`(function(){
      var s = document.querySelector('.sheet');
      return { sheet: !!s, title: ((s&&s.querySelector('.sheet-hd b')||{}).textContent||'').trim(),
        lead: ((document.querySelector('.pf-lk-lead')||{}).textContent||'') };
    })()`);
    ok('openProfileLook(群) 面板落到单聊阿甲（标题「主页美化」、文案带阿甲不带测试群）',
      pfLook.sheet && pfLook.title === '主页美化' && /阿甲/.test(pfLook.lead) && !/测试群/.test(pfLook.lead),
      JSON.stringify(pfLook));
    await ev(`XZ.closeSheet(); 1`); await sleep(220);

    await ev(`XZ.openMiscLib('status'); 1`);
    await until(`!!document.querySelector('#stgNow')`, 6000, 150);
    const stLib = await ev(`(function(){
      var el = document.querySelector('#stgNow');
      var g = ${JSON.stringify(ids.gid)};
      return { text: el ? el.textContent : '', hasGroupDl: !!((XZ.data.dailylife||{})[g]),
        hasGroupLog: (XZ.data.misc.statusLog||[]).filter(function(x){return x&&x.cid===g;}).length };
    })()`);
    ok('状态字卡库「现在 · 这一位的此刻」在群里显示阿甲的此刻（不显示群名/不给群建账）',
      /单聊此刻/.test(stLib.text) && !/测试群/.test(stLib.text) && !stLib.hasGroupDl && stLib.hasGroupLog === 0,
      JSON.stringify(stLib).slice(0, 300));
    const rollBtn = await ev(`!!document.querySelector('#pfLibRoll')`);
    if (rollBtn) { await ev(`document.querySelector('#pfLibRoll').click(); 1`); await sleep(350); }
    const stRoll = await ev(`(function(){
      var g = ${JSON.stringify(ids.gid)};
      return { c0: XZ.statusOf('c0'), gStatus: XZ.statusOf(g),
        gLog: (XZ.data.misc.statusLog||[]).filter(function(x){return x&&x.cid===g;}).length };
    })()`);
    ok('状态字卡库点「换一个」改的是阿甲的状态，不碰群',
      rollBtn && !!stRoll.c0 && stRoll.gStatus === '' && stRoll.gLog === 0, JSON.stringify(stRoll));
    await ev(`XZ.closeSheet(); 1`); await sleep(250);

    await ev(`XZ.openDlLib(); 1`);
    await until(`!!document.querySelector('#dlNow')`, 6000, 150);
    const dlLib = await ev(`(function(){
      var el = document.querySelector('#dlNow');
      var g = ${JSON.stringify(ids.gid)};
      return { text: el ? el.textContent : '', hasGroupDl: !!(XZ.data.dailylife||{})[g] };
    })()`);
    ok('日程字卡库在群里不替群建 dailylife，面板照常吐出「现在 · 这一位的日程」',
      /这一位的日程/.test(dlLib.text) && dlLib.hasGroupDl === false, JSON.stringify(dlLib).slice(0, 260));
    await ev(`XZ.closeSheet(); 1`); await sleep(250);

    console.log('\n[5b] 回复设置 / 通话设置 / MiniMax / 占卜：群聊都挡在门外');

    await ev(`XZ.openTaPanel(); 1`); await sleep(360);
    const taG = await ev(`(function(){
      return { sheet: !!document.querySelector('.sheet'), title: ((document.querySelector('.sheet .sheet-hd b')||{}).textContent||'').trim(),
        toast: (function(){var t=[].slice.call(document.querySelectorAll('.toast'));return (t[t.length-1]||{}).textContent||'';})() };
    })()`);
    ok('群聊直调 openTaPanel 不开面板，toast 说明没有单独的 TA',
      !taG.sheet && /群聊里没有单独的 TA/.test(taG.toast), JSON.stringify(taG));
    await ev(`location.hash = '#/ta'; 1`);
    await sleep(750);
    const taRoute = await ev(`({ hash: location.hash, view: XZ.view, sheet: !!document.querySelector('.sheet'),
      page: !!document.querySelector('.pane-page') })`);
    ok('群聊深链 #/ta 退回聊天页（回复设置不拿群当 TA）',
      taRoute.hash === '#/home' && taRoute.view === 'chuanxun' && !taRoute.sheet && !taRoute.page, JSON.stringify(taRoute));

    await ev(`XZ.openCallSettings(); 1`); await sleep(450);
    const csG = await ev(`(function(){
      var bs = [].slice.call(document.querySelectorAll('#ckScope [data-scope]'));
      return { sheet: !!document.querySelector('.sheet'),
        scopeIds: bs.map(function(b){return b.getAttribute('data-scope');}),
        scopeTxt: bs.map(function(b){return b.textContent;}).join('|') };
    })()`);
    ok('群聊打开通话设置：按人范围只列单聊，不含群 id/群名',
      csG.sheet && csG.scopeIds.indexOf(ids.gid) < 0 &&
      csG.scopeIds.indexOf('c0') >= 0 && csG.scopeIds.indexOf(ids.c1) >= 0 && csG.scopeTxt.indexOf('测试群') < 0,
      JSON.stringify(csG));
    await ev(`XZ.closeSheet(); 1`); await sleep(280);

    const toastTxt = async () => await ev(`(document.querySelector('.toast')||{}).textContent||''`);
    await ev(`XZ.openCallVoicePanel(); 1`); await sleep(420);
    const cvG = await ev(`(function(){return {sheet:!!document.querySelector('.sheet'),t:(function(){var t=[].slice.call(document.querySelectorAll('.toast'));return (t[t.length-1]||{}).textContent||'';})()};})()`);
    ok('群聊直调 openCallVoicePanel 不开面板（toast 提示）',
      !cvG.sheet && /群聊里没有单独的 TA/.test(cvG.t), JSON.stringify(cvG));
    await ev(`XZ.MiniMax && XZ.MiniMax.openPanel(); 1`); await sleep(420);
    const mmG = await ev(`(function(){return {sheet:!!document.querySelector('.sheet'),mm:!!document.querySelector('#mmOn'),t:(document.querySelector('.toast')||{}).textContent||''};})()`);
    ok('群聊直调 MiniMax 面板不开（toast 提示，不绑群音色）',
      !mmG.sheet && !mmG.mm && /群聊里没有单独/.test(mmG.t), JSON.stringify(mmG));

    await ev(`location.hash = '#/divine'; 1`); await sleep(820);
    const dvG = await ev(`(function(){
      var g = ${JSON.stringify(ids.gid)};
      return { hash: location.hash, view: XZ.view, page: !!document.querySelector('.dv-page'),
        gx: !!((XZ.data.xinxunByCid||{})[g]), toast: (function(){var t=[].slice.call(document.querySelectorAll('.toast'));return (t[t.length-1]||{}).textContent||'';})() };
    })()`);
    ok('群聊深链/点占卜退回聊天页，不渲染占卜页、不建群占卜账',
      dvG.hash === '#/home' && dvG.view === 'chuanxun' && !dvG.page && !dvG.gx && /占卜只在单聊里用/.test(dvG.toast),
      JSON.stringify(dvG));

    console.log('\n[6] 聊天统计：范围不含群聊，「全部」也只聚合单聊联系人');
    const statsSetup = await ev(`(function(){
      var g = ${JSON.stringify(ids.gid)};
      var now = Date.now();
      XZ.data.chats['c0'] = { id: 'c0', msgs: [
        { id: 's1', from: 'me', text: '甲一', t: now - 2000 },
        { id: 's2', from: 'ta', text: '甲二', t: now - 1000 }
      ] };
      XZ.data.chats[${JSON.stringify(ids.c1)}] = { id: ${JSON.stringify(ids.c1)}, msgs: [] };
      XZ.data.chats[g] = { id: g, msgs: [
        { id: 'g1', from: 'me', text: '群一', t: now - 4000 },
        { id: 'g2', from: 'ta', text: '群二', sender: 'c0', t: now - 3000 },
        { id: 'g3', from: 'ta', text: '群三', sender: 'c0', t: now - 2500 },
        { id: 'g4', from: 'ta', text: '群四', sender: 'c0', t: now - 1500 }
      ] };
      /* 群通话与群占卜账各放一份：统计页的通话/占卜/时光线都不该把它们算进「全部」。 */
      XZ.data.calls = [
        { id: 'gc1', cid: g, mode: 'video', outcome: 'answer', durationMs: 60000, startAt: now - 90000 },
        { id: 'sc1', cid: 'c0', mode: 'voice', outcome: 'answer', durationMs: 1000, startAt: now - 40000 }
      ];
      XZ.data.xinxunByCid = XZ.data.xinxunByCid || {};
      XZ.data.xinxunByCid[g] = { sessions: [{ t: now - 10000, g: '', cards: [{ deck: 'tarot', name: '群聊牌', u: false }] }], hands: { me: [], ta: [] } };
      XZ.touch();
      try { localStorage.removeItem('xuzika-stats-view'); } catch (e) {}
      XZ.openChatStats();
      return true;
    })()`);
    await sleep(520);
    const statsUi = await ev(`(function(){
      var bs = [].slice.call(document.querySelectorAll('#stScope [data-s]'));
      return { ids: bs.map(function(b){return b.getAttribute('data-s');}),
        labels: bs.map(function(b){return b.textContent;}),
        tiles: [].slice.call(document.querySelectorAll('#stTiles .st-tile b')).map(function(b){return b.textContent;}) };
    })()`);
    ok('统计范围 chips＝全部＋两位单聊，没有群聊那一枚',
      statsSetup && statsUi.labels.length === 3 &&
      statsUi.labels.indexOf('测试群') < 0 && statsUi.ids.indexOf(ids.gid) < 0 &&
      statsUi.labels.indexOf('全部') >= 0 && statsUi.labels.indexOf('阿甲') >= 0,
      JSON.stringify(statsUi));
    ok('统计「全部」只数单聊（2 条），不把群里 4 条算进去',
      statsUi.tiles[0] === '2', JSON.stringify(statsUi.tiles));
    /* 通话页签：只剩单聊那 1 通（群里的视频通话不算进全部）。 */
    await ev(`document.querySelector('#stTabs [data-t="calls"]').click(); 1`); await sleep(200);
    const stCalls = await ev(`(function(){
      return { tiles: [].map.call(document.querySelectorAll('#stTiles .st-tile b'), function(b){return b.textContent;}),
        note: (document.querySelector('#stTiles')||{}).textContent || '',
        panel: (document.querySelector('#stPanel')||{}).textContent || '' };
    })()`);
    ok('统计·通话排除群通话（总通话 1、只有单聊那一通）',
      /总通话/.test(stCalls.panel) && /共 1 通/.test(stCalls.panel) && !/视频 1 通/.test(stCalls.panel),
      JSON.stringify(stCalls).slice(0, 220));
    /* 占卜页签：群那份占卜账不进统计。 */
    await ev(`document.querySelector('#stTabs [data-t="divine"]').click(); 1`); await sleep(200);
    const stDiv = await ev(`({ panel: (document.querySelector('#stPanel')||{}).textContent || '' })`);
    ok('统计·占卜排除群的占卜账（没有抽过牌，不把群的那手算进来）',
      /还没有抽过牌/.test(stDiv.panel), JSON.stringify(stDiv).slice(0, 160));
    await ev(`XZ.closeSheet(); 1`); await sleep(250);

    /* 导出聊天列表：群聊行带「群聊 ·」标记，不再和联系人一模一样。 */
    await ev(`XZ.openExportData(); 1`); await sleep(420);
    const exG = await ev(`(function(){
      var rows = [].slice.call(document.querySelectorAll('.ex-chat-row'));
      var hit = null;
      rows.forEach(function(r){ var nm=(r.querySelector('.ex-chat-name')||{}).textContent||''; if(/测试群/.test(nm)) hit=nm; });
      return { title: (document.querySelector('.pcard-hd')||{textContent:''}).textContent + '|' +
        [].map.call(document.querySelectorAll('.pcard-hd'),function(x){return x.textContent;}).join('|'),
        hit: hit, n: rows.length };
    })()`);
    ok('导出列表里群聊行写「群聊 · N 条对话」，卡头说明「某一位 / 某个群」',
      exG.hit && /群聊 ·/.test(exG.hit) && /某一位 \/ 某个群/.test(exG.title), JSON.stringify(exG));
    await ev(`XZ.closeSheet(); 1`); await sleep(250);

    console.log('\n[7] 单聊反向对照：头像标签/点击照旧进联系人主页');
    await ev(`XZ.switchContact('c0'); 1`); await sleep(650);
    const labelS = await ev(`(function(){var a=document.querySelector('#cxAva');return a?{aria:a.getAttribute('aria-label'),title:a.title}:null;})()`);
    ok('单聊顶栏头像 aria/title 仍是联系人主页',
      labelS && labelS.aria === '联系人主页' && labelS.title === '联系人主页', JSON.stringify(labelS));
    await mouseClick('#cxAva');
    const toProf = await until(`location.hash.indexOf('#/profile?cid=c0') === 0 && !!document.querySelector('.pfpage')`, 5000, 150);
    ok('单聊点顶栏头像照旧进联系人主页（反向对照）', toProf === true, await ev(`location.hash`));
    await ev(`XZ.closeSheet && XZ.closeSheet(); XZ.go('home'); 1`); await sleep(350);
    await ev(`XZ.openTaPanel(); 1`); await sleep(480);
    const taS = await ev(`(function(){
      var s=document.querySelector('.sheet');
      return { sheet: !!s, title: ((s&&s.querySelector('.sheet-hd b')||{}).textContent||'').trim(),
        card: (s&&s.querySelector('.pcard')) ? true : false };
    })()`);
    ok('单聊反向：openTaPanel 照旧开出「回复设置」', taS.sheet && /回复设置/.test(taS.title) && taS.card, JSON.stringify(taS));

    ok('零页面异常', errors.length === 0, JSON.stringify(errors.slice(0, 4)));
  } catch (e) {
    console.log('异常：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);

  async function waitFor(sel, tries) {
    for (let i = 0; i < (tries || 60); i++) {
      if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`).catch(() => false)) return true;
      await sleep(150);
    }
    return false;
  }
})();
