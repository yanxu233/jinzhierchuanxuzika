/* 侧边栏收纳量具（tools/_smoke_drawer_tidy.cjs，2026-11-24；2026-11-28 装扮并进外观）
   守两件事：
   ① 抽屉清单：其他功能 6 行（含搜索聊天记录） / 这一位 5 行（美化设置、回复设置、
      AI 出题、音效设置、通话设置与 MiniMax 语音），老五行（beauty/fgbeauty/sitetheme/stats/calllog）
      与 deco 都不再各占一处；「美化设置」「记录与统计」两枚新入口在位；
      音效设置 2026-12-05 从设备页移进「这一位」；2026-12-15 通话设置与 MiniMax 语音并成一行两页签。
   ② 外观页四页签真点切换：聊天 / 横幅 / 主题 / 装扮，标题统一、内容互斥；
      并带反向对照（pointer-events 关掉后真点必须点不动）。
   用法：node tools/_smoke_drawer_tidy.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tidy-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok   ' + name); } else { failN++; console.log('  FAIL ' + name); } }
function cleanup() { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {} }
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
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
  }
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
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
    /* 真点：pointer-events 拦得住 .click()，量具必须走真手指路径 */
    const realClick = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) {
        const diag = await ev(`JSON.stringify({has:!!document.querySelector(${JSON.stringify(sel)}),tabs:document.querySelectorAll('.sheet-tabs').length,tk:[].map.call(document.querySelectorAll('.sheet-tabs [data-tk]'),function(e){return e.dataset.tk;}).join(',')})`);
        throw new Error('真实点不到：' + sel + ' ' + diag);
      }
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    };
    const tok = 'td' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`localStorage.clear(); 1`);
    const tok2 = tok + 'b';
    await ev(`location.search='?_ms=${tok2}'; location.hash='#/home'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }

    console.log('\n[1] 抽屉清单');
    /* 首访公告是一层 .confirm，会盖在抽屉上——真点会被它吃掉（程序 click 不会）。
       先把它点掉／摘掉，免得量具时好时坏。 */
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn, button');if(b)b.click();else c.remove();}return 1;})()`);
    await sleep(220);
    await ev(`XZ.openDrawer(); 1`); await sleep(280);
    /* 2026-12-24：电台也从「其他功能」搬到顶部快捷行（序字卡字标右侧），列表不再占行；
       「其他功能」余五行，顶部三枚图标钮：电台 → 精神体 → 搜索。 */
    pass(await ev(`[].map.call(document.querySelectorAll('.dw-grp')[0].querySelectorAll('.drawer-item'),e=>e.dataset.k).join(',')`) === 'divine,letter,cards,period',
      '其他功能四行（电台与记录统计都搬到顶部）');
    pass(await ev(`(function(){var w=document.querySelector('.dw-watchrow');if(!w)return '';return [].map.call(w.querySelectorAll('.drawer-item'),function(e){return e.dataset.k}).join(',');})()`) === 'watch',
      '联系人下面的常驻块只剩「监视」（精神体搬到顶部；功能开关在设置）');
    pass(await ev(`!document.querySelector('.dw-watchrow .drawer-item[data-k="feats"]')`),
      '侧边栏不再摆「功能开关」（已搬进设置）');
    pass(await ev(`!!document.querySelector('.dw-watchrow .drawer-item[data-k="watch"]')`), '监视常驻在联系人下面（精简入口也不收）');
    pass(await ev(`(function(){var q=document.querySelector('.dw-top .dw-quickrow');if(!q)return '';return [].map.call(q.querySelectorAll('.dw-qbtn'),function(e){return e.dataset.k}).join(',');})()`) === 'radio,spirit,records,search',
      '顶部四枚图标钮：电台（紧挨字标右侧）→ 精神体 → 记录与统计 → 搜索聊天记录');
    pass(await ev(`(function(){var rd=document.querySelector('.dw-top .dw-quickrow .dw-qbtn[data-k="records"]'),se=document.querySelector('.dw-top .dw-quickrow .dw-qbtn[data-k="search"]');if(!rd||!se)return false;var a=rd.getBoundingClientRect(),b=se.getBoundingClientRect();return a.width>0&&b.width>0&&Math.abs(a.top-b.top)<=1&&a.right<=b.left+1;})()`),
      '记录与统计在搜索聊天记录左边');
    pass(await ev(`(function(){var br=document.querySelector('.dw-top .dw-quickrow .dw-brand'),rd=document.querySelector('.dw-top .dw-quickrow .dw-qbtn[data-k="radio"]');if(!br||!rd)return false;var a=br.getBoundingClientRect(),b=rd.getBoundingClientRect();return a.width>0&&b.width>0&&Math.abs(a.top-b.top)<22&&a.right<=b.left+1&&b.left-a.right<24;})()`),
      '电台钮紧挨「序字卡」字标右侧（同一行）');
    /* 2026-12-25 用户：「顶部四个功能按钮间距不对」——四枚钮等距（相邻间距一致） */
    pass(await ev(`(function(){var q=document.querySelector('.dw-top .dw-quickrow');var bs=[].slice.call(q.querySelectorAll('.dw-qbtn'));var rs=bs.map(function(e){return e.getBoundingClientRect();});if(rs.length!==4)return false;var gaps=[];for(var i=1;i<rs.length;i++)gaps.push(+(rs[i].left-rs[i-1].right).toFixed(1));return rs.every(function(r){return Math.abs(r.top-rs[0].top)<=1;})&&Math.max.apply(null,gaps)-Math.min.apply(null,gaps)<=1&&gaps[0]>=8;})()`),
      '顶部四枚功能钮等距排开（相邻间距一致，不再一宽一窄）');
    /* 2026-12-25 用户：「侧边栏字卡库数量不对，没有把全部用户添加的字卡算入只算了大众字卡」 */
    const cnt0 = await ev(`XZ.libCardTotal()`);
    const cntProbe = await ev(`(function(){
      var a=XZ.newGroup({name:'__cnt_mass',category:'主字卡',scope:'mass'});XZ.addCards(a.id,['数甲1','数甲2','数甲3']);
      var b=XZ.newGroup({name:'__cnt_pub',category:'颜文字',scope:'public'});XZ.addCards(b.id,['数乙1','数乙2']);
      var c=XZ.newGroup({name:'__cnt_own',category:'主字卡',scope:'own'});XZ.addCards(c.id,['数丙1']);
      var d=XZ.newGroup({name:'__cnt_img',category:'表情包',scope:'public'});XZ.addCards(d.id,['数丁1','数丁2','数丁3','数丁4']);
      return {ids:[a.id,b.id,c.id,d.id],tot:XZ.libCardTotal()};
    })()`);
    await ev(`XZ.openDrawer();1`); await sleep(280);
    const rowCnt = await ev(`(function(){var e=document.querySelector('.drawer-item[data-k="cards"] .dw-rowinfo');return e?e.textContent:'';})()`);
    pass(cntProbe.tot - cnt0 === 10 && rowCnt === cntProbe.tot + ' 张',
      '侧边栏字卡库张数＝整库总张数（大众/公用/专属与全部分类都算入）', cnt0 + ' → ' + cntProbe.tot + '，行尾「' + rowCnt + '」');
    await ev(`(function(){var ids=${JSON.stringify(cntProbe.ids)};ids.forEach(function(id){XZ.delGroup(id);});return 1;})()`);
    pass(await ev(`(function(){var b=document.querySelector('.dw-top .dw-quickrow .dw-brand');if(!b)return '';var n=b.querySelector('b'),v=b.querySelector('small');return (n?n.textContent:'')+'|'+(v?v.textContent:'');})()`) === '序字卡|v'+(await ev(`XZ.VERSION`)),
      '顶部快捷行最左写着「序字卡」与当前版本号');
    pass(await ev(`(function(){var br=document.querySelector('.dw-top .dw-quickrow .dw-brand'),sp=document.querySelector('.dw-top .dw-quickrow .dw-qbtn[data-k="spirit"]');if(!br||!sp)return false;var a=br.getBoundingClientRect(),b=sp.getBoundingClientRect();return a.width>0&&Math.abs(a.top+5-b.top-18)<22&&a.right<=b.left+1;})()`),
      '品牌与版本在左、两枚图标钮在右（同一行）');
    pass(await ev(`(function(){
      var top=document.querySelector('.dw-top'), q=top&&top.querySelector('.dw-quickrow');
      var sp=q&&q.querySelector('.dw-qbtn[data-k="spirit"]'), se=q&&q.querySelector('.dw-qbtn[data-k="search"]');
      var wx=document.querySelector('.dw-wxrow');
      if(!q||!sp||!se||!wx) return false;
      if(top.firstElementChild!==q) return false;
      var a=sp.getBoundingClientRect(), b=se.getBoundingClientRect(), w=wx.getBoundingClientRect();
      return Math.abs(a.top-b.top)<=1 && b.left>=a.right-1 && b.right>w.left+20 && a.top<w.top;
    })()`), '两枚钮在顶卡第一行、并排靠右、在天气小组件上方');
    pass(await ev(`!document.querySelector('.dw-grp .dw-qbtn[data-k="spirit"]') && !document.querySelector('.dw-grp .dw-qbtn[data-k="search"]')`),
      '两枚钮不在分组列表里重复摆');
    pass(await ev(`(function(){var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];return g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';})()`) === 'appearance,perm,sound,callvoice,askai',
      '这一位五行：美化设置 → 回复设置 → 音效设置 → 通话设置与 MiniMax 语音 → AI 出题（2026-12-18 AI 出题挪到最末）');
    pass(await ev(`(function(){var b=document.querySelector('.drawer-item[data-k="appearance"]');return !!b && b.textContent.indexOf('美化设置')>=0 && b.textContent.indexOf('外观')<0;})()`),
      '抽屉那行写的是「美化设置」（不再写「外观」）');
    pass(await ev(`!['beauty','fgbeauty','sitetheme','stats','calllog','deco','minimax','callset'].some(k=>document.querySelector('.drawer-item[data-k="'+k+'"]'))`),
      '反向对照：老五行 + deco + 旧 minimax/callset 行都不在抽屉里各占一处');
    /* 2026-12-16：顶部搜索钮真点 → 抽屉收、开「搜索聊天记录」整页面板；点完重开继续下一条。 */
    await ev(`document.querySelector('.dw-qbtn[data-k="search"]').click(); 1`);
    await sleep(460);
    const csPanel = await ev(`(function(){var h=document.querySelector('.ov .sheet-hd');
      return {drawer:!!document.querySelector('.drawer-ov'), title:h?h.textContent.trim():'',
        input:!!document.querySelector('.ov #csQ'), hasSearch:!!document.querySelector('.ov .cs-q')};})()`);
    pass(!csPanel.drawer && csPanel.title === '搜索聊天记录' && csPanel.input && csPanel.hasSearch,
      '点顶部搜索钮：抽屉收、搜索聊天记录面板开出', JSON.stringify(csPanel));
    await ev(`XZ.closeSheet(); 1`); await sleep(240);
    await ev(`XZ.openDrawer(); 1`); await sleep(280);
    /* 音效设置（2026-12-05 从设置页「这台设备」移进「这一位」）：真点这一行，
       要开出自己那一层（标题对得上、里面真有几行）。 */
    await ev(`document.querySelector('.drawer-item[data-k="sound"]').click(); 1`);
    await sleep(460);
    const sndPanel = await ev(`(function(){var h=document.querySelector('.ov .sheet-hd');
      return {drawer:!!document.querySelector('.drawer-ov'), title:h?h.textContent.trim():'',
        cards:document.querySelectorAll('.ov .sheet .pcard-hd').length};})()`);
    pass(!sndPanel.drawer && sndPanel.title === '音效设置与通话铃声' && sndPanel.cards >= 3,
      '点「这一位 → 音效设置」：抽屉收、音效面板开出来', JSON.stringify(sndPanel));
    await ev(`XZ.closeSheet(); 1`); await sleep(240);
    await ev(`XZ.openDrawer(); 1`); await sleep(280);
    /* 通话设置＋MiniMax 语音（2026-12-15 合并一行）：真点这一行开合并面板——
       标题统一、两枚页签「通话设置 / MiniMax 语音」，默认落通话设置（全局/这一位 与「走一遍」都在），
       点第二枚页签就地换到 MiniMax（Key 与这一位的音色都在），不是两枚空壳。 */
    await ev(`document.querySelector('.drawer-item[data-k="callvoice"]').click(); 1`);
    await sleep(460);
    const callPanel = await ev(`(function(){var h=document.querySelector('.ov .sheet-hd');
      return {drawer:!!document.querySelector('.drawer-ov'), title:h?h.textContent.trim():'',
        tabs:[].map.call(document.querySelectorAll('.ov .sheet-tabs [data-tk]'),function(b){return b.dataset.tk;}).join(','),
        on:(document.querySelector('.ov .sheet-tabs [data-tk].on')||{dataset:{}}).dataset.tk||'',
        scope:!!document.querySelector('.ov #ckScope'), tryBtn:!!document.querySelector('.ov #ckTryBtn')};})()`);
    pass(!callPanel.drawer && callPanel.title === '通话设置与 MiniMax 语音' && callPanel.tabs === 'call,voice' &&
      callPanel.on === 'call' && callPanel.scope && callPanel.tryBtn,
      '点「这一位 → 通话设置与 MiniMax 语音」：双子页签面板开出，默认落通话设置（全局/这一位 与「走一遍」都在）', JSON.stringify(callPanel));
    await realClick('.sheet-tabs [data-tk="voice"]'); await sleep(460);
    const mvPanel = await ev(`(function(){var h=document.querySelector('.ov .sheet-hd');
      return {title:h?h.textContent.trim():'', on:(document.querySelector('.ov .sheet-tabs [data-tk].on')||{dataset:{}}).dataset.tk||'',
        key:!!document.querySelector('.ov #mmKey'), voice:!!document.querySelector('.ov #mmVoice'),
        scopeGone:!document.querySelector('.ov #ckScope')};})()`);
    pass(mvPanel.title === '通话设置与 MiniMax 语音' && mvPanel.on === 'voice' && mvPanel.key && mvPanel.voice && mvPanel.scopeGone,
      '切到「MiniMax 语音」页签：Key 与这一位的音色都在，通话那页已换掉', JSON.stringify(mvPanel));
    await realClick('.sheet-tabs [data-tk="call"]'); await sleep(460);
    pass(await ev(`!!document.querySelector('.ov #ckScope') && (document.querySelector('.ov .sheet-tabs [data-tk].on')||{dataset:{}}).dataset.tk === 'call'`),
      '切回「通话设置」页签：通话那页回来');
    await ev(`XZ.closeSheet(); 1`); await sleep(240);
    await ev(`XZ.openDrawer(); 1`); await sleep(280);
    /* 开屏层 #boot 有最短停留（雪落完那段），量具跑得比它退场快 ⇒ 真点被它吃掉；
       清档重载后首访问候公告卡（.hello）也盖在抽屉上，真点会打在「知道了」上。
       都先收掉再点（只动量具，不碰应用代码；2026-12-01）。 */
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var ok=document.querySelector('.hello-ok');if(ok)try{ok.click()}catch(e){}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1;})()`);
    await sleep(200);
    /* 「这一位」组在长列表尾部，行中心可能压在抽屉固定底栏（.dw-foot）底下——
       真人滚一下就行，量具先 scrollIntoView 再点（量点与滚动分两发求值）。 */
    await ev(`(function(){var e=document.querySelector('.drawer-item[data-k="appearance"]');if(e)e.scrollIntoView({block:'center'});return 1;})()`);
    await sleep(120);
    await realClick('.drawer-item[data-k="appearance"]');
    /* v154：外观从整页弹层升成路由（#/appearance），等这一页挂上来再点页签。 */
    for (let i = 0; i < 60; i++) {
      if (await ev(`XZ.view === 'appearance' && !!document.querySelector('#apTabs')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(400);
    pass(await ev(`((document.querySelector('.tb-title')||{}).textContent || (document.querySelector('.ov .sheet-hd b')||{}).textContent) === '美化设置'`),
      '点开「美化设置」，标题统一');
    pass(await ev(`[].map.call(document.querySelectorAll('.sheet-tabs [data-tk]'),e=>e.textContent).join('/')`) === '聊天/页面/屏幕/主页/横幅/主题/字体/方案/装扮权限',
      '九页签：聊天 / 页面 / 屏幕 / 主页 / 横幅 · 主题 / 字体 / 方案 / 装扮权限（2026-12-16 字体独立一页）');
    /* ② 两层：点名的页面上不该再有六枚子页签（那三层页签是「分类杂」的直接来源）。 */
    pass(await ev(`!document.querySelector('#lkTabs') && !!document.querySelector('.lk-pane[data-p="bub"]:not([hidden])')`),
      '聊天页上没有第二排子页签，只摊气泡那一块');
    pass(await ev(`!!document.querySelector('.sheet-tabs [data-tk="chat"].on') && !document.querySelector('#fgPv')`), '默认落聊天页，横幅预览不在');
    await realClick('.sheet-tabs [data-tk="page"]'); await sleep(260);
    /* 2026-11-29 用户「美化里也缺预览、要边看边调」翻案：v152 撤掉的页面预览接回来了。 */
    pass(await ev(`!!document.querySelector('#lkSkin') && !!document.querySelector('#lkGal') && !!document.querySelector('#lkPv')`),
      '真点切页面：顶栏控件与壁纸同页、活预览跟着摊');
    await realClick('.sheet-tabs [data-tk="scheme"]'); await sleep(260);
    pass(await ev(`!!document.querySelector('#lkSchName') && !!document.querySelector('[data-a="selfcss"]')`),
      '真点切方案：存方案与「进阶 · 自己调」入口都在');
    await realClick('.sheet-tabs [data-tk="banner"]'); await sleep(260);
    pass(await ev(`!!document.querySelector('#fgPv') && ((document.querySelector('.tb-title')||{}).textContent || (document.querySelector('.ov .sheet-hd b')||{}).textContent) === '美化设置'`), '真点切横幅：预览在，标题仍是美化设置');
    await realClick('.sheet-tabs [data-tk="site"]'); await sleep(260);
    /* #acClearDefault 只在「有默认主色」时才渲染，判据用必然存在的 #stSnow。 */
    pass(await ev(`!!document.querySelector('#stSnow') && !!document.querySelector('#stTheme') && !document.querySelector('#fgPv')`), '真点切主题：主题控件在、横幅页已收');
    /* 最后一枚：装扮权限（2026-11-28 合并进来）——总闸/概率/池子都得跟着到，主题页要收干净。 */
    await realClick('.sheet-tabs [data-tk="deco"]'); await sleep(300);
    pass(await ev(`!!document.querySelector('#dkOn') && !!document.querySelector('#dkAvaPool') && !document.querySelector('#stSnow') && !document.querySelector('#fgPv')`),
      '真点切装扮：总闸与头像池在，主题/横幅控件已收');
    pass(await ev(`[].map.call(document.querySelectorAll('.sheet-tabs [data-tk]'),e=>e.textContent).join('/')`) === '聊天/页面/屏幕/主页/横幅/主题/字体/方案/装扮权限',
      '装扮页上页签条仍是这九枚（tabbedSheet 重挂，不叠第二排）');
    /* 排版收口：hero 有纸面、「现在用着：」不折行；
       2026-12-01 起装扮页**不再有子页签**（三段一列，.dk-tab 已撤），改判「一个都没有」。 */
    const tidy = await ev(`(function(){
      var hero=document.querySelector('#dkWrap > .dk-hero'),
          cur=document.querySelector('#dkAvaCur'), rr=document.querySelector('.lk-range .lk-rr');
      var hs=hero?getComputedStyle(hero):null;
      return { tabs: document.querySelectorAll('#dkWrap .dk-tab').length,
        tabRow: !!document.querySelector('#dkWrap .dk-tabs'),
        heroBg: hs?hs.backgroundColor:null,
        heroRadius: hs?hs.borderTopLeftRadius:null,
        paper: getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(),
        secs: [].map.call(document.querySelectorAll('#dkWrap .dm-sec'), function(e){return e.textContent.trim()}),
        curH: cur?Math.round(cur.getBoundingClientRect().height):0,
        rrText: rr?rr.textContent.trim():null };
    })()`);
    pass(!!tidy && tidy.tabs === 0 && tidy.tabRow === false,
      '装扮页没有第三层页签（三段一列，.dk-tab 已撤） ' + JSON.stringify(tidy && { tabs: tidy.tabs, row: tidy.tabRow }));
    pass(!!tidy && tidy.secs.length >= 5,
      '三段靠节题分段（头像/昵称 × 2 + 气泡/背景都在） ' + JSON.stringify(tidy && tidy.secs));
    /* 2026-12-20：--paper 恢复不透实色（用户：「很多页面莫名其妙变成半透明了」），装扮页 hero 跟着吃 --paper。 */
    const _rgba = s => { const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s || '').trim()); if (h) { const q = h[1].length === 3 ? h[1].replace(/./g, c => c + c) : h[1]; return { r: parseInt(q.slice(0,2),16), g: parseInt(q.slice(2,4),16), b: parseInt(q.slice(4,6),16), a: 1 }; } const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(String(s || '')); return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null; };
    const _hbg = tidy && _rgba(tidy.heroBg), _pbg = tidy && _rgba(tidy.paper);
    pass(!!_hbg && !!_pbg && _hbg.r === _pbg.r && _hbg.g === _pbg.g && _hbg.b === _pbg.b && Math.abs(_hbg.a - _pbg.a) < 0.03 && _hbg.a >= 0.99,
      '装扮页总闸那几行跟着 --paper 铺底（同色同透明度） ' + JSON.stringify(tidy && { heroBg: tidy.heroBg, paper: tidy.paper, radius: tidy.heroRadius }));
    pass(!!tidy && tidy.curH > 0 && tidy.curH < 34, '「现在用着：」一行放下，不折行 ' + (tidy && tidy.curH));
    /* 2026-12-01：多出来的「主页」页签打开的就是联系人主页美化面板（与主页右上角笔刷同一张）。 */
    await realClick('.sheet-tabs [data-tk="profile"]'); await sleep(360);
    pass(await ev(`!!document.querySelector('#paneBd .pf-lk') && !!document.querySelector('#paneBd [data-pf="hero"]') && !document.querySelector('#paneBd #pfGl')`),
      '真点切主页：主页美化面板在（头图/底色选单在，名字旁字符已撤）');
    pass(await ev(`!document.querySelector('#stSnow') && !document.querySelector('#fgPv')`), '主页页签下主题/横幅控件已收');
    /* 七档分档那条在「聊天 → 气泡」页上，先切回去再量（别在装扮页上问它） */
    await realClick('.sheet-tabs [data-tk="chat"]'); await sleep(280);
    await ev(`(function(){var b=document.querySelector('#lkTabs button[data-t="bub"]'); if(b && !b.classList.contains('on')) b.click(); return 1;})()`);
    await sleep(260);
    pass(await ev(`!!document.querySelector('.lk-seg[data-sk="tstyle"].lk-seg--chips') &&
      getComputedStyle(document.querySelector('.lk-seg[data-sk="tstyle"]')).borderTopWidth === '0px'`),
      '七档时间位置走 chip 换行，不再被 999px 圆角围成一颗药丸');

    console.log('\n[3] 反向对照：关掉指针事件后必须点不动');
    /* v154：外观是路由页了——[3][4] 验的是「原弹层口还活着」，先回聊天页再叫它。 */
    await ev(`XZ.go('home')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(300);
    await ev(`XZ.closeSheet(); XZ.openAppearance(); 1`); await sleep(320);
    await ev(`document.querySelector('.sheet-tabs [data-tk="banner"]').style.pointerEvents='none'; 1`);
    await realClick('.sheet-tabs [data-tk="banner"]'); await sleep(180);
    pass(await ev(`!document.querySelector('#fgPv') && !!document.querySelector('.sheet-tabs [data-tk="chat"].on')`),
      'pointer-events:none 后真点不动，仍停聊天页');
    await realClick('.sheet-tabs [data-tk="banner"]'); await sleep(180);
    pass(await ev(`!document.querySelector('#fgPv')`), '反向对照二：不换页签就没内容串过来');

    console.log('\n[4] 原页面函数仍可单独叫出（老量具不失效）');
    pass(await ev(`XZ.closeSheet() || (XZ.openFgBeauty(), !!document.querySelector('#fgPv'))`), 'XZ.openFgBeauty 仍独立开得出');
    await ev(`XZ.closeSheet(); 1`);
    pass(await ev(`XZ.openChatStats() || (!!document.querySelector('#stTabs') && !document.querySelector('.sheet-tabs'))`), 'XZ.openChatStats 仍是独立整页');
    await ev(`XZ.closeSheet(); 1`);

    console.log('\n[5] 侧栏联系人目录（v189：一行一位，全功能）');
    await ev(`XZ.go('home'); 1`);
    for (let i = 0; i < 60; i++) { if (await ev(`!!document.querySelector('.view.cx')`).catch(() => false)) break; await sleep(120); }
    await sleep(250);
    await ev(`document.querySelectorAll('.confirm,.night-ask').forEach(function(e){e.remove()}); 1`);
    await ev('XZ.openDrawer(); 1'); await sleep(300);
    pass(await ev(`!!document.querySelector('.dw-cbook') && document.querySelectorAll('.dw-cbook .c-row').length === 1`),
      '只有一位也摆目录（一行一位）');
    pass(await ev(`!document.querySelector('.dw-chd') && !document.querySelector('.dw-pane[data-pane="contacts"]') && !document.querySelector('.dw-people')`),
      '旧联系人整页面板与横排都退场');
    await ev('XZ.closeDrawer(); 1'); await sleep(200);
    await ev(`XZ.addContact({name:'第二位'}); XZ.touch(); 1`);
    await ev('XZ.openDrawer(); 1'); await sleep(320);
    pass(await ev(`document.querySelectorAll('.dw-cbook .c-row').length === 2`), '两位＝两行');
    const cg = await ev(`(function(){
      var rs=[].slice.call(document.querySelectorAll('.dw-cbook .c-row'));
      var cur=document.querySelector('.dw-cbook .c-row.on');
      return {tops:rs.map(function(r){return Math.round(r.getBoundingClientRect().top)}),
        bg:cur?getComputedStyle(cur).backgroundColor:'',
        nowNode:!!(cur&&cur.querySelector('.c-now')),
        add:!!document.querySelector('.dw-cbook-hd .dw-add'),
        addTx:(document.querySelector('.dw-cbook-hd .dw-add')||{}).textContent||'',
        edit:document.querySelectorAll('.dw-cbook .c-edit').length};
    })()`);
    pass(cg.tops.length === 2 && cg.tops[0] < cg.tops[1], '纵向一行一位 ' + cg.tops.join('<'));
    pass(!cg.nowNode && cg.bg === 'rgb(244, 244, 245)', '当前行中性墨底、不再挂「当前」小字（抽屉 --dw-sel 统一选中层） ' + JSON.stringify(cg));
    pass(cg.add && cg.addTx.indexOf('新的') < 0 && cg.addTx.trim() === '＋' && cg.edit === 2, '「＋」只留图标、不再带「新的」二字，每行「改」还在 ' + JSON.stringify(cg.addTx));
    /* 2026-12-03 用户报两处：① 拍一拍的最近一句只写「拍一拍」，没有实际文字；
       ② 别的联系人来了消息，目录上没有未读数字。两处都还在这份名单上验：
       朝**非当前**那一位推一条拍一拍 + 两句，回抽屉看副行与徽标。 */
    const otherCid = await ev(`(function(){
      var c=XZ.contactId();
      var all=[].slice.call(document.querySelectorAll('.dw-cbook .c-main'));
      for(var i=0;i<all.length;i++){ if(all[i].dataset.cid!==c) return all[i].dataset.cid; }
      return '';
    })()`);
    await ev('XZ.closeDrawer(); 1'); await sleep(180);
    await ev(`XZ.push('ta',' 摸了摸你的头',{kind:'poke'},${JSON.stringify(otherCid)}); XZ.touch(); 1`);
    await sleep(180);
    await ev('XZ.openDrawer(); 1'); await sleep(320);
    const dwSub = await ev(`(function(){var r=document.querySelector('.dw-cbook .c-main[data-cid=${JSON.stringify(otherCid)}] .c-sub');return r?r.textContent.trim():'';})()`);
    pass(dwSub !== '' && dwSub !== '拍一拍' && dwSub.indexOf('摸了摸我的头') >= 0,
      '拍一拍的副行是实际动作（不再只写「拍一拍」） ' + JSON.stringify(dwSub));
    await ev(`XZ.push('ta','你好呀',null,${JSON.stringify(otherCid)}); XZ.push('ta','在吗',null,${JSON.stringify(otherCid)}); XZ.touch(); 1`);
    await sleep(200);
    const dwUn = await ev(`(function(){var r=document.querySelector('.dw-cbook .c-main[data-cid=${JSON.stringify(otherCid)}] .c-un');return r?r.textContent.trim():'';})()`);
    pass(dwUn === '3', '非当前那一行有未读数字（拍一拍照算，3 条） ' + JSON.stringify(dwUn));
    pass(await ev(`!document.querySelector('.dw-cbook .c-row.on .c-un')`), '当前这一行没有未读数字');
    /* 点副标（.c-sub）而不是整行中心：名字旁的「字」占位（.c-gl）正好压在中心，
       真点会开字符面板而不是换人。 */
    await realClick('.dw-cbook .c-main[data-cid="' + otherCid + '"] .c-sub'); await sleep(400);
    pass(await ev(`!document.querySelector('.drawer-ov') && XZ.contactId() === ${JSON.stringify(otherCid)}`), '真点换人：activeChat 跟着走、抽屉收起');
    await ev('XZ.openDrawer(); 1'); await sleep(320);
    pass(await ev(`document.querySelector('.dw-cbook .c-row.on .c-nm').textContent === '第二位'`), '重开后当前标记落到新的一位');
    pass(await ev(`!document.querySelector('.dw-cbook .c-row.on .c-un')`), '切过去之后未读清零');
    await ev('XZ.closeDrawer(); 1'); await sleep(200);

    pass(errs.length === 0, '无 JS 异常');
    console.log('\n==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    ws.close(); chrome.kill('SIGKILL'); if (server) server.close(); cleanup();
    process.exit(failN ? 1 : 0);
  } catch (e) {
    console.error('HARNESS ERROR', e && e.stack || e);
    cleanup(); process.exit(2);
  }
})();
