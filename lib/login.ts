import {
  chromium,
  type BrowserContext,
  type Cookie,
  type Page,
} from "playwright";
import fs from "node:fs";
import path from "node:path";
import { ScheduleError } from "./types.ts";
import { HOST } from "./apiCore.ts";
import { loadConfig } from "./api.ts";

// ───────────────────────── paths & constants ─────────────────────────
import { dataPath, writePrivate } from "./paths.ts";
const CONFIG_PATH = () => dataPath("config.json");
const DEBUG_DIR = () => dataPath("debug");
const LOG_FILE = () => dataPath("debug", "login.log");

const START_URL = `${HOST}/`;
const STUDIE_HOST = new URL(HOST).hostname;
const SKEMA_URL = `${HOST}/skema/`;
const SKEMA_SERVICE = "dk.uddata.services.interfaces.SkemaService";
const CAPTURE_TIMEOUT_MS = 20_000;
const OVERALL_TIMEOUT_MS = 90_000;
// Default cookies are for AARHUS TECH
const DEFAULT_INSTNR = "281075";

// ───────────────────────── config ─────────────────────────
type Config = {
  username: string;
  password: string;
  instnr?: string;
  headless?: boolean; // default true
  utoken?: string;
  [key: string]: unknown;
};

function readConfig(): Config {
  if (!fs.existsSync(CONFIG_PATH()))
    throw new ScheduleError(`Missing config file on ${CONFIG_PATH()}`);
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH(), "utf8")) as Config;
  if (!cfg.username || !cfg.password)
    throw new ScheduleError("config.json needs both username and password");
  return cfg;
}

function saveConfig(patch: Partial<Config>) {
  const current = JSON.parse(fs.readFileSync(CONFIG_PATH(), "utf8"));
  writePrivate(CONFIG_PATH(), JSON.stringify({ ...current, ...patch }, null, 2));
}

// ───────────────────────── credential errors ─────────────────────────
/** Thrown when Unilogin explicitly says the username or password is wrong (never retried). */
export class InvalidCredentialsError extends ScheduleError {
  readonly field: "username" | "password";
  constructor(field: "username" | "password", message: string) {
    super(message);
    this.name = "InvalidCredentialsError";
    this.field = field;
  }
}

// ───────────────────────── logging ─────────────────────────
let secrets: string[] = [];
const redact = (s: string) =>
  secrets.reduce((acc, x) => (x ? acc.split(x).join("***") : acc), s);
/** The password as it is, and as it looks inside HTML, JSON and web addresses. */
const spellings = (secret: string) => [
  secret,
  secret.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
  JSON.stringify(secret).slice(1, -1),
  encodeURIComponent(secret),
];
const mask = (v: string) => `(${v.length} chars)`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function log(msg: string) {
  const line = redact(`[${new Date().toISOString().slice(11, 23)}] ${msg}`);
  console.log(line);
  fs.appendFileSync(LOG_FILE(), line + "\n");
}

// Query strings hold session codes, so they are dropped from the log.
function short(u: string): string {
  try {
    const x = new URL(u);
    return x.origin + x.pathname + (x.search ? "?…" : "");
  } catch {
    return u;
  }
}

let snapN = 0;
async function snapshot(page: Page, label: string) {
  const base = path.join(
    DEBUG_DIR(),
    `${String(++snapN).padStart(2, "0")}-${label}`,
  );
  await page
    .screenshot({ path: base + ".png", fullPage: true })
    .catch(() => {});
  await page
    .content()
    .then((h) => fs.writeFileSync(base + ".html", redact(h)))
    .catch(() => {});
  const text = await page
    .locator("body")
    .innerText({ timeout: 2000 })
    .then((t) => t.replace(/\s+/g, " ").slice(0, 500))
    .catch(() => "?");
  const title = await page.title().catch(() => "?");
  log(
    `SNAPSHOT ${path.basename(base)} url=${short(page.url())} title="${title}" text="${text}"`,
  );
}

async function logCookies(context: BrowserContext, label: string) {
  const cookies = await context.cookies();
  log(
    `COOKIES (${label}): ` +
      (cookies
        .map(
          (c) =>
            `${c.name}@${c.domain}${c.expires > 0 ? "" : "(session)"}[len ${c.value.length}]`,
        )
        .join(", ") || "none"),
  );
}

// ───────────────────────── page detection ─────────────────────────
type State = "studie-start" | "picker" | "username" | "password" | "unknown";

/** The only pages the username and password may be typed into. */
export function isUnilogin(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && /(^|\.)unilogin\.dk$/.test(hostname);
  } catch {
    return false;
  }
}

async function detectState(page: Page): Promise<State> {
  const vis = (sel: string) =>
    page
      .locator(sel)
      .first()
      .isVisible()
      .catch(() => false);
  if (await vis("#unilogin")) return "studie-start"; // Studie+ login page
  if (await vis('button[name="selectedIdp"][value="uni_idp"]')) return "picker"; // broker.unilogin.dk
  if (!isUnilogin(page.url())) return "unknown";
  if (await vis("input#username")) return "username"; // idp.unilogin.dk, step 1
  if (await vis('input[name="password"]')) return "password"; // idp.unilogin.dk, step 2
  return "unknown";
}

/**
 * Unilogin marks a rejected username/password with a `.form-error` group that
 * contains a `.form-error-message` ("Dit brugernavn blev ikke fundet",
 * "Forkert adgangskode. Prøv igen"). Returns that text, or null if absent.
 */
async function readFieldError(page: Page): Promise<string | null> {
  const el = page.locator(".form-group.form-error .form-error-message").first();
  if (!(await el.isVisible().catch(() => false))) return null;
  const text = await el.innerText().catch(() => "");
  return text.replace(/\s+/g, " ").trim() || "(no message text)";
}

async function findUtoken(
  context: BrowserContext,
): Promise<Cookie | undefined> {
  return (await context.cookies()).find((c) => c.name === "utoken" && c.value);
}

async function waitForChange(
  page: Page,
  context: BrowserContext,
  prevUrl: string,
  prevState: State,
) {
  const end = Date.now() + 20_000;
  while (Date.now() < end) {
    await sleep(300);
    if (await findUtoken(context)) return;
    // A rejected username/password re-renders the same page (same URL and state).
    if (await readFieldError(page)) return;
    if (page.url() !== prevUrl) {
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      return;
    }
    if ((await detectState(page)) !== prevState) return;
  }
  log("waitForChange: nothing changed within 20s");
}

/**
 * Opens /skema/ while logged in and reads strongName + permutation from the first schedule
 * request the page makes (the same values a browser sends), then saves them to config.json.
 * Never throws: if it fails, the login itself is still a success.
 */
async function captureGwtParams(
  page: Page,
  context: BrowserContext,
  instnr: string,
  verbose: boolean,
): Promise<void> {
  try {
    // The Studie+ start page overwrites this cookie with its default school; /skema/ needs ours.
    await context.addCookies([
      {
        name: "instnr",
        value: instnr,
        domain: STUDIE_HOST,
        path: "/",
        secure: true,
        sameSite: "Lax" as const,
      },
    ]);

    // GWT-RPC body: 7|0|<count>|<module base>|<strong name>|<service interface>|<method>|...
    const isScheduleCall = (req: { postData(): string | null }) =>
      req.postData()?.split("|")[5] === SKEMA_SERVICE;

    // Start listening before navigating, so the request can't be missed.
    const [request] = await Promise.all([
      page.waitForRequest(isScheduleCall, { timeout: CAPTURE_TIMEOUT_MS }),
      page.goto(SKEMA_URL, { waitUntil: "domcontentloaded" }),
    ]);

    const strongName = (request.postData() ?? "").split("|")[4] ?? "";
    if (!/^[0-9A-Fa-f]{32}$/.test(strongName))
      throw new Error(`unexpected strong name "${strongName}"`);
    const permutation = (await request.allHeaders())["x-gwt-permutation"] ?? "";

    saveConfig({ strongName: strongName, permutation });
    if (verbose)
      log(
        `Saved strongName=${strongName} permutation=${permutation || "(none)"}`,
      );
  } catch (e) {
    console.warn(
      `Logged in, but could not read strongName/permutation from ${SKEMA_URL}: ${(e as Error).message}`,
    );
  }
}

// ───────────────────────── the login flow ─────────────────────────
export async function login(
  opts: { headed?: boolean; slowMo?: number; log?: boolean } = {},
): Promise<void> {
  fs.rmSync(DEBUG_DIR(), { recursive: true, force: true });
  fs.mkdirSync(DEBUG_DIR(), { recursive: true, mode: 0o700 }); // the pages in it are personal

  const cfg = readConfig();
  secrets = spellings(cfg.password);
  const instnr = cfg.instnr ?? DEFAULT_INSTNR;
  const headless = opts.headed ? false : cfg.headless !== false;

  if (opts.log)
    log(`START headless=${headless} instnr=${instnr} user="${cfg.username}"`);

  const browser = await chromium.launch({ headless, slowMo: opts.slowMo });
  const context = await browser.newContext({ locale: "da-DK" });
  const page = await context.newPage();

  // ── network / browser diagnostics ──
  page.on("framenavigated", (f) => {
    if (opts.log && f === page.mainFrame()) log(`NAV ${short(f.url())}`);
  });
  page.on("response", async (res) => {
    try {
      const req = res.request();
      const isDoc = req.resourceType() === "document";
      const loc = res.headers()["location"];
      if (opts.log && (isDoc || res.status() >= 300))
        log(
          `HTTP ${res.status()} ${req.method()} ${short(res.url())}${loc ? " -> " + short(loc) : ""}`,
        );
      const names = (await res.headersArray())
        .filter((h) => h.name.toLowerCase() === "set-cookie")
        .map((h) => h.value.split("=")[0]);
      if (opts.log && names.length)
        log(
          `  set-cookie [${names.join(", ")}] from ${new URL(res.url()).host}`,
        );
    } catch {}
  });
  page.on("requestfailed", (r) => {
    if (opts.log)
      log(
        `REQ FAILED ${r.method()} ${short(r.url())} ${r.failure()?.errorText ?? ""}`,
      );
  });
  page.on("pageerror", (e) => {
    if (opts.log) log(`PAGE ERROR ${e.message}`);
  });
  page.on("console", (m) => {
    if (opts.log && m.type() === "error")
      log(`CONSOLE.ERROR ${m.text().slice(0, 200)}`);
  });

  try {
    await context.addCookies([
      {
        name: "instnr",
        value: instnr,
        domain: STUDIE_HOST,
        path: "/",
        secure: true,
        sameSite: "Lax" as const,
      },
    ]);

    await page.goto(START_URL, { waitUntil: "domcontentloaded" });

    const acted: Record<string, number> = {};
    let unknownTicks = 0;
    const deadline = Date.now() + OVERALL_TIMEOUT_MS;

    while (Date.now() < deadline) {
      const token = await findUtoken(context);
      if (token) {
        if (opts.log) {
          await snapshot(page, "success");
          await logCookies(context, "at success");
          log(
            `UTOKEN found on ${token.domain}: ${mask(token.value)} expires=${token.expires > 0 ? new Date(token.expires * 1000).toISOString() : "session"}`,
          );
        }
        saveConfig({ utoken: token.value });
        if (opts.log) log("Saved utoken to config.json");
        await captureGwtParams(page, context, instnr, opts.log ?? false);
        return;
      }

      const state = await detectState(page);
      if (opts.log) log(`STATE ${state} (${short(page.url())})`);

      if (state === "unknown") {
        unknownTicks++;
        if (opts.log && unknownTicks === 6) await snapshot(page, "unknown");
        await sleep(1000);
        continue;
      }

      if (state === "username" || state === "password") {
        const fieldError = await readFieldError(page);
        if (fieldError) {
          if (opts.log) {
            log(`REJECTED ${state}: "${fieldError}"`);
            await snapshot(page, `rejected-${state}`);
          }
          throw new InvalidCredentialsError(
            state,
            `Unilogin rejected the ${state}: ${fieldError}`,
          );
        }
      }

      acted[state] = (acted[state] ?? 0) + 1;
      // The password is only ever submitted once, so a wrong password cannot lock the account.
      const limit = state === "password" ? 1 : 2;
      if (acted[state] > limit) {
        if (opts.log) await snapshot(page, `stuck-${state}`);
        if (state === "password")
          throw new InvalidCredentialsError(
            state,
            "Back on the password page after submitting it once: wrong password or a changed page",
          );
        throw new ScheduleError(
          `Stuck in state "${state}" (seen ${acted[state]} times)`,
        );
      }

      if (opts.log) await snapshot(page, `before-${state}`);
      const prevUrl = page.url();

      switch (state) {
        case "studie-start": {
          await page.waitForLoadState("load").catch(() => {});
          const hidden = page.locator('input[name="instnr"]');
          const before = await hidden.inputValue().catch(() => "?");
          if (opts.log)
            log(`hidden instnr on page = ${before} (want ${instnr})`);
          if (before !== instnr) {
            // String expression: runs in the browser, so no DOM types are needed here.
            await page.evaluate(
              `(() => { const el = document.querySelector('input[name="instnr"]'); if (el) el.value = ${JSON.stringify(instnr)}; })()`,
            );
            if (opts.log) log(`forced hidden instnr to ${instnr}`);
          }
          await page
            .locator("#huskmig")
            .setChecked(true, { force: true, timeout: 3000 })
            .catch((e) => {
              if (opts.log)
                log(`could not set "Remember me": ${e.message.split("\n")[0]}`);
            });
          if (opts.log)
            log(
              `Remember me checked = ${await page
                .locator("#huskmig")
                .isChecked()
                .catch(() => "?")}`,
            );
          await page.locator("#unilogin").click(); // "Unilogin og Lokalt login"
          break;
        }
        case "picker":
          await page
            .locator('button[name="selectedIdp"][value="uni_idp"]')
            .click(); // "Unilogin"
          break;
        case "username":
          await page.locator("input#username").fill(cfg.username);
          await page.locator("button.js-cta-submit").click();
          break;
        case "password":
          await page.locator('input[name="password"]').fill(cfg.password);
          await page.locator("button.js-cta-submit").click();
          break;
      }

      if (opts.log) log(`ACTION done for ${state}`);
      await waitForChange(page, context, prevUrl, state);
    }

    if (opts.log) await snapshot(page, "timeout");
    throw new Error(
      `Timed out after ${OVERALL_TIMEOUT_MS / 1000}s without a utoken cookie`,
    );
  } catch (err) {
    if (opts.log) {
      log(`FAILED ${(err as Error).stack ?? err}`);
      await snapshot(page, "failure");
      await logCookies(context, "at failure");
    }
    throw err;
  } finally {
    await browser.close();
    if (opts.log) log("Browser closed");
  }
}

// ───────────────────────── token refresher ─────────────────────────
const REUSE_LOGIN_MS = 60_000;
let pending: Promise<string> | null = null;
let rejected: InvalidCredentialsError | null = null;

/**
 * Logs in and returns the new utoken. When the token expires, all requests that are under way fail
 * at once, so they share one login (and one browser). A rejected username or password is not tried
 * again until the program is restarted, because Unilogin could lock the account.
 */
export function refreshToken(): Promise<string> {
  if (rejected) return Promise.reject(rejected);
  pending ??= login()
    .then(() => loadConfig().utoken)
    .catch((e) => {
      if (e instanceof InvalidCredentialsError) rejected = e;
      throw e;
    })
    .finally(() => setTimeout(() => (pending = null), REUSE_LOGIN_MS).unref());
  return pending;
}
