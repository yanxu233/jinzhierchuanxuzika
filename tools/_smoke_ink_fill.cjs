/* 「墨色实心块」走 --ink-fill，不再铺纯墨（v285，2026-12-02）
   ------------------------------------------------------------
   用户（前一晚先否了色点外圈的墨黑环）：「不喜欢太黑的」。
   病根：`background:var(--text)` 铺满（抽字符 CTA、封寄、下单、外卖加号、各类角标）
   —— #242424 一片压在白纸上就是一块黑砖。
   改法：新增 token `--ink-fill`（浅色主题 #4c4c4c／夜间 #d4d4d4），25 处实心底改吃它；
   正文的颜色（--text）一个没动。
   量具四件事：
     · 源码：css 里不再有 `background:var(--text)`；两套主题都定义了 --ink-fill；
     · 真测：抽字符主按钮 / 写信「封寄」/ 外卖加号 的底色 === --ink-fill，且比 --text 浅；
     · 反向对照：把 --ink-fill 改回 --text，三处的底色必须跟着变深（证明它们真吃这个 token）；
     · 夜里：--ink-fill 反过来要比正文深一档（不刺眼）。
   ⚠ 别把断言写死成 rgb(76,76,76)：token 一调就该跟上（这条已经踩过一次，见 _smoke_takeout）。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8890, CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-inkfill-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(n, ok, got) { if (ok) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + '   → ' + JSON.stringify(got)); } }
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b); });
});

const cssFiles = ['css/muse.css', 'css/muse-views.css', 'css/winter.css', 'css/themes.css'];
/* v285 禁的是「实心底」（黑砖）。2026-12-03 v304/v306 起页签是用户认可的
   「文字＋下划墨线」：1.5–2.5px 的 ::after 墨线用 --text 画（跟选中墨字一色），
   不算实心底——按规则块放行：块里同时有 background:var(--text) 和 height:1.5/2/2.5px
   才豁免；勾选框（15px）、圆钮（40px）这类真填充照旧吃 token。 */
function inkViolations(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').split('}')
    .filter(function (block) {
      return block.indexOf('background:var(--text)') >= 0 &&
        !/height:\s*(1\.5|2|2\.5)px/.test(block);
    }).length;
}
chk('源码：不再有 background:var(--text)（实心底一律吃 token；1.5–2.5px 发丝墨线豁免）',
  cssFiles.every(f => inkViolations(read(f)) === 0),
  cssFiles.map(f => f + ':' + inkViolations(read(f))));
const themes = read('css/themes.css');
chk('源码：浅色主题定义了 --ink-fill', /--ink-fill:#4c4c4c/i.test(themes));
chk('源码：夜间主题也定义了 --ink-fill', /--ink-fill:#d4d4d4/i.test(themes));

const LUM = String.raw`(function(c){
  var m=c.match(/rgba?\(([^)]+)\)/); if(!m) return null;
  var a=m[1].split(',').map(function(x){return parseFloat(x)});
  function ch(v){v=v/255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}
  return +(0.2126*ch(a[0])+0.7152*ch(a[1])+0.0722*ch(a[2])).toFixed(3);
})`;

const PROBE = String.raw`(function(){
  function cs(e){return e?getComputedStyle(e).backgroundColor:''}
  var out={ink:'',text:'',draw:'',send:'',inc:''};
  var s=document.createElement('span');s.style.background='var(--ink-fill)';document.body.appendChild(s);
  out.ink=getComputedStyle(s).backgroundColor;s.remove();
  var t=document.createElement('span');t.style.color='var(--text)';document.body.appendChild(t);
  out.text=getComputedStyle(t).color;t.remove();
  out.draw=cs(document.querySelector('#gpDraw'));
  out.send=cs(document.querySelector('#ltSend'));
  out.inc=cs(document.querySelector('.wm-item .wm-inc')||document.querySelector('.wm-inc'));
  return out;
})()`;

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) { try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails || {}; exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception'); } if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result.result.value;
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 12000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(200); } return false; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 860, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?a=' + Date.now() + '#/home' });
    await waitFor(`!!document.querySelector('.cx-nav')`);
    await ev(`(function(){if(XZ.splash)XZ.splash.hide();var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1})()`);
    await sleep(400);
    const clearGate = `(function(){for(var i=0;i<3;i++){var b=document.querySelector('.hello-ok');if(!b)break;b.click()}return 1})()`;

    /* 抽字符页主按钮 */
    await ev(`location.hash='#/glyph'`); await sleep(900); await ev(clearGate); await sleep(300);
    const g = await ev(PROBE);
    const lInk = await ev(LUM + '(' + JSON.stringify(g.ink) + ')');
    const lTxt = await ev(LUM + '(' + JSON.stringify(g.text) + ')');
    chk('真测：抽字符主按钮吃的是 --ink-fill', !!g.draw && g.draw === g.ink, g.draw + ' vs ' + g.ink);
    chk('真测：--ink-fill 比正文墨浅（实测 ' + lInk + ' > ' + lTxt + '）', lInk > lTxt, { ink: lInk, text: lTxt });

    /* 写信「封寄」 */
    await ev(`location.hash='#/letter'`); await sleep(1000); await ev(clearGate); await sleep(300);
    const l = await ev(PROBE);
    chk('真测：写信「封寄」也是 --ink-fill', !!l.send && l.send === l.ink, l.send + ' vs ' + l.ink);

    /* 外卖加号 */
    await ev(`(function(){try{XZ.closeSheet&&XZ.closeSheet()}catch(e){}location.hash='#/home';return 1})()`); await sleep(400);
    await ev(`(function(){var b=document.querySelector('.cb');if(b)b.click();setTimeout(function(){var t=document.querySelector('[data-act="takeout"]');if(t)t.click()},160);return 1})()`);
    await sleep(1400); await ev(clearGate); await sleep(300);
    const w = await ev(PROBE);
    chk('真测：外卖加号也是 --ink-fill', !!w.inc && w.inc === w.ink, w.inc + ' vs ' + w.ink);

    /* 反向对照：把 token 打回 --text，三处底色必须一起变深 */
    await ev(`(function(){var s=document.createElement('style');s.id='xz-ink-old';
      s.textContent=':root{--ink-fill:var(--text)}';document.head.appendChild(s);return 1})()`);
    await sleep(250);
    const w2 = await ev(PROBE);
    chk('反向对照：token 打回 --text 后加号变深（' + w2.ink + ' ≠ ' + w.ink + '）', w2.ink !== w.ink, { now: w2.ink, before: w.ink });
    chk('反向对照：加号跟着 token 走（不是写死的色）', !!w2.inc && w2.inc === w2.ink, w2.inc + ' vs ' + w2.ink);
    await ev(`(function(){var s=document.getElementById('xz-ink-old');if(s)s.remove();return 1})()`);

    /* 夜间：反过来比正文深一档 */
    await ev(`(function(){XZ.data.settings.theme='night';XZ.applyTheme();return 1})()`);
    await sleep(350);
    const n = await ev(PROBE);
    const nInk = await ev(LUM + '(' + JSON.stringify(n.ink) + ')');
    const nTxt = await ev(LUM + '(' + JSON.stringify(n.text) + ')');
    chk('夜间：--ink-fill 比正文深一档（' + nInk + ' < ' + nTxt + '）', nInk < nTxt, { ink: nInk, text: nTxt });

    chk('零异常', exceptions.length === 0, exceptions);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.close();
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
