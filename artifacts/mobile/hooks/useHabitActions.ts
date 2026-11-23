import { useQueryClient } from "@tanstack/react-query";
import {
  getGetDashboardQueryKey,
  getGetHabitsQueryKey,
  useCheckInHabit,
  useUndoHabitCheckin,
  useUpdateHabitCheckin,
} from "@workspace/api-client-react";
import * as Haptics from "expo-haptics";
import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";

export type HabitMood = "great" | "okay" | "struggling";

/**
 * Shared check-in / undo behaviour for Today strip and Habits tab.
 * A per-habit in-flight guard prevents double submissions (e.g. a long press
 * followed by the release tap, or rapid repeat taps). Haptics fire once per
 * accepted action only.
 */
export function useHabitActions() {
  const qc = useQueryClient();
  const checkIn = useCheckInHabit();
  const undo = useUndoHabitCheckin();
  const checkInRef = useRef(checkIn.mutateAsync);
  checkInRef.current = checkIn.mutateAsync;
  const updateMood = useUpdateHabitCheckin();
  const updateRef = useRef(updateMood.mutateAsync);
  updateRef.current = updateMood.mutateAsync;
  const undoRef = useRef(undo.mutateAsync);
  undoRef.current = undo.mutateAsync;
  const busyRef = useRef(new Set<number>());
  const [busy, setBusy] = useState<number[]>([]);

  const begin = (id: number) => {
    if (busyRef.current.has(id)) return false;
    busyRef.current.add(id);
    setBusy(Array.from(busyRef.current));
    return true;
  };
  const end = (id: number) => {
    busyRef.current.delete(id);
    setBusy(Array.from(busyRef.current));
  };
  const refresh = useCallback(() => {
    qc.invalidateQueries({ queryKey: getGetHabitsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
  }, [qc]);

  const checkInHabit = useCallback(
    (id: number, status: HabitMood = "great") => {
      if (!begin(id)) return false;
      void Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)).catch(() => {});
      void (async () => {
        try { await checkInRef.current({ id, data: { status } }); }
        catch { Alert.alert("Couldn't check in", "Please try again."); }
        finally { end(id); refresh(); }
      })();
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refresh],
  );

  const undoHabit = useCallback(
    (id: number) => {
      if (!begin(id)) return false;
      void Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => {});
      void (async () => {
        try { await undoRef.current({ id }); }
        catch { Alert.alert("Couldn't undo", "Please try again."); }
        finally { end(id); refresh(); }
      })();
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [refresh],
  );

  /**
   * Explicit mood choice. Already checked today -> PATCH (only today's existing
   * check-in changes). Not checked -> POST check-in with that mood.
   */
  const setHabitMood = useCallback(
    (id: number, status: HabitMood, checkedToday: boolean) => {
      if (!checkedToday) return checkInHabit(id, status);
      if (!begin(id)) return false;
      void Promise.resolve(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)).catch(() => {});
      void (async () => {
        try { await updateRef.current({ id, data: { status } }); }
        catch { Alert.alert("Couldn't update mood", "Please try again."); }
        finally { end(id); refresh(); }
      })();
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checkInHabit, refresh],
  );

  const isBusy = useCallback((id: number) => busyRef.current.has(id), [busy]);

  return { checkInHabit, undoHabit, setHabitMood, isBusy };
}
