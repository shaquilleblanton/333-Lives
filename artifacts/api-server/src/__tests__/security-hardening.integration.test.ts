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
import { db } from "@workspace/db";
import {
  usersTable, habitsTable, intentionsTable, messagesTable, legacyLettersTable,
  familyMembersTable, relationshipMomentsTable, familyMemberMomentsTable, peopleTable,
  memoryCollectionsTable, collectionItemsTable, lifeEventsTable, pulsePostsTable, habitCheckinsTable,
} from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";
import app from "../app";
import { createUserRateLimit } from "../middlewares/security";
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
  it.each([
    ["/intentions", { text: "Intention", date: "2026-10-12" }, { text: "Edited", date: "invalid" }],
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
      expect(stored.date).toBe("2026-10-12");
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
    expect((await api("/users/me", "PUT", { avatarUrl: path })).status).toBe(400);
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
    expect((await response.json() as { mediaUrls: unknown }).mediaUrls).toEqual(event.mediaUrls);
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
  it("refuses an unauthenticated JSON vault upload before any body arrives", async () => {
    auth.id = null;
    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request(`${base}/vault/1/upload`, { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": "50000000" } }, response => {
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
