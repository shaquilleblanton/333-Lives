import { useAuth } from "@clerk/expo";
import { setAuthTokenGetter } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { clearSignedMedia } from "@/utils/signedMedia";

/**
 * Keeps the API client's auth token getter in sync with Clerk's session for
 * the entire lifetime of the app. Mounted inside ClerkLoaded so getToken is
 * always available; never unmounts during normal navigation so there's no
 * window where the getter is null while React Query retries in the background.
 *
 * When the signed-in identity changes (sign-out, or switch to another user),
 * user-scoped caches are dropped: React Query data and signed media URLs,
 * including any in-flight re-mints started for the previous user.
 */
export function AuthTokenBridge() {
  const { getToken, isSignedIn, userId } = useAuth();
  const qc = useQueryClient();
  const prevUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isSignedIn) {
      setAuthTokenGetter(getToken);
    } else {
      setAuthTokenGetter(null);
    }
  }, [isSignedIn, getToken]);

  useEffect(() => {
    const current = userId ?? null;
    if (prevUserId.current !== undefined && prevUserId.current !== current) {
      clearSignedMedia();
      qc.clear();
    }
    prevUserId.current = current;
  }, [userId, qc]);

  return null;
}
