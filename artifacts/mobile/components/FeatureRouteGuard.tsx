import { router, useSegments } from "expo-router";
import { useEffect } from "react";

import { isRouteEnabled } from "@/constants/features";

/**
 * Sends anyone who reaches a switched-off feature (old deep link, notification,
 * stale navigation state) back to Today. See constants/features.ts.
 */
export function FeatureRouteGuard() {
  const segments = useSegments() as string[];
  const tabIdx = segments.indexOf("(tabs)");
  const route = tabIdx >= 0 ? segments.slice(tabIdx + 1).join("/") : "";

  useEffect(() => {
    if (route && !isRouteEnabled(route)) router.replace("/(tabs)" as never);
  }, [route]);

  return null;
}
