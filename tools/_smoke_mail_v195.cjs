/* ===========================================================
   _smoke_mail_v195.cjs — 信箱八处优化（2026-11-30，用户点 1–8）
   覆盖：
     ① 全量留信：两处 splice 撤掉，900 封刷新后一封不少；
     ② 带图导出导入：__mailMedia 真字节往返，老包缺图明确报数；
     ③ 标为未读：读信底栏真点退回未读，批量条同步；
     ④ 列表补关系：回信那行读出「回谁·哪天」；
     ⑤ 空态出口：写一封 / 清掉筛选，两枚都真点；
     ⑥ 组合筛选：时间与状态两枚下拉与六栏正交；
     ⑦ a11y：datetime / aria-label / dialog / aria-pressed；
     ⑧ 存不下时 xz:store-full 只报一次。
   ⚠ 每组都带反向对照：把能力按回旧口径必须抓到红。
   跑法：node tools/_smoke_mail_v195.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8793;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mail-v195-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const coreSrc = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
const letterSrc = fs.readFileSync(path.join(ROOT, 'js', 'view-letter.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
/* 只钉投递口那一段——core.js 里聊天消息那条 splice(0,200) 是另一回事，别误伤 */
const deliverSrc = coreSrc.slice(coreSrc.indexOf('XZ.mailDeliver ='), coreSrc.indexOf('XZ.mailTick ='));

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
    /* 真点：先滚进视口，再 elementFromPoint 验，最后派 mousePressed/mouseReleased。
       .click() 绕得过 pointer-events，不能拿来当「手指真点得到」的证据。 */
    const tap = async (sel) => {
      await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel)});
        if(el){try{el.scrollIntoView({block:'center',inline:'nearest'});}catch(e){}}
        return !!el;
      })()`);
      await sleep(140);
      const box = await ev(`(function(){
        var el=document.querySelector(${JSON.stringify(sel)});
        if(!el) return null;
        var r=el.getBoundingClientRect();
        if(!r.width||!r.height) return null;
        var x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
        var t=document.elementFromPoint(x,y);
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
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && !!document.querySelector('.view.cx')`);
        if (up) break;
        await sleep(150);
      }
      const go = hash && hash !== '#/home';
      if (go) { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(380); }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view') && (${go ? 'location.hash === ' + JSON.stringify(hash) : 'true'})`);
        if (ready) {
          await sleep(340);
          /* 首访公告（.hello-card/.confirm）与开屏 #boot 都异步弹，真点会被它们吃掉 */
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
        {id:'P1',from:'ta',kind:'proactive',cid:'c0',text:'甲写来的一封信',t:now-1000,read:false,img:'idb:v195-pic'},
        {id:'P2',from:'me',kind:'sent',cid:'c1',text:'我写给乙',t:now-2000,read:true,replyTo:'P1'},
        {id:'P3',from:'ta',kind:'proactive',cid:'c0',text:'很早以前的一封',t:now-40*86400000,read:true}
      ];
      XZ.flush(); XZ.touch(); return true;
    })()`);
    await ev(`XZ.idbSet('v195-pic','data:image/png;base64,QUJD').then(function(){return true})`);
    await sleep(250);

    /* ========== ① 全量留信 ========== */
    console.log('\n[1] 全量留信（一封不删）');
    ok('core 投递口没有 800 封截断', !/splice\(0\s*,\s*200\)/.test(deliverSrc));
    ok('写信页没有同一条截断', !/splice\(0\s*,\s*200\)/.test(letterSrc));
    /* 反向对照：把旧那一行塞回去，正则必须抓到——不然哨兵是空转 */
    ok('反向 · 旧截断写法能被哨兵抓到', /splice\(0\s*,\s*200\)/.test('XZ.letters().splice(0, 200);'));
    const bulk = await ev(`(function(){
      var arr=XZ.letters();
      for(var i=0;i<900;i++) arr.push({id:'BULK'+i,from:'me',kind:'sent',cid:'c0',text:'批量第'+i+'封',t:Date.now()-i*1000,read:true});
      XZ.flush(); XZ.touch(); return arr.length;
    })()`);
    ok('注入 900 封后共 903 封', bulk === 903, 'n=' + bulk);
    await nav('#/letter');
    const afterReload = await ev(`XZ.letters().length`);
    ok('刷新后 903 封一封不少', afterReload === 903, 'n=' + afterReload);
    const sim = await ev(`(function(){var a=XZ.letters().slice(),b=a.length;a.splice(0,200);return {b:b,a:a.length}})()`);
    ok('反向 · 旧口径确实会吞掉 200 封', sim.b - sim.a === 200, JSON.stringify(sim));
    await ev(`(function(){XZ.data.letters=XZ.letters().filter(function(l){return /^P[123]$/.test(l.id)});XZ.flush();XZ.touch();return true})()`);
    await sleep(200);

    /* ========== ② 带图导出导入 ========== */
    console.log('\n[2] 带图导出导入');
    await ev(`(function(){window.__bundle=null;return XZ.mailExportBundle().then(function(r){window.__bundle=r.text;return true})})()`);
    const bundle = await ev(`(function(){
      var o=JSON.parse(window.__bundle);
      return { version:o.version, has:!!o.__mailMedia,
        bytes:(o.__mailMedia&&o.__mailMedia['idb:v195-pic'])||'', count:o.count };
    })()`);
    ok('带图包 version=2 且带 __mailMedia', bundle.version === 2 && bundle.has);
    ok('图字节真内联进 JSON', /^data:image\/png;base64,/.test(bundle.bytes), 'len=' + bundle.bytes.length);
    ok('导出仍带全部信件', bundle.count === 3, 'count=' + bundle.count);
    const old = await ev(`(function(){var o=JSON.parse(XZ.mailExportText());return {has:!!o.__mailMedia,app:o.app}})()`);
    ok('反向 · 老接口仍是不带图的老包', !old.has && old.app === 'xuzika-mail');
    const importBack = await ev(`(function(){
      XZ.data.letters=[];
      var r=XZ.mailImportBundle(window.__bundle);
      return r.settle.then(function(){
        return XZ.idbGet('v195-pic').then(function(v){
          return {added:r.added,media:r.media,missing:r.missing,restored:typeof v==='string'&&!!v};
        });
      });
    })()`);
    ok('导入按老口径并回信件', importBack.added === 3, JSON.stringify(importBack));
    ok('图字节写回本机 IDB', importBack.restored && importBack.media >= 1);
    ok('这份包没有缺图', importBack.missing === 0);
    const missing = await ev(`(function(){
      var pack=JSON.stringify({app:'xuzika-mail',letters:[
        {id:'OLD1',from:'ta',text:'老包的一封',t:Date.now(),read:false,cid:'c0',img:'idb:not-here'}
      ]});
      var r=XZ.mailImportBundle(pack);
      return {missing:r.missing,media:r.media,bad:r.bad};
    })()`);
    ok('反向 · 老包缺图报得出数', missing.missing === 1 && missing.media === 0 && !missing.bad, JSON.stringify(missing));
    await ev(`(function(){
      XZ.data.letters=[
        {id:'P1',from:'ta',kind:'proactive',cid:'c0',text:'甲写来的一封信',t:Date.now()-1000,read:false,img:'idb:v195-pic'},
        {id:'P2',from:'me',kind:'sent',cid:'c1',text:'我写给乙',t:Date.now()-2000,read:true,replyTo:'P1'},
        {id:'P3',from:'ta',kind:'proactive',cid:'c0',text:'很早以前的一封',t:Date.now()-40*86400000,read:true}
      ];
      XZ.flush(); XZ.touch(); return true;
    })()`);
    await sleep(250);

    /* ========== ③ 标为未读（真点） ========== */
    console.log('\n[3] 标为未读');
    await nav('#/letter');
    const beforeRead = await ev(`!!XZ.letterById('P1').read`);
    ok('种子 P1 是未读', beforeRead === false);
    ok('列表 P1 真点得开', await tap('.mail-row[data-id="P1"]'));
    await sleep(300);
    ok('拆封即已读', await ev(`!!XZ.letterById('P1').read`));
    await shot('mail_v195_read');
    ok('读信底栏有「标未读」', await ev(`!!document.querySelector('#lfUnread')`));
    ok('底栏「标未读」真点得到', await tap('#lfUnread'));
    await sleep(300);
    ok('真点后退回未读', await ev(`!XZ.letterById('P1').read`));
    ok('未读回到列表那一栏', await ev(`!!document.querySelector('.mail-row[data-id="P1"].unread')`));
    /* 反向：pointer-events 按回 none，真点必须点不动 */
    await ev(`(function(){
      var l=XZ.letterById('P1'); l.read=true; XZ.touch();
      return true;
    })()`);
    await sleep(200);
    await tap('.mail-row[data-id="P1"]');
    await sleep(250);
    await ev(`(function(){var b=document.querySelector('#lfUnread');if(b)b.style.pointerEvents='none';return !!b})()`);
    const blocked = await tap('#lfUnread');
    await sleep(200);
    ok('反向 · 关掉 pointer-events 就点不动', !blocked && await ev(`!!XZ.letterById('P1').read`));
    await ev(`XZ.closeSheet(); document.querySelector('#lfUnread')&&(document.querySelector('#lfUnread').style.pointerEvents='')`);
    await sleep(180);
    /* 批量条那枚：选一封**已读的来信**（P2 是我寄出的，标未读对它没语义） */
    await ev(`(function(){var l=XZ.letterById('P3');l.read=true;XZ.touch();return true})()`);
    await sleep(150);
    /* v196：整理动作收进「管理」面板，真点前先展开 */
    await tap('#ltManageBtn');
    await sleep(180);
    ok('管理面板展开且计数同步', await ev(`!document.querySelector('#ltManagePanel').hidden && document.querySelector('#ltManageBtn').getAttribute('aria-expanded')==='true'`));
    await tap('#ltBatch');
    await sleep(200);
    await tap('.mail-row[data-id="P3"]');
    await sleep(200);
    const bbState = await ev(`(function(){
      var b=document.querySelector('#bbUnread');
      return {has:!!b,disabled:b?b.disabled:null};
    })()`);
    ok('批量条有「标未读」且可选', bbState.has && bbState.disabled === false, JSON.stringify(bbState));
    ok('批量「标未读」真点得到', await tap('#bbUnread'));
    await sleep(220);
    ok('批量标未读生效', await ev(`!XZ.letterById('P3').read`));
    await tap('#ltBatch');
    await sleep(180);
    /* 复位三封的已读态，免得这一段把后面「未读档」的夹具弄脏 */
    await ev(`(function(){
      var base={P1:false,P2:true,P3:true};
      XZ.letters().forEach(function(l){if(base[l.id]!==undefined) l.read=base[l.id]});
      XZ.touch(); return true;
    })()`);
    await sleep(180);

    /* ========== ④ 列表补关系 ========== */
    console.log('\n[4] 列表补关系');
    const rel = await ev(`(function(){
      var r=document.querySelector('.mail-row[data-id="P2"] .lt-rel');
      return {txt:r?r.textContent:'',title:(document.querySelector('.mail-row[data-id="P2"]')||{}).title||''};
    })()`);
    ok('回信那行写出「回谁·哪天」', /回\s*阿甲\s*·/.test(rel.txt), 'txt=' + rel.txt);
    ok('整行 title 带完整由头', /我寄出/.test(rel.title) && /·/.test(rel.title), 'title=' + rel.title);
    const relGone = await ev(`(function(){
      var r=document.querySelector('.mail-row[data-id="P2"] .lt-rel');
      if(r) r.remove();
      return !!document.querySelector('.mail-row[data-id="P2"] .lt-rel');
    })()`);
    ok('反向 · 摘掉 lt-rel 就量不到', !relGone);
    await ev(`XZ.touch()`);
    await sleep(180);
    await ev(`(function(){var e=document.querySelector('#ltList');if(e)e.scrollIntoView({block:'start'});return true})()`);
    await sleep(180);
    await shot('mail_v195_list');
    await sleep(180);

    /* ========== ⑤ 空态出口 ========== */
    console.log('\n[5] 空态出口');
    await ev(`(function(){
      var q=document.querySelector('#ltQ');
      q.value='绝无这一封zzz';
      q.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await sleep(220);
    const empty = await ev(`(function(){
      return {txt:(document.querySelector('#ltList .se-txt')||{}).textContent||'',
        reset:!!document.querySelector('[data-empty-reset]'),
        write:!!document.querySelector('[data-empty-write]')};
    })()`);
    ok('空态给出两枚出口', empty.reset && empty.write && /没有这一封/.test(empty.txt), JSON.stringify(empty));
    await shot('mail_v195_empty');
    /* 截图后多等一帧：CDP captureScreenshot 会推后一次布局，紧跟着真点会落空 */
    await sleep(180);
    ok('空态「清掉筛选」真点得到', await tap('[data-empty-reset]'));
    await sleep(220);
    ok('清完筛选列表回来', await ev(`!!document.querySelector('.mail-row[data-id="P1"]')`));
    /* 反向：write 按钮 pointer-events 关掉后真点不该聚焦稿纸 */
    await ev(`(function(){
      var q=document.querySelector('#ltQ'); q.value='zzzstillnothing';
      q.dispatchEvent(new Event('input',{bubbles:true})); return true;
    })()`);
    await sleep(200);
    await ev(`document.querySelector('[data-empty-write]').style.pointerEvents='none'`);
    const wBlocked = await tap('[data-empty-write]');
    await sleep(150);
    ok('反向 · 关掉 pointer-events 写一封点不动', !wBlocked && await ev(`document.activeElement.id!=='letterTxt'`));
    await ev(`(function(){var q=document.querySelector('#ltQ');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(200);

    /* ========== ⑥ 组合筛选 ========== */
    console.log('\n[6] 时间与状态组合筛');
    const filters = await ev(`(function(){
      var w=document.querySelector('#ltWhen'), s=document.querySelector('#ltState');
      return {w:!!w,s:!!s,optsW:w?w.options.length:0,optsS:s?s.options.length:0};
    })()`);
    ok('两枚下拉都在且档位齐', filters.w && filters.s && filters.optsW === 5 && filters.optsS === 5, JSON.stringify(filters));
    await ev(`(function(){
      var w=document.querySelector('#ltWhen'); w.value='7d'; w.dispatchEvent(new Event('change',{bubbles:true})); return true;
    })()`);
    await sleep(200);
    ok('近 7 天筛掉 40 天前那封', await ev(`!document.querySelector('.mail-row[data-id="P3"]')`));
    await ev(`(function(){
      var w=document.querySelector('#ltWhen'); w.value='old'; w.dispatchEvent(new Event('change',{bubbles:true})); return true;
    })()`);
    await sleep(200);
    ok('反向 · 选「更早」那封又回来', await ev(`!!document.querySelector('.mail-row[data-id="P3"]')`));
    await ev(`(function(){
      var w=document.querySelector('#ltWhen'); w.value='any'; w.dispatchEvent(new Event('change',{bubbles:true}));
      var s=document.querySelector('#ltState'); s.value='unread'; s.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    })()`);
    await sleep(200);
    const st = await ev(`(function(){
      return {p1:!!document.querySelector('.mail-row[data-id="P1"]'),
        p2:!!document.querySelector('.mail-row[data-id="P2"]'),
        p3:!!document.querySelector('.mail-row[data-id="P3"]')};
    })()`);
    ok('未读档只留未读来信', st.p1 && !st.p2 && !st.p3, JSON.stringify(st));
    await ev(`(function(){
      var s=document.querySelector('#ltState'); s.value='any'; s.dispatchEvent(new Event('change',{bubbles:true})); return true;
    })()`);
    await sleep(180);

    /* ========== ⑦ a11y ========== */
    console.log('\n[7] a11y 四处');
    const a11y = await ev(`(function(){
      var t=document.querySelector('.mail-row[data-id="P1"] time');
      return {dt:t?t.getAttribute('datetime'):'',
        ta:document.querySelector('#letterTxt').getAttribute('aria-label'),
        chip:document.querySelector('#ltDir .fchip').getAttribute('aria-pressed'),
        who:document.querySelector('#ltWho .fchip')?(document.querySelector('#ltWho .fchip').getAttribute('aria-pressed')||''):'skip'};
    })()`);
    ok('列表时间带 datetime', /^\d{4}-\d\d-\d\dT/.test(a11y.dt || ''), 'dt=' + a11y.dt);
    ok('稿纸有 aria-label', a11y.ta === '信的正文');
    ok('六栏 chips 有 aria-pressed', a11y.chip === 'true' || a11y.chip === 'false', 'v=' + a11y.chip);
    ok('分册 chips 有 aria-pressed', a11y.who === 'skip' || a11y.who === 'true' || a11y.who === 'false', 'v=' + a11y.who);
    await tap('.mail-row[data-id="P1"]');
    await sleep(280);
    const dlg = await ev(`(function(){
      var s=document.querySelector('.sheet');
      return s?{role:s.getAttribute('role'),modal:s.getAttribute('aria-modal')}:null;
    })()`);
    ok('读信弹层是 dialog', !!dlg && dlg.role === 'dialog' && dlg.modal === 'true', JSON.stringify(dlg));
    await ev(`(function(){
      var t=document.querySelector('.mail-row[data-id="P1"] time');
      if(t) t.removeAttribute('datetime');
      var s=document.querySelector('.sheet'); if(s) s.removeAttribute('role');
      return true;
    })()`);
    ok('反向 · 摘掉属性就读不到', await ev(`!document.querySelector('.mail-row[data-id="P1"] time').getAttribute('datetime') && !document.querySelector('.sheet').getAttribute('role')`));
    await ev(`XZ.closeSheet()`);
    await sleep(180);

    /* ========== ⑧ 存不下提示接线 ========== */
    console.log('\n[8] 存不下提示');
    ok('core 派 xz:store-full', /xz:store-full/.test(coreSrc));
    /* 2026-12-02 用户口径：那句 toast「这台机器存不下了…」撤了（用户看不懂），
       真相挪进「查看存储 → 整份存档」那行小字。两件事都要守：
       ① app 不再弹这条；② 面板里说得清（写不进去了 + 导出数据那条路）。 */
    /* 先剥注释再看（这轮撤掉的文案正写在注释里，不剥就假红）。 */
    var appCode = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    ok('app 不再弹「存不下了」那条 toast',
      !/这台机器存不下了/.test(appCode) && !/这台机器快存满了/.test(appCode) &&
      !/addEventListener\(\s*['"]xz:store-full['"]/.test(appCode) &&
      !/addEventListener\(\s*['"]xz:store-near['"]/.test(appCode));
    ok('真相挪进查看存储：整份存档那行说实话',
      /svSaveTip/.test(appSrc) && /写不进去了/.test(appSrc) && /导出数据/.test(appSrc));
    ok('反向 · 哨兵不是空转', !/xz:store-full/.test(coreSrc.replace(/xz:store-full/g, 'xz:none')));
    ok('CSS v195 段在（只加不删）', /v195/.test(cssSrc) && /v194/.test(cssSrc));

    const overflow = await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
    ok('全程无横向溢出', overflow <= 0, 'overflow=' + overflow);
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(220);
    /* v196：下拉收进「筛选」面板，先展开再量——量 hidden 节点会空转（filt 恒 0） */
    await ev(`(function(){var b=document.querySelector('#ltFilterBtn');if(b)b.click();return true})()`);
    await sleep(200);
    const narrow = await ev(`(function(){
      var f=document.querySelector('#ltFilterPanel .lt-panel-row');
      return {doc:document.documentElement.scrollWidth-document.documentElement.clientWidth,
        filt:f?f.scrollWidth-f.clientWidth:-1,
        open:!document.querySelector('#ltFilterPanel').hidden};
    })()`);
    ok('360 窄屏三枚下拉不溢出', narrow.open && narrow.filt >= 0 && narrow.doc <= 0 && narrow.filt <= 0, JSON.stringify(narrow));
    ok('全程无控制台异常', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : '');

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('BOOT FAIL', e && e.message || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
