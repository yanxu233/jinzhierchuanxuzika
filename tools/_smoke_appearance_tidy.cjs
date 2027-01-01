/* ===========================================================
   _smoke_appearance_tidy.cjs — 美化设置 / 装扮权限收拾 + 换头像系统消息
   （2026-12-24）
   用户：「联系人给我换头像没有系统消息 并且美化设置里的【装扮权限】和美化设置
          这个页面都设计的非常杂乱不方便使用」
   A 源码：decoUse 点池子换头像也落系统消息；玻璃卡收成紧凑两行；非首页页签
     不再顶透明玻璃/用法卡；装扮权限节题与分段匹配；CSS v501 在。
   B 运行期：美化设置路由页 9 页签仍 5+4 两行；首页有玻璃卡与用法卡，切到页面/
     主题/方案/装扮权限时两者收起、回聊天页恢复；玻璃滑杆仍生效；
     装扮权限 hero 紧凑两列、三段各装各自的节、未横溢；
     decoUse 点「我的头像」「TA 的头像」都落对应系统消息，decoChange meAva 照旧；
     320 宽不横溢。
   自起静态服务（随机端口），跑法：node tools/_smoke_appearance_tidy.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_DIR = path.join(__dirname, '..');
const rootDir = process.env.XZ_SERVE === 'dist' ? path.join(SRC_DIR, 'dist') : SRC_DIR;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-aptidy-' + Date.now());
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(rootDir, p);
  if (fp.indexOf(rootDir) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});
process.on('exit', function () {
  try { srv && srv.close(); } catch (e) {}
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

(async () => {
  console.log('=== 美化设置 / 装扮权限收拾（' + (process.env.XZ_SERVE === 'dist' ? 'dist 产物' : '源码') + '） ===');
  const appSrc = fs.readFileSync(path.join(SRC_DIR, 'js/app.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(SRC_DIR, 'js/core.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(SRC_DIR, 'css/muse-views.css'), 'utf8');
  console.log('\n[A] 源码');
  ok('A1 decoUse：点我·头像缩略图换头像后也落 system 行',
    /XZ\.decoUse = function[\s\S]{0,3000}item === 'meAva'[\s\S]{0,1500}给你换了一枚新头像/.test(coreSrc));
  ok('A2 decoUse：点 TA 头像缩略图换头像后也落 system 行',
    /XZ\.decoUse = function[\s\S]{0,3000}item === 'ava'[\s\S]{0,1300}换了一枚新头像/.test(coreSrc));
  ok('A3 decoChange 的 meAva 系统消息仍在（不回归）',
    /XZ\.decoChange = function[\s\S]{0,4200}item === 'meAva'[\s\S]{0,1800}给你换了一枚新头像/.test(coreSrc));
  ok('A4 透明玻璃卡收成紧凑两行（ap-glass-on / ap-glass-pct，不再带 .lk-sec）',
    /id="apGlassCard"[\s\S]{0,700}ap-glass-on[\s\S]{0,500}ap-glass-pct/.test(appSrc) &&
    !/id="apGlassCard"[\s\S]{0,160}class="lk-sec"/.test(appSrc));
  ok('A5 placeApHead 按当前页签挂 ap-not-home（非首页收起玻璃卡/用法卡）',
    /function placeApHead[\s\S]{0,260}classList\.toggle\('ap-not-home', cur !== 'chat'\)/.test(appSrc));
  ok('A6 装扮权限节题与 sectionSeg 分组对齐（TA 的头像 / 我的头像 / 气泡 背景）',
    appSrc.indexOf("sec('TA 的头像')") >= 0 && appSrc.indexOf("sec('我的头像')") >= 0 &&
    appSrc.indexOf("sec('气泡')") >= 0 && appSrc.indexOf("sec('背景')") >= 0 &&
    /heads: \['TA的头像', 'TA的昵称'\]/.test(appSrc) &&
    /heads: \['我的头像', '我的昵称'\]/.test(appSrc));
  ok('A7 CSS v501 与 v505 在（ap-not-home 隐藏 + 玻璃卡紧凑 + 装扮 hero 两列 + 添加区折叠）',
    /v501 · 美化设置与装扮权限收拾/.test(cssSrc) &&
    /\.pane-page\.ap-not-home #apGlassCard/.test(cssSrc) &&
    /\.dk-knobs\{display:grid/.test(cssSrc) &&
    /\.ap-glass \.ap-glass-pct \.lk-range/.test(cssSrc));
  ok('A8 预览变矮（fitLookPv 虚拟页 H=300）', /var W = 430, H = 300;/.test(appSrc));
  ok('A9 主题页玻璃卡也走紧凑两行（st-glass + ap-glass-on/pct）',
    /id="stGlassCard"[\s\S]{0,600}ap-glass-on[\s\S]{0,400}ap-glass-pct/.test(appSrc));
  ok('A10 装扮添加区可折（addFold → details.dk-addfold）与 CSS v505 在',
    /function addFold[\s\S]{0,300}dk-addfold/.test(appSrc) &&
    /v505 · 美化再收拾/.test(cssSrc) && /\.dk-addfold > summary\{/.test(cssSrc));

  await new Promise((res) => { srv.listen(0, '127.0.0.1', res); });
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws; const errors = [];
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) {
      try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!CDP) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 60; i++) {
      try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const ed = m.params && m.params.exceptionDetails || {};
        errors.push((ed.exception && (ed.exception.description || ed.exception.value)) || ed.text || 'exception');
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`!!document.querySelector('.hello-ok')`)) { await sleep(350); break; } await sleep(150); }
    await ev(`(function(){var b=document.querySelector('.hello-ok'); if(b) b.click();})()`);
    for (let i = 0; i < 40; i++) { if (!(await ev(`!!document.querySelector('.hello-ok')`))) { await sleep(300); break; } await sleep(150); }
    await ev(`XZ.go('appearance')`); await sleep(750);

    console.log('\n[B] 美化设置首页（聊天页签）');
    const home0 = await ev(`(function(){
      var tabs=document.querySelector('#apTabs');
      var btns=[].slice.call(tabs.querySelectorAll('button'));
      var tops={}; btns.forEach(function(b){tops[Math.round(b.getBoundingClientRect().top)]=1;});
      var g=document.querySelector('#apGlassCard'), gd=g?getComputedStyle(g):null;
      var gd0=document.querySelector('#apGuide'), g0=gd0?getComputedStyle(gd0):null;
      return { n:btns.length, rows:Object.keys(tops).length, names:btns.map(function(b){return b.textContent.trim()}).join('/'),
        glass:!!g && gd.display !== 'none', glassH: g?Math.round(g.getBoundingClientRect().height):0,
        guide:!!gd0 && g0.display !== 'none',
        off: document.querySelector('.pane-page').classList.contains('ap-not-home'),
        desc: (document.querySelector('#apDesc')||{}).textContent||'' };
    })()`);
    ok('B1 九枚页签原样且仍是两行', home0.n === 9 && home0.rows === 2 &&
      home0.names === '聊天/页面/屏幕/主页/横幅/主题/字体/方案/装扮权限', JSON.stringify({ n: home0.n, rows: home0.rows }));
    ok('B2 首页：透明玻璃卡与用法卡都在、未挂 ap-not-home',
      home0.glass === true && home0.guide === true && home0.off === false, JSON.stringify(home0));
    ok('B3 玻璃卡收成紧凑两行（高度 ≤ 160）', home0.glassH > 40 && home0.glassH <= 160, 'h=' + home0.glassH);
    const pvH0 = await ev(`(function(){var p=document.querySelector('#lkPv');return p?Math.round(p.getBoundingClientRect().height):0})()`);
    ok('B3b 预览已收矮（200 < 高 ≤ 310，首屏能看到控件）', pvH0 > 200 && pvH0 <= 310, 'pvH=' + pvH0);
    const liveHome = await ev(`(function(){var b=document.querySelector('#lkLive');return b?getComputedStyle(b).display:'none'})()`);
    ok('B3c 首页「边看边调」仍在', liveHome !== 'none', liveHome);
    await ev(`(function(){var p=document.querySelector('#apGlassPct');p.value='44';p.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    await sleep(220);
    ok('B4 紧凑玻璃卡滑杆仍生效（44% 落账到 --glass-pct 与读数）',
      (await ev(`getComputedStyle(document.documentElement).getPropertyValue('--glass-pct').trim()`)) === '44%' &&
      (await ev(`(document.querySelector('#apGlassPctV')||{}).textContent`)) === '44%');
    await ev(`(function(){var p=document.querySelector('#apGlassPct');p.value='72';p.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    await sleep(150);

    console.log('\n[C] 切到别的页签：玻璃卡/用法卡收起，回聊天页恢复');
    for (const tk of ['page', 'site', 'scheme', 'deco']) {
      await ev(`(function(){var b=document.querySelector('#apTabs [data-tk="${tk}"]');if(b)b.click();})()`);
      await sleep(650);
      const st = await ev(`(function(){
        var g=document.querySelector('#apGlassCard'), u=document.querySelector('#apGuide')||document.querySelector('#apGuideMore');
        var pg=document.querySelector('.pane-page');
        return { off: pg.classList.contains('ap-not-home'),
          gNone: !g || getComputedStyle(g).display === 'none',
          uNone: !u || getComputedStyle(u).display === 'none',
          desc: (document.querySelector('#apDesc')||{}).textContent||'' };
      })()`);
      ok('C ' + tk + '：ap-not-home 已挂 / 玻璃卡与用法卡收起 / 导语仍在',
        st.off === true && st.gNone === true && st.uNone === true && st.desc.length > 6, JSON.stringify(st));
      if (tk === 'site') {
        const stg = await ev(`(function(){var g=document.querySelector('#stGlassCard');if(!g)return null;return {ap:g.classList.contains('ap-glass'),h:Math.round(g.getBoundingClientRect().height),on:!!document.querySelector('#stGlassOn'),pct:!!document.querySelector('#stGlassPct')};})()`);
        ok('C site：主题页玻璃卡也紧凑（≤160px）且两格在', !!stg && stg.ap && stg.h <= 160 && stg.on && stg.pct, JSON.stringify(stg));
      }
      if (tk === 'site' || tk === 'scheme' || tk === 'deco') {
        const liveD = await ev(`(function(){var b=document.querySelector('#lkLive');return b?getComputedStyle(b).display:'none'})()`);
        ok('C ' + tk + '：边看边调收起（说明保留）', liveD === 'none' &&
          (await ev(`!!document.querySelector('#lkHelp')`)) === true, liveD);
      }
    }
    await ev(`(function(){var b=document.querySelector('#apTabs [data-tk="chat"]');if(b)b.click();})()`);
    await sleep(650);
    const backHome = await ev(`(function(){
      var g=document.querySelector('#apGlassCard'), u=document.querySelector('#apGuide')||document.querySelector('#apGuideMore');
      return { off: document.querySelector('.pane-page').classList.contains('ap-not-home'),
        g: !!g && getComputedStyle(g).display !== 'none',
        u: !!u && getComputedStyle(u).display !== 'none' };
    })()`);
    ok('C 回聊天页：ap-not-home 摘掉、玻璃卡与用法卡回来',
      backHome.off === false && backHome.g === true && backHome.u === true, JSON.stringify(backHome));

    console.log('\n[D] 装扮权限页：hero 紧凑 · 三段各就各位');
    await ev(`(function(){var b=document.querySelector('#apTabs [data-tk="deco"]');if(b)b.click();})()`);
    await sleep(700);
    const dk = await ev(`(function(){
      var h=document.querySelector('#dkWrap > .dk-hero');
      var k=h?h.querySelector('.dk-knobs'):null;
      var cols=k?getComputedStyle(k).gridTemplateColumns.split(' ').filter(Boolean).length:0;
      return { hero:!!h, heroH:h?Math.round(h.getBoundingClientRect().height):0, cols:cols,
        knobs:!!document.querySelector('#dkPace') && !!document.querySelector('#dkRate') && !!document.querySelector('#dkState') && !!document.querySelector('#dkMin') && !!document.querySelector('#dkMax') && !!document.querySelector('#dkTest') && !!document.querySelector('#dkOn'),
        segs:[].map.call(document.querySelectorAll('#dkWrap .pg-tab'),function(b){return b.dataset.pseg}).join(','),
        thirdLayer: document.querySelectorAll('#dkWrap .dk-tab').length,
        secs:[].map.call(document.querySelectorAll('#dkWrap .dm-sec'),function(e){return e.textContent.trim()}).join('|') };
    })()`);
    ok('D1 hero 在且紧凑（≤ 240）、节奏与状态并成两列', dk.hero && dk.heroH <= 240 && dk.heroH > 80 && dk.cols === 2, JSON.stringify(dk));
    ok('D2 hero 控件齐全；三段仍是 TA 的 / 我 / 气泡与背景；无第三层页签',
      dk.knobs && dk.segs === 'ta,me,bub' && dk.thirdLayer === 0, JSON.stringify(dk));
    ok('D3 节题是新的短名（TA 的头像 / TA 的昵称 / 我的头像 / 我的昵称 / 气泡 / 背景）',
      dk.secs === 'TA 的头像|TA 的昵称|我的头像|我的昵称|气泡|背景', dk.secs);
    const segCheck = {};
    for (const k of ['ta', 'me', 'bub']) {
      await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="${k}"]');if(b)b.click();})()`);
      await sleep(220);
      segCheck[k] = await ev(`[].map.call(document.querySelectorAll('#dkWrap [data-pseg-body="${k}"] .dm-sec'),function(e){return e.textContent.trim()}).join(',')`);
    }
    ok('D4 分段落位正确（TA 的头像/昵称 · 我的头像/昵称 · 气泡/背景）',
      segCheck.ta === 'TA 的头像,TA 的昵称' && segCheck.me === '我的头像,我的昵称' && segCheck.bub === '气泡,背景',
      JSON.stringify(segCheck));

    console.log('\n[E] 换头像都要有系统消息（点池子 / 让 TA 换）');
    const E = await ev(`(async function(){
      var cid = XZ.contactId();
      var d = XZ.decoOf(cid);
      d.meAva.pool = []; d.ava.pool = [];
      var r1 = await XZ.decoPoolAdd(cid, 'meAva', ${JSON.stringify(PNG1)});
      var r2 = await XZ.decoPoolAdd(cid, 'meAva', ${JSON.stringify(PNG2)});
      var r3 = await XZ.decoPoolAdd(cid, 'ava', ${JSON.stringify(PNG1)});
      var r4 = await XZ.decoPoolAdd(cid, 'ava', ${JSON.stringify(PNG2)});
      var n0 = (XZ.chat(cid).msgs || []).length;
      await XZ.decoUse(cid, 'meAva', 0);
      var m1 = XZ.chat(cid).msgs || [];
      var n1 = m1.length;
      var a1 = n1 > n0 ? m1[n1 - 1] : null;
      await XZ.decoUse(cid, 'ava', 0);
      var m2 = XZ.chat(cid).msgs || [];
      var n2 = m2.length;
      var a2 = n2 > n1 ? m2[n2 - 1] : null;
      // 点池子改「我的昵称」：落昵称系统行，不误落头像行
      d.meNick.pool = ['小名甲', '小名乙']; d.meNick.at = '';
      n1 = n2;
      await XZ.decoUse(cid, 'meNick', 0);
      var mNick = XZ.chat(cid).msgs || [];
      var aNick = mNick.length > n1 ? mNick[mNick.length - 1] : null;
      // 钟响换装 meAva 照旧落行
      d.meAva.on = true; d.meAva.at = d.meAva.pool[0];
      var item = await XZ.decoChange(cid, 'meAva');
      var m3 = XZ.chat(cid).msgs || [];
      var a3 = m3[m3.length - 1];
      return { pool: [!!r1, !!r2, !!r3, !!r4], item: item,
        a1: a1 ? { from: a1.from, text: a1.text } : null,
        a2: a2 ? { from: a2.from, text: a2.text } : null,
        aNick: aNick ? { from: aNick.from, text: aNick.text } : null,
        a3: a3 ? { from: a3.from, text: a3.text } : null,
        meAva: (XZ.meOf(cid).avatar || '').indexOf('data:image') === 0,
        taAva: (XZ.contact(cid).avatar || '').indexOf('data:image') === 0 };
    })()`);
    ok('E1 点池子换「我的头像」→ 落 system「联系人 给你换了一枚新头像」',
      E.a1 && E.a1.from === 'system' && /给你换了一枚新头像/.test(E.a1.text), JSON.stringify(E.a1));
    ok('E2 点池子换 TA 头像 → 落 system「联系人 换了一枚新头像」',
      E.a2 && E.a2.from === 'system' && /换了一枚新头像/.test(E.a2.text), JSON.stringify(E.a2));
    ok('E3 反向：点池子改「我的昵称」落昵称系统行、不误落头像行',
      E.aNick && E.aNick.from === 'system' && /把你的昵称改成了「小名甲」/.test(E.aNick.text) && !/新头像/.test(E.aNick.text), JSON.stringify(E.aNick));
    ok('E4 钟响换装 meAva 照旧换头像并落 system 行',
      E.item === 'meAva' && E.a3 && E.a3.from === 'system' && /给你换了一枚新头像/.test(E.a3.text), JSON.stringify(E.a3));
    ok('E5 两处头像都真用上池里那张（data:image）', E.meAva && E.taAva, E.pool.join(','));
    await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="ta"]');if(b)b.click();})()`);
    await sleep(350);
    const fold = await ev(`(function(){
      var d=document.querySelector('#dkAvaAdd'); var df=d?d.closest('details.dk-addfold'):null;
      var n=document.querySelectorAll('#dkWrap .dk-addfold').length;
      var open0=df?df.open:null;
      if(df){ var s=df.querySelector('summary'); if(s) s.click(); }
      return {n:n, has:!!df, open0:open0, open1:df?df.open:null,
        sum: df&&df.querySelector('summary')?df.querySelector('summary').textContent:''};
    })()`);
    ok('E6 池子有内容后添加区收成摘要（details 默认关），点摘要能展开',
      fold.has === true && fold.open0 === false && fold.open1 === true && fold.n >= 2 && /添加头像/.test(fold.sum), JSON.stringify(fold));

    console.log('\n[F] 320 宽不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const ov = await ev(`(function(){
      var d=Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth;
      var h=document.querySelector('#dkWrap > .dk-hero');
      var cols=h?getComputedStyle(h.querySelector('.dk-knobs')).gridTemplateColumns.split(' ').filter(Boolean).length:0;
      return { doc:d, cols:cols, heroH:h?Math.round(h.getBoundingClientRect().height):0 };
    })()`);
    ok('F1 320 宽：装扮权限页不横溢，概率/间隔改单列', ov.doc <= 1 && ov.cols === 1, JSON.stringify(ov));
    await ev(`(function(){var b=document.querySelector('#apTabs [data-tk="chat"]');if(b)b.click();})()`);
    await sleep(500);
    const ov2 = await ev(`Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-document.documentElement.clientWidth`);
    ok('F2 320 宽：回聊天页签也不横溢', ov2 <= 1, 'doc=' + ov2);

    console.log('\n[G] 异常');
    ok('G1 全程无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具中断  ' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e2) {}
    try { chrome.kill(); } catch (e2) {}
  }
  console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
