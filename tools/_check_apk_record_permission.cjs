/* APK 语音权限守护：Manifest 必须声明 RECORD_AUDIO 与 MODIFY_AUDIO_SETTINGS。
   2026-11-28 踩过：Capacitor 7 的 BridgeWebChromeClient 收到网页 getUserMedia({audio:true})
   时会用 permissionLauncher 请求这两条运行时权限，但 Manifest 没声明的话系统直接拒绝
   （连授权弹窗都不弹），录音永久失败。修法只在 Manifest 补声明，别去改 media.js。

   用法：node tools/_check_apk_record_permission.cjs [apk路径]
   带 apk 参数时拷到 ASCII 临时路径再让 aapt 验进包结果（aapt 打不开中文路径，
   直接喂桌面上的中文名 APK 会报 Illegal byte sequence）。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const manifest = path.join(root, 'android-app', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const NEED = ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS'];
let fail = 0;

const src = fs.readFileSync(manifest, 'utf8');
for (const p of NEED) {
  const ok = src.includes('android:name="' + p + '"');
  console.log((ok ? 'PASS' : 'FAIL') + ' Manifest 声明 ' + p);
  if (!ok) fail++;
}

const apk = process.argv[2];
if (apk) {
  const aapt = process.env.AAPT ||
    'D:\\android-toolchain\\sdk\\build-tools\\35.0.0\\aapt.exe';
  const tmp = path.join(os.tmpdir(), 'xzk-perm-check.apk');
  fs.copyFileSync(apk, tmp);
  try {
    const out = execFileSync(aapt, ['dump', 'badging', tmp], { encoding: 'utf8' });
    for (const p of NEED) {
      const ok = out.includes("uses-permission: name='" + p + "'");
      console.log((ok ? 'PASS' : 'FAIL') + ' APK 打包权限 ' + p);
      if (!ok) fail++;
    }
  } finally {
    try { fs.unlinkSync(tmp); } catch (e) {}
  }
}

console.log(fail ? ('FAILED ' + fail + ' 项') : 'ALL PASS');
process.exit(fail ? 1 : 0);
