/* ===========================================================
   _probe_cards_tap.cjs — 字卡库管理 · 真实命中点击版（v2）
   全部用 Input.dispatchMouseEvent 真打（吃 elementFromPoint 命中测试）；
   开屏 hide() 后轮询等 .boot--out（pointer-events:none）再关公告卡。
   覆盖：选人建组（专属给谁可挑）／绑人弹层（换人＋批量）／管理分组册
   （改名／停用／删除）／列表归属标签／移出面板搜索。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8797;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cards-tap-' + Date.now());
const VW = 430, VH = 880;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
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
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' +
          String((d && d.exception && (d.exception.description || d.exception.value)) || ''));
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
    const center = async (sel) => ev(`(function(){
      var el=document.querySelector(${JSON.stringify(sel)});
      if(!el) return null;
      var r=el.getBoundingClientRect();
      if(r.width<=0||r.height<=0) return null;
      return {x:r.left+r.width/2, y:r.top+r.height/2};
    })()`);
    const tapXY = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x), y: Math.round(y) });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
      await sleep(60);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
      await sleep(280);
    };
    /* 真点击选择器（带命中自检，防「盖住点了没反应」静默假绿） */
    const tap = async (sel, label) => {
      const c = await center(sel);
      if (!c) throw new Error('找不到/不可见：' + sel + (label ? '（' + label + '）' : ''));
      const selfHit = await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel)});
        var r=el.getBoundingClientRect();
        var h=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
        return !!(h===el||el.contains(h));
      })()`);
      ok((label || sel) + ' · 命中是自己', !!selfHit);
      await tapXY(c.x, c.y);
      return c;
    };
    const typeInto = async (sel, text) => {
      const c = await center(sel);
      if (!c) throw new Error('找不到输入框：' + sel);
      await tapXY(c.x, c.y);
      await send('Input.insertText', { text: text });
      await sleep(150);
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`)) { await sleep(300); break; }
      await sleep(150);
    }
    /* 开屏退场：minMs=3200，轮询等 .boot--out（pointer-events:none）再等退场钟 */
    await ev(`if (XZ.gate && XZ.gate.open) XZ.gate.open(); XZ.splash && XZ.splash.hide && XZ.splash.hide();`);
    let booted = false;
    for (let i = 0; i < 60; i++) {
      booted = await ev(`(function(){
        var b=document.getElementById('boot');
        if(!b) return true;
        var cs=getComputedStyle(b);
        return cs.pointerEvents==='none' || cs.display==='none' || cs.visibility==='hidden';
      })()`);
      if (booted) break;
      await sleep(200);
    }
    ok('开屏已退到不挡点击', !!booted);
    /* enter() 在 700ms 退场钟后才放公告卡——先等这一拍，再循环关 */
    await sleep(1100);
    for (let i = 0; i < 30; i++) {
      const has = await ev(`!!document.querySelector('.hello')`);
      if (!has) {
        /* 再守两拍：防 showHello 晚到 */
        await sleep(600);
        if (!await ev(`!!document.querySelector('.hello')`)) break;
      }
      await ev(`(function(){var x=document.querySelector('.hello-x');if(x){x.click();return 'x';}var o=document.querySelector('.hello-ok');if(o){o.click();return 'ok';}return 'none';})()`);
      await sleep(350);
    }
    ok('公告卡已关净', await ev(`!document.querySelector('.hello')`));

    /* 灌数据：两位联系人 + 组A（2 张卡） */
    await ev(`(function(){
      var cs=XZ.data.contacts=XZ.data.contacts||[];
      if(!cs.some(function(c){return c.id==='c_probe1';})) cs.push({id:'c_probe1',name:'小明',kind:'single'});
      if(!cs.some(function(c){return c.id==='c_probe2';})) cs.push({id:'c_probe2',name:'小红',kind:'single'});
      var gs=XZ.data.groups=XZ.data.groups||[];
      gs.push({id:'g_tapA',name:'点击组A',category:'主字卡',scope:'own',contactId:'',cards:['点击句子一','点击句子二']});
      XZ.flush&&XZ.flush();
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(500);

    /* 切到「专属」那本：灌的组A是 own 的，页面默认停在公用本 */
    await tap('#libTabs [data-s="own"]', '切专属书');
    await sleep(200);

    /* ---- 1. 列表：专属组「未绑定」标签在行上 ---- */
    const tag = await ev(`(function(){
      var rs=[].slice.call(document.querySelectorAll('.lib-row'));
      var r=rs.filter(function(x){var n=x.querySelector('.n')||x.querySelector('.nm');return n&&n.textContent==='点击组A'})[0];
      if(!r) return null;
      var t=r.querySelector('.meta .tag')||r.querySelector('.tag');
      return t?t.textContent:null;
    })()`);
    ok('专属组行标「未绑定」', tag === '未绑定', 'tag=' + tag);

    /* ---- 2. 进组A：组详情明说没绑 ---- */
    await tap('.lib-row', '点行进组A');
    ok('组详情归属写「未绑定」', await ev('(function(){var m=document.querySelector(".lib-gmeta span");return !!m&&m.textContent.indexOf("未绑定")>=0;})()'));

    /* ---- 3. 组设置 → 绑给谁（弹层） ---- */
    await tap('#lgSet', '「设置」钮');
    ok('组设置弹出且有「绑给谁」行', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.textContent.indexOf("绑给谁")>=0;})()'));
    await tap('#gsBind', '「去绑定」钮');
    ok('绑人弹层弹出（列了两位联系人）', await ev('(function(){var o=document.querySelector(".ov .sheet");var n=o?o.querySelectorAll("[data-bind]").length:0;return n>=3;})()', ''));
    /* 批量勾这会儿没有别的未绑定组→不该出现；先造一组未绑定的再说 */
    await ev(`XZ.closeSheet()`);
    await sleep(150);
    await ev(`XZ.newGroup({name:'未绑组B',category:'主字卡',scope:'own',contactId:''}); XZ.closeSheet();`);
    await sleep(150);
    await tap('#lgSet', '再开组设置');
    await tap('#gsBind', '「换人/去绑定」钮');
    ok('有别的未绑定组时出现批量勾', await ev('!!document.querySelector("#bindAlso")'));
    /* 勾上批量 + 选小明 */
    await ev(`(function(){var c=document.querySelector("#bindAlso");if(c)c.checked=true;return true;})()`);
    await tap('.ov .sheet [data-bind="c_probe1"]', '选小明');
    await sleep(300);
    ok('A 组绑到小明', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.id==="g_tapA"})[0];return g.contactId==="c_probe1";})()'));
    ok('批量把未绑组B也给了小明', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.name==="未绑组B"})[0];return g.contactId==="c_probe1";})()'));
    ok('设置面板行的说明跟着换人', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.textContent.indexOf("小明")>=0;})()'));
    await tap('.ov .sheet-back', '关设置');

    /* ---- 4. 新建分组：给谁可选人 ---- */
    await tap('#lgBack', '回列表');
    await sleep(200);
    /* 切回公用本：新建面板的「归谁」默认跟当前书走，公用本下「给谁」才该藏 */
    await tap('#libTabs [data-s="public"]', '切回公用书');
    await sleep(200);
    await tap('#libNew', '＋新建分组');
    ok('默认落在公用时「给谁」藏起', await ev('(function(){var r=document.querySelector("#ngOwnRow");return !!r&&r.hidden;})()'));
    await tap('#ngScope [data-v="own"]', '切到专属');
    ok('切专属后「给谁」亮出', await ev('(function(){var r=document.querySelector("#ngOwnRow");return !!r&&!r.hidden;})()'));
    ok('默认给谁=当前会话那位', await ev('(function(){var k=document.querySelector("#ngWhoName");return !!k&&k.textContent.length>0;})()'));
    await tap('#ngWho', '「换一位」');
    ok('挑人弹层弹出', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.querySelectorAll("[data-bind]").length>=2;})()'));
    await tap('.ov .sheet [data-bind="c_probe2"]', '选小红');
    await sleep(300);
    ok('挑完人面板带状态重开（组名没丢）', await ev('!!document.querySelector("#ngName")'));
    ok('给谁换成小红', await ev('(function(){var k=document.querySelector("#ngWhoName");return !!k&&k.textContent.indexOf("小红")>=0;})()'));
    await typeInto('#ngName', '专属给小红');
    await tap('#ngOk', '「建好」钮');
    ok('新组建到小红名下', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.name==="专属给小红"})[0];return !!g&&g.scope==="own"&&g.contactId==="c_probe2";})()'));
    ok('建组后进了新组', await ev('(function(){var n=document.querySelector("#lgName");return !!n&&n.value==="专属给小红";})()'));

    /* ---- 5. 管理分组册：改名／停用／删除 ---- */
    await tap('#lgBack', '回列表');
    await sleep(200);
    await tap('[data-act="more"]', '⋯');
    ok('⋯里有「管理分组」', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.textContent.indexOf("管理分组")>=0;})()'));
    await tap('.ov .sheet [data-a="manage"]', '「管理」');
    ok('管理册弹出（列出这本的组）', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.textContent.indexOf("改名")>=0&&o.querySelectorAll("[data-mg]").length>=3;})()'));
    /* 改名第一行（点击组A）：无头 insertText 对已选中内容只落末字（量具怪癖），
       改用 JS 赋值＋blur 验证产品的 blur→commit 提交路径 */
    await tap('.ov .sheet [data-id="g_tapA"] [data-mg="rename"]', '「改名」');
    ok('就地出了 input', await ev('(function(){var i=document.querySelector(".lib-mg-name");return !!i&&i.value==="点击组A";})()'));
    await ev(`(function(){var i=document.querySelector(".lib-mg-name");i.value="点击组A改";i.blur();return true;})()`);
    await sleep(250);
    ok('改名落账', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.id==="g_tapA"})[0];return g.name==="点击组A改";})()'));
    /* 停用 */
    await tap('.ov .sheet [data-id="g_tapA"] [data-mg="off"]', '「停用」');
    ok('停用落账', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.id==="g_tapA"})[0];return !!g.off;})()'));
    await tap('.ov .sheet [data-id="g_tapA"] [data-mg="off"]', '「恢复」');
    ok('恢复落账', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.id==="g_tapA"})[0];return !g.off;})()'));
    /* 删未绑组B：按组名认行，别误删第一行 */
    const delB = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.ov .sheet [data-id]'));
      var r=rows.filter(function(x){var k=x.querySelector('.k');return k&&k.textContent.indexOf('未绑组B')>=0;})[0];
      if(!r) return false;
      var b=r.querySelector('[data-mg="del"]');
      if(!b) return false;
      b.click(); return true;
    })()`);
    ok('认到未绑组B那行并点「删」', delB === true);
    await sleep(150);
    await tap('.confirm [data-r="1"]', '确认删组');
    await sleep(300);
    ok('管理册删组落账', await ev('(function(){return !(XZ.data.groups||[]).some(function(g){return g.name==="未绑组B"});})()'));
    await tap('.ov .sheet-back', '关管理册');

    /* ---- 6. 多选移出 + 搜索（灌到 >6 组） ---- */
    await ev(`(function(){
      var gs=XZ.data.groups;
      for(var i=1;i<=6;i++) gs.push({id:'g_m'+i,name:'晚安组'+i,category:'主字卡',scope:'public',contactId:'',cards:[]});
      XZ.flush&&XZ.flush();
    })()`);
    await sleep(200);
    await tap('.lib-row', '进改名的组A');
    await sleep(200);
    await tap('[data-lg-act="multi"]', '「多选」');
    await tap('.lib-card', '点卡选中');
    await tap('[data-lg-act="move"]', '「移出」');
    ok('组多时移出面板带搜索', await ev('!!document.querySelector("#mvFind")'));
    await typeInto('#mvFind', '晚安组3');
    ok('搜索把名单筛到 1 行', await ev('document.querySelectorAll("#mvList [data-mv]").length===1'));
    await tap('#mvList [data-mv]', '「移过去」→ 晚安组3');
    await sleep(300);
    ok('移出落账（A 组剩 1 张）', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.id==="g_tapA"})[0];return g.cards.length===1;})()'));
    ok('目标组收到', await ev('(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.id==="g_m3"})[0];return g.cards.length===1;})()'));

    const realErr = errors.filter(function (e) { return e.indexOf('favicon') < 0; });
    ok('全程无 JS 异常', realErr.length === 0, realErr.slice(0, 4).join(' | '));
    console.log('\n===== ' + pass + ' PASS / ' + fail + ' FAIL =====');
  } catch (e) {
    console.log('BOOT FAIL: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
