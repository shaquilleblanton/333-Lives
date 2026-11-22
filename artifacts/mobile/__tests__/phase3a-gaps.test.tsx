jest.mock("@react-native-async-storage/async-storage", () => ({
  clear: jest.fn(() => Promise.resolve()),
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock("expo-secure-store", () => ({ deleteItemAsync: jest.fn(() => Promise.resolve()) }));
const mockDirs: Record<string, string[]> = {};
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///app/cache/",
  documentDirectory: "file:///app/docs/",
  readDirectoryAsync: jest.fn((d: string) => Promise.resolve(mockDirs[d] ?? [])),
  deleteAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock("@workspace/api-client-react", () => ({ getBaseUrl: () => "https://api.example.app", createMediaAccess: jest.fn() }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FS from "expo-file-system/legacy";
import { clearAllLocalAppData } from "@/utils/accountCleanup";
import { inviteErrorMessage, isTerminalInviteError, postAuthHref, savePendingInvite, takePendingInvite } from "@/utils/inviteToken";
import { createSignedMediaCache, SIGNED_TTL_MS } from "@/utils/signedMedia";

const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

describe("account deletion local cleanup", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDirs["file:///app/cache/"] = ["Invoice March (final).pdf", "random.bin", "ExpoAudio"];
    mockDirs["file:///app/docs/"] = ["my-letter.docx", "nested"];
  });

  it("removes every entry in cache and document dirs, keeping the roots", async () => {
    const qc = { clear: jest.fn() };
    const res = await clearAllLocalAppData(qc as any);
    const deleted = (FS.deleteAsync as jest.Mock).mock.calls.map((c) => c[0]);
    expect(deleted).toEqual(expect.arrayContaining([
      "file:///app/cache/Invoice March (final).pdf", "file:///app/cache/random.bin", "file:///app/cache/ExpoAudio",
      "file:///app/docs/my-letter.docx", "file:///app/docs/nested",
    ]));
    expect(deleted).not.toContain("file:///app/cache/");
    expect(deleted).not.toContain("file:///app/docs/");
    expect(qc.clear).toHaveBeenCalled();
    expect(AsyncStorage.clear).toHaveBeenCalled();
    expect(res).toEqual({ ok: true, failed: [], remaining: [] });
  });

  it("reports file-system failures instead of claiming success", async () => {
    (FS.deleteAsync as jest.Mock).mockImplementation((p: string) => p.endsWith("my-letter.docx") ? Promise.reject(new Error("EACCES")) : Promise.resolve());
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const res = await clearAllLocalAppData({ clear: jest.fn() } as any);
    expect(res.ok).toBe(false);
    expect(res.failed).toEqual(["documentDirectory"]);
    expect(res.remaining).toEqual(["file:///app/docs/my-letter.docx"]);
    expect(warn).toHaveBeenCalled();
    (FS.deleteAsync as jest.Mock).mockImplementation(() => Promise.resolve());
  });
});

describe("invite token handoff", () => {
  it("persists across auth and routes to the invite after sign-in", async () => {
    const store: Record<string, string> = {};
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (k: string, v: string) => { store[k] = v; });
    (AsyncStorage.getItem as jest.Mock).mockImplementation(async (k: string) => store[k] ?? null);
    (AsyncStorage.removeItem as jest.Mock).mockImplementation(async (k: string) => { delete store[k]; });
    await savePendingInvite(TOKEN);
    const t = await takePendingInvite();
    expect(postAuthHref(t)).toBe(`/invite/${TOKEN}`);
    expect(await takePendingInvite()).toBeNull();
    expect(postAuthHref(null)).toBe("/(tabs)");
    expect(postAuthHref("garbage")).toBe("/(tabs)");
  });
  it("maps 410/400/403 and treats them as terminal", () => {
    expect(inviteErrorMessage(410)).toMatch(/already used/);
    expect(inviteErrorMessage(400)).toMatch(/your own link/);
    expect(inviteErrorMessage(403)).toMatch(/isn't available/);
    expect([410, 400, 403].every(isTerminalInviteError)).toBe(true);
    expect(isTerminalInviteError(500)).toBe(false);
  });
});

describe("signed media", () => {
  const ref = { resource: "memo" as const, id: 1 };
  it("re-mints stale URLs as absolute and never returns the raw path after expiry", async () => {
    let t = 0;
    const ok = createSignedMediaCache(async () => "/api/media/stream?token=n", () => t);
    expect(await ok.fresh("/api/media/stream?token=o", "https://api.example.app/api/storage/objects/x", ref)).toBe("https://api.example.app/api/media/stream?token=o");
    t = SIGNED_TTL_MS + 1;
    expect(await ok.fresh("/api/media/stream?token=o", undefined, ref)).toBe("https://api.example.app/api/media/stream?token=n");
    const bad = createSignedMediaCache(async () => { throw new Error("x"); }, () => SIGNED_TTL_MS * 2);
    expect(await bad.fresh("/api/media/stream?token=o", "https://api.example.app/api/storage/objects/x", ref, true)).toBeUndefined();
  });
});

describe("signed media epoch", () => {
  it("clear while a mint is pending: old promise yields undefined and only the new URL is cached", async () => {
    const resolvers: Array<(u: string) => void> = [];
    const mint = jest.fn((() => new Promise<string>((r) => { resolvers.push(r); })) as any);
    const c = createSignedMediaCache(mint as any, () => 0);
    const ref = { resource: "memo" as const, id: 9 };
    const oldP = c.fresh(null, undefined, ref, true);
    c.clear();
    const newP = c.fresh(null, undefined, ref, true);
    expect(mint).toHaveBeenCalledTimes(2);
    resolvers[1]("/api/media/stream?token=NEW");
    resolvers[0]("/api/media/stream?token=OLD");
    expect(await oldP).toBeUndefined();
    expect(await newP).toBe("https://api.example.app/api/media/stream?token=NEW");
    // Old flight's finally must not remove anything belonging to the new epoch; cache holds only NEW.
    expect(c.peek(null, undefined, ref)).toBe("https://api.example.app/api/media/stream?token=NEW");
  });

  it("an old flight settling after clear does not delete the new user's in-flight request", async () => {
    const resolvers: Array<(u: string) => void> = [];
    const mint = jest.fn((() => new Promise<string>((r) => { resolvers.push(r); })) as any);
    const c = createSignedMediaCache(mint as any, () => 0);
    const ref = { resource: "avatar" as const, id: 1 };
    const oldP = c.remint(ref);
    c.clear();
    const newP = c.remint(ref);
    resolvers[0]("/old");
    expect(await oldP).toBeUndefined();
    // Still deduped onto the new flight: no third mint.
    const again = c.remint(ref);
    expect(again).toBe(newP);
    expect(mint).toHaveBeenCalledTimes(2);
    resolvers[1]("/new");
    expect(await newP).toBe("https://api.example.app/new");
  });
});
