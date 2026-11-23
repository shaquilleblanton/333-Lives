import http from "node:http";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
const session = vi.hoisted(() => ({ id: "" as string | null }));
const ai = vi.hoisted(() => ({
  create: vi.fn(async (_input: Record<string, unknown>) => ({ content: [{ type: "text", text: "I can take one kind step today." }] })),
  stream: vi.fn((_input: Record<string, unknown>) => (async function* () { yield { type: "content_block_delta", delta: { type: "text_delta", text: "One step." } }; })()),
}));
const files = vi.hoisted(() => ({ encrypted: Buffer.alloc(0) as Buffer }));
vi.mock("@clerk/express", () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  getAuth: () => ({ userId: session.id }),
  clerkClient: { users: { getUser: vi.fn() } },
}));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { create: ai.create,
  stream: ai.stream,
} } }));
vi.mock("pino-http", () => ({ default: () => (req: { log?: unknown }, _res: unknown, next: () => void) => {
  req.log = { warn: vi.fn(), error: vi.fn() }; next();
} }));
vi.mock("@sentry/node", () => ({ captureException: vi.fn() }));
vi.mock("../lib/objectStorage", () => ({
  ObjectNotFoundError: class extends Error {},
  ObjectStorageService: vi.fn(function () { return {
    associateObjectEntity: async (path: string) => path,
    getObjectEntityFile: async (path: string) => ({
      getMetadata: async () => [{ contentType: path.includes("audio") ? "audio/mp4" : "image/png", size: 10,
        metadata: { "custom:aclPolicy": JSON.stringify({ owner: path.split("/")[3], visibility: "private" }) } }],
      createReadStream: () => Readable.from([Buffer.from("safe media")]),
    }),
    getVaultFile: async () => ({ createReadStream: () => Readable.from([files.encrypted]) }),
    canAccessObjectEntity: async () => true,
    searchPublicObject: async () => null,
    deleteObjectEntityFile: async () => {},
    removeVaultFile: async () => {},
  }; }),
}));
import { db } from "@workspace/db";
import { usersTable, aiUsageTable, affirmationsTable, voiceMemosTable, peopleTable, familyMembersTable,
  memoryCollectionsTable, collectionItemsTable, storyAnswersTable, lifeEventsTable, vaultItemsTable, pulseBlocksTable,
  circleInvitesTable, gratitudeEntriesTable, familyInviteAttemptTable, cleanupArchiveTable, aiConversationsTable, aiMessagesTable } from "@workspace/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import app from "../app";
import { encryptBuffer } from "../lib/vaultCrypto";
import { reserveAiCall } from "../lib/ai-policy";
import { getTodayDate } from "../lib/date";
import { migrateVault } from "../scripts/migrate-vault";
import * as Sentry from "@sentry/node";
let server: http.Server, base: string;
let a: number, b: number, c: number, family: number, peerCircle: number, postId: number, eventId: number, vaultId: number;
const prefix = `phase3a-${randomUUID()}`;
async function api(who: "a" | "b" | "c" | null, path: string, method = "GET", body?: unknown): Promise<Omit<Response, "json"> & { json: () => Promise<any> }> {
  session.id = who ? `${prefix}-${who}` : null;
  return fetch(`${base}${path}`, { method, headers: { "Content-Type": "application/json", "x-timezone": "UTC" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
beforeAll(async () => {
  vi.stubEnv("VAULT_ENCRYPTION_KEY", Buffer.alloc(32, 11).toString("base64"));
  vi.stubEnv("SESSION_SECRET", "phase3a-test-only-session");
  files.encrypted = encryptBuffer(Buffer.from("vault document"));
  const rows = await db.insert(usersTable).values(["a", "b", "c"].map(who => ({
    clerkId: `${prefix}-${who}`, name: `Phase3A ${who}`, email: `${prefix}-${who}@test.invalid`,
  }))).returning();
  [a, b, c] = rows.map(r => r.id);
  server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
afterAll(async () => {
  await db.delete(cleanupArchiveTable).where(sql`${cleanupArchiveTable.originalRow}->>'user_id' IN (${String(a)},${String(b)},${String(c)})`);
  await db.delete(familyInviteAttemptTable).where(inArray(familyInviteAttemptTable.key, [`circle:${a}`, `circle:${b}`, `circle:${c}`]));
  await db.delete(usersTable).where(inArray(usersTable.id, [a, b, c]));
  await new Promise<void>(resolve => server.close(() => resolve()));
  vi.unstubAllEnvs();
});
describe.sequential("Phase3A authenticated flows", () => {
  it("C4,C6 trusts one hop and allows signed-out public HEAD", async () => {
    expect(app.get("trust proxy")).toBe(1);
    expect((await api(null, "/storage/public-objects/missing", "HEAD")).status).toBe(404);
    expect((await api(null, "/users/me")).status).toBe(401);
  });
  it("D1 connects two fresh accounts with one single-use Family invite", async () => {
    const circles = await (await api("a", "/circles")).json();
    family = circles.find((r: { isFamily: boolean }) => r.isFamily).id;
    const invite = await (await api("a", `/circles/${family}/invites`, "POST", {})).json();
    expect(invite.deepLink).toBe(`lives333://invite/${invite.token}`);
    const response = await api("b", "/circles/invites/accept", "POST", { token: invite.token });
    expect(response.status).toBe(200);
    peerCircle = (await response.json()).circleId;
    expect((await api("b", "/circles/invites/accept", "POST", { token: invite.token })).status).toBe(410);
    expect((await (await api("b", `/circles/${peerCircle}/members`)).json()).map((r: { userId: number }) => r.userId)).toContain(a);
    const person = await db.select().from(peopleTable).where(and(eq(peopleTable.userId, a), eq(peopleTable.linkedUserId, b)));
    expect(person[0].isCircle).toBe(true);
    expect((await api("c", `/circles/${family}/members`)).status).toBe(404);
  });
  it("D1 supports revocation, expiry, custom circles and own-invite refusal", async () => {
    const custom = await (await api("a", "/circles", "POST", { name: "Friends" })).json();
    expect(custom.name).toBe("Friends");
    const own = await (await api("a", `/circles/${family}/invites`, "POST", {})).json();
    expect((await api("a", "/circles/invites/accept", "POST", { token: own.token })).status).toBe(400);
    await api("a", `/circles/${family}/invites/${own.id}`, "DELETE");
    expect((await api("c", "/circles/invites/accept", "POST", { token: own.token })).status).toBe(410);
    const expired = await (await api("a", `/circles/${family}/invites`, "POST", {})).json();
    await db.update(circleInvitesTable).set({ expiresAt: new Date(0) }).where(eq(circleInvitesTable.id, expired.id));
    expect((await api("c", "/circles/invites/accept", "POST", { token: expired.token })).status).toBe(410);
  });
  it("D1 allows feed visibility, independent RSVP and Family Vault access", async () => {
    const post = await (await api("a", "/pulse/posts", "POST", { type: "photo", content: "Our circle", mediaUrl: `/objects/uploads/${a}/photo` })).json();
    postId = post.id;
    expect((await (await api("b", "/pulse/feed")).json()).map((r: { id: number }) => r.id)).toContain(postId);
    const eventResponse = await api("a", "/community", "POST", { title: "Circle day", startDate: "2099-01-01", windowType: "open" });
    expect(eventResponse.status).toBe(201);
    eventId = (await eventResponse.json()).id;
    const visible = await (await api("b", `/community/${eventId}`)).json();
    expect(visible.status).toBe("open"); expect(visible.ownResponse).toBeNull();
    expect((await api("b", `/community/${eventId}/respond`, "POST", { status: "confirmed" })).status).toBe(200);
    const [vault] = await db.insert(vaultItemsTable).values({ userId: a, name: "Family scan", category: "document", visibility: "family",
      fileUrl: `/private/vault/${a}/1/file`, mimeType: "application/pdf", content: "must never reach family" }).returning();
    vaultId = vault.id;
    expect((await (await api("b", "/vault/family/items")).json()).find((r: { id: number }) => r.id === vaultId)).toBeUndefined();
    expect((await api("a", `/vault/family/sharing/${b}`, "PUT", { enabled: true })).status).toBe(200);
    const familyItems = await (await api("b", "/vault/family/items")).json();
    expect(familyItems.find((r: { id: number }) => r.id === vaultId).content).toBeUndefined();
    const access = await (await api("b", "/media/access", "POST", { resource: "vault", id: vaultId })).json();
    expect((await api(null, access.url.replace("/api", ""))).status).toBe(200);
  });
  it("D2 returns and streams signed media for each private feature", async () => {
    const audio = `/objects/uploads/${a}/audio`, photo = `/objects/uploads/${a}/photo`;
    const [memo] = await db.insert(voiceMemosTable).values({ userId: a, title: "Memo", objectPath: audio }).returning();
    const [person] = await db.insert(peopleTable).values({ userId: a, name: "Photo", photoUrl: photo }).returning();
    const [member] = await db.insert(familyMembersTable).values({ userId: a, name: "Family", relation: "other", photoUrl: photo }).returning();
    const [collection] = await db.insert(memoryCollectionsTable).values({ userId: a, name: "Album", coverUrl: photo }).returning();
    const [item] = await db.insert(collectionItemsTable).values({ collectionId: collection.id, mediaUrl: audio, type: "voice" }).returning();
    const [answer] = await db.insert(storyAnswersTable).values({ userId: a, chapterId: "chapter", promptId: "prompt", audioUrl: audio }).returning();
    const [life] = await db.insert(lifeEventsTable).values({ userId: a, title: "Life", date: "2005", category: "other", mediaUrls: [{ type: "photo", objectPath: photo, name: "Photo" }] }).returning();
    await db.update(usersTable).set({ avatarUrl: photo }).where(eq(usersTable.id, a));
    const refs = [["memo", memo.id], ["person", person.id], ["family-member", member.id], ["collection", collection.id],
      ["collection-item", item.id], ["story-answer", answer.id], ["life-event", life.id], ["avatar", a], ["pulse-post", postId]] as const;
    for (const [resource, id] of refs) {
      const response = await api("a", "/media/access", "POST", { resource, id });
      expect(response.status, resource).toBe(200);
      const { url } = await response.json();
      const stream = await api(null, url.replace("/api", ""));
      expect(stream.status, resource).toBe(200); expect(stream.headers.get("x-content-type-options")).toBe("nosniff");
      expect(await stream.text()).toBe("safe media");
      if (resource !== "avatar" && resource !== "pulse-post") expect((await api("c", "/media/access", "POST", { resource, id })).status).toBe(403);
    }
    expect((await (await api("a", "/voice-memos")).json()).find((r: { id: number }) => r.id === memo.id).playbackUrl).toContain("/api/media/stream");
    const fromVault = await api("a", `/memory-collections/${collection.id}/items`, "POST", { vaultItemId: vaultId, type: "photo" });
    expect(fromVault.status).toBe(201); expect((await fromVault.json()).vaultItemId).toBe(vaultId);
  });
  it("D1,D2 blocking overrides membership and revokes already-issued URLs", async () => {
    const access = await (await api("b", "/media/access", "POST", { resource: "pulse-post", id: postId })).json();
    await db.insert(pulseBlocksTable).values({ userId: b, blockedUserId: a });
    expect((await (await api("b", "/pulse/feed")).json()).map((r: { id: number }) => r.id)).not.toContain(postId);
    expect((await api(null, access.url.replace("/api", ""))).status).toBe(403);
    expect([403, 404]).toContain((await api("b", `/community/${eventId}`)).status);
    expect((await api("b", "/media/access", "POST", { resource: "vault", id: vaultId })).status).toBe(403);
    await db.delete(pulseBlocksTable).where(eq(pulseBlocksTable.userId, b));
  });
  it("D1 leaving revokes feed, event and Vault visibility in both directions", async () => {
    expect((await api("b", `/circles/${family}/leave`, "POST", {})).status).toBe(200);
    expect(await (await api("a", `/circles/${family}/members`)).json()).toEqual([]);
    expect(await (await api("b", `/circles/${peerCircle}/members`)).json()).toEqual([]);
    expect((await api("b", "/media/access", "POST", { resource: "vault", id: vaultId })).status).toBe(403);
    expect((await (await api("b", "/pulse/feed")).json()).map((r: { id: number }) => r.id)).not.toContain(postId);
  });
  it("C5 strips a gratitude date on a real full-row edit", async () => {
    const [row] = await db.insert(gratitudeEntriesTable).values({ userId: a, date: "2026-10-10", item1: "First", item2: "Second", item3: "Third" }).returning();
    const response = await api("a", `/gratitude/${row.id}`, "PUT", { ...row, date: "2026-10-11", item1: "Updated" });
    expect(response.status).toBe(200); expect((await response.json()).date).toBe("2026-10-10");
  });
  it("D3 requires consent and caches one saved daily affirmation", async () => {
    expect((await api("a", "/anthropic/affirmations/generate", "POST", {})).status).toBe(403);
    expect((await api("a", "/ai/settings", "PUT", { enabled: true })).status).toBe(403);
    await api("a", "/ai/settings", "PUT", { consent: true, enabled: true });
    const first = await (await api("a", "/anthropic/affirmations/generate", "POST", {})).json();
    const second = await (await api("a", "/anthropic/affirmations/generate", "POST", {})).json();
    expect(first.text).toBeTruthy(); expect(second).toEqual(first);
    expect((await db.select().from(affirmationsTable).where(eq(affirmationsTable.userId, a)))).toHaveLength(1);
    expect(ai.create.mock.calls).toHaveLength(1);
    expect(ai.create.mock.calls[0][0]).toMatchObject({ model: "claude-haiku-4-5", max_tokens: 150 });
  });
  it("D1 throttles invalid invite attempts persistently", async () => {
    await db.insert(familyInviteAttemptTable).values({ key: `circle:${c}`, windowStartedAt: new Date(), attemptCount: 10 })
      .onConflictDoUpdate({ target: familyInviteAttemptTable.key, set: { windowStartedAt: new Date(), attemptCount: 10 } });
    expect((await api("c", "/circles/invites/accept", "POST", { token: "a".repeat(43) })).status).toBe(429);
  });
  it("D4 migration dry-run writes nothing, encrypts archived originals and is idempotent", async () => {
    const [original] = await db.insert(vaultItemsTable).values({ userId: c, name: "Migrate", category: "journal", content: "Legacy plaintext" }).returning();
    const dry = await migrateVault(true, undefined, c);
    expect(dry.counts).toMatchObject({ plaintextRows: 1, rowsChanged: 0 });
    expect((await db.select().from(vaultItemsTable).where(eq(vaultItemsTable.id, original.id)))[0].content).toBe("Legacy plaintext");
    expect(await db.select().from(cleanupArchiveTable).where(eq(cleanupArchiveTable.cleanupRunId, dry.runId))).toEqual([]);
    const applied = await migrateVault(false, undefined, c);
    expect(applied.counts.rowsChanged).toBe(1);
    const [archive] = await db.select().from(cleanupArchiveTable).where(eq(cleanupArchiveTable.cleanupRunId, applied.runId));
    expect(JSON.stringify(archive.originalRow)).not.toContain("Legacy plaintext");
    expect(archive.originalRow.encrypted_original).toBeTruthy();
    expect((await migrateVault(false, undefined, c)).counts.rowsChanged).toBe(0);
  });
  it("D3 caches Coach, caps refreshes and atomically limits concurrent chat", async () => {
    expect((await api("a", "/anthropic/coach")).status).toBe(200);
    expect((await api("a", "/anthropic/coach")).status).toBe(200);
    expect((await api("a", "/anthropic/coach?refresh=true")).status).toBe(200);
    expect((await api("a", "/anthropic/coach?refresh=true")).status).toBe(200);
    expect((await api("a", "/anthropic/coach?refresh=true")).status).toBe(429);
    const today = getTodayDate({ header: () => "UTC" } as never);
    const reservations = await Promise.allSettled(Array.from({ length: 31 }, () => reserveAiCall(a, today, "chat")));
    expect(reservations.filter(r => r.status === "fulfilled")).toHaveLength(30);
    expect((await db.select().from(aiUsageTable).where(and(eq(aiUsageTable.userId, a), eq(aiUsageTable.feature, "chat"))))[0].count).toBe(30);
    await api("a", "/ai/settings", "PUT", { enabled: false });
    expect((await api("a", "/anthropic/coach")).status).toBe(403);
  });
  it("D3 bounds streamed chat context and reports provider errors safely", async () => {
    await api("b", "/ai/settings", "PUT", { consent: true, enabled: true });
    const [conversation] = await db.insert(aiConversationsTable).values({ userId: b, title: "Context" }).returning();
    await db.insert(aiMessagesTable).values(Array.from({ length: 25 }, (_, i) => ({
      conversationId: conversation.id, role: i % 2 ? "assistant" : "user", content: `History ${i}`,
    })));
    expect((await api("b", `/anthropic/conversations/${conversation.id}/messages`, "POST", { content: "x".repeat(4001) })).status).toBe(400);
    const response = await api("b", `/anthropic/conversations/${conversation.id}/messages`, "POST", { content: "Latest" });
    expect(response.status).toBe(200); expect(await response.text()).toContain('"done":true');
    const request = ai.stream.mock.calls[0][0];
    expect(request).toMatchObject({ model: "claude-sonnet-4-6", max_tokens: 1024 });
    const messages = request.messages as Array<{ content: string }>;
    expect(messages.length).toBeLessThanOrEqual(20);
    expect(messages.at(-1)?.content).toBe("Latest");
    ai.create.mockRejectedValueOnce(new Error("private-provider-detail"));
    const failure = await api("b", "/anthropic/coach");
    expect(failure.status).toBe(500); expect(await failure.text()).not.toContain("private-provider-detail");
    expect(Sentry.captureException).toHaveBeenCalled();
  });
  it("D4 encrypts owner content and refuses writes without the new key", async () => {
    const response = await api("a", "/vault", "POST", { name: "Private", category: "journal", content: "Private journal text" });
    expect(response.status).toBe(201);
    const presented = await response.json(); expect(presented.content).toBe("Private journal text");
    const [stored] = await db.select().from(vaultItemsTable).where(eq(vaultItemsTable.id, presented.id));
    expect(stored.content).toMatch(/^vault:v2:/); expect(stored.content).not.toContain("Private journal text");
    expect((await api("a", `/vault/${presented.id}`, "PATCH", { ...presented, name: "Renamed" })).status).toBe(200);
    vi.stubEnv("VAULT_ENCRYPTION_KEY", "");
    expect((await api("a", "/vault", "POST", { name: "No key", category: "journal" })).status).toBe(503);
    expect((await api("a", "/habits")).status).toBe(200);
  });
});
