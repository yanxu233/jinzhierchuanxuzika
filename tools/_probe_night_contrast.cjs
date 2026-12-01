/* ===========================================================
   _probe_night_contrast.cjs — 夜间模式「颜色体检」（只读，不改任何文件）
   跑法：node tools/_probe_night_contrast.cjs            夜间全状态体检
         node tools/_probe_night_contrast.cjs --day      白天同跑一遍做对照
   量什么：
     A 低对比文字：前景色 vs 合成后的实际背景（逐级叠 alpha 到 --bg）。
       背景是渐变/照片的条目单独标 `grad`，不计入 FAIL（人眼看截图）。
     B 夜里的大亮块：合成背景亮度 > .45 且面积 > 12000px² 的块
       （夜里这种块最刺眼——多半是没跟着主题翻转的写死浅色，或白底实心大件）。
     C 带色相的中性件：文字色/底色/边框色 chroma = max-min ≥ 18 的元素，
       用来抓「夜里漏进来的彩色」；图片与内容色（谷子、头像、彩色贴纸）不在范围内。
   每张状态截一张图（_shots/night_audit2/）。
   退出码：有 A/B 类问题时 1。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8802, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-nightct2-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'night_audit2');
const VW = 430, VH = 920;
const DAY = process.argv.indexOf('--day') >= 0;
const ONLY = ((process.argv.find(a => a.indexOf('--only=') === 0) || '').slice(7));
const THEME = DAY ? 'glass' : 'night';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* 状态：hash 路由 / 就地动作 / 面板。
   act 是页面里跑的 JS（已经站在那个状态时执行），shot 是图名。 */
const STATES = [
  { k: 'home_msgs', hash: 'home', wait: 2200, act: `(function(){
      /* 已经种好的消息靠一次真路由往返重挂聊天页（push 本身不会重绘） */
      location.hash='#/cards'; setTimeout(function(){location.hash='#/home';},300); return 1;})()` },
  { k: 'cards', hash: 'cards' },
  { k: 'letter', hash: 'letter' },
  { k: 'divine', hash: 'divine' },
  { k: 'profile', hash: 'profile' },
  { k: 'glyph', hash: 'glyph' },
  { k: 'box', hash: 'box' },
  { k: 'cabinet', hash: 'cabinet' },
  { k: 'period', hash: 'period' },
  { k: 'settings', hash: 'settings' },
  { k: 'records', hash: 'records' },
  { k: 'appearance', hash: 'appearance' },
  { k: 'appearance_deco', hash: 'appearance', act: `(function(){var b=document.querySelector('#apTabs [data-tk="deco"]');if(b)b.click();return !!b;})()` },
  { k: 'ta_panel', hash: 'settings', act: `(function(){XZ.openTaPanel();return 1;})()` },
  { k: 'notify_panel', hash: 'settings', act: `(function(){XZ.openNotifySettings();return 1;})()` },
  { k: 'night_panel', hash: 'settings', act: `(function(){XZ.openNightPanel();return 1;})()` },
  { k: 'sound_panel', hash: 'settings', act: `(function(){XZ.openSoundSettings();return 1;})()` },
  { k: 'call_panel', hash: 'settings', act: `(function(){XZ.openCallSettings();return 1;})()` },
  { k: 'weather_panel', hash: 'settings', act: `(function(){XZ.openWeather();return 1;})()` },
  { k: 'bootpic_panel', hash: 'settings', act: `(function(){XZ.openBootPic();return 1;})()` },
  { k: 'lang_panel', hash: 'settings', act: `(function(){XZ.openLangPanel();return 1;})()` },
  { k: 'storage_panel', hash: 'settings', act: `(function(){XZ.openStorage();return 1;})()` },
  { k: 'version_panel', hash: 'settings', act: `(function(){XZ.openVersion();return 1;})()` },
  { k: 'screenfit_panel', hash: 'settings', act: `(function(){XZ.openScreenFit();return 1;})()` },
  { k: 'cardlib_panel', hash: 'settings', act: `(function(){XZ.openCardLib();return 1;})()` },
  { k: 'dllib_panel', hash: 'settings', act: `(function(){XZ.openDlLib();return 1;})()` },
  { k: 'search_panel', hash: 'home', act: `(function(){XZ.openChatSearch();return 1;})()` },
  { k: 'dailymsg_panel', hash: 'home', act: `(function(){XZ.openDailyMsg();return 1;})()` },
  { k: 'contact_editor', hash: 'home', act: `(function(){XZ.openContactEditor(null);return 1;})()` },
  { k: 'float_panel', hash: 'settings', act: `(function(){XZ.openChatFloatPanel();return 1;})()` },
  { k: 'toast', hash: 'settings', wait: 400, act: `(function(){XZ.toast('已存进字卡库了');return 1;})()` },
  /* 抽屉放最后：openDrawer 会压一层 drawer-ov，量完再开，免得盖住后面的页 */
  { k: 'drawer', hash: 'home', act: `(function(){XZ.openDrawer();return 1;})()` }
];

const AUDIT_FN = String.raw`
(function audit(){
  const vis = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    return true;
  };
  const pr = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s || '');
    if (!m) return null;
    const p = m[1].split(/[,\/\s]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] };
  };
  const comp = (fg, bg) => {
    const a = fg.a + bg.a * (1 - fg.a);
    if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    return {
      r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
      g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
      b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
      a: a
    };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); const hi = Math.max(l1, l2), lo = Math.min(l1, l2); return (hi + 0.05) / (lo + 0.05); };
  const chroma = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  const rootBg = (function(){
    let e = document.body, c = null;
    while (e) { const p = pr(getComputedStyle(e).backgroundColor); if (p && p.a > 0.98) { c = p; break; } e = e.parentElement; }
    if (!c) { const v = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); c = pr(v) || { r: 255, g: 255, b: 255, a: 1 }; }
    return c;
  })();
  /* 背景图分两类：url(...)＝照片/图片（没法用计算值合成，单独标 uncertain）；
     只有 gradient(...)＝装饰渐变（页面底光那类，很淡），按 background-color 合成近似。 */
  function bgOf(el, skipSelf) {
    const stack = [];
    let e = skipSelf ? el.parentElement : el, hasPhoto = false, hasGrad = false;
    while (e) {
      const cs = getComputedStyle(e);
      const bi = cs.backgroundImage || '';
      if (/url\(/.test(bi)) hasPhoto = true;
      else if (/gradient/.test(bi)) hasGrad = true;
      const p = pr(cs.backgroundColor);
      if (p && p.a > 0.001) stack.push(p);
      if (p && p.a > 0.98) break;
      e = e.parentElement;
    }
    let bg = { r: rootBg.r, g: rootBg.g, b: rootBg.b, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) bg = comp(stack[i], bg);
    return { c: bg, hasPhoto: hasPhoto, hasGrad: hasGrad };
  }
  const sel = (el) => {
    const bits = [];
    let e = el;
    for (let i = 0; i < 4 && e && e !== document.body; i++) {
      let s = e.tagName.toLowerCase();
      if (e.id) { s += '#' + e.id; bits.unshift(s); break; }
      const cls = (e.className && typeof e.className === 'string') ? e.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
      if (cls) s += '.' + cls;
      bits.unshift(s);
      e = e.parentElement;
    }
    return bits.join('>');
  };
  const inContent = (el) => !!(el.closest && el.closest('img,canvas,video,.stk,.cx-img,.box-art,.goods,.merch,.mav img,.cab-item,.gp-art,.dv-card,.bx-card,.atmo,.flakes,.snow,.wax,#boot'));
  const texts = [], grad = [], lights = [], chromas = [], lines = [], semi = [];
  const all = document.querySelectorAll('body *');
  for (const el of all) {
    if (!vis(el)) continue;
    let txt = '';
    for (const n of el.childNodes) if (n.nodeType === 3) txt += n.nodeValue;
    txt = txt.replace(/\s+/g, ' ').trim();
    if (txt.length && !(el.closest && el.closest('#boot'))) {
      const cs = getComputedStyle(el);
      const fgp = pr(cs.color);
      if (fgp && fgp.a > 0.05) {
        const b = bgOf(el, false);
        const fg = fgp.a < 0.999 ? comp(fgp, b.c) : fgp;
        const r = ratio(fg, b.c);
        const fs = parseFloat(cs.fontSize) || 14;
        const fw = parseInt(cs.fontWeight, 10) || 400;
        const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
        const need = large ? 3 : 4.5;
        const row = { sel: sel(el), txt: txt.slice(0, 24), r: +r.toFixed(2), need: need, fs: fs, fw: fw, fg: cs.color, bg: 'rgb(' + [b.c.r, b.c.g, b.c.b].map(x => Math.round(x)).join(',') + ')' };
        if (b.hasPhoto) grad.push(row);
        else if (r < need) texts.push(row);
      }
    }
    // B 亮块
    const rct = el.getBoundingClientRect();
    if (rct.width * rct.height > 2000 && !inContent(el)) {
      const cs = getComputedStyle(el);
      const p = pr(cs.backgroundColor);
      if (p && p.a > 0.45) {
        const b = bgOf(el, true);
        if (!b.hasPhoto) {
          const c = comp(p, b.c);
          const L = lum(c);
          if (L > 0.50) lights.push({ sel: sel(el), L: +L.toFixed(2), bg: cs.backgroundColor, w: Math.round(rct.width), h: Math.round(rct.height), a: +p.a.toFixed(2) });
        }
      }
    }
    // E 半透大面（夜里最容易「透出底下的字」的那一类；有 backdrop-filter 的玻璃件不算）
    if (!inContent(el)) {
      const cs2 = getComputedStyle(el);
      const bf = cs2.backdropFilter || cs2.webkitBackdropFilter || 'none';
      if (bf === 'none') {
        const p = pr(cs2.backgroundColor);
        if (p && p.a > 0.6 && p.a < 0.999 && rct.width * rct.height > 20000) {
          semi.push({ sel: sel(el), bg: cs2.backgroundColor, a: +p.a.toFixed(2), w: Math.round(rct.width), h: Math.round(rct.height) });
        }
      }
    }
    // D 夜里看不见的线：有边框、但边框合成色与自身底几乎同亮度
    if (!inContent(el)) {
      const cs = getComputedStyle(el);
      const bw = parseFloat(cs.borderTopWidth) || 0;
      const bc = pr(cs.borderTopColor);
      if (bw > 0 && bc && bc.a > 0.05) {
        const own = pr(cs.backgroundColor);
        const base = bgOf(el, true);
        const eb = own && own.a > 0.05 ? comp(own, base.c) : base.c;
        const bcv = comp(bc, eb);
        const dl = Math.abs(lum(bcv) - lum(eb));
        if (dl < 0.012 && !base.hasPhoto) lines.push({ sel: sel(el), bc: cs.borderTopColor, bg: 'rgb(' + [eb.r, eb.g, eb.b].map(x => Math.round(x)).join(','), dl: +dl.toFixed(3) });
      }
    }
    if (!inContent(el)) {
      const cs = getComputedStyle(el);
      const cand = [['color', cs.color], ['bg', cs.backgroundColor], ['border', cs.borderTopColor]];
      for (const [kind, raw] of cand) {
        const c = pr(raw);
        if (!c || c.a < 0.3) continue;
        const ch = chroma(c);
        if (ch >= 18 && lum(c) > 0.02) chromas.push({ sel: sel(el), kind: kind, c: raw, ch: Math.round(ch) });
      }
    }
  }
  const uniq = (arr, key) => { const m = new Map(); for (const x of arr) { const k = key(x); if (!m.has(k)) m.set(k, x); } return [...m.values()]; };
  texts.sort((a, b) => a.r - b.r);
  lights.sort((a, b) => b.L - a.L);
  const chromaUniq = uniq(chromas, x => x.c).sort((a, b) => b.ch - a.ch);
  return {
    theme: document.documentElement.getAttribute('data-theme'),
    hash: location.hash,
    views: document.querySelectorAll('.view').length,
    txtNodes: document.querySelectorAll('body *').length,
    nText: texts.length, texts: texts.slice(0, 24),
    nGrad: grad.length, grad: grad.filter(x => x.r < 3).slice(0, 6),
    lights: lights.slice(0, 12),
    nLines: lines.length, lines: uniq(lines, x => x.bc).slice(0, 10),
    semi: uniq(semi, x => x.sel).slice(0, 8),
    chromas: chromaUniq.slice(0, 14)
  };
})()
`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws, bad = 0;
  try {
    for (let i = 0; i < 100; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 100 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.text || '') + ' ' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 120; i++) { const ok = await ev(`typeof XZ==='object' && !!XZ.data && !!document.querySelector('.view')`); if (ok) break; await sleep(150); }
    await sleep(600);
    await ev(`(function(){try{XZ.data.settings.theme=${JSON.stringify(THEME)};XZ.applyTheme();}catch(e){}try{var b=document.getElementById('boot');if(b){b.classList.add('boot--out');b.style.display='none';}}catch(e){}try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide();}catch(e){}return document.documentElement.getAttribute('data-theme');})()`);
    /* 公告卡（.hello）会挡脸：进状态前先收掉 */
    await ev(`(function(){document.querySelectorAll('.hello,.toast,.xz-toast').forEach(function(e){e.remove();});return 1;})()`);
    /* 种一段聊天与几通记账，量具才量得到有数据的页（颜色不受影响，改的是有无） */
    await ev(`(function(){
      var c=XZ.chat((XZ.data&&XZ.data.activeChat)||'c0');
      c.msgs.length=0;
      var src=[['me','晚上好。今天风很大，窗缝里一直在响。'],['ta','听见了。我把窗关小一点，留一条缝给你。'],['me','好。你先别睡。'],['ta','嗯，不走。'],['system','你拍了拍 TA'],['me','明天早上叫我。'],['ta','叫。闹钟响之前我先说一句。'],['me','那你现在说。'],['ta','今晚的雾很轻，像有人把纸蒙在窗上。']];
      var now=Date.now();
      src.forEach(function(x,i){ c.msgs.push({id:'m'+i,from:x[0],text:x[1],t:now-(src.length-i)*7*60000}); });
      try{XZ.save&&XZ.save();}catch(e){}
      return c.msgs.length;})()`);
    await sleep(300);
    console.log('主题＝' + await ev('document.documentElement.getAttribute("data-theme")') + '  （' + THEME + '）\n');

    for (const st of STATES) {
      if (ONLY && ONLY.split(',').indexOf(st.k) < 0) continue;
      /* 每个状态都从聊天页干净起手：抽屉/弹层先走 API 收（别手拆 .drawer-ov，它盖住全屏） */
      await ev(`(function(){try{XZ.closeDrawer&&XZ.closeDrawer();}catch(e){}try{XZ.closeSheet&&XZ.closeSheet();}catch(e){}document.querySelectorAll('.hello,.toast,.xz-toast').forEach(function(e){e.remove();});location.hash='#/home';return 1;})()`);
      await sleep(900);
      await ev(`location.hash='#/${st.hash}'`);
      await sleep(1500);
      if (st.act) { try { await ev(st.act); } catch (e) { console.log('   (动作失败：' + e.message + ')'); } await sleep(st.wait || 1000); }
      await ev(`(function(){document.querySelectorAll('.hello').forEach(function(e){e.remove();});return 1;})()`);
      const res = await ev(AUDIT_FN);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      if (shot.result && shot.result.data) fs.writeFileSync(path.join(OUT, THEME + '_' + st.k + '.png'), Buffer.from(shot.result.data, 'base64'));
      const t = (res && res.texts) || [], l = (res && res.lights) || [], c = (res && res.chromas) || [], ln = (res && res.lines) || [], sm = (res && res.semi) || [];
      const line = (res ? res.nText : '?');
      console.log('▶ ' + st.k.padEnd(16) + ' hash=' + (res && res.hash) + ' views=' + (res && res.views) + ' 低对比 ' + line + ' ／ 亮块 ' + l.length + ' ／ 半透大面 ' + sm.length + ' ／ 彩色件 ' + c.length);
      for (const x of t) { console.log('   ✗ A ' + String(x.r).padStart(5) + ' < ' + x.need + '  ' + x.fs + 'px/' + x.fw + '  ' + x.fg + ' on ' + x.bg + '  「' + x.txt + '」  ' + x.sel); bad++; }
      for (const x of l) { console.log('   ○ B 亮块 L=' + x.L + '  ' + x.bg + '  ' + x.w + '×' + x.h + '  ' + x.sel); bad++; }
      for (const x of sm) console.log('   ▒ E 半透 ' + x.bg + '  ' + x.w + '×' + x.h + '  ' + x.sel);
      for (const x of ln) console.log('   ▭ D 线 ' + x.bc + ' 贴同亮度底 ' + x.bg + '  Δ' + x.dl + '  ' + x.sel);
      for (const x of c) console.log('   ◆ C ' + x.ch + '  ' + x.kind + ' ' + x.c + '  ' + x.sel);
      console.log('');
    }
  } catch (e) {
    console.log('异常：' + (e && e.message));
    bad++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log(bad ? '合计待看（A/B）：' + bad + ' 条' : '没有不合格项');
  process.exit(bad ? 1 : 0);
})();
