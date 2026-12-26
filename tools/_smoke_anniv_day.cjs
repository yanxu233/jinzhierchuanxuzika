/* ===========================================================
   _smoke_anniv_day.cjs — 日历四处收紧 ＋ 在一起纪念日 ＋ 留言卡
   跑法：node tools/_smoke_anniv_day.cjs（自起 8794 server）

   量这些（2026-12-04 三件一起落）：
   1. 「翻日历」标题带账本名（日程 · 翻日子），不是一律「翻 日 历」；
   2. 日档日期牌带周几；「回今天」收在日期牌里，翻走也不另占一行；
   3. 纪念日空态收成一行（不再是一块 88px 大白卡），点它直接开表单；
   4. 当日留言空态给出「写 一 句」；
   5. 纪念日能指定「在一起」锚点：卡上有签、annivMain 落账、最多一条；
   6. 每天一条系统消息：文案带「在一起第 N 天」，同一天调两次只发一条；
   7. 留言到点递进聊天的是**卡片**（kind:'daily' + m.daily 载荷 → .dmc-card），
      卡里有题／我回的／TA 接的；
   反向对照：把 m.daily 抹掉后必须退回文字气泡（证明 .dmc-card 判据不是恒绿）。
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
const PROFILE = path.join(os.tmpdir(), 'xz-anniv-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8794/.test(t.url || '')) ||
      (list || []).find(t => t.type === 'page');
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
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error) + ' :: ' + expr.slice(0, 90));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 在一起纪念日 / 留言卡 ===');
    await nav();
    /* 前缀存档：一位联系人 ＋ 一组主字卡（planReply 要有话可说） */
    await send('Page.navigate', { url: BASE.replace('index.html', 'favicon.ico') });
    await sleep(250);
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.daily = null;
      raw.dailyByCid = {};
      raw.dailyLogByCid = {};
      raw.anniv = {};
      raw.annivSaidByCid = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    await ev(`(function(){
      var g = XZ.newGroup({ name: '卡验收', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['那就一起睡。', '今天想早点睡。']);
      return true;
    })()`);

    /* ---- 1/2/3/4 日历面板 ---- */
    await ev(`(function(){ location.hash = '#/profile'; return 1; })()`);
    await sleep(700);
    await ev(`document.querySelector('[data-act=date]').click()`);
    await sleep(450);
    ok('日历标题带账本名（日程 · 翻日子）',
      await ev(`(function(){ var b=document.querySelector('.sheet-hd b'); return !!b && b.textContent === '日程 · 翻日子'; })()`));
    /* 2026-12-26 默认「全部」档；先切回「日」档再量日期牌与 ‹ 翻页 */
    await ev(`document.querySelector('#dsSpans .pf-span[data-s=day]').click()`);
    await sleep(150);
    ok('日档日期牌带周几',
      await ev(`(function(){ var t=document.querySelector('#dsDay').textContent; return /周[一二三四五六日]/.test(t) && t.indexOf('26.') >= 0; })()`));
    ok('「回今天」收在日期牌这一行里',
      await ev(`(function(){ var b=document.querySelector('#dsBack'); return !!b && !!b.closest('.pf-daynav'); })()`));
    await ev(`document.querySelector('.pf-daynav [data-act=prev]').click()`);
    await sleep(180);
    ok('翻走之后「回今天」不另占一行（仍在日期牌里、比箭头矮）',
      await ev(`(function(){
        var b=document.querySelector('#dsBack');
        if (!b || !b.closest('.pf-daynav')) return false;
        if (b.style.display === 'none') return false;
        return b.getBoundingClientRect().height < 30;
      })()`));
    await ev(`document.querySelector('#dsBack').click()`);
    await sleep(120);
    ok('纪念日空态收成一行（比大卡矮一半以上）',
      await ev(`(function(){
        var b=document.querySelector('.an-empty-line');
        if (!b) return false;
        return b.getBoundingClientRect().height < 44 && !document.querySelector('.an-empty .pf-empty-ico');
      })()`));
    /* 今天那句抽到了就是「回 一 句」，抽不到才是「写 一 句」——两种都算入口，
       别再钉死空态（2026-12-04 起每天会先把那句抽出来）。 */
    ok('当日留言给出入口（空态「写一句」／有题「回一句」）',
      await ev(`(function(){
        var b=document.querySelector('#dsDaily .ds-dmgo');
        if (!b) return false;
        var t=b.textContent.replace(/\\s/g,'');
        return t === '写一句' || t === '回一句';
      })()`));

    /* ---- 5 指定「在一起」 ---- */
    await ev(`document.querySelector('#dsAnnEmpty').click()`);
    await sleep(220);
    ok('表单里有「当作这一位的在一起纪念日」这枚勾选',
      await ev(`!!document.querySelector('#anMain')`));
    await ev(`(function(){
      document.querySelector('#anName').value = '在一起';
      document.querySelector('#anDate').value = '2026-11-20';
      document.querySelector('#anMain').checked = true;
      document.querySelector('#anSave').click();
      return 1;
    })()`);
    await sleep(300);
    /* 签上写「每日」而不是「在一起」：名字本身常就叫「在一起」，两处同字会读成复读。 */
    ok('卡片上有「每日」小签（标明这条每天进聊天）',
      await ev(`(function(){ var t=document.querySelector('.an-card .an-tag'); return !!t && t.textContent === '每日'; })()`));
    ok('锚点落账（annivMain 指向这一天）',
      await ev(`(function(){ var a=XZ.annivMain(); return !!a && a.date === '2026-11-20' && a.main === true; })()`));
    /* 再设第二条并勾上：锚点必须互斥，只留最后这一条 */
    await ev(`document.querySelector('#dsAnnAdd').click()`);
    await sleep(200);
    await ev(`(function(){
      document.querySelector('#anName').value = '认识';
      document.querySelector('#anDate').value = '2026-10-01';
      document.querySelector('#anMain').checked = true;
      document.querySelector('#anSave').click();
      return 1;
    })()`);
    await sleep(300);
    ok('锚点互斥：勾了第二条，只剩一条 main',
      await ev(`(function(){
        var l = XZ.annivOf();
        var mains = l.filter(function(a){ return a.main; });
        return mains.length === 1 && mains[0].name === '认识';
      })()`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* ---- 6 每天一条系统消息 ---- */
    const nBefore = await ev(`XZ.chat('c0').msgs.length`);
    await ev(`XZ.annivTick()`);
    ok('在一起第 N 天落进聊天（system，文案对）',
      await ev(`(function(){
        var m = XZ.chat('c0').msgs;
        var l = m[m.length-1];
        return m.length === ${nBefore} + 1 && l.from === 'system' &&
               /在一起第 \\d+ 天/.test(l.text) && /26\\.10\\.01|26\\.10\\.01/.test(l.text);
      })()`.replace('26\\.10\\.01|26\\.10\\.01', '26\\.10\\.01')));
    const nAfterOne = await ev(`XZ.chat('c0').msgs.length`);
    await ev(`XZ.annivTick()`);
    ok('同一天调两次只发一条',
      await ev(`XZ.chat('c0').msgs.length === ${nAfterOne}`));
    ok('日期账落在本机（annivSaidByCid 有今天）',
      await ev(`(function(){
        var s = XZ.data.annivSaidByCid || {};
        return s['c0'] === new Date().toDateString();
      })()`));

    /* ---- 6b 每天一张：没先回也要有 ---- */
    await ev(`(function(){
      var e = XZ.dailyEntry(new Date().toDateString(), 'c0');
      e.cardAt = 0; e.cardMsg = ''; e.mine = ''; e.ta = ''; e.taDone = false; e.taAt = 0;
      var m = XZ.chat('c0').msgs;
      for (var i = m.length - 1; i >= 0; i--) if (m[i] && m[i].kind === 'daily') m.splice(i, 1);
      XZ.save(); return 1;
    })()`);
    const nNoRep = await ev(`XZ.chat('c0').msgs.length`);
    const dbg = await ev(`(function(){
      var e = XZ.dailyEntry(new Date().toDateString(), 'c0');
      var r = XZ.dailyCardTick();
      return { sent: r, text: e.text || '', cardAt: e.cardAt || '', n: XZ.chat('c0').msgs.length,
               contacts: (XZ.contacts()||[]).map(function(c){return c.id;}).join(','),
               n0: ${nNoRep} };
    })()`);
    if (!dbg.sent) console.log('    [dbg] ' + JSON.stringify(dbg));
    ok('没先回也收到今天那张留言卡（每天一张）',
      await ev(`(function(){
        var m = XZ.chat('c0').msgs;
        if (m.length !== ${nNoRep} + 1) return false;
        var l = m[m.length-1];
        return l.kind === 'daily' && !!l.daily && !!l.daily.text && l.daily.mine === '';
      })()`));
    const nCard = await ev(`XZ.chat('c0').msgs.length`);
    await ev(`XZ.dailyCardTick()`);
    ok('同一天再跑一拍不再发第二张',
      await ev(`XZ.chat('c0').msgs.length === ${nCard}`));

    /* ---- 7 留言卡 ---- */
    await ev(`(function(){
      var e = XZ.dailyEntry(new Date().toDateString(), 'c0');
      e.text = '今天想早点睡。';
      e.mine = '我也是。';
      e.ta = '那就一起睡。';
      e.taDone = false;
      e.taAt = Date.now() - 1000;
      XZ.save();
      return 1;
    })()`);
    await ev(`XZ.dailyTick()`);
    ok('到点递的这条带 daily 载荷（题／我回的／TA 接的）',
      await ev(`(function(){
        var m = XZ.chat('c0').msgs;
        var l = m[m.length-1];
        /* 题（daily.text）是当天抽的那句，测试里可能被 dailyEnsure 换过——
           只验结构与非空，别钉死某一句话。 */
        return l.kind === 'daily' && !!l.daily &&
               !!l.daily.text && l.daily.mine === '我也是。' &&
               l.daily.ta === l.text && !!l.daily.ta;
      })()`));
    await nav('#/home');
    await sleep(500);
    ok('聊天里画出来的是留言卡（.dmc-card）',
      await ev(`document.querySelectorAll('.dmc-card').length === 1`));
    /* 2026-12-04 用户圈图第三问：「卡片里时间重复」——抬头右上一枚日子、
       落款又一枚，一页纸上同一个日期长了两遍。现在只留落款那一枚。
       ⚠ 反向对照：抬头那枚 dmc-day 必须退场（不是靠 CSS 藏起来）。 */
    ok('卡里日子只印一次（抬头不再与落款重复）',
      await ev(`(function(){
        var c = document.querySelector('.dmc-card');
        if (!c) return false;
        if (c.querySelector('.dmc-day')) return false;
        var m = XZ.chat('c0').msgs, card = null;
        for (var i = m.length - 1; i >= 0; i--) {
          if (m[i] && m[i].kind === 'daily' && m[i].daily) { card = m[i]; break; }
        }
        if (!card) return false;
        return c.querySelectorAll('.dmc-sign').length === 1;
      })()`));
    /* 2026-12-04 用户圈图两问：外面为什么还有白色外框、里面为什么重复一遍。
       ⚠ 2026-12-08 外层类名由 `msg daily` 改成 `msg dmc-msg`（`.daily` 那组通用纸卡
       规则撞进来会把这张卡裁成椭圆——见 css/muse-views.css `.msg.dmc-msg` 注释）。 */
    ok('卡外没有气泡那层白框（透明底 / 无描边 / 无浮影 / 不裁切）',
      await ev(`(function(){
        var el = document.querySelector('.msg.dmc-msg');
        if (!el) return false;
        var cs = getComputedStyle(el);
        return cs.backgroundColor === 'rgba(0, 0, 0, 0)' &&
               parseFloat(cs.borderTopWidth) === 0 &&
               (cs.boxShadow === 'none' || cs.boxShadow === '') &&
               cs.overflow === 'visible' &&
               parseFloat(cs.borderTopLeftRadius) === 0;
      })()`));
    ok('还没回时那句只印一遍（题与正文不重复）',
      await ev(`(function(){
        var c = document.querySelector('.dmc-card');
        if (!c) return false;
        var body = c.querySelector('.dmc-a');
        if (!body || !body.textContent.trim()) return false;
        var all = c.textContent, s = body.textContent.trim(), n = 0, i = -1;
        while ((i = all.indexOf(s, i + 1)) >= 0) n++;
        return n === 1;
      })()`));
    ok('卡里三段都在：题／我回的／TA 接的',
      await ev(`(function(){
        var c = document.querySelector('.dmc-card');
        if (!c) return false;
        var m = XZ.chat('c0').msgs, card = null;
        for (var i = m.length - 1; i >= 0; i--) {
          if (m[i] && m[i].kind === 'daily' && m[i].daily) { card = m[i]; break; }
        }
        if (!card) return false;
        var t = c.textContent;
        /* 题与 TA 那句都可能被当天重新抽过，按载荷里的真值比，别钉死某句话。 */
        return t.indexOf('我也是') >= 0 && !!card.daily.ta &&
               t.indexOf(card.daily.ta) >= 0 &&
               (!card.daily.text || t.indexOf(card.daily.text) >= 0);
      })()`));
    /* 反向对照：抹掉 daily 载荷 → 必须退回文字气泡 */
    await ev(`(function(){
      var m = XZ.chat('c0').msgs;
      for (var i = m.length - 1; i >= 0; i--) {
        if (m[i].kind === 'daily') { delete m[i].daily; break; }
      }
      XZ.save();
      return 1;
    })()`);
    await nav('#/home');
    await sleep(500);
    ok('【反向对照】没有 daily 载荷就不画卡（退回文字气泡）',
      await ev(`document.querySelectorAll('.dmc-card').length === 0`));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
