/* _smoke_msg_menu_grid.cjs — 消息长按菜单「五列宫格」常驻门（2026-12-12）
 *
 * 只量排版，不改功能：图片参考那种「大圆角浅板 + 图标在上 + 文字在下 + 五列」。
 * 必须带反向对照：摘掉 .cx-msgmenu 时同一枚菜单应回落到老竖排，
 * 否则这个量具可能只是碰巧读到 grid。
 *
 * 跑法：python -m http.server 8766（根目录为本仓）后 node tools/_smoke_msg_menu_grid.cjs
 *      XZ_URL=http://127.0.0.1:8766/index.html 可换地址。
 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-msg-menu-grid-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('[0] 源码定点（源码树，与 CDP 分开量）');
  const jsSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('消息菜单挂 .cx-msgmenu 类名', /msgMenu\.className\s*=\s*'msg-menu cx-msgmenu'/.test(jsSrc));
  ok('CSS v433 段存在且只认 .cx-msgmenu', /v433 · 消息长按菜单改宫格/.test(cssSrc) && /\.msg-menu\.cx-msgmenu\{/.test(cssSrc));
  ok('项数进 --mm-cols（最多五列）', /setProperty\('--mm-cols',\s*String\(Math\.min\(its\.length,\s*5\)\)\)/.test(jsSrc));
  ok('v470 按项数收列 + 玻璃卡面', /v470 · 消息长按菜单按项数收宽/.test(cssSrc) &&
     /grid-template-columns:repeat\(var\(--mm-cols,5\),minmax\(0,1fr\)\)/.test(cssSrc) &&
     /backdrop-filter:blur\(22px\)\s*saturate\(180%\)/.test(cssSrc));
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  ok('底栏/搜索菜单未被改名', /barMenu\.className\s*=\s*'msg-menu cx-barmenu'/.test(jsSrc) && /menu\.className\s*=\s*'msg-menu cs-menu'/.test(appSrc));

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    const longPress = async (sel) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(650);
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(100);
      return true;
    };
    const closeMenu = async () => {
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:4,clientY:4,button:0,pointerId:9,isPrimary:true}))`);
      await sleep(80);
    };

    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(function(){var c=document.querySelector('.confirm');if(c&&c.textContent.indexOf('夜里免打扰')>=0){var b=c.querySelector('[data-r="off"]');if(b)b.click();}return 1;})()`);
    await sleep(150);
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).pokeProb=0;
      XZ.push('ta','量具-长按菜单宫格第一行',null);
      XZ.push('me','量具-长按菜单宫格第二行',null);
      XZ.touch();
    })()`);
    await sleep(300);
    const mid = await ev(`(function(){var a=XZ.chat().msgs;for(var i=a.length-1;i>=0;i--){if(a[i].text==='量具-长按菜单宫格第一行')return a[i].id;}return a[a.length-1].id;})()`);

    console.log('\n[1] 430 宽：真长按后量板与格');
    await longPress(`.msg[data-mid="${mid}"] .msg-bubble`);
    const g = await ev(`(function(){
      var m=document.querySelector('body > .msg-menu.cx-msgmenu');
      if(!m)return null;
      var s=getComputedStyle(m), b=m.getBoundingClientRect();
      var its=[].slice.call(m.querySelectorAll('.mm-i'));
      var cols=s.gridTemplateColumns.trim().split(/\\s+/).filter(Boolean).length;
      var cell=its.map(function(x){
        var svg=x.querySelector('svg'), sp=x.querySelector('span');
        var si=getComputedStyle(x), a=svg.getBoundingClientRect(), t=sp.getBoundingClientRect();
        return {iconW:a.width,iconBottom:a.bottom,labelTop:t.top,labelSize:parseFloat(getComputedStyle(sp).fontSize),dir:si.flexDirection};
      });
      return {display:s.display,cols:cols,radius:parseFloat(s.borderRadius),w:b.width,h:b.height,
        left:b.left,right:b.right,top:b.top,bottom:b.bottom,vw:innerWidth,vh:innerHeight,
        bg:s.backgroundColor,blur:s.backdropFilter||s.webkitBackdropFilter||'',
        texts:its.map(function(x){return x.textContent.trim()}),cell:cell};
    })()`);
    ok('菜单出现且认领新类名', !!g, JSON.stringify(g && g.texts));
    if (g) {
      ok('板＝grid 按项数收列', g.display === 'grid' && g.cols === Math.min(g.texts.length, 5), g.display + '/' + g.cols);
      ok('每格图标在上、文字在下', g.cell.length > 0 && g.cell.every(c => c.dir === 'column' && c.iconBottom <= c.labelTop + 1), JSON.stringify(g.cell[0]));
      ok('图标 20~24px、文字不小于 11px', g.cell.every(c => c.iconW >= 20 && c.iconW <= 24 && c.labelSize >= 11), JSON.stringify(g.cell[0]));
      ok('大圆角板（≥22px）', g.radius >= 22, String(g.radius));
      ok('板宽按项数收紧（四列 ≤ 300px）且不溢出视口', g.w <= 300 && g.left >= 0 && g.right <= g.vw + 1, [g.w, g.left, g.right, g.vw].join('/'));
      ok('玻璃卡面（半透底 + 模糊）', /rgba\(255,\s*255,\s*255,\s*0\.72\)/.test(g.bg) && /blur\(22px\)/.test(g.blur), g.bg + ' / ' + g.blur);
      ok('板整张在视口内', g.top >= 0 && g.bottom <= g.vh + 1, [g.top, g.bottom, g.vh].join('/'));
      ok('TA 的话功能项一个没少（复制/引用/多选；无撤回）',
        ['复制', '引用', '多选'].every(t => g.texts.indexOf(t) >= 0) && g.texts.indexOf('撤回') < 0, JSON.stringify(g.texts));
    }

    console.log('\n[1b] 我的消息（含编辑与撤回五项）：五列一行、宽度不越界');
    await closeMenu();
    const myMid = await ev(`(function(){var a=XZ.chat().msgs;for(var i=a.length-1;i>=0;i--){if(a[i].text==='量具-长按菜单宫格第二行')return a[i].id;}return '';})()`);
    await longPress(`.msg[data-mid="${myMid}"] .msg-bubble`);
    const g5 = await ev(`(function(){
      var m=document.querySelector('body > .msg-menu.cx-msgmenu');if(!m)return null;
      var s=getComputedStyle(m),b=m.getBoundingClientRect();
      var its=[].slice.call(m.querySelectorAll('.mm-i'));
      return {cols:s.gridTemplateColumns.trim().split(/\\s+/).filter(Boolean).length,w:b.width,
        left:b.left,right:b.right,vw:innerWidth,count:its.length,
        texts:its.map(function(x){return x.textContent.trim();})};
    })()`);
    ok('五项菜单＝五列且不越界（编辑在列）', !!g5 && g5.count === 5 && g5.cols === 5 && g5.w <= 360 && g5.left >= 0 && g5.right <= g5.vw + 1 && g5.texts.indexOf('编辑') >= 0, JSON.stringify(g5));
    await closeMenu();
    await longPress(`.msg[data-mid="${mid}"] .msg-bubble`);

    if (process.env.XZ_SHOT === '1') {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const dir = path.join(__dirname, '..', '_shots', 'probe');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, 'msg_menu_grid_430.png');
      fs.writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
      console.log('实拍：' + file);
    }

    console.log('\n[2] 反向对照：摘掉 .cx-msgmenu 立刻回落老竖排');
    const rev = await ev(`(function(){
      var m=document.querySelector('body > .msg-menu.cx-msgmenu');if(!m)return null;
      m.classList.remove('cx-msgmenu');
      var s=getComputedStyle(m), svg=m.querySelector('.mm-i svg');
      var r={display:s.display,dir:s.flexDirection,iconW:svg.getBoundingClientRect().width};
      m.classList.add('cx-msgmenu');return r;
    })()`);
    ok('旧类名＝flex 竖排（量具不是空转）', rev && rev.display === 'flex' && rev.dir === 'column', JSON.stringify(rev));

    console.log('\n[3] 功能没跟着排版改坏：点引用仍落引用条');
    await ev(`(function(){var b=document.querySelector('body > .msg-menu.cx-msgmenu [data-mm="quote"]');if(b)b.click();})()`);
    await sleep(150);
    const bar = await ev(`(function(){var b=document.querySelector('#quoteBar');return b&&!b.hidden?b.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    ok('引用条拿到原话', bar.indexOf('量具-长按菜单宫格第一行') >= 0, bar);

    console.log('\n[4] 320 窄屏按项数收列、不折行、不出界');
    await closeMenu();
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    await longPress(`.msg[data-mid="${mid}"] .msg-bubble`);
    const n = await ev(`(function(){
      var m=document.querySelector('body > .msg-menu.cx-msgmenu');if(!m)return null;
      var s=getComputedStyle(m),b=m.getBoundingClientRect();
      var its=[].slice.call(m.querySelectorAll('.mm-i'));
      return {cols:s.gridTemplateColumns.trim().split(/\\s+/).filter(Boolean).length,
        count:its.length,
        left:b.left,right:b.right,top:b.top,bottom:b.bottom,w:b.width,vw:innerWidth,vh:innerHeight,
        maxLabelH:Math.max.apply(null,its.map(function(x){return x.querySelector('span').getBoundingClientRect().height}))};
    })()`);
    ok('窄屏菜单出现', !!n);
    if (n) {
      ok('窄屏仍按项数收列（不空列）', n.cols === Math.min(n.count, 5) && n.w <= 275, n.cols + '/' + n.w + ' n=' + n.count);
      ok('窄屏板不溢出左右', n.left >= 0 && n.right <= n.vw + 1, [n.left, n.right, n.vw].join('/'));
      ok('窄屏板不溢出上下', n.top >= 0 && n.bottom <= n.vh + 1, [n.top, n.bottom, n.vh].join('/'));
      ok('四字标签没折行', n.maxLabelH <= 18, String(n.maxLabelH));
    }

    console.log('\n[5] 底栏菜单不受牵连（仍是老竖排）');
    await closeMenu();
    const barMenu = await ev(`(function(){
      var nav=document.querySelector('.cx .cx-nav:not(.cx-nav-pop)');if(!nav)return null;
      var r=nav.getBoundingClientRect();
      nav.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:Math.round(r.left+20),clientY:Math.round(r.top+r.height/2),button:0,pointerId:11,isPrimary:true}));
      return 1;
    })()`);
    await sleep(650);
    await ev(`(function(){var nav=document.querySelector('.cx .cx-nav:not(.cx-nav-pop)');if(nav)nav.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,button:0,pointerId:11,isPrimary:true}));})()`);
    await sleep(120);
    const bm = await ev(`(function(){var m=document.querySelector('body > .cx-barmenu');if(!m)return null;var s=getComputedStyle(m);return {display:s.display,dir:s.flexDirection,w:m.getBoundingClientRect().width};})()`);
    ok('底栏长按菜单仍是 flex 竖排', barMenu && bm && bm.display === 'flex' && bm.dir === 'column', JSON.stringify(bm));
    await closeMenu();

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
