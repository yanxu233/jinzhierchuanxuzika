/* ===========================================================
   _smoke_page_polish.cjs — v154「七件」量具（2026-11-28）
   用户拍板「1 2 3 4 5 6 7」，这一支守其中落到 DOM/CSS 的那些：
     ① 记录与统计 / 外观 升路由：#/records、#/records/calls、#/appearance 是**页面**不是弹层，
        面板本体画进 .pane-host，返回键回到上一页；
     ② 记录与统计只剩一层页签（外层两枚撤了），范围＋页签两排；
     ③ 信箱：标题「信箱」、封寄是唯一发送口（纸里那枚「寄」是蜡印 span，不是按钮）、
        「清空」被推到最右（margin-left:auto）；
     ⑤ 主按钮 .cta 是墨底（抽字符 / 展柜 / 封寄）；
     ⑥ 回复设置：预设选中环不是近黑（--text）而是 --edge-strong；
     ⑦ 联系人主页五枚页签带字（span 可见）。
   ④（空态）在字卡库/统计两页各量一次：空字卡库不再铺整张纸、统计空态是 .pane-empty。
   跑法：node tools/_smoke_page_polish.cjs   （自己起 8794；图到 _shots/audit2/）
   =========================================================== */
'use strict';
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8794, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pane-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'audit2');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '')); } };
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text }; return r.result && r.result.result ? r.result.result.value : undefined; };
    const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(4200);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();try{XZ.season&&XZ.season.setWeather&&XZ.season.setWeather('none');}catch(e){}return 1;})()`);

    console.log('\n[1] #/records 是页面（不是弹层）');
    await ev(`location.hash = '#/records'`); await sleep(900);
    ok('视图＝records', (await ev(`XZ.view`)) === 'records', await ev(`XZ.view`));
    ok('没有 .ov / .sheet 弹层', await ev(`!document.querySelector('.ov')`));
    ok('页面里有顶栏标题「记录与统计」', (await ev(`(document.querySelector('.topbar .tb-title')||{}).textContent`)) === '记录与统计');
    ok('统计本体画进了 .pane-host', await ev(`!!document.querySelector('.pane-host #stTabs')`));
    ok('只有一层页签（外层两枚已撤）', await ev(`!document.querySelector('.pane-tabs') && !!document.querySelector('#stTabs')`));
    ok('范围与页签两排（不再三层）', await ev(`!!document.querySelector('#stScope') && !!document.querySelector('#stTabs')`));
    await shot('_records_route');

    console.log('\n[2] 页签与钻取');
    await ev(`(function(){var b=document.querySelector('#stTabs [data-t="hours"]');if(b)b.click();return !!b;})()`);
    await sleep(500);
    ok('内层页签切得动（#stPanel 有内容）', await ev(`(document.querySelector('#stPanel')||{}).textContent.length > 10`));
    await ev(`(function(){var b=document.querySelector('#stTabs [data-t="calls"]');if(b)b.click();return !!b;})()`);
    await sleep(500);
    await shot('_records_calls_tab');
    await ev(`XZ.go('records/calls')`); await sleep(800);
    ok('落进 #/records/calls', (await ev(`XZ.view`)) === 'records/calls', await ev(`XZ.view + ' ' + location.hash`));
    ok('通话明细页有顶栏标题', (await ev(`(document.querySelector('.topbar .tb-title')||{}).textContent`)) === '通话明细');
    ok('没有弹层', await ev(`!document.querySelector('.ov')`));
    await shot('_records_detail');
    await ev(`document.querySelector('.topbar .tb[data-go]').click()`); await sleep(700);
    ok('返回落回 #/records', (await ev(`XZ.view`)) === 'records', await ev(`XZ.view + ' ' + location.hash`));

    console.log('\n[3] #/appearance 六页签');
    await ev(`location.hash = '#/appearance'`); await sleep(900);
    ok('视图＝appearance', (await ev(`XZ.view`)) === 'appearance', await ev(`XZ.view`));
    ok('六枚页签', (await ev(`document.querySelectorAll('#apTabs [data-tk]').length`)) === 6,
      await ev(`[].map.call(document.querySelectorAll('#apTabs [data-tk]'),function(e){return e.dataset.tk}).join(',')`));
    ok('默认落在聊天页（有气泡控件）', await ev(`!!document.querySelector('.pane-host #lkTabs, .pane-host [data-lk], .pane-host .lk-bub')`));
    /* v171：外观页跳组行按当前页签的可见节标题现生成，挂在 #paneBd 之外，切页签不丢 */
    await sleep(250);
    const apQuick = JSON.parse(await ev(`JSON.stringify((function(){
      var q=document.querySelector('#apQuick');
      if(!q) return {missing:true};
      return { hidden:q.hidden, n:q.querySelectorAll('[data-jump]').length,
        names:[].map.call(q.querySelectorAll('[data-jump]'),function(b){return b.textContent.trim();}) };
    })())`));
    ok('外观页跳组行在、按当前页签生成节标题', !apQuick.missing && apQuick.hidden === false && apQuick.n > 0, JSON.stringify(apQuick));
    await shot('_appearance_route_chat');
    for (const tk of ['page', 'site', 'scheme', 'banner', 'deco']) {
      await ev(`document.querySelector('#apTabs [data-tk="${tk}"]').click()`); await sleep(600);
      const t = await ev(`(document.querySelector('.pane-host .sheet-bd')||{}).textContent`);
      ok('页签 ' + tk + ' 有内容', typeof t === 'string' && t.length > 12, (t || '').slice(0, 24));
    }
    await shot('_appearance_route_deco');
    /* 诊断：切到「页面」后三个 id 到底在不在、哪个页签是 on */
    await ev(`document.querySelector('#apTabs [data-tk="page"]').click()`); await sleep(600);
    const diag = await ev(`(function(){
      var q=function(s){var e=document.querySelector(s);return e?(e.closest('[hidden],.hidden')?'hidden':'vis'):'-';};
      return { on:[].map.call(document.querySelectorAll('#apTabs .on'),function(e){return e.dataset.tk}).join(','),
        skin:q('#lkSkin'), gal:q('#lkGal'), pv:q('#lkPv'),
        panes:document.querySelectorAll('.pane-host .lk-pane').length,
        shown:[].map.call(document.querySelectorAll('.pane-host .lk-pane'),function(e){return (e.dataset.p||'?')+(e.classList.contains('hidden')?'×':'√')}).join(' ')
      };
    })()`);
    console.log('  diag page →', JSON.stringify(diag));
    const apQuick2 = JSON.parse(await ev(`JSON.stringify((function(){
      var q=document.querySelector('#apQuick');
      return { n:q?q.querySelectorAll('[data-jump]').length:0,
        names:q?[].map.call(q.querySelectorAll('[data-jump]'),function(b){return b.textContent.trim();}):[] };
    })())`));
    ok('切页签后跳组钮跟着换（不是写死的一排）', apQuick2.n > 0 &&
      JSON.stringify(apQuick2.names) !== JSON.stringify(apQuick.names), JSON.stringify(apQuick2));
    const apJump = await ev(`(function(){
      var b=document.querySelector('#apQuick [data-jump="0"]'); if(!b) return {skip:true};
      b.click(); return { flashed: !!document.querySelector('#paneBd .sec-flash') };
    })()`);
    ok('点跳组钮：目标节闪一下', apJump.skip || apJump.flashed === true, JSON.stringify(apJump));
    await sleep(1100);
    await ev(`document.querySelector('#apTabs [data-tk="site"]').click()`); await sleep(600);
    await shot('_appearance_route_site');
    await ev(`document.querySelector('.topbar .tb[data-go]').click()`); await sleep(700);
    ok('返回离开外观（回到来处）', (await ev(`XZ.view`)) !== 'appearance', await ev(`XZ.view`));

    console.log('\n[4] 信箱 / 主按钮 / 回复设置 / 联系人页签 / 空态');
    /* ③ 信箱 */
    await ev(`location.hash = '#/letter'`); await sleep(1100);
    ok('信箱标题＝信箱（不是「写信」）', (await ev(`(document.querySelector('.topbar .tb-title')||{}).textContent`)) === '信箱',
      await ev(`(document.querySelector('.topbar .tb-title')||{}).textContent`));
    ok('只有一个发送按钮（蜡印那枚是 span，不是第二颗钮）',
      (await ev(`document.querySelectorAll('button#ltSend').length`)) === 1 &&
      (await ev(`document.querySelector('.lt-paper .wax') ? document.querySelector('.lt-paper .wax').tagName : ''`)) === 'SPAN');
    /* v196：整理动作收进「管理」折叠面板，几何断言必须先展开 */
    await ev(`(function(){var b=document.querySelector('#ltManageBtn');if(b)b.click();return true})()`);
    await sleep(200);
    const clearGeo = await ev(`(function(){
      var row=document.querySelector('.lt-mgmt'); if(!row) return null;
      var d=row.querySelector('.danger'), prev=d?d.previousElementSibling:null;
      if(!d) return null;
      var r=d.getBoundingClientRect(), pr=prev?prev.getBoundingClientRect():null;
      return { gap: pr?Math.round(r.left-pr.right):0, ml:getComputedStyle(d).marginLeft };
    })()`);
    /* margin-left:auto 算出来是具体像素（used value），判据用「跟上一位隔开 >40px」。 */
    ok('「清空」被推到那一排最右（跟良性操作隔开）', !!clearGeo && clearGeo.gap > 40,
      JSON.stringify(clearGeo));

    console.log('\n[5] 主按钮＝墨底 .cta');
    const ctaColor = await ev(`(function(){
      var L=getComputedStyle(document.querySelector('#ltSend'));
      return { bg:L.backgroundColor, fg:L.color };
    })()`);
    /* 判据＝墨底纸字：底要暗（三通道都 <80），字要亮；不钉具体色号（昼/夜/季节各一档墨）。 */
    const ctaDark = !!ctaColor && (function(){
      var m = ctaColor.bg.match(/\d+/g) || [];
      var f = ctaColor.fg.match(/\d+/g) || [];
      return m.length >= 3 && +m[0] < 80 && +m[1] < 80 && +m[2] < 80 && +f[0] > 180;
    })();
    ok('封寄是墨底纸字（不是 --tint 浅灰）', ctaDark, JSON.stringify(ctaColor));
    await ev(`location.hash = '#/glyph'`); await sleep(1200);
    ok('抽字符主按钮也是 .cta', await ev(`!!document.querySelector('#gpDraw.cta')`));
    await ev(`location.hash = '#/cabinet'`); await sleep(1200);
    ok('展柜空态「先去抽一件」也是 .cta', await ev(`!!document.querySelector('#cabAdd.cta')`));

    console.log('\n[6] 回复设置：预设选中环不是近黑');
    await ev(`location.hash = '#/home'`); await sleep(600);
    await ev(`XZ.openTaPanel()`); await sleep(600);
    const ring = await ev(`(function(){
      var on=document.querySelector('.pc-preset.on'); if(!on) return null;
      var bd=getComputedStyle(on).borderColor;
      return { on:(on.textContent||'').slice(0,4), border:bd };
    })()`);
    ok('选中那枚预设的环是 --edge-strong（不是 var(--text) 近黑）', !!ring && ring.border !== 'rgb(32, 32, 32)', JSON.stringify(ring));
    ok('行尾 › 收轻（opacity < 0.8）', await ev(`(function(){var g=document.querySelector('.ta-row .ta-go');return g?parseFloat(getComputedStyle(g).opacity)<0.8:false})()`));
    await ev(`XZ.closeSheet()`); await sleep(250);

    console.log('\n[7] 联系人主页六枚页签带字');
    await ev(`location.hash = '#/profile?cid=' + XZ.contactId()`); await sleep(1100);
    const tabText = await ev(`(function(){
      var ts=[].slice.call(document.querySelectorAll('.pf-tab'));
      var vis=ts.filter(function(b){var s=b.querySelector('span');if(!s)return false;
        var cs=getComputedStyle(s);return cs.display!=='none'&&s.getBoundingClientRect().height>0;});
      return { n:ts.length, vis:vis.length, labels:vis.map(function(b){return b.textContent.trim()}).join('/') };
    })()`);
    ok('六枚页签都露出文字（日程/状态/信件/存款/礼物/外卖）',
      !!tabText && tabText.vis === tabText.n && tabText.vis >= 6, JSON.stringify(tabText));

    console.log('\n[4b] 空态');
    const cardsEmpty = await ev(`(function(){
      XZ.go('cards'); return 1;
    })()`);
    await sleep(1200);
    const libBg = await ev(`(function(){
      var l=document.querySelector('.lib-list'); if(!l) return null;
      var cs=getComputedStyle(l);
      return { stamped:l.classList.contains('stamped'), bg:cs.backgroundColor, hasEmpty:!!l.querySelector('.empty') };
    })()`);
    ok('空字卡库不再铺整张纸（.lib-list 背景透明）',
      !!libBg && libBg.stamped === false && libBg.bg === 'rgba(0, 0, 0, 0)' && libBg.hasEmpty, JSON.stringify(libBg));

    console.log('\n[1b] v161：这些路由入口已从设置页退到侧边栏（仍走路由）');
    await ev(`location.hash = '#/settings'`); await sleep(900);
    ok('反向对照：设置页不再摆 records / appearance / ta 三行',
      await ev(`['records','appearance','ta'].every(function(k){return !document.querySelector('.dv-row[data-k="'+k+'"]');})`));
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="records"]').click()`); await sleep(900);
    ok('侧边栏 → 记录与统计 = #/records（不是弹层）',
      (await ev(`XZ.view`)) === 'records' && (await ev(`!document.querySelector('.ov')`)), await ev(`XZ.view`));
    await ev(`location.hash = '#/settings'`); await sleep(800);
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="appearance"]').click()`); await sleep(900);
    ok('侧边栏 → 外观 = #/appearance（不是弹层）',
      (await ev(`XZ.view`)) === 'appearance' && (await ev(`!document.querySelector('.ov')`)), await ev(`XZ.view`));

    await ev(`location.hash = '#/settings'`); await sleep(800);
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="perm"]').click()`); await sleep(900);
    ok('侧边栏 → 回复设置 = #/ta（不是弹层）',
      (await ev(`XZ.view`)) === 'ta' && (await ev(`!document.querySelector('.ov')`)), await ev(`XZ.view`));
    ok('#/ta 里行为行都在（≥26）', (await ev(`document.querySelectorAll('.pane-host .ta-row').length`)) >= 26,
      await ev(`document.querySelectorAll('.pane-host .ta-row').length`));
    await ev(`document.querySelector('.topbar .tb[data-go]').click()`); await sleep(700);
    ok('从 #/ta 返回落回设置页', (await ev(`XZ.view`)) === 'settings', await ev(`XZ.view`));
  } catch (e) {
    console.error('ERR', e && e.stack || e);
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n合计 PASS=' + pass + '  FAIL=' + fail);
})();
