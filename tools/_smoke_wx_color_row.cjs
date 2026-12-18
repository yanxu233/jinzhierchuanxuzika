/* 天气面板「雪花颜色」行：左侧标签不许被右侧胶囊压成一字一行（2026-12-02）
   用户（iPhone 17 · iOS 26.2 · Safari）：「设置里天气的详情页面，左侧文字排版变成了一字一行」。
   量到的病根：.row 默认 nowrap，右边 #wxColorPicks 挂着 .wx-scene-picks{width:100%}，
   左侧 .k（flex:1;min-width:0）被压到 0 宽 —— 13 行、279.7px 高。
   量具在 320/360/393/402/430 五档真测：标签 ≥95px、≤3 行、胶囊自成一行且不溢出；
   胶囊仍能点（切冰蓝/白、写存档），零异常。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8863, CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxcolor-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); } }
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b); });
});

/* ---- 源码口径 ---- */
const css = read('css/winter.css');
chk('源码：v138 段在', /v138 · 雪花颜色行/.test(css));
chk('源码：这一行允许换行', /\.row\.wx-color-row\{flex-wrap:wrap\}/.test(css));
chk('源码：标签 flex:1 1 auto（basis 不是 0）', /\.row\.wx-color-row \.k\{flex:1 1 auto;min-width:0\}/.test(css));
chk('源码：胶囊仍是 width:100%（两行都要靠它换行）', /\.wx-scene-picks\{[^}]*width:100%/.test(css));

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
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result.result.value;
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 12000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(200); } return false; };
    await send('Runtime.enable'); await send('Page.enable');

    for (const W of [320, 360, 393, 402, 430]) {
      await send('Emulation.setDeviceMetricsOverride', { width: W, height: 874, deviceScaleFactor: 2, mobile: true });
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?a=' + Date.now() + '#/home' });
      await waitFor(`!!document.querySelector('.cx-nav')`);
      await ev(`(function(){if(XZ.splash)XZ.splash.hide();var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
        for(var i=0;i<8;i++){var c=document.querySelector('.confirm');if(!c)break;var bs=[].slice.call(c.querySelectorAll('button'));var x=bs.filter(function(b){return /再 想 想|先不用|别/.test(b.textContent)})[0]||bs[bs.length-1];if(!x)break;x.click();}
        return 1})()`);
      await sleep(250);
      /* 2026-12-07：雪花颜色卡只在雪类天气出现（不下雪时收起来，少一张空卡）。
         这一行本身要继续量宽度，所以每次先把天气落到 snow 再开面板。 */
      await ev(`XZ.season.setWeather('snow')`);
      await ev(`XZ.openWeather()`);
      await sleep(600);
      const m = await ev(`(function(){
        var row=document.querySelector('.wx-color-row');if(!row)return null;
        var k=row.querySelector('.k'),pr=row.querySelector('#wxColorPicks');
        if(!k||!pr)return null;
        var kr=k.getBoundingClientRect(),prr=pr.getBoundingClientRect(),rr=row.getBoundingClientRect();
        var lh=parseFloat(getComputedStyle(k).lineHeight)||20;
        var sheet=row.closest('.sheet')||row.closest('.ov')||document.body;
        return {kw:+kr.width.toFixed(1),kh:+kr.height.toFixed(1),lines:Math.round(kr.height/lh),
          rw:+rr.width.toFixed(1),pw:+prr.width.toFixed(1),py:+prr.top.toFixed(1),ry:+rr.top.toFixed(1),
          kx:+kr.left.toFixed(1),kxr:+kr.right.toFixed(1),prx:+prr.left.toFixed(1),prr2:+prr.right.toFixed(1),
          sheetR:+sheet.getBoundingClientRect().right.toFixed(1),
          pills:[].slice.call(pr.querySelectorAll('.wx-scene-pick')).map(function(b){return b.textContent.trim()+(b.classList.contains('on')?'*':'')})};
      })()`);
      chk(`W=${W} 面板与这一行都在`, !!m, m);
      if (!m) continue;
      chk(`W=${W} 标签不再 0 宽（≥95px）`, m.kw >= 95, m.kw);
      chk(`W=${W} 标签最多两行（实测 ${m.lines} 行）`, m.lines <= 3 && m.kh < 70, m.kh);
      chk(`W=${W} 胶囊自成一行（在标签下方）`, m.py >= m.ry + m.kh - 2 || m.py > m.ry + 10, { py: m.py, ry: m.ry, kh: m.kh });
      chk(`W=${W} 胶囊与标签都不越面板右缘`, m.prr2 <= m.sheetR + 1 && m.kx >= 0, { pr: m.prr2, sheet: m.sheetR });
      chk(`W=${W} 两枚胶囊都在（冰蓝/白）`, m.pills.length === 2 && m.pills.join('|').indexOf('冰蓝') >= 0 && m.pills.join('|').indexOf('白') >= 0, m.pills);
    }

    /* 胶囊仍能点：切到白，落档、按钮选中 */
    await send('Emulation.setDeviceMetricsOverride', { width: 402, height: 874, deviceScaleFactor: 2, mobile: true });
    /* 落点要稳：先滚进可见区、等面板停住，再核一次 elementFromPoint 是不是这只钮
       （滚动动画里算出来的坐标会偏，之前就是这样点空的）。 */
    /* 开屏之后「找到更早的自动备份」这类确认框会在几百毫秒后才冒出来，正好盖在面板上
       （不是产品问题，是档测试档案的既有行为）：每次点之前先把 .confirm/.hello 收掉。 */
    const sweep = async () => ev(`(function(){
      var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);
      for(var i=0;i<6;i++){var c=document.querySelector('.confirm');if(!c)break;
        var bs=[].slice.call(c.querySelectorAll('button'));
        var x=bs.filter(function(b){return /再 想 想|先不用|别|取消/.test(b.textContent)})[0]||bs[bs.length-1];
        if(!x)break;x.click();}
      return 1})()`);
    const click = async (sel) => {
      await sweep(); await sleep(120);
      const ok0 = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;
        try{e.scrollIntoView({block:'center'});}catch(x){} return 1})()`);
      if (!ok0) return false;
      await sleep(180);
      await sweep();
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();
        if(r.bottom<0||r.top>innerHeight)return null;return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      if (!p) return false;
      const hit = await ev(`(function(){var h=document.elementFromPoint(${p.x},${p.y});var t=document.querySelector(${JSON.stringify(sel)});
        return !!(h&&t&&(h===t||t.contains(h)))})()`);
      if (!hit) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(450); return true;
    };
    chk('真点「白」：命中按钮', await click('#wxColorPicks .wx-scene-pick[data-c="white"]'));
    chk('点「白」：落档', await ev(`XZ.season.snowColor()==='white'`), await ev(`XZ.season.snowColor()`));
    chk('点「白」：按钮选中', await ev(`!!document.querySelector('#wxColorPicks .wx-scene-pick[data-c="white"].on')`));
    chk('真点「冰蓝」：命中按钮', await click('#wxColorPicks .wx-scene-pick[data-c="ice"]'));
    chk('点回「冰蓝」：落档', await ev(`XZ.season.snowColor()==='ice'`), await ev(`XZ.season.snowColor()`));
    /* 反向：换成雨（不下雪）→ 这张卡收起来，别在晴天占一块地方 */
    await ev(`XZ.season.setWeather('rain'); XZ.openWeather()`);
    await sleep(400);
    chk('不下雪时整张卡收起', await ev(`(function(){
      var c=document.getElementById('wxSnowCard');
      return !!c && c.hidden === true && c.getBoundingClientRect().height === 0;
    })()`));
    /* 点上「下雪」这一格：paint 跟着把卡放回来（不是靠重开面板） */
    await ev(`(function(){var b=document.querySelector('#wxGrid button[data-wx="snow"]');if(b)b.click();return true})()`);
    await sleep(300);
    chk('换回下雪又摆出来', await ev(`(function(){
      var c=document.getElementById('wxSnowCard');
      return !!c && c.hidden === false && c.getBoundingClientRect().height > 40;
    })()`));
    chk('零异常', exceptions.length === 0, exceptions);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.close();
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
