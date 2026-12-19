/* ===========================================================
   _smoke_drawer_refined.cjs — 侧边栏精致化（2026-12-15，v437）
   跑法：node tools/_smoke_drawer_refined.cjs（自起 8877 server）
   守：① 顶上是镂空心形头像＋星饰名字＋状态行，花边/星点在、不挡点击；
       ② 行是轻字重＋细线图标＋点线引线＋细箭头，行高仍 58~70、左右内距 14/14；
       ③ 分组章题靠左（✦ ＋字距）、点线分隔，联系人底边仍与章题同色；
       ④ 夜间跟随 --solid / 墨色，不写死色值；零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = Number(process.env.DR_PORT) || 8877;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-refined-' + Date.now());
const VW = Number(process.env.DR_VW) || 430, VH = Number(process.env.DR_VH) || 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

function cssChecks() {
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  var topAt = app.indexOf("'<div class=\"dw-top\">' +");
  ok('A1  app.js 顶部房间：原头像/名字/状态行已删，换成两个正方形天气小组件（drawerWxHTML）',
    /function\s+drawerWxHTML\s*\(/.test(app) && topAt >= 0 && app.indexOf('drawerWxHTML() +', topAt) > topAt &&
    app.indexOf('drawerHeroHTML') < 0 && app.indexOf('class="dw-hero') < 0 &&
    /class="dw-wxg dw-wxg-real"/.test(app) && /class="dw-wxg dw-wxg-sim"/.test(app) &&
    /XZ\.openRealWeather/.test(app) && /XZ\.openWeather\(\)/.test(app));
  ok('A2  行尾只有细箭头，没有点线引线/星饰（.dw-ar；无 .dw-lead/.dw-tline）',
    /class="dw-ar"/.test(app) && app.indexOf('dw-lead') < 0 && app.indexOf('dw-tline') < 0 && app.indexOf('dw-star') < 0);
  ok('A3  v437 段落与心形遮罩在', css.indexOf('v437 · 侧边栏精致化') >= 0 && css.indexOf('--dw-heart:url("data:image/svg+xml') >= 0);
  ok('A4  纸面干净：没有花边 SVG / 星点背景（按全站实线发丝线风格）',
    app.indexOf('dw-lace') < 0 && css.indexOf('.dw-lace') < 0 &&
    !/\.drawer\{[\s\S]{0,900}radial-gradient/.test(css.slice(css.indexOf('v437 · 侧边栏精致化'))));
  ok('A5  行左/右内距仍是 14px（v335 口径）', /\.drawer-list \.drawer-item\{[^}]*padding:11px 14px/.test(css));
  var i437 = css.indexOf('v437 · 侧边栏精致化');
  var v437 = css.slice(css.lastIndexOf('/*', i437)).replace(/\/\*[\s\S]*?\*\//g, '');
  ok('A6  全段零虚线零星饰；分组/联系人/常驻/顶卡共用大圆角玻璃卡规则，章题内不画线（参考图玻璃卡 --dw-card）',
    v437.indexOf('dotted') < 0 && v437.indexOf('✦') < 0 &&
    /\.drawer-list > \.dw-top[\s\S]{0,400}border-radius:24px[\s\S]{0,200}background:var\(--dw-card\)/.test(v437) &&
    /\.drawer-list \.dw-gt\{[^}]*border-bottom:0 solid var\(--dw-card-line\)/.test(v437) &&
    /\.drawer-list \.dw-gt::after\{[\s\S]{0,80}margin-left:auto/.test(v437));
  var toolsDef = (app.match(/var TOOLS = \[([\s\S]*?)\];/) || [])[1] || '';
  var dvDef = (app.match(/var DV_SETS = \[([\s\S]*?)\n  \];/) || [])[1] || '';
  ok('A8  底栏 TOOLS 换回 notify、去掉 weather；设置目录不再摆 notify 第二处',
    toolsDef.indexOf("k: 'notify'") >= 0 && toolsDef.indexOf("k: 'weather'") < 0 &&
    dvDef.indexOf("k: 'notify'") < 0 &&
    /var RWX_KEY/.test(app) && /api\.open-meteo\.com/.test(app));
  ok('A7  纸面跟 --dw-bg（参考图灰底）、底栏也是圆角玻璃卡；夜间只走变量',
    /\.drawer\{[\s\S]{0,1600}background:var\(--dw-bg\)/.test(v437) &&
    /html\[data-theme="night"\] \.drawer\{[\s\S]{0,300}--dw-bg:var\(--bg-2\)/.test(v437) &&
    /\.drawer \.dw-foot\{[\s\S]{0,320}border-radius:24px;[\s\S]{0,200}background:var\(--dw-card\)/.test(v437));
}

(async () => {
  cssChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT_HTTP, '127.0.0.1', r));
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 100 && !devPort; i++) {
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
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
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
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && d.exception.description) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ === 'object' && !!XZ.openDrawer && !!document.querySelector('.view')`).catch(() => false)) break;
      await sleep(200);
    }
    await sleep(500);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn,button');if(b)b.click();else c.remove();}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1;})()`);
    await ev(`(function(){var c=XZ.contact(XZ.contactId()); c.status='在发呆'; return c.status;})()`);
    await ev(`XZ.openDrawer(); 1`); await sleep(600);

    console.log('\nB. 430×920 真开抽屉');
    await ev(`(function(){ XZ.season.setWeather('storm'); return XZ.season.weather(); })()`);
    await sleep(240);
    await ev(`XZ.closeDrawer && XZ.closeDrawer(); XZ.openDrawer(); 1`); await sleep(500);
    const widgets = await ev(`(function(){
      var top=document.querySelector('.drawer-list > .dw-top');
      var list=document.querySelector('.drawer .drawer-list');
      var row=top&&top.querySelector('.dw-wxrow');
      var ws=row?[].slice.call(row.querySelectorAll('.dw-wxg')):[];
      var rects=ws.map(function(e){var r=e.getBoundingClientRect();return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)};});
      var real=row&&row.querySelector('.dw-wxg-real'), sim=row&&row.querySelector('.dw-wxg-sim');
      var hero=document.querySelector('.drawer .dw-hero');
      var main=sim&&sim.querySelector('.dw-wxg-main'), sub=sim&&sim.querySelector('.dw-wxg-sub');
      var lace=!!document.querySelector('.drawer .dw-lace') || !!document.querySelector('.drawer .dw-star');
      var tool=document.querySelector('.drawer .dw-foot .dw-tool');
      var hit=false;
      if(tool){var tr=tool.getBoundingClientRect();var h=document.elementFromPoint(tr.left+tr.width/2,tr.top+tr.height/2);hit=!!(h&&(h===tool||tool.contains(h)));}
      return {
        topFirst: list&&list.firstElementChild?list.firstElementChild.className:'',
        inTop: !!(top && row && row.closest('.dw-top')===top),
        n: ws.length, rects: rects, hero: !!hero, lace: lace, toolHit: hit,
        real: !!real && !!real.querySelector('.dw-wxg-ic svg') && !!real.querySelector('.dw-wxg-main') && !!real.querySelector('.dw-wxg-sub'),
        sim: !!sim && !!sim.querySelector('.dw-wxg-ic svg') && !!main && main.textContent.trim()==='雷雨' && !!sub && sub.textContent.indexOf('模拟天气')>=0,
        simK: sim && sim.getAttribute('data-k')
      };
    })()`);
    ok('B1  顶部头像/名字/状态行已删，.dw-top 里换成两个天气小组件（列表第一子仍是 dw-top）',
      widgets.topFirst === 'dw-top' && widgets.inTop === true && widgets.n === 2 && widgets.hero === false, JSON.stringify(widgets));
    ok('B2  两个小组件都是正方形并排（宽≈高、同一行、左右不重叠）',
      widgets.rects.length === 2 && widgets.rects.every(function(r){ return r.w >= 70 && Math.abs(r.w - r.h) <= 2; }) &&
      Math.abs(widgets.rects[0].y - widgets.rects[1].y) <= 1 && widgets.rects[1].x >= widgets.rects[0].x + widgets.rects[0].w - 1,
      JSON.stringify(widgets.rects));
    ok('B3  左＝真实天气（图标/读数/副标），右＝模拟天气（图标/当前档「雷雨」/副标，data-k=weather）',
      widgets.real === true && widgets.sim === true && widgets.simK === 'weather', JSON.stringify({real:widgets.real,sim:widgets.sim}));
    ok('B4  纸面干净（无花边/星饰元素），底栏仍可点', widgets.lace === false && widgets.toolHit === true);

    await ev(`document.querySelector('.drawer .dw-wxg-sim').click(); 1`); await sleep(420);
    const simOpen = await ev(`(!!document.querySelector('.sheet') && document.querySelector('.sheet').textContent.indexOf('安安静静')>=0 && !document.querySelector('.drawer-ov'))`);
    ok('B4a 点右枚（模拟天气）打开天气面板并收抽屉', simOpen === true, simOpen);
    await ev(`XZ.closeSheet && XZ.closeSheet(); XZ.openDrawer(); 1`); await sleep(420);
    await ev(`document.querySelector('.drawer .dw-wxg-real').click(); 1`); await sleep(420);
    const realOpen = await ev(`(!!document.querySelector('.sheet') && /真实天气/.test(document.querySelector('.sheet').textContent) && !!document.querySelector('.sheet .rwx-panel') && !document.querySelector('.drawer-ov'))`);
    ok('B4b 点左枚（真实天气）打开真实天气详情面板并收抽屉', realOpen === true, realOpen);
    await ev(`XZ.closeSheet && XZ.closeSheet(); XZ.openDrawer(); 1`); await sleep(420);

    const rows = await ev(`(function(){
      var rs=[].slice.call(document.querySelectorAll('.drawer-list .drawer-item'));
      var bad=[], hs=[];
      rs.forEach(function(r){
        var cs=getComputedStyle(r), dl=r.querySelector('.dl'),
            ar=r.querySelector('.dw-ar'), di=r.querySelector('.di svg'),
            sub=r.querySelector('.dl small');
        var okr=!!(dl&&!r.querySelector('.dw-lead')&&!r.querySelector('.dw-tline')&&ar&&di&&sub);
        var ri=getComputedStyle(r,'::after');
        var rc=r.getBoundingClientRect();
        hs.push(Math.round(rc.height));
        if(!okr || cs.paddingLeft!=='14px' || cs.paddingRight!=='14px' || ri.content!=='none' ||
           parseFloat(getComputedStyle(di).width)!==19) bad.push(r.dataset.k||'?');
      });
      return {n:rs.length, bad:bad, minH:Math.min.apply(null,hs), maxH:Math.max.apply(null,hs)};
    })()`);
    ok('B5  每一行：无引线/无星饰，箭头/19px 图标/副标齐、左右内距 14/14、::after 仍空',
      rows.n >= 11 && rows.bad.length === 0, JSON.stringify(rows));
    ok('B6  行高 58~70（没被做胖）', rows.minH >= 58 && rows.maxH <= 70, rows.minH + '~' + rows.maxH);

    const chromeGeo = await ev(`(function(){
      var gt=document.querySelector('.drawer-list .dw-gt');
      var cbh=document.querySelector('.drawer-list .dw-cbook-hd > span');
      var cb=document.querySelector('.drawer-list .dw-cbook');
      var cs=gt?getComputedStyle(gt):null, gb=gt?getComputedStyle(gt,'::before'):null;
      var gbr=gt?gt.getBoundingClientRect():null;
      var title=document.querySelector('.drawer-list .dw-gt') ? document.querySelector('.drawer-list .dw-gt').getBoundingClientRect() : null;
      var tool=document.querySelector('.drawer .dw-foot .dw-tool');
      var tr=tool?tool.getBoundingClientRect():null;
      var hit=tr?document.elementFromPoint(tr.left+tr.width/2, tr.top+tr.height/2):null;
      return {
        justify: cs?cs.justifyContent:'',
        star: gb?String(gb.content):'',
        bstyle: gt?getComputedStyle(gt).borderBottomStyle:'',
        gtW: gt?parseFloat(getComputedStyle(gt).borderBottomWidth):0,
        cbStyle: cb?getComputedStyle(cb).borderBottomStyle:'',
        cbW: cb?parseFloat(getComputedStyle(cb).borderBottomWidth):0,
        cbColor: cb?getComputedStyle(cb).borderBottomColor:'',
        gtColor: gt?getComputedStyle(gt).borderBottomColor:'',
        cbhBefore: cbh?String(getComputedStyle(cbh,'::before').content):'',
        cbhStyle: cbh?getComputedStyle(cbh.parentNode).borderBottomStyle:'',
        cbhW: cbh?parseFloat(getComputedStyle(cbh.parentNode).borderBottomWidth):0,
        heroW: (function(){var e=document.querySelector('.drawer-list .dw-hero');return e?parseFloat(getComputedStyle(e).borderBottomWidth):0;})(),
        card: function(sel){var e=document.querySelector(sel);if(!e)return null;var c=getComputedStyle(e);
          return {r:parseFloat(c.borderTopLeftRadius),bg:c.backgroundColor,bw:parseFloat(c.borderBottomWidth),sh:c.boxShadow};},
        cards: (function(){
          var f=function(sel){var e=document.querySelector(sel);if(!e)return null;var c=getComputedStyle(e);
            return {r:parseFloat(c.borderTopLeftRadius),bg:c.backgroundColor,bw:parseFloat(c.borderBottomWidth),sh:c.boxShadow};};
          return {top:f('.drawer-list > .dw-top'),cbook:f('.drawer-list .dw-cbook'),fn:f('.drawer-list .dw-fn'),foot:f('.drawer .dw-foot')};
        })(),
        fnWrap: (function(){
          var fn=document.querySelector('.drawer-list .dw-fn'), sc=document.querySelector('.drawer-list .dw-fn-scroll');
          var wr=document.querySelector('.drawer-list .dw-watchrow'), gr=document.querySelector('.drawer-list .dw-grp');
          if(!fn||!sc) return null;
          var r=fn.getBoundingClientRect();
          return {hasScroll: fn.contains(sc) && !!wr && sc.contains(wr) && !!gr && sc.contains(gr),
            sh: sc.scrollHeight, ch: sc.clientHeight, top: Math.round(r.top), bottom: Math.round(r.bottom),
            watchBg: wr?getComputedStyle(wr).backgroundColor:'', grpBg: gr?getComputedStyle(gr).backgroundColor:''};
        })(),
        toolHit: hit && tool ? (hit===tool || tool.contains(hit)) : false,
        toolW: tr?Math.round(tr.width):0
      };
    })()`);
    ok('B7  章题靠左、无星饰、卡内不画线；顶/联系人/功能/底栏四张 24 圆角无边框卡都在（v443 参考图风）',
      chromeGeo.justify === 'flex-start' && chromeGeo.star === 'none' && chromeGeo.gtW === 0 &&
      ['top','cbook','fn','foot'].every(function(k){
        var c=chromeGeo.cards && chromeGeo.cards[k];
        return c && c.r >= 20 && !!c.bg && !/rgba\(0, 0, 0, 0\)/.test(c.bg) && c.sh && c.sh !== 'none';
      }),
      JSON.stringify(chromeGeo.cards));
    ok('B8  节头/头不另画线，底栏图标 36 且点得到（卡没挡手）',
      chromeGeo.cbhBefore === 'none' && chromeGeo.cbhW === 0 && chromeGeo.heroW === 0 &&
      chromeGeo.toolW === 36 && chromeGeo.toolHit === true,
      JSON.stringify({ before: chromeGeo.cbhBefore, cbhW: chromeGeo.cbhW, heroW: chromeGeo.heroW, w: chromeGeo.toolW, hit: chromeGeo.toolHit }));

    const geom = await ev(`(function(){
      var d=document.querySelector('.drawer'), app=document.querySelector('.app');
      var ts=[].slice.call(document.querySelectorAll('.dw-foot .dw-tool'));
      return {ratio: d.getBoundingClientRect().width / app.getBoundingClientRect().width,
        n: ts.length, ks: ts.map(function(e){return e.dataset.k}).join(','),
        notifyTool: !!document.querySelector('.dw-foot .dw-tool[data-k="notify"]')};
    })()`);
    const fnGeo0 = await ev(`(function(){
      var fn=document.querySelector('.drawer-list .dw-fn'), sc=document.querySelector('.drawer-list .dw-fn-scroll');
      var list=document.querySelector('.drawer-list'), top=document.querySelector('.drawer-list > .dw-top');
      var r=fn.getBoundingClientRect(), sr=sc.getBoundingClientRect();
      return {fnH:Math.round(r.height), scH:Math.round(sr.height), sh:sc.scrollHeight, ch:sc.clientHeight,
        listScroll:list.scrollHeight - list.clientHeight, topY:top.getBoundingClientRect().top};
    })()`);
    await ev(`(function(){var sc=document.querySelector('.drawer-list .dw-fn-scroll'); sc.scrollTop=180; return sc.scrollTop;})()`);
    await sleep(220);
    const fnGeo1 = await ev(`(function(){
      var sc=document.querySelector('.drawer-list .dw-fn-scroll'), top=document.querySelector('.drawer-list > .dw-top');
      var wr=document.querySelector('.drawer-list .dw-watchrow');
      return {scrollTop:sc.scrollTop, wrapY:wr.getBoundingClientRect().top, topY:top.getBoundingClientRect().top};
    })()`);
    ok('B9b 监视＋常驻＋两张分组都收进 .dw-fn 卡里、卡内自己滚（外框不再拉长）',
      chromeGeo.fnWrap && chromeGeo.fnWrap.hasScroll && chromeGeo.fnWrap.watchBg === 'rgba(0, 0, 0, 0)' &&
      chromeGeo.fnWrap.grpBg === 'rgba(0, 0, 0, 0)' && chromeGeo.fnWrap.sh > chromeGeo.fnWrap.ch &&
      fnGeo0.listScroll <= 1 && fnGeo1.scrollTop >= 100 && Math.abs(fnGeo1.topY - fnGeo0.topY) < 2,
      JSON.stringify({fnWrap: chromeGeo.fnWrap, fn0: fnGeo0, fn1: fnGeo1}));

    ok('B10 抽屉宽度≈3/4（0.75±0.01）、底栏六枚钮（天气换成消息提醒）',
      Math.abs(geom.ratio - 0.75) < 0.01 && geom.n === 6 && geom.ks === 'night,mute,fullscreen,dnd,notify,device' && geom.notifyTool === true,
      JSON.stringify(geom));

    await ev(`XZ.closeDrawer && XZ.closeDrawer(); XZ.openDrawer(); 1`); await sleep(420);
    await ev(`document.querySelector('.dw-foot .dw-tool[data-k="notify"]').click(); 1`); await sleep(420);
    const notifyTitle = await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent||''`);
    ok('B11 底栏消息提醒钮点开消息提醒面板；设置页不再摆第二条消息提醒行',
      /消息提醒/.test(notifyTitle) && await ev(`!document.querySelector('#dvList .dv-row[data-k="notify"]')`), notifyTitle);
    await ev(`XZ.closeSheet && XZ.closeSheet(); XZ.go('settings'); 1`); await sleep(420);
    ok('B11b 设置页「这台设备」目录不含消息提醒（功能已挪回底栏）',
      await ev(`!!document.querySelector('#dvList') && !document.querySelector('#dvList .dv-row[data-k="notify"]')`));
    await ev(`XZ.closeSheet && XZ.closeSheet(); 1`); await sleep(260);

    await ev(`XZ.closeDrawer && XZ.closeDrawer(); 1`); await sleep(260);
    await ev(`document.documentElement.setAttribute('data-theme','night'); XZ.openDrawer(); 1`); await sleep(520);
    const night = await ev(`(function(){
      var d=document.querySelector('.drawer');
      var cs=d?getComputedStyle(d):null;
      return {bg:cs?cs.backgroundColor:'',
        wx:document.querySelectorAll('.drawer .dw-wxg').length, row:document.querySelectorAll('.drawer-list .drawer-item').length};
    })()`);
    /* v475：抽屉改为半透玻璃底（rgba 深色），判据放宽到 rgba 并确认三通道都暗、不是死白 */
    ok('B9  夜间：纸面跟深纸走（不是死白）、两个天气小组件与行都在',
      (function(){ var m=/^rgba?\((\d+), (\d+), (\d+)/.exec(String(night.bg || '')); return !!m && +m[1] < 100 && +m[2] < 100 && +m[3] < 100; })() &&
      night.wx === 2 && night.row >= 11,
      JSON.stringify(night));
    ok('C1  零页面异常', errors.length === 0, JSON.stringify(errors));
  } catch (e) {
    console.log('异常：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
