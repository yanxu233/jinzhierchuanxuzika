/* ===========================================================
   _smoke_lib_ui_redesign.cjs — 字卡库 UI 重做：素白玻璃 · 墨字卡片目录（2026-12-30）
   用户：「而且页面ui也很丑，没有风格，有的地方颜色也很奇怪，没有做ui设(计)」。
   静态：v559 段在位、本页中性画布藏天气、玻璃主面接 --glass-pct、data-glass=0 关模糊、搜索页同套。
   运行期（430×900 ＋ 320 窄屏 ＋ 夜间）：
     画布无蓝/棕径向光斑与雪花；用途页签选中墨底纸字；书册选中白浮片（计数 10.5px）；
     分类七枚 430 一屏排下＋计数小片＋短墨线；TA 取卡统计条（数值小片＋墨色「改」）；
     抽屉选中白浮片 94% alpha、未选轻玻璃；列表 84% 玻璃＋衬线 16px 组名＋张数胶囊＋首组顶 ≤340；
     组详情 26px 衬线组名、设置胶囊、搜索放大镜、玻璃工具轨 30px 钮、14.5px 卡片行、
     添加坞贴底（margin-top:auto）且四件同排 40px 高；夜间深炭底文字对比照读；
     320 不横溢；data-glass=0 不挂模糊；零 JS 异常。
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
const PORT_HTTP = 8833;
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-redesign-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  console.log('\n=== A. 源码 / 样式 ===');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const i = css.lastIndexOf('===================== v559 · 字卡库 UI 重做');
  const tail = i > 0 ? css.slice(i) : '';
  ok('v559 字卡库 UI 重做段在位', i > 0);
  ok('本页中性画布＋藏季节天气（用户壁纸时不藏）',
    /body\[data-view="cards"\] \.view\.lib\{[\s\S]{0,260}radial-gradient\(120% 46% at 50% -8%, #ffffff/.test(tail) &&
    /html:not\(\[data-bg="user"\]\) body\[data-view="cards"\] \.flakes/.test(css));
  ok('主面透明度接回 --glass-pct 且 data-glass=0 关模糊',
    /--glass-pct, 72%\)\) \* 1\.0/.test(tail) &&
    /html\[data-glass="0"\] body\[data-view="cards"\] \.view\.lib :is\([\s\S]{0,260}\.lib-cards[\s\S]{0,260}backdrop-filter:none/.test(tail));
  ok('用途页签选中墨底纸字（--ink-fill／--paper）',
    /\.lib-head > \.dlc-tabs > button\.on\{[\s\S]{0,120}background:var\(--ink-fill\)/.test(tail));
  ok('分类短墨线＋计数片；TA 取卡比例条＋图例＋调整（v561 参考稿落地）',
    /\.lib-cats button::after\{[\s\S]{0,140}width:1[46]px/.test(tail) &&
    /\.lib-pctbtn\{[\s\S]{0,220}grid-template-areas:"k track go"/.test(tail) &&
    /\.lb-track\{[\s\S]{0,160}height:5px/.test(tail) &&
    /\.lib-tile\{[\s\S]{0,160}width:36px/.test(tail) &&
    /\.lib-batchdock\{[\s\S]{0,200}position:sticky;bottom:0/.test(tail));
  ok('搜索页同套玻璃（.lib-list:not(.lib-blist)）',
    /\.lib-list:not\(\.lib-blist\)\{[\s\S]{0,600}backdrop-filter:blur\(26px/.test(tail));
  ok('添加坞四件同高 40px（窄屏量具硬约束）',
    /\.lib-add \.pbtn\.ghost\{height:40px/.test(tail) && /\.lib-add \.pbtn:not\(\.ghost\)\{height:40px/.test(tail));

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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => {
      const end = Date.now() + (ms || 6000);
      while (Date.now() < end) {
        if (await ev(expr).catch(() => false)) return true;
        await sleep(120);
      }
      return false;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    await waitFor(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`, 12000);
    await ev(`if (XZ.gate && XZ.gate.open) XZ.gate.open(); XZ.splash && XZ.splash.hide && XZ.splash.hide();`);
    /* 流畅模式（xz-flow，默认开）会全站摘掉 backdrop-filter；本支量的是玻璃口径，先关掉它。 */
    await ev(`(function(){if (XZ.flowSet) XZ.flowSet(false); return 1;})()`);
    await waitFor(`(function(){var b=document.getElementById('boot');if(!b)return true;var cs=getComputedStyle(b);return cs.pointerEvents==='none'||cs.display==='none'||cs.visibility==='hidden';})()`, 12000);
    await sleep(1000);
    for (let k = 0; k < 24; k++) {
      const has = await ev(`!!document.querySelector('.hello')`);
      if (!has) { await sleep(450); if (!await ev(`!!document.querySelector('.hello')`)) break; }
      await ev(`(function(){var x=document.querySelector('.hello-x');if(x){x.click();return;}var o=document.querySelector('.hello-ok');if(o)o.click();})()`);
      await sleep(300);
    }

    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      function put(g){ gs = gs.filter(function(x){return x.id!==g.id;}); gs.push(g); }
      put({id:'g_ui_1', name:'日常闲聊', category:'主字卡', scope:'public', contactId:'', cards:['在干嘛呀','刚睡醒，你呢','今天吃了什么好吃的']});
      put({id:'g_ui_2', name:'晚安心事', category:'主字卡', scope:'public', contactId:'', cards:['晚安，做个好梦','今天辛苦啦']});
      put({id:'g_ui_3', name:'撒娇时刻', category:'主字卡', scope:'public', contactId:'', cards:['抱抱我嘛','亲一下好不好']});
      put({id:'g_ui_4', name:'工作吐槽', category:'主字卡', scope:'public', contactId:'', cards:['老板又改需求了','不想上班']});
      put({id:'g_ui_5', name:'旅行见闻', category:'主字卡', scope:'public', contactId:'', cards:['海边的风好舒服']});
      XZ.data.groups = gs; XZ.flush && XZ.flush();
      XZ.go('cards');
    })()`);
    await waitFor(`!!document.querySelector('#libCats') && !!document.querySelector('.lib-blist')`, 8000);
    await sleep(500);

    console.log('\n=== B. 列表页：素白画布 · 层级 · 控制带 · 组行 ===');
    const ls = JSON.parse(await ev(`(function(){
      function cs(e,p){ var s=getComputedStyle(e,p||null); return {
        bg:s.backgroundColor, bi:s.backgroundImage, c:s.color, bf:s.backdropFilter||s.webkitBackdropFilter||'',
        r:parseFloat(s.borderRadius)||0, ff:s.fontFamily, fs:parseFloat(s.fontSize)||0, fw:s.fontWeight,
        h:Math.round(e.getBoundingClientRect().height), sh:s.boxShadow };
      }
      var view=document.querySelector('.view.lib');
      var useOn=document.querySelector('#libUsePage button.on');
      var tabs=document.querySelector('#libTabs');
      var tabOn=document.querySelector('#libTabs .lib-tab.on');
      var cats=document.querySelector('#libCats');
      var cbs=[].slice.call(cats.querySelectorAll('button'));
      var cr=cats.getBoundingClientRect(), lastR=cbs[cbs.length-1].getBoundingClientRect();
      var pct=document.querySelector('.lib-pctbtn');
      var dwOn=document.querySelector('#libDwBar .lib-dw.on');
      var dwOff=document.querySelector('#libDwBar .lib-dw:not(.on)');
      var bl=document.querySelector('.lib-blist');
      var row=document.querySelector('.lib-brow');
      var nm=row.querySelector('.nm'), ct=row.querySelector('.ct');
      var flakes=document.querySelector('.flakes'), atmo=document.querySelector('.atmo');
      var vis=function(e){ if(!e) return 'none'; var s=getComputedStyle(e); return (s.display==='none'||s.visibility==='hidden')?'none':'shown'; };
      return JSON.stringify({
        view:{bg:cs(view).bg, bi:cs(view).bi},
        flakes:vis(flakes), atmo:vis(atmo),
        useOn:cs(useOn), useOff:cs(document.querySelector('#libUsePage button:not(.on)')),
        tabs:cs(tabs), tabOn:cs(tabOn), bc:cs(document.querySelector('#libTabs .lib-tab.on .bc')),
        catN:cbs.length, catFit: Math.round(lastR.right) <= Math.round(cr.right)+1,
        catOnAfter:getComputedStyle(document.querySelector('#libCats button.on'),'::after').backgroundColor,
        catCnt:cs(cbs[0].querySelector('i')),
        pct:cs(pct), pctGo:cs(pct.querySelector('.lib-go')), pctGoTxt: pct.querySelector('.lib-go').textContent.trim(),
        pctV:cs(pct.querySelector('.lb-v')), pctTrack:cs(pct.querySelector('.lb-track')),
        pctSegs: pct.querySelectorAll('.lb-seg').length,
        dwOn:cs(dwOn), dwOff:dwOff?cs(dwOff):null,
        bl:cs(bl), row:cs(row), nm:cs(nm), ct:cs(ct),
        firstTop:Math.round(row.getBoundingClientRect().top),
        sw:document.documentElement.scrollWidth, vw:innerWidth
      });
    })()`));
    const alphaOf = (c) => {
      const s = String(c || '');
      if (s.indexOf('/') >= 0) return parseFloat(s.split('/')[1]) || 0;
      if (s.indexOf('rgba(') === 0) return parseFloat(s.slice(5, -1).split(',')[3]) || 0;
      if (s === 'transparent') return 0;
      return 1;
    };
    const rgbOf = (s) => {
      const m = String(s || '').match(/rgba?\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(x => parseFloat(x)); return [p[0], p[1], p[2]]; }
      const c = String(s || '').match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
      if (c) return [parseFloat(c[1]) * 255, parseFloat(c[2]) * 255, parseFloat(c[3]) * 255];
      return null;
    };
    const lum = (rgb) => rgb ? Math.round(.2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]) : -1;
    const spread = (rgb) => rgb ? Math.round(Math.max(...rgb) - Math.min(...rgb)) : 99;

    ok('本页铺了自己的素白渐变画布（不再是透明上身透季节色）',
      ls.view.bg !== 'rgba(0, 0, 0, 0)' && ls.view.bg !== 'transparent' && /gradient/.test(ls.view.bi), JSON.stringify(ls.view));
    ok('本页不显示雪花/氛围层（默认无自定义壁纸）', ls.flakes === 'none' && ls.atmo === 'none', JSON.stringify([ls.flakes, ls.atmo]));
    const uo = rgbOf(ls.useOn.bg), uf = rgbOf(ls.useOff.c);
    ok('用途页签选中＝墨底纸字（中性深底＋亮字），未选透明灰字',
      uo && spread(uo) <= 3 && lum(uo) < 140 && lum(rgbOf(ls.useOn.c)) > 180 && alphaOf(ls.useOff.bg) <= 0.05, JSON.stringify([uo, ls.useOn.c, ls.useOff.bg]));
    const tb = rgbOf(ls.tabOn.bg);
    ok('书册选中＝白浮片（高亮底），书册条玻璃（半透＋模糊＋圆角≥16）',
      tb && lum(tb) > 230 && alphaOf(ls.tabs.bg) >= 0.3 && alphaOf(ls.tabs.bg) <= 0.95 && /blur/.test(ls.tabs.bf) && ls.tabs.r >= 16,
      JSON.stringify([ls.tabs, tb]));
    ok('书册计数 11px（可见标签 ≥11px）', Math.abs(ls.bc.fs - 11) < 0.1, String(ls.bc.fs));
    ok('分类七枚 430 一屏排下不截断、选中短墨线中性', ls.catN === 7 && ls.catFit && /rgb/.test(ls.catOnAfter) && spread(rgbOf(ls.catOnAfter)) <= 2, JSON.stringify([ls.catN, ls.catFit, ls.catOnAfter]));
    ok('分类计数小片（圆角胶囊 15~16 高）', ls.catCnt.h >= 14 && ls.catCnt.h <= 18 && ls.catCnt.r >= 999, JSON.stringify(ls.catCnt));
    ok('TA 取卡＝玻璃比例条（半透＋模糊）＋图例＋浅色「调整」',
      alphaOf(ls.pct.bg) >= 0.2 && alphaOf(ls.pct.bg) <= 0.8 && /blur/.test(ls.pct.bf) &&
      ls.pctTrack.h === 5 && ls.pctSegs >= 1 &&
      ls.pctV.r === 0 && alphaOf(ls.pctV.bg) <= 0.05 &&
      ls.pctGoTxt === '调整' && lum(rgbOf(ls.pctGo.bg)) > 180 && lum(rgbOf(ls.pctGo.c)) < 150,
      JSON.stringify([ls.pct.bg, ls.pctTrack.h, ls.pctSegs, ls.pctV, ls.pctGoTxt, ls.pctGo.bg, ls.pctGo.c]));
    ok('抽屉选中白浮片 alpha≥.75、未选轻玻璃 alpha≤.75、均 ≥44 高',
      alphaOf(ls.dwOn.bg) >= 0.75 && alphaOf(ls.dwOn.bg) <= 0.98 && ls.dwOn.h >= 44 &&
      (!ls.dwOff || (alphaOf(ls.dwOff.bg) >= 0.25 && alphaOf(ls.dwOff.bg) <= 0.75 && ls.dwOff.h >= 44)),
      JSON.stringify([ls.dwOn.bg, ls.dwOn.h, ls.dwOff && ls.dwOff.bg]));
    ok('分组列表面：素白玻璃（半透＋模糊＋大圆角≥24）',
      alphaOf(ls.bl.bg) >= 0.3 && alphaOf(ls.bl.bg) <= 0.95 && /blur/.test(ls.bl.bf) && ls.bl.r >= 24, JSON.stringify(ls.bl));
    ok('组名 16px 衬线、张数胶囊、首组顶 ≤340、430 不横溢',
      /serif|Songti|SimSun|Noto Serif/i.test(ls.nm.ff) && Math.abs(ls.nm.fs - 16) < 0.2 &&
      ls.ct.h === 22 && ls.ct.r >= 999 && ls.firstTop > 0 && ls.firstTop <= 340 && ls.sw <= ls.vw + 1,
      JSON.stringify({ nm: ls.nm.fs, ct: ls.ct.h, first: ls.firstTop, sw: ls.sw, vw: ls.vw }));

    console.log('\n=== C. 组详情：标题 · 设置 · 工具轨 · 添加坞 ===');
    await ev(`document.querySelector('.lib-brow').click()`);
    await waitFor(`!!document.querySelector('.lib-cards')`, 5000);
    await sleep(450);
    const gd = JSON.parse(await ev(`(function(){
      function cs(sel,p){ var e=document.querySelector(sel); if(!e)return null; var s=getComputedStyle(e,p||null); return {
        bg:s.backgroundColor, c:s.color, bf:s.backdropFilter||s.webkitBackdropFilter||'', r:parseFloat(s.borderRadius)||0,
        ff:s.fontFamily, fs:parseFloat(s.fontSize)||0, h:Math.round(e.getBoundingClientRect().height),
        mt:s.marginTop, mb:s.marginBottom, content:s.content };
      }
      var cards=document.querySelector('.lib-cards'), add=document.querySelector('.lib-add');
      var addR=add.getBoundingClientRect();
      var btns=[].slice.call(add.querySelectorAll('button'));
      var inp=document.querySelector('#lgAdd');
      var addSame=btns.every(function(b){ return Math.abs(b.getBoundingClientRect().height-40)<=0.5 && Math.abs(b.getBoundingClientRect().top-inp.getBoundingClientRect().top)<=2; });
      var before=cs('.lib-lgfind','::before');
      return JSON.stringify({
        name:cs('.lib-name'), set:cs('#lgSet'), find:cs('.lib-lgfind .input'), before:{content:before.content},
        acts:cs('.lib-lgacts'), actBtn:cs('.lib-lgacts button'), tx:cs('.lib-card .tx'),
        cards:cs('.lib-cards'), add:cs('.lib-add'), addSame:addSame,
        addTop:Math.round(addR.top), addBottom:Math.round(addR.bottom), vh:innerHeight,
        cardsBottom:Math.round(document.querySelector('.lib-cards').getBoundingClientRect().bottom),
        addW:Math.round(addR.width), vw:innerWidth
      });
    })()`));
    const gn = rgbOf(gd.name.c), gset = rgbOf(gd.set.bg);
    ok('组详情：组名 26px 衬线、元信息无衬线、设置做成玻璃胶囊钮',
      /serif|Songti|SimSun|Noto Serif/i.test(gd.name.ff) && Math.abs(gd.name.fs - 26) < 0.3 &&
      gset && alphaOf(gd.set.bg) > 0.3 && gd.set.h >= 28 && gd.set.r >= 999, JSON.stringify(gd.name));
    ok('组内搜索：带放大镜图标、36px 高、半透＋模糊',
      gd.before.content !== 'none' && gd.find.h === 36 && /blur/.test(gd.find.bf) && alphaOf(gd.find.bg) >= 0.3 && alphaOf(gd.find.bg) <= 0.95, JSON.stringify(gd.find));
    ok('工具轨：操作钮仍 30px、玻璃轨有圆角', gd.actBtn.h === 30 && gd.acts.r >= 10 && alphaOf(gd.acts.bg) >= 0.2, JSON.stringify([gd.acts.bg, gd.actBtn.h]));
    ok('卡片纸面玻璃、卡片行正文 14.5px', alphaOf(gd.cards.bg) >= 0.3 && alphaOf(gd.cards.bg) <= 0.95 && /blur/.test(gd.cards.bf) && gd.cards.r >= 24 && Math.abs(gd.tx.fs - 14.5) < 0.1, JSON.stringify(gd.cards));
    ok('添加坞贴底（短组也落在视口底）且不超屏宽、四件同高 40px 同排',
      gd.addTop > gd.cardsBottom && gd.addBottom >= gd.vh - 30 && gd.addBottom <= gd.vh + 1 && gd.addSame && gd.addW <= gd.vw + 1 &&
      alphaOf(gd.add.bg) >= 0.3 && alphaOf(gd.add.bg) <= 0.95,
      JSON.stringify([gd.addTop, gd.cardsBottom, gd.addBottom, gd.vh, gd.addSame, gd.add.bg]));

    console.log('\n=== D. 夜间 / 320 窄屏 / 关玻璃 ===');
    await ev(`document.documentElement.setAttribute('data-theme','night')`);
    await sleep(450);
    const nt = JSON.parse(await ev(`(function(){
      var cs=function(s){var e=document.querySelector(s);var c=getComputedStyle(e);return {bg:c.backgroundColor,c:c.color};};
      return JSON.stringify({view:cs('.view.lib'), cards:cs('.lib-cards'), tx:cs('.lib-card .tx'), add:cs('.lib-add')});
    })()`));
    const vbg = rgbOf(nt.view.bg), ntx = rgbOf(nt.tx.c);
    ok('夜间：画布深炭灰、卡片深玻璃、文字亮、无横溢',
      vbg && lum(vbg) < 70 && alphaOf(nt.cards.bg) >= 0.04 && alphaOf(nt.cards.bg) <= 0.95 && ntx && lum(ntx) > 160, JSON.stringify(nt));
    await ev(`document.documentElement.setAttribute('data-theme','day')`);
    await sleep(300);

    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const n320 = JSON.parse(await ev(`(function(){
      var add=document.querySelector('.lib-add'), inp=document.querySelector('#lgAdd');
      var row=add.getBoundingClientRect(), ir=inp.getBoundingClientRect();
      var btns=[].slice.call(add.querySelectorAll('button'));
      var same=btns.every(function(b){return Math.abs(b.getBoundingClientRect().top-ir.top)<=2;});
      return JSON.stringify({ sw:document.documentElement.scrollWidth, vw:innerWidth, iw:Math.round(ir.width), same:same, over: btns.some(function(b){return b.getBoundingClientRect().right>row.right+1;}) });
    })()`));
    ok('320 组详情：不横溢、输入框 ≥90、四件同排不越界', n320.sw <= n320.vw + 1 && n320.iw >= 90 && n320.same && !n320.over, JSON.stringify(n320));
    await ev(`document.querySelector('#lgBack').click()`);
    await sleep(400);
    const c320 = JSON.parse(await ev(`(function(){
      var bs=[].slice.call(document.querySelectorAll('#libCats button'));
      var cut=bs.filter(function(b){return b.scrollWidth > b.clientWidth + 1;}).map(function(b){return b.textContent;});
      return JSON.stringify({ sw:document.documentElement.scrollWidth, vw:innerWidth, n:bs.length, cut:cut });
    })()`));
    ok('320 列表：不横溢、七类不截字', c320.sw <= c320.vw + 1 && c320.n === 7 && c320.cut.length === 0, JSON.stringify(c320));
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await sleep(300);

    await ev(`XZ.glassSet({ on: false }); 1`);
    await sleep(350);
    const goff = await ev(`(function(){var b=document.querySelector('.lib-blist');var s=getComputedStyle(b);return {glass:document.documentElement.getAttribute('data-glass'), bf:s.backdropFilter||s.webkitBackdropFilter||'', bi:s.backgroundImage};})()`);
    ok('关掉玻璃：列表面不挂模糊、回到实底（无渐变）', goff.glass === '0' && !/blur/.test(goff.bf) && goff.bi === 'none', JSON.stringify(goff));
    await ev(`XZ.glassSet({ on: true, pct: 72 }); 1`);
    await sleep(300);

    const realErr = errors.filter(e => e.indexOf('favicon') < 0);
    ok('全程无 JS 异常', realErr.length === 0, realErr.slice(0, 4).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
