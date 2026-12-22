// Lets lib/unilogin.ts log in when the app isn't on screen, by using a page the native side opens.

import { AppState } from "react-native";
import { AlarmEngine } from "../../modules/alarm-engine";
import {
  ALLOWED_DOMAINS,
  attachLoginHost,
  failLogin,
  handleLoginMessage,
} from "./unilogin";

/** While the app is on screen this changes nothing: <UniloginHost/> does the job then. */
export async function withBackgroundLogin(work: () => Promise<void>): Promise<void> {
  const engine = AlarmEngine;
  if (!engine || AppState.currentState === "active") return work();

  const subscriptions = [
    engine.addListener("onPageMessage", (e) => handleLoginMessage(e.data)),
    engine.addListener("onPageFailed", () => failLogin("unreachable")),
  ];
  const previous = attachLoginHost({
    start: (job) =>
      engine.openHiddenPage(job.uri, job.beforeScript ?? null, job.script ?? null, ALLOWED_DOMAINS),
    stop: () => engine.closeHiddenPage(),
  });
  try {
    await work();
  } finally {
    engine.closeHiddenPage();
    attachLoginHost(previous);
    subscriptions.forEach((s) => s.remove());
  }
}
