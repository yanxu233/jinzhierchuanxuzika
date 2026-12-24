/* ===========================================================
   _smoke_bigtext_fit.cjs — 系统字号放大后，「固定盒子」不裁字
   2026-12-07 新增（用户：「为什么图上这个消息会换行，明明一行就够了啊」→「还有没有类似问题」）。
   量两处 v402 的收口（都是字号放大才显形，100% 下外观不变）：
     ① 字卡库·三本书签 .lib-head .lib-tab：130% 时写死的 height:54px 会把字底切 3px；
        现在 scrollHeight ≤ clientHeight（不再竖裁），100% 下仍是 54px 高。
     ② 字卡库·「TA 取卡」胶囊 .lib-pctbtn：130% 时「改」被顶出屏 21px；
        现在整页 #app 不横溢、胶囊右缘在视口内；100% 下仍是一行。
   用法：node tools/_smoke_bigtext_fit.cjs（自起 8981；XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = Number(process.env.XZ_PORT) || 8981;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bigtext-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const VWS = [360, 320];
const ZOOMS = [1, 1.15, 1.3];

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* ---------- 静态（读源码，不看产物） ---------- */
(function staticChecks() {
  console.log('[0] 静态：v402 两条覆盖在位');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'muse-views.css'), 'utf8');
  /* ⚠ 锚段头而不是 lastIndexOf('v402')：v406 的注释里也提到了 v402，
     按裸串取会切到 v406 段，把 v402 的三条规则漏在 tail 外面（本轮踩过）。 */
  const i402 = css.lastIndexOf('===================== v402 ·');
  ok('有 v402 段', i402 > 0);
  const tail = css.slice(i402);
  ok('书签改为 min-height（不再写死 height）', /\.lib-head \.lib-tab\{height:auto;min-height:54px\}/.test(tail));
  ok('取卡胶囊允许折行（.lib-pctbtn）', /\.lib-pctbtn\{flex-wrap:wrap/.test(tail));
  ok('原 height:54px 规则仍在 v347 段（基线没被改）', /\.lib-head \.lib-tab\{height:54px/.test(css));
  ok('注释写明「100% 下外观不变」', /100% 下外观与原来一致/.test(tail));
  /* v406（2026-12-08）：320×130% 逐页巡检补的三处。
     ⚠ 锚要认**整条段头**，不能只写 `v406 ·`：并行线 2026-12-07 又出了一段自己的
       v406（「说明」关着时卡片长灰字一起收起），`lastIndexOf('v406 ·')` 会切到那一段，
       把这三条规则漏在切片外面（2026-12-08 本轮实测三条一起假红）。 */
  console.log('[0b] 静态：v406 三条覆盖在位');
  const i406 = css.lastIndexOf('===================== v406 · 大字/小屏');
  ok('有 v406 段', i406 > 0);
  const t406 = css.slice(i406);
  ok('统计六格允许折行（.st-lines div{flex-wrap:wrap}）', /\.st-lines div\{flex-wrap:wrap/.test(t406));
  ok('揉一揉两只 chip 等分且可缩（.ru-who>.ru-chip）', /\.ru-who>\.ru-chip\{flex:1 1 0;min-width:0\}/.test(t406));
  ok('抽字符长词收省略号（.gp-c .w）', /\.gp-c \.w\{display:block;max-width:100%/.test(t406));
})();

(async () => {
  let server = null, chrome = null, ws = null;
  try {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));

    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
      '--no-default-browser-check', '--remote-debugging-port=0',
      '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    const boot = async (vw, hash) => {
      await send('Emulation.setDeviceMetricsOverride', { width: vw, height: 900, deviceScaleFactor: 3, mobile: true });
      const tok = 'bt' + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_t=' + tok + '#' + hash });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
        if (ready) { await sleep(450); break; }
        await sleep(150);
      }
      for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
        await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
        await sleep(120);
      }
      await sleep(350);
      await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); })()`);
      await ev(`XZ.go(${JSON.stringify(hash.replace(/^#\//, ''))})`).catch(() => {});
      await sleep(1100);
    };

    /* 把每个元素的字号按 z 放大（近似 WebView textZoom：只动字号，不动别的） */
    const zoom = async (z) => {
      if (z === 1) return;
      await ev(`(function(z){
        var all=[].slice.call(document.querySelectorAll('body *'));
        var sizes=all.map(function(el){
          if(/^(script|style|svg|path|g|rect|circle|line|polyline|text|tspan|canvas)$/i.test(el.tagName)) return -1;
          var fs=parseFloat(getComputedStyle(el).fontSize);
          return isFinite(fs)&&fs>0?fs:0;
        });
        all.forEach(function(el,i){ if(sizes[i]>0) el.style.fontSize=(sizes[i]*z).toFixed(2)+'px'; });
      })(${z})`);
      await sleep(300);
    };

    const measureCards = () => ev(`(function(){
      var app=document.getElementById('app');
      var tab=document.querySelector('.lib-head .lib-tab');
      var pct=document.querySelector('.lib-pctbtn');
      if(!app||!tab||!pct) return {none:true};
      var pr=pct.getBoundingClientRect();
      return {
        appOver: Math.round((app.scrollWidth-app.clientWidth)*10)/10,
        tabClip: tab.scrollHeight - tab.clientHeight,
        tabH: Math.round(tab.getBoundingClientRect().height*10)/10,
        pctRight: Math.round(pr.right*10)/10,
        pctW: Math.round(pr.width*10)/10,
        pctIn: pr.right <= innerWidth + 0.5 && pr.left >= -0.5,
        vw: innerWidth
      };
    })()`);

    /* v406：记录与统计的六格、揉一揉的两只 chip。 */
    const measureRecords = () => ev(`(function(){
      var body=document.querySelector('.pane-body');
      var grid=document.querySelector('.st-lines');
      if(!body||!grid) return {none:true};
      var cells=[].slice.call(grid.children).map(function(d){
        var b=d.querySelector('b');
        var dr=d.getBoundingClientRect(), br=b?b.getBoundingClientRect():dr;
        return {clip:d.scrollWidth-d.clientWidth, valIn:!b||br.right<=dr.right+0.5,
          h:Math.round(dr.height)};
      });
      return {over:Math.round((body.scrollWidth-body.clientWidth)*10)/10,
        bad:cells.filter(function(c){return c.clip>1||!c.valIn}).length, cells:cells.length};
    })()`);

    const measureRua = () => ev(`(function(){
      var body=document.querySelector('.ru-body');
      var who=document.getElementById('ruWho');
      if(!body||!who) return {none:true};
      var chips=[].slice.call(who.querySelectorAll('.ru-chip')).map(function(b){
        var r=b.getBoundingClientRect();
        return {right:Math.round(r.right*10)/10, in:r.right<=innerWidth+0.5&&r.left>=-0.5};
      });
      return {over:Math.round((body.scrollWidth-body.clientWidth)*10)/10,
        chips:chips.length, ok:chips.length>=2&&chips.every(function(c){return c.in})};
    })()`);

    for (const vw of VWS) {
      for (const z of ZOOMS) {
        console.log('\n[' + vw + 'px × ' + Math.round(z * 100) + '%]');

        await boot(vw, '#/cards');
        await zoom(z);
        const c = await measureCards();
        if (c.none) { ok(vw + ' 字卡库量到了', false, JSON.stringify(c)); }
        else {
          ok('三本书签不竖裁（scrollHeight ≤ clientHeight）', c.tabClip <= 1, 'clip=' + c.tabClip + 'px');
          ok('字卡库整页不横溢（#app）', c.appOver <= 1, 'over=' + c.appOver);
          ok('「TA 取卡」胶囊在视口内（「改」没被顶出去）', c.pctIn === true, 'right=' + c.pctRight + ' vw=' + c.vw);
          if (z === 1) ok('100% 下书签是紧凑分段高度（40~50px，不竖裁）', c.tabH >= 40 && c.tabH <= 50, c.tabH + 'px');
        }

        /* v406 ①：记录与统计的六格——数值不再被切。
           ⚠ 空档时这一页画的是空态、没有 .st-lines，先塞两条消息再进。 */
        await ev(`(function(){var cid=XZ.contactId();XZ.chat(cid).msgs=[
          {id:'bt1',from:'ta',text:'今天窗外的雪落得很轻。',t:Date.now()-60000},
          {id:'bt2',from:'me',text:'我把茶放在桌角了。',t:Date.now()-30000}];XZ.touch();return 1;})()`).catch(() => {});
        await boot(vw, '#/records');
        for (let i = 0; i < 20; i++) { if (await ev('!!document.querySelector(".st-lines")').catch(() => false)) break; await sleep(150); }
        await zoom(z);
        const rec = await measureRecords();
        if (rec.none) { ok(vw + ' 记录与统计量到了', false, JSON.stringify(rec)); }
        else {
          ok('统计六格·数值完整在格里', rec.bad === 0, 'badCells=' + rec.bad + '/' + rec.cells);
          ok('统计页不横向溢出（.pane-body，容 4px 基线）', rec.over <= 4, 'over=' + rec.over);
        }

        /* v406 ②：揉一揉的两只 chip——第二只不再被推出屏。 */
        await boot(vw, '#/rua?cid=c0');
        await zoom(z);
        const ru = await measureRua();
        if (ru.none) { ok(vw + ' 揉一揉量到了', false, JSON.stringify(ru)); }
        else {
          ok('两只 chip 都在视口内', ru.ok === true, JSON.stringify(ru));
          ok('揉一揉页不横向溢出（.ru-body）', ru.over <= 1, 'over=' + ru.over);
        }
      }
    }

    ok('零控制台异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL 运行期异常：' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill(); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
    await sleep(200);
    console.log('\n' + pass + '/' + fail + '  ' + (fail ? 'FAIL' : 'PASS') + '  （' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '）');
    process.exit(fail ? 1 : 0);
  }
})();
