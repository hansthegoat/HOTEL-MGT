# Switching on receipts and guest emails

This is for the owner. Guests get emails only (never WhatsApp): a PDF receipt when a payment arrives, a refund receipt when
a refund is done, a booking confirmation, the deposit payment link for advance bookings, and a reminder the day before
they arrive. Email can never stop or undo a payment: if an email fails, the payment is still recorded, the failure is
written down, and it is tried again.

Never paste a key into chat, email, a file in this project, or the app. Keys go only into Supabase's secret store.

## 1. Resend (the email service)

1. In Resend, the sending domain must be verified. PRODUCT.md says email is sent from **mail.megaloscharisinn.com**.
   Check that this domain shows "Verified" under **Domains**.
2. Create an API key with **Sending access** only. Copy it once.

## 2. Secrets for the Edge Function (names only)

Supabase dashboard, your project, **Edge Functions**, **Secrets** (or `supabase secrets set NAME=value --project-ref splpjwumqtfwsvdlgauo`):

| Name | What it is |
| --- | --- |
| `RESEND_API_KEY` | The Resend key from step 1. |
| `RECEIPT_FROM` | Optional. Who the email is from. If not set: `Megalos Charis Inn <receipts@mail.megaloscharisinn.com>`. The address must be on the verified domain. |
| `RECEIPT_REPLY_TO` | Optional. Where a guest's reply goes (for example the front desk's mailbox). |
| `MAIL_HOOK_SECRET` | A long random password you make up (40+ letters and numbers). The database uses it to wake the mail function. |
| `PAYSTACK_SECRET_KEY` | Already set for Paystack. Used here only to read how the guest paid ("MTN MoMo ending 3873"). |

## 3. The same hook secret in the database Vault

The database needs the same `MAIL_HOOK_SECRET` value, stored in the Vault. Supabase dashboard, **SQL Editor**, run this
once with your value in place of the dots (do not save it as a snippet):

```
select vault.create_secret('...............', 'guest_mail_hook_secret');
```

To change it later: `select vault.update_secret((select id from vault.secrets where name = 'guest_mail_hook_secret'), 'new value');`
and update `MAIL_HOOK_SECRET` to match.

Without this secret nothing breaks: emails wait in the queue, and staff can still press "Email to guest".

## 4. What gets applied and deployed (by the main Claude session, after you say go)

In this order:

1. Database script `docs/database/phase4_guest_mail.sql` (after all phase 3 scripts). First its dry run,
   `docs/database/phase4_guest_mail.dryrun.sql`, which is rolled back and prints PASS / FAIL for each check.
   It creates the private `receipts` storage bucket, the `receipt_documents` and `guest_messages` tables, and the
   triggers that queue emails.
2. Edge Function `send-receipt`, deployed with `--no-verify-jwt` (it checks the shared secret or the staff member's
   session itself, like `paystack-init`).
3. Edge Function `paystack-init` again (it now also emails the deposit link).
4. Steps 2 and 3 of this page (secrets and the Vault secret).
5. Schedules `docs/database/phase4_guest_mail_schedules.sql`: the reminder every day at 10:00 (Accra time) for guests
   arriving the next day, and a retry every 10 minutes for emails that failed.
6. The app change (receipt buttons).

## 5. How it works for staff

- **Payment detail page, the booking's Money section, and the "Paid" screen after a MoMo or card payment:** a
  **Receipt** box with **Download** and **Email to guest** (or **Send again**), and a line saying where it stands, for
  example "Emailed to a…@gmail.com at 14:32".
- **No email on file:** the line says "No email on file — add one to send". Reception (and managers, the owner) can
  press **Add email and send**: the email is saved on the guest's details (recorded in the audit log) and the receipt
  goes at once. Finance sees the message and asks reception.
- **Download** gives a link that works for 5 minutes. The PDF is stored privately; nobody outside the staff can open it.
- **Bank transfers:** the receipt is made and emailed when the second person confirms the money is in the bank.
- **Refunds:** when a refund is done, the refund dialog shows a **Refund receipt** box the same way.
- **Deposit links:** when reception makes a deposit link, the guest is also emailed the link (if they have an email);
  the screen shows whether it went.
- Who can use it: owner, manager, reception and finance. Refund receipts: owner, manager, finance (and the receptionist
  who asked for that refund).

## 6. How to test (with Paystack TEST keys)

1. Make a test guest with **your own** email address and an advance booking for tomorrow or later.
   - You should get a **booking confirmation** saying the room is held.
2. On the booking, press the deposit link button. You should get the **deposit email** with a "Pay" button.
3. Pay it with Paystack's test card or test MoMo number. Within a minute you should get the **receipt email** with
   the PDF attached. Open the PDF: logo, receipt number, Accra time, room, stay, "Paid with", Paystack reference,
   totals, the tagline. No VAT, no TIN.
4. In the app, open the payment: the Receipt box says "Emailed to …". Press **Download**: the same PDF.
5. Remove the email from a test guest, take another test payment: the box says "No email on file — add one to send".
   Add your email there and press **Save and send**.
6. Approve and send a test refund. When Paystack says it is done you should get the **refund receipt**.
7. For the reminder, either wait for 10:00 the day before arrival, or ask the main session to run
   `select public.queue_prearrival_reminders();` once.

## 7. If something does not work

- The box says "Receipts and guest emails are not switched on yet": the database script or the `send-receipt` function
  is missing.
- "Could not send … Email is not switched on yet": `RESEND_API_KEY` is not set.
- "Could not send … Email service said: …": Resend refused it. The words after "said" are Resend's reason (often the
  domain is not verified, or `RECEIPT_FROM` is not on the verified domain).
- Emails only go when someone presses a button, never by themselves: the Vault secret `guest_mail_hook_secret` is
  missing or differs from `MAIL_HOOK_SECRET`. Look at the `send-receipt` function logs.
- "MTN MoMo" shows without the last four digits: Paystack did not give them back. The receipt is still correct.
  (The field names Paystack uses for MoMo details were written from memory; check them on the first real test.)
