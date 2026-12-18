/* ===========================================================
   _smoke_stk_scroll.cjs — 表情面板：翻到哪儿记住哪儿 ＋ 真图整张不裁
   跑法：node tools/_smoke_stk_scroll.cjs（自起 8801 server）
         XZ_SERVE=dist node tools/_smoke_stk_scroll.cjs（量构建产物，需先 npm run build；
         静态检查永远读源码，dist 只换服务目录）

   背景（2026-12-06 用户两条口径）：
   1.「点击了发送表情包，每次打开表情包页面没有显示上次翻到的位置」
     → 面板每次重画是整块 innerHTML 重建、收起（hidePanels）还会连内容一起清，
       .stk-body 的 scrollTop 从来没有一处记账——重开就回到最顶上。
       现在按「书|类|组（或架子）」各记一格，重画/收起/重开/换页回来都接上。
   2.「表情包里已收藏的表情包，比例会莫名其妙被截断」
     → 面板真图格是 aspect-ratio:1/1 ＋ object-fit:cover，竖长/横宽的表情一进格
       就被裁掉大半。现在改成 contain（与聊天气泡、我的管理器、搜索结果同一口径）：
       格子仍是方的，图按自己的比例缩进去，整张都在。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8801;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-stkscroll-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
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
const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== 源码检查 ===');
  const srcCode = SRC.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('stkMemo 带一份「屏 → 滚动像素」的账', /var stkMemo = \{ book:[\s\S]{0,80}scroll: \{\} \}/.test(srcCode));
  ok('三个小口都在（键 / 记账 / 接上）',
    /function stkScrollKey\(\)/.test(srcCode) && /function stkScrollSave\(\)/.test(srcCode) && /function stkScrollRestore\(\)/.test(srcCode));
  ok('记账认「此刻画的那一屏」（stkKey），不拿重画时的新状态顶',
    /var stkKey = '';/.test(srcCode) && /if \(!b \|\| !stk \|\| !stkKey \|\| !b\.clientHeight\) return;/.test(srcCode));
  ok('paintStickers 重画前先记账', /if \(!p\.hidden\) stkScrollSave\(\);/.test(srcCode));
  ok('paintStickers 画完记下这一屏并接上位置',
    /stkKey = stkScrollKey\(\);[\s\S]{0,140}if \(!p\.hidden\) stkScrollRestore\(\);/.test(srcCode));
  ok('hidePanels 清内容之前先记账（收起/发完都要接得上）',
    /function hidePanels\(\) \{[\s\S]{0,600}try \{ stkScrollSave\(\); \} catch \(e\) \{\}/.test(srcCode));
  ok('toggleStickers 展开之后补一次还原（画的那一拍还量不到高）',
    /syncStkChips\(p, 0\);[\s\S]{0,220}stkScrollRestore\(\);/.test(srcCode));
  ok('纸卡（半屏）里开合也记账/还原',
    /function bigPadStkClose\(\) \{[\s\S]{0,240}try \{ stkScrollSave\(\); \}/.test(srcCode) &&
    /try \{ fitThingCells\(p\); \} catch \(e\) \{\}[\s\S]{0,160}try \{ stkScrollRestore\(\); \}/.test(srcCode));

  /* CSS：contain 那条必须在 cover 那条之后（同特异性靠后覆盖） */
  const coverAt = CSS.lastIndexOf('.stk.p img{display:block;width:100%;height:100%;object-fit:cover');
  const containAt = CSS.lastIndexOf('.stk.p img{object-fit:contain}');
  ok('面板真图改成 contain，并写在 cover 之后', coverAt > 0 && containAt > coverAt, 'cover@' + coverAt + ' contain@' + containAt);

  /* XZ_SERVE=dist：服务目录换 dist，判据一条不改（源码检查仍读 js/ 与 css/）。 */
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
      throw new Error('导航超时');
    };
    const stkOpen = () => ev(`(function(){var p=document.querySelector('#stkPanel'); return !!p && !p.hidden && p.clientHeight > 0;})()`);
    const openStk = async () => {
      if (await stkOpen()) return;
      await ev(`document.querySelector('.cx-sticker[data-act="sticker"]').click()`);
      await sleep(350);
    };
    const bodyTop = () => ev(`(function(){var b=document.querySelector('#stkPanel .stk-body'); return b?Math.round(b.scrollTop):-1;})()`);
    const setTop = (n) => ev(`(function(){var b=document.querySelector('#stkPanel .stk-body'); if(!b) return -1; b.scrollTop=${n}; return Math.round(b.scrollTop);})()`);
    const clickChipByName = (nm) => ev(`(function(){
      var b=Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).find(function(x){return x.textContent.indexOf(${JSON.stringify(nm)})===0;});
      if(!b) return false; b.click(); return true;
    })()`);

    /* 开屏公告（.hello，body 级 z110）会盖在面板上：动手前先点掉/摘掉。 */
    const sweepHello = async () => {
      for (let i = 0; i < 12; i++) { if (await ev(`!!document.querySelector('.hello')`)) break; await sleep(120); }
      if (await ev(`!!document.querySelector('.hello-ok, .hello-x')`)) {
        await ev(`(function(){ var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x'); if(x) x.click(); return 1; })()`);
        await sleep(220);
      }
      await ev(`(function(){ var hs=document.querySelectorAll('.hello, .hello-ov, .hello-note'); for(var i=0;i<hs.length;i++)hs[i].remove(); return 1; })()`);
    };

    console.log('\n=== 造局面 ===');
    await nav();
    await sweepHello();
    /* 卡片内容必须**各不相同**才落得进库（同内容会被 addCards 去重），而 data URL 带
       `#frag` 在 <img> 里解不开（会画成破图）——所以把序号写进 SVG 自己的文字里。 */
    const seeded = await ev(`(function(){
      function svg(w, h, tag) {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
          '<rect width="100%" height="100%" fill="#cfe"/>' +
          '<text x="4" y="20" font-size="14">' + tag + '</text></svg>');
      }
      var g = XZ.newGroup({ name: '猫猫', category: '表情包', scope: 'public' });
      var a = [];
      for (var i = 0; i < 18; i++) a.push(svg(80, 240, 'T' + i));
      for (var j = 0; j < 18; j++) a.push(svg(240, 80, 'W' + j));
      a.push(svg(80, 240, 'TALL'));
      a.push(svg(240, 80, 'WIDE'));
      XZ.addCards(g.id, a);
      var g2 = XZ.newGroup({ name: '柴犬', category: '表情包', scope: 'public' });
      XZ.addCards(g2.id, [svg(80, 240, 'INU'), svg(240, 80, 'INU-W')]);
      XZ.stkFavAdd(XZ.contactId(), 'like', { t: svg(80, 240, 'TALL'), cat: '表情包', book: 'public' });
      XZ.stkFavAdd(XZ.contactId(), 'like', { t: svg(240, 80, 'WIDE'), cat: '表情包', book: 'public' });
      XZ.touch();
      return { n: a.length };
    })()`);
    ok('一组 38 张、另一组 2 张（够滚）', seeded && seeded.n === 38, JSON.stringify(seeded));
    await sleep(300);
    await openStk();
    ok('面板真开着、量得到高度', await stkOpen());

    console.log('\n=== A. 真图整张不裁（格子仍方） ===');
    const pic = await ev(`(function(){
      var b = document.querySelector('#stkPanel .stk-body .stk.p');
      if (!b) return null;
      var img = b.querySelector('img'), r = b.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), fit: getComputedStyle(img).objectFit,
        nat: img.naturalWidth + 'x' + img.naturalHeight };
    })()`);
    ok('真图格用 contain（整张都在，不裁）', !!pic && pic.fit === 'contain', JSON.stringify(pic));
    ok('格子仍是方的（一行几列不跳版）', !!pic && Math.abs(pic.w - pic.h) <= 1, pic && (pic.w + 'x' + pic.h));
    const tallFit = await ev(`(function(){
      var bs = Array.from(document.querySelectorAll('#stkPanel .stk-body .stk.p'));
      var b = bs.find(function(x){ var i=x.querySelector('img'); return i && i.naturalHeight > i.naturalWidth; });
      if (!b) return 'no-tall';
      var img = b.querySelector('img');
      return getComputedStyle(img).objectFit + '|' + img.naturalWidth + 'x' + img.naturalHeight;
    })()`);
    ok('竖长的那张也是 contain（旧版 cover 会裁掉上下大半）', tallFit === 'contain|80x240', String(tallFit));

    console.log('\n=== B. 翻到哪儿记住哪儿 ===');
    const maxTop = await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body'); return Math.round(b.scrollHeight - b.clientHeight);})()`);
    ok('内容比面板长（能滚）', maxTop >= 80, 'max=' + maxTop);
    const set60 = await setTop(60);
    ok('先滚到 60', set60 === 60, String(set60));
    await sleep(120);
    await ev(`document.querySelector('#stkPanel [data-act="stk-close"]').click()`);
    await sleep(250);
    ok('收起后面板真的收了', !(await stkOpen()));
    await openStk();
    let t = await bodyTop();
    ok('重开回到 60（旧版回 0）', Math.abs(t - 60) <= 2, String(t));

    /* 直发一张（默认 auto＋输入栏空＝直接发）→ 面板收掉 → 再开 */
    await setTop(60);
    await sleep(120);
    const nMsg = await ev(`document.querySelectorAll('.view.cx .msg').length`);
    await ev(`document.querySelector('#stkPanel .stk-body .stk.p').click()`);
    await sleep(900);
    const nMsg2 = await ev(`document.querySelectorAll('.view.cx .msg').length`);
    ok('点一张真的发出去了（面板随之收起）', nMsg2 > nMsg, nMsg + ' -> ' + nMsg2);
    await openStk();
    t = await bodyTop();
    ok('发完再开还是 60（用户点名的那条）', Math.abs(t - 60) <= 2, String(t));

    /* 切到另一组：那一组自己的位（0）；切回来：60 */
    const toInu = await clickChipByName('柴犬');
    ok('点得到另一组「柴犬」', toInu === true);
    await sleep(300);
    t = await bodyTop();
    ok('从没滚过的组从顶上开始（不把上一组的位错按过来）', t === 0, String(t));
    const backCat = await clickChipByName('猫猫');
    ok('点得回「猫猫」', backCat === true);
    await sleep(300);
    t = await bodyTop();
    ok('切回来还在 60（每组各记一格）', Math.abs(t - 60) <= 2, String(t));

    /* 架子是另一屏：自己的账 */
    await ev(`document.querySelector('#stkPanel [data-shelf="like"]').click()`);
    await sleep(300);
    t = await bodyTop();
    ok('【喜欢】架子从顶上开始（不与组的位混用）', t === 0, String(t));
    const nLike = await ev(`document.querySelectorAll('#stkPanel .stk-body .stk.p').length`);
    ok('【喜欢】里那两张是 contain', await ev(`(function(){
      var bs=Array.from(document.querySelectorAll('#stkPanel .stk-body .stk.p'));
      return bs.length>0 && bs.every(function(b){var i=b.querySelector('img'); return i && getComputedStyle(i).objectFit==='contain';});
    })()`), String(nLike));
    await ev(`document.querySelector('#stkPanel [data-shelf="like"]').click()`);
    await sleep(300);
    t = await bodyTop();
    ok('退回组还在 60', Math.abs(t - 60) <= 2, String(t));

    /* 面板开着时切类再切回来（paintStickers 整块重画） */
    await ev(`(function(){var c=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('颜文字')===0;}); if(c) c.click(); return true;})()`);
    await sleep(250);
    await ev(`(function(){var c=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('表情包')===0;}); if(c) c.click(); return true;})()`);
    await sleep(300);
    t = await bodyTop();
    ok('切类再切回来还在 60（重画不失位）', Math.abs(t - 60) <= 2, String(t));

    /* 离开聊天页再回来 */
    await ev(`XZ.go('home')`);
    await sleep(700);
    await ev(`XZ.go('chuanxun')`);
    await sleep(900);
    await sweepHello();
    await openStk();
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).find(function(x){return x.textContent.indexOf('猫猫')===0;}); if(b)b.click(); return true;})()`);
    await sleep(400);
    t = await bodyTop();
    ok('换页回来再开面板还接得上 60（这一路原本整块丢掉）', Math.abs(t - 60) <= 2, String(t));

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));

    /* XZ_SHOT=1：留一张「竖长表情整张在格子里、面板停在中段」的实拍 */
    if (process.env.XZ_SHOT === '1') {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const dir = path.join(ROOT, '_shots/probe');
      try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
      const fp = path.join(dir, 'stk_scroll_contain_430.png');
      fs.writeFileSync(fp, Buffer.from(shot.result.data, 'base64'));
      console.log('  shot: ' + fp);
    }

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
