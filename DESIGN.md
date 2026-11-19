---
name: Megalos Charis Inn Staff App
description: The familiar hotel dashboard in navy and gold, done to a modern SaaS standard. Crisp white panels on a cool ground, one green action per job, money read back large.
colors:
  ground: "#f4f5f9"
  shell: "#131a2c"
  shell-2: "#1c2540"
  card: "#ffffff"
  ink: "#151a2a"
  ink-muted: "#5a6072"
  ink-subtle: "#6b7186"
  border: "#e5e8ef"
  input: "#d6dbe5"
  hover: "#eef0f5"
  skeleton: "#e8ebf2"
  go-green: "#1d8558"
  go-green-hover: "#176c48"
  gold: "#d4a24c"
  gold-ink: "#85601a"
  gold-tint: "#fbf3e2"
  guest-blue: "#3b5bdb"
  wait-purple: "#7653c1"
  danger: "#c53030"
  accent-navy: "#2b3a67"
  logo-maroon: "#8b1e2d"
typography:
  page-title:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "26px (phone) / 30px"
  phone-bar-title:
    fontFamily: "Archivo Variable"
    fontSize: "17px"
    fontWeight: 600
    fontWeight: 700
    letterSpacing: "-0.02em"
  section-title:
    fontFamily: "Archivo Variable"
    fontSize: "17px"
    fontWeight: 700
  dialog-title:
    fontFamily: "Archivo Variable"
    fontSize: "19px"
    fontWeight: 700
  stat:
    fontFamily: "Archivo Variable"
    fontSize: "28px"
    fontWeight: 700
    fontFeature: "tabular-nums lining-nums"
  read-back-amount:
    fontFamily: "Archivo Variable"
    fontSize: "34px"
    fontWeight: 800
    fontFeature: "tabular-nums lining-nums"
  body:
    fontFamily: "Archivo Variable"
    fontSize: "15px"
    lineHeight: 1.5
  label:
    fontSize: "13–14px"
    fontWeight: 600
rounded:
  sm: "4px"
  md: "6px (chips, menu items)"
  lg: "8px (buttons, fields)"
  xl: "12px (rows, inner tiles, menus, room squares)"
  2xl: "16px (panels, cards, dialogs)"
shadows:
  xs: "0 1px 2px rgb(16 24 40 / .05)"
  sm: "0 1px 2px rgb(16 24 40 / .04), 0 1px 3px rgb(16 24 40 / .04)"
  md: "0 1px 2px rgb(16 24 40 / .04), 0 6px 16px -4px rgb(16 24 40 / .10)"
  lg: "0 2px 4px rgb(16 24 40 / .04), 0 12px 32px -6px rgb(16 24 40 / .18), 0 0 0 1px rgb(16 24 40 / .04)"
spacing: "4px base; 8 / 12 / 16 / 20 / 24 / 32"
---

# Design System: Megalos Charis Inn Staff App

## Overview

The owner chose the familiar hotel-management dashboard (navy sidebar with the logo, welcome banner, number cards, room-status ring, quick actions) and asked for it to feel like a modern SaaS product. The system plays the category straight and wins on precision: crisp white panels with a hairline ring and a soft offset shadow, one radius ladder, one type scale, tabular figures for every number, and motion that is quick and only where it explains something.

The staff are often not highly literate and work with a guest waiting. Plain words, one green action per job, icons always with a word, big tap targets (40px minimum, 44–48px for the main actions), and money read back large before it moves. Light theme only.

Maroon appears only in the logo (`src/components/shared/Wordmark.tsx`, `public/favicon.svg`) and the app icon, which are never restyled.

**App icon** (home screen, `public/apple-touch-icon.png`, `icon-192/512.png`, `icon-maskable-512.png`, `favicon-32.png`): a full-bleed maroon square with the cream two-building mark and "MCI", the seal's drawing without its outer circle, about 70% of the canvas (the maskable one smaller, inside the safe circle). Sources in `docs/brand/`. Browser tabs keep the round seal (`favicon.svg`).

## Colours

All tokens live on `:root` in `src/styles.css`; Tailwind names map to them in `@theme inline`.

- **Shell navy** `#131a2c`: sidebar and phone top bar (`surface-brand` scope, which swaps text tiers to light-on-dark and the focus ring to gold).
- **Ground** `#f4f5f9`, **card** white. Borders `#e5e8ef`, field borders `#d6dbe5`, hover wash `#eef0f5`.
- **Ink** `#151a2a`, muted `#5a6072`, subtle `#6b7186` (placeholders, 4.9:1).
- **Go green** `#1d8558` (6.4:1 with white): primary buttons, Ready, Paid, the success check.
- **Gold** `#d4a24c`: "you are here" (sidebar pill) and "just changed" (`changed` ground `#fbf3e2`, held until Seen). Fills only; words in gold use `#85601a`.
- **Guest blue** `#3b5bdb`: a guest is in; also text links ("See all", "View all", link buttons).
- **Wait purple** `#7653c1`: cleaned, waiting for a check.
- **Danger** `#c53030`: faults, late, owed, destructive.
- Functional tints (green, blue, gold, purple, red at about 10%) appear only behind an icon that carries that meaning: stat cards, quick actions, attention rows. They are never decoration.

**Never colour alone.** Every state pairs its colour with an icon or shape and a word.

## Typography

Archivo Variable throughout; `font-display` is the same family used bold for headings and figures. Body 15px / 1.5.

- Page title (`PageHeader`, Today, the Overview banner): 26px on phones, 30px from `sm`, bold, -0.02em.
- Section and panel title (`Panel`, `Section`): 17px bold. No decorative icon in front of it.
- Dialog title: 19px bold, left-aligned.
- Stat value: 28px bold tabular; its label sits above in 14px muted.
- Read-back amount in money dialogs: 34px extra-bold tabular, inside the navy read-back panel.
- Labels and meta: 13–14px; table headers 13px semibold muted.
- `num` utility = tabular lining figures. Every `td` and `th` gets tabular figures by default.

## Layout

- Sidebar 248px on desktop (1024px and up), a 92px icon-over-word rail on tablets (768–1023px), none on phones (below 768px; see Phone below).
- Sidebar groups: **Front desk** (Overview, Today, Bookings, Calendar, Guests), **Rooms** (Housekeeping, Maintenance, Rooms), **Money** (Payments, Refunds, Night audit, Reports), **Team** (Staff). Group labels on desktop, hairlines on the rail. Front-line roles with five items or fewer see one plain list.
- Content max width 1440px, gutters 16 / 24 / 32px. Page header, then panels with 20px gaps.
- Lists inside panels are divided rows (a hairline between rows), not stacked cards. Room squares inside the Rooms panel are flat (ring only, no shadow) so cards never nest.

## Phone (below 768px)

Apple's iPhone patterns, in the inn's navy and gold. Everything from 768px up is unchanged; phone-only styling uses `max-md:` (or base classes undone at `md:`).

- **Top bar** (`Topbar`): 44px navy bar plus the safe-area inset. The seal (links to Overview) on main screens, Back on deeper pages, search on the right. No title and no name in it: the page shows its own large title once (26px), and the bar's small title (17px semibold) fades in only after that title scrolls under the bar. Who is signed in lives in the Menu sheet.
- **Tab bar** (`MobileNav`): three tabs plus More, 56px plus the safe area, on a light translucent material (`tab-material`: white 80%, 20px blur; solid white with reduced transparency or no backdrop-filter). The tab for the page you are on is tinted navy (`--accent`), its icon lightly filled and its word semibold; the rest are grey (`--subtle`). No indicator line. Words match the page names. Tabs per role (`mobileTabsFor` in `nav.ts`): owner and manager Overview, Today, Money (Calendar if they cannot see money); finance Overview, Money, Payments; reception Today, Bookings, Calendar; housekeeping and maintenance their own first three. Everything else is under More.
- **Menu sheet** (More): grabber, "Menu", you (name and roles, opens My account), then inset grouped lists under the sidebar's groups (`NAV_GROUPS`: Front desk, Rooms, Money, Team), 48px rows with icon, word and chevron, hairlines inset past the icon (`inset-rows`). The current page has a quiet grey row and semibold word, no gold box. Sign out at the bottom in its own group.
- **Groups, not card soup**: a `Panel` on phones puts its title on the grey ground and its content in one flat white group (16px radius, no ring, no shadow). Rows inside are divided, not boxed. Where the content is already coloured or carded (attention rows, room squares, empty states) the group is transparent so cards never nest.
- **Stat tiles**: `StatCard` is a compact tile, two to a row (13px label, 22px figure, 32px icon chip), flat white on the ground. Today's three counts are one row of three tiles, with a full-width Walk-in under them.
- **Overview**: no photo and no card; the greeting is the large title and the summary reads in plain words for any count ("No arrivals or departures today").
- **Calendar**: 96px room column (names wrap to two lines), 52px days (about five in view), scroll sideways for more.
- **No rooms yet** (`NoRoomsYet`): Calendar, Today's Rooms and Overview's Room status say "Add your rooms to see …" with Add several rooms for people who may add rooms.
- **Touch**: no tap flash (`-webkit-tap-highlight-color: transparent`), no double-tap wait (`touch-action: manipulation` on links, buttons and labels), and an instant grey on touch-down for rows (`press-row`; fades out 200ms on release). Tab icons dip to .88 on press. A passive `touchstart` listener in `AppShell` makes iOS apply `:active`.

## Elevation

Edges come from a 1px ring (`ring-1 ring-border`); lift comes from a soft, offset, cool-tinted shadow. Panels use `shadow-sm`, hover lift `shadow-md`, and menus, popovers, dialogs and toasts `shadow-lg`. No hard offset shadows, no glow, no glass.

## Components

- **Button** (`ui/button`): 8px radius, 14px semibold, 40px tall (`sm` 36, `lg` 48). Primary is green with a 1px inner highlight; outline is white with the field border; secondary is the hover wash; ghost; destructive red; link (guest blue, keeps a full-height tap target). Press scales to 0.97. **One primary per screen** (and one per room square on the board).
- **Field** (`ui/input`, `authInputCls`): 40px (48 on sign-in), 8px radius, navy border and a 3px navy ring on focus, red border when invalid.
- **Dialog, Alert, Sheet**: white, 16px radius, left-aligned header, 40px close target at the top right.
- **Menus, Select, Popover**: 12px surface, 40px rows, open from the trigger.
- **Tabs and segmented controls** (`ui/tabs`, `Segments`): grey track, a white pill that slides under the choice (`useSlidingPill`).
- **Table** (`ui/table`, `DataTable`): white panel, grey header row in 13px semibold, 14px rows with a hover wash, tabular figures.
- **StatCard**: label and a tinted icon chip on top, the big number under, an optional coloured note. Phones: compact tile, two per row.
- **RoomStatusRing**: a donut with even gaps and a word-and-count key.
- **QuickAction**: white tile, tinted icon chip, label.
- **EmptyState**: a dashed outline slot, neutral icon chip, plain title and one line; never a card inside a card.
- **Skeletons**: `Skeleton`, shaped like the content; the shell itself loads as a skeleton. No spinners for loading content.
- **Money read-back panel**: navy panel with the guest, the room, "Still to pay" and the amount at 34px. Never animated.

## Motion

The tokens are the transitions.dev scale, installed once in `src/styles.css` under "Motion": `--duration-micro` 80ms, `--duration-quick` 150, `--duration-fast` 250, `--duration-medium` 350, `--duration-slow` 400, `--duration-very-slow` 500; `--ease-smooth-out` `cubic-bezier(.22,1,.36,1)`, `--ease-bounce`; distances 4/6/8/12/30px; scales .96/.97/.98/.99; blur 2/3/8px. Tailwind's own `ease-out` (`cubic-bezier(.23,1,.32,1)`) and `ease-in-out` keep their names, so transitions.dev's plain `--ease-out` keyword is installed as `--ease-tooltip`.

| What | How |
| --- | --- |
| Dialogs (`motion-modal`, `motion-scrim`) | open 250ms from scale .96, close 150ms |
| Menus, selects, popovers (`motion-pop`) | 200ms from .97 at the trigger's origin, close 150ms to .99 |
| Tooltips (`motion-tip`) | 150ms after the 300ms delay; a neighbour opens instantly |
| Sheets | 400ms in, 200ms out on the drawer curve |
| Page enter (`page-enter`) | 6px rise, 220ms |
| Skeleton to content (`content-reveal`) | 400ms cross-blur, once |
| Tabs and segmented controls (`t-tabs-pill`) | the pill slides in 250ms |
| Cleaning checklist (`t-acc`) | grid-rows accordion, 0fr to 1fr and back in 250ms; never a height or width tween |
| Progress bars | `scaleX` from the left, 250ms; never width |
| Press | scale .97, 100–160ms, in CSS |
| Wrong input (`useShake`) | 360ms decaying 8/6/4/2px shake |
| Confirmed payment or clean (`SuccessCheck`) | 500ms fade, turn and rise; the tick draws after 80ms |
| Dashboard stats (`SubtleNumber`) | only the changed digits cross-fade, rising or falling, 455ms |
| Room-status ring | grows in once, morphs over 500ms on change |
| Toasts (Sonner) | Sonner's rise plus a 2px cross-blur on arrival |
| Just changed (`changed`, `change-fade`) | gold ground fades in over 300ms, held until Seen |

**What never animates:** the sidebar pill between pages, the command palette (Ctrl K, via `DialogContent instant`: no modal or scrim motion), anything a keyboard shortcut opens all day, and every amount in a read-back or confirm dialog, and lists and counts while someone types a search (the list reveals once per filter). **Reduced motion:** one global rule collapses every duration and delay; only the end state shows. `TextSwap` swaps at once.

## Do and don't

- Do keep one green primary per screen; secondary actions are outline or ghost.
- Do pair every state colour with an icon or shape and a word.
- Do show any amount large and tabular before money moves, with the guest's name beside it.
- Do use `PageHeader`, `Panel`, `EmptyState`, `Skeleton` and `StatCard` instead of one-off chrome.
- Don't put a decorative icon before every heading, emoji or sparkles in the UI, gradients, glass, or tinted tiles without meaning.
- Don't nest cards; inside a panel use divided rows or flat squares.
- Don't use exclamation marks or filler ("Here's what's happening") in copy; say the fact.
- Don't use maroon anywhere except the logo, and don't add a dark theme until it is designed.
