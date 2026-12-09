// Erzeugt die App-Icons (eigenes Motiv: Planet mit Orbitalring, Sterne, HUD-Rahmen). Aufruf: node tools/make-icons.js
const fs = require('fs'), zlib = require('zlib'), path = require('path');
function png(w, h, px) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Farbe an Punkt (u,v) in 0..1
function shade(u, v) {
  let c = mix([8, 12, 24], [20, 30, 52], v);                         // Hintergrund
  const glow = Math.max(0, 1 - Math.hypot(u - .5, v - .5) / .55); c = mix(c, [60, 40, 20], glow * .5);
  for (const [sx, sy, r] of [[.18, .2, .008], [.82, .16, .006], [.12, .78, .006], [.86, .84, .008], [.7, .1, .004], [.3, .9, .005]])
    if (Math.hypot(u - sx, v - sy) < r) c = [240, 240, 255];
  const dx = u - .5, dy = v - .52, d = Math.hypot(dx, dy);
  // Orbitalring (hinterer Teil)
  const ring = (x, y) => { const rx = x, ry = y * 3.2 + x * .9; return Math.abs(Math.hypot(rx, ry) - .36) < .018; };
  const behind = dy * 3.2 + dx * .9 < 0;
  if (ring(dx, dy) && behind) c = [255, 160, 70];
  if (d < .24) {                                                      // Planet
    const l = Math.max(0, 1 - Math.hypot(dx + .09, dy + .09) / .34);
    c = mix([40, 30, 25], [255, 150, 60], l);
    if (Math.abs(Math.sin((dy + dx * .3) * 38)) < .18) c = mix(c, [255, 210, 150], .35 * l);
  }
  if (ring(dx, dy) && !behind) c = [255, 190, 110];
  // HUD-Ecken
  const m = .1, L = .14, t = .014;
  const corner = (x, y) => (x > m && x < m + L && Math.abs(y - m) < t) || (y > m && y < m + L && Math.abs(x - m) < t);
  if (corner(u, v) || corner(1 - u, v) || corner(u, 1 - v) || corner(1 - u, 1 - v)) c = [255, 138, 42];
  return c;
}
for (const size of [180, 192, 512]) {
  const px = Buffer.alloc(size * size * 4), S = 3;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let acc = [0, 0, 0];
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) { const c = shade((x + (sx + .5) / S) / size, (y + (sy + .5) / S) / size); acc = acc.map((v, i) => v + c[i]); }
    const o = (y * size + x) * 4; px[o] = acc[0] / S / S; px[o + 1] = acc[1] / S / S; px[o + 2] = acc[2] / S / S; px[o + 3] = 255;
  }
  fs.writeFileSync(path.join(__dirname, '..', 'icons', `icon-${size}.png`), png(size, size, px));
}
console.log('Icons erzeugt.');
