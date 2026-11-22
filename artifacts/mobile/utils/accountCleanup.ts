import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { cacheDirectory, deleteAsync, documentDirectory, readDirectoryAsync } from "expo-file-system/legacy";
import type { QueryClient } from "@tanstack/react-query";

import { clearSignedMedia } from "@/utils/signedMedia";

/** SecureStore keys this app owns. Clerk's own token cache is cleared by Clerk signOut. */
export const APP_SECURE_STORE_KEYS: string[] = ["pendingInviteToken"];

export type CleanupStep = "queryCache" | "asyncStorage" | "secureStore" | "cacheDirectory" | "documentDirectory";
export type CleanupResult = { ok: boolean; failed: CleanupStep[]; remaining: string[] };

/**
 * Deletes every entry inside an app-sandbox directory, keeping the root itself.
 * Returns entries that could not be removed (empty array = fully cleared).
 */
export async function clearDirectoryContents(dir: string | null | undefined): Promise<string[]> {
  if (!dir) return [];
  const root = dir.endsWith("/") ? dir : dir + "/";
  let names: string[];
  try {
    names = await readDirectoryAsync(root);
  } catch {
    return [root];
  }
  const failed: string[] = [];
  for (const name of names) {
    if (!name || name === "." || name === ".." || name.includes("/")) continue;
    try {
      await deleteAsync(root + name, { idempotent: true });
    } catch {
      failed.push(root + name);
    }
  }
  return failed;
}

/**
 * Account deletion only, and only after the server confirmed deletion.
 * Clears the query cache, all AsyncStorage, app SecureStore keys, and the full
 * contents of the app's cache and document directories. Never throws; reports
 * what could not be removed so the caller can tell the user honestly.
 */
export async function clearAllLocalAppData(qc: QueryClient): Promise<CleanupResult> {
  const failed: CleanupStep[] = [];
  const remaining: string[] = [];
  clearSignedMedia();
  try { qc.clear(); } catch { failed.push("queryCache"); }
  try { await AsyncStorage.clear(); } catch { failed.push("asyncStorage"); }
  for (const k of APP_SECURE_STORE_KEYS) {
    try { await SecureStore.deleteItemAsync(k); } catch { if (!failed.includes("secureStore")) failed.push("secureStore"); }
  }
  const c = await clearDirectoryContents(cacheDirectory);
  if (c.length) { failed.push("cacheDirectory"); remaining.push(...c); }
  const d = await clearDirectoryContents(documentDirectory);
  if (d.length) { failed.push("documentDirectory"); remaining.push(...d); }
  if (failed.length) console.warn("[account-deletion] local cleanup incomplete", failed, remaining);
  return { ok: failed.length === 0, failed, remaining };
}
