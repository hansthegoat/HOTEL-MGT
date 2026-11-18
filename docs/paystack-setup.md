# Switching on Paystack (MoMo and card)

This is for the owner. Nothing here moves money until you do the steps below. Never paste your Paystack key into
chat, email, a file in this project, or the app. It goes in one place only: Supabase's secret store.

## 1. Start with TEST keys

Paystack gives you two sets of keys: **test** (starts with `sk_test_`) and **live** (starts with `sk_live_`).

- Test mode takes no real money. Use it first to check the whole path (prompt on a phone, bill goes down, receipt).
- When that works, swap the secret for the live key (step 2 again, with the live key) and make one small real payment
  of GH₵ 1 to yourself.
- The webhook address (step 3) must be set in the test dashboard AND again in the live dashboard. They are separate.

## 2. Give Supabase the secret key (you run this yourself)

In a terminal, with the Supabase command line signed in:

```
supabase secrets set PAYSTACK_SECRET_KEY=sk_test_xxxxxxxx --project-ref splpjwumqtfwsvdlgauo
```

Replace `sk_test_xxxxxxxx` with your key. Or, without a terminal: Supabase dashboard, your project, **Edge Functions**,
**Secrets**, add a secret named `PAYSTACK_SECRET_KEY` with the key as its value.

Optional: `PAYSTACK_CALLBACK_URL`, a web page the guest lands on after paying a card link. If you do not set it, Paystack
shows its own "payment successful" page, which is fine.

## 3. Tell Paystack where to send results (the webhook)

Paystack dashboard, **Settings**, **API Keys & Webhooks**, put this in **Test Webhook URL** (and later **Live Webhook URL**):

```
https://splpjwumqtfwsvdlgauo.supabase.co/functions/v1/paystack-webhook
```

Save. This is how Paystack tells the app a guest has really paid. The app checks every message is truly from Paystack
(signed with your key) and asks Paystack again before it believes it.

## 4. What gets deployed, and by whom

The main Claude session deploys these, only after you say go:

1. **Database script** `docs/database/phase3_paystack.sql`, after the earlier scripts (lockdown part A, night audit,
   bank transfer, rooms, deposits). It adds the Paystack columns and three database functions.
2. **Edge Function `paystack-init`** (staff start a payment; uses your secret key).
3. **Edge Function `paystack-webhook`** (Paystack calls it; no staff sign-in, protected by the signature).
4. The app change (MoMo number and network, waiting screen, QR code and payment link).

The first two functions are deployed with the sign-in check switched off at the gateway, because each does its own check
(the webhook checks Paystack's signature; `paystack-init` checks the staff member's session and role in the database).

Until steps 1 to 3 are done and the secret is set, the app says **"Paystack is not switched on yet"** and nothing is
charged or recorded as paid.

## 5. How it works for staff

- **MoMo:** reception enters the guest's number and picks MTN, Telecel or AirtelTigo, checks the read-back, and the guest
  gets an approval prompt on their phone. The app says "Waiting for the guest to approve on their phone" and updates by
  itself. If the network asks for a code, the app has a box for it.
- **Card, and deposit links:** the app shows a QR code, a link to copy and a message to paste into SMS or WhatsApp.
  The app does not send SMS itself.
- The bill only goes down after Paystack confirms the payment. No person can mark a MoMo or card payment as paid.
- If a guest has no email on file, a made-up address at `megaloscharisinn.com` is given to Paystack (it requires one).
  Nothing is ever sent to it.
- Amounts are in cedis (GHS). A mismatch in amount or currency is refused and left in the audit log.

## 6. If something does not work

- "Paystack is not switched on yet": the secret is not set, a function is not deployed, or the database script is not
  applied.
- The guest approved but the bill did not change: check that the webhook URL is saved in the right dashboard (test or
  live) and look at the function logs for `paystack-webhook` in Supabase.
