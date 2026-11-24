/* ===========================================================
   _smoke_bank_migrate.cjs — 余额出厂 100 万 + 周边旧文案迁移（2026-11-19）
   跑法：node tools/_smoke_bank_migrate.cjs（vm 直载 core.js，无浏览器）

   量这些（带反向对照）：
   1. 空档出厂：my / ta 各 100000000 分（100 万元）
   2. 老档两本都是旧出厂 52000 → load 后各升到 100000000
   3. 老全局账里动过的数不继承：按人账本一律从 100 万起（分家后新口径）
   4. 反向对照：已建好的 per-cid 账本刷新后原样接着用（见 _smoke_wallet_gifts）
   5. 老档缺 rpWallet → rpWallet() 兜底 100000000
   6. 历史周边文案「替TA/他/她付了」→「从自己的余额付了」（system 门铃句 + ta 卡两条都改）
   7. 反向对照 c：已改正的文案（含"从自己的余额付了"）不被二次改
   ⚠ 2026-11-20 应用侧又改了一刀（core.js 迁移 + box.js taBell）：
     「从自己的余额付了」在聊天里分不清是谁的钱 → 门铃句（system 那一族）
     统一成「用 TA 的余额付了」，「拆走」也改成「抽到」；
     **ta 卡（kind:'box'，不是 system）只过第一刀，仍是「从自己的余额付了」**。
     量具按现状断言（system 门铃＝用 TA 的余额付了／ta 卡＝从自己的余额付了）。
   8. 最终赏/隐藏款变体（verb 里没有「周边架」字样）也迁移到
   9. 反向对照 d：非周边消息「我替TA付了货款」、普通 ta 消息、system 普通句「替他付了饭钱」都不误伤
   10. 反向对照 e：已改正文案不被二次改动
   =========================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const KEY = 'xuzika-v1';
const MILLION_FEN = 100000000;
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function makeSandbox(store) {
  const storage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const sandbox = {
    window: {}, localStorage: storage, console,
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

const baseOld = () => ({
  ver: 5,
  me: { name: '我' },
  contacts: [{ id: 'c0', name: '联系人', gender: '' }],
  chats: { c0: { msgs: [] } },
  groups: []
});

(() => {
  /* 1. 空档出厂 */
  let XZ = loadCore({});
  XZ.load();
  ok('空档出厂 my=100万', XZ.rpWallet().my === MILLION_FEN, 'got ' + XZ.rpWallet().my);
  ok('空档出厂 ta=100万', XZ.rpWallet().ta === MILLION_FEN, 'got ' + XZ.rpWallet().ta);
  ok('rpNum 显示 1000000 元', XZ.rpFen(MILLION_FEN) === '1000000 元', 'got ' + XZ.rpFen(MILLION_FEN));

  /* 2. 老档两本都是旧出厂 52000 → 升到 100 万 */
  {
    const store = {}; const d = baseOld();
    d.settings = { rpWallet: { my: 52000, ta: 52000 } };
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store); X.load();
    ok('老档 52000/52000 → my 100万', X.rpWallet().my === MILLION_FEN, 'got ' + X.rpWallet().my);
    ok('老档 52000/52000 → ta 100万', X.rpWallet().ta === MILLION_FEN, 'got ' + X.rpWallet().ta);
  }

  /* 3~4. 老全局账动没动过都不影响新按人账本：每位首次一律 100 万起。
     旧的「动过不碰」是全局一本账时代的口径；账本分家后（2026-11-19）用户口径是
     「每个联系人和我各自默认一百万」，所以老全局账的值一个子都不继承。
     已建过的 per-cid 账本不重置的反向对照见 _smoke_wallet_gifts.cjs。 */
  const walletVariants = [
    ['my 动过(30000)', { my: 30000, ta: 52000 }],
    ['ta 动过(90000)', { my: 52000, ta: 90000 }],
    ['两本都动过', { my: 12345, ta: 67890 }],
    ['新档自己设的 100万以外的数', { my: 200000000, ta: 200000000 }]
  ];
  walletVariants.forEach(([name, wal]) => {
    const store = {}; const d = baseOld();
    d.settings = { rpWallet: wal };
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store); X.load();
    ok('老全局账 ' + name + ' → 按人账仍 100 万起',
      X.rpWallet('c0').my === MILLION_FEN && X.rpWallet('c0').ta === MILLION_FEN,
      'got my=' + X.rpWallet('c0').my + ' ta=' + X.rpWallet('c0').ta);
  });

  /* 5. 老档缺 rpWallet → 兜底 100 万 */
  {
    const store = {}; store[KEY] = JSON.stringify(baseOld());
    const X = loadCore(store); X.load();
    ok('老档缺 rpWallet 兜底 my', X.rpWallet().my === MILLION_FEN, 'got ' + X.rpWallet().my);
    ok('老档缺 rpWallet 兜底 ta', X.rpWallet().ta === MILLION_FEN, 'got ' + X.rpWallet().ta);
  }

  /* 6. 历史「替TA付了」文案迁移：system 门铃句 + ta 卡两条都改 */
  {
    const store = {}; const d = baseOld();
    d.chats.c0.msgs = [
      { id: 'm1', from: 'system', text: 'TA 来你的周边架带走一枚「赏·胶片卡套组」，替 TA 付了 15 元' },
      { id: 'm2', from: 'ta', kind: 'box', text: 'TA 来你的周边架带走一枚「赏·胶片卡套组」，替 TA 付了 15 元' },
      { id: 'm3', from: 'system', text: '他来你的周边架带走一枚「胶片卡套组」，替他付了 8 元' },
      { id: 'm4', from: 'system', text: '她来你的周边架带走一枚，替她付了 22 元' },
      { id: 'm5', from: 'system', text: 'TA 拆出了最终赏「星月」，替 TA 付了 30 元' },
      { id: 'm6', from: 'ta', kind: 'box', text: 'TA 拆出了隐藏款「月食」，替 TA 付了 40 元' }
    ];
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store); X.load();
    const ms = X.data.chats.c0.msgs;
    ok('周边旧文案 system 句已改（门铃句＝用 TA 的余额付了）', ms[0].text.indexOf('用 TA 的余额付了') >= 0 && ms[0].text.indexOf('替') < 0, ms[0].text);
    ok('周边旧文案 ta 卡同步改（卡只过第一刀＝从自己的余额付了）', ms[1].text.indexOf('从自己的余额付了') >= 0 && ms[1].text.indexOf('替') < 0, ms[1].text);
    ok('称呼「他」文案已改', ms[2].text.indexOf('用 TA 的余额付了 8 元') >= 0 && ms[2].text.indexOf('他来') >= 0, ms[2].text);
    ok('称呼「她」文案已改', ms[3].text.indexOf('用 TA 的余额付了 22 元') >= 0, ms[3].text);
    ok('最终赏变体（无「周边架」字样）也改到', ms[4].text.indexOf('用 TA 的余额付了 30 元') >= 0, ms[4].text);
    ok('隐藏款 box 卡（无「周边架」字样）也改到', ms[5].text.indexOf('从自己的余额付了 40 元') >= 0, ms[5].text);
  }

  /* 7~9. 反向对照：已改正的不二次改、非周边不误伤 */
  {
    const store = {}; const d = baseOld();
    d.chats.c0.msgs = [
      { id: 'x1', from: 'system', text: 'TA 从你的周边架拆走一枚，从自己的余额付了 15 元' },
      { id: 'x2', from: 'me', text: '我替TA付了货款' },
      { id: 'x3', from: 'ta', text: '替他付了这句没有周边架三个字' },
      { id: 'x4', from: 'system', text: '我替他付了饭钱，下次记得还' }
    ];
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store); X.load();
    const ms = X.data.chats.c0.msgs;
    ok('反向对照 · 已改正文案落到门铃口径（抽到一枚／用 TA 的余额付了）',
      ms[0].text === 'TA 从你的周边架抽到一枚，用 TA 的余额付了 15 元', ms[0].text);
    ok('反向对照 · 非周边「我替TA付了货款」不误伤', ms[1].text === '我替TA付了货款', ms[1].text);
    ok('反向对照 · 普通 ta 消息的替…付了不误伤', ms[2].text === '替他付了这句没有周边架三个字', ms[2].text);
    ok('反向对照 · system 普通句「替他付了饭钱」不误伤（无周边动词）', ms[3].text === '我替他付了饭钱，下次记得还', ms[3].text);
  }

  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail > 0) process.exit(1);
})();
