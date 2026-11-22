import { pgTable, serial, text, integer, boolean, timestamp, date, unique, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { integrityConstraints } from "./integrity-stage";

export const intentionsTable = pgTable("intentions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  date: date("date").notNull(),
  isCompleted: boolean("is_completed").notNull().default(false),
  order: integer("order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => integrityConstraints ? [unique("intentions_user_date_order_unique").on(t.userId, t.date, t.order), check("intentions_order_check", sql`${t.order} between 0 and 2`)] : []);

export const insertIntentionSchema = createInsertSchema(intentionsTable).omit({ id: true, createdAt: true, isCompleted: true });
export const updateIntentionSchema = insertIntentionSchema.pick({ text: true, order: true }).partial().extend({ isCompleted: z.boolean().optional() });
export type InsertIntention = z.infer<typeof insertIntentionSchema>;
export type Intention = typeof intentionsTable.$inferSelect;
