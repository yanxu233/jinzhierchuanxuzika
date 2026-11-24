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
    /* 按表动态计数（AGENTS 口径）：清单加项（如 cabinet）不必回这里改死数。
       这里只守下限（防误删整行）；「面板行数＝表行数」在 D 段开着面板时对。 */
    ok('权限清单不少于出厂那批（≥22 项）', await ev(`XZ.PERMS.length`) >= 22, await ev(`XZ.PERMS.length`));
    ok('出厂：装扮与精简入口关着', await ev(`!XZ.permOn('deco') && !XZ.permOn('lean')`));
    ok('出厂：其余行为开着', await ev(`XZ.PERMS.filter(m=>m.def!==false).every(m=>XZ.permOn(m.id))`));
    await ev(`XZ.permSet('rpAuto',false)`);
    ok('perm 桶落账', await ev(`XZ.data.settings.perm.rpAuto === false && !XZ.permOn('rpAuto')`));
    await ev(`XZ.permSet('asChat',false)`);
    ok('有原键的写回原键（回复设置同一份）', await ev(`XZ.data.settings.asChat.on === false && !XZ.permOn('asChat')`));
    await ev(`XZ.permSetMany({rpAuto:true,asChat:true,lean:true})`);
    ok('批量写：三处一起变', await ev(`XZ.permOn('rpAuto') && XZ.permOn('asChat') && XZ.permOn('lean')`));
    ok('精简属性挂上 html', await ev(`document.documentElement.getAttribute('data-perm-lean') === '1'`));

    console.log('\nB 行为闸（关 → 开反向对照）');
    // rpAuto：关掉连钱包都不动
    const rp = await ev(`(()=>{
      var s=XZ.data.settings, oldCfg=XZ.rpAutoCfg, oldAdd=XZ.rpWalletAdd, n=0;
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
      var s=XZ.data.settings, oldPick=XZ.pickCatAt, oldNotify=XZ.notify;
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
      var s=XZ.data.settings, old=s.stkLikePct, oldAt=XZ.stkFavAt, oldAdd=XZ.stkFavAdd, oldTouch=XZ.touch, n=0;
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
    /* 2026-11-21 重钉：免打扰也搬进底栏后是六枚（夜间/全屏/静音/免打扰/消息提醒/这台设备）。 */
    ok('底栏六枚图标钮都在', await ev(`document.querySelectorAll('.dw-foot .dw-tool').length`) === 6);
    ok('反向对照：底栏已无回复设置齿轮', await ev(`!document.querySelector('.dw-tool[data-k="perm"]')`));
    ok('反向对照：顶上那枚大卡已撤', await ev(`!document.querySelector('.dw-top, .dw-perm')`));
    /* 2026-11-20 晚十四改（用户：「这一位里的回复设置的快捷按钮也删掉，最底下我不是已经有了吗」）：
       抽屉里那行删掉，回复设置搬进底栏齿轮开的「这台设备」目录第一行（.dv-row[data-k="ta"]）。 */
    ok('反向对照：抽屉「这一位」里已无回复设置行', await ev(`!document.querySelector('.drawer-item[data-k="perm"]')`));
    ok('抽屉里已无「回复设置」旧项', await ev(`!document.querySelector('.drawer-item[data-k="reply"]')`));
    await ev(`document.querySelector('.dw-foot .dw-tool[data-k="device"]').click()`);
    ok('齿轮开的目录里有回复设置一行', await ev(`!!document.querySelector('.dv-row[data-k="ta"]')`));
    await ev(`document.querySelector('.dv-row[data-k="ta"]').click()`);
    ok('整页弹层打开', await ev(`!!document.querySelector('.ov-full .sheet-full')`));
    ok('标题正确', (await ev(`document.querySelector('.sheet-full .sheet-hd b').textContent`)) === '回复设置');
    /* 2026-11-20 夜重钉：面板现为 26 行（来信提醒之后又加过一行）。 */
    ok('26 行行为都在', await ev(`document.querySelectorAll('.ov-full .ta-row').length`) === 26,
      await ev(`document.querySelectorAll('.ov-full .ta-row').length`));
    ok('行都有状态摘要', await ev(`[].every.call(document.querySelectorAll('.ta-row .ta-k small'),e=>e.textContent.length>0)`));
    ok('三枚预设', await ev(`document.querySelectorAll('.pc-preset').length`) === 3);
    /* 手风琴：点行展开参数，同时只开一个 */
    await ev(`document.querySelector('.ta-row[data-ta="rn"] .ta-k').click()`);
    ok('点「已读不回」行展开参数区', await ev(`!document.querySelector('.ta-row[data-ta="rn"] .ta-body').hidden`));
    await ev(`document.querySelector('.ta-row[data-ta="media"] .ta-k').click()`);
    ok('同时只开一个（rn 已收起）', await ev(`document.querySelector('.ta-row[data-ta="rn"] .ta-body').hidden && !document.querySelector('.ta-row[data-ta="media"] .ta-body').hidden`));
    /* 行尾开关写账：perm 行走 permSet（同一把尺） */
    await ev(`(()=>{var i=document.querySelector('.ta-row[data-ta="rn"] .ta-sw');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    ok('行尾开关写进账（rnOn=false）', await ev(`XZ.data.settings.rnOn === false && !XZ.permOn('rnOn')`));
    /* 参数在收起的行里也能被量具读写（querySelector 不看 hidden）——旧 id 全保留 */
    ok('参数控件都在（旧 id 沿用）', await ev(`['stRnProb','stMailPct','stDmPct','stAsPct','stQuote','stMailQuote','stMsgDel','mcOn'].every(id=>!!document.querySelector('#'+id))`));
    // 只要聊天
    await ev(`document.querySelector('[data-preset="chat"]').click()`);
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
    await ev(`XZ.closeSheet(); XZ.openDrawer()`);
    /* 抽屉默认只剩两格（其他功能 / 这一位）；精简把「其他功能」收起＝一格。 */
    ok('精简：抽屉「其他功能」收起（只剩「这一位」）', await ev(`document.querySelectorAll('.dw-grp').length === 1`));
    ok('精简：聊天底栏扩展钮收起', await ev(`(()=>{var c=document.querySelector('.cx-nav [data-act="gift"]');return !c || getComputedStyle(c).display==='none'})()`));
    ok('精简：表情包钮还在', await ev(`(()=>{var c=document.querySelector('.cx-nav [data-act="sticker"]');return c && getComputedStyle(c).display!=='none'})()`));
    // 刷新后还在
    await nav();
    ok('刷新：精简入口仍然生效', await ev(`XZ.permOn('lean') && document.documentElement.getAttribute('data-perm-lean')==='1'`));
    await ev(`XZ.openDrawer()`);
    ok('刷新：抽屉仍只一格', await ev(`document.querySelectorAll('.dw-grp').length === 1`));
    await ev(`XZ.openTaPanel(); document.querySelector('[data-preset="all"]').click()`);
    ok('恢复出厂：def 非false 的全开（装扮与精简关）',
      await ev(`XZ.permSummary().on === XZ.PERMS.filter(m=>m.def!==false).length && !XZ.permOn('deco') && !XZ.permOn('lean')`),
      await ev(`XZ.permSummary().on + ' / ' + XZ.PERMS.length`));
    ok('恢复出厂：非扩展入口回来', await ev(`(()=>{var c=document.querySelector('.cx-nav [data-act="gift"]');return c && getComputedStyle(c).display!=='none'})()`));
    // 单点开关也写账（perm 行带 data-perm，走 permSet 落 perm 桶）
    await ev(`(()=>{var i=document.querySelector('.ta-sw[data-perm="quote"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    ok('面板单点开关写进账', await ev(`XZ.data.settings.perm.quote === false && !XZ.permOn('quote')`));
    ok('汇总行跟着重画',
      await ev(`(function(){
        var t = document.querySelector('#pcSum').textContent;
        var off = XZ.permSummary().on;
        return t.indexOf(String(off) + ' / ' + XZ.PERMS.length) >= 0;
      })()`),
      await ev(`document.querySelector('#pcSum').textContent`));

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
