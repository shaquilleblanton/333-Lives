import Constants from "expo-constants";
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
): string | null {
  const version = cfg?.version;
  if (!version) return null;
  const build =
    nativeBuildVersion ||
    (os === "ios" ? cfg?.ios?.buildNumber : os === "android" ? cfg?.android?.versionCode?.toString() : undefined);
  return build ? `${version} (${build})` : version;
}

export function appVersionLabel(): string | null {
  return formatAppVersion(Constants.expoConfig as ExpoCfg, Constants.nativeBuildVersion, Platform.OS);
}
