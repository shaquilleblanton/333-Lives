import React from "react";
jest.mock("@/components/AppleSignIn", () => ({ AppleSignIn: () => null }));
import { act, render, renderHook, fireEvent, waitFor } from "@testing-library/react-native";
import { useSignInSteps } from "../hooks/useSignInSteps";
import { clearPendingSignup, getPendingSignup } from "../utils/pendingSignup";
import SignInScreen from "../app/(auth)/sign-in";
import { clearPendingInvite, readPendingInvite, savePendingInvite } from "../utils/inviteToken";
import { navigateAfterAuth } from "../utils/authNavigation";

const mockContext: any = {};
const mockReplace = jest.fn(), mockSso = jest.fn();
jest.mock("@clerk/expo", () => ({ useSignIn: () => mockContext, useSSO: () => ({ startSSOFlow: mockSso }) }));
jest.mock("@react-native-async-storage/async-storage", () => require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace, push: jest.fn() }), Link: ({ children }: any) => children }));
jest.mock("expo-auth-session", () => ({ makeRedirectUri: () => "lives333://sso-callback" }));
jest.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: jest.fn(), warmUpAsync: jest.fn(), coolDownAsync: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@/components/KeyboardAwareScrollViewCompat", () => ({ KeyboardAwareScrollViewCompat: ({ children }: any) => children }));
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({ background: "#191919", foreground: "#fff", mutedForeground: "#aaa", card: "#222", border: "#333", primary: "#ca4", primaryForeground: "#000", destructive: "#f00" }) }));

const ok = () => Promise.resolve({ error: null });
let attempt: any;
beforeEach(() => {
  clearPendingSignup(); mockReplace.mockReset(); mockSso.mockReset();
  attempt = {
    status: null, supportedFirstFactors: [{ strategy: "email_code" }],
    supportedSecondFactors: [{ strategy: "email_code" }, { strategy: "totp" }, { strategy: "backup_code" }, { strategy: "phone_code" }],
    password: jest.fn(ok), create: jest.fn(ok), finalize: jest.fn(ok), reset: jest.fn(ok),
    emailCode: { sendCode: jest.fn(ok), verifyCode: jest.fn(ok) },
    phoneCode: { sendCode: jest.fn(ok), verifyCode: jest.fn(ok) },
    mfa: { sendEmailCode: jest.fn(ok), verifyEmailCode: jest.fn(ok), sendPhoneCode: jest.fn(ok), verifyPhoneCode: jest.fn(ok), verifyTOTP: jest.fn(ok), verifyBackupCode: jest.fn(ok) },
    resetPasswordEmailCode: { sendCode: jest.fn(ok), verifyCode: jest.fn(async () => { attempt.status = "needs_new_password"; return { error: null }; }),
      submitPassword: jest.fn(async () => { attempt.status = "complete"; return { error: null }; }) },
  };
  Object.assign(mockContext, { signIn: attempt, errors: { fields: {}, global: [] }, fetchStatus: "idle" });
});
afterEach(clearPendingSignup);
const enterStatus = (status: string) => attempt.password.mockImplementation(async () => { attempt.status = status; return { error: null }; });

describe("Clerk Core-v3 incomplete sign-in steps", () => {
  it("prepares and verifies a first-factor email code before finalizing", async () => {
    enterStatus("needs_first_factor");
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => { await result.current.password("a@example.com", "password"); });
    expect(result.current.stage).toBe("verification");
    expect(attempt.emailCode.sendCode).toHaveBeenCalledTimes(1);
    expect(attempt.finalize).not.toHaveBeenCalled();
    attempt.emailCode.verifyCode.mockImplementation(async () => { attempt.status = "complete"; return { error: null }; });
    await act(async () => { await result.current.verify("123456"); });
    expect(attempt.emailCode.verifyCode).toHaveBeenCalledWith({ code: "123456" });
    expect(attempt.finalize).toHaveBeenCalledTimes(1);
  });
  it("uses new-device email verification as a second factor", async () => {
    enterStatus("needs_client_trust");
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => { await result.current.password("a@example.com", "password"); });
    expect(result.current.method).toBe("email");
    expect(attempt.mfa.sendEmailCode).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.verify("222222"); });
    expect(attempt.mfa.verifyEmailCode).toHaveBeenCalledWith({ code: "222222" });
    expect(attempt.emailCode.verifyCode).not.toHaveBeenCalled();
    expect(attempt.finalize).not.toHaveBeenCalled();
  });
  it("supports authenticator, backup and text-message second factors", async () => {
    enterStatus("needs_second_factor");
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => { await result.current.password("a@example.com", "password"); });
    expect(result.current.method).toBe("totp");
    await act(async () => { await result.current.verify("123456"); });
    expect(attempt.mfa.verifyTOTP).toHaveBeenCalled();
    await act(async () => { await result.current.choose("backup"); });
    await act(async () => { await result.current.verify("backup-code"); });
    expect(attempt.mfa.verifyBackupCode).toHaveBeenCalledWith({ code: "backup-code" });
    await act(async () => { await result.current.choose("phone"); });
    expect(attempt.mfa.sendPhoneCode).toHaveBeenCalled();
    await act(async () => { await result.current.verify("333333"); });
    expect(attempt.mfa.verifyPhoneCode).toHaveBeenCalledWith({ code: "333333" });
  });
  it("does not advance or finalize when verification returns an error", async () => {
    enterStatus("needs_client_trust");
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => { await result.current.password("a@example.com", "password"); });
    attempt.mfa.verifyEmailCode.mockResolvedValue({ error: { message: "The code is incorrect." } });
    await act(async () => { await result.current.verify("wrong"); });
    expect(result.current.message).toBe("The code is incorrect.");
    expect(result.current.stage).toBe("verification");
    expect(attempt.finalize).not.toHaveBeenCalled();
  });
  it("routes a Protect challenge to an explicit recovery screen rather than ignoring it", async () => {
    enterStatus("needs_protect_check");
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => { await result.current.password("a@example.com", "password"); });
    expect(result.current.stage).toBe("unsupported");
    expect(result.current.message).toMatch(/security verification/i);
    expect(attempt.finalize).not.toHaveBeenCalled();
    await act(async () => { await result.current.restart(); });
    expect(attempt.reset).toHaveBeenCalled(); expect(result.current.stage).toBe("credentials");
  });
  it("completes email reset only after code verification and matching passwords", async () => {
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => { result.current.forgot(); });
    expect(result.current.stage).toBe("reset-email");
    await act(async () => { await result.current.requestReset("a@example.com"); });
    expect(attempt.create).toHaveBeenCalledWith({ identifier: "a@example.com" });
    expect(result.current.stage).toBe("reset-code");
    await act(async () => { await result.current.verify("123456"); });
    expect(result.current.stage).toBe("new-password");
    await act(async () => { await result.current.newPassword("new-password", "different"); });
    expect(attempt.resetPasswordEmailCode.submitPassword).not.toHaveBeenCalled();
    await act(async () => { await result.current.newPassword("new-password", "new-password"); });
    expect(attempt.resetPasswordEmailCode.submitPassword).toHaveBeenCalledWith({ password: "new-password", signOutOfOtherSessions: true });
    expect(attempt.finalize).toHaveBeenCalledTimes(1);
  });
  it("does not send a reset code if identifying the account fails", async () => {
    attempt.create.mockResolvedValue({ error: { message: "Please check your email." } });
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => { await result.current.requestReset("a@example.com"); });
    expect(attempt.resetPasswordEmailCode.sendCode).not.toHaveBeenCalled();
    expect(result.current.message).toMatch(/check your email/);
  });
  it("prevents duplicate concurrent password submissions", async () => {
    let finish!: (value: unknown) => void;
    attempt.password.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const { result } = await renderHook(() => useSignInSteps(jest.fn()));
    await act(async () => {
      const first = result.current.password("a@example.com", "password");
      await result.current.password("a@example.com", "password");
      attempt.status = "complete"; finish({ error: null }); await first;
    });
    expect(attempt.password).toHaveBeenCalledTimes(1);
  });
});

describe("sign-in UI recovery", () => {
  it("preserves the pending invite until it is accepted, including during auth navigation", async () => {
    const token = "phase3b-invite-token-with-enough-length";
    await savePendingInvite(token);
    expect(await readPendingInvite()).toBe(token);
    await navigateAfterAuth({ replace: mockReplace }, value => value);
    expect(mockReplace).toHaveBeenCalledWith(`/invite/${token}`);
    expect(await readPendingInvite()).toBe(token);
    await clearPendingInvite();
  });
  it("shows the forgot-password email step", async () => {
    const screen = await render(<SignInScreen />);
    await fireEvent.press(screen.getByTestId("signin-forgot-password"));
    expect(screen.getByText("Reset your password")).toBeTruthy();
    expect(screen.getByTestId("auth-send-reset")).toBeTruthy();
    expect(screen.queryByTestId("google-age-affirmation")).toBeNull();
  });
  it("sends newly created Google accounts to sign-up age confirmation before activation", async () => {
    const setActive = jest.fn();
    mockSso.mockResolvedValue({ createdSessionId: "new-session", setActive, signIn: { firstFactorVerification: { status: "transferable" } }, signUp: { emailAddress: "new@example.com" } });
    const screen = await render(<SignInScreen />);
    await fireEvent.press(screen.getByTestId("signin-google"));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(auth)/sign-up"));
    expect(setActive).not.toHaveBeenCalled();
    expect(getPendingSignup()?.createdSessionId).toBe("new-session");
  });
});
