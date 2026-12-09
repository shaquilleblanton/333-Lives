import React from "react";

import { TabRoot } from "@/contexts/TabRootContext";
import CalendarScreen from "./life/calendar";

/** Calendar (events + medication reminders) as a top-level tab. */
export default function CalendarTab() {
  return (
    <TabRoot>
      <CalendarScreen />
    </TabRoot>
  );
}
