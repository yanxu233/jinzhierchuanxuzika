/* ===========================================================
   _smoke_lib_ref_v4.cjs — 按《字卡库美化参考-v4.html》落进正式页（2026-12-30）
   覆盖：首字徽章（置顶墨底）· 新建分组加号方块 · TA 取卡比例条＋图例＋调整 ·
        组详情图标工具轨 / 设置齿轮 / 编辑删除带图标 / 操作提示两行 ·
        批量模式：顶部已选 N 张＋全选＋完成、墨色圆勾（无旧 ✓ 前缀）、
        底部悬浮操作坞（全选/停用/恢复/移出/复制/删除）六钮、320 不横溢。
   静态读源码；运行期源码＋XZ_SERVE=dist 双跑。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8835;
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-refv4-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  console.log('\n=== A. 源码 / 样式（v561） ===');
  const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const i = css.lastIndexOf('===================== v561 · 按参考稿 v4');
  const tail = i > 0 ? css.slice(i) : '';
  ok('v561 段在位', i > 0);
  ok('分组行：首字徽章 + 新建分组加号方块',
    /lib-tile/.test(src) && /lib-newplus/.test(src) &&
    /\.lib-brow \.lib-tile\{[\s\S]{0,120}width:36px/.test(tail) && /\.lib-tile\.ink\{[\s\S]{0,80}var\(--ink-fill\)/.test(tail));
  ok('TA 取卡：比例条 + 图例 + 调整',
    /lb-track/.test(src) && /lb-seg/.test(src) && /class="lib-go">调整/.test(src) &&
    /\.lib-pctbtn\{[\s\S]{0,180}grid-template-areas:"k track go"/.test(tail));
  ok('组详情图标：设置齿轮 + 工具轨图标 + 编辑删除带图标',
    /\.lib-gmeta \.set::before\{[\s\S]{0,300}mask:url/.test(tail) &&
    /\.lib-lgacts:not\(\.lib-batchdock\) button::before\{/.test(tail) &&
    /eIco \+ \(actsCompact \? '' : '<span>编辑<\/span>'\)/.test(src) &&
    /dIco \+ \(actsCompact \? '' : '<span>删除<\/span>'\)/.test(src));
  ok('批量管理：顶部已选栏 + 墨色圆勾 + 底部悬浮坞（6 钮）',
    /lib-batchbar/.test(src) && /lib-batchdock/.test(src) && /lgSelCount/.test(src) &&
    /\.lib-batchdock\{[\s\S]{0,220}position:sticky;bottom:0/.test(tail) &&
    /\.lib-cards\.selecting:not\(\[data-cat="emoji"\]\):not\(\[data-cat="表情包"\]\):not\(\[data-cat="图片"\]\) \.lib-card\.sel \.tx::before\{[\s\S]{0,60}content:none/.test(tail) &&
    /\[data-lg-act="cardoff"\]\{--dico:/.test(tail) && /\[data-lg-act="del"\]\{--dico:/.test(tail));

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
    await waitFor(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`, 12000);
    await ev(`if (XZ.gate && XZ.gate.open) XZ.gate.open(); XZ.splash && XZ.splash.hide && XZ.splash.hide();`);
    await waitFor(`(function(){var b=document.getElementById('boot');if(!b)return true;var cs=getComputedStyle(b);return cs.pointerEvents==='none'||cs.display==='none'||cs.visibility==='hidden';})()`, 12000);
    await sleep(1000);
    for (let k = 0; k < 24; k++) {
      const has = await ev(`!!document.querySelector('.hello')`);
      if (!has) { await sleep(450); if (!await ev(`!!document.querySelector('.hello')`)) break; }
      await ev(`(function(){var x=document.querySelector('.hello-x');if(x){x.click();return;}var o=document.querySelector('.hello-ok');if(o)o.click();})()`);
      await sleep(300);
    }
    /* 夜里免打扰提示会盖住页面——按「先不用」关掉（钟点无关） */
    for (let k = 0; k < 8; k++) {
      const had = await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('button'));var b=bs.filter(function(x){var t=(x.textContent||'').trim();return t==='先不用'||t==='别再问我';})[0];if(b){b.click();return true;}return false;})()`);
      await sleep(180);
      if (!had) break;
    }

    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      function put(g){ gs = gs.filter(function(x){return x.id!==g.id;}); gs.push(g); }
      put({id:'g_v4_1', name:'日常闲聊', category:'主字卡', scope:'public', contactId:'', cards:['在干嘛呀','刚睡醒，你呢','今天吃了什么好吃的','有点想你了']});
      put({id:'g_v4_2', name:'晚安心事', category:'主字卡', scope:'public', contactId:'', cards:['晚安，做个好梦','今天辛苦啦']});
      put({id:'g_v4_3', name:'撒娇时刻', category:'主字卡', scope:'public', contactId:'', cards:['抱抱我嘛']});
      put({id:'g_v4_4', name:'工作吐槽', category:'主字卡', scope:'public', contactId:'', cards:['老板又改需求了']});
      XZ.data.groups = gs; XZ.flush && XZ.flush();
      try { localStorage.setItem('xz-lib-pin', JSON.stringify({ g_v4_1: 1 })); } catch (e) {}
      XZ.go('cards');
    })()`);
    await waitFor(`!!document.querySelector('#libCats') && !!document.querySelector('.lib-blist')`, 8000);
    await sleep(500);

    console.log('\n=== B. 列表：首字徽章 · 新建加号 · 比例条 ===');
    const ls = JSON.parse(await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.lib-brow'));
      var r0=rows[0], t0=r0?r0.querySelector('.lib-tile'):null;
      var pct=document.querySelector('.lib-pctbtn');
      var track=pct.querySelector('.lb-track');
      var segs=[].slice.call(pct.querySelectorAll('.lb-seg')).map(function(s){return parseInt(s.style.width,10);});
      var newplus=document.querySelector('#libNew .lib-newplus');
      return JSON.stringify({
        rows:rows.length,
        tiles:document.querySelectorAll('.lib-brow .lib-tile').length,
        t0Text:t0?t0.textContent.trim():'', t0W:t0?Math.round(t0.getBoundingClientRect().width):0,
        t0Ink:!!(t0&&t0.classList.contains('ink')),
        t0Bg:t0?getComputedStyle(t0).backgroundColor:'', t1Ink:rows[1]&&rows[1].querySelector('.lib-tile')?rows[1].querySelector('.lib-tile').classList.contains('ink'):false,
        t1Text:rows[1]?rows[1].querySelector('.lib-tile').textContent.trim():'',
        newplus:!!newplus, newplusW:newplus?Math.round(newplus.getBoundingClientRect().width):0,
        trackH:track?Math.round(track.getBoundingClientRect().height):0,
        segs:segs, leg:[].map.call(pct.querySelectorAll('.lb-v'),function(v){return v.textContent.replace(/\\s+/g,'');}),
        goTxt:pct.querySelector('.lib-go').textContent.trim(),
        goBg:getComputedStyle(pct.querySelector('.lib-go')).backgroundColor,
        firstTop:Math.round(r0.getBoundingClientRect().top)
      });
    })()`));
    ok('每个分组带首字徽章（36px），置顶那组墨底反白、普通组浅底',
      ls.rows >= 4 && ls.tiles === ls.rows && ls.t0Text === '日' && ls.t0W === 36 && ls.t0Ink && /rgb\(76, 76, 76\)/.test(ls.t0Bg) && !ls.t1Ink && ls.t1Text === '晚',
      JSON.stringify(ls));
    ok('「＋ 新建分组」带 22px 加号方块、首组顶 ≤340', ls.newplus && ls.newplusW === 22 && ls.firstTop <= 340, JSON.stringify([ls.newplusW, ls.firstTop]));
    ok('TA 取卡比例条：5px 轨道＋按百分比分段（≥1 段）＋图例 50%/50%＋「调整」',
      ls.trackH === 5 && ls.segs.length >= 1 && ls.segs.reduce((a, b) => a + b, 0) === 100 &&
      ls.leg.join('|').indexOf('公用') >= 0 && ls.goTxt === '调整', JSON.stringify(ls));

    console.log('\n=== C. 组详情：图标 · 提示 · 编辑删除带图标 ===');
    await ev(`document.querySelector('.lib-brow').click()`);
    await waitFor(`!!document.querySelector('.lib-cards')`, 5000);
    await sleep(400);
    const gd = JSON.parse(await ev(`(function(){
      var set=document.querySelector('#lgSet');
      var btns=[].slice.call(document.querySelectorAll('.lib-lgacts:not(.lib-batchdock) button'));
      var icons=btns.map(function(b){var s=getComputedStyle(b,'::before');return {act:b.dataset.lgAct,c:s.content,m:s.maskImage||s.webkitMaskImage||''};});
      var setB=getComputedStyle(set,'::before');
      var cact=[].slice.call(document.querySelectorAll('.lib-cact'));
      var tips=[].slice.call(document.querySelectorAll('.lib-tips span')).map(function(x){return x.textContent.trim();});
      return JSON.stringify({
        setIcon:setB.content!=='none' && String(setB.maskImage||setB.webkitMaskImage||'').indexOf('url(') >= 0,
        acts:icons.map(function(x){return x.act;}), actIcons:icons.filter(function(x){return x.c!=='none' && String(x.m||'').indexOf('url(') >= 0;}).length,
        cactIcons:cact.filter(function(b){return !!b.querySelector('svg');}).length,
        cactTexts:cact.map(function(b){return b.textContent.trim();}),
        tips:tips
      });
    })()`));
    ok('设置带齿轮图标、工具轨四钮都带图标（多选/查重/只看停用/排序）',
      gd.setIcon && gd.actIcons === 4 && gd.acts.join(',') === 'multi,dup,offonly,sort', JSON.stringify(gd.acts));
    ok('卡片动作钮带铅笔/垃圾桶图标且文字仍是编辑/删除',
      gd.cactIcons >= 8 && gd.cactTexts.indexOf('编辑') >= 0 && gd.cactTexts.indexOf('删除') >= 0, JSON.stringify(gd.cactTexts));
    ok('卡片下方有操作提示两行',
      gd.tips.length === 2 && /点卡片/.test(gd.tips[0]) && /长按卡片/.test(gd.tips[1]), JSON.stringify(gd.tips));

    console.log('\n=== D. 批量管理：顶部已选 + 墨色圆勾 + 底部悬浮坞 ===');
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(350);
    const b0 = JSON.parse(await ev(`(function(){
      var bar=document.querySelector('.lib-batchbar');
      var dock=document.querySelector('.lib-batchdock');
      var dr=dock?dock.getBoundingClientRect():null;
      var bs=dock?[].slice.call(dock.querySelectorAll('button')):[];
      var cs=bs.map(function(b){return b.textContent.trim().replace(/\\s+/g,'');});
      return JSON.stringify({
        bar:!!bar, info:bar?bar.querySelector('.lib-batchinfo b').textContent.replace(/\\s+/g,' ').trim():'',
        done:!!document.querySelector('[data-lg-act="multi"].lib-batchdone.on'),
        addGone:!document.querySelector('.lib-add'),
        selecting:!!document.querySelector('.lib-cards.selecting'),
        dock:!!dock, dockSticky:dock?getComputedStyle(dock).position:'',
        dockBottom:dr?Math.round(dr.bottom):0, vh:innerHeight,
        dockBtns:cs,
        selCount:document.querySelector('#lgSelCount')?document.querySelector('#lgSelCount').textContent:'',
        disabled:bs.map(function(b){return b.disabled;})
      });
    })()`));
    ok('顶部改成「已选 N 张 + 全选 + 完成」栏，输入栏收起、卡片进入多选态',
      b0.bar && /已选 0 张/.test(b0.info) && b0.done && b0.addGone && b0.selecting && b0.dock, JSON.stringify(b0));
    ok('底部悬浮坞 sticky 贴底，六个操作齐（全选/停用/恢复/移出/复制/删除）',
      b0.dockSticky === 'sticky' && b0.dockBottom >= b0.vh - 20 &&
      b0.dockBtns.join(',') === '全选,停用,恢复,移出,复制,删除' && b0.disabled[0] === false && b0.disabled.slice(1).every(Boolean),
      JSON.stringify(b0.dockBtns) + ' bottom=' + b0.dockBottom + '/' + b0.vh);

    await ev(`document.querySelectorAll('.lib-card')[0].click()`);
    await sleep(250);
    await ev(`document.querySelectorAll('.lib-card')[1].click()`);
    await sleep(250);
    const b1 = JSON.parse(await ev(`(function(){
      var dock=document.querySelector('.lib-batchdock');
      var bs=[].slice.call(dock.querySelectorAll('button'));
      var selRows=[].slice.call(document.querySelectorAll('.lib-cards.selecting .lib-crow.sel'));
      var tx=document.querySelector('.lib-cards.selecting .lib-card.sel .tx');
      var before=tx?getComputedStyle(tx,'::before').content:'';
      var c0=selRows[0]?getComputedStyle(selRows[0],'::before'):null;
      var a0=selRows[0]?getComputedStyle(selRows[0],'::after'):null;
      return JSON.stringify({
        count:document.querySelector('#lgSelCount').textContent,
        selRows:selRows.length,
        rowBefore:c0?c0.content:'', rowBeforeBg:c0?c0.backgroundColor:'',
        rowAfter:a0?a0.content:'', rowAfterBg:a0?a0.backgroundColor:'',
        oldCheck:before,
        disabled:bs.map(function(b){return b.disabled;})
      });
    })()`));
    ok('点两张卡：计数 2、两行选中、操作钮全部可用',
      b1.count === '2' && b1.selRows === 2 && b1.disabled.every(d => !d), JSON.stringify(b1));
    ok('选中行是墨色圆勾（::before 实心圆 + ::after 勾），旧「✓ 」字前缀已撤',
      b1.rowBefore !== 'none' && b1.rowAfter !== 'none' && b1.oldCheck === 'none' && /rgb\(/.test(b1.rowBeforeBg), JSON.stringify(b1));

    await ev(`document.querySelector('.lib-batchdock [data-lg-act="selall"]').click()`);
    await sleep(300);
    const b2 = JSON.parse(await ev(`(function(){return JSON.stringify({count:document.querySelector('#lgSelCount').textContent, selRows:document.querySelectorAll('.lib-cards.selecting .lib-crow.sel').length, dockLabel:document.querySelector('.lib-batchdock [data-lg-act="selall"]').textContent.trim()});})()`));
    ok('底部坞「全选」选满 4 张、计数同步、按钮文字仍是全选', b2.count === '4' && b2.selRows === 4 && b2.dockLabel === '全选', JSON.stringify(b2));

    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(350);
    ok('点「完成」退出多选：圆勾/悬浮坞撤掉、添加坞与顶部搜索回来',
      await ev(`!document.querySelector('.lib-batchdock') && !document.querySelector('.lib-batchbar') && !!document.querySelector('.lib-add') && !!document.querySelector('.lib-lgfind') && !document.querySelector('.lib-cards.selecting')`));

    console.log('\n=== E. 320 窄屏 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(350);
    const n320 = JSON.parse(await ev(`(function(){
      var dock=document.querySelector('.lib-batchdock');
      var dr=dock.getBoundingClientRect();
      var bs=[].slice.call(dock.querySelectorAll('button'));
      var over=bs.some(function(b){return b.getBoundingClientRect().right>dr.right+0.5 || b.getBoundingClientRect().left<dr.left-0.5;});
      return JSON.stringify({sw:document.documentElement.scrollWidth, vw:innerWidth, dockW:Math.round(dr.width), over:over, n:bs.length});
    })()`));
    ok('320 批量坞六钮仍在一排、不越界、整页不横溢', n320.sw <= n320.vw + 1 && n320.n === 6 && !n320.over && n320.dockW <= n320.vw, JSON.stringify(n320));

    const realErr = errors.filter(e => e.indexOf('favicon') < 0);
    ok('全程无 JS 异常', realErr.length === 0, realErr.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
