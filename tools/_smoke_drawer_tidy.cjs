/* 侧边栏收纳量具（tools/_smoke_drawer_tidy.cjs，2026-11-24；2026-11-28 装扮并进外观）
   守两件事：
   ① 抽屉清单：其他功能 7 行（含搜索聊天记录） / 这一位 2 行（外观、回复设置），老五行（beauty/fgbeauty/sitetheme/stats/calllog）
      与 deco 都不再各占一处；「外观」「记录与统计」两枚新入口在位。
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
    pass(await ev(`[].map.call(document.querySelectorAll('.dw-grp')[0].querySelectorAll('.drawer-item'),e=>e.dataset.k).join(',')`) === 'divine,letter,cards,period,cardlib,records,search',
      '其他功能七行（2026-12-01 用户口径重排：占卜/信箱/字卡库/经期…），末两行是「记录与统计」「搜索聊天记录」');
    pass(await ev(`(function(){var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];return g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';})()`) === 'appearance,perm',
      '这一位两行：外观 → 回复设置（2026-11-28 按用户口径搬到外观下面）');
    pass(await ev(`!['beauty','fgbeauty','sitetheme','stats','calllog','deco'].some(k=>document.querySelector('.drawer-item[data-k="'+k+'"]'))`),
      '反向对照：老五行 + deco 都不在抽屉里各占一处');

    console.log('\n[2] 外观页六页签（真点，2026-11-28 二改压成两层）');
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
    pass(await ev(`((document.querySelector('.tb-title')||{}).textContent || (document.querySelector('.ov .sheet-hd b')||{}).textContent) === '外观'`),
      '点开「外观」，标题统一');
    pass(await ev(`[].map.call(document.querySelectorAll('.sheet-tabs [data-tk]'),e=>e.textContent).join('/')`) === '聊天/页面/主题/方案/横幅/装扮权限',
      '六页签：聊天 / 页面 / 主题 / 方案 / 横幅 / 装扮权限');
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
    pass(await ev(`!!document.querySelector('#fgPv') && ((document.querySelector('.tb-title')||{}).textContent || (document.querySelector('.ov .sheet-hd b')||{}).textContent) === '外观'`), '真点切横幅：预览在，标题仍是外观');
    await realClick('.sheet-tabs [data-tk="site"]'); await sleep(260);
    /* #acClearDefault 只在「有默认主色」时才渲染，判据用必然存在的 #stSnow。 */
    pass(await ev(`!!document.querySelector('#stSnow') && !!document.querySelector('#stTheme') && !document.querySelector('#fgPv')`), '真点切主题：主题控件在、横幅页已收');
    /* 最后一枚：装扮权限（2026-11-28 合并进来）——总闸/概率/池子都得跟着到，主题页要收干净。 */
    await realClick('.sheet-tabs [data-tk="deco"]'); await sleep(300);
    pass(await ev(`!!document.querySelector('#dkOn') && !!document.querySelector('#dkAvaPool') && !document.querySelector('#stSnow') && !document.querySelector('#fgPv')`),
      '真点切装扮：总闸与头像池在，主题/横幅控件已收');
    pass(await ev(`[].map.call(document.querySelectorAll('.sheet-tabs [data-tk]'),e=>e.textContent).join('/')`) === '聊天/页面/主题/方案/横幅/装扮权限',
      '装扮页上页签条仍是这六枚（tabbedSheet 重挂，不叠第二排）');
    /* 排版收口（2026-11-28 v151）：扮页面签换成文字下划线、hero 有纸面、
       「现在用着：」不折行、七档分档不再是一颗巨型药丸。 */
    const tidy = await ev(`(function(){
      var tab=document.querySelector('#dkWrap .dk-tab'), hero=document.querySelector('#dkWrap > .dk-hero'),
          cur=document.querySelector('#dkAvaCur'), rr=document.querySelector('.lk-range .lk-rr');
      var cs=tab?getComputedStyle(tab):null, hs=hero?getComputedStyle(hero):null;
      return { tabLine: cs?cs.borderBottomWidth:null, tabBg: cs?cs.backgroundColor:null,
        heroBg: hs?hs.backgroundColor:null,
        curH: cur?Math.round(cur.getBoundingClientRect().height):0,
        rrText: rr?rr.textContent.trim():null };
    })()`);
    pass(!!tidy && tidy.tabLine === '2px' && tidy.tabBg === 'rgba(0, 0, 0, 0)',
      '装扮子页签走「文字＋下划墨线」，不再是填底胶囊 ' + JSON.stringify(tidy));
    pass(!!tidy && tidy.heroBg === 'rgba(255, 255, 255, 0.96)',
      '装扮页总闸那几行有纸面（跟另外三页的 .pcard 同一层） ' + JSON.stringify(tidy && tidy.heroBg));
    pass(!!tidy && tidy.curH > 0 && tidy.curH < 34, '「现在用着：」一行放下，不折行 ' + (tidy && tidy.curH));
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
      var cm=cur?cur.querySelector('.c-main'):null;
      return {tops:rs.map(function(r){return Math.round(r.getBoundingClientRect().top)}),
        bg:cm?getComputedStyle(cm).backgroundColor:'',
        now:cur?cur.querySelector('.c-now').textContent.trim():'',
        add:!!document.querySelector('.dw-cbook-hd .dw-add'),
        edit:document.querySelectorAll('.dw-cbook .c-edit').length};
    })()`);
    pass(cg.tops.length === 2 && cg.tops[0] < cg.tops[1], '纵向一行一位 ' + cg.tops.join('<'));
    pass(cg.now === '当前' && cg.bg === 'rgba(77, 77, 77, 0.08)', '当前行中性墨底、不碰色相 ' + JSON.stringify(cg));
    pass(cg.add && cg.edit === 2, '「＋ 新的」与每行「改」都在');
    const otherCid = await ev(`(function(){
      var c=XZ.contactId();
      var all=[].slice.call(document.querySelectorAll('.dw-cbook .c-main'));
      for(var i=0;i<all.length;i++){ if(all[i].dataset.cid!==c) return all[i].dataset.cid; }
      return '';
    })()`);
    await realClick('.dw-cbook .c-main[data-cid="' + otherCid + '"]'); await sleep(400);
    pass(await ev(`!document.querySelector('.drawer-ov') && XZ.contactId() === ${JSON.stringify(otherCid)}`), '真点换人：activeChat 跟着走、抽屉收起');
    await ev('XZ.openDrawer(); 1'); await sleep(320);
    pass(await ev(`document.querySelector('.dw-cbook .c-row.on .c-nm').textContent === '第二位'`), '重开后当前标记落到新的一位');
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
