import { pgTable, serial, text, integer, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const messagesTable = pgTable("messages", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  content: text("content"),
  audioUrl: text("audio_url"),
  type: text("type", { enum: ["text", "audio", "video"] }).notNull().default("text"),
  unlockDate: timestamp("unlock_date").notNull(),
  isUnlocked: boolean("is_unlocked").notNull().default(false),
  passcodeHash: text("passcode_hash"),
  recipientName: text("recipient_name"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [index("messages_user_idx").on(t.userId)]);

export const insertMessageSchema = createInsertSchema(messagesTable).omit({
  id: true,
  createdAt: true,
  isUnlocked: true,
  passcodeHash: true,
});
export const updateMessageSchema = insertMessageSchema.pick({ title: true, content: true, audioUrl: true, type: true, unlockDate: true, recipientName: true }).partial();
export type InsertMessage = z.infer<typeof insertMessageSchema>;
export type Message = typeof messagesTable.$inferSelect;
