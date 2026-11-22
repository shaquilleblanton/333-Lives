import React, { useRef } from "react";
import { Image, type ImageProps } from "react-native";

import { useMediaUrl } from "@/hooks/useMediaAccess";
import type { MediaRef } from "@/utils/signedMedia";

type Props = Omit<ImageProps, "source"> & {
  accessUrl?: string | null;
  legacyPath?: string | null;
  mediaRef: MediaRef | null;
  /** Rendered when there is no usable URL or re-minting failed. */
  fallback?: React.ReactNode;
};

/** Image that re-mints its signed URL once per failure instead of breaking after 1h. */
export function SignedImage({ accessUrl, legacyPath, mediaRef, fallback = null, onError, ...rest }: Props) {
  const { uri, refresh, failed } = useMediaUrl(accessUrl, legacyPath, mediaRef);
  const tried = useRef(new Set<string>());
  if (!uri || failed) return <>{fallback}</>;
  return (
    <Image
      {...rest}
      source={{ uri }}
      onError={(e) => {
        onError?.(e);
        // One re-mint per failing URL, at most twice per mount; no loops.
        if (tried.current.has(uri) || tried.current.size >= 2) return;
        tried.current.add(uri);
        void refresh();
      }}
    />
  );
}
