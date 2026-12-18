/* ===========================================================
   _smoke_lib_opt6.cjs — 字卡库六项优化（2026-11-30 用户点 1 2 3 6 7 8）
   1 查重合并   2 多选批量   3 组内搜索
   6 theme/private 写入（秘密强制私密）
   7 语音时长落库（真账 + 回话读账）
   8 换机器导出文案与实际能力对齐
   全项带反向对照：把状态拨回去，行为必须反转。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8828;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-libopt6-' + Date.now());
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

    /* 带 ?_ms 导航：同 URL 纯 hash 不重载，localStorage 种子读不进来 */
    await send('Page.navigate', { url: BASE + '?_ms=libopt6#/home' });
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

    console.log('\n=== 6. theme/private 写入 ===');
    const them = await ev(`(function(){
      var g1 = XZ.newGroup({ name:'普通组', category:'主字卡' });
      var g2 = XZ.newGroup({ name:'私密组', category:'主字卡', theme:'secret', private:true });
      var g3 = XZ.newGroup({ name:'想收组', category:'主字卡', theme:'wished' });
      XZ.setGroup(g3.id, { private:true });
      /* 秘密强制私密：普通组设 theme=secret，private 必须跟着 true
         ⚠ 必须存快照——groupById 返回的是活对象引用，后面 setGroup 改的是同一枚 */
      XZ.setGroup(g1.id, { theme:'secret' });
      var a = XZ.groupById(g1.id), b = XZ.groupById(g2.id), c = XZ.groupById(g3.id);
      var aTh=a.theme, aPv=a.private, bTh=b.theme, bPv=b.private, cTh=c.theme, cPv=c.private;
      /* 关掉私密册，theme=secret 必须退回普通 */
      XZ.setGroup(g1.id, { private:false });
      var a2 = XZ.groupById(g1.id);
      return { aTh:aTh, aPv:aPv, bTh:bTh, bPv:bPv, cTh:cTh, cPv:cPv,
               a2Th:a2.theme, a2Pv:a2.private,
               consts: XZ.CARD_THEMES.join(','), name: XZ.CARD_THEME_NAME.secret };
    })()`);
    ok('newGroup 写 theme/private', them.bTh === 'secret' && them.bPv === true, JSON.stringify(them));
    ok('普通组写 secret 强制私密', them.aTh === 'secret' && them.aPv === true);
    ok('setGroup 写 private 不改 theme', them.cTh === 'wished' && them.cPv === true);
    ok('关私密册时 secret 退回普通（反向）', them.a2Th === '' && them.a2Pv === false);
    ok('主题册常量与名称齐备', them.consts === 'unsaid,wished,secret' && them.name === '秘密');
    const poolT = await ev(`(function(){
      var g = XZ.groups().filter(function(x){return x.theme==='secret';})[0];
      XZ.addCards(g.id, ['秘密句']);
      var inPool = XZ.pool('main').indexOf('秘密句') >= 0;
      var byGroup = XZ.pool({group:g.id}).indexOf('秘密句') >= 0;
      return { inPool:inPool, byGroup:byGroup };
    })()`);
    ok('私密册不进通用池', poolT.inPool === false, JSON.stringify(poolT));
    ok('私密册按组抽仍可取（反向）', poolT.byGroup === true);

    console.log('\n=== 7. 语音时长落库 ===');
    const vd = await ev(`(function(){
      XZ.setVoiceDur('voice-t1', 4.6);
      var a = XZ.voiceDurOf('voice-t1');
      var b = XZ.voiceDurOf(XZ.IDB_PREFIX + 'voice-t1');   /* 带前缀也认 */
      var c = XZ.voiceDurOf('voice-none');                 /* 没记过＝0 */
      XZ.setVoiceDur('voice-t1', 7.2);                     /* 覆盖 */
      var d = XZ.voiceDurOf('voice-t1');
      return { a:a, b:b, c:c, d:d, keyed: (XZ.data.voiceDur||{}).hasOwnProperty('voice-t1') };
    })()`);
    ok('录音秒数落账', vd.a === 4.6 && vd.keyed === true, JSON.stringify(vd));
    ok('读账认 idb: 前缀', vd.b === 4.6);
    ok('没记过的语音为 0（反向）', vd.c === 0);
    ok('同 key 覆盖为新值', vd.d === 7.2);
    /* 回话推语音：库里有账就掷真秒数（用 stub 固定随机，让假秒数无法蒙混） */
    const pickDur = await ev(`(function(){
      var g = XZ.groups().filter(function(x){return x.category==='语音';})[0]
        || XZ.newGroup({name:'语音组',category:'语音'});
      var key='voice-real';
      XZ.addCards(g.id, [XZ.IDB_PREFIX+key]);
      XZ.setVoiceDur(key, 5.5);
      var savedPick = XZ.pickCatAt;
      XZ.pickCatAt = function(){ return { card:XZ.IDB_PREFIX+key, book:'public', gid:g.id }; };
      /* settingsOf 每次返回新对象，改它没有用——连它一起 stub 掉 */
      var savedSettings = XZ.settingsOf;
      XZ.settingsOf = function(){
        var s = savedSettings.apply(null, arguments);
        s.stickerProb=0; s.imageProb=0; s.emojiProb=0; s.kaomojiProb=0; s.voiceProb=100;
        return s;
      };
      var out = XZ.bubbleMedia(XZ.contactId(), '一句');
      XZ.settingsOf = savedSettings; XZ.pickCatAt = savedPick;
      return { dur: out && out.extra && out.extra.dur, kind: out && out.extra && out.extra.kind };
    })()`);
    ok('回话语音用真时长而非现掷', pickDur.dur === 5.5 && pickDur.kind === 'voice', JSON.stringify(pickDur));

    console.log('\n=== 造字卡库数据 ===');
    await ev(`(function(){
      /* 清掉前面测试组，重来一套干净的 */
      XZ.groups().slice().forEach(function(g){ XZ.delGroup(g.id); });
      var g = XZ.newGroup({ name:'查重组', category:'主字卡' });
      /* addCards 带组内去重，重复句进不去——setCardBatch 是原子写整组，不去重 */
      XZ.setCardBatch([{ id:g.id, cards:['吉祥如意', '早上好', '吉祥如意', '晚安呀', '吉祥如意', '早上好'] }]);
      var g2 = XZ.newGroup({ name:'搬运目的地', category:'主字卡' });
      XZ.addCards(g2.id, ['目的地原有']);
      window.__g = g.id; window.__g2 = g2.id;
      return g.cards.length;
    })()`);

    const goCards = async () => {
      await ev(`XZ.go('cards')`);
      for (let i = 0; i < 60; i++) {
        const okc = await ev(`!!document.querySelector('#libBody')`).catch(() => false);
        if (okc) break;
        await sleep(100);
      }
      await sleep(200);
    };
    const openGroup = async (gid) => {
      await ev(`(function(){
        var rows = document.querySelectorAll('#libBody .lib-row');
        for (var i=0;i<rows.length;i++){ if (rows[i].dataset.g===window.__g || rows[i].dataset.g===window.__g2) { rows[i].click(); return; } }
      })()`);
      await sleep(200);
    };
    await goCards();
    /* 目标 gid 传进去，别靠固定顺序 */
    await ev(`(function(){
      var rows = document.querySelectorAll('#libBody .lib-row');
      for (var i=0;i<rows.length;i++){ if (rows[i].dataset.g===window.__g) { rows[i].click(); return; } }
    })()`);
    await sleep(250);

    console.log('\n=== 3. 组内搜索 ===');
    const sf = await ev(`({
      hasFind: !!document.querySelector('#lgFind'),
      total: document.querySelectorAll('#libBody .lib-card').length
    })`);
    ok('组内搜索框渲染', sf.hasFind === true, JSON.stringify(sf));
    ok('进组显示全部 6 张', sf.total === 6, JSON.stringify(sf));
    await ev(`(function(){
      var i=document.querySelector('#lgFind'); i.value='吉祥';
      i.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
    })()`);
    await sleep(200);
    const s1 = await ev(`(function(){
      var cards=document.querySelectorAll('#libBody .lib-card');
      return { n:cards.length, texts:Array.prototype.map.call(cards,function(c){return c.textContent;}) };
    })()`);
    ok('组内搜索只留命中的 3 张（正向）', s1.n === 3, JSON.stringify(s1));
    ok('命中的都是「吉祥如意」', s1.texts.every(t => /吉祥如意/.test(t)), s1.texts.join('|'));
    /* 反向：清空后恢复 6 张 */
    await ev(`document.querySelector('#lgFindClear').click()`);
    await sleep(200);
    const s2 = await ev(`document.querySelectorAll('#libBody .lib-card').length`);
    ok('清空组内搜索恢复 6 张（反向）', s2 === 6, 'n=' + s2);

    console.log('\n=== 1. 查重与合并 ===');
    await ev(`document.querySelector('[data-lg-act="dup"]').click()`);
    await sleep(200);
    const d1 = await ev(`(function(){
      var g=XZ.groupById(window.__g);
      return {
        on: document.querySelector('[data-lg-act="dup"]').classList.contains('on'),
        merge: (document.querySelector('[data-lg-act="mergdup"]')||{}).textContent||'',
        shown: document.querySelectorAll('#libBody .lib-card').length,
        dupN: g.cards.length - Object.keys(g.cards.reduce(function(a,c){a[c]=1;return a;},{})).length
      };
    })()`);
    ok('查重按钮进入 on 态', d1.on === true, JSON.stringify(d1));
    ok('并掉按钮报 3 张重复', /3 张/.test(d1.merge), d1.merge);
    ok('查重只显示重复的 5 张（3 吉祥+2 早上）', d1.shown === 5, 'shown=' + d1.shown);
    /* 反向：退出查重，恢复 6 张 */
    await ev(`document.querySelector('[data-lg-act="dup"]').click()`);
    await sleep(200);
    ok('退出查重恢复 6 张（反向）', await ev(`document.querySelectorAll('#libBody .lib-card').length`) === 6);
    /* 真正合并：进查重 → 点并掉 → 确认 */
    await ev(`document.querySelector('[data-lg-act="dup"]').click()`);
    await sleep(150);
    await ev(`document.querySelector('[data-lg-act="mergdup"]').click()`);
    await sleep(150);
    await ev(`(function(){ var b=document.querySelector('.confirm [data-r="1"]'); if(b) b.click(); })()`);
    await sleep(250);
    const d2 = await ev(`(function(){
      var g=XZ.groupById(window.__g);
      return { n:g.cards.length, hasDup: new Set(g.cards).size !== g.cards.length };
    })()`);
    ok('合并后剩 3 张且不重复', d2.n === 3 && d2.hasDup === false, JSON.stringify(d2));

    console.log('\n=== 2. 多选批量（删除 + 移出） ===');
    /* 补几张以便删/移 */
    await ev(`XZ.addCards(window.__g, ['甲句','乙句','丙句'])`);
    await sleep(150);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(200);
    const m0 = await ev(`({
      on: document.querySelector('[data-lg-act="multi"]').classList.contains('on'),
      del: !!document.querySelector('[data-lg-act="del"]'),
      disabled: document.querySelector('[data-lg-act="del"]').disabled
    })`);
    ok('多选进入 on 态且带删除钮', m0.on === true && m0.del === true, JSON.stringify(m0));
    ok('未选时删除钮禁用', m0.disabled === true);
    /* 真点第一、第二张，验证只删选中。
       ⚠ 每点一次 renderCards 会整块换掉卡片节点，第二下必须重新 query，
       旧引用已经脱离 DOM（点在游离节点上不会冒泡到 bodyEl 委托）。 */
    const picked = await ev(`(function(){
      var cards=document.querySelectorAll('#libBody .lib-card');
      var a=cards[0].textContent, b=cards[1].textContent;
      document.querySelectorAll('#libBody .lib-card')[0].click();
      document.querySelectorAll('#libBody .lib-card')[1].click();
      return { a:a,b:b,
        disabled:document.querySelector('[data-lg-act="del"]').disabled,
        texts:Array.prototype.map.call(document.querySelectorAll('#libBody .lib-card.sel'),function(c){return c.textContent;}) };
    })()`);
    ok('点两张后删除钮可用', picked.disabled === false, JSON.stringify(picked));
    ok('两张显示勾选态', picked.texts.length === 2 &&
       picked.texts.indexOf('吉祥如意') >= 0 && picked.texts.indexOf('早上好') >= 0,
       JSON.stringify(picked.texts));
    await ev(`document.querySelector('[data-lg-act="del"]').click()`);
    await sleep(150);
    await ev(`(function(){ var b=document.querySelector('.confirm [data-r="1"]'); if(b) b.click(); })()`);
    await sleep(250);
    const m1 = await ev(`(function(){ var g=XZ.groupById(window.__g); return g.cards.slice(); })()`);
    /* 选中的是「吉祥如意」「早上好」，它们该被删；甲乙丙与晚安呀没选，全该留 */
    ok('删除只拿掉选中的两句（正向）',
       m1.indexOf('吉祥如意') < 0 && m1.indexOf('早上好') < 0 &&
       m1.indexOf('晚安呀') >= 0 && m1.indexOf('甲句') >= 0 &&
       m1.indexOf('乙句') >= 0 && m1.indexOf('丙句') >= 0 &&
       m1.length === 4, JSON.stringify(m1));
    ok('未选的丙句还在', m1.indexOf('丙句') >= 0, JSON.stringify(m1));
    /* 反向：选一句走移出，目标组多一张、源组少一张 */
    await goCards();
    await ev(`(function(){
      var rows=document.querySelectorAll('#libBody .lib-row');
      for(var i=0;i<rows.length;i++){ if(rows[i].dataset.g===window.__g){rows[i].click();return;} }
    })()`);
    await sleep(200);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(150);
    await ev(`(function(){ document.querySelectorAll('#libBody .lib-card')[0].click(); })()`);
    await sleep(100);
    await ev(`document.querySelector('[data-lg-act="move"]').click()`);
    await sleep(150);
    const mvSheet = await ev(`!!document.querySelector('[data-mv]')`);
    ok('移出弹出目标组选择', mvSheet === true);
    const before = await ev(`(function(){ return {s:XZ.groupById(window.__g).cards.length, t:XZ.groupById(window.__g2).cards.length}; })()`);
    await ev(`(function(){
      var bs=document.querySelectorAll('[data-mv]');
      for(var i=0;i<bs.length;i++){ if(bs[i].dataset.mv===window.__g2){bs[i].click();return;} }
    })()`);
    await sleep(250);
    const after = await ev(`(function(){ return {s:XZ.groupById(window.__g).cards.length, t:XZ.groupById(window.__g2).cards.length}; })()`);
    ok('移出：源组 -1 目标组 +1', after.s === before.s - 1 && after.t === before.t + 1,
       JSON.stringify(before) + '->' + JSON.stringify(after));

    console.log('\n=== 8. 换机器文案 ===');
    const hint = await ev(`(function(){
      var h=document.querySelector('#libBody .lib-hint');
      return h ? h.textContent : '';
    })()`);
    /* 「移出」成功后会**退回列表**（源组可能空了，见 onLgAction 的 move 支：
       st.gid=null + paint）——这一拍可能已经在列表上；只有在组里才点返回。
       ⚠ 别无条件点 [data-go]：在列表上它走的是 XZ.back('home')，会把页面带走，
       hint 自然读成空（这条 2026-12-07 红过一次，不是产品缺陷）。 */
    let hint2 = await ev(`(function(){ var h=document.querySelector('#libBody .lib-hint'); return h?h.textContent:''; })()`);
    if (!hint2) {
      await ev(`document.querySelector('[data-go]').click()`);
      await sleep(200);
      hint2 = await ev(`(function(){ var h=document.querySelector('#libBody .lib-hint'); return h?h.textContent:''; })()`);
    }
    ok('不再说「只带得走字带不走图」', hint2.indexOf('只带得走字') < 0, hint2.slice(0, 120));
    ok('改说导出会把字节写进包', /导出字卡/.test(hint2) && /带走/.test(hint2), hint2.slice(0, 120));
    /* 反向对照：导出真能把 idb 换回 data URL */
    const emit = await ev(`(async function(){
      var g=XZ.newGroup({name:'音组',category:'语音'});
      await XZ.idbSet('vt-probe', 'data:audio/webm;base64,AAAA');
      XZ.addCards(g.id, [XZ.IDB_PREFIX+'vt-probe']);
      var text = await XZ.io.emit('xuzika','public');
      var has = text.indexOf('data:audio/webm;base64,AAAA') >= 0;
      var stillKey = text.indexOf('idb:vt-probe') >= 0;
      XZ.delGroup(g.id);
      return { has:has, stillKey:stillKey };
    })()`);
    ok('导出真把语音字节写进包（反向佐证文案）', emit.has === true && emit.stillKey === false, JSON.stringify(emit));

    console.log('\n=== E. JS 异常 ===');
    ok('无 JS 异常', errors.length === 0, errors.join(' | ').slice(0, 300));

    console.log('\n----------');
    console.log('PASS ' + pass + '  FAIL ' + fail);
  } catch (e) {
    console.error('PROBE ERROR: ' + e.message);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
