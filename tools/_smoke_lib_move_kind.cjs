/* ===========================================================
   _smoke_lib_move_kind.cjs — 字卡库「移出／复制」跨分类自由搬（2026-12-20）
   用户：「字卡库里主字卡里的字卡要可以移动颜文字或者拍一拍那」
         「补全更多自由一点的功能」。
   守七件事：
     ① 文字四类（主字卡 / 颜文字 / emoji / 拍一拍）互相自由搬：主字卡能搬进
        颜文字、拍一拍、emoji，反向也行；表情包／图片／语音不混进字类清单；
     ② 移出面板按分类给筛选胶囊，还能就地新建目标组（挑分类＋写组名一步搬完），
        搬进新组后「撤销」把卡还给源组并删掉新建组；
     ③ 复制也能跨分类（源组不动、目标组多一份、撤销恢复）；
     ④ 表情包／图片两本同吃 idb 钥匙，可以互搬；不许搬进字类组；
     ⑤ 历史坏账（文字被搬进图组／语音组）按文字卡画出来，且能搬回字类组；
     ⑥ 组设置里能整组换类（文字四类互改、表情包↔图片、语音只留语音）；
     ⑦ 320 窄屏移出面板不横溢、零脚本异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-libmovefree-' + Date.now());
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
    const clickMv = async (gid) => {
      await ev(`(function(){
        var bs=document.querySelectorAll('[data-mv]');
        for(var i=0;i<bs.length;i++){ if(bs[i].dataset.mv===${JSON.stringify(gid)}){bs[i].click();return true;} }
        return false;
      })()`);
      await sleep(350);
    };
    const undoLast = async () => {
      await ev(`(function(){
        var ts=document.querySelectorAll('.toast.has-act .toast-act');
        if(ts.length){ ts[ts.length-1].click(); return true; }
        return false;
      })()`);
      await sleep(350);
    };

    console.log('\n=== B. 主字卡可自由搬到颜文字／emoji／拍一拍 ===');
    await openGroup(seed.main);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="0"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const tMain = await moveTargets();
    ok('清单列出主字卡 / 颜文字 / emoji / 拍一拍四类目标组',
       [seed.main2, seed.kao, seed.emoji, seed.poke].every(function (x) { return tMain.indexOf(x) >= 0; }),
       JSON.stringify(tMain));
    ok('表情包／图片／语音组不在清单里',
       tMain.indexOf(seed.pic) < 0 && tMain.indexOf(seed.img) < 0 && tMain.indexOf(seed.voice) < 0,
       JSON.stringify(tMain));
    const hintMain = await ev(`(function(){var h=document.querySelector('.ov .sheet .hint');return h?h.textContent:'';})()`);
    ok('抬头说明文字卡可跨分类自由搬', /主字卡/.test(String(hintMain)) && /颜文字/.test(String(hintMain)) && /自由|互搬/.test(String(hintMain)), String(hintMain));
    const chips = await ev(`(function(){
      return [].slice.call(document.querySelectorAll('#mvCats [data-mvcat]')).map(function(b){return b.dataset.mvcat;});
    })()`);
    ok('面板有分类筛选胶囊（全部＋四类）',
       chips.length === 5 && chips[0] === 'all' && chips.indexOf('颜文字') >= 0 && chips.indexOf('拍一拍') >= 0,
       JSON.stringify(chips));
    await ev(`document.querySelector('#mvCats [data-mvcat="颜文字"]').click()`);
    await sleep(150);
    const tKaoOnly = await moveTargets();
    ok('点「颜文字」胶囊只列颜文字组', tKaoOnly.length === 1 && tKaoOnly[0] === seed.kao, JSON.stringify(tKaoOnly));
    const chipFocus = await ev(`(function(){var a=document.activeElement;return a?(a.dataset&&a.dataset.mvcat)||'':'';})()`);
    ok('切胶囊后焦点留在新选中的胶囊上', chipFocus === '颜文字', chipFocus);
    await ev(`document.querySelector('#mvCats [data-mvcat="all"]').click()`);
    await sleep(150);
    ok('点「全部」恢复四类清单', (await moveTargets()).length === 4);
    /* 真搬一次主字卡 → 另一本主字卡 */
    await clickMv(seed.main2);
    const moved = await ev(`(function(){
      var s=XZ.groupById(window.__ids.main), t=XZ.groupById(window.__ids.main2);
      return {s:s.cards.length, t:t.cards.length, inT:t.cards.indexOf('一句主卡')>=0, srcHas:s.cards.indexOf('一句主卡')>=0};
    })()`);
    ok('真搬：源组 -1、目标组 +1', moved.s === 1 && moved.t === 2 && moved.inT === true && moved.srcHas === false, JSON.stringify(moved));

    console.log('\n=== B2. 主字卡 → 颜文字 → 拍一拍（多选与单句两条路） ===');
    await openGroup(seed.main);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="0"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    await clickMv(seed.kao);
    const m2k = await ev(`(function(){
      var s=XZ.groupById(window.__ids.main), t=XZ.groupById(window.__ids.kao);
      return {s:s.cards.length, t:t.cards.length, inT:t.cards.indexOf('第二句')>=0, srcHas:s.cards.indexOf('第二句')>=0};
    })()`);
    ok('主字卡多选移进颜文字组', m2k.s === 0 && m2k.t === 2 && m2k.inT === true && m2k.srcHas === false, JSON.stringify(m2k));
    /* 颜文字组里单句点开 → 移出 → 拍一拍组 */
    await openGroup(seed.kao);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="1"]'); if(c)c.click(); return true; })()`);
    await sleep(250);
    const cardHint = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.sheet-bd .row'));
      var r=rows.find(function(x){return /移到别组/.test(x.textContent);});
      return r?r.textContent:'';
    })()`);
    ok('单句面板说明文字卡可跨分类互搬', /主字卡/.test(cardHint) && /颜文字/.test(cardHint) && /拍一拍/.test(cardHint), cardHint);
    await ev(`document.querySelector('#edMove').click()`);
    await sleep(250);
    await clickMv(seed.poke);
    const k2p = await ev(`(function(){
      var s=XZ.groupById(window.__ids.kao), t=XZ.groupById(window.__ids.poke);
      return {s:s.cards.length, t:t.cards.length, inT:t.cards.indexOf('第二句')>=0, srcHas:s.cards.indexOf('第二句')>=0};
    })()`);
    ok('颜文字单句移进拍一拍组', k2p.s === 1 && k2p.t === 2 && k2p.inT === true && k2p.srcHas === false, JSON.stringify(k2p));

    console.log('\n=== B3. 移出面板就地新建目标组（拍一拍）＋撤销 ===');
    await openGroup(seed.main2);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="0"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const newForm = await ev(`(function(){
      return {box:!!document.querySelector('#mvNew'), cats:[].slice.call(document.querySelectorAll('#mvNewCat [data-mvnewcat]')).map(function(b){return b.dataset.mvnewcat;}), name:!!document.querySelector('#mvNewName'), go:!!document.querySelector('#mvNewGo')};
    })()`);
    ok('移出面板带「新建一组」表单与四类选择',
       newForm.box && newForm.name && newForm.go && newForm.cats.length === 4 && newForm.cats.indexOf('拍一拍') >= 0,
       JSON.stringify(newForm));
    await ev(`document.querySelector('#mvNewCat [data-mvnewcat="拍一拍"]').click()`);
    await ev(`(function(){var i=document.querySelector('#mvNewName');i.value='新拍组';return i.value;})()`);
    await ev(`document.querySelector('#mvNewGo').click()`);
    await sleep(400);
    const made = await ev(`(function(){
      var gs=XZ.groups().filter(function(x){return x.name==='新拍组';});
      var ng=gs[0]||null;
      var src=XZ.groupById(window.__ids.main2);
      if(ng) window.__newGid=ng.id;
      return {n:gs.length, cat:ng?ng.category:'', cards:ng?ng.cards.slice():[], scope:ng?ng.scope:'',
              srcLen:src.cards.length, srcHas:src.cards.indexOf('别处一句')>=0, gid:ng?ng.id:''};
    })()`);
    ok('新建拍一拍组并搬入选中的卡',
       made.n === 1 && made.cat === '拍一拍' && made.cards.length === 1 && made.cards[0] === '别处一句' &&
       made.scope === 'public' && made.srcLen === 1 && made.srcHas === false, JSON.stringify(made));
    await undoLast();
    const undone = await ev(`(function(){
      var ng=XZ.groupById(window.__newGid);
      var src=XZ.groupById(window.__ids.main2);
      return {gone:!ng, srcLen:src.cards.length, back:src.cards.indexOf('别处一句')>=0};
    })()`);
    ok('撤销：新组删掉、原卡回到源组', undone.gone === true && undone.srcLen === 2 && undone.back === true, JSON.stringify(undone));

    console.log('\n=== B4. 跨分类复制（源组不动，目标组多一份） ===');
    await openGroup(seed.main2);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="0"]'); if(c)c.click(); return true; })()`);
    await sleep(250);
    await ev(`document.querySelector('#edCopyTo').click()`);
    await sleep(250);
    await clickMv(seed.emoji);
    const cp = await ev(`(function(){
      var s=XZ.groupById(window.__ids.main2), t=XZ.groupById(window.__ids.emoji);
      return {s:s.cards.length, t:t.cards.length, inT:t.cards.indexOf('别处一句')>=0, srcHas:s.cards.indexOf('别处一句')>=0};
    })()`);
    ok('主字卡复制到 emoji 组：源组不动、目标组 +1',
       cp.s === 2 && cp.t === 3 && cp.inT === true && cp.srcHas === true, JSON.stringify(cp));
    await undoLast();
    const cpUndo = await ev(`XZ.groupById(window.__ids.emoji).cards.length`);
    ok('撤销复制：emoji 组回到 2 张', cpUndo === 2, String(cpUndo));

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
    ok('图组不列字类组', tPic.indexOf(seed.main) < 0 && tPic.indexOf(seed.emoji) < 0 && tPic.indexOf(seed.kao) < 0, JSON.stringify(tPic));
    ok('图组不列语音组', tPic.indexOf(seed.voice) < 0, JSON.stringify(tPic));
    const picNewCats = await ev(`[].slice.call(document.querySelectorAll('#mvNewCat [data-mvnewcat]')).map(function(b){return b.dataset.mvnewcat;})`);
    ok('图组新建分类只给表情包／图片', picNewCats.length === 2 && picNewCats.indexOf('表情包') >= 0 && picNewCats.indexOf('图片') >= 0, JSON.stringify(picNewCats));
    await ev(`XZ.closeSheet()`);

    console.log('\n=== D. 历史坏账：文字落进图组按字画出来，也能搬回字类 ===');
    const stray = await ev(`(function(){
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
    /* 混合选（真图 + 文字坏账）不能一起搬：不给新建组表单，明说先分开 */
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){
      var b=document.querySelector('#libBody .lib-cards');
      var a=b.querySelector('.lib-img[data-i="0"]'); if(a)a.click();
      var t=b.querySelector('.lib-card[data-i="${stray}"]'); if(t)t.click();
      return true;
    })()`);
    await sleep(150);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const mixed = await ev(`(function(){
      return {targets:document.querySelectorAll('[data-mv]').length,
              newBox:!!document.querySelector('#mvNew'),
              hint:(document.querySelector('.ov .sheet .hint')||{}).textContent||''};
    })()`);
    ok('文字与字节混选时不给目标组与新建表单', mixed.targets === 0 && mixed.newBox === false && /混着文字和字节/.test(mixed.hint), JSON.stringify(mixed));
    await ev(`XZ.closeSheet()`);
    await sleep(120);
    /* 退出多选再点坏账文字卡：复制说明按当前分类写（表情包/图片），不写文字卡跨分类 */
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="${stray}"]'); if(c)c.click(); return true; })()`);
    await sleep(250);
    const strayCopyHint = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.sheet-bd .row'));
      var r=rows.find(function(x){return /复制到别组/.test(x.textContent);});
      return r?r.textContent:'';
    })()`);
    ok('表情包组里单句复制说明写「表情包与图片可以互拷」', /表情包与图片可以互拷/.test(strayCopyHint), strayCopyHint);
    await ev(`XZ.closeSheet()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="${stray}"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const tStray = await moveTargets();
    ok('坏账文字能搬进任意字类组（含主字卡／颜文字／拍一拍）',
       tStray.indexOf(seed.main) >= 0 && tStray.indexOf(seed.kao) >= 0 && tStray.indexOf(seed.poke) >= 0, JSON.stringify(tStray));
    ok('坏账文字不再被列去表情包/图片组', tStray.indexOf(seed.pic) < 0 && tStray.indexOf(seed.img) < 0, JSON.stringify(tStray));
    await clickMv(seed.kao);
    const fixed = await ev(`(function(){
      var p=XZ.groupById(window.__ids.pic), k=XZ.groupById(window.__ids.kao);
      return {pLen:p.cards.length, pHas:p.cards.indexOf('搬错的字')>=0, kHas:k.cards.indexOf('搬错的字')>=0};
    })()`);
    ok('坏账文字搬回颜文字组', fixed.pLen === 1 && fixed.pHas === false && fixed.kHas === true, JSON.stringify(fixed));

    console.log('\n=== E. 语音组：坏账按字画、语音只进语音组 ===');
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
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-voice[data-i="0"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(250);
    const tVoice = await moveTargets();
    ok('语音卡不列字类组／图组', tVoice.indexOf(seed.main) < 0 && tVoice.indexOf(seed.pic) < 0, JSON.stringify(tVoice));
    const voiceNewCats = await ev(`[].slice.call(document.querySelectorAll('#mvNewCat [data-mvnewcat]')).map(function(b){return b.dataset.mvnewcat;})`);
    ok('语音新建分类只留语音', voiceNewCats.length === 1 && voiceNewCats[0] === '语音', JSON.stringify(voiceNewCats));
    await ev(`XZ.closeSheet()`);

    console.log('\n=== F. 组设置整组换类 ===');
    await openGroup(seed.main2);
    await ev(`document.querySelector('#lgSet').click()`);
    await sleep(250);
    const gsMain = await ev(`(function(){
      return {title:(document.querySelector('.sheet-hd b')||{}).textContent||'',
              cats:[].slice.call(document.querySelectorAll('#gsCat [data-v]')).map(function(b){return b.dataset.v;}),
              on:((document.querySelector('#gsCat button.on')||{}).dataset||{}).v||''};
    })()`);
    ok('主字卡组设置里有四类可换（默认停在主字卡）',
       /这一组的设置/.test(gsMain.title) && gsMain.cats.length === 4 && gsMain.on === '主字卡', JSON.stringify(gsMain));
    await ev(`document.querySelector('#gsCat [data-v="颜文字"]').click()`);
    await sleep(350);
    const gsAfter = await ev(`(function(){
      var g=XZ.groupById(window.__ids.main2);
      return {cat:g.category, n:g.cards.length, title:(document.querySelector('.sheet-hd b')||{}).textContent||'',
              on:((document.querySelector('#gsCat button.on')||{}).dataset||{}).v||'',
              hasCat:!!document.querySelector('#gsCat')};
    })()`);
    ok('整组从主字卡改成颜文字：卡片一张不丢、设置面板同步',
       gsAfter.cat === '颜文字' && gsAfter.n === 2 && gsAfter.on === '颜文字' && gsAfter.title === '这一组的设置', JSON.stringify(gsAfter));
    await ev(`XZ.closeSheet()`);
    await sleep(150);
    const detailMeta = await ev(`(function(){var m=document.querySelector('#libBody .lib-gmeta');return m?m.textContent:'';})()`);
    ok('组详情元信息跟着写「颜文字」', /颜文字/.test(detailMeta), detailMeta);
    /* 表情包组只能换表情包／图片；语音组没有换类那一格 */
    await openGroup(seed.pic);
    await ev(`document.querySelector('#lgSet').click()`);
    await sleep(250);
    const gsPic = await ev(`[].slice.call(document.querySelectorAll('#gsCat [data-v]')).map(function(b){return b.dataset.v;})`);
    ok('表情包组只能换表情包／图片', gsPic.length === 2 && gsPic.indexOf('表情包') >= 0 && gsPic.indexOf('图片') >= 0, JSON.stringify(gsPic));
    await ev(`document.querySelector('#gsCat [data-v="图片"]').click()`);
    await sleep(350);
    ok('表情包组整组改成图片类', await ev(`XZ.groupById(window.__ids.pic).category`) === '图片');
    await ev(`XZ.closeSheet()`);
    await sleep(150);
    await openGroup(seed.voice);
    await ev(`document.querySelector('#lgSet').click()`);
    await sleep(250);
    ok('语音组没有换类那一格', await ev(`!document.querySelector('#gsCat')`) === true);
    await ev(`XZ.closeSheet()`);

    console.log('\n=== G. 320 窄屏移出面板不横溢 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    await openGroup(seed.kao);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ var c=document.querySelector('#libBody .lib-card[data-i="0"]'); if(c)c.click(); })()`);
    await sleep(120);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(300);
    const narrow = await ev(`(function(){
      var sh=document.querySelector('.ov .sheet');
      var bd=document.querySelector('.ov .sheet-bd');
      return {doc:document.documentElement.scrollWidth, iw:window.innerWidth,
              sw:sh?sh.scrollWidth:0, cw:sh?sh.clientWidth:0,
              bdw:bd?bd.scrollWidth:0, bdcw:bd?bd.clientWidth:0,
              newBox:!!document.querySelector('#mvNew')};
    })()`);
    ok('320 下移出面板与文档都不横溢',
       narrow.doc <= narrow.iw + 1 && narrow.sw <= narrow.cw + 1 && narrow.bdw <= narrow.bdcw + 1 && narrow.newBox === true,
       JSON.stringify(narrow));
    await ev(`XZ.closeSheet()`);
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(150);

    console.log('\n=== H. 零异常 ===');
    ok('全程没有脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n=== 结果：' + pass + '/' + fail + ' ===');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('FATAL ' + (e && e.stack || e)); process.exit(1); });
