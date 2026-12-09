# IMD Christmas Tree: design

Taken from the source as built (`web/src/styles.css`, `web/src/App.tsx`, `web/src/ui/*`, `web/src/scene/*`). Reuse these tokens and components for any new page; do not add new colours, sizes or radii.

## Character

A midnight courtyard: a lit balsam fir with roaming frogs, under emerald and gold. The 3D scene is always the product and fills the viewport. Panels are dark, translucent emerald with gold accents. Gold marks the one primary action and selected states; emerald marks confirmed or open states.

## Colour tokens (`:root` in `web/src/styles.css`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#041611` | page and guide background, header fade |
| `--surface` | `rgba(6, 20, 14, 0.94)` | side panel, bottom sheet, strip, camera bar |
| `--surface-2` | `#0c2218` | cards, tabs (selected), ornament cards, inputs' hover family |
| `--line` | `#1f4434` | borders, dividers, sheet handle |
| `--text` | `#eef3ee` | body text, focus ring |
| `--muted` | `#a9bcb0` | secondary text, hints |
| `--emerald` | `#19a874` | "Entries open" status, gift share in the split bar |
| `--gold` | `#f2c14e` | primary button, panel title, prices, selected-card ring, links |
| `--gold-press` | `#d9a933` | primary button pressed |
| `--danger` | `#ff8a80` | errors, invalid fields |

Local accents: warning text `#ffd28a`, success text `#9be3bf`, selected ornament card `#13301f`, summary gradient `#10291c → #0a1d14`, caution fill `#4a3608`/`#2a2108` with `#fff3cf` text (fixture banner, judging/refund status, guide callout).

Contrast, computed from the declared pairs (WCAG 2): text/bg 16.6:1, muted on surface-2 8.4:1, gold on panel 11.2:1, primary button text 11.1:1, danger 8.3:1, "Entries open" pill 6.2:1, warning 11.8:1. Not measured in a browser over the live 3D background (see `docs/frontend-validation.md`).

3D ornament fixed colours (`web/src/scene/ornaments.ts`, mirrored in `web/src/ui/OrnamentIcon.tsx`): gold `#e9b949` (caps, ribbons, bow, clapper), eye white `#f7f4ea`, pupil `#101410`, lips `#8a3a2c`, wire `#1d3b25`, snowflake loop `#c9ccc4`. Buyer swatches: Red `#c8102e`, Gold `#e9b949`, Ivory `#f5f1e6`, Emerald `#1f8a5f`, Frog green `#4f9b3a`, Blue `#1f5fbf`, Ice `#9fd3ff`, Plum `#7b2cbf`, plus a custom picker.

## Typography

One system sans (`--font`: system-ui, -apple-system, Segoe UI, Roboto) and one mono (`--mono`) for addresses, digests and colour codes. Tabular figures (`.num`) for every count and amount.

Scale (six sizes): `--fs-s` 13 px (hints, labels, tabs, strip), `--fs-m` 15 px (body, buttons), 16 px (form inputs only, so iOS does not zoom on focus), `--fs-l` 17 px (phone title and sheet heading, guide lede), `--fs-xl` 20 px (brand, panel title, guide h2), `--fs-xxl` 28 px (guide h1). Weights 400, 600 (labels, buttons, h2/h3) and 700 (brand, strip figures). Line height 1.5 body, 1.25 headings. No tracked capitals.

## Spacing, radius, elevation

Spacing steps 4 / 6 / 8 / 10 / 12 / 16 px; panel padding 16, sheet padding 8 top and 16 sides. Radii: 8 inputs, 10 buttons (`--radius`) and cards, 12 ornament cards, strip and summary, 16 side panel, 18 sheet top corners, 999 pills, tabs and swatches. One shadow, on the side panel only.

## Components

- **Header** (`.top`): brand, "Guide" link to `#guide`, wallet connect (`ConnectSheet`), over a fade to transparent; safe-area padding. Wide screens keep the name on one line. Phones (≤760 px) let it wrap: line height 1.15, no clipping. Guide and Connect do not shrink (`.top-actions { flex-shrink: 0 }`). Measured with Roboto: 2 lines at 360/390, 3 at 320. Overlays sit under the measured header bottom (`--top-h`).
- **Camera bar** (`.views`): Front, Side, Rear, Close, Reset; 44 px buttons, gold when pressed. Desktop bottom left above the strip; phone top right under the header. On short landscape screens (667×375, 844×390), the bar is one "View: <current> ▴" toggle (`.views-toggle`, `aria-expanded`). The five buttons open as a column menu above it (`.view-list`, 40 px rows), which closes on a choice, Escape or an outside tap. The open menu is capped at `--views-room`, the measured gap between the header bottom and 4 px above the toggle, less an 8 px margin, with a minimum of 88 px (`sizeViewsMenu()` in App.tsx). Its list scrolls vertically if the five rows do not fit. It is raised to z-index 4, above the fixture banner and toasts (z-index 3). The current view scrolls into it when it opens.
- **Panel / bottom sheet** (`.panel`): a sticky head (`.panel-head`: `position: sticky; top: calc(-1 * var(--panel-pad))`, surface background, 1 px `--line` rule below; `--panel-pad` is 16 px wide, 8 px phone, 12 px landscape) with the title (`h2`, focus target on open) and a 44 px close button, so both stay in view while the contents scroll; visitor tabs (Hang, Find, Free wish, Refer, Account); content; a separate "Public data and tools" row (Rules & data, Export, Owner or Judge tools when the wallet holds that role, Guide); licence footer.
- **Ornament cards** (`.kind-grid` / `.kind`): radio inputs drawn as 4-column thumbnail cards with an SVG of the model in the chosen colour, the name and price. Pepe (kind 5) always has a frog-green face (`PEPE_GREEN` `#4f9a3a`), and the chosen colour goes to his beret and bow tie, matching the 3D model at both LODs and the colour legend "Accent colour (hat and bow tie)"; gold ring when selected; focus ring via `:has(input:focus-visible)`.
- **Colour swatches** (`.swatches` / `.sw`): 44 px radio circles with hidden names, plus a custom colour input.
- **Branch row** (`.branch`): "Choose a branch on the tree" starts picking (gold markers on free slots, `.pick-bar` with Cancel); once chosen: slot link, status, Change and Clear.
- **Referrer line** (`.ref-line`): the incoming `?ref=` address and its eligibility in plain words (ok green, warn amber), with Remove.
- **Advanced** (`details.advanced`): manual slot number and referrer address entry, closed by default.
- **Summary** (`.summary`): ornament, colour, branch, wish, referrer, price plus gas in Sepolia test ETH, the gift-pool share; the reason line; the full-width primary button ("Sales closed" in this release).
- **Gift strip** (`.strip` in `.dock`): gift pool now (`treasury()`), ornaments of 10,000, wishes, round status pill; loading, error with Retry, and stale (amber border, block and Refresh) states. Pool label changes to "Left in gift pool" after settlement and "Gift pool, refunding" during refunds.
- **Referral credits** (Refer tab): "Referral credits, lifetime" and "Claimable now" are separate rows. The status line (`role="status"`) reads "Verified at confirmed block N", or "Reading purchase logs to block N: P%" with a 6 px gold `progress.scan` bar, or, in amber, "Stale: last verified at block N" / "Unavailable: no verified total yet" with the cause and a Retry link. A failure never shows 0. Copy and Share do not depend on this read.
- **Dock** (`.dock`): the strip, and while the panel is closed the open buttons ("Hang an ornament" or "Continue: slot N", plus the last section).
- **Cards** (`.card`): selected ornament, ambiguous-tap choices, transaction status (emerald or red left rule).
- **Guide** (`.guide`): sticky header with Back to the tree, a 68ch column, contents links, kind list, split bar and table, pending terms list.

## Responsive behaviour

- **Wide (> 760 px)**: panel docked right (400 px, top 68 px), open by default and closable; dock and strip run along the bottom left of it; the camera frames the tree in the area left of the panel and above the strip.
- **Phone (≤ 760 px)**: opens with the tree visible and the sheet collapsed; the dock (strip plus open buttons) sits at the bottom with safe-area padding. The sheet rises to at most 72 dvh with a handle, closes with × or Escape, hides the dock while open, and collapses while a branch is being chosen (it reopens after the pick). Inputs are 16 px; all controls are at least 44 px.
- **Landscape phone (≥ 561 px wide, ≤ 500 px tall)**: a compact 340 px side panel instead of a sheet, so the tree stays visible (311 px of tree at 667 wide). The dock ends 16 px left of it, and the camera controls collapse into the View menu.
- **Camera**: `setObstructions(header, panel, bottomInset)` and `refit()` re-frame the tree after any panel, sheet, dock, viewport, orientation or visual-viewport (keyboard) change; drag to orbit, pinch or scroll to zoom.
- **Motion**: `prefers-reduced-motion` stops auto-rotate, snow, camera flights and frog animation (still poses) and removes CSS transitions.

## Drafts

Kind, colour, wish, free wish, chosen slot and referrer live at the app root and in `sessionStorage` (`imd-tree-draft-v1`), so tabs, the sheet, the guide and reloads keep them. A link's `?ref=` overrides a stored referrer; removing it also removes it from the address bar.

## Revision 4 layout notes (from web/src/styles.css and web/src/App.tsx)

- Measured offsets: App.tsx writes `--top-h` (the header's bottom edge, including the top safe area) and `--dock-top` (the distance from the viewport bottom to the dock's top edge) to the root element. They are updated whenever the header, panel, dock, camera bar or viewport changes size.
- Camera bar (`.views`):
  - Desktop and landscape phones: `bottom: calc(var(--dock-top) + 8px)`, so a wrapping strip, Retry or the open-controls row pushes it up.
  - Portrait phones: top right at `calc(var(--top-h) + 4px)`.
  - Landscape: a single View toggle with a menu above it (finish release; the wrapping bar is gone). Revision 5: the menu never extends above the header. Its height is limited to `--views-room` and it scrolls inside that, and it paints above the fixture banner.
- Landscape phones (`min-width: 561px and max-height: 500px`, `LANDSCAPE` in App.tsx): the panel is a 340 px side panel anchored right (finish release; was 360 px), below the header, inside both side safe areas, with no max-height. The dock stays visible left of it. Scene framing treats the panel as a side panel.
- Panel edge: one 1 px ring drawn by the box-shadow, using `--line`, plus a drop shadow. No border.
- Branch selection: the pick bar (`role="group"`) holds a status line plus "Type a slot" and "Cancel" (44 px). Only unsold slots are candidates. When all 10,000 are sold, branch selection is disabled and labelled.
- Close-up: a focused slot is framed so the preview ornament is at least 48 CSS px (`FOCUS_MIN_PX`) in the free area. It is framed again when that area changes. Reset returns to the whole tree.
