/* ===========================================================
   _smoke_lib_bulk_full.cjs — 「批量写进去」升整页 · 按行/按句 · 加完不关
                               ＋ APK 滚动条不画（2026-12-03）
   用户：
     ① 字卡库组详情「圈起来的地方 ui 有问题，显示不全」——右侧那条灰带是 WebView
        自己的滚动条（CSS 藏不掉），把底栏右端挤得像是被切掉；
     ② 「批量写入为什么不是全屏功能」——原来半屏抽屉，键盘一弹只剩两三行；
     ③ 后续三件：按句断句 / 字数口径统一（200）/ 加完不关。
   守：
     A. 源码：opts.full / .bulk-bd / CSS v294 纵向排布 / BULK_MAX=200 /
        bulkPieces 与「按行·按句」两枚 / 去重走 Set / 不再无条件抢焦点 /
        原生两只 WebView 都关掉滚动条；
     B. 320×727 运行期：整页铺满、框吃到抬头与操作行之间、长文在框里滚、
        打开不弹键盘、键盘收短后框跟着短、粘贴／加进去仍在 .app 底边之上；
     C. 反向对照：把 .bulk-bd 摘掉，框必须退回矮的（证明高度是这套排布给的）；
     G. 按句：一段四句带标点落库、口径记本机；
     H. 超长：不落库、留在框里、主按钮置灰；
     I. 重复：只加新的、层不关、框里只剩重复那句。
   ============================================================ */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8944;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bulkfull-' + Date.now());
const VW = 320, VH = 727;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
/* 源码断言先剥注释：批量段里正好写着旧样子（半屏／.field），不剥会假绿 */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== A. 源码 ===');
  const cardsSrc = stripComments(fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8'));
  const bulkStart = cardsSrc.indexOf('function openBulk(g, seed)');
  const bulkEnd = cardsSrc.indexOf('function openImport', bulkStart);
  const bulkSrc = bulkStart >= 0 ? cardsSrc.slice(bulkStart, bulkEnd > bulkStart ? bulkEnd : bulkStart + 4000) : '';
  ok('openBulk 里走整页层（opts.full）', /\}\s*,\s*\{\s*full:\s*true[^}]*\}\s*\)/.test(bulkSrc));
  ok('整页层带 quiet（不播 shfull 入场，打开不闪）', /\{\s*full:\s*true,\s*quiet:\s*true\s*\}/.test(bulkSrc));
  ok('批量层的正文挂 .bulk-bd', /classList\.add\('bulk-bd'\)/.test(bulkSrc));
  ok('框与抬头走新类名（bulk-paste / bulk-hd）', /class="input lib-paste bulk-paste"/.test(bulkSrc) && /class="bulk-hd"/.test(bulkSrc));
  ok('不再拿 .field 包这一框', !/class="field"><span>一行一句/.test(bulkSrc));
  /* 上限与拆分器定义在 openBulk 之前（同文件模块级），按整份源码找 */
  ok('每句上限＝添加行那档（200）', /var BULK_MAX = 200;/.test(cardsSrc));
  ok('有「按行／按句」两档与拆分器', /data-bk-split="line"/.test(bulkSrc) && /data-bk-split="sent"/.test(bulkSrc) && /function bulkPieces\(/.test(cardsSrc));
  ok('去重走 Set（不再 indexOf）', /new Set\(cur\.cards \|\| \[\]\)/.test(bulkSrc) && !/have\.indexOf\(/.test(bulkSrc));
  ok('不再无条件抢焦点（seed／草稿才聚焦）', /if \(seed \|\| ta\.value\) \{ try \{ ta\.focus\(\); \}/.test(bulkSrc) && !/;\s*try \{ ta\.focus\(\); \} catch \(e\) \{\}\s*\}\s*,\s*\{\s*full/.test(bulkSrc));

  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const v294 = cssSrc.slice(cssSrc.indexOf('v294'));
  ok('CSS v294 段在', v294.length > 0);
  ok('整页层正文改成纵向排布', /\.ov-full \.sheet-bd\.bulk-bd\{[^}]*display:flex[^}]*flex-direction:column/.test(v294));
  ok('框按 flex 吃满、不再手动 resize', /\.bulk-bd \.bulk-paste\{[^}]*flex:1 1 0[^}]*resize:none/.test(v294));
  ok('框不写死 max-height（高度交给 flex）', !/\.bulk-paste\{[^}]*max-height/.test(v294));

  const mainSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
  ok('主 WebView 关掉竖滚动条', /webView\.setVerticalScrollBarEnabled\(false\)/.test(mainSrc));
  ok('主 WebView 关掉横滚动条', /webView\.setHorizontalScrollBarEnabled\(false\)/.test(mainSrc));
  const floatSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
  ok('小窗 WebView 也关掉（竖＋横）',
    /webView\.setVerticalScrollBarEnabled\(false\)/.test(floatSrc) && /webView\.setHorizontalScrollBarEnabled\(false\)/.test(floatSrc));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:/.test(t.url || ''))
      || (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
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
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 100; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(300); break; }
      await sleep(150);
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true;})()`);
    await sleep(200);
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      gs.length = 0;
      gs.push({id:'g_bulkfull', name:'味道', category:'主字卡', scope:'public', contactId:'',
        cards:['辣的','苦的']});
      XZ.flush && XZ.flush();
      return true;
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(500);
    await ev(`(function(){var r=document.querySelector('.lib-row');if(r)r.click();return true;})()`);
    await sleep(450);
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(450);

    console.log('\n=== B. 整页（320×727，无键盘） ===');
    const m = await ev(`(function(){
      function rc(el){if(!el)return null;var r=el.getBoundingClientRect();
        return {t:Math.round(r.top),b:Math.round(r.bottom),h:Math.round(r.height),l:Math.round(r.left),r:Math.round(r.right)};}
      var app=document.querySelector('.app'), bd=document.querySelector('.sheet-bd');
      var ta=document.querySelector('#bkText'), okb=document.querySelector('#bkOk'), ps=document.querySelector('#bkPaste');
      var hint=document.querySelector('#bkCount');
      return {ovFull:!!document.querySelector('.ov.ov-full'), sheetFull:!!document.querySelector('.sheet-full'),
        bdCls:bd?bd.className:'', app:rc(app), sheet:rc(document.querySelector('.sheet')),
        ta:rc(ta), hint:rc(hint), ok:rc(okb), paste:rc(ps), focused:document.activeElement===ta,
        dsp:getComputedStyle(bd).display};
    })()`);
    ok('这一层是整页层（.ov-full / .sheet-full）', !!m && m.ovFull && m.sheetFull, JSON.stringify({a:m&&m.ovFull,b:m&&m.sheetFull}));
    const animM = await ev(`(function(){
      var ov=document.querySelector('.ov'), sh=ov&&ov.querySelector('.sheet');
      return {oq:!!(ov&&ov.classList.contains('ov-quiet')), oa:ov?getComputedStyle(ov).animationName:'', sa:sh?getComputedStyle(sh).animationName:''};
    })()`);
    ok('打开批量页不播入场动画（整页层 animation:none，不滑不闪）', !!animM && animM.oq === true && animM.oa === 'none' && animM.sa === 'none', JSON.stringify(animM));
    ok('正文挂上 .bulk-bd 且是纵向 flex', !!m && /\bbulk-bd\b/.test(m.bdCls) && m.dsp === 'flex', m && (m.bdCls + ' / ' + m.dsp));
    ok('整页铺满 .app（上下同高）', !!m && Math.abs(m.sheet.t - m.app.t) <= 2 && Math.abs(m.sheet.b - m.app.b) <= 2,
      m && (m.sheet.t + '~' + m.sheet.b + ' vs ' + m.app.t + '~' + m.app.b));
    ok('框吃到抬头与操作行之间（≥300px）', !!m && m.ta.h >= 300, m && String(m.ta.h));
    ok('操作行落在 .app 底边之上', !!m && m.ok.b <= m.app.b - 4 && m.paste.b <= m.app.b - 4,
      m && (m.ok.b + ' / ' + m.paste.b + ' / app ' + m.app.b));
    ok('提示行在框与操作行之间', !!m && m.hint.t >= m.ta.b && m.hint.b <= m.ok.t, JSON.stringify(m && [m.ta.b, m.hint.t, m.hint.b, m.ok.t]));
    ok('从「批量」进来不抢焦点（先看整页，不弹键盘）', !!m && m.focused === false);

    console.log('\n=== C. 长文在框里滚 ===');
    const long = await ev(`(function(){
      var ta=document.querySelector('#bkText');
      var a=[]; for(var i=1;i<=40;i++) a.push('第'+i+'句，用来把框撑长');
      ta.value=a.join('\\n'); ta.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await sleep(250);
    const m2 = await ev(`(function(){
      var ta=document.querySelector('#bkText'), okb=document.querySelector('#bkOk');
      var app=document.querySelector('.app').getBoundingClientRect();
      return {h:Math.round(ta.getBoundingClientRect().height), ch:ta.clientHeight, sh:ta.scrollHeight,
        okBottom:Math.round(okb.getBoundingClientRect().bottom), appBottom:Math.round(app.bottom),
        cnt:document.querySelector('#bkCount').textContent};
    })()`);
    ok('框自己滚（scrollHeight 远大于可视高）', !!m2 && m2.sh > m2.ch + 200, JSON.stringify(m2 && [m2.ch, m2.sh]));
    ok('长文不把操作行顶出去', !!m2 && m2.okBottom <= m2.appBottom - 4, m2 && (m2.okBottom + ' / ' + m2.appBottom));
    ok('计数行同步（能加 40 句）', !!m2 && /能加 40 句/.test(m2.cnt), m2 && m2.cnt);

    console.log('\n=== D. 反向对照（摘掉 .bulk-bd 就退回矮框） ===');
    const rev = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd'), ta=document.querySelector('#bkText');
      var before=Math.round(ta.getBoundingClientRect().height);
      bd.classList.remove('bulk-bd');
      var after=Math.round(ta.getBoundingClientRect().height);
      bd.classList.add('bulk-bd');
      var back=Math.round(ta.getBoundingClientRect().height);
      return {before:before, after:after, back:back};
    })()`);
    ok('没有这套排布时框是矮的（<200）', !!rev && rev.after < 200, JSON.stringify(rev));
    ok('装回去又长回整页（±4）', !!rev && Math.abs(rev.back - rev.before) <= 4, JSON.stringify(rev));

    console.log('\n=== E. 键盘收短：框跟着短，操作行仍在键盘上方 ===');
    await ev(`document.documentElement.style.setProperty('--xzk-kb','300px')`);
    await sleep(400);
    const m3 = await ev(`(function(){
      var ta=document.querySelector('#bkText'), okb=document.querySelector('#bkOk'), ps=document.querySelector('#bkPaste');
      var app=document.querySelector('.app').getBoundingClientRect();
      return {appH:Math.round(app.height), appBottom:Math.round(app.bottom),
        taH:Math.round(ta.getBoundingClientRect().height),
        okBottom:Math.round(okb.getBoundingClientRect().bottom),
        pasteBottom:Math.round(ps.getBoundingClientRect().bottom),
        okTop:Math.round(okb.getBoundingClientRect().top)};
    })()`);
    ok('.app 收短 300（727→427）', !!m3 && Math.abs(m3.appH - 427) <= 3, m3 && String(m3.appH));
    ok('框跟着短（约 535−300）', !!m3 && m3.taH >= 120 && m3.taH <= 260, m3 && String(m3.taH));
    ok('「粘贴／加进去」仍在键盘上方', !!m3 && m3.pasteBottom <= m3.appBottom - 4 && m3.okBottom <= m3.appBottom - 4,
      m3 && (m3.pasteBottom + '/' + m3.okBottom + ' vs ' + m3.appBottom));
    await ev(`document.documentElement.style.removeProperty('--xzk-kb')`);
    await sleep(250);

    console.log('\n=== F. 真加进去 ===');
    const added = await ev(`(function(){
      document.querySelector('#bkOk').click();
      return true;
    })()`);
    await sleep(400);
    const after = await ev(`(function(){
      var g=XZ.groupById('g_bulkfull');
      return {n:(g.cards||[]).length, has:(g.cards||[]).indexOf('第1句，用来把框撑长')>=0,
        sheet:!!document.querySelector('.ov .sheet')};
    })()`);
    ok('加进去之后层收起', !!after && after.sheet === false);
    ok('40 句都进了这一组（2+40）', !!after && after.n === 42 && after.has === true, JSON.stringify(after));

    console.log('\n=== G. 按句断句（贴一整段） ===');
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(400);
    const seg0 = await ev(`(function(){
      var b=document.querySelector('[data-bk-split="line"]'), s=document.querySelector('[data-bk-split="sent"]');
      return {line:!!b, sent:!!s, lineOn:b?b.classList.contains('on'):false,
        label:(document.querySelector('#bkModeLb')||{}).textContent};
    })()`);
    ok('抬头有「按行／按句」两枚，默认按行', !!seg0 && seg0.line && seg0.sent && seg0.lineOn === true, JSON.stringify(seg0));
    await ev(`(function(){
      document.querySelector('[data-bk-split="sent"]').click();
      var ta=document.querySelector('#bkText');
      ta.value='今天也在想你。外面下雨了！真的吗？！好。';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await sleep(250);
    const sentCnt = await ev(`(function(){
      var stored=null; try{stored=localStorage.getItem('xz-lib-bulk-split');}catch(e){}
      return {txt:document.querySelector('#bkCount').textContent,
        label:(document.querySelector('#bkModeLb')||{}).textContent, stored:stored};
    })()`);
    ok('按句档：一段拆成 4 句（「？！」不拆散）', /能加 4 句/.test(sentCnt.txt), JSON.stringify(sentCnt));
    ok('抬头换成「按句断句」、口径记本机', sentCnt.label === '按句断句' && sentCnt.stored === 'sent', JSON.stringify(sentCnt));
    await ev(`document.querySelector('#bkOk').click()`);
    await sleep(400);
    const sentCards = await ev(`(function(){
      var c=XZ.groupById('g_bulkfull').cards||[];
      return {a:c.indexOf('今天也在想你。')>=0, b:c.indexOf('外面下雨了！')>=0,
        c2:c.indexOf('真的吗？！')>=0, d:c.indexOf('好。')>=0,
        sheet:!!document.querySelector('.ov .sheet')};
    })()`);
    ok('四句带标点落库，层收起', !!sentCards && sentCards.a && sentCards.b && sentCards.c2 && sentCards.d && sentCards.sheet === false, JSON.stringify(sentCards));

    console.log('\n=== H. 超长句：不落库、留在框里 ===');
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(350);
    await ev(`(function(){var b=document.querySelector('[data-bk-split="line"]');if(b&&!b.classList.contains('on'))b.click();return true;})()`);
    await ev(`(function(){
      window.__long=''; for(var i=0;i<250;i++) window.__long+='长';
      var ta=document.querySelector('#bkText');
      ta.value='超长测试正常句\\n'+window.__long;
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await sleep(250);
    const hCnt = await ev(`document.querySelector('#bkCount').textContent`);
    ok('超长行当场标出来（能加的照旧报）', /能加 1 句/.test(hCnt) && /超过 200 字/.test(hCnt), hCnt);
    await ev(`document.querySelector('#bkOk').click()`);
    await sleep(400);
    const hAfter = await ev(`(function(){
      var g=XZ.groupById('g_bulkfull'), ta=document.querySelector('#bkText');
      return {sheet:!!document.querySelector('.ov .sheet'),
        len:ta?ta.value.length:-1, same:ta?ta.value===window.__long:false,
        hasNormal:(g.cards||[]).indexOf('超长测试正常句')>=0,
        hasLong:(g.cards||[]).indexOf(window.__long)>=0,
        disabled:(document.querySelector('#bkOk')||{}).disabled,
        cnt:(document.querySelector('#bkCount')||{}).textContent};
    })()`);
    ok('正常的进了、超长的没进', !!hAfter && hAfter.hasNormal === true && hAfter.hasLong === false, JSON.stringify(hAfter && [hAfter.hasNormal, hAfter.hasLong]));
    ok('加完不关：只剩超长那句留在框里', !!hAfter && hAfter.sheet === true && hAfter.same === true && hAfter.len === 250, JSON.stringify(hAfter && [hAfter.sheet, hAfter.len]));
    ok('没有可加的了：主按钮置灰', !!hAfter && hAfter.disabled === true, hAfter && hAfter.cnt);

    console.log('\n=== I. 重复句：只加新的、剩下的留框里 ===');
    await ev(`(function(){
      var ta=document.querySelector('#bkText');
      ta.value='辣的\\n再新的一句';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    })()`);
    await sleep(250);
    const iCnt = await ev(`document.querySelector('#bkCount').textContent`);
    ok('重复与能加的分开报', /能加 1 句/.test(iCnt) && /1 句这一组里已经有了/.test(iCnt), iCnt);
    await ev(`document.querySelector('#bkOk').click()`);
    await sleep(400);
    const iAfter = await ev(`(function(){
      var ta=document.querySelector('#bkText'), g=XZ.groupById('g_bulkfull');
      return {sheet:!!document.querySelector('.ov .sheet'), value:ta?ta.value:'',
        hasNew:(g.cards||[]).indexOf('再新的一句')>=0,
        btn:(document.querySelector('#bkOk')||{}).disabled,
        cnt:(document.querySelector('#bkCount')||{}).textContent};
    })()`);
    ok('层还开着，框里只剩重复那句', !!iAfter && iAfter.sheet === true && iAfter.value === '辣的' && iAfter.hasNew === true, JSON.stringify(iAfter));
    ok('重复到没有新句：主按钮置灰', !!iAfter && iAfter.btn === true, iAfter && iAfter.cnt);
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    ok('全程零异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n' + pass + '/' + fail + '  ' + (fail ? 'FAIL' : 'OK'));
  process.exitCode = fail ? 1 : 0;
})();
