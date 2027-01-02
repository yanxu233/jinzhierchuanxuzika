/* ===========================================================
   _smoke_mute_scope.cjs — 侧边栏静音模式可按范围静音（2027-01-02）
   用户：「侧边栏的禁音模式可选择没有指向性」→ 选的是「想选择静音范围」。

   改前：侧边栏底栏静音钮只有「全部静音」总闸（settings.muted），没有范围可选。
   改后：点那枚喇叭打开的「静音模式」面板：
     · 顶部「全部静音」总闸（旧行为，原样保留）；
     · 下面六类范围各一枚开关（settings.muteScopes，出厂皆关）：
         msg 消息音效与震动 / ring 通话铃声 / tap 按钮音效 /
         inter 互动音效 / amb 天气与背景音 / voice 语音与朗读
     · 只关勾中的那一类，其它照响；不改各档自己的 on/vol；总闸开着时一律全静音。

   守这些：
     ① 源码：core 默认六格、sound.js muted(scope)/API/各口按范围闸、app 面板与
        mutePaint/浮窗轻震、minimax 语音闸、core haptic；
     ② 运行：基线各声都响；逐格打开只哑该格，其余照响（含震动与 guardAudio 反向）；
        总闸压过六格；
     ③ 面板：底栏点喇叭打开「静音模式」，六枚范围开关＋全部静音；
        点范围真落账、底栏图标与副标报当前静音范围；关总闸后范围仍生效；
     ④ 刷新后范围还记得；320 不横溢；零控制台异常。
   跑法：node tools/_smoke_mute_scope.cjs              （源码）
         XZ_SERVE=dist node tools/_smoke_mute_scope.cjs （部署产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-mutescope-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const snd = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const mm = fs.readFileSync(path.join(ROOT, 'js/minimax.js'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

console.log('\n[0] 源码');
ok('core：settings.muteScopes 六格出厂皆 false',
  /muteScopes: \{ msg: false, ring: false, tap: false, inter: false, amb: false, voice: false \}/.test(core));
ok('sound：MUTE_SCOPES 与 muted(scope)/setMuteScope/anyMuted/mutedLabels 都在',
  /var MUTE_SCOPES = \['msg', 'ring', 'tap', 'inter', 'amb', 'voice'\]/.test(snd) &&
  /XZ\.sound\.setMuteScope = function \(scope, on\)/.test(snd) &&
  /XZ\.sound\.anyMuted = function/.test(snd) &&
  /XZ\.sound\.mutedLabels = function/.test(snd));
ok('sound：各口按范围闸（msg/ring/tap/inter/amb/voice）',
  /var mscope = \(key === 'partnerMsg' \|\| key === 'myMsg'\) \? 'msg'/.test(snd) &&
  /if \(XZ\.sound\.muted\(mscope\)\)/.test(snd) &&
  /XZ\.sound\.muted\('tap'\)/.test(snd) &&
  /XZ\.sound\.muted\('ring'\)/.test(snd) &&
  /XZ\.sound\.muted\('inter'\)/.test(snd) &&
  /XZ\.sound\.muted\('amb'\)/.test(snd) &&
  /XZ\.sound\.muted\('voice'\)/.test(snd));
ok('app：静音面板与底栏喇叭接上；浮窗轻震认 msg 范围',
  /XZ\.openMutePanel = function/.test(app) &&
  /if \(k === 'mute'\) \{ XZ\.openMutePanel\(\); return; \}/.test(app) &&
  /data-scope="' \+ s\.k \+ '"/.test(app) &&
  /XZ\.sound\.anyMuted \? XZ\.sound\.anyMuted\(\) : XZ\.sound\.muted\(\)/.test(app) &&
  /XZ\.sound\.muted\('msg'\)\) return false;\s*\n\s*if \(XZ\.apkFloatVibe && !XZ\.apkFloatVibe\(\)\) return false;/.test(app));
ok('minimax：语音/朗读走 voice 范围；core haptic 走 msg 范围',
  /function voiceMuted\(\)/.test(mm) && /XZ\.sound\.muted\('voice'\)/.test(mm) &&
  /if \(voiceMuted\(\)\) \{ if \(onEnded\) onEnded\(\); return; \}/.test(mm) &&
  /XZ\.sound\.muted\('msg'\)\) return/.test(core));
ok('英译补静音范围词条与动态句', /'静音模式 · 选择静音范围'/.test(en) &&
  /'消息音效与震动': 'Message sound & vibration'/.test(en) &&
  en.indexOf('[/^已静音：(.+)$/, \'Muted: $1\']') >= 0);
/* 2027-01-02 补查出的三件缺陷（一并守住）：
   ① 流畅模式只降级 .view.cx，不该把抽屉/弹层关闭动画当 reduce 当场硬摘；
   ② 音效设置面板在静音范围开着时说明「试听为何不响」；
   ③ MiniMax 语音与朗读在 voice 范围下不再白合成，切静音时停掉在播的朗读。 */
ok('流畅模式不再把抽屉/弹层关闭动画当减少动效（VT 仍省电跳过）',
  !/getAttribute\('data-flow'\) === 'on'\) return true/.test(app) &&
  /function flowFast\(\)/.test(app) &&
  /!rmMotion\(\) && !flowFast\(\)/.test(app));
ok('音效设置面板有静音范围提示并随 xz:mute 刷新',
  /id="sndMuteHint"/.test(app) && /function paintMuteHint\(\)/.test(app) &&
  /静音模式正在静音：/.test(app) && /muteHintOff/.test(app));
ok('MiniMax 语音与朗读：voice 范围下不给合成、切静音时停播',
  /document\.addEventListener\('xz:mute', function \(\) \{\s*try \{ if \(voiceMuted\(\)\) stop\(\); \} catch/.test(mm) &&
  /if \(voiceMuted\(\)\) \{ if \(XZ\.toast\) XZ\.toast\('静音模式正在静音「语音与朗读」'\)/.test(mm) &&
  /if \(voiceMuted\(\)\) \{ if \(onEnded\) \{ try \{ onEnded\(\); \} catch/.test(mm));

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

    console.log('\n[1] 出厂与基线');
    await nav();
    const fresh = JSON.parse(await ev(`JSON.stringify({
      scopes: XZ.sound.muteScopes(), any: XZ.sound.anyMuted(), muted: XZ.sound.muted(),
      keys: XZ.sound.muteScopeKeys, probe: { any: XZ.sound.probe().anyMuted, scopes: XZ.sound.probe().muteScopes }
    })`));
    ok('出厂六格全关、总闸关、anyMuted=false',
      fresh.muted === false && fresh.any === false &&
      ['msg', 'ring', 'tap', 'inter', 'amb', 'voice'].every((k) => fresh.scopes[k] === false) &&
      fresh.keys.join(',') === 'msg,ring,tap,inter,amb,voice' && fresh.probe.any === false, fresh);

    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 215, y: 700, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 215, y: 700, button: 'left', clickCount: 1 });
    for (let i = 0; i < 25; i++) { if (await ev('XZ.sound.probe().ctx') === 'running') break; await sleep(120); }
    ok('音频上下文已解锁', await ev('XZ.sound.probe().ctx') === 'running', await ev('XZ.sound.probe().ctx'));

    await ev(`(function(){
      XZ.sound.clearMuteScopes(); XZ.sound.setMuted(false);
      XZ.sound.setCfg('myMsg', { on: true });
      XZ.season.setWeather('snow');
      XZ.sound.ambient.set(true);
      window.__hap = 0;
      try { XZ.native = XZ.native || {}; XZ.native.haptic = function(){ window.__hap++; return true; }; } catch (e) {}
      window.__ga = { muted: false };
      try { window.__gaUn = XZ.sound.guardAudio(window.__ga); } catch (e) {}
      return true;
    })()`);

    const state = async () => {
      await sleep(95);
      const r = JSON.parse(await ev(`JSON.stringify((function(){
        var ga = window.__ga, h0 = window.__hap || 0;
        var ring = XZ.sound.ringStart(false); XZ.sound.ringStop();
        var out = {
          msg: XZ.sound.play('partnerMsg'),
          tap: XZ.sound.play('tap'),
          ring: ring,
          card: XZ.sound.cardSearch('flip'),
          paper: XZ.sound.paper('fly'),
          weather: XZ.sound.weatherTap(1),
          amb: XZ.sound.ambient.probe().active,
          voice: ga ? ga.muted : null,
          hap: (function(){ XZ.haptic(8); return (window.__hap || 0) > h0; })()
        };
        return out;
      })())`));
      return r;
    };
    const setScope = (k, on) => ev(`XZ.sound.setMuteScope(${JSON.stringify(k)},${JSON.stringify(!!on)});true`);
    const clearAll = () => ev(`XZ.sound.clearMuteScopes(); XZ.sound.setMuted(false); true`);

    const base = await state();
    ok('基线：消息/按钮/铃声/翻卡/纸飞机/天气互动/背景音/语音/震动全响',
      base.msg && base.tap && base.ring && base.card && base.paper && base.weather &&
      base.amb === true && base.voice === false && base.hap === true, base);

    console.log('\n[2] 六类范围逐格：只哑该格，其余照响');
    await setScope('msg', true);
    let s = await state();
    ok('只静音「消息音效与震动」：partnerMsg 与震动哑，其它照响（guardAudio 不哑）',
      s.msg === false && s.hap === false && s.tap && s.ring && s.card && s.paper &&
      s.weather && s.amb === true && s.voice === false, s);
    ok('anyMuted=true、总闸仍关、mutedLabels 报出消息',
      await ev(`XZ.sound.anyMuted()===true && XZ.sound.muted()===false && XZ.sound.mutedLabels().join(',')==='消息音效与震动'`));
    await clearAll();

    await setScope('ring', true);
    s = await state();
    ok('只静音「通话铃声」：ringStart 哑，其它照响', s.ring === false && s.msg && s.tap && s.card && s.paper && s.weather && s.amb === true && s.voice === false && s.hap === true, s);
    await clearAll();

    await setScope('tap', true);
    s = await state();
    const tv = await ev(`XZ.sound.tapVariant('toggleOn',1)`);
    ok('只静音「按钮音效」：play(tap)/tapVariant 哑，其它照响',
      s.tap === false && tv === false && s.msg && s.ring && s.card && s.paper && s.weather && s.amb === true && s.hap === true, { s, tv });
    await clearAll();

    await setScope('inter', true);
    s = await state();
    const extra = JSON.parse(await ev(`JSON.stringify({
      knock: XZ.sound.knock(), pet: XZ.sound.petPat(), bubble: XZ.sound.bubblePop(.9),
      kiss: XZ.sound.kiss(.9), spirit: XZ.sound.spiritPet(), calm: XZ.sound.calmTap('glass',.8),
      calmWipe: XZ.sound.calmWipe(1,'snow'), rumble: XZ.sound.rumble(.5),
      step: XZ.sound.ambient.step(), taStep: XZ.sound.taStep(false,false)
    })`));
    const extraOff = Object.keys(extra).every((k) => extra[k] === false);
    ok('只静音「互动音效」：翻卡/纸飞机/天气互动/九类互动全哑，消息/按钮/铃声/背景音/语音/震动照响',
      s.card === false && s.paper === false && s.weather === false && extraOff &&
      s.msg && s.tap && s.ring && s.amb === true && s.voice === false && s.hap === true, { s, extra });
    await clearAll();

    await setScope('amb', true);
    s = await state();
    const splash = await ev(`(function(){ var r = XZ.sound.splash('rain'); try { XZ.sound.splashStop(); } catch(e){} return r; })()`);
    ok('只静音「天气与背景音」：天气底噪与开屏天气声停，互动音与消息照响',
      s.amb === false && splash === false && s.weather && s.msg && s.tap && s.card && s.paper && s.voice === false, { s, splash });
    await clearAll();

    await setScope('voice', true);
    s = await state();
    const tts = await ev(`(function(){ try { return XZ.MiniMax && XZ.MiniMax.nativeTts ? true : true; } catch(e){ return false; } })()`);
    ok('只静音「语音与朗读」：guardAudio 挂的语音哑，其它照响（震动照旧）',
      s.voice === true && s.msg && s.tap && s.ring && s.card && s.paper && s.weather && s.amb === true && s.hap === true, s);
    await clearAll();
    s = await state();
    ok('清空范围后 guardAudio 恢复不哑', s.voice === false && s.msg && s.card && s.amb === true, s);

    console.log('\n[3] 总闸压过六格');
    await setScope('ring', true);
    await ev(`XZ.sound.setMuted(true); true`);
    s = await state();
    ok('总闸开：六类全沉默（不管范围勾没勾）',
      s.msg === false && s.tap === false && s.ring === false && s.card === false && s.paper === false &&
      s.weather === false && s.amb === false && s.voice === true && s.hap === false, s);
    await ev(`XZ.sound.setMuted(false); true`);
    s = await state();
    ok('关总闸后 ring 范围仍生效、其它恢复', s.ring === false && s.msg && s.tap && s.card && s.amb === true && s.voice === false && s.hap === true, s);
    await clearAll();

    console.log('\n[4] 面板：侧边栏点喇叭打开范围选择');
    await ev(`XZ.openDrawer(); true`);
    await sleep(350);
    await ev(`document.querySelector('.dw-tool[data-k="mute"]').click(); true`);
    await sleep(320);
    const panel = JSON.parse(await ev(`JSON.stringify((function(){
      var ov = document.querySelector('.ov'), bd = ov && ov.querySelector('.sheet-bd');
      return {
        title: (ov && ov.querySelector('.sheet-hd b') || {}).textContent || '',
        drawerOpen: !!document.querySelector('.drawer-ov'),
        scopes: bd ? [].map.call(bd.querySelectorAll('.mute-scope'), function(e){ return e.getAttribute('data-scope') + ':' + (e.checked ? '1' : '0'); }).join(',') : '',
        all: !!(bd && bd.querySelector('#muteAllOn')),
        hint: bd && bd.querySelector('#mutePanelHint') ? bd.querySelector('#mutePanelHint').textContent : '',
        names: bd ? [].map.call(bd.querySelectorAll('.mute-scope'), function(e){ var k=e.closest('.row').querySelector('.k'); return k ? k.firstChild.textContent : ''; }).join('|') : ''
      };
    })())`));
    ok('点底栏喇叭弹出「静音模式」面板，抽屉留在后面；总闸＋六类范围齐',
      panel.title === '静音模式' && panel.drawerOpen && panel.all &&
      panel.scopes === 'msg:0,ring:0,tap:0,inter:0,amb:0,voice:0' &&
      panel.names === '消息音效与震动|通话铃声|按钮音效|互动音效|天气与背景音|语音与朗读' &&
      /当前：没有静音任何声音/.test(panel.hint), panel);

    await ev(`(function(){ var el=document.querySelector('.mute-scope[data-scope="msg"]'); el.checked=true; el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await sleep(160);
    const afterMsg = JSON.parse(await ev(`JSON.stringify({
      scopes: XZ.sound.muteScopes(),
      pressed: document.querySelector('.dw-tool[data-k="mute"]').getAttribute('aria-pressed'),
      small: document.querySelector('.dw-tool[data-k="mute"] small').textContent,
      hint: document.querySelector('#mutePanelHint').textContent,
      iconPaths: document.querySelectorAll('.dw-tool[data-k="mute"] svg path').length
    })`));
    ok('面板勾「消息音效与震动」真落账；底栏喇叭亮起并报当前范围；总闸仍关',
      afterMsg.scopes.msg === true && afterMsg.scopes.ring === false && afterMsg.pressed === 'true' &&
      /消息音效与震动/.test(afterMsg.small) && /当前：只静音 消息音效与震动/.test(afterMsg.hint) &&
      afterMsg.iconPaths === 2, afterMsg);
    ok('勾范围后底栏图标不连累总闸：muted() 仍是 false、消息音已哑',
      await ev(`XZ.sound.muted()===false && XZ.sound.play('partnerMsg')===false && XZ.sound.play('tap')===true`));

    await ev(`(function(){ var el=document.querySelector('.mute-scope[data-scope="ring"]'); el.checked=true; el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await sleep(140);
    await ev(`XZ.closeSheet(); true`);
    await sleep(220);
    ok('关面板后抽屉还在，底栏状态保留（两个范围都在）',
      await ev(`!!document.querySelector('.drawer-ov') && document.querySelector('.dw-tool[data-k="mute"]').getAttribute('aria-pressed')==='true' && XZ.sound.muteScopes().msg===true && XZ.sound.muteScopes().ring===true`));

    await ev(`document.querySelector('.dw-tool[data-k="mute"]').click(); true`);
    await sleep(300);
    const reopen = await ev(`[].map.call(document.querySelectorAll('.mute-scope'), function(e){ return e.getAttribute('data-scope') + ':' + (e.checked ? '1' : '0'); }).join(',')`);
    ok('再开面板，勾选状态还在', reopen === 'msg:1,ring:1,tap:0,inter:0,amb:0,voice:0', reopen);

    await ev(`(function(){ var el=document.querySelector('#muteAllOn'); el.checked=true; el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await sleep(160);
    const allOn = JSON.parse(await ev(`JSON.stringify({
      muted: XZ.sound.muted(), scopes: XZ.sound.muteScopes(),
      small: document.querySelector('.dw-tool[data-k="mute"] small').textContent,
      hint: document.querySelector('#mutePanelHint').textContent
    })`));
    ok('面板开「全部静音」：总闸 true、原来两格不丢、底栏报全部静音',
      allOn.muted === true && allOn.scopes.msg === true && allOn.scopes.ring === true &&
      /全部静音/.test(allOn.small) && /当前：全部静音/.test(allOn.hint), allOn);

    await ev(`(function(){ var el=document.querySelector('#muteAllOn'); el.checked=false; el.dispatchEvent(new Event('change',{bubbles:true})); return true; })()`);
    await sleep(160);
    const allOff = JSON.parse(await ev(`JSON.stringify({
      muted: XZ.sound.muted(), scopes: XZ.sound.muteScopes(),
      hint: document.querySelector('#mutePanelHint').textContent
    })`));
    ok('关总闸后范围仍留着（msg/ring 继续生效，底栏仍亮）',
      allOff.muted === false && allOff.scopes.msg === true && allOff.scopes.ring === true &&
      /当前：只静音 消息音效与震动、通话铃声/.test(allOff.hint), allOff);

    /* 全部取消 */
    await ev(`(function(){ document.querySelectorAll('.mute-scope').forEach(function(e){ e.checked=false; e.dispatchEvent(new Event('change',{bubbles:true})); }); return true; })()`);
    await sleep(160);
    ok('六格全取消：底栏熄灭、状态回当前关',
      await ev(`document.querySelector('.dw-tool[data-k="mute"]').getAttribute('aria-pressed')==='false' && /当前关/.test(document.querySelector('.dw-tool[data-k="mute"] small').textContent) && XZ.sound.anyMuted()===false`));

    console.log('\n[4b] 音效设置面板的静音提示 / MiniMax 静音不白合成');
    await ev(`XZ.closeSheet(); XZ.sound.setMuteScope('msg', true); XZ.openSoundSettings(); true`);
    await sleep(320);
    const hintOn = JSON.parse(await ev(`JSON.stringify((function(){
      var h = document.querySelector('#sndMuteHint');
      return { exists: !!h, hidden: h ? h.hidden : null, txt: h ? h.textContent : '' };
    })())`));
    ok('音效设置面板显示「静音模式正在静音：消息音效与震动」提示',
      hintOn.exists && hintOn.hidden === false && /静音模式正在静音：消息音效与震动/.test(hintOn.txt), hintOn);
    await ev(`XZ.sound.setMuteScope('msg', false); true`);
    await sleep(160);
    const hintOff = JSON.parse(await ev(`JSON.stringify((function(){
      var h = document.querySelector('#sndMuteHint');
      return { hidden: h ? h.hidden : null, txt: h ? h.textContent : '' };
    })())`));
    ok('取消范围后提示自动收起', hintOff.hidden === true && hintOff.txt === '', hintOff);
    await ev(`XZ.closeSheet(); true`);
    await sleep(220);

    await ev(`XZ.sound.setMuteScope('voice', true); window.__mmcb = 0; true`);
    await sleep(160);
    const mmMuted = JSON.parse(await ev(`JSON.stringify((function(){
      var ret = XZ.MiniMax.speak('c0', '这一句在语音范围静音时不该去合成', function(){ window.__mmcb++; });
      return { ret: ret, cb: window.__mmcb };
    })())`));
    ok('语音与朗读范围开着：MiniMax.speak 立刻回调 onEnded、不发合成请求',
      mmMuted.ret === false && mmMuted.cb === 1, mmMuted);
    await ev(`XZ.sound.clearMuteScopes(); true`);
    await sleep(120);

    /* 320 窄屏不横溢（重开静音模式面板来量） */
    await ev(`XZ.openMutePanel(); true`);
    await sleep(260);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 680, deviceScaleFactor: 2, mobile: true });
    await sleep(180);
    const narrow = JSON.parse(await ev(`JSON.stringify({
      sw: document.documentElement.scrollWidth, iw: window.innerWidth,
      sheetW: (function(){ var s=document.querySelector('.ov .sheet'); return s?Math.round(s.getBoundingClientRect().width):0; })()
    })`));
    ok('320 窄屏：面板不横溢、宽度不越界', narrow.sw <= narrow.iw + 1 && narrow.sheetW > 0 && narrow.sheetW <= narrow.iw + 1, narrow);
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await ev(`XZ.closeSheet(); XZ.closeDrawer(); true`);
    await sleep(200);

    console.log('\n[5] 刷新后范围记得');
    await ev(`XZ.sound.setMuteScope('inter', true); true`);
    await sleep(250);
    await send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!(window.XZ && XZ.sound && XZ.sound.muteScopes && XZ.data && document.body.dataset.view)`)) break;
      await sleep(200);
    }
    await sleep(500);
    const saved = JSON.parse(await ev(`JSON.stringify({
      scopes: XZ.sound.muteScopes(), muted: XZ.sound.muted(), any: XZ.sound.anyMuted(),
      card: XZ.sound.cardSearch('flip'), msgOn: XZ.sound.cfg('partnerMsg').on
    })`));
    ok('刷新后 inter 范围仍在、总闸仍关、互动音哑、各档 on 没被改写',
      saved.scopes.inter === true && saved.scopes.msg === false && saved.muted === false &&
      saved.any === true && saved.card === false && saved.msgOn === true, saved);

    console.log('\n[6] 控制台');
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
