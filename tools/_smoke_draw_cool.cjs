/* ===========================================================
   _smoke_draw_cool.cjs — 抽取冷却可关（2026-12-08）
   跑法：NODE_PATH=<workspace>/node_modules node tools/_smoke_draw_cool.cjs
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   用户口径：「关于圈起来的功能（聊天里的字卡抽屉）的全部类似机制功能，
   需要设置可以取消 10 分钟冷却的功能，需要用户自己在设置里更改为无冷却」。
   覆盖：字卡抽屉四屉 / 表情包【想收到】/ 商场与外卖的「现在正合适」共用
   settings.drawCoolMin（分钟，0＝不冷却）。

   量这些：
   0. 静态：core 有 drawCoolMin 出厂 10 与 drawCoolMin/drawCoolMs；四处面板都读
      XZ.drawCoolMs；回复设置里有 stDrawCoolMin 并把值写进 settings.drawCoolMin；
      四处面板里不再硬写「抽完冷却 10 分钟」
   1. 运行期 drawCoolMin/drawCoolMs：缺键＝10、坏值＝10、0＝0、20＝20、超界夹到 1440
   2. 字卡抽屉（圈起来那一处）：默认 10 分时刚抽过＝只报剩余、没有两枚模式钮；
      改成 0 后当场可以再抽；空态文案改说「冷却已关」；改成 20 分时 11 分钟前抽的仍冷却
   3. 商场「现在正合适」同一条账：默认 10 分时刚抽过＝「再等 …」、没有模式钮；
      改成 0 后模式钮回来
   4. 回复设置里那一行：展开、框里是现值，改成 0 后落账、摘要写「无冷却」
   5. 零运行时异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-draw-cool-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  console.log('=== 抽取冷却可关（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态：源码里那几处口 ---------- */
  console.log('\n[0] 静态：出厂值、读口、四处面板、设置行');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const coreSrc = src('js/core.js');
  const profSrc = src('js/view-profile.js');
  const cxSrc = src('js/view-chuanxun.js');
  const giftSrc = src('js/gift-panel.js');
  const appSrc = src('js/app.js');
  ok('settings 出厂 drawCoolMin: 0（无冷却）', /drawCoolMin:\s*0/.test(coreSrc));
  ok('core 有一次性迁移 noCoolBoot（老档 10 → 0）', /function noCoolBoot/.test(coreSrc) && /nocoolDef/.test(coreSrc));
  ok('core 有 XZ.drawCoolMin / drawCoolMs 两个读口',
    /XZ\.drawCoolMin\s*=\s*function/.test(coreSrc) && /XZ\.drawCoolMs\s*=\s*function/.test(coreSrc));
  ok('字卡抽屉读 XZ.drawCoolMs', profSrc.indexOf('XZ.drawCoolMs') >= 0);
  ok('【想收到】与外卖「现在正合适」都读 XZ.drawCoolMs',
    (cxSrc.match(/XZ\.drawCoolMs/g) || []).length >= 2);
  ok('商场「现在正合适」读 XZ.drawCoolMs', giftSrc.indexOf('XZ.drawCoolMs') >= 0);
  ok('回复设置里有 stDrawCoolMin 并把值写进 settings.drawCoolMin',
    appSrc.indexOf('id="stDrawCoolMin"') >= 0 && /settings\.drawCoolMin\s*=\s*v/.test(appSrc));
  ok('「抽取冷却」挂在界面与其他组（g: 4），没挤进聊天组',
    /g:\s*4,\s*id:\s*'drawcool'/.test(appSrc));
  ok('四处面板不再硬写「抽完冷却 10 分钟」',
    [profSrc, cxSrc, giftSrc].every((s) => s.indexOf('抽完冷却 10 分钟。') < 0) &&
    profSrc.indexOf('每抽完冷却 10 分钟') < 0);

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) ||
                 (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    const nav = async (hash) => {
      const tok = String(Date.now());
      await send('Page.navigate', { url: BASE + '?_to=' + tok + (hash || '#/chuanxun') });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);
    const cid = await ev(`XZ.contactId()`);

    /* ---------- [1a] 老档迁移：旧出厂 10 分钟一次性变 0 ---------- */
    console.log('\n[1a] 老档迁移：抽取 / 翻字卡 / 引用转来 10 分 → 0');
    await ev(`(function(){
      var s=XZ.data.settings; s.nocoolDef=false;
      s.drawCoolMin=10; s.cardSearchCoolMin=10;
      s.watch=s.watch||{}; s.watch.leakCoolMin=10;
      var by=s.byCid||(s.byCid={}); var o=by[XZ.contactId()]||(by[XZ.contactId()]={});
      o.cardSearchCoolMin=10;
      XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);
    const mig = await ev(`(function(){var s=XZ.data.settings; return {draw:s.drawCoolMin, card:XZ.settingsOf(XZ.contactId()).cardSearchCoolMin, byCard:s.byCid&&s.byCid[XZ.contactId()]?s.byCid[XZ.contactId()].cardSearchCoolMin:null, leak:XZ.watchCfg().leakCoolMin, flag:s.nocoolDef};})()`);
    ok('老档 10 → 0（抽取 / 翻字卡含 byCid / 引用转来），记号置真',
      mig.draw === 0 && mig.card === 0 && mig.byCard === 0 && mig.leak === 0 && mig.flag === true, JSON.stringify(mig));
    await ev(`(function(){XZ.data.settings.drawCoolMin=10; XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(220);
    ok('迁移只跑一次：之后手填 10 不会被改回 0', (await ev(`XZ.drawCoolMin()`)) === 10, String(await ev(`XZ.drawCoolMin()`)));
    await ev(`(function(){XZ.data.settings.drawCoolMin=0; XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await sleep(120);

    /* ---------- [1a2] 监视两条概率再调低：40/25 与 15/10 都落到 5/2（2026-12-25） ---------- */
    console.log('\n[1a2] 监视两条概率迁移：40/25 → 5/2、15/10 → 5/2、迁过一次后手填 15/10 不被改');
    await ev(`(function(){var s=XZ.data.settings; s.watchProbDef=false; s.watchProbDef2=false;
      s.watch=s.watch||{}; s.watch.quotePct=40; s.watch.leakPct=25;
      XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(220);
    const migOld = await ev(`(function(){var s=XZ.data.settings; return {q:XZ.watchCfg().quotePct, l:XZ.watchCfg().leakPct, d1:s.watchProbDef, d2:s.watchProbDef2};})()`);
    ok('更老档 40/25 两只迁移接续落到 5/2，两枚记号都置真',
      migOld.q === 5 && migOld.l === 2 && migOld.d1 === true && migOld.d2 === true, JSON.stringify(migOld));
    await ev(`(function(){var s=XZ.data.settings; s.watchProbDef=true; s.watchProbDef2=false;
      s.watch.quotePct=15; s.watch.leakPct=10; XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(220);
    const migPrev = await ev(`(function(){var s=XZ.data.settings; return {q:XZ.watchCfg().quotePct, l:XZ.watchCfg().leakPct, d2:s.watchProbDef2};})()`);
    ok('上一版出厂 15/10 迁到 5/2，第二枚记号置真',
      migPrev.q === 5 && migPrev.l === 2 && migPrev.d2 === true, JSON.stringify(migPrev));
    await ev(`(function(){var s=XZ.data.settings; s.watch.quotePct=15; s.watch.leakPct=10; XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(220);
    const migKeep = await ev(`(function(){return {q:XZ.watchCfg().quotePct, l:XZ.watchCfg().leakPct};})()`);
    ok('迁过一次后手填 15/10 不会被改回（反向）', migKeep.q === 15 && migKeep.l === 10, JSON.stringify(migKeep));
    await ev(`(function(){XZ.watchSet({quotePct:5, leakPct:2}); XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await sleep(140);

    /* ---------- [1a3] 其余偏高概率迁移：老出厂一次落到新默认（2026-12-26） ---------- */
    console.log('\n[1a3] 其余偏高概率迁移：引用/撤回/已读/拍一拍/媒体/主动/信件/外卖/敲门/反问/推送');
    await ev(`(function(){
      var s=XZ.data.settings, cid=XZ.contactId();
      localStorage.removeItem('xz-prob-tune-20261226');
      s.quoteProb=30; s.quoteSelfProb=15; s.rcProb=25; s.rnProb=20; s.pokeProb=10;
      s.stickerProb=10; s.imageProb=5; s.voiceProb=5; s.emojiProb=8; s.kaomojiProb=5;
      s.askBackPct=15; s.askSurveyPct=10; s.askEchoPct=15; s.askChatPct=8;
      s.quoteLetterPct=25; s.mentionChatPct=30; s.dlPushPct=40; s.statusPushPct=40;
      s.asChat={on:true,pct:30,minMin:1,maxMin:10,minN:1,maxN:2,grpPct:18};
      s.mail={on:true,daily:2,pct:60,minMin:1,maxMin:30,minCards:10,maxCards:25,pushOn:true,pushPct:30,replyPct:100,replyMin:14,replyMax:34};
      s.takeoutAutoCfg={pct:35,minMin:120,maxMin:360,daily:1};
      s.watch=s.watch||{}; s.watch.knock={on:true,pct:15,coolMin:8,daily:4};
      var b=XZ.behaviorOf(cid);
      b.quoteProb=30; b.rcProb=25; b.rnProb=20; b.pokeProb=10; b.stickerProb=10;
      b.askBackPct=15; b.quoteLetterPct=25; b.dlPushPct=40; b.statusPushPct=40;
      b.asChat={on:true,pct:30,minMin:1,maxMin:10,minN:1,maxN:2,grpPct:18};
      b.mail={on:true,daily:2,pct:60,minMin:1,maxMin:30,minCards:10,maxCards:25,pushOn:true,pushPct:30,replyPct:100,replyMin:14,replyMax:34};
      b.takeoutAutoCfg={pct:35,minMin:120,maxMin:360,daily:1};
      XZ.save(); if(XZ.flush) XZ.flush(); return 1;
    })()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(220);
    const migProb = await ev(`(function(){
      var cid=XZ.contactId(), s=XZ.settingsOf(cid);
      return {
        s:[s.quoteProb,s.quoteSelfProb,s.rcProb,s.rnProb,s.pokeProb,s.stickerProb,s.imageProb,s.voiceProb,s.emojiProb,s.kaomojiProb].join(','),
        a:[s.askBackPct,s.askSurveyPct,s.askEchoPct,s.askChatPct,s.quoteLetterPct,s.mentionChatPct,s.dlPushPct,s.statusPushPct].join(','),
        as:XZ.asCfg(cid), mail:XZ.mailCfg(cid).pct, wm:XZ.takeoutAutoCfg(cid).pct, kn:XZ.watchCfg().knock.pct,
        api:[XZ.askBackPct(cid),XZ.askSurveyPct(cid),XZ.askEchoPct(cid),XZ.askChatPct(cid)].join(','),
        push:[XZ.dlAutoCfg(cid).pushPct, XZ.statusAutoCfg(cid).pushPct].join(','),
        flag:localStorage.getItem('xz-prob-tune-20261226')
      };
    })()`);
    ok('老档十六个标量迁到新默认（10,10,8,10,5 与 5,3,3,4,3）',
      migProb.s === '10,10,8,10,5,5,3,3,4,3', JSON.stringify(migProb.s));
    ok('反问/信件/推送八格迁到新默认（8,5,8,4 / 10,15 / 20,20）',
      migProb.a === '8,5,8,4,10,15,20,20' && migProb.api === '8,5,8,4' && migProb.push === '20,20', JSON.stringify(migProb));
    ok('嵌套对象也迁：主动开口 10/8、来信 35、外卖 15、敲门 6',
      migProb.as.pct === 10 && migProb.as.grpPct === 8 && migProb.mail === 35 && migProb.wm === 15 && migProb.kn === 6,
      JSON.stringify({as:migProb.as, mail:migProb.mail, wm:migProb.wm, kn:migProb.kn}));
    ok('迁移记号置真', migProb.flag === '1', String(migProb.flag));
    await ev(`(function(){ var b=XZ.behaviorOf(XZ.contactId()); b.quoteProb=30; b.asChat.pct=30; XZ.save(); if(XZ.flush) XZ.flush(); return 1; })()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(220);
    const migProb2 = await ev(`(function(){var cid=XZ.contactId(), s=XZ.settingsOf(cid); return {q:s.quoteProb, as:XZ.asCfg(cid).pct};})()`);
    ok('迁过后手填 30 不再被改回（反向）', migProb2.q === 30 && migProb2.as === 30, JSON.stringify(migProb2));
    await ev(`(function(){ var b=XZ.behaviorOf(XZ.contactId()); b.quoteProb=10; b.asChat.pct=10; XZ.save(); if(XZ.flush) XZ.flush(); return 1; })()`);
    await sleep(140);

    /* ---------- [1] 读口 ---------- */
    console.log('\n[1] drawCoolMin / drawCoolMs');
    const read = await ev(`(function(){
      var s=XZ.data.settings, keep=s.drawCoolMin;
      delete s.drawCoolMin; var d=XZ.drawCoolMs();
      s.drawCoolMin='坏值'; var bad=XZ.drawCoolMs();
      s.drawCoolMin=0; var z=XZ.drawCoolMs();
      s.drawCoolMin=20; var twenty=XZ.drawCoolMs();
      s.drawCoolMin=99999; var big=XZ.drawCoolMin();
      s.drawCoolMin=keep; return {d:d,bad:bad,z:z,twenty:twenty,big:big};})()`);
    ok('缺键＝0 分钟（出厂无冷却）', read.d === 0, String(read.d));
    ok('坏值回 0 分钟（出厂无冷却）', read.bad === 0, String(read.bad));
    ok('0＝无冷却', read.z === 0, String(read.z));
    ok('20 分钟＝1200000', read.twenty === 1200000, String(read.twenty));
    ok('超界夹到 1440', read.big === 1440, String(read.big));

    /* ---------- [2] 字卡抽屉 ---------- */
    console.log('\n[2] 字卡抽屉：默认 0（无冷却）→ 手填 10 分 → 改回 0');
    await ev(`(function(){
      XZ.data.groups=[{id:'g_dc',name:'冷却测试',category:'主字卡',scope:'pub',cards:['甲','乙','丙','丁','戊','己']}];
      XZ.data.cdDraw={};var one=XZ.cdDrawOf(XZ.contactId());
      one.wish={cards:['甲','乙'],at:Date.now(),by:'me'};
      return 1;})()`);
    await ev(`document.querySelector('[data-act="cards"]').click()`);
    await sleep(320);
    const coolDef = await ev(`(function(){var p=document.querySelector('#cdPanel');return {
      pane:!!p.querySelector('.cd-pane'), acts:p.querySelectorAll('[data-cdact]').length,
      foot:p.querySelector('.stk-wfoot')?p.querySelector('.stk-wfoot').textContent:''};})()`);
    ok('默认 0：抽屉开得起来、刚抽过也能再抽（两枚模式钮在）', coolDef.pane && coolDef.acts === 2 && coolDef.foot.indexOf('后能再抽') < 0, JSON.stringify(coolDef));

    await ev(`(function(){XZ.data.settings.drawCoolMin=10;XZ.cdPaneMount(document.querySelector('#cdPanel'),XZ.contactId());return 1;})()`);
    await sleep(250);
    const cool10 = await ev(`(function(){var p=document.querySelector('#cdPanel');return {
      acts:p.querySelectorAll('[data-cdact]').length,
      foot:p.querySelector('.stk-wfoot')?p.querySelector('.stk-wfoot').textContent:''};})()`);
    ok('手填 10 分：刚抽过只报剩余、没有模式钮', cool10.acts === 0 && cool10.foot.indexOf('后能再抽') >= 0, JSON.stringify(cool10));

    await ev(`(function(){XZ.data.settings.drawCoolMin=0;XZ.cdPaneMount(document.querySelector('#cdPanel'),XZ.contactId());return 1;})()`);
    await sleep(250);
    const cool0 = await ev(`(function(){var p=document.querySelector('#cdPanel');return {
      acts:p.querySelectorAll('[data-cdact]').length,
      foot:p.querySelector('.stk-wfoot')?p.querySelector('.stk-wfoot').textContent:''};})()`);
    ok('改回 0＝无冷却：刚抽过也能再抽（两枚模式钮回来）', cool0.acts === 2 && cool0.foot.indexOf('后能再抽') < 0, JSON.stringify(cool0));

    const empty0 = await ev(`(function(){var one=XZ.cdDrawOf(XZ.contactId());one.wish.cards=[];one.wish.at=Date.now();
      XZ.cdPaneMount(document.querySelector('#cdPanel'),XZ.contactId());
      var p=document.querySelector('#cdPanel');return {
      txt:p.querySelector('.stk-empty')?p.querySelector('.stk-empty').textContent:'',
      acts:p.querySelectorAll('[data-cdact]').length};})()`);
    ok('空态文案改说「冷却已关」', empty0.txt.indexOf('冷却已关') >= 0 && empty0.txt.indexOf('冷却 10 分钟') < 0, empty0.txt.slice(0, 80));
    ok('空态里两枚模式钮在', empty0.acts === 2, String(empty0.acts));

    const cool20 = await ev(`(function(){XZ.data.settings.drawCoolMin=20;var one=XZ.cdDrawOf(XZ.contactId());
      one.wish.cards=['甲','乙'];one.wish.at=Date.now()-11*60*1000;
      XZ.cdPaneMount(document.querySelector('#cdPanel'),XZ.contactId());
      var p=document.querySelector('#cdPanel');return {
      acts:p.querySelectorAll('[data-cdact]').length,
      foot:p.querySelector('.stk-wfoot')?p.querySelector('.stk-wfoot').textContent:''};})()`);
    ok('改成 20 分钟：11 分钟前抽的仍冷却', cool20.acts === 0 && cool20.foot.indexOf('后能再抽') >= 0, JSON.stringify(cool20));

    /* ---------- [3] 商场「现在正合适」 ---------- */
    console.log('\n[3] 商场「现在正合适」：同一条账');
    await ev(`(function(){XZ.data.settings.drawCoolMin=10;
      XZ.data.giftNow={};XZ.giftNowOf(XZ.contactId()).at=Date.now();XZ.giftNowOf(XZ.contactId()).by='me';XZ.touch();
      var p=document.querySelector('#cdPanel');if(p&&!p.hidden){var o=p.closest('.cx-panel');if(o)o.hidden=true;}
      return 1;})()`);
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(300);
    await ev(`(function(){var t=document.querySelector('#giftPanel [data-act="gf-now"]');if(t)t.click();return 1;})()`);
    await sleep(260);
    const gf10 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      open:!!p&&!p.hidden, acts:p.querySelectorAll('[data-nowact]').length,
      txt:p.textContent||''};})()`);
    ok('默认 10 分：刚抽过「再等…」、没有模式钮', gf10.open && gf10.acts === 0 && gf10.txt.indexOf('再等') >= 0, JSON.stringify({ open: gf10.open, acts: gf10.acts }));
    await ev(`(function(){XZ.data.settings.drawCoolMin=0;
      var b=document.querySelector('#giftPanel [data-act="gf-back"]');if(b)b.click();return 1;})()`);
    await sleep(200);
    await ev(`(function(){var t=document.querySelector('#giftPanel [data-act="gf-now"]');if(t)t.click();return 1;})()`);
    await sleep(260);
    const gf0 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      acts:p.querySelectorAll('[data-nowact]').length, txt:p.textContent||''};})()`);
    ok('改成 0：模式钮回来、不再提冷却', gf0.acts === 2 && gf0.txt.indexOf('再等') < 0, JSON.stringify({ acts: gf0.acts }));

    /* ---------- [4] 回复设置那一行（在「界面与其他」组，不是「聊天」） ---------- */
    console.log('\n[4] 回复设置 → 界面与其他 → 抽取冷却');
    await ev(`(function(){var p=document.querySelector('#giftPanel [data-act="gf-close"]');if(p)p.click();
      XZ.openTaPanel();return 1;})()`);
    await sleep(420);
    /* 先切到「界面与其他」组（data-tg=3）——它不跟回话那些行挤在「聊天」里。 */
    await ev(`(function(){var b=document.querySelector('#pcGroups [data-tg="4"]');if(b)b.click();return 1;})()`);
    await sleep(220);
    const row0 = await ev(`(function(){var r=document.querySelector('.ta-row[data-ta="drawcool"]');if(!r)return {has:false};
      var sec=r.closest('.pcard');var shown=!!sec&&!sec.hidden;
      r.querySelector('.ta-k').click();return {has:true,shown:shown,group:sec?sec.getAttribute('data-ta-group'):'',
      sum:r.querySelector('.ta-sum')?r.querySelector('.ta-sum').textContent:''};})()`);
    await sleep(180);
    const rowOpen = await ev(`(function(){var r=document.querySelector('.ta-row[data-ta="drawcool"]');if(!r)return {has:false};
      var i=document.querySelector('#stDrawCoolMin');return {has:true,open:r.classList.contains('open'),
      val:i?i.value:'',sum:r.querySelector('.ta-sum')?r.querySelector('.ta-sum').textContent:''};})()`);
    ok('回复设置里有「抽取冷却」这一行', row0.has, JSON.stringify(row0));
    ok('它落在「界面与其他」组（不是聊天组）', row0.shown && row0.group === '4', JSON.stringify(row0));
    ok('展开后框里是现值（0）', rowOpen.open && rowOpen.val === '0', JSON.stringify(rowOpen));
    ok('摘要先说「无冷却」', rowOpen.sum.indexOf('无冷却') >= 0, rowOpen.sum);
    const set10 = await ev(`(function(){var i=document.querySelector('#stDrawCoolMin');
      i.value='10';i.dispatchEvent(new Event('change',{bubbles:true}));
      return {st:XZ.data.settings.drawCoolMin,ms:XZ.drawCoolMs()};})()`);
    await sleep(220);
    const sum10 = await ev(`(function(){var r=document.querySelector('.ta-row[data-ta="drawcool"]');
      return {sum:r?r.querySelector('.ta-sum').textContent:'', val:(document.querySelector('#stDrawCoolMin')||{}).value};})()`);
    ok('改成 10 后落账并生效', set10.st === 10 && set10.ms === 600000, JSON.stringify(set10));
    ok('摘要跟着写「抽完冷却 10 分」', sum10.sum.indexOf('10 分') >= 0, sum10.sum);
    const set0 = await ev(`(function(){var r=document.querySelector('.ta-row[data-ta="drawcool"]');
      if(r&&!r.classList.contains('open'))r.querySelector('.ta-k').click();
      var i=document.querySelector('#stDrawCoolMin');i.value='0';
      i.dispatchEvent(new Event('change',{bubbles:true}));
      return {st:XZ.data.settings.drawCoolMin,ms:XZ.drawCoolMs()};})()`);
    await sleep(220);
    const sum0 = await ev(`(function(){var r=document.querySelector('.ta-row[data-ta="drawcool"]');
      return {sum:r?r.querySelector('.ta-sum').textContent:''};})()`);
    ok('改成 0 后 = 无冷却', set0.st === 0 && set0.ms === 0, JSON.stringify(set0));
    ok('摘要写「无冷却」且带「所有人共用」', sum0.sum.indexOf('无冷却') >= 0 && sum0.sum.indexOf('所有人共用') >= 0, sum0.sum);

    /* ---------- [4b] 另外两条抽内容冷却：回复设置里可调，出厂 0 ---------- */
    console.log('\n[4b] 回复设置里另外两条抽内容冷却（出厂 0，可手填）');
    const leakRow = await ev(`(function(){
      var g=document.querySelector('#pcGroups [data-tg="2"]'); if(g) g.click();
      var r=document.querySelector('.ta-row[data-ta="watch"]'); if(!r) return {has:false};
      if(!r.classList.contains('open')) r.querySelector('.ta-k').click();
      var i=document.querySelector('#stLeakCoolMin');
      return {has:true, val:i?i.value:'', def:XZ.watchCfg().leakCoolMin};
    })()`);
    await sleep(160);
    ok('回复设置「监视」行里有「引用 / 转来冷却」，出厂 0', leakRow.has && leakRow.val === '0' && leakRow.def === 0, JSON.stringify(leakRow));
    const leakSet = await ev(`(function(){
      var i=document.querySelector('#stLeakCoolMin'); i.value='15';
      i.dispatchEvent(new Event('change',{bubbles:true}));
      return {v:XZ.watchCfg().leakCoolMin};})()`);
    await sleep(180);
    ok('改成 15 分落账', leakSet.v === 15, JSON.stringify(leakSet));
    const leakBack = await ev(`(function(){
      var i=document.querySelector('#stLeakCoolMin'); i.value='0';
      i.dispatchEvent(new Event('change',{bubbles:true}));
      return {v:XZ.watchCfg().leakCoolMin};})()`);
    await sleep(160);
    ok('改回 0＝无冷却', leakBack.v === 0, JSON.stringify(leakBack));
    /* 2026-12-24／25：引用别处的话 / 翻出旧对话转来 两条概率也能在回复设置里改（出厂 5／2） */
    const probRow = await ev(`(function(){
      var a=document.querySelector('#stQuotePct'), b=document.querySelector('#stLeakPct');
      return {has:!!(a&&b), q:a?a.value:'', l:b?b.value:'', def:XZ.watchCfg().quotePct+'~'+XZ.watchCfg().leakPct};
    })()`);
    ok('回复设置「监视」行里有引用/转来两条概率，出厂 5 / 2',
      !!(probRow.has && probRow.q === '5' && probRow.l === '2' && probRow.def === '5~2'), JSON.stringify(probRow));
    const probSet = await ev(`(function(){
      var a=document.querySelector('#stQuotePct'); a.value='3';
      a.dispatchEvent(new Event('change',{bubbles:true}));
      var b=document.querySelector('#stLeakPct'); if(!b) return {lost:true};
      b.value='4'; b.dispatchEvent(new Event('change',{bubbles:true}));
      return {q:XZ.watchCfg().quotePct, l:XZ.watchCfg().leakPct,
        uq:(document.querySelector('#stQuotePct')||{}).value, ul:(document.querySelector('#stLeakPct')||{}).value};})()`);
    await sleep(180);
    ok('两条概率可自由设 3 / 4 并写回框里',
      !!(probSet && probSet.q === 3 && probSet.l === 4 && probSet.uq === '3' && probSet.ul === '4'), JSON.stringify(probSet));
    const probBack = await ev(`(function(){
      var a=document.querySelector('#stQuotePct'); if(!a) return {ok:false};
      a.value='5'; a.dispatchEvent(new Event('change',{bubbles:true}));
      var b=document.querySelector('#stLeakPct'); if(!b) return {ok:false};
      b.value='2'; b.dispatchEvent(new Event('change',{bubbles:true}));
      return {ok:XZ.watchCfg().quotePct===5 && XZ.watchCfg().leakPct===2};})()`);
    await sleep(160);
    ok('改回 5 / 2', !!(probBack && probBack.ok), JSON.stringify(probBack));
    /* 2026-12-25：回复设置里两条功能各有开启 / 关闭开关 */
    const probSw = await ev(`(function(){
      var qs=document.querySelector('#stQuoteOn'), ls=document.querySelector('#stLeakOn');
      if(!qs||!ls) return null;
      var out={ qOn:qs.checked, lOn:ls.checked };
      qs.checked=false; qs.dispatchEvent(new Event('change',{bubbles:true}));
      ls.checked=false; ls.dispatchEvent(new Event('change',{bubbles:true}));
      out.off={ q:XZ.watchCfg().quoteOn, l:XZ.watchCfg().leakOn,
        qDis:!!(document.querySelector('#stQuotePct')||{}).disabled,
        lDis:!!(document.querySelector('#stLeakPct')||{}).disabled };
      var qs2=document.querySelector('#stQuoteOn'), ls2=document.querySelector('#stLeakOn');
      if(!qs2||!ls2) return {lost:true};
      qs2.checked=true; qs2.dispatchEvent(new Event('change',{bubbles:true}));
      ls2.checked=true; ls2.dispatchEvent(new Event('change',{bubbles:true}));
      out.on={ q:XZ.watchCfg().quoteOn, l:XZ.watchCfg().leakOn,
        qDis:!!(document.querySelector('#stQuotePct')||{}).disabled,
        lDis:!!(document.querySelector('#stLeakPct')||{}).disabled };
      return out;
    })()`);
    await sleep(180);
    ok('回复设置「监视」行里两条功能各有开关，默认开',
      !!(probSw && probSw.qOn === true && probSw.lOn === true), JSON.stringify(probSw));
    ok('关掉后配置 false 且概率框置灰；再打开恢复（反向）',
      !!(probSw && probSw.off && probSw.off.q === false && probSw.off.l === false && probSw.off.qDis && probSw.off.lDis &&
        probSw.on && probSw.on.q === true && probSw.on.l === true && !probSw.on.qDis && !probSw.on.lDis), JSON.stringify(probSw));
    /* 2026-12-24：翻出 / 转来条数区间也能在回复设置里改 */
    const fwdRow = await ev(`(function(){
      var a=document.querySelector('#stFwdMin'), b=document.querySelector('#stFwdMax');
      return {has:!!(a&&b), a:a?a.value:'', b:b?b.value:'', def:XZ.watchCfg().fwdMin+'~'+XZ.watchCfg().fwdMax};
    })()`);
    ok('回复设置「监视」行里有「翻出 / 转来几条」，出厂 1~3',
      !!(fwdRow.has && fwdRow.a === '1' && fwdRow.b === '3' && fwdRow.def === '1~3'), JSON.stringify(fwdRow));
    const fwdSet = await ev(`(function(){
      var a=document.querySelector('#stFwdMin'); a.value='2';
      a.dispatchEvent(new Event('change',{bubbles:true}));
      var m1=XZ.watchCfg().fwdMin+'~'+XZ.watchCfg().fwdMax;
      var b=document.querySelector('#stFwdMax'); if(!b) return {m1:m1, lost:true};
      b.value='7'; b.dispatchEvent(new Event('change',{bubbles:true}));
      return {m1:m1, m2:XZ.watchCfg().fwdMin+'~'+XZ.watchCfg().fwdMax,
        uiA:(document.querySelector('#stFwdMin')||{}).value, uiB:(document.querySelector('#stFwdMax')||{}).value};
    })()`);
    await sleep(180);
    ok('改成 2~7 落账并写回框里',
      !!(fwdSet && fwdSet.m1 === '2~3' && fwdSet.m2 === '2~7' && fwdSet.uiA === '2' && fwdSet.uiB === '7'), JSON.stringify(fwdSet));
    const fwdBack = await ev(`(function(){
      var a=document.querySelector('#stFwdMin'); if(!a) return {ok:false, lost:true};
      a.value='1'; a.dispatchEvent(new Event('change',{bubbles:true}));
      var b=document.querySelector('#stFwdMax'); if(!b) return {ok:false, lost:true};
      b.value='3'; b.dispatchEvent(new Event('change',{bubbles:true}));
      return {ok:XZ.watchCfg().fwdMin===1 && XZ.watchCfg().fwdMax===3};})()`);
    await sleep(160);
    ok('改回 1~3', !!(fwdBack && fwdBack.ok), JSON.stringify(fwdBack));
    const cardCool = await ev(`(function(){
      var g=document.querySelector('#pcGroups [data-tg="0"]'); if(g) g.click();
      var r=document.querySelector('.ta-row[data-ta="cardSearch"]'); if(!r) return {has:false};
      if(!r.classList.contains('open')) r.querySelector('.ta-k').click();
      var i=document.querySelector('#stCardSearchCoolMin');
      return {has:true, val:i?i.value:'', sum:r.querySelector('.ta-sum')?r.querySelector('.ta-sum').textContent:''};
    })()`);
    await sleep(160);
    ok('回复设置「翻字卡动画」行里有冷却框，出厂 0 且摘要写无冷却',
      cardCool.has && cardCool.val === '0' && cardCool.sum.indexOf('无冷却') >= 0, JSON.stringify(cardCool));

    /* ---------- [5] 冷却到点自刷（面板开着不动） ---------- */
    console.log('\n[5] 冷却到点自刷：倒计时在走、到点按钮长出来');
    await ev(`(function(){XZ.closeSheet();
      XZ.data.settings.drawCoolMin=10;
      var one=XZ.cdDrawOf(XZ.contactId());
      one.wish.cards=['甲','乙'];one.wish.by='me';
      /* 差 2.5 秒到点：不用等 10 分钟，也不靠重开面板。 */
      one.wish.at=Date.now()-(10*60*1000-2500);
      var p=document.querySelector('#cdPanel'); if(p)p.hidden=true;
      document.querySelector('[data-act="cards"]').click();
      return 1;})()`);
    await sleep(180);
    const t0 = await ev(`(function(){var p=document.querySelector('#cdPanel');return {
      acts:p.querySelectorAll('[data-cdact]').length,
      foot:(p.querySelector('.stk-wfoot span')||{}).textContent||''};})()`);
    ok('刚开面板：还在冷却、没有模式钮', t0.acts === 0 && t0.foot.indexOf('后能再抽') >= 0, JSON.stringify(t0));
    await sleep(1300);
    const t1 = await ev(`(function(){var s=document.querySelector('#cdPanel .stk-wfoot span');
      return {foot:s?s.textContent:''};})()`);
    ok('倒计时会自己往下走（1 秒后数字变了）', t1.foot && t1.foot !== t0.foot, JSON.stringify({ t0: t0.foot, t1: t1.foot }));
    await sleep(2600);
    const t2 = await ev(`(function(){var p=document.querySelector('#cdPanel');return {
      acts:p.querySelectorAll('[data-cdact]').length,
      foot:(p.querySelector('.stk-wfoot span')||{}).textContent||''};})()`);
    ok('到点自己长出两枚模式钮（没重开面板）', t2.acts === 2 && t2.foot.indexOf('后能再抽') < 0, JSON.stringify(t2));

    ok('全程零运行时异常', errors.length === 0, errors.join(' | '));
    console.log('\n=== 结果 ===');
    console.log('PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具自身报错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }
})();
