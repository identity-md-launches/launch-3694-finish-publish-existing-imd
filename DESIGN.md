# DESIGN.md: IMD Christmas Tree site

Taken from the final source: `web/src/styles.css`, `web/src/App.tsx`, `web/src/wallet/ConnectSheet.tsx` and `web/src/scene/TreeScene.ts`.

## Tokens (`web/src/styles.css` `:root`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#041611` | Page background, header gradient start |
| `--surface` | `rgba(6, 18, 12, 0.92)` | Panel and camera-view bar |
| `--surface-2` | `#0c2218` | Cards, pills, active tab, default button |
| `--line` | `#1f4434` | Borders, dividers; hover border `#2f6650` |
| `--text` | `#eef3ee` | Body text, focus ring |
| `--muted` | `#a9bcb0` | Hints, notes, inactive tabs and view buttons |
| `--emerald` | `#19a874` | "ok" pill, confirmed-transaction bar |
| `--gold` | `#f2c14e` | Primary button, links, active view, active-tab underline; hover `#f6cf6d`, press `--gold-press` `#d9a933` |
| `--danger` | `#ff8a80` | Errors, invalid fields, reverted transactions |
| Fixture | `#4a3608` / `#fff3cf` | Synthetic-fixture banner and pill |
| `--radius` | `10px` | Buttons and cards; panel and sheet 14px (16px top corners on phones), pills 999px, inputs 8px |

Spacing is a 4px grid: 4px gaps in tab and view rows, 8px inside forms, 12px between panel blocks (10px on phones), 16px panel and page insets.

## Typography

- One family: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. `ui-monospace` only for addresses and digests (`.mono`).
- Scale: 13 / 15 / 17 / 20 px (`--fs-s`, `--fs-m`, `--fs-l`, `--fs-xl`); body 15px/1.5. h1 20px/700 (17px under 360px wide), h2 17px/600, h3 15px/600. Weights 400, 600 and 700.
- Numbers that change use `font-variant-numeric: tabular-nums` (`.num`). There is no letter-spacing and no all-caps text.

## Components

- **Header**: brand (favicon + h1) and one wallet control: Connect, "Switch to Sepolia", or the short address with Disconnect. Fixture views show a "Fixture view" pill instead.
- **Wallet sheet**: a native modal `<dialog>` (backdrop `rgba(0,0,0,.6)`, 48px rows, close with Escape, the backdrop or ×; Tab stays inside and focus returns to Connect). It is centred on desktop and a full-width bottom sheet under 760px. Rows list EIP-6963 wallets by name, then Coinbase Smart Wallet. A generic "Browser wallet" row appears only when no named row covers it. On phones with no provider, "Open in …" wallet-browser links appear.
- **Camera view bar** (`.views`): Front, Side, Rear, Close and Reset view. Buttons are at least 44px tall (`min-height: 44px`). The active view is gold with `aria-pressed`.
- **Panel** (`.panel`): status line (ornament count + "Sales closed" pill), then the tabs: Hang, Find, Wish, Account, Rules, Owner or Judge (role holders only) and Export. The tabs are pill buttons at least 44px tall with a gold inset underline on the active tab. The row wraps (`flex-wrap: wrap`) and does not scroll, so every label stays whole. With six or seven tabs it takes two rows at 390 and in the 380px desktop panel.
- **Hang form** (`.grid-hang`): Type spans the row so "Name, price ETH" is never clipped. Color and Slot share the next row, followed by Wish and the full-width gold **Buy** button. The note under Buy (`#buy-note`, `role=status`) gives the blocking reason. While sales are closed it reads: "Sales and wish entries are closed. They open only after the owner approves the published terms and calls launch(), and a reviewed site release enables entries; see Rules." The Wish tab shows the same note. The full V1 terms and prerequisites are in Rules.
- **Ambiguous tap** (`.choices`): one 44px button per candidate ornament.
- **Cards** (`.card`): the selected ornament and the transaction status (pending, replaced, cancelled, reverted, done), marked by an inset 3px bar.
- **Buttons** (`.btn`): 44px minimum height. States: rest, hover, active, disabled (60% opacity, `not-allowed`) and focus-visible (2px `--text` ring, 2px offset). Variants: primary (gold) and ghost.
- **Fields**: inputs, selects and textareas are 40px minimum height with an 8px radius. An invalid field (`aria-invalid`) gets a `--danger` border.

## Scene

The WebGL canvas fills the screen. The fir stands in a midnight courtyard with emerald and gold lighting, lanterns, paths, gifts and frogs. When a slot is focused, the camera's view offset centres it in the area that the header and panel leave uncovered: above the bottom sheet on phones, left of the panel on desktop. The overview stays centred.

## Responsive behaviour

- **Over 760px:** the panel is a 380px column on the right (`top: 64px`, `bottom: 16px`), and the view bar sits at the bottom left.
- **760px and under:**
  - The panel becomes a bottom sheet (`max-height: 57dvh`, 16px top corners).
  - The view bar moves to the top right under the header.
  - The fixture and scene messages and the toast sit at `top: 112px`, clear of the view bar.
  - The favicon in the header is hidden.
- **390×844:** the tree, the status line, all six tabs (two rows), the Hang form and the Buy button share the first screen. Buy is fully visible, and the first line of its note shows.
- **320 wide:** the tabs wrap to two rows and nothing scrolls horizontally. Measured in headless Chromium; see `docs/frontend-validation.md`.

## Motion

Auto-orbit, falling snow, preview spin and frog animation are replaced with still, grounded poses under `prefers-reduced-motion`, and the site responds to preference changes. CSS transitions cover colour properties only and are switched off under reduced motion.

## Share card

`index.html` has a title, description, SVG favicon, `og:title` and `og:image` (`./og.png`, a 1200×630 render of the whole tree with the controls hidden).
