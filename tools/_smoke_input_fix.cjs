/* ===========================================================
   _smoke_input_fix.cjs — 手机 APK 四条输入毛病（2026-12-02）
   用户（nova14 · APK）：
     ① 聊天/气泡里不能长按粘贴；
     ② 输入时输入框被键盘挡住；
     ③ 「批量写进去」写一半，联系人一来消息（xz:data）内容没了；
     ④ 写信/聊天在中间插字，字却落到末尾、退格又删到中间。

   这一支守：
     A. 源码口径：holdPress 先 hit 再 preventDefault／beforeinput 预防式纠位／
        fixAppend 不再要求「此刻选区在末尾」／viewport.ensureVisible／
        聊天与批量写入各有一份本机草稿；
     B. 运行期：
        [1] 输入框上的 contextmenu 不被吞（底栏空白处仍被吞）；
        [2] 聊天草稿写入本机、刷新后接回来、发出去就删；
        [3] 「批量写进去」草稿：关掉再开还在，加进去之后清掉；
        [4] ensureVisible 真把被键盘挡住的框滚进可见区；
        [5] 平台把字追加到末尾、DOM 选区已被我们摆回中间 → 字搬回中间；
        [6] beforeinput 在落字前把被甩到末尾的选区放回可信位置；
        [7] 全程零异常。
   跑法：node tools/_smoke_input_fix.cjs（自起 8844 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8844;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-inputfix-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const vpSrc = fs.readFileSync(path.join(ROOT, 'js/viewport.js'), 'utf8');
  const cxSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const libSrc = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  ok('holdPress：输入框/可编辑区不碰原生菜单，别处照旧先挡', /function editableTarget\(t\)/.test(coreSrc) && /if \(editableTarget\(e\.target\)\) return;\s*e\.preventDefault\(\);/.test(coreSrc));
  ok('core 有 beforeinput 预防式纠位', /addEventListener\('beforeinput'/.test(coreSrc) && /BI_FIX/.test(coreSrc));
  const fixBody = coreSrc.slice(coreSrc.indexOf('function fixAppend'),
    coreSrc.indexOf('预防式纠位'));
  ok('fixAppend 不再要求「此刻选区在末尾」', fixBody.length > 200 && !/selectionStart !== v\.length/.test(fixBody));
  ok('viewport 有 ensureVisible 并对外导出', /function ensureVisible\(/.test(vpSrc) && /ensureVisible: function \(el, visibleBottom\)/.test(vpSrc));
  /* 2026-12-04：逐帧跟手之后不再「每变一拍就滚一次」（会排队几十枚定时器、
     列表一跳一跳），改成「第一次弹起当场补一拍 ＋ 停稳后 scheduleSettle 补两拍」。 */
  ok('键盘第一次弹起时当场补滚一次（不是每一帧都滚）',
    /if \(was <= 0\) \{\s*ensureVisible\(\);/.test(vpSrc) && /scheduleSettle\(\);/.test(vpSrc));
  ok('聊天草稿键 xuzika-cx-draft:', /xuzika-cx-draft:/.test(cxSrc));
  ok('聊天草稿在 pagehide / 切后台补存', /addEventListener\('pagehide', cxDraftFlush\)/.test(cxSrc) && /visibilitychange', onDraftHide/.test(cxSrc));
  ok('批量写入草稿键 xuzika-lib-bulk:', /xuzika-lib-bulk:/.test(libSrc));
  ok('批量写入加进去之后清草稿', /removeItem\(BULK_KEY\)/.test(libSrc));
  ok('组词中不改聊天输入框高度', /if \(cxComposing\) return;/.test(cxSrc));
  ok('键盘弹起后放回光标：core 有 caretAfterLayout、viewport 三拍都调', /XZ\.caretAfterLayout = function/.test(coreSrc) && (vpSrc.match(/XZ\.caretAfterLayout\(\)/g) || []).length >= 3);
  ok('诊断页有一行「光标纠位」', /光标纠位/.test(fs.readFileSync(path.join(ROOT, 'js/diag.js'), 'utf8')) && /XZ\.caretStats/.test(coreSrc));
  ok('组词中不挪版面（viewport 问 core 的 isComposing）', /XZ\.isComposing = function/.test(coreSrc) && /XZ\.isComposing && XZ\.isComposing\(\)\) return false;/.test(vpSrc));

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

    /* ---------- [1] 长按：输入框原生菜单不再被 holdPress 吞掉 ---------- */
    console.log('\n[1] 长按 / 粘贴菜单');
    await ev(`XZ.go('chuanxun')`);
    await sleep(700);
    const ctxRes = await ev(`(function(){
      var inp = document.querySelector('#cxInput');
      var row = document.querySelector('.composer-row');
      function fire(el){
        var e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 });
        el.dispatchEvent(e);
        return e.defaultPrevented;
      }
      return { input: fire(inp), row: fire(row) };
    })()`);
    ok('输入框上的 contextmenu 不拦（原生粘贴/选词菜单能弹）', ctxRes && ctxRes.input === false, JSON.stringify(ctxRes));
    ok('底栏空白处仍照旧拦（长按开菜单不被原生菜单抢）', ctxRes && ctxRes.row === true, JSON.stringify(ctxRes));

    /* ---------- [2] 聊天草稿：本机存、刷新接回、发出去就删 ---------- */
    console.log('\n[2] 聊天草稿');
    const draftText = '写了一半的话，别丢';
    await ev(`(function(){
      var i=document.querySelector('#cxInput'); var cid=XZ.contactId();
      i.focus(); i.value=${JSON.stringify(draftText)}; i.dispatchEvent(new Event('input',{bubbles:true}));
      return cid;
    })()`);
    await sleep(700);
    ok('打字后本机留下草稿', await ev(`(function(){
      var k='xuzika-cx-draft:'+XZ.contactId();
      return localStorage.getItem(k) === ${JSON.stringify(draftText)};
    })()`) === true);
    await boot();
    await ev(`XZ.go('chuanxun')`);
    await sleep(800);
    ok('刷新后草稿接回来了', await ev(`(function(){
      var i=document.querySelector('#cxInput');
      return !!i && i.value === ${JSON.stringify(draftText)};
    })()`) === true, await ev(`(function(){var i=document.querySelector('#cxInput');return i?JSON.stringify(i.value):'none';})()`));
    /* 发出去：草稿键删掉、输入框清空 */
    await ev(`(function(){
      var i=document.querySelector('#cxInput');
      i.focus();
      i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      return 1;
    })()`);
    await sleep(600);
    ok('发出去之后输入框清空', await ev(`(function(){var i=document.querySelector('#cxInput');return !!i && i.value==='';})()`) === true);
    ok('发出去之后草稿键删掉', await ev(`(function(){return localStorage.getItem('xuzika-cx-draft:'+XZ.contactId())===null;})()`) === true);

    /* ---------- [3] 批量写进去：关掉再开还在，加进去就清 ---------- */
    console.log('\n[3] 批量写入草稿');
    /* 全新档里可能一组都没有：先建一组，再进组详情 */
    const gid = await ev(`(function(){
      var g = (XZ.groups() || [])[0];
      if (!g) { g = XZ.newGroup({ name: '输入修一修', category: '主字卡' }); XZ.addCards(g.id, '原有的第一句'); XZ.save(); }
      return g.id;
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(1000);
    await ev(`(function(){ var row=document.querySelector('.lib-row[data-g="${gid}"]'); if(row) row.click(); return 1; })()`);
    await sleep(700);
    const opened = await ev(`(function(){
      var set=document.querySelector('#lgSet'); if(!set) return 'no-set';
      set.click(); return 'ok';
    })()`);
    await sleep(600);
    ok('进到组设置的「批量」口', opened === 'ok' && await ev(`!!document.querySelector('#gsBulk')`) === true, opened + ' gid=' + gid);
    await ev(`document.querySelector('#gsBulk').click(); 1`);
    await sleep(500);
    const bulkText = '第一句\n第二句';
    await ev(`(function(){
      var t=document.querySelector('#bkText'); if(!t) return 'no-ta';
      t.focus(); t.value=${JSON.stringify(bulkText)};
      t.dispatchEvent(new Event('input',{bubbles:true}));
      return 1;
    })()`);
    await sleep(700);
    ok('批量框里打字后本机留下草稿', await ev(`!!localStorage.getItem('xuzika-lib-bulk:'+${JSON.stringify(gid)})`) === true);
    await ev(`XZ.closeSheet()`);
    await sleep(400);
    /* 同一组再进一次 */
    await ev(`(function(){ var row=document.querySelector('.lib-row[data-g="${gid}"]'); if(row) row.click(); return 1; })()`);
    await sleep(600);
    await ev(`(function(){ var s=document.querySelector('#lgSet'); if(s) s.click(); return 1; })()`);
    await sleep(600);
    await ev(`(function(){ var b=document.querySelector('#gsBulk'); if(b) b.click(); return 1; })()`);
    await sleep(500);
    ok('重开批量面板，草稿还在', await ev(`(function(){var t=document.querySelector('#bkText');return !!t && t.value===${JSON.stringify(bulkText)};})()`) === true,
      await ev(`(function(){var t=document.querySelector('#bkText');return t?JSON.stringify(t.value):'none';})()`));
    await ev(`(function(){ var b=document.querySelector('#bkOk'); if(b) b.click(); return 1; })()`);
    await sleep(600);
    ok('加进去之后草稿清掉', await ev(`localStorage.getItem('xuzika-lib-bulk:'+${JSON.stringify(gid)})===null`) === true);

    /* ---------- [4] ensureVisible：被键盘挡住的框滚进可见区 ---------- */
    console.log('\n[4] 键盘不挡输入框');
    const vis = await ev(`(function(){
      var box=document.createElement('div');
      box.id='xzVisProbe';
      box.style.cssText='position:fixed;left:0;top:0;width:300px;height:200px;overflow-y:auto;z-index:9999;background:#fff';
      box.innerHTML='<div style="height:300px"></div><textarea id="xzVisTa" style="height:40px"></textarea><div style="height:300px"></div>';
      document.body.appendChild(box);
      var ta=document.querySelector('#xzVisTa');
      /* 别让浏览器自己把框滚进视野：先聚焦（不滚），再把滚位归零 */
      try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
      box.scrollTop=0;
      var r0=ta.getBoundingClientRect();
      var before=box.scrollTop;
      var moved=XZ.viewport.ensureVisible(ta, 200);
      var after=box.scrollTop;
      var r=ta.getBoundingClientRect();
      box.parentNode.removeChild(box);
      return { before: before, after: after, moved: moved, beforeBottom: Math.round(r0.bottom), bottom: Math.round(r.bottom) };
    })()`);
    ok('框本来在可见区下面（前提）', vis && vis.beforeBottom > 200, JSON.stringify(vis));
    ok('ensureVisible 把框滚进了可见区', vis && vis.after > vis.before && vis.bottom <= 200, JSON.stringify(vis));

    /* ---------- [5] 平台把字追加到末尾、选区已被摆回中间 → 字搬回中间 ---------- */
    console.log('\n[5] 中间插字（平台追加，scenario 旧 gate 会漏）');
    const mid = await ev(`(function(){
      var ta=document.createElement('textarea');
      ta.id='xzMidTa'; ta.value='abcd'; ta.setAttribute('style','position:fixed;left:8px;top:8px;width:200px;height:60px');
      document.body.appendChild(ta);
      ta.focus(); ta.setSelectionRange(2,2);
      /* 记下「人摆的位置」：core 的 remember 挂在 document 的 click 上 */
      ta.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      /* 平台把字追加到串尾，同时 keepCaret 把 DOM 选区摆回中间 */
      ta.value='abcdX';
      ta.setSelectionRange(2,2);
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      var out={ v: ta.value, ss: ta.selectionStart };
      ta.parentNode.removeChild(ta);
      return out;
    })()`);
    ok('追加的字被搬回光标处（abXcd）', mid && mid.v === 'abXcd', JSON.stringify(mid));
    ok('搬回来之后光标停在插进的那个字后面', mid && mid.ss === 3, JSON.stringify(mid));

    /* ---------- [5b] 打字时不再每敲一个字就重排输入框 ---------- */
    console.log('\n[5b] 敲字不再每格改一次框高（安卓甩光标的推手）');
    await ev(`XZ.go('chuanxun')`);
    await sleep(800);
    await ev(`(function(){
      var i=document.querySelector('#cxInput');
      i.focus(); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}));
      window.__mut=0; window.__hs=[];
      window.__mo && window.__mo.disconnect();
      window.__mo=new MutationObserver(function(list){
        window.__mut += list.length;
        window.__hs.push(Math.round(i.getBoundingClientRect().height));
      });
      window.__mo.observe(i,{attributes:true,attributeFilter:['style']});
      return 1;
    })()`);
    await sleep(300);
    const baseH = await ev(`Math.round(document.querySelector('#cxInput').getBoundingClientRect().height)`);
    for (const ch of 'abcde') { await send('Input.insertText', { text: ch }); await sleep(80); }
    await sleep(300);
    const grow = await ev(`(function(){
      var i=document.querySelector('#cxInput');
      return JSON.stringify({ v:i.value, mut:window.__mut, hs:window.__hs, h:Math.round(i.getBoundingClientRect().height) });
    })()`);
    const g2 = JSON.parse(grow);
    ok('单行连打五字，框高一点没变', g2.h === baseH, baseH + ' → ' + g2.h);
    ok('这五字一个 style 都没写（不重排＝平台没理由甩光标）', g2.mut === 0, JSON.stringify(g2));
    ok('字都进去了', g2.v === 'abcde', JSON.stringify(g2.v));

    /* ---------- [5c] 键盘弹起后：光标被甩到末尾，放回人点的那一格 ---------- */
    console.log('\n[5c] 版面重排后放回光标');
    const lay = await ev(`(function(){
      var ta=document.createElement('textarea');
      ta.id='xzLayTa'; ta.value='abcd';
      ta.setAttribute('style','position:fixed;left:8px;top:8px;width:200px;height:60px');
      document.body.appendChild(ta);
      ta.focus(); ta.setSelectionRange(2,2);
      ta.dispatchEvent(new MouseEvent('click',{bubbles:true}));   /* 记下「人点的那一格」 */
      /* 键盘弹起／版面重排，平台把光标甩到末尾 */
      ta.setSelectionRange(4,4);
      var got = XZ.caretAfterLayout();
      var out={ back: ta.selectionStart, got: got };
      /* 反向：人本来就点在末尾（可信位置也在末尾）→ 一个字都不动 */
      ta.setSelectionRange(4,4);
      ta.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      ta.setSelectionRange(0,0);
      out.noop = XZ.caretAfterLayout();
      out.noopAt = ta.selectionStart;
      ta.parentNode.removeChild(ta);
      return out;
    })()`);
    ok('被甩到末尾的光标放回了 2', lay && lay.back === 2, JSON.stringify(lay));
    ok('确实认出了这一次甩光标', lay && lay.got === true, JSON.stringify(lay));
    ok('人本来就点在末尾时不抢（反向）', lay && lay.noop === false && lay.noopAt === 0, JSON.stringify(lay));

    /* ---------- [6] beforeinput：落字前把被甩到末尾的选区放回可信位置 ---------- */
    console.log('\n[6] 落字前的纠位');    const bi = await ev(`(function(){
      var ta=document.createElement('textarea');
      ta.id='xzBiTa'; ta.value='abcd';
      ta.setAttribute('style','position:fixed;left:8px;top:8px;width:200px;height:60px');
      document.body.appendChild(ta);
      ta.focus(); ta.setSelectionRange(2,2);
      ta.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      /* 平台把选区甩到末尾 */
      ta.setSelectionRange(4,4);
      var e=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertText',data:'X'});
      ta.dispatchEvent(e);
      var out={ ss: ta.selectionStart, prevented: e.defaultPrevented };
      ta.parentNode.removeChild(ta);
      return out;
    })()`);
    ok('beforeinput 把选区放回了中间（2）', bi && bi.ss === 2, JSON.stringify(bi));
    ok('不是靠 preventDefault（字仍照常落）', bi && bi.prevented === false, JSON.stringify(bi));

    /* ---------- [7] 零异常 ---------- */
    console.log('\n[7] 异常');
    ok('全程没有未捕获异常', errs.length === 0, errs.join(' | ').slice(0, 300));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } finally {
    killAll();
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
