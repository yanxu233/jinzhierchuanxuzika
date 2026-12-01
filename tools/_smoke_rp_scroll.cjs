/* ===========================================================
   _smoke_rp_scroll.cjs — 红包/礼物发送后的聊天贴底量具（红线 9 同族）
   跑法：node tools/_smoke_rp_scroll.cjs（自起 8793 server）

   指标：gap = scrollHeight - clientHeight - scrollTop（偏差量，容差 4px）。
   守的口径（AGENTS.md 红线 9 例外族）：**面板里亲手点的发送一律无条件贴底**——
   不管页签是「我发」还是「TA 发」；TA 自主来消息仍不拽人（反向对照）。

   A. 贴底 → 开红包面板 → 发「我发」红包 → 全程贴底
   B.【反向对照】同样位置发一条纯文字 → 贴底（证明列表滚动通路本身是好的）
   C. 翻到历史顶 → 发「我发」红包 → 必须拉回贴底（自己发的无条件贴底）
   D. 键盘压矮(560) → 面板发送 → 键盘收起(900) → 全程贴底
   E. 翻到历史顶 → 发「TA 发」红包 → 必须拉回贴底（2026-11-19 修复：
      旧实现 from='ta' 吃了「TA 不拽人」规则，卡画了、人停在原地）
   E2.【反向对照】翻历史时 TA 自主 push 一句 → 不拽人（gap 保持 >400）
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
const PROFILE = path.join(os.tmpdir(), 'xz-profile-rpscroll-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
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
    await sleep(400);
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
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');

    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    /* 手机形态（scroll_follow.cjs 同款）：mobile + metro 变高矮模拟软键盘 */
    const metro = (h) => send('Emulation.setDeviceMetricsOverride', { width: 430, height: h, deviceScaleFactor: 2, mobile: true });
    await metro(900);

    const gapExpr = `(function(){var sc=document.querySelector('#chatScroll');return {gap: Math.round(sc.scrollHeight - sc.clientHeight - sc.scrollTop), sh: sc.scrollHeight, ch: sc.clientHeight, st: Math.round(sc.scrollTop)};})()`;
    /* 发送后逐帧采样 900ms，抓中间态 */
    const worstOf = (arr) => arr.reduce((a, b) => Math.abs(b.gap) > Math.abs(a.gap) ? b : a, arr[0]);
    const show = (arr) => arr.filter((s, i) => i % 10 === 0 || s.gap > 4).map(s => s.t + 'ms g=' + s.gap).join('  ');

    /* 通用：把人带到历史顶（follow=false） */
    const toTop = `(()=>{var sc=document.querySelector('#chatScroll');sc.scrollTop=0;sc.dispatchEvent(new Event('scroll'));return 1;})()`;
    const openRp = `(()=>{document.querySelector('.cx-nav [data-act="rp"]').click();return 1;})()`;
    const sendRp = (wish) => `(()=>{document.querySelector('#rpPanel .rp-amt[data-rpfen="1314"]').click();document.querySelector('#rpWish').value=${JSON.stringify(wish)};document.querySelector('#rpPanel [data-act="rp-send"]').click();return 1;})()`;

    console.log('\n=== 种子：铺 30 条历史，让列表可滚 ===');
    await ev(`(()=>{for(var i=0;i<30;i++){XZ.push(i%2?'ta':'me','历史消息第'+i+'条，把列表撑到可滚动的高度');}XZ.touch();return 1;})()`);
    await sleep(400);
    const base = await ev(gapExpr);
    ok('贴底基线 gap≈0', Math.abs(base.gap) <= 4, JSON.stringify(base));

    /* ---- A. 贴底 → 面板发送「我发」 ---- */
    console.log('\n=== A. 贴底发「我发」红包 ===');
    await ev(openRp);
    await sleep(300);
    const openGap = await ev(gapExpr);
    ok('面板开着时仍贴底', Math.abs(openGap.gap) <= 4, JSON.stringify(openGap));
    await ev(`(()=>{document.querySelector('#rpPanel .rp-amt[data-rpfen="520"]').click();return 1;})()`);
    await ev(`(()=>{document.querySelector('#rpWish').value='量具红包';return 1;})()`);
    const aSamples = await ev(`(function(){
      document.querySelector('#rpPanel [data-act="rp-send"]').click();
      return new Promise(function(res){
        var sc=document.querySelector('#chatScroll');
        var out=[];var t0=performance.now();
        function snap(){out.push({t:Math.round(performance.now()-t0),gap:Math.round(sc.scrollHeight-sc.clientHeight-sc.scrollTop)});}
        snap();
        function loop(){snap();if(performance.now()-t0<900){requestAnimationFrame(loop);}}
        requestAnimationFrame(loop);
        setTimeout(function(){res(out);},1000);
      });
    })()`);
    const aWorst = worstOf(aSamples);
    ok('红包发送后全程贴底（峰值 gap≤4）', Math.abs(aWorst.gap) <= 4, '峰值 ' + JSON.stringify(aWorst) + '  采样 ' + show(aSamples));

    /* ---- B.【反向对照】纯文字发送 ---- */
    console.log('\n=== B.【反向对照】纯文字发送 ===');
    const bSamples = await ev(`(function(){
      var i=document.querySelector('#cxInput'); i.value='文字对照消息';
      document.querySelector('#cxSend').click();
      return new Promise(function(res){
        var sc=document.querySelector('#chatScroll');
        var out=[];var t0=performance.now();
        function snap(){out.push({t:Math.round(performance.now()-t0),gap:Math.round(sc.scrollHeight-sc.clientHeight-sc.scrollTop)});}
        snap();
        function loop(){snap();if(performance.now()-t0<600){requestAnimationFrame(loop);}}
        requestAnimationFrame(loop);
        setTimeout(function(){res(out);},700);
      });
    })()`);
    const bWorst = worstOf(bSamples);
    ok('文字发送后贴底（对照成立）', Math.abs(bWorst.gap) <= 4, '峰值 ' + JSON.stringify(bWorst));

    /* ---- C. 翻历史顶 → 发「我发」红包 ---- */
    console.log('\n=== C. 翻历史后发「我发」红包 ===');
    await ev(toTop);
    await sleep(200);
    const upGap = await ev(gapExpr);
    ok('已翻到顶（人在历史里）', upGap.st === 0 && upGap.gap > 80, JSON.stringify(upGap));
    const cSamples = await ev(`(function(){
      ${openRp};
      document.querySelector('#rpPanel .rp-amt[data-rpfen="520"]').click();
      document.querySelector('#rpWish').value='翻历史也拉回';
      document.querySelector('#rpPanel [data-act="rp-send"]').click();
      return new Promise(function(res){
        var sc=document.querySelector('#chatScroll');
        var out=[];var t0=performance.now();
        function snap(){out.push({t:Math.round(performance.now()-t0),gap:Math.round(sc.scrollHeight-sc.clientHeight-sc.scrollTop)});}
        snap();
        function loop(){snap();if(performance.now()-t0<900){requestAnimationFrame(loop);}}
        requestAnimationFrame(loop);
        setTimeout(function(){res(out);},1000);
      });
    })()`);
    const cWorst = worstOf(cSamples);
    ok('翻历史后发红包仍拉到贴底', Math.abs(cWorst.gap) <= 4 && Math.abs(cSamples[cSamples.length - 1].gap) <= 4, '峰值 ' + JSON.stringify(cWorst));

    /* ---- D. 键盘压矮 → 面板发送 → 键盘收起 ---- */
    console.log('\n=== D. 键盘里发红包 ===');
    await metro(560);
    await sleep(500);
    const d0 = await ev(gapExpr);
    ok('键盘压矮后仍贴底', Math.abs(d0.gap) <= 4, JSON.stringify(d0));
    const dSamples = await ev(`(function(){
      document.querySelector('.cx-nav [data-act="rp"]').click();
      document.querySelector('#rpPanel .rp-amt[data-rpfen="1314"]').click();
      document.querySelector('#rpWish').value='键盘里发的红包';
      document.querySelector('#rpPanel [data-act="rp-send"]').click();
      return new Promise(function(res){
        var sc=document.querySelector('#chatScroll');
        var out=[];var t0=performance.now();
        function snap(){out.push({t:Math.round(performance.now()-t0),gap:Math.round(sc.scrollHeight-sc.clientHeight-sc.scrollTop)});}
        snap();
        function loop(){snap();if(performance.now()-t0<900){requestAnimationFrame(loop);}}
        requestAnimationFrame(loop);
        setTimeout(function(){res(out);},1000);
      });
    })()`);
    /* 300ms 后模拟键盘收起 */
    setTimeout(function () { metro(900); }, 300);
    await sleep(1100);
    const dWorst = worstOf(dSamples);
    ok('键盘里发红包全程贴底', Math.abs(dWorst.gap) <= 4 && Math.abs(dSamples[dSamples.length - 1].gap) <= 4, '峰值 ' + JSON.stringify(dWorst) + '  采样 ' + show(dSamples));

    /* ---- E. 翻历史顶 → 发「TA 发」红包（本次修复的断言） ---- */
    console.log('\n=== E. 翻历史后发「TA 发」红包 ===');
    await ev(toTop);
    await sleep(200);
    const up2 = await ev(gapExpr);
    ok('已翻到顶（人在历史里）', up2.st === 0 && up2.gap > 80, JSON.stringify(up2));
    const eSamples = await ev(`(function(){
      document.querySelector('.cx-nav [data-act="rp"]').click();
      var tabs=document.querySelectorAll('#rpPanel [data-rpside]');
      if(tabs[1]) tabs[1].click();
      document.querySelector('#rpPanel .rp-amt[data-rpfen="1314"]').click();
      document.querySelector('#rpWish').value='TA 发也要带到最新';
      document.querySelector('#rpPanel [data-act="rp-send"]').click();
      return new Promise(function(res){
        var sc=document.querySelector('#chatScroll');
        var out=[];var t0=performance.now();
        function snap(){out.push({t:Math.round(performance.now()-t0),gap:Math.round(sc.scrollHeight-sc.clientHeight-sc.scrollTop)});}
        snap();
        function loop(){snap();if(performance.now()-t0<900){requestAnimationFrame(loop);}}
        requestAnimationFrame(loop);
        setTimeout(function(){res(out);},1000);
      });
    })()`);
    const eWorst = worstOf(eSamples);
    const eLast = eSamples[eSamples.length - 1];
    const taCardOk = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].from==='ta'&&ms[i].rp.wish==='TA 发也要带到最新')return true;}return false;})()`);
    ok('「TA 发」红包卡确实落地（from=ta、wish 在）', !!taCardOk);
    ok('「TA 发」红包也必须带到贴底（修复断言）', Math.abs(eWorst.gap) <= 4 && Math.abs(eLast.gap) <= 4, '峰值 ' + JSON.stringify(eWorst) + ' 终值 ' + JSON.stringify(eLast));

    /* ---- E2.【反向对照】翻历史时 TA 自主来消息不拽人 ---- */
    console.log('\n=== E2.【反向对照】TA 自主来消息不拽人 ===');
    await ev(toTop);
    await sleep(200);
    const before = await ev(gapExpr);
    await ev(`XZ.push('ta','翻历史时 TA 自己来说的一句'); XZ.touch();`);
    await sleep(800);
    const after2 = await ev(gapExpr);
    ok('TA 自主消息不拽人（gap 保持大、scrollTop 不动）', after2.gap > 400 && after2.st === before.st, 'before ' + JSON.stringify(before) + ' after ' + JSON.stringify(after2));

    /* ---- F/G. 翻历史顶 → 点 TA 红包卡「领取 / 退回」（回执是 system 尾，同族缺口） ---- */
    console.log('\n=== F/G. 翻历史后点 TA 红包卡（领取 / 退回）===');
    const seedTaRp = (wish) => ev(`(()=>{
      XZ.push('ta','心意',{kind:'rp',rp:{fen:520,wish:${JSON.stringify(wish)},status:'pending',ts:Date.now(),cover:0}});
      XZ.touch(); return 1;
    })()`);
    /* 每案各铺一张，滚到顶后点它 */
    const claimSamples = await ev(`(function(){
      var ms=XZ.chat().msgs, id=null;
      XZ.push('ta','心意',{kind:'rp',rp:{fen:520,wish:'量具领取',status:'pending',ts:Date.now(),cover:0}});
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var cards=document.querySelectorAll('#chatList .rp-card[data-side=in]');
          var card=cards[cards.length-1];
          if(!card){res([{gap:-999,t:-1}]);return;}
          id=card.getAttribute('data-rp');
          var sc=document.querySelector('#chatScroll');
          sc.scrollTop=0; sc.dispatchEvent(new Event('scroll'));
          setTimeout(function(){
            /* 点卡领取 */
            document.querySelector('[data-rp="'+id+'"]').click();
            var out=[];var t0=performance.now();
            function snap(){out.push({t:Math.round(performance.now()-t0),gap:Math.round(sc.scrollHeight-sc.clientHeight-sc.scrollTop)});}
            snap();
            function loop(){snap();if(performance.now()-t0<700){requestAnimationFrame(loop);}}
            requestAnimationFrame(loop);
            setTimeout(function(){res(out);},800);
          },200);
        },300);
      });
    })()`);
    const fWorst = worstOf(claimSamples);
    const fClaimed = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].rp&&ms[i].rp.wish==='量具领取')return ms[i].rp.status==='received';}return false;})()`);
    ok('翻历史后点红包卡领取：状态转 received', !!fClaimed);
    ok('领取回执落底（system 尾也要贴底）', Math.abs(fWorst.gap) <= 4, '峰值 ' + JSON.stringify(fWorst));

    /* 退回：长按 550ms → 站内确认 → 回执落底 */
    const returnSamples = await ev(`(function(){
      return new Promise(function(res){
        XZ.push('ta','心意',{kind:'rp',rp:{fen:1314,wish:'量具退回',status:'pending',ts:Date.now(),cover:0}});
        XZ.touch();
        setTimeout(function(){
          var cards=document.querySelectorAll('#chatList .rp-card[data-side=in]');
          var card=cards[cards.length-1];
          if(!card){res([{gap:-999,t:-1}]);return;}
          var id=card.getAttribute('data-rp');
          var sc=document.querySelector('#chatScroll');
          sc.scrollTop=0; sc.dispatchEvent(new Event('scroll'));
          setTimeout(function(){
            var c=document.querySelector('[data-rp="'+id+'"]');
            c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
            setTimeout(function(){
              c.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
              var waitN=0;
              (function waitConfirm(){
                var yes=document.querySelector('.confirm [data-r="1"]');
                if(yes){
                  yes.click();
                  /* rpReturn 走 XZ.confirm 的 .then（microtask），回执落地前
                     那一帧当然还在顶上——等回执真落地再采样，别把正常时序当缺陷。 */
                  var waitR=0;
                  (function waitReceipt(){
                    var last=XZ.chat().msgs[XZ.chat().msgs.length-1];
                    if((last && last.text && last.text.indexOf('你退回了红包')>=0) || ++waitR>40){
                      var out=[];var t0=performance.now();
                      function snap(){out.push({t:Math.round(performance.now()-t0),gap:Math.round(sc.scrollHeight-sc.clientHeight-sc.scrollTop)});}
                      snap();
                      function loop(){snap();if(performance.now()-t0<500){requestAnimationFrame(loop);}}
                      requestAnimationFrame(loop);
                      setTimeout(function(){res(out);},600);
                    } else setTimeout(waitReceipt,25);
                  })();
                } else if(++waitN>40){
                  res([{gap:-999,t:-1}]);
                } else setTimeout(waitConfirm,25);
              })();
            },650);
          },200);
        },300);
      });
    })()`);
    const gWorst = worstOf(returnSamples);
    const gReturned = await ev(`(function(){var ms=XZ.chat().msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='rp'&&ms[i].rp&&ms[i].rp.wish==='量具退回')return ms[i].rp.status==='returned';}return false;})()`);
    ok('翻历史后长按退回红包：状态转 returned', !!gReturned);
    ok('退回回执落底（system 尾也要贴底）', Math.abs(gWorst.gap) <= 4, '峰值 ' + JSON.stringify(gWorst));

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
