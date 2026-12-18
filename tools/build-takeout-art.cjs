'use strict';
/* ===========================================================
   外卖菜品插画库 · 生成器（tools/build-takeout-art.cjs）
   ------------------------------------------------------------
   2026-12-07 重画。用户原话：「设计的很丑，不像食物，有黑线圈，
   让人丝毫没有食欲」。

   旧库的三个病根：
     ① 每张 SVG 根上写死 stroke="#6b5848" stroke-width="1.5"，
        43px 缩略图上就是一圈深色轮廓；碗口是椭圆 → 变成深色圆环。
     ② 87 张里约 30 张是同一套「白碗＋蒸汽」模板，缩略图上一模一样。
     ③ 配色灰米，没有红油/蛋黄/葱绿，看着就没食欲。

   这一版的规则：
     · 不描边。用「地面软影 + 碗壁暗面 + 汤面高光」三层出体积。
     · 俯视构图为主，碗口占满画面 —— 画面里最亮最大的部分就是菜。
     · 每道菜自己的剪影：面有面、粉有粉、粥是稠的、炒饭是堆的、
       蒸笼是圆的、饮品是杯、串是签子。
     · 暖色板：红油 #C93A22、葱绿 #4C9440、蛋黄 #F7C13A、牛肉 #8E3B1F。
     · 浅色食物（饺子/糕）配青灰盘，否则白掉进白盘里。

   ⚠ 渐变/裁剪 id 必须按 key 命名：同一个 svg 会在页面里出现多次，
     id 撞了颜色会串（这是旧库留下的坑，别改回固定 id）。
   ⚠ 竹蒸笼的竖纹、饺子的褶子线都不要画成细长的独立线条：
     前者会像掉下来的腿，后者会像划痕。
   ============================================================ */

var C = {
  wood: '#C99153', woodLo: '#A56B34', woodHi: '#DCA968',
  ceramic: '#FFFDF6', ceramicLo: '#E7D6B4',
  slate: '#9FAFB2', slateLo: '#7E9095', slateHi: '#BAC8CA',
  dark: '#3E3A38', darkLo: '#272423',
  red: '#C93A22', redLo: '#A52312', redHi: '#E0644A',
  green: '#4C9440', greenLo: '#397C36', scallion: '#6DB052',
  yolk: '#F7C13A', yolkLo: '#E2A018',
  beef: '#8E3B1F', beefHi: '#B05836', pork: '#C4713F', porkLo: '#A25732',
  noodle: '#F7E6B2', noodleLo: '#DFBE74',
  broth: '#F0AE48', brothLo: '#D8861F',
  brothDark: '#E09B38', brothDarkLo: '#BE7216',
  cream: '#F0D89A', creamLo: '#DCB877',
  rice: '#F8E8C0', riceLo: '#E2CB94',
  egg: '#FFFBF0', eggLo: '#D8C49F',
  tea: '#C98A34', teaHi: '#E2AC57', milkTea: '#D9BC85',
  coffee: '#6B4A32', coffeeHi: '#8A6446', milk: '#E9D9B6',
  matcha: '#A9C27A', matchaLo: '#8AA85C',
  orange: '#E8913C', orangeLo: '#C86C1E',
  pink: '#E58A96', pinkLo: '#C2646F',
  skin: '#F3D9B0', skinLo: '#D9BC8E',
  blue: '#8FB8CE', blueLo: '#6E97AE',
  purple: '#8A6A9E', purpleLo: '#6C4F80',
  honey: '#D99A3E'
};

/* ---------- 基础件 ---------- */

function dg(k, o) {
  o = o || {};
  var clip = o.clip || '<ellipse cx="32" cy="32" rx="20.8" ry="13.2"/>';
  return '<defs>' +
    '<radialGradient id="' + k + '_sh" cx=".5" cy=".5" r=".5">' +
      '<stop offset="0" stop-color="#6B4E32" stop-opacity=".22"/>' +
      '<stop offset=".6" stop-color="#6B4E32" stop-opacity=".11"/>' +
      '<stop offset="1" stop-color="#6B4E32" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="' + k + '_bowl" x1=".15" y1="0" x2=".85" y2="1">' +
      '<stop offset="0" stop-color="' + (o.bHi || C.ceramic) + '"/>' +
      '<stop offset=".55" stop-color="' + (o.bMid || '#F5EBD5') + '"/>' +
      '<stop offset="1" stop-color="' + (o.bLo || C.ceramicLo) + '"/></linearGradient>' +
    '<linearGradient id="' + k + '_soup" x1=".2" y1="0" x2=".8" y2="1">' +
      '<stop offset="0" stop-color="' + (o.sA || C.broth) + '"/>' +
      '<stop offset="1" stop-color="' + (o.sB || C.brothLo) + '"/></linearGradient>' +
    (o.extra || '') +
    '<clipPath id="' + k + '_c">' + clip + '</clipPath>' +
    '</defs>';
}

/* 地面软影：径向渐变化开边，不再是一块分离的灰 */
function sh(k, cy, rx, ry, op) {
  if (ry == null) ry = Math.round(rx * 0.22 * 10) / 10;
  return '<ellipse cx="32" cy="' + cy + '" rx="' + rx + '" ry="' + ry +
    '" fill="url(#' + k + '_sh)" opacity="' + (op || 1) + '"/>';
}

/* 两缕细热气 */
function steam2(x, y, op) {
  return '<path d="M' + (x - 3) + ' ' + y + 'c-2.2-2.8 2.2-4.4 0-7.2" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="' + (op || .6) + '"/>' +
    '<path d="M' + (x + 3.4) + ' ' + (y + 1.6) + 'c-2.2-2.8 2.2-4.4 0-7.2" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="' + ((op || .6) * .82) + '"/>';
}

/* 俯视碗：瓷口 + 汤面。瓷口只有 ~1.8px，别画成白圈 */
function bowlTop(k, sA, sB, inner) {
  return '<ellipse cx="32" cy="32" rx="22.6" ry="15" fill="url(#' + k + '_bowl)"/>' +
    '<ellipse cx="32" cy="32" rx="20.8" ry="13.2" fill="url(#' + k + '_soup)"/>' +
    '<g clip-path="url(#' + k + '_c)">' +
      '<ellipse cx="32" cy="29.8" rx="20.8" ry="13.2" fill="#5E4326" opacity=".13"/>' +
      (inner || '') +
      '<ellipse cx="24.5" cy="25.4" rx="7.6" ry="3.2" fill="#FFFFFF" opacity=".15"/>' +
    '</g>';
}

/* 俯视盘：内圈浅一档，食物压上去 */
function plateTop(k, inner, c1, c2, rx, ry, cy) {
  rx = rx || 23; ry = ry || 11; cy = cy || 36;
  return '<ellipse cx="32" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="' + (c1 || C.ceramic) + '"/>' +
    '<ellipse cx="32" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="url(#' + k + '_bowl)" opacity=".4"/>' +
    '<ellipse cx="32" cy="' + (cy - .7) + '" rx="' + (rx - 4.2) + '" ry="' + (ry - 3.2) + '" fill="' + (c2 || '#FBF8EF') + '"/>' +
    (inner || '');
}

/* 竹蒸笼：侧壁只有横向箍，不要垂下来的竖纹（会像掉下来的腿） */
function basket(k, inner) {
  return '<path d="M8.4 34.2c0 8 10.6 12.6 23.6 12.6s23.6-4.6 23.6-12.6Z" fill="' + C.wood + '"/>' +
    '<path d="M39 34.4c0 7.6-3.2 11.6-7.6 12.4 9.4-1 13.4-5.8 13.4-12.4Z" fill="#000" opacity=".07"/>' +
    '<path d="M9.6 39.2c4.4 2.6 12.6 4.2 22.4 4.2s18-1.6 22.4-4.2" stroke="' + C.woodLo + '" stroke-width="1.6" fill="none" opacity=".4"/>' +
    '<path d="M9.9 43.2c4.2 2.2 12.2 3.6 22.1 3.6s17.9-1.4 22.1-3.6" stroke="' + C.woodLo + '" stroke-width="1.4" fill="none" opacity=".3"/>' +
    '<ellipse cx="32" cy="34.2" rx="23.6" ry="6.8" fill="' + C.woodHi + '"/>' +
    '<ellipse cx="32" cy="33.8" rx="23.6" ry="6.8" fill="url(#' + k + '_bowl)" opacity=".5"/>' +
    '<ellipse cx="32" cy="34" rx="20" ry="4.8" fill="#E4C89A"/>' +
    (inner || '');
}

/* 一只饺子：顶上用扇贝边当褶子，不要竖划痕 */
function dumplingOne(k, cx, cy, w, rot, tone) {
  var hw = w / 2, hh = w * .34;
  var d = 'M' + (cx - hw) + ' ' + cy +
    'c0-' + (hh * .52) + ' 1.1-' + (hh * .72) + ' 2.1-' + (hh * .86) +
    ' .9 ' + (hh * .26) + ' 1.8 ' + (hh * .26) + ' 2.7 0' +
    ' .9 ' + (hh * .26) + ' 1.8 ' + (hh * .26) + ' 2.7 0' +
    ' .9 ' + (hh * .26) + ' 1.8 ' + (hh * .26) + ' 2.7 0' +
    ' 1.1 ' + (hh * .18) + ' 2.1 ' + (hh * .36) + ' 2.9 ' + (hh * .54) +
    ' 0 ' + (hh * .5) + '-3.9 ' + (hh * .84) + '-8.6 ' + (hh * .84) +
    's-8.6-' + (hh * .34) + '-8.6-' + (hh * .84) + 'Z';
  return '<g transform="rotate(' + rot + ' ' + cx + ' ' + cy + ')">' +
    '<ellipse cx="' + cx + '" cy="' + (cy + hh * .82) + '" rx="' + (hw * .95) + '" ry="' + (hh * .2) + '" fill="#B9AB8E" opacity=".32"/>' +
    '<path d="' + d + '" fill="' + (tone || C.egg) + '"/>' +
    '<ellipse cx="' + (cx - hw * .28) + '" cy="' + (cy - hh * .42) + '" rx="' + (hw * .3) + '" ry="' + (hh * .16) + '" fill="#FFFFFF" opacity=".7"/>' +
    '</g>';
}

/* 玻璃杯（侧视）：高杯 + 液面 */
function glassTall(k, liqA, liqB, opts) {
  opts = opts || {};
  var top = opts.top || 14, bot = opts.bot || 56, hw = opts.hw || 12;
  var liqTop = opts.liqTop || 24;
  return '<path d="M' + (32 - hw) + ' ' + top + 'h' + (hw * 2) +
    'l-3.4 ' + (bot - top) + 'c-.2 1.8-1.7 3.2-3.5 3.2h-12.2c-1.8 0-3.3-1.4-3.5-3.2Z" fill="#E6EFF2" opacity=".55"/>' +
    '<path d="M' + (32 - hw + 1.4) + ' ' + liqTop + 'h' + ((hw - 1.4) * 2) +
    'l-2.9 ' + (bot - liqTop - 3) + 'c-.2 1.6-1.5 2.8-3.1 2.8h-11.6c-1.6 0-2.9-1.2-3.1-2.8Z" fill="' + liqA + '"/>' +
    '<ellipse cx="32" cy="' + liqTop + '" rx="' + (hw - 1.4) + '" ry="2.6" fill="' + (opts.liqTop2 || liqB) + '"/>' +
    '<ellipse cx="32" cy="' + liqTop + '" rx="' + (hw - 1.4) + '" ry="2.6" fill="url(#' + k + '_soup)" opacity=".35"/>' +
    '<path d="M' + (32 - hw + 2.6) + ' ' + (top + 4) + 'l3 ' + (bot - top - 8) + '" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" fill="none" opacity=".5"/>';
}

/* 外带纸杯 */
function cupPaper(k, sleeve, lid, bodyA, bodyB) {
  return '<path d="M17 25.6h30l-3.4 27.2c-.2 1.7-1.6 3-3.3 3H23.7c-1.7 0-3.1-1.3-3.3-3Z" fill="' + (bodyA || '#F8F3E8') + '"/>' +
    '<path d="M17 25.6h30l-3.4 27.2c-.2 1.7-1.6 3-3.3 3H23.7c-1.7 0-3.1-1.3-3.3-3Z" fill="url(#' + k + '_bowl)" opacity=".35"/>' +
    (sleeve ? '<path d="M18.7 34h26.6l-2 14.8c-.2 1.5-1.5 2.6-3 2.6H23.7c-1.5 0-2.8-1.1-3-2.6Z" fill="' + sleeve + '"/>' +
      '<path d="M19.5 37.2h25l-.5 2.8h-24Z" fill="#FFFFFF" opacity=".18"/>' : '') +
    '<path d="M16.6 25.6h30.8l-1.5-3.4c-.4-.9-1.3-1.5-2.3-1.5H20.4c-1 0-1.9.6-2.3 1.5Z" fill="' + (lid || '#C29A67') + '"/>' +
    '<ellipse cx="32" cy="21.2" rx="11.8" ry="2.8" fill="' + (lid ? '#D6B385' : '#C29A67') + '"/>';
}

/* 砂锅 / 汤煲 */
function clayPot(k, inner) {
  return '<path d="M12 30h40v12c0 8-9 12.6-20 12.6S12 50 12 42Z" fill="' + C.dark + '"/>' +
    '<path d="M40 30.2c0 9.4-3.4 15.4-8.4 17.4 9.6-1.4 14.4-7.6 14.4-17.4Z" fill="#000" opacity=".12"/>' +
    '<path d="M9.6 29.6c1.8-1.4 3.4 1.4 5.2 0s3.4-1.4 5.2 0 3.4 1.4 5.2 0 3.4-1.4 5.2 0 3.4 1.4 5.2 0 3.4-1.4 5.2 0 3.4 1.4 5.2 0 3.4-1.4 5.2 0" stroke="#6E675F" stroke-width="2" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="32" cy="29.8" rx="22.6" ry="7" fill="#585049"/>' +
    '<ellipse cx="32" cy="29.8" rx="20" ry="5.4" fill="url(#' + k + '_soup)"/>' +
    '<g clip-path="url(#' + k + '_c)">' + (inner || '') + '</g>';
}

/* 一枚圆角的配料小方块（丁） */
function dice(cx, cy, s, fill, rot, r) {
  return '<rect x="' + (cx - s / 2) + '" y="' + (cy - s / 2) + '" width="' + s + '" height="' + s +
    '" rx="' + (r || s * .28) + '" fill="' + fill + '" transform="rotate(' + (rot || 0) + ' ' + cx + ' ' + cy + ')"/>';
}

/* 一片配料 */
function leaf(cx, cy, w, h, fill, rot) {
  return '<path d="M' + (cx - w / 2) + ' ' + cy + 'c' + (w * .2) + '-' + (h / 2) + ' ' + (w * .8) + '-' + (h / 2) +
    ' ' + w + ' 0c-' + (w * .2) + ' ' + (h / 2) + '-' + (w * .8) + ' ' + (h / 2) + '-' + w + ' 0Z" fill="' + fill +
    '" transform="rotate(' + (rot || 0) + ' ' + cx + ' ' + cy + ')"/>';
}

/* 一颗圆配料（葱花/豆/红枣） */
function dot(cx, cy, r, fill, op) {
  return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"' +
    (op ? ' opacity="' + op + '"' : '') + '/>';
}

/* 一小段面/粉丝 */
function strands(pts, col, w, op) {
  var d = '';
  for (var i = 0; i < pts.length; i++) {
    d += 'M' + pts[i][0] + ' ' + pts[i][1] +
      'c' + pts[i][2] + ' ' + pts[i][3] + ' ' + pts[i][4] + ' ' + pts[i][5] + ' ' + pts[i][6] + ' ' + pts[i][7];
  }
  return '<path d="' + d + '" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" fill="none"' +
    (op ? ' opacity="' + op + '"' : '') + '/>';
}

/* 一双筷子 */
function chop(x, y, rot, len, col, col2) {
  return '<g transform="rotate(' + rot + ' ' + x + ' ' + y + ')">' +
    '<rect x="' + x + '" y="' + (y - 1.5) + '" width="' + len + '" height="2.3" rx="1.15" fill="' + (col || C.wood) + '"/>' +
    '<rect x="' + (x + 1.1) + '" y="' + (y + 1.3) + '" width="' + len + '" height="2.3" rx="1.15" fill="' + (col2 || C.woodHi) + '"/>' +
    '</g>';
}

/* 一根烤签 */
function skewer(x, y, rot, len, items) {
  var s = '<g transform="rotate(' + rot + ' ' + x + ' ' + y + ')">';
  s += '<rect x="' + (x - len / 2) + '" y="' + (y - .9) + '" width="' + len + '" height="1.8" rx=".9" fill="#D8BE93"/>';
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    s += '<rect x="' + (x - len / 2 + 4 + i * 11) + '" y="' + (y - it.s / 2) + '" width="' + (it.s + 2) + '" height="' + it.s +
      '" rx="' + (it.s * .3) + '" fill="' + it.c + '"/>';
    s += '<rect x="' + (x - len / 2 + 4 + i * 11) + '" y="' + (y - it.s / 2) + '" width="' + (it.s + 2) + '" height="' + (it.s * .3) +
      '" rx="1" fill="#FFFFFF" opacity=".22"/>';
  }
  s += '</g>';
  return s;
}

/* 蒸汽 / 冰块等点缀 */
function iceCubes(cx, cy, n) {
  var s = '';
  for (var i = 0; i < n; i++) {
    var x = cx + (i % 3) * 6 - 6, y = cy + Math.floor(i / 3) * 6 - 3;
    s += '<rect x="' + x + '" y="' + y + '" width="5" height="5" rx="1.2" fill="#FFFFFF" opacity=".4"/>';
  }
  return s;
}

var ART = {};

/* ============================================================
   一、汤面 / 汤粉 / 汤羹
   ============================================================ */

/* 牛肉面：清汤 + 牛肉片 + 葱 + 青菜 + 筷子 */
ART.noodle = '<svg viewBox="0 0 64 64">' +
  dg('noodle', { sA: C.broth, sB: C.brothLo }) +
  sh('noodle', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('noodle', C.broth, C.brothLo,
    strands([[12, 30.6, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodleLo, 5, .8) +
    strands([[12, 29.4, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodle, 2.9) +
    strands([[14, 36.4, 4.2, -2.6, 8, 1.6, 11.6, -0.4]], C.noodle, 2.6, .85) +
    '<ellipse cx="22" cy="31.6" rx="6" ry="3.6" fill="' + C.beef + '" transform="rotate(-14 22 31.6)"/>' +
    '<ellipse cx="22" cy="30.8" rx="4.6" ry="2.2" fill="' + C.beefHi + '" transform="rotate(-14 22 30.8)"/>' +
    '<ellipse cx="42.6" cy="30.4" rx="5.2" ry="3.1" fill="' + C.beef + '" transform="rotate(16 42.6 30.4)"/>' +
    '<ellipse cx="42.6" cy="29.7" rx="3.8" ry="1.8" fill="' + C.beefHi + '" transform="rotate(16 42.6 29.7)"/>' +
    dot(31.4, 25.4, 1.7, C.scallion) + dot(35.4, 34.6, 1.5, C.green) +
    dot(15.6, 33, 1.4, C.scallion) + dot(47.6, 33.6, 1.5, C.green) +
    dot(27, 39, 1.3, C.scallion) +
    '<ellipse cx="28.6" cy="35.6" rx="2.6" ry="1.2" fill="' + C.red + '" opacity=".85"/>' +
    '<ellipse cx="39" cy="36" rx="1.8" ry=".9" fill="' + C.red + '" opacity=".7"/>' +
    leaf(45.6, 23, 5, 9, C.green, 20) + leaf(16.6, 25, 4.4, 8, C.greenLo, -25) +
    '<path d="M46.4 23.6c2 1 2.8 3 2 5" stroke="' + C.greenLo + '" stroke-width="1.3" fill="none" stroke-linecap="round"/>') +
  chop(29, 21.4, -32, 20) +
  '</svg>';

/* 拉面：浓一点的金黄汤 + 叉烧 + 溏心蛋 + 葱 */
ART.lamian = '<svg viewBox="0 0 64 64">' +
  dg('lamian', { sA: C.brothDark, sB: C.brothDarkLo }) +
  sh('lamian', 48.4, 20) +
  steam2(30, 18.5) +
  bowlTop('lamian', C.brothDark, C.brothDarkLo,
    strands([[12, 30.4, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodleLo, 4.6, .8) +
    strands([[12, 29.2, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodle, 2.7) +
    '<ellipse cx="21.4" cy="31.4" rx="5.8" ry="3.4" fill="' + C.pork + '" transform="rotate(-12 21.4 31.4)"/>' +
    '<ellipse cx="21.4" cy="30.7" rx="4.4" ry="2" fill="#DC9061" transform="rotate(-12 21.4 30.7)"/>' +
    /* 溏心蛋：半个 */
    '<path d="M38 27.8c3.4 0 6 2 6 4.4s-2.6 4.4-6 4.4Z" fill="#FFFDF4"/>' +
    '<ellipse cx="38" cy="32.2" rx="2.6" ry="2.2" fill="' + C.yolk + '"/>' +
    '<ellipse cx="37.4" cy="31.6" rx="1.1" ry=".9" fill="#FCE08A" opacity=".8"/>' +
    dot(30.6, 25, 1.6, C.scallion) + dot(46.4, 30.6, 1.5, C.scallion) +
    dot(26.6, 38.4, 1.4, C.green) + dot(17, 30, 1.4, C.scallion) +
    '<ellipse cx="43.4" cy="36.4" rx="2.4" ry="1.1" fill="' + C.red + '" opacity=".8"/>' +
    leaf(17.6, 24.6, 4.6, 8.4, C.green, -22)) +
  chop(28.6, 21, -30, 19) +
  '</svg>';

/* 拌面：没汤，酱色面堆 + 肉片 + 青菜 */
ART.drynoodle = '<svg viewBox="0 0 64 64">' +
  dg('drynoodle', { sA: '#D9A45A', sB: '#B27C36' }) +
  sh('drynoodle', 48.4, 20) +
  bowlTop('drynoodle', '#D9A45A', '#B27C36',
    strands([[12, 29.8, 4.6, -3, 8.8, 1.8, 13, -0.6]], '#A8702C', 5.4, .85) +
    strands([[12, 28.8, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodle, 2.8) +
    strands([[14, 35.4, 4.2, -2.6, 8, 1.6, 11.6, -0.4]], '#E0BE74', 2.6, .9) +
    '<ellipse cx="23" cy="31" rx="6.2" ry="3.4" fill="' + C.beef + '" transform="rotate(-14 23 31)"/>' +
    '<ellipse cx="23" cy="30.3" rx="4.6" ry="2" fill="' + C.beefHi + '" transform="rotate(-14 23 30.3)"/>' +
    '<ellipse cx="42" cy="30.6" rx="5" ry="2.9" fill="' + C.beef + '" transform="rotate(12 42 30.6)"/>' +
    '<ellipse cx="42" cy="30" rx="3.6" ry="1.7" fill="' + C.beefHi + '" transform="rotate(12 42 30)"/>' +
    dot(31, 25.4, 1.5, C.scallion) + dot(36, 34.4, 1.4, C.scallion) +
    dot(20, 36.6, 1.4, C.green) + dot(46.4, 33.6, 1.4, C.green) +
    '<ellipse cx="29.4" cy="36.6" rx="2.2" ry="1" fill="' + C.red + '" opacity=".75"/>' +
    leaf(17.4, 24.6, 4.8, 8.6, C.green, -20)) +
  chop(29, 21.2, -32, 19) +
  '</svg>';

/* 番茄鸡蛋面：橙红汤 + 番茄块 + 蛋花 */
ART.tomatonoodle = '<svg viewBox="0 0 64 64">' +
  dg('tomatonoodle', { sA: '#E8803F', sB: '#C85A22' }) +
  sh('tomatonoodle', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('tomatonoodle', '#E8803F', '#C85A22',
    strands([[12, 31.4, 4.6, -3, 8.8, 1.8, 13, -0.6]], '#EFCB8C', 3.4, .8) +
    '<path d="M17 28.6c2.6-2.4 6-1.8 7.6.8-2.2 2.6-6 2.4-7.6-.8Z" fill="' + C.red + '"/>' +
    '<path d="M18.4 28.8c1.4-.8 2.8-.6 3.8.6" stroke="#E8836A" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    '<path d="M36 32c2.4-2.2 5.6-1.6 7 .8-2 2.4-5.6 2.2-7-.8Z" fill="' + C.redLo + '"/>' +
    '<path d="M22 34.4c2.4-2 6.6-1.6 8 1-2.4 2-6.4 1.8-8-1Z" fill="' + C.yolk + '"/>' +
    '<path d="M41 25.6c2-1.8 5.4-1.4 6.6.8-1.8 2-5 1.8-6.6-.8Z" fill="' + C.yolkLo + '"/>' +
    dot(30.4, 25.4, 1.5, C.scallion) + dot(46.6, 30.6, 1.4, C.scallion) +
    dot(17.6, 34, 1.4, C.green) + dot(36.6, 38.4, 1.3, C.green)) +
  '</svg>';

/* 炒面：铁盘上一堆焦色面 + 菜 + 虾 */
ART.friednoodle = '<svg viewBox="0 0 64 64">' +
  dg('friednoodle', { sA: '#E3B067', sB: '#C2893F' }) +
  sh('friednoodle', 49, 21) +
  plateTop('friednoodle',
    '<ellipse cx="32" cy="33.4" rx="16" ry="9" fill="#E8C68E"/>' +
    '<ellipse cx="32" cy="34.4" rx="15" ry="7.6" fill="#CFA469" opacity=".5"/>' +
    strands([[14, 30.6, 4.6, -3, 8.8, 1.8, 13, -0.6]], '#A8702C', 5, .7) +
    strands([[14, 29.6, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodle, 2.7) +
    strands([[16, 35.4, 4.2, -2.6, 8, 1.6, 11.6, -0.4]], '#EACB8E', 2.4, .9) +
    strands([[18, 38.4, 3.8, -2.4, 7.4, 1.4, 10.6, -0.4]], '#D9B676', 2, .8) +
    dice(24, 26.6, 3.6, C.green, -14) + dice(44, 27.6, 3.4, C.green, 12) +
    dice(18.4, 36.6, 3.6, C.red, 8) + dice(39.4, 38.4, 3.4, C.orange, -10) +
    '<path d="M30.4 27.4c2.6-1.8 5.8-1 6.6 1.4-1.6 2.4-5 2.6-6.6-.4Z" fill="' + C.pork + '"/>' +
    '<path d="M22.6 39c2.4-1.8 5.6-1 6.4 1.4-1.6 2.4-5 2.6-6.4-.4Z" fill="' + C.yolk + '"/>',
    C.slate, C.slateHi, 23, 11, 36) +
  '</svg>';

/* 酸辣粉：红油汤 + 粉丝 + 花生 + 酸菜 + 青菜 */
ART.fen = '<svg viewBox="0 0 64 64">' +
  dg('fen', { sA: C.red, sB: C.redLo }) +
  sh('fen', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('fen', C.red, C.redLo,
    strands([[13, 30.4, 4.4, -2.8, 8.4, 1.8, 12.4, -0.4]], '#E9CB92', 3.6, .92) +
    strands([[14, 36, 4.2, -2.6, 8, 1.6, 11.6, -0.4]], '#F2DFAE', 2.2, .78) +
    strands([[16, 33, 3.6, -2.2, 7, 1.4, 10.4, -0.4]], '#F6E8C4', 1.6, .6) +
    '<ellipse cx="20.6" cy="26.4" rx="1.9" ry="1.4" fill="#DDB274" transform="rotate(-20 20.6 26.4)"/>' +
    '<ellipse cx="26.6" cy="37.4" rx="1.8" ry="1.3" fill="#C89A58" transform="rotate(15 26.6 37.4)"/>' +
    '<ellipse cx="33" cy="24.8" rx="1.7" ry="1.3" fill="#DDB274"/>' +
    '<ellipse cx="45.4" cy="35.4" rx="1.8" ry="1.3" fill="#C89A58" transform="rotate(-25 45.4 35.4)"/>' +
    '<ellipse cx="30" cy="32" rx="1.6" ry="1.2" fill="#DDB274" transform="rotate(8 30 32)"/>' +
    '<path d="M35.4 24.4c2.4-1.4 4.8-1.2 6.4.8-2 2.2-4.6 2.6-7 1.2-.8-.6-.6-1.4.6-2Z" fill="#C9C078"/>' +
    '<path d="M17.6 26.6c2.2-1.2 4.4-.8 5.8 1-1.6 1.8-4 2.2-6 1-.6-.6-.4-1.4.2-2Z" fill="#BCB26A"/>' +
    leaf(16.4, 34, 5, 8.6, C.green, -18) + leaf(46.4, 27.4, 4.6, 8, C.greenLo, 14) +
    '<ellipse cx="29" cy="26.4" rx="5" ry="1.6" fill="#F2704F" opacity=".5"/>') +
  '</svg>';

/* 馄饨：清汤 + 三只馄饨 */
ART.wonton = '<svg viewBox="0 0 64 64">' +
  dg('wonton', { sA: '#E8C98E', sB: '#CFA85F' }) +
  sh('wonton', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('wonton', '#E8C98E', '#CFA85F',
    '<ellipse cx="23" cy="31" rx="5" ry="3.8" fill="#FDF6E2"/>' +
    '<ellipse cx="23" cy="30.4" rx="3.2" ry="2.2" fill="#E8D2A4"/>' +
    '<path d="M19.4 28.6c1.2-1.6 5.2-1.6 6.4 0" stroke="#E0C48C" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="41" cy="31.6" rx="5" ry="3.8" fill="#FDF6E2"/>' +
    '<ellipse cx="41" cy="31" rx="3.2" ry="2.2" fill="#E8D2A4"/>' +
    '<path d="M37.4 29.2c1.2-1.6 5.2-1.6 6.4 0" stroke="#E0C48C" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="32" cy="38.4" rx="4.6" ry="3.4" fill="#FDF6E2"/>' +
    '<ellipse cx="32" cy="37.9" rx="2.8" ry="1.8" fill="#E8D2A4"/>' +
    dot(29.6, 25.4, 1.4, C.scallion) + dot(46, 32.4, 1.3, C.scallion) +
    dot(17.4, 33.4, 1.3, C.green)) +
  '</svg>';

/* 排骨汤：清汤 + 玉米 + 排骨 + 胡萝卜 */
ART.broth = '<svg viewBox="0 0 64 64">' +
  dg('broth', { sA: '#EFD49B', sB: '#D9B56E' }) +
  sh('broth', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('broth', '#EFD49B', '#D9B56E',
    '<ellipse cx="23.4" cy="30.6" rx="3.4" ry="4" fill="#F3C53E" transform="rotate(-14 23.4 30.6)"/>' +
    '<ellipse cx="23.4" cy="30.6" rx="1.5" ry="2" fill="#F8DE7C" transform="rotate(-14 23.4 30.6)"/>' +
    '<ellipse cx="42" cy="31.4" rx="5" ry="3.2" fill="#E0B05A" transform="rotate(10 42 31.4)"/>' +
    '<ellipse cx="42" cy="30.8" rx="3.6" ry="1.8" fill="#EDC87E" transform="rotate(10 42 30.8)"/>' +
    '<path d="M29 34.4c2.6-1.6 5.4-1.4 7.6.4" stroke="#D9A05A" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    '<path d="M33 25.6c2.4-1.4 5-1.2 6.8.6" stroke="#E7B36A" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
    dot(17.6, 32.4, 1.4, C.green) + dot(46.4, 27.4, 1.4, C.scallion)) +
  '</svg>';

/* 蛋花汤：清汤 + 紫菜 + 蛋花 */
ART.eggsoup = '<svg viewBox="0 0 64 64">' +
  dg('eggsoup', { sA: '#EBD6A8', sB: '#CFB474' }) +
  sh('eggsoup', 48.4, 20) +
  steam2(30, 19.5) +
  bowlTop('eggsoup', '#EBD6A8', '#CFB474',
    '<path d="M18 29c2.6-1.6 5.2-1.4 7.4.4-2 2-5.6 2-7.4-.4Z" fill="#5E7A5E"/>' +
    '<path d="M36 33c2.8-1.6 5.6-1.4 8 .4-2.2 2.2-6 2.2-8-.4Z" fill="#4E6B50"/>' +
    '<path d="M27 25.8c2.4-1.4 4.8-1.2 6.6.6-2 1.8-5 1.8-6.6-.6Z" fill="' + C.yolk + '"/>' +
    '<path d="M22 35.4c2.2-1.2 4.4-1 6 .6-1.8 1.6-4.6 1.6-6-.6Z" fill="' + C.yolkLo + '"/>' +
    '<path d="M40 25.6c2-1.2 4-1 5.4.6-1.6 1.4-4.2 1.4-5.4-.6Z" fill="' + C.yolk + '"/>' +
    dot(17, 33.4, 1.3, C.green) + dot(46.6, 31.4, 1.3, C.scallion)) +
  '</svg>';

/* 味噌汤：褐汤 + 豆腐 + 海带 */
ART.miso = '<svg viewBox="0 0 64 64">' +
  dg('miso', { sA: '#B98A4E', sB: '#8E6231' }) +
  sh('miso', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('miso', '#B98A4E', '#8E6231',
    '<rect x="18" y="27.6" width="7" height="5" rx="1" fill="#FDF8EC" transform="rotate(-8 21.5 30)"/>' +
    '<rect x="33" y="29.4" width="6.6" height="4.6" rx="1" fill="#FBF3E2" transform="rotate(8 36.3 31.7)"/>' +
    '<path d="M26 25.4c1.4-1.4 3.4-1.4 4.8 0" stroke="#4E6B50" stroke-width="2" fill="none" stroke-linecap="round"/>' +
    '<path d="M41 33.4c2.2-1.2 4.4-1 5.6.6-1.8 1.6-4.6 1.6-5.6-.6Z" fill="#4E6B50"/>' +
    dot(28.6, 35.6, 1.3, C.scallion)) +
  '</svg>';

/* 红豆沙：浓稠的暗红 */
ART.redbeanSoup = '<svg viewBox="0 0 64 64">' +
  dg('redbeanSoup', { sA: '#9A3F2C', sB: '#6E2418' }) +
  sh('redbeanSoup', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('redbeanSoup', '#9A3F2C', '#6E2418',
    dot(22, 30, 2, '#7A2A1C') + dot(29, 34.4, 1.8, '#7A2A1C') +
    dot(38.4, 29.6, 2, '#7A2A1C') + dot(44.6, 34, 1.7, '#7A2A1C') +
    dot(33.4, 25.4, 1.6, '#7A2A1C') + dot(18.4, 35.4, 1.5, '#7A2A1C') +
    '<ellipse cx="28" cy="27.6" rx="5" ry="1.6" fill="#C0654A" opacity=".45"/>') +
  '</svg>';

/* 桂花酒酿：清甜汤 + 米粒 + 桂花 */
ART.herbalSoup = '<svg viewBox="0 0 64 64">' +
  dg('herbalSoup', { sA: '#F0DCB4', sB: '#D8BC88' }) +
  sh('herbalSoup', 48.4, 20) +
  steam2(30, 19.5) +
  bowlTop('herbalSoup', '#F0DCB4', '#D8BC88',
    dot(21, 30, 1.3, '#FFF8E4') + dot(26.6, 34, 1.2, '#FFF8E4') +
    dot(34, 27, 1.3, '#FFF8E4') + dot(41.4, 31.4, 1.2, '#FFF8E4') +
    dot(37.6, 36.4, 1.2, '#FFF8E4') + dot(17.4, 35, 1.1, '#FFF8E4') +
    dot(29.6, 30.6, 1.1, '#E8A93C') + dot(44, 26.6, 1, '#E8A93C') +
    dot(23.6, 37.4, 1, '#E8A93C')) +
  '</svg>';

/* 麻辣烫：红油 + 签子 + 各种料 */
ART.malatang = '<svg viewBox="0 0 64 64">' +
  dg('malatang', { sA: '#C7442A', sB: '#9E2416' }) +
  sh('malatang', 48.6, 21) +
  steam2(30, 18.5) +
  bowlTop('malatang', '#C7442A', '#9E2416',
    '<path d="M17 30c2.4-2.6 6.4-2 8 .8-2.2 2.8-6.4 2.6-8-.8Z" fill="#F0D7A8"/>' +
    '<path d="M36 32c2.6-2.4 6.6-1.8 8.2.8-2.2 2.8-6.4 2.6-8.2-.8Z" fill="#EBCF96"/>' +
    leaf(20.4, 24.6, 5.2, 9, C.green, -18) + leaf(44.4, 26.4, 4.8, 8.4, C.greenLo, 16) +
    dice(30.4, 25.6, 3.6, C.pork, 12) + dice(35.6, 38, 3.4, C.yolk, -10) +
    dot(26.4, 33.6, 1.6, C.scallion) + dot(41.6, 30.4, 1.5, C.scallion) +
    '<ellipse cx="30" cy="29.4" rx="5" ry="1.5" fill="#F2704F" opacity=".45"/>') +
  '</svg>';

/* 南瓜浓汤：橙黄浓汤 + 奶油纹 */
ART.creamsoup = '<svg viewBox="0 0 64 64">' +
  dg('creamsoup', { sA: '#EFA23F', sB: '#CE7619' }) +
  sh('creamsoup', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('creamsoup', '#EFA23F', '#CE7619',
    '<ellipse cx="30" cy="30" rx="9" ry="4" fill="#FBEBC8" opacity=".85"/>' +
    '<ellipse cx="30" cy="29.4" rx="5.6" ry="2.2" fill="#FDF6E4" opacity=".9"/>' +
    '<path d="M42 28.6c1.6-.8 3.4-.6 4.6.6-1.4 1.2-3.6 1.2-4.6-.6Z" fill="#B97330" opacity=".6"/>' +
    dot(19.4, 32.4, 1.3, C.scallion)) +
  '</svg>';

/* ============================================================
   二、粥
   ============================================================ */

/* 皮蛋瘦肉粥：稠面 + 皮蛋 + 肉丝 + 木勺 */
ART.congee = '<svg viewBox="0 0 64 64">' +
  dg('congee', { sA: C.cream, sB: C.creamLo }) +
  sh('congee', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('congee', C.cream, C.creamLo,
    dot(18, 27, 1.1, '#E0CEAA') + dot(24, 30, 1, '#E0CEAA') +
    dot(40, 26.4, 1.1, '#E0CEAA') + dot(45, 31, 1, '#E0CEAA') +
    dot(33.4, 24.6, 1, '#E0CEAA') + dot(37, 37, 1.1, '#E0CEAA') +
    dot(28, 40, 1, '#E0CEAA') + dot(21, 35, .9, '#E0CEAA') +
    '<path d="M17.4 28.8c1.4-1.6 4.2-1.4 5.2.4.8 1.8-1 3.6-3 3.4-2-.2-3.4-2.4-2.2-3.8Z" fill="#5C4A38"/>' +
    '<path d="M18.4 29.6c.8-.6 1.8-.4 2.2.4" stroke="#8C7A5E" stroke-width=".9" fill="none" stroke-linecap="round"/>' +
    '<path d="M40 30.6c1.1-1.3 3.3-1.1 4.1.5.6 1.4-.8 2.8-2.4 2.6-1.5-.2-2.6-1.9-1.7-3.1Z" fill="#5C4A38"/>' +
    '<path d="M27 33.4c2.8-1.8 5.4-1.8 8-.4" stroke="#D8B684" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    '<path d="M36 26.6c2.6-1.4 5-1.2 7 .4" stroke="#E2C492" stroke-width="2.8" stroke-linecap="round" fill="none"/>' +
    '<path d="M19 36.6c2.2-1.4 4.4-1.2 6.4.4" stroke="#E2C492" stroke-width="2.6" stroke-linecap="round" fill="none"/>' +
    '<path d="M24.6 24.4c1.8-1.2 3.4-1 4.6.6" stroke="#EFCE7C" stroke-width="2.2" stroke-linecap="round" fill="none"/>' +
    '<path d="M43 24.6c1.6-1 3-.8 4 .6" stroke="#EFCE7C" stroke-width="2" stroke-linecap="round" fill="none"/>' +
    dot(20.6, 33.6, 1.1, C.scallion) + dot(45.4, 36.6, 1.1, C.green)) +
  '<g transform="rotate(-16 40 32)">' +
    '<ellipse cx="40" cy="31.6" rx="4.6" ry="2.9" fill="#B98F55"/>' +
    '<ellipse cx="40" cy="31" rx="3.1" ry="1.8" fill="#8E6534"/>' +
    '<rect x="43.2" y="29.5" width="13.6" height="2.5" rx="1.25" fill="#B98F55"/>' +
  '</g>' +
  '</svg>';

/* 小米粥：金黄 + 红枣 + 南瓜 */
ART.grainCongee = '<svg viewBox="0 0 64 64">' +
  dg('grainCongee', { sA: '#F2C64E', sB: '#D79C22' }) +
  sh('grainCongee', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('grainCongee', '#F2C64E', '#D79C22',
    dot(23, 29.4, 2, '#B33A22') + dot(27.4, 31.4, 1.6, '#C9553A') +
    '<path d="M38 26.6c2.8-1.6 5.8-1 6.8 1.4-2.2 2.6-6 2.4-6.8-1.4Z" fill="#E89A3C"/>' +
    '<path d="M17 32.4c2.2-1.4 4.8-1.2 6.2.6-1.8 2-4.8 1.8-6.2-.6Z" fill="#EDA845"/>' +
    dot(33, 36.4, 1.3, C.scallion) + dot(44.6, 30.4, 1.3, C.scallion) +
    dot(19.6, 25.6, 1.2, C.scallion)) +
  '</svg>';

/* ============================================================
   三、饭
   ============================================================ */

/* 炒饭：堆起的米 + 配料丁 */
ART.friedrice = '<svg viewBox="0 0 64 64">' +
  dg('friedrice', { sA: C.rice, sB: C.riceLo }) +
  sh('friedrice', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('friedrice', C.rice, C.riceLo,
    '<ellipse cx="32" cy="33.4" rx="17" ry="10.6" fill="' + C.rice + '"/>' +
    '<ellipse cx="32" cy="34.4" rx="16" ry="9" fill="#E6CE93" opacity=".55"/>' +
    '<ellipse cx="32" cy="33" rx="17" ry="10.6" fill="url(#friedrice_soup)" opacity=".4"/>' +
    '<ellipse cx="23.4" cy="28.6" rx="2.8" ry="1.2" fill="#FFF8E4" opacity=".75" transform="rotate(-18 23.4 28.6)"/>' +
    '<ellipse cx="32.6" cy="25.2" rx="3" ry="1.3" fill="#FFF8E4" opacity=".7" transform="rotate(12 32.6 25.2)"/>' +
    '<ellipse cx="41.4" cy="30.2" rx="2.8" ry="1.2" fill="#FFF8E4" opacity=".7" transform="rotate(-8 41.4 30.2)"/>' +
    '<ellipse cx="27.6" cy="38.4" rx="2.8" ry="1.2" fill="#FFF8E4" opacity=".62" transform="rotate(22 27.6 38.4)"/>' +
    '<ellipse cx="38.4" cy="37.4" rx="2.6" ry="1.1" fill="#FFF8E4" opacity=".62" transform="rotate(-24 38.4 37.4)"/>' +
    '<ellipse cx="19" cy="34.4" rx="2.4" ry="1.1" fill="#FFF8E4" opacity=".55" transform="rotate(8 19 34.4)"/>' +
    '<ellipse cx="45" cy="35.4" rx="2.4" ry="1.1" fill="#FFF8E4" opacity=".55" transform="rotate(-12 45 35.4)"/>' +
    dice(23.1, 27.7, 3.4, C.yolk, -16) + dice(35, 25.2, 3.2, C.yolk, 14) +
    dice(31.3, 36.9, 3.4, C.yolkLo, 10) + dice(43.1, 34.6, 3, C.yolk, -12) +
    dice(18.5, 33, 2.6, C.green, 0) + dice(43, 26.7, 2.4, C.green, 0) +
    dice(25.7, 35.5, 2.6, '#E87F3A', 0) + dice(37.2, 34.3, 2.4, '#E87F3A', 0) +
    dice(20.9, 26.4, 3, C.beefHi, -12) + dice(39.1, 40.2, 3, C.beefHi, 16)) +
  '</svg>';

/* 藜麦碗：白碗 + 藜麦 + 鸡胸 + 牛油果 + 玉米 */
ART.grainbowl = '<svg viewBox="0 0 64 64">' +
  dg('grainbowl', { sA: '#E3CE9E', sB: '#C2A76E' }) +
  sh('grainbowl', 48.4, 20) +
  bowlTop('grainbowl', '#E3CE9E', '#C2A76E',
    '<ellipse cx="23" cy="31" rx="6.4" ry="4" fill="#E8D6A8" transform="rotate(-12 23 31)"/>' +
    '<ellipse cx="23" cy="30.2" rx="4.6" ry="2.2" fill="#F4E6C2" transform="rotate(-12 23 30.2)"/>' +
    '<path d="M39 25.8c3.4-.4 6 1.4 6 4 0 2.6-2.8 4.4-6 4-.4-2.6-.4-5.4 0-8Z" fill="#7FA050"/>' +
    '<path d="M40 27c2-.2 3.6.8 4.2 2.2" stroke="#9BBE6E" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    dice(33.4, 24.6, 3, C.yolk, 10) + dice(31.4, 38.4, 3, C.yolk, -8) +
    dot(45, 30.4, 1.7, '#F0C43C') + dot(42.4, 33.4, 1.6, '#F0C43C') +
    dot(18, 36.4, 1.5, C.green) + dot(47.4, 36.4, 1.5, C.green) +
    dot(27.4, 34.4, 1.2, C.red)) +
  '</svg>';

/* 白米饭一碗 */
ART.rice = '<svg viewBox="0 0 64 64">' +
  dg('rice', { sA: C.rice, sB: C.riceLo }) +
  sh('rice', 48.4, 20) +
  steam2(30, 19.5, .4) +
  bowlTop('rice', C.rice, C.riceLo,
    '<ellipse cx="32" cy="32.6" rx="17" ry="10" fill="#FBF2DC"/>' +
    '<ellipse cx="32" cy="33.6" rx="16" ry="8.6" fill="#E7D6A8" opacity=".5"/>' +
    '<ellipse cx="24" cy="28.4" rx="2.8" ry="1.2" fill="#FFFFFF" opacity=".8" transform="rotate(-16 24 28.4)"/>' +
    '<ellipse cx="33" cy="26" rx="3" ry="1.3" fill="#FFFFFF" opacity=".75" transform="rotate(10 33 26)"/>' +
    '<ellipse cx="41" cy="31" rx="2.8" ry="1.2" fill="#FFFFFF" opacity=".7" transform="rotate(-10 41 31)"/>' +
    '<ellipse cx="28.6" cy="37" rx="2.8" ry="1.2" fill="#FFFFFF" opacity=".65" transform="rotate(20 28.6 37)"/>' +
    '<ellipse cx="38" cy="36" rx="2.6" ry="1.1" fill="#FFFFFF" opacity=".65" transform="rotate(-22 38 36)"/>') +
  '</svg>';

/* 便当盒：格子盒 */
ART.bento = '<svg viewBox="0 0 64 64">' +
  dg('bento', { sA: C.rice, sB: C.riceLo }) +
  sh('bento', 50, 22) +
  '<rect x="7" y="20" width="50" height="32" rx="7" fill="#3F3B39"/>' +
  '<rect x="9" y="18" width="46" height="30" rx="6" fill="#565150"/>' +
  '<rect x="11" y="20" width="42" height="26" rx="4" fill="#F7F2E7"/>' +
  '<rect x="34" y="20" width="19" height="26" rx="0" fill="#EFEAE0"/>' +
  '<path d="M34 20v26" stroke="#D9D3C6" stroke-width="1.4"/>' +
  /* 左格：米饭 + 菜 */
  '<ellipse cx="22" cy="33" rx="9.6" ry="7" fill="#FBF2DC"/>' +
  '<ellipse cx="22" cy="34" rx="8.6" ry="5.6" fill="#E7D6A8" opacity=".45"/>' +
  '<rect x="13" y="24.6" width="4.6" height="3.4" rx="1" fill="#C25B33" transform="rotate(-12 15.3 26.3)"/>' +
  '<rect x="24" y="25.4" width="4.2" height="3.2" rx="1" fill="#7FA050" transform="rotate(10 26.1 27)"/>' +
  /* 右格：配菜 */
  '<rect x="37" y="24" width="5" height="4" rx="1.2" fill="#B05736" transform="rotate(-8 39.5 26)"/>' +
  '<circle cx="46" cy="25.4" r="2.2" fill="#F0C43C"/>' +
  '<rect x="37" y="32" width="5" height="3.6" rx="1.1" fill="#8E9C4E" transform="rotate(8 39.5 33.8)"/>' +
  '<circle cx="46" cy="33.4" r="2.2" fill="#E88A3C"/>' +
  '<rect x="37" y="39" width="5" height="3.6" rx="1.1" fill="#C98C5A" transform="rotate(-6 39.5 40.8)"/>' +
  '<circle cx="46" cy="40.6" r="2" fill="#D4B45C"/>' +
  '</svg>';

/* ============================================================
   四、锅
   ============================================================ */

/* 砂锅煲 */
ART.claypot = '<svg viewBox="0 0 64 64">' +
  dg('claypot', { sA: '#D9A45E', sB: '#AE7530' }) +
  sh('claypot', 55.5, 20) +
  steam2(30, 16.5) +
  clayPot('claypot',
    '<ellipse cx="23" cy="30" rx="4" ry="2.6" fill="#F0E3C4" transform="rotate(-12 23 30)"/>' +
    '<ellipse cx="41" cy="30.6" rx="3.6" ry="2.4" fill="#E8D6B0" transform="rotate(14 41 30.6)"/>' +
    leaf(30.4, 25.4, 5, 8, C.green, 8) +
    dot(35, 33.4, 1.4, C.scallion) + dot(17.6, 32.4, 1.4, C.scallion)) +
  '</svg>';

/* 干锅：浅口锅里堆着菜，无汤 */
ART.drypot = '<svg viewBox="0 0 64 64">' +
  dg('drypot', { sA: '#A9512E', sB: '#7E3419' }) +
  sh('drypot', 52, 21) +
  '<path d="M11 34h42v7c0 6-9.4 10-21 10s-21-4-21-10Z" fill="#57504A"/>' +
  '<path d="M38 34.2c0 8-2.6 13-6 15 8.4-1.4 12-7 12-15Z" fill="#000" opacity=".12"/>' +
  '<ellipse cx="32" cy="34" rx="21" ry="6.4" fill="#6B635B"/>' +
  '<ellipse cx="32" cy="33.6" rx="18.4" ry="5" fill="#A9512E"/>' +
  '<g clip-path="url(#drypot_c)">' +
    '<ellipse cx="24" cy="31.6" rx="4.6" ry="3.2" fill="#F0E6CE"/>' +
    '<ellipse cx="38" cy="30.6" rx="4.2" ry="3" fill="#EADCC0"/>' +
    '<path d="M30 27c1.8-1.6 4.4-1.4 5.6.4-1.4 1.8-4.2 1.8-5.6-.4Z" fill="#C93A22"/>' +
    leaf(20.4, 26.4, 4.6, 8, C.green, -16) +
    dot(45, 31.4, 1.4, C.scallion) +
  '</g>' +
  steam2(30, 18.5, .45) +
  '</svg>';

/* 火锅：铜锅 + 红汤 + 隔断 */
ART.pot = '<svg viewBox="0 0 64 64">' +
  dg('pot', { sA: '#C7442A', sB: '#9A2214' }) +
  sh('pot', 56, 22) +
  steam2(30, 15) +
  '<path d="M8.6 31c0 11 10.4 18 23.4 18s23.4-7 23.4-18Z" fill="#8A6B44"/>' +
  '<path d="M40 31.2c0 9.6-3.4 14.8-7.4 16.8 9.4-1.4 13.4-6.8 13.4-16.8Z" fill="#000" opacity=".14"/>' +
  '<ellipse cx="32" cy="31" rx="23.4" ry="7.6" fill="#B08A5A"/>' +
  '<ellipse cx="32" cy="31" rx="20.6" ry="5.8" fill="url(#pot_soup)"/>' +
  '<g clip-path="url(#pot_c)">' +
    '<ellipse cx="24" cy="30" rx="4.4" ry="2.8" fill="#F2D9A8"/>' +
    '<ellipse cx="39.6" cy="30.6" rx="4" ry="2.6" fill="#EFCF96"/>' +
    leaf(19.6, 25.6, 4.4, 7.6, C.green, -18) +
    leaf(45.4, 26.4, 4.2, 7.4, C.greenLo, 16) +
    dot(31, 27.4, 1.5, C.scallion) + dot(36.6, 33.4, 1.4, C.scallion) +
  '</g>' +
  '</svg>';

/* ============================================================
   五、蒸笼
   ============================================================ */

/* 小笼包 */
ART.steamer = '<svg viewBox="0 0 64 64">' +
  dg('steamer', { sA: C.woodHi, sB: C.woodLo }) +
  sh('steamer', 50, 22) +
  steam2(30, 17) +
  basket('steamer',
    '<ellipse cx="24" cy="33.4" rx="6.4" ry="4.6" fill="#B98F55" opacity=".28"/>' +
    '<ellipse cx="40" cy="33.4" rx="6.4" ry="4.6" fill="#B98F55" opacity=".28"/>' +
    '<ellipse cx="24" cy="32.8" rx="6.2" ry="4.4" fill="' + C.egg + '"/>' +
    '<path d="M24 29c-.6 1.4-.8 2.8-.6 4.2M21.6 29.6c-.4 1.6-.2 3 .4 4.2M26.4 29.6c.4 1.6.2 3-.4 4.2" stroke="#D8C49F" stroke-width="1" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="22.6" cy="31.2" rx="2" ry="1" fill="#FFFFFF" opacity=".7"/>' +
    '<ellipse cx="40" cy="32.8" rx="6.2" ry="4.4" fill="' + C.egg + '"/>' +
    '<path d="M40 29c-.6 1.4-.8 2.8-.6 4.2M37.6 29.6c-.4 1.6-.2 3 .4 4.2M42.4 29.6c.4 1.6.2 3-.4 4.2" stroke="#D8C49F" stroke-width="1" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="38.6" cy="31.2" rx="2" ry="1" fill="#FFFFFF" opacity=".7"/>' +
    '<ellipse cx="32" cy="29.6" rx="5.8" ry="4.2" fill="#FFFDF6"/>' +
    '<path d="M32 26c-.6 1.2-.8 2.6-.6 3.8M29.8 26.6c-.4 1.4-.2 2.8.4 3.8M34.2 26.6c.4 1.4.2 2.8-.4 3.8" stroke="#D8C49F" stroke-width="1" fill="none" stroke-linecap="round"/>') +
  '</svg>';

/* 包子：两只大包在蒸笼/盘上 */
ART.bao = '<svg viewBox="0 0 64 64">' +
  dg('bao', { sA: C.woodHi, sB: C.woodLo }) +
  sh('bao', 50, 22) +
  steam2(30, 16) +
  basket('bao',
    '<ellipse cx="32" cy="33" rx="9" ry="6.4" fill="' + C.egg + '"/>' +
    '<path d="M32 27.2c-.6 1.8-.8 3.6-.6 5.4M28.8 28c-.4 2 0 4 1 5.8M35.2 28c.4 2 0 4-1 5.8" stroke="#D8C49F" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="29.4" cy="30" rx="2.6" ry="1.2" fill="#FFFFFF" opacity=".7"/>' +
    '<ellipse cx="32" cy="33" rx="9" ry="6.4" fill="#E8C58E" opacity=".25"/>' +
    '<ellipse cx="32" cy="31.8" rx="9" ry="6.4" fill="' + C.egg + '"/>' +
    '<path d="M32 26c-.6 1.8-.8 3.6-.6 5.4M28.8 26.8c-.4 2 0 4 1 5.8M35.2 26.8c.4 2 0 4-1 5.8" stroke="#D8C49F" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="29.4" cy="29" rx="2.6" ry="1.2" fill="#FFFFFF" opacity=".7"/>') +
  '</svg>';

/* 烧卖：开口，顶上一点黄 */
ART.shaomai = '<svg viewBox="0 0 64 64">' +
  dg('shaomai', { sA: C.woodHi, sB: C.woodLo }) +
  sh('shaomai', 50, 22) +
  steam2(30, 17) +
  basket('shaomai',
    '<ellipse cx="23" cy="33" rx="5.4" ry="4" fill="' + C.egg + '"/>' +
    '<ellipse cx="23" cy="31.6" rx="3.6" ry="2.4" fill="#F2DCB0"/>' +
    '<ellipse cx="23" cy="31" rx="2.2" ry="1.4" fill="#E8C56E"/>' +
    '<ellipse cx="41" cy="33" rx="5.4" ry="4" fill="' + C.egg + '"/>' +
    '<ellipse cx="41" cy="31.6" rx="3.6" ry="2.4" fill="#F2DCB0"/>' +
    '<ellipse cx="41" cy="31" rx="2.2" ry="1.4" fill="#E8C56E"/>' +
    '<ellipse cx="32" cy="31" rx="5" ry="3.8" fill="' + C.egg + '"/>' +
    '<ellipse cx="32" cy="29.8" rx="3.4" ry="2.2" fill="#F2DCB0"/>' +
    '<ellipse cx="32" cy="29.2" rx="2" ry="1.3" fill="#E8C56E"/>') +
  '</svg>';

/* 糯米鸡：荷叶包 */
ART.nuomiji = '<svg viewBox="0 0 64 64">' +
  dg('nuomiji', { sA: '#6E8F4E', sB: '#4C6A36' }) +
  sh('nuomiji', 50, 20) +
  steam2(30, 16.5) +
  '<ellipse cx="32" cy="34" rx="21" ry="11" fill="#5C7C42"/>' +
  '<path d="M12 33.4c6-2.6 13.6-4 20-4s14 1.4 20 4c-1.4 3.4-4.6 5-6.6 5.6-8.4 1.8-18.8 1.8-27.2 0-2-.6-4.8-2.2-6.2-5.6Z" fill="#6E9152"/>' +
    '<path d="M14 32c6.4-2.2 12.4-3.2 18-3.2s11.6 1 18 3.2" stroke="#87A96A" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
    '<path d="M18 37.4c4.6 1.4 9.6 2 14 2s9.4-.6 14-2" stroke="#4C6A36" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".6"/>' +
    '<ellipse cx="32" cy="30" rx="7" ry="4.4" fill="#EBD9A6" transform="rotate(-8 32 30)"/>' +
    '<ellipse cx="32" cy="29.2" rx="5" ry="2.6" fill="#F6E7BE" transform="rotate(-8 32 29.2)"/>' +
    dot(25, 30.4, 1.4, C.red) + dot(38.6, 28.6, 1.3, C.red) +
  '</svg>';

/* 红糖发糕：褐色方块 */
ART.hongtanggao = '<svg viewBox="0 0 64 64">' +
  dg('hongtanggao', { sA: '#A9673A', sB: '#7E4520' }) +
  sh('hongtanggao', 50, 19) +
  plateTop('hongtanggao',
    '<rect x="15" y="27" width="9" height="7" rx="1.6" fill="#A9643A" transform="rotate(-8 19.5 30.5)"/>' +
    '<rect x="15" y="27" width="9" height="2.2" rx="1.1" fill="#C0834F" transform="rotate(-8 19.5 28.1)"/>' +
    '<rect x="27" y="24.6" width="8" height="6.4" rx="1.5" fill="#94552F" transform="rotate(8 31 27.8)"/>' +
    '<rect x="27" y="24.6" width="8" height="2" rx="1" fill="#AE7145" transform="rotate(8 31 25.6)"/>' +
    '<rect x="36" y="31" width="8.4" height="6.6" rx="1.5" fill="#A9643A" transform="rotate(-12 40.2 34.3)"/>' +
    '<rect x="36" y="31" width="8.4" height="2" rx="1" fill="#C0834F" transform="rotate(-12 40.2 32)"/>',
    C.ceramic, '#FBF8EF', 21, 9.4, 38) +
  '</svg>';

/* ============================================================
   六、盘装
   ============================================================ */

/* 蒸饺：青灰盘 + 三只饺子（褶子是扇贝边，不是划痕） */
ART.dumpling = '<svg viewBox="0 0 64 64">' +
  dg('dumpling', { sA: '#FFFDF6', sB: '#F0E5CE' }) +
  sh('dumpling', 49, 21) +
  steam2(30, 17) +
  plateTop('dumpling',
    dumplingOne('dumpling', 21, 34, 17, -16) +
    dumplingOne('dumpling', 43, 34, 17, 14) +
    dumplingOne('dumpling', 32, 42, 15, -4),
    C.slate, C.slateHi, 25, 12, 36) +
  '</svg>';

/* 卤味拼盘 */
ART.luwei = '<svg viewBox="0 0 64 64">' +
  dg('luwei', { sA: '#6E3F23', sB: '#4A2712' }) +
  sh('luwei', 49, 21) +
  plateTop('luwei',
    '<rect x="15" y="27.4" width="8.4" height="6" rx="1.4" fill="#7A4520" transform="rotate(-10 19.2 30.4)"/>' +
    '<rect x="15" y="27.4" width="8.4" height="2" rx="1" fill="#9C5C2C" transform="rotate(-10 19.2 28.4)"/>' +
    '<rect x="25" y="25" width="8" height="5.6" rx="1.3" fill="#6B3A1C" transform="rotate(8 29 27.8)"/>' +
    '<rect x="25" y="25" width="8" height="1.9" rx=".95" fill="#8E5527" transform="rotate(8 29 25.9)"/>' +
    '<rect x="36" y="30" width="8.6" height="6.2" rx="1.4" fill="#7A4520" transform="rotate(-8 40.3 33.1)"/>' +
    '<rect x="36" y="30" width="8.6" height="2" rx="1" fill="#9C5C2C" transform="rotate(-8 40.3 31)"/>' +
    '<path d="M32 22.4c1.6-1.6 4-1.4 5 .4-1.4 1.8-4 1.8-5-.4Z" fill="#6E7A3E"/>' +
    '<ellipse cx="45" cy="26" rx="2.4" ry="1.6" fill="#C9C078" transform="rotate(-14 45 26)"/>',
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 凉拌小菜 */
ART.liangban = '<svg viewBox="0 0 64 64">' +
  dg('liangban', { sA: '#C7D08E', sB: '#9FAE5E' }) +
  sh('liangban', 49, 21) +
  plateTop('liangban',
    '<ellipse cx="22" cy="32" rx="5.6" ry="3.6" fill="#B9D07C" transform="rotate(-16 22 32)"/>' +
    '<ellipse cx="22" cy="31.4" rx="3.6" ry="2" fill="#CFE097" transform="rotate(-16 22 31.4)"/>' +
    '<ellipse cx="40" cy="31.4" rx="5.4" ry="3.4" fill="#AECB74" transform="rotate(12 40 31.4)"/>' +
    '<ellipse cx="40" cy="30.8" rx="3.4" ry="1.9" fill="#C8DE92" transform="rotate(12 40 30.8)"/>' +
    '<path d="M30 26.4c2.4-1.4 5.2-1.2 7 .6-1.8 1.8-5 1.8-7-.6Z" fill="#4A4038"/>' +
    '<path d="M30 30c2.2-1.2 4.6-1 6.2.6-1.6 1.6-4.6 1.6-6.2-.6Z" fill="#5C5048"/>' +
    dot(46, 35.4, 1.4, C.red) + dot(17, 36.4, 1.3, C.red),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 蒜蓉青菜 */
ART.greens = '<svg viewBox="0 0 64 64">' +
  dg('greens', { sA: '#6FA84A', sB: '#487A2C' }) +
  sh('greens', 49, 21) +
  plateTop('greens',
    leaf(22, 32, 9, 15, C.green, -14) + leaf(32, 30.4, 9, 16, '#5E9C3E', 6) +
    leaf(42, 32.4, 8, 14, C.greenLo, 18) + leaf(32, 37.6, 8, 13, '#79B252', -6) +
    '<path d="M27 24c1.4 2 2 4.4 1.8 6.8M32 22.6c1 2.4 1.2 4.8.6 7.2M37 24.6c1.2 2 1.6 4.2 1.2 6.4" stroke="#A8CF82" stroke-width="1.2" fill="none" stroke-linecap="round"/>' +
    dot(18.4, 38.4, 1.2, '#F0E2C0') + dot(46.4, 26.4, 1.2, '#F0E2C0'),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 地三鲜：茄子 + 土豆 + 青椒 */
ART.eggplant = '<svg viewBox="0 0 64 64">' +
  dg('eggplant', { sA: '#8A5A9E', sB: '#5F3A70' }) +
  sh('eggplant', 49, 21) +
  plateTop('eggplant',
    '<path d="M17 34c-1.6-4.4 1-8.6 5.4-9.6 4.6-1 8.4 1.6 8.6 5.6.2 3.6-3.4 6.4-8 6.4-2.6 0-5.4-.8-6-2.4Z" fill="#6C4A80"/>' +
    '<path d="M19 31.6c-1-2.6.6-5 3.4-5.6" stroke="#9573A8" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
    '<path d="M30 26.6c1.6-1.2 3.8-1 4.8.6-1.2 1.8-3.6 1.8-4.8-.6Z" fill="#4A4038"/>' +
    '<rect x="33" y="31" width="7.4" height="5" rx="1.3" fill="#E0B24A" transform="rotate(-8 36.7 33.5)"/>' +
    '<rect x="33" y="31" width="7.4" height="1.8" rx=".9" fill="#F0C96E" transform="rotate(-8 36.7 31.9)"/>' +
    '<rect x="42" y="26.6" width="6.4" height="5" rx="1.3" fill="#4C9440" transform="rotate(14 45.2 29.1)"/>' +
    '<rect x="20" y="36.4" width="6.6" height="4.6" rx="1.2" fill="#D9973E" transform="rotate(10 23.3 38.7)"/>' +
    dot(45.6, 35.4, 1.4, C.red),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 番茄炒蛋 */
ART.tomatoegg = '<svg viewBox="0 0 64 64">' +
  dg('tomatoegg', { sA: '#E2603A', sB: '#B8401F' }) +
  sh('tomatoegg', 49, 21) +
  plateTop('tomatoegg',
    '<path d="M17 30c2.4-2.6 6.4-2 8 .8-2.2 2.8-6.4 2.6-8-.8Z" fill="' + C.red + '"/>' +
    '<path d="M18.4 30.2c1.4-.8 2.8-.6 3.8.6" stroke="#E8836A" stroke-width="1.1" fill="none" stroke-linecap="round"/>' +
    '<path d="M30 32.4c2.6-2.4 6.6-1.8 8 .8-2.2 2.6-6.4 2.4-8-.8Z" fill="' + C.redLo + '"/>' +
    '<path d="M20 35.4c2.4-2.2 6-1.8 7.4.6-2 2.4-5.8 2.2-7.4-.6Z" fill="' + C.yolk + '"/>' +
    '<path d="M39 26.6c2.2-2 5.6-1.6 6.8.6-1.8 2-5 1.8-6.8-.6Z" fill="' + C.yolkLo + '"/>' +
    '<path d="M36 34.6c2.2-1.8 5.2-1.4 6.4.6-1.6 1.8-4.8 1.6-6.4-.6Z" fill="' + C.yolk + '"/>' +
    dot(29.4, 26.4, 1.4, C.scallion) + dot(45.4, 32.4, 1.3, C.scallion),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 宫保鸡丁 */
ART.gongbao = '<svg viewBox="0 0 64 64">' +
  dg('gongbao', { sA: '#C8763A', sB: '#9A5220' }) +
  sh('gongbao', 49, 21) +
  plateTop('gongbao',
    dice(21, 29.4, 5.4, '#E0A24E', -12) + dice(32.4, 26.6, 5, '#E8B45E', 10) +
    dice(43, 30.4, 5.2, '#D89A46', -8) + dice(26.4, 36.4, 5, '#E6AE58', 14) +
    dice(38.4, 37.4, 5, '#D89A46', -14) +
    '<ellipse cx="32" cy="32.4" rx="2" ry="1.4" fill="#D9A05C"/>' +
    dot(19, 35.4, 1.5, C.red) + dot(45.4, 24.6, 1.4, C.red) +
    '<ellipse cx="28.4" cy="33.4" rx="2.2" ry="1.4" fill="#C98A46" transform="rotate(-18 28.4 33.4)"/>' +
    '<ellipse cx="40.4" cy="33" rx="2.2" ry="1.4" fill="#C98A46" transform="rotate(16 40.4 33)"/>' +
    dot(23, 25.4, 1.4, C.green) + dot(42.4, 40.4, 1.4, C.green),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 红烧肉 / 糖醋里脊：油亮的褐红块 */
ART.braised = '<svg viewBox="0 0 64 64">' +
  dg('braised', { sA: '#A0522D', sB: '#71351A' }) +
  sh('braised', 49, 21) +
  plateTop('braised',
    '<rect x="16" y="27.6" width="8.4" height="6.4" rx="2" fill="#8E3F1F" transform="rotate(-8 20.2 30.8)"/>' +
    '<rect x="17.4" y="28.8" width="5.6" height="2" rx="1" fill="#B4603A" transform="rotate(-8 20.2 29.8)"/>' +
    '<rect x="26" y="25.4" width="8" height="6" rx="2" fill="#9E4A26" transform="rotate(10 30 28.4)"/>' +
    '<rect x="27.4" y="26.4" width="5.2" height="1.9" rx=".95" fill="#C06C42" transform="rotate(10 30 27.4)"/>' +
    '<rect x="35" y="30.4" width="8.6" height="6.4" rx="2" fill="#8E3F1F" transform="rotate(-10 39.3 33.6)"/>' +
    '<rect x="36.4" y="31.4" width="5.6" height="2" rx="1" fill="#B4603A" transform="rotate(-10 39.3 32.4)"/>' +
    '<path d="M30 22.6c1.6-1.6 4-1.4 5 .4-1.4 1.8-4 1.8-5-.4Z" fill="#5E7A3E"/>' +
    dot(45.4, 26.4, 1.3, C.scallion),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 青椒肉丝 / 鱼香肉丝 */
ART.shredded = '<svg viewBox="0 0 64 64">' +
  dg('shredded', { sA: '#C97A42', sB: '#9C5524' }) +
  sh('shredded', 49, 21) +
  plateTop('shredded',
    '<path d="M17 31c4-2.4 8.4-2 11 .6" stroke="#E2A878" stroke-width="3.4" stroke-linecap="round" fill="none"/>' +
    '<path d="M27 26.6c4-2.4 8.4-2 11 .6" stroke="#EDB684" stroke-width="3.2" stroke-linecap="round" fill="none"/>' +
    '<path d="M36 32.4c4-2.4 8.4-2 11 .6" stroke="#E2A878" stroke-width="3.2" stroke-linecap="round" fill="none"/>' +
    '<path d="M21 36.4c3.4-2 7-1.8 9.4.4" stroke="#D89A64" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    '<path d="M16 25.4c1.8-1.6 4.4-1.4 5.6.4-1.4 1.8-4.2 1.8-5.6-.4Z" fill="#4C9440"/>' +
    '<path d="M30 34.4c1.8-1.6 4.4-1.4 5.6.4-1.4 1.8-4.2 1.8-5.6-.4Z" fill="#4C9440"/>' +
    '<path d="M43 26c1.8-1.6 4.4-1.4 5.6.4-1.4 1.8-4.2 1.8-5.6-.4Z" fill="#3F8A3A"/>' +
    '<path d="M40 36.6c1.6-1.4 4-1.2 5 .4-1.2 1.6-4 1.6-5-.4Z" fill="' + C.red + '"/>' +
    dot(24.4, 30.4, 1.4, C.scallion) + dot(44.4, 32.4, 1.3, C.scallion),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 肥牛卷 / 羊肉卷 */
ART.beefslices = '<svg viewBox="0 0 64 64">' +
  dg('beefslices', { sA: '#C88A78', sB: '#9E5644' }) +
  sh('beefslices', 49, 21) +
  plateTop('beefslices',
    '<ellipse cx="24" cy="32" rx="7" ry="4.4" fill="#E3A898" transform="rotate(-10 24 32)"/>' +
    '<ellipse cx="24" cy="31.2" rx="5" ry="2.6" fill="#F2C6B6" transform="rotate(-10 24 31.2)"/>' +
    '<ellipse cx="40" cy="31.4" rx="6.6" ry="4.2" fill="#DA9C88" transform="rotate(12 40 31.4)"/>' +
    '<ellipse cx="40" cy="30.6" rx="4.6" ry="2.4" fill="#EDBAAA" transform="rotate(12 40 30.6)"/>' +
    '<ellipse cx="32" cy="38.4" rx="6.4" ry="4" fill="#E0A492" transform="rotate(-6 32 38.4)"/>' +
    '<ellipse cx="32" cy="37.6" rx="4.4" ry="2.2" fill="#F0C0AE" transform="rotate(-6 32 37.6)"/>' +
    dot(18, 38.4, 1.4, C.scallion) + dot(46, 35.4, 1.3, C.scallion),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 天妇罗 */
ART.tempura = '<svg viewBox="0 0 64 64">' +
  dg('tempura', { sA: '#E0A856', sB: '#B87B2C' }) +
  sh('tempura', 49, 21) +
  plateTop('tempura',
    '<path d="M19 34c-.6-4.4 1.6-8 5.4-8.6 3.6-.6 6.4 1.8 6.8 5.4.4 3.6-2.6 6.4-6.6 6.4-2.6 0-5.2-1.2-5.6-3.2Z" fill="#E0A856"/>' +
    '<path d="M21 31.4c-.2-2.4 1-3.8 3-4.2" stroke="#F0C682" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '<path d="M30 26.4c1.8-1.8 4.6-1.8 6.2 0-1.4 2.2-4.6 2.2-6.2 0Z" fill="#D69742"/>' +
    '<path d="M37 34.4c-.4-3.8 1.4-6.8 4.6-7.2 3-.4 5.4 1.8 5.6 4.8.2 3-2.4 5.4-6 5.4-2.2 0-4-1-4.2-3Z" fill="#E0A856"/>' +
    '<path d="M39 32c-.2-1.8.8-3 2.4-3.4" stroke="#F0C682" stroke-width="1.2" fill="none" stroke-linecap="round"/>' +
    '<path d="M27 38.4c1.6-1.6 4.2-1.4 5.4.4-1.2 1.8-4 1.8-5.4-.4Z" fill="#D69742"/>',
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 烤串拼盘 */
ART.skewer = '<svg viewBox="0 0 64 64">' +
  dg('skewer', { sA: '#B07C4E', sB: '#8A5A31' }) +
  sh('skewer', 50, 21) +
  '<rect x="9" y="20" width="46" height="32" rx="5" fill="#8A5A31"/>' +
  '<rect x="9" y="20" width="46" height="32" rx="5" fill="url(#skewer_bowl)" opacity=".3"/>' +
  '<rect x="11" y="22" width="42" height="28" rx="3.5" fill="#A97544"/>' +
  skewer(22, 28, -8, 26, [{ s: 5, c: '#B4603A' }, { s: 5, c: '#D08A44' }, { s: 5, c: '#B4603A' }]) +
  skewer(42, 32, 8, 26, [{ s: 5, c: '#C87A3C' }, { s: 5, c: '#B4603A' }, { s: 5, c: '#D08A44' }]) +
  skewer(32, 41, 0, 28, [{ s: 5, c: '#8E3F1F' }, { s: 5, c: '#B4603A' }, { s: 5, c: '#8E3F1F' }]) +
  '</svg>';

/* 关东煮 */
ART.guandong = '<svg viewBox="0 0 64 64">' +
  dg('guandong', { sA: '#E2CFA4', sB: '#BCA173' }) +
  sh('guandong', 53, 21) +
  steam2(30, 15.5) +
  '<path d="M13 30h38v13c0 6.4-8.5 10-19 10s-19-3.6-19-10Z" fill="#D9CDB4"/>' +
  '<path d="M38 30.2c0 10-3.4 15.4-7.6 17.4 8.6-1.4 12.6-7 12.6-17.4Z" fill="#000" opacity=".08"/>' +
  '<ellipse cx="32" cy="30" rx="19" ry="5.6" fill="#EDE3CE"/>' +
  '<ellipse cx="32" cy="30" rx="16.6" ry="4.4" fill="#E2CFA4"/>' +
  '<g clip-path="url(#guandong_c)">' +
    '<ellipse cx="24" cy="29" rx="4.4" ry="3" fill="#E8C98E"/>' +
    '<ellipse cx="40" cy="29.6" rx="4" ry="2.8" fill="#F0D8A6"/>' +
    '<path d="M31.6 26c1.6-1.4 4-1.2 5.2.4-1.2 1.6-3.8 1.6-5.2-.4Z" fill="#C95A46"/>' +
    '<ellipse cx="19" cy="31.6" rx="3.4" ry="2.4" fill="#F0D8A6"/>' +
  '</g>' +
  '</svg>';

/* 芝士薯条：红盒 */
ART.fries = '<svg viewBox="0 0 64 64">' +
  dg('fries', { sA: '#E0A856', sB: '#B87B2C' }) +
  sh('fries', 52, 18) +
  '<rect x="18" y="18" width="5" height="26" rx="2" fill="#E8B04A" transform="rotate(-8 20.5 31)"/>' +
  '<rect x="25" y="15" width="5" height="28" rx="2" fill="#F0BC58" transform="rotate(-2 27.5 29)"/>' +
  '<rect x="32" y="14" width="5" height="29" rx="2" fill="#E8B04A" transform="rotate(4 34.5 28.5)"/>' +
  '<rect x="39" y="17" width="5" height="27" rx="2" fill="#F0BC58" transform="rotate(9 41.5 30.5)"/>' +
  '<path d="M15 27h34l-3.6 25c-.2 1.5-1.5 2.6-3 2.6H21.6c-1.5 0-2.8-1.1-3-2.6Z" fill="#C93A22"/>' +
  '<path d="M15 27h34l-.8 5.4H15.8Z" fill="#DE5034"/>' +
  '<ellipse cx="32" cy="33" rx="8" ry="3" fill="#F2D08A" opacity=".55"/>' +
  '<path d="M22 38c3-1.4 6-.6 7.6 1.4" stroke="#F2D08A" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".7"/>' +
  '</svg>';

/* 卤蛋 / 茶叶蛋：切半 */
ART.egg = '<svg viewBox="0 0 64 64">' +
  dg('egg', { sA: '#F3E4C4', sB: '#D3BC90' }) +
  sh('egg', 50, 17) +
  plateTop('egg',
    '<path d="M14 31c0-4.4 3.6-8 8-8s8 3.6 8 8-3.6 8-8 8-8-3.6-8-8Z" fill="#F6ECD6"/>' +
    '<path d="M14 31c0-4.4 3.6-8 8-8v16c-4.4 0-8-3.6-8-8Z" fill="#E4D3B2"/>' +
    '<ellipse cx="22" cy="31" rx="4.4" ry="4.6" fill="' + C.yolk + '"/>' +
    '<ellipse cx="21" cy="29.6" rx="2" ry="2" fill="#FCE08A" opacity=".8"/>' +
    '<path d="M36 27c0-3.6 2.8-6.4 6.4-6.4s6.4 2.8 6.4 6.4-2.8 6.4-6.4 6.4-6.4-2.8-6.4-6.4Z" fill="#F6ECD6"/>' +
    '<path d="M36 27c0-3.6 2.8-6.4 6.4-6.4v12.8c-3.6 0-6.4-2.8-6.4-6.4Z" fill="#E4D3B2"/>' +
    '<ellipse cx="42.4" cy="27" rx="3.4" ry="3.6" fill="' + C.yolkLo + '"/>' +
    '<path d="M15 38.4c3-1 6-.8 8.4.8" stroke="#B08A55" stroke-width="1.2" fill="none" stroke-linecap="round" opacity=".6"/>',
    C.ceramic, '#FBF8EF', 20, 9, 37) +
  '</svg>';

/* 溏心蛋 */
ART.softegg = '<svg viewBox="0 0 64 64">' +
  dg('softegg', { sA: '#FFFDF4', sB: '#EFE2C6' }) +
  sh('softegg', 49, 18) +
  plateTop('softegg',
    '<path d="M18 32c0-5 4.2-9 9.4-9s9.4 4 9.4 9-4.2 8.4-9.4 8.4S18 37 18 32Z" fill="#FFFDF4"/>' +
    '<path d="M18 32c0-5 4.2-9 9.4-9v17.4C22.2 40.4 18 37 18 32Z" fill="#F0E4C8"/>' +
    '<ellipse cx="27.4" cy="32" rx="4.8" ry="4.6" fill="#E8A22C"/>' +
    '<ellipse cx="27.4" cy="32" rx="3" ry="2.8" fill="#F5C248"/>' +
    '<ellipse cx="26.4" cy="30.8" rx="1.4" ry="1.1" fill="#FBE396" opacity=".9"/>' +
    '<path d="M38 28.6c0-4 3.4-7.2 7.6-7.2S53.2 24.6 53.2 28.6 49.8 35.6 45.6 35.6 38 32.6 38 28.6Z" fill="#FFFDF4"/>' +
    '<path d="M38 28.6c0-4 3.4-7.2 7.6-7.2v14.2c-4.2 0-7.6-3.2-7.6-7Z" fill="#F0E4C8"/>' +
    '<ellipse cx="45.6" cy="28.6" rx="3.8" ry="3.6" fill="#E8A22C"/>' +
    '<ellipse cx="45.6" cy="28.6" rx="2.3" ry="2.2" fill="#F5C248"/>',
    C.slate, C.slateHi, 21, 9.4, 37) +
  '</svg>';

/* 毛豆 */
ART.edamame = '<svg viewBox="0 0 64 64">' +
  dg('edamame', { sA: '#7FB04C', sB: '#4E7C2C' }) +
  sh('edamame', 49, 20) +
  bowlTop('edamame', '#8FBE58', '#5C8C34',
    '<path d="M16 31c1.6-4 5.4-5.6 7.6-3.6 2.2 2 1 5.6-1.6 7.6-2.4 1.8-6.6 0-6-4Z" fill="#6FA83E"/>' +
    '<path d="M28 27.4c1.8-3.8 5.6-5 7.6-2.8 2 2.2.6 5.8-2.2 7.4-2.6 1.6-6.4-.6-5.4-4.6Z" fill="#7FB04C"/>' +
    '<path d="M39 29c1.8-3.8 5.6-5 7.6-2.8 2 2.2.6 5.8-2.2 7.4-2.6 1.6-6.4-.6-5.4-4.6Z" fill="#6FA83E"/>' +
    '<path d="M22 37c1.6-3.4 5-4.6 6.8-2.6 1.8 2 .6 5.2-2 6.6-2.2 1.4-5.6-.6-4.8-4Z" fill="#84B850"/>' +
    dot(19.6, 30.4, 1.2, '#B6D68C') + dot(32, 26.4, 1.2, '#B6D68C') + dot(43, 28, 1.2, '#B6D68C')) +
  '</svg>';

/* 酱香饼 */
ART.bing = '<svg viewBox="0 0 64 64">' +
  dg('bing', { sA: '#DDA653', sB: '#B0792B' }) +
  sh('bing', 50, 20) +
  '<ellipse cx="32" cy="36" rx="22" ry="10" fill="#E8C182"/>' +
  '<ellipse cx="32" cy="34.4" rx="20" ry="8.6" fill="#EFC078"/>' +
  '<ellipse cx="32" cy="34" rx="19" ry="7.6" fill="#F2C87E"/>' +
  '<path d="M18 32.4c3-2 6-1.6 8.4.6" stroke="#C98A3E" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>' +
  '<path d="M27 28c3-2 6-1.6 8.4.6" stroke="#C98A3E" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>' +
  '<path d="M37 31.4c3-2 6-1.6 8.4.6" stroke="#C98A3E" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>' +
  '<ellipse cx="25" cy="30" rx="2.4" ry="1.4" fill="#8E5A2A" opacity=".7"/>' +
  '<ellipse cx="36" cy="34" rx="2.2" ry="1.3" fill="#8E5A2A" opacity=".6"/>' +
  '</svg>';

/* 油条：两根金黄长条，斜搁在盘上 */
ART.youtiao = '<svg viewBox="0 0 64 64">' +
  dg('youtiao', { sA: '#E3A44E', sB: '#B87A22' }) +
  sh('youtiao', 50, 20) +
  plateTop('youtiao',
    '<path d="M15 40c0-2 2-3 4-3.4l18-5c2.2-.6 4 .6 4.4 2.6.4 2-1.2 3.8-3.4 4.4l-18 5c-2.2.6-5-.6-5-3.6Z" fill="#E3A44E"/>' +
    '<path d="M17.4 38.4l18-5c1-.3 2 .1 2.6.9" stroke="#F4C88A" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
    '<path d="M22 46c0-2 2-3 4-3.4l18-5c2.2-.6 4 .6 4.4 2.6.4 2-1.2 3.8-3.4 4.4l-18 5c-2.2.6-5-.6-5-3.6Z" fill="#EBAE58"/>' +
    '<path d="M24.4 44.4l18-5c1-.3 2 .1 2.6.9" stroke="#F8D49A" stroke-width="1.5" fill="none" stroke-linecap="round"/>' +
    '<circle cx="24" cy="38" r=".9" fill="#C8871F"/><circle cx="31" cy="35.6" r=".9" fill="#C8871F"/>' +
    '<circle cx="31" cy="44" r=".9" fill="#C8871F"/><circle cx="38.6" cy="41.4" r=".8" fill="#C8871F"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* 香煎鱼排 */
ART.fish = '<svg viewBox="0 0 64 64">' +
  dg('fish', { sA: '#E8C88E', sB: '#C4A063' }) +
  sh('fish', 49, 21) +
  plateTop('fish',
    '<path d="M16 33c0-4.4 4.4-7.4 11-7.4s11 3 11 7.4-4.4 7.4-11 7.4-11-3-11-7.4Z" fill="#EFD3A2"/>' +
    '<path d="M16 33c0-4.4 4.4-7.4 11-7.4v14.8c-6.6 0-11-3-11-7.4Z" fill="#E2C288"/>' +
    '<path d="M19 30.4c2-1.4 4.4-1.4 6.2 0" stroke="#D3AC6C" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '<path d="M19 35.4c2-1.4 4.4-1.4 6.2 0" stroke="#D3AC6C" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="33" cy="31" rx="3.4" ry="3" fill="#F3DCB0"/>' +
    '<circle cx="43.6" cy="26.4" r="3.4" fill="#F0D044"/>' +
    '<circle cx="43.6" cy="26.4" r="2.2" fill="#FBE89A"/>' +
    leaf(22, 39.4, 5, 7, C.green, 10),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 虾仁滑蛋 */
ART.shrimp = '<svg viewBox="0 0 64 64">' +
  dg('shrimp', { sA: '#F2DC9E', sB: '#D3B468' }) +
  sh('shrimp', 49, 21) +
  plateTop('shrimp',
    '<path d="M17 32c2.4-3.6 6.6-4.4 9.4-1.8 2.8 2.6 1 6.8-2.6 8.4-3.4 1.6-7.6-.4-6.8-6.6Z" fill="#EE8E6A"/>' +
    '<path d="M19.6 31c1.4-1.6 3.4-2 4.8-.8" stroke="#F8C0A4" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '<path d="M32 28.6c2.4-3.6 6.6-4.4 9.4-1.8 2.8 2.6 1 6.8-2.6 8.4-3.4 1.6-7.6-.4-6.8-6.6Z" fill="#F29E7C" transform="rotate(12 36.7 31.8)"/>' +
    '<path d="M34.6 27.6c1.4-1.6 3.4-2 4.8-.8" stroke="#F8C8AE" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '<path d="M22 38c2.6-2 6.6-1.6 8.6.8-2.2 2.4-6.4 2.2-8.6-.8Z" fill="' + C.yolk + '"/>' +
    '<path d="M38 37c2.4-1.8 6-1.4 7.8.8-2 2.2-5.8 2-7.8-.8Z" fill="' + C.yolkLo + '"/>' +
    dot(30, 34.4, 1.3, C.scallion),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 炸鸡 */
ART.chicken = '<svg viewBox="0 0 64 64">' +
  dg('chicken', { sA: '#E0A24E', sB: '#B4711F' }) +
  sh('chicken', 49, 21) +
  plateTop('chicken',
    '<path d="M17 33c-.8-4.6 2-8.4 6.4-8.6 4.2-.2 7 3 7 7.2 0 4.4-3.2 7.6-7.4 7.6-3.2 0-5.6-2.6-6-6.2Z" fill="#E0A24E"/>' +
    '<path d="M19.4 30.6c-.4-2.4 1-4 3-4.4" stroke="#F2C078" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '<path d="M30 28c2.4-3.6 6.8-4.4 9.6-1.6 2.8 2.8 1 7-2.6 8.6-3.4 1.6-7.8-.6-7-7Z" fill="#EBAE58" transform="rotate(-14 34.8 31.5)"/>' +
    '<path d="M32.4 26.6c1.4-1.6 3.4-2 4.8-.8" stroke="#F6CE8E" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
    '<path d="M20 38c2.6-1.8 6-1.4 7.8.8-2.2 2.2-6 2-7.8-.8Z" fill="#D08C32"/>' +
    '<path d="M40 37c2.4-1.8 5.6-1.4 7.4.8-2 2.2-5.6 2-7.4-.8Z" fill="#D08C32"/>',
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 牛肉（兜底） */
ART.beef = '<svg viewBox="0 0 64 64">' +
  dg('beef', { sA: '#B0573C', sB: '#83361F' }) +
  sh('beef', 49, 21) +
  plateTop('beef',
    '<ellipse cx="24" cy="31.4" rx="6.6" ry="4" fill="#9E4526" transform="rotate(-12 24 31.4)"/>' +
    '<ellipse cx="24" cy="30.6" rx="4.6" ry="2.2" fill="#BE6640" transform="rotate(-12 24 30.6)"/>' +
    '<ellipse cx="41" cy="30.6" rx="6" ry="3.6" fill="#9E4526" transform="rotate(14 41 30.6)"/>' +
    '<ellipse cx="41" cy="29.9" rx="4.2" ry="2" fill="#BE6640" transform="rotate(14 41 29.9)"/>' +
    '<ellipse cx="32" cy="37.4" rx="5.6" ry="3.4" fill="#8E3B1F" transform="rotate(-6 32 37.4)"/>' +
    dot(18, 37.4, 1.4, C.scallion) + dot(46, 35.4, 1.3, C.scallion),
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 沙拉 */
ART.salad = '<svg viewBox="0 0 64 64">' +
  dg('salad', { sA: '#7BAE4E', sB: '#4E7A2E' }) +
  sh('salad', 48.4, 20) +
  bowlTop('salad', '#7BAE4E', '#4E7A2E',
    leaf(23, 30, 9, 14, '#6FA83E', -14) + leaf(33, 27.6, 9, 15, '#84BA56', 6) +
    leaf(42, 32, 8, 13, '#5F9634', 18) + leaf(31, 36.6, 8, 13, '#79B252', -8) +
    '<circle cx="20.4" cy="35.4" r="2.6" fill="#D6493A"/>' +
    '<circle cx="44.4" cy="26.4" r="2.4" fill="#D6493A"/>' +
    '<circle cx="36" cy="33.4" r="2.2" fill="#F0C43C"/>' +
    '<circle cx="27" cy="39" r="2.1" fill="#F0C43C"/>' +
    '<ellipse cx="33" cy="24" rx="3.4" ry="2.4" fill="#F2E3C4"/>' +
    dot(19.4, 27.4, 1.3, C.scallion)) +
  '</svg>';

/* 配菜盘（麻辣烫/火锅的配菜） */
ART.potside = '<svg viewBox="0 0 64 64">' +
  dg('potside', { sA: '#E8DDBE', sB: '#C4B694' }) +
  sh('potside', 49, 20) +
  plateTop('potside',
    '<ellipse cx="24" cy="31.4" rx="6" ry="4" fill="#E6D8A6" transform="rotate(-12 24 31.4)"/>' +
    '<ellipse cx="24" cy="30.6" rx="4.2" ry="2.2" fill="#F2E6BC" transform="rotate(-12 24 30.6)"/>' +
    '<path d="M33 27.4c2.6-1.8 5.8-1.4 7.4.6-2 2.4-6 2.2-7.4-.6Z" fill="#F4EEE0"/>' +
    '<path d="M33 27.4c2.6-1.8 5.8-1.4 7.4.6-2 2.4-6 2.2-7.4-.6Z" fill="#C9BC9A" opacity=".4"/>' +
    '<rect x="36" y="33" width="7" height="4.6" rx="1.2" fill="#FDFAF0" transform="rotate(-8 39.5 35.3)"/>' +
    '<ellipse cx="22" cy="38" rx="4" ry="2.8" fill="#8FBE58" transform="rotate(10 22 38)"/>' +
    dot(46.4, 28.4, 1.3, C.scallion),
    C.slate, C.slateHi, 22, 10, 36) +
  '</svg>';

/* 麻婆豆腐 */
ART.mapo = '<svg viewBox="0 0 64 64">' +
  dg('mapo', { sA: '#C7442A', sB: '#96200F' }) +
  sh('mapo', 49, 21) +
  plateTop('mapo',
    '<rect x="18" y="28" width="7" height="5.4" rx="1.1" fill="#F6EAD0" transform="rotate(-8 21.5 30.7)"/>' +
    '<rect x="28" y="26" width="6.6" height="5" rx="1" fill="#FBF3E2" transform="rotate(10 31.3 28.5)"/>' +
    '<rect x="36" y="30" width="7" height="5.4" rx="1.1" fill="#F6EAD0" transform="rotate(-10 39.5 32.7)"/>' +
    '<rect x="26" y="34" width="6.6" height="5" rx="1" fill="#F0E2C2" transform="rotate(6 29.3 36.5)"/>' +
    dot(24.4, 26.4, 1.3, C.scallion) + dot(45.4, 27.4, 1.3, C.red) +
    '<ellipse cx="33" cy="30" rx="3" ry="1.4" fill="#E0603E" opacity=".55"/>',
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 兜底：food 一盘家常菜 */
ART.food = '<svg viewBox="0 0 64 64">' +
  dg('food', { sA: C.broth, sB: C.brothLo }) +
  sh('food', 48.4, 20) +
  bowlTop('food', C.broth, C.brothLo,
    strands([[12, 30.4, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodleLo, 4.6, .8) +
    strands([[12, 29.4, 4.6, -3, 8.8, 1.8, 13, -0.6]], C.noodle, 2.8) +
    '<ellipse cx="22" cy="31" rx="5.6" ry="3.2" fill="' + C.beef + '" transform="rotate(-12 22 31)"/>' +
    '<ellipse cx="42" cy="30.6" rx="5" ry="2.9" fill="' + C.pork + '" transform="rotate(14 42 30.6)"/>' +
    dice(32, 25.6, 3.4, C.green, 10) + dice(30.4, 37, 3.4, C.red, -10) +
    dot(35.4, 32.4, 1.5, C.scallion) + dot(17.4, 33.4, 1.4, C.scallion) +
    leaf(45.4, 24.6, 4.6, 8, C.green, 16)) +
  '</svg>';

/* 兜底：soup 一碗清汤 */
ART.soup = '<svg viewBox="0 0 64 64">' +
  dg('soup', { sA: '#EFD8A8', sB: '#D3B375' }) +
  sh('soup', 48.4, 20) +
  steam2(30, 19) +
  bowlTop('soup', '#EFD8A8', '#D3B375',
    '<ellipse cx="25" cy="30.4" rx="4.4" ry="2.8" fill="#E0B05A" transform="rotate(-10 25 30.4)"/>' +
    '<path d="M34 27.6c2.4-1.4 5-1.2 6.8.6-2 1.8-5 1.8-6.8-.6Z" fill="#F0E2BE"/>' +
    dot(18.4, 33.4, 1.4, C.green) + dot(44.4, 30.4, 1.4, C.scallion)) +
  '</svg>';

/* 兜底：dessert 一块甜点 */
ART.dessert = '<svg viewBox="0 0 64 64">' +
  dg('dessert', { sA: '#E8B96A', sB: '#C98F3E' }) +
  sh('dessert', 49, 18) +
  plateTop('dessert',
    '<path d="M20 34h24v6.4c0 1.4-1.1 2.6-2.5 2.6h-19c-1.4 0-2.5-1.2-2.5-2.6Z" fill="#E8B96A"/>' +
    '<path d="M20 34h24v2.6c0 1.4-1.1 2.6-2.5 2.6h-19c-1.4 0-2.5-1.2-2.5-2.6Z" fill="#F6D793"/>' +
    '<path d="M22 34c1.6-2.6 3.4-3.6 5-3.6s3.4 1 5 3.6" stroke="#B33A22" stroke-width="2" fill="none" stroke-linecap="round"/>' +
    '<circle cx="32" cy="30.4" r="1.6" fill="#E8604A"/>',
    C.slate, C.slateHi, 21, 9.4, 38) +
  '</svg>';

/* 兜底：bakery 一个可颂 */
ART.bakery = '<svg viewBox="0 0 64 64">' +
  dg('bakery', { sA: '#E4A24E', sB: '#B4711F' }) +
  sh('bakery', 49, 19) +
  plateTop('bakery',
    '<path d="M16 36c0-7.4 7.2-12 16-12s16 4.6 16 12c0 3.4-3.6 5-8 5H24c-4.4 0-8-1.6-8-5Z" fill="#E4A24E"/>' +
    '<path d="M22 27.4c1.6 2.4 2 5 1.2 7.6M28 25.4c1.4 3 1.6 6.4.8 9.6M36 25.4c-.8 3.2-.6 6.6.8 9.6M42 27.4c-1.2 2.6-1.6 5.2-1.2 7.6" stroke="#C8871F" stroke-width="1.5" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="25" cy="29.4" rx="3" ry="1.4" fill="#F6CE8E" opacity=".8" transform="rotate(-16 25 29.4)"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* 兜底：bun 一个面包 */
ART.bun = '<svg viewBox="0 0 64 64">' +
  dg('bun', { sA: '#E8B36A', sB: '#C08A3E' }) +
  sh('bun', 49, 18) +
  plateTop('bun',
    '<path d="M16 36c0-6.6 7.2-11 16-11s16 4.4 16 11c0 3-3.6 4.6-8 4.6H24c-4.4 0-8-1.6-8-4.6Z" fill="#E8B36A"/>' +
    '<path d="M22 28.4c1.6 2.2 2 4.6 1.4 7M28 26.4c1.4 2.8 1.6 6 .8 9M36 26.4c-.8 3-.6 6.2.8 9M42 28.4c-1.4 2.2-1.8 4.6-1.4 7" stroke="#C88A3E" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="25" cy="30.4" rx="3" ry="1.4" fill="#F8DCA6" opacity=".8" transform="rotate(-16 25 30.4)"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* 兜底：wrap 一个卷 */
ART.wrap = '<svg viewBox="0 0 64 64">' +
  dg('wrap', { sA: '#E5C08A', sB: '#BC9154' }) +
  sh('wrap', 49, 20) +
  plateTop('wrap',
    '<path d="M18 36c0-5.4 6.4-9.4 14-9.4s14 4 14 9.4c0 2.6-6.4 4.4-14 4.4s-14-1.8-14-4.4Z" fill="#E5C08A"/>' +
    '<path d="M18 34.6c3.4-2.6 7-2 9.6.6 2.6-2.6 6.2-3.2 9.6-.6 2.8-2.2 6.4-2.4 8.8.4-3.4 2.4-6.4 2.2-8.8.8-2.6 1.6-6 1.2-8.8-1.2-2.6 1.4-5.6 1.2-8.8-1" fill="#F2DCB4"/>' +
    '<path d="M23 32.4c2.4-1.6 5-1.4 6.8.4" stroke="#D8A85C" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
    '<path d="M33 31.4c2.2-1.4 4.6-1.2 6.2.4" stroke="#D8A85C" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
    '<rect x="27" y="33.4" width="3.4" height="2.6" rx=".8" fill="#D6493A" transform="rotate(-8 28.7 34.7)"/>' +
    '<rect x="36" y="32.4" width="3.4" height="2.6" rx=".8" fill="#6FA83E" transform="rotate(10 37.7 33.7)"/>',
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* ============================================================
   七、甜品
   ============================================================ */

/* 芒果西米露：玻璃杯 + 芒果丁 + 西米 */
ART.mangoSago = '<svg viewBox="0 0 64 64">' +
  dg('mangoSago', { sA: '#F4C05A', sB: '#D28A24' }) +
  sh('mangoSago', 57, 14) +
  glassTall('mangoSago', '#F6CE6E', '#E3A63A', { top: 12, bot: 57, hw: 13, liqTop: 19 }) +
  '<g clip-path="url(#mangoSago_c)">' +
    '<rect x="22" y="24" width="5" height="4.4" rx="1" fill="#F0A93C" transform="rotate(-12 24.5 26.2)"/>' +
    '<rect x="32" y="30" width="5" height="4.4" rx="1" fill="#E89330" transform="rotate(10 34.5 32.2)"/>' +
    '<rect x="39" y="22" width="4.4" height="4" rx="1" fill="#F5B748" transform="rotate(8 41.2 24)"/>' +
    '<rect x="26" y="38" width="4.6" height="4" rx="1" fill="#EE9C33" transform="rotate(-8 28.3 40)"/>' +
    '<circle cx="19.4" cy="34" r="1.6" fill="#FFF6DC"/>' +
    '<circle cx="35.4" cy="24.4" r="1.6" fill="#FFF6DC"/>' +
    '<circle cx="43" cy="36" r="1.6" fill="#FFF6DC"/>' +
    '<circle cx="31" cy="44" r="1.5" fill="#FFF6DC"/>' +
    '<circle cx="24.4" cy="45" r="1.4" fill="#FFF6DC"/>' +
  '</g>' +
  '<path d="M22 12h20v2.4H22Z" fill="#D8C49E"/>' +
  '</svg>';

/* 芒果班戟：折起的薄饼 + 芒果 */
ART.mangoPancake = '<svg viewBox="0 0 64 64">' +
  dg('mangoPancake', { sA: '#F6D89A', sB: '#D3AC5E' }) +
  sh('mangoPancake', 49, 20) +
  plateTop('mangoPancake',
    '<path d="M14 36c0-5.4 8-9.4 18-9.4s18 4 18 9.4c0 2.8-8 4.8-18 4.8s-18-2-18-4.8Z" fill="#F2CE84"/>' +
    '<path d="M14 34.6c2.4-3 6-4.4 9.4-3.4 2.6-2.6 6.6-2.6 9.4-.4 3-2 6.8-1.4 9.2 1 2.6-1.4 6-.8 8 1.4-3 2.6-6.4 2.4-9 .4-2.8 1.6-6.4 1-9-.8-3 1.4-6.6 1-9.4-.6-2.2 2-5 2.4-7.6 1.4Z" fill="#FBE7BC"/>' +
    '<rect x="24" y="31" width="7" height="4.4" rx="1" fill="#F0A93C" transform="rotate(-8 27.5 33.2)"/>' +
    '<rect x="35" y="30" width="6.4" height="4" rx="1" fill="#F7BC52" transform="rotate(12 38.2 32)"/>' +
    '<rect x="30" y="34" width="6.4" height="4" rx="1" fill="#E89330" transform="rotate(4 33.2 36)"/>',
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 布丁：焦糖布丁 */
ART.pudding = '<svg viewBox="0 0 64 64">' +
  dg('pudding', { sA: '#F0CE74', sB: '#CE9E34' }) +
  sh('pudding', 51, 17) +
  '<path d="M17 30h30v11c0 7-6.6 10-15 10s-15-3-15-10Z" fill="#E8CE9E"/>' +
  '<path d="M40 30.2c0 8.6-3 13.4-7 15.2 8-1.2 12.2-6.6 12.2-15.2Z" fill="#000" opacity=".08"/>' +
  '<path d="M17 30h30v3.4c0 1.4-6.6 2.6-15 2.6s-15-1.2-15-2.6Z" fill="#F2DCB4"/>' +
  '<ellipse cx="32" cy="30" rx="15" ry="5" fill="#F7E8C4"/>' +
  '<ellipse cx="32" cy="29.6" rx="11" ry="3.4" fill="#D98A2E"/>' +
  '<ellipse cx="30" cy="28.8" rx="6" ry="1.8" fill="#F0B45C" opacity=".7"/>' +
  '</svg>';

/* 芋圆糖水：三色圆子 */
ART.tangyuan = '<svg viewBox="0 0 64 64">' +
  dg('tangyuan', { sA: '#E7D3AE', sB: '#C0A578' }) +
  sh('tangyuan', 48.4, 20) +
  steam2(30, 19.5, .4) +
  bowlTop('tangyuan', '#E7D3AE', '#C0A578',
    '<circle cx="22" cy="30" r="2.8" fill="#B08A5E"/>' +
    '<circle cx="22" cy="30" r="1.6" fill="#CBAB7C" opacity=".8"/>' +
    '<circle cx="32" cy="26.4" r="2.6" fill="#8A6A9E"/>' +
    '<circle cx="32" cy="26.4" r="1.4" fill="#A98BBE" opacity=".8"/>' +
    '<circle cx="41.6" cy="30.4" r="2.8" fill="#E0A93C"/>' +
    '<circle cx="41.6" cy="30.4" r="1.6" fill="#F0C46E" opacity=".8"/>' +
    '<circle cx="26" cy="36.6" r="2.6" fill="#E8E0CE"/>' +
    '<circle cx="26" cy="36.6" r="1.4" fill="#F6F1E4" opacity=".8"/>' +
    '<circle cx="36.6" cy="36" r="2.6" fill="#8A6A9E"/>' +
    '<circle cx="18.4" cy="36" r="2.2" fill="#B08A5E"/>' +
    dot(32, 31.4, 1.2, '#E8A93C')) +
  '</svg>';

/* 冰粉 */
ART.bingfen = '<svg viewBox="0 0 64 64">' +
  dg('bingfen', { sA: '#D8C48E', sB: '#A88A52' }) +
  sh('bingfen', 57, 14) +
  glassTall('bingfen', '#D9C793', '#B99B5E', { top: 12, bot: 57, hw: 13, liqTop: 22 }) +
  '<g clip-path="url(#bingfen_c)">' +
    '<rect x="20" y="26" width="9" height="3.4" rx="1.7" fill="#6E4526" opacity=".85"/>' +
    '<rect x="34" y="32" width="9" height="3.4" rx="1.7" fill="#6E4526" opacity=".85"/>' +
    '<rect x="22" y="39" width="8" height="3.2" rx="1.6" fill="#7E5230" opacity=".8"/>' +
    '<ellipse cx="38" cy="24" rx="5" ry="3" fill="#F0E6C8" opacity=".8"/>' +
    '<circle cx="27" cy="24" r="1.4" fill="#F0E6C8" opacity=".8"/>' +
  '</g>' +
  '</svg>';

/* 蛋糕 / 桂花糖糕 / 千层：切一块 */
ART.cake = '<svg viewBox="0 0 64 64">' +
  dg('cake', { sA: '#F2D89A', sB: '#D4B468' }) +
  sh('cake', 50, 19) +
  plateTop('cake',
    '<path d="M15 32h20v8c0 1.4-1.1 2.6-2.5 2.6h-15c-1.4 0-2.5-1.2-2.5-2.6Z" fill="#F0D493"/>' +
    '<path d="M15 32h20v2.8c0 1.4-1.1 2.6-2.5 2.6h-15c-1.4 0-2.5-1.2-2.5-2.6Z" fill="#F8E7B8"/>' +
    '<path d="M15 32h20v1.5H15Z" fill="#FDF3D2"/>' +
    '<path d="M16.8 32c2.6-1 5.4-.6 7.6.8 2.4-1.6 5.2-1.8 7.8-.4" stroke="#E5A93C" stroke-width="1.5" fill="none" stroke-linecap="round"/>' +
    '<circle cx="20.6" cy="30.8" r="1.1" fill="#E8A93C"/><circle cx="27.4" cy="29.8" r=".9" fill="#E8A93C"/>' +
    '<circle cx="30.6" cy="31" r=".8" fill="#E8A93C"/>' +
    '<path d="M37 34.6h13.4v6.4c0 1.4-1 2.6-2.4 2.6h-8.6c-1.4 0-2.4-1.2-2.4-2.6Z" fill="#E8C57C"/>' +
    '<path d="M37 34.6h13.4v2.6c0 1.4-1 2.6-2.4 2.6h-8.6c-1.4 0-2.4-1.2-2.4-2.6Z" fill="#F3DCA0"/>' +
    '<path d="M38.6 34.6c2.4-1 5-.6 7 1 2.2-1.4 4.8-1.6 7.2-.4" stroke="#E0A236" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
    '<circle cx="42.4" cy="33.4" r="1" fill="#E8A93C"/><circle cx="49.4" cy="32.6" r=".9" fill="#E8A93C"/>',
    C.slate, C.slateHi, 22, 10, 38) +
  '</svg>';

/* 曲奇 / 司康 */
ART.cookie = '<svg viewBox="0 0 64 64">' +
  dg('cookie', { sA: '#E0AC60', sB: '#B87F2E' }) +
  sh('cookie', 49, 19) +
  plateTop('cookie',
    '<circle cx="23" cy="32" r="6" fill="#DDA256"/>' +
    '<circle cx="23" cy="32" r="4.6" fill="#EAB878"/>' +
    '<circle cx="21" cy="30.4" r="1" fill="#8E5A22"/><circle cx="25" cy="33.4" r=".9" fill="#8E5A22"/>' +
    '<circle cx="42" cy="30.6" r="5.4" fill="#D69A4C"/>' +
    '<circle cx="42" cy="30.6" r="4.1" fill="#E6B06E"/>' +
    '<circle cx="40.4" cy="29.4" r=".9" fill="#8E5A22"/><circle cx="43.6" cy="32" r=".8" fill="#8E5A22"/>' +
    '<circle cx="32" cy="38.6" r="5" fill="#DDA256"/>' +
    '<circle cx="32" cy="38.6" r="3.8" fill="#EAB878"/>' +
    '<circle cx="30.4" cy="37.6" r=".9" fill="#8E5A22"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* 可颂 / 肉桂卷 */
ART.croissant = '<svg viewBox="0 0 64 64">' +
  dg('croissant', { sA: '#E4A24E', sB: '#B4711F' }) +
  sh('croissant', 49, 19) +
  plateTop('croissant',
    '<path d="M16 36c0-7.4 7.2-12 16-12s16 4.6 16 12c0 3.4-3.6 5-8 5H24c-4.4 0-8-1.6-8-5Z" fill="#E4A24E"/>' +
    '<path d="M22 27.4c1.6 2.4 2 5 1.2 7.6M28 25.4c1.4 3 1.6 6.4.8 9.6M36 25.4c-.8 3.2-.6 6.6.8 9.6M42 27.4c-1.2 2.6-1.6 5.2-1.2 7.6" stroke="#C8871F" stroke-width="1.5" fill="none" stroke-linecap="round"/>' +
    '<ellipse cx="25" cy="29.4" rx="3" ry="1.4" fill="#F6CE8E" opacity=".8" transform="rotate(-16 25 29.4)"/>' +
    '<circle cx="32" cy="28.4" r="1.2" fill="#FFF3D8" opacity=".8"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* 贝果 */
ART.bagel = '<svg viewBox="0 0 64 64">' +
  dg('bagel', { sA: '#E0AC60', sB: '#B87F2E' }) +
  sh('bagel', 49, 19) +
  plateTop('bagel',
    '<ellipse cx="32" cy="34" rx="14" ry="9.4" fill="#D9A054"/>' +
    '<ellipse cx="32" cy="33.4" rx="14" ry="9.4" fill="url(#bagel_bowl)" opacity=".4"/>' +
    '<ellipse cx="32" cy="33.6" rx="12" ry="7.6" fill="#EBBB72"/>' +
    '<ellipse cx="32" cy="33.6" rx="4.4" ry="2.8" fill="#E7DCC4"/>' +
    '<ellipse cx="32" cy="33.2" rx="3" ry="1.8" fill="#F3EBD6"/>' +
    '<circle cx="24.4" cy="30.4" r="1" fill="#FFF3D8" opacity=".8"/>' +
    '<circle cx="39" cy="36.4" r=".9" fill="#FFF3D8" opacity=".8"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* 吐司 */
ART.toast = '<svg viewBox="0 0 64 64">' +
  dg('toast', { sA: '#E8BC7A', sB: '#C08E44' }) +
  sh('toast', 49, 19) +
  plateTop('toast',
    '<path d="M20 36V24c0-2.2 1.8-4 4-4h16c2.2 0 4 1.8 4 4v12Z" fill="#E8BC7A"/>' +
    '<path d="M20 36V24c0-2.2 1.8-4 4-4h8v16Z" fill="#D8A45E"/>' +
    '<path d="M23 33h18v3.4c0 1.2-1 2.2-2.2 2.2H25.2c-1.2 0-2.2-1-2.2-2.2Z" fill="#F2D2A0"/>' +
    '<ellipse cx="27" cy="25.4" rx="2" ry="1.2" fill="#C78E3E" opacity=".7"/>' +
    '<ellipse cx="37" cy="28.4" rx="2.2" ry="1.3" fill="#C78E3E" opacity=".6"/>' +
    '<ellipse cx="31" cy="31" rx="1.8" ry="1.1" fill="#C78E3E" opacity=".5"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* 三明治 */
ART.sandwich = '<svg viewBox="0 0 64 64">' +
  dg('sandwich', { sA: '#E8C08A', sB: '#BC9154' }) +
  sh('sandwich', 49, 20) +
  plateTop('sandwich',
    '<path d="M16 36h32l-2.6 6.4H18.6Z" fill="#E5C08A"/>' +
    '<path d="M18 33.4h28v2.8H18Z" fill="#6FA83E"/>' +
    '<path d="M18 30.8h28v2.6H18Z" fill="#D6493A"/>' +
    '<path d="M16 24.4h32v6.4H16Z" fill="#F0D6A8"/>' +
    '<path d="M16 24.4h32v1.8H16Z" fill="#F8E6C4"/>' +
    '<path d="M20 27.4c2-1.2 4.4-1 6 .6" stroke="#E0BE84" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".7"/>',
    C.ceramic, '#FBF8EF', 23, 11, 36) +
  '</svg>';

/* 芋泥 */
ART.yam = '<svg viewBox="0 0 64 64">' +
  dg('yam', { sA: '#C9A6C6', sB: '#9C7299' }) +
  sh('yam', 48.4, 20) +
  bowlTop('yam', '#C9A6C6', '#9C7299',
    '<ellipse cx="32" cy="31" rx="12" ry="6.4" fill="#D8BBD4"/>' +
    '<ellipse cx="32" cy="30.4" rx="8.4" ry="4" fill="#E6D0E2"/>' +
    '<path d="M27 29c1.6-1.6 4-1.4 5 .4-1.2 1.8-4 1.8-5-.4Z" fill="#B389B0"/>' +
    '<circle cx="38.4" cy="31.4" r="1.2" fill="#B389B0"/>' +
    '<ellipse cx="24" cy="33.4" rx="1.6" ry="1.2" fill="#B389B0"/>') +
  '</svg>';

/* 蛋挞 */
ART.tart = '<svg viewBox="0 0 64 64">' +
  dg('tart', { sA: '#E8B862', sB: '#BE8830' }) +
  sh('tart', 49, 19) +
  plateTop('tart',
    '<path d="M18 30h28l-2.6 8.4c-.2 1-1.1 1.8-2.1 1.8H22.7c-1 0-1.9-.8-2.1-1.8Z" fill="#D9A04E"/>' +
    '<path d="M18 30h28v2.6H18Z" fill="#EFBC6E"/>' +
    '<ellipse cx="32" cy="30" rx="14" ry="5.4" fill="#F0CE84"/>' +
    '<ellipse cx="32" cy="29.4" rx="10.6" ry="3.8" fill="#F6D89C"/>' +
    '<ellipse cx="30" cy="28.8" rx="4" ry="1.4" fill="#FBE9BE" opacity=".8"/>',
    C.ceramic, '#FBF8EF', 22, 10, 37) +
  '</svg>';

/* ============================================================
   八、饮品
   ============================================================ */

/* 美式咖啡：纸杯 */
ART.coffee = '<svg viewBox="0 0 64 64">' +
  dg('coffee', { sA: C.milk, sB: '#D8C49A' }) +
  sh('coffee', 57, 14) +
  steam2(29, 18.5) +
  cupPaper('coffee', C.sleeve, '#C29A67', '#F8F3E8') +
  '<ellipse cx="32" cy="44.6" rx="5.8" ry="4.4" fill="#C9A87A" opacity=".5"/>' +
  '<path d="M21.2 27.6l2.5 21.2c.1 1 1 1.7 2 1.7h1.2l-2.7-22.9Z" fill="#FFFFFF" opacity=".55"/>' +
  '</svg>';

/* 拿铁：杯套 + 奶泡拉花 */
ART.latte = '<svg viewBox="0 0 64 64">' +
  dg('latte', { sA: C.milk, sB: '#D8C49A' }) +
  sh('latte', 57, 14) +
  steam2(29, 18.5) +
  cupPaper('latte', '#A8834F', '#C29A67', '#F8F3E8') +
  '<ellipse cx="32" cy="44" rx="5.4" ry="4" fill="#C9A87A" opacity=".45"/>' +
  '<path d="M30 41.4c1-1.4 2.6-1.4 3.6 0-1 1.4-2.6 1.4-3.6 0Z" fill="#F4E7CE" opacity=".85"/>' +
  '<path d="M20.8 27.6l2.6 21.2c.1 1 1 1.7 2 1.7h1.2l-2.8-22.9Z" fill="#FFFFFF" opacity=".55"/>' +
  '</svg>';

/* 奶茶：塑料杯 + 珍珠 + 吸管 */
ART.tea = '<svg viewBox="0 0 64 64">' +
  dg('tea', { sA: C.milkTea, sB: '#B3925A' }) +
  sh('tea', 57, 14) +
  '<path d="M20 24h24l-2.6 30c-.2 1.8-1.7 3.2-3.5 3.2h-11.8c-1.8 0-3.3-1.4-3.5-3.2Z" fill="#EFE7D6" opacity=".8"/>' +
  '<path d="M22.6 32h18.8l-1.6 22c-.2 1.6-1.5 2.8-3.1 2.8h-9.4c-1.6 0-2.9-1.2-3.1-2.8Z" fill="' + C.milkTea + '"/>' +
  '<ellipse cx="32" cy="32" rx="9.4" ry="2.8" fill="#E3CB98"/>' +
  '<circle cx="27" cy="46" r="2.2" fill="#3E2E22"/>' +
  '<circle cx="32" cy="48" r="2.2" fill="#3E2E22"/>' +
  '<circle cx="36.6" cy="45.4" r="2.2" fill="#3E2E22"/>' +
  '<circle cx="30" cy="52" r="2.2" fill="#3E2E22"/>' +
  '<circle cx="35.4" cy="51.4" r="2" fill="#3E2E22"/>' +
  '<rect x="34" y="4" width="3.4" height="24" rx="1.7" fill="#D8666E" transform="rotate(9 35.7 16)"/>' +
  '<path d="M22.6 20h18.8l.6 7H22Z" fill="#D8C8A4" opacity=".5"/>' +
  '</svg>';

/* 豆浆 */
ART.soymilk = '<svg viewBox="0 0 64 64">' +
  dg('soymilk', { sA: '#F4EAD2', sB: '#D6C49A' }) +
  sh('soymilk', 57, 14) +
  glassTall('soymilk', '#F5ECD8', '#E3D4B0', { top: 14, bot: 56, hw: 12, liqTop: 20 }) +
  '<path d="M24 16c1.6-1.6 4-1.4 5.2.4-1.2 1.8-4 1.8-5.2-.4Z" fill="#8AA864" opacity=".7"/>' +
  '<path d="M36 15c1.6-1.6 4-1.4 5.2.4-1.2 1.8-4 1.8-5.2-.4Z" fill="#8AA864" opacity=".55"/>' +
  '</svg>';

/* 牛奶 */
ART.milk = '<svg viewBox="0 0 64 64">' +
  dg('milk', { sA: '#FBF6EA', sB: '#E2D5BC' }) +
  sh('milk', 57, 14) +
  glassTall('milk', '#FBF6EA', '#F2E9D4', { top: 14, bot: 56, hw: 12, liqTop: 19 }) +
  '</svg>';

/* 酸奶 */
ART.yogurt = '<svg viewBox="0 0 64 64">' +
  dg('yogurt', { sA: '#FBF6EA', sB: '#E6D9BE' }) +
  sh('yogurt', 57, 14) +
  '<path d="M18 24h28l-2.4 28c-.2 2-1.8 3.4-3.8 3.4H24.2c-2 0-3.6-1.4-3.8-3.4Z" fill="#F6F1E6"/>' +
  '<path d="M19.4 34h25.2l-1.4 15c-.2 1.6-1.6 2.8-3.2 2.8H24c-1.6 0-3-1.2-3.2-2.8Z" fill="#FDFAF2"/>' +
  '<ellipse cx="32" cy="24" rx="14" ry="5" fill="#FFFCF6"/>' +
  '<ellipse cx="32" cy="23.4" rx="9.6" ry="3.4" fill="#F2E6CE"/>' +
  '<circle cx="29" cy="22.6" r="1.8" fill="#E58A96"/>' +
  '<circle cx="34" cy="23.4" r="1.5" fill="#B7C97E"/>' +
  '<path d="M34 4l3.4 18" stroke="#9FB8CE" stroke-width="3" rx="1.5" stroke-linecap="round"/>' +
  '</svg>';

/* 橙汁 */
ART.juice = '<svg viewBox="0 0 64 64">' +
  dg('juice', { sA: C.orange, sB: C.orangeLo }) +
  sh('juice', 57, 14) +
  glassTall('juice', '#F0A244', '#D07C22', { top: 12, bot: 56, hw: 13, liqTop: 20 }) +
  '<ellipse cx="32" cy="20" rx="11.6" ry="2.6" fill="#F7C46E"/>' +
  '<circle cx="27" cy="30" r="1.6" fill="#FBD98C" opacity=".7"/>' +
  '<circle cx="36" cy="38" r="1.8" fill="#FBD98C" opacity=".6"/>' +
  '<circle cx="29" cy="44" r="1.4" fill="#FBD98C" opacity=".6"/>' +
  '<g transform="rotate(-16 44 24)">' +
    '<circle cx="44" cy="24" r="5.4" fill="#F2C33E"/>' +
    '<circle cx="44" cy="24" r="4.2" fill="#FBE6A0"/>' +
    '<path d="M44 19.8v8.4M39.8 24h8.4M41 21l6 6M47 21l-6 6" stroke="#E8B231" stroke-width=".9"/>' +
  '</g>' +
  '</svg>';

/* 汽水 */
ART.soda = '<svg viewBox="0 0 64 64">' +
  dg('soda', { sA: C.pink, sB: C.pinkLo }) +
  sh('soda', 57, 14) +
  glassTall('soda', '#EE9AA4', '#D2707C', { top: 12, bot: 56, hw: 13, liqTop: 20 }) +
  '<circle cx="27" cy="28" r="1.8" fill="#FFFFFF" opacity=".55"/>' +
  '<circle cx="36" cy="34" r="1.5" fill="#FFFFFF" opacity=".5"/>' +
  '<circle cx="29" cy="41" r="1.3" fill="#FFFFFF" opacity=".45"/>' +
  '<circle cx="38" cy="26" r="1.2" fill="#FFFFFF" opacity=".45"/>' +
  '<g transform="rotate(-14 46 22)">' +
    '<circle cx="46" cy="22" r="5" fill="#F2C33E"/>' +
    '<circle cx="46" cy="22" r="3.8" fill="#FBE6A0"/>' +
    '<path d="M46 18.2v7.6M42.2 22h7.6" stroke="#E8B231" stroke-width=".9"/>' +
  '</g>' +
  '</svg>';

/* 乌龙茶 */
ART.oolong = '<svg viewBox="0 0 64 64">' +
  dg('oolong', { sA: '#D9A249', sB: '#AE7626' }) +
  sh('oolong', 57, 14) +
  glassTall('oolong', '#DCA64C', '#B27A28', { top: 14, bot: 56, hw: 12, liqTop: 21 }) +
  '<ellipse cx="32" cy="21" rx="10.6" ry="2.4" fill="#E8BC6C"/>' +
  '</svg>';

/* 柠檬茶 */
ART.lemontea = '<svg viewBox="0 0 64 64">' +
  dg('lemontea', { sA: '#E0B450', sB: '#B98A22' }) +
  sh('lemontea', 57, 14) +
  glassTall('lemontea', '#E6BE5C', '#C09326', { top: 12, bot: 56, hw: 13, liqTop: 20 }) +
  '<g transform="rotate(-18 38 28)">' +
    '<circle cx="38" cy="28" r="5" fill="#F2C33E"/>' +
    '<circle cx="38" cy="28" r="3.8" fill="#FBE6A0"/>' +
    '<path d="M38 24.2v7.6M34.2 28h7.6" stroke="#E8B231" stroke-width=".9"/>' +
  '</g>' +
  '<g transform="rotate(12 27 40)">' +
    '<circle cx="27" cy="40" r="4.4" fill="#EFC03C"/>' +
    '<circle cx="27" cy="40" r="3.2" fill="#FBE6A0"/>' +
  '</g>' +
  '<circle cx="33" cy="33" r="1.4" fill="#FFFFFF" opacity=".45"/>' +
  '</svg>';

/* 冰茶 */
ART.icedtea = '<svg viewBox="0 0 64 64">' +
  dg('icedtea', { sA: '#C98A34', sB: '#9E6418' }) +
  sh('icedtea', 57, 14) +
  glassTall('icedtea', '#D09340', '#AE6E1E', { top: 12, bot: 56, hw: 13, liqTop: 21 }) +
  '<g clip-path="url(#icedtea_c)">' + iceCubes(32, 26, 6) + '</g>' +
  '</svg>';

/* 兜底：drink 一杯饮料 */
ART.drink = '<svg viewBox="0 0 64 64">' +
  dg('drink', { sA: C.orange, sB: C.orangeLo }) +
  sh('drink', 57, 14) +
  glassTall('drink', '#F0A244', '#D07C22', { top: 12, bot: 56, hw: 13, liqTop: 20 }) +
  '<ellipse cx="32" cy="20" rx="11.6" ry="2.6" fill="#F7C46E"/>' +
  '</svg>';

/* ============================================================
   九、寿司 / 饭团
   ============================================================ */

/* 寿司拼盘 */
ART.sushi = '<svg viewBox="0 0 64 64">' +
  dg('sushi', { sA: '#F4EDE0', sB: '#D5C8AE' }) +
  sh('sushi', 49, 21) +
  plateTop('sushi',
    '<ellipse cx="22" cy="30" rx="6.4" ry="4" fill="#FDFBF4"/>' +
    '<ellipse cx="22" cy="28.8" rx="6" ry="2.4" fill="#F2896A" transform="rotate(-6 22 28.8)"/>' +
    '<ellipse cx="40" cy="29" rx="6.4" ry="4" fill="#FDFBF4"/>' +
    '<ellipse cx="40" cy="27.8" rx="6" ry="2.4" fill="#F6C9A2" transform="rotate(8 40 27.8)"/>' +
    '<ellipse cx="31" cy="38" rx="6.4" ry="4" fill="#FDFBF4"/>' +
    '<ellipse cx="31" cy="36.8" rx="6" ry="2.4" fill="#EFCF8A" transform="rotate(-4 31 36.8)"/>' +
    '<path d="M20 28.4c2.4-1.4 5.6-1.2 7.4.6" stroke="#FBF3EC" stroke-width="1" fill="none" stroke-linecap="round"/>' +
    '<path d="M38 28c2.4-1.2 5.4-1 7 .6" stroke="#FBF3EC" stroke-width="1" fill="none" stroke-linecap="round"/>' +
    '<path d="M29 36.6c2.4-1.2 5.4-1 7 .6" stroke="#FBF3EC" stroke-width="1" fill="none" stroke-linecap="round"/>' +
    '<rect x="45" y="34" width="6" height="4.4" rx="1.2" fill="#FDFBF4" transform="rotate(-10 48 36.2)"/>' +
    '<rect x="45" y="34" width="6" height="1.8" rx=".9" fill="#EFCF8A" transform="rotate(-10 48 34.9)"/>' +
    '<rect x="17" y="37" width="6" height="4.4" rx="1.2" fill="#FDFBF4" transform="rotate(8 20 39.2)"/>' +
    '<rect x="17" y="37" width="6" height="1.8" rx=".9" fill="#F2896A" transform="rotate(8 20 37.9)"/>',
    C.slate, C.slateHi, 24, 11, 36) +
  '</svg>';

/* 饭团 */
ART.onigiri = '<svg viewBox="0 0 64 64">' +
  dg('onigiri', { sA: '#FBF4E2', sB: '#DCCFB2' }) +
  sh('onigiri', 51, 17) +
  '<path d="M32 16c1.6 0 2.6 1.4 2.8 3.2l2.2 15.4c.6 4-2.6 7.6-6.6 7.6h-8.8c-4 0-7.2-3.6-6.6-7.6l2.2-15.4c.2-1.8 1.2-3.2 2.8-3.2Z" fill="#FBF4E2"/>' +
  '<path d="M27.6 19.4c-2.4 5-3.4 10.2-3.6 15.4-.2 3.2 2.4 5.8 5.4 6.2-3.4-1.6-4.8-4.4-4.6-7.4.2-5.4 1.4-10.6 2.8-14.2Z" fill="#E8DCC0"/>' +
  '<rect x="25.6" y="28" width="12.8" height="13" rx="1.4" fill="#2E3A34"/>' +
  '<rect x="25.6" y="28" width="12.8" height="4" rx="1.2" fill="#3E4C44"/>' +
  '<ellipse cx="30" cy="23" rx="2" ry="1.2" fill="#E8DCC0" opacity=".7"/>' +
  '</svg>';

/* ============================================================
   写回 js/takeout-art.js
   只换 XZ.TAKEOUT_ART 这一段，头注释与 takeoutArt() 兜底逻辑原样保留
   （量具 tools/_smoke_takeout_art.cjs 认这三处形状，别改）。
   ============================================================ */

function build() {
  var fs = require('fs');
  var path = require('path');
  var ROOT = path.resolve(__dirname, '..');
  var FILE = path.join(ROOT, 'js', 'takeout-art.js');
  var src = fs.readFileSync(FILE, 'utf8');

  var startMark = 'XZ.TAKEOUT_ART = {';
  var endMark = 'XZ.takeoutArt = function';
  var i = src.indexOf(startMark);
  var j = src.indexOf(endMark);
  if (i < 0 || j < 0) throw new Error('takeout-art.js 结构对不上：找不到 XZ.TAKEOUT_ART / XZ.takeoutArt');

  /* 旧库的 key 名单（用来查漏补缺） */
  var oldBlock = src.slice(i, j);
  var oldKeys = [];
  oldBlock.replace(/^    (\w+):\s*'/gm, function (m, k) { oldKeys.push(k); return m; });

  var keys = Object.keys(ART);
  var missing = oldKeys.filter(function (k) { return !ART[k]; });
  var added = keys.filter(function (k) { return oldKeys.indexOf(k) < 0; });
  if (missing.length) throw new Error('少了这 ' + missing.length + ' 张：' + missing.join(', '));
  if (added.length) console.log('新增 key（老库里没有）：' + added.join(', '));

  var lines = keys.map(function (k) { return "    " + k + ": '" + ART[k] + "',"; }).join('\n');
  var out = src.slice(0, i) + startMark + '\n' + lines + '\n  };\n\n  ' + src.slice(j);
  fs.writeFileSync(FILE, out, 'utf8');
  console.log('写入 js/takeout-art.js：' + keys.length + ' 张，' + Math.round(out.length / 1024) + 'KB');
  return { keys: keys.length, missing: missing, added: added };
}

if (require.main === module) build();

module.exports = { ART: ART, C: C, build: build, dg: dg, sh: sh, steam2: steam2, bowlTop: bowlTop, plateTop: plateTop, basket: basket, dumplingOne: dumplingOne, glassTall: glassTall, cupPaper: cupPaper, clayPot: clayPot, dice: dice, leaf: leaf, dot: dot, strands: strands, chop: chop, skewer: skewer, iceCubes: iceCubes };
