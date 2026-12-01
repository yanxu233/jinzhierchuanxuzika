/* ===========================================================
   _smoke_glyph.cjs — 抽字符（QQ 幸运字符口径，带反向对照）
   跑法：node tools/_smoke_glyph.cjs（自起 8781 server）

   2026-11-20 定稿：每枚字符＝**一个 emoji ＋ 一个英文词（当 id）＋ 中文名 ＋ 一句寓意**；
   十册 114 枚（心愿/星夜/时序/山海/烟火/草木/信物/好运/暖屋/晴雨）。字母 SVG 六版全否，
   图案一律 emoji；旧 id 走 GLYPH_ALIAS 迁移，老集邮册不丢。**纯随机、不编叙事**——
   will/stray 两档说法与 mode 字段已删，重复只说「又叠上一枚」。
   我每日限抽 3 枚（零点补满）；TA 挂 30 秒钟，每 2~5 小时自己抽一枚、
   每天最多 2 枚（XZ.GLYPH_TA_DAILY：之前只有间隔没有上限，挂一整天十几枚，
   用户报「联系人一直在抽字符」；首次进站 5~15 分钟先来一枚）
   落一条聊天旁注（点开摊详情）。字池与字卡库硬隔离。

   量这些：
   1. 出厂字符池：十册、词与名全唯一、总 114 枚、档位表一致；
      每枚都有 emoji 图案（无 SVG）、寓意一句不空。
   2. 抽取分布：纯随机、档位出货率 ≈ 85/13/2（5000 次统计）。
   3. 我抽：每日 3 枚、抽一枚落 mine、额度用尽给话不落账；跨天懒重置。
   4. TA 钟（glyphTick）：没到点不动、到点只抽一枚再重排、过点不补一串；
      按天额度 taLeft（出 2 枚后不再落卡、钟拨到明天；跨天补满）；
      落卡带 m.glyph（id＋tier＋dup，无 mode）与可读 m.text。
   5. 硬隔离：池里的字符不进 XZ.pool('main')、不算 cardCount。
   6. 聊天旁注：{昵称} 抽到了字符「emoji」，点开是 emoji＋词＋名/档位/谁抽的＋寓意；
      m.glyph 进 msgKey——payload 一变那行跟着换。
   7. 白名单：刷新后账还在；旧字池的键（按字记）当场清掉。
   8. 反向对照：
      a) 池里的词注进主池 → 「不进 pool」断言必须翻红；
      b) 手工把旧卡的 g-flash 摘掉 → 「卡随 payload 换」断言必须翻红；
      c) glyphs 剥出存档再刷新 → 「刷新还在」断言必须翻红。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8781;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-glyph-' + Date.now());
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
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(160);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    /* ⚠ 2026-11-20：app.js boot 起「冷启动一律落回聊天页」（把带回来的 hash 用
       replaceState 抹平）——所以**不能靠带 hash 的 URL 直接打开某页**，
       那样必被抹回 home、量具全超时。改法：先开首页，再由页面内写 hash 跳。 */
    const nav = async (hash, sel) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      /* 先等**首页真的挂上**（路由与 hashchange 监听都就位）再写 hash——
         只等 typeof XZ 会太早（core 已加载、app 的路由还没绑），写进去没人接。 */
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && !!document.querySelector('.view.cx')`);
        if (up) break;
        await sleep(150);
      }
      if (hash && hash !== '#/home') {
        await ev('location.hash = ' + JSON.stringify(hash));
        await sleep(120);
      }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!document.querySelector(${JSON.stringify(sel || '.view.cx')})`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时：' + hash);
    };

    console.log('\n=== 抽字符（#/glyph）===');
    await nav('#/home', '.view.cx');

    /* -- 0. boot 已排钟：新档 glyphs.c0 建了账、nextAt 排在未来（首抽快钟 5~15 分钟） -- */
    const bootRoot = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      return { has: !!XZ.data.glyphs && !!XZ.data.glyphs.c0, left: g.left, taLeft: g.taLeft,
        nextFuture: g.nextAt > Date.now(),
        seedFast: g.nextAt <= Date.now() + 15 * 60 * 1000 };
    })()`);
    ok('boot 排过钟：账建了、我的额度是出厂 3、TA 的额度是出厂 2、首抽快钟在 15 分钟内',
      bootRoot.has && bootRoot.left === 3 && bootRoot.taLeft === 2 && bootRoot.nextFuture && bootRoot.seedFast,
      JSON.stringify(bootRoot));

    /* -- 0a. 老档的远钟收进 2~5 小时口径（taLeft 还有额时才收） -- */
    const clamp = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      g.taLeft = 2;
      g.nextAt = Date.now() + 8 * 3600000;
      var g2 = XZ.glyphRoot('c0');
      return { clamped: g2.nextAt <= Date.now() + 5 * 3600000 && g2.nextAt > Date.now() };
    })()`);
    ok('排得太远的疏钟自动收进 2~5 小时口径', clamp);

    /* -- 0a2. 反向对照：TA 额度用尽时那支「明天零点后」的钟不许被收回今天 -- */
    const clampOff = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      g.taLeft = 0;
      g.nextAt = Date.now() + 20 * 3600000;   // 额度已满时排的「明天」钟
      var g2 = XZ.glyphRoot('c0');
      var kept = g2.nextAt > Date.now() + 6 * 3600000;
      g.taLeft = 2; g.nextAt = Date.now() + 3600000;
      return kept;
    })()`);
    ok('额度用尽时「明天零点后」的钟不被疏钟口径收回今天（反向对照）', clampOff);

    /* -- 0b. 旧字池的键（按字记）当场清：换池后图鉴按字符 id 记 -- */
    const legacy = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      g.mine['安'] = 1; g.ta['福'] = 1;
      g.log.push({ t: Date.now(), who: 'me', ch: '安', dup: false });
      g.last = { ch: '安', tier: 'norm', dup: false, t: Date.now(), who: 'me' };
      var g2 = XZ.glyphRoot('c0');
      return { mine: Object.keys(g2.mine).indexOf('安') < 0,
        ta: Object.keys(g2.ta).indexOf('福') < 0,
        log: g2.log.every(function(e){ return !!e.id; }),
        last: g2.last === null };
    })()`);
    ok('旧字池的键（按字记）当场清掉：mine／ta／log／last 都按字符 id 记',
      legacy.mine && legacy.ta && legacy.log && legacy.last, JSON.stringify(legacy));

    /* -- 0b2. 改名迁移（2026-11-20 字母重排）：老档的旧 id 搬到新词上，集邮册不丢 -- */
    const aliasMigrate = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      var old = Object.keys(XZ.GLYPH_ALIAS)[0];
      var to = XZ.GLYPH_ALIAS[old];
      g.mine[old] = 2; g.ta[old] = 1;
      g.log.unshift({ t: Date.now(), who: 'me', id: old, dup: false });
      g.last = { id: old, tier: 'norm', dup: false, t: Date.now(), who: 'me' };
      var g2 = XZ.glyphRoot('c0');
      return {
        old: old, to: to,
        movedMine: g2.mine[to] === 2, movedTa: g2.ta[to] === 1,
        oldGone: !g2.mine[old] && !g2.ta[old],
        logMoved: g2.log[0].id === to,
        lastMoved: g2.last && g2.last.id === to,
        aliasReads: XZ.glyphOf(old) === XZ.glyphOf(to) && !!XZ.glyphOf(old)
      };
    })()`);
    ok('改名迁移：老 id 的 mine／ta／log／last 全部搬到新词（集邮册不丢），且旧 id 仍能读出字符',
      aliasMigrate.movedMine && aliasMigrate.movedTa && aliasMigrate.oldGone &&
      aliasMigrate.logMoved && aliasMigrate.lastMoved && aliasMigrate.aliasReads,
      JSON.stringify(aliasMigrate));

    /* -- 0c. 老档第一次读到新的按天额度：今天已经抽过的先扣掉（别修完又连落两枚） -- */
    const taMigrate = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      var n0 = g.log.length;
      delete g.taDay; delete g.taLeft;
      g.log.unshift({ t: Date.now(), who: 'ta', id: 'MINT', dup: false });
      g.log.unshift({ t: Date.now() - 86400000, who: 'ta', id: 'MINT', dup: false });  // 昨天的不算
      var g2 = XZ.glyphRoot('c0');
      var out = { taLeft: g2.taLeft, daySet: g2.taDay === new Date().toDateString() };
      g2.log.length = n0;   // 摘掉这两笔测试账
      g2.taLeft = 2;        // 还原，别影响后面的到点测试
      return out;
    })()`);
    ok('老档迁移：今天已抽 1 枚 → 额度只剩 1（昨天的不算）', taMigrate.taLeft === 1 && taMigrate.daySet, JSON.stringify(taMigrate));

    /* -- 1. 出厂字符池 -- */
    const pool = await ev(`(function(){
      var seenW = {}, seenZh = {}, dupW = false, dupZh = false;
      var rare = 0, flash = 0, total = 0, loreOK = true;
      var embOK = true, embEmoji = 0, embSvg = 0, noIc = [];
      XZ.GLYPHS.forEach(function(c){
        (c.list || []).forEach(function(g){
          total++;
          if (seenW[g.w]) dupW = true; seenW[g.w] = 1;
          if (seenZh[g.zh]) dupZh = true; seenZh[g.zh] = 1;
          if (g.tier === 'rare') rare++; else if (g.tier === 'flash') flash++;
          if (!g.lore || g.lore.length < 6) loreOK = false;
          /* 图案＝emoji（2026-11-20 定稿，字母 SVG 已取消） */
          var o = XZ.glyphOf(g.w);
          if (!o || !o.ic) noIc.push(g.w);
          var h = XZ.glyphEmblemHTML(o, 24);
          if (h.indexOf('class="ge"') < 0) embOK = false;
          if (h.indexOf('<svg') >= 0) embSvg++; else embEmoji++;
        });
      });
      var tierOK = true;
      for (var i = 0; i < 60; i++) {
        var p = XZ.glyphPick();
        if (XZ.glyphTierOf(p.id) !== p.tier) tierOK = false;
      }
      return { chapters: XZ.GLYPHS.length, total: total, size: XZ.glyphPoolSize(),
        dupW: dupW, dupZh: dupZh, rare: rare, flash: flash,
        loreOK: loreOK, tierOK: tierOK,
        embOK: embOK, embEmoji: embEmoji, embSvg: embSvg, noIc: noIc };
    })()`);
    ok('十册字符池 114 枚：词与中文名全唯一、每枚寓意一句不空',
      pool.chapters === 10 && pool.total === 114 && pool.size === 114 && !pool.dupW && !pool.dupZh && pool.loreOK,
      JSON.stringify(pool));
    /* 2026-11-20 定稿：「svg取消」——**每一枚都是 emoji 字符**，
       池里不许再出现字母 SVG（这一天里字母试了六版都被否了）。 */
    ok('图案全是 emoji：114 枚每枚都有 ic、渲染都走 <i class="ge">、没有一枚 SVG',
      pool.noIc.length === 0 && pool.embOK && pool.embEmoji === 114 && pool.embSvg === 0,
      JSON.stringify({ noIc: pool.noIc, emoji: pool.embEmoji, svg: pool.embSvg }));
    ok('档位：稀有 19 枚、闪光 2 枚、glyphTierOf 认得出每一枚',
      pool.rare === 19 && pool.flash === 2 && pool.tierOK, JSON.stringify(pool));

    /* -- 2. 抽取分布（5000 次统计）-- */
    const dist = await ev(`(function(){
      var n = 0, r = 0, f = 0;
      for (var i = 0; i < 5000; i++) {
        var t = XZ.glyphPick().tier;
        if (t === 'norm') n++; else if (t === 'rare') r++; else f++;
      }
      return { norm: n, rare: r, flash: f };
    })()`);
    ok('纯随机分布 ≈ 普通 85／稀有 13／闪光 2',
      dist.norm > 4000 && dist.norm < 4700 && dist.rare > 450 && dist.rare < 900 && dist.flash > 20 && dist.flash < 250,
      JSON.stringify(dist));

    /* -- 3. 我抽：额度与懒重置 -- */
    const quota = await ev(`(function(){
      var out = {};
      var g = XZ.glyphRoot('c0');
      g.mine = {}; g.ta = {}; g.log = [];   /* 清干净，别让前面的迁移用例的账混进来 */
      /* 三抽钉成三枚不同的普通档——90 枚池三抽撞 dup ≈2%，量具不吃这个偶发 */
      var seq = ['MINT', 'TEATIME', 'HARVEST'], i = 0;
      var pick0 = XZ.glyphPick;
      XZ.glyphPick = function(){ return { id: seq[Math.min(i++, 2)], tier: 'norm' }; };
      out.first = XZ.glyphDraw('c0');           // 1
      out.second = XZ.glyphDraw('c0');          // 2
      out.third = XZ.glyphDraw('c0');           // 3 → 额度用尽
      out.fourth = XZ.glyphDraw('c0');          // null
      XZ.glyphPick = pick0;
      out.left0 = g.left === 0;
      out.mine = Object.keys(g.mine).length === 3;
      out.log = g.log.length === 3;
      out.ids = [out.first, out.second, out.third].every(function(l){ return l.id && !!XZ.glyphOf(l.id); });
      g.day = '昨天';                            // 懒重置：day 不一致 → 补满
      var g2 = XZ.glyphRoot('c0');
      out.reset = g2.left === 3;
      return out;
    })()`);
    ok('每日 3 枚：第四抽返回 null、账里只有三枚（id 全认得）',
      quota.first && quota.second && quota.third && quota.fourth === null &&
      quota.left0 && quota.mine && quota.log && quota.ids, JSON.stringify(quota));
    ok('day 跨天懒重置：额度补回 3', quota.reset);

    /* -- 3b. 页面：抽字符的洗牌与翻卡、额度用尽给话 -- */
    await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      g.left = 1; g.mine = {}; g.ta = {}; g.log = [];
      return true;
    })()`);
    /* 入口（2026-11-20 晚用户口径）：抽字符搬去侧边栏——抽屉顶栏放大镜左边那枚字牌钮，
       跟搜索聊天记录同一套范围（在谁的聊天页打开就是谁的册子）；联系人页不再有它。 */
    /* 2026-11-30：抽字符从抽屉顶栏搬进联系人页的玩链（头像下面那行），入口仍是整页 #/glyph。 */
    await nav('#/profile?cid=c0', '.pfpage');
    const playGlyph = await ev(`(async function(){
      var b = document.querySelector('.pf-play-b[data-k="glyph"]');
      var listRow = !!document.querySelector('.drawer-item[data-k="glyph"]');
      if (!b) return { btn: false };
      b.click();
      await new Promise(function (r) { setTimeout(r, 280); });
      return { btn: true, listRow: listRow, hash: location.hash };
    })()`);
    await sleep(350);
    playGlyph.hash = await ev(`location.hash`);
    ok('联系人页「抽字符」玩链：点了跳 #/glyph；抽屉里不重复摆',
      playGlyph.btn && !playGlyph.listRow && playGlyph.hash === '#/glyph', JSON.stringify(playGlyph));
    await nav('#/profile?cid=c0', '.pfpage');
    ok('玩链不进顶栏那一排（.pf-baracts 仍是空的）',
      await ev(`!document.querySelector('.pf-baracts') && !document.querySelector('.pf-bar [data-k="glyph"]')`));
    /* 跟人走：标题写清这一位的名字，换一位就换一本账（glyphRoot 按 cid 存）。 */
    await nav('#/glyph', '.gpage');
    const scoped = await ev(`(function(){
      var cid = XZ.contactId();
      var title = (document.querySelector('#gpTitle') || {}).textContent || '';
      var other = XZ.contacts().filter(function(c){ return c.id !== cid; })[0];
      var otherBefore = other ? JSON.stringify(XZ.glyphRoot(other.id).mine) : '';
      XZ.glyphRoot(cid).mine['MINT'] = 1;
      var isolated = !other || JSON.stringify(XZ.glyphRoot(other.id).mine) === otherBefore;
      delete XZ.glyphRoot(cid).mine['MINT'];
      return { title: title, hasName: title.indexOf(XZ.contactName(cid)) >= 0, isolated: isolated };
    })()`);
    ok('册子跟人走：标题带这一位名字，另一位那本账不受影响',
      scoped.hasName && scoped.isolated, JSON.stringify(scoped));
    await nav('#/glyph', '.gpage');
    ok('抽字符页排出来：十册字符池、总览条、额度行（蓝点已按用户口径删掉）',
      await ev(`document.querySelectorAll('.gp-chap').length === 10 && !!document.querySelector('.gp-stats') && !!document.querySelector('.gp-luck') && !document.querySelector('.gp-dot')`));
    ok('页尾摆出 TA 的按天额度（「今天还能抽 N 枚」）且那一行不横向溢出',
      await ev(`(function(){
        var el = document.querySelector('.gp-ta');
        var q = document.querySelector('.gp-taquota');
        return !!el && !!q && q.textContent.indexOf('还能抽') >= 0 &&
          q.textContent.indexOf(String(XZ.glyphRoot('c0').taLeft)) >= 0 &&
          el.scrollWidth <= el.clientWidth + 1;
      })()`));
    await ev(`(function(){ XZ.data.glyphs.c0.left = 1; return true; })()`);
    await click('#gpDraw');
    ok('v201：洗牌那一秒册子带轻闪标记', await ev(`!!document.querySelector('.gp-book.gp-washing')`));
    await sleep(1400);
    const drew = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      var tile = document.querySelector('.gp-c[data-id="' + g.last.id + '"]');
      return { left: g.left, last: !!g.last && !!g.last.id, mine: Object.keys(g.mine).length,
        tileLit: !!(tile && tile.classList.contains('me')),
        wordShown: !!(tile && tile.textContent.indexOf(XZ.glyphName(g.last.id)) >= 0),
        heroLore: !!document.querySelector('.gp-big .lore') };
    })()`);
    /* 2026-11-20：**我抽的也落一张小牌进聊天**（用户报「用户抽取字符，
       没有发送卡片到聊天里」）。点之前数一遍，点完必须多一张 from:'me' 的符牌。 */
    const meCard = await ev(`(function(){
      var msgs = XZ.chat('c0').msgs;
      var mine = msgs.filter(function(m){ return m.kind === 'glyph' && m.from === 'me'; });
      return { n: mine.length, last: mine.length ? mine[mine.length - 1].glyph : null };
    })()`);
    ok('我抽的字符也落卡进聊天（from:me 的符牌，带 m.glyph）',
      !!meCard && meCard.n >= 1 && !!meCard.last && !!meCard.last.id,
      JSON.stringify(meCard));
    ok('点「抽一枚字符」→ 洗牌后落账、字格当场点亮「我」、头卡摊出寓意',
      drew.left === 0 && drew.last && drew.mine === 1 && drew.tileLit && drew.wordShown && drew.heroLore,
      JSON.stringify(drew));
    await click('#gpDraw');
    await sleep(300);
    ok('额度用尽再点：不落新账（toast 给话）',
      await ev(`XZ.glyphRoot('c0').left === 0 && Object.keys(XZ.data.glyphs.c0.mine).length === 1`));

    /* -- 3b. v198 集邮册可用性（2026-11-30）：TA 行上移、册名吸顶、点格详情、额度用尽置灰 -- */
    const v198 = await ev(`(function(){
      var s = document.querySelector('.gp-stats'), t = document.querySelector('.gp-ta'),
          b = document.querySelector('.gp-book'), d = document.querySelector('#gpDraw');
      var got = document.querySelector('.gp-c.gp-got');
      var off = document.querySelector('.gp-c.off');
      var follows = function(a, z){ return !!(a && z && (a.compareDocumentPosition(z) & 4)); };
      return {
        order: follows(s, t) && follows(t, b),
        sticky: getComputedStyle(document.querySelector('.gp-chap-hd')).position === 'sticky',
        spent: d.textContent.indexOf('零点再来') >= 0 && d.getAttribute('aria-disabled') === 'true',
        luck: (document.querySelector('.gp-luck')||{}).textContent || '',
        got: !!got, off: !!off, offClickable: off ? off.classList.contains('gp-got') : false
      };
    })()`);
    ok('v198：TA 行在统计与册子之间、册名吸顶、额度用尽按钮改名置灰',
      v198.order && v198.sticky && v198.spent, JSON.stringify(v198));
    ok('v201：抽完额度报剩余时间，不只说零点再来',
      v198.luck.indexOf('距明天') >= 0 && /\d+\s*(小时|分)/.test(v198.luck), JSON.stringify(v198.luck));
    ok('v198：只给收过的字格挂点区，没抽到的暗格不剧透',
      v198.got && v198.off && !v198.offClickable, JSON.stringify(v198));
    await ev(`(function(){ var g=document.querySelector('.gp-c.gp-got'); if(g) g.click(); return 1; })()`);
    await sleep(350);
    const tileSheet = await ev(`(function(){
      var bd = document.querySelector('.sheet .sheet-bd .gp-big');
      if (!bd) return null;
      return { word:(bd.querySelector('.w')||{}).textContent,
        cap:(bd.querySelector('.cap')||{}).textContent,
        lore:(bd.querySelector('.lore')||{}).textContent,
        em:!!bd.querySelector('.em .ge') };
    })()`);
    ok('v198：点集邮册里点亮的字格摊开详情（emoji＋词＋名/档位/谁抽的＋寓意）',
      !!tileSheet && !!tileSheet.word && tileSheet.cap.indexOf('抽到的') >= 0 &&
      tileSheet.lore.length > 6 && tileSheet.em, JSON.stringify(tileSheet));
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return 1; })()`);
    await sleep(250);

    /* -- 3c. v201 只看已收集：只留收过的册与格，再点回看全部 -- */
    const filter = await ev(`(function(){
      var b = document.querySelector('#gpFilter');
      if (!b) return null;
      var before = { chaps:document.querySelectorAll('.gp-chap').length, tiles:document.querySelectorAll('.gp-c').length };
      b.click();
      var after = { chaps:document.querySelectorAll('.gp-chap').length, tiles:document.querySelectorAll('.gp-c').length,
        off:document.querySelectorAll('.gp-c.off').length, pressed:b.getAttribute('aria-pressed'), label:b.textContent.trim() };
      b.click();
      var back = { chaps:document.querySelectorAll('.gp-chap').length, tiles:document.querySelectorAll('.gp-c').length };
      return { before:before, after:after, back:back };
    })()`);
    ok('v201：只看已收集只留收过的册与格，再点回看全部',
      !!filter && filter.before.chaps === 10 && filter.before.tiles === 114 &&
      filter.after.chaps < 10 && filter.after.tiles < 114 && filter.after.off === 0 &&
      filter.after.pressed === 'true' && filter.after.label === '看全部字符' &&
      filter.back.chaps === 10 && filter.back.tiles === 114, JSON.stringify(filter));

    /* -- 3d. v210 稀有/闪光筛选：19＋2 枚，跟已收集 AND，再点回全池 -- */
    const rareFilter = await ev(`(function(){
      var b = document.querySelector('#gpRare');
      if (!b) return null;
      b.click();
      var r = { tiles:document.querySelectorAll('.gp-c').length,
        chaps:document.querySelectorAll('.gp-chap').length,
        plain:document.querySelectorAll('.gp-c:not(.g-rare):not(.g-flash)').length,
        pressed:b.getAttribute('aria-pressed') };
      b.click();
      r.back = document.querySelectorAll('.gp-c').length;
      return r;
    })()`);
    ok('v210：稀有/闪光只留 21 枚（19 稀有＋2 闪光），再点回 114',
      !!rareFilter && rareFilter.tiles === 21 && rareFilter.plain === 0 &&
      rareFilter.pressed === 'true' && rareFilter.back === 114, JSON.stringify(rareFilter));
    const chipLayout = await ev(`(function(){
      var a = document.querySelector('#gpFilter').getBoundingClientRect();
      var b = document.querySelector('#gpRare').getBoundingClientRect();
      return { sameRow:Math.abs(a.y - b.y) < 2, gap:Math.round(b.x - a.right),
        display:getComputedStyle(document.querySelector('.gp-filters')).display };
    })()`);
    ok('v210：两枚筛选丸同一行、留缝不重叠',
      chipLayout.sameRow && chipLayout.gap >= 4 && chipLayout.display === 'flex', JSON.stringify(chipLayout));

    /* -- 4. TA 的钟：到点落一枚（2026-11-20 起只有卡、没有系统行与两档说法） -- */
    const taIdle = await ev(`(function(){
      var n0 = XZ.chat('c0').msgs.length;
      var g = XZ.glyphRoot('c0');
      g.nextAt = Date.now() + 3600000;         // 没到点
      XZ.glyphTick();
      return XZ.chat('c0').msgs.length === n0;
    })()`);
    ok('没到点不动：tick 一次不落卡', taIdle);
    const taDue = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      g.nextAt = Date.now() - 1000;            // 到点
      var taBefore = Object.keys(g.ta).length;
      var pick0 = XZ.glyphPick;
      XZ.glyphPick = function(){ return { id: 'MINT', tier: 'norm' }; };  // 钉住普通档：别让 2% 的闪光另掷一句
      XZ.glyphTick();
      XZ.glyphPick = pick0;
      var msgs = XZ.chat('c0').msgs;
      var m = msgs[msgs.length - 1];
      var s = msgs[msgs.length - 2];
      var o = m && XZ.glyphOf(m.glyph.id);
      return {
        taBook: Object.keys(g.ta).length === taBefore + 1,
        rescheduled: g.nextAt > Date.now(),
        pushed: !!m && m.kind === 'glyph' && !!m.glyph && m.from === 'ta',
        /* 2026-11-20 用户口径：抽字符本来就是随机的——不再落 system 行，也不再分两档说法 */
        noExtraLine: !(s && s.from === 'system' && s.text && s.text.indexOf('字符') >= 0),
        noMode: !!m && m.glyph.mode === undefined,
        noFakeSay: !!m && m.text.indexOf('没控制住') < 0 && m.text.indexOf('特意为你挑') < 0,
        textReadable: !!m && typeof m.text === 'string' && m.text.indexOf(m.glyph.id) >= 0 && m.text.indexOf(o.zh) >= 0,
        noteReadable: !!m && m.text.indexOf('抽到') >= 0,
        id: m && m.glyph.id
      };
    })()`);
    ok('到点抽一枚：落 ta 账、重排下一次、聊天里只有一枚卡（无系统行、无两档说法、无可编叙事）',
      taDue.taBook && taDue.rescheduled && taDue.pushed && taDue.noExtraLine && taDue.noMode &&
      taDue.noFakeSay && taDue.textReadable && taDue.noteReadable,
      JSON.stringify(taDue));
    const taOnce = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      var n0 = XZ.chat('c0').msgs.length;
      var pick0 = XZ.glyphPick;
      XZ.glyphPick = function(){ return { id: 'TEATIME', tier: 'norm' }; };
      g.nextAt = Date.now() - 8 * 3600000;     // 过了一整天
      XZ.glyphTick();
      XZ.glyphPick = pick0;
      return XZ.chat('c0').msgs.length - n0;
    })()`);
    ok('过点一整天也只补抽一枚（只落一张卡，不一口气补一串）', taOnce === 1);

    /* -- 4b. TA 的按天额度（2026-11-19 晚补：之前只有间隔、没有上限） -- */
    const taCap = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      g.taLeft = 0;
      g.nextAt = Date.now() - 1000;
      var n0 = XZ.chat('c0').msgs.length;
      XZ.glyphTick();
      var pushed = XZ.chat('c0').msgs.length - n0;
      var tomorrow = new Date(g.nextAt).toDateString() !== new Date().toDateString();   // 钟拨到明天零点后
      /* 反向对照：额度还有时，同一支到点的钟必须照常落卡。
         ⚠ 钉住普通档：不钉的话 2% 闪光是「多掷一句 TA 的话」，resume 会变 3
         （与 357 行同一门规——2026-11-20 全量第三轮就是被它红过一次）。 */
      g.taLeft = 1; g.nextAt = Date.now() - 1000;
      var pickCap = XZ.glyphPick;
      XZ.glyphPick = function(){ return { id: 'TEATIME', tier: 'norm' }; };
      var n1 = XZ.chat('c0').msgs.length;
      XZ.glyphTick();
      XZ.glyphPick = pickCap;
      var resume = XZ.chat('c0').msgs.length - n1;
      return { pushed: pushed, tomorrow: tomorrow, resume: resume, taLeft: g.taLeft };
    })()`);
    ok('额度用尽（taLeft=0）到点也不落卡、钟拨到明天；反向对照：额度还有一枚时照常落卡并扣到 0',
      taCap.pushed === 0 && taCap.tomorrow && taCap.resume === 1 && taCap.taLeft === 0,
      JSON.stringify(taCap));
    const taReset = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      g.taLeft = 0; g.left = 0; g.day = 'Mon Jan 01 1990'; g.taDay = 'Mon Jan 01 1990';
      var g2 = XZ.glyphRoot('c0');
      return { ta: g2.taLeft, me: g2.left };
    })()`);
    ok('跨天懒重置：TA 与我两本额度都补满（2／3）', taReset.ta === 2 && taReset.me === 3, JSON.stringify(taReset));

    /* -- 5. 硬隔离 -- */
    const iso = await ev(`(function(){
      var before = XZ.cardCount();
      var pool0 = XZ.pool('main').length;
      XZ.glyphDraw('c0');
      XZ.glyphTaDraw('c0');
      return { countSame: XZ.cardCount() === before, poolSame: XZ.pool('main').length === pool0 };
    })()`);
    ok('抽字符不进字卡库：cardCount 与 pool("main") 都不动',
      iso.countSame && iso.poolSame, JSON.stringify(iso));

    /* -- 6. 聊天符牌卡与 msgKey -- */
    await nav('#/home', '.view.cx');
    /* 2026-11-20 六改（用户口径）：聊天里是**一条带昵称的系统旁注**——
       「{昵称} 抽到了字符「W · 中文名」」，点它摊开详情；不再有自己的卡/记号。 */
    const card = await ev(`(function(){
      var els = document.querySelectorAll('.msg.sys.glyph-sys');
      if (!els.length) return null;
      var el = els[els.length - 1];
      var sp = el.querySelector('span');
      return { n: els.length,
        text: sp ? sp.textContent : '',
        hasEm: !!el.querySelector('.ge'),
        mid: el.getAttribute('data-mid') || '' };
    })()`);
    ok('聊天里是一条系统旁注：{昵称} 抽到了字符「emoji」——行里只有那枚字符本身',
      !!card && card.n >= 1 && card.hasEm &&
      /抽到了字符「[^」]+」/.test(card.text) &&
      /* 2026-11-20：行里不带英文词、不带中文名——字符本身就那枚 emoji */
      !/[A-Z]{2,}/.test(card.text) && card.text.indexOf(' · ') < 0 &&
      (card.text.indexOf('我 抽到了') >= 0 || card.text.indexOf('联系人 抽到了') >= 0),
      JSON.stringify(card));
    /* 点它摊开详情（寓意/档位/谁抽的） */
    await ev(`(function(){ var els=document.querySelectorAll('.msg.sys.glyph-sys'); if(els.length) els[els.length-1].click(); return 1; })()`);
    await sleep(350);
    const sheet = await ev(`(function(){
      var bd = document.querySelector('.sheet .sheet-bd .gp-big');
      if (!bd) return null;
      return { word: (bd.querySelector('.w') || {}).textContent,
        zh: (bd.querySelector('.cap') || {}).textContent,
        lore: (bd.querySelector('.lore') || {}).textContent,
        em: !!bd.querySelector('.em .ge') };
    })()`);
    ok('点那条旁注摊开详情：emoji ＋ 英文词 ＋ 中文名/档位/谁抽的 ＋ 寓意',
      !!sheet && !!sheet.word && !!sheet.zh && sheet.zh.indexOf('抽到的') >= 0 &&
      sheet.lore.length > 6 && sheet.em, JSON.stringify(sheet));
    /* -- v201：详情补册子的账，以及「在册子里看这枚」的跨页闭环 -- */
    const gsCount = await ev(`(function(){
      var c = document.querySelector('.sheet .gs-count');
      return c ? c.textContent.trim() : null;
    })()`);
    ok('v201：详情卡写出合册的账（我 N · TA N）',
      !!gsCount && /我\s*\d+/.test(gsCount) && /\d+\s*$/.test(gsCount), JSON.stringify(gsCount));
    const gsChap = await ev(`(function(){
      var c = document.querySelector('.sheet .gs-chap');
      return c ? c.textContent.trim() : null;
    })()`);
    ok('v210：详情卡写明这一枚住哪一册',
      !!gsChap && /^在\s*\S+\s*册$/.test(gsChap), JSON.stringify(gsChap));
    await ev(`(function(){ var b=document.querySelector('.gs-goto'); if(b) b.click(); return 1; })()`);
    await sleep(550);
    const jumped = await ev(`(function(){
      var el = document.querySelector('.gp-c.gp-hit');
      if (!el) return { hash:location.hash, hit:false };
      var r = el.getBoundingClientRect();
      return { hash:location.hash, hit:true, id:el.getAttribute('data-id'),
        inView:r.top > 50 && r.top < innerHeight - 40 };
    })()`);
    ok('v201：详情里点「在册子里看这枚」跳 #/glyph 并把那一格滚到视口',
      jumped.hash === '#/glyph' && jumped.hit && jumped.inView, JSON.stringify(jumped));
    await nav('#/home', '.view.cx');
    await ev(`(function(){ if (XZ.closeSheet) XZ.closeSheet(); return 1; })()`);
    await sleep(250);
    /* m.glyph 进 msgKey：payload 一变（换一枚字符）→ 那一行当场重画。 */
    const rekey = await ev(`(function(){
      var msgs = XZ.chat('c0').msgs, m = null;
      for (var k = msgs.length - 1; k >= 0; k--) {
        if (msgs[k].kind === 'glyph' && msgs[k].glyph && msgs[k].glyph.who === 'ta') { m = msgs[k]; break; }
      }
      if (!m) return null;
      function lineOf(mid){
        var el = document.querySelector('.msg.sys.glyph-sys[data-mid="' + mid + '"] span');
        return el ? el.textContent : null;
      }
      var t0 = lineOf(m.id);
      if (!t0) return null;
      /* 换一枚别的字符（从池里挑一枚与当前不同的） */
      var pick = null;
      XZ.GLYPHS.some(function(c){
        return (c.list || []).some(function(o){
          if (o.w !== m.glyph.id) { pick = o; return true; }
          return false;
        });
      });
      if (!pick) return null;
      m.glyph.id = pick.w;
      XZ.touch();
      var t1 = lineOf(m.id);
      /* 行里只有 emoji：换一枚字符看那一行是否变成新 emoji */
      var newEm = XZ.glyphEmblemHTML(XZ.glyphOf(pick.w), 15);
      var emOf = function(html){ var d = document.createElement('div'); d.innerHTML = html; return d.textContent; };
      return { rerendered: t1 !== t0, showsNew: !!t1 && t1.indexOf(emOf(newEm)) >= 0 };
    })()`);
    ok('m.glyph 进 msgKey：payload 一变那条旁注当场换成新的字符',
      !!rekey && rekey.rerendered && rekey.showsNew, JSON.stringify(rekey));

    /* ---- 反向对照 b：手改屏幕上那句，「换字符也会跟着换」必须翻红 ---- */
    const revertCard = await ev(`(function(){
      var msgs = XZ.chat('c0').msgs, m = null;
      for (var k = msgs.length - 1; k >= 0; k--) {
        if (msgs[k].kind === 'glyph' && msgs[k].glyph && msgs[k].glyph.who === 'ta') { m = msgs[k]; break; }
      }
      if (!m) return false;
      var el = document.querySelector('.msg.sys.glyph-sys[data-mid="' + m.id + '"] span');
      if (!el) return false;
      var good = el.textContent;
      el.textContent = '手改过的旧文案';
      var differs = el.textContent !== good;
      el.textContent = good;
      return differs;
    })()`);
    ok('【反向对照】手改那条旁注的文案后，「文案对得上」断言必须失败', revertCard === true);

    /* -- 7. 刷新持久 -- */
    await nav('#/glyph', '.gpage');
    const snapshot = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      return { mine: Object.keys(g.mine).length, ta: Object.keys(g.ta).length, log: g.log.length, day: g.day };
    })()`);
    await nav('#/glyph', '.gpage');
    const after = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      return { mine: Object.keys(g.mine).length, ta: Object.keys(g.ta).length, log: g.log.length, day: g.day };
    })()`);
    ok('刷新后账还在（mine／ta／log 一条不丢、day 不重置）',
      snapshot.mine === after.mine && snapshot.ta === after.ta && snapshot.log === after.log && snapshot.day === after.day,
      JSON.stringify({ snapshot: snapshot, after: after }));

    /* -- 8. v210 跨零点：用钩子模拟换日，不用真等 60 秒 -- */
    const midnight = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      if (typeof XZ.glyphRefreshCheck !== 'function') return null;
      var oldDay=g.day, oldLeft=g.left, oldTaDay=g.taDay, oldTaLeft=g.taLeft;
      g.day = 'Sun Nov 29 2026'; g.left = 0;
      XZ.glyphRefreshCheck();
      var out = { left:XZ.glyphRoot('c0').left,
        luck:(document.querySelector('.gp-luck')||{}).textContent || '',
        btn:(document.querySelector('#gpDraw')||{}).textContent || '' };
      g.day=oldDay; g.left=oldLeft; g.taDay=oldTaDay; g.taLeft=oldTaLeft;
      return out;
    })()`);
    ok('v210：跨零点那次检查补满额度并刷新额度行与按钮',
      !!midnight && midnight.left === 3 && midnight.luck.indexOf('还可抽 3 枚') >= 0 &&
      midnight.btn.indexOf('抽一枚字符') >= 0, JSON.stringify(midnight));

    /* ---- 反向对照 a：把一枚池里的词当句子注进主池，「不进 pool」必须翻红 ---- */
    const revertPool = await ev(`(function(){
      var w = XZ.GLYPHS[0].list[0].w;
      var g = XZ.newGroup({ name: '脏组', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, [w]);
      var hit = XZ.pool('main').indexOf(w) >= 0;
      XZ.delGroup(g.id);
      return hit;
    })()`);
    ok('【反向对照】池里的词注进主池后，隔离断言必须失败', revertPool === true);

    /* ---- 反向对照 c：把 glyphs 从存档里剥掉再刷新，「刷新还在」必须翻红 ---- */
    const revertPersist = await ev(`(async function(){
      XZ.flush();
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      delete raw.glyphs;
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav('#/glyph', '.gpage');
    const stripped = await ev(`(function(){
      var g = XZ.glyphRoot('c0');
      return Object.keys(g.mine).length === 0 && Object.keys(g.ta).length === 0 && g.log.length === 0;
    })()`);
    ok('【反向对照】glyphs 剥出存档再刷新，账必须没了', revertPersist === true && stripped === true);

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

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
