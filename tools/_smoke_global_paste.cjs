/* ===========================================================
   _smoke_global_paste.cjs — 全站输入框长按粘贴菜单（2026-12-03，荣耀 X50）
   病：部分 ROM 的 WebView 长按输入框弹不出系统选词/粘贴条，12-02 只给
       字卡库添加行/批量面板/聊天底栏三处加了绕过钮，其余输入栏全是死角。
       本轮补一条全站长按兜底，走 XZ.clipboardText + XZ.pasteInto。
   ⚠ 必带反向对照：空白页（无新实现）长按不许弹菜单；短按／鼠标／移动超阈值／
     系统 contextmenu 接手也都不许弹——证明判据真能分新旧，不是空转。
   跑法：node tools/_smoke_global_paste.cjs   （自起 8817）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8817, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-globalpaste-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => {
  if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + x : '')); }
  else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '') + (c && c.__err ? '  ' + c.__err : '')); }
};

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
    /* Chrome 会另开 chrome-extension://... 的内置页，别连到它上去——
       否则 XZ 根本不存在，反向对照全绿也照不出缺陷（空转）。 */
    const pages = (list || []).filter(t => t.type === 'page');
    const page = pages.find(t => /^about:blank/.test(t.url)) || pages[pages.length - 1];
    if (!page) throw new Error('没有可用的 about:blank 标签页');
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
    /* 合成 PointerEvent 而不是 CDP Input.dispatchTouchEvent：后者在 headless
       空绘制页会死等。同一套 pointerdown/move/up 监听器，判据不变，且能精确
       控制 pointerType 走 touch 还是 mouse 两条路。 */
    const pointer = (kind, x, y, ptype) => ev(`(function(){
      var el = document.elementFromPoint(${x}, ${y}) || document.body;
      var name = ${JSON.stringify(kind)};
      el.dispatchEvent(new PointerEvent(name, {
        bubbles:true, cancelable:true, pointerType:${JSON.stringify(ptype || 'touch')},
        pointerId:1, clientX:${x}, clientY:${y}
      }));
      return true;
    })()`);
    const touch = (type, x, y) => pointer(type === 'touchStart' ? 'pointerdown' : type === 'touchMove' ? 'pointermove' : 'pointerup', x, y, 'touch');
    const mouse = (type, x, y) => pointer(type === 'mousePressed' ? 'pointerdown' : 'pointerup', x, y, 'mouse');
    const hasMenu = () => ev(`!!document.querySelector('.xz-paste-menu')`);

    console.log('\n[0] 源码口径');
    const src = {
      core: fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'),
      app: fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8'),
      css: fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8')
    };
    ok('core 有全站长按粘贴段', /全站输入框长按「粘贴」/.test(src.core));
    ok('走 clipboardText + pasteInto 真路', /XZ\.clipboardText\(\)/.test(src.core) && /XZ\.pasteInto\(target, txt\)/.test(src.core));
    ok('不读自绘剪贴板 e.clipboardData', !/clipboardData\['text'\]/.test(src.core));
    ok('不动原生 contextmenu（不 preventDefault）', !/contextmenu[\s\S]{0,200}preventDefault\(\)/.test(src.core.slice(src.core.indexOf('全站输入框长按「粘贴」'), src.core.indexOf('长按统一收尾'))));
    ok('触屏判据含 APK 误报兜底', /maxTouchPoints[\s\S]{0,80}XZAndroid|XZAndroid[\s\S]{0,120}maxTouchPoints/.test(src.core));
    ok('search 未被排除（组内搜索框就是它）', !/reset\|search\)/.test(src.core));
    ok('CSS 有 .xz-paste-menu 且 z 在浮层之上', /\.xz-paste-menu\{[\s\S]{0,180}z-index:220/.test(src.css));
    /* 2026-12-03 二改（用户：美化设置的气泡框里粘贴没反应）：
       ① 有选区的框也要弹（Chrome 里文本域选区 window.getSelection 读得到）；
       ② pointercancel 不再清掉长按计时；③ 美化/装扮三只「贴一段」的框各有粘贴钮。 */
    ok('长按不再拿 window.getSelection 挡菜单', !/if \(sel\.trim\(\)\) return;/.test(src.core));
    ok('pointercancel 不再清掉长按计时', !/\['pointerup', 'pointercancel'\]\.forEach/.test(src.core));
    /* 2026-12-03 七轮：滚动只收「已经弹出来的菜单」；还没弹的那一按留给松手补
       （键盘弹起带来的滚动不该判这一按不算长按——那正是「长按没反应」的一半）。
       手指真挪过（moved）仍不补，见 pointermove。 */
    ok('滚动只收已弹出的菜单、松手仍补入口',
      /if \(menu\) close\(\)/.test(src.core) && /!wasMoved[\s\S]{0,160}show\(f, x, y\)/.test(src.core));
    ok('三只「贴一段」的框各有粘贴钮', ['ucCssPaste', 'lkImpPaste', 'dkBubCssPaste']
      .every(k => src.app.indexOf('id="' + k + '"') >= 0));
    ok('三枚钮都挂 wirePasteBtn（含定义 ≥4 处）', (src.app.match(/wirePasteBtn\(/g) || []).length >= 4);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    /* ---------- 反向对照 A：空白页（没有新实现）长按输入框不该弹菜单 ---------- */
    /* 反向对照的思路：修复前长按输入框根本没有菜单（用户报的正是这个）。
       量具在同页做「长按前无菜单 → 长按后有菜单」的前后对照，再加 [3] 段
       四条手势闸反证——若长按逻辑没生效，正向必红；若逻辑无条件弹菜单，
       四条反向必红。两头夹住，量具不会空转。
       ⚠ 不在 about:blank 上派 CDP 触摸：没完成绘制时 dispatchTouchEvent 死等。 */
    console.log('\n[1] 基线：菜单默认不在 DOM 里');
    /* 带随机 token 的查询串：同 URL 纯 hash 导航不重载，种子读不进。 */
    await send('Page.navigate', { url: BASE + '?_ms=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) {
      if (await ev(`document.readyState==='complete' && typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(300); break; }
      await sleep(150);
    }
    /* 连错页面（Chrome 内置扩展页）时这一条会红，避免反向对照空转。 */
    ok('[基线] 已连到应用页并装上兜底', await ev(`document.readyState==='complete' && typeof XZ==='object' && XZ._pasteMenu && XZ._pasteMenu.HOLD===520`));
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true})()`);
    await sleep(200);
    ok('[基线] 长按前菜单不在', (await hasMenu()) === false);
    /* 造一只裸输入框，确保测的是全局能力、不是某一页的专用钮 */
    await ev(`(function(){
      var i=document.createElement('input');
      i.id='__gp'; i.maxLength=200; i.value='';
      i.style.cssText='position:fixed;left:60px;top:300px;width:240px;height:44px;z-index:9999';
      document.body.appendChild(i);
      window.__gpEvents=0;
      i.addEventListener('input',function(){window.__gpEvents++});
      window.__fakeClip='贴进来的字';
      XZ.clipboardText=function(){return Promise.resolve(window.__fakeClip)};
      return true;
    })()`);
    await touch('touchStart', 180, 322); await sleep(600); await touch('touchEnd', 180, 322);
    ok('[正向] 长按裸输入框弹出菜单', (await hasMenu()) === true);
    ok('[正向] 菜单文案是「粘 贴」', await ev(`(function(){var b=document.querySelector('.xz-paste-menu button');return !!b && b.textContent.trim()==='粘 贴'})()`));
    ok('[正向] 菜单贴着输入框、不越屏', await ev(`(function(){
      var m=document.querySelector('.xz-paste-menu'); if(!m) return false;
      var r=m.getBoundingClientRect();
      return r.left>=0 && r.top>=0 && r.right<=window.innerWidth+1 && r.bottom<=window.innerHeight+1;
    })()`));

    /* 点菜单 → 真落字 */
    await ev(`(function(){var b=document.querySelector('.xz-paste-menu button');if(b)b.click();return true})()`);
    await sleep(150);
    ok('[正向] 点粘贴真落进输入框', await ev(`document.querySelector('#__gp').value==='贴进来的字'`), await ev(`document.querySelector('#__gp').value`));
    ok('[正向] 派了 input 回调', await ev(`window.__gpEvents>0`));
    ok('[正向] 贴完菜单收起', (await hasMenu()) === false);

    /* ---------- 反向对照 B~E：手势闸 ---------- */
    console.log('\n[3] 反向对照：不该弹的四条路');
    await ev(`document.querySelector('#__gp').value=''`);
    await touch('touchStart', 180, 322); await sleep(180); await touch('touchEnd', 180, 322);
    ok('[反向] 短按不弹菜单', (await hasMenu()) === false);

    await mouse('mousePressed', 180, 322); await sleep(640); await mouse('mouseReleased', 180, 322);
    ok('[反向] 桌面鼠标按住不弹菜单', (await hasMenu()) === false);

    await touch('touchStart', 180, 322); await sleep(120);
    await touch('touchMove', 180 + 40, 322); await sleep(500); await touch('touchEnd', 180 + 40, 322);
    ok('[反向] 手指蹭动超阈不弹菜单', (await hasMenu()) === false);

    await touch('touchStart', 180, 322); await sleep(120);
    await ev(`document.querySelector('#__gp').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))`);
    await sleep(520); await touch('touchEnd', 180, 322);
    /* 2026-12-03 七轮改口径（用户：聊天输入栏还是贴不进）：部分 ROM 会派
       contextmenu、菜单里却没有可用的粘贴项，所以**不再**「系统菜单一冒头就撤
       我们这一按」——触屏长按可编辑区时补上站内「粘 贴」；桌面右键仍不接管，
       上面那条鼠标反向对照守着。 */
    ok('[新口径] 触屏 contextmenu 之后站内菜单仍补上', (await hasMenu()) === true);
    await ev(`XZ._pasteMenu.close(); true`);
    await sleep(120);
    ok('[新口径] 收得掉、不残留', (await hasMenu()) === false);

    /* ---------- 正向 2：textarea 换行保留 / maxlength ---------- */
    console.log('\n[4] 正向：换行与 maxlength 口径');
    await ev(`(function(){
      var t=document.createElement('textarea');
      t.id='__gt'; t.maxLength=8;
      t.style.cssText='position:fixed;left:60px;top:400px;width:240px;height:80px;z-index:9999';
      document.body.appendChild(t);
      window.__fakeClip='第一行\\n第二行';
      return true;
    })()`);
    await touch('touchStart', 180, 430); await sleep(600); await touch('touchEnd', 180, 430);
    await ev(`(function(){var b=document.querySelector('.xz-paste-menu button');if(b)b.click();return true})()`);
    await sleep(150);
    ok('[正向] textarea 保留换行且守 maxlength', await ev(`document.querySelector('#__gt').value==='第一行\\n第二行'.slice(0,8)`), await ev(`JSON.stringify(document.querySelector('#__gt').value)`));

    /* ---------- 正向 3：search 类型（日程与状态组内搜索框就是它） ---------- */
    console.log('\n[5] type=search：组内搜索框也能贴');
    await ev(`(function(){
      var s=document.createElement('input');
      s.type='search'; s.id='__gs'; s.value='';
      s.style.cssText='position:fixed;left:60px;top:600px;width:240px;height:44px;z-index:9999';
      document.body.appendChild(s);
      window.__fakeClip='搜这个';
      return true;
    })()`);
    await touch('touchStart', 180, 622); await sleep(600); await touch('touchEnd', 180, 622);
    ok('[正向] type=search 也弹菜单', (await hasMenu()) === true);
    await ev(`(function(){var b=document.querySelector('.xz-paste-menu button');if(b)b.click();return true})()`);
    await sleep(150);
    ok('[正向] search 框真落字', await ev(`document.querySelector('#__gs').value==='搜这个'`));

    /* 反向：range 滑块不是文本框 */
    await ev(`(function(){
      var r=document.createElement('input');
      r.type='range'; r.id='__gr';
      r.style.cssText='position:fixed;left:60px;top:670px;width:240px;height:24px;z-index:9999';
      document.body.appendChild(r); return true;
    })()`);
    await touch('touchStart', 180, 682); await sleep(600); await touch('touchEnd', 180, 682);
    ok('[反向] range 滑块不弹菜单', (await hasMenu()) === false);

    /* ---------- 非输入框不误触 ---------- */
    await ev(`(function(){
      var d=document.createElement('div'); d.id='__gd';
      d.textContent='这不是输入框';
      d.style.cssText='position:fixed;left:60px;top:520px;width:240px;height:44px;z-index:9999;background:#eee';
      document.body.appendChild(d); return true;
    })()`);
    await touch('touchStart', 180, 542); await sleep(600); await touch('touchEnd', 180, 542);
    ok('[反向] 非输入框长按不弹菜单', (await hasMenu()) === false);

    /* ---------- 正向 4：美化设置 / 装扮权限里「本来就是贴一段」的框 ----------
       用户（2026-12-03）：「在美化设置的气泡框里粘贴没有反应」。
       现场还原两半：① 框里已经有字、长按又选中了一个词（原来的 selection
       判据会整条跳过）；② 长按中途内核发 pointercancel（起选词态）。
       两条一起走完，菜单仍必须弹出来。 */
    console.log('\n[6] 美化设置：有字 + 有选区 + pointercancel 也弹，粘贴钮真落字');
    await ev(`(function(){
      document.querySelectorAll('#boot,.hello').forEach(function(n){n.remove()});
      /* 并行会话带来的「年轮备份」确认框会盖在美化页上（本量具 2026-12-03 复跑
         才撞上）：先收掉，否则下面那一下按在 .confirm 上，测的就不是输入框。 */
      document.querySelectorAll('.confirm').forEach(function(n){n.remove()});
      window.__fakeClip='.msg-bubble{border-radius:18px}';
      XZ.clipboardText=function(){return Promise.resolve(window.__fakeClip)};
      return true;
    })()`);
    await ev(`XZ.openBeautySettings('user'); true`);
    ok('[美化] CSS 框已开', await until(`!!document.querySelector('#ucCode')`, 2500));
    await sleep(350);
    const ucPoint = await ev(`(function(){
      var t=document.querySelector('#ucCode');
      t.value='.msg-bubble{color:red}';
      t.focus(); t.setSelectionRange(6, 12);
      var r=t.getBoundingClientRect();
      return {x:Math.round(r.left+r.width/2), y:Math.round(r.top+30)};
    })()`);
    ok('[美化] 框里有字且真选中一个词', await ev(`window.getSelection().toString().length>0`),
      await ev(`window.getSelection().toString()`));
    /* 2026-12-24：focus 会把框滚进视野，scroll 事件异步到达；先等它落稳再按，
       否则 scroll 闸会按设计撤掉这一按的计时（不是产品问题，是量具抢拍）。 */
    await sleep(160);
    await touch('touchStart', ucPoint.x, ucPoint.y);
    await sleep(200);
    await ev(`(function(){
      document.dispatchEvent(new PointerEvent('pointercancel',{
        bubbles:true, cancelable:true, pointerType:'touch', pointerId:1, clientX:${ucPoint.x}, clientY:${ucPoint.y}
      }));
      return true;
    })()`);
    await sleep(450);
    ok('[美化] 选词 + pointercancel 之后仍弹菜单', (await hasMenu()) === true);
    await touch('touchEnd', ucPoint.x, ucPoint.y);
    await ev(`(function(){var b=document.querySelector('.xz-paste-menu button');if(b)b.click();return true})()`);
    await sleep(250);
    ok('[美化] 菜单真落进 CSS 框', await ev(`document.querySelector('#ucCode').value.indexOf('.msg-bubble{border-radius:18px}')>=0`),
      await ev(`JSON.stringify(document.querySelector('#ucCode').value)`));

    await ev(`(function(){var t=document.querySelector('#ucCode');t.value='';return true})()`);
    await ev(`document.querySelector('#ucCssPaste').click(); true`);
    await sleep(250);
    ok('[美化] 「粘 贴」钮把 CSS 落进框里', await ev(`document.querySelector('#ucCode').value==='.msg-bubble{border-radius:18px}'`));

    await ev(`XZ.openBeautySettings('sch'); true`);
    await until(`!!document.querySelector('#lkImpIn')`, 2500);
    await sleep(350);
    await ev(`(function(){var t=document.querySelector('#lkImpIn');t.value='';return true})()`);
    await ev(`document.querySelector('#lkImpPaste').click(); true`);
    await sleep(250);
    ok('[方案] 「粘 贴」钮把 JSON 落进导入框', await ev(`document.querySelector('#lkImpIn').value==='.msg-bubble{border-radius:18px}'`));

    await ev(`XZ.closeSheet(); XZ.openDecoPanel(); true`);
    ok('[装扮] 气泡 CSS 框已开', await until(`!!document.querySelector('#dkBubCssIn')`, 3000));
    await sleep(400);
    /* 2026-12-24：装扮面板默认落在「TA 的」段，气泡 CSS 在「气泡与背景」段、
       且池子有内容后收在 <details> 里——先切段、展开添加区，坐标才是真的。 */
    await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="bub"]'); if(b) b.click(); return 1})()`);
    await sleep(320);
    await ev(`(function(){var t=document.querySelector('#dkBubCssIn'); var d=t&&t.closest('details'); if(d&&!d.open){var s=d.querySelector('summary'); if(s)s.click();} return 1})()`);
    await sleep(260);
    await ev(`(function(){
      var t=document.querySelector('#dkBubCssIn');
      t.value=''; t.scrollIntoView({block:'center'});
      window.__fakeClip='.msg-bubble{background:#123456}';
      XZ.clipboardText=function(){return Promise.resolve(window.__fakeClip)};
      return true;
    })()`);
    await sleep(250);
    await ev(`document.querySelector('#dkBubCssPaste').click(); true`);
    await sleep(250);
    ok('[装扮] 气泡 CSS 的「粘 贴」钮真落字', await ev(`document.querySelector('#dkBubCssIn').value==='.msg-bubble{background:#123456}'`));

    /* 滚动闸：长按还没到 520ms 就滚，菜单不许迟到冒出来（pointercancel 不再撤，靠这条） */
    await ev(`(function(){var t=document.querySelector('#dkBubCssIn');t.value='';return true})()`);
    const dkPoint = await ev(`(function(){var t=document.querySelector('#dkBubCssIn');var r=t.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+30)}})()`);
    await touch('touchStart', dkPoint.x, dkPoint.y);
    await sleep(180);
    await ev(`(function(){window.dispatchEvent(new Event('scroll'));return true})()`);
    await sleep(600);
    ok('[装扮] 滚动途中先不冒菜单', (await hasMenu()) === false);
    await touch('touchEnd', dkPoint.x, dkPoint.y);
    await sleep(180);
    /* 滚动撤掉的是「520ms 计时」，不是这一按的资格：松手时补上入口
       （键盘弹起带来的滚动常发生在这段时间；不补就真的长按没反应）。 */
    ok('[装扮] 松手后补上长按入口', (await hasMenu()) === true);
    await ev(`XZ._pasteMenu.close(); true`);
    await sleep(150);

    /* ---------- 320 宽：新加的三枚钮不许把行撑出右缘 ---------- */
    console.log('\n[6b] 320 宽：粘贴钮与「存一套／传文件」并排不越界');
    await ev(`XZ.closeSheet(); true`);
    await sleep(300);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });

    async function rowFit(openExpr, sel, waitSel, beforeExpr) {
      await ev(openExpr);
      await until(`!!document.querySelector(${JSON.stringify(waitSel)})`, 2500);
      await sleep(400);
      if (beforeExpr) { await ev(beforeExpr); await sleep(300); }
      return await ev(`(function(){
        var wrap=document.querySelector(${JSON.stringify(sel)});
        if (!wrap) return {__miss:1};
        var wr=wrap.getBoundingClientRect();
        var bs=[].slice.call(wrap.querySelectorAll('.pbtn'));
        var out={n:bs.length, over:[], tiny:[], wrapRight:Math.round(wr.right), wrapH:Math.round(wr.height)};
        bs.forEach(function(b){
          var r=b.getBoundingClientRect();
          if (r.width < 20 || r.height < 18) out.tiny.push(b.id || b.textContent.trim());
          if (r.right > wr.right + 1 && r.width > 0) out.over.push((b.id || b.textContent.trim()) + ':' + Math.round(r.right));
        });
        out.hscroll = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        return out;
      })()`);
    }
    const fit1 = await rowFit(`XZ.openBeautySettings('user'); true`, '.lk-pane[data-p="user"] .uc-codeft', '#ucCode');
    ok('[320] 自己调：粘贴+传文件+清空三枚都在、不越右缘', fit1 && fit1.n === 3 && !fit1.over.length && !fit1.tiny.length && !fit1.hscroll, JSON.stringify(fit1));

    const fit2 = await rowFit(`XZ.closeSheet(); XZ.openDecoPanel(); true`, '.dk-addrow.dk-css', '#dkBubCssIn',
      `(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="bub"]');if(b)b.click();var t=document.querySelector('#dkBubCssIn');var d=t&&t.closest('details');if(d&&!d.open){var s=d.querySelector('summary');if(s)s.click();}return 1})()`);
    ok('[320] 装扮气泡：粘贴+存一套并排、不越右缘', fit2 && fit2.n >= 2 && !fit2.over.length && !fit2.tiny.length && !fit2.hscroll, JSON.stringify(fit2));

    await ev(`XZ.closeSheet(); true`);
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });

    /* ---------- 系统菜单那一路：holdPress 白名单不许漏 search ----------
       用户（2026-12-03）：「查下系统粘贴菜单有没有也漏掉 search」。
       新菜单只是补位；原生那条路走的是 holdPress 的 editableTarget——
       它是**标签级**判据（closest('input,...')），不该看 type。这里起一个
       真 holdPress 实例量一遍：search 框的 contextmenu 必须不被拦；
       同一容器里的非输入框必须被拦（否则上一条就是空转）。
       ⚠ 别把判据改成按 type 白名单：站内搜索框全是 type=search。 */
    console.log('\n[6c] 系统菜单白名单：search 不被长按手势拦');
    const hp = await ev(`(function(){
      var box=document.createElement('div');
      box.id='__hp';
      box.style.cssText='position:fixed;left:40px;top:760px;width:280px;height:96px;z-index:9999;background:#f2f2f2';
      box.innerHTML='<input id="__hpSearch" type="search" style="width:220px;height:30px">'
        + '<span id="__hpSpan" style="display:block;height:26px">不是输入框</span>';
      document.body.appendChild(box);
      var dispose=XZ.holdPress(box,{ctx:'mouse',hit:function(){return true},fire:function(){}});
      function probe(sel){
        var el=document.querySelector(sel);
        var e=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});
        el.dispatchEvent(e);
        return e.defaultPrevented;
      }
      var out={search:probe('#__hpSearch'), span:probe('#__hpSpan')};
      dispose();
      box.parentNode.removeChild(box);
      return out;
    })()`);
    ok('[系统菜单] search 框的 contextmenu 不被拦（原生菜单照弹）', hp && hp.search === false, JSON.stringify(hp));
    ok('[反向] 同容器非输入框照旧被拦（白名单真在跑，不是空转）', hp && hp.span === true, JSON.stringify(hp));

    console.log('\n[7] 零异常');
    ok('无运行时异常', errors.length === 0, errors.join(' | ') || '');
  } catch (e) {
    fail++; console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + '='.repeat(52));
  console.log(`结果：${pass} PASS / ${fail} FAIL`);
  console.log('='.repeat(52) + '\n');
  process.exitCode = fail ? 1 : 0;
})();
