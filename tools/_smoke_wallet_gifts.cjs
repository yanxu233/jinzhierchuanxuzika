/* ===========================================================
   _smoke_wallet_gifts.cjs — 每联系人独立余额 + 礼物库/搜索数据面（2026-11-19）
   跑法：node tools/_smoke_wallet_gifts.cjs（vm 直载 core.js，无浏览器）

   量这些：
   1. 空档：当前联系人 my/ta 各 100 万元（100000000 分）
   2. 新联系人第一次进来也是 100 万起账（每个联系人各一本）
   3. 分账隔离：给 c0 扣钱不牵连 c1，ta 那本也各自独立
   4. rpWalletAdd 省略 cid 落当前聊天那本
   5. 老档没有 rpWalletByCid：按人分家，仍各 100 万起（不继承旧的全局账）
   6. 老档已有的 rpWalletByCid 原样接着用（刷新不重置）
   7. 礼物库：17 类、id 唯一、每类 >= 16 件、无宠物母婴、字段齐、价格非负
   8. 搜索数据面：名字/留言/类名随便一个词都能命中，跨类搜得到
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
const base = () => ({
  ver: 5, me: { name: '我' },
  contacts: [{ id: 'c0', name: '小甲', gender: '' }, { id: 'c1', name: '小乙', gender: '' }],
  chats: { c0: { msgs: [] }, c1: { msgs: [] } },
  groups: []
});

(() => {
  console.log('\n=== 每联系人独立余额 ===');
  let XZ = loadCore({});
  XZ.load();
  ok('空档当前联系人 my=100万', XZ.rpWallet().my === MILLION_FEN, 'got ' + XZ.rpWallet().my);
  ok('空档当前联系人 ta=100万', XZ.rpWallet().ta === MILLION_FEN, 'got ' + XZ.rpWallet().ta);
  ok('新联系人 c1 首次也是 100 万', XZ.rpWallet('c1').my === MILLION_FEN && XZ.rpWallet('c1').ta === MILLION_FEN);
  ok('两本是不同对象', XZ.rpWallet('c0') !== XZ.rpWallet('c1'));

  XZ.rpWalletAdd('my', -12345, 'c0');
  ok('c0 扣款生效', XZ.rpWallet('c0').my === MILLION_FEN - 12345, 'got ' + XZ.rpWallet('c0').my);
  ok('c1 完全不受牵连', XZ.rpWallet('c1').my === MILLION_FEN, 'got ' + XZ.rpWallet('c1').my);
  XZ.rpWalletAdd('ta', -777, 'c1');
  ok('c1 的 ta 独立扣款', XZ.rpWallet('c1').ta === MILLION_FEN - 777);
  ok('c0 的 ta 不受牵连', XZ.rpWallet('c0').ta === MILLION_FEN);
  XZ.rpWalletAdd('my', -5); /* 省略 cid 落当前聊天 c0 */
  ok('省略 cid 落当前聊天那本', XZ.rpWallet('c0').my === MILLION_FEN - 12350);
  ok('省略 cid 不误伤 c1', XZ.rpWallet('c1').my === MILLION_FEN);

  console.log('\n=== 老档兼容 ===');
  {
    const store = {}; const d = base();
    d.settings = { rpWallet: { my: 52000, ta: 52000 } }; /* 老全局账，没有 per-cid 桶 */
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store); X.load();
    X.data.activeChat = 'c0';
    ok('老档 c0 按人分家 100 万', X.rpWallet('c0').my === MILLION_FEN, 'got ' + X.rpWallet('c0').my);
    ok('老档 c1 按人分家 100 万', X.rpWallet('c1').ta === MILLION_FEN);
  }
  {
    const store = {}; const d = base();
    d.settings = { rpWallet: { my: 999, ta: 888 }, rpWalletByCid: { c0: { my: 345600, ta: 234500 } } };
    store[KEY] = JSON.stringify(d);
    const X = loadCore(store); X.load();
    ok('已有 per-cid 账原样保留 my', X.rpWallet('c0').my === 345600, 'got ' + X.rpWallet('c0').my);
    ok('已有 per-cid 账原样保留 ta', X.rpWallet('c0').ta === 234500);
    ok('没建过账的联系人仍 100 万', X.rpWallet('c1').my === MILLION_FEN);
  }

  console.log('\n=== 礼物库与搜索数据面 ===');
  const cats = XZ.GIFT_CATS;
  ok('17 类目录', Array.isArray(cats) && cats.length === 17, 'got ' + (cats || []).length);
  ok('没有宠物/母婴类（用户明令）', cats.every((c) => !/宠物|母婴|婴儿|宝宝|尿布|奶瓶|奶嘴|孕妇|辅食/.test(c)), cats.join('/'));
  const ids = XZ.GIFTS.map((g) => g.id);
  ok('礼物 id 全唯一', new Set(ids).size === ids.length, '总数 ' + ids.length);
  ok('礼物 id 无空格', ids.every((id) => !/\s/.test(id)));
  ok('每类 >= 16 件', cats.every((c) => XZ.GIFTS.filter((g) => g.cat === c).length >= 16),
     cats.map((c) => c + ':' + XZ.GIFTS.filter((g) => g.cat === c).length).join(' '));
  ok('字段齐全（id/name/emoji/cat/wish/fen）',
     XZ.GIFTS.every((g) => g.id && g.name && g.emoji && g.cat && g.wish && Number.isFinite(g.fen)));
  ok('价格非负', XZ.GIFTS.every((g) => g.fen >= 0));
  const hit = (q) => XZ.GIFTS.filter((g) =>
    ((g.name || '') + ' ' + (g.wish || '') + ' ' + (g.cat || '') + ' ' + (g.emoji || ''))
      .toLowerCase().indexOf(q.toLowerCase()) >= 0);
  ok('按名字能搜到「围巾」', hit('围巾').some((g) => g.name === '羊绒围巾'));
  ok('按留言能搜到「栗子出锅」', hit('栗子出锅').length > 0);
  ok('按类名跨类搜到「水果」', hit('水果').every((g) => g.cat === '水果') && hit('水果').length >= 25);
  ok('搜不存在的词为空', hit('绝对没有这种礼物xyz').length === 0);

  console.log('\n=== 结果 ===');
  console.log('PASS ' + pass + ' / FAIL ' + fail);
  process.exit(fail ? 1 : 0);
})();
