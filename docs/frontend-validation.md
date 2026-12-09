# Frontend validation (worker report)

## Finish release: referral HTTP failure, UI finish, audit (job bd295d3f, 2026-12-09)

Scope: referral earnings reads, the panel header, the landscape camera controls, Pepe's colours, plus the audit below. Contracts, owner, prices, slots, wishes and the 25/60/10/5 split (85% to gifts without an eligible referrer) are unchanged. No `.sol` file was edited. No deployment, token, pool or sales activation. Everything in this section is **mock**, **static** or **live read-only** evidence. No transaction was mined or signed for this release.

### 1. Referral HTTP failure: cause and fix

Reproduced with live read-only `eth_getLogs` against the three RPCs in `deployments/network.json`. The filter was address `0xfb0c…2d6f`, topics `[OrnamentBought, null, null, referrer]`, deploy block 12,288,185 to confirmed head 12,301,401. The filter was correct: `referrer` is the third indexed input, and the test checks the topic against the ABI.

| Provider | Old request (deploy→head, 13,217 blocks) | 1,000 blocks at deploy | Last 1,000 blocks |
|---|---|---|---|
| ethereum-sepolia-rpc.publicnode.com | `4444 pruned history unavailable` | `4444 pruned history unavailable` | ok, 0 logs |
| rpc.sepolia.ethpandaops.io | ok, 0 logs (limit is 30,000: `-32012 maxAllowedRange 30000` for 50,000) | ok | ok |
| sepolia.rpc.sentio.xyz | HTTP 429 `public eth_getLogs is limited to 1000 blocks` | ok | ok |

Cause: `readReferralEarnings` (`web/src/chain.ts`, removed) sent ranges of up to 50,000 blocks through viem's fallback. It had no per-provider range limit or pruned-history handling, and one refusal failed the whole read.

Fix: `web/src/referrals.ts`.
- **Provider limits:** `profileFor` (line 59) starts Sentio and any unknown host at 1,000 blocks, PublicNode at 5,000 and ethpandaops at 10,000.
- **Error handling:** `classify` (line 45) sorts each refusal as range, pruned, rate or transient. On a range refusal, the scan adopts the stated limit or halves the range. On pruned history, it marks that provider unusable below that block and moves on. 429, 5xx and timeouts get 3 attempts with 0.5–8 s backoff, then the next provider. Each request has a 10 s timeout.
- **No silent gaps:** if every provider fails a range, `ScanError` names it. No range is skipped, and a partial sum is never reported as a total.
- **Cache and reorgs:** confirmed progress is cached in `localStorage` per chain/contract/wallet. Logs are deduplicated by tx hash and log index, and `removed` logs are ignored. Logs outside the filter are rejected. A checkpoint's block hash is rechecked; if it changed (a reorg), or the checkpoint was mid-scan, the last 64 blocks are read again.
- **One scan at a time:** `EarningsTracker` (line 257) runs one scan at a time and catches up to the newest confirmed block. It is stopped when the wallet, network or contract changes.

UI (`web/src/App.tsx:735`, `EarningsStatus` at :789):
- "Referral credits, lifetime" is shown separately from "Claimable now".
- While reading: a progress bar and percentage.
- After a failure: "Stale: last verified at block N" or "Unavailable: no verified total yet". It never shows 0.
- Retry is always offered after a failure, and the verified block is shown.
- Copy and Share do not depend on the earnings read.
- The browser uses only the public RPCs; there are no keys.

Live result (`LIVE_RPC=1 npx vitest run tests/live-rpc.test.ts`, 2 passed). Each provider alone:
- PublicNode: fails, with the pruned range named.
- ethpandaops: complete in 113 ms.
- Sentio: complete in 2,398 ms (14 requests of 1,000 blocks or fewer).

The fallback list completes in 170 ms. It found 0 credited purchases, which is correct because sales were never activated. So the live run proves the reads and filters work, not the sums. The sums are covered by the mocks.

### 2. UI finish

- **Sticky panel header:** heading and Close stay in view while the panel scrolls (`web/src/styles.css:59`; phone sheet :207, landscape :231).
- **Escape:** closes the compact camera menu first, then cancels branch picking, then closes the panel on every layout and returns focus to the open button (`web/src/App.tsx:217`).
- **Landscape camera menu:** at 667×375 and 844×390 (`min-width: 561px and max-height: 500px`), the camera bar becomes one "View: Front ▴" toggle (`aria-expanded`, `aria-controls`, `web/src/App.tsx:410`). Front, Side, Rear, Close and Reset open above it. The menu closes on a choice, on Escape and on a tap elsewhere (`web/src/styles.css:237`). The landscape side panel is 340 px (was 360), which leaves 311 px of tree at 667 wide. Portrait collapsed startup, branch-picking collapse and the safe-area insets are unchanged.
- **Pepe (kind 5):** the face and eyelids are fixed frog green `#4f9a3a` (`web/src/scene/ornaments.ts:14`, :108, :119). The buyer's colour goes to a beret and a bow tie, at both LODs (near q=16, far q=7). Eye whites, pupils and lips keep their fixed colours. The card thumbnail matches (`web/src/ui/OrnamentIcon.tsx`), and the colour legend reads "Accent colour (hat and bow tie)" for Pepe. The preview and confirmed instances use the same `kindGeometries`. Kind IDs 1–7 and slots are unchanged.

### 3. Commands and results (this machine, final source)

| Command | Result |
|---|---|
| `cd web && npm run build` (tsc -b, vite build, manifest, copy to `../dist`) | passed; `dist/index.html` uses `./assets/…`; manifest lists 24 assets |
| `npm run typecheck` (inside build) | passed |
| `npx vitest run` | 11 files: 123 passed, 2 skipped (the opt-in live suite), 0 failed |
| `LIVE_RPC=1 npx vitest run tests/live-rpc.test.ts` | 2 passed (live read-only, results above) |
| `forge test` (repo root) | 93 passed, 0 failed, 7 skipped (Sepolia fork suite needs a fork RPC) |
| `node --test tools/v2-preflight/guard.test.mjs tools/sepolia-snapshot/snapshot.test.mjs` | 24 passed, 2 skipped, 0 failed |
| `cd web && node --test tools/hosted-check/adapter.test.mjs tools/judging/core.test.mjs` | 6 passed, **1 failed**: `core.test.mjs` needs a `solc` binary on PATH (`spawnSync solc ENOENT`); it fails the same way on the unmodified baseline |
| `node tests/e2e/{revision4,review-fixture,scene-fixes}.mjs` | **did not run**: Chromium cannot start (`libglib-2.0.so.0` missing; no root, `apt-get download` has no source) |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **did not run**: same cause (Playwright cannot launch). No screenshots exist for this release |

New regression tests in `web/tests/finish.test.tsx` (27 tests):

**Referral scanner (mocked providers):**
- Provider answers recorded verbatim, and Sentio's non-JSON-RPC HTTP 429 body.
- The filter topics checked against the ABI.
- The old 50,000-block request is refused by all three providers.
- Every Sentio request stays at 1,000 blocks or fewer.
- Adaptive splitting on a stated or unstated limit.
- Fallback past PublicNode's pruned history.
- 429/503 retry with backoff, bounded.
- A hung provider times out.
- A mid-scan failure raises `ScanError`, keeps an unverified checkpoint, and the next scan resumes from it.
- Duplicate and overlapping logs are counted once.
- Incremental scan from a verified checkpoint.
- A reorg drops the removed log and re-reads 64 blocks.
- `removed` and off-filter logs are handled.

**Earnings tracker:**
- States: progress, then a verified total with its block.
- A failure keeps the last verified total (never zero), then Retry recovers.
- A reload restores the cached total.
- Never two scans at once.
- A wallet change stops the old scan and reports nothing after the stop.

**Public refresh:**
- A read slower than 24 s (30 s, fake timers) finishes and is shown, with no overlapping read (`web/src/serial.ts`, extracted from App).
- A wallet-only error does not reach the gift strip.

**Pepe:**
- Green face and buyer-coloured accessories at both LODs.
- The thumbnail face, beret and bow tie are correct.

**Referrer rules (`checkReferrer`):**
- Self-referral, owned and not-owned referrers, read errors.
- The pre-sign recheck reads at the latest block.

**Refer panel and layout:**
- The real `ReferPanel` with all RPCs answering 502 shows "Unavailable" and Retry, never "0 ETH", and Copy and Share still copy the link.
- Static CSS and source rules for the sticky head and the landscape toggle.

The existing polish test "Pepe … on a skin-coloured head" was changed to the new rule: the brief replaces the buyer-coloured face.

Already covered by earlier suites and still passing:
- Referral validation, removal and persistence (`polish.test.tsx`, `revision*.test.ts`).
- Truthful 60%/85% split quotes (`revision4.test.ts`).
- Drafts and the guide.
- Fixtures 0/100/10000 and the seven ornament models at both LODs (`polish.test.tsx`).

### 4. Hosting

Before this release, the host served CID `bafybeicbiliwjixrfingswkjx2geauto5od4z4vzy4znycrxbfjyrkateq` (bundle `assets/index-6mIAw5KD.js`). Its CSP header includes `connect-src 'self' https: wss:`, which allows the browser's direct JSON-RPC POSTs to the public RPCs.

This job commits the new export in `dist/` (`assets/index-MQOeaoUp.js`, `assets/index-BAumFcLK.css`). The platform pins and names it after the job. The new hosted CID, hosted bundle, CSP and critical flows on the published site are **not verified by this worker**; they are pending until publication.

### 5. Not performed (limitations)

- No rendered browser checks for this release: screenshots at 360/390 portrait, 667×375 and 844×390 landscape, and 1440 desktop; panel scroll with the sticky head; the View menu; WebGL rendering of the new Pepe at either LOD; console/resource errors.
- No GPU or device was available: headless Chromium could not start. GPU/device rendering is unknown.
- Physical-device tests (iOS Safari, Android Chrome, safe areas, on-screen keyboard, pinch/drag) are pending.
- Live `eth_getLogs` ran from Node, not from a browser. CORS on each provider's error responses was not observed. Requests sent to Sentio are capped at 1,000 blocks, so its 429 range refusal is not expected from the site.

### Better Interface review (six domains, without a browser)

Coverage: the "without a browser" checks were applied to the changed surfaces (Refer earnings, panel head, camera menu, Pepe card and legend). Every "with a browser" check is **Not verified**, including rendered contrast of the new progress bar and the amber status.

| Domain | Severity | Finding | Fix |
|---|---|---|---|
| Accessibility | HIGH | Close was inside the scrolling panel and scrolled out of view (`web/src/styles.css:59`) | sticky head with Close; Escape closes on every layout (`web/src/App.tsx:217`) |
| Accessibility | MEDIUM | The landscape camera menu needs a name and state | native button with `aria-expanded`/`aria-controls`; Escape returns focus to it |
| Layout | MEDIUM | At 667×375 the five camera buttons wrapped beside a 360 px panel | one toggle and a menu; panel 340 px |
| Writing | HIGH | A failed earnings read said "Couldn't read" with no recovery; any total could read as complete | "Unavailable" or "Stale: last verified at block N", the cause, and Retry; "Referral credits, lifetime" kept apart from "Claimable now" |
| Typography | LOW | The percentage could jitter | `.num` (tabular figures) on the percentage |
| Colors | LOW | Pepe's face took any chosen colour, so features could vanish on dark or green picks | fixed green face; colour on accessories only |
| UI | — | Loading, error, stale, ok and empty states defined for earnings | none needed |

Completion: **Incomplete for rendered and device checks**. Source, build, unit, mock and live-read checks are complete as listed above.


## Polish release (job 13a02875, 2026-12-09)

Scope: emerald and gold panel and phone bottom sheet, gift strip, `#guide` page, referrals, ornament models, wood-aware slot picking, walker gait, og:image and activation docs. Contracts, owner, prices, slots, wishes and economics are unchanged; nothing was deployed and sales stay closed.

### Commands and results

- `npm run typecheck`: passed.
- `npm run build`: passed. `dist/index.html` references `./assets/…` and `./favicon.svg`; the manifest lists 24 assets.
- `npm test`: 8 files, 92 tests passed. New `web/tests/polish.test.tsx` (20 tests) renders the real `App` in jsdom in the `?fixture=100&ref=…` view and checks: desktop panel open by default; choosing the Pepe card updates the summary; the wish survives Find→Hang and closing/reopening the panel and is mirrored to sessionStorage; the incoming referrer shows and Remove clears it; the manual slot under Advanced reaches the summary; all seven cards select and draw a thumbnail; Buy is disabled as "Sales closed"; at phone width the sheet starts collapsed, opens from the dock and closes with Escape; the draft survives remounting. Unit checks: `?ref=` parsing, draft restore and corruption handling, My referral link format; strip loading/error (never zero)/stale states, treasury-only pool, round and pool labels (never "lifetime"); 0/100/10000 fixture labels; guide terms (25/60/10/5, 85%, eligibility, self-referral, refunds, pending terms, no lottery or guarantee claims); seven distinct ornament geometries with fixed accents (Pepe eyes and lips, gift ribbons, light-string wire and five bulbs); walker legs continuous across the lap wrap; a pick drops a slot the wood test hides.
- Design probe (`taste.mjs`): did not run. Playwright's Chromium fails to start on this machine (`libglib-2.0.so.0: cannot open shared object file`); system packages cannot be installed here. No screenshots exist for this release.

### Not performed (limitations)

No rendered browser checks for this release: 320/360/390/1440 px and landscape screenshots, real WebGL rendering of the new models, touch pinch/drag, the on-screen keyboard with the sheet, keyboard focus order, console/resource errors, the hosted site's assets and CSP after publication, and contrast over the live 3D background. Publication is done by the IMD plane after this job; the hosted URL was not re-verified from here. The previous release's browser evidence below describes the old layout.

### Better Interface review (six domains, without a browser)

Coverage: core principles and "without a browser" checks for accessibility, layout, writing, typography, colours and UI, applied to the source. Every "with a browser" check is Not verified.

| Domain | Finding | Fix |
|---|---|---|
| Accessibility | Close buttons were 32 px (`web/src/styles.css:160`) | `.x` is 44×44 px |
| Accessibility | Stand-alone text buttons (Slot N, Remove, Retry) had 24 px hit areas | `web/src/styles.css:255` gives them 44 px |
| Accessibility | A bare `visualViewport` reference threw where the API is missing (`web/src/App.tsx:215`) | uses `window.visualViewport?.` (caught by the jsdom test) |
| Accessibility | Ornament and colour choices need names and keyboard support | real radio inputs with labels, focus ring via `:has(input:focus-visible)`; sheet heading takes focus on open, the open button on close; Escape cancels picking, then closes the sheet |
| Layout | The long form led with manual slot/address entry | cards, colour, branch, wish, summary; slot and referrer entry under `details.advanced` (`web/src/App.tsx:536`); visitor tabs separate from "Public data and tools" (`web/src/App.tsx:311`) |
| Layout | Physical `left/right` properties, not logical ones | kept: English-only LTR site; recorded as a limitation |
| Writing | Directions next to their controls (pick bar, reason line above Buy); errors say how to fix them | none needed |
| Typography | Six sizes (13/15/16/17/20/28), 16 px inputs (`web/src/styles.css:73`), tabular figures, no tracked capitals | none needed |
| Colours | Contrast from declared pairs: lowest text pair 5.96:1, primary button 11.1:1, muted 8.4:1 | none needed; not measured over the 3D canvas |
| UI | Strip loading/error/stale; Buy disabled with its reason; hover, active, focus, disabled states; reduced-motion guard | none needed |

---


Revision 4. It answers the third review (four findings, below). Every check in this section ran on this worker against the final source and the rebuilt export in `dist/`.

## Revision 4: review findings

Each finding was reproduced first with `web/tests/frogs.test.ts` (new; vitest + jsdom, the unchanged `FrogTroupe` with the courtyard's two gift spots, a canvas stub for the newspaper texture), which failed all four of its tests on the previous source and passes on the final source.

| Finding | Reproduced (before) | Fix | After |
|---|---|---|---|
| c9e9… readers lose papers at far LOD | Both readers: 2 page meshes at 13 m (LOD0), 0 at 15 m (LOD1) | `web/src/scene/frogs.ts` `add()`: the far rig gets its own `newspaper()` on `far.body` at the near prop's position/rotation; `update()` already copies the page-turn rotation to `far.prop` | Both readers: 2 pages at 13 m (LOD0) and 2 at 15 m (LOD1); far prop rotation equals near prop rotation |
| b96c… gift sinks while lifted | Phase-0 arranger, gift base min y −0.0526 m (sampled every 2 ms over 32 s) | Gift placement moved after grounding (`placeGift`): one lift weight (0 resting → 1 held, from the deepest bend to upright, reversed at set-down), hand anchor from `HOLD` through body and the final grounded LOD transform, base clamped to the paving; ribbons now stand on the box base. Each walking segment ends on a footfall so the body does not snap when walking stops | Base y 0.0120 at 0.950 s and 0.958 s; minimum over 32 s 0.0120 (paving 0.010, `GROUND` 0.012); largest gift centre move per 2 ms step < 1 cm |
| 6d4d… walking soles hover and slide | Walk: lowest sole up to 0.0185 m above the paving; lantern 0.0177 m. Grounding used transformed bounding-box corners and the swing lift was out of phase | `feetLow` uses posed vertices. New `stepCycle`/`placeFoot`: stance foot moves back exactly as far as the body moves forward with a pitch-compensated sole height, swing eases in world space (zero ground speed at lift-off and touchdown). Lantern carriers turn round over 4% of the path period (about 1 s, stepping) instead of a one-frame 180° flip | Phase-0 walker at 0.06/0.08/0.10 s: support (left) sole y 0.0120, its centre moves 0.5 mm while the root moves 2.59 cm. Lantern carriers 0–25 s every 50 ms: highest lowest-sole 0.0120. Same-foot stance slide per 10 ms sample < 4 mm for both activities (turns excluded: a pivot, not a stance) |
| 22f0… Buy prerequisites below the first phone screen | Note started at y 833.9 px, below the 844 px viewport | `web/src/App.tsx` HangForm: note moved directly above Buy (`.note.flush`, margin 0), Buy `aria-describedby="buy-note"`, Wish byte count on the label line (`.label-line`); new `RELEASE_CLOSED_BUY_NOTE` in `web/src/release.ts`: "The owner must approve terms and call launch(). A site update must enable entries." Wish tab and Rules keep the full explanation | Live 390×844 run: note 752.4–791.4 px, Buy 799.4–843.4 px, panel scrollTop 0 |

Commands and results (final source, rebuilt export):
- `cd web && npm run build` (tsc -b, vite build, manifest, copy to `dist/`): passed. `npm run typecheck`: passed.
- `npx vitest run`: 7 files, 72/72 passed (68 existing + 4 in `frogs.test.ts`).
- `node tests/e2e/run.mjs <out> flows` (live public Sepolia reads, mocked EIP-6963 wallet that rejects every send): 27/27 passed, including the new check "buy prerequisites fully visible beside Buy at 390x844".
- `node tests/e2e/scene-fixes.mjs` (labelled synthetic fixtures 0/100/10000, no chain reads, writes off): all checks passed on desktop and mobile: no console/request errors, grounded frogs, per-frog LOD, reset view, tap/click selection, overlap choice, no select-through panel, live reduced-motion toggle. Measured on headless Chromium with SwiftShader (ANGLE Vulkan SwiftShader Device, software GPU): desktop 12.5/13.0/11.9 fps and mobile 21.6/21.1/13.4 fps for 0/100/10000 ornaments (final export; vertex-precise `frogFeet()` reports every frog's lowest sole at 0.0120 m and reduced-motion feet at 0.012). These are software-rendering numbers, not device numbers; physical-device tests remain pending.
- `node tests/e2e/review-fixture.mjs` (fully mocked launched Sepolia RPC and wallet; nothing mined or signed): ALL PASS (claims/refunds, reloads, network/account changes, export hash pinning, wallet sheet).
- `taste.mjs --out test/scratch/taste`: 16/16 passed at 320, 390 and 1440. The 390 screenshot shows the tree, tabs, Hang form, the whole note and Buy on the first screen.
- Browsers: Chromium headless shell from Playwright 1.65 (project) and Playwright 1.64 (global install) on this worker.

Better Interface notes for this revision:
- **Accessibility:** the blocking reason is now adjacent to the disabled control and referenced by `aria-describedby`; it stays a `role=status` region.
- **Writing:** the Buy note is two short sentences that name who must act; the longer explanation stays in the Wish tab and Rules.
- **Layout:** Wish label and count share one line, saving a row on phones.
- No colour or type-scale changes (still 3 sizes measured at 390).

Limitations: the frog measurements are computed from scene geometry in jsdom and checked in headless Chromium, not watched on a real phone. Hosting/publication of this export is done by the IMD plane after submission; this worker did not publish or check a live HTTPS URL in this revision.

## Revision 3 (previous round)

Revision 3. It answers the second review (three findings, below); the revision-2 results that follow were re-run where stated. Every check below ran on this worker against the final source and the rebuilt export in `dist/`, unless the text says otherwise.

## Revision 3: review findings

Each finding was reproduced before it was fixed. The same Playwright script, `web/tests/e2e/review-fixture.mjs`, ran against the previously accepted export (from `git archive HEAD dist`) and against the rebuilt one. It uses Chromium 155 headless at 390×844, a fully mocked, launched Sepolia RPC whose slot commitment matches the bundled slot file, and a mocked EIP-6963 wallet that rejects every `eth_sendTransaction`. Nothing reached a real chain and nothing was signed.

| Finding | Before (HEAD export) | Fix | After |
|---|---|---|---|
| 304b… Clearing Slot during the availability check still opened the wallet | Reproduced: the old code simulated `buy` and sent `eth_sendTransaction` for the captured slot. A forced second click during the check also started a second check, which sent a second wallet request | `web/src/App.tsx` HangForm (`buy`, `checkSeq`, `inFlight`, `latest`). Each check has a sequence number. Any change to slot field, selection, type, colour, wish or referrer, or leaving the tab, invalidates it. After the read, the captured request is compared with the current form, its blocking reason and `busy` before `run`. While checking, Buy is disabled and the note reads "Checking slot availability…" | With the field cleared mid-check: 0 simulations, 0 wallet requests. A second click during the check: 1 `ornaments()` read. Control (form unchanged): exactly one `buy(4500, 1, 13111342, "", 0x0…0)` simulation and one wallet request |
| 76f0… The export could pair the old block hash with wishes from a replacement block | Reproduced: `wishCount`/`wishesPage` were read by block number (`0xbb8303`). The file downloaded with the 32×`aa` hash and the replacement block's text | `web/src/chain.ts` `readWishes(client, rt, {number, hash})`. Every read (deadline, policy digest and URI, count and every page) is an `eth_call` at `{blockHash, requireCanonical: true}` (EIP-1898). Afterwards `getBlock(number).hash` must still equal the hash, and the file's timestamp comes from that block. If the hash is refused (error or null result) or is no longer canonical, `BlockChangedError` aborts the download, and `ExportPanel` shows "The confirmed block changed. Refresh and download again." | Two fixture variants (node refuses the stale hash; node ignores the hash and serves the fork): every read carried `{blockHash: 0xaa…, requireCanonical: true}`, there were 0 downloads, and the message was shown. Control without a reorg: one download, hash 0xaa…, text "Warm coats for everyone" |
| 3548… The phone Connect sheet hid a wallet that had announced itself by EIP-6963 | Reproduced (Chromium with an iPhone user agent): no Review Wallet row when only EIP-6963 announced it | `web/src/wallet/ConnectSheet.tsx` and `open-in.ts`. Named EIP-6963 connectors are always listed. The generic "Browser wallet" row appears only when no named row represents it, and on phones only when `window.ethereum` exists. The "Open in …" links appear only on a phone with no usable provider | EIP-6963 only, and EIP-6963 plus `window.ethereum`: rows [Review Wallet, Coinbase Smart Wallet], and selecting it runs switch → add Sepolia → switch. Phone with no provider: 4 open-in links + Coinbase Smart Wallet. Desktop with no provider: unchanged |

In total, 15/15 checks pass on the rebuilt export. On the HEAD export, every finding check failed.

Public Sepolia RPC support for the EIP-1898 form was checked with curl against the three `network.json` endpoints:
- All three accept `{blockHash, requireCanonical: true}` for the head block's hash.
- For an unknown hash, publicnode answers -32001 "block not found" and sentio answers -32000 "header for hash not found". ethpandaops answers `result: null`, which `readerAtHash` treats as a refusal.

Unit tests: `web/tests/export-snapshot.test.ts` adds 4 tests for `readWishes`:
- all reads are hash-pinned
- the three kinds of node behaviour during a replacement each end in `BlockChangedError`

`npx vitest run`: 27/27 passed. `npm run typecheck` passed, and `npm run build` passed (14 assets).

Re-run on the rebuilt export:
- `web/tests/e2e/run.mjs` flows (live public Sepolia reads, mocked wallet): 29/29 passed.
- `taste.mjs`: 16/16 checks passed at 320, 390 and 1440 wide.

The perf and fixture runs were not repeated. Only the wallet sheet, the Buy note text and the export logic changed; the scene and assets did not.

Better Interface notes for this revision:
- **Writing:** the new states use the reviewer's exact wording ("Checking slot availability…", "The confirmed block changed. Refresh and download again.").
- **Accessibility:** the Buy note is the existing `role=status` region, so the checking state is announced.
- **UI:** the phone sheet no longer shows a dead "Browser wallet" row when no provider exists.
- No typography, colour or layout changes.

The fixture is a mock. The reorg behaviour of real nodes beyond the curl checks above was not observed live. The phone check ran in Chromium with an iPhone user agent, not WebKit or a real phone.


## What was built
- `web/` uses Vite 8, React 18, TypeScript, three 0.181.2 and wagmi 3/viem 2. The static export is in `dist/`. It uses a relative base and has 14 assets, about 4.5 MB. `dist/imd-deployment.json` is generated by `web/scripts/emit-manifest.mjs` from `web/deployment/handoff.json` and `network.json`, both copied unchanged from the assignment inputs. It is the app's only runtime source for chain, address, ABI path, RPCs, explorer and walletAddChain.
- ABI: `docs/abi/ImdChristmasTree.json` at source commit 24fbec68, copied to `dist/abi`. Its canonical keccak equals the handoff abiHash. The build and the unit tests both check this.
- Deployed contract on Sepolia, read through https://ethereum-sepolia-rpc.publicnode.com: code is present, owner() = feeBeneficiary() = 0x48E4E74fE1d0c14404cEB57B9fec5b21329C6ec9, launched() = false, 0 ornaments, 0 wishes, slotData unset.
- Model: "Balsam Fir" by vinish.dev (CC BY 4.0). Source SHA-256 a0609f00…58b8 (1,352,012 bytes) is verified by `web/scripts/build-assets.mjs`. Modifications:
  - meshopt geometry compression in both LODs
  - textures: external same-origin WebP files (`fir-bark.webp`, `fir-bark-normal.webp`, `fir-needles.webp`) shared by both LODs. (A superseded build used KTX2/`KHR_texture_basisu`; it was removed with the Basis build plugin and `ktx2-encoder`.)
  - LOD1 simplifies only the needles and cones to 35%; the woody Trunk mesh is kept unchanged
  - ornaments, lights, gifts and the topper are added in the scene

  The page footer credits the model.
- Decoding: `GLTFLoader` uses the meshopt decoder, bundled same-origin. There is no KTX2Loader, no Basis transcoder and no `dist/basis/` directory (`web/tests/unit.test.ts` asserts the last).
- Slots: `web/public/slots/slots-v1.json` holds 10,000 records sampled on the Trunk branch triangles. It binds the source digest, the new LOD digests and the coordinate convention. SHA-256: **e8b16598b7864600bfb8335ce697cf065409d7954572bcf8b4aa48b835aadec7**. Purchases stay disabled until the contract's slotData equals this version and digest. The owner panel's "Commit this site's slot file" control sends the digest of the file the page loaded. The contract's slotData is still unset, so the new digest does not conflict with any on-chain commitment.

## Results

### Build, typecheck, unit tests
- `npm run build` (`tsc -b` + `vite build` + manifest): passed.
- `npm run typecheck`: passed.
- `npx vitest run` (revision 2): 23/23 passed; 27/27 in revision 3 with `tests/export-snapshot.test.ts`. This includes `tests/revision.test.ts`, which covers:
  - Each exported LOD (`.gltf` + `.bin`) is decoded (meshopt and quantization), and its Trunk triangles are transformed by the node's world matrix. Every slot-file contact point is checked against them.
    - LOD0: 0 misses out of 10,000 at 2 mm, worst contact 0.52 mm.
    - LOD1: 0 misses out of 10,000, worst contact 0.52 mm. Both LODs use the same 7,016 Trunk triangles.
  - *(Superseded build; current check below.)* Each LOD declared `KHR_texture_basisu` with `image/ktx2` textures. The current `tests/revision.test.ts` asserts the opposite: each `.gltf` LOD does not use `KHR_texture_basisu` and references the external same-origin WebP textures, and `scripts/build-assets.mjs` pins each file's SHA-256.
  - Picking uses `pickSlot`, which tests the ray against spheres at the slot-file centres and never against LOD render meshes. The 200 radial rays from the fixture (10,000 ornaments) give the same slot at both LODs by construction:
    - 100 rays hit the intended slot.
    - The other 100 first enter a different ornament that stands in front on the same line, which is occlusion.
    - A ray aimed at slot 150 picks slot 150.
  - Replacement: a mined cancellation of `buy` ends in the terminal `cancelled` state ("Purchase cancelled in your wallet. No ornament was bought.") with the replacement's hash and block, never `done`. A different call in the same nonce also ends cancelled. A speed-up (`repriced`) completes.
  - The slot-field parser accepts 0–9999 in digits only.

### Browser checks
These ran in Playwright against `dist/` served under `/preview/` (`web/tests/e2e/run.mjs`, Chromium 155.0.8059.12 headless, SwiftShader software WebGL, emulated viewports). Chain reads went to the real public Sepolia RPC.

**Flows: 29/29 passed.**
- Live confirmed-block reads.
- At 390×844 the Buy button is on the first screen (y=764).
- No horizontal scroll at 320 or 390.
- The Type control spans the row (356 px, "Bauble, 0.001 ETH" not clipped).
- Wallet dialog:
  - It opens as a native modal `<dialog>` in the top layer. Every wallet row's centre hit-tests to that row.
  - It is bottom-aligned on phones.
  - 12 Tab presses stay inside it.
  - Escape closes it and returns focus to Connect.
- Slot field: after typing 4500, the slot is selected and focused. Its projection is (195, 201), above the panel top at 338, and hit-tests to the canvas. Changing the field to 10000 marks it invalid and clears the selection, and clearing the field clears it too. Buy stays disabled.
- The sale-state reason is shown before the wallet reason on Buy and on Wish.
- EIP-6963 wallet listed by name. Switching gives switch → 4902 → `wallet_addEthereumChain` with the network.json params → switch.
- An owner transaction is reported from a synthetic intercepted receipt's event.
- A wallet rejection is reported. A simulation revert is shown before signing.
- No console errors.

**Fixtures: 8/8 checks passed.** Every run is labelled "Fixture: N synthetic ornaments, not chain state".
- LOD refresh at camera distance 25 with the far ornament LOD active:
  - With one ornament: two groups, [1,1] instances.
  - After a zero-ornament replacement snapshot: two groups, [0,0].
  - After two refreshes: two groups.
- Picking at both LODs: 200/200 rays give the same slot.

### Fixture measurements
All six runs used software rendering in emulated viewports, not a real device. Each run used a fresh browser context with no cache.

How each column was measured:
- **Load:** from navigation until the tree and slots finished loading.
- **Transferred:** the sum of the same-origin `encodedBodySize` from Resource Timing.
- **Orbit:** the frame times during 4 s of auto-orbit at 6× speed, given as median / p95.
- **Close-up:** after `focusSlot` on a branch. Screenshots were kept outside the repository.
- **Memory:** `performance.memory` and `navigator.deviceMemory`, plus three.js `renderer.info.memory`.

| Viewport | Ornaments | Load | Transferred | Orbit frame median / p95 | Draw calls | Triangles | Branch close-up | Memory |
|---|---|---|---|---|---|---|---|---|
| 1440x900 | 0 | 6.6 s | 4.28 MiB | 450 / 577 ms (8 frames) | 50 | 47,442 | 770 / 827 ms, 26 calls, 34,558 tris | 23 / 3586 MB heap, deviceMemory 32 GB, 49 geometries, 20 textures |
| 1440x900 | 100 | 10.3 s | 4.28 MiB | 486 / 1212 ms (6 frames) | 57 | 53,166 | 1589 / 1589 ms, 24 calls, 60,706 tris | 22 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |
| 1440x900 | 10,000 | 9.6 s | 4.28 MiB | 508 / 1433 ms (6 frames) | 57 | 618,862 | 456 / 456 ms, 28 calls, 2,538,790 tris | 26 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |
| 390x844 | 0 | 5.7 s | 4.28 MiB | 148 / 1074 ms (11 frames) | 50 | 47,442 | 409 / 912 ms, 26 calls, 34,558 tris | 26 / 3586 MB heap, deviceMemory 32 GB, 49 geometries, 20 textures |
| 390x844 | 100 | 6.8 s | 4.28 MiB | 446 / 942 ms (7 frames) | 57 | 53,166 | 1179 / 1179 ms, 28 calls, 72,522 tris | 28 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |
| 390x844 | 10,000 | 6.9 s | 4.28 MiB | 721 / 1213 ms (5 frames) | 57 | 618,862 | 1292 / 1292 ms, 28 calls, 2,538,790 tris | 28 / 3586 MB heap, deviceMemory 32 GB, 56 geometries, 20 textures |

How to read the table:
- Frame times come from a CPU software rasteriser and only a few frames, so they say nothing about GPU devices. Only the draw calls, triangles, bytes and memory carry over to real devices.
- *(Superseded build.)* These rows were measured when textures were KTX2; SwiftShader exposed no ETC/ASTC/BC formats, so KTX2Loader transcoded them to RGBA32. The current build loads WebP textures and has no KTX2Loader.
- The 10,000-ornament close-up draws every ornament at near detail (2.5 M triangles). The ornament LOD switches by distance from the tree centre, not per instance.

### Design-critic probe
`taste.mjs` ran against the final export at 320, 390 and 1440 wide: 16/16 checks passed. These were render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion and share. The 390 screenshot shows the brand, Connect, the ornament count, the sale state, the Hang form and Buy on the first screen.

### Share card
`og.png` is now a 1200×630 capture of the scene. It shows the whole tree and the IMD topper with the panel and Connect hidden, from `#fixture=0` with no synthetic ornaments. `og:image` stays relative until the live URL is known.

## Better Interface review (six domains)
These findings came from reading the code, plus the rendered checks above. Fixed in this revision:
- **UI/accessibility:**
  - The Connect sheet painted behind the panel, and focus could leave it. It is now a native modal dialog with a Tab cycle (`web/src/wallet/ConnectSheet.tsx:22-27`, `:45-54`).
  - The slot field disagreed with the selection. The field is now the source for the purchase, with `aria-invalid` and a message (`web/src/App.tsx`, HangForm).
- **Layout:**
  - The Type select clipped its price. Type now spans its row (`web/src/styles.css` `.grid-hang`).
  - The focused slot was hidden under the panel. The camera's view offset now centres it in the unobstructed area (`web/src/scene/TreeScene.ts` `setObstructions`/`applyViewOffset`).
  - The Hang heading is visually hidden so Buy stays on the first screen (`.sr-only`).
- **Writing:** the sale state now comes before the wallet instruction. A failed slot check says "Could not check this slot. Try again." A mined cancellation says what did not happen.
- **Typography and colour:** no changes. The scale is 13/15/17/20, with weights 400/600/700. The probe's contrast check passed.

Limitations:
- The browser runs used SwiftShader.
- No screen reader or native zoom test.
- WebKit and real phones were not run on this worker.

## Not exercised
- No real transactions were broadcast, because the contract is unlaunched. Purchases, wishes, claims, refunds, settlement, slot races and reorgs are untested on chain.
- The cancellation path is unit-tested with a stubbed client, not with a real wallet.
- Buy enabled and the slot re-check were browser-tested only against the mocked launched-contract fixture (`review-fixture.mjs`). The live contract is unlaunched. The re-check failure message ("Could not check this slot") has no browser test.
- The block-hash-pinned export was tested against a mocked reorg and curl probes of the public RPCs. No live reorg was observed.
- Not exercised either:
  - two-browser reconciliation
  - real devices
  - the tenderly RPC from the final origin
  - hosting, the IPFS CID and the HTTPS URL
  - Swarm judging

## Revision 4 (review findings, December 2026)

Commands run on this worker, after the last source change:
- `npm run build` in web/ (tsc -b, Vite export, manifest, copy to root dist/): passed.
- `npx vitest run`: 9 files, 96 tests passed. The new file `web/tests/revision4.test.ts` covers close-up framing size (every kind at 32 px or more above the open 390x844 sheet), the frog face's lips and eye whites as first raycast hits front-on and at ±30° at both LODs, and the referral split states.
- `node web/tests/e2e/revision4.mjs`: Chromium 1255 headless shell, SwiftShader. Its missing system libraries (libatk, libXcomposite, libgbm and others) were fetched with `apt-get download` into /tmp and loaded through LD_LIBRARY_PATH, outside the repository. Results: 22 PASS, 1 FAIL.
  - PASS: desktop 1440x900 with the panel closed, the camera bar ends at y=780 and the dock starts at y=788. Landscape 667x375: the camera bar keeps its own size, the panel is a 360 px side panel at the right, and the bar wraps above the dock to the left of the panel. Portrait: the camera bar starts below the header controls. At ?fixture=10000, branch selection is disabled and says "All 10,000 branches are taken". In branch mode, none of the 100 sold slots is offered. Enter on "Choose a branch" moves focus into the pick bar. "Type a slot" reopens the sheet on the slot field. An ambiguous pick focuses the first candidate. After the pick, focus is on the Branch control and slot 13 is framed above the sheet at about 94 px. Tapping a sold ornament opens the sheet with its heading focused. A Find result has a 44 px target and keeps the details visible. The fixture Export says it is unavailable. The guide's claim step promises no payment. A wallet-only read failure leaves the strip fresh and shows an account error with Retry. Share is present without navigator.share and copies with the stated message. A failed referrer lookup quotes no 60% or 85% split. An invalid referrer edit stays visible and unapplied across tab changes.
  - FAIL, unresolved: the slow-provider check. With every mocked RPC request held 9 s, the strip did not show a snapshot within 100 s. One tree read makes several sequential requests, so 100 s may not cover even one read at that delay. A rerun at 3 s per request was cut off by this worker's time limit. The browser has not confirmed the fix for this case. The code change: refresh keeps one public read in flight, timer ticks are skipped while it runs, and only an unmount ignores its result.
- Design probe `taste.mjs` (run with IMD_PLAYWRIGHT pointing at web/node_modules/playwright): render, layout, targets, contrast, casing, tracking, eyebrows, type sizes, type faces, glyphs, slogans, repetition, copy budget, motion and share all passed. "chrome" failed on #panel because it had both a border and a shadow. The fix removed the border and kept the 1 px ring in the shadow, then the site was rebuilt. The probe ran again after that fix, but its output was not parsed, so no pass for "chrome" is recorded. The 390 screenshot shows the tree, the camera bar, the gift strip and "Hang an ornament" on the first screen.
- Not covered: real phones, WebKit, real safe-area insets (the portrait camera bar is placed from the measured header bottom, which includes the top inset), and an on-screen keyboard.

Better Interface review of the changed areas:
- Accessibility: focus moves to the pick bar, the slot field, the candidates, the Branch control and the details heading. Every new control is 44 px.
- Layout: obstructions are measured, not assumed (--top-h, --dock-top).
- Writing: states are named plainly ("Checking eligibility", "Couldn’t verify eligibility").
- Typography and colours: unchanged tokens.
- UI: no split is quoted before eligibility resolves.

## Revision 5 (review findings, December 2026)

Each finding was reproduced before it was fixed. `web/tests/revision5.test.ts` was run against the previous source (referrals.ts, ornaments.ts and TreeScene.ts restored from HEAD): 6 of its 8 tests failed. Its other 2 tests are baseline checks, an sRGB round trip and reading an old-format cache entry. With the fix, all 8 pass. Economics, contracts, prices, slots and wishes are unchanged. No transaction was signed or mined.

Findings and fixes:
- **Same-height reorg (1f13910…)**: reproduced. Before the fix, `request(H, B)` after verifying `(H, A)` made no RPC call, and the total stayed at 250 wei.
  - Fix in `web/src/referrals.ts`: `EarningsTracker.request` replaces its target whenever the height or the hash changes, at any height. The loop runs until the settled request is the wanted one. The tracker records `verifiedHash`.
  - `scanReferralLogs` treats a checkpoint at the target height whose hash differs from the requested hash as a reorg. It rewinds `REORG_WINDOW` below the lower of the checkpoint and the target.
  - After the last range, it re-reads the target's canonical hash with `eth_getBlockByNumber` before it saves or returns a verified result. A mismatch, or no provider answering, raises `ScanError`. The total is not called verified, and the last verified total stays on screen labelled stale.
  - Mock test: a kind-1 purchase at 12288195, price 1000 wei, hash 0xaa…. The total verifies at 250 wei. Then the hash becomes 0xbb… with no logs: the tracker rescans and verifies 0 wei, count 0, at hash 0xbb….
  - Mock test: a fresh scan for hash A where the canonical hash is B now fails, with nothing stored as verified.
- **Incremental failure erases the persisted total (b00252a…)**: reproduced. Before the fix, a new tracker had `verified=null`.
  - Fix: the cache entry has a separate `verified` field `{block, hash, logs}`. Every save carries it forward, and only a completed, re-checked scan replaces it. Intermediate ranges update only the resumable `scannedTo` progress, with `hash: null`.
  - The tracker restores the last verified total from that field. It reads older entries, which kept it only as a hashed checkpoint.
  - The Refer panel labels a restored total "Last verified at block N; not yet re-checked against the current chain." While a scan runs, the label is "Last verified at block N. Reading…". After a failure, the label is "Stale: last verified at block N" with Retry.
  - Mock test: the exact scenario from the finding. A 1,000-block provider verifies 250 wei at 12288285. Two ranges complete, then every request returns HTTP 502. The cache then holds `scannedTo=12290285, hash=null, verified.block=12288285`. A new tracker shows 250 wei at 12288285. Its scan resumes at 12290286 − 64 and verifies at 12292185.
- **Landscape View menu above the screen (105b559…)**: the cause matched the CSS: the menu was absolutely positioned above the toggle, with no height limit and the same z-index as other overlays. The broken state was not re-measured in a browser before the fix.
  - Fix in `web/src/styles.css` (landscape block) and `web/src/App.tsx` (`sizeViewsMenu()`): the open menu has `max-height: var(--views-room)`, with `overflow-y: auto` and `overscroll-behavior: contain`. `--views-room` is measured from the header bottom to the toggle. The menu sits at z-index 4, above the fixture banner and toasts. Rows do not shrink, and the toggle and its five options are unchanged.
  - Browser check: `node web/tests/e2e/revision5.mjs`, Chromium 1255 headless shell, SwiftShader, `?fixture=100` and `?fixture=0`. Results: 14/14 PASS for 844x390 with the panel open (run with `CASES=2`). For 667x375 with the panel open and closed, every check printed PASS. That run then stopped with a timeout error on the next case, so it printed no total.
  - At 667x375 with the panel open, the list spans y=65–258, the header ends at 56 and the dock starts at 323. At 844x390, the list spans y=65–273, the header ends at 56 and the dock starts at 338. In every case Front, Side, Rear, Close and Reset are each the element hit at their centre, and selecting each one works. The panel Close stays visible.
  - Case 3 (844x390, `?fixture=0`) did not run, because of the time limit.
  - The screenshots show no text glyphs, because this machine has no fonts.
- **Double sRGB conversion (c52c76a…)**: reproduced. Three.js 0.181 has `ColorManagement` enabled, so `setHex` already converts sRGB to linear, and the extra `convertSRGBToLinear()` darkened #4f9a3a to #14520b.
  - Fix: the second conversion is removed in `scene/ornaments.ts` (merge, both LODs) and `scene/TreeScene.ts` (confirmed instances and the preview).
  - Tests compare against `new THREE.Color(hex)`. Pepe's fixed green reads back as #4f9a3a at both LODs.

Commands run on this worker, after the last source change:
- `npm run build` (web/): passed. `npx tsc -b`: exit 0.
- `npx vitest run`: 11 files passed and 1 skipped; 131 tests passed and 2 skipped. The skipped file is the opt-in live test.
- `LIVE_RPC=1 npx vitest run tests/live-rpc.test.ts`: 2 tests passed. These are real read-only `eth_getLogs` calls with the referral topic and address filter on the configured Sepolia providers, now including the canonical-hash recheck. This is live-read evidence. No transaction was involved.
- `node web/tests/e2e/revision5.mjs`: see above. Chromium's missing system libraries came from `apt-get download` with a private list directory under /tmp, loaded through LD_LIBRARY_PATH, outside the repository.
- Design probe `taste.mjs`: **did not complete**. Its render step timed out taking a screenshot (30 s limit) under SwiftShader software WebGL. No probe result is claimed for this revision.
- GPU/device: none. Only SwiftShader software rendering was used. Physical phones, WebKit/Safari, real safe-area insets and on-screen keyboards are still untested.

Better Interface review of the changed areas:
- Accessibility: menu rows keep 40 px targets and their keyboard order. Escape still closes the menu and returns focus to the toggle.
- Layout: menu height is measured, not assumed.
- Writing: verified, last-verified and stale states name their block.
- Typography and colours: tokens unchanged. Model colours now match the card colours.
- UI: a stale or failed state never shows zero, and Retry stays available.

## Revision 6 (review findings, December 2026)

Both findings were reproduced before they were fixed. Against the previous source (referrals.ts, styles.css and App.tsx restored from HEAD), all 6 tests in `web/tests/revision6.test.ts` failed. With the fix, all 6 pass. Economics, contracts, prices, slots and wishes are unchanged. No transaction was signed or mined, and every RPC in these tests is mocked unless stated otherwise.

- **Archive fallback verifies an orphaned credit (d0dead1…)**: reproduced exactly as reported. PublicNode answers `eth_getBlockByNumber` but refuses `eth_getLogs` with code 4444, and ethpandaops serves logs.
  - Before: verify A, at 250 wei. Then PublicNode moves to hash B with no purchases, while ethpandaops stays on A. Requesting (12288195, B) ended with status `ok`, hash B and 250 wei.
  - Cause: the target hash was checked through the first provider that answered, not through the provider whose logs were used.
  - Fix in `web/src/referrals.ts` (`scanReferralLogs`): a range from a provider is accepted only when that provider's own `eth_getBlockByNumber(target)` equals the requested hash. This applies to empty ranges too. The check runs once per provider per scan, before its first range is accepted. A provider that is on another branch, behind the target, or unable to answer is skipped for the rest of the scan.
  - Any returned log at the target height must carry the requested `blockHash`.
  - Before the result is promoted to verified, every contributing provider is asked again. Any mismatch or failure to answer raises `ScanError`. The last verified total then stays on screen, labelled stale, with Retry.
  - Resuming from a hashed checkpoint checks the checkpoint's ancestry through a provider that is on the target branch.
  - Tests (mocks): the forward case keeps 250 wei at A as stale with an "another branch" error. After the fallback moves to B, Retry makes new RPC calls and verifies 0 wei at B.
  - The reverse case: a fresh tracker at B, with an empty range on the A fallback, shows no total (unavailable), not 0. Once the fallback serves B, it verifies 250 wei.
  - Two more tests: a log whose `blockHash` at the target differs is rejected; a fallback that reorgs between its first check and the final recheck is not verified, and nothing is stored as verified.
  - One `revision5.test.ts` assertion changed: the wrong-branch provider is now refused before its range is accepted, so the error names "another branch" and no progress is stored. It still checks that nothing is verified.
- **Phone header clips the site name (8f7dbb6…)**: reproduced. The header markup was rendered with the previous built stylesheet in Chromium 1255 headless shell, with Roboto loaded from /tmp through fontconfig.
  - Before: the 17 px h1 needed 186 px but had a `clientWidth` of 129 px at 390 and 99 px at 360, and it was ellipsized. The reviewer reported 130 and 100.
  - Fix in `web/src/styles.css` (phone rule): the heading uses `white-space: normal; overflow: visible; text-overflow: clip; line-height: 1.15`, and `.top-actions` does not shrink. In `web/src/App.tsx`, the header link reads "Guide"; the guide page keeps its own "How it works" heading.
  - After (`node web/tests/e2e/revision6-header.mjs`, 6/6 PASS): no clipping. The name takes 2 lines at 360 and 390 and 3 lines at 320 (header 79 px). It takes 1 line at 667x375, 844x390 and 1440.
  - Guide and Connect are whole, do not overlap the name, and nothing overflows horizontally. Phone overlays are already positioned from the measured `--top-h`.
  - Limitation: this script renders the header markup with the built CSS, not the full app with its WebGL scene. The full app takes minutes per load under SwiftShader here.

Commands run on this worker after the last source change:
- `npm run build` (web/): passed, and the export was copied to `dist/`. `npx tsc -b`: exit 0.
- `npx vitest run`: 12 files passed and 1 skipped; 137 tests passed and 2 skipped. The skipped file is the opt-in live test.
- `LIVE_RPC=1 npx vitest run tests/live-rpc.test.ts`: 2/2 passed. These are real read-only `eth_getLogs` calls with the referral topic and address filters on the configured Sepolia providers. This is live-read evidence, not a mined transaction.
- `node web/tests/e2e/revision6-header.mjs`: 6/6 PASS (Chromium libraries and Roboto loaded from /tmp, outside the repository).
- Design probe `taste.mjs` (with `IMD_PLAYWRIGHT` pointing at web/node_modules/playwright): **did not complete**. Its render step timed out taking the screenshot (30 s) under SwiftShader software WebGL, as in revision 5. No probe result is claimed.
- Not re-run in this revision: `tests/e2e/run.mjs`, `revision4.mjs`, `revision5.mjs`, `review-fixture.mjs`, `scene-fixes.mjs`. Those areas did not change.
- GPU/device: none. Only SwiftShader software rendering was used. Physical phones, WebKit/Safari, real safe-area insets and on-screen keyboards are still untested.
- Publication: not done by this worker. The IMD plane pins the committed `dist/` after submission, so the hosted bundle, CID and CSP were not checked in this revision.

Better Interface review of the changed areas:
- Accessibility: the link text "Guide" is its accessible name. Targets stay at 44 px, and the focus order is unchanged.
- Layout: the measurements above.
- Writing: scan errors name the provider and the reason ("is on another branch at block N", "has not reached block N").
- Typography: same tokens; the phone heading wraps at line height 1.15.
- Colours: unchanged.
- UI: a total that cannot be verified is never shown as 0 or as current; Retry stays available.
