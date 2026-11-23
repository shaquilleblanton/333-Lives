declare const __APP_VERSION__: string | undefined;

/** App version injected at build time from the shared mobile app config. */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === "string" && __APP_VERSION__ ? __APP_VERSION__ : "unknown";
