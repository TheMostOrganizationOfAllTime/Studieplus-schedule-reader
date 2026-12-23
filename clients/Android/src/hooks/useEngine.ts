import { useCallback, useEffect, useState } from "react";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import { AlarmEngine, type EngineState, type Readiness } from "../../modules/alarm-engine";

const NOTHING: EngineState = { skipDate: null, nextWake: null };

/** The next alarm and whether it is skipped. Follows the home screen widget too. */
export function useEngineState(): EngineState {
  const [state, setState] = useState<EngineState>(() => AlarmEngine?.getState() ?? NOTHING);
  useEffect(() => {
    const read = () => setState(AlarmEngine?.getState() ?? NOTHING);
    const change = AlarmEngine?.addListener("onStateChange", read);
    const active = AppState.addEventListener("change", (s) => s === "active" && read());
    return () => {
      change?.remove();
      active.remove();
    };
  }, []);
  return state;
}

const READY: Readiness = { exactAlarms: true, fullScreen: true, background: true, notifications: true };

/** What the phone still has to allow before the alarm can be relied on. */
export function useReadiness(): { readiness: Readiness; askNotifications: () => Promise<void> } {
  const [readiness, setReadiness] = useState<Readiness>(() => AlarmEngine?.getReadiness() ?? READY);
  const read = useCallback(() => setReadiness(AlarmEngine?.getReadiness() ?? READY), []);
  useEffect(() => {
    // The user comes back from the phone's settings. iOS answers a moment later, with an event.
    const change = AlarmEngine?.addListener("onStateChange", read);
    const active = AppState.addEventListener("change", (s) => s === "active" && read());
    return () => {
      change?.remove();
      active.remove();
    };
  }, [read]);

  const askNotifications = useCallback(async () => {
    if (Platform.OS === "android" && Number(Platform.Version) >= 33) {
      const answer = await PermissionsAndroid.request("android.permission.POST_NOTIFICATIONS");
      if (answer === "never_ask_again") AlarmEngine?.openSettings("notifications");
    } else {
      AlarmEngine?.openSettings("notifications");
    }
    read();
  }, [read]);
  return { readiness, askNotifications };
}
