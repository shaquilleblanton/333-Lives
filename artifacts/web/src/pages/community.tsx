import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  useGetCommunityEvents,
  useCreateCommunityEvent,
  useDeleteCommunityEvent,
  useRespondToCommunityEvent,
  getGetCommunityEventsQueryKey,
  localDay,
  parseLocalDateTime,
} from "@workspace/api-client-react";
import type { CommunityEvent } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Calendar, Plus, Users, Star, Trophy, Utensils, Heart,
  PartyPopper, X, ChevronLeft, ChevronRight, CheckCircle2,
  Clock, Send, Unlock, Lock, CalendarCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorRetryView } from "@/components/ui/error-retry-view";
import { cn } from "@/lib/utils";

/**
 * Community calendar — circle-facing view.
 * Privacy tiers surfaced to the circle:
 *   open      → full card (come through)
 *   scheduled → full card (committed)
 *   locked    → "Busy" indicator, no details (server already masks title/desc)
 * Private events are excluded server-side and never reach this component.
 */

type WindowType = "open" | "locked" | "scheduled";

const WINDOW_TYPE_META: Record<WindowType, {
  label: string;
  icon: React.ElementType;
  color: string;
  dotColor: string;
  description: string;
}> = {
  open:      { label: "Open",      icon: Unlock,       color: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30", dotColor: "bg-emerald-400",  description: "I'm available — come through" },
  scheduled: { label: "Scheduled", icon: CalendarCheck, color: "text-primary    bg-primary/10    border-primary/30",     dotColor: "bg-primary/70",   description: "Already committed to something" },
  locked:    { label: "Locked",    icon: Lock,          color: "text-amber-400  bg-amber-400/10  border-amber-400/30",   dotColor: "bg-amber-400",    description: "Do not disturb — Busy indicator only" },
};

/** Backend requires startTime/endTime as full ISO instants. Build them from the
 *  native date + time inputs in local time; empty time => undefined. End uses
 *  endDate when given, otherwise startDate. */
export function communityTimeToISO(day: string, time: string): string | undefined {
  if (!day || !time) return undefined;
  const d = parseLocalDateTime(`${day}T${time.slice(0, 5)}`);
  return d ? d.toISOString() : undefined;
}

export function buildCommunityEventBody<T extends { startDate: string; endDate: string; startTime: string; endTime: string }>(form: T) {
  return {
    ...form,
    endDate: form.endDate || undefined,
    startTime: communityTimeToISO(form.startDate, form.startTime),
    endTime: communityTimeToISO(form.endDate || form.startDate, form.endTime),
  };
}

/** Display a stored time: legacy "HH:mm" as-is, ISO instants as local time. */
export function formatCommunityTime(value: string | null | undefined): string {
  if (!value) return "";
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return value;
  return new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const CATEGORY_META: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  graduation:     { label: "Graduation",  icon: Trophy,      color: "text-amber-400   bg-amber-400/10  border-amber-400/30" },
  cookout:        { label: "Cookout",     icon: Utensils,    color: "text-orange-400  bg-orange-400/10 border-orange-400/30" },
  reunion:        { label: "Reunion",     icon: Users,       color: "text-primary     bg-primary/10    border-primary/30" },
  sporting_event: { label: "Sporting",   icon: Star,        color: "text-secondary   bg-secondary/10  border-secondary/30" },
  birthday:       { label: "Birthday",   icon: PartyPopper, color: "text-pink-400    bg-pink-400/10   border-pink-400/30" },
  wedding:        { label: "Wedding",    icon: Heart,       color: "text-rose-400    bg-rose-400/10   border-rose-400/30" },
  open_day:       { label: "Open Day",   icon: Unlock,      color: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30" },
  request:        { label: "Request",    icon: Send,        color: "text-accent      bg-accent/10     border-accent/30" },
  other:          { label: "Other",      icon: Calendar,    color: "text-muted-foreground bg-muted/30 border-border" },
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  open:      { label: "Open",      color: "text-secondary   bg-secondary/10   border-secondary/30" },
  confirmed: { label: "Confirmed", color: "text-primary     bg-primary/10     border-primary/30" },
  pending:   { label: "Pending",   color: "text-accent      bg-accent/10      border-accent/30" },
  declined:  { label: "Declined",  color: "text-destructive bg-destructive/10 border-destructive/30" },
};

function getDaysInMonth(year: number, month: number) { return new Date(year, month + 1, 0).getDate(); }
function getFirstDayOfMonth(year: number, month: number) { return new Date(year, month, 1).getDay(); }

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function resolveWT(event: CommunityEvent): WindowType {
  const wt = event.windowType as string | null | undefined;
  if (wt === "open" || wt === "locked") return wt;
  return "scheduled";
}

function WindowTypeBadge({ wt }: { wt: WindowType }) {
  const meta = WINDOW_TYPE_META[wt];
  const Icon = meta.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border font-subheading", meta.color)}>
      <Icon className="w-3 h-3" />{meta.label}
    </span>
  );
}

function CategoryBadge({ category }: { category: string }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.other!;
  const Icon = meta.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border font-subheading", meta.color)}>
      <Icon className="w-3 h-3" />{meta.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? STATUS_META.open!;
  return <span className={cn("px-2 py-0.5 rounded-full text-xs border font-subheading", meta.color)}>{meta.label}</span>;
}

/**
 * EventCard applies circle display rules:
 *   locked → "Busy" amber block, no title/description (server already masks)
 *   open / scheduled → full card
 */
function EventCard({
  event, onSelect, onDelete, compact = false,
}: {
  event: CommunityEvent;
  onSelect: (e: CommunityEvent) => void;
  onDelete: (id: number) => void;
  compact?: boolean;
}) {
  const wt = resolveWT(event);

  if (wt === "locked") {
    return (
      <div className="bg-amber-400/5 border border-amber-400/20 rounded-xl p-3 flex items-center gap-3">
        <Lock className="w-4 h-4 text-amber-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-subheading text-amber-400/80 font-medium">Busy</p>
          <p className="text-xs text-muted-foreground/60 mt-0.5">
            {new Date(event.startDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            {event.startTime ? ` · ${formatCommunityTime(event.startTime)}` : ""}
          </p>
        </div>
        <WindowTypeBadge wt="locked" />
      </div>
    );
  }

  const catMeta = CATEGORY_META[event.category] ?? CATEGORY_META.other!;
  const CatIcon = catMeta.icon;

  if (compact) {
    return (
      <button
        onClick={() => onSelect(event)}
        className="w-full text-left bg-card/50 border border-border/50 rounded-xl p-3 hover:border-primary/30 hover:bg-card transition-all"
      >
        <div className="flex items-center gap-2">
          <span className={cn("w-2 h-2 rounded-full shrink-0", WINDOW_TYPE_META[wt].dotColor)} />
          <p className="text-sm text-foreground font-subheading truncate flex-1">{event.title}</p>
          <span className="text-xs text-muted-foreground shrink-0">
            {new Date(event.startDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}
          </span>
        </div>
        <div className="flex items-center gap-1.5 mt-1.5 ml-3.5">
          <CategoryBadge category={event.category} />
          <WindowTypeBadge wt={wt} />
        </div>
      </button>
    );
  }

  return (
    <div
      className="bg-card/50 border border-border/50 rounded-xl p-4 hover:border-primary/30 hover:bg-card transition-all cursor-pointer space-y-3"
      onClick={() => onSelect(event)}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", catMeta.color)}>
            <CatIcon className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">{event.title}</p>
            <p className="text-xs text-muted-foreground font-subheading">
              {new Date(event.startDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
            </p>
          </div>
        </div>
        <WindowTypeBadge wt={wt} />
      </div>
      {event.description && <p className="text-xs text-muted-foreground/80 line-clamp-2">{event.description}</p>}
      <div className="flex items-center gap-1.5">
        <StatusBadge status={event.status} />
        {event.startTime && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground font-subheading">
            <Clock className="w-3 h-3" />{formatCommunityTime(event.startTime)}
          </span>
        )}
      </div>
      <button
        onClick={e => { e.stopPropagation(); onDelete(event.id); }}
        className="text-xs text-muted-foreground hover:text-destructive transition-colors font-subheading"
      >
        Remove
      </button>
    </div>
  );
}

/**
 * WeekStrip — 7-day at-a-glance availability view (#78).
 * Shows today + next 6 days as tappable blocks, colour-coded by the dominant
 * windowType for that day. Locked days show as "Busy", open days glow emerald.
 */
function WeekStrip({ events, onDayClick }: { events: CommunityEvent[]; onDayClick: (ds: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return d;
  });

  const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function dominantWT(ds: string): WindowType | null {
    const dayEvs = events.filter(e => e.startDate === ds || (e.endDate && e.startDate <= ds && e.endDate >= ds));
    if (dayEvs.length === 0) return null;
    if (dayEvs.some(e => (e.windowType as WindowType) === "open")) return "open";
    if (dayEvs.some(e => (e.windowType as WindowType) === "locked")) return "locked";
    return "scheduled";
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-subheading text-muted-foreground uppercase tracking-wider">This Week</p>
      <div className="grid grid-cols-7 gap-2">
        {days.map((d, i) => {
          const ds = localDay(d);
          const isToday = i === 0;
          const wt = dominantWT(ds);
          const meta = wt ? WINDOW_TYPE_META[wt] : null;
          return (
            <button
              key={ds}
              onClick={() => onDayClick(ds)}
              className={cn(
                "flex flex-col items-center gap-1 py-3 px-1 rounded-xl border transition-all hover:scale-105",
                wt === "open"      && "bg-emerald-400/10 border-emerald-400/40 hover:border-emerald-400",
                wt === "locked"    && "bg-amber-400/10   border-amber-400/40   hover:border-amber-400",
                wt === "scheduled" && "bg-primary/10      border-primary/30     hover:border-primary",
                !wt                && "bg-card/50          border-border/50      hover:border-border",
                isToday            && "ring-1 ring-primary/40",
              )}
            >
              <span className="text-[10px] font-subheading text-muted-foreground uppercase">
                {isToday ? "Today" : DAY_LABELS[d.getDay()]}
              </span>
              <span className={cn(
                "text-base font-serif",
                wt === "open"      && "text-emerald-400",
                wt === "locked"    && "text-amber-400",
                wt === "scheduled" && "text-primary",
                !wt                && "text-foreground",
              )}>
                {d.getDate()}
              </span>
              {meta ? (
                <span className={cn("text-[9px] font-subheading truncate max-w-full px-1", meta.color.split(" ")[0])}>
                  {wt === "locked" ? "Busy" : meta.label}
                </span>
              ) : (
                <span className="text-[9px] font-subheading text-muted-foreground/50">Free</span>
              )}
              {meta && <span className={cn("w-1.5 h-1.5 rounded-full", meta.dotColor)} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const DEFAULT_FORM = {
  title: "", description: "", category: "other" as string,
  startDate: "", endDate: "", startTime: "", endTime: "",
  windowType: "scheduled" as WindowType,
};

export default function Community() {
  const qc = useQueryClient();
  const { data: events = [], isLoading, isError, refetch } = useGetCommunityEvents();
  const createEvent = useCreateCommunityEvent();
  const deleteEvent = useDeleteCommunityEvent();
  const respondEvent = useRespondToCommunityEvent();

  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CommunityEvent | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [form, setForm] = useState(DEFAULT_FORM);
  const [createError, setCreateError] = useState<string | null>(null);

  function invalidate() { qc.invalidateQueries({ queryKey: getGetCommunityEventsQueryKey() }); }

  function handlePrevMonth() {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
  }
  function handleNextMonth() {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
  }

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);
  const todayStr = localDay(today);

  function dateStr(day: number) {
    return `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function eventsOnDate(ds: string) {
    return events.filter(e => e.startDate === ds || (e.endDate && e.startDate <= ds && e.endDate >= ds));
  }

  function filteredEvents() {
    return events.filter(e => {
      if (activeFilter === "all") return true;
      const wt = resolveWT(e);
      if (activeFilter === "open" || activeFilter === "locked" || activeFilter === "scheduled") return wt === activeFilter;
      if (activeFilter === "request") return e.category === "request";
      return e.category === activeFilter;
    }).sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  function handleDayClick(day: number) {
    const ds = dateStr(day);
    setSelectedDate(prev => prev === ds ? null : ds);
    setSelectedEvent(null);
    setShowForm(false);
  }

  function openNewForm(date?: string, wt?: WindowType) {
    setForm({ ...DEFAULT_FORM, startDate: date ?? "", windowType: wt ?? "scheduled" });
    setSelectedEvent(null);
    setShowForm(true);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    try {
      await createEvent.mutateAsync({ data: { ...buildCommunityEventBody(form), userId: 1 } as Parameters<typeof createEvent.mutateAsync>[0]["data"] });
      invalidate();
      setShowForm(false);
      setForm(DEFAULT_FORM);
    } catch {
      setCreateError("We couldn't add that event. Check the date and time and try again.");
    }
  }

  async function handleRespond(id: number, status: "confirmed" | "declined") {
    await respondEvent.mutateAsync({ id, data: { status } });
    invalidate();
    setSelectedEvent(null);
  }

  async function handleDelete(id: number) {
    await deleteEvent.mutateAsync({ id });
    invalidate();
    setSelectedEvent(null);
  }

  const selectedDateEvents = selectedDate ? eventsOnDate(selectedDate) : [];
  const upcomingEvents = filteredEvents().filter(e => e.startDate >= todayStr).slice(0, 8);

  if (isError) {
    return (
      <div className="p-6 md:p-10 max-w-6xl mx-auto w-full pt-20">
        <ErrorRetryView
          title="Couldn't load community calendar"
          description="We had trouble loading events. Check your connection and try again."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-10 max-w-6xl mx-auto w-full space-y-10 animate-in fade-in duration-700">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border/50 pb-8">
        <div className="space-y-1">
          <h1 className="text-3xl md:text-4xl font-serif text-foreground">Community Calendar</h1>
          <p className="text-muted-foreground font-subheading text-sm max-w-md">
            Stay connected. Mark open days. Celebrate together.
          </p>
        </div>
        <Button onClick={() => openNewForm()} className="bg-primary hover:bg-primary/90 text-primary-foreground font-subheading gap-2 shrink-0">
          <Plus className="w-4 h-4" /> Add Event
        </Button>
      </header>

      {/* ── Week-at-a-glance availability strip (#78) ── */}
      <WeekStrip events={events} onDayClick={(ds) => {
        const d = new Date(ds + "T12:00:00");
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
        setSelectedDate(ds);
      }} />

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {/* Month nav */}
          <div className="flex items-center justify-between">
            <button onClick={handlePrevMonth} aria-label="Previous month" className="p-2 rounded-lg hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h2 className="font-serif text-xl text-foreground">{MONTHS[viewMonth]} {viewYear}</h2>
            <button onClick={handleNextMonth} aria-label="Next month" className="p-2 rounded-lg hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors">
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Day headers */}
          <div className="grid grid-cols-7 gap-1">
            {DAYS.map(d => (
              <div key={d} className="text-center text-xs font-subheading text-muted-foreground py-2">{d}</div>
            ))}
          </div>

          {/* Calendar grid */}
          {isLoading ? (
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 35 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstDay }).map((_, i) => <div key={`empty-${i}`} />)}
              {Array.from({ length: daysInMonth }).map((_, i) => {
                const day = i + 1;
                const ds = dateStr(day);
                const dayEvs = eventsOnDate(ds);
                const isToday = ds === todayStr;
                const isSelected = selectedDate === ds;
                const hasOpen      = dayEvs.some(e => resolveWT(e) === "open");
                const hasLocked    = dayEvs.some(e => resolveWT(e) === "locked");
                const hasScheduled = dayEvs.some(e => resolveWT(e) === "scheduled");
                const hasRequest   = dayEvs.some(e => e.category === "request" && e.status === "pending");
                return (
                  <button
                    key={day}
                    onClick={() => handleDayClick(day)}
                    className={cn(
                      "min-h-[56px] rounded-xl p-1.5 text-left transition-all duration-200 border relative group",
                      isSelected ? "bg-primary/15 border-primary/50" :
                      isToday    ? "bg-card border-primary/30" :
                                   "bg-card/50 border-transparent hover:border-border hover:bg-card",
                    )}
                  >
                    <span className={cn(
                      "text-xs font-subheading w-6 h-6 flex items-center justify-center rounded-full",
                      isToday && "bg-primary text-primary-foreground",
                      !isToday && isSelected && "text-primary",
                      !isToday && !isSelected && "text-muted-foreground group-hover:text-foreground"
                    )}>{day}</span>
                    <div className="flex gap-0.5 flex-wrap mt-0.5">
                      {hasOpen      && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                      {hasLocked    && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
                      {hasScheduled && <span className="w-1.5 h-1.5 rounded-full bg-primary/70" />}
                      {hasRequest   && <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Legend */}
          <div className="flex flex-wrap gap-4 pt-2">
            {(Object.entries(WINDOW_TYPE_META) as [WindowType, typeof WINDOW_TYPE_META[WindowType]][]).map(([k, meta]) => (
              <span key={k} className="flex items-center gap-1.5 text-xs text-muted-foreground font-subheading">
                <span className={cn("w-2 h-2 rounded-full", meta.dotColor)} />{meta.label}
              </span>
            ))}
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-subheading">
              <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />Request
            </span>
          </div>

          {/* Selected date events */}
          <AnimatePresence>
            {selectedDate && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-lg text-foreground">
                    {new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
                  </h3>
                  <Button variant="ghost" size="sm" onClick={() => openNewForm(selectedDate)} className="gap-1 text-muted-foreground hover:text-primary text-xs">
                    <Plus className="w-3 h-3" /> Add
                  </Button>
                </div>
                {selectedDateEvents.length === 0 ? (
                  <div className="bg-card border border-border rounded-xl p-6 text-center">
                    <p className="text-muted-foreground text-sm font-subheading">Nothing scheduled.</p>
                    <Button variant="ghost" size="sm" onClick={() => openNewForm(selectedDate, "open")} className="mt-2 text-emerald-400 gap-1">
                      <Unlock className="w-3 h-3" /> Mark as Open
                    </Button>
                  </div>
                ) : (
                  selectedDateEvents.map(ev => (
                    <EventCard key={ev.id} event={ev} onSelect={setSelectedEvent} onDelete={handleDelete} />
                  ))
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            {[
              { key: "all",       label: "All" },
              { key: "open",      label: "Open" },
              { key: "scheduled", label: "Scheduled" },
              { key: "locked",    label: "Locked" },
              { key: "request",   label: "Requests" },
              { key: "open_day",  label: "Open Day" },
              { key: "other",     label: "Other" },
            ].map(f => (
              <button
                key={f.key}
                onClick={() => setActiveFilter(f.key)}
                aria-pressed={activeFilter === f.key}
                className={cn(
                  "px-3 py-1 min-h-11 rounded-full text-xs font-subheading border transition-all",
                  activeFilter === f.key
                    ? "bg-primary/15 border-primary/50 text-primary"
                    : "bg-card border-border text-muted-foreground hover:text-foreground hover:border-primary/30"
                )}
              >{f.label}</button>
            ))}
          </div>

          <div className="space-y-3">
            <h3 className="font-serif text-lg text-foreground">Upcoming</h3>
            {isLoading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)
            ) : upcomingEvents.length === 0 ? (
              <div className="bg-card border border-border rounded-xl p-6 text-center">
                <Calendar className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground text-sm font-subheading">Nothing coming up.</p>
                <p className="text-muted-foreground/60 text-xs mt-1">Add an open day so family knows when to reach out.</p>
              </div>
            ) : (
              upcomingEvents.map((ev, i) => (
                <motion.div key={ev.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                  <EventCard event={ev} onSelect={setSelectedEvent} onDelete={handleDelete} compact />
                </motion.div>
              ))
            )}
          </div>

          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Unlock className="w-4 h-4 text-emerald-400" />
              <span className="font-subheading text-sm font-medium text-emerald-400">Mark an Open Day</span>
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed">Let your circle know when you're available.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm"
                className="border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10 font-subheading text-xs gap-1"
                onClick={() => openNewForm(undefined, "open")}>
                <Unlock className="w-3 h-3" /> Open
              </Button>
              <Button variant="outline" size="sm"
                className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10 font-subheading text-xs gap-1"
                onClick={() => openNewForm(undefined, "locked")}>
                <Lock className="w-3 h-3" /> Locked
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Event detail modal */}
      <AnimatePresence>
        {selectedEvent && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4"
            onClick={() => setSelectedEvent(null)}>
            <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
              className="bg-card border border-border rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl"
              onClick={e => e.stopPropagation()}>
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <CategoryBadge category={selectedEvent.category} />
                    <WindowTypeBadge wt={resolveWT(selectedEvent)} />
                  </div>
                  <h3 className="font-serif text-xl text-foreground">{selectedEvent.title}</h3>
                </div>
                <button onClick={() => setSelectedEvent(null)} aria-label="Close event details" className="min-w-11 min-h-11 flex items-center justify-center text-muted-foreground hover:text-foreground p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 text-sm text-muted-foreground font-subheading">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-primary" />
                  <span>{new Date(selectedEvent.startDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span>
                </div>
                {selectedEvent.startTime && (
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-primary" />
                    <span>{formatCommunityTime(selectedEvent.startTime)}{selectedEvent.endTime && ` — ${formatCommunityTime(selectedEvent.endTime)}`}</span>
                  </div>
                )}
                {selectedEvent.requestedBy && (
                  <div className="flex items-center gap-2">
                    <Send className="w-4 h-4 text-accent" />
                    <span>Requested by {selectedEvent.requestedBy}</span>
                  </div>
                )}
              </div>
              {selectedEvent.description && (
                <p className="text-foreground/80 text-sm leading-relaxed border-t border-border pt-3">{selectedEvent.description}</p>
              )}
              <StatusBadge status={selectedEvent.status} />
              {selectedEvent.category === "request" && selectedEvent.status === "pending" && (
                <div className="flex gap-2 pt-1">
                  <Button size="sm" className="flex-1 bg-secondary hover:bg-secondary/90 text-secondary-foreground font-subheading gap-1"
                    onClick={() => handleRespond(selectedEvent.id, "confirmed")}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Confirm
                  </Button>
                  <Button size="sm" variant="outline" className="flex-1 border-destructive/40 text-destructive hover:bg-destructive/10 font-subheading"
                    onClick={() => handleRespond(selectedEvent.id, "declined")}>
                    Decline
                  </Button>
                </div>
              )}
              <div className="pt-1 border-t border-border">
                <button onClick={() => handleDelete(selectedEvent.id)} className="text-xs text-muted-foreground hover:text-destructive transition-colors font-subheading">
                  Remove event
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add Event form */}
      <AnimatePresence>
        {showForm && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4"
            onClick={() => setShowForm(false)}>
            <motion.form initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
              className="bg-card border border-border rounded-2xl p-6 max-w-md w-full space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
              onClick={e => e.stopPropagation()} onSubmit={handleCreate}>
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-xl text-foreground">Add to Circle Calendar</h3>
                <button type="button" onClick={() => setShowForm(false)} aria-label="Close new event form" className="min-w-11 min-h-11 flex items-center justify-center text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                <input required placeholder="Event title"
                  value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary font-subheading" />

                <div>
                  <label className="text-xs text-muted-foreground font-subheading mb-2 block uppercase tracking-wider">Availability Tier</label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["open", "scheduled", "locked"] as WindowType[]).map(wt => {
                      const meta = WINDOW_TYPE_META[wt];
                      const Icon = meta.icon;
                      return (
                        <button key={wt} type="button"
                          onClick={() => setForm(f => ({ ...f, windowType: wt }))}
                          className={cn(
                            "flex flex-col items-center gap-1.5 px-2 py-3 rounded-lg border text-xs font-subheading transition-all",
                            form.windowType === wt ? cn("border-2", meta.color) : "bg-background border-border text-muted-foreground hover:border-primary/30"
                          )}>
                          <Icon className="w-4 h-4" />
                          <span className="font-medium">{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground/60 mt-1.5">{WINDOW_TYPE_META[form.windowType].description}</p>
                </div>

                <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                  className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm text-foreground focus:outline-none focus:border-primary font-subheading">
                  {Object.entries(CATEGORY_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-muted-foreground font-subheading mb-1 block">Start Date</label>
                    <input type="date" required value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))}
                      className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary font-subheading" />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground font-subheading mb-1 block">End Date (opt.)</label>
                    <input type="date" value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))}
                      className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary font-subheading" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-muted-foreground font-subheading mb-1 block">Start Time</label>
                    <input type="time" value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))}
                      className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary font-subheading" />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground font-subheading mb-1 block">End Time</label>
                    <input type="time" value={form.endTime} onChange={e => setForm(f => ({ ...f, endTime: e.target.value }))}
                      className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary font-subheading" />
                  </div>
                </div>

                <textarea placeholder="Description (optional)" value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full bg-background border border-border rounded-lg px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary font-subheading resize-none h-20" />
              </div>

              {createError && <p role="alert" className="text-xs text-destructive">{createError}</p>}
              <div className="flex gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)} className="flex-1">Cancel</Button>
                <Button type="submit" disabled={createEvent.isPending || !form.title.trim() || !form.startDate}
                  className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90">
                  Add Event
                </Button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
