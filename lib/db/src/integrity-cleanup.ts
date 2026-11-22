import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";

type Row = Record<string, any>;
type Change = { table: "intentions" | "habit_checkins" | "gratitude_entries"; row: Row; reason: string; patch?: Row; mergedLengths?: Record<string, number> };
export function planIntegrityCleanup(data: Record<string, Row[]>): Change[] {
  const changes: Change[] = [];
  const date = (v: unknown) => v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  function groups(rows: Row[], key: (row: Row) => string) {
    const map = new Map<string, Row[]>();
    for (const row of rows) { const k = key(row); map.set(k, [...(map.get(k) ?? []), row]); }
    return map.values();
  }
  const earliest = (a: Row, b: Row) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id;
  for (const rows of groups(data.intentions ?? [], r => `${r.user_id}/${date(r.date)}`)) {
    const used = new Set<number>();
    const keptTexts = new Set<string>();
    const displaced: Row[] = [];
    for (const slot of [0, 1, 2]) {
      const matches = rows.filter(r => r.order === slot).sort((a, b) => Number(b.is_completed) - Number(a.is_completed) || earliest(a, b));
      if (matches.length) { used.add(slot); keptTexts.add(String(matches[0].text ?? "")); }
      displaced.push(...matches.slice(1));
    }
    for (const row of [...displaced, ...rows.filter(r => ![0, 1, 2].includes(r.order))].sort((a, b) => Number(b.is_completed) - Number(a.is_completed) || earliest(a, b))) {
      if (displaced.includes(row) && keptTexts.has(String(row.text ?? ""))) {
        changes.push({ table: "intentions", row, reason: "duplicate_slot" }); continue;
      }
      const slot = [0, 1, 2].find(n => !used.has(n));
      if (slot === undefined) changes.push({ table: "intentions", row, reason: "no_free_slot" });
      else { used.add(slot); keptTexts.add(String(row.text ?? "")); changes.push({ table: "intentions", row, reason: "moved_to_free_slot", patch: { order: slot } }); }
    }
  }
  for (const rows of groups(data.habit_checkins ?? [], r => `${r.habit_id}/${date(r.date)}`)) {
    rows.sort(earliest);
    for (const row of rows.slice(1)) changes.push({ table: "habit_checkins", row, reason: "duplicate_checkin" });
  }
  for (const rows of groups(data.gratitude_entries ?? [], r => `${r.user_id}/${date(r.date)}`)) {
    if (rows.length < 2) continue;
    rows.sort((a, b) => new Date(b.updated_at ?? b.created_at).getTime() - new Date(a.updated_at ?? a.created_at).getTime() || b.id - a.id);
    const patch: Row = {};
    const mergedLengths: Record<string, number> = {};
    for (const field of ["item1", "item2", "item3", "reflection"]) {
      const values = [...new Set(rows.map(r => r[field]).filter(v => typeof v === "string" && v.length))];
      const merged = values.length ? values.join("\n\n") : rows[0][field];
      mergedLengths[field] = typeof merged === "string" ? merged.length : 0;
      patch[field] = typeof merged === "string" ? merged.slice(0, field === "reflection" ? 20000 : 2000).replace(/[\uD800-\uDBFF]$/, "") : merged;
    }
    changes.push({ table: "gratitude_entries", row: rows[0], reason: "merge_target_before_change", patch, mergedLengths });
    for (const row of rows.slice(1)) changes.push({ table: "gratitude_entries", row, reason: "merged_duplicate" });
  }
  return changes;
}

/** DML only. No DDL, build hook or application-startup migration. */
export async function cleanupIntegrity(client: PoolClient, options: { dryRun?: boolean; runId?: string } = {}) {
  const dryRun = options.dryRun !== false;
  const runId = options.runId ?? randomUUID();
  await client.query(dryRun ? "BEGIN READ ONLY" : "BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    if (!dryRun) await client.query("LOCK TABLE intentions, habit_checkins, gratitude_entries IN SHARE ROW EXCLUSIVE MODE");
    const data: Record<string, Row[]> = {};
    for (const table of ["intentions", "habit_checkins", "gratitude_entries"]) data[table] = (await client.query(`SELECT * FROM ${table}`)).rows;
    const changes = planIntegrityCleanup(data);
    const counts = Object.fromEntries(["intentions", "habit_checkins", "gratitude_entries"].map(table => {
      const rows = changes.filter(c => c.table === table);
      return [table, { archive: rows.length, remove: rows.filter(c => !c.patch).length, update: rows.filter(c => c.patch).length }];
    }));
    if (!dryRun) {
      // Archive ALL originals before the first mutation, within the same transaction.
      for (const c of changes) await client.query(
        "INSERT INTO cleanup_archive(source_table,original_row,reason,cleanup_run_id) VALUES($1,$2::jsonb,$3,$4)",
        [c.table, JSON.stringify(c.row), c.reason, runId]);
      for (const c of changes.filter(c => !c.patch)) await client.query(`DELETE FROM ${c.table} WHERE id=$1`, [c.row.id]);
      for (const c of changes.filter(c => c.patch)) {
        const keys = Object.keys(c.patch!); // Internal allow-listed plan fields only.
        await client.query(`UPDATE ${c.table} SET ${keys.map((k, i) => `"${k}"=$${i + 2}`).join(",")} WHERE id=$1`, [c.row.id, ...Object.values(c.patch!)]);
      }
    }
    await client.query(dryRun ? "ROLLBACK" : "COMMIT");
    const longestMergedValues = Object.fromEntries(["item1", "item2", "item3", "reflection"].map(field =>
      [field, changes.reduce((max, c) => Math.max(max, c.mergedLengths?.[field] ?? 0), 0)]));
    return { dryRun, runId, counts, longestMergedValues };
  } catch (error) { await client.query("ROLLBACK"); throw error; }
}
