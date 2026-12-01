/* APK 真机验收：权限 / 悬浮窗 / 全屏来电 / 闹钟 / 电池白名单
   用法：node tools/_probe_apk_device.cjs --apk "C:\...\序字卡-release.apk" [--install]
   没接设备时退出码 2；连上后只读检查，不修改系统设置。 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ADB = process.env.ADB || 'D:/android-toolchain/sdk/platform-tools/adb.exe';
const args = process.argv.slice(2);
const apkIndex = args.indexOf('--apk');
const apk = apkIndex >= 0 ? args[apkIndex + 1] : '';
const install = args.includes('--install');

function run(cmd) {
  return execFileSync(ADB, cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
function lines(s, re) {
  return String(s || '').split(/\r?\n/).filter(function (l) { return re.test(l); }).slice(0, 20);
}
function report(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'CHECK') + name + (detail ? '  ' + detail : ''));
}

if (!fs.existsSync(ADB)) {
  console.error('找不到 adb：' + ADB + '（可用 ADB 环境变量指定）');
  process.exit(2);
}
let devices = '';
try { devices = run(['devices']); } catch (e) {
  console.error('adb 运行失败：' + e.message);
  process.exit(2);
}
const serials = devices.split(/\r?\n/).slice(1).map(function (l) { return l.trim(); })
  .filter(function (l) { return l && !l.startsWith('*') && /\tdevice$/.test(l); });
if (!serials.length) {
  console.error('没有已授权的 Android 真机。连接设备并开启 USB 调试后重跑；当前未做真机验收。');
  process.exit(2);
}
const serial = serials[0];
const adb = function (cmd) {
  return execFileSync(ADB, ['-s', serial].concat(cmd), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
};

if (install) {
  if (!apk || !fs.existsSync(apk)) {
    console.error('--install 需要 --apk 指向已存在的 APK');
    process.exit(2);
  }
  console.log(adb(['install', '-r', path.resolve(apk)]).trim());
}

let pkg = '';
try { pkg = adb(['shell', 'dumpsys', 'package', 'com.xuzika.app']); } catch (e) {}
report('POST_NOTIFICATIONS', /android.permission.POST_NOTIFICATIONS: granted=true/.test(pkg));
report('RECORD_AUDIO', /android.permission.RECORD_AUDIO: granted=true/.test(pkg));
report('USE_FULL_SCREEN_INTENT 已声明', /android.permission.USE_FULL_SCREEN_INTENT/.test(pkg));
report('RECEIVE_BOOT_COMPLETED 已声明', /android.permission.RECEIVE_BOOT_COMPLETED/.test(pkg));

let overlay = '';
try { overlay = adb(['shell', 'appops', 'get', 'com.xuzika.app', 'SYSTEM_ALERT_WINDOW']); } catch (e) {}
report('悬浮窗权限', /allow/.test(overlay) && !/deny|ignore/.test(overlay), overlay.trim());

let notif = '';
try { notif = adb(['shell', 'dumpsys', 'notification']); } catch (e) {}
const pkgNotif = lines(notif, /com\.xuzika\.app|xuzika_messages|xzk_/);
report('通知渠道可见', pkgNotif.length > 0, pkgNotif.slice(0, 3).join(' | '));

let alarms = '';
try { alarms = adb(['shell', 'dumpsys', 'alarm']); } catch (e) {}
const pkgAlarms = lines(alarms, /com\.xuzika\.app|xuzika\.app\.WAKE/);
report('系统闹钟已排', pkgAlarms.length > 0, pkgAlarms.slice(0, 3).join(' | '));

let white = '';
try { white = adb(['shell', 'dumpsys', 'deviceidle', 'whitelist']); } catch (e) {}
report('电池白名单（非必需）', /com\.xuzika\.app/.test(white), /com\.xuzika\.app/.test(white) ? '已加入' : '未加入，不影响合规保活');

console.log('\n人工验收：锁屏来电全屏/接听/拒绝；悬浮窗拖动与回话；杀进程后到点提醒；两人通知铃声不同；小组件固定联系人不随当前聊天变化。');
