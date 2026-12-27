/* 序字卡 · 联系人编辑面板手改头像/昵称留系统消息量具（2026-12-25）
   用户：「为什么我更换联系人的头像，没有在聊天里有系统消息」
        ＋「联系人给我换头像也没有系统消息，还有类似缺陷吗？」
   守这些事：
   ① 编辑面板（XZ.openContactEditor）上传 TA 头像存下后，聊天里落一行
      system「你给「联系人名」换了一枚新头像」（写明是你换的；2026-12-26 起按
      50% 直接 / 50% 问 TA（70% 同意 / 30% 拒绝）掷签，量具环境默认走直接）；
   ② 上传「我的头像」存下后落 system「你换了一枚新头像」；
   ③ 改 TA 昵称 / 我的昵称同样落各自 system 行，不误落头像行；
   ④ 什么都没动（称呼等）不落行；新建联系人也不落；两处同时换落两行。
   用法：node tools/_smoke_cd_avatar_msg.cjs（自起随机端口；XZ_ROOT=dist 走产物） */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cd-ava-msg-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });
function getJSON(port, p) {
  return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, (r) => {
    let s = ''; r.on('data', (d) => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej));
}
const PNG1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG2 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

(async () => {
  console.log('\n[0] 静态：编辑面板头像改动接线');
  const appSrc = fs.readFileSync(path.join(SRC, 'js/app.js'), 'utf8');
  const saveBlock = (appSrc.match(/bd\.querySelector\('#cdSave'\)\.addEventListener\('click', function \(\) \{[\s\S]{0,3600}?\n      \}\);/) || [''])[0];
  ok('S1 cdSave 存前记下旧值（oldAva / oldMeAva / oldName / oldMeName）',
    /var oldAva = c\.avatar \|\| '';/.test(saveBlock) && /var oldMeAva = \(c\.me && c\.me\.avatar\) \|\| '';/.test(saveBlock) &&
    /var oldName = c\.name \|\| '';/.test(saveBlock) && /var oldMeName = \(c\.me && c\.me\.name\) \|\| '';/.test(saveBlock));
  ok('S2 TA 头像真变了 → 落 system「你给「联系人名」换了一枚新头像」（并走同意/拒绝掷签）',
    /taAvaChanged[\s\S]{0,320}avaRoll\('meToTa'\)/.test(saveBlock) &&
    /拒绝了你换头像的邀请，头像保持不变/.test(saveBlock) &&
    /同意了你换头像的邀请/.test(saveBlock) &&
    /XZ\.push\('system', '你给「' \+ before \+ '」换了一枚新头像', null, c\.id\)/.test(saveBlock));
  ok('S3 我的头像真变了 → 落 system「你换了一枚新头像」',
    /String\(patch\.me\.avatar \|\| ''\) !== oldMeAva[\s\S]{0,180}XZ\.push\('system', '你换了一枚新头像', null, c\.id\)/.test(saveBlock));
  ok('S4 昵称真变了 → 落 system「你把「旧名」的昵称换成了『新名』」/「你把自己的昵称改成了『新名』」',
    /String\(patch\.name \|\| ''\) !== oldName[\s\S]{0,240}XZ\.push\('system', '你把「' \+ before \+ '」的昵称换成了「' \+ patch\.name \+ '」'/.test(saveBlock) &&
    /String\(patch\.me\.name \|\| ''\) !== oldMeName[\s\S]{0,260}你把自己的昵称改成了/.test(saveBlock));
  ok('S5 只在非新建分支落系统行（isNew 新建不刷）',
    /if \(isNew\) \{[\s\S]{0,220}\} else \{[\s\S]{0,1400}XZ\.push\('system'/.test(saveBlock));
  ok('S6 池子换头像旧路仍在（不回归；你给 TA 换也走同意/拒绝掷签）',
    /XZ\.decoUse = function[\s\S]{0,6500}item === 'ava'[\s\S]{0,1100}你给「' \+ before \+ '」换了一枚新头像/.test(fs.readFileSync(path.join(SRC, 'js/core.js'), 'utf8')));
  const coreSrc = fs.readFileSync(path.join(SRC, 'js/core.js'), 'utf8');
  ok('S7 池子点昵称/我的昵称/背景/气泡方案也补落 system 行（点 TA 昵称写明是你换的）',
    /item === 'nick' \|\| item === 'meNick'[\s\S]{0,460}你把「' \+ before \+ '」的昵称换成了「' \+ v \+ '」/.test(coreSrc) &&
    /你把「' \+ before \+ '」的昵称换成了「' \+ v \+ '」[\s\S]{0,340}把你的昵称改成了/.test(coreSrc) &&
    /item === 'bg'[\s\S]{0,220}给这场聊天换了张背景/.test(coreSrc) &&
    /给气泡换了一套样式/.test(coreSrc) && /给气泡换回了色板的样子/.test(coreSrc));
  ok('S8 装扮页气泡颜色/天气/圆角点选真变了才落 system 行',
    /bub\.ta !== nv[\s\S]{0,220}给气泡换了个样子/.test(appSrc) &&
    /oldWx !== w[\s\S]{0,200}给气泡换了个样子/.test(appSrc) &&
    /bub\.radius !== nr[\s\S]{0,220}给气泡换了个样子/.test(appSrc));
  ok('S9 群编辑器群头像/我在群里的头像/群名/群昵称也落 system 行',
    /你换了群头像/.test(appSrc) && /你换了在群里的头像/.test(appSrc) &&
    /你把群名改成了「' \+ name \+ '」/.test(appSrc) && /你把自己的群昵称改成了/.test(appSrc));
  ok('S10 称呼变了 → 落 system「你把『联系人名』的称呼改成了『她』」',
    /gPick\.v !== oldGender[\s\S]{0,260}你把「' \+ before \+ '」的称呼/.test(saveBlock));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    if (!devPort) throw new Error('Chrome devtools did not start');
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(devPort, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(200);
    }
    const page = (list || []).find((t) => t.type === 'page');
    if (!page) throw new Error('No page target');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error('eval: ' + ((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const clearHello = async () => {
      for (let i = 0; i < 12; i++) {
        const n = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok') || h.querySelector('.hello-x'); if(b){b.click(); return true;} return false;})()`).catch(() => false);
        if (!n) break;
        await sleep(120);
      }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await clearHello();
    await sleep(300);
    await ev(`(function(){ try { localStorage.clear(); } catch (e) {} return 1; })()`);
    await send('Page.reload');
    for (let i = 0; i < 90; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) break;
      await sleep(150);
    }
    await clearHello();
    await sleep(300);

    const injectPick = await ev(`(function(){
      window.__pickAva = function(sel, b64){
        var bin = atob(b64), u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        var f = new File([u8], 'a.png', { type: 'image/png' });
        var dt = new DataTransfer(); dt.items.add(f);
        var inp = document.querySelector(sel);
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      };
      return typeof window.__pickAva;
    })()`);
    ok('测试注入选图助手', injectPick === 'function');
    const cid = await ev(`XZ.contactId()`);
    const beforeName = await ev(`XZ.contactName(XZ.contactId())`);
    await ev(`(function(){ XZ.push('me','先落一句，方便看顺序'); XZ.touch(); return 1; })()`);
    await sleep(200);

    console.log('\n[1] 编辑面板换 TA 头像 → 聊天落 system 行');
    await ev(`XZ.openContactEditor(${JSON.stringify(cid)})`);
    await sleep(500);
    ok('编辑面板打开', (await ev(`!!document.querySelector('#cdSave') && !!document.querySelector('#cdAva')`)) === true);
    const n0 = await ev(`(XZ.chat(${JSON.stringify(cid)}).msgs || []).length`);
    await ev(`window.__pickAva('#cdFile', ${JSON.stringify(PNG1)})`);
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('#cdAva img')`)) break;
      await sleep(150);
    }
    await sleep(200);
    await ev(`document.querySelector('#cdSave').click()`);
    await sleep(500);
    const r1 = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs || [];
      var last = ms[ms.length - 1] || null;
      return { n: ms.length, last: last ? { from: last.from, text: last.text } : null,
        ava: XZ.contact(${JSON.stringify(cid)}).avatar || '' };
    })()`);
    ok('TA 头像已存成新图（data:image）', /^data:image\//.test(r1.ava), r1.ava.slice(0, 30));
    ok('聊天多出一行 system：「你给「' + beforeName + '」换了一枚新头像」',
      r1.n === n0 + 1 && r1.last && r1.last.from === 'system' && r1.last.text === '你给「' + beforeName + '」换了一枚新头像',
      JSON.stringify(r1.last));

    console.log('\n[2] 只改 TA 昵称 → 落昵称 system 行（不是头像行）');
    await ev(`XZ.openContactEditor(${JSON.stringify(cid)})`);
    await sleep(400);
    const n1 = await ev(`(XZ.chat(${JSON.stringify(cid)}).msgs || []).length`);
    await ev(`(function(){ var i = document.querySelector('#cdName'); i.value = '改了个名'; return 1; })()`);
    await ev(`document.querySelector('#cdSave').click()`);
    await sleep(450);
    const r2 = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs || [];
      var last = ms[ms.length - 1] || null;
      return { n: ms.length, name: XZ.contactName(${JSON.stringify(cid)}),
        last: last ? { from: last.from, text: last.text } : null };
    })()`);
    ok('昵称已改', r2.name === '改了个名', r2.name);
    ok('多出一行 system「你把「旧名」的昵称换成了『改了个名』」且不是头像行',
      r2.n === n1 + 1 && r2.last && r2.last.from === 'system' &&
      r2.last.text === '你把「' + beforeName + '」的昵称换成了「改了个名」' && !/新头像/.test(r2.last.text),
      JSON.stringify(r2.last));

    console.log('\n[2b] 只改我的昵称 → 落「你把自己的昵称改成了『…』」');
    await ev(`XZ.openContactEditor(${JSON.stringify(cid)})`);
    await sleep(400);
    const n1b = await ev(`(XZ.chat(${JSON.stringify(cid)}).msgs || []).length`);
    await ev(`(function(){ var i = document.querySelector('#cdMeName'); i.value = '阿我'; return 1; })()`);
    await ev(`document.querySelector('#cdSave').click()`);
    await sleep(450);
    const r2b = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs || [];
      var last = ms[ms.length - 1] || null;
      return { n: ms.length, meName: (XZ.meOf(${JSON.stringify(cid)}) || {}).name,
        last: last ? { from: last.from, text: last.text } : null };
    })()`);
    ok('我的昵称已改', r2b.meName === '阿我', r2b.meName);
    ok('多出一行 system「你把自己的昵称改成了『阿我』」',
      r2b.n === n1b + 1 && r2b.last && r2b.last.from === 'system' && r2b.last.text === '你把自己的昵称改成了「阿我」',
      JSON.stringify(r2b.last));
    await ev(`(function(){ XZ.setContact(${JSON.stringify(cid)}, { name: ${JSON.stringify(beforeName)}, me: { name: '', avatar: XZ.meOf(${JSON.stringify(cid)}).avatar || '' } }); XZ.touch(); return 1; })()`);
    await sleep(200);

    console.log('\n[2c] 改称呼 → 落「你把『联系人名』的称呼改成了『她』」');
    await ev(`XZ.openContactEditor(${JSON.stringify(cid)})`);
    await sleep(400);
    const n1c = await ev(`(XZ.chat(${JSON.stringify(cid)}).msgs || []).length`);
    await ev(`document.querySelector('#cdGender [data-ta-gender="she"]').click(); document.querySelector('#cdSave').click()`);
    await sleep(450);
    const r2c = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs || [];
      var last = ms[ms.length - 1] || null;
      return { n: ms.length, gender: XZ.contact(${JSON.stringify(cid)}).gender,
        last: last ? { from: last.from, text: last.text } : null };
    })()`);
    ok('称呼已改成 she', r2c.gender === 'she', r2c.gender);
    ok('多出一行 system「你把『旧名』的称呼改成了『她』」',
      r2c.n === n1c + 1 && r2c.last && r2c.last.from === 'system' &&
      r2c.last.text === '你把「' + beforeName + '」的称呼改成了「她」', JSON.stringify(r2c.last));
    await ev(`(function(){ XZ.setContact(${JSON.stringify(cid)}, { gender: '' }); XZ.touch(); return 1; })()`);
    await sleep(200);

    console.log('\n[3] 编辑面板换我的头像 → 落 system「你换了一枚新头像」');
    await ev(`XZ.openContactEditor(${JSON.stringify(cid)})`);
    await sleep(450);
    const n2 = await ev(`(XZ.chat(${JSON.stringify(cid)}).msgs || []).length`);
    await ev(`window.__pickAva('#cdMeFile', ${JSON.stringify(PNG2)})`);
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('#cdMeAva img')`)) break;
      await sleep(150);
    }
    await sleep(200);
    await ev(`document.querySelector('#cdSave').click()`);
    await sleep(500);
    const r3 = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs || [];
      var last = ms[ms.length - 1] || null;
      var me = XZ.meOf(${JSON.stringify(cid)}) || {};
      return { n: ms.length, last: last ? { from: last.from, text: last.text } : null, ava: me.avatar || '' };
    })()`);
    ok('我的头像已存成新图（data:image）', /^data:image\//.test(r3.ava));
    ok('聊天多出一行 system「你换了一枚新头像」',
      r3.n === n2 + 1 && r3.last && r3.last.from === 'system' && r3.last.text === '你换了一枚新头像',
      JSON.stringify(r3.last));

    console.log('\n[4] 两处头像同时换 → 落两行（TA 头像在前，我的头像在后）');
    await ev(`XZ.openContactEditor(${JSON.stringify(cid)})`);
    await sleep(450);
    const n3 = await ev(`(XZ.chat(${JSON.stringify(cid)}).msgs || []).length`);
    await ev(`window.__pickAva('#cdFile', ${JSON.stringify(PNG2)})`);
    await ev(`window.__pickAva('#cdMeFile', ${JSON.stringify(PNG1)})`);
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('#cdAva img') && !!document.querySelector('#cdMeAva img')`)) break;
      await sleep(150);
    }
    await sleep(250);
    await ev(`document.querySelector('#cdSave').click()`);
    await sleep(550);
    const r4 = await ev(`(function(){
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs || [];
      var tail = ms.slice(-2).map(function(m){ return m.from + '|' + m.text; });
      return { n: ms.length, tail: tail };
    })()`);
    ok('消息多出两行且顺序/文案对',
      r4.n === n3 + 2 &&
      r4.tail[0] === 'system|你给「' + beforeName + '」换了一枚新头像' &&
      r4.tail[1] === 'system|你换了一枚新头像',
      JSON.stringify(r4.tail));

    console.log('\n[5] 聊天页可见这两行系统消息');
    await ev(`(function(){ XZ.closeSheet && XZ.closeSheet(); XZ.go('chuanxun'); return 1; })()`);
    await sleep(700);
    const domText = await ev(`(function(){ var el = document.querySelector('.cx'); return el ? el.innerText : ''; })()`);
    ok('聊天 DOM 里看得到「换了一枚新头像」', /换了一枚新头像/.test(domText));

    console.log('\n[6] 异常');
    ok('全程无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
