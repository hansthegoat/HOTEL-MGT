---
version: 1
slug: "src-features-front-desk-frontdeskpage-tsx"
primary_target: "src/features/front-desk/FrontDeskPage.tsx"
related_targets: ["src/components/layout/AppShell.tsx","src/styles.css"]
---

# Surface brief: staff app shell + Front desk "Today"

Scope: the authenticated staff app (shell, navigation, Front desk home with the Room Board). Mode: Operate. Build path: code-led (user chose to review on the Vercel preview instead of mock-ups). Light theme only at launch.

Audience and job: reception on a front-desk PC or touch tablet, often with a guest waiting; must check in, check out, take payment and see every room's state in seconds. Owner/manager glance at the same board. Under 15 units, so the whole inn fits on one screen.

Constraints: brand pins palette (Maroon #8B1E2D, Green #2E9D5B, Cream #F8F7F1, Grey #9CA3AF) and fonts (Playfair Display display, Montserrat UI). Green #2E9D5B fails text contrast, so a deeper green ink carries text and button labels. Colour roles (user-approved): green = go/confirm/ready/paid, maroon = identity (shell, headings, selection), problems = separate red-orange with icon and words.

Unresolved: official logo SVG not yet supplied (text wordmark + circle mark stand-in); real room data is sparse (1 unit in the live DB).

## Direction contract

THESIS: The inn as Adinkra cloth: every room is a comb-ruled square with its state stamped in ink, so the front desk reads the whole house at a glance; refuses the category default of a grey dashboard of identical stat cards and a long table.

OWN-WORLD: Cream ground, white work surfaces, a maroon rail carrying the identity, green ink for go and ready, amber for needs-cleaning, red-orange only for problems. Fine triple comb lines (1px, brand grey) divide the board into squares. Round ink stamps with a state word carry status. Playfair for page titles, room numbers and the guest's name; Montserrat with tabular figures for everything else, amounts included.

STORY: Reception opens the app and sees today: who arrives, who leaves, and every room's stamped state. One tap on a room or guest shows the one next action. Money never moves without a large read-back.

FIRST VIEWPORT: Maroon side rail (top bar on phones) with labelled icons. Work area: page title "Today" in Playfair with the date; left two thirds the Room Board, a comb-ruled grid of room squares (room number large in Playfair, guest name, round state stamp, next-action button); right third two short lists, Arriving and Leaving, each row one green action. Primary action per room sits in its square.

FORM: Adinkra cloth stamping, candidate 7 of 7 on the ordered list (key rack, MoMo slip, cedi notes, painted signage, kente, church programme, Adinkra). Raises: from the ticket wallet, nothing disappears, it cancels (VOID stamp); from the type specimen, hierarchy by scale contrast (room numbers and amounts set large); from the design annual, hairline-exact grid. seed:4871511381dec2a8

SIGNATURE: the state stamp. When a room's state changes the new stamp presses in (scale and ink settle, about 300ms, ease-out); reduced motion swaps instantly.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
