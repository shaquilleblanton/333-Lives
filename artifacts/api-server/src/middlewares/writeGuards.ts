import type { RequestHandler } from "express";
import { db } from "@workspace/db";
import { familyMembersTable, peopleTable, usersTable } from "@workspace/db/schema";
import {
  intentionsTable, habitsTable, goalsTable, eventsTable, gratitudeEntriesTable,
  journalEntriesTable, affirmationsTable, legacyLettersTable, communityCalendarTable,
  workoutSessionsTable, lifeEventsTable, voiceMemosTable, memoryCollectionsTable,
  tasksTable, vaultItemsTable, vaultContactsTable,
} from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
import { getUserId } from "./auth";
import { HttpError, parseIntParam } from "../lib/params";
import { ObjectStorageService } from "../lib/objectStorage";
import type { MediaKind } from "../lib/mediaTypes";
import { isDeepStrictEqual } from "node:util";
import { getTodayDate } from "../lib/date";
import { MediaAttachmentSchema } from "@workspace/db/schema";

const storage = new ObjectStorageService();
const editableRows = {
  intentions: intentionsTable, habits: habitsTable, goals: goalsTable, events: eventsTable,
  gratitude: gratitudeEntriesTable, journal: journalEntriesTable, affirmations: affirmationsTable,
  "legacy-letters": legacyLettersTable, people: peopleTable, "family-members": familyMembersTable,
  community: communityCalendarTable, workouts: workoutSessionsTable, "life-events": lifeEventsTable,
  "voice-memos": voiceMemosTable, "memory-collections": memoryCollectionsTable,
  tasks: tasksTable, vault: vaultItemsTable, "vault-contacts": vaultContactsTable,
};

/** Parent authorization is independent of the child row's userId. */
export const writeGuards: RequestHandler = async (req, res, next) => {
  try {
    if (!["POST", "PUT", "PATCH"].includes(req.method)) return next();
    const path = req.path.replace(/\/+$/, "");
    const userId = getUserId(req);
    if (/^\/intentions\/[^/]+$/.test(path) && res.locals.previousRow?.date < getTodayDate(req)) throw new HttpError(409, "Past days are read-only. Set an intention for today instead.");
    // A legacy full-row edit containing only stripped fields is a successful
    // no-op, not an empty SQL UPDATE (which Drizzle rejects).
    if (["PUT", "PATCH"].includes(req.method) && Object.keys(req.body ?? {}).length === 0) {
      const parts = path.split("/").filter(Boolean);
      if (path === "/users/me") {
        const [row] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
        if (!row) throw new HttpError(404, "User not found");
        res.json(row); return;
      }
      const table = editableRows[parts[0] as keyof typeof editableRows];
      // These handlers already make safe metadata-only writes and preserve
      // custom response presenters (workout blocks / calendar privacy).
      if (table && parts.length === 2 && !["workouts", "community", "habits"].includes(parts[0])) {
        const id = parseIntParam(parts[1]);
        const [row] = await db.select().from(table).where(and(eq(table.id, id), eq(table.userId, userId))).limit(1);
        if (!row) throw new HttpError(404, "Item not found");
        if (parts[0] === "voice-memos") {
          const memo = row as typeof voiceMemosTable.$inferSelect;
          res.json({ id: memo.id, title: memo.title, objectPath: memo.objectPath, durationSeconds: memo.durationSeconds, recordedAt: memo.recordedAt.toISOString() }); return;
        }
        res.json(row); return;
      }
    }
    const person = path.match(/^\/people\/([^/]+)\/moments(?:\/|$)/);
    const member = path.match(/^\/family-members\/([^/]+)\/moments(?:\/|$)/);
    if (person || member || (req.method === "POST" && path === "/memory-collections" && req.body?.personId != null)) {
      const table = member ? familyMembersTable : peopleTable;
      const id = parseIntParam(person?.[1] ?? member?.[1] ?? String(req.body.personId));
      const rows = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id), eq(table.userId, userId))).limit(1);
      if (!rows.length) throw new HttpError(404, "Parent not found");
    }
    if (/^\/people\/[^/]+\/circle-link$/.test(path) && req.body?.linkedUserId != null) {
      const id = parseIntParam(String(req.body.linkedUserId));
      const rows = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, id)).limit(1);
      if (!rows.length) throw new HttpError(400, "Linked user not found");
    }
    const media: Array<[string, MediaKind]> = [];
    if (path === "/users/me") media.push(["avatarUrl", "image"]);
    if (/^\/(?:people|family-members)(?:\/[^/]+)?$/.test(path)) media.push(["photoUrl", "image"]);
    if (/^\/memory-collections(?:\/[^/]+)?$/.test(path)) media.push(["coverUrl", "image"]);
    if (/^\/memory-collections\/[^/]+\/items$/.test(path) && !req.body?.vaultItemId) media.push(["mediaUrl", req.body?.type === "voice" ? "audio" : "image"]);
    if (path === "/pulse/posts") media.push(["mediaUrl", req.body?.type === "voice" ? "audio" : "image"]);
    if (path === "/voice-memos") media.push(["objectPath", "audio"]);
    if (path.startsWith("/story-answers/")) media.push(["audioUrl", "audio"]);
    if (path === "/messages") media.push(["audioUrl", req.body?.type === "video" ? "video" : "audio"]);
    try {
      for (const [field, kind] of media) {
        if (req.body?.[field]) req.body[field] = await storage.associateObjectEntity(
          req.body[field], userId, undefined, kind,
        );
      }
      if (/^\/life-events(?:\/[^/]+)?$/.test(path) && Object.hasOwn(req.body ?? {}, "mediaUrls")) {
        if (!Array.isArray(req.body.mediaUrls)) throw new Error("Invalid attachments");
        if (req.body.mediaUrls.length > 10) throw new Error("Too many attachments");
        for (const media of req.body.mediaUrls) {
          const stored = (res.locals.previousRow?.mediaUrls ?? []) as unknown[];
          if (stored.some(old => isDeepStrictEqual(old, media))) continue;
          if (!MediaAttachmentSchema.safeParse(media).success) throw new Error("Invalid attachment");
          if (!media || !["photo", "voice", "doc"].includes(media.type)) throw new Error("Unsupported attachment type");
          media.objectPath = await storage.associateObjectEntity(media.objectPath, userId, undefined, media.type === "voice" ? "audio" : media.type === "doc" ? "document" : "image");
        }
      }
    } catch { throw new HttpError(400, "Uploaded media is invalid, unsupported, or belongs to another user"); }
    next();
  } catch (err) { next(err); }
};
