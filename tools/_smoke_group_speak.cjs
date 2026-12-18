/* ===========================================================
   _smoke_group_speak.cjs —— 群聊设置：按成员调「谁开口 / 等多久 / 几条」（2026-12-01）
   用户：「侧边栏缺少关于群聊里的联系人发消息概率相关的设置」。

   判据（带反向对照）：
     A 源码：groupBh 进 defaults/load 白名单、normGroupBh、groupMemberBh、
             pickSpeaker 掷签、planReply 第 4 参、抽屉行与面板函数都在
     B 抽屉：群聊里有「群聊设置」、没有「回复设置」；单聊反向
     C 面板：按在册成员逐行渲染；改一格只写这一位，摘要当场刷新
     D 行为：A=100/B=0 → 多轮全是 A；A=0/B=0 → 发了没人应；
             A=100/B=100 → 多轮两人都出现；@ 点名必回（不看概率）
     E 条数：planReply 吃这一位在本群的 bubbles
     F 持久与清洗：刷新还在；移出成员/删群后档跟着清

   用法：node tools/_smoke_group_speak.cjs   （自起静态服务，无需另开终端）
   =========================================================== */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8796;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-grpspeak-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' });
    res.end(d);
  });
});
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let DBG = 0;
const getJSON = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: DBG, path: p }, r => {
    let s = ''; r.on('data', d => s += d);
    r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});
let pass = 0, fail = 0;
function ok(n, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + n + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
  else { fail++; console.log('  FAIL  ' + n + (extra !== undefined ? '  → ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
}

(async () => {
  /* ---------- A. 源码静态 ---------- */
  console.log('\n[A] 源码口径');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const cxSrc = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  ok('defaults 有 groupBh', /groupBh:\s*\{\}/.test(coreSrc));
  /* 白名单是逐个键的一串字符串：并行线在 groupBh 前插过 voiceName，
     判据只认「同一串白名单里有 groupBh」，别钉死它前面紧挨着谁（2026-12-01）。
     用 'dlCustom' 认那一串（删人那串是 'dailylife', 'giftAutoDay'…，不会误命中）。 */
  ok('load 白名单带 groupBh', /'dlCustom'[\s\S]{0,1200}'groupBh'/.test(coreSrc));
  ok('normGroupBh 存在', /function normGroupBh/.test(coreSrc));
  ok('XZ.groupMemberBh 存在', /XZ\.groupMemberBh\s*=\s*function/.test(coreSrc));
  ok('pickSpeaker 按成员掷签', /groupMemberBh\(gid, mm\.id\)\.speakPct/.test(coreSrc));
  ok('planReply 收第 4 参 bh', /XZ\.planReply = function \(cap, cid, chat, bh\)/.test(coreSrc));
  ok('群聊计划带 grpNone', /grpNone/.test(cxSrc));
  ok('群主答沿用 planned.primary', /planned\.primary/.test(cxSrc));
  ok('抽屉有「群聊设置」行', /name: '群聊设置'/.test(appSrc));
  ok('XZ.openGroupChatSettings 存在', /XZ\.openGroupChatSettings\s*=\s*function/.test(appSrc));

  /* ---------- 起浏览器 ---------- */
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,1000', URL], { stdio: 'ignore' });

  let dp = 0;
  for (let i = 0; i < 80 && !dp; i++) {
    try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
    if (!dp) await sleep(150);
  }
  DBG = dp;
  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {}
    if (!page) await sleep(250);
  }
  if (!page) throw new Error('no target page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  let id = 0; const waits = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      const d = r.result.exceptionDetails;
      throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });

  /* 清档重开（量具专用；真机不受影响） */
  await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`).catch(() => {});
  await sleep(1600);
  for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`).catch(() => false)) break; await sleep(120); }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`).catch(() => {});
  await sleep(200);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);
  await ev(`window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message||e))});window.addEventListener('unhandledrejection',function(e){window.__errs.push('rej:'+String(e.reason&&e.reason.message||e.reason))});`);

  console.log('\n[0] 铺底：主字卡组 + 两位联系人 + 一个群');
  await ev(`(function(){
    var g = XZ.newGroup({ name: '群测卡', category: '主字卡', scope: 'public' });
    XZ.addCards(g.id, ['在的。', '嗯嗯你说。', '好呀好呀。', '我刚看到啦。', '这个不错诶。', '等一下哈。']);
    return g.id;
  })()`);
  const bId = await ev(`XZ.addContact({ name: '小乙', gender: 'she' }).id`);
  const gid = await ev(`XZ.addContact({ name: '测试群', kind: 'group', members: [
    { id: 'c0', name: '联系人' }, { id: ${JSON.stringify(bId)}, name: '小乙' }
  ] }).id`);
  const aId = 'c0';
  await ev(`(function(){
    var s = XZ.behaviorOf(${JSON.stringify(gid)});
    s.replyMin = 1; s.replyMax = 1; s.bubbles = 1;
    s.rnProb = 0; s.pokeProb = 0; s.quoteProb = 0; s.rcProb = 0;
    s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
    XZ.save(); return 1;
  })()`);
  await ev(`(function(){ XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'replyMin', 1);
    XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'replyMax', 1);
    XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(bId)}, 'replyMin', 1);
    XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(bId)}, 'replyMax', 1);
    XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'bubbles', 1);
    XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(bId)}, 'bubbles', 1);
    XZ.switchContact(${JSON.stringify(gid)}); return XZ.contactId(); })()`);
  ok('群已建好且在聊天页', gid && (await ev(`XZ.isGroup(XZ.contactId())`)) === true, gid);

  /* ---------- B. 抽屉二选一 ---------- */
  console.log('\n[B] 抽屉：群里「群聊设置」/ 单聊「回复设置」');
  await ev(`XZ.openDrawer('contacts')`); await sleep(350);
  ok('群聊里有「群聊设置」行', await ev(`!!document.querySelector('.drawer-item[data-k="grp"]')`));
  ok('群聊里没有「回复设置」行', !(await ev(`!!document.querySelector('.drawer-item[data-k="perm"]')`)));
  await ev(`document.querySelector('.drawer-item[data-k="grp"]').click()`); await sleep(450);
  const sheetTitle = await ev(`(document.querySelector('.sheet b')||{}).textContent || ''`);
  ok('点开是「群聊设置」面板', sheetTitle === '群聊设置', sheetTitle);
  ok('面板按在册成员逐行渲染（2 位）', (await ev(`document.querySelectorAll('.gsp-row').length`)) === 2);
  /* 改第一位：摊开 → 开口概率 0 → change 落盘 */
  const firstMid = await ev(`document.querySelector('.gsp-row').dataset.mid`);
  await ev(`document.querySelector('.gsp-hd').click()`); await sleep(150);
  await ev(`(function(){var r=document.querySelector('.gsp-row .gsp-pct'); r.value='0'; r.dispatchEvent(new Event('change',{bubbles:true})); return 1})()`);
  ok('改一位只写这一位（0）', (await ev(`XZ.data.groupBh[${JSON.stringify(gid)}][${JSON.stringify(firstMid)}].speakPct`)) === 0);
  const otherMid = firstMid === aId ? bId : aId;
  ok('另一位没被顺手写', (await ev(`XZ.groupMemberBh(${JSON.stringify(gid)}, ${JSON.stringify(otherMid)}).speakPct`)) === 100);
  ok('摘要当场刷新成 0%', /^0%/.test(await ev(`document.querySelector('.gsp-row .gsp-sum').textContent`)));
  await ev(`XZ.closeSheet()`); await sleep(200);

  await ev(`XZ.switchContact('c0')`); await sleep(300);
  await ev(`XZ.openDrawer('contacts')`); await sleep(350);
  ok('单聊里没有「群聊设置」行（反向）', !(await ev(`!!document.querySelector('.drawer-item[data-k="grp"]')`)));
  ok('单聊里「回复设置」还在（反向）', await ev(`!!document.querySelector('.drawer-item[data-k="perm"]')`));
  await ev(`XZ.closeDrawer()`); await sleep(200);

  /* ---------- D. 行为：按成员的开口概率 ---------- */
  console.log('\n[D] 群回话：按成员掷签');
  const taSince = t0 => ev(`XZ.chat(${JSON.stringify(gid)}).msgs.filter(function(m){return m.from==='ta'&&m.t>${t0}}).map(function(m){return m.sender||''})`);
  async function sendMsg(text) {
    return ev(`(function(){
      XZ.switchContact(${JSON.stringify(gid)});
      var i = document.querySelector('#cxInput');
      i.value = ${JSON.stringify(text)};
      i.dispatchEvent(new Event('input', { bubbles: true }));
      var b = document.querySelector('#cxSend');
      if (b) b.click();
      return !!b;
    })()`);
  }
  async function quietWait(ms) { await sleep(ms); }
  async function roundSenders(text, waitMs) {
    const t0 = Date.now();
    await sendMsg(text);
    await sleep(waitMs || 2600);
    return taSince(t0);
  }

  await ev(`XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'speakPct', 100);
            XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(bId)}, 'speakPct', 0);`);
  let allA = true, roundsA = 0;
  for (let i = 0; i < 4; i++) {
    const ss = await roundSenders('只让甲回 ' + i);
    if (ss.length) roundsA++;
    for (const s of ss) if (s !== aId) allA = false;
    await quietWait(500);
  }
  ok('A=100/B=0：有回话且全由 A 开口', roundsA >= 1 && allA, { roundsA, allA });

  await ev(`XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'speakPct', 0);
            XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(bId)}, 'speakPct', 0);`);
  const tQuiet = Date.now();
  await sendMsg('全都没中这一句');
  await sleep(2600);
  const quiet = await taSince(tQuiet);
  ok('A=0/B=0：这一轮没人应（一条都不落）', quiet.length === 0, quiet);

  await ev(`XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'speakPct', 100);
            XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(bId)}, 'speakPct', 100);`);
  const seen = {};
  for (let i = 0; i < 8; i++) {
    const ss = await roundSenders('两位都开 ' + i);
    ss.forEach(s => { if (s) seen[s] = 1; });
    await quietWait(400);
  }
  ok('A=100/B=100：多轮里两位都出现过', !!seen[aId] && !!seen[bId], Object.keys(seen));

  /* @ 点名：两位都 0 时点 A，A 仍要回 */
  await ev(`XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'speakPct', 0);
            XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(bId)}, 'speakPct', 0);`);
  const aName = await ev(`XZ.memberName(${JSON.stringify(gid)}, ${JSON.stringify(aId)})`);
  const tAt = Date.now();
  await sendMsg('@' + aName + ' 你在吗');
  let atSender = '';
  for (let i = 0; i < 20; i++) {
    const ss = await taSince(tAt);
    if (ss.length) { atSender = ss[0]; break; }
    await sleep(250);
  }
  ok('@ 点到的人必回、不看概率', atSender === aId, { atSender, aName });

  /* ---------- E. 条数吃这一位在本群的设置 ---------- */
  console.log('\n[E] 一次说几条');
  const bubA = await ev(`(function(){
    XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'bubbles', 1);
    var b = XZ.groupMemberBh(${JSON.stringify(gid)}, ${JSON.stringify(aId)});
    var maxLen = 0;
    for (var i = 0; i < 40; i++) {
      var p = XZ.planReply(0, ${JSON.stringify(aId)}, ${JSON.stringify(gid)}, b);
      if (p.length > maxLen) maxLen = p.length;
    }
    return { bubbles: b.bubbles, maxLen: maxLen };
  })()`);
  ok('bubbles=1 → planReply 最多 1 条', bubA.bubbles === 1 && bubA.maxLen <= 1, bubA);

  /* ---------- F. 持久与清洗 ---------- */
  console.log('\n[F] 刷新持久与清洗');
  await ev(`XZ.groupMemberSet(${JSON.stringify(gid)}, ${JSON.stringify(aId)}, 'speakPct', 42); XZ.save();`);
  await ev(`location.reload()`).catch(() => {});
  await sleep(1500);
  for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`).catch(() => false)) break; await sleep(120); }
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);
  ok('刷新后 groupBh 还在（42）', (await ev(`XZ.data.groupBh[${JSON.stringify(gid)}][${JSON.stringify(aId)}].speakPct`)) === 42);
  ok('刷新后 groupMemberBh 读到 42', (await ev(`XZ.groupMemberBh(${JSON.stringify(gid)}, ${JSON.stringify(aId)}).speakPct`)) === 42);

  const pruned = await ev(`(function(){
    XZ.setContact(${JSON.stringify(gid)}, { members: [{ id: ${JSON.stringify(aId)}, name: '联系人' }] });
    return !XZ.data.groupBh[${JSON.stringify(gid)}][${JSON.stringify(bId)}];
  })()`);
  ok('移出成员后他的档被清掉', pruned === true);
  const delPruned = await ev(`(function(){ XZ.delContact(${JSON.stringify(gid)}); return !XZ.data.groupBh[${JSON.stringify(gid)}]; })()`);
  ok('删群后整本被清掉', delPruned === true);

  const errs = await ev(`window.__errs || []`);
  ok('零异常', Array.isArray(errs) && errs.length === 0, errs);

  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  ws.close();
  srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('崩了：', e && e.stack || e); try { srv.close(); } catch (_) {} process.exit(2); });
