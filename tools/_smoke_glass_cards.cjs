/* ===========================================================
   _smoke_glass_cards.cjs — 提问 / 红包 玻璃化收口（2026-12-18 v460）
   跑法：node tools/_smoke_glass_cards.cjs（自起 8799 server）
   量：提问卡/红包卡是半透玻璃（18px 圆角 + backdrop blur，无装订线/无稿纸线/无旋转），
       出题卷与红包面板同步胶囊分段 + 圆角输入；夜间换深色玻璃；零异常。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8799;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-glass-smoke-' + Date.now());
process.on('exit', () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {} try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {} } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
(async () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const v460 = css.slice(css.indexOf('v460 · 提问 / 红包'));
  ok('v460 段存在且提问/红包卡改玻璃（半透变量 + 18px 圆角 + blur）',
    /--akc-surface/.test(v460) && /--rp-surface/.test(v460) &&
    /border-radius:18px/.test(v460) && /backdrop-filter:blur\(18px\)/.test(v460));
  ok('v460 撤掉纸面记号（装订线 ::before content:none、红包题签横排、留言无稿纸线、答案卡不旋转）',
    /\.msg \.msg-bubble\.askc::before\{content:none\}/.test(v460) &&
    /writing-mode:horizontal-tb/.test(v460) &&
    /\.rp-wishwrap\{[^}]*background-image:none/.test(v460) &&
    /\.askc-draw\{[\s\S]*?transform:none/.test(v460));
  ok('v460 面板同步（出题卷/红包面板圆角输入与胶囊钮）与不支持模糊降级',
    /\.ask-sheet\{[\s\S]*?border-radius:18px/.test(v460) &&
    /#rpPanel \.rp-wishline\{[\s\S]*?border-radius:12px/.test(v460) &&
    /@supports not \(\(backdrop-filter/.test(v460));
  const themes = fs.readFileSync(path.join(ROOT, 'css/themes.css'), 'utf8');
  const winter = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
  const v464 = css.slice(css.indexOf('v464 · 全站纸面'));
  ok('v464 全站纸面卡：--paper 恢复不透 + 圆角 16px + 主要卡片组统一细边软影',
    themes.indexOf('--paper:#ffffff') >= 0 && themes.indexOf('--paper-2:#fafafa') >= 0 && themes.indexOf('--radius-paper:16px') >= 0 &&
    winter.indexOf('--paper:#ffffff') >= 0 && v464.indexOf('.lib-list, .lib-cards') >= 0 &&
    v464.indexOf('box-shadow: var(--shadow-2), inset 0 1px 0 var(--edge-paper-hi)') >= 0 && v464.indexOf('.lib-cards::before') >= 0);

  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  let chrome;
  const errors = [];
  let ws;
  try {
    const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
    let dport = 0;
    for (let i = 0; i < 80 && !dport; i++) {
      try { dport = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dport) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dport, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 60; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(150); }
    const page = list.find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push((d && d.exception && d.exception.description) || (d && d.text) || 'err');
      }
    });
    const send = (method, params) => new Promise(r => { const mid = ++id; waits.set(mid, r); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async e => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text); return r.result && r.result.result ? r.result.result.value : undefined; };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 100; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(150); }
    for (let i = 0; i < 80; i++) { if (await ev(`!document.querySelector('#boot')||document.querySelector('#boot').classList.contains('hide')||getComputedStyle(document.querySelector('#boot')).opacity==='0'`)) break; await sleep(150); }
    await ev(`XZ.splash&&XZ.splash.hide&&XZ.splash.hide()`);
    await sleep(250);
    await ev(`(()=>{const x=document.querySelector('.hello-x');if(x){x.click();return 1}const d=document.querySelector('.hello');d&&d.remove();return 2})()`);
    await ev(`localStorage.setItem('xz-splash-done','1')`);
    await sleep(200);

    await ev(`(function(){
      var cid=XZ.contactId();
      XZ.data.chats=XZ.data.chats||{}; if(!XZ.data.chats[cid]) XZ.data.chats[cid]={msgs:[]};
      XZ.data.chats[cid].msgs=[];
      XZ.push('me','周末想去哪儿？',{kind:'ask',ask:{by:'me',type:'choice',text:'周末想去哪儿？',opts:['山里走走','城里逛展','在家躺着'],status:'waiting',dueAt:Date.now()+600000}});
      XZ.push('ta','你觉得我该穿哪件出门？',{kind:'ask',ask:{by:'ta',type:'choice',text:'你觉得我该穿哪件出门？',opts:['米白针织衫','藏青外套','灰色卫衣'],status:'waiting',dueAt:Date.now()+600000}});
      XZ.push('me','买杯热奶茶',{kind:'rp',rp:{fen:520,wish:'买杯热奶茶，路上慢点',status:'pending',ts:Date.now(),cover:0}});
      XZ.touch();
      return 1;
    })()`);
    await sleep(450);

    const card = await ev(`(function(){
      var ask=document.querySelector('#chatList .msg-bubble.askc');
      var rp=document.querySelector('#chatList .rp-card');
      var cs=ask?getComputedStyle(ask):null, rs=rp?getComputedStyle(rp):null;
      var spine=rp?rp.querySelector('.rp-spine'):null;
      var wish=rp?rp.querySelector('.rp-wishwrap'):null;
      var draw=ask?ask.querySelector('.askc-draw'):null;
      return {
        askRadius:cs?cs.borderRadius:'', askBg:cs?cs.backgroundColor:'', askBlur:cs?cs.backdropFilter||cs.webkitBackdropFilter:'',
        askBefore:ask?getComputedStyle(ask,'::before').content:'',
        rpRadius:rs?rs.borderRadius:'', rpBg:rs?rs.backgroundColor:'', rpBlur:rs?rs.backdropFilter||rs.webkitBackdropFilter:'', rpImg:rs?rs.backgroundImage:'',
        spineWM:spine?getComputedStyle(spine).writingMode:'', spineH:spine?Math.round(spine.getBoundingClientRect().height):-1,
        wishBg:wish?getComputedStyle(wish).backgroundImage:'',
        drawTransform:draw?getComputedStyle(draw).transform:''
      };
    })()`);
    ok('提问卡＝玻璃卡：18px 圆角 + 半透底 + 背景模糊', card.askRadius === '18px' && /rgba\(255, 255, 255, 0\.78\)/.test(card.askBg) && /blur/.test(card.askBlur), JSON.stringify(card));
    ok('提问卡没有左侧装订线（::before 退场）', card.askBefore === 'none' && (card.drawTransform === 'none' || card.drawTransform === ''), JSON.stringify(card));
    ok('红包卡＝渐变玻璃卡：22px 圆角 + 半透底 + 背景模糊 + 渐变高光', card.rpRadius === '22px' && card.rpBg.indexOf('rgba(255, 255, 255, 0.42)') >= 0 && /blur/.test(card.rpBlur) && /radial-gradient/.test(card.rpImg), JSON.stringify(card));
    ok('红包题签横排成小胶囊、留言不再画稿纸横线', card.spineWM === 'horizontal-tb' && card.spineH > 0 && card.spineH <= 30 && card.wishBg === 'none', JSON.stringify(card));

    await ev(`XZ.Ask.open()`); await sleep(420);
    const askP = await ev(`(function(){
      var sheet=document.querySelector('.ask-f .ask-sheet');
      var q=document.querySelector('#askQ');
      var on=document.querySelector('#askType button.on');
      var sh=sheet?getComputedStyle(sheet):null;
      return { radius:sh?sh.borderRadius:'', border:sh?sh.borderTopWidth:'', bg:sh?sh.backgroundColor:'',
        qRadius:q?getComputedStyle(q).borderRadius:'', qH:q?Math.round(q.getBoundingClientRect().height):-1,
        kindRadius:on?getComputedStyle(on).borderRadius:'', kindBg:on?getComputedStyle(on).backgroundColor:'' };
    })()`);
    ok('出题卷＝玻璃面：18px 圆角、细边（1px 在移动仿真下约 0.67px）、半透底', askP.radius === '18px' && parseFloat(askP.border) >= 0.5 && !/^rgb\(/.test(askP.bg), JSON.stringify(askP));
    ok('题目输入与题型分段都圆角化（输入 12px / 页签胶囊）', askP.qRadius === '12px' && askP.qH >= 38 && askP.kindRadius === '999px', JSON.stringify(askP));
    await ev(`XZ.Ask.close&&XZ.Ask.close()`); await sleep(200);

    await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="rp"]'); if(b) b.click(); return 1;})()`); await sleep(420);
    const rpP = await ev(`(function(){
      var hero=document.querySelector('#rpPanel .rp-hero');
      var wish=document.querySelector('#rpPanel .rp-wishline');
      var pick=document.querySelector('#rpPanel .rp-picks .rp-amt');
      var send=document.querySelector('#rpPanel .rp-send');
      return { heroR:hero?getComputedStyle(hero).borderRadius:'', heroBg:hero?getComputedStyle(hero).backgroundColor:'',
        wishR:wish?getComputedStyle(wish).borderRadius:'', pickR:pick?getComputedStyle(pick).borderRadius:'',
        sendR:send?getComputedStyle(send).borderRadius:'', sendH:send?Math.round(send.getBoundingClientRect().height):-1 };
    })()`);
    ok('红包面板＝玻璃输入块 + 胶囊金额钮 + 圆角留言条 + 胶囊寄出',
      rpP.heroR === '16px' && rpP.wishR === '12px' && rpP.pickR === '999px' && rpP.sendR === '14px' && rpP.sendH >= 40, JSON.stringify(rpP));
    await ev(`(function(){var b=document.querySelector('#rpPanel [data-act="rp-close"]'); if(b) b.click(); return 1;})()`); await sleep(200);

    const night = await ev(`(function(){
      XZ.data.settings.theme='night'; XZ.save(); XZ.applyTheme();
      return { attr:document.documentElement.getAttribute('data-theme') };
    })()`);
    await sleep(350);
    const nightCard = await ev(`(function(){
      var ask=document.querySelector('#chatList .msg-bubble.askc');
      var rp=document.querySelector('#chatList .rp-card');
      return { theme:document.documentElement.getAttribute('data-theme'),
        askBg:ask?getComputedStyle(ask).backgroundColor:'', rpBg:rp?getComputedStyle(rp).backgroundColor:'' };
    })()`);
    ok('夜里换深色半透玻璃（data-theme=night，卡片底色跟着暗）',
      nightCard.theme === 'night' && nightCard.askBg.indexOf('rgba(45, 45, 45, 0.74)') >= 0 && nightCard.rpBg.indexOf('rgba(45, 45, 45, 0.5)') >= 0, JSON.stringify({ night, nightCard }));

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})().catch(e => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
