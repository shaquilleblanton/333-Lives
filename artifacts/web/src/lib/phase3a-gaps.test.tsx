import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mint = vi.fn();
const aiSettings = { data: { enabled: false, consentAt: null as string | null }, isLoading: false };
vi.mock("@workspace/api-client-react", () => ({
  createMediaAccess: (...a: unknown[]) => mint(...a),
  useGetAiSettings: () => aiSettings,
  useUpdateAiSettings: () => ({ mutate: vi.fn(), isPending: false }),
  getGetAiSettingsQueryKey: () => ["ai-settings"],
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ setQueryData: vi.fn() }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { createSignedMediaCache, SIGNED_TTL_MS } from "./signed-media-core";
import { clearPendingInvite, inviteErrorMessage, isTerminalInviteError, readPendingInvite, savePendingInvite } from "./invite";
import { buildUploadUrlRequest } from "@workspace/object-storage-web";
import { AI_CONSENT_COPY, AiSettingsCard } from "@/components/ai-consent";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  mint.mockReset();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("signed media cache", () => {
  const ref = { resource: "memo" as const, id: 7 };

  it("uses the signed URL while fresh and re-mints once it is stale", async () => {
    let t = 0;
    const m = vi.fn(async () => "/api/media/stream?token=new");
    const c = createSignedMediaCache(m, () => t);
    expect(await c.fresh("/api/media/stream?token=old", undefined, ref)).toBe("/api/media/stream?token=old");
    expect(m).not.toHaveBeenCalled();
    t = SIGNED_TTL_MS + 1;
    expect(await c.fresh("/api/media/stream?token=old", undefined, ref)).toBe("/api/media/stream?token=new");
    expect(m).toHaveBeenCalledWith(ref);
  });

  it("never falls back from an expired signed URL to the raw object path", async () => {
    const c = createSignedMediaCache(async () => { throw new Error("403"); }, () => 0);
    expect(await c.fresh("/api/media/stream?token=old", "/api/storage/objects/raw", ref, true)).toBeUndefined();
    expect(c.peek("/api/media/stream?token=old", "/api/storage/objects/raw", ref)).toBe("/api/media/stream?token=old");
  });

  it("uses the legacy path only when no signed URL exists", async () => {
    const c = createSignedMediaCache(async () => "x", () => 0);
    expect(c.peek(null, "/api/storage/objects/a", ref)).toBe("/api/storage/objects/a");
  });

  it("passes resource, id and index to createMediaAccess and dedupes concurrent mints", async () => {
    const m = vi.fn(async () => "/fresh");
    const c = createSignedMediaCache(m, () => 0);
    const r = { resource: "life-event" as const, id: 3, index: 2 };
    await Promise.all([c.remint(r), c.remint(r)]);
    expect(m).toHaveBeenCalledTimes(1);
    expect(m).toHaveBeenCalledWith(r);
  });
});

describe("invite handoff", () => {
  it("keeps the token through auth and clears it", () => {
    savePendingInvite("tok_abcdefghijklmnopqrstuvwxyz");
    expect(readPendingInvite()).toBe("tok_abcdefghijklmnopqrstuvwxyz");
    clearPendingInvite();
    expect(readPendingInvite()).toBeNull();
  });
  it("maps server codes 410/400/403", () => {
    expect(inviteErrorMessage(410)).toMatch(/expired, was revoked, or was already used/);
    expect(inviteErrorMessage(400)).toMatch(/your own link/);
    expect(inviteErrorMessage(403)).toMatch(/isn't available/);
    expect(isTerminalInviteError(500)).toBe(false);
    expect([410, 400, 403].every(isTerminalInviteError)).toBe(true);
  });
});

describe("upload feature", () => {
  it("sends feature and real type/size, and stays legacy-compatible without it", () => {
    expect(buildUploadUrlRequest({ name: "a.jpg", size: 1234, type: "image/jpeg" }, { feature: "avatar" }))
      .toEqual({ name: "a.jpg", size: 1234, contentType: "image/jpeg", feature: "avatar" });
    expect(buildUploadUrlRequest({ name: "l.m4a", size: 9, type: "" }, { purpose: "legacy-letter" }))
      .toEqual({ name: "l.m4a", size: 9, contentType: "application/octet-stream", purpose: "legacy-letter" });
  });
});

describe("AI consent card", () => {
  it("shows the switch off and does not consent silently", () => {
    aiSettings.data = { enabled: false, consentAt: null };
    const html = renderToStaticMarkup(<AiSettingsCard />);
    expect(html).toContain("Off until you agree");
    expect(html).toContain('data-state="unchecked"');
  });
  it("uses the exact consent copy", () => {
    expect(AI_CONSENT_COPY).toBe("Coach uses Claude by Anthropic. It sees your name, streak, habits and goals, never your Vault, letters or recordings.");
  });
});

describe("signed media epoch", () => {
  it("clear while a mint is pending: old promise yields undefined and only the new URL is cached", async () => {
    const resolvers: Array<(u: string) => void> = [];
    const mint = vi.fn((() => new Promise<string>((r) => { resolvers.push(r); })) as any);
    const c = createSignedMediaCache(mint as any, () => 0);
    const ref = { resource: "memo" as const, id: 9 };
    const oldP = c.fresh(null, undefined, ref, true);
    c.clear();
    const newP = c.fresh(null, undefined, ref, true);
    expect(mint).toHaveBeenCalledTimes(2);
    resolvers[1]("/api/media/stream?token=NEW");
    resolvers[0]("/api/media/stream?token=OLD");
    expect(await oldP).toBeUndefined();
    expect(await newP).toBe("/api/media/stream?token=NEW");
    // Old flight's finally must not remove anything belonging to the new epoch; cache holds only NEW.
    expect(c.peek(null, undefined, ref)).toBe("/api/media/stream?token=NEW");
  });

  it("an old flight settling after clear does not delete the new user's in-flight request", async () => {
    const resolvers: Array<(u: string) => void> = [];
    const mint = vi.fn((() => new Promise<string>((r) => { resolvers.push(r); })) as any);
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
    expect(await newP).toBe("/new");
  });
});
