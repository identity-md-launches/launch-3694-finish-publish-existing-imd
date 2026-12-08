# IMD Christmas Tree V2 terms

`ImdChristmasTreeV2` is a standalone, undeployed adaptation of `ImdChristmasTree`. Use `0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9` as the constructor’s initial owner and immutable founder and operations beneficiary. Ownership can subsequently move through the existing two-step transfer. This delivery contains no launch configuration.

## Configuration and launch

1. The owner calls `setFailureRule` with an explicit supported choice. Read `failureRuleConfigured()` before interpreting `failureRule()`. Solidity returns enum value 0 on a fresh deployment and the configuration flag starts false.
2. The owner supplies a future entry deadline as UTC Unix seconds and a settlement duration in seconds. The deadline must be within 366 days at both setting and freeze. The window must be greater than zero and no longer than 365 days.
3. The owner supplies an independent judge address, distinct from the current owner, pending owner and immutable fee beneficiary. The configured judge cannot be nominated for ownership, including before freeze. To nominate a former draft judge, first appoint a different judge before freezing terms.
4. The owner supplies ten ordered winner shares in basis points totaling 10,000. Each position corresponds to the wish ID at the same position in `settle`. Zero shares are supported, and settlement still requires ten distinct valid wish IDs. The last positive share receives any rounding remainder.
5. The owner commits the exact published judging policy bytes via a nonzero SHA-256 digest and may include a URI. The policy should describe the selected timing and the qualifying and judging criteria, with equal eligibility for free wishes. The owner also supplies a nonzero slot data version and the nonzero SHA-256 digest of the exact slot dataset bytes.
6. The owner reviews the published inputs and calls `freezeTerms()`. This validates and locks all the terms and emits `TermsFrozen`. Verify the onchain values against the published policy and slot files. The owner may later call `launch()` in a separate transaction before the frozen deadline. Only launch opens purchases and free wish submission, and both close at the deadline. An expired frozen configuration whose sale never opened cannot launch.

## Timing and judging

Let **D** be the entry deadline and **E** be `settlementEnd()` (D plus the configured settlement window).

| Condition | V1 and V2 `RefundBuyers` (0) | V2 `RefundAtSettlementEnd` (2) |
| --- | --- | --- |
| Under ten wishes recorded at D | Gift refunds open at D | Gift refunds open at E |
| Judge declares a qualifying shortfall in [D, E) | Gift refunds open upon declaration | Gift refunds open at E |
| Ten or more recorded wishes, no declaration and no settlement | Gift refunds open at E | Gift refunds open at E |
| Successful settlement | Gift pool credited to winners | Gift pool credited to winners |

`KeepOpen` (1) is reserved and rejected in both contracts. V1 supports only rule 0. In both versions only the judge may settle or declare that fewer than ten recorded wishes qualify. A declaration permanently excludes settlement. V2 accepts declarations only in [D, E), while V1 also permits a declaration at or after E if its outcome is still pending. Under V2's deferred rule, `shortfallDeclared()` becomes true immediately and `outcome()` remains pending until the first refund credit. Use `refundsAvailable()` for the time-dependent eligibility flag, including after automatic timeout before any buyer calls `refund()`.

Settlement requires at least ten recorded wishes and ten distinct valid wish IDs. V2 explicitly checks the recorded count, so an attempt with insufficient wishes fails with `SettlementUnavailable` under either rule. At E, settlement is already closed and the refund fallback requires no action by the judge or owner.

Purchases and referrals confer no special eligibility or weight. Free and purchase-submitted entries use the same wish IDs and records. Each wallet enters at most once, while individual ornaments can retain their own public wish strings.

## Credits and reserves

An eligible direct referrer already owns an ornament and differs from the buyer. That purchase credits 25% to that referrer and 60% to the gift pool. Without an eligible referrer the gift pool receives 85%. The immutable beneficiary receives the combined 10% founder and 5% operations shares. There is no second-level referral.

`treasuryContribution(account)` tracks the buyer's original gift contributions, net of refund credits. It can still show historical contributions after settlement. Use `refundableAmount(account)` for the amount the wallet can credit now. A successful `refund()` debits the gift pool and credits the buyer's pull balance by the exact contribution. Use `claimable(account)` for all credited withdrawals, including any fees, winnings or already credited refunds. `claim()` pays that balance to the calling wallet.

`reserveLiabilities()` returns `(giftPool, pullBalances, total)` in wei. The total is `treasury + totalClaimable`. Refund and settlement crediting move liabilities between these two buckets and preserve the total. A successful claim reduces it. Wallet contribution records are accounted for inside the gift pool and do not form a third bucket. ETH forced into the contract would be outside these tracked obligations.

## ABI and deployment handoff

The generated ABI is `deployments/abi/v2/ImdChristmasTreeV2.json`. It retains the V1 entries with their existing selectors and event topics. Solidity ABI metadata for contract-scoped enums and structs names `ImdChristmasTreeV2`. V2 adds `freezeTerms()`, `termsFrozen()`, `shortfallDeclared()`, `refundableAmount(address)`, `reserveLiabilities()` and the `TermsFrozen()` event. The `setFailureRule(uint8)` selector remains the same, with supported values 0 and 2. Integrations must use the configuration flag, understand rule 2 and handle the separate freeze and launch transactions.

V2 retains 10,000 unique numbered slots, the seven fixed prices, ornament and wish storage and pagination semantics, and pull credits. A V2 deployment starts with empty storage. V1 ornaments, wishes and funds remain at the V1 address and V1 claims use the V1 ABI. Before any replacement launch, reconcile the V1 records at a confirmed block, retain address-qualified historical records in the client, and verify that launching with empty V2 storage is compatible with existing slot and wish commitments. If any state must carry over, a separate reviewed migration design is required. This contract has no state import method. Keep launch closed pending that reconciliation, owner-approved terms, source verification and a reviewed deployment.
