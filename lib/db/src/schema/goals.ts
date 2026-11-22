import { pgTable, serial, text, integer, boolean, timestamp, date, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const goalsTable = pgTable("goals", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  category: text("category", { enum: ["personal", "financial", "health", "relationships", "career", "spiritual"] }).notNull().default("personal"),
  progress: integer("progress").notNull().default(0),
  targetDate: date("target_date"),
  isCompleted: boolean("is_completed").notNull().default(false),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  color: text("color"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [index("goals_user_idx").on(t.userId)]);

export const insertGoalSchema = createInsertSchema(goalsTable).omit({ id: true, createdAt: true, isCompleted: true, completedAt: true }).extend({ progress: z.number().int().min(0).max(100).default(0) });
export const updateGoalSchema = insertGoalSchema.pick({ title: true, description: true, category: true, progress: true, targetDate: true, color: true }).partial().extend({ isCompleted: z.boolean().optional() });
export type InsertGoal = z.infer<typeof insertGoalSchema>;
export type Goal = typeof goalsTable.$inferSelect;
