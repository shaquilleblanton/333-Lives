jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn(),
}));
jest.mock("expo-constants", () => ({ __esModule: true, default: {} }));

import {
  LEGACY_BLOCKED_KEY,
  LEGACY_CLAIM_KEY,
  migrateLegacyBlocks,
  migratedMarkerKey,
} from "@/utils/moderation";
import { formatAppVersion } from "@/utils/appVersion";

function memStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: jest.fn(async (k: string) => m.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void m.set(k, v)),
    removeItem: jest.fn(async (k: string) => void m.delete(k)),
  };
}
const err = (status: number) => Object.assign(new Error("x"), { status });

describe("legacy block migration", () => {
  it("migrates for first account, treats 404 as done, then marks and deletes legacy", async () => {
    const s = memStore({ [LEGACY_BLOCKED_KEY]: "[5,6]" });
    const block = jest.fn(async (id: number) => { if (id === 6) throw err(404); });
    expect(await migrateLegacyBlocks(1, block, s as any)).toBe("migrated");
    expect(block).toHaveBeenCalledTimes(2);
    expect(s.m.has(LEGACY_BLOCKED_KEY)).toBe(false);
    expect(s.m.get(migratedMarkerKey(1))).toBe("1");
    expect(await migrateLegacyBlocks(1, block, s as any)).toBe("already-done");
  });

  it("keeps only failed ids and the claim on partial failure, then retries", async () => {
    const s = memStore({ [LEGACY_BLOCKED_KEY]: "[5,6]" });
    const block = jest.fn(async (id: number) => { if (id === 6) throw err(500); });
    expect(await migrateLegacyBlocks(1, block, s as any)).toBe("partial");
    expect(s.m.get(LEGACY_BLOCKED_KEY)).toBe("[6]");
    expect(s.m.get(LEGACY_CLAIM_KEY)).toBe("1");
    expect(s.m.has(migratedMarkerKey(1))).toBe(false);
    const ok = jest.fn(async () => undefined);
    expect(await migrateLegacyBlocks(1, ok, s as any)).toBe("migrated");
    expect(ok).toHaveBeenCalledWith(6);
  });

  it("never transfers another account's legacy cache", async () => {
    const s = memStore({ [LEGACY_BLOCKED_KEY]: "[6]", [LEGACY_CLAIM_KEY]: "1" });
    const block = jest.fn();
    expect(await migrateLegacyBlocks(2, block, s as any)).toBe("claimed-by-other");
    expect(block).not.toHaveBeenCalled();
    expect(s.m.get(LEGACY_BLOCKED_KEY)).toBe("[6]");
  });
});

describe("app version label", () => {
  const cfg = { version: "1.4.0", ios: { buildNumber: "40" }, android: { versionCode: 12 } };
  it("prefers native build version", () => {
    expect(formatAppVersion(cfg, "41", "ios")).toBe("1.4.0 (41)");
    expect(formatAppVersion(cfg, "41", "ios", "1.3.0")).toBe("1.3.0 (41)");
  });
  it("falls back to platform config build", () => {
    expect(formatAppVersion(cfg, null, "ios")).toBe("1.4.0 (40)");
    expect(formatAppVersion(cfg, null, "android")).toBe("1.4.0 (12)");
    expect(formatAppVersion(cfg, null, "web")).toBe("1.4.0");
    expect(formatAppVersion(null, null, "ios")).toBeNull();
  });
});
