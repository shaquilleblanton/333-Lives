import http from "node:http";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ id: "security-owner" as string | null }));
const media = vi.hoisted(() => ({
  associateObjectEntity: vi.fn(async (path: string) => path),
  deleteObjectEntityFile: vi.fn(async () => {}),
  removeVaultFile: vi.fn(async () => {}),
  getObjectEntityFile: vi.fn(async () => ({})),
  downloadObject: vi.fn(async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("streamed media")); c.close(); } }), { headers: { "Content-Type": "audio/mp4", "X-Content-Type-Options": "nosniff" } })),
}));
const ai = vi.hoisted(() => ({ create: vi.fn(async () => ({ content: [{ type: "text", text: "Insights" }] })) }));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { create: ai.create } } }));
vi.mock("../lib/cloudflareCachePurge", () => ({ purgeCloudflareCache: vi.fn(async () => { throw new Error("PRIVATE_PROVIDER_ERROR"); }) }));
vi.mock("@clerk/express", () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  getAuth: () => ({ userId: auth.id }),
  clerkClient: { users: { getUser: vi.fn(), deleteUser: vi.fn() } },
}));
vi.mock("pino-http", () => ({ default: () => (req: { log: unknown }, _res: unknown, next: () => void) => { req.log = { warn: vi.fn(), error: vi.fn() }; next(); } }));
vi.mock("../lib/objectStorage", () => ({
  ObjectStorageService: vi.fn(function() { return media; }),
  ObjectNotFoundError: class extends Error {},
}));
import { db, pool } from "@workspace/db";
import {
  usersTable, habitsTable, intentionsTable, messagesTable, legacyLettersTable,
  familyMembersTable, relationshipMomentsTable, familyMemberMomentsTable, peopleTable,
  memoryCollectionsTable, collectionItemsTable, lifeEventsTable, pulsePostsTable, habitCheckinsTable,
  voiceMemosTable, storyAnswersTable, goalsTable, gratitudeEntriesTable, journalEntriesTable, communityCalendarTable,
  cleanupArchiveTable,
} from "@workspace/db/schema";
import { eq, inArray, and } from "drizzle-orm";
import app from "../app";
import { createUserRateLimit, createSignedOutRateLimit } from "../middlewares/security";
import { getTodayDate } from "../lib/date";

let server: http.Server, base: string, owner: number, other: number;
beforeAll(async () => {
  const ids: number[] = [];
  for (const clerkId of ["security-owner", "security-other"]) {
    const [row] = await db.insert(usersTable).values({ clerkId, name: clerkId, email: `${clerkId}@test.invalid` })
      .onConflictDoUpdate({ target: usersTable.clerkId, set: { name: clerkId } }).returning();
    ids.push(row.id);
  }
  [owner, other] = ids;
  server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
afterAll(async () => {
  await db.delete(usersTable).where(inArray(usersTable.id, [owner, other]));
  await new Promise<void>(resolve => server.close(() => resolve()));
});
async function api(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) {
  auth.id = "security-owner";
  return fetch(base + path, { method, headers: { "Content-Type": "application/json", ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

describe("authenticated write and data boundaries", () => {
  it("records Today and dashboard query budgets", async () => {
    const results = [];
    for (const n of [1, 12]) {
      await db.delete(habitsTable).where(eq(habitsTable.userId, owner));
      await db.insert(habitsTable).values(Array.from({ length: n }, (_, i) => ({ userId: owner, name: `Budget ${i}` })));
      if (n === 12) {
        const owned = await db.select({ id: habitsTable.id }).from(habitsTable).where(eq(habitsTable.userId, owner));
        const history = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2021, 0, i + 1)).toISOString().slice(0, 10));
        await db.insert(habitCheckinsTable).values(owned.flatMap(h => history.map(date => ({ habitId: h.id, date, status: "great" as const }))));
        await db.insert(intentionsTable).values(history.flatMap(date => [0, 1, 2].map(order => ({ userId: owner, date, order, text: "Historical", isCompleted: true }))));
      }
      await api("/intentions/history"); // Warm auth and celebration baseline.
      let queries = 0;
      const original = pool.query.bind(pool);
      (pool as any).query = (...args: any[]) => { queries++; return (original as any)(...args); };
      try {
        expect((await api("/dashboard")).status).toBe(200);
        const dashboard = queries;
        queries = 0;
        for (const path of ["/dashboard", "/intentions", "/intentions/history", "/people/reminders", "/events", "/habits"]) {
          const response = await api(path);
          expect(response.status, await response.clone().text()).toBe(200);
        }
        results.push({ habits: n, dashboard, todayCore: queries });
      } finally { pool.query = original; }
    }
    process.stdout.write(`QUERY_BUDGETS ${JSON.stringify(results)}\n`);
    expect(results[0].dashboard).toBe(results[1].dashboard);
    expect(results[0].todayCore).toBe(results[1].todayCore);
  });
  it.each([
    ["/intentions", { text: "Intention", date: getTodayDate() }, { text: "Edited", date: "invalid" }],
    ["/habits", { name: "Habit" }, { name: "Edited" }],
    ["/goals", { title: "Goal" }, { title: "Edited" }],
    ["/events", { title: "Event", startTime: "2026-10-12T12:00:00.000Z" }, { title: "Edited" }],
    ["/gratitude", { item1: "Grateful", date: "2026-10-12" }, { item1: "Edited" }],
    ["/journal", { content: "Journal", date: "2026-10-12" }, { content: "Edited" }],
    ["/affirmations", { text: "Affirmation", date: "2026-10-12" }, { text: "Edited" }],
    ["/legacy-letters", { title: "Letter", content: "Private", recipientName: "Family" }, { title: "Edited" }],
    ["/people", { name: "Person" }, { name: "Edited" }],
    ["/family-members", { name: "Family" }, { name: "Edited" }],
    ["/community", { title: "Community", startDate: "2026-10-12" }, { title: "Edited" }],
    ["/workouts", { title: "Workout", date: "2026-10-12" }, { title: "Edited" }],
    ["/tasks", { title: "Task" }, { title: "Edited" }],
  ])("silently strips ownership on create/edit of %s", async (path, create, edit) => {
    const created = await api(path as string, "POST", { ...create as object, userId: other });
    expect(created.status, await created.clone().text()).toBe(201);
    const row = await created.json() as { id: number; userId: number };
    expect(row.userId).toBe(owner);
    const updated = await api(`${path}/${row.id}`, "PUT", { ...edit as object, userId: other, sessionId: 999, passcodeHash: "bad" });
    expect(updated.status, await updated.clone().text()).toBe(200);
    expect((await updated.json() as { userId: number }).userId).toBe(owner);
    if (path === "/intentions") {
      const [stored] = await db.select().from(intentionsTable).where(eq(intentionsTable.id, row.id));
      expect(stored.date).toBe(getTodayDate());
    }
  });
  it("makes forbidden-only legacy edits a successful no-op", async () => {
    const [habit] = await db.insert(habitsTable).values({ userId: owner, name: "Unchanged" }).returning();
    const result = await api(`/habits/${habit.id}`, "PUT", { userId: other, totalCheckins: 9999 });
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ userId: owner, name: "Unchanged", totalCheckins: 0 });
  });
  it("never sends sealed content, media or passcode hashes through any message response", async () => {
    const [message] = await db.insert(messagesTable).values({ userId: owner, title: "Sealed", content: "DO_NOT_LEAK", audioUrl: "/objects/SECRET", passcodeHash: "SECRET_HASH", unlockDate: new Date("2099-01-01") }).returning();
    for (const path of ["/dashboard", "/messages", `/messages/${message.id}`]) {
      const response = await api(path);
      const text = await response.text();
      expect(response.status).toBe(200);
      for (const secret of ["DO_NOT_LEAK", "/objects/SECRET", "SECRET_HASH", "passcodeHash"]) expect(text).not.toContain(secret);
      if (path === "/dashboard") expect(Object.keys(JSON.parse(text).upcomingMessages[0]).sort()).toEqual(["id", "title", "type", "unlockDate", "recipientName", "hasPasscode"].sort());
    }
    expect((await api(`/messages/${message.id}/unlock`, "POST", { passcode: "1234" })).status).toBe(403);
  });
  it("checks people, family and album parents before creating children", async () => {
    const [person] = await db.insert(peopleTable).values({ userId: other, name: "Other" }).returning();
    const [member] = await db.insert(familyMembersTable).values({ userId: other, name: "Other" }).returning();
    expect((await api(`/people/${person.id}/moments`, "POST", { date: "2026-10-12", title: "Bad" })).status).toBe(404);
    expect((await api(`/family-members/${member.id}/moments`, "POST", { date: "2026-10-12", title: "Bad" })).status).toBe(404);
    expect((await api("/memory-collections", "POST", { name: "Bad", personId: person.id })).status).toBe(404);
  });
  it("does not permit reparenting moments or blocks", async () => {
    const [person] = await db.insert(peopleTable).values({ userId: owner, name: "Own" }).returning();
    const created = await api(`/people/${person.id}/moments`, "POST", { date: "2026-10-12", title: "Moment" });
    const moment = await created.json() as { id: number };
    expect((await api(`/people/${person.id}/moments/${moment.id}`, "PUT", { title: "Updated", personId: 999, userId: other })).status).toBe(200);
    const [row] = await db.select().from(relationshipMomentsTable).where(eq(relationshipMomentsTable.id, moment.id));
    expect(row).toMatchObject({ personId: person.id, userId: owner });
    const [member] = await db.insert(familyMembersTable).values({ userId: owner, name: "Own" }).returning();
    const fm = await (await api(`/family-members/${member.id}/moments`, "POST", { date: "2026-10-12", title: "Moment" })).json() as { id: number };
    expect((await api(`/family-members/${member.id}/moments/${fm.id}`, "PUT", { title: "Updated", memberId: 999, userId: other })).status).toBe(200);
    const [stored] = await db.select().from(familyMemberMomentsTable).where(eq(familyMemberMomentsTable.id, fm.id));
    expect(stored).toMatchObject({ memberId: member.id, userId: owner });
    const workoutResponse = await api("/workouts", "POST", { title: "Own workout", date: "2026-10-12" });
    const workout = await workoutResponse.json() as { id: number };
    const blockResponse = await api(`/workouts/${workout.id}/blocks`, "POST", { name: "Walk" });
    const session = await blockResponse.json() as { blocks: Array<{ id: number; sessionId: number }> };
    const update = await api(`/workouts/${workout.id}/blocks/${session.blocks[0].id}`, "PUT", { name: "Run", sessionId: 9999, userId: other });
    expect(update.status).toBe(200);
    const result = await update.json() as { blocks: Array<{ sessionId: number }> };
    expect(result.blocks[0].sessionId).toBe(workout.id);
  });
  it("claims avatar, photos, covers, album media and life-event attachments", async () => {
    const path = `/objects/uploads/${owner}/image`;
    for (const [route, body] of [
      ["/users/me", { avatarUrl: path }], ["/people", { name: "Photo", photoUrl: path }],
      ["/family-members", { name: "Photo", photoUrl: path }], ["/memory-collections", { name: "Album", coverUrl: path }],
      ["/life-events", { title: "Event", date: "2026-10-12", category: "other", mediaUrls: [{ type: "photo", objectPath: path, name: "Photo" }] }],
    ] as const) {
      const response = await api(route, route === "/users/me" ? "PUT" : "POST", body);
      expect(response.status, await response.clone().text()).toBe(route === "/users/me" ? 200 : 201);
      expect(media.associateObjectEntity).toHaveBeenCalledWith(path, owner, undefined, "image");
    }
    const [album] = await db.insert(memoryCollectionsTable).values({ userId: owner, name: "Album" }).returning();
    expect((await api(`/memory-collections/${album.id}/items`, "POST", { mediaUrl: path, type: "photo" })).status).toBe(201);
    media.associateObjectEntity.mockRejectedValueOnce(new Error("Another user's object"));
    expect((await api("/users/me", "PUT", { avatarUrl: "/objects/foreign-avatar" })).status).toBe(400);
  });
  it("requires unsealing before any content edit and ignores forged status", async () => {
    const [letter] = await db.insert(legacyLettersTable).values({ userId: owner, title: "Letter", content: "Original", recipientName: "Family", isSealed: true, status: "sealed" }).returning();
    expect((await api(`/legacy-letters/${letter.id}`, "PUT", { content: "Changed", isSealed: false, status: "draft" })).status).toBe(409);
    expect((await api(`/legacy-letters/${letter.id}/unseal`, "POST")).status).toBe(200);
    expect((await api(`/legacy-letters/${letter.id}`, "PUT", { content: "Changed" })).status).toBe(200);
  });
  it("preserves omitted life-event media", async () => {
    const [event] = await db.insert(lifeEventsTable).values({ userId: owner, title: "Event", date: "2026-10-12", category: "other", mediaUrls: [{ type: "photo", objectPath: "/objects/keep", name: "Keep" }] }).returning();
    const response = await api(`/life-events/${event.id}`, "PUT", { title: "Renamed" });
    expect(response.status).toBe(200);
    expect((await response.json() as { mediaUrls: unknown[] }).mediaUrls).toMatchObject(event.mediaUrls);
    expect((await db.select().from(lifeEventsTable).where(eq(lifeEventsTable.id, event.id)))[0].mediaUrls).toEqual(event.mediaUrls);
  });
  it("stores normalized What's Good media and streams it without arrayBuffer()", async () => {
    const normalized = `/objects/uploads/${owner}/normalized`;
    media.associateObjectEntity.mockResolvedValueOnce(normalized);
    const response = await api("/pulse/posts", "POST", { type: "voice", mediaUrl: `/objects/uploads/${owner}/raw` });
    expect(response.status).toBe(201);
    const post = await response.json() as { id: number };
    const [row] = await db.select().from(pulsePostsTable).where(eq(pulsePostsTable.id, post.id));
    expect(row.mediaUrl).toBe(normalized);
    const result = await api(`/pulse/posts/${post.id}/media`);
    expect(result.status).toBe(200);
    expect(result.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await result.text()).toBe("streamed media");
  });
  it("scopes annual-review moment counts to the moment's own user", async () => {
    const [person] = await db.insert(peopleTable).values({ userId: owner, name: "Historical mismatch" }).returning();
    await db.insert(relationshipMomentsTable).values({ userId: other, personId: person.id, date: "2026-10-12", title: "Old corrupt row" });
    const result = await api("/review/2026");
    expect(result.status).toBe(200);
    expect(await result.text()).not.toContain("Historical mismatch");
  });
  it("does not send another user's habit notes to AI coaching", async () => {
    await db.update(usersTable).set({ aiConsentAt: new Date(), aiEnabled: true }).where(eq(usersTable.id, owner));
    const [habit] = await db.insert(habitsTable).values({ userId: other, name: "Foreign" }).returning();
    const today = getTodayDate();
    await db.insert(habitCheckinsTable).values({ habitId: habit.id, date: today, status: "great", note: "FOREIGN_SECRET_NOTE" });
    const response = await api("/anthropic/coach");
    expect(response.status).toBe(200);
    expect(JSON.stringify(ai.create.mock.calls)).not.toContain("FOREIGN_SECRET_NOTE");
  });
  it("returns 400 for invalid body/query dates and 403 for unknown Origin; native no-Origin works", async () => {
    expect((await api("/journal?date=2026-02-30")).status).toBe(400);
    expect((await api("/workouts?start=2026-02-30&end=2026-10-12")).status).toBe(400);
    expect((await api("/tasks", "POST", { title: "Bad", dueDate: "2026-02-30" })).status).toBe(400);
    expect((await api("/users/me", "GET", undefined, { Origin: "https://evil.invalid" })).status).toBe(403);
    const native = await api("/users/me");
    expect(native.status).toBe(200);
    expect(native.headers.get("x-frame-options")).toBe("DENY");
    expect(native.headers.get("referrer-policy")).toBe("no-referrer");
    expect(native.headers.get("content-security-policy")).toBeNull();
  });
  it.each(["/vault/1/upload", "/journal", "/events"])("refuses unauthenticated %s before any body arrives", async path => {
    auth.id = null;
    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": "50000000" } }, response => {
        response.resume(); resolve(response.statusCode!); request.destroy();
      });
      request.on("error", error => { if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error); });
      request.setTimeout(2000, () => { request.destroy(); reject(new Error("Server waited for body before authentication")); });
      request.flushHeaders(); // intentionally never send the body
    });
    expect(status).toBe(401);
    auth.id = "security-owner";
  });
  it("limits each authenticated user independently and returns a friendly 429", () => {
    const limit = createUserRateLimit(2);
    const next = vi.fn();
    const response = { set: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
    auth.id = "rate-owner";
    for (let i = 0; i < 3; i++) limit({} as never, response as never, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(response.status).toHaveBeenCalledWith(429);
    auth.id = "rate-other";
    limit({} as never, response as never, next);
    expect(next).toHaveBeenCalledTimes(3);
    auth.id = "security-owner";
  });
});

async function apiAs(id: string, path: string, method = "GET", body?: unknown) {
  auth.id = id;
  return fetch(base + path, { method, headers: { "Content-Type": "application/json", "x-timezone": "UTC" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
describe("Part A compatibility corrections", () => {
  it("permits an unchanged large legacy journal row only on its larger authenticated parser", async () => {
    const [row] = await db.insert(journalEntriesTable).values({ userId: owner, date: "2097-08-01", content: "x".repeat(130000) }).returning();
    expect((await api(`/journal/${row.id}`, "PUT", { content: row.content })).status).toBe(200);
    expect((await api("/events", "POST", { title: "x".repeat(130000) })).status).toBe(413);
  });
  it("preserves approximate dates and unchanged legacy documents while checking only new media", async () => {
    const old = { type: "doc" as const, objectPath: "https://legacy.invalid/scan.pdf", name: "Legacy" };
    const [event] = await db.insert(lifeEventsTable).values({ userId: owner, title: "Old", date: "2005", category: "other", mediaUrls: [old] }).returning();
    media.associateObjectEntity.mockClear();
    const edited = await api(`/life-events/${event.id}`, "PUT", { title: "Updated", date: "2005-06", mediaUrls: [old, { type: "doc", objectPath: "/objects/new-document", name: "New.pdf" }] });
    expect(edited.status, await edited.clone().text()).toBe(200);
    expect((await edited.json() as any).mediaUrls[0]).toEqual(old);
    expect(media.associateObjectEntity).toHaveBeenCalledTimes(1);
    expect(media.associateObjectEntity).toHaveBeenCalledWith("/objects/new-document", owner, undefined, "document");
    expect((await api(`/life-events/${event.id}`, "PUT", { date: "2005-02-29" })).status).toBe(400);
  });
  it("does not re-associate unchanged external avatar, photo and cover URLs", async () => {
    const url = "https://legacy.invalid/old.svg";
    await db.update(usersTable).set({ avatarUrl: url }).where(eq(usersTable.id, owner));
    const [person] = await db.insert(peopleTable).values({ userId: owner, name: "Old", photoUrl: url }).returning();
    const [member] = await db.insert(familyMembersTable).values({ userId: owner, name: "Old", photoUrl: url, notes: "x".repeat(9000) }).returning();
    const [album] = await db.insert(memoryCollectionsTable).values({ userId: owner, name: "Old", coverUrl: url }).returning();
    media.associateObjectEntity.mockClear();
    for (const [path, method, body] of [
      ["/users/me", "PUT", { name: "New", avatarUrl: url }],
      [`/people/${person.id}`, "PUT", { name: "New", photoUrl: url }],
      [`/family-members/${member.id}`, "PUT", { name: "New", photoUrl: url, notes: member.notes }],
      [`/memory-collections/${album.id}`, "PATCH", { name: "New", coverUrl: url }],
    ] as const) {
      const response = await api(path, method, body);
      expect(response.status, await response.clone().text()).toBe(200);
    }
    expect(media.associateObjectEntity).not.toHaveBeenCalled();
    expect((await db.select().from(familyMembersTable).where(eq(familyMembersTable.id, member.id)))[0].notes).toBe(member.notes);
  });
  it("aligns routing case, keeps normal memo no-op presentation and hides purge internals", async () => {
    expect((await api("/LIFE-EVENTS", "POST", { title: "Wrong case" })).status).toBe(404);
    const [memo] = await db.insert(voiceMemosTable).values({ userId: owner, title: "Memo", objectPath: "/objects/legacy" }).returning();
    const response = await api(`/voice-memos/${memo.id}`, "PATCH", { userId: other });
    expect(response.status).toBe(200);
    expect(Object.keys(await response.json() as object).sort()).toEqual(["id", "title", "objectPath", "durationSeconds", "recordedAt", "playbackUrl"].sort());
    await db.update(usersTable).set({ isOwner: true }).where(eq(usersTable.id, owner));
    try {
      const purge = await api("/admin/purge-cache", "POST", {});
      expect(purge.status).toBe(502);
      const text = await purge.text();
      expect(text).not.toContain("PRIVATE_PROVIDER_ERROR");
      expect(text).toContain("Something went wrong.");
    } finally { await db.update(usersTable).set({ isOwner: false }).where(eq(usersTable.id, owner)); }
  });
  it("uses Express client-IP and ignores arbitrary forwarded headers in limiter policy", () => {
    const limit = createSignedOutRateLimit(2);
    auth.id = null;
    const next = vi.fn(), json = vi.fn(), response = { set: vi.fn(), status: vi.fn().mockReturnThis(), json };
    for (const spoof of ["one", "two", "three"]) limit({ path: "/users/me", ip: "198.51.100.1", socket: { remoteAddress: spoof }, headers: { "x-forwarded-for": spoof } } as any, response as any, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(response.status).toHaveBeenCalledWith(429);
    auth.id = "security-owner";
    expect(app.get("trust proxy")).toBe(1);
  });
  it("passes the caller ID into all six single-item media delete paths", async () => {
    const path = "/objects/foreign-legacy";
    const [message] = await db.insert(messagesTable).values({ userId: owner, title: "Delete", audioUrl: path, unlockDate: new Date("2099-01-01") }).returning();
    const [letter] = await db.insert(legacyLettersTable).values({ userId: owner, title: "Delete", recipientName: "A", mediaUrl: path }).returning();
    await db.insert(storyAnswersTable).values({ userId: owner, chapterId: "delete", promptId: "delete", audioUrl: path });
    const [life] = await db.insert(lifeEventsTable).values({ userId: owner, title: "Delete", date: "2005", category: "other", mediaUrls: [{ type: "doc", name: "Old", objectPath: path }] }).returning();
    const [memo] = await db.insert(voiceMemosTable).values({ userId: owner, title: "Delete", objectPath: path }).returning();
    const [post] = await db.insert(pulsePostsTable).values({ userId: owner, type: "photo", mediaUrl: path }).returning();
    media.deleteObjectEntityFile.mockClear();
    for (const url of [`/messages/${message.id}`, `/legacy-letters/${letter.id}`, "/story-answers/delete/delete", `/life-events/${life.id}`, `/voice-memos/${memo.id}`, `/pulse/posts/${post.id}`]) expect((await api(url, "DELETE")).status).toBeLessThan(300);
    expect(media.deleteObjectEntityFile).toHaveBeenCalledTimes(6);
    for (const call of media.deleteObjectEntityFile.mock.calls as unknown as unknown[][]) expect(call).toEqual([path, owner]);
  });
});

describe("Part B real database invariants", () => {
  it("erases owned habit archive rows before losing their owner mapping, without touching another user's", async () => {
    const [mine] = await db.insert(habitsTable).values({ userId: owner, name: "Erase archive" }).returning();
    const [theirs] = await db.insert(habitsTable).values({ userId: other, name: "Keep archive" }).returning();
    const run = `erase-habit-test-${owner}`;
    try {
      await db.insert(cleanupArchiveTable).values([mine, theirs].map(h => ({ sourceTable: "habit_checkins", originalRow: { habit_id: h.id }, reason: "test", cleanupRunId: run })));
      await api(`/habits/${theirs.id}`, "DELETE");
      expect((await db.select().from(cleanupArchiveTable).where(eq(cleanupArchiveTable.cleanupRunId, run)))).toHaveLength(2);
      await api(`/habits/${mine.id}`, "DELETE");
      const kept = await db.select().from(cleanupArchiveTable).where(eq(cleanupArchiveTable.cleanupRunId, run));
      expect(kept).toHaveLength(1);
      expect(kept[0].originalRow.habit_id).toBe(theirs.id);
    } finally { await db.delete(cleanupArchiveTable).where(eq(cleanupArchiveTable.cleanupRunId, run)); }
  });
  it("skips corrupt legacy reminders without losing a valid reminder", async () => {
    const today = getTodayDate();
    await db.insert(peopleTable).values({ userId: owner, name: "Reminder", birthday: "2000-02-29", customReminders: [null, { date: "02-30", label: "Bad" }, { date: today.slice(5), label: "Valid" }] as any });
    const response = await api("/people/reminders");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Valid");
  });
  it("makes slot retries idempotent, refuses a fourth slot and protects past days", async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, () => api("/intentions", "POST", { text: "Retry", date: "2098-01-02", order: 0 })));
    expect(responses.every(r => [200, 201].includes(r.status))).toBe(true);
    expect(new Set(await Promise.all(responses.map(async r => (await r.json() as any).id))).size).toBe(1);
    for (const order of [1, 2]) expect((await api("/intentions", "POST", { text: "Next", date: "2098-01-02", order })).status).toBe(201);
    expect((await api("/intentions", "POST", { text: "Fourth", date: "2098-01-02", order: 3 })).status).toBe(409);
    const [past] = await db.insert(intentionsTable).values({ userId: owner, text: "Past", date: "2020-01-02", order: 0 }).returning();
    expect((await api(`/intentions/${past.id}`, "PUT", { isCompleted: true })).status).toBe(409);
    expect((await api(`/intentions/${past.id}`, "PUT", { userId: other })).status).toBe(409);
    expect((await api(`/intentions/${past.id}`, "DELETE")).status).toBe(409);
    await expect(db.insert(intentionsTable).values({ userId: owner, date: "2020-01-02", order: 0, text: "Duplicate" })).rejects.toThrow();
  });
  it("preserves mood, supports undo and derives habit streaks even when stored columns are wrong", async () => {
    const today = getTodayDate(), previous = new Date(`${today}T12:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 1);
    const [habit] = await db.insert(habitsTable).values({ userId: owner, name: "Derived", currentStreak: 999, longestStreak: 999 }).returning();
    await db.insert(habitCheckinsTable).values({ habitId: habit.id, date: previous.toISOString().slice(0, 10), status: "okay" });
    const first = await api(`/habits/${habit.id}/checkin`, "POST", { status: "great" });
    const id = (await first.json() as any).id;
    const retry = await api(`/habits/${habit.id}/checkin`, "POST", { status: "great" });
    expect(await retry.json()).toMatchObject({ id, status: "great" });
    const list = await (await api("/habits")).json() as any[];
    expect(list.find(h => h.id === habit.id)).toMatchObject({ currentStreak: 2, longestStreak: 2, todayStatus: "great" });
    const dashboard = await (await api("/dashboard")).json() as any;
    expect(dashboard.todayHabits.find((h: any) => h.id === habit.id).currentStreak).toBe(2);
    expect((await api(`/habits/${habit.id}/checkin`, "DELETE")).status).toBe(200);
    const undone = await (await api("/habits")).json() as any[];
    expect(undone.find(h => h.id === habit.id)).toMatchObject({ checkedInToday: false, currentStreak: 1 });
    const recheck = await api(`/habits/${habit.id}/checkin`, "POST", { status: "struggling" });
    expect(await recheck.json()).toMatchObject({ status: "struggling" });
  });
  it("upserts one gratitude entry and deterministically selects the newest journal entry", async () => {
    const first = await (await api("/gratitude", "POST", { date: "2097-01-01", item1: "First" })).json() as any;
    const second = await (await api("/gratitude", "POST", { date: "2097-01-01", item1: "Latest" })).json() as any;
    expect(second).toMatchObject({ id: first.id, item1: "Latest" });
    expect((await db.select().from(gratitudeEntriesTable).where(and(eq(gratitudeEntriesTable.userId, owner), eq(gratitudeEntriesTable.date, "2097-01-01"))))).toHaveLength(1);
    const date = getTodayDate();
    const rows = await db.insert(journalEntriesTable).values([{ userId: owner, date, content: "First", createdAt: new Date("2026-01-01") }, { userId: owner, date, content: "Second", createdAt: new Date("2026-01-01") }]).returning();
    expect(await (await api("/journal/today")).json()).toMatchObject({ id: rows[1].id, content: "Second" });
  });
  it("stores completion instants and uses journal dates and local-year boundaries in reviews", async () => {
    const goal = await (await api("/goals", "POST", { title: "Completion", progress: 99 })).json() as any;
    const finished = await (await api(`/goals/${goal.id}`, "PUT", { progress: 100 })).json() as any;
    expect(finished.completedAt).toBeTruthy();
    const cleared = await (await api(`/goals/${goal.id}`, "PUT", { progress: 90 })).json() as any;
    expect(cleared).toMatchObject({ completedAt: null, isCompleted: false });
    await db.insert(goalsTable).values({ userId: owner, title: "Boundary", progress: 100, isCompleted: true, completedAt: new Date("2027-01-01T02:00:00Z") });
    await db.insert(journalEntriesTable).values({ userId: owner, date: "2026-12-31", content: "specialword specialword", createdAt: new Date("2027-05-01") });
    const review = await (await api("/review/2026", "GET", undefined, { "x-timezone": "America/Los_Angeles" })).json() as any;
    expect(review.numbers.goalsCompleted).toBe(1);
    expect(review.growth.journalEntries).toBeGreaterThan(0);
    expect(review.growth.wordCount).toBeGreaterThanOrEqual(2);
    expect(review.topWord).toBe("specialword");
  });
  it("keeps independent RSVPs, counts maybe and rejects locked events", async () => {
    const [third] = await db.insert(usersTable).values({ clerkId: "phase2-third", email: "phase2-third@test.invalid", name: "Third" }).returning();
    try {
      await db.insert(peopleTable).values([{ userId: owner, name: "Other RSVP", linkedUserId: other, isCircle: true }, { userId: third.id, name: "Other RSVP", linkedUserId: other, isCircle: true }]);
      const [event] = await db.insert(communityCalendarTable).values({ userId: other, title: "RSVP", startDate: getTodayDate(), windowType: "open" }).returning();
      expect((await api(`/community/${event.id}/respond`, "POST", { status: "confirmed" })).status).toBe(200);
      expect((await apiAs("phase2-third", `/community/${event.id}/respond`, "POST", { status: "maybe" })).status).toBe(200);
      const own = await (await api(`/community/${event.id}`)).json() as any;
      expect(own).toMatchObject({ status: "confirmed", ownResponse: "confirmed", rsvpCounts: { confirmed: 1, maybe: 1, declined: 0 } });
      const otherView = await (await apiAs("phase2-third", `/community/${event.id}`)).json() as any;
      expect(otherView).toMatchObject({ status: "pending", ownResponse: "maybe" });
      await db.update(communityCalendarTable).set({ windowType: "locked" }).where(eq(communityCalendarTable.id, event.id));
      expect((await api(`/community/${event.id}/respond`, "POST", { status: "declined" })).status).toBe(409);
      const [stored] = await db.select().from(communityCalendarTable).where(eq(communityCalendarTable.id, event.id));
      expect(stored.status).toBe("open");
    } finally { await db.delete(usersTable).where(eq(usersTable.id, third.id)); auth.id = "security-owner"; }
  });
  it("enforces bilateral blocks for posts, media and reactions; stores new and legacy reports", async () => {
    await db.insert(peopleTable).values([{ userId: owner, name: "Other Pulse", linkedUserId: other, isCircle: true }, { userId: other, name: "Owner Pulse", linkedUserId: owner, isCircle: true }]);
    const mine = await (await api("/pulse/posts", "POST", { type: "text", content: "Own", isPersistent: true })).json() as any;
    const theirs = await (await apiAs("security-other", "/pulse/posts", "POST", { type: "photo", mediaUrl: "/objects/report-photo", isPersistent: true })).json() as any;
    expect((await apiAs("security-other", `/pulse/posts/${mine.id}/react`, "PUT", { type: "love" })).status).toBe(200);
    expect((await api(`/pulse/posts/${theirs.id}/react`, "PUT", { type: "fire" })).status).toBe(200);
    expect((await api(`/pulse/posts/${theirs.id}/report`, "POST", { reason: "Please review" })).status).toBe(201);
    expect((await api("/feedback", "POST", { type: "bug", title: "Report post", details: "Legacy reporting remains available", appArea: "What's Good" })).status).toBe(201);
    expect((await api(`/pulse/blocks/${other}`, "POST", {})).status).toBe(200);
    const feed = await (await api("/pulse/feed")).json() as any[];
    expect(feed.some(p => p.id === theirs.id)).toBe(false);
    expect(feed.find(p => p.id === mine.id).reactions.love).toBe(0);
    expect((await api(`/pulse/posts/${theirs.id}/media`)).status).toBe(404);
    const reverse = await (await apiAs("security-other", "/pulse/feed")).json() as any[];
    expect(reverse.some(p => p.id === mine.id)).toBe(false);
    expect(reverse.find(p => p.id === theirs.id).reactions.fire).toBe(0);
    expect((await api("/pulse/blocks")).status).toBe(200);
    expect((await api("/feedback/reports")).status).toBe(403);
    await db.update(usersTable).set({ isOwner: true }).where(eq(usersTable.id, owner));
    try {
      const reports = await (await api("/feedback/reports")).json() as any[];
      expect(reports.some(r => r.postId === theirs.id && r.reason === "Please review")).toBe(true);
    } finally { await db.update(usersTable).set({ isOwner: false }).where(eq(usersTable.id, owner)); }
    expect((await api(`/pulse/blocks/${other}`, "DELETE")).status).toBe(200);
    expect((await (await api("/pulse/feed")).json() as any[]).some(p => p.id === theirs.id)).toBe(true);
  });
});
