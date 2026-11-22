// Two-stage rollout: expand/archive first, cleanup second, enforce last.
// This affects schema tooling only, never application startup or auth.
export const integrityConstraints = process.env.DB_INTEGRITY_STAGE !== "expand";
