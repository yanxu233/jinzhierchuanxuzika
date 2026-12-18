/* ===========================================================
   _smoke_cx_enter_newline.cjs — 回车＝发送（可关）· 独立半屏写作（自带换行/表情/图片）· 输入行固定一行（2026-12-03）

   起因（用户 · 红米 K70 · APK，六轮口径）：
     一轮「长文案变形」→ 二轮「手机回车键就是发送键，怎么一边回车一边换行」→
     三轮「框不需要那么大，框里上下滑，用户自己点开半屏」→
     四轮「功能应该隐藏，输入文字时才显示；换行也要在半框里；要做独立半框」→
     五轮「还是换行把页面拉长，参考言字卡」→
     六轮「换行的按钮应该重新设计，并显示在半屏写的功能里；半屏里还要能开表情包和添加图片并插入」。
     ⇒ 定稿：
       · 底栏输入框**固定一行高（28px）**，换行/长文都在框内滚，永不长高（言字卡 ce-one/ce-multi 同款）；
       · 底栏**没有「↵」**；「半屏写」是最小的一枚，在输入行最右、发送键左侧，只在有字时露；
       · 半屏面板 #cxBigPad（54% 高、独立纸卡）底排＝表情／图片／换行 三枚小胶囊＋右侧发送，
         表情与图片都能用（表情把纸卡让开去开表情面板，关掉自动回来；图片走同一条选图/插入）。
     A. 源码：底栏没有 data-act="newline"；面板三枚 data-bp=stk/pic/nl；固定一行高；v288/v291/v300 规则。
     B. 默认＝发送：attr=1、hint=send、回车寄出、Shift+回车不寄。
     C. 底栏没有「↵」；「半屏写」空态 none／有字 grid 且带 cx-mini。
     D. 长文案：始终 28px、框内可滚；尾随空行也不撑高。
     E. 面板：54% 贴底、焦点落进去、文字双向同步；面板「换行」加行并同步；
        「表情」把纸卡让开开表情面板、关掉自动回来；「图片」真去点选图 input；「发送」真寄出并收起。
     F. 换行档两处回车都不寄；「发送键·隐藏」时仍画得出来。
     G. 空态与零异常。
   跑法：node tools/_smoke_cx_enter_newline.cjs（自起 8826 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8826;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cxenter-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const TXT = '退梦通知还是选择退梦了，谢谢大家一直以来的支持，其实从单推女我们发生了挺多事情，能走到一起也是很不容易。我喜欢你，很喜欢你，也想和你一起学习。对啊，我总问我自己为什么还能坚持，可能没有答案，我没有不爱你，我所有的喜欢都给你，希望你也能一直这样走下去。';

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const watchdog = setTimeout(() => { console.error('  FAIL  量具超时（150s）'); process.exit(2); }, 150000);
  watchdog.unref();

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const jsSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

  ok('聊天页认 data-enter-send', /getAttribute\('data-enter-send'\)/.test(jsSrc));
  ok('换行档回车直接放行（不拦、不送）', /if \(!cxEnterSends\(\)\) return;/.test(jsSrc));
  ok('底栏不再有「↵」（data-act="newline" 已撤）', !/data-act="newline"/.test(jsSrc));
  ok('固定一行高（want = line + padT）', /var want = Math\.round\(line \+ padT\);/.test(jsSrc));
  ok('「半屏写」是最小号 cx-mini', /class="cb cx-tool cx-expand cx-mini" type="button" data-act="expand"/.test(jsSrc));
  ok('「半屏写」排在表情包等功能钮之前（其左边）',
    /<\/textarea>' \+[\s\S]{0,320}data-act="expand"[\s\S]{0,320}right: navRightHead/.test(jsSrc));
  ok('面板底排有表情／图片／换行三枚', /data-bp="stk"/.test(jsSrc) && /data-bp="pic"/.test(jsSrc) && /data-bp="nl"/.test(jsSrc));
  ok('换行钮带「换行」两个字（重新设计）', /data-bp="nl"[\s\S]{0,80}<span>换行<\/span>/.test(jsSrc));
  ok('面板表情：让开纸卡去开表情面板（bigPadStickers）', /function bigPadStickers\(\)/.test(jsSrc));
  ok('面板图片：走 sendImage（同一条插入流程）', /what === 'pic'\) \{ bigPadToComposer\(\); sendImage\(\); \}/.test(jsSrc));
  ok('「已插入 N 张」计数', /已插入 ' \+ k \+ ' 张/.test(jsSrc));
  /* app.js 2026-12-04 从 0.3.442 包里恢复过一次（局部变量名是压缩后的短名），
     这三条只认属性/字符串，别钉死形参名与助手函数名。 */
  ok('applyLook 落 data-enter-send（默认发送）', /setAttribute\(["']data-enter-send["'],\s*[A-Za-z_$][\w$]*\s*\?\s*["']1["']\s*:\s*["']0["']\)/.test(appSrc));
  /* 2026-12-04 量具老化（产品行为没动）：现码是 `(typeof E.enterSend === 'boolean')
     ? E.enterSend : true`——比旧判据多一层括号、且用严格等号。只放宽这两处，
     判的仍是「默认 true，不按输入方式/指针猜」。 */
  ok('applyLook 默认＝发送（不是按指针猜）', /(?:\(\s*)?typeof [A-Za-z_$][\w$]*\.enterSend\s*===?\s*["']boolean["']\s*\)?\s*\?\s*[A-Za-z_$][\w$]*\.enterSend\s*:\s*true/.test(appSrc));
  ok('美化页有「回车键」格', /["']enterSend["']\s*,\s*["']ext["']\s*,\s*["']回车键["']/.test(appSrc));

  const at = cssSrc.indexOf('v288 · 聊天输入');
  ok('CSS 有 v288 段', at >= 0);
  const tail = at >= 0 ? cssSrc.slice(at, at + 2600) : '';
  ok('发送键贴底（bottom:6px）', /\.cx \.composer-row \.send\{top:auto;bottom:6px\}/.test(tail));
  ok('工具钮空态隐藏（.cx-tool + :not(.has-text)）',
    /\.cx \.composer-row:not\(\.has-text\) \.cx-tool\{display:none\}/.test(tail));
  const at2 = cssSrc.indexOf('v291 · 独立的半屏写作面板');
  ok('CSS 有 v291 半屏面板段', at2 >= 0);
  const tail2 = at2 >= 0 ? cssSrc.slice(at2, at2 + 3200) : '';
  ok('面板高 54%', /\.cx-bigpad\{[\s\S]*?height:54%/.test(tail2));
  ok('面板底排三枚胶囊（.cx-bigpad-tool）', /\.cx-bigpad-tool\{/.test(tail2));
  const at3 = cssSrc.indexOf('v298 · 「半屏写」');
  ok('CSS 有 v298（cx-mini 24px）', at3 >= 0 && /\.cx \.composer-row \.cx-mini\{width:24px;height:24px/.test(cssSrc.slice(at3, at3 + 1200)));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,873', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    /* 只挑真正的网页标签：机器上可能装了一只常驻扩展，/json/list 第一条
       往往是它的 chrome-extension://…/audio.html，导航会被拒、页面永远停在扩展页。 */
    const pages = (list || []).filter(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    const page = pages.find(t => (t.url || '').indexOf('127.0.0.1') >= 0) || pages.find(t => /^about:blank/.test(t.url || '')) || pages[0];
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 2.75, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/chuanxun' });
    await sleep(3400);
    await ev(`(function(){
      try{XZ.splash.hide();}catch(e){}
      var b=document.getElementById('boot'); if(b)b.classList.add('boot--out');
      try{XZ.confirmClose&&XZ.confirmClose();}catch(e){}
      document.querySelectorAll('.hello').forEach(function(h){h.remove();});
      return 1;})()`);
    await sleep(600);

    const inp = `document.querySelector('#cxInput')`;
    const row = `document.querySelector('.composer-row')`;
    const snd = `document.querySelector('#cxSend')`;
    const exBtn = `document.querySelector('.composer-row [data-act="expand"]')`;
    const pad = `document.querySelector('#cxBigPad')`;
    const padIn = `document.querySelector('#cxBigInput')`;
    const NL = String.fromCharCode(10);

    /* ---------- B. 默认＝发送 ---------- */
    console.log('\n[B] 手机默认：回车＝发送');
    ok('默认属性 data-enter-send=1', (await ev(`document.documentElement.getAttribute('data-enter-send')`)) === '1');
    ok('输入法回车键是「发送」', (await ev(`${inp}.getAttribute('enterkeyhint')`)) === 'send');
    await ev(`(function(){var i=${inp}; i.focus(); i.value='回车寄出'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    const m0 = await ev(`XZ.chat().msgs.length`);
    const prevented = await ev(`(function(){var i=${inp};
      var e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}); i.dispatchEvent(e); return e.defaultPrevented;})()`);
    ok('回车被拦（发送档）', prevented === true, String(prevented));
    ok('回车把这一句寄出去', (await ev(`XZ.chat().msgs.length`)) === m0 + 1, m0 + '→' + (await ev(`XZ.chat().msgs.length`)));
    const shift = await ev(`(function(){var i=${inp}; i.value='甲';
      var e=new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true}); i.dispatchEvent(e); return e.defaultPrevented;})()`);
    ok('Shift+回车不寄（仍旧能换行）', shift === false, String(shift));

    /* ---------- C. 底栏：没有「↵」，只有「半屏写」 ---------- */
    console.log('\n[C] 底栏两枚工具钮');
    ok('底栏没有「↵」那枚', (await ev(`!!document.querySelector('.composer-row [data-act="newline"]')`)) === false);
    await ev(`(function(){var i=${inp}; i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(300);
    ok('空态「半屏写」藏起来', (await ev(`getComputedStyle(${exBtn}).display`)) === 'none');
    await ev(`(function(){var i=${inp}; i.value='宝宝'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(300);
    const shown = await ev(`(function(){var b=${exBtn}; var cs=getComputedStyle(b); var r=b.getBoundingClientRect();
      return {d:cs.display, w:+r.width.toFixed(1), h:+r.height.toFixed(1)};})()`);
    ok('有字时「半屏写」露出且是最小号（24×24）', shown.d === 'grid' && Math.abs(shown.w - 24) <= 1 && Math.abs(shown.h - 24) <= 1,
      JSON.stringify(shown));

    /* ---------- D. 长文固定一行 ---------- */
    console.log('\n[D] 长文案：固定一行、框内滚');
    await ev(`(function(){var i=${inp}; i.focus(); i.value=${JSON.stringify(TXT)};
      i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(400);
    const geo = await ev(`(function(){var i=${inp}; var cs=getComputedStyle(i); return {h:i.clientHeight, sh:i.scrollHeight, ov:cs.overflowY};})()`);
    ok('长文也只占一行（28px）', Math.abs(geo.h - 28) <= 1, String(geo.h));
    ok('长文在框里滚（scrollHeight > clientHeight）', geo.sh > geo.h + 1, geo.sh + '/' + geo.h);
    ok('框可上下滑（overflow-y:auto）', geo.ov === 'auto', geo.ov);
    await ev(`(function(){var i=${inp}; i.value='宝宝吧' + String.fromCharCode(10).repeat(4);
      i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(250);
    const tailGeo = await ev(`(function(){var i=${inp}; return {h:i.clientHeight, v:i.value.length};})()`);
    ok('尾随空行也不撑高（仍 28px、空行还在）', Math.abs(tailGeo.h - 28) <= 1 && tailGeo.v === 7, JSON.stringify(tailGeo));

    /* ---------- E. 独立半屏 ---------- */
    console.log('\n[E] 独立半屏写作面板');
    /* 先给「我的」表情库塞两张文字表情（新档是空的；真机上用户自己有卡） */
    await ev(`(function(){
      if (XZ.myStkAddGroup && XZ.myStkAddCards) {
        var g = XZ.myStkAddGroup('表情包','量具测试');
        if (g) XZ.myStkAddCards(g.id, ['🙂','🐱']);
      }
      if (XZ.stkTextModeSet) XZ.stkTextModeSet('fill');
      return 1;})()`);
    await ev(`(function(){var i=${inp}; i.focus(); i.value='面板里写'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(200);
    ok('打开前面板是 hidden', (await ev(`${pad}.hidden`)) === true);
    await ev(`(function(){${exBtn}.click(); return 1;})()`);
    await sleep(500);
    const pgeo = await ev(`(function(){var p=${pad}, t=${padIn};
      var cx=document.querySelector('.view.cx');
      var pr=p.getBoundingClientRect(), cr=cx.getBoundingClientRect();
      return {hidden:p.hidden, h:+pr.height.toFixed(1), bottom:+pr.bottom.toFixed(1), cxBottom:+cr.bottom.toFixed(1),
        cxH:cx.clientHeight, val:t.value, focused:(document.activeElement===t),
        tools:[].map.call(p.querySelectorAll('[data-bp]'), function(b){return b.getAttribute('data-bp');})};})()`);
    ok('点「半屏写」→ 面板露出', pgeo.hidden === false);
    ok('面板高 ≈54%×聊天区（夹在 220~560）',
      Math.abs(pgeo.h - Math.min(560, Math.max(220, Math.round(pgeo.cxH * 0.54)))) <= 2,
      'h=' + pgeo.h + ' cxH=' + pgeo.cxH);
    ok('面板贴底（底边与聊天区底边一致）', Math.abs(pgeo.bottom - pgeo.cxBottom) <= 1, pgeo.bottom + ' / ' + pgeo.cxBottom);
    ok('焦点在面板 textarea 里', pgeo.focused === true);
    ok('面板里带着底栏那句', pgeo.val === '面板里写', pgeo.val);
    ok('底排有 表情/图片/换行/发送 四枚',
      ['stk', 'pic', 'nl', 'send'].every(function(k) { return pgeo.tools.indexOf(k) >= 0; }), JSON.stringify(pgeo.tools));
    ok('换行钮写着「换行」两个字', /换行/.test(await ev(`${pad}.querySelector('[data-bp="nl"]').textContent`)));

    /* 面板 ↔ 底栏同步 */
    await send('Input.insertText', { text: '，再补一句' });
    await sleep(300);
    const sync1 = await ev(`(function(){return {p:${padIn}.value, c:${inp}.value};})()`);
    ok('面板里敲的字同步回底栏', sync1.p === sync1.c && sync1.p.indexOf('再补一句') >= 0, JSON.stringify(sync1));

    /* 面板「换行」加行 */
    await ev(`(function(){${pad}.querySelector('[data-bp="nl"]').click(); return 1;})()`);
    await sleep(250);
    const nl2 = await ev(`(function(){return {p:${padIn}.value, c:${inp}.value};})()`);
    ok('面板「换行」加了一行且同步回底栏', nl2.p.indexOf(NL) >= 0 && nl2.p === nl2.c, JSON.stringify(nl2.p));

    /* 面板「表情」：表情包**搬进纸卡里**（不收起纸卡），挑一张能插进去 */
    await ev(`(function(){${pad}.querySelector('[data-bp="stk"]').click(); return 1;})()`);
    await sleep(600);
    const stk = await ev(`(function(){
      var host=document.querySelector('#cxBigStk'), p=document.querySelector('#stkPanel');
      return {padHidden:${pad}.hidden, hostHidden:host.hidden, inside:(p.closest('#cxBigStk')===host), stkOpen:!p.hidden,
        h:+host.getBoundingClientRect().height.toFixed(1)};})()`);
    ok('点「表情」→ 纸卡不收起，表情包开在纸卡里（#cxBigStkBody）',
      stk.padHidden === false && stk.hostHidden === false && stk.inside === true && stk.stkOpen === true,
      JSON.stringify(stk));
    ok('纸卡里的表情区有高度（≥120）', stk.h >= 120, String(stk.h));
    const picked = await ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var b=p.querySelector('.stk[data-pic]') || p.querySelector('.stk[data-t]');
      if(!b) return 'none';
      b.click();
      return 'ok';})()`);
    await sleep(400);
    const afterPick = await ev(`(function(){
      var n=document.querySelector('#cxBigPicked');
      return {n: n ? (n.hidden ? '' : n.textContent) : '', val:${padIn}.value, cv:${inp}.value};})()`);
    /* 文字表情走「填入」档：落进纸卡那只框并同步回底栏；图片表情走附件条，底排出现「已插入」 */
    ok('在纸卡里点一张能落进来（文字进框／图片进附件条）',
      picked === 'ok' && (afterPick.val.indexOf('🙂') >= 0 || /已插入/.test(afterPick.n)),
      JSON.stringify({ picked: picked, after: afterPick }));
    ok('文字表情同步回底栏', afterPick.val.indexOf('🙂') < 0 || afterPick.cv.indexOf('🙂') >= 0, JSON.stringify(afterPick));
    await ev(`(function(){document.querySelector('#cxBigStk [data-bp="stk-close"]').click(); return 1;})()`);
    await sleep(400);
    const back = await ev(`(function(){
      var host=document.querySelector('#cxBigStk'), p=document.querySelector('#stkPanel');
      return {padHidden:${pad}.hidden, hostHidden:host.hidden, inside:(p.parentNode&&p.parentNode.id==='cxBigStkBody'), stkHidden:p.hidden, val:${padIn}.value};})()`);
    ok('点「收起」→ 表情包搬回底栏、纸卡仍在',
      back.padHidden === false && back.hostHidden === true && back.inside === false && back.stkHidden === true &&
      back.val.indexOf('再补一句') >= 0, JSON.stringify(back));

    /* 面板「图片」：真去点选图 input（打桩计数，不弹系统框） */
    const picCalls = await ev(`(function(){
      var n=0, old=HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click=function(){ n++; };
      var b=${pad}.querySelector('[data-bp="pic"]'); b.click();
      HTMLInputElement.prototype.click=old;
      return n;})()`);
    ok('点「图片」会去点选图 input（插入图片的同一入口）', picCalls >= 1, String(picCalls));

    /* 面板「发送」 */
    await sleep(300);
    const beforeSend = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){${pad}.querySelector('[data-bp="send"]').click(); return 1;})()`);
    await sleep(500);
    const afterSend = await ev(`XZ.chat().msgs.length`);
    const lastText = await ev(`(function(){var a=XZ.chat().msgs; for(var i=a.length-1;i>=0;i--){if(a[i]&&a[i].from==='me')return a[i].text;} return '';})()`);
    ok('面板「发送」真寄出去一条', afterSend === beforeSend + 1, beforeSend + '→' + afterSend);
    ok('寄出的是面板里那段', lastText.indexOf('面板里写') === 0, JSON.stringify(lastText).slice(0, 40));
    ok('发完面板收起、底栏清空', (await ev(`${pad}.hidden`)) === true && (await ev(`${inp}.value`)) === '');

    /* ---------- F. 换行档 ---------- */
    console.log('\n[F] 设置：把回车键改成「换行」');
    await ev(`(function(){var cid=XZ.contactId(); XZ.lookSet(cid,'all','ext',{enterSend:false}); XZ.applyLook(cid); return 1;})()`);
    await sleep(300);
    ok('属性换成 data-enter-send=0', (await ev(`document.documentElement.getAttribute('data-enter-send')`)) === '0');
    ok('回车键提示变成 ↵', (await ev(`${inp}.getAttribute('enterkeyhint')`)) === 'enter');
    await ev(`(function(){var i=${inp}; i.focus(); i.value='换行也不寄'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    const m1 = await ev(`XZ.chat().msgs.length`);
    const prevented2 = await ev(`(function(){var i=${inp};
      var e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}); i.dispatchEvent(e); return e.defaultPrevented;})()`);
    await sleep(250);
    ok('换行档底栏回车不寄出', prevented2 === false && (await ev(`XZ.chat().msgs.length`)) === m1, 'prevented=' + prevented2);
    await ev(`(function(){${exBtn}.click(); return 1;})()`);
    await sleep(400);
    const m2 = await ev(`XZ.chat().msgs.length`);
    const pPrev = await ev(`(function(){var e=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}); ${padIn}.dispatchEvent(e); return e.defaultPrevented;})()`);
    await sleep(250);
    ok('换行档面板里回车也不寄出', pPrev === false && (await ev(`XZ.chat().msgs.length`)) === m2, 'prevented=' + pPrev);
    await ev(`(function(){${pad}.querySelector('[data-bp="close"]').click(); return 1;})()`);
    await sleep(250);

    /* ---------- G. 换行档 + 隐藏发送键 ---------- */
    console.log('\n[G] 换行档 + 「发送键·隐藏」');
    await ev(`(function(){
      var cid=XZ.contactId();
      XZ.lookSet(cid,'all','ext',{enterSend:false, sendHide:true});
      XZ.applyLook(cid);
      var i=${inp}; i.value='换行档也要有钮'; i.dispatchEvent(new Event('input',{bubbles:true}));
      return 1;})()`);
    await sleep(300);
    const hideGeo = await ev(`(function(){var s=${snd}; var cs=getComputedStyle(s);
      return {disp:cs.display, vis:cs.visibility, pe:cs.pointerEvents};})()`);
    ok('隐藏发送键时换行档仍画出来（display:grid）', hideGeo.disp === 'grid', hideGeo.disp);
    ok('且可点', hideGeo.vis === 'visible' && hideGeo.pe !== 'none', hideGeo.vis + '/' + hideGeo.pe);

    /* ---------- H. 空态与零异常 ---------- */
    console.log('\n[H] 空态与零异常');
    await ev(`(function(){var i=${inp}; i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(300);
    ok('空态「半屏写」藏起来', (await ev(`getComputedStyle(${exBtn}).display`)) === 'none');
    ok('空态圆角回 999px', (await ev(`getComputedStyle(${row}).borderRadius`)) === '999px');
    ok('空态发送键藏起来', (await ev(`getComputedStyle(${snd}).visibility`)) === 'hidden');
    ok('全程无 JS 异常', errs.length === 0, errs.slice(0, 2).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    console.error('\n  FAIL  量具自己抛错：' + (e && e.stack ? e.stack.split('\n')[0] : e));
    fail++;
  } finally {
    killAll();
    watchdog.unref();
  }
  process.exit(fail ? 1 : 0);
})();