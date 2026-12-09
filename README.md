# IMD Christmas Tree

One standalone contract, `src/ImdChristmasTree.sol`: a shared tree of 10,000 ornament slots
bought in ETH, with free or paid wishes, a judged gift pool and pull payments. No token, pool,
proxy or owner withdrawal.

- Contract reference, owner checklist and ABI guide: [docs/contracts.md](docs/contracts.md)
- ABI: [deployments/abi/ImdChristmasTree.json](deployments/abi/ImdChristmasTree.json)
- What was changed for the launch and why: [ADAPTATION.md](docs/ADAPTATION.md)

## Website

The interactive site is in `web/` (Vite, React, TypeScript, three.js, wagmi). Its committed static export is `dist/` at the repository root; the host serves it as is and does not rebuild. Asset URLs are relative (`base: "./"`), so it works under a gateway subpath or an ENS name. The public guide is at `#guide` (for example `https://imd-christmas-tree-hang-an-13a0.imd.site/#guide`) and needs no wallet or RPC. Requires Node.js 24 and npm.

### Finish release (job bd295d3f)

- **Referral earnings:** read from `OrnamentBought` logs by `web/src/referrals.ts`. Ranges follow each public provider's limits (Sentio 1,000 blocks; PublicNode pruned history) with adaptive splitting, fallback, bounded retries, timeouts and a per-wallet cache that is checked for reorgs.
- **UI:** sticky panel header, a View menu for the camera on short landscape screens, and Pepe with a green face and colour-matched accessories.
- **Live check:** `cd web && LIVE_RPC=1 npx vitest run tests/live-rpc.test.ts` makes real read-only `eth_getLogs` calls to the configured RPCs.

Results, test counts and limitations: [docs/frontend-validation.md](docs/frontend-validation.md). The browser suites and the design probe could not run on the build machine.

```sh
cd web
npm ci                     # install exact versions from package-lock.json
npm run dev                # local development server
npm run build              # tsc -b, vite build to web/dist, imd-deployment.json, then copy to ../dist
npm run preview            # serve the built web/dist locally
npm run typecheck          # tsc -b
npm test                   # vitest (run after the build; one suite checks the export)
node scripts/make-og.mjs   # redraw public/og.png (1200x630 link card), then build again
```

Any static file server over `dist/` also previews the export, e.g. `npx serve dist`. Append `?fixture=0`, `?fixture=100` or `?fixture=10000` for labelled synthetic ornament fixtures (no chain reads, writes off), and `?ref=0x…` to test an incoming referral link.

What is on the page: the tree, courtyard and roaming frogs; an emerald and gold panel (a bottom sheet on phones, collapsed at first) to choose an ornament card, colour and branch, write a wish and review a summary; manual slot and referrer entry under Advanced; Find, Free wish, Refer (My referral link, Copy, Share, eligibility, referral-only earnings) and Account; a separate Public data and tools row (Rules & data, Export, Owner or Judge tools for those wallets); and a slim gift strip with the confirmed onchain gift pool (`treasury()`), ornaments of 10,000, wishes and round status. Sales stay closed.

Design tokens and components: [DESIGN.md](DESIGN.md). Validation, Better Interface review and limitations: [docs/frontend-validation.md](docs/frontend-validation.md).

### Latest checks (this release)

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | passed |
| Production build | `npm run build` | passed; export copied to `dist/` (about 3.2 MB) |
| Unit and interaction tests | `npm test` | 8 files, 92 tests passed, including `tests/polish.test.tsx` (20 tests: drafts, referral links, gift strip states, 0/100/10000 fixtures, guide terms, seven models, gait at the lap wrap, wood occlusion, desktop panel and phone sheet flows in jsdom) |
| Design probe | `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | did not run: Playwright's Chromium cannot start on the build machine (missing `libglib-2.0.so.0`) |
| Browser checks at 360/390 px, landscape, keyboard, hosted CSP | none | not performed on this machine (same reason); see the limitations list |

## Build and test

Foundry with Solidity 0.8.30 (pinned in `foundry.toml`); `lib/forge-std` is vendored.

```sh
forge build --offline
forge test --offline
```

## Activation (nothing is activated by this release)

The V1 contract is deployed on Sepolia (chain 11155111) at `0xfb0c33907d902e7cc49fad5ce36b2ebc95072d6f` with sales closed: `buy` and `submitWish` revert until the owner calls `launch()`. Opening entries takes all three steps, in order:

1. The owner sets the terms: `setDeadline`, `setJudge`, `setWinnerSharesBps`, `setSettlementWindow`, `setFailureRule(0)` (RefundBuyers, which needs the owner's explicit approval), `setJudgingPolicy` and `setSlotData`.
2. The owner calls `launch()`, which checks all of them again and freezes them for good.
3. A reviewed site release enables the `buy` and `submitWish` actions in `web/src/release.ts` (they are off in this export, which only allows claim, refund, ownership transfer, settle and declareShortfall).

Until then the site shows "Sales closed", marks every unset term as pending, and the guide makes no claim about dates, judges or shares. The full owner checklist is in [docs/contracts.md](docs/contracts.md).

## Fixed values

| Constant | Value | Meaning |
|---|---|---|
| `SLOT_COUNT` | 10,000 | Ornament slots, IDs 0–9999. |
| `MAX_WISH_BYTES` | 280 | Longest wish, in UTF-8 bytes. |
| `MAX_DEADLINE_DELAY` | 366 days | Furthest ahead the entry deadline may be set. Chosen for the launch: long enough for a season announced a year ahead, short enough to refuse a millisecond timestamp. |
| `MAX_SETTLEMENT_WINDOW` | 365 days | Longest time the judge has to settle before timeout refunds open. Chosen for the launch so refunds are always reachable in bounded time. |

Prices by kind 1–7, in ETH: 0.001, 0.002, 0.003, 0.005, 0.008, 0.012, 0.020. Each payment
splits 60% gifts, 25% eligible referrer (else to gifts), 10% founder and 5% operations (both
to `feeBeneficiary`).

Revision 4 regression checks: `npx vitest run` (includes tests/revision4.test.ts) and `node tests/e2e/revision4.mjs` from web/ (set `SKIP_SLOW=1` to skip the slow-provider case). Results and limitations are in docs/frontend-validation.md.

Revision 5 regression checks, from web/: `npx vitest run` (includes `tests/revision5.test.ts`: same-height reorgs, the canonical-hash recheck, the persisted last verified total, single sRGB conversion) and `node tests/e2e/revision5.mjs` (the landscape View menu at 667x375 and 844x390; needs Playwright Chromium). Latest results: build and typecheck passed; 131 unit tests passed and 2 live tests skipped; the opt-in live test passed 2/2. Details and limitations, including the design probe that did not complete, are in docs/frontend-validation.md.

Revision 6 regression checks, from web/: `npx vitest run` (includes `tests/revision6.test.ts`: logs from an archive fallback on another branch are never verified, each contributing provider is re-checked before promotion, and the phone header rule) and `node tests/e2e/revision6-header.mjs` (header measurements at 320/360/390 portrait, 667x375, 844x390 and 1440; needs Playwright Chromium). Latest results: build and typecheck passed; 137 unit tests passed and 2 live tests skipped; the opt-in live test passed 2/2; the header script passed 6/6. The design probe did not complete. Details are in docs/frontend-validation.md.
