import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import { legacyStorageUrl } from "@/utils/media";
import { signedMedia, type MediaRef } from "@/utils/signedMedia";

/**
 * Resolves a media URL (signed access URL first; legacy object path only when the
 * server sent no signed URL). On load error, or when the app returns to the
 * foreground, it re-mints via createMediaAccess so 1h expiry never strands media.
 */
export function useMediaUrl(
  accessUrl: string | null | undefined,
  legacyPath: string | null | undefined,
  ref: MediaRef | null,
) {
  const legacy = legacyStorageUrl(legacyPath);
  const key = ref ? `${ref.resource}:${ref.id}:${ref.index ?? ""}` : "";
  const [uri, setUri] = useState<string | undefined>(() => signedMedia.peek(accessUrl, legacy, ref));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setUri(signedMedia.peek(accessUrl, legacy, ref));
    setFailed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessUrl, legacy, key]);

  const refresh = useCallback(async () => {
    if (!ref) { setFailed(true); return undefined; }
    const next = await signedMedia.fresh(accessUrl, legacy, ref, true);
    if (next) setUri(next); else setFailed(true);
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessUrl, legacy, key]);

  useEffect(() => {
    if (!ref || !accessUrl) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      void signedMedia.fresh(accessUrl, legacy, ref).then((u) => { if (u) setUri(u); });
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessUrl, legacy, key]);

  return { uri, refresh, failed };
}
