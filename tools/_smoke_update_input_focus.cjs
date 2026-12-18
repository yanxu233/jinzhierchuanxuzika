/* 更新提醒收键盘后「点稍后接着写」（2026-12-03）
   ① 源码：保留 blurEditing（iOS 键盘盖面板的旧口径没推翻）；弹窗前记焦点/选区；
      稍后 closeMask(true) 还原、备份 closeMask(false) 不还原；还原前查节点还在；
   ② 打字中弹窗：照常弹、照常收键盘（旧量具守的就是这条）；
   ③ 点「稍后」：焦点回输入框、光标回原位、正文与本机草稿一字不丢；
   ④ 反向对照一：本来没焦点，点稍后不许自作主张聚焦聊天框；
   ⑤ 反向对照二：走「先导出备份」那条，不许把光标塞回聊天框；
   ⑥ 零异常。
   自起 HTTP 服务（8837），/version.json 按场景改写。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8837, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-updfocus-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LOCAL = (fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8').match(/\bXZ\.VERSION\s*=\s*(['"])(.*?)\1/) || [])[2];
function bump(v, n) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || ''));
  return m ? m[1] + '.' + m[2] + '.' + (+m[3] + n) : v;
}
const V1 = bump(LOCAL, 1), V2 = bump(LOCAL, 2), V3 = bump(LOCAL, 3);

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

console.log('[1] 源码口径');
const uc = read('js/update-check.js');
chk('保留弹出前收键盘（iOS 可见区口径没变）', /blurEditing\(\);/.test(uc) && /\.blur\(\)/.test(uc));
chk('收键盘前记下焦点与选区', /rememberFocus\(\);/.test(uc) && /focusBack\s*=\s*\{\s*el:/.test(uc));
chk('记的是输入控件（含 contentEditable）', /INPUT/.test(uc) && /TEXTAREA/.test(uc) && /isContentEditable/.test(uc));
chk('还原前查节点还在', /document\.contains\(f\.el\)/.test(uc));
chk('「稍后」还原焦点', /closeMask\(true\)/.test(uc));
chk('「先导出备份」不还原', /closeMask\(false\)/.test(uc));
chk('还原含选区 setSelectionRange', /setSelectionRange\(f\.a/.test(uc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (/\/version\.json$/.test(u.pathname)) {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ver: LOCAL, date: '2026-12-03' }));
    return;
  }
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p === '') p = '/index.html';
  const file = path.join(ROOT, p);
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });

  let ws;
  const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, timeout) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (timeout || 9000)) {
        try { const v = await ev(expr); if (v) return v; } catch (e) {}
        await sleep(200);
      }
      return null;
    };
    const popped = `(function(){var m=document.getElementById('xzUpd');return !!(m&&!m.hidden&&getComputedStyle(m).display!=='none');})()`;
    /* 「找到更早的自动备份」这类 confirm 也占 busy()，先点掉再测（取「再想想」那一枚） */
    const clearBlockers = async () => {
      for (let i = 0; i < 24; i++) {
        const gone = await ev(`(function(){
          var c=document.querySelector('.confirm');
          if (!c) return true;
          var bs=c.querySelectorAll('button'), b=null;
          for (var j=0;j<bs.length;j++){ if(/再想想|取消|不用|稍后/.test(bs[j].textContent)){b=bs[j];break;} }
          if (!b && bs.length) b=bs[0];
          if (b) b.click();
          return !document.querySelector('.confirm');
        })()`);
        if (gone) break;
        await sleep(220);
      }
    };
    const open = async () => {
      await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
      await sleep(1000);
      await waitFor('!!(window.XZ && XZ.updateCheck && document.body && document.body.dataset.view)', 10000);
      await waitFor(`!!document.querySelector('.hello, .hello-ok')`, 9000);
      for (let i = 0; i < 20; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();return !document.querySelector('.hello');})()`);
        if (gone) break;
        await sleep(250);
      }
      const hasInput =       await waitFor(`!!document.getElementById('cxInput')`, 12000);
      await clearBlockers();
      if (!hasInput) console.log('    [诊断] 聊天输入框没渲染出来');
    };

    /* about:blank 上碰 localStorage 会抛 SecurityError，先落一次站内 */
    await send('Page.navigate', { url: BASE + '?_boot=1' });
    await sleep(800);
    await ev('localStorage.removeItem("xz-upd-skip")');
    await open();

    console.log('[2] 打字中被弹窗：照常弹、照常收键盘');
    const before = await ev(`(function(){
      var i=document.getElementById('cxInput'); if(!i) return null;
      i.value='这是一段打到一半的长文案，后面还要接着写下去。';
      i.focus(); i.setSelectionRange(6,6);
      i.dispatchEvent(new Event('input',{bubbles:true}));
      return { val:i.value, focused:document.activeElement===i, a:i.selectionStart, b:i.selectionEnd,
        cid:XZ.contactId(), key:'xuzika-cx-draft:'+(XZ.contactId()||'c0') };
    })()`);
    chk('前置：输入框有焦点、光标在第 6 位', !!(before && before.focused && before.a === 6 && before.b === 6), before);
    await sleep(650);   /* 草稿 400ms 落盘 */
    await clearBlockers();
    await ev(`XZ.updateCheck.show('${V1}')`);
    const shown = await waitFor(popped, 6000);
    chk('正在打字时弹窗照常出现（没推翻旧设计）', !!shown, await ev(`(function(){var m=document.getElementById('xzUpd');return m?{hidden:m.hidden}:null;})()`));
    chk('弹出前收起键盘（iOS 口径保留）', await ev(`document.activeElement !== document.getElementById('cxInput')`), await ev('document.activeElement && document.activeElement.tagName'));

    console.log('[3] 点「稍后」：焦点与光标原样还回去');
    await ev(`document.querySelector('#xzUpd [data-upd="later"]').click()`);
    await sleep(320);
    const after = await ev(`(function(){var i=document.getElementById('cxInput');return { val:i.value, focused:document.activeElement===i, a:i.selectionStart, b:i.selectionEnd };})()`);
    chk('焦点回到输入框', !!after && after.focused === true, after);
    chk('光标回到原处（不是末尾）', !!after && after.a === 6 && after.b === 6, after);
    chk('长文案一个字没丢', !!after && after.val === before.val, after);
    const drafted = await ev(`localStorage.getItem(${JSON.stringify(before.key)})`);
    chk('本机草稿按会话存着', drafted === before.val, { key: before.key, got: drafted });

    console.log('[4] 反向对照：本来没在写字，点稍后不许乱聚焦');
    await ev(`(function(){var i=document.getElementById('cxInput');if(i)i.blur();if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();})()`);
    await sleep(150);
    chk('反向前置：确实没焦点在输入框', await ev(`document.activeElement !== document.getElementById('cxInput')`), await ev('document.activeElement && document.activeElement.tagName'));
    await ev(`XZ.updateCheck.show('${V2}')`);
    chk('反向：第二版照样弹', !!(await waitFor(popped, 6000)), await ev(`(function(){var m=document.getElementById('xzUpd');return m?{hidden:m.hidden}:null;})()`));
    await ev(`document.querySelector('#xzUpd [data-upd="later"]').click()`);
    await sleep(320);
    chk('反向：没记下焦点就不会自作主张聚焦', await ev(`document.activeElement !== document.getElementById('cxInput')`), await ev('document.activeElement && document.activeElement.tagName'));

    console.log('[5] 反向对照：走备份那条，不把光标塞回聊天框');
    await ev(`(function(){var i=document.getElementById('cxInput');i.value='备份这段';i.focus();i.setSelectionRange(2,2);})()`);
    chk('备份前置：焦点在输入框', await ev(`document.activeElement === document.getElementById('cxInput')`));
    await ev(`XZ.updateCheck.show('${V3}')`);
    chk('备份路径：第三版照样弹', !!(await waitFor(popped, 6000)), await ev(`(function(){var m=document.getElementById('xzUpd');return m?{hidden:m.hidden}:null;})()`));
    await ev(`document.querySelector('#xzUpd [data-upd="backup"]').click()`);
    await sleep(400);
    chk('备份路径：焦点没被塞回聊天框', await ev(`document.activeElement !== document.getElementById('cxInput')`), await ev('document.activeElement && document.activeElement.tagName'));
    await ev('XZ.closeSheet()');

    console.log('[6] 零异常');
    chk('全程没有未捕获异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  ✗ 量具崩了：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
