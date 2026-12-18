/* ===========================================================
   _smoke_profile_mine.cjs — 联系人主页「日程／状态／信件」我的与 TA 双栏 + 发布我的日程/状态（2026-12-18）
   跑法：node tools/_smoke_profile_mine.cjs
         XZ_SERVE=dist node tools/_smoke_profile_mine.cjs（起 dist 那份再跑一遍）

   量这些：
   0. 静态：core 有 dlMineOf/dlMinePost/dlMineDel、statusLogOf 按 side 分本、
      myStatusLogOf/myStatusPost/myStatusDel 与 by:'me'；view-profile 有 sideTabsHTML /
      三块 side 状态与发布表单；CSS v469 钩子；英译词条。
   1. 日程默认落在 TA 那栏：两格计数与接口一致、我的表单收起、「换一条」在。
   2. 切「我的」：表单露出、换一条收起；空发不落账；填三项点发布 → 进我的清单、
      我的日程接口有 by:'me' 那条、TA 的 dlLogOf 不混入我的句子、输入框清空、计数 +1。
   3. 切回 TA 那栏：我的那条不串进来；「换一条」重新露出。
   4. 刷新后我的日程还在；点条目上的 × 删掉后计数回落。
   5. 状态默认 TA 那栏（换一个在、我的表单收起）；切「我的」发一句 →
      进我的清单、myStatusOf 同读、statusLogOf(cid)（TA）不含我的句子、
      TA 的此刻状态 XZ.statusOf(cid) 不被顶掉；刷新还在；× 删掉。
   6. 信件：造一封我寄的 + 一封 TA 写来的；默认 TA 栏只显示 TA 的，
      切「我的」只显示我寄出的；两格计数分别对得上。
   7. 430 与 320 宽三个面板都不横溢、表单控件在屏内；零控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 9011;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-mine-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function staticChecks() {
  const core = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const prof = fs.readFileSync(path.join(ROOT, 'js', 'view-profile.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js', 'lang-en.js'), 'utf8');
  ok('S1 core 我的日程/状态接口与状态分本 · 字卡库配图池',
    /XZ\.dlMineOf\s*=\s*function/.test(core) &&
    /XZ\.dlMinePost\s*=\s*function/.test(core) &&
    /XZ\.dlMineDel\s*=\s*function/.test(core) &&
    /XZ\.dlImgPick\s*=\s*function/.test(core) &&
    /function libImgAutoPool/.test(core) &&
    /dlPoolByBook\('pic', c\)\.concat\(libImgAutoPool\(c\)\)/.test(core) &&
    /XZ\.statusLogOf\s*=\s*function\s*\(cid,\s*side\)/.test(core) &&
    /\(x\.by === 'me'\) === wantMe/.test(core) &&
    /XZ\.myStatusLogOf\s*=\s*function/.test(core) &&
    /XZ\.myStatusPost\s*=\s*function/.test(core) &&
    /by:\s*'me'/.test(core));
  ok('S2 view-profile 双栏与三块 side 状态/发布表单/选图接线',
    /function sideTabsHTML/.test(prof) && /function bindSideTabs/.test(prof) &&
    /view\.dlSide/.test(prof) && /view\.stSide/.test(prof) && /view\.ltSide/.test(prof) &&
    /id="dlMyPost"/.test(prof) && /id="stMyPost"/.test(prof) &&
    /id="dlMyPick"/.test(prof) && /function openPickSheet/.test(prof) &&
    /XZ\.dlImgPick\(cid\)/.test(prof) &&
    /XZ\.dlMinePost\(cid/.test(prof) && /XZ\.myStatusPost\(cid/.test(prof));
  const v469 = css.slice(css.indexOf('v469 · 联系人主页'));
  const v470 = css.slice(css.indexOf('v470 · 日程带图'));
  ok('S3 v469/v470 样式钩子：发布表单 / 双栏 / 删除叉 / 选图格',
    v469.length > 0 && /\.pf-mypost\{/.test(v469) &&
    /\.pf-side-tabs/.test(v469) && /\.pf-idel\{/.test(v469) &&
    /@media \(max-width:360px\)/.test(v469) &&
    v470.length > 0 && /\.pf-mypost-prev\{/.test(v470) &&
    /\.pf-pick-grid\{/.test(v470) && /\.pf-pick-cell\{/.test(v470));
  ok('S4 英译补新壳词',
    /'我的日程': 'My schedule'/.test(en) && /'我的状态': 'My status'/.test(en) &&
    /'我寄出的': 'Sent by me'/.test(en) && /'发 布': 'Publish'/.test(en) &&
    /'给日程带一张图': 'Add an image to schedule'/.test(en) &&
    /'＋ 带一张图': '\+ Add image'/.test(en));
}

(async () => {
  staticChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: SERVE, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server',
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
    const page = (list || []).find(t => t.type === 'page');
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

    const navProfile = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + token });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object'`);
        if (up) break;
        await sleep(150);
      }
      await ev(`location.hash = '#/profile?cid=c0'; 1`);
      for (let i = 0; i < 60; i++) {
        if (await ev(`!!document.querySelector('.pfpage')`)) { await sleep(250); return; }
        if (i === 18 || i === 36) await ev(`location.hash = '#/profile?cid=c0'; 1`);
        await sleep(150);
      }
      throw new Error('联系人主页没打开');
    };

    /* 准备一位干净的联系人（c0），清掉可能来自旧档的状态/日程/信件，仅留测试需要的 */
    await navProfile();
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = raw.ver || 6;
      raw.contacts = [{ id: 'c0', name: '阿甲', sign: '', avatar: '' }];
      raw.activeChat = 'c0';
      raw.dailylife = {};
      raw.misc = raw.misc || {};
      raw.misc.statusLog = [{ cid: 'c0', text: 'TA那边的旧状态', t: Date.now() - 3600000 }];
      raw.letters = [];
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await navProfile();
    await sleep(200);

    /* 造两张真图进字卡库【表情包】【图片】（本机 IDB 钥匙），换掉可能来自种子的图组 */
    await ev(`(async function(){
      var TINY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      await XZ.idbSet('pm-stk', TINY);
      await XZ.idbSet('pm-pic', TINY);
      (XZ.groups() || []).slice().forEach(function (g) {
        if (g && (g.category === '表情包' || g.category === '图片')) XZ.delGroup(g.id);
      });
      var g1 = XZ.newGroup({ name: '量具表情', category: '表情包', scope: 'public' });
      XZ.addCards(g1.id, ['idb:pm-stk']);
      var g2 = XZ.newGroup({ name: '量具图片', category: '图片', scope: 'public' });
      XZ.addCards(g2.id, ['idb:pm-pic']);
      XZ.touch();
      return true;
    })()`);
    await sleep(250);

    /* 1. 日程：默认 TA 那栏 */
    const sched0 = await ev(`(function(){
      var cid = 'c0';
      return {
        tabs: [].map.call(document.querySelectorAll('#pfPane .pf-side-tabs .gb-tab'), function(b){ return b.dataset.k + ':' + b.textContent.trim() + ':' + b.classList.contains('sel'); }),
        meN: document.querySelector('#dlMeN').textContent,
        taN: document.querySelector('#dlTaN').textContent,
        apiMe: XZ.dlMineOf(cid).length,
        apiTa: XZ.dlLogOf(cid).length,
        formHidden: getComputedStyle(document.querySelector('#dlMyForm')).display === 'none',
        refreshShown: getComputedStyle(document.querySelector('#dlRefresh')).display !== 'none'
      };
    })()`);
    ok('日程：双栏「TA的 / 我的」在，TA 在左且默认落在 TA 那栏',
      sched0.tabs.length === 2 && sched0.tabs[0].indexOf('ta:TA的:true') === 0 && sched0.tabs[1].indexOf('me:我的:') === 0,
      JSON.stringify(sched0.tabs));
    ok('日程：两格计数与接口一致（我的 0 / TA 有数）',
      sched0.meN === '0' && sched0.apiMe === 0 && sched0.taN === String(sched0.apiTa) && sched0.apiTa >= 1,
      JSON.stringify({ meN: sched0.meN, taN: sched0.taN, apiTa: sched0.apiTa }));
    ok('日程 TA 栏：我的表单收起、换一条在', sched0.formHidden && sched0.refreshShown);

    /* 2. 切「我的」并发布一条日程 */
    const schedMe0 = await ev(`(function(){
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]').click();
      return {
        formShown: getComputedStyle(document.querySelector('#dlMyForm')).display !== 'none',
        refreshHidden: getComputedStyle(document.querySelector('#dlRefresh')).display === 'none',
        empty: (document.querySelector('#dlHist .pf-empty') || {}).textContent || ''
      };
    })()`);
    ok('切「我的」：表单露出、换一条收起、空态提示发布',
      schedMe0.formShown && schedMe0.refreshHidden && schedMe0.empty.indexOf('还没发布自己的日程') >= 0,
      JSON.stringify(schedMe0));
    const emptyPost = await ev(`(function(){
      document.querySelector('#dlMyPost').click();
      return XZ.dlMineOf('c0').length;
    })()`);
    ok('空着发布不落账', emptyPost === 0, 'n=' + emptyPost);

    /* 2b. 带图发布：点「＋ 带一张图」开字卡库表情包/图片选图弹层，选一张后发布带图日程 */
    await ev(`document.querySelector('#dlMyPick').click(); 1`);
    await sleep(250);
    const pickSheet = await ev(`(function(){
      var tabs = [].map.call(document.querySelectorAll('#dlPickCats .gb-tab'), function (b) {
        return b.dataset.c + ':' + b.classList.contains('sel');
      });
      var local = !!document.querySelector('#dlPickLocal');
      document.querySelector('#dlPickCats .gb-tab[data-c="图片"]').click();
      var cells = document.querySelectorAll('#dlPickGrid .pf-pick-cell');
      var card = cells[0] && cells[0].getAttribute('data-card');
      if (cells[0]) cells[0].click();
      return { tabs: tabs, cellN: cells.length, card: card, local: local };
    })()`);
    await sleep(250);
    const picked = await ev(`(function(){
      return {
        prevShown: !document.querySelector('#dlMyPrev').hidden && !!document.querySelector('#dlMyPrev img'),
        pickText: document.querySelector('#dlMyPick').textContent,
        sheetGone: !document.querySelector('#dlPickGrid')
      };
    })()`);
    ok('选图弹层：表情包 / 图片两枚页签与「从本机选一张」在位，选图片类一张后收起并出预览',
      pickSheet.tabs.length === 2 && pickSheet.tabs[0] === '表情包:true' &&
      pickSheet.tabs[1] === '图片:false' && pickSheet.cellN === 1 &&
      pickSheet.card === 'idb:pm-pic' && pickSheet.local &&
      picked.prevShown && picked.pickText === '换一张图' && picked.sheetGone,
      JSON.stringify({ pickSheet: pickSheet, picked: picked }));

    const posted = await ev(`(function(){
      document.querySelector('#dlMyPlace').value = '在公司';
      document.querySelector('#dlMyAction').value = '整理字卡';
      document.querySelector('#dlMyMsg').value = '晚点找你';
      document.querySelector('#dlMyPost').click();
      var mine = XZ.dlMineOf('c0');
      var taTxt = JSON.stringify(XZ.dlLogOf('c0'));
      return {
        n: mine.length,
        by: mine[0] && mine[0].by,
        img: mine[0] && mine[0].img,
        hasInDom: document.querySelector('#dlHist').textContent.indexOf('整理字卡') >= 0 &&
                  document.querySelector('#dlHist').textContent.indexOf('在公司') >= 0 &&
                  document.querySelector('#dlHist').textContent.indexOf('晚点找你') >= 0,
        thumbInDom: !!document.querySelector('#dlHist .dl-thumb img'),
        count: document.querySelector('#dlCount').textContent,
        meN: document.querySelector('#dlMeN').textContent,
        cleared: document.querySelector('#dlMyPlace').value === '' &&
                 document.querySelector('#dlMyAction').value === '' &&
                 document.querySelector('#dlMyMsg').value === '',
        prevReset: document.querySelector('#dlMyPrev').hidden &&
                   document.querySelector('#dlMyPick').textContent.indexOf('带一张图') >= 0,
        taLeak: taTxt.indexOf('整理字卡') >= 0
      };
    })()`);
    ok('填三项带图发布：进我的清单记 img、缩略图在、我的接口 by:me、TA 的账不混入、输入/预览清空',
      posted.n === 1 && posted.by === 'me' && posted.img === 'idb:pm-pic' &&
      posted.hasInDom && posted.thumbInDom &&
      posted.count === '共 1 条' && posted.meN === '1' && posted.cleared && posted.prevReset && !posted.taLeak,
      JSON.stringify(posted));

    /* 3. 切回 TA 那栏 */
    const backTa = await ev(`(function(){
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="ta"]').click();
      return {
        formHidden: getComputedStyle(document.querySelector('#dlMyForm')).display === 'none',
        refreshShown: getComputedStyle(document.querySelector('#dlRefresh')).display !== 'none',
        myLeak: document.querySelector('#dlHist').textContent.indexOf('整理字卡') >= 0
      };
    })()`);
    ok('切回 TA 栏：我的日程不串进来、换一条重新露出', backTa.formHidden && backTa.refreshShown && !backTa.myLeak,
      JSON.stringify(backTa));

    /* 4. 刷新后还在；× 删掉 */
    await navProfile();
    const afterReload = await ev(`(function(){
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]').click();
      var mine = XZ.dlMineOf('c0');
      var inDom = document.querySelector('#dlHist').textContent.indexOf('整理字卡') >= 0 &&
                  !!document.querySelector('#dlHist .pf-idel') &&
                  !!document.querySelector('#dlHist .dl-thumb img');
      document.querySelector('#dlHist .pf-idel').click();
      return {
        persisted: mine.length === 1,
        inDom: inDom,
        afterDel: XZ.dlMineOf('c0').length,
        domGone: document.querySelector('#dlHist').textContent.indexOf('整理字卡') < 0,
        meN: document.querySelector('#dlMeN').textContent
      };
    })()`);
    ok('刷新后我的带图日程还在（缩略图还在），点 × 删掉后计数回落',
      afterReload.persisted && afterReload.inDom && afterReload.afterDel === 0 &&
      afterReload.domGone && afterReload.meN === '0',
      JSON.stringify(afterReload));

    /* 4b. 联系人（TA）的日程也能带字卡库【表情包】【图片】里的图 */
    const taImgs = await ev(`(function(){
      var seen = {};
      var allow = { 'idb:pm-stk': 1, 'idb:pm-pic': 1 };
      var allOK = true;
      for (var i = 0; i < 12; i++) {
        var cur = XZ.dlRefresh('c0', false);
        if (!cur || !cur.img) { allOK = false; continue; }
        if (!allow[cur.img]) allOK = false;
        seen[cur.img] = 1;
      }
      var pick = XZ.dlImgPick('c0');
      var cur2 = XZ.dlOf('c0');
      var log = XZ.data.dailylife.c0.log || [];
      var last = log[log.length - 1];
      return {
        imgs: Object.keys(seen).sort(),
        allOK: allOK,
        pickN: pick.length,
        pickCats: pick.map(function (e) { return e.cat; }).sort().join(','),
        curImg: cur2.img || '',
        logSync: !!last && last.img === cur2.img
      };
    })()`);
    const taDom = await ev(`(function(){
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="ta"]').click();
      return { thumb: !!document.querySelector('#dlHist .dl-thumb img') };
    })()`);
    ok('TA 日程也能从字卡库【表情包】【图片】抽图：12 次刷新都带库里的图、历史同步、TA 栏渲染缩略图',
      taImgs.allOK && taImgs.imgs.length === 2 && taImgs.pickN === 2 &&
      taImgs.pickCats === '图片,表情包' &&
      (taImgs.curImg === 'idb:pm-stk' || taImgs.curImg === 'idb:pm-pic') &&
      taImgs.logSync && taDom.thumb,
      JSON.stringify({ taImgs: taImgs, taDom: taDom }));

    /* 5. 状态：默认 TA；切我的发布 */
    await ev(`document.querySelector('.pf-tab[data-k="status"]').click()`);
    await sleep(150);
    const st0 = await ev(`(function(){
      return {
        tabs: [].map.call(document.querySelectorAll('#pfPane .pf-side-tabs .gb-tab'), function(b){ return b.dataset.k + ':' + b.classList.contains('sel'); }),
        formHidden: getComputedStyle(document.querySelector('#stMyForm')).display === 'none',
        rollShown: getComputedStyle(document.querySelector('#pfRoll')).display !== 'none',
        taN: document.querySelector('#stTaN').textContent,
        apiTa: XZ.statusLogOf('c0').length
      };
    })()`);
    ok('状态：双栏 TA 在左、默认 TA 栏（换一个在、我的表单收起、计数一致）',
      st0.tabs.length === 2 && st0.tabs[0] === 'ta:true' && st0.tabs[1] === 'me:false' && st0.formHidden && st0.rollShown &&
      st0.taN === String(st0.apiTa), JSON.stringify(st0));
    const stMe0 = await ev(`(function(){
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]').click();
      var apiBefore = XZ.statusOf('c0');
      document.querySelector('#stMyPost').click();
      var emptyN = XZ.myStatusLogOf('c0').length;
      document.querySelector('#stMyText').value = '今天有点想你';
      document.querySelector('#stMyPost').click();
      var mine = XZ.myStatusLogOf('c0');
      var taLog = XZ.statusLogOf('c0');
      return {
        emptyN: emptyN,
        n: mine.length,
        text: mine[0] && mine[0].text,
        by: mine[0] && mine[0].by,
        myNow: XZ.myStatusOf('c0'),
        inDom: document.querySelector('#stHist').textContent.indexOf('今天有点想你') >= 0,
        taLeak: taLog.some(function(x){ return x && x.text === '今天有点想你'; }),
        taStatusKept: XZ.statusOf('c0') === apiBefore,
        rollHidden: getComputedStyle(document.querySelector('#pfRoll')).display === 'none',
        cleared: document.querySelector('#stMyText').value === '',
        meN: document.querySelector('#stMeN').textContent
      };
    })()`);
    ok('状态我的栏：空发不落账；发布后进我的清单/myStatusOf、不混进 TA 历史也不顶 TA 此刻状态、输入清空',
      stMe0.emptyN === 0 && stMe0.n === 1 && stMe0.text === '今天有点想你' && stMe0.by === 'me' &&
      stMe0.myNow === '今天有点想你' && stMe0.inDom && !stMe0.taLeak && stMe0.taStatusKept &&
      stMe0.rollHidden && stMe0.cleared && stMe0.meN === '1',
      JSON.stringify(stMe0));

    await navProfile();
    await ev(`document.querySelector('.pf-tab[data-k="status"]').click()`);
    await sleep(150);
    const stReload = await ev(`(function(){
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]').click();
      var inDom = document.querySelector('#stHist').textContent.indexOf('今天有点想你') >= 0;
      document.querySelector('#stHist .pf-idel').click();
      return { inDom: inDom, afterDel: XZ.myStatusLogOf('c0').length,
               taStill: XZ.statusLogOf('c0').length > 0 };
    })()`);
    ok('刷新后我的状态还在，× 删掉后我的历史归零、TA 历史仍在',
      stReload.inDom && stReload.afterDel === 0 && stReload.taStill,
      JSON.stringify(stReload));

    /* 6. 信件：我的 / TA 分开 */
    await ev(`(function(){
      var now = Date.now();
      XZ.letters().push({ id: 'l_me_1', from: 'me', cid: 'c0', text: '我寄出的一封', t: now, read: true });
      XZ.letters().push({ id: 'l_ta_1', from: 'ta', kind: 'proactive', cid: 'c0', text: 'TA写来的一封', t: now, read: false });
      XZ.save(); XZ.touch(); return true;
    })()`);
    await sleep(200);
    const lt0 = await ev(`(function(){
      document.querySelector('.pf-tab[data-k="letter"]').click();
      var ta = document.querySelector('#ltList').textContent;
      var res = {
        meN: document.querySelector('#ltMeN').textContent,
        taN: document.querySelector('#ltTaN').textContent,
        tabOrder: [].map.call(document.querySelectorAll('#pfPane .pf-side-tabs .gb-tab'), function(b){
          return b.dataset.k + ':' + b.classList.contains('sel');
        }).join(','),
        onlyTa: ta.indexOf('TA写来的一封') >= 0 && ta.indexOf('我寄出的一封') < 0,
        taCount: document.querySelectorAll('#ltList .lt-item').length
      };
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]').click();
      var me = document.querySelector('#ltList').textContent;
      res.onlyMe = me.indexOf('我寄出的一封') >= 0 && me.indexOf('TA写来的一封') < 0;
      res.meCount = document.querySelectorAll('#ltList .lt-item').length;
      res.meHead = (document.querySelector('#ltList .lt-tt') || {}).textContent || '';
      return res;
    })()`);
    ok('信件：两格计数分开，默认 TA 栏只显示 TA 写来的（TA 在左），切我的只显示我寄出的',
      lt0.meN === '1' && lt0.taN === '1' && lt0.onlyTa && lt0.taCount === 1 &&
      lt0.onlyMe && lt0.meCount === 1 && lt0.meHead === '我寄出的' &&
      lt0.tabOrder === 'ta:true,me:false',
      JSON.stringify(lt0));

    /* 7. 窄屏 430 / 320 不横溢，表单控件在屏内 */
    const fitAt = async (w, h) => {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(180);
      const out = {};
      for (const k of ['sched', 'status', 'letter']) {
        await ev(`document.querySelector('.pf-tab[data-k="${k}"]').click(); 1`);
        await sleep(100);
        await ev(`(function(){ var b=document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]'); if(b) b.click(); return 1; })()`);
        await sleep(100);
        out[k] = await ev(`(function(){
          var over = document.documentElement.scrollWidth - window.innerWidth;
          var form = document.querySelector('#pfPane .pf-mypost');
          var formOk = !form || getComputedStyle(form).display === 'none' ||
            (function(){ var r = form.getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1; })();
          return { over: over, formOk: formOk };
        })()`);
      }
      return out;
    };
    const fit430 = await fitAt(430, 920);
    const fit320 = await fitAt(320, 720);
    const fitAllOk = (o) => ['sched', 'status', 'letter'].every(function (k) { return o[k].over <= 1 && o[k].formOk; });
    ok('430 宽：三个面板与发布表单都不横溢、控件在屏内', fitAllOk(fit430), JSON.stringify(fit430));
    ok('320 宽：三个面板与发布表单都不横溢、控件在屏内', fitAllOk(fit320), JSON.stringify(fit320));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
