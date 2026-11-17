---
version: 1
slug: "src-features-front-desk-frontdeskpage-tsx"
primary_target: "src/features/front-desk/FrontDeskPage.tsx"
related_targets: ["src/components/layout/AppShell.tsx","src/styles.css"]
---

# Surface brief: staff app shell and every staff screen

Scope: the authenticated staff app (shell, navigation, Overview, Today and every staff screen). Mode: Operate. Build path: code-led. Light theme only.

Audience and job: reception on a front-desk PC or touch tablet, often with a guest waiting; housekeeping and maintenance on budget Android phones; owner and manager glancing remotely. Under 15 units, so the whole inn fits on one screen.

Constraints: the official logo (maroon seal, src/components/shared/Wordmark.tsx) is unchanged and is the ONLY place maroon appears. Plain words, icon + word for every state, tap don't type, big read-back before money moves. Numbers only from real data: no invented ratings, no trend lines until real history exists. Banner photo is a labelled placeholder (public/placeholder) until the owner supplies real photos.

## Direction contract

THESIS: The familiar hotel-management dashboard, done to the standard of the best products in the category, at the owner's explicit request (reference image: navy sidebar, welcome banner with photo, number cards, room-status ring, recent bookings, pastel quick-action tiles); refuses the cramped grey admin table and invented vanity metrics.

OWN-WORLD: Cool off-white ground (#F4F5F9), white rounded cards (16px) with soft two-layer shadows, a deep navy sidebar (#131A2C) with the maroon logo on top, gold (#D4A24C) for the current page pill and "just changed", green for go/ready/paid, blue for guest, purple for "waiting for a check", red for problems; pastel icon tiles (mint, sky, sand, lavender, rose); Archivo, bold regular-width headings, tabular figures for money.

STORY: Owner and manager open Overview: welcome, tonight's rooms, arrivals and departures, money taken and owed, room status, recent bookings, quick actions. Reception opens Today: who comes, who goes, every room's opening, one green action each. Phone staff get a numbered list. Anything that just changed stays lit gold until Seen. Money never moves without a large read-back.

FIRST VIEWPORT: Navy sidebar (logo, labelled menu, gold pill on the current page, Sign out at the bottom); light bar with a rounded search field and the signed-in person; page content in white rounded panels on the off-white ground. Phones: navy header and bottom tabs.

FORM: the category standard played straight (the standing exit), chosen by the owner over the rolled directions; its craft bar is the owner's reference image. Kept from the earlier round: room openings as the state graphic, held change highlights, numbered phone order. seed:a8c458c9267a29afb183ce3dcc8a5362

SIGNATURE: the room opening (fills or empties over about 300ms when a room's state changes) and the gold "Just changed / Seen" highlight. Reduced motion swaps instantly.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
