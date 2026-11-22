---
name: Cleanup audit journal
description: The user's preservation requirement for integrity repairs and managed schema synchronization
---

Use one archive table defined in the Drizzle schema for integrity cleanup.
Keep the original row JSON, source table, reason, removal timestamp and cleanup
run identifier; archive every removed, moved or merged original before mutation.
Dry-run mode reports counts and writes nothing.

**Why:** The user explicitly chose a single schema-defined archive so managed
production schema synchronization recognizes it instead of treating ad hoc
backup tables as unknown. This is a repair audit journal, not full database
backup/recovery infrastructure.

**How to apply:** Preserve this contract for future integrity repair. Never run
production cleanup or publish without the user's authorization. Use managed
recovery/PITR separately; do not keep private journal entries past explicit
account erasure.
