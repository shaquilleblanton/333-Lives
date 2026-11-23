import { useSignIn } from "@clerk/expo";
import { useRef, useState } from "react";

export type SignInMethod = "email" | "phone" | "totp" | "backup";
export type SignInStage = "credentials" | "verification" | "reset-email" | "reset-code" | "new-password" | "unsupported";
type Attempt = ReturnType<typeof useSignIn>["signIn"];
type Navigate = NonNullable<Parameters<Attempt["finalize"]>[0]>["navigate"];
const strategies: Record<string, SignInMethod> = { email_code: "email", phone_code: "phone", totp: "totp", backup_code: "backup" };
export const methodLabels: Record<SignInMethod, string> = { email: "Email code", phone: "Text message code", totp: "Authenticator code", backup: "Backup code" };

export function authErrorMessage(error: unknown): string {
  if (error && typeof error === "object") {
    const value = error as { longMessage?: string; message?: string };
    if (value.longMessage || value.message) return value.longMessage || value.message!;
  }
  return "We couldn't complete that step. Please try again.";
}

/** Core-v3 Clerk steps; never finalize an incomplete authentication attempt. */
export function useSignInSteps(navigate: Navigate) {
  const context = useSignIn();
  const { signIn } = context;
  const [stage, setStage] = useState<SignInStage>("credentials");
  const [method, setMethod] = useState<SignInMethod>("email");
  const [second, setSecond] = useState(false);
  const [methods, setMethods] = useState<SignInMethod[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const running = useRef(false);

  async function run(task: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setWorking(true); setMessage(null);
    try { await task(); } catch (error) { setMessage(authErrorMessage(error)); }
    finally { running.current = false; setWorking(false); }
  }
  function check(result: { error: unknown }) {
    if (result.error) { setMessage(authErrorMessage(result.error)); return false; }
    return true;
  }
  async function send(kind: SignInMethod, isSecond: boolean) {
    if (kind === "totp" || kind === "backup") return;
    const result = isSecond
      ? await (kind === "email" ? signIn.mfa.sendEmailCode() : signIn.mfa.sendPhoneCode())
      : await (kind === "email" ? signIn.emailCode.sendCode() : signIn.phoneCode.sendCode());
    check(result);
  }
  async function prepare(kind: SignInMethod, isSecond: boolean) {
    setMethod(kind); setSecond(isSecond); setStage("verification");
    await send(kind, isSecond);
  }
  async function advance() {
    switch (signIn.status) {
      case "complete":
        check(await signIn.finalize({ navigate })); return;
      case "needs_new_password":
        setStage("new-password"); return;
      case "needs_identifier":
        setStage("credentials"); setMessage("Enter your email to continue."); return;
      case "needs_first_factor":
      case "needs_second_factor":
      case "needs_client_trust": {
        const isSecond = signIn.status !== "needs_first_factor";
        const factors = isSecond ? signIn.supportedSecondFactors : signIn.supportedFirstFactors;
        const available = [...new Set((factors ?? []).map(f => strategies[f.strategy]).filter(Boolean))];
        setMethods(available);
        const preferred = signIn.status === "needs_client_trust" ? "email" : "totp";
        const selected = available.includes(preferred) ? preferred : available[0];
        if (selected) { await prepare(selected, isSecond); return; }
        if (!isSecond && factors?.some(f => f.strategy === "password")) {
          setStage("credentials"); setMessage("Enter your password to continue."); return;
        }
        setStage("unsupported");
        setMessage("This account needs another verification method. Start again and use Google, or contact support."); return;
      }
      case "needs_protect_check":
        setStage("unsupported");
        setMessage("Additional security verification is required. Start again and use another sign-in method, or contact support."); return;
      default:
        setStage("credentials");
        setMessage("Sign-in hasn't completed. Please try again."); return;
    }
  }
  return {
    ...context, stage, method, methods, second, message, setMessage,
    busy: working || context.fetchStatus === "fetching",
    advance: () => run(advance),
    password: (emailAddress: string, password: string) => run(async () => {
      if (check(await signIn.password({ emailAddress: emailAddress.trim(), password }))) await advance();
    }),
    emailCode: (emailAddress: string) => run(async () => {
      if (check(await signIn.emailCode.sendCode({ emailAddress: emailAddress.trim() }))) {
        setMethods(["email"]); setSecond(false); setMethod("email"); setStage("verification");
      }
    }),
    choose: (kind: SignInMethod) => run(() => prepare(kind, second)),
    verify: (code: string) => run(async () => {
      const value = { code: code.trim() };
      const result = stage === "reset-code" ? await signIn.resetPasswordEmailCode.verifyCode(value)
        : second ? await (method === "email" ? signIn.mfa.verifyEmailCode(value)
          : method === "phone" ? signIn.mfa.verifyPhoneCode(value)
          : method === "totp" ? signIn.mfa.verifyTOTP(value) : signIn.mfa.verifyBackupCode(value))
        : await (method === "email" ? signIn.emailCode.verifyCode(value) : signIn.phoneCode.verifyCode(value));
      if (check(result)) await advance();
    }),
    forgot: () => { setMessage(null); setStage("reset-email"); },
    requestReset: (emailAddress: string) => run(async () => {
      if (!check(await signIn.create({ identifier: emailAddress.trim() }))) return;
      if (check(await signIn.resetPasswordEmailCode.sendCode())) setStage("reset-code");
    }),
    resend: () => run(async () => {
      if (stage === "reset-code") check(await signIn.resetPasswordEmailCode.sendCode());
      else await send(method, second);
    }),
    newPassword: (password: string, confirm: string) => run(async () => {
      if (!password || password !== confirm) { setMessage("Your new passwords must match."); return; }
      if (check(await signIn.resetPasswordEmailCode.submitPassword({ password, signOutOfOtherSessions: true }))) await advance();
    }),
    restart: () => run(async () => { await signIn.reset(); setStage("credentials"); setMethod("email"); setMethods([]); }),
  };
}
