/* ===========================================================
   _smoke_poke_prob.cjs — 「TA 偶尔拍你一下代替回话」这一条的量具
   跑法：node tools/_smoke_poke_prob.cjs

   2026-11-20 改制：掷签从 core 的 XZ.pokeRoll 挪进了回话链
   （view-chuanxun「回话前先掷一次这一轮是什么形态」），XZ.pokeRoll 函数已不在
   ——旧量具还在调它，被 run_all 第一轮全量逮成「0 PASS 起不来」。
   现在按现状量四件事：
   1. 出厂默认 10 还在 core（defaults 表 + VM load 后实测）；
   2. 回话链接线（静态）：读 s.pokeProb（缺字段兜底 10，不是 0）、
      permOn('poke') 权限闸先行、中了只 push 一条 kind:'poke'（这一轮不写字）；
   3. 链路零件与面板口径：XZ.pokePick（stickers）/ XZ.pokeSay（core）/ PERMS 的
      poke 项 / 面板 input 0~100 夹值与兜底 10；
   4. 反向对照：把接线行从源码里摘掉，probe 必须翻红——证明检查不是恒真。
   纯静态 + VM 读 core，不起浏览器。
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

/* ---------- 垫一个够用的浏览器壳，VM 读 core ---------- */
function makeCtx() {
  const store = new Map();
  const ctx = {};
  ctx.window = ctx;
  ctx.console = console;
  ctx.navigator = { userAgent: '' };
  ctx.setTimeout = setTimeout;
  ctx.clearTimeout = clearTimeout;
  ctx.CustomEvent = function (n) { this.type = n; };
  ctx.document = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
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
function loadCore(ctx) {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'js/core.js' });
  ctx.XZ.load();
  return ctx.XZ;
}

/* ---------- 回话链接线标记（view-chuanxun.js）---------- */
const MARKERS = [
  ['读设置并兜底 5（缺字段不是 0）', "var pp = s.pokeProb == null ? 5 : s.pokeProb;"],
  ['权限闸先行 + 0 档让开 + 掷签', "!isG && XZ.permOn('poke', cid) && pp > 0 && Math.random() * 100 < pp"],
  ['中了只拍一下（kind:"poke"，这一轮不写字）', "XZ.push('ta', act, pextra, cid);"],
  ['动作取自动作库 pokePick（带组 id）', "XZ.pokePickOf ? XZ.pokePickOf()"],
  ['发送格式按抽中的组解析', "XZ.pokeFmtCfg(pk.gid)"],
  ['通知正文走 pokeSay（带格式）', "XZ.pokeSay('ta', act, cid, '', pcfg.fmt, pcfg.tpl)"]
];
function probe(src) {
  return MARKERS.filter(m => src.indexOf(m[1]) < 0).map(m => m[0]);
}

console.log('\n[1] 出厂默认（core）');
{
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  ok('defaults 表里有 pokeProb: 5', /pokeProb: 5/.test(coreSrc));
  const XZ = loadCore(makeCtx());
  ok('load 后 settings.pokeProb === 5', XZ.data.settings.pokeProb === 5,
    '→ ' + XZ.data.settings.pokeProb);
}

console.log('\n[2] 回话链接线（view-chuanxun.js 静态）');
const vcSrc = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
{
  const missing = probe(vcSrc);
  for (const m of MARKERS) ok(m[0], missing.indexOf(m[0]) < 0);
  /* 顺序：掷签在 streakClear 之后、poke push 之前——闸先过，形态后掷。 */
  const iGate = vcSrc.indexOf("!isG && XZ.permOn('poke', cid)");
  const iPush = vcSrc.indexOf("XZ.push('ta', act, pextra, cid);");
  ok('闸在 push 之前（先掷形态再落卡）', iGate > 0 && iPush > iGate,
    'gate@' + iGate + ' push@' + iPush);
}

console.log('\n[3] 链路零件与面板口径');
{
  const stkSrc = fs.readFileSync(path.join(ROOT, 'js', 'stickers.js'), 'utf8');
  ok('XZ.pokePick 还在（stickers.js）', /XZ\.pokePick = function/.test(stkSrc));
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  ok('XZ.pokeSay 还在（core.js）', /XZ\.pokeSay = function/.test(coreSrc));
  ok('PERMS 里还有 poke 这一项', /\{ id: 'poke'/.test(coreSrc));
  const appSrc = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  ok('面板 input 夹在 0~100（min/max）', /id="stPoke"[^>]*min="0" max="100"/.test(appSrc) ||
    /min="0" max="100" value="'\s*\+\s*taD\(taS\(\)\.pokeProb, 5\)/.test(appSrc));
  ok('面板兜底也是 5', /taD\(taS\(\)\.pokeProb, 5\)/.test(appSrc));
}

console.log('\n[4] 反向对照：接线摘掉必须翻红');
{
  const noGate = vcSrc.replace("!isG && XZ.permOn('poke', cid) && ", '');
  ok('摘掉 permOn 闸 -> probe 抓得到', probe(noGate).indexOf('权限闸先行 + 0 档让开 + 掷签') >= 0);
  const noRead = vcSrc.replace("var pp = s.pokeProb == null ? 5 : s.pokeProb;", '');
  ok('摘掉读设置行 -> probe 抓得到', probe(noRead).indexOf('读设置并兜底 5（缺字段不是 0）') >= 0);
  const noPush = vcSrc.replace("XZ.push('ta', act, pextra, cid);", '');
  ok('摘掉拍一拍 push -> probe 抓得到', probe(noPush).indexOf('中了只拍一下（kind:"poke"，这一轮不写字）') >= 0);
}

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
