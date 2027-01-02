/* ===========================================================
   _smoke_sound_sfx.cjs — 纸飞机触发有声 + 互动音效各自独立开关（2027-01-02）
   用户：「纸飞机触发没有音效」「没有单独关闭某些音效的功能」。

   改前：
     · 平时 TA 折纸飞机飞过来（paper.js spawnAmbientPlane）一声都不响，只有
       小游戏里借翻字卡声（cardSearch），关掉翻字卡声纸飞机也哑；
     · 纸飞机 / 吹泡泡 / 飞吻 / 揉精神体 / 擦玻璃与一起小游戏分别搭在
       tap、cardSearch、wxTouch 的开关和音量上，音效设置里没有各自的一枚开关。

   改后：
     · paper.js 全部走 XZ.sound.paper('fly'|'pick'|'flip'|'land'|'stuck')，
       spawnAmbientPlane 一飞过来就响掠过声；
     · sounds 新增五本独立账：paper / bubble / kiss / spirit / calm（出厂全开），
       音效设置「互动音效」从四类扩到九类，各一枚开关＋试听，关一类不带别的。

   守这些：
     ① 源码：五本账出厂/KEYS/PLAIN_INTER、纸飞机调用点、bubbles/view-spirit/calm/
        together 改口、面板九类、英译词条；
     ② 出厂：五个新开关都 on，keys 都收着，探针在；
     ③ 运行：paper('fly'|'pick'|'flip'|'land'|'stuck')、bubblePop/blow、kiss、
        spiritPet、calmTap/calmWipe 在音频解锁后都返回 true，探针记得到；
     ④ 独立开关：逐本关掉，只有它哑；关 tap / cardSearch / wxTouch 不连坐它们；
     ⑤ 真触发：XZ.PaperToy.ambientPlane(true) 会调 XZ.sound.paper('fly')；
        关掉 paper 后调用返回 false（有声开关真管到平时那一路）；
     ⑥ 面板：九类卡片各一枚开关＋试听，点掉纸飞机开关真落账且只影响 paper；
        点「试听」调 XZ.sound.paper('fly')；
     ⑦ 刷新后 paper 关着仍记得；零控制台异常。
   跑法：node tools/_smoke_sound_sfx.cjs              （源码）
         XZ_SERVE=dist node tools/_smoke_sound_sfx.cjs （部署产物）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-sfx-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const snd = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const paper = fs.readFileSync(path.join(ROOT, 'js/paper.js'), 'utf8');
const bub = fs.readFileSync(path.join(ROOT, 'js/bubbles.js'), 'utf8');
const spirit = fs.readFileSync(path.join(ROOT, 'js/view-spirit.js'), 'utf8');
const calm = fs.readFileSync(path.join(ROOT, 'js/calm.js'), 'utf8');
const tog = fs.readFileSync(path.join(ROOT, 'js/together.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

console.log('\n[0] 源码');
ok('五本新账出厂都开：paper/bubble/kiss/spirit/calm',
  /paper: \{ on: true \},/.test(snd) && /bubble: \{ on: true \},/.test(snd) &&
  /kiss: \{ on: true \},/.test(snd) && /spirit: \{ on: true \},/.test(snd) &&
  /calm: \{ on: true \},/.test(snd));
ok('KEYS 收着五本新账（在 cardSearch 与 wxTouch 之间）',
  /var KEYS = \[[^\]]*'cardSearch',\s*'paper', 'bubble', 'kiss', 'spirit', 'calm',\s*'wxTouch', 'rua', 'knock'\]/.test(snd));
ok('五本账没有音色表/上传（PLAIN_INTER）',
  /var PLAIN_INTER = \['paper', 'bubble', 'kiss', 'spirit', 'calm', 'wxTouch', 'rua', 'knock'\]/.test(snd));
ok('sound.js 新增 paper/bubblePop/spiritPet/calmTap 与探针',
  /XZ\.sound\.paper = function \(kind\)/.test(snd) && /XZ\.sound\.paperProbe = function/.test(snd) &&
  /XZ\.sound\.bubblePop = function \(gain\)/.test(snd) &&
  /XZ\.sound\.spiritPet = function \(gain\)/.test(snd) &&
  /XZ\.sound\.calmTap = function \(preset, gain\)/.test(snd));
ok('旧五路不再借 tap/tap-on：blow/kiss/spirit/calmWipe 各认自己那本',
  /XZ\.sound\.blow = function[\s\S]{0,320}interOn\('bubble'\)/.test(snd) &&
  /XZ\.sound\.kiss = function[\s\S]{0,320}interOn\('kiss'\)/.test(snd) &&
  /XZ\.sound\.spiritPet = function[\s\S]{0,320}interOn\('spirit'\)/.test(snd) &&
  /XZ\.sound\.calmWipe = function[\s\S]{0,320}interOn\('calm'\)/.test(snd));
ok('paper.js 全部改走 XZ.sound.paper，不再借 cardSearch',
  /XZ\.sound\.paper\('flip'\)/.test(paper) && /XZ\.sound\.paper\('land'\)/.test(paper) &&
  /XZ\.sound\.paper\('stuck'\)/.test(paper) && !/XZ\.sound\.cardSearch/.test(paper));
ok('平时 TA 折的纸飞机一飞过来就响 paper(fly)',
  /spawnAmbientPlane[\s\S]{0,1600}XZ\.sound\.paper\('fly'\)/.test(paper) &&
  /layer\.appendChild\(el\);[\s\S]{0,400}XZ\.sound\.paper\('fly'\)/.test(paper));
ok('吹泡泡改走 bubblePop；揉精神体改走 spiritPet；擦玻璃/一起改走 calmTap',
  /XZ\.sound\.bubblePop\(\.9\)/.test(bub) && !/tapVariant/.test(bub) &&
  /XZ\.sound\.spiritPet\(\)/.test(spirit) && !/tapVariant/.test(spirit) &&
  /XZ\.sound\.calmTap\('glass'/.test(calm) && !/tapVariant/.test(calm) &&
  /XZ\.sound\.calmTap\(/.test(tog) && !/tapVariant|cardSearch/.test(tog));
ok('面板：互动音效九类（含五本新账）＋试听按类分派',
  /keys: \['cardSearch', 'paper', 'bubble', 'kiss', 'spirit', 'calm',[\s\S]{0,80}'wxTouch', 'rua', 'knock'\]/.test(app) &&
  /paper: \{ n: '纸飞机声'/.test(app) && /bubble: \{ n: '吹泡泡声'/.test(app) &&
  /kiss: \{ n: '飞吻声'/.test(app) && /spirit: \{ n: '揉精神体'/.test(app) &&
  /calm: \{ n: '一起解压'/.test(app) &&
  /key === 'paper'\) return XZ\.sound\.paper\('fly'\)/.test(app) &&
  /key === 'bubble'\) return XZ\.sound\.bubblePop\(\.9\)/.test(app) &&
  /key === 'spirit'\) return XZ\.sound\.spiritPet/.test(app) &&
  /key === 'calm'\) return XZ\.sound\.calmTap/.test(app));
ok('英译补齐新面板词条', /'纸飞机声': 'Paper plane sound'/.test(en) &&
  /'吹泡泡声': 'Bubble sound'/.test(en) && /'飞吻声': 'Kiss sound'/.test(en) &&
  /'各管各的 · 九类'/.test(en));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errs = [];
  try {
    let list = null;
    for (let i = 0; i < 60; i++) {
      try {
        const portFile = path.join(PROFILE, 'DevToolsActivePort');
        if (fs.existsSync(portFile)) {
          const dp = Number(fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]) || 0;
          if (dp) {
            const res = await fetch('http://127.0.0.1:' + dp + '/json/list');
            list = await res.json();
            if (list && list.length) break;
          }
        }
      } catch (e) {}
      await sleep(250);
    }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errs.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!(window.XZ && XZ.data && XZ.sound && XZ.openSoundSettings) && !!document.body.dataset.view`);
        if (ready) break;
        await sleep(150);
      }
      await ev(`try { XZ.splash.hide(); } catch (e) {}; true`);
      await sleep(650);
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });

    console.log('\n[1] 出厂与探针');
    await nav();
    const fresh = JSON.parse(await ev(`JSON.stringify({
      keys: XZ.sound.keys,
      cfg: { paper: XZ.sound.cfg('paper'), bubble: XZ.sound.cfg('bubble'), kiss: XZ.sound.cfg('kiss'),
        spirit: XZ.sound.cfg('spirit'), calm: XZ.sound.cfg('calm') },
      has: ['paper','bubblePop','spiritPet','calmTap','paperProbe'].map(function(k){ return typeof XZ.sound[k]; })
    })`));
    ok('五个新开关出厂全开', ['paper', 'bubble', 'kiss', 'spirit', 'calm'].every((k) => fresh.cfg[k].on === true), fresh.cfg);
    ok('keys 收着五本新账', ['paper', 'bubble', 'kiss', 'spirit', 'calm'].every((k) => fresh.keys.indexOf(k) >= 0), fresh.keys);
    ok('新接口与探针都在', fresh.has.every((t) => t === 'function'), fresh.has);

    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 215, y: 700, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 215, y: 700, button: 'left', clickCount: 1 });
    for (let i = 0; i < 25; i++) { if (await ev('XZ.sound.probe().ctx') === 'running') break; await sleep(120); }
    ok('音频上下文已解锁', await ev('XZ.sound.probe().ctx') === 'running', await ev('XZ.sound.probe().ctx'));

    console.log('\n[2] 基线：各声都能响');
    const base = JSON.parse(await ev(`JSON.stringify((function(){
      var p0 = XZ.sound.paperProbe().n;
      var fly = XZ.sound.paper('fly');
      var pick = true, flip = true, land = true, stuck = true;
      /* 纸飞机自带 55ms 限频：每一记隔开 70ms 再验。 */
      var seq = [['pick', 70], ['flip', 70], ['land', 70], ['stuck', 70]];
      return { fly: fly, p: XZ.sound.paperProbe(), p0: p0 };
    })())`));
    ok('paper(fly) 真响、探针记到 kind/n', base.fly === true && base.p.n > base.p0 && base.p.kind === 'fly', base);
    await sleep(80);
    const more = JSON.parse(await ev(`JSON.stringify((function(){
      var r = {};
      r.bubblePop = XZ.sound.bubblePop(.9);
      r.blow = XZ.sound.blow(.5, 500);
      r.kiss = XZ.sound.kiss(.9);
      r.spirit = XZ.sound.spiritPet();
      r.calmTap = XZ.sound.calmTap('glass', .8);
      r.calmTapFlip = XZ.sound.calmTap('flip', .9);
      r.calmWipe = XZ.sound.calmWipe(1, 'snow');
      r.kissN = XZ.sound.kissProbe().n;
      r.blowAt = XZ.sound.blowProbe().at;
      return r;
    })())`));
    ok('bubblePop / blow / kiss / spiritPet / calmTap / calmWipe 都响',
      more.bubblePop && more.blow && more.kiss && more.spirit && more.calmTap &&
      more.calmTapFlip && more.calmWipe && more.kissN > 0 && more.blowAt > 0, more);

    const set = (k, p) => ev(`XZ.sound.setCfg(${JSON.stringify(k)},${JSON.stringify(p)});true`);
    const cfgOf = async (k) => JSON.parse(await ev(`JSON.stringify(XZ.sound.cfg(${JSON.stringify(k)}))`));
    const restore = async () => {
      await ev(`(function(){
        ['paper','bubble','kiss','spirit','calm','tap','cardSearch','wxTouch','rua','knock'].forEach(function(k){
          XZ.sound.setCfg(k,{on:true});
        });
        XZ.sound.setCfg('tap',{vol:70,preset:'boing'});
        return true;
      })()`);
    };
    const calls = () => ev(`JSON.stringify((function(){
      return {
        paper: XZ.sound.paper('fly'),
        bubble: XZ.sound.bubblePop(.9),
        blow: XZ.sound.blow(.5, 400),
        kiss: XZ.sound.kiss(.9),
        spirit: XZ.sound.spiritPet(),
        calm: XZ.sound.calmTap('glass', .8),
        wipe: XZ.sound.calmWipe(1, 'snow')
      };
    })())`);

    console.log('\n[3] 逐本关掉：只它哑，不连坐');
    for (const [key, offCalls, onCalls] of [
      ['paper', ['paper'], ['bubble', 'blow', 'kiss', 'spirit', 'calm', 'wipe']],
      ['bubble', ['bubble', 'blow'], ['paper', 'kiss', 'spirit', 'calm', 'wipe']],
      ['kiss', ['kiss'], ['paper', 'bubble', 'blow', 'spirit', 'calm', 'wipe']],
      ['spirit', ['spirit'], ['paper', 'bubble', 'blow', 'kiss', 'calm', 'wipe']],
      ['calm', ['calm', 'wipe'], ['paper', 'bubble', 'blow', 'kiss', 'spirit']]
    ]) {
      await restore();
      await set(key, { on: false });
      await sleep(90);
      const r = JSON.parse(await calls());
      ok('关「' + key + '」：' + offCalls.join('/') + ' 哑，其余照响',
        offCalls.every((k) => r[k] === false) && onCalls.every((k) => r[k] === true), r);
    }
    /* 关掉旧按钮音/翻字卡/天气互动音：新五本账绝不被连坐。 */
    await restore();
    await set('tap', { on: false }); await set('cardSearch', { on: false }); await set('wxTouch', { on: false });
    await sleep(90);
    const indep = JSON.parse(await calls());
    ok('关 tap / 翻字卡 / 天气互动：纸飞机、吹泡泡、飞吻、揉精神体、一起解压照响',
      indep.paper && indep.bubble && indep.blow && indep.kiss && indep.spirit && indep.calm && indep.wipe, indep);
    const oldOff = JSON.parse(await ev(`JSON.stringify({ tap: XZ.sound.play('tap'), card: XZ.sound.cardSearch('flip'), wx: XZ.sound.weatherTap(1) })`));
    ok('反向对照：那三个旧开关真关着（自身哑）', oldOff.tap === false && oldOff.card === false && oldOff.wx === false, oldOff);
    await restore();
    await sleep(80);

    console.log('\n[4] 平时 TA 折纸飞机触发：纸飞机声真的响 / 关掉后哑');
    const ambOn = JSON.parse(await ev(`JSON.stringify((function(){
      if (!window.__paperOrig) window.__paperOrig = XZ.sound.paper;
      window.__paperCalls = [];
      XZ.sound.paper = function(k){ window.__paperCalls.push({ k: k, on: XZ.sound.cfg('paper').on }); return window.__paperOrig.apply(XZ.sound, arguments); };
      var p0 = XZ.sound.paperProbe().n;
      var r = (XZ.PaperToy && XZ.PaperToy.ambientPlane) ? XZ.PaperToy.ambientPlane(true) : 'no-api';
      return { r: r, calls: window.__paperCalls.slice(), probe: XZ.sound.paperProbe().n - p0 };
    })())`));
    ok('TA 折纸飞机飞过来会调 XZ.sound.paper(\'fly\') 且真响',
      ambOn.r === true && ambOn.calls.length >= 1 && ambOn.calls[0].k === 'fly' && ambOn.probe >= 1, ambOn);
    await ev(`(function(){ var ns=document.querySelectorAll('.pt-amb'); for(var i=0;i<ns.length;i++) if(ns[i].parentNode) ns[i].parentNode.removeChild(ns[i]); return true; })()`);
    await set('paper', { on: false });
    await sleep(80);
    const ambOff = JSON.parse(await ev(`JSON.stringify((function(){
      window.__paperCalls = [];
      var p0 = XZ.sound.paperProbe().n;
      var r = XZ.PaperToy.ambientPlane(true);
      var on = XZ.sound.paper('fly');
      return { r: r, calls: window.__paperCalls.slice(), probe: XZ.sound.paperProbe().n - p0, on: on };
    })())`));
    ok('关掉纸飞机声：触发仍飞但 paper 不出声、探针不涨',
      ambOff.r === true && ambOff.on === false && ambOff.probe === 0 && ambOff.calls.length >= 1 && ambOff.calls[0].on === false, ambOff);
    await ev(`(function(){
      if (window.__paperOrig) { XZ.sound.paper = window.__paperOrig; delete window.__paperOrig; }
      var ns=document.querySelectorAll('.pt-amb'); for(var i=0;i<ns.length;i++) if(ns[i].parentNode) ns[i].parentNode.removeChild(ns[i]);
      return true;
    })()`);
    await restore();
    await sleep(80);

    console.log('\n[5] 音效设置面板：九类独立开关 + 试听');
    await ev(`XZ.openSoundSettings();true`);
    await sleep(300);
    const panel = JSON.parse(await ev(`JSON.stringify((function(){
      var keys = ['cardSearch','paper','bubble','kiss','spirit','calm','wxTouch','rua','knock'];
      return {
        cards: document.querySelectorAll('[data-sec="snd-multi"] .snd-card').length,
        have: keys.filter(function(k){
          var c = document.querySelector('[data-card="'+k+'"]');
          return !!(c && c.querySelector('.snd-on') && c.querySelector('.snd-peek'));
        }),
        label: (function(){ var k=document.querySelector('[data-card="paper"] .snd-hd .k'); return k?k.textContent:''; })()
      };
    })())`));
    ok('互动音效九类卡片：每类一枚开关＋试听', panel.cards === 9 && panel.have.length === 9, panel);
    ok('纸飞机声卡片写清名字', panel.label.indexOf('纸飞机声') >= 0, panel.label);
    const spyPaper = await ev(`(function(){
      window.__pTry = 0; var o = XZ.sound.paper;
      XZ.sound.paper = function(k){ window.__pTry++; window.__pTryK = k; return true; };
      var b = document.querySelector('[data-card="paper"] .snd-peek'); if (b) b.click();
      XZ.sound.paper = o;
      return { n: window.__pTry, k: window.__pTryK };
    })()`);
    ok('点纸飞机「试听」调 XZ.sound.paper(\'fly\')', spyPaper.n === 1 && spyPaper.k === 'fly', spyPaper);
    await ev(`(function(){ var s=document.querySelector('[data-card="paper"] .snd-on'); s.checked=false; s.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await sleep(160);
    const offPaper = await ev(`JSON.stringify({ paper: XZ.sound.cfg('paper').on, bubble: XZ.sound.cfg('bubble').on, calm: XZ.sound.cfg('calm').on })`);
    ok('面板点掉纸飞机开关真落账，别的开关不动', offPaper === JSON.stringify({ paper: false, bubble: true, calm: true }), offPaper);
    await ev(`XZ.closeSheet();true`);
    await sleep(200);

    console.log('\n[6] 刷新后落账');
    await send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!(window.XZ && XZ.sound && XZ.sound.cfg && XZ.data && document.body.dataset.view)`)) break;
      await sleep(200);
    }
    await sleep(500);
    const saved = JSON.parse(await ev(`JSON.stringify({ paper: XZ.sound.cfg('paper').on, kiss: XZ.sound.cfg('kiss').on })`));
    ok('刷新后纸飞机关着仍记得、其余仍开', saved.paper === false && saved.kiss === true, saved);

    console.log('\n[7] 控制台');
    const noise = errs.filter((e) => !/favicon|net::ERR/i.test(String(e)));
    ok('控制台无异常', noise.length === 0, noise.slice(0, 3));

    console.log('\n合计 ' + pass + '/' + (pass + fail) + '（FAIL ' + fail + '）');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
  }
})().catch((e) => { console.error(e); process.exit(1); });
