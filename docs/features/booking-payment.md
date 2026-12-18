# Booking payment

After dual acceptance, the customer pays (or completes a €0 path); later an admin releases the cook payout.

## Behavior

1. When customer and cook both accept an offer, the customer is guided to a **dedicated checkout** page for that offer (invoice address,
   invoice email, card / setup flow). Gift cards and promo codes fold into the customer total when applied.
2. **€0** totals (fully covered by credit) skip card collection and still confirm the booking.
3. After successful payment (or €0 accept), the customer receives a confirmation email with an evening calendar file. Accept also emails the
   chosen cook (same file) and notifies sibling cooks who were not chosen (no file). The chosen cook can read the checkout **invoice
   address** on the offer Request tab (for their own invoicing).
4. For pull/charge-later paths, the customer receives an announcement email before the card is charged. If the customer only completes
   SetupIntent checkout **after** `plannedPaymentPullDateTime`, checkout / offer copy warns that the card is charged right after saving
   details (the pull job is enqueued with a past `startAfter` and runs ASAP). Admin Costs shows the same overdue note next to the planned
   pull timestamp.
5. When invoice previews are turned on for that person, a paid offer also produces courtesy PDFs that match the future tax invoices: guest
   peopleeat fee proforma and catering amount preview; cook peopleeat fee proforma and guest-invoice worksheet. Neither is a tax invoice.
   See [booking-payment-receipts.md](./booking-payment-receipts.md).
6. After the event, **cook bank payout** is admin-gated: due payouts surface on the admin overview; an admin releases a Connect payout,
   checks whether a Stripe payout already took place, or marks out-of-system. Cooks do not self-trigger payout. On completed offers, the
   cook Offer tab shows an info banner with the invoice amount (menu + travel before the platform fee) and notes that the fee was deducted
   at payout.

Stripe Connect setup for cooks: [cook-profile.md](./cook-profile.md). Fee structure (default 18% cook / 4% customer; admins may override
percents per offer, sticky on that offer): [architecture/stripe-payment.md](../architecture/stripe-payment.md) and
[architecture/booking.md](../architecture/booking.md). Admin payout UI: [admin-booking-requests.md](./admin-booking-requests.md).

## Decisions

### Alternatives considered

| Approach                                           | Notes                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------ |
| Dedicated checkout route per offer                 | **Chosen** — full-page Stripe Elements; clear invoice + pay moment             |
| Inline pay dialog on the offer page                | Rejected — too cramped for invoice + Payment Element                           |
| Auto cook payout when due                          | Deferred — admin gate preferred until Connect readiness + ops trust are proven |
| Skip payment columns until charge ships            | Rejected — fee/payment shape is core to the marketplace                        |
| Platform as merchant of record + Connect transfers | **Chosen** — see stripe-payment ADR                                            |

### Chosen

Checkout after dual accept (SetupIntent / PaymentIntent / €0), shared finalize with Stripe webhooks (PI success/processing/fail/cancel and
SI success/fail/cancel), pull-payment announcement emails, and admin-gated cook payout after `plannedPayoutDateTime`. Gift cards use the
same webhook endpoint but their own finalize (`giftCardPayFinalize`), not the booking payment helper. See
[gift-card-purchase.md](./gift-card-purchase.md).

## Next steps

1. **Medium — Automatic cook payout job** — Release when due and Connect is ready (today admin-gated only).
2. ~~**Participant / venue amendment deltas**~~ — Shipped behind `BOOKING_REQUEST_OFFER_AMENDMENT` (gift restore + location) with separate
   `BOOKING_REQUEST_OFFER_PREPARATIONS_COMPLETE` for the prep lock; see
   [booking-offer-participant-amendment.md](./booking-offer-participant-amendment.md).

## Implementation

### Flow

- Customer accept prepares SetupIntent / PaymentIntent / €0 transfer; gift-card / promo fold into `totalCentsCustomer`
- Checkout: `/profile/booking-requests/$id/offers/$offerId/checkout` (`StripePaymentPanel`); `bookingRequestOfferPaymentStatusUpdate`;
  `useUserUpdatesSeed`. Layout is a 1/3 summary column (cook, configured-menu collage from meal images, optional extras picker when
  `BOOKING_REQUEST_OFFER_ADDONS` is on, cost) + 2/3 payment/invoice column (`max-w-6xl`). Event address reuse is a short “Übernehmen” /
  “Apply” control with a left-side label, not a long button. Company name and invoice email sit side by side under the Stripe Address
  Element; email is prefilled from the account and required when a company is entered (`invoiceAddressAssert`). The same editor rules apply
  on `InvoiceAddressEditor` (guest billing dialog, cook finances). Extras on checkout use the same meal-style cards as the offer tab;
  toggling them while `paymentStatus` is still `EMPTY` reprices the offer and may refresh the Stripe client secret.
- Checkout + Stripe webhook (`POST /api/webhooks/stripe` → `stripeWebhookApply`) share `bookingRequestOfferPaymentFinalize` for PI/SI
  success; fail/cancel mark `paymentStatus: FAILED`. Dual channel is intentional: the status transition is an atomic claim (conditional
  `paymentStatus` update). Only the winner sends Slack ("Zahlung bestätigt"), confirmation email, session event, offer-timeline milestones,
  and pull / testimonial / event-tomorrow jobs. A second matching call is silent; mismatched amount / intent ids → `log.warn` + Slack
  "Zahlung Hinweis: Abweichung". The webhook has no billing address; if it wins the claim, the losing checkout mutation still writes
  `BookingRequests.invoiceAddress`. Event catalog + Dashboard setup:
  [stripe-payment.md](../architecture/stripe-payment.md#webhooks--dashboard-setup)
- **Checkout sad path:** `FAILED` is recoverable, not “event pending”. Derived offer/request status stays `USER_NEEDS_DEPOSIT_PAYMENT` /
  `DEPOSIT_PAYMENT_PENDING` so the customer still has a checkout CTA and overview to-do. GraphQL still exposes the Stripe client secret. 3-D
  Secure / card failures reuse the same SetupIntent or PaymentIntent (`requires_payment_method`). Canceled intents are replaced with a fresh
  SI/PI while `paymentStatus` stays `FAILED`. Slack ops copy maps Stripe event types (never dump `setup_intent.setup_failed` as if it were
  an i18n key). A late `setup_failed` after `SETUP` is ignored so an out-of-order webhook cannot un-save a card.
- Offer chat milestones (visible to customer, cook, and admin): `SYSTEM_PAYMENT_SETUP` (SI saved), `SYSTEM_PAYMENT_SUCCEEDED` (checkout / €0
  accept / pull / amendment; pull uses `source: PULL` for card-charge detail copy), `SYSTEM_PAYMENT_FAILED` (webhook or pull),
  `ADMIN_PAYOUT_RELEASED` (release or already-took-place → `TRANSFERRED`), `ADMIN_PAYED_OUT_OF_SYSTEM` (mark OOS, admin dual-accept, or
  dual-accepted admin create). Manual schedule tweaks stay admin-only via `ADMIN_PAYMENT_SCHEDULE_UPDATED`.
- Jobs: `booking-request-offer-pull-payment`, `booking-request-offer-pull-payment-announcement` (emails
  `BookingRequestOfferPullPaymentAnnouncementForCustomerEmail`)
- Admin: `bookingRequestOfferPayoutRelease` / `bookingRequestOfferPayoutAlreadyTookPlaceCheck` / `bookingRequestOfferPayoutMarkOutOfSystem`
  (due queue on `/admin`)
- Lifecycle emails: accept (+ not-chosen) / payment confirm / pull announcement — `src/server/utils/bookingRequestLifecycleEmails.ts`.
  Evening file: `bookingEventCalendarAttachment` (`BOOKING_EVENT_CALENDAR` for date-moved and restored-accept follow-ups). Copy shared with
  the page via `src/shared/calendarEventContent.ts`.

### Key files

- Checkout page: `ProfileCustomerBookingRequestOfferCheckoutPage.tsx`
- Pricing: `src/shared/bookingRequestOfferPrice.ts`, `bookingRequestOfferPriceGuidance.ts`
- Offer columns: `paymentStatus` / `paymentData` / pull & payout timestamps on `BookingRequestOffers`
- Related: [booking-offers.md](./booking-offers.md), [gift-card-purchase.md](./gift-card-purchase.md),
  [admin-promo-codes.md](./admin-promo-codes.md)
