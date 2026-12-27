import { useCallback, useEffect, useRef, useState } from "react";
import type { Assignment } from "../../../../lib/assignments";
import { errorText } from "../i18n";
import { notifyInvitations } from "../lib/assignmentNews";
import { loadStored, type StoredAssignments } from "../lib/assignments";
import { syncAssignments } from "../lib/sync";

const FRESH_MS = 5 * 60_000;

export interface Assignments {
  /** Null until something has been read or fetched. */
  stored: StoredAssignments | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Puts a newer version of one assignment in the list. */
  replace: (a: Assignment) => void;
}

/** The overview: what is stored right away, and then what Studie+ has if that is old. */
export function useAssignments(): Assignments {
  const [stored, setStored] = useState<StoredAssignments | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  const refresh = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setLoading(true);
    setError(null);
    try {
      const fetched = await syncAssignments();
      setStored(fetched);
      // Not worth waiting for: the overview doesn't show them.
      notifyInvitations(fetched.assignments).catch((e) => console.warn("Could not check for invitations", e));
    } catch (e) {
      setError(errorText(e));
    } finally {
      running.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStored().then((s) => {
      if (s) setStored(s);
      if (s && Date.now() - s.updatedAt.getTime() < FRESH_MS) setLoading(false);
      else void refresh();
    });
  }, [refresh]);

  const replace = useCallback(
    (a: Assignment) =>
      setStored((s) => s && { ...s, assignments: s.assignments.map((old) => (old.id === a.id ? a : old)) }),
    [],
  );

  return { stored, loading, error, refresh, replace };
}
