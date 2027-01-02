/* ===========================================================
   _smoke_native_notify_media.cjs — APK 后台通知的头像／图片载荷量具
   跑法：node tools/_smoke_native_notify_media.cjs

   量三件事（不用真机，给原生桥垫桩）：
   ① notify.bg 的原生支把联系人头像与媒体缩略图的 dataURL 一起交给桥，
      带图时正文不再写「[图片]」占位；
   ② native.notify 优先走 XZAndroid.notify（自定义通知能画头像与大图）；
   ③ 老包没有那枚桥方法时回落到 LocalNotifications 的纯文字通知，不丢消息。
   =========================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function shell() {
  const c = {};
  c.window = c; c.console = console;
  c.setTimeout = setTimeout; c.clearTimeout = clearTimeout;
  c.requestAnimationFrame = (f) => f();
  c.addEventListener = () => {}; c.removeEventListener = () => {};
  function el() {
    const e = {
      style: {}, hidden: false, textContent: '', innerHTML: '', parentNode: null, children: [],
      classList: { add() {}, remove() {} },
      appendChild(x) { this.children.push(x); x.parentNode = this; return x; },
      insertBefore(x) { this.children.unshift(x); x.parentNode = this; return x; },
      removeChild(x) { const i = this.children.indexOf(x); if (i >= 0) this.children.splice(i, 1); },
      addEventListener() {}, removeEventListener() {},
      setAttribute() {}, removeAttribute() {},
      querySelector() { return el(); }, closest() { return null; }
    };
    return e;
  }
  c.document = {
    hidden: true,
    body: { dataset: { view: '' } },
    getElementById: () => ({ appendChild() {} }),
    querySelector: () => null,
    createElement: () => el(),
    addEventListener() {}, removeEventListener() {}
  };
  c.Notification = function () { this.close = () => {}; };
  c.Notification.permission = 'granted';
  c.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  return c;
}

function load(ctx, rel) {
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async function () {
  /* ---------- ① notify.js：原支带出头像与缩略图 ---------- */
  console.log('[1] 后台通知原生支的头像／图片载荷');
  const a = shell();
  const got = [];
  a.XZ = {
    data: { settings: { bgNotify: true } },
    native: { available: true, permCache: () => 'granted', notify: (o) => got.push(o) },
    lang: { conv: (s) => s },
    contact: () => ({ avatar: 'data:image/png;base64,AVATAR' }),
    idbGet: () => Promise.resolve('data:image/png;base64,PICTURE'),
    faceHTML: () => '',
    view: ''
  };
  load(a, 'js/notify.js');
  const r = a.XZ.notify.bg({
    title: 'TA', body: '晚安 [图片]', cid: 'c0', src: 'chat',
    med: { extra: { kind: 'image', media: 'IMGKEY' } }
  });
  ok('bg 仍同步返回 true（send 的 bg 判据不变）', r === true);
  await wait(20);
  ok('原生桥收到了载荷', got.length === 1);
  const p = got[0] || {};
  ok('标题/来源/会话都带着（聊天标题带【聊天】前缀）', p.title === '【聊天】TA' && p.src === 'chat' && p.cid === 'c0', p.title);
  ok('头像 dataURL 从联系人取到', /^data:image\/png;base64,AVATAR/.test(p.avatar || ''), p.avatar);
  ok('缩略图 dataURL 从 IndexedDB 取到', p.image === 'data:image/png;base64,PICTURE', p.image);
  ok('有图时正文不再写 [图片] 占位', p.body === '晚安', p.body);
  ok('声音档默认 all 交给原生', p.mode === 'all', p.mode);

  /* 2027-01-02：后台通知弹窗标题的类型前缀（聊天／信箱／提问／问卷） */
  got.length = 0;
  a.XZ.notify.bg({ title: 'TA', body: '有信', cid: 'c0', src: 'letter' });
  a.XZ.notify.bg({ title: 'TA', body: '答完了', cid: 'c0', src: 'ask' });
  a.XZ.notify.bg({ title: 'TA', body: '交卷了', cid: 'c0', src: 'survey' });
  a.XZ.notify.bg({ title: 'TA', body: '无来源', cid: 'c0' });
  a.XZ.notify.bg({ title: '【已有】TA', body: '别叠前缀', cid: 'c0', src: 'chat' });
  await wait(20);
  ok('后台标题前缀：信箱／提问／问卷各归各，无来源不硬加、已带【…】不叠',
    got.length === 5 && got[0].title === '【信箱】TA' && got[1].title === '【提问】TA' &&
    got[2].title === '【问卷】TA' && got[3].title === 'TA' && got[4].title === '【已有】TA',
    got.map(function (x) { return x.title; }).join(' | '));

  /* ---------- ② native.js：桥在就走自定义通知 ---------- */
  console.log('[2] native.notify 优先走 XZAndroid.notify');
  const b = shell();
  const sched = [];
  const LN = {
    checkPermissions: () => Promise.resolve({ display: 'granted' }),
    schedule: (req) => { sched.push(req); return Promise.resolve(); },
    addListener() {}
  };
  const KA = { isRunning: () => Promise.resolve({ running: false }) };
  b.Capacitor = { isNativePlatform: () => true };
  b.capacitorLocalNotifications = { LocalNotifications: LN };
  b.capacitorExports = { registerPlugin: () => KA };
  b.XZ = {};
  load(b, 'js/native.js');
  await wait(10);
  const bridged = [];
  b.XZAndroid = { notify: (json) => bridged.push(JSON.parse(json)) };
  b.XZ.native.notify({ title: 'TA', body: '你好', cid: 'c0', src: 'chat',
    avatar: 'data:image/png;base64,A', image: 'data:image/png;base64,B' });
  ok('桥收到一条完整载荷', bridged.length === 1);
  ok('桥载荷含头像与大图', !!(bridged[0] && bridged[0].avatar && bridged[0].image));
  ok('桥在时不再走插件 schedule', sched.length === 0);

  /* ---------- ③ 老包没有桥方法时回落 ---------- */
  console.log('[3] 没有桥方法时回落到纯文字通知');
  const oldBridge = b.XZAndroid;
  delete b.XZAndroid;
  b.XZ.native.notify({ title: 'TA', body: '你好', cid: 'c0', src: 'chat' });
  ok('插件 schedule 接住了这一条', sched.length === 1 && sched[0].notifications[0].body === '你好');
  ok('回落载荷只带 cid/src，不带图', JSON.stringify(sched[0]).indexOf('image') < 0);
  b.XZAndroid = oldBridge;

  /* ---------- ④ 没上传头像的单聊：默认人形预栅格，仍同步发出 ---------- */
  console.log('[4] 默认人形头像（任何人都有头像）');
  const d = shell();
  const gotD = [];
  d.XZ = {
    data: { settings: {} },
    native: { available: true, permCache: () => 'granted', notify: (o) => gotD.push(o) },
    lang: { conv: (s) => s },
    contact: () => ({ avatar: '' }),
    idbGet: () => Promise.resolve(''),
    view: ''
  };
  load(d, 'js/notify.js');
  d.XZ.notify.bg({ title: 'TA', body: '在吗', cid: 'c0', src: 'chat' });
  ok('默认人形头像同步交出', gotD.length === 1);
  ok('默认头像是 PNG dataURL', /^data:image\/png;base64,/.test((gotD[0] || {}).avatar || ''), (gotD[0] || {}).avatar && gotD[0].avatar.length);

  /* ---------- ⑤ 浏览器/PWA：后台通知 icon 改成联系人头像 ---------- */
  console.log('[5] 网页后台通知的 icon');
  const e = shell();
  const created = [];
  e.Notification = function (title, opts) { created.push({ title: title, opts: opts }); this.close = () => {}; };
  e.Notification.permission = 'granted';
  e.XZ = {
    data: { settings: {} },
    lang: { conv: (s) => s },
    contact: () => ({ avatar: 'data:image/png;base64,WEBAVATAR' }),
    idbGet: () => Promise.resolve(''),
    view: ''
  };
  load(e, 'js/notify.js');
  const webR = e.XZ.notify.bg({ title: 'TA', body: '在吗', cid: 'c0', src: 'chat' });
  ok('网页后台通知仍同步构造', webR === true && created.length === 1);
  ok('icon 用联系人头像，不再固定 icon.svg', created[0] && created[0].opts.icon === 'data:image/png;base64,WEBAVATAR');
  ok('badge 仍是那枚单色小图', created[0] && created[0].opts.badge === 'icon.svg');

  /* ---------- ⑥ 原生侧静态判据：分组 + 三档渠道 ---------- */
  console.log('[6] 原生通知的分组与渠道');
  const java = fs.readFileSync(path.join(ROOT,
    'android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java'), 'utf8');
  /* 2026-12-21：撤掉显式 setGroup / setGroupSummary 摘要——部分 ROM 会把整叠只画一条时间；
     现在每条独立通知显式带 when/showWhen(true)，由系统自己按应用分组。 */
  ok('不再显式 setGroup', !/setGroup\(/.test(java));
  ok('不再发 groupSummary 摘要条', !/setGroupSummary\(/.test(java));
  ok('每条通知显式带 when/showWhen', /\.setWhen\(/.test(java) && /\.setShowWhen\(true\)/.test(java));
  ok('静音/震动各有独立渠道', /CHANNEL_VIB/.test(java) && /CHANNEL_SILENT/.test(java));
  ok('静音渠道不发声', /setSound\(null, null\)/.test(java));
  const appjs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  ok('声音档位只在 APK 露出', /nativeNotify \?/.test(appjs) && /id="stNotifyMode"/.test(appjs));

  console.log('\n' + (fail ? 'FAIL ' + fail + ' / ' : 'ALL PASS ') + pass);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
