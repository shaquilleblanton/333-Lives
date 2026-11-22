import { db } from "@workspace/db";
import * as s from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
import { parseIntParam } from "./params";
import { decryptVaultText } from "./vaultCrypto";

const tables = {
  intentions: s.intentionsTable, habits: s.habitsTable, goals: s.goalsTable,
  events: s.eventsTable, gratitude: s.gratitudeEntriesTable, journal: s.journalEntriesTable,
  affirmations: s.affirmationsTable, people: s.peopleTable, "family-members": s.familyMembersTable,
  "legacy-letters": s.legacyLettersTable, community: s.communityCalendarTable,
  workouts: s.workoutSessionsTable, "life-events": s.lifeEventsTable, "voice-memos": s.voiceMemosTable,
  "memory-collections": s.memoryCollectionsTable, tasks: s.tasksTable, vault: s.vaultItemsTable,
  "vault-contacts": s.vaultContactsTable, feedback: s.feedbackTable,
};

/** Lookups are always scoped, including legacy-value exemptions. */
export async function editableRecord(path: string, userId: number): Promise<Record<string, unknown> | undefined> {
  const parts = path.replace(/\/+$/, "").split("/").filter(Boolean);
  if (path === "/users/me") {
    return (await db.select().from(s.usersTable).where(eq(s.usersTable.id, userId)).limit(1))[0];
  }
  const table = tables[parts[0] as keyof typeof tables];
  if (table && parts.length === 2) {
    const row = (await db.select().from(table)
      .where(and(eq(table.id, parseIntParam(parts[1])), eq(table.userId, userId))).limit(1))[0];
    return row && parts[0] === "vault" ? { ...row, content: decryptVaultText((row as typeof s.vaultItemsTable.$inferSelect).content) } : row;
  }
  if (parts[0] === "story-answers" && parts.length === 3) return (await db.select().from(s.storyAnswersTable)
    .where(and(eq(s.storyAnswersTable.userId, userId), eq(s.storyAnswersTable.chapterId, parts[1]), eq(s.storyAnswersTable.promptId, parts[2]))).limit(1))[0];
  if (parts.length === 4 && parts[2] === "moments") {
    const child = parts[0] === "people" ? s.relationshipMomentsTable : parts[0] === "family-members" ? s.familyMemberMomentsTable : null;
    if (child) return (await db.select().from(child).where(and(eq(child.id, parseIntParam(parts[3])), eq(child.userId, userId))).limit(1))[0];
  }
  if (parts.length === 4 && parts[0] === "memory-collections" && parts[2] === "items") {
    const [result] = await db.select({ row: s.collectionItemsTable }).from(s.collectionItemsTable)
      .innerJoin(s.memoryCollectionsTable, eq(s.memoryCollectionsTable.id, s.collectionItemsTable.collectionId))
      .where(and(eq(s.collectionItemsTable.id, parseIntParam(parts[3])), eq(s.collectionItemsTable.collectionId, parseIntParam(parts[1])), eq(s.memoryCollectionsTable.userId, userId))).limit(1);
    return result?.row;
  }
  if (parts.length === 4 && parts[0] === "workouts" && parts[2] === "blocks" && parts[3] !== "reorder") {
    const [result] = await db.select({ row: s.workoutBlocksTable }).from(s.workoutBlocksTable)
      .innerJoin(s.workoutSessionsTable, eq(s.workoutSessionsTable.id, s.workoutBlocksTable.sessionId))
      .where(and(eq(s.workoutBlocksTable.id, parseIntParam(parts[3])), eq(s.workoutBlocksTable.sessionId, parseIntParam(parts[1])), eq(s.workoutSessionsTable.userId, userId))).limit(1);
    return result?.row;
  }
  return undefined;
}
