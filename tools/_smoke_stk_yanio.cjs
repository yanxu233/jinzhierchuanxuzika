/* ===========================================================
   _smoke_stk_yanio.cjs — 表情包面板：序字卡版式（书册/分类玻璃胶囊 · 分组 chips · 网格）＋ 大 emoji · 发送后关闭
   跑法：node tools/_smoke_stk_yanio.cjs（自起 8793 server）

   背景（2026-11-18 用户点名）：
   · 2026-12-20 用户：「为什么表情包功能页面ui设计的和yanio一模一样了，没有根据序字卡ui做设计」→
     撤掉 yanio 式左分类竖轨／居中标题，改回序字卡单列玻璃胶囊版式（v480），两枚偏好交互不变。
   1. 公用一张「图片」类都没有，页签还占着一格能点＝莫名其妙 →
      空类不渲染页签；整本书空了才整排收起。
   2. 一类多组时全部堆着平铺，没有分组切换 →
      照拍一拍面板同款 chips：点哪组看哪组，点卡直接当消息发出。
   3. 反向对照：点「专属」不许被弹回「公用」——
      旧 pickStickerTab 从公用开始扫，专属缺当前类就弹回去（顺手修）。
   4. 2026-12-05：颜文字/emoji 只有一组时也要摆组名 chip（旧版 many 判据整排消失）。
      反向对照＝一组都没有的类不摆、多组时点哪组看哪组仍成立。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8793;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-stkyanio-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

const SRC = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const SRC_STK = fs.readFileSync(path.join(ROOT, 'js/stickers.js'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  console.log('\n=== 源码检查 ===');
  const srcCode = SRC.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('有组就摆 chips（单组也在）', /var haveGroups = groups\.length > 0;[\s\S]{0,80}var groupChips = haveGroups \?/.test(srcCode));
  ok('chips 整排也按有组判据', /var chips = \(canFav \|\| haveGroups\)/.test(srcCode));
  ok('旧「多组才摆」判据已退场', !/var groupChips = many \?/.test(srcCode) && !/var chips = \(canFav \|\| many\)/.test(srcCode));
  const stkCode = SRC_STK.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('面板浏览口径不再用 TA 的 groupUsable 挡组',
    /if \(includeOff\) \{[\s\S]{0,420}if \(scope === 'own' && \(g\.contactId \|\| ''\) !== id\) return;[\s\S]{0,60}\} else if \(!XZ\.groupUsableFor\(g, id\)\) return;/.test(stkCode));
  ok('取数仍带 off 标记给面板提示', /off: !!g\.off,/.test(stkCode));
  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: SERVE, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      const dbg = await ev(`location.href + ' :: XZ=' + typeof window.XZ + ' :: view=' + !!document.querySelector('.view.cx')`).catch(e => 'ev失败: ' + e.message);
      throw new Error('导航超时 :: ' + dbg);
    };

    const openStk = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(300);
    };
    const catsTxt = () => ev(`Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).map(function(b){return b.textContent;}).join(' | ')`);
    const chipsTxt = () => ev(`Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip')).map(function(b){return b.textContent;}).join(' | ')`);
    const picsTxt = () => ev(`Array.from(document.querySelectorAll('#stkPanel .stk-body [data-pic]')).map(function(b){return b.getAttribute('data-pic');}).join(' | ')`);
    const textsTxt = () => ev(`Array.from(document.querySelectorAll('#stkPanel .stk-body [data-t]')).map(function(b){return b.getAttribute('data-t');}).join(' | ')`);
    const onBook = () => ev(`(function(){var b=document.querySelector('#stkPanel .stk-books button.on');return b?b.textContent:'';})()`);


    const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    console.log('\n=== 静态检查 ===');
    ok('JS 有发送后关闭偏好接口', /XZ\.STK_AUTO_KEY = 'xuzika-stk-autoclose'/.test(srcCode) &&
      /XZ\.stkAutoClose = function/.test(srcCode) && /XZ\.stkAutoCloseSet = function/.test(srcCode));
    ok('JS 有大 emoji 偏好接口', /XZ\.STK_BIG_KEY = 'xuzika-stk-big'/.test(srcCode) &&
      /XZ\.stkBigEmoji = function/.test(srcCode) && /XZ\.stkBigEmojiSet = function/.test(srcCode));
    ok('sendSticker 只对 emoji 标 big（颜文字固定正常气泡）', /if \(cat === 'emoji' && XZ\.stkBigEmoji && XZ\.stkBigEmoji\(\)\) extra\.big = 1;/.test(srcCode));
    ok('sendPic/sendSticker 按偏好决定关面板', /if \(!XZ\.stkAutoClose \|\| XZ\.stkAutoClose\(\)\) hidePanels\(\)/.test(srcCode));
    ok('渲染按 m.big 且 g === thing（emoji）才出 big-emoji', /var bigCls = \(m\.big && g === 'thing'\) \? ' big-emoji' : '';/.test(srcCode));
    ok('CSS v480 序字卡版式：单列主区 + 书册/分类玻璃胶囊 + 双开关 + 大 emoji',
      /v480 · 表情包面板按序字卡 UI 重排/.test(cssSrc) &&
      /\.stk-panel \.stk-main\{display:flex;flex-direction:column/.test(cssSrc) &&
      /\.stk-panel \.stk-side > \.stk-books\{/.test(cssSrc) &&
      /\.stk-panel \.stk-side > \.stk-cats\{/.test(cssSrc) &&
      /\.stk-panel \.stk-big/.test(cssSrc) &&
      /\.stk-panel \.stk-auto/.test(cssSrc) &&
      /\.msg \.msg-bubble\.stk\.big-emoji\{/.test(cssSrc));
    ok('JS 不再渲染 yanio 式左分类竖轨', !/stk-rail/.test(srcCode) && !/class="stk-title"/.test(srcCode));

    console.log('\n=== 运行期 ===');
    await nav();
    await ev(`(function(){
      function mk(name, cat, tag, n){
        var g = XZ.newGroup({ name: name, category: cat, scope: 'public' });
        var a = []; for (var i = 1; i <= n; i++) a.push(tag + i);
        XZ.addCards(g.id, a); return g;
      }
      mk('小表情', '颜文字', '( ˘ ω ˘ )测试', 3);
      mk('物件', 'emoji', '🙂', 3);
      mk('猫猫', '表情包', 'f:', 2);
      XZ.touch(); return true;
    })()`);
    await sleep(250);
    await openStk();
    ok('面板开着', await ev(`!document.querySelector('#stkPanel').hidden`));

    const lay = await ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var main=p.querySelector('.stk-main'), side=p.querySelector('.stk-side');
      var cats=Array.from(p.querySelectorAll('.stk-cats button'));
      var auto=p.querySelector('.stk-hd .stk-auto');
      var rr=cats.map(function(b){var r=b.getBoundingClientRect();return {t:b.textContent.trim(),l:Math.round(r.left),r:Math.round(r.right),t0:Math.round(r.top),b:Math.round(r.bottom)};});
      var bk=p.querySelector('.stk-books');
      return {
        hasMain: !!main && getComputedStyle(main).display === 'flex' && getComputedStyle(main).flexDirection === 'column',
        noRail: !p.querySelector('.stk-rail'),
        sideLeft: side ? Math.round(side.getBoundingClientRect().left) : -1,
        cats: rr,
        booksInSide: !!side && !!side.querySelector('.stk-books'),
        catsInSide: !!side && !!side.querySelector('.stk-cats'),
        booksW: bk ? Math.round(bk.getBoundingClientRect().width) : 0,
        autoTxt: auto ? auto.textContent : '',
        autoOn: auto ? auto.classList.contains('on') : false,
        modeInHd: !!p.querySelector('.stk-hd .stk-mode'),
        titleInHd: !!p.querySelector('.stk-hd .stk-t')
      };
    })()`);
    ok('主区是单列纵向（序字卡面板式，不再左右两栏）', lay.hasMain && lay.sideLeft >= 0, JSON.stringify({hasMain:lay.hasMain,sideLeft:lay.sideLeft}));
    ok('没有 yanio 式左分类竖轨（反向对照）', lay.noRail === true);
    ok('分类页签横着排（第二枚在第一枚右边）', lay.cats.length >= 3 && lay.cats.every(function(c, i, a){ return !i || c.l >= a[i-1].r - 1; }), JSON.stringify(lay.cats));
    ok('书册/分类页签都在主区内、书册铺满一条', lay.booksInSide && lay.catsInSide && lay.booksW > 200, 'booksW=' + lay.booksW);
    ok('顶栏左侧有标题、右侧有发送后关闭（默认开）', lay.titleInHd && /发送后关闭/.test(lay.autoTxt) && lay.autoOn, lay.autoTxt);
    ok('档位钮仍在顶栏', lay.modeInHd);

    /* 切到 emoji：抬头出现「小气泡」开关 */
    await ev(`(function(){
      var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.dataset.cat==='emoji';});
      b.click(); return true;
    })()`);
    await sleep(220);
    ok('emoji 类抬头有「小气泡」开关', await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-hd .stk-big');
      return !!b && b.textContent === '小气泡' && !b.classList.contains('on');
    })()`));
    ok('表情包类不显示大 emoji 开关（反向对照）', await ev(`(function(){
      var c=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.dataset.cat==='表情包';});
      c.click(); return true;
    })()`) && (await sleep(180), await ev(`!document.querySelector('#stkPanel .stk-hd .stk-big')`)));

    /* 切回 emoji，开大表情：落 localStorage 且重画后仍是大表情 */
    await ev(`(function(){
      var c=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.dataset.cat==='emoji';});
      c.click(); return true;
    })()`);
    await sleep(180);
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-big').click()`);
    await sleep(180);
    const bigState = await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-hd .stk-big');
      return { txt:b.textContent, on:b.classList.contains('on'), key:localStorage.getItem('xuzika-stk-big'), api:XZ.stkBigEmoji() };
    })()`);
    ok('点一下变「大表情」并落本机键', bigState.txt === '大表情' && bigState.on && bigState.key === '1' && bigState.api === true, JSON.stringify(bigState));

    /* 点一张 emoji：消息带 big:1；默认发送后关闭（面板收起） */
    const n0 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    await ev(`document.querySelector('#stkPanel .stk-body [data-t]').click()`);
    await sleep(260);
    const sent1 = await ev(`(function(){
      var c=XZ.chat(XZ.contactId()), ms=c.msgs;
      var m=ms[ms.length-1];
      var bubble=document.querySelector('.msg.msg-out .msg-bubble.stk.big-emoji');
      var cs=bubble?getComputedStyle(bubble):null;
      return { n:ms.length, kind:m&&m.kind, big:m&&m.big, text:m&&m.text,
        panelHidden:document.querySelector('#stkPanel').hidden,
        bubble:!!bubble, fs:cs?cs.fontSize:'', bg:cs?cs.backgroundColor:'', bgi:cs?cs.backgroundImage:'' };
    })()`);
    ok('大表情发送：消息带 big:1', sent1.n === n0 + 1 && sent1.kind === 'sticker' && sent1.big === 1, JSON.stringify(sent1));
    ok('默认发送后关闭：面板收起', sent1.panelHidden === true);
    ok('大表情渲染：.big-emoji 64px 且无气泡底', sent1.bubble && sent1.fs === '64px' && (sent1.bgi === 'none' || sent1.bgi === '') && /rgba\(0, 0, 0, 0\)|transparent/.test(sent1.bg), JSON.stringify(sent1));

    /* 关掉发送后关闭：再发一张 → 面板留着；关大表情 → 消息不带 big、没有 big-emoji 气泡 */
    await openStk();
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-big').click()`); /* 回小气泡 */
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-auto').click()`);
    await sleep(180);
    const autoState = await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-hd .stk-auto');
      return { txt:b.textContent, on:b.classList.contains('on'), key:localStorage.getItem('xuzika-stk-autoclose'), api:XZ.stkAutoClose() };
    })()`);
    ok('发送后关闭可关：变「发送后保持」并落本机键', autoState.txt === '发送后保持' && !autoState.on && autoState.key === '0' && autoState.api === false, JSON.stringify(autoState));
    const n1 = await ev(`XZ.chat(XZ.contactId()).msgs.length`);
    await ev(`document.querySelector('#stkPanel .stk-body [data-t]').click()`);
    await sleep(260);
    const sent2 = await ev(`(function(){
      var c=XZ.chat(XZ.contactId()), ms=c.msgs, m=ms[ms.length-1];
      return { n:ms.length, kind:m&&m.kind, big:m&&m.big,
        panelHidden:document.querySelector('#stkPanel').hidden,
        bigBubble:!!document.querySelector('.msg.msg-out .msg-bubble.stk.big-emoji') };
    })()`);
    ok('关掉后发送：小气泡消息不带 big', sent2.n === n1 + 1 && sent2.kind === 'sticker' && !sent2.big);
    ok('关掉后发送：面板保持打开', sent2.panelHidden === false);

    /* 320 窄屏：书册/分类/正文都在卡内、无横向溢出 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 1, mobile: false });
    await sleep(220);
    const narrow = await ev(`(function(){
      var p=document.querySelector('#stkPanel'); if(!p || p.hidden) return null;
      var pr=p.getBoundingClientRect();
      var side=p.querySelector('.stk-side'), bk=side && side.querySelector('.stk-books'), ct=side && side.querySelector('.stk-cats');
      var all=[side, bk, ct].filter(Boolean).every(function(el){
        var r=el.getBoundingClientRect();
        return r.left >= pr.left - 1 && r.right <= pr.right + 1;
      });
      return { all:all, scroll:p.scrollWidth, client:p.clientWidth, booksW: bk?Math.round(bk.getBoundingClientRect().width):0,
        bodyH: p.querySelector('.stk-body')?Math.round(p.querySelector('.stk-body').getBoundingClientRect().height):0 };
    })()`);
    ok('320 窄屏：书册/分类都在卡内、无横向溢出、正文有高度', !!narrow && narrow.all && narrow.scroll <= narrow.client + 2 && narrow.bodyH >= 40, JSON.stringify(narrow));
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.kill();
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('ERR', e && e.stack || e); process.exit(1); });
