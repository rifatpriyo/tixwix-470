# Payments, receipts, payouts and SOSB

How buying and paying out look since 29 December 2026, for the people who work on TixWix. The database part is `supabase/migrations/20270103090000_payments_and_payouts.sql`. It only adds: the site from before it keeps working with it, and this site works without it as before and hides the new parts.

**TixWix runs in test mode.** No money is charged or transferred, and nothing here is connected to a payment company. The sentences that say so are in `src/lib/test-mode.ts` and nowhere else.

## Payment

1. "Continue to payment" starts an attempt for the price on the page. The hold, the promo code, the points and the refund policy are as before.
2. The buyer picks one of the test accounts below. There is no field for a number, so nobody can type a real one.
3. The browser sends only the id of the account to `POST /api/reservations/[id]/payment-attempts/[attemptId]/pay`. The server looks up what that account does, notes it on the attempt with `choose_payment_method`, and settles the attempt through the signed callback that was there before. A result in the request is ignored.

| Test account             | Id            | What happens       |
| ------------------------ | ------------- | ------------------ |
| Card ending 4242         | `card_4242`   | Approved           |
| Card ending 0002         | `card_0002`   | Declined           |
| Wallet ending 0001       | `wallet_0001` | Approved           |
| Wallet ending 0009       | `wallet_0009` | Not enough balance |
| Bank account ending 1111 | `bank_1111`   | Approved           |

The list is `src/lib/payment-methods.ts`. After a refusal nothing is charged, the tickets stay held, and the buyer can try another account. Payments from before have no account and are shown as "Test payment".

## Receipt

`/checkout/[id]/receipt`, for the buyer only: somebody who was given a ticket gets 404, like everybody else. It has the number, the time in Dhaka, the tickets with their prices, the code or the points, the total, the way of payment, and refunds that came later. "Print or save as PDF" is the browser's own print, black on white.

## Refunds

The buyer confirms a cancellation, and the server asks for the refund and settles it at once through the signed refund callback, with the refund's id as the reference. If settling fails, the page shows "Check refund status", which settles it once: the same reference cannot count twice. Failed and uncertain refunds still come in through the callback, and an administrator decides about them under "Refunds and notifications".

## Payouts

- A host needs a payout account: bank or wallet, the holder, the name of the bank or wallet, and the **last 4 digits only**. The page, the server and the database each refuse more. It is one row in `private.payout_accounts`, which only its host reads and changes, through functions.
- "Request payout" shows the amount, the fee and the account first. A request for another amount than the one shown is refused. The payout keeps a copy of the account.
- Each payout has a page, `/host/earnings/[id]`, with its steps and, unless it was rejected, a statement by event and session. The statement can be printed and downloaded as CSV. It names no buyer.
- An administrator confirms "Approve and pay" under `/admin/settlements`. The server makes the reference, such as `TWP-20261229-7K3Q9D`. Rejecting needs a note. Nobody decides on their own payout.

The balance, the 5% fee and the rules about decided payouts are as in [the older document](host-payouts.md).

## SOSB

A promo code without an event (`promo_campaigns.event_id` is null) works for the whole site. An event's own code with the same name comes first. The migration adds one: **SOSB, 70% off every event, until the end of 2027 in Dhaka**, without a minimum or a limit. One code per booking, small letters work too, and not together with points. Hosts do not see it in their list; their sales count what buyers paid.

To switch it off, run this in the SQL Editor:

```sql
update public.promo_campaigns set enabled = false, version = version + 1 where event_id is null and code = 'SOSB';
```

## An administrator who signs in with a name

The login page also takes a name of letters, digits, dots, hyphens and underscores. The server adds `@example.com` to it (`loginEmail` in `src/lib/validation.ts`). It is an ordinary account: the name gives no right to anything.

1. In the Supabase dashboard, open Authentication, Users, "Add user". Enter the name with `@example.com` after it and a long password, and tick "Auto Confirm User".
2. Copy the id of the account and run [`supabase/bootstrap-admin.sql`](../supabase/bootstrap-admin.sql) with it.

No email reaches such an address, so it cannot reset its password on the site. Set a new one in the dashboard. Use a password that has nothing to do with the name: anybody can try to sign in.

## What was tested

On 29 December 2026:

| What                                                                                                                                | How                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Codes for the whole site, the choice of an account, payout accounts, statements and access                                          | `tests/database/payments-and-payouts.test.ts`, on an embedded PostgreSQL |
| A name instead of an address, a result from the browser, more than 4 digits, the words on the site                                  | `tests/unit`                                                             |
| A buyer with SOSB who is declined, pays another way, opens the receipt and gets a refund; an administrator who signs in with a name | `tests/flow/payment.spec.ts`, in the real app on the embedded database   |
| A payout from the account to the statement, and that others get nothing                                                             | `tests/flow/payouts.spec.ts`                                             |
| Every state of the screens by keyboard, at two sizes, and accessibility in both themes                                              | `npm run test:lab`, and the scans in `tests/flow` and `tests/e2e`        |
| The site from before on a database with this migration                                                                              | The older flow tests, once by hand                                       |
| This site on a database up to `20270102090000`                                                                                      | Paying, a refund and a payout, once by hand                              |

On the hosted project the migration is applied. There, only signing in with a name and opening Settlements were tried.

**Not tested:** buying, refunding or paying out on hosted Supabase. The changed tests in `tests/e2e-live` were not run, because they need a project of their own. No screen reader and no printer were used; the print view was checked as a PDF.
