/* ===========================================================
   _smoke_cx_paste.cjs — 聊天输入框的「粘贴」两条真路 ＋ 弹层那枚钮已撤场
   ------------------------------------------------------------
   来龙去脉：
   2026-12-02 用户（APK）：「输入栏还是无法粘贴有换行的长文字」——当时在「+」弹层
    补了一枚常驻的「粘贴文字」（data-act="paste"），走原生剪贴板直落、不走系统菜单。
   2026-12-03 用户：「帮我把底部栏圈起来的按钮删掉，粘贴功能是手机键盘自带的，
     不需要专门设计一个功能」——那枚钮撤场，它的绑定与浮窗白名单一起删。
   撤掉之后粘贴仍在两条真路上，这份量具就守这两条：
     · 手机上长按输入框＝系统自带粘贴条（原生行为，网页不用画）；
     · 系统那条起不来的 ROM（荣耀 X50 那一族）走 core.js 的**全站长按菜单**：
       可编辑区长按 ~520ms 弹一枚站内小菜单，主项「粘贴」走
       XZ.clipboardText + XZ.pasteInto 两条已验证的真路（换行原样保留）。

   守这些事（源码 8 项 + 运行期 14 项 + 零异常）：
     A. 源码：弹层里没有 data-act="paste"、也没有它的绑定／站内长按菜单在／
        长按菜单走 clipboardText + pasteInto／clipboardText 认得浮窗桥／
        FloatWebBridge 有 pasteText／浮窗那枚 paste 的白名单死规则已删／浮窗输入框多行；
     B. 运行期：出厂弹层六枚且没有粘贴钮／长按 #cxInput 真弹出站内菜单（且整块在视口里）／
        点它整段落进（换行原样、框长高、发送键亮、光标停在插入段之后、菜单收起）／
        插在中间不搬家／剪贴板为空说一句／读不到说一句／浮窗页那排只放行发图片；
     C. 零未捕获异常。
   跑法：node tools/_smoke_cx_paste.cjs（自起 8998 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8998;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cxpaste-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const LONG = ['第一行：这是一段比较长的聊天文字，用来模拟从别的应用复制过来的整段内容。',
  '第二行：中间有换行，也有标点，还有 emoji 🙂 和数字 1234567890。',
  '第三行：' + '再长一点，'.repeat(4), '第四行：结尾。'].join('\n');
const NL = (LONG.match(/\n/g) || []).length;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const cxSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const fwSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
  ok('弹层里那枚「粘贴文字」撤场了（反向：不许再加回来）',
    !/data-act="paste"/.test(cxSrc));
  ok('那枚钮的绑定也撤了', !/bindNavAct\('paste'/.test(cxSrc));
  ok('站内长按菜单在（.xz-paste-menu ＋「粘 贴」）',
    /xz-paste-menu/.test(coreSrc) && /textContent = '粘 贴'/.test(coreSrc));
  ok('长按菜单走 clipboardText + pasteInto',
    /XZ\.clipboardText\(\)[\s\S]{0,240}XZ\.pasteInto\(target, txt\)/.test(coreSrc));
  ok('clipboardText 认得浮窗桥 XZFloatNative.pasteText', /XZFloatNative[\s\S]{0,200}pasteText/.test(coreSrc));
  ok('FloatWebBridge 有 pasteText()', /class FloatWebBridge[\s\S]{0,3000}JavascriptInterface public String pasteText\(\)/.test(fwSrc));
  ok('浮窗那枚 paste 的白名单死规则也删了', !/\]\[data-act="paste"\]\{display:grid/.test(cssSrc));
  const fallback = fwSrc.slice(fwSrc.indexOf('input = new EditText(ctx);'), fwSrc.indexOf('input = new EditText(ctx);') + 1400);
  ok('简版浮窗输入框仍多行（不 setSingleLine(true)）', fallback.length > 300 &&
    !/input\.setSingleLine\(true\)/.test(fallback) && /TYPE_TEXT_FLAG_MULTI_LINE/.test(fallback));

  /* ---------- 起服务与浏览器 ---------- */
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
    /* 别连到 Chrome 自己的扩展页（audio.html 也是 type=page，随机排在前面＝假红「XZ is not defined」） */
    const __pages = (list || []).filter(t => t.type === 'page' && String(t.url || '').indexOf('chrome-extension://') !== 0);
    const page = __pages[__pages.length - 1] || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (ev2) => {
      const m = JSON.parse(ev2.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 200));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    const boot = async () => {
      await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
      await sleep(1900);
      await ev(`(function(){
        try{ XZ.splash.hide(); }catch(e){}
        var b=document.getElementById('boot'); if(b) b.classList.add('boot--out');
        document.querySelectorAll('.hello,.flakes').forEach(function(h){h.remove();});
        var c=document.querySelector('.confirm'); if(c) c.remove();
        try{ document.getAnimations().forEach(function(a){ if(a.finish) try{a.finish();}catch(e){} }); }catch(e){}
        return 1;
      })()`);
      await sleep(400);
    };
    await boot();

    /* ---------- B. 运行期 ---------- */
    console.log('\n[B] 运行期');
    await ev(`XZ.go('chuanxun')`);
    await sleep(900);

    /* stubs：不让量具真去读系统剪贴板 */
    await ev(`(function(){ window.__clip = ${JSON.stringify(LONG)};
      window.__clipMode = 'ok';
      XZ.clipboardText = function(){
        if (window.__clipMode === 'reject') return Promise.reject(new Error('这一台不让读剪贴板'));
        return Promise.resolve(window.__clip);
      }; return 1; })()`);

    await ev(`(function(){ document.querySelector('.composer-row [data-act="image"]').click(); return 1; })()`);
    await sleep(300);
    const pop = await ev(`(function(){
      var p=document.querySelector('#cxNavPop');
      return { open: !!p && !p.hidden, n: p ? p.children.length : 0,
               hasPaste: !!(p && p.querySelector('[data-act="paste"]')) };
    })()`);
    ok('出厂「+」弹层打开、共七枚（原六枚＋拍一张；语音转文字已撤）', pop && pop.open && pop.n === 7, JSON.stringify(pop));
    ok('那枚「粘贴文字」不在弹层里了', pop && pop.hasPaste === false);
    await ev(`(function(){ document.querySelector('#cxNavPop').hidden = true; return 1; })()`);

    /* ---- 长按 #cxInput 520ms：站内菜单真弹出来 ---- */
    const hold = async (sel, ms) => {
      const r = await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel)});
        if(!el) return null;
        var b=el.getBoundingClientRect();
        el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerId:7,
          pointerType:'touch',isPrimary:true,clientX:b.left+b.width/2,clientY:b.top+b.height/2}));
        return {x:b.left+b.width/2,y:b.top+b.height/2};
      })()`);
      await sleep(ms);
      /* 手指抬起（去掉按住态，别把计时器留成脏状态） */
      await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel)});
        if(el) el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,pointerId:7,
          pointerType:'touch',isPrimary:true,clientX:${r ? r.x : 0},clientY:${r ? r.y : 0}}));
        return 1;
      })()`);
      return r;
    };
    ok('长按前的输入框是空的', (await ev(`document.querySelector('#cxInput').value`)) === '');
    const h = await hold('#cxInput', 700);
    ok('长按落点拿得到（能按）', !!h);
    const menu = await ev(`(function(){
      var m=document.querySelector('.xz-paste-menu');
      return m ? { n:m.children.length, tx:(m.querySelector('button')||{}).textContent||'',
                   inView:(function(){var r=m.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth;})() } : null;
    })()`);
    ok('站内长按菜单弹出来了（一枚「粘 贴」）', menu && menu.n === 1 && /粘\s*贴/.test(menu.tx), JSON.stringify(menu));
    ok('菜单整块在视口里', menu && menu.inView === true);

    /* ---- 点「粘贴」：整段落进，换行原样 ---- */
    await ev(`document.querySelector('.xz-paste-menu button').click();1`);
    await sleep(450);
    const r1 = await ev(`(function(){ var i=document.querySelector('#cxInput');
      return { v:i.value, nl:(i.value.match(/\\n/g)||[]).length, len:i.value.length,
               caret:i.selectionStart, h:parseFloat(i.style.height)||0,
               send: document.querySelector('.composer-row').classList.contains('has-text'),
               menuGone: !document.querySelector('.xz-paste-menu') }; })()`);
    ok('真点「粘贴」：整段落进输入框', r1 && r1.v === LONG && r1.nl === NL,
      r1 && ('len=' + r1.len + ' nl=' + r1.nl));
    ok('光标停在插入段之后', r1 && r1.caret === LONG.length, r1 && ('caret=' + r1.caret));
    /* 输入框 2026-12-03 起固定一行高（28px，换行/长文都在框内滚）：
       这里守「仍是那一行高、没被撑成两行推走底栏」，多行内容在 value 里就够。 */
    ok('输入框仍是一行高（28px · 多行在框内滚）', r1 && r1.h > 0 && r1.h <= 32, r1 && ('h=' + r1.h));
    ok('发送键亮起（走的是正常 input 回调）', r1 && r1.send === true);
    ok('点完菜单收起', r1 && r1.menuGone === true);

    /* ---- 插在中间不搬家（pasteInto 本体，跟菜单同一条路） ---- */
    await ev(`(function(){ var i=document.querySelector('#cxInput');
      i.value='前AB后'; i.focus(); i.setSelectionRange(2,2); return 1; })()`);
    await ev(`XZ.pasteInto(document.querySelector('#cxInput'), ${JSON.stringify(LONG)})`);
    await sleep(200);
    const r2 = await ev(`(function(){ var i=document.querySelector('#cxInput');
      return { v:i.value, caret:i.selectionStart }; })()`);
    ok('插在中间：整段落进光标处，前后字没被吞',
      r2 && r2.v === '前A' + LONG + 'B后' && r2.caret === 2 + LONG.length,
      r2 && r2.v.slice(0, 12) + '…' + r2.v.slice(-4));

    /* ---- 剪贴板是空的（真的一个字都没有；纯空格照常贴，那是用户自己复制的东西） ---- */
    await ev(`(function(){ window.__clip = ''; document.querySelector('#cxInput').value=''; return 1; })()`);
    /* 清空 value 会让文本域自己滚回顶（scroll 事件照旧派到 window 捕获层，而那一支
       把「滚动」读作「这一按不是长按」）。等它落定再按，否则量的是自己的手速。 */
    await sleep(350);
    await hold('#cxInput', 700);
    await sleep(80);
    const menu2 = await ev(`!!document.querySelector('.xz-paste-menu button')`);
    await ev(`(function(){ var b=document.querySelector('.xz-paste-menu button'); if(b) b.click(); return 1; })()`);
    await sleep(400);
    const r3 = await ev(`(function(){ var t=document.querySelectorAll('.toast');
      return { v:document.querySelector('#cxInput').value, toast:t.length?t[t.length-1].textContent:'' }; })()`);
    ok('剪贴板空着也照样弹菜单（先能按）', menu2 === true);
    ok('剪贴板里没字：说一句、不落字', r3 && r3.v === '' && /剪贴板里没有文字/.test(r3.toast), JSON.stringify(r3));

    /* ---- 读不到剪贴板 ---- */
    await ev(`(function(){ window.__clipMode='reject'; document.querySelector('#cxInput').value=''; return 1; })()`);
    await sleep(1500);   /* 让上一条 toast 的 1.2s 去重窗过去，也让清空引出的滚动先落定 */
    await hold('#cxInput', 700);
    await sleep(80);
    await ev(`(function(){ var b=document.querySelector('.xz-paste-menu button'); if(b) b.click(); return 1; })()`);
    await sleep(400);
    const r4 = await ev(`(function(){ var t=document.querySelectorAll('.toast');
      return { v:document.querySelector('#cxInput').value, toast:t.length?t[t.length-1].textContent:'' }; })()`);
    ok('读不到剪贴板：如实说一句、不落字', r4 && r4.v === '' && /读不到剪贴板|不让读剪贴板/.test(r4.toast), JSON.stringify(r4));

    /* ---- 浮窗页：那排仍只放行 pic 与 voice（不再有 paste） ---- */
    await ev(`document.documentElement.setAttribute('data-float','1');1`);
    await sleep(200);
    const r5 = await ev(`(function(){
      var p=document.querySelector('#cxNavPop');
      if (p) p.hidden=false;
      var pic=p.querySelector('[data-act="pic"]');
      var cards=p.querySelector('[data-act="cards"]');
      return { pic:getComputedStyle(pic).display, cards:cards?getComputedStyle(cards).display:'none',
               hasPaste:!!p.querySelector('[data-act="paste"]') };
    })()`);
    await ev(`document.documentElement.removeAttribute('data-float');1`);
    /* 2026-12-04（v328）口径改了：小窗「+」放开完整功能排——旧口径只留发图，
       用户在 APK 小窗里点「+」只看到一枚图片、字卡/商场/外卖/红包/提问全被压掉。
       粘贴钮 2026-12-03 撤场（系统键盘自带），两件事都别再按旧口径断言。 */
    ok('浮窗页：「+」弹层放开完整功能排（图片/字卡都在），也没有粘贴钮',
      r5 && r5.pic === 'grid' && r5.cards === 'grid' && r5.hasPaste === false, JSON.stringify(r5));

    ok('全程零未捕获异常', errs.length === 0, errs.join(' | '));
  } finally {
    killAll();
  }

  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  if (fail) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
