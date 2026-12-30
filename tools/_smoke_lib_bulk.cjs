/* ===========================================================
   _smoke_lib_bulk.cjs — 字卡库组内工具条与「批量写进去」（2026-12-01）
   用户：「字卡库圈起来的UI很突兀，与其他功能UI不符，而且无法批量导入字卡，一行一个字卡」。
   守三件事：
     ① 三枚工具钮不再带浏览器默认的 2px outset 黑边（改站内 chip 胶囊）；
     ② 添加行有「批量」入口，一行一句，面板里实时报能加几句；
     ③ 往单行框里贴两行以上会摊到批量面板（单行粘贴照旧留在框里）。
   另带一条：多选态照旧能开（data-lg-act 委托没被改坏）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8798;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libbulk-' + Date.now());
const VW = 430, VH = 920;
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
    /* 开屏与公告卡都收掉（量具跑在冷启动上） */
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return true;})()`);
    await sleep(200);
    /* 灌一组颜文字 */
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      gs.length = 0;
      gs.push({id:'g_bulk_probe', name:'未分组', category:'颜文字', scope:'public', contactId:'',
        cards:['(｡•́︿•̀｡)','(๑•̀ㅂ•́)و✧','( ˘•ω•˘ )']});
      XZ.flush && XZ.flush();
      return true;
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(500);
    await ev(`(function(){
      var cats=[].slice.call(document.querySelectorAll('.lib-cats button'));
      var c=cats.find(function(b){return (b.textContent||'').indexOf('颜文字')>=0;});
      if(c)c.click(); return !!c;
    })()`);
    await sleep(300);
    await ev(`(function(){var r=document.querySelector('.lib-row');if(r)r.click();return true;})()`);
    await sleep(400);

    console.log('\n=== 1. 工具钮的皮 ===');
    const skin = await ev(`(function(){
      var b=document.querySelector('.lib-lgacts button'); if(!b) return null;
      var s=getComputedStyle(b);
      return {bt:s.borderTopStyle, bw:parseFloat(s.borderTopWidth), r:s.borderTopRightRadius,
              sh:s.boxShadow, h:Math.round(b.getBoundingClientRect().height)};
    })()`);
    ok('工具钮是素白无边框圆角片（不是浏览器默认黑边、也不再叠双环）',
       !!skin && skin.bw <= 1 && !/solid/.test(skin.bt || ''), JSON.stringify(skin));
    ok('工具钮是圆角片（10px）', !!skin && parseFloat(skin.r) >= 9, skin && skin.r);
    ok('没有第二道 inset 环（border 与 shadow 只留一道）',
       !!skin && (skin.sh === 'none' || skin.sh.indexOf('inset') < 0), skin && skin.sh);
    ok('热区仍有 30px 高', !!skin && skin.h >= 28, skin && String(skin.h));

    console.log('\n=== 2. 添加行的「批量」 ===');
    const addRow = await ev(`(function(){
      var a=document.querySelector('.lib-add');
      var b=document.querySelector('#lgBulk');
      var i=document.querySelector('#lgAdd');
      if(!a||!b||!i) return null;
      var si=getComputedStyle(i);
      return {label:b.textContent, ih:Math.round(i.getBoundingClientRect().height),
              ir:si.borderTopRightRadius, rowH:Math.round(a.getBoundingClientRect().height)};
    })()`);
    ok('添加行有「批量」钮', !!addRow && addRow.label === '批量', JSON.stringify(addRow));
    ok('输入框走圆角内凹框（14px）', !!addRow && Math.abs(parseFloat(addRow.ir) - 14) <= 1, addRow && addRow.ir);

    console.log('\n=== 3. 批量面板：一行一句 ===');
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(350);
    const sheet = await ev(`(function(){
      var b=document.querySelector('.sheet-hd b');
      var ta=document.querySelector('#bkText');
      var cnt=document.querySelector('#bkCount');
      return {title:b?b.textContent:'', ta:!!ta, hint:cnt?cnt.textContent:'', focus:document.activeElement===ta};
    })()`);
    ok('点「批量」开面板「批量写进去」', !!sheet && sheet.title === '批量写进去', JSON.stringify(sheet));
    ok('面板里有 textarea 与实时计数行', !!sheet && sheet.ta && !!sheet.hint, sheet && sheet.hint);
    ok('空着时是一句用法说明', !!sheet && /一行写一句/.test(sheet.hint), sheet && sheet.hint);

    await ev(`(function(){
      var ta=document.querySelector('#bkText');
      ta.value='新句一\\n新句二\\n新句三';
      ta.dispatchEvent(new Event('input', {bubbles:true}));
      return ta.value;
    })()`);
    await sleep(150);
    const cnt3 = await ev(`document.querySelector('#bkCount').textContent`);
    ok('三行报「能加 3 句」', /能加 3 句/.test(cnt3), cnt3);

    await ev(`document.querySelector('#bkOk').click()`);
    await sleep(350);
    const added = await ev(`(function(){
      var g=XZ.groupById('g_bulk_probe');
      return {n:(g.cards||[]).length, has:['新句一','新句二','新句三'].every(function(x){return g.cards.indexOf(x)>=0;})};
    })()`);
    ok('三句都进去了（一行一张）', !!added && added.n === 6 && added.has === true, JSON.stringify(added));

    console.log('\n=== 4. 重复的当场报出来 ===');
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(300);
    await ev(`(function(){
      var ta=document.querySelector('#bkText');
      ta.value='新句一\\n新句四';
      ta.dispatchEvent(new Event('input', {bubbles:true}));
      return true;
    })()`);
    await sleep(150);
    const cntDup = await ev(`document.querySelector('#bkCount').textContent`);
    ok('能加 1 句、1 句已经有了', /能加 1 句/.test(cntDup) && /1 句这一组里已经有了/.test(cntDup), cntDup);
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    console.log('\n=== 5. 往单行框里贴一整段 ===');
    const pasted = await ev(`(function(){
      var inp=document.querySelector('#lgAdd');
      var dt=new DataTransfer(); dt.setData('text','贴来甲\\n贴来乙\\n贴来丙');
      var e2=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});
      var notCanceled=inp.dispatchEvent(e2);
      return notCanceled;
    })()`);
    await sleep(300);
    const pasteSheet = await ev(`(function(){
      var b=document.querySelector('.sheet-hd b');
      var ta=document.querySelector('#bkText');
      return {title:b?b.textContent:'', value:ta?ta.value:'', hint:(document.querySelector('#bkCount')||{}).textContent||''};
    })()`);
    ok('贴两行以上：默认行为被拦下（换行没被压成空格）', pasted === false, String(pasted));
    ok('直接摊到「批量写进去」', pasteSheet.title === '批量写进去', pasteSheet.title);
    ok('贴进来的原文都在', /贴来甲/.test(pasteSheet.value) && /贴来丙/.test(pasteSheet.value), pasteSheet.value);
    ok('计数行同步', /能加 3 句/.test(pasteSheet.hint), pasteSheet.hint);
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    console.log('\n=== 6. 单行粘贴仍留在输入框（反向） ===');
    const one = await ev(`(function(){
      var inp=document.querySelector('#lgAdd');
      var dt=new DataTransfer(); dt.setData('text','就一句');
      var e2=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});
      var notCanceled=inp.dispatchEvent(e2);
      return {notCanceled:notCanceled, sheet:!!document.querySelector('.sheet')};
    })()`);
    ok('单行粘贴不弹批量面板', !!one && one.notCanceled === true && one.sheet === false, JSON.stringify(one));

    console.log('\n=== 7. 多选委托没被改坏 ===');
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(250);
    const multi = await ev(`(function(){
      var btns=[].slice.call(document.querySelectorAll('.lib-batchdock button')).map(function(b){return b.textContent.trim();});
      var done=document.querySelector('.lib-batchdone');
      return {texts:btns, done:done?done.textContent.trim():'', sel:!!document.querySelector('.lib-cards.selecting')};
    })()`);
    ok('多选态：顶部「完成」＋底坞「全选／停用／恢复／移出／复制／删除」',
       multi.done === '完成' && multi.sel && ['全选','停用','恢复','删除','移出','复制'].every(function(k){return multi.texts.indexOf(k)>=0;}),
       JSON.stringify(multi.texts));
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(200);

    console.log('\n=== 8. 空组：添加行也落在视口底 ===');
    await ev(`(function(){var b=document.querySelector('#lgBack');if(b)b.click();return true;})()`);
    await sleep(300);
    await ev(`(function(){
      var g=XZ.newGroup({name:'空组探针', category:'颜文字', scope:'public'});
      return g && g.id;
    })()`);
    await sleep(300);
    await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('#libBody .lib-row'));
      var r=rows.find(function(x){return (x.textContent||'').indexOf('空组探针')>=0;});
      if(r)r.click(); return !!r;
    })()`);
    await sleep(400);
    const emptyBar = await ev(`(function(){
      var a=document.querySelector('.lib-add');
      var vb=document.querySelector('#libBody');
      var crumb=document.querySelector('.lib-crumb');
      if(!a||!vb) return null;
      var ar=a.getBoundingClientRect(), vr=vb.getBoundingClientRect();
      return {display:getComputedStyle(vb).display, gap:Math.round(vr.bottom-ar.bottom),
              barBottom:Math.round(ar.bottom), vbBottom:Math.round(vr.bottom),
              crumbLeft:crumb?Math.round(crumb.getBoundingClientRect().left-vr.left):null};
    })()`);
    ok('组详情滚动器是列向 flex（短内容也能把添加行推到底）',
       !!emptyBar && emptyBar.display === 'flex', JSON.stringify(emptyBar));
    ok('空组里添加行落在视口底（不再浮在半页中间）',
       !!emptyBar && emptyBar.gap <= 40 && emptyBar.barBottom > emptyBar.vbBottom - 80, JSON.stringify(emptyBar));
    ok('crumb 仍旧靠左（flex 没把按钮拉到整宽居中）',
       !!emptyBar && emptyBar.crumbLeft != null && emptyBar.crumbLeft <= 24, emptyBar && String(emptyBar.crumbLeft));

    console.log('\n=== 9. 连续添加：一句接一句不丢焦点 ===');
    await ev(`(function(){var b=document.querySelector('#lgBack');if(b)b.click();return true;})()`);
    await sleep(300);
    await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('#libBody .lib-row'));
      var r=rows.find(function(x){return (x.dataset.g||'')==='g_bulk_probe';}) ||
            rows.find(function(x){return (x.textContent||'').indexOf('未分组')>=0;});
      if(r)r.click(); return !!r;
    })()`);
    await sleep(400);
    const cont = await ev(`(function(){
      var inp=document.querySelector('#lgAdd');
      inp.value='连续甲';
      inp.dispatchEvent(new Event('input',{bubbles:true}));
      inp.focus();
      inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      var after1=document.activeElement;
      var inp2=document.querySelector('#lgAdd');
      var r1={focus:after1&&after1.id, value:inp2?inp2.value:'(gone)',
              added:XZ.groupById('g_bulk_probe').cards.indexOf('连续甲')>=0};
      if(inp2){ inp2.value='连续乙'; inp2.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})); }
      var after2=document.activeElement;
      var inp3=document.querySelector('#lgAdd');
      return {r1:r1, focus2:after2&&after2.id, value2:inp3?inp3.value:'(gone)',
              added2:XZ.groupById('g_bulk_probe').cards.indexOf('连续乙')>=0,
              n:XZ.groupById('g_bulk_probe').cards.length};
    })()`);
    ok('回车加完一句，焦点回到新的输入框', !!cont && cont.r1.focus === 'lgAdd', JSON.stringify(cont));
    ok('加完就清空，接着能打下一句', !!cont && cont.r1.value === '' && cont.r1.added === true &&
       cont.added2 === true && cont.value2 === '' && cont.focus2 === 'lgAdd', JSON.stringify(cont));

    console.log('\n=== 10. 重复句留在框里（不吞字） ===');
    const dupKeep = await ev(`(function(){
      var inp=document.querySelector('#lgAdd');
      inp.value='连续甲';
      inp.focus();
      inp.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      var nin=document.querySelector('#lgAdd');
      return {value:nin?nin.value:'(gone)', focus:document.activeElement===nin,
              sel:[nin?nin.selectionStart:-1, nin?nin.selectionEnd:-1],
              n:XZ.groupById('g_bulk_probe').cards.length};
    })()`);
    ok('重复句不被清空、整句选中好改', !!dupKeep && dupKeep.value === '连续甲' &&
       dupKeep.focus === true && dupKeep.sel[0] === 0 && dupKeep.sel[1] === 3, JSON.stringify(dupKeep));

    console.log('\n=== 11. 卡片面板：复制 / 移到别组 ===');
    await ev(`(function(){
      window.__copied='';
      try {
        Object.defineProperty(navigator,'clipboard',{configurable:true,
          value:{writeText:function(t){window.__copied=t;return Promise.resolve();}}});
      } catch(e){}
      var c=document.querySelector('#libBody .lib-card'); if(c)c.click();
      return true;
    })()`);
    await sleep(300);
    const cardActs = await ev(`(function(){
      var btns=[].slice.call(document.querySelectorAll('.sheet-bd button')).map(function(b){return b.textContent;});
      var txt=(document.querySelector('#edText')||{}).value||'';
      return {btns:btns, txt:txt};
    })()`);
    ok('卡片面板多了「复制」与「移出」',
       cardActs.btns.indexOf('复制') >= 0 && cardActs.btns.indexOf('移出') >= 0, JSON.stringify(cardActs.btns));
    await ev(`document.querySelector('#edCopy').click()`);
    await sleep(250);
    const copied = await ev(`(function(){
      var ts=document.querySelectorAll('.toast');
      return {text:window.__copied, sheet:!!document.querySelector('.sheet'),
              toast:ts.length?ts[ts.length-1].textContent:''};
    })()`);
    ok('复制把这一句抄进剪贴板', copied.text === cardActs.txt && copied.text !== '', JSON.stringify(copied));
    ok('复制完收起面板并说一声', copied.sheet === false && /已复制/.test(copied.toast), JSON.stringify(copied));

    await ev(`(function(){var c=document.querySelector('#libBody .lib-card');if(c)c.click();return true;})()`);
    await sleep(300);
    await ev(`(function(){
      var t=document.querySelector('#edText');
      t.value='改过的句子';
      t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true,cancelable:true}));
      return true;
    })()`);
    await sleep(300);
    const saved = await ev(`({sheet:!!document.querySelector('.sheet'),
      has:XZ.groupById('g_bulk_probe').cards.indexOf('改过的句子')>=0})`);
    ok('改一句：Ctrl/⌘ + Enter 存下', saved.sheet === false && saved.has === true, JSON.stringify(saved));

    const beforeMove = await ev(`(function(){
      var g=XZ.groupById('g_bulk_probe'); return {n:g.cards.length, first:g.cards[0]};
    })()`);
    await ev(`(function(){var c=document.querySelector('#libBody .lib-card');if(c)c.click();return true;})()`);
    await sleep(300);
    await ev(`document.querySelector('#edMove').click()`);
    await sleep(350);
    const moveSheet = await ev(`(function(){
      var b=document.querySelector('.sheet-hd b');
      var btns=[].slice.call(document.querySelectorAll('[data-mv]'));
      return {title:b?b.textContent:'', targets:btns.map(function(x){return x.dataset.mv;})};
    })()`);
    ok('「移出」打开「移到哪一组」', moveSheet.title === '移到哪一组' && moveSheet.targets.length >= 1, JSON.stringify(moveSheet));
    await ev(`(function(){var b=document.querySelector('[data-mv]');if(b)b.click();return true;})()`);
    await sleep(400);
    const targetGid = moveSheet.targets[0];
    const moved = await ev(`(function(){
      var src=XZ.groupById('g_bulk_probe');
      var other=XZ.groupById(${JSON.stringify(targetGid)});
      return {srcN:src.cards.length, still:src.cards.indexOf(${JSON.stringify(beforeMove.first)})>=0,
              otherN:other?other.cards.length:-1,
              inOther:other?other.cards.indexOf(${JSON.stringify(beforeMove.first)})>=0:false};
    })()`);
    console.log('  move: ' + JSON.stringify(moved) + ' before=' + JSON.stringify(beforeMove));
    ok('单句移出后源组少一张、目标组多一张', moved.srcN === beforeMove.n - 1 && moved.inOther === true, JSON.stringify(moved));

    console.log('\n=== 12. 批量面板：Ctrl/⌘ + Enter ===');
    await ev(`document.querySelector('#lgBulk').click()`);
    await sleep(300);
    await ev(`(function(){
      var ta=document.querySelector('#bkText');
      ta.value='快捷键甲\\n快捷键乙';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      ta.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true,cancelable:true}));
      return true;
    })()`);
    await sleep(400);
    const kb = await ev(`(function(){
      var g=XZ.groupById('g_bulk_probe');
      return {sheet:!!document.querySelector('.sheet'), has:g.cards.indexOf('快捷键甲')>=0 && g.cards.indexOf('快捷键乙')>=0};
    })()`);
    ok('Ctrl+Enter 直接收下这两行', kb.sheet === false && kb.has === true, JSON.stringify(kb));

    console.log('\n=== 13. 图片组：一次挑多张 ===');
    await ev(`(function(){var b=document.querySelector('#lgBack');if(b)b.click();return true;})()`);
    await sleep(300);
    await ev(`(function(){
      var cats=[].slice.call(document.querySelectorAll('.lib-cats button'));
      var c=cats.find(function(b){return (b.textContent||'').indexOf('表情包')>=0;});
      if(c)c.click(); return !!c;
    })()`);
    await sleep(300);
    const imgGid = await ev(`(function(){
      var g=XZ.newGroup({name:'表情批探针', category:'表情包', scope:'public'});
      window.__imgGid=g.id;
      XZ.media.pickImages=function(cb){cb([{key:'p1'},{key:'p2'},{key:'p3'}]);};
      return g.id;
    })()`);
    await sleep(350);
    await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('#libBody .lib-row'));
      var r=rows.find(function(x){return (x.textContent||'').indexOf('表情批探针')>=0;});
      if(r)r.click(); return !!r;
    })()`);
    await sleep(400);
    const pickLabel = await ev(`(document.querySelector('#lgPick')||{}).textContent||''`);
    ok('图片组按钮写明可多选', /可多选/.test(pickLabel), pickLabel);
    await ev(`document.querySelector('#lgPick').click()`);
    await sleep(500);
    const imgRes = await ev(`(function(){
      var g=XZ.groupById(window.__imgGid);
      return {n:g.cards.length, refs:g.cards.slice()};
    })()`);
    ok('多选三张一次全落库', imgRes.n === 3 && imgRes.refs.every(function(x){return String(x).indexOf('idb:')===0;}), JSON.stringify(imgRes));

    console.log('\n=== 14. 零异常 ===');
    ok('运行期没有未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('BOOT FAIL: ' + (e && e.stack || e));
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n==== ' + pass + ' ok, ' + fail + ' FAIL ====');
  process.exit(fail ? 1 : 0);
})();
