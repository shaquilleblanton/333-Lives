import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import { isTimelineDate, sanitizeInput } from "../middlewares/inputPolicy";
import { intentionStreaks } from "../lib/intention-streaks";
import { daysUntilAnnual } from "../lib/annual-reminders";
import { messageDateReached, getLocalYearRange } from "../lib/date";
import { isAllowedMediaType, mediaHeaders } from "../lib/mediaTypes";
import { planIntegrityCleanup } from "@workspace/db";

afterEach(() => vi.useRealTimers());
const req = (zone: string) => ({ header: () => zone }) as unknown as Request;
const days = (...dates: string[]) => dates.flatMap(date => [0, 1, 2].map(order => ({ date, order, isCompleted: true })));
describe("A1 timeline civil dates", () => {
  it.each(["2005", "2005-06", "2004-02-29", "0001", "2026-11-22"])("accepts %s", value => expect(isTimelineDate(value)).toBe(true));
  it.each(["0000", "2005-13", "2005-00", "2005-02-29", "2005-06-31", "2005-6", "no"])("rejects %s", value => expect(isTimelineDate(value)).toBe(false));
});
describe("A2-A4 legacy-compatible route limits", () => {
  it("matches family and feedback schemas instead of generic note caps", () => {
    expect(() => sanitizeInput("POST", "/family-members", { name: "A", notes: "x".repeat(5000), birthplace: "x".repeat(300), affiliation: "x".repeat(500) })).not.toThrow();
    expect(() => sanitizeInput("POST", "/family-members", { name: "A", notes: "x".repeat(5001) })).toThrow();
    expect(() => sanitizeInput("POST", "/feedback", { details: "x".repeat(5000) })).not.toThrow();
  });
  it("accepts identical over-limit values without rewriting them", () => {
    const previous = { name: "Old", notes: "x".repeat(9000), photoUrl: "https://old.invalid/image.svg" };
    expect(sanitizeInput("PUT", "/family-members/1", { ...previous, name: "New" }, previous)).toEqual({ name: "New" });
    expect(() => sanitizeInput("PUT", "/family-members/1", { notes: "y".repeat(9000) }, previous)).toThrow();
  });
  it("limits documents to intended types and forces downloads", () => {
    for (const type of ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "image/tiff", "image/bmp", "image/jpeg"]) expect(isAllowedMediaType(type, "document")).toBe(true);
    expect(isAllowedMediaType("text/html", "document")).toBe(false);
    expect(isAllowedMediaType("image/svg+xml", "document")).toBe(false);
    expect(mediaHeaders("application/pdf")["Content-Disposition"]).toBe("attachment");
  });
  it("validates community timestamps and impossible custom reminders", () => {
    expect(() => sanitizeInput("POST", "/community", { startTime: "2026-02-30T12:00:00Z" })).toThrow();
    expect(() => sanitizeInput("POST", "/community", { startTime: "2026-02-28T25:00:00Z" })).toThrow();
    expect(() => sanitizeInput("POST", "/people", { customReminders: [{ date: "02-30", label: "Bad" }] })).toThrow();
  });
});
describe("B2 one shared 333 streak rule", () => {
  it("does not count a missed day or an unfinished today", () => {
    const rows = [...days("2026-11-19", "2026-11-21"), ...days("2026-11-22").map((r, i) => ({ ...r, isCompleted: i !== 2 }))];
    expect(intentionStreaks(rows, "2026-11-22")).toMatchObject({ currentStreak: 1, longestStreak: 1 });
  });
  it.each([
    ["2026-10-31", "2026-11-01", "2026-11-02"],
    ["2027-03-07", "2027-03-08", "2027-03-09"],
    ["2027-03-13", "2027-03-14", "2027-03-15"],
    ["2026-12-31", "2027-01-01", "2027-01-02"],
  ])("uses calendar days across DST/year boundary %s", (a, b, c) => {
    expect(intentionStreaks(days(a, b, c), c)).toMatchObject({ currentStreak: 3, longestStreak: 3 });
  });
  it("requires exactly three distinct valid slots, not duplicate or deleted rows", () => {
    const complete = days("2026-11-22");
    expect(intentionStreaks([...complete, complete[0]], "2026-11-22").currentStreak).toBe(0);
    expect(intentionStreaks(complete.slice(1), "2026-11-22").currentStreak).toBe(0);
    expect(intentionStreaks([complete[0], complete[0], complete[2]], "2026-11-22").currentStreak).toBe(0);
  });
});
describe("B9-B11 local calendar boundaries and reminders", () => {
  it("unlocks at local midnight, ignoring the historical clock time", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-22T07:59:59Z"));
    const date = new Date("2026-11-22T23:00:00Z");
    expect(messageDateReached(date, req("America/Los_Angeles"))).toBe(false);
    expect(messageDateReached(date, req("Pacific/Kiritimati"))).toBe(true);
    vi.setSystemTime(new Date("2026-11-22T08:00:00Z"));
    expect(messageDateReached(date, req("America/Los_Angeles"))).toBe(true);
  });
  it("bounds a review year using the user's zone", () => {
    const range = getLocalYearRange(req("America/Los_Angeles"), 2026);
    expect(range.start.toISOString()).toBe("2026-01-01T08:00:00.000Z");
    expect(range.end.toISOString()).toBe("2027-01-01T07:59:59.999Z");
  });
  it("uses February 28 in non-leap years and skips corrupt values", () => {
    expect(daysUntilAnnual("2000-02-29", "2027-02-27")).toBe(1);
    expect(daysUntilAnnual("02-29", "2028-02-28")).toBe(1);
    for (const bad of [null, {}, 4, "02-30", "13-01", "not-a-date"]) expect(daysUntilAnnual(bad, "2027-02-28")).toBe(Infinity);
  });
});
describe("B1/B3/B4 deterministic cleanup planning", () => {
  it("prefers completed then earliest, fills free slots, archives overflow and merges gratitude", () => {
    const base = { user_id: 1, date: "2026-11-22", created_at: "2026-11-22T00:00:00Z", is_completed: false };
    const data = {
      intentions: [{ ...base, id: 1, order: 0 }, { ...base, id: 2, order: 0, is_completed: true }, { ...base, id: 3, order: 9 }, { ...base, id: 4, order: 8 }, { ...base, id: 5, order: 7 }],
      habit_checkins: [{ id: 1, habit_id: 1, date: base.date, created_at: base.created_at }, { id: 2, habit_id: 1, date: base.date, created_at: base.created_at }],
      gratitude_entries: [{ ...base, id: 1, item1: "Older", updated_at: "2026-11-21" }, { ...base, id: 2, item1: "Newer", updated_at: "2026-11-22" }],
    };
    const plan = planIntegrityCleanup(data);
    expect(plan.find(c => c.reason === "duplicate_slot")?.row.id).toBe(1);
    expect(plan.filter(c => c.reason === "moved_to_free_slot").map(c => c.patch?.order)).toEqual([1, 2]);
    expect(plan.find(c => c.reason === "no_free_slot")?.row.id).toBe(5);
    expect(plan.find(c => c.reason === "merge_target_before_change")?.patch?.item1).toBe("Newer\n\nOlder");
    expect(plan.filter(c => c.table === "habit_checkins")).toHaveLength(1);
  });
});
