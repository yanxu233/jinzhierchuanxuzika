/* ===========================================================
   序字卡 · 存档正本（js/archive-idb.js）
   ------------------------------------------------------------
   2026-12-02：主档从 localStorage 挪进 IndexedDB。
   病根写在 js/core.js 的 persist 里也写着：整份存档一只 localStorage 键
   （xuzika-v1），而浏览器给**每个 origin** 的 localStorage 只有 ~10MB
   （量具 _scratch/probe_store_full_apk.cjs 量到 9.94~10.0MB）。
   聊天与信件 2026-12-01 起「一条不删」，档只会长，长到 10MB 写入就被拒。
   IndexedDB 没有这道闸（同一台 estimate 报 120GB），所以正本放这儿。

   三件事的边界：
     · 这个文件只管「一只记录」的读写核对（库 xuzika-archive / 仓 archive / 键 xzarch）。
     · 存档的**格式**仍是 js/core.js 的 serializeData() 那一份串——快照、年轮、
       导入导出都按同一份串走，一个字都不用改。
     · localStorage 仍留一份小档副本（xuzika-v1），那是给老版本、量具与回退用的，
       规则（多小才留、什么时候摘）全在 core.js，这里不掺和。

   ⚠ 单独开一只库，不挤进媒体库 xuzika：那只库有「查看存储 → 清理孤儿」
     与「完整备份」两套游标扫全库，存档混进去会被当成孤儿或被打进备份包。
     =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  var DB = 'xuzika-archive';
  var STORE = 'archive';
  var REC = 'xzarch';

  var dbp = null;
  /* 打开失败不缓存那个 rejected promise（隐私模式、被别的页占着都可能一抖），
     下一次调用重开——与 core 里媒体库那条 db() 同一口径。 */
  function db() {
    if (dbp) return dbp;
    var p = new Promise(function (res, rej) {
      var r;
      try { r = indexedDB.open(DB, 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = function () {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error || new Error('存档库打不开')); };
      r.onblocked = function () { rej(new Error('存档库被别的页占着')); };
    });
    dbp = p;
    p.catch(function () { if (dbp === p) dbp = null; });
    return p;
  }

  XZ.archAvailable = function () {
    return typeof indexedDB !== 'undefined' && !!indexedDB;
  };

  function parseRec(v) {
    var o = null;
    try { o = (typeof v === 'string') ? JSON.parse(v) : v; } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || typeof o.raw !== 'string' || !o.raw) return null;
    return o;
  }

  /* 读正本。没有档案 / 读坏了都回 null（读坏不该把启动掀翻：
     镜像、快照、年轮都还在，core 会按各自的顺序兜底）。 */
  XZ.archGet = function () {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var q;
        try {
          q = d.transaction(STORE, 'readonly').objectStore(STORE).get(REC);
        } catch (e) { rej(e); return; }
        q.onsuccess = function () { res(parseRec(q.result)); };
        q.onerror = function () { rej(q.error || new Error('存档读不出来')); };
      });
    });
  };

  function writeOnce(rec) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx;
        try { tx = d.transaction(STORE, 'readwrite'); } catch (e) { rej(e); return; }
        /* 直接存记录对象，不再 JSON.stringify 一层（2026-12-08）：
           rec.raw 已经是整份存档的 JSON 串，再包一层会把它整份转义一遍——
           两万条聊天时这一下约 40ms（4× 节流），每次落盘都白付一次。
           IDB 用结构化克隆存对象，读回由 parseRec 兼容「串/对象」两种格式。 */
        tx.objectStore(STORE).put(rec, REC);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error || new Error('存档写不进去')); };
        tx.onabort = function () { rej(tx.error || new Error('存档写被中止')); };
      });
    });
  }

  /* 写一份**并回读核对**：只认「rev 与 raw 逐字对上」。
     以前 idbSet 一调用就当写成了，结果 IDB 真写失败时界面还说「已备份」。 */
  function writeVerify(rec) {
    return writeOnce(rec).then(function () {
      return XZ.archGet();
    }).then(function (got) {
      if (!got || revOf(got) !== revOf(rec) || got.raw !== rec.raw) {
        throw new Error('存档回读不一致');
      }
      return { ok: true, rev: revOf(rec), bytes: rec.raw.length };
    });
  }

  function revOf(o) {
    var n = o && o.rev;
    return (typeof n === 'number' && isFinite(n) && n > 0) ? Math.floor(n) : 0;
  }

  /* 一次只写一份：写的时候又来一份，把排队那份换成**新的**（latest wins）。
     排队那份被换掉时，它的 promise 回 {ok:true, superseded:true}——
     调用方不用等它，真正落地的是后面那份。 */
  var busy = false, pending = null;
  function drain() {
    if (busy || !pending) return;
    var job = pending;
    pending = null;
    busy = true;
    writeVerify(job.rec).then(function (r) {
      busy = false;
      job.res(r);
      drain();
    }, function (err) {
      busy = false;
      job.res({ ok: false, error: String((err && err.message) || err || '存档写不进去') });
      drain();
    });
  }
  /* rec: {raw, rev, savedAt}；回 Promise<{ok, rev, bytes} | {ok:false, error}> */
  XZ.archPut = function (raw, rev, savedAt) {
    if (typeof raw !== 'string' || !raw) return Promise.resolve({ ok: false, error: '空档' });
    return new Promise(function (res) {
      if (pending) {
        var old = pending;
        res({ ok: true, superseded: true, rev: old.rec.rev, bytes: old.rec.raw.length });
      }
      pending = {
        res: res,
        rec: { v: 1, rev: revOf({ rev: rev }), savedAt: savedAt || Date.now(), at: Date.now(), bytes: raw.length, raw: raw }
      };
      drain();
    });
  };

  /* 存档正本多大（查看存储用）。读不到回 0。 */
  XZ.archBytes = function () {
    return XZ.archGet().then(function (o) { return o ? o.raw.length : 0; }, function () { return 0; });
  };

  XZ.archClear = function () {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx;
        try { tx = d.transaction(STORE, 'readwrite'); } catch (e) { rej(e); return; }
        tx.objectStore(STORE).clear();
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error || new Error('存档清不掉')); };
        tx.onabort = function () { rej(tx.error || new Error('存档清空被中止')); };
      });
    });
  };
})();
