import { describe, expect, it } from "vitest";
import { pool, cleanupIntegrity } from "@workspace/db";
type PoolClient = Parameters<typeof cleanupIntegrity>[0];

// Isolated session-local fixture tables: never copies, truncates or changes
// application tables, and never leaves schema objects for Publish to discover.
async function fixtures(run: (client: PoolClient) => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query(`CREATE TEMP TABLE intentions(id int primary key,user_id int,date date,"order" int,is_completed boolean,created_at timestamp,text text);
      CREATE TEMP TABLE habit_checkins(id int primary key,habit_id int,date date,status text,created_at timestamp);
      CREATE TEMP TABLE gratitude_entries(id int primary key,user_id int,date date,item1 text,item2 text,item3 text,reflection text,created_at timestamp,updated_at timestamp);
      CREATE TEMP TABLE cleanup_archive(id serial,source_table text,original_row jsonb,reason text,removed_at timestamptz default now(),cleanup_run_id text);
      INSERT INTO intentions VALUES(1,1,'2026-11-22',0,false,'2026-11-21','Older'),(2,1,'2026-11-22',0,true,'2026-11-22','Completed'),(3,1,'2026-11-22',8,false,'2026-11-22','Move');
      INSERT INTO habit_checkins VALUES(1,1,'2026-11-22','great','2026-11-21'),(2,1,'2026-11-22','okay','2026-11-22');
      INSERT INTO gratitude_entries VALUES(1,1,'2026-11-22','Older',null,null,null,'2026-11-21','2026-11-21'),(2,1,'2026-11-22','Newer',null,null,null,'2026-11-22','2026-11-22');`);
    await run(client);
  } finally {
    await client.query("ROLLBACK");
    await client.query("DROP TABLE IF EXISTS pg_temp.cleanup_archive,pg_temp.intentions,pg_temp.habit_checkins,pg_temp.gratitude_entries");
    client.release();
  }
}
describe("backup-first cleanup transaction", () => {
  it("dry-run writes nothing, apply archives all changed originals, and a retry is empty", async () => fixtures(async client => {
    const dry = await cleanupIntegrity(client);
    expect(dry.counts.intentions).toEqual({ archive: 2, remove: 0, update: 2 });
    expect((await client.query("SELECT * FROM cleanup_archive")).rows).toHaveLength(0);
    expect((await client.query("SELECT * FROM intentions")).rows).toHaveLength(3);
    const applied = await cleanupIntegrity(client, { dryRun: false, runId: "test-integrity-run" });
    expect(applied.counts).toEqual(dry.counts);
    const archive = (await client.query("SELECT * FROM cleanup_archive")).rows;
    expect(archive).toHaveLength(5);
    expect(archive.every(r => r.cleanup_run_id === "test-integrity-run")).toBe(true);
    expect(archive.filter(r => r.reason === "moved_to_free_slot").map(r => r.original_row.order)).toEqual([0, 8]);
    expect((await client.query('SELECT id,"order" FROM intentions ORDER BY id')).rows).toEqual([{ id: 1, order: 1 }, { id: 2, order: 0 }, { id: 3, order: 2 }]);
    expect((await client.query("SELECT item1 FROM gratitude_entries")).rows[0].item1).toBe("Newer\n\nOlder");
    const retry = await cleanupIntegrity(client, { dryRun: false });
    expect(Object.values(retry.counts).every(c => c.archive === 0)).toBe(true);
    expect((await client.query("SELECT * FROM cleanup_archive")).rows).toHaveLength(5);
  }));
  it("rolls back originals and all archive writes if archiving fails", async () => fixtures(async client => {
    await client.query("ALTER TABLE pg_temp.cleanup_archive ADD CHECK (reason <> 'duplicate_checkin')");
    await expect(cleanupIntegrity(client, { dryRun: false })).rejects.toThrow();
    expect((await client.query("SELECT * FROM intentions")).rows).toHaveLength(3);
    expect((await client.query("SELECT * FROM cleanup_archive")).rows).toHaveLength(0);
  }));
  it("has leading indexes for every public user_id table and required parent", async () => {
    const missing = await pool.query(`SELECT c.table_name FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.column_name='user_id'
      AND NOT EXISTS (
        SELECT 1 FROM pg_index i JOIN pg_class t ON t.oid=i.indrelid JOIN pg_namespace n ON n.oid=t.relnamespace
        JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0]
        WHERE n.nspname='public' AND t.relname=c.table_name AND a.attname='user_id'
      )`);
    expect(missing.rows).toEqual([]);
  });
});
