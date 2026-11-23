import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
export const mediaUploadsTable = pgTable("media_uploads", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  objectPath: text("object_path").notNull().unique(),
  contentType: text("content_type").notNull(),
  declaredSize: integer("declared_size").notNull(),
  maxSize: integer("max_size").notNull(),
  feature: text("feature").notNull(),
  attachedAt: timestamp("attached_at", { withTimezone: true }),
  cleanupClaimedAt: timestamp("cleanup_claimed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("media_uploads_user_idx").on(t.userId)]);
