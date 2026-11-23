import http from "node:http";
import { Readable } from "node:stream";
import { randomUUID, createHash, createHmac, createCipheriv, scryptSync } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ identity: "" as string | null, signal: undefined as AbortSignal | undefined }));
const cloud = vi.hoisted(() => new Map<string, { data: Buffer; type: string; reads: number; deleted: boolean; gate?: () => Promise<void>; metadata?: Record<string, string> }>());
const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock("@google-cloud/storage", () => ({
  Storage: class {
    bucket() { return {
      file(name: string) {
        return {
          name,
          exists: async () => [cloud.has(name) && !cloud.get(name)!.deleted],
          getMetadata: async () => {
            const item = cloud.get(name)!;
            return [{ size: String(item.data.length), contentType: item.type, generation: "1", metadata: item.metadata ?? {} }];
          },
          setMetadata: async ({ metadata }: { metadata: Record<string, string> }) => { cloud.get(name)!.metadata = metadata; },
          delete: async () => { const item = cloud.get(name); if (item?.gate) await item.gate(); if (item) item.deleted = true; },
          createReadStream: (options?: { start?: number; end?: number }) => {
            const item = cloud.get(name)!; item.reads++;
            const bytes = item.data.subarray(options?.start ?? 0, options?.end === undefined ? undefined : options.end + 1);
            return Readable.from((function* () { for (let i = 0; i < bytes.length; i += 32768) yield bytes.subarray(i, i + 32768); })());
          },
        };
      },
      getFilesStream({ prefix }: { prefix: string }) {
        const bucket = this;
        return Readable.from([...cloud.keys()].filter(k => k.startsWith(prefix) && !cloud.get(k)!.deleted).map(k => bucket.file(k)), { objectMode: true });
      },
    }; }
  },
}));
vi.mock("@clerk/express", () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  getAuth: () => ({ userId: state.identity }),
  clerkClient: { users: { getUser: vi.fn(), deleteUser: vi.fn(async () => {}) } },
}));
vi.mock("pino-http", () => ({ default: () => (req: any, _res: unknown, next: () => void) => {
  req.log = { info: vi.fn(), error: vi.fn(), warn: vi.fn() }; next();
} }));
vi.mock("@sentry/node", () => ({ captureException: vi.fn() }));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { stream: provider.stream, create: vi.fn() } } }));
import { db } from "@workspace/db";
import { usersTable, familyLinksTable, vaultItemsTable, vaultSharesTable, mediaUploadsTable, voiceMemosTable,
  cleanupArchiveTable, aiUsageTable, aiCallReservationsTable, aiConversationsTable, familyInviteAttemptTable, circleMembersTable } from "@workspace/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import app from "../app";
import { ObjectStorageService } from "../lib/objectStorage";
import { encryptBuffer } from "../lib/vaultCrypto";
import { mediaAccess, readMediaToken } from "../lib/media-access";
import { hasFamilyAccess } from "../lib/circle-access";
import { cleanupUnattachedUploads } from "../lib/upload-cleanup";
import { reserveAiCall, cacheAiResponse } from "../lib/ai-policy";
import { acquireVaultStream } from "../lib/vault-serving";
import { MB, vaultSizeLimit } from "../lib/upload-limits";
import { createMediaViewerRateLimit } from "../middlewares/mediaRateLimit";
import { logProxyHops, createSignedOutRateLimit } from "../middlewares/security";
import { redactTelemetry } from "../lib/telemetry";
let server: http.Server, base: string;
const prefix = `phase3c-${randomUUID()}`, ids: number[] = [];
let a: number, b: number, c: number;
async function user(suffix: string) {
  const [row] = await db.insert(usersTable).values({ clerkId: `${prefix}-${suffix}`, name: `Test ${suffix}`,
    email: `${prefix}-${suffix}@test.invalid`, aiEnabled: true, aiConsentAt: new Date() }).returning();
  ids.push(row.id); return row.id;
}
async function api(who: "a" | "b" | "c" | null, path: string, method = "GET", body?: unknown) {
  state.identity = who ? `${prefix}-${who}` : null;
  return fetch(`${base}${path}`, { method, headers: { "Content-Type": "application/json", "x-timezone": "UTC" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
function object(path: string, data: Buffer, type = "audio/mp4") {
  const name = path.startsWith("/objects/") ? `private/${path.slice(9)}` : path.replace(/^\/test\//, "");
  const item = { data, type, reads: 0, deleted: false }; cloud.set(name, item); return item;
}
async function declaration(owner: number, name: string, declaredSize = 5, age = 0) {
  const path = `/objects/uploads/${owner}/${prefix}-${name}`;
  await db.insert(mediaUploadsTable).values({ userId: owner, objectPath: path, contentType: "audio/mp4", declaredSize, maxSize: 50 * MB, feature: "memo", createdAt: new Date(Date.now() - age) });
  return path;
}
beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "phase3c-only-session");
  vi.stubEnv("VAULT_ENCRYPTION_KEY", Buffer.alloc(32, 17).toString("base64"));
  vi.stubEnv("MEDIA_TOKEN_KEY", "");
  vi.stubEnv("PRIVATE_OBJECT_DIR", "/test/private");
  a = await user("a"); b = await user("b"); c = await user("c");
  server = http.createServer(app); await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}/api`;
});
afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.delete(cleanupArchiveTable).where(inArray(cleanupArchiveTable.cleanupRunId, [prefix]));
  await db.delete(familyInviteAttemptTable).where(inArray(familyInviteAttemptTable.key, ids.flatMap(id => [`circle:${id}`, createHash("sha256").update(String(id)).digest("hex")])));
  await db.delete(usersTable).where(inArray(usersTable.id, ids));
  vi.restoreAllMocks(); vi.unstubAllEnvs();
});
describe.sequential("Phase3C release blockers", () => {
  it("caps every supported Vault type at 25 MB and refuses Content-Length before consuming a body", async () => {
    for (const type of ["video/mp4", "audio/mpeg", "image/png", "application/pdf"]) expect(vaultSizeLimit(type)).toBe(25 * MB);
    state.identity = `${prefix}-a`;
    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request(`${base}/vault/1/upload`, { method: "POST", headers: {
        "Content-Type": "video/mp4", "Content-Length": String(26 * MB), "X-Filename": "test.mp4",
      } }, response => { resolve(response.statusCode!); response.resume(); request.destroy(); });
      request.on("error", error => { if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error); });
      request.end();
    });
    expect(status).toBe(413);
  });
  it("also caps a chunked upload with no Content-Length", async () => {
    state.identity = `${prefix}-a`;
    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request(`${base}/vault/1/upload`, { method: "POST", headers: {
        "Content-Type": "video/mp4", "Transfer-Encoding": "chunked", "X-Filename": "test.mp4",
      } }, response => { resolve(response.statusCode!); response.resume(); });
      request.on("error", error => { if ((error as NodeJS.ErrnoException).code !== "EPIPE") reject(error); });
      for (let i = 0; i < 26; i++) request.write(Buffer.alloc(MB)); request.end();
    });
    expect(status).toBe(413);
  });
  it.each(["v1", "v2"])("authenticates %s ciphertext once, supports ranges, and enforces per-viewer stream concurrency", async version => {
    const plaintext = Buffer.from("A private recording with enough bytes to exercise a range.");
    const iv = Buffer.alloc(12, 9), cipher = createCipheriv("aes-256-gcm", scryptSync("phase3c-only-session", "333lives-vault-encryption-v1", 32), iv);
    const encrypted = version === "v2" ? encryptBuffer(plaintext) : (() => { const bytes = Buffer.concat([cipher.update(plaintext), cipher.final()]); return Buffer.concat([iv, cipher.getAuthTag(), bytes]); })();
    const [row] = await db.insert(vaultItemsTable).values({ userId: a, name: "Recording", category: "voice_note", mimeType: "audio/mp4", sizeBytes: plaintext.length }).returning();
    const path = `/test/private/vault/${a}/${row.id}/${version}`; const stored = object(path, encrypted);
    await db.update(vaultItemsTable).set({ fileUrl: path }).where(eq(vaultItemsTable.id, row.id));
    const url = mediaAccess({ resource: "vault", id: row.id }, a).url;
    const response = await fetch(`${base.replace(/\/api$/, "")}${url}`, { headers: { Range: "bytes=2-7" } });
    expect(response.status).toBe(206); expect(await response.text()).toBe(plaintext.subarray(2, 8).toString()); expect(stored.reads).toBe(1);
    const releases: (() => void)[] = [];
    await vi.waitFor(() => {
      releases.splice(0).forEach(release => release());
      try { for (let i = 0; i < 3; i++) releases.push(acquireVaultStream(a)); }
      catch (error) { releases.splice(0).forEach(release => release()); throw error; }
    });
    try { expect((await api(null, url.replace(/^\/api/, ""))).status).toBe(429); } finally { releases.forEach(release => release()); }
    stored.data[stored.data.length - 1] ^= 1;
    const corrupt = await api(null, url.replace(/^\/api/, ""));
    expect(corrupt.status).toBe(500); expect(await corrupt.text()).not.toContain("A private recording");
  });
  it("remembers declaration size, rejects a larger real object and preserves a successful attachment claim", async () => {
    const storage = new ObjectStorageService();
    const tooLarge = await declaration(a, "too-large", 5); const removed = object(tooLarge, Buffer.alloc(6));
    await expect(storage.associateObjectEntity(tooLarge, a)).rejects.toMatchObject({ status: 413 });
    expect(removed.deleted).toBe(true);
    const okay = await declaration(a, "claimed", 5); object(okay, Buffer.alloc(5));
    await expect(storage.associateObjectEntity(okay, a)).resolves.toBe(okay);
    const [ledger] = await db.select().from(mediaUploadsTable).where(eq(mediaUploadsTable.objectPath, okay));
    expect(ledger.attachedAt).toBeInstanceOf(Date);
  });
  it("throttles upload URLs at 60/hour across requests while retaining declared size", async () => {
    const spy = vi.spyOn(ObjectStorageService.prototype, "getObjectEntityUploadURL").mockImplementation(async owner => `https://storage.googleapis.com/test/private/uploads/${owner}/${randomUUID()}`);
    try {
      const result = await api("c", "/storage/uploads/request-url", "POST", { name: "test.m4a", size: 42, contentType: "audio/mp4", feature: "memo" });
      expect(result.status).toBe(200);
      const payload = await result.json() as { objectPath: string };
      const [saved] = await db.select().from(mediaUploadsTable).where(eq(mediaUploadsTable.objectPath, payload.objectPath));
      expect(saved.declaredSize).toBe(42);
      await db.insert(mediaUploadsTable).values(Array.from({ length: 59 }, (_, i) => ({ userId: c, objectPath: `/objects/uploads/${c}/${prefix}-quota-${i}`, contentType: "audio/mp4", declaredSize: 1, maxSize: 50 * MB, feature: "memo" })));
      expect((await api("c", "/storage/uploads/request-url", "POST", { name: "test.m4a", size: 42, contentType: "audio/mp4" })).status).toBe(429);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally { spy.mockRestore(); }
  });
  it("dry-run writes nothing; repeated cleanup preserves references, archives and claims", async () => {
    const age = 25 * 3600_000;
    const orphan = await declaration(b, "orphan", 5, age), live = await declaration(b, "live", 5, age), archived = await declaration(b, "archived", 5, age), claimed = await declaration(b, "claim", 5, age);
    [orphan, live, archived, claimed].forEach(path => object(path, Buffer.alloc(5)));
    await db.insert(voiceMemosTable).values({ userId: b, title: "Saved memo", objectPath: live, durationSeconds: 1 });
    await db.insert(cleanupArchiveTable).values({ sourceTable: "voice_memos", originalRow: { object_path: archived, user_id: b }, reason: "test", cleanupRunId: prefix });
    await db.update(mediaUploadsTable).set({ attachedAt: new Date() }).where(eq(mediaUploadsTable.objectPath, claimed));
    const dry = await cleanupUnattachedUploads({ dryRun: true, userId: b });
    expect(dry.eligible).toBe(1); expect(dry.deleted).toBe(0);
    const run = await cleanupUnattachedUploads({ dryRun: false, userId: b }); expect(run.deleted).toBe(1);
    expect((await cleanupUnattachedUploads({ dryRun: false, userId: b })).deleted).toBe(0);
    expect(cloud.get(`private/${orphan.slice(9)}`)!.deleted).toBe(true);
    for (const path of [live, archived, claimed]) expect(cloud.get(`private/${path.slice(9)}`)!.deleted).toBe(false);
  });
  it("circle acceptance grants no Vault access; sharing is explicit, directional and blocked for strangers", async () => {
    const circles = await (await api("a", "/circles")).json() as { id: number; isFamily: boolean }[];
    const family = circles.find(row => row.isFamily)!;
    const invite = await (await api("a", `/circles/${family.id}/invites`, "POST", {})).json() as { token: string };
    const accepted = await (await api("b", "/circles/invites/accept", "POST", { token: invite.token })).json() as { circleId: number };
    expect(await hasFamilyAccess(b, a)).toBe(false); expect(await hasFamilyAccess(a, b)).toBe(false);
    expect((await api("a", `/vault/family/sharing/${b}`, "PUT", { enabled: true, ownerId: b })).status).toBe(200);
    expect(await hasFamilyAccess(b, a)).toBe(true); expect(await hasFamilyAccess(a, b)).toBe(false);
    expect((await api("c", `/vault/family/sharing/${a}`, "PUT", { enabled: true })).status).toBe(403);
    expect((await api("b", `/circles/${accepted.circleId}/leave`, "POST", {})).status).toBe(200);
    expect(await hasFamilyAccess(b, a)).toBe(false);
    expect(await db.select().from(circleMembersTable).where(eq(circleMembersTable.circleId, family.id))).toHaveLength(0);
  });
  it("ignores old automatic circle grants but retains genuine Vault opt-ins, deduplicates accept and unlinks the pair", async () => {
    await db.insert(familyLinksTable).values({ inviterId: a, inviteeId: b, token: `circle-${randomUUID()}`, acceptedAt: new Date() });
    expect(await hasFamilyAccess(b, a)).toBe(false);
    const [old] = await db.insert(familyLinksTable).values({ inviterId: a, inviteeId: b, token: randomUUID(), acceptedAt: new Date() }).returning();
    expect(await hasFamilyAccess(b, a)).toBe(true); expect(await hasFamilyAccess(a, b)).toBe(true);
    const pending = await db.insert(familyLinksTable).values([1, 2].map(() => ({ inviterId: a, token: randomUUID(), expiresAt: new Date(Date.now() + 3600000) }))).returning();
    for (const invite of pending) expect((await api("b", `/vault/family/invite/${invite.token}/accept`, "POST", {})).status).toBe(200);
    const links = await db.select().from(familyLinksTable).where(and(eq(familyLinksTable.inviterId, a), eq(familyLinksTable.inviteeId, b)));
    expect(links.filter(row => !row.token.startsWith("circle-") && !row.revokedAt)).toHaveLength(1);
    expect((await api("b", `/vault/family/members/${old.id}`, "DELETE")).status).toBe(200);
    expect(await hasFamilyAccess(b, a)).toBe(false);
  });
  it("deletes all current/v1 Vault objects and archive originals, but not another user's prefix", async () => {
    const [row] = await db.insert(vaultItemsTable).values({ userId: a, name: "Erase", category: "document" }).returning();
    const root = `/test/private/vault/${a}/${row.id}/`;
    const old = object(`${root}old-v1`, Buffer.from("old")), current = object(`${root}current-v2`, Buffer.from("new")), other = object(`/test/private/vault/${b}/${row.id}/foreign`, Buffer.from("keep"));
    await db.update(vaultItemsTable).set({ fileUrl: `${root}current-v2` }).where(eq(vaultItemsTable.id, row.id));
    await db.insert(cleanupArchiveTable).values({ sourceTable: "vault_items", originalRow: { id: row.id, user_id: a, file_url: `${root}old-v1` }, reason: "test", cleanupRunId: prefix });
    expect((await api("a", `/vault/${row.id}`, "DELETE")).status).toBe(200);
    expect(old.deleted && current.deleted).toBe(true); expect(other.deleted).toBe(false);
    expect(await db.select().from(cleanupArchiveTable).where(and(eq(cleanupArchiveTable.cleanupRunId, prefix), eq(cleanupArchiveTable.sourceTable, "vault_items")))).toHaveLength(0);
  });
  it("retires direct people linking with 410", async () => { expect((await api("a", "/people/1/circle-link", "PATCH", { linkedUserId: b, isCircle: true })).status).toBe(410); });
  it("caps timezone-hopping usage atomically and keeps cached results free", async () => {
    const owner = await user("quota");
    const outcomes = await Promise.allSettled(Array.from({ length: 7 }, (_, i) => reserveAiCall(owner, `2026-11-${String(i + 1).padStart(2, "0")}`, "coach", true)));
    expect(outcomes.filter(r => r.status === "fulfilled")).toHaveLength(6);
    expect(outcomes.filter(r => r.status === "rejected")).toHaveLength(1);
    await cacheAiResponse(owner, "2026-11-01", "coach", { text: "Cached" });
    await expect(reserveAiCall(owner, "2026-11-01", "coach")).resolves.toEqual({ text: "Cached" });
    const [reservation] = await db.select().from(aiCallReservationsTable).where(and(eq(aiCallReservationsTable.userId, owner), eq(aiCallReservationsTable.baseline, "pre-ledger")));
    expect(reservation).toBeDefined();
  });
  it("aborts the provider when the streaming client disconnects", async () => {
    provider.stream.mockImplementation((_input: unknown, options: { signal: AbortSignal }) => {
      state.signal = options.signal;
      return (async function* () {
        yield { type: "content_block_delta", delta: { type: "text_delta", text: "First" } };
        await new Promise<void>(resolve => options.signal.addEventListener("abort", () => resolve(), { once: true }));
        throw new Error("Aborted");
      })();
    });
    const [conversation] = await db.insert(aiConversationsTable).values({ userId: a, title: "Abort test" }).returning();
    const response = await api("a", `/anthropic/conversations/${conversation.id}/messages`, "POST", { content: "Hello" });
    const reader = response.body!.getReader(); await reader.read(); await reader.cancel();
    await vi.waitFor(() => expect(state.signal?.aborted).toBe(true));
  });
});

describe("Phase3C token, telemetry and proxy policies", () => {
  it("accepts unexpired old derived-key tokens after dedicated-key setup; new tokens have a key id", () => {
    const exp = Math.floor(Date.now() / 1000) + 300;
    const payload = Buffer.from(JSON.stringify({ resource: "avatar", id: a, viewer: b, exp })).toString("base64url");
    const derived = createHmac("sha256", "phase3c-only-session").update("333lives-media-capability-v1").digest();
    const legacy = `${payload}.${createHmac("sha256", derived).update(payload).digest("base64url")}`;
    vi.stubEnv("MEDIA_TOKEN_KEY", Buffer.alloc(32, 23).toString("base64"));
    try {
      expect(readMediaToken(legacy).viewer).toBe(b);
      const token = mediaAccess({ resource: "avatar", id: a }, b).url.split("token=")[1];
      expect(readMediaToken(token).kid).toMatch(/^media-/);
      expect(() => readMediaToken(token + "corrupt")).toThrow();
      expect(() => readMediaToken(legacy, Date.now() + 3600000)).toThrow();
    } finally { vi.stubEnv("MEDIA_TOKEN_KEY", ""); }
  });
  it("limits signed viewers independently, never the shared media IP", () => {
    const middleware = createMediaViewerRateLimit(1), next = vi.fn(), json = vi.fn();
    const response: any = { set: vi.fn(), status: vi.fn().mockReturnThis(), json };
    const request = (viewer: number): any => ({ ip: "192.0.2.1", query: { token: mediaAccess({ resource: "avatar", id: a }, viewer).url.split("token=")[1] } });
    middleware(request(a), response, next); middleware(request(b), response, next); expect(next).toHaveBeenCalledTimes(2);
    middleware(request(a), response, next); expect(response.status).toHaveBeenCalledWith(429);
    state.identity = null;
    const signedOut = createSignedOutRateLimit(1);
    signedOut({ path: "/media/stream", ip: "192.0.2.1" } as any, response, next);
    signedOut({ path: "/media/stream", ip: "192.0.2.1" } as any, response, next);
    expect(next).toHaveBeenCalledTimes(4);
  });
  it("records only the forwarded count and removes query tokens from nested Sentry data", () => {
    const info = vi.fn();
    logProxyHops({ headers: { "x-forwarded-for": "192.0.2.1, 198.51.100.2" }, log: { info } } as any, {} as any, vi.fn());
    expect(info.mock.calls[0][0]).toEqual({ event: "proxy_hop_observation", forwardedForCount: 2 });
    expect(JSON.stringify(info.mock.calls)).not.toContain("192.0.2.1");
    const clean = redactTelemetry({ transaction: "GET /api/media/stream?token=PRIVATE", request: { url: "https://test.invalid/api/media/stream?token=PRIVATE", query_string: "token=PRIVATE" },
      spans: [{ description: "GET https://test.invalid/media?token=PRIVATE", data: { "url.full": "/media?token=PRIVATE", "url.query": "token=PRIVATE" } }] });
    expect(JSON.stringify(clean)).not.toContain("PRIVATE");
    expect(clean.spans[0].data["url.full"]).toBe("/media");
  });
});
