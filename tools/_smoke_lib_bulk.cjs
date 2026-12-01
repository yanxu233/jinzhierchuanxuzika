/* ===========================================================
   _smoke_lib_bulk.cjs — 字卡库组内工具条与「批量写进去」（2026-12-01）
   用户：「字卡库圈起来的UI很突兀，与其他功能UI不符，而且无法批量导入字卡，一行一个字卡」。
   守三件事：
     ① 三枚工具钮不再带浏览器默认的 2px outset 黑边（改站内 chip 胶囊）；
     ② 添加行有「批量」入口，一行一句，面板里实时报能加几句；
     ③ 往单行框里贴两行以上会摊到批量面板（单行粘贴照旧留在框里）。
   另带一条：多选态照旧能开（data-lg-act 委托没被改坏）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8798;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libbulk-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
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
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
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
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 100; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(300); break; }
      await sleep(150);
    }
    /* 开屏与公告卡都收掉（量具跑在冷启动上） */
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true;})()`);
    await sleep(200);
    /* 灌一组颜文字 */
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      gs.length = 0;
      gs.push({id:'g_bulk_probe', name:'未分组', category:'颜文字', scope:'public', contactId:'',
        cards:['(｡•́︿•̀｡)','(๑•̀ㅂ•́)و✧','( ˘•ω•˘ )']});
      XZ.flush && XZ.flush();
      return true;
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(500);
    await ev(`(function(){
      var cats=[].slice.call(document.querySelectorAll('.lib-cats button'));
      var c=cats.find(function(b){return (b.textContent||'').indexOf('颜文字')>=0;});
      if(c)c.click(); return !!c;
    })()`);
    await sleep(300);
    await ev(`(function(){var r=document.querySelector('.lib-row');if(r)r.click();return true;})()`);
    await sleep(400);

    console.log('\n=== 1. 工具钮的皮 ===');
    const skin = await ev(`(function(){
      var b=document.querySelector('.lib-lgacts button'); if(!b) return null;
      var s=getComputedStyle(b);
      return {bt:s.borderTopStyle, bw:parseFloat(s.borderTopWidth), r:s.borderTopRightRadius,
              sh:s.boxShadow, h:Math.round(b.getBoundingClientRect().height)};
    })()`);
    ok('工具钮是用发丝边画的（不是浏览器默认 outset 黑边）',
       !!skin && skin.bt === 'solid' && skin.bw <= 1, JSON.stringify(skin));
    ok('工具钮是胶囊（999px）', !!skin && skin.r === '999px', skin && skin.r);
    ok('没有第二道 inset 环（border 与 shadow 只留一道）',
       !!skin && (skin.sh === 'none' || skin.sh.indexOf('inset') < 0), skin && skin.sh);
    ok('热区仍有 30px 高', !!skin && skin.h >= 28, skin && String(skin.h));

    console.log('\n=== 2. 添加行的「批量」 ===');
    const addRow = await ev(`(function(){
      var a=document.querySelector('.lib-add');
      var b=document.querySelector('#lgBulk');
      var i=document.querySelector('#lgAdd');
      if(!a||!b||!i) return null;
      var si=getComputedStyle(i);
      return {label:b.textContent, ih:Math.round(i.getBoundingClientRect().height),
              ir:si.borderTopRightRadius, rowH:Math.round(a.getBoundingClientRect().height)};
    })()`);
    ok('添加行有「批量」钮', !!addRow && addRow.label === '批量', JSON.stringify(addRow));
    ok('输入框走胶囊（999px）', !!addRow && addRow.ir === '999px', addRow && addRow.ir);

    console.log('\n=== 3. 批量面板：一行一句 ===');
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(350);
    const sheet = await ev(`(function(){
      var b=document.querySelector('.sheet-hd b');
      var ta=document.querySelector('#bkText');
      var cnt=document.querySelector('#bkCount');
      return {title:b?b.textContent:'', ta:!!ta, hint:cnt?cnt.textContent:'', focus:document.activeElement===ta};
    })()`);
    ok('点「批量」开面板「批量写进去」', !!sheet && sheet.title === '批量写进去', JSON.stringify(sheet));
    ok('面板里有 textarea 与实时计数行', !!sheet && sheet.ta && !!sheet.hint, sheet && sheet.hint);
    ok('空着时是一句用法说明', !!sheet && /一行写一句/.test(sheet.hint), sheet && sheet.hint);

    await ev(`(function(){
      var ta=document.querySelector('#bkText');
      ta.value='新句一\\n新句二\\n新句三';
      ta.dispatchEvent(new Event('input', {bubbles:true}));
      return ta.value;
    })()`);
    await sleep(150);
    const cnt3 = await ev(`document.querySelector('#bkCount').textContent`);
    ok('三行报「能加 3 句」', /能加 3 句/.test(cnt3), cnt3);

    await ev(`document.querySelector('#bkOk').click()`);
    await sleep(350);
    const added = await ev(`(function(){
      var g=XZ.groupById('g_bulk_probe');
      return {n:(g.cards||[]).length, has:['新句一','新句二','新句三'].every(function(x){return g.cards.indexOf(x)>=0;})};
    })()`);
    ok('三句都进去了（一行一张）', !!added && added.n === 6 && added.has === true, JSON.stringify(added));

    console.log('\n=== 4. 重复的当场报出来 ===');
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(300);
    await ev(`(function(){
      var ta=document.querySelector('#bkText');
      ta.value='新句一\\n新句四';
      ta.dispatchEvent(new Event('input', {bubbles:true}));
      return true;
    })()`);
    await sleep(150);
    const cntDup = await ev(`document.querySelector('#bkCount').textContent`);
    ok('能加 1 句、1 句已经有了', /能加 1 句/.test(cntDup) && /1 句这一组里已经有了/.test(cntDup), cntDup);
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    console.log('\n=== 5. 往单行框里贴一整段 ===');
    const pasted = await ev(`(function(){
      var inp=document.querySelector('#lgAdd');
      var dt=new DataTransfer(); dt.setData('text','贴来甲\\n贴来乙\\n贴来丙');
      var e2=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});
      var notCanceled=inp.dispatchEvent(e2);
      return notCanceled;
    })()`);
    await sleep(300);
    const pasteSheet = await ev(`(function(){
      var b=document.querySelector('.sheet-hd b');
      var ta=document.querySelector('#bkText');
      return {title:b?b.textContent:'', value:ta?ta.value:'', hint:(document.querySelector('#bkCount')||{}).textContent||''};
    })()`);
    ok('贴两行以上：默认行为被拦下（换行没被压成空格）', pasted === false, String(pasted));
    ok('直接摊到「批量写进去」', pasteSheet.title === '批量写进去', pasteSheet.title);
    ok('贴进来的原文都在', /贴来甲/.test(pasteSheet.value) && /贴来丙/.test(pasteSheet.value), pasteSheet.value);
    ok('计数行同步', /能加 3 句/.test(pasteSheet.hint), pasteSheet.hint);
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    console.log('\n=== 6. 单行粘贴仍留在输入框（反向） ===');
    const one = await ev(`(function(){
      var inp=document.querySelector('#lgAdd');
      var dt=new DataTransfer(); dt.setData('text','就一句');
      var e2=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});
      var notCanceled=inp.dispatchEvent(e2);
      return {notCanceled:notCanceled, sheet:!!document.querySelector('.sheet')};
    })()`);
    ok('单行粘贴不弹批量面板', !!one && one.notCanceled === true && one.sheet === false, JSON.stringify(one));

    console.log('\n=== 7. 多选委托没被改坏 ===');
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(250);
    const multi = await ev(`(function(){
      var btns=[].slice.call(document.querySelectorAll('.lib-lgacts button')).map(function(b){return b.textContent;});
      return {texts:btns, sel:document.querySelector('.lib-cards').classList.contains('sel-mode')};
    })()`);
    ok('多选态仍是「完成／全选／删除／移出」',
       multi.texts.indexOf('完成') >= 0 && multi.texts.indexOf('全选') >= 0 &&
       multi.texts.indexOf('删除') >= 0 && multi.texts.indexOf('移出') >= 0, JSON.stringify(multi.texts));
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(200);

    console.log('\n=== 8. 零异常 ===');
    ok('运行期没有未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('BOOT FAIL: ' + (e && e.stack || e));
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n==== ' + pass + ' ok, ' + fail + ' FAIL ====');
  process.exit(fail ? 1 : 0);
})();
