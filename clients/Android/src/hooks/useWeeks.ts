import { useCallback, useEffect, useRef, useState } from "react";
import { addDays, dateKey } from "../../../../lib/times";
import { useConfig } from "../config/ConfigContext";
import { errorText } from "../i18n";
import { scheduleChanged, subscribeSchedule, sync } from "../lib/sync";
import { currentMondays, loadWeek, updateWeek, type StoredWeek } from "../lib/updateSchedule";

const FRESH_MS = 15 * 60_000;

export interface Weeks {
  /** By dateKey of the Monday. Null: not stored. Missing: not read yet. */
  weeks: Record<string, StoredWeek | null>;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** The stored weeks around `monday`. With a personal login, `monday`'s own week is also fetched when it is old. */
export function useWeeks(monday: Date): Weeks {
  const { config } = useConfig();
  const [weeks, setWeeks] = useState<Weeks["weeks"]>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(new Map<string, number>());
  const running = useRef(0);
  const key = dateKey(monday);

  useEffect(() => {
    let current = true;
    const read = async () => {
      const mondays = [-7, 0, 7].map((n) => addDays(monday, n));
      const found = await Promise.all(mondays.map(loadWeek));
      if (!current) return;
      setWeeks((prev) => ({
        ...prev,
        ...Object.fromEntries(mondays.map((m, i) => [dateKey(m), found[i]])),
      }));
    };
    void read();
    const unsubscribe = subscribeSchedule(read);
    return () => {
      current = false;
      unsubscribe();
    };
  }, [key, config.useLogin, config.username]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async () => {
    tried.current.set(key, Date.now());
    running.current++;
    setLoading(true);
    setError(null);
    try {
      // This and next week also decide the alarm, so those go through sync.
      if (!config.useLogin || currentMondays().some((m) => dateKey(m) === key)) await sync();
      else {
        await updateWeek(monday);
        scheduleChanged();
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      if (--running.current === 0) setLoading(false);
    }
  }, [key, config.useLogin]); // eslint-disable-line react-hooks/exhaustive-deps

  const week = weeks[key];
  useEffect(() => {
    if (week === undefined) return;
    const last = Math.max(week?.updatedAt.getTime() ?? 0, tried.current.get(key) ?? 0);
    const isCurrent = currentMondays().some((m) => dateKey(m) === key);
    if ((!config.useLogin && !isCurrent) || Date.now() - last < FRESH_MS) return;
    // Not for weeks that are only swiped past.
    const timer = setTimeout(refresh, 400);
    return () => clearTimeout(timer);
  }, [week, key, config.useLogin, refresh]);

  return { weeks, loading, error, refresh };
}
