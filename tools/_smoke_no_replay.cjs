/* ===========================================================
   _smoke_no_replay.cjs — 「没点它，页面不该自己抖/重播入场动画」（2026-12-01）
   用户两句：
     ①「侧边栏的页面显示很莫名其妙，在我添加联系人之后还要重新自动抖动显示侧边栏，
        而不是在原地不动。」
     ②「很多页面都莫名其妙的自动抖动，有重新出现页面动画。」

   守五件事：
     A. 抽屉里加/改联系人（保存后）——抽屉节点**还是原来那枚**（不拆不重建，
        滑入动画不重放），名单当场更新；
     B. 占卜页有一手牌时，背景一发 xz:data **不**重插 .dv-mini（dvin 不重播）；
        真换一手牌照旧播（反向对照）；
     C. 聊天页纯 xz:data 不重画旧消息（msgin 不重播）；真来一句只给新那条挂
        .msg-anim（反向对照）；
     D. 抽字符页 xz:data 一个节点都不换（集邮册五百多节点，以前整本重写）；
     E. 全程零异常。
   跑法：node tools/_smoke_no_replay.cjs（自起 8819 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8819;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-noreplay-' + Date.now());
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
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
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
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 60; i++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`)) break;
      await sleep(200);
    }
    await ev(`(function(){ try{ XZ.gate && XZ.gate.open && XZ.gate.open(); }catch(e){}
      var ok=document.querySelector('.hello-ok'); if(ok) ok.click();
      try{ XZ.confirmClose && XZ.confirmClose(); }catch(e){}
      return 1; })()`);
    await sleep(900);

    /* 动画记录器（子节点新建时 animationstart 会冒上来） */
    await ev(`(function(){ window.__an=[]; document.addEventListener('animationstart',function(e){
      var c=e.target.className; if(c&&c.baseVal!==undefined)c=c.baseVal;
      window.__an.push(e.animationName+'@'+c);
    },true); return 1; })()`);

    /* ---------- A. 抽屉：加完联系人原地不动 ---------- */
    console.log('\n[A] 抽屉加联系人');
    await ev(`XZ.openDrawer(); 1`);
    await sleep(500);
    const dw0 = await ev(`(function(){
      window.__dw = document.querySelector('.drawer');
      window.__adds = 0;
      var app = document.getElementById('app');
      window.__dwmo = new MutationObserver(function(ms){ ms.forEach(function(m){ m.addedNodes.forEach(function(n){
        if (n.classList && n.classList.contains('drawer-ov')) window.__adds++;
      }); }); });
      window.__dwmo.observe(app, { childList: true });
      return 1; })()`);
    ok('抽屉开着（一枚 .drawer）', dw0 === 1 && (await ev(`document.querySelectorAll('.drawer-ov').length`)) === 1);
    await ev(`document.querySelector('.dw-add').click(); 1`);
    await sleep(450);
    await ev(`document.querySelector('#acSingle').click(); 1`);
    await sleep(450);
    await ev(`(function(){ window.__an.length = 0; var n=document.querySelector('#cdName'); n.value='正文测试'; document.querySelector('#cdSave').click(); return 1; })()`);
    await sleep(800);
    const a1 = await ev(`(function(){ var d=document.querySelector('.drawer');
      return { same: d === window.__dw, count: document.querySelectorAll('.drawer-ov').length,
        adds: window.__adds, anims: window.__an.filter(function(x){return x.indexOf('@boot')<0;}),
        names: Array.prototype.map.call(document.querySelectorAll('#dwClist .c-nm'), function(x){return x.textContent;}),
        now: (document.querySelector('#dwClist .c-row.on .c-nm')||{}).textContent || '',
        nowNode: !!document.querySelector('#dwClist .c-now') }; })()`);
    ok('加完联系人：抽屉还是原来那枚节点（不拆不重建）', a1.same === true, JSON.stringify({ same: a1.same }));
    ok('加完联系人：没有第二枚抽屉、也没有新抽屉节点', a1.count === 1 && a1.adds === 0, JSON.stringify({ count: a1.count, adds: a1.adds }));
    ok('加完联系人：名单当场更新，新那位就是当前（不再挂「当前」小字）', a1.names.indexOf('正文测试') >= 0 && a1.now === '正文测试' && !a1.nowNode, JSON.stringify({ names: a1.names, now: a1.now, nowNode: a1.nowNode }));
    ok('加完联系人：没有重放入场动画', a1.anims.length === 0, JSON.stringify(a1.anims.slice(0, 6)));

    /* 改一位（重命名）也走同一条 after()：抽屉同样不该重建 */
    await ev(`XZ.openContactEditor(XZ.contactId()); 1`);
    await sleep(500);
    await ev(`(function(){ var n=document.querySelector('#cdName'); n.value='改名后的'; document.querySelector('#cdSave').click(); return 1; })()`);
    await sleep(700);
    const a2 = await ev(`(function(){ return { same: document.querySelector('.drawer') === window.__dw,
      names: Array.prototype.map.call(document.querySelectorAll('#dwClist .c-nm'), function(x){return x.textContent;}) }; })()`);
    ok('改完名：抽屉还是原来那枚节点，名字当场换', a2.same === true && a2.names.indexOf('改名后的') >= 0, JSON.stringify(a2.names));
    await ev(`XZ.closeDrawer(); 1`);

    /* ---------- B. 占卜页：背景数据不重播牌面入场 ---------- */
    console.log('\n[B] 占卜页：背景 xz:data 不重播');
    await ev(`location.hash='#/divine'; 1`);
    await sleep(1200);
    /* v492：进页先到起卦屏，抽一手 2 张牌（挑两张）进结果屏 */
    await ev(`(function(){var c=document.querySelector('#dvCount');c.value='2';c.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#dvStart').click();return 1;})()`);
    for (let i = 0; i < 60 && !(await ev(`!!document.querySelector('.dv-slot')`)); i++) await sleep(100);
    await ev(`(function(){var a=document.querySelectorAll('.dv-slot');a[0].click();return 1;})()`);
    await sleep(120);
    await ev(`(function(){var a=document.querySelectorAll('.dv-slot');a[1].click();return 1;})()`);
    for (let i = 0; i < 80 && !(await ev(`!!document.querySelector('.dv-hand')`)); i++) await sleep(100);
    await sleep(500);
    await ev(`(function(){ window.__mini = Array.prototype.slice.call(document.querySelectorAll('.dv-mini'));
      window.__an.length = 0; return window.__mini.length; })()`);
    await ev(`XZ.touch(); 1`);
    await sleep(600);
    const b1 = await ev(`(function(){ var now = Array.prototype.slice.call(document.querySelectorAll('.dv-mini'));
      return { same: now.length === window.__mini.length && now.every(function(x,i){return x===window.__mini[i];}),
        anims: window.__an.filter(function(x){return x.indexOf('dvin@')===0;}) }; })()`);
    ok('牌面节点没被重插（还是原来那两枚）', b1.same === true, JSON.stringify({ same: b1.same }));
    ok('背景 xz:data 没有重播 dvin', b1.anims.length === 0, JSON.stringify(b1.anims.slice(0, 6)));
    /* 反向：真换一手牌，照旧播 */
    await ev(`(function(){ window.__an.length = 0; var c=XZ.contactId(); var s=XZ.xinxunOf(c);
      s.divine={deck:'tarot', cards:[{deck:'tarot',i:'',name:'星星',u:false},{deck:'tarot',i:'',name:'月亮',u:true}]};
      XZ.touch(); return 1; })()`);
    await sleep(600);
    const b2 = await ev(`window.__an.filter(function(x){return x.indexOf('dvin@')===0;})`);
    ok('真换一手牌：dvin 照旧播（反向对照）', b2.length >= 2, JSON.stringify(b2.slice(0, 6)));

    /* ---------- C. 聊天页：旧消息不重播，新话才播 ---------- */
    console.log('\n[C] 聊天页：旧消息不重播');
    await ev(`location.hash='#/home'; 1`);
    await sleep(1200);
    await ev(`(function(){ for(var i=0;i<3;i++) XZ.push('ta','旧第'+i+'句'); XZ.touch(); return 1; })()`);
    await sleep(700);
    await ev(`(function(){ window.__msgs = Array.prototype.slice.call(document.querySelectorAll('#chatList .msg'));
      window.__an.length = 0; return window.__msgs.length; })()`);
    await ev(`XZ.touch(); 1`);
    await sleep(500);
    const c1 = await ev(`(function(){ var now = Array.prototype.slice.call(document.querySelectorAll('#chatList .msg'));
      return { same: now.length === window.__msgs.length && now.every(function(x,i){return x===window.__msgs[i];}),
        anims: window.__an.filter(function(x){return x.indexOf('msgin@')===0;}) }; })()`);
    ok('纯 xz:data：旧消息节点没换', c1.same === true, JSON.stringify({ same: c1.same }));
    ok('纯 xz:data：没有重播 msgin', c1.anims.length === 0, JSON.stringify(c1.anims.slice(0, 6)));
    await ev(`(function(){ window.__an.length = 0; XZ.push('ta','刚到的一句'); XZ.touch(); return 1; })()`);
    await sleep(500);
    const c2 = await ev(`(function(){ var nodes=document.querySelectorAll('#chatList .msg'); var last=nodes[nodes.length-1];
      return { anims: window.__an.filter(function(x){return x.indexOf('msgin@')===0;}),
        cls: last ? last.className : '', n: nodes.length }; })()`);
    ok('真来一句：只有新那条播（一条 msgin）', c2.anims.length === 1, JSON.stringify(c2.anims));
    ok('新那条挂 .msg-anim，旧消息不挂', /\bmsg-anim\b/.test(c2.cls), c2.cls);
    const oldCls = await ev(`(function(){ var n=document.querySelectorAll('#chatList .msg'); var out=0;
      for(var i=0;i<n.length-1;i++) if(/\bmsg-anim\b/.test(n[i].className)) out++; return out; })()`);
    ok('旧消息一条都带 .msg-anim（应为 0）', oldCls === 0, 'oldWithAnim=' + oldCls);

    /* ---------- D. 抽字符页：整本不重写 ---------- */
    console.log('\n[D] 抽字符页：xz:data 不重写整本');
    await ev(`location.hash='#/glyph'; 1`);
    await sleep(1400);
    const d0 = await ev(`(function(){ var v=document.querySelector('.view');
      window.__kids = Array.prototype.slice.call(v.querySelectorAll('*')); return window.__kids.length; })()`);
    await ev(`XZ.touch(); 1`);
    await sleep(600);
    const d1 = await ev(`(function(){ var v=document.querySelector('.view'); var kids=Array.prototype.slice.call(v.querySelectorAll('*'));
      var kept=kids.filter(function(x){ return window.__kids.indexOf(x)>=0; }).length;
      return { before: window.__kids.length, after: kids.length, kept: kept }; })()`);
    ok('集邮册节点一个不换', d0 > 100 && d1.kept === d1.before && d1.after === d1.before,
      JSON.stringify({ before: d1.before, after: d1.after, kept: d1.kept }));

    /* ---------- E. 零异常 ---------- */
    console.log('\n[E] 零异常');
    ok('零异常（' + errs.length + '）', errs.length === 0, errs.slice(0, 2).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' ok / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
