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

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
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
          补 颜文字/emoji 各一组（都只一组，配后面「单组不摆 chips」的断言）、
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

    /* 3. 单组类不摆**分组** chips（颜文字只有出厂一组）
       （2026-11-18 起这一排里还住着【喜欢】【想收到】两个架子，所以只数分组那几枚：data-g） */
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('颜文字')===0;}); b.click(); return true;})()`);
    await sleep(250);
    ok('颜文字只有一组 → 不摆分组 chips',
      await ev(`document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]').length`) === 0);
    const t3 = await textsTxt();
    ok('颜文字正文照旧（data-t 文本卡）', t3.length > 0 && await ev(`document.querySelectorAll('#stkPanel .stk-body .stk:not(.thing)').length`) > 0, t3.slice(0, 40));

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
