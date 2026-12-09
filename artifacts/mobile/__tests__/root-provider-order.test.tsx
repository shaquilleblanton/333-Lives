/** Render the real root with the real query provider and auth bridge.
 * Mocking useQueryClient itself would conceal a provider-order startup crash. */
import React from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { completeOnboarding } from "../utils/onboarding";
const mockSetter = jest.fn(), mockCapture = jest.fn(), mockToken = jest.fn(async () => "synthetic-unit-token");
let mockSignedIn = false;
let mockPathname = "/invite/synthetic-test-token";
const mockRedirect = jest.fn();
jest.mock("@workspace/api-client-react", () => ({ setBaseUrl: jest.fn(), setAuthTokenGetter: (...args: unknown[]) => mockSetter(...args) }));
jest.mock("@clerk/expo", () => ({
  useUser: () => ({ user: null }),
  useAuth: () => ({ isLoaded: true, isSignedIn: mockSignedIn, userId: mockSignedIn ? "synthetic-unit-user" : null, getToken: mockToken }),
  ClerkProvider: ({ children }: any) => children, ClerkLoaded: ({ children }: any) => children, ClerkLoading: () => null,
}));
jest.mock("@clerk/expo/token-cache", () => ({ tokenCache: {} }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(async () => "true"), setItem: jest.fn(async () => {}) }));
jest.mock("@expo-google-fonts/inter", () => ({ useFonts: () => [true, null], Inter_400Regular: 1, Inter_500Medium: 1, Inter_600SemiBold: 1, Inter_700Bold: 1 }));
jest.mock("@expo-google-fonts/dm-sans", () => ({ DMSans_400Regular: 1, DMSans_500Medium: 1, DMSans_600SemiBold: 1 }));
jest.mock("@expo-google-fonts/playfair-display", () => ({ PlayfairDisplay_500Medium: 1, PlayfairDisplay_600SemiBold: 1, PlayfairDisplay_700Bold: 1, PlayfairDisplay_500Medium_Italic: 1 }));
jest.mock("expo-splash-screen", () => ({ preventAutoHideAsync: jest.fn(), hideAsync: jest.fn() }));
jest.mock("@sentry/react-native", () => ({ init: jest.fn(), wrap: (component: unknown) => component, captureException: (...args: unknown[]) => mockCapture(...args) }));
jest.mock("@/contexts/ThemeContext", () => ({ ThemeProvider: ({ children }: any) => children }));
jest.mock("@/utils/signedMedia", () => ({ clearSignedMedia: jest.fn() }));
jest.mock("react-native-safe-area-context", () => ({ SafeAreaProvider: ({ children }: any) => children }));
jest.mock("react-native-gesture-handler", () => ({ GestureHandlerRootView: ({ children }: any) => children }));
jest.mock("react-native-keyboard-controller", () => ({ KeyboardProvider: ({ children }: any) => children }));
jest.mock("expo-router", () => {
  const { View } = require("react-native");
  return {
    usePathname: () => mockPathname,
    Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
    Stack: Object.assign(({ children }: any) => <View testID="real-root-stack">{children}</View>, { Screen: () => null }),
  };
});
import RootLayout from "../app/_layout";
afterEach(async () => {
  await cleanup(); mockSetter.mockClear(); mockCapture.mockClear(); mockRedirect.mockClear();
  mockSignedIn = false; mockPathname = "/invite/synthetic-test-token";
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue("true");
  (AsyncStorage.setItem as jest.Mock).mockResolvedValue(undefined);
});
it.each([false, true])("boots the real root with auth bridge inside the query provider (signed in: %s)", async signedIn => {
  mockSignedIn = signedIn;
  const screen = await render(<RootLayout />);
  await waitFor(() => expect(screen.getByTestId("real-root-stack")).toBeTruthy());
  expect(screen.queryByText("Something went wrong")).toBeNull();
  expect(mockCapture).not.toHaveBeenCalled();
  expect(mockSetter).toHaveBeenCalledWith(signedIn ? mockToken : null);
});
it("does not redirect back to the tour after Get Started, even when persisting the flag fails", async () => {
  mockPathname = "/";
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  (AsyncStorage.setItem as jest.Mock).mockRejectedValue(new Error("Storage full"));
  const screen = await render(<RootLayout />);
  await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith("/onboarding"));
  mockRedirect.mockClear();
  await act(async () => { await completeOnboarding(href => { mockPathname = href; }); });
  await screen.rerender(<RootLayout />);
  expect(mockPathname).toBe("/(auth)/sign-up");
  expect(mockRedirect).not.toHaveBeenCalled();
  expect(screen.getByTestId("real-root-stack")).toBeTruthy();
});
it("mounts the onboarding screen's stack instead of self-redirecting forever on its own path", async () => {
  mockPathname = "/onboarding";
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  const screen = await render(<RootLayout />);
  await waitFor(() => expect(screen.getByTestId("real-root-stack")).toBeTruthy());
  expect(mockRedirect).not.toHaveBeenCalled();
});
