/* global process, console */
// Bridge のアイコン（K-1513・REL-041〜043）を Kaname の印の正本 apps/web/app/icon.svg から作る（手で描いた絵を置かない）。
//   出す物：apps/bridge/build/icon.png（1024×1024）・icon.icns（Mac：ic10・ic09・ic08・ic07 に PNG を入れる）・icon.ico（Windows：256×256 の PNG 1 枚）
//   Node の標準（fs・path・zlib）だけで作る。npm を足さない・Mac の iconutil／sips に頼らない（どの台でも同じ物が出る）
//   使い方：node apps/bridge/scripts/make-icons.mjs（出た 3 つをリポジトリに入れる。組み立てのたびには作らない）
import { Buffer } from "node:buffer";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SVG = "apps/web/app/icon.svg";
const OUT = join(REPO, "apps/bridge/build");
const SUB = 4; // 1 画素を 4×4 の点で数える（縁をなめらかにする）

/** svg から viewBox と楕円だけを読む。ほかの形があれば止める（黙って欠いた絵を出さない） */
function readSvg(text) {
  const tags = [...text.matchAll(/<([a-zA-Z][\w:-]*)\b([^>]*)>/g)];
  const attr = (s, k) => {
    const m = new RegExp(`\\s${k}="([^"]*)"`).exec(s);
    return m ? m[1] : null;
  };
  const svg = tags.find((t) => t[1] === "svg");
  const vb = svg && attr(svg[2], "viewBox");
  if (!vb) throw new Error("icon.svg に viewBox がありません");
  const [vx, vy, vw, vh] = vb.trim().split(/[\s,]+/).map(Number);
  const ellipses = [];
  for (const [, name, a] of tags) {
    if (name === "svg") continue;
    if (name !== "ellipse") throw new Error("icon.svg に楕円でない形があります");
    const fill = attr(a, "fill") ?? "";
    const hex = /^#([0-9a-fA-F]{6})$/.exec(fill);
    if (!hex) throw new Error("icon.svg の楕円の色が #RRGGBB ではありません");
    const rot = /rotate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+)[\s,]+([-\d.]+))?\s*\)/.exec(attr(a, "transform") ?? "");
    const n = (k) => Number(attr(a, k) ?? "0");
    ellipses.push({
      cx: n("cx"),
      cy: n("cy"),
      rx: n("rx"),
      ry: n("ry"),
      rgb: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)),
      angle: rot ? (Number(rot[1]) * Math.PI) / 180 : 0,
      ox: rot && rot[2] !== undefined ? Number(rot[2]) : 0,
      oy: rot && rot[3] !== undefined ? Number(rot[3]) : 0,
    });
  }
  if (ellipses.length === 0) throw new Error("icon.svg に楕円がありません");
  return { vx, vy, vw, vh, ellipses };
}

/** 点（svg の座標）が楕円の中か。回した楕円は点を逆に回して比べる */
function inside(e, x, y) {
  const c = Math.cos(-e.angle);
  const s = Math.sin(-e.angle);
  const dx = x - e.ox;
  const dy = y - e.oy;
  const px = e.ox + dx * c - dy * s;
  const py = e.oy + dx * s + dy * c;
  const u = (px - e.cx) / e.rx;
  const v = (py - e.cy) / e.ry;
  return u * u + v * v <= 1;
}

/** size×size の RGBA を塗る（背景は透明・後の楕円が上） */
function render(img, size) {
  const px = Buffer.alloc(size * size * 4);
  const scale = Math.max(img.vw, img.vh) / size;
  const offX = img.vx - (size * scale - img.vw) / 2;
  const offY = img.vy - (size * scale - img.vh) / 2;
  const n = SUB * SUB;
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let hit = 0;
      for (let sj = 0; sj < SUB; sj += 1) {
        for (let si = 0; si < SUB; si += 1) {
          const x = offX + (i + (si + 0.5) / SUB) * scale;
          const y = offY + (j + (sj + 0.5) / SUB) * scale;
          for (let k = img.ellipses.length - 1; k >= 0; k -= 1) {
            const e = img.ellipses[k];
            if (inside(e, x, y)) {
              r += e.rgb[0];
              g += e.rgb[1];
              b += e.rgb[2];
              hit += 1;
              break;
            }
          }
        }
      }
      if (hit === 0) continue;
      const o = (j * size + i) * 4;
      px[o] = Math.round(r / hit);
      px[o + 1] = Math.round(g / hit);
      px[o + 2] = Math.round(b / hit);
      px[o + 3] = Math.round((255 * hit) / n);
    }
  }
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** RGBA を PNG にする（行ごとに filter 0・zlib の deflate） */
function png(rgba, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8 bit・RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** icns（頭 icns＋全体の長さ・中は PNG のまま入れられる種類） */
function icns(pngs) {
  const parts = pngs.map(([type, data]) => {
    const h = Buffer.alloc(8);
    h.write(type, 0, "latin1");
    h.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([h, data]);
  });
  const body = Buffer.concat(parts);
  const h = Buffer.alloc(8);
  h.write("icns", 0, "latin1");
  h.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([h, body]);
}

/** ico（頭 0,1,枚数＝1・256×256 の PNG を 1 枚） */
function ico(data) {
  const dir = Buffer.alloc(6 + 16);
  dir.writeUInt16LE(0, 0);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(1, 4);
  dir.writeUInt8(0, 6); // 幅 256
  dir.writeUInt8(0, 7); // 高さ 256
  dir.writeUInt8(0, 8);
  dir.writeUInt8(0, 9);
  dir.writeUInt16LE(1, 10);
  dir.writeUInt16LE(32, 12);
  dir.writeUInt32LE(data.length, 14);
  dir.writeUInt32LE(22, 18);
  return Buffer.concat([dir, data]);
}

function main() {
  const img = readSvg(readFileSync(join(REPO, SVG), "utf8"));
  const at = (size) => png(render(img, size), size);
  const big = at(1024);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "icon.png"), big);
  writeFileSync(
    join(OUT, "icon.icns"),
    icns([
      ["ic07", at(128)],
      ["ic08", at(256)],
      ["ic09", at(512)],
      ["ic10", big],
    ]),
  );
  writeFileSync(join(OUT, "icon.ico"), ico(at(256)));
  console.log(`${SVG} から icon.png・icon.icns・icon.ico を作りました（${OUT}）`);
}

try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
