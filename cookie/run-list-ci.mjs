/**
 * run-list-ci.mjs: runs the engine on a list of addresses inside a CI job
 * and writes one JSON per address into the output folder. Used once, to
 * compare what a runner outside the EU sees with what a visitor in Romania
 * sees. Screenshots are kept so the comparison can be checked by eye.
 *   node run-list-ci.mjs <output folder> <list file>
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { runCheck } from "./engine.mjs";
const [outDir, list] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const urls = readFileSync(list, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
for (const url of urls) {
  const slug = new URL(url).hostname.replace(/^www\./, "");
  let r;
  try { r = await runCheck(chromium, url, { screenshotPath: join(outDir, `${slug}.jpg`), pressRefuse: false }); }
  catch (e) { r = { version: 1, status: "error", errorCode: "engine-crash", requestedUrl: url, detail: String(e.message || e).slice(0, 200) }; }
  writeFileSync(join(outDir, `${slug}.json`), JSON.stringify(r, null, 2) + "\n");
  const f = r.firstLevel;
  console.log([slug.padEnd(22), r.status === "ok" ? (r.banner?.found ? `banner ${r.banner.cmp ?? "generic"}` : "NO BANNER") : `ERROR ${r.errorCode}`, f ? `accept=${f.acceptText ?? "-"} | refuse=${f.refuseText ?? "-"}` : ""].join(" · "));
}
