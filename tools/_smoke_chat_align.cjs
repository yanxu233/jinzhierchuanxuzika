/* ===========================================================
   _smoke_chat_align.cjs — 聊天页头像与气泡对齐 + 位置自由美化（2026-12-24）
   用户：「帮我优化聊天页面的默认头像和消息要可以视觉上在同一行。
           因为现在的聊天里，时间轴位置挡住了。怎么优化好？
           并且要自由美化用户可以自己调整位置，
           时间轴的位置和头像与气泡位置，视觉上的位置。」
   守：
     A. 源码 / 样式：.msg 带 msg-has-time；applyLook 写 data-av-align 与
        --av-gap/--av-dx/--av-dy；美化设置与边看边调有头像与气泡位置、
        时间戳 ±100 微调；恢复默认气泡会清掉这些新键；CSS v511；
        英文词表补齐。
     B. 默认档（under）：单行/多行、我/TA 的头像都贴气泡底（不再被时间戳
        往下拽）；时间戳仍在气泡下方；行高/消息间距不塌。
     C. 时间戳胶囊档（pill）同样对齐；切回 under。
     D. 美化设置真操作：对齐 居中/顶部/底部、头像间距、头像左右/上下微调、
        时间戳左右/上下微调都当场生效并落账；行的 ↺ 复原。
     零控制台异常。
   跑法：node tools/_smoke_chat_align.cjs（源码；XZ_SERVE=dist 跑 dist） */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT = 8852;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-chatalign-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}
const srcRoot = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

(async () => {
  console.log('\n=== A. 源码 / 样式 ===');
  const vc = srcRoot('js/view-chuanxun.js'), app = srcRoot('js/app.js'), css = srcRoot('css/muse-views.css'), lang = srcRoot('js/lang-en.js');
  ok('消息行按 timeHTML 挂 msg-has-time（无时间戳的分组段不加）',
    /timeHTML \? ' msg-has-time' : ''/.test(vc) && /rv-peek msg-has-time/.test(vc));
  ok('applyLook 写 data-av-align 与 --av-gap/--av-dx/--av-dy',
    /AVALIGN\s*=\s*\['bottom', 'center', 'top'\]/.test(app) &&
    /root\.setAttribute\('data-av-align', avAlign\)/.test(app) &&
    /put\('--av-gap'/.test(app) && /put\('--av-dx'/.test(app) && /put\('--av-dy'/.test(app));
  ok('美化设置：头像与气泡位置四行＋时间戳 ±100',
    /segRow\('avAlign', 'ext', '对齐'/.test(app) &&
    /rangeRow\('avGap', 'ext', '头像与气泡间距'/.test(app) &&
    /rangeRow\('avDx', 'ext', '头像左右微调'/.test(app) &&
    /rangeRow\('avDy', 'ext', '头像上下微调'/.test(app) &&
    /rangeRow\('tdx', 'ext', '左右微调'[^\n]*-100, 100/.test(app) &&
    /rangeRow\('tdy', 'ext', '上下微调'[^\n]*-100, 100/.test(app));
  ok('边看边调也带头像对齐/间距/微调与时间戳微调',
    /seg\('avAlign', '头像对齐'/.test(app) && /slider\('avGap', 'ext', '头像间距'/.test(app) &&
    /slider\('tdx', 'ext', '时间左右', -100, 100/.test(app) &&
    /slider\('avDy', 'ext', '头像上下'/.test(app));
  ok('恢复默认气泡会清掉新位置键',
    /'tstyle', 'tink', 'tdx', 'tdy', 'avShape', 'avAlign', 'avGap', 'avDx', 'avDy'/.test(app));
  const v511 = css.slice(css.indexOf('v511 · 聊天消息'));
  ok('CSS v511：对齐三档＋间距/微调＋时间戳脱离对齐流（under/pill 留高度）',
    v511.length > 500 &&
    /html\[data-av-align="bottom"\] \.cx \.msg\.msg-in/.test(v511) &&
    /html\[data-av-align="center"\] \.cx \.msg\.msg-in/.test(v511) &&
    /html\[data-av-align="top"\] \.cx \.msg\.msg-in/.test(v511) &&
    /gap:var\(--av-gap,9px\)/.test(v511) &&
    /transform:translate\(var\(--av-dx,0px\),var\(--av-dy,0px\)\)/.test(v511) &&
    /html\[data-tstyle="under"\] \.cx \.msg\.msg-has-time \.mt[\s\S]*?position:absolute;top:100%/.test(v511) &&
    /padding-bottom:calc\(var\(--chat-note-f,11px\) \* 1\.55 \+ 5px\)/.test(v511) &&
    /html\[data-tstyle="pill"\] \.cx \.msg-out\.msg-has-time \.mt/.test(v511));
  ok('英文词表补齐头像与气泡位置与时间戳微调词条',
    /'头像与气泡': 'Avatar & bubble'/.test(lang) && /'头像左右微调': 'Avatar horizontal offset'/.test(lang) &&
    /'底部': 'Bottom'/.test(lang) && /'顶部': 'Top'/.test(lang) &&
    /'时间戳位置': 'Timestamp position'/.test(lang));

  if (process.env.XZ_STATIC_ONLY === '1') {
    console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }

  const srv = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errs = [];
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let page = null;
    for (let i = 0; i < 60 && !page; i++) {
      try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page'); } catch (e) {}
      if (!page) await sleep(250);
    }
    if (!page) throw new Error('no page target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errs.push(String((d && (d.text || (d.exception && d.exception.description))) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ' + JSON.stringify(r.result.exceptionDetails).slice(0, 260));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?align=1#/home' });
    for (let i = 0; i < 120; i++) {
      if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();if(XZ.splash&&XZ.splash.hide)XZ.splash.hide();return 1})()`);
    await ev(`(async function(){try{var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++)await rs[i].unregister();}catch(e){}return 1})()`);
    await sleep(400);
    await ev(`(function(){
      XZ.data.contacts=[{id:'c0',name:'宝宝',sign:'',avatar:'',status:''}];
      XZ.data.activeChat='c0';
      XZ.data.messages={};
      var g=XZ.newGroup({name:'晚安话',category:'主字卡',scope:'public',contactId:''});g.cards=['晚安，好梦','今天辛苦了，早点休息呀','嗯'];
      var now=Date.now();
      XZ.push('ta','今晚有雾，别走河边。',{t:now-300000},'c0');
      XZ.push('me','绕远路了，慢十分钟。',{t:now-240000},'c0');
      XZ.push('ta','这是一条很长很长的消息，用来看看多行气泡和头像的对齐关系是不是自然，看看时间戳会不会把头像往下拽。',{t:now-180000},'c0');
      XZ.push('me','嗯',{t:now-120000},'c0');
      XZ.lookSet('c0','all','ext',{tstyle:'under',avAlign:null,avGap:null,avDx:null,avDy:null,tdx:null,tdy:null});
      XZ.applyLook('c0'); XZ.touch();
      return 1;
    })()`);
    await sleep(700);

    const parseRows = async () => JSON.parse(await ev(`(function(){
      var out=[];
      var list=document.querySelectorAll('#chatList .msg');
      for(var i=0;i<list.length;i++){
        var r=list[i], av=r.querySelector('.mav:not(.is-spacer)'), bub=r.querySelector('.msg-bubble'), mt=r.querySelector('.mt');
        if(!av||!bub||!mt) continue;
        var a=av.getBoundingClientRect(), b=bub.getBoundingClientRect(), t=mt.getBoundingClientRect();
        out.push({id:r.dataset.mid||'', out:r.classList.contains('msg-out'),
          hasTime:r.classList.contains('msg-has-time'),
          aTop:Math.round(a.top*10)/10,aBot:Math.round(a.bottom*10)/10,
          aLeft:Math.round(a.left*10)/10,
          bTop:Math.round(b.top*10)/10,bBot:Math.round(b.bottom*10)/10,
          bLeft:Math.round(b.left*10)/10,bRight:Math.round(b.right*10)/10,
          tTop:Math.round(t.top*10)/10,tBot:Math.round(t.bottom*10)/10,
          tLeft:Math.round(t.left*10)/10,tRight:Math.round(t.right*10)/10});
      }
      return JSON.stringify(out);
    })()`));

    console.log('\n=== B. 默认档：头像贴气泡底，时间戳不拖拽 ===');
    const R0 = await parseRows();
    ok('四条消息都拿到测量（含我/TA、单行/多行）', R0.length === 4, R0.map(r => r.id));
    ok('默认 data-av-align=bottom 且 in/out 都贴气泡底（±1px）',
      (await ev(`document.documentElement.getAttribute('data-av-align')`)) === 'bottom' &&
      R0.every(r => Math.abs(r.aBot - r.bBot) <= 1),
      R0.map(r => ({ id: r.id, d: Math.round((r.aBot - r.bBot) * 10) / 10 })));
    ok('时间戳仍在气泡下方（不再占据头像底对齐）',
      R0.every(r => r.tTop >= r.bBot - 1 && r.aBot < r.tBot - 4),
      R0.map(r => ({ id: r.id, mtTop: r.tTop, bubBot: r.bBot, avBot: r.aBot, mtBot: r.tBot })));
    ok('挂 msg-has-time 且计算定位 absolute（under 脱离对齐流）',
      R0.every(r => r.hasTime) &&
      (await ev(`(function(){var m=document.querySelector('#chatList .msg .mt');return m?getComputedStyle(m).position:null})()`)) === 'absolute');
    const drops = [];
    for (let i = 1; i < R0.length; i++) drops.push(Math.round(R0[i].bTop - R0[i - 1].bBot));
    ok('消息行之间仍留有时间戳高度+原间距（下一条气泡顶 ≥ 上一条底+28）',
      drops.every(d => d >= 28), drops);

    console.log('\n=== C. 时间戳胶囊档 pill ===');
    await ev(`XZ.openBeautySettings('bub')`); await sleep(350);
    await ev(`(function(){var b=document.querySelector('.lk-seg[data-sk="tstyle"] button[data-v="pill"]');if(!b)throw new Error('no pill');b.click();return 1})()`);
    await sleep(300);
    const R1 = await parseRows();
    ok('pill 档头像仍贴气泡底，时间戳仍在气泡下方',
      (await ev(`document.documentElement.getAttribute('data-tstyle')`)) === 'pill' &&
      R1.length === 4 && R1.every(r => Math.abs(r.aBot - r.bBot) <= 1 && r.tTop >= r.bBot - 1),
      R1.map(r => ({ id: r.id, ab: Math.round((r.aBot - r.bBot) * 10) / 10, gap: Math.round((r.tTop - r.bBot) * 10) / 10 })));
    await ev(`(function(){document.querySelector('.lk-seg[data-sk="tstyle"] button[data-v="under"]').click();return 1})()`);
    await sleep(250);

    console.log('\n=== D. 美化设置：自由调位置并落账 ===');
    const has = async sk => ev(`document.querySelectorAll('.lk-seg[data-sk="${sk}"] button').length`);
    ok('新控件在美化气泡页：对齐三档／间距／头像微调／时间戳微调',
      (await has('avAlign')) === 3 &&
      !!(await ev(`!!document.querySelector('.lk-range[data-rk="avGap"]')`)) &&
      !!(await ev(`!!document.querySelector('.lk-range[data-rk="avDx"]')`)) &&
      !!(await ev(`!!document.querySelector('.lk-range[data-rk="avDy"]')`)) &&
      (await ev(`document.querySelector('.lk-range[data-rk="tdx"] input').min`)) === '-100' &&
      (await ev(`document.querySelector('.lk-range[data-rk="tdx"] input').max`)) === '100' &&
      (await ev(`document.querySelector('.lk-range[data-rk="tdy"] input').max`)) === '100');
    const setRange = async (rk, v) => ev(`(function(){var i=document.querySelector('.lk-range[data-rk="${rk}"] input');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    const clickSeg = async (sk, v) => ev(`(function(){var b=document.querySelector('.lk-seg[data-sk="${sk}"] button[data-v="${v}"]');if(!b)throw new Error('no ${sk} ${v}');b.click();return 1})()`);

    await clickSeg('avAlign', 'center'); await sleep(250);
    let R = await parseRows();
    ok('对齐=居中：头像中心与气泡中心一致（±1.5px），落账 avAlign=center',
      (await ev(`document.documentElement.getAttribute('data-av-align')`)) === 'center' &&
      (await ev(`(XZ.lookOf('c0').ext||{}).avAlign`)) === 'center' &&
      R.every(r => Math.abs((r.aTop + r.aBot) / 2 - (r.bTop + r.bBot) / 2) <= 1.5),
      R.map(r => ({ id: r.id, d: Math.round(((r.aTop + r.aBot) / 2 - (r.bTop + r.bBot) / 2) * 10) / 10 })));
    await clickSeg('avAlign', 'top'); await sleep(250);
    R = await parseRows();
    ok('对齐=顶部：头像顶与气泡顶一致（±1px），落账 avAlign=top',
      (await ev(`(XZ.lookOf('c0').ext||{}).avAlign`)) === 'top' &&
      R.every(r => Math.abs(r.aTop - r.bTop) <= 1),
      R.map(r => ({ id: r.id, d: Math.round((r.aTop - r.bTop) * 10) / 10 })));
    await clickSeg('avAlign', 'bottom'); await sleep(250);

    const gapOf = arr => arr.map(r => r.out ? Math.round((r.aLeft - r.bRight) * 10) / 10 : Math.round((r.bLeft - (r.aLeft + 38)) * 10) / 10);
    const G0 = gapOf(R0);
    await setRange('avGap', 22); await sleep(250);
    R = await parseRows();
    const G1 = gapOf(R);
    ok('头像与气泡间距 9→22：水平拉开 13px 并落账 avGap=22',
      (await ev(`getComputedStyle(document.querySelector('#chatList .msg.msg-in')).columnGap`)) === '22px' &&
      (await ev(`(XZ.lookOf('c0').ext||{}).avGap`)) === 22 &&
      G1.every((g, i) => Math.abs(g - G0[i] - 13) <= 1.5),
      { before: G0, after: G1 });

    const baseRow = R.find(r => r.out === false);
    await setRange('avDx', 10); await setRange('avDy', -8); await sleep(300);
    R = await parseRows();
    const moved = R.find(r => r.out === false);
    ok('头像微调：左右 +10、上下 −8 落到头像位置并写变量',
      Math.abs((moved.aLeft - baseRow.aLeft) - 10) <= 1 &&
      Math.abs((moved.aTop - baseRow.aTop) + 8) <= 1 &&
      (await ev(`document.documentElement.style.getPropertyValue('--av-dx')`)).trim() === '10px' &&
      (await ev(`document.documentElement.style.getPropertyValue('--av-dy')`)).trim() === '-8px',
      { dx: Math.round((moved.aLeft - baseRow.aLeft) * 10) / 10, dy: Math.round((moved.aTop - baseRow.aTop) * 10) / 10 });
    await ev(`(function(){['avDx','avDy','avGap'].forEach(function(k){var b=document.querySelector('.lk-range[data-rk="'+k+'"] .lk-rr');if(b)b.click()});return 1})()`);
    await sleep(300);
    ok('行内 ↺ 把间距与头像微调清回随主题（gap 回 9、无位移变量）',
      (await ev(`getComputedStyle(document.querySelector('#chatList .msg.msg-in')).columnGap`)) === '9px' &&
      !(await ev(`document.documentElement.style.getPropertyValue('--av-dx')`)).trim() &&
      !(await ev(`document.documentElement.style.getPropertyValue('--av-dy')`)).trim());

    const t0 = (await parseRows()).find(r => r.out === false);
    await setRange('tdx', -15); await setRange('tdy', 12); await sleep(300);
    R = await parseRows();
    const t1 = R.find(r => r.out === false);
    ok('时间戳微调：左右 −15、上下 +12 生效（范围 ±100）并落账',
      Math.abs((t1.tLeft - t0.tLeft) + 15) <= 1 &&
      Math.abs((t1.tTop - t0.tTop) - 12) <= 1 &&
      (await ev(`document.documentElement.style.getPropertyValue('--mt-dx')`)).trim() === '-15px' &&
      (await ev(`document.documentElement.style.getPropertyValue('--mt-dy')`)).trim() === '12px' &&
      (await ev(`(XZ.lookOf('c0').ext||{}).tdx`)) === -15 &&
      (await ev(`(XZ.lookOf('c0').ext||{}).tdy`)) === 12,
      { dx: Math.round((t1.tLeft - t0.tLeft) * 10) / 10, dy: Math.round((t1.tTop - t0.tTop) * 10) / 10 });
    await ev(`XZ.save(); XZ.load(); XZ.applyLook('c0');`); await sleep(250);
    ok('存档读回后 data-av-align / 时间戳微调仍在',
      (await ev(`document.documentElement.getAttribute('data-av-align')`)) === 'bottom' &&
      (await ev(`document.documentElement.style.getPropertyValue('--mt-dx')`)).trim() === '-15px');
    ok('全程无控制台异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  FAIL  运行异常: ' + (e && e.message));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.kill(); } catch (e) {}
  }
  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
