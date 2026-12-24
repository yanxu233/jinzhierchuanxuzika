/* ===========================================================
   _smoke_divine.cjs — 占卜页（2026-11-26 纯文字版）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_divine.cjs（CDP，需 Chrome）

   用户口径「序字卡只需要显示牌面意思 / 去掉图片，纯文字」＋
   「ui 到历史记录到输入文字整个功能都不完善」。量这些：

   0. 顶栏两枚：牌意（图鉴）／历史记录；起卦屏只摆起卦卡（#dvStart 开抽，下面不挂牌背）。
   1. 点 #dvStart 先洗牌（.dv-back.busy）再摊 12 张暗牌，洗牌期间再点不排第二手。
   2. 12 张都扣着，翻开的那张写牌名＋正逆，没有 <img>。
   3. 结果页：牌名＋关键词＋一句核心牌意；塔罗正逆两栏，抽到那面 is-on。
   4. 整手牌意可复制／导出文本，带日期、牌副、问题、正逆位与牌意，不改存档。
   5. 牌库 118 张都有 kw/core，塔罗都有 rvKw/rv；divineMeaning 能取逆位那一面。
   6. 换牌副作废手里那半手；TA 抽当场落进聊天；三张不重复。
   7. 问句：textarea 120 字、无任何预设问题（v138 反向对照），草稿、牌桌、结果、历史、聊天都带。
   8. 牌意图鉴整页：按牌副列全 118 张、可搜、点开看正逆两栏。
   9. 历史记录整页：按问题／牌名／日期搜索、牌副筛选、就地展开、删单条、清空。
   10. 反向对照：页面无 dvimg 取图、无 dvArtKey、牌库无 art 字段。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-divine-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = Number(process.env.VW || 393), VH = Number(process.env.VH || 800);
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
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: Number(process.env.DPR || 2), mobile: true });

    const shot = async (name) => {
      if (!SHOT) return;
      await ev(`(function(){var a=document.querySelectorAll('.toast-stack'); for(var i=0;i<a.length;i++) a[i].parentNode.removeChild(a[i]); return a.length;})()`);
      await sleep(60);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      await ev(`localStorage.clear()`);
      const tok2 = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok2 + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      await ev(`(function(){ location.hash = '#/divine'; return 1; })()`);
      for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('#dvBox') && !!document.querySelector('#dvSetup')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
      await sleep(900);
      await ev(`(function(){var a=document.querySelectorAll('.hello'); for(var i=0;i<a.length;i++) a[i].parentNode.removeChild(a[i]); return a.length;})()`);
      await sleep(150);
      for (let i = 0; i < 20; i++) {
        const dismissed = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`);
        if (!dismissed) break;
        await sleep(120);
      }
    };

    const rect = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {w:+r.width.toFixed(1),h:+r.height.toFixed(1),top:+r.top.toFixed(1),left:+r.left.toFixed(1)};})()`);
    const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const slots = () => ev(`(function(){
      return Array.prototype.map.call(document.querySelectorAll('.dv-slot'), function (e) {
        return { on: e.classList.contains('on'), name: ((e.querySelector('.dv-pk .f .dv-fname')||{}).textContent||'') };
      });
    })()`);
    const clickSel = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(e) e.click(); return !!e;})()`);
    const setCount = (n) => ev(`(function(){var c=document.querySelector('#dvCount');c.value=${JSON.stringify(String(n))};c.dispatchEvent(new Event('input',{bubbles:true}));c.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
    const divine = () => ev(`(function(){ var d = XZ.data.xinxun.divine; return d ? { by: d.by, n: (d.cards||[d.card]).filter(Boolean).length, names: (d.cards||[d.card]).filter(Boolean).map(function(c){return c.name;}) } : null; })()`);
    const chatDivine = () => ev(`(function(){
      var c = XZ.data.chats[XZ.contactId()]; var m = (c && c.msgs) || []; var out = [];
      for (var i = 0; i < m.length; i++) if (m[i].kind === 'divine') out.push({ from: m[i].from, n: (m[i].divine || []).length });
      return out;
    })()`);
    const shut = async () => { await ev(`XZ.closeSheet ? XZ.closeSheet() : 1`); await sleep(180); };
    const confirmOK = async () => {
      await sleep(120);
      await clickSel('.confirm [data-r="1"]');
      await sleep(260);
    };

    await nav();

    console.log('\n[0] 顶栏两枚与牌的大小');
    const bar = await ev(`(function(){
      var t=document.querySelector('.tb-title'), a=document.querySelector('.tb-txt[data-act="album"]'), d=document.querySelector('.tb-txt[data-act="dex"]');
      if(!t||!a||!d) return null;
      var rt=t.getBoundingClientRect(), ra=a.getBoundingClientRect();
      return { txt:a.textContent.trim(), dexd:(d.textContent||'').trim(), gap:Math.round(ra.left-rt.right), w:Math.round(ra.width) };
    })()`);
    ok('右上那枚按钮写的是「历史记录」', !!bar && bar.txt === '历史记录', bar && bar.txt);
    ok('还有一枚「牌意」入口', !!bar && bar.dexd === '牌意', bar && bar.dexd);
    ok('按钮跟中间页名不挤（间隙 ≥8px）', !!bar && bar.gap >= 8, bar && ('gap=' + bar.gap + ' w=' + bar.w));
    await clickSel('[data-act="album"]');
    await sleep(300);
    ok('历史记录是整页面板', await ev(`!!document.querySelector('.sheet-full')`));
    ok('面板抬头也是「历史记录」', /历史记录/.test(await ev(`(document.querySelector('.sheet-hd b')||{}).textContent || ''`)));
    ok('还没有记录时给空态「还没有抽过牌」', await ev(`/还没有抽过牌/.test((document.querySelector('.sheet')||document.body).textContent||'')`));
    await shut();

    console.log('\n[0b] 起卦屏：只摆起卦卡，下面不挂牌背');
    ok('还没抽牌时下面不挂任何牌背（.dv-back 不在）', !(await has('.dv-back')));
    ok('空态舞台整块收掉（.dv-stage 不占位）', await ev(`(function(){var e=document.querySelector('.dv-stage');return !!e && getComputedStyle(e).display==='none';})()`));
    ok('#dvBox 是空的（没有悬着的牌）', await ev(`document.querySelector('#dvBox').innerHTML === ''`));
    ok('主入口是通栏「开始抽牌」按钮',
      await ev(`(function(){var b=document.querySelector('#dvStart');return !!b && b.textContent.trim()==='开始抽牌' && !b.disabled;})()`));
    console.log('\n[0c] 起卦屏：卡头静态、问句输入不折叠、张数两态都在');
    const hd0 = await ev(`(function(){
      var m=document.querySelector('#dvSetupMeta'), e=document.querySelector('#dvSetup'),
          body=document.querySelector('#dvSetupBody'), ask=document.querySelector('#dvAsk'),
          cIn=document.querySelector('#dvCount'), mode=document.querySelector('#dvCountMode'),
          mBtns=mode?mode.querySelectorAll('button'):[],
          cSet=document.querySelector('#dvCountSet'), rSet=document.querySelector('#dvRangeSet'),
          rMin=document.querySelector('#dvRangeMin'), rMax=document.querySelector('#dvRangeMax');
      return { meta:(m||{}).textContent||'',
               toggle:!!document.querySelector('#dvSetupToggle'),
               arw:!!document.querySelector('.dv-setup-arw'),
               fold:e.classList.contains('dv-setup--fold')||e.classList.contains('dv-setup--foldable'),
               bodyDisp:body?getComputedStyle(body).display:'',
               askVisible:!!ask && getComputedStyle(ask).display!=='none' && ask.getBoundingClientRect().height>10,
               countIn:!!cIn && cIn.value==='1' && cIn.max==='78',
               modeN:mBtns.length,
               modeFixed:mBtns[0]?mBtns[0].textContent.trim():'',
               modeRand:mBtns[1]?mBtns[1].textContent.trim():'',
               fixedOn:!!document.querySelector('#dvCountMode [data-m="fixed"].on'),
               countSetHidden:cSet?cSet.hidden:null,
               rangeSetHidden:rSet?rSet.hidden:null,
               rangeInputs:!!rMin && !!rMax && rMin.disabled && rMax.disabled };
    })()`);
    ok('卡头只是静态标题（没有折叠按钮／箭头／折叠类）',
      !hd0.toggle && !hd0.arw && !hd0.fold && hd0.bodyDisp !== 'none' && hd0.askVisible, JSON.stringify(hd0));
    ok('卡头右端写「牌副 · 张数」', /塔罗 · 1 张/.test(hd0.meta), hd0.meta);
    ok('抽几张两态：固定张数／随机区间 + 自由输入（最多整副 78）',
      hd0.modeN === 2 && hd0.modeFixed === '固定张数' && hd0.modeRand === '随机区间' &&
      hd0.fixedOn && hd0.countIn, JSON.stringify(hd0));
    ok('默认固定态：区间输入整块藏着（不占一行灰框）',
      hd0.countSetHidden === false && hd0.rangeSetHidden === true && hd0.rangeInputs, JSON.stringify(hd0));

    console.log('\n[1] 点一下先洗牌');
    await clickSel('#dvStart');
    await sleep(200);
    ok('洗牌段才出牌背、在摇（.dv-back.busy）', await has('.dv-back.busy'));
    ok('洗牌段还没有牌面、也还没有暗牌', !(await has('.dv-face')) && !(await has('.dv-slot')));
    await ev(`(function(){ var b=document.querySelector('#dvStart'); if(b) b.click(); return 1; })()`);
    await sleep(120);
    ok('洗牌期间再点不排第二手（busy 挡住）', !(await has('.dv-pile')));
    await shot('dv-smoke-wash.png');

    console.log('\n[2] 铺开 12 张暗牌，全部扣着');
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    const sl0 = await slots();
    ok('铺开 12 张（4 列 × 3 行）', sl0.length === 12, 'n=' + sl0.length);
    ok('12 张都扣着、正面还没有牌名', sl0.every(s => !s.on && !s.name));
    ok('挑牌段有提示行', await has('.dv-pick-n'));
    /* v426：一屏一件事——挑牌时页顶的「今日牌」（上一手的读数）整个让位 */
    ok('挑牌时今日牌让位（一屏只留牌桌）', await ev(`(function(){var e=document.querySelector('#dvToday');return !!e && e.innerHTML==='' && getComputedStyle(e).display==='none';})()`));
    ok('页面阶段标记＝pick', await ev(`document.querySelector('.dv-page').getAttribute('data-dv-stage')==='pick'`));
    ok('挑牌计数挂了 aria-live（读屏听得到还差几张）',
      await ev(`(function(){var e=document.querySelector('.dv-pick-n');return !!e && e.getAttribute('aria-live')==='polite';})()`));
    await sleep(900);
    const spanBox = await ev(`(function(){
      var a = document.querySelectorAll('.dv-slot'), L = 1e9, R = -1e9;
      for (var i = 0; i < a.length; i++) { var r = a[i].getBoundingClientRect(); L = Math.min(L, r.left); R = Math.max(R, r.right); }
      return { l: Math.round(L), r: Math.round(R) };
    })()`);
    ok('牌阵不出页', spanBox.l >= 0 && spanBox.r <= VW, JSON.stringify(spanBox) + ' vw=' + VW);
    ok('牌阵排成 3 行', await ev(`(function(){
      var a = document.querySelectorAll('.dv-slot'), tops = {};
      for (var i = 0; i < a.length; i++) tops[Math.round(a[i].getBoundingClientRect().top)] = 1;
      return Object.keys(tops).length === 3;
    })()`));
    await shot('dv-smoke-spread.png');

    console.log('\n[2b] 抽牌时起卦卡整块收起（各屏独立，不再折叠摘要）');
    const hd1 = await ev(`(function(){
      var e=document.querySelector('#dvSetup'), t=document.querySelector('#dvToday'), st=document.querySelector('.dv-stage');
      return { setup:getComputedStyle(e).display, today:getComputedStyle(t).display,
               stage:getComputedStyle(st).display,
               toggle:!!document.querySelector('#dvSetupToggle'),
               arw:!!document.querySelector('.dv-setup-arw'),
               fold:e.classList.contains('dv-setup--fold')||e.classList.contains('dv-setup--foldable') };
    })()`);
    ok('挑牌时起卦卡与今日牌都不在屏上、牌阵占整屏',
      hd1.setup === 'none' && hd1.today === 'none' && hd1.stage !== 'none', JSON.stringify(hd1));
    ok('没有折叠按钮／箭头／摘要行残留', !hd1.toggle && !hd1.arw && !hd1.fold, JSON.stringify(hd1));

    console.log('\n[2c] 挑牌到一半点「不抽了」回起卦屏');
    const sesAbortBefore = await ev(`(XZ.data.xinxun.sessions||[]).length`);
    ok('挑牌时右端有「不抽了」', await ev(`(function(){var b=document.querySelector('.dv-abort');return !!b && /不抽了/.test(b.textContent||'');})()`));
    await clickSel('.dv-abort');
    await sleep(260);
    ok('点「不抽了」牌阵收掉、回到起卦屏（不挂牌背）', !(await has('.dv-slot')) && !(await has('.dv-back')));
    ok('起卦卡和问句输入重新摊开可见',
      await ev(`(function(){var s=document.querySelector('#dvSetup'), a=document.querySelector('#dvAsk');return getComputedStyle(s).display!=='none' && a && a.getBoundingClientRect().height>10;})()`));
    ok('「不抽了」不落一手新账', (await ev(`(XZ.data.xinxun.sessions||[]).length`)) === sesAbortBefore);
    ok('退回后阶段标记回到 form', await ev(`document.querySelector('.dv-page').getAttribute('data-dv-stage')==='form'`));
    await setCount(2);
    await sleep(180);
    ok('选 2 张：说明句写成每张给一段牌意', await ev(`(document.querySelector('#dvModeUse')||{}).textContent==='抽 2 张 · 每张给一段牌意'`));
    await setCount(1);
    await sleep(180);
    await clickSel('#dvStart');
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    ok('改回 1 张重新开抽，牌阵回来了', await has('.dv-slot'));

    console.log('\n[3] 自己挑：点第 3 张，只翻那一张');
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[2].click(); return 1; })()`);
    await sleep(120);
    const sl1 = await slots();
    ok('第 3 张开始翻（.on）', sl1[2].on);
    ok('只翻这一张', sl1.filter(s => s.on).length === 1);
    ok('翻开的槽位写牌名（纯文字，无图）', !!sl1[2].name && sl1[2].name.length > 0, sl1[2].name);
    ok('整页没有任何牌面 <img>', await ev(`document.querySelectorAll('#dvBox img, .dv-art').length === 0`));
    ok('翻牌过渡是真 3D 旋转', await ev(`(function(){var p=document.querySelector('.dv-slot.on .dv-pk'); if(!p) return false; var s=getComputedStyle(p); return /matrix3d/.test(s.transform) || s.transformStyle==='preserve-3d';})()`));
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[2].click(); return 1; })()`);
    await sleep(120);
    ok('再点已翻开的那张不再多翻', (await slots()).filter(s => s.on).length === 1);
    await shot('dv-smoke-flip.png');

    console.log('\n[4] 结果页：牌名＋关键词＋核心牌意＋正逆两栏');
    for (let i = 0; i < 40 && !(await has('.dv-face')); i++) await sleep(100);
    await sleep(450);
    ok('结果页出来了（.dv-face.is-text）', await has('.dv-face.is-text'));
    /* v492：结果页也是独立一屏——起卦卡与今日牌都收起，只留结果读数＋动作＋改设置 */
    const hd3 = await ev(`(function(){
      var e=document.querySelector('#dvSetup'), t=document.querySelector('#dvToday'), st=document.querySelector('.dv-stage');
      return { setup:getComputedStyle(e).display, today:getComputedStyle(t).display,
               todayHtml:(t||{}).innerHTML||'', stage:getComputedStyle(st).display,
               toSetup:!!document.querySelector('[data-a="setup"]'),
               toSetupText:(document.querySelector('[data-a="setup"]')||{}).textContent||'',
               toggle:!!document.querySelector('#dvSetupToggle') };
    })()`);
    ok('出结果后起卦卡与今日牌整块收起，只留结果读数',
      hd3.setup === 'none' && hd3.today === 'none' && hd3.stage !== 'none' && !hd3.toggle, JSON.stringify(hd3));
    ok('结果页下方有「改设置」回起卦屏', hd3.toSetup && /改设置/.test(hd3.toSetupText), hd3.toSetupText);
    /* v396：抽完一手，焦点交给结果卡（不回 body），读屏播报抽到了什么 */
    ok('抽完一手：焦点落在结果卡上',
      await ev(`(function(){var a=document.activeElement;return !!a && (a.classList.contains('dv-face')||a.classList.contains('dv-hand')) && a.getAttribute('tabindex')==='-1';})()`));
    ok('抽完一手：播报位写了抽到的牌',
      await ev(`/抽到/.test((document.querySelector('#dvSr')||{}).textContent||'')`));
    ok('刚抽完的这手就是今日牌：页顶不重复摆',
      await ev(`document.querySelector('#dvToday').innerHTML === ''`));
    ok('纸卡上有牌名', await ev(`(function(){var h=document.querySelector('.dv-face h3');return !!(h && h.textContent.length>0);})()`));
    ok('页面阶段标记＝result', await ev(`document.querySelector('.dv-page').getAttribute('data-dv-stage')==='result'`));
    ok('塔罗给正位＋逆位两栏', await ev(`document.querySelectorAll('.dv-face .dv-side').length === 2`));
    /* v426：没抽到的那一面收进折叠（默认收起，点开才读） */
    ok('没抽到的那一面默认收着（.dv-alt）',
      await ev(`(function(){var d=document.querySelector('.dv-face .dv-alt');return !!d && !d.open && !!d.querySelector('.dv-side') && !!d.querySelector('summary');})()`));
    ok('只亮抽到的那一面', await ev(`(function(){var a=document.querySelectorAll('.dv-face .dv-side.is-on'); return a.length===1 && /逆位|正位/.test(a[0].textContent);})()`));
    ok('两栏都有关键词与一句牌意', await ev(`(function(){
      var a=document.querySelectorAll('.dv-face .dv-side');
      return a.length===2 && Array.prototype.every.call(a,function(s){return !!s.querySelector('.dv-kw') && s.querySelector('.dv-kw').textContent.length>0 && !!s.querySelector('.dv-core') && s.querySelector('.dv-core').textContent.length>0;});
    })()`));
    const faceBox = await rect('.dv-face');
    /* 纯文字纸卡按可用宽度铺（窄屏留 20px 页边距即可），不再照旧「半屏大牌」那条限。 */
    ok('纸卡不出页、左右留白', !!faceBox && faceBox.w <= VW - 24 && faceBox.w > 100, JSON.stringify(faceBox) + ' vw=' + VW);
    ok('纸卡高度合理（不成瘦长条）', !!faceBox && faceBox.h > 100 && faceBox.h < 560, 'h=' + (faceBox && faceBox.h));
    const d1 = await divine();
    ok('这一手记进 s.divine（1 张）', !!d1 && d1.n === 1, JSON.stringify(d1));
    ok('抽的是「我」抽的', !!d1 && d1.by === 'me');
    ok('历史记了一条，带牌快照', await ev(`(function(){var s=XZ.data.xinxun.sessions||[];return s.length>=1 && !!(s[0].cards&&s[0].cards.length===1 && s[0].cards[0].i);})()`));
    await shot('dv-smoke-face.png');

    console.log('\n[4c] 整手牌意复制与导出');
    ok('结果页有复制牌意钮', await has('[data-a="copy"]'));
    ok('结果页有导出文本钮', await has('[data-a="export"]'));
    const rawBefore = await ev(`JSON.stringify(XZ.data.xinxun.sessions||[])`);
    await ev(`(function(){
      window.__dvCopied='';
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:function(t){window.__dvCopied=String(t);return Promise.resolve();}}});
      window.__dvDownload=null;
      XZ.download=function(name,text,mime){window.__dvDownload={name:name,text:String(text),mime:mime};return true;};
      return 1;
    })()`);
    await clickSel('[data-a="copy"]');
    await sleep(80);
    const copied = await ev(`window.__dvCopied||''`);
    ok('复制内容带日期与牌副', /日期：/.test(copied) && /牌副：/.test(copied), copied.slice(0, 80));
    ok('复制内容带这一张牌与正逆位', !!d1 && copied.indexOf(d1.names[0]) >= 0 && /（正位）|（逆位）/.test(copied), d1 && d1.names[0]);
    ok('复制内容带关键词与完整牌意', /关键词：/.test(copied) && /牌意：/.test(copied));
    await clickSel('[data-a="export"]');
    await sleep(80);
    const dl = await ev(`window.__dvDownload`);
    ok('导出走文本下载口', !!dl && dl.mime === 'text/plain', dl && dl.mime);
    ok('导出内容与复制内容一致', !!dl && dl.text === copied);
    ok('导出文件名带日期与时分', !!dl && /^序字卡-占卜-\d{8}-\d{4}\.txt$/.test(dl.name), dl && dl.name);
    ok('复制导出不改牌册存档', rawBefore === await ev(`JSON.stringify(XZ.data.xinxun.sessions||[])`));
    await ev(`delete window.__dvCopied; delete window.__dvDownload;`);

    console.log('\n[4b] 牌库数据完整性');
    ok('118 张牌都有 kw 与 core', await ev(`(function(){
      var all=(XZ.DIVINE.tarot||[]).concat(XZ.DIVINE.lenormand||[]);
      return all.length===118 && all.every(function(c){return !!c.kw && !!c.core && !!c.i && !!c.deck;});
    })()`));
    ok('塔罗 78 张都有 rvKw 与 rv', await ev(`(function(){
      var a=XZ.DIVINE.tarot||[]; return a.length===78 && a.every(function(c){return !!c.rvKw && !!c.rv;});
    })()`));
    ok('divineMeaning 能取逆位那一面，雷诺曼恒正', await ev(`(function(){
      var t=XZ.DIVINE.tarot.filter(function(c){return c.i==='t00';})[0];
      var l=XZ.DIVINE.lenormand[0];
      var tr=XZ.divineMeaning(t,true), lr=XZ.divineMeaning(l,true);
      return tr.rev===true && tr.kw===t.rvKw && tr.text===t.rv && lr.rev===false && lr.text===l.core;
    })()`));
    ok('按 deck+i 能反查牌', await ev(`(function(){var c=XZ.divineCardOf('tarot','t00');return !!c && c.name==='愚人';})()`));

    console.log('\n[5] 反向对照：挑到一半换牌副，这一手作废');
    await clickSel('[data-a="again"]');
    await sleep(180);
    ok('点「再抽一张」直接开始洗牌（v396，不再只清场）', await has('.dv-back.busy'));
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[0].click(); return 1; })()`);
    await sleep(120);
    await clickSel('#dvDecks [data-d="lenormand"]');
    await sleep(250);
    ok('换牌副之后牌阵收掉、回起卦屏（不挂牌背）', !(await has('.dv-slot')) && !(await has('.dv-back')) && await ev(`document.querySelector('.dv-page').getAttribute('data-dv-stage')==='form'`));

    console.log('\n[6] 让 TA 抽：翻完当场落进聊天');
    const before = (await chatDivine()).length;
    await clickSel('#dvWho [data-w="ta"]');
    await sleep(150);
    await clickSel('#dvStart');
    for (let i = 0; i < 60 && !(await has('.dv-slot')); i++) await sleep(100);
    ok('TA 抽也走摊开再翻', await has('.dv-slot'));
    ok('TA 抽的那一摊不给手插', await has('.dv-pile.auto'));
    for (let i = 0; i < 80 && !(await has('.dv-face')); i++) await sleep(100);
    const d2 = await divine();
    ok('TA 抽的结果页出来了', await has('.dv-face'));
    ok('记成 TA 抽的', !!d2 && d2.by === 'ta', JSON.stringify(d2));
    ok('雷诺曼结果页只一栏牌意', await ev(`document.querySelectorAll('.dv-face .dv-side').length === 1`));
    const after = await chatDivine();
    ok('聊天里多了一条 TA 的牌面卡', after.length === before + 1 && after[after.length - 1].from === 'ta', JSON.stringify(after));
    await shot('dv-smoke-ta.png');

    console.log('\n[7] 抽 3 张：三张都进结果，牌意不重复写两遍');
    await clickSel('[data-a="setup"]');
    await sleep(300);
    ok('结果页点「改设置」回到起卦屏（问句输入可见）',
      await ev(`(function(){var s=document.querySelector('#dvSetup'),a=document.querySelector('#dvAsk');return getComputedStyle(s).display!=='none' && a && a.getBoundingClientRect().height>10;})()`));
    await clickSel('#dvWho [data-w="me"]');
    await sleep(120);
    await setCount(3);
    await sleep(120);
    await clickSel('#dvStart');   /* 起卦屏通栏按钮开洗牌 */
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    const n0 = (await slots()).length;
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[0].click(); return 1; })()`);
    await sleep(150);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[3].click(); return 1; })()`);
    await sleep(150);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[4].click(); return 1; })()`);
    for (let i = 0; i < 50 && !(await has('.dv-hand')); i++) await sleep(100);
    ok('抽三张也有 12 张暗牌可挑', n0 === 12, 'n=' + n0);
    ok('结果页三张小牌都有牌名', await ev(`(function(){
      var a=document.querySelectorAll('.dv-hand .dv-mini .dv-fname');
      return a.length===3 && Array.prototype.every.call(a,function(e){return (e.textContent||'').length>0;});
    })()`));
    ok('三张各一行牌意（.dv-read 三行）', await ev(`document.querySelectorAll('.dv-read li').length === 3`));
    ok('清单里每张给牌意栏', await ev(`document.querySelectorAll('.dv-read .dv-side').length >= 3`));
    /* v426：三块合成一张读数纸（抬头 + 牌签 + 清单都在同一张纸上） */
    ok('多张合成一张读数纸（.dv-reading 裹住牌签与清单）',
      await ev(`(function(){var r=document.querySelector('.dv-reading');return !!r && !!r.querySelector('.dv-reading-hd') && !!r.querySelector('.dv-hand .dv-mini') && !!r.querySelector('.dv-read li');})()`));
    /* 这一手是雷诺曼（[5] 换过牌副）：没有正逆两面，一枚折叠都不该长出来 */
    ok('雷诺曼没有「另一面」折叠（0 枚 .dv-alt）',
      await ev(`document.querySelectorAll('.dv-read .dv-alt').length === 0`));
    const d3 = await divine();
    ok('三张牌不重复', !!d3 && d3.n === 3 && new Set(d3.names).size === 3, JSON.stringify(d3));
    const handRect = await rect('.dv-hand');
    ok('三张并排不超过页宽', !!handRect && handRect.w <= VW, 'w=' + (handRect && handRect.w));
    await ev(`(function(){
      window.__dvCopied='';
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:function(t){window.__dvCopied=String(t);return Promise.resolve();}}});
      return 1;
    })()`);
    await clickSel('[data-a="copy"]');
    await sleep(80);
    const copied3 = await ev(`window.__dvCopied||''`);
    ok('多张复制把三张牌都带上', !!d3 && d3.names.every(function (name) { return copied3.indexOf(name) >= 0; }), copied3.slice(0, 100));
    ok('多张复制按 1/2/3 列整手', /1\. /.test(copied3) && /2\. /.test(copied3) && /3\. /.test(copied3));
    await shot('dv-smoke-three.png');

    console.log('\n[7b] 挑牌挑到一半「不抽了」');
    const sesBefore = await ev(`(XZ.data.xinxun.sessions||[]).length`);
    await clickSel('[data-a="again"]');
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    ok('再抽一手又进了挑牌（有牌阵）', await has('.dv-slot'));
    ok('挑牌时右端有「不抽了」', await ev(`(function(){var b=document.querySelector('.dv-abort');return !!b && /不抽了/.test(b.textContent||'');})()`));
    await clickSel('.dv-abort');
    await sleep(220);
    ok('点「不抽了」牌阵收掉、回到起卦屏（问句输入摊开）',
      !(await has('.dv-slot')) && await ev(`(function(){var s=document.querySelector('#dvSetup'),a=document.querySelector('#dvAsk');return getComputedStyle(s).display!=='none' && a && a.getBoundingClientRect().height>10;})()`));
    ok('「不抽了」不落一手新账', (await ev(`(XZ.data.xinxun.sessions||[]).length`)) === sesBefore);
    ok('退回后阶段标记回到 form', await ev(`document.querySelector('.dv-page').getAttribute('data-dv-stage')==='form'`));

    console.log('\n[8] 想问的事：多行输入＋示例胶囊＋整条链');
    const Q = '这次的工作面试顺利吗';
    await setCount(1);
    await sleep(120);
    /* v492：回到起卦屏后问句输入格可见可写；问句先写好再点「开始抽牌」 */
    const askShape = await ev(`(function(){
      var a=document.querySelector('#dvAsk'); if(!a) return null;
      return { tag:a.tagName, max:a.maxLength, rows:a.rows, counter:(document.querySelector('#dvAskN')||{}).textContent||'', samples:document.querySelectorAll('.dv-sample').length };
    })()`);
    ok('问句是 textarea、120 字', !!askShape && askShape.tag === 'TEXTAREA' && askShape.max === 120, JSON.stringify(askShape));
    ok('没有任何预设问题胶囊（v138 撤四枚示例）', !!askShape && askShape.samples === 0, JSON.stringify(askShape));
    ok('字数反馈从 0 / 120 起', !!askShape && /^0\s*\/\s*120/.test(askShape.counter.trim()), askShape && askShape.counter);
    await ev(`(function(){var a=document.querySelector('#dvAsk');a.focus();a.value=${JSON.stringify(Q)};a.dispatchEvent(new Event('blur'));return 1;})()`);
    await sleep(120);
    ok('未派 input 时失焦不回滚稿纸', await ev(`document.querySelector('#dvAsk').value === ${JSON.stringify(Q)}`));
    ok('未派 input 时失焦也同步草稿', await ev(`XZ.data.xinxun.divQ === ${JSON.stringify(Q)}`));
    await ev(`(function(){
      var a = document.querySelector('#dvAsk'); a.value = ${JSON.stringify(Q)};
      a.dispatchEvent(new Event('input', { bubbles: true })); return 1;
    })()`);
    await sleep(120);
    ok('问题草稿落进 s.divQ', await ev(`XZ.data.xinxun.divQ === ${JSON.stringify(Q)}`));
    ok('有字时清空钮出现', await ev(`!document.querySelector('#dvAskClr').hidden`));
    ok('计数跟着走', await ev(`(document.querySelector('#dvAskN')||{}).textContent.indexOf(${JSON.stringify(String(Q.length))})>=0`));
    await clickSel('#dvStart');   /* 起卦屏通栏按钮带写好的问句开洗牌 */
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    ok('牌桌上显示写下的问题', await ev(`(function(){var e=document.querySelector('.dv-pile').parentNode.querySelector('.dv-q');return !!e && e.textContent.indexOf(${JSON.stringify(Q)})>=0;})()`));
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[5].click(); return 1; })()`);
    for (let i = 0; i < 50 && !(await has('.dv-face')); i++) await sleep(100);
    ok('结果页显示问题', await ev(`(function(){var e=document.querySelector('.dv-q');return !!e && e.textContent.indexOf(${JSON.stringify(Q)})>=0;})()`));
    ok('问题存进 s.divine.q', await ev(`XZ.data.xinxun.divine.q === ${JSON.stringify(Q)}`));
    ok('历史那条带着问题与牌快照', await ev(`(function(){var s=XZ.data.xinxun.sessions;return !!(s&&s[0]&&s[0].q===${JSON.stringify(Q)}&&s[0].cards&&s[0].cards.length===1);})()`));
    await clickSel('[data-a="keep"]');
    await sleep(250);
    ok('聊天卡的 divine.q 带着问题', await ev(`(function(){
      var m=XZ.data.chats[XZ.contactId()].msgs; for(var i=m.length-1;i>=0;i--) if(m[i].kind==='divine') return m[i].q===${JSON.stringify(Q)}; return false;
    })()`));
    ok('聊天消息文本里写了问题', await ev(`(function(){
      var m=XZ.data.chats[XZ.contactId()].msgs; for(var i=m.length-1;i>=0;i--) if(m[i].kind==='divine') return (m[i].text||'').indexOf(${JSON.stringify(Q)})>=0; return false;
    })()`));
    ok('聊天气泡换成纯文字牌意', await ev(`(function(){
      var m=XZ.data.chats[XZ.contactId()].msgs; for(var i=m.length-1;i>=0;i--) if(m[i].kind==='divine') return (m[i].divine||[]).every(function(c){return !!c.i && !!c.name;}); return false;
    })()`));
    await shot('dv-smoke-question.png');
    /* v492：结果屏没有问句框，先点「改设置」回起卦屏再清空 */
    await clickSel('[data-a="setup"]');
    await sleep(240);
    await clickSel('#dvAskClr');
    await sleep(120);
    ok('清空钮把问题和草稿都清掉', await ev(`(function(){return document.querySelector('#dvAsk').value==='' && !XZ.data.xinxun.divQ;})()`));

    console.log('\n[9] 牌意图鉴：118 张纯文字，可搜可展开');
    await ev(`(function(){ XZ.data.xinxun.divDeck='tarot'; XZ.save(); return 1; })()`);
    await sleep(150);
    await clickSel('[data-act="dex"]');
    await sleep(350);
    ok('牌意图鉴是整页面板', await ev(`!!document.querySelector('.sheet-full')`));
    ok('面板抬头写「牌意」', /牌意/.test(await ev(`(document.querySelector('.sheet-hd b')||{}).textContent||''`)));
    ok('塔罗列出 78 张', await ev(`document.querySelectorAll('.dvdx-item').length===78`));
    ok('每行有牌名＋关键词', await ev(`(function(){
      var a=document.querySelectorAll('.dvdx-item'); return a.length===78 && Array.prototype.every.call(a,function(e){return !!e.querySelector('b') && !!e.querySelector('.dvdx-kw') && e.querySelector('.dvdx-kw').textContent.length>0;});
    })()`));
    ok('图鉴里没有任何图片', await ev(`document.querySelectorAll('.sheet img').length===0`));
    await clickSel('.dvdx-seg [data-v="lenormand"]');
    await sleep(200);
    ok('切雷诺曼列 40 张', await ev(`document.querySelectorAll('.dvdx-item').length===40`));
    await clickSel('.dvdx-seg [data-v="tarot"]');
    await sleep(200);
    await ev(`(function(){var a=document.querySelector('#dvDxQ'); a.value='愚人'; a.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(180);
    ok('搜索把牌筛到一张', await ev(`document.querySelectorAll('.dvdx-item').length===1`));
    await clickSel('.dvdx-item');
    await sleep(180);
    ok('点一张展开正逆两栏', await ev(`(function(){var d=document.querySelector('.dvdx-detail');return !!d && d.querySelectorAll('.dv-side').length===2;})()`));
    await shot('dv-smoke-dex.png');
    await shut();

    console.log('\n[10] 反向对照：图片链路整段退场');
    ok('牌库无 art 字段', await ev(`(function(){var all=(XZ.DIVINE.tarot||[]).concat(XZ.DIVINE.lenormand||[]);return all.length===118 && all.every(function(c){return !('art' in c);});})()`));
    ok('dvArtKey / dvimg 豁免都不在了', await ev(`(typeof XZ.dvArtKey==='undefined') && !(XZ.idbPinned && XZ.idbPinned('dvimg:tarot:t00'))`));
    ok('结果页与牌桌都没有 img[data-dvart]', await ev(`(function(){
      var box=document.querySelector('#dvBox'); return !!box && box.querySelectorAll('img, [data-dvart]').length===0;
    })()`));

    console.log('\n[11] 历史记录整页：展开、删单条、清空');
    ok('历史里已有好几手', await ev(`(XZ.data.xinxun.sessions||[]).length >= 3`));
    await clickSel('[data-act="album"]');
    await sleep(300);
    ok('历史整页列出全部', await ev(`document.querySelectorAll('.dvhist-item').length >= 3`));

    console.log('\n[11b] 历史搜索：问题／牌名／日期＋牌副筛选');
    const histTotal = await ev(`(XZ.data.xinxun.sessions||[]).length`);
    const histFirst = await ev(`(function(){var s=(XZ.data.xinxun.sessions||[])[0]||{};var c=(s.cards||[])[0]||{};return {t:Number(s.t)||0,g:s.g||'',q:s.q||'',card:c.name||''};})()`);
    const setHistQ = async (value) => {
      await ev(`(function(){var q=document.querySelector('#dvHistQ');q.value=${JSON.stringify(value)};q.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
      await sleep(120);
    };
    ok('历史页有搜索框与清空钮', await has('#dvHistQ') && await has('#dvHistQX'));
    ok('搜索框提示问题、牌名或日期', await ev(`/问题、牌名或日期/.test((document.querySelector('#dvHistQ')||{}).placeholder||'')`));
    await setHistQ(Q);
    ok('按问题筛到那一手', await ev(`(function(){var a=document.querySelectorAll('.dvhist-item');return a.length===1 && (a[0].textContent||'').indexOf(${JSON.stringify(Q)})>=0;})()`));
    ok('筛选计数报找到 1 / 总数', await ev(`/找到\\s*1\\s*\\//.test((document.querySelector('#dvHistCount')||{}).textContent||'')`));
    ok('有字时清空钮露面', await ev(`!document.querySelector('#dvHistQX').hidden`));
    await shot('dv-smoke-history-search.png');
    await clickSel('#dvHistQX');
    await sleep(120);
    ok('清空词后恢复全部', await ev(`document.querySelectorAll('.dvhist-item').length === ${histTotal}`));
    ok('清空词后清空钮收起', await ev(`document.querySelector('#dvHistQX').hidden`));
    await setHistQ(histFirst.card);
    ok('按牌名能筛到记录', await ev(`document.querySelectorAll('.dvhist-item').length >= 1`));
    const hd = new Date(histFirst.t);
    const p2 = (n) => ('0' + n).slice(-2);
    const isoDay = hd.getFullYear() + '-' + p2(hd.getMonth() + 1) + '-' + p2(hd.getDate());
    await setHistQ(isoDay);
    ok('按 ISO 日期能筛到记录', await ev(`document.querySelectorAll('.dvhist-item').length >= 1`), isoDay);
    await clickSel('.dvhist-seg [data-f="' + histFirst.g + '"]');
    await sleep(120);
    ok('牌副筛选留下对应记录', await ev(`(function(){var a=document.querySelectorAll('.dvhist-item');return a.length>=1 && Array.prototype.every.call(a,function(e){return (e.textContent||'').indexOf(${JSON.stringify(histFirst.g === 'tarot' ? '塔罗' : '雷诺曼')})>=0;});})()`));
    await setHistQ(histFirst.card);
    ok('牌副与牌名可以组合筛选', await ev(`document.querySelectorAll('.dvhist-item').length >= 1`));
    await setHistQ('__xz_no_such_reading__');
    ok('没有命中时给空态', await ev(`/没有找到这一手/.test((document.querySelector('#dvHistList')||{}).textContent||'')`));
    ok('空态计数为 0', await ev(`/找到\\s*0\\s*\\//.test((document.querySelector('#dvHistCount')||{}).textContent||'')`));
    await clickSel('#dvHistQX');
    await clickSel('.dvhist-seg [data-f="all"]');
    await sleep(120);
    ok('搜索与筛选不改历史存档', histTotal === await ev(`(XZ.data.xinxun.sessions||[]).length`));
    ok('清空筛选后全部记录回来', await ev(`document.querySelectorAll('.dvhist-item').length === ${histTotal}`));

    await clickSel('.dvhist-row');
    await sleep(180);
    ok('点一行就地展开牌意', await ev(`!!document.querySelector('.dvhist-detail .dv-side')`));
    await shot('dv-smoke-history.png');
    const nBefore = await ev(`(XZ.data.xinxun.sessions||[]).length`);
    await clickSel('.dvhist-del');
    await confirmOK();
    ok('删单条少一条', await ev(`(XZ.data.xinxun.sessions||[]).length === ${nBefore - 1}`));
    /* 删完后面板自动重画；再清空 */
    await clickSel('#dvHistClear');
    await confirmOK();
    ok('清空后一条不剩', await ev(`(XZ.data.xinxun.sessions||[]).length === 0`));
    ok('空态文案回来', await ev(`/还没有抽过牌/.test((document.querySelector('.sheet')||document.body).textContent||'')`));
    await shut();

    ok('整轮没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n' + (fail ? 'FAIL' : 'PASS') + '  ' + pass + ' pass, ' + fail + ' fail');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
