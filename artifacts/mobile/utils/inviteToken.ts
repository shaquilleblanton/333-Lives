import AsyncStorage from "@react-native-async-storage/async-storage";

export const PENDING_INVITE_KEY = "pendingInviteToken";

/** Extracts an invite token from a raw code, /invite/TOKEN path, web URL or lives333:// deep link. */
export function parseInviteInput(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const m = /invite\/([A-Za-z0-9_\-.~]+)/.exec(s);
  const token = m ? m[1] : s;
  if (!/^[A-Za-z0-9_\-.~]{20,200}$/.test(token)) return null;
  return token;
}

export function inviteWebUrl(origin: string, token: string): string {
  return `${origin.replace(/\/api\/?$/, "").replace(/\/+$/, "")}/invite/${token}`;
}

/** Server: 410 expired/revoked/used, 400 own or malformed, 403 blocked. */
export function inviteErrorMessage(status: number | undefined): string {
  if (status === 410) return "This invite has expired, was revoked, or was already used. Ask for a new link.";
  if (status === 400) return "This invite can't be used. It may be your own link, or the code is incomplete.";
  if (status === 403) return "This invite isn't available to you.";
  return "Couldn't accept the invite. Please try again.";
}

/** Terminal invite errors: the pending token should be dropped. */
export function isTerminalInviteError(status: number | undefined): boolean {
  return status === 410 || status === 400 || status === 403;
}

/** Where a freshly signed-in user should land. */
export function postAuthHref(pending: string | null): string {
  const t = pending ? parseInviteInput(pending) : null;
  return t ? `/invite/${t}` : "/(tabs)";
}

export async function clearPendingInvite() {
  await AsyncStorage.removeItem(PENDING_INVITE_KEY).catch(() => undefined);
}

export async function savePendingInvite(token: string) {
  await AsyncStorage.setItem(PENDING_INVITE_KEY, token).catch(() => undefined);
}
export async function takePendingInvite(): Promise<string | null> {
  const t = await AsyncStorage.getItem(PENDING_INVITE_KEY).catch(() => null);
  if (t) await AsyncStorage.removeItem(PENDING_INVITE_KEY).catch(() => undefined);
  return t;
}
/** Reading during authentication must not consume an invite before acceptance. */
export async function readPendingInvite(): Promise<string | null> {
  return AsyncStorage.getItem(PENDING_INVITE_KEY).catch(() => null);
}
