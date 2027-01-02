/* 商场默认商品图：统一软色 SVG 插画，用户上传图始终优先。 */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};
  var cache = new Map();
  var palettes = {
    日常: ['#f4efe7', '#d9c7ad'], 穿戴: ['#eef0f4', '#c7ced9'], 香气: ['#f5eef0', '#d8c2cb'],
    洗护: ['#edf4f1', '#bfd8cd'], 睡眠: ['#efeff5', '#c9c8de'], 照顾: ['#f3f1ec', '#d7d0c1'],
    书房: ['#f3efe7', '#d2c3a8'], 数码: ['#edf1f4', '#c2d0da'], 花草: ['#eef4ea', '#c2d6b8'],
    出门: ['#eef2f5', '#c3d2dc'], 运动: ['#f4f1e9', '#d8cfb6'], 手作: ['#f5eef0', '#d9c3ce'],
    陪伴: ['#f4f0ea', '#d8c8b6'], 吃饭: ['#f7f0e6', '#e0c8a6'], 喝的: ['#eef3f2', '#c4d8d3'],
    茶点: ['#f8f1e7', '#e2cdb2'], 水果: ['#f7eeee', '#e4c3c3']
  };
  function frame(cat, body) {
    var p = palettes[cat] || palettes.日常;
    return '<svg viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<rect width="160" height="120" rx="18" fill="' + p[0] + '"/>' +
      '<circle cx="126" cy="24" r="34" fill="' + p[1] + '" opacity=".32"/>' +
      '<circle cx="28" cy="102" r="28" fill="' + p[1] + '" opacity=".22"/>' +
      '<ellipse cx="80" cy="101" rx="42" ry="7" fill="#3d3d3d" opacity=".08"/>' + body + '</svg>';
  }
  function cup() {
    return frame('日常', '<path d="M48 44h58v34c0 12-10 20-22 20H70c-12 0-22-8-22-20Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M106 51h8c16 0 16 24 0 24h-8" fill="none" stroke="#4a4a4a" stroke-width="3"/><path d="M62 34c-7-8 7-10 0-18M82 34c-7-8 7-10 0-18" fill="none" stroke="#8d8d8d" stroke-width="3" stroke-linecap="round"/>');
  }
  function bottle() {
    return frame('日常', '<rect x="61" y="25" width="38" height="12" rx="4" fill="#4a4a4a"/><path d="M65 37h30l6 14v42c0 6-4 10-10 10H69c-6 0-10-4-10-10V51Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="59" y="62" width="42" height="22" fill="#c7d8d2"/><path d="M73 73h14" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function bowl() {
    return frame('吃饭', '<path d="M35 55h90c-3 28-19 43-45 43S38 83 35 55Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><ellipse cx="80" cy="55" rx="45" ry="12" fill="#e7c99e" stroke="#4a4a4a" stroke-width="3"/><path d="M55 48c8-16 20-16 28 0M87 46c8-14 18-14 24 0" fill="none" stroke="#8d8d8d" stroke-width="3" stroke-linecap="round"/><path d="M104 30v42M96 36l16 30" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function cookie() {
    return frame('茶点', '<circle cx="80" cy="64" r="35" fill="#e2c08e" stroke="#4a4a4a" stroke-width="3"/><circle cx="66" cy="54" r="4" fill="#6b4f3a"/><circle cx="88" cy="48" r="4" fill="#6b4f3a"/><circle cx="94" cy="72" r="4" fill="#6b4f3a"/><circle cx="70" cy="80" r="4" fill="#6b4f3a"/>');
  }
  function fruit() {
    return frame('水果', '<path d="M80 38c-22-18-46 2-38 28 6 21 26 34 38 34s32-13 38-34c8-26-16-46-38-28Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M80 39c-2-14 6-22 18-24" fill="none" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/><path d="M84 28c8-14 22-12 28-8-6 12-18 16-28 8Z" fill="#9fbd8f"/>');
  }
  function shirt() {
    return frame('穿戴', '<path d="m58 35-25 16 13 24 14-8v40h40V67l14 8 13-24-25-16c-6 10-38 10-44 0Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M67 36c2 12 24 12 26 0" fill="none" stroke="#4a4a4a" stroke-width="3"/>');
  }
  function hat() {
    return frame('穿戴', '<path d="M45 72c2-28 14-42 35-42s33 14 35 42" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M35 72h90c5 0 8 5 6 10-3 8-17 12-33 12H62c-16 0-30-4-33-12-2-5 1-10 6-10Z" fill="#d6c4aa" stroke="#4a4a4a" stroke-width="3"/><path d="M50 55h60" stroke="#c7c7c7" stroke-width="3"/>');
  }
  function socks() {
    return frame('穿戴', '<path d="M53 30h25v42c0 8 12 9 20 17 7 7 3 18-7 18H64c-9 0-14-6-14-14V43" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M88 30h25v42c0 8 12 9 20 17 7 7 3 18-7 18H99c-9 0-14-6-14-14V43" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M53 43h25M88 43h25" stroke="#c7d8d2" stroke-width="8"/>');
  }
  function care() {
    return frame('洗护', '<rect x="58" y="38" width="44" height="60" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="66" y="24" width="28" height="14" rx="4" fill="#4a4a4a"/><path d="M70 62h20M70 72h20" stroke="#bfd8cd" stroke-width="5" stroke-linecap="round"/>');
  }
  function candle() {
    return frame('香气', '<path d="M55 50h50v42c0 7-5 12-12 12H67c-7 0-12-5-12-12Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><ellipse cx="80" cy="50" rx="25" ry="8" fill="#e8d8c4" stroke="#4a4a4a" stroke-width="3"/><path d="M80 48c-10-10-2-20 0-25 5 8 10 16 0 25Z" fill="#e0b36b"/>');
  }
  function pillow() {
    return frame('睡眠', '<path d="M40 42c12-8 68-8 80 0-8 12-8 28 0 40-12 8-68 8-80 0 8-12 8-28 0-40Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M55 50c8-4 42-4 50 0M55 76c8 4 42 4 50 0" fill="none" stroke="#d4d2e2" stroke-width="3"/>');
  }
  function book() {
    return frame('书房', '<path d="M35 35c18-6 33-3 45 7 12-10 27-13 45-7v54c-18-6-33-3-45 7-12-10-27-13-45-7Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M80 42v54M47 49h20M47 60h20M93 49h20M93 60h20" stroke="#c7b99e" stroke-width="3" stroke-linecap="round"/>');
  }
  function pen() {
    return frame('书房', '<path d="m46 86 8-24 42-42 18 18-42 42Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="m54 62 18 18M96 20l18 18M46 86l8-4" fill="none" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function headphones() {
    return frame('数码', '<path d="M42 70V58c0-24 16-38 38-38s38 14 38 38v12" fill="none" stroke="#4a4a4a" stroke-width="8" stroke-linecap="round"/><rect x="32" y="62" width="22" height="38" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="106" y="62" width="22" height="38" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/>');
  }
  function phone() {
    return frame('数码', '<rect x="56" y="20" width="48" height="84" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="63" y="31" width="34" height="55" rx="4" fill="#dce8ee"/><circle cx="80" cy="94" r="4" fill="#4a4a4a"/>');
  }
  function speaker() {
    return frame('数码', '<rect x="48" y="28" width="64" height="70" rx="12" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><circle cx="80" cy="60" r="20" fill="#d5dee4" stroke="#4a4a4a" stroke-width="3"/><circle cx="80" cy="60" r="7" fill="#4a4a4a"/><circle cx="80" cy="88" r="3" fill="#4a4a4a"/>');
  }
  function lamp() {
    return frame('数码', '<path d="M62 48h36l12 30H50Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M80 78v18M60 98h40" stroke="#4a4a4a" stroke-width="5" stroke-linecap="round"/><path d="M68 34h24" stroke="#e0c07b" stroke-width="4" stroke-linecap="round"/>');
  }
  function plant() {
    return frame('花草', '<path d="M80 74V38M80 56c-18 0-28-10-28-24 18 0 28 10 28 24ZM80 48c0-16 10-26 26-26 0 16-10 26-26 26Z" fill="#9fbd8f" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M56 72h48l-7 28H63Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/>');
  }
  function flower() {
    return frame('花草', '<path d="M80 82V44M80 66c-16 0-24-8-24-20 16 0 24 8 24 20ZM80 58c0-14 8-22 22-22 0 14-8 22-22 22Z" fill="#9fbd8f" stroke="#4a4a4a" stroke-width="3"/><circle cx="80" cy="36" r="12" fill="#e6b8c4"/><circle cx="66" cy="44" r="12" fill="#f1d1da"/><circle cx="94" cy="44" r="12" fill="#f1d1da"/><circle cx="80" cy="36" r="7" fill="#e0c07b"/><path d="M60 78h40l-6 24H66Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/>');
  }
  function ball() {
    return frame('运动', '<circle cx="80" cy="62" r="36" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M52 42c20 8 36 24 44 44M108 42c-20 8-36 24-44 44M44 62h72" fill="none" stroke="#c7b99e" stroke-width="3"/>');
  }
  function racket() {
    return frame('运动', '<ellipse cx="73" cy="48" rx="27" ry="34" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M73 82v24M52 48h42M73 14v68M52 28l42 40M94 28 52 68" stroke="#c7c7c7" stroke-width="2"/><path d="m90 96 10 10" stroke="#4a4a4a" stroke-width="7" stroke-linecap="round"/>');
  }
  function yoga() {
    return frame('运动', '<rect x="30" y="62" width="100" height="18" rx="9" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M56 50c10-14 38-14 48 0" fill="none" stroke="#c7b99e" stroke-width="4" stroke-linecap="round"/>');
  }
  function yarn() {
    return frame('手作', '<circle cx="72" cy="62" r="30" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M48 44c18 0 36 18 36 36M42 62c18 0 36-18 36-36M54 82c0-18 18-36 36-36M90 82c0-18-18-36-36-36" fill="none" stroke="#d9c3ce" stroke-width="3"/><path d="M98 76c14 4 19 12 16 22" fill="none" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function gift() {
    return frame('陪伴', '<rect x="42" y="50" width="76" height="52" rx="6" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="36" y="38" width="88" height="20" rx="6" fill="#d8c8b6" stroke="#4a4a4a" stroke-width="3"/><path d="M80 38v64M68 38c-18 0-24-20-10-24 10-3 16 12 10 24ZM92 38c18 0 24-20 10-24-10-3-16 12-10 24Z" fill="none" stroke="#4a4a4a" stroke-width="3"/>');
  }
  function umbrella() {
    return frame('日常', '<path d="M34 62c6-30 22-44 46-44s40 14 46 44c-10-8-20-8-30 0-10-8-20-8-30 0-10-8-20-8-30 0Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M80 18v70c0 12 16 12 16 0" fill="none" stroke="#4a4a4a" stroke-width="4" stroke-linecap="round"/>');
  }
  function bag() {
    return frame('日常', '<path d="M44 44h72l8 54H36Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M58 44V34c0-16 44-16 44 0v10" fill="none" stroke="#4a4a4a" stroke-width="4"/>');
  }
  function box() {
    return frame('日常', '<path d="m34 42 46-20 46 20-46 20Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M34 42v44l46 20 46-20V42M80 62v44" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/><path d="M80 22v40" stroke="#c7b99e" stroke-width="8"/>');
  }
  function towel() {
    return frame('日常', '<rect x="42" y="30" width="76" height="66" rx="8" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M42 46h76M42 78h76" stroke="#c7d8d2" stroke-width="8"/><path d="M54 30v66M106 30v66" stroke="#d7d7d7" stroke-width="2"/>');
  }
  function scissors() {
    return frame('日常', '<circle cx="48" cy="82" r="13" fill="none" stroke="#4a4a4a" stroke-width="5"/><circle cx="82" cy="90" r="13" fill="none" stroke="#4a4a4a" stroke-width="5"/><path d="m58 72 48-52M72 78l34-58" stroke="#4a4a4a" stroke-width="5" stroke-linecap="round"/>');
  }
  function mirror() {
    return frame('日常', '<ellipse cx="80" cy="52" rx="32" ry="38" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M80 90v14M64 104h32" stroke="#4a4a4a" stroke-width="5" stroke-linecap="round"/><path d="M62 42c6-10 16-14 26-14" fill="none" stroke="#d7e3e8" stroke-width="5" stroke-linecap="round"/>');
  }
  function clock() {
    return frame('日常', '<circle cx="80" cy="62" r="36" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M80 38v26l18 10" fill="none" stroke="#4a4a4a" stroke-width="4" stroke-linecap="round"/><path d="M54 98h52" stroke="#4a4a4a" stroke-width="5" stroke-linecap="round"/>');
  }
  function necklace() {
    return frame('穿戴', '<path d="M44 30c0 44 72 44 72 0" fill="none" stroke="#4a4a4a" stroke-width="3"/><path d="m80 70 10 14-10 14-10-14Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/>');
  }
  function keychain() {
    return frame('日常', '<circle cx="66" cy="38" r="15" fill="none" stroke="#4a4a4a" stroke-width="5"/><path d="M76 50v24" stroke="#4a4a4a" stroke-width="5"/><rect x="58" y="72" width="36" height="28" rx="7" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><circle cx="76" cy="86" r="4" fill="#4a4a4a"/>');
  }
  function glasses() {
    return frame('日常', '<rect x="30" y="54" width="40" height="28" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="90" y="54" width="40" height="28" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M70 62h20M30 58 18 50M130 58l12-8" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function watch() {
    return frame('数码', '<rect x="66" y="16" width="28" height="20" rx="5" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="66" y="88" width="28" height="20" rx="5" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><circle cx="80" cy="62" r="27" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M80 46v18l12 7" fill="none" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function fan() {
    return frame('数码', '<circle cx="80" cy="52" r="34" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M80 52c-18-22-4-38 4-34 10 6 8 22-4 34ZM80 52c22-18 38-4 34 4-6 10-22 8-34-4ZM80 52c18 22 4 38-4 34-10-6-8-22 4-34ZM80 52c-22 18-38 4-34-4 6-10 22-8 34 4Z" fill="#dce8ee" stroke="#4a4a4a" stroke-width="2"/><path d="M80 86v18M62 104h36" stroke="#4a4a4a" stroke-width="5" stroke-linecap="round"/>');
  }
  function cable() {
    return frame('数码', '<path d="M44 34v28c0 18 28 18 28 36v18M92 34v28c0 18-28 18-28 36v18" fill="none" stroke="#4a4a4a" stroke-width="6" stroke-linecap="round"/><rect x="34" y="20" width="20" height="18" rx="4" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="82" y="20" width="20" height="18" rx="4" fill="#fff" stroke="#4a4a4a" stroke-width="3"/>');
  }
  function usb() {
    return frame('数码', '<rect x="38" y="42" width="84" height="42" rx="8" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><rect x="54" y="84" width="52" height="14" rx="4" fill="#c2d0da" stroke="#4a4a4a" stroke-width="3"/><circle cx="80" cy="63" r="8" fill="#c2d0da"/>');
  }
  function photo() {
    return frame('日常', '<rect x="34" y="26" width="92" height="72" rx="8" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><circle cx="106" cy="42" r="6" fill="#e0c07b"/><path d="m44 84 24-28 18 20 14-14 18 22" fill="#c2d6b8" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>');
  }
  function medical() {
    return frame('照顾', '<rect x="28" y="42" width="104" height="48" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M80 42v-12M44 42v-12M116 42v-12" stroke="#4a4a4a" stroke-width="5" stroke-linecap="round"/><path d="M72 54h16v10h10v16H88v10H72V80H62V64h10Z" fill="#c7d8d2"/>');
  }
  function pills() {
    return frame('照顾', '<rect x="36" y="34" width="88" height="58" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M36 52h88M60 34v58M100 34v58" stroke="#c7c7c7" stroke-width="3"/><circle cx="80" cy="72" r="8" fill="#c7d8d2"/>');
  }
  function spray() {
    return frame('洗护', '<rect x="58" y="42" width="44" height="58" rx="10" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M70 42V28h20v14M80 28V18h18" fill="none" stroke="#4a4a4a" stroke-width="4" stroke-linecap="round"/><path d="M98 18h10M104 12h10M104 24h10" stroke="#c7d8d2" stroke-width="3" stroke-linecap="round"/>');
  }
  function lipstick() {
    return frame('洗护', '<rect x="62" y="52" width="36" height="50" rx="5" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M68 52V28h24v24M68 28l24-12v36" fill="#e6b8c4" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>');
  }
  function comb() {
    return frame('洗护', '<path d="M42 42h76v18H42Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M48 60v34M58 60v34M68 60v34M78 60v34M88 60v34M98 60v34M108 60v34" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function paper() {
    return frame('书房', '<rect x="44" y="24" width="72" height="76" rx="5" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M58 42h44M58 54h44M58 66h30" stroke="#c7b99e" stroke-width="3" stroke-linecap="round"/>');
  }
  function envelope() {
    return frame('书房', '<rect x="30" y="38" width="100" height="58" rx="6" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="m30 38 50 34 50-34M30 96l40-30M130 96 90 66" fill="none" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>');
  }
  function puzzle() {
    return frame('手作', '<path d="M36 36h34c-8 12 8 20 0 32h34v34H70c8-12-8-20 0-32H36Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>');
  }
  function palette() {
    return frame('手作', '<path d="M34 62c0-28 20-46 46-46 26 0 46 18 46 46 0 16-12 18-20 14-8-4-14 4-22 4-10 0-14-8-24-8-12 0-26 2-26-10Z" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><circle cx="58" cy="50" r="7" fill="#e6b8c4"/><circle cx="82" cy="42" r="7" fill="#c7d8d2"/><circle cx="106" cy="54" r="7" fill="#e0c07b"/>');
  }
  function scissorCraft() { return scissors(); }
  function star() {
    return frame('手作', '<path d="m80 20 12 28 30 2-23 20 7 30-26-16-26 16 7-30-23-20 30-2Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>');
  }
  function seal() {
    return frame('手作', '<rect x="54" y="30" width="52" height="30" rx="8" fill="#fff" stroke="#4a4a4a" stroke-width="3"/><path d="M66 60h28v28c0 12-28 12-28 0Z" fill="#d8c8b6" stroke="#4a4a4a" stroke-width="3"/><path d="M74 72h12M80 66v12" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>');
  }
  function beads() {
    return frame('手作', '<path d="M40 34c20 70 60 70 80 0" fill="none" stroke="#4a4a4a" stroke-width="3"/><circle cx="48" cy="48" r="7" fill="#e6b8c4"/><circle cx="62" cy="68" r="7" fill="#c7d8d2"/><circle cx="80" cy="78" r="7" fill="#e0c07b"/><circle cx="98" cy="68" r="7" fill="#c7d8d2"/><circle cx="112" cy="48" r="7" fill="#e6b8c4"/>');
  }
  /* 冰糖葫芦（2026-12-06）：一串五颗山楂裹糖釉，插在竹签上。
     2026-12-02 v266 后这件只显示 🍡 三个白团子，完全不像糖葫芦；
     而 defaultArt 里 /糖/ 又会把它画成曲奇。这里给一件真图，按 id 精确命中，
     不碰其它 500+ 件走 emoji 的出厂策略（用户上传图仍由 hydrateShopImgs 覆盖）。
     画法守仓规：非对称、低饱和暖红、糖釉用单侧高光＋不规则糖霜点，不用 defs 渐变。 */
  function tanghulu() {
    return frame('茶点',
      /* 竹签：从右上斜插到左下，顶端露出 */
      '<path d="M104 18 60 100" stroke="#b08d5f" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M104 18 60 100" stroke="#d9bd92" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>' +
      /* 五颗山楂，沿签由大到小；每颗单侧高光＋糖霜点，避免对称双弧读成脸 */
      '<circle cx="94" cy="34" r="13" fill="#b4443b" stroke="#8f342d" stroke-width="2"/>' +
      '<path d="M88 28c2-3 5-4 8-3" stroke="#f6d9cf" stroke-width="3.2" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<circle cx="99" cy="40" r="1.6" fill="#fff" opacity=".8"/><circle cx="90" cy="39" r="1.1" fill="#fff" opacity=".6"/>' +
      '<circle cx="85" cy="52" r="13" fill="#bf4a3f" stroke="#8f342d" stroke-width="2"/>' +
      '<path d="M79 46c2-3 5-4 8-3" stroke="#f6d9cf" stroke-width="3.2" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<circle cx="90" cy="58" r="1.6" fill="#fff" opacity=".8"/><circle cx="81" cy="57" r="1.1" fill="#fff" opacity=".6"/>' +
      '<circle cx="76" cy="70" r="12.5" fill="#b4443b" stroke="#8f342d" stroke-width="2"/>' +
      '<path d="M70 64c2-3 5-4 8-3" stroke="#f6d9cf" stroke-width="3" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<circle cx="81" cy="76" r="1.5" fill="#fff" opacity=".8"/><circle cx="72" cy="75" r="1" fill="#fff" opacity=".6"/>' +
      '<circle cx="68" cy="86" r="11.5" fill="#bf4a3f" stroke="#8f342d" stroke-width="2"/>' +
      '<path d="M62 81c2-2.6 4.6-3.6 7.4-2.8" stroke="#f6d9cf" stroke-width="2.8" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<circle cx="72" cy="91" r="1.4" fill="#fff" opacity=".8"/><circle cx="64" cy="90" r="1" fill="#fff" opacity=".6"/>' +
      '<circle cx="61" cy="100" r="10" fill="#b4443b" stroke="#8f342d" stroke-width="2"/>' +
      '<path d="M56 96c1.8-2.4 4.2-3.2 6.6-2.4" stroke="#f6d9cf" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".9"/>' +
      '<circle cx="64" cy="104" r="1.3" fill="#fff" opacity=".8"/><circle cx="57" cy="103" r=".9" fill="#fff" opacity=".6"/>');
  }
  /* 2027-01-02 高频品类小样：与 tanghulu 同一笔触（3px 深灰线＋白/软色平涂＋轻投影），
     不用 defs 渐变、不画对称双弧，避免多图同页 id 撞车或读成脸。 */
  function scarf() {
    return frame('穿戴',
      '<path d="M50 44c0 16 12 27 30 27s30-11 30-27" fill="none" stroke="#4a4a4a" stroke-width="14" stroke-linecap="round"/>' +
      '<path d="M50 44c0 16 12 27 30 27s30-11 30-27" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M96 68l10 30M108 66l10 28" stroke="#4a4a4a" stroke-width="13" stroke-linecap="round"/>' +
      '<path d="M96 68l10 30M108 66l10 28" stroke="#eef0f4" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M106 98v7M112 96v7M118 94v7" stroke="#4a4a4a" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M53 56c7 6 16 9 27 9" fill="none" stroke="#c7ced9" stroke-width="3" stroke-linecap="round"/>');
  }
  function umbrella() {
    return frame('日常',
      '<path d="M34 66c2-26 20-40 46-40s44 14 46 40c-11-6-20-6-30 0-8-5-16-5-24 0-10-6-19-6-28 0-4-2-7-2-10 0Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M80 26v66c0 10-15 11-15 2" fill="none" stroke="#4a4a4a" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M80 26c-14 5-22 18-24 39M80 26c14 5 22 18 24 39" fill="none" stroke="#c9d2dc" stroke-width="2" opacity=".8"/>' +
      '<path d="M40 86l-3 6M124 84l3 6" stroke="#a9bac9" stroke-width="2.6" stroke-linecap="round"/>');
  }
  function soup() {
    return frame('吃饭',
      '<path d="M48 58h64c-2 24-14 37-32 37S50 82 48 58Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>' +
      '<ellipse cx="80" cy="58" rx="32" ry="8" fill="#e7c99e" stroke="#4a4a4a" stroke-width="3"/>' +
      '<path d="M58 47h44l-5 10H63Z" fill="#f5eee2" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M80 45c-2-5 2-7 3-12" fill="none" stroke="#9b9b9b" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M67 44c-3-4 1-7 2-10M93 44c3-4-1-7-2-10" fill="none" stroke="#b6b6b6" stroke-width="2.2" stroke-linecap="round"/>');
  }
  function coffee() {
    return frame('喝的',
      '<path d="M52 48h54v32c0 11-9 18-20 18H72c-11 0-20-7-20-18Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M106 54h8c14 0 14 22 0 22h-8" fill="none" stroke="#4a4a4a" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M52 57h54v10H52Z" fill="#c4b09a" opacity=".65"/>' +
      '<path d="M74 40c-3-5 2-8 3-13" fill="none" stroke="#9b9b9b" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M90 40c3-5-2-8-3-13" fill="none" stroke="#b6b6b6" stroke-width="2.2" stroke-linecap="round"/>');
  }
  function milktea() {
    return frame('喝的',
      '<path d="M58 44h44l-5 54c-.5 5-4 8-9 8H72c-5 0-8.5-3-9-8Z" fill="#fff" stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M61 63h38l-3.5 35c-.4 4-3 6-7 6H71.5c-4 0-6.6-2-7-6Z" fill="#d9c3ae" opacity=".7"/>' +
      '<ellipse cx="80" cy="44" rx="22" ry="5" fill="#f4efe7" stroke="#4a4a4a" stroke-width="3"/>' +
      '<path d="M88 42l6-24" stroke="#4a4a4a" stroke-width="4.2" stroke-linecap="round"/>' +
      '<circle cx="72" cy="100" r="3" fill="#6b5c50"/><circle cx="82" cy="103" r="2.6" fill="#6b5c50"/><circle cx="90" cy="99" r="2.4" fill="#6b5c50"/>');
  }
  /* 精确指定走真图的展品（其余照旧 emoji 优先）。key 认 g.id，
     与 XZ.GIFTS 出厂 id 一一对应，不靠名字正则误伤别的甜食。 */
  var DRAWN = { g_haw: tanghulu, g_scarf: scarf, g_umb: umbrella, g_soup: soup, g_coffee: coffee, g_milktea: milktea };
  function defaultArt(g) {
    var n = String(g && g.name || ''), cat = g && g.cat || '日常';
    if (/手机|平板|相机|拍立得/.test(n)) return phone();
    if (/耳机|音箱|闹钟/.test(n)) return /耳机/.test(n) ? headphones() : speaker();
    if (/键盘|鼠标|U盘|充电|数据线|转接|磁吸|腕带|支架|手环|手表|风扇|台灯|夜灯|相框|录音|硬盘|降噪|加湿|清洁/.test(n)) {
      if (/充电|数据线|转接|磁吸/.test(n)) return cable();
      if (/U盘/.test(n)) return usb();
      if (/台灯|夜灯|阅读灯/.test(n)) return lamp();
      if (/风扇/.test(n)) return fan();
      if (/手表|手环/.test(n)) return watch();
      if (/支架/.test(n)) return phone();
      return speaker();
    }
    if (/枕|床单|被|抱枕|眼罩|窗帘|睡帽|靠垫|床垫|床头/.test(n)) return pillow();
    if (/袜/.test(n)) return socks();
    if (/围巾|披肩|丝巾|手套|耳罩|发带|发夹|发圈|袖套|围裙|睡衣|家居服|衬衫|T恤|外套|背心|帽子|贝雷|棒球/.test(n)) return /帽|贝雷/.test(n) ? hat() : shirt();
    if (/项链|手链|腰带|钥匙扣|卡包|钱包|手帕/.test(n)) return /项链|手链|腰带/.test(n) ? necklace() : keychain();
    if (/眼镜布|眼镜/.test(n)) return glasses();
    if (/伞|雨衣/.test(n)) return umbrella();
    if (/杯|马克|保温/.test(n)) return cup();
    if (/瓶|水壶|补水|喷雾/.test(n)) return /喷雾/.test(n) ? spray() : bottle();
    if (/饭盒|包|袋|收纳|衣柜|衣架|挂钩/.test(n)) return /盒|收纳/.test(n) ? box() : bag();
    if (/毛巾|浴袍|枕巾|床笠|毯|凉感/.test(n)) return towel();
    if (/剪刀|针线|缝/.test(n)) return scissors();
    if (/镜子|镜/.test(n)) return mirror();
    if (/钟|日历/.test(n)) return clock();
    if (/书签|本子|本|笔记本|书|字典|杂志|画册|字帖|谱|文件夹|纸|墨|笔|镇纸|书立|灯/.test(n)) {
      if (/灯/.test(n)) return lamp();
      if (/笔|墨/.test(n)) return pen();
      if (/书签|镇纸|书立/.test(n)) return book();
      return book();
    }
    if (/照片|相册|相框|合影/.test(n)) return photo();
    if (/香|蜡烛|线香|精油|扩香|香囊|香袋/.test(n)) return candle();
    if (/护肤|乳|霜|膏|洁面|面膜|防晒|卸妆|洗发|护发|发膜|漱口|牙刷|牙线|指甲|护手|润唇|木梳|梳|洗|磨砂|棉/.test(n)) {
      if (/唇/.test(n)) return lipstick();
      if (/梳/.test(n)) return comb();
      if (/喷雾/.test(n)) return spray();
      return care();
    }
    if (/体温|药|贴|棉签|湿巾|口罩|碘伏|酒精|膏药|眼药|糖浆|血压|冷敷|绷带|胶带|按摩/.test(n)) return medical();
    if (/植物|多肉|花|种|盆栽|盆景|兰花|玫瑰|薄荷|芦荟|向日葵|风信子|苔藓|喷壶|铲|营养土|营养液|园艺/.test(n)) return /花|玫瑰|向日葵|风信子/.test(n) ? flower() : plant();
    if (/拼图|陶艺|黏土|毛线|钩针|刺绣|水彩|干花|滴胶|手链|手编|染布|木工|海报|星图|印章|串珠|纸艺|蜡封|布艺|杯垫|明信片|胶带|材料包| leather/.test(n)) {
      if (/拼图/.test(n)) return puzzle();
      if (/水彩|颜料/.test(n)) return palette();
      if (/毛线|钩针|刺绣|手编|布艺/.test(n)) return yarn();
      if (/印章|蜡封/.test(n)) return seal();
      if (/串珠|手链/.test(n)) return beads();
      if (/星图|海报/.test(n)) return star();
      if (/剪刀/.test(n)) return scissorCraft();
      return gift();
    }
    if (/瑜伽|跳绳|羽毛球|跑步|运动|护膝|护腕|泳镜|飞盘|手环|球|拉伸|摇摇|腰包|球拍|泡沫|野餐|鞋垫|平衡|计时|袜/.test(n)) {
      if (/球拍|羽毛球/.test(n)) return racket();
      if (/瑜伽|拉伸|野餐|平衡/.test(n)) return yoga();
      return ball();
    }
    if (/蛋糕|披萨|火锅|面|饭|粥|饺子|寿司|鱼|牛排|沙拉|便当|汤|馄饨|小笼|卤|咖喱|炒|煲仔|煎饼|菜|包子|烤|干锅|粉/.test(n)) return bowl();
    if (/糖|栗|饼|酥|核桃|坚果|话梅|桃酥|布丁|面包|桂花糕|麦芽|鲜花饼|糖藕|蛋挞|芝士|月饼|红枣|芋泥|果冻|泡芙|芝麻|土豆|莲子|开心果|蛋黄|雪花|绿豆糕|山楂|麻薯|豌豆黄|蛋卷|椰蓉|布蕾|松饼|司康|汤圆|冰棍|小贝|提拉米苏/.test(n)) return cookie();
    if (/苹果|橘子|西瓜|葡萄|草莓|樱桃|梨|芒果|猕猴桃|桃|哈密瓜|香蕉|蓝莓|椰子|黄桃|果切|柿子|石榴|荔枝|桂圆|李子|无花果|菠萝|车厘子|甘蔗|柚|枇杷|桑葚|枣|芒|提|杨梅|杏|百香果|红毛丹|释迦|人参果/.test(n)) return fruit();
    if (/茶|咖啡|牛奶|果汁|蜂蜜|酸梅|米酒|气泡|红酒|姜茶|绿豆汤|可可|玉米汁|豆浆|普洱|椰奶|大麦|乳酸|黄酒|果昔|茉莉|热水|啤酒|乌龙|冬瓜|拿铁|薄荷|柠檬|椰子水|红枣桂圆|波波|甘露|咸柠|杏仁|冷泡|桑葚/.test(n)) return /茶|咖啡|普洱|乌龙|冷泡/.test(n) ? cup() : bottle();
    if (/电影|票|演出|游乐园|展|爬山|夜市|骑车|风筝|车票|滑冰|书店|摘|日落|船|露营|邻城|水族馆|博物馆|农场|日出|卡拉|摩天轮|温泉|书展|花海|茶馆|老街|散步|湖边|脱口秀|植物园|骑行|市集|雪|公交|烟火|海边|早市|公园/.test(n)) return gift();
    return gift();
  }
  function artSVG(g) {
    var key = String(g && g.id || g && g.name || '');
    if (cache.has(key)) return cache.get(key);
    var svg = defaultArt(g);
    cache.set(key, svg);
    if (cache.size > 240) cache.delete(cache.keys().next().value);
    return svg;
  }
  XZ.shopArtSVG = artSVG;
  /* 商场礼物先把 g.emoji 画出来：出厂 XZ.GIFTS 与我的 g_custom_ 每件都带 emoji，
     只有连 emoji 都没有的老条目才回默认插画兜底（2026-11-30 恢复：此前一律画
     SVG，而站内没有 .shop-art/.gi-art 的尺寸规则，看着就是「emoji 全没了」）。
     外层 .gi-emoji / .gd-emoji / .gm-thumb 管字号；有图时 hydrateShopImgs 会
     把宿主 innerHTML 清空再塞图，这里只负责把字符放进去。 */
  XZ.shopArtHTML = function (g, cls) {
    /* 2026-12-06（用户：「糖葫芦店的美化还是很丑，没有真的图形」）：
       g_haw 有一件真插画，优先于 emoji；其余 500+ 件照旧 emoji 优先。
       用户上传图仍由 gift-panel 的 hydrateShopImgs 最后盖上来。 */
    var id = g && g.id;
    if (id && DRAWN[id]) {
      return '<span class="shop-art shop-art-drawn ' + XZ.esc(cls || '') + '" aria-hidden="true">' + artSVG(g) + '</span>';
    }
    if (g && g.emoji) return XZ.shopArtEmojiHTML(g, cls);
    return '<span class="shop-art ' + XZ.esc(cls || '') + '" aria-hidden="true">' + artSVG(g) + '</span>';
  };
  XZ.shopArtEmojiHTML = function (g, cls) {
    return '<span class="gi-emoji ' + XZ.esc(cls || 'gi-art') + '" aria-hidden="true">' + XZ.esc(g && g.emoji || '🎁') + '</span>';
  };
  /* 2027-01-02：17 类软色板给商场图格用（背景 p[0]、点缀 p[1]），
     让等宽两列有品类呼吸感；仍是低饱和，夜间由 CSS 压暗。 */
  XZ.shopCatPalette = function (cat) {
    return palettes[String(cat || '')] || palettes.日常;
  };
  XZ.shopCatStyle = function (cat) {
    var p = XZ.shopCatPalette(cat);
    return '--gi-bg:' + p[0] + ';--gi-accent:' + p[1] + ';';
  };
})();
