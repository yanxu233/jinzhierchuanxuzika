/* ===========================================================
   _smoke_design_system.cjs — 美化渐进展开与设计刻度（2026-12-04）
   ① themes.css 有五档间距／圆角／字阶／动效与层级令牌；
   ② 气泡页常用项在前，时间戳／消息分组／头像收进「更多设置」且默认折叠；
   ③ 消息分组成为高级卡片，开关与四档时间轴仍写同一份 look.ext；
   ④ 预览在设置滚动区吸顶，滚动后仍留在视口上沿；
   ⑤ 控件计算样式吃统一刻度，零 JS 异常。
   自起静态服务（随机端口）：node tools/_smoke_design_system.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-design-' + Date.now());
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
let srv, pass = 0, fail = 0, jsErrs = [];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  try { srv && srv.close(); } catch (e) {}
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(ROOT, p);
  if (fp.indexOf(ROOT) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) {
      try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!CDP) await sleep(150);
    }
    const getJSON = (port, p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, r => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 120; i++) {
      try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        jsErrs.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) ||
          m.params.exceptionDetails.text || 'unknown');
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });
    const tok = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ds=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await ev(`localStorage.clear(); 1`);
    await send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide(true)}catch(e){}var b=document.querySelector('#boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);
    await sleep(350);
    await ev(`window.addEventListener('error',function(e){jsErrs.push(String(e.message||e))}); 1`);

    console.log('\n— A. 设计令牌 —');
    const themes = fs.readFileSync(path.join(ROOT, 'css/themes.css'), 'utf8');
    for (const [name, re] of [
      ['间距五档', /--space-1:4px[\s\S]*--space-5:24px/],
      ['圆角三档', /--radius-control:10px[\s\S]*--radius-pill:999px[\s\S]*--radius-paper:16px/],
      ['字阶五档', /--type-1:11px[\s\S]*--type-5:19px/],
      ['动效三档', /--motion-1:120ms[\s\S]*--motion-3:260ms/],
      ['层级三档', /--layer-1:var\(--shadow-1\)[\s\S]*--layer-3:var\(--shadow-3\)/]
    ]) ok(name, re.test(themes));

    console.log('\n— B. 气泡页渐进展开 —');
    await ev(`XZ.openBeautySettings('bub'); 1`); await sleep(650);
    const cards = await ev(`(function(){
      var p=document.querySelector('.lk-pane[data-p="bub"]');if(!p)return null;
      function st(k){var c=p.querySelector('.lk-card[data-card="'+k+'"]');return c?{open:c.classList.contains('is-open'),tier:c.getAttribute('data-tier')}:null}
      return {common:!!p.querySelector('.lk-common-hd'),more:!!p.querySelector('.lk-more-hd'),
        subTabs:[].map.call(p.querySelectorAll('.pg-bar[data-xzseg="ap-bub"] .pg-tab'),function(e){return e.textContent.trim()}),
        fs:st('fs'),preset:st('preset'),color:st('color'),shape:st('shape'),time:st('time'),group:st('group'),av:st('av'),
        groupCtl:!!p.querySelector('#lkMsgGroup'),groupSeg:p.querySelectorAll('.lk-seg[data-sk="msgGroupMin"] button').length};
    })()`);
    /* 2026-12-08 起气泡页用分段条取代旧的「常用设置／更多设置」两枚分组题；
       2026-12-23 把段名写得更直白：字号 / 气泡与卡片 / 时间与头像。 */
    ok('分段条取代了常用／更多分组题（字号 / 气泡与卡片 / 时间与头像）', cards && !cards.common && !cards.more &&
      cards.subTabs.length === 3 && cards.subTabs.join('|') === '字号|气泡与卡片|时间与头像',
      JSON.stringify(cards && { common: cards.common, more: cards.more, subTabs: cards.subTabs }));
    ok('字号、样式、颜色默认摊开', cards && cards.fs.open && cards.preset.open && cards.color.open, JSON.stringify(cards));
    ok('形状、时间戳、消息分组、头像默认收起', cards && !cards.shape.open && !cards.time.open && !cards.group.open && !cards.av.open, JSON.stringify(cards));
    ok('高级卡片标记为 advanced', cards && cards.time.tier === 'advanced' && cards.group.tier === 'advanced' && cards.av.tier === 'advanced', JSON.stringify(cards));
    ok('消息分组控件仍在高级卡片里', cards && cards.groupCtl && cards.groupSeg === 4, JSON.stringify(cards));
    await ev(`(function(){var h=document.querySelector('.lk-card[data-card="group"] .lk-card-hd');if(h)h.click();return 1})()`);
    await sleep(250);
    ok('真点消息分组卡片头能展开', await ev(`(function(){var c=document.querySelector('.lk-card[data-card="group"]');return !!c&&c.classList.contains('is-open')})()`));
    await ev(`(function(){var c=document.querySelector('#lkMsgGroup');if(c){c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}))}return 1})()`);
    await sleep(250);
    ok('分组开关仍写 look.ext', await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).msgGroup===true`));
    await ev(`(function(){var c=document.querySelector('#lkMsgGroup');if(c){c.checked=false;c.dispatchEvent(new Event('change',{bubbles:true}))}return 1})()`);

    console.log('\n— C. 预览吸顶与刻度 —');
    /* 430×900 面板内容能一屏放下（不滚就量不到吸顶）；先压到 430×560 让列表真溢出。 */
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 560, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    const before = await ev(`(function(){var pv=document.querySelector('#lkPv');var bd=pv&&pv.closest('.sheet-bd');return {pv:pv?pv.getBoundingClientRect().top:0,bd:bd?bd.getBoundingClientRect().top:0,pos:pv?getComputedStyle(pv).position:'',st:bd?bd.scrollTop:0}})()`);
    await ev(`(function(){var pv=document.querySelector('#lkPv');var bd=pv&&pv.closest('.sheet-bd');if(bd)bd.scrollTop=520;return 1})()`);
    await sleep(250);
    const after = await ev(`(function(){var pv=document.querySelector('#lkPv');var bd=pv&&pv.closest('.sheet-bd');return {pv:pv?pv.getBoundingClientRect().top:0,bd:bd?bd.getBoundingClientRect().top:0,pos:pv?getComputedStyle(pv).position:'',gap:pv&&bd?pv.getBoundingClientRect().top-bd.getBoundingClientRect().top:999,st:bd?bd.scrollTop:0}})()`);
    ok('预览 position 为 sticky', before && after && before.pos === 'sticky' && after.pos === 'sticky', JSON.stringify({before, after}));
    ok('滚动后预览仍贴在滚动区上沿', after && after.st > 0 && Math.abs(after.gap) <= 10, JSON.stringify(after));
    const style = await ev(`(function(){var h=document.querySelector('.lk-card-hd');var b=document.querySelector('.lk-card-bd');var t=document.querySelector('.lk-top');var p=document.querySelector('.lk-panes');return {gap:t?getComputedStyle(t).gap:'',fs:h?getComputedStyle(h).fontSize:'',dur:b?getComputedStyle(b).transitionDuration:'',radius:p?getComputedStyle(p).borderRadius:''}})()`);
    ok('设置页 computed 吃 8px 间距', style.gap === '8px', JSON.stringify(style));
    ok('卡片头吃 14.5px 字阶', style.fs === '14.5px', JSON.stringify(style));
    ok('折叠动效吃 260ms 档', /0\.26s/.test(style.dur), JSON.stringify(style));
    ok('纸卡吃 16px 玻璃圆角', style.radius === '16px', JSON.stringify(style));

    console.log('\n— C2. 路由页预览吸顶 —');
    await ev(`XZ.closeSheet(); XZ.go('appearance'); 1`); await sleep(900);
    const routeBefore = await ev(`(function(){var pv=document.querySelector('.pane-host .lk-pv');var vb=pv&&pv.closest('.vbody');return {has:!!pv,pos:pv?getComputedStyle(pv).position:'',vb:!!vb}})()`);
    await ev(`(function(){var pv=document.querySelector('.pane-host .lk-pv');var vb=pv&&pv.closest('.vbody');if(vb)vb.scrollTop=520;return 1})()`);
    await sleep(250);
    const routeAfter = await ev(`(function(){var pv=document.querySelector('.pane-host .lk-pv');var vb=pv&&pv.closest('.vbody');return {has:!!pv,pos:pv?getComputedStyle(pv).position:'',gap:pv&&vb?pv.getBoundingClientRect().top-vb.getBoundingClientRect().top:999,st:vb?vb.scrollTop:0}})()`);
    ok('路由页也有预览且为 sticky', routeBefore && routeAfter && routeBefore.has && routeBefore.pos === 'sticky' && routeAfter.pos === 'sticky', JSON.stringify({routeBefore, routeAfter}));
    ok('路由页滚动后预览仍贴顶', routeAfter && routeAfter.st > 0 && Math.abs(routeAfter.gap) <= 10, JSON.stringify(routeAfter));
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    await ev(`XZ.go('home'); 1`); await sleep(500);
    await ev(`XZ.openBeautySettings('bub'); 1`); await sleep(650);

    if (process.env.XZ_SHOT === '1') {
      await ev(`(function(){var bd=document.querySelector('#lkPv').closest('.sheet-bd');if(bd)bd.scrollTop=0;return 1})()`);
      await sleep(200);
      const shotDir = path.join(ROOT, '_shots');
      fs.mkdirSync(shotDir, { recursive: true });
      const day = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, 'design_system_beauty_day.png'), Buffer.from(day.result.data, 'base64'));
      await ev(`(function(){try{XZ.toggleNight()}catch(e){}return 1})()`);
      await sleep(350);
      const night = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shotDir, 'design_system_beauty_night.png'), Buffer.from(night.result.data, 'base64'));
    }

    console.log('\n— D. 零异常 —');
    ok('全程零 JS 异常', jsErrs.length === 0, JSON.stringify(jsErrs.slice(0, 3)));
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('量具出错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome && chrome.kill(); } catch (e) {}
    setTimeout(function () { process.exit(process.exitCode || 0); }, 150);
  }
})();
