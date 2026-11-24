/* ===========================================================
   _smoke_draw_themes.cjs — 字卡库方向隔离 ＋ 字卡抽屉四屉池子接线
   跑法：node tools/_smoke_draw_themes.cjs

   量五件事（2026-11-21 按现状改判）：
   1. 【出厂即空库】三本主题册（没说出口的话 / 想收到的话 / 秘密）不再出厂自带——
      新档 groupById 全是 null，四屉也不再各认各的册子（CD_DRAWS 无 gid）；
   2. 取词池的方向隔离（自造局面）：private 册不进通用池／问句池，但按组抽得到；
      公用主字卡照旧进通用池；
   3. 反向对照：拿掉 private 标记后必须进池（隔离没接线要抓得到）；抽干某一本后
      按组抽必须是空——否则量具就是在空转；
   4. 老存档迁移（v4 → v5）：g-reason 升格成 d-unsaid、老卡一张不丢；
      出厂补种不再发生（SEED_GROUPS 空）；退役清册里的出厂句被认值清理摘走；
   5. 页面接线（静态）：四屉同一口池子（XZ.cdPoolOf 走 pool('main')＝公用＋专属
      两本书，用户 2026-11-21 口径「都应该从公用字卡和专属字卡里抽取」），
      抽取唯一入口 XZ.cdDraw、本体 paneCards、挂载点 #cdPanel、导出保留 theme/private。
   =========================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const SEED = fs.readFileSync(path.join(ROOT, 'js', 'seed.js'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
const PROFILE = fs.readFileSync(path.join(ROOT, 'js', 'view-profile.js'), 'utf8');
const CX = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
const CARDIO = fs.readFileSync(path.join(ROOT, 'js', 'cardio.js'), 'utf8');
let fail = 0, pass = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function makeCtx(saved) {
  const store = new Map();
  if (saved) store.set('xuzika-v1', JSON.stringify(saved));
  const ctx = {};
  ctx.window = ctx;
  ctx.console = console;
  ctx.setTimeout = setTimeout;
  ctx.clearTimeout = clearTimeout;
  ctx.CustomEvent = function (n) { this.type = n; };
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

function load(saved) {
  const ctx = makeCtx(saved);
  vm.createContext(ctx);
  vm.runInContext(SEED, ctx, { filename: 'js/seed.js' });
  vm.runInContext(CORE, ctx, { filename: 'js/core.js' });
  ctx.XZ.load();
  return ctx;   /* window === ctx，SEED_GROUPS / SEED_RETIRED_GROUPS 都挂在它上面 */
}

console.log('\n[1] 出厂即空库：三本主题册不再出厂自带');
const W = load(null);
const XZ = W.XZ;
ok('没说出口的话不在新档里', !XZ.groupById('d-unsaid'));
ok('想收到的话不在新档里', !XZ.groupById('d-wished'));
ok('秘密不在新档里', !XZ.groupById('d-secret'));
ok('四屉定义还在（XZ.CD_DRAWS 四枚）', Array.isArray(XZ.CD_DRAWS) && XZ.CD_DRAWS.length === 4);
ok('【2026-11-21 并口】四屉不再各认各的册子（CD_DRAWS 无 gid 字段）',
  XZ.CD_DRAWS.every(function (x) { return x.gid === undefined; }));

console.log('\n[2] 取词池的方向隔离（自造局面）');
const pubA = XZ.newGroup({ name: '公用主卡', category: '主字卡', scope: 'public' });
XZ.addCards(pubA.id, ['公用一句', '公用两句']);
const pubB = XZ.newGroup({ name: '公用问答', category: '主字卡', scope: 'public', ask: true });
XZ.addCards(pubB.id, ['问句一句']);
const sec = XZ.newGroup({ name: '秘密', category: '主字卡', scope: 'public' });
sec.private = true;
XZ.addCards(sec.id, ['秘密一句', '秘密两句']);
const secretCard = '秘密一句';
const main = XZ.pool('main');
ok('秘密不进通用池', main.indexOf(secretCard) < 0);
ok('公用主字卡仍进通用池', main.indexOf('公用一句') >= 0);
ok('按组抽仍抽得到秘密', XZ.pool({ group: sec.id }).indexOf(secretCard) >= 0);
ok('问句池也不含秘密', XZ.pool('ask').indexOf(secretCard) < 0);
ok('问句池含带 ask 标记的组', XZ.pool('ask').indexOf('问句一句') >= 0);

console.log('\n[3] 反向对照：隔离标记拿掉必须漏');
sec.private = false;
ok('去掉 private 后秘密进通用池 -> 量具抓得到「隔离没接线」',
  XZ.pool('main').indexOf(secretCard) >= 0);
sec.private = true;
ok('恢复 private 后又不进池', XZ.pool('main').indexOf(secretCard) < 0);

const kept = sec.cards;
sec.cards = [];
ok('抽干这一册后按组抽为空 -> 证明不是从通用池乱抽',
  XZ.pick({ group: sec.id }) === '');
sec.cards = kept;

console.log('\n[4] 老存档迁移（v4 → v5）＋退役清册认值清理');
const retiredWished = (W.SEED_RETIRED_GROUPS || []).filter(function (g) { return g.id === 'd-wished'; })[0];
const oldW = load({
  ver: 4,
  contacts: [{ id: 'c0', name: '联系人', sign: '', avatar: '' }],
  activeChat: 'c0',
  groups: [
    { id: 'g-reason', cat: 'reason', name: '没说出口', category: '主字卡', scope: 'public', off: false, cards: ['老卡一句'] },
    { id: 'd-wished', name: '想收到的话', category: '主字卡', scope: 'public', off: false, theme: 'wished',
      cards: (retiredWished && retiredWished.cards ? [retiredWished.cards[0]] : []).concat(['自己添的一句']) }
  ]
});
const old = oldW.XZ;
const migrated = old.groupById('d-unsaid');
ok('g-reason 升格成 d-unsaid', !!migrated && migrated.theme === 'unsaid');
ok('升格时老卡一张不丢', !!migrated && migrated.cards.indexOf('老卡一句') >= 0);
ok('出厂补种不再发生（SEED_GROUPS 已空，夹具里没有的秘密册不再凭空长出来）',
  !(W.SEED_GROUPS || []).length && !old.groupById('d-secret'));
ok('老档退役组的出厂句被认值清理摘走，自己添的留住',
  !!old.groupById('d-wished') && old.groupById('d-wished').cards.indexOf('自己添的一句') >= 0 &&
  !(retiredWished && retiredWished.cards && old.groupById('d-wished').cards.indexOf(retiredWished.cards[0]) >= 0));

console.log('\n[5] 页面接线（静态）');
/* ⚠ 2026-11-21 并口：四屉的池子统一为字卡库「公用＋专属」两本书的主字卡池
   （XZ.pool('main')，cdPoolOf 不再按 gid 认主题册），本体＝view-profile 的 paneCards，
   挂在聊天页 #cdPanel。 */
ok('core 有四屉定义（XZ.CD_DRAWS）', /XZ\.CD_DRAWS = \[/.test(CORE));
ok('【并口】CD_DRAWS 段内不再有 gid',
  ((CORE.match(/XZ\.CD_DRAWS = \[[\s\S]*?\]/) || [''])[0].indexOf('gid') < 0));
ok('【并口】四屉池子走 pool(\'main\')（公用＋专属两本书）',
  /XZ\.cdPoolOf = function[\s\S]{0,220}pool\('main'\)/.test(CORE));
ok('抽取唯一入口 XZ.cdDraw 在 core', /XZ\.cdDraw = function/.test(CORE));
ok('抽屉本体在 view-profile（paneCards 引 CD_DRAWS）',
  /function paneCards/.test(PROFILE) && /XZ\.CD_DRAWS/.test(PROFILE));
ok('空态指路两本书（公用／专属）',
  /还没有能抽的主字卡/.test(PROFILE) && /「公用」或「专属」/.test(PROFILE));
ok('挂载点在聊天页（#cdPanel）', /cdPanel/.test(CX));
ok('导出保留 theme/private（往返后秘密仍不外泄）',
  /theme: typeof g\.theme/.test(CARDIO) && /private: !!g\.private/.test(CARDIO));
ok('导入新组也接住 theme/private',
  /id: XZ\.uid\('g'\)[\s\S]{0,220}private: !!g\.private/.test(CARDIO));

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
