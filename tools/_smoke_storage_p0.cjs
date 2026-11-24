/* ===========================================================
   _smoke_storage_p0.cjs — 「查看存储」P0 优化的量具
   跑法：node tools/_smoke_storage_p0.cjs

   量五件事：
   1. 源码接线：本机字节枚举全键（含 xuzika-pics）、就地 refresh 不重开面板、
      写入侧用 XZ.idbPin 登记豁免；
   2. localStats 行为：整份存档 / 内联图 / 其余本机键分组字节正确；
   3. IDB 一次游标：idbScan + idbOrphans(scan) 只开一次 openCursor（旧实现两次）；
   4. 孤儿口径单一来源：sound:/plfile:/pllyr: 受 XZ.idbPinned 保护，
      去掉这层保护的旧筛法会把它们误判成孤儿（反向对照）；
   5. 批量清理：一批 key 只开一个 readwrite 事务；失败回报 fail 且不谎报成功。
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

/* ---------- 浏览器壳（够 core.js 装载即可） ---------- */
function makeCtx(opts) {
  opts = opts || {};
  const ctx = {};
  ctx.window = ctx;
  ctx.console = console;
  ctx.setTimeout = setTimeout;
  ctx.clearTimeout = clearTimeout;
  ctx.requestAnimationFrame = function (fn) { fn(); };
  ctx.CustomEvent = function (n) { this.type = n; };
  ctx.addEventListener = function () {};
  ctx.removeEventListener = function () {};
  function fakeEl() {
    return {
      style: {}, textContent: '', innerHTML: '', children: [], parentNode: null,
      classList: { add() {}, remove() {}, toggle() {} },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      insertBefore(c) { this.children.unshift(c); c.parentNode = this; return c; },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); },
      addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {},
      querySelector() { return fakeEl(); }, closest() { return null; }
    };
  }
  ctx.document = {
    hidden: false, body: null,
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    getElementById(id) { return id === 'app' ? { appendChild() {}, parentNode: null } : null; },
    querySelector() { return null; }, createElement() { return fakeEl(); }
  };
  const mem = new Map();
  Object.keys(opts.ls || {}).forEach(function (k) { mem.set(k, String(opts.ls[k])); });
  ctx.localStorage = {
    get length() { return mem.size; },
    key(i) { return Array.from(mem.keys())[i] || null; },
    getItem(k) { return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { mem.set(k, String(v)); },
    removeItem(k) { mem.delete(k); }
  };
  ctx.navigator = {};
  ctx.Blob = function (parts, o) { this.parts = parts; this.type = o && o.type; };
  ctx.URL = { createObjectURL: function () { return 'blob:x'; } };

  /* IDB mock：数 openCursor / readwrite 事务次数，delete 返回可挂 onsuccess 的 request。 */
  const rows = (opts.idb || []).map(function (o) { return { k: o.k, v: o.v }; });
  let cursorN = 0, writeTxN = 0, readTxN = 0;
  let curTx = null;
  const store = {
    openCursor() {
      cursorN++;
      const q = {};
      let i = 0;
      const fire = () => Promise.resolve().then(function () {
        if (i < rows.length) {
          q.result = { key: rows[i].k, value: rows[i].v, continue() { i++; fire(); } };
        } else q.result = null;
        q.onsuccess && q.onsuccess();
      });
      fire();
      return q;
    },
    delete(k) {
      const q = {};
      const tx = curTx;
      Promise.resolve().then(function () {
        if (opts.failKey === k) {
          q.onerror && q.onerror();
          tx.onerror && tx.onerror();
          tx.onabort && tx.onabort();
          return;
        }
        const idx = rows.findIndex(function (r) { return r.k === k; });
        if (idx >= 0) rows.splice(idx, 1);
        q.onsuccess && q.onsuccess();
      });
      return q;
    }
  };
  ctx.indexedDB = {
    open() {
      const r = {};
      setTimeout(function () {
        r.result = {
          objectStoreNames: { contains: () => true },
          transaction(name, mode) {
            const rw = mode === 'readwrite';   // 真 IDB 第一参是 store 名，第二参才是模式
            if (rw) writeTxN++; else readTxN++;
            const tx = { objectStore: () => store };
            curTx = tx;
            if (rw) setTimeout(function () { tx.oncomplete && tx.oncomplete(); }, 0);
            return tx;
          }
        };
        r.onsuccess && r.onsuccess();
      }, 0);
      return r;
    }
  };
  ctx.__cursorN = function () { return cursorN; };
  ctx.__writeTxN = function () { return writeTxN; };
  ctx.__readTxN = function () { return readTxN; };
  ctx.__rows = function () { return rows.map(function (r) { return r.k; }); };
  return ctx;
}

function load(ctx) {
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8'), ctx, { filename: 'js/core.js' });
  ctx.XZ.load();
  return ctx.XZ;
}

/* 仓库文件是 CRLF，抽函数源码时统一成 LF，免得边界正则被 \r 卡住。 */
const src = function (name) {
  return fs.readFileSync(path.join(ROOT, 'js', name), 'utf8').replace(/\r\n/g, '\n');
};
const app = src('app.js');
const core = src('core.js');
const sound = src('sound.js');
const player = src('player.js');
const storageFn = (app.match(/  XZ\.openStorage = function \(\) \{[\s\S]*?\n  \};\n/) || [''])[0];

console.log('\n[1] 源码接线');
{
  ok('localStats 枚举 localStorage 全键', /function localStats\(\)[\s\S]*?localStorage\.length[\s\S]*?localStorage\.key\(i\)/.test(app));
  ok('本机其他字节含 XZ.PICS_KEY（内联图大头）', /k === XZ\.PICS_KEY/.test(app));
  ok('面板一次扫描喂统计和孤儿判定', /XZ\.idbOrphans\(scan\)/.test(app) && /XZ\.idbScan\(\)/.test(app));
  ok('清理就地 refresh，不再关面板重开', /orphan = null;\s*\n\s*refresh\(\);/.test(storageFn) && !/closeSheet\(\)/.test(storageFn));
  ok('批量清理走 XZ.idbDelMany', /XZ\.idbDelMany\(job\.keys\)/.test(app));
  ok('面板不再自己硬列 sound:/plfile: 前缀', !/indexOf\('sound:'\)/.test(storageFn) && !/plfile\|pllyr/.test(storageFn));
  ok('core 暴露 idbPinned / idbPin 单一豁免表', /XZ\.idbPinned\s*=\s*function/.test(core) && /XZ\.idbPin\s*=\s*function/.test(core));
  ok('写入侧登记 sound: 豁免', /XZ\.idbPin\('sound:'\)/.test(sound));
  ok('写入侧登记 plfile:/pllyr: 豁免', /XZ\.idbPin\('plfile:'\)/.test(player) && /XZ\.idbPin\('pllyr:'\)/.test(player));
  ok('idbRefs 不再截在 12 层', /depth > 20/.test(core));
}

console.log('\n[2] localStats 行为（直接抽函数跑，不整页装载）');
{
  const m = app.match(/(  function localStats\(\) \{[\s\S]*?\n  \})\n\n  XZ\.openStorage/);
  ok('抽到 localStats 源码', !!m);
  if (m) {
    const fnSrc = m[1];
    const ctx2 = {
      XZ: { PICS_KEY: 'xuzika-pics' },
      localStorage: {
        length: 4,
        key(i) { return ['xuzika-v1', 'xuzika-pics', 'xuzika-mail-draft:c0', 'xz.ask.pref'][i]; },
        getItem(k) { return ({ 'xuzika-v1': 'abcd', 'xuzika-pics': 'xy', 'xuzika-mail-draft:c0': '12345', 'xz.ask.pref': 'z' })[k]; }
      }
    };
    vm.createContext(ctx2);
    vm.runInContext(fnSrc + '\nthis.__s = localStats();', ctx2);
    const s = ctx2.__s;
    ok('整份存档 4 字符 = 8 B', s.save === 8, 'save=' + s.save);
    ok('内联图单列 2 字符 = 4 B', s.pics === 4, 'pics=' + s.pics);
    ok('草稿与偏好并成 6 字符 = 12 B / 2 项', s.other === 12 && s.otherN === 2, 'other=' + s.other + ' n=' + s.otherN);
    ok('总计覆盖所有本机键', s.total === 24, 'total=' + s.total);
  }
}

const ORPHAN_ROWS = [
  { k: 'img-used', v: 'data:image/png;base64,AAAA' },
  { k: 'img-orphan', v: 'data:image/png;base64,BBBB' },
  { k: 'sound:tap', v: 'data:audio/mp3;base64,CCCC' },
  { k: 'plfile:f1', v: 'data:audio/mp3;base64,DD' },
  { k: 'pllyr:t1', v: 'ID_LRC' },
  { k: 'zz-empty', v: '' }
];

console.log('\n[3] 一次游标 + 孤儿口径单一来源');
{
  const ctx = makeCtx({ idb: ORPHAN_ROWS });
  const XZ = load(ctx);
  XZ.data.chats.c0.msgs.push({ from: 'me', kind: 'image', media: 'idb:img-used', t: 1 });
  const scanP = XZ.idbScan();
  const cursorsBefore = ctx.__cursorN();
  scanP.then(function (scan) {
    ok('idbScan 只开一次游标', ctx.__cursorN() === cursorsBefore + 1, 'delta=' + (ctx.__cursorN() - cursorsBefore));
    ok('扫描带 key 清单', scan.keys.length === 6 && scan.imageN === 2 && scan.audioN === 2, 'keys=' + scan.keys.length);
    return XZ.idbOrphans(scan);
  }).then(function (r) {
    ok('复用 scan 不再开第二次游标', ctx.__cursorN() === cursorsBefore + 1, 'total=' + ctx.__cursorN());
    ok('唯一孤儿是 img-orphan', r.items === 1 && r.keys[0] === 'img-orphan', r.keys.join(','));
    ok('空壳不占一行', r.keys.indexOf('zz-empty') < 0);
    ok('sound:/plfile:/pllyr: 全部保住', ['sound:tap', 'plfile:f1', 'pllyr:t1'].every(function (k) {
      return XZ.idbPinned(k) && r.keys.indexOf(k) < 0;
    }));
    /* 反向对照：旧面板自己硬列前缀的筛法会把三类活字节误判成孤儿 */
    const refs = XZ.idbRefs();
    const old = scan => scan.keys.filter(function (o) { return !refs[o.key] && o.bytes; }).map(function (o) { return o.key; });
    return XZ.idbScan().then(function (s2) {
      const bad = old(s2);
      ok('去掉 idbPinned 会误判音效/歌/词（反向对照成立）',
        ['sound:tap', 'plfile:f1', 'pllyr:t1'].every(function (k) { return bad.indexOf(k) >= 0; }), bad.join(','));
      ok('两种口径结果不同（量具非空转）', bad.length !== r.items);
      return XZ.idbDelMany(r.keys);
    });
  }).then(function (del) {
    ok('批量清理只开一个 readwrite 事务', ctx.__writeTxN() === 1, 'tx=' + ctx.__writeTxN());
    ok('清理回报 ok=1 / fail=0', del.ok.length === 1 && del.fail.length === 0, JSON.stringify(del));
    ok('孤儿真删掉，豁免与在用都还在',
      ctx.__rows().indexOf('img-orphan') < 0 && ctx.__rows().indexOf('sound:tap') >= 0 && ctx.__rows().indexOf('img-used') >= 0,
      ctx.__rows().join(','));
    return runFailCase();
  }).catch(function (e) {
    ok('[3] 异步测试跑通', false, String(e && e.message || e));
    finish();
  });
}

console.log('\n[4] 批量事务失败不谎报成功');
function runFailCase() {
  const ctx = makeCtx({ idb: [
    { k: 'a1', v: 'data:image/png;base64,AA' },
    { k: 'a2', v: 'data:image/png;base64,BB' }
  ], failKey: 'a2' });
  const XZ = load(ctx);
  return XZ.idbDelMany(['a1', 'a2']).then(function (r) {
    ok('失败项全数落在 fail', r.fail.length === 2 && r.fail.indexOf('a2') >= 0, JSON.stringify(r));
    ok('事务回滚时不报 ok', r.ok.length === 0, 'ok=' + r.ok.length);
    ok('失败也只开一个 readwrite 事务', ctx.__writeTxN() === 1, 'tx=' + ctx.__writeTxN());
    finish();
  }).catch(function (e) {
    ok('[4] 异步测试跑通', false, String(e && e.message || e));
    finish();
  });
}

function finish() {
  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
  process.exitCode = fail ? 1 : 0;   // 别 process.exit()，否则管道里后几行 PASS 会被截掉
}
