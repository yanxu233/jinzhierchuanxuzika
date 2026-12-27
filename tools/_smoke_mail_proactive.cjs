/* ===========================================================
   _smoke_mail_proactive.cjs — 「联系人会自己写信来」这一条的量具
   跑法：node tools/_smoke_mail_proactive.cjs

   2026-11-18 二批（照言字卡补完整）后量这些：
   1. 出厂口径：XZ.mailCfg() 每一格与 defaults 对齐；
   2. 那口钟：**按人各一条钟**（mailAt[cid]）；首次点检只排期不投；
      到点掷中才落一封，落给那一位、聊天里同时多一行带 letter 的指针；
      过点（回前台/唤醒）照常到点兑现：只掷一次、最多写一封，随即重排未来；
   3. 反向对照：pct=0 / on=false / 额度满 三种闸都得真挡住；
   4. 分册：信带 cid；letterBook 只给这一位的；mailTodayCount 按人各计；
      老信没有 cid 一律归主联系人（旧档零迁移）；
   5. 组信池：颜文字/emoji 进不进池、图片钥匙挡在池外、punct 总闸管不管标点；
   6. 夹图：两类图源各一枚 + 张数区间（反向对照：全关/0 张都不夹）；
   7. 回信：回给**寄信那位**（mailReplyCid，不落此刻开着的那位）、记 replyTo；
   8. 未读语义与接线哨兵：进页不再一把全标读；聊天指针直达那一封。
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

/* 载入 core.js，塞一本有六张主字卡的字卡库（可另加颜文字 / emoji / 图） */
function fresh(patch, extraGroups) {
  const ctx = makeCtx();
  const src = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'js/core.js' });
  ctx.XZ.load();
  ctx.XZ.data.groups = [{
    id: 'g-main', name: '主字卡', category: '主字卡', scope: 'public', contactId: '',
    off: false, ask: false, theme: '', private: false,
    cards: ['今天风大', '记得吃饭', '早点睡', '我在', '别逞强', '想你了']
  }].concat(extraGroups || []);
  ctx.XZ.data.settings.mail = Object.assign({
    on: true, daily: 2, pct: 100, minMin: 1, maxMin: 30,
    minCards: 2, maxCards: 4, replyPct: 100, replyMin: 14, replyMax: 34
  }, patch || {});
  /* 2026-11-20：来信提醒四档（settings.letterMode）出厂 page＝聊天里不再落「点开看」行。
     本量具整本在测指针行与回信行，统一开 chat 档跑；
     出厂 page 档的反向对照单独钉在 [2]（别把默认档改回去）。 */
  ctx.XZ.data.settings.letterMode = 'chat';
  ctx.XZ.__doc = ctx.document;   // 量具要按需改「人在哪一页」
  ctx.XZ.__ctx = ctx;             // 量具可钉死 Math.random
  return ctx.XZ;
}

const IMG_GROUPS = [
  {
    id: 'g-stk', name: '表情包', category: '表情包', scope: 'public', contactId: '',
    off: false, ask: false, theme: '', private: false, cards: ['idb:s1', 'idb:s2']
  },
  {
    id: 'g-pic', name: '图片', category: '图片', scope: 'public', contactId: '',
    off: false, ask: false, theme: '', private: false, cards: ['idb:p1']
  }
];
const TEXT_GROUPS = [
  {
    id: 'g-face', name: '小表情', category: '颜文字', scope: 'public', contactId: '',
    off: false, ask: false, theme: '', private: false, cards: ['(・ω・)']
  },
  {
    id: 'g-thing', name: '物件', category: 'emoji', scope: 'public', contactId: '',
    off: false, ask: false, theme: '', private: false, cards: ['☕']
  }
];

const lettersOf = (XZ) => XZ.letters();
const sysRows = (XZ, cid) => (XZ.chat(cid).msgs || []).filter((m) => m.from === 'system' && m.letter);

/* ---------- 1. 出厂口径 ---------- */
console.log('\n[1] 出厂口径');
{
  const XZ = fresh({});
  delete XZ.data.settings.mail;
  const c = XZ.mailCfg();
  ok('主动写信默认开', c.on === true);
  ok('每天最多 2 封（0＝不写）', c.daily === 2, '→ ' + c.daily);
  ok('到点掷 35%', c.pct === 35, '→ ' + c.pct);
  ok('间隔 1~30 分钟', c.minMin === 1 && c.maxMin === 30, '→ ' + c.minMin + '~' + c.maxMin);
  ok('一封信 10~25 张卡（2026-11-20 晚改小的出厂）', c.minCards === 10 && c.maxCards === 25, '→ ' + c.minCards + '~' + c.maxCards);
  ok('张数上限抬到 999（原先钉在 10）', (() => { XZ.behaviorOf('c0').mail = { minCards: 990, maxCards: 5 }; const t = XZ.mailCfg('c0'); const r = t.minCards === 990 && t.maxCards === 990; XZ.behaviorOf('c0').mail = {}; return r; })());
  ok('回信默认 100%（每封必回）', c.replyPct === 100, '→ ' + c.replyPct);
  ok('回信等 14~34 秒', c.replyMin === 14 && c.replyMax === 34, '→ ' + c.replyMin + '~' + c.replyMax);
  ok('组信默认带颜文字 / emoji', c.useKaomoji === true && c.useEmoji === true);
  ok('信内随机标点默认关（只用空格）', c.punct === false);
  ok('两类图源默认都勾着', c.attachSticker === true && c.attachImage === true);
  ok('夹图 0~1 张（有时期不夹）', c.minImages === 0 && c.maxImages === 1, '→ ' + c.minImages + '~' + c.maxImages);
  ok('当面摊开默认开启', c.pushOn === true);
  ok('摊开概率默认 30%', c.pushPct === 30, '→ ' + c.pushPct);
  ok('老档缺 mail 时不炸（回落出厂）', !!c && typeof c === 'object');
}

/* ---------- 2. 那口钟：按人各一条 ---------- */
console.log('\n[2] 钟：按人各一条，首次只排期');
{
  const XZ = fresh({});
  XZ.data.contacts = [
    { id: 'c0', name: '甲', sign: '', avatar: '', gender: '', status: '', me: { name: '', avatar: '' } },
    { id: 'c1', name: '乙', sign: '', avatar: '', gender: '', status: '', me: { name: '', avatar: '' } }
  ];
  const before = Date.now();
  const r1 = XZ.mailTick();
  ok('首次点检只排期（reason=scheduled）', r1.reason === 'scheduled', '→ ' + r1.reason);
  ok('首次点检不投信', lettersOf(XZ).length === 0, '→ ' + lettersOf(XZ).length + ' 封');
  ok('两位各排了一条钟', typeof XZ.data.mailAt.c0 === 'number' && typeof XZ.data.mailAt.c1 === 'number',
    '→ ' + Object.keys(XZ.data.mailAt).join(','));
  ok('排期落在未来（1~30 分钟内）',
    XZ.data.mailAt.c0 > before && XZ.data.mailAt.c0 <= before + 30 * 60000 + 1000);

  XZ.data.mailAt.c1 = Date.now() - 1000;
  const r2 = XZ.mailTick();
  const ls = lettersOf(XZ);
  ok('到点掷中 → 落一封', r2.wrote === 'proactive' && ls.length === 1, '→ wrote=' + r2.wrote);
  ok('落在编号 c1 那本（cid 记对）', ls[0] && ls[0].cid === 'c1', '→ ' + (ls[0] && ls[0].cid));
  ok('这封记为主动信（kind=proactive）', ls[0] && ls[0].kind === 'proactive');
  ok('这封是 TA 写的、未读', ls[0] && ls[0].from === 'ta' && ls[0].read === false);
  ok('聊天里多一行「点开看」指针（落在 c1 那本）',
    sysRows(XZ, 'c1').length === 1 && sysRows(XZ, 'c1')[0].letter === ls[0].id,
    '→ ' + sysRows(XZ, 'c1').length + ' 行');
  ok('指针用的是写信那位的名字', /乙/.test(sysRows(XZ, 'c1')[0].text || ''), '→ ' + sysRows(XZ, 'c1')[0].text);
  ok('指针没串到别人那本', sysRows(XZ, 'c0').length === 0);
  /* 反向对照（2026-11-20）：来信提醒出厂 page 档＝聊天不落行（住信箱页顶）；chat 档才落。 */
  const rowsBefore = sysRows(XZ, 'c1').length;
  XZ.data.settings.letterMode = 'page';
  XZ.mailDeliver('page 档不来聊天这句', 'proactive', { cid: 'c1' });
  ok('page 档（出厂）聊天里不落指针', sysRows(XZ, 'c1').length === rowsBefore);
  XZ.data.settings.letterMode = 'chat';
  XZ.mailDeliver('chat 档落一句进聊天', 'proactive', { cid: 'c1' });
  ok('chat 档照旧落指针', sysRows(XZ, 'c1').length === rowsBefore + 1);
  ok('投完把这位的钟拨到下一次', XZ.data.mailAt.c1 > Date.now());
  ok('另一位那条钟没被动过', XZ.data.mailAt.c0 > before);
}

/* ---------- 3. 到点兑现：回前台照常写一封、只写一封 ---------- */
console.log('\n[3] 到点兑现：过点十分钟回前台照常写一封');
{
  const XZ = fresh({});
  XZ.nightOn = function () { return false; };
  XZ.mailTick();                                   // 先排期
  XZ.data.mailAt.c0 = Date.now() - 10 * 60000;      // 过点十分钟（iOS 主屏挂起回来）
  const r = XZ.mailTick();
  ok('过期 10 分钟照常兑现写一封', lettersOf(XZ).length === 1, '→ ' + lettersOf(XZ).length + ' 封');
  ok('兑现后重排下一次（wrote=proactive）', r.wrote === 'proactive' && XZ.data.mailAt.c0 > Date.now(), '→ ' + r.wrote);
  const r2 = XZ.mailTick();
  ok('再拍不连发（钟已在未来）', r2.wrote === '' && lettersOf(XZ).length === 1, '→ wrote=' + r2.wrote);
}

/* ---------- 4. 反向对照：三道闸 ---------- */
console.log('\n[4] 反向对照（挡得住才算机制在起作用）');
{
  const XZ = fresh({ pct: 0 });
  XZ.mailTick();
  const seen = [];
  for (let i = 0; i < 8; i++) { XZ.data.mailAt.c0 = Date.now() - 1000; seen.push(XZ.mailTick().reason); }
  ok('pct=0：连跑 8 次 0 封', lettersOf(XZ).length === 0, '→ ' + seen.join(','));
  ok('pct=0：每次都记 miss', seen.every((x) => x === 'miss'), '→ ' + seen.join(','));
}
{
  const XZ = fresh({ on: false });
  XZ.mailTick();
  for (let i = 0; i < 5; i++) { XZ.data.mailAt.c0 = Date.now() - 1000; XZ.mailTick(); }
  ok('总开关关：0 封', lettersOf(XZ).length === 0, '→ ' + lettersOf(XZ).length + ' 封');
}
{
  const XZ = fresh({ daily: 1 });
  XZ.mailTick();
  XZ.data.mailAt.c0 = Date.now() - 1000;
  XZ.mailTick();                                   // 第一封，用掉今天的额度
  const after1 = lettersOf(XZ).length;
  XZ.data.mailAt.c0 = Date.now() - 1000;
  const r = XZ.mailTick();
  ok('额度用完：不再写', lettersOf(XZ).length === after1 && r.reason === 'daily', '→ ' + r.reason);
  const d = new Date(XZ.data.mailAt.c0);
  const tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
  ok('额度用完：钟拨到明天早上（8~12 点）',
    d.toDateString() === tmr.toDateString() && d.getHours() >= 8 && d.getHours() <= 12,
    '→ ' + d.toString().slice(0, 21));
}

/* ---------- 5. 分册：信归谁、计数按人 ---------- */
console.log('\n[5] 分册与计数');
{
  const XZ = fresh({ daily: 1 });
  XZ.data.contacts = [
    { id: 'c0', name: '甲', sign: '', avatar: '', gender: '', status: '', me: { name: '', avatar: '' } },
    { id: 'c1', name: '乙', sign: '', avatar: '', gender: '', status: '', me: { name: '', avatar: '' } }
  ];
  XZ.data.activeChat = 'c0';
  XZ.mailTick();
  XZ.data.mailAt.c0 = Date.now() - 1000; XZ.mailTick();      // 甲的额度用掉
  ok('甲今天 1 封', XZ.mailTodayCount('c0') === 1, '→ ' + XZ.mailTodayCount('c0'));
  ok('乙今天 0 封（不被甲占额度）', XZ.mailTodayCount('c1') === 0, '→ ' + XZ.mailTodayCount('c1'));
  XZ.data.mailAt.c1 = Date.now() - 1000; XZ.mailTick();      // 乙自己也到点了
  ok('乙的钟照样写得出来（按人各计）', XZ.mailTodayCount('c1') === 1, '→ ' + XZ.mailTodayCount('c1'));

  /* 老信没有 cid（分册之前落的）：一律读成主联系人，不当成无主信 */
  XZ.letters().push({ id: 'old1', from: 'ta', kind: 'proactive', text: '旧信', t: Date.now() - 5000, read: true });
  ok('老信归主联系人', XZ.letterCid({ id: 'old1' }) === 'c0');
  ok('letterBook(c1) 只给乙那本',
    XZ.letterBook('c1').every((l) => l.cid === 'c1'),
    '→ ' + XZ.letterBook('c1').length + ' 封');
  ok('letterBook(c0) 收着旧信', XZ.letterBook('c0').some((l) => l.id === 'old1'));
  ok('letterById 按 id 取得到', XZ.letterById('old1') && XZ.letterById('old1').text === '旧信');
}

/* ---------- 6. 组信池：颜文字 / emoji / 图片钥匙 ---------- */
console.log('\n[6] 组信取池');
{
  const XZ = fresh({ minCards: 1, maxCards: 1 }, TEXT_GROUPS.concat(IMG_GROUPS));
  const pool = XZ.letterPool('c0');
  ok('颜文字进池', pool.indexOf('(・ω・)') >= 0);
  ok('emoji 进池', pool.indexOf('☕') >= 0);
  ok('图片钥匙挡在正文池外（idb: 不进正文）', !pool.some((x) => /^idb:/.test(x)));

  XZ.behaviorOf('c0').mail = Object.assign(XZ.mailCfg('c0'), { useKaomoji: false, useEmoji: false });
  const pool2 = XZ.letterPool('c0');
  ok('两枚勾选都关：只剩主字卡', pool2.indexOf('(・ω・)') < 0 && pool2.indexOf('☕') < 0 && pool2.length === 6,
    '→ ' + pool2.length + ' 张');
}
{
  /* punct 总闸：关着＝卡之间固定空格；开着且聊天那边选了符号＝按符号拼 */
  const XZ = fresh({ minCards: 3, maxCards: 3, punct: false });
  XZ.behaviorOf('c0').multiCard = { on: true, pct: 100, min: 2, max: 5, rand: true, syms: ['，'] };
  const a = XZ.letterBody('c0');
  ok('信内总闸关：卡与卡只用空格', a.indexOf('，') < 0 && a.split(' ').length === 3, '→ 「' + a + '」');

  XZ.behaviorOf('c0').mail = Object.assign(XZ.mailCfg('c0'), { punct: true });
  let hit = false;
  for (let i = 0; i < 30; i++) if (XZ.letterBody('c0').indexOf('，') >= 0) { hit = true; break; }
  ok('信内总闸开：按符号池拼（抽得到「，」）', hit);
}

/* ---------- 7. 夹图：两类源 + 张数区间 ---------- */
console.log('\n[7] 信里夹图');
{
  const XZ = fresh({ minImages: 9, maxImages: 9, attachSticker: true, attachImage: true }, IMG_GROUPS);
  const imgs = XZ.mailImgs('c0');
  ok('两类源都勾：池里三张全夹上（顶到库里那么多）', imgs.length === 3, '→ ' + imgs.join(','));
  ok('夹的都是图钥匙', imgs.every((x) => /^idb:/.test(x)));

  XZ.behaviorOf('c0').mail = Object.assign(XZ.mailCfg('c0'), { attachSticker: false });
  const imgs2 = XZ.mailImgs('c0');
  ok('关掉表情包：只剩「图片」那一张', imgs2.length === 1 && imgs2[0] === 'idb:p1', '→ ' + imgs2.join(','));
}
{
  const XZ = fresh({ minImages: 0, maxImages: 0, attachSticker: true, attachImage: true }, IMG_GROUPS);
  ok('上下都 0：一封不夹', XZ.mailImgs('c0').length === 0);
}
{
  const XZ = fresh({ minImages: 0, maxImages: 1, attachSticker: false, attachImage: false }, IMG_GROUPS);
  ok('两类源全关：一封不夹（反向对照）', XZ.mailImgs('c0').length === 0);
}
{
  /* 落库形：一张＝img、两张以上另写 imgs（与聊天侧同一形） */
  const XZ = fresh({ minImages: 2, maxImages: 2, attachSticker: true, attachImage: true }, IMG_GROUPS);
  const l = XZ.mailTest('proactive');
  ok('两图走 imgs（另留第一张在 img）',
    Array.isArray(l.imgs) && l.imgs.length === 2 && l.img === l.imgs[0],
    '→ ' + (l.imgs || []).join(','));
  ok('letterImgsOf 两形都认', XZ.letterImgsOf(l).length === 2 && XZ.letterImgsOf({ img: 'idb:x' }).length === 1);
}

/* ---------- 8. 回信：回给寄信那位、记 replyTo ---------- */
console.log('\n[8] 回信');
{
  const XZ = fresh({ daily: 1 });
  XZ.data.contacts = [
    { id: 'c0', name: '甲', sign: '', avatar: '', gender: '', status: '', me: { name: '', avatar: '' } },
    { id: 'c1', name: '乙', sign: '', avatar: '', gender: '', status: '', me: { name: '', avatar: '' } }
  ];
  XZ.data.activeChat = 'c0';
  /* 甲寄出一封（写信页那一步的落库形） */
  XZ.letters().push({ id: 'sent1', from: 'me', kind: 'sent', text: '给你的信', t: Date.now() - 3000, read: true, cid: 'c0' });
  /* 排一封回信并钉住 sent1，随后又寄出 sent2：到点仍应回 sent1，不串到最新那封。 */
  XZ.mailReplySet('c0', Date.now() - 1, 'sent1');
  XZ.letters().push({ id: 'sent2', from: 'me', kind: 'sent', text: '后来寄出的信', t: Date.now() - 2000, read: true, cid: 'c0' });
  XZ.data.activeChat = 'c1';
  const r = XZ.mailTick();
  const rs = lettersOf(XZ).filter((l) => l.kind === 'reply');
  ok('额度 / 开关都不挡回信', r.wrote === 'reply' && rs.length === 1, '→ wrote=' + r.wrote);
  ok('回信落给寄信那位（c0），不是此刻开着的 c1', rs[0] && rs[0].cid === 'c0', '→ ' + (rs[0] && rs[0].cid));
  ok('回信记着回的是哪封（replyTo）', rs[0] && rs[0].replyTo === 'sent1', '→ ' + (rs[0] && rs[0].replyTo));
  ok('回信留了指针（在 c0 那本）', /回了你一封信/.test(sysRows(XZ, 'c0').map((m) => m.text).join('|')));
  ok('回信落完把 mailReplyAt 清零', XZ.data.mailReplyAt === 0, '→ ' + XZ.data.mailReplyAt);
  ok('回信落完把目标信槽清掉', !(XZ.data.mailReplyToByCid || {}).c0);
  ok('mailTodayCount 不数回信', XZ.mailTodayCount('c0') === 0, '→ ' + XZ.mailTodayCount('c0'));
}
{
  const XZ = fresh({ daily: 1 });
  XZ.letters().push({ id: 'persist-sent', from: 'me', kind: 'sent', text: '刷新后还要回这封', t: Date.now(), read: true, cid: 'c0' });
  XZ.mailReplySet('c0', Date.now() + 60000, 'persist-sent');
  XZ.flush();
  XZ.load();
  ok('在途回信的目标信刷新后仍在', (XZ.data.mailReplyToByCid || {}).c0 === 'persist-sent');
}
{
  const XZ = fresh({ daily: 1 });
  XZ.mailTest('proactive');
  ok('「试一封」确实落进信箱', lettersOf(XZ).length === 1 && !!XZ.letters()[0].test);
  ok('「试一封」不吃今天的额度', XZ.mailTodayCount() === 0, '→ ' + XZ.mailTodayCount());
}

/* ---------- 9. 接线与未读语义（静态哨兵） ---------- */
console.log('\n[9] 接线');
{
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  const letter = fs.readFileSync(path.join(ROOT, 'js', 'view-letter.js'), 'utf8');
  const chat = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
  ok('app.js 起了一口 30 秒的钟', /setInterval\(function \(\) \{/.test(app) && /XZ\.mailTick\(\);/, '');
  ok('app.js 后台那一拍只跑回信（replyOnly）', /if \(document\.hidden\)[\s\S]{0,500}tick\('mailTick', \{ replyOnly: true \}\)/.test(app));
  ok('写信页回信概率读的是 mail.replyPct', /mailCfg\(to\)/.test(letter) && /replyPct/.test(letter));
  ok('写信页把回信排期与目标信写进按人待回钟',
    /XZ\.mailReplySet\(to, at, msg\.id\)/.test(letter) && /mailReplyAtByCid/.test(letter));
  ok('写信页寄出时带 cid（分册）', /cid:\s*to/.test(letter));
  ok('写信页不再进页一把全标读', !/letters\(\)\.forEach\(function \(l\) \{ l\.read = true; \}\)/.test(letter));
  ok('列表有未读记号（.unread）', /unread/.test(letter));
  ok('聊天指针直达那一封（pendingLetter + openLetterById）',
    /pendingLetter/.test(chat) && /openLetterById/.test(chat));
  ok('聊天页认得出带 letter 的 system 行', /data-letter=/.test(chat) && /sys-letter/.test(chat));
  ok('写信页不再自画一套信纸（走 core 的 openLetterSheet）',
    /XZ\.openLetterSheet\(/.test(letter) && !/class="letter-full"/.test(letter));
  ok('聊天页 mount 会掷「当面摊开」', /maybePushLetter/.test(chat));
}

/* ---------- 10. 当面摊开（mbPush）---------- */
console.log('\n[10] 当面摊开信');
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function ctxWith(patch) {
    const XZ = fresh(patch);
    let opened = 0;
    XZ.sheet = function () { opened++; };
    XZ.letters().push({ id: 'u1', from: 'ta', kind: 'proactive', cid: 'c0', text: '未读', t: Date.now(), read: false });
    const doc = XZ.__doc;
    doc.body = { dataset: { view: 'chat' } };
    doc.querySelector = () => null;
    return { XZ, count: () => opened };
  }
  {
    const { XZ, count } = ctxWith({ pushOn: true, pushPct: 100 });
    const hit = XZ.maybePushLetter(null, 0);
    await sleep(60);
    ok('开 + 100% + 有未读 → 摊开一封', hit === true && count() === 1, '→ hit=' + hit + ' opened=' + count());
    ok('摊开即已读', XZ.letterById('u1').read === true);
    ok('摊开时补一行当刻提示（mbPush）',
      XZ.chat('c0').msgs.some((m) => m.from === 'system' && m.mbPush && m.letter === 'u1'));
    ok('系统消息写明联系人写了一封信',
      XZ.chat('c0').msgs.some((m) => m.from === 'system' && m.letter === 'u1' && /写了一封信/.test(m.text || '')));
  }
  {
    const { XZ, count } = ctxWith({ pushOn: true, pushPct: 30 });
    let rolls = 0;
    XZ.__ctx.__rand = () => { rolls++; return .99; };
    vm.runInContext('Math.random = __rand', XZ.__ctx);
    const first = XZ.maybePushLetter(null, 0);
    const second = XZ.maybePushLetter(null, 0);
    await sleep(60);
    ok('30% 未中：不摊开', first === false && second === false && count() === 0);
    ok('同一封未读信只掷一次（进页与来信不重复加概率）', rolls === 1, '→ rolls=' + rolls);
  }
  {
    const { XZ, count } = ctxWith({ pushOn: true, pushPct: 30 });
    XZ.push('system', '旧来信提示', { letter: 'u1' }, 'c0');
    let rolls = 0;
    XZ.__ctx.__rand = () => { rolls++; return .1; };
    vm.runInContext('Math.random = __rand', XZ.__ctx);
    const first = XZ.maybePushLetter(null, 0);
    const second = XZ.maybePushLetter(null, 0);
    const decisionRolls = rolls;
    await sleep(60);
    const rows = XZ.chat('c0').msgs.filter((m) => m.from === 'system' && m.letter === 'u1');
    ok('30% 命中：只摊开一次', first === true && second === false && count() === 1 && decisionRolls === 1,
      '→ first=' + first + ' second=' + second + ' opened=' + count() + ' rolls=' + decisionRolls);
    ok('已有来信指针时更新原行，不重复落系统消息', rows.length === 1 && rows[0].mbPush === 1);
    ok('摊开系统消息写明「写了一封信」', rows.length === 1 && /写了一封信/.test(rows[0].text || ''));
  }
  {
    const XZ = fresh({ pushOn: true, pushPct: 100 });
    let opened = 0;
    XZ.sheet = function () { opened++; };
    XZ.letters().push(
      { id: 'old', from: 'ta', kind: 'proactive', cid: 'c0', text: '旧信', t: Date.now() - 2000, read: false },
      { id: 'new', from: 'ta', kind: 'proactive', cid: 'c0', text: '新信', t: Date.now(), read: false }
    );
    XZ.__doc.body = { dataset: { view: 'chat' } };
    XZ.__doc.querySelector = () => null;
    XZ.maybePushLetter(null, 0);
    await sleep(60);
    ok('摊开的是最新那封未读信', opened === 1 && XZ.letterById('new').read === true && XZ.letterById('old').read === false);
  }
  {
    const { XZ, count } = ctxWith({ pushOn: false, pushPct: 100 });
    const hit = XZ.maybePushLetter();
    await sleep(60);
    ok('总开关关（反向对照）→ 不摊开', hit === false && count() === 0);
  }
  {
    const { XZ, count } = ctxWith({ pushOn: true, pushPct: 0 });
    const hit = XZ.maybePushLetter();
    await sleep(60);
    ok('概率 0（反向对照）→ 不摊开', hit === false && count() === 0);
  }
  {
    const { XZ, count } = ctxWith({ pushOn: true, pushPct: 100 });
    XZ.data.letters.forEach((l) => { l.read = true; });
    const hit = XZ.maybePushLetter();
    await sleep(60);
    ok('没有未读（反向对照）→ 不摊开', hit === false && count() === 0);
  }
  {
    const { XZ, count } = ctxWith({ pushOn: true, pushPct: 100 });
    XZ.__doc.body.dataset.view = 'letter';   // 人不在聊天页
    XZ.maybePushLetter(null, 0);
    await sleep(60);
    ok('人不在聊天页（反向对照）→ 不硬开', count() === 0);
  }

  console.log('\n' + (fail ? 'FAIL ' + fail + ' 项 / ' : '') + 'PASS ' + pass + ' 项' + (fail ? '' : '，全绿'));
  process.exit(fail ? 1 : 0);
})();
