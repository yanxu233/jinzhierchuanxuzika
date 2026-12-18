/* ===========================================================
   _smoke_cx_bigpad_stk.cjs — 半屏写里的表情包＝插入专用
   跑法：node tools/_smoke_cx_bigpad_stk.cjs（自起 8996 server）

   背景（2026-12-04 用户圈图）：
   1.「半屏写功能里，无法插入表情包，点击表情包会直接发送」——
     半屏纸卡把 #stkPanel 整块搬进去之后，点击仍按底栏那套
     XZ.stkSendMode() 走；档位是 auto 且纸卡里没字时就走直发。
   2.「半屏写功能里不该显示圈起来的功能（直发 · 切换），
     半屏写默认就是插入模式」——档位钮在纸卡里没有意义。

   守的口径：
   A. 底栏那张面板照旧有「直发 · 切换」（反向对照，别把全站改死）；
   B. 纸卡里面板搬进来后档位钮不在；
   C. 纸卡里点真图→进附件条（push 计数 0，面板不关，可连点）；
   D. 纸卡里点文字类→填进纸卡那只框（push 计数 0）；
   E. 收起表情再收起纸卡，从底栏重开面板，档位钮回来、直发档照旧直发。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8996;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-bigpadstk-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- 源码断言（先在文件上把三条钩子点出来） ---------- */
  const src = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  console.log('[0] 源码钩子');
  ok('stkHostInBigPad 定义（认 DOM 位置）', /function stkHostInBigPad\(p\)[\s\S]{0,200}?closest\('#cxBigStk'\)/.test(src));
  ok('旧的内存开关判据已撤（bigPadStkOn）', !/bigPadStkOn/.test(src));
  ok('hdModeChip 在纸卡里早退', /function hdModeChip\(p\)\s*\{[\s\S]{0,400}?if \(stkHostInBigPad\(p\)\) return '';/.test(src));
  ok('真图在纸卡里强制 insertPic', /if \(stkHostInBigPad\(p\)\) \{ insertPic\(ref, kind, cat, book\); return; \}/.test(src));
  ok('文字在纸卡里强制 fillTextToInput', /if \(stkHostInBigPad\(p\)\) \{ fillTextToInput\(b\.dataset\.t\); return; \}/.test(src));
  ok('纸卡里有待发送缩略图容器', /id="cxBigAttach"/.test(src) && /function bigPadCount\(\)[\s\S]{0,1600}?cxBigAttach/.test(src));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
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
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时：聊天页没挂起来');
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 打桩：push 收口（直发会走它）；造册：颜文字/emoji/表情包两本（出厂空库） */
    await ev(`(function(){
      window.__pushes = [];
      XZ.push = function (who, text, extra) { window.__pushes.push({ who: who, text: text, extra: extra || null }); };
      function mk(name, cat, tag, n){
        var g = XZ.newGroup({ name: name, category: cat, scope: 'public' });
        var a = []; for (var i = 1; i <= n; i++) a.push(tag + i);
        XZ.addCards(g.id, a);
        return g;
      }
      mk('小表情', '颜文字', '( ˘ ω ˘ )', 4);
      mk('物件', 'emoji', '🌫', 4);
      mk('猫猫', '表情包', 'cat-ref-', 3);
      mk('柴犬', '表情包', 'doge-ref-', 2);
      XZ.touch();
      return true;
    })()`);
    await sleep(250);

    const openStk = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(250);
    };
    const openBig = async () => {
      await ev(`(function(){
        var b=document.querySelector('[data-act="expand"]');
        if (b) { b.click(); return true; }
        /* 空态时那枚钮藏着：直接叫开面板的函数不可见，退回给输入框塞字把它唤出来 */
        var i=document.querySelector('#cxInput'); if(i){ i.value='x'; i.dispatchEvent(new Event('input',{bubbles:true})); }
        b=document.querySelector('[data-act="expand"]'); if(b) b.click();
        return true;
      })()`);
      await sleep(250);
    };

    /* ---------- 1. 反向对照：底栏那张面板有档位钮 ---------- */
    console.log('\n[1] 底栏面板照旧有「… · 切换」');
    await openStk();
    ok('底栏面板开着', await ev(`!document.querySelector('#stkPanel').hidden`));
    ok('底栏面板有档位钮', await ev(`!!document.querySelector('#stkPanel .stk-hd .stk-mode')`),
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-hd .stk-mode');return b?b.textContent:'无';})()`));
    ok('档位默认是「自动 · 切换」', await ev(`XZ.stkSendMode?XZ.stkSendMode():''`) === 'auto');

    /* ---------- 2. 开半屏纸卡，把面板搬进去 ---------- */
    console.log('\n[2] 纸卡里搬进面板');
    await ev(`(function(){var p=document.querySelector('#stkPanel'); if(p && !p.hidden) p.querySelector('[data-act="stk-close"]').click(); return true;})()`);
    await sleep(150);
    await openBig();
    ok('半屏纸卡开着', await ev(`!document.querySelector('#cxBigPad').hidden`));
    await ev(`document.querySelector('[data-bp="stk"]').click()`);
    await sleep(350);
    ok('面板搬进了 #cxBigStkBody', await ev(`(function(){
      var p=document.querySelector('#stkPanel'), b=document.querySelector('#cxBigStkBody');
      return !!p && !!b && p.parentNode === b;
    })()`));
    ok('面板可见（没被 hidden 挡住）', await ev(`!document.querySelector('#stkPanel').hidden`));
    ok('纸卡里没有档位钮', await ev(`document.querySelectorAll('#stkPanel .stk-hd .stk-mode').length`) === 0,
      'count=' + await ev(`document.querySelectorAll('#stkPanel .stk-hd .stk-mode').length`));
    ok('纸卡里抬头其余零件还在（书/管理/收起）', await ev(`(function(){
      var p=document.querySelector('#stkPanel'), h=p && p.querySelector('.stk-hd'); if(!h) return false;
      return !!p.querySelector('.stk-books') && !!h.querySelector('.stk-mng') && !!h.querySelector('[data-act="stk-close"]');
    })()`));
    ok('纸卡里不重复画「表情包」标题与面板自己的收起（外层已有）', await ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var t=p.querySelector('.stk-hd .stk-t'), x=p.querySelector('.stk-hd [data-act="stk-close"]');
      return !!t && !!x && getComputedStyle(t).display === 'none' && getComputedStyle(x).display === 'none';
    })()`));
    ok('外层「表情包 / 收起」在', await ev(`(function(){
      var o=document.querySelector('#cxBigStk .cx-bigpad-stk-hd');
      return !!o && /表情包/.test(o.textContent) && !!o.querySelector('[data-bp="stk-close"]');
    })()`));

    /* ---------- 2b. 表情区高度（2026-12-18 Vivo S50 报「只有一点点」） ---------- */
    console.log('\n[2b] 表情区有足够高度（纸卡拉高 + 文字框缩成约 3 行）');
    const geom = await ev(`(function(){
      var pad=document.querySelector('#cxBigPad'), stk=document.querySelector('#cxBigStk');
      var body=document.querySelector('#stkPanel .stk-body');
      var inp=document.querySelector('#cxBigInput');
      var vis=(document.querySelector('#cxBigPad .ce-box.cx-ce-big')||inp);
      var pr=pad.getBoundingClientRect(), sr=stk.getBoundingClientRect();
      var br=body.getBoundingClientRect(), ir=vis.getBoundingClientRect();
      var ft=document.querySelector('.cx-bigpad-ft').getBoundingClientRect();
      var cell=document.querySelector('#stkPanel .stk-grid .stk');
      return { cls:pad.classList.contains('has-stk'), padH:pr.height, stkH:sr.height,
        bodyH:br.height, bodyTop:br.top, bodyBottom:br.bottom,
        inpShown: ir.height > 20 && ir.width > 20, inpH:ir.height,
        footerTop:ft.top, cellH: cell?cell.getBoundingClientRect().height:0 };
    })()`);
    ok('纸卡带 has-stk 类', geom && geom.cls === true);
    ok('纸卡被抬到 >=80% 屏高（430×920 实测 >=700px）', geom && geom.padH >= 700, geom && geom.padH);
    ok('表情列表区域高度充足（正文区 >=140px，够看到多行）', geom && geom.bodyH >= 140, geom && geom.bodyH);
    ok('表情区在页脚上方、不互相压住', geom && geom.stkH > 0 && geom.bodyBottom <= geom.footerTop + 1);
    ok('文字框仍看得见（收成约 2~3 行）', geom && geom.inpShown && geom.inpH >= 56 && geom.inpH <= 120, geom && geom.inpH);

    /* ---------- 3. 纸卡里点真图：只进附件条，不直发 ---------- */
    console.log('\n[3] 纸卡里点表情包＝插入');
    const before = await ev(`window.__pushes.length`);
    ok('点之前没有已发消息', before === 0, 'pushes=' + before);
    const one = await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-body [data-pic]');
      if(!b) return { clickable:false };
      var ref=b.getAttribute('data-pic');
      b.click();
      var bar=document.querySelector('#attachBar');
      var n=document.querySelector('#cxBigPicked');
      return {
        clickable:true, ref:ref,
        pushes: window.__pushes.length,
        thumbs: document.querySelectorAll('#attachList .attach-item').length,
        panelOpen: !document.querySelector('#stkPanel').hidden,
        bigOpen: !document.querySelector('#cxBigPad').hidden,
        picked: n ? n.textContent : '',
        pickedHidden: n ? n.hidden : true
      };
    })()`);
    ok('面板里有真图可点', one.clickable);
    ok('点一张不直发（push 仍 0）', one.pushes === 0, 'pushes=' + one.pushes);
    ok('附件条进了 1 张', one.thumbs === 1, 'thumbs=' + one.thumbs);
    ok('面板不收、纸卡不关（可连点）', one.panelOpen && one.bigOpen);
    ok('纸卡报「已插入 1 张」', !one.pickedHidden && /已插入 1 张/.test(one.picked), one.picked);
    /* 2026-12-04 二改（用户：「写长文插入的图片无法预览」）：纸卡里要有缩略图 */
    const prev1 = await ev(`(function(){
      var box=document.querySelector('#cxBigAttach');
      if (!box) return { no:true };
      var r=box.getBoundingClientRect();
      var img=box.querySelector('.bigpad-att-item img');
      return { no:false, hidden:box.hidden, n:box.querySelectorAll('.bigpad-att-item').length,
               xs:box.querySelectorAll('.bigpad-att-x').length,
               visible: !box.hidden && r.height > 20 && r.width > 0,
               imgShown: !!img && img.getBoundingClientRect().width > 20,
               insidePad: !!box.closest('#cxBigPad') };
    })()`);
    ok('纸卡里出现待发送缩略图（1 张）', !prev1.no && !prev1.hidden && prev1.n === 1, JSON.stringify(prev1));
    ok('缩略图真画出来了（44 见方量得到）', prev1.imgShown === true);
    ok('每张带一枚 × 可移除', prev1.xs === 1);
    ok('缩略图在纸卡里（不在被盖住的底栏）', prev1.insidePad === true);

    const two = await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-body [data-pic]');
      b.click();
      var n=document.querySelector('#cxBigPicked');
      return {
        pushes: window.__pushes.length,
        thumbs: document.querySelectorAll('#attachList .attach-item').length,
        picked: n ? n.textContent : ''
      };
    })()`);
    ok('连点第二张也进附件条、仍不直发', two.pushes === 0 && two.thumbs === 2, JSON.stringify(two));
    ok('计数跟到 2', /已插入 2 张/.test(two.picked), two.picked);
    ok('缩略图跟到 2 张', await ev(`document.querySelectorAll('#cxBigAttach .bigpad-att-item').length`) === 2);
    const rm = await ev(`(function(){
      var x=document.querySelector('#cxBigAttach .bigpad-att-x');
      if (!x) return null;
      x.click();
      return { n: document.querySelectorAll('#cxBigAttach .bigpad-att-item').length,
               thumbs: document.querySelectorAll('#attachList .attach-item').length,
               picked: (document.querySelector('#cxBigPicked')||{}).textContent||'' };
    })()`);
    ok('点缩略图上的 ×：两边一起少一张', rm && rm.n === 1 && rm.thumbs === 1, JSON.stringify(rm));
    ok('计数跟着回到 1', rm && /已插入 1 张/.test(rm.picked), rm && rm.picked);

    /* ---------- 4. 纸卡里点文字类：填进纸卡那只框，不直发 ---------- */
    console.log('\n[4] 纸卡里点颜文字＝填入');
    await ev(`(function(){
      var c=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf('颜文字')===0;});
      if (c) c.click();
      return true;
    })()`);
    await sleep(350);
    const fill = await ev(`(function(){
      var b=document.querySelector('#stkPanel .stk-body [data-t]');
      if (!b) return { clickable:false };
      var t=b.getAttribute('data-t');
      b.click();
      var inp=document.querySelector('#cxBigInput');
      return {
        clickable:true, t:t,
        pushes: window.__pushes.length,
        value: inp ? inp.value : '<no input>',
        panelOpen: !document.querySelector('#stkPanel').hidden
      };
    })()`);
    ok('面板里有颜文字可点', fill.clickable);
    ok('点一条不直发（push 仍 0）', fill.pushes === 0, 'pushes=' + fill.pushes);
    ok('字落进纸卡那只框', (fill.value || '').indexOf(fill.t || '###') >= 0, JSON.stringify(fill.value));
    ok('面板不收', fill.panelOpen);

    /* ---------- 5. 收起表情 → 面板搬回底栏；重开档位钮回来、直发档照旧 ---------- */
    console.log('\n[5] 收起后面板回底栏，档位钮回来');
    await ev(`document.querySelector('[data-bp="stk-close"]').click()`);
    await sleep(300);
    ok('表情区收起了', await ev(`document.querySelector('#cxBigStk').hidden`) === true);
    ok('收起后纸卡的 has-stk 类摘掉（高度回到原档）', await ev(`document.querySelector('#cxBigPad').classList.contains('has-stk')`) === false);
    ok('面板搬回底栏（不在 #cxBigStkBody 里）', await ev(`(function(){
      var p=document.querySelector('#stkPanel'), b=document.querySelector('#cxBigStkBody');
      return !!p && (!b || p.parentNode !== b);
    })()`));
    await ev(`document.querySelector('[data-bp="close"]').click()`);
    await sleep(250);
    ok('纸卡收起', await ev(`document.querySelector('#cxBigPad').hidden`) === true);
    ok('纸卡收起后纸卡那只框里的字写回底栏', await ev(`(function(){
      var i=document.querySelector('#cxInput');
      return !!i && i.value.indexOf('( ˘ ω ˘ )') >= 0;
    })()`));

    await openStk();
    ok('底栏重开面板：档位钮回来了', await ev(`!!document.querySelector('#stkPanel .stk-hd .stk-mode')`));
    /* 直发档照旧：清掉附件与文字，点图当场发一条 */
    await ev(`(function(){
      document.querySelectorAll('#attachList .attach-x').forEach(function(x){x.click();});
      var i=document.querySelector('#cxInput'); if(i){ i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); }
      return true;
    })()`);
    await sleep(200);
    const direct = await ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var c=Array.from(p.querySelectorAll('.stk-cats button')).find(function(x){return x.textContent.indexOf('表情包')===0;});
      if (c) c.click();
      return true;
    })()`);
    await sleep(350);
    const dr = await ev(`(function(){
      var chip=document.querySelector('#stkPanel .stk-hd .stk-mode');
      while (XZ.stkSendMode() !== 'direct') chip.click();
      var b=document.querySelector('#stkPanel .stk-body [data-pic]');
      b.click();
      return { mode: XZ.stkSendMode(), pushes: window.__pushes.length, panelHidden: document.querySelector('#stkPanel').hidden };
    })()`);
    ok('底栏直发档：点图当场发一条（反向对照）',
      dr.mode === 'direct' && dr.pushes >= 1, JSON.stringify(dr));
    await ev(`XZ.stkSendModeSet('auto')`);

    /* ---------- 5b. 被拦下/空内容时不收纸卡（2026-12-04） ---------- */
    console.log('\n[5b] 发送被拦下：纸卡留着、字不丢');
    await openBig();
    await ev(`(function(){
      var i=document.querySelector('#cxBigInput'); i.value='写了半天的长文';
      i.dispatchEvent(new Event('input',{bubbles:true})); return true;
    })()`);
    await sleep(150);
    const blocked = await ev(`(function(){
      var old = XZ.careGuard;
      XZ.careGuard = function(){ return false; };   /* 模拟夜间锁拦下 */
      var n0 = window.__pushes.length;
      document.querySelector('[data-bp="send"]').click();
      var r = { pushes: window.__pushes.length - n0,
                padOpen: !document.querySelector('#cxBigPad').hidden,
                text: (document.querySelector('#cxBigInput')||{}).value || '' };
      XZ.careGuard = old;
      return r;
    })()`);
    ok('被拦下：一条都没发出去', blocked.pushes === 0, 'pushes=' + blocked.pushes);
    ok('被拦下：纸卡仍开着', blocked.padOpen === true);
    ok('被拦下：写的字原样还在', blocked.text.indexOf('写了半天的长文') >= 0, JSON.stringify(blocked.text));
    const afterOk = await ev(`(function(){
      var n0 = window.__pushes.length;
      document.querySelector('[data-bp="send"]').click();
      return { pushes: window.__pushes.length - n0,
               padOpen: !document.querySelector('#cxBigPad').hidden };
    })()`);
    ok('放行后：真发一条、纸卡收起', afterOk.pushes === 1 && afterOk.padOpen === false, JSON.stringify(afterOk));

    /* ---------- 6. 320 宽：纸卡里表情区不越界 ---------- */
    console.log('\n[6] 320 宽');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    await openBig();
    await ev(`document.querySelector('[data-bp="stk"]') && document.querySelector('[data-bp="stk"]').click()`);
    await sleep(350);
    const narrow = await ev(`(function(){
      var p=document.querySelector('#stkPanel'), b=document.querySelector('#cxBigPad');
      if (!p || !b) return null;
      var pr=p.getBoundingClientRect(), br=b.getBoundingClientRect();
      return {
        inside: pr.left >= br.left - 1 && pr.right <= br.right + 1,
        noHScroll: document.documentElement.scrollWidth <= window.innerWidth + 1,
        chip: document.querySelectorAll('#stkPanel .stk-hd .stk-mode').length
      };
    })()`);
    ok('320 宽面板仍在纸卡里', narrow && narrow.inside, JSON.stringify(narrow));
    ok('320 宽不横向溢出', narrow && narrow.noHScroll);
    ok('320 宽纸卡里同样没有档位钮', narrow && narrow.chip === 0);
    /* 底排最挤的一档：有字（字数）＋两张附件（缩略图＋清空）＋三枚工具＋发送 */
    await ev(`(function(){var i=document.querySelector('#cxBigInput'); i.value='一二三四五';
      i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
    await ev(`(function(){var bs=document.querySelectorAll('#stkPanel .stk-body [data-pic]');
      if(bs[0]) bs[0].click(); if(bs[1]) bs[1].click(); return true;})()`);
    await sleep(300);
    const fit = await ev(`(function(){
      var f=document.querySelector('.cx-bigpad-ft'), p=document.querySelector('#cxBigPad');
      var pr=p.getBoundingClientRect();
      var kids=Array.from(f.children).filter(function(x){return !x.hidden && getComputedStyle(x).display!=='none';});
      return { allInside: kids.every(function(x){var r=x.getBoundingClientRect(); return r.left >= pr.left - 1 && r.right <= pr.right + 1;}),
        pickedHidden: getComputedStyle(document.querySelector('#cxBigPicked')).display === 'none',
        wc: document.querySelector('#cxBigWc').textContent,
        stripAria: document.querySelector('#cxBigAttach').getAttribute('aria-label') };
    })()`);
    ok('320 宽底排不挤出卡（工具/字数/发送都在内）', fit.allInside === true, JSON.stringify(fit));
    ok('320 宽「已插入 N 张」让位给缩略图（改由 aria 报数）',
      fit.pickedHidden === true && /2 张/.test(fit.stripAria || ''), JSON.stringify(fit));
    /* 复位：清空附件与文字，别把局面带进后面的段落 */
    await ev(`(function(){
      var b=document.querySelector('#cxBigAttach .bigpad-att-clear'); if(b) b.click();
      var i=document.querySelector('#cxBigInput'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await sleep(200);

    /* ---------- 7. 「点别处收面板」的边界（本轮新放宽的那条判据） ---------- */
    console.log('\n[7] 纸卡内不算「点别处」、聊天区照旧算');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    const inside = await ev(`(function(){
      var inp=document.querySelector('#cxBigInput');
      if (inp) inp.click();
      return { panelOpen: !document.querySelector('#stkPanel').hidden,
               inCard: document.querySelector('#stkPanel').parentNode === document.querySelector('#cxBigStkBody') };
    })()`);
    ok('点纸卡里的输入框：面板不收（它在自己地盘里）', inside.panelOpen && inside.inCard, JSON.stringify(inside));
    const outside = await ev(`(function(){
      var hero=document.querySelector('#cxHeroBg') || document.querySelector('.cx-head') || document.querySelector('.cx-list');
      if (hero) hero.click();
      return { panelHidden: document.querySelector('#stkPanel').hidden,
               movedBack: document.querySelector('#stkPanel').parentNode !== document.querySelector('#cxBigStkBody'),
               bigOpen: !document.querySelector('#cxBigPad').hidden };
    })()`);
    ok('点聊天区（纸卡之外）：面板照旧收起', outside.panelHidden === true);
    ok('收起时面板搬回底栏原位', outside.movedBack === true);
    ok('点聊天区：纸卡也一起收起（2026-12-04 口径）', outside.bigOpen === false, JSON.stringify(outside));

    /* 开屏公告卡（.hello）会盖住纸卡：其余步骤走 .click() 不受影响，[8] 是真鼠标拖动，
       必须先把它点掉（其他量具的同一道规矩）。 */
    for (let i = 0; i < 30; i++) {
      const st = await ev(`(function(){
        var h=document.querySelector('.hello');
        if (!h) return 'none';
        var x=h.querySelector('.hello-x') || h.querySelector('.hello-ok');
        if (x) { x.click(); return 'clicked'; }
        return 'nobtn';
      })()`).catch(() => 'none');
      if (st === 'none' && i >= 3) break;
      await sleep(200);
    }
    await sleep(600);

    /* ---------- 8. 纸卡高度可拖、记住上次（2026-12-04） ---------- */
    console.log('\n[8] 高度可拖、记住上次');
    await ev(`localStorage.removeItem('xz-cx-bigpad-h')`);
    await openBig();
    const h1 = await ev(`(function(){
      var p=document.querySelector('#cxBigPad'), host=p.parentNode;
      return { h: p.getBoundingClientRect().height, host: host.clientHeight,
               saved: localStorage.getItem('xz-cx-bigpad-h') };
    })()`);
    ok('出厂高度≈54%', Math.abs(h1.h / h1.host - 0.54) < 0.04, JSON.stringify(h1));
    const gc = await ev(`(function(){
      var g=document.querySelector('#cxBigGrip'); if(!g) return null;
      var r=g.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 };
    })()`);
    ok('抬头有拖柄', !!gc, JSON.stringify(gc));
    if (gc) {
      await send('Input.dispatchMouseEvent', { type:'mousePressed', x:gc.x, y:gc.y, button:'left', clickCount:1 });
      await sleep(50);
      await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:gc.x, y:gc.y-60, button:'left', buttons:1 });
      await sleep(50);
      await send('Input.dispatchMouseEvent', { type:'mouseMoved', x:gc.x, y:gc.y-120, button:'left', buttons:1 });
      await sleep(50);
      await send('Input.dispatchMouseEvent', { type:'mouseReleased', x:gc.x, y:gc.y-120, button:'left', clickCount:1 });
      await sleep(250);
    }
    const h2 = await ev(`(function(){
      var p=document.querySelector('#cxBigPad'), host=p.parentNode;
      return { h: p.getBoundingClientRect().height, host: host.clientHeight,
               saved: localStorage.getItem('xz-cx-bigpad-h') };
    })()`);
    ok('往上拖 120px：纸卡变高', h2.h > h1.h + 70, h1.h + ' → ' + h2.h);
    ok('松手把高度记在本机', parseFloat(h2.saved) > 0.6, 'saved=' + h2.saved);
    await ev(`document.querySelector('[data-bp="close"]').click()`);
    await sleep(200);
    await openBig();
    const h3 = await ev(`document.querySelector('#cxBigPad').getBoundingClientRect().height`);
    ok('关掉再开：沿用上次高度', Math.abs(h3 - h2.h) < 10, h2.h + ' → ' + h3);
    await ev(`document.querySelector('#cxBigGrip').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    await sleep(200);
    const h4 = await ev(`(function(){
      var p=document.querySelector('#cxBigPad'), host=p.parentNode;
      return { h: p.getBoundingClientRect().height, host: host.clientHeight };
    })()`);
    ok('双击拖柄：放到最大（≈88%）', Math.abs(h4.h / h4.host - 0.88) < 0.04, JSON.stringify(h4));
    await ev(`document.querySelector('#cxBigGrip').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    await sleep(200);
    const h5 = await ev(`(function(){
      var p=document.querySelector('#cxBigPad'), host=p.parentNode;
      return { h: p.getBoundingClientRect().height, host: host.clientHeight };
    })()`);
    ok('再双击：还原到上次（不是回出厂）', Math.abs(h5.h / h5.host - (h2.h / h2.host)) < 0.05, JSON.stringify(h5));

    /* ---------- 9. 引用镜像（2026-12-04） ---------- */
    console.log('\n[9] 纸卡里看得见引用');
    await ev(`XZ.cxSetQuotePayload({ from:'ta', text:'那句被引用的话' })`);
    await sleep(150);
    const q1 = await ev(`(function(){
      var q=document.querySelector('#cxBigQuote'), bar=document.querySelector('#quoteBar');
      return { hidden: q.hidden, txt: q.textContent,
               barHidden: bar.hidden, padOpen: !document.querySelector('#cxBigPad').hidden };
    })()`);
    ok('纸卡里出现引用条', !q1.hidden && q1.txt.indexOf('那句被引用的话') >= 0, JSON.stringify(q1.txt));
    ok('底栏那条同时挂着（两处同一份）', q1.barHidden === false);
    const q2 = await ev(`(function(){
      document.querySelector('#cxBigQuote .bpq-x').click();
      return { pending: !!XZ.cxPendingQuote(),
               padHidden: document.querySelector('#cxBigQuote').hidden,
               barHidden: document.querySelector('#quoteBar').hidden };
    })()`);
    ok('纸卡里取消：两处一起收', q2.pending === false && q2.padHidden === true && q2.barHidden === true, JSON.stringify(q2));

    /* ---------- 10. 字数与附件清空（2026-12-04） ---------- */
    console.log('\n[10] 字数与「清空」');
    await ev(`(function(){
      var i=document.querySelector('#cxBigInput'); i.value='一二 三\\n四';
      i.dispatchEvent(new Event('input',{bubbles:true})); return true;
    })()`);
    await sleep(150);
    ok('字数按非空白字符算', await ev(`document.querySelector('#cxBigWc').textContent`) === '4 字',
      await ev(`document.querySelector('#cxBigWc').textContent`));
    await ev(`(function(){
      var i=document.querySelector('#cxBigInput'); i.value='';
      i.dispatchEvent(new Event('input',{bubbles:true})); return true;
    })()`);
    await sleep(100);
    ok('空着时字数不占位', await ev(`document.querySelector('#cxBigWc').hidden`) === true);
    /* 再插两张表情包，用行尾「清空」一次拿掉 */
    await ev(`document.querySelector('[data-bp="stk"]').click()`);
    await sleep(350);
    await ev(`(function(){
      var bs=document.querySelectorAll('#stkPanel .stk-body [data-pic]');
      if (bs[0]) bs[0].click();
      if (bs[1]) bs[1].click();
      return true;
    })()`);
    await sleep(250);
    const cl0 = await ev(`document.querySelectorAll('#cxBigAttach .bigpad-att-item').length`);
    ok('先攒两张（才能看清空）', cl0 === 2, 'n=' + cl0);
    const cl1 = await ev(`(function(){
      var b=document.querySelector('#cxBigAttach .bigpad-att-clear');
      if (!b) return null;
      b.click();
      return { pad: document.querySelectorAll('#cxBigAttach .bigpad-att-item').length,
               bar: document.querySelectorAll('#attachList .attach-item').length,
               stripHidden: document.querySelector('#cxBigAttach').hidden };
    })()`);
    ok('点「清空」：两处一起清掉', cl1 && cl1.pad === 0 && cl1.bar === 0, JSON.stringify(cl1));
    ok('清空后缩略图行收起', cl1 && cl1.stripHidden === true);

    /* ---------- 11. 360×640 小屏：表情区同样不是窄条 ---------- */
    console.log('\n[11] 360×640 小屏表情区高度');
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 640, deviceScaleFactor: 1, mobile: false });
    await sleep(200);
    await ev(`localStorage.removeItem('xz-cx-bigpad-h')`);
    await ev(`(function(){ var b=document.querySelector('#cxBigPad'); if(b && !b.hidden) document.querySelector('[data-bp="close"]').click(); return true; })()`);
    await sleep(200);
    await openBig();
    await ev(`document.querySelector('[data-bp="stk"]').click()`);
    await sleep(350);
    const g360 = await ev(`(function(){
      var pad=document.querySelector('#cxBigPad');
      var body=document.querySelector('#stkPanel .stk-body');
      var inp=document.querySelector('#cxBigInput');
      var vis=(document.querySelector('#cxBigPad .ce-box.cx-ce-big')||inp);
      var pr=pad.getBoundingClientRect(), br=body.getBoundingClientRect(), ir=vis.getBoundingClientRect();
      return { cls:pad.classList.contains('has-stk'), padH:pr.height, bodyH:br.height,
        inpShown: ir.height > 20, noH: document.documentElement.scrollWidth <= window.innerWidth + 1 };
    })()`);
    ok('360×640：纸卡拉高（>=500px）', g360 && g360.padH >= 500, JSON.stringify(g360));
    ok('360×640：表情正文区 >=140px、文字框仍可见、不横溢',
      g360 && g360.bodyH >= 140 && g360.inpShown && g360.noH, JSON.stringify(g360));

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
