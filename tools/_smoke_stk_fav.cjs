/* ===========================================================
   _smoke_stk_fav.cjs — 表情面板：一行多格 ＋【喜欢】【想收到】两个架子
   跑法：node tools/_smoke_stk_fav.cjs（自起 8793 server）

   背景（2026-11-18 用户口径；【想收到】2026-11-19 改制）：
   1. 真图一格一行只有 4 个，太少了 → 跟着面板宽度长（430 壳里 ≥5 列）。
   2. 【喜欢】＝概率收纳（机制不变）：TA 发的、我发的表情包/颜文字/emoji
      按 stkLikePct 记进架子；认「这一类 ＋ 这一本」。
   3. 【想收到】＝TA 随机抽取（2026-11-19 用户口径）：点 chip → 静候 3 秒
      （「TA 正在随机为你抽取中」）→ TA 随机抽 2~10 张整屉覆盖上一回；
      表情包/颜文字/emoji 三类各自一本 10 分钟冷却，屉底摆上次抽取的时间。
   4. 冷却里点 chip＝只看不抽；池子空（全在喜欢里/库里没有）＝空态指路。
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
const PROFILE = path.join(os.tmpdir(), 'xz-profile-stkfav-' + Date.now());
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

/* 1×1 透明 PNG：种子图，落 IndexedDB 后钥匙换得回地址 */
const TINY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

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
      throw new Error('导航超时');
    };
    const openStk = async () => {
      /* 已经开着就别再点那枚钮（点一下是「收起」，收起会清空面板） */
      const open = await ev(`(function(){var p=document.querySelector('#stkPanel'); return !!p && !p.hidden;})()`);
      if (open) return;
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(300);
    };
    const chips = () => ev(`Array.from(document.querySelectorAll('#stkPanel .stk-gchips > *')).map(function(b){return b.className.indexOf('pk-sep')>=0?'|':(b.getAttribute('data-shelf')||'g:'+b.textContent);}).join(' ')`);
    const cols = () => ev(`(function(){var g=document.querySelector('#stkPanel .stk-grid.pic'); if(!g) return -1; return getComputedStyle(g).gridTemplateColumns.split(' ').length;})()`);
    const bodyTxt = () => ev(`(function(){var b=document.querySelector('#stkPanel .stk-body'); return b?b.textContent.replace(/\\s+/g,' ').trim():'';})()`);

    console.log('\n=== 表情面板：一行多格 ＋【喜欢】【想收到】 ===');
    await nav();
    /* 2026-12-24 起抽取冷却出厂 0（无冷却）；本支仍量手填 10 分那条老路。 */
    await ev(`XZ.data.settings.drawCoolMin=10; XZ.save();`);

    /* -- 造局面（2026-11-20 出厂即空库：颜文字/emoji 不再出厂自带，得自建）：
          两张真表情包（真的落进 IndexedDB）＋ 一组图片 ＋ 颜文字/emoji 各一组 -- */
    await ev(`(async function(){
      await XZ.idbSet('stk-fav-a', ${JSON.stringify(TINY)});
      await XZ.idbSet('stk-fav-b', ${JSON.stringify(TINY)});
      var g = XZ.newGroup({ name: '猫猫', category: '表情包', scope: 'public' });
      XZ.addCards(g.id, ['idb:stk-fav-a', 'idb:stk-fav-b']);
      var g3 = XZ.newGroup({ name: '柴犬', category: '表情包', scope: 'public' });
      XZ.addCards(g3.id, ['idb:stk-fav-a']);
      var g2 = XZ.newGroup({ name: '出去玩', category: '图片', scope: 'public' });
      XZ.addCards(g2.id, ['idb:stk-fav-a']);
      var gk = XZ.newGroup({ name: '小表情', category: '颜文字', scope: 'public' });
      XZ.addCards(gk.id, ['( ˘ ω ˘ )测1', '( ˃ ᵕ ˂ )测2', '( ・ω・ )测3']);
      var ge = XZ.newGroup({ name: '物件', category: 'emoji', scope: 'public' });
      XZ.addCards(ge.id, ['🐱', '🌫', '☕']);
      var gm = XZ.newGroup({ name: '回话', category: '主字卡', scope: 'public' });
      XZ.addCards(gm.id, ['回复测试']);
      XZ.touch();
      return true;
    })()`);
    await sleep(400);
    await openStk();

    /* 1. 一行几格：430 壳里不再死守 4 列 */
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('表情包')===0;}); if(b) b.click(); return true;})()`);
    await sleep(250);
    const n1 = await cols();
    ok('表情包一格一行 ≥5 列（旧版固定 4）', n1 >= 5, n1 + ' 列');
    ok('格子宽 ≥52px（不为了塞而把图压成点）',
      await ev(`(function(){var g=document.querySelector('#stkPanel .stk.p'); return g?g.getBoundingClientRect().width:0;})()`) >= 52);

    /* 2. 架子摆在这一排最左边，一道竖线把它和分组隔开 */
    const ch = await chips();
    ok('两个架子在分组 chips 左边，用竖线隔开', /^like want \| g:/.test(ch), ch);

    /* 3. 只有三类收得进：图片那一类不摆架子 */
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('图片')===0;}); if(b) b.click(); return true;})()`);
    await sleep(250);
    ok('图片类不摆【喜欢】【想收到】',
      await ev(`document.querySelectorAll('#stkPanel .stk-gchips [data-shelf]').length`) === 0);
    ok('切到图片类后腿上的架子状态被清掉（不留空壳）',
      await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('表情包')===0;}); b.click(); return true;})()`).then(async () => {
        await sleep(200);
        return await ev(`!!document.querySelector('#stkPanel .stk-gchips [data-shelf].on')`) === false;
      }));

    /* 4. 概率接线：TA 发一条表情包 → 记进【喜欢】（概率 100%）。
          ⚠ 被动收纳只认【喜欢】——【想收到】2026-11-19 起改成面板里点一下让 TA 抽，
          stkWantPct 作废（塞 100 也不认）。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.stickerProb = 100; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.pokeProb = 0; s.bubbles = 1;
      s.stkLikePct = 100; s.stkWantPct = 100;
      return true;
    })()`);
    const before = await ev(`(XZ.stkFav(XZ.contactId()).like || []).length`);
    await ev(`(function(){ XZ.cxReply(true); return true; })()`);
    await sleep(2600);
    const after = await ev(`(XZ.stkFav(XZ.contactId()).like || []).length`);
    ok('TA 发了一次表情包 → 收进【喜欢】', after > before, before + ' -> ' + after);
    ok('被动收纳只落【喜欢】：stkWantPct 塞 100 也不进【想收到】',
      await ev(`(XZ.stkFav(XZ.contactId()).want || []).length`) === 0);
    const rec = await ev(`(function(){var r=XZ.stkFav(XZ.contactId()).like[0]; return r?r.cat+'/'+r.book+'/'+r.t:'';})()`);
    ok('条目记着类别与书，卡内容是真图钥匙', /^表情包\/public\/idb:/.test(rec), rec);

    /* 5. 面板上真的看得见：喜欢 count 1，点进去就是那张图 */
    await openStk();
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('表情包')===0;}); if(b) b.click(); return true;})()`);
    await sleep(250);
    ok('架子上带张数', /\d/.test(await ev(`document.querySelector('#stkPanel [data-shelf="like"]').textContent`)),
      await ev(`document.querySelector('#stkPanel [data-shelf="like"]').textContent`));
    await ev(`document.querySelector('#stkPanel [data-shelf="like"]').click()`);
    await sleep(300);
    ok('点【喜欢】→ 正文摆的就是收进来的那张',
      await ev(`document.querySelectorAll('#stkPanel .stk-body .stk.p').length`) >= 1);
    ok('点【喜欢】后分组 chips 不再点亮（两级互斥）',
      await ev(`document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g].on').length`) === 0);

    /* 6. 【想收到】＝抽一屉两种模式（2026-11-19 二改）：chip 只开抽屉视图，
          屉里两枚钮「我自己抽一屉／请 TA 抽一屉」。
          池子＝这一类可用的组去重（猫猫 a,b + 柴犬 a → 去重后 a,b 两张）；
          先把【喜欢】清掉，免得 collect 进去的那张被跨架子查重让开。
          ⚠ 「请 TA 抽」有答应概率（XZ.STK_WANT_OK_PCT，出厂 70）——
          正例先把它拨成 100（页内定数，不落存档），拒绝的反例在第 8 节。 */
    await ev(`(function(){
      XZ.data.stkFav[XZ.contactId()] = { like: [], want: [] };
      XZ.STK_WANT_OK_PCT = 100;
      XZ.touch();
      return true;
    })()`);
    const t0 = Date.now();
    await ev(`document.querySelector('#stkPanel [data-shelf="want"]').click()`);
    await sleep(400);
    ok('点【想收到】＝开抽屉视图（chip 不再直接抽）',
      !await ev(`!!document.querySelector('#stkPanel .stk-wait')`) &&
      /还没有抽过/.test(await bodyTxt()), (await bodyTxt()).slice(0, 40));
    ok('屉里摆着两枚模式钮（我自己抽／请 TA 抽）',
      await ev(`document.querySelectorAll('#stkPanel [data-wact="me"]').length`) === 1 &&
      await ev(`document.querySelectorAll('#stkPanel [data-wact="ta"]').length`) === 1);
    await ev(`document.querySelector('#stkPanel [data-wact="ta"]').click()`);
    await sleep(400);
    ok('「请 TA 抽」→ 先演「静候 3 秒」的等待块',
      await ev(`!!document.querySelector('#stkPanel .stk-wait')`) &&
      /正在随机为你抽取中/.test(await bodyTxt()));
    const wantAt0 = await ev(`(XZ.stkWantDrawAt(XZ.contactId())['表情包']) || 0`);
    ok('静候中还没落账（抽完才起算冷却）', wantAt0 === 0, String(wantAt0));
    await sleep(3100);
    const drawAt = await ev(`(XZ.stkWantDrawAt(XZ.contactId())['表情包']) || 0`);
    const drawn = await ev(`(XZ.stkFav(XZ.contactId()).want || []).filter(function(r){return r.cat==='表情包';}).length`);
    ok('3 秒后 TA 抽好了：这一类整屉 2~10 张（池子只有 2 张就给 2 张）',
      drawn >= 2 && drawn <= 10 && drawAt >= t0, drawn + ' 张 / at ' + drawAt);
    ok('抽上来的就是格子里的（正文摆得出来）',
      await ev(`document.querySelectorAll('#stkPanel .stk-body .stk.p').length`) === drawn);
    const wtxt = await bodyTxt();
    ok('屉底摆着「上次抽取」的时间与谁抽的', /上次抽取/.test(wtxt) && /抽的/.test(wtxt), wtxt.slice(0, 60));
    ok('冷却里不摆模式钮，只报剩余时间', /后能再抽/.test(wtxt) &&
      await ev(`document.querySelectorAll('#stkPanel [data-wact]').length`) === 0);

    /* 7. 冷却里再点＝只看不抽（不演静候、不重抽、冷却不重排） */
    await ev(`document.querySelector('#stkPanel [data-shelf="want"]').click()`);
    await sleep(250);
    ok('架子开着时再点一下＝退出架子回分组',
      !await ev(`!!document.querySelector('#stkPanel .stk-gchips [data-shelf="want"].on')`));
    await ev(`document.querySelector('#stkPanel [data-shelf="want"]').click()`);
    await sleep(400);
    ok('冷却里再点＝只看不抽（没有静候块）',
      !await ev(`!!document.querySelector('#stkPanel .stk-wait')`) &&
      /上次抽取/.test(await bodyTxt()));
    ok('冷却里的这一下没重抽（钟没被拨动）',
      await ev(`(XZ.stkWantDrawAt(XZ.contactId())['表情包'])`) === drawAt);

    /* 8. 拒绝与「我自己抽」：拨成 0 → 请 TA 抽必被拒（不落账、不消费冷却）；
          再换「我自己抽」当场抽一屉。 */
    await ev(`(function(){
      document.querySelector('#stkPanel [data-shelf="want"]').click(); /* 先退出架子 */
      XZ.stkWantDrawAt(XZ.contactId())['表情包'] = Date.now() - 11 * 60 * 1000; /* 冷却过了 */
      return true;
    })()`);
    await sleep(200);
    await ev(`(function(){ XZ.STK_WANT_OK_PCT = 0; return true; })()`);
    await ev(`document.querySelector('#stkPanel [data-shelf="want"]').click()`);
    await sleep(300);
    ok('冷却过了，模式钮又摆出来',
      await ev(`document.querySelectorAll('#stkPanel [data-wact="ta"]').length`) === 1);
    await ev(`document.querySelector('#stkPanel [data-wact="ta"]').click()`);
    await sleep(3400);
    const refTxt = await bodyTxt();
    const refAt = await ev(`(XZ.stkWantDrawAt(XZ.contactId())['表情包']) || 0`);
    ok('TA 没答应：落一块回话（再求一次／我自己抽）',
      /这次先没答应/.test(refTxt) &&
      await ev(`document.querySelectorAll('#stkPanel .stk-refuse [data-wact]').length`) === 2,
      refTxt.slice(0, 50));
    ok('拒绝不落账、不消费冷却（钟还是拨回 11 分钟前的那枚）',
      await ev(`(XZ.stkFav(XZ.contactId()).want || []).filter(function(r){return r.cat==='表情包';}).length`) === drawn &&
      refAt < drawAt, String(refAt));
    await ev(`(function(){ XZ.STK_WANT_OK_PCT = 100; return true; })()`);
    await ev(`document.querySelector('#stkPanel .stk-refuse [data-wact="me"]').click()`);
    await sleep(1400);
    const drawAt2 = await ev(`(XZ.stkWantDrawAt(XZ.contactId())['表情包']) || 0`);
    const drawn2 = await ev(`(function(){var l=XZ.stkFav(XZ.contactId()).want; return l.filter(function(r){return r.cat==='表情包';}).length + '|' + l.filter(function(r){return r.cat==='表情包' && r.at===${drawAt2};}).length + '|' + (l[0] && l[0].by);})()`);
    ok('「我自己抽」当场抽一屉（短拍不等 TA 点头）', drawAt2 > drawAt, drawAt + ' -> ' + drawAt2);
    ok('新的一屉整屉覆盖旧的，条目记着是我抽的（by:me）',
      drawn2 === drawn + '|' + drawn + '|me', drawn2 + ' want=' + drawn);
    ok('屉底报得出「我抽的」', /我抽的/.test(await bodyTxt()), (await bodyTxt()).slice(0, 60));

    /* 9. 三类各自独立：颜文字另有一本钟、另抽一屉，不动表情包那屉。
          ⚠ 换了类架子还开着（架子跟着类走）——先点一下退出，再点才是给这一类抽。 */
    await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('颜文字')===0;}); b.click(); return true;})()`);
    await sleep(300);
    ok('换了类架子还开着，空屉说清「还没有抽过这一类」',
      /还没有抽过/.test(await bodyTxt()));
    await ev(`document.querySelector('#stkPanel [data-shelf="want"]').click()`);
    await sleep(250);
    const kaoBefore = await ev(`(XZ.stkFav(XZ.contactId()).want || []).filter(function(r){return r.cat==='颜文字';}).length`);
    await ev(`document.querySelector('#stkPanel [data-shelf="want"]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#stkPanel [data-wact="ta"]').click()`);
    await sleep(400);
    ok('颜文字那格「请 TA 抽」也演静候（三类都能抽）',
      await ev(`!!document.querySelector('#stkPanel .stk-wait')`));
    await sleep(3100);
    const kaoN = await ev(`(XZ.stkFav(XZ.contactId()).want || []).filter(function(r){return r.cat==='颜文字';}).length`);
    const kaoAt = await ev(`(XZ.stkWantDrawAt(XZ.contactId())['颜文字']) || 0`);
    ok('颜文字抽到 2~10 张、都归这一类',
      kaoN >= 2 && kaoN <= 10 && kaoAt > 0 && kaoN > kaoBefore, kaoBefore + ' -> ' + kaoN);
    ok('三类两本钟互不牵连（表情包那屉没被重抽）',
      await ev(`(XZ.stkWantDrawAt(XZ.contactId())['表情包'])`) === drawAt2 &&
      await ev(`(XZ.stkFav(XZ.contactId()).want || []).filter(function(r){return r.cat==='表情包';}).length`) === drawn);
    ok('颜文字的 chip 计数＝这一类两本一起（抽的时候就不分书）',
      await ev(`(function(){var b=document.querySelector('#stkPanel [data-shelf="want"]'); return b?parseInt((b.textContent.match(/(\\d+)/)||[0,0])[1],10):-1;})()`) === kaoN);

    /* 10. 落盘：抽的屉与冷却钟都进主档（刷新还在） */
    await ev(`XZ.flush()`);
    await nav();
    await sleep(400);
    ok('刷新后【想收到】的屉还在（主档接得住 stkFav）',
      await ev(`(XZ.stkFav(XZ.contactId()).want || []).filter(function(r){return r.cat==='表情包';}).length`) === drawn &&
      await ev(`(XZ.stkFav(XZ.contactId()).want || []).filter(function(r){return r.cat==='颜文字';}).length`) === kaoN);
    ok('刷新后三类冷却钟还在',
      await ev(`(XZ.stkWantDrawAt(XZ.contactId())['表情包'])`) === drawAt2 &&
      await ev(`(XZ.stkWantDrawAt(XZ.contactId())['颜文字'])`) === kaoAt);

    /* 11. 我发出去的那张也算（2026-11-18 用户补：「应该在我使用时，也有概率被联系人归入」）。
          先把 TA 那一侧的媒体掷签全关掉，免得回话又往架子里塞别的卡。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.pokeProb = 0; s.bubbles = 1;
      s.stkLikePct = 100; s.stkWantPct = 0;
      XZ.data.stkFav[XZ.contactId()] = { like: [], want: [] };
      return true;
    })()`);
    const sendFirst = async () => {
      await openStk();
      await ev(`(function(){
        var b = Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('表情包')===0;});
        if (b) b.click(); return true;
      })()`);
      await sleep(250);
      const card = await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body .stk[data-pic]'); if(!b) return ''; var t=b.getAttribute('data-pic'); b.click(); return t;})()`);
      await sleep(500);
      return card;
    };
    const card1 = await sendFirst();
    const mine = await ev(`(function(){var l=XZ.stkFav(XZ.contactId()).like; return l.length+'|'+(l[0]?l[0].t+'/'+l[0].cat+'/'+l[0].book+'/n'+l[0].n:'');})()`);
    ok('我发出去的一张 → 也被收进【喜欢】',
      mine === '1|' + card1 + '/表情包/public/n1', card1 + ' → ' + mine);

    /* 12. 同一张再发一遍：不许重复归入（长度不变、n 也不许涨） */
    const card2 = await sendFirst();
    const mine2 = await ev(`(function(){var l=XZ.stkFav(XZ.contactId()).like; return l.length+'|'+(l[0]?'n'+l[0].n:'');})()`);
    ok('同一张再发一遍 → 不重复归入', card2 === card1 && mine2 === '1|n1', card1 + ' / ' + mine2);

    /* 13. 旧键想收到的概率已作废：喜欢 0、stkWantPct 塞 100，
          我发一张两边都不动（想收到只走面板里点一下的抽取）。 */
    await ev(`(function(){ var s = XZ.behaviorOf(XZ.contactId()); s.stkLikePct = 0; s.stkWantPct = 100; return true; })()`);
    await sendFirst();
    ok('旧键 stkWantPct 已作废：发一张两边都不动',
      await ev(`(XZ.stkFav(XZ.contactId()).want || []).length`) === 0 &&
      await ev(`(XZ.stkFav(XZ.contactId()).like || []).length`) === 1);
    ok('core 那一侧同样不认：直接掷 stkFavCollect 也不落想收到',
      (await ev(`XZ.stkFavCollect(XZ.contactId(), { cat: 'emoji', card: '🐱', book: 'public' })`)) === '' &&
      await ev(`(XZ.stkFav(XZ.contactId()).want || []).length`) === 0);

    /* 14. TA 那一侧同样：同一条卡掷两次也只收一条 */
    await ev(`(function(){ var s = XZ.behaviorOf(XZ.contactId()); s.stkLikePct = 100; s.stkWantPct = 0; return true; })()`);
    await ev(`XZ.data.stkFav[XZ.contactId()] = { like: [], want: [] }`);
    const twice = await ev(`(function(){
      XZ.stkFavCollect(XZ.contactId(), { cat: 'emoji', card: '🐱', book: 'public' });
      XZ.stkFavCollect(XZ.contactId(), { cat: 'emoji', card: '🐱', book: 'public' });
      var l = XZ.stkFav(XZ.contactId()).like;
      return l.length + '|' + (l[0] ? l[0].t + '/n' + l[0].n : '');
    })()`);
    ok('TA 侧同一张掷两次 → 只一条', twice === '1|🐱/n1', twice);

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
