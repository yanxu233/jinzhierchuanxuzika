/* ===========================================================
   _smoke_shop_wm_fun.cjs — 商场／外卖「更有趣」四项（2027-01-02）
   跑法：node tools/_smoke_shop_wm_fun.cjs（自起 8842，不占 8766）
   支持 XZ_SERVE=dist 双跑。

   量这些：
   S1~S5 静态源码 + 备份反向对照（主次版式 / 软色与价格 / 手感动效 /
         账本痕迹 / 拆封过渡已有不重复）
   R1 商场「今日一荐」主卡与换一换、搜索时隐藏
   R2 品类软色图格与价格整数小数分层
   R3 商场「送过 N 次」痕迹与反向
   R4 外卖「今日招牌」横卡、+1 浮字/店牌数字、上次点过/TA 请过与反向
   R5 控制台零异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC = path.resolve(__dirname, '..');
const ROOT = process.env.XZ_SERVE ? path.resolve(SRC, process.env.XZ_SERVE) : SRC;
const BAK = path.join(SRC, '_backup', '20270102-shop-wm-fun');
const PORT = 8842;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shop-wm-fun-' + Date.now());
process.on('exit', function () {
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
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return ''; } };
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const gp = read(path.join(ROOT, 'js/gift-panel.js'));
  const vc = read(path.join(ROOT, 'js/view-chuanxun.js'));
  const sa = read(path.join(ROOT, 'js/shop-art.js'));
  const en = read(path.join(ROOT, 'js/lang-en.js'));
  const css = read(path.join(ROOT, 'css/muse-views.css'));
  const gpOld = read(path.join(BAK, 'gift-panel.js'));
  const vcOld = read(path.join(BAK, 'view-chuanxun.js'));
  const saOld = read(path.join(BAK, 'shop-art.js'));
  const cssOld = read(path.join(BAK, 'muse-views.css'));

  if (!process.env.XZ_SERVE) {
    console.log('\n[0] 静态源码 + 备份反向对照');
    ok('S1 今日一荐／今日招牌主次版式（现版有 / 备份无）',
      /shopFeatureHTML/.test(gp) && /data-gffeature/.test(gp) && /wmFeatureHTML/.test(vc) &&
      /\.shop-feature/.test(css) && /\.wm-feature/.test(css) &&
      !/shopFeatureHTML/.test(gpOld) && !/wmFeatureHTML/.test(vcOld) && !/\.shop-feature/.test(cssOld));
    ok('S2 品类软色与价格分层（现版有 / 备份无）',
      /XZ\.shopCatPalette/.test(sa) && /XZ\.shopCatStyle/.test(sa) &&
      /XZ\.shopCatStyle\(/.test(gp) && /gi-dec/.test(gp) && /wm-price-dec/.test(vc) &&
      /\.shop-panel \.shop-item \.gi-media\{background:var\(--gi-bg/.test(css) &&
      !/XZ\.shopCatPalette/.test(saOld) && !/--gi-bg/.test(gpOld) && !/\.gi-dec/.test(cssOld));
    ok('S3 按压回弹与 +1 浮字（现版有 / 备份无）',
      /function wmPlusFeedback/.test(vc) && /wm-plus1/.test(vc) &&
      /\.shop-panel \.shop-item:active\{transform:scale/.test(css) &&
      /prefers-reduced-motion/.test(css) && !/wmPlusFeedback/.test(vcOld) && !/\.wm-plus1/.test(cssOld));
    ok('S4 账本痕迹与英译（现版有 / 备份无）',
      /shopSentTally/.test(gp) && /gi-trace/.test(gp) &&
      /wmLastItemSet/.test(vc) && /wmTaTreats/.test(vc) && /wm-trace/.test(vc) && /wm-treat/.test(vc) &&
      /Given \$1 time\(s\)/.test(en) && !/shopSentTally/.test(gpOld) && !/wmLastItemSet/.test(vcOld));
    ok('S5 拆封过渡已有（两版都有，未重复改）',
      /is-unwrapping/.test(vc) && /gwBoxLift/.test(css) &&
      /is-unwrapping/.test(vcOld) && /gwBoxLift/.test(cssOld));
  } else {
    console.log('\n[0] dist 模式：跳过源码静态段（minify 会压函数名），只跑运行期');
  }

  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') +
          (d && d.exception && d.exception.description ? ' :: ' + String(d.exception.description).split('\n')[0] : ''));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    const click = async (sel) => { await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return !!e;})()`); await sleep(200); };
    const type = async (sel, text) => {
      await ev(`(function(){var i=document.querySelector(${JSON.stringify(sel)});if(!i)return false;i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
      await sleep(280);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    let token = '';
    const nav = async () => {
      token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + token + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000);
      if (!ready) throw new Error('页面没挂起来');
      await sleep(300);
      await ev(`(function(){['.confirm','.hello-card','#boot'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){e.remove();});});return true;})()`);
      await sleep(150);
    };
    await nav();
    await ev(`localStorage.clear();localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();

    /* 种子：今日一荐 g_scarf、送过两次一把伞、某店一条 TA 请过且含招牌菜的历史单 */
    const seed = await ev(`(function(){
      var cid = XZ.contactId(), shops = XZ.takeoutShops();
      var s0 = null, it0 = null;
      shops.forEach(function(s){ if(!s0 && s.items.some(function(x){return x.tag && x.tag.indexOf('招牌')>=0;})) {
        s0 = s; it0 = s.items.filter(function(x){return x.tag && x.tag.indexOf('招牌')>=0;})[0];
      }});
      var d = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      d.giftNow = {}; d.giftNow[cid] = { ids: ['g_scarf'], at: Date.now(), by: 'me' };
      d.gifts = {}; d.gifts[cid] = [
        { id: 'gf_s1', side: 'out', name: '一把伞', emoji: '☂️', wish: '', price: 2990, t: Date.now() - 7200000, replies: [] },
        { id: 'gf_s2', side: 'out', name: '一把伞', emoji: '☂️', wish: '', price: 2990, t: Date.now() - 3600000, replies: [] }
      ];
      d.takeout = {}; d.takeout[cid] = [{
        id: 'wm_seed_fun', shopId: s0.id, shop: s0.name,
        items: [{ id: it0.id, name: it0.name, emoji: it0.emoji, fen: it0.fen, qty: 1 }],
        fen: it0.fen, note: '', by: 'ta', to: 'ta',
        placedAt: Date.now() - 3600000, stepAt: [0, 0, 0], status: 'arrived'
      }];
      localStorage.setItem('xuzika-v1', JSON.stringify(d));
      return { cid: cid, shop0: s0.id, item0: it0.id };
    })()`);
    await nav();

    console.log('\n[R1] 商场「今日一荐」主卡与换一换');
    await click('.cx-nav:not(.cx-nav-pop) [data-act="gift"]');
    await click('#giftPanel [data-act="gf-page"]');
    await sleep(420);
    const feat = await ev(`(function(){var f=document.querySelector('.shop-feature');return {found:!!f,name:f?(f.querySelector('.sf-name')||{}).textContent:'',kicker:f?(f.querySelector('.sf-kicker')||{}).textContent:'',hasMore:!!(f&&f.querySelector('[data-act="gf-now"]'))};})()`);
    ok('分类条下出现今日一荐大卡', feat.found && feat.name.indexOf('围巾') >= 0 && feat.kicker === '今天适合送这个', JSON.stringify(feat));
    await click('.shop-feature .sf-more');
    ok('点「换一换」进现在正合适页', await ev(`!!document.querySelector('.gf-now')`));
    await ev(`location.hash = '#/home'`);
    await sleep(400);
    await click('.cx-nav:not(.cx-nav-pop) [data-act="gift"]');
    await click('#giftPanel [data-act="gf-page"]');
    await sleep(420);
    await type('#gfQ', '伞');
    ok('反向：搜索时今日一荐隐藏', await ev(`!document.querySelector('.shop-feature') && !!document.querySelector('.shop-item')`));
    await type('#gfQ', '');
    await click('.shop-feature');
    ok('点主卡主体进详情', await ev(`!!document.querySelector('.shop-detail')`));
    await ev(`location.hash = '#/home'`);
    await sleep(400);
    await click('.cx-nav:not(.cx-nav-pop) [data-act="gift"]');
    await click('#giftPanel [data-act="gf-page"]');
    await sleep(420);

    console.log('\n[R2] 品类软色与价格分层');
    const palette0 = await ev(`(function(){
      var a=document.querySelector('.shop-item[data-gfid="g_umb"]');
      return {ca:a?getComputedStyle(a.querySelector('.gi-media')).backgroundColor:'',
        price:a?a.querySelector('.gi-price').textContent:'',dec:a?(a.querySelector('.gi-dec')||{}).textContent:'',
        styleA:a?a.getAttribute('style'):''};
    })()`);
    await ev(`(function(){if(!document.querySelector('[data-gfcat="吃饭"]')){var m=document.querySelector('[data-act="gf-more"]');if(m)m.click();}return true;})()`);
    await sleep(160);
    await click('[data-gfcat="吃饭"]');
    const palette1 = await ev(`(function(){
      var b=document.querySelector('.shop-item[data-gfid="g_noodle"]');
      var ids=Array.from(document.querySelectorAll('.shop-item')).map(function(e){return e.getAttribute('data-gfid');});
      return {cb:b?getComputedStyle(b.querySelector('.gi-media')).backgroundColor:'',styleB:b?b.getAttribute('style'):'',ids:ids.slice(0,4)};
    })()`);
    const palette = Object.assign({}, palette0, palette1);
    ok('不同品类图格吃不同软色', palette.ca !== palette.cb && !!palette.cb && palette.styleA.indexOf('--gi-bg:') >= 0, JSON.stringify(palette));
    ok('价格分层且文本与 rpFen 一致', palette.dec === '.9' && palette.price === '29.9 元', JSON.stringify(palette));
    await click('[data-gfcat="日常"]');

    console.log('\n[R3] 商场「送过 N 次」痕迹与反向');
    const trace = await ev(`(function(){
      var a=document.querySelector('.shop-item[data-gfid="g_umb"] .gi-trace'),
          b=document.querySelector('.shop-item[data-gfid="g_scarf"] .gi-trace');
      return {have:a?a.textContent:'',other:!!b};
    })()`);
    ok('送过两次的商品带「送过 2 次」', trace.have === '送过 2 次', JSON.stringify(trace));
    ok('反向：没送过的商品不显示痕迹', trace.other === false);

    console.log('\n[R4] 外卖今日招牌 / +1 浮字 / 账本痕迹');
    await ev(`location.hash = '#/home'`);
    await sleep(400);
    await click('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]');
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmshop='+${JSON.stringify(JSON.stringify(seed.shop0))}+']');if(b)b.click();return !!b;})()`);
    await sleep(220);
    const wmFeat = await ev(`(function(){var f=document.querySelector('#takeoutPanel .wm-feature');return {found:!!f,kicker:f?(f.querySelector('.wf-kicker')||{}).textContent:'',add:!!(f&&f.querySelector('[data-wminc]'))};})()`);
    ok('店头下出现今日招牌横卡且可一键加菜', wmFeat.found && wmFeat.kicker === '今日招牌' && wmFeat.add, JSON.stringify(wmFeat));
    await click('#takeoutPanel .wm-feature .wf-add');
    const wmFx = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel'),plus=p.querySelector('.wm-plus1'),
          badge=p.querySelector('[data-wmshop='+${JSON.stringify(JSON.stringify(seed.shop0))}+'] .wm-shop-cart'),
          row=Array.from(p.querySelectorAll('.wm-item')).filter(function(r){return r.getAttribute('data-wmrow')===${JSON.stringify(seed.item0)};})[0];
      return {plus:!!plus,badge:badge?badge.textContent:'',pop:!!(badge&&badge.classList.contains('pop')),
        trace:row?(row.querySelector('.wm-trace')||{}).textContent:'',
        dec:row?(row.querySelector('.wm-price-dec')||{}).textContent:'',
        treat:!!p.querySelector('.wm-treat'),
        emojiBg:row?getComputedStyle(row.querySelector('.wm-emoji')).backgroundImage:''};
    })()`);
    ok('加菜触发 +1 浮字与店牌数字弹跳', wmFx.plus && wmFx.badge === '1' && wmFx.pop, JSON.stringify(wmFx));
    ok('「上次点过」与「TA 请过」都在', wmFx.trace === '上次点过' && wmFx.treat, JSON.stringify(wmFx));
    ok('菜品图格保留暖米渐变并吃店色且价格分层', wmFx.emojiBg.indexOf('linear-gradient') >= 0 && wmFx.emojiBg.indexOf('color(') >= 0 && (!wmFx.dec || wmFx.dec.indexOf('.') === 0), JSON.stringify(wmFx));
    await ev(`(function(){var s=${JSON.stringify(seed.shop0)};var b=Array.from(document.querySelectorAll('#takeoutPanel [data-wmshop]')).filter(function(x){return x.getAttribute('data-wmshop')!==s;})[0];if(b)b.click();return !!b;})()`);
    await sleep(220);
    ok('反向：无历史单的别店不显示账本痕迹', await ev(`!document.querySelector('#takeoutPanel .wm-trace') && !document.querySelector('#takeoutPanel .wm-treat')`));

    console.log('\n[R5] 控制台');
    ok('零异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n=== ' + pass + '/' + fail + ' ===');
  } catch (e) {
    console.error('量具中断：', e && e.stack || e);
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
