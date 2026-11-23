import AsyncStorage from "@react-native-async-storage/async-storage";
const listeners = new Set<() => void>();
export function subscribeOnboardingComplete(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/** A storage failure must never prevent a new user from reaching registration. */
export async function completeOnboarding(navigate: (href: "/(auth)/sign-up") => void) {
  try { await AsyncStorage.setItem("hasSeenOnboarding", "true"); } catch { /* registration still works */ }
  // The root remains mounted during navigation; its cached gate must change too.
  for (const listener of listeners) listener();
  navigate("/(auth)/sign-up");
}
