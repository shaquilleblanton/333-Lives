import { pgTable, serial, integer, text, date, jsonb, timestamp, unique, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
export const aiUsageTable = pgTable("ai_usage", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  feature: text("feature", { enum: ["affirmation", "coach", "chat"] }).notNull(),
  count: integer("count").notNull().default(0),
  cachedResponse: jsonb("cached_response").$type<Record<string, unknown>>(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [unique("ai_usage_user_date_feature_unique").on(t.userId, t.date, t.feature), index("ai_usage_user_date_idx").on(t.userId, t.date)]);
