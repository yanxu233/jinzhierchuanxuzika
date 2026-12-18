/* 联系人主页美化量具（tools/_smoke_profile_look.cjs，2026-12-01）
   守四件事：
   ① 数据层：按这一位单独存；白名单外的脏值读出来回默认；换一位互不影响。
   ② 页上：主页右上角不再摆笔刷（2026-12-01 晚撤）；面板从侧边栏「美化设置 → 主页」进，
      点一枚 chip 当场落到 .pfpage 的 data-pf-*。
   ③ 头图：选照片走 XZ.media（IDB 钥匙），页上只留 --pf-hero-img；移除会 forget 钥匙。
   ④ 显示开关：状态行/关系摘要能收起；名字旁字符 2026-12-01 已从这一页撤掉。
   用法：node tools/_smoke_profile_look.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const PORT_FIXED = 8797;
const BASE = 'http://127.0.0.1:' + PORT_FIXED + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-pflook-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok   ' + name); } else { failN++; console.log('  FAIL ' + name); } }
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let PORT = 0;

(async () => {
  const rootDir = path.join(__dirname, '..');
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT_FIXED, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws = null;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const realClick = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) throw new Error('真实点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    };
    /* 面板长得比一屏高时，先把目标滚到中间再真点（坐标落在视口外 CDP 点不到）。 */
    const realClickScroll = async (sel) => {
      await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e&&e.scrollIntoView)e.scrollIntoView({block:'end'});return 1;})()`);
      await sleep(140);
      await realClick(sel);
    };

    /* 首访公告是开屏退场之后才创建的：固定时点去点会扑空（卡之后才出现，
       后面整段真点全打在它身上）。轮询等它出现再摘，只动量具这一侧。 */
    const clearOverlays = async () => {
      for (let i = 0; i < 60; i++) {
        const had = await ev(`(function(){
          var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
          var c=document.querySelector('.confirm');if(c&&c.parentNode)c.parentNode.removeChild(c);
          var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
          return !!h;})()`);
        if (had) return;
        await sleep(120);
      }
    };

    const tok = 'pl' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1;})()`);
    await sleep(200);
    await clearOverlays();
    const cid = await ev(`XZ.contactId()`);

    /* view-profile.js 是懒加载的：先进这一页，认识那几支 API 再量数据层。 */
    await ev(`XZ.openProfile(${JSON.stringify(cid)}); 1`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.view.pfpage') && typeof XZ.pfLookOf==='function'`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(400);

    console.log('\n[1] 数据层：按人存 / 白名单 / 互不影响');
    pass(await ev(`typeof XZ.pfLookOf==='function' && typeof XZ.pfLookSet==='function' && typeof XZ.openProfileLook==='function' && typeof XZ.pfApply==='function'`),
      'pfLookOf / pfLookSet / openProfileLook / pfApply 都在');
    const dflt = await ev(`(function(){var L=XZ.pfLookOf(${JSON.stringify(cid)});
      return [L.hero,L.bg,L.ava,L.ring,L.nameFont,L.nameSize,L.tabs,L.showState,L.showRel].join(',');})()`);
    pass(dflt === 'none,paper,circle,wide,serif,m,pill,true,true', '出厂默认：无头图/纸白/圆形/留白/衬线/中/胶囊，两块都显示  ' + dflt);
    pass(await ev(`(function(){XZ.data.settings.profileByCid=${JSON.stringify({})};XZ.data.settings.profileByCid[${JSON.stringify(cid)}]={ava:'banana',nameSize:'xl',tabs:'weird',showState:'yes'};
      var L=XZ.pfLookOf(${JSON.stringify(cid)});return L.ava==='circle'&&L.nameSize==='m'&&L.tabs==='pill'&&L.showState===true;})()`),
      '白名单外的脏值读出来回默认');
    pass(await ev(`(function(){XZ.pfLookSet(${JSON.stringify(cid)},{ava:'tile',nameSize:'l'});
      var a=XZ.pfLookOf(${JSON.stringify(cid)});var b=XZ.pfLookOf('__other__');
      return a.ava==='tile'&&a.nameSize==='l'&&b.ava==='circle'&&b.nameSize==='m';})()`),
      '改一位不影响另一位');

    console.log('\n[2] 页上：入口与默认属性');
    /* 2026-12-01 晚用户圈图：「圈起来的地方的按钮删掉」——右上角笔刷撤了，
       主页美化只从侧边栏「美化设置 → 主页」进（真点那条在 _smoke_drawer_tidy）。 */
    pass(await ev(`!document.querySelector('.pfpage [data-act="look"]') && !document.querySelector('.pfpage .pf-bar [aria-label="美化这一页"]')`),
      '主页右上角不再摆「美化这一页」笔刷（反向）');
    pass(await ev(`!!document.querySelector('.pfpage [data-act="date"]')`), '右上角翻日期那枚照旧在');
    pass(await ev(`(function(){var p=document.querySelector('.pfpage');
      return ['hero','bg','ava','ring','font','size','tabs','state','rel'].every(function(k){
        return p.hasAttribute('data-pf-'+k);
      });})()`), '九个 data-pf-* 都落到 .pfpage 上');
    pass(await ev(`(function(){var p=document.querySelector('.pfpage');return p.getAttribute('data-pf-ava')==='tile'&&p.getAttribute('data-pf-size')==='l';})()`),
      '进来就带上刚才存的那套（方角＋大号字）');

    console.log('\n[3] 面板：点 chip 当场落账（真点）');
    await clearOverlays();
    /* 面板入口已搬到侧边栏：这里直调同一张面板（与「美化设置 → 主页」是同一个函数）。 */
    await ev(`XZ.openProfileLook(${JSON.stringify(cid)}); 1`); await sleep(350);
    pass(await ev(`((document.querySelector('.ov .sheet-hd b')||{}).textContent||'')==='主页美化'`), '点开的是「主页美化」面板');
    pass(await ev(`!!document.querySelector('[data-pf="ava"][data-v="squircle"]') && !!document.querySelector('[data-pf="bg"][data-v="mist"]') && !!document.querySelector('[data-pf="nameFont"][data-v="fang"]')`),
      '头像/底色/名字几排都在');
    await realClickScroll('[data-pf="ava"][data-v="squircle"]'); await sleep(220);
    pass(await ev(`document.querySelector('.pfpage').getAttribute('data-pf-ava')==='squircle'`), '点「圆角」→ data-pf-ava=squircle');
    const rTile = await ev(`(function(){document.querySelector('.pfpage').setAttribute('data-pf-ava','circle');
      var a=parseFloat(getComputedStyle(document.querySelector('.pf-ava')).borderRadius);
      document.querySelector('.pfpage').setAttribute('data-pf-ava','tile');
      var b=parseFloat(getComputedStyle(document.querySelector('.pf-ava')).borderRadius);
      document.querySelector('.pfpage').setAttribute('data-pf-ava','squircle');
      return {circle:a,tile:b};})()`);
    pass(rTile && rTile.circle > rTile.tile && rTile.tile > 0, '方角真把圆角压小（' + JSON.stringify(rTile) + '）');
    await realClickScroll('[data-pf="bg"][data-v="mist"]'); await sleep(220);
    pass(await ev(`(function(){var p=document.querySelector('.pfpage');var bg=getComputedStyle(p).backgroundColor;
      return p.getAttribute('data-pf-bg')==='mist' && bg!=='rgba(0, 0, 0, 0)';})()`), '点「淡灰」→ 页底变成 --bg-2');
    await realClickScroll('[data-pf="nameSize"][data-v="l"]'); await sleep(220);
    pass(await ev(`parseFloat(getComputedStyle(document.querySelector('.pf-nm')).fontSize)===24`), '点「大」→ 名字 24px');
    await realClickScroll('[data-pf="nameFont"][data-v="fang"]'); await sleep(220);
    pass(await ev(`document.querySelector('.pfpage').getAttribute('data-pf-font')==='fang'`), '点「手写」→ data-pf-font=fang');
    await realClickScroll('[data-pf="tabs"][data-v="bare"]'); await sleep(220);
    pass(await ev(`(function(){var p=document.querySelector('.pfpage');var t=document.querySelector('.pf-tabs');
      return p.getAttribute('data-pf-tabs')==='bare' && getComputedStyle(t).backgroundColor==='rgba(0, 0, 0, 0)';})()`),
      '点「素排」→ 页签胶囊底收掉');

    console.log('\n[4] 显示开关（名字旁字符已撤场）');
    await realClickScroll('[data-pf="showState"][data-v="off"]'); await sleep(220);
    pass(await ev(`getComputedStyle(document.querySelector('.pf-now')).display==='none'`), '隐藏状态行：整行收起');
    await realClickScroll('[data-pf="showRel"][data-v="off"]'); await sleep(220);
    pass(await ev(`getComputedStyle(document.querySelector('.pf-rel')).display==='none'`), '隐藏关系摘要：整行收起');
    /* 2026-12-01 用户口径「圈起来的地方不要显示字符」：页上那枚 #pfGl 与面板里那排开关一起撤了 */
    pass(await ev(`!document.querySelector('.pfpage #pfGl') && !document.querySelector('.pfpage .pf-gl')`),
      '主页不再有名字旁字符（#pfGl / .pf-gl 都不在）');
    pass(await ev(`!document.querySelector('[data-pf="showGlyph"]')`), '美化面板里也没有「名字旁字符」那排开关');
    /* 反向：就算这位挂着字符，主页也不露出来（字符仍只在抽屉 .c-gl 上） */
    pass(await ev(`(function(){var g=XZ.glyphRoot(${JSON.stringify(cid)});g.mine['MISS']=1;XZ.glyphDecoSet(${JSON.stringify(cid)},'MISS');XZ.pfApply(${JSON.stringify(cid)});
      return !document.querySelector('#pfGl') && XZ.glyphDecoOf(${JSON.stringify(cid)})==='MISS';})()`),
      '挂了字符也只存在账上，主页一个字符都不画（反向）');
    await ev(`XZ.closeSheet(); 1`); await sleep(200);

    console.log('\n[5] 头图照片（IDB 钥匙，移除会 forget）');
    pass(await ev(`(function(){
      return XZ.idbSet('img_pftest','data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
        .then(function(){ window.__pick = XZ.media.pickImage; XZ.media.pickImage=function(cb){cb({key:'img_pftest'});}; return true; });})()`),
      '备好一张测试图与假选图器');
    /* 重开面板（上一段关掉了） */
    await clearOverlays();
    await ev(`XZ.openProfileLook(${JSON.stringify(cid)}); 1`); await sleep(320);
    await ev(`(function(){var e=document.querySelector('[data-pfa="pic"]');if(e&&e.scrollIntoView)e.scrollIntoView({block:'end'});return 1;})()`);
    await sleep(160);
    await realClick('[data-pfa="pic"]'); await sleep(600);
    pass(await ev(`document.querySelector('.pfpage').getAttribute('data-pf-hero')==='photo' && !!document.querySelector('.pf-hero-bg')`),
      '选照片后：头图变照片，带上 .pf-hero-bg');
    pass(await ev(`(function(){var v=getComputedStyle(document.querySelector('.pfpage')).getPropertyValue('--pf-hero-img');
      return v.indexOf('url(')>=0;})()`), '页上只留 --pf-hero-img（url(...)）');
    await realClickScroll('[data-pfa="picdel"]'); await sleep(320);
    pass(await ev(`(function(){var p=document.querySelector('.pfpage');
      return p.getAttribute('data-pf-hero')!=='photo' && getComputedStyle(p).getPropertyValue('--pf-hero-img').trim()==='';})()`),
      '移除照片：回非照片档并清掉变量');
    pass(await ev(`XZ.idbGet('img_pftest').then(function(v){return v==null;})`), '移除后 IDB 里那张也 forget 了');
    await realClickScroll('[data-pfa="reset"]'); await sleep(320);
    pass(await ev(`(function(){var L=XZ.pfLookOf(${JSON.stringify(cid)});
      return L.hero==='none'&&L.bg==='paper'&&L.ava==='circle'&&L.nameSize==='m'&&L.tabs==='pill'&&L.showState&&L.showRel;})()`),
      '恢复默认：整套回出厂');
    await ev(`(function(){if(window.__pick)XZ.media.pickImage=window.__pick;return 1;})()`);

    console.log('\n[6] 反向对照与零异常');
    pass(await ev(`(function(){var p=document.querySelector('.pfpage');
      return p.getAttribute('data-pf-bg')==='paper' && getComputedStyle(document.querySelector('.pf-now')).display!=='none';})()`),
      '反向：恢复默认后状态行重新出现');
    pass(await ev(`!document.querySelector('.pfpage .pf-play') && !document.querySelector('.pfpage [data-k="glyph"]')`),
      '反向：联系人主页仍没有「抽字符」条（上一轮的口径没被这次改动带回来）');
    console.log('\n[7] 主页实时预览与内页卡片（2026-12-16）');
    await clearOverlays();
    await ev(`XZ.openProfileLook(${JSON.stringify(cid)}); 1`); await sleep(450);
    pass(await ev(`(function(){var pv=document.querySelector('#pfPv');if(!pv)return false;var pg=pv.querySelector('.pfpage');
      return !!pg && !!pg.querySelector('.pf-hero') && !!pg.querySelector('.pf-tabs') && !!pg.querySelector('.pf-pane .pf-sheet') && pg.querySelectorAll('.pf-tab').length>0;})()`),
      '面板顶部有这一位的真主页样张（.pfpage / 名牌 / 页签 / 第一张内容卡）');
    pass(await ev(`(function(){var pv=document.querySelector('#pfPv'),pg=pv.querySelector('.pfpage');
      return !!pg.style.transform && pv.querySelector('.pf-real').getBoundingClientRect().height>120 && pg.querySelector('.pf-nm').textContent.trim()===(XZ.contactName(${JSON.stringify(cid)})||'').trim();})()`),
      '样张按 430 等比缩放、名字是这一位、里面有缩放框');
    await realClickScroll('[data-pf="bg"][data-v="gray"]'); await sleep(220);
    pass(await ev(`document.querySelector('#pfPv .pfpage').getAttribute('data-pf-bg')==='gray'`), '点「素灰」预览页底当场跟变');
    await realClickScroll('[data-pf="card"][data-v="glass"]'); await sleep(220);
    pass(await ev(`(function(){var p=document.querySelector('#pfPv .pfpage');var cs=getComputedStyle(p.querySelector('.pf-sheet'));
      return p.getAttribute('data-pf-card')==='glass' && (cs.backdropFilter||cs.webkitBackdropFilter||'').indexOf('blur')>=0;})()`),
      '点内页「玻璃」预览卡片材质当场变玻璃');
    await realClickScroll('[data-pf="cardR"][data-v="l"]'); await sleep(220);
    pass(await ev(`parseFloat(getComputedStyle(document.querySelector('#pfPv .pfpage .pf-sheet')).borderRadius)>=23`), '点内页圆角「大」预览卡片圆角 24px');
    await realClickScroll('[data-pf="card"][data-v="bare"]'); await sleep(220);
    pass(await ev(`(function(){var cs=getComputedStyle(document.querySelector('#pfPv .pfpage .pf-sheet'));return cs.backgroundImage==='none' && (cs.backgroundColor==='rgba(0, 0, 0, 0)'||cs.backgroundColor==='transparent');})()`),
      '点内页「平铺」预览卡片底收掉');
    await realClickScroll('[data-pf="cardR"][data-v="s"]'); await sleep(220);
    pass(await ev(`parseFloat(getComputedStyle(document.querySelector('#pfPv .pfpage .pf-sheet')).borderRadius)===12`), '点内页圆角「小」预览卡片圆角 12px');
    pass(await ev(`document.querySelector('.view.pfpage').getAttribute('data-pf-card')==='bare'`), '真主页也同步拿到内页设置');
    await realClickScroll('[data-pfa="reset"]'); await sleep(320);
    pass(await ev(`(function(){var L=XZ.pfLookOf(${JSON.stringify(cid)});var p=document.querySelector('#pfPv .pfpage');
      return L.card==='paper'&&L.cardR==='m'&&p.getAttribute('data-pf-card')==='paper'&&p.getAttribute('data-pf-cardr')==='m';})()`),
      '恢复默认把内页卡片与圆角一起还原');
    await ev(`XZ.closeSheet(); 1`); await sleep(200);
    /* 从「美化设置 → 主页」页签进来也是同一张（路由托管版） */
    await ev(`XZ.go('appearance')`); await sleep(750);
    await clearOverlays();
    await ev(`(function(){var t=document.querySelector('#apTabs [data-tk="profile"]');if(t)t.click();return 1;})()`); await sleep(650);
    pass(await ev(`!!document.querySelector('#paneBd #pfPv .pfpage')`), '从「美化设置 → 主页」页签进来也带实时预览');
    await ev(`(function(){var v=document.querySelector('.vbody');if(v){v.scrollTop=Math.min(300,v.scrollHeight-v.clientHeight);v.dispatchEvent(new Event('scroll'));}return 1;})()`); await sleep(300);
    pass(await ev(`document.querySelector('#pfPv').classList.contains('is-mini')`), '滚到控件区时预览吸顶收成一条');
    pass(errs.length === 0, '零异常（' + errs.length + '）');
    if (errs.length) errs.slice(0, 5).forEach(e => console.log('    ! ' + e.split('\n')[0]));

    console.log('\n结果：' + okN + ' ok / ' + failN + ' FAIL');
  } catch (e) {
    console.error('量具自身出错：' + (e && e.stack || e));
    failN++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(failN ? 1 : 0);
})();
