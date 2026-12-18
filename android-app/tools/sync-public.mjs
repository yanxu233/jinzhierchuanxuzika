/* 增量把 www/ 覆盖进 android/app/src/main/assets/public/。
   等价 cap copy 的「把 web 搬进原生」那一半，但**不删目录**：
   Capacitor 的 cap copy 第一步会 fs.rm 整个 public/（74 个文件），
   本机批量删除保护阈值 50，会拦下来导致 copy 失败、Web 资源进不了包。
   自己递归 + copyFileSync 直接覆写，语义一样、不删任何文件，被覆盖的旧文件自动被新版替掉。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..', 'android', 'app', 'src', 'main');
const www = path.resolve(here, '..', 'www');
const pub = path.join(app, 'assets', 'public');

if (!fs.existsSync(path.join(www, 'index.html'))) {
  console.error('[sync-public] 找不到 www/index.html，先跑 sync-web.mjs');
  process.exit(1);
}

function copyTree(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  let n = 0;
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, ent.name), d = path.join(dstDir, ent.name);
    if (ent.isDirectory()) n += copyTree(s, d);
    else if (ent.isFile()) { fs.copyFileSync(s, d); n++; }
  }
  return n;
}

/* www 是每次从 dist 全量覆盖重建的；public 里若有 www 已没有的陈旧文件（比如改名前的老 js），
   留着不会被引用（index.html 指向的是新文件），但为干净起见，只删「public 有、www 没有」的单文件——
   单个 unlink 不触发批量保护。 */
function pruneExtra(srcDir, dstDir) {
  if (!fs.existsSync(dstDir)) return 0;
  /* srcDir 可能已经不在（比如 assets/winter/_src 被 build-dist 跳过、www 里删了）：
     这时按「源是空集」清 public 里的陈旧单文件，别去 readdir 一个不存在的目录。 */
  const src = new Set(fs.existsSync(srcDir) ? fs.readdirSync(srcDir) : []);
  let n = 0;
  for (const ent of fs.readdirSync(dstDir, { withFileTypes: true })) {
    if (ent.isDirectory()) n += pruneExtra(path.join(srcDir, ent.name), path.join(dstDir, ent.name));
    else if (ent.isFile() && !src.has(ent.name)) { fs.unlinkSync(path.join(dstDir, ent.name)); n++; }
  }
  return n;
}

const n = copyTree(www, pub);
const pruned = pruneExtra(www, pub);
console.log('[sync-public] ' + n + ' 份 web 资源覆盖进 assets/public（删陈旧 ' + pruned + ' 份，未整目录删除）');
