// Generates the PNG app icons (no dependencies): blue rounded square with a white house shape.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function icon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const s = size / 192;
  const inRound = (x, y, r) => {
    const cx = Math.min(Math.max(x, r), size - r), cy = Math.min(Math.max(y, r), size - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const inHouse = (x, y) => {
    const X = x / s, Y = y / s;
    const roof = Y >= 48 && Y <= 92 && Math.abs(X - 96) <= (Y - 48) * (60 / 44);
    const body = X >= 54 && X <= 138 && Y >= 88 && Y <= 146;
    const door = X >= 84 && X <= 108 && Y >= 108 && Y <= 146;
    return (roof || body) && !door;
  };
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const bg = inRound(x + 0.5, y + 0.5, size * 0.2);
      const fg = bg && inHouse(x + 0.5, y + 0.5);
      raw[o] = fg ? 255 : 0x3b; raw[o + 1] = fg ? 255 : 0x82; raw[o + 2] = fg ? 255 : 0xd4; raw[o + 3] = bg ? 255 : 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync("icons", { recursive: true });
for (const size of [180, 192, 512]) writeFileSync(`icons/icon-${size}.png`, icon(size));
console.log("icons written");
