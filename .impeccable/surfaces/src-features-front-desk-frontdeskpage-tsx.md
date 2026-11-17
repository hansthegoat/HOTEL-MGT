---
version: 1
slug: "src-features-front-desk-frontdeskpage-tsx"
primary_target: "src/features/front-desk/FrontDeskPage.tsx"
related_targets: ["src/components/layout/AppShell.tsx","src/styles.css"]
---

# Surface brief: staff app shell + Front desk "Today"

Scope: the authenticated staff app (shell, navigation, Today, and every staff screen built after it). Mode: Operate. Build path: code-led. Light theme only.

Audience and job: reception on a front-desk PC or touch tablet, often with a guest waiting; housekeeping and maintenance on budget Android phones; owner and manager glancing remotely. Under 15 units, so the whole inn fits on one screen.

Constraints: the official logo (maroon seal) is unchanged and is the ONLY place maroon appears. The owner freed the palette and fonts (2026-11-17). Plain words, icon + word for every state, tap don't type, big read-back before money moves.

Unresolved: real room data is sparse; rates not loaded.

## Direction contract

THESIS: The inn as an Accra tropical-modernist building: rooms are openings in a breeze-block wall whose fill tells their state, so the desk reads the house at a glance; refuses the grey SaaS dashboard of identical stat cards and the old cream-and-serif look.

OWN-WORLD: Limestone ground (#ECEFED), white work surfaces, a deep verdigris shell (#0D3B39) with faint louvre light, verdigris for go (#0F6B60), sun-ochre for "you are here" and work (#D88518), guest blue, fault red; hairline 1px dividers in a shared grid; Archivo throughout (wide cut for headings and room numbers, normal for text), tabular figures for every amount.

STORY: Staff open the app and see today: who comes, who goes, every room's opening. Anything that just changed stays lit until someone taps Seen. Phone staff get a numbered list: do the top one first. Money never moves without a large read-back.

FIRST VIEWPORT: Verdigris top bar (logo, labelled nav with an ochre underline on the current page, search, user). Left column: "Today", date, three counts, Arriving and Leaving lists by time (late first), one green action per row. Right: the Rooms wall, a hairline grid of room cells (opening, number, state word, guest, next action). Phones: verdigris header, numbered task list, bottom tab bar.

FORM: Accra tropical modernism (breeze block, terrazzo, louvres), my top-ranked grounded candidate, chosen by the owner over the rolled direction; raised by the boarding-pass/gate-board challenger (held change highlight until acknowledged, ranked phone order). seed:a8c458c9267a29afb183ce3dcc8a5362

SIGNATURE: the room opening. When a room's state changes, its opening fills or empties (about 300ms, ease-out); a changed row or cell holds an ochre highlight until Seen. Reduced motion swaps instantly.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
