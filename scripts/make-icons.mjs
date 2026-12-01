// Derives every Folio icon from assets/icon.svg. Needs playwright-core and Microsoft Edge.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (p) => path.join(root, p);
const svg = fs.readFileSync(at("assets/icon.svg"));
const SIZES = [16, 24, 32, 48, 64, 128, 256];

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
// Rasterised straight from the vector at each size, so small icons stay crisp
async function render(size) {
  const out = await page.evaluate(
    async ({ src, size }) => {
      const img = new Image(size, size);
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
    { src: `data:image/svg+xml;base64,${svg.toString("base64")}`, size },
  );
  return { rgba: Buffer.from(out.rgba), png: Buffer.from(out.png) };
}
const rendered = new Map();
for (const size of SIZES) rendered.set(size, await render(size));

fs.mkdirSync(at("docs/images"), { recursive: true });
for (const size of [32, 256]) fs.writeFileSync(at(`assets/icon-${size}.rgba`), rendered.get(size).rgba);
for (const size of [180, 192, 512]) fs.writeFileSync(at(`ui/app-icon-${size}.png`), (await render(size)).png);
fs.writeFileSync(at("docs/images/logo.png"), rendered.get(256).png);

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
for (const size of SIZES) {
  const { png, rgba } = rendered.get(size);
  images.push({ size, data: size >= 256 ? png : bitmap(rgba, size) });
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
// assets/vinco.ico (installer): the same images behind a 16-byte directory each
const head = Buffer.alloc(6 + SIZES.length * 16);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(SIZES.length, 4);
let offset = head.length;
SIZES.forEach((size, i) => {
  const o = 6 + i * 16;
  const { data } = images[i];
  head[o] = size % 256;
  head[o + 1] = size % 256;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(data.length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += data.length;
});
fs.writeFileSync(at("assets/vinco.ico"), Buffer.concat([head, ...images.map((img) => img.data)]));

const empty = resource(0, 0, Buffer.alloc(0));
fs.writeFileSync(
  at("assets/vinco.res"),
  Buffer.concat([empty, ...images.map((img, i) => resource(3, i + 1, img.data)), resource(14, 1, group)]),
);
await browser.close();
console.log("icons ok:", images.map((i) => i.size).join(", "));
