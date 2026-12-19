/**
 * sheets.mjs: stacks the banner area of each screenshot into contact sheets,
 * so every result of a run can be checked by eye.
 *   node cookie/sheets.mjs <run folder> [per sheet]
 */
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
const require = createRequire(process.env.PLAYWRIGHT_FROM || "/mnt/c/Tangled/tangled-design/");
const sharp = require("sharp");
const dir = process.argv[2];
const per = Number(process.argv[3] || 4);
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
const W = 1100;
const tiles = [];
for (const f of files) {
  const r = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const slug = f.replace(/\.json$/, "");
  const fl = r.firstLevel;
  const label = `${slug}  |  ${r.status !== "ok" ? "ERROR " + r.errorCode : r.banner?.found ? `${r.banner.cmp ?? "generic"}  |  accept: ${fl.acceptText ?? "-"}  |  refuse: ${fl.refuseText ?? "-"}  |  settings: ${fl.settingsText ?? "-"}` : "NO BANNER FOUND"}`;
  let img;
  try {
    const shot = sharp(join(dir, `${slug}.jpg`));
    const meta = await shot.metadata();
    let region = { left: 0, top: 0, width: meta.width, height: meta.height };
    const b = r.banner?.box;
    if (b && b.w > 200 && b.h > 60) {
      const top = Math.max(0, b.y - 20), left = Math.max(0, b.x - 20);
      region = { left, top, width: Math.min(meta.width - left, b.w + 40), height: Math.min(meta.height - top, b.h + 40) };
    }
    const h = Math.min(520, Math.round((region.height / region.width) * W));
    img = await shot.extract(region).resize(W, h, { fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
  } catch {
    img = await sharp({ create: { width: W, height: 60, channels: 3, background: "#eeeeee" } }).jpeg().toBuffer();
  }
  const m = await sharp(img).metadata();
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="34"><rect width="100%" height="100%" fill="#111"/><text x="10" y="23" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" fill="#fff">${label.replace(/&/g, "&amp;").replace(/</g, "&lt;").slice(0, 130)}</text></svg>`);
  tiles.push({ label: svg, img, h: m.height });
}
for (let i = 0, n = 1; i < tiles.length; i += per, n++) {
  const group = tiles.slice(i, i + per);
  const H = group.reduce((a, t) => a + 34 + t.h + 10, 0);
  let y = 0;
  const comp = [];
  for (const t of group) { comp.push({ input: t.label, top: y, left: 0 }); y += 34; comp.push({ input: t.img, top: y, left: 0 }); y += t.h + 10; }
  await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } }).composite(comp).jpeg({ quality: 78 }).toFile(join(dir, `_sheet-${String(n).padStart(2, "0")}.jpg`));
}
console.log(`${Math.ceil(tiles.length / per)} sheets`);
