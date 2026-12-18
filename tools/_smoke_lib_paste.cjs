/* ===========================================================
   _smoke_lib_paste.cjs — 字卡库的两个「粘贴」入口 + 通话背景铺得出来（2026-12-02）
   用户（荣耀 X50 · APK）：
     ①「在美化里设置了通话背景图案但是未能有效应用上」
     ②「增加字卡时，无法复制粘贴（单独打字可以）」
   ① 的病不是没挂变量，是那张图被 blur(30px)＋.34/.48 的不透明度＋88% 白纱
     磨成一层雾（四色样图截图只剩几个百分点色偏）。现在自传那张按「一张真图」铺。
   ② 的病是 APK 的 WebView 在部分 ROM 上不起来原生长按选词/粘贴条；补一条
     不经过系统菜单的路：原生 pasteText()（浏览器回落到 clipboard.readText）。
   跑法：node tools/_smoke_lib_paste.cjs   （自己起 8803）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8803, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libpaste-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '') + (c && c.__err ? '  ' + c.__err : '')); } };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { } if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (raw) => {
      const m = JSON.parse(typeof raw === 'string' ? raw : raw.data);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => { for (let i = 0; i < Math.ceil(ms / 120); i++) { if ((await ev(expr)) === true) return true; await sleep(120); } return false; };

    console.log('\n[0] 源码口径');
    const src = {
      clip: fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'),
      cards: fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8'),
      css: fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8'),
      call: fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8'),
      java: fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8')
    };
    ok('原生桥有 pasteText()', /public String pasteText\(\)/.test(src.java) && /ClipboardManager/.test(src.java));
    ok('网页侧先走 XzAndroid.pasteText', /XZAndroid[\s\S]{0,80}pasteText/.test(src.clip));
    ok('浏览器回落 clipboard.readText', /navigator\.clipboard\.readText/.test(src.clip));
    ok('pasteInto 认 maxlength 并派 input', /maxlength/.test(src.clip) && /dispatchEvent\(new Event\('input'/.test(src.clip));
    ok('添加行有 #lgPaste', /id="lgPaste"/.test(src.cards));
    ok('批量面板有 #bkPaste', /id="bkPaste"/.test(src.cards));
    ok('开拨时按被叫那一位落背景', /XZ\.applyCallPic\(cid\)/.test(src.call));
    ok('applyCallPic 可点名 cid', /XZ\.applyCallPic = function \(cid\)/.test(src.clip));
    ok('CSS：自传背景 blur 收到 9px', /html\[data-callbg="user"\] \.call-ov \.call-bg\{opacity:\.62;filter:blur\(9px\)/.test(src.css));
    ok('CSS：语音 .62 / 视频 .72', /opacity:\.72/.test(src.css) && /data-callbg="user"\] \.call-ov\[data-kind="video"\]/.test(src.css));
    ok('CSS：纱按 --paper 调', /color-mix\(in srgb,var\(--paper\) 32%,transparent\)/.test(src.css));

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 100; i++) { if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(300); break; } await sleep(150); }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true;})()`);
    await sleep(200);

    /* 灌一组句子，进组 */
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      gs.length = 0;
      gs.push({id:'g_paste_probe', name:'未分组', category:'主字卡', scope:'public', contactId:'',
        cards:['今天也在想你。']});
      XZ.flush && XZ.flush();
      return true;
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(500);
    await ev(`(function(){var c=[].slice.call(document.querySelectorAll('.lib-cats button')).find(function(b){return (b.textContent||'').indexOf('主字卡')>=0});if(c)c.click();return !!c})()`);
    await sleep(300);
    await ev(`(function(){var r=document.querySelector('.lib-row');if(r)r.click();return true;})()`);
    await sleep(400);

    console.log('\n[1] 添加行的「粘贴」钮');
    ok('钮在、字是「粘贴」', await ev(`(function(){var b=document.querySelector('#lgPaste');return !!b && b.textContent.trim()==='粘贴'})()`));
    const rowFit = await ev(`(function(){
      var row=document.querySelector('.lib-add'), inp=document.querySelector('#lgAdd');
      var r=row.getBoundingClientRect(), i=inp.getBoundingClientRect();
      var over=[].slice.call(row.querySelectorAll('button')).some(function(b){return b.getBoundingClientRect().right > r.right-2});
      return {w:Math.round(r.width), iw:Math.round(i.width), over:over};
    })()`);
    ok('430 宽：输入框仍有 ≥120px，四个件不越界', rowFit && rowFit.iw >= 120 && !rowFit.over, JSON.stringify(rowFit));

    /* 假的原生剪贴板：与 APK 同一个口 */
    await ev(`(function(){window.__fakeClip='贴进来的一句';window.XZAndroid={pasteText:function(){return window.__fakeClip||''}};return true})()`);
    await ev(`document.querySelector('#lgPaste').click()`);
    await sleep(200);
    const one = await ev(`(function(){var i=document.querySelector('#lgAdd');return {v:i.value,s:i.selectionStart,e:i.selectionEnd}})()`);
    ok('单行：落进输入框、光标在字后', one && one.v === '贴进来的一句' && one.s === 6, JSON.stringify(one));
    await ev(`document.querySelector('#lgAddBtn').click()`);
    await sleep(300);
    ok('加进去：这一句真进组', await ev(`(XZ.groupById('g_paste_probe').cards||[]).indexOf('贴进来的一句')>=0`));
    ok('加完输入框清空', await ev(`document.querySelector('#lgAdd').value === ''`));
    /* 窄屏（320/360）也量一眼：四个件仍在一行，输入框别被挤没 */
    const narrow = [];
    for (const w of [360, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: VH, deviceScaleFactor: 1, mobile: true });
      await sleep(220);
      narrow.push(await ev(`(function(){
        var row=document.querySelector('.lib-add'), inp=document.querySelector('#lgAdd');
        var r=row.getBoundingClientRect(), i=inp.getBoundingClientRect();
        var over=[].slice.call(row.querySelectorAll('button')).some(function(b){return b.getBoundingClientRect().right > r.right-2});
        var rows=[].slice.call(row.children).some(function(b){return b.getBoundingClientRect().top>i.top+2});
        return {w:${w}, iw:Math.round(i.width), over:over, wrapped:rows};
      })()`));
    }
    ok('窄屏 360/320：输入框 ≥90px，不越界也不换行',
      narrow.every(n => n && n.iw >= 90 && !n.over && !n.wrapped), JSON.stringify(narrow));
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await sleep(200);

    console.log('\n[2] 多行 → 走批量面板（与直接粘贴同一口径）');
    await ev(`(function(){window.__fakeClip='第一句\\n第二句';document.querySelector('#lgPaste').click();return true})()`);
    await sleep(300);
    const multi = await ev(`(function(){var t=document.querySelector('#bkText');return t?t.value:null})()`);
    ok('摊到批量面板，两行都在', multi === '第一句\n第二句', JSON.stringify(multi));
    ok('这会儿还没往组里加', await ev(`(XZ.groupById('g_paste_probe').cards||[]).indexOf('第二句')<0`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    console.log('\n[3] 批量面板自己的「粘贴」钮');
    await ev(`document.querySelector('#lgBulk').click()`);
    await until(`!!document.querySelector('#bkPaste')`, 2000);
    await ev(`(function(){var t=document.querySelector('#bkText');t.value='';t.dispatchEvent(new Event('input',{bubbles:true}));window.__fakeClip='甲\\n乙\\n丙';return true})()`);
    await ev(`document.querySelector('#bkPaste').click()`);
    await sleep(250);
    const bulkV = await ev(`document.querySelector('#bkText').value`);
    ok('两行以上都落进来', bulkV === '甲\n乙\n丙', JSON.stringify(bulkV));
    const cnt = await ev(`document.querySelector('#bkCount').textContent`);
    ok('字数当场刷新（能加 3 句）', /能加 3 句/.test(cnt || ''), cnt);
    await ev(`document.querySelector('#bkOk').click()`);
    await sleep(300);
    const after = await ev(`XZ.groupById('g_paste_probe').cards`);
    ok('加进去：三句全落库', Array.isArray(after) && after.indexOf('甲') >= 0 && after.indexOf('丙') >= 0, JSON.stringify(after));

    console.log('\n[4] 插入与上限');
    await ev(`(function(){var i=document.querySelector('#lgAdd');i.value='前后';i.setSelectionRange(1,1);return true})()`);
    await ev(`XZ.pasteInto(document.querySelector('#lgAdd'), '中间')`);
    const mid = await ev(`(function(){var i=document.querySelector('#lgAdd');return {v:i.value,s:i.selectionStart}})()`);
    ok('插在光标处（不动后面的字）', mid && mid.v === '前中间后' && mid.s === 3, JSON.stringify(mid));
    const cap = await ev(`(function(){
      var i=document.querySelector('#lgAdd'); i.value='';
      var long=''; for(var k=0;k<300;k++) long+='字';
      XZ.pasteInto(i, long);
      return {len:i.value.length, max:i.getAttribute('maxlength')};
    })()`);
    ok('maxlength=200 被尊重', cap && cap.len === 200, JSON.stringify(cap));

    console.log('\n[5] 读不到剪贴板：不崩、不改框里的字');
    const quiet = await ev(`(function(){
      delete window.XZAndroid;
      var i=document.querySelector('#lgAdd'); i.value='原来的字';
      var np=navigator.clipboard; try{ Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true}); }catch(e){}
      document.querySelector('#lgPaste').click();
      return new Promise(function(res){
        setTimeout(function(){
          try{ Object.defineProperty(navigator,'clipboard',{value:np,configurable:true}); }catch(e){}
          res({v:i.value});
        }, 400);
      });
    })()`);
    ok('失败路径不吞掉原来的字', quiet && quiet.v === '原来的字', JSON.stringify(quiet));

    console.log('\n[6] 通话背景：自传那张真的铺得出来');
    const img = await ev(`(function(){
      var c=document.createElement('canvas'); c.width=300; c.height=400;
      var g=c.getContext('2d'); g.fillStyle='#d8202a'; g.fillRect(0,0,300,200); g.fillStyle='#1f4fd8'; g.fillRect(0,200,300,200);
      return c.toDataURL('image/jpeg',0.9);
    })()`);
    await ev(`XZ.idbSet('pasteprobe-bg', ${JSON.stringify(img)}).then(function(){ XZ.data.settings.look.callbg={key:'pasteprobe-bg'}; XZ.save(); XZ.applyCallPic(); return 1; })`);
    await sleep(250);
    /* 先把根上的变量摘掉，证明开拨那一拍会自己补上 */
    await ev(`(function(){var r=document.documentElement;r.style.removeProperty('--callbg-img');r.removeAttribute('data-callbg');return true})()`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov')`, 3000);
    ok('开拨后根变量又挂上了', await until(`document.documentElement.getAttribute('data-callbg')==='user' && /data:image|blob:/.test(document.documentElement.style.getPropertyValue('--callbg-img'))`, 2500));
    /* 背景是异步挂上去的，.call-bg 还有 .55s 的 opacity 过渡：等它亮到位置再量 */
    await until(`+getComputedStyle(document.querySelector('.call-bg')).opacity > 0.55`, 2500);
    await sleep(300);
    const vis = await ev(`(function(){
      var b=document.querySelector('.call-bg'), s=document.querySelector('.call-scrim');
      var cb=getComputedStyle(b), cs=getComputedStyle(s);
      return {op:+cb.opacity, filter:cb.filter, scrim:cs.backgroundImage.slice(0,60)};
    })()`);
    ok('语音档：.62 不透明度 + 9px 模糊（不再是 .34/30px）',
      vis && Math.abs(vis.op - .62) < .02 && /blur\(9px\)/.test(vis.filter), JSON.stringify(vis));
    ok('纱换成了半透纸色，不再盖满 --call-veil', vis && /color\(|rgba\(/.test(vis.scrim) && !/0\.88|0\.92/.test(vis.scrim), String(vis && vis.scrim));
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
    await until(`!document.querySelector('.call-ov')`, 2500);
    await ev(`XZ.openCall('video')`);
    await until(`!!document.querySelector('.call-ov')`, 3000);
    await until(`+getComputedStyle(document.querySelector('.call-bg')).opacity > 0.55`, 2500);
    await sleep(300);
    const vis2 = await ev(`+getComputedStyle(document.querySelector('.call-bg')).opacity`);
    ok('视频档：.72', Math.abs(Number(vis2) - .72) < .02, vis2);
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
    await until(`!document.querySelector('.call-ov')`, 2500);

    console.log('\n[7] 没传的人：回落老口径（仍是那层远光）');
    await ev(`(function(){ XZ.data.settings.look.callbg={key:''}; XZ.save(); XZ.applyCallPic(); return true })()`);
    await ev(`XZ.openCall()`);
    await until(`!!document.querySelector('.call-ov')`, 3000);
    const fallback = await ev(`(function(){
      var b=document.querySelector('.call-bg');
      return {op:+getComputedStyle(b).opacity, attr:document.documentElement.getAttribute('data-callbg')};
    })()`);
    ok('没传：0 且不挂 data-callbg', fallback && fallback.op === 0 && !fallback.attr, JSON.stringify(fallback));
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
    await until(`!document.querySelector('.call-ov')`, 2500);

    ok('零异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
  }
  console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
