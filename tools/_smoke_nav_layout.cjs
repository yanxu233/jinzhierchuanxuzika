/* ===========================================================
   _smoke_nav_layout.cjs — 底栏按钮位置与顺序量具（2026-11-29）
   用户口径：「自由调整底部导航栏两行里按钮的位置和顺序」。
   守这些：
     [1] 出厂排列：输入行 image/sticker + 固定语音；功能栏 cards/gift/takeout/rp/ask；
         弹出行 pic + 同一组；localStorage 无钥匙时就是这个态。
     [2] #/barbtn 是**路由页**（不是弹层）：预览两行、两张可拖清单、输入框分界线、
         语音固定行；设置目录有「底栏按钮」一行。
     [3] 行内换顺序：把「商场」拖到「抽字卡」前面 → 存盘 + 预览顺序跟着变。
     [4] 跨行搬：「问答」拖进输入行左边 → 存盘；回聊天页按新顺序生成 DOM。
     [5] 规则：「+」拖去第二行被回弹；输入行超编（>4 枚）被回弹。
     [6] 恢复默认：清钥匙、DOM 与两行顺序回到出厂。
     [7] 设置目录那行点得进；聊天页长按底栏的「调整按钮」也进同一页。
   跑法：node tools/_smoke_nav_layout.cjs   （自己起 8812；截图到 _shots/audit3/）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8812, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-nav-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'audit3');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '')); } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (n) => {
      /* 开屏公告（.hello）会在挂载 700ms 后自己冒出来压住画面；量具的图只要页面本体 */
      await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();var t=document.querySelectorAll('.toast');for(var i=0;i<t.length;i++)t[i].remove();return 1;})()`);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    const rectOf = async (sel) => JSON.parse(await ev(`JSON.stringify((function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,top:r.top,bottom:r.bottom,left:r.left,right:r.right};})())`));
    /* 真鼠标点一下（不拖）：走 pointerdown→pointerup→click 那条路，验点选不是程序 click 才过 */
    const mouseClick = async (sel) => {
      const a = await rectOf(sel);
      if (!a) throw new Error('点击目标找不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: a.x, y: a.y, button: 'left', clickCount: 1 });
      await sleep(220);
    };
    const drag = async (fromSel, toSel, where, opts) => {
      opts = opts || {};
      const a = await rectOf(fromSel), b = await rectOf(toSel);
      if (!a || !b) throw new Error('拖动目标找不到：' + fromSel + ' / ' + toSel);
      const ty = where === 'above' ? b.top + 3 : b.bottom - 3;
      const tx = b.x;
      if (process.env.XZ_DRAG_DEBUG) {
        const hit = await ev(`(function(){var s=document.elementFromPoint(${a.x},${a.y}),d=document.elementFromPoint(${tx},${ty});return JSON.stringify({start:s&&(s.className||s.tagName),drop:d&&(d.className||d.tagName)});})()`);
        console.log('  [drag]', fromSel, '->', toSel, JSON.stringify({ ax: a.x, ay: a.y, tx, ty }), hit);
      }
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: a.x, y: a.y, button: 'left', clickCount: 1 });
      const steps = 12;
      for (let i = 1; i <= steps; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: a.x + (tx - a.x) * i / steps, y: a.y + (ty - a.y) * i / steps, button: 'left', buttons: 1 });
        await sleep(16);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx, y: ty, button: 'left', clickCount: 1 });
      await sleep(opts.wait || 220);
    };
    const order = async (sel) => String(await ev(`[].map.call(document.querySelectorAll(${JSON.stringify(sel)}),function(e){return e.getAttribute('data-k')||e.getAttribute('data-navkey');}).join(',')`));
    const layoutJSON = async () => JSON.parse(await ev(`JSON.stringify(XZ.cxNavOrder())`));

    await send('Runtime.enable'); await send('Page.enable');
    /* 视口给到 1280：底栏编辑页的「第一行输入框分界线」与「第二行最后一枚（问答）」
       同屏放得下，[4] 跨行那一拖才有两端可落。920 时两端总有一端在视口外，
       CDP 的鼠标坐标落到屏外会被丢——这条一直是量具自己的取景问题，不是搬运坏了。 */
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1280, deviceScaleFactor: 2, mobile: true });
    const boot = async (hash) => {
      await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + hash });
      for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view')`)) break; await sleep(150); }
      await sleep(900);
      /* 开屏玻璃是一整块 canvas，压在页面上会挡住 CDP 鼠标（elementFromPoint 只认它）；
         开屏动画自己会退场，量具不等它——直接摘掉，跟 _probe_drawer_swipe 同一口径。 */
      await ev(`(function(){var b=document.querySelector('#boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();try{XZ.season&&XZ.season.setWeather&&XZ.season.setWeather('none');}catch(e){}return 1;})()`);
      await sleep(250);
      /* 公告卡是**开屏退场之后**才创建的（showHello 挂在 dismiss 的定时器里），
         上面那次删除一定扑空；不轮询点掉它，后面的坐标拖动会整段打在卡上——
         2026-12-01 实测 [4] 的落点就是 hello-note（[3] 恰好落点没被盖）。
         与 _smoke_group / _smoke_call_mini_drag 同一做法：等它出现→点→等 450ms 退场。 */
      for (let i = 0; i < 40; i++) {
        const clicked = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok'); if(b) b.click(); return true;})()`);
        if (clicked) { await sleep(520); break; }
        await sleep(200);
      }
    };

    /* ---------- [1] 出厂排列 ---------- */
    console.log('\n[1] 出厂排列');
    await boot('#/home');
    await ev(`localStorage.removeItem('xuzika-cx-nav-order')`);
    await boot('#/home');
    let lo = await layoutJSON();
    ok('出厂 left/right/nav（语音在 right 末尾）', JSON.stringify(lo) === JSON.stringify({ left: ['image'], right: ['sticker', 'mic'], nav: ['pic', 'camera', 'cards', 'gift', 'takeout', 'rp', 'ask'] }), JSON.stringify(lo));
    ok('输入行 DOM：image,sticker,mic', (await order('.composer-row [data-navkey]')) === 'image,sticker,mic', await order('.composer-row [data-navkey]'));
    ok('功能栏 DOM：cards,gift,takeout,rp,ask（pic/camera 只在「+」弹层）', (await order('.cx-nav:not(.cx-nav-pop) [data-navkey]')) === 'cards,gift,takeout,rp,ask', await order('.cx-nav:not(.cx-nav-pop) [data-navkey]'));
    ok('弹出行＝同一组（含发图片/拍一张）', (await ev(`!!document.querySelector('#cxNavPop [data-act="pic"]') && !!document.querySelector('#cxNavPop [data-act="camera"]')`)) &&
      (await order('#cxNavPop [data-navkey]')) === 'pic,camera,cards,gift,takeout,rp,ask', await order('#cxNavPop [data-navkey]'));
    ok('出厂语音在输入行最右（mic 是 .composer-row 最后一枚 [data-navkey]）',
      await ev(`(function(){var r=document.querySelector('.composer-row');var bs=r.querySelectorAll('[data-navkey]');var last=bs[bs.length-1];return last&&last.getAttribute('data-navkey')==='mic';})()`));
    ok('语音在最右时不需要发送占位（没有 .cx-sendpad）', await ev(`!document.querySelector('.composer-row .cx-sendpad')`));
    await shot('_nav_chat_default');

    /* ---------- [2] 路由页结构 ---------- */
    console.log('\n[2] #/barbtn 是路由页');
    await ev(`XZ.go('barbtn')`); await sleep(900);
    ok('视图＝barbtn', (await ev(`XZ.view`)) === 'barbtn', await ev(`XZ.view + ' ' + location.hash`));
    ok('不是弹层（没有 .ov）', await ev(`!document.querySelector('.ov')`));
    ok('标题「底栏按钮」', (await ev(`(document.querySelector('.topbar .tb-title')||{}).textContent`)) === '底栏按钮');
    ok('预览两行', (await ev(`document.querySelectorAll('#nvoPv .nvo-pv-row').length`)) === 2);
    ok('预览第二行＝pic,camera+原五枚', (await order('#nvoPv .nvo-pv-row.is-nav [data-k]')) === 'pic,camera,cards,gift,takeout,rp,ask');
    ok('输入行清单有输入框分界线、没有语音固定行', await ev(`!!document.querySelector('#nvoRow1 [data-fixed="input"]') && !document.querySelector('#nvoRow1 [data-fixed="mic"]')`));
    ok('语音是普通可拖行（10 枚可拖钮，含+弹层七功能）', (await ev(`document.querySelectorAll('#nvoRow1 .nvo-item').length + document.querySelectorAll('#nvoRow2 .nvo-item').length`)) === 10 &&
      await ev(`!!document.querySelector('#nvoRow1 .nvo-item[data-k="mic"]')`),
      await ev(`document.querySelectorAll('#nvoRow1 .nvo-item').length + '/' + document.querySelectorAll('#nvoRow2 .nvo-item').length`));
    ok('计数写成真值（含语音 3 / 4）', (await ev(`document.querySelector('#nvoRow1N').textContent`)) === '3 / 4 枚', await ev(`document.querySelector('#nvoRow1N').textContent`));
    ok('预览里发送键固定画在最右', await ev(`(function(){var r=document.querySelector('#nvoPv .nvo-pv-row');var els=r.children;var last=els[els.length-1];return !!last&&last.classList.contains('nvo-pv-send');})()`));
    await shot('_nav_editor_default');

    /* ---------- [3] 行内换顺序 ---------- */
    console.log('\n[3] 行内换顺序：商场拖到抽字卡前面');
    await ev(`document.querySelector('.pane-body').scrollTop = 210`);
    await sleep(250);
    await drag('#nvoRow2 .nvo-item[data-k="gift"] .nvo-h', '#nvoRow2 .nvo-item[data-k="cards"]', 'above');
    lo = await layoutJSON();
    ok('布局存盘 nav＝pic,camera,gift,cards,takeout,rp,ask', (lo.nav || []).join(',') === 'pic,camera,gift,cards,takeout,rp,ask', (lo.nav || []).join(','));
    ok('清单 DOM 同步', (await order('#nvoRow2 .nvo-item')) === 'pic,camera,gift,cards,takeout,rp,ask', await order('#nvoRow2 .nvo-item'));
    ok('预览同步', (await order('#nvoPv .nvo-pv-row.is-nav [data-k]')) === 'pic,camera,gift,cards,takeout,rp,ask', await order('#nvoPv .nvo-pv-row.is-nav [data-k]'));

    /* ---------- [4] 跨行搬 ---------- */
    console.log('\n[4] 跨行：问答搬进输入行左边');
    /* [3] 把编辑区滚到 210 才够到第二行；不滚回来的话第一行（输入行）已经在
       视口上方，CDP 的鼠标坐标落到负 y 会被丢掉——跨行那一拖就静默失败。
       2026-12-01 这条 [4] 一直红的真因在这里，不是跨行搬运坏了。 */
    await ev(`(document.querySelector('.pane-body') || {}).scrollTop = 0`);
    await sleep(220);
    await drag('#nvoRow2 .nvo-item[data-k="ask"] .nvo-h', '#nvoRow1 [data-fixed="input"]', 'above');
    lo = await layoutJSON();
    ok('布局 left＝image,ask / right＝sticker,mic', (lo.left || []).join(',') === 'image,ask' && (lo.right || []).join(',') === 'sticker,mic', JSON.stringify(lo));
    ok('清单第一行 DOM＝image,ask / 输入框 / sticker,mic',
      (await order('#nvoRow1 .nvo-item')) === 'image,ask,sticker,mic', await order('#nvoRow1 .nvo-item'));
    ok('计数 4 / 4（含语音）', (await ev(`document.querySelector('#nvoRow1N').textContent`)) === '4 / 4 枚', await ev(`document.querySelector('#nvoRow1N').textContent`));
    await shot('_nav_editor_moved');
    await ev(`XZ.go('home')`); await sleep(900);
    ok('回聊天页：输入行 DOM＝image,ask | sticker,mic（ask 在输入框左）', await ev(`(function(){
      var r=document.querySelector('.composer-row'), inp=r.querySelector('#cxInput'), bs=[].slice.call(r.querySelectorAll('[data-navkey]'));
      var before=bs.filter(function(b){return b.compareDocumentPosition(inp)&4;}).map(function(b){return b.getAttribute('data-navkey');});
      var after=bs.filter(function(b){return inp.compareDocumentPosition(b)&4;}).map(function(b){return b.getAttribute('data-navkey');});
      return before.join(',')+'|'+after.join(',');
    })()`) === 'image,ask|sticker,mic', await ev(`(function(){
      var r=document.querySelector('.composer-row'), inp=r.querySelector('#cxInput'), bs=[].slice.call(r.querySelectorAll('[data-navkey]'));
      var before=bs.filter(function(b){return b.compareDocumentPosition(inp)&4;}).map(function(b){return b.getAttribute('data-navkey');});
      var after=bs.filter(function(b){return inp.compareDocumentPosition(b)&4;}).map(function(b){return b.getAttribute('data-navkey');});
      return before.join(',')+'|'+after.join(',');
    })()`));
    ok('回聊天页：功能栏少了 ask', (await order('.cx-nav:not(.cx-nav-pop) [data-navkey]')) === 'gift,cards,takeout,rp', await order('.cx-nav:not(.cx-nav-pop) [data-navkey]'));
    ok('回聊天页：弹出行＝pic,camera,gift,cards,takeout,rp', (await order('#cxNavPop [data-navkey]')) === 'pic,camera,gift,cards,takeout,rp', await order('#cxNavPop [data-navkey]'));
    ok('语音仍在最右：不需要发送占位', await ev(`!document.querySelector('.composer-row .cx-sendpad')`));
    ok('ask 那枚在输入行仍能开问答面板（绑到新节点）', await ev(`(function(){
      var b=document.querySelector('.composer-row [data-act="ask"]'); if(!b) return 'missing';
      b.click();
      var p=document.querySelector('#askPanel');
      var open=p && !p.hidden;
      if(open){ XZ.closeSheet&&0; }
      return open?'open':'closed';
    })()`) === 'open');
    /* 精简入口（perm lean）也得管到搬进输入行的那几枚：老规则只认 .cx-nav */
    await ev(`XZ.permSet('lean', true)`); await sleep(220);
    ok('精简入口：搬进输入行的问答也收起', await ev(`getComputedStyle(document.querySelector('.composer-row [data-act="ask"]')).display === 'none'`),
      await ev(`getComputedStyle(document.querySelector('.composer-row [data-act="ask"]')).display`));
    ok('精简入口：+ / 表情包照旧在', await ev(`getComputedStyle(document.querySelector('.composer-row [data-act="image"]')).display !== 'none' && getComputedStyle(document.querySelector('.composer-row [data-act="sticker"]')).display !== 'none'`));
    await ev(`XZ.permSet('lean', false)`); await sleep(220);
    ok('关掉精简后问答回来', await ev(`getComputedStyle(document.querySelector('.composer-row [data-act="ask"]')).display !== 'none'`));
    /* 收起态点「+」请出弹出行：截图看真实底栏，顺便确认弹出行也按新顺序 */
    await ev(`(function(){var b=document.querySelector('[data-act="image"]');if(b)b.click();return 1;})()`);
    await sleep(420);
    ok('弹出行按新顺序打开', await ev(`!document.querySelector('#cxNavPop').hidden`));
    await shot('_nav_chat_custom_pop');
    await ev(`(function(){var b=document.querySelector('[data-act="image"]');if(b)b.click();return 1;})()`);
    await sleep(260);

    /* ---------- [4b] 语音也能搬去第二行 ---------- */
    console.log('\n[4b] 语音搬去第二行：发送键换占位，不盖别的钮');
    await ev(`XZ.go('barbtn')`); await sleep(900);
    await ev(`document.querySelector('.pane-body').scrollTop = 210`); await sleep(250);
    ok('语音在编辑器里是普通可拖行', await ev(`!!document.querySelector('#nvoRow1 .nvo-item[data-k="mic"]') && !document.querySelector('#nvoRow1 .nvo-item[data-k="mic"] [data-fixed]')`));
    await drag('#nvoRow1 .nvo-item[data-k="mic"] .nvo-h', '#nvoRow2 .nvo-item[data-k="rp"]', 'below');
    lo = await layoutJSON();
    ok('语音搬进功能栏末尾', (lo.right || []).join(',') === 'sticker' && (lo.nav || []).join(',') === 'pic,camera,gift,cards,takeout,rp,mic', JSON.stringify(lo));
    ok('编辑器计数回到 3 / 4', (await ev(`document.querySelector('#nvoRow1N').textContent`)) === '3 / 4 枚', await ev(`document.querySelector('#nvoRow1N').textContent`));
    await ev(`XZ.go('home')`); await sleep(900);
    ok('聊天页输入行只剩 image,ask,sticker', (await order('.composer-row [data-navkey]')) === 'image,ask,sticker', await order('.composer-row [data-navkey]'));
    ok('语音不在输入行、也没有 .cx-mic 记号（不会被 has-text 藏）', await ev(`!document.querySelector('.composer-row .cx-mic') && !!document.querySelector('.cx-nav [data-navkey="mic"]')`));
    ok('语音搬走后补了发送占位', await ev(`!!document.querySelector('.composer-row .cx-sendpad')`));
    ok('功能栏与弹出行都含语音', (await order('.cx-nav:not(.cx-nav-pop) [data-navkey]')) === 'gift,cards,takeout,rp,mic' &&
      (await order('#cxNavPop [data-navkey]')) === 'pic,camera,gift,cards,takeout,rp,mic',
      (await order('.cx-nav:not(.cx-nav-pop) [data-navkey]')) + ' / ' + (await order('#cxNavPop [data-navkey]')));
    const stab = JSON.parse(await ev(`JSON.stringify((function(){
      var r=document.querySelector('.composer-row'), i=document.querySelector('#cxInput'), s=document.querySelector('#cxSend');
      var w0=i.getBoundingClientRect().width, v0=getComputedStyle(s).visibility;
      r.classList.add('has-text');
      var w1=i.getBoundingClientRect().width, v1=getComputedStyle(s).visibility;
      /* 2026-12-03：有字才露的那两枚 .cx-tool（半屏写）本身就占宽，量「发送槽有没有被撑住」
         得把它摘出等式——临时整枚 display:none 再量一次，剩下的差值才是发送键抢的。
         顺便把它占的那段宽度也记下来，好单独守一句「差值就只等于它」。 */
      var tool=r.querySelector('.cx-tool[data-act="expand"]');
      var w2=w1;
      if(tool){ var keep=tool.style.display; tool.style.display='none';
        w2=i.getBoundingClientRect().width; tool.style.display=keep; }
      r.classList.remove('has-text');
      return { w0:w0, w1:w1, w2:w2, v0:v0, v1:v1, pad:!!document.querySelector('.cx-sendpad'),
               tool:!!tool };
    })())`));
    /* 判据换成两条（旧的一条钉死 w0==w1，被 2026-12-03「有字才露半屏写钮」撞红：
       差值正好是那枚钮的 24px ＋ 6px 间距＝30）。真正要守的是：
         · 占位在（.cx-sendpad）；
         · 把工具钮摘掉之后，有字/无字的输入框宽度必须一致 —— 发送键不抢字位；
         · 有字时短掉的那 30px 只能来自那枚工具钮，再多一枚就是漏了占位。 */
    ok('有字/无字输入框宽度不变（占位撑住发送槽）', stab.pad === true && Math.abs(stab.w0 - stab.w2) < 0.6, JSON.stringify(stab));
    ok('有字时只短了半屏写那枚（24px＋6px 间距，不叠发送键）', stab.tool && Math.abs((stab.w0 - stab.w1) - 30) < 1.5, JSON.stringify(stab));
    ok('有字时发送键亮起、无字时藏', stab.v0 === 'hidden' && stab.v1 === 'visible', JSON.stringify(stab));
    await shot('_nav_chat_mic_nav');

    /* ---------- [5] 两条规则 ---------- */
    console.log('\n[5] 规则回弹');
    await ev(`XZ.go('barbtn')`); await sleep(900);
    await ev(`document.querySelector('.pane-body').scrollTop = 210`); await sleep(250);
    const beforeImg = JSON.stringify(await layoutJSON());
    await drag('#nvoRow1 .nvo-item[data-k="image"] .nvo-h', '#nvoRow2 .nvo-item[data-k="cards"]', 'above');
    lo = await layoutJSON();
    ok('「+」拖去第二行被回弹（布局没变）', JSON.stringify(lo) === beforeImg, JSON.stringify(lo));
    ok('回弹有说明', await ev(`[].some.call(document.querySelectorAll('.toast'),function(t){return /留在第一行/.test(t.textContent);})`));
    ok('「+」仍在第一行', (await order('#nvoRow1 .nvo-item')).split(',').indexOf('image') >= 0, await order('#nvoRow1 .nvo-item'));

    /* 先补到 4 枚（image,ask,sticker + gift），再拖 cards 进第一行 → 超编回弹 */
    await drag('#nvoRow2 .nvo-item[data-k="gift"] .nvo-h', '#nvoRow1 [data-fixed="input"]', 'below');
    lo = await layoutJSON();
    ok('第四枚搬进来（输入行 4 枚）', (lo.left.length + lo.right.length) === 4, JSON.stringify(lo));
    const beforeCap = JSON.stringify(await layoutJSON());
    await drag('#nvoRow2 .nvo-item[data-k="cards"] .nvo-h', '#nvoRow1 [data-fixed="input"]', 'below');
    lo = await layoutJSON();
    ok('第五枚被回弹（输入行仍 4 枚）', JSON.stringify(lo) === beforeCap, JSON.stringify(lo));
    ok('超编有说明', await ev(`[].some.call(document.querySelectorAll('.toast'),function(t){return /最多放 4 枚/.test(t.textContent);})`));
    ok('cards 仍在第二行', (await order('#nvoRow2 .nvo-item')).split(',').indexOf('cards') >= 0, await order('#nvoRow2 .nvo-item'));

    /* ---------- [5b] 点选 + 页顶按钮（不用拖也能排） ---------- */
    console.log('\n[5b] 点选 + 页顶按钮');
    await ev(`document.querySelector('#nvoReset').click()`); await sleep(500);
    await mouseClick('#nvoRow1 .nvo-item[data-k="sticker"]');
    ok('真鼠标点一行＝选中（aria-pressed=true）', await ev(`document.querySelector('#nvoActs').hidden === false && document.querySelector('#nvoRow1 .nvo-item[data-k="sticker"]').classList.contains('is-sel') && document.querySelector('#nvoRow1 .nvo-item[data-k="sticker"]').getAttribute('aria-pressed') === 'true'`));
    ok('动作条报出选中是谁', /表情包/.test(await ev(`document.querySelector('#nvoActsK').textContent`)), await ev(`document.querySelector('#nvoActsK').textContent`));
    ok('预览里对应图标也点亮', await ev(`!!document.querySelector('#nvoPv .nvo-pv-b[data-k="sticker"].is-sel')`));
    await shot('_nav_editor_selected');
    await ev(`document.querySelector('#nvoActs [data-mv="row"]').click()`); await sleep(300);
    lo = await layoutJSON();
    ok('点「移到第二行」：表情包落到功能栏末尾', (lo.right || []).join(',') === 'mic' && (lo.nav || []).join(',') === 'pic,camera,cards,gift,takeout,rp,ask,sticker', JSON.stringify(lo));
    ok('按钮文字变成「移到第一行」', (await ev(`document.querySelector('#nvoActs [data-mv="row"]').textContent`)) === '移到第一行');
    await ev(`document.querySelector('#nvoActs [data-mv="up"]').click()`); await sleep(260);
    lo = await layoutJSON();
    ok('点「上移」：表情包往前一位', (lo.nav || []).join(',') === 'pic,camera,cards,gift,takeout,rp,sticker,ask', (lo.nav || []).join(','));
    await ev(`document.querySelector('#nvoActs [data-mv="row"]').click()`); await sleep(300);
    lo = await layoutJSON();
    ok('点「移到第一行」：回到输入行', (lo.right || []).join(',') === 'mic,sticker' && (lo.left || []).join(',') === 'image', JSON.stringify(lo));
    await ev(`document.querySelector('#nvoRow1 .nvo-item[data-k="image"]').click()`); await sleep(220);
    ok('「+」的换行按钮是禁用的', await ev(`document.querySelector('#nvoActs [data-mv="row"]').disabled === true`));
    ok('「+」带着「固定」小签', (await ev(`(document.querySelector('#nvoRow1 .nvo-item[data-k="image"] .nvo-tag') || {}).textContent`)) === '固定');
    ok('第一枚「上移」禁用、有下一枚时「下移」可用', await ev(`document.querySelector('#nvoActs [data-mv="up"]').disabled === true && document.querySelector('#nvoActs [data-mv="down"]').disabled === false`));
    await ev(`document.querySelector('#nvoRow1 .nvo-item[data-k="image"]').click()`); await sleep(220);
    ok('再点一下取消选中，动作条收走', await ev(`document.querySelector('#nvoActs').hidden === true`));
    /* 键盘：方向键也能挪（焦点在行上时） */
    await ev(`(function(){var el=document.querySelector('#nvoRow1 .nvo-item[data-k="sticker"]');el.focus();el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true}));return 1;})()`);
    await sleep(300);
    lo = await layoutJSON();
    ok('键盘 ArrowUp：表情包挪到语音前面', (lo.right || []).join(',') === 'sticker,mic', JSON.stringify(lo));
    ok('键盘操作也会选中并点亮动作条', await ev(`document.querySelector('#nvoActs').hidden === false`));
    await ev(`document.querySelector('#nvoReset').click()`); await sleep(400);

    /* ---------- [6] 恢复默认 ---------- */
    console.log('\n[6] 恢复默认');
    await ev(`document.querySelector('#nvoReset').click()`); await sleep(350);
    lo = await layoutJSON();
    ok('布局回到出厂', JSON.stringify(lo) === JSON.stringify({ left: ['image'], right: ['sticker', 'mic'], nav: ['pic', 'camera', 'cards', 'gift', 'takeout', 'rp', 'ask'] }), JSON.stringify(lo));
    ok('钥匙被摘掉', await ev(`localStorage.getItem('xuzika-cx-nav-order') === null`));
    ok('清单 DOM 回到出厂', (await order('#nvoRow1 .nvo-item')) === 'image,sticker,mic' && (await order('#nvoRow2 .nvo-item')) === 'pic,camera,cards,gift,takeout,rp,ask',
      (await order('#nvoRow1 .nvo-item')) + ' / ' + (await order('#nvoRow2 .nvo-item')));

    /* ---------- [6b] 手指拖动（只从把手起手） ---------- */
    console.log('\n[6b] 触摸拖动');
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await ev(`XZ.go('home')`); await sleep(800);
    await ev(`XZ.go('barbtn')`); await sleep(800);
    await ev(`document.querySelector('.pane-body').scrollTop = 210`); await sleep(220);
    /* 手指点行本体（不是把手）也要能选中：不用拖的那条路在触屏上同样成立 */
    const tapRow = await rectOf('#nvoRow1 .nvo-item[data-k="sticker"]');
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapRow.x, y: tapRow.y, radiusX: 4, radiusY: 4, force: 1 }] });
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(320);
    ok('手指点行本体也选中', await ev(`document.querySelector('#nvoRow1 .nvo-item[data-k="sticker"]').classList.contains('is-sel')`));
    await shot('_nav_editor_touch_sel');
    await ev(`document.querySelector('#nvoReset').click()`); await sleep(320);
    const handle = JSON.parse(await ev(`JSON.stringify((function(){var e=document.querySelector('#nvoRow2 .nvo-item[data-k="cards"] .nvo-h');var b=e.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})())`));
    const giftRow = JSON.parse(await ev(`JSON.stringify((function(){var e=document.querySelector('#nvoRow2 .nvo-item[data-k="gift"]');var b=e.getBoundingClientRect();return {x:b.left+b.width/2,y:b.bottom-4};})())`));
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: handle.x, y: handle.y, radiusX: 4, radiusY: 4, force: 1 }] });
    for (let i = 1; i <= 10; i++) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: handle.x + (giftRow.x - handle.x) * i / 10, y: handle.y + (giftRow.y - handle.y) * i / 10, radiusX: 4, radiusY: 4, force: 1 }] });
      await sleep(24);
    }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(300);
    lo = await layoutJSON();
    ok('手指从把手起手也能换顺序（cards 拖到 gift 后面）', (lo.nav || []).join(',') === 'pic,camera,gift,cards,takeout,rp,ask', (lo.nav || []).join(','));
    /* 从行中间起手不接管（留给列表滚动）：那一拖应该什么都不变 */
    const mid = JSON.parse(await ev(`JSON.stringify((function(){var e=document.querySelector('#nvoRow2 .nvo-item[data-k="takeout"] .nvo-n');var b=e.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})())`));
    const beforeTouch = JSON.stringify(await layoutJSON());
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: mid.x, y: mid.y, radiusX: 4, radiusY: 4, force: 1 }] });
    for (let i = 1; i <= 6; i++) {
      await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: mid.x, y: mid.y - i * 20, radiusX: 4, radiusY: 4, force: 1 }] });
      await sleep(24);
    }
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(260);
    ok('手指从行中间起手不接管（那是滚列表）', JSON.stringify(await layoutJSON()) === beforeTouch, JSON.stringify(await layoutJSON()));
    await ev(`document.querySelector('#nvoReset').click()`); await sleep(300);
    await send('Emulation.setTouchEmulationEnabled', { enabled: false });

    /* ---------- [7] 两处入口 ---------- */
    console.log('\n[7] 入口');
    /* 2026-12-03：底栏按钮从「设置 → 这台设备」移进「美化设置 → 页」末尾那节
       （屏幕与开屏）；设置目录里的 .dv-row[data-k="barbtn"] 已撤。 */
    await ev(`XZ.openBeautySettings('dev'); true`); await sleep(700);
    ok('美化设置「页」里有「底栏按钮」那一行', await ev(`!!document.querySelector('[data-dev="barbtn"]')`));
    await ev(`(function(){var r=document.querySelector('[data-dev="barbtn"]');if(r)r.scrollIntoView({block:'center'});return 1;})()`);
    await sleep(300);
    await shot('_nav_settings_row');
    /* 2026-12-07：这一行的副标改成「点了进整页编辑器，排完点返回」（说清交互），
       「顺序和位置」挪到紧挨上面的 .lk-sec 分节注里——两条一起判，
       别只盯副标（旧判据只看 .k small，文案一改就假红）。 */
    const navRowTx = await ev(`(function(){var b=document.querySelector('[data-dev="barbtn"]');var r=b&&b.closest?b.closest('.row'):null;var s=r?r.querySelector('.k small'):null;return s?String(s.textContent||''):'';})()`);
    /* ⚠ 2026-12-08：这一行现在住在**卡片身子**里（.lk-card-in），节头（.lk-sec）挪到卡片头上了——
       「上一兄弟」那条老路走不通（row.previousElementSibling 是空，判据读不到 .lk-sec-note）。
       现在顺着最近的 .lk-card 祖先找节头里的那句；找不到再退回整面板找同一句。 */
    const navSecNote = await ev(`(function(){
      var b=document.querySelector('[data-dev="barbtn"]');
      var card=b&&b.closest?b.closest('.lk-card'):null;
      var scope=card||document.querySelector('.sheet-bd')||document.body;
      var notes=scope.querySelectorAll('.lk-sec-note,.lk-sec');
      for(var i=0;i<notes.length;i++){
        var t=String(notes[i].textContent||'');
        if(/顺序和位置|顺序与位置/.test(t)) return t.slice(0,120);
      }
      return '';
    })()`);
    ok('行副标写清用途', !!navRowTx && (/顺序和位置|顺序与位置/.test(navRowTx) || /顺序和位置|顺序与位置/.test(navSecNote)), navRowTx + ' | ' + navSecNote);
    await ev(`document.querySelector('[data-dev="barbtn"]').click()`); await sleep(900);
    ok('点那行落进 #/barbtn', (await ev(`XZ.view`)) === 'barbtn', await ev(`XZ.view + ' ' + location.hash`));
    await ev(`XZ.go('home')`); await sleep(900);
    /* 长按底栏左侧内距（不是输入框、不是按钮）→ 菜单 → 调整按钮 */
    const comp = await rectOf('.composer-row');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: comp.left + 3, y: comp.y, button: 'left', clickCount: 1 });
    await sleep(700);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: comp.left + 3, y: comp.y, button: 'left', clickCount: 1 });
    await sleep(350);
    ok('长按菜单里有「调整按钮」', await ev(`!!document.querySelector('.cx-barmenu [data-bm="layout"]')`));
    await shot('_nav_barmenu');
    await ev(`document.querySelector('.cx-barmenu [data-bm="layout"]').click()`); await sleep(900);
    ok('点「调整按钮」也落进 #/barbtn', (await ev(`XZ.view`)) === 'barbtn', await ev(`XZ.view + ' ' + location.hash`));
    await shot('_nav_editor_route');
    await ev(`document.querySelector('.topbar .tb[data-go]').click()`); await sleep(800);
    ok('长按进来的编辑页返回落回聊天页', (await ev(`XZ.view`)) === 'chuanxun', await ev(`XZ.view + ' ' + location.hash`));

    /* ---------- [8] 干净历史里的设置往返（重载只为清掉本探针自己攒的路由栈） ---------- */
    console.log('\n[8] 干净历史：设置 → 编辑页 → 返回');
    await boot('#/home');
    await ev(`XZ.openBeautySettings('dev'); true`); await sleep(800);
    await ev(`document.querySelector('[data-dev="barbtn"]').click()`); await sleep(800);
    ok('设置 → 底栏按钮', (await ev(`XZ.view`)) === 'barbtn', await ev(`XZ.view + ' ' + location.hash`));
    await ev(`document.querySelector('.topbar .tb[data-go]').click()`); await sleep(800);
    ok('返回落回聊天页（美化层已随路由收掉）', (await ev(`XZ.view`)) === 'chuanxun', await ev(`XZ.view + ' ' + location.hash`));

    console.log('\n===== ' + pass + ' pass / ' + fail + ' fail =====');
  } catch (e) {
    fail++;
    console.log('  FAIL 探针异常：' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
