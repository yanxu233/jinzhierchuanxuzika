/* ===========================================================
   _smoke_poke_say.cjs — 拍一拍人称口径（2026-11-19 修复验证）
   跑法：node tools/_smoke_poke_say.cjs（自起 8793 server）

   量这些：
   1. 我发拍一拍：没设昵称＝「我」开头（不再是「你」）；
      设了昵称＝显示昵称。
   2. 动作卡里的「你」替换成 TA 的名字（两个方向都查）。
   3. TA 拍我：TA 名开头，动作里「你」换成我的称呼
      （没设昵称＝「我」，设了＝昵称）。
   4. 只是拍一下（action=''）：两个方向、有无昵称四种都过一遍。
   5. chatMsgLine 的撤回/poke 行同步口径：meName 而不是「你」。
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
const PROFILE = path.join(os.tmpdir(), 'xz-profile-pokesay-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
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
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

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

    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    const errors = [];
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
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/chat') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object'`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 拍一拍人称口径 ===');
    await nav();

    /* 固定联系人名，清掉「我」的昵称 */
    await ev(`(function(){
      var c = XZ.contact();
      c.name = '小海';
      delete c.me;
      XZ.save();
      return 'ok';
    })()`);

    /* 1) 没设昵称 */
    ok('没设昵称 meName＝我', (await ev('XZ.meName()')) === '我');
    ok('没设昵称·只是拍一下（me）＝我拍了拍小海',
      (await ev('XZ.pokeSay("me", "")')) === '我拍了拍小海',
      (await ev('XZ.pokeSay("me", "")')));
    ok('没设昵称·只是拍一下（ta）＝小海 拍了拍我',
      (await ev('XZ.pokeSay("ta", "")')) === '小海 拍了拍我',
      (await ev('XZ.pokeSay("ta", "")')));
    ok('没设昵称·动作（me）＝我拍了拍小海的头',
      (await ev('XZ.pokeSay("me", "拍了拍你的头")')) === '我拍了拍小海的头',
      (await ev('XZ.pokeSay("me", "拍了拍你的头")')));
    ok('没设昵称·动作（ta）＝小海 拍了拍我的头',
      (await ev('XZ.pokeSay("ta", "拍了拍你的头")')) === '小海 拍了拍我的头',
      (await ev('XZ.pokeSay("ta", "拍了拍你的头")')));
    ok('「们」不替换＝你们不被吃',
      (await ev('XZ.pokeSay("me", "拍拍你们所有人")')) === '我拍拍你们所有人',
      (await ev('XZ.pokeSay("me", "拍拍你们所有人")')));

    /* 2) 设了昵称 */
    await ev(`(function(){
      var c = XZ.contact();
      c.me = { name: '阿野' };
      XZ.save();
      return 'ok';
    })()`);
    ok('设昵称 meName＝阿野', (await ev('XZ.meName()')) === '阿野');
    ok('设昵称·只是拍一下（me）＝阿野拍了拍小海',
      (await ev('XZ.pokeSay("me", "")')) === '阿野拍了拍小海',
      (await ev('XZ.pokeSay("me", "")')));
    ok('设昵称·动作（me）＝阿野摸了摸小海',
      (await ev('XZ.pokeSay("me", "摸了摸你")')) === '阿野摸了摸小海',
      (await ev('XZ.pokeSay("me", "摸了摸你")')));
    ok('设昵称·只是拍一下（ta）＝小海 拍了拍阿野',
      (await ev('XZ.pokeSay("ta", "")')) === '小海 拍了拍阿野',
      (await ev('XZ.pokeSay("ta", "")')));
    ok('设昵称·动作（ta）＝小海 摸了摸阿野',
      (await ev('XZ.pokeSay("ta", "摸了摸你")')) === '小海 摸了摸阿野',
      (await ev('XZ.pokeSay("ta", "摸了摸你")')));

    /* 2b) 发送格式（2026-12-04）：原文 / 加名字 / 自定义模板 / 分组绑定 / 落档 */
    const pcid = await ev('XZ.contact().id');
    ok('原文直发：不加主语、不换「你」',
      (await ev('XZ.pokeSay("me","拍了拍你的头",undefined,"","raw")')) === '拍了拍你的头',
      (await ev('XZ.pokeSay("me","拍了拍你的头",undefined,"","raw")')));
    ok('加名字（me）：加主语、把「你」换成对方称呼',
      (await ev('XZ.pokeSay("me","拍了拍你的头",undefined,"","subj")')) === '阿野 拍了拍小海的头',
      (await ev('XZ.pokeSay("me","拍了拍你的头",undefined,"","subj")')));
    ok('加名字（ta）：主语换成对方、把「你」换成我的称呼',
      (await ev('XZ.pokeSay("ta","拍了拍你的头",undefined,"","subj")')) === '小海 拍了拍阿野的头',
      (await ev('XZ.pokeSay("ta","拍了拍你的头",undefined,"","subj")')));
    ok('自定义模板：{拍}{被拍}{动作}（动作里的「你」也按方向换）',
      (await ev('XZ.pokeSay("me","拍了拍你的头",undefined,"","tpl","{拍} 敲了敲 {被拍}：{动作}")')) === '阿野 敲了敲 小海：拍了拍小海的头',
      (await ev('XZ.pokeSay("me","拍了拍你的头",undefined,"","tpl","{拍} 敲了敲 {被拍}：{动作}")')));
    ok('自定义模板（ta）：主语和动作里的「你」都自动换成对方',
      (await ev('XZ.pokeSay("ta","拍了拍你的头",undefined,"","tpl","{拍} 敲了敲 {被拍}：{动作}")')) === '小海 敲了敲 阿野：拍了拍阿野的头',
      (await ev('XZ.pokeSay("ta","拍了拍你的头",undefined,"","tpl","{拍} 敲了敲 {被拍}：{动作}")')));
    ok('截图复现（宝宝/宝贝·加名字）：我拍出去的是「宝宝 把宝贝抱在怀里」，不留「你」',
      (await ev('(function(){var s=XZ.data.settings; var o={f:s.pokeFmt,t:s.pokeTpl,n:XZ.contactName(),m:XZ.meName()}; XZ.contact().name="宝贝"; XZ.contact().me={name:"宝宝"}; var r=XZ.pokeSay("me","把你抱在怀里",undefined,"","subj"); XZ.contact().name=o.n; XZ.contact().me={name:o.m}; return r;})()')) === '宝宝 把宝贝抱在怀里');
    ok('反向对照：原文 raw 仍照卡念、不换字',
      (await ev('XZ.pokeSay("me","把你抱在怀里",undefined,"","raw")')) === '把你抱在怀里');
    await ev('XZ.pokeFmtSet("raw"); XZ.pokeFmtBind("g-test","subj"); 1');
    ok('全局默认 raw', (await ev('XZ.pokeFmtCfg("").fmt')) === 'raw');
    ok('分组绑定优先：g-test＝subj', (await ev('XZ.pokeFmtCfg("g-test").fmt')) === 'subj');
    await ev('XZ.pokeFmtUnbind("g-test"); 1');
    ok('解除绑定＝回到全局 raw', (await ev('XZ.pokeFmtCfg("g-test").fmt')) === 'raw');
    /* 落档：消息带着发送那一刻的格式，气泡与导出都按原文念 */
    await ev(`(function(){ XZ.push('me','我拍了拍你的头',{kind:'poke',pokeFmt:'raw'},${JSON.stringify(pcid)}); XZ.touch(); return 1; })()`);
    await sleep(350);
    ok('气泡按记录里的格式念（原文）',
      (await ev(`(function(){ var n=document.querySelector('.msg.sys.poke'); return n?n.textContent.trim():''; })()`)) === '我拍了拍你的头',
      (await ev(`(function(){ var n=document.querySelector('.msg.sys.poke'); return n?n.textContent.trim():''; })()`)));
    ok('导出/引用同一口径（原文）',
      (await ev(`XZ.chatMsgLine(${JSON.stringify(pcid)}, {kind:'poke', from:'me', text:'我拍了拍你的头', pokeFmt:'raw'})`)).endsWith('阿野：我拍了拍你的头'));
    await ev('XZ.pokeFmtSet("std"); 1');

    /* 3) chatMsgLine 的撤回/poke 行同步口径（整行带 [时间] 署名： 前缀，查尾段）
       ⚠ 2026-11-19 撤回行改微信口径（view-chuanxun revokeText）：自己撤回的那句
       是「你撤回了一条消息」，不再带名字——量具当年断言的是旧句，漏更了。 */
    ok('撤回行（me）＝…阿野：你撤回了一条消息',
      (await ev('XZ.chatMsgLine(XZ.contact().id, {kind:"revoke", from:"me"})')).endsWith('阿野：你撤回了一条消息'),
      (await ev('XZ.chatMsgLine(XZ.contact().id, {kind:"revoke", from:"me"})')));
    ok('撤回行（ta）＝…小海：小海撤回了一条消息',
      (await ev('XZ.chatMsgLine(XZ.contact().id, {kind:"revoke", from:"ta"})')).endsWith('小海：小海撤回了一条消息'),
      (await ev('XZ.chatMsgLine(XZ.contact().id, {kind:"revoke", from:"ta"})')));
    ok('chatMsgLine 的 poke 行也带昵称',
      (await ev('XZ.chatMsgLine(XZ.contact().id, {kind:"poke", from:"me", text:"摸了摸你"})')).endsWith('阿野：阿野摸了摸小海'),
      (await ev('XZ.chatMsgLine(XZ.contact().id, {kind:"poke", from:"me", text:"摸了摸你"})')));

    ok('全程无页面异常', errors.length === 0, errors.length ? errors[0] : '');

    console.log('结果：' + pass + ' 通过 / ' + fail + ' 失败');
  } finally {
    chrome.kill();
    server.kill();
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('SMOKE ERROR: ' + e.message); process.exit(1); });
