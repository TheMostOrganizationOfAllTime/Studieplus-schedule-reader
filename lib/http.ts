// Sends requests to Studie+. Platform-neutral, like apiCore.ts.

import { ScheduleError, type Config } from "./types.ts";

let refreshToken: (() => Promise<string>) | null = null;

/** Each app registers how it gets a fresh utoken (server: Playwright, app: ask the server / WebView). */
export function setTokenRefresher(fn: () => Promise<string>): void {
  refreshToken = fn;
}

export const HOST = "https://all.studieplus.dk";

/** One of the services behind Studie+. The schedule and the assignments are separate programs there. */
export interface Endpoint {
  url: string;
  /** X-GWT-Module-Base */
  base: string;
  /** X-GWT-Permutation, "" to leave it out. */
  permutation: string;
}

/** AbortSignal.timeout() where it exists (Node); a small equivalent where it doesn't (React Native). */
export function timeoutSignal(ms: number): AbortSignal {
  const native = (
    AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal }
  ).timeout;
  if (typeof native === "function") return native.call(AbortSignal, ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

/** Sends a request body to Studie+ and returns the raw response text. */
export async function post(
  cfg: Config,
  body: string,
  endpoint: Endpoint,
  depth = 0,
): Promise<string> {
  const headers: Record<string, string> = {
    "Content-Type": "text/x-gwt-rpc; charset=UTF-8",
    "X-GWT-Module-Base": endpoint.base,
    Cookie: `instnr=${cfg.instnr}; utoken=${cfg.utoken}`,
  };
  if (endpoint.permutation) headers["X-GWT-Permutation"] = endpoint.permutation;

  let response: Awaited<ReturnType<typeof fetch>>;
  try {
    response = await fetch(endpoint.url, {
      method: "POST",
      headers,
      body,
      credentials: "omit", // the cookies are in the headers, and iOS would add the ones it has stored
      signal: timeoutSignal(20_000),
    });
  } catch (e) {
    throw new ScheduleError(`Could not reach Studie+: ${(e as Error).message}`);
  }
  if (!response.ok) {
    if (
      (response.status === 401 || response.status === 403) &&
      depth < 5
    ) {
      if (!refreshToken)
        throw new ScheduleError(
          `HTTP ${response.status}: token expired and no refresher is set.`,
        );
      // cfg is a pointer so by updating the utoken here it will trickle upwards.
      cfg.utoken = await refreshToken();
      return await post(cfg, body, endpoint, depth + 1);
    }

    throw new ScheduleError(
      `HTTP ${response.status} from server. 401/403 = cookies expired or wrong; ` +
        `500 = strong name changed`,
    );
  }
  const text = await response.text();
  if (response.redirected && !text.startsWith("//")) {
    throw new ScheduleError(
      `Studie+ redirected the request to ${response.url} instead of answering it ` +
        `(the address moved, or the session/headers were rejected).`,
    );
  }
  return text;
}
