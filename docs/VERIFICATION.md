# Published ImdChristmasTree V1 — reproducible verification

## Scope and verdict

**Compiler reproduction: PASS. Live Sepolia comparison: PASS.** Sourcify now registers
a creation and runtime match; Blockscout now registers partial verification. Etherscan
registration is reported indirectly but not independently confirmed (details below).
These are separate findings, not a deployment, migration, security audit, or sales approval.

The source snapshot is from the published
[launch commit 24fbec684328a125d429c4deaab18f66a049dbdc](https://github.com/identity-md-launches/launch-3683-workflow-contract-stage-context/tree/24fbec684328a125d429c4deaab18f66a049dbdc).
The source was retrieved directly from that commit's
[raw Solidity file](https://raw.githubusercontent.com/identity-md-launches/launch-3683-workflow-contract-stage-context/24fbec684328a125d429c4deaab18f66a049dbdc/src/ImdChristmasTree.sol),
and compared equal to the imported trunk's original `src/ImdChristmasTree.sol`.
It is preserved separately so future repair changes do not change the verification input.
No external Solidity imports are needed by this contract. No dependencies or build configuration
were changed. The original commit object is not in the imported Git history; the bytecode
and ABI hashes independently corroborate the fetched source.

## Reproduce

Use Python 3, Foundry's `cast`, and native solc
`0.8.30+commit.73712a01` (the already pinned compiler). From the repository root:

```sh
# Set SOLC to your installed 0.8.30 compiler executable.
SOLC=solc
"$SOLC" --version
"$SOLC" --standard-json < deployments/verification/standard-input.json
python3 deployments/verification/compare.py --solc "$SOLC"
python3 deployments/verification/compare.py --solc "$SOLC" --live
```

The first comparison replays the saved real RPC responses offline, not mock data.
The second obtains fresh read-only RPC responses from
[Sepolia PublicNode](https://ethereum-sepolia-rpc.publicnode.com) and checks the same named block.
It requires access to historical state and the finalized tag. Both commands fail nonzero
on failed checks. The explorer snapshots checked by the script remain dated observations
even in live mode; use the links below to refresh registration status independently.

The standard JSON compilation target is `src/ImdChristmasTree.sol:ImdChristmasTree`.
Optimizer enabled, 200 runs; EVM Cancun; metadata bytecode hash none;
no via-IR (default false), default CBOR trailer retained; original remapping
`forge-std/=lib/forge-std/src/`. The native compiler used reported
`0.8.30+commit.73712a01.Linux.g++` and its binary SHA-256 was
`f3e987dc6ecebd4bd350c48edcbc320b46cf9e3109bd3fc3d88f1acaf4c428f7`.
The standard input embeds the source text, not a mutable path.

## Digests and constructor

All Keccak-256 digests below use Ethereum Keccak (not NIST SHA3-256).
Bytecode hashes operate on decoded bytes, not hex text. SHA-256 hashes operate
on file bytes. The ABI hash is canonical compact UTF-8 JSON with recursively sorted
object keys and preserved array order. The compiler's ABI entries are normalized
to the handoff/Foundry order: constructor, functions, events, errors, with each group
sorted by name. The entire resulting ABI equals the original handoff ABI, including
inputs, outputs, names, internal types and mutability.

| Object | Algorithm | Digest |
|---|---|---|
| Source snapshot | SHA-256 | `8f9e853e5efc67e2e39f32dd5eb875c379ed6038dc05a98dfa5387ab739ba27e` |
| Standard JSON input | SHA-256 | `6927ba0fbdc6ad6c4f6503d57ee1a9be83b418a37f5d5dda6d2a5dc3f34ad545` |
| ABI (handoff match) | Keccak-256 | `0x7ac76394571a8564e821682a0bc65d562371b24b491bc5788d8ab7f42aa7fe02` |
| Creation code (handoff match, 12,761 bytes) | Keccak-256 | `0x8b62764002a0ef69d1c307fbbecd38382245fc191330282164c9ec3398614fe2` |
| Creation + arguments (12,793 bytes) | Keccak-256 | `0x56429f7703a5bec6fdde18b98b0be20168e052443b3f3a3f1a889d4c730e5165` |
| Runtime template | Keccak-256 | `0xc3ded20c6ff146d6e7e106c7ef8baddd2d10ed058d75fb1cfa29280691ea514e` |
| Resolved and live runtime (12,515 bytes) | Keccak-256 | `0xd9b4cb446c250276298d950e342e7cf2d8b3cc9672eb79dc2ca62ca719d4cd85` |

Constructor: `constructor(address initialOwner)`, value
`0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9`.
ABI-encoded argument:
`0x00000000000000000000000048e4e74fe1d0c14404ceb57b9fec5b21329c6ec9`.

The compiler's immutable reference AST ID 178 resolves to the state variable
`feeBeneficiary`, assigned directly from `initialOwner` in the constructor.
The script replaces the three compiler-emitted zero placeholders (32 bytes each,
zero-based byte offsets 1279, 3465, 9689) with the ABI argument. No other runtime
bytes are masked or ignored; the comparison includes the CBOR trailer.

## Live chain evidence

Observed 2026-12-08 07:46–07:49 UTC using public read-only Sepolia JSON-RPC.
Chain ID **11155111**. Contract:
[0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f](https://sepolia.etherscan.io/address/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f#code).

- Deployment [transaction](https://sepolia.etherscan.io/tx/0x687c46cd08cccd75c41b62ad8fe30239e6c126189740c439eee1fec27dc28e1b):
  `0x687c46cd08cccd75c41b62ad8fe30239e6c126189740c439eee1fec27dc28e1b`.
- [Deployment block 12288185](https://sepolia.etherscan.io/block/12288185):
  `0x060feef05f56690823e5481958975cb129b7d87bf0d1733e5af8edeb9ca1f15c`.
  Transaction index 23. Receipt success (status 1); transaction is included in the block.
- Outer factory recipient `0x84cf2bc1dc2af577dba5d62e26f90d041ca38f7a`;
  receipt `contractAddress=null` is expected for an internal creation. The complete outer
  calldata is not the contract's init code. Its length-prefixed child init code
  begins at byte 324 (including selector) and matches creation plus argument exactly.
- Receipt log index 43 is emitted by the child address, with
  `OwnershipTransferred(address,address)` topics zero previous owner and constructor owner,
  empty data, and matching transaction/block hash. The other receipt logs also record the
  deployed address; these are preserved in full in the RPC snapshot. This is not a
  claim that the outer transaction was a direct CREATE.
- Named [finalized block 12294011](https://sepolia.etherscan.io/block/12294011):
  `0xeca1aa71083c857f0b963ac8093ccd9fefa4683554e345105e842e40487bee7f`.
  Returned by the RPC's finalized tag and rechecked by number on live replay.
  `eth_getCode` at both the deployment block and this finalized block
  equals the resolved runtime, byte for byte. Read-only `launched()` at this anchor
  returned false. This does not authorize opening sales.
- Independent explorer records below additionally contain the actual child creation bytecode,
  including the constructor arguments, which equals the factory calldata child init code.
  No trace or transaction submission was necessary.

## Public verification registration

All observations made 2026-12-08 07:46–07:49 UTC. The results below denote service
registration, not merely the local comparison.

| Service | Initial check | Final observation |
|---|---|---|
| [Sourcify record](https://repo.sourcify.dev/11155111/0xFb0c33907d902e7cc49fad5ce36b2eBC95072D6f) / [API](https://sourcify.dev/server/v2/contract/11155111/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f?fields=all) | HTTP 404, all match fields null | HTTP 200, `match=match`, `creationMatch=match`, `runtimeMatch=match`, match ID 61160085; verifiedAt 07:47:01 UTC |
| [Blockscout contract](https://eth-sepolia.blockscout.com/address/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f?tab=contract) / [API](https://eth-sepolia.blockscout.com/api/v2/smart-contracts/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f) | Bytecode returned, no verification record fields; getsourcecode returned address only | HTTP 200, is_verified=true, is_partially_verified=true, is_fully_verified=false, verified_at 07:47:14.970103 UTC. Source and child init/runtime bytes match locally. |
| [Etherscan](https://sepolia.etherscan.io/address/0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f#code) | HTTP 403 challenge page; direct API missing/invalid key | Sourcify forwarding result `VERIFIER_ALREADY_VERIFIED`; direct keyless MCP get_contract_source returned global-12h rate limit exceeded (429 in response body). **Indirect report only; direct verification remains unconfirmed.** |

The compiler settings intentionally omit the metadata hash, so a Sourcify `match`
must not be relabeled `exact_match`, even though all actual code bytes match.
Likewise Blockscout reports partial, not full, verification. Both now have a public
source record. The service timestamp alone was not used as proof: the script
compares their stored source, child creation and runtime bytes.

### Permissionless submission record

Using the [documented Sourcify v2 API](https://docs.sourcify.dev/docs/api/index.html),
the public standard input, compiler version, contract identifier and factory creation
transaction hash were POSTed to the verification endpoint. No credentials or onchain
transaction. HTTP 202 returned job `ab154e44-82c8-450b-a07f-8895827b9757`.
The [job result](https://sourcify.dev/server/v2/verify/ab154e44-82c8-450b-a07f-8895827b9757)
returned HTTP 200 with isJobCompleted=true and a matching contract record.
The independent lookup then confirmed persistence. The forwarded Blockscout
verification job returned `Pass - Verified`. Sourcify also reported forwarding to
Routescan; no separate Routescan claim is made.

For a repeat lookup (no resubmission is required):

```sh
A=0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f
curl -fsS "https://sourcify.dev/server/v2/contract/11155111/$A?fields=all"
curl -fsS "https://eth-sepolia.blockscout.com/api/v2/smart-contracts/$A"
curl -fsS https://sourcify.dev/server/v2/verify/ab154e44-82c8-450b-a07f-8895827b9757
```

The submitted payload is retained in `sourcify-request.json`. If a new
submission is genuinely needed, the supported POST is:

```sh
curl -sS -H 'Content-Type: application/json' \
  --data-binary @deployments/verification/sourcify-request.json \
  "https://sourcify.dev/server/v2/verify/11155111/$A"
```

## Delivered files and checks

All files below are in `deployments/verification/`, except this document.

- `ImdChristmasTree.sol`, `standard-input.json`, `abi.json`: immutable V1
  source snapshot, standalone compiler input and handoff-order ABI.
- `compare.py`, `comparison.json`, `comparison-live.json`: executable Python
  comparison and outputs of offline replay and fresh RPC checks.
- `rpc-initial.json`, `rpc-code.json`, `rpc-sales.json`: raw public JSON-RPC
  response batches containing receipt, transaction, blocks, code and launch status.
- `sourcify-record.txt`, `sourcify-request.json`, `sourcify-submit.txt`,
  `sourcify-job.txt`, `sourcify-after.txt`: initial lookup, submitted payload,
  receipt, completed job and persisted lookup.
- `blockscout-record.txt`, `blockscout-source.txt`, `blockscout-job.txt`,
  `blockscout-after.txt`: initial and final API data and verification job result.
- `etherscan-page.txt`, `etherscan-api.txt`, `etherscan-mcp.txt`: challenge
  title/status (not challenge markup), direct API response and keyless tool response.

Checks actually run: source byte comparison passed; native standard JSON compilation
returned no errors; independent creation hash and normalized ABI hash matched handoff;
both comparison script modes exited 0 with full runtime and init code equality;
Sourcify and Blockscout registered and their recorded source/bytes matched.
No fork, mock, browser rendering, UI, purchase/refund, or onchain state-mutating
tests were performed in this verification-only item. No hosted site/build identity
is claimed. The remaining direct Etherscan confirmation requires accessible public
verification data. This package does not resolve owner policy choices or grant
permission to launch. Published V1, slot data and all live state remain intact.
