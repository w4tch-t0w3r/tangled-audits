/**
 * engine.mjs: opens a page in a real browser, as a first-time visitor from
 * Romania, and records what its cookie banner does.
 *
 * It answers questions of fact, never of law:
 *   - was a consent banner shown, and by which tool;
 *   - which buttons are on its first level (accept, refuse, settings);
 *   - how the refuse button compares in size with the accept button;
 *   - which known measurement or advertising cookies existed, and which
 *     measurement or advertising calls were made, before any choice;
 *   - what changed after "refuse" was pressed, when there is one.
 *
 * `runCheck(chromium, url, opts)` takes the Playwright browser type so the
 * same file runs in CI (playwright) and locally (playwright-core).
 * It never presses "accept".
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Cookies whose purpose is documented by their vendors. Anything else is reported as "other". */
const COOKIE_RULES = [
  [/^_ga($|_)|^_gid$|^_gat|^__utm[a-z]$|^_gac_/, "analytics", "Google Analytics"],
  [/^_gcl_(au|aw|dc|gb)$|^IDE$|^test_cookie$|^DSID$|^__gads$|^__gpi$|^__eoi$|^FPGCLAW$/, "ads", "Google Ads / DoubleClick"],
  [/^_fbp$|^_fbc$|^fr$/, "ads", "Meta (Facebook)"],
  [/^_hj[A-Za-z]/, "analytics", "Hotjar"],
  [/^_cl(ck|sk)$|^MUID$|^CLID$|^ANONCHK$|^SM$/, "analytics", "Microsoft Clarity"],
  [/^_uet(sid|vid)$|^_uetmsclkid$/, "ads", "Microsoft Advertising"],
  [/^_tt_enable_cookie$|^_ttp$|^ttwid$/, "ads", "TikTok"],
  [/^_pin_unauth$|^_pinterest_/, "ads", "Pinterest"],
  [/^li_(sugr|fat_id|gc)$|^bcookie$|^lidc$|^UserMatchHistory$|^AnalyticsSyncHistory$/, "ads", "LinkedIn"],
  [/^YSC$|^VISITOR_INFO1_LIVE$|^VISITOR_PRIVACY_METADATA$/, "ads", "YouTube"],
  [/^_ym_|^yandexuid$/, "analytics", "Yandex Metrica"],
  [/^cto_|^criteo/, "ads", "Criteo"],
  [/^t_gid$|^t_pt_gid$|^taboola/i, "ads", "Taboola"],
  [/^obuid$|^outbrain/i, "ads", "Outbrain"],
  [/^uuid2$|^anj$|^XANDR/, "ads", "Xandr"],
  [/^Gdyn$|^Gtest$|^__gfp_64b$/, "analytics", "Gemius"],
  [/^_pk_(id|ses|ref)|^_paq/, "analytics", "Matomo"],
  [/^mp_.*_mixpanel$|^amplitude_id/, "analytics", "Mixpanel / Amplitude"],
  [/^__hs(tc|src|sc)$|^hubspotutk$/, "analytics", "HubSpot"],
  [/^_scid|^sc_at$/, "ads", "Snapchat"],
  [/^_rdt_uuid$/, "ads", "Reddit"],
  [/^ajs_(anonymous|user)_id$/, "analytics", "Segment"],
  [/^_omappvp$|^_omappvs$|^omSeen/, "analytics", "OptinMonster"],
];

/** Calls that send a visit to a measurement or advertising service. Loading a library is not counted. */
const TRACKER_RULES = [
  [/google-analytics\.com\/(g\/|j\/|r\/)?collect|analytics\.google\.com\/g\/collect|\/g\/collect\?v=2/, "analytics", "Google Analytics"],
  [/stats\.g\.doubleclick\.net|googleads\.g\.doubleclick\.net\/pagead|doubleclick\.net\/(activity|pagead|gampad)|google\.[a-z.]+\/pagead\/1p-|googlesyndication\.com\/(pagead|gampad)|google\.com\/ccm\/collect|googleadservices\.com\/pagead/, "ads", "Google Ads / DoubleClick"],
  [/facebook\.com\/tr[/?]|facebook\.com\/privacy_sandbox/, "ads", "Meta (Facebook)"],
  [/hotjar\.(com|io)\/(api|sessions)|in\.hotjar\.com/, "analytics", "Hotjar"],
  [/clarity\.ms\/collect/, "analytics", "Microsoft Clarity"],
  [/bat\.bing\.com\/action/, "ads", "Microsoft Advertising"],
  [/analytics\.tiktok\.com\/api/, "ads", "TikTok"],
  [/ct\.pinterest\.com/, "ads", "Pinterest"],
  [/px\.ads\.linkedin\.com|linkedin\.com\/li\/track/, "ads", "LinkedIn"],
  [/mc\.yandex\.(ru|com)\/watch/, "analytics", "Yandex Metrica"],
  [/criteo\.(com|net)\/(event|sync|delivery)|bidder\.criteo\.com/, "ads", "Criteo"],
  [/trc\.taboola\.com|taboola\.com\/.*\/log/, "ads", "Taboola"],
  [/outbrain\.com\/(pixel|widget)/, "ads", "Outbrain"],
  [/adnxs\.com\/(ut|getuid|bounce|seg)/, "ads", "Xandr"],
  [/hit\.gemius\.pl|gemius\.pl\/.*redot/, "analytics", "Gemius"],
  [/scorecardresearch\.com\/(b|p)\b/, "analytics", "Comscore"],
  [/amazon-adsystem\.com\/(e\/dtb|aax2)/, "ads", "Amazon Ads"],
  [/rubiconproject\.com|pubmatic\.com\/(AdServer|translator)|openx\.net\/w\/|adform\.net\/(adx|serving|cookie)|teads\.tv\/(page|track)|smartadserver\.com\/(ac|h\/)|casalemedia\.com|id5-sync\.com|crwdcntrl\.net|bidswitch\.net/, "ads", "advertising exchanges"],
  [/track\.hubspot\.com|hs-analytics\.net/, "analytics", "HubSpot"],
  [/matomo\.(php|js)\?|piwik\.php\?/, "analytics", "Matomo"],
];

const classifyCookie = (name) => {
  for (const [re, cat, vendor] of COOKIE_RULES) if (re.test(name)) return { cat, vendor };
  return { cat: "other", vendor: null };
};
const classifyRequest = (url) => {
  for (const [re, cat, vendor] of TRACKER_RULES) if (re.test(url)) return { cat, vendor };
  return null;
};

/** Runs inside the page (and inside each frame). Finds the consent banner and its first-level controls. */
function findBannerInFrame() {
  const KNOWN = [
    ["OneTrust", "#onetrust-banner-sdk, #onetrust-consent-sdk"],
    ["Cookiebot", "#CybotCookiebotDialog, #cookiebanner"],
    ["CookieYes", ".cky-consent-container, .cky-consent-bar"],
    ["CookieYes (GDPR Cookie Consent)", "#cookie-law-info-bar"],
    ["Complianz", ".cmplz-cookiebanner"],
    ["Cookie Notice", "#cookie-notice"],
    ["Usercentrics", "#usercentrics-root, #usercentrics-cmp-ui, #uc-center-container"],
    ["Didomi", "#didomi-host, #didomi-popup, #didomi-notice"],
    ["Quantcast / InMobi", ".qc-cmp2-container"],
    ["Google (Funding Choices)", ".fc-consent-root, .fc-dialog-container"],
    ["Sourcepoint", "[id^='sp_message_container']"],
    ["iubenda", "#iubenda-cs-banner"],
    ["Cookie Script", "#cookiescript_injected"],
    ["Termly", "#termly-code-snippet-support, .t-consentPrompt"],
    ["Borlabs Cookie", "#BorlabsCookieBox, .brlbs-cmpnt-dialog"],
    ["Real Cookie Banner", "[id^='real-cookie-banner'], div[consent-skip-blocker]"],
    ["Moove GDPR", "#moove_gdpr_cookie_info_bar"],
    ["Osano", ".osano-cm-window, .osano-cm-dialog"],
    ["TrustArc", "#truste-consent-track, #consent_blackbar, .truste_box_overlay"],
    ["Klaro", ".klaro .cookie-notice, .klaro .cookie-modal"],
    ["CookieFirst", ".cookiefirst-root, [data-cookiefirst-widget]"],
    ["Axeptio", "#axeptio_overlay, .axeptio_widget"],
    ["consentmanager", "#cmpbox, #cmpwrapper"],
    ["Shopify", "#shopify-pc__banner"],
    ["PrestaShop / module", "#lgcookieslaw_banner, #cookieNotice, .cookies-banner"],
    ["Gomag", "#_cookie-consent, .cookie-consent, .__gomagCookiePolicy"],
    ["MerchantPro", ".cookie-policy-bar, #cookie-policy"],
  ];
  const WORDS = /cookie|consim[tț][aă]m|consent|module cookie|datele (tale|dvs)|date cu caracter personal|confiden[tț]ialitate|privacy|gdpr/i;

  const all = (root, sel) => {
    const out = [];
    const walk = (r) => {
      try { r.querySelectorAll(sel).forEach((e) => out.push(e)); } catch { /* bad selector in this root */ }
      r.querySelectorAll("*").forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); });
    };
    walk(root);
    return out;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 0.05) return false;
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  const textOf = (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
  const deepText = (el) => {
    let t = textOf(el);
    if (el.shadowRoot) t += " " + [...el.shadowRoot.querySelectorAll("*")].map((x) => (x.children.length ? "" : x.textContent || "")).join(" ");
    return t.replace(/\s+/g, " ").trim();
  };

  let found = null;
  for (const [name, sel] of KNOWN) {
    const hit = all(document, sel).filter(visible).sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0];
    if (hit) { found = { el: hit, cmp: name, how: "known" }; break; }
  }
  if (!found) {
    // Generic: a visible box pinned to the screen (or a dialog) that talks about cookies and holds something to press.
    // Any element can be the banner, custom elements included, so every element is looked at.
    const cands = all(document, "body *:not(script):not(style):not(link):not(meta):not(svg):not(path)").filter((el) => {
      if (!visible(el)) return false;
      const cs = getComputedStyle(el);
      const pinned = cs.position === "fixed" || cs.position === "sticky" || el.matches("dialog,[role='dialog'],[role='alertdialog']") || Number(cs.zIndex) >= 100;
      if (!pinned) return false;
      const t = deepText(el);
      if (t.length < 25 || t.length > 4000 || !WORDS.test(t)) return false;
      return all(el, "button, a, [role='button'], input[type='button'], input[type='submit']").some(visible);
    });
    // The smallest such box is the banner itself, not a wrapper around the whole page.
    cands.sort((a, b) => deepText(a).length - deepText(b).length);
    const pick = cands.find((el) => /cookie/i.test(deepText(el))) || cands[0];
    if (pick) found = { el: pick, cmp: null, how: "generic" };
  }
  if (!found) return null;

  const el = found.el;
  const box = el.getBoundingClientRect();
  const pressable = all(el, "button, a, [role='button'], input[type='button'], input[type='submit'], [class*='btn'], [class*='button']").filter(visible);
  // A wrapper that holds other buttons is not a button: keep only the innermost ones.
  const controls = pressable
    .filter((b) => !pressable.some((o) => o !== b && b.contains(o)))
    .map((b) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      const text = (b.innerText || b.value || b.getAttribute("aria-label") || b.getAttribute("title") || "").replace(/\s+/g, " ").trim();
      return {
        text: text.slice(0, 80),
        tag: b.tagName.toLowerCase(),
        x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
        bg: cs.backgroundColor, color: cs.color, underline: /underline/.test(cs.textDecorationLine), border: cs.borderTopWidth !== "0px",
        fontSize: parseFloat(cs.fontSize) || 0, fontWeight: Number(cs.fontWeight) || 400,
      };
    })
    .filter((c) => c.text && c.text.length <= 60);
  // Nested matches ([class*='btn'] inside a button) give the same text twice; keep the larger box.
  const seen = new Map();
  for (const c of controls) {
    const k = c.text.toLowerCase();
    if (!seen.has(k) || seen.get(k).w * seen.get(k).h < c.w * c.h) seen.set(k, c);
  }
  const inputs = all(el, "input[type='checkbox'], input[type='radio'], [role='switch'], [role='checkbox']").filter(visible);
  const preTicked = inputs.filter((i) => (i.checked === true || i.getAttribute("aria-checked") === "true") && !i.disabled && i.getAttribute("aria-disabled") !== "true").length;
  return {
    cmp: found.cmp, how: found.how,
    text: deepText(el).slice(0, 600),
    box: { x: Math.round(box.left), y: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height) },
    coversScreen: box.width * box.height > innerWidth * innerHeight * 0.6,
    controls: [...seen.values()],
    toggles: inputs.length, preTicked,
  };
}

const RE = {
  refuse: /^(nu,? |no,? )?(refuz|resping|respinge|refuz[ăa]|declin|decline|reject|deny|nu accept|nu sunt de acord|nu,? mul[tț]umesc|no,? thanks|disagree|nu permit|refuse|interzic)|refuz[ăa]? (tot|toate|cookie)|respinge (tot|toate)|reject all|deny all|decline all|doar (cele |cookie-uri(le)? |cookies )?(strict )?(necesare|esen[tț]iale|obligatorii)|numai (cele )?(strict )?(necesare|esen[tț]iale)|accept[ăa]?[tț]?i? (doar |numai )?(cele |cookie-uri(le)? |cookie-urile |cookies |modulele cookie )?(strict )?(necesare|esen[tț]iale|obligatorii)|folose[sș]te (doar |numai )?(cele )?(necesare|esen[tț]iale)|(doar|numai) func[tț]ionale|accept (only )?(necessary|essential)|strict(ly)? necessary( only)?$|(only|just) (necessary|essential)|necessary only|essential only|use necessary|continu[ăa] f[ăa]r[ăa] (a accepta|acceptare|cookie)|continue without (accepting|agreeing)|f[ăa]r[ăa] cookie|nu vreau/i,
  accept: /accept|sunt de acord|de acord|permite|permit |allow|agree|am [îi]n[tț]eles|[îi]n[tț]eleg|^ok\b|^okay|^da\b|^yes\b|got it|consimt|[îi]nchide (și|si) accept|activeaz[ăa] tot|enable all|continu[ăa]$|continue$/i,
  settings: /set[ăa]ri|setare|preferin[tț]|personaliz|informa[tț]ii suplimentare|configur[ăa]ri|gestion|administr|op[tț]iuni|manage|customi[sz]e|configur|mai multe (op|det|inf)|afl[ăa] mai mult|detalii|details|learn more|more (options|info)|settings|preferences|politica|policy|modific|schimb|alege|choose|selecteaz|cookie-uri$|vezi|citește|citeste|scopuri|purposes|parteneri|partners|vendors/i,
};
const kindOf = (text) => {
  const t = text.trim();
  if (RE.refuse.test(t)) return "refuse";
  if (RE.settings.test(t) && !/^accept|^sunt de acord|^ok\b/i.test(t)) return "settings";
  if (RE.accept.test(t)) return "accept";
  return "other";
};

export async function runCheck(chromium, url, opts = {}) {
  const startedAt = new Date().toISOString();
  const browser = await chromium.launch({ headless: true, executablePath: opts.executablePath, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const out = { version: 1, status: "ok", requestedUrl: url, fetchedAt: startedAt };
  try {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 768 }, locale: "ro-RO", timezoneId: "Europe/Bucharest", userAgent: UA,
      extraHTTPHeaders: { "Accept-Language": "ro-RO,ro;q=0.9,en;q=0.6" },
    });
    const page = await context.newPage();
    let phase = "before";
    const calls = { before: [], afterRefuse: [] };
    page.on("request", (req) => {
      const c = classifyRequest(req.url());
      if (c) calls[phase].push({ ...c, host: new URL(req.url()).hostname });
    });

    let status = null;
    try {
      const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      status = resp?.status() ?? null;
    } catch (e) {
      return { ...out, status: "error", errorCode: "navigation-failed", detail: String(e.message || e).slice(0, 160) };
    }
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(opts.settleMs ?? 6000);

    out.httpStatus = status;
    out.finalUrl = page.url();
    out.pageTitle = (await page.title().catch(() => "")) || "";
    if (status === 403 || status === 429 || status === 503 || /just a moment|one moment|access denied|attention required|verific[ăa]m|captcha/i.test(out.pageTitle)) {
      return { ...out, status: "error", errorCode: "blocked-or-challenge" };
    }

    // The banner can sit in the page or in a frame of the consent tool.
    let banner = null, bannerFrame = null;
    for (const frame of page.frames()) {
      const b = await frame.evaluate(findBannerInFrame).catch(() => null);
      if (b && b.controls.length && (!banner || (b.how === "known" && banner.how !== "known") || b.controls.length > banner.controls.length)) {
        banner = b; bannerFrame = frame;
        if (b.how === "known" && frame === page.mainFrame()) break;
      }
    }

    const cookieList = async () =>
      (await context.cookies()).map((c) => ({ name: c.name, domain: c.domain.replace(/^\./, ""), ...classifyCookie(c.name) }));
    const before = await cookieList();
    const sum = (list) => ({
      analytics: [...new Set(list.filter((x) => x.cat === "analytics").map((x) => x.vendor))],
      ads: [...new Set(list.filter((x) => x.cat === "ads").map((x) => x.vendor))],
    });
    out.before = {
      cookies: before,
      cookieVendors: sum(before),
      calls: calls.before.length,
      callVendors: sum(calls.before),
    };

    if (opts.screenshotPath) await page.screenshot({ path: opts.screenshotPath, type: "jpeg", quality: 72 }).catch(() => {});

    if (!banner) {
      out.banner = { found: false };
      return out;
    }
    const controls = banner.controls.map((c) => ({ ...c, kind: kindOf(c.text) }));
    const accept = controls.filter((c) => c.kind === "accept").sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
    const refuse = controls.filter((c) => c.kind === "refuse").sort((a, b) => b.w * b.h - a.w * a.h)[0] || null;
    // Prefer a real settings control over a link to the cookie policy or to the partner list.
    const settingsAll = controls.filter((c) => c.kind === "settings");
    const settings = settingsAll.find((c) => !/politic|policy|parteneri|partners|furnizori|vendors|detalii|details|afl[ăa]|learn|citește|citeste|vezi/i.test(c.text)) || settingsAll[0] || null;
    out.banner = {
      found: true, cmp: banner.cmp, how: banner.how, inFrame: bannerFrame !== page.mainFrame(),
      text: banner.text, box: banner.box, coversScreen: banner.coversScreen,
      controls: controls.map(({ text, kind, tag, w, h, bg, color, underline, border, fontSize, fontWeight }) => ({ text, kind, tag, w, h, bg, color, underline, border, fontSize, fontWeight })),
      toggles: banner.toggles, preTicked: banner.preTicked,
    };
    const plain = (c) => !c || c.bg === "rgba(0, 0, 0, 0)" || c.bg === "transparent";
    out.firstLevel = {
      accept: Boolean(accept), refuse: Boolean(refuse), settings: Boolean(settings),
      acceptText: accept?.text ?? null, refuseText: refuse?.text ?? null, settingsText: settings?.text ?? null,
      // Facts about the two buttons, for the "not less visible" comparison. No judgement here.
      refuseVsAccept: accept && refuse ? {
        areaRatio: Math.round(((refuse.w * refuse.h) / Math.max(1, accept.w * accept.h)) * 100) / 100,
        refuseIsPlainText: plain(refuse) && !refuse.border, acceptIsFilled: !plain(accept),
        refuseUnderlinedLink: refuse.tag === "a" && refuse.underline,
        fontRatio: Math.round((refuse.fontSize / Math.max(1, accept.fontSize)) * 100) / 100,
      } : null,
    };

    if (refuse && opts.pressRefuse !== false) {
      phase = "afterRefuse";
      const clicked = await bannerFrame
        .evaluate((label) => {
          const all = (root, sel) => { const o = []; const w = (r) => { r.querySelectorAll(sel).forEach((e) => o.push(e)); r.querySelectorAll("*").forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(root); return o; };
          const t = (b) => (b.innerText || b.value || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 80);
          const list = all(document, "button, a, [role='button'], input[type='button'], input[type='submit'], [class*='btn'], [class*='button']").filter((b) => b.getBoundingClientRect().width > 3);
          const hit = list.filter((b) => !list.some((o) => o !== b && b.contains(o))).find((b) => t(b) === label);
          if (!hit) return false;
          hit.click();
          return true;
        }, refuse.text)
        .catch(() => false);
      await page.waitForTimeout(3500);
      const after = await cookieList();
      const beforeNames = new Set(before.map((c) => c.name + "|" + c.domain));
      const fresh = after.filter((c) => !beforeNames.has(c.name + "|" + c.domain));
      let stillThere = null;
      for (const frame of page.frames()) {
        const b = await frame.evaluate(findBannerInFrame).catch(() => null);
        if (b && b.controls.length) { stillThere = true; break; }
      }
      out.afterRefuse = {
        pressed: clicked, bannerClosed: clicked ? !stillThere : null,
        newCookies: fresh, newCookieVendors: sum(fresh),
        calls: calls.afterRefuse.length, callVendors: sum(calls.afterRefuse),
        remainingVendors: sum(after),
      };
      if (opts.screenshotAfterPath) await page.screenshot({ path: opts.screenshotAfterPath, type: "jpeg", quality: 72 }).catch(() => {});
    }
    return out;
  } finally {
    await browser.close().catch(() => {});
  }
}
