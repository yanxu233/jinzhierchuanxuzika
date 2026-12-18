/* 验收图：聊天留言卡两形态 ＋ 字卡库占比行/面板 ＋ 翻日历空态与纪念日（2026-12-04 重建）
   （旧脚本被误清空，按原截图清单重写；截图前先摘开屏/公告/更新层并等淡出走完。） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8797, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shot-anniv-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && new RegExp('127\\.0\\.0\\.1:' + PORT).test(t.url || '')) || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (m) => { const x = JSON.parse(m.data); if (x.id && waits.has(x.id)) { waits.get(x.id)(x); waits.delete(x.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const m = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (m.result && m.result.exceptionDetails) throw new Error('JS ' + JSON.stringify(m.result.exceptionDetails.text));
      return m.result && m.result.result && m.result.result.value;
    };
    const shot = async (name) => {
      /* 截图前清浮层：开屏淡出 450~700ms 没走完会截到半透明窗壳；
         本地版本落后线上时「发现新版本」层会盖住整屏。 */
      await ev(`(function(){
        document.querySelectorAll('.hello').forEach(function(n){ if(n.parentNode) n.parentNode.removeChild(n); });
        document.querySelectorAll('[class^="xz-upd"]').forEach(function(n){ if(n.parentNode) n.parentNode.removeChild(n); });
        try{ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); }catch(e){}
        return 1; })()`);
      await sleep(900);
      await ev(`(function(){ var b=document.getElementById('boot'); if (b && b.parentNode) b.parentNode.removeChild(b); return 1; })()`);
      await sleep(120);
      const s = await send('Page.captureScreenshot', { format: 'png' });
      if (s.result && s.result.data) {
        fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(s.result.data, 'base64'));
        console.log('出图 ' + name);
      } else console.log('截图失败 ' + name);
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1700);
    await ev(`(function(){ var raw=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      raw.contacts=[{id:'c0',name:'宝宝',sign:'',avatar:'',status:''}]; raw.activeChat='c0';
      raw.dailyByCid={}; raw.dailyLogByCid={}; raw.anniv={}; raw.annivSaidByCid={};
      raw.groups={}; raw.settings=raw.settings||{};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw)); return 1; })()`);
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1600);
    await ev(`(function(){
      var h=document.querySelector('.hello'); if(h) h.remove();
      try { XZ.settingsOf('c0').multiCard = { on: false }; } catch(e) {}
      var g1 = XZ.newGroup({ name: 'M组', category: '主字卡', scope: 'mass' });
      XZ.addCards(g1.id, ['那就一起睡。', '今天想早点睡。', '被子给你留一半。', '窗关好了没。']);
      var g2 = XZ.newGroup({ name: 'P组', category: '颜文字', scope: 'public' });
      XZ.addCards(g2.id, ['(๑•̀ㅂ•́)و', '(￣▽￣)~*', '(・∀・)', 'o(≧v≦)o']);
      var g3 = XZ.newGroup({ name: 'O组', category: 'emoji', scope: 'own', contactId: 'c0' });
      XZ.addCards(g3.id, ['🌙', '🍵', '🧣', '☕']);
      XZ.flush(); return 1; })()`);
    await sleep(400);

    /* ---- 1 聊天：刚发出去、还没回 ---- */
    await ev(`XZ.dailyCardTick()`);
    await ev(`(function(){ var sc=document.querySelector('#chatScroll'); if (sc) sc.scrollTop = sc.scrollHeight; return 1; })()`);
    await sleep(400);
    await shot('_chat_daily_card.png');

    /* ---- 2 聊天：我回过之后（题变引文，TA 接的当正文） ---- */
    await ev(`(function(){
      var e = XZ.dailyEntry(new Date().toDateString(), 'c0');
      e.mine='我也是。'; e.taDone=false; e.taAt=Date.now()-1000; XZ.save(); return 1; })()`);
    await ev(`XZ.dailyTick()`);
    await sleep(700);
    await ev(`(function(){ var sc=document.querySelector('#chatScroll'); if (sc) sc.scrollTop = sc.scrollHeight; return 1; })()`);
    await sleep(400);
    await shot('_chat_daily_card_rep.png');

    /* ---- 3 字卡库：TA 取卡那一行 ---- */
    await ev(`XZ.bookPctSet('c0', { mass: 40, public: 40, own: 20 })`);
    await ev(`(function(){ location.hash = '#/cards'; return 1; })()`);
    await sleep(1100);
    await shot('_lib_pct.png');

    /* ---- 4 调占比面板（三条滑杆 ＋ 可输入的数字框） ---- */
    await ev(`(function(){ var b=document.querySelector('.lib-pctbtn'); if (b) b.click(); return 1; })()`);
    await sleep(500);
    await shot('_lib_pct_sheet.png');
    await ev(`XZ.closeSheet()`);

    /* ---- 5 翻日历：空态 ---- */
    await ev(`(function(){ location.hash = '#/profile'; return 1; })()`);
    await sleep(1100);
    await ev(`(function(){ var b=document.querySelector('[data-act="date"]'); if (b) b.click(); return 1; })()`);
    await sleep(500);
    await shot('_cal_tight.png');
    await ev(`XZ.closeSheet()`);

    /* ---- 6 翻日历：设好「在一起」纪念日 ---- */
    await ev(`(function(){
      var id = XZ.annivAdd('c0', '在一起', '2026-11-20');
      XZ.annivSetMain('c0', id); XZ.save(); return id; })()`);
    await ev(`(function(){ var b=document.querySelector('[data-act="date"]'); if (b) b.click(); return 1; })()`);
    await sleep(500);
    await shot('_cal_anniv_main.png');
    await ev(`XZ.closeSheet()`);
    console.log('done');
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }
  process.exit(0);
})();
