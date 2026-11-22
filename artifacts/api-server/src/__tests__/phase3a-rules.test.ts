import { afterEach, describe, expect, it, vi } from "vitest";
import { createCipheriv, scryptSync } from "node:crypto";
import { Readable } from "node:stream";
import { readFileSync } from "node:fs";
import type { Request, Response } from "express";
import * as Sentry from "@sentry/node";
import { logger } from "../lib/logger";
import { HttpError } from "../lib/params";
import { globalErrorHandler } from "../middlewares/errorHandler";
import { maintenanceOptions, planIntegrityCleanup } from "@workspace/db";
import { encryptBuffer, decryptBuffer, encryptVaultText, decryptVaultText, vaultDecryptStream, isVaultV2 } from "../lib/vaultCrypto";
import { mediaAccess, readMediaToken } from "../lib/media-access";
import { uploadDeclaration, vaultSizeLimit, MB } from "../lib/upload-limits";
import { sanitizeInput } from "../middlewares/inputPolicy";
import { messageDateReached } from "../lib/date";
import { AI_SYSTEM_PROMPT, AI_DAILY_LIMITS } from "../lib/ai-policy";
import { mediaRange, selectPlaintextRange } from "../lib/media-range";
vi.mock("@sentry/node", () => ({ captureException: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
it("does not retain media bearer query tokens in error logs or Sentry request context", () => {
  const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
  const error = vi.spyOn(logger, "error").mockImplementation(() => {});
  const capture = vi.mocked(Sentry.captureException).mockClear().mockReturnValue("test-event");
  try {
    const req = { method: "GET", url: "/api/media/stream?token=PRIVATE" } as Request;
    const res = { headersSent: false, status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    globalErrorHandler(new HttpError(403, "Not available"), req, res, vi.fn());
    expect(warn.mock.calls[0]?.[0]).toMatchObject({ url: "/api/media/stream" });
    globalErrorHandler(new Error("storage unavailable"), req, res, vi.fn());
    expect(error.mock.calls[0]?.[0]).toMatchObject({ url: "/api/media/stream" });
    let processor: (event: any) => any = () => undefined;
    const context = capture.mock.calls[0]?.[1] as (scope: any) => any;
    context({ addEventProcessor: (fn: typeof processor) => { processor = fn; } });
    const event = processor({ request: { url: "https://example.test/api/media/stream?token=PRIVATE", query_string: "token=PRIVATE" } });
    expect(JSON.stringify(event)).not.toContain("PRIVATE");
  } finally { warn.mockRestore(); error.mockRestore(); capture.mockReset(); }
});
describe("C1 guarded maintenance", () => {
  const url = "postgres://example:dummy@dev.example/app";
  it("defaults to dry-run and prints only target metadata", () => {
    expect(maintenanceOptions([], url)).toEqual({ host: "dev.example", database: "app", dryRun: true });
    expect(maintenanceOptions(["--dry-run"], url).dryRun).toBe(true);
  });
  it("requires matching host, acknowledgement and unambiguous flags", () => {
    expect(() => maintenanceOptions(["--apply"], url)).toThrow("expect-host");
    expect(() => maintenanceOptions(["--apply", "--expect-host=other"], url)).toThrow();
    expect(() => maintenanceOptions(["--apply", "--expect-host=dev.example"], url)).toThrow("acknowledge");
    expect(() => maintenanceOptions(["--apply", "--dry-run"], url)).toThrow();
    expect(maintenanceOptions(["--apply", "--expect-host=dev.example", "--acknowledge-data-changes"], url).dryRun).toBe(false);
  });
});
describe("C2-C3 cleanup keeps original data and limits merged edits", () => {
  it("reports uncapped lengths while bounding merged values", () => {
    const row = { user_id: 8, date: "2026-11-22", created_at: "2026-11-22", item1: "x".repeat(1900), reflection: "a".repeat(19000) };
    const plan = planIntegrityCleanup({ intentions: [], habit_checkins: [], gratitude_entries: [
      { ...row, id: 1 }, { ...row, id: 2, item1: "y".repeat(1900), reflection: "b".repeat(19000) },
    ] });
    const merge = plan.find(p => p.reason === "merge_target_before_change")!;
    expect(String(merge.patch!.item1)).toHaveLength(2000);
    expect(String(merge.patch!.reflection)).toHaveLength(20000);
    expect(merge.mergedLengths).toMatchObject({ item1: 3802, reflection: 38002 });
    expect(plan.map(p => p.row.reflection)).toContain(row.reflection);
  });
  it("moves different text into a free slot instead of deleting it", () => {
    const base = { user_id: 8, date: "2026-11-22", created_at: "2026-11-22", order: 0 };
    const plan = planIntegrityCleanup({ intentions: [{ ...base, id: 1, text: "Keeper", is_completed: true }, { ...base, id: 2, text: "Different" }], habit_checkins: [], gratitude_entries: [] });
    expect(plan).toMatchObject([{ row: { id: 2 }, reason: "moved_to_free_slot", patch: { order: 1 } }]);
  });
  it("archives identical duplicates even with free slots", () => {
    const base = { user_id: 8, date: "2026-11-22", created_at: "2026-11-22", order: 0, text: "Same" };
    const plan = planIntegrityCleanup({ intentions: [{ ...base, id: 1 }, { ...base, id: 2 }], habit_checkins: [], gratitude_entries: [] });
    expect(plan[0].reason).toBe("duplicate_slot");
  });
});
describe("C5,C7,C9 compatibility", () => {
  it("strips gratitude update dates and presentation-only media fields", () => {
    expect(sanitizeInput("PUT", "/gratitude/1", { date: "2027-01-01", item1: "Hello" })).toEqual({ item1: "Hello" });
    const media = [{ type: "photo", objectPath: "/objects/old", accessUrl: "/api/media/stream?token=old" }];
    expect(sanitizeInput("PUT", "/life-events/1", { mediaUrls: media }, { mediaUrls: [{ type: "photo", objectPath: "/objects/old" }] })).toEqual({});
  });
  it("has no uppercase literal paths in OpenAPI or the generated client", () => {
    const spec = readFileSync(new URL("../../../../lib/api-spec/openapi.yaml", import.meta.url), "utf8");
    const paths = [...spec.matchAll(/^  (\/[^:\n]+):$/gm)].map(m => m[1].replace(/\{[^}]+\}/g, ""));
    expect(paths.filter(p => /[A-Z]/.test(p))).toEqual([]);
    const client = readFileSync(new URL("../../../../lib/api-client-react/src/generated/api.ts", import.meta.url), "utf8");
    const generated = [...client.matchAll(/return `([^`]+)`/g)].map(m => m[1].replace(/\$\{[^}]+\}/g, "").split("?")[0]);
    expect(generated.filter(p => p.startsWith("/") && /[A-Z]/.test(p))).toEqual([]);
  });
  it("accepts civil dates and does not unlock early at UTC+14", () => {
    expect(sanitizeInput("POST", "/messages", { unlockDate: "2026-11-23" })).toEqual({ unlockDate: "2026-11-23" });
    expect(() => sanitizeInput("POST", "/messages", { unlockDate: "2026-02-30" })).toThrow();
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-22T09:59:59Z"));
    const req = { header: () => "Pacific/Kiritimati" } as unknown as Request;
    expect(messageDateReached(new Date("2026-11-23"), req)).toBe(false);
    vi.setSystemTime(new Date("2026-11-22T10:00:00Z"));
    expect(messageDateReached(new Date("2026-11-23"), req)).toBe(true);
  });
});
describe("D2 short-lived media capabilities", () => {
  it("supports native player byte ranges, suffixes and bounded plaintext streaming", async () => {
    expect(mediaRange("bytes=2-4", 10)).toMatchObject({ start: 2, end: 4, length: 3 });
    expect(mediaRange("bytes=-3", 10)).toMatchObject({ start: 7, end: 9 });
    expect(mediaRange("bytes=3-", 10)).toMatchObject({ start: 3, end: 9 });
    expect(() => mediaRange("bytes=99-100", 10)).toThrow();
    expect(() => mediaRange("bytes=1-2,4-5", 10)).toThrow();
    const chunks: Buffer[] = [];
    for await (const chunk of Readable.from([Buffer.from("abc"), Buffer.from("def"), Buffer.from("ghi")]).pipe(selectPlaintextRange(2, 5))) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString()).toBe("cdef");
  });
  it("rejects tampering and expiration and binds the viewer and resource", () => {
    vi.stubEnv("SESSION_SECRET", "unit-test-only-media");
    const now = Date.now();
    const url = mediaAccess({ resource: "memo", id: 9 }, 5, now).url;
    const token = new URL(url, "https://example.invalid").searchParams.get("token")!;
    expect(readMediaToken(token, now)).toMatchObject({ resource: "memo", id: 9, viewer: 5 });
    expect(() => readMediaToken(`${token}x`, now)).toThrow();
    expect(() => readMediaToken(token, now + 3600000)).toThrow("expired");
  });
});
describe("D3 safety and daily budgets", () => {
  it("sets bounded quotas and every required safety instruction", () => {
    expect(AI_DAILY_LIMITS).toEqual({ affirmation: 1, coach: 3, chat: 30 });
    for (const phrase of ["988", "not a human", "medical", "legal", "financial", "grief", "Never invent"]) expect(AI_SYSTEM_PROMPT).toContain(phrase);
  });
});
describe("D4 versioned encryption", () => {
  it("encrypts text and files with authenticated v2 envelopes", async () => {
    vi.stubEnv("VAULT_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
    const text = encryptVaultText("Private text")!;
    expect(text).not.toContain("Private text"); expect(decryptVaultText(text)).toBe("Private text");
    const data = encryptBuffer(Buffer.from("recording"));
    expect(isVaultV2(data)).toBe(true); expect(decryptBuffer(data).toString()).toBe("recording");
    const chunks: Buffer[] = [];
    for await (const chunk of Readable.from([data.subarray(0, 3), data.subarray(3, 15), data.subarray(15)]).pipe(vaultDecryptStream())) chunks.push(Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString()).toBe("recording");
    data[data.length - 1] ^= 1;
    expect(() => decryptBuffer(data)).toThrow();
  });
  it("keeps v1 files readable without the new key and refuses new writes", () => {
    vi.stubEnv("SESSION_SECRET", "test-only-legacy-key"); vi.stubEnv("VAULT_ENCRYPTION_KEY", "");
    const iv = Buffer.alloc(12, 2), key = scryptSync("test-only-legacy-key", "333lives-vault-encryption-v1", 32);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update("old recording"), cipher.final()]);
    expect(decryptBuffer(Buffer.concat([iv, cipher.getAuthTag(), encrypted])).toString()).toBe("old recording");
    expect(() => encryptBuffer(Buffer.from("new"))).toThrow("not configured");
    expect(decryptVaultText("Unmigrated original")).toBe("Unmigrated original");
  });
});
describe("D5 upload declarations", () => {
  it.each([["image/png", 25], ["audio/mp4", 50], ["video/mp4", 200], ["application/pdf", 25]] as const)("limits %s to %d MB", (type, cap) => {
    expect(uploadDeclaration(cap * MB, type).maxSize).toBe(cap * MB);
    expect(() => uploadDeclaration(cap * MB + 1, type)).toThrow("too large");
  });
  it("refuses unsupported and feature-mismatched types", () => {
    expect(() => uploadDeclaration(50, "text/html")).toThrow();
    expect(() => uploadDeclaration(50, "video/mp4", "avatar")).toThrow();
    expect(uploadDeclaration(50, "video/mp4", undefined, "legacy-letter").feature).toBe("legacy-letter");
    expect(vaultSizeLimit("application/rtf")).toBe(25 * MB);
    expect(vaultSizeLimit("image/heic")).toBe(25 * MB);
    expect(vaultSizeLimit("audio/mp4")).toBe(50 * MB);
    expect(vaultSizeLimit("video/mp4")).toBe(200 * MB);
  });
});
