/* ===========================================================
   _smoke_notify_no_bubble.cjs — 系统通知不再被 ROM 当成「对话气泡」
   跑法：node tools/_smoke_notify_no_bubble.cjs（纯源码检查，不占端口）

   用户圈图：聊天页上浮着一枚猫头像＋「宝宝」名字牌，压住正文。
   病根是消息通知走了 MessagingStyle + Person(name/key/icon)，部分 ROM
   认它是对话，直接产出一枚系统气泡；它不是本项目的悬浮小窗，网页侧管不到。
   改法：文字消息改 BigTextStyle，头像仍走 setLargeIcon，「回一句 / 拍一拍 / 晚点回」
   三枚动作一个不动；2026-12-21 起撤掉 setGroup/摘要，每条独立带时间。
   =========================================================== */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, got) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (got ? '  -> ' + got : '')); }
}

console.log('[1] 对话气泡的来源都撤掉');
ok('消息不再走 MessagingStyle', !/MessagingStyle\s*\(/.test(src));
ok('不再给通知挂 Person（名字 / key / 头像）', !/Person\.Builder\s*\(/.test(src) && !/import androidx\.core\.app\.Person;/.test(src));
ok('不再用 IconCompat 给 Person 塞头像', !/IconCompat/.test(src));

console.log('[2] 通知该有的都还在');
ok('长文本仍能展开读全', /new NotificationCompat\.BigTextStyle\(\)\.bigText\(body\)/.test(src));
ok('联系人头像仍在通知上', /\.setLargeIcon\(avatar\)/.test(src));
ok('不再显式分组（每条独立带时间）', !/\.setGroup\(group\)/.test(src) && !/\.setGroupSummary\(true\)/.test(src));
ok('每条通知显式带时间', /\.setWhen\(/.test(src) && /\.setShowWhen\(true\)/.test(src));
ok('通知栏就地回话仍在', /RemoteInput/.test(src) && /OP_REPLY/.test(src) && /OP_POKE/.test(src) && /OP_SNOOZE/.test(src));
ok('来电通知不走这一支（仍是 CATEGORY_CALL）', /NotificationCompat\.CATEGORY_CALL/.test(src));

console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
process.exitCode = fail ? 1 : 0;
