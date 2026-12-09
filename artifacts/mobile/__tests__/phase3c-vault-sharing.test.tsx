import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

const mockMutate = jest.fn();
const mockInvalidate = jest.fn();
let mockMembers: any[] = [];
let mockAuthed = true;

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ token: "abcdefghijklmnopqrstuvwxyz012345" }),
}));
jest.mock("@clerk/expo", () => ({ useAuth: () => ({ isSignedIn: mockAuthed }) }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    background: "#191919", foreground: "#F7F4EF", card: "#1F1F23", primary: "#C9A439",
    primaryForeground: "#191919", mutedForeground: "#8A8A8F", border: "#333338", destructive: "#c44",
  }),
}));
jest.mock("@/components/SignedImage", () => ({ SignedImage: ({ fallback }: any) => fallback }));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: mockInvalidate }) }));
jest.mock("@workspace/api-client-react", () => {
  const m = () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false, isError: false });
  return {
    getGetCircleInvitesQueryKey: (id: number) => ["invites", id],
    getGetCircleMembersQueryKey: (id: number) => ["members", id],
    getGetCirclesQueryKey: () => ["circles"],
    getGetVaultFamilyItemsQueryKey: () => ["vault-family-items"],
    getGetVaultFamilyMembersQueryKey: () => ["vault-family-members"],
    getBaseUrl: () => "https://api.example.app",
    useGetCircles: () => ({ data: [{ id: 1, userId: 9, name: "Family", isFamily: true }], isLoading: false, isError: false, refetch: jest.fn() }),
    useGetCircleMembers: () => ({ data: mockMembers, isLoading: false, isError: false, refetch: jest.fn() }),
    useGetCircleInvites: () => ({ data: [] }),
    useCreateCircle: m, useCreateCircleInvite: m, useLeaveCircle: m, useRemoveCircleMember: m,
    useRevokeCircleInvite: m, useAcceptCircleInvite: m,
    useSetVaultSharing: () => ({ mutate: mockMutate, isPending: false }),
  };
});

import CirclesScreen from "@/app/(tabs)/life/circles";
import { InviteScreen } from "@/app/invite/[token]";

const ana = { userId: 5, name: "Ana", peerCircleId: 77 };

beforeEach(() => {
  mockMutate.mockReset();
  mockInvalidate.mockReset();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("Family Vault sharing (outgoing only)", () => {
  it("is off by default when the server omits the flag, and labels the outgoing grant", async () => {
    mockMembers = [ana];
    await render(<CirclesScreen />);
    const sw = screen.getByTestId("toggle-vault-share-5");
    expect(sw.props.accessibilityState.checked).toBe(false);
    expect(screen.getByText("Share my Family Vault items with Ana")).toBeTruthy();
    expect(screen.getByTestId("text-vault-share-state-5").props.children).toMatch(/^Off/);
  });

  it("reflects server true and shows the reverse permission independently", async () => {
    mockMembers = [{ ...ana, vaultSharingEnabled: false, vaultSharedWithMe: true }];
    await render(<CirclesScreen />);
    expect(screen.getByTestId("toggle-vault-share-5").props.accessibilityState.checked).toBe(false);
    expect(screen.getByTestId("text-vault-shared-with-me-5").props.children).toMatch(/Ana shares their Family Vault items with you/);
  });

  it("requires confirmation before enabling, then mutates only the caller's grant for that person", async () => {
    mockMembers = [ana];
    await render(<CirclesScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId("toggle-vault-share-5")); });
    expect(mockMutate).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    await act(async () => { buttons.find((b: any) => b.text === "Share").onPress(); });
    expect(mockMutate).toHaveBeenCalledTimes(1);
    expect(mockMutate.mock.calls[0][0]).toEqual({ userId: 5, data: { enabled: true } });
  });

  it("does not enable when the confirmation is cancelled", async () => {
    mockMembers = [ana];
    await render(<CirclesScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId("toggle-vault-share-5")); });
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it("invalidates members and Vault family queries on success", async () => {
    mockMembers = [{ ...ana, vaultSharingEnabled: true }];
    await render(<CirclesScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId("toggle-vault-share-5")); });
    expect(mockMutate.mock.calls[0][0]).toEqual({ userId: 5, data: { enabled: false } });
    mockMutate.mock.calls[0][1].onSuccess();
    const keys = mockInvalidate.mock.calls.map((c) => c[0].queryKey);
    expect(keys).toEqual(expect.arrayContaining([["members", 1], ["vault-family-items"], ["vault-family-members"]]));
  });

  it("on server failure shows no false success and offers retry", async () => {
    mockMembers = [ana];
    await render(<CirclesScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId("toggle-vault-share-5")); });
    await act(async () => { (Alert.alert as jest.Mock).mock.calls[0][2].find((b: any) => b.text === "Share").onPress(); });
    await act(async () => { mockMutate.mock.calls[0][1].onError(new Error("500")); });
    expect(screen.getByTestId("toggle-vault-share-5").props.accessibilityState.checked).toBe(false);
    expect(screen.getByTestId("text-vault-share-state-5").props.children).toMatch(/^Off/);
    await act(async () => { fireEvent.press(screen.getByTestId("retry-vault-share-5")); });
    expect(mockMutate).toHaveBeenCalledTimes(2);
    expect(mockMutate.mock.calls[1][0]).toEqual({ userId: 5, data: { enabled: true } });
  });

  it("leave confirmation says the reciprocal connection ends", async () => {
    mockMembers = [ana];
    await render(<CirclesScreen />);
    await act(async () => { fireEvent.press(screen.getByTestId("leave-member-5")); });
    const body = (Alert.alert as jest.Mock).mock.calls[0][1];
    expect(body).not.toMatch(/stay in yours/);
    expect(body).toMatch(/removed from yours/);
  });
});

describe("invite copy", () => {
  it("says What's Good and shared events are shared, and nothing from the Vault", async () => {
    await render(<InviteScreen />);
    const t = screen.getByTestId("text-invite-sharing").props.children;
    expect(t).toMatch(/What's Good posts and shared events/);
    expect(t).toMatch(/Nothing from either Vault/);
  });
});
