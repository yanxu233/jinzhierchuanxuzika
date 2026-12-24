/* ===========================================================
   _smoke_sys_wrap.cjs — 聊天系统提示行（.msg.sys span）的断行口径
   2026-12-07 新增（用户：「图上这个消息会换行，明明一行就够了啊」）。
   2026-12-24 改判（用户：「圈起来的地方UI很奇怪，怎么那么长？」）：
     v400 的 text-wrap:balance 会把 26~35 字的长句硬配平成两行等长短行，胶囊却仍撑到
     92% 宽，左右大片空白（打雪仗结算等长系统消息同理）。现改为 max-width:92% ＋
     text-wrap:pretty ＋ line-height:1.6：长句首行铺满、胶囊不空撑，短句仍 shrink-to-fit。
   量三件事：
     ① 静态：最后一条 .msg.sys span 规则＝92% + pretty + 行高 1.6（旧 balance 仍作为
        历史规则留在文里但不再生效）；设置页预览 .pv-sys 也跟同一副 pretty/行高，
        max-width 仍是自己的 96%；
     ② 一行放得下：360 宽 + 系统字号放大到 13.8px（WebView textZoom≈115%，
        用户截图的那台机器）时，18~22 字的系统行（烟花/爱心原因）只有一行，
        胶囊确实比 80% 宽（证明量的是新口径，不是旧上限刚好放下）；
     ③ 真放不下的：26 字长句折两行但首行铺满（不少于 17 字，旧的 balance 是 14/12
        短行）；58 字打雪仗结算折 ≤3 行、首行铺满；320 宽也不许横着溢出；
        短句（8 字）胶囊仍是 shrink-to-fit，不被撑成通栏。
   用法：node tools/_smoke_sys_wrap.cjs（自起 8979；XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = Number(process.env.XZ_PORT) || 8979;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-syswrap-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const VW = Number(process.env.XZ_VW) || 360;
const SYSF = Number(process.env.XZ_SYSF) || 13.8;   /* 12px × 115% ≈ 用户那台机器 */

const FIRE = '他 心情正好，放一枚小烟花，抬头看看。';                 /* 18 字：截图上那句 */
const HEART = 'TA 心里忽然一暖，朝你这边撒了一把小爱心。';            /* 22 字 */
const LONG = 'TA 想起你笑的样子，随手放了几颗爱心，慢慢飘过去。';      /* 26 字 */
const SHORT = '你撤回了一条消息';                                      /* 8 字 */
const SNOW = '雪仗 3 : 2 · 你赢了。（三回 1:0、2:1、0:1） 挡下 2 球。 连胜 2 场，雪地里留下了专属痕迹。'; /* 58 字：打雪仗结算 */

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => {
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
});

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* ---------- 静态判据（一律读源码，不读产物） ---------- */
(function staticChecks() {
  console.log('[0] 静态：v515 长句铺满（pretty）覆盖在位');
  const src = path.join(__dirname, '..');
  const css = fs.readFileSync(path.join(src, 'css', 'muse-views.css'), 'utf8');
  const i80 = css.indexOf('max-width:80%');
  const i92 = css.lastIndexOf('max-width:92%');
  ok('源码里还留着原来的 80% 基线（不是整段改掉）', i80 > 0);
  ok('末尾有 92% 覆盖', i92 > i80, 'i80=' + i80 + ' i92=' + i92);

  /* 后到才生效：同特异性下最后一条 .msg.sys span 规则＝pretty + 行高 1.6，不再 balance */
  const rules = [...css.matchAll(/\.msg\.sys span\{[^}]*\}/g)];
  const lastRule = rules.length ? rules[rules.length - 1][0] : '';
  ok('最后一条 .msg\\.sys span 规则是 92% + pretty + 行高 1.6',
    rules.length > 1 && /max-width:92%/.test(lastRule) && /text-wrap:\s*pretty/.test(lastRule) &&
    /line-height:1\.6/.test(lastRule) && !/text-wrap:\s*balance/.test(lastRule), lastRule);
  ok('旧的 balance 规则仍留在文里作为历史（被后条盖掉）', /text-wrap:\s*balance/.test(css.slice(0, i92 + 200)));

  /* 预览那头同一副断行/行高，但仍是自己的 96% */
  const pvRules = [...css.matchAll(/\.pv-sys\{[^}]*\}/g)];
  const pvLast = pvRules.length ? pvRules[pvRules.length - 1][0] : '';
  ok('设置页预览 .pv-sys 也是 pretty + 行高 1.6',
    /text-wrap:\s*pretty/.test(pvLast) && /line-height:1\.6/.test(pvLast), pvLast);
  ok('设置页预览 .pv-sys 仍是自己的 96%', /max-width:96%/.test(css.match(/\.pv-sys\{[^}]*\}/)[0]));

  const man = JSON.parse(fs.readFileSync(path.join(src, 'tools', 'shell-manifest.json'), 'utf8'));
  ok('壳清单仍登记 muse-views.css', man.styles.indexOf('css/muse-views.css') >= 0);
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
      '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',800', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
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
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: 800, deviceScaleFactor: 3, mobile: true });

    const tok = 'sy' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(300);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); })()`);
    await sleep(400);

    /* 设备字号放大：12px × 115% ≈ 13.8px（用户那台机器量出来的） */
    await ev(`document.documentElement.style.setProperty('--chat-sys-f', '${SYSF}px')`);
    await ev(`(function(){ ${JSON.stringify([FIRE, HEART, LONG, SHORT, SNOW])}.forEach(function(t){
      XZ.push('system', t, { toy:'sparks', spark:'fire' }, XZ.contactId());
    }); XZ.touch(); })()`);
    await sleep(800);

    const rows = () => ev(`(function(){
      var all=[].slice.call(document.querySelectorAll('.msg.sys'));
      return all.slice(-5).map(function(row){
        var s=row.querySelector('span'), cs=getComputedStyle(s), sr=s.getBoundingClientRect(), rr=row.getBoundingClientRect();
        var lh=parseFloat(cs.lineHeight)||1;
        /* 逐字量行：每行落几个字（中文一个字一格，够判孤字） */
        var tn=s.firstChild, lines=[];
        for(var i=0;i<tn.length;i++){
          var r=document.createRange(); r.setStart(tn,i); r.setEnd(tn,i+1);
          var b=r.getBoundingClientRect();
          var top=Math.round(b.top-sr.top);
          if(!lines.length || lines[lines.length-1].top!==top) lines.push({top:top,n:0});
          lines[lines.length-1].n+=1;
        }
        return {
          text:s.textContent, fs:cs.fontSize, maxW:cs.maxWidth, wrap:cs.textWrap || cs.textWrapStyle || '',
          lh:parseFloat(cs.lineHeight) || 0,
          lines:lines.map(function(l){return l.n;}),
          n:lines.length,
          capW:Math.round(sr.width*10)/10, capH:Math.round(sr.height*10)/10,
          rowW:Math.round(rr.width*10)/10,
          left:Math.round((sr.left-rr.left)*10)/10, right:Math.round((rr.right-sr.right)*10)/10
        };
      });
    })()`);

    const R = await rows();
    const fire = R[0], heart = R[1], long = R[2], short = R[3], snow = R[4];

    console.log('\n[1] 一行放得下：18/22 字的系统行');
    ok('量到了（5 行系统提示）', R.length === 5 && !!fire && !!heart && !!long && !!short && !!snow, JSON.stringify(R.map(r => r && r.text.slice(0, 8))));
    ok('仿真字号生效（13.8px）', Math.abs(parseFloat(short.fs) - SYSF) < 0.2, short.fs);
    ok('上限是 92%（不是旧的 80%）', fire.maxW === '92%', fire.maxW);
    ok('走 text-wrap:pretty（不再用 balance 配平）', /pretty/.test(fire.wrap) && fire.wrap !== 'balance', fire.wrap);
    ok('行高收紧到 1.6（13.8 × 1.6 ≈ 22.1px）', Math.abs(fire.lh - SYSF * 1.6) < 0.4, String(fire.lh));
    ok('烟花那句一行放下（截图里那句）', fire.n === 1, JSON.stringify(fire.lines));
    ok('爱心那句一行放下（22 字）', heart.n === 1, JSON.stringify(heart.lines));
    ok('胶囊确实比旧 80% 宽（证明走的是新口径）',
      fire.capW > fire.rowW * 0.8 + 1, 'cap=' + fire.capW + ' row=' + fire.rowW);
    ok('胶囊仍在行内、没顶满（左右都留白）', fire.left > 4 && fire.right > 4, 'L=' + fire.left + ' R=' + fire.right);

    console.log('\n[2] 真放不下的：长句首行铺满、不再配成短行');
    ok('26 字那句折成两行', long.n === 2, JSON.stringify(long.lines));
    ok('首行铺满（不少于 17 字；旧 balance 是 14/12 短行）', long.lines.length === 2 && long.lines[0] >= 17, JSON.stringify(long.lines));
    ok('两行加起来是整句（没丢字）', long.lines.reduce((a, b) => a + b, 0) === LONG.length, String(long.lines.reduce((a, b) => a + b, 0)));
    ok('折行的胶囊也在行内', long.left > 0 && long.right > 0, 'L=' + long.left + ' R=' + long.right);
    ok('打雪仗 58 字结算：≤3 行、首行铺满、整句不丢',
      snow.n >= 2 && snow.n <= 3 && snow.lines[0] >= 17 && snow.lines.reduce((a, b) => a + b, 0) === SNOW.length, JSON.stringify(snow.lines));
    ok('打雪仗结算胶囊也在行内、不超出', snow.left >= 0 && snow.right >= 0 && snow.capW <= snow.rowW + 0.5, 'L=' + snow.left + ' R=' + snow.right);

    console.log('\n[3] 短句不被撑成通栏');
    ok('8 字那句一行', short.n === 1, JSON.stringify(short.lines));
    ok('短句胶囊是 shrink-to-fit（远窄于上限）', short.capW < short.rowW * 0.92 - 20, 'cap=' + short.capW + ' row=' + short.rowW);

    console.log('\n[4] 320 宽：不横向溢出');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 3, mobile: true });
    await sleep(300);
    const R2 = await rows();
    const f2 = R2[0] || {};
    ok('320 宽胶囊不超出那一行', (f2.capW || 0) <= (f2.rowW || 0) + 0.5, 'cap=' + f2.capW + ' row=' + f2.rowW);
    ok('320 宽左右都不被裁（left/right ≥ 0）', (f2.left || 0) >= 0 && (f2.right || 0) >= 0, 'L=' + f2.left + ' R=' + f2.right);
    ok('320 宽长句仍铺满、整句不丢',
      R2.length === 5 && R2[2].lines.reduce((a, b) => a + b, 0) === LONG.length && R2[4].lines.reduce((a, b) => a + b, 0) === SNOW.length,
      JSON.stringify(R2.map(r => r && r.lines)));
    ok('320 宽页面也没有横向滚动条', await ev('document.documentElement.scrollWidth <= innerWidth + 1'));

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
