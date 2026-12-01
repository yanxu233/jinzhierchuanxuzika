/* 导入/清空存档的原子性与头像注入回归（2026-11-26）。
   跑法：node tools/_smoke_import_atomic.cjs（自起 8847 server）。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8847;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-import-atomic-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  const errors = [];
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
    const getJSON = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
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
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails || {};
        errors.push((d.text || 'exception') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') +
          (d.url ? ' :: ' + d.url + ':' + (d.lineNumber || 0) : ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });

    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ia=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('导航超时：' + JSON.stringify(await ev(`({href:location.href,ready:document.readyState,hasXZ:typeof XZ!=='undefined',view:document.body.dataset.view,text:document.body.innerText.slice(0,120)})`).catch(() => ({}))));
    };
    await nav();

    const avatar = await ev(`(() => {
      const c = XZ.contact(), old = c.avatar, oldMe = (c.me && c.me.avatar) || '';
      c.me = c.me || {};
      c.avatar = 'x" onerror="window.__iaXss=1';
      c.me.avatar = 'x" onerror="window.__iaXss=1';
      const h = document.createElement('div');
      h.innerHTML = XZ.faceHTML() + XZ.meHTML();
      document.body.appendChild(h);
      window.__iaXss = 0;
      return new Promise(res => setTimeout(() => {
        const bad = window.__iaXss === 1;
        c.avatar = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
        c.me.avatar = c.avatar;
        const good = XZ.faceHTML().indexOf('<img') >= 0 && XZ.meHTML().indexOf('<img') >= 0;
        c.avatar = old; c.me.avatar = oldMe; h.remove(); XZ.flush();
        res({ bad, good });
      }, 250));
    })()`);
    ok('恶意头像不执行脚本', avatar.bad === false, JSON.stringify(avatar));
    ok('合法 data:image 头像仍可渲染', avatar.good === true, JSON.stringify(avatar));

    await ev(`XZ.data.settings.theme = 'night'; XZ.save();`);
    ok('旧防抖确实待写', await ev(`XZ.savePending()`) === true);
    await ev(`XZ.cancelSave();`);
    ok('cancelSave 取消旧待写', await ev(`XZ.savePending()`) === false);

    await ev(`(() => {
      XZ.data.settings.theme = 'night'; XZ.save();
      const d = JSON.parse(JSON.stringify(XZ.data));
      d.settings.theme = 'glass'; d.contacts[0].name = '导入验收';
      XZ.openImportData();
      const input = document.querySelector('#imFile');
      const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(d)], 'audit.json', { type: 'application/json' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    let imported = null;
    for (let i = 0; i < 50; i++) {
      imported = await ev(`(() => { const d = JSON.parse(localStorage.getItem('xuzika-v1') || 'null'); return d ? { theme: d.settings && d.settings.theme, name: d.contacts && d.contacts[0] && d.contacts[0].name } : null; })()`).catch(() => null);
      if (imported && imported.name === '导入验收') break;
      await sleep(150);
    }
    ok('真实导入 UI 写入新档', imported && imported.theme === 'glass' && imported.name === '导入验收', JSON.stringify(imported));
    ok('刷新后旧待写没有覆盖导入', imported && imported.theme === 'glass', JSON.stringify(imported));

    await nav();
    await ev(`XZ.idbClear = function(){ return Promise.resolve(); }; XZ.data.settings.theme = 'night'; XZ.save(); XZ.openExportData(); document.querySelector('#exWipe').click();`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.confirm [data-r="1"]')`)) break;
      await sleep(50);
    }
    await ev(`document.querySelector('.confirm [data-r="1"]').click()`);
    let wiped = null;
    for (let i = 0; i < 50; i++) {
      wiped = await ev(`({ theme: XZ.data.settings.theme, name: XZ.contactName(), pending: XZ.savePending() })`).catch(() => null);
      if (wiped && wiped.name !== '导入验收') break;
      await sleep(150);
    }
    ok('真实清空 UI 不被旧防抖复活', wiped && wiped.theme !== 'night' && wiped.name !== '导入验收',
      JSON.stringify(wiped));
    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n==== _smoke_import_atomic : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message ? e.message : e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    setTimeout(() => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 300);
    process.exitCode = fail ? 1 : 0;
  }
})();
