/* ===========================================================
   _smoke_profile_ui_v563.cjs — 联系人主页 UI 收拾（2026-12-31）
   用户：「点联系人头像后打开的页面看这个信件这里，就这些气泡粘一块，
   然后这个图标的话，透出这个图层了，整个页面ui都很奇怪」。
   静态：v563 段在位（画布藏季节天气、纸卡实底、信件行平铺＋圆角 0＋无模糊、
        图标格不透明 --tint、空账本 .rp-list.is-empty 让回 .pf-empty）。
   运行期（430×920 ＋ 夜间 ＋ 玻璃卡档 ＋ 320 窄屏）：
     信件行无底/无圆角/无影/无模糊，行间发丝线，行与行不叠；
     图标格实底不透明（信封不再透出下层）；主卡/小卡出厂纸卡实白无模糊；
     页签胶囊仍玻璃（不破坏 _smoke_glass_site）；用户选玻璃卡仍生效；
     空账本卡片圆角在；320 不横溢；零 JS 异常。
   XZ_SERVE=dist 跑构建产物（静态仍读源码）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8841;
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pfui-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const alphaOf = (bg) => {
  if (!bg) return 0;
  let m = /rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/.exec(bg);
  if (m) return Number(m[1]);
  m = /\/\s*([\d.]+)\)/.exec(bg);
  if (m) return Number(m[1]);
  return 1;
};
const rgbOf = (s) => {
  if (!s) return [];
  let m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(s);
  if (m) return [m[1], m[2], m[3]].map(x => Math.round(Number(x) * 255));
  m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return [];
};

(async () => {
  console.log('\n=== A. 源码 / 样式 ===');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const i = css.lastIndexOf('===================== v563 · 联系人主页 UI 收拾');
  const tail = i > 0 ? css.slice(i) : '';
  ok('v563 联系人主页 UI 收拾段在位', i > 0);
  ok('本页中性画布＋藏季节天气（用户壁纸时不藏）',
    /body\[data-view="profile"\] \.flakes/.test(tail) &&
    /html:not\(\[data-bg="user"\]\) \.view\.pfpage\[data-pf-bg="paper"\]\{[\s\S]{0,260}radial-gradient\(120% 46% at 50% -8%, #ffffff/.test(tail));
  ok('出厂纸卡档主卡/小卡回实纸、去玻璃',
    /\.pfpage\[data-pf-card="paper"\] \.pf-sheet,[\s\S]{0,900}background-color:var\(--paper\);[\s\S]{0,200}backdrop-filter:none/.test(tail));
  ok('信件行平铺：无底无圆角无模糊（高权重压过全站玻璃）',
    /html\[data-glass="1"\] \.pfpage \.pf-pane \.lt-item,[\s\S]{0,400}background:none;[\s\S]{0,200}border-radius:0;[\s\S]{0,200}backdrop-filter:none/.test(tail));
  ok('行间发丝线＋图标格不透明 --tint',
    /\.pfpage \.pf-pane \.lt-item \+ \.lt-item\{border-top:1px solid var\(--edge-hair\)\}/.test(tail) &&
    /\.pfpage \.pf-pane \.lt-ico,[\s\S]{0,260}background-color:var\(--tint\)/.test(tail));
  ok('空账本容器让回 .pf-empty（圆角实纸卡）',
    /\.pfpage\[data-pf-card="paper"\] \.rp-list\.is-empty,[\s\S]{0,300}border-radius:0;[\s\S]{0,100}box-shadow:none/.test(tail));

  const j565 = css.lastIndexOf('v565 · 联系人主页视觉抛光');
  const t565 = j565 > 0 ? css.slice(j565) : '';
  ok('v565 视觉抛光段在位（墨底选中页签 / 信件两列网格 / 日期小标发丝线）',
    j565 > 0 &&
    /\.pf-tabs \.pf-tab\.on\{[\s\S]{0,120}background:var\(--ink-fill\)/.test(t565) &&
    /\.pf-pane \.lt-row\{[\s\S]{0,200}grid-template-columns:minmax\(0,1fr\) auto/.test(t565) &&
    /\.dl-daysub::after\{[\s\S]{0,120}height:1px/.test(t565));

  const j566 = css.lastIndexOf('v566 · 联系人主页细节层级');
  const t566 = j566 > 0 ? css.slice(j566) : '';
  ok('v566 细节层级段在位（未读淡提示 / 日期渐变线 / 速览胶囊主次）',
    j566 > 0 &&
    /\.lt-item\.is-unread \.lt-tt\{[\s\S]{0,120}font-weight:600/.test(t566) &&
    /\.dl-daysub::after\{[\s\S]{0,120}linear-gradient\(90deg,var\(--edge-hair\),transparent\)/.test(t566) &&
    /\.pf-pills \.pf-annpill\.pf-dailypill\{[\s\S]{0,180}background-color:var\(--paper\)/.test(t566));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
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
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; }
      catch (e) {}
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });

    const token = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + token });
    for (let k = 0; k < 100; k++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    for (let k = 0; k < 80; k++) {
      const gone = await ev(`(function(){var b=document.getElementById('boot');return !b||b.classList.contains('hide')||getComputedStyle(b).opacity==='0'||b.style.display==='none';})()`).catch(() => false);
      if (gone) break;
      await sleep(150);
    }
    await sleep(350);
    await ev(`(function(){document.querySelectorAll('.confirm,.hello,.gate,.modal,.sheet-ov,.ov').forEach(function(e){if(e&&getComputedStyle(e).position==='fixed')e.style.display='none';});return 1;})()`);
    await ev(`(function(){
      var now=Date.now(); var L=XZ.letters(); L.length=0;
      L.push({id:'lt1',from:'ta',kind:'proactive',cid:'c0',text:'今天路过一家很好吃的面包店，买了一块海盐卷给你留着。',t:now-60000,read:false});
      L.push({id:'lt2',from:'ta',kind:'reply',cid:'c0',text:'嗯，我收到了。你写的那些话我读了两遍。',t:now-3600000,read:false});
      L.push({id:'lt3',from:'ta',kind:'proactive',cid:'c0',text:'晚上下雨了，窗外的声音很好听。',t:now-7200000,read:true});
      XZ.touch(); if(XZ.save) XZ.save(); return 1;})()`);
    for (let k = 0; k < 60; k++) {
      await ev(`location.hash='#/profile?cid=c0'; 1`);
      if (await ev(`!!document.querySelector('.view.pfpage')`).catch(() => false)) break;
      await sleep(180);
    }
    await sleep(450);
    /* 切页过渡（html.xz-vt/.xz-turning）期间全局摘玻璃；等它收干净再量，
       否则并发跑测试/慢机上会量到过渡中的 backdrop-filter:none。 */
    for (let k = 0; k < 60; k++) {
      const vt = await ev(`document.documentElement.classList.contains('xz-vt') || document.documentElement.classList.contains('xz-turning')`).catch(() => false);
      if (!vt) break;
      await sleep(100);
    }
    await sleep(120);
    /* 流畅模式（xz-flow，默认开）会全站摘掉 backdrop-filter；本支量的是玻璃口径，先关掉它。 */
    await ev(`(function(){if (XZ.flowSet) XZ.flowSet(false); return 1;})()`);
    await sleep(150);
    ok('联系人主页已打开', await ev(`!!document.querySelector('.view.pfpage')`));
    await ev(`(function(){var b=document.querySelector('.pf-tab[data-k="letter"]'); if(b) b.click(); return !!b;})()`);
    await sleep(450);

    console.log('\n=== B. 运行期（430×920 日间） ===');
    const day = await ev(`(function(){
      var q=function(s){var e=document.querySelector(s);if(!e)return null;var c=getComputedStyle(e),r=e.getBoundingClientRect();
        return {bg:c.backgroundColor,bi:c.backgroundImage,bf:c.backdropFilter||c.webkitBackdropFilter||'none',br:c.borderRadius,
          sh:c.boxShadow,bt:c.borderTopWidth,bc:c.borderTopColor,bs:c.borderTopStyle,x:r.x,y:r.y,w:r.width,h:r.height};};
      var rows=[].slice.call(document.querySelectorAll('#ltList .lt-item'));
      var rects=rows.map(function(e){var r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,h:r.height};});
      var noOverlap=true;
      for(var i=1;i<rects.length;i++){ if(rects[i].top < rects[i-1].bottom - 0.6) noOverlap=false; }
      return {
        n:rows.length, item:q('#ltList .lt-item'), ico:q('#ltList .lt-ico'), svg:q('#ltList .lt-ico svg'),
        sheet:q('.pf-sheet'), stat:q('.gb-stat'), tabs:q('.pf-tabs'), tabOn:q('.pf-tab.on'),
        sideSel:q('.pf-side-tabs .gb-tab.sel'), page:q('.view.pfpage'),
        flakes:(function(){var f=document.querySelector('.flakes');return f?getComputedStyle(f).display:'none';})(),
        noOverlap:noOverlap, rects:rects,
        dividers: rows.filter(function(e,i){return i>0 && parseFloat(getComputedStyle(e).borderTopWidth)>=0.5 && getComputedStyle(e).borderTopStyle==='solid';}).length,
        item2:(function(){var e=document.querySelectorAll('#ltList .lt-item')[2];if(!e)return null;var c=getComputedStyle(e);return {bt:c.borderTopWidth,bs:c.borderTopStyle,bc:c.borderTopColor};})()
      };
    })()`);
    ok('信件行已渲染 3 条且互不重叠', day.n === 3 && day.noOverlap === true, JSON.stringify(day.rects));
    ok('信件行：透明底／无图／无模糊／无影／圆角 0',
      day.item && alphaOf(day.item.bg) === 0 && day.item.bi === 'none' && day.item.bf === 'none' &&
      day.item.sh === 'none' && day.item.br === '0px', JSON.stringify(day.item));
    ok('信件行间发丝线在位（同日相邻行有分隔）', day.dividers >= 1 && day.item2 && parseFloat(day.item2.bt) >= 0.5 && day.item2.bs === 'solid', JSON.stringify({dividers:day.dividers, item3:day.item2}));
    ok('图标格不透明（--tint 实底）', day.ico && alphaOf(day.ico.bg) === 1 && day.ico.bf === 'none', JSON.stringify(day.ico));
    ok('图标格内 SVG 尺寸正常', day.svg && Math.round(day.svg.w) === 19 && Math.round(day.svg.h) === 19, JSON.stringify(day.svg));
    ok('出厂纸卡主卡实白无模糊', day.sheet && alphaOf(day.sheet.bg) === 1 && day.sheet.bf === 'none' && day.sheet.bi === 'none', JSON.stringify(day.sheet));
    ok('统计小卡实白无模糊', day.stat && alphaOf(day.stat.bg) === 1 && day.stat.bf === 'none', JSON.stringify(day.stat));
    ok('顶栏页签胶囊仍玻璃（既有玻璃口径不破）',
      day.tabs && alphaOf(day.tabs.bg) > 0.3 && alphaOf(day.tabs.bg) < 0.98 && /blur/.test(day.tabs.bf) && /linear-gradient/.test(day.tabs.bi), JSON.stringify(day.tabs));
    ok('页签选中实底、无模糊', day.tabOn && alphaOf(day.tabOn.bg) === 1 && day.tabOn.bf === 'none', JSON.stringify(day.tabOn));
    ok('「TA 的 / 我的」选中片实白', day.sideSel && alphaOf(day.sideSel.bg) === 1 && day.sideSel.bf === 'none', JSON.stringify(day.sideSel));
    ok('本页画布为中性素白、已藏雪花', alphaOf(day.page.bg) === 1 && /radial-gradient/.test(day.page.bi) && day.flakes === 'none', JSON.stringify({bg: day.page.bg, flakes: day.flakes}));

    const polish = await ev(`(function(){
      var on=document.querySelector('.pf-tab.on'), off=document.querySelector('.pf-tab:not(.on)');
      var cOn=getComputedStyle(on), cOff=getComputedStyle(off);
      var row=document.querySelector('#ltList .lt-item');
      var tt=row.querySelector('.lt-tt'), tm=row.querySelector('.lt-tm'), sub=row.querySelector('.lt-sub');
      var rRow=row.getBoundingClientRect(), rTt=tt.getBoundingClientRect(), rTm=tm.getBoundingClientRect(), rSub=sub.getBoundingClientRect();
      var ds=document.querySelector('#ltList .dl-daysub'); var cds=getComputedStyle(ds), cda=getComputedStyle(ds,'::after');
      return {onBg:cOn.backgroundColor, onFg:cOn.color, offBg:cOff.backgroundColor,
        rowRight:rRow.right, tmRight:rTm.right, tmTop:rTm.top, ttTop:rTt.top, subTop:rSub.top,
        dsFs:parseFloat(cds.fontSize), dsAfter:cda.content, dsAfterH:cda.height};
    })()`);
    const onBg = rgbOf(polish.onBg), onFg = rgbOf(polish.onFg);
    ok('选中页签墨底纸字（与字卡库同一枚深色强调）',
      onBg.length >= 3 && onBg[0] < 140 && onFg.length >= 3 && onFg[0] > 200 && alphaOf(polish.offBg) === 0,
      JSON.stringify({onBg: polish.onBg, onFg: polish.onFg, offBg: polish.offBg}));
    await ev(`(function(){document.querySelector('.view.pfpage').setAttribute('data-pf-tabs','bare');return 1;})()`);
    await sleep(260);
    const bareTab = await ev(`getComputedStyle(document.querySelector('.pf-tab.on')).backgroundColor`);
    await ev(`(function(){document.querySelector('.view.pfpage').setAttribute('data-pf-tabs','pill');return 1;})()`);
    await sleep(260);
    const bareRgb = rgbOf(bareTab);
    ok('「素排」外观档仍走淡底（不被墨底覆盖）', bareRgb.length >= 3 && bareRgb[0] > 230, bareTab);
    ok('信件时刻贴右贴顶、摘要另起一行铺满',
      polish.tmRight >= polish.rowRight - 14 && Math.abs(polish.tmTop - polish.ttTop) <= 8 && polish.subTop > polish.tmTop + 10,
      JSON.stringify(polish));
    ok('日期小标 11px 且右侧发丝线在位',
      polish.dsFs >= 11 && polish.dsAfter !== 'none' && parseFloat(polish.dsAfterH) >= 0.5, JSON.stringify({fs:polish.dsFs, after:polish.dsAfter, h:polish.dsAfterH}));

    const hier = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('#ltList .lt-item'));
      var info=rows.map(function(r){
        var sub=getComputedStyle(r.querySelector('.lt-sub')), tt=getComputedStyle(r.querySelector('.lt-tt')), ico=getComputedStyle(r.querySelector('.lt-ico'));
        return {unread:r.classList.contains('is-unread'), subColor:sub.color, subFw:sub.fontWeight, ttColor:tt.color, ttFw:tt.fontWeight, icoBg:ico.backgroundColor, icoSh:ico.boxShadow};
      });
      var q=function(e){if(!e)return null;var c=getComputedStyle(e);return {bg:c.backgroundColor, fw:c.fontWeight, sh:c.boxShadow, color:c.color};};
      var ds=document.querySelector('#ltList .dl-daysub'); var cda=getComputedStyle(ds,'::after');
      return {rows:info, daily:q(document.querySelector('#pfDailyPill')), anniv:q(document.querySelector('#pfAnnivPill')),
        dsAfterBi:cda.backgroundImage, dsAfterColor:cda.backgroundColor};
    })()`);
    const unreadRows = hier.rows.filter(r => r.unread), readRows = hier.rows.filter(r => !r.unread);
    ok('未读信低对比提示：仅未读行带 is-unread，已读不带', unreadRows.length === 2 && readRows.length === 1, JSON.stringify(hier.rows.map(r => r.unread)));
    ok('未读行字重/墨色更实、图标格白底描圈，已读行退半档',
      unreadRows.every(r => Number(r.ttFw || 0) >= 600 && Number(r.subFw || 0) >= 500 && alphaOf(r.icoBg) === 1) &&
      readRows.every(r => Number(r.ttFw) <= 500 && rgbOf(unreadRows[0].subColor).reduce((a, b) => a + b, 0) < rgbOf(r.subColor).reduce((a, b) => a + b, 0)) &&
      unreadRows[0].icoBg !== readRows[0].icoBg,
      JSON.stringify({u: unreadRows[0], r: readRows[0]}));
    ok('速览胶囊分主次：今日留言实白墨字有影，纪念日淡底无影',
      hier.daily && alphaOf(hier.daily.bg) === 1 && Number(hier.daily.fw) >= 600 && hier.daily.sh !== 'none' &&
      hier.anniv && alphaOf(hier.anniv.bg) < 0.5 && Number(hier.anniv.fw) <= 400 && hier.anniv.sh === 'none' &&
      hier.daily.bg !== hier.anniv.bg, JSON.stringify({d: hier.daily, a: hier.anniv}));
    ok('日期小标发丝线改向右渐隐的柔和线',
      /linear-gradient/.test(hier.dsAfterBi) && hier.dsAfterColor === 'rgba(0, 0, 0, 0)', JSON.stringify({bi: hier.dsAfterBi, c: hier.dsAfterColor}));

    console.log('\n=== C. 夜间 / 玻璃卡档 / 空账本 / 320 ===');
    await ev(`(function(){document.documentElement.setAttribute('data-theme','night');return 1;})()`);
    await sleep(350);
    const night = await ev(`(function(){
      var q=function(s){var e=document.querySelector(s);if(!e)return null;var c=getComputedStyle(e);return {bg:c.backgroundColor,bf:c.backdropFilter||c.webkitBackdropFilter||'none',bi:c.backgroundImage};};
      return {item:q('#ltList .lt-item'), ico:q('#ltList .lt-ico'), sheet:q('.pf-sheet'), page:q('.view.pfpage')};
    })()`);
    ok('夜间：信件行仍透明、图标格实底、主卡实底无模糊',
      alphaOf(night.item.bg) === 0 && alphaOf(night.ico.bg) === 1 && alphaOf(night.sheet.bg) === 1 && night.sheet.bf === 'none', JSON.stringify(night));
    ok('夜间：画布是深炭底（不是透明透出天气）', alphaOf(night.page.bg) === 1 && /night|20, 21, 24|rgb\(2[0-9], 2[0-9], 2[0-9]\)/.test(night.page.bg + ' ' + night.page.bi), JSON.stringify(night.page));
    await ev(`(function(){document.documentElement.removeAttribute('data-theme');document.querySelector('.view.pfpage').setAttribute('data-pf-card','glass');return 1;})()`);
    await sleep(350);
    const glass = await ev(`(function(){var e=document.querySelector('.pf-sheet');var c=getComputedStyle(e);return {bg:c.backgroundColor,bf:c.backdropFilter||c.webkitBackdropFilter||'none',bi:c.backgroundImage};})()`);
    ok('用户选「玻璃」内页卡：主卡仍半透＋模糊（设置生效）',
      alphaOf(glass.bg) > 0.3 && alphaOf(glass.bg) < 0.98 && /blur/.test(glass.bf), JSON.stringify(glass));
    await ev(`(function(){document.querySelector('.view.pfpage').setAttribute('data-pf-card','paper');return 1;})()`);
    await sleep(250);

    await ev(`(function(){var b=document.querySelector('.pf-tab[data-k="bank"]');if(b)b.click();return !!b;})()`);
    await sleep(400);
    const bank = await ev(`(function(){
      var q=function(s){var e=document.querySelector(s);if(!e)return null;var c=getComputedStyle(e),r=e.getBoundingClientRect();return {bg:c.backgroundColor,br:c.borderRadius,bf:c.backdropFilter||c.webkitBackdropFilter||'none',w:r.width,h:r.height};};
      return {list:q('#bkList'), empty:q('#bkList .pf-empty')};
    })()`);
    ok('空账本：容器让位、.pf-empty 是圆角实纸卡（不再直角白块）',
      bank.list && alphaOf(bank.list.bg) === 0 && bank.empty && parseFloat(bank.empty.br) >= 12 &&
      alphaOf(bank.empty.bg) === 1 && bank.empty.bf === 'none' && bank.empty.h > 60, JSON.stringify(bank));

    await ev(`(function(){var b=document.querySelector('.pf-tab[data-k="letter"]');if(b)b.click();return !!b;})()`);
    await sleep(350);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: true });
    await sleep(450);
    const narrow = await ev(`(function(){
      return {over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        paneOver: (function(){var p=document.querySelector('#pfPane');return p?p.scrollWidth-p.clientWidth:0;})(),
        rowOk: [].slice.call(document.querySelectorAll('#ltList .lt-item')).every(function(e){var r=e.getBoundingClientRect();return r.left>=0 && r.right<=320.5;}),
        fs: parseFloat(getComputedStyle(document.querySelector('#ltList .lt-tm')).fontSize)};
    })()`);
    ok('320 窄屏：不横溢、信件行不出屏、时间字号 ≥11px',
      narrow.over <= 0 && narrow.paneOver <= 0 && narrow.rowOk && narrow.fs >= 11, JSON.stringify(narrow));
    ok('全程零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(250);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
