// In-app replacement for lib/login.ts (Playwright can't run on a phone).
// A hidden WebView drives the Unilogin pages; the utoken (HttpOnly) is read
// from the native cookie store.

import { Platform } from "react-native";
import CookieManager from "@preeternal/react-native-cookie-manager";

export const START_URL = "https://all.studieplus.dk/";
/** The only sites the login may visit (and their subdomains). */
export const ALLOWED_DOMAINS = ["uddataplus.dk", "unilogin.dk", "studieplus.dk"];
const STUDIE_HOST = "all.studieplus.dk";
const SKEMA_URL = "https://all.studieplus.dk/skema/";
export const DEFAULT_INSTNR = "281075"; // Aarhus Tech, same default as lib/login.ts
const OVERALL_TIMEOUT_MS = 90_000;
const POLL_MS = 500;
const SKEMA_SERVICE = "dk.uddata.services.interfaces.SkemaService";
const CAPTURE_TIMEOUT_MS = 20_000;
/** iOS keeps the WebView's cookies apart from the app's own. */
const WEBVIEW_COOKIES = Platform.OS === "ios" ? ({ iosCookieStore: "webKit" } as const) : undefined;

// ───────────────────────── results ─────────────────────────

export type LoginFailure =
  | "invalid-username"
  | "invalid-password"
  | "unreachable"
  | "internal";

/** What the /skema/ page sends when it talks to the schedule service. */
export interface StudieParams {
  strongName: string;
  permutation: string;
}

type CredentialResult =
  | { ok: true; token: string }
  | { ok: false; reason: LoginFailure };

export type LoginResult =
  | { ok: true; token: string; params: StudieParams | null }
  | { ok: false; reason: LoginFailure };

// ───────────────────────── navigation rules ─────────────────────────

/** The WebView may only visit Studie+ and Unilogin pages, since credentials get typed into them. */
export function isAllowedUrl(url: string): boolean {
  if (url === "about:blank") return true;
  try {
    const { protocol, hostname } = new URL(url);
    const under = (domain: string) =>
      hostname === domain || hostname.endsWith("." + domain);
    return (
      protocol === "https:" &&
      ALLOWED_DOMAINS.some(under)
    );
  } catch {
    return false;
  }
}

/** Decides every navigation of the WebView. Also notices Studie+'s maintenance page. */
export function shouldAllowNavigation(url: string): boolean {
  const shown = url.split("?")[0];
  let hostname = "";
  try {
    hostname = new URL(url).hostname;
  } catch {
    // not a valid URL, isAllowedUrl will reject it
  }
  if (hostname.endsWith("statushub.io")) {
    console.log("Unilogin WebView: redirected to Studie+'s status page", shown);
    failLogin("unreachable");
    return false;
  }
  const ok = isAllowedUrl(url);
  console.log(`Unilogin WebView ${ok ? "allow" : "BLOCK"}`, shown);
  return ok;
}

// ───────────────────────── the script that runs inside the pages ─────────────────────────

function buildLoginScript(
  username: string,
  password: string,
  instnr: string,
): string {
  return String.raw`
(function () {
  if (window.__uniloginRunning) return;
  window.__uniloginRunning = true;

  // Checked here too, because the WebView doesn't ask the app about every navigation.
  var onUnilogin = location.protocol === "https:" && /(^|\.)unilogin\.dk$/.test(location.hostname);
  var USERNAME = onUnilogin ? ${JSON.stringify(username)} : "";
  var PASSWORD = onUnilogin ? ${JSON.stringify(password)} : "";
  var INSTNR = ${JSON.stringify(instnr)};
  var onStudie = location.protocol === "https:" && location.hostname === ${JSON.stringify(STUDIE_HOST)};
  var started = Date.now();
  var acted = null;

  function send(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  function log(text) { send({ type: "log", text: text }); }
  function $(s) { return document.querySelector(s); }
  function visible(el) {
    return !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }
  function fill(el, value) {
    var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  // Unilogin marks a rejected username/password with a .form-error group.
  function fieldError() {
    var el = $(".form-group.form-error .form-error-message");
    if (!visible(el)) return null;
    return (el.innerText || "").replace(/\s+/g, " ").trim() || "(no message text)";
  }
  function stop() { clearInterval(timer); }
  function clickLater(el) { setTimeout(function () { el.click(); }, 150); }

  log("page " + location.hostname + location.pathname);

  var timer = setInterval(function () {
    var onPasswordPage = onUnilogin && visible($('input[name="password"]'));
    var onUsernamePage = onUnilogin && visible($("input#username"));
    var onCredentialPage = onUsernamePage || onPasswordPage;
    var err = fieldError();
    if (err && onCredentialPage) {
      stop();
      send({ type: "rejected", message: err, field: onPasswordPage ? "password" : "username" });
      return;
    }

    if (acted) {
      if (Date.now() - started > 20000) { stop(); send({ type: "stuck", state: acted }); }
      return;
    }

    if (onStudie && visible($("#unilogin"))) {
      // Seeing the Studie+ start page again and again means the login isn't progressing.
      var seen = 0;
      try {
        seen = Number(sessionStorage.getItem("uniloginStudie") || 0);
        sessionStorage.setItem("uniloginStudie", String(seen + 1));
      } catch (e) {}
      if (seen >= 2) { stop(); send({ type: "stuck", state: "studie-start" }); return; }

      acted = "studie-start";
      var hidden = $('input[name="instnr"]');
      if (hidden && hidden.value !== INSTNR) hidden.value = INSTNR;
      var remember = $("#huskmig");
      if (remember && !remember.checked) {
        remember.checked = true;
        remember.dispatchEvent(new Event("change", { bubbles: true }));
      }
      var btn = $("#unilogin");
      log("studie-start: clicking <" + btn.tagName.toLowerCase() + "> type=" + btn.type);
      clickLater(btn);
    } else if (visible($('button[name="selectedIdp"][value="uni_idp"]'))) {
      acted = "picker";
      log("picker");
      clickLater($('button[name="selectedIdp"][value="uni_idp"]'));
    } else if (onUsernamePage) {
      acted = "username";
      log("username");
      fill($("input#username"), USERNAME);
      clickLater($("button.js-cta-submit"));
    } else if (onPasswordPage) {
      // The password is only ever submitted once, so a wrong password cannot lock the account.
      var already = false;
      try { already = !!sessionStorage.getItem("uniloginPwSent"); } catch (e) {}
      if (already) { stop(); send({ type: "stuck", state: "password" }); return; }
      try { sessionStorage.setItem("uniloginPwSent", "1"); } catch (e) {}
      acted = "password";
      log("password");
      fill($('input[name="password"]'), PASSWORD);
      clickLater($("button.js-cta-submit"));
    }
  }, 500);
})();
true;
`;
}

// ───────────────────────── reading strongName / permutation ─────────────────────────

const CAPTURE_HOOK = String.raw`
(function () {
  if (window.__studieCapture) return;
  window.__studieCapture = true;
  var SERVICE = ${JSON.stringify(SKEMA_SERVICE)};

  function report(permutation, body) {
    if (typeof body !== "string") return;
    // GWT-RPC body: 7|0|<count>|<module base>|<strong name>|<service interface>|<method>|...
    var parts = body.split("|");
    if (parts[5] !== SERVICE || !/^[0-9A-Fa-f]{32}$/.test(parts[4])) return;
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: "params", strongName: parts[4], permutation: permutation || ""
    }));
  }

  var setHeader = XMLHttpRequest.prototype.setRequestHeader;
  var send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (String(name).toLowerCase() === "x-gwt-permutation") this.__permutation = value;
    return setHeader.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    try { report(this.__permutation, body); } catch (e) {}
    return send.apply(this, arguments);
  };
})();
true;
`;

// ───────────────────────── the login function ─────────────────────────

/** A page for the hidden WebView to load. */
export interface HostJob {
  uri: string;
  /** Runs after each page has loaded. */
  script?: string;
  /** Runs before the page's own scripts. */
  beforeScript?: string;
}

/** Implemented by <UniloginHost/>, which owns the hidden WebView. */
export interface LoginHost {
  start: (job: HostJob) => void;
  stop: () => void;
}

let host: LoginHost | null = null;
let finishCurrent: ((result: CredentialResult) => void) | null = null;
let finishCapture: ((params: StudieParams | null) => void) | null = null;

/** Returns the host that was attached before. */
export function attachLoginHost(h: LoginHost | null): LoginHost | null {
  const previous = host;
  host = h;
  return previous;
}

/** Ends the running login attempt (if any) with a failure. */
export function failLogin(reason: LoginFailure): void {
  finishCurrent?.({ ok: false, reason });
}

async function readUtoken(): Promise<string | null> {
  const cookies = await CookieManager.get(START_URL, WEBVIEW_COOKIES);
  return cookies["utoken"]?.value || null;
}

const setInstnrCookie = (instnr: string) =>
  CookieManager.set(START_URL, {
    name: "instnr",
    value: instnr,
    domain: STUDIE_HOST,
    path: "/",
    secure: true,
  }, WEBVIEW_COOKIES);

/** Removes the sessions the pages left behind. The app sends its own utoken, so it doesn't need them. */
export async function clearLoginCookies(): Promise<void> {
  try {
    await CookieManager.clearAll(WEBVIEW_COOKIES);
  } catch (e) {
    console.warn("Unilogin: could not clear the cookies", e);
  }
}

/** Step 1: the Unilogin flow, ending with the utoken cookie. */
async function loginWithCredentials(
  username: string,
  password: string,
  instnr: string,
): Promise<CredentialResult> {
  if (!host) return { ok: false, reason: "internal" };
  const currentHost = host;
  failLogin("internal"); // cancel an earlier attempt that is still running

  try {
    // Start from a clean slate (like Playwright's fresh context), then set instnr like lib/login.ts.
    await CookieManager.clearAll(WEBVIEW_COOKIES);
    await setInstnrCookie(instnr);
  } catch (e) {
    console.warn("Unilogin: could not prepare cookies", e);
    return { ok: false, reason: "internal" };
  }

  return new Promise((resolve) => {
    let done = false;
    const finish = (result: CredentialResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(poll);
      finishCurrent = null;
      currentHost.stop();
      resolve(result);
    };
    const timer = setTimeout(
      () => finish({ ok: false, reason: "unreachable" }), // took far too long
      OVERALL_TIMEOUT_MS,
    );
    const poll = setInterval(async () => {
      try {
        const token = await readUtoken();
        if (token) finish({ ok: true, token });
      } catch {
        // try again on the next tick
      }
    }, POLL_MS);
    finishCurrent = finish;
    currentHost.start({
      uri: START_URL,
      script: buildLoginScript(username, password, instnr),
    });
  });
}

/** Step 2: open /skema/ while logged in and read strongName + permutation from its first schedule call. */
async function captureParams(instnr: string): Promise<StudieParams | null> {
  if (!host) return null;
  const currentHost = host;
  try {
    // The Studie+ start page overwrites this cookie with its default school; /skema/ needs ours.
    await setInstnrCookie(instnr);
  } catch (e) {
    console.warn("Unilogin: could not reset the instnr cookie", e);
  }

  return new Promise((resolve) => {
    let done = false;
    const finish = (params: StudieParams | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      finishCapture = null;
      currentHost.stop();
      resolve(params);
    };
    const timer = setTimeout(() => {
      console.warn(
        "Unilogin: no schedule request seen on /skema/, strongName/permutation not updated",
      );
      finish(null);
    }, CAPTURE_TIMEOUT_MS);
    finishCapture = finish;
    currentHost.start({ uri: SKEMA_URL, beforeScript: CAPTURE_HOOK });
  });
}

/** Goes up with every login, so an old one doesn't clear the cookies of the one that replaced it. */
let attempts = 0;

/**
 * Logs in through Unilogin, then reads strongName and permutation from /skema/.
 * Never throws: failures come back as { ok: false, reason }. `params` is null if
 * the login worked but the two values couldn't be read.
 */
export async function login(
  username: string,
  password: string,
  instnr: string = DEFAULT_INSTNR,
): Promise<LoginResult> {
  const attempt = ++attempts;
  finishCapture?.(null); // cancel an earlier capture that is still running
  try {
    const result = await loginWithCredentials(username, password, instnr);
    if (!result.ok) return result;
    return { ...result, params: await captureParams(instnr) };
  } finally {
    if (attempt === attempts) await clearLoginCookies();
  }
}

/** Called by <UniloginHost/> for every message the script sends. */
export function handleLoginMessage(raw: string): void {
  let msg: {
    type?: string;
    message?: string;
    state?: string;
    text?: string;
    field?: string;
    strongName?: string;
    permutation?: string;
  };
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  switch (msg.type) {
    case "log":
      console.log(`[unilogin page] ${msg.text}`);
      break;
    case "rejected":
      console.log(`Unilogin rejected the ${msg.field}: ${msg.message}`);
      failLogin(
        msg.field === "password" ? "invalid-password" : "invalid-username",
      );
      break;
    case "stuck":
      console.log(`Unilogin login got stuck in state "${msg.state}"`);
      failLogin("internal");
      break;
    case "params":
      if (msg.strongName) {
        console.log(
          `Studie+ params: strongName=${msg.strongName} permutation=${msg.permutation || "(none)"}`,
        );
        finishCapture?.({
          strongName: msg.strongName,
          permutation: msg.permutation ?? "",
        });
      }
      break;
  }
}
