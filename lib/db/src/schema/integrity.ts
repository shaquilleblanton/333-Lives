import { pgTable, serial, text, integer, timestamp, jsonb, unique, index, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { usersTable } from "./users";
import { communityCalendarTable } from "./community";
import { pulsePostsTable } from "./pulse";

/** An application cleanup audit journal, not a second copy of the database. */
export const cleanupArchiveTable = pgTable("cleanup_archive", {
  id: serial("id").primaryKey(),
  sourceTable: text("source_table").notNull(),
  originalRow: jsonb("original_row").$type<Record<string, unknown>>().notNull(),
  reason: text("reason").notNull(),
  removedAt: timestamp("removed_at", { withTimezone: true }).notNull().defaultNow(),
  cleanupRunId: text("cleanup_run_id").notNull(),
}, t => [index("cleanup_archive_run_idx").on(t.cleanupRunId)]);

export const communityRsvpsTable = pgTable("community_rsvps", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").notNull().references(() => communityCalendarTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  unique("community_rsvps_event_user_unique").on(t.eventId, t.userId),
  index("community_rsvps_user_idx").on(t.userId),
  check("community_rsvps_status_check", sql`${t.status} in ('confirmed','maybe','declined','pending')`),
]);

export const pulseBlocksTable = pgTable("pulse_blocks", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  blockedUserId: integer("blocked_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  unique("pulse_blocks_user_blocked_unique").on(t.userId, t.blockedUserId),
  index("pulse_blocks_blocked_idx").on(t.blockedUserId),
  check("pulse_blocks_not_self", sql`${t.userId} <> ${t.blockedUserId}`),
]);

export const pulseReportsTable = pgTable("pulse_reports", {
  id: serial("id").primaryKey(),
  postId: integer("post_id").references(() => pulsePostsTable.id, { onDelete: "set null" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  postSnapshot: jsonb("post_snapshot").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("pulse_reports_user_idx").on(t.userId), index("pulse_reports_post_idx").on(t.postId)]);
