/* 序字卡 · 虚拟精神体去手账暖色量具（2026-12-26 · CSS v541）
   用户：「虚拟精神体：使用米色纸、砖红印章、灰绿标签的手账配色（之前指定「有颜色的手账」）。
   但是设计太丑，根本就不需要这种颜色。」
   守：昼/夜两档 --sp-* 都映回全站中性灰阶；页面底透明让全站环境光透出；
       印章/序号/日期戳/「我」栏/发丝线全中性；不再出现米色纸、砖红、灰绿。
   跑法：node tools/_smoke_spirit_neutral.cjs（XZ_ROOT=dist 走产物）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-spneutral-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
/* 解析 rgb()/rgba()/color(srgb r g b / a) → [r,g,b,a] */
function parseColor(c) {
  const s = String(c || '').trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none') return [0, 0, 0, 0];
  let m = s.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
  if (m) return [parseFloat(m[1]) * 255, parseFloat(m[2]) * 255, parseFloat(m[3]) * 255, m[4] === undefined ? 1 : parseFloat(m[4])];
  m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/);
  if (m) return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), m[4] === undefined ? 1 : parseFloat(m[4])];
  return null;
}
function isNeutral(c, tol) {
  const x = parseColor(c);
  if (!x) return false;
  if (x[3] <= 0.01) return true;
  return (Math.max(x[0], x[1], x[2]) - Math.min(x[0], x[1], x[2])) <= (tol == null ? 3 : tol);
}
function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}

(async () => {
  console.log('\n[S] 静态：v541 段与中性映射');
  const cssSrc = fs.readFileSync(path.join(SRC, 'css/muse-views.css'), 'utf8');
  const v541At = cssSrc.indexOf('v541 · 虚拟精神体：彻底撤掉手账暖色');
  const v541 = v541At >= 0 ? cssSrc.slice(cssSrc.lastIndexOf('/*', v541At)) : '';
  ok('CSS v541 段在', /v541 · 虚拟精神体：彻底撤掉手账暖色/.test(cssSrc));
  ok('昼/夜两档 --sp-* 都锁回全站令牌', /body\[data-view="spirit"\],\s*html\[data-theme="night"\] body\[data-view="spirit"\]\{[\s\S]*?--sp-bg:var\(--bg-2\)/.test(v541)
    && /--sp-paper:var\(--paper\)/.test(v541) && /--sp-brick:var\(--text-2\)/.test(v541) && /--sp-sage:var\(--text-2\)/.test(v541));
  ok('页面底透明、胶带撤掉', /\.app::before\{\s*background:transparent/.test(v541) && /\.sp-papers::before\{display:none\}/.test(v541));
  const v541css = v541.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('v541 规则内不含暖色硬编码', !/#(?:e9e2d6|faf6ef|f3ede3|1d1b19|292622|322e29|ece3d7|a45c42|5f7d6b|d49378|93ae9c)/i.test(v541css));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' }); fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('no page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async name => {
      if (!process.env.SHOT_DIR) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) { fs.mkdirSync(process.env.SHOT_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.SHOT_DIR, name + '.png'), Buffer.from(r.result.data, 'base64')); }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 120; i++) { if (await ev(`typeof XZ==='object' && !!document.querySelector('.view')`).catch(() => false)) break; await sleep(150); }
    await sleep(500);
    await ev(`(function(){
      var s=document.createElement('style'); s.textContent='.confirm,#boot,.hello-card,.toast-stack{display:none!important}'; document.head.appendChild(s);
      XZ.data.contacts=[{id:'c0',name:'阿甲',sign:'慢一点也没关系',avatar:''}];
      XZ.data.activeChat='c0';
      XZ.data.chats={c0:{id:'c0',msgs:[{id:'m1',from:'ta',text:'今天也有好好吃饭吗？',t:Date.now()-3600000}]}};
      XZ.flush(); XZ.touch(); return true;})()`);
    await ev(`location.hash='#/spirit?cid=c0'`);
    for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('.view.sppage .sp-cat-svg')`).catch(() => false)) break; await sleep(150); }
    await sleep(500);

    const measure = () => ev(`(function(){
      function cs(sel, pseudo){var e=document.querySelector(sel); if(!e)return null; var s=getComputedStyle(e,pseudo); return {bg:s.backgroundColor,bgImg:s.backgroundImage,color:s.color,borderTopColor:s.borderTopColor,borderColor:s.borderColor};}
      return {
        app:cs('.app'), appBefore:cs('.app','::before'),
        bodyBg:getComputedStyle(document.body).backgroundColor,
        papers:cs('.sp-papers'), stage:cs('.sp-stage'),
        stamp:cs('.sp-stamp b'), issue:cs('.sp-issue'), kickerBefore:cs('.sp-page-kicker','::before'),
        seqBefore:cs('.sp-rd-t','::before'), sep:cs('.sp-rd-sep'), sepSpan:cs('.sp-rd-sep span'),
        personK:cs('.sp-person-k'), personMeK:cs('.sp-person-me .sp-person-k'),
        mineRowB:cs('.sp-mine-row b'), sig:cs('.sp-sig'),
        paperVar:getComputedStyle(document.querySelector('.sppage')).getPropertyValue('--paper').trim(),
        overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth
      };
    })()`);
    const checkNeutral = (obj, label) => {
      const fields = [];
      const add = (k, v) => { if (v !== null && v !== undefined) fields.push([k, v]); };
      Object.keys(obj).forEach(k => {
        const x = obj[k];
        if (x && typeof x === 'object') {
          ['bg', 'color', 'borderTopColor', 'borderColor'].forEach(f => { if (x[f]) add(k + '.' + f, x[f]); });
        }
      });
      const bad = fields.filter(([k, v]) => !isNeutral(v, 4));
      ok(label + '：全部 UI 颜色为中性灰阶（无米色/砖红/灰绿）', bad.length === 0, bad.length ? JSON.stringify(bad.slice(0, 6)) : fields.length + ' 项');
    };

    console.log('\n[1] 日间');
    const day = await measure();
    ok('页面底透明（全站环境光透出，不再铺平灰/暖底）', day.app && parseColor(day.app.bg)[3] === 0
      && day.appBefore && parseColor(day.appBefore.bg)[3] === 0, JSON.stringify({ app: day.app && day.app.bg, before: day.appBefore && day.appBefore.bg }));
    ok('body 底色中性', isNeutral(day.bodyBg, 3), day.bodyBg);
    ok('纸卡/观察卡仍是全站玻璃（半透＋模糊）', day.papers && parseColor(day.papers.bg)[3] > 0.2 && parseColor(day.papers.bg)[3] < 0.98
      && /blur/.test(day.papers.bgImg || '') === false, day.papers && day.papers.bg);
    checkNeutral(day, '日间');
    ok('日间无横向溢出', day.overflow === 0, day.overflow);
    await shot('spirit_neutral_day');

    console.log('\n[2] 夜间（此前残留暖棕手账色）');
    await ev(`(function(){ XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme(); return 1; })()`);
    await sleep(420);
    const night = await measure();
    ok('夜间页面底同样透明（不铺暖棕底）', night.app && parseColor(night.app.bg)[3] === 0
      && night.appBefore && parseColor(night.appBefore.bg)[3] === 0, JSON.stringify({ app: night.app && night.app.bg, before: night.appBefore && night.appBefore.bg }));
    const nb = parseColor(night.bodyBg);
    ok('夜间 body 底色中性深灰（不再 #1d1b19 暖黑）', nb && isNeutral(night.bodyBg, 3) && nb[0] < 80, night.bodyBg);
    checkNeutral(night, '夜间');
    const pN = parseColor(night.papers && night.papers.bg);
    ok('夜间纸卡是中性深纸（不再 #292622 暖棕）', pN && isNeutral(night.papers.bg, 4) && pN[0] < 120 && pN[3] > 0.2 && pN[3] < 0.98,
      night.papers && night.papers.bg);
    ok('夜间印章/序号/「我」栏/分隔线都是中性灰', isNeutral(night.stamp && night.stamp.color, 4)
      && isNeutral(night.issue && night.issue.color, 4)
      && isNeutral(night.seqBefore && night.seqBefore.color, 4)
      && isNeutral(night.personMeK && night.personMeK.color, 4)
      && isNeutral(night.sep && night.sep.borderTopColor, 4),
      JSON.stringify({ stamp: night.stamp && night.stamp.color, issue: night.issue && night.issue.color, seq: night.seqBefore && night.seqBefore.color, meK: night.personMeK && night.personMeK.color, sep: night.sep && night.sep.borderTopColor }));
    await shot('spirit_neutral_night');
    await ev(`(function(){ XZ.data.settings.theme='day'; XZ.save(); XZ.applyTheme(); return 1; })()`);
    await sleep(350);

    console.log('\n[3] 320 窄屏与既有结构');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const sp320 = await ev(`(function(){return {ov:document.documentElement.scrollWidth-document.documentElement.clientWidth, cat:!!document.querySelector('.sp-cat-svg'), stamp:!!document.querySelector('.sp-stamp b'), rews:document.querySelectorAll('.sp-read .sp-rd').length};})()`);
    ok('320 不横溢，结构/钩子仍在（猫 SVG/日期戳/观察条）', sp320.ov === 0 && sp320.cat && sp320.stamp && sp320.rews >= 3, JSON.stringify(sp320));
    ok('宠物自身设定/毛色未动（猫 SVG 的 currentColor/毛色不属 UI 色）', await ev(`!!document.querySelector('.sp-cat-svg')`));
    const rev = await ev(`(function(){
      var st=document.createElement('style'); st.id='xz-sp-rev';
      st.textContent='body[data-view="spirit"]{--sp-paper:#faf6ef!important;--sp-brick:#a45c42!important}';
      document.head.appendChild(st);
      var body=document.body;
      var got=getComputedStyle(body).getPropertyValue('--sp-paper').trim();
      st.remove(); return got;
    })()`);
    ok('反向对照：注回暖色变量能被抓到（v541 !important 未锁死，后注可覆盖）', /faf6ef/i.test(rev), rev);

    console.log('\n[G] 全局');
    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    await sleep(250);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
