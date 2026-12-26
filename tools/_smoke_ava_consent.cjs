/* 序字卡 · 换头像的同意/拒绝/直接换上与强制邀请弹窗量具（2026-12-26）
   用户：「我给联系人换的头像没有显示是我换的；而且联系人给我换头像，我给联系人换头像，
          都没有触发同意或拒绝或直接更换上了，也没有触发强制弹窗那些概率事件。」
   守这些事：
   ① 你给联系人换头像（编辑面板上传 / 点「TA 的头像」池子缩略图）：
      50% 直接换上（系统行「你给「联系人」换了一枚新头像」）；
      50% 问 TA 一声——70% 同意（「联系人 同意了你换头像的邀请」）、
      30% 拒绝（「联系人 拒绝了你换头像的邀请，头像保持不变」，头像保持原样）。
   ② 联系人给你换头像（钟响换装 / 面板「现在让 TA 换一样」抽中 meAva / 点「我的头像」池子）：
      50% 弹强制邀请卡（必须点同意/拒绝；点遮罩 / Esc 不关）；
      50% 直接换上（「联系人 给你换了一枚新头像」）。
      同意→换上并落「你同意了联系人换头像的邀请」；拒绝→保持原样并落「你拒绝了联系人换头像的邀请」。
   ③ 自动化量具（navigator.webdriver）默认走「直接」，XZ._avaForce 可指定下一回结果。
   用法：node tools/_smoke_ava_consent.cjs（自起随机端口；XZ_ROOT=dist 走产物） */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const SRC = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ava-consent-' + Date.now());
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
const DPNG1 = 'data:image/png;base64,' + PNG1;
const DPNG2 = 'data:image/png;base64,' + PNG2;

(async () => {
  console.log('\n[0] 静态：概率与三档结果接线');
  const appSrc = fs.readFileSync(path.join(SRC, 'js/app.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(SRC, 'js/core.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(SRC, 'css/muse-views.css'), 'utf8');
  ok('S1 core: 两条概率常量 ×2（50% 触发 / 70% 同意）＋ webdriver 默认直接',
    /XZ\.AVA_INVITE_PCT = 50;/.test(coreSrc) && /XZ\.AVA_AGREE_PCT = 70;/.test(coreSrc) &&
    /navigator\.webdriver/.test(coreSrc) && /if \(wd\) return 'direct';/.test(coreSrc) &&
    /XZ\._avaForce = '';/.test(coreSrc));
  ok('S2 core: 你给 TA 换头像三档（直接/同意/拒绝）都在，且直接换写明是你给「TA」换的',
    /avaRoll\('meToTa'\)/.test(coreSrc) &&
    /拒绝了你换头像的邀请，头像保持不变/.test(coreSrc) &&
    /同意了你换头像的邀请/.test(coreSrc) &&
    /'你给「' \+ before \+ '」换了一枚新头像'/.test(coreSrc));
  ok('S3 core: TA 给你换头像（decoUse/decoChange）走 XZ.avaInvite 邀请卡，同意/拒绝都落行',
    /XZ\.avaInvite\(cid, data\)/.test(coreSrc) &&
    /你同意了' \+ before \+ '的换头像邀请/.test(coreSrc) &&
    /你拒绝了' \+ before \+ '的换头像邀请/.test(coreSrc) &&
    /XZ\._decoRefused = item/.test(coreSrc));
  ok('S4 app: XZ.avaInvite 强制弹窗（预览图 + 拒绝/同意、点遮罩不关、Esc 不替人答）',
    /XZ\.avaInvite = function \(cid, dataUrl\)/.test(appSrc) &&
    /box\.className = 'ava-invite'/.test(appSrc) && /data-r="0">拒 绝/.test(appSrc) && /data-r="1">同 意/.test(appSrc) &&
    /想给你换个头像/.test(appSrc) && /if \(e\.target === box\)/.test(appSrc) &&
    /var closer = function \(\) \{\};/.test(appSrc));
  ok('S5 app: 编辑面板上传 TA 头像走掷签（拒绝时把 avatar 还原成旧值）',
    /taAvaRoll = taAvaChanged && XZ\.avaRoll \? XZ\.avaRoll\('meToTa'\) : 'direct'/.test(appSrc) &&
    /var taAvaRefused = taAvaChanged && taAvaRoll === 'refuse';/.test(appSrc) &&
    /if \(taAvaRefused\) patch\.avatar = oldAva;/.test(appSrc) &&
    /XZ\.toast\(before \+ ' 不想换头像'\)/.test(appSrc));
  ok('S6 app/CSS: 邀请卡样式（玻璃/夜档）在',
    /\.ava-invite\{/.test(cssSrc) && /\.ava-invite-box\{/.test(cssSrc) &&
    /html\[data-glass="1"\] \.ava-invite-box\{/.test(cssSrc));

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

    await ev(`(function(){
      window.__pickAva = function(sel, b64){
        var bin = atob(b64), u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        var f = new File([u8], 'a.png', { type: 'image/png' });
        var dt = new DataTransfer(); dt.items.add(f);
        var inp = document.querySelector(sel);
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      };
      return 1;
    })()`);
    const cid = await ev(`XZ.contactId()`);
    const beforeName = await ev(`XZ.contactName(${JSON.stringify(cid)})`);
    const isWd = await ev(`navigator.webdriver === true`);
    ok('自动化环境 navigator.webdriver=true（默认走直接，不掷签）', isWd === true);

    const snap = () => ev(`(function(){
      var c = XZ.contact(${JSON.stringify(cid)});
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs || [];
      var last = ms.length ? ms[ms.length - 1] : null;
      var t = document.querySelector('.toast-stack .toast:last-child');
      return { ava: (c && c.avatar) || '', n: ms.length,
        last: last ? { from: last.from, text: last.text } : null,
        toast: t ? t.textContent : '' };
    })()`);
    const pickAndSave = async (b64) => {
      await ev(`XZ.openContactEditor(${JSON.stringify(cid)})`);
      await sleep(400);
      await ev(`window.__pickAva('#cdFile', ${JSON.stringify(b64)})`);
      for (let i = 0; i < 30; i++) {
        if (await ev(`!!document.querySelector('#cdAva img')`)) break;
        await sleep(120);
      }
      await sleep(150);
      await ev(`document.querySelector('#cdSave').click()`);
      await sleep(450);
    };

    console.log('\n[1] 编辑面板换 TA 头像：三档结果');
    const s0 = await snap();
    await ev(`XZ._avaForce = ''`);
    await pickAndSave(PNG1);
    const s1 = await snap();
    ok('直接换上（webdriver 默认）→ 头像变了 + 「你给「联系人」换了一枚新头像」',
      /^data:image\//.test(s1.ava) && s1.ava !== s0.ava && s1.n === s0.n + 1 &&
      s1.last && s1.last.from === 'system' && s1.last.text === '你给「' + beforeName + '」换了一枚新头像',
      JSON.stringify(s1));
    const ava1 = s1.ava;

    await ev(`XZ._avaForce = 'agree'`);
    await pickAndSave(PNG2);
    const s2 = await snap();
    ok('同意 → 头像换了 + 「联系人 同意了你换头像的邀请」',
      s2.ava !== ava1 && s2.n === s1.n + 1 &&
      s2.last && s2.last.from === 'system' && s2.last.text === beforeName + ' 同意了你换头像的邀请',
      JSON.stringify(s2));
    const ava2 = s2.ava;

    await ev(`XZ._avaForce = 'refuse'`);
    await pickAndSave(PNG1);
    const s3 = await snap();
    ok('拒绝 → 头像保持原样 + 「联系人 拒绝了你换头像的邀请，头像保持不变」+ toast',
      s3.ava === ava2 && s3.n === s2.n + 1 &&
      s3.last && s3.last.from === 'system' && s3.last.text === beforeName + ' 拒绝了你换头像的邀请，头像保持不变' &&
      /不想换头像/.test(s3.toast),
      JSON.stringify(s3));

    console.log('\n[2] 点「TA 的头像」池子缩略图：三档结果');
    const P2 = await ev(`(async function(){
      var cid = ${JSON.stringify(cid)};
      var d = XZ.decoOf(cid);
      d.ava.pool = []; d.ava.at = '';
      await XZ.decoPoolAdd(cid, 'ava', '${DPNG1}');
      await XZ.decoPoolAdd(cid, 'ava', '${DPNG2}');
      return { n: d.ava.pool.length };
    })()`);
    ok('池子备好两张', P2.n === 2, JSON.stringify(P2));
    await ev(`XZ._avaForce = 'refuse'`);
    const p2a = await ev(`(async function(){
      var cid = ${JSON.stringify(cid)}, d = XZ.decoOf(cid);
      var beforeAt = d.ava.at, beforeAva = XZ.contact(cid).avatar || '';
      await XZ.decoUse(cid, 'ava', 0);
      return { at: d.ava.at, beforeAt: beforeAt, ava: XZ.contact(cid).avatar || '', beforeAva: beforeAva };
    })()`);
    const p2as = await snap();
    ok('池子点 TA 头像 → 拒绝：头像与 at 都不动 + 拒绝行',
      p2a.ava === p2a.beforeAva && p2a.at === p2a.beforeAt &&
      p2as.last && p2as.last.text === beforeName + ' 拒绝了你换头像的邀请，头像保持不变',
      JSON.stringify(p2as.last));
    await ev(`XZ._avaForce = 'agree'`);
    const p2b = await ev(`(async function(){
      var cid = ${JSON.stringify(cid)}, d = XZ.decoOf(cid);
      var beforeAva = XZ.contact(cid).avatar || '';
      await XZ.decoUse(cid, 'ava', 0);
      return { ava: XZ.contact(cid).avatar || '', beforeAva: beforeAva };
    })()`);
    const p2bs = await snap();
    ok('池子点 TA 头像 → 同意：头像变了 + 同意行',
      p2b.ava !== p2b.beforeAva && p2bs.last && p2bs.last.text === beforeName + ' 同意了你换头像的邀请',
      JSON.stringify(p2bs.last));
    await ev(`XZ._avaForce = 'direct'`);
    const p2c = await ev(`(async function(){
      var cid = ${JSON.stringify(cid)};
      var beforeAva = XZ.contact(cid).avatar || '';
      await XZ.decoUse(cid, 'ava', 1);
      return { ava: XZ.contact(cid).avatar || '', beforeAva: beforeAva };
    })()`);
    const p2cs = await snap();
    ok('池子点 TA 头像 → 直接：头像变了 + 「你给「联系人」换了一枚新头像」',
      p2c.ava !== p2c.beforeAva && p2cs.last && p2cs.last.text === '你给「' + beforeName + '」换了一枚新头像',
      JSON.stringify(p2cs.last));

    console.log('\n[3] 联系人给你换头像：强制邀请弹窗（同意 / 拒绝）');
    await ev(`(async function(){
      var cid = ${JSON.stringify(cid)}, d = XZ.decoOf(cid);
      XZ.setContact(cid, { me: { name: '', avatar: '' } });
      d.meAva.pool = []; d.meAva.at = ''; d.meAva.on = true;
      await XZ.decoPoolAdd(cid, 'meAva', '${DPNG1}');
      await XZ.decoPoolAdd(cid, 'meAva', '${DPNG2}');
      XZ._avaForce = 'invite';
      window.__decp = XZ.decoChange(cid, 'meAva');
      return d.meAva.pool.length;
    })()`);
    let modal = null;
    for (let i = 0; i < 40; i++) {
      modal = await ev(`(function(){
        var el = document.querySelector('.ava-invite');
        if (!el) return null;
        return { title: (el.querySelector('h3') || {}).textContent || '',
          sub: (el.querySelector('.ava-invite-sub') || {}).textContent || '',
          img: (el.querySelector('.ava-invite-pv img') || {}).src || '',
          b0: (el.querySelector('[data-r="0"]') || {}).textContent || '',
          b1: (el.querySelector('[data-r="1"]') || {}).textContent || '' };
      })()`);
      if (modal) break;
      await sleep(120);
    }
    ok('弹出强制邀请卡（标题/预览图/拒绝/同意齐全）',
      !!modal && modal.title === beforeName + ' 想给你换个头像' && /^data:image\//.test(modal.img) &&
      /拒/.test(modal.b0) && /同/.test(modal.b1) && /立即换上新头像/.test(modal.sub),
      JSON.stringify(modal));
    await ev(`(function(){
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      var el = document.querySelector('.ava-invite'); if (el) el.click();
      return 1;
    })()`);
    await sleep(150);
    ok('Esc / 点遮罩都不关（必须点同意或拒绝）',
      (await ev(`!!document.querySelector('.ava-invite')`)) === true);
    const meBefore = await ev(`XZ.meOf(${JSON.stringify(cid)}).avatar || ''`);
    await ev(`document.querySelector('.ava-invite [data-r="1"]').click()`);
    await sleep(350);
    const g1 = await ev(`window.__decp`);
    const s4 = await snap();
    const meAfter1 = await ev(`XZ.meOf(${JSON.stringify(cid)}).avatar || ''`);
    ok('点同意 → 弹窗收起、我的头像换上、落「你同意了联系人换头像的邀请」',
      (await ev(`!!document.querySelector('.ava-invite')`)) === false && g1 === 'meAva' &&
      /^data:image\//.test(meAfter1) && meAfter1 !== meBefore &&
      s4.last && s4.last.from === 'system' && s4.last.text === '你同意了' + beforeName + '的换头像邀请',
      JSON.stringify({ g1: g1, last: s4.last }));

    await ev(`(function(){
      XZ._avaForce = 'invite';
      window.__decp2 = XZ.decoChange(${JSON.stringify(cid)}, 'meAva');
      return 1;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.ava-invite')`)) break;
      await sleep(120);
    }
    const meBefore2 = await ev(`XZ.meOf(${JSON.stringify(cid)}).avatar || ''`);
    await ev(`document.querySelector('.ava-invite [data-r="0"]').click()`);
    await sleep(350);
    const g2 = await ev(`window.__decp2`);
    const s5 = await snap();
    const meAfter2 = await ev(`XZ.meOf(${JSON.stringify(cid)}).avatar || ''`);
    ok('点拒绝 → 弹窗收起、我的头像不变、落「你拒绝了联系人换头像的邀请」',
      (await ev(`!!document.querySelector('.ava-invite')`)) === false && g2 === '' &&
      meAfter2 === meBefore2 &&
      s5.last && s5.last.from === 'system' && s5.last.text === '你拒绝了' + beforeName + '的换头像邀请',
      JSON.stringify({ g2: g2, last: s5.last }));

    console.log('\n[4] 联系人给你换头像：直接换上（50% 另一支）');
    await ev(`XZ._avaForce = ''`);
    const g3 = await ev(`(async function(){
      var me0 = XZ.meOf(${JSON.stringify(cid)}).avatar || '';
      var it = await XZ.decoChange(${JSON.stringify(cid)}, 'meAva');
      return { it: it, me0: me0, me1: XZ.meOf(${JSON.stringify(cid)}).avatar || '' };
    })()`);
    const s6 = await snap();
    ok('直接换上 → 我的头像变了 + 「联系人 给你换了一枚新头像」且不弹窗',
      g3.it === 'meAva' && g3.me1 !== g3.me0 &&
      s6.last && s6.last.from === 'system' && s6.last.text === beforeName + ' 给你换了一枚新头像' &&
      (await ev(`!!document.querySelector('.ava-invite')`)) === false,
      JSON.stringify({ g3: g3, last: s6.last }));

    console.log('\n[5] 点「我的头像」池子缩略图：弹邀请卡（同意 / 拒绝）');
    await ev(`(async function(){
      var cid = ${JSON.stringify(cid)}, d = XZ.decoOf(cid);
      XZ.setContact(cid, { me: { name: '', avatar: '' } });
      d.meAva.pool = []; d.meAva.at = '';
      await XZ.decoPoolAdd(cid, 'meAva', '${DPNG1}');
      await XZ.decoPoolAdd(cid, 'meAva', '${DPNG2}');
      XZ._avaForce = 'invite';
      window.__usep = XZ.decoUse(cid, 'meAva', 0);
      return 1;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.ava-invite')`)) break;
      await sleep(120);
    }
    await ev(`document.querySelector('.ava-invite [data-r="1"]').click()`);
    await sleep(350);
    const u1 = await ev(`window.__usep`);
    const meU1 = await ev(`XZ.meOf(${JSON.stringify(cid)}).avatar || ''`);
    const s7 = await snap();
    ok('池子点「我的头像」→ 同意：我的头像换上 + 「你同意了联系人换头像的邀请」',
      u1 === true && /^data:image\//.test(meU1) &&
      s7.last && s7.last.from === 'system' && s7.last.text === '你同意了' + beforeName + '的换头像邀请',
      JSON.stringify(s7.last));
    await ev(`(function(){
      XZ._avaForce = 'invite';
      window.__usep2 = XZ.decoUse(${JSON.stringify(cid)}, 'meAva', 1);
      return 1;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.ava-invite')`)) break;
      await sleep(120);
    }
    const meBefore3 = await ev(`XZ.meOf(${JSON.stringify(cid)}).avatar || ''`);
    await ev(`document.querySelector('.ava-invite [data-r="0"]').click()`);
    await sleep(350);
    const u2 = await ev(`window.__usep2`);
    const meU2 = await ev(`XZ.meOf(${JSON.stringify(cid)}).avatar || ''`);
    const s8 = await snap();
    ok('池子点「我的头像」→ 拒绝：我的头像不变 + 「你拒绝了联系人换头像的邀请」',
      u2 === true && meU2 === meBefore3 &&
      s8.last && s8.last.from === 'system' && s8.last.text === '你拒绝了' + beforeName + '的换头像邀请',
      JSON.stringify({ u2: u2, last: s8.last }));

    console.log('\n[6] 异常');
    ok('全程无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
