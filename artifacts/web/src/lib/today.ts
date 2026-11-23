import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  localDay,
  getGetDashboardQueryKey,
  getGetHabitsQueryKey,
  getGetIntentionsQueryKey,
  getGetIntentionHistoryQueryKey,
  getGetPeopleRemindersQueryKey,
} from "@workspace/api-client-react";

/** Query-key prefixes that depend on "today" and must refetch on rollover. */
export function todayDependentKeys(): ReadonlyArray<readonly unknown[]> {
  return [
    getGetDashboardQueryKey(),
    getGetHabitsQueryKey(),
    [getGetIntentionsQueryKey()[0]],
    getGetIntentionHistoryQueryKey(),
    getGetPeopleRemindersQueryKey(),
  ];
}

/** Live clock that ticks every `intervalMs` and on tab focus. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, intervalMs);
    const onVis = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", tick);
    };
  }, [intervalMs]);
  return now;
}

/** Invalidates today-dependent queries whenever the local calendar day changes
 *  (midnight while open, or returning to a tab left open overnight). */
export function useLocalDayRollover(): string {
  const now = useNow();
  const day = localDay(now);
  const qc = useQueryClient();
  const prev = useRef(day);
  useEffect(() => {
    if (prev.current === day) return;
    prev.current = day;
    for (const queryKey of todayDependentKeys()) qc.invalidateQueries({ queryKey });
  }, [day, qc]);
  return day;
}

export function isConflict(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { status?: unknown }).status === 409;
}

/** Optional haptic tap; only where the browser supports it. */
export function haptic(ms = 10): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms);
  } catch {
    /* unsupported */
  }
}
