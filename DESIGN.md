---
name: Critorino
description: Non-custodial payments in ink and lime. One token file, one set of brand marks, every surface.
colors:
  ink: "#111510"
  paper: "#f5f5ef"
  surface: "#fffdf6"
  raised: "#ffffff"
  sunken: "#ecefe6"
  text: "#111510"
  text-2: "#4a5249"
  muted: "#5f675e"
  line: "#dde1d6"
  line-strong: "#c9cec3"
  field-border: "#7d857a"
  lime: "#cbfa47"
  lime-deep: "#a7d82e"
  accent-text: "#3f5a0a"
  accent-wash: "#eef8d0"
  info: "#2e4ccf"
  success: "#2f6b1d"
  warn-text: "#8a4a0c"
  warn-bg: "#fff1dc"
  danger: "#b03a27"
  danger-bg: "#fbe9e5"
  dark-bg: "#0f120e"
  dark-surface: "#171c16"
  dark-raised: "#1d231c"
  dark-sunken: "#22281f"
  dark-text: "#eef0e8"
  dark-text-2: "#c3c9bf"
  dark-muted: "#9aa396"
  dark-line: "#2c3229"
  dark-line-strong: "#3a4236"
  dark-field-border: "#687263"
  dark-accent-text: "#cbfa47"
  dark-accent-wash: "#232c14"
  dark-info: "#93a7ff"
  dark-success: "#8fd673"
  dark-warn-text: "#ffc27a"
  dark-danger: "#ff8a75"
typography:
  display:
    fontFamily: "Gabarito, system-ui, sans-serif"
    fontSize: "clamp(1.875rem, 3.2vw, 2.5rem)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  heading:
    fontFamily: "Gabarito, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 650
    lineHeight: 1.3
  body:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.3
  micro:
    fontFamily: "Figtree, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
  figure:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "28px"
  pill: "999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "24px"
  6: "32px"
  7: "48px"
  8: "80px"
  9: "128px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 20px"
  button-accent:
    backgroundColor: "{colors.lime}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 20px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.pill}"
    height: "44px"
    padding: "0 16px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    height: "44px"
    padding: "0 12px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "24px"
  sidebar:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.dark-text}"
---

# Critorino design system

## Overview

Operate mode for the console, a focused single task for the checkout. The identity is the ink
sidebar and the lime accent: lime marks the one thing that matters on a screen (the primary action,
the live state, a paid status), never decoration. Everything else is quiet paper, lines and type.
Amounts, addresses and order numbers are set in the system monospace so every digit lines up and
can be checked character by character.

## Colors

- `apps/web/src/styles/tokens.css` is the only place a colour is written. It has two layers:
  primitives (`--n-0` to `--n-1000` for the green-tinted neutrals, `--lime-*`,
  `--green-*`, `--amber-*`, `--red-*`) and roles (`--bg`, `--text`, `--accent-text`...) that pick a
  primitive per theme with `light-dark()`. Stylesheets use roles; a primitive appears outside the
  token file only where a surface is fixed to ink (the stage, code, the sidebar).
- A panel can fix its own theme with `.scheme-light` or `.scheme-dark`: the roles are redeclared on
  those classes, so the order card stays paper on the ink stage in either theme. Setting
  `color-scheme` alone does not do this, because the roles are resolved where they are declared.
- Light mode is the default; dark mode follows `prefers-color-scheme` and can be forced from
  Settings. Every token has a light and a `dark-` pair.
- Text tokens all pass 4.5:1 on paper, surface and sunken in their mode. `line` is decorative; any
  border that tells someone where to type uses `field-border` (3:1 or more).
- `lime` is a background with `ink` text (15.2:1). It is never text on paper (1.53:1). On paper the
  accent as text is `accent-text`.
- Status colours always come with a word or an icon, never colour alone.

## Typography

- Three faces, the same in the site, the checkout, the console, the phone app and the programs: `--font-display`
  (Gabarito) for headings and headline amounts, `--font-ui` (Figtree) for all other text, `--font-figure` (JetBrains
  Mono) for addresses, order numbers and table figures. Gabarito shares the round letters of the logo.
- They are served with the page, never by another company, and cut to the letters we use: 43 KB on a first visit, then
  kept. Files, licences and how to cut them: `apps/web/src/fonts/README.md`. Do not add a weight or a face without
  measuring.
- Text shows at once in the device's own font, at the same width, and changes when ours arrives. Do not preload the
  fonts: on a slow connection that delays the page by 0.1 to 0.2 seconds.
- Gabarito has one weight, 600. Headings use `--track-display` or `--track-heading`; size carries the hierarchy, not
  boldness. The site's opening uses `--text-hero`, its sections `--text-section`.
- A payment page never uses joined symbols (ligatures): in an address or a link, every character is drawn as itself.
- Scale (tokens): `--text-micro` 13 px, `--text-label` 14 px, `--text-small` 15 px, `--text-body`
  17 px, `--text-title` 18 px, `--text-heading` 24 px, `--text-lede` 18-21 px (fluid) for the
  paragraph under a section heading. Inputs never go below 16 px (prevents zoom on focus).
- Reading: `--measure` (68ch) caps prose lines; `--leading-body` 1.65, `--leading-prose` 1.75 for
  the developer docs. Docs section headings use the display face.
- Labels are sentence case, never small capitals, and never sit above a heading as an eyebrow;
  table headers use `micro`.
- `figure` (monospace, `tabular-nums`) is for addresses, hashes, order numbers and amounts in tables
  and copy rows. Headline amounts (the total, the checkout amount, "send exactly") use the display
  font with `tabular-nums`. Long values wrap with `overflow-wrap: anywhere`; they are never truncated without
  a way to see and copy the whole value.
- One copy button everywhere (`lib/copy.ts`): an icon beside the value, with no words, that turns into a tick. Its name for people
  who hear the page says what it copies. Actions that copy something the page does not show, such as a link in a list, keep their words.

## Layout

- Breakpoints: 600 px (phone to tablet), 900 px (sidebar appears), 1200 px (two-column dashboards).
- Spacing comes from the `spacing` scale only.
- Console: ink sidebar from 900 px; below it, a top bar with a menu button and the current view's
  name. Content column max 1120 px.
- Public pages share `--site-max` (1320 px) for the header capsule, bands, doc pages and footer.
  The header, its links and the footer are rendered once by the site build (`<!--SITE-NAV-->`,
  `<!--SITE-LINKS-->`, `<!--SITE-FOOT-->` in `vite.config.ts`), so no page carries its own copy.
- Doc pages (developers, terms, privacy) open with the same ink stage as the home page: the
  document's first heading and paragraph become the stage title and lede, with the page's actions
  or its update date below. Each section is a glass card with the ticket corner whose heading
  pins below the header while it is read; table headers pin below that. The contents card sits in
  a sticky left column with a reading progress line and marks the section in view (a small script,
  `apps/web/src/site/docs.ts`); on phones it becomes a sticky strip. Code blocks use the home page's code
  window with a Copy button. Sections slide in from alternating sides and the stage recedes as the
  page scrolls; both are scroll-driven CSS and off with reduced motion.
- The self-hosted console takes the same page light, a glass top bar and display headings, and
  keeps its own working layout.
- Checkout: one column up to 1024 px (max 512 px, centred, usable at 360 px). From 1024 px the
  payment pane sits left and the order card right, sticky. Inside the payment pane (a container),
  the QR code moves beside the amount and address once the pane is 500 px wide; below that the
  amount due sticks to the top of the pane while the customer scrolls to the address.
- Developer docs: sticky table of contents beside the article from 1024 px; below it, a sticky,
  swipeable strip of section links under the header. Wide tables scroll sideways and keep their
  codes whole.

## Elevation & Depth

Console: nearly flat. Cards separate from the page by `surface` on `paper`, a 1 px `line` border and
a hairline shadow (`--shadow-card`). Controls sit on `raised`. `--shadow-float` is for dialogs,
menus, the off-canvas sidebar and the setup card.

Public pages (site, request, checkout) add one material, glass, with one meaning: a surface that
floats over the page and stays while content moves under it (the header capsule, the sticky order
card, the payment pane, the request form and preview, the docs strip). Tokens: `--glass`,
`--glass-strong` (anything holding text over moving content), `--glass-line`, `--glass-hi` (the top
highlight), `--glass-blur`, `--shadow-glass`. `.ambient` on `body` adds the page light: two slow
lime and green glows and, in dark mode only, a vignette (`--vignette`); shadows are deepened only in
dark mode. Without `backdrop-filter`, or with reduced transparency requested, glass falls back to
the solid `surface`.

## Shapes

`sm` for fields, chips and QR paper, `lg` for console cards and dialogs, `xl` for the site's stage,
`pill` for every button, segmented control, nav item, toast and status tag.

**Ticket** (`--shape-ticket` 22/22/22/4, `--shape-ticket-sm` 14/14/14/3, class `.ticket`): public
cards are rounded on three corners and nearly square at the bottom left, like a torn receipt stub.
Choice tiles, the amount due, notices and coin badges use the small form. A 56 x 3 px lime tab on
the top edge marks the pane where the current task happens (payment pane, request form, facts).

## Brand moves

Each is CSS only and has one meaning wherever it appears.

- **Scan frame** (`.frame`): four lime corner brackets around the thing a person scans or pays,
  echoing a QR code's finder squares. It locks in once when the element appears. Used on every
  payment QR code (checkout, request result, console result, the site's sample). Never on
  decoration; an element that scrolls (`overflow: auto`) cannot carry it, because the corners sit
  outside the box.
- **Bracket index** (`.index`): corner ticks around a number. Only for real sequences (the request
  form's four parts). The site's three steps use large outlined numerals instead.
- **Arrow pill** (`.button-go`): an arrow after the label of the action that moves someone forward.
  At most one per header and one per section. The same arrow, drawn from `--arrow-mask`, turns 45
  degrees for links that open elsewhere (the explorer link).
- **Capsule nav** (`.pill-nav` on the site, the segmented control everywhere): related links or
  choices in one pill-shaped group.
- **Stage** (site only): the opening is an ink panel inset from the page, holding the product's own
  pieces (order card, framed QR, a paid tag, a link), labelled as an example. On phones it runs
  full width.
- **Turning stage** (home page only): one slide per thing people can do, all on the same grid cell so
  the page below never moves. The tabs name them, and the lime line that fills under the chosen tab is
  the clock: pointing at the stage, focusing it or scrolling past it pauses the line, and choosing a tab
  or pressing the button stops it for good. Under reduced motion it never turns. The first slide holds
  the h1 and is there without script; each other slide leads to a page or section with the same facts,
  so nothing is only in the rotation. On phones the tabs come before the text.
- **Section column** (the shop): grouped links with icons beside the work, sticky, in the console's
  hand. On phones it becomes a sticky row, and the first screen repeats the main ones as tiles.
- **Colour field** (site only): one lime band, inset like the stage, holding one figure, 0 %, the
  share Critorino takes of a crypto payment, beside an ink receipt of what is not charged.
- **Ticker** (site only): one line of coin and network chips moving sideways, paused under reduced
  motion.
- **Progress hairline**: a lime line under the site's sticky header that fills with the page's
  scroll (`animation-timeline: scroll()`), absent where unsupported or under reduced motion.
- **Spec rows** (`.spec`): label left, data right in the figure face, hairlines that draw in as the
  row enters (`animation-timeline: view()`).

## Motion

Two authored moments: the turning stage, and in its first slide the status chip crossfading from
"Watching" to "Paid", which is the product in one loop. Everything else moves only with the scroll and only where the movement says
something (`site.css`, under `@supports (animation-timeline: view())` and
`prefers-reduced-motion: no-preference`; content is visible without it):

- Section headings wipe up from a clip as they enter.
- In a sticky split, the heading holds while the cards arrive from the right, and a lime rail beside
  them fills as you read down.
- The two sides of a comparison come from their own side (skip from the left, give up from the
  right; the 0 % from the left, its receipt swinging in from the right). Network tiles alternate.
- The code sample types itself in, line by line.
- The hero's order card and QR drift at two depths as the page leaves.

Sideways entrances never widen the page (`main` clips horizontal overflow). Distances come from
`--slide`; durations and easings from the motion tokens. No scroll listeners in script.
- Console selected nav item: an ink pill with a lime icon and dot, not a lime block; lime stays for
  the one accent action.

## Brand and icons

- The logo is two linked rings on a lime tile with one sharp corner, and the word drawn from the same rings. Files,
  colours and rules: `assets/brand/README.md`. `scripts/brand.ts` draws every size; `npm run check` fails when a file
  differs from it. Never type the name in a font next to the icon.
- Pages place it with a comment that the build replaces with the drawing, so it shows before any script runs:
  `<!--LOGO-->` in a `.brand` element with an `aria-label`, `<!--WORD-->` in the footer and `<!--LINKED-->` for the
  icon whose rings can move. Its colours are the tokens `--logo-tile`, `--logo-ring` and `--logo-dots`.
- One moment belongs to the logo: at the end of a payment the rings stand apart while the money is unconfirmed
  (`data-link="apart"`) and link when it is received. Nothing else in the interface animates the logo.
- Below 380 px wide the site header shows the icon alone.
- Interface icons are authored in `apps/web/src/lib/icons.ts`: 24 px grid, 1.75 stroke, round caps and joins,
  `currentColor`. Mark an element with `data-icon="name"` and `mountIcons()` draws it. No icon fonts,
  no Unicode glyphs, no emoji.
- Coin and network marks live in the same file and follow the same grid and stroke, so they take
  the theme colour: BTC, ETH, BNB, SOL, USDC, USDT, a card mark, and Base, Arbitrum, Polygon and
  TRON (Bitcoin, Ethereum, BNB Smart Chain and Solana reuse their coin's mark). They are Critorino's
  own line drawings, not the projects' official logos. In static HTML use `data-coin="USDC"` or
  `data-network="BASE"`; in code use `coinIcon`, `networkIcon`, or `coinLabel` / `networkLabel`
  (mark plus text, for tables). Where several networks share a row, show their marks with the names
  in `title` and `aria-label`.
- Checkout choices carry the mark in a `.coin-badge` (small ticket shape) that turns lime when
  chosen. The amount due, console balance tags and holdings tables carry the mark inline.
- The share picture (`/icons/share.png`) and the share tags are added to every public page by the site build.

## Components

- **Buttons**: primary (ink), accent (lime, at most one per view), secondary (outlined), and
  quiet (text only, for low-stakes actions). All 44 px tall. Destructive actions use `danger` text
  on a secondary button and always confirm what will happen.
- **Fields**: label above, hint below in `muted`, error below in `danger` with an icon. Never
  placeholder-as-label.
- **Status tags**: awaiting, detected, paid, underpaid, expired, unknown. Each has a word; colour
  supports it.
- **Notices**: a tinted container (`warn-bg`, `danger-bg`, `sunken`) with an icon and a title.
  No thick side borders.
- **Menus**: Share and Save use one menu button each instead of a row of buttons.
- **Dialogs**: native `<dialog>`, title, close button with a 44 px target, actions at the bottom
  right (full width on phones).
- **Focus**: one `:focus-visible` ring for every interactive element: 2 px `accent-text` (light) or
  `lime` (dark), 2 px offset. Fields show a 3 px tinted ring instead.
- **Order card** (`order.css`): payee, optional title, amount at display size, optional product
  image above (contained, never cropped, at most 240 px tall), summary table with right-aligned
  tabular figures and a bold total, then the note. The checkout, the request preview and the home
  page demo all use it, so what a merchant previews is what the customer gets.
- **Item editor**: one row per item (name, quantity, price, remove); on screens under 420 px the
  price drops under the name. The running total turns `success` when it matches the amount.
- **Public pages** (request, site): same tokens and components as the console; the site adds a
  wide hero, numbered steps and an FAQ of native `<details>`. Code samples sit on ink with a
  `line-strong` edge so they read in both themes.
- **Browser surfaces**: selection is lime on ink; caret, checkboxes and radios use `accent-text`;
  scrollbars use `line-strong`; selects draw their own chevron.

## Do's and Don'ts

- Do show "Not watching", "Unknown" or "Could not read" when a value was not read. Don't show 0.
- Do state what will happen to money before the button that does it.
- Do keep one accent action per view.
- Don't put marketing copy on a console screen.
- Don't use text under 12 px, thick side borders, gradients behind figures, or emoji.
- Don't animate layout. State changes may fade or slide under 220 ms (`--dur`) and are instant
  under `prefers-reduced-motion`. The only longer motions are the scan frame locking in
  (`--dur-slow`) and the site's drifting sample pieces; both stop under reduced motion.
- Don't write a colour outside `tokens.css`.
