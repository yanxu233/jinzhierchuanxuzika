/* 字卡库搜索：跨分类／两本书／组名／空态／定位原下标（自起 8815） */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8815;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cards-search-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;

function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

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
      try {
        await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej));
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = [];
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list.length) break; } catch (e) {}
      await sleep(200);
    }
    const page = list.find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' :: ' + expr.slice(0, 120));
      return r.result.result.value;
    };
    const click = async sel => {
      /* 夜里 23 点后的「夜间免打扰」确认框与定时通知的浮光横幅（.fg-stack .fg，z 80）
         会盖住顶部坐标吃掉真鼠标点击——每次点之前顺手摘掉（_smoke_mail_back 同口径）。 */
      await ev(`(function(){
        document.querySelectorAll('.fg-stack .fg').forEach(function(f){ f.remove(); });
        var c = document.querySelector('.confirm');
        if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
          var x = c.querySelector('[data-r="0"]'); if (x) x.click(); else c.remove();
        }
        return 1;
      })()`);
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) throw new Error('点不到 ' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(120);
    };
    const search = async q => {
      await ev(`(function(){var e=document.querySelector('#libSearchInput');e.value=${JSON.stringify(q)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await sleep(100);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_cards_search=' + Date.now() });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`XZ.splash.hide()`);
    await ev(`(function(){var x=document.querySelector('.hello-x');if(x)x.click();var b=document.querySelector('#boot');if(b)b.remove();})()`);
    await ev(`(function(){
      XZ.data.groups=[];
      var a=XZ.newGroup({name:'晚安册',category:'主字卡',scope:'public'});XZ.addCards(a.id,['晚安，今天早点睡','窗外下雨了','这一整句很长，写的是关于风和灯光，还有最后一段必须完整显示出来。']);
      var b=XZ.newGroup({name:'小表情',category:'emoji',scope:'public'});XZ.addCards(b.id,['晚安 🌙','早上好 ☀️']);
      var c=XZ.newGroup({name:'只给你',category:'主字卡',scope:'own',contactId:'c0'});XZ.addCards(c.id,['晚安，专属一句']);
      window.__searchIds={main:a.id,emoji:b.id,own:c.id};XZ.touch();XZ.go('cards');return true;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.view.lib')`)) break;
      await sleep(100);
    }
    ok('字卡库正常打开', await ev(`!!document.querySelector('.view.lib')`));
    ok('顶栏有搜索入口', await ev(`!!document.querySelector('.lib-bar [data-act="search"]')`));
    ok('搜索钮画的是放大镜而不是 undefined', await ev(`!!document.querySelector('.lib-bar [data-act="search"] svg')`));
    await click('.lib-bar [data-act="search"]');
    ok('点搜索显示输入框并聚焦', await ev(`!document.querySelector('#libSearch').hidden&&document.activeElement.id==='libSearchInput'`));
    ok('空搜索不显示清空钮', await ev(`document.querySelector('#libSearchClear').hidden`));
    await search('晚安');
    ok('输入后显示清空钮', await ev(`!document.querySelector('#libSearchClear').hidden`));
    ok('跨分类搜到两张文字卡', await ev(`document.querySelectorAll('.lib-search-row').length===2`));
    ok('专属书不混进公用搜索结果', await ev(`!document.querySelector('#libBody').textContent.includes('专属一句')`));
    ok('命中词有高亮', await ev(`document.querySelectorAll('.lib-search-row mark.lib-hit').length===2`));
    {
      const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
      ok('搜索行与重复句行不再用 line-clamp 裁字（CSS）',
        !/\.lib-search-row \.p\{[^}]*-webkit-line-clamp/.test(cssSrc) &&
        !/\.lib-xd-tx\{[^}]*-webkit-line-clamp/.test(cssSrc));
    }
    await search('完整显示');
    const longRow = await ev(`(function(){
      var r = document.querySelector('.lib-search-row .p');
      if (!r) return { found: false };
      var cs = getComputedStyle(r);
      return { found: true, text: r.textContent, hasFull: r.textContent.indexOf('最后一段必须完整显示出来') >= 0,
        clamp: cs.webkitLineClamp || cs.lineClamp || 'none', ov: cs.overflow,
        sh: r.scrollHeight, ch: r.clientHeight };
    })()`);
    ok('长句搜索结果整句显示（不被两行截掉，也不隐藏溢出）',
      longRow.found === true && longRow.hasFull === true && longRow.clamp === 'none' &&
      longRow.ov !== 'hidden' && longRow.ch >= longRow.sh - 1, JSON.stringify(longRow));
    const xdStyle = await ev(`(function(){
      var d = document.createElement('div'); d.className = 'lib-xd-row';
      d.innerHTML = '<span class="xp-k"><span class="lib-xd-tx">测试整句</span></span>';
      document.body.appendChild(d);
      var cs = getComputedStyle(d.querySelector('.lib-xd-tx'));
      var out = { clamp: cs.webkitLineClamp || cs.lineClamp || 'none', disp: cs.display, ov: cs.overflow };
      d.remove(); return out;
    })()`);
    ok('重复句管理行整句显示（不再两行裁切）',
      xdStyle.clamp === 'none' && xdStyle.ov !== 'hidden' && xdStyle.disp !== '-webkit-box', xdStyle);
    await search('晚安');
    const resultShot = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, '_shots', '_cards_search.png'), Buffer.from(resultShot.result.data, 'base64'));
    await search('晚安册');
    ok('组名也能搜', await ev(`document.querySelectorAll('.lib-search-row').length===0&&document.querySelectorAll('.lib-list .lib-row').length===1`));
    await search('不存在的词');
    ok('空结果有明确提示', await ev(`/这一本里没有|两本书里都没有|三本书里都没有/.test(document.querySelector('#libBody').textContent)`));
    const mainId = await ev(`window.__searchIds.main`);
    const resultSel = '.lib-search-row[data-g="' + mainId + '"][data-i="1"]';
    await search('下雨');
    await click(resultSel);
    ok('点结果回到原组', await ev(`!!document.querySelector('#lgName')&&document.querySelector('#lgName').value==='晚安册'`));
    ok('定位原下标并闪烁', await ev(`!!document.querySelector('.lib-card[data-i="1"].lib-flash')`));
    await click('.lib-card[data-i="1"]');
    ok('编辑的是原下标第二句', await ev(`document.querySelector('#edText').value==='窗外下雨了'`));
    await ev(`XZ.closeSheet()`);
    await click('#lgBack');
    await click('.lib-tab[data-s="own"]');
    await click('.lib-bar [data-act="search"]');
    await search('晚安');
    ok('切到专属书只搜专属', await ev(`document.querySelectorAll('.lib-search-row').length===1&&document.querySelector('#libBody').textContent.includes('专属一句')`));
    await click('#libSearchClear');
    ok('清空后回普通分组列表', await ev(`document.querySelector('#libSearchInput').value===''&&!!document.querySelector('#libCats')`));
    await search('<晚安>');
    ok('搜索内容经过转义', await ev(`!document.querySelector('#libBody mark')&&/这一本里没有|两本书里都没有|三本书里都没有/.test(document.querySelector('#libBody').textContent)`));
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(100);
    ok('Esc 先清空搜索词', await ev(`document.querySelector('#libSearchInput').value===''&&!!document.querySelector('#libCats')`));
    ok('Esc 先清空搜索词', await ev(`document.querySelector('#libSearchInput').value===''&&!!document.querySelector('#libCats')`));
    ok('全程无脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 2)));
    console.log('\n==== _smoke_cards_search : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 400);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
