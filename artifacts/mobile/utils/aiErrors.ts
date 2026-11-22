/** Friendly copy for AI quota/consent errors (403 consent required, 429 daily cap). */
export function aiErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object" && "status" in err) {
    const s = (err as { status?: unknown }).status;
    if (typeof s === "number") return s;
  }
  const msg = err instanceof Error ? err.message : "";
  const m = /\((\d{3})\)/.exec(msg);
  return m ? Number(m[1]) : undefined;
}

export function aiErrorMessage(err: unknown, kind: "affirmation" | "coach" | "chat"): string {
  const status = aiErrorStatus(err);
  if (status === 403) return "Coach is turned off. You can turn it on in Profile.";
  if (status === 429) {
    if (kind === "affirmation") return "You've already received today's affirmation. A new one arrives tomorrow.";
    if (kind === "coach") return "You've used today's coach refreshes. Your latest insight is still here.";
    return "You've reached today's chat limit. It resets tomorrow.";
  }
  if (kind === "chat") return "Couldn't send message. Please try again.";
  if (kind === "coach") return "Couldn't load insights. Check your connection and try again.";
  return "Couldn't generate an affirmation. Please try again.";
}

export function aiAllowed(settings: { enabled: boolean; consentAt: string | null } | undefined): boolean {
  return !!settings && settings.enabled && !!settings.consentAt;
}
