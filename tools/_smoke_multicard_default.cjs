/* ===========================================================
   _smoke_multicard_default.cjs — 多字卡拼句出厂口径（2026-11-18 两迁）
   跑法：node tools/_smoke_multicard_default.cjs（vm 直载 core.js，无浏览器）

   量这些（带反向对照）：
   1. 空档出厂：开 · 38% · 2~5 张 · 随机标点 · 八枚全开
      （概率 50→38、拼接口径 关→开 两次出厂改动，defaults 与 multiCfg 兜底同一份口径）。
   2. 老档「面板从没动过」的出厂 50：load 后一次性升到 38 ＋ 拼接口径抬到 开·全开。
   3. 反向对照 a：老档 50 但动过张数（max:7）→ 保留 50，不抢改。
   4. 反向对照 b：老档 50 但关过开关（on:false）→ 保留 50。
   5. 反向对照 c：老档 50 但换过符号（syms:['，']）→ 保留 50，且拼接口径不碰
      （rand 保持 false、syms 保持 ['，']——那是他自己设的）。
   6. 反向对照 d：老档 50 但开了随机标点（rand:true）→ 保留 50，syms 不被全开覆盖。
   7. 反向对照 e：rand:false 但 syms 自选过（['，','……']）→ rand/syms 都不碰。
   8. 反向对照 f：rand:true 但 syms 还是 [' ']（自己点开没选符号）→ 不碰。
   9. 新档自己设 70 → 保留 70。
   10. joinCards 实拼：出厂档（rand:true·全开）下 200 条多卡拼接，每条至少一道缝
       落了非空格分隔（统计性反向：rand:false 同跑 200 条全空格＝旧口径复现）。
   11. cardsPerBubble 与 multiCfg 同源：关掉 on 恒 1 张；pct=100 恒 ≥min。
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

/* 最小浏览器桩：core.js 加载期只碰这几样 */
function makeSandbox(store) {
  const storage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const sandbox = {
    window: {},
    localStorage: storage,
    console,
    JSON, Math, Object, Array, String, Number, Boolean, Date, RegExp, Error, isNaN, parseInt, parseFloat,
    setTimeout, clearTimeout, setInterval, clearInterval,
    document: { addEventListener() {}, querySelector: () => null },
    navigator: { userAgent: 'node-smoke' }
  };
  sandbox.window.localStorage = storage;
  sandbox.window.addEventListener = () => {};
  sandbox.window.XZ = {};
  sandbox.globalThis = sandbox;
  return sandbox;
}

function loadCore(store) {
  const sb = makeSandbox(store);
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'), sb, { filename: 'core.js' });
  return sb.window.XZ;
}

const KEY = 'xuzika-v1';
const FULL_SYMS = [' ', '，', '。', '！', '？', '……', '——', '\n'];
const baseOld = () => ({
  ver: 5,
  me: { name: '我' },
  contacts: [{ id: 'c0', name: '联系人', gender: '' }],
  chats: { c0: { msgs: [] } },
  groups: []
});

(() => {
  /* 1. 空档出厂：38 ＋ 随机标点开·全开 */
  let XZ = loadCore({});
  XZ.load();
  ok('空档出厂 pct=38', XZ.multiCfg().pct === 38, 'got ' + XZ.multiCfg().pct);
  ok('出厂拼接口径 开·八枚全开', (() => {
    const c = XZ.multiCfg();
    return c.on === true && c.min === 2 && c.max === 5 && c.rand === true &&
      c.syms.length === 8 && FULL_SYMS.every((s, i) => c.syms[i] === s);
  })(), JSON.stringify(XZ.multiCfg().syms));
  ok('出厂符号池与 XZ.JOIN_SYMS 同序同员', (() => {
    const c = XZ.multiCfg().syms;
    return c.length === XZ.JOIN_SYMS.length && XZ.JOIN_SYMS.every((s, i) => c[i] === s);
  })());

  /* 2. 老档「面板从没动过」的出厂 50 → 一次性升 38 ＋ 拼接口径抬开 */
  const store2 = {};
  const d2 = baseOld();
  d2.settings = { multiCard: { on: true, pct: 50, min: 2, max: 5, rand: false, syms: [' '] } };
  store2[KEY] = JSON.stringify(d2);
  XZ = loadCore(store2);
  XZ.load();
  const c2 = XZ.multiCfg();
  ok('老档出厂50 升到 38', c2.pct === 38, 'got ' + c2.pct);
  ok('老档拼接口径抬到 开·全开', c2.rand === true && c2.syms.length === 8 &&
    FULL_SYMS.every((s, i) => c2.syms[i] === s));

  /* 3~6. 反向对照：用户动过这一组的，一个数都不碰 */
  const variants = [
    ['动过张数 max:7', { max: 7 }],
    ['关过开关 on:false', { on: false }],
    ['换过符号 syms:["，"]', { syms: ['，'] }],
    ['开了随机标点 rand:true', { rand: true }]
  ];
  variants.forEach(([name, patch]) => {
    const store = {};
    const d = baseOld();
    d.settings = { multiCard: Object.assign({ on: true, pct: 50, min: 2, max: 5, rand: false, syms: [' '] }, patch) };
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store);
    X.load();
    ok('反向对照 · ' + name + ' 保留 50', X.multiCfg().pct === 50, 'got ' + X.multiCfg().pct);
  });

  /* 5b~6b. 拼接口径那刀的反向对照：他设过的 rand/syms 一个键不碰 */
  const cfgVariants = [
    ['换过符号 syms:["，"] → rand 不抬、syms 不碰',
      { syms: ['，'] }, false, ['，']],
    ['自选过 syms:["，","……"] → 不碰',
      { syms: ['，', '……'] }, false, ['，', '……']],
    ['rand:true 配 syms:[" "] → 不碰',
      { rand: true, syms: [' '] }, true, [' ']],
    ['关过开关 on:false → rand/syms 照抬（他没动过拼接口径）',
      { on: false }, true, FULL_SYMS]
  ];
  cfgVariants.forEach(([name, patch, wantRand, wantSyms]) => {
    const store = {};
    const d = baseOld();
    d.settings = { multiCard: Object.assign({ on: true, pct: 50, min: 2, max: 5, rand: false, syms: [' '] }, patch) };
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store);
    X.load();
    const c = X.multiCfg();
    ok('拼接口径反向对照 · ' + name, c.rand === wantRand &&
      c.syms.length === wantSyms.length && wantSyms.every((s, i) => c.syms[i] === s),
      'got rand=' + c.rand + ' syms=' + JSON.stringify(c.syms));
  });

  /* 9. 新档自己设 70 → 保留 */
  const store7 = {};
  const d7 = baseOld();
  d7.settings = { multiCard: { on: true, pct: 70, min: 2, max: 5, rand: false, syms: [' '] } };
  store7[KEY] = JSON.stringify(d7);
  XZ = loadCore(store7);
  XZ.load();
  ok('老档 pct=70 保留', XZ.multiCfg().pct === 70, 'got ' + XZ.multiCfg().pct);

  /* 10. joinCards 实拼（出厂档）：
        正向——固定一对卡连拼 400 次，缝上的分隔必须都落在符号池里（含空格），
        且非空格的标点缝大量出现（400 次全空格的概率是 (1/8)^400，直接判 0）；
        反向——rand:false 同跑 200 条，缝上必须全空格（旧口径逐字复现）。 */
  const CARDS = ['今天降温了', '你多穿点', '外面风大', '早点回家', '路上慢点', '到了说一声'];
  function joinPair(randOn, times) {
    XZ.data.settings.multiCard = {
      on: true, pct: 100, min: 2, max: 6, rand: randOn,
      syms: randOn ? FULL_SYMS.slice() : [' ']
    };
    const out = [];
    for (let i = 0; i < times; i++) out.push(XZ.joinCards([CARDS[0], CARDS[1]]));
    return out;
  }
  const POOL_TAIL = FULL_SYMS.slice(1);   // 非空格那七枚
  const pair400 = joinPair(true, 400);
  const expect = new RegExp('^' + CARDS[0] + '(' + FULL_SYMS.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')' + CARDS[1] + '$');
  ok('出厂档缝上分隔全落在符号池内', pair400.every(t => expect.test(t)));
  const punctSeams = pair400.filter(t => POOL_TAIL.some(s => t.indexOf(CARDS[0] + s + CARDS[1]) === 0)).length;
  ok('出厂档标点缝大量出现（>250/400）', punctSeams > 250, 'got ' + punctSeams + '/400');
  const allSpace = joinPair(false, 200).every(t => t === CARDS[0] + ' ' + CARDS[1]);
  ok('反向对照 · rand:false 200 条全空格（旧口径复现）', allSpace);

  /* 11. cardsPerBubble 与 multiCfg 同源 */
  XZ.data.settings.multiCard = { on: false, pct: 38, min: 2, max: 5, rand: true, syms: FULL_SYMS };
  ok('反向对照 · 关掉拼句恒 1 张', XZ.cardsPerBubble() === 1);
  XZ.data.settings.multiCard = { on: true, pct: 100, min: 2, max: 5, rand: true, syms: FULL_SYMS };
  let allIn = true;
  for (let i = 0; i < 200; i++) {
    const n = XZ.cardsPerBubble();
    if (n < 2 || n > 5) { allIn = false; break; }
  }
  ok('pct=100 时 200 次张数全落 2~5', allIn);

  console.log('\n' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
