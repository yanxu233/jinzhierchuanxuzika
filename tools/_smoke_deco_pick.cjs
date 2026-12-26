/* ===========================================================
   _smoke_deco_pick.cjs — 装扮权限「现在换一样」可指定换哪一项（2026-12-26）
   用户：「让他现在换一样，无法指定换哪个位置 头像还是昵称还是其他」
   A 源码：指定卡 #dkPick 六枚 data-dk-item；点哪枚走 decoChange(cid, item) force 口；
     pickWhy 标灰（没开权限 / 池子不到两个）；CSS v534 在；边看边调抽屉也有下拉。
   B 运行期（自起静态服务，随机端口，430 宽）：
     六枚胶囊齐全、排在 hero 与三段条之间；点 TA 昵称只改名字不动别的、落对应系统行；
     点 TA 头像只换头像、点气泡只切方案、点我的昵称 / 我的头像 / 背景 各只动自己；
     关权限 / 池子只剩一张时对应胶囊标灰，点了不改也不落行、toast 说原因；
     320 宽不横溢；零异常。
   跑法：node tools/_smoke_deco_pick.cjs   （XZ_SERVE=dist 跑 dist 产物）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_DIR = path.join(__dirname, '..');
const rootDir = process.env.XZ_SERVE === 'dist' ? path.join(SRC_DIR, 'dist') : SRC_DIR;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-decopick-' + Date.now());
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(rootDir, p);
  if (fp.indexOf(rootDir) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});
process.on('exit', function () {
  try { srv && srv.close(); } catch (e) {}
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';

(async () => {
  console.log('=== 装扮权限「指定换哪一样」（' + (process.env.XZ_SERVE === 'dist' ? 'dist 产物' : '源码') + '） ===');
  const appSrc = fs.readFileSync(path.join(SRC_DIR, 'js/app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(SRC_DIR, 'css/muse-views.css'), 'utf8');
  console.log('\n[A] 源码');
  ok('A1 指定卡 #dkPick：六项 data-dk-item 齐全',
    /id="dkPick"[\s\S]{0,900}data-dk-item/.test(appSrc) &&
    /\['ava', 'TA 头像'\], \['nick', 'TA 昵称'\], \['meAva', '我的头像'\], \['meNick', '我的昵称'\]/.test(appSrc) &&
    /\['bub', '气泡'\], \['bg', '背景'\]/.test(appSrc));
  ok('A2 点胶囊走 XZ.decoChange(cid, item) force，只换那一项',
    /pickBox\.addEventListener\('click'[\s\S]{0,700}XZ\.decoChange\(cid, item\)/.test(appSrc));
  ok('A3 pickWhy：没开权限 / 池子不到两个标灰（off）并 toast 说清',
    /function pickWhy[\s\S]{0,800}还没开「允许[\s\S]{0,400}池子里还不到两个可选的/.test(appSrc) &&
    /classList\.toggle\('off', !!why\)/.test(appSrc) &&
    /XZ\.toast\('换不了：' \+ why\)/.test(appSrc));
  ok('A4 CSS v534：指定卡与胶囊（含关玻璃/夜档/标灰/窄屏）',
    /v534 · 装扮权限「指定换哪一样」/.test(cssSrc) &&
    /\.dk-pickc\{/.test(cssSrc) && /\.dk-pickc\.off\{opacity:\.42/.test(cssSrc) &&
    /html\[data-theme="night"\] \.dk-pickc\{/.test(cssSrc) &&
    /@media \(max-width:340px\)\{\s*\.dk-picks/.test(cssSrc));
  ok('A5 边看边调抽屉「装扮」段也有下拉 data-k="dkPick"，按选中项 force',
    /data-k="dkPick"[\s\S]{0,300}\['ava', 'TA 头像'\]/.test(appSrc) &&
    /var force = dkPick && dkPick\.value \? dkPick\.value : undefined;[\s\S]{0,120}XZ\.decoChange\(cid, force\)/.test(appSrc));

  await new Promise((res) => { srv.listen(0, '127.0.0.1', res); });
  const PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws; const errors = [];
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) {
      try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!CDP) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 60; i++) {
      try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const ed = m.params && m.params.exceptionDetails || {};
        errors.push((ed.exception && (ed.exception.description || ed.exception.value)) || ed.text || 'exception');
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`!!document.querySelector('.hello-ok')`)) { await sleep(350); break; } await sleep(150); }
    await ev(`(function(){var b=document.querySelector('.hello-ok'); if(b) b.click();})()`);
    for (let i = 0; i < 40; i++) { if (!(await ev(`!!document.querySelector('.hello-ok')`))) { await sleep(300); break; } await sleep(150); }
    await ev(`XZ.go('appearance')`); await sleep(750);
    await ev(`(function(){var b=document.querySelector('#apTabs [data-tk="deco"]');if(b)b.click();})()`);
    await sleep(700);

    console.log('\n[B] 指定卡外观与位置');
    const seed = await ev(`(async function(){
      var cid = XZ.contactId();
      var d = XZ.decoOf(cid);
      d.ava.on = true; d.ava.pool = [${JSON.stringify(PNG1)}, ${JSON.stringify(PNG2)}]; d.ava.at = '';
      d.meAva.on = true; d.meAva.pool = [${JSON.stringify(PNG1)}, ${JSON.stringify(PNG2)}]; d.meAva.at = '';
      d.nick.on = true; d.nick.pool = ['测试甲名', '测试乙名']; d.nick.at = '';
      d.meNick.on = true; d.meNick.pool = ['小甲', '小乙']; d.meNick.at = '';
      d.bg.on = true; d.bg.pool = [${JSON.stringify(PNG1)}, ${JSON.stringify(PNG2)}]; d.bg.at = '';
      d.bub.on = true;
      d.bub.pool = [{n:'方案一',css:'.msg-bubble{border-radius:8px}'},{n:'方案二',css:'.msg-bubble{border-radius:18px}'}];
      d.bub.at = -1;
      XZ.save(); XZ.touch();
      return cid;
    })()`);
    await sleep(500);
    const look = await ev(`(function(){
      var box = document.querySelector('#dkPick');
      var cs = box ? [].slice.call(box.querySelectorAll('.dk-pickc')) : [];
      var hero = document.querySelector('#dkWrap > .dk-hero');
      var bar = document.querySelector('#dkWrap > .pg-bar');
      var r = box ? box.getBoundingClientRect() : null;
      var hr = hero ? hero.getBoundingClientRect() : null;
      var br = bar ? bar.getBoundingClientRect() : null;
      return { n: cs.length, labels: cs.map(function(b){return b.textContent.trim()}).join(','),
        off: cs.filter(function(b){return b.classList.contains('off')}).length,
        hd: (box && box.querySelector('.dk-pickhd')) ? box.querySelector('.dk-pickhd').textContent.replace(/\s+/g,'') : '',
        afterHero: !!(r && hr && r.top >= hr.bottom - 1),
        beforeBar: !!(r && br && r.bottom <= br.top + 1),
        font: cs[0] ? parseFloat(getComputedStyle(cs[0]).fontSize) : 0 };
    })()`);
    ok('B1 六枚胶囊：TA 头像 / TA 昵称 / 我的头像 / 我的昵称 / 气泡 / 背景，全部可点',
      look.n === 6 && look.labels === 'TA 头像,TA 昵称,我的头像,我的昵称,气泡,背景' && look.off === 0, JSON.stringify(look));
    ok('B2 指定卡排在「他会自己换装扮」与三段条之间，标题写清只换那一样',
      look.afterHero && look.beforeBar && /指定换哪一样/.test(look.hd) && /只换那一样/.test(look.hd), look.hd);
    ok('B3 胶囊字号 ≥ 11px', look.font >= 11, 'font=' + look.font);

    const snap = async () => {
      return await ev(`(function(){
        var cid = XZ.contactId(), c = XZ.contact(cid), m = XZ.meOf(cid), d = XZ.decoOf(cid);
        var ms = XZ.chat(cid).msgs || [];
        var last = ms.length ? ms[ms.length - 1] : null;
        var t = document.querySelector('.toast-stack .toast:last-child');
        return { cid: cid, name: c.name || '', ava: c.avatar || '', meName: m.name || '', meAva: m.avatar || '',
          bgAt: d.bg.at || '', bubAt: d.bub.at, n: ms.length,
          last: last ? last.text : '', lastFrom: last ? last.from : '', toast: t ? t.textContent : '' };
      })()`);
    };
    const s0 = await snap();

    console.log('\n[C] 点哪一项只换那一样');
    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="nick"]');if(b)b.click();})()`);
    await sleep(600);
    const s1 = await snap();
    ok('C1 点「TA 昵称」只改名字（池里一句 + 系统行），头像/我的/背景/气泡都不动',
      s1.name !== s0.name && /测试[甲乙]名/.test(s1.name) && s1.ava === s0.ava &&
      s1.meName === s0.meName && s1.meAva === s0.meAva && s1.bgAt === s0.bgAt && s1.bubAt === s0.bubAt &&
      s1.lastFrom === 'system' && /把昵称换成了「/.test(s1.last) && /把昵称换成了/.test(s1.toast), JSON.stringify(s1));

    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="ava"]');if(b)b.click();})()`);
    await sleep(600);
    const s2 = await snap();
    ok('C2 点「TA 头像」只换头像（data:image），名字/别的都不动，落「换了一枚新头像」',
      s2.ava.indexOf('data:image') === 0 && s2.ava !== s0.ava && s2.name === s1.name &&
      s2.meAva === s1.meAva && s2.bgAt === s1.bgAt && s2.bubAt === s1.bubAt &&
      s2.lastFrom === 'system' && /换了一枚新头像/.test(s2.last) && /换了一枚新头像/.test(s2.toast), JSON.stringify(s2));

    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="bub"]');if(b)b.click();})()`);
    await sleep(600);
    const s3 = await snap();
    ok('C3 点「气泡」只切方案（bub.at -1 → 0/1），落「换了一套样式」，其余不动',
      (s3.bubAt === 0 || s3.bubAt === 1) && s3.bubAt !== s2.bubAt && s3.ava === s2.ava &&
      s3.name === s2.name && s3.meName === s2.meName && s3.bgAt === s2.bgAt &&
      s3.lastFrom === 'system' && /给气泡换了一套样式/.test(s3.last) && /气泡/.test(s3.toast), JSON.stringify(s3));

    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="meNick"]');if(b)b.click();})()`);
    await sleep(600);
    const s4 = await snap();
    ok('C4 点「我的昵称」只改我的昵称，落「把你的昵称改成了」',
      s4.meName !== s3.meName && /小[甲乙]/.test(s4.meName) && s4.name === s3.name &&
      s4.ava === s3.ava && s4.meAva === s3.meAva && s4.bgAt === s3.bgAt && s4.bubAt === s3.bubAt &&
      s4.lastFrom === 'system' && /把你的昵称改成了「/.test(s4.last) && /你的昵称改成了/.test(s4.toast), JSON.stringify(s4));

    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="meAva"]');if(b)b.click();})()`);
    await sleep(600);
    const s5 = await snap();
    ok('C5 点「我的头像」只换我的头像，落「给你换了一枚新头像」',
      s5.meAva.indexOf('data:image') === 0 && s5.meAva !== s0.meAva && s5.name === s4.name &&
      s5.ava === s4.ava && s5.bgAt === s4.bgAt && s5.bubAt === s4.bubAt &&
      s5.lastFrom === 'system' && /给你换了一枚新头像/.test(s5.last) && /给你换了一枚新头像/.test(s5.toast), JSON.stringify(s5));

    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="bg"]');if(b)b.click();})()`);
    await sleep(600);
    const s6 = await snap();
    ok('C6 点「背景」只换背景（bg.at 进池），落「给这场聊天换了张背景」',
      s6.bgAt !== '' && s6.bgAt !== s4.bgAt && s6.name === s5.name && s6.ava === s5.ava &&
      s6.meName === s5.meName && s6.meAva === s5.meAva && s6.bubAt === s5.bubAt &&
      s6.lastFrom === 'system' && /给这场聊天换了张背景/.test(s6.last) && /换了张背景/.test(s6.toast), JSON.stringify(s6));

    console.log('\n[D] 换不了的标灰并说清');
    await ev(`(function(){
      var cid = XZ.contactId(), d = XZ.decoOf(cid);
      d.nick.on = false; d.ava.pool = [${JSON.stringify(PNG1)}];
      XZ.save(); XZ.touch();
      return 1;
    })()`);
    await sleep(600);
    const dim = await ev(`(function(){
      function st(k){ var b=document.querySelector('#dkPick [data-dk-item="'+k+'"]');
        return b ? { off:b.classList.contains('off'), aria:b.getAttribute('aria-disabled'), title:b.title } : null; }
      return { nick: st('nick'), ava: st('ava'), bub: st('bub') };
    })()`);
    ok('D1 没开权限的「TA 昵称」与池子只剩一张的「TA 头像」标灰，可换的「气泡」不灰',
      dim.nick && dim.nick.off === true && dim.nick.aria === 'true' && /允许/.test(dim.nick.title) &&
      dim.ava && dim.ava.off === true && dim.ava.aria === 'true' && /不到两个/.test(dim.ava.title) &&
      dim.bub && dim.bub.off === false && dim.bub.aria === 'false', JSON.stringify(dim));
    const d0 = await snap();
    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="nick"]');if(b)b.click();})()`);
    await sleep(450);
    const d1 = await snap();
    ok('D2 点标灰项：不改名字、不落新行，toast 说清为什么换不了',
      d1.name === d0.name && d1.n === d0.n && /换不了/.test(d1.toast) && /允许/.test(d1.toast), JSON.stringify({ toast: d1.toast, n0: d0.n, n1: d1.n }));
    await ev(`(function(){var b=document.querySelector('#dkPick [data-dk-item="ava"]');if(b)b.click();})()`);
    await sleep(450);
    const d2 = await snap();
    ok('D3 点池子不足的头像项：头像不变、toast 说明池子不到两个',
      d2.ava === d1.ava && d2.n === d1.n && /换不了/.test(d2.toast) && /不到两个/.test(d2.toast), JSON.stringify({ toast: d2.toast }));
    /* 补审（2026-12-26）：「允许TA自己换」开关原来只 save 不重画，指定卡灰态停在旧权限上；
       现在换开关当场 refreshPick，不重开面板也能看到灰态变化。 */
    const tog = await ev(`(function(){
      var el = document.querySelector('#dkNickOn');
      if (!el) return null;
      el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true }));
      var b1 = document.querySelector('#dkPick [data-dk-item="nick"]');
      var s1 = { off: b1.classList.contains('off'), aria: b1.getAttribute('aria-disabled') };
      el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true }));
      var b2 = document.querySelector('#dkPick [data-dk-item="nick"]');
      var s2 = { off: b2.classList.contains('off'), aria: b2.getAttribute('aria-disabled') };
      return { on: s1, off: s2 };
    })()`);
    ok('D4 拨动「允许TA自己换」开关后，指定卡灰态当场跟着变（不用重开面板）',
      tog && tog.on.off === false && tog.on.aria === 'false' &&
      tog.off.off === true && tog.off.aria === 'true', JSON.stringify(tog));

    console.log('\n[E] 320 宽不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 800, deviceScaleFactor: 1, mobile: true });
    await sleep(400);
    const ov = await ev(`(function(){
      var box = document.querySelector('#dkPick');
      var cs = box ? box.querySelectorAll('.dk-pickc') : [];
      var bad = [];
      for (var i = 0; i < cs.length; i++) {
        var r = cs[i].getBoundingClientRect();
        if (r.right > document.documentElement.clientWidth + 1) bad.push(cs[i].textContent.trim());
      }
      var d = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth;
      return { doc: d, n: cs.length, bad: bad, boxW: box ? Math.round(box.getBoundingClientRect().width) : 0 };
    })()`);
    ok('E1 320 宽：六枚胶囊都在、不横溢、不出屏', ov.doc <= 1 && ov.n === 6 && ov.bad.length === 0, JSON.stringify(ov));

    console.log('\n[F] 边看边调抽屉 · 装扮段下拉');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await ev(`(function(){
      var cid = XZ.contactId(), d = XZ.decoOf(cid);
      d.nick.on = true; d.nick.pool = ['测试甲名', '测试乙名']; d.nick.at = '';
      d.ava.on = true; d.ava.pool = [${JSON.stringify(PNG1)}, ${JSON.stringify(PNG2)}];
      XZ.save(); XZ.touch();
      return 1;
    })()`);
    await sleep(400);
    await ev(`XZ.openLiveLook('deco')`);
    await sleep(800);
    const dockInfo = await ev(`(function(){
      var d = document.querySelector('#xzLiveDock');
      var sel = d ? d.querySelector('[data-k="dkPick"]') : null;
      return { dock: !!d, sec: !!(d && d.querySelector('[data-sb="deco"]')),
        opts: sel ? [].map.call(sel.options, function (o) { return o.value + ':' + o.textContent; }).join(',') : '' };
    })()`);
    ok('F1 抽屉「装扮」段有「换哪一样」下拉，7 项＝随机 + 六项',
      dockInfo.dock && dockInfo.sec &&
      dockInfo.opts === ':随机,ava:TA 头像,nick:TA 昵称,meAva:我的头像,meNick:我的昵称,bub:气泡,bg:背景',
      JSON.stringify(dockInfo));
    const bd0 = await snap();
    await ev(`(function(){
      var d = document.querySelector('#xzLiveDock');
      var sel = d.querySelector('[data-k="dkPick"]');
      sel.value = 'nick'; sel.dispatchEvent(new Event('change', { bubbles: true }));
      var b = d.querySelector('[data-k="dkTest"]'); if (b) b.click();
      return 1;
    })()`);
    await sleep(700);
    const bd1 = await snap();
    ok('F2 抽屉选「TA 昵称」点现在换一样：只改名字不换头像，落系统行并 toast 换好了',
      bd1.name !== bd0.name && /测试[甲乙]名/.test(bd1.name) && bd1.ava === bd0.ava &&
      bd1.lastFrom === 'system' && /把昵称换成了「/.test(bd1.last) && /换好了/.test(bd1.toast),
      JSON.stringify({ name0: bd0.name, name1: bd1.name, toast: bd1.toast }));
    const cfgAfter = await ev(`(function(){var c = XZ.decoCfg(); return { min: c.minMin, max: c.maxMin };})()`);
    ok('F3 下拉不吃数字框的 change 监听（间隔配置仍是 120~360）',
      cfgAfter.min === 120 && cfgAfter.max === 360, JSON.stringify(cfgAfter));

    console.log('\n[G] 异常');
    ok('G1 全程无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具中断  ' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e2) {}
    try { chrome.kill(); } catch (e2) {}
  }
  console.log('\n' + pass + ' PASS, ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
