# Booking

Index only — marketplace booking journey and where each slice lives. This is **not** a third product doc for the whole domain.

peopleeat’s private-chef marketplace loop: customer request → cook pool / offer → negotiate → dual accept → payment → event → admin-gated
cook payout. **Go-live path is live** (form, pool, offers, chat, payment, calls, admin ops).

| Concern                                                              | Doc                                                                                |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Create request (form, publication, customer list/detail/edit/cancel) | [booking-request-create.md](./booking-request-create.md)                           |
| Chef-page exclusive request (named cook, expand to radius)           | [booking-request-cook-direct.md](./booking-request-cook-direct.md)                 |
| Alternative 2-step plan funnel (partner deep-link + non-partner)     | [booking-request-plan.md](./booking-request-plan.md)                               |
| Alternative 3-step plan B funnel (photo split + sticky price banner) | [booking-request-plan-b.md](./booking-request-plan-b.md)                           |
| Offers (cook pool, offer create, dual accept, negotiation surfaces)  | [booking-offers.md](./booking-offers.md)                                           |
| Offer extras (templates, cook library, guest picker)                 | [booking-offer-addons.md](./booking-offer-addons.md)                               |
| AI menu evaluation (pool open ranking + inventory recommendation)    | [ai-menu-evaluation.md](./ai-menu-evaluation.md)                                   |
| AI adjusted request message (cook-facing rewrite after create)       | [ai-booking-request-message.md](./ai-booking-request-message.md)                   |
| Offer chat (timeline, concierge presence, phone block, chat emails)  | [booking-offer-chat.md](./booking-offer-chat.md)                                   |
| Admin offer-chat review pipeline                                     | [admin-offer-chat-review.md](./admin-offer-chat-review.md)                         |
| Payment (checkout, pull charge, confirmation, cook payout)           | [booking-payment.md](./booking-payment.md)                                         |
| Payment receipts (guest receipt + cook statement, not invoices)      | [booking-payment-receipts.md](./booking-payment-receipts.md)                       |
| Post-accept participant amendment (cook-gated + prep lock)           | [booking-offer-participant-amendment.md](./booking-offer-participant-amendment.md) |
| Discovery calls + slots                                              | [booking-request-offer-calls.md](./booking-request-offer-calls.md)                 |
| Call recordings / transcripts                                        | [call-recordings.md](./call-recordings.md)                                         |
| Admin booking ops                                                    | [admin-booking-requests.md](./admin-booking-requests.md)                           |
| Cook arrival identity check (QR at the door) — idea                  | [cook-arrival-identity-verification.md](./cook-arrival-identity-verification.md)   |
| Readonly booking-request share link (family / friends) — idea        | [booking-request-share.md](./booking-request-share.md)                             |
| Structural decisions (schema, GraphQL, fees)                         | [architecture/booking.md](../architecture/booking.md)                              |

## Journey (overview)

1. **Customer** creates a booking request (occasion, party, venue, datetime, preferences, message; optional redeem code). Anonymous users
   complete email OTP + profile before submit.
2. Ordinary groups are published to cooks in travel radius; large groups (≥12) wait for admin review before cooks are notified.
3. **Cook** opens the request from the pool, may decline, or creates an **offer** (price; optional menus).
4. Customer and cook negotiate on the offer (chat, menus, price, call slots). At most one dual-accepted offer per request.
5. Dual acceptance → checkout (or €0 path) → event → admin-gated cook bank payout.
6. Either party can schedule / join discovery calls on the offer; admin has a calls hub.
