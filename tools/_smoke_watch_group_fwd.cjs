/* ===========================================================
   _smoke_watch_group_fwd.cjs — 监视转发：群聊双向（2026-12-05）
   跑法：node tools/_smoke_watch_group_fwd.cjs（复用/自起 8766 上本项目 dev server；CDP）

   口径：
     [0] 静态源码：源池不再排群、落点可群、群目标显式署名、回话链接线。
     [1] 群聊记录作源：单聊里自动引用 / 转来卡能取群里的句子；成员按 sender 署名。
     [2] 单聊记录转到群里：群目标由开着监视的成员署名落卡（不让 XZ.push 乱抽人）。
     [3] 群记录转到群里：两个群之间也能转，但不拿落点自己当源（反向）。
     [4] 闸：监视关 / 范围收 / 不是成员 → 不转（反向对照）。
     [5] 真回话链：群里发一句 → 转来卡落在群里；关掉监视后不再落（反向）。
     [6] 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-watch-grp-fwd-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    if (!(probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0)) throw new Error('not ours');
    console.log('  (复用 8766 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
    console.log('  (自起 8766 dev server)');
  }

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 10000);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c&&c.textContent.indexOf('夜里免打扰')>=0){var b=c.querySelector('[data-r="off"]');if(b)b.click();}return 1;})()`);
    await sleep(120);
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(300);

    /* ============================================================
       [0] 静态源码
       ============================================================ */
    console.log('\n[0] 静态源码：群进源池、群可作落点、署名收口');
    const vSrc = fs.readFileSync(path.join(rootDir, 'js', 'view-chuanxun.js'), 'utf8');
    const cSrc = fs.readFileSync(path.join(rootDir, 'js', 'core.js'), 'utf8');
    const wSrc = fs.readFileSync(path.join(rootDir, 'js', 'watch.js'), 'utf8');
    ok('有群里找监视者的收口', vSrc.indexOf('function watchGroupLeakOf(gid, preferred)') >= 0);
    ok('源池不再排群聊', vSrc.indexOf("if (!o || !o.id || (!forceCid && o.id === cid)) return;") >= 0 &&
      vSrc.indexOf("if (!o || !o.id || o.id === cid || o.kind === 'group') return;") < 0);
    ok('群来源打 fgroup 标', vSrc.indexOf('if (XZ.isGroup(o.id)) f.fgroup = true;') >= 0);
    ok('群目标显式署名', vSrc.indexOf('if (XZ.isGroup(target)) extra.sender = by;') >= 0);
    ok('回话链接了群目标', vSrc.indexOf('var byG = watchGroupLeakOf(cid, primary);') >= 0);
    ok('说明层写明双向', vSrc.indexOf('群里的记录也能被转来，单聊里的记录也能转到群里') >= 0 &&
      wSrc.indexOf('群聊里的记录能转来 · 单聊里的记录能转到群里') >= 0);
    ok('core 注明群聊参与转发', cSrc.indexOf('2026-12-05 起群聊**参与转发**') >= 0);

    /* ============================================================
       [1] 造数据 + 群作源
       ============================================================ */
    console.log('\n[1] 群聊记录作源：引用 / 转来卡');
    const ids = await ev(`(function(){
      var c0 = XZ.addContact({name:'甲'});
      var c1 = XZ.addContact({name:'乙'});
      var c2 = XZ.addContact({name:'丙'});
      var g  = XZ.addContact({name:'小群', kind:'group', members:[{id:c0.id,name:'甲'},{id:c2.id,name:'丙'}]});
      var g2 = XZ.addContact({name:'另一个群', kind:'group', members:[{id:c0.id,name:'甲'}]});
      var old = Date.now() - 3*3600000;
      XZ.push('me','单聊里我这句',null,c1.id).t = old;
      XZ.push('ta','单聊里TA这句',null,c1.id).t = old;
      /* 群里只留丙那一句：引用 helper 从最近 3 条里随机挑，多留一条会让断言忽红忽绿 */
      var gm = XZ.push('ta','群里丙那句',{sender:c2.id},g.id); gm.t = old;
      XZ.push('me','另一个群里我这句',null,g2.id).t = old;
      XZ.push('me','甲本我早前这句',null,c0.id).t = old;
      XZ.watchSet({on:true, quotePct:100, leakPct:100, minMin:30, maxMin:120, durMin:5, durMax:15});
      XZ.watchOnSet(c0.id, true);
      XZ.data.watch.until = Date.now() + 600000; XZ.data.watch.by = ''; XZ.touch();
      return {c0:c0.id, c1:c1.id, c2:c2.id, g:g.id, g2:g2.id};
    })()`);
    ok('造好联系人与群', !!(ids && ids.c0 && ids.g && ids.g2), JSON.stringify(ids));
    await ev(`XZ.switchContact(${JSON.stringify(ids.c0)}); XZ.go('chuanxun')`);
    await sleep(250);

    const qGroup = await ev(`(function(){var q=XZ.watchLeakQuote(${JSON.stringify(ids.c0)}, ${JSON.stringify(ids.g)});return q?{xcid:q.xcid,sender:q.sender,text:q.text}:null;})()`);
    ok('自动引用能取群里的句子', !!(qGroup && qGroup.xcid === ids.g && qGroup.text === '群里丙那句'), JSON.stringify(qGroup));
    ok('群成员按 sender 署名', !!(qGroup && qGroup.sender === ids.c2), JSON.stringify(qGroup));
    const fGroup = await ev(`(function(){var m=XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true, ${JSON.stringify(ids.g)});XZ.touch();return m?{fcid:m.fwd.fcid,fgroup:!!m.fwd.fgroup,n:m.fwd.items.length,whos:(m.fwd.items||[]).map(function(x){return x.who||'';})}:null;})()`);
    ok('转来卡来自群', !!(fGroup && fGroup.fcid === ids.g && fGroup.fgroup && fGroup.n >= 1), JSON.stringify(fGroup));
    ok('转来卡里群成员署名', !!(fGroup && (fGroup.whos || []).some(function(w){return /丙/.test(w);})), JSON.stringify(fGroup));
    await until(`!!document.querySelector('.fwd-card.leak')`, 4000);
    const cardTxt = await ev(`(function(){var e=document.querySelector('.fwd-card.leak .fwd-src');return e?e.textContent:'';})()`);
    ok('卡片来源写「来自群」', cardTxt.indexOf('来自群「小群」') >= 0, cardTxt);

    /* ============================================================
       [2] 单聊记录 → 群聊落点
       ============================================================ */
    console.log('\n[2] 单聊记录转到群里：由群成员署名');
    await ev(`(function(){var b=XZ.data.watch.byCid[${JSON.stringify(ids.c0)}];if(b)b.lastLeakAt=0;})()`);
    const toG = await ev(`(function(){
      var m=XZ.watchMaybeLeak(${JSON.stringify(ids.g)}, true, ${JSON.stringify(ids.c1)}, {by:${JSON.stringify(ids.c0)}});
      XZ.touch(); return m?{id:m.id, cid:m.cid, from:m.from, sender:m.sender, kind:m.kind, fcid:m.fwd.fcid, n:m.fwd.items.length}:null;
    })()`);
    ok('转来卡落进群', !!(toG && toG.kind === 'fwd' && toG.fcid === ids.c1 && toG.n >= 1 &&
      await ev(`(XZ.chat(${JSON.stringify(ids.g)}).msgs||[]).some(function(m){return m&&m.id===${JSON.stringify(toG.id)};})`)), JSON.stringify(toG));
    ok('群里署名是监视者本人', !!(toG && toG.sender === ids.c0), JSON.stringify(toG));
    await ev(`XZ.switchContact(${JSON.stringify(ids.g)}); XZ.go('chuanxun')`);
    await sleep(220);
    ok('群聊页画出这张转来卡', await until(`!!document.querySelector('.msg[data-mid="${toG ? toG.id || '' : ''}"] .fwd-card.leak')`, 4000));
    await shot('watch_group_fwd_target.png');

    /* ============================================================
       [3] 群 → 群
       ============================================================ */
    console.log('\n[3] 群 → 群：群记录转到另一个群');
    await ev(`(function(){var b=XZ.data.watch.byCid[${JSON.stringify(ids.c0)}];if(b)b.lastLeakAt=0;})()`);
    const g2g = await ev(`(function(){
      var m=XZ.watchMaybeLeak(${JSON.stringify(ids.g)}, true, ${JSON.stringify(ids.g2)}, {by:${JSON.stringify(ids.c0)}});
      XZ.touch(); return m?{id:m.id, sender:m.sender, fcid:m.fwd.fcid, fgroup:!!m.fwd.fgroup}:null;
    })()`);
    ok('群记录能转到另一个群', !!(g2g && g2g.fcid === ids.g2 && g2g.fgroup && g2g.sender === ids.c0 &&
      await ev(`(XZ.chat(${JSON.stringify(ids.g)}).msgs||[]).some(function(m){return m&&m.id===${JSON.stringify(g2g.id)};})`)), JSON.stringify(g2g));
    /* 反向：把别处清空，只留落点自己有话；正常路径不许拿落点当源 */
    const selfSrc = await ev(`(function(){
      var c0=${JSON.stringify(ids.c0)}, c1=${JSON.stringify(ids.c1)}, g=${JSON.stringify(ids.g)}, g2=${JSON.stringify(ids.g2)};
      XZ.chat(g).msgs.length = 0;
      XZ.chat(c1).msgs.length = 0;
      XZ.chat(g2).msgs.length = 0;
      var b=XZ.data.watch.byCid[c0]; if(b)b.lastLeakAt=0;
      var m=XZ.watchMaybeLeak(g, true, null, {by:c0});
      return m?{fcid:m.fwd&&m.fwd.fcid, own:!!(m.fwd&&m.fwd.own)}:null;
    })()`);
    ok('反向：不拿落点群自己当源', !(selfSrc && selfSrc.fcid === ids.g), JSON.stringify(selfSrc));

    /* ============================================================
       [4] 闸：关监视 / 收范围 / 不是成员
       ============================================================ */
    console.log('\n[4] 闸：关掉、收范围、非成员都不转（反向对照）');
    await ev(`(function(){
      var old=Date.now()-3*3600000;
      XZ.push('me','乙清场后的一句',null,${JSON.stringify(ids.c1)}).t=old;
      XZ.push('ta','乙清场后TA的一句',null,${JSON.stringify(ids.c1)}).t=old;
      XZ.data.watch.until=Date.now()+600000; XZ.data.watch.by='';
      var b=XZ.data.watch.byCid[${JSON.stringify(ids.c0)}]; if(b)b.lastLeakAt=0;
    })()`);
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, false)`);
    ok('关掉监视：群目标不落卡', await ev(`XZ.watchMaybeLeak(${JSON.stringify(ids.g)}, true, ${JSON.stringify(ids.c1)}, {by:${JSON.stringify(ids.c0)}}) === null`));
    ok('关掉监视：群记录也引不到', await ev(`XZ.watchLeakQuote(${JSON.stringify(ids.c0)}, ${JSON.stringify(ids.g)}) === null`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.data.watch.until=Date.now()+600000; XZ.data.watch.by='';`);
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, {cross:false})`);
    ok('收掉跨会话：群目标不落卡', await ev(`XZ.watchMaybeLeak(${JSON.stringify(ids.g)}, true, ${JSON.stringify(ids.c1)}, {by:${JSON.stringify(ids.c0)}}) === null`));
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, {cross:true})`);
    ok('不是群成员的人不能署名转来', await ev(`XZ.watchMaybeLeak(${JSON.stringify(ids.g)}, true, ${JSON.stringify(ids.c0)}, {by:${JSON.stringify(ids.c1)}}) === null`));
    ok('监视者必须是单聊（传群 id 直接拒）', await ev(`XZ.watchMaybeLeak(${JSON.stringify(ids.g)}, true, ${JSON.stringify(ids.c1)}, {by:${JSON.stringify(ids.g)}}) === null`));

    /* ============================================================
       [5] 真回话链：群里发一句 → 转来卡落群
       ============================================================ */
    console.log('\n[5] 真回话链：群里 TA 回完一轮转来一张');
    await ev(`(function(){
      var g=XZ.addContact({name:'链群', kind:'group', members:[{id:${JSON.stringify(ids.c0)},name:'甲'}]});
      var grp=XZ.newGroup({name:'链群话', category:'主字卡', scope:'public'});
      XZ.addCards(grp.id,['嗯，我在','你说。']);
      var sb=XZ.behaviorOf(g.id);
      sb.replyMin=1; sb.replyMax=1; sb.bubbles=1; sb.rnProb=0; sb.pokeProb=0; sb.quoteProb=0;
      sb.rcProb=0; sb.stickerProb=0; sb.imageProb=0; sb.voiceProb=0; sb.emojiProb=0; sb.kaomojiProb=0;
      var bo=XZ.behaviorOf(${JSON.stringify(ids.c0)});
      bo.replyMin=1; bo.replyMax=1; bo.bubbles=1; bo.quoteProb=0; bo.stickerProb=0;
      bo.imageProb=0; bo.voiceProb=0; bo.emojiProb=0; bo.kaomojiProb=0; bo.rcProb=0; bo.pokeProb=0; bo.rnProb=0;
      XZ.groupMemberSet(g.id, ${JSON.stringify(ids.c0)}, 'replyMin', 1);
      XZ.groupMemberSet(g.id, ${JSON.stringify(ids.c0)}, 'replyMax', 1);
      XZ.groupMemberSet(g.id, ${JSON.stringify(ids.c0)}, 'bubbles', 1);
      XZ.groupMemberSet(g.id, ${JSON.stringify(ids.c0)}, 'speakPct', 100);
      XZ.settingPatch(${JSON.stringify(ids.c0)},'multiCard',{on:false});
      XZ.watchSet({quotePct:0, leakPct:100, minMin:30, maxMin:120, durMin:5, durMax:15});
      XZ.watchOnSet(${JSON.stringify(ids.c0)},true);
      XZ.data.watch.until=Date.now()+600000; XZ.data.watch.by='';
      var b=XZ.data.watch.byCid[${JSON.stringify(ids.c0)}]; if(b)b.lastLeakAt=0;
      /* 自动转来在量具环境不掷：这一节要量回话链，临时按回 false（量完摘掉） */
      try { Object.defineProperty(navigator,'webdriver',{configurable:true,value:false}); } catch(e) {}
      XZ.touch(); window.__chainGid=g.id; return g.id;
    })()`);
    await ev(`XZ.switchContact(window.__chainGid); XZ.go('chuanxun')`);
    await sleep(250);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具-群里触发转来';document.querySelector('#cxSend').click();return 1;})()`);
    const chain = await until(`(function(){var a=XZ.chat(window.__chainGid).msgs||[];for(var i=0;i<a.length;i++)if(a[i]&&a[i].kind==='fwd'&&a[i].from==='ta')return true;return false;})()`, 12000);
    await ev(`(function(){try{delete navigator.webdriver}catch(e){}return 1;})()`);
    if (!chain) {
      const dbg = await ev(`(function(){
        var a=XZ.chat(window.__chainGid).msgs||[];
        return {
          kinds:a.slice(-8).map(function(m){return m&&((m.from||'?')+':'+(m.kind||'text'));}),
          watchOn:XZ.watchOn(${JSON.stringify(ids.c0)}),
          live:(XZ.liveMembers(window.__chainGid)||[]).map(function(x){return x.id;}),
          scope:XZ.watchScopeOf(${JSON.stringify(ids.c0)}),
          cfg:XZ.watchCfg(),
          leakReady:XZ.watchLeakReady(${JSON.stringify(ids.c0)}),
          bucket:XZ.data.watch.byCid[${JSON.stringify(ids.c0)}]
        };
      })()`);
      console.log('    DEBUG ' + JSON.stringify(dbg));
    }
    ok('群里真回话链落下转来卡', chain);
    const chainM = await ev(`(function(){var a=XZ.chat(window.__chainGid).msgs||[];for(var i=a.length-1;i>=0;i--)if(a[i]&&a[i].kind==='fwd'&&a[i].from==='ta')return {sender:a[i].sender,id:a[i].id};return null;})()`);
    ok('链上转来卡署监视者名', !!(chainM && chainM.sender === ids.c0), JSON.stringify(chainM));
    /* 反向：关掉监视再发一轮，不再落新卡 */
    await ev(`(function(){
      XZ.watchOnSet(${JSON.stringify(ids.c0)},false);
      XZ.touch(); return 1;
    })()`);
    const nBefore = await ev(`(XZ.chat(window.__chainGid).msgs||[]).filter(function(m){return m&&m.kind==='fwd';}).length`);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='量具-关掉后再说一句';document.querySelector('#cxSend').click();return 1;})()`);
    await sleep(4500);
    const nAfter = await ev(`(XZ.chat(window.__chainGid).msgs||[]).filter(function(m){return m&&m.kind==='fwd';}).length`);
    ok('反向：收回监视后群里不再转来', nAfter === nBefore, 'before=' + nBefore + ' after=' + nAfter);

    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n' + '='.repeat(64));
    console.log('PASS ' + pass + '  FAIL ' + fail);
    console.log('='.repeat(64));
    if (fail > 0) process.exitCode = 1;
  } catch (e) {
    console.error('量具异常：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
  }
})();
