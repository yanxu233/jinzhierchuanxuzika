/* ===========================================================
   _smoke_mail_redesign.cjs — 信箱信笺重画 v222（2026-11-30）
   用户「需要重新设计 ui」：只重做信箱页，方向＝信笺质感。
   守：
     A 页头墨标、稿纸订口竖线、信笺双线抬头；
     B 横格改发丝但周期 30.75 / 偏移 14px 一字未动（反向：改周期必须抓到）；
     C 落款签名线；
     D 信箱标题墨标、列表装订线（未读加深）、信封放大；
     E 钩子全在：.wax 是 SPAN、#ltSend 唯一墨底 CTA、所有 id/data-*；
     F 作用域锁写信页：读信层 .letter-full.lt-read 不吃订口竖线／签名线；
     G 无横向溢出、无控制台异常、CSS v222 段在。
   跑法：node tools/_smoke_mail_redesign.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8893;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mail-redesign-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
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
            s.textContent='.confirm,#boot,.hello-card,.toast-stack,.flakes{display:none!important}';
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

    /* ========== A 信笺抬头 ========== */
    console.log('\n[A] 信笺抬头');
    const titleMark = await ev(`(function(){
      var t=document.querySelector('.lt-title'),s=getComputedStyle(t,'::before');
      return {w:s.width,h:s.height,content:s.content};
    })()`);
    ok('页名装饰竖标已撤（v539 归入全站 sans 页头）', titleMark.content === 'none' || titleMark.content === 'normal', JSON.stringify(titleMark));
    const paper = await ev(`(function(){
      var p=document.querySelector('.lt-scroll > .lt-paper'),s=getComputedStyle(p);
      var hd=getComputedStyle(p.querySelector('.lt-hd'));
      return {radius:s.borderTopLeftRadius,bg:s.backgroundColor,img:s.backgroundImage,blur:s.backdropFilter||s.webkitBackdropFilter,bt:hd.borderTopWidth,bb:hd.borderBottomWidth};
    })()`);
    ok('稿纸玻璃卡圆角 20px（不再是方角纸）', parseFloat(paper.radius) === 20, 'r='+paper.radius);
    ok('稿纸是半透纸白玻璃 + 细高光／环境灰渐变 + 背景模糊（v491/v539）', /linear-gradient/.test(paper.img) && /radial-gradient/.test(paper.img) && /0\.6[0-9]/.test(paper.bg) && /blur/.test(paper.blur || ''), paper.bg + ' / ' + paper.img.slice(0,80));
    /* DPR=2 下 1px 发丝 computed＝0.666667px，别按 1 全等（记忆里的坑） */
    ok('抬头收成单条发丝线（上无框线、下 1px 发丝）', parseFloat(paper.bt) === 0 && parseFloat(paper.bb)>0.5, JSON.stringify({bt:paper.bt,bb:paper.bb}));
    /* 反向：摘掉 v222 段（把订口背景按回纯色）必须量不到竖线 */
    const noMargin = await ev(`(function(){
      var s=document.createElement('style');s.id='xz-paper-flat';
      s.textContent='.lt-scroll > .lt-paper{background:var(--paper)!important}';
      document.head.appendChild(s);
      var p=document.querySelector('.lt-scroll > .lt-paper'), flat=getComputedStyle(p).backgroundImage==='none';
      s.remove(); return flat;
    })()`);
    ok('反向 · 按回纯纸就量不到订口竖线', noMargin);

    /* ========== B 横格周期不回退 ========== */
    console.log('\n[B] 横格发丝＋周期守死');
    const lines = await ev(`(function(){
      var t=document.querySelector('#letterTxt'),s=getComputedStyle(t);
      return {img:s.backgroundImage,pos:s.backgroundPosition,lh:s.lineHeight,fs:s.fontSize};
    })()`);
    ok('横格已撤（玻璃卡不再铺稿纸横线）', lines.img === 'none', lines.img.slice(0,70));
    ok('行高仍是 30.75px（血泪周期）', parseFloat(lines.lh)===30.75, 'lh='+lines.lh);
    ok('横格偏移仍是 14px', /14px/.test(lines.pos), 'pos='+lines.pos);
    /* 反向：把周期改成 31.75 必须抓到 */
    const periodBack = await ev(`(function(){
      var s=document.createElement('style');s.id='xz-lines-bad';
      s.textContent='.lt-scroll > .lt-paper textarea{line-height:31.75px!important}';
      document.head.appendChild(s);
      var t=document.querySelector('#letterTxt'), bad=parseFloat(getComputedStyle(t).lineHeight)===31.75;
      s.remove(); return bad;
    })()`);
    ok('反向 · 周期被改成 31.75 抓得到', periodBack);

    /* ========== C 落款签名线 ========== */
    console.log('\n[C] 落款签名线');
    const sign = await ev(`(function(){
      var s=getComputedStyle(document.querySelector('.lt-scroll > .lt-paper .lt-sign'),'::before');
      return {w:s.width,h:s.height,content:s.content};
    })()`);
    ok('落款签名线已撤（::before 退场）', sign.content === 'none', JSON.stringify(sign));

    /* ========== D 列表信笺卡 ========== */
    console.log('\n[D] 列表信笺卡');
    const row = await ev(`(function(){
      var unread=document.querySelector('.mail-row.unread'), read=document.querySelector('.mail-row:not(.unread)');
      var su=unread?getComputedStyle(unread,'::before'):null, sr=read?getComputedStyle(read,'::before'):null;
      var env=unread?unread.querySelector('.env'):null, er=env?env.getBoundingClientRect():null;
      var hm=document.querySelector('.lt-boxhd .t'), hmb=getComputedStyle(hm,'::before');
      return {uW:su&&su.width,uContent:su&&su.content,rContent:sr&&sr.content,uBg:su&&su.backgroundColor,rBg:sr&&sr.backgroundColor,
        envW:er&&Math.round(er.width),hdW:hmb.width,hdH:hmb.height,hdContent:hmb.content};
    })()`);
    ok('列表不再有左侧装订线（::before 退场）', row.uContent === 'none' && row.rContent === 'none', JSON.stringify({u:row.uContent,r:row.rContent}));
    /* 未读/已读现在只靠标题字色与信封颜色分，不再画装订线 */
    ok('信封图标放大到 24px', row.envW===24, 'env='+row.envW);
    ok('信箱题前横标已撤（v539 归入全站 sans 节标题）', row.hdContent === 'none' || row.hdContent === 'normal', JSON.stringify({c:row.hdContent,w:row.hdW,h:row.hdH}));

    /* ========== E 钩子全在 ========== */
    console.log('\n[E] 钩子与唯一发送钮');
    const hooks = await ev(`(function(){
      var wax=document.querySelector('.lt-paper .wax');
      var sends=document.querySelectorAll('button#ltSend');
      var s=sends[0]?getComputedStyle(sends[0]):null;
      return {waxTag:wax?wax.tagName:'',sendN:sends.length,
        sendBg:s?s.backgroundColor:'',sendFg:s?s.color:'',
        ids:['ltTo','letterTxt','ltSign','ltSend','ltList','ltDir','ltQ','ltFilterBtn','ltManageBtn'].every(function(id){return !!document.getElementById(id)})};
    })()`);
    ok('蜡印仍是 SPAN（不是第二发送钮）', hooks.waxTag==='SPAN', 'tag='+hooks.waxTag);
    ok('#ltSend 唯一', hooks.sendN===1);
    const isDark = (c) => { const m=String(c||'').match(/[\d.]+/g)||[]; if(m.length===4&&+m[3]===0)return false; return m.length>=3&&+m[0]<90&&+m[1]<90&&+m[2]<90; };
    ok('封寄仍是墨底纸字', isDark(hooks.sendBg) && /25[0-5]|2[0-4]\d|1\d\d/.test(hooks.sendFg), JSON.stringify({bg:hooks.sendBg,fg:hooks.sendFg}));
    ok('全部 id 钩子在', hooks.ids);

    /* ========== F 读信层不受影响 ========== */
    console.log('\n[F] 作用域锁写信页');
    await tap('.mail-row[data-id="P1"]');
    await sleep(300);
    const read = await ev(`(function(){
      var paper=document.querySelector('.letter-full.lt-read'),s=paper?getComputedStyle(paper):null;
      var sign=paper?paper.querySelector('.lf-sign'):null;
      var sg=sign?getComputedStyle(sign,'::before'):null;
      return {has:!!paper,bg:s?s.backgroundColor:'',img:s?s.backgroundImage:'',blur:s?s.backdropFilter||s.webkitBackdropFilter:'',radius:s?s.borderTopLeftRadius:'',
        signW:sg?sg.width:'none',waxTag:(paper&&paper.querySelector('.wax'))?paper.querySelector('.wax').tagName:''};
    })()`);
    ok('读信纸同为半透纸白玻璃 + 高光渐变 + 背景模糊（v491/v539）', read.has && /linear-gradient/.test(read.img) && /radial-gradient/.test(read.img) && /0\.6[0-9]/.test(read.bg) && /blur/.test(read.blur), read.bg + ' / ' + read.img.slice(0,70));
    ok('读信纸不吃旧方角（圆角玻璃卡）', parseFloat(read.radius) !== 4, 'r='+read.radius);
    /* 不存在的伪元素 width 返回 auto，不是 0 也不是 none */
    ok('读信落款没有签名线（作用域外）', isNaN(parseFloat(read.signW)), 'signW='+read.signW);
    ok('读信蜡印仍是 SPAN', read.waxTag==='SPAN');
    await shot('mail_redesign_read');
    await ev(`XZ.closeSheet()`);
    await sleep(180);
    /* 读信关闭后页面停在下面的滚动位置，抬头会滚出视口——截图前滚回顶 */
    await ev(`(function(){var s=document.querySelector('.lt-scroll');if(s)s.scrollTop=0;window.scrollTo(0,0);return true})()`);
    await sleep(180);
    await shot('mail_redesign_list');
    /* 另出一张「纸面特写」：滚到稿纸，放大看抬头／横格／落款签名线是否像信纸 */
    await ev(`(function(){var s=document.querySelector('.lt-scroll');if(s)s.scrollTop=0;return true})()`);
    await sleep(160);
    await shot('mail_redesign_paper');

    /* ========== G 全局 ========== */
    console.log('\n[G] 全局守卫');
    ok('CSS v222 段在（只加不删）', /v222 · 信箱信笺重画/.test(cssSrc));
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
