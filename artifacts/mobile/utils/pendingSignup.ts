import type { useSSO } from "@clerk/expo";
type Result = Awaited<ReturnType<ReturnType<typeof useSSO>["startSSOFlow"]>>;
/** In-memory only: never persist session credentials in app storage. */
let pending: Pick<Result, "createdSessionId" | "setActive"> & { email?: string } | null = null;
export const getPendingSignup = () => pending;
export function setPendingSignup(result: Pick<Result, "createdSessionId" | "setActive" | "signUp"> & { provider?: string }) {
  pending = { createdSessionId: result.createdSessionId, setActive: result.setActive, email: result.signUp?.emailAddress ?? undefined };
}
export function clearPendingSignup() { pending = null; }
