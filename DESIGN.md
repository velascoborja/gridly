# Gridly Design System

## 1. What Gridly Is

Gridly is a personal finance tool people open every week to record income and expenses, reconcile real balances, and track multi-year wealth. The amounts are the content. Everything else (surfaces, hairlines, labels, controls) exists to make those numbers fast to read and edit, and should stay out of the way.

The visual language draws from Stripe's clarity: a single purple accent (`#533afd`), deep navy ink (`#061b31`), cool-tinted slate paper, light display weights, and tabular numbers. It is built with Next.js 16, Tailwind CSS v4, shadcn/ui on Base UI, and Geist.

**Where values live:** every color, radius, shadow, easing curve, and surface value is defined once in `src/app/globals.css`. This document defines how to use them. If a value you need is missing, add a semantic token there; never inline literals in components.

### Surface registers

Gridly spans three distinct registers so the product neither flattens into monochrome boilerplate nor turns daily screens into marketing chrome:

| Register | Where | Posture |
|---|---|---|
| **Operate** | Monthly view, Annual Summary, Movements, Evolution, Settings, Setup, Help, AI Assistant | Calm, dense, workspace-first. Standard platform controls always win. Color is structural (primary action, active state, temporal month context, financial sign, chart series). Zero hero flourishes or decorative motion. |
| **Persuade** | Public landing page (`/[locale]`) | Architectural light paper with alternating quiet tonal bands. One dominant focal point per viewport, real computed product previews (never placeholder mocks), varied section anatomy, and concrete claims that pass the Swap Test. |
| **Experience** | Year Wrapped (`/[locale]/[year]/wrapped`) and its 1080×1350 PNG export card | Rare-tier celebratory storytelling across an explicit full-screen boundary. Keeps Gridly's typography, tokens, and numeric rigor on a deep matte obsidian-navy stage with editorial scale contrast and pattern breaks—never glassmorphism, glowing orbs, or floating particles. |

## 2. Principles

1. **Numbers first.** On every screen, the amounts carry the visual weight. Labels, chrome, and decoration step back.
2. **Calm for repeat use.** A screen opened every week must feel quiet, fast, and predictable. Novelty wears thin; consistency compounds.
3. **One locked accent.** Purple (`primary`) means interactive, selected, or primary focus. Financial positive/negative tokens belong to amounts and deltas. No second accent competes.
4. **Surface separation ladder.** Always reach for the cheapest separator that works:
   `Whitespace → Alignment → Typography → Quiet surface tint → 1px hairline → Elevation → Card`
   Use a bordered card only when the region is an independently distinct panel or actionable object—never by reflex.
5. **Extend before inventing.** Reuse and refine primitives in `src/components/ui/` and existing screen patterns before introducing parallel components.
6. **Was this chosen, or did it happen?** Every border, badge, icon, subtitle, and transition must earn its pixels. Before shipping, apply Chanel's rule: remove one unnecessary element.

## 3. Color & Tokens

### Semantic tokens

Use semantic tokens through Tailwind utilities (`bg-card`, `text-muted-foreground`, `border-border`, `bg-primary`, `ring-ring`).

| Token | Role |
|---|---|
| `background` / `foreground` | Architectural paper ground and default deep-navy ink |
| `card` / `card-foreground` | Solid primary card and panel surfaces |
| `popover` / `popover-foreground` | Menus, popovers, dialogs, dropdowns |
| `muted` / `muted-foreground` | Quiet tonal bands, row hovers, footers, secondary labels and metadata |
| `secondary` / `secondary-foreground` | Secondary buttons and neutral fills |
| `primary` / `primary-foreground` | Primary actions, active selection, links, main chart series |
| `accent` / `accent-foreground` | Quiet primary-tinted hover/focus fill for list/menu items; never a competing hue |
| `border` / `input` | Hairline dividers, card borders, input borders |
| `ring` | Focus-visible rings |
| `destructive` | Irreversible/delete actions and error text |
| `financial-positive` / `financial-negative` / `financial-neutral` | Amount coloring via `.finance-number-positive`, `.finance-number-negative`, `.finance-number-neutral` |
| `chart-1` … `chart-5` | Multi-series charts beyond the primary series |
| `surface-1` … `surface-3` | Translucent floating overlay surfaces (used by `.surface-depth*` on floating overlays only) |
| `elevation-1` … `elevation-3` | Shadow tiers (`shadow-raised`, `shadow-floating`) |
| `warning` | Estimates and soft warnings (amber); never errors (`destructive`) |
| `month-past` / `month-future` (+ `-foreground`) | Temporal context of a month: month rail chips, past/forecast panels (forecasts use dashed borders) |
| `hero-*` | Dark month hero and dark editorial surfaces: `hero-foreground`, `hero-muted-foreground`, `hero-border`, `hero-control`, `hero-positive`, `hero-negative`, `hero-accent`, with `.surface-hero*` and `shadow-hero*` |
| `wrapped-*` | Deep matte Year Wrapped stage: `wrapped-bg`, `wrapped-surface`, `wrapped-surface-hover`, `wrapped-track` |
| `overlay` | Backdrop behind dialogs and sheets (always with an opacity modifier) |

Shadow tokens beyond the `Card` default (`shadow-sm`): `shadow-featured` (reserved for the single featured preview/hero surface on a screen, never on buttons or secondary banners), `shadow-sheet` (bottom sheets), `shadow-raised`, `shadow-floating`, `shadow-hero`, `shadow-hero-current`.

### Brand reference values

These values anchor the palette. Use them only when authoring or updating tokens in `src/app/globals.css`, never as literals in components:

- Purple `#533afd`, purple hover `#4434d4`, soft purple tint `#b9b9f9` / `#d6d9fc`
- Deep navy ink `#061b31`, label slate `#273951`, body slate `#64748d`
- Cool hairline `#e5edf5`, soft paper `#f6f9fc`
- Deep obsidian stage `#070d1c`, matte stepped dark surface `#0f182d`

### Rules

- **Zero raw colors in components:** No hex literals (`#...`, `[#...]`), no `rgb()`/`rgba()`/`hsl()`, and no raw Tailwind palette classes (`text-emerald-600`, `bg-rose-500`, `bg-white`, `text-black`).
- **OKLCH & tint cohesion:** Define new UI tokens in OKLCH in `src/app/globals.css` with matching `:root` and `.dark` values. Neutrals stay cool-tinted toward Gridly's navy/indigo family—never mix warm beige neutrals with cool slate.
- **Dark mode is re-derived, never inverted:** Base dark surfaces stay around `L 0.14–0.18` (never pure `#000`), elevated surfaces step lighter (`+0.03–0.04 L`) with crisp 1px borders instead of heavy drop shadows, and accents lift lightness slightly while lowering chroma to avoid glare.
- **Contrast floors (verified on rendered pixels):** WCAG 2.2 AA (`≥ 4.5:1` for body and secondary text, `≥ 3:1` for large display type, icons, input borders, and focus rings) and APCA (`Lc ≥ 75` body, `≥ 60` secondary/large). On dark surfaces (`hero-*`, `wrapped-*`), muted metadata must remain clearly legible (`≥ 0.65` white opacity).
- **Color never works alone:** Pair color with sign (`+`/`−`), labels, or icons for financial states and errors.
- **Sanctioned data exceptions:** Tag colors come exclusively from `TAG_COLORS` in `src/lib/tags.ts`. Canvas 2D exports (`src/lib/wrapped-card-canvas.ts`) read live CSS custom properties from `document.documentElement` with documented token fallbacks.
- **Native browser chrome:** Theme `::selection`, `caret-color`, `color-scheme`, and `:focus-visible` consistently in `src/app/globals.css`.

## 4. Typography

**Fonts:** Geist Sans for all UI text, Geist Mono strictly for code, API endpoints, keyboard keys (`<kbd>`), and mathematical expressions (never as decorative "technical" labeling). `body` enables `"ss01"`, `"cv02"`, `"cv03"`; do not redeclare per component.

### Product scale

| Role | Classes | Notes |
|---|---|---|
| Page title (`h1`) | `text-3xl md:text-4xl font-light tracking-[-0.04em] text-foreground` | One per page, `text-wrap: balance` |
| Section heading (`h2`) | `text-2xl sm:text-3xl font-light tracking-[-0.035em] text-foreground` | Sentence case, `text-wrap: balance` |
| Card / group title (`h3`) | `text-base font-medium` (the `CardTitle` default) | Normal tracking (`0`), sentence case |
| Body | `text-sm` (app) / `text-base` (landing prose, `max-w-[65ch]`) | `text-wrap: pretty`, normal tracking |
| Label / metadata | `text-xs` or `text-sm`, `font-medium`, `text-muted-foreground` | Sentence case, untracked |
| KPI value | `text-3xl`–`text-5xl font-light tracking-[-0.04em] finance-number` | Largest element in its area |
| Table / list amount | `text-sm finance-number` | Right-aligned in columns |

### Rules

- **Display tracking stays on display sizes:** Negative tracking (`-0.035em` to `-0.04em`) and tight leading (`1.04–1.12`) apply strictly to `h1`, `h2`, and large display KPIs—never to `h3–h6`, labels, or body text.
- **Weights:** `300` (`font-light`) for display titles and large KPIs, `400` (`font-normal`) for body, `500` (`font-medium`) for labels, buttons, and card titles, `600` (`font-semibold`) sparingly for a single emphasized value. **No `700` (`font-bold`) or heavier.**
- **Every figure uses `.finance-number`** (`tabular-nums lining-nums`, `-0.015em` tracking)—including numeric inputs, table columns, counts, percentages, and chart tooltips—so digits align vertically and never jitter while editing.
- **No eyebrow labels:** Never place a small uppercase, tracked, or pill-wrapped kicker above a heading (`<small>FEATURES</small>`, `<Badge>Resumen 2026</Badge>`). Let the heading announce itself; add a sentence-case description below only if it contributes new information.
- **No single-word headline tricks:** Never italicize, recolor, or swap font family on one word inside a heading.
- **No decorative numbering or middle-dot soup:** Use `01 / 02 / 03` only when the sequence is genuinely chronological or procedural. Prefer clean spacing and structure over long `A · B · C` metadata chains.
- **Uppercase** is reserved for literal abbreviations (`EUR`, `IVA`, `MCP`, `ES`/`EN`) and `<kbd>` keys.

## 5. Layout, Spacing & Responsiveness

- **Spacing rhythm:** 4px base, mostly 8px steps (`gap-2`, `gap-3`, `gap-4`, `gap-5`, `p-4`, `p-5`). Enforce Gestalt proximity: space above a heading is at least 2× the space between that heading and its content.
- **Cards** take padding from the `Card` primitive (`py-5`, `px-5`, `gap-5`; `size="sm"` uses `py-4`, `px-4`, `gap-4`). Do not override card padding per instance without a structural reason.
- **Dense data, generous frame:** Rows inside lists and tables are compact and scannable; breathing room lives around and between sections. Never pad individual rows like mini-cards.
- **Alignment:** Data screens are left-aligned. In tables and ledgers, text labels align left and `.finance-number` columns align right. Centered layouts are reserved for empty states and auth/lock screens.
- **Safe layout primitives:** Use `overflow-x: clip` on `html`/`body` (preserves `position: sticky`), `min-h-dvh` instead of `100vh`, `minmax(0, 1fr)` on grid tracks, `min-w-0` on shrinking flex children, and `scroll-padding-top` to clear sticky headers on keyboard focus.
- **Mobile first (375px):** Every screen works cleanly at `375px` with `16px` horizontal gutters and zero horizontal page overflow. Keep interactive touch targets comfortable (`≥ 40–44px` on mobile), adapt multi-column grids down to single column where content wraps tightly, and open secondary mobile editors as a `Sheet` (`Dialog` on desktop).
- **One focal point per viewport:** Pass the squint test—when blurred, the primary number/action and reading order must remain obvious.

## 6. Surfaces, Radius & Elevation

### Shape lock (radius scale)

Derived from `--radius` (`10px`) in `src/app/globals.css`:

- `rounded-md`: buttons, inputs, selects, tabs, list rows, inline callouts
- `rounded-lg`: cards, panels, dialogs, alert-dialogs, sheets, chart containers
- `rounded-full`: `Badge` chips, avatars, status dots, switches only
- **Concentric inner corners:** when an element sits inside a padded container, `innerRadius ≤ outerRadius − padding`.
- **No arbitrary or oversized radii:** Avoid `rounded-xl`, `rounded-2xl`, `rounded-4xl`, or `rounded-[...]`.

### Elevation & backdrop blur

| Level | Use | How |
|---|---|---|
| Flat | Inline content, rows inside a card, hairline ledgers | No shadow |
| Tinted well | Quiet section bands or recessed summary footers | `bg-muted/35`–`bg-muted/50`, no border + shadow combo |
| Card | Standard cards and panels | `shadow-sm` (the `Card` default) |
| Raised | Sticky headers, floating toolbars | `.surface-depth-raised` or `shadow-raised` |
| Floating | Popovers, command palettes, dropdown menus | `.surface-depth-floating` or `shadow-floating` |
| Featured | The single hero/preview surface on a screen | `shadow-featured` (never on buttons or secondary cards) |

### Hard surface rules

- **Clean architectural canvas:** Keep page backgrounds quiet and solid (`bg-background`). No multi-color radial gradient blobs, aurora washes, or decorative blueprint grids behind content.
- **No nested cards:** Never place a bordered card inside a bordered card (including wrapping charts inside a second bordered box inside `<Card>`). Separate internal sections with spacing, subtle `bg-muted/35` fills, or `1px` `divide-y` hairlines.
- **No one-sided accent stripes:** Never use `border-l-2` / `border-l-4` in an accent color on rounded boxes to signal state; tint the surface or highlight the active state cleanly.
- **Blur is for floating chrome only:** `backdrop-filter: blur(...)` belongs on sticky headers, dialog/sheet overlays, and floating popovers—never on static page cards, KPI cards, or Year Wrapped story panels.

## 7. Components & Data Visualization

Start from `src/components/ui/` (`button`, `card`, `badge`, `input`, `select`, `dialog`, `alert-dialog`, `sheet`, `dropdown-menu`, `separator`, `skeleton`). Extend primitives with variants rather than duplicating styled elements.

- **Buttons:** One `default` (primary) button per action area; sibling actions use `outline`, `secondary`, or `ghost`. `destructive` is tinted, and irreversible actions confirm through `AlertDialog` naming both the object and the destructive verb. Every icon-only button requires an `aria-label`.
- **State completeness:** Interactive controls support default, hover (gated cleanly), instant `:focus-visible` ring (no fade-in delay), active press, disabled (`opacity-50`), loading (shape-matched `Skeleton` for `> 300ms`; skip spinners for instant ops), inline error (persisting user input), and composed empty state (one sentence + one clear action).
- **Cards:** `CardHeader` with `CardTitle`, optional `CardDescription` only when it adds new context, and optional `CardAction`. `CardFooter` for totals or actions only.
- **Badges & tags:** `Badge` for short factual status words; user expense tags use `TAG_COLORS`. Do not place decorative badges on headings or repeat information already conveyed by a signed colored number.
- **Lists & tables:** Rows hover with `bg-muted/50`, hairline `divide-y`, left-aligned labels, right-aligned `.finance-number` amounts. Never wrap every list item in its own shadowed card.
- **Icons:** `lucide-react` at `size-4` (default inside buttons), single stroke weight, `currentColor`. Never wrap routine row icons in tinted square icon boxes. Never use `Sparkles`, emoji, or gamification icons (`Trophy`, `Flame`) in UI chrome—use semantic domain icons (e.g., `BotMessageSquare` for the AI Assistant).
- **Charts (Recharts & Wrapped bars):**
  - Every chart answers one clear question. Bars start at zero baseline.
  - Main series uses `var(--color-primary)`, positive/negative use `var(--color-financial-positive)` / `var(--color-financial-negative)`, secondary series use `var(--color-chart-2)`…`var(--color-chart-5)`.
  - Tooltips format currency with `formatCurrency` and `.finance-number`.
  - Render charts directly inside `CardContent` (no nested bordered chart box), no 3D, no decorative gradient fills, no circular radial gauges for single percentages, no infinite SVG pulse animations, and no legend when there is only one series.

## 8. Motion & Micro-interactions

Every transition passes the **Frequency × Purpose Gate** (from Emil Kowalski's design-engineering discipline):

| Frequency | Examples | Rule |
|---|---|---|
| **100+ / day or keyboard-initiated** | Tab switches, nav clicks, keyboard shortcuts, command palette, list navigation | **0ms** — no custom entrance animation |
| **Tens / day** | Hover states, button press, row selection, inline edit toggle | `80–150ms` color/opacity/background (`active:scale-[0.97]` on buttons only; never lift cards on hover) |
| **Occasional** | Dialogs, bottom sheets, toasts, entry highlight, lock toggle, height disclosure | `150–300ms` (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`), exits slightly faster than entrances |
| **Rare / first-time** | Year Wrapped chapter reveals & swipe navigation | Earned delight budget: Lead → Support choreography (`≤ 360ms`), 1:1 pointer-tracked swipe, 100% interruptible |

### Motion rules

- **Exact curves:** Use `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) for entrances/exits, `--ease-in-out` (`cubic-bezier(0.77, 0, 0.175, 1)`) for on-screen morphs, `--ease-drawer` (`cubic-bezier(0.32, 0.72, 0, 1)`) for full-width sheets, and `linear` for progress bars. Never use `ease-in` on UI entrances.
- **No `scale(0)`:** Popovers and dialogs enter from `scale(0.95–0.96)` + `opacity: 0`.
- **No `transition-all`:** Specify exact composited properties (`transition-colors`, `transition-transform`, `transition-[background-color,border-color,color,opacity]`). Never animate `blur()` on height disclosures.
- **No looping decorative animations:** No floating orbs, pulsing dots, infinite SVG rings, or staggered page-load reveals on daily screens.
- **Reduced motion ships with every animation:** `@media (prefers-reduced-motion: reduce)` and `motion-reduce:` collapse spatial transforms, staggers, count-ups, and active scales to crisp instant or short opacity transitions while preserving state feedback.

## 9. UI Copy

- **Spanish first:** Write every string in `messages/es.json` first, then mirror exact keys in `messages/en.json`. Zero hardcoded UI copy in components (including `sr-only` close buttons and loading screens).
- **Concrete & honest (Swap Test):** Name the real thing ("Gastos fijos", "Saldo final", "Cuadre de mes"). If a headline could sit unchanged on any generic fintech site, tighten it with real Gridly specifics.
- **Ban 1st-gen AND 2nd-gen AI copy tells:**
  - *1st-gen hype:* "Descubre", "Potencia", "Revoluciona", "Sin esfuerzo", "Sin fricciones", "Todo en uno", "Insights", "Mágico", "Impulso patrimonial".
  - *2nd-gen virtue/template tells:* Self-praising filler ("honesto", "tranquilo", "cuidadosamente diseñado"), repetitive *"No X, sino Y"* contrast frames, negation runs (*"Sin X, sin Y, sin Z"*), and invented stats.
- **Tight budgets:** Keep landing headlines concise (ideally ≤ 10 words, ≤ 2 lines), descriptions focused (1–2 sentences), and CTAs specific (`Verb + Object`, consistent label per intent).
- **Actionable states:** Errors state what happened + how to fix it (no apologies or jokes around money/deletion). Empty states explain what belongs here + one primary action.
- **Sentence case** everywhere, including buttons, headings, and table headers. Format all currency with `formatCurrency` from `src/lib/utils.ts`.

## 10. Anti-Slop Checklist & Over-Correction Guardrails

Run this gate before calling any UI work complete.

### Avoid

- Eyebrow / kicker labels or decorative pill badges above headings
- Hex literals, `rgb()`/`rgba()`, `hsl()`, or raw Tailwind palette colors in components
- Arbitrary one-off radii, font sizes, or shadows (`rounded-[...]`, `rounded-xl`, `text-[13px]`, `shadow-[...]`)
- Page-level glowing blobs, aurora/magenta radial washes, floating spark particles, or decorative blueprint grids
- Glassmorphism (`backdrop-blur`) on static cards or dark Wrapped panels
- Card soup: cards inside cards, bordered boxes wrapping charts inside cards, or every list row styled as its own shadowed card
- One-sided colored accent stripes (`border-l-2` / `border-l-4`) on rounded boxes
- Tinted icon-box squares on routine rows, `Sparkles` / emoji / gamification icons in UI chrome
- Arbitrary `01 / 02 / 03` markers on non-sequential lists
- Bold (`700+`) weights, display tracking applied to `h3–h6`, or single-word italic/color swaps in headings
- Centered layouts or centered numeric columns on data screens
- Infinite looping animations, hover card lifts, `transition-all`, or unguarded reduced-motion states
- Mint/secondary hover flashes or a second accent competing with purple
- Placeholder copy or uncomputed fake numbers in shipped UI

### Guard against over-correction slop

Removing AI slop does **not** mean replacing Gridly's identity with another cliché:
- Do **not** switch to warm cream + serif + terracotta, raw 2px-black brutalism, terminal-core `[ // ]` cosplay, or lifeless monochrome gray.
- Preserve what makes Gridly unmistakably Gridly: crisp `#533afd` purple signal, deep navy `#061b31` ink, Geist tabular numbers, the signature dark month hero, real calculation-engine previews, and an editorial dark Year Wrapped built on matte surfaces and clean typography.

### Automated & Studio Gate

`tests/design-tokens-source.test.mjs` enforces the checkable token, weight, eyebrow, shadow, and raw-color rules across `src/app` and `src/components`.

Before marking any UI task done, verify:
1. Does every color, radius, shadow, and curve come from `src/app/globals.css` or `src/components/ui/`?
2. Did you use the cheapest rung of the Surface Separation Ladder (zero nested cards, zero unnecessary boxes)?
3. Is there one focal point per viewport, with `.finance-number` amounts right-aligned and carrying the visual weight?
4. Do all strings exist in both `messages/es.json` and `messages/en.json` and pass the Swap Test?
5. Did you inspect the live rendered result in the browser at desktop width (`1280px`+) and mobile width (`375px`) with zero horizontal overflow?
6. Applying Chanel's rule: if removing any border, badge, subtitle, or animation loses nothing, did you remove it?
