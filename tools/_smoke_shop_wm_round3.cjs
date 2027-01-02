/* ===========================================================
   _smoke_shop_wm_round3.cjs — 商场／外卖第三轮七项（2027-01-02）
   跑法：node tools/_smoke_shop_wm_round3.cjs（自起 8843，不占 8766）
   支持 XZ_SERVE=dist、VW=320、NIGHT=1。

   S1~S7 静态 + 备份反向对照；R1 性能签名；R2 偏好提示；R3 照这单再点；
   R4 一起点拆账；R5 月度小账；R6 手绘小图；R7 窄屏/夜档不横溢；R8 零异常。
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
const BAK = path.join(SRC, '_backup', '20270102-shop-wm-round3');
const PORT = 8843;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shop-wm-r3-' + Date.now());
const VW = Number(process.env.VW || 430), VH = 920, NIGHT = !!process.env.NIGHT;
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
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
  const vs = read(path.join(ROOT, 'js/view-shop.js'));
  const sa = read(path.join(ROOT, 'js/shop-art.js'));
  const css = read(path.join(ROOT, 'css/muse-views.css'));
  const gpO = read(path.join(BAK, 'gift-panel.js'));
  const vcO = read(path.join(BAK, 'view-chuanxun.js'));
  const vsO = read(path.join(BAK, 'view-shop.js'));
  const saO = read(path.join(BAK, 'shop-art.js'));
  const cssO = read(path.join(BAK, 'muse-views.css'));

  if (!process.env.XZ_SERVE) {
    console.log('\n[0] 静态源码 + 备份反向对照');
    ok('S1 痕迹统计改签名缓存（现版有 / 备份无）',
      /gfSentSig/.test(gp) && /wmHistIndexCache/.test(vc) &&
      !/gfSentSig/.test(gpO) && !/wmHistIndexCache/.test(vcO));
    ok('S2 两块偏好提示与直达（现版有 / 备份无）',
      /shopPrefOf/.test(vs) && /shop-pref/.test(vs) && /jump:/.test(gp) &&
      /wmPrefHTML/.test(vc) && /wm-pref/.test(vc) && /\.shop-pref/.test(css) &&
      !/shopPrefOf/.test(vsO) && !/wmPrefHTML/.test(vcO) && !/\.shop-pref/.test(cssO));
    ok('S3 照这单再点（现版有 / 备份无）',
      /data-wmreorder/.test(vc) && /wm-reorder/.test(css) && !/data-wmreorder/.test(vcO));
    ok('S4 一起点拆账与月度小账（现版有 / 备份无）',
      /wm-split/.test(vc) && /openRpMonth/.test(vc) && /data-act="rp-month"/.test(vc) &&
      /\.wm-split/.test(css) && /\.rp-month-row/.test(css) &&
      !/wm-split/.test(vcO) && !/openRpMonth/.test(vcO));
    ok('S5 高频品类手绘小图（现版有 / 备份无）',
      /g_scarf: scarf/.test(sa) && /g_umb: umbrella/.test(sa) && /g_soup: soup/.test(sa) &&
      /g_coffee: coffee/.test(sa) && /g_milktea: milktea/.test(sa) &&
      !/g_scarf: scarf/.test(saO));
    ok('S6 320 窄屏收口在 v580（现版有 / 备份无）',
      /v580/.test(css) && /@media \(max-width:360px\)/.test(css.slice(css.indexOf('v580'))) &&
      !/v580/.test(cssO));
  } else {
    console.log('\n[0] dist 模式：跳过源码静态段，只跑运行期');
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
      await sleep(260);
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

    const seed = await ev(`(function(){
      var cid = XZ.contactId(), shops = XZ.takeoutShops();
      var s0 = null, it0 = null;
      shops.forEach(function(s){ if(!s0 && s.items.some(function(x){return x.tag && x.tag.indexOf('招牌')>=0;})) {
        s0 = s; it0 = s.items.filter(function(x){return x.tag && x.tag.indexOf('招牌')>=0;})[0];
      }});
      var d = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      d.giftNow = {}; d.giftNow[cid] = { ids: ['g_scarf'], at: Date.now(), by: 'me' };
      d.wishList = {}; d.wishList[cid] = [{ id:'wl_seed', gid:'g_scarf', name:'羊绒围巾', emoji:'🧣', fen:9900, cat:'日常', wish:'', ts:Date.now(), doneAt:0 }];
      d.gifts = {}; d.gifts[cid] = [
        { id:'gf_s1', side:'out', name:'一把伞', emoji:'☂️', wish:'', price:2990, t:Date.now()-7200000, replies:[] },
        { id:'gf_s2', side:'out', name:'一把伞', emoji:'☂️', wish:'', price:2990, t:Date.now()-3600000, replies:[] }
      ];
      d.takeout = {}; d.takeout[cid] = [{
        id:'wm_seed_r3', shopId:s0.id, shop:s0.name,
        items:[{ id:it0.id, name:it0.name, emoji:it0.emoji, fen:it0.fen, qty:1 }],
        fen:it0.fen, note:'少辣，放门口', by:'ta', to:'ta',
        placedAt:Date.now()-3600000, stepAt:[0,0,0], status:'arrived'
      }];
      if (${NIGHT ? 'true' : 'false'}) { d.settings = d.settings || {}; d.settings.theme = 'night'; }
      localStorage.setItem('xuzika-v1', JSON.stringify(d));
      return { cid:cid, shop0:s0.id, item0:it0.id, orders:1 };
    })()`);
    await nav();

    console.log('\n[R1] A1 缓存签名与筛选后痕迹仍正确');
    await click('.cx-nav:not(.cx-nav-pop) [data-act="gift"]');
    await click('#giftPanel [data-act="gf-page"]');
    await sleep(420);
    await type('#gfQ', '伞');
    await type('#gfQ', '');
    ok('连续筛选后「送过 2 次」仍正确', await ev(`(function(){var e=document.querySelector('.shop-item[data-gfid="g_umb"] .gi-trace');return !!e&&e.textContent==='送过 2 次';})()`));

    console.log('\n[R2] B2 两块页头偏好提示与直达');
    const prefShop = await ev(`(function(){var e=document.querySelector('.shop-pref');return e?e.textContent:'';})()`);
    ok('商场页头显示心愿册偏好', prefShop.indexOf('心愿册里记着 羊绒围巾') >= 0, prefShop);
    await click('.shop-pref');
    const jumped = await ev(`(function(){var e=document.querySelector('.shop-detail .gd-name');return e?e.textContent:'';})()`);
    ok('点偏好直达那件商品详情', jumped === '羊绒围巾', jumped);
    await ev(`location.hash = '#/home'`);
    await sleep(400);
    await click('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]');
    const prefWm = await ev(`(function(){var e=document.querySelector('#takeoutPanel .wm-pref');return e?e.textContent:'';})()`);
    ok('外卖页头显示 TA 请客与常点', prefWm.indexOf('TA 请过你 1 顿') >= 0 && prefWm.indexOf('常点') >= 0, prefWm);
    await click('#takeoutPanel .wm-pref');
    ok('点偏好切到常点店', await ev(`document.querySelector('#takeoutPanel [data-wmshop].on').getAttribute('data-wmshop') === ${JSON.stringify(seed.shop0)}`));

    console.log('\n[R3] B3 照这单再点（只回填购物车不下单）');
    await click('#takeoutPanel [data-act="wm-hist"]');
    const beforeOrders = await ev(`XZ.takeoutOf(XZ.contactId()).length`);
    await click('#takeoutPanel [data-wmreorder]');
    const reordered = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel'),sum=p.querySelector('.wm-sum');
      return {sum:sum?sum.textContent:'',shop:(p.querySelector('[data-wmshop].on')||{}).getAttribute('data-wmshop'),orders:XZ.takeoutOf(XZ.contactId()).length};
    })()`);
    ok('回填同店购物车且不新增订单', reordered.orders === beforeOrders && /共\s*1/.test(reordered.sum) && reordered.shop === seed.shop0, JSON.stringify(reordered));

    console.log('\n[R4] C4 一起点拆账预览');
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmto="both"]');if(b)b.click();return !!b;})()`);
    await sleep(180);
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmsidepick="ta"]');if(b)b.click();return !!b;})()`);
    await sleep(180);
    await click('#takeoutPanel [data-wmrow]');
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmsidepick="me"]');if(b)b.click();return !!b;})()`);
    await sleep(180);
    await click('#takeoutPanel [data-wmrow]');
    await click('#takeoutPanel [data-act="wm-check"]');
    const split = await ev(`(function(){var e=document.querySelector('#takeoutPanel .wm-split'),t=document.querySelector('#takeoutPanel .wm-total b');return {split:e?e.textContent:'',total:t?t.textContent:''};})()`);
    ok('结算页显示「你 X · TA Y」拆账且两边均非零',
      /你 ([1-9][0-9.]*) 元 · TA ([1-9][0-9.]*) 元/.test(split.split), JSON.stringify(split));
    await click('#takeoutPanel [data-act="wm-back"]');
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmto="ta"]');if(b)b.click();return !!b;})()`);
    await sleep(180);
    await click('#takeoutPanel [data-act="wm-check"]');
    ok('反向：非一起点不显示拆账', await ev(`!document.querySelector('#takeoutPanel .wm-split')`));

    console.log('\n[R5] C5 余额「这个月」小账');
    await ev(`location.hash = '#/home'`);
    await sleep(400);
    await click('.cx-nav:not(.cx-nav-pop) [data-act="rp"]');
    await click('#rpPanel [data-act="rp-edit"]');
    await click('[data-act="rp-month"]');
    const month = await ev(`(function(){var r=Array.from(document.querySelectorAll('.rp-month-row')).map(function(e){return e.textContent;});return {rows:r,foot:(document.querySelector('.rp-month-foot')||{}).textContent||''};})()`);
    ok('月度小账列出四类并计入本月种子', month.rows.length === 4 && /我送出的礼物2 件/.test(month.rows[0]) && /TA 请客1 单/.test(month.rows[2]), JSON.stringify(month));

    console.log('\n[R6] D6 高频品类手绘小图');
    await ev(`location.hash = '#/home'`);
    await sleep(400);
    await click('.cx-nav:not(.cx-nav-pop) [data-act="gift"]');
    await click('#giftPanel [data-act="gf-page"]');
    await sleep(420);
    const drawn = await ev(`(function(){var a=document.querySelector('.shop-item[data-gfid="g_scarf"] .shop-art-drawn svg'),b=document.querySelector('.shop-item[data-gfid="g_umb"] .shop-art-drawn svg'),c=document.querySelector('.shop-item[data-gfid="g_glove"] .shop-art-drawn');return {scarf:!!a,umb:!!b,glove:!!c};})()`);
    ok('羊绒围巾与伞走真图，反向手套仍 emoji', drawn.scarf && drawn.umb && !drawn.glove, JSON.stringify(drawn));

    console.log('\n[R7] D7 窄屏 / 夜档不横溢');
    if (!(await ev(`!!document.querySelector('.shop-item[data-gfid="g_umb"]')`))) {
      await ev(`(function(){if(!document.querySelector('[data-gfcat="日常"]')){var m=document.querySelector('[data-act="gf-more"]');if(m)m.click();}return true;})()`);
      await sleep(160);
      await click('[data-gfcat="日常"]');
    }
    const geo = await ev(`(function(){
      var sels=['.shop-feature','.shop-pref','.shop-item[data-gfid="g_scarf"]'],out={};
      sels.forEach(function(s){var e=document.querySelector(s);if(e)out[s]={sw:e.scrollWidth,cw:e.clientWidth,bg:getComputedStyle(e.querySelector('.gi-media')||e).backgroundColor};});
      out.vw=innerWidth;out.theme=document.documentElement.getAttribute('data-theme')||'day';
      var tr=document.querySelector('.shop-item[data-gfid="g_umb"] .gi-trace');
      out.umb=!!document.querySelector('.shop-item[data-gfid="g_umb"]');
      out.gifts=(XZ.giftsOf?XZ.giftsOf(XZ.contactId()):[]).length;
      out.trace=tr?getComputedStyle(tr).color:'';
      return out;
    })()`);
    const noOverflow = Object.keys(geo).filter(function(k){return geo[k] && typeof geo[k]==='object';}).every(function(k){return geo[k].sw <= geo[k].cw + 1;});
    ok('主卡／偏好条／商品格不横溢（VW=' + VW + '，' + geo.theme + '）', noOverflow, JSON.stringify(geo));
    if (NIGHT) ok('夜档朱红痕迹抬亮', geo.trace.indexOf('217, 138, 126') >= 0 || geo.trace === 'rgb(217, 138, 126)', geo.trace);

    console.log('\n[R8] 控制台');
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
