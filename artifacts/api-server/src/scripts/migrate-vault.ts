/**
 * DML-only maintenance. Schema is applied separately through normal Publish.
 * Old encrypted objects are retained at their original paths for recovery.
 */
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { pool, maintenanceOptions } from "@workspace/db";
import { ObjectStorageService } from "../lib/objectStorage";
import { VAULT_V2_MAGIC, isVaultV2, isEncryptedVaultText, encryptVaultText, encryptBuffer, decryptBuffer, requireVaultKey } from "../lib/vaultCrypto";
type VaultRow = { id: number; user_id: number; content: string | null; file_url: string | null; mime_type: string | null };
export async function migrateVault(dryRun = true, storage = new ObjectStorageService(), onlyUserId?: number) {
  const runId = randomUUID();
  const counts = { plaintextRows: 0, oldKeyFiles: 0, rowsChanged: 0 };
  if (!dryRun) requireVaultKey();
  let lastId = 0;
  for (;;) {
    const rows = (await pool.query<VaultRow>("SELECT * FROM vault_items WHERE id > $1 AND ($2::integer IS NULL OR user_id=$2) ORDER BY id LIMIT 100", [lastId, onlyUserId ?? null])).rows;
    if (!rows.length) break;
    for (const original of rows) {
      lastId = original.id;
      const plaintext = original.content !== null && !isEncryptedVaultText(original.content);
      let oldFile = false;
      if (original.file_url) {
        const file = await storage.getVaultFile(original.file_url, original.user_id, original.id);
        const chunks: Buffer[] = [];
        for await (const chunk of file.createReadStream({ start: 0, end: VAULT_V2_MAGIC.length - 1 })) chunks.push(Buffer.from(chunk));
        oldFile = !isVaultV2(Buffer.concat(chunks));
      }
      if (plaintext) counts.plaintextRows++;
      if (oldFile) counts.oldKeyFiles++;
      if (dryRun || (!plaintext && !oldFile)) continue;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SET LOCAL lock_timeout = '5s'");
        const locked = (await client.query<VaultRow>("SELECT * FROM vault_items WHERE id=$1 FOR UPDATE", [original.id])).rows[0];
        if (!locked) { await client.query("ROLLBACK"); continue; }
        // Never overwrite a concurrent edit made since this batch was read.
        if (JSON.stringify(locked) !== JSON.stringify(original)) throw new Error("Vault changed during migration; rerun safely.");
        await client.query("INSERT INTO cleanup_archive(source_table,original_row,reason,cleanup_run_id) VALUES($1,$2,$3,$4)", [
          "vault_items", JSON.stringify({ id: locked.id, user_id: locked.user_id, file_url: locked.file_url,
            encrypted_original: encryptBuffer(Buffer.from(JSON.stringify(locked))).toString("base64"), key_version: 2 }),
          "vault_encryption_v2", runId,
        ]);
        let fileUrl = locked.file_url;
        if (oldFile && fileUrl) {
          const { data } = await storage.loadVaultFile(fileUrl, locked.user_id, locked.id);
          fileUrl = await storage.saveVaultFile(locked.user_id, locked.id, "migrated-v2", encryptBuffer(decryptBuffer(data)), locked.mime_type ?? "application/octet-stream");
        }
        await client.query("UPDATE vault_items SET content=$1,file_url=$2 WHERE id=$3", [
          plaintext ? encryptVaultText(locked.content) : locked.content, fileUrl, locked.id,
        ]);
        await client.query("COMMIT");
        counts.rowsChanged++;
      } catch (error) {
        await client.query("ROLLBACK");
        // Prefer a harmless orphan over deleting an object after an ambiguous commit.
        throw error;
      } finally { client.release(); }
    }
  }
  return { dryRun, runId, counts };
}
async function main() {
  const connection = process.env.DATABASE_URL!;
  const target = new URL(connection);
  console.log(JSON.stringify({ host: target.hostname, database: decodeURIComponent(target.pathname.slice(1)) }));
  try {
    const options = maintenanceOptions(process.argv.slice(2), connection);
    console.log(JSON.stringify(await migrateVault(options.dryRun), null, 2));
  } finally { await pool.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => {
  console.error("Vault migration stopped. No credentials were logged. Check configuration and rerun dry-run.");
  process.exitCode = 1;
});
