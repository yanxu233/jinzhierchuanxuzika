/* 序字卡 APK 一键出包。
   工具链跟回音同一套（D:\android-toolchain：JDK 21 + SDK 35 + gradle-home）。
   AGP 见到非 ASCII 的构建路径会拒绝评估工程，所以真正的 gradle 构建树落在
   D:\android-toolchain\build-home\xuzika（全 ASCII），这里每次把源码同步过去。
   桌面中文路径只作为最后复制 APK 的落点，不进构建树。

   用法：node android-app/build-apk.mjs            出 debug 包
         node android-app/build-apk.mjs --release  出正式签名包
   （从仓库根或 android-app 目录跑都行） */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, copyFileSync, statSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const TOOL = 'D:\\android-toolchain';
const BUILD = path.join(TOOL, 'build-home', 'xuzika');
const GRADLE_HOME = path.join(TOOL, 'gradle-home');
const DESKTOP = 'C:\\Users\\Administrator\\Desktop';
const RELEASE = process.argv.includes('--release');

function run(cmd, args, cwd) {
  console.log('  $ ' + cmd + ' ' + args.join(' '));
  return execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}
function mirror(src, dst) {
  const rc = spawnSync('robocopy', [src, dst, '/MIR', '/XD', 'build', '.gradle', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'],
    { encoding: 'utf8' });
  if (rc.status >= 8) throw new Error('robocopy 失败（' + src + '）: ' + (rc.stdout || rc.stderr || ''));
}

const jdks = readdirSync(TOOL).filter(n => /^jdk-21/.test(n)).sort();
if (!jdks.length) { console.error('[build-apk] 找不到 D:\\android-toolchain\\jdk-21*'); process.exit(1); }
const JAVA_HOME = path.join(TOOL, jdks[jdks.length - 1]);

/* 版号只有一个源头：仓库根 js/version.js。APK 的 versionName 每发一次从那儿抄，
   别在 build.gradle 里手写——手写就会像 0.3.61 那次：站里已经 0.3.65 了，
   包的系统版本号还挂在旧号上，装上去「关于」和站里两个数对不上。 */
const verSrc = /XZ\.VERSION\s*=\s*'([^']+)'/.exec(readFileSync(path.join(root, 'js', 'version.js'), 'utf8'));
if (!verSrc) { console.error('[build-apk] js/version.js 里读不到 XZ.VERSION'); process.exit(1); }
const wantName = verSrc[1] + '-native';
const gradlePath = path.join(here, 'android', 'app', 'build.gradle');
const gradleSrc = readFileSync(gradlePath, 'utf8');
const gradleNext = gradleSrc.replace(/def xzVersionName = '[^']*'/, "def xzVersionName = '" + wantName + "'");
if (gradleNext !== gradleSrc) {
  writeFileSync(gradlePath, gradleNext, 'utf8');
  console.log('[0/6] 版号从 js/version.js 同步：' + wantName);
} else {
  console.log('[0/6] 版号已是 ' + wantName);
}

console.log('[1/6] 重出 dist/（增量覆盖版，避开批量删除保护）');
run(process.execPath, [path.join(here, 'tools', 'sync-dist.mjs')], here);

console.log('[2/6] dist/ → www/ 并注入原生桥');
run(process.execPath, [path.join(here, 'sync-web.mjs')], here);

/* 这两步不能省：Web 页面本体（assets/public）＋ 插件注册（capacitor.plugins.json）。
   漏掉＝构建照样成功，但 APK 是空壳、通知插件运行时找不到。
   注意不用 `cap sync`/`cap copy`：它第一步会整目录删 public（74 文件），
   本机批量删除保护阈值 50 会拦 → copy 失败却被 CLI 吞掉、Web 资源停在旧版。
   改成自己增量覆盖 public（sync-public.mjs，不删目录）+ cap update 只管插件注册。 */
console.log('[3/6] Web 资源 → assets/public（增量）＋ 插件注册');
run(process.execPath, [path.join(here, 'tools', 'sync-public.mjs')], here);
run(process.execPath, [path.join(here, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor'), 'update', 'android'], here);
/* 自检：public 的首页必须与 www 一字不差，且插件清单非空。
   之前 cap copy 被删除保护拦下却返回 0，Web 资源停在旧版照样出包——这里硬拦住。 */
function fileSha(p) { return createHash('sha256').update(readFileSync(p)).digest('hex'); }
const wwwIndex = path.join(here, 'www', 'index.html');
const pubIndex = path.join(here, 'android', 'app', 'src', 'main', 'assets', 'public', 'index.html');
if (fileSha(wwwIndex) !== fileSha(pubIndex)) {
  console.error('[build-apk] assets/public/index.html 与 www/index.html 不一致，Web 资源没同步成功，停');
  process.exit(1);
}
const plugins = JSON.parse(readFileSync(path.join(here, 'android', 'app', 'src', 'main', 'assets', 'capacitor.plugins.json'), 'utf8'));
if (!plugins.some(p => /local-notifications/.test(p.pkg || ''))) {
  console.error('[build-apk] 插件清单里没有 local-notifications，停');
  process.exit(1);
}
console.log('  自检通过：public 与 www 一致，通知插件已注册');

console.log('[4/6] 同步工程到 ASCII 构建树 ' + BUILD);
mkdirSync(path.dirname(BUILD), { recursive: true });
mirror(path.join(here, 'android'), path.join(BUILD, 'android'));
mirror(path.join(here, 'node_modules'), path.join(BUILD, 'node_modules'));

/* 签名材料不进仓库：只在 --release 时把仓库外的 signing.env 写进构建树的
   local.properties（robocopy /MIR 刚跑完，必须在这之后写，否则会被镜像抹掉）。 */
if (RELEASE) {
  const envPath = path.join(TOOL, 'xuzika-signing.env');
  if (!existsSync(envPath)) { console.error('[build-apk] 缺 ' + envPath + '，无法出正式包'); process.exit(1); }
  const lp = path.join(BUILD, 'android', 'local.properties');
  /* sdk.dir 也在这一份里（源码 android/local.properties 镜像过来），整份覆盖会让
     release 找不到 SDK——只摘掉旧的 xzk.* 行再追加签名四行。 */
  const keep = existsSync(lp)
    ? readFileSync(lp, 'utf8').split(/\r?\n/).filter(l => !/^xzk\./.test(l))
    : [];
  writeFileSync(lp, keep.filter(Boolean).concat(
    readFileSync(envPath, 'utf8').split(/\r?\n/).filter(Boolean)).join('\r\n') + '\r\n');
  console.log('  签名材料已从仓库外并入构建树 local.properties（保留 sdk.dir）');
}

console.log('[5/6] gradlew ' + (RELEASE ? 'assembleRelease' : 'assembleDebug'));
const bat = path.join(TOOL, 'run-xz-assemble.cmd');
writeFileSync(bat,
  '@echo off\r\n' +
  'set JAVA_HOME=' + JAVA_HOME + '\r\n' +
  'set GRADLE_USER_HOME=' + GRADLE_HOME + '\r\n' +
  'cd /d ' + path.join(BUILD, 'android') + '\r\n' +
  'call gradlew.bat ' + (RELEASE ? 'assembleRelease' : 'assembleDebug') + ' --no-daemon --console=plain --max-workers=1\r\n' +
  'exit /b %ERRORLEVEL%\r\n', 'utf8');
const g = spawnSync('cmd.exe', ['/c', bat], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
process.stdout.write(g.stdout || '');
process.stderr.write(g.stderr || '');
if (g.status !== 0) { console.error('[build-apk] gradle 退出码 ' + g.status); process.exit(1); }

console.log('[6/6] 交付');
const ver = /XZ_VERSION (\S+) (\d+)/.exec(g.stdout || '');
if (!ver) { console.error('[build-apk] gradle 输出里没有 XZ_VERSION 行'); process.exit(1); }
const variant = RELEASE ? 'release' : 'debug';
const apk = path.join(BUILD, 'android', 'app', 'build', 'outputs', 'apk', variant,
  RELEASE ? 'app-release.apk' : 'app-debug.apk');
if (!existsSync(apk)) { console.error('[build-apk] 构建成功但 ' + apk + ' 不在'); process.exit(1); }
const OUT = path.join(DESKTOP, '序字卡_v' + ver[1] + '-' + variant + '.apk');
copyFileSync(apk, OUT);
const sha = createHash('sha256').update(readFileSync(OUT)).digest('hex').slice(0, 12);
console.log('[build-apk] versionName=' + ver[1] + ' versionCode=' + ver[2]);
console.log('[build-apk] ' + OUT + '｜' + Math.round(statSync(OUT).size / 1024) + 'KB｜sha256=' + sha);
