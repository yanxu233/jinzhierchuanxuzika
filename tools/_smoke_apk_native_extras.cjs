/* ===========================================================
   _smoke_apk_native_extras.cjs — APK 原生扩展（2026-12-31）
   跑法：node tools/_smoke_apk_native_extras.cjs（支持 XZ_SERVE=dist 跑运行期）

   覆盖：
     A 通知动作「小窗」：XzNotifier OP_FLOAT + 非信件才挂 + 载荷带头像/夜间/锁屏档；
       receiver OP_FLOAT → XzChatFloat.showFromNotification（不拉主界面；没权限回落主界面）；
       showFromBar 清掉旧的 bubbles/lines 不串人
     B 常驻保活通知控制条：IMPORTANCE_LOW 渠道 + 本次已守/最近一句 + 回一句/小窗/拍一拍；
       MainActivity keepBar 桥 + native.js keepBar + app.js apkKeepBarSync（隐私档过滤）
       + notify.send / switchContact / markChatSeen 钩子
     C 原生 TTS：XzTts（TextToSpeech + xz:tts-done）＋ MainActivity/FloatWebBridge 桥
       + native.js tts* + minimax 兜底（总闸关不响；没 Key/没音色/合成失败走系统朗读）
       + radio voiceReason 认系统朗读
     D 快捷设置磁贴：XzQuickTileService + manifest BIND_QUICK_SETTINGS_TILE
     E 运行期：stub 原生 TTS 验 callSpeak / speakBtnHTML，stub native.keepBar 验 keepBar 隐私档
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8952;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-nativeextras-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const notifJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
const recvJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java');
const chatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');
const keepJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzKeepAliveService.java');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
const ttsJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzTts.java');
const tileJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzQuickTileService.java');
const manifest = read('android-app/android/app/src/main/AndroidManifest.xml');
const nativeJs = read('js/native.js');
const appJs = read('js/app.js');
const coreJs = read('js/core.js');
const notifyJs = read('js/notify.js');
const mmJs = read('js/minimax.js');
const radioJs = read('js/view-radio.js');
const audioJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzAudioService.java');
const widgetJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzWidgetProvider.java');
const widgetSmall = read('android-app/android/app/src/main/res/layout/widget_chat.xml');
const widgetBig = read('android-app/android/app/src/main/res/layout/widget_chat_big.xml');
const profileJs = read('js/view-profile.js');
const diagJs = read('js/diag.js');
const cxJs = read('js/view-chuanxun.js');
const oemJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzOemGuide.java');

console.log('[A] 通知动作「小窗」');
ok('A1 XzNotifier 有 OP_FLOAT 与「小窗」动作，信件通知不挂',
  /static final String OP_FLOAT = "float"/.test(notifJava) &&
  /letter == null \|\| letter\.isEmpty\(\)[\s\S]{0,150}OP_FLOAT, "小窗"/.test(notifJava) &&
  /simpleAction\(ctx, cid, nid, OP_POKE, "拍一拍", 2\)/.test(notifJava));
ok('A2 载荷留了头像 / 夜间档 / lock 给小窗动作（超大头像不塞 prefs）',
  /p\.put\("avatar"/.test(notifJava) && /av\.length\(\) <= 200000/.test(notifJava) &&
  /p\.put\("night"/.test(notifJava) && /p\.put\("lock"/.test(notifJava) &&
  /night: !\!\(XZ\.data && XZ\.data\.settings && XZ\.data\.settings\.theme === 'night'\)/.test(notifyJs));
ok('A3 receiver OP_FLOAT：开小窗、撤这枚通知、失败回落主界面带 cid',
  /case XzNotifier\.OP_FLOAT:/.test(recvJava) && /XzChatFloat\.showFromNotification\(ctx, cid\)/.test(recvJava) &&
  /if \(nm != null && nid > 0\) nm\.cancel\(nid\)/.test(recvJava) &&
  /open\.putExtra\(XzNotifier\.EXTRA_CID, cid\)/.test(recvJava));
ok('A4 XzChatFloat.showFromNotification/showFromBar：不拉主界面、清旧气泡、沿用上次布局',
  /static boolean showFromNotification\(Context c, String cid\)/.test(chatJava) &&
  /static boolean showFromBar\(Context c, String cid, String name, String last/.test(chatJava) &&
  /String\[\] drop = new String\[\]\{"bubbles", "lines", "stickFav", "recents", "call"/.test(chatJava) &&
  /o\.put\("mode", "chat"\)/.test(chatJava) &&
  /getString\(KEY_LAST, ""\)/.test(chatJava));
ok('A5 进聊天撤掉这一位的原生通知：MainActivity.notifyClear + native.js + killConvSystemNotify',
  /public void notifyClear\(final String cid\)/.test(mainJava) &&
  /XzNotifier\.cancelGroup\(MainActivity\.this, c\)/.test(mainJava) &&
  /notifyClear: function \(cid\)/.test(nativeJs) && /window\.XZAndroid\.notifyClear/.test(nativeJs) &&
  /XZ\.native\.notifyClear\(cid\)/.test(notifyJs));

console.log('[B] 常驻保活通知控制条');
ok('B1 渠道改 LOW（静音但能展开看动作）；旧 MIN 渠道清掉',
  /CHANNEL_ID = "xuzika_keepalive_ctrl"/.test(keepJava) && /IMPORTANCE_LOW/.test(keepJava) &&
  /CHANNEL_ID_OLD2 = "xuzika_keepalive_min"/.test(keepJava));
ok('B2 控制条：本次已守（系统计时）+ 最近一句 + 回一句/小窗/拍一拍；5 分钟心跳且正文不变不重建',
  /本次已守/.test(keepJava) && /keepReplyAction/.test(keepJava) &&
  /OP_FLOAT, "小窗"/.test(keepJava) && /OP_POKE, "拍一拍"/.test(keepJava) &&
  /RemoteInput/.test(keepJava) && /postDelayed\(tick, 300000\)/.test(keepJava) &&
  /setUsesChronometer\(/.test(keepJava) && /notifSig/.test(keepJava) &&
  /static void refresh\(Context ctx\)/.test(keepJava));
ok('B3 MainActivity keepBar 桥 + native.js keepBar + app.js apkKeepBarSync 隐私档过滤',
  /public void keepBar\(final String json\)/.test(mainJava) && /XzKeepAliveService\.setBar/.test(mainJava) &&
  /keepBar: function \(o\)/.test(nativeJs) && /window\.XZAndroid\.keepBar/.test(nativeJs) &&
  /XZ\.apkKeepBarSync = function \(o\)/.test(appJs) && /lock === 'hidden'/.test(appJs) && /lock === 'name'/.test(appJs));
ok('B4 钩子：notify.send / switchContact / markChatSeen 都推控制条',
  /XZ\.apkKeepBarSync\(\{ cid: o\.cid, name: o\.title, last: o\.body \}\)/.test(notifyJs) &&
  /XZ\.apkKeepBarSync\(\{ cid: hit\.id \}\)/.test(coreJs) &&
  /XZ\.apkKeepBarSync\(\{ cid: id \}\)/.test(coreJs));

console.log('[C] 原生 TTS');
ok('C1 XzTts：TextToSpeech + UtteranceProgressListener + 单条顶替 + 初始化前排队',
  /TextToSpeech/.test(ttsJava) && /UtteranceProgressListener/.test(ttsJava) &&
  /QUEUE_FLUSH/.test(ttsJava) && /flushPending/.test(ttsJava) && /LANG_MISSING_DATA/.test(ttsJava));
ok('C2 主页面与浮窗桥都挂 ttsAvailable/ttsSpeak/ttsStop + 念完派 xz:tts-done',
  /public boolean ttsSpeak\(final String text, final float rate\)/.test(mainJava) &&
  /xz:tts-done/.test(mainJava) && /public boolean ttsAvailable\(\)/.test(chatJava) &&
  /xz:tts-done/.test(chatJava) && /public void ttsStop\(\)/.test(chatJava));
ok('C3 native.js tts 方法两页面都可用（XZAndroid / XZFloatNative）',
  /ttsAvailable: function \(\)/.test(nativeJs) && /ttsSpeak: function \(text, rate\)/.test(nativeJs) &&
  /ttsStop: function \(\)/.test(nativeJs) && /window\.XZFloatNative\.ttsSpeak/.test(nativeJs));
ok('C4 minimax 兜底：总闸关不响；没 Key/没音色/失败 → 系统朗读；xz:tts-done 收尾',
  /function nativeTtsAvailable\(\)/.test(mmJs) && /function nativeTtsSpeak\(/.test(mmJs) &&
  /addEventListener\('xz:tts-done'/.test(mmJs) && /if \(!vOn\) \{ if \(onEnded\) onEnded\(\); return false; \}/.test(mmJs) &&
  /nativeTtsEnabled\(\)\) \{ nativeTtsSpeak\(words, onEnded\); return true; \}/.test(mmJs) &&
  /if \(nativeTtsEnabled\(\)\) nativeTtsSpeak\(words, onEnded\)/.test(mmJs) &&
  /nativeTts: nativeTtsEnabled/.test(mmJs));
ok('C5 radio voiceReason 在 MiniMax 没配好时认系统朗读',
  /XZ\.MiniMax\.nativeTts/.test(radioJs) && /sysOk\) return \{ ok: true, cid: cid, why: '' \}/.test(radioJs));

console.log('[D] 快捷设置磁贴');
ok('D1 XzQuickTileService：读 keepbar 立刻开回话卡；没有联系人回落主界面',
  /class XzQuickTileService extends TileService/.test(tileJava) &&
  /XzKeepAliveService\.barCid\(this\)/.test(tileJava) &&
  /QuickReplyActivity\.EXTRA_CID/.test(tileJava) && /startActivityAndCollapse/.test(tileJava));
ok('D2 Manifest 注册磁贴服务（BIND_QUICK_SETTINGS_TILE）',
  /android:name="\.XzQuickTileService"/.test(manifest) &&
  /android:permission="android\.permission\.BIND_QUICK_SETTINGS_TILE"/.test(manifest) &&
  /android\.service\.quicksettings\.action\.QS_TILE/.test(manifest));

console.log('[F] 电台媒体会话 + 后台音频');
ok('F1 XzAudioService：MediaSession + 媒体通知 + 系统媒体键回调 radioMediaCmd',
  /class XzAudioService extends Service/.test(audioJava) &&
  /new MediaSession\(this, "xuzika-radio"\)/.test(audioJava) &&
  /NotificationCompat\.MediaStyle/.test(audioJava) &&
  /onSkipToNext\(\)/.test(audioJava) && /radioMediaCmd/.test(audioJava) &&
  /FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK/.test(audioJava));
ok('F2 Manifest 注册媒体前台服务与权限；MainActivity/native.js 桥',
  /<service[\s\S]{0,160}\.XzAudioService/.test(manifest) &&
  /foregroundServiceType="mediaPlayback"/.test(manifest) &&
  /FOREGROUND_SERVICE_MEDIA_PLAYBACK/.test(manifest) &&
  /public void mediaSession\(final String json\)/.test(mainJava) &&
  /public void mediaStop\(\)/.test(mainJava) &&
  /mediaSession: function \(o\)/.test(nativeJs) && /mediaStop: function \(\)/.test(nativeJs));
ok('F3 电台页：播放/换句推 MediaSession，暂停/离开撤控制条，系统键回 radioMediaCmd',
  /function pushMedia\(\)/.test(radioJs) && /XZ\.native\.mediaSession\(/.test(radioJs) &&
  /XZ\.native\.mediaStop\(\)/.test(radioJs) && /XZ\.radioMediaCmd = function/.test(radioJs) &&
  /XZ\.radioMediaCmd = null/.test(radioJs));

console.log('[G] 语音转文字 + 拍照发图');
ok('G1 MainActivity 语音识别（RecognizerIntent + 权限 + 回调 onNativeSpeech）',
  /public boolean speechAvailable\(\)/.test(mainJava) &&
  /public void speechStart\(\)/.test(mainJava) &&
  /RecognizerIntent\.ACTION_RECOGNIZE_SPEECH/.test(mainJava) &&
  /onNativeSpeech/.test(mainJava) && /REQ_SPEECH_PERM/.test(mainJava));
ok('G2 MainActivity 拍照（ACTION_IMAGE_CAPTURE + FileProvider + 缩放旋转 + onNativePhoto）',
  /public void takePhoto\(\)/.test(mainJava) &&
  /MediaStore\.ACTION_IMAGE_CAPTURE/.test(mainJava) &&
  /FileProvider\.getUriForFile/.test(mainJava) &&
  /readPhotoDataUrl/.test(mainJava) && /onNativePhoto/.test(mainJava) && /REQ_CAMERA/.test(mainJava));
ok('G3 native.js speech/takePhoto + 聊天「+」只留拍照（语音转文字按钮已撤）与回调',
  /speechAvailable: function/.test(nativeJs) && /speechStart: function/.test(nativeJs) &&
  /takePhoto: function/.test(nativeJs) &&
  /\{ k: 'camera', n: '拍一张', act: 'camera'/.test(cxJs) && /bindNavAct\('camera'/.test(cxJs) && !/data-act="speech"/.test(cxJs) &&
  /XZ\.onNativePhoto = nativePhotoIn/.test(cxJs) && /XZ\.onNativeSpeech = function/.test(cxJs));

console.log('[H] 桌面小组件增强');
ok('H1 小组件两档加「窗」「拍」按钮并接 OP_FLOAT / OP_POKE',
  /widget_float/.test(widgetSmall) && /widget_float/.test(widgetBig) &&
  /widget_poke/.test(widgetSmall) && /widget_poke/.test(widgetBig) &&
  /OP_FLOAT/.test(widgetJava) && /OP_POKE/.test(widgetJava) &&
  /setOnClickPendingIntent\(R\.id\.widget_float/.test(widgetJava) &&
  /setOnClickPendingIntent\(R\.id\.widget_poke/.test(widgetJava));

console.log('[I] 分享增强');
ok('I1 Manifest 接 ACTION_SEND_MULTIPLE + 原生读多 Uri（≤12）',
  /android\.intent\.action\.SEND_MULTIPLE/.test(manifest) &&
  /Intent\.ACTION_SEND_MULTIPLE/.test(mainJava) && /getParcelableArrayListExtra/.test(mainJava) &&
  /images\.size\(\) < 12/.test(mainJava) && /o\.put\("images", arr\)/.test(mainJava));
ok('I2 shareIn 多图逐张落库；信件底栏「分享」走系统分享',
  /payload\.images/.test(appJs) && /\.slice\(0, 12\)/.test(appJs) &&
  /存进字卡库了 · /.test(appJs) && /id="lfShare"/.test(coreJs) && /XZ\.native\.shareText/.test(coreJs) &&
  /shareText: function \(text, title\)/.test(nativeJs) && /public void shareText\(/.test(mainJava));

console.log('[J] 系统免打扰 / 电量联动');
ok('J1 原生 deviceState（电量/充电/DND/夜间/亮屏）+ JS deviceSync 进白天钟/回前台/定时',
  /public String deviceState\(\)/.test(mainJava) && /BATTERY_PROPERTY_CAPACITY/.test(mainJava) &&
  /getCurrentInterruptionFilter/.test(mainJava) &&
  /deviceState: function \(\)/.test(nativeJs) &&
  /XZ\.deviceSync = function/.test(appJs) && /XZ\.deviceInfo = null/.test(appJs));
ok('J2 系统 DND 开着时 XZ.nightOn 跟着安静；诊断页列设备状态',
  /XZ\.deviceInfo && XZ\.deviceInfo\.dnd === true/.test(coreJs) &&
  /设备状态: 电量/.test(diagJs) && /XZ\.deviceSync/.test(diagJs));

console.log('[K] 纪念日写系统日历');
ok('K1 MainActivity calendarAdd + native.js + 纪念日编辑表单「加到日历」',
  /public boolean calendarAdd\(/.test(mainJava) &&
  /CalendarContract\.Events\.CONTENT_URI/.test(mainJava) &&
  /calendarAdd: function \(title, ymd, desc\)/.test(nativeJs) &&
  /id="anCal"/.test(profileJs) && /XZ\.native\.calendarAdd\(/.test(profileJs));

console.log('[L] 触感反馈');
ok('L1 原生 haptic 桥 + XZ.haptic 优先走原生、静音不震',
  /public boolean haptic\(final int ms\)/.test(mainJava) &&
  /haptic: function \(ms\)/.test(nativeJs) &&
  /XZ\.native\.haptic && XZ\.native\.haptic\(ms \|\| 8\)/.test(coreJs));

console.log('[M] 电台音频原生后台播放');
ok('M1 XzAudioService：AudioTrack 原生声景 + MediaPlayer 原生朗读 + 唤醒锁',
  /AudioTrack/.test(audioJava) && /MediaPlayer/.test(audioJava) &&
  /static void bedStart\(/.test(audioJava) && /static void bedLevel\(/.test(audioJava) &&
  /static void bedStop\(/.test(audioJava) && /static void voicePlay\(/.test(audioJava) &&
  /static void voiceStop\(/.test(audioJava) && /PARTIAL_WAKE_LOCK/.test(audioJava) &&
  /dispatchVoiceDone/.test(audioJava) && /xz:radio-voice-done/.test(audioJava));
ok('M2 主桥/native.js 暴露 radioBedStart/Level/Stop + radioVoicePlay/Stop',
  /public void radioBedStart\(/.test(mainJava) && /public void radioBedLevel\(/.test(mainJava) &&
  /public void radioBedStop\(/.test(mainJava) && /public void radioVoicePlay\(/.test(mainJava) &&
  /public void radioVoiceStop\(/.test(mainJava) &&
  /radioBedStart: function/.test(nativeJs) && /radioBedLevel: function/.test(nativeJs) &&
  /radioBedStop: function/.test(nativeJs) && /radioVoicePlay: function/.test(nativeJs) &&
  /radioVoiceStop: function/.test(nativeJs));
ok('M3 电台页走原生声景/朗读；minimax play 走原生 MediaPlayer',
  /nativeBedAvail/.test(radioJs) && /XZ\.native\.radioBedStart/.test(radioJs) &&
  /XZ\.native\.radioBedLevel/.test(radioJs) && /XZ\.native\.radioBedStop/.test(radioJs) &&
  /XZ\.radioNativeAudio = nativeBedAvail\(\)/.test(radioJs) &&
  /xz:radio-voice-done/.test(mmJs) && /XZ\.native\.radioVoicePlay/.test(mmJs) &&
  /radioVoiceStop/.test(mmJs));

console.log('[N] 通知打开方式 + 气泡通知');
ok('N1 settings 默认值 + notify.js 载荷带 open/bubble',
  /notifyOpenMode: 'app'/.test(coreJs) && /notifyBubble: false/.test(coreJs) &&
  /open: \(S\(\)\.notifyOpenMode === 'float'\) \? 'float' : 'app'/.test(notifyJs) &&
  /bubble: S\(\)\.notifyBubble === true/.test(notifyJs));
ok('N2 XzNotifier：open=float 走广播 OP_FLOAT（取消 autoCancel）；气泡 BubbleMetadata + 渠道允许气泡',
  /openMode = o\.optString\("open", "app"\)/.test(notifJava) &&
  /wantBubble = o\.optBoolean\("bubble", false\)/.test(notifJava) &&
  /actionPi\(ctx, cid, nid, OP_FLOAT, 5\)/.test(notifJava) &&
  /setAutoCancel\(false\)/.test(notifJava) &&
  /BubbleMetadata\.Builder/.test(notifJava) && /allowBubbles/.test(notifJava) &&
  /setAllowBubbles\(true\)/.test(notifJava) && /setShortcutId\("reply_" \+ cid\)/.test(notifJava));
ok('N3 消息提醒面板：点通知后打开两档 + 系统气泡开关及保存',
  /id="stNotifyOpenRow"/.test(appJs) && /id="stNotifyOpen"/.test(appJs) &&
  /data-open="app"/.test(appJs) && /data-open="float"/.test(appJs) &&
  /id="stNotifyBubble"/.test(appJs) && /S\.notifyOpenMode = \(v === 'float'\) \? 'float' : 'app'/.test(appJs) &&
  /S\.notifyBubble = !!this\.checked/.test(appJs));

console.log('[O] 原生 TTS 设置化 + 厂商保活引导');
ok('O1 settings 默认值 + XzTts 音色列表/切换 + 主桥/native.js',
  /nativeTtsOn: true/.test(coreJs) && /nativeTtsPrefer: false/.test(coreJs) &&
  /nativeTtsRate: 1/.test(coreJs) && /nativeTtsVoice: ''/.test(coreJs) &&
  /static String voices\(Context ctx\)/.test(ttsJava) && /static void setVoice\(Context ctx, String id\)/.test(ttsJava) &&
  /public String ttsVoices\(\)/.test(mainJava) && /public void ttsSetVoice\(/.test(mainJava) &&
  /ttsVoices: function \(\)/.test(nativeJs) && /ttsSetVoice: function \(id\)/.test(nativeJs));
ok('O2 minimax 本机朗读设置：ttsCfg/saveTts/优先本机/面板卡与语速音色',
  /function ttsCfg\(\)/.test(mmJs) && /function saveTts\(patch\)/.test(mmJs) &&
  /function nativeTtsEnabled\(\)/.test(mmJs) && /ttsCfg\(\)\.prefer && nativeTtsEnabled\(\)/.test(mmJs) &&
  /id="mmTtsCard"/.test(mmJs) && /id="mmTtsOn"/.test(mmJs) && /id="mmTtsPrefer"/.test(mmJs) &&
  /id="mmTtsRate"/.test(mmJs) && /id="mmTtsVoice"/.test(mmJs) &&
  /ttsSpeak\(String\(words \|\| ''\), ttsCfg\(\)\.rate\)/.test(mmJs));
ok('O3 厂商后台限制一键直达：XzOemGuide + 主桥/native.js + 面板按钮/CSS v569',
  /class XzOemGuide/.test(oemJava) && /startupmgr|StartupAppControlActivity|startup\.StartupAppListActivity/.test(oemJava) &&
  /public String oemInfo\(\)/.test(mainJava) && /public void openOem\(/.test(mainJava) &&
  /oemInfo: function \(\)/.test(nativeJs) && /openOem: function \(key\)/.test(nativeJs) &&
  /id="kpOemAuto"/.test(appJs) && /id="kpOemBg"/.test(appJs) && /id="kpOemBat"/.test(appJs) &&
  /v569 · 厂商后台限制一键直达/.test(read('css/muse-views.css')));

console.log('[P] 原生性能优化（2027-01-01）');
{
  const gradle = read('android-app/android/app/build.gradle');
  const pgrules = read('android-app/android/app/proguard-rules.pro');
  const logJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzLog.java');
  const appJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzApp.java');
  const bridgeJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzBridge.java');
  const nsc = read('android-app/android/app/src/main/res/xml/network_security_config.xml');
  ok('P1 R8 开压缩：minifyEnabled + shrinkResources + keep 反射口',
    /minifyEnabled true/.test(gradle) && /shrinkResources true/.test(gradle) &&
    /-keep class com\.xuzika\.app\.\*\* \{ \*; \}/.test(pgrules) &&
    /@android\.webkit\.JavascriptInterface <methods>/.test(pgrules) &&
    /-keep class com\.getcapacitor\.\*\* \{ \*; \}/.test(pgrules) &&
    /@com\.getcapacitor\.PluginMethod <methods>/.test(pgrules));
  ok('P2 XzLog 异步批量写盘 + ThreadLocal 时间格式 + 启动关键标同步 + 写线程单轮兜错',
    /LinkedBlockingQueue<String> PENDING/.test(logJava) && /ensureWriter\(\)/.test(logJava) &&
    /flushSync\(\)/.test(logJava) && /ThreadLocal<SimpleDateFormat> TS/.test(logJava) &&
    /xz-log/.test(logJava) && !/appendFile\(TS\.format/.test(logJava) &&
    /static void traceSync\(String what\)/.test(logJava) &&
    /traceSync\("Application\.onCreate"\)/.test(logJava) &&
    /XzLog\.traceSync\("MainActivity\.onCreate 进入"\)/.test(mainJava) &&
    /while \(true\)[\s\S]{0,260}catch \(Throwable ignored\)/.test(logJava) &&
    /static void dumpBoot[\s\S]{0,160}flushSync\(\)/.test(logJava));
  ok('P3 XzBridge 附件队列元数据改 apply()（主线程不再 commit）',
    /putString\(KEY_ATTACH, arr\.toString\(\)\)\.apply\(\)/.test(bridgeJava) &&
    !/putString\(KEY_ATTACH, arr\.toString\(\)\)\.commit\(\)/.test(bridgeJava));
  ok('P4 onTrimMemory 清理 parked 浮窗 WebView（UI_HIDDEN 不误伤）',
    /onTrimMemory\(int level\)/.test(appJava) && /TRIM_MEMORY_RUNNING_LOW/.test(appJava) &&
    /XzChatFloat\.onTrimMemory\(level\)/.test(appJava) &&
    /static void onTrimMemory\(int level\)/.test(chatJava) && /inst\.parked\) inst\.remove\(\)/.test(chatJava));
  ok('P5 保活通知走系统 chronometer + 5 分钟心跳 + 签名不变不重建',
    /setUsesChronometer\(sinceMs > 0\)/.test(keepJava) && /setWhen\(sinceMs > 0 \? sinceMs/.test(keepJava) &&
    /postDelayed\(tick, 300000\)/.test(keepJava) && /notifSig\(Context ctx\)/.test(keepJava) &&
    /if \(sig\.equals\(lastNotifSig\)\) return;/.test(keepJava));
  ok('P6 Android 13+ 预测性返回：Manifest 开开关 + OnBackPressedDispatcher 回调走 XzBackNav（不重复注册平台回调）',
    /android:enableOnBackInvokedCallback="true"/.test(manifest) &&
    /getOnBackPressedDispatcher\(\)\.addCallback\(this, new androidx\.activity\.OnBackPressedCallback\(true\)/.test(mainJava) &&
    /handleOnBackPressed\(\)[\s\S]{0,160}XzBackNav\.handle\(MainActivity\.this\)/.test(mainJava) &&
    !/registerOnBackInvokedCallback\(/.test(mainJava));
  ok('P7 明文流量收窄：network_security_config 全局禁、仅 126/163 与回环放行',
    /android:usesCleartextTraffic="false"/.test(manifest) &&
    /android:networkSecurityConfig="@xml\/network_security_config"/.test(manifest) &&
    /<base-config cleartextTrafficPermitted="false" \/>/.test(nsc) &&
    /<domain includeSubdomains="true">126\.net<\/domain>/.test(nsc) &&
    /<domain includeSubdomains="true">163\.com<\/domain>/.test(nsc) &&
    /<domain includeSubdomains="false">127\.0\.0\.1<\/domain>/.test(nsc));
  ok('P8 浮窗 serveAsset 内存 LRU + 缓存策略改 LOAD_DEFAULT（不再 LOAD_NO_CACHE）',
    /ASSET_CACHE/.test(chatJava) && /cacheableAsset\(String path\)/.test(chatJava) &&
    /readAssetBytes\(Context c, String path\)/.test(chatJava) &&
    /setCacheMode\(WebSettings\.LOAD_DEFAULT\)/.test(chatJava) &&
    !/setCacheMode\(WebSettings\.LOAD_NO_CACHE\)/.test(chatJava));
  ok('P9 changelog 首屏不解析整本：defer 只带 head，整本仍 data-lazy-src',
    /<script data-lazy-src="js\/changelog\.js\?v=/.test(read('index.html')) &&
    /<script defer src="js\/changelog-head\.js\?v=/.test(read('index.html')));
}

console.log('[E] 运行期');
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  await sleep(1200);
  const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => ws.once('open', r));
  let pid = 0; const ww = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); } });
  const s = (m, p) => new Promise(res => { const n = ++pid; ww.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => (r.result && r.result.result && r.result.result.value));
  try {
    await ev('window.__xzErr=0;window.addEventListener("error",function(){window.__xzErr++});');
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (await ev('!!(window.XZ && XZ.ViewChuanxun && XZ.MiniMax && XZ.data)')) { ready = true; break; }
      await sleep(250);
    }
    ok('E0 页面启动就绪', ready);
    const ttsRes = await ev(`(async function(){
      var log=[], stopped=0, cid=XZ.contactId();
      XZ.native.ttsAvailable=function(){return true;};
      XZ.native.ttsSpeak=function(t,r){log.push({t:t,r:r});return true;};
      XZ.native.ttsStop=function(){stopped++;};
      XZ.MiniMax.set({on:true,key:'',voiceByCid:{}});
      var html1=XZ.MiniMax.speakBtnHTML({from:'ta',kind:'',text:'系统朗读测试',id:'m1'});
      XZ.MiniMax.set({on:false});
      var html2=XZ.MiniMax.speakBtnHTML({from:'ta',kind:'',text:'关掉之后',id:'m2'});
      XZ.MiniMax.set({on:true,key:''});
      var ended=0;
      var r1=XZ.MiniMax.speak(cid,'系统朗读一句',function(){ended++;});
      var log1=log.length, txt=log[0]&&log[0].t;
      document.dispatchEvent(new CustomEvent('xz:tts-done'));
      XZ.MiniMax.set({on:false});
      var ended2=0, logN=log.length;
      var r2=XZ.MiniMax.speak(cid,'总闸关着不念',function(){ended2++;});
      XZ.MiniMax.set({on:true,key:'sk-test'});
      var ended3=0, r3=XZ.MiniMax.speak(cid,'有Key没音色',function(){ended3++;});
      return {html1:!!html1,html2:!!html2,r1:r1,log1:log1,txt:txt,ended:ended,r2:r2,ended2:ended2,logN:logN,r3:r3,logAfter:log.length,stopped:stopped};
    })()`);
    ok('E1 系统朗读可显示小喇叭；总闸关掉不显示', ttsRes.html1 && !ttsRes.html2, ttsRes);
    ok('E2 没 Key 走系统朗读、回 xz:tts-done 回调一次', ttsRes.r1 === true && ttsRes.log1 === 1 && ttsRes.txt === '系统朗读一句' && ttsRes.ended === 1, ttsRes);
    ok('E3 总闸关掉系统朗读也不响（onEnded 照回）', ttsRes.r2 === false && ttsRes.ended2 === 1 && ttsRes.logN === ttsRes.log1, ttsRes);
    ok('E4 有 Key 没音色也走系统朗读', ttsRes.r3 === true && ttsRes.logAfter === ttsRes.log1 + 1, ttsRes);

    const kbRes = await ev(`(function(){
      try {
      var got=[];
      XZ.native.keepBar=function(o){got.push(o);return true;};
      var oldOn=XZ.apk.on, oldLock=XZ.apkLock;
      XZ.apk.on=function(){return true;};
      XZ.apkKeepBarSync({cid:'c0',name:'甲',last:'你好呀',unread:2,force:true});
      XZ.apkLock=function(){return 'hidden';};
      XZ.apkKeepBarSync({cid:'c0',name:'甲',last:'秘密',unread:1,force:true});
      XZ.apkLock=function(){return 'name';};
      XZ.apkKeepBarSync({cid:'c0',name:'甲',last:'秘密2',unread:1,force:true});
      XZ.apk.on=oldOn; XZ.apkLock=oldLock;
      return got;
      } catch (e) { return 'ERR:' + (e && e.message); }
    })()`);
    ok('E5 keepBar 推 cid/name/last/unread；隐藏档换序字卡且不带正文；只名字档不带正文',
      Array.isArray(kbRes) && kbRes.length === 3 && kbRes[0].cid === 'c0' && kbRes[0].last === '你好呀' && kbRes[0].unread === 2 &&
      kbRes[1].name === '序字卡' && kbRes[1].last === '' &&
      kbRes[2].name === '甲' && kbRes[2].last === '', kbRes);
    const devRes = await ev(`(function(){
      try {
      var log=[];
      XZ.native.haptic=function(ms){log.push(ms);return true;};
      var oldM=XZ.data&&XZ.data.settings?XZ.data.settings.muted:undefined;
      if(!XZ.data.settings)XZ.data.settings={};
      XZ.data.settings.muted=false; XZ.haptic(8);
      XZ.data.settings.muted=true; XZ.haptic(8);
      XZ.data.settings.muted=oldM;
      XZ.native.deviceState=function(){return {battery:42,charging:true,dnd:true,night:false};};
      XZ.deviceSync();
      var night=XZ.nightOn();
      XZ.native.deviceState=function(){return {battery:42,charging:true,dnd:false,night:false};};
      XZ.deviceSync();
      return {log:log,info:XZ.deviceInfo,nightDnd:night};
      } catch (e) { return 'ERR:' + (e && e.message); }
    })()`);
    ok('E6 原生触感：静音不震、非静音走桥；设备状态同步且 DND 触发 nightOn',
      devRes && devRes.log && devRes.log.length === 1 && devRes.log[0] === 8 && devRes.info && devRes.info.battery === 42 &&
      devRes.nightDnd === true, devRes);
    const ttsSetRes = await ev(`(async function(){
      var log=[];
      XZ.native.ttsAvailable=function(){return true;};
      XZ.native.ttsSpeak=function(t,r){log.push({t:t,r:r});return true;};
      XZ.native.ttsStop=function(){};
      XZ.native.ttsSetVoice=function(id){};
      XZ.MiniMax.set({on:true,key:'',voiceByCid:{}});
      XZ.MiniMax.nativeTtsSave({on:true,prefer:true,rate:1.5,voice:'v1'});
      var cid=XZ.contactId(), ended=0;
      var r=XZ.MiniMax.speak(cid,'语速测试',function(){ended++;});
      document.dispatchEvent(new CustomEvent('xz:tts-done'));
      var rec=log[0]||{};
      XZ.MiniMax.nativeTtsSave({on:false,prefer:false,rate:9});
      var clamped=XZ.MiniMax.nativeTtsCfg().rate;
      var logN=log.length;
      XZ.MiniMax.set({on:true,key:''});
      var ended2=0;
      var r2=XZ.MiniMax.speak(cid,'关掉本机朗读',function(){ended2++;});
      XZ.MiniMax.nativeTtsSave({on:true,prefer:false,rate:1});
      return {r:r,rec:rec,ended:ended,r2:r2,ended2:ended2,logN:logN,logAfter:log.length,clamped:clamped};
    })()`);
    ok('E6 TTS 设置：优先本机朗读生效并传语速；语速夹取；关掉本机朗读不再走系统念',
      ttsSetRes.r === true && ttsSetRes.rec.t === '语速测试' && ttsSetRes.rec.r === 1.5 &&
      ttsSetRes.ended === 1 && ttsSetRes.clamped === 2 &&
      ttsSetRes.r2 === false && ttsSetRes.ended2 === 1 && ttsSetRes.logAfter === ttsSetRes.logN, ttsSetRes);

    const radioVoiceRes = await ev(`(function(){
      var got=0, ends=0;
      XZ.radioNativeAudio=true;
      XZ.native.radioVoicePlay=function(u){got++;return true;};
      XZ.native.radioVoiceStop=function(){};
      XZ.MiniMax.play('data:audio/mpeg;base64,AAAA', null, function(){ends++;});
      document.dispatchEvent(new Event('xz:radio-voice-done'));
      XZ.radioNativeAudio=false;
      return {got:got,ends:ends};
    })()`);
    ok('E7 电台原生朗读：dataURL 交原生播，voicedone 回网页收尾',
      radioVoiceRes.got === 1 && radioVoiceRes.ends === 1, radioVoiceRes);

    const clearRes = await ev(`(function(){
      var got=[]; XZ.native.notifyClear=function(c){got.push(c);return true;};
      try { XZ.notify.dismissChat('c0'); } catch(e) {}
      return got;
    })()`);
    ok('E8 进聊天清原生通知带 cid', clearRes.indexOf('c0') >= 0, clearRes);
    ok('E9 零页面异常', await ev('(window.__xzErr||0)===0'));
  } finally {
    try { await send('Target.closeTarget', { targetId: tid }); } catch (e) {}
    console.log('\nAPK 原生扩展：' + pass + ' PASS / ' + fail + ' FAIL');
    try { chrome.kill(); server.kill(); } catch (e) {}
    ws.close(); bws.close(); process.exit(fail ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(1); });
