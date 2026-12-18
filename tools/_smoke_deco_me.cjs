/* ===========================================================
   _smoke_deco_me.cjs — 装扮权限三改（2026-11-19）：页签 + TA 换「我」 + 气泡 CSS 方案
   跑法：先 python -m http.server 8766，再 node tools/_smoke_deco_me.cjs

   A 界面：顶部三枚页签；「我 的」页有头像/昵称两池与授权开关；「气泡 · 背景」
     页有自定义 CSS 方案池与录入表单；TA 头像文件口 multiple。
   B 页签：切到「我 的」后 xz:data 重画还停在原页。
   C TA 换我：meNick 池点一张 → meOf.name 变；meAva 批量两张 → 池 +2、都是 idb: 钥匙。
   D 掷签：decoChange force meNick → me.name 换成池里另一句、聊天留一行 system。
   E 气泡方案：decoBubAdd 两套 → 上墙 <style> 带 .cx 作用域；force bub → at 换；
     再点同一格 → 退回色板（at=-1、style 清空）。
   F 回归：setContact({me}) 手改昵称 → meNick.at 脱钩；TA 的 ava 池不牵连。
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
const PROFILE = path.join(os.tmpdir(), 'xz-decome-' + Date.now());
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
    const page = (list || []).find(t => t.type === 'page' && (/^about:blank/.test(t.url || '') || !/^(chrome|devtools)/.test(t.url || '')));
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

    const openPanel = async () => {
      await ev(`XZ.openDecoPanel()`);
      for (let i = 0; i < 40; i++) {
        /* 2026-12-01：子页签撤了（三段一列），等头像池出现就算开好了 */
        if (await ev(`!!document.querySelector('#dkAvaPool')`)) { await sleep(200); return; }
        await sleep(150);
      }
      throw new Error('装扮面板没开出来');
    };
    const closePanel = async () => { await ev(`XZ.closeSheet()`); await sleep(250); };
    /* 三段一列之后没有子页签要切；留着这个名字只为不改下面的调用（点不到就是空转） */
    const gotoTab = async (k) => {
      await ev(`(function(){ var b = document.querySelector('.dk-tab[data-tab="${k}"]'); if (b) b.click(); })()`);
      await sleep(200);
    };

    const PNG1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    /* 内容去重写进后两张图必须真的不同（旧版这里两次都用 PNG1，会被去重挡住）。 */
    const PNG2 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
    await ev(`
      window.__mkFile = function(name, b64){
        var s = atob(b64 || '${PNG1}'); var arr = new Uint8Array(s.length);
        for (var i=0;i<s.length;i++) arr[i]=s.charCodeAt(i);
        return new File([arr], name, {type:'image/png'});
      };
      window.__stuff = function(sel, files){
        var input = document.querySelector(sel);
        var dt = new DataTransfer();
        files.forEach(function(f){ dt.items.add(f); });
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
      };
    `);

    console.log('\nA 界面');
    await openPanel();
    ok('默认停在「TA 的」页（有 TA 头像池）', await ev(`!!document.querySelector('#dkAvaPool')`));
    ok('TA 头像文件口 multiple', await ev(`document.querySelector('#dkAvaFile').getAttribute('multiple') !== null`));
    /* 2026-12-01：第三层页签撤了——三段（TA 的 / 我 / 气泡·背景）一列铺开，
       所以「我」与「气泡」的节点一直都在，反向改成「没有 .dk-tab、池子一个不少」。 */
    ok('「我」的节点也在同一页（不再是另一个页签）', await ev(`!!document.querySelector('#dkMeAvaPool')`));
    await gotoTab('me');
    ok('「我 的」两池与授权开关都在', await ev(
      `!!document.querySelector('#dkMeAvaPool') && !!document.querySelector('#dkMeNickPool') && !!document.querySelector('#dkMeAvaOn') && !!document.querySelector('#dkMeNickOn')`));
    ok('授权开关文案「给我换」', await ev(
      `!!Array.from(document.querySelectorAll('.dk-perm')).find(l => l.textContent.indexOf('给我换') >= 0)`));
    ok('我·头像文件口 multiple', await ev(`document.querySelector('#dkMeAvaFile').getAttribute('multiple') !== null`));
    await gotoTab('bub');
    ok('气泡那段的 CSS 方案池与录入表单在', await ev(
      `!!document.querySelector('#dkBubCssPool') && !!document.querySelector('#dkBubCssIn') && !!document.querySelector('#dkBubCssAdd') && !!document.querySelector('#dkBubNameIn')`));
    ok('色板与背景也同一列', await ev(`!!document.querySelector('#dkBubTa') && !!document.querySelector('#dkBgPool')`));
    ok('没有第三层页签（.dk-tab / .dk-tabs 都是 0）', await ev(
      `document.querySelectorAll('#dkWrap .dk-tab').length === 0 && !document.querySelector('#dkWrap .dk-tabs')`));
    /* xz:data 重画不把页面打回顶部：六段重画后仍都在，滚动位置不被写回 */
    await ev(`document.querySelector('.sheet-bd').scrollTop = 260`);
    await ev(`XZ.touch()`);
    await sleep(400);
    const afterPaint = await ev(`(()=>({ava:!!document.querySelector('#dkAvaPool'),me:!!document.querySelector('#dkMeAvaPool'),
      bub:!!document.querySelector('#dkBubTa'),bg:!!document.querySelector('#dkBgPool')}))()`);
    ok('重画后四段仍都在（不再被页签切走）', !!afterPaint && afterPaint.ava && afterPaint.me && afterPaint.bub && afterPaint.bg, afterPaint);
    await closePanel();

    console.log('\nC TA 换我（池子点选 + 批量）');
    await openPanel();
    await gotoTab('me');
    await ev(`__stuff('#dkMeAvaFile', [__mkFile('m1.png', '${PNG1}'), __mkFile('m2.png', '${PNG2}')])`);
    let meAvaN = 0;
    for (let i = 0; i < 40; i++) {
      meAvaN = await ev(`XZ.decoOf(XZ.contactId()).meAva.pool.length`);
      if (meAvaN >= 2) break;
      await sleep(250);
    }
    ok('我的头像两张批量进池', meAvaN === 2, String(meAvaN));
    ok('进的都是 idb: 钥匙', await ev(`XZ.decoOf(XZ.contactId()).meAva.pool.slice(0,2).every(v => v.indexOf('idb:') === 0)`));
    await ev(`(function(){ var b = document.querySelector('#dkMeNickIn'); b.value = '小序'; document.querySelector('#dkMeNickAdd').click(); })()`);
    await sleep(300);
    ok('昵称进了池子', await ev(`XZ.decoOf(XZ.contactId()).meNick.pool.indexOf('小序') >= 0`));
    /* 点池子里的格子＝现在就给我用 */
    await ev(`(function(){ var b = document.querySelector('#dkMeNickPool .dk-use'); b.click(); })()`);
    await sleep(300);
    ok('点一张＝meOf.name 当场变', await ev(`XZ.meOf(XZ.contactId()).name === '小序'`), await ev(`XZ.meOf(XZ.contactId()).name`));
    await closePanel();

    console.log('\nD 掷签（decoChange force）');
    /* 逐项授权出厂关：先开「给我换」这枚，掷签才够得着 meNick。 */
    await ev(`XZ.decoOf(XZ.contactId()).meNick.on = true`);
    await ev(`XZ.decoPoolAdd(XZ.contactId(), 'meNick', '阿澈')`);
    await sleep(200);
    await ev(`XZ.decoUse(XZ.contactId(), 'meNick', 0)`);
    await sleep(200);
    const r = await ev(`(async function(){
      var cid = XZ.contactId();
      var before = XZ.meOf(cid).name;
      var sysN0 = (XZ.chat(cid).msgs || []).filter(function(m){ return m.from === 'system'; }).length;
      var item = await XZ.decoChange(cid, 'meNick');
      var sysN1 = (XZ.chat(cid).msgs || []).filter(function(m){ return m.from === 'system'; }).length;
      return { item: item, before: before, after: XZ.meOf(cid).name, sys: sysN1 - sysN0 };
    })()`);
    ok('force meNick 掷中且换了名字', r.item === 'meNick' && r.after && r.after !== r.before, JSON.stringify(r));
    ok('聊天里留了一行 system', r.sys === 1);
    ok('镜像落在 contacts[i].me', await ev(`(XZ.contact(XZ.contactId()).me || {}).name === ${JSON.stringify(r.after)}`));
    await closePanel();

    console.log('\nE 气泡 CSS 方案');
    await openPanel();
    await gotoTab('bub');
    await ev(`document.querySelector('#dkBubCssIn').value = '.msg-bubble{border-radius:22px;background:#eef6ff}\\n.msg.msg-out .msg-bubble{background:#ffeef0}'`);
    await ev(`document.querySelector('#dkBubNameIn').value = '淡蓝'`);
    await ev(`document.querySelector('#dkBubCssAdd').click()`);
    await sleep(250);
    await ev(`document.querySelector('#dkBubCssIn').value = '.msg-bubble{border:2px solid #999}'`);
    await ev(`document.querySelector('#dkBubNameIn').value = '描边'`);
    await ev(`document.querySelector('#dkBubCssAdd').click()`);
    await sleep(250);
    ok('两套方案进池（新在前）', await ev(`XZ.decoOf(XZ.contactId()).bub.pool.length === 2 && XZ.decoOf(XZ.contactId()).bub.pool[0].n === '描边'`));
    ok('方案格摆上来了', await ev(`document.querySelectorAll('#dkBubCssPool .dk-cell').length === 2`));
    /* 点第一格（描边）＝现在就用；at=-1 时 style 本来就该是空的，先点再验作用域 */
    await ev(`(function(){ var b = document.querySelector('#dkBubCssPool .dk-use'); b.click(); })()`);
    await sleep(250);
    ok('点方案＝at 指向它', await ev(`XZ.decoOf(XZ.contactId()).bub.at === 0`));
    await ev(`XZ.bubCssApply(XZ.contactId())`);
    const st0 = await ev(`(document.getElementById('xzBubCss') || {}).textContent || ''`);
    /* 2026-12-04 起上墙是两条：.cx 作用域＋ Web 浮窗 #xzWebFloat 同款（浮窗页共用气泡方案）。 */
    ok('上墙的 CSS 带 .cx 作用域',
      st0 === '.cx .msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)){border:2px solid #999}\n#xzWebFloat .msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)){border:2px solid #999}', JSON.stringify(st0));
    /* 掷签要在开了「允许」后才够得着 bub */
    await ev(`XZ.decoOf(XZ.contactId()).bub.on = true`);
    const rr = await ev(`(async function(){
      var item = await XZ.decoChange(XZ.contactId(), 'bub');
      return { item: item, at: XZ.decoOf(XZ.contactId()).bub.at };
    })()`);
    ok('force bub 在方案间随机切', rr.item === 'bub' && rr.at >= 0 && rr.at !== 0, JSON.stringify(rr));
    ok('上墙内容跟着换（两条规则都带 .cx）', await ev(
      `(function(){ var t = document.getElementById('xzBubCss').textContent || ''; return t.indexOf('.cx .msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)){border-radius:22px') >= 0 && t.indexOf('.cx .msg.msg-out .msg-bubble') >= 0; })()`));
    /* 再点「正在用的」那格＝退回色板 */
    await ev(`(function(){ var b = document.querySelector('#dkBubCssPool .dk-cell.sel .dk-use'); b.click(); })()`);
    await sleep(250);
    ok('再点在用的方案＝退回色板（at=-1）', await ev(`XZ.decoOf(XZ.contactId()).bub.at === -1`));
    ok('style 清空', await ev(`(document.getElementById('xzBubCss').textContent || '') === ''`));
    /* 删方案不把 at 弄成野下标 */
    await ev(`XZ.decoUse(XZ.contactId(), 'bub', 1)`);
    await sleep(150);
    await ev(`XZ.decoPoolDel(XZ.contactId(), 'bub', 0)`);
    ok('删掉在用前面的方案 → at 回落合法', await ev(`XZ.decoOf(XZ.contactId()).bub.at === 0`), await ev(`XZ.decoOf(XZ.contactId()).bub.at`));
    /* 旧格式迁移（2026-11-21 气泡改名）：存量方案里写着 .bub / --me-bg 这批旧名字的，
       重新 load 时当场改写（XZ.migrateBubCss，幂等），方案本身不失效。
       ⚠ 用 XZ.flush() 不是 XZ.save()——后者是 120ms 防抖，紧接着 load 会读回旧档。 */
    const mig = await ev(`(function(){
      var cid = XZ.contactId();
      var d = XZ.decoOf(cid);
      d.bub.pool.push({ n: '旧格式', css: '.bub{border-radius:9px}.msg.mine .bub{color:#123456;background:var(--me-bg)}' });
      XZ.flush();
      XZ.load();
      var pool = XZ.decoOf(cid).bub.pool;
      var hit = null;
      pool.forEach(function (s) { if (s && s.n === '旧格式') hit = s; });
      return { n: pool.length, css: hit ? hit.css : '' };
    })()`);
    ok('旧类名/旧变量在 load 时自动迁移（.bub→.msg-bubble、.msg.mine→.msg.msg-out、--me-bg→--msg-out-bg）',
      mig && mig.css.indexOf('.msg-bubble{border-radius:9px}') >= 0 &&
      mig.css.indexOf('.msg.msg-out .msg-bubble{color:#123456;background:var(--msg-out-bg)}') >= 0 &&
      mig.css.indexOf('.bub') < 0, JSON.stringify(mig));
    await closePanel();

    console.log('\nF 回归');
    await ev(`XZ.decoPoolAdd(XZ.contactId(), 'meNick', '再一个')`);
    await ev(`XZ.decoUse(XZ.contactId(), 'meNick', 0)`);
    await sleep(200);
    const at0 = await ev(`XZ.decoOf(XZ.contactId()).meNick.at`);
    await ev(`XZ.setContact(XZ.contactId(), { me: { name: '手改的', avatar: XZ.meOf(XZ.contactId()).avatar } })`);
    ok('手改我的昵称＝meNick.at 脱钩', await ev(`XZ.decoOf(XZ.contactId()).meNick.at === ''`), String(at0));
    await ev(`XZ.decoPoolAdd(XZ.contactId(), 'ava', 'data:image/png;base64,${PNG1}')`);
    const taAt = await ev(`(XZ.decoOf(XZ.contactId()).ava.at || '')`);
    await ev(`XZ.setContact(XZ.contactId(), { me: { name: '再改', avatar: '' } })`);
    ok('改「我」不牵连 TA 的头像池', await ev(`(XZ.decoOf(XZ.contactId()).ava.at || '') === ${JSON.stringify(taAt)}`));
    await closePanel();

    console.log('\n异常/报错');
    ok('页面无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具中断  ' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e2) {}
    try { chrome.kill(); } catch (e2) {}
  }
  console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
