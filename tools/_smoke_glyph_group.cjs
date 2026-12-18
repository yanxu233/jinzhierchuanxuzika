/* ===========================================================
   _smoke_glyph_group.cjs — 群聊字符池分流（2026-12-11，带反向对照）
   跑法：node tools/_smoke_glyph_group.cjs（自起 8794 server）

   用户口径：「群聊没有设计字符，单聊和群聊的字符应该不一样」。
   单聊＝XZ.GLYPHS 十册 114 枚情侣向；群聊＝XZ.GROUP_GLYPHS 单册 16 枚
   「好运」向（锦鲤/头彩/上上签/红包/喜事…）——用户 2026-12-11 晚口径只留好运。
   两池词零重复、BY 全局查 id 不串池、抽取按 cid 选池、账本按 cid 各一本。

   量这些：
   1. 静态源码：两池定义、抽取/统计/册名查找都按 cid 选池。
   2. 群池出厂：单册、16 枚、词/中文名全池唯一、零 emoji 之外图案、寓意不空；
      档位 3 稀有＋2 闪光＋11 普通。
   3. 两池零交叉：群池 16 词与单聊 114 词、GLYPH_ALIAS 136 键全不重复；
      glyphOf 全局查 id 两池都认。
   4. 选池：glyphBooksOf(群 cid)＝群池、不带 cid/单聊 cid＝情侣池；
      glyphPoolSize 分池 114/16。
   5. 纯随机分布：群池抽取档位 ≈ 85/13/2（4000 次）。
   6. 我真抽：群 cid 抽只落群池字符、单聊 cid 抽只落情侣池字符，两本账隔离；
      落卡 m.glyph 的 id 与那本池对得上；重复判定按本册。
   7. TA 钟：群 cid 到点抽落群池字符；单聊照旧。
   8. 页面：群聊 #/glyph 标题「群聊字符」、册名是「好运」、字格只出群池、16 枚；
      单聊 #/glyph 零变化（114 枚、标题「抽字符」）。
   9. 白名单：刷新后两本账都在。
   10. 反向对照：
       a) 把群池一词注进单聊主池 → 「两池零交叉」断言必须翻红；
       b) 把群 cid 硬塞进单聊池判（伪造 isGroup 恒 false）→ 选池断言翻红；
       c) 把群账从存档剥掉再刷新 → 「刷新还在」断言必须翻红。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8794;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-glyphgrp-' + Date.now());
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
    '--no-proxy-server', '--disable-extensions',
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
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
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
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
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

    /* ---------- 0. 静态源码口径 ---------- */
    const glyphSrc = fs.readFileSync(path.join(ROOT, 'js/glyph.js'), 'utf8');
    const viewSrc = fs.readFileSync(path.join(ROOT, 'js/view-glyph.js'), 'utf8');
    ok('静态：glyph.js 定义 XZ.GROUP_GLYPHS 群聊池',
      /XZ\.GROUP_GLYPHS\s*=\s*\[/.test(glyphSrc));
    ok('静态：抽取按 cid 选池（glyphPick(c)），两处抽取口都传了',
      /XZ\.glyphPick\s*=\s*function\s*\(\s*cid/.test(glyphSrc) &&
      (glyphSrc.match(/XZ\.glyphPick\(c\)/g) || []).length >= 2);
    ok('静态：glyphBooksOf 按 isGroup 分池、两池 FLAT 分开存',
      /XZ\.glyphBooksOf\s*=/.test(glyphSrc) && /var\s+GFLAT/.test(glyphSrc) &&
      /XZ\.isGroup/.test(glyphSrc));
    ok('静态：集邮册 paintBook 按当前 cid 选池，标题/TA 行分群聊说法',
      /XZ\.glyphBooksOf\(\)\.map/.test(viewSrc) && /群聊字符/.test(viewSrc) && /群聊字池/.test(viewSrc));

    await nav('#/home', '.view.cx');
    /* 摘掉开屏公告层（延迟出现，会盖命中测试；本量具多用 DOM 读，保险起见清掉） */
    await ev(`document.querySelectorAll('.confirm,.night-ask').forEach(function(e){e.remove()}); 1`);

    /* ---------- 1. 群池出厂形状 ---------- */
    const shape = await ev(`(function(){
      var B = XZ.GROUP_GLYPHS;
      var words=[], zhs=[], tiers={norm:0,rare:0,flash:0}, noIc=[], emptyLore=[], svg=0;
      B.forEach(function(c){(c.list||[]).forEach(function(g){
        words.push(g.w); zhs.push(g.zh); tiers[g.tier||'norm']++;
        if(!g.ic) noIc.push(g.w);
        if(!g.lore || g.lore.length<6) emptyLore.push(g.w);
      });});
      function dup(a){var s={},d=[];a.forEach(function(x){if(s[x])d.push(x);s[x]=1;});return d;}
      return {chapters:B.length,total:words.length,dupW:dup(words),dupZh:dup(zhs),
        tiers:tiers,noIc:noIc,emptyLore:emptyLore,
        size:XZ.glyphPoolSize('__grp__'),
        names:B.map(function(c){return c.name;})};
    })()`);
    ok('群池单册 16 枚：词与中文名全池唯一、寓意不空、emoji 图案齐',
      shape.chapters === 1 && shape.total === 16 && shape.dupW.length === 0 &&
      shape.dupZh.length === 0 && shape.noIc.length === 0 && shape.emptyLore.length === 0,
      JSON.stringify({ ch: shape.chapters, total: shape.total, dupW: shape.dupW, dupZh: shape.dupZh, noIc: shape.noIc, emptyLore: shape.emptyLore }));
    ok('群池档位 11 普通 + 3 稀有 + 2 闪光',
      shape.tiers.norm === 11 && shape.tiers.rare === 3 && shape.tiers.flash === 2,
      JSON.stringify(shape.tiers));
    ok('群池册名就一册「好运」',
      shape.names.join('/') === '好运',
      shape.names.join('/'));

    /* ---------- 2. 两池零交叉（静态源码层面先扫词，再运行时查） ---------- */
    const cross = await ev(`(function(){
      function words(book){var w=[];book.forEach(function(c){(c.list||[]).forEach(function(g){w.push(g.w);});});return w;}
      var solo=words(XZ.GLYPHS), grp=words(XZ.GROUP_GLYPHS);
      var soloSet={};solo.forEach(function(w){soloSet[w]=1;});
      var aliasKeys=Object.keys(XZ.GLYPH_ALIAS||{}), aliasSet={};aliasKeys.forEach(function(w){aliasSet[w]=1;});
      var hitSolo=grp.filter(function(w){return soloSet[w];});
      var hitAlias=grp.filter(function(w){return aliasSet[w];});
      /* glyphOf 全局查 id：两池各取一枚都认得，且对象来自正确的池 */
      var a=XZ.glyphOf(solo[0]), b=XZ.glyphOf(grp[0]);
      return {hitSolo:hitSolo,hitAlias:hitAlias,
        soloOk:!!a && a.w===solo[0], grpOk:!!b && b.w===grp[0]};
    })()`);
    ok('群池 16 词与单聊 114 词、别名 136 键零重复',
      cross.hitSolo.length === 0 && cross.hitAlias.length === 0,
      JSON.stringify({ hitSolo: cross.hitSolo, hitAlias: cross.hitAlias }));
    ok('glyphOf 全局查 id：两池字符都认得、开不出天窗',
      cross.soloOk === true && cross.grpOk === true);

    /* ---------- 3. 造群并切进去 ---------- */
    const gid = await ev(`(function(){
      var who = XZ.contacts().filter(function(x){return x && x.kind!=='group';})[0];
      var m = who ? [{id:who.id,name:who.name}] : [{id:'ghost',name:'幽灵成员'}];
      var made = XZ.addContact({ name:'字池群', kind:'group', members:m });
      XZ.switchContact(made.id);
      return made.id;
    })()`);
    const isG = await ev(`XZ.isGroup(${JSON.stringify(gid)})`);
    ok('造群成功，当前即群聊', isG === true, 'gid=' + gid);

    /* ---------- 4. 选池分叉 ---------- */
    const pick = await ev(`(function(){
      var gid=${JSON.stringify(gid)};
      var soloId=null,grpId=null;
      XZ.GLYPHS.some(function(c){soloId=(c.list||[])[0].w;return true;});
      XZ.GROUP_GLYPHS.some(function(c){grpId=(c.list||[])[0].w;return true;});
      var soloSet={};XZ.GLYPHS.forEach(function(c){(c.list||[]).forEach(function(g){soloSet[g.w]=1;});});
      var grpSet={};XZ.GROUP_GLYPHS.forEach(function(c){(c.list||[]).forEach(function(g){grpSet[g.w]=1;});});
      var gBooks = XZ.glyphBooksOf(gid), sBooks = XZ.glyphBooksOf('c0');
      /* 连抽若干枚，群 cid 只出群池、单聊 cid 只出情侣池 */
      var grpOnly=true, soloOnly=true;
      for(var i=0;i<200;i++){
        var a=XZ.glyphPick(gid).id, b=XZ.glyphPick('c0').id;
        if(!grpSet[a]) grpOnly=false;
        if(!soloSet[b]) soloOnly=false;
      }
      return {gIsGrp:gBooks===XZ.GROUP_GLYPHS, sIsSolo:sBooks===XZ.GLYPHS,
        gSize:XZ.glyphPoolSize(gid), sSize:XZ.glyphPoolSize('c0'),
        grpOnly:grpOnly, soloOnly:soloOnly};
    })()`);
    ok('glyphBooksOf：群 cid→群池、单聊 cid→情侣池',
      pick.gIsGrp === true && pick.sIsSolo === true, JSON.stringify(pick));
    ok('glyphPoolSize：单聊 114 / 群聊 16',
      pick.sSize === 114 && pick.gSize === 16, JSON.stringify({ solo: pick.sSize, grp: pick.gSize }));
    ok('抽取不串池：群 cid 200 抽全落群池、单聊 200 抽全落情侣池',
      pick.grpOnly === true && pick.soloOnly === true, JSON.stringify({ grp: pick.grpOnly, solo: pick.soloOnly }));

    /* ---------- 5. 群池档位分布 ---------- */
    const dist = await ev(`(function(){
      var c={norm:0,rare:0,flash:0};
      for(var i=0;i<4000;i++) c[XZ.glyphPick(${JSON.stringify(gid)}).tier]++;
      return c;
    })()`);
    const pct = { norm: dist.norm / 40, rare: dist.rare / 40, flash: dist.flash / 40 };
    ok('群池纯随机档位 ≈ 85/13/2（4000 次）',
      Math.abs(pct.norm - 85) < 4 && Math.abs(pct.rare - 13) < 4 && Math.abs(pct.flash - 2) < 2.5,
      JSON.stringify(pct));

    /* ---------- 6. 我真抽：两本账隔离、落卡对得上池 ---------- */
    const draw = await ev(`(function(){
      var gid=${JSON.stringify(gid)};
      var grpSet={};XZ.GROUP_GLYPHS.forEach(function(c){(c.list||[]).forEach(function(g){grpSet[g.w]=1;});});
      var soloSet={};XZ.GLYPHS.forEach(function(c){(c.list||[]).forEach(function(g){soloSet[g.w]=1;});});
      XZ.switchContact(gid);
      var r1=XZ.glyphDraw(gid);
      var gBook=XZ.glyphRoot(gid);
      XZ.switchContact('c0');
      var r2=XZ.glyphDraw('c0');
      /* 群里那条卡带 m.glyph.id，必须是群池词 */
      XZ.switchContact(gid);
      var chat=XZ.chat(gid).msgs, gm=null;
      for(var i=chat.length-1;i>=0;i--){ if(chat[i].kind==='glyph' && chat[i].from==='me'){gm=chat[i].glyph;break;} }
      return {
        grpGet:!!r1 && !!grpSet[r1.id], soloGet:!!r2 && !!soloSet[r2.id],
        gidMine:Object.keys(gBook.mine).length, gidHasOnlyGrp:Object.keys(gBook.mine).every(function(w){return !!grpSet[w];}),
        cardOk:!!gm && !!grpSet[gm.id]
      };
    })()`);
    ok('我抽：群 cid 落群池字符、单聊 cid 落情侣池字符',
      draw.grpGet === true && draw.soloGet === true, JSON.stringify(draw));
    ok('群账只装群池词，落卡 m.glyph.id 也在群池',
      draw.gidMine >= 1 && draw.gidHasOnlyGrp === true && draw.cardOk === true, JSON.stringify(draw));

    /* 两本账隔离：群里抽不应动单聊账 */
    const isolate = await ev(`(function(){
      var gid=${JSON.stringify(gid)};
      var before=JSON.stringify(XZ.glyphRoot('c0').mine);
      XZ.switchContact(gid);
      XZ.glyphRoot(gid).left=3;
      XZ.glyphDraw(gid); XZ.glyphDraw(gid);
      var after=JSON.stringify(XZ.glyphRoot('c0').mine);
      return before===after;
    })()`);
    ok('账本按 cid 隔离：群连抽两枚不动单聊账', isolate === true);

    /* ---------- 7. TA 钟：群到点落群池字符 ---------- */
    const tick = await ev(`(function(){
      var gid=${JSON.stringify(gid)};
      var grpSet={};XZ.GROUP_GLYPHS.forEach(function(c){(c.list||[]).forEach(function(g){grpSet[g.w]=1;});});
      XZ.switchContact(gid);
      var g=XZ.glyphRoot(gid);
      g.nextAt=Date.now()-1000; g.taLeft=2;
      var before=XZ.chat(gid).msgs.length;
      XZ.glyphTick();
      var msgs=XZ.chat(gid).msgs, gl=null;
      for(var i=msgs.length-1;i>=0;i--){if(msgs[i].kind==='glyph'&&msgs[i].from==='ta'){gl=msgs[i].glyph;break;}}
      return {pled:msgs.length>before, grpOk:!!gl&&!!grpSet[gl.id], ta:!!gl&&gl.who==='ta'};
    })()`);
    ok('TA 钟：群到点抽一枚、落群池字符、记 ta 账',
      tick.pled === true && tick.grpOk === true && tick.ta === true, JSON.stringify(tick));

    /* ---------- 8. 页面：群聊页显示群池 ---------- */
    /* 空册文案（「群聊字池里躺着…」）只在 g.last 空着那段出现；抽过之后头卡
       改成「最近抽到」那张，所以先把 last 摘掉再进页量那段文案。 */
    await ev(`(function(){var g=XZ.glyphRoot(${JSON.stringify(gid)});g.last=null;XZ.save();XZ.flush();return true;})()`);
    await ev(`XZ.switchContact(${JSON.stringify(gid)})`);
    await nav('#/glyph', '.gpage');
    const pageG = await ev(`(function(){
      var title=document.querySelector('#gpTitle').textContent;
      var chaps=document.querySelectorAll('.gp-chap').length;
      var tiles=document.querySelectorAll('.gp-c').length;
      var hero=document.querySelector('#gpHero').textContent;
      var chapNames=Array.prototype.map.call(document.querySelectorAll('.gp-chap-hd b'),function(b){return b.textContent;});
      return {title:title,chaps:chaps,tiles:tiles,hero:hero,chapNames:chapNames};
    })()`);
    ok('群聊 #/glyph 标题「群聊字符 · 群名」',
      /^群聊字符/.test(pageG.title) && pageG.title.indexOf('字池群') >= 0, pageG.title);
    ok('群聊集邮册单册 16 格、册名「好运」、文案写「群聊字池」',
      pageG.chaps === 1 && pageG.tiles === 16 &&
      pageG.chapNames[0] === '好运' && pageG.hero.indexOf('群聊字池里躺着 16 枚字符') >= 0,
      JSON.stringify({ chaps: pageG.chaps, tiles: pageG.tiles, first: pageG.chapNames[0], hero: pageG.hero.slice(0, 50) }));

    /* 单聊页零变化（同样摘 last 看空册文案） */
    await ev(`(function(){var g=XZ.glyphRoot('c0');g.last=null;XZ.save();XZ.flush();XZ.switchContact('c0');return true;})()`);
    await nav('#/glyph', '.gpage');
    const pageS = await ev(`(function(){
      return {title:document.querySelector('#gpTitle').textContent,
        chaps:document.querySelectorAll('.gp-chap').length,
        tiles:document.querySelectorAll('.gp-c').length,
        first:(document.querySelector('.gp-chap-hd b')||{}).textContent,
        hero:document.querySelector('#gpHero').textContent};
    })()`);
    ok('单聊 #/glyph 零变化：标题「抽字符」、十册 114 格、心愿册、文案照旧',
      /^抽字符/.test(pageS.title) && pageS.chaps === 10 && pageS.tiles === 114 &&
      pageS.first === '心愿' && pageS.hero.indexOf('字池里躺着 114 枚字符') >= 0 &&
      pageS.hero.indexOf('群聊字池') < 0,
      JSON.stringify(pageS));

    /* ---------- 9. 刷新后两本账都在 ---------- */
    await ev(`XZ.flush()`);
    await nav('#/home', '.view.cx');
    const persist = await ev(`(function(){
      var g=XZ.glyphRoot(${JSON.stringify(gid)}), c=XZ.glyphRoot('c0');
      return {gidMine:Object.keys(g.mine).length, gidTa:Object.keys(g.ta).length,
        c0Mine:Object.keys(c.mine).length};
    })()`);
    ok('刷新后两本账都在（群我/TA 与单聊我各自保留）',
      persist.gidMine >= 1 && persist.gidTa >= 1 && persist.c0Mine >= 1,
      JSON.stringify(persist));

    /* ---------- 10. 反向对照 ---------- */
    /* a) 把群池一词注进单聊主池 → 零交叉断言必须翻红 */
    const revertA = await ev(`(function(){
      var w=XZ.GROUP_GLYPHS[0].list[0].w;
      XZ.GLYPHS[0].list.push({w:w,ic:'X',zh:'撞词',lore:'反向对照用的一条寓意文字'});
      var soloSet={};XZ.GLYPHS.forEach(function(c){(c.list||[]).forEach(function(g){soloSet[g.w]=1;});});
      var hit=XZ.GROUP_GLYPHS.some(function(c){return (c.list||[]).some(function(g){return !!soloSet[g.w];});});
      XZ.GLYPHS[0].list.pop();
      return hit;
    })()`);
    ok('【反向对照】群池一词注进单聊池后，零交叉断言必须翻红', revertA === true);

    /* b) 把 isGroup 临时改成恒 false → 选池断言必须翻红 */
    const revertB = await ev(`(function(){
      var real=XZ.isGroup;
      XZ.isGroup=function(){return false;};
      var wrong=(XZ.glyphBooksOf(${JSON.stringify(gid)})!==XZ.GROUP_GLYPHS);
      XZ.isGroup=real;
      return wrong;
    })()`);
    ok('【反向对照】isGroup 恒 false 时，群 cid 选池断言必须翻红', revertB === true);

    /* c) 把群账从存档剥掉再刷新 → 「刷新还在」必须翻红 */
    const revertC = await ev(`(async function(){
      XZ.flush();
      var raw=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      if(raw.glyphs) delete raw.glyphs[${JSON.stringify(gid)}];
      localStorage.setItem('xuzika-v1',JSON.stringify(raw));
      return true;
    })()`);
    await nav('#/home', '.view.cx');
    const stripped = await ev(`(function(){
      var g=XZ.glyphRoot(${JSON.stringify(gid)});
      return Object.keys(g.mine).length===0 && Object.keys(g.ta).length===0;
    })()`);
    ok('【反向对照】群账剥出存档再刷新，账必须没了', revertC === true && stripped === true);

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 240));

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
