# IMD Christmas Tree frontend integration

The release is closed to ornament purchases, free wish submissions, owner term setup and launch. It uses the existing Sepolia V1 deployment at `0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f` (11155111) and preserves confirmed reads, wish exports, eligible claims and refunds, and V1's existing ownership and judge permissions.

## Pins and scope

| Input | Pin |
| --- | --- |
| Merged trunk base | `83af69331befac93a993da5a65a91a89484b1691` |
| Child frontend | [Child repository at 59c3168f4ec5abc090d260c267835a6fcebcc96b](https://github.com/identity-md-launches/launch-3692-repair-publish-imd-christmas/tree/59c3168f4ec5abc090d260c267835a6fcebcc96b) |
| V1 contract source in handoff | [Original source at 24fbec684328a125d429c4deaab18f66a049dbdc](https://github.com/identity-md-launches/launch-3683-workflow-contract-stage-context/tree/24fbec684328a125d429c4deaab18f66a049dbdc) |
| V1 ABI | `web/public/abi/ImdChristmasTree.json`; canonical keccak `7ac76394571a8564e821682a0bc65d562371b24b491bc5788d8ab7f42aa7fe02` |
| V1 owner and fee beneficiary in handoff | `0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9` |

Imported the child versions of `web/src/{App.tsx,chain.ts,config.ts,styles.css}`, `web/src/scene/{TreeScene.ts,courtyard.ts,frogs.ts}`, `web/tests/revision.test.ts`, `web/public/notices.html` and seven model files. Adapted the application, scene diagnostics, styles, tests and notices to trunk. The trunk's deployment script, configuration inputs, ABI, wallet connectors, pinned slot data, judging tools and hosted-check tools continue to supply the release. Runtime refinements keep snow on edges and props, deepen the courtyard palette and use lighter ornament instances in crowded overview shots. The trunk build produces `web/dist` and hashes it with its own deployment manifest script.

## Asset identity

SHA-256 values are checked on both the committed inputs and the staged static export by the scoped asset and manifest scripts.

| Export path | SHA-256 |
| --- | --- |
| `models/balsam-fir-lod0.bin` | `c73377b75e6085f156b3dd8f06c09e1a2486d9413c4d441b788812f790ec9eb2` |
| `models/balsam-fir-lod0.gltf` | `87b69d784e3433b06b43dc5a8906ace017c698ad9fd1b64d494cd349be95fec5` |
| `models/balsam-fir-lod1.bin` | `c060e7b448a7a2968ada4d64b72fc883e973918c1849dda37b6a59b09ba94884` |
| `models/balsam-fir-lod1.gltf` | `091c8e61c449069c3140049cc2470a9885a3aee1d7e6c35c690b9e4c85b7d143` |
| `models/fir-bark-normal.webp` | `cae60ff4c63e739fb3c8b8b518a002a8b9450af6d43ace1640ef810014406da0` |
| `models/fir-bark.webp` | `c76a48c6ac31daec9f9c97852bb74aa96a7214c556834fca8da48d620b45ef9a` |
| `models/fir-needles.webp` | `f346948f3ac1791bde840ed06fb4a681ff25a02c29fb676a16ae4b664a76c3b3` |
| `slots/slots-v1.json` | `e8b16598b7864600bfb8335ce697cf065409d7954572bcf8b4aa48b835aadec7` |

The V1 slot file describes the original GLBs and retains their historical hashes. Each of its 10,000 contact points passes the 2 mm branch contact test against both new decoded LODs. The glTFs use same-origin external WebP textures and meshopt geometry. The runtime has no KTX2 loader. The export step removes the legacy Basis directory that the pinned Vite plugin emits before hashing files. `npm run slots` is a verifier for those committed bytes and performs no generation. The notices page links full license texts and package copyright notices. The bundled-package list comes from Vite's rendered modules resolved to their installed package metadata, with separate notices for the meshoptimizer decoder, the RainbowKit mark, Better Interface guidance and the fir asset.

## Terms and payments

The closed-release guard allows only the existing account and role actions, with V1 simulation before signing. Fixture views have no transaction or RPC access. The UI keeps slot selection, previews, public confirmed wishes, fixed prices, and economics visible. Eligible referrals receive 25%, gifts receive 60%, and the immutable beneficiary receives the founder and operations shares of 10% and 5%. Gifts receive 85% without an eligible referrer. Each address has one judged wish and a free wish has the same eligibility as a purchase wish.

V1 supports explicit approval of `RefundBuyers (0)`. V1 validates and freezes the entry and judging configuration in the same transaction that opens entries. Ownership uses a separate two-step transfer and the fee beneficiary is immutable. This release leaves production approval, the UTC deadline, the judge, payout shares, settlement window and policy commitment to the requester. A separate freeze transaction or a choice of refund rules requires a reviewed replacement and rollout plan. This frontend continues to use the V1 ABI and V1 handoff.

Account values and liabilities are read at one confirmed block. A pending round may show a contingent gift refund. The contract's `refundsAvailable()` flag and the remaining wallet contribution determine the amount refundable now. Settlement zeros both displayed refund amounts even while V1 retains historical contribution records. A refund credits the pull balance and withdrawal uses Claim. Reserve liabilities are gift treasury plus total claimable. The full contract balance is shown separately. Account reads are scoped to the connected wallet and network, including when a refresh is in flight. Receipt state survives reload and distinguishes cancellation, replacement, repricing, reversion and success.

## Reproduce

From the repository root:

```sh
cd web
npm ci --no-audit --no-fund
npm run slots
npm run typecheck
npm run build
npm test
node tests/e2e/review-fixture.mjs
node tests/e2e/csp-export.mjs --fixtures-only
node tests/e2e/csp-export.mjs --fixtures-only --measure
node tests/e2e/csp-export.mjs --warmup-ms 700 --sample-ms 1800 --out ../test/scratch/hosted-check.json
```

The browser commands use the Playwright Chromium revision matching the pinned package. If needed, install it in the scratch directory using `PLAYWRIGHT_BROWSERS_PATH="$PWD/../test/scratch/chromium" npm exec -- playwright install chromium` from `web/` and use the same variable for both checks. The CSP wrapper serves the local export with the response policy retrieved on 2026-12-08. Its default mode calls the unchanged read-only trunk probe. The fixture-only mode blocks external requests and tests the scene under the same header. [Existing IMD site](https://imd-christmas-tree-hang-an-ornam.imd.site/) The query routes `?fixture=0`, `?fixture=100`, and `?fixture=10000` are visibly synthetic. Front, Side, Rear, Close and Reset view are button controls. The probe can read `window.__tree` diagnostics and inspect the rendered instances without obtaining mutable scene objects or a WebGL context that can mutate the renderer.

Compare protected files with the base, and confirm the built manifest excludes Basis:

```sh
git diff --exit-code 83af69331befac93a993da5a65a91a89484b1691 -- \
  foundry.toml remappings.txt lib .github deployments src \
  web/package.json web/package-lock.json web/vite.config.ts web/tsconfig.json \
  web/scripts/deployment.mjs web/public/abi web/public/slots web/assets-src web/tools
test ! -e web/dist/basis
cmp web/public/slots/slots-v1.json web/dist/slots/slots-v1.json
cmp web/public/abi/ImdChristmasTree.json web/dist/abi/ImdChristmasTree.json
base=83af69331befac93a993da5a65a91a89484b1691
for path in foundry.toml remappings.txt deployments/{handoff,network}.json \
  deployments/abi/ImdChristmasTree.json src/ImdChristmasTree.sol \
  web/{package.json,package-lock.json,vite.config.ts,tsconfig.json} \
  web/public/{abi/ImdChristmasTree.json,slots/slots-v1.json} web/assets-src/balsam-fir.glb
do
  digest=$(git show "$base:$path" | sha256sum | cut -d' ' -f1)
  printf '%s  %s\n' "$digest" "$path" | sha256sum -c - || exit 1
done
```

## Evidence and release limits

A read-only Sepolia RPC check at confirmed block `12294348` (`0x25ad47ba42d2d109151da0da3c17781caa6616cf1316edb8a56e058f75f0e30a`) returned the expected owner and fee beneficiary, `launched=false`, no ornaments or wishes, zero pool and claimable totals, and unset deadline, settlement window, judge, refund approval, policy digest and slot data. [Sepolia block](https://sepolia.etherscan.io/block/12294348)

The local export contains 24 hashed assets totaling 3,240,697 bytes before the runtime manifest. The SHA-256 of `web/dist/imd-deployment.json` is `f107319a34d8579862324954ea231189b651a73d89efd6a9a14647d9813db325`. Types and 61 frontend unit tests passed, along with 28 tests in the retained judging tool.

A fresh runtime read at the same block returned 12,515 bytes and keccak `0xd9b4cb446c250276298d950e342e7cf2d8b3cc9672eb79dc2ca719d4cd85`, matching the existing verification record. The ABI continues to match the canonical hash in the pinned handoff. The existing compiler reproduction and explorer observations are documented in [V1 verification](../VERIFICATION.md). This item checked the pinned inputs and the V1 read path.

The final export passed all six reduced-motion fixture checks under the copied host CSP. Both fir LODs loaded three meshes with two mapped materials each. Every case loaded both glTFs, both geometry buffers and three WebP textures with zero CSP violations, console errors, page errors or failed requests. Both 100-ornament cases also passed view buttons, framing, disabled transaction controls, orbit, zoom, reset and canvas slot selection through the trunk's probe adapter.

Chromium 159 with SwiftShader, CSS and canvas pixels at DPR 1. The mobile profile emulated touch. These are reduced-motion overview render counters.

| Viewport | Synthetic ornaments | Draw calls | Triangles |
| --- | ---: | ---: | ---: |
| Desktop 1440×900 | 0 | 194 | 97,880 |
| Desktop 1440×900 | 100 | 201 | 103,604 |
| Desktop 1440×900 | 10,000 | 204 | 669,860 |
| Mobile 390×844 | 0 | 87 | 65,994 |
| Mobile 390×844 | 100 | 94 | 71,718 |
| Mobile 390×844 | 10,000 | 94 | 637,414 |

A separate 320×640 reduced-motion check loaded both LODs for the 100-ornament fixture. The page width and scroll width were both 320 px, and the header, camera controls and fixture banner occupied separate rows.

### Active software frame sampling

`node tests/e2e/csp-export.mjs --fixtures-only --measure` exited 0 across all six cases. Chromium 159.0.8154.6 ran with SwiftShader, DPR 1, active animation, a 1-second warmup and a 7-second target sample. Frame intervals are in milliseconds. The small samples describe these software runs. Real-device measurements remain open.

| Viewport | Synthetic ornaments | Samples | Median ms | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 0 | 5 | 1,649.9 | 1,849.9 |
| Desktop | 100 | 5 | 1,616.5 | 3,133.2 |
| Desktop | 10,000 | 5 | 1,500.0 | 3,049.8 |
| Mobile | 0 | 15 | 433.4 | 899.9 |
| Mobile | 100 | 12 | 566.7 | 1,283.3 |
| Mobile | 10,000 | 12 | 491.7 | 1,699.8 |

An earlier combined probe with screenshot capture exited 1. Its report showed screenshot and locator timeouts, short frame samples, and empty public RPC responses in the browser. It recorded zero CSP violations. The fixture-only check separated asset loading and input from screenshots and external RPC.

Publication of this export, production terms and the live-write acceptance suite remain release steps. The existing HTTPS URL was used to retrieve the policy for this local test.

