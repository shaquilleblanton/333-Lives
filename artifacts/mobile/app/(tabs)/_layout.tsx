import { useAuth } from "@clerk/expo";
import { BlurView } from "expo-blur";

import { Redirect, Tabs } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Platform, StyleSheet, View, useColorScheme } from "react-native";

import { useColors } from "@/hooks/useColors";
import { ReminderLifecycle } from "@/components/ReminderLifecycle";
import { FeatureRouteGuard } from "@/components/FeatureRouteGuard";

function AuthLoading() {
  const colors = useColors();
  return <View style={{ flex: 1, backgroundColor: colors.background }} />;
}

function ClassicTabLayout() {
  const colors = useColors();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === "dark";
  const isIOS = Platform.OS === "ios";
  const isWeb = Platform.OS === "web";

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        headerShown: false,
        tabBarLabelStyle: { fontFamily: "DMSans_500Medium", fontSize: 11 },
        tabBarStyle: {
          position: "absolute",
          backgroundColor: isIOS ? "transparent" : colors.background,
          borderTopWidth: isWeb ? 1 : 0,
          borderTopColor: colors.border,
          elevation: 0,
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () =>
          isIOS ? (
            <BlurView
              intensity={100}
              tint={isDark ? "dark" : "light"}
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.background },
              ]}
            />
          ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Today",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="sun.max" tintColor={color} size={24} />
            ) : (
              <Feather name="sun" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="habits"
        options={{
          title: "Habits",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="checkmark.circle" tintColor={color} size={24} />
            ) : (
              <Feather name="check-circle" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: "Messages",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="envelope" tintColor={color} size={24} />
            ) : (
              <Feather name="mail" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="vault"
        options={{
          title: "Vault",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="lock.shield" tintColor={color} size={24} />
            ) : (
              <Feather name="shield" size={22} color={color} />
            ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: "Calendar",
          tabBarIcon: ({ color }) =>
            isIOS ? (
              <SymbolView name="calendar" tintColor={color} size={24} />
            ) : (
              <Feather name="calendar" size={22} color={color} />
            ),
        }}
      />
      {/* Not in the tab bar — reached by push (Profile via the header avatar). */}
      <Tabs.Screen name="profile"         options={{ href: null }} />
      <Tabs.Screen name="life"            options={{ href: null }} />
      <Tabs.Screen name="memos"           options={{ href: null }} />
      <Tabs.Screen name="pulse"           options={{ href: null }} />
      <Tabs.Screen name="growth"          options={{ href: null }} />
      <Tabs.Screen name="memories"        options={{ href: null }} />
      <Tabs.Screen name="streak"          options={{ href: null }} />
      <Tabs.Screen name="feedback"        options={{ href: null }} />
      <Tabs.Screen name="ai-chat"         options={{ href: null }} />
      <Tabs.Screen name="ai-coach"        options={{ href: null }} />
      <Tabs.Screen name="ai-affirmations" options={{ href: null }} />
      <Tabs.Screen name="blocked-people"  options={{ href: null }} />
    </Tabs>
  );
}

export default function TabLayout() {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) return <AuthLoading />;
  if (!isSignedIn) return <Redirect href="/(auth)/sign-in" />;

  return <><ReminderLifecycle /><FeatureRouteGuard /><ClassicTabLayout /></>;
}
