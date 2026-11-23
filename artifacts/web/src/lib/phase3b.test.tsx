import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@clerk/react", () => ({ useClerk: () => ({}), SignIn: () => null, SignUp: () => null }));
vi.mock("@/lib/clerk", () => ({ basePath: "" }));

import { ApproxDateInput, convertPrecision, precisionOf } from "@/components/approx-date-input";
import { blockedDisplayName, buildReportReason, REPORT_REASONS } from "@/components/moderation";
import { moodLabel, MOOD_OPTIONS, pickMood } from "@/components/habit-check";
import { messageAccessUrl } from "@/pages/future";
import { buildGratitudeCreateBody } from "@/pages/gratitude";
import { buildCommunityEventBody, communityTimeToISO, formatCommunityTime } from "@/pages/community";
import { haptic, isConflict, todayDependentKeys } from "@/lib/today";
import { birthdayInputValue } from "@/pages/people";
import { defaultPlanDay, sessionDay } from "@/pages/workouts";
import { letterPlayback, triggerOptionsFor } from "@/pages/legacy-letters";

afterEach(() => vi.unstubAllGlobals());

describe("timeline approximate dates use native pickers", () => {
  it("detects precision from stored value", () => {
    expect(precisionOf("2005-06-15", false)).toBe("day");
    expect(precisionOf("2005-06", true)).toBe("month");
    expect(precisionOf("2005", true)).toBe("year");
  });
  it("converts between precisions without inventing invalid strings", () => {
    expect(convertPrecision("2005-06-15", "month")).toBe("2005-06");
    expect(convertPrecision("2005-06-15", "year")).toBe("2005");
    expect(convertPrecision("2005", "day")).toBe("2005-01-01");
    expect(convertPrecision("2005-06", "day")).toBe("2005-06-01");
  });
  it("renders a date, month, or year select — never a typed year box", () => {
    const day = renderToStaticMarkup(<ApproxDateInput value="2005-06-15" approximate={false} onChange={() => {}} />);
    expect(day).toContain('type="date"');
    const month = renderToStaticMarkup(<ApproxDateInput value="2005-06" approximate onChange={() => {}} />);
    expect(month).toContain('type="month"');
    const year = renderToStaticMarkup(<ApproxDateInput value="2005" approximate onChange={() => {}} />);
    expect(year).toContain('aria-label="Year"');
    for (const html of [day, month, year]) {
      expect(html).not.toContain('type="number"');
      expect(html).not.toContain("YYYY");
    }
  });
});

describe("people birthday picker", () => {
  it("maps stored month-day and optional year to a native date value", () => {
    expect(birthdayInputValue("06-15", "1985")).toBe("1985-06-15");
    expect(birthdayInputValue("02-29", "")).toBe("2000-02-29");
    expect(birthdayInputValue("02-29", "1900")).toBe("2000-02-29");
    expect(birthdayInputValue("", "")).toBe("");
  });
});

describe("workouts keep the chosen planning day", () => {
  it("parses session calendar days locally, even from UTC timestamps", () => {
    const d = sessionDay("2030-03-04T00:00:00.000Z");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2030, 2, 4]);
  });
  it("defaults to a future anchor but never to a past one", () => {
    const today = new Date(2030, 0, 10);
    expect(defaultPlanDay(new Date(2030, 0, 20), today).getDate()).toBe(20);
    expect(defaultPlanDay(new Date(2030, 0, 2), today).getDate()).toBe(10);
  });
});

describe("legacy letters only offer honest modes for new letters", () => {
  it("limits new letters to manual and date", () => {
    expect(triggerOptionsFor("date", true)).toEqual(["manual", "date"]);
    expect(triggerOptionsFor("if_gone", true)).toEqual(["manual", "date"]);
  });
  it("keeps an existing legacy mode visible on the letter that uses it", () => {
    expect(triggerOptionsFor("if_gone", false)).toEqual(["manual", "date", "if_gone"]);
    expect(triggerOptionsFor("milestone", false)).toContain("milestone");
  });
});

describe("moderation", () => {
  it("uses a known name only when this account already sees it, else Person #id", () => {
    const known = new Map([[7, "Rosa Delgado"]]);
    expect(blockedDisplayName(7, known)).toBe("Rosa Delgado");
    expect(blockedDisplayName(12, known)).toBe("Person #12");
    expect(blockedDisplayName(9, new Map([[9, "  "]]))).toBe("Person #9");
  });
  it("builds a bounded report reason from the picker plus details", () => {
    expect(buildReportReason(REPORT_REASONS[0], "")).toBe(REPORT_REASONS[0]);
    expect(buildReportReason("Something else", " repeated ads ")).toBe("Something else: repeated ads");
    expect(buildReportReason("x", "y".repeat(5000)).length).toBe(2000);
  });
});

describe("today helpers", () => {
  it("recognises 409 conflicts only", () => {
    expect(isConflict({ status: 409 })).toBe(true);
    expect(isConflict({ status: 500 })).toBe(false);
    expect(isConflict(null)).toBe(false);
  });
  it("refetches intentions, habits, dashboard and reminders on rollover", () => {
    const keys = todayDependentKeys().map((k) => k[0]);
    expect(keys).toEqual(expect.arrayContaining(["/api/dashboard", "/api/habits", "/api/intentions", "/api/people/reminders"]));
  });
  it("vibrates only where supported", () => {
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    haptic(15);
    expect(vibrate).toHaveBeenCalledWith(15);
    vi.stubGlobal("navigator", {});
    expect(() => haptic()).not.toThrow();
  });
  it("exposes the three habit moods", () => {
    expect(MOOD_OPTIONS.map((m) => m.value)).toEqual(["great", "okay", "struggling"]);
    expect(moodLabel("struggling")).toBe("Struggling");
    expect(moodLabel(null)).toBeNull();
  });
});

describe("habit mood uses PATCH once checked, POST otherwise", () => {
  it("routes to exactly one call, never undo+redo", () => {
    const post = vi.fn(); const patch = vi.fn();
    pickMood(false, "okay", post, patch);
    expect(post).toHaveBeenCalledWith("okay"); expect(patch).not.toHaveBeenCalled();
    post.mockClear();
    pickMood(true, "struggling", post, patch);
    expect(patch).toHaveBeenCalledWith("struggling"); expect(post).not.toHaveBeenCalled();
  });
});

describe("future message media is signed-only", () => {
  it("prefers the unlock capability, then the list capability, never a raw path", () => {
    expect(messageAccessUrl({ audioAccessUrl: "/api/media/a" }, { audioAccessUrl: "/api/media/b" })).toBe("/api/media/b");
    expect(messageAccessUrl({ audioAccessUrl: "/api/media/a" }, null)).toBe("/api/media/a");
    expect(messageAccessUrl({ audioAccessUrl: null }, null)).toBeNull();
    expect(messageAccessUrl({} as never, { audioAccessUrl: undefined } as never)).toBeNull();
  });
});

describe("gratitude create sends a local calendar day", () => {
  it("captures YYYY-MM-DD in local time, never an ISO timestamp", () => {
    const late = new Date(2030, 11, 31, 23, 45);
    const body = buildGratitudeCreateBody({ item1: "a" }, late);
    expect(body).toEqual({ item1: "a", date: "2030-12-31" });
    expect(body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("community event times are sent as ISO instants", () => {
  const base = { title: "Cookout", startDate: "2030-07-04", endDate: "", startTime: "18:30", endTime: "21:00" };
  it("builds ISO from local date + time, end falls back to startDate", () => {
    const body = buildCommunityEventBody(base);
    expect(body.startTime).toBe(new Date(2030, 6, 4, 18, 30).toISOString());
    expect(body.endTime).toBe(new Date(2030, 6, 4, 21, 0).toISOString());
    expect(body.endDate).toBeUndefined();
    for (const v of [body.startTime!, body.endTime!]) {
      expect(Number.isFinite(Date.parse(v))).toBe(true);
      expect(v).not.toMatch(/^\d{2}:\d{2}$/);
    }
  });
  it("uses endDate for endTime when given", () => {
    const body = buildCommunityEventBody({ ...base, endDate: "2030-07-05", endTime: "01:15" });
    expect(body.endTime).toBe(new Date(2030, 6, 5, 1, 15).toISOString());
  });
  it("omits empty or invalid times", () => {
    const body = buildCommunityEventBody({ ...base, startTime: "", endTime: "" });
    expect(body.startTime).toBeUndefined();
    expect(body.endTime).toBeUndefined();
    expect(communityTimeToISO("2030-02-30", "10:00")).toBeUndefined();
  });
  it("displays legacy HH:mm and ISO as local time", () => {
    expect(formatCommunityTime("18:30")).toBe("18:30");
    const iso = new Date(2030, 6, 4, 18, 30).toISOString();
    expect(formatCommunityTime(iso)).toBe(new Date(2030, 6, 4, 18, 30).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    expect(formatCommunityTime(null)).toBe("");
  });
});

describe("legacy letter voice playback source", () => {
  const saved = { id: 5, mediaUrl: "/objects/v1", mediaAccessUrl: "/api/media/stream?t=x" };
  it("plays a fresh unsaved recording from its local blob URL", () => {
    expect(letterPlayback("blob:abc", "/objects/v2", saved)).toEqual({ kind: "local", url: "blob:abc" });
  });
  it("plays the persisted recording only through the signed legacy-letter resource", () => {
    expect(letterPlayback(null, "/objects/v1", saved)).toEqual({ kind: "signed", id: 5, accessUrl: "/api/media/stream?t=x" });
    expect(letterPlayback(null, "/objects/v1", { id: 5, mediaUrl: "/objects/v1" })).toEqual({ kind: "signed", id: 5, accessUrl: null });
  });
  it("never falls back to a raw object path", () => {
    expect(letterPlayback(null, "/objects/v2", saved)).toEqual({ kind: "none" });
    expect(letterPlayback(null, "/objects/v1", null)).toEqual({ kind: "none" });
    expect(JSON.stringify(letterPlayback(null, "/objects/v1", saved))).not.toContain("/objects/");
  });
});
