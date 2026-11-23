import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCheckInHabit,
  useUndoHabitCheckin,
  useUpdateHabitCheckin,
  getGetHabitsQueryKey,
  getGetDashboardQueryKey,
  type Habit,
  type HabitCheckinBodyStatus,
} from "@workspace/api-client-react";
import { Check, ChevronDown, Loader2, Undo2 } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/today";

export const MOOD_OPTIONS: { value: HabitCheckinBodyStatus; label: string }[] = [
  { value: "great", label: "Great" },
  { value: "okay", label: "Okay" },
  { value: "struggling", label: "Struggling" },
];

export function moodLabel(status: string | null | undefined): string | null {
  return MOOD_OPTIONS.find((m) => m.value === status)?.label ?? null;
}

const LONG_PRESS_MS = 500;

/** Tap to check in (great) or undo; long-press or the mood menu to pick a mood. */
export function HabitCheckControl({ habit, compact = false }: { habit: Habit; compact?: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const checkIn = useCheckInHabit();
  const undo = useUndoHabitCheckin();
  const [menuOpen, setMenuOpen] = useState(false);
  const timer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const updateMood = useUpdateHabitCheckin();
  const busy = checkIn.isPending || undo.isPending || updateMood.isPending;
  const done = habit.checkedInToday;
  const mood = moodLabel(habit.todayStatus);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetHabitsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetDashboardQueryKey() });
  };
  const doCheck = (status: HabitCheckinBodyStatus) => {
    haptic();
    checkIn.mutate({ id: habit.id, data: { status } }, {
      onSuccess: refresh,
      onError: () => toast({ variant: "destructive", title: "Couldn't check in", description: "Please try again." }),
    });
  };
  /** Already checked in today: change only the mood via PATCH (atomic, no undo+redo). */
  const doMood = (status: HabitCheckinBodyStatus) => {
    haptic();
    updateMood.mutate({ id: habit.id, data: { status } }, {
      onSuccess: refresh,
      onError: () => toast({ variant: "destructive", title: "Couldn't change mood", description: "Please try again." }),
    });
  };
  const doUndo = () => {
    haptic();
    undo.mutate({ id: habit.id }, {
      onSuccess: refresh,
      onError: () => toast({ variant: "destructive", title: "Couldn't undo", description: "Please try again." }),
    });
  };
  const clearTimer = () => { if (timer.current) { window.clearTimeout(timer.current); timer.current = null; } };

  return (
    <div className="flex items-stretch gap-2 w-full">
      <button
        type="button"
        data-testid={`button-habit-check-${habit.id}`}
        aria-pressed={done}
        aria-label={done ? `Undo check-in for ${habit.name}` : `Check in ${habit.name}`}
        disabled={busy}
        onPointerDown={() => {
          longPressed.current = false;
          clearTimer();
          timer.current = window.setTimeout(() => { longPressed.current = true; haptic(20); setMenuOpen(true); }, LONG_PRESS_MS);
        }}
        onPointerUp={clearTimer}
        onPointerLeave={clearTimer}
        onContextMenu={(e) => { e.preventDefault(); setMenuOpen(true); }}
        onClick={() => {
          if (longPressed.current) { longPressed.current = false; return; }
          if (done) doUndo(); else doCheck("great");
        }}
        className={cn(
          "flex-1 min-h-11 rounded-xl font-subheading text-sm transition-all flex items-center justify-center gap-2",
          compact ? "py-2" : "py-3",
          done
            ? "bg-secondary/10 text-secondary border border-secondary/20 hover:bg-secondary/15"
            : "bg-muted/50 text-foreground hover:bg-secondary hover:text-secondary-foreground",
        )}
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : done ? (
          <><Check className="w-4 h-4" /> Completed Today{mood ? ` · ${mood}` : ""}<Undo2 className="w-3.5 h-3.5 opacity-60" aria-hidden="true" /></>
        ) : "Check In"}
      </button>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={`Choose mood for ${habit.name}`} data-testid={`button-habit-mood-${habit.id}`}
            disabled={busy}
            className="min-w-11 min-h-11 rounded-xl bg-muted/50 text-muted-foreground hover:text-foreground flex items-center justify-center">
            <ChevronDown className="w-4 h-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>How did it go?</DropdownMenuLabel>
          {MOOD_OPTIONS.map((m) => (
            <DropdownMenuItem key={m.value} className="min-h-11" data-testid={`menu-mood-${m.value}`}
              onSelect={() => pickMood(done, m.value, doCheck, doMood)}>
              {m.label}{habit.todayStatus === m.value ? " (current)" : ""}
            </DropdownMenuItem>
          ))}
          {done && (
            <DropdownMenuItem className="min-h-11" onSelect={doUndo}>Undo today's check-in</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Not yet checked in: POST check-in with the mood. Already checked: PATCH mood only. */
export function pickMood<S>(done: boolean, status: S, checkIn: (s: S) => void, updateMood: (s: S) => void): void {
  if (done) updateMood(status); else checkIn(status);
}
