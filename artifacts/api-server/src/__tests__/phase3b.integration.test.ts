import http from "node:http";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
const identity = vi.hoisted(() => ({ clerkId: null as string | null }));
vi.mock("@clerk/express", () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  getAuth: () => ({ userId: identity.clerkId }),
  clerkClient: { users: { getUser: vi.fn() } },
}));
vi.mock("pino-http", () => ({ default: () => (req: { log?: unknown }, _res: unknown, next: () => void) => {
  req.log = { warn: vi.fn(), error: vi.fn() }; next();
} }));
vi.mock("../lib/objectStorage", () => ({
  ObjectNotFoundError: class extends Error {},
  ObjectStorageService: vi.fn(function () { return {
    associateObjectEntity: async (path: string) => path,
    getObjectEntityFile: async (path: string) => ({
      getMetadata: async () => [{ contentType: "audio/mp4", size: 14, metadata: {
        "custom:aclPolicy": JSON.stringify({ owner: path.split("/")[3], visibility: "private" }),
      } }],
      createReadStream: () => Readable.from([Buffer.from("safe recording")]),
    }),
    canAccessObjectEntity: async () => true,
    deleteObjectEntityFile: async () => {},
    searchPublicObject: async () => null,
  }; }),
}));
import { db } from "@workspace/db";
import { habitsTable, messagesTable, legacyLettersTable, usersTable } from "@workspace/db/schema";
import { inArray } from "drizzle-orm";
import app from "../app";

const clerkIds = [`phase3b-${randomUUID()}`, `phase3b-other-${randomUUID()}`];
const users: number[] = [];
type RecordingMessage = { id: number; audioUrl: string | null; audioAccessUrl: string | null; passcodeHash?: string };
let server: http.Server, base: string, habitId: number, originalCheckin: { id: number; date: string };
async function api(path: string, method = "GET", body?: unknown, caller: string | null = clerkIds[0]) {
  identity.clerkId = caller;
  return fetch(`${base}${path.startsWith("/api/") ? path.slice(4) : path}`, {
    method, headers: { "Content-Type": "application/json", "x-timezone": "Pacific/Kiritimati" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "phase3b-test-media-capabilities-only");
  for (const clerkId of clerkIds) {
    const [row] = await db.insert(usersTable).values({ clerkId, name: "Phase3B test", email: `${clerkId}@test.invalid` }).returning();
    users.push(row.id);
  }
  server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
afterAll(async () => {
  if (users.length) {
    await db.delete(habitsTable).where(inArray(habitsTable.userId, users));
    await db.delete(messagesTable).where(inArray(messagesTable.userId, users));
    await db.delete(legacyLettersTable).where(inArray(legacyLettersTable.userId, users));
    await db.delete(usersTable).where(inArray(usersTable.id, users));
  }
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  vi.unstubAllEnvs();
});
describe.sequential("Phase3B small compatibility endpoints", () => {
  it("issues owner-only signed links for persisted legacy recordings", async () => {
    const response = await api("/legacy-letters", "POST", {
      title: "Legacy recording", content: "", recipientName: "Future reader", triggerType: "manual",
      mediaType: "voice", mediaUrl: `/objects/uploads/${users[0]}/letter-audio.m4a`,
    });
    expect(response.status).toBe(201);
    const letter = await response.json() as { id: number; mediaAccessUrl: string };
    expect(letter.mediaAccessUrl).toContain("/api/media/stream?token=");
    expect(await (await api(letter.mediaAccessUrl, "GET", undefined, null)).text()).toBe("safe recording");
    expect((await api("/media/access", "POST", { resource: "legacy-letter", id: letter.id }, clerkIds[1])).status).toBe(403);
    expect((await api("/media/access", "POST", { resource: "legacy-letter", id: letter.id })).status).toBe(200);
  });
  it("changes an existing mood atomically, without moving or replacing its check-in", async () => {
    const habit = await (await api("/habits", "POST", { name: "Phase3B habit" })).json() as { id: number };
    habitId = habit.id;
    originalCheckin = await (await api(`/habits/${habitId}/checkin`, "POST", { status: "great", note: "Keep this note" })).json() as { id: number; date: string };
    const response = await api(`/habits/${habitId}/checkin`, "PATCH", {
      status: "okay", userId: users[1], habitId: 999, date: "2001-01-01", note: "Must be stripped",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: originalCheckin.id, habitId, date: originalCheckin.date, status: "okay", note: "Keep this note" });
    const retried = await (await api(`/habits/${habitId}/checkin`, "POST", { status: "great" })).json();
    expect(retried).toMatchObject({ id: originalCheckin.id, status: "okay" });
  });
  it("requires ownership, authentication, a valid mood and an existing today's row", async () => {
    expect((await api(`/habits/${habitId}/checkin`, "PATCH", { status: "great" }, clerkIds[1])).status).toBe(404);
    expect((await api(`/habits/${habitId}/checkin`, "PATCH", { status: "great" }, null)).status).toBe(401);
    expect((await api(`/habits/${habitId}/checkin`, "PATCH", { status: "invalid" })).status).toBe(400);
    expect((await api(`/habits/${habitId}/checkin`, "PATCH", {})).status).toBe(400);
    const emptyHabit = await (await api("/habits", "POST", { name: "Not checked" })).json() as { id: number };
    expect((await api(`/habits/${emptyHabit.id}/checkin`, "PATCH", { status: "great" })).status).toBe(409);
  });
  it("streams old non-passcode recordings through an owner-issued signed link", async () => {
    const response = await api("/messages", "POST", {
      title: "Old audio", type: "audio", unlockDate: "2020-01-01", audioUrl: `/objects/uploads/${users[0]}/audio.m4a`,
    });
    expect(response.status).toBe(201);
    const message = await response.json() as RecordingMessage;
    expect(message.audioAccessUrl).toContain("/api/media/stream?token=");
    const stream = await api(message.audioAccessUrl!, "GET", undefined, null);
    expect(stream.status).toBe(200);
    expect(stream.headers.get("content-type")).toContain("audio/mp4");
    expect(stream.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await stream.text()).toBe("safe recording");
    expect((await api("/media/access", "POST", { resource: "message", id: message.id }, clerkIds[1])).status).toBe(403);
    expect((await api("/media/access", "POST", { resource: "message", id: message.id })).status).toBe(200);
  });
  it("never issues a recording link for a future-sealed message, even with an injected grant", async () => {
    const message = await (await api("/messages", "POST", {
      title: "Not yet", type: "video", unlockDate: "2100-01-01", audioUrl: `/objects/uploads/${users[0]}/video.mp4`,
    })).json() as RecordingMessage;
    expect(message.audioUrl).toBeNull(); expect(message.audioAccessUrl).toBeNull();
    expect((await api("/media/access", "POST", { resource: "message", id: message.id, unlockedMessage: true })).status).toBe(403);
  });
  it("requires the passcode to issue a short-lived recording capability, never generic remint", async () => {
    const message = await (await api("/messages", "POST", {
      title: "Passcode audio", type: "audio", unlockDate: "2020-01-01", passcode: "test-passcode",
      audioUrl: `/objects/uploads/${users[0]}/protected-audio.m4a`,
    })).json() as RecordingMessage;
    expect(message.audioAccessUrl).toBeNull();
    expect((await api("/media/access", "POST", { resource: "message", id: message.id, unlockedMessage: true })).status).toBe(403);
    expect((await api(`/messages/${message.id}/unlock`, "POST", { passcode: "wrong-passcode" })).status).toBe(401);
    const unlocked = await api(`/messages/${message.id}/unlock`, "POST", { passcode: "test-passcode" });
    expect(unlocked.status).toBe(200);
    const { audioAccessUrl } = await unlocked.json() as { audioAccessUrl: string };
    expect((await api(audioAccessUrl, "HEAD", undefined, null)).status).toBe(200);
    expect(await (await api(audioAccessUrl, "GET", undefined, null)).text()).toBe("safe recording");
    const list = await (await api("/messages")).json() as RecordingMessage[];
    const sealed = list.find(row => row.id === message.id)!;
    expect(sealed.audioAccessUrl).toBeNull(); expect(sealed.audioUrl).toBeNull();
    expect(sealed.passcodeHash).toBeUndefined();
    expect((await api(`${audioAccessUrl}corrupt`, "GET", undefined, null)).status).toBe(403);
  });
});
