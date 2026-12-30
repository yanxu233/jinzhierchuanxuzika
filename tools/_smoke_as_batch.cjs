/* ===========================================================
   _smoke_as_batch.cjs — 回复设置 · 批量管理「TA 主动开口」（2026-12-30）
   用户：「当有多个联系人时，不好批量管理联系人主动发送消息的权限，怎么优化」
   → 定在回复设置里单开一个「批量管理」入口（不挂单个联系人、也不塞监视里）。
   跑法：node tools/_smoke_as_batch.cjs（自起服务＋随机端口＋CDP）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-asbatch-' + Date.now());
process.on('exit', () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break } catch (e) {} try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150) } catch (e) {} } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let PORT = 0, WEB = 0, srv, chrome;
function getJSON(p) { return new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }) }).on('error', rej) }); }

(async () => {
  const CORE = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const APP = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const LANG = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  let pass = 0, fail = 0;
  const ok = (name, cond, extra) => {
    if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
    else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  };

  console.log('[A] 源码');
  const coreFn = CORE.slice(CORE.indexOf('XZ.asBatchApply = function'), CORE.indexOf('XZ.asGroupSeats = function'));
  ok('A1 core.js 有 XZ.asBatchApply，按 asCfg 同口径夹值且只 save/touch 一次',
    /XZ\.asBatchApply = function/.test(CORE) &&
    /mailNum\(p\.pct, 0, 100/.test(coreFn) && /Math\.max\(minMin,/.test(coreFn) &&
    /Math\.max\(minN,/.test(coreFn) && /XZ\.settingPatch\(cid, 'asChat', next\)/.test(coreFn) &&
    /if \(n\) \{ XZ\.save\(\); XZ\.touch\(\); \}/.test(coreFn));
  ok('A2 从关改开时把下一次钟排到未来（asAt），群与不存在的 cid 跳过',
    /!wasOn && next\.on/.test(coreFn) && /XZ\.data\.asAt\[cid\] = now \+ asGap\(cid\)/.test(coreFn) &&
    /ct\.kind === 'group'/.test(coreFn) && /if \(n\) \{ XZ\.save\(\); XZ\.touch\(\); \}/.test(coreFn));
  const taBundle = APP.slice(APP.indexOf('XZ.openAsBatch = function'), APP.indexOf('XZ.openTaPanel = function'));
  ok('A3 回复设置里单开「批量管理」跳转行（跟这一位的权限并列），不挂群聊',
    /id="taToAsBatch"/.test(APP) && /<b>批量管理<\/b><small>多位联系人 · 主动开口<\/small>/.test(APP) &&
    /var toAsBatch = bd\.querySelector\('#taToAsBatch'\)/.test(APP) &&
    /XZ\.openAsBatch = function/.test(APP));
  ok('A4 批量面板：多选列表、全选/清空/仅开着/仅关着、一起改开关、统一参数只覆盖勾上的项',
    /id="asbAll"/.test(taBundle) && /id="asbNone"/.test(taBundle) &&
    /id="asbOnOnly"/.test(taBundle) && /id="asbOffOnly"/.test(taBundle) &&
    /id="asbTurnOn"/.test(taBundle) && /id="asbTurnOff"/.test(taBundle) &&
    /id="asbApply"/.test(taBundle) && /asb-on"/.test(taBundle) &&
    /XZ\.asBatchApply\(cids, patch\)/.test(taBundle));
  ok('A5 面板只列单聊联系人（群不参与），并显示每位当前摘要',
    /c && c\.id && c\.kind !== 'group'/.test(taBundle) &&
    /一次 ' \+ a\.minN \+ '~' \+ a\.maxN \+ ' 条 · 群 ' \+ a\.grpPct/.test(taBundle));
  ok('A6 CSS v557：批量面板自有样式（中性勾选框、行选中铺淡灰、320 折行）',
    /v557 · 回复设置「批量管理 · TA 主动开口」/.test(CSS) &&
    /\.asb-cbox:checked\{background:var\(--ink-fill\);border-color:var\(--ink-fill\)\}/.test(CSS) &&
    /\.asb-row\.on\{background:var\(--tint\)/.test(CSS) && /\.asb-param\{flex-wrap:wrap/.test(CSS));
  ok('A7 英译词条与数字壳文案补上', /'批量管理': 'Batch manage'/.test(LANG) && /'全选': 'Select all'/.test(LANG) &&
    /\[\/\^已选 \(\\d\+\) 位\$\/, '\$1 selected'\]/.test(LANG) && /\[\/\^应用参数给所选/.test(LANG));

  console.log('[B] 运行期');
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const st = http.createServer((req, res) => {
    let rel = (req.url || '/').split('?')[0]; if (rel === '/') rel = '/index.html';
    const f = path.join(SERVE_ROOT, decodeURIComponent(rel).replace(/^\/+/, ''));
    fs.readFile(f, (e, d) => { if (e) { res.writeHead(404).end(); return } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(d) });
  });
  await new Promise(r => st.listen(0, '127.0.0.1', () => { WEB = st.address().port; r() }));
  srv = st;
  const BASE = 'http://127.0.0.1:' + WEB + '/index.html';
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errors = [];
  try {
    for (let i = 0; i < 80 && !PORT; i++) { try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0 } catch (e) {} if (!PORT) await sleep(150) }
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break } catch (e) {} await sleep(200) }
    const page = list.find(t => t.type === 'page'); ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j) });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) }
    });
    const send = (method, params) => new Promise(r => { const mid = ++id; waits.set(mid, r); ws.send(JSON.stringify({ id: mid, method, params: params || {} })) });
    const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' :: ' + e.slice(0, 120)); return r.result && r.result.result ? r.result.result.value : undefined };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 100; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(150) }
    for (let i = 0; i < 80; i++) { if (await ev(`!document.querySelector('#boot')||document.querySelector('#boot').classList.contains('hide')||getComputedStyle(document.querySelector('#boot')).opacity==='0'`)) break; await sleep(150) }
    await ev(`XZ.splash&&XZ.splash.hide&&XZ.splash.hide();(()=>{const x=document.querySelector('.hello-x');if(x)x.click();else{const d=document.querySelector('.hello');d&&d.remove()}})()`);
    await sleep(250);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b)b.click();return 1})()`);
    await sleep(200);

    /* 造三位单聊 + 一个群 */
    const ids = await ev(`(function(){
      var cidA = XZ.contactId();
      var cidB = XZ.addContact({name:'乙'}).id;
      var cidC = XZ.addContact({name:'丙'}).id;
      var gid = XZ.addContact({name:'群',kind:'group',members:[{id:cidA},{id:cidB}]}).id;
      XZ.behaviorOf(cidA).asChat = {on:true,pct:20,minMin:2,maxMin:8,minN:1,maxN:2,grpPct:5};
      XZ.behaviorOf(cidB).asChat = {on:false,pct:60,minMin:3,maxMin:9,minN:1,maxN:3,grpPct:0};
      XZ.behaviorOf(cidC).asChat = {on:true,pct:70,minMin:4,maxMin:10,minN:2,maxN:4,grpPct:12};
      XZ.behaviorOf(gid).asChat = {on:false,pct:1,minMin:1,maxMin:1,minN:1,maxN:1,grpPct:0};
      XZ.switchContact(cidA);
      XZ.save();
      return {a:cidA,b:cidB,c:cidC,g:gid};
    })()`);
    ok('B0 测试联系人已建（三位单聊＋一群）', ids.a && ids.b && ids.c && ids.g);

    await ev(`XZ.openTaPanel()`);
    await sleep(450);
    const entry = await ev(`(function(){var b=document.querySelector('#taToAsBatch');if(!b)return null;return {txt:b.textContent,perm:!!document.querySelector('#taToPerm')};})()`);
    ok('B1 回复设置里有「批量管理」跳转行（和这一位的权限并列）', !!entry && /批量管理/.test(entry.txt) && /多位联系人 · 主动开口/.test(entry.txt) && entry.perm, entry);

    await ev(`document.querySelector('#taToAsBatch').click()`);
    await sleep(500);
    const opened = await ev(`(function(){
      var ov=document.querySelector('.ov-full'); if(!ov)return null;
      var t=ov.querySelector('.sheet-hd b');
      var rows=[].slice.call(ov.querySelectorAll('.asb-row'));
      return {title:t?t.textContent:'', rows:rows.length, hasG:rows.some(function(r){return r.getAttribute('data-cid')===XZ.esc&&0;}), ids:rows.map(function(r){return r.getAttribute('data-cid')}),
        cnt:(ov.querySelector('#asbCount')||{}).textContent,
        onDis:(ov.querySelector('#asbTurnOn')||{}).disabled, offDis:(ov.querySelector('#asbTurnOff')||{}).disabled,
        appDis:(ov.querySelector('#asbApply')||{}).disabled, appTxt:(ov.querySelector('#asbApply')||{}).textContent,
        sum:rows.map(function(r){var s=r.querySelector('small');return s?s.textContent:''})};
    })()`);
    ok('B2 点开是单独的「批量管理 · TA 主动开口」整页，只列三位单聊（群不列）',
      !!opened && opened.title === '批量管理 · TA 主动开口' && opened.rows === 3 &&
      opened.ids.indexOf(ids.g) < 0 && opened.ids.indexOf(ids.a) >= 0 && opened.ids.indexOf(ids.b) >= 0 && opened.ids.indexOf(ids.c) >= 0, opened);
    ok('B3 每位行显示当前主动开口摘要', !!opened && opened.sum.some(s => s === '开 · 20% · 隔 2~8 分 · 一次 1~2 条 · 群 5%') &&
      opened.sum.some(s => s === '关 · 60% · 隔 3~9 分 · 一次 1~3 条 · 群 0%') &&
      opened.sum.some(s => s === '开 · 70% · 隔 4~10 分 · 一次 2~4 条 · 群 12%'), opened && opened.sum);
    ok('B4 初始未选：计数 0，按钮禁用', opened && opened.cnt === '已选 0 位' && opened.onDis && opened.offDis && opened.appDis, opened);

    const allSel = await ev(`(function(){document.querySelector('#asbAll').click();var ov=document.querySelector('.ov-full');return {cnt:ov.querySelector('#asbCount').textContent,appTxt:ov.querySelector('#asbApply').textContent,appDis:ov.querySelector('#asbApply').disabled,chk:[].slice.call(ov.querySelectorAll('.asb-cbox-row')).filter(function(x){return x.checked}).length};})()`);
    ok('B5 全选：三位勾上、计数与按钮跟着变', allSel.cnt === '已选 3 位' && allSel.chk === 3 && !allSel.appDis && allSel.appTxt === '应用参数给所选 3 位', allSel);

    const unSel = await ev(`(function(){var box=document.querySelector('.asb-cbox-row[data-cid="${ids.b}"]');box.click();var ov=document.querySelector('.ov-full');return {cnt:ov.querySelector('#asbCount').textContent,on:box.closest('.asb-row').classList.contains('on'),chk:box.checked};})()`);
    ok('B6 单点一位取消勾选：计数 2、行选中态撤掉', unSel.cnt === '已选 2 位' && !unSel.on && !unSel.chk, unSel);

    const onOnly = await ev(`(function(){document.querySelector('#asbNone').click();var c0=document.querySelector('.ov-full #asbCount').textContent;document.querySelector('#asbOnOnly').click();var ov=document.querySelector('.ov-full');return {c0:c0,cnt:ov.querySelector('#asbCount').textContent,ids:[].slice.call(ov.querySelectorAll('.asb-cbox-row')).filter(function(x){return x.checked}).map(function(x){return x.getAttribute('data-cid')})};})()`);
    ok('B7 清空→仅开着：只勾上甲、丙（乙关着不勾）', onOnly.c0 === '已选 0 位' && onOnly.cnt === '已选 2 位' && onOnly.ids.indexOf(ids.b) < 0 && onOnly.ids.indexOf(ids.a) >= 0 && onOnly.ids.indexOf(ids.c) >= 0, onOnly);
    const offOnly = await ev(`(function(){document.querySelector('#asbOffOnly').click();var ov=document.querySelector('.ov-full');return {cnt:ov.querySelector('#asbCount').textContent,ids:[].slice.call(ov.querySelectorAll('.asb-cbox-row')).filter(function(x){return x.checked}).map(function(x){return x.getAttribute('data-cid')})};})()`);
    ok('B8 仅关着：只勾上乙', offOnly.cnt === '已选 1 位' && offOnly.ids.length === 1 && offOnly.ids[0] === ids.b, offOnly);

    const offRes = await ev(`(function(){
      document.querySelector('#asbAll').click();
      document.querySelector('#asbTurnOff').click();
      var ov=document.querySelector('.ov-full');
      return {cnt:ov.querySelector('#asbCount').textContent,
        a:XZ.asCfg('${ids.a}'),b:XZ.asCfg('${ids.b}'),c:XZ.asCfg('${ids.c}'),
        sum0:ov.querySelector('.asb-row small').textContent};
    })()`);
    ok('B9 一起改开关「全部关」：三位都关，概率/间隔/条数各自不动，摘要当场刷新',
      offRes.cnt === '已选 3 位' && !offRes.a.on && !offRes.b.on && !offRes.c.on &&
      offRes.a.pct === 20 && offRes.b.pct === 60 && offRes.c.pct === 70 &&
      offRes.b.minN === 1 && offRes.b.maxN === 3 && offRes.c.grpPct === 12 &&
      /^关 · /.test(offRes.sum0), offRes);

    const onRes = await ev(`(function(){
      var now=Date.now();
      ['${ids.a}','${ids.b}','${ids.c}'].forEach(function(c){XZ.data.asAt=XZ.data.asAt||{};XZ.data.asAt[c]=now-999999;});
      document.querySelector('#asbTurnOn').click();
      var at=XZ.data.asAt||{};
      return {on:[XZ.asCfg('${ids.a}').on,XZ.asCfg('${ids.b}').on,XZ.asCfg('${ids.c}').on],
        atFuture:[at['${ids.a}']>now,at['${ids.b}']>now,at['${ids.c}']>now]};
    })()`);
    ok('B10 「全部开」：三位都开，并从关改开的那几位把下一次钟排到未来', onRes.on.every(Boolean) && onRes.atFuture.every(Boolean), onRes);

    /* 只选丙，套统一参数；min>max 时自动拉平 */
    const paramRes = await ev(`(function(){
      document.querySelector('#asbNone').click();
      document.querySelector('.asb-cbox-row[data-cid="${ids.c}"]').click();
      document.querySelector('.asb-on[data-f="pct"]').click();
      document.querySelector('.asb-on[data-f="gap"]').click();
      document.querySelector('.asb-on[data-f="n"]').click();
      document.querySelector('.asb-on[data-f="grp"]').click();
      document.querySelector('#asbPct').value='88';
      document.querySelector('#asbMin').value='5'; document.querySelector('#asbMax').value='2';
      document.querySelector('#asbNMin').value='4'; document.querySelector('#asbNMax').value='2';
      document.querySelector('#asbGrp').value='33';
      document.querySelector('#asbApply').click();
      var ov=document.querySelector('.ov-full');
      return {a:XZ.asCfg('${ids.a}'),b:XZ.asCfg('${ids.b}'),c:XZ.asCfg('${ids.c}'),
        sumC:[].slice.call(ov.querySelectorAll('.asb-row')).filter(function(r){return r.getAttribute('data-cid')==='${ids.c}'})[0].querySelector('small').textContent};
    })()`);
    ok('B11 统一参数只套给所选（丙）：pct 88 / 间隔 5~5（min>max 拉平）/ 4~4 条 / 群 33%，开关仍开',
      paramRes.c.on === true && paramRes.c.pct === 88 && paramRes.c.minMin === 5 && paramRes.c.maxMin === 5 &&
      paramRes.c.minN === 4 && paramRes.c.maxN === 4 && paramRes.c.grpPct === 33 &&
      paramRes.a.pct === 20 && paramRes.a.minMin === 2 && paramRes.b.pct === 60 && paramRes.b.minN === 1 &&
      /^开 · 88% · 隔 5~5 分 · 一次 4~4 条 · 群 33%$/.test(paramRes.sumC), paramRes);

    /* 只勾「概率」：其余没勾的字段不能被覆盖 */
    const onlyPct = await ev(`(function(){
      document.querySelector('#asbNone').click();
      document.querySelector('.asb-cbox-row[data-cid="${ids.a}"]').click();
      document.querySelector('.asb-cbox-row[data-cid="${ids.b}"]').click();
      ['pct','gap','n','grp'].forEach(function(f){var el=document.querySelector('.asb-on[data-f="'+f+'"]');if(el.checked)el.click();});
      document.querySelector('.asb-on[data-f="pct"]').click();
      document.querySelector('#asbPct').value='45';
      document.querySelector('#asbApply').click();
      return {a:XZ.asCfg('${ids.a}'),b:XZ.asCfg('${ids.b}'),c:XZ.asCfg('${ids.c}')};
    })()`);
    ok('B12 只勾一项参数（概率 45）→ 只改甲、乙的概率，间隔/条数/落群/开关原样，丙不变',
      onlyPct.a.pct === 45 && onlyPct.b.pct === 45 && onlyPct.a.minMin === 2 && onlyPct.a.maxMin === 8 &&
      onlyPct.a.minN === 1 && onlyPct.a.maxN === 2 && onlyPct.a.grpPct === 5 &&
      onlyPct.b.minMin === 3 && onlyPct.b.minN === 1 && onlyPct.b.on === true &&
      onlyPct.c.pct === 88 && onlyPct.c.grpPct === 33, onlyPct);

    const clampRes = await ev(`(function(){
      var n = XZ.asBatchApply(['${ids.a}','${ids.g}','nope'], {pct:999,minMin:0,maxMin:-5,minN:99,maxN:0,grpPct:300});
      var a = XZ.asCfg('${ids.a}'), g = XZ.asCfg('${ids.g}');
      return {n:n,a:a,gone:g.pct===1&&g.minMin===1&&g.maxMin===1&&g.minN===1&&g.maxN===1&&g.grpPct===0};
    })()`);
    ok('B13 core 批量入口夹值：pct/落群 100、间隔 1~1、条数 5~5（min 抬 max）；群与不存在 id 跳过只算 1 位',
      clampRes.n === 1 && clampRes.a.pct === 100 && clampRes.a.minMin === 1 && clampRes.a.maxMin === 1 &&
      clampRes.a.minN === 5 && clampRes.a.maxN === 5 && clampRes.a.grpPct === 100 && clampRes.gone, clampRes);

    /* 320 窄屏不横溢 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: true });
    await sleep(250);
    const narrow = await ev(`(function(){var ov=document.querySelector('.ov-full');var bd=ov&&ov.querySelector('.sheet-bd');return {doc:document.documentElement.scrollWidth,win:window.innerWidth,bd:bd?bd.scrollWidth:0,bdw:bd?bd.clientWidth:0};})()`);
    ok('B14 320 窄屏不横溢（文档与面板都收在屏内）', narrow.doc <= 320 && narrow.bd <= narrow.bdw + 1, narrow);
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await sleep(200);

    ok('B15 全程无控制台异常', errors.length === 0, errors.slice(0, 5));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv && srv.close(); } catch (e) {}
    await sleep(500);
  }
  console.log('\n' + pass + '/' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
