import { pgTable, serial, text, integer, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const eventsTable = pgTable("events", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  type: text("type", { enum: ["event", "medication", "routine"] }).notNull().default("event"),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time"),
  isRecurring: boolean("is_recurring").notNull().default(false),
  recurringPattern: text("recurring_pattern"),
  windowType: text("window_type", {
    enum: ["open", "locked", "scheduled", "private"],
  }).notNull().default("scheduled"),
  color: text("color"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [index("events_user_start_idx").on(t.userId, t.startTime)]);

export const insertEventSchema = createInsertSchema(eventsTable).omit({ id: true, createdAt: true });
export const updateEventSchema = insertEventSchema.pick({ title: true, description: true, type: true, startTime: true, endTime: true, isRecurring: true, recurringPattern: true, windowType: true, color: true }).partial();
export type InsertEvent = z.infer<typeof insertEventSchema>;
export type CalendarEvent = typeof eventsTable.$inferSelect;
