# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Responsive web app. Staff use it on a front-desk PC or laptop, a shared front-desk tablet (touch), and their own Android phones, often older or budget models. A public booking website and transactional emails share the brand.

## Users

- **Reception**: checks guests in and out, takes walk-ins, takes payments (MoMo and card through Paystack; the inn is cashless), often with a guest waiting at the desk. Works on the front-desk PC or tablet.
- **Housekeeping**: cleans rooms, ticks checklists, reports faults with a photo. Works on their own Android phone while moving between rooms.
- **Maintenance**: fixes faults and closes jobs with a photo, on a phone.
- **Manager**: runs the day, approves discounts and refunds, assigns work, reviews the night audit.
- **Finance**: reconciles provider payouts and bank deposits, issues invoices and credit notes.
- **Owner**: oversight, mostly from a phone and often off site; approves large refunds and write-offs, manages staff accounts.
- **Guests**: book and pay online, pre-register, see their bill (website and guest portal).

Many staff are not highly literate or confident with technology. The team is small, so one person often holds several roles.

## Product Purpose

The operating system for Megalos Charis Inn: bookings, front desk, housekeeping, maintenance, payments and finance in one place. Success from day one means two things together: **no money goes missing** (every cedi taken is recorded, matched and visible to the owner) and **the front desk runs fast** (walk-ins and check-outs take seconds, even with a queue).

## Positioning

A system built for a small Ghanaian short-stay inn run by a small team: simple enough for staff with little training, strict enough that no single person can take money or give away a room unnoticed.

## Operating Context

- Under 15 rooms and apartments: every unit can be shown at once.
- Walk-ins and short stays are a core business, not an exception.
- Booking types to support: overnight guest-room stays at a nightly rate, short guest-room stays at an hourly rate, and conference-room hire at its own hourly rate. A flat day-use package is optional and has no agreed hours or rate.
- For short stays and conference hire, charge a one-hour minimum and round longer durations up to the next 30-minute block. For example, 45 minutes bills as one hour and 75 minutes bills as 1.5 hours. Future hourly reservations require full payment to hold the slot. Walk-ins pay on arrival.
- Managers and owners set rates. Reception selects the room and times, sees the total and amount due before confirming, and the booking keeps its quoted rate when prices change. Hourly availability must check for overlapping reservations against the same room, including overnight stays.
- Guest-room bookings require the guest's full name, phone number, ID type and number, nationality, and home address. Reception verifies the ID at arrival. Conference hire records the organizer's name, phone number and expected headcount, with company optional. Email is optional for both and can be collected when the guest wants a PDF receipt by email.
- Payments: **cashless**. Mobile money (MTN, Telecel, AirtelTigo) and cards through Paystack (account being set up); a guest who only has cash pays by MoMo. Bank transfer for companies, recorded by Finance against the bank statement and confirmed by a second person. No cash drawer, no cash handling.
- Currency GHS. Ghana tax setup (VAT and levies) still to be confirmed with the accountant.
- Night audit closes each business day.
- Connectivity on staff phones can be unreliable.

## Capabilities and Constraints

- Stack: TanStack Start + React + Tailwind v4 + shadcn on Supabase (auth, Postgres with row-level security, Edge Functions), deployed on Vercel.
- Built: real sign-in, roles (several per person), two-step sign-in for owner/manager/finance, staff invites and removal, permanent audit log, check-in/checkout and payment confirmation as atomic server functions, checkout with a recorded reason for any balance owed, maintenance issues.
- Rules enforced on the server, not just hidden in the UI: no deletes, money changes only through server functions, read-back before money moves.
- English only at launch.
- Overnight deposits (owner, 2026-11-18): advance overnight bookings pay the first night as a deposit through a Paystack link; the booking is held for 24 hours waiting for it, then released. Walk-ins pay on arrival, no deposit. Cancelled 48 hours or more before arrival: deposit refunded; later, or a no-show: deposit kept. Refunds need a second person's approval.
- Night audit runs by itself at 03:00 (database scheduler); a manager can still run it early. After 15 minutes with no activity the screen locks and the person's own 4–6 digit PIN opens it (checked on the server; 5 wrong tries sign them out); the full sign-in (password, plus the phone code for owner/manager/finance) is needed once a day per device: again after 16 hours or after 03:00, whichever comes first (owner, 2026-11-19). A room blocked for repairs goes back on sale only when a manager or owner other than the person who fixed it approves.
- Undecided: legal business details for invoices (TIN, VAT registration), owner approval limits, channel managers (Booking.com/Airbnb later).

## Staff onboarding and workflow

- On first sign-in, guide each staff member through the tasks and screens they can access. Teach Owner and Manager workflows separately. For staff with several roles, combine the applicable steps and show shared steps once. Staff can skip, resume, or replay the tour from My Account. Use guided examples for payment, refunds, and other actions that would otherwise change live records.
- Provide an owner-managed Workflow screen for reviewing role defaults and granting or restricting specific capabilities per person. Show the person's effective access, where each permission comes from, and a history of changes. Enforce effective permissions on the server. Preserve the existing independent approvals for money and room reopening.
- Provide an in-app inbox and opt-in push notifications for every staff role. Route task assignments and personal mentions to the individual. Route unassigned work, new issues, booking events, and exceptions to the relevant team or approval queue. Check effective access before delivery and again when opening the linked record. Show minimal information on the lock screen and keep guest IDs, contact details, and payment details inside the app.

## Brand Commitments

- Name: **Megalos Charis Inn** (abbreviation MCI). Descriptor: "Apartment and rooms for short stay and walk-ins".
- Tagline: "Stay Relaxed. Feel at Home."
- Logo (binding, unchanged): maroon seal (#8B1E2D) with a cream two-building mark and "MCI", redrawn as vector in src/components/shared/Wordmark.tsx and public/favicon.svg.
- App look (owner, 2026-11-17): the familiar hotel dashboard in navy and gold, from the owner's reference image (navy sidebar with the logo, welcome banner, number cards, room-status ring, pastel quick actions). Archivo. Maroon appears only in the logo; the brand board's palette and fonts no longer bind the app.
- Contact numbers on the brand board: 0543471797 / 0506737743 / 0302462311.
- Domain: megaloscharisinn.com; email sent from mail.megaloscharisinn.com.

## Evidence on Hand

- Brand board image (logo, colours, fonts, signage, business card, social profile mock-up), supplied in conversation.
- Amenities named on the board: comfortable rooms, free Wi-Fi, secure parking, dining options, safe and secure.
- No guest reviews, photography of the real property, or room rates supplied yet; do not invent them.

## Product Principles

1. **One job per screen.** Every screen has one obvious next action, named in words a guest would use.
2. **Money is never ambiguous.** Amounts are read back before they move, and the person who takes money cannot approve their own refund or discount.
3. **Speed at the desk beats completeness.** The common case (walk-in, check-in, check-out, take payment) is the shortest path; rare cases live one step deeper.
4. **Phones are first-class.** Housekeeping and maintenance never need a computer.
5. **The owner can trust what they see remotely.** Every exception surfaces to the owner without them asking.

## Accessibility & Inclusion

Low literacy and low tech confidence are the norm: plain words, icons always paired with labels, large tap targets, no colour-only meaning, numbers formatted in GHS. Budget Android phones: small screens, modest performance, outdoor glare. WCAG 2.2 AA contrast as the floor.
