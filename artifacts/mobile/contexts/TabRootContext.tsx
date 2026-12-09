import React, { createContext, useContext } from "react";

/**
 * True when a screen is rendered as a top-level tab (Messages, Vault, Calendar)
 * instead of being pushed from somewhere. Back buttons hide themselves and the
 * profile avatar shows in their header instead.
 */
const TabRootContext = createContext(false);

export function TabRoot({ children }: { children: React.ReactNode }) {
  return <TabRootContext.Provider value>{children}</TabRootContext.Provider>;
}

export function useIsTabRoot(): boolean {
  return useContext(TabRootContext);
}
