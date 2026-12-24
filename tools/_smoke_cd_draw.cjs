/* ===========================================================
   _smoke_cd_draw.cjs — 字卡抽屉（聊天页底栏 #cdPanel）：随机抽取四屉 × 两种模式
   跑法：node tools/_smoke_cd_draw.cjs（自起 8796 server）

   背景（2026-11-19 用户口径两批；2026-11-21 池子并口）：
   1. 字卡抽屉从聊天页底栏**收进联系人页**（点头像进的那一页，第九枚入口「字卡」），
      底栏那枚「抽字卡」功能钮删了。
   2. 四屉：「随手抽几张 TA 想收到的话 / 正在想的话 / 没说出口的话 / 的秘密」。
      【2026-11-21 池子并口】四屉同一口池子＝字卡库「公用＋专属」两本书的主字卡
      （XZ.pool('main')，用户圈四枚 chip 口径「应该都是从字卡库的【公用字卡】和
      【专属字卡】里抽取」）——原三屉各挂的主题册（d-wished/d-unsaid/d-secret）
      出厂即空库后永远是空的，退役不再当池子。
   3. 两种模式：我自己抽（800ms 短拍当场落）／请 TA 抽（静候 3 秒，
       TA 答应有概率 XZ.CD_OK_PCT 出厂 70——拒绝只落回话，不抽、不消费冷却）。
   4. 抽 2~10 张整屉覆盖；四屉各一本 10 分钟冷却互不牵连，抽完才起算；
       跨屉去重（别一直显示重复的字）。
   5. 翻库点一张发进聊天：联系人页不许调聊天页的 reply()（三页红线），
       TA 的回话走 core 的 XZ.cardReplyLater。
   6. 账在 data.cdDraw（按人各一本 {cards, at, by}），必须进 XZ.load 白名单。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8796;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-cddraw-' + Date.now());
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
    const nav = async (hash, sel) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector(${JSON.stringify(sel || '.view.cx')})`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    /* 聊天底栏开抽屉面板（2026-11-19 晚定稿：抽屉只住在聊天里） */
    const openCards = async () => {
      const there = await ev(`(function(){return !!document.querySelector('#cdPanel:not([hidden]) .cd-pane');})()`);
      if (there) return;
      if (!(await ev(`!!document.querySelector('.view.cx')`))) await nav('#/home', '.view.cx');
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b) b.click(); return true;})()`);
      await sleep(350);
    };
    /* 数据动了之后重挂一份（面板没有页签可点，收起再开＝新挂） */
    const remountCards = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b&&b.classList.contains('on')) b.click(); return true;})()`);
      await sleep(200);
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b) b.click(); return true;})()`);
      await sleep(350);
    };
    const drawBtn = (k) => ev(`(document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="${k}"]') || {}).textContent || ''`);
    const cards = () => ev(`Array.from(document.querySelectorAll('#cdPanel .cd-card')).map(function(b){return b.textContent;})`);
    const bodyTxt = () => ev(`(function(){var b=document.querySelector('#cdPanel .cd-body'); return b?b.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    const atOf = (k) => ev(`XZ.cdDrawAt('c0','${k}')`);
    const recOf = (k) => ev(`(function(){var r=XZ.cdDrawOf('c0')['${k}']; return {n:(r.cards||[]).length, at:r.at, by:r.by||'', cards:(r.cards||[]).slice()};})()`);
    /* 某一屉的池子（core 同一口径；2026-11-21 起四屉同一口，传谁都一样） */
    const poolOf = (k) => ev(`(function(){var d=null; (XZ.CD_DRAWS||[]).forEach(function(x){if(x.k==='${k}')d=x;}); return XZ.cdPoolOf(d);})()`);
    const modeBtns = () => ev(`document.querySelectorAll('#cdPanel [data-cdact]').length`);

    console.log('\n=== 聊天页「抽字卡」抽屉（就地面板）：随机抽取四屉 × 两种模式 ===');
    /* 冷启动一律落回聊天页（2026-11-20 boot 抹 hash）——先落聊天，再站内切进联系人页 */
    await nav('#/home', '.view.cx');
    /* 2026-12-24 起抽取冷却出厂 0（无冷却）；本支仍量手填 10 分那条老路。 */
    await ev(`XZ.data.settings.drawCoolMin=10; XZ.save();`);
    await ev(`location.hash = '#/profile?cid=c0'`);
    for (let i = 0; i < 40 && !(await ev(`!!document.querySelector('.view.pfpage')`).catch(() => false)); i++) await sleep(150);
    ok('【反向对照】联系人页快捷入口里已没有「字卡」页签（抽屉只住在聊天里）',
      !(await ev(`!!document.querySelector('.pf-tab[data-k="cards"]')`)));
    /* 底栏那枚点开：在聊天里就地弹出抽屉面板（2026-11-19 晚放回，paneCards 经 XZ.cdPaneMount 挂载） */
    await nav('#/home', '.view.cx');
    const navBtn = await ev(`!!document.querySelector('.cx-nav [data-act="cards"]')`);
    ok('底栏最左「抽字卡」钮在（2026-11-19 晚放回）', navBtn === true);
    if (navBtn) {
      await ev(`document.querySelector('.cx-nav [data-act="cards"]').click()`);
      await sleep(400);
      ok('点了在聊天里就地弹出抽屉面板（不跳页）',
        await ev(`!!document.querySelector('.view.cx') && !!document.querySelector('#cdPanel:not([hidden]) .cd-pane .cd-acts')`));
      ok('面板里有抽控行四屉 chip',
        await ev(`document.querySelectorAll('#cdPanel .stk-draw').length`) === 4);
    }
    await openCards();

    /* 2. 【出厂空库口径，2026-11-20】先验空池空态：出厂不给预设卡，
          池子空时四屉都摆「字卡库里还没有能抽的主字卡」＋「去字卡库」，模式钮收起来
          （2026-11-21 池子并口后不再分「哪本册子」，统一指路两本书） */
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="wish"]').click()`);
    await sleep(300);
    ok('【空库】池空＝字卡库空态文案（指路公用/专属两本书）＋「去字卡库」，不给模式钮',
      /还没有能抽的主字卡/.test(await bodyTxt()) &&
      /公用/.test(await bodyTxt()) && /专属/.test(await bodyTxt()) &&
      !!await ev(`document.querySelector('#cdPanel [data-act="cd-lib"]')`) &&
      (await modeBtns()) === 0, JSON.stringify(await bodyTxt()).slice(0, 60));

    /* -- 造局面（2026-11-21 池子并口后，四屉都吃字卡库两本书，得连书一起建）：
          公用一本 + 专属（c0）一本，各 20 张记号卡（保证 2~10 有得抽、去重躲得开）；
          另造三本反向对照册——别位专属（c1）/停用组/非主字卡类，都不许进四屉的池子 -- */
    await ev(`(function(){
      function mk(name, scope, tag, n, contactId){
        var g = XZ.newGroup({ name: name, category: '主字卡', scope: scope, contactId: contactId || '' });
        var a = []; for (var i = 1; i <= n; i++) a.push(tag + i);
        XZ.addCards(g.id, a);
        return g.id;
      }
      mk('公用册', 'public', '公用记号', 20);
      mk('专属册', 'own', '专属记号', 20, 'c0');
      mk('别位专属', 'own', '别位专属记号', 5, 'c1');       /* 别的联系人那本专属 */
      var offId = mk('停用册', 'public', '停用记号', 5);
      XZ.setGroup(offId, { off: true });                     /* 停用的组抽不到 */
      var kaId = mk('颜文字册', 'public', '颜文字记号', 5);
      XZ.setGroup(kaId, { category: '颜文字' });             /* 只有主字卡进池 */
      XZ.touch(); return true;
    })()`);
    await sleep(300);
    await remountCards();
    await sleep(300);

    /* 2a. 【池子口径，2026-11-21】四屉同一口＝公用＋专属两本书的主字卡；
           别位专属／停用组／非主字卡类都不进池 */
    {
      const pw = await poolOf('wish'), ps = await poolOf('secret');
      ok('【口径】池子来自两本书：公用记号与专属记号都在',
        pw.some(t => /^公用记号/.test(t)) && pw.some(t => /^专属记号/.test(t)),
        'pool=' + pw.length);
      ok('【反向对照】别位专属／停用组／非主字卡类不进池子',
        !pw.some(t => /^别位专属记号/.test(t)) &&
        !pw.some(t => /^停用记号/.test(t)) &&
        !pw.some(t => /^颜文字记号/.test(t)));
      ok('【口径】四屉同一口：wish 与 secret 的池子完全一致',
        JSON.stringify(pw) === JSON.stringify(ps));
    }

    /* 1. 抽控行：行头小注「随手抽几张」＋四枚短 chip（2026-11-19 三改口径：
          省略重复的字、并列一行——别回「四枚各写全一句」那版） */
    ok('抽控行并列一行：行头小注「随手抽几张」',
      (await ev(`(document.querySelector('#cdPanel .cd-acts-t') || {}).textContent || ''`)) === '随手抽几张');
    ok('想收到的（wish 短 chip）',
      (await drawBtn('wish')) === '想收到的', JSON.stringify(await drawBtn('wish')));
    ok('正在想的（think 短 chip）', (await drawBtn('think')) === '正在想的', JSON.stringify(await drawBtn('think')));
    ok('没说出口的（unsaid 短 chip）', (await drawBtn('unsaid')) === '没说出口的', JSON.stringify(await drawBtn('unsaid')));
    ok('秘密（secret 短 chip）', (await drawBtn('secret')) === '秘密', JSON.stringify(await drawBtn('secret')));

    /* 2b. 造完局面再点：不抽，两枚模式钮直接在空态里 */
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="wish"]').click()`);
    await sleep(300);
    ok('点那枚只开抽屉视图（不自动抽）：空态＋两枚模式钮',
      /这一屉还没抽过/.test(await bodyTxt()) && (await modeBtns()) === 2, JSON.stringify(await bodyTxt()).slice(0, 50));
    ok('模式钮两种：我自己抽一屉 / 请 TA 抽一屉',
      await ev(`(document.querySelector('#cdPanel [data-cdact="me"]')||{}).textContent`) === '我自己抽一屉' &&
      /抽一屉$/.test(String(await ev(`(document.querySelector('#cdPanel [data-cdact="ta"]')||{}).textContent`))));

    /* 3. 我自己抽：800ms 短拍当场落屉（by=me），卡全部来自公用＋专属主字卡池 */
    await ev(`document.querySelector('#cdPanel [data-cdact="me"]').click()`);
    await sleep(300);
    ok('我自己抽＝洗一洗的短拍（正在随机为你抽取…）', /正在随机为你抽取/.test(await bodyTxt()));
    await sleep(900);
    const w1 = await recOf('wish');
    const wishPool = await poolOf('wish');
    ok('短拍落屉：2~10 张、全部来自「公用＋专属」主字卡池', w1.n >= 2 && w1.n <= 10 && w1.cards.every(t => wishPool.indexOf(t) >= 0),
      'n=' + w1.n + ' ' + JSON.stringify(w1.cards.slice(0, 2)));
    ok('记的是我抽的（by=me）＋钟已起算', w1.by === 'me' && w1.at > 0);
    ok('屉底摆「上次抽取 · 我抽的 · 后能再抽」，冷却里模式钮收起来',
      /我抽的/.test(await bodyTxt()) && /后能再抽/.test(await bodyTxt()) && (await modeBtns()) === 0);

    /* 4. think 屉（主字卡池）：跨屉去重——不重复 wish 眼下摆着的字 */
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="think"]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#cdPanel [data-cdact="me"]').click()`);
    await sleep(1200);
    const t1 = await recOf('think');
    ok('think 屉 2~10 张（主字卡池）', t1.n >= 2 && t1.n <= 10, 'n=' + t1.n);
    ok('【跨屉去重】think 不重复 wish 眼下摆着的字',
      w1.cards.every(c => t1.cards.indexOf(c) < 0), JSON.stringify(t1.cards.slice(0, 2)));
    ok('【反向对照】wish 屉没被牵连（四本冷却互不相干）',
      JSON.stringify((await recOf('wish')).cards) === JSON.stringify(w1.cards));

    /* 5. 请 TA 抽：静候 3 秒 → 答应（概率钉 100）→ 秘密屉也吃同一口两本书的池子 */
    await ev(`XZ.CD_OK_PCT = 100`);
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="secret"]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#cdPanel [data-cdact="ta"]').click()`);
    await sleep(400);
    ok('请 TA 抽＝静候 3 秒（「联系人」正在随机为你抽取中…）', /正在随机为你抽取中/.test(await bodyTxt()));
    ok('【静候中】钟还没起算、卡片还没落', (await atOf('secret')) === 0);
    await sleep(2800);
    const s1 = await recOf('secret');
    const secretPool = await poolOf('secret');
    ok('答应了：秘密 2~10 张、也来自「公用＋专属」主字卡池（四屉同一口）',
      s1.n >= 2 && s1.n <= 10 && s1.cards.every(t => secretPool.indexOf(t) >= 0),
      'n=' + s1.n + ' ' + JSON.stringify(s1.cards.slice(0, 2)));
    ok('记的是 TA 抽的（by=ta），屉底跟着换称呼', s1.by === 'ta' && /TA 抽的/.test(await bodyTxt()));

    /* 6. 请 TA 抽被拒绝（概率钉 0）：只落回话，不抽、不消费冷却 */
    await ev(`XZ.CD_OK_PCT = 0`);
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="unsaid"]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#cdPanel [data-cdact="ta"]').click()`);
    await sleep(600);
    ok('拒绝了也先把 3 秒静候演完', /正在随机为你抽取中/.test(await bodyTxt()));
    await sleep(2600);
    ok('拒绝只落一块回话（想了想，这次先没答应）',
      /这次先没答应/.test(await bodyTxt()) && (await modeBtns()) === 2, JSON.stringify(await bodyTxt()).slice(0, 60));
    const u0 = await recOf('unsaid');
    ok('【反向对照】拒绝不落账、不消费冷却', u0.n === 0 && u0.at === 0);

    /* 7. 拒绝块上换「我自己抽」：当场落 unsaid 屉（by=me） */
    await ev(`document.querySelector('#cdPanel [data-cdact="me"]').click()`);
    await sleep(1200);
    const u1 = await recOf('unsaid');
    const unsaidPool = await poolOf('unsaid');
    ok('拒绝后换自己抽：unsaid 落屉、来自同一口主字卡池、记我抽的',
      u1.n >= 2 && u1.n <= 10 && u1.cards.every(t => unsaidPool.indexOf(t) >= 0) && u1.by === 'me',
      'n=' + u1.n);

    /* 8. 重抽整屉覆盖＋不重样：拨过 wish 的钟再抽，新屉不重复旧屉摆过的字 */
    await ev(`(function(){ XZ.cdDrawOf('c0').wish.at -= 620000; XZ.touch(); return true; })()`);
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="wish"]').click()`);
    await sleep(300);
    ok('到点了模式钮回来（冷却里收着、过了才摆）', (await modeBtns()) === 2);
    await ev(`document.querySelector('#cdPanel [data-cdact="me"]').click()`);
    await sleep(1200);
    const w2 = await recOf('wish');
    ok('重抽整屉覆盖，且不重复上一屉摆过的字（别一直显示重复的字）',
      w2.n >= 2 && w2.cards.every(c => w1.cards.indexOf(c) < 0) && w2.at > w1.at,
      'n=' + w2.n + ' ' + JSON.stringify(w2.cards.slice(0, 2)));

    /* 9. 抽到一半翻去别的页签＝这屉不要了（拿 think 试：拨钟 → 请 TA 抽 → 静候中切走） */
    await ev(`XZ.CD_OK_PCT = 100`);
    await ev(`(function(){ XZ.cdDrawOf('c0').think.at -= 620000; XZ.touch(); return true; })()`);
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="think"]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#cdPanel [data-cdact="ta"]').click()`);
    await sleep(600);
    const tBefore = await recOf('think');
    await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b&&b.classList.contains('on')) b.click(); return true;})()`);
    await sleep(3200);
    const tAfter = await recOf('think');
    ok('【反向对照】静候中把面板收起＝不落账、钟也没消费',
      JSON.stringify(tAfter.cards) === JSON.stringify(tBefore.cards) && tAfter.at === tBefore.at);
    await openCards();
    ok('重开面板，还停在 think 屉上', (await cards()).length >= 2, JSON.stringify((await cards()).slice(0, 2)));

    /* 10. 屉里点一张＝发进聊天（联系人页不许调 reply——回话走 cardReplyLater） */
    const shown = await cards();
    const one = shown[0];
    const nBefore = await ev(`XZ.chat('c0').msgs.length`);
    await ev(`document.querySelector('#cdPanel .cd-card').click()`);
    await sleep(400);
    const lastMsg = await ev(`(function(){var a=XZ.chat('c0').msgs; var m=a[a.length-1]; return m?m.from+'|'+m.text:'';})()`);
    ok('屉里点一张就发进聊天', (await ev(`XZ.chat('c0').msgs.length`)) === nBefore + 1 && lastMsg === 'me|' + one, lastMsg);
    ok('发完面板不收（抽屉开着接着挑）', await ev(`!!document.querySelector('#cdPanel:not([hidden]) .cd-pane')`) === true);
    /* 2026-11-21 用户圈图口径：翻库那套（书／搜索／分组／整本卡列表／翻回按钮）整块撤下，
       抽屉只留顶部四屉 + 当前那一屉的内容（见 view-profile 的 paneCards） */
    ok('翻库那套已撤（无书／搜索／分组／翻回按钮）',
      !(await ev(`!!document.querySelector('#cdPanel .cd-q')`)) &&
      !(await ev(`!!document.querySelector('#cdPanel .cd-chips')`)) &&
      !(await ev(`!!document.querySelector('#cdPanel .cd-bookrow')`)) &&
      !(await ev(`!!document.querySelector('#cdPanel [data-act="cd-back"]')`)));
    ok('回话分两路：聊天壳走聊天页自己的 reply（XZ.cxReply），别的挂点兜底 cardReplyLater',
      (await ev(`typeof XZ.cxReply === 'function' && typeof XZ.cardReplyLater === 'function'`)));

    /* 11. 库空＝空态指路（2026-11-21 池子并口后，四屉吃同一本书——
          把两本书整个清空 ＋ 清屉，池子一空四屉都该指路） */
    await ev(`(function(){ XZ.data.groups = []; XZ.cdDrawOf('c0').secret.cards = []; XZ.cdDrawOf('c0').secret.at = 0; XZ.touch(); return true; })()`);
    await ev(`document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="secret"]').click()`);
    await sleep(300);
    const emptyTxt = await bodyTxt();
    ok('库空＝空态指路「去字卡库」（指路两本书），模式钮不摆',
      /还没有能抽的主字卡/.test(emptyTxt) &&
      / · 秘密/.test(emptyTxt) &&
      await ev(`document.querySelectorAll('#cdPanel [data-act="cd-lib"]').length`) >= 1 &&
      (await modeBtns()) === 0,
      JSON.stringify(emptyTxt).slice(0, 60));

    /* 12. 刷新持久：卡、钟、谁抽的都在（load 白名单接住了 cdDraw） */
    const saved = await recOf('unsaid');
    await ev(`XZ.CD_OK_PCT = 70; XZ.touch();`);
    await nav('#/home', '.view.cx');
    await openCards();
    const kept = await ev(`(function(){ try { return XZ.cdDrawOf('c0')['unsaid']; } catch(e) { return null; } })()`);
    ok('刷新后 unsaid 屉原样（卡、时钟、谁抽的都在）',
      !!kept && JSON.stringify(kept.cards) === JSON.stringify(saved.cards) && kept.at === saved.at && kept.by === saved.by,
      'n=' + (kept && kept.cards.length) + ' by=' + (kept && kept.by));
    /* 【反向对照】白名单漏登记＝整桶扔：源头检查 core.js 的接档清单里必须有 cdDraw
       （dailylife/gifts/asAt 都这么漏过——漏了这份断言必红。
       XZ.load 在 sound.js 里被包过一层，toString() 看不到原函数，直接 fetch 源文件查。） */
    ok('【反向对照】core.js 的接档白名单里有 cdDraw（漏了刷新即丢）',
      /'cdDraw'/.test(await ev(`(async function(){ var t = await (await fetch('js/core.js')).text(); return t; })()`)));

    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n==== _smoke_cd_draw : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 300);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
