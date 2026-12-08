# ImdChristmasTree V1 preservation inventory

This collector reads Sepolia chain **11155111**, contract `0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f`, and deployment history starting at block **12288185**. It uses the existing locked viem dependency, Node.js and curl. Set `SEPOLIA_RPC_URL` using your shell or secret store for a Sepolia archive RPC that supports EIP-1898, JSON-RPC batches and, for the bloom audit, `eth_getBlockReceipts` by hash. With no override the tool uses the public reference endpoint from `deployments/network.json`. curl uses the shell's proxy settings.

## Reproduce the dated inventory

Run from the root of a checkout containing the V1 handoff, ABI and slot data. The command writes to stdout only after verification. Save a new run to a separate file so a read failure cannot truncate the committed inventory.

```sh
npm ci --prefix web --no-audit --no-fund
node --test tools/sepolia-snapshot/snapshot.test.mjs
node tools/sepolia-snapshot/snapshot.mjs --block 12294011 --audit-blooms \
  --compare deployments/snapshots/sepolia-v1-2026-12-08-block-12294011.json \
  > sepolia-v1-reproduced.json
cmp deployments/snapshots/sepolia-v1-2026-12-08-block-12294011.json sepolia-v1-reproduced.json
```

The example was collected with a supplied Sepolia RPC override. The inventory includes public chain evidence links and records the public reference RPC. To reproduce the state and event sections on an endpoint without block receipts, omit `--audit-blooms`. The comparison still checks the exact block and all section hashes. The evidence and full inventory hash then differ.

## Repeat at cutover

Keep V1 sales closed and run with the same V1 input files. Omit `--block` to capture the RPC's current finalized block. Finality leaves a gap behind the chain tip. Use a cutoff after any known V1 operation has finalized and review the actual cutover conditions separately.

```sh
node tools/sepolia-snapshot/snapshot.mjs --audit-blooms \
  --compare deployments/snapshots/sepolia-v1-2026-12-08-block-12294011.json \
  > sepolia-v1-cutover.json
```

Comparison validates the baseline digests and canonical header, checks that baseline events are an exact prefix of the new event history, and reports changed sections and additional events to stderr. A newer snapshot with new state is a successful collection. Review the differences before authorizing a cutover. Review occupied slot IDs and original coordinates, wishes and their IDs, outstanding claims, refundable amounts and treasury contributions. Contributions can remain in V1 storage after settlement, when they are historical values. Use `refundableNow` and the outcome to interpret them. If balance falls below treasury plus total claimable, the tool retains the evidence and emits the deficit. Forced transfers can create surplus independently of the event history.

## Evidence and encoding

- Every snapshot state call, balance and runtime read uses the selected block hash with `requireCanonical: true`. The tool validates the deployment receipt and factory attestation against the handoff, matches the calldata creation code and canonical ABI hashes, compares the deployed and selected runtime, and checks canonicality and finality again after collection.
- Address-wide log ranges cover deployment through the snapshot, inclusive. The tool records the result count and digest per range, including successful empty pages. It bisects ranges reaching 1,000 logs and rejects a single-block result at the cap. It verifies every observed transaction's successful receipt and full V1 log list. It cross-checks setup, counts and accounting by replaying the V1 events, reconciles storage pages and their empty terminal reads, and checks occupied slots and participant mappings. The optional bloom audit reads one header per historical block, checks parent continuity to the snapshot, and compares all receipts from bloom-positive blocks with the scan. Use an endpoint with sufficient quota for the full range. The audit uses RPC canonical headers and receipt responses as its trust source.
- ABI strings in the inventory are losslessly encoded as hex bytes, including wishes and policy URI. Decode valid UTF-8 for display. Large integers are decimal strings, monetary values are wei, and shares are basis points. Slot IDs are the zero-based row indices in the hashed V1 slot file. Slot commitment comparisons use the file's raw SHA-256. A null match means the chain had no commitment.
- SHA-256 hashes of repository files cover their raw bytes. Section, range and full inventory digests hash UTF-8 compact JSON with recursively sorted keys and decimal strings for BigInts. Arrays preserve their semantically relevant order. A range hashes normalized raw logs in block/log-index order. The full digest excludes the top-level `digests` field. The canonical ABI Keccak-256 uses the same key ordering and matches the handoff.

Public evidence for the dated inventory. [V1 address](https://sepolia.etherscan.io/address/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f) · [Finalized block](https://sepolia.etherscan.io/block/12294011) · [Deployment receipt](https://sepolia.etherscan.io/tx/0x687c46cd08cccd75c41b62ad8fe30239e6c126189740c439eee1fec27dc28e1b)
