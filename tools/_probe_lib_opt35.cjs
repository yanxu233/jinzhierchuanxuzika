/* 字卡库 3+5（2026-12-04）：
   ③ 跨组查重（只查这本 / 三本一起 / 每句留第一处 / 撤销由 undoToast 管）
   ⑤ 分组长按快捷层（置顶 / 停用 / 改书 / 加进当前抽屉 / 删除），且长按后那一拍 click 不进组
   临时 profile，自起 8837。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8837;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-opt35-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function P(x) { return JSON.stringify(x); }

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = [];
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list.length) break; } catch (e) {} await sleep(200); }
    const page = list.find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push(d.text + ' ' + ((d.exception && d.exception.description) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error(d.text + ' :: ' + ((d.exception && d.exception.description) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result.result.value;
    };
    const click = async sel => {
      const done = await ev(`(function(){var e=document.querySelector(${P(sel)});if(!e)return false;e.click();return true;})()`);
      if (!done) throw new Error('点不到 ' + sel);
      await sleep(180);
    };
    const waitFor = async (expr, ms) => {
      const t = Date.now();
      while (Date.now() - t < (ms || 5000)) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(120);
      }
      return false;
    };
    const shot = async name => {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_libopt35=' + Date.now() });
    await waitFor(`typeof XZ==='object' && !!document.querySelector('.view.cx')`, 15000);
    await ev(`XZ.splash.hide()`);
    await ev(`(function(){var x=document.querySelector('.hello-x');if(x)x.click();var b=document.querySelector('#boot');if(b)b.remove();return true;})()`);
    await sleep(400);

    /* 预置四组：重复句跨 4 组；同组重复只在 G1；两张同钥匙的图不参与。
       另有一张 idb 同钥匙的「图」放在两个组里，跨组查重不该列它。 */
    await ev(`(function(){
      XZ.data.groups = [];
      XZ.data.contacts = XZ.data.contacts || [];
      if (!XZ.data.contacts.some(function(c){return c.id==='c0';})) XZ.data.contacts.push({id:'c0',name:'联系人',kind:'single'});
      var a = XZ.newGroup({ name:'G1', category:'主字卡', scope:'public' });
      XZ.addCards(a.id, ['重复句','只在一组','同组重复','同组重复','idb:sameimg']);
      var b = XZ.newGroup({ name:'G2', category:'主字卡', scope:'public' });
      XZ.addCards(b.id, ['重复句','另一句','idb:sameimg']);
      var c = XZ.newGroup({ name:'G3', category:'颜文字', scope:'mass' });
      XZ.addCards(c.id, ['重复句','(￣▽￣)']);
      var d = XZ.newGroup({ name:'G4', category:'主字卡', scope:'own', contactId:'c0' });
      XZ.addCards(d.id, ['重复句','专属句']);
      window.__ids = { g1:a.id, g2:b.id, g3:c.id, g4:d.id };
      XZ.touch();
      XZ.go('cards');
      return true;
    })()`);
    await waitFor(`!!document.querySelector('.view.lib') && !!document.querySelector('#libDupOpen')`, 10000);

    console.log('\n=== [3] 跨组查重 ===');
    await click('#libDupOpen');
    await waitFor(`!!document.querySelector('#xdList')`, 5000);
    ok('查重层打开', await ev(`!!document.querySelector('#xdList')`));
    ok('默认只查本书：只列「重复句」1 句', await ev(`document.querySelectorAll('#xdList .xp-row').length`) === 1);
    ok('同组重复不列（交给组内查重）', await ev(`document.querySelector('#xdList').textContent.indexOf('同组重复') < 0`));
    ok('同钥匙的图不列', await ev(`document.querySelector('#xdList').textContent.indexOf('idb:sameimg') < 0`));
    ok('行上报 2 处 · 2 组（本书）', await ev(`/2 处 · 2 组/.test(document.querySelector('#xdList').textContent)`), await ev(`document.querySelector('#xdList').textContent.slice(0,120)`));
    ok('第一处标「留：G1」', await ev(`document.querySelector('#xdList').textContent.indexOf('留：「G1」') >= 0`));

    /* 搜索 */
    await ev(`(function(){var q=document.querySelector('#xdQ');q.value='没有这句';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(200);
    ok('搜不到时给空态', await ev(`document.querySelector('#xdList .lib-bempty') && /没有带/.test(document.querySelector('#xdList .lib-bempty').textContent)`));
    await ev(`(function(){var q=document.querySelector('#xdQ');q.value='重复';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(200);
    ok('搜「重复」仍出 1 句', await ev(`document.querySelectorAll('#xdList .xp-row').length`) === 1);
    await ev(`(function(){var q=document.querySelector('#xdQ');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);

    /* 三本一起 */
    await click('#xdBooks [data-xdb="all"]');
    ok('三本一起：4 处 · 4 组', await ev(`/4 处 · 4 组/.test(document.querySelector('#xdList').textContent)`), await ev(`document.querySelector('#xdList').textContent.slice(0,160)`));
    ok('三本一起时行内标出书（大众/专属）', await ev(`/「G3」（大众）/.test(document.querySelector('#xdList').textContent) && /「G4」（专属）/.test(document.querySelector('#xdList').textContent)`));

    /* 并掉：每句留 G1 第一处 */
    await click('#xdAll');
    await click('#xdMerge');
    await waitFor(`!!document.querySelector('.confirm')`, 3000);
    await click('.confirm [data-r="1"]');
    await sleep(400);
    const keep = await ev(`(function(){
      var ids = window.__ids;
      function cards(id){var g=XZ.groupById(id);return g?g.cards.slice():null;}
      return { g1:cards(ids.g1), g2:cards(ids.g2), g3:cards(ids.g3), g4:cards(ids.g4) };
    })()`);
    ok('G1 留第一处，别的卡不动', JSON.stringify(keep.g1) === JSON.stringify(['重复句', '只在一组', '同组重复', 'idb:sameimg']), JSON.stringify(keep.g1));
    ok('G2 的重复句拿掉，别的卡不动', JSON.stringify(keep.g2) === JSON.stringify(['另一句', 'idb:sameimg']), JSON.stringify(keep.g2));
    ok('G3 的重复句拿掉', JSON.stringify(keep.g3) === JSON.stringify(['(￣▽￣)']), JSON.stringify(keep.g3));
    ok('G4 的重复句拿掉', JSON.stringify(keep.g4) === JSON.stringify(['专属句']), JSON.stringify(keep.g4));
    ok('并完清空选择、列表变空态', await ev(`document.querySelector('#xdList .lib-bempty') && /没有跨组的重复/.test(document.querySelector('#xdList .lib-bempty').textContent)`));
    await shot('_lib_cross_dup.png');
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    console.log('\n=== [5] 分行长按快捷层 ===');
    /* 先建一只当前抽屉，测「加进去」 */
    const g2 = await ev(`window.__ids.g2`);
    await ev(`(function(){var d=XZ.drawerNew('public','测试屉',{activate:true});window.__dw=d.id;return true;})()`);
    await ev(`XZ.go('cards')`);
    await waitFor(`!!document.querySelector('.lib-brow[data-g="' + g2 + '"]')`, 5000);

    /* 合成一次 550ms 长按（pointerdown → 等 → pointerup） */
    await ev(`(function(){
      var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');
      var r=row.getBoundingClientRect();
      row.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',button:0,clientX:r.left+20,clientY:r.top+20}));
      return true;
    })()`);
    await sleep(620);
    await ev(`(function(){
      var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');
      if(row) row.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',button:0}));
      return true;
    })()`);
    ok('长按开快捷层', await waitFor(`!!document.querySelector('.sheet') && document.querySelector('.sheet').textContent.indexOf('长按分组') >= 0`, 3000));
    ok('快捷层有置顶/停用/改书/抽屉/删除', await ev(`(function(){
      var t=document.querySelector('.sheet').textContent;
      return t.indexOf('置顶')>=0 && t.indexOf('给 TA 用')>=0 && t.indexOf('这本书')>=0 &&
        t.indexOf('加进抽屉')>=0 && t.indexOf('删掉这一组')>=0;
    })()`));
    /* 长按后那一拍 click 不进组 */
    await ev(`(function(){var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');if(row)row.click();return true;})()`);
    await sleep(200);
    ok('长按后点行不进组（click 被吃掉）', await ev(`!document.querySelector('#lgBack')`));

    /* 置顶 */
    await click('#qkPin');
    await sleep(200);
    ok('置顶落本机并回到列表', await ev(`(function(){var m=JSON.parse(localStorage.getItem('xz-lib-pin')||'{}');return !!m[${P(g2)}];})()`));
    ok('列表行显示「置顶」', await ev(`(function(){
      var r=document.querySelector('.lib-brow[data-g=${P(g2)}]');
      return r && r.textContent.indexOf('置顶')>=0;
    })()`));

    /* 停用 */
    await ev(`(function(){
      var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');
      var r=row.getBoundingClientRect();
      row.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',button:0,clientX:r.left+20,clientY:r.top+20}));
      return true;
    })()`);
    await sleep(620);
    await ev(`(function(){var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');if(row)row.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',button:0}));return true;})()`);
    await waitFor(`!!document.querySelector('#qkOff')`, 3000);
    await click('#qkOff');
    await sleep(250);
    ok('停用落到组上', await ev(`(function(){var g=XZ.groupById(${P(g2)});return g && g.off===true;})()`));

    /* 加进当前抽屉（先恢复，行才可见） */
    await ev(`(function(){XZ.setGroup(${P(g2)},{off:false});XZ.touch();XZ.go('cards');return true;})()`);
    await waitFor(`!!document.querySelector('.lib-brow[data-g="' + g2 + '"]')`, 4000);
    await ev(`(function(){
      var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');
      var r=row.getBoundingClientRect();
      row.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',button:0,clientX:r.left+20,clientY:r.top+20}));
      return true;
    })()`);
    await sleep(620);
    await ev(`(function(){var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');if(row)row.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',button:0}));return true;})()`);
    await waitFor(`!!document.querySelector('#qkDw')`, 3000);
    ok('抽屉钮可用且报当前抽屉名', await ev(`(function(){var b=document.querySelector('#qkDw');return b && !b.disabled && b.closest('.row').textContent.indexOf('测试屉')>=0;})()`));
    await click('#qkDw');
    await sleep(250);
    ok('组进了当前抽屉', await ev(`(function(){
      var d=XZ.drawerById('public', window.__dw);
      return d && (d.groups||[]).indexOf(${P(g2)})>=0;
    })()`));

    /* 改书 */
    await ev(`XZ.go('cards')`);
    await waitFor(`!!document.querySelector('.lib-brow[data-g="' + g2 + '"]')`, 4000);
    await ev(`(function(){
      var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');
      var r=row.getBoundingClientRect();
      row.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',button:0,clientX:r.left+20,clientY:r.top+20}));
      return true;
    })()`);
    await sleep(620);
    await ev(`(function(){var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');if(row)row.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',button:0}));return true;})()`);
    await waitFor(`!!document.querySelector('#qkScope')`, 3000);
    await click('#qkScope [data-qsc="mass"]');
    await sleep(250);
    ok('改到大众书', await ev(`(function(){var g=XZ.groupById(${P(g2)});return g && g.scope==='mass';})()`));
    ok('本书列表里不再有它', await ev(`!document.querySelector('.lib-brow[data-g=${P(g2)}]')`));

    /* 删除：切到大众本长按删 */
    await click('.lib-tab[data-s="mass"]');
    await waitFor(`!!document.querySelector('.lib-brow[data-g="' + g2 + '"]')`, 4000);
    await ev(`(function(){
      var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');
      var r=row.getBoundingClientRect();
      row.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',button:0,clientX:r.left+20,clientY:r.top+20}));
      return true;
    })()`);
    await sleep(620);
    await ev(`(function(){var row=document.querySelector('.lib-brow[data-g=${P(g2)}]');if(row)row.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',button:0}));return true;})()`);
    await waitFor(`!!document.querySelector('#qkDel')`, 3000);
    await click('#qkDel');
    await waitFor(`!!document.querySelector('.confirm')`, 3000);
    await click('.confirm [data-r="1"]');
    await sleep(350);
    ok('删除后组不在了', await ev(`!XZ.groupById(${P(g2)})`));
    ok('删除留了撤销 toast', await ev(`!!document.querySelector('.toast')`));

    ok('全程无脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    console.log('\n==== _probe_lib_opt35 : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 500);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
