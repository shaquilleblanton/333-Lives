import { describe, expect, it, vi } from "vitest";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { verifyToken } from "@clerk/express";
import { sanitizeInput, inputPolicies, isRealDate } from "../middlewares/inputPolicy";
import { allowOrigin, clerkSecurityOptions, isAuthorizedParty, webOrigins } from "../middlewares/security";
import { isAllowedMediaType, mediaHeaders } from "../lib/mediaTypes";
import { updateLifeEventSchema } from "@workspace/db/schema";

describe("explicit backward-compatible write boundaries", () => {
  const forbidden = {
    userId: "even-invalid-legacy-value", id: 999, clerkId: [], email: {},
    isOwner: true, passcodeHash: "secret", isUnlocked: true, createdAt: "bad",
    updatedAt: "bad", sessionId: 9, personId: 9, memberId: 9, collectionId: 9,
    habitId: 9, conversationId: 9,
  };
  it.each(inputPolicies.filter(p => !p.path.endsWith("/circle-link") && p.path !== "/memory-collections"))(
    "strips ownership/parent fields for $method $path",
    ({ method, path }) => {
      const result = sanitizeInput(method, path.replace(/:[^/]+/g, "1"), forbidden) as Record<string, unknown>;
      for (const key of Object.keys(forbidden)) {
        if (key === "id" && path === "/media/access") continue; // Resource identifier, not a mutable row ID.
        if (key === "email" && path.startsWith("/vault-contacts")) continue; // Contact email is user-editable, unlike profile email.
        expect(result).not.toHaveProperty(key);
      }
    },
  );
  it("drops parent changes on collection edit but allows the checked parent on create", () => {
    expect(sanitizeInput("PATCH", "/memory-collections/1", { personId: 2, name: "Album" })).toEqual({ name: "Album" });
    expect(sanitizeInput("POST", "/memory-collections", { personId: 2, name: "Album", userId: 999 })).toEqual({ personId: 2, name: "Album" });
  });
  it("strips fields controlled by dedicated actions and keeps valid screen edits", () => {
    expect(sanitizeInput("PUT", "/intentions/1", { text: "New", date: "not-a-date", userId: 5 })).toEqual({ text: "New" });
    expect(sanitizeInput("POST", "/feedback", { title: "Bug", status: "done", adminNote: "fake" })).toEqual({ title: "Bug" });
    expect(sanitizeInput("PUT", "/people/1", { name: "Name", linkedUserId: 2, isCircle: true })).toEqual({ name: "Name" });
    expect(sanitizeInput("POST", "/legacy-letters", { title: "Letter", status: "delivered", isSealed: true })).toEqual({ title: "Letter" });
    expect(sanitizeInput("POST", "/vault", { name: "Vault", fileUrl: "/stolen", mimeType: "text/html", sizeBytes: 1 })).toEqual({ name: "Vault" });
    expect(sanitizeInput("PUT", "/workouts/1/blocks/reorder", { blockIds: [3, 1] })).toEqual({ blockIds: [3, 1] });
  });
  it("covers every write route including actions (and explicitly exempts raw uploads)", () => {
    const files = readdirSync(new URL("../routes/", import.meta.url)).filter(f => f.endsWith(".ts"));
    for (const file of files) {
      const source = readFileSync(new URL(`../routes/${file}`, import.meta.url), "utf8");
      for (const match of source.matchAll(/router\.(post|put|patch)\(\s*"([^"]+)"/g)) {
        const [, verb, route] = match;
        if (route.endsWith("/upload")) continue;
        const normalize = (s: string) => s.replace(/:[^/]+/g, ":param");
        expect(inputPolicies.some(p => p.method === verb.toUpperCase() && normalize(p.path) === normalize(route)), `${verb} ${route}`).toBe(true);
      }
    }
  });
  it("preserves omitted life-event media and accepts explicit removal", () => {
    expect(updateLifeEventSchema.parse({ title: "Changed" })).not.toHaveProperty("mediaUrls");
    expect(updateLifeEventSchema.parse({ mediaUrls: [] })).toEqual({ mediaUrls: [] });
  });
  it.each(["2026-02-29", "2024-02-30", "2026-13-01", "2026-1-01", "not-a-date"])("rejects impossible date %s", date => {
    expect(isRealDate(date)).toBe(false);
    expect(() => sanitizeInput("POST", "/journal", { date })).toThrow();
  });
  it("supports leap dates and year-unknown reminders but rejects malformed reminders", () => {
    expect(isRealDate("2024-02-29")).toBe(true);
    expect(sanitizeInput("PUT", "/people/1", { customReminders: [{ date: "02-29", label: "Day" }] })).toBeTruthy();
    expect(() => sanitizeInput("PUT", "/people/1", { customReminders: [{ date: "02-30", label: "Day" }] })).toThrow();
  });
  it("bounds long text, AI chat and titles before any SQL", () => {
    expect(() => sanitizeInput("POST", "/messages", { content: "x".repeat(20001) })).toThrow();
    expect(() => sanitizeInput("POST", "/anthropic/conversations/1/messages", { content: "x".repeat(4001) })).toThrow();
    expect(() => sanitizeInput("PUT", "/tasks/1", { title: "x".repeat(201) })).toThrow();
  });
});

describe("CORS and verified Clerk authorized parties", () => {
  it("allows configured web hosts and no Origin but rejects unknown origins", () => {
    for (const origin of [undefined, "https://333lives.app", "https://www.333lives.app"]) {
      const cb = vi.fn(); allowOrigin(origin, cb); expect(cb).toHaveBeenCalledWith(null, true);
    }
    const cb = vi.fn(); allowOrigin("https://evil.invalid", cb);
    expect(cb.mock.calls[0][0]).toMatchObject({ status: 403 });
    expect(webOrigins({ REPLIT_DOMAINS: "one.replit.dev,two.replit.dev" })).toContain("https://two.replit.dev");
    expect(isAuthorizedParty("https://evil.invalid")).toBe(false);
  });
  it("cryptographically verifies a native JWT with no azp without weakening web azp verification", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const jwtKey = publicKey.export({ type: "spki", format: "pem" }).toString();
    const now = Math.floor(Date.now() / 1000);
    const token = (azp?: string) => {
      const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "security-test" })).toString("base64url");
      const p = Buffer.from(JSON.stringify({ sub: "user_native_test", sid: "sess_native_test", iss: "https://test.clerk.accounts.dev", iat: now, nbf: now - 5, exp: now + 60, ...(azp ? { azp } : {}) })).toString("base64url");
      return `${h}.${p}.${sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url")}`;
    };
    const native = clerkSecurityOptions({ headers: {} });
    const claims = await verifyToken(token(), { jwtKey, authorizedParties: native.authorizedParties });
    expect(claims.sub).toBe("user_native_test");
    expect(isAuthorizedParty(claims.azp)).toBe(true);
    const web = clerkSecurityOptions({ headers: { origin: "https://333lives.app" } });
    await expect(verifyToken(token("https://evil.invalid"), { jwtKey, authorizedParties: web.authorizedParties })).rejects.toThrow();
    const signedForeign = await verifyToken(token("https://evil.invalid"), { jwtKey });
    expect(isAuthorizedParty(signedForeign.azp)).toBe(false); // no-Origin cannot bypass the verified-claims guard
    await expect(verifyToken(`${token().slice(0, -10)}tampered`, { jwtKey })).rejects.toThrow();
  });
});

describe("media serving restrictions", () => {
  it("allows explicit media types only and forces unsafe files to download", () => {
    expect(isAllowedMediaType("image/svg+xml")).toBe(false);
    expect(isAllowedMediaType("text/html")).toBe(false);
    expect(isAllowedMediaType("image/heic", "image")).toBe(true);
    expect(isAllowedMediaType("audio/mp4", "audio")).toBe(true);
    expect(isAllowedMediaType("audio/webm;codecs=opus", "audio")).toBe(true);
    expect(isAllowedMediaType("audio/ogg", "audio")).toBe(true);
    expect(isAllowedMediaType("video/mp4", "image")).toBe(false);
    expect(mediaHeaders("text/html")).toEqual({ "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment" });
    expect(mediaHeaders("image/jpeg")).not.toHaveProperty("Content-Disposition");
  });
});
