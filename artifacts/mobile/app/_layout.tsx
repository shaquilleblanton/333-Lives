import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
} from "@expo-google-fonts/dm-sans";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import {
  PlayfairDisplay_500Medium,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
  PlayfairDisplay_500Medium_Italic,
} from "@expo-google-fonts/playfair-display";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ClerkLoaded, ClerkLoading, ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { setBaseUrl, redactTelemetry } from "@workspace/api-client-react";
import { Redirect, Stack, usePathname } from "expo-router";
import * as Sentry from "@sentry/react-native";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthTokenBridge } from "@/components/AuthTokenBridge";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { subscribeOnboardingComplete } from "@/utils/onboarding";

// Crash reporting — no-ops when EXPO_PUBLIC_SENTRY_DSN is absent (dev builds).
Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
  enabled: !!process.env.EXPO_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.2,
  environment: __DEV__ ? "development" : "production",
  beforeSend: redactTelemetry,
  beforeSendTransaction: redactTelemetry,
  beforeSendSpan: redactTelemetry,
});

// Expo bundles run outside the web proxy and need absolute URLs to reach the
// shared API server. The domain is injected at build time.
setBaseUrl(`https://${process.env.EXPO_PUBLIC_DOMAIN}`);

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();


function RootLayoutNav() {
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState(false);
  const pathname = usePathname();
  // Invite deep links must survive first launch, so skip the tour redirect there.
  const onInvite = pathname?.startsWith("/invite") ?? false;
  useEffect(() => subscribeOnboardingComplete(() => setHasSeenOnboarding(true)), []);

  useEffect(() => {
    AsyncStorage.getItem("hasSeenOnboarding")
      .then((val) => {
        setHasSeenOnboarding(val === "true");
        setOnboardingChecked(true);
      })
      .catch(() => {
        // Storage read failed (e.g. device storage unavailable).
        // Default to showing onboarding — safer than hanging on a blank screen.
        setHasSeenOnboarding(false);
        setOnboardingChecked(true);
      });
  }, []);

  if (!onboardingChecked) return null;

  return (
    <>
      {!hasSeenOnboarding && !onInvite && pathname !== "/onboarding" && <Redirect href={"/onboarding" as any} />}
      <Stack screenOptions={{ headerBackTitle: "Back" }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, animation: "fade" }} />
        <Stack.Screen name="day-detail" options={{ headerShown: false }} />
        <Stack.Screen name="review" options={{ headerShown: false }} />
        <Stack.Screen name="help" options={{ headerShown: false }} />
        <Stack.Screen name="instructions" options={{ headerShown: false }} />
        <Stack.Screen name="invite/[token]" options={{ headerShown: false }} />
        <Stack.Screen name="invite/index" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    PlayfairDisplay_500Medium,
    PlayfairDisplay_600SemiBold,
    PlayfairDisplay_700Bold,
    PlayfairDisplay_500Medium_Italic,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      // Hold the splash for at least 1.5 s so it doesn't flash past on fast devices.
      const timer = setTimeout(() => SplashScreen.hideAsync(), 1500);
      return () => clearTimeout(timer);
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
      <ErrorBoundary onError={(error, stack) => Sentry.captureException(error, { extra: { stack } })}>
        <ClerkProvider
          tokenCache={tokenCache}
          publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!}
          proxyUrl={process.env.EXPO_PUBLIC_CLERK_PROXY_URL || undefined}
        >
          <ClerkLoading>
            <View style={{ flex: 1, backgroundColor: "#191919", alignItems: "center", justifyContent: "center" }}>
              <ActivityIndicator color="#888888" size="large" />
            </View>
          </ClerkLoading>
          <ClerkLoaded>
            <QueryClientProvider client={queryClient}>
              <AuthTokenBridge />
              <GestureHandlerRootView>
                <KeyboardProvider>
                  <RootLayoutNav />
                </KeyboardProvider>
              </GestureHandlerRootView>
            </QueryClientProvider>
          </ClerkLoaded>
        </ClerkProvider>
      </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

// Sentry.wrap registers the native JS engine crash handler and unhandled
// promise rejection listener at the top level — required for @sentry/react-native v8+.
export default Sentry.wrap(RootLayout);
