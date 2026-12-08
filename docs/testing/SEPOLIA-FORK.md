# IMD Christmas Tree V1 Sepolia fork

The Foundry suite runs the published V1 runtime from [the deployment handoff](../../deployments/handoff.json). The test interface is a subset of the [V1 ABI](../../deployments/abi/ImdChristmasTree.json), so changes to the current contract source do not change which contract the suite exercises.

| Snapshot | Value |
| --- | --- |
| Chain | Sepolia, `11155111` |
| Fork block | `12293923` (`0xbb9723`), 2026-12-08 07:10:12 UTC |
| Block hash | `0x43cf31439c0ce8a6626fc233b57a41b665fc0a5f05ab424de7ab71f2034489fc` |
| V1 address | `0xFb0c33907d902e7cc49fad5ce36b2eBC95072D6f` |
| Runtime | 12,515 bytes, Keccak-256 `0xd9b4cb446c250276298d950e342e7cf2d8b3cc9672eb79dc2ca62ca719d4cd85` |
| Original owner and immutable fee beneficiary | `0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9` |
| Starting state | 10,000 slots, 0 ornaments, 0 wishes, 0 ETH balance, treasury and claimable liabilities, outcome `Pending` |

## Run the suite

Run from the checkout root with Foundry and the repository's pinned Solidity 0.8.30 and vendored forge-std. Set the RPC URL to a Sepolia endpoint that serves historical account and storage reads at the pinned block. No signer, funded wallet, or Anvil process is needed.

```bash
SEPOLIA_RPC_URL='https://rpc.sepolia.ethpandaops.io'  # Replace with your historical RPC if needed.
IMD_SEPOLIA_FORK_RPC_URL="$SEPOLIA_RPC_URL" forge test --match-path 'test/sepolia/*.t.sol' -vv
```

All seven tests should pass. A missing or empty `IMD_SEPOLIA_FORK_RPC_URL` skips the fork tests with a reason. To run the ordinary suite without an RPC, even if a stale URL is set, exclude the fork path. Offline builds require the pinned compiler to be available locally. Either command accepts `--use /path/to/solc-0.8.30` for an existing binary.

```bash
forge test --offline --no-match-path 'test/sepolia/*.t.sol'
```

Foundry starts each test from the same fork snapshot and checks the chain, block hash, runtime hash, owner, and fee beneficiary before executing the test. The hash check advances the local block number by one for the EVM's `BLOCKHASH` lookup, then resets it to the pinned height. The endpoint supplies read-only fork data. The owner impersonation, balance funding, role and settings changes, time warps, and all state-changing calls execute inside Forge's ephemeral EVM.

The supported legacy policy, `RefundBuyers`, is an explicit test fixture. It uses a fork-only judge, a deadline 24 hours after the snapshot, a 24-hour settlement window, ten equal winner shares, a fixture policy digest, and the imported V1 slot file digest. The suite also checks that the legacy enum value `KeepOpen` is rejected. These parameters provide test coverage. Production terms still require the owner's approval and configuration.

## Read the published state

These commands query Sepolia directly using the same replaceable URL. Every contract state read is pinned to block 12293923. The two hashes should match the snapshot table. The status-1 handoff receipt records the original owner in the V1 `OwnershipTransferred` log. It is a factory deployment transaction, so the receipt's top-level `contractAddress` is null. [Sepolia block](https://sepolia.etherscan.io/block/12293923) · [Factory deployment receipt](https://sepolia.etherscan.io/tx/0x687c46cd08cccd75c41b62ad8fe30239e6c126189740c439eee1fec27dc28e1b)

```bash
set -o pipefail
TREE=0xFb0c33907d902e7cc49fad5ce36b2eBC95072D6f
BLOCK=12293923
cast chain-id --rpc-url "$SEPOLIA_RPC_URL"
cast block "$BLOCK" --field hash --rpc-url "$SEPOLIA_RPC_URL"
cast code "$TREE" --block "$BLOCK" --rpc-url "$SEPOLIA_RPC_URL" | cast keccak
cast balance "$TREE" --block "$BLOCK" --rpc-url "$SEPOLIA_RPC_URL"

for signature in 'owner()(address)' 'pendingOwner()(address)' 'feeBeneficiary()(address)' \
  'launched()(bool)' 'deadline()(uint256)' 'judge()(address)' 'settlementWindow()(uint256)' \
  'settlementEnd()(uint256)' 'failureRule()(uint8)' 'failureRuleConfigured()(bool)' \
  'judgingPolicySha256()(bytes32)' 'judgingPolicyURI()(string)' 'slotData()(uint16,bytes32)' \
  'SLOT_COUNT()(uint16)' 'ornamentCount()(uint256)' 'wishCount()(uint256)' 'outcome()(uint8)' \
  'prices()(uint256[7])' 'refundsAvailable()(bool)' 'treasury()(uint256)' 'totalClaimable()(uint256)'; do
  cast call "$TREE" "$signature" --block "$BLOCK" --rpc-url "$SEPOLIA_RPC_URL"
done
for rank in {0..9}; do
  cast call "$TREE" 'winnerSharesBps(uint256)(uint16)' "$rank" --block "$BLOCK" --rpc-url "$SEPOLIA_RPC_URL"
done
cast receipt 0x687c46cd08cccd75c41b62ad8fe30239e6c126189740c439eee1fec27dc28e1b \
  --rpc-url "$SEPOLIA_RPC_URL"
cast logs --from-block 12288185 --to-block "$BLOCK" --address "$TREE" --rpc-url "$SEPOLIA_RPC_URL"
```

The snapshot has `launched=false`, no pending owner or judge, a zero deadline and settlement window, ten zero shares, zero policy and slot digests, and an empty policy URI. The enum reads `0` (`RefundBuyers`) because it has the default value. `failureRuleConfigured=false` confirms it was never selected at this snapshot.

## Flow and accounting coverage

| Fork flow | Assertions |
| --- | --- |
| Published snapshot | Closed sales, unset launch settings, empty public records, zero liabilities |
| Purchase, slot race, referral, and claim | Both buyers see slot 42 empty. The first buy succeeds, the second reverts with `SlotTaken` and creates no purchase, wish or credit, then the second buyer succeeds on slot 9999. All seven prices are checked, including 1 wei below and above. |
| Owner and judge | Owner-only setup, judge-only settlement and shortfall, launch prerequisites, frozen configuration, and rejection of `KeepOpen` |
| Ten winners | Rejects an out-of-range and a repeated ID. Settles ten specified IDs out of eleven wishes. Free entrants and both paid entrants receive identical shares of the gift pool, with the referral credited separately. All winners and the fee beneficiary claim. |
| Entry-count shortfall | Nine recorded wishes. Refunds open at the deadline, then both buyers refund and claim. |
| Judge-declared shortfall | Ten recorded wishes. The judge opens refunds before timeout, then both buyers refund and claim. |
| Settlement timeout | Ten recorded wishes. Refunds are blocked one second before expiry and open at expiry, then both buyers refund and claim. |

| Purchase | Price | Gift and refundable amount | Referral | Founder and operations total |
| --- | ---: | ---: | ---: | ---: |
| Alice, no referrer | 0.001 ETH | 0.00085 ETH (85%) | 0 ETH | 0.00015 ETH (15%) |
| Bob, referred by Alice | 0.002 ETH | 0.00120 ETH (60%) | 0.00050 ETH (25%) | 0.00030 ETH (15%) |

V1 combines the founder's 10% and operations' 5% in one immutable beneficiary credit. The purchase assertions track the 0.00205 ETH gift pool and the 0.00095 ETH in combined referral and beneficiary liabilities. In the settlement branch the pool credits 0.000205 ETH per winner. In each refund branch the buyer first receives a pull credit for their original gift amount, then `claim()` transfers ETH. The tests reconcile the contract's ETH balance with treasury plus total claimable after each transition and check that refunding preserves the recorded ornaments and wishes.

The fork sets the transaction gas price to zero for the economic fixtures. Balance changes therefore measure contract transfers exactly. Forge's gas figures are local execution measurements in gas units. A mined wallet transaction's separate gas expense would come from its receipt's `gasUsed × effectiveGasPrice`.

The only live success receipt confirmed here is the historical factory deployment. All purchase, wish, referral, settlement, refund, and claim successes are local fork evidence with no live lifecycle receipts. Slot ordering here models competing on-chain calls. Wallet, reload, and browser behavior require separate evidence.
