import { useCallback, useEffect, useRef, useState } from "react";
import type { AudioHTMLAttributes, ImgHTMLAttributes, ReactNode, VideoHTMLAttributes } from "react";
import { signedMedia, type MediaRef } from "@/lib/signed-media-core";
import { mediaSrc } from "@/lib/media";

export type { MediaRef };

const keyOf = (r: MediaRef | null) => (r ? `${r.resource}:${r.id}:${r.index ?? ""}` : "");

/**
 * Signed URL for a media item. Legacy object paths are used only when the server
 * sent no signed URL. Expiry recovery is always a re-mint, never a raw path.
 */
export function useSignedUrl(accessUrl: string | null | undefined, legacyPath: string | null | undefined, ref: MediaRef | null) {
  const legacy = accessUrl ? undefined : mediaSrc(null, legacyPath);
  const key = keyOf(ref);
  const [url, setUrl] = useState<string | undefined>(() => signedMedia.peek(accessUrl, legacy, ref));
  const [failed, setFailed] = useState(false);
  const tried = useRef(0);

  useEffect(() => {
    setUrl(signedMedia.peek(accessUrl, legacy, ref));
    setFailed(false);
    tried.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessUrl, legacy, key]);

  const refresh = useCallback(async () => {
    if (!ref || tried.current >= 2) { setFailed(true); return undefined; }
    tried.current += 1;
    const next = await signedMedia.fresh(accessUrl, legacy, ref, true);
    if (next) setUrl(next); else setFailed(true);
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessUrl, legacy, key]);

  // Tab came back after a long time: swap in a fresh token before the user clicks.
  useEffect(() => {
    if (!ref || !accessUrl) return;
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      void signedMedia.fresh(accessUrl, legacy, ref).then((u) => { if (u) setUrl(u); });
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessUrl, legacy, key]);

  const fresh = useCallback(async () => {
    const u = await signedMedia.fresh(accessUrl, legacy, ref);
    if (u && u !== url) setUrl(u);
    return u;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessUrl, legacy, key, url]);

  return { url, refresh, fresh, failed };
}

type SignedProps = { accessUrl?: string | null; legacyPath?: string | null; mediaRef: MediaRef | null; fallback?: ReactNode };

export function SignedImg({ accessUrl, legacyPath, mediaRef, fallback = null, onError, ...rest }: SignedProps & Omit<ImgHTMLAttributes<HTMLImageElement>, "src">) {
  const { url, refresh, failed } = useSignedUrl(accessUrl, legacyPath, mediaRef);
  if (!url || failed) return <>{fallback}</>;
  return <img {...rest} src={url} onError={(e) => { onError?.(e); void refresh(); }} />;
}

export function SignedAudio({ accessUrl, legacyPath, mediaRef, fallback = null, onError, onPlay, ...rest }: SignedProps & Omit<AudioHTMLAttributes<HTMLAudioElement>, "src">) {
  const { url, refresh, fresh, failed } = useSignedUrl(accessUrl, legacyPath, mediaRef);
  const el = useRef<HTMLAudioElement>(null);
  if (!url || failed) return <>{fallback}</>;
  return (
    <audio
      {...rest}
      ref={el}
      src={url}
      onPlay={(e) => {
        onPlay?.(e);
        // Stale token: swap to a re-minted URL and resume.
        void fresh().then((u) => { if (u && el.current && el.current.src !== new URL(u, window.location.href).href) { el.current.src = u; void el.current.play().catch(() => undefined); } });
      }}
      onError={(e) => { onError?.(e); void refresh(); }}
    />
  );
}

export function SignedVideo({ accessUrl, legacyPath, mediaRef, fallback = null, onError, ...rest }: SignedProps & Omit<VideoHTMLAttributes<HTMLVideoElement>, "src">) {
  const { url, refresh, failed } = useSignedUrl(accessUrl, legacyPath, mediaRef);
  if (!url || failed) return <>{fallback}</>;
  return <video {...rest} src={url} onError={(e) => { onError?.(e); void refresh(); }} />;
}

/** Opens media in a new tab with a fresh signed URL (tab opened synchronously to avoid popup blocking). */
export async function openSignedMedia(accessUrl: string | null | undefined, legacyPath: string | null | undefined, ref: MediaRef | null): Promise<boolean> {
  const win = window.open("", "_blank", "noopener=no");
  const url = await signedMedia.fresh(accessUrl, accessUrl ? undefined : mediaSrc(null, legacyPath), ref);
  if (!url) { win?.close(); return false; }
  if (win) { win.opener = null; win.location.href = url; } else window.location.assign(url);
  return true;
}

/** Plays audio imperatively with a fresh signed URL; one re-mint retry on error. */
export async function playSignedAudio(accessUrl: string | null | undefined, legacyPath: string | null | undefined, ref: MediaRef | null): Promise<HTMLAudioElement | null> {
  const legacy = accessUrl ? undefined : mediaSrc(null, legacyPath);
  const url = await signedMedia.fresh(accessUrl, legacy, ref);
  if (!url) return null;
  const audio = new Audio(url);
  try {
    await audio.play();
    return audio;
  } catch {
    if (!ref) return null;
    const again = await signedMedia.fresh(accessUrl, legacy, ref, true);
    if (!again) return null;
    audio.src = again;
    try { await audio.play(); return audio; } catch { return null; }
  }
}
