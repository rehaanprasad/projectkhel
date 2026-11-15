/*
 * Project Khel: ALL the artwork (window.KhelArt).
 *
 * PLACEHOLDER ART, kept in this one file so real art can replace it later.
 * Nothing outside this file draws scenery, the boy or the book.
 *
 * One scene per level:   1 sunny village   2 beach   3 jungle   4 night sky
 *
 * The rest of the game uses only:
 *   Art.setTheme(levelId)           pick the scene (rebuilds it if it changed)
 *   Art.build(k, vw)                prepare the layers for canvas scale k and logical width vw
 *   Art.backdrop(ctx, scroll)       sky, parallax layers, ground
 *   Art.foreground(ctx, scroll)     grass and flowers drawn in front of everything
 *   Art.boy(ctx, x, mode, t)        mode: "run" | "idle" | "cheer"
 *   Art.book(ctx, cx, text, colourIndex, openAmount)
 *   Art.bookWidth(text)             a book for a word is wider than a book for a letter
 */
"use strict";
window.KhelArt = (() => {
  const Glyphs = window.KhelGlyphs;
  const VH = 844;               // the world is 844 logical px tall; the width follows the screen
  const GROUND_Y = 540;         // the dark ground line (top of the path)
  const FEET_Y = GROUND_Y + 12; // where the boy and the book stand
  const PATH_H = 78;            // the path is GROUND_Y .. GROUND_Y + PATH_H, below it is the lawn / sand / undergrowth
  const BOOK_H = 124;
  const BOOK_COLORS = [["#E8504A", "#B53A35"], ["#3B82F6", "#2A5FBF"], ["#2EB872", "#1F8A55"], ["#FF9F1C", "#D17A06"], ["#8E5CF7", "#6A3FC9"], ["#14B8C4", "#0E8D97"]];
  const bookWidth = (text) => (text.length > 1 ? 132 : 96);
  const TAU = Math.PI * 2;
  const D = Math.PI / 180;

  // ------------------------------------------------------------------ helpers
  function seeded(seed) { // deterministic random: the art is identical every run
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function rr(ctx, x, y, w, h, r) { // rounded rectangle path
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  /** Add a full circle to the current path. (moveTo first, so circles are never joined by stray lines.) */
  function circ(ctx, x, y, r) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
  function arch(ctx, x, bottom, w, h) { // rectangle with a round top
    const r = w / 2;
    ctx.beginPath(); ctx.moveTo(x, bottom); ctx.lineTo(x, bottom - h + r); ctx.arc(x + r, bottom - h + r, r, Math.PI, 0); ctx.lineTo(x + w, bottom); ctx.closePath();
  }
  function poly(ctx, pts, fill) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  /** Rolling hills whose ends meet, so the tile repeats without a seam (n whole waves per tile). */
  /** A colour made lighter (amt > 0) or darker (amt < 0), e.g. shade("#88CC44", -.15). */
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16), f = (c) => Math.round(Math.min(255, Math.max(0, amt > 0 ? c + (255 - c) * amt : c * (1 + amt))));
    return "rgb(" + f(n >> 16) + "," + f((n >> 8) & 255) + "," + f(n & 255) + ")";
  }
  function hills(ctx, w, h, color, base, amp, n, phase) {
    const g = ctx.createLinearGradient(0, base - amp, 0, h); g.addColorStop(0, shade(color, .12)); g.addColorStop(1, shade(color, -.12));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) ctx.lineTo(x, base - amp * (.5 + .5 * Math.sin(TAU * n * x / w + phase)));
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  }
  function glow(ctx, x, y, r, rgb, a) { // soft round light
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function star5(ctx, x, y, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const rad = i % 2 ? r * .45 : r, a = (rot || 0) - Math.PI / 2 + i * Math.PI / 5; const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    ctx.closePath();
  }
  function cloud(ctx, x, y, s) {
    ctx.beginPath(); circ(ctx, x, y, 24 * s); circ(ctx, x + 28 * s, y - 12 * s, 31 * s); circ(ctx, x + 58 * s, y, 25 * s); circ(ctx, x + 28 * s, y + 5 * s, 27 * s); ctx.fill();
  }
  const cloudsLayer = (color) => (ctx) => { ctx.fillStyle = color; cloud(ctx, 70, 80, 1); cloud(ctx, 360, 150, .8); cloud(ctx, 590, 60, 1.1); };
  function tuft(ctx, x, y, s, col) {
    ctx.strokeStyle = col; ctx.lineWidth = 3 * s; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x - 7 * s, y); ctx.lineTo(x - 9 * s, y - 11 * s); ctx.moveTo(x, y); ctx.lineTo(x, y - 15 * s); ctx.moveTo(x + 7 * s, y); ctx.lineTo(x + 9 * s, y - 11 * s); ctx.stroke();
  }
  function flower(ctx, x, y, s, petal, stem) {
    ctx.strokeStyle = stem || "#5CAF3D"; ctx.lineWidth = 2.5 * s; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 13 * s); ctx.stroke();
    ctx.fillStyle = petal; for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 5 * s, y - 15 * s + Math.sin(a) * 5 * s, 3.6 * s, 0, TAU); ctx.fill(); }
    ctx.fillStyle = "#FFD84D"; ctx.beginPath(); ctx.arc(x, y - 15 * s, 3 * s, 0, TAU); ctx.fill();
  }
  function leaf(ctx, x, y, len, wid, ang, col, vein) { // a pointed leaf growing from (x,y) at angle ang
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * .5, -wid, len, 0); ctx.quadraticCurveTo(len * .5, wid, 0, 0); ctx.fill();
    if (vein) { ctx.strokeStyle = vein; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len * .92, 0); ctx.stroke(); }
    ctx.restore();
  }
  function dashes(ctx, w, h, color, count, seed, y0) { // little horizontal specks, like the ground of the dino game
    const rnd = seeded(seed); ctx.fillStyle = color;
    for (let i = 0; i < count; i++) ctx.fillRect(rnd() * (w - 30), (y0 || 12) + rnd() * (h - (y0 || 12) - 8), 6 + rnd() * 22, 2.5);
  }
  function pebbles(ctx, w, h, color, count, seed) {
    const rnd = seeded(seed); ctx.fillStyle = color;
    for (let i = 0; i < count; i++) { ctx.beginPath(); ctx.ellipse(8 + rnd() * (w - 16), 14 + rnd() * (h - 24), 3 + rnd() * 3, 2 + rnd() * 2, 0, 0, TAU); ctx.fill(); }
  }

  // ================================================================ 1. VILLAGE
  function banyan(ctx, x, b, s) {
    ctx.strokeStyle = "#7A5233"; ctx.lineWidth = 3 * s; ctx.lineCap = "round";
    for (const dx of [-38, -24, 26, 40]) { ctx.beginPath(); ctx.moveTo(x + dx * .6 * s, b - 78 * s); ctx.lineTo(x + dx * s, b); ctx.stroke(); }
    ctx.fillStyle = "#7A5233"; ctx.fillRect(x - 10 * s, b - 90 * s, 20 * s, 90 * s);
    ctx.fillStyle = "#3E9B55"; ctx.beginPath(); circ(ctx, x, b - 118 * s, 46 * s); circ(ctx, x - 42 * s, b - 94 * s, 34 * s); circ(ctx, x + 44 * s, b - 96 * s, 36 * s); circ(ctx, x - 14 * s, b - 150 * s, 32 * s); circ(ctx, x + 24 * s, b - 148 * s, 30 * s); ctx.fill();
    ctx.fillStyle = "#5FBC72"; ctx.beginPath(); circ(ctx, x - 16 * s, b - 134 * s, 22 * s); circ(ctx, x + 26 * s, b - 160 * s, 14 * s); ctx.fill();
  }
  function house(ctx, x, b, w, hh, wall, roof) {
    ctx.fillStyle = wall; ctx.fillRect(x, b - hh, w, hh);
    ctx.fillStyle = "rgba(0,0,0,.07)"; ctx.fillRect(x + w - 12, b - hh, 12, hh);
    poly(ctx, [[x - 9, b - hh + 2], [x + w * .2, b - hh - 36], [x + w * .8, b - hh - 36], [x + w + 9, b - hh + 2]], roof);
    ctx.strokeStyle = "rgba(0,0,0,.14)"; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 1; i < 3; i++) { ctx.moveTo(x - 9 + i * 8, b - hh - 36 + i * 11); ctx.lineTo(x + w + 9 - i * 8, b - hh - 36 + i * 11); } ctx.stroke();
    ctx.fillStyle = "#7A4A2B"; arch(ctx, x + w * .5 - 11, b, 22, 38); ctx.fill();
    ctx.fillStyle = "#FFF6C9"; ctx.strokeStyle = "#7A4A2B"; ctx.lineWidth = 3;
    for (const wx of [x + 10, x + w - 26]) { ctx.fillRect(wx, b - hh + 16, 16, 16); ctx.strokeRect(wx, b - hh + 16, 16, 16); }
  }
  function hut(ctx, x, b, w) {
    ctx.fillStyle = "#E8C79B"; ctx.fillRect(x, b - 44, w, 44);
    poly(ctx, [[x - 12, b - 40], [x + w / 2, b - 100], [x + w + 12, b - 40]], "#D9A441");
    ctx.strokeStyle = "#B9842B"; ctx.lineWidth = 2; ctx.beginPath(); for (let i = -2; i <= 2; i++) { ctx.moveTo(x + w / 2, b - 100); ctx.lineTo(x + w / 2 + i * w * .26, b - 42); } ctx.stroke();
    ctx.fillStyle = "#6B4426"; arch(ctx, x + w / 2 - 9, b, 18, 30); ctx.fill();
  }
  function temple(ctx, x, b) {
    ctx.fillStyle = "#FFF1D6"; ctx.fillRect(x, b - 46, 100, 46);
    ctx.fillStyle = "#E9C98B"; for (let i = 0; i < 4; i++) ctx.fillRect(x + 8 + i * 25, b - 46, 7, 46);
    for (let i = 0; i < 5; i++) { const w = 74 - i * 11, y = b - 46 - (i + 1) * 20; poly(ctx, [[x + 50 - w / 2, y + 20], [x + 50 - w / 2 + 4, y], [x + 50 + w / 2 - 4, y], [x + 50 + w / 2, y + 20]], i % 2 ? "#E76F51" : "#F4A261"); }
    ctx.fillStyle = "#FFC93C"; ctx.beginPath(); circ(ctx, x + 50, b - 160, 8); ctx.fill();
    ctx.fillStyle = "#E8504A"; ctx.fillRect(x + 49, b - 186, 3, 24); poly(ctx, [[x + 52, b - 186], [x + 68, b - 180], [x + 52, b - 174]], "#E8504A");
  }
  function well(ctx, x, b) {
    ctx.fillStyle = "#8E4A32"; poly(ctx, [[x - 4, b - 56], [x + 25, b - 74], [x + 54, b - 56]]); ctx.fill();
    ctx.fillStyle = "#6B4426"; ctx.fillRect(x + 2, b - 56, 4, 32); ctx.fillRect(x + 44, b - 56, 4, 32);
    ctx.fillStyle = "#B9AFA3"; rr(ctx, x - 2, b - 26, 54, 26, 5); ctx.fill();
    ctx.fillStyle = "#A39A8E"; ctx.fillRect(x + 6, b - 18, 38, 3);
  }
  function drawVillageFar(ctx, w, h) {
    hills(ctx, w, h, "#BCD8EE", h - 10, 100, 3, .6);
    hills(ctx, w, h, "#A8D890", h, 58, 4, 2.0);
    hills(ctx, w, h, "#92CC7A", h, 34, 5, .3);
  }
  function drawVillageMid(ctx, w, h) {
    banyan(ctx, 70, h, 1);
    house(ctx, 170, h, 118, 78, "#F6D76B", "#C75B39");
    hut(ctx, 322, h, 80);
    temple(ctx, 460, h);
    house(ctx, 620, h, 100, 66, "#F28DA6", "#8E4A32");
    house(ctx, 770, h, 128, 96, "#62CDC6", "#B5482F");
    well(ctx, 925, h);
  }
  function drawVillageNear(ctx, w, h) {
    const rnd = seeded(31);
    ctx.fillStyle = "#4FB067"; ctx.beginPath(); for (let x = 0; x < w + 30; x += 34) circ(ctx, x, h - 16, 14 + rnd() * 6); ctx.fill();
    ctx.fillStyle = "#FF9F1C"; ctx.beginPath(); for (let i = 0; i < 14; i++) circ(ctx, rnd() * w, h - 24 - rnd() * 10, 4.5); ctx.fill();
    for (const x of [210, 540]) { ctx.fillStyle = "#E7BC4D"; ctx.beginPath(); ctx.arc(x, h - 6, 32, Math.PI, 0); ctx.fill(); ctx.strokeStyle = "#C79A32"; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(x - 32 + i * 16, h - 6 - Math.sqrt(1024 - Math.pow(i * 16 - 32, 2))); ctx.lineTo(x - 32 + i * 16 - 3, h - 6); } ctx.stroke(); }
    ctx.fillStyle = "#C68E55"; ctx.fillRect(0, h - 26, w, 4); ctx.fillRect(0, h - 12, w, 4);
    for (let x = 6; x < w; x += 42) { rr(ctx, x, h - 34, 8, 34, 3); ctx.fill(); }
  }
  function drawVillagePath(ctx, w, h) {
    ctx.fillStyle = "#8A5A2B"; ctx.fillRect(0, 0, w, 4);
    ctx.fillStyle = "#E0BF84"; ctx.fillRect(0, h * .34, w, 3); ctx.fillRect(0, h * .72, w, 3); // cart tracks
    dashes(ctx, w, h, "#D8B77B", 40, 11); pebbles(ctx, w, h, "#B8956A", 18, 12);
  }
  function drawVillageLawn(ctx, w, h) {
    const rnd = seeded(23);
    for (let y = 6, i = 0; y < h; y += 26, i++) { ctx.fillStyle = i % 2 ? "rgba(255,255,255,.1)" : "rgba(0,70,0,.07)"; ctx.fillRect(0, y, w, 26); }
    for (let y = 22; y < h - 10; y += 52) for (let x = 14 + (y % 3) * 6; x < w; x += 34) tuft(ctx, x, y, .7, "#4E9F3E");
    const petals = ["#FFFFFF", "#FF9EB5", "#FFE066", "#FF9F1C"];
    for (let i = 0; i < 9; i++) flower(ctx, rnd() * w, 30 + rnd() * (h - 70), .9, petals[i % 4]);
  }
  function drawVillageFore(ctx, w, h) {
    const rnd = seeded(41), petals = ["#FFFFFF", "#FF9EB5", "#FFE066"];
    for (let i = 0; i < 9; i++) tuft(ctx, rnd() * w, h - 8 - rnd() * 40, 1.5 + rnd() * .5, "#4E9A33");
    for (let i = 0; i < 4; i++) flower(ctx, rnd() * w, h - 10 - rnd() * 30, 1.6, petals[i % 3]);
  }

  // =================================================================== 2. BEACH
  function boat(ctx, x, y, s) {
    s = s || 1;
    poly(ctx, [[x - 22 * s, y], [x + 22 * s, y], [x + 15 * s, y + 9 * s], [x - 15 * s, y + 9 * s]], "#B5532D");
    ctx.fillStyle = "#8A5A2B"; ctx.fillRect(x - 1, y - 38 * s, 2, 38 * s);
    poly(ctx, [[x + 3 * s, y - 36 * s], [x + 3 * s, y - 4 * s], [x + 22 * s, y - 4 * s]], "#FFFFFF");
    poly(ctx, [[x - 3 * s, y - 30 * s], [x - 3 * s, y - 4 * s], [x - 16 * s, y - 4 * s]], "#FFD166");
  }
  function palm(ctx, x, b, s, lean) { // a palm tree with a curved trunk
    const tx = x + lean * s, ty = b - 150 * s;
    ctx.lineCap = "round"; ctx.strokeStyle = "#8A5A2B"; ctx.lineWidth = 14 * s; ctx.beginPath(); ctx.moveTo(x, b); ctx.quadraticCurveTo(x + lean * .1 * s, b - 80 * s, tx, ty); ctx.stroke();
    ctx.strokeStyle = "#6F4620"; ctx.lineWidth = 3 * s;
    for (let i = 1; i < 7; i++) { const t = i / 7, px = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * (x + lean * .1 * s) + t * t * tx, py = (1 - t) * (1 - t) * b + 2 * (1 - t) * t * (b - 80 * s) + t * t * ty; ctx.beginPath(); ctx.moveTo(px - 6 * s, py); ctx.lineTo(px + 6 * s, py - 2 * s); ctx.stroke(); }
    const fronds = [[-70, 18], [-52, -6], [-26, -22], [0, -30], [26, -22], [52, -6], [72, 18]];
    for (const [dx, dy] of fronds) {
      const ex = tx + dx * s * 1.1, ey = ty + dy * s + 22 * s;
      ctx.strokeStyle = "#2B9650"; ctx.lineWidth = 11 * s; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + dx * .55 * s, ty - 40 * s, ex, ey); ctx.stroke();
      ctx.strokeStyle = "#55C078"; ctx.lineWidth = 4 * s; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + dx * .55 * s, ty - 40 * s, ex, ey); ctx.stroke();
    }
    ctx.fillStyle = "#6B4423"; ctx.beginPath(); circ(ctx, tx - 7 * s, ty + 10 * s, 7 * s); circ(ctx, tx + 7 * s, ty + 12 * s, 7 * s); ctx.fill();
  }
  function drawBeachFar(ctx, w, h) {
    const sea = ctx.createLinearGradient(0, h - 130, 0, h); sea.addColorStop(0, "#3CC8EA"); sea.addColorStop(1, "#1D8FCB");
    ctx.fillStyle = sea; ctx.fillRect(0, h - 130, w, 130);
    ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.fillRect(0, h - 130, w, 3);
    ctx.fillStyle = "#5DB56A"; ctx.beginPath(); ctx.ellipse(560, h - 130, 66, 24, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = "#8A5A2B"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(560, h - 148); ctx.lineTo(566, h - 176); ctx.stroke();
    ctx.strokeStyle = "#2B9650"; ctx.lineWidth = 4; ctx.beginPath(); for (const a of [-2.6, -1.9, -1.2, -.5]) { ctx.moveTo(566, h - 176); ctx.lineTo(566 + Math.cos(a) * 22, h - 176 + Math.sin(a) * 14 + 8); } ctx.stroke();
    const rnd = seeded(7); ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 3; ctx.lineCap = "round";
    for (let r = 0; r < 5; r++) for (let i = 0; i < 6; i++) { const x = 24 + ((i * 130 + (r % 2) * 65 + rnd() * 30) % (w - 48)), y = h - 114 + r * 22; ctx.beginPath(); ctx.arc(x, y, 16, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    boat(ctx, 190, h - 124, 1); boat(ctx, 690, h - 120, .8);
  }
  function lighthouse(ctx, x, b) {
    ctx.fillStyle = "#8D7B68"; ctx.beginPath(); ctx.ellipse(x, b - 4, 54, 16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#A39078"; ctx.beginPath(); ctx.ellipse(x - 10, b - 12, 30, 9, 0, 0, TAU); ctx.fill();
    const top = b - 150, wAt = (y) => 26 - (b - 10 - y) / 140 * 8;
    for (let i = 0; i < 4; i++) { const y0 = b - 10 - i * 35, y1 = y0 - 35; poly(ctx, [[x - wAt(y0), y0], [x + wAt(y0), y0], [x + wAt(y1), y1], [x - wAt(y1), y1]], i % 2 ? "#FFFFFF" : "#E5484D"); }
    ctx.fillStyle = "#2B2A4C"; ctx.fillRect(x - 20, top - 6, 40, 8);
    ctx.fillStyle = "#FFE066"; ctx.fillRect(x - 13, top - 30, 26, 24); glow(ctx, x, top - 18, 46, "255,230,100", .4);
    poly(ctx, [[x - 18, top - 30], [x, top - 52], [x + 18, top - 30]], "#E5484D");
  }
  function cabin(ctx, x, b, c1, c2) {
    ctx.fillStyle = c2; ctx.fillRect(x, b - 62, 82, 62); ctx.fillStyle = c1; for (let i = 0; i < 82; i += 20) ctx.fillRect(x + i, b - 62, 10, 62);
    poly(ctx, [[x - 8, b - 62], [x + 41, b - 96], [x + 90, b - 62]], "#2F8FBF");
    ctx.fillStyle = "#6B4426"; arch(ctx, x + 29, b, 24, 40); ctx.fill();
  }
  function umbrella(ctx, x, b) {
    ctx.fillStyle = "#8A5A2B"; ctx.fillRect(x - 2, b - 84, 4, 84);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? "#FFFFFF" : "#FF6B5B"; ctx.beginPath(); ctx.moveTo(x, b - 84); ctx.arc(x, b - 84, 52, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = "#4FB3D9"; ctx.fillRect(x + 22, b - 8, 70, 8);
  }
  function drawBeachMid(ctx, w, h) {
    hills(ctx, w, h, "#F1D69A", h, 24, 5, .5);
    lighthouse(ctx, 150, h); cabin(ctx, 390, h, "#FF8FA3", "#FFFFFF"); cabin(ctx, 505, h, "#FFD166", "#FFFFFF"); umbrella(ctx, 700, h);
    ctx.fillStyle = "#9A8570"; ctx.beginPath(); ctx.ellipse(850, h - 12, 46, 22, 0, 0, TAU); ctx.ellipse(900, h - 8, 30, 15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#B3A08B"; ctx.beginPath(); ctx.ellipse(838, h - 20, 22, 10, -.2, 0, TAU); ctx.fill();
  }
  function drawBeachNear(ctx, w, h) {
    palm(ctx, 110, h, 1, 40); palm(ctx, 400, h, .8, -34); palm(ctx, 620, h, 1.05, 30);
    const rnd = seeded(3); for (let i = 0; i < 14; i++) tuft(ctx, rnd() * w, h - 2, 1, "#7FBF5A");
  }
  function drawBeachPath(ctx, w, h) {
    ctx.fillStyle = "#B98B55"; ctx.fillRect(0, 0, w, 4);
    dashes(ctx, w, h, "#EBD3A0", 40, 51); pebbles(ctx, w, h, "#D9BE88", 18, 52);
    const rnd = seeded(53); ctx.strokeStyle = "#FFF"; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { const x = 30 + rnd() * (w - 60), y = 22 + rnd() * (h - 40); ctx.fillStyle = "#FFF4EA"; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); ctx.strokeStyle = "#E6B8A2"; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 4.5); ctx.stroke(); }
  }
  function drawBeachSand(ctx, w, h) { // the wet sand below the path
    const rnd = seeded(61);
    ctx.fillStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 3; ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineCap = "round";
    for (let i = 0; i < 5; i++) { const y = 14 + i * 40; ctx.beginPath(); for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(TAU * 3 * x / w + i) * 5); ctx.stroke(); }
    pebbles(ctx, w, h, "#D4B67C", 22, 62);
    for (let i = 0; i < 6; i++) { const x = 30 + rnd() * (w - 60), y = 24 + rnd() * (h - 70); ctx.fillStyle = i % 2 ? "#FF8A65" : "#FF6B8B"; star5(ctx, x, y, 11, rnd() * 2); ctx.fill(); }
    for (let i = 0; i < 5; i++) { const x = 30 + rnd() * (w - 60), y = 30 + rnd() * (h - 70); ctx.fillStyle = "#FFD9C2"; ctx.beginPath(); ctx.moveTo(x, y + 8); ctx.arc(x, y + 8, 12, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.strokeStyle = "#E39A7E"; ctx.lineWidth = 2; ctx.beginPath(); for (let j = -2; j <= 2; j++) { ctx.moveTo(x, y + 8); ctx.lineTo(x + j * 5, y - 3); } ctx.stroke(); }
  }
  function drawBeachFore(ctx, w, h) {
    const rnd = seeded(71);
    for (let i = 0; i < 7; i++) tuft(ctx, rnd() * w, h - 6 - rnd() * 30, 1.5, "#6FAE4C");
    ctx.fillStyle = "#FF8A65"; star5(ctx, 120, h - 30, 22, .3); ctx.fill(); ctx.fillStyle = "#FFF4EA"; star5(ctx, 120, h - 30, 6, .3); ctx.fill();
    ctx.fillStyle = "#FFE0C9"; ctx.beginPath(); ctx.moveTo(400, h - 18); ctx.arc(400, h - 18, 26, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#E39A7E"; ctx.lineWidth = 3; ctx.beginPath(); for (let j = -3; j <= 3; j++) { ctx.moveTo(400, h - 18); ctx.lineTo(400 + j * 8, h - 40); } ctx.stroke();
  }

  // ================================================================== 3. JUNGLE
  function jungleTree(ctx, x, b, w, top) {
    ctx.fillStyle = "#6B4A2E";
    poly(ctx, [[x - w / 2 - 16, b], [x - w / 2, b - 50], [x - w / 2, top], [x + w / 2, top], [x + w / 2, b - 50], [x + w / 2 + 16, b]], "#6B4A2E");
    ctx.strokeStyle = "#553A22"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath();
    for (let i = -1; i <= 1; i++) { ctx.moveTo(x + i * w * .28, top + 20); ctx.lineTo(x + i * w * .3, b - 10); } ctx.stroke();
    ctx.fillStyle = "#2C8A55"; ctx.beginPath(); circ(ctx, x, top + 6, w * 1.9); circ(ctx, x - w * 1.6, top + 30, w * 1.3); circ(ctx, x + w * 1.6, top + 26, w * 1.4); ctx.fill();
    ctx.fillStyle = "#3DA56A"; ctx.beginPath(); circ(ctx, x - w * .5, top - 6, w * 1.1); circ(ctx, x + w * 1.1, top + 8, w * .8); ctx.fill();
    ctx.strokeStyle = "#3F7F3A"; ctx.lineWidth = 4; ctx.lineCap = "round";
    for (const dx of [-1.5, -.6, .8, 1.7]) { ctx.beginPath(); ctx.moveTo(x + dx * w, top + 40); ctx.quadraticCurveTo(x + dx * w + 14, top + 80, x + dx * w - 4, top + 110 + Math.abs(dx) * 14); ctx.stroke(); }
  }
  function waterfall(ctx, x, b) {
    poly(ctx, [[x - 96, b], [x - 70, b - 150], [x - 30, b - 190], [x + 60, b - 190], [x + 98, b - 150], [x + 120, b]], "#7C6A58");
    ctx.fillStyle = "#6A5948"; poly(ctx, [[x - 96, b], [x - 70, b - 150], [x - 54, b - 140], [x - 66, b]], "#6A5948");
    ctx.fillStyle = "#4EA05A"; ctx.beginPath(); circ(ctx, x - 40, b - 186, 18); circ(ctx, x + 10, b - 192, 20); circ(ctx, x + 64, b - 186, 17); ctx.fill();
    const g = ctx.createLinearGradient(0, b - 190, 0, b - 20); g.addColorStop(0, "#EAFBFF"); g.addColorStop(1, "#78CDF2");
    ctx.fillStyle = g; ctx.fillRect(x - 20, b - 190, 44, 172);
    ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = 3; ctx.beginPath(); for (const dx of [-10, 0, 10]) { ctx.moveTo(x + dx, b - 180); ctx.lineTo(x + dx - 1, b - 30); } ctx.stroke();
    ctx.fillStyle = "#8AD6F5"; ctx.beginPath(); ctx.ellipse(x + 2, b - 14, 64, 14, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.beginPath(); circ(ctx, x - 16, b - 18, 9); circ(ctx, x + 6, b - 20, 12); circ(ctx, x + 24, b - 17, 8); ctx.fill();
  }
  function drawJungleFar(ctx, w, h) {
    hills(ctx, w, h, "#79BFA6", h - 20, 110, 3, .2);
    hills(ctx, w, h, "#5FAE96", h, 72, 4, 1.3);
    const g = ctx.createLinearGradient(0, h - 90, 0, h); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,.65)");
    ctx.fillStyle = g; ctx.fillRect(0, h - 90, w, 90);
  }
  function drawJungleMid(ctx, w, h) {
    jungleTree(ctx, 100, h, 40, 60); waterfall(ctx, 610, h - 6); jungleTree(ctx, 360, h, 32, 110); jungleTree(ctx, 880, h, 44, 70);
  }
  function drawJungleNear(ctx, w, h) {
    ctx.fillStyle = "#2F8F4C"; ctx.beginPath(); for (let x = -6; x < w + 30; x += 36) circ(ctx, x, h - 14, 24); ctx.fill();
    for (const x of [80, 300, 520, 660]) for (let i = 0; i < 5; i++) leaf(ctx, x, h - 8, 90 + (i % 2) * 26, 16, (-150 + i * 30) * D, i % 2 ? "#3FA95C" : "#2E8B4E", "rgba(0,60,20,.35)");
    const petals = ["#FF5A5F", "#FF8FA3"]; ctx.lineCap = "round";
    [[140, 74], [360, 58], [560, 80], [690, 50]].forEach(([x, y], i) => { ctx.fillStyle = petals[i % 2]; for (let k = 0; k < 5; k++) { const a = k * 1.2566; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 9, h - y + Math.sin(a) * 9, 7, 0, TAU); ctx.fill(); } ctx.fillStyle = "#FFD84D"; ctx.beginPath(); ctx.arc(x, h - y, 5, 0, TAU); ctx.fill(); });
  }
  function drawJunglePath(ctx, w, h) {
    ctx.fillStyle = "#6A4A2A"; ctx.fillRect(0, 0, w, 4);
    dashes(ctx, w, h, "#C29A62", 38, 81); pebbles(ctx, w, h, "#A97F4C", 16, 82);
    const rnd = seeded(83); ctx.strokeStyle = "#B28650"; ctx.lineWidth = 5; ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) { const x = 40 + rnd() * (w - 120), y = 22 + rnd() * (h - 44); ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 30, y - 12 + rnd() * 24, x + 70, y); ctx.stroke(); }
    for (let i = 0; i < 5; i++) leaf(ctx, 20 + rnd() * (w - 60), 20 + rnd() * (h - 40), 16, 5, rnd() * 6, i % 2 ? "#B7A04A" : "#8BB04A", null);
  }
  function drawJungleLawn(ctx, w, h) {
    const rnd = seeded(91);
    for (let i = 0; i < 9; i++) { const x = rnd() * w, y = 38 + rnd() * (h - 60); for (let k = 0; k < 4; k++) leaf(ctx, x, y, 34 + rnd() * 12, 7, (-150 + k * 40) * D, k % 2 ? "#3F9F4B" : "#2F8A42", "rgba(0,50,10,.3)"); }
    for (let i = 0; i < 16; i++) tuft(ctx, rnd() * w, 16 + rnd() * (h - 36), .9, "#3A9440");
    const petals = ["#FF5A5F", "#FF8FA3", "#FFB84D"];
    for (let i = 0; i < 7; i++) flower(ctx, rnd() * w, 34 + rnd() * (h - 60), 1, petals[i % 3], "#2F8A42");
  }
  function drawJungleFore(ctx, w, h) {
    for (const x of [30, 170, 330, 470]) for (let i = 0; i < 4; i++) leaf(ctx, x, h + 6, 80 + (i % 2) * 20, 15, (-140 + i * 32) * D, i % 2 ? "#2E8B4E" : "#247A40", "rgba(0,40,10,.35)");
  }

  // ================================================================= 4. NIGHT SKY
  function nightHouse(ctx, x, b, w, hh, roofH, lit) {
    ctx.fillStyle = "#221B5E"; ctx.fillRect(x, b - hh, w, hh);
    poly(ctx, [[x - 6, b - hh], [x + w / 2, b - hh - roofH], [x + w + 6, b - hh]], "#2B2370");
    for (let i = 0; i < lit; i++) { const wx = x + 10 + i * ((w - 20) / Math.max(1, lit)), wy = b - hh + 16 + (i % 2) * 22; glow(ctx, wx + 6, wy + 6, 24, "255,215,106", .3); ctx.fillStyle = "#FFD76A"; ctx.fillRect(wx, wy, 12, 14); }
  }
  function pine(ctx, x, b, s) {
    ctx.fillStyle = "#17304F"; ctx.fillRect(x - 5 * s, b - 20 * s, 10 * s, 20 * s);
    for (let i = 0; i < 3; i++) poly(ctx, [[x - (38 - i * 8) * s, b - (14 + i * 34) * s], [x, b - (62 + i * 34) * s], [x + (38 - i * 8) * s, b - (14 + i * 34) * s]], "#17304F");
  }
  function firefly(ctx, x, y, r) { glow(ctx, x, y, r * 2.4, "210,255,120", .45); ctx.fillStyle = "#F4FFC2"; ctx.beginPath(); ctx.arc(x, y, r * .35, 0, TAU); ctx.fill(); }
  function mushroom(ctx, x, y, s, cap, rgb) {
    glow(ctx, x, y - 10 * s, 34 * s, rgb, .35);
    ctx.fillStyle = "#E9E3FF"; rr(ctx, x - 4 * s, y - 14 * s, 8 * s, 16 * s, 3 * s); ctx.fill();
    ctx.fillStyle = cap; ctx.beginPath(); ctx.moveTo(x - 17 * s, y - 12 * s); ctx.arc(x, y - 12 * s, 17 * s, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.8)"; ctx.beginPath(); circ(ctx, x - 7 * s, y - 20 * s, 2.5 * s); circ(ctx, x + 5 * s, y - 24 * s, 2 * s); circ(ctx, x + 9 * s, y - 17 * s, 2 * s); ctx.fill();
  }
  function drawNightFar(ctx, w, h) {
    hills(ctx, w, h, "#3E3190", h - 14, 110, 3, .8); hills(ctx, w, h, "#2F2678", h, 72, 4, 2.2);
  }
  function drawNightMid(ctx, w, h) {
    nightHouse(ctx, 40, h, 84, 58, 34, 2); nightHouse(ctx, 150, h, 70, 76, 30, 2); nightHouse(ctx, 250, h, 96, 52, 30, 3);
    // observatory with a dome, a slit of light and a telescope
    ctx.fillStyle = "#221B5E"; ctx.fillRect(430, h - 78, 110, 78);
    ctx.fillStyle = "#2B2370"; ctx.beginPath(); ctx.moveTo(425, h - 78); ctx.arc(485, h - 78, 60, Math.PI, 0); ctx.closePath(); ctx.fill();
    glow(ctx, 485, h - 118, 60, "255,215,106", .35); ctx.fillStyle = "#FFD76A"; ctx.fillRect(480, h - 138, 11, 60);
    ctx.strokeStyle = "#2B2370"; ctx.lineWidth = 12; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(500, h - 124); ctx.lineTo(560, h - 190); ctx.stroke();
    ctx.strokeStyle = "#FFD76A"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(558, h - 188); ctx.lineTo(563, h - 194); ctx.stroke();
    ctx.fillStyle = "#FFD76A"; ctx.beginPath(); circ(ctx, 458, h - 52, 7); circ(ctx, 512, h - 52, 7); ctx.fill();
    // tower with a glowing crystal
    ctx.fillStyle = "#221B5E"; poly(ctx, [[700, h], [708, h - 170], [738, h - 170], [746, h]], "#221B5E");
    ctx.fillStyle = "#2B2370"; ctx.fillRect(696, h - 180, 56, 12);
    glow(ctx, 723, h - 206, 60, "125,249,255", .5); ctx.fillStyle = "#9BFBFF"; poly(ctx, [[723, h - 232], [737, h - 206], [723, h - 180], [709, h - 206]], "#9BFBFF");
    nightHouse(ctx, 800, h, 78, 64, 34, 2); nightHouse(ctx, 900, h, 66, 84, 28, 2);
  }
  function drawNightNear(ctx, w, h) {
    ctx.fillStyle = "#1B4859"; ctx.beginPath(); for (let x = 0; x < w + 30; x += 40) circ(ctx, x, h - 10, 26); ctx.fill();
    pine(ctx, 70, h, 1.1); pine(ctx, 190, h, .8); pine(ctx, 400, h, 1.2); pine(ctx, 530, h, .9); pine(ctx, 660, h, 1.05);
    const rnd = seeded(97); for (let i = 0; i < 11; i++) firefly(ctx, 20 + rnd() * (w - 40), 30 + rnd() * (h - 70), 5 + rnd() * 3);
  }
  function drawNightPath(ctx, w, h) {
    ctx.fillStyle = "#2A2870"; ctx.fillRect(0, 0, w, 4);
    ctx.fillStyle = "rgba(160,150,255,.3)"; ctx.fillRect(0, 4, w, 3);
    dashes(ctx, w, h, "#8987D0", 38, 101); pebbles(ctx, w, h, "#5A58A0", 16, 102);
    const rnd = seeded(103);
    for (let i = 0; i < 6; i++) { const x = 20 + rnd() * (w - 40), y = 20 + rnd() * (h - 36); glow(ctx, x, y, 16, "125,249,255", .5); ctx.fillStyle = "#B8FCFF"; poly(ctx, [[x, y - 7], [x + 4, y], [x, y + 7], [x - 4, y]], "#B8FCFF"); }
  }
  function drawNightLawn(ctx, w, h) {
    const rnd = seeded(111);
    for (let i = 0; i < 24; i++) tuft(ctx, rnd() * w, 16 + rnd() * (h - 36), .9, "#3FA3A8");
    const caps = [["#FF6BD6", "255,107,214"], ["#6BE6FF", "107,230,255"], ["#B58CFF", "181,140,255"]];
    for (let i = 0; i < 5; i++) { const [c, rgb] = caps[i % 3]; mushroom(ctx, 30 + rnd() * (w - 60), 52 + rnd() * (h - 80), .8 + rnd() * .3, c, rgb); }
    for (let i = 0; i < 6; i++) firefly(ctx, rnd() * w, 20 + rnd() * (h - 40), 4 + rnd() * 2);
  }
  function drawNightFore(ctx, w, h) {
    const rnd = seeded(121);
    for (let i = 0; i < 10; i++) tuft(ctx, rnd() * w, h - 8 - rnd() * 36, 1.5 + rnd() * .5, "#1D6B73");
    for (let i = 0; i < 4; i++) firefly(ctx, rnd() * w, 10 + rnd() * (h - 30), 5);
  }

  // ==================================================================== themes
  /*
   * Each theme: colours for the sky and ground, the scrolling layers
   * [id, speed factor, tile width, y, height, draw function], and the ground details.
   * The speed factor makes far layers move slower than near ones (parallax).
   */
  const THEMES = {
    1: { // sunny village
      sky: [[0, "#78CDF5"], [.7, "#C6EBF7"], [1, "#FFF0CC"]], orb: { r: 30, core: "#FFD84D", rgb: "255,225,110" },
      path: "#EBCB94", lawn: "#A3D86B", lawnTop: "#93CF5E",
      layers: [["clouds", .05, 800, 30, 240, cloudsLayer("rgba(255,255,255,.92)")], ["far", .12, 780, GROUND_Y - 190, 190, drawVillageFar], ["mid", .28, 1000, GROUND_Y - 220, 220, drawVillageMid], ["near", .5, 700, GROUND_Y - 60, 60, drawVillageNear]],
      pathDraw: drawVillagePath, lawnDraw: drawVillageLawn, foreDraw: drawVillageFore,
    },
    2: { // beach
      sky: [[0, "#52C7F0"], [.65, "#BDEBFA"], [1, "#FFF4D6"]], orb: { r: 30, core: "#FFE066", rgb: "255,230,120" },
      path: "#F8E6B8", lawn: "#EFD39A", lawnTop: "#E6C688",
      layers: [["clouds", .05, 800, 30, 240, cloudsLayer("rgba(255,255,255,.95)")], ["far", .1, 800, GROUND_Y - 190, 190, drawBeachFar], ["mid", .28, 1000, GROUND_Y - 220, 220, drawBeachMid], ["near", .5, 720, GROUND_Y - 200, 200, drawBeachNear]],
      pathDraw: drawBeachPath, lawnDraw: drawBeachSand, foreDraw: drawBeachFore,
    },
    3: { // jungle
      sky: [[0, "#7FD8B0"], [.6, "#D5F2B5"], [1, "#FFF6B8"]], orb: { r: 32, core: "#FFF3A8", rgb: "255,245,150" },
      path: "#D2A870", lawn: "#58B455", lawnTop: "#4AA449",
      layers: [["mist", .05, 800, 40, 240, cloudsLayer("rgba(255,255,255,.55)")], ["far", .1, 800, GROUND_Y - 210, 210, drawJungleFar], ["mid", .28, 1000, GROUND_Y - 290, 290, drawJungleMid], ["near", .55, 720, GROUND_Y - 190, 190, drawJungleNear]],
      pathDraw: drawJunglePath, lawnDraw: drawJungleLawn, foreDraw: drawJungleFore,
    },
    4: { // night sky
      sky: [[0, "#0F0E3A"], [.55, "#352A86"], [1, "#C46BB5"]], orb: { r: 34, core: "#FFF3C4", rgb: "255,240,190", moon: true }, stars: true,
      path: "#6E6CB6", lawn: "#2C7F86", lawnTop: "#256D75",
      layers: [["clouds", .05, 800, 40, 240, cloudsLayer("rgba(170,140,240,.3)")], ["far", .1, 800, GROUND_Y - 200, 200, drawNightFar], ["mid", .28, 1000, GROUND_Y - 250, 250, drawNightMid], ["near", .5, 720, GROUND_Y - 180, 180, drawNightNear]],
      pathDraw: drawNightPath, lawnDraw: drawNightLawn, foreDraw: drawNightFore,
    },
  };
  const THEME_COUNT = Object.keys(THEMES).length;

  // ---------------------------------------------------------- build and draw
  let vignette = null, theme = THEMES[1], themeId = 0, base = null, layers = [], fore = null, curVw = 390, curK = 0;

  function makeCanvas(w, h, k, fn) {
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    const x = c.getContext("2d"); x.scale(k, k); fn(x, w, h);
    return c;
  }
  function paintBase(ctx, vw, T) { // everything that never scrolls: sky, stars, sun or moon, the ground colours
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    for (const [at, col] of T.sky) g.addColorStop(at, col);
    ctx.fillStyle = g; ctx.fillRect(0, 0, vw, GROUND_Y);
    if (T.stars) {
      const rnd = seeded(77);
      for (let i = 0; i < 90; i++) {
        const x = rnd() * vw, y = rnd() * (GROUND_Y - 160), r = .7 + rnd() * 1.7;
        ctx.fillStyle = `rgba(255,255,255,${(.5 + rnd() * .5).toFixed(2)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        if (i % 11 === 0) { ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); ctx.stroke(); }
      }
    }
    const o = T.orb, ox = vw - 74, oy = 150;
    glow(ctx, ox, oy, o.r * 2.8, o.rgb, .6);
    ctx.fillStyle = o.core; ctx.beginPath(); ctx.arc(ox, oy, o.r, 0, TAU); ctx.fill();
    if (o.moon) { ctx.fillStyle = "rgba(190,170,110,.35)"; ctx.beginPath(); circ(ctx, ox - 10, oy - 8, 7); circ(ctx, ox + 11, oy + 6, 5); circ(ctx, ox - 4, oy + 14, 4); ctx.fill(); }
    const pg = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + PATH_H); pg.addColorStop(0, shade(T.path, .1)); pg.addColorStop(1, shade(T.path, -.1));
    ctx.fillStyle = pg; ctx.fillRect(0, GROUND_Y, vw, PATH_H);
    const lg = ctx.createLinearGradient(0, GROUND_Y + PATH_H, 0, VH); lg.addColorStop(0, shade(T.lawn, .06)); lg.addColorStop(1, shade(T.lawn, -.22));
    ctx.fillStyle = lg; ctx.fillRect(0, GROUND_Y + PATH_H, vw, VH - GROUND_Y - PATH_H);
    ctx.fillStyle = T.lawnTop; ctx.fillRect(0, GROUND_Y + PATH_H, vw, 6);
    const sg = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 16); sg.addColorStop(0, "rgba(0,0,0,.14)"); sg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sg; ctx.fillRect(0, GROUND_Y, vw, 16); // soft shade where the scenery meets the path
  }
  function build(k, vw) {
    curK = k; curVw = vw;
    const T = theme, L = (id, factor, tileW, y, h, fn) => ({ id, factor, tileW, y, h, canvas: makeCanvas(tileW, h, k, (c) => fn(c, tileW, h)) });
    base = makeCanvas(vw, VH, k, (ctx) => paintBase(ctx, vw, T));
    const haze = T.sky[T.sky.length - 1][1];
    layers = T.layers.map(([id, f, tw, y, h, fn]) => L(id, f, tw, y, h, (c, w, hh) => {
      fn(c, w, hh);
      if (id === "clouds" || id === "mist") return;
      c.globalCompositeOperation = "source-atop"; // only tint what was drawn
      const lit = c.createLinearGradient(0, 0, 0, hh); lit.addColorStop(0, "rgba(255,255,255,.16)"); lit.addColorStop(.55, "rgba(255,255,255,0)"); lit.addColorStop(1, "rgba(0,0,0,.16)");
      c.fillStyle = lit; c.fillRect(0, 0, w, hh);
      if (f <= .12) { c.globalAlpha = .3; c.fillStyle = haze; c.fillRect(0, 0, w, hh); } // far away: fade into the sky
      else if (f < .4) { c.globalAlpha = .1; c.fillStyle = haze; c.fillRect(0, 0, w, hh); }
      c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
    }));
    vignette = makeCanvas(vw, VH, k, (ctx) => {
      const g = ctx.createRadialGradient(vw / 2, VH * .45, VH * .3, vw / 2, VH * .45, VH * .75);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(20,10,40,.22)"); ctx.fillStyle = g; ctx.fillRect(0, 0, vw, VH);
    });
    layers.push(L("path", 1, 780, GROUND_Y, PATH_H, T.pathDraw), L("lawn", 1, 640, GROUND_Y + PATH_H, VH - GROUND_Y - PATH_H, T.lawnDraw));
    fore = L("fore", 1.6, 560, VH - 110, 110, T.foreDraw);
  }
  /** Choose the scene for a level (1 to 4; anything else uses the nearest). Rebuilds only if it changed. */
  function setTheme(levelId) {
    const id = THEMES[levelId] ? levelId : (levelId > THEME_COUNT ? THEME_COUNT : 1);
    if (id === themeId) return;
    themeId = id; theme = THEMES[id];
    if (curK) build(curK, curVw);
  }
  function slide(ctx, layer, scroll) {
    const off = (scroll * layer.factor) % layer.tileW;
    for (let x = -off; x < curVw; x += layer.tileW) ctx.drawImage(layer.canvas, x, layer.y, layer.tileW, layer.h);
  }
  function backdrop(ctx, scroll) { ctx.drawImage(base, 0, 0, curVw, VH); for (const l of layers) slide(ctx, l, scroll); }
  function foreground(ctx, scroll) { if (fore) slide(ctx, fore, scroll); if (vignette) ctx.drawImage(vignette, 0, 0, curVw, VH); }

  // ------------------------------- the boy and the chasing teacher (original characters)
  // One drawing, two looks: the teacher is the same figure, taller, with her own colours, a bun and glasses.
  const BOY = { scale: 1, skin: "#A5683F", skinDark: "#8A5430", hair: "#241A16", shirt: "#FFC93C", shirtDark: "#E9A91F", shorts: "#2F4B9A", leg: "#A5683F", legFar: "#8A5430", shoe: "#FFFFFF", shoeFar: "#E6E2F2", stripe: "#E8504A", pack: "#E8504A", packDark: "#B93A36" };
  const GIRL = { scale: 1, girl: true, skin: "#9C5E36", skinDark: "#80492A", hair: "#241A16", shirt: "#FF7BAC", shirtDark: "#E85D90", shorts: "#6C4AD8", leg: "#9C5E36", legFar: "#80492A", shoe: "#FFFFFF", shoeFar: "#E6E2F2", stripe: "#8E5CF7", pack: "#3BB3E8", packDark: "#2A8FBF" };
  const TEACHER = { scale: 1.22, teacher: true, skin: "#8D5636", skinDark: "#744529", hair: "#1A1412", shirt: "#2EA39A", shirtDark: "#228078", shorts: "#5B3B8C", leg: "#5B3B8C", legFar: "#4A2F73", shoe: "#7A4A2B", shoeFar: "#5E3A22", stripe: "#FFC93C" };
  const OB_SCALE = 1.5;                   // obstacles are drawn this much bigger than their sketches
  const OBSTACLE_H = 30 * OB_SCALE;       // the tallest obstacle; the game checks the jump against this
  const L1 = 25, L2 = 25, A1 = 16, A2 = 15;
  function legPose(phase) { // 4 frames: the thigh swings and the knee bends as the leg comes through
    const a = 32 * D * Math.cos(TAU * phase);
    const bend = (8 + 62 * Math.max(0, -Math.sin(TAU * phase))) * D;
    return { a, b: a - bend };
  }
  const OUTLINE = "rgba(45,25,20,.85)";
  function limb(ctx, pts, w, col) { // a dark outline underneath, then the colour: a clean cartoon look
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = w + 3; ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  }
  function legPts(hx, hy, p) {
    const kx = hx + L1 * Math.sin(p.a), ky = hy + L1 * Math.cos(p.a);
    return [[hx, hy], [kx, ky], [kx + L2 * Math.sin(p.b), ky + L2 * Math.cos(p.b)]];
  }
  function armPts(sx, sy, a, bend) {
    const ex = sx + A1 * Math.sin(a), ey = sy + A1 * Math.cos(a);
    return [[sx, sy], [ex, ey], [ex + A2 * Math.sin(a + bend), ey + A2 * Math.cos(a + bend)]];
  }
  function shoe(ctx, f, col, stripe) {
    ctx.strokeStyle = col; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(f[0] - 1, f[1] - 3); ctx.lineTo(f[0] + 8, f[1] - 3); ctx.stroke();
    ctx.strokeStyle = stripe; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(f[0] + 1, f[1] - 1); ctx.lineTo(f[0] + 9, f[1] - 1); ctx.stroke();
  }
  /**
   * Draw the boy (or, with o.look = "teacher", the teacher) standing at x, facing right.
   * mode: "run" | "idle" | "cheer" | "stumble".
   * o.lift: height of a jump in world px.  o.tilt: lean forward in radians (a stumble).
   * o.frame: seconds per run frame (shorter when running faster, so the feet keep up).
   */
  function person(ctx, x, mode, t, o) {
    o = o || {};
    const C = o.look === "teacher" ? TEACHER : o.look === "girl" ? GIRL : BOY;
    ctx.save(); ctx.translate(x, FEET_Y); ctx.scale(C.scale, C.scale); ctx.lineCap = "round"; ctx.lineJoin = "round";
    let near, far, armNear, armFar, jump = 0, bendNear = 75 * D, bendFar = 75 * D, mouthOpen = false;
    if (mode === "run") {
      const ph = (Math.floor(t / (o.frame || .12)) % 4) / 4;
      near = legPose(ph); far = legPose(ph + .5);
      armNear = -near.a * 1.35; armFar = -far.a * 1.35;
    } else if (mode === "cheer") {
      near = { a: 8 * D, b: 8 * D }; far = { a: -8 * D, b: -8 * D };
      armNear = 168 * D; armFar = 196 * D; bendNear = 4 * D; bendFar = -4 * D;
      jump = Math.abs(Math.sin(t * 9)) * 12; mouthOpen = true;
    } else if (mode === "stumble") { // tripping: one leg caught behind, arms thrown forward
      near = legPose(.25); far = legPose(.6);
      armNear = 112 * D; armFar = 86 * D; bendNear = 12 * D; bendFar = 12 * D; mouthOpen = true;
    } else {
      near = { a: 5 * D, b: 5 * D }; far = { a: -5 * D, b: -5 * D };
      armNear = -4 * D; armFar = 6 * D; bendNear = 10 * D; bendFar = 8 * D;
    }
    const depth = (p) => L1 * Math.cos(p.a) + L2 * Math.cos(p.b);
    const hx = 0, breathe = mode === "idle" ? Math.sin(t * 3) * .9 : 0;
    const lift = (o.lift || 0) / C.scale;
    ctx.fillStyle = "rgba(0,0,0,.15)"; ctx.beginPath(); ctx.ellipse(2, 3, Math.max(10, 25 - jump * .4 - lift * .15), 5, 0, 0, TAU); ctx.fill(); // shadow stays on the ground
    ctx.translate(0, -lift);
    if (o.tilt) ctx.rotate(o.tilt); // lean around the feet
    const hy = -Math.max(depth(near), depth(far)) - jump + breathe; // the lowest foot always touches the ground
    const lean = mode === "run" ? 3 : 0;
    const sx = hx + lean, sy = hy - 38; // shoulder
    if (C.pack) {
      ctx.fillStyle = C.packDark; rr(ctx, sx - 24, sy - 2, 17, 30, 7); ctx.fill();
      ctx.fillStyle = C.pack; rr(ctx, sx - 24, sy - 4, 16, 27, 7); ctx.fill();
      ctx.fillStyle = C.packDark; ctx.fillRect(sx - 22, sy + 8, 12, 3);
    }
    limb(ctx, armPts(sx, sy + 3, armFar, bendFar), 8.5, C.skinDark);
    const fl = legPts(hx, hy, far); limb(ctx, fl, 9.5, C.legFar); shoe(ctx, fl[2], C.shoeFar, C.stripe);
    limb(ctx, [[hx + lean * .3, hy - 4], [sx, sy + 2]], 25, C.shirt);
    ctx.strokeStyle = C.shirtDark; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(sx - 10, sy + 6); ctx.lineTo(sx - 9, hy - 10); ctx.stroke();
    if (!C.girl) limb(ctx, [[hx, hy - 5], [hx, hy + 6]], 27, C.shorts);
    const nl = legPts(hx, hy, near); limb(ctx, nl, 10.5, C.leg); shoe(ctx, nl[2], C.shoe, C.stripe);
    if (C.girl) { poly(ctx, [[hx - 12, hy - 10], [hx + 12, hy - 10], [hx + 19, hy + 12], [hx - 19, hy + 12]], C.shorts); ctx.fillStyle = "rgba(255,255,255,.25)"; ctx.fillRect(hx - 18, hy + 6, 36, 3); } // skirt
    const nearArm = () => limb(ctx, armPts(sx, sy + 3, armNear, bendNear), 9.5, C.skin);
    if (mode === "cheer") nearArm(); // arms up: draw them first so the face stays visible
    const hcx = sx + 3, hcy = sy - 23; // head
    limb(ctx, [[sx, sy], [hcx - 1, hcy + 10]], 9, C.skin);
    if (C.teacher) { ctx.fillStyle = C.hair; ctx.beginPath(); ctx.arc(hcx - 15, hcy - 10, 8.5, 0, TAU); ctx.fill(); } // hair bun
    if (C.girl) { // a bouncing ponytail with a bow
      const swing = mode === "run" ? Math.sin(t * 14) * .25 : 0;
      ctx.fillStyle = C.hair; ctx.beginPath(); ctx.ellipse(hcx - 21, hcy + 3, 7.5, 15, .55 + swing, 0, TAU); ctx.fill();
      poly(ctx, [[hcx - 15, hcy - 9], [hcx - 24, hcy - 16], [hcx - 22, hcy - 4]], "#E8504A"); poly(ctx, [[hcx - 15, hcy - 9], [hcx - 8, hcy - 18], [hcx - 6, hcy - 7]], "#E8504A");
    }
    ctx.fillStyle = C.skinDark; ctx.beginPath(); ctx.arc(hcx - 4, hcy + 2, 4.5, 0, TAU); ctx.fill();
    const fg = ctx.createRadialGradient(hcx + 5, hcy - 4, 3, hcx, hcy, 19); fg.addColorStop(0, shade(C.skin, .12)); fg.addColorStop(1, shade(C.skin, -.1));
    ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(hcx, hcy, 17.5, 0, TAU); ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = C.hair; ctx.beginPath();
    ctx.arc(hcx - .5, hcy - 1, 18.6, -.16 * Math.PI, .8 * Math.PI, true);
    ctx.quadraticCurveTo(hcx - 6, hcy - 6, hcx + 2, hcy - 8); ctx.quadraticCurveTo(hcx + 10, hcy - 9, hcx + 17, hcy - 5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hcx - 1, hcy - 2, 14, 1.15 * Math.PI, 1.55 * Math.PI); ctx.stroke(); // hair shine
    ctx.fillStyle = shade(C.skin, -.18); ctx.beginPath(); ctx.ellipse(hcx + 16.5, hcy + 3, 2.4, 3.2, 0, 0, TAU); ctx.fill(); // nose
    const blink = (t % 3.2) > 3.05;
    if (blink) { ctx.strokeStyle = C.hair; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(hcx + 5, hcy + 1); ctx.lineTo(hcx + 11, hcy + 1); ctx.stroke(); }
    else {
      ctx.fillStyle = "#1F1A2E"; ctx.beginPath(); ctx.ellipse(hcx + 8, hcy + 1, 2.8, 3.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(hcx + 9, hcy - .3, 1, 0, TAU); ctx.fill();
    }
    if (C.teacher) { ctx.strokeStyle = "#2B2A4C"; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(hcx + 8, hcy + 1, 5.2, 0, TAU); ctx.moveTo(hcx + 2.8, hcy); ctx.lineTo(hcx - 3, hcy - 1); ctx.stroke(); } // glasses
    if (C.girl && !blink) { ctx.strokeStyle = "#1F1A2E"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(hcx + 10, hcy - 2); ctx.lineTo(hcx + 13, hcy - 4.5); ctx.stroke(); } // eyelash
    ctx.strokeStyle = C.hair; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hcx + 5, hcy - 6); ctx.lineTo(hcx + 11, hcy - 6.5); ctx.stroke();
    ctx.fillStyle = "rgba(255,120,110,.35)"; ctx.beginPath(); ctx.arc(hcx + 10, hcy + 8, 3.6, 0, TAU); ctx.fill();
    if (mouthOpen) { ctx.fillStyle = "#6B2430"; ctx.beginPath(); ctx.arc(hcx + 8, hcy + 8, 4.6, 0, Math.PI); ctx.closePath(); ctx.fill(); }
    else { ctx.strokeStyle = "#6B2430"; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(hcx + 7, hcy + 6, 4.5, .15 * Math.PI, .85 * Math.PI); ctx.stroke(); }
    if (mode !== "cheer") nearArm(); // near arm in front of the body
    ctx.restore();
  }

  // ------------------------------------------- obstacles: small and low, easy to jump
  // Three kinds per scene, all no taller than OBSTACLE_H, drawn with a soft dark outline so they pop off the path.
  const ink = (ctx, col) => { ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke(); };
  function dome(ctx, x, b, rx, ry) { ctx.beginPath(); ctx.ellipse(x, b - 2, rx, ry, 0, Math.PI, 0); ctx.closePath(); }
  const OBSTACLES = {
    1: [
      (ctx, x, b) => { // grey rock with moss
        ctx.fillStyle = "#9C9188"; dome(ctx, x, b, 22, 22); ctx.fill(); ink(ctx, "#6F665E");
        ctx.fillStyle = "#B8AFA6"; ctx.beginPath(); ctx.ellipse(x - 7, b - 15, 7, 3.5, -.3, 0, TAU); ctx.fill();
        ctx.fillStyle = "#6DBB4B"; ctx.beginPath(); circ(ctx, x + 6, b - 21, 4); circ(ctx, x + 11, b - 19, 3); ctx.fill();
      },
      (ctx, x, b) => { // hay bale
        ctx.fillStyle = "#E8BE4F"; rr(ctx, x - 22, b - 26, 44, 26, 8); ctx.fill(); ink(ctx, "#B88A2A");
        ctx.strokeStyle = "#D2A23C"; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(x - 19, b - 26 + i * 6.5); ctx.lineTo(x + 19, b - 26 + i * 6.5); } ctx.stroke();
        ctx.fillStyle = "#8A5A2B"; ctx.fillRect(x - 10, b - 26, 3, 26); ctx.fillRect(x + 7, b - 26, 3, 26);
      },
      (ctx, x, b) => { // wooden crate
        ctx.fillStyle = "#C68E55"; rr(ctx, x - 15, b - 28, 30, 28, 3); ctx.fill(); ink(ctx, "#8A5A2B");
        ctx.strokeStyle = "#9E6B3A"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 12, b - 25); ctx.lineTo(x + 12, b - 3); ctx.moveTo(x + 12, b - 25); ctx.lineTo(x - 12, b - 3); ctx.stroke();
      },
    ],
    2: [
      (ctx, x, b) => { // sandcastle with a flag
        ctx.fillStyle = "#E9C27A"; ctx.beginPath(); ctx.rect(x - 20, b - 18, 40, 18); ctx.rect(x - 20, b - 27, 10, 9); ctx.rect(x + 10, b - 27, 10, 9); ctx.rect(x - 5, b - 25, 10, 7); ctx.fill(); ink(ctx, "#B9914C");
        ctx.fillStyle = "#B9914C"; arch(ctx, x - 4, b, 8, 10); ctx.fill();
        ctx.fillStyle = "#E8504A"; ctx.fillRect(x - 1, b - 36, 2, 11); poly(ctx, [[x + 1, b - 36], [x + 10, b - 32], [x + 1, b - 28]], "#E8504A");
      },
      (ctx, x, b) => { // a cheerful crab
        ctx.strokeStyle = "#C2362F"; ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.beginPath();
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { ctx.moveTo(x + s * 10, b - 8); ctx.lineTo(x + s * (17 + i * 2), b - 1 - i); }
        ctx.moveTo(x - 6, b - 16); ctx.lineTo(x - 7, b - 24); ctx.moveTo(x + 6, b - 16); ctx.lineTo(x + 7, b - 24); ctx.stroke();
        ctx.fillStyle = "#F0544A"; ctx.beginPath(); ctx.ellipse(x, b - 10, 15, 9, 0, 0, TAU); ctx.fill(); ink(ctx, "#C2362F");
        ctx.fillStyle = "#F0544A"; ctx.beginPath(); circ(ctx, x - 19, b - 16, 5.5); circ(ctx, x + 19, b - 16, 5.5); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); circ(ctx, x - 7, b - 26, 3.2); circ(ctx, x + 7, b - 26, 3.2); ctx.fill();
        ctx.fillStyle = "#2B2A4C"; ctx.beginPath(); circ(ctx, x - 6.5, b - 26, 1.6); circ(ctx, x + 7.5, b - 26, 1.6); ctx.fill();
        ctx.strokeStyle = "#7A1F1A"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, b - 11, 4, .2 * Math.PI, .8 * Math.PI); ctx.stroke();
      },
      (ctx, x, b) => { // beach ball
        const cy = b - 14;
        ["#FF6B5B", "#FFFFFF", "#3B82F6", "#FFFFFF", "#FFC93C", "#FFFFFF"].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, cy); ctx.arc(x, cy, 14, i * TAU / 6, (i + 1) * TAU / 6); ctx.closePath(); ctx.fill(); });
        ctx.beginPath(); ctx.arc(x, cy, 14, 0, TAU); ink(ctx, "#5B5880");
        ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.ellipse(x - 5, cy - 6, 4, 2.5, -.6, 0, TAU); ctx.fill();
      },
    ],
    3: [
      (ctx, x, b) => { // fallen log
        ctx.fillStyle = "#7A5233"; rr(ctx, x - 24, b - 22, 48, 22, 10); ctx.fill(); ink(ctx, "#553A22");
        ctx.fillStyle = "#C79B6A"; ctx.beginPath(); ctx.ellipse(x + 19, b - 11, 6, 10, 0, 0, TAU); ctx.fill(); ink(ctx, "#553A22");
        ctx.strokeStyle = "#8A6240"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x + 19, b - 11, 3, 5, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = "#4EA05A"; ctx.beginPath(); circ(ctx, x - 10, b - 22, 5); circ(ctx, x - 3, b - 23, 4); ctx.fill();
      },
      (ctx, x, b) => { // a turtle taking a nap
        ctx.fillStyle = "#8FCB6A"; ctx.beginPath(); circ(ctx, x + 19, b - 9, 6); ctx.fill(); ink(ctx, "#4E8A3A");
        ctx.fillStyle = "#2B2A4C"; ctx.beginPath(); circ(ctx, x + 21, b - 10, 1.4); ctx.fill();
        ctx.fillStyle = "#8FCB6A"; ctx.fillRect(x - 14, b - 5, 7, 5); ctx.fillRect(x + 7, b - 5, 7, 5);
        ctx.fillStyle = "#3F9A5A"; dome(ctx, x, b - 2, 17, 20); ctx.fill(); ink(ctx, "#2C6E3F");
        ctx.strokeStyle = "#6CC07F"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 8, b - 6); ctx.lineTo(x - 4, b - 16); ctx.lineTo(x + 4, b - 16); ctx.lineTo(x + 8, b - 6); ctx.stroke();
      },
      (ctx, x, b) => { // tree stump with a mushroom
        poly(ctx, [[x - 16, b], [x - 13, b - 22], [x + 13, b - 22], [x + 16, b]], "#8A5A3A"); ink(ctx, "#5E3B24");
        ctx.fillStyle = "#D9B07A"; ctx.beginPath(); ctx.ellipse(x, b - 22, 13, 4.5, 0, 0, TAU); ctx.fill(); ink(ctx, "#5E3B24");
        ctx.strokeStyle = "#B88A55"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(x, b - 22, 7, 2.4, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = "#FFF4EA"; ctx.fillRect(x + 15, b - 8, 3, 8); ctx.fillStyle = "#FF5A5F"; ctx.beginPath(); ctx.arc(x + 16.5, b - 8, 6, Math.PI, 0); ctx.fill();
      },
    ],
    4: [
      (ctx, x, b) => { // rock with a glowing crystal
        ctx.fillStyle = "#4B4A8C"; dome(ctx, x, b, 22, 18); ctx.fill(); ink(ctx, "#2E2D66");
        glow(ctx, x + 4, b - 22, 20, "125,249,255", .55); poly(ctx, [[x + 4, b - 30], [x + 10, b - 20], [x + 4, b - 12], [x - 2, b - 20]], "#B8FCFF");
      },
      (ctx, x, b) => mushroom(ctx, x, b, 1, "#FF6BD6", "255,107,214"), // glowing mushroom
      (ctx, x, b) => { // a snail with a glowing shell
        ctx.fillStyle = "#C9C4E8"; rr(ctx, x - 20, b - 8, 40, 8, 4); ctx.fill(); ink(ctx, "#8C86BE");
        ctx.strokeStyle = "#C9C4E8"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + 16, b - 6); ctx.lineTo(x + 19, b - 16); ctx.moveTo(x + 13, b - 6); ctx.lineTo(x + 13, b - 15); ctx.stroke();
        glow(ctx, x - 3, b - 16, 24, "125,249,255", .45);
        ctx.fillStyle = "#6BE6FF"; ctx.beginPath(); ctx.arc(x - 3, b - 15, 13, 0, TAU); ctx.fill(); ink(ctx, "#2AA7C4");
        ctx.strokeStyle = "#2AA7C4"; ctx.lineWidth = 2; ctx.beginPath(); for (let a = 0; a < 9; a += .3) { const r = 1 + a * 1.2; ctx.lineTo(x - 3 + Math.cos(a) * r, b - 15 + Math.sin(a) * r); } ctx.stroke();
      },
    ],
  };
  /** Draw obstacle `kind` (0..2) of the current scene at x, standing on the path. */
  function obstacle(ctx, x, kind) {
    const b = FEET_Y + 2;
    ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.beginPath(); ctx.ellipse(x + 3, b, 24 * OB_SCALE, 7, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.lineCap = "round";
    ctx.translate(x, b); ctx.scale(OB_SCALE, OB_SCALE);
    ctx.shadowColor = "rgba(255,255,255,.95)"; ctx.shadowBlur = 6 * OB_SCALE; // a bright rim: easy to spot on any path
    const set = OBSTACLES[themeId] || OBSTACLES[1];
    set[(kind || 0) % set.length](ctx, 0, 0);
    ctx.restore();
  }

  // ------------------------------------------- ambient life: birds by day, shooting stars at night
  function ambient(ctx, t) {
    ctx.save(); ctx.lineCap = "round";
    if (themeId === 4) {
      const p = (t % 7) / 7; // one shooting star every 7 seconds
      if (p < .14) {
        const k = p / .14, x = curVw * (.85 - .5 * k), y = 70 + 90 * k;
        const g = ctx.createLinearGradient(x, y, x + 70, y - 22); g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 70, y - 22); ctx.stroke();
      }
    } else {
      ctx.strokeStyle = themeId === 3 ? "#2C6E3F" : "#3B3A5C"; ctx.lineWidth = 2.4;
      for (let i = 0; i < 3; i++) {
        const span = curVw + 200, x = curVw + 100 - ((t * (26 + i * 6) + i * 260) % span), y = 110 + i * 38 + Math.sin(t * 1.3 + i) * 8;
        const f = Math.sin(t * 9 + i * 2) * 5;
        ctx.beginPath(); ctx.moveTo(x - 10, y - f); ctx.quadraticCurveTo(x - 5, y - 4, x, y); ctx.quadraticCurveTo(x + 5, y - 4, x + 10, y - f); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ------------------------------------------- the book: the checkpoint
  /** A hardcover book standing on the path, the question on its cover. open: 0 closed .. 1 cover swung away. */
  function book(ctx, cx, text, ci, open, sound) {
    const w = bookWidth(text), h = BOOK_H, x = cx - w / 2, y = FEET_Y - h;
    const [c1, c2] = BOOK_COLORS[ci % BOOK_COLORS.length];
    if (!open) { ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.beginPath(); ctx.ellipse(cx + 4, FEET_Y + 2, w * .55, 6, 0, 0, TAU); ctx.fill(); }
    ctx.fillStyle = "#EADCB8"; rr(ctx, x + 5, y + 5, w, h, 8); ctx.fill();                                      // page block
    ctx.strokeStyle = "#CDB98A"; ctx.lineWidth = 1.5; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + w + 1 + i, y + 12); ctx.lineTo(x + w + 1 + i, y + h); ctx.stroke(); }
    if (open > 0) { ctx.fillStyle = "#FFF6E3"; rr(ctx, x, y, w, h, 8); ctx.fill(); }
    const sx = open > 0 ? Math.cos(open * 100 * D) : 1;                                                          // the cover swings open
    if (sx <= 0.02) return;
    ctx.save();
    ctx.translate(x, 0); ctx.scale(sx, 1); ctx.translate(-x, 0);
    const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g; rr(ctx, x, y, w, h, 9); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,.2)"; rr(ctx, x, y, 12, h, 9); ctx.fill();                                      // spine
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); rr(ctx, x + 17, y + 8, w - 25, h - 16, 6); ctx.stroke(); ctx.setLineDash([]);
    const pw = w - 30, ph = 66;
    ctx.fillStyle = "#FFF6E3"; rr(ctx, x + 22, y + 22, pw, ph, 12); ctx.fill();                                // label plaque
    ctx.strokeStyle = "rgba(0,0,0,.18)"; ctx.lineWidth = 2; ctx.stroke();
    Glyphs.draw(ctx, text, x + 22 + pw / 2, y + 22 + ph / 2, pw - 16, 50, "#2B2A4C");
    if (sound) { // a speaker with sound waves under the letter: "say its sound"
      const sx2 = x + 22 + pw / 2 - 18, sy2 = y + 104;
      poly(ctx, [[sx2, sy2 - 5], [sx2 + 6, sy2 - 5], [sx2 + 13, sy2 - 11], [sx2 + 13, sy2 + 11], [sx2 + 6, sy2 + 5], [sx2, sy2 + 5]], "#fff");
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.lineCap = "round";
      for (const r of [8, 15, 22]) { ctx.beginPath(); ctx.arc(sx2 + 14, sy2, r, -.8, .8); ctx.stroke(); }
    }
    const gl = ctx.createLinearGradient(x, y, x + w * .7, y + h * .5); gl.addColorStop(0, "rgba(255,255,255,.28)"); gl.addColorStop(.5, "rgba(255,255,255,0)");
    ctx.fillStyle = gl; rr(ctx, x, y, w, h, 9); ctx.fill(); // glossy cover
    ctx.fillStyle = "#FFC93C"; ctx.fillRect(x + w - 24, y + h - 2, 11, 16);                                    // bookmark ribbon
    ctx.beginPath(); ctx.moveTo(x + w - 24, y + h + 14); ctx.lineTo(x + w - 18.5, y + h + 8); ctx.lineTo(x + w - 13, y + h + 14); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.restore();
  }

  /** A gold coin that spins (it narrows to an edge and widens again), bobs up and down and glints. */
  function coin(ctx, x, y, t, seed) {
    const ph = t * 1.6 + seed * .37, spin = Math.cos(ph * TAU), w = Math.max(.14, Math.abs(spin)) * 14;
    ctx.save(); ctx.translate(x, y + Math.sin(t * 4 + seed) * 3);
    glow(ctx, 0, 0, 26, "255,214,80", .38);
    ctx.fillStyle = "#B7790B"; ctx.beginPath(); ctx.ellipse(1.5, 0, w + 1, 15.5, 0, 0, TAU); ctx.fill();            // the rim, seen as thickness
    const g = ctx.createLinearGradient(-w, -14, w, 14); g.addColorStop(0, "#FFF1A0"); g.addColorStop(.5, "#FFC93C"); g.addColorStop(1, "#E39A12");
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, w, 14, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#B7790B"; ctx.lineWidth = 1.6; ctx.stroke();
    if (w > 7) { // face of the coin, hidden while it is edge-on
      ctx.strokeStyle = "rgba(183,121,11,.8)"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(0, 0, w * .66, 9.2, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = "#B7790B"; star5(ctx, 0, 0, 5.2 * Math.min(1, w / 11), 0); ctx.fill();
    }
    const gl = (ph * 1.5) % 1; // a glint that sweeps across now and then
    if (gl < .25) { ctx.fillStyle = "rgba(255,255,255," + (.9 * Math.sin(gl / .25 * Math.PI)).toFixed(2) + ")"; ctx.beginPath(); ctx.ellipse(-w * .3 + gl * w * 2.4, -6, 2.2, 6, .5, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  /** A bouncing warning sign above an obstacle that is coming up. */
  function warn(ctx, x, t) {
    const y = FEET_Y - OBSTACLE_H - 34 - Math.abs(Math.sin(t * 7)) * 10;
    ctx.save();
    ctx.fillStyle = "#FFC93C"; ctx.strokeStyle = "#B3261E"; ctx.lineWidth = 3; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x + 17, y + 12); ctx.lineTo(x - 17, y + 12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#B3261E"; ctx.fillRect(x - 2, y - 7, 4, 11); ctx.beginPath(); ctx.arc(x, y + 7.5, 2.4, 0, TAU); ctx.fill();
    ctx.restore();
  }
  const boy = (ctx, x, mode, t, o) => person(ctx, x, mode, t, o);
  const teacher = (ctx, x, mode, t, o) => person(ctx, x, mode, t, Object.assign({}, o, { look: "teacher" }));
  return { VH, GROUND_Y, FEET_Y, BOOK_H, BOOK_COLORS, THEME_COUNT, OBSTACLE_H, bookWidth, build, setTheme, backdrop, foreground, boy, teacher, obstacle, warn, coin, ambient, book };
})();
