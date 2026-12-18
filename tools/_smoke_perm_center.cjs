/* ===========================================================
   _smoke_perm_center.cjs — 联系人行为权限中心（2026-11-19）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_perm_center.cjs

   A 数据层：20 项清单、出厂值（deco/lean 关）、perm 桶持久、
     有原键的开关写回原键、批量只写一次。
   B 行为闸：关掉 rpAuto / glyph / mediaWhole / stkFav 之后，
     对应判定口一颗骰子都不掷；打开立刻恢复（全带反向对照）。
   C 界面：抽屉顶部入口「TA 的行为」→ 整页面板 → 24 行行为（手风琴）→
     预设「只要聊天」收起扩展入口并刷新还在 →「恢复出厂」回来。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-perm-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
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
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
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
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('.cx-nav')`)) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav();

    console.log('\nA 数据层');
    /* 按表动态计数（AGENTS 口径）：清单加项不必回这里改死数。
       2026-12-01 周边/展柜退场，清单从 23 项收到 20 项，下限跟着落到 20。 */
    ok('权限清单不少于出厂那批（≥20 项）', await ev(`XZ.PERMS.length`) >= 20, await ev(`XZ.PERMS.length`));
    ok('出厂：装扮与精简入口关着', await ev(`!XZ.permOn('deco') && !XZ.permOn('lean')`));
    ok('出厂：其余行为开着', await ev(`XZ.PERMS.filter(m=>m.def!==false).every(m=>XZ.permOn(m.id))`));
    ok('TA 自动送礼物出厂开着', await ev(`XZ.permOn('giftAuto')`) === true);
    await ev(`XZ.permSet('rpAuto',false)`);
    ok('perm 桶落账', await ev(`XZ.settingsOf().perm.rpAuto === false && !XZ.permOn('rpAuto')`));
    await ev(`XZ.permSet('asChat',false)`);
    ok('有原键的写回原键（回复设置同一份）', await ev(`XZ.settingsOf().asChat.on === false && !XZ.permOn('asChat')`));
    await ev(`XZ.permSetMany({rpAuto:true,asChat:true,lean:true})`);
    ok('批量写：三处一起变', await ev(`XZ.permOn('rpAuto') && XZ.permOn('asChat') && XZ.permOn('lean')`));
    ok('精简属性挂上 html', await ev(`document.documentElement.getAttribute('data-perm-lean') === '1'`));

    console.log('\nB 行为闸（关 → 开反向对照）');
    // rpAuto：关掉连钱包都不动
    const rp = await ev(`(()=>{
      var s=XZ.behaviorOf(XZ.contactId()), oldCfg=XZ.rpAutoCfg, oldAdd=XZ.rpWalletAdd, n=0;
      XZ.rpAutoCfg=function(){return {pct:100,daily:0}};
      XZ.rpWalletAdd=function(){n++};
      XZ.permSet('rpAuto',false); XZ.rpAutoTry('c0'); var off=n;
      XZ.permSet('rpAuto',true);  XZ.rpAutoTry('c0'); var on=n;
      XZ.rpAutoCfg=oldCfg; XZ.rpWalletAdd=oldAdd; XZ.save();
      return {off:off,on:on};
    })()`);
    ok('自动红包：关=0 次扣款，开=1 次', rp.off === 0 && rp.on === 1, JSON.stringify(rp));
    // glyph：关掉不抽、不推进钟
    const gl = await ev(`(()=>{
      var oldPush=XZ.push, oldTouch=XZ.touch, n=0;
      XZ.push=function(){n++}; XZ.touch=function(){};
      var g0=XZ.glyphRoot('c0'); g0.nextAt=0;
      XZ.permSet('glyph',false); XZ.glyphTick(); var off=n;
      XZ.glyphRoot('c0').nextAt=0;
      XZ.permSet('glyph',true); XZ.glyphTick(); var on=n;
      XZ.push=oldPush; XZ.touch=oldTouch; XZ.save();
      return {off:off,on:on};
    })()`);
    ok('字符：关=0 张，开=有卡落地', gl.off === 0 && gl.on > 0, JSON.stringify(gl));
    // bubbleMedia / tsAttach：概率拉满也掷不出东西
    const md = await ev(`(()=>{
      var s=XZ.behaviorOf(XZ.contactId()), oldPick=XZ.pickCatAt, oldNotify=XZ.notify;
      var oldS={stickerProb:s.stickerProb,imageProb:s.imageProb,voiceProb:s.voiceProb,emojiProb:s.emojiProb,kaomojiProb:s.kaomojiProb};
      s.stickerProb=s.imageProb=s.voiceProb=s.emojiProb=s.kaomojiProb=100;
      XZ.pickCatAt=function(cat){ return {card:'idb:perm-test-'+cat,book:'public'}; };
      XZ.permSet('mediaWhole',false); XZ.permSet('kaomoji',false);
      var off=!!XZ.bubbleMedia('c0','一句') || !!XZ.tsAttach('c0','一句');
      XZ.permSet('mediaWhole',true);
      var on=!!XZ.bubbleMedia('c0','一句');
      XZ.pickCatAt=oldPick; Object.assign(s,oldS);
      XZ.permSet('mediaWhole',true); XZ.permSet('kaomoji',true);
      return {off:off,on:on};
    })()`);
    ok('把整条换成图/语音：关=null，开=有媒体', md.off === false && md.on === true, JSON.stringify(md));
    const fav = await ev(`(()=>{
      var s=XZ.behaviorOf(XZ.contactId()), old=s.stkLikePct, oldAt=XZ.stkFavAt, oldAdd=XZ.stkFavAdd, oldTouch=XZ.touch, n=0;
      s.stkLikePct=100; XZ.stkFavAt=function(){return false}; XZ.stkFavAdd=function(){n++}; XZ.touch=function(){};
      XZ.permSet('stkFav',false);
      var off=XZ.stkFavCollect('c0',{cat:'表情包',card:'idb:x',book:'public'});
      XZ.permSet('stkFav',true);
      var on=XZ.stkFavCollect('c0',{cat:'表情包',card:'idb:x',book:'public'});
      s.stkLikePct=old; XZ.stkFavAt=oldAt; XZ.stkFavAdd=oldAdd; XZ.touch=oldTouch; XZ.save();
      return {off:off,on:on,n:n};
    })()`);
    ok('表情自动收纳：关=空，开=like', fav.off === '' && fav.on === 'like', JSON.stringify(fav));

    console.log('\nC 抽屉入口与面板（2026-11-20 晚二改：齿轮改开「这台设备」，回复设置回侧边栏）');
    await ev(`XZ.openDrawer()`);
    /* 2026-11-20 晚二改（用户圈图）：「圈起来的地方应该更合适放这台设备」——
       底栏那枚齿轮钮改开「这台设备」页，回复设置回到「这一位」当一行。 */
    ok('底栏那枚齿轮钮改开「这台设备」', await ev(`!!document.querySelector('.dw-foot .dw-tool[data-k="device"]')`));
    /* 2026-12-15：消息提醒搬进设置，底栏现六枚（夜间/全屏/静音/免打扰/天气/这台设备）。 */
    ok('底栏六枚图标钮都在（消息提醒搬进设置）', await ev(`document.querySelectorAll('.dw-foot .dw-tool').length`) === 6);
    ok('反向对照：底栏已无回复设置齿轮', await ev(`!document.querySelector('.dw-tool[data-k="perm"]')`));
    /* ⚠ 只判「权限大卡」（.dw-perm）不在：.dw-top 2026-12-05 又被搬回来装
       「一起解压」那枚小册按钮（见 AGENTS 0.3.514），跟权限大卡不是一回事。 */
    ok('反向对照：顶上那枚权限大卡已撤', await ev(`!document.querySelector('.dw-perm')`));
    /* v161 起回复设置只住在侧边栏「这一位」（外观下面，data-k=perm）；
       设置目录里那一行 ta 随「这一位」整组退场。 */
    ok('抽屉「这一位」里有回复设置行（排在外观下面）',
      await ev(`(function(){var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];return g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';})()`) === 'appearance,perm,sound,callvoice,askai',
      await ev(`(function(){var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];return g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';})()`));
    ok('抽屉里已无「回复设置」旧项', await ev(`!document.querySelector('.drawer-item[data-k="reply"]')`));
    await ev(`document.querySelector('.dw-foot .dw-tool[data-k="device"]').click()`);
    /* v153：设置是路由页（#/settings），齿轮点完要等这一页挂上来。 */
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.dv-list')`).catch(() => false)) break;
      await sleep(120);
    }
    ok('反向对照：设置目录里已无回复设置那一行', await ev(`!document.querySelector('.dv-row[data-k="ta"]')`));
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="perm"]').click()`);
    /* v157：回复设置升路由 #/ta，不再是弹层——等页挂上来；面板函数照旧是弹层口（末尾另测）。 */
    for (let i = 0; i < 60; i++) {
      if (await ev(`XZ.view === 'ta' && !!document.querySelector('.pane-host .ta-row')`).catch(() => false)) break;
      await sleep(120);
    }
    ok('落进 #/ta（不是弹层）', (await ev(`XZ.view`)) === 'ta' && (await ev(`!document.querySelector('.ov')`)), await ev(`XZ.view`));
    const taTitle = await ev(`(document.querySelector('.tb-title')||{}).textContent`);
    ok('标题正确且带联系人', taTitle === '回复设置' || taTitle.indexOf('回复设置 · ') === 0, taTitle);
    /* 本量具只守「不少于 26 行」：精确行数由权限中心自己的量具钉死，
       并行会话往表里加行不该让这条误红（2026-11-24 实测 27 行）。 */
    ok('不少于 26 行行为都在', await ev(`document.querySelectorAll('.pane-host .ta-row').length`) >= 26,
      await ev(`document.querySelectorAll('.pane-host .ta-row').length`));
    ok('行都有状态摘要', await ev(`[].every.call(document.querySelectorAll('.ta-row .ta-k small'),e=>e.textContent.length>0)`));
    ok('页顶没有汇总行/预设/展开全部（2026-12-02 重排）',
      await ev(`!document.querySelector('#pcSum') && !document.querySelector('#pcQuick') && !document.querySelector('.pc-preset') && !document.querySelector('.pc-fold')`));
    /* 手风琴：点行展开参数，同时只开一个 */
    await ev(`document.querySelector('.ta-row[data-ta="rn"] .ta-k').click()`);
    ok('点「已读不回」行展开参数区', await ev(`!document.querySelector('.ta-row[data-ta="rn"] .ta-body').hidden`));
    await ev(`document.querySelector('.ta-row[data-ta="media"] .ta-k').click()`);
    ok('同时只开一个（rn 已收起）', await ev(`document.querySelector('.ta-row[data-ta="rn"] .ta-body').hidden && !document.querySelector('.ta-row[data-ta="media"] .ta-body').hidden`));
    /* 行尾开关写账：perm 行走 permSet（同一把尺） */
    await ev(`(()=>{var i=document.querySelector('.ta-row[data-ta="rn"] .ta-sw');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    ok('行尾开关写进账（rnOn=false）', await ev(`XZ.settingsOf().rnOn === false && !XZ.permOn('rnOn')`));
    /* 参数在收起的行里也能被量具读写（querySelector 不看 hidden）——旧 id 全保留 */
    ok('参数控件都在（旧 id 沿用）', await ev(`['stRnProb','stMailPct','stDmPct','stAsPct','stQuote','stMailQuote','stMsgDel','mcOn','stGiftPct','stGiftDaily'].every(id=>!!document.querySelector('#'+id))`));
    // 只要聊天（预设按钮 2026-12-02 撤场；这里直接按旧预设的同一张表写一遍，
    // 继续守「精简入口只留 lean」这条行为）
    await ev(`(function(){var map={};XZ.PERMS.forEach(function(m){map[m.id]=(m.id==='lean')});XZ.permSetMany(map);return 1})()`);
    const leanState = await ev(`(()=>({
      on:XZ.permSummary().on,
      lean:XZ.permOn('lean'),
      attr:document.documentElement.getAttribute('data-perm-lean'),
      asChat:XZ.permOn('asChat'),
      mail:XZ.permOn('mailWrite')
    }))()`);
    ok('只要聊天：只留精简入口一项', leanState.on === 1 && leanState.lean === true, JSON.stringify(leanState));
    ok('只要聊天：主动开口/写信都关', !leanState.asChat && !leanState.mail);
    ok('只要聊天：html 属性已落', leanState.attr === '1');
    await ev(`XZ.closeSheet()`);
    /* v153：关掉回复设置落回设置页，这里要回聊天页才量得着底栏扩展钮。 */
    await ev(`XZ.go('home')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.cx-nav')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(250);
    await ev(`XZ.openDrawer()`);
    /* 抽屉默认只剩两格（其他功能 / 这一位）；精简把「其他功能」收起＝一格。 */
    ok('精简：抽屉「其他功能」收起（只剩「这一位」）', await ev(`document.querySelectorAll('.dw-grp').length === 1`));
    /* 2026-12-02 口径：精简入口收的是**常驻**那一排整行（不是逐枚 display:none）；
       「+」请出来的弹出层照旧给全部（iPhone 12 反馈「点加号只剩发图片」，
       见 tools/_smoke_ios_reports.cjs）。所以这里判常驻行整行收起。 */
    ok('精简：聊天底栏扩展钮收起', await ev(`(()=>{var row=document.querySelector('.cx-nav:not(.cx-nav-pop)');return !row || getComputedStyle(row).display==='none'})()`));
    ok('精简：表情包钮还在', await ev(`(()=>{var c=document.querySelector('.cx-sticker[data-act="sticker"]');return c && getComputedStyle(c).display!=='none'})()`));
    // 刷新后还在
    await nav();
    ok('刷新：精简入口仍然生效', await ev(`XZ.permOn('lean') && document.documentElement.getAttribute('data-perm-lean')==='1'`));
    await ev(`XZ.openDrawer()`);
    ok('刷新：抽屉仍只一格', await ev(`document.querySelectorAll('.dw-grp').length === 1`));
    // 恢复出厂（预设按钮已撤；直接按 def!==false 写一遍）
    await ev(`XZ.permSetMany((function(){var map={};XZ.PERMS.forEach(function(m){map[m.id]=(m.def!==false)});return map})())`);
    ok('恢复出厂：def 非false 的全开（装扮与精简关）',
      await ev(`XZ.permSummary().on === XZ.PERMS.filter(m=>m.def!==false).length && !XZ.permOn('deco') && !XZ.permOn('lean')`),
      await ev(`XZ.permSummary().on + ' / ' + XZ.PERMS.length`));
    ok('恢复出厂：非扩展入口回来', await ev(`(()=>{var c=document.querySelector('.cx-nav [data-act="gift"]');return c && getComputedStyle(c).display!=='none'})()`));
    /* 面板刚才没开着（预设撤场后不再用「点预设」顺带开面板）：单点开关前先开回来 */
    await ev(`XZ.openTaPanel()`); await sleep(350);
    // 单点开关也写账（perm 行带 data-perm，走 permSet 落 perm 桶）
    await ev(`(()=>{var i=document.querySelector('.ta-sw[data-perm="quote"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    ok('面板单点开关写进账', await ev(`XZ.settingsOf().perm.quote === false && !XZ.permOn('quote')`));
    ok('页顶没有「现在开着 N/M 项」汇总', await ev(`!document.querySelector('#pcSum')`));

    /* ---- 2026-12-02 重排：页顶只留组别胶囊。
       汇总行、三枚预设、「展开全部」与「更多行为」折叠都撤场——这里反向守住，
       同时确认四张卡、组别胶囊与全部行还在。 */
    const top = JSON.parse(await ev(`JSON.stringify((function(){
      return {
        sum: !!document.querySelector('#pcSum'),
        quick: !!document.querySelector('#pcQuick'),
        presets: document.querySelectorAll('.pc-preset').length,
        fold: document.querySelectorAll('[data-fold]').length,
        more: document.querySelectorAll('.pc-more-hd').length,
        tabs: document.querySelectorAll('#pcGroups [data-tg]').length,
        groups: [].slice.call(document.querySelectorAll('.pcard[data-ta-group]')).map(function (s) { return s.getAttribute('data-ta-group') + ':' + s.querySelectorAll('.ta-row').length; }),
        rows: document.querySelectorAll('.ta-row').length
      };
    })())`));
    ok('汇总/预设/展开全部/更多行为都不在',
      !top.sum && !top.quick && top.presets === 0 && top.fold === 0 && top.more === 0, JSON.stringify(top));
    ok('五张分组卡还在', top.groups.length === 5, JSON.stringify(top.groups));
    ok('组别胶囊五枚', top.tabs === 5);
    ok('主动组有「聊天里的主动行为」小节', await ev(`[].some.call(document.querySelectorAll('.pcard[data-ta-group="2"] .ta-sub'),function(e){return e.textContent.indexOf('聊天里的主动行为')>=0})`));
    ok('其他组有「危险操作」小节', await ev(`[].some.call(document.querySelectorAll('.pcard[data-ta-group="4"] .ta-sub'),function(e){return e.textContent.indexOf('危险操作')>=0})`));
    ok('行数没少（≥26）', top.rows >= 26, 'rows=' + top.rows);
    /* 2026-12-02：信箱组补全——组别胶囊、八行、摘要带概率、写信统计读数。
       先切到「信箱」再量，量完切回「聊天」。 */
    await ev(`document.querySelector('#pcGroups [data-tg="1"]').click()`); await sleep(120);
    const mb = await ev(`(function(){
      var sec=document.querySelector('.pcard[data-ta-group="1"]');
      var rows=sec.querySelectorAll('.ta-row');
      var sums=[].map.call(sec.querySelectorAll('.ta-row .ta-k small'),function(x){return x.textContent});
      return {
        shown: !sec.hidden && getComputedStyle(sec).display!=='none',
        rows: rows.length,
        ids: ['stMailCardMin','stMailPct','stMailGapMin','stMailReplyPct','stMailQuote','stMention','stMailImgMin','stMailPushPct'].every(function(id){return !!document.getElementById(id)}),
        pct: sums.filter(function(s){return s.indexOf('%')>=0}).length,
        stat: sec.querySelectorAll('#taMailStats .ta-stat-line').length
      };
    })()`);
    ok('信箱组切得出来', mb.shown === true, JSON.stringify(mb));
    ok('信箱组八行（统计/提醒/内容/主动/回信/夹图/摊开/留言）', mb.rows === 8, 'rows=' + mb.rows);
    ok('信箱参数 id 全在', mb.ids === true, JSON.stringify(mb));
    ok('收起态摘要直接写概率', mb.pct >= 4, 'pct=' + mb.pct);
    ok('写信统计读数行齐全', mb.stat >= 9, 'stat=' + mb.stat);
    await ev(`document.querySelector('#pcGroups [data-tg="0"]').click()`); await sleep(100);
    /* 手风琴互斥还在：重排没有改变「同时只开一条」的旧口径 */
    const accordion = await ev(`(function(){
      var k1 = document.querySelector('.ta-row[data-ta="rn"] .ta-k'), k2 = document.querySelector('.ta-row[data-ta="media"] .ta-k');
      k1.click(); k2.click();
      return { rn: !document.querySelector('.ta-row[data-ta="rn"] .ta-body').hidden,
        media: !document.querySelector('.ta-row[data-ta="media"] .ta-body').hidden };
    })()`);
    ok('手风琴仍同时只开一条', accordion.rn === false && accordion.media === true, JSON.stringify(accordion));
    /* 键盘与读屏：组别是 tab、行名是 role=button（Enter 可展开）、开关有名字 */
    const a11y = await ev(`(function(){
      var tab=document.querySelector('#pcGroups [data-tg="0"]');
      var k=document.querySelector('.ta-row[data-ta="rn"] .ta-k');
      var sw=document.querySelector('.ta-row[data-ta="rn"] .ta-sw');
      k.focus();
      k.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      return {
        role: tab && tab.getAttribute('role'),
        sel: tab && tab.getAttribute('aria-selected'),
        ti0: tab && tab.getAttribute('tabindex'),
        ti1: (document.querySelector('#pcGroups [data-tg="1"]')||{}).getAttribute && document.querySelector('#pcGroups [data-tg="1"]').getAttribute('tabindex'),
        krole: k && k.getAttribute('role'),
        kexp: k && k.getAttribute('aria-expanded'),
        open: !document.querySelector('.ta-row[data-ta="rn"] .ta-body').hidden,
        sw: sw && sw.getAttribute('aria-label')
      };
    })()`);
    ok('组别胶囊 role=tab 且 aria-selected 同步', a11y.role === 'tab' && a11y.sel === 'true', JSON.stringify(a11y));
    ok('组别胶囊是 roving tabindex（选中 0 / 其余 -1）', a11y.ti0 === '0' && a11y.ti1 === '-1', JSON.stringify(a11y));
    ok('行名 role=button，Enter 能展开', a11y.krole === 'button' && a11y.open === true && a11y.kexp === 'true', JSON.stringify(a11y));
    ok('行尾开关有 aria-label', a11y.sw === '已读不回', JSON.stringify(a11y));

    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n合计 PASS=' + pass + '  FAIL=' + fail);
  } catch (e) {
    fail++;
    console.error('\nERROR', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
