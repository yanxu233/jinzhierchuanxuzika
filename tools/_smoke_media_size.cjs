/* ===========================================================
   _smoke_media_size.cjs — 聊天里图片 / 表情包的大小（照言字卡两档）
   跑法：node tools/_smoke_media_size.cjs（需 8766 端口在跑）

   量七件事：
   1. 直接推两条消息——imgKind:'sticker'（表情包）/ 'image'（相册）
      实际渲染 110×110（方框 contain）/ 220×132（1000×600 原图按比例、不压成正方形）。
   2. object-fit：表情包 contain（不裁）、图片 contain 按原图比例。
   3. 我 / TA 两侧同档（谁发的都同一把尺）。
   4. 老存档没 imgKind 的按大档算，不会把历史图突然缩小。
   5. 面板两组（表情包 / 图片）点出来带的 imgKind 不同——
      发送端分流没接上，光靠 CSS 分不出两档。
   6. 反向对照：把 CSS 改回 220×220 方框，量具必须抓到；恢复后按比例。
   7. 竖长图限高 320 仍保持原比例；聊天里点图弹全屏灯箱看整张图，点背景收起。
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
const PROFILE = path.join(os.tmpdir(), 'xz-media-size-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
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
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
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
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    /* 一张声明了真实尺寸的 SVG 图（1000×600）：inline 直接进 src，不用等本机库取字节。
       表情包仍定死 110 方框；图片档按原图 5:3 出框（220×132），不压成方框。 */
    const GIF = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect width="1000" height="600" fill="#c9d6e5"/></svg>');

    /* 量当前聊天列表里的图：按「谁发的 + 出现顺序」定位。
       本轮清档后只有四条图，顺序固定＝stk_me / pic_me / old_me / pic_ta；
       面板点击后追加的图都在末尾，不扰动前四条。
       （不给 img 加 data-slot 之类的量具专用属性——产品 DOM 不做量具的传声筒。） */
    const shapes = () => ev(`(function(){
      var out = { me:[], ta:[] };
      document.querySelectorAll('#chatList .msg').forEach(function(msg){
        var img = msg.querySelector('.msg-bubble.pic img');
        if (!img) return;
        var bub = img.parentNode;
        var r = img.getBoundingClientRect();
        var who = msg.classList.contains('msg-out') ? 'me' : 'ta';
        out[who].push({
          w: Math.round(r.width), h: Math.round(r.height),
          photo: bub.classList.contains('photo'),
          fit: getComputedStyle(img).objectFit,
          alt: img.getAttribute('alt')
        });
      });
      return out;
    })()`);
    const pick = (o, who, i) => o && o[who] && o[who][i];

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 造消息：data-slot 只给量具认，不参与产品逻辑。
       inline 的图在 bodyOf 里直接写 src，hydrateMedia 不会再取本机库。 */
    await ev(`(function(){
      var G = ${JSON.stringify(GIF)};
      function put(who, kind, slot){
        var extra = { kind:'image', media:'', inline:G, 'data-slot':slot };
        if (kind) extra.imgKind = kind;
        XZ.push(who, '', extra);
      }
      put('me',   'sticker', 'stk');
      put('me',   'image',   'pic');
      put('me',   '',        'old');
      put('ta',   'image',   'pic');
      XZ.touch();
    })()`);
    await sleep(250);

    console.log('\n[1] 两档固定尺寸 + object-fit + 两侧同档');
    let s = await shapes();
    const stkMe = pick(s, 'me', 0), picMe = pick(s, 'me', 1), oldMe = pick(s, 'me', 2), picTa = pick(s, 'ta', 0);
    ok('一共量到四条图', s.me.length === 3 && s.ta.length === 1, JSON.stringify({ me: s.me.length, ta: s.ta.length }));
    ok('表情包渲染 110×110', stkMe && stkMe.w === 110 && stkMe.h === 110, JSON.stringify(stkMe));
    ok('图片按原图比例出框（1000×600 → 220×132，不压成正方形）',
      picMe && picMe.w === 220 && Math.abs(picMe.h - 132) <= 1, JSON.stringify(picMe));
    ok('表情包不挂 photo 类', stkMe && stkMe.photo === false);
    ok('图片挂 photo 类', picMe && picMe.photo === true);
    ok('表情包 contain 不裁', stkMe && stkMe.fit === 'contain', stkMe && stkMe.fit);
    ok('图片 contain 不裁画面', picMe && picMe.fit === 'contain', picMe && picMe.fit);
    ok('两档仍分得出（图片宽 220 / 表情包宽 110）',
      stkMe && picMe && picMe.w === 220 && stkMe.w === 110);
    ok('TA 那侧同口径（220×132、photo）',
      picTa && picTa.w === 220 && Math.abs(picTa.h - 132) <= 1 && picTa.photo === true, JSON.stringify(picTa));
    ok('老存档没 imgKind 走大档（220×132）',
      oldMe && oldMe.w === 220 && Math.abs(oldMe.h - 132) <= 1 && oldMe.photo === true, JSON.stringify(oldMe));

    console.log('\n[2] 面板两组点出来分流（发送端）');
    const panel = await ev(`(function(){
      var G = ${JSON.stringify(GIF)};
      var gs = XZ.groups();
      ['表情包','图片'].forEach(function(cat, i){
        var g = XZ.newGroup({ name:'量具-'+cat, category:cat, scope:'public' });
        XZ.addCards(g.id, [G + '#slot' + i]);
      });
      var panel = document.querySelector('#stkPanel');
      return { groups: XZ.stickerGroups().filter(function(g){ return g.n.indexOf('量具-') === 0; })
        .map(function(g){ return { cat:g.cat, kind:g.kind, card:g.list[0] }; }) };
    })()`);
    ok('面板认出表情包 / 图片两组', panel.groups.length === 2, JSON.stringify(panel.groups.map(g => g.cat)));
    ok('两组都按 pic 取图', panel.groups.every(g => g.kind === 'pic'));

    /* 走真实点击：切到该组类目，点第一张，看落库的 imgKind。
       面板打开时 pickStickerTab 会自己选第一类，这里直接派发 data-cat 点击切页签。 */
    async function clickSend(cat) {
      return await ev(`(function(){
        var tab = document.querySelector('#stkPanel [data-cat=${JSON.stringify(cat)}]');
        if (tab) tab.click();
        var btn = [].slice.call(document.querySelectorAll('#stkPanel .stk[data-pic]'))
          .filter(function(b){ return b.dataset.pic && b.dataset.pic.indexOf('量具') < 0 && b.dataset.pic.indexOf('#slot') >= 0; })[0];
        if (!btn) return { clicked:false, kind:null, dataKind:null };
        var dk = btn.dataset.kind;
        var before = XZ.chat().msgs.length;
        btn.click();
        var ms = XZ.chat().msgs;
        var m = ms[ms.length - 1];
        /* reply 可能紧跟着插一条 ta，往前找回刚发的那条 */
        for (var i = ms.length - 1; i >= before; i--) if (ms[i].kind === 'image') { m = ms[i]; break; }
        return { clicked:true, kind:m && m.imgKind || '', dataKind:dk };
      })()`);
    }
    /* 打开表情包面板（底栏那枚） */
    await ev(`(function(){ var b=document.querySelector('[data-act="sticker"]'); if(b) b.click(); })()`);
    await sleep(150);
    const fromStk = await clickSend('表情包');
    ok('表情包组按钮带 data-kind=sticker', fromStk.clicked && fromStk.dataKind === 'sticker', JSON.stringify(fromStk));
    ok('表情包发出去落库 imgKind=sticker', fromStk.kind === 'sticker', fromStk.kind);
    await ev(`(function(){ var b=document.querySelector('[data-act="sticker"]'); if(b) b.click(); })()`);
    await sleep(150);
    const fromPic = await clickSend('图片');
    ok('图片组按钮带 data-kind=image', fromPic.clicked && fromPic.dataKind === 'image', JSON.stringify(fromPic));
    ok('图片发出去落库 imgKind=image', fromPic.kind === 'image', fromPic.kind);

    console.log('\n[3] 反向对照：改回 220×220 方框裁切，量具必须抓到');
    /* 只覆写 CSS（不改 JS）：旧写法把 1000×600 压成 220×220 cover。 */
    await ev(`(function(){
      var st = document.createElement('style');
      st.id = '__old_media_css';
      st.textContent = '.msg-bubble.pic.photo img:not(.q-thumb){width:220px!important;height:220px!important;max-width:none!important;max-height:none!important;aspect-ratio:1/1!important;object-fit:cover!important}';
      document.head.appendChild(st);
    })()`);
    await sleep(200);
    const rev = await shapes();
    const rPic = pick(rev, 'me', 1);
    ok('反向：长方形图片被压成 220×220 方框', rPic && rPic.w === 220 && rPic.h === 220, JSON.stringify(rPic));
    await ev(`(function(){ var st=document.getElementById('__old_media_css'); if(st) st.remove(); })()`);
    await sleep(200);
    const restored = await shapes();
    const okPic = pick(restored, 'me', 1);
    ok('恢复后回到 110 / 220×132（不裁）',
      pick(restored, 'me', 0).w === 110 && okPic.w === 220 && Math.abs(okPic.h - 132) <= 1, JSON.stringify(okPic));

    console.log('\n[4] 竖长图限高保持比例 + 聊天点图看全图');
    const TALL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1000"><rect width="600" height="1000" fill="#d6e0c9"/></svg>');
    await ev(`(function(){
      XZ.push('me', '', { kind:'image', imgKind:'image', media:'', inline:${JSON.stringify(TALL)} });
      XZ.touch();
    })()`);
    await sleep(250);
    const tallInfo = await ev(`(function(){
      var imgs = document.querySelectorAll('#chatList .msg-bubble.pic.photo img');
      var im = imgs[imgs.length - 1];
      if (!im) return null;
      var r = im.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height), ratio: +(r.width / r.height).toFixed(3), fit: getComputedStyle(im).objectFit };
    })()`);
    ok('竖长图限高 320 仍按原比例（600×1000 → 192×320，宽高比 0.6）',
      tallInfo && tallInfo.h === 320 && Math.abs(tallInfo.w - 192) <= 1 && Math.abs(tallInfo.ratio - 0.6) < 0.02 && tallInfo.fit === 'contain',
      JSON.stringify(tallInfo));
    const light = await ev(`(function(){
      var imgs = document.querySelectorAll('#chatList .msg-bubble.pic.photo img');
      var im = imgs[imgs.length - 1];
      var before = !!document.getElementById('xzChatLight');
      im.click();
      return new Promise(function(res){
        setTimeout(function(){
          var d = document.getElementById('xzChatLight');
          var w = d ? d.querySelector('img') : null;
          var out = { before: before, open: !!d, cls: d ? d.className : '', hasSrc: !!(w && w.getAttribute('src')), srcHead: w ? String(w.getAttribute('src') || '').slice(0, 19) : '' };
          if (d) d.click();
          out.closed = !document.getElementById('xzChatLight');
          res(out);
        }, 250);
      });
    })()`);
    ok('聊天点图弹全屏灯箱（#xzChatLight / .wf-light）', light && !light.before && light.open && light.cls.indexOf('wf-light') >= 0, JSON.stringify(light));
    ok('灯箱里是整张图的原数据（不是方框裁出来的）', light && light.hasSrc && light.srcHead === 'data:image/svg+xml;', JSON.stringify(light));
    ok('点灯箱背景收起', light && light.closed === true);

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
