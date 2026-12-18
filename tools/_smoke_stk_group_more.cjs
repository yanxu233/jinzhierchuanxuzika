/* ===========================================================
   _smoke_stk_group_more.cjs — 表情包分组：选完不跳回第一组 ＋ 放不下给「更多」
   跑法：node tools/_smoke_stk_group_more.cjs（自起 8971 server，430×920）

   背景（2026-12-03 用户报）：
   1. 「选中想要的表情包分组之后，会莫名其妙跳回第一个分组」——
      选中本身没丢，是 paintStickers 每次整块 innerHTML 重建，分组那排的
      scrollLeft 跟着归零（选中组在屏幕右边，一排重画就弹回最左）。
   2. 「如果有很多分组，不方便选择，应该可以显示类似【更多】的 tag，
      点击可选择全部分组」——收起态真放不下才在行尾补「更多 N」，
      点开整排换行铺满，选完自动收回并把选中那枚带回眼前。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8971;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-stkgmore-' + Date.now());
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

const SRC = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

function stripComments(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, '');
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== 源码检查 ===');
  const srcCode = stripComments(SRC);
  ok('stk 状态带 more 槽', /var stk = \{[^}]*more: false/.test(srcCode));
  ok('syncStkChips 有定义', /function syncStkChips\(p, keepX\)/.test(srcCode));
  ok('重画完调用 syncStkChips', /syncStkChips\(p, keepX\)/.test(srcCode));
  ok('展开后补跑一次', /revealPanel\(p\);[\s\S]{0,260}syncStkChips\(p, 0\)/.test(srcCode));
  ok('先记每类各自的 keepX 再重建面板',
    /var keepX = 0;[\s\S]{0,320}keepX = stkRowX\[rowKeyNow\] \|\| 0;[\s\S]{0,1800}p\.innerHTML =/.test(srcCode));
  ok('切类回来认回这一类上次选的组（stkPick 按书|类记）',
    /var stkPick = \{\};/.test(srcCode) && /var prevGid = stkPick\[pickKey\];/.test(srcCode) &&
    /if \(stk\.gid\) stkPick\[pickKey\] = stk\.gid;/.test(srcCode));
  ok('更多钮按放不下才补（scrollWidth 判据）', /scrollWidth > row\.clientWidth \+ 1/.test(srcCode));
  ok('「更多」走这一排的委托（不双挂）', /querySelectorAll\('\.stk-gchips'\)\.forEach[\s\S]{0,200}closest\('\[data-more\]'\)/.test(srcCode));
  ok('不用 scrollIntoView（会把整页横滚）', !/scrollIntoView/.test(srcCode));
  ok('展开态才渲染「收起」', /stk\.more && many[\s\S]{0,160}data-more="1" aria-expanded="true">收起/.test(srcCode));
  ok('切书切类都收回展开', (srcCode.match(/stk\.more = false;/g) || []).length >= 4);
  ok('离开聊天页再回来也记得选中的组（stkMemo）',
    /* 2026-12-06：memo 多了一格 scroll（每屏滚到哪儿），书/类/组这三格判据照旧 */
    /var stkMemo = \{ book: 'public', cat: '表情包', gid: '', scroll: \{\} \}/.test(srcCode) &&
    /var stk = \{ book: stkMemo\.book, cat: stkMemo\.cat, gid: stkMemo\.gid/.test(srcCode) &&
    /stkMemo\.gid = stk\.gid;/.test(srcCode));
  ok('转屏/改宽后重摆「更多」', /addEventListener\('resize'[\s\S]{0,400}syncStkChips\(p, row \? row\.scrollLeft : 0\)/.test(srcCode));
  ok('重摆前先摘旧钮再量（宽度变了不加假溢出）', /var moreEl = row\.querySelector\('\.stk-more'\);[\s\S]{0,120}moreEl\.remove\(\);/.test(srcCode));
  ok('CSS v303 有 sticky 更多', /\.stk-gchips \.stk-more\{[\s\S]{0,120}position:sticky;right:0/.test(CSS));
  ok('CSS 展开态换行', /\.stk-gchips\.is-expanded\{ flex-wrap:wrap/.test(CSS));
  ok('CSS 只认表情包这一排（不碰拍一拍）', /\.stk-gchips \.stk-more\{/.test(CSS) && !/\.pk-chips \.stk-more\{/.test(CSS));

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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }

    const seed = (n) => ev(`(function(){
      function mk(name, m){
        var g = XZ.newGroup({ name: name, category: '表情包', scope: 'public' });
        var a=[]; for (var i=1;i<=m;i++) a.push(name+'-'+i);
        XZ.addCards(g.id, a);
      }
      for (var i=1;i<=${n};i++) mk('组'+String(i).padStart(2,'0'), 3);
      XZ.touch();
      return XZ.stickerGroups().length;
    })()`);
    const openStk = async () => {
      await ev(`(function(){var p=document.querySelector('#stkPanel');if(!p||p.hidden){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click();}return true;})()`);
      await sleep(350);
    };
    const rowState = () => ev(`(function(){
      var p=document.querySelector('#stkPanel');
      var row=p.querySelector('.stk-gchips');
      var on=row?row.querySelector('.pk-chip.on'):null;
      var more=row?row.querySelector('.stk-more'):null;
      var onRect=on?on.getBoundingClientRect():null;
      var rowRect=row?row.getBoundingClientRect():null;
      var moreRect=more?more.getBoundingClientRect():null;
      return {
        expanded: !!row && row.classList.contains('is-expanded'),
        moreTxt: more?more.textContent.trim():'',
        onTxt: on?on.textContent.trim():'',
        firstPic: (function(){var b=p.querySelector('.stk-body [data-pic]');return b?b.getAttribute('data-pic'):'';})(),
        firstTxt: (function(){var b=p.querySelector('.stk-body [data-t]');return b?b.getAttribute('data-t'):'';})(),
        scrollLeft: row?Math.round(row.scrollLeft):-1,
        scrollW: row?row.scrollWidth:-1,
        clientW: row?row.clientWidth:-1,
        rowH: row?Math.round(rowRect.height):-1,
        chipCount: row?row.querySelectorAll('[data-g]').length:0,
        onLeft: onRect?Math.round(onRect.left):-1,
        onRight: onRect?Math.round(onRect.right):-1,
        rowLeft: rowRect?Math.round(rowRect.left):-1,
        rowRight: rowRect?Math.round(rowRect.right):-1,
        moreLeft: moreRect?Math.round(moreRect.left):-1
      };
    })()`);

    console.log('\n=== 运行期（430 宽 · 12 组） ===');
    await seed(12);
    await openStk();
    ok('面板开着', await ev(`!document.querySelector('#stkPanel').hidden`));

    let s = await rowState();
    ok('一排放不下 → 有「更多 12」', s.moreTxt === '更多12', JSON.stringify(s));
    ok('收起态不换行（单行横滚）', !s.expanded && s.scrollW > s.clientW);

    /* ---- 关键：横滚到右边点第 10 组，重画后不许弹回最左 ---- */
    await ev(`(function(){var r=document.querySelector('.stk-gchips');r.scrollLeft=r.scrollWidth;return r.scrollLeft;})()`);
    await sleep(200);
    const before = await rowState();
    await ev(`(function(){
      var chips=Array.from(document.querySelectorAll('.stk-gchips .pk-chip[data-g]'));
      chips[9].click(); return true;
    })()`);
    await sleep(300);
    s = await rowState();
    ok('点第 10 组：选中跟着走', s.onTxt.indexOf('组10') === 0, s.onTxt);
    ok('点第 10 组：正文也换了', s.firstPic === '组10-1', s.firstPic);
    ok('重画后没有跳回最左（scrollLeft 保持）', s.scrollLeft === before.scrollLeft && s.scrollLeft > 50,
      before.scrollLeft + ' → ' + s.scrollLeft);
    ok('选中那枚在视野里、没被「更多」挡住', s.onLeft >= s.rowLeft - 1 && s.onRight <= s.moreLeft + 1,
      'chip ' + s.onLeft + '..' + s.onRight + ' / 更多 ' + s.moreLeft);

    /* ---- 「更多」展开 ---- */
    await ev(`document.querySelector('.stk-gchips .stk-more').click();true`);
    await sleep(300);
    s = await rowState();
    ok('点「更多」→ 整排展开', s.expanded);
    ok('展开后 12 组全在', s.chipCount === 12, String(s.chipCount));
    ok('展开后行尾是「收起」', s.moreTxt === '收起', s.moreTxt);
    ok('展开后换行变高（不是一条横向）', s.rowH > 44, s.rowH + 'px');
    ok('展开后没有横向溢出', s.scrollW <= s.clientW + 2, s.scrollW + '/' + s.clientW);
    const outside = await ev(`(function(){
      var p=document.querySelector('#stkPanel'), pr=p.getBoundingClientRect();
      var bad=0;
      p.querySelectorAll('.stk-gchips [data-g]').forEach(function(b){
        var r=b.getBoundingClientRect();
        if (r.left < pr.left - 1 || r.right > pr.right + 1) bad++;
      });
      return bad;
    })()`);
    ok('展开后每组都落在面板里', outside === 0, '越界 ' + outside);

    /* ---- 展开里选一组 → 自动收回，并把选中那枚带回眼前 ---- */
    await ev(`(function(){
      var chips=Array.from(document.querySelectorAll('.stk-gchips .pk-chip[data-g]'));
      chips[2].click(); return true;
    })()`);
    await sleep(300);
    s = await rowState();
    ok('展开里选组 → 自动收回单行', !s.expanded);
    ok('选中的组写进内容', s.onTxt.indexOf('组03') === 0 && s.firstPic === '组03-1', s.onTxt + ' / ' + s.firstPic);
    ok('选完选中那枚仍在视野里', s.onLeft >= s.rowLeft - 1 && s.onRight <= s.rowRight + 1,
      s.onLeft + '..' + s.onRight + ' in ' + s.rowLeft + '..' + s.rowRight);
    ok('收回后「更多」回来', s.moreTxt === '更多12', s.moreTxt);

    /* ---- 收起面板再打开：更多还在，选中组没丢 ---- */
    await ev(`document.querySelector('#stkPanel [data-act="stk-close"]').click();true`);
    await sleep(300);
    await openStk();
    s = await rowState();
    ok('收起再开：选中组还在', s.onTxt.indexOf('组03') === 0 && s.firstPic === '组03-1', s.onTxt + ' / ' + s.firstPic);
    ok('收起再开：「更多」也补回来了', s.moreTxt === '更多12', s.moreTxt);
    ok('收起再开：选中那枚在视野里', s.onLeft >= s.rowLeft - 1 && s.onRight <= s.moreLeft + 1,
      s.onLeft + '..' + s.onRight + ' / 更多 ' + s.moreLeft);

    /* ---- 切到别的类再切回来：原标题/分组 tag 要回到上次那一组与位置（2026-12-18 用户报） ---- */
    const clickCat = (nm) => ev(`(function(){
      var c=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf(${JSON.stringify(nm)})===0;});
      if(!c) return false; c.click(); return true;
    })()`);
    const clickChipByPrefix = (nm) => ev(`(function(){
      var b=Array.from(document.querySelectorAll('#stkPanel .stk-gchips .pk-chip[data-g]')).find(function(x){return x.textContent.indexOf(${JSON.stringify(nm)})===0;});
      if(!b) return false; b.click(); return true;
    })()`);
    await ev(`(function(){
      function mk(name, cat){
        var g = XZ.newGroup({ name: name, category: cat, scope: 'public' });
        XZ.addCards(g.id, [name+'-1', name+'-2']);
      }
      mk('颜A','颜文字'); mk('颜B','颜文字'); mk('eA','emoji'); mk('eB','emoji');
      XZ.touch(); return true;
    })()`);
    await sleep(250);
    await clickCat('表情包');
    await sleep(250);
    await ev(`(function(){var r=document.querySelector('.stk-gchips'); r.scrollLeft=r.scrollWidth; return r.scrollLeft;})()`);
    await sleep(150);
    ok('表情包点得到最右一组「组12」', await clickChipByPrefix('组12'));
    await sleep(300);
    let s12 = await rowState();
    ok('表情包选中组12、正文是组12', s12.onTxt.indexOf('组12') === 0 && s12.firstPic === '组12-1', s12.onTxt + ' / ' + s12.firstPic);
    ok('组12 那枚在视野里（那排滚在右边）', s12.onLeft >= s12.rowLeft - 1 && s12.onRight <= s12.moreLeft + 1 && s12.scrollLeft > 50, JSON.stringify(s12));
    const x12 = s12.scrollLeft;

    ok('切到颜文字页签', await clickCat('颜文字'));
    await sleep(300);
    ok('颜文字里点得到「颜B」', await clickChipByPrefix('颜B'));
    await sleep(300);
    ok('切到 emoji 页签', await clickCat('emoji'));
    await sleep(300);
    ok('emoji 里点得到「eB」', await clickChipByPrefix('eB'));
    await sleep(300);
    s = await rowState();
    ok('emoji 选中 eB', s.onTxt.indexOf('eB') === 0, s.onTxt);

    ok('切回颜文字页签', await clickCat('颜文字'));
    await sleep(300);
    s = await rowState();
    ok('切回颜文字还记得上次选的「颜B」', s.onTxt.indexOf('颜B') === 0 && s.firstTxt === '颜B-1', s.onTxt + ' / ' + s.firstTxt);

    ok('切回表情包页签', await clickCat('表情包'));
    await sleep(300);
    s = await rowState();
    ok('切回表情包还记得上次选的「组12」（旧版落回第一组）', s.onTxt.indexOf('组12') === 0 && s.firstPic === '组12-1', s.onTxt + ' / ' + s.firstPic);
    ok('切回表情包：组12 那排位置也接回上次的', Math.abs(s.scrollLeft - x12) <= 2 && s.onLeft >= s.rowLeft - 1 && s.onRight <= s.moreLeft + 1,
      'x ' + x12 + ' -> ' + s.scrollLeft + ' · chip ' + s.onLeft + '..' + s.onRight);
    /* 反向对照：换回「组03」后切类再切回，接的是新选的组03而不是旧的组12 */
    await clickChipByPrefix('组03');
    await sleep(250);
    await clickCat('emoji');
    await sleep(250);
    await clickCat('表情包');
    await sleep(250);
    s = await rowState();
    ok('反向：选过组03 再切类回来接组03', s.onTxt.indexOf('组03') === 0 && s.firstPic === '组03-1', s.onTxt + ' / ' + s.firstPic);

    /* ---- 320 宽：更窄时同样补钮、展开不出界 ---- */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    await ev(`(function(){var p=document.querySelector('#stkPanel');if(p.hidden)document.querySelector('.cx-sticker[data-act="sticker"]').click();return true;})()`);
    await sleep(300);
    s = await rowState();
    ok('320：仍然有「更多」', s.moreTxt === '更多12', s.moreTxt);
    await ev(`document.querySelector('.stk-gchips .stk-more').click();true`);
    await sleep(300);
    const outside320 = await ev(`(function(){
      var p=document.querySelector('#stkPanel'), pr=p.getBoundingClientRect();
      var bad=0;
      p.querySelectorAll('.stk-gchips [data-g]').forEach(function(b){
        var r=b.getBoundingClientRect();
        if (r.left < pr.left - 1 || r.right > pr.right + 1) bad++;
      });
      return bad;
    })()`);
    s = await rowState();
    ok('320：展开后每组不出界', outside320 === 0 && s.expanded, '越界 ' + outside320);
    ok('320：展开后没有横向溢出', s.scrollW <= s.clientW + 2, s.scrollW + '/' + s.clientW);

    /* ---- 离开聊天页再回来：选中的组要接上（stkMemo） ---- */
    await ev(`(function(){XZ.go('cards');return 1;})()`);
    await sleep(700);
    ok('离开聊天页后聊天视图已卸', await ev(`!document.querySelector('.view.cx')`));
    await ev(`(function(){XZ.go('chuanxun');return 1;})()`);
    await sleep(900);
    await openStk();
    s = await rowState();
    ok('去字卡库再回来：选中的组还接得上', s.onTxt.indexOf('组03') === 0 && s.firstPic === '组03-1', s.onTxt + ' / ' + s.firstPic);
    ok('去字卡库再回来：选中那枚仍在视野里', s.onLeft >= s.rowLeft - 1 && s.onRight <= s.moreLeft + 1,
      s.onLeft + '..' + s.onRight + ' / 更多 ' + s.moreLeft);

    /* ---- 反向对照：只有两组时不该出现「更多」 ---- */
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await ev(`(function(){
      XZ.groups().filter(function(g){return g.category==='表情包';}).slice(2).forEach(function(g){ XZ.delGroup(g.id); });
      XZ.touch(); return true;
    })()`);
    await sleep(250);
    await ev(`(function(){var p=document.querySelector('#stkPanel');if(p.hidden)document.querySelector('.cx-sticker[data-act="sticker"]').click();else document.querySelector('#stkPanel [data-act="stk-close"]').click();return true;})()`);
    await sleep(200);
    await openStk();
    s = await rowState();
    ok('反向：只剩两组 → 不摆「更多」', s.moreTxt === '' && s.chipCount === 2, JSON.stringify({ more: s.moreTxt, n: s.chipCount }));

    /* ---- 转屏/改宽：放不下才补、放得下要收（不重画也要跟手） ---- */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    s = await rowState();
    ok('430→320：这一档放不下了，当场补「更多 2」', s.moreTxt === '更多2' && s.scrollW > s.clientW,
      s.moreTxt + ' · ' + s.scrollW + '/' + s.clientW);
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    s = await rowState();
    ok('320→430：这一档放得下，「更多」当场收掉', s.moreTxt === '' && s.scrollW <= s.clientW + 2,
      JSON.stringify({ more: s.moreTxt, sw: s.scrollW, cw: s.clientW }));

    ok('全程零异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})();
