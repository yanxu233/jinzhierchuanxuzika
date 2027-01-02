/* ===========================================================
   _smoke_msg_edit_shortcuts.cjs — 编辑已发送消息 + 底栏快捷功能（2027-01-02）
   用户口径：
     ① 长按自己的聊天消息，无法编辑已发送的消息，缺少编辑功能；
     ② 底部输入栏这一行的功能要可以自由设置快捷功能，就是把加号里的功能放这里。
   这一支守：
     [1] 长按自己的文字消息 → 菜单多「编辑」；TA 的消息、无文字图片、有载荷卡不摆编辑。
     [2] 点「编辑」→ 编辑消息纸卡；保存后原地更新 m.text、m.edited 落账、气泡挂「已编辑」；
         取消/空文本/无改动各走各的路（不写、不关、不标已编辑）。
     [3] 图文并发（kind:'image' 带正文）的正文也能编辑，已编辑标记在 .pic-txt 里。
     [4] 底栏：+ 弹层七枚（pic / camera / cards / gift / takeout / rp / ask）都进排序表；
         把 camera / pic 移到第一行（输入栏）即成为快捷钮，弹层不再重复出那枚；
         第一行仍最多 4 枚（含「+」与语音），常驻第二行不重复画 pic/camera。
     [5] 老档迁移：旧顺序（无 pic/camera）加载后补回弹层最前，自定义顺序不丢。
   跑法：node tools/_smoke_msg_edit_shortcuts.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 9198;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-msgedit-short-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 420) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 420) : '')); }
}

function staticChecks() {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js', 'lang-en.js'), 'utf8');

  ok('S1 源码：编辑入口齐全（msgEditable / editMsg / 菜单项 / 已编辑标记 / msgKey）',
    /function msgEditable\(m\)/.test(src) &&
    /function editMsg\(m\)/.test(src) &&
    /if \(msgEditable\(m\)\) its\.push\(\{ act: 'edit', label: '编辑', icon: I\.edit \}\)/.test(src) &&
    /else if \(act === 'edit'\) editMsg\(m\)/.test(src) &&
    /function editedTag\(m\)/.test(src) &&
    /class="msg-edited"/.test(src) &&
    /m\.edited \? payloadSig\(m\.edited\) : ''/.test(src) &&
    /m\.edited = Date\.now\(\)/.test(src) &&
    /edit: '<svg /.test(src));

  ok('S2 源码：+ 弹层功能全进排序表（pic/camera 入列，弹层不再写死）',
    /var NAV_MOVABLE = \['image', 'sticker', 'mic', 'pic', 'camera', 'cards', 'gift', 'takeout', 'rp', 'ask'\]/.test(src) &&
    /nav: \['pic', 'camera', 'cards', 'gift', 'takeout', 'rp', 'ask'\]/.test(src) &&
    /\{ k: 'pic', n: '发图片', act: 'pic', icon: I\.pic \}/.test(src) &&
    /\{ k: 'camera', n: '拍一张', act: 'camera', icon: I\.cam \}/.test(src) &&
    !/data-act="pic" data-tip="发图片"/.test(src) &&
    !/data-act="camera" data-tip="拍一张"/.test(src) &&
    /bindNavAct\('camera', function/.test(src) &&
    /function cxNavKeepHTML\(o\)/.test(src) &&
    /cxNavKeepHTML\(navOrder\)/.test(src) &&
    /var legacy = !!\(o &&/.test(src));

  ok('S3 CSS：已编辑标与编辑纸卡样式（v576）',
    /\.msg-edited\{/.test(css) &&
    /\.medit\{/.test(css) &&
    /\.medit-in\{/.test(css) &&
    /\.medit-acts\{/.test(css) &&
    /v576 · 消息编辑 \+ 底栏快捷功能/.test(css));

  ok('S4 英译：编辑与快捷功能词条',
    /'编辑消息': 'Edit message'/.test(en) &&
    /'保存修改': 'Save changes'/.test(en) &&
    /'已编辑': 'Edited'/.test(en) &&
    /'拍一张': 'Take photo'/.test(en) &&
    /'编辑': 'Edit'/.test(en));
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  staticChecks();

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
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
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
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(500); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const longPress = async (sel, ms) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(ms || 650);
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(120);
      return true;
    };
    const menuActs = () => ev(`(function(){var m=document.querySelector('body > .msg-menu');if(!m)return null;return [].map.call(m.querySelectorAll('.mm-i'),function(b){return b.getAttribute('data-mm');});})()`);
    const closeMenu = async () => {
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:4,clientY:4,button:0,pointerId:9,isPrimary:true}))`);
      await sleep(80);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    console.log('\n=== 1. 长按自己的文字消息：菜单出现「编辑」 ===');
    const ids = await ev(`(function(){
      XZ.push('me', '量具-原句一', null);
      XZ.push('ta', '量具-TA 的话', null);
      XZ.push('me', '', { kind: 'image', imgKind: 'image', inline: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
      XZ.push('me', '量具-图配文', { kind: 'image', imgKind: 'image', inline: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });
      XZ.push('me', '量具-红包', { kind: 'rp', rp: { fen: 100, wish: '心意', status: 'received', ts: Date.now(), cover: 0 } });
      XZ.push('me', '量具-待删', null);
      XZ.touch();
      var a = XZ.chat().msgs;
      return { txt: a[a.length - 5].id, ta: a[a.length - 4].id, img: a[a.length - 3].id,
        imgTxt: a[a.length - 2].id, rp: a[a.length - 1].id, del: a[a.length - 6].id };
    })()`);
    await sleep(350);
    await ev(`(function(){var a=XZ.chat().msgs;return JSON.stringify(a.slice(-6).map(function(m){return m.kind||'text';}));})()`);
    // Fix ids mapping: recompute by text to avoid ordering surprises
    const mid = await ev(`(function(){
      var a=XZ.chat().msgs, out={};
      a.forEach(function(m){ if(m.text==='量具-原句一') out.txt=m.id; if(m.text==='量具-TA 的话') out.ta=m.id;
        if(m.kind==='image'&&!m.text) out.img=m.id; if(m.text==='量具-图配文') out.imgTxt=m.id;
        if(m.kind==='rp') out.rp=m.id; if(m.text==='量具-待删') out.del=m.id; });
      return out;
    })()`);
    await longPress(`.msg[data-mid="${mid.txt}"] .msg-bubble`, 650);
    let acts = await menuActs();
    ok('我的文字消息菜单含 edit，且紧跟复制（复制/编辑/引用/…/撤回）',
      Array.isArray(acts) && acts.indexOf('edit') >= 0 && acts[0] === 'copy' && acts[1] === 'edit', JSON.stringify(acts));
    ok('菜单里那枚写着「编辑」', await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm="edit"]');return !!b&&b.textContent.trim()==='编辑'&&!!b.querySelector('svg');})()`) === true);
    await closeMenu();
    await longPress(`.msg[data-mid="${mid.ta}"] .msg-bubble`, 650);
    acts = await menuActs();
    ok('反向：TA 的消息没有「编辑」', Array.isArray(acts) && acts.indexOf('edit') < 0, JSON.stringify(acts));
    await closeMenu();
    await longPress(`.msg[data-mid="${mid.img}"] .msg-bubble`, 650);
    acts = await menuActs();
    ok('反向：纯图消息没有「编辑」', Array.isArray(acts) && acts.indexOf('edit') < 0, JSON.stringify(acts));
    await closeMenu();
    await longPress(`.msg[data-mid="${mid.rp}"] .rp-card`, 650);
    acts = await menuActs();
    ok('反向：红包卡没有「编辑」', Array.isArray(acts) && acts.indexOf('edit') < 0, JSON.stringify(acts));
    await closeMenu();
    await longPress(`.msg[data-mid="${mid.imgTxt}"] .msg-bubble`, 650);
    acts = await menuActs();
    ok('图文并发（带正文的图）可以编辑', Array.isArray(acts) && acts.indexOf('edit') >= 0, JSON.stringify(acts));
    await closeMenu();

    console.log('\n=== 2. 编辑纸卡：保存 / 取消 / 空文本 ===');
    await longPress(`.msg[data-mid="${mid.txt}"] .msg-bubble`, 650);
    await ev(`document.querySelector('body > .msg-menu [data-mm="edit"]').click()`);
    for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('#meditIn')`)) break; await sleep(100); }
    await sleep(200);
    const sh = await ev(`(function(){
      var ta=document.querySelector('#meditIn');
      var hd=document.querySelector('.sheet-hd b');
      return { has:!!ta, val:ta?ta.value:'', title:hd?hd.textContent:'',
        save:(document.querySelector('#meditSave')||{}).textContent||'', cancel:(document.querySelector('#meditCancel')||{}).textContent||'' };
    })()`);
    ok('点编辑弹出「编辑消息」纸卡，框里是原文',
      sh.has && sh.val === '量具-原句一' && sh.title === '编辑消息' && /保存/.test(sh.save) && /取消/.test(sh.cancel), JSON.stringify(sh));
    await ev(`document.querySelector('#meditIn').value='量具-改过的句子'`);
    await ev(`document.querySelector('#meditSave').click()`);
    await sleep(400);
    const saved = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id===${JSON.stringify(mid.txt)}) m=x; });
      var row=document.querySelector('.msg[data-mid="${mid.txt}"]');
      return { text:m&&m.text, edited:!!(m&&m.edited), id:m&&m.id, kind:m&&(m.kind||''),
        sheet:!!document.querySelector('#meditIn'),
        domTx:row?row.textContent:'', tag:!!row&&!!row.querySelector('.msg-edited'),
        tagTx:(row&&row.querySelector('.msg-edited')||{}).textContent||'',
        store:(function(){try{return localStorage.getItem('xuzika-v1')||'';}catch(e){return '';}})() };
    })()`);
    ok('保存：m.text 原地更新、m.edited 落时间、id/kind 不变、纸卡关掉',
      saved.text === '量具-改过的句子' && saved.edited === true && saved.kind === '' && !saved.sheet,
      JSON.stringify(saved));
    ok('气泡当场重画成新正文，尾巴挂「已编辑」',
      saved.domTx.indexOf('量具-改过的句子') >= 0 && saved.domTx.indexOf('量具-原句一') < 0 &&
      saved.tag && saved.tagTx === '已编辑', JSON.stringify(saved));
    ok('改动已写进本机存档', saved.store.indexOf('量具-改过的句子') >= 0, saved.store.length);

    // 取消
    await longPress(`.msg[data-mid="${mid.txt}"] .msg-bubble`, 650);
    await ev(`document.querySelector('body > .msg-menu [data-mm="edit"]').click()`);
    for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('#meditIn')`)) break; await sleep(100); }
    await ev(`document.querySelector('#meditIn').value='量具-取消掉'`);
    await ev(`document.querySelector('#meditCancel').click()`);
    await sleep(300);
    const canceled = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id===${JSON.stringify(mid.txt)}) m=x; });
      return { text:m&&m.text, sheet:!!document.querySelector('#meditIn') };
    })()`);
    ok('反向：点取消不写、纸卡收起', canceled.text === '量具-改过的句子' && !canceled.sheet, JSON.stringify(canceled));

    // 空文本
    await longPress(`.msg[data-mid="${mid.txt}"] .msg-bubble`, 650);
    await ev(`document.querySelector('body > .msg-menu [data-mm="edit"]').click()`);
    for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('#meditIn')`)) break; await sleep(100); }
    await ev(`document.querySelector('#meditIn').value='   '`);
    await ev(`document.querySelector('#meditSave').click()`);
    await sleep(300);
    const emptyRes = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id===${JSON.stringify(mid.txt)}) m=x; });
      var t=[].slice.call(document.querySelectorAll('.toast')).some(function(x){return x.textContent.indexOf('消息不能空着')>=0;});
      return { text:m&&m.text, sheet:!!document.querySelector('#meditIn'), toast:t };
    })()`);
    ok('反向：空文本被拦下（toast 提示、纸卡仍开着、正文不动）',
      emptyRes.text === '量具-改过的句子' && emptyRes.sheet && emptyRes.toast === true, JSON.stringify(emptyRes));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    // 图文并发的正文
    await longPress(`.msg[data-mid="${mid.imgTxt}"] .msg-bubble`, 650);
    await ev(`document.querySelector('body > .msg-menu [data-mm="edit"]').click()`);
    for (let i = 0; i < 30; i++) { if (await ev(`!!document.querySelector('#meditIn')`)) break; await sleep(100); }
    await ev(`document.querySelector('#meditIn').value='量具-图配文改过'`);
    await ev(`document.querySelector('#meditSave').click()`);
    await sleep(350);
    const imgEdit = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id===${JSON.stringify(mid.imgTxt)}) m=x; });
      var row=document.querySelector('.msg[data-mid="${mid.imgTxt}"]');
      return { text:m&&m.text, kind:m&&m.kind, edited:!!(m&&m.edited),
        inPic:!!(row&&row.querySelector('.msg-bubble.pic.with-txt')),
        tag:!!(row&&row.querySelector('.msg-bubble.pic.with-txt .msg-edited')),
        txt:(row&&row.querySelector('.pic-txt')||{}).textContent||'' };
    })()`);
    ok('图文并发：正文改过、仍带图、标记落在 .pic-txt 里',
      imgEdit.text === '量具-图配文改过' && imgEdit.kind === 'image' && imgEdit.edited &&
      imgEdit.inPic && imgEdit.tag && imgEdit.txt.indexOf('量具-图配文改过') >= 0, JSON.stringify(imgEdit));

    console.log('\n=== 3. 底栏快捷功能：「+」弹层七枚全可搬到输入行 ===');
    const pop0 = await ev(`(function(){
      var p=document.querySelector('#cxNavPop');
      return {
        acts:[].map.call(p.querySelectorAll('[data-navkey]'),function(b){return b.getAttribute('data-navkey');}),
        hasCam:!!p.querySelector('[data-act="camera"]'), hasPic:!!p.querySelector('[data-act="pic"]'),
        row1:[].map.call(document.querySelectorAll('.composer-row [data-navkey]'),function(b){return b.getAttribute('data-navkey');})
      };
    })()`);
    ok('出厂：弹层七枚＝pic,camera,cards,gift,takeout,rp,ask，输入行只 image,sticker,mic',
      JSON.stringify(pop0.acts) === JSON.stringify(['pic', 'camera', 'cards', 'gift', 'takeout', 'rp', 'ask']) &&
      pop0.hasCam && pop0.hasPic &&
      JSON.stringify(pop0.row1) === JSON.stringify(['image', 'sticker', 'mic']), JSON.stringify(pop0));
    await ev(`XZ.go('barbtn')`);
    await sleep(900);
    const ed0 = await ev(`(function(){
      var r1=document.querySelectorAll('#nvoRow1 .nvo-item').length;
      var r2=document.querySelectorAll('#nvoRow2 .nvo-item').length;
      var ks=[].map.call(document.querySelectorAll('#nvoRow2 .nvo-item'),function(e){return e.getAttribute('data-k');});
      return { r1:r1, r2:r2, ks:ks,
        hasCam:!!document.querySelector('#nvoRow2 .nvo-item[data-k="camera"]'),
        hasPic:!!document.querySelector('#nvoRow2 .nvo-item[data-k="pic"]'),
        hint:(document.querySelector('#nvoPvNote')||{}).textContent||'' };
    })()`);
    ok('编辑页：第二行清单含 camera/pic（共 10 枚可拖钮）',
      ed0.r1 === 3 && ed0.r2 === 7 && ed0.hasCam && ed0.hasPic &&
      ed0.ks.join(',') === 'pic,camera,cards,gift,takeout,rp,ask' &&
      ed0.hint.indexOf('输入栏') >= 0, JSON.stringify(ed0));
    // 把拍一张移到第一行
    await ev(`document.querySelector('#nvoRow2 .nvo-item[data-k="camera"]').click()`);
    await sleep(200);
    await ev(`document.querySelector('#nvoActs [data-mv="row"]').click()`);
    await sleep(320);
    let ord = await ev(`XZ.cxNavOrder()`);
    ok('点「移到第一行」：camera 进 right（输入行满 4 枚）',
      ord.left.join(',') === 'image' && ord.right.join(',') === 'sticker,mic,camera' &&
      ord.nav.indexOf('camera') < 0, JSON.stringify(ord));
    // 第一行已满：再把 pic 移进来应被拦（按钮禁用）
    await ev(`document.querySelector('#nvoRow2 .nvo-item[data-k="pic"]').click()`);
    await sleep(200);
    const capState = await ev(`(function(){var b=document.querySelector('#nvoActs [data-mv="row"]');return {dis:b&&b.disabled,title:b&&b.title};})()`);
    ok('输入行满 4 枚时「移到第一行」禁用并写明原因', capState.dis === true && /最多/.test(capState.title || ''), JSON.stringify(capState));
    // 把语音挪去第二行腾位，再把 pic 移进来
    await ev(`document.querySelector('#nvoRow1 .nvo-item[data-k="mic"]').click()`); await sleep(180);
    await ev(`document.querySelector('#nvoActs [data-mv="row"]').click()`); await sleep(260);
    await ev(`document.querySelector('#nvoRow2 .nvo-item[data-k="pic"]').click()`); await sleep(180);
    await ev(`document.querySelector('#nvoActs [data-mv="row"]').click()`); await sleep(300);
    ord = await ev(`XZ.cxNavOrder()`);
    ok('腾位后 pic 也能进输入行；语音落到第二行',
      ord.right.join(',') === 'sticker,camera,pic' && ord.nav.indexOf('mic') >= 0 &&
      ord.nav.indexOf('pic') < 0, JSON.stringify(ord));
    await ev(`XZ.go('home')`);
    await sleep(900);
    const bar = await ev(`(function(){
      var r=document.querySelector('.composer-row'), p=document.querySelector('#cxNavPop');
      var keep=document.querySelector('.cx-nav:not(.cx-nav-pop)');
      return {
        rowActs:[].map.call(r.querySelectorAll('[data-navkey]'),function(b){return b.getAttribute('data-act');}),
        rowKeys:[].map.call(r.querySelectorAll('[data-navkey]'),function(b){return b.getAttribute('data-navkey');}),
        popActs:[].map.call(p.querySelectorAll('[data-navkey]'),function(b){return b.getAttribute('data-act');}),
        keepActs:[].map.call(keep.querySelectorAll('[data-navkey]'),function(b){return b.getAttribute('data-act');}),
        sendpad:!!r.querySelector('.cx-sendpad')
      };
    })()`);
    ok('回聊天页：输入行直接有 拍一张 / 发图片 两枚快捷钮（data-navkey 齐）',
      bar.rowKeys.join(',') === 'image,sticker,camera,pic' &&
      bar.rowActs.join(',') === 'image,sticker,camera,pic', JSON.stringify(bar));
    ok('搬走的 camera/pic 不再重复出现在「+」弹层与常驻行',
      bar.popActs.indexOf('camera') < 0 && bar.popActs.indexOf('pic') < 0 &&
      bar.keepActs.indexOf('camera') < 0 && bar.keepActs.indexOf('mic') < 0, JSON.stringify(bar));
    // 点输入行里的 camera：没有原生桥给提示（事件真的绑到新节点了）
    await ev(`document.querySelector('.composer-row [data-act="camera"]').click()`);
    await sleep(250);
    ok('输入行里的「拍一张」快捷钮已绑事件（web 下提示设备不支持）',
      await ev(`[].slice.call(document.querySelectorAll('.toast')).some(function(t){return /拍照发图/.test(t.textContent);})`) === true);
    // 常驻第二行时：留在第二行的 pic/camera 不重复画（这里已搬到输入行，改测默认态）
    await ev(`XZ.cxNavOrderSet(null)`);
    await sleep(150);
    await ev(`XZ.go('home')`);
    await sleep(700);
    // 刷新页让 DOM 重读默认顺序
    await nav();
    const keep0 = await ev(`(function(){
      var keep=document.querySelector('.cx-nav:not(.cx-nav-pop)');
      return [].map.call(keep.querySelectorAll('[data-navkey]'),function(b){return b.getAttribute('data-navkey');});
    })()`);
    ok('反向：默认态常驻第二行不重复画 pic/camera（仍五枚）',
      keep0.join(',') === 'cards,gift,takeout,rp,ask', keep0.join(','));

    console.log('\n=== 4. 老档迁移：旧顺序（无 pic/camera）补回弹层最前 ===');
    const legacy = await ev(`(function(){
      localStorage.setItem('xuzika-cx-nav-order', JSON.stringify({left:['image'],right:['sticker','mic'],nav:['gift','cards','takeout','rp','ask']}));
      var o = XZ.cxNavOrder();
      return o.nav.join(',');
    })()`);
    ok('旧顺序前面补回 pic,camera，自己的排序保留', legacy === 'pic,camera,gift,cards,takeout,rp,ask', legacy);

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n===== ' + pass + ' pass / ' + fail + ' fail =====');
  } catch (e) {
    fail++;
    console.log('  FAIL 探针异常：' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
