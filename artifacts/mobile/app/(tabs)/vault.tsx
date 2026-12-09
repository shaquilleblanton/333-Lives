import React from "react";

import { TabRoot } from "@/contexts/TabRootContext";
import VaultScreen from "./life/vault";

/** Vault as a top-level tab. Face ID lock is applied inside VaultScreen. */
export default function VaultTab() {
  return (
    <TabRoot>
      <VaultScreen />
    </TabRoot>
  );
}
