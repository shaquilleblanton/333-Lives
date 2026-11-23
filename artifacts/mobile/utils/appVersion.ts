import Constants from "expo-constants";
import * as Application from "expo-application";
import { Platform } from "react-native";

type ExpoCfg = {
  version?: string;
  ios?: { buildNumber?: string };
  android?: { versionCode?: number };
} | null | undefined;

/** "1.2.0 (40)" from real app config; native build number preferred. */
export function formatAppVersion(
  cfg: ExpoCfg,
  nativeBuildVersion: string | null | undefined,
  os: string,
  nativeApplicationVersion?: string | null,
): string | null {
  const version = nativeApplicationVersion || cfg?.version;
  if (!version) return null;
  const build =
    nativeBuildVersion ||
    (os === "ios" ? cfg?.ios?.buildNumber : os === "android" ? cfg?.android?.versionCode?.toString() : undefined);
  return build ? `${version} (${build})` : version;
}

export function appVersionLabel(): string | null {
  return formatAppVersion(Constants.expoConfig as ExpoCfg, Application.nativeBuildVersion ?? Constants.nativeBuildVersion, Platform.OS, Application.nativeApplicationVersion);
}
