/* ===========================================================
   _smoke_mail_v196.cjs — 信箱控制区收敛（2026-11-30）
   用户实报「页面 ui 很杂乱很丑」：旧版控制区五排，列表只剩三行。
   本量具守：
     A 默认三排（标题／六栏／搜索），两枚折叠面板收起；
     B 两枚折叠口真点、互斥、再点收起，面板里全部旧钩子仍在；
     C 收起后列表上移 ≥60px（反向＝展开复刻旧五排量得到差距）；
     D 六栏是文字页签＋2px 下划墨线（反向＝旧胶囊形态能被抓到）；
     E 读信底栏一枚墨底主按钮＋三枚文字次级，钩子仍真点得到；
     F 面板里的下拉改值仍参与筛选（功能没回退）；
     G 无横向溢出、无控制台异常、CSS v196 段在。
   跑法：node tools/_smoke_mail_v196.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8891;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mail-v196-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const letterSrc = fs.readFileSync(path.join(ROOT, 'js', 'view-letter.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      fs.mkdirSync(process.env.SHOT_DIR, { recursive: true });
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) fs.writeFileSync(path.join(process.env.SHOT_DIR, name + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    /* 真点：滚动进视口 + elementFromPoint 验命中 + 真派鼠标事件。.click() 不算数。 */
    const tap = async (sel) => {
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el){try{el.scrollIntoView({block:'center',inline:'nearest'})}catch(e){}}return !!el})()`);
      await sleep(150);
      const box = await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null;
        var r=el.getBoundingClientRect(); if(!r.width||!r.height) return null;
        var x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2), t=document.elementFromPoint(x,y);
        return {x:x,y:y,hit:!!(t&&(t===el||el.contains(t)))};
      })()`);
      if (!box || !box.hit) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', buttons: 0, clickCount: 1 });
      return true;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && !!document.querySelector('.view')`);
        if (up) break;
        await sleep(150);
      }
      const go = hash && hash !== '#/home';
      if (go) { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(380); }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view') && (${go ? 'location.hash === ' + JSON.stringify(hash) : 'true'})`);
        if (ready) {
          await sleep(340);
          await ev(`(function(){var s=document.createElement('style');
            s.textContent='.confirm,#boot,.hello-card,.toast-stack{display:none!important}';
            document.head.appendChild(s);return true})()`);
          return;
        }
        await sleep(150);
      }
      throw new Error('页面没就绪：' + hash);
    };

    await nav('#/home');
    await ev(`(function(){
      XZ.data.contacts=[{id:'c0',name:'阿甲',sign:'',avatar:''},{id:'c1',name:'阿乙',sign:'',avatar:''}];
      XZ.data.activeChat='c0';
      XZ.data.chats={c0:{id:'c0',msgs:[]},c1:{id:'c1',msgs:[]}};
      var now=Date.now();
      XZ.data.letters=[
        {id:'P1',from:'ta',kind:'proactive',cid:'c0',text:'甲写来的一封信',t:now-1000,read:false},
        {id:'P2',from:'me',kind:'sent',cid:'c1',text:'我写给乙',t:now-2000,read:true,replyTo:'P1'},
        {id:'P3',from:'ta',kind:'proactive',cid:'c0',text:'很早以前的一封',t:now-40*86400000,read:true}
      ];
      XZ.flush(); XZ.touch(); return true;
    })()`);
    await nav('#/letter');
    await sleep(200);

    /* ========== A 默认三排 ========== */
    console.log('\n[A] 默认三排控件');
    const rows = await ev(`(function(){
      function vis(e){return !!e && !!(e.offsetWidth||e.offsetHeight||e.getClientRects().length)}
      var q=document.querySelector('#ltQ');
      return {hd:vis(document.querySelector('.lt-boxhd')),dir:vis(document.querySelector('#ltDir')),
        q:vis(q&&q.parentNode),fp:vis(document.querySelector('#ltFilterPanel')),mp:vis(document.querySelector('#ltManagePanel'))};
    })()`);
    ok('默认三排：标题／六栏／搜索都在', rows.hd && rows.dir && rows.q, JSON.stringify(rows));
    ok('两枚折叠面板默认收起', !rows.fp && !rows.mp);
    ok('源码里两枚折叠口都在', /id="ltFilterBtn"/.test(letterSrc) && /id="ltManageBtn"/.test(letterSrc));

    /* ========== B 折叠口真点 ========== */
    console.log('\n[B] 折叠口真点、互斥、钩子保留');
    ok('筛选口真点得到', await tap('#ltFilterBtn'));
    await sleep(200);
    ok('筛选面板展开且 aria 同步', await ev(`!document.querySelector('#ltFilterPanel').hidden && document.querySelector('#ltFilterBtn').getAttribute('aria-expanded')==='true'`));
    ok('分册＋三枚下拉都收在筛选面板里', await ev(`['ltWho','ltWhen','ltState','ltGroup'].every(function(id){return !!document.querySelector('#ltFilterPanel #'+id)})`));
    await shot('mail_v196_filter');
    ok('管理口真点得到', await tap('#ltManageBtn'));
    await sleep(200);
    ok('两面板互斥（开管理自动关筛选）', await ev(`!document.querySelector('#ltManagePanel').hidden && document.querySelector('#ltFilterPanel').hidden && document.querySelector('#ltFilterBtn').getAttribute('aria-expanded')==='false'`));
    ok('五枚整理动作都收在管理面板里', await ev(`['ltReadAll','ltBatch','ltExport','ltImport','ltClear'].every(function(id){return !!document.querySelector('#ltManagePanel #'+id)})`));
    await shot('mail_v196_manage');
    ok('再点同一枚就收起', await tap('#ltManageBtn') && await ev(`document.querySelector('#ltManagePanel').hidden && document.querySelector('#ltManageBtn').getAttribute('aria-expanded')==='false'`));

    /* ========== C 列表上移量（反向对照） ========== */
    console.log('\n[C] 收起后一屏多出两行');
    await ev(`(function(){window.scrollTo(0,0);var s=document.querySelector('.lt-scroll');if(s)s.scrollTop=0;return true})()`);
    await sleep(180);
    const topFolded = await ev(`Math.round(document.querySelector('#ltList').getBoundingClientRect().top)`);
    await ev(`document.querySelector('#ltManageBtn').click()`);
    await sleep(220);
    const topOpen = await ev(`Math.round(document.querySelector('#ltList').getBoundingClientRect().top)`);
    ok('收起比展开上移 ≥60px', topOpen - topFolded >= 60, JSON.stringify({ topFolded, topOpen, delta: topOpen - topFolded }));
    ok('反向 · 展开即复刻旧五排（列表被推下去）', topOpen > topFolded);
    /* 两枚面板互斥，展开一面就是从三排变四排——旧版是两面同时摊着共五排 */
    ok('反向 · 展开管理后从三排变四排', await ev(`(function(){
      var sels=['.lt-boxhd','#ltDir','#ltQ','#ltFilterPanel','#ltManagePanel'],n=0;
      sels.forEach(function(q){var e=document.querySelector(q);if(e&&!e.hidden&&(e.offsetWidth||e.offsetHeight))n++});
      return n===4;
    })()`));
    await ev(`document.querySelector('#ltManageBtn').click()`);
    await sleep(200);
    await shot('mail_v196_list');

    /* ========== D 六栏页签形态（v466：玻璃胶囊，不是下划墨线） ========== */
    console.log('[D] 六栏玻璃胶囊页签');
    const tab = await ev(`(function(){
      var bar=document.querySelector('#ltDir'), b=document.querySelector('#ltDir .fchip:not(.on)'), on=document.querySelector('#ltDir .fchip.on');
      var s=getComputedStyle(b), so=getComputedStyle(on), cs=getComputedStyle(bar);
      return {barRadius:cs.borderTopLeftRadius,barBg:cs.backgroundColor,barBW:parseFloat(cs.borderBottomWidth),
        radius:s.borderTopLeftRadius,bw:parseFloat(s.borderBottomWidth),bg:s.backgroundColor,
        onBg:so.backgroundColor,onSh:so.boxShadow,onRadius:so.borderTopLeftRadius,onBW:parseFloat(so.borderBottomWidth),
        onWeight:so.fontWeight,after:getComputedStyle(on,'::after').content};
    })()`);
    const transparent = /rgba\(0,\s*0,\s*0,\s*0\)|transparent/.test(tab.bg);
    ok('六栏页签容器是玻璃胶囊（圆角 999px＋半透底＋发丝描边）', tab.barRadius === '999px' && tab.barBg !== 'rgba(0, 0, 0, 0)' && tab.barBW >= 0.5, JSON.stringify(tab));
    ok('未选钮透明胶囊（圆角 999px、无 2px 下划）', tab.radius === '999px' && transparent && tab.bw === 0, JSON.stringify(tab));
    ok('选中＝浮起白纸胶囊（底色＋影＋圆角 999px），下划墨线退场', tab.onBg !== 'rgba(0, 0, 0, 0)' && tab.onSh !== 'none' && tab.onRadius === '999px' && tab.onBW === 0 && tab.onWeight === '600', JSON.stringify(tab));
    const tabBack = await ev(`(function(){
      var s=document.createElement('style');s.id='xz-oldchip';
      s.textContent='.lt-dir .fchip{border-radius:0!important;border:0!important;border-bottom:2px solid var(--text)!important;background:transparent!important;box-shadow:none!important}';
      document.head.appendChild(s);
      var b=document.querySelector('#ltDir .fchip'), c=getComputedStyle(b), bad=parseFloat(c.borderBottomWidth)===2 && parseFloat(c.borderTopLeftRadius)===0;
      s.remove(); return bad;
    })()`);
    ok('反向 · 旧下划形态能被抓到', tabBack);

    /* ========== E 读信底栏层级 ========== */
    console.log('\n[E] 读信底栏主次层级');
    await tap('.mail-row[data-id="P1"]');
    await sleep(300);
    const foot = await ev(`(function(){
      function g(id){var e=document.getElementById(id);if(!e)return null;var s=getComputedStyle(e);
        return {bg:s.backgroundColor,fg:s.color,fs:s.fontSize};}
      return {reply:g('lfReply'),fav:g('lfFav'),unread:g('lfUnread'),del:g('lfDel')};
    })()`);
    /* rgba(0,0,0,0) 是「透明」不是「墨」——先读 alpha，别拿 rgb 三通道糊弄 */
    const isDark = (c) => {
      const m = String(c || '').match(/[\d.]+/g) || [];
      if (m.length === 4 && +m[3] === 0) return false;
      return m.length >= 3 && +m[0] < 90 && +m[1] < 90 && +m[2] < 90;
    };
    ok('主按钮在、三枚次级在', !!(foot.reply && foot.fav && foot.unread && foot.del), JSON.stringify(foot));
    ok('回一封信是唯一墨底', isDark(foot.reply.bg) && !isDark(foot.fav.bg) && !isDark(foot.unread.bg) && !isDark(foot.del.bg));
    await shot('mail_v196_read');
    ok('标未读仍真点得到（钩子没丢）', await tap('#lfUnread'));
    await sleep(220);
    ok('真点后确实退回未读', await ev(`!!XZ.letterById('P1') && XZ.letterById('P1').read===false`));
    ok('反向 · 墨底只给主按钮（摘掉就判不到）', !isDark(foot.fav.bg));

    /* ========== F 功能没回退 ========== */
    console.log('\n[F] 面板里的下拉仍参与筛选');
    await ev(`(function(){var b=document.querySelector('#ltFilterBtn');if(b)b.click();return true})()`);
    await sleep(200);
    const oldOnly = await ev(`(function(){
      var w=document.querySelector('#ltWhen');w.value='old';w.dispatchEvent(new Event('change',{bubbles:true}));
      return Array.prototype.map.call(document.querySelectorAll('.mail-row'),function(e){return e.dataset.id});
    })()`);
    ok('选「更早」只剩 40 天前那封', oldOnly.length === 1 && oldOnly[0] === 'P3', JSON.stringify(oldOnly));
    const backAll = await ev(`(function(){
      var w=document.querySelector('#ltWhen');w.value='any';w.dispatchEvent(new Event('change',{bubbles:true}));
      return document.querySelectorAll('.mail-row').length;
    })()`);
    ok('复位后三封都回来', backAll === 3, 'n=' + backAll);

    /* ========== G 全局 ========== */
    console.log('\n[G] 全局守卫');
    ok('CSS v196 段在（只加不删）', /v196 · 信箱控制区收敛/.test(cssSrc));
    ok('全程无横向溢出', await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth===0`));
    ok('全程无控制台异常', errors.length === 0, errors.join(' | '));

  } catch (e) {
    fail++; console.log('  FAIL  运行异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
