import { createCipheriv, createDecipheriv, randomBytes, scryptSync, type DecipherGCM } from "node:crypto";
import { Transform } from "node:stream";
import { HttpError } from "./params";

export const VAULT_V2_MAGIC = Buffer.from("333VLT\u0002", "binary");
export const isVaultV2 = (data: Buffer) => data.subarray(0, VAULT_V2_MAGIC.length).equals(VAULT_V2_MAGIC);
const TEXT_PREFIX = "vault:v2:";
let legacySecret: string | undefined;
let legacyKey: Buffer | undefined;
function v1Key(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new HttpError(503, "The legacy Vault key is unavailable. Please contact support.");
  if (!legacyKey || legacySecret !== secret) {
    legacySecret = secret;
    legacyKey = scryptSync(secret, "333lives-vault-encryption-v1", 32);
  }
  return legacyKey;
}
export function requireVaultKey(): Buffer {
  const encoded = process.env.VAULT_ENCRYPTION_KEY?.trim() ?? "";
  const key = Buffer.from(encoded, "base64");
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded) || key.length !== 32)
    throw new HttpError(503, "Vault encryption is not configured. Please contact support before saving.");
  return key;
}
export function encryptBuffer(plaintext: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", requireVaultKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([VAULT_V2_MAGIC, iv, cipher.getAuthTag(), encrypted]);
}
function decipherFor(header: Buffer, v2: boolean): DecipherGCM {
  const offset = v2 ? VAULT_V2_MAGIC.length : 0;
  if (header.length < offset + 28) throw new Error("Invalid encrypted Vault data");
  const decipher = createDecipheriv("aes-256-gcm", v2 ? requireVaultKey() : v1Key(), header.subarray(offset, offset + 12));
  decipher.setAuthTag(header.subarray(offset + 12, offset + 28));
  return decipher;
}
export function decryptBuffer(ciphertext: Buffer): Buffer {
  const v2 = isVaultV2(ciphertext);
  const decipher = decipherFor(ciphertext, v2);
  return Buffer.concat([decipher.update(ciphertext.subarray((v2 ? VAULT_V2_MAGIC.length : 0) + 28)), decipher.final()]);
}
export const isEncryptedVaultText = (text: string) => text.startsWith(TEXT_PREFIX);
export function encryptVaultText(text: string | null | undefined): string | null {
  return text == null ? null : TEXT_PREFIX + encryptBuffer(Buffer.from(text, "utf8")).toString("base64");
}
export function decryptVaultText(text: string | null | undefined): string | null {
  if (text == null) return null;
  return isEncryptedVaultText(text) ? decryptBuffer(Buffer.from(text.slice(TEXT_PREFIX.length), "base64")).toString("utf8") : text;
}
/** Only the fixed-size header is buffered; authentication failure destroys the stream. */
export function vaultDecryptStream(): Transform {
  let header = Buffer.alloc(0);
  let decipher: DecipherGCM | undefined;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      try {
        if (!decipher) {
          header = Buffer.concat([header, chunk]);
          if (header.length < VAULT_V2_MAGIC.length + 28) return callback();
          const v2 = isVaultV2(header);
          decipher = decipherFor(header, v2);
          const result = decipher.update(header.subarray((v2 ? VAULT_V2_MAGIC.length : 0) + 28));
          header = Buffer.alloc(0);
          callback(null, result);
        } else callback(null, decipher.update(chunk));
      } catch (error) { callback(error as Error); }
    },
    flush(callback) {
      try {
        if (!decipher) {
          const v2 = isVaultV2(header);
          decipher = decipherFor(header, v2);
          this.push(decipher.update(header.subarray((v2 ? VAULT_V2_MAGIC.length : 0) + 28)));
        }
        callback(null, decipher.final());
      } catch (error) { callback(error as Error); }
    },
  });
}
