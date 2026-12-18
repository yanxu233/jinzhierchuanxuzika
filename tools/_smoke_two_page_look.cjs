'use strict';
/* 双页 look 竞争量具（2026-12-03，iQOO Neo 7 用户报「美化再次美化回初始」）
   病根：主页改美化、浮窗页/第二实例在旁边高频落盘，主页每次写都撞上「盘上比本页新」
   ——写前闸认领（syncInPlace 整份覆盖）把本页挂起的未落盘改动整个洗掉。实测修前
   12 次美化编辑只活 0~3 次，而消息（浮窗页自己写的）一条不少＝用户口径
   「只有美化回、聊天记录不丢、常用浮窗」。
   修法＝core.js 三方合并（以本页上次同步点为基准：本页改过的键保本页、对方改过的
   认对方、chats 按消息并集、settings 按子键拆），合并完照常落盘。
   [R] 反向对照：XZ._mergeOff=true 关掉合并 → 同场景下编辑应大量丢失（量具确实
       量的是那个机制，不是空转）。
   [S] 正向：合并开着 → 12 次编辑全存活；心跳消息一条不少；浮窗页内存收敛到末值。 */
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT_A = 8895, PORT_B = 8896;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x ? '  ' + x : '')); } };

async function withSession(port, tag, fn) {
  const BASE = 'http://127.0.0.1:' + port + '/index.html';
  const PROFILE = path.join(os.tmpdir(), 'xz-tp-' + tag + '-' + Date.now());
  const server = spawn('python', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let devPort = 0;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { } if (!devPort) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    const openTab = url => new Promise((res, rej) => { const req = http.request({ host: '127.0.0.1', port: devPort, path: '/json/new?' + encodeURIComponent(url), method: 'PUT' }, r2 => { let s = ''; r2.on('data', d => s += d); r2.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }); req.on('error', rej); req.end(); });
    function connect(tgt) {
      return new Promise((res, rej) => {
        const ws = new WebSocket(tgt.webSocketDebuggerUrl);
        const st = { ws, id: 0, waits: new Map(), errs: [] };
        ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && st.waits.has(m.id)) { st.waits.get(m.id)(m); st.waits.delete(m.id); return; } if (m.method === 'Runtime.exceptionThrown') st.errs.push(String(m.params.exceptionDetails && m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || '').slice(0, 180)); };
        ws.onopen = () => res(st); ws.onerror = rej;
      });
    }
    const send = (st, method, params) => new Promise(res => { const mid = ++st.id; st.waits.set(mid, res); st.ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (st, expr) => {
      const r = await send(st, 'Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('页面异常: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 160));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const pick = async (wantId) => {
      const pages = (await getJSON('/json/list')).filter(x => x.type === 'page' && String(x.url || '').indexOf('chrome-extension://') !== 0);
      return pages.find(x => x.id === wantId) || pages[pages.length - 1];
    };
    const bootTab = async url => {
      const t = await openTab(url); await sleep(2600); const st = await connect(await pick(t.id)); await send(st, 'Runtime.enable');
      await ev(st, `(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');return 1;})()`);
      for (let i = 0; i < 30; i++) { if (await ev(st, `typeof XZ === 'object' && !!XZ.data && !!XZ.lookSet`)) break; await sleep(200); }
      /* 等快照闸放行（2026-12-03）：全新档案 snapHold 按住落盘最多 8 秒（load 兜底钟），
         开机窗里的碰撞拍会被 persist 的 snapHold 闸静默拦下——那是开机窗噪声，
         不是要量的双页撞车机制。空档案 + weight 0 才按，真实用户档有内容不受影响。 */
      for (let i = 0; i < 40; i++) { if (await ev(st, `!XZ.snapHold || !XZ.snapHold()`)) break; await sleep(300); }
      await sleep(300); return st;
    };
    return await fn({ BASE, bootTab, ev });
  } finally {
    try { chrome.kill(); } catch (e) { } try { server.kill(); } catch (e) { }
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
  }
}

/* 一轮双页竞争：mergeOff=true 时先给两页挂上 XZ._mergeOff。返回 {saved, beats, hbOk, hbAll, bLook} */
async function race(port, tag, mergeOff, hbMs) {
  return await withSession(port, tag, async H => {
    const B = await H.bootTab(H.BASE + '?_ms=' + tag + '&float=1&cid=c0#/home');
    await sleep(400);
    const A = await H.bootTab(H.BASE + '?_ms=' + tag + 'm#/home');
    if (mergeOff) {
      await H.ev(A, `XZ._mergeOff = true`);
      await H.ev(B, `XZ._mergeOff = true`);
    }
    let bStop = false, hbOk = 0, hbErr = 0;
    (async () => { let n = 0; while (!bStop) { n++; try { const r = await H.ev(B, `(function(){try{var m=XZ.chat('c0');m.msgs.push({t:Date.now(),by:'ta',kind:'text',text:'心跳'+${n}});XZ.save();return 'ok';}catch(e){return 'ERR:'+e.message;}})()`); if (r === 'ok') hbOk++; else hbErr++; } catch (e) { hbErr++; } await sleep(800); } })();
    await sleep(1200);
    const BEATS = 10;
    let saved = 0;
    for (let i = 1; i <= BEATS; i++) {
      await H.ev(A, `XZ.lookSet('c0','all','me',${100 + i})`);
      await sleep(3200);
      const mem = await H.ev(A, `XZ.data.settings.look.me`);
      const dsk = await H.ev(A, `(JSON.parse(localStorage.getItem('xuzika-v1')||'{}').settings.look||{}).me`);
      if (Number(mem) === 100 + i && Number(dsk) === 100 + i) saved++;
    }
    bStop = true;
    await sleep(1200);
    const hbAll = await H.ev(A, `XZ.chat('c0').msgs.length`);
    const bLook = await H.ev(B, `(XZ.data.settings.look||{}).me`);
    return { saved, beats: BEATS, hbOk, hbErr, hbAll, bLook, aErrs: A.errs.length, bErrs: B.errs.length };
  });
}

/* 确定性碰撞一轮：A 改 look 后立刻（在 120ms 防抖窗口内）让 B 写一笔，
   A 落盘时必撞「盘上更新」。返回 mem/disk 上的最终 look 值。 */
async function collide(H, A, B, val) {
  await H.ev(A, `XZ.lookSet('c0','all','me',${val})`);
  /* B 的写必须真的落进 A 的 120ms 防抖窗口：save 后立刻 flush 掉防抖 */
  await H.ev(B, `(function(){var m=XZ.chat('c0');m.msgs.push({t:Date.now(),by:'ta',kind:'text',text:'撞'});XZ.save();if(XZ.flush)XZ.flush();return 1;})()`);
  await sleep(1800);
  const mem = await H.ev(A, `XZ.data.settings.look.me`);
  const dsk = await H.ev(A, `(JSON.parse(localStorage.getItem('xuzika-v1')||'{}').settings.look||{}).me`);
  return { mem: Number(mem), dsk: Number(dsk) };
}

/* 反向碰撞一轮：浮窗页 B 改 look 后立刻（在 B 自己的 120ms 防抖窗口内）让主页 A
   写一笔并 flush——A 落盘必撞「盘上更新」，B 落盘必撞「A 刚写的账」。
   验证合并是双向的：不只是主页保美化，浮窗页的挂起改动也保。 */
async function collideR(H, A, B, val) {
  await H.ev(B, `XZ.lookSet('c0','all','me',${val})`);
  await H.ev(A, `(function(){var m=XZ.chat('c0');m.msgs.push({t:Date.now(),by:'me',kind:'text',text:'主页撞'});XZ.save();if(XZ.flush)XZ.flush();return 1;})()`);
  await sleep(1800);
  const mem = await H.ev(B, `XZ.data.settings.look.me`);
  const dsk = await H.ev(B, `(JSON.parse(localStorage.getItem('xuzika-v1')||'{}').settings.look||{}).me`);
  return { mem: Number(mem), dsk: Number(dsk) };
}

(async () => {
  console.log('\n[R] 反向对照：XZ._mergeOff=true + 防抖窗口内精准碰撞 → 撞车的那笔必丢');
  await withSession(PORT_A, 'off', async H => {
    const B = await H.bootTab(H.BASE + '?_ms=r&float=1&cid=c0#/home');
    await sleep(400);
    const A = await H.bootTab(H.BASE + '?_ms=rm#/home');
    await H.ev(A, `XZ._mergeOff = true`);
    await H.ev(B, `XZ._mergeOff = true`);
    await sleep(600);
    let lost = 0;
    for (let i = 1; i <= 5; i++) {
      const r = await collide(H, A, B, 200 + i);
      if (!(r.mem === 200 + i && r.dsk === 200 + i)) lost++;
    }
    console.log('  关合并：5 笔窗口内碰撞，丢了 ' + lost + ' 笔');
    ok('反向对照：关合并时窗口内碰撞的编辑被吃掉（≥3/5）', lost >= 3, 'lost=' + lost);
    /* 收尾：再普通改一笔（无碰撞），确认老路径本身还能落盘（排除量具自身坏掉） */
    await H.ev(A, `XZ.lookSet('c0','all','me',299)`);
    await sleep(1500);
    const tail = await H.ev(A, `(JSON.parse(localStorage.getItem('xuzika-v1')||'{}').settings.look||{}).me`);
    ok('反向对照：无碰撞时老路径照常落盘（量具自身有效）', Number(tail) === 299, 'disk=' + tail);
  });

  console.log('\n[S] 正向：三方合并开着 → 同样的窗口内碰撞全部存活、消息全保、两页收敛');
  await withSession(PORT_B, 'on', async H => {
    const B = await H.bootTab(H.BASE + '?_ms=s&float=1&cid=c0#/home');
    await sleep(400);
    const A = await H.bootTab(H.BASE + '?_ms=sm#/home');
    let bStop = false, hbOk = 0, hbErr = 0;
    (async () => { let n = 0; while (!bStop) { n++; try { const r = await H.ev(B, `(function(){try{var m=XZ.chat('c0');m.msgs.push({t:Date.now(),by:'ta',kind:'text',text:'心跳'+${n}});XZ.save();return 'ok';}catch(e){return 'ERR:'+e.message;}})()`); if (r === 'ok') hbOk++; else hbErr++; } catch (e) { hbErr++; } await sleep(800); } })();
    await sleep(800);
    let survived = 0;
    for (let i = 1; i <= 5; i++) {
      const r = await collide(H, A, B, 300 + i);
      if (r.mem === 300 + i && r.dsk === 300 + i) survived++;
    }
    bStop = true;
    console.log('  开合并：5 笔窗口内碰撞，活了 ' + survived + ' 笔（心跳 ok=' + hbOk + ' err=' + hbErr + '）');
    ok('窗口内碰撞的编辑全存活（5/5）', survived === 5, 'survived=' + survived);
    await sleep(1500);
    const hbAll = await H.ev(A, `XZ.chat('c0').msgs.length`);
    const bLook = await H.ev(B, `(XZ.data.settings.look||{}).me`);
    ok('心跳消息基本一条不少（两页竞争不吃消息，容最后一拍在途）', hbErr === 0 && hbAll >= hbOk - 2, 'hbOk=' + hbOk + ' 盘上=' + hbAll);
    ok('浮窗页内存收敛到末值（305）', Number(bLook) === 305, 'bLook=' + bLook);
    ok('两页全程无未捕获异常', A.errs.length === 0 && B.errs.length === 0, 'a=' + A.errs.length + ' b=' + B.errs.length);
  });

  console.log('\n[S2] 反方向：主页高频写、浮窗页改东西 → 浮窗页的挂起改动也要保住（合并双向）');
  await withSession(PORT_B, 'rev', async H => {
    const B = await H.bootTab(H.BASE + '?_ms=s2&float=1&cid=c0#/home');
    await sleep(400);
    const A = await H.bootTab(H.BASE + '?_ms=s2m#/home');
    let aStop = false, aOk = 0, aErr = 0;
    /* 主页每 800ms 写一条消息（模拟主页那边在聊天） */
    (async () => { let n = 0; while (!aStop) { n++; try { const r = await H.ev(A, `(function(){try{var m=XZ.chat('c0');m.msgs.push({t:Date.now(),by:'me',kind:'text',text:'主页心跳'+${n}});XZ.save();return 'ok';}catch(e){return 'ERR:'+e.message;}})()`); if (r === 'ok') aOk++; else aErr++; } catch (e) { aErr++; } await sleep(800); } })();
    await sleep(800);
    let survived = 0;
    for (let i = 1; i <= 5; i++) {
      const r = await collideR(H, A, B, 400 + i);
      console.log('    拍' + i + ': Bmem=' + r.mem + ' disk=' + r.dsk + ' (期望 ' + (400 + i) + ')');
      if (r.mem === 400 + i && r.dsk === 400 + i) survived++;
    }
    console.log('  开合并（浮窗页编辑）：5 笔窗口内碰撞，活了 ' + survived + ' 笔（主页心跳 ok=' + aOk + ' err=' + aErr + '）');
    ok('浮窗页窗口内碰撞的编辑全存活（5/5）', survived === 5, 'survived=' + survived);
    /* 同会话小反向对照：临时关掉合并，同场景必丢（证明量具量的是那个机制） */
    await H.ev(A, `XZ._mergeOff = true`);
    await H.ev(B, `XZ._mergeOff = true`);
    await sleep(400);
    let lost = 0;
    for (let i = 1; i <= 4; i++) {
      const r = await collideR(H, A, B, 450 + i);
      if (!(r.mem === 450 + i && r.dsk === 450 + i)) lost++;
    }
    console.log('  关合并（浮窗页编辑）：4 笔窗口内碰撞，丢了 ' + lost + ' 笔');
    ok('反向对照：关合并时浮窗页的编辑也被吃掉（≥2/4）', lost >= 2, 'lost=' + lost);
    aStop = true;
    await sleep(1200);
    const aAll = await H.ev(A, `XZ.chat('c0').msgs.length`);
    ok('主页心跳消息基本一条不少（容最后一拍在途）', aErr === 0 && aAll >= aOk - 2, 'aOk=' + aOk + ' 盘上=' + aAll);
    ok('两页全程无未捕获异常', A.errs.length === 0 && B.errs.length === 0, 'a=' + A.errs.length + ' b=' + B.errs.length);
  });

  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
