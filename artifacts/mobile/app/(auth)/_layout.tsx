import { useAuth } from "@clerk/expo";
import { Redirect, Stack } from "expo-router";
import React, { useEffect, useState } from "react";

import { postAuthHref, readPendingInvite } from "@/utils/inviteToken";
import { ActivityIndicator, View } from "react-native";

import { useColors } from "@/hooks/useColors";

export default function AuthLayout() {
  const { isLoaded, isSignedIn } = useAuth();
  const colors = useColors();
  // Resume an invite that was opened while signed out.
  const [pending, setPending] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!isSignedIn) return;
    let live = true;
    readPendingInvite().then((t) => { if (live) setPending(t); });
    return () => { live = false; };
  }, [isSignedIn]);

  // Show a spinner instead of a blank screen while Clerk initialises.
  if (!isLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (isSignedIn) {
    if (pending === undefined) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
    return <Redirect href={postAuthHref(pending) as any} />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}
