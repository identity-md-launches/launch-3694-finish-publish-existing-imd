// This export keeps entries and term configuration closed independently of chain state.
const enabledActions = new Set(["claim", "refund", "transferOwnership", "acceptOwnership", "settle", "declareShortfall"]);

export const RELEASE_CLOSED = "Sales and wish entries are closed in this release.";

export function canDispatch(functionName: string, fixture = false): boolean {
  return !fixture && enabledActions.has(functionName);
}

export function refundAmounts(
  { launched, outcome, refundsAvailable }: { launched: boolean; outcome: number; refundsAvailable: boolean },
  contribution: bigint,
) {
  const eligible = launched && outcome !== 1; // V1 Settled can retain historical contribution records.
  return {
    refundable: eligible && refundsAvailable ? contribution : 0n,
    contingent: eligible && outcome === 0 && !refundsAvailable ? contribution : 0n,
  };
}
