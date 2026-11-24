/* 去色相但不改明度：把一个带蓝的颜色换成它自己的「灰阶等价色」。
   Y(r,g,b) 保持不变 → 对比度完全不变，只是把色相抽掉。
   跑法：node tools/_to_gray.cjs "#2b6a8c" "#59666f" ... */
'use strict';
function srgbToLin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function Y(r, g, b) { return 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b); }
function linToSrgb(y) {
  y = Math.max(0, Math.min(1, y));
  const c = y <= 0.0031308 ? y * 12.92 : 1.055 * Math.pow(y, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, c * 255)));
}
function hex2rgb(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const args = process.argv.slice(2);
for (const a of args) {
  const m = a.match(/^#?([0-9a-fA-F]{6})$/);
  if (!m) { console.log(a + '  →  (skip)'); continue; }
  const [r, g, b] = hex2rgb(m[1]);
  const y = Y(r, g, b);
  const gray = linToSrgb(y);
  console.log('#' + m[1].toLowerCase() + '  (b-r ' + (b - r) + ')  →  #' +
    [gray, gray, gray].map(v => v.toString(16).padStart(2, '0')).join('') +
    '   Y ' + y.toFixed(4));
}
