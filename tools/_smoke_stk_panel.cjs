/* ===========================================================
   _smoke_stk_panel.cjs — 表情包面板（空类不摆页签 ＋ 分组 chips）
   跑法：node tools/_smoke_stk_panel.cjs（自起 8792 server）

   背景（2026-11-18 用户点名）：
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
const PORT_HTTP = 8792;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-stkpanel-' + Date.now());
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
  const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('v510 抬头开关选中态改浅色纸面（不再墨黑）',
    /v510 · 表情包抬头/.test(CSS) &&
    /\.stk-panel \.stk-auto\.on,\s*\n\.stk-panel \.stk-big\.on\{[^}]*background-color:var\(--paper\)[^}]*color:var\(--text\)/.test(CSS));
  /* 2026-12-24 性能：每格不再各挂 backdrop-filter（v523 专用块，无模糊）＋ emoji 格去 filter ＋ 真图分批取字节 */
  ok('v525 表情格不再进全站玻璃名单（格内不挂 backdrop-filter）',
    /v525（2026-12-24）表情面板每格不再各自 backdrop-filter/.test(CSS) &&
    !/\.paper-peek \.paper-peek-in, \.stk-panel \.stk,/.test(CSS) &&
    /html\[data-glass="1"\] \.stk-panel \.stk\{[^}]*background-color: color-mix[^}]*\}/.test(CSS) &&
    !/html\[data-glass="1"\] \.stk-panel \.stk\{[^}]*backdrop-filter/.test(CSS));
  ok('emoji 格不再每格套 CSS filter（.stk.thing 无 filter）', !/\.stk\.thing\{[^}]*filter:/.test(CSS));
  ok('真图取字节按代次分批（stkImgGen + MAX=4）+ 缩略图/窗口加载',
    /var gen = \+\+stkImgGen/.test(srcCode) &&
    /var queue = \[\], inflight = 0, MAX = 4;/.test(srcCode) &&
    /stkThumbOf\(it\.ref, it\.key\)/.test(srcCode) &&
    /stkImgIO = new IntersectionObserver/.test(srcCode) &&
    !/decoding="async" data-ref=/.test(SRC) &&
    /<img alt="" data-ref=/.test(SRC));
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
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

    console.log('\n=== 表情包面板（空类隐藏 ＋ 分组 chips ＋ 切书不弹回） ===');
    await nav();

    ok('表情包入口只在第一行', await ev(`(function(){
      var b=document.querySelector('[data-act="sticker"]');
      return !!b && !!b.closest('.composer-row') && document.querySelectorAll('[data-act="sticker"]').length===1;
    })()`));
    ok('表情包位于话筒与发送键之前', await ev(`(function(){
      var b=document.querySelector('.cx-sticker'), m=document.querySelector('.cx-mic'), s=document.querySelector('#cxSend');
      return !!(b&&m&&s&&b.compareDocumentPosition(m)&Node.DOCUMENT_POSITION_FOLLOWING&&b.compareDocumentPosition(s)&Node.DOCUMENT_POSITION_FOLLOWING);
    })()`));
    ok('第二行保留其余五枚', await ev(`(function(){
      var a=Array.from(document.querySelectorAll('.cx-nav:not(.cx-nav-pop) button')).map(function(b){return b.dataset.act;});
      return JSON.stringify(a)===JSON.stringify(['cards','gift','takeout','rp','ask']);
    })()`));
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='测试';i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    /* 2026-11-29 语音可搬后：语音不再被 visibility:hidden 藏掉，改成发送键盖在它那一格
       （同槽位、pointer-events:none）——视觉效果还是「有字时话筒变发送」。 */
    ok('输入文字后表情包仍在、发送键盖住话筒那一格', await ev(`(function(){
      var m=document.querySelector('.cx-mic'), s=document.querySelector('#cxSend');
      if(!m||!s) return false;
      var mr=m.getBoundingClientRect(), sr=s.getBoundingClientRect();
      return getComputedStyle(document.querySelector('.cx-sticker')).display!=='none' &&
        getComputedStyle(s).display!=='none' && getComputedStyle(s).visibility==='visible' &&
        Math.abs((mr.left+mr.width/2)-(sr.left+sr.width/2))<5 &&
        Math.abs((mr.top+mr.height/2)-(sr.top+sr.height/2))<5 &&
        getComputedStyle(m).pointerEvents==='none';
    })()`));
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);

    /* -- 造局面（2026-11-20 出厂即空库：g-face / g-thing 不再出厂自带，得自建）。
          补 颜文字/emoji 各一组（都只一组，配后面「单组也摆组名」的断言）、
          两组公用「表情包」（模拟导入的 561 张），「图片」类**故意留空** -- */
    await ev(`(function(){
      function mk1(name, cat, tag, n){
        var g = XZ.newGroup({ name: name, category: cat, scope: 'public' });
        var a = []; for (var i = 1; i <= n; i++) a.push(tag + i);
        XZ.addCards(g.id, a);
        return g;
      }
      mk1('小表情', '颜文字', '( ˘ ω ˘ )测试', 6);
      mk1('物件', 'emoji', '🌫', 8);
      XZ.newGroup({ name: '猫猫', category: '表情包', scope: 'public' });
      var g1 = XZ.groups().filter(function(g){return g.name==='猫猫';})[0];
      XZ.addCards(g1.id, ['cat-lu-1', 'cat-lu-2', 'cat-lu-3']);
      XZ.newGroup({ name: '柴犬', category: '表情包', scope: 'public' });
      var g2 = XZ.groups().filter(function(g){return g.name==='柴犬';})[0];
      XZ.addCards(g2.id, ['doge-a', 'doge-b']);
      XZ.touch();
      return true;
    })()`);
    await sleep(250);

    await openStk();
    ok('面板开着', await ev(`!document.querySelector('#stkPanel').hidden`));

    /* 抬头「发送后关闭」选中态要跟书册/分类页签同一副浅色纸面（2026-12-24 用户圈图：
       圈里那枚墨黑胶囊不符合整站 UI）。只认浏览器算出来的颜色，不看源码猜。 */
    const onPill = () => ev(`(function(){
      function cs(el){var s=getComputedStyle(el);return {bg:s.backgroundColor,color:s.color,fw:s.fontWeight};}
      var auto=document.querySelector('#stkPanel .stk-auto.on');
      var book=document.querySelector('#stkPanel .stk-books button.on');
      var cat=document.querySelector('#stkPanel .stk-cats button.on');
      if(!auto||!book||!cat) return null;
      return {auto:cs(auto),book:cs(book),cat:cs(cat),text:auto.textContent.trim()};
    })()`);
    const p0 = await onPill();
    ok('「发送后关闭」选中态＝书册/分类页签同款纸面底', !!p0 && p0.auto.bg === p0.book.bg && p0.auto.bg === p0.cat.bg, JSON.stringify(p0));
    ok('「发送后关闭」选中字色/字重跟书册页签一致', !!p0 && p0.auto.color === p0.book.color && p0.auto.fw === '600', JSON.stringify(p0 && {auto:p0.auto,book:p0.book}));
    ok('「发送后关闭」不再是墨黑底（纸面底亮于字色）', !!p0 && (function(){
      const rgb = s => (s.match(/\d+(\.\d+)?/g) || []).map(Number);
      const a = rgb(p0.auto.bg), b = rgb(p0.auto.color);
      if (a.length < 3 || b.length < 3) return false;
      return (a[0]*.299+a[1]*.587+a[2]*.114) > (b[0]*.299+b[1]*.587+b[2]*.114);
    })(), p0 && p0.auto.bg + ' / ' + p0.auto.color);
    await ev(`document.querySelector('#stkPanel .stk-auto').click(); true`);
    await sleep(150);
    ok('点一下切到「发送后保持」：褪回普通胶囊（不再点亮）', await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-auto');
      return b.textContent.trim()==='发送后保持' && !b.classList.contains('on') && b.getAttribute('aria-pressed')==='false';
    })()`));
    await ev(`document.querySelector('#stkPanel .stk-auto').click(); true`);
    await sleep(150);
    ok('再点一下回「发送后关闭」：又是和书册页签同底的纸面选中态', await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-auto');
      var book=document.querySelector('#stkPanel .stk-books button.on');
      return b.textContent.trim()==='发送后关闭' && b.classList.contains('on') && !!book &&
        getComputedStyle(b).backgroundColor===getComputedStyle(book).backgroundColor &&
        getComputedStyle(b).color===getComputedStyle(book).color;
    })()`));

    /* 顶栏窄屏回归（G100 393px 报文字越界）：逐项量盒子，不靠截图猜。
       模式钮、管理、收起与三本书全是不可收缩件，任何一项越过卡片边或
       互相重叠都算红；四种宽度 × 三档模式 × 我的/公用都过一遍。 */
    async function headerFits(label) {
      const m = await ev(`(function(){
        var p=document.querySelector('#stkPanel'); if(!p || p.hidden || !p.querySelector('.stk-hd')) return null;
        var h=p.querySelector('.stk-hd');
        var pr=p.getBoundingClientRect(),hr=h.getBoundingClientRect();
        var bk=p.querySelector('.stk-side .stk-books');
        return {card:[pr.left,pr.right],wrap:getComputedStyle(h).flexWrap,
          scroll:h.scrollWidth,client:h.clientWidth,
          items:Array.from(h.children).map(function(b){var r=b.getBoundingClientRect();
            return [b.textContent.trim(),r.left,r.right,r.top,r.bottom];}),
          books: bk ? {text:bk.textContent.trim(), left:bk.getBoundingClientRect().left, right:bk.getBoundingClientRect().right,
            scroll:bk.scrollWidth, client:bk.clientWidth} : null};
      })()`);
      if (!m) { ok(label + ' 面板开着', false); return; }
      const base = m.items.map(b => b[0]);
      ok(label + ' 所有顶栏按钮都还在', ['发送后关闭', '发送后保持', '表情包', '自动 · 切换', '插入 · 切换', '直发 · 切换', '管理', '返回', '收起'].filter(t => base.indexOf(t) >= 0).length >= 4);
      const inside = m.items.filter(b => b[2] > b[1]).every(b => b[1] >= m.card[0] - 1 && b[2] <= m.card[1] + 1);
      const ordered = m.items.filter(b => b[2] > b[1]).every((b, i, a) => !i || (b[1] >= a[i - 1][2] - 1 && b[4] > a[i - 1][3] && b[3] < a[i - 1][4]));
      ok(label + ' 顶栏文字不出卡', inside, JSON.stringify(m));
      ok(label + ' 顶栏不重叠、不换行', m.wrap === 'nowrap' && ordered);
      ok(label + ' 顶栏不横向溢出', m.scroll <= m.client + 2, m.scroll + '/' + m.client);
      ok(label + ' 书页签仍在（挪进右侧主区）', m.books && m.books.text === '大众公用专属我的' && m.books.left >= m.card[0] - 1 && m.books.right <= m.card[1] + 1 && m.books.scroll <= m.books.client + 2, JSON.stringify(m.books));
    }
    for (const width of [320, 360, 393, 430]) {
      errors.length = 0;
      await send('Emulation.setDeviceMetricsOverride', { width, height: VH, deviceScaleFactor: 1, mobile: false });
      await sleep(150);
      await ev(`XZ.stkSendModeSet('auto');var p=document.querySelector('#stkPanel');if(p.hidden)document.querySelector('.cx-sticker[data-act="sticker"]').click();true`);
      await sleep(150);
      await headerFits(width + 'px 自动');
      for (const mode of ['insert', 'direct']) {
        await ev(`XZ.stkSendModeSet('${mode}');document.querySelector('#stkPanel .stk-mode').click();true`);
        await sleep(100);
        await headerFits(width + 'px ' + mode);
      }
      await ev(`XZ.stkSendModeSet('auto');document.querySelector('#stkPanel .stk-mode').click();true`);
      await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-books button')).find(function(x){return x.textContent==='我的'});b.click();return true;})()`);
      await sleep(200);
      await headerFits(width + 'px 我的');
      await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-books button')).find(function(x){return x.textContent==='公用'});b.click();return true;})()`);
      await sleep(200);
      await headerFits(width + 'px 公用');
    }
    await ev(`XZ.stkSendModeSet('auto');true`);
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    /* 1. 空类不摆页签：公用没有图片类，「图片」不得出现 */
    const c1 = await catsTxt();
    ok('页签里没有空着的「图片」类', c1.indexOf('图片') < 0, c1);
    ok('页签里有表情包/颜文字/emoji（带张数）',
      /表情包/.test(c1) && /颜文字/.test(c1) && /emoji/.test(c1), c1);
    ok('打开落在表情包类（本类有卡）',
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-cats button.on');return b?b.textContent.indexOf('表情包')===0:false;})()`), c1);

    /* 2. 分组 chips：多组才摆，点哪组看哪组 */
    const ch1 = await chipsTxt();
    ok('表情包类下有两组 chips（带张数）',
      /猫猫/.test(ch1) && /柴犬/.test(ch1) && /\d/.test(ch1), ch1);
    const p1 = await picsTxt();
    ok('正文只摆当前组的卡（默认第一组「猫猫」）',
      p1.indexOf('cat-lu-1') >= 0 && p1.indexOf('doge-a') < 0, p1);
    await ev(`(function(){var c=Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip')).find(function(x){return x.textContent.indexOf('柴犬')>=0;}); c.click(); return true;})()`);
    await sleep(250);
    const p2 = await picsTxt();
    ok('点「柴犬」chip 切组，正文换成柴犬的卡',
      p2.indexOf('doge-a') >= 0 && p2.indexOf('doge-b') >= 0 && p2.indexOf('cat-lu-1') < 0, p2);

    /* 3. 单组类也摆**分组** chips（2026-12-05：颜文字/emoji 只有一组时看不到分组）
       这一排还住着【喜欢】【想收到】两个架子，所以只数分组那几枚：data-g。 */
    const clickCat = (name) => ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf(${JSON.stringify(name)})===0;}); if(b) b.click(); return !!b;})()`);
    const gChips = () => ev(`Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).map(function(b){return b.textContent;}).join(' | ')`);
    await clickCat('颜文字');
    await sleep(250);
    ok('颜文字只有一组仍摆组名与张数', /小表情/.test(await gChips()) && /6/.test(await gChips()), await gChips());
    ok('单组 chip 点亮正在看的这一组',
      await ev(`document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g].on').length`) === 1);

    /* 3b. 反向对照：多组时照旧两组可切（不是把旧功能改没了） */
    await ev(`(function(){var g=XZ.newGroup({name:'备用颜文字',category:'颜文字',scope:'public'});XZ.addCards(g.id,['备用-1']);XZ.touch();return true;})()`);
    await clickCat('颜文字');
    await sleep(250);
    ok('多组时两组 chips 都在', (await ev(`document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]').length`)) === 2, await gChips());
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).find(function(x){return x.textContent.indexOf('备用颜文字')>=0;}); if(b) b.click(); return !!b;})()`);
    await sleep(250);
    ok('点第二组切正文（老功能不回退）',
      (await textsTxt()).indexOf('备用-1') >= 0 && (await textsTxt()).indexOf('( ˘ ω ˘ )测试1') < 0, (await textsTxt()).slice(0, 40));

    /* 3c. 反向对照：删回一组，组名仍在（旧判据这里会让整排消失） */
    await ev(`(function(){var g=XZ.groups().filter(function(x){return x.name==='备用颜文字';})[0]; if(g) XZ.delGroup(g.id); XZ.touch(); return true;})()`);
    await clickCat('颜文字');
    await sleep(250);
    ok('删回一组后组名 chip 仍在（旧实现会整排消失）',
      /小表情/.test(await gChips()) && (await ev(`document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]').length`)) === 1, await gChips());

    /* 3d. emoji 那一类同样看得见组名 */
    await clickCat('emoji');
    await sleep(250);
    ok('emoji 只有一组也摆组名与张数', /物件/.test(await gChips()) && /8/.test(await gChips()), await gChips());
    ok('emoji 正文仍是 thing 格', await ev(`document.querySelectorAll('#stkPanel .stk-body .stk.thing[data-t]').length`) > 0);
    /* 「大表情」选中态同一副纸面（别只修了发送后关闭、旁边那枚还是墨黑） */
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-big'); if(b && !b.classList.contains('on')) b.click(); return true;})()`);
    await sleep(200);
    ok('「大表情」选中态也是纸面胶囊（与分类页签同底同字色）', await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-big.on');
      var cat=document.querySelector('#stkPanel .stk-cats button.on');
      if(!b||!cat) return false;
      return getComputedStyle(b).backgroundColor===getComputedStyle(cat).backgroundColor &&
        getComputedStyle(b).color===getComputedStyle(cat).color;
    })()`));
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-big'); if(b && b.classList.contains('on')) b.click(); return true;})()`);
    await sleep(200);

    /* 3e. 反向对照：一本书里一组都没有时不摆分组 chip（空态另有指引）。
       图片类被量具故意留空、连页签都不摆，所以用空的「专属」书来验证。 */
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-books [data-book="own"]'); if(b) b.click(); return !!b;})()`);
    await sleep(250);
    ok('没有组的书不摆分组 chips（不是无脑补一枚）',
      (await ev(`document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]').length`)) === 0);

    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-books [data-book="public"]'); if(b) b.click(); return !!b;})()`);
    await sleep(250);
    await clickCat('颜文字');
    await sleep(250);
    const t3 = await textsTxt();
    ok('颜文字正文照旧（data-t 文本卡）', t3.length > 0 && await ev(`document.querySelectorAll('#stkPanel .stk-body .stk:not(.thing)').length`) > 0, t3.slice(0, 40));

    /* 3f. 字卡库里停用 / 给这位禁用 / 总闸关掉的组，面板仍要看得见
       （2026-12-05 用户：「字卡库里原本就有分组」；pokeGroupsFor 同款口径）。
       反向对照：TA 的取词池（stickerGroups）仍然不认这些组。 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '停用颜文字', category: '颜文字', scope: 'public' });
      XZ.addCards(g.id, ['停用-1', '停用-2']);
      XZ.setGroup(g.id, { off: true });
      XZ.setGroupOffFor(g.id, XZ.contactId(), true);
      XZ.touch();
      return true;
    })()`);
    ok('停用+禁用的组不进 TA 取词池（反向对照）',
      await ev(`!XZ.stickerGroups().some(function(g){return g.n==='停用颜文字';})`));
    ok('停用+禁用的组仍进面板浏览池',
      await ev(`XZ.stickerGroupsAll().some(function(g){return g.n==='停用颜文字' && g.off;})`));
    await clickCat('颜文字');
    await sleep(250);
    ok('停用组在面板上摆出 chip 并标明已停用', await ev(`(function(){
      var b = Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).find(function(x){return x.textContent.indexOf('停用颜文字')>=0;});
      return !!b && /停用/.test(b.getAttribute('title') || '');
    })()`));
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).find(function(x){return x.textContent.indexOf('停用颜文字')>=0;}); if(b) b.click(); return !!b;})()`);
    await sleep(250);
    ok('点停用组照旧能翻出它的卡', (await textsTxt()).indexOf('停用-1') >= 0, (await textsTxt()).slice(0, 40));

    /* 总闸关掉也不该让「我发」的那一本消失；测完立刻恢复，免得污染后面几节 */
    await ev(`XZ.setSrc('pub', false); true`);
    await clickCat('颜文字');
    await sleep(250);
    ok('取卡总闸关着，面板分组 chip 仍在', /停用颜文字/.test(await gChips()), await gChips());
    ok('取卡总闸关着，TA 取词池确实空了（反向对照）',
      await ev(`XZ.stickerGroups().filter(function(g){return g.scope==='public';}).length === 0`));
    await ev(`(function(){
      XZ.setSrc('pub', true);
      var g = XZ.groups().filter(function(x){return x.name==='停用颜文字';})[0];
      if (g) XZ.delGroup(g.id);
      return true;
    })()`);
    await clickCat('颜文字');
    await sleep(250);
    ok('清理后回到一组（单/双组口径不串）',
      (await ev(`document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]').length`)) === 1, await gChips());

    /* 4. 点卡直接发（不是填输入栏）：点一张颜文字，消息应该当场进聊天 */
    const msgBefore = await ev(`(XZ.chat(XZ.contactId()).msgs || []).length`);
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); b.click(); return true;})()`);
    await sleep(250);
    const msgAfter = await ev(`(XZ.chat(XZ.contactId()).msgs || []).length`);
    ok('点一张卡 = 当场发出一条消息（面板收起）',
      msgAfter === msgBefore + 1 && (await ev(`document.querySelector('#stkPanel').hidden`)), msgBefore + ' -> ' + msgAfter);

    /* 5. 切书不弹回：专属书有自己的组 → 点「专属」留在专属 */
    await ev(`(function(){
      XZ.newGroup({ name: '只有我们的', category: '表情包', scope: 'own' });
      var g = XZ.groups().filter(function(x){return x.name==='只有我们的';})[0];
      XZ.addCards(g.id, ['ours-1', 'ours-2']);
      XZ.touch();
      return true;
    })()`);
    await sleep(200);
    await openStk();
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-books button')).find(function(x){return x.textContent==='专属';}); b.click(); return true;})()`);
    await sleep(250);
    ok('点「专属」后还停在专属（不被弹回公用）', (await onBook()) === '专属', await onBook());
    const p5 = await picsTxt();
    ok('专属书正文是专属组的卡', p5.indexOf('ours-1') >= 0 && p5.indexOf('cat-lu-1') < 0, p5);
    const c5 = await catsTxt();
    ok('专属书同样不摆空类页签', c5.indexOf('图片') < 0, c5);

    /* 6. 反向对照：专属书整个空了 → 空态指引，但仍留在专属（旧版会弹回公用） */
    await ev(`(function(){var g=XZ.groups().filter(function(x){return x.name==='只有我们的';})[0]; XZ.delGroup(g.id); XZ.touch(); return true;})()`);
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-books button')).find(function(x){return x.textContent==='专属';}); b.click(); return true;})()`);
    await sleep(250);
    ok('专属书空了仍停在专属（旧版从这里弹回公用）', (await onBook()) === '专属', await onBook());
    ok('空书有「去字卡库」指引',
      await ev(`!!document.querySelector('#stkPanel .stk-empty .stk-go')`));

    /* 7. 打开不卡：开玻璃时每格不再各挂 backdrop-filter；只有外层面板自己模糊一次；
          emoji 格也不再每格套 filter；格底仍是半透玻璃纸面（不是退回实底）。 */
    await ev(`(function(){ if (XZ.glassSet) XZ.glassSet({ on: true }); return true; })()`);
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-books [data-book="public"]'); if(b) b.click(); return !!b;})()`);
    await sleep(200);
    await clickCat('emoji');
    await sleep(250);
    const perfSt = await ev(`(function(){
      var p = document.querySelector('#stkPanel');
      if (!p) return null;
      var cells = Array.from(p.querySelectorAll('.stk-body .stk'));
      if (!cells.length) return null;
      var cs = getComputedStyle(cells[0]);
      var ps = getComputedStyle(p);
      return { n: cells.length,
        cellBf: cs.backdropFilter || cs.webkitBackdropFilter || '',
        cellFilter: cs.filter || '',
        panelBf: ps.backdropFilter || ps.webkitBackdropFilter || '',
        cellBg: cs.backgroundColor };
    })()`);
    ok('emoji 格不再每格挂 backdrop-filter（格子无模糊）',
      !!perfSt && perfSt.n > 0 && !/blur/.test(perfSt.cellBf), JSON.stringify(perfSt));
    ok('外层 .stk-panel 仍模糊一次（玻璃没丢）',
      !!perfSt && /blur/.test(perfSt.panelBf), perfSt && perfSt.panelBf);
    ok('emoji 格不再每格套 CSS filter',
      !!perfSt && perfSt.cellFilter === 'none', perfSt && perfSt.cellFilter);
    ok('格子仍吃半透纸面底（不退回实底）',
      !!perfSt && /\/\s*0?\.\d+\)$/.test(perfSt.cellBg), perfSt && perfSt.cellBg);

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));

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
