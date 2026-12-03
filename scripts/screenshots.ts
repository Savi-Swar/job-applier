/**
 * Chrome Web Store screenshots (1280x800) and the 440x280 promo tile, rendered
 * with Playwright against a fixture page and the extension's own HTML pages.
 * Output: store/screenshots/*.png
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium, type Page } from "playwright";
import { chromeMockScript } from "../eval/chrome-mock.js";
import { STORAGE_SEED } from "../eval/profile.js";

const ROOT = process.cwd();
const OUT = join(ROOT, "store", "screenshots");
mkdirSync(OUT, { recursive: true });
const SAFETY_JS = readFileSync(join(ROOT, "extension", "dist", "safety.js"), "utf8");
const CONTENT_JS = readFileSync(join(ROOT, "extension", "content.js"), "utf8");

function serve(dir: string): Promise<{ base: string; close: () => void }> {
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".png": "image/png",
    ".woff2": "font/woff2",
    ".json": "application/json",
  };
  const server = createServer((req, res) => {
    const file = join(dir, decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/"));
    if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const a = server.address();
      resolve({
        base: `http://127.0.0.1:${String(typeof a === "object" && a ? a.port : 0)}`,
        close: () => server.close(),
      });
    }),
  );
}

async function send(page: Page, msg: unknown): Promise<unknown> {
  return page.evaluate(
    (m) => (window as unknown as { __japSend: (x: unknown) => Promise<unknown> }).__japSend(m),
    msg,
  );
}

/** Compose a narrow extension page onto a 1280x800 canvas with a caption. */
async function composed(
  page: Page,
  pngBase64: string,
  width: number,
  caption: string,
  file: string,
): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<!DOCTYPE html><html><body style="margin:0;width:1280px;height:800px;display:flex;align-items:center;justify-content:center;gap:48px;background:linear-gradient(135deg,#0f172a,#1e3a8a);font:17px/1.5 -apple-system,system-ui,sans-serif;color:#e2e8f0">
    <div style="max-width:420px"><div style="font-size:34px;font-weight:700;color:#fff;margin-bottom:12px">Job Applier</div><div style="font-size:20px">${caption}</div></div>
    <img src="data:image/png;base64,${pngBase64}" style="width:${String(width)}px;border-radius:14px;box-shadow:0 30px 80px rgba(0,0,0,.5)">
  </body></html>`);
  await page.screenshot({ path: join(OUT, file) });
}

async function main(): Promise<void> {
  const fixtures = await serve(join(ROOT, "eval", "fixtures"));
  const ext = await serve(join(ROOT, "extension"));
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.exposeFunction("__japLlm", (req: { question: string }) => ({
    ok: true,
    text: `I co-founded Bridge AI, where I built multi-provider LLM routing and a retrieval pipeline serving 40 pilot customers. This role pairs backend work in Python and TypeScript with real ownership from design to deployment, which is how I like to work. (${req.question.slice(0, 30)}…)`,
    meta: { model: "mock", promptChars: 6000, completionChars: 300, source: "estimate" },
  }));

  // 1. A filled application with the pill.
  await page.goto(`${fixtures.base}/greenhouse/new-grad-react-select/page.html`);
  await page.addScriptTag({ content: chromeMockScript(STORAGE_SEED) });
  await page.addScriptTag({ content: SAFETY_JS });
  await page.addScriptTag({ content: CONTENT_JS });
  await send(page, { type: "FILL_PAGE", useAI: true });
  await page.evaluate(() => {
    window.scrollTo(0, 120);
  });
  await page.screenshot({ path: join(OUT, "1-filled-form.png") });

  // 2. The review panel.
  const pending = send(page, { type: "REVIEW_SUBMIT" });
  await page.waitForSelector("#__japReview");
  await page.screenshot({ path: join(OUT, "2-review-before-submit.png") });
  await page.click("#__japReview [data-act='close']");
  await pending;

  // 3. Popup, composed.
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 340, height: 360 });
  await popup.addInitScript(chromeMockScript({ ...STORAGE_SEED, tracker: {} }));
  await popup.goto(`${ext.base}/popup.html`);
  await popup.waitForTimeout(300);
  const popupPng = (await popup.screenshot()).toString("base64");
  await composed(
    page,
    popupPng,
    340,
    "Fill the page, read every value, then submit with one click that is always yours.",
    "3-popup.png",
  );

  // 4. Options page, composed (best effort: it is a large legacy page).
  try {
    const options = await context.newPage();
    await options.setViewportSize({ width: 820, height: 1000 });
    await options.addInitScript(chromeMockScript(STORAGE_SEED));
    await options.goto(`${ext.base}/options.html`, { waitUntil: "load" });
    await options.waitForTimeout(500);
    const optPng = (await options.screenshot({ clip: { x: 0, y: 0, width: 820, height: 700 } })).toString(
      "base64",
    );
    await composed(
      page,
      optPng,
      700,
      "One structured profile, saved only on your device, drives every autofill.",
      "4-options.png",
    );
  } catch (e) {
    console.warn("options screenshot skipped:", e instanceof Error ? e.message : e);
  }

  // 5. Promo tile 440x280.
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(`<!DOCTYPE html><html><body style="margin:0;width:440px;height:280px;display:flex;flex-direction:column;justify-content:center;padding:28px;box-sizing:border-box;background:linear-gradient(135deg,#0f172a,#1e3a8a);font:16px/1.4 -apple-system,system-ui,sans-serif;color:#e2e8f0">
    <div style="font-size:30px;font-weight:700;color:#fff">Job Applier</div>
    <div style="margin-top:8px;font-size:17px">Autofill and AI answers for job applications.<br>Review everything. Submit only when you say so.</div>
  </body></html>`);
  await page.screenshot({ path: join(OUT, "promo-440x280.png") });

  await browser.close();
  fixtures.close();
  ext.close();
  console.log(`wrote screenshots to ${OUT}`);
}

await main();
