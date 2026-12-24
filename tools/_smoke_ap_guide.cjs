/* ===========================================================
   _smoke_ap_guide.cjs — 美化设置：每页一句导语 + 首次「怎么用」卡（2026-12-04）
   ------------------------------------------------------------
   用户口径：「美化设置里的 tag 和里面的功能分类非常杂乱，一眼望去不知道怎么使用」。
   页签的名字、顺序、data-tk 被 _smoke_drawer_tidy / _smoke_tabs_wrap / _smoke_group
   钉死，一个字不能动——本轮补的是页签条下的引导层（v332）：
     ① .ap-tab-desc：切到哪页，一行灰字说清这页管什么（路由版 #apDesc、
        弹层版 tabbedSheet 按 t.d 渲染，同一套文案）；
     ② .ap-guide：首次进页的三步卡（分类→范围→方案），「知道了」收起并记住
        （localStorage xuzika-ap-guide=off），收起后留 .ap-guide-more 胶囊可再展开。

   守这些：
     A 静态：PANE_AP_TABS / openAppearance 七枚都带 d；tabbedSheet 会渲染
       .ap-tab-desc；AP_GUIDE_KEY 与收起/展开接线；CSS v332 三件套
     B 运行期 393：#apDesc 随页签切换；八枚页签 textContent 原样（契约不破）
     C 「怎么用」卡：首访在、三条；「知道了」收起落库；重进路由不弹、胶囊在；
       点胶囊再展开、记忆清掉
     D 弹层版：openAppearance() 导语随页签切换
     E 页签条仍一行（393 正常字号）——引导层不在 #apTabs 里，不碰折行量具
     F 零异常
   跑法：node tools/_smoke_ap_guide.cjs   （自起 8998）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8998;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ap-guide-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
console.log('[A] 源码');
/* 2026-12-07：页签表多了排布字段 g（'样式' / '全局'），名字与导语一个字没动——
   正则里把 g 当可选项，钉住的仍是 k / n / d 三样。 */
ok('PANE_AP_TABS 都带 d（导语文案；2026-12-16 多「字体」）',
  ['chat', 'page', 'dev', 'profile', 'site', 'font', 'scheme', 'banner'].every(k =>
    new RegExp("\\{ k: '" + k + "', (?:g: '[^']+', )?n: '[^']+', d: '[^']+'").test(appSrc)),
  ['chat', 'page', 'dev', 'profile', 'site', 'font', 'scheme', 'banner'].filter(k =>
    !new RegExp("\\{ k: '" + k + "', (?:g: '[^']+', )?n: '[^']+', d: '[^']+'").test(appSrc)));
ok('装扮权限那枚也带 d（群聊收起不影响文案）',
  /k: 'deco', (?:g: '[^']+', )?n: '装扮权限', d: '[^']+'/.test(appSrc));
ok('路由版导语 #apDesc 随页签切换（click 里回写 textContent）',
  /#apDesc/.test(appSrc) && /dEl\.textContent = byKey\(cur\)\.d \|\| ''/.test(appSrc));
ok('tabbedSheet 按 t.d 渲染 .ap-tab-desc（弹层版同一套）',
  /className = 'ap-tab-desc'/.test(appSrc) && /if \(t\.d\) \{/.test(appSrc));
ok('导览卡记忆键 xuzika-ap-guide + 收起/展开接线',
  /'xuzika-ap-guide'/.test(appSrc) && /apGuideHTML/.test(appSrc) &&
  /swapGuide/.test(appSrc) && /#apGuideOk/.test(appSrc) && /#apGuideMore/.test(appSrc));
ok('CSS v332 三件套（导语行 / 卡 / 胶囊）',
  /\.ap-tab-desc\{/.test(css) && /\.ap-guide\{/.test(css) && /\.ap-guide-more\{/.test(css));
ok('导览卡与导语不在 #apTabs 里（tabsHTML 里是页签条的兄弟）',
  /<\/div>' \+\s*\n\s*'<p class="ap-tab-desc" id="apDesc">/.test(appSrc));
ok('路由版有 placeApHead（切页签后把引导层搬进滚动区 #paneBd）',
  /function placeApHead/.test(appSrc) && /#apDesc', '#apGlassCard', '#apGuide', '#apGuideMore'/.test(appSrc));
ok('弹层版导语插进 .sheet-bd 开头（不钉在页头）',
  /bdEl\.insertBefore\(dEl, bdEl\.firstChild\)/.test(appSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); let p = decodeURIComponent(u.pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

const MEASURE_TABS = `(function(){
  var row=document.querySelector('#apTabs');
  if(!row) return null;
  var btns=[].slice.call(row.querySelectorAll('button'));
  var tops={};
  btns.forEach(function(b){tops[Math.round(b.getBoundingClientRect().top)]=1;});
  return {n:btns.length,rows:Object.keys(tops).length,
    names:btns.map(function(b){return (b.textContent||'').trim()}).join('/')};
})()`;
const DESC_OF = (k) => `(function(){var t=[].filter.call((window.XZ||{}).PANE_AP_TABS||[],function(x){return x.k==='${k}'})[0];return t?t.d:null;})()`;

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { } if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text); return r.result && r.result.result ? r.result.result.value : undefined; };

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() });
    for (let i = 0; i < 90; i++) { if (await ev('!!(window.XZ&&document.body.dataset.view)')) break; await sleep(200); }

    await ev(`XZ.go('appearance')`); await sleep(800);

    console.log('\n[C1] 首访：三步卡默认收起');
    ok('首访有「怎么用」卡', await ev(`!!document.querySelector('#apGuide')`));
    ok('卡里三条用法', (await ev(`document.querySelectorAll('#apGuide li').length`)) === 3);
    ok('「知道了」在（收起口）', await ev(`!!document.querySelector('#apGuideOk')`));
    ok('默认只露摘要（is-folded）', await ev(`document.querySelector('#apGuide').classList.contains('is-folded')`));
    ok('正文默认隐藏', await ev(`document.querySelector('#apGuideBody').hidden`));
    ok('展开钮默认 aria-expanded=false', await ev(`document.querySelector('#apGuideToggle').getAttribute('aria-expanded')`) === 'false');
    ok('导语行 #apDesc 在且非空',
      (await ev(`(document.querySelector('#apDesc')||{}).textContent || ''`)).length > 6);
    ok('导语文本＝chat 那句', (await ev(`document.querySelector('#apDesc').textContent`)) ===
      (await ev(DESC_OF('chat'))));

    console.log('\n[B0] 引导层住在滚动区里（用户圈图「滑到哪里都显示」）');
    ok('导语在滚动容器 .vbody 里、不在 #paneBd 里（面板重画冲不掉）',
      await ev(`(function(){var d=document.querySelector('#apDesc');return !!(d&&d.closest('.vbody')&&!d.closest('#paneBd'));})()`) === true);
    ok('用法卡也在滚动容器里',
      await ev(`(function(){var g=document.querySelector('#apGuide');return !!(g&&g.closest('.vbody')&&!g.closest('#paneBd'));})()`) === true);
    /* 真滚动：往下滑导语必须跟着滚走（top 变小），回顶再回来——钉死的话 top 不变。
       2026-12-08：设置页加了第二级分段（XZ.sectionSeg，外观→聊天/页面/装扮/主题），
       每段都在一屏上下——聊天那一页现在根本不需要滚。没有可滚空间时「导语不钉住」
       这条无从量（也没意义），改成：能滚就量位移，不能滚就记「分段后一屏内」。 */
    const dTop0 = await ev(`Math.round(document.querySelector('#apDesc').getBoundingClientRect().top)`);
    const scInfo = await ev(`(function(){var v=document.querySelector('.vbody');if(!v) return null;
      return {max:Math.max(0,v.scrollHeight-v.clientHeight)};})()`);
    const canScroll = !!(scInfo && scInfo.max > 120);
    await ev(`(function(){var v=document.querySelector('.vbody');if(v)v.scrollTop=400;return 1;})()`); await sleep(250);
    const dTop1 = await ev(`Math.round(document.querySelector('#apDesc').getBoundingClientRect().top)`);
    ok('导语不钉住（' + (canScroll ? dTop0 + ' → ' + dTop1 : '分段后一屏内，无需滚动') + '）',
      typeof dTop0 === 'number' && typeof dTop1 === 'number' &&
      (!canScroll || dTop1 < dTop0 - 60), { dTop0, dTop1, max: scInfo && scInfo.max });
    await ev(`(function(){var v=document.querySelector('.vbody');if(v)v.scrollTop=0;return 1;})()`); await sleep(250);
    ok('回顶导语又回来', (await ev(`Math.round(document.querySelector('#apDesc').getBoundingClientRect().top)`)) <= dTop0 + 5);
    ok('页签条仍钉在页头（切页签靠它，不跟着滚）',
      await ev(`!!document.querySelector('#apTabs')`) === true &&
      await ev(`(function(){var t=document.querySelector('#apTabs');return !t.closest('#paneBd');})()`) === true);

    console.log('\n[B] 页签切换：导语跟着换，名字契约不破');
    const m0 = await ev(MEASURE_TABS);
    /* 2026-12-16：字体独立成「全局」组一枚（主题与方案之间），其余八枚顺序不变。 */
    ok('九枚页签原样（textContent 严格相等）',
      m0 && m0.names === '聊天/页面/屏幕/主页/横幅/主题/字体/方案/装扮权限', m0 && m0.names);
    for (const tk of ['page', 'dev', 'site', 'font', 'scheme']) {
      await ev(`document.querySelector('#apTabs [data-tk="${tk}"]').click()`); await sleep(450);
      const d = await ev(`document.querySelector('#apDesc').textContent`);
      ok('点「' + tk + '」导语换成那句', d === (await ev(DESC_OF(tk))), d);
    }
    await ev(`document.querySelector('#apTabs [data-tk="chat"]').click()`); await sleep(450);

    console.log('\n[C2] 展开后点「知道了」：收起并记住');
    await ev(`document.querySelector('#apGuideToggle').click()`); await sleep(250);
    ok('点摘要后正文展开', await ev(`!document.querySelector('#apGuideBody').hidden`));
    ok('展开态记忆为 open', (await ev(`localStorage.getItem('xuzika-ap-guide')`)) === 'open');
    await ev(`document.querySelector('#apGuideOk').click()`); await sleep(250);
    ok('卡没了', await ev(`!document.querySelector('#apGuide')`));
    ok('「怎么用？」胶囊在', await ev(`!!document.querySelector('#apGuideMore')`));
    ok('偏好落库（off）', (await ev(`localStorage.getItem('xuzika-ap-guide')`)) === 'off');
    ok('胶囊在导语行后面（兄弟顺序不乱）', await ev(
      `(function(){var d=document.querySelector('#apDesc');return !!(d&&d.nextSibling&&d.nextSibling.id==='apGuideMore')})()`));

    console.log('\n[C3] 重进路由：不再弹卡，胶囊在');
    await ev(`XZ.go('home')`); await sleep(400);
    await ev(`XZ.go('appearance')`); await sleep(800);
    ok('卡不再弹', await ev(`!document.querySelector('#apGuide')`));
    ok('胶囊仍在', await ev(`!!document.querySelector('#apGuideMore')`));
    ok('导语仍在（收卡不收导语）', (await ev(`(document.querySelector('#apDesc')||{}).textContent || ''`)).length > 6);

    console.log('\n[C4] 点胶囊：再展开');
    await ev(`document.querySelector('#apGuideMore').click()`); await sleep(250);
    ok('卡回来了', await ev(`!!document.querySelector('#apGuide')`));
    ok('胶囊收掉', await ev(`!document.querySelector('#apGuideMore')`));
    ok('正文直接展开', await ev(`!document.querySelector('#apGuideBody').hidden`));
    ok('记忆键为 open', (await ev(`localStorage.getItem('xuzika-ap-guide')`)) === 'open');

    console.log('\n[E] 页签条两行分好组（引导层不挤页签）');
    const m1 = await ev(MEASURE_TABS);
    /* 2026-12-07 起页签条主动分两行（样式 5 / 全局 3），不再是「一行」——
       这里判的是「引导层没把页签挤乱」：正好两行、八枚齐全、行间不乱折。 */
    ok('仍是整齐的两行（引导层没挤坏）', m1 && m1.rows === 2, m1);
    ok('九枚页签仍原样', m1 && m1.names === '聊天/页面/屏幕/主页/横幅/主题/字体/方案/装扮权限', m1 && m1.names);

    console.log('\n[D] 弹层老路（tabbedSheet）同一套导语');
    await ev(`XZ.go('home')`); await sleep(300);
    await ev(`XZ.openAppearance()`); await sleep(600);
    ok('弹层也有导语行', await ev(`!!document.querySelector('.ap-tab-desc')`));
    const dd0 = await ev(`document.querySelector('.ap-tab-desc').textContent`);
    ok('默认是 chat 那句', dd0 === (await ev(DESC_OF('chat'))), dd0);
    await ev(`document.querySelector('.sheet-tabs [data-tk="page"]').click()`); await sleep(450);
    const dd1 = await ev(`document.querySelector('.ap-tab-desc').textContent`);
    ok('弹层切页签导语跟着换', dd1 === (await ev(DESC_OF('page'))), dd1);
    ok('弹层不叠第二行（只有一条导语）', (await ev(`document.querySelectorAll('.ap-tab-desc').length`)) === 1);
    ok('弹层导语也住在滚动区里（.sheet-bd 内，不钉在页头）',
      await ev(`!!document.querySelector('.sheet-bd > .ap-tab-desc')`) === true);
    await ev(`XZ.closeSheet()`);

    console.log('\n[F] 收尾');
    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常 → ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill('SIGKILL'); } catch (e) { }
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    try { server.close(); } catch (e) { }
  }
  console.log('\n==== 美化导语/用法卡：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})();