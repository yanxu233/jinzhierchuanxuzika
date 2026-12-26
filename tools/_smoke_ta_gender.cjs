/* ===========================================================
   _smoke_ta_gender.cjs — 称呼（性别，2026-11-18）带反向对照
   跑法：node tools/_smoke_ta_gender.cjs（自起 8773 server）

   量这些：
   1. 默认没设置：XZ.taWord() === 'TA'，抽屉副标题写的是中性 TA。
   2. 编辑面板里有三枚称呼胶囊，默认落在「不设置（TA）」。
   3. 选「她」存下 → 存档 contacts[0].gender === 'she'，XZ.taWord() === '她'。
   4. 站内文案跟着换：抽屉「回复设置」副标（TA 做什么你说了算 → 她做什么你说了算）/ 回复设置那行 / 随手抽那枚（「想收到的话」）。
   5. 正文一个字都不动：自己发的那条「TA 说他明天到」在气泡里、抽屉列表预览里都原样。
   6. 「这句是解释口径的」那段 hint 不许被换（data-ta-skip）。
   7. 反向对照 a：设回「不设置」→ 屏上必须退回 TA（证明前面的「她」不是写死的）。
   8. 反向对照 b：新建一位点「他」→ 新联系人 gender === 'he'，切过去 taWord() === '他'。
   9. 老档（contacts 上没有 gender 这一格）加载后不炸、按没设置算。
  10. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8773;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ta-gender-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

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
    const page = (list || []).find(t => t.type === 'page');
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
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const openDrawerSubs = async () => {
      await ev(`XZ.openDrawer()`); await sleep(280);
      const subs = await ev(`[...document.querySelectorAll('.drawer-item small')].map(x => x.textContent)`);
      await ev(`XZ.closeDrawer()`); await sleep(120);
      return subs || [];
    };
    /* 2026-11-19 字卡抽屉回到聊天就地（#cdPanel，paneCards 经 XZ.cdPaneMount 挂载）。
       抽控行是短 chip（「想收到的」…里没有 TA）——这里守「chip 不受称呼影响」，
       称呼跟着走的那部分在「请 TA 抽一屉」等屉内文案上，另测。 */
    const openCd = async () => {
      if (await ev(`location.hash.indexOf('#/home') !== 0`).catch(() => false)) {
        await ev(`location.hash = '#/home'`);
        for (let i = 0; i < 40; i++) {
          if (await ev(`!!document.querySelector('.view.cx')`).catch(() => false)) break;
          await sleep(150);
        }
      }
      const open = await ev(`(function(){var p=document.querySelector('#cdPanel'); return !!p && !p.hidden;})()`);
      if (open) return;
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(!b) return false; b.click(); return true;})()`);
      await sleep(300);
    };
    const cdLabel = () => ev(`(document.querySelector('#cdPanel [data-act="cd-draw"][data-kind="wish"]') || {}).textContent || ''`);

    console.log('\n=== 称呼（性别）===');
    await nav();

    /* -- 干净存档：一位、没设置、一条我方消息里带 TA/他 -- */
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id:'c0', name:'宝宝', sign:'', avatar:'', gender:'' }];
      raw.activeChat = 'c0';
      raw.chats = { c0: { id:'c0', msgs:[{ id:'m1', from:'me', text:'TA 说他明天到', t: Date.now(), date: new Date().toDateString() }] } };
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();

    ok('默认没设置 → 称呼是中性 TA', (await ev(`XZ.taWord()`)) === 'TA');
    const subs0 = await openDrawerSubs();
    ok('默认抽屉副标题写的是 TA', subs0.some(s => s.indexOf('TA 做什么') >= 0), JSON.stringify(subs0.slice(0, 3)));

    /* 1. 编辑面板三枚胶囊 */
    await ev(`XZ.openContactEditor('c0')`); await sleep(320);
    const chips = await ev(`[...document.querySelectorAll('#cdGender [data-ta-gender]')].map(b => (b.dataset.taGender || '-') + ':' + b.classList.contains('on'))`);
    ok('编辑面板有三枚称呼胶囊（他／她／不设置）', Array.isArray(chips) && chips.length === 3, JSON.stringify(chips));
    ok('默认落在「不设置」那一枚', Array.isArray(chips) && chips.indexOf('-:true') >= 0, JSON.stringify(chips));
    ok('解释口径那句 hint 没被换（data-ta-skip）',
      await ev(`(document.querySelector('#cdGender + .hint').textContent.indexOf('站内写「TA」') >= 0)`));

    /* 2. 选「她」存下 */
    await ev(`document.querySelector('#cdGender [data-ta-gender="she"]').click(); document.querySelector('#cdSave').click()`);
    await sleep(600);
    ok('存下来：联系人 gender === she', (await ev(`XZ.contact('c0').gender`)) === 'she');
    ok('取词跟着走：taWord() === 她', (await ev(`XZ.taWord()`)) === '她');

    const subs1 = await openDrawerSubs();
    ok('抽屉副标题换成「她做什么」', subs1.some(s => s.indexOf('她做什么') >= 0), JSON.stringify(subs1.slice(0, 3)));

    await openCd();
    /* 抽控行 2026-11-19 三改后是短 chip，不再写称呼——断言改守「chip 不受称呼影响」。
       屉内文案（谁抽的等）才继续跟称呼走，那部分在抽屉视图里另测。 */
    ok('抽控行改成短 chip，设了称呼也不变（「随手抽几张 TA」那半截已退役）',
      (await cdLabel()) === '想收到的', JSON.stringify(await cdLabel()));
    await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b) b.click(); return true;})()`); await sleep(250);

    const rowText = await ev(`(function(){ XZ.openReplySettings(); return 1; })()`);
    await sleep(320);
    const replyTxt = await ev(`[...document.querySelectorAll('.ov .row .k')].map(k => k.textContent).join(' | ')`);
    ok('回复设置里那句说明跟着换成「她一条回话」', String(replyTxt).indexOf('她一条回话') >= 0, String(replyTxt).slice(0, 80));
    await ev(`XZ.closeSheet()`); await sleep(150);

    /* 3. 正文一个字都不动 */
    ok('自己发的那条消息在气泡里原样（TA 说他明天到）',
      await ev(`document.querySelector('#chatScroll .msg-bubble').textContent === 'TA 说他明天到'`));
    await ev(`XZ.openDrawer('contacts')`); await sleep(320);
    ok('抽屉联系人列表预览是最新一条称呼系统行，旧正文仍在账里没被改字',
      await ev(`(document.querySelector('.c-sub').textContent || '') === '你把「宝宝」的称呼改成了「她」'`) &&
      await ev(`(XZ.chat('c0').msgs || []).some(function(m){ return m.from === 'me' && m.text === 'TA 说他明天到'; })`),
      JSON.stringify(await ev(`(document.querySelector('.c-sub') || {}).textContent`)));
    await ev(`XZ.closeDrawer()`); await sleep(150);

    /* ---- 反向对照 a：设回不设置 → 必须退回 TA ---- */
    await ev(`XZ.setContact('c0', { gender: '' })`); await sleep(400);
    const subs2 = await openDrawerSubs();
    ok('【反向对照】设回「不设置」后屏上退回中性 TA',
      (await ev(`XZ.taWord()`)) === 'TA' && subs2.some(s => s.indexOf('TA 做什么') >= 0),
      JSON.stringify(subs2.slice(0, 3)));
    await openCd();
    ok('【反向对照】退回 TA 后短 chip 依旧不变（称呼不再挂在抽控行上）',
      (await cdLabel()) === '想收到的', JSON.stringify(await cdLabel()));
    await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="cards"]'); if(b) b.click(); return true;})()`); await sleep(250);

    /* ---- 反向对照 b：新建一位点「他」 ---- */
    await ev(`XZ.openContactEditor(null)`); await sleep(320);
    const newChips = await ev(`[...document.querySelectorAll('#cdGender [data-ta-gender]')].map(b => (b.dataset.taGender || '-') + ':' + b.classList.contains('on'))`);
    ok('新建面板默认也落在「不设置」', Array.isArray(newChips) && newChips.indexOf('-:true') >= 0, JSON.stringify(newChips));
    await ev(`document.querySelector('#cdName').value = '阿蓝'; document.querySelector('#cdGender [data-ta-gender="he"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#cdSave').click()`); await sleep(700);
    ok('新建那位存下了 gender === he',
      (await ev(`XZ.contacts().map(c => c.gender).join(',')`)).indexOf('he') >= 0,
      JSON.stringify(await ev(`XZ.contacts().map(c => c.name + '/' + c.gender)`)));
    ok('切到新建这一位后 taWord() === 他', (await ev(`XZ.taWord()`)) === '他');

    /* 4. 老档没有 gender 这一格 */
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      raw.contacts = raw.contacts.map(function(c){ delete c.gender; return c; });
      raw.activeChat = raw.contacts[0].id;
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    ok('老档（contacts 无 gender）加载后不炸、按没设置算',
      (await ev(`XZ.taWord()`)) === 'TA' && (await ev(`XZ.contact('c0').gender`)) === '');

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
