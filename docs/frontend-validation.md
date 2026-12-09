# Frontend validation (worker report)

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
