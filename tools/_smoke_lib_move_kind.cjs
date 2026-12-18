/* ===========================================================
   _smoke_lib_move_kind.cjs — 字卡库「移出」只列同类分组（2026-12-03）
   用户两条：「移动主字卡的字卡时，表情包、emoji 的分组都混在一起了，
   本该只能移到主字卡的分组里」；「移到表情包里面显示什么都没有，
   原来的字也没了，图片是损坏的」。
   守四件事：
     ① 主字卡组的「移出」清单只列主字卡组（不再混 emoji／表情包／语音…）；
     ② 表情包／图片两本同吃 idb 钥匙，可以互搬；不许搬进字类组；
     ③ 历史坏账（文字被搬进图组／语音组）按文字卡画出来，不再是破图，
        且能再搬回字类组；
     ④ 真搬一次仍走得通（源组 -1、目标组 +1）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8968;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libmovekind-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    await send('Page.navigate', { url: BASE + '?_ms=libmove#/home' });
    for (let i = 0; i < 100; i++) {
      const okc = await ev("typeof XZ==='object'&&!!document.querySelector('.view.cx')").catch(() => false);
      if (okc) { await sleep(500); break; }
      await sleep(150);
    }
    for (let i = 0; i < 100; i++) {
      const gone = await ev(`!document.getElementById('boot') || (document.getElementById('boot').classList.contains('boot--out') && getComputedStyle(document.getElementById('boot')).pointerEvents==='none')`).catch(() => true);
      if (gone) break;
      await sleep(200);
    }

    console.log('\n=== A. 造一套七类分组 ===');
    const seed = await ev(`(function(){
      XZ.groups().slice().forEach(function(g){ XZ.delGroup(g.id); });
      function mk(name, cat, cards){
        var g = XZ.newGroup({name:name, category:cat, scope:'public'});
        if (cards && cards.length) XZ.addCards(g.id, cards);
        return g.id;
      }
      var ids = {
        main:  mk('主句册', '主字卡', ['一句主卡','第二句']),
        main2: mk('另一本主句', '主字卡', ['别处一句']),
        emoji: mk('emoji小册', 'emoji', ['🙂','🌙']),
        kao:   mk('颜文字册', '颜文字', ['(｡•́︿•̀｡)']),
        poke:  mk('拍一拍册', '拍一拍', ['拍了拍我']),
        pic:   mk('表情包册', '表情包', ['idb:fake-pic']),
        img:   mk('图片册', '图片', ['idb:fake-img']),
        voice: mk('语音册', '语音', ['idb:fake-voice'])
      };
      window.__ids = ids;
      return ids;
    })()`);
    ok('七类分组都建起来了', !!seed.main && !!seed.emoji && !!seed.pic && !!seed.voice, JSON.stringify(seed));

    const goCards = async () => {
      /* 上一步若还停在组详情（st.gid 不为空），先点「‹」退回列表——
         模块级 st 跨路由还在，直接 go('cards') 会又画出那一组。 */
      await ev(`(function(){var b=document.querySelector('#lgBack');if(b){b.click();return true;}return false;})()`);
      await sleep(150);
      await ev(`XZ.go('home')`);
      await sleep(180);
      await ev(`XZ.go('cards')`);
      for (let i = 0; i < 60; i++) {
        if (await ev(`!!document.querySelector('#libBody')`).catch(() => false)) break;
        await sleep(100);
      }
      await sleep(180);
    };
    const openGroup = async (gid) => {
      await goCards();
      /* 列表按「分类页签」筛：进组会把 st.cat 定在那组的类，回到列表仍停着，
         所以先点回目标类的那枚页签，否则只看见上一类的组。 */
      const cat = await ev(`(function(){var g=XZ.groupById(${JSON.stringify(gid)});return g?g.category:'';})()`);
      await ev(`(function(){
        var b=document.querySelector('#libBody [data-c="${cat}"]');
        if(b){b.click();return true;}
        return false;
      })()`);
      await sleep(180);
      const hit = await ev(`(function(){
        var rows=document.querySelectorAll('#libBody .lib-row');
        for(var i=0;i<rows.length;i++){ if(rows[i].dataset.g===${JSON.stringify(gid)}){rows[i].click();return true;} }
        return false;
      })()`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('#libBody .lib-cards')`).catch(() => false)) break;
        await sleep(100);
      }
      await sleep(150);
      if (!hit) {
        const dbg = await ev(`(function(){return {view:XZ.view, rows:document.querySelectorAll('#libBody .lib-row').length, body:!!document.querySelector('#libBody')};})()`);
        throw new Error('openGroup 没找到行 ' + gid + ' :: ' + JSON.stringify(dbg));
      }
      if (!(await ev(`!!document.querySelector('[data-lg-act="multi"]')`))) {
        const dbg = await ev(`(function(){return {view:XZ.view, body:!!document.querySelector('#libBody'), cards:!!document.querySelector('#libBody .lib-cards'), vid:document.querySelector('#libBody')?document.querySelector('#libBody').innerHTML.slice(0,160):''};})()`);
        throw new Error('openGroup 没进到组 ' + gid + ' :: ' + JSON.stringify(dbg));
      }
      return hit;
    };
    const moveTargets = async () => ev(`(function(){
      return [].slice.call(document.querySelectorAll('[data-mv]')).map(function(b){return b.dataset.mv;});
    })()`);

    console.log('\n=== B. 主字卡只能移到主字卡组 ===');
    await openGroup(seed.main);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="0"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const tMain = await moveTargets();
    ok('清单里只有另一本主字卡组', tMain.length === 1 && tMain[0] === seed.main2, JSON.stringify(tMain));
    ok('emoji 组不在清单里', tMain.indexOf(seed.emoji) < 0, JSON.stringify(tMain));
    ok('表情包组不在清单里', tMain.indexOf(seed.pic) < 0, JSON.stringify(tMain));
    ok('颜文字/拍一拍组也不在清单里', tMain.indexOf(seed.kao) < 0 && tMain.indexOf(seed.poke) < 0, JSON.stringify(tMain));
    const hintMain = await ev(`(function(){var h=document.querySelector('.ov .sheet .hint');return h?h.textContent:'';})()`);
    ok('清单抬头说「只列同类分组」', /同类|主字卡/.test(String(hintMain)), String(hintMain));
    /* 真搬一次：源组 -1、目标组 +1 */
    await ev(`(function(){
      var bs=document.querySelectorAll('[data-mv]');
      for(var i=0;i<bs.length;i++){ if(bs[i].dataset.mv===${JSON.stringify(seed.main2)}){bs[i].click();return;} }
    })()`);
    await sleep(350);
    const moved = await ev(`(function(){
      var s=XZ.groupById(window.__ids.main), t=XZ.groupById(window.__ids.main2);
      return {s:s.cards.length, t:t.cards.length, inT:t.cards.indexOf('一句主卡')>=0, srcHas:s.cards.indexOf('一句主卡')>=0};
    })()`);
    ok('真搬：源组 -1、目标组 +1', moved.s === 1 && moved.t === 2 && moved.inT === true, JSON.stringify(moved));

    console.log('\n=== C. 表情包↔图片互通，不许进字类组 ===');
    await openGroup(seed.pic);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-img[data-i="0"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const tPic = await moveTargets();
    ok('图组能搬去「图片」组', tPic.indexOf(seed.img) >= 0, JSON.stringify(tPic));
    ok('图组不列字类组', tPic.indexOf(seed.main) < 0 && tPic.indexOf(seed.emoji) < 0, JSON.stringify(tPic));
    ok('图组不列语音组', tPic.indexOf(seed.voice) < 0, JSON.stringify(tPic));
    await ev(`XZ.closeSheet()`);

    console.log('\n=== D. 历史坏账：文字落进图组按字画出来 ===');
    const stray = await ev(`(function(){
      /* 用户之前搬进去的那一类：纯文字躺在表情包组里 */
      var g = XZ.groupById(window.__ids.pic);
      XZ.addCards(g.id, ['搬错的字']);
      return g.cards.indexOf('搬错的字');
    })()`);
    await openGroup(seed.pic);
    const picDom = await ev(`(function(){
      var box=document.querySelector('#libBody .lib-cards');
      var stray=box.querySelector('.lib-card[data-i="${stray}"]');
      var bad=box.querySelector('img[data-ref="搬错的字"]');
      var good=box.querySelector('img[data-ref="idb:fake-pic"]');
      return {
        hasStray: !!stray,
        text: stray ? stray.textContent.trim() : '',
        brokenImg: !!bad,
        goodImg: !!good,
        strayMissing: stray ? stray.classList.contains('is-missing') : false
      };
    })()`);
    ok('坏账画成一枚文字卡', picDom.hasStray === true && picDom.text.indexOf('搬错的字') >= 0, JSON.stringify(picDom));
    ok('不再画成破图（没有 img[data-ref=文字]）', picDom.brokenImg === false, JSON.stringify(picDom));
    ok('真图片照旧是 img', picDom.goodImg === true);
    ok('文字卡没被标成缺图', picDom.strayMissing === false);
    /* 能搬回字类组 */
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="${stray}"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const tStray = await moveTargets();
    ok('坏账文字能搬回主字卡组', tStray.indexOf(seed.main) >= 0, JSON.stringify(tStray));
    ok('坏账文字不再被列去表情包/图片组', tStray.indexOf(seed.pic) < 0 && tStray.indexOf(seed.img) < 0, JSON.stringify(tStray));
    await ev(`XZ.closeSheet()`);

    console.log('\n=== E. 语音组里的坏账同样按字画 ===');
    await ev(`XZ.addCards(window.__ids.voice, ['语音组里的字'])`);
    await openGroup(seed.voice);
    const voiceDom = await ev(`(function(){
      var box=document.querySelector('#libBody .lib-cards');
      var t=[].slice.call(box.querySelectorAll('.lib-card')).map(function(x){return x.textContent.trim();});
      var v=box.querySelectorAll('.lib-voice').length;
      return {texts:t, voiceCount:v, hasText:t.indexOf('语音组里的字')>=0};
    })()`);
    ok('语音组里的文字按文字卡露出', voiceDom.hasText === true, JSON.stringify(voiceDom));
    ok('真语音条仍是语音卡', voiceDom.voiceCount === 1, JSON.stringify(voiceDom));

    console.log('\n=== F. 零异常 ===');
    ok('全程没有脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n=== 结果：' + pass + '/' + fail + ' ===');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('FATAL ' + (e && e.stack || e)); process.exit(1); });
