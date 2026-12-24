/* ===========================================================
   _smoke_drawer_copy.cjs — 侧边栏功能名称与描述文字长度统一（2026-12-24，v504）
   跑法：node tools/_smoke_drawer_copy.cjs（自起 8881 server，可用 DC_PORT 改端口）

   用户：「侧边栏里的功能名称和描述文字长度不统一，怎么统一？」
   这一轮把抽屉目录统一到同一把尺：
     · 名称 2~5 个汉字（含英文/数字按半字宽算，视觉宽 ≤ 7 字）；
     · 描述 9~12 字宽，两段用「 · 」隔开、至多两段，不写长句；
     · 名称与描述各锁一行，超长走省略号，不许换行把行撑高。
   量这些：
     A 静态：GROUPS 与监视行每条名称/描述都在尺内；旧长文案已撤；
             CSS v504 单行兜底在；英文词条齐。
     B 运行期（430 / 360 / 320 三档真开抽屉）：
             b1 监视＋两组共 12 行都在；名称、描述单行（文本节点高度 ≤ 24）；
             b2 描述与名称都没有被裁（scrollWidth ≤ clientWidth + 1）；
             b3 12 行行高一致（极差 ≤ 1px，58~66 之间）；
             b4 抽屉与内部滚动区不横溢。
     C 反向对照：现场塞一条 40 字描述，b2 的判据必须翻红；撤掉恢复。
     D 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT_HTTP = Number(process.env.DC_PORT) || 8881;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-copy-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

/* 字宽：汉字 1、英文/数字 .5、空格 .25、其余标点/点 .5 */
function wUnits(t) {
  let n = 0;
  for (const ch of String(t || '')) {
    if (/[\u3400-\u9fff]/.test(ch)) n += 1;
    else if (/[A-Za-z0-9]/.test(ch)) n += 0.5;
    else if (/\s/.test(ch)) n += 0.25;
    else n += 0.5;
  }
  return Math.round(n * 100) / 100;
}
function cjkCount(t) {
  return (String(t || '').match(/[\u3400-\u9fff]/g) || []).length;
}

function staticChecks() {
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js', 'lang-en.js'), 'utf8');

  const g0 = app.indexOf('var GROUPS = [');
  const g1 = app.indexOf('\n  ];', g0);
  const block = g0 >= 0 && g1 > g0 ? app.slice(g0, g1) : '';
  const rows = [];
  const re = /\{ k: '([a-z]+)', ic: DI\.[a-z]+, name: '([^']+)', sub: '([^']+)' \}/g;
  let m;
  while ((m = re.exec(block))) rows.push({ k: m[1], name: m[2], sub: m[3] });
  const wm = /dwItem\(\{ k: 'watch', ic: DI\.watch, name: '([^']+)', sub: '([^']+)' \}/.exec(app);
  if (wm) rows.unshift({ k: 'watch', name: wm[1], sub: wm[2] });
  const rlm = /<span class="dwr-tx">([^<]+)<small>([^<]+)<\/small><\/span>/.exec(app);
  if (rlm) rows.push({ k: 'calm', name: rlm[1], sub: rlm[2] });

  ok('A1  GROUPS 与监视/解压行解析齐（4 + 6 + 1 + 1 = 12 行；电台与记录统计已搬到顶部，群聊设置单聊时运行期收起）', rows.length === 12, JSON.stringify(rows.map(r => r.k)));

  const badName = rows.filter(r => cjkCount(r.name) < 2 || cjkCount(r.name) > 5 || wUnits(r.name) > 7);
  ok('A2  每条名称都在尺内：2~5 个汉字、英文按半字算总宽 ≤ 7', badName.length === 0,
    JSON.stringify(badName.map(r => r.k + ':' + r.name + '=' + wUnits(r.name))));

  const badSub = rows.filter(r => {
    const u = wUnits(r.sub);
    return u < 9 || u > 12 || (r.sub.match(/ · /g) || []).length > 2 || /[。；;]$/.test(r.sub);
  });
  ok('A3  每条描述都在尺内：9~12 字宽、至多两段「 · 」、句尾无句号', badSub.length === 0,
    JSON.stringify(badSub.map(r => r.k + ':' + r.sub + '=' + wUnits(r.sub))));

  ok('A4  旧的长文案已从抽屉行定义撤掉（提问的题库与AI出题扩充题库 / 聊天 · 页面 · 屏幕 · 主页 · 主题 · 装扮权限）',
    !/name:\s*'提问的题库与AI出题扩充题库'/.test(block) &&
    !/sub:\s*'聊天 · 页面 · 屏幕 · 主页 · 主题 · 装扮权限'/.test(block) &&
    !/name:\s*'音效设置与通话铃声'/.test(block) &&
    !/name:\s*'通话设置与 MiniMax 语音'/.test(block));

  ok('A5  CSS v504 段在位：名称/描述都 display:block + nowrap + 省略号，且只罩 .drawer-list',
    /v504 · 侧边栏文字长度统一/.test(css) &&
    /\.drawer-list \.drawer-item \.dl\{[\s\S]{0,120}display:block;[\s\S]{0,80}white-space:nowrap;overflow:hidden;text-overflow:ellipsis;/.test(css) &&
    /\.drawer-list \.drawer-item \.dl small\{[\s\S]{0,90}white-space:nowrap;overflow:hidden;text-overflow:ellipsis;/.test(css));

  ok('A5b CSS v508 段在位：解压描述/底部渐隐/英文降半档/宽屏 380 限宽/矮屏 96 瓦片/≤340 监视读数让位',
    /v508 · 侧边栏收尾/.test(css) &&
    /\.drawer-list > \.dw-top \.dw-relax \.dwr-tx small\{[\s\S]{0,260}white-space:nowrap;overflow:hidden;text-overflow:ellipsis;/.test(css) &&
    /\.drawer-list \.dw-fn \.dw-fn-scroll\{[\s\S]{0,140}mask-image:linear-gradient/.test(css) &&
    /@media \(min-width:560px\)\{\s*\.drawer\{max-width:380px\}/.test(css) &&
    /@media \(max-height:760px\)\{[\s\S]{0,320}\.dw-wxg\{aspect-ratio:auto;height:96px/.test(css) &&
    /@media \(max-width:340px\)\{[\s\S]{0,120}\.drawer-item\[data-k="watch"\] \.dw-rowinfo\{display:none\}/.test(css) &&
    /html\[data-lang="en"\] \.drawer-list \.drawer-item \.dl\{font-size:13\.5px/.test(css));

  const missEn = rows.filter(r => en.indexOf("'" + r.name + "'") < 0 || en.indexOf("'" + r.sub + "'") < 0);
  ok('A6  英文词表覆盖每一条新名称与描述', missEn.length === 0,
    JSON.stringify(missEn.map(r => r.k + ':' + r.name + '|' + r.sub)));
}

(async () => {
  staticChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(SERVE_ROOT, p);
    if (!fp.startsWith(SERVE_ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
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
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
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
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ === 'object' && !!XZ.openDrawer && !!document.querySelector('.view')`).catch(() => false)) break;
      await sleep(200);
    }
    await sleep(500);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn,button');if(b)b.click();else c.remove();}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1;})()`);

    const geoExpr = `(function(){
      var rows=[].slice.call(document.querySelectorAll('.drawer-list .drawer-item'));
      var out=rows.map(function(r){
        var dl=r.querySelector('.dl'), sub=r.querySelector('.dl small');
        var tn=dl?dl.firstChild:null;
        var range=document.createRange();
        if(tn&&tn.nodeType===3) range.selectNodeContents(tn);
        var nr=tn&&tn.nodeType===3?range.getBoundingClientRect():null;
        var sr=sub?sub.getBoundingClientRect():null;
        var dr=dl?dl.getBoundingClientRect():null;
        return {k:r.dataset.k||'', name:tn&&tn.nodeType===3?tn.textContent.trim():'',
          sub:sub?sub.textContent.trim():'', info:!!r.querySelector('.dw-rowinfo'),
          rowH:Math.round(r.getBoundingClientRect().height*100)/100,
          nameH:nr?Math.round(nr.height):0, nameW:nr?Math.round(nr.width*100)/100:0,
          dlW:dr?Math.round(dr.width*100)/100:0,
          subH:Math.round(sr?sr.height:0),
          subSW:sub?sub.scrollWidth:0, subCW:sub?sub.clientWidth:0,
          dlOW:dl?dl.scrollWidth:0, dlCW:dl?dl.clientWidth:0};
      });
      var drawer=document.querySelector('.drawer');
      var fn=document.querySelector('.drawer .dw-fn-scroll');
      var relaxSub=document.querySelector('.drawer .dw-relax .dwr-tx small');
      var rsr=relaxSub?relaxSub.getBoundingClientRect():null;
      return {rows:out, drawerSW:drawer?drawer.scrollWidth:0, drawerCW:drawer?drawer.clientWidth:0,
        fnSW:fn?fn.scrollWidth:0, fnCW:fn?fn.clientWidth:0,
        relax:relaxSub?{text:relaxSub.textContent.trim(), h:rsr?Math.round(rsr.height):0,
          sw:relaxSub.scrollWidth, cw:relaxSub.clientWidth}:null};
    })()`;

    for (const vp of [{ w: 430, h: 920 }, { w: 360, h: 780 }, { w: 320, h: 740 }]) {
      console.log('\nB. ' + vp.w + '×' + vp.h + ' 真开抽屉');
      await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 2, mobile: vp.w <= 360 });
      await ev(`XZ.closeDrawer && XZ.closeDrawer(); 1`); await sleep(160);
      await ev(`XZ.openDrawer(); 1`); await sleep(460);
      const g = await ev(geoExpr);
      ok('b1  [' + vp.w + '] 10 行都在、名称与描述各锁一行（文本高 ≤ 24）',
        g.rows.length === 10 &&
        g.rows.every(r => r.name && r.sub && r.nameH <= 24 && r.subH <= 20),
        JSON.stringify(g.rows.filter(r => !r.name || !r.sub || r.nameH > 24 || r.subH > 20).map(r => r.k + ':' + r.nameH + '/' + r.subH)));
      ok('b2  [' + vp.w + '] 名称与描述都没被裁（含 320：≤340 行尾读数让位后不再截）',
        g.rows.every(r => r.subSW <= r.subCW + 1 && r.dlOW <= r.dlCW + 1 && r.nameW <= r.dlW + 0.5),
        JSON.stringify(g.rows.filter(r => r.subSW > r.subCW + 1 || r.dlOW > r.dlCW + 1 || r.nameW > r.dlW + 0.5)
          .map(r => r.k + ':' + r.subSW + '/' + r.subCW + ' name=' + r.nameW + '/' + r.dlW)));
      const hs = g.rows.map(r => r.rowH);
      const hmin = Math.min.apply(null, hs), hmax = Math.max.apply(null, hs);
      ok('b3  [' + vp.w + '] 10 行行高一致（极差 ≤ 1px，58~66）',
        (hmax - hmin) <= 1 && hmin >= 58 && hmax <= 66, hmin + '~' + hmax);
      ok('b4  [' + vp.w + '] 抽屉与内部滚动区不横溢',
        g.drawerSW <= g.drawerCW + 1 && g.fnSW <= g.fnCW + 1,
        JSON.stringify({ ds: g.drawerSW + '/' + g.drawerCW, fs: g.fnSW + '/' + g.fnCW }));
      ok('b5  [' + vp.w + '] 一起解压行补上描述「擦玻璃 · 踩雪 · 吹泡泡」，单行不裁',
        !!g.relax && g.relax.text.indexOf('擦玻璃') >= 0 && g.relax.h <= 20 && g.relax.sw <= g.relax.cw + 1,
        JSON.stringify(g.relax));

      if (vp.w === 360) {
        console.log('\nC. 反向对照：现场塞 40 字描述，b2 判据必须翻红');
        await ev(`(function(){
          var s=document.querySelector('.drawer-item[data-k="divine"] .dl small');
          window.__dcOrig=s.textContent;
          s.textContent='这是一条故意写得特别长的描述用来验证省略号真的会把超长文字裁掉而不是把行撑高';
          return 1;
        })()`);
        await sleep(120);
        const g2 = await ev(geoExpr);
        const bad = g2.rows.filter(r => r.k === 'divine')[0];
        ok('c1  塞超长描述后 small 的 scrollWidth > clientWidth（判据能抓到裁切）',
          !!bad && bad.subSW > bad.subCW + 1, bad ? bad.subSW + '/' + bad.subCW : 'missing');
        const hs2 = g2.rows.map(r => r.rowH);
        ok('c2  塞超长描述后行高没被撑开（仍在 58~66，单行兜底有效）',
          Math.max.apply(null, hs2) - Math.min.apply(null, hs2) <= 1 && Math.max.apply(null, hs2) <= 66,
          Math.min.apply(null, hs2) + '~' + Math.max.apply(null, hs2));
        await ev(`(function(){
          var s=document.querySelector('.drawer-item[data-k="divine"] .dl small');
          if(window.__dcOrig!=null) s.textContent=window.__dcOrig;
          return 1;
        })()`);
        await sleep(100);
      }
    }

    console.log('\nE. 宽屏抽屉限宽（700×900，去掉桌面 .app 430 限宽模拟触屏平板满宽）');
    await send('Emulation.setDeviceMetricsOverride', { width: 700, height: 900, deviceScaleFactor: 2, mobile: false });
    await ev(`(function(){
      var st=document.createElement('style'); st.id='__dcWide';
      st.textContent='@media (min-width:560px){.app{max-width:none!important}}';
      document.head.appendChild(st);
      XZ.closeDrawer && XZ.closeDrawer(); return 1;
    })()`); await sleep(160);
    await ev(`XZ.openDrawer(); 1`); await sleep(460);
    const wideW = await ev(`Math.round(document.querySelector('.drawer').getBoundingClientRect().width * 100) / 100`);
    ok('e1  700 满宽时抽屉被 380px 上限钳住（不再是 75% 的 525px）', wideW >= 360 && wideW <= 381, wideW);
    await ev(`(function(){var st=document.getElementById('__dcWide'); if(st&&st.parentNode)st.parentNode.removeChild(st); XZ.closeDrawer && XZ.closeDrawer(); return 1;})()`);
    await sleep(120);

    console.log('\nF. 英文档 · 320 窄屏');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 740, deviceScaleFactor: 2, mobile: true });
    await ev(`XZ.lang && XZ.lang.set('en'); 1`).catch(() => {});
    for (let i = 0; i < 90; i++) {
      let ready = false;
      try { ready = await ev(`document.documentElement.getAttribute('data-lang') === 'en' && typeof XZ === 'object' && !!XZ.openDrawer && !!document.querySelector('.view')`); } catch (e) {}
      if (ready) break;
      await sleep(200);
    }
    await sleep(500);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn,button');if(b)b.click();else c.remove();}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1;})()`);
    await ev(`XZ.openDrawer(); 1`); await sleep(460);
    const ge = await ev(geoExpr);
    ok('f1  英文档 320：10 行名称/描述仍单行且不裁（英文词条已收短）',
      ge.rows.length === 10 &&
      ge.rows.every(r => r.name && r.sub && r.nameH <= 24 && r.subH <= 20 &&
        r.subSW <= r.subCW + 1 && r.dlOW <= r.dlCW + 1 && r.nameW <= r.dlW + 0.5),
      JSON.stringify(ge.rows.filter(r => !r.name || !r.sub || r.nameH > 24 || r.subH > 20 ||
        r.subSW > r.subCW + 1 || r.dlOW > r.dlCW + 1 || r.nameW > r.dlW + 0.5)
        .map(r => r.k + ':' + r.name.slice(0, 18) + ' sub=' + r.sub.slice(0, 24) + ' ' + r.subSW + '/' + r.subCW + ' name=' + r.nameW + '/' + r.dlW)));
    const enFs = await ev(`(function(){var dl=document.querySelector('.drawer-list .drawer-item .dl');var sm=dl?dl.querySelector('small'):null;return {dl:dl?getComputedStyle(dl).fontSize:'',sm:sm?getComputedStyle(sm).fontSize:''};})()`);
    ok('f2  英文档字号降半档：名称 13.5px / 描述 9.5px', enFs.dl === '13.5px' && enFs.sm === '9.5px', JSON.stringify(enFs));

    ok('D. 全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 失');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
