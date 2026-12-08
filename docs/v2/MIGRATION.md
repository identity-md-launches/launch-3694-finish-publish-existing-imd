# Sepolia V1 to V2 migration preflight

Production readiness is blocked. The owner has yet to supply the production terms and there is no reviewed V2 deployment. Keep sales closed. A `pass` applies only to the selected phase at the reported finalized block. The guard always reports `launchAuthorized: false`.

## Inputs and commands

Use Node.js 24 and curl from the repository root. Install the existing lockfile with `npm ci --prefix web --no-audit --no-fund`. The guard uses the existing snapshot collector and viem dependency.

```sh
node tools/v2-preflight/preflight.mjs
node tools/v2-preflight/preflight.mjs --terms "$OWNER_TERMS_JSON" --policy "$PUBLISHED_POLICY_FILE"
node tools/v2-preflight/preflight.mjs --phase configured --terms "$OWNER_TERMS_JSON" --policy "$PUBLISHED_POLICY_FILE" --v2-address "$REVIEWED_V2_ADDRESS"
node tools/v2-preflight/preflight.mjs --phase frozen --terms "$OWNER_TERMS_JSON" --policy "$PUBLISHED_POLICY_FILE" --v2-address "$REVIEWED_V2_ADDRESS"
node --test tools/v2-preflight/guard.test.mjs tools/sepolia-snapshot/snapshot.test.mjs
```

The first invocation attempts the read and reports missing choices. The next invocation is the predeployment check. The last two guard invocations require a future address and check the same terms before and after freeze. JSON goes to stdout. Exit 0 means the selected phase passed and exit 1 means blocked. Input file hashes are SHA-256 without a prefix. A completed V1 reconciliation includes the collector inventory digest, the finalized block number, hash and UTC timestamp, and the V1 chain and address. V2 verification also reports the checked runtime hash once identity is established. Preserve reports externally with the reviewed inputs. There is no signing or transaction submission in the tool.

Provide an owner-approved JSON object with all of these fields. Keep the actual production file out of this delivery.

| Field | Required value |
| --- | --- |
| `failureRule` | Explicit integer `0` for `RefundBuyers` or `2` for `RefundAtSettlementEnd`. The reserved `1` is refused. |
| `deadlineUtc` | UTC `YYYY-MM-DDTHH:mm:ssZ`, strictly future and at most 366 days after the checked block timestamp. Recheck at setup and freeze. |
| `judge` | Nonzero address with independent control from the owner, pending owner and fee beneficiary. The guard checks address separation. Review custody and conflicts separately. |
| `winnerSharesBps` | Ten ordered nonnegative integer shares totaling 10,000. A zero share is allowed and still occupies a position in the ten-wish settlement. |
| `settlementWindowSeconds` | Positive integer at most 31,536,000. |
| `judgingPolicySha256` | Nonzero lowercase `0x`-prefixed SHA-256 of the exact published bytes supplied via `--policy`. |
| `judgingPolicyURI` | Exact published URI string, or explicitly empty if none. |
| `slotDataVersion` | Explicitly commit version `1` of the preserved dataset. |
| `slotDataSha256` | Explicit lowercase `0x`-prefixed SHA-256 of `web/public/slots/slots-v1.json` as checked in. |

Review the published policy for equal eligibility and judging weight for free wishes, the selected UTC times and failure rule, and the split and refund semantics in [TERMS.md](TERMS.md). File hashes verify bytes. They do not prove owner approval, policy content, URI availability, or judge independence beyond address equality.

## Canonical V1 evidence and address-qualified history

The V1 chain and contract come from `deployments/handoff.json`. The guard pins and reconciles the recorded baseline at block 12294011 in `deployments/snapshots/sepolia-v1-2026-12-08-block-12294011.json`. It reads PublicNode first, checks the finalized head by number and hash, checks the canonical baseline and runs the existing collector through the finalized tip. The guard reuses the pinned baseline’s receipt and bloom audit and checks every subsequent header and bloom-positive block receipt. It verifies continuous parent hashes from the baseline to the tip, then rechecks the tip. The collector reads state by block hash with canonicality required. Coverage includes the complete deployment-to-tip range and terminal empty inventory pages. The guard checks input and snapshot digests, the V1 runtime and attested deployment identity, state and full event history. V1 is expected to retain the baseline constructor-only history. A changed term or ownership event blocks even if the current value returns to its baseline value.

If PublicNode returns an explicit method, parameter, support or limit refusal identified by RPC codes `-32601`, `-32602`, `-32004` or `-32005`, set `SEPOLIA_ARCHIVE_RPC_URL` to an approved HTTPS archive endpoint to allow one full fallback attempt. PublicNode still runs first in that invocation. If it returned a block, the archive must confirm that height and hash and be finalized at least that far. Partial and null results, ambiguous transport or RPC errors, and validation discrepancies block without fallback. Do not select a historical tip or change the guard to obtain a pass. The suffix audit is subject to provider limits and grows with the distance from the baseline. The evidence relies on the RPC provider’s view of consensus.

Keep the V1 ABI and address available for V1 claim access for the original wallet, regardless of a later V2 deployment. Preserve exact public wish bytes and V1 transaction and receipt links. Use keys `(chainId, contractAddress, slotId)` for slot records and `(chainId, contractAddress, wishId)` for wishes. Use `(chainId, contractAddress, account)` for balances and `(chainId, contractAddress, transactionHash, logIndex)` for claim/refund events. Use the same keys when indexing V2. Slot IDs retain their physical positions in the preserved dataset. An occupied V1 slot is a stop condition and must never be shown as an available replacement slot. A different contract address alone does not resolve a physical slot collision.

If any V1 inventory or liabilities are discovered, retain the result, stop this route and preserve a separate audited inventory using the existing collector. Pick the exact numbered block from the guard report and independently verify the emitted hash against the report. An example collection command is:

```sh
node tools/sepolia-snapshot/snapshot.mjs --audit-blooms --block "$FINALIZED_BLOCK_NUMBER" --compare deployments/snapshots/sepolia-v1-2026-12-08-block-12294011.json > "$V1_EVIDENCE_FILE"
```

Supply PublicNode first for that command by leaving `SEPOLIA_RPC_URL` unset. If it explicitly refuses, an approved archive endpoint can be supplied through that collector's `SEPOLIA_RPC_URL` variable. Treat a failed or incomplete output as blocked. V2 starts empty and has no import method. A separate review must resolve occupied slots, wish eligibility, liabilities and historical access before any replacement is considered.

## Reviewed deployment and freeze order

1. Reconcile V1 and obtain the explicit signed-off terms and policy bytes. Review the original claim-access route, preserved slots, owner and founder/operations beneficiary `0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9`, judge custody, and V2 source and ABI. Require a predeployment pass with a fresh finalized read. Stop on any discrepancy.
2. In a separate reviewed deployment process, compile the pinned standalone V2 source and verify the Sepolia creation transaction, constructor owner argument, receipt, runtime and published verified source. Keep the contract closed. Confirm initial owner and fee beneficiary, no pending owner, empty inventory, no liabilities, and fresh unfrozen state. Record chain, address, transaction, block hash, source commit, ABI and runtime hash. Stop if the deployment evidence or runtime differs. The guard checks exact known runtime, including all immutable owner words, and does not check explorer publication or the deployment transaction.
3. Review each owner setup transaction and its finalized receipt in order. Set the explicitly chosen failure rule with `setFailureRule`, UTC deadline converted to Unix seconds with `setDeadline`, settlement window with `setSettlementWindow`, independent judge with `setJudge`, ordered shares with `setWinnerSharesBps`, policy digest and URI with `setJudgingPolicy`, then slot version and digest with `setSlotData`. Verify values and addresses using the `configured` guard phase. It requires the configuration flag, unset freeze and launch flags, zero counts, empty pages and zero reserve liabilities. The V1 and V2 reads use the same canonical finalized block. Before freeze, the reviewed owner can correct setup values and repeat verification.
4. Review the exact published terms against finalized onchain settings and confirm time remaining. In the reviewed owner workflow freeze with `freezeTerms()`. Verify the finalized successful receipt and `TermsFrozen` event, then rerun the guard in `frozen` phase. Confirm the frozen values, closed launch flag and fresh V1 reconciliation. Save these results with the deployment evidence. A failed, expired or incorrect frozen configuration cannot be repaired in place. Keep that address closed, retain its evidence and return to deployment review before considering another address.
5. Keep V1 claim access and continue showing address-qualified records. On changed V1 state, missing evidence, network or wallet inconsistency, verification failure or missed deadline, stop the V2 cutover and keep the prior display and claim routes available. This runbook ends at verified frozen terms with sales closed.

## Runtime pin and offline checks

V2 source and ABI are pinned to the repaired source first published at commit `0b83ddae633bdfdcd413ae390e0a53fd99580899` (the ownership-nomination guard change of the review; ABI unchanged from `83af69331befac93a993da5a65a91a89484b1691`). The guard pins source SHA-256 `14ae2b76e990d80e1dfad2c7a7685384306191b5dc880c15867beb627d427083` and ABI SHA-256 `7675b075c919410f422b8caa86b94811636baccd790c0c6928a0dff3fd35d75e`. The runtime pin below was reconciled against this final source; the earlier pin (13,408 bytes, last offset 10916, `0x19b4d84d…`) described the pre-repair source and no longer matched any compiler output of the shipped source. Reproduce the pin with Solidity `0.8.30+commit.73712a01`, source key `src/v2/ImdChristmasTreeV2.sol`, optimizer enabled with 200 runs, Cancun EVM and metadata bytecode hash `none`. Request `abi` and `evm.deployedBytecode` from standard JSON compilation. The emitted ABI entries match the checked-in ABI after disregarding entry order and object-key order. The emitted runtime is 13,394 bytes. Its zero-filled immutable references are 32-byte words at offsets 1481, 3511 and 10902. Its Keccak-256 is `0x20d7044eaf7bfe59bbe24fe638629678bacf078e34ec888e57541dc14845c7c5`. The guard verifies each immutable word before zeroing it to check the hash. Similar ABI, a proxy or different build settings cannot substitute for this identity.

With the pinned `solc` binary and `jq` available, generate the optional runtime test input in the scratch directory.

```sh
mkdir -p test/scratch
jq -n --rawfile source src/v2/ImdChristmasTreeV2.sol '{
  language: "Solidity",
  sources: {"src/v2/ImdChristmasTreeV2.sol": {content: $source}},
  settings: {
    optimizer: {enabled: true, runs: 200},
    evmVersion: "cancun",
    metadata: {bytecodeHash: "none"},
    outputSelection: {"*": {"*": ["abi", "evm.deployedBytecode"]}}
  }
}' > test/scratch/v2-solc-input.json
solc --standard-json < test/scratch/v2-solc-input.json > test/scratch/v2-solc-output.json
jq -er '.contracts["src/v2/ImdChristmasTreeV2.sol"].ImdChristmasTreeV2.evm.deployedBytecode.object' \
  test/scratch/v2-solc-output.json > test/scratch/v2-runtime.hex
V2_TEST_RUNTIME=test/scratch/v2-runtime.hex node --test tools/v2-preflight/guard.test.mjs tools/sepolia-snapshot/snapshot.test.mjs
(cd web && JUDGING_TEST_SOLC=../test/scratch/solc-0.8.30 node --test tools/judging/core.test.mjs)
```

`guard.test.mjs` also asserts that `tools/v2-preflight/v2.mjs` and `web/tools/judging/versions.mjs` carry the same runtime hash and immutable offsets, and, with `V2_TEST_RUNTIME`, that the pin equals the compiler output byte length, zero-filled offsets and Keccak-256. The judging test compiles both contracts itself with the pinned compiler.

The unit tests label the empty-state path as synthetic and stub the finalized RPC and collector for it. The existing collector tests exercise RPC batch completeness, log coverage and replay. Production verification still requires a finalized deployment, owner-approved values and live contract-flow evidence.
