/* ===========================================================
   _smoke_toy_cards.cjs — 小玩意字卡库 · 五种玩具抽字卡 · 纸飞机纸条（2026-12-16）
   用户：「撒爱心 / 纸飞机 / 吹泡泡 / 放烟花 / 揉精神体没有多种文案，
         也没有放在字卡库里显示系统预设字卡和可以用户自行上传的字卡；
         纸飞机要真的有纸条，显示抽字卡一样的显示纸上的字卡；
         频率都过高了」。
   守：
     ① 静态：SEED_TOY 五册、core 有 toy 库 API 与默认桶、五个模块都走 XZ.toyPick、
        出厂频率/概率下调（60/90 分、小动画概率再降至 4/3/35% 等）、app 有「小玩意」页签与上传、
        CSS 有纸条与摊开字卡；
     ② 运行期：五册系统预设可抽、多次抽有变化；出厂 API 读数对齐新默认；
        字卡库「小玩意」页签打开、系统预设逐句开关、我的添加加一句、上传文本/JSON；
        五种玩具真按自定义字卡落消息；纸飞机真夹纸条且接住摊开字卡；
     ③ 零异常。
   用法：node tools/_smoke_toy_cards.cjs（自起 8991；可用 XZ_SERVE=dist）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8991;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const SRC_DIR = path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-toycards-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const VW = Number(process.env.XZ_VW) || 430;
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* ---------- 静态 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const readS = (rel) => fs.readFileSync(path.join(SRC_DIR, rel), 'utf8');
  const seed = readS('js/seed.js');
  ok('SEED_TOY 五册＋三册提醒都在', /window\.SEED_TOY\s*=\s*\{/.test(seed) &&
    ['heart', 'paper', 'bubble', 'fire', 'rua', 'move', 'water', 'meal'].every(k => new RegExp('\\b' + k + ':\\s*\\[').test(seed)));
  const core = readS('js/core.js');
  ok('core: toy 库 API 齐', ['XZ.toyPick', 'XZ.toyPool', 'XZ.toyPresetGroups', 'XZ.toyAdd', 'XZ.toyImportText', 'XZ.toyNewGroup']
    .every(k => core.indexOf(k) !== -1));
  ok('core: 默认桶 + load 白名单含 toy/toyPreset', /toy:\s*\{\s*heart:/.test(core) && /toyPreset:\s*\{\s*use:\s*true/.test(core) &&
    /'toy',\s*'toyPreset'/.test(core));
  ok('core: 出厂频率/概率下调（60/90 分、小动画 4/3/35%）＋老档一次性迁移（含本轮接续）',
    /toyFreqBoot/.test(core) && /xz-toy-freq-20261216/.test(core) &&
    /toyFreqBackBoot/.test(core) && /xz-toy-freq-20261218back/.test(core) &&
    /toyPctBoot/.test(core) && /xz-toy-pct-20261225/.test(core) &&
    /bubGapMin:\s*60/.test(core) && /paperGapMin:\s*60/.test(core) &&
    /heartGapMin:\s*60/.test(core) && /heartPct:\s*4/.test(core) &&
    /fireGapMin:\s*90/.test(core) && /firePct:\s*3/.test(core) &&
    /starPct:\s*4/.test(core) && /petalPct:\s*4/.test(core) && /kissPct:\s*3/.test(core) &&
    /ruaGapMin:\s*60/.test(core) && /ruaPct:\s*4/.test(core) && /taBubPct:\s*4/.test(core) &&
    /bubPct:\s*35/.test(core) && /paperPct:\s*35/.test(core) &&
    /fireGapMin:\s*\[240,\s*90\]/.test(core) && /firePct:\s*\[4,\s*10\]/.test(core) &&
    /ruaGapMin:\s*\[240,\s*60\]/.test(core) && /ruaPct:\s*\[5,\s*15\]/.test(core));
  const sp = readS('js/sparks.js');
  const bub = readS('js/bubbles.js');
  const paper = readS('js/paper.js');
  const rua = readS('js/ta-rua.js');
  ok('sparks: 抽 heart/fire 字卡，默认 60/90 分 · 4/3%',
    /sparkWhy\('heart', cid, HEART_WHY\)/.test(sp) && /XZ\.toyPick\(kind, cid\)/.test(sp) && /sparkWhy\(tag === 'fire' \? 'fire'/.test(sp) &&
    /GAP_DEF_H = 60/.test(sp) && /GAP_DEF_F = 90/.test(sp) && /PCT_DEF_H = 4/.test(sp) && /PCT_DEF_F = 3/.test(sp) &&
    /PCT_DEF_S = 4/.test(sp) && /PCT_DEF_P = 4/.test(sp) && /PCT_DEF_K = 3/.test(sp));
  ok('bubbles: 抽 bubble 字卡，默认 60 分 · 4%／出现 35%', /XZ\.toyPick\('bubble'/.test(bub) && /GAP_DEF = 60/.test(bub) && /TA_PCT = 4/.test(bub) && /SHOW_PCT = 35/.test(bub));
  ok('paper: 纸条优先抽主字卡、空池退回小玩意字卡、飞机机身不挂纸条、默认 60 分',
    /XZ\.pick\('main', cid, cid\)/.test(paper) && /XZ\.toyPick\('paper'/.test(paper) &&
    /GAP_DEF = 60/.test(paper) && /el\.innerHTML = PLANE_SVG;/.test(paper) && !/pt-note-hint/.test(paper) &&
    !/pt-note-tx/.test(paper) && /showNoteCard/.test(paper) && /paperNote/.test(paper));
  ok('paper: 飞过来落一条系统消息，纸条原文只存在 paperNote 里',
    /XZ\.push\('system', sys, \{ toy: 'paper', noTa: 1, paperNote: note \|\| '' \}, cid\)/.test(paper) && /折了一张纸条飞过来/.test(paper));
  const vcx = readS('js/view-chuanxun.js');
  ok('view-chuanxun: 系统行认 noTa，纸条原文不被称呼替换',
    /if \(m && m\.noTa\) return t;/.test(vcx));
  ok('ta-rua: 抽 rua 字卡，默认 60 分 · 4%', /XZ\.toyPick\('rua'/.test(rua) && /GAP_DEF = 60/.test(rua) && /PCT_DEF = 4/.test(rua));
  const app = readS('js/app.js');
  ok('app: 小玩意字卡库面板 + 上传 + 搜索 + 四枚用途页签 + 设置页跳转',
    /XZ\.openToyLib = function/.test(app) && /data-u="toy"/.test(app) &&
    (app.match(/data-u="toy"/g) || []).length >= 3 && /上传字卡 \(\.txt \/ \.json\)/.test(app) &&
    /openCardLib\('toy'|tab === 'toy'/.test(app) && /toySearchBtn/.test(app) && /function toyLibRow/.test(app) &&
    /stHeartLib/.test(app) && /stRuaLib/.test(app));
  const vc = readS('js/view-cards.js');
  ok('字卡库页顶也挂「小玩意」页签', /data-u="toy"/.test(vc) && /openCardLib\('toy'/.test(vc));
  const css = readS('css/muse-views.css');
  ok('CSS: 摊开字卡、上传行都在（飞机不再挂纸条/提示字）', !/\.pt-amb \.pt-note\{/.test(css) && !/\.pt-note-hint\{/.test(css) && /\.pt-note-card\{/.test(css) && /\.toy-up\{/.test(css));
})();

(async () => {
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const reopen = async () => {
      const tk = 'tr' + Date.now();
      await send('Page.navigate', { url: BASE + '?_t=' + tk + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tk)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
        if (ready) { await sleep(380); break; }
        await sleep(150);
      }
      await ev(`(function(){ try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide();}catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); try{XZ.closeSheet();}catch(e){} })()`);
      await sleep(260);
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'tc' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(300);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); })()`);
    await sleep(250);

    console.log('\n[1] 出厂读数与新频率默认');
    const defaults = await ev(`(function(){
      var cid=XZ.contactId();
      return {
        kinds:XZ.TOY_KINDS.join(','), names:JSON.stringify(XZ.TOY_NAMES),
        pools:XZ.TOY_KINDS.map(function(k){ return XZ.toyPool(k,cid).length; }),
        bubGap:XZ.Bubbles.gapMin(cid), bubPct:XZ.Bubbles.taPct(cid),
        paperGap:XZ.PaperToy.gapMin(cid),
        bubShow:XZ.Bubbles.showPct(cid), paperShow:XZ.PaperToy.showPct(cid),
        heartGap:XZ.Sparks.heartGap(cid), heartPct:XZ.Sparks.heartPct(cid),
        fireGap:XZ.Sparks.fireGap(cid), firePct:XZ.Sparks.firePct(cid),
        ruaGap:XZ.TaRua.gapMin(cid), ruaPct:XZ.TaRua.pct(cid)
      };
    })()`);
    ok('八种玩法＋精神体＋互动回复三册＋健康提醒六册齐全', defaults.kinds === 'heart,paper,bubble,fire,rua,star,petal,kiss,spirit,rp,gift,takeout,move,water,meal,eyes,stretch,breath', defaults.kinds);
    ok('每册系统预设都有可抽的句子（≥8 句）', defaults.pools.every(n => n >= 8), JSON.stringify(defaults.pools));
    ok('出厂频率/概率已下调',
      defaults.bubGap === 60 && defaults.bubPct === 4 && defaults.bubShow === 35 &&
      defaults.paperGap === 60 && defaults.paperShow === 35 &&
      defaults.heartGap === 60 && defaults.heartPct === 4 &&
      defaults.fireGap === 90 && defaults.firePct === 3 &&
      defaults.ruaGap === 60 && defaults.ruaPct === 4,
      JSON.stringify(defaults));

    console.log('\n[2] 抽卡：多次抽有变化');
    console.log('\n[1b] 老档小动画概率迁移：15/10/100 一次落到 4/3/35');
    await ev(`(function(){
      var s=XZ.data.settings, cid=XZ.contactId();
      localStorage.removeItem('xz-toy-pct-20261225');
      s.taBubPct=10; s.bubPct=100; s.paperPct=100; s.heartPct=15; s.firePct=10;
      s.starPct=15; s.petalPct=15; s.kissPct=10; s.ruaPct=15;
      var b=XZ.behaviorOf(cid);
      b.taBubPct=10; b.bubPct=100; b.paperPct=100; b.heartPct=15; b.firePct=10;
      b.starPct=15; b.petalPct=15; b.kissPct=10; b.ruaPct=15;
      XZ.save(); if(XZ.flush) XZ.flush(); return 1;
    })()`);
    await reopen();
    const mig = await ev(`(function(){
      var s=XZ.data.settings, cid=XZ.contactId(), b=XZ.behaviorOf(cid);
      var keys=['taBubPct','bubPct','paperPct','heartPct','firePct','starPct','petalPct','kissPct','ruaPct'];
      var root=keys.map(function(k){return s[k];}), by=keys.map(function(k){return b[k];});
      var api=[XZ.Bubbles.taPct(cid),XZ.Bubbles.showPct(cid),XZ.PaperToy.showPct(cid),
        XZ.Sparks.heartPct(cid),XZ.Sparks.firePct(cid),XZ.Sparks.starPct(cid),
        XZ.Sparks.petalPct(cid),XZ.Sparks.kissPct(cid),XZ.TaRua.pct(cid)];
      return {root:root.join(','), by:by.join(','), api:api.join(',')};
    })()`);
    ok('老档九格一次性迁到新默认（settings 与 byCid 同迁、API 同读）',
      mig.root === '4,35,35,4,3,4,4,3,4' && mig.by === '4,35,35,4,3,4,4,3,4' && mig.api === '4,35,35,4,3,4,4,3,4', JSON.stringify(mig));
    await ev(`(function(){ var b=XZ.behaviorOf(XZ.contactId()); b.heartPct=15; XZ.save(); if(XZ.flush) XZ.flush(); return 1; })()`);
    await reopen();
    const mig2 = await ev(`(function(){ var cid=XZ.contactId(); return {api:XZ.Sparks.heartPct(cid), root:XZ.data.settings.heartPct, by:XZ.behaviorOf(cid).heartPct}; })()`);
    ok('迁过一次后手填 15 不再被改回（反向）', mig2.api === 15 && mig2.root === 4 && mig2.by === 15, JSON.stringify(mig2));
    await ev(`(function(){ var b=XZ.behaviorOf(XZ.contactId()); b.heartPct=4; XZ.save(); return 1; })()`);
    await sleep(180);

    const variety = await ev(`(function(){
      var cid=XZ.contactId(); var out={};
      XZ.TOY_KINDS.forEach(function(k){
        var seen={}, n=0;
        for(var i=0;i<12;i++){ var s=XZ.toyPick(k,cid); if(s && !seen[s]){seen[s]=1;n++;} }
        out[k]=n;
      });
      return out;
    })()`);
    ok('五册抽卡都不是死文案（12 抽至少见 2 句）', Object.keys(variety).every(k => variety[k] >= 2), JSON.stringify(variety));

    console.log('\n[3] 字卡库「小玩意」页签：系统预设 / 我的添加 / 上传');
    await ev(`XZ.openToyLib('heart')`);
    await sleep(420);
    const ui0 = await ev(`(function(){
      var tab=document.querySelector('#libUse [data-u="toy"]');
      var kinds=[].map.call(document.querySelectorAll('#toyKinds [data-tk]'), function(b){ return b.getAttribute('data-tk')+':'+b.querySelector('.dlc-kind-t').textContent; });
      var srcs=[].map.call(document.querySelectorAll('#toySrc [data-s]'), function(b){ return b.textContent.replace(/\\s+/g,' ').trim(); });
      return {tabOn:!!(tab&&tab.classList.contains('on')), tabs:document.querySelectorAll('#libUse [data-u]').length,
        kinds:kinds, srcs:srcs, rows:document.querySelectorAll('#toyList .dlc-prow').length,
        lead:!!document.querySelector('.dlc-leadbox')};
    })()`);
    ok('顶部四枚用途页签且小玩意选中', ui0.tabOn === true && ui0.tabs === 4, JSON.stringify(ui0));
    ok('十八册玩法页签齐全（八种玩法＋精神体一册＋互动回复三册＋提醒六册）', ui0.kinds.length === 18 && ui0.kinds.join('|').indexOf('heart:撒爱心') >= 0 &&
      ui0.kinds.join('|').indexOf('paper:纸飞机') >= 0 && ui0.kinds.join('|').indexOf('bubble:吹泡泡') >= 0 &&
      ui0.kinds.join('|').indexOf('fire:放烟花') >= 0 && ui0.kinds.join('|').indexOf('rua:揉精神体') >= 0 &&
      ui0.kinds.join('|').indexOf('star:撒星星') >= 0 && ui0.kinds.join('|').indexOf('petal:飘花瓣') >= 0 && ui0.kinds.join('|').indexOf('kiss:飞吻') >= 0 && ui0.kinds.join('|').indexOf('spirit:精神体') >= 0 &&
      ui0.kinds.join('|').indexOf('rp:红包') >= 0 && ui0.kinds.join('|').indexOf('gift:礼物') >= 0 &&
      ui0.kinds.join('|').indexOf('takeout:外卖') >= 0 &&
      ui0.kinds.join('|').indexOf('move:起来活动') >= 0 && ui0.kinds.join('|').indexOf('water:喝水') >= 0 &&
      ui0.kinds.join('|').indexOf('meal:吃饭') >= 0 && ui0.kinds.join('|').indexOf('eyes:护眼') >= 0 && ui0.kinds.join('|').indexOf('stretch:伸展肩颈') >= 0 && ui0.kinds.join('|').indexOf('breath:深呼吸') >= 0, JSON.stringify(ui0.kinds));
    ok('来源两枚：系统预设 / 我的添加；默认摊开系统预设句', ui0.srcs.length === 2 && /系统预设/.test(ui0.srcs[0]) && /我的添加/.test(ui0.srcs[1]) &&
      /\d+$/.test(ui0.srcs[0]) && /\d+$/.test(ui0.srcs[1]) && ui0.rows >= 8, JSON.stringify(ui0));

    /* 点关第一句：池子少一句、落 off；再点开回来。 */
    const toggle = await ev(`(function(){
      var cid=XZ.contactId();
      var b=document.querySelector('#toyList .dlc-prow');
      var card=b ? b.getAttribute('data-card') : '';
      var n0=XZ.toyPool('heart',cid).length;
      if(b) b.click();
      var p1=XZ.toyPreset(); var off1=(p1.off||{})['toy-h-warm']||[];
      var n1=XZ.toyPool('heart',cid).length;
      var b2=document.querySelector('#toyList .dlc-prow[data-card="'+CSS.escape(card)+'"]');
      if(b2) b2.click();
      var n2=XZ.toyPool('heart',cid).length;
      return {card:card, n0:n0, n1:n1, n2:n2, off:off1.indexOf(card)>=0};
    })()`);
    ok('系统预设逐句可关（池子少一句，再点回来）', toggle.n1 === toggle.n0 - 1 && toggle.n2 === toggle.n0 && toggle.off, JSON.stringify(toggle));

    const kindSw = await ev(`(function(){
      var cid=XZ.contactId();
      var b=document.querySelector('#toyKindOn');
      if(!b) return {none:true};
      var before=XZ.toyPresetKindOn('heart'), p0=XZ.toyPool('heart',cid).length;
      b.click();
      var off=!XZ.toyPresetKindOn('heart'), p1=XZ.toyPool('heart',cid).length;
      var b2=document.querySelector('#toyKindOn');
      var warn=document.querySelector('#toyWarn');
      var warnTxt=warn && !warn.hidden ? warn.textContent : '';
      if(b2) b2.click();
      var back=XZ.toyPresetKindOn('heart'), p2=XZ.toyPool('heart',cid).length;
      return {before:before,p0:p0,off:off,p1:p1,warnTxt:warnTxt,back:back,p2:p2};
    })()`);
    ok('字卡库「本册」开关：关掉后这一册抽不到、提示写明不会自己发，再点恢复',
      !kindSw.none && kindSw.before === true && kindSw.p0 > 0 && kindSw.off === true && kindSw.p1 === 0 &&
      /这一册已关闭/.test(kindSw.warnTxt || '') && kindSw.back === true && kindSw.p2 > 0, JSON.stringify(kindSw));

    /* 切「我的添加」：直接添一句，再测上传 .txt / .json 解析。 */
    await ev(`document.querySelector('#toySrc [data-s="mine"]').click()`);
    await sleep(320);
    const mine0 = await ev(`(function(){
      var ta=document.querySelector('#toyNew'), add=document.querySelector('#toyAdd');
      var up=document.querySelector('#toyUpFile'), btn=document.querySelector('#toyUpBtn');
      if(!ta||!add) return {none:true};
      ta.value='【我的爱心测试】想到你就笑了。';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      add.click();
      var gs=XZ.toyGroups('heart');
      var hit=false;
      gs.forEach(function(g){ if(g.cards.indexOf('【我的爱心测试】想到你就笑了。')>=0) hit=true; });
      return {none:false, hit:hit, pool:XZ.toyPool('heart',XZ.contactId()).indexOf('【我的爱心测试】想到你就笑了。')>=0,
        up:!!up, accept:up?up.accept:'', hasBtn:!!btn};
    })()`);
    ok('我的添加：输入框 + 添加钮真把字卡落进库', !mine0.none && mine0.hit === true && mine0.pool === true, JSON.stringify(mine0));
    ok('上传钮与文件框在（.txt / .json）', mine0.up === true && /\.txt/.test(mine0.accept) && /\.json/.test(mine0.accept) && mine0.hasBtn === true, JSON.stringify(mine0));
    const imp = await ev(`(function(){
      var cid=XZ.contactId();
      var a=XZ.toyImportText('heart','上传甲句\\n上传乙句');
      var b=XZ.toyImportText('heart','{"cards":["上传丙句","上传甲句"]}');
      var c=XZ.toyImportText('heart','{"groups":[{"cards":["上传丁句"]}]}');
      var p=XZ.toyPool('heart',cid);
      return {a:a,b:b,c:c,has:['上传甲句','上传乙句','上传丙句','上传丁句'].every(function(s){return p.indexOf(s)>=0;})};
    })()`);
    ok('上传解析：纯文本 / JSON cards / JSON groups 都能入池（重复句跳过）',
      imp.a === 2 && imp.b === 1 && imp.c === 1 && imp.has === true, JSON.stringify(imp));
    /* 公用 / 专属两本书互不串：在专属里新建组并上传一份字卡，切回公用时
       分组列表与正文都不该出现专属的那组；再切回专属照旧看得到。 */
    await ev(`document.querySelector('#toyBooksRow [data-b="own"]').click()`);
    await sleep(300);
    const upOwn = await ev(`(function(){
      var inp=document.querySelector('#toyUpFile');
      if(!inp) return {none:true};
      var dt=new DataTransfer();
      dt.items.add(new File(['专属上传甲\\n专属上传乙'],'own.txt',{type:'text/plain'}));
      inp.files=dt.files;
      inp.dispatchEvent(new Event('change',{bubbles:true}));
      return {none:false};
    })()`);
    await sleep(450);
    const ownNow = await ev(`(function(){
      var gs=XZ.toyGroups('heart'), own=null, pub=null;
      gs.forEach(function(g){ if(g.scope==='own'&&g.contactId===XZ.contactId()) own=g; if(g.scope!=='own') pub=g; });
      var chips=[].map.call(document.querySelectorAll('#toyGroups [data-g]'), function(b){ return b.getAttribute('data-g'); });
      return {ownId:own?own.id:'', ownN:own?own.cards.length:0, hasOwn:!!(own&&own.cards.indexOf('专属上传甲')>=0&&own.cards.indexOf('专属上传乙')>=0),
        pubId:pub?pub.id:'', chips:chips, pane:document.querySelector('#toyPane').textContent,
        bookOn:(document.querySelector('#toyBooksRow [data-b="own"]')||{}).className||''};
    })()`);
    ok('专属里上传字卡：新建专属组并落进这一组的卡', !upOwn.none && ownNow.ownN === 2 && ownNow.hasOwn === true, JSON.stringify(ownNow));
    ok('专属书只列专属组（公用组不混进来）', ownNow.chips.length === 1 && ownNow.chips[0] === ownNow.ownId && ownNow.chips.indexOf(ownNow.pubId) < 0, JSON.stringify(ownNow));
    ok('专属书正文只有专属上传的句子', ownNow.pane.indexOf('专属上传甲') >= 0 && ownNow.pane.indexOf('【我的爱心测试】') < 0, ownNow.pane.slice(0,120));
    await ev(`document.querySelector('#toyBooksRow [data-b="pub"]').click()`);
    await sleep(300);
    const pubNow = await ev(`(function(){
      var chips=[].map.call(document.querySelectorAll('#toyGroups [data-g]'), function(b){ return b.getAttribute('data-g'); });
      var pane=document.querySelector('#toyPane').textContent;
      return {chips:chips, pane:pane};
    })()`);
    ok('切回公用书：只剩公用组，专属上传的那组不串过来', pubNow.chips.length === 1 && pubNow.chips.indexOf(ownNow.ownId) < 0 && pubNow.pane.indexOf('专属上传甲') < 0, JSON.stringify(pubNow));
    await ev(`document.querySelector('#toyBooksRow [data-b="own"]').click()`);
    await sleep(250);
    const ownBack = await ev(`(function(){
      var chips=[].map.call(document.querySelectorAll('#toyGroups [data-g]'), function(b){ return b.getAttribute('data-g'); });
      return {chips:chips, pane:document.querySelector('#toyPane').textContent};
    })()`);
    ok('再切回专属书：专属上传的句子还在', ownBack.chips.length === 1 && ownBack.pane.indexOf('专属上传甲') >= 0, JSON.stringify({chips:ownBack.chips, pane:ownBack.pane.slice(0,80)}));
    await ev(`XZ.closeSheet && XZ.closeSheet()`); await sleep(280);

    console.log('\n[4] 五种玩具抽自定义字卡 + 纸飞机纸条');
    /* 每种：关预设、清自添、只留一张带标记的卡，确认玩具真的用它。 */
    /* 搜这一册：点放大镜、输入关键词、结果行可点回分组。 */
    await ev(`XZ.openToyLib('heart')`); await sleep(360);
    await ev(`document.querySelector('#toySearchBtn').click()`);
    await sleep(200);
    const sr0 = await ev(`(function(){
      var row=document.querySelector('#toySearchRow'), inp=document.querySelector('#toySearch');
      if(!row||!inp) return {none:true};
      inp.value='心里忽然一暖'; inp.dispatchEvent(new Event('input',{bubbles:true}));
      return {none:false, rowOn:!row.hidden, n:document.querySelectorAll('#toyResults .dlc-rrow').length,
        hit:(document.querySelector('#toyResults .dlc-rtx')||{}).textContent||''};
    })()`);
    ok('小玩意字卡库可搜索（结果行显示命中句）', !sr0.none && sr0.rowOn === true && sr0.n >= 1 && sr0.hit.indexOf('心里忽然一暖') >= 0, JSON.stringify(sr0));
    const sr1 = await ev(`(function(){
      var r=document.querySelector('#toyResults .dlc-rrow'); if(r) r.click();
      return {pane:!document.querySelector('#toyPane').hidden,
        rows:document.querySelectorAll('#toyList .dlc-prow').length,
        found:!!document.querySelector('#toyList .dlc-prow[data-card="心里忽然一暖，朝你这边撒了一把小爱心。"]')};
    })()`);
    ok('点搜索结果回到所在分组', sr1.pane === true && sr1.rows >= 8 && sr1.found === true, JSON.stringify(sr1));
    await ev(`XZ.closeSheet && XZ.closeSheet()`); await sleep(280);

    console.log('\n[3b] 回复设置里五个小玩意行可直接跳字卡库');
    const jump = await ev(`(function(){
      XZ.openTaPanel();
      return !!document.querySelector('#pcGroups [data-tg="3"]');
    })()`);
    await ev(`(function(){ var b=document.querySelector('#pcGroups [data-tg="3"]'); if(b) b.click(); })()`);
    await sleep(250);
    const jump0 = await ev(`(function(){
      var ids=['stBubLib','stPaperLib','stHeartLib','stFireLib','stRuaLib'];
      var row=document.querySelector('.ta-row[data-ta="heartTa"]'); if(row){ var k=row.querySelector('.ta-k'); if(k) k.click(); }
      var el=document.querySelector('#stHeartLib');
      return {ids:ids.every(function(id){return !!document.getElementById(id);}),
        txt:el?el.closest('.row').textContent:''};
    })()`);
    ok('五行都有「文案字卡 / 去改文案」入口', jump === true && jump0.ids === true && /系统预设/.test(jump0.txt), JSON.stringify(jump0));
    await ev(`document.querySelector('#stHeartLib').click()`);
    await sleep(420);
    const jump1 = await ev(`(function(){
      return {toyOn:!!document.querySelector('#libUse [data-u="toy"].on'),
        kindOn:!!document.querySelector('#toyKinds [data-tk="heart"].on'),
        pane:!!document.querySelector('#toyPane')};
    })()`);
    ok('点「去改文案」直接打开小玩意 · 撒爱心', jump1.toyOn === true && jump1.kindOn === true && jump1.pane === true, JSON.stringify(jump1));
    await ev(`XZ.closeSheet && XZ.closeSheet()`); await sleep(280);

    const takeAll = await ev(`(function(){
      var cid=XZ.contactId(); var out={};
      var snapToy=JSON.stringify(XZ.data.toy), snapP=JSON.stringify(XZ.data.toyPreset), snapG=XZ.data.groups;
      function isolate(kind, text){
        XZ.data.toy=XZ.data.toy||{}; XZ.data.toy[kind]=[{id:'t-'+kind, name:'测试', cards:[text], scope:'public'}];
        XZ.toyPresetSet(false);
        XZ.save();
      }
      function lastMsg(){ var ms=XZ.chat(cid).msgs; return String(ms[ms.length-1] && ms[ms.length-1].text || ''); }
      function lastNote(){ var ms=XZ.chat(cid).msgs; return String(ms[ms.length-1] && ms[ms.length-1].paperNote || ''); }
      function clearPlanes(){ try { document.querySelectorAll('.pt-amb,.pt-note-card,.paper-peek').forEach(function(n){ if(n.parentNode) n.parentNode.removeChild(n); }); } catch(e){} }
      try {
        isolate('heart','【HEART-CARD】心里一暖，撒了一把小爱心。');
        XZ.Sparks.hearts(cid,true); out.heart=lastMsg().indexOf('【HEART-CARD】')>=0;
        isolate('fire','【FIRE-CARD】心情正好，放了一发小烟花。');
        XZ.Sparks.firework(cid,true); out.fire=lastMsg().indexOf('【FIRE-CARD】')>=0;
        isolate('bubble','【BUBBLE-CARD】幸福到冒泡泡，吹了一串泡泡给你。');
        XZ.Bubbles.taBlow(cid,true); out.bubble=lastMsg().indexOf('【BUBBLE-CARD】')>=0;
        isolate('rua','【RUA-CARD】看见{p}，揉了揉它的头，它呼噜了一声。');
        XZ.TaRua.rub(cid,true); out.rua=lastMsg().indexOf('【RUA-CARD】')>=0 && lastMsg().indexOf('{p}')<0;
        isolate('paper','【PAPER-CARD】纸条上写着今天也要好好吃饭。');
        /* 主字卡池有卡：纸条优先抽主字卡，不再只吃小玩意预设。 */
        XZ.data.groups=[{id:'g-test-main-paper', name:'测试主字卡', category:'主字卡', scope:'public',
          cards:['【MAIN-CARD】今天也要好好吃饭。'], offCards:[], off:false}];
        XZ.PaperToy.ambientPlane();
        var planeEl=document.querySelector('.pt-amb');
        var planeTxt=planeEl ? planeEl.textContent : '';
        out.paperNote=lastNote();
        out.paperSys=lastMsg();
        out.paperPlaneLeak=planeTxt.indexOf(out.paperNote)>=0;
        out.paperPlaneTxt=planeTxt;
        out.paperSysLeak=out.paperSys.indexOf(out.paperNote)>=0;
        var plane=document.querySelector('.pt-amb');
        if(plane) plane.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));
        var card=document.querySelector('.pt-note-card-tx');
        out.paperCard=card ? card.textContent : '';
        clearPlanes();
        /* 主字卡池空：退回纸飞机小玩意册。 */
        XZ.data.groups=[];
        XZ.PaperToy.ambientPlane();
        var plane2El=document.querySelector('.pt-amb');
        var plane2Txt=plane2El ? plane2El.textContent : '';
        out.paperNoteFallback=lastNote();
        out.paperSysFallback=lastMsg();
        out.paperFallbackLeak=plane2Txt.indexOf(out.paperNoteFallback)>=0 || out.paperSysFallback.indexOf(out.paperNoteFallback)>=0;
        out.paperPlaneTxt2=plane2Txt;
        var plane2=document.querySelector('.pt-amb');
        if(plane2) plane2.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));
        var card2=document.querySelector('.pt-note-card-tx');
        out.paperCardFallback=card2 ? card2.textContent : '';
        XZ.data.groups=snapG;
      } finally {
        XZ.data.toy=JSON.parse(snapToy); XZ.data.toyPreset=JSON.parse(snapP); XZ.data.groups=snapG; XZ.save();
        clearPlanes();
      }
      return out;
    })()`);
    ok('TA 撒爱心：聊天行用字卡库抽到的句子', takeAll.heart === true, JSON.stringify(takeAll));
    ok('TA 放烟花：聊天行用字卡库抽到的句子', takeAll.fire === true, JSON.stringify(takeAll));
    ok('TA 吹泡泡：聊天行用字卡库抽到的句子', takeAll.bubble === true, JSON.stringify(takeAll));
    ok('TA 揉精神体：聊天行用字卡库抽到的句子，{p} 换成称呼', takeAll.rua === true, JSON.stringify(takeAll));
    ok('纸飞机纸条优先抽主字卡', takeAll.paperNote === '【MAIN-CARD】今天也要好好吃饭。', JSON.stringify({n:takeAll.paperNote,s:takeAll.paperSys}));
    ok('接住后纸条摊开成同一张主字卡', takeAll.paperCard === takeAll.paperNote, takeAll.paperCard);
    ok('飞过来只落系统行与纸内原文，飞机只是一架飞机（无字无纸条）、系统行不直接露纸条内容',
      /折了一张纸条飞过来/.test(takeAll.paperSys) && takeAll.paperSys.indexOf(takeAll.paperNote) < 0 &&
      takeAll.paperPlaneLeak === false && takeAll.paperPlaneTxt === '' && takeAll.paperPlaneTxt2 === '' &&
      takeAll.paperSysLeak === false &&
      takeAll.paperFallbackLeak === false, JSON.stringify({s:takeAll.paperSys,pl:takeAll.paperPlaneLeak,pt:takeAll.paperPlaneTxt,pt2:takeAll.paperPlaneTxt2,sl:takeAll.paperSysLeak,fl:takeAll.paperFallbackLeak}));
    ok('主字卡池空时退回纸飞机小玩意册', takeAll.paperNoteFallback === '【PAPER-CARD】纸条上写着今天也要好好吃饭。' && takeAll.paperCardFallback === takeAll.paperNoteFallback, JSON.stringify({n:takeAll.paperNoteFallback,s:takeAll.paperSysFallback}));

    console.log('\n[4b] 整册关掉后：小玩意自动触发也停');
    const offKind = await ev(`(function(){
      var cid=XZ.contactId();
      var snap=JSON.stringify(XZ.data.toyPreset);
      var out={};
      try {
        XZ.toyPresetKindSet('heart', false);
        out.pool=XZ.toyPool('heart',cid).length;
        out.heart=XZ.Sparks.hearts(cid);
        XZ.toyPresetKindSet('fire', false); out.fire=XZ.Sparks.firework(cid);
        XZ.toyPresetKindSet('bubble', false); out.bubble=XZ.Bubbles.taBlow(cid);
        XZ.toyPresetKindSet('rua', false); out.rua=XZ.TaRua.rub(cid);
        XZ.toyPresetKindSet('paper', false); out.paper=XZ.PaperToy.ambientPlane();
        XZ.toyPresetKindSet('move', false); out.movePool=XZ.toyPool('move',cid).length;
        out.kindOff=XZ.toyPresetKindOn('heart');
        ['heart','fire','bubble','rua','paper','move'].forEach(function(k){ XZ.toyPresetKindSet(k,true); });
        out.backPool=XZ.toyPool('heart',cid).length;
      } finally { XZ.data.toyPreset=JSON.parse(snap); XZ.save(); }
      return out;
    })()`);
    ok('整册关掉后：这一册抽不到、小玩意自动触发也停（打开恢复）',
      offKind.pool === 0 && offKind.kindOff === false && offKind.heart === false && offKind.fire === false &&
      offKind.bubble === false && offKind.rua === false && offKind.paper === false && offKind.movePool === 0 &&
      offKind.backPool > 0, JSON.stringify(offKind));

    console.log('\n[5] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('控制台无异常', realErr.length === 0, realErr.join(' | ').slice(0, 300));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
