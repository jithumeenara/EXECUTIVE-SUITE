/** Audit entries that record a read, not a change. They must not make open pages refresh. */
export const READ_ONLY_AUDIT_ACTIONS = ["attachment.view", "audit.export"];
