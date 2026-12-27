/* 序字卡 · 装扮/群聊定制改动留系统消息量具（2026-12-25）
   用户：「联系人给我换头像也没有系统消息，还有类似缺陷吗？」
   盘点所有「换了看得见的东西却没记录」的入口并钉死：
   A 装扮权限池子点选：昵称 / 我的昵称 / 背景换图与换回 / 气泡方案上墙与退回色板
     都要落 system 行（头像两条旧路仍在）。
   B 装扮权限气泡颜色 / 天气主题 / 圆角点选真变了才落「联系人 给气泡换了个样子」。
   C 群编辑器：群头像 / 我在群里的头像 / 群名 / 我的群昵称改了都落 system 行。
   D 零异常。
   用法：node tools/_smoke_custom_msgs.cjs（自起随机端口；XZ_ROOT=dist 走产物） */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-custom-msgs-' + Date.now());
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
  console.log('\n[0] 静态：同类入口都已接线');
  const appSrc = fs.readFileSync(path.join(SRC, 'js/app.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(SRC, 'js/core.js'), 'utf8');
  ok('S1 core: 池子点昵称/我的昵称落行（点 TA 昵称写明是你换的）',
    /你把「' \+ before \+ '」的昵称换成了「' \+ v \+ '」/.test(coreSrc) && /把你的昵称改成了「' \+ v \+ '」/.test(coreSrc));
  ok('S2 core: 池子点背景/气泡方案/退回色板落行',
    /给这场聊天换了张背景/.test(coreSrc) && /给气泡换了一套样式/.test(coreSrc) &&
    /给气泡换回了色板的样子/.test(coreSrc) && /把这场聊天的背景换回去了/.test(coreSrc));
  ok('S3 app: 气泡颜色/天气/圆角点选落行',
    /bub\.ta !== nv[\s\S]{0,220}给气泡换了个样子/.test(appSrc) &&
    /oldWx !== w[\s\S]{0,200}给气泡换了个样子/.test(appSrc) &&
    /bub\.radius !== nr[\s\S]{0,220}给气泡换了个样子/.test(appSrc));
  ok('S4 app: 群编辑器群头像/我的群头像/群名/群昵称落行',
    /你把群名改成了「' \+ name \+ '」/.test(appSrc) && /你把自己的群昵称改成了/.test(appSrc));
  const coreSrcDel = coreSrc;
  ok('S5 core: 删掉正在用的池子项（背景/气泡/头像）落回退系统行',
    /decoPoolDel = function[\s\S]{0,1600}给气泡换回了色板的样子/.test(coreSrc) &&
    /decoPoolDel = function[\s\S]{0,1800}把这场聊天的背景换回去了/.test(coreSrc) &&
    /decoPoolDel = function[\s\S]{0,2000}你把「' \+ before \+ '」的头像换回了默认/.test(coreSrc) &&
    /decoPoolDel = function[\s\S]{0,2100}你把自己的头像换回了默认/.test(coreSrc));
  const cssSrcMsg = fs.readFileSync(path.join(SRC, 'css/muse-views.css'), 'utf8');
  ok('S6 app/CSS: 群成员「单独设置」改为内嵌卡 #grCfgBox（不再嵌套 XZ.sheet）',
    /id="grCfgBox"/.test(appSrc) && !/XZ\.sheet\('单独设置/.test(appSrc) && /\.mp-cfgbox\{/.test(cssSrcMsg));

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

    const cid = await ev(`XZ.contactId()`);
    const beforeName = await ev(`XZ.contactName(XZ.contactId())`);

    console.log('\n[A] 装扮权限池子点选：昵称 / 我的昵称 / 背景 / 气泡方案');
    const A = await ev(`(async function(){
      var cid = XZ.contactId(), nm = XZ.contactName(cid);
      var d = XZ.decoOf(cid);
      function last(c){ var ms = XZ.chat(c).msgs || []; var m = ms[ms.length-1]; return m ? { from: m.from, text: m.text } : null; }
      async function snap(fn){ var n0 = (XZ.chat(cid).msgs||[]).length; await fn(); var ms = XZ.chat(cid).msgs||[]; return { n: ms.length - n0, last: last(cid) }; }
      var out = {};
      d.nick.pool = []; d.nick.at = '';
      var rn = await XZ.decoPoolAdd(cid, 'nick', '昵称甲');
      await XZ.touch();
      out.nick = await snap(function(){ return XZ.decoUse(cid, 'nick', 0); });
      d.meNick.pool = []; d.meNick.at = '';
      var rm = await XZ.decoPoolAdd(cid, 'meNick', '小名甲');
      await XZ.touch();
      out.meNick = await snap(function(){ return XZ.decoUse(cid, 'meNick', 0); });
      d.bg.pool = []; d.bg.at = '';
      await XZ.decoPoolAdd(cid, 'bg', ${JSON.stringify(PNG1)});
      await XZ.touch();
      out.bg = await snap(function(){ return XZ.decoUse(cid, 'bg', 0); });
      out.bgOff = await snap(function(){ return XZ.decoUse(cid, 'bg', -1); });
      d.bub.pool = []; d.bub.at = -1;
      await XZ.decoBubAdd(cid, '方案甲', '.msg-bubble{border-radius:22px}');
      await XZ.touch();
      out.bub = await snap(function(){ return XZ.decoUse(cid, 'bub', 0); });
      out.bubOff = await snap(function(){ return XZ.decoUse(cid, 'bub', -1); });
      return { out: out, nm: nm, nick: XZ.contact(cid).name, meNick: (XZ.meOf(cid)||{}).name, bgAt: d.bg.at, bubAt: d.bub.at };
    })()`);
    const ao = A.out || {};
    ok('点昵称缩略图 → 换名并落「你把「旧名」的昵称换成了『昵称甲』」',
      ao.nick && ao.nick.n === 1 && ao.nick.last && ao.nick.last.from === 'system' && ao.nick.last.text === '你把「' + A.nm + '」的昵称换成了「昵称甲」',
      JSON.stringify(ao.nick));
    ok('点我的昵称缩略图 → 落「昵称甲 把你的昵称改成了『小名甲』」',
      ao.meNick && ao.meNick.n === 1 && ao.meNick.last && ao.meNick.last.text === '昵称甲 把你的昵称改成了「小名甲」',
      JSON.stringify(ao.meNick));
    ok('点背景缩略图 → 落「… 给这场聊天换了张背景」',
      ao.bg && ao.bg.n === 1 && ao.bg.last && ao.bg.last.from === 'system' && /给这场聊天换了张背景$/.test(ao.bg.last.text),
      JSON.stringify(ao.bg));
    ok('点换回整站背景 → 落「… 把这场聊天的背景换回去了」',
      ao.bgOff && ao.bgOff.n === 1 && ao.bgOff.last && /把这场聊天的背景换回去了$/.test(ao.bgOff.last.text),
      JSON.stringify(ao.bgOff));
    ok('点气泡方案 → 落「… 给气泡换了一套样式」',
      ao.bub && ao.bub.n === 1 && ao.bub.last && /给气泡换了一套样式$/.test(ao.bub.last.text),
      JSON.stringify(ao.bub));
    ok('再点在用的方案退回色板 → 落「… 给气泡换回了色板的样子」',
      ao.bubOff && ao.bubOff.n === 1 && ao.bubOff.last && /给气泡换回了色板的样子$/.test(ao.bubOff.last.text),
      JSON.stringify(ao.bubOff));
    await ev(`(function(){ try { XZ.closeSheet && XZ.closeSheet(); } catch (e) {} return 1; })()`);
    await sleep(250);

    console.log('\n[A2] 删掉正在用的池子项 → 回退也落 system 行；删没在用的不落');
    const A2 = await ev(`(async function(){
      var cid = XZ.contactId();
      var d = XZ.decoOf(cid);
      function last(){ var ms = XZ.chat(cid).msgs||[]; var m = ms[ms.length-1]; return m ? { from: m.from, text: m.text } : null; }
      async function snap(fn){ var n0 = (XZ.chat(cid).msgs||[]).length; await fn(); var ms = XZ.chat(cid).msgs||[]; return { n: ms.length - n0, last: last() }; }
      var out = {};
      await XZ.decoUse(cid, 'bg', 0);
      out.bgDel = await snap(function(){ XZ.decoPoolDel(cid, 'bg', 0); });
      await XZ.decoUse(cid, 'bub', 0);
      out.bubDel = await snap(function(){ XZ.decoPoolDel(cid, 'bub', 0); });
      d.ava.pool = []; d.ava.at = '';
      await XZ.decoPoolAdd(cid, 'ava', ${JSON.stringify(PNG1)});
      await XZ.decoPoolAdd(cid, 'ava', ${JSON.stringify(PNG2)});
      await XZ.decoUse(cid, 'ava', 0);
      out.avaDel = await snap(function(){ XZ.decoPoolDel(cid, 'ava', 0); });
      out.avaDelOff = await snap(function(){ XZ.decoPoolDel(cid, 'ava', 0); });
      d.meAva.pool = []; d.meAva.at = '';
      await XZ.decoPoolAdd(cid, 'meAva', ${JSON.stringify(PNG1)});
      await XZ.decoUse(cid, 'meAva', 0);
      out.meDel = await snap(function(){ XZ.decoPoolDel(cid, 'meAva', 0); });
      return out;
    })()`);
    ok('删掉在用的背景 → 落「… 把这场聊天的背景换回去了」',
      A2.bgDel.n === 1 && A2.bgDel.last && /把这场聊天的背景换回去了$/.test(A2.bgDel.last.text), JSON.stringify(A2.bgDel));
    ok('删掉在用的气泡方案 → 落「… 给气泡换回了色板的样子」',
      A2.bubDel.n === 1 && A2.bubDel.last && /给气泡换回了色板的样子$/.test(A2.bubDel.last.text), JSON.stringify(A2.bubDel));
    ok('删掉在用的 TA 头像 → 落「你把「…」的头像换回了默认」',
      A2.avaDel.n === 1 && A2.avaDel.last && /^你把「.+」的头像换回了默认$/.test(A2.avaDel.last.text), JSON.stringify(A2.avaDel));
    ok('删掉没在用的头像 → 不落行', A2.avaDelOff.n === 0, JSON.stringify(A2.avaDelOff));
    ok('删掉在用的我的头像 → 落「你把自己的头像换回了默认」',
      A2.meDel.n === 1 && A2.meDel.last && /你把自己的头像换回了默认$/.test(A2.meDel.last.text), JSON.stringify(A2.meDel));

    console.log('\n[B] 装扮页气泡颜色 / 天气主题 / 圆角点选');
    await ev(`XZ.openDecoPanel()`);
    await sleep(600);
    // 切到「气泡与背景」段
    await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="bub"]'); if(b) b.click(); return 1;})()`);
    await sleep(350);
    const B = await ev(`(async function(){
      var cid = XZ.contactId(), nm = XZ.contactName(cid);
      function last(){ var ms = XZ.chat(cid).msgs||[]; var m = ms[ms.length-1]; return m ? { from: m.from, text: m.text } : null; }
      function count(){ return (XZ.chat(cid).msgs||[]).length; }
      var out = {};
      // 颜色：挑一枚与当前不同的
      var d = XZ.decoOf(cid); var oldTa = d.bub.ta;
      var chips = [].slice.call(document.querySelectorAll('#dkBubTa .dk-chip'));
      var pick = chips.filter(function(c){ return (Number(c.dataset.ta)||0) !== oldTa; })[0] || chips[0];
      var n0 = count(); if (pick) pick.click(); await new Promise(r=>setTimeout(r,120));
      out.color = { ch: count() - n0, last: last(), ta: XZ.decoOf(cid).bub.ta, old: oldTa };
      // 天气：挑一档与当前不同的
      var oldWx = XZ.decoOf(cid).bub.wx || 'off';
      var sws = [].slice.call(document.querySelectorAll('#dkWxStrip .dk-wxsw'));
      var w2 = sws.filter(function(s){ return (s.dataset.wx||'') !== oldWx; })[0];
      n0 = count(); if (w2) w2.click(); await new Promise(r=>setTimeout(r,120));
      out.wx = { ch: count() - n0, last: last(), wx: XZ.decoOf(cid).bub.wx, old: oldWx };
      // 圆角：挑一枚与当前不同的
      var oldRad = XZ.decoOf(cid).bub.radius;
      var rcs = [].slice.call(document.querySelectorAll('#dkBubRad .dk-chip'));
      var rc = rcs.filter(function(c){ return (Number(c.dataset.rad)||0) !== oldRad; })[0] || rcs[0];
      n0 = count(); if (rc) rc.click(); await new Promise(r=>setTimeout(r,120));
      out.rad = { ch: count() - n0, last: last(), rad: XZ.decoOf(cid).bub.radius, old: oldRad };
      return { out: out, nm: nm };
    })()`);
    ok('点气泡颜色 → 落「联系人 给气泡换了个样子」',
      B.out.color.ch === 1 && B.out.color.last && B.out.color.last.from === 'system' &&
      B.out.color.last.text === B.nm + ' 给气泡换了个样子' && B.out.color.ta !== B.out.color.old,
      JSON.stringify(B.out.color));
    ok('点天气主题 → 落「联系人 给气泡换了个样子」',
      B.out.wx.ch === 1 && B.out.wx.last && B.out.wx.last.text === B.nm + ' 给气泡换了个样子' &&
      B.out.wx.wx !== B.out.wx.old, JSON.stringify(B.out.wx));
    ok('点气泡圆角 → 落「联系人 给气泡换了个样子」',
      B.out.rad.ch === 1 && B.out.rad.last && B.out.rad.last.text === B.nm + ' 给气泡换了个样子' &&
      B.out.rad.rad !== B.out.rad.old, JSON.stringify(B.out.rad));
    await ev(`(function(){ try { XZ.closeSheet && XZ.closeSheet(); } catch (e) {} return 1; })()`);
    await sleep(300);

    console.log('\n[C] 群编辑器：群头像 / 我在群里的头像 / 群名 / 群昵称');
    const gid = await ev(`(function(){
      var g = XZ.addContact({ name: '测试群', kind: 'group', members: [{ id: XZ.contactId(), name: XZ.contactName(XZ.contactId()) }] });
      return g.id;
    })()`);
    ok('群建好了', !!gid, String(gid));
    await ev(`XZ.openGroupEditor(${JSON.stringify(gid)})`);
    await sleep(550);
    await ev(`(function(){
      window.__pickG = function(sel, b64){
        var bin = atob(b64), u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        var f = new File([u8], 'a.png', { type: 'image/png' });
        var dt = new DataTransfer(); dt.items.add(f);
        var inp = document.querySelector(sel);
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      };
      return typeof window.__pickG;
    })()`);
    const nG0 = await ev(`(XZ.chat(${JSON.stringify(gid)}).msgs || []).length`);
    await ev(`(function(){ var n=document.querySelector('#grName'); n.value='新群名'; var m=document.querySelector('#grMeName'); m.value='群里的我'; return 1; })()`);
    await ev(`window.__pickG('#grFile', ${JSON.stringify(PNG1)})`);
    await ev(`window.__pickG('#grMeFile', ${JSON.stringify(PNG2)})`);
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('#grAva img') && !!document.querySelector('#grMeAva img')`)) break;
      await sleep(150);
    }
    await sleep(250);
    await ev(`document.querySelector('#grSave').click()`);
    await sleep(600);
    const G = await ev(`(function(){
      var ms = (XZ.chat(${JSON.stringify(gid)}).msgs || []).slice(${nG0});
      return { n: ms.length, texts: ms.map(function(m){ return m.from + '|' + m.text; }),
        name: XZ.contactName(${JSON.stringify(gid)}),
        me: XZ.meOf(${JSON.stringify(gid)}) || {} };
    })()`);
    const texts = G.texts || [];
    ok('群名改了且落「你把群名改成了『新群名』」', G.name === '新群名' && texts.indexOf('system|你把群名改成了「新群名」') >= 0, JSON.stringify(texts));
    ok('群头像改了且落「你换了群头像」', texts.indexOf('system|你换了群头像') >= 0 && /^data:image\//.test(G.me.avatar || ''));
    ok('群里我的头像改了且落「你换了在群里的头像」', texts.indexOf('system|你换了在群里的头像') >= 0);
    ok('我的群昵称改了且落「你把自己的群昵称改成了『群里的我』」',
      G.me.name === '群里的我' && texts.indexOf('system|你把自己的群昵称改成了「群里的我」') >= 0, JSON.stringify(texts));
    ok('四条系统行都从 system 来、且不刷重复', G.n === 4, 'n=' + G.n);
    await ev(`(function(){ try { XZ.closeSheet && XZ.closeSheet(); } catch (e) {} return 1; })()`);
    await sleep(250);

    console.log('\n[C2] 群成员「单独设置」内嵌卡：不再关掉群编辑器，群内称呼落系统行');
    await ev(`XZ.openGroupEditor(${JSON.stringify(gid)})`);
    await sleep(500);
    const cfgClick = await ev(`(function(){ var b=document.querySelector('#grList .mp-cfg[data-cfg="${cid}"]'); if (b) { b.click(); return true; } return false; })()`);
    await sleep(350);
    const cfgOpen = await ev(`(function(){
      var box = document.querySelector('#grCfgBox');
      return { sheetStill: !!document.querySelector('#grSave'), boxShown: !!box && !box.hidden,
        inputs: !!document.querySelector('#mcNick') && !!document.querySelector('#mcVoice') && !!document.querySelector('#mcBh') };
    })()`);
    ok('点「设」打开内嵌小卡，群编辑器还在（#grSave 未消失）',
      cfgClick === true && cfgOpen.sheetStill === true && cfgOpen.boxShown === true && cfgOpen.inputs === true, JSON.stringify(cfgOpen));
    const nC2 = await ev(`(XZ.chat(${JSON.stringify(gid)}).msgs || []).length`);
    await ev(`(function(){ document.querySelector('#mcNick').value = '群里的联系人'; document.querySelector('#mcSave').click(); return 1; })()`);
    await sleep(350);
    const cfgSaved = await ev(`(function(){
      return { sheetStill: !!document.querySelector('#grSave'), boxHidden: document.querySelector('#grCfgBox') ? document.querySelector('#grCfgBox').hidden : null };
    })()`);
    ok('内嵌小卡「存下」后回到群编辑器（#grSave 仍在、小卡收起）',
      cfgSaved.sheetStill === true && cfgSaved.boxHidden === true, JSON.stringify(cfgSaved));
    await ev(`document.querySelector('#grSave').click()`);
    await sleep(600);
    const GC = await ev(`(function(){
      var ms = (XZ.chat(${JSON.stringify(gid)}).msgs || []).slice(${nC2});
      return { texts: ms.map(function(m){ return m.from + '|' + m.text; }),
        nick: XZ.memberName(${JSON.stringify(gid)}, ${JSON.stringify(cid)}) };
    })()`);
    ok('成员群内称呼改了并落「你把『昵称甲』在群里的称呼改成了『群里的联系人』」',
      GC.nick === '群里的联系人' && (GC.texts || []).indexOf('system|你把「昵称甲」在群里的称呼改成了「群里的联系人」') >= 0, JSON.stringify(GC));
    await ev(`(function(){ try { XZ.closeSheet && XZ.closeSheet(); } catch (e) {} return 1; })()`);
    await sleep(200);

    console.log('\n[D] 异常');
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
