import { pgTable, serial, integer, text, boolean, timestamp, unique, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** An explicit override; absence retains only a genuine legacy Vault invite grant. */
export const vaultSharesTable = pgTable("vault_shares", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  viewerId: integer("viewer_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [unique("vault_shares_direction_unique").on(t.ownerId, t.viewerId), index("vault_shares_viewer_idx").on(t.viewerId)]);

/** Timestamped reservations, independent of the caller's selected local timezone. */
export const aiCallReservationsTable = pgTable("ai_call_reservations", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  feature: text("feature").notNull(),
  units: integer("units").notNull().default(1),
  baseline: text("baseline"),
  reservedAt: timestamp("reserved_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [unique("ai_reservation_baseline_unique").on(t.userId, t.feature, t.baseline), index("ai_reservation_window_idx").on(t.userId, t.feature, t.reservedAt)]);
