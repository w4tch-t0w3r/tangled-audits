/**
 * run-local.mjs: runs the engine on a list of addresses from this machine
 * and writes one JSON and one screenshot per address.
 *
 *   node cookie/run-local.mjs <output folder> <url> [<url> …]
 *   node cookie/run-local.mjs <output folder> --list <file with one url per line>
 *
 * Uses playwright-core from the site repository and the Chromium already
 * on this machine (PLAYWRIGHT_FROM and CHROME_PATH override both).
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCheck } from "./engine.mjs";

const require = createRequire(process.env.PLAYWRIGHT_FROM || "/mnt/c/Tangled/tangled-design/");
const { chromium } = require("playwright-core");
const executablePath = process.env.CHROME_PATH || "/home/pc/.cache/ms-playwright/chromium-1181/chrome-linux/chrome";

const [outDir, ...rest] = process.argv.slice(2);
if (!outDir || rest.length === 0) { console.error("Usage: node cookie/run-local.mjs <output folder> <url…> | --list <file>"); process.exit(2); }
const urls = rest[0] === "--list" ? readFileSync(rest[1], "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : rest;
mkdirSync(outDir, { recursive: true });

for (const url of urls) {
  const slug = new URL(url).hostname.replace(/^www\./, "");
  const t0 = Date.now();
  let r;
  try {
    r = await runCheck(chromium, url, { executablePath, screenshotPath: join(outDir, `${slug}.jpg`), screenshotAfterPath: join(outDir, `${slug}.after.jpg`) });
  } catch (e) {
    r = { version: 1, status: "error", errorCode: "engine-crash", requestedUrl: url, detail: String(e.message || e).slice(0, 200) };
  }
  writeFileSync(join(outDir, `${slug}.json`), JSON.stringify(r, null, 2) + "\n");
  const f = r.firstLevel;
  console.log(
    [slug.padEnd(22), `${Math.round((Date.now() - t0) / 1000)}s`.padStart(4), r.status === "ok" ? (r.banner?.found ? `banner ${r.banner.cmp ?? "generic"}` : "NO BANNER") : `ERROR ${r.errorCode}`,
      f ? `accept=${f.acceptText ?? "-"} | refuse=${f.refuseText ?? "-"} | settings=${f.settingsText ?? "-"}` : "",
      r.before ? `before: cookies a=${r.before.cookieVendors.analytics.length} ads=${r.before.cookieVendors.ads.length} calls=${r.before.calls}` : "",
      r.afterRefuse ? `afterRefuse: closed=${r.afterRefuse.bannerClosed} newAds=${r.afterRefuse.newCookieVendors.ads.length} calls=${r.afterRefuse.calls}` : ""].filter(Boolean).join(" · ")
  );
}
