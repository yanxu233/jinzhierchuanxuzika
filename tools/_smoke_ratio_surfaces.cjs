/* ===========================================================
   _smoke_ratio_surfaces.cjs — 「TA 取卡」三本占比管到信箱／日程／状态
   跑法：node tools/_smoke_ratio_surfaces.cjs

   2026-12-08 用户口径：「字卡库的联系人取卡的比例只能调整聊天，
   无法调整信箱、日程和状态字卡库」。
   这一支盯三件事：
     1. 占比面板的说明写明信箱／日程／状态，以及「系统预设算大众」的口径；
     2. 核心层三册都走 bookWeighted（而不是各自等权抽）——
        信箱 letterBody（连夹图 mailImgs）、日程 dlGen（连同聊天字卡 whole）、
        状态 pickMisc；
     3. 三个方向各量一遍：
        专属 100% → 只抽专属那本；
        公用 100% → 只抽公用的组；
        大众 100% → 信箱只抽大众组、日程／状态只抽系统预设。
   =========================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
/* XZ_SERVE=dist 时读 dist/ 里的产物（与浏览器量具同一口径）。 */
const SRC = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist', 'js') : path.join(ROOT, 'js');
let fail = 0, pass = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function makeCtx() {
  const store = new Map();
  const ctx = {};
  ctx.window = ctx;
  ctx.console = console;
  ctx.setTimeout = setTimeout;
  ctx.clearTimeout = clearTimeout;
  ctx.setInterval = setInterval;
  ctx.clearInterval = clearInterval;
  ctx.CustomEvent = function (n) { this.type = n; };
  ctx.navigator = { userAgent: '' };
  ctx.document = {
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
    querySelector() { return null; }
  };
  ctx.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  return ctx;
}

/* 一本三书都有的字卡库：大众／公用／专属各一张主字卡（句子上带书签，好认）。 */
const GROUPS = [
  {
    id: 'g-mass', name: '大众组', category: '主字卡', scope: 'mass', contactId: '',
    off: false, ask: false, theme: '', private: false, cards: ['大众卡']
  },
  {
    id: 'g-pub', name: '公用组', category: '主字卡', scope: 'public', contactId: '',
    off: false, ask: false, theme: '', private: false, cards: ['公用卡']
  },
  {
    id: 'g-own', name: '专属组', category: '主字卡', scope: 'own', contactId: 'c0',
    off: false, ask: false, theme: '', private: false, cards: ['专属卡']
  }
];

function fresh() {
  const ctx = makeCtx();
  const seed = fs.readFileSync(path.join(SRC, "seed.js"), 'utf8');
  const src = fs.readFileSync(path.join(SRC, "core.js"), 'utf8');
  vm.createContext(ctx);
  vm.runInContext(seed, ctx, { filename: 'js/seed.js' });
  vm.runInContext(src, ctx, { filename: 'js/core.js' });
  const XZ = ctx.XZ;
  XZ.load();
  XZ.data.groups = GROUPS.map(function (g) {
    return JSON.parse(JSON.stringify(g));
  });
  /* 信：一封一张卡、不夹颜文字/emoji，抽到哪张一眼看得出。 */
  XZ.data.settings.mail = {
    on: true, daily: 2, pct: 100, minMin: 1, maxMin: 30,
    minCards: 1, maxCards: 1, replyPct: 100, replyMin: 14, replyMax: 34,
    useKaomoji: false, useEmoji: false, attachSticker: false, attachImage: false
  };
  /* 日程：独立库抽屉开着（含系统预设），聊天字卡抽屉关着。 */
  XZ.dlSrcSet(true, false);
  XZ.dlAddTo('pub', 'place', '', '公用地点');
  XZ.dlAddTo('own', 'place', '', '专属地点');
  /* 状态：公用组一句、专属组一句；系统预设留着（算大众）。 */
  var gp = XZ.miscNewGroup('status', '公用状态', 'public');
  XZ.miscAdd('status', '公用状态句', gp.id);
  var go = XZ.miscNewGroup('status', '专属状态', 'own');
  XZ.miscAdd('status', '专属状态句', go.id);
  return XZ;
}

function setPct(XZ, mass, pub, own) {
  XZ.bookPctSet('c0', { mass: mass, public: pub, own: own });
}

function sample(fn, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(fn());
  /* 2027-01-02 日程形态灵活：一次可能不抽「在哪里」那一类（空串）——只计真正抽到的卡。 */
  return out.filter(function (v, i) { return v && out.indexOf(v) === i; });
}

console.log('\n[1] 静态：接线与说明');
if (process.env.XZ_SERVE === 'dist') {
  /* dist 里是压缩过的，函数名与空格都没了——静态断言只在源码树跑，
     产物那半边靠下面的运行期断言守。 */
  console.log('  SKIP  dist 产物不做静态文本断言（运行期照跑）');
} else {
  const core = fs.readFileSync(path.join(SRC, "core.js"), 'utf8');
  const cards = fs.readFileSync(path.join(SRC, "view-cards.js"), 'utf8');
  ok('有 pickBooked（按书掷的共同口）', /function pickBooked\s*\(/.test(core));
  ok('信箱池带书（letterPoolAt）', /function letterPoolAt\s*\(/.test(core));
  ok('letterBody 走 pickBooked', /var e = pickBooked\(pool, cid\)/.test(core));
  ok('夹图也按书掷', /var e = pickBooked\(pool, who\)/.test(core));
  ok('日程池带书（dlPoolByBook）', /function dlPoolByBook\s*\(/.test(core));
  ok('聊天字卡整句池带书（dlChatPoolByBook）', /function dlChatPoolByBook\s*\(/.test(core));
  ok('dlGen 的 place/action/msg 走 pickBooked', /var we = pickBooked\(cand, cid\)/.test(core));
  ok('状态池带书（miscPoolByBook）', /XZ\.miscPoolByBook = function/.test(core));
  ok('pickMisc 整册抽走 pickBooked', /var e = pickBooked\(cand, cid\)/.test(core));
  ok('占比面板说明写上信箱／日程／状态',
    /信箱回信、日程、状态都按这一份取/.test(cards));
  ok('说明里交代「系统预设算大众」', /系统预设算「大众」/.test(cards));
}

console.log('\n[2] 专属 100%：三册都只抽专属那本');
{
  const XZ = fresh();
  setPct(XZ, 0, 0, 100);
  const mails = sample(function () { return XZ.letterBody('c0'); }, 120);
  ok('信箱只抽专属卡', mails.length > 0 && mails.every(function (s) { return s === '专属卡'; }),
    JSON.stringify(mails));
  const places = sample(function () { return XZ.dlGen('c0', null).place; }, 120);
  ok('日程（在哪里）只抽专属地点', places.length > 0 && places.every(function (s) { return s === '专属地点'; }),
    JSON.stringify(places));
  const sts = sample(function () { return XZ.pickMisc('status', null, 'c0'); }, 120);
  ok('状态只抽专属状态句', sts.length > 0 && sts.every(function (s) { return s === '专属状态句'; }),
    JSON.stringify(sts));
}

console.log('\n[3] 公用 100%：三册都只抽公用的组');
{
  const XZ = fresh();
  setPct(XZ, 0, 100, 0);
  const mails = sample(function () { return XZ.letterBody('c0'); }, 120);
  ok('信箱只抽公用卡', mails.length > 0 && mails.every(function (s) { return s === '公用卡'; }),
    JSON.stringify(mails));
  const places = sample(function () { return XZ.dlGen('c0', null).place; }, 150);
  ok('日程只抽公用地点', places.length > 0 && places.every(function (s) { return s === '公用地点'; }),
    JSON.stringify(places));
  const sts = sample(function () { return XZ.pickMisc('status', null, 'c0'); }, 150);
  ok('状态只抽公用状态句', sts.length > 0 && sts.every(function (s) { return s === '公用状态句'; }),
    JSON.stringify(sts));
  ok('专属状态句不混进来', sts.indexOf('专属状态句') < 0);
}

console.log('\n[4] 大众 100%：信箱只抽大众组，日程／状态只抽系统预设');
{
  const XZ = fresh();
  setPct(XZ, 100, 0, 0);
  const mails = sample(function () { return XZ.letterBody('c0'); }, 120);
  ok('信箱只抽大众卡', mails.length > 0 && mails.every(function (s) { return s === '大众卡'; }),
    JSON.stringify(mails));
  const defPlace = XZ.DL_DEF.place;
  const places = sample(function () { return XZ.dlGen('c0', null).place; }, 150);
  ok('日程只抽系统预设（大众）',
    places.length > 0 && places.every(function (s) { return defPlace.indexOf(s) >= 0; }),
    JSON.stringify(places));
  const seed = [];
  (typeof XZ.miscPresetGroups === 'function' ? XZ.miscPresetGroups('status') : []).forEach(function (g) {
    (g.cards || []).forEach(function (c) { seed.push(c); });
  });
  const sts = sample(function () { return XZ.pickMisc('status', null, 'c0'); }, 150);
  ok('状态只抽系统预设（大众）',
    seed.length > 0 && sts.length > 0 && sts.every(function (s) { return seed.indexOf(s) >= 0; }),
    JSON.stringify(sts));
}

console.log('\n[5] 反向对照：没卡的那本让份额，不把池子抽空');
{
  const XZ = fresh();
  /* 专属 100%，但把专属那一张摘掉：这一本没货，份额得让给还有卡的几本。 */
  XZ.data.groups = XZ.data.groups.filter(function (g) { return g.scope !== 'own'; });
  setPct(XZ, 0, 0, 100);
  const mails = sample(function () { return XZ.letterBody('c0'); }, 120);
  ok('信箱：专属那本空了仍抽得到（让份额）', mails.length > 0, JSON.stringify(mails));
  XZ.data.dlLib.own = {};
  const places = sample(function () { return XZ.dlGen('c0', null).place; }, 150);
  ok('日程：专属书空了仍抽得到（让份额）', places.length > 0, JSON.stringify(places));
}

console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
process.exit(fail ? 1 : 0);
