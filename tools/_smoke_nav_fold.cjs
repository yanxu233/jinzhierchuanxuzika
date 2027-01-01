/* ===========================================================
   _smoke_nav_fold.cjs — 底栏功能行可收纳（2026-11-28）
   跑法：node tools/_smoke_nav_fold.cjs（自带 server，端口 8811）

   用户口径：
   ① 长按底部栏 → 菜单里「隐藏这一行」＝第二行五枚功能钮收起；
      2026-11-28 二改：**出厂就收起**（无钥匙＝收起，'0' 才常驻）；
   ② 收起后点第一行「+」→ 输入行上方冒出一行 6 枚（最左新增图片矢量，
      用于发图；其余五枚与常驻行同一组 data-act）；
   ③ 再长按 → 「恢复常驻显示」回到常驻形制；
   ④ 原有的「调整面板高度」不能丢。

   量这些：
   A. 出厂口径＝收起、localStorage 无钥匙、源码三处收口都在；
   B. 常驻行/弹出行的 DOM、图标、热区、等分排布；
   C. 真点长按 → 菜单两项 → 高度档仍进 .cx-panadj（老功能保留）；
   D. 真点隐藏 → + 号真点弹出 → 6 枚里点外卖真开面板 → 真点恢复；
   E. 反向对照：① 摘掉 [hidden] 的 CSS 后常驻行必须重新露出来；
                ② 把 XZ.cxNavSetHidden 换成空壳后真点「隐藏」，
                   localStorage 必须不变（证明量具抓得住空转）。
   =========================================================== */
'use strict';

const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8811;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-navfold-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port, path: p }, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,852', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', port); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const call = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 8000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    const pointOf = sel => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;
      var r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      var t=document.elementFromPoint(x,y);
      return {x:x,y:y,hit:!!(t&&t.closest&&t.closest(${JSON.stringify(sel)}))};})()`);
    const tap = async sel => {
      const p = await pointOf(sel);
      if (!p) return { ok: false, hit: false };
      await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(170);
      return { ok: true, hit: p.hit === true };
    };
    const hold = async (sel, ms) => {
      const p = await pointOf(sel);
      if (!p) return { ok: false, hit: false };
      await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(ms || 650);
      await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(180);
      return { ok: true, hit: p.hit === true };
    };
    await call('Runtime.enable'); await call('Page.enable');
    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await call('Page.navigate', { url: BASE + '?_nf=' + navToken + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#cxNavPop')`, 12000);
      if (!ready) throw new Error('页面没挂起来');
      await ev(`(function(){
        ['#boot','.confirm','.hello-card'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){e.remove()})});
        var st=document.getElementById('nfStyle')||document.createElement('style');st.id='nfStyle';
        st.textContent='.confirm,#boot,.hello-card{display:none!important}';document.head.appendChild(st);
        return true;})()`);
      await sleep(220);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    console.log('\n[A] 出厂口径与源码收口');
    const boot = await ev(`(function(){return {key:XZ.CX_NAV_HIDE_KEY,hidden:XZ.cxNavHidden(),
      raw:localStorage.getItem(XZ.CX_NAV_HIDE_KEY)}})()`);
    ok('本机钥匙名固定', boot.key === 'xuzika-cx-nav-hide', boot.key);
    /* 2026-11-28 二改：用户口径「底部导航栏的第二行要默认隐藏」——
       无钥匙＝收起，'0' 才表示常驻。 */
    ok('出厂＝收起（无钥匙也是收起）', boot.hidden === true && boot.raw === null, boot.hidden + '/' + boot.raw);
    const src = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
    ok('源码收口 cxNavSetHidden / applyNavMode / openBarMenu 都在',
      /XZ\.cxNavSetHidden\s*=/.test(src) && /function\s+applyNavMode\(/.test(src) && /function\s+openBarMenu\(/.test(src));
    ok('判据只认 \'0\'＝常驻（无钥匙必须收起）', /getItem\(XZ\.CX_NAV_HIDE_KEY\)\s*!==\s*'0'/.test(src));
    /* 2026-12-02 起这个 handler 前面多了一段浮窗页分支（交原生相册），
       所以判据不能要求 hidePanels 紧跟函数开头——只要求同一个 handler 里落到
       hidePanels() → sendImage() 这条老插入流程。 */
    ok('弹出行最左图片走老插入流程', /bindNavAct\('pic',\s*function\s*\(\)\s*\{[\s\S]{0,600}?hidePanels\(\);\s*sendImage\(\)/.test(src));
    ok('收纳态「+」文案改成更多功能（不再报插入图片）',
      await ev(`(function(){var b=document.querySelector('[data-act="image"]');
        return b.title === '更多功能' && b.getAttribute('aria-label') === '更多功能'})()`));

    console.log('\n[B] 常驻态 / 弹出行的形制');
    const shape = await ev(`(function(){
      var nav=document.querySelector('.cx-nav:not(.cx-nav-pop)'),pop=document.querySelector('#cxNavPop');
      var acts=function(el){return [].map.call(el.querySelectorAll('button'),function(b){return b.dataset.act})};
      var bs=pop?[].map.call(pop.querySelectorAll('button'),function(b){var r=b.getBoundingClientRect();return {a:b.dataset.act,x:+(r.left+r.width/2).toFixed(1),y:+(r.top+r.height/2).toFixed(1)}}):[];
      var hair=pop?getComputedStyle(pop.querySelector('button'),'::after').height:'';
      return {navDisp:nav?getComputedStyle(nav).display:'',popDisp:pop?getComputedStyle(pop).display:'',
        acts:nav?acts(nav):[],popActs:pop?acts(pop):[],picHtml:pop?pop.querySelector('[data-act="pic"] svg').outerHTML:'',hair:hair,bs:bs};})()`);
    ok('出厂常驻行是收起的（computed）', shape.navDisp === 'none', shape.navDisp);
    ok('弹出行默认也收起', shape.popDisp === 'none', shape.popDisp);
    ok('常驻行五枚顺序不变', JSON.stringify(shape.acts) === JSON.stringify(['cards', 'gift', 'takeout', 'rp', 'ask']), shape.acts.join(','));
    /* 2026-12-02 曾在这里多一枚常驻的「粘贴文字」（data-act="paste"，不参与排序）；
       2026-12-03 按用户口径撤掉（粘贴走系统长按条与全站长按菜单两条真路），
       弹出行回到出厂六枚＝图片＋原五枚；2027-01-01 再撤「语音转文字」
       （与底栏「语音」重复）→ 出厂七枚＝图片＋拍一张＋原五枚。 */
    ok('弹出行七枚＝图片＋原生拍照＋原五枚', JSON.stringify(shape.popActs) === JSON.stringify(['pic', 'camera', 'cards', 'gift', 'takeout', 'rp', 'ask']), shape.popActs.join(','));
    ok('最左是图片矢量（I.pic 的山形＋太阳）', /<circle cx="8\.6" cy="10" r="1\.5"/.test(shape.picHtml));
    /* 聊天页底栏热区早从 44 抬到 48（muse-views.css 的 .cx .cx-nav button::after），
       这里守「不小于 44」这条移动口径，不把实尺写死成 44。 */
    ok('七枚热区不小于 44px', parseFloat(shape.hair) >= 44, shape.hair);

    console.log('\n[C] 真点长按：菜单两项 + 高度档照旧');
    /* 出厂常驻行是 hidden 的，长按只能落在可见的输入行按钮上（holdPress 挂在 .composer）。
       用表情包那枚：松手同时会把表情面板开出来，本节末尾再点一次收掉。 */
    const h1 = await hold('.composer-row [data-act="sticker"]', 650);
    ok('长按底栏真点命中', h1.ok && h1.hit);
    const m1 = await ev(`(function(){var m=document.querySelector('.cx-barmenu');if(!m)return null;
      var r=m.getBoundingClientRect(),c=document.querySelector('.composer').getBoundingClientRect();
      return {items:[].map.call(m.querySelectorAll('.mm-i'),function(b){return b.dataset.bm}),
        labels:[].map.call(m.querySelectorAll('.mm-i span'),function(s){return s.textContent}),
        fixed:getComputedStyle(m).position,bottom:+r.bottom.toFixed(1),navTop:+c.top.toFixed(1)}})()`);
    ok('长按浮出底栏菜单', !!m1);
    /* 2026-11-29 起菜单是三枚（多了一枚「调整按钮」→ #/barbtn 路由页），
       这里照现码量：恢复常驻显示 / 调整按钮 / 调整面板高度。 */
    ok('出厂收起态菜单＝恢复常驻显示 / 调整按钮 / 调整面板高度',
      !!m1 && JSON.stringify(m1.items) === JSON.stringify(['show', 'layout', 'height']), m1 && m1.items.join(','));
    ok('文案对得上', !!m1 && m1.labels.join('|') === '恢复常驻显示|调整按钮|调整面板高度', m1 && m1.labels.join('|'));
    ok('菜单固定定位在底栏上方', !!m1 && m1.fixed === 'fixed' && m1.bottom <= m1.navTop + 2, m1 && m1.bottom + '/' + m1.navTop);
    const tHeight = await tap('[data-bm="height"]');
    ok('高度档真点命中', tHeight.ok && tHeight.hit);
    ok('老功能没丢：仍进面板高度调整态', await ev(`!!document.querySelector('.cx-panadj')`));
    const tDone = await tap('.cx-panadj [data-a="pad-done"]');
    ok('「好了」收得掉调整条', tDone.ok && !(await ev(`!!document.querySelector('.cx-panadj')`)));

    console.log('\n[D] 真点恢复常驻 → 隐藏 → + 号弹出六枚 → 再恢复');
    /* 长按松手不该顺带触发一次点击（holdPress 自己吞掉）：表情面板必须没被开出来。 */
    ok('长按没有误触表情面板', await ev(`(function(){var p=document.querySelector('#stkPanel');
      return !p || p.hidden})()`));
    await hold('.composer-row [data-act="sticker"]', 650);
    const tShow1 = await tap('[data-bm="show"]');
    ok('「恢复常驻显示」真点命中', tShow1.ok && tShow1.hit);
    const shown = await ev(`(function(){var nav=document.querySelector('.cx-nav:not(.cx-nav-pop)'),pop=document.querySelector('#cxNavPop');
      return {raw:localStorage.getItem(XZ.CX_NAV_HIDE_KEY),key:XZ.cxNavHidden(),
        nav:getComputedStyle(nav).display,pop:getComputedStyle(pop).display,
        plus:document.querySelector('[data-act="image"]').title}})()`);
    ok('恢复态钥匙写 \'0\'（不是删钥匙）', shown.raw === '0' && shown.key === false, String(shown.raw));
    ok('常驻行回到页面', shown.nav !== 'none', shown.nav);
    ok('弹出行收回不残留', shown.pop === 'none', shown.pop);
    ok('「+」文案回插入图片', shown.plus === '插入图片', shown.plus);
    const h2 = await hold('.cx-nav:not(.cx-nav-pop) [data-act="ask"]', 650);
    ok('常驻行长按命中', h2.ok && h2.hit);
    const m2 = await ev(`(function(){var m=document.querySelector('.cx-barmenu');if(!m)return null;
      return {items:[].map.call(m.querySelectorAll('.mm-i'),function(b){return b.dataset.bm}),
        labels:[].map.call(m.querySelectorAll('.mm-i span'),function(s){return s.textContent})}})()`);
    ok('常驻态菜单换成「隐藏这一行」', !!m2 && JSON.stringify(m2.items) === JSON.stringify(['hide', 'layout', 'height']) &&
      m2.labels[0] === '隐藏这一行' && m2.labels[1] === '调整按钮', m2 && m2.labels.join('|'));
    const tHide = await tap('[data-bm="hide"]');
    ok('「隐藏这一行」真点命中', tHide.ok && tHide.hit);
    const hid = await ev(`(function(){var nav=document.querySelector('.cx-nav:not(.cx-nav-pop)'),pop=document.querySelector('#cxNavPop');
      return {raw:localStorage.getItem(XZ.CX_NAV_HIDE_KEY),state:XZ.cxNavHidden(),
        nav:getComputedStyle(nav).display,pop:getComputedStyle(pop).display,
        plus:document.querySelector('[data-act="image"]').title}})()`);
    ok('隐藏态落本机钥匙', hid.raw === '1' && hid.state === true, hid.raw);
    ok('常驻行真藏起来（computed）', hid.nav === 'none', hid.nav);
    ok('弹出行没跟着乱冒', hid.pop === 'none', hid.pop);
    ok('「+」文案换成更多功能', hid.plus === '更多功能', hid.plus);
    const tPlus = await tap('.composer-row [data-act="image"]');
    ok('第一行「+」真点命中', tPlus.ok && tPlus.hit);
    const opened = await ev(`(function(){var pop=document.querySelector('#cxNavPop');
      return {disp:getComputedStyle(pop).display,n:pop.querySelectorAll('button').length,
        bs:[].map.call(pop.querySelectorAll('button'),function(b){var r=b.getBoundingClientRect();
          return {x:+(r.left+r.width/2).toFixed(1),y:+(r.top+r.height/2).toFixed(1)}})}})()`);
    ok('「+」请出上方那一行', opened.disp !== 'none', opened.disp);
    ok('请出来的正好七枚', opened.n === 7, String(opened.n));
    const ox = opened.bs.map(b => b.x), oy = opened.bs.map(b => b.y);
    ok('七枚同一行（y 齐）', ox.length === 7 && Math.max(...oy) - Math.min(...oy) < 0.6);
    ok('七枚从左到右等分（x 递增）', ox.length === 7 && ox.every((x, i) => i === 0 || x > ox[i - 1]), ox.join('/'));
    /* 2026-11-28 用户实报：这一行请出来后点屏幕别处收不掉。判据两条：
       底栏里点（输入框）不许收（否则一碰就闪），聊天区点一下必须收。 */
    const tIn = await tap('#cxInput');
    ok('反向：点底栏输入框，弹出行不跟着收', tIn.ok && await ev(`(function(){var p=document.querySelector('#cxNavPop');return !!p && !p.hidden})()`));
    const tBlank = await tap('#chatScroll');
    ok('点聊天区空白真点命中', tBlank.ok && tBlank.hit);
    ok('点聊天区收掉弹出行（用户报的那条）', await ev(`(function(){var p=document.querySelector('#cxNavPop');return !!p && p.hidden})()`));
    const tPlus2 = await tap('.composer-row [data-act="image"]');
    ok('再点「+」又请出来', tPlus2.ok && tPlus2.hit && await ev(`(function(){var p=document.querySelector('#cxNavPop');return !!p && !p.hidden})()`));
    const tTake = await tap('#cxNavPop [data-act="takeout"]');
    ok('弹出行的外卖真点命中', tTake.ok && tTake.hit);
    ok('弹出行按钮活着：真开外卖面板', await ev(`!!document.querySelector('#takeoutPanel') && !document.querySelector('#takeoutPanel').hidden`));
    const tTake2 = await tap('#cxNavPop [data-act="takeout"]');
    ok('再点一次收掉面板', tTake2.ok && !(await ev(`!!document.querySelector('#takeoutPanel') && !document.querySelector('#takeoutPanel').hidden`)));
    const h3 = await hold('.cx-nav-pop [data-act="ask"]', 650);
    ok('收纳态长按弹出行命中', h3.ok && h3.hit);
    const m3 = await ev(`(function(){var m=document.querySelector('.cx-barmenu');if(!m)return null;
      return {items:[].map.call(m.querySelectorAll('.mm-i'),function(b){return b.dataset.bm}),
        labels:[].map.call(m.querySelectorAll('.mm-i span'),function(s){return s.textContent})}})()`);
    ok('收纳态菜单换成「恢复常驻显示」', !!m3 && JSON.stringify(m3.items) === JSON.stringify(['show', 'layout', 'height']) &&
      m3.labels[0] === '恢复常驻显示' && m3.labels[1] === '调整按钮', m3 && m3.labels.join('|'));
    const tShow2 = await tap('[data-bm="show"]');
    ok('「恢复常驻显示」真点命中', tShow2.ok && tShow2.hit);
    const restored = await ev(`(function(){var nav=document.querySelector('.cx-nav:not(.cx-nav-pop)'),pop=document.querySelector('#cxNavPop');
      return {raw:localStorage.getItem(XZ.CX_NAV_HIDE_KEY),nav:getComputedStyle(nav).display,pop:getComputedStyle(pop).display}})()`);
    ok('恢复后钥匙是 \'0\'', restored.raw === '0', String(restored.raw));
    ok('常驻行回到页面', restored.nav !== 'none', restored.nav);
    ok('弹出行收回不残留', restored.pop === 'none', restored.pop);

    console.log('\n[E] 反向对照（量具自身不许空转）');
    await ev(`localStorage.setItem(XZ.CX_NAV_HIDE_KEY,'1');true`);
    await nav();
    await ev(`(function(){var s=document.createElement('style');s.id='revStyle';
      s.textContent='.cx .cx-nav[hidden]{display:flex!important}';document.head.appendChild(s);return true})()`);
    const revDisp = await ev(`getComputedStyle(document.querySelector('.cx-nav:not(.cx-nav-pop)')).display`);
    ok('反向①：摘掉 [hidden] 规则后常驻行必须重新露出来', revDisp !== 'none', revDisp);
    await ev(`(function(){var s=document.getElementById('revStyle');if(s)s.remove();return true})()`);
    const backDisp = await ev(`getComputedStyle(document.querySelector('.cx-nav:not(.cx-nav-pop)')).display`);
    ok('反向①复位：规则回去又藏住', backDisp === 'none', backDisp);
    /* 反向②在**出厂态**做：只有收起态菜单里才有「恢复常驻显示」。
       先把钥匙摘掉刷新回来，再把落账函数换成空壳，真点后钥匙必须仍是空的。 */
    await ev(`(function(){localStorage.removeItem(XZ.CX_NAV_HIDE_KEY);return true})()`);
    await nav();
    await ev(`(function(){window.__realNavSet=XZ.cxNavSetHidden;XZ.cxNavSetHidden=function(){return false};return true})()`);
    await hold('.composer-row [data-act="sticker"]', 650);
    const tStub = await tap('[data-bm="show"]');
    const stubRaw = await ev(`localStorage.getItem(XZ.CX_NAV_HIDE_KEY)`);
    ok('反向②：落账函数换空壳后真点必须检出不落账', tStub.ok && tStub.hit && stubRaw === null, String(stubRaw));
    await ev(`(function(){XZ.cxNavSetHidden=window.__realNavSet;return true})()`);
    await nav();

    ok('控制台无 error', errors.length === 0, errors.slice(0, 2).join(' | '));
    console.log('\n—— ' + pass + ' PASS / ' + fail + ' FAIL ——');
  } catch (e) {
    console.error('\n量具异常：', e && (e.stack || e.message || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exitCode = fail ? 1 : 0;
})();
