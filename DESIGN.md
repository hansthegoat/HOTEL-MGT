---
name: Megalos Charis Inn Staff App
description: The inn as Adinkra cloth, a cream and maroon staff app where every room is a comb-ruled square with its state stamped in ink.
colors:
  maroon: "#8b1e2d"
  maroon-deep: "#6e1724"
  green: "#2e9d5b"
  green-ink: "#1f7a47"
  green-ink-hover: "#19663b"
  cream: "#f8f7f1"
  comb-grey: "#9ca3af"
  paper: "#ffffff"
  ink: "#1f1a1b"
  ink-muted: "#5c5f66"
  ink-subtle: "#7a7d84"
  rule: "#e4e0d6"
  field-rule: "#dcd7cb"
  wash: "#f1eee5"
  skeleton: "#ece8de"
  amber: "#a2580b"
  red-orange: "#c2410c"
  info-blue: "#285e9c"
  on-maroon: "#fbf7f2"
  on-maroon-muted: "#e8cfd2"
  on-maroon-subtle: "#d9b3b8"
typography:
  display:
    fontFamily: "Playfair Display Variable, Playfair Display, ui-serif, Georgia, serif"
    fontSize: "36px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Playfair Display Variable, Playfair Display, ui-serif, Georgia, serif"
    fontSize: "22px"
    fontWeight: 600
  title:
    fontFamily: "Playfair Display Variable, Playfair Display, ui-serif, Georgia, serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.15
  room-number:
    fontFamily: "Playfair Display Variable, Playfair Display, ui-serif, Georgia, serif"
    fontSize: "23px"
    fontWeight: 600
    lineHeight: 1
  amount:
    fontFamily: "Montserrat Variable, Montserrat, ui-sans-serif, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.1
    fontFeature: "tabular-nums lining-nums"
  body:
    fontFamily: "Montserrat Variable, Montserrat, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Montserrat Variable, Montserrat, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.3
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "10px"
  2xl: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.green-ink}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 16px"
  button-primary-hover:
    backgroundColor: "{colors.green-ink-hover}"
  button-primary-large:
    backgroundColor: "{colors.green-ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    height: "48px"
    padding: "0 24px"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "40px"
    padding: "0 16px"
  button-outline-hover:
    backgroundColor: "{colors.wash}"
  button-destructive:
    backgroundColor: "{colors.red-orange}"
    textColor: "{colors.paper}"
    rounded: "{rounded.md}"
    height: "40px"
  room-square:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    padding: "12px 14px"
  state-stamp:
    textColor: "{colors.green-ink}"
    rounded: "{rounded.full}"
    size: "68px"
  state-stamp-tag:
    textColor: "{colors.green-ink}"
    rounded: "{rounded.full}"
    height: "28px"
    padding: "0 10px"
  shell-rail:
    backgroundColor: "{colors.maroon}"
    textColor: "{colors.on-maroon}"
    width: "240px"
  shell-rail-active:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.maroon}"
    rounded: "{rounded.md}"
    height: "40px"
  read-back-panel:
    textColor: "{colors.amber}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: Megalos Charis Inn Staff App

## Overview

**Creative North Star: "The Adinkra Cloth"**

The inn is read as a stamped cloth. A cream ground carries white work surfaces; a maroon rail carries the identity; every room is a square ruled in fine grey comb lines, and its state is pressed into it as a round ink stamp with an icon and one short word. Reception sees the whole house at once, taps the one green action in the square, and moves on. Hierarchy comes from scale contrast (large room numbers and amounts against quiet 13 to 15px support text) rather than from boxes, badges and chrome.

The staff are often not highly literate and work with a guest waiting. So the system speaks in plain words ("Ready", "Guest", "Dirty", "Wait", "Fault", "Paid", "Void"), shows one job per screen, favours tapping over typing, and reads money back large before it moves. Colour never carries meaning alone; every state has an icon and a word. The screens are named "Today" and "Bookings" on every device.

It rejects the category default of a grey dashboard of identical stat cards over a long table. Nothing is deleted from sight: a cancelled thing is stamped VOID.

**Key Characteristics:**
- Light theme only; dark tokens deliberately reuse the light values until dark is designed.
- Maroon is identity, green is go, amber is work to do, red-orange is a problem.
- Playfair Display for names and numbers of things; Montserrat with tabular figures for everything operational, amounts included.
- Flat surfaces, hairline rules, near-no shadow.
- Round ink stamps are the single signature; they press in when a state changes.

## Colors

A restrained cream, white and maroon palette with one go-green and two work-signal inks, each with a fixed job.

### Primary
- **Inn Maroon** (#8b1e2d): identity only. The shell rail and top bar (via the cream-on-maroon scope), page titles, room numbers, guest-in stamp, text links, selection tint, focus ring on light surfaces, caret.
- **Deep Maroon** (#6e1724): the darker maroon reserved in the token set; no shipped component uses it yet.
- **Ledger Green Ink** (#1f7a47): every go action. Primary button fill, Ready and Paid stamps, success, radio accent. Hover is #19663b. It is the deepened green because the brand green fails text contrast.
- **Brand Green** (#2e9d5b): fills, badges and large shapes only (3.5:1 on white). Never for text or button labels.

### Neutral
- **Cream Ground** (#f8f7f1): page background and the active nav pill on maroon.
- **Paper White** (#ffffff): cards, room squares, dialogs, fields.
- **Comb Grey** (#9ca3af): comb lines on the Room Board, separator dots, scrollbars. Lines and borders only, never text.
- **Warm Ink** (#1f1a1b): body text. **Slate Muted** (#5c5f66): secondary text. **Slate Subtle** (#7a7d84): placeholders.
- **Parchment Rule** (#e4e0d6) borders and dividers; **Field Rule** (#dcd7cb) input borders; **Wash** (#f1eee5) hover background; **Skeleton** (#ece8de).
- **Cream on Maroon** (#fbf7f2), **Rose Mist** (#e8cfd2), **Rose Dust** (#d9b3b8): text tiers inside the maroon scope.

### Signal
- **Work Amber** (#a2580b): needs cleaning, waiting for a check, room not ready, money owed.
- **Problem Red-Orange** (#c2410c): faults, late departures, void, destructive actions. Always with an icon and words.
- **Info Blue** (#285e9c): informational only.

### Named Rules
**The Four Jobs Rule.** Maroon says who we are, green says go, amber says work remains, red-orange says something is wrong. A colour is never borrowed for another job.
**The Never Alone Rule.** No state is shown by colour alone: pair it with an icon and a plain word.
**The Green Ink Rule.** Text and button fills use green ink (#1f7a47); the lighter brand green is for shapes.

## Typography

**Display Font:** Playfair Display Variable (with Georgia, serif)
**Body Font:** Montserrat Variable (with system-ui, sans-serif)

**Character:** A classical serif voice for what staff look for (page, room, guest) against a plain, legible sans for what they act on. Lining figures throughout; the `num` utility sets tabular lining numerals on every count and amount.

### Hierarchy
- **Display** (600, 36px, 1.0, -0.01em): page title in maroon ("Today"), with the date in 15px muted beneath.
- **Headline** (600, 22px): list headings such as "Arriving today", with the count in 15px sans muted.
- **Title** (600, 16 to 19px serif): guest names in rows and squares (16 to 18px); dialog guest name (19px).
- **Room number** (600, 23px, 1.0, maroon): the first thing in each square.
- **Amount** (700, 36px tabular, 1.1): the read-back figure in money dialogs; in rows "Owes" amounts are 16px bold amber.
- **Body** (400, 15px, 1.5): default text; buttons are 14px semibold (13px small, 15px large).
- **Label** (600, 13px): sublines, legend meanings, stamp words (bold, uppercase, inside stamps only).

### Named Rules
**The Number Is Large Rule.** Room numbers and amounts are set large; support text stays small. Do not bold everything instead.
**The Tabular Money Rule.** Every amount and count uses tabular lining figures and sans, never serif.

## Layout

Cream page, content in a two-column work area from 1024px: the Room Board takes the left flexible column and two short lists (Arriving, Leaving) plus the stamp key take a fixed 320px right rail, with 40px column gap and 32px row gap. Below 1024px the lists come first in reading order, two-up from 768px, then the board. The board is an auto-fill grid of squares, minimum 236px each, so under 15 rooms fit on one screen. Page header is a wrapped row: title and date left, "n arriving, n leaving, n staying" right.

The maroon rail is 240px expanded and 92px collapsed (icons always with words, labels wrap rather than cut); on phones a 56px maroon top bar replaces it and a 56px cream bottom bar offers three tabs plus More. Spacing runs on a 4px base; square padding is 12 by 14px; list rows are 12px vertical.

## Elevation & Depth

Flat by default. Depth is conveyed by tone (cream ground, white paper, maroon rail) and by hairlines, not shadows. Two soft shadows exist as tokens (`0 1px 2px` at 4% and a 16px ambient at 6%); only buttons and fields use the smallest. Selection and focus use outline, not glow.

### Named Rules
**The Hairline Rule.** Separation is a 1px rule in Parchment or Comb Grey. Never a hard offset shadow, never a heavy drop shadow.
**The Triple Comb Rule.** A room square is a shared outer 1px comb line plus an inner 1px comb rule inset 4px, drawn as an inset shadow of card colour then grey.

## Shapes

Gently squared: 6px buttons and fields, 8px cards and panels, 10px dialogs, 12px large sheets. The Room Board squares are square-cornered (0) so the comb lines meet cleanly. Stamps and stamp tags are fully round. Stamps are tilted -7 degrees like a hand press; tags are not rotated. Focus is a 2px maroon outline offset 2px (cream on maroon).

## Components

### Buttons
- **Shape:** 6px radius, 14px semibold, 40px tall (36 small, 48 large), taps scale to 0.98.
- **Primary:** green ink fill, white text; hover darkens to #19663b. One per room square or row.
- **Outline:** white with parchment border, wash on hover; used for secondary next actions (Housekeeping, See the fault, Guest bill).
- **Ghost / Destructive / Accent:** ghost for Cancel; red-orange fill for destructive; maroon accent variant exists.
- Disabled is 60% opacity with no pointer.

### State Stamp (signature)
A 68px round ink stamp: 2.5px ring, a 1px inner ring at 55% opacity, a 17px icon above a 13px bold uppercase word, tilted -7 degrees. Words: Ready, Guest, Dirty, Wait, Fault, Paid, Void. Inks: green ink for Ready and Paid, maroon for Guest, amber for Dirty and Wait, red-orange for Fault and Void. On a state change the new stamp presses in (scale 1.35 to 1, rotate -16 to -7, opacity in, 320ms, ease-out) and the old one fades in 120ms; no press on first paint; reduced motion swaps instantly. A small inline Stamp Tag (28px pill, 1.5px border, 13px) carries the same words and inks in lists and in the key.

### Room Square
White, comb-ruled. Top left: room number (maroon serif 23px), guest name (serif 16px), one plain subline (13px; amber if the room is not ready, red-orange if the guest is late). Top right: the stamp. Bottom row: "Owes" amount in amber if any, and the one next action. The stamp key ("What the stamps mean") sits in the right rail on wide screens and under the board otherwise.

### Guest Rows
Divided list under a serif heading; guest name as serif link, 13px muted detail, optional amber "Owes" amount, one small green action right.

### Money Read-back Dialog
Rounded 10px dialog. The amount is the first thing seen: a centred panel with an amber-tinted ground and border, "Still owed" with an icon, the amount at 36px bold tabular, the guest's name in serif. Choices are large radio rows (44px minimum, selected row takes a maroon border), then Cancel (ghost) and the green confirm.

### Navigation
Maroon rail, cream text tiers, 14px labels with 19px outline icons at 1.75 stroke; the active item is a cream pill with maroon bold text; counts for Housekeeping (amber) and Maintenance (red-orange) sit in small cream pills. Collapsed rail shows icon over a 11px wrapped label with a tooltip. Mobile bottom bar: 11px labels, active in maroon.

### Wordmark
The official logo, redrawn as a vector: a round seal holding two buildings on a ground line, with "MCI" in serif beneath, plus the inn name in serif. `tone="maroon"` (maroon seal, cream drawing) sits on cream or white; `tone="cream"` (cream seal, maroon drawing) sits on maroon. `public/favicon.svg` is the same drawing with fixed colours, used as the browser tab icon.

### Inputs
40px, 6px radius, white, parchment border; hover darkens the border slightly; focus turns the border maroon with a 20% maroon ring; invalid is red-orange border.

## Motion

Crisp and quick, because the front desk works fast. The utilities and keyframes are defined in `src/styles.css` under "Motion"; reuse them, don't invent new curves.

- **Curves.** `ease-out` is `cubic-bezier(0.23, 1, 0.32, 1)` and is used for everything that appears. `ease-drawer` is `cubic-bezier(0.32, 0.72, 0, 1)` and is used for sheets. Never use ease-in.
- **Press.** Buttons, nav items and tappable rows scale to 0.97 on `:active` in 100–160ms. This is CSS, so it stays smooth while a page loads. Use `pressable` for non-button tiles.
- **Menus, selects and popovers** (`motion-pop`): open at 200ms from scale 0.97 at the trigger's origin, close at 150ms. Never animate from scale(0).
- **Tooltips** (`motion-tip`): appear 140ms after the 300ms delay. A neighbouring tooltip opens instantly with no motion.
- **Dialogs** (`motion-modal`, `motion-scrim`): open at 240ms from scale 0.96, centred; close at 150ms. The scrim is warm ink at 45% (`--scrim`), never black.
- **Sheets:** open at 400ms and close at 200ms on `ease-drawer`.
- **Pages** (`page-enter`): a 6px, 220ms settle, in CSS.
- **Loaded content** (`content-reveal`): a 400ms soft cross-blur over the skeleton.
- **Label changes** (`TextSwap`): "Check in Ama" changes to "Checking in…" with a 4px blurred rise over 150ms.
- **Wrong input** (`useShake`): a 360ms shake on a wrong password or code.
- **State stamps** press in at 320ms.
- **Toasts** keep Sonner's own motion. On phones they sit above the tab bar.
- **No motion on what repeats all day:** no sliding active pill in the menu, and no animation on the command palette.
- **Reduced motion:** every duration collapses and only the state change remains.

## Do's and Don'ts

### Do:
- **Do** use plain one-word state names and always pair a stamp or colour with an icon and a word.
- **Do** put exactly one green primary action in each room square or row.
- **Do** show any amount large and tabular before money moves, with the guest's name beside it.
- **Do** use "Today" for /front-desk and "Bookings" for /reservations on every device.
- **Do** keep the page title in maroon serif and the rail in maroon with cream text.
- **Do** keep a cancelled thing visible and stamped Void rather than hiding it.
- **Do** use the `bg-hover` wash for shadcn hover backgrounds; maroon (`--accent`) is never a hover tint.

### Don't:
- **Don't** use the brand green (#2e9d5b) or Comb Grey for text; use green ink and the slate tones.
- **Don't** use red-orange for anything that is not a problem, or amber for anything that is not work to do.
- **Don't** build a grey dashboard of identical stat cards or a long table where the board and short lists serve.
- **Don't** use hard offset shadows or heavy drop shadows; depth is tone and hairline.
- **Don't** introduce a dark theme or new accent hues until they are designed; dark reuses the light tokens.
- **Don't** set amounts in serif or in proportional figures.
