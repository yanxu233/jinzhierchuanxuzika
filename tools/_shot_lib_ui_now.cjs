/* ===========================================================
   _shot_lib_ui_now.cjs — 字卡库现状截图（重设计前量具）
   灌一批演示数据，按真机 430 宽把字卡库各屏各截一张，
   存到 _shots/_lib_ui_now/：
     01_chat_public_top.png   聊天字卡 · 公用（首屏）
     02_chat_public_mid.png   往下滚到分组列表
     03_chat_mass.png         大众书
     04_chat_own.png          专属书
     05_group.png             组详情
     06_search.png            搜索摊开
     07_dl.png                日程面板
     08_st.png                状态面板
     09_toy.png               小玩意
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '_shots', process.env.XZ_SHOT_OUT || '_lib_ui_now');
const PORT_HTTP = 8797;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-ui-now-' + Date.now());
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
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
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + PORT_HTTP) >= 0)
      || (list || []).find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 照量具的 sweep：摘掉开屏与公告卡，别挡着页面 */
    const sweep = () => ev(`(function(){
      var b = document.getElementById('boot'); if (b) b.remove();
      var hs = document.querySelectorAll('.hello, .hello-ov, .hello-note');
      for (var i = 0; i < hs.length; i++) hs[i].remove();
      var c = document.querySelector('.confirm');
      if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
        var x = c.querySelector('[data-r="0"]'); if (x) x.click(); else c.remove();
      }
      return 1;
    })()`);
    const waitLib = async (expr) => {
      for (let i = 0; i < 80; i++) {
        let okc = false;
        try { okc = !!(await ev(expr)); } catch (e) {}
        if (okc) { await sleep(300); return true; }
        await sleep(150);
      }
      return false;
    };
    const shot = async (name) => {
      await sweep();
      await sleep(120);
      const cdp = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(cdp.result.data, 'base64'));
      console.log('  saved ' + name);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`XZ.splash && XZ.splash.hide && XZ.splash.hide()`);

    /* 演示数据：三本书 × 七类各几组 */
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      function mk(name, cat, scope, n, len){
        var cards=[]; for (var i=1;i<=len;i++) cards.push(name+'的第'+i+'句话');
        gs.push({id:'g_demo_'+name, name:name, category:cat, scope:scope, contactId:(scope==='own'?(XZ.contactId()||''):''), cards:cards, offCards:(n===2?[cards[0]]:[])});
      }
      var txt=['日常闲聊','晚安心事','撒娇时刻','工作吐槽','旅行见闻','美食推荐','读书笔记','天气心情'];
      txt.forEach(function(n,i){ mk(n,'主字卡','public',i%3,i%4+2); });
      ['开心表情','难过表情','生气表情'].forEach(function(n,i){ mk(n,'emoji','public',i,4); });
      ['可爱颜','情绪颜'].forEach(function(n,i){ mk(n,'颜文字','public',i,5); });
      ['大众问候','大众日常'].forEach(function(n,i){ mk(n,'主字卡','mass',i,6); });
      ['只给TA的悄悄话','TA的小情绪'].forEach(function(n,i){ mk(n,'主字卡','own',i,4); });
      XZ.flush && XZ.flush();
      return gs.length;
    })()`);

    await ev(`XZ.go('cards')`);
    await sleep(900);
    await sweep();
    await sleep(300);
    await ev(`(function(){var b=document.querySelector('#libBody');if(b)b.scrollTop=0;return true;})()`);
    await sleep(200);
    await shot('01_chat_public_top.png');

    /* 首屏里列表被推到了第几像素 */
    const geo = await ev(`(function(){
      function r(sel){ var e=document.querySelector(sel); if(!e) return null; var b=e.getBoundingClientRect(); return {t:Math.round(b.top),h:Math.round(b.height)}; }
      return {
        bar:r('.lib-bar'), usePage:r('#libUsePage'), book:r('#libBook'), tabs:r('#libTabs'), pct:r('#libBookPct'),
        note:r('#libNote'), dwbar:r('#libDwBar'), cats:r('#libCats'), sortrow:r('.lib-sortrow'), blist:r('.lib-blist'),
        firstRow:r('.lib-brow'), vh:innerHeight
      };
    })()`);
    console.log('  首屏纵向排布: ' + JSON.stringify(geo));

    await ev(`(function(){var b=document.querySelector('#libBody');b.scrollTop=99999;return b.scrollHeight;})()`);
    await sleep(300);
    await shot('02_chat_public_bottom.png');

    await ev(`(function(){var b=document.querySelector('#libTabs [data-s="mass"]')||document.querySelector('#libTabs button:nth-child(2)');if(b)b.click();return !!b;})()`);
    await sleep(400);
    await ev(`(function(){var b=document.querySelector('#libBody');if(b)b.scrollTop=260;return true;})()`);
    await sleep(200);
    await shot('03_chat_mass.png');

    await ev(`(function(){var bs=document.querySelectorAll('#libTabs button');for(var i=0;i<bs.length;i++){if(/专属/.test(bs[i].textContent)){bs[i].click();return bs[i].textContent;}}return '';})()`);
    await sleep(400);
    await ev(`(function(){var b=document.querySelector('#libBody');if(b)b.scrollTop=0;return true;})()`);
    await shot('04_chat_own_top.png');

    await ev(`(function(){var bs=document.querySelectorAll('#libTabs button');for(var i=0;i<bs.length;i++){if(/公用/.test(bs[i].textContent)){bs[i].click();break;}}return true;})()`);
    await sleep(400);
    await ev(`(function(){var r=document.querySelector('.lib-brow');if(!r)return false;r.click();return true;})()`);
    await sleep(500);
    await shot('05_group_top.png');
    await ev(`(function(){var b=document.querySelector('#libBody');if(b)b.scrollTop=99999;return b&&b.scrollHeight;})()`);
    await sleep(300);
    await shot('05b_group_bottom.png');

    await ev(`(function(){var b=document.querySelector('.lib-bar [data-act="search"]');if(b)b.click();return !!b;})()`);
    await sleep(400);
    await ev(`(function(){var i=document.querySelector('#libSearchInput');if(!i)return false;i.value='话';i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(500);
    await shot('06_search.png');

    /* 重排后量具：各带位置与首组顶（三层版判据） */
    /* 先清掉搜索词，回到干净列表态 */
    await ev(`(function(){ var i=document.querySelector('#libSearchInput'); if(i){ i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); } var b=document.querySelector('.lib-bar [data-act="search"]'); return 1; })()`);
    await sleep(300);
    await ev(`XZ.go('home'); 1`);
    await sleep(500);
    await ev(`XZ.go('cards'); 1`);
    await waitLib(`!!document.querySelector('#libDwBar') && !!document.querySelector('.lib-blist')`);
    await sweep();
    await sleep(250);
    const geo2 = await ev(`(function(){
      function r(sel){ var e=document.querySelector(sel); if(!e) return null; var b=e.getBoundingClientRect(); return {t:Math.round(b.top),h:Math.round(b.height)}; }
      return { head:r('.lib-head'), tabs:r('#libTabs'), cats:r('#libCats'), pct:r('#libBookPct'),
        dwbar:r('#libDwBar'), newRow:r('#libNew'), sheet:r('.lib-blist'), firstRow:r('.lib-brow'), vh:innerHeight };
    })()`);
    console.log('  重排后纵向排布: ' + JSON.stringify(geo2));
    await shot('10_chat_public_after_geo.png');

    /* 多抽屉态：公用书建两只抽屉，看抽屉带第二行 */
    await ev(`(function(){
      var gs = XZ.groups().filter(function(g){ return (g.scope||'public')==='public' && g.category==='主字卡'; });
      var d1 = XZ.drawerNew('public', '睡前'); var d2 = XZ.drawerNew('public', '早安屉');
      XZ.drawerSet('public', d1.id, { groups: gs[0] ? [gs[0].id] : [] });
      XZ.drawerSet('public', d2.id, { groups: gs[1] ? [gs[1].id] : [] });
      XZ.drawerSetMode('public', 'switch');
      XZ.flush();
      return 1;
    })()`);
    await ev(`XZ.go('home'); 1`);
    await sleep(500);
    await ev(`XZ.go('cards'); 1`);
    await waitLib(`!!document.querySelector('#libDwBar') && !!document.querySelector('.lib-brow')`);
    await sweep();
    await sleep(250);
    await shot('11_chat_public_multi.png');
    const geo3 = await ev(`(function(){
      var dw=document.querySelector('#libDwBar'), fr=document.querySelector('.lib-brow');
      return { dwH:Math.round(dw.getBoundingClientRect().height), firstTop:Math.round(fr.getBoundingClientRect().top),
        tools:!!document.querySelector('.lib-dwtools'), status:'multi' };
    })()`);
    console.log('  多抽屉态: ' + JSON.stringify(geo3));

    /* 夜间 */
    await ev(`document.documentElement.setAttribute('data-theme','night'); 1`);
    await sleep(350);
    await shot('12_chat_public_multi_night.png');
    await ev(`document.documentElement.removeAttribute('data-theme'); 1`);
    await sleep(200);

    /* 320 / 360 窄屏 */
    for (const w of [360, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 740, deviceScaleFactor: 2, mobile: true });
      await sleep(400);
      await shot('13_chat_' + w + '.png');
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await sleep(300);

    /* 专属书重排后 */
    await ev(`(function(){var bs=document.querySelectorAll('#libTabs button');for(var i=0;i<bs.length;i++){if(/专属/.test(bs[i].textContent)){bs[i].click();break;}}return true;})()`);
    await sleep(500);
    await ev(`(function(){var b=document.querySelector('#libBody');if(b)b.scrollTop=0;return true;})()`);
    await sleep(200);
    await shot('14_chat_own_top_after.png');
    const geo4 = await ev(`(function(){
      var fr=document.querySelector('.lib-brow'), own=document.querySelector('.lib-ownrow');
      return { ownH: own?Math.round(own.getBoundingClientRect().height):0, firstTop: fr?Math.round(fr.getBoundingClientRect().top):-1, vh:innerHeight };
    })()`);
    console.log('  专属书重排后: ' + JSON.stringify(geo4));

    /* 组详情重排后 */
    await ev(`(function(){var bs=document.querySelectorAll('#libTabs button');for(var i=0;i<bs.length;i++){if(/公用/.test(bs[i].textContent)){bs[i].click();break;}}return true;})()`);
    await sleep(400);
    await ev(`(function(){var r=document.querySelector('.lib-brow');if(!r)return false;r.click();return true;})()`);
    await sleep(500);
    await shot('15_group_after.png');

    const tabs = ['dl', 'st', 'toy'];
    const names = { dl: '16_dl.png', st: '17_st.png', toy: '18_toy.png' };
    for (const u of tabs) {
      await ev(`(function(){var b=document.querySelector('#libUsePage [data-u="${u}"]');if(b)b.click();return !!b;})()`);
      await sleep(800);
      await shot(names[u]);
    }
    console.log('  DONE');
  } catch (e) {
    console.log('FAIL: ' + (e && e.stack || e));
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(0);
})();
