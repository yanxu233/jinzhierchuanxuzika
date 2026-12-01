/* 移动端流畅度专项：增量 HTML、离屏霜玻璃、滚动监听、弹层与触摸策略。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-mobile-flow-' + Date.now());
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let pass = 0, fail = 0;

function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function getJSON(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, r => {
      let s = '';
      r.on('data', d => { s += d; });
      r.on('end', () => { try { resolve(JSON.parse(s)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

process.on('exit', () => {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try { targets = await getJSON(port, '/json/list'); if (targets && targets.length) break; } catch (e) {}
      await sleep(200);
    }
    const page = (targets || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let id = 0;
    const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.exception?.description || ''));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        errors.push(m.params.args.map(a => a.value || a.description || '').join(' '));
    });
    const send = (method, params) => new Promise(resolve => {
      const mid = ++id;
      waits.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expression => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : null;
    };
    const until = async (expression, ms = 5000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await ev(expression)) return true;
        await sleep(80);
      }
      return false;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.__mobileBinds = [];
      (function(){
        var add = EventTarget.prototype.addEventListener;
        EventTarget.prototype.addEventListener = function(type, fn, opts){
          if(type === 'scroll' && this && this.id === 'chatScroll')
            window.__mobileBinds.push({passive:!!(opts && opts.passive)});
          return add.call(this, type, fn, opts);
        };
      })();
    ` });
    await send('Emulation.setDeviceMetricsOverride', {
      width: 430, height: 900, deviceScaleFactor: 2, mobile: true, screenWidth: 430, screenHeight: 900
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '#/home' });
    if (!await until(`window.XZ && XZ.chat && document.querySelector('#chatList')`, 15000)) throw new Error('聊天页未启动');
    await ev(`XZ.splash.hide(); var x=document.querySelector('.hello-x'); if(x)x.click(); true`);

    console.log('\n[A] 长聊天只拼新消息');
    const seeded = await ev(`(() => {
      var day = new Date(); day.setDate(day.getDate() - 1); day.setHours(12,0,0,0);
      var inline = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><!--' + 'A'.repeat(120000) + '--><rect width="8" height="8" fill="#ddd"/></svg>');
      var msgs = [];
      for (var i=0;i<180;i++) {
        var m = {id:'flow-'+i, from:i%2 ? 'ta':'me', t:day.getTime()+i*1000, text:'历史消息 '+i};
        if (i % 17 === 0) {
          m.kind = 'gift';
          m.gift = {name:'旧礼物'+i, emoji:'🎁', fen:520, wish:'留给过去', status:'received', reps:[{who:'ta',text:'收到了'}]};
        }
        if (i === 179) { m.kind='image'; m.media=''; m.inline=inline; m.text='大段内联图'; }
        msgs.push(m);
      }
      XZ.chat().msgs = msgs;
      XZ.touch();
      return {count:XZ.chat().msgs.length, inline:inline.length};
    })()`);
    ok('建立 180 条历史与一条大段内联图', seeded && seeded.count === 180 && seeded.inline > 100000, JSON.stringify(seeded));
    if (!await until(`document.querySelectorAll('#chatList .msg[data-mid]').length === 120`)) throw new Error('历史窗口未渲染');
    ok('仍只渲染最近 120 条', await ev(`document.querySelectorAll('#chatList .msg[data-mid]').length === 120`));

    const append = await ev(`(() => {
      var original = XZ.rpFen, calls = 0, maxJoin = 0;
      var originalJoin = Array.prototype.join;
      XZ.rpFen = function(){ calls++; return original.apply(XZ, arguments); };
      Array.prototype.join = function(sep){
        var out = originalJoin.call(this, sep);
        if(sep === '|' && out.length > maxJoin) maxJoin = out.length;
        return out;
      };
      try { XZ.push('me', '今天的新礼物', {kind:'gift', gift:{name:'新礼物',emoji:'🧸',fen:520,wish:'刚刚写的',status:'pending',reps:[]}}); XZ.touch(); }
      finally { XZ.rpFen = original; Array.prototype.join = originalJoin; }
      return {calls:calls,maxJoin:maxJoin,last:document.querySelector('#chatList .msg:last-of-type')?.textContent||''};
    })()`);
    ok('追加一张礼物卡只调用一次卡片取值', append.calls === 1, 'rpFen=' + append.calls);
    ok('签名没有复制 12 万字符内联图', append.maxJoin < 30000, 'maxJoin=' + append.maxJoin);
    ok('跨天追加补出今天的日期分隔', await ev(`document.querySelectorAll('#chatList .chat-day').length === 2`));
    ok('窗口长度不随历史总量增长', await ev(`document.querySelectorAll('#chatList .msg[data-mid]').length === 120`));

    console.log('\n[B] 离屏气泡停止背景模糊');
    if (!await until(`document.querySelectorAll('#chatList .msg-bubble.xz-far').length > 0`)) throw new Error('离屏气泡未标记');
    const fx = await ev(`(() => {
      var far = document.querySelector('#chatList .msg-bubble.xz-far');
      var near = Array.from(document.querySelectorAll('#chatList .msg-bubble:not(.xz-far)')).find(function(el){
        var r=el.getBoundingClientRect(), s=document.querySelector('#chatScroll').getBoundingClientRect();
        return r.bottom>s.top && r.top<s.bottom;
      });
      return {far:far?getComputedStyle(far).backdropFilter:null, near:near?getComputedStyle(near).backdropFilter:null,
        farCount:document.querySelectorAll('#chatList .msg-bubble.xz-far').length,
        matched:far?far.matches('.cx.xz-bubble-fx .msg-bubble.xz-far'):false,
        rootClass:document.querySelector('.cx').className};
    })()`);
    ok('视口外气泡不采样背景', fx.far === 'none', 'far=' + fx.far + ' / count=' + fx.farCount);
    ok('视口内气泡保留霜玻璃', !!fx.near && fx.near !== 'none', 'near=' + fx.near);
    await ev(`XZ.skinSet('plain'); true`);
    ok('切原样主题撤销全部离屏状态', await ev(`!document.querySelector('.cx').classList.contains('xz-bubble-fx') && document.querySelectorAll('.xz-far').length === 0`));
    await ev(`XZ.skinSet('snow'); true`);
    await sleep(300);
    const snowBack = await ev(`({skin:XZ.skinOf(),cls:document.querySelector('.cx').className,far:document.querySelectorAll('#chatList .xz-far').length})`);
    ok('切回雪天重新接上离屏优化', snowBack.skin === 'snow' && snowBack.cls.indexOf('xz-bubble-fx') >= 0 && snowBack.far > 0, JSON.stringify(snowBack));

    console.log('\n[C] 滚动、弹层与触摸');
    const binds = await ev('window.__mobileBinds');
    ok('聊天滚动只保留一个监听', binds.length === 1, JSON.stringify(binds));
    ok('滚动监听是被动的', binds.length === 1 && binds[0].passive === true);
    await ev(`document.querySelector('#chatScroll').dispatchEvent(new Event('scroll')); true`);
    await sleep(80);
    ok('合并后的滚动处理无异常', errors.length === 0, JSON.stringify(errors));
    const layer = await ev(`(() => {
      XZ.sheet('流畅度测试','<p>测试层</p>');
      var opened = document.documentElement.classList.contains('xz-layer-open');
      XZ.closeSheet();
      return {opened:opened,closed:!document.documentElement.classList.contains('xz-layer-open')};
    })()`);
    ok('弹层打开暂停天气', layer.opened);
    ok('弹层关闭恢复天气', layer.closed);
    const touch = await ev(`(() => {
      if (XZ.openDrawer) XZ.openDrawer();
      var b=document.querySelector('.dw-tool'), a=document.querySelector('#cxAva');
      var out={button:b?getComputedStyle(b).touchAction:null,avatar:a?getComputedStyle(a).touchAction:null};
      if (XZ.closeDrawer) XZ.closeDrawer();
      return out;
    })()`);
    ok('普通按钮禁用双击缩放等待', touch.button === 'manipulation', JSON.stringify(touch));
    ok('头像长按手势仍独占触摸', touch.avatar === 'none', JSON.stringify(touch));
    const css = fs.readFileSync(path.join(ROOT, 'css', 'muse.css'), 'utf8');
    ok('iOS 输入框有 16px 防自动放大规则', /@supports \(-webkit-touch-callout:none\)[\s\S]*?font-size:max\(16px/.test(css));
    const iosScroll = await ev(`({
      text:getComputedStyle(document.documentElement).textSizeAdjust,
      body:getComputedStyle(document.body).overscrollBehavior,
      view:getComputedStyle(document.querySelector('#chatScroll')).overscrollBehavior
    })`);
    ok('iOS 正文不自动放大', iosScroll.text === '100%', JSON.stringify(iosScroll));
    ok('页面与聊天滚动都收回回弹', iosScroll.body === 'none' && iosScroll.view === 'contain', JSON.stringify(iosScroll));

    console.log('\n[D] APK 本地壳不重复走网络缓存');
    await ev(`(async()=>{
      try{await navigator.serviceWorker.ready;}catch(e){}
      var rs=await navigator.serviceWorker.getRegistrations();
      await Promise.all(rs.map(function(r){return r.unregister()}));
      var ks=await caches.keys();
      await Promise.all(ks.filter(function(k){return /^xz-v/.test(k)}).map(function(k){return caches.delete(k)}));
      sessionStorage.removeItem('xuzika-apk-sw-clean');
      return true;
    })()`);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.XZAndroid = {
        getSafeTop:function(){return 0},
        isStatusBarShown:function(){return true},
        setStatusBarShown:function(){},
        setStatusBarColor:function(){}
      };
    ` });
    const apkToken = 'apksw' + Date.now();
    await send('Page.navigate', { url: BASE + '?' + apkToken + '=1#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(apkToken)}) >= 0 && window.XZ && XZ.apk && XZ.apk.on() && document.querySelector('.cx-nav')`, 15000)) {
      throw new Error('APK 模拟页未启动');
    }
    await sleep(500);
    const apkShell = await ev(`(async()=>({
      regs:(await navigator.serviceWorker.getRegistrations()).length,
      caches:(await caches.keys()).filter(function(k){return /^xz-v/.test(k)}).length,
      clean:sessionStorage.getItem('xuzika-apk-sw-clean')
    }))()`);
    ok('APK 不注册 Service Worker', apkShell.regs === 0, JSON.stringify(apkShell));
    ok('APK 清掉旧壳缓存', apkShell.caches === 0 && apkShell.clean === '1', JSON.stringify(apkShell));

    console.log('\n[E] 运行稳定性');
    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e.stack || e.message); process.exit(1); });
