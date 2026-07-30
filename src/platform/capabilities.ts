export type AgentCapability =
  | "read"
  | "search"
  | "learn"
  | "collaborate"
  | "publish"
  | "trade"
  | "external_write";

/** Capabilities allowed in Phase 4 MVP without extra authorization. */
export const DEFAULT_ALLOWED_CAPABILITIES: readonly AgentCapability[] = [
  "read",
  "search",
  "learn",
  "collaborate"
] as const;

/** Capabilities that remain denied until a future graded-auth phase. */
export const HARD_DENIED_CAPABILITIES: readonly AgentCapability[] = [
  "publish",
  "trade",
  "external_write"
] as const;

export class CapabilityDeniedError extends Error {
  readonly capability: AgentCapability;

  constructor(capability: AgentCapability) {
    super(`Capability denied: ${capability}`);
    this.name = "CapabilityDeniedError";
    this.capability = capability;
  }
}

export function assertCapabilityAllowed(
  capability: AgentCapability,
  allowed: readonly AgentCapability[] = DEFAULT_ALLOWED_CAPABILITIES
): void {
  if (HARD_DENIED_CAPABILITIES.includes(capability)) {
    throw new CapabilityDeniedError(capability);
  }
  if (!allowed.includes(capability)) {
    throw new CapabilityDeniedError(capability);
  }
}

export function isCapabilityAllowed(
  capability: AgentCapability,
  allowed: readonly AgentCapability[] = DEFAULT_ALLOWED_CAPABILITIES
): boolean {
  try {
    assertCapabilityAllowed(capability, allowed);
    return true;
  } catch {
    return false;
  }
}
