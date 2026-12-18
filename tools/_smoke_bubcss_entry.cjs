/* ===========================================================
   _smoke_bubcss_entry.cjs — 美化设置 →「气泡 CSS」独立入口（2026-12-07）
   用户：「美化设置里的分类还是很乱，没有单独的上传气泡 css 的地方」。

   这一支量三件事：
     ① 聊天页真有一张 data-card="css" 的卡，收在「常用设置」里、排在字号与字体之后；
        卡片头摘要报「出厂色板 / 自己写的 · N 行 / 关着」；
     ② 上传 .css 真落进 settings.look.custom（和「自己调」同一本账，不另存第二份），
        自动 c.on = true，预览气泡当场变，「用这套」那行跟着长出来；
     ③ 反向：关掉开关 → 摘要「关着」、气泡回色板；点卡片头 ↺ → css 清掉、撤销能还回来；
        「自己写」跳到「自己调」那一页（气泡 CSS 的正门）。
   跑法：node tools/_smoke_bubcss_entry.cjs        （源码；加 XZ_SERVE=dist 量 dist）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bubcss-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const errs = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

/* ---- 静态：源码里那三处承重墙 ---- */
console.log('[A] 源码');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const clSrc = fs.readFileSync(path.join(ROOT, 'js/custom-look.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
ok('聊天页有「气泡 CSS」小节与独立 file 口',
  /id="lkBubCssSec"/.test(appSrc) && /id="lkBubCssUp"/.test(appSrc) &&
  /id="lkBubCssFile"[^>]*accept="\.css,text\/css"/.test(appSrc));
ok('上传写的是 CustomLook 那一份（c.css + c.on = true）',
  /c\.css = css;[\s\S]{0,80}c\.on = true;/.test(appSrc));
ok('卡片层认 key=css（摘要 / 折叠 / ↺）',
  /indexOf\('气泡CSS'\) === 0\) return 'css'/.test(clSrc) && /OPEN_DEF = \{[^}]*css: true/.test(clSrc));
ok('↺ 单独一条：清 CustomLook 的 css 与开关（不走 look 组）',
  /if \(key === 'css'\) \{[\s\S]{0,200}c0\.css = ''/.test(clSrc));
ok('分组排布只作用于 .ap-tabs-g（别外泄到记录页/设备册）',
  /\.ap-tabs-g\{/.test(cssSrc) && /\.ap-tabs-g \.tab-glab\{/.test(cssSrc));

/* ---- 起服务 + 无头 Chrome ---- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let srv = null;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = (list || []).find((t) => t.type === 'page' && (t.url || '').indexOf('about:blank') === 0) || (list || []).find((t) => t.type === 'page');
    ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (n) => {
      await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);
      await sleep(120);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(OUT, { recursive: true });
      fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64'));
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object'`)) break; await sleep(150); }
    await sleep(3500);
    /* 全新环境：把上一轮可能留着的自定义 CSS 清干净，量具才量得准。 */
    await ev(`(function(){ if(!XZ.CustomLook) return 0; var c=XZ.CustomLook.cfg(); c.css=''; c.on=false; XZ.save(); XZ.CustomLook.apply(); return 1; })()`);

    /* 2026-12-08：气泡页在 0.3.596 里拆成「字号与字体 / 气泡 / 其它」三段
       （app.js 的 sectionSeg，默认停在第一段）——要量 css 卡就得先切到「气泡」那段。 */
    const segBub = async () => {
      await ev(`(function(){
        var t=document.querySelector('.lk-pane[data-p="bub"] .pg-tab[data-pseg="bub"]');
        if(t && !t.classList.contains('on')) t.click();
        return 1})()`);
      await sleep(240);
    };

    console.log('\n[1] 卡片落位');
    await ev(`XZ.openBeautySettings('bub')`); await sleep(700);
    await segBub();
    ok('面板里真有 data-card="css"', await ev(`!!document.querySelector('.lk-pane[data-p="bub"] .lk-card[data-card="css"]')`));
    const order = await ev(`[].slice.call(document.querySelectorAll('.lk-pane[data-p="bub"] .lk-card')).map(function(c){return c.getAttribute('data-card')})`);
    /* 2026-12-08：「卡片 CSS」插在气泡 CSS 与气泡样式之间（卡片自己的那本账）。
       2026-12-16：字体上传独立成「字体」页，气泡页不再有 font 卡。 */
    ok('字号 → 气泡 CSS → 卡片 CSS → 气泡样式',
      Array.isArray(order) && order[0] === 'fs' && order[1] === 'css' &&
      order[2] === 'cardcss' && order[3] === 'preset', order);
    ok('字体不再塞在气泡页里（独立成 data-p="font" 页）',
      order.indexOf('font') < 0 &&
      await ev(`!!document.querySelector('.lk-pane[data-p="font"] #lkFontUp')`) === true);
    /* 2026-12-16：字体独立页里是一张「字体」卡，有摘要、没有 ↺。 */
    const fontCard = await ev(`(function(){
      var c=document.querySelector('.lk-pane[data-p="font"] .lk-card[data-card="font"]');
      if(!c) return null;
      return { sum:(c.querySelector('.lk-card-s[data-sum="font"]')||{}).textContent,
               hasR:!!c.querySelector('.lk-card-r'), title:(c.querySelector('.lk-card-hd')||{}).textContent };
    })()`);
    ok('「字体」独立一页里一张卡，摘要报主题自带、不摆 ↺', !!fontCard && fontCard.sum === '主题自带' && fontCard.hasR === false && /字体/.test(String(fontCard.title)), fontCard);
    ok('卡片头写着「气泡 CSS」', /气泡\s*CSS/.test(String(await ev(`(function(){var h=document.querySelector('.lk-card[data-card="css"] .lk-card-hd');return h?h.textContent:''})()`))));
    ok('摘要报「出厂色板」', (await ev(`(function(){var s=document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]');return s?s.textContent:null})()`)) === '出厂色板', await ev(`(function(){var s=document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]');return s?s.textContent:null})()`));
    ok('两枚按钮：上传 .css / 自己写', await ev(`!!document.querySelector('#lkBubCssUp') && !!document.querySelector('#lkBubCssEdit')`));
    /* 2026-12-07 四改：「说明」关着时，卡片里的长灰字也收起（开关名副其实）；
       打开说明要能回来。 */
    const hintTight = await ev(`(function(){
      var h=document.querySelector('.lk-card[data-card="css"] .lk-card-in > .hint');
      return h?getComputedStyle(h).display:null;
    })()`);
    ok('说明关着：卡片里的长灰字收起', hintTight === 'none', hintTight);
    await ev(`(function(){var b=document.querySelector('#lkHelp');if(b)b.click();return 1})()`);
    await sleep(250);
    const hintLoose = await ev(`(function(){
      var h=document.querySelector('.lk-card[data-card="css"] .lk-card-in > .hint');
      return h?getComputedStyle(h).display:null;
    })()`);
    ok('点「说明」后长灰字回来', hintLoose !== 'none' && hintLoose !== null, hintLoose);
    await ev(`(function(){var b=document.querySelector('#lkHelp');if(b)b.click();return 1})()`);
    await sleep(200);
    ok('没有上传过时「用这套」这行不出现（反向对照）', !(await ev(`!!document.querySelector('#lkBubCssOn')`)));
    const before = await ev(`(function(){var b=document.querySelector('#lkPv .msg-bubble');return b?getComputedStyle(b).borderRadius:null})()`);
    await shot('bubcss_before');

    console.log('\n[2] 真上传一份 .css');
    await ev(`(function(){
      var inp = document.querySelector('#lkBubCssFile');
      var dt = new DataTransfer();
      dt.items.add(new File(['.msg-bubble{border-radius:4px;border:1px solid #334455}'], 'q.css', {type:'text/css'}));
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', {bubbles:true}));
      return 1;
    })()`);
    await sleep(900);
    const after = await ev(`(function(){
      var c = XZ.CustomLook.cfg();
      var b = document.querySelector('#lkPv .msg-bubble');
      return { css:c.css, on:c.on, radius: b?getComputedStyle(b).borderRadius:null,
               bw: b?getComputedStyle(b).borderTopWidth:null,
               sum: (document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]')||{}).textContent,
               onRow: !!document.querySelector('#lkBubCssOn'),
               onChecked: (document.querySelector('#lkBubCssOn')||{}).checked,
               other: (function(){ var s=document.querySelector('#xzCustomCSS'); return s?String(s.textContent||'').length:0; })() };
    })()`);
    ok('CSS 落进 settings.look.custom（不是另存一份）', !!after && /border-radius:4px/.test(String(after.css)) && after.on === true, after && { css: after.css, on: after.on });
    /* 壳里有缩放，computed 的 1px 边会量成 0.66…（同 _smoke_snow_step 那条口径）——
       钉「有边」不钉死 1px。 */
    ok('预览气泡当场变（圆角 4px、有 1px 边）', !!after && after.radius === '4px' && parseFloat(after.bw) > 0.4, after && { r: after.radius, bw: after.bw, prev: before });
    ok('卡片头摘要变「自己写的 · 1 行」', !!after && after.sum === '自己写的 · 1 行', after && after.sum);
    ok('「用这套」那行长出来且是开着的', !!after && after.onRow && after.onChecked === true);
    ok('上墙的是同一条 <style>（#xzCustomCSS 有字）', !!after && after.other > 0, after && after.other);
    /* 2026-12-07 四改：上传完把稿纸框摊开，让人当场看见换进来的是什么。 */
    const upOpen = await ev(`(function(){var e=document.querySelector('#lkBubCssEd');return {hidden:e?e.hidden:null,label:(document.querySelector('#lkBubCssEdit')||{}).textContent}})()`);
    ok('上传后编辑器自动摊开（按钮改「收起」）', !!upOpen && upOpen.hidden === false && upOpen.label === '收起', upOpen);
    await shot('bubcss_after');

    console.log('\n[3] 关掉开关 → 回色板（写的留着）');
    await ev(`(function(){var s=document.querySelector('#lkBubCssOn');s.checked=false;s.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(500);
    const off = await ev(`(function(){
      var c = XZ.CustomLook.cfg();
      var b = document.querySelector('#lkPv .msg-bubble');
      return { on:c.on, keep:c.css.length, radius: b?getComputedStyle(b).borderRadius:null,
               sum:(document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]')||{}).textContent };
    })()`);
    ok('开关落下＝c.on false，CSS 文本还在', !!off && off.on === false && off.keep > 0, off && { on: off.on, keep: off.keep });
    ok('气泡回色板（圆角不再是 4px）', !!off && off.radius !== '4px', off && off.radius);
    ok('摘要改「关着」', !!off && off.sum === '关着', off && off.sum);

    console.log('\n[4] 卡片头的 ↺：清掉气泡 CSS，撤销能还回来');
    await ev(`(function(){var b=document.querySelector('.lk-card[data-card="css"] [data-creset="css"]');b.click();return 1})()`);
    await sleep(800);
    const reset = await ev(`(function(){var c=XZ.CustomLook.cfg();return {css:c.css,on:c.on,sum:(document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]')||{}).textContent}})()`);
    ok('↺ 后 css 清空、开关关着', !!reset && reset.css === '' && reset.on === false, reset);
    ok('摘要回「出厂色板」', !!reset && reset.sum === '出厂色板', reset && reset.sum);
    /* 2026-12-07 二改：↺ 在节头里，以前它的点击会冒到节头上、顺手把这一节折了
       （记忆落盘，重开还是折着的）——读作「点了恢复默认，整段却没了」。
       现在节头只认「不是按钮」的点击，卡片身子也不归 wireFoldSection 管。 */
    const folded = await ev(`(function(){
      var c=document.querySelector('.lk-card[data-card="css"]');
      var bd=c?c.querySelector('.lk-card-bd'):null;
      var m={}; try{m=JSON.parse(localStorage.getItem('xz-lk-fold')||'{}')||{}}catch(e){}
      return { open:!!(c&&c.classList.contains('is-open')), lkFold:!!(bd&&bd.classList.contains('lk-fold')),
               h: bd?bd.offsetHeight:0, mem:Object.keys(m).filter(function(k){return /气泡CSS/.test(k)&&m[k]===1}) };
    })()`);
    ok('↺ 不会顺手把这张卡折起来', !!folded && folded.open === true && folded.lkFold === false && folded.h > 40 && folded.mem.length === 0, folded);
    /* 回执盒里可能还留着上一枚没有动作的 toast（换上了 / 关着），
       取最后一枚 .toast-act——带动作的只有 ↺ 这一条。 */
    const undo = await ev(`(function(){var a=document.querySelectorAll('.toast-act');if(!a.length)return 0;a[a.length-1].click();return 1})()`);
    await sleep(700);
    const back = await ev(`(function(){var c=XZ.CustomLook.cfg();return {css:c.css,on:c.on}})()`);
    ok('回执上的「撤销」把这段 CSS 还回来', undo === 1 && !!back && /border-radius:4px/.test(String(back.css)), { undo: undo, back: back });

    console.log('\n[5] 「自己写」就地展开，不跳走（2026-12-07 二改）');
    const closed = await ev(`(function(){var ed=document.querySelector('#lkBubCssEd');return ed?ed.hidden:null})()`);
    ok('编辑器默认收着', closed === true, closed);
    await ev(`(function(){var b=document.querySelector('#lkBubCssEdit');b.click();return 1})()`);
    await sleep(600);
    const opened = await ev(`(function(){
      var ed=document.querySelector('#lkBubCssEd');
      var t=document.querySelector('#lkBubCssCode');
      return { hidden: ed?ed.hidden:null, label:(document.querySelector('#lkBubCssEdit')||{}).textContent,
               val: t?t.value:'', sameSheet: !!document.querySelector('#lkBubCssUp'),
               userPane: !!document.querySelector('.lk-pane[data-p="user"]:not([hidden]) #ucCode'),
               count: (document.querySelector('#lkBubCssCount')||{}).textContent };
    })()`);
    ok('就地摊开（没跳去「自己调」那一页）', !!opened && opened.hidden === false && opened.sameSheet === true && opened.userPane === false, opened && { hidden: opened.hidden, same: opened.sameSheet, user: opened.userPane });
    ok('按钮改成「收起」', !!opened && opened.label === '收起', opened && opened.label);
    ok('框里就是现在这份 CSS（撤销还回来的那段）', !!opened && /border-radius:4px/.test(opened.val), opened && opened.val);
    ok('字数标签跟着', !!opened && /\d+ \/ 40000 字/.test(String(opened.count)), opened && opened.count);
    /* 逐字写：追加一行，落账 + 摘要 + 预览都跟着走 */
    await ev(`(function(){
      var t=document.querySelector('#lkBubCssCode');
      t.value = t.value.replace(/\\s+$/, '') + '\\n.msg-bubble{color:#123456}';
      t.dispatchEvent(new Event('input', {bubbles:true}));
      return 1;
    })()`);
    await sleep(400);
    const typed = await ev(`(function(){
      var c=XZ.CustomLook.cfg(); var b=document.querySelector('#lkPv .msg-bubble');
      return { css:c.css, on:c.on, color: b?getComputedStyle(b).color:null,
               sum:(document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]')||{}).textContent };
    })()`);
    ok('打字当场落账（两行都在）', !!typed && /color:#123456/.test(String(typed.css)) && /border-radius:4px/.test(String(typed.css)), typed && typed.css);
    ok('预览跟着变（字色 #123456）', !!typed && /rgb\(18,\s*52,\s*86\)/.test(String(typed.color)), typed && typed.color);
    ok('摘要变「自己写的 · 2 行」', !!typed && typed.sum === '自己写的 · 2 行', typed && typed.sum);
    /* 拍照前把编辑器挪到视野里（留档用；判据都在上面几条，不靠这张图）。 */
    await ev(`(function(){var e=document.querySelector('#lkBubCssEd');if(e)e.scrollIntoView({block:'center'});return 1})()`);
    await sleep(450);
    await shot('bubcss_edit');

    console.log('\n[6] 「清空」与「更多 ›」');
    await ev(`(function(){document.querySelector('#lkBubCssClear').click();return 1})()`);
    await sleep(400);
    const cleared = await ev(`(function(){
      var c=XZ.CustomLook.cfg(); var t=document.querySelector('#lkBubCssCode');
      return { css:c.css, val:t?t.value:null, onRow:!!document.querySelector('#lkBubCssOnRow'),
               sum:(document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]')||{}).textContent };
    })()`);
    ok('清空后账与框都空', !!cleared && cleared.css === '' && cleared.val === '', cleared);
    ok('「用这套」那行跟着收掉', !!cleared && cleared.onRow === false);
    ok('摘要回「出厂色板」', !!cleared && cleared.sum === '出厂色板', cleared && cleared.sum);
    /* 2026-12-07 四改：清空也留一段快照，回执上给「撤销」。 */
    const undoClear = await ev(`(function(){var a=document.querySelectorAll('.toast-act');if(!a.length)return 0;a[a.length-1].click();return 1})()`);
    await sleep(500);
    const backClear = await ev(`(function(){var c=XZ.CustomLook.cfg();var t=document.querySelector('#lkBubCssCode');
      return { css:c.css, val:t?t.value:'', sum:(document.querySelector('.lk-card[data-card="css"] .lk-card-s[data-sum="css"]')||{}).textContent }})()`);
    ok('清空的「撤销」把这段 CSS 还回来', undoClear === 1 && !!backClear && /color:#123456/.test(String(backClear.css)) && /color:#123456/.test(String(backClear.val)), backClear && { len: String(backClear.css).length, sum: backClear.sum });
    await ev(`(function(){document.querySelector('#lkBubCssMore').click();return 1})()`);
    await sleep(800);
    ok('「更多 ›」仍能去「自己调」那一页（格子/卡片/字体在那儿）',
      await ev(`!!document.querySelector('.lk-pane[data-p="user"]:not([hidden]) #ucCode')`));

    console.log('\n[7] 关掉再开：滚动位置带回来');
    /* 上一段「更多 ›」把我们带到了「自己调」那一页（短），先回气泡页再量滚动。 */
    await ev(`(function(){XZ.closeSheet();XZ.openBeautySettings('bub');return 1})()`);
    await sleep(700);
    await segBub();
    await ev(`(function(){var b=document.querySelector('.sheet-bd')||document.querySelector('.pane-body');if(b)b.scrollTop=120;return b?b.scrollTop:0})()`);
    await sleep(250);
    const beforeY = await ev(`(function(){var b=document.querySelector('.sheet-bd')||document.querySelector('.pane-body');return b?b.scrollTop:0})()`);
    ok('先滚下去一截（前提成立）', beforeY > 80, beforeY);
    /* 卡片头 ↺ 就是「关掉再开」那一族里最常用的一个 */
    await ev(`(function(){var b=document.querySelector('.lk-card[data-card="css"] [data-creset="css"]');b.click();return 1})()`);
    await sleep(900);
    const afterY = await ev(`(function(){var b=document.querySelector('.sheet-bd')||document.querySelector('.pane-body');return b?b.scrollTop:0})()`);
    /* ⚠ 重开这一拍会把「用这套」那行按新状态收掉/补上，内容高度会变几十像素——
       只要还停在下面（不是 0/顶上），就是「位置带回来了」。 */
    ok('重开后还在原处（不再甩回顶上）', afterY > 80, { before: beforeY, after: afterY });
    ok('滚动位置记忆是一次性的（用完就清）', await ev(`XZ._lkKeepScroll == null`));

    console.log('\n[8] 收尾');
    ok('全程零页面异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv && srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n==== 气泡 CSS 入口：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
