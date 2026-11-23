import { afterEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { localDay, parseLocalDay, localDateTime, parseLocalDateTime, shiftLocalDay } from "@workspace/api-client-react";
import { customFetch, setAuthTokenGetter, setBaseUrl } from "../../../../lib/api-client-react/src/custom-fetch";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); setAuthTokenGetter(null); setBaseUrl(null); });
describe("one local calendar implementation", () => {
  it("validates full calendar dates and local times without UTC parsing", () => {
    expect(parseLocalDay("2026-02-29")).toBeNull();
    expect(parseLocalDay("2028-02-29")).not.toBeNull();
    expect(parseLocalDay("2026-13-01")).toBeNull();
    expect(parseLocalDay("2026-1-01")).toBeNull();
    expect(parseLocalDateTime("2026-11-22T24:00")).toBeNull();
    expect(localDay(parseLocalDay("2026-11-22")!)).toBe("2026-11-22");
    expect(localDateTime(parseLocalDateTime("2026-11-22T09:30")!)).toBe("2026-11-22T09:30");
    expect(shiftLocalDay("2026-12-31", 1)).toBe("2027-01-01");
  });
  it.each([
    ["America/Los_Angeles", "2026-11-23T02:00:00Z", "2026-11-22"],
    ["Pacific/Kiritimati", "2026-11-22T12:00:00Z", "2026-11-23"],
    ["Asia/Kolkata", "2026-11-22T20:00:00Z", "2026-11-23"],
  ])("uses the device calendar in %s", (timezone, instant, expected) => {
    const value = execFileSync(process.execPath, ["--input-type=module", "-e",
      `import {localDay} from './lib/api-client-react/src/local-calendar.ts'; console.log(localDay(new Date('${instant}')));`],
    { cwd: path.resolve(import.meta.dirname, "../../../.."), env: { ...process.env, TZ: timezone }, encoding: "utf8" });
    expect(value.trim()).toBe(expected);
  });
  it("steps across both daylight-saving transitions by calendar date", () => {
    const value = execFileSync(process.execPath, ["--input-type=module", "-e", `
      import {shiftLocalDay,parseLocalDay} from './lib/api-client-react/src/local-calendar.ts';
      console.log(JSON.stringify(['2026-11-01','2027-03-14'].map(d=>{const next=shiftLocalDay(d,1);return [next,(parseLocalDay(next)-parseLocalDay(d))/3600000]})));
    `], { cwd: path.resolve(import.meta.dirname, "../../../.."), env: { ...process.env, TZ: "America/New_York" }, encoding: "utf8" });
    expect(JSON.parse(value)).toEqual([["2026-11-02", 25], ["2027-03-15", 23]]);
  });
});
describe("request-time timezone header", () => {
  it("picks up travel between requests and preserves an explicit header", async () => {
    let zone = "America/New_York";
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({ resolvedOptions: () => ({ timeZone: zone }) }) as Intl.DateTimeFormat);
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("{}", { headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetcher);
    await customFetch("/api/example");
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("x-timezone")).toBe("America/New_York");
    zone = "Pacific/Kiritimati";
    await customFetch("/api/example");
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).get("x-timezone")).toBe("Pacific/Kiritimati");
    await customFetch("/api/example", { headers: { "x-timezone": "Europe/London" } });
    expect(new Headers(fetcher.mock.calls[2][1]?.headers).get("x-timezone")).toBe("Europe/London");
  });
});
