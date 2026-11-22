export const PENDING_INVITE_KEY = "333-lives-pending-invite";

export function parseInviteInput(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  const m = /invite\/([A-Za-z0-9_\-.~]+)/.exec(s);
  const token = m ? m[1] : s;
  return /^[A-Za-z0-9_\-.~]{20,200}$/.test(token) ? token : null;
}

export function inviteUrl(origin: string, basePath: string, token: string): string {
  return `${origin}${basePath}/invite/${token}`;
}

export function savePendingInvite(token: string) {
  try { sessionStorage.setItem(PENDING_INVITE_KEY, token); } catch { /* ignore */ }
}
export function readPendingInvite(): string | null {
  try { return sessionStorage.getItem(PENDING_INVITE_KEY); } catch { return null; }
}
export function clearPendingInvite() {
  try { sessionStorage.removeItem(PENDING_INVITE_KEY); } catch { /* ignore */ }
}

/** navigator.share when available, else clipboard. Returns how it was shared. */
export async function shareOrCopy(text: string, url: string): Promise<"shared" | "copied" | "failed"> {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share({ title: "333 Lives invite", text, url });
      return "shared";
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "failed";
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
}

/** Server: 410 expired/revoked/used, 400 own or malformed, 403 blocked. */
export function inviteErrorMessage(status: number | undefined): string {
  if (status === 410) return "This invite has expired, was revoked, or was already used. Ask for a new link.";
  if (status === 400) return "This invite can't be used. It may be your own link, or the code is incomplete.";
  if (status === 403) return "This invite isn't available to you.";
  return "Couldn't accept the invite. Please try again.";
}

export function isTerminalInviteError(status: number | undefined): boolean {
  return status === 410 || status === 400 || status === 403;
}
