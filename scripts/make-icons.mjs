// Derives every Folio icon from assets/folio.ico. Needs playwright-core and Microsoft Edge.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (p) => path.join(root, p);
const ico = fs.readFileSync(at("assets/folio.ico"));

// The .ico entries, each one a PNG
const entries = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
  const o = 6 + i * 16;
  const offset = ico.readUInt32LE(o + 12);
  return { size: ico[o] || 256, png: ico.subarray(offset, offset + ico.readUInt32LE(o + 8)) };
});
const largest = entries.reduce((a, b) => (b.size > a.size ? b : a));

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
async function render(png, size) {
  const out = await page.evaluate(
    async ({ src, size }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = new OffscreenCanvas(size, size);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, size, size);
      const rgba = ctx.getImageData(0, 0, size, size).data;
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
      return { rgba: Array.from(rgba), png: Array.from(bytes) };
    },
    { src: `data:image/png;base64,${png.toString("base64")}`, size },
  );
  return { rgba: Buffer.from(out.rgba), png: Buffer.from(out.png) };
}
const exact = (size) => entries.find((e) => e.size === size)?.png ?? largest.png;

fs.mkdirSync(at("docs/images"), { recursive: true });
for (const size of [32, 256]) fs.writeFileSync(at(`assets/icon-${size}.rgba`), (await render(exact(size), size)).rgba);
for (const size of [180, 192]) fs.writeFileSync(at(`ui/app-icon-${size}.png`), (await render(largest.png, size)).png);
fs.writeFileSync(at("docs/images/logo.png"), largest.png);

// Windows resource file: one RT_ICON per size plus the RT_GROUP_ICON that lists them.
// Sizes below 256 are stored as classic bitmaps, which every Windows tool reads.
function bitmap(rgba, size) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const from = ((size - 1 - y) * size + x) * 4;
      const to = (y * size + x) * 4;
      pixels[to] = rgba[from + 2];
      pixels[to + 1] = rgba[from + 1];
      pixels[to + 2] = rgba[from];
      pixels[to + 3] = rgba[from + 3];
    }
  }
  const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
  header.writeUInt32LE(pixels.length + mask.length, 20);
  return Buffer.concat([header, pixels, mask]);
}

function resource(type, id, data) {
  const header = Buffer.alloc(32);
  header.writeUInt32LE(data.length, 0);
  header.writeUInt32LE(32, 4);
  header.writeUInt16LE(0xffff, 8);
  header.writeUInt16LE(type, 10);
  header.writeUInt16LE(0xffff, 12);
  header.writeUInt16LE(id, 14);
  header.writeUInt16LE(type ? 0x1030 : 0, 20); // memory flags
  header.writeUInt16LE(type ? 0x0409 : 0, 22); // language
  return Buffer.concat([header, data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
}

const images = [];
for (const entry of entries) {
  const data = entry.size >= 256 ? entry.png : bitmap((await render(entry.png, entry.size)).rgba, entry.size);
  images.push({ size: entry.size, data });
}
const group = Buffer.alloc(6 + images.length * 14);
group.writeUInt16LE(1, 2);
group.writeUInt16LE(images.length, 4);
images.forEach(({ size, data }, i) => {
  const o = 6 + i * 14;
  group[o] = size % 256;
  group[o + 1] = size % 256;
  group.writeUInt16LE(1, o + 4);
  group.writeUInt16LE(32, o + 6);
  group.writeUInt32LE(data.length, o + 8);
  group.writeUInt16LE(i + 1, o + 12);
});
const empty = resource(0, 0, Buffer.alloc(0));
fs.writeFileSync(
  at("assets/folio.res"),
  Buffer.concat([empty, ...images.map((img, i) => resource(3, i + 1, img.data)), resource(14, 1, group)]),
);
await browser.close();
console.log("icons ok:", images.map((i) => i.size).join(", "));
