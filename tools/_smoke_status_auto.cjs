/* ===========================================================
   _smoke_status_auto.cjs — TA 自动换状态（2026-12-15）
   跑法：node tools/_smoke_status_auto.cjs（自起 8892 server）

   守：① 联系人自己换状态＝跟日程自动更新同一机制：
        隔 statusGapMin~statusGapMax 分钟换一句（出厂 2~6 小时），
        按 statusPushPct（出厂 40%）概率播到聊天；夜里照换、只摘聊天推送；
        新档/旧档空白状态 boot 第一拍补一句种子；
        ② 回复设置里「状态自动更新」一行：开关＋展开区两格时间区间＋一格概率，
        改完按人落账并立刻重排下一次；上限下限一头越过另一头时另一头一起改；
        ③ 反向：概率 0 不播、夜间不播、权限关不换、30 分钟内不重复自动换、
        用户关掉的 / 没到点的都不动；刷新后设置与 nextAt 还在。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8892;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-status-auto-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function staticChecks() {
  const core = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  ok('S1 core 有 statusAutoCfg / statusTick / statusAutoReschedule / nextAt 桶',
    /XZ\.STATUS_AUTO_DEFAULT\s*=\s*\{\s*minMin:\s*120,\s*maxMin:\s*360,\s*pushPct:\s*40\s*\}/.test(core) &&
    /XZ\.statusAutoCfg\s*=\s*function/.test(core) &&
    /XZ\.statusTick\s*=\s*function/.test(core) &&
    /XZ\.statusAutoReschedule\s*=\s*function/.test(core) &&
    /statusNextAtByCid/.test(core));
  ok('S2 权限表有 statusAuto，且挂在「状态」功能闸上',
    /\{\s*id:\s*'statusAuto'[\s\S]{0,180}name:\s*'状态自动更新'/.test(core) &&
    /statusAuto:\s*'status'/.test(core));
  ok('S3 三个按人设置键进了 BEHAVIOR_SCALAR_KEYS',
    /'statusGapMin',\s*'statusGapMax',\s*'statusPushPct'/.test(core));
  ok('S4 自动换完掷概率播到聊天，并走 notifyTa',
    /XZ\.push\('ta', XZ\.ta\('换了个状态——「' \+ c\.status \+ '」。'/.test(core) &&
    /kind:\s*'status'/.test(core) &&
    /XZ\.notifyTa\(c\.id, stMsg\)/.test(core));
  ok('S5 夜间照换、只摘聊天推送（say = !nightOn）',
    /XZ\.statusTick[\s\S]{0,200}var say = !\(XZ\.nightOn && XZ\.nightOn\(\)\)/.test(core) &&
    /XZ\.rollStatus\(c\.id, \{ auto: true, say: say \}\)/.test(core));
  ok('S6 回复设置里有状态自动更新行与三格参数',
    /id:\s*'statusAuto'[\s\S]{0,180}name:\s*'状态自动更新'[\s\S]{0,1400}stStatusGapMin[\s\S]{0,500}stStatusGapMax[\s\S]{0,500}stStatusPushPct/.test(app) &&
    /STATUS_NUM\s*=\s*\{[\s\S]{0,500}stStatusGapMin/.test(app));
  ok('S7 app.js boot 调一次 statusTick，30 秒拍隐藏/前台两支都挂上',
    /if \(XZ\.statusTick\) \{ try \{ XZ\.statusTick\(\); \} catch \(e\) \{\} \}/.test(app) &&
    (app.match(/tick\('statusTick'\)/g) || []).length >= 2);
  ok('S8 删联系人时一并摘 statusNextAtByCid',
    /statusNextAtByCid && typeof XZ\.data\.misc\.statusNextAtByCid === 'object'\) delete XZ\.data\.misc\.statusNextAtByCid\[id\]/.test(core));
  const glyphSrc = fs.readFileSync(path.join(ROOT, 'js', 'glyph.js'), 'utf8');
  ok('S9 core 有日程自动更新与抽字符的按人配置口/重排口/标量键',
    /XZ\.dlAutoCfg\s*=\s*function/.test(core) && /XZ\.dlAutoReschedule\s*=\s*function/.test(core) &&
    /XZ\.glyphCfg\s*=\s*function/.test(glyphSrc) && /XZ\.glyphReschedule\s*=\s*function/.test(glyphSrc) &&
    /XZ\.glyphDecoMaybe\s*=\s*function/.test(glyphSrc) &&
    /'dlGapMin',\s*'dlGapMax',\s*'dlPushPct'/.test(core) &&
    /'glyphGapMin',\s*'glyphGapMax',\s*'glyphDaily',\s*'glyphDecoPct'/.test(core) &&
    /dlGapMin:\s*120,\s*dlGapMax:\s*360,\s*dlPushPct:\s*40/.test(core) &&
    /glyphGapMin:\s*120,\s*glyphGapMax:\s*300,\s*glyphDaily:\s*2,\s*glyphDecoPct:\s*2/.test(core));
  ok('S10 回复设置里日程/抽字符两行各有参数格与监听',
    /id:\s*'dlAuto'[\s\S]{0,1800}stDlGapMin[\s\S]{0,500}stDlGapMax[\s\S]{0,500}stDlPushPct/.test(app) &&
    /id:\s*'glyph'[\s\S]{0,2400}stGlyphGapMin[\s\S]{0,500}stGlyphGapMax[\s\S]{0,500}stGlyphDaily[\s\S]{0,500}stGlyphDecoPct/.test(app) &&
    /DL_NUM\s*=\s*\{[\s\S]{0,500}stDlGapMin/.test(app) && /GLYPH_NUM\s*=\s*\{[\s\S]{0,500}stGlyphGapMin/.test(app) &&
    /stGlyphDecoPct:\s*\{\s*k:\s*'glyphDecoPct'/.test(app));
}

(async () => {
  staticChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== TA 自动换状态 ===');
    await nav();
    await ev(`(function(){ try { localStorage.removeItem('xuzika-v1'); localStorage.removeItem('xuzika-v1-meta'); } catch (e) {}
      return new Promise(function (res) { var done=false; function fin(){ if(!done){done=true;res(true);} }
        try { var r=indexedDB.deleteDatabase('xuzika-archive'); r.onsuccess=fin; r.onerror=fin; r.onblocked=fin; } catch(e){ fin(); }
        setTimeout(fin, 400); }); })()`);
    await nav();

    ok('出厂：状态自动更新开着，默认隔 120~360 分、40% 播到聊天',
      await ev(`(function(){ var c=XZ.statusAutoCfg(); return XZ.permOn('statusAuto')===true && c.minMin===120 && c.maxMin===360 && c.pushPct===40; })()`));

    const seed = await ev(`(function(){
      var cid=XZ.contactId(), log=XZ.statusLogOf(cid), now=Date.now();
      return { status:XZ.statusOf(cid), log:log.length, first:log[0]&&log[0].text,
               next:XZ.statusNextAt(cid), now:now };
    })()`);
    ok('新档 boot 替空白联系人补一句状态种子并落 history、排下一次钟',
      !!seed.status && seed.log >= 1 && seed.first === seed.status &&
      seed.next - seed.now > 119 * 60000 && seed.next - seed.now < 361 * 60000,
      JSON.stringify(seed));

    /* 回复设置 UI：行、开关、三格参数；改值真落账并重排下一次 */
    await ev(`XZ.openTaPanel()`);
    await sleep(420);
    const ui = await ev(`(function(){
      var r=document.querySelector('.ta-row[data-ta="statusAuto"]');
      if(!r) return null;
      var sw=r.querySelector('.ta-sw');
      var q=function(id){ var e=document.getElementById(id); return e ? e.value : null; };
      return { row:true, sw:!!sw, checked:!!sw&&sw.checked,
        min:q('stStatusGapMin'), max:q('stStatusGapMax'), pct:q('stStatusPushPct'),
        sum:(r.querySelector('.ta-sum')||{}).textContent||'' };
    })()`);
    ok('回复设置里有「状态自动更新」一行：开关开着、三格出厂值、摘要写时间与概率',
      !!ui && ui.sw && ui.checked && ui.min === '120' && ui.max === '360' && ui.pct === '40' &&
      ui.sum.indexOf('2~6 小时') >= 0 && ui.sum.indexOf('40%') >= 0, JSON.stringify(ui));

    const changed = await ev(`(function(){
      function setV(id,v){ var e=document.getElementById(id); e.value=String(v); e.dispatchEvent(new Event('change',{bubbles:true})); }
      var cid=XZ.contactId();
      setV('stStatusGapMin', 7);
      setV('stStatusGapMax', 9);
      setV('stStatusPushPct', 100);
      var s=XZ.settingsOf(cid), c=XZ.statusAutoCfg(cid), now=Date.now();
      return { stored:[s.statusGapMin,s.statusGapMax,s.statusPushPct], cfg:[c.minMin,c.maxMin,c.pushPct],
               nextGap:XZ.statusNextAt(cid)-now };
    })()`);
    ok('三格改 7~9 分 / 100%：按人落账、立刻照新区间重排下一次',
      JSON.stringify(changed.stored) === '[7,9,100]' && JSON.stringify(changed.cfg) === '[7,9,100]' &&
      changed.nextGap > 6.5 * 60000 && changed.nextGap < 9.5 * 60000, JSON.stringify(changed));

    const clamp = await ev(`(function(){
      function setV(id,v){ var e=document.getElementById(id); e.value=String(v); e.dispatchEvent(new Event('change',{bubbles:true})); }
      setV('stStatusGapMax', 5);
      var a = [XZ.statusAutoCfg().minMin, XZ.statusAutoCfg().maxMin];
      setV('stStatusGapMin', 30);
      var b = [XZ.statusAutoCfg().minMin, XZ.statusAutoCfg().maxMin];
      setV('stStatusGapMin', 7); setV('stStatusGapMax', 9); setV('stStatusPushPct', 0);
      return { a:a, b:b, final:[XZ.statusAutoCfg().minMin,XZ.statusAutoCfg().maxMin,XZ.statusAutoCfg().pushPct] };
    })()`);
    ok('区间两头一起改：max 5 把 min 拉成 5；min 30 把 max 拉成 30（回话节奏同口径）',
      JSON.stringify(clamp.a) === '[5,5]' && JSON.stringify(clamp.b) === '[30,30]' &&
      JSON.stringify(clamp.final) === '[7,9,0]', JSON.stringify(clamp));

    /* 2026-12-18 补：日程自动更新与 TA 抽字符的参数也进了回复设置 */
    const moreUi = await ev(`(function(){
      function q(id){ var e=document.getElementById(id); return e ? e.value : null; }
      function setV(id,v){ var e=document.getElementById(id); e.value=String(v); e.dispatchEvent(new Event('change',{bubbles:true})); }
      var cid=XZ.contactId();
      var out={ dlRow:!!document.querySelector('.ta-row[data-ta="dlAuto"]'),
        glRow:!!document.querySelector('.ta-row[data-ta="glyph"]'),
        dlMin:q('stDlGapMin'), dlMax:q('stDlGapMax'), dlPct:q('stDlPushPct'),
        glMin:q('stGlyphGapMin'), glMax:q('stGlyphGapMax'), glDaily:q('stGlyphDaily'),
        glDeco:q('stGlyphDecoPct'),
        dlSum:(document.querySelector('.ta-row[data-ta="dlAuto"] .ta-sum')||{}).textContent||'',
        glSum:(document.querySelector('.ta-row[data-ta="glyph"] .ta-sum')||{}).textContent||'' };
      setV('stDlGapMin', 5); setV('stDlGapMax', 8); setV('stDlPushPct', 25);
      out.dlCfg=XZ.dlAutoCfg(cid);
      out.dlStored=[XZ.settingsOf(cid).dlGapMin, XZ.settingsOf(cid).dlGapMax, XZ.settingsOf(cid).dlPushPct];
      setV('stGlyphGapMin', 3); setV('stGlyphGapMax', 4); setV('stGlyphDaily', 3); setV('stGlyphDecoPct', 12);
      out.glCfg=XZ.glyphCfg(cid);
      out.glStored=[XZ.settingsOf(cid).glyphGapMin, XZ.settingsOf(cid).glyphGapMax, XZ.settingsOf(cid).glyphDaily];
      out.glDecoStored=XZ.settingsOf(cid).glyphDecoPct;
      out.glNextGap=XZ.glyphRoot(cid).nextAt - Date.now();
      return out;
    })()`);
    ok('回复设置：「日程自动更新」「TA 抽到字符」两行都有，出厂 120~360/40% 与 120~300/2 枚/换挂饰 2%',
      moreUi.dlRow && moreUi.glRow && moreUi.dlMin === '120' && moreUi.dlMax === '360' && moreUi.dlPct === '40' &&
      moreUi.glMin === '120' && moreUi.glMax === '300' && moreUi.glDaily === '2' && moreUi.glDeco === '2' &&
      moreUi.dlSum.indexOf('2~6 小时') >= 0 && moreUi.dlSum.indexOf('40%') >= 0 &&
      moreUi.glSum.indexOf('2~5 小时') >= 0 && moreUi.glSum.indexOf('自己换挂饰 2%') >= 0, JSON.stringify(moreUi));
    ok('日程自动更新改 5~8 分 / 25%：按人落账、cfg 同读',
      moreUi.dlCfg && moreUi.dlCfg.minMin === 5 && moreUi.dlCfg.maxMin === 8 && moreUi.dlCfg.pushPct === 25 &&
      JSON.stringify(moreUi.dlStored) === '[5,8,25]', JSON.stringify(moreUi.dlCfg));
    ok('TA 抽到字符改 3~4 分 / 3 枚 / 换挂饰 12%：按人落账、cfg 同读并重排下一次（3~4 分后）',
      moreUi.glCfg && moreUi.glCfg.minMin === 3 && moreUi.glCfg.maxMin === 4 && moreUi.glCfg.daily === 3 &&
      moreUi.glCfg.decoPct === 12 && moreUi.glDecoStored === 12 &&
      JSON.stringify(moreUi.glStored) === '[3,4,3]' &&
      moreUi.glNextGap > 2.5 * 60000 && moreUi.glNextGap < 4.5 * 60000, JSON.stringify(moreUi.glCfg));
    await ev(`XZ.closeSheet && XZ.closeSheet()`);

    /* 到点自动换、不播聊天（pushPct=0） */
    const tickNoPush = await ev(`(function(){
      var cid=XZ.contactId(), before=XZ.statusOf(cid);
      XZ.data.misc.statusNextAtByCid[cid] = Date.now() - 1000;
      XZ.data.misc.statusLog.forEach(function(e){ if(e.cid===cid) e.t -= 40*60000; });
      var n0=XZ.chat(cid).msgs.length;
      var hit=XZ.statusTick();
      var log=XZ.statusLogOf(cid)[0];
      return { hit:hit, before:before, after:XZ.statusOf(cid), log:log,
               msgs:XZ.chat(cid).msgs.length - n0 };
    })()`);
    ok('到点自动换一句（不跟上一句重复）、落 auto 标记；概率 0 不播聊天',
      tickNoPush.hit === true && !!tickNoPush.after && tickNoPush.after !== tickNoPush.before &&
      tickNoPush.log && tickNoPush.log.text === tickNoPush.after && tickNoPush.log.auto === 1 &&
      tickNoPush.msgs === 0, JSON.stringify(tickNoPush));

    /* 到点自动换 + 100% 播到聊天，并通知 */
    const tickPush = await ev(`(function(){
      var cid=XZ.contactId(), before=XZ.statusOf(cid);
      XZ.behaviorOf(cid).statusPushPct = 100;
      XZ.data.misc.statusNextAtByCid[cid] = Date.now() - 1000;
      XZ.data.misc.statusLog.forEach(function(e){ if(e.cid===cid) e.t -= 40*60000; });
      var called=0, oldNotify=XZ.notifyTa;
      XZ.notifyTa=function(){ called++; };
      var n0=XZ.chat(cid).msgs.length;
      var hit=XZ.statusTick();
      XZ.notifyTa=oldNotify;
      var msgs=XZ.chat(cid).msgs, last=msgs[msgs.length-1];
      return { hit:hit, before:before, after:XZ.statusOf(cid), grew:msgs.length - n0,
               kind:last&&last.kind, from:last&&last.from, text:last&&last.text,
               notified:called };
    })()`);
    ok('概率 100：自动换完往聊天播「换了个状态——「…」。」并提示（kind=status）',
      tickPush.hit === true && tickPush.after !== tickPush.before && tickPush.grew === 1 &&
      tickPush.kind === 'status' && tickPush.from === 'ta' &&
      tickPush.text === '换了个状态——「' + tickPush.after + '」。' && tickPush.notified >= 1,
      JSON.stringify(tickPush));

    /* 夜间：照换，但摘掉聊天推送 */
    const night = await ev(`(function(){
      var cid=XZ.contactId(), before=XZ.statusOf(cid);
      var oldNight=XZ.nightOn; XZ.nightOn=function(){ return true; };
      XZ.behaviorOf(cid).statusPushPct = 100;
      XZ.data.misc.statusNextAtByCid[cid] = Date.now() - 1000;
      XZ.data.misc.statusLog.forEach(function(e){ if(e.cid===cid) e.t -= 40*60000; });
      var n0=XZ.chat(cid).msgs.length;
      var hit=XZ.statusTick();
      XZ.nightOn=oldNight;
      return { hit:hit, before:before, after:XZ.statusOf(cid), grew:XZ.chat(cid).msgs.length - n0 };
    })()`);
    ok('夜间照换状态，但不播到聊天', night.hit === true && night.after !== night.before && night.grew === 0,
      JSON.stringify(night));

    /* 30 分钟防刷屏闸：刚换过（日志在 30 分钟内）到点也不换，只把钟往后排 */
    const guard = await ev(`(function(){
      var cid=XZ.contactId(), before=XZ.statusOf(cid);
      XZ.data.misc.statusNextAtByCid[cid] = Date.now() - 1000;
      var hit=XZ.statusTick();
      return { hit:hit, same:XZ.statusOf(cid)===before, next:XZ.statusNextAt(cid)-Date.now() };
    })()`);
    ok('30 分钟内不重复自动换，只把下一次钟往后排',
      guard.hit === true && guard.same === true && guard.next > 5 * 60000, JSON.stringify(guard));

    /* 权限关掉：到点也不换 */
    const off = await ev(`(function(){
      var cid=XZ.contactId(), before=XZ.statusOf(cid);
      XZ.permSet('statusAuto', false);
      XZ.data.misc.statusNextAtByCid[cid] = Date.now() - 1000;
      XZ.data.misc.statusLog.forEach(function(e){ if(e.cid===cid) e.t -= 40*60000; });
      var hit=XZ.statusTick();
      return { hit:hit, same:XZ.statusOf(cid)===before, on:XZ.permOn('statusAuto') };
    })()`);
    ok('反向：权限关掉时到点也不换', off.hit === false && off.same === true && off.on === false,
      JSON.stringify(off));

    /* 刷新后设置与 nextAt 还在（nextAt 桶在 misc 里随存档走） */
    const beforeReload = await ev(`(function(){
      XZ.permSet('statusAuto', true);
      var cid=XZ.contactId();
      XZ.behaviorOf(cid).statusGapMin=11; XZ.behaviorOf(cid).statusGapMax=13; XZ.behaviorOf(cid).statusPushPct=25;
      XZ.data.misc.statusNextAtByCid[cid] = Date.now() + 500000;
      if (XZ.flush) XZ.flush();
      return { cid:cid, next:XZ.data.misc.statusNextAtByCid[cid] };
    })()`);
    await ev(`XZ.save && XZ.save()`);
    await sleep(250);
    await ev(`location.hash='#/home'`);
    await nav();
    const afterReload = await ev(`(function(){
      var cid=${JSON.stringify(beforeReload.cid)};
      var s=XZ.settingsOf(cid), c=XZ.statusAutoCfg(cid);
      return { cfg:[c.minMin,c.maxMin,c.pushPct], next:XZ.statusNextAt(cid), on:XZ.permOn('statusAuto'),
               status:XZ.statusOf(cid) };
    })()`);
    ok('刷新后按人设置与下一次自动换的钟都还在，状态种子也在',
      afterReload.on === true && JSON.stringify(afterReload.cfg) === '[11,13,25]' &&
      afterReload.next > 0 && !!afterReload.status, JSON.stringify(afterReload));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.error('  EXCEPTION  ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    for (var i = 0; i < 6; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      await sleep(150);
    }
    process.exit(fail ? 1 : 0);
  }
})();
