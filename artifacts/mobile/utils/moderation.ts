import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetPulseBlocksQueryKey,
  useBlockPulseUser,
  useGetMe,
  useGetPulseBlocks,
  useUnblockPulseUser,
} from "@workspace/api-client-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * Pulse moderation. The server block list is the source of truth; the only
 * thing kept on device is the per-account list of posts this user reported
 * (hidden immediately for the reporter).
 *
 * Older builds stored blocks globally in AsyncStorage under LEGACY_BLOCKED_KEY.
 * That cache is migrated exactly once to the FIRST authenticated account that
 * sees it (claim marker), so a later sign-in on the same device never inherits
 * another person's blocks.
 */
export const LEGACY_BLOCKED_KEY = "pulse.blockedUserIds.v1";
export const LEGACY_CLAIM_KEY = "pulse.blockedUserIds.claimedBy.v1";
export const migratedMarkerKey = (userId: number) => `pulse.blockMigration.done.v1.${userId}`;
export const hiddenPostsKey = (userId: number) => `pulse.hiddenPostIds.v2.${userId}`;

type Storage = Pick<typeof AsyncStorage, "getItem" | "setItem" | "removeItem">;

export type MigrationResult = "already-done" | "nothing" | "claimed-by-other" | "migrated" | "partial";

function statusOf(err: unknown): number | undefined {
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : undefined;
}

function parseIds(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n > 0) : [];
  } catch {
    return [];
  }
}

/**
 * Pure, injectable migration. Marker is persisted only when every block call
 * succeeded (404 = deleted user, treated as done). On partial failure the
 * legacy list is rewritten with only the ids still pending and the claim is
 * kept, so the same account retries next time and nobody else can take it.
 */
export async function migrateLegacyBlocks(
  userId: number,
  block: (blockedUserId: number) => Promise<unknown>,
  storage: Storage = AsyncStorage,
): Promise<MigrationResult> {
  if (await storage.getItem(migratedMarkerKey(userId))) return "already-done";
  const ids = Array.from(new Set(parseIds(await storage.getItem(LEGACY_BLOCKED_KEY))))
    .filter((id) => id !== userId);
  if (ids.length === 0) {
    await storage.removeItem(LEGACY_BLOCKED_KEY);
    await storage.setItem(migratedMarkerKey(userId), "1");
    return "nothing";
  }
  const claim = await storage.getItem(LEGACY_CLAIM_KEY);
  if (claim && claim !== String(userId)) {
    await storage.setItem(migratedMarkerKey(userId), "1");
    return "claimed-by-other";
  }
  if (!claim) await storage.setItem(LEGACY_CLAIM_KEY, String(userId));

  const pending: number[] = [];
  for (const id of ids) {
    try {
      await block(id);
    } catch (err) {
      const s = statusOf(err);
      if (s === 404 || s === 409) continue; // deleted user / already blocked
      pending.push(id);
    }
  }
  if (pending.length > 0) {
    await storage.setItem(LEGACY_BLOCKED_KEY, JSON.stringify(pending));
    return "partial";
  }
  await storage.removeItem(LEGACY_BLOCKED_KEY);
  await storage.setItem(migratedMarkerKey(userId), "1");
  return "migrated";
}

const inFlight = new Set<number>();

export function usePulseModeration() {
  const qc = useQueryClient();
  const { data: me } = useGetMe();
  const userId = me?.id;
  const blocksQuery = useGetPulseBlocks();
  const blockMut = useBlockPulseUser();
  const unblockMut = useUnblockPulseUser();
  const blockAsyncRef = useRef(blockMut.mutateAsync);
  blockAsyncRef.current = blockMut.mutateAsync;

  const [hidden, setHidden] = useState<number[]>([]);
  // Optimistic overlay so a block hides posts before the server list refetches.
  const [optimistic, setOptimistic] = useState<{ blocked: number[]; unblocked: number[] }>({ blocked: [], unblocked: [] });

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    AsyncStorage.getItem(hiddenPostsKey(userId))
      .then((raw) => alive && setHidden(parseIds(raw)))
      .catch(() => undefined);
    if (!inFlight.has(userId)) {
      inFlight.add(userId);
      migrateLegacyBlocks(userId, (id) => blockAsyncRef.current({ userId: id }))
        .then((r) => {
          if (r === "migrated" || r === "partial") {
            qc.invalidateQueries({ queryKey: getGetPulseBlocksQueryKey() });
          }
        })
        .catch(() => undefined)
        .finally(() => inFlight.delete(userId));
    }
    return () => {
      alive = false;
    };
  }, [userId, qc]);

  const blockedUserIds = useMemo(() => {
    const ids = new Set((blocksQuery.data ?? []).map((b) => b.userId));
    optimistic.blocked.forEach((id) => ids.add(id));
    optimistic.unblocked.forEach((id) => ids.delete(id));
    return Array.from(ids);
  }, [blocksQuery.data, optimistic]);

  const blockUser = useCallback(
    async (target: number) => {
      await blockAsyncRef.current({ userId: target });
      setOptimistic((o) => ({ blocked: [...o.blocked, target], unblocked: o.unblocked.filter((i) => i !== target) }));
      qc.invalidateQueries({ queryKey: getGetPulseBlocksQueryKey() });
    },
    [qc],
  );

  const unblockAsyncRef = useRef(unblockMut.mutateAsync);
  unblockAsyncRef.current = unblockMut.mutateAsync;
  const unblockUser = useCallback(
    async (target: number) => {
      await unblockAsyncRef.current({ userId: target });
      setOptimistic((o) => ({ blocked: o.blocked.filter((i) => i !== target), unblocked: [...o.unblocked, target] }));
      qc.invalidateQueries({ queryKey: getGetPulseBlocksQueryKey() });
    },
    [qc],
  );

  const hidePost = useCallback(
    async (postId: number) => {
      setHidden((prev) => {
        if (prev.includes(postId)) return prev;
        const next = [...prev, postId];
        if (userId) AsyncStorage.setItem(hiddenPostsKey(userId), JSON.stringify(next)).catch(() => undefined);
        return next;
      });
    },
    [userId],
  );

  return {
    blockedUserIds,
    hiddenPostIds: hidden,
    blocks: (blocksQuery.data ?? []).filter((b) => !optimistic.unblocked.includes(b.userId)),
    blocksLoading: blocksQuery.isLoading,
    blocksError: blocksQuery.isError,
    refetchBlocks: blocksQuery.refetch,
    blockUser,
    unblockUser,
    hidePost,
  };
}
