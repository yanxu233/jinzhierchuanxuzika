/* ===========================================================
   _smoke_float_polish.cjs — 悬浮小窗四处使用体验（2026-11-30）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_float_polish.cjs（自起 8856）

   ① 聊天窗里「回车即发」：以前只有右下角那枚「发送」，输入法上那颗
      「发送/完成」键按了没反应（EditText 是 singleLine，没有 editor action）。
   ② 字幕横条带说话人：群消息 / 我自己刚回的那句，字幕条只露一句时看不出是谁——
      现在网页按最后一条气泡算好 `speaker` 交上去，原生只在「我 / 群成员」时
      加一枚淡一点的小前缀；1:1 里 TA 说的那句仍然不加（字幕条保持干净）。
   ③ 新消息轻震：浮窗是静默的，通知关着就完全没提示。core 的 push 给 TA 的消息带
      `cue`，app.js 再判一次「这条会不会弹系统通知」——会弹就不震（一条消息两声太吵），
      静音档也不震；原生 18ms 轻震、1.5s 内只震一下（一轮说两三句也只震一次）。
   ④ 引用条上的「复制」：长按气泡仍然是引用（手势不动），引用条多一枚复制，
      点一下把这句抄进剪贴板并收起引用——想只抄走一句的人不用再借引用。

   A. 静态：editor action／speaker 前缀／复制钮与剪贴板／cue 节流与判据／payload。
   B. mock 桥：speaker 五种情形；cue 的四种情形（通知关→1、我发→0、通知开→0、静音→0）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8856;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-float-polish-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const appJs = read('js/app.js');
const floatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');

const MOCK = `(function(){
  window.Capacitor={isNativePlatform:function(){return true;}};
  window.capacitorLocalNotifications={LocalNotifications:{
    checkPermissions:function(){return Promise.resolve({display:'granted'});},
    requestPermissions:function(){return Promise.resolve({display:'granted'});},
    schedule:function(){return Promise.resolve({});},
    addListener:function(){}
  }};
  window.__float=null;
  window.XZAndroid={
    getSafeTop:function(){return 20;},
    isStatusBarShown:function(){return false;},
    setStatusBarShown:function(){},
    setStatusBarColor:function(){},
    canDrawOverlays:function(){return true;},
    openOverlaySettings:function(){},
    chatFloat:function(s){window.__float=s;},
    chatFloatHide:function(){window.__float=null;},
    chatFloatResetSize:function(){},
    chatFloatResetPos:function(){},
    notify:function(){}
  };
})();`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态');
  ok('A1 聊天窗：输入法那颗发送键直接发（IME_ACTION_SEND＋editor action＋回车兜底）',
    /input\.setImeOptions\(EditorInfo\.IME_ACTION_SEND/.test(floatJava) &&
    /input\.setOnEditorActionListener/.test(floatJava) &&
    /KEYCODE_ENTER/.test(floatJava) && /send\(\);/.test(floatJava));
  ok('A2 原生收 speaker 载荷', /private String speaker = ""/.test(floatJava) &&
    /speaker = o\.optString\("speaker", ""\)/.test(floatJava));
  ok('A3 字幕条只在有说话人时加前缀（小一号＋淡一档）',
    /SpannableStringBuilder/.test(floatJava) && /new RelativeSizeSpan\(0\.86f\)/.test(floatJava) &&
    /ForegroundColorSpan/.test(floatJava) && /if \(who\.isEmpty\(\)\)/.test(floatJava));
  ok('A4 网页载荷把 speaker 交给原生', /speaker: speaker,/.test(appJs) &&
    /lastB\.from === 'me'\) speaker = '我'/.test(appJs));
  ok('A5 气泡带上群成员署名', /if \(m\.sender\) b\.sender = m\.sender;/.test(appJs));
  ok('A6 1:1 里 TA 说的留空（只在群成员时署名）',
    /lastB\.sender && XZ\.isGroup && XZ\.isGroup\(cid\)/.test(appJs));
  ok('A7 引用条多一枚「复制」，走剪贴板并收起引用',
    /quoteCopy = new TextView\(ctx\)/.test(floatJava) && /setText\("复制"\)/.test(floatJava) &&
    /ClipboardManager/.test(floatJava) && /setPrimaryClip/.test(floatJava) &&
    /pendingQuote = null;\s*\n\s*paintQuote\(\);/.test(floatJava));
  ok('A8 新消息轻震：18ms＋1.5s 节流＋兼容旧系统',
    /cueVibrate\(\)/.test(floatJava) && /createOneShot\(18/.test(floatJava) &&
    /now - lastCueAt < 1500/.test(floatJava) && /lastCueAt = now/.test(floatJava));
  ok('A9 网页的轻震判据：通知会弹就不震、静音档不震',
    /function floatCueWanted\(cid\)/.test(appJs) && /notifyMode/.test(appJs) &&
    /bgOn\(\)\) return true/.test(appJs) && /!XZ\.notify\.srcOn\('bg', 'chat'\)\) return true/.test(appJs) &&
    /return p !== 'granted'/.test(appJs));
  ok('A10 core 的 push 只给 TA 的消息带 cue，payload 交给原生',
    /cue: from === 'ta'/.test(read('js/core.js')) && /cue: cue \? 1 : 0/.test(appJs));
  const bridgeJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzBridge.java');
  const coreJs = read('js/core.js');
  ok('A11 表情走 OP_STICKER：可排队、保留 op、映射到 quickSticker',
    /OP_STICKER = "sticker"/.test(bridgeJava) && /OP_STICKER\.equals\(op\)/.test(bridgeJava) &&
    /OP_STICKER\.equals\(op\) \? "quickSticker"/.test(bridgeJava) && /quickSticker: function/.test(read('js/notify.js')));
  ok('A12 原生表情条：气泡带钥匙、条子点一下就发',
    /private HorizontalScrollView stickerBar/.test(floatJava) && /private void toggleStickers\(\)/.test(floatJava) &&
    /private void sendSticker\(String key, String thumb\)/.test(floatJava) && /OP_STICKER/.test(floatJava));
  ok('A13 原生语音：开小输入卡并自动开录（后台不收麦克风，所以不自己在浮层里录）',
    /private void toggleVoice\(\)/.test(floatJava) && /QuickReplyActivity\.open\(ctx, cid, currentName, currentLast, night, true\)/.test(floatJava) &&
    /EXTRA_VOICE/.test(read('android-app/android/app/src/main/java/com/xuzika/app/QuickReplyActivity.java')) &&
    /toggleRecord\(\)/.test(read('android-app/android/app/src/main/java/com/xuzika/app/QuickReplyActivity.java')) &&
    /plusChip\("语音"/.test(floatJava));
  ok('A14 原生换一位：长按头像、列最近会话、点谁切谁',
    /private void togglePicker\(boolean on\)/.test(floatJava) && /private void paintPicker\(\)/.test(floatJava) &&
    /private void pickTo\(String target\)/.test(floatJava) && /apkFloatPick/.test(floatJava) &&
    /setOnLongClickListener\(picker\)/.test(floatJava));
  ok('A15 网页：最近会话列、切换口、气泡带表情钥匙、落库口',
    /XZ\.apkFloatRecents = function/.test(appJs) && /XZ\.apkFloatPick = function/.test(appJs) &&
    /recents: XZ\.apkFloatRecents/.test(appJs) && /b\.sticker = m\.media/.test(appJs) &&
    /XZ\.quickSticker = function/.test(coreJs));
  ok('A16 原生小窗点名：载荷 watchText＋头下一行灰字，隐私档不署名',
    /watchText: [A-Za-z_$]+,/.test(appJs) &&
    /=== ['"]full['"] && [A-Za-z_$]+\.watchOn && [A-Za-z_$]+\.watchOn\(\) && [A-Za-z_$]+\.watchByName/.test(appJs) &&
    /private TextView watchLine/.test(floatJava) && /watchText = o\.optString\("watchText", ""\)/.test(floatJava) &&
    /watchLine\.setVisibility\(watchText == null/.test(floatJava));
    ok('A17 「图片」一步到相册（卡一开就摊开相册）',
      /QuickReplyActivity\.openImage\(ctx, cid, currentName, currentLast, night\)/.test(floatJava) &&
      /EXTRA_IMAGE/.test(read('android-app/android/app/src/main/java/com/xuzika/app/QuickReplyActivity.java')) &&
      /private void pickImage\(\)/.test(read('android-app/android/app/src/main/java/com/xuzika/app/QuickReplyActivity.java')));
    ok('A18 表情条接收藏架：载荷 stickFav＋原生第二排（同钥匙只画一次）',
      /stickFav: lock === 'full' \? apkFloatFavStickers\(cid\) : \[\]/.test(appJs) &&
      /function apkFloatFavStickers/.test(appJs) &&
      /apkFloatFavStickers\(cid\)\.forEach/.test(appJs) &&
      /private List<FloatBubble> favStickers/.test(floatJava) &&
      /private List<FloatBubble> parseFavStickers/.test(floatJava) &&
      /private void addStickerCell/.test(floatJava) &&
      /favStickers\.get\(i\)/.test(floatJava));
    ok('A19 换一位带头像：recents 带 48px 缩略图，原生画 24dp 圆头像',
      /avatar: apkAvatarThumb\(c\.id\)/.test(appJs) &&
      /function apkAvatarThumb/.test(appJs) &&
      /decodeThumb\(r\.optString\("avatar", ""\)\)/.test(floatJava) &&
      /dp\(24\), dp\(24\)/.test(floatJava));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try {
        devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0;
      } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url))
      || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = (m.params && m.params.exceptionDetails) || {};
        errors.push(String((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      ready = await ev("!!(window.XZ&&XZ.data&&XZ.apk&&XZ.apk.on()&&XZ.apkFloatSync)");
      if (!ready) await sleep(250);
    }
    ok('B0 桥 mock 就位', ready === true);

    console.log('\nB. 字幕条署名（mock 桥）');
    const setup = await ev(`(function(){
      localStorage.setItem('xuzika-chatfloat','1');
      XZ.data.settings.notifyLock = 'full';
      window.__cid = XZ.contactId();
      /* memberName 先认联系人本体的名字（群成员栏的 nick 才优先），
         所以把这位改叫「甲」，B4 才量得出署名来自成员而不是群名。 */
      XZ.contact(window.__cid).name = '甲';
      XZ.data.activeChat = window.__cid;
      /* 群里要有一位成员，成员名走 XZ.memberName */
      XZ.data.contacts.push({ id:'gT', kind:'group', name:'测试群',
        members:[{ id: window.__cid, name: '甲' }] });
      XZ.data.chats = XZ.data.chats || {};
      XZ.data.chats.gT = { id:'gT', msgs: [] };
      return { cid: window.__cid, floatOn: XZ.apkFloatOn() };
    })()`);
    ok('B1 小窗开着、单聊与群都备好', setup && setup.floatOn === true && setup.cid, JSON.stringify(setup));

    const one = await ev(`(function(){
      var cid = window.__cid;
      XZ.push('me','我说一句',null,cid);
      XZ.apkFloatSync({ cid: cid });
      var a = JSON.parse(window.__float).speaker;
      XZ.push('ta','TA 说一句',null,cid);
      XZ.apkFloatSync({ cid: cid });
      var b = JSON.parse(window.__float).speaker;
      return { mine:a, theirs:b };
    })()`);
    ok('B2 我发的那句字幕署名「我」', one && one.mine === '我', JSON.stringify(one));
    ok('B3 1:1 里 TA 说的不加前缀（保持只露一句）', one && one.theirs === '', JSON.stringify(one));

    const grp = await ev(`(function(){
      var cid = window.__cid;
      XZ.push('ta','群里一句',{sender:cid},'gT');
      XZ.apkFloatSync({ cid:'gT' });
      var o = JSON.parse(window.__float);
      var bs = o.bubbles || [];
      XZ.push('me','我也说',null,'gT');
      XZ.apkFloatSync({ cid:'gT' });
      var me = JSON.parse(window.__float).speaker;
      return { speaker:o.speaker, lastSender: bs.length ? bs[bs.length-1].sender : '', mine:me };
    })()`);
    ok('B4 群里成员说的字幕署名成员名', grp && grp.speaker === '甲' && grp.lastSender, JSON.stringify(grp));
    ok('B5 群里我发的那句署名「我」', grp && grp.mine === '我', JSON.stringify(grp));

    const locked = await ev(`(function(){
      var cid = window.__cid;
      XZ.data.settings.notifyLock = 'name';
      XZ.push('me','隐私档一句',null,cid);
      XZ.apkFloatSync({ cid: cid });
      var o = JSON.parse(window.__float);
      XZ.data.settings.notifyLock = 'full';
      return { lock:o.lock, speaker:o.speaker };
    })()`);
    ok('B6 隐私档（只报名字）不给内容也不署名', locked && locked.lock === 'name' && locked.speaker === '',
      JSON.stringify(locked));

    console.log('\nC. 新消息轻震（cue）');
    const cue = await ev(`(function(){
      var cid = window.__cid, out = {};
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});
      out.perm = XZ.notify.perm();
      /* 后台通知全局关着 → 小窗替它提示 */
      XZ.data.settings.bgNotify = false;
      XZ.data.settings.notifyMode = 'all';
      window.__float = null;
      XZ.push('ta','通知关时一句',null,cid);
      out.off = window.__float ? JSON.parse(window.__float).cue : null;
      /* 我自己发的不震 */
      window.__float = null;
      XZ.push('me','我的一句',null,cid);
      out.mine = window.__float ? JSON.parse(window.__float).cue : null;
      /* 通知开着且权限在 → 不重复震 */
      XZ.data.settings.bgNotify = true;
      window.__float = null;
      XZ.push('ta','通知开时一句',null,cid);
      out.on = window.__float ? JSON.parse(window.__float).cue : null;
      /* 静音档 → 不震 */
      XZ.data.settings.bgNotify = false;
      XZ.data.settings.notifyMode = 'silent';
      window.__float = null;
      XZ.push('ta','静音档一句',null,cid);
      out.silent = window.__float ? JSON.parse(window.__float).cue : null;
      XZ.data.settings.notifyMode = 'all';
      return out;
    })()`);
    ok('C1 通知关着：TA 说话 → 给原生 cue=1（小窗轻震）', cue && cue.off === 1, JSON.stringify(cue));
    ok('C2 我自己说的不带 cue', cue && cue.mine === 0, JSON.stringify(cue));
    ok('C3 通知会弹：不重复震（cue=0）', cue && cue.on === 0 && cue.perm === 'granted',
      JSON.stringify(cue));
    ok('C4 静音档：不震（cue=0）', cue && cue.silent === 0, JSON.stringify(cue));

    console.log('\nD. 表情条 / 换一位');
    const sticker = await ev(`(function(){
      var cid = window.__cid;
      XZ.push('ta', '', { kind:'image', imgKind:'sticker', media:'mk-1' }, cid);
      XZ.apkFloatSync({ cid: cid });
      var bs = JSON.parse(window.__float).bubbles || [];
      var last = bs.length ? bs[bs.length-1] : null;
      return { sticker: last && last.sticker, kind: last && last.kind };
    })()`);
    ok('D1 表情消息的气泡带 media 钥匙（原生据此排表情条）',
      sticker && sticker.sticker === 'mk-1' && sticker.kind === 'image', JSON.stringify(sticker));

    const recents = await ev(`(function(){
      var a = window.__cid;
      var b = XZ.addContact({ name: '乙' }).id;
      window.__cidB = b;
      XZ.data.chats[b] = { id:b, msgs: [] };
      XZ.push('ta', '甲最后一句', null, a);
      XZ.push('ta', '乙最后一句', null, b);
      /* 两条同一毫秒时排序不稳：把乙那条的 t 明确推后，量的是「按时刻排」。 */
      XZ.chat(b).msgs[XZ.chat(b).msgs.length - 1].t = Date.now() + 5000;
      var list = XZ.apkFloatRecents(6);
      return { b: b, first: list[0] && list[0].cid, count: list.length,
               hasB: list.some(function(x){ return x.cid === b; }) };
    })()`);
    ok('D2 最近会话列按时刻排（说话晚的在前）、含刚说话的那位、上限 6',
      recents && recents.hasB === true && recents.count <= 6 && recents.first === recents.b,
      JSON.stringify(recents));

    /* D2b/D2c（2026-12-01）：表情条接收藏架、换一位带头像——都只看载荷形状。 */
    const favPay = await ev(`(function(){
      var cid = window.__cid;
      /* 收藏架上放两枚表情包（真人用起来就是这样进来的：架子存的是 med.card＝idb:xxx）。
         载荷该带**裸钥匙**——quickSticker 与 media.url 都认裸的。 */
      XZ.stkFavAdd(cid, 'like', { t: 'idb:fav-a', cat: '表情包', book: 'public' });
      XZ.stkFavAdd(cid, 'like', { t: 'idb:fav-b', cat: '表情包', book: 'public' });
      /* 反向对照：不是本机字节的条目（没 idb: 前缀）不进载荷 */
      XZ.stkFavAdd(cid, 'like', { t: 'plain-not-a-key', cat: '表情包', book: 'public' });
      XZ.apkFloatSync({ cid: cid });
      var pay = JSON.parse(window.__float);
      var fav = pay.stickFav || [];
      var rc = pay.recents || [];
      return { keys: fav.map(function (x) { return x.key; }),
               hasThumbField: fav.every(function (x) { return 'thumb' in x; }),
               rcHasAvatar: rc.length > 0 && rc.every(function (x) { return 'avatar' in x; }),
               rcAvatarEmptyish: rc.every(function (x) { return typeof x.avatar === 'string'; }) };
    })()`);
    ok('D2b 收藏架上的表情进了载荷（裸钥匙＋thumb 位；非 idb: 条目挡掉）',
      favPay && favPay.keys.indexOf('fav-a') >= 0 && favPay.keys.indexOf('fav-b') >= 0 &&
      favPay.keys.indexOf('plain-not-a-key') < 0 &&
      favPay.keys.every(function (k) { return k.indexOf('idb:') !== 0; }) &&
      favPay.hasThumbField === true, JSON.stringify(favPay));
    ok('D2c 换一位那一列带 avatar 字段（没上传过就是空串，不塞 undefined）',
      favPay && favPay.rcHasAvatar === true && favPay.rcAvatarEmptyish === true, JSON.stringify(favPay));

    const picked = await ev(`(function(){
      var b = window.__cidB, a = window.__cid;
      XZ.data.activeChat = a;
      var ok = XZ.apkFloatPick(b);
      var afterPick = JSON.parse(window.__float).cid;
      /* 切出去那一刻（refresh）也要停在这一位，而不是回到 activeChat */
      XZ.apkFloatRefresh();
      var afterRefresh = JSON.parse(window.__float).cid;
      XZ.apkFloatPick(a);
      return { ok: ok, afterPick: afterPick, afterRefresh: afterRefresh, b: b, a: a };
    })()`);
    ok('D3 换一位：立刻切到那一位，切出去也停在这一位',
      picked && picked.ok === true && picked.afterPick === picked.b &&
      picked.afterRefresh === picked.b, JSON.stringify(picked));

    const stickerPush = await ev(`(function(){
      var cid = window.__cid;
      var ok = XZ.quickSticker(cid, 'mk-2');
      var ms = XZ.chat(cid).msgs;
      var m = ms[ms.length-1];
      return { ok: ok, from: m && m.from, kind: m && m.kind, imgKind: m && m.imgKind, media: m && m.media,
               viaNotify: typeof XZ.notify.quickSticker === 'function' };
    })()`);
    ok('D4 表情落库形状＝ me/image/sticker + media 钥匙',
      stickerPush && stickerPush.ok === true && stickerPush.from === 'me' &&
      stickerPush.kind === 'image' && stickerPush.imgKind === 'sticker' &&
      stickerPush.media === 'mk-2', JSON.stringify(stickerPush));
    ok('D5 原生那条桥口（notify.quickSticker）在', stickerPush && stickerPush.viaNotify === true);

    console.log('\nE. 监视期点名（原生小窗）');
    const watch = await ev(`(function(){
      var cid = window.__cid;
      XZ.data.watch = XZ.data.watch || {};
      XZ.data.watch.until = Date.now() + 600000;
      XZ.data.watch.by = cid;
      XZ.data.watch.seen = null;
      XZ.data.settings.notifyLock = 'full';
      XZ.apkFloatSync({ cid: cid });
      var full = JSON.parse(window.__float).watchText;
      XZ.data.settings.notifyLock = 'hidden';
      XZ.apkFloatSync({ cid: cid });
      var hidden = JSON.parse(window.__float).watchText;
      XZ.data.settings.notifyLock = 'full';
      XZ.data.watch.until = 0; XZ.data.watch.by = '';
      XZ.apkFloatSync({ cid: cid });
      var off = JSON.parse(window.__float).watchText;
      return { full: full, hidden: hidden, off: off };
    })()`);
    ok('E1 监视期：载荷带上「甲 正在看你」',
      watch && /甲 正在看你/.test(watch.full), JSON.stringify(watch));
    ok('E2 隐私档（完全隐藏）不署名', watch && watch.hidden === '', JSON.stringify(watch));
    ok('E3 没在监视就不写这一行', watch && watch.off === '', JSON.stringify(watch));

    ok('B7 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL runner: ' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
