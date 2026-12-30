/* ===========================================================
   _smoke_user_7fix.cjs — 2026-12-31 用户七项反馈
   1 卡顿/按键：html,body touch-action:manipulation、swipe-nav 零布局粗筛、天气层减量/藏
   2 站内字号：settings.uiFont + body zoom + 设置目录行/面板
   3 进分组列表回到开头（scrollTop=0）
   4 导入言字卡专属字卡可选定绑给谁 + ordOwners/ordContacts 读取
   5 跨组查重每句可选「合并到哪一组」
   6 组内排序：▲▼ 上移下移钮立即可用
   7 网页浮窗小球态不再叠出陪伴层（.wf--ball .wf-comp 藏掉）
   源码；运行期源码＋XZ_SERVE=dist 双跑。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8836;
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-7fix-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  console.log('\n=== A. 源码 / 样式 ===');
  const vc = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cardio = fs.readFileSync(path.join(ROOT, 'js/cardio.js'), 'utf8');
  const swipe = fs.readFileSync(path.join(ROOT, 'js/swipe-nav.js'), 'utf8');
  const winterJs = fs.readFileSync(path.join(ROOT, 'js/winter.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  ok('1 卡顿：touch-action 全局 manipulation + swipe-nav 零布局粗筛 + 雪片减量',
    /html,body\{touch-action:manipulation\}/.test(css) &&
    /vw > 0 && x > EDGE \+ 2 && x < vw - EDGE - 2/.test(swipe) &&
    /return night\(\) \? 8 : 12;/.test(winterJs) &&
    /contain:layout style paint/.test(css));
  ok('2 站内字号：core 默认 uiFont:100、apply/set/panel/目录行/英文',
    /uiFont: 100/.test(core) && /XZ\.uiFontApply/.test(app) &&
    /XZ\.openUiFontPanel/.test(app) && /k: 'uifont'/.test(app) &&
    /'站内字号': 'Interface font size'/.test(en));
  ok('3 进分组：paint() 进组 scrollTop=0 双补（不抢 st.focus）',
    /var enteringGroup = !!\(st\.gid && st\.gid !== lastGid\)/.test(vc) &&
    /if \(enteringGroup && !focusPick\)/.test(vc) &&
    /bodyEl\.scrollTop = 0/.test(vc));
  ok('4 导入专属：cardio 读 ordOwners/ordContacts、导入页绑给谁+预览标绑给',
    /ordOwners/.test(cardio) && /ordContacts/.test(cardio) &&
    /fromMochiLib\(data\.ccOwn, 'own', res\.skipped, ordOwners\)/.test(cardio) &&
    /im-ownbox/.test(vc) && /imOwnerCid/.test(vc) && /imAliasOwner/.test(vc) &&
    /绑给 /.test(vc));
  ok('5 跨组查重：目标组下拉 + 按所选组保留第一处',
    /data-xdt=/.test(vc) && /lib-xd-target/.test(css) &&
    /if \(e\.occ\[fi\]\.g\.id === tg\)/.test(vc) && /合并到「/.test(vc));
  ok('6 排序：▲▼ 上移下移钮 + moveByIndex + 排序提示',
    /data-lg-move="up"/.test(vc) && /data-lg-move="down"/.test(vc) &&
    /function moveByIndex/.test(vc) && /排序中：点卡片右侧 ▲▼/.test(vc));
  ok('7 小球：·wf--ball .wf-comp 隐藏（不再叠出陪伴层）',
    /\.wf--ball \.wf-comp\{display:none!important\}/.test(css));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let k = 0; k < 80; k++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let k = 0; k < 80 && !devPort; k++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let k = 0; k < 40; k++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' + String((d && d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error :: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 6000);
      while (Date.now() < end) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(120);
      }
      return false;
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    await waitFor(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`, 15000);
    await ev(`if (XZ.gate && XZ.gate.open) XZ.gate.open(); XZ.splash && XZ.splash.hide && XZ.splash.hide();`);
    await waitFor(`(function(){var b=document.getElementById('boot');if(!b)return true;var cs=getComputedStyle(b);return cs.pointerEvents==='none'||cs.display==='none'||cs.visibility==='hidden';})()`, 12000);
    await sleep(900);
    for (let k = 0; k < 24; k++) {
      const had = await ev(`(function(){
        var x=document.querySelector('.hello-x'); if(x){x.click();return true;}
        var o=document.querySelector('.hello-ok'); if(o){o.click();return true;}
        var bs=[].slice.call(document.querySelectorAll('button'));
        var b=bs.filter(function(x){var t=(x.textContent||'').trim();return t==='先不用'||t==='别再问我';})[0];
        if(b){b.click();return true;}
        return !!document.querySelector('.hello,.confirm');
      })()`);
      await sleep(220);
      if (!had) break;
    }
    await sleep(300);

    console.log('\n=== B. 1 卡顿 / 2 站内字号 / 7 小球 ===');
    const perf = JSON.parse(await ev(`JSON.stringify((function(){
      var h=getComputedStyle(document.documentElement), b=getComputedStyle(document.body);
      var d=document.createElement('div');
      d.className='wf wf--ball wf--watch';
      d.innerHTML='<div class="wf-ball"><span class="wf-ava"></span><span class="wf-badge">1</span></div><div class="wf-comp"><span class="wf-comp-ava"><span class="wf-ava"></span></span><span class="wf-badge">1</span></div>';
      document.body.appendChild(d);
      var comp=getComputedStyle(d.querySelector('.wf-comp')).display;
      var ball=getComputedStyle(d.querySelector('.wf-ball')).display;
      d.remove();
      return { hta:h.touchAction, bta:b.touchAction, comp:comp, ball:ball };
    })())`));
    ok('1 html/body touch-action:manipulation（禁双击缩放/点击延迟）', perf.hta === 'manipulation' && perf.bta === 'manipulation', JSON.stringify(perf));
    ok('7 小球态 .wf-comp 不显示、.wf-ball 照常显示', perf.comp === 'none' && perf.ball === 'flex', JSON.stringify(perf));

    await ev(`(function(){
      var cs = XZ.data.contacts;
      cs[0].name = '联系人甲';
      cs.push({id:'cz_b',name:'联系人乙',sign:'',avatar:'',gender:''});
      cs.push({id:'cz_c',name:'联系人丙',sign:'',avatar:'',gender:''});
      if (!XZ.data.chats['cz_b']) XZ.data.chats['cz_b'] = {id:'cz_b',msgs:[]};
      if (!XZ.data.chats['cz_c']) XZ.data.chats['cz_c'] = {id:'cz_c',msgs:[]};
      XZ.data.activeChat = cs[0].id;
      XZ.data.settings.uiFont = 100;
      XZ.flush && XZ.flush();
    })()`);
    await ev(`XZ.go('settings')`);
    await waitFor(`!!document.querySelector('.view.stpage')`, 6000);
    await sleep(400);
    const rowHas = await ev(`!!document.querySelector('.dv-row[data-k="uifont"]')`);
    ok('2 设置目录有「站内字号」行（带 100% 摘要）',
      rowHas && /站内字号/.test(await ev(`document.querySelector('.dv-row[data-k="uifont"]').textContent`)) &&
      /100%/.test(await ev(`document.querySelector('.dv-row[data-k="uifont"] .dl small').textContent`)));
    await ev(`document.querySelector('.dv-row[data-k="uifont"]').click()`);
    await waitFor(`!!document.querySelector('#uiFontRange')`, 5000);
    await sleep(250);
    await ev(`(function(){var r=document.querySelector('#uiFontRange');r.value='115';r.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(250);
    const uf = JSON.parse(await ev(`JSON.stringify({zoom:document.body.style.zoom, set:XZ.data.settings.uiFont, val:document.querySelector('#uiFontVal').textContent})`));
    ok('2 拖动站内字号到 115%：body zoom=1.15、写进存档、读数同步',
      uf.zoom === '1.15' && uf.set === 115 && uf.val === '115%', JSON.stringify(uf));
    await ev(`(function(){var b=document.querySelector('#uiFontPre [data-uif="100"]');b.click();})()`);
    await sleep(200);
    const uf0 = JSON.parse(await ev(`JSON.stringify({zoom:document.body.style.zoom, set:XZ.data.settings.uiFont})`));
    ok('2 点「标准」回 100%：zoom 清掉', uf0.zoom === '' && uf0.set === 100, JSON.stringify(uf0));
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    await ev(`XZ.go('cards')`);
    await waitFor(`!!document.querySelector('.lib-brow')`, 8000);
    await sleep(400);

    console.log('\n=== C. 3 进分组回顶 / 6 排序上下移 ===');
    await ev(`(function(){
      var gs = XZ.data.groups = [];
      for (var i=0;i<22;i++) {
        var cards=[];
        if (i===12) { for (var j=0;j<30;j++) cards.push('组十二的字卡 '+j); }
        else cards.push('别的组 '+i);
        gs.push({id:'gt'+i, name:'测试组 '+i, category:'主字卡', scope:'public', contactId:'', cards:cards});
      }
      XZ.flush && XZ.flush();
    })()`);
    await ev(`XZ.go('home')`);
    await waitFor(`!document.querySelector('.view.lib')`, 6000);
    await ev(`XZ.go('cards')`);
    await waitFor(`!!document.querySelector('.lib-brow[data-g="gt12"]')`, 8000);
    await sleep(500);
    const scrollRes = JSON.parse(await ev(`(function(){
      var b=document.getElementById('libBody');
      b.scrollTop = 500;
      var before = b.scrollTop;
      var rows=[].slice.call(document.querySelectorAll('.lib-brow'));
      var hit=rows.filter(function(r){return r.dataset.g==='gt12';})[0] || rows[12];
      hit.click();
      return JSON.stringify({before:before});
    })()`));
    await sleep(350);
    const g13 = JSON.parse(await ev(`JSON.stringify((function(){var b=document.getElementById('libBody');return {gid:(document.querySelector('.lib-name')||{}).value||'', scroll:b.scrollTop, cards:document.querySelectorAll('.lib-card').length};})())`));
    ok('3 列表滑到 500 后点进组：组详情 scrollTop 回到 0（从开头看）',
      scrollRes.before > 200 && g13.cards === 30 && g13.scroll === 0, JSON.stringify({ before: scrollRes.before, g13: g13 }));

    await ev(`document.querySelector('[data-lg-act="sort"]').click()`);
    await sleep(400);
    const st = JSON.parse(await ev(`JSON.stringify((function(){
      var mv=[].slice.call(document.querySelectorAll('[data-lg-move]'));
      var ups=mv.filter(function(b){return b.dataset.lgMove==='up';});
      var dns=mv.filter(function(b){return b.dataset.lgMove==='down';});
      return {
        ups:ups.length, dns:dns.length,
        firstUpDisabled: ups[0] && ups[0].disabled,
        lastDownDisabled: dns[dns.length-1] && dns[dns.length-1].disabled,
        tip: (document.querySelector('.lib-tips')||{}).textContent||'',
        grips: document.querySelectorAll('.lg-grip').length
      };
    })())`));
    ok('6 按下排序：每张卡出现 ▲▼ 两钮（首张▲灰、末张▼灰）＋把手与提示',
      st.ups === 30 && st.dns === 30 && st.firstUpDisabled && st.lastDownDisabled && st.grips === 30 && /排序中/.test(st.tip), JSON.stringify(st));
    await ev(`document.querySelector('[data-lg-move="down"][data-i="0"]').click()`);
    await sleep(400);
    const ord1 = await ev(`JSON.stringify([].slice.call(document.querySelectorAll('.lib-card .tx')).slice(0,2).map(function(x){return x.textContent}))`);
    ok('6 点第 1 张 ▼：立刻换到第 2 位并落库',
      /组十二的字卡 1/.test(ord1) && /组十二的字卡 0/.test(ord1) && (await ev(`XZ.groupById('gt12').cards[1]`) === '组十二的字卡 0'), ord1);
    await ev(`document.querySelector('[data-lg-move="up"][data-i="1"]').click()`);
    await sleep(350);
    ok('6 点第 2 张 ▲：换回原位', await ev(`XZ.groupById('gt12').cards[0]`) === '组十二的字卡 0');
    await ev(`document.querySelector('[data-lg-act="sort"]').click()`);
    await sleep(300);

    console.log('\n=== D. 5 跨组查重可选目标组 ===');
    await ev(`(function(){
      var gs = XZ.data.groups = [
        {id:'gd1',name:'查重甲',category:'主字卡',scope:'public',contactId:'',cards:['重复的一句','只有甲']},
        {id:'gd2',name:'查重乙',category:'主字卡',scope:'public',contactId:'',cards:['重复的一句','只有乙']}
      ];
      XZ.flush && XZ.flush();
      XZ.go('home'); XZ.go('cards');
    })()`);
    await waitFor(`!!document.querySelector('.lib-brow')`, 8000);
    await sleep(400);
    await ev(`document.querySelector('.lib-bar [data-act="more"]').click()`);
    await sleep(300);
    await ev(`(function(){var b=document.querySelector('.ov [data-a="dup"]'); if(b) b.click();})()`);
    await waitFor(`!!document.querySelector('#xdList')`, 5000);
    await sleep(350);
    const xd0 = JSON.parse(await ev(`JSON.stringify((function(){
      var s=document.querySelector('#xdList .lib-xd-target');
      return { sel:!!s, opts:s?[].slice.call(s.options).map(function(o){return o.value+':'+o.textContent}):[], txt:document.querySelector('#xdList').textContent };
    })())`));
    ok('5 查重行有「合并到哪一组」下拉，列出两个组、默认第一处',
      xd0.sel && xd0.opts.length === 2 && /留：「查重甲」/.test(xd0.txt), JSON.stringify(xd0.opts));
    await ev(`(function(){var s=document.querySelector('#xdList .lib-xd-target'); s.value='gd2'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(300);
    const xd1 = await ev(`document.querySelector('#xdList').textContent`);
    ok('5 下拉改选「查重乙」：行内「留：」跟着挪到查重乙',
      /留：「查重乙」/.test(xd1) && !/留：「查重甲」/.test(xd1), xd1.slice(0, 120));
    await ev(`(function(){var c=document.querySelector('#xdList .xp-ck'); c.checked=true; c.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(250);
    await ev(`document.querySelector('#xdMerge').click()`);
    await sleep(300);
    await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('.ov .confirm, .confirm button'));var b=[].slice.call(document.querySelectorAll('.confirm button')).filter(function(x){return /并掉/.test(x.textContent);})[0]; if(b) b.click();})()`);
    await sleep(500);
    const after = JSON.parse(await ev(`JSON.stringify({g1:XZ.groupById('gd1').cards, g2:XZ.groupById('gd2').cards})`));
    ok('5 并掉后：保留在所选「查重乙」组，查重甲那一张拿掉',
      after.g2.indexOf('重复的一句') >= 0 && after.g1.indexOf('重复的一句') < 0, JSON.stringify(after));
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    console.log('\n=== E. 4 导入专属字卡绑定 ===');
    const readOwn = await ev(`(function(){
      var r = XZ.io && XZ.io.read;
      if (!r) return 'no-io';
      var a = XZ.io.read(JSON.stringify({app:'mochi-ccfull', data:{ccOwn:{text:[['外专甲',['卡一']]]}}, ordOwners:{text:['cz_c']}}));
      var b = XZ.io.read(JSON.stringify({app:'mochi-ccfull', data:{ccOwn:{text:[['外专乙',['卡二']]]}}, ordContacts:{'外专乙\\u0001主字卡':'cz_b'}}));
      return JSON.stringify({ a:a.groups.own[0].contactId, b:b.groups.own[0].contactId });
    })()`);
    ok('4 cardio 读入 ordOwners / ordContacts 的专属归属',
      readOwn === JSON.stringify({ a: 'cz_c', b: 'cz_b' }), String(readOwn));

    await ev(`XZ.go('home'); XZ.go('cards')`);
    await waitFor(`!!document.querySelector('.lib-brow')`, 8000);
    await sleep(300);
    await ev(`document.querySelector('.lib-bar [data-act="more"]').click()`);
    await sleep(300);
    await ev(`(function(){var b=document.querySelector('.ov [data-a="import"]'); if(b) b.click();})()`);
    await waitFor(`!!document.querySelector('#imText')`, 5000);
    await sleep(250);
    await ev(`(function(){
      var ta=document.querySelector('#imText');
      ta.value=JSON.stringify({groups:[
        {name:'言专组',category:'主字卡',scope:'own',contactId:'foreign-x',cards:['专属的一句话','第二句']},
        {name:'言专组二',category:'主字卡',scope:'own',contactId:'foreign-y',cards:['第三句']}
      ]});
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#imGo').click();
    })()`);
    await waitFor(`!!document.querySelector('#imOwnSel') && !document.querySelector('#imOwnBox').hidden`, 5000);
    await sleep(300);
    const own0 = JSON.parse(await ev(`JSON.stringify((function(){
      var s=document.querySelector('#imOwnSel');
      return { opts:[].slice.call(s.options).map(function(o){return o.value+':'+o.textContent;}), val:s.value,
        rowSels: document.querySelectorAll('#imPrevList .im-row-own').length,
        row: document.querySelector('#imPrevList .xp-row') ? document.querySelector('#imPrevList').textContent : '' };
    })())`));
    ok('4 导入别的站专属组：出现「专属字卡绑给谁」下拉（3 位联系人）、每组行内各有绑定下拉',
      own0.opts.length === 3 && own0.opts.some(x => x.indexOf('cz_b:联系人乙') === 0) &&
      /绑给 联系人/.test(own0.row) && own0.rowSels === 2, JSON.stringify(own0));
    await ev(`(function(){var s=document.querySelector('#imOwnSel'); s.value='cz_b'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(300);
    const own1 = JSON.parse(await ev(`JSON.stringify((function(){
      var sels=[].slice.call(document.querySelectorAll('#imPrevList .im-row-own'));
      return { vals:sels.map(function(x){return x.value;}), txt:document.querySelector('#imPrevList').textContent };
    })())`));
    ok('4 全局改选联系人乙：各组行内下拉都跟到 cz_b',
      own1.vals.length === 2 && own1.vals.every(v => v === 'cz_b') && /绑给 联系人乙/.test(own1.txt), JSON.stringify(own1));
    /* 逐组改绑：第二组单独改给联系人丙 */
    await ev(`(function(){
      var sels=[].slice.call(document.querySelectorAll('#imPrevList .im-row-own'));
      sels[1].value='cz_c';
      sels[1].dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await sleep(300);
    const own2 = JSON.parse(await ev(`JSON.stringify([].slice.call(document.querySelectorAll('#imPrevList .im-row-own')).map(function(x){return x.value;}))`));
    ok('4 逐组改绑：第二组单独改给联系人丙，第一组仍是联系人乙',
      own2.length === 2 && own2[0] === 'cz_b' && own2[1] === 'cz_c', JSON.stringify(own2));
    await ev(`(function(){var b=document.querySelector('#imAct [data-sc="all"]'); if(b) b.click();})()`);
    await waitFor(`!document.querySelector('.ov')`, 8000);
    await sleep(300);
    const impRes = JSON.parse(await ev(`JSON.stringify((function(){
      function one(nm){var g=XZ.groups().filter(function(x){return x.name===nm;})[0];return g?{scope:g.scope,contactId:g.contactId,cards:g.cards.length}:null;}
      return { a:one('言专组'), b:one('言专组二') };
    })())`));
    ok('4 导进来后按组绑定：「言专组」→乙（cz_b）、「言专组二」→丙（cz_c），不绑到当前会话那位',
      impRes.a && impRes.b && impRes.a.scope === 'own' && impRes.a.contactId === 'cz_b' && impRes.a.cards === 2 &&
      impRes.b.scope === 'own' && impRes.b.contactId === 'cz_c' && impRes.b.cards === 1, JSON.stringify(impRes));

    const realErr = errors.filter(e => e.indexOf('favicon') < 0);
    ok('全程无 JS 异常', realErr.length === 0, realErr.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.stack || e));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
