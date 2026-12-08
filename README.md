# IMD Christmas Tree

One standalone contract, `src/ImdChristmasTree.sol`: a shared tree of 10,000 ornament slots
bought in ETH, with free or paid wishes, a judged gift pool and pull payments. No token, pool,
proxy or owner withdrawal.

- Contract reference, owner checklist and ABI guide: [docs/contracts.md](docs/contracts.md)
- ABI: [deployments/abi/ImdChristmasTree.json](deployments/abi/ImdChristmasTree.json)
- What was changed for the launch and why: [ADAPTATION.md](docs/ADAPTATION.md)

## Website

The interactive site is in `web/` (Vite, React, TypeScript, three.js, wagmi). Its committed static export is `dist/` at the repository root, which IMD hosting serves as is. It uses relative asset URLs (`base: "./"`), so it also works under a gateway subpath. Requires Node.js 24 and npm.

```sh
cd web
npm ci                # install exact versions from package-lock.json
npm run dev           # local development server
npm run build         # tsc -b, vite build to web/dist, imd-deployment.json, then copy to ../dist
npm run preview       # serve the built web/dist locally
npm run typecheck
npm test              # vitest (run after the build; it checks the export)
```

Any static file server over `dist/` also previews the export. Append `?fixture=0`, `?fixture=100` or `?fixture=10000` for labelled synthetic ornament fixtures. Design tokens and components: [DESIGN.md](DESIGN.md). Browser and interaction results: [docs/frontend-validation.md](docs/frontend-validation.md). More web detail: [web/README.md](web/README.md).

## Build and test

Foundry with Solidity 0.8.30 (pinned in `foundry.toml`); `lib/forge-std` is vendored.

```sh
forge build --offline
forge test --offline
```

## Launch

The launch deploys `ImdChristmasTree` alone on Sepolia (chain 11155111) with one constructor
argument, `initialOwner`, which becomes both `owner()` and the immutable `feeBeneficiary()`.
The contract is deployed with sales closed: `buy` and `submitWish` revert until the owner
calls `launch()`.

## After launch

Only the owner can open sales. Before `launch()` the owner sets, in any order: `setDeadline`,
`setJudge`, `setWinnerSharesBps`, `setSettlementWindow`, `setFailureRule(0)`,
`setJudgingPolicy` and `setSlotData`. `launch()` checks all of them again and freezes them for
good. The full checklist is in [docs/contracts.md](docs/contracts.md).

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
