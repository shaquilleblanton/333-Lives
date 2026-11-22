import { pgTable, serial, text, integer, boolean, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";
import { peopleTable } from "./people";
import { vaultItemsTable } from "./vault";

export const memoryCollectionsTable = pgTable("memory_collections", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  coverUrl: text("cover_url"),
  personId: integer("person_id").references(() => peopleTable.id, { onDelete: "set null" }),
  isInMemory: boolean("is_in_memory").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, t => [index("memory_collections_user_idx").on(t.userId)]);

export const collectionItemsTable = pgTable("collection_items", {
  vaultItemId: integer("vault_item_id").references(() => vaultItemsTable.id, { onDelete: "cascade" }),
  id: serial("id").primaryKey(),
  collectionId: integer("collection_id").notNull().references(() => memoryCollectionsTable.id, { onDelete: "cascade" }),
  mediaUrl: text("media_url").notNull(),
  type: text("type", { enum: ["photo", "voice"] }).notNull().default("photo"),
  caption: text("caption"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [index("collection_items_parent_idx").on(t.collectionId)]);

export const insertMemoryCollectionSchema = createInsertSchema(memoryCollectionsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertMemoryCollection = z.infer<typeof insertMemoryCollectionSchema>;
export type MemoryCollection = typeof memoryCollectionsTable.$inferSelect;

export const insertCollectionItemSchema = createInsertSchema(collectionItemsTable).omit({ id: true, createdAt: true });
export type InsertCollectionItem = z.infer<typeof insertCollectionItemSchema>;
export type CollectionItem = typeof collectionItemsTable.$inferSelect;
