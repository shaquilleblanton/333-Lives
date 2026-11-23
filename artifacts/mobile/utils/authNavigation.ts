import { Platform } from "react-native";
import type { useRouter, Href } from "expo-router";
import { postAuthHref, readPendingInvite } from "./inviteToken";
export async function navigateAfterAuth(router: Pick<ReturnType<typeof useRouter>, "replace">, decorateUrl: (url: string) => string) {
  const target = postAuthHref(await readPendingInvite());
  const decorated = decorateUrl(target);
  if (Platform.OS === "web" && /^https?:\/\//.test(decorated) && typeof window !== "undefined") window.location.href = decorated;
  else router.replace(target as Href);
}
