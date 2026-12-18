/* ===========================================================
   _smoke_stk_mine.cjs — 表情包面板 2026-11-20 三改
   跑法：node tools/_smoke_stk_mine.cjs（自起 8795 server）

   三块改动（用户圈图三连）：
   A. 模式钮搬进顶栏（.stk-modrow 整行作废）＋ 文字类两档（直发/填入）；
   B. 图文混排的表情包回 110×110（跟单发同档，用户报「混排的大一圈」）；
   C. 第三本书「我的」（data.myStk，跟字卡库硬隔离）：浏览/发/架子认书、
      本册管理器（建组/改组名/删组/添文字卡/删卡）、导出导入带 mine 格、
      load 白名单（刷新不丢）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8795;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-stkmine-' + Date.now());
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
      const dbg = await ev(`location.href + ' :: XZ=' + typeof window.XZ`).catch(e => 'ev失败: ' + e.message);
      throw new Error('导航超时 :: ' + dbg);
    };

    const openStk = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(300);
    };
    const modeChip = () => ev(`(function(){var b=document.querySelector('#stkPanel .stk-hd .stk-mode'); return b?b.textContent:'无';})()`);
    const clickBook = async (name) => {
      await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-books button')).find(function(x){return x.textContent===` + JSON.stringify(name) + `;}); if(b) b.click(); return true;})()`);
      await sleep(250);
    };
    const clickCat = async (name) => {
      await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf(` + JSON.stringify(name) + `)===0;}); if(b) b.click(); return true;})()`);
      await sleep(250);
    };

    /* ---- 造局面：库里要有点货（2026-11-20 出厂即空库，自建），「我的」保持空 ---- */
    console.log('\n=== [A] 顶栏模式钮 ＋ 文字两档 ===');
    await nav();
    await ev(`(function(){
      var g = XZ.newGroup({ name: '小表情', category: '颜文字', scope: 'public' });
      XZ.addCards(g.id, ['( ˘ ω ˘ )甲', '( ˘ ω ˘ )乙', '( ˘ ω ˘ )丙']);
      var g2 = XZ.newGroup({ name: '猫猫', category: '表情包', scope: 'public' });
      XZ.addCards(g2.id, ['cat-1', 'cat-2', 'cat-3']);
      XZ.touch();
      return true;
    })()`);
    await sleep(250);
    await openStk();

    ok('顶栏摆着模式钮（表情包类＝三档，缺省「自动 · 切换」）', (await modeChip()) === '自动 · 切换', await modeChip());
    ok('旧的那排 .stk-modrow 整行不在了', await ev(`!!document.querySelector('#stkPanel .stk-modrow')`) === false);
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mode').click()`);
    await sleep(200);
    ok('点一下 → 插入 · 切换（本机持久）',
      (await modeChip()) === '插入 · 切换' && await ev(`XZ.stkSendMode()`) === 'insert');
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mode').click()`);
    await sleep(100);
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mode').click()`);
    await sleep(200);
    ok('再点两下回到 自动（三档循环）', (await modeChip()) === '自动 · 切换');

    await clickCat('颜文字');
    ok('颜文字类换文字两档的钮（缺省「直发 · 切换」）', (await modeChip()) === '直发 · 切换', await modeChip());
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mode').click()`);
    await sleep(200);
    ok('点一下 → 填入 · 切换（XZ.stkTextMode 本机持久）',
      (await modeChip()) === '填入 · 切换' && await ev(`XZ.stkTextMode()`) === 'fill');

    /* 文字「填入」档：点卡进输入栏，面板不关、消息不发 */
    const before = await ev(`(XZ.chat(XZ.contactId()).msgs || []).length`);
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); b.click(); return true;})()`);
    await sleep(200);
    const v1 = await ev(`document.querySelector('#cxInput').value`);
    await ev(`(function(){var b=document.querySelectorAll('#stkPanel .stk-body [data-t]')[1]; b.click(); return true;})()`);
    await sleep(200);
    const v2 = await ev(`document.querySelector('#cxInput').value`);
    ok('填入档：点卡进输入栏（第一条）', v1.indexOf('甲') >= 0, v1);
    ok('连点第二条：空格隔开不黏成一个词',
      v2.indexOf(' ') >= 0 && v2.indexOf('甲') >= 0 && v2.indexOf('乙') >= 0, v2);
    ok('填入不发消息、面板不收', await ev(`document.querySelector('#stkPanel').hidden`) === false &&
      await ev(`(XZ.chat(XZ.contactId()).msgs || []).length`) === before);
    /* 清输入栏，切回直发 */
    await ev(`document.querySelector('#cxInput').value=''; document.querySelector('#cxInput').dispatchEvent(new Event('input')); true`);
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mode').click()`);
    await sleep(200);
    ok('再点一下回直发（两档循环）',
      (await modeChip()) === '直发 · 切换' && await ev(`XZ.stkTextMode()`) === 'direct');
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); b.click(); return true;})()`);
    await sleep(250);
    ok('直发档：点卡当场发出（面板收起）', await ev(`document.querySelector('#stkPanel').hidden`) === true &&
      await ev(`(XZ.chat(XZ.contactId()).msgs || []).length`) === before + 1);
    ok('两枚记忆互不串：图片三档还在「自动」，文字档没跟着动',
      await ev(`XZ.stkSendMode()`) === 'auto' && await ev(`XZ.stkTextMode()`) === 'direct');

    /* ---- [B] 混排尺寸 ---- */
    console.log('\n=== [B] 图文混排的表情包回 110 档 ===');
    await ev(`(function(){
      XZ.push('me', '亲亲你', { kind: 'image', imgKind: 'sticker', media: 'x-nokey-inline' , inline: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
      XZ.push('me', '看这张', { kind: 'image', imgKind: 'image', media: 'x-nokey-inline2', inline: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
      XZ.push('me', '', { kind: 'image', imgKind: 'sticker', media: 'x-nokey-inline3', inline: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
      XZ.touch();
      return true;
    })()`);
    await sleep(400);
    const mixW = await ev(`(function(){
      var b = Array.from(document.querySelectorAll('.msg-bubble.pic.with-txt:not(.photo)')).pop();
      if (!b) return '';
      var img = b.querySelector('img');
      var cs = getComputedStyle(img);
      return cs.width + '|' + cs.aspectRatio + '|' + cs.objectFit;
    })()`);
    ok('混排表情包：宽 110px（跟单发同档）', mixW.indexOf('110px') === 0, mixW);
    ok('混排表情包：1/1 方框 ＋ contain（不裁画面）',
      /1\s*\/\s*1/.test(mixW) && mixW.indexOf('contain') > 0, mixW);
    const mixPhoto = await ev(`(function(){
      var b = Array.from(document.querySelectorAll('.msg-bubble.pic.with-txt.photo')).pop();
      if (!b) return '';
      var img = b.querySelector('img');
      var cs = getComputedStyle(img);
      return cs.width + '|' + cs.aspectRatio;
    })()`);
    ok('混排图片档照旧走 v19 口径（图跟正文同宽、非 1/1 方框，不被 110 档波及）',
      parseFloat(mixPhoto.split('|')[0]) < 110 && !/1\s*\/\s*1/.test(mixPhoto.split('|')[1] || ''), mixPhoto);
    const soloW = await ev(`(function(){
      var b = Array.from(document.querySelectorAll('.msg-bubble.pic:not(.with-txt):not(.photo)')).pop();
      if (!b) return '';
      return getComputedStyle(b.querySelector('img')).width;
    })()`);
    ok('单发表情包仍是 110（没被改回去）', soloW === '110px', soloW);

    /* ---- [C] 「我的」书 ---- */
    console.log('\n=== [C] 第三本书「我的」 ===');
    await openStk();
    ok('顶栏四本书：大众 / 公用 / 专属 / 我的',
      await ev(`Array.from(document.querySelectorAll('#stkPanel .stk-books button')).map(function(b){return b.textContent;}).join(',')`) === '大众,公用,专属,我的');
    await clickBook('我的');
    ok('点「我的」停在我的（空书不弹回）',
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-books button.on');return b?b.textContent:'';})()`) === '我的');
    ok('空书空态有「去添加」', await ev(`!!document.querySelector('#stkPanel .stk-empty [data-act="stk-my-open"]')`));
    await ev(`document.querySelector('#stkPanel .stk-empty [data-act="stk-my-open"]').click()`);
    await sleep(250);
    ok('「去添加」开本册管理器（管理钮变「返回」）',
      await ev(`!!document.querySelector('#stkPanel .stk-my')`) &&
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-hd .stk-mng');return b?b.textContent:'';})()`) === '返回');

    /* 建组（颜文字） */
    await ev(`(function(){
      var sel = document.querySelector('#stkPanel .stk-my-cat');
      sel.value = '颜文字'; sel.dispatchEvent(new Event('change'));
      var nm = document.querySelector('#stkPanel .stk-my-new .stk-my-nm');
      nm.value = '我的短语';
      document.querySelector('#stkPanel [data-myact="new"]').click();
      return true;
    })()`);
    await sleep(250);
    ok('建组落地（data.myStk 一组，名「我的短语」）',
      await ev(`XZ.myStkGroups().length`) === 1 &&
      await ev(`XZ.myStkGroups()[0].name`) === '我的短语');
    ok('新组当场展开（详情里有 textarea）',
      await ev(`!!document.querySelector('#stkPanel .stk-my-g.open .stk-my-tx')`));

    /* 添文字卡：三行，一行重复 */
    await ev(`(function(){
      var tx = document.querySelector('#stkPanel .stk-my-g.open .stk-my-tx');
      tx.value = '晚安喵\\n( ˘ ω ˘ )爱 you\\n晚安喵';
      document.querySelector('#stkPanel [data-myact="addtx"]').click();
      return true;
    })()`);
    await sleep(250);
    ok('添文字卡：重复的让开（3 行进 2 条）', await ev(`XZ.myStkGroups()[0].list.length`) === 2);
    ok('卡列表摆出来（带 × 删钮）',
      await ev(`document.querySelectorAll('#stkPanel .stk-my-c').length`) === 2);

    /* 改组名 */
    await ev(`(function(){
      var nm = document.querySelector('#stkPanel .stk-my-g.open .stk-my-nm2');
      nm.value = '我的短语改';
      document.querySelector('#stkPanel [data-myact="rename"]').click();
      return true;
    })()`);
    await sleep(250);
    ok('改组名落地', await ev(`XZ.myStkGroups()[0].name`) === '我的短语改');

    /* 删卡 */
    await ev(`document.querySelector('#stkPanel .stk-my-c .stk-my-x').click()`);
    await sleep(250);
    ok('点 × 删卡（2 → 1）', await ev(`XZ.myStkGroups()[0].list.length`) === 1);

    /* 浏览口径：TA 的池不认「我的」 */
    ok('面板浏览口径带 mine（stickerGroupsAll）',
      await ev(`XZ.stickerGroupsAll().some(function(g){return g.scope==='mine';})`));
    ok('TA 的池不认「我的」（stickerGroups 无 mine）',
      await ev(`XZ.stickerGroups().some(function(g){return g.scope==='mine';})`) === false);

    /* 返回浏览 → 本书能看到刚添的卡；点卡直发落账 book=mine */
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mng').click()`);
    await sleep(250);
    ok('「返回」回浏览视图（猫猫/小表情页签在，颜文字页签有货）',
      await ev(`!!document.querySelector('#stkPanel .stk-cats')`));
    await clickCat('颜文字');
    /* 删卡那步删的是列表第一张「晚安喵」，组里剩下的是第二条 */
    ok('我的书的颜文字正文是我的卡',
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); return b?b.getAttribute('data-t'):'';})()`) === '( ˘ ω ˘ )爱 you',
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); return b?b.getAttribute('data-t'):'';})()`));
    await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); b.click(); return true;})()`);
    await sleep(250);
    ok('我的书点卡照发（直发档）',
      await ev(`(XZ.chat(XZ.contactId()).msgs || []).slice(-1)[0].text`) === '( ˘ ω ˘ )爱 you');

    /* 【喜欢】架子认书 mine */
    await ev(`XZ.stkFavAdd(XZ.contactId(), 'like', { t: '晚安喵', cat: '颜文字', book: 'mine' }); true`);
    await sleep(150);
    await openStk();
    await clickBook('我的');
    await clickCat('颜文字');
    await ev(`(function(){var b=document.querySelector('#stkPanel [data-shelf="like"]'); if(b) b.click(); return true;})()`);
    await sleep(250);
    ok('【喜欢】架子认书：我的书里看得到 mine 条目',
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); return b?b.getAttribute('data-t'):'';})()`) === '晚安喵');
    ok('架子里的卡 data-fbook=mine（发出去落账也归 mine）',
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]'); return b?b.getAttribute('data-fbook'):'';})()`) === 'mine');

    /* 删组（带卡，走 XZ.confirm） */
    await ev(`document.querySelector('#stkPanel [data-shelf="like"]').click()`);
    await sleep(200);
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mng').click()`);
    await sleep(250);
    await ev(`document.querySelector('#stkPanel .stk-my-head').click()`);
    await sleep(200);
    await ev(`document.querySelector('#stkPanel [data-myact="delgroup"]').click()`);
    await sleep(250);
    ok('删组弹确认（XZ.confirm，不是原生 confirm）', await ev(`!!document.querySelector('.confirm')`));
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]'); if(b) b.click(); return true;})()`);
    await sleep(250);
    ok('确认后整组删掉', await ev(`XZ.myStkGroups().length`) === 0);

    /* 导出 → 导入 roundtrip（含 mine 格） */
    console.log('\n=== [D] 导出/导入带「我的」 ===');
    await ev(`(function(){
      var g = XZ.myStkAddGroup('emoji', '我的物件');
      XZ.myStkAddCards(g.id, ['🌫自', '🔖藏']);
      XZ.touch();
      return true;
    })()`);
    await sleep(150);
    /* 导入导出内核已改成进字卡库才加载；这里先预载再走自家包。 */
    await ev(`XZ.preloadRoute('cards')`);
    const pack = JSON.parse(await ev(`XZ.io.emit('xuzika').then(function(s){ window.__pack = s; return s; })`));
    ok('自家包带 mine 格（cat/name/list 齐全）',
      Array.isArray(pack.mine) && pack.mine.length === 1 &&
      pack.mine[0].cat === 'emoji' && pack.mine[0].name === '我的物件' &&
      pack.mine[0].list.join(',').indexOf('🌫自') >= 0, JSON.stringify(pack.mine || []).slice(0, 80));
    ok('言字卡格式不带 mine（本书不外借）',
      (await ev(`XZ.io.emit('ordinal').then(function(s){ return s; })`)).indexOf('"mine"') < 0);
    const rd = await ev(`(function(){
      var res = XZ.io.read(window.__pack);
      if (!res.mine || !res.mine.length) return 'NO-MINE';
      return XZ.io.mergeMine(res.mine).then(function (out) {
        return 'added:' + out.added + ' groups:' + XZ.myStkGroups().length;
      });
    })()`);
    ok('导入归并：cat+组名对上现有组，卡去重不翻倍',
      rd === 'added:0 groups:1', rd);
    ok('删干净再导一遍＝真能搬回来',
      await ev(`(function(){ XZ.data.myStk = []; XZ.touch();
        var res = XZ.io.read(window.__pack);
        return XZ.io.mergeMine(res.mine).then(function (out) {
          return 'added:' + out.added + ' name:' + (XZ.myStkGroups()[0] || {}).name;
        }); })()`) === 'added:2 name:我的物件');

    /* load 白名单：刷新不丢 */
    console.log('\n=== [E] load 白名单（刷新不丢） ===');
    await nav();
    ok('刷新后「我的」组还在（myStk 在 load 白名单里）',
      await ev(`XZ.myStkGroups().length`) === 1 &&
      await ev(`XZ.myStkGroups()[0].name`) === '我的物件');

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
