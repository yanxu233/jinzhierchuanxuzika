/* ===========================================================
   _smoke_ask_img_view.cjs — 提问里的图片也能点开看大图（2026-12-27）
   跑法：node tools/_smoke_ask_img_view.cjs（自起随机端口 + 无头 Chrome；不出网；
         XZ_SERVE=dist 量产物；静态判据一律读源码）

   用户口径：「提问功能里的图片无法点击查看啊。」

   守这些：
     A 静态接线：
       1. view-chuanxun.js bubblePicOf 认 .msg-bubble.askc img（题目/选项/答出配图），
          引用缩略图不算；可点作答的选项（button.askc-opt）里的图也算（点图开灯箱，
          click 里 askOptImg 先认领，不作答）；
       2. bubblePicSel 认提问卡（重画后按第几张找回）；
       3. ask.js 提问记录里摊开的卡面配图（.askh-card img → XZ.imgLight / xzAskLight）；
       4. ask.js 出题面板缩略图（.ask-th img → XZ.imgLight / xzAskLight）。
     B 聊天里的提问卡（真触摸）：
       题目配图 .askc-qi、选项配图 .askc-oi（已答/只读）、答出来的配图 .askc-draw-oi
       点一下都弹 #xzChatLight 灯箱，灯里是整张图，× 可收。
     C 反问卡（TA 问我在等答）：选项图住在 button.askc-opt 里，点图＝开灯箱、不作答；
       点选项文字 / 卡号照旧作答；纯图选项点图看大图、点卡号作答；
       同一张卡的题目配图点一下照常开灯；答完后选项图点开看大图。
     D 提问记录页：摊开某一条，点 .askh-card 里的配图 → #xzAskLight 灯箱。
     E 出题面板：配图缩略图 .ask-th img 点一下 → #xzAskLight 灯箱；× 删图照旧。
     F 零控制台异常。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-img-view-' + Date.now());
const VW = 430, VH = 900;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const cxSrc = src('js/view-chuanxun.js');
const askSrc = src('js/ask.js');

console.log('=== 提问卡配图点开看大图（' + (process.env.XZ_SERVE === 'dist' ? 'dist 产物' : '源码') + '） ===');

console.log('\n[A] 静态接线');
ok('A1 聊天 bubblePicOf 认提问卡配图（含可点选项里的图），引用缩略图不算，点图不开作答',
  /var aimg = t\.closest\('\.msg-bubble\.askc img'\)/.test(cxSrc) &&
  /aimg\.closest\('\.msg-quote'\) \|\| aimg\.classList\.contains\('q-thumb'\)/.test(cxSrc) &&
  /return aimg;\n        \}/.test(cxSrc) &&
  /var askOptImg = e\.target && e\.target\.closest \? e\.target\.closest\('\.askc-opt img'\) : null;/.test(cxSrc) &&
  !/aimg\.closest\('button\.askc-opt'\) \? null : aimg/.test(cxSrc));
ok('A2 bubblePicSel 认提问卡（整表重画后按消息 id＋第几张找回）',
  /if \(img && img\.closest && img\.closest\('\.msg-bubble\.askc'\)\) return '\.msg-bubble\.askc img';/.test(cxSrc));
ok('A3 提问记录里摊开的卡面配图点开（.askh-card img → XZ.imgLight，xzAskLight）',
  /closest\('\.askh-card img'\)/.test(askSrc) &&
  /XZ\.imgLight\(hSrc, 'xzAskLight', hSeed\)/.test(askSrc) &&
  /XZ\.imgLight\(u, 'xzAskLight', hSeed\)/.test(askSrc));
ok('A4 出题面板缩略图点开看大图（.ask-th img → XZ.imgLight，xzAskLight）',
  /closest\('\.ask-th img'\)/.test(askSrc) &&
  /XZ\.imgLight\(thSrc, 'xzAskLight'/.test(askSrc) &&
  /var b = e\.target\.closest \? e\.target\.closest\('\.ask-th-x'\) : null;/.test(askSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const SPORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + SPORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_aiv=' + navToken + '#/home' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) break;
        await sleep(150);
      }
      for (let i = 0; i < 30; i++) {
        const has = await ev(`!!document.querySelector('.hello .hello-x')`);
        if (has) break;
        await sleep(200);
      }
      await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
      await sleep(400);
      await ev(`(function(){['#boot','.hello','.gate','.confirm'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){e.remove();});});return 1;})()`);
      await sleep(300);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    const SVG = (w, h, fill) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/><text x="24" y="${Math.round(h / 2)}" font-size="80" fill="#334">放大看这些字</text></svg>`);
    const G = SVG(1000, 600, '#c9d6e5');

    const touch = (type, pts) => send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(p => ({ x: p.x, y: p.y, id: p.id, radiusX: 6, radiusY: 6, force: 1 })) });
    const tapAt = async (x, y, hold) => {
      await touch('touchStart', [{ x, y, id: 1 }]);
      await sleep(hold == null ? 60 : hold);
      await touch('touchEnd', []);
    };
    const centerIn = (rowSel, imgSel, nth) => ev(`(function(){
      var row = document.querySelector(${JSON.stringify(rowSel)});
      if (!row) return null;
      var imgs = row.querySelectorAll(${JSON.stringify(imgSel)});
      var im = imgs[${nth || 0}];
      if (!im) return null;
      im.scrollIntoView({block:'center'});
      var r = im.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
      return { x: r.left + r.width/2, y: r.top + r.height/2, w: Math.round(r.width), h: Math.round(r.height),
        hitIsImg: hit === im, n: imgs.length };
    })()`);
    const centerSel = (sel, nth) => ev(`(function(){
      var imgs = document.querySelectorAll(${JSON.stringify(sel)});
      var im = imgs[${nth || 0}];
      if (!im) return null;
      im.scrollIntoView({block:'center'});
      var r = im.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
      return { x: r.left + r.width/2, y: r.top + r.height/2, w: Math.round(r.width), h: Math.round(r.height),
        hitIsImg: hit === im, n: imgs.length };
    })()`);
    const light = (lid) => ev(`(function(){
      var d = document.getElementById(${JSON.stringify(lid || 'xzChatLight')});
      if (!d) return null;
      var im = d.querySelector('img');
      return { cls: d.className, src: String(im.getAttribute('src') || '').slice(0, 22),
        w: Math.round(im.getBoundingClientRect().width), top: !!(XZ.topLayer && XZ.topLayer() && XZ.topLayer().node === d) };
    })()`);
    const closeLight = async (lid) => {
      await ev(`(function(){var d=document.getElementById(${JSON.stringify(lid || 'xzChatLight')});if(!d)return 1;var x=d.querySelector('.wf-light-x');if(x)x.click();return 1;})()`);
      await sleep(180);
      return !(await light(lid));
    };

    /* 造三张提问卡：
       q   ：我发的单选（已答、抽中第 1 行）—— 题目配图 / 选项配图 / 答出来的配图
       tq  ：TA 反问我的单选（还在等答）—— 题目配图 / 选项配图（选项是 button）
       tqi ：TA 反问我的单选（还在等答）—— 第 1 行是纯图选项（没文字） */
    const ids = await ev(`(function(){
      var G = ${JSON.stringify(G)};
      var q = XZ.push('me', '这组图里你选哪张？', { kind:'ask', ask: {
        type:'choice', opts:['图文一','纯文字二'],
        optImgs:[{k:'aiv-q-opt1', in:G}, null],
        imgs:[{k:'aiv-q-img1', in:G}],
        status:'answered', pickIdx:0, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0
      } });
      var tq = XZ.push('ta', '你喜欢哪张图？', { kind:'ask', ask: {
        type:'choice', opts:['图文甲','纯文字乙'],
        optImgs:[{k:'aiv-t-opt1', in:G}, null],
        imgs:[{k:'aiv-t-img1', in:G}],
        status:'waiting', by:'ta', src:'',
        pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0
      } });
      var tqi = XZ.push('ta', '只配图的那种选项', { kind:'ask', ask: {
        type:'choice', opts:['','纯文字乙'],
        optImgs:[{k:'aiv-ti-opt1', in:G}, null],
        imgs:[],
        status:'waiting', by:'ta', src:'',
        pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0
      } });
      XZ.touch();
      return { q:q.id, tq:tq.id, tqi:tqi.id };
    })()`);
    await sleep(900);

    console.log('\n[B] 聊天里的提问卡：题目配图 / 选项配图 / 答出来的配图');
    const qCases = [
      ['题目配图 .askc-qi', '.askc-qi', 0],
      ['选项配图 .askc-oi（已答后是只读 div）', '.askc-oi', 0],
      ['答出来的配图 .askc-draw-oi', '.askc-draw-oi', 0]
    ];
    for (const [name, sel, nth] of qCases) {
      const c = await centerIn(`#chatList .msg[data-mid="${ids.q}"] .msg-bubble.askc`, sel, nth);
      await sleep(260);
      if (!c) { ok(name + '：节点在', false); continue; }
      await tapAt(c.x, c.y);
      await sleep(380);
      const L = await light('xzChatLight');
      ok(name + '：点一下开灯（wf-light imgv / 灯里是整张图 / 层栈最上层）',
        !!L && L.cls.indexOf('wf-light imgv') === 0 && L.src.indexOf('data:image/svg+xml;') === 0 && L.top,
        { L: L, c: c });
      ok(name + '：灯里图按屏宽收住（≤92vw）', !!L && L.w <= Math.floor(VW * 0.92) + 1, L && L.w);
      const closed = await closeLight('xzChatLight');
      ok(name + '：× 收起后灯不在', closed);
    }

    console.log('\n[C] 反问卡（TA 问我在等答）：选项图开灯箱不误作答 · 文字/卡号照常作答');
    {
      /* 量坐标与点下去要连着做：中间隔一拍时若列表有动静（作答引出的回话/回声重排），
         旧坐标就落到别处去了。 */
      const tapAsk = async (mid, sel, nth) => {
        const c = await centerIn(`#chatList .msg[data-mid="${mid}"] .msg-bubble.askc`, sel, nth);
        if (c) await tapAt(c.x, c.y);
        return c;
      };
      const askState = (mid) => ev(`(function(){var m=null;(XZ.chat(XZ.contactId()).msgs||[]).forEach(function(x){if(x.id===${JSON.stringify(mid)})m=x;});return m&&m.ask?{status:m.ask.status,pickIdx:m.ask.pickIdx}:null;})()`);

      const qc = await tapAsk(ids.tq, '.askc-qi', 0);
      await sleep(380);
      const Lq = await light('xzChatLight');
      ok('反问卡题目配图：点一下开灯', !!Lq && Lq.src.indexOf('data:image/svg+xml;') === 0, { Lq: Lq, qc: qc });
      ok('反问卡题目配图：× 收起', await closeLight('xzChatLight'));

      /* 选项图住在 button.askc-opt 里：点图＝开灯箱，不误作答 */
      const oc = await tapAsk(ids.tq, 'button.askc-opt .askc-oi', 0);
      await sleep(480);
      const Lo = await light('xzChatLight');
      const stWait = await askState(ids.tq);
      ok('反问卡选项图（button 里）：点一下开灯箱（整张图）',
        !!Lo && Lo.src.indexOf('data:image/svg+xml;') === 0, { Lo: Lo, oc: oc });
      ok('反问卡选项图：点图不作答（仍等答、pickIdx 空）',
        !!stWait && stWait.status === 'waiting' && stWait.pickIdx == null, stWait);
      ok('反问卡选项图：× 收起', await closeLight('xzChatLight'));

      /* 点选项文字（第 2 行）照旧作答 */
      const tc = await tapAsk(ids.tq, '.askc-opt .askc-t', 1);
      await sleep(700);
      const st1 = await askState(ids.tq);
      ok('反问卡选项文字：点一下照旧作答（选第 2 行）',
        !!st1 && st1.status === 'answered' && st1.pickIdx === 1, { st1: st1, tc: tc });

      /* 答完那张卡不再是点击态：选项图从 button 里解放出来，点它现在能开灯。
         先等 TA 回话（reactTa 900~2500ms 后落一条，整表会重排）落定，免得点在旧坐标上。 */
      await sleep(2900);
      const oc2 = await tapAsk(ids.tq, '.askc-oi', 0);
      if (oc2) {
        await sleep(380);
        const L2 = await light('xzChatLight');
        ok('反问卡答完后选项图：点一下开灯', !!L2 && L2.src.indexOf('data:image/svg+xml;') === 0, { L2: L2, oc2: oc2 });
        ok('反问卡答完后选项图：× 收起', await closeLight('xzChatLight'));
      } else {
        ok('反问卡答完后选项图：点一下开灯', false, '找不到 .askc-oi');
        ok('反问卡答完后选项图：× 收起', false);
      }

      /* 纯图选项（没文字）：点图看大图、点卡号作答。
         先等上一拍作答引出的动静（TA 的回话/回声）落定，再当场量坐标当场点。 */
      await sleep(700);
      const ic = await tapAsk(ids.tqi, 'button.askc-opt .askc-oi', 0);
      await sleep(480);
      const Li = await light('xzChatLight');
      const stiWait = await askState(ids.tqi);
      ok('纯图选项：点图开灯箱、不误作答',
        !!Li && Li.src.indexOf('data:image/svg+xml;') === 0 &&
        !!stiWait && stiWait.status === 'waiting' && stiWait.pickIdx == null, { Li: Li, stiWait: stiWait, ic: ic });
      ok('纯图选项：× 收起', await closeLight('xzChatLight'));
      const nc = await tapAsk(ids.tqi, 'button.askc-opt .askc-no', 0);
      await sleep(700);
      const sti1 = await askState(ids.tqi);
      ok('纯图选项：点卡号照旧作答（选第 1 行）',
        !!sti1 && sti1.status === 'answered' && sti1.pickIdx === 0, { sti1: sti1, nc: nc });
    }

    console.log('\n[D] 提问记录页：摊开的卡面配图');
    {
      await ev(`XZ.Ask.history()`);
      for (let i = 0; i < 30; i++) {
        const has = await ev(`!!document.querySelector('.ov .askh-card') || !!document.querySelector('.ov .dvhist-row[data-exp]')`);
        if (has) break;
        await sleep(150);
      }
      await sleep(200);
      await ev(`(function(){var r=document.querySelector('.ov .dvhist-row[data-exp="${ids.q}"]');if(r){r.scrollIntoView({block:'center'});}return 1;})()`);
      await sleep(200);
      /* 若还没摊开点这一行 */
      const opened = await ev(`!!document.querySelector('.ov .dvhist-item.open .askh-card')`);
      if (!opened) {
        const rc = await centerSel(`.ov .dvhist-row[data-exp="${ids.q}"]`, 0);
        if (rc) { await tapAt(rc.x, rc.y); await sleep(500); }
      }
      const c = await centerIn('.ov .askh-card', '.askc-qi', 0);
      await sleep(260);
      if (c) {
        await tapAt(c.x, c.y);
        await sleep(420);
        const L = await light('xzAskLight');
        ok('提问记录：摊开的卡面配图点一下开灯（#xzAskLight，层栈最上层）',
          !!L && L.cls.indexOf('wf-light imgv') === 0 && L.src.indexOf('data:image/svg+xml;') === 0 && L.top, L);
        ok('提问记录：× 收起', await closeLight('xzAskLight'));
      } else {
        ok('提问记录：摊开的卡面配图点一下开灯（#xzAskLight，层栈最上层）', false, '找不到 .askh-card img');
        ok('提问记录：× 收起', false);
      }
      await ev(`(function(){if(XZ.closeSheet)XZ.closeSheet();return 1;})()`);
      await sleep(300);
    }

    console.log('\n[E] 出题面板：配图缩略图');
    {
      await ev(`XZ.Ask.open()`);
      await sleep(500);
      const hasPanel = await ev(`!!document.querySelector('#askPanel') && !document.querySelector('#askPanel').hidden && !!document.querySelector('#askImgBtn')`);
      if (hasPanel) {
        /* 打桩选图：一次回一张带内联预览的图（不真开文件框） */
        await ev(`(function(){window.__pickSaved = XZ.media.pickImages; XZ.media.pickImages = function(cb){ cb([{key:'aiv-panel-1', inline:${JSON.stringify(G)}}]); }; return 1;})()`);
        await ev(`(function(){document.querySelector('#askImgBtn').click();return 1;})()`);
        await sleep(500);
        const thN = await ev(`document.querySelectorAll('#askThumbs .ask-th img').length`);
        ok('出题面板：配图缩略图渲染出来', thN === 1, thN);
        const c = await centerIn('#askThumbs', '.ask-th img', 0);
        await sleep(260);
        if (c) {
          await tapAt(c.x, c.y);
          await sleep(420);
          const L = await light('xzAskLight');
          ok('出题面板：点缩略图开灯（#xzAskLight，灯里是那张预览图）',
            !!L && L.cls.indexOf('wf-light imgv') === 0 && L.src.indexOf('data:image/svg+xml;') === 0 && L.top, L);
          ok('出题面板：× 收起', await closeLight('xzAskLight'));
          ok('出题面板：关灯后缩略图还在（没被误删）', (await ev(`document.querySelectorAll('#askThumbs .ask-th').length`)) === 1);
        } else {
          ok('出题面板：点缩略图开灯（#xzAskLight，灯里是那张预览图）', false, '找不到 .ask-th img');
          ok('出题面板：× 收起', false);
          ok('出题面板：关灯后缩略图还在（没被误删）', false);
        }
        await ev(`(function(){if(window.__pickSaved){XZ.media.pickImages = window.__pickSaved;delete window.__pickSaved;}return 1;})()`);
        await ev(`(function(){var b=document.querySelector('[data-act="ask-close"]');if(b)b.click();return 1;})()`);
      } else {
        ok('出题面板：配图缩略图渲染出来', false, '面板没打开');
        ok('出题面板：点缩略图开灯（#xzAskLight，灯里是那张预览图）', false);
        ok('出题面板：× 收起', false);
        ok('出题面板：关灯后缩略图还在（没被误删）', false);
      }
    }

    console.log('\n[F] 控制台');
    ok('零控制台异常 / 未捕获异常', exceptions.length === 0, exceptions.slice(0, 5));
  } catch (e) {
    fail++;
    console.log('  ✗ 运行中断：' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n=== 结果：' + pass + ' 过 / ' + fail + ' 败 ===');
  process.exit(fail ? 1 : 0);
})();
