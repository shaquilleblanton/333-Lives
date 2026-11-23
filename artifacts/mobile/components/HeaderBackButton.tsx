import React from "react";

import { ScreenBackButton } from "@/components/ScreenBackButton";

/** Thin wrapper over the shared ScreenBackButton; defaults to Profile for profile-owned screens. */
export function HeaderBackButton({ fallback = "/(tabs)/profile", testID }: { fallback?: string; testID?: string }) {
  return <ScreenBackButton fallback={fallback} testID={testID} />;
}
