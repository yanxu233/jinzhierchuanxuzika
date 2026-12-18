/* ===========================================================
   _smoke_cx_ce.cjs — 聊天输入 contenteditable 化（Android · 2026-12-03 第七轮）
   ------------------------------------------------------------
   用户：「输入栏里还是无法粘贴消息，并且文字强制显示在最末，无法自由输入」
   「帮我参考言字卡的输入栏输入文字修复」。
   Android 上 #cxInput / #cxBigInput 由 js/input-ce.js 换成 .ce-box
   （contenteditable div），原 textarea 退成 1px 幽灵；value / 选区三件 /
   focus 全部代理到框上。编辑与光标交给内核，core.js 的 keepCaret /
   fixAppend 一族对它不进场。

   守这些事（桌面用 ?ceon=1 强制开转换；另有一段真 Android UA 自动转换）：
     A. 反向对照：不带 ceon 时仍是原生 TEXTAREA、没有 .ce-box；
     B. 转换在场：幽灵 ≤1px、可见框 contenteditable / 一行高 / 无横向溢出；
     C. 中间插字真落在光标处（CDP insertText），光标停在插入字之后；
     D. pasteInto / paste 事件：纯文本、换行原样、插在光标处；
     E. 长按可见框弹站内「粘 贴」并真落字；
     F. beforeinput 换行落成 
；keepCaret 不抢回选区；
     G. 发送键亮起 / 发送清空（代理写回）；半屏写作框同族同验。
   跑法：node tools/_smoke_cx_ce.cjs（自起 8975 静态服务 + 无头 Chrome）
   =========================================================== */
/* 探针：聊天输入 contenteditable 化（2026-12-03 第七轮）
   真 CDP，430×920，?ceon=1 强制在桌面开转换（真机 Android 自动开）。
   量：转换在场/幽灵不占位/中间插字/粘贴插在光标处/长按菜单/半屏框/发送清空，
   以及反向对照（不带 ceon 时仍是原生 textarea，一个 .ce-box 都没有）。 */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8975;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cxce-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pages = (list || []).filter(t => t.type === 'page' && String(t.url || '').indexOf('chrome-extension://') !== 0);
    const page = pages[pages.length - 1] || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 300));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    /* 23 点后的「夜里免打扰」确认框 / 「找到更早的自动备份」都会压住路由：
       反复按取消钮（点击才会真正落层栈），再清节点。 */
    const clearOverlays = () => ev(`(function(){
      document.querySelectorAll('.hello,.flakes').forEach(function(n){n.remove()});
      var n=0;
      for(var i=0;i<6;i++){
        var c=document.querySelector('.confirm');
        if(!c) break;
        var no=c.querySelector('[data-r="0"]');
        if(no){ no.click(); n++; } else { c.remove(); }
      }
      document.querySelectorAll('.confirm').forEach(function(x){x.remove()});
      return n; })()`);
    const boot = async (q) => {
      const qs = (q ? q + '&' : '?') + '_t=' + Date.now();
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html' + qs + '#/home' });
      await sleep(1900);
      await ev(`(function(){
        try{ XZ.splash.hide(); }catch(e){}
        var b=document.getElementById('boot'); if(b) b.classList.add('boot--out');
        return 1; })()`);
      await sleep(500);
      await clearOverlays(); await sleep(250); await clearOverlays();
      await sleep(200);
    };
    const goChat = async () => {
      await ev(`try{XZ.go('chuanxun');}catch(e){}`);
      await sleep(900);
      if (!(await ev(`!!document.querySelector('.view.cx')`))) {
        /* 又冒出来的确认框（数据是异步读的，第一轮可能还没弹）：关掉重试一次。 */
        await clearOverlays(); await sleep(250);
        await ev(`try{XZ.go('chuanxun');}catch(e){}`);
        await sleep(900);
      }
    };

    /* ---------- 反向对照：不带 ceon，桌面仍是原生 textarea ---------- */
    console.log('\n[A] 反向对照（没开 ceon）');
    await boot('');
    await goChat();
    const rev = await ev(`(function(){
      var i=document.querySelector('#cxInput');
      return { tag:i&&i.tagName, box:document.querySelectorAll('.ce-box').length,
               ce:(XZ.ceBoxOf&&XZ.ceBoxOf(i))?1:0 };
    })()`);
    ok('桌面默认不转换：仍是 TEXTAREA', rev && rev.tag === 'TEXTAREA', JSON.stringify(rev));
    ok('没有 .ce-box 节点', rev && rev.box === 0);

    /* ---------- 开 ceon：转换在场 ---------- */
    console.log('\n[B] 转换在场（?ceon=1）');
    await boot('?ceon=1');
    await goChat();
    const conv = await ev(`(function(){
      var i=document.querySelector('#cxInput');
      var box=XZ.ceBoxOf(i);
      if(!box) return {none:1};
      var rb=box.getBoundingClientRect(), ri=i.getBoundingClientRect();
      var row=document.querySelector('.composer-row');
      return { ghostTag:i.tagName, ghostW:ri.width, ghostH:ri.height,
               boxCls:box.className, boxW:Math.round(rb.width), boxH:Math.round(rb.height),
               vis:box.isContentEditable, rowOverflow:(row.scrollWidth-row.clientWidth),
               pageOverflow:(document.documentElement.scrollWidth-document.documentElement.clientWidth) };
    })()`);
    ok('幽灵仍是 #cxInput 的 textarea', conv && conv.ghostTag === 'TEXTAREA', JSON.stringify(conv));
    ok('幽灵不占位（≤1px）', conv && conv.ghostW <= 1.5 && conv.ghostH <= 1.5);
    ok('可见框是 contenteditable .cx-ce-input', conv && conv.vis === true && /cx-ce-input/.test(conv.boxCls || ''));
    ok('可见框有真实宽度与一行高', conv && conv.boxW > 120 && conv.boxH >= 20 && conv.boxH <= 34);
    ok('底栏没有横向溢出', conv && conv.rowOverflow <= 1, conv && ('row=' + conv.rowOverflow));
    ok('整页没有横向溢出', conv && conv.pageOverflow <= 1, conv && ('page=' + conv.pageOverflow));

    /* ---------- 中间插字（真 CDP insertText） ---------- */
    console.log('\n[C] 中间插字');
    await ev(`(function(){ var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf(i);
      b.value='一二三四五'; b.focus(); b.setSelectionRange(2,2); return 1; })()`);
    await sleep(80);
    const beforeCaret = await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));return b.selectionStart;})()`);
    await send('Input.insertText', { text: 'X' });
    await sleep(150);
    const mid = await ev(`(function(){var i=document.querySelector('#cxInput');var b=XZ.ceBoxOf(i);
      return {v:b.value, ghostV:i.value, s:b.selectionStart, sEnd:b.selectionEnd};})()`);
    ok('点中间后光标就在中间', beforeCaret === 2, 's=' + beforeCaret);
    ok('打的字落在光标处，没有被甩到末尾', mid && mid.v === '一二X三四五', mid && JSON.stringify(mid));
    ok('幽灵的 value 代理读到同一串', mid && mid.ghostV === '一二X三四五');
    ok('光标停在插入字之后', mid && mid.s === 3, mid && ('s=' + mid.s));

    /* ---------- 粘贴：XZ.pasteInto 插在光标处、换行原样 ---------- */
    console.log('\n[D] 粘贴到光标处');
    await ev(`(function(){ var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='前AB后'; b.focus(); b.setSelectionRange(2,2); return 1; })()`);
    await sleep(60);
    const P = '第一行\n第二行\n第三行';
    const pasted = await ev(`XZ.pasteInto(document.querySelector('#cxInput'), ${JSON.stringify(P)})`);
    await sleep(150);
    const pv = await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      return {v:b.value, s:b.selectionStart, len:b.value.length};})()`);
    ok('pasteInto 返回 true', pasted === true);
    ok('整段插在光标处（不是句末）', pv && pv.v === '前A' + P + 'B后', pv && JSON.stringify(pv.v));
    ok('换行原样保留（两个 \\n）', pv && (pv.v.match(/\n/g) || []).length === 2);
    ok('光标停在插入段之后', pv && pv.s === 2 + P.length, pv && ('s=' + pv.s + ' len=' + pv.len));

    /* ---------- paste 事件：纯文本、插在光标处 ---------- */
    console.log('\n[E] paste 事件');
    await ev(`(function(){ var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='左右'; b.focus(); b.setSelectionRange(1,1); return 1; })()`);
    await sleep(60);
    await ev(`(function(){ var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      var dt=new DataTransfer(); dt.setData('text/plain','甲\\n乙');
      var e=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt});
      b.dispatchEvent(e);
      return {prevented:e.defaultPrevented}; })()`);
    await sleep(150);
    const pe = await ev(`XZ.ceBoxOf(document.querySelector('#cxInput')).value`);
    ok('paste 事件落成纯文本并保留换行', pe === '左甲\n乙右', JSON.stringify(pe));

    /* ---------- 长按菜单（站内「粘 贴」） ---------- */
    console.log('\n[F] 长按「粘 贴」');
    await ev(`(function(){ window.__clip='贴进来的字\\n第二行'; XZ.clipboardText=function(){return Promise.resolve(window.__clip);};
      var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='前后'; b.focus(); b.setSelectionRange(1,1);
      var r=b.getBoundingClientRect();
      b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:9,
        pointerType:'touch',isPrimary:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
      return 1; })()`);
    await sleep(750);
    const menu = await ev(`(function(){var m=document.querySelector('.xz-paste-menu');
      return m?{n:m.children.length,tx:m.textContent}:null;})()`);
    ok('长按可见框弹出站内菜单', menu && menu.n === 1 && /粘\s*贴/.test(menu.tx || ''), JSON.stringify(menu));
    await ev(`(function(){var b=document.querySelector('#cxInput');
      if(b) b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:9,pointerType:'touch',isPrimary:true}));
      var btn=document.querySelector('.xz-paste-menu button'); if(btn) btn.click(); return 1; })()`);
    await sleep(350);
    const fv = await ev(`XZ.ceBoxOf(document.querySelector('#cxInput')).value`);
    ok('点「粘 贴」落在光标处、换行保留', fv === '前贴进来的字\n第二行后', JSON.stringify(fv));

    /* ---------- beforeinput 换行落成 \n（换行档；发送档归「发送」） ---------- */
    console.log('\n[G] 换行');
    await ev(`(function(){ document.documentElement.setAttribute('data-enter-send','0');
      var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='甲'; b.focus(); b.setSelectionRange(1,1);
      var e=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertParagraph'});
      b.dispatchEvent(e);
      return {prev:e.defaultPrevented}; })()`);
    await sleep(120);
    const nl = await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      return {v:b.value, s:b.selectionStart};})()`);
    ok('beforeinput 换行被接管并落成 \\n', nl && nl.v === '甲\n', JSON.stringify(nl));
    ok('换行后光标在末尾', nl && nl.s === 2);
    await ev(`document.documentElement.setAttribute('data-enter-send','1')`);

    /* ---------- keepCaret 不碰 ce-box 的选区 ---------- */
    console.log('\n[H] keepCaret 让路');
    const kc = await ev(`(function(){ var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='AAAAA'; b.focus(); b.setSelectionRange(2,2);
      XZ.keepCaret(b, function(){}, false);
      b.setSelectionRange(4,4);
      return new Promise(function(res){ setTimeout(function(){ res(b.selectionStart); }, 200); }); })()`);
    ok('keepCaret 不再把人摆的光标按回去', kc === 4, 's=' + kc);

    /* ---------- 发送清空 + 状态 ---------- */
    console.log('\n[I] 发送');
    await ev(`(function(){ var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='要发的一句'; b.dispatchEvent(new Event('input',{bubbles:true})); return 1; })()`);
    await sleep(120);
    const on = await ev(`document.querySelector('.composer-row').classList.contains('has-text')`);
    ok('有字时发送键亮起（input 事件走通）', on === true);
    await ev(`document.querySelector('#cxSend').click()`);
    await sleep(300);
    const sent = await ev(`(function(){var i=document.querySelector('#cxInput');
      return {v:i.value, empty:document.querySelector('.composer-row').classList.contains('has-text')};})()`);
    ok('发送后输入框清空（代理写回框里）', sent && sent.v === '' && sent.empty === false, JSON.stringify(sent));

    /* ---------- 半屏写作框 ---------- */
    console.log('\n[J] 半屏写作');
    await ev(`(function(){ var b=XZ.ceBoxOf(document.querySelector('#cxInput')); b.value='底栏的字'; return 1; })()`);
    await ev(`document.querySelector('[data-act="expand"]').click()`);
    await sleep(300);
    const big = await ev(`(function(){ var i=document.querySelector('#cxBigInput'); var b=XZ.ceBoxOf(i);
      if(!b) return {none:1};
      b.focus(); b.setSelectionRange(1,1);
      return {v:b.value, vis:b.isContentEditable, h:Math.round(b.getBoundingClientRect().height)}; })()`);
    ok('半屏框也转成 contenteditable', big && big.vis === true && big.v === '底栏的字', JSON.stringify(big));
    await send('Input.insertText', { text: 'Y' });
    await sleep(150);
    const bigv = await ev(`XZ.ceBoxOf(document.querySelector('#cxBigInput')).value`);
    ok('半屏框里中间插字也落在光标处', bigv === '底Y栏的字', JSON.stringify(bigv));

    /* ---------- 真 Android UA：不带 ceon 也自动转 ---------- */
    console.log('\n[K] Android UA 自动转换');
    await send('Emulation.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
    });
    await boot('');
    await goChat();
    const andr = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf?XZ.ceBoxOf(i):null;
      return {on:!!XZ.ceOn, tag:i&&i.tagName, box:!!b, cls:b?b.className:''};
    })()`);
    ok('Android UA 下自动开转换（不需要 ceon）', andr && andr.on === true && andr.box === true, JSON.stringify(andr));
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='甲乙丙';b.focus();b.setSelectionRange(1,1);return 1;})()`);
    await sleep(80);
    await send('Input.insertText', { text: 'Z' });
    await sleep(150);
    const av = await ev(`XZ.ceBoxOf(document.querySelector('#cxInput')).value`);
    ok('Android UA 下中间插字仍落光标处', av === '甲Z乙丙', JSON.stringify(av));

    /* ---------- 真 iPhone UA：也自动转（2026-12-04：收掉 AutoFill 白条） ----------
       iOS 键盘上方那条白条（钥匙／银行卡／定位＋✓）只挂表单控件，autocomplete=off
       压不住；contenteditable 不是表单控件，那条不会跟上来。 */
    console.log("\n[M] iPhone UA 自动转换（收 AutoFill 白条）");
    const ceSrc = fs.readFileSync(path.join(ROOT, 'js/input-ce.js'), 'utf8');
    const mvCss = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    ok('源码：iOS 也进转换（iPhone/iPad ＋ 桌面版 iPadOS）',
      /var IOS = \/iPhone\|iPad\|iPod\//.test(ceSrc) && /Macintosh/i.test(ceSrc));
    ok('源码：?ceoff=1 可退回原生框', /\[\?&\]ceoff=1/.test(ceSrc));
    ok('源码：iOS 上 .ce-box 字号抬到 16px（避免聚焦放大整页）',
      /@supports \(-webkit-touch-callout:none\)\{[\s\S]{0,400}font-size:max\(16px/.test(mvCss));
    await send('Emulation.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1 EdgiOS/26.6'
    });
    await boot('');
    await goChat();
    const ios = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf?XZ.ceBoxOf(i):null;
      return {on:!!XZ.ceOn, tag:i&&i.tagName, box:!!b, cls:b?b.className:'',
              ghost: i?i.classList.contains('ce-ghost'):false};
    })()`);
    ok('iPhone UA 下自动开转换（不需要 ceon）', ios && ios.on === true && ios.box === true, JSON.stringify(ios));
    ok('幽灵退成 1px、可见框是 .ce-box', ios && ios.ghost === true && /cx-ce-input/.test(ios.cls || ''), JSON.stringify(ios));
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='甲乙丙';b.focus();b.setSelectionRange(1,1);return 1;})()`);
    await sleep(80);
    await send('Input.insertText', { text: 'Z' });
    await sleep(150);
    const iv = await ev(`XZ.ceBoxOf(document.querySelector('#cxInput')).value`);
    ok('iPhone UA 下中间插字仍落光标处', iv === '甲Z乙丙', JSON.stringify(iv));

    /* ---------- iPhone：有字之后发送键与回车（2026-12-04 用户：苹果机没有发送键、回车不发） ---------- */
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='';b.focus();return 1;})()`);
    await sleep(80);
    await send('Input.insertText', { text: '你好' });
    await sleep(220);
    const iosSend = await ev(`(function(){
      var row=document.querySelector('.composer-row');
      var send=document.querySelector('#cxSend');
      var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      var r=send.getBoundingClientRect();
      return {attr:document.documentElement.getAttribute('data-enter-send'),
        hide:document.documentElement.getAttribute('data-send-hide'),
        has:row.classList.contains('has-text'), val:b.value,
        vis:getComputedStyle(send).visibility, disp:getComputedStyle(send).display,
        r:r.right, w:r.width, iw:window.innerWidth,
        rowOverflow:row.scrollWidth-row.clientWidth, active:document.activeElement===b};
    })()`);
    ok('iPhone 输入后有字：发送键可见且输入框持焦',
      !!(iosSend && iosSend.has && iosSend.vis === 'visible' && iosSend.disp !== 'none' && iosSend.w > 0 && iosSend.active), JSON.stringify(iosSend));
    ok('iPhone 发送键在屏内、底栏不横溢',
      !!(iosSend && iosSend.r <= iosSend.iw + 1 && iosSend.rowOverflow <= 1), JSON.stringify(iosSend));
    ok('iPhone 回车档默认＝发送', !!(iosSend && iosSend.attr === '1'), JSON.stringify(iosSend));
    const iosN0 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await sleep(350);
    const iosN1 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    ok('iPhone 回车真寄出去', iosN1 > iosN0, 'n0=' + iosN0 + ' n1=' + iosN1);

    /* 只改 DOM、不派 input（Safari/幽灵持焦的某些路径）：发送键也得出来 */
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='';b.textContent='旁路有字';return 1;})()`);
    await sleep(120);
    const mo = await ev(`(function(){var row=document.querySelector('.composer-row');var s=document.querySelector('#cxSend');return {has:row.classList.contains('has-text'),vis:getComputedStyle(s).visibility,val:XZ.ceBoxOf(document.querySelector('#cxInput')).value};})()`);
    ok('只改 DOM 不派 input，发送键也出来', !!(mo && mo.has && mo.vis === 'visible'), JSON.stringify(mo));

    /* 属性缺失（冷启动/旧壳）时，回车仍按默认＝发送 */
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='';document.documentElement.removeAttribute('data-enter-send');b.value='缺属性也发';b.focus();return 1;})()`);
    await sleep(80);
    const missN0 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await sleep(300);
    const missN1 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    ok('data-enter-send 缺失时回车仍发送（默认发送）', missN1 > missN0, 'n0=' + missN0 + ' n1=' + missN1);
    await ev(`document.documentElement.setAttribute('data-enter-send','1')`);

    /* 幽灵持焦：keydown 直接派给 1px 幽灵，也应寄出（先把字捞回可见框） */
    await ev(`(function(){
      var b=XZ.ceBoxOf(document.querySelector('#cxInput')); b.value='幽灵也发';
      var g=document.querySelector('#cxInput');
      g.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      return 1;
    })()`);
    await sleep(120);
    const ghostSent = await ev(`(function(){var ms=XZ.chat(XZ.contactId()).msgs;var m=ms[ms.length-1];return m && m.from==='me' ? m.text : '';})()`);
    ok('幽灵持焦时回车也寄出', ghostSent === '幽灵也发', JSON.stringify(ghostSent));

    /* 只派 beforeinput(insertParagraph) 的内核（Safari 某些版本）：也要寄出 */
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='';b.value='只派beforeinput';b.focus();document.documentElement.setAttribute('data-enter-send','1');return 1;})()`);
    const beN0 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertParagraph'}));return 1;})()`);
    await sleep(150);
    const beN1 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    ok('只派 beforeinput(insertParagraph) 也能寄出', beN1 > beN0, 'n0=' + beN0 + ' n1=' + beN1);
    /* Shift+回车＝insertLineBreak：仍是换行，不寄出 */
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='换行';b.focus();return 1;})()`);
    const nlN0 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    const nlV = await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertLineBreak'}));return b.value;})()`);
    await sleep(80);
    const nlN1 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    ok('insertLineBreak 仍是换行、不寄出', !!(nlV && nlV.indexOf('\n') >= 0 && nlN1 === nlN0), JSON.stringify({v:nlV, n0:nlN0, n1:nlN1}));

    /* ---------- 转换前已有的草稿不许丢（2026-12-03 审计） ----------
       旧码转换末尾写 `inp.value = ''` 想清空幽灵，但 value 代理已装好，
       那一句会走 setter 反过来把可见框清空：带初始值的框一转就整段没了。
       这里直接造一只带值的 textarea 转一次，验两边读到同一段字。 */
    console.log('\n[L] 转换前已有草稿不丢');
    const pre = await ev(`(function(){
      var ta=document.createElement('textarea');
      ta.value='草稿ABC\\n第二行';
      ta.style.cssText='position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      var box=XZ.ceify(ta,'cx-ce-test');
      var out={box:!!box, ghost:ta.value, vis:box?box.value:null, txt:box?box.textContent:null};
      try{ box.parentNode.removeChild(box); }catch(e){}
      try{ ta.parentNode.removeChild(ta); }catch(e){}
      return out;
    })()`);
    ok('转换后可见框里还是原来那段草稿', pre && pre.vis === '草稿ABC\n第二行', pre && JSON.stringify(pre.vis));
    ok('幽灵的 value 代理读到同一串', pre && pre.ghost === pre.vis, pre && JSON.stringify(pre.ghost));

    /* ---------- 离开聊天页再回来：视图重挂，转换跟着重来 ---------- */
    console.log('\n[L] 换页回来');
    await ev(`try{XZ.go('settings');}catch(e){}`);
    await sleep(900);
    await goChat();
    const back = await ev(`(function(){
      var i=document.querySelector('#cxInput'); var b=XZ.ceBoxOf?XZ.ceBoxOf(i):null;
      return {cx:!!document.querySelector('.view.cx'), box:!!b, empty:b?b.value==='':null,
              err:(document.querySelector('.view')||{}).textContent||''};
    })()`);
    ok('离开再回来聊天页仍能挂上（不是「这一页没打开」）', back && back.cx === true, JSON.stringify(back).slice(0, 160));
    ok('重挂后输入框仍是 contenteditable 且可用', back && back.box === true);
    await ev(`(function(){var b=XZ.ceBoxOf(document.querySelector('#cxInput'));b.value='回来看';b.focus();b.setSelectionRange(1,1);return 1;})()`);
    await send('Input.insertText', { text: 'W' });
    await sleep(150);
    ok('重挂后中间插字仍落光标处', (await ev(`XZ.ceBoxOf(document.querySelector('#cxInput')).value`)) === '回W来看');

    /* ---------- iPhone + ?ceoff=1：退回原生 textarea 时也要有发送键/回车 ---------- */
    console.log('\n[N] iPhone + ceoff（原生 textarea）');
    await boot('?ceoff=1');
    await goChat();
    const off = await ev(`(function(){var i=document.querySelector('#cxInput');return {box:document.querySelectorAll('.ce-box').length, tag:i&&i.tagName, attr:document.documentElement.getAttribute('data-enter-send')};})()`);
    ok('ceoff：回到原生 textarea', !!(off && off.box === 0 && off.tag === 'TEXTAREA'), JSON.stringify(off));
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='';i.focus();return 1;})()`);
    await send('Input.insertText', { text: '原生发送' });
    await sleep(180);
    const offSend = await ev(`(function(){var row=document.querySelector('.composer-row');var s=document.querySelector('#cxSend');var r=s.getBoundingClientRect();return {has:row.classList.contains('has-text'),vis:getComputedStyle(s).visibility,w:r.width,attr:document.documentElement.getAttribute('data-enter-send')};})()`);
    ok('原生框有字也有发送键', !!(offSend && offSend.has && offSend.vis === 'visible' && offSend.w > 0), JSON.stringify(offSend));
    const offN0 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await sleep(300);
    const offN1 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    ok('原生框回车也寄出', offN1 > offN0, 'n0=' + offN0 + ' n1=' + offN1);

    ok('全程零未捕获异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } finally {
    killAll();
    await sleep(200);
  }
  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
