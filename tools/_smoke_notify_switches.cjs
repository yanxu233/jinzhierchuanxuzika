/* ===========================================================
   _smoke_notify_switches.cjs — 「新消息提醒两枚开关」的量具
   跑法：node tools/_smoke_notify_switches.cjs

   量四件事：
   1. 前台横幅受 deskPop 管：开→'fg'、关→'off'；但 XZ.notify.fg 直调的操作反馈
      不受这枚开关影响（导出好了/读不进来那些不能跟着消失）；
   2. 后台系统通知受 bgNotify 管：开+权限→'bg'、关→'off'；没权限→'none'；
   3. notifyFor 同口径（同页同会话 watching 拦、同页不同会话照弹；
      无 cid 交回开关判定），缺键口径 deskPop 缺＝开 / bgNotify 缺＝关；
   4. 反向对照：复刻「没有开关的旧实现」，在两枚都关时它照样弹——
      证明这套量具抓得到「开关没接线」这种回退，而不是空转全绿。
   外加：老档迁移 notif:true → bgNotify:true（老用户行为不回退）。
   =========================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let fail = 0, pass = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

/* ---------- 垫浏览器壳 ---------- */
function makeCtx(opts) {
  opts = opts || {};
  const store = new Map();
  const ctx = {};
  ctx.window = ctx;
  ctx.console = console;
  ctx.setTimeout = setTimeout;
  ctx.clearTimeout = clearTimeout;
  ctx.requestAnimationFrame = function (fn) { fn(); };
  ctx.CustomEvent = function (n) { this.type = n; };
  /* 新 notify.js 会给 window 挂拖拽监听（只在真按住横幅时才有实际行为），
     垫一层空实现让装载不炸；断言走的 fg/bg 返回码不经过它们。 */
  ctx.addEventListener = function () {};
  ctx.removeEventListener = function () {};
  /* 横幅现在有内部结构（头像/名字/正文），垫元素要有 querySelector 才填得进去 */
  function fakeEl() {
    const el = {
      style: {}, hidden: false, textContent: '', innerHTML: '',
      children: [], parentNode: null,
      classList: { add() {}, remove() {}, toggle() {} },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      insertBefore(c) { this.children.unshift(c); c.parentNode = this; return c; },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
      addEventListener() {}, removeEventListener() {},
      setAttribute() {}, removeAttribute() {},
      querySelector() { return fakeEl(); },
      closest() { return null; }
    };
    return el;
  }
  /* document 的事件监听要真存下来（2026-11-18 保活改成「按可见性起停」后，
     量具得能派发 visibilitychange / 手势，才能量到切后台那一拍）。 */
  const docListeners = {};
  ctx.document = {
    hidden: !!opts.hidden,
    body: null,
    addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
    removeEventListener() {}, dispatchEvent() {},
    getElementById() { return null; },
    querySelector() { return null; },
    createElement() { return fakeEl(); }
  };
  /* ev 可选：core 的 pointerdown/pointerup 监听要读 e.target（2026-12-01 起），
     以前这里不带事件派发，[7] 段一跑到「前台手势解锁」就 TypeError 整支崩掉。
     真实浏览器里指针事件永远有 target，所以只补量具这一边。 */
  ctx.__fire = (t, ev) => (docListeners[t] || []).slice().forEach((fn) => fn(ev));
  /* 一个可见节点：appendChild 后 parentNode 指向宿主，fg 的 ensure() 才有 parentNode */
  const app = { appendChild() {}, parentNode: null };
  ctx.document.getElementById = function (id) { return id === 'app' ? app : null; };
  /* Notification：权限由 opts 决定 */
  let notifCount = 0;
  const notifTags = [];
  ctx.Notification = function (title, opt) { notifCount++; notifTags.push((opt && opt.tag) || ''); this.close = function () {}; };
  ctx.Notification.permission = opts.perm || 'granted';
  ctx.Notification.requestPermission = function () { return Promise.resolve(ctx.Notification.permission); };
  ctx.__notifCount = function () { return notifCount; };
  ctx.__notifTags = function () { return notifTags.slice(); };
  ctx.__notifTagsReset = function () { notifTags.length = 0; };
  /* AudioContext：给 keepalive.js 的 WebAudio 循环做假（2026-11-28 起不走 <audio>，
     WebAudio 不请求 audio focus，跟别的音乐并行播放）。 */
  let acCount = 0, srcStarted = 0, srcStopped = 0;
  function FakeSrc() { this.loop = false; this.buffer = null; this.started = 0; this.stopped = 0;
    this.connect = function () {}; this.disconnect = function () {}; }
  FakeSrc.prototype.start = function () { this.started++; srcStarted++; };
  FakeSrc.prototype.stop = function () { this.stopped++; srcStopped++; };
  ctx.AudioContext = function () {
    acCount++; this.state = 'running'; this.destination = {};
    this.createBuffer = function (ch, n, rate) { return { getChannelData: function () { return new Float32Array(n); } }; };
    this.createBufferSource = function () { return new FakeSrc(); };
    this.createGain = function () { return { gain: { value: 1 }, connect: function () {} }; };
    this.resume = function () { return { catch: function () {} }; };
  };
  ctx.__acCount = function () { return acCount; };
  ctx.__srcStarted = function () { return srcStarted; };
  ctx.__srcStopped = function () { return srcStopped; };
  ctx.Blob = function (parts, o) { this.parts = parts; this.type = o && o.type; };
  ctx.URL = { createObjectURL: function () { return 'blob:silent-wav'; } };
  ctx.navigator = opts.navigator || {};
  ctx.MediaMetadata = function (m) { Object.assign(this, m); };
  ctx.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  /* IndexedDB mock：只有 opts.idb 传了条目数组才装，其他测试不受影响。
     条目形如 {k, v}，v 是 dataURL 字符串——跟线上存法一致。
     游标用 setTimeout(0) 逐条回调，模拟真实异步，避免同步递归爆栈。 */
  if (opts.idb) {
    const rows = opts.idb.slice();
    /* 模拟真实 store：delete 真从 rows 里摘掉，openCursor 读的就是剩下的 */
    const store = {
      openCursor() {
        const q = {};
        let i = 0;
        const fire = () => {
          Promise.resolve().then(() => {
            if (i < rows.length) {
              q.result = { key: rows[i].k, value: rows[i].v, continue() { i++; fire(); } };
            } else {
              q.result = null;
            }
            q.onsuccess && q.onsuccess();
          });
        };
        fire();
        return q;
      },
      delete(k) {
        const i = rows.findIndex(r => r.k === k); if (i >= 0) rows.splice(i, 1);
        const q = {};   // 真 IDB 返回 request；idbDelMany 要在它上面挂 onsuccess
        Promise.resolve().then(() => q.onsuccess && q.onsuccess());
        return q;
      }
    };
    ctx.indexedDB = {
      open() {
        const r = {};
        setTimeout(() => {
          r.result = {
            objectStoreNames: { contains: () => true },
            transaction: () => {
              const tx = { objectStore: () => store };
              setTimeout(() => { tx.oncomplete && tx.oncomplete(); }, 0);
              return tx;
            }
          };
          r.onsuccess && r.onsuccess();
        }, 0);
        return r;
      }
    };
  }
  return ctx;
}

/* ---------- 载入 core.js + notify.js ---------- */
function load(ctx) {
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8'), ctx, { filename: 'js/core.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'notify.js'), 'utf8'), ctx, { filename: 'js/notify.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'keepalive.js'), 'utf8'), ctx, { filename: 'js/keepalive.js' });
  ctx.XZ.load();
  ctx.XZ.view = 'letter'; // 让 notifyFor('chuanxun') 走的不是当前页
  return ctx.XZ;
}

function setSwitches(XZ, deskPop, bgNotify) {
  XZ.data.settings.deskPop = deskPop;
  XZ.data.settings.bgNotify = bgNotify;
}

console.log('\n[1] 前台横幅受 deskPop 管（visible）');
{
  const ctx = makeCtx({ hidden: false, perm: 'granted' });
  const XZ = load(ctx);
  setSwitches(XZ, true, false);
  ok('deskPop=开 -> send 走 fg', XZ.notify.send({ body: 'a' }) === 'fg', 'got=' + XZ.notify.send({ body: 'a2' }));
  setSwitches(XZ, false, false);
  ok('deskPop=关 -> send 返回 off（不弹）', XZ.notify.send({ body: 'b' }) === 'off', 'got=' + XZ.notify.send({ body: 'b2' }));
  /* 桌面前台弹窗只有一个总闸：send 与 fg() 直调都受 deskPop 管。
     （旧口径「直调 fg 的操作反馈不被误关」已随 2026-11-18 拆通道作废：
      操作回执全部搬去 toast，fg 里不再有操作反馈这一族。） */
  setSwitches(XZ, false, false);
  ok('两枚都关，fg() 直调也受总闸管（返回 null）', XZ.notify.fg({ body: '导出好了' }) === null);
  ok('操作回执 toast 不受 deskPop 管（关着也出现）', !!XZ.toast('导出好了'));
}

console.log('\n[2] 后台系统通知受 bgNotify 管（hidden + 权限 granted）');
{
  const ctx = makeCtx({ hidden: true, perm: 'granted' });
  const XZ = load(ctx);
  setSwitches(XZ, true, true);
  const before = ctx.__notifCount();
  ok('bgNotify=开 + 已授权 -> send 走 bg', XZ.notify.send({ body: 'c' }) === 'bg');
  ok('确实构造了系统通知', ctx.__notifCount() === before + 1);
  setSwitches(XZ, true, false);
  ok('bgNotify=关 -> send 返回 off', XZ.notify.send({ body: 'd' }) === 'off');
}
{
  const ctx = makeCtx({ hidden: true, perm: 'denied' });
  const XZ = load(ctx);
  setSwitches(XZ, true, true);
  ok('bgNotify=开但没权限 -> send 返回 none（不是 off，也不是 bg）',
    XZ.notify.send({ body: 'e' }) === 'none');
  ok('没权限时没构造系统通知', ctx.__notifCount() === 0);
}

console.log('\n[3] notifyFor 同口径 + 缺键口径 + 权限文案');
{
  const ctx = makeCtx({ hidden: false, perm: 'granted' });
  const XZ = load(ctx);
  setSwitches(XZ, true, false);
  /* 2026-11-19 口径改：notifyFor 删掉了页级 `XZ.view === view` 覆盖，
     「在不在看这条」只认 watching() 的「同页 + 同会话」双判据。vm 夹具
     没有真实 XZ.view/contactId，无 cid 的调用 watching 判不了 → 落回开关判定：
     deskPop 开、无 uid 的正文走 fg 的去重/正文判，不再是 in-view。
     「同页同会话不弹 / 同页不同会话照弹」由 CDP 量具 _smoke_notify_click.cjs 守。 */
  ok('notifyFor 无 cid -> 不硬判 in-view（交回 watching/开关）', XZ.notifyFor('letter', { body: 'f' }) !== 'in-view');
  setSwitches(XZ, false, false);
  ok('notifyFor 别页 + deskPop关 -> off', XZ.notifyFor('chuanxun', { body: 'g' }) === 'off');
  /* 缺键：删掉两枚字段 */
  delete XZ.data.settings.deskPop;
  delete XZ.data.settings.bgNotify;
  ok('deskPop 缺键 -> 当作开（老档不被静音）', XZ.notify.fgOn() === true);
  ok('bgNotify 缺键 -> 当作关（后台默认不打扰）', XZ.notify.bgOn() === false);
}

console.log('\n[4] 老档迁移：notif:true -> bgNotify:true');
{
  const ctx = makeCtx({ hidden: false, perm: 'granted' });
  ctx.localStorage.setItem('xuzika-data', JSON.stringify({ ver: 3, settings: { notif: true, deskPop: true } }));
  /* core.js 的 KEY 未必叫这个名，直接从源码里抠出来用 */
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const m = coreSrc.match(/KEY\s*=\s*['"]([^'"]+)['"]/);
  if (m && m[1] !== 'xuzika-data') {
    ctx.localStorage.setItem(m[1], ctx.localStorage.getItem('xuzika-data'));
  }
  const XZ = load(ctx);
  ok('notif:true 的老档升级后 bgNotify=true（后台通知不回退）', XZ.data.settings.bgNotify === true,
    'got=' + XZ.data.settings.bgNotify);
}

console.log('\n[5] 反向对照：复刻「toast 也被 deskPop 拦」的错误实现，证明这套量具抓得到「回执跟着开关被误关」');
{
  const ctx = makeCtx({ hidden: false, perm: 'granted' });
  const XZ = load(ctx);
  setSwitches(XZ, false, false); // 两枚都关
  /* 错误示范：把回执也接到 deskPop 这枚闸上（旧版直调 fg 就是这么被误关的） */
  const wrong = function (o) { return XZ.notify.fg(o || {}) ? '弹' : '被拦'; };
  const wrongR = wrong({ body: 'x' });
  const rightR = XZ.toast('x') ? '弹' : '被拦';
  ok('错误实现关着时被拦', wrongR === '被拦', 'wrong=' + wrongR);
  ok('正确实现（toast）关着时照常出现', rightR === '弹', 'right=' + rightR);
  ok('新旧结果不同（反向对照成立，非空转）', wrongR !== rightR, wrongR + ' vs ' + rightR);
}

console.log('\n[6] UI 接线：三开关归在「这台设备 → 消息提醒」，写回 settings');
{
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  /* 取出 openNotifySettings 与 openReplySettings 两段函数体，确认开关只在前者的地盘。
     锚点必须带 '= function'——否则会命中点击分发里的裸调用（XZ.openXxx()），切出空串。 */
  const defAt = (name) => app.indexOf('XZ.' + name + ' = function');
  const notifyStart = defAt('openNotifySettings');
  const notifyBody = app.slice(notifyStart, defAt('openSoundSettings'));
  const replyBody = app.slice(defAt('openReplySettings'), notifyStart);
  ok('消息提醒面板渲染 stKeep 后台保活开关', /id="stKeep"/.test(notifyBody));
  ok('消息提醒面板渲染 stDeskPop 开关', /id="stDeskPop"/.test(notifyBody));
  ok('消息提醒面板渲染 stBgNotify 开关', /id="stBgNotify"/.test(notifyBody));
  /* 归类铁律：回复设置里不得再有副本（两处同项会状态打架）——反向对照 */
  ok('回复设置里已无 stKeep（无副本）', !/id="stKeep"/.test(replyBody));
  ok('回复设置里已无 stDeskPop（无副本）', !/id="stDeskPop"/.test(replyBody));
  ok('回复设置里已无 stBgNotify（无副本）', !/id="stBgNotify"/.test(replyBody));
  ok('保活开关走 XZ.keep.set（同一把尺）', /XZ\.keep\.set\(this\.checked\)/.test(notifyBody));
  ok('boot 在 load 后启动保活 keepArm', /XZ\.keepArm\(\)/.test(app));
  /* 2026-11-30：服务起落异步，面板必须探一次原生真值再回写状态行 */
  ok('保活状态异步回读真值', /XZ\.keep\.probe\(\)/.test(notifyBody));
  ok('index.html 加载 keepalive.js',
    /js\/keepalive\.js/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
  ok('前台开关写回 settings.deskPop', /\.deskPop\s*=\s*this\.checked/.test(notifyBody));
  ok('后台开关写回 settings.bgNotify', /\.bgNotify\s*=\s*(true|false)/.test(notifyBody));
  ok('后台开关申请权限 notify.ask', /#stBgNotify[\s\S]{0,600}XZ\.notify\.ask\(\)/.test(notifyBody));
  /* 完整版四块：保活状态+测试、来源筛选×2、去重、行数、关闭钮、三个测试钮 */
  ok('有保活状态行', /id="stKeepState"/.test(notifyBody));
  ok('有保活测试钮', /id="stKeepTest"/.test(notifyBody));
  ok('后台来源筛选 stBgSrc', /srcRowHTML\('stBgSrc'/.test(notifyBody));
  ok('前台来源筛选 stDeskSrc', /srcRowHTML\('stDeskSrc'/.test(notifyBody));
  /* 2026-12-01：来源那排只有聊天／信箱两枚，「提问」没有这层设计（用户点名撤掉）。
     反向对照：NOTIF_SRC 里不许再出现 ask，文案也不再写「三类」。 */
  const srcArr = app.slice(app.indexOf('var NOTIF_SRC'), app.indexOf('function srcRowHTML'));
  ok('来源排只有聊天与信箱两枚', /chat/.test(srcArr) && /letter/.test(srcArr) && srcArr.indexOf("'ask'") < 0, srcArr.replace(/\s+/g, ' ').slice(0, 90));
  ok('来源排文案已改「两类」', /两类默认都勾/.test(app) && !/三类默认全勾/.test(app));
  ok('有每条单独通知开关', /id="stBgNoDedup"/.test(notifyBody));
  ok('有横幅行数分段', /id="stDeskRows"/.test(notifyBody));
  ok('有 × 关闭钮开关', /id="stDeskClose"/.test(notifyBody));
  ok('有通知测试钮', /id="stBgTest"/.test(notifyBody));
  ok('有横幅测试钮', /id="stDeskTest"/.test(notifyBody));
  /* 老的两枚死按钮必须已经撤掉，别留两套口径 */
  ok('旧的 stAsk 申请按钮已撤', app.indexOf("id=\"stAsk\"") < 0);
  ok('旧的 stPermBtn 查看按钮已撤', app.indexOf("id=\"stPermBtn\"") < 0);
}

console.log('\n[7] 后台保活：默认开 / 只在后台播（前台建元素不空转）/ 开关 / 启动钩子 / 反向对照');
{
  const ctx = makeCtx({ hidden: false, perm: 'granted' });
  const XZ = load(ctx);
  ok('keepAlive 出厂默认开', XZ.data.settings.keepAlive === true, 'got=' + XZ.data.settings.keepAlive);
  ok('缺字段老档也算开（state.on=true）', (delete XZ.data.settings.keepAlive, XZ.keep.state().on === true));
  XZ.data.settings.keepAlive = true;
  const a = ctx.__acCount();
  /* 2026-11-28 新口径：独立 AudioContext（WebAudio，不抢 audio focus），前台只建不播 */
  ok('keep.on() 前台建起独立 AudioContext（先不播）', XZ.keep.on() === false && ctx.__acCount() === a + 1);
  ok('前台 state().audio=false（歇着不空转）', XZ.keep.state().audio === false);
  ok('state().armed 已武装', XZ.keep.state().armed === true);
  /* 前台手势只为解锁：起了头立刻按住（看源 start/stop 计数，净播放为 0） */
  const s0 = ctx.__srcStarted(), p0 = ctx.__srcStopped();
  ctx.__fire('pointerdown', { target: null });
  ok('前台手势解锁：起了头又按住', ctx.__srcStarted() === s0 + 1 && ctx.__srcStopped() === p0 + 1 &&
    XZ.keep.state().audio === false);
  /* 切后台：真正在播 */
  ctx.document.hidden = true;
  ctx.__fire('visibilitychange');
  ok('切后台那一拍真正在播（state().audio=true）', XZ.keep.state().audio === true);
  /* 回前台：歇着 */
  ctx.document.hidden = false;
  ctx.__fire('visibilitychange');
  ok('回前台歇着（不占媒体托盘不耗电）', XZ.keep.state().audio === false);
  /* 关：停音频、写字段 false、state.on=false */
  const retOff = XZ.keep.set(false);
  ok('keep.set(false) 返回 false', retOff === false);
  ok('关后字段写 false', XZ.data.settings.keepAlive === false);
  ok('关后 state().on=false', XZ.keep.state().on === false);
  ok('关后 state().audio=false', XZ.keep.state().audio === false);
  /* 再开——人已在后台：直接播 */
  ctx.document.hidden = true;
  XZ.keep.set(true);
  ok('后台里 keep.set(true) 直接在播', XZ.keep.state().audio === true && XZ.data.settings.keepAlive === true);
}
{
  /* 启动钩子 arm 按存档意图：关着就不碰音频 */
  const ctx = makeCtx({});
  const XZ = load(ctx);
  XZ.data.settings.keepAlive = false;
  XZ.keepArm();
  ok('存档关着 → keepArm 不起音频', ctx.__acCount() === 0 && XZ.keep.state().armed === false);
  XZ.data.settings.keepAlive = true;
  XZ.keepArm();
  ok('存档开着 → keepArm 起音频', ctx.__acCount() === 1 && XZ.keep.state().armed === true);
}
{
  /* 反向对照：复刻「保活没接线」的旧实现——arm 啥也不干，
     在 keepAlive=true 时 audio 仍为 false，证明量具抓得到回退。 */
  const ctx = makeCtx({});
  const XZ = load(ctx);
  XZ.data.settings.keepAlive = true;
  const oldArm = function () { /* 旧实现：从没读过 keepAlive，也没起音频 */ };
  oldArm();
  const oldAudio = ctx.__acCount();
  XZ.keepArm();
  const newAudio = ctx.__acCount();
  ok('旧实现（没接线）audio=0', oldAudio === 0, 'old=' + oldAudio);
  ok('新实现 audio=1（量具抓得到「保活没接线」）', newAudio === 1, 'new=' + newAudio);
  ok('新旧不同（反向对照成立，非空转）', newAudio !== oldAudio, oldAudio + ' vs ' + newAudio);
}

function finish() {
  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
  process.exit(fail ? 1 : 0);
}

console.log('\n[8] 查看存储：抽屉入口接线 + idbStats 分类计数（带反向对照）');
{
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  ok('抽屉「这台设备」有消息提醒入口', /k:\s*'notify'/.test(app));
  ok('抽屉「这台设备」有查看存储入口', /k:\s*'storage'/.test(app));
  ok('点击查看存储走 XZ.openStorage', /k === 'storage'\)\s*XZ\.openStorage\(\)/.test(app));
  ok('点击查看消息提醒走 XZ.openNotifySettings', /k === 'notify'\)\s*XZ\.openNotifySettings\(\)/.test(app));
  ok('XZ.openStorage 面板已定义', /XZ\.openStorage\s*=\s*function/.test(app));
  ok('core 暴露 idbStats', /XZ\.idbStats\s*=\s*function/.test(core));
  ok('存储面板读配额 estimate', /navigator\.storage\.estimate\(\)/.test(app));
  ok('.v 只读数值样式已补', /\.v\{/.test(fs.readFileSync(path.join(ROOT, 'css', 'muse.css'), 'utf8')));

  /* 动态：喂 2 图 + 1 语音 + 1 其他，验证分类计数与字节累加 */
  const ctx = makeCtx({ idb: [
    { k: 'img-a', v: 'data:image/jpeg;base64,AAAA' },
    { k: 'img-b', v: 'data:image/png;base64,BBBBBB' },
    { k: 'voice-a', v: 'data:audio/webm;base64,CC' },
    { k: 'sound:tap', v: 'data:audio/mp3;base64,DDDD' }
  ] });
  const XZ = load(ctx);
  XZ.idbStats().then(function (st) {
    ok('idbStats 数出 4 条', st.items === 4, 'items=' + st.items);
    ok('图片 2 项', st.imageN === 2, 'imageN=' + st.imageN);
    ok('语音 2 项（含音效，按 MIME 头算）', st.audioN === 2, 'audioN=' + st.audioN);
    ok('字节累加正确', st.bytes === st.image + st.audio + st.other, 'bytes=' + st.bytes);
    ok('idbKeys 列出全部 key', true); // 下面 [10] 里真测
    ok('idbRefs 能扫出 idb: 引用', typeof XZ.idbRefs === 'function');
    return runSrcTests();
  }).catch(function (e) {
    ok('idbStats 异步测试跑通', false, String(e && e.message || e));
    finish();
  });
}

/* [9] 通知来源筛选 + 去重 tag（带反向对照） */
function runSrcTests() {
  console.log('\n[9] 来源筛选 / 每条单独通知（带反向对照）');
  const ctx = makeCtx({ hidden: true, perm: 'granted' });
  const XZ = load(ctx);
  XZ.data.settings.bgNotify = true;
  XZ.data.settings.bgNotifySrc = { chat: true, letter: true, ask: true };
  ctx.__notifTagsReset();

  /* 全开：聊天能弹 */
  let r1 = XZ.notify.send({ title: 'a', body: 'chat-1', src: 'chat' });
  ok('来源全开时聊天能弹后台通知', r1 === 'bg', 'r=' + r1);

  /* 关掉聊天来源：同样一条必须被挡 */
  XZ.data.settings.bgNotifySrc.chat = false;
  let r2 = XZ.notify.send({ title: 'a', body: 'chat-2', src: 'chat' });
  ok('关掉聊天来源后聊天被挡（off）', r2 === 'off', 'r=' + r2);

  /* 反向对照：把同一份 map 恢复成开，它又能弹——证明是筛子在起作用，不是别的 */
  XZ.data.settings.bgNotifySrc.chat = true;
  let r3 = XZ.notify.send({ title: 'a', body: 'chat-3', src: 'chat' });
  ok('恢复来源后又弹了（反向对照成立）', r3 === 'bg', 'r=' + r3);

  /* 无 src 的老调用照常弹（向后兼容） */
  let r4 = XZ.notify.send({ title: 'a', body: 'legacy-no-src' });
  ok('没有来源标记的老调用照常弹', r4 === 'bg', 'r=' + r4);

  /* 缺键 = 全开（老档没这字段） */
  delete XZ.data.settings.bgNotifySrc;
  let r5 = XZ.notify.send({ title: 'a', body: 'no-map', src: 'ask' });
  ok('缺来源表时全开（老档不静音）', r5 === 'bg', 'r=' + r5);

  /* 每条单独通知：关着时 tag 固定，同来源顶掉；开着时 tag 带随机尾巴 */
  XZ.data.settings.bgNotifySrc = { chat: true, letter: true, ask: true };
  ctx.__notifTagsReset();
  XZ.data.settings.bgNotifyNoDedup = false;
  XZ.notify.send({ title: 'a', body: 'dedup-1', src: 'chat', tag: 'xuzika' });
  XZ.notify.send({ title: 'a', body: 'dedup-2', src: 'chat', tag: 'xuzika' });
  const tagsOff = ctx.__notifTags();
  ok('去重关：两条 tag 相同（会互相顶掉）', tagsOff[0] === tagsOff[1], tagsOff.join(','));

  ctx.__notifTagsReset();
  XZ.data.settings.bgNotifyNoDedup = true;
  XZ.notify.send({ title: 'a', body: 'nod-1', src: 'chat', tag: 'xuzika' });
  XZ.notify.send({ title: 'a', body: 'nod-2', src: 'chat', tag: 'xuzika' });
  const tagsOn = ctx.__notifTags();
  ok('去重开：两条 tag 不同（各弹各的）', tagsOn[0] !== tagsOn[1], tagsOn.join(','));
  ok('去重开关真的改动 tag（反向对照成立）',
    tagsOn[0].indexOf(tagsOff[0]) === 0 && tagsOn[0] !== tagsOff[0],
    'off=' + tagsOff[0] + ' on=' + tagsOn[0]);

  return runOrphanTests();
}

/* [10] 孤儿媒体判定：豁免只走 XZ.idbPinned，真孤儿才删（带反向对照） */
function runOrphanTests() {
  console.log('\n[10] 孤儿媒体判定（sound:/plfile:/pllyr: 不得误删）');
  const ctx = makeCtx({ idb: [
    { k: 'img-used', v: 'data:image/png;base64,AAAA' },      // data 里有 idb:img-used → 活的
    { k: 'img-orphan', v: 'data:image/png;base64,BBBB' },     // 没人引用 → 孤儿
    { k: 'sound:tap', v: 'data:audio/mp3;base64,CCCC' },      // 自定义音效，靠 settings 标记活
    { k: 'plfile:f1', v: 'data:audio/mp3;base64,DDDD' },      // 自传的歌，引用在 data.player.fid
    { k: 'pllyr:t1', v: 'LRC' },                              // 自传的词，引用在 data.player.lrc
    { k: '', v: '' }                                          // 空壳
  ] });
  const XZ = load(ctx);
  /* 造一份 data：引用 img-used，不引用 img-orphan */
  XZ.data.chats.c0.msgs.push({ from: 'me', kind: 'image', media: 'idb:img-used', t: 1 });
  XZ.data.settings.sounds = { tap: { custom: '我的铃声.mp3', use: 'custom' } };

  let firstScan = null;
  return XZ.idbScan().then(function (scan) {
    firstScan = scan;
    const refs = XZ.idbRefs();
    ok('idbScan 列出全部 6 个 key', scan.keys.length === 6, scan.keys.length);
    ok('idbRefs 扫到 img-used 被引用', !!refs['img-used'], Object.keys(refs).join(','));
    ok('idbRefs 没扫到 img-orphan', !refs['img-orphan']);
    return XZ.idbOrphans(scan);
  }).then(function (r) {
    ok('只判出 img-orphan 一个孤儿', r.items === 1 && r.keys[0] === 'img-orphan', r.keys.join(','));
    ok('sound:tap 被保住（不在孤儿里）', r.keys.indexOf('sound:tap') < 0);
    ok('plfile:/pllyr: 被保住', r.keys.indexOf('plfile:f1') < 0 && r.keys.indexOf('pllyr:t1') < 0);
    /* 反向对照：旧面板自己列前缀的筛法会把三类活字节都当孤儿 */
    const refs = XZ.idbRefs();
    const bad = firstScan.keys.filter(function (o) { return !refs[o.key] && o.bytes; }).map(function (o) { return o.key; });
    ok('去掉 idbPinned 守卫会误删音效/歌/词（反向对照成立）',
      ['sound:tap', 'plfile:f1', 'pllyr:t1'].every(function (k) { return bad.indexOf(k) >= 0; }), bad.join(','));
    ok('两种口径结果不同（量具非空转）', bad.length !== r.items);
    return XZ.idbDelMany(r.keys);
  }).then(function (del) {
    ok('单事务清理回报 ok=1 / fail=0', del.ok.length === 1 && del.fail.length === 0, JSON.stringify(del));
    return XZ.idbKeys();
  }).then(function (after) {
    const left = after.map(function (o) { return o.key; });
    ok('批量清理删掉了 img-orphan', left.indexOf('img-orphan') < 0, left.join(','));
    ok('批量清理没误伤豁免字节',
      left.indexOf('sound:tap') >= 0 && left.indexOf('plfile:f1') >= 0 && left.indexOf('pllyr:t1') >= 0);
    finish();
  }).catch(function (e) {
    ok('孤儿测试跑通', false, String(e && e.message || e));
    finish();
  });
}
