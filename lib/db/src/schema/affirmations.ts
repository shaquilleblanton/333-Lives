import { pgTable, serial, text, integer, boolean, timestamp, date, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const affirmationsTable = pgTable("affirmations", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  date: date("date").notNull(),
  isFavorited: boolean("is_favorited").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [index("affirmations_user_date_idx").on(t.userId, t.date)]);

export const insertAffirmationSchema = createInsertSchema(affirmationsTable).omit({ id: true, createdAt: true });
export const updateAffirmationSchema = insertAffirmationSchema.pick({ text: true, date: true, isFavorited: true }).partial();
export type InsertAffirmation = z.infer<typeof insertAffirmationSchema>;
export type Affirmation = typeof affirmationsTable.$inferSelect;
