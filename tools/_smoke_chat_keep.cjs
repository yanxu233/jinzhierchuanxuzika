/* ===========================================================
   _smoke_chat_keep.cjs — 认领存档时，刚说的话不许被吞（2026-12-04）
   ------------------------------------------------------------
   用户（iPhone 15 Pro · iOS 27.2.1 · Safari 加到主屏，附视频）：
   「我在聊天页面输入内容和回复内容被直接吞掉了」，并强调「不要覆盖修改
   导致不同型号设备浏览器的 bug 反复出现，这个问题其他设备型号也有出现」。

   视频抽帧看到的现场：话发出去 —— 气泡出来了（03:10:54）—— 约 0.1 秒后
   整条从屏上消失，TA 跟着打的「…」还在、回话也没落地。⇒ 不是画的问题，
   是**数据被认领抹掉了**。

   真因（js/core.js）：
     · `mergeMsgs()` 旧口径只追加「本页相对基准（lastRaw／archBaseRaw）新增」
       的消息。但认领的时机并不保证盘上那份更新——`adoptIfChanged()`
       （回前台／bfcache 醒来）只要「盘上串 ≠ 本页记的最后一串」就认领，
       系统把 localStorage 回滚到早一点的抄本、或另一页写回的是旧账时，
       本页刚发的那句**已经在基准里**，于是「基准有、盘上没有」被当成
       「盘上删了它」整条摘掉 ⇒ 话没了、回话也没了。
     · 没有合并基准（lastRaw 被摘掉）时那一支更狠：不看新旧直接整份认领。

   现在的口径：
     · 尾部一段（比盘上最新一条还新，外加 10 分钟重叠）**无条件保**；
       更早、且盘上确实没有的，才认「盘上删了」——删消息 / 清历史照旧生效；
     · 没有基准时不整份认领，除非盘上那份**真的更新**（rev/savedAt）。

   守这些事：
     A. 静态：两处判据都在（尾部保留 + 无基准先比新旧），旧写法不在；
     B. 盘上更旧（抹掉刚发的两条、rev 还抬高）→ 认领之后数据/DOM/主档都还在；
     C. 反向对照：盘上删掉一条**老**消息 → 认领照旧删掉它（删除没被废掉）；
     D. 盘上真更新（另一页新写一句）→ 认领把它带进来，本页的话一条不丢；
     E. 零未捕获异常。
   跑法：node tools/_smoke_chat_keep.cjs（自起 8983 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8983;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-chatkeep-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  console.log('\n=== 认领时不许吞掉刚说的话 ===');
  console.log('\n[静态] 判据');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  ok('尾部保留的窗口常量在（MSG_TAIL_KEEP_MS）', /var MSG_TAIL_KEEP_MS\s*=\s*10\s*\*\s*60\s*\*\s*1000/.test(coreSrc));
  ok('mergeMsgs 按「比盘上最新还新就保」判，而不是只认基准', /\(s in baseSet\)\s*&&\s*!\(mt\s*>=\s*newest\s*-\s*MSG_TAIL_KEEP_MS\)/.test(coreSrc));
  ok('旧的「基准里有就跳过」写法已不在', !/if \(\(s in baseSet\) \|\| \(s in have\)\) continue;/.test(coreSrc));
  ok('没有合并基准时先比新旧（diskIsNewer）', /if \(!diskIsNewer\(d, \(XZ\.data && typeof XZ\.data === 'object'\) \? XZ\.data : \{\}\)\)/.test(coreSrc));
  ok('没认领时把 lastRaw 退回原样（下一拍仍看得见分歧）', /没认领：记号退回原样/.test(coreSrc));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,793', 'about:blank'
  ], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: PORT, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej); });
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
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).filter(t => t.type === 'page')[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (m) => {
      const o = JSON.parse(m.data);
      if (o.id && waits.has(o.id)) { waits.get(o.id)(o); waits.delete(o.id); return; }
      if (o.method === 'Runtime.exceptionThrown') {
        errs.push(JSON.stringify((o.params.exceptionDetails && o.params.exceptionDetails.exception) || o.params).slice(0, 220));
      }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    const clear = () => ev(`(function(){ document.querySelectorAll('.hello,.flakes').forEach(function(n){n.remove()});
      for(var i=0;i<6;i++){var c=document.querySelector('.confirm'); if(!c) break; var n=c.querySelector('[data-r="0"]'); if(n) n.click(); else c.remove();}
      document.querySelectorAll('.confirm').forEach(function(x){x.remove()}); return 1; })()`);
    const boot = async (hash) => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#' + hash });
      await sleep(2100);
      await ev(`(function(){ try{XZ.splash.hide();}catch(e){} var b=document.getElementById('boot'); if(b) b.classList.add('boot--out'); return 1;})()`);
      await sleep(500); await clear(); await sleep(250); await clear();
    };

    console.log('\n[A] 打底：300 句历史 + 发一句（尾部那段就是「刚说的话」）');
    await boot('/home');
    const seeded = await ev(`(function(){
      var msgs=[]; var t0=Date.now()-300*60000;
      for (var i=0;i<300;i++) msgs.push({id:'m'+i, from:(i%2?'me':'ta'), text:'历史第'+i+'句', t:t0+i*60000});
      var d={ver:8, rev:1, savedAt:Date.now(), me:{name:'我'},
        contacts:[{id:'c0',name:'联系人',sign:'',avatar:'',gender:''}],
        chats:{c0:{msgs:msgs}}, groups:[], cards:[], letters:[]};
      localStorage.setItem('xuzika-v1', JSON.stringify(d));
      return JSON.parse(localStorage.getItem('xuzika-v1')).chats.c0.msgs.length; })()`);
    ok('打底 300 条落进主档', seeded === 300, 'got ' + seeded);
    await boot('/chuanxun');
    await sleep(700);
    ok('进聊天页读到这 300 条', (await ev(`XZ.chat().msgs.length`)) === 300);

    await ev(`(function(){ var g=document.querySelector('#cxInput'); var b=(XZ.ceBoxOf&&XZ.ceBoxOf(g))||g; b.focus(); return 1; })()`);
    await sleep(150);
    await send('Input.insertText', { text: '刚说的一句话' });
    await sleep(200);
    await ev(`(function(){ document.querySelector('#cxSend').click(); return 1; })()`);
    await sleep(400);
    /* 再让 TA 回一句（直接推，省得等回话钟） */
    await ev(`XZ.push && XZ.push('ta', 'TA 的一句回话', null, 'c0'), 1`);
    await sleep(300);
    const afterSend = await ev(`(function(){ var m=XZ.chat().msgs;
      return {n:m.length, me:m.some(function(x){return x.text==='刚说的一句话'}), ta:m.some(function(x){return x.text==='TA 的一句回话'}),
        dom:(document.querySelector('#chatList')||{textContent:''}).textContent.indexOf('刚说的一句话')>=0}; })()`);
    ok('刚发的一句 + TA 的回话都在数据里', afterSend.me && afterSend.ta, JSON.stringify(afterSend));
    ok('屏上也画出来了', afterSend.dom === true);

    console.log('\n[B] 盘上那份更旧（抹掉最新两条、rev 还抬高）→ 认领不许吃话');
    const stale = await ev(`(function(){
      var raw = localStorage.getItem('xuzika-v1');
      var o = JSON.parse(raw); var m = o.chats.c0.msgs;
      m.splice(Math.max(0, m.length-2), 2);              /* 旧抄本：没有刚发的两条 */
      o.rev = (o.rev||0) + 50; o.savedAt = Date.now()+5000;  /* 还装作「更新」 */
      localStorage.setItem('xuzika-v1', JSON.stringify(o));
      var adopted = XZ.adoptStored();
      var mm = XZ.chat().msgs;
      return {adopted:adopted, n:mm.length,
        me:mm.some(function(x){return x.text==='刚说的一句话';}),
        ta:mm.some(function(x){return x.text==='TA 的一句回话';}),
        order:(mm.slice(-2).map(function(x){return x.text;})).join(' / '),
        dom:(document.querySelector('#chatList')||{textContent:''}).textContent.indexOf('刚说的一句话')>=0}; })()`);
    ok('认领发生了', stale.adopted === true, JSON.stringify(stale.adopted));
    ok('刚发的一句没被抹掉', stale.me === true);
    ok('TA 的回话也没被抹掉', stale.ta === true);
    ok('屏上仍在（不是只留在内存）', stale.dom === true);
    ok('两条仍排在末尾、顺序没乱', /刚说的一句话\s*\/\s*TA 的一句回话/.test(stale.order), stale.order);
    await sleep(400);
    const persisted = await ev(`(function(){ var raw=localStorage.getItem('xuzika-v1');
      if(!raw) return {ok:false}; var o=JSON.parse(raw); var m=(o.chats&&o.chats.c0&&o.chats.c0.msgs)||[];
      return {ok:true, me:m.some(function(x){return x.text==='刚说的一句话';}), n:m.length}; })()`);
    ok('合并结果被写回主档（不是只在内存里活着）', persisted.ok && persisted.me, JSON.stringify(persisted));

    console.log('\n[B2] 同一条在另一份抄本里键序不同 → 不许画成两条');
    const dup = await ev(`(function(){
      var raw=localStorage.getItem('xuzika-v1'); var o=JSON.parse(raw);
      var m=o.chats.c0.msgs; var last=m[m.length-1];
      m[m.length-1]={t:last.t, text:last.text, from:last.from, id:last.id};  /* 同 id、同内容，换一套键序 */
      o.rev=(XZ.data&&XZ.data.rev||0)+3; o.savedAt=Date.now()+13000;
      localStorage.setItem('xuzika-v1', JSON.stringify(o));
      XZ.adoptStored();
      var mm=XZ.chat().msgs, cnt=0;
      mm.forEach(function(x){ if(x.text===last.text) cnt++; });
      return {n:mm.length, same:cnt, id:(mm.slice(-1)[0]||{}).id}; })()`);
    ok('同一条只留一条（按 id 认，不按键序）', dup.same === 1, JSON.stringify(dup));

    console.log('\n[C] 反向对照：盘上删掉一条**老**消息 → 认领照旧删掉它');    const oldDel = await ev(`(function(){
      var raw=localStorage.getItem('xuzika-v1'); var o=JSON.parse(raw);
      var m=o.chats.c0.msgs; var victim=(m[5]||{}).text;
      m.splice(5,1); o.rev=(o.rev||0)+50; o.savedAt=Date.now()+9000;
      localStorage.setItem('xuzika-v1', JSON.stringify(o));
      XZ.adoptStored();
      var mm=XZ.chat().msgs;
      return {victim:victim, still:mm.some(function(x){return x.text===victim;}), n:mm.length}; })()`);
    ok('离尾巴很远的老消息被盘上删掉 → 认领后跟着没', oldDel.victim && oldDel.still === false, JSON.stringify(oldDel));

    console.log('\n[D] 盘上真更新（另一页新写一句）→ 认领把它带进来，本页的话一条不丢');
    const newer = await ev(`(function(){
      var raw=localStorage.getItem('xuzika-v1'); var o=JSON.parse(raw);
      var m=o.chats.c0.msgs; var now=Date.now();
      m.push({id:'other1', from:'ta', text:'另一页写的一句', t:now});
      o.rev=(XZ.data&&XZ.data.rev||0)+7; o.savedAt=now+11000;
      localStorage.setItem('xuzika-v1', JSON.stringify(o));
      XZ.adoptStored();
      var mm=XZ.chat().msgs;
      return {gotDisk:mm.some(function(x){return x.text==='另一页写的一句';}),
        keptMe:mm.some(function(x){return x.text==='刚说的一句话';}),
        keptTa:mm.some(function(x){return x.text==='TA 的一句回话';}), n:mm.length}; })()`);
    ok('盘上那条新话被认领进来', newer.gotDisk === true, JSON.stringify(newer));
    ok('本页刚说的话一条没丢', newer.keptMe === true);
    ok('本页 TA 的回话也还在', newer.keptTa === true);

    console.log('\n[F] 没有合并基准那一支（_mergeOff 逼出整份认领的路）：盘上更旧就不认领');
    const whole = await ev(`(function(){
      var keep = XZ._mergeOff;
      XZ._mergeOff = true;                      /* 合并总闸关掉＝走「没有基准」那条老路 */
      var raw=localStorage.getItem('xuzika-v1'); var o=JSON.parse(raw);
      var m=o.chats.c0.msgs; var cut = m.splice(Math.max(0, m.length-2), 2).length;
      o.rev=Math.max(0,(XZ.data&&XZ.data.rev||0)-5); o.savedAt=Date.now()-60000;   /* 一份更旧的抄本 */
      localStorage.setItem('xuzika-v1', JSON.stringify(o));
      var adopted = XZ.adoptStored();
      XZ._mergeOff = keep;
      var mm=XZ.chat().msgs;
      return {adopted:adopted, cut:cut, n:mm.length,
        me:mm.some(function(x){return x.text==='刚说的一句话';}),
        ta:mm.some(function(x){return x.text==='TA 的一句回话';})}; })()`);
    ok('盘上更旧 → 不整份认领（返回 false）', whole.adopted === false, JSON.stringify(whole));
    ok('整份认领那条路也没吃掉刚说的话', whole.me === true && whole.ta === true, JSON.stringify(whole));

    console.log('\n[E] 异常');
    ok('全程零未捕获异常', errs.length === 0, errs.slice(0, 3).join(' | '));
    ws.close();
  } finally {
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    for (let i = 0; i < 6; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) { await sleep(150); } }
  }
  console.log('\n=== 结果：' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
