/* 全站顶栏标题后「装饰点」巡检（2026-12-03 用户口径：设置页那个点删掉后，其他页面也要查）
   做法：起真 CDP，把路由表里的整页视图逐个打开，量 .topbar 下标题元素（.tb-title / .glyph-title）
   的 ::after / ::before：有 content 且宽高 > 0 的，算「顶栏点」。
   ⚠ 适用范围：默认扫「顶栏容器」（.cx-hero / .topbar）。以后若在正文／卡片里新增点，
      把 pages 里对应页的容器选择器换成那个容器（如 '.wm-card'）再跑一遍即可复用同一套判据。
   ① 基线（无监视）：所有页面标题前后都不得有伪元素点；
   ② 监视态（body.xz-watch-on）：全站也不得再冒出来（本轮撤的就是这条）；
   ③ 反向对照：临时注入旧规则，设置页与精神体页必须立刻检出点——证明巡检不是空转；
   ④ 源码：全仓 CSS 不得再有 body.xz-watch-on .topbar .tb-title::after 绘制规则；
      抽屉齿轮 .dw-tool.has-watch::before 也已撤（2026-12-03 晚，见 _smoke_watch_dot_gone）；
   ⑤ 零异常。
   自起 HTTP 服务（8979），PROFILE 自清。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8979, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tdot-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + '   -> ' + JSON.stringify(got)); }
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('[1] 源码口径');
const csses = ['css/muse.css', 'css/muse-views.css', 'css/themes.css', 'css/winter.css'].filter(f => fs.existsSync(path.join(ROOT, f)));
const badSrc = [];
for (const f of csses) {
  const t = read(f);
  /* 逐条规则找：选择器里同时含 .topbar 与 tb-title/glyph-title、且带 content 的 ::after/::before */
  const re = /([^{}]+)\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(t))) {
    const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const body = m[2];
    if (/\.topbar/.test(sel) && /(tb-title|glyph-title)/.test(sel) && /::?(after|before)/.test(sel) && /content\s*:/.test(body)) {
      badSrc.push(f + ' :: ' + sel.replace(/\s+/g, ' ').slice(0, 90));
    }
  }
}
chk('全仓 CSS 无「顶栏标题后画点」规则', badSrc.length === 0, badSrc);

console.log('[2] 起服务 + 真浏览器逐页量');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p === '') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });

  let ws;
  const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (evt) => {
      const m = JSON.parse(evt.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, timeout) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (timeout || 9000)) {
        try { const v = await ev(expr); if (v) return v; } catch (e) {}
        await sleep(200);
      }
      return null;
    };

    await send('Page.navigate', { url: BASE + '?_tdot=' + Date.now() });
    await waitFor('!!(window.XZ && document.body && document.body.dataset.view)', 15000);
    for (let i = 0; i < 20; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();var c=document.querySelector('.confirm button');if(c)c.click();return !document.querySelector('.hello') && !document.querySelector('.confirm');})()`);
      if (gone) break;
      await sleep(250);
    }

    /* 巡检器：在页面里扫 .topbar 下所有标题元素的 ::after/::before */
    /* 巡检器：扫指定顶栏容器内**所有**可见元素的 ::after/::before，
       只把「小圆点伪元素」（content 非 none、宽高 ≤ 12px、圆角 50%）算命中。
       ⚠ 返回 {tops, counts, dots}：tops=容器数、counts=扫到的元素数。
       只看 dots 会假绿——页面没进去时数组也是空，所以额外报 counts。 */
    const scanExpr = (sel) => `(function(){
      var out={tops:0,nodes:0,dots:[]};
      var tops=document.querySelectorAll(${JSON.stringify(sel)});
      out.tops=tops.length;
      /* 圆点＝近正方形（宽高比 0.7~1.4）且小尺寸；细长条（声波／分隔线）不算 */
      function isDot(w,h,rad){
        if(!(w>0&&h>0&&w<=12&&h<=12)) return false;
        var ratio=w/h; if(ratio<0.7||ratio>1.4) return false;
        return rad==='50%'||parseFloat(rad)>=w/2;
      }
      for(var i=0;i<tops.length;i++){
        var all=tops[i].querySelectorAll('*');
        for(var j=0;j<all.length;j++){
          var el=all[j];
          if(!el.offsetParent && el.getClientRects().length===0) continue;
          out.nodes++;
          /* ① 伪元素画出来的点 */
          for(var k=0;k<2;k++){
            var pn=k?'::before':'::after';
            var cs=getComputedStyle(el,pn);
            var c=cs.content;
            if(!c||c==='none'||c==='normal'||c==='open-quote'||c==='close-quote'||c==='no-open-quote'||c==='no-close-quote') continue;
            var w=parseFloat(cs.width)||0,h=parseFloat(cs.height)||0;
            if(isDot(w,h,cs.borderTopLeftRadius||'')){
              out.dots.push({view:(document.body.dataset.view||''),cls:(String(el.className)||''),src:'pseudo'+pn,content:c,w:w,h:h});
            }
          }
          /* ② DOM 元素本身就是一粒小圆点（空文本、圆角 50%、≤12px） */
          var es=getComputedStyle(el);
          var ew=parseFloat(es.width)||0,eh=parseFloat(es.height)||0;
          var txt=(el.textContent||'').trim();
          if(isDot(ew,eh,es.borderTopLeftRadius||'')&&txt===''&&es.display!=='none'&&es.visibility!=='hidden'&&parseFloat(es.opacity||'1')>0.01){
            out.dots.push({view:(document.body.dataset.view||''),cls:(String(el.className)||''),src:'element',w:ew,h:eh});
          }
        }
      }
      return out;
    })()`;

    /* 每个页面配它真正的顶栏容器：聊天页是 .cx-hero，其余整页是 .topbar。
       ⚠ 每页必须至少扫到 1 个元素，否则这条「无线」是假绿。 */
    const pages = [
      ['home', '.cx-hero'],
      ['letter', '.topbar'], ['divine', '.topbar'], ['glyph', '.topbar'], ['shop', '.topbar'],
      ['takeout', '.topbar'], ['cards', '.topbar'], ['profile', '.topbar'], ['spirit', '.topbar'],
      ['period', '.topbar'], ['watch', '.topbar'], ['settings', '.topbar'],
      ['records', '.topbar'], ['appearance', '.topbar'], ['ta', '.topbar'],
      ['barbtn', '.topbar'], ['feats', '.topbar'], ['records/calls', '.topbar']
    ];
    console.log('[3] 逐页：基线无监视');
    const foundBase = [], unvisited = [];
    for (const [v, sel] of pages) {
      await ev(`document.body.classList.remove('xz-watch-on')`);
      try { await ev(`XZ.go(${JSON.stringify(v)})`); } catch (e) {}
      await sleep(460);
      const cur = await ev(`document.body.dataset.view || ''`);
      if (!cur) await sleep(420);
      const r = await ev(scanExpr(sel));
      const tops = r && r.tops, nodes = r && r.nodes, dots = (r && r.dots) || [];
      if (!tops || !nodes) { unvisited.push({ v, sel, tops, nodes, hash: await ev('location.hash') }); continue; }
      if (dots.length) foundBase.push({ v, dots });
    }
    chk('基线：全站顶栏区域无伪元素小圆点', foundBase.length === 0, foundBase);
    chk('基线：每个页面都真的扫到了顶栏节点（防空转）', unvisited.length === 0, unvisited);

    console.log('[4] 监视态：全站也不冒点');
    const foundWatch = [];
    for (const [v, sel] of pages) {
      try { await ev(`XZ.go(${JSON.stringify(v)})`); } catch (e) {}
      await sleep(360);
      await ev(`document.body.classList.add('xz-watch-on')`);
      await sleep(120);
      const r = await ev(scanExpr(sel));
      const dots = (r && r.dots) || [];
      if (dots.length) foundWatch.push({ v, dots });
    }
    chk('监视态：全站顶栏仍无伪元素小圆点', foundWatch.length === 0, foundWatch);

    console.log('[5] 反向对照：注入旧规则，设置页/精神体页必须检出');
    await ev(`XZ.go('settings')`); await sleep(450);
    await ev(`document.body.classList.add('xz-watch-on')`);
    await ev(`(function(){var s=document.createElement('style');s.id='tdOld';s.textContent='body.xz-watch-on .topbar .tb-title::after{content:"";display:inline-block;width:5px;height:5px;border-radius:50%;margin-left:7px;vertical-align:2px;background:var(--text-3);opacity:.75}';document.head.appendChild(s);})()`);
    await sleep(150);
    const back1 = await ev(scanExpr('.topbar'));
    chk('反向：设置页点回来（判据非空转）', back1 && back1.dots && back1.dots.length > 0, back1);
    await ev(`XZ.go('spirit')`); await sleep(500);
    await ev(`document.body.classList.add('xz-watch-on')`);
    const back2 = await ev(scanExpr('.topbar'));
    chk('反向：精神体页点也回来', back2 && back2.dots && back2.dots.length > 0, back2);
    await ev(`(function(){var s=document.getElementById('tdOld');if(s)s.remove();})()`);
    await sleep(150);
    const gone = await ev(scanExpr('.topbar'));
    chk('摘掉旧规则后点又消失', gone && (!gone.dots || gone.dots.length === 0), gone);

    console.log('[6] 收尾');
    chk('零页面异常', exceptions.length === 0, exceptions);
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 -> ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n==== 全站顶栏点巡检：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})();
