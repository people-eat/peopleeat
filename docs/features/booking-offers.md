# Booking offers

Cooks browse open requests, submit offers, and negotiate until customer and cook both accept. `Users.status` must be `ACTIVE` for cook offer
create / negotiate and for customer booking / accept / pay paths; a ban auto-declines the cook’s open offers — see
[admin-users.md](./admin-users.md) and [account.md](./account.md).

## Behavior

1. **Cook** sees published requests in `/profile/booking-request-pool` (open / declined tabs; list cards show event date only, exact time is
   on the request detail). The pool opens with an info `StatusAlert` (travel-radius intro) and an **Adjust travel radius** CTA to
   `/profile/travel`. Chef-page leads (`requestedByCustomer`) pin above radius traffic with a **Requested you** badge (after expand: also
   open to others). Direct requests notify via `BOOKING_REQUEST_COOK_DIRECT_NOTIFY` (email + in-app; not the nearby WhatsApp template) and
   raise cook attention `DIRECT_BOOKING_REQUEST`. Open pool cards show an approximate cook payout row (**Verdiene ca.** / **Make about**)
   from `estimatedCookPayoutCents`. Pool detail shows venue as post code, city, and country only (not the street), plus kitchen details then
   indoor/outdoor as soon as they exist (not dual-accept gated), with a quiet hint that the exact address is shared after mutual accept and
   is already used for travel expense calculations. The pinned footer repeats the same approximate payout (soft suggested price × paid
   participants, travel, cook platform fee — same breakdown as offer create). Footer stacks payout above equal-width decline / make-offer on
   narrow panes; from `@md` payout sits left of the button pair. Opening a request marks it viewed (which stamps Google Routes travel
   distance onto `BookingRequestCooks` so estimated travel expenses match offer create) only when `Users.status` is `ACTIVE`; banned /
   anonymized cooks may still read pool detail (shell restriction banner) but the page skips the open stamp and hides decline / make-offer
   so cook writes do not error. Active cooks may decline with a reason, or start **Make offer** when Stripe Connect and travel origin are
   ready. When the guest asked for a published menu, pool cards and detail name it and offer create preselects that library menu when it
   still exists and is complete (banner; cook can add or swap; gone/incomplete menus stay as snapshot copy so the cook can pick a
   replacement). After decline, if more open requests remain they return to the open pool (Tinder-style review); if that was the last open
   request, decline lands on the declined tab, never an empty open pool. After offer create, a non-dismissible success alert confirms the
   guest was notified and offers **Go to offer**; when more open pool items remain it also offers **Review more requests** (opens the open
   pool). Stale notify-email deep links use `Cook.bookingRequestLookup`: pool-eligible cooks (auto-approved + in radius, or admin-approved +
   `notifiedAt`) get a differentiated unavailable state (canceled / taken / expired / already offered) with **no** request PII; every other
   denial is identical not-found (no existence oracle). Admin analytics tracks this path as a cook × request funnel (notified → opened →
   declined or offer create → menus → price → message → created); see [admin-analytics.md](./admin-analytics.md).
2. Offer create (`/profile/booking-request-pool/$id/create`): no request summary (pool detail already covered that). Three steps with a thin
   progress bar (same visual as the public booking-request form) and concise step headers (**Suggest menus** / **Choose your price** /
   **Personal note**): (1) pick menus (or **New menu** / **Edit**; Empty still opens `/profile/menus/$menuId/edit` with safe `returnTo`;
   from text/file reviews then **Create and select** (toast, stay, scroll into view) when `AI_MENU_CREATE` is on, see
   [ai-menu-create.md](./ai-menu-create.md)), then **Continue**; (2) set **price per person** (info banner that the cook owns the price;
   soft over-range guidance is `warning`; payout / customer-total preview; price step capped at `max-w-lg`, same as cook edit-price), then
   **Continue**; (3) optionally add a **personal note** to the guest (phone numbers blocked, same policy as offer chat) with a static
   customer offer-card preview below the note (cook photo, city, tags, menu hint, total), then **Make offer**. The note textarea is
   prefilled from `CookBookingRequest.suggestedOfferMessage` when the URL has no `message` yet; that field is the cook's saved
   `defaultOfferMessage` when set (including empty), otherwise the static DE/EN greeting (`bookingRequestSuggestedOfferMessage`, customer's
   `Users.locale`). The cook can edit or clear it. The create UI emits funnel `step_entered` / `step_completed` interactions for admin
   analytics. Footer **Back** moves to the previous step. Draft state is URL-backed (`?menus=&price=&message=&step=`) so return from menu
   edit restores selection, price, message, extras, and step (`step=price` / `step=message` only when on those steps; omitted defaults to
   menus; `addons=` holds library extra ids when offer extras are on, see [booking-offer-addons.md](./booking-offer-addons.md); later steps
   without a complete menu selection snap back to menus). A newly minted menu id (or an incomplete menu opened via **Fertigstellen**) is
   included in `menus` and stays selected when complete. Incomplete inventory menus (any course missing a title or meal options) stay
   visible with an **Incomplete** badge and a **Fertigstellen** / **Finish** CTA (cannot be selected until complete); expanding that section
   shows a warning explaining why they cannot be picked. The create UI requires at least one complete menu: **Continue** on step 1 stays
   disabled until then; if submit somehow lacks menus, a `StatusAlert` (`error`) appears above the menu picker on step 1. The server still
   accepts an empty `suggestedMenuIds` list. The optional message is seeded as `COOK_MESSAGE_SIMPLE` after `COOK_CREATED` in the offer chat.
   The customer is emailed that a new offer exists. 3. **Customer** compares offers as cards on the request detail page (cook photo, city,
   cuisine / philosophy tags, menu hint, price, lifecycle pill, and a CTA into the offer). While the request is `OFFERS_WAITING_FOR_REVIEW`,
   an info banner above the cards asks them to review, compare menus, chat, or call before deciding (hidden once an offer is dual-accepted
   or the request leaves that status). They then open `/profile/booking-requests/$id/offers/$offerId` (tabs: offer / chat / call /
   testimonial; default Offer, clean URL; Chat uses `?tab=chat`). Offer tab shows menus, optional extras when that toggle is on (see
   [booking-offer-addons.md](./booking-offer-addons.md)), cook block, cost, and discount redeem / remove via `BookingRequestDiscountEditor`
   below the cost card while unpaid and not yet dual-accepted (no empty-state copy; input hidden once a code is applied — remove first to
   enter another; UI follows server/`userUpdates` state only, no optimistic discount patch). When several menus are suggested, the customer
   picks via selectable menu cards (meal-image collage, clamped title / description, course count); courses for the selected menu stay
   below. Long menu descriptions and the cook bio use expandable text (collapsed to a few lines with a fade; click to expand). Applied promo
   / gift fold into `costBreakdown` (negative line items + total via `CostBreakdownPanel`; no per-person or before-discount rows; muted
   footer notes that travel is included). On wider panes the menu sits left and cook / pricing sit right. While the customer still needs to
   accept, a pinned footer on the Offer tab holds **Accept**; decline stays in the header overflow menu and opens a reason dialog (free-text
   plus suggested chips for price / menus / special requests).
3. **Cook** manages offers at `/profile/booking-request-offers` with Active / Completed (**Stattgefunden**) / Archive tabs
   (`?view=completed` / `?view=archived`; default Active omits `view`). The inbox opens with an info `StatusAlert` (**Create a new offer**)
   and a **Create offer** CTA to `/profile/booking-request-pool`. Inbox cards show event date only; while negotiating, amount row is
   **Auftragswert** / **Order value** from `totalWithoutDiscountsCentsCustomer`; after mutual accept, **Auszahlungsbetrag** / **Payout
   amount** from `payoutCentsCook`. A corner `NotificationBadge` is unread chat, or a pending guest-invoice request when unread is 0 (opens
   the Offer tab). Detail stays at `/profile/booking-request-offers/$offerId` (tabs: offer / chat / request / call; default Offer)
   regardless of list tab. The **Request** tab reuses the pool-detail summary card (occasion, participants / restrictions, date with
   relative day, preferences, venue, kitchen details then indoor/outdoor, estimated travel distance / expenses, and invoice address after
   checkout) without the guest’s initial message; venue is post code, city, and country while negotiating and the exact address after mutual
   accept; invoice address appears once the offer is dual-accepted and the customer has paid (same reveal gate as the street). On the Offer
   tab while negotiating, end-aligned **Suggest another menu** / **Adjust price** buttons sit under the menu grid and the readonly cost
   overview (`BookingRequestOfferCostOverviewPanel`, same expandable cook payout / host price cards as edit-price) and link to `/edit-menus`
   and `/edit-price` (view-first; Discard / Save on each edit page; edit-menus uses the same incomplete-menu picker rule and **New menu** /
   **Edit** as offer create, with `?menus=` for the selection draft). Suggested menus use a 1–2 column `CookMenuCard` grid that opens
   `/profile/menus/$menuId` (view-first detail with edit). Auto-adjusted prices show an info banner above the cost overview (copy
   distinguishes guest-count vs travel vs both via `priceAutoAdjustReason`). After the event (`COMPLETED`), an info banner under the cost
   overview tells the cook which amount to invoice (menu + extras + travel, before the peopleeat fee) and that the fee was deducted at
   payout. When invoice previews are on for that cook, the banner also points at the emailed worksheet on Finances. When peopleeat has
   uploaded the cook invoice PDF, it is downloadable on the offer as **Download invoice** (and listed on `/profile/finances` events). If it
   is still missing, the cook can request it (Slack thread + admin-home queue) after they have saved an invoice address. The guest invoice
   address stays on the Request tab. They can also re-accept or withdraw.
4. Negotiation continues until both sides accept (at most one dual-accepted offer per request) or someone declines / the request is canceled
   / expires. Declining an offer (or a cook ban that auto-declines open offers) also declines PENDING discovery-call requests on that offer;
   request cancel / expiry cancel those PENDING slots. Customer request edits can clear cook acceptance and email cooks; paid-headcount
   changes auto-scale each open offer’s menu from that offer’s current per-person rate, and address changes may auto-adjust travel
   (`priceAutoAdjustReason`). Menu updates email the customer.
5. Dual acceptance moves into payment — see [booking-payment.md](./booking-payment.md). The chosen cook’s accept email includes an evening
   calendar file (`peopleeat-event.ics`): a 4-hour marker at the start, the venue, and a reminder the day before. The customer gets the same
   file on the booking-confirmation email (card saved, paid, or €0). Not-chosen cooks get no file. On the page, the time and **Zum Kalender
   hinzufügen** / **Add to calendar** sit together in one button, with a calendar-plus icon to the left of those two lines, only after that
   email would already have gone out: cook request summary once both have accepted and the booking is not canceled; cook Offer tab in the
   same state; customer offer page only after payment is confirmed. The customer request detail, list cards, the pool, pinned footers, and
   admin stay without the button. A new download does not update an entry already in a calendar. Later changes are sentences on existing
   mail: cancel asks people who already received a file to remove the evening; an admin date change that clears cook acceptance asks those
   people to remove the old evening (no new file); when the cook accepts again and the customer had already accepted, both get a fresh file
   if the customer already had one, otherwise only the cook does. Event clock times are **venue-local** (country → IANA; city label on
   mismatch). When the viewer’s profile offset differs from the venue at that instant, a muted second line shows their local time.
   Same-offset pairs (Berlin / Zurich / Paris in CET/CEST) stay a single unlabeled line. Date-only inbox and pool cards use the venue
   calendar day so the date cannot split across zones. Admin request detail adds cook and customer IANA lines when those offsets differ from
   the venue. Chat rules: [booking-offer-chat.md](./booking-offer-chat.md). Calls:
   [booking-request-offer-calls.md](./booking-request-offer-calls.md). Formatting: [i18n.md](../architecture/i18n.md).

Admins can create / edit offers, cancel cancelable requests, and hand a dual-accepted offer to another cook (close old + create/upgrade new;
never mutate `cookId` in place) — [admin-booking-requests.md](./admin-booking-requests.md). After a customer freezes a configured menu on an
offer, admins can patch that snapshot (title, description, courses/meals) without changing cook inventory menus. Guest configure stores
optional inventory `mealId` on each frozen meal; admin free-text edits may omit it.

## Decisions

### Alternatives considered

| Approach                                                            | Notes                                                                                                                |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Isolated offers — cooks never see peers’ prices or menus            | **Chosen** — avoids race-to-bottom and copycat menus; each cook competes on their own proposal                       |
| Show other cooks’ offer forms / prices to cooks                     | Rejected — harms cook trust and platform fee integrity                                                               |
| Menu required on cook offer create (UI)                             | **Chosen** — create page requires ≥1 complete menu; server still allows empty for ops/admin                          |
| Menu required on every offer (server)                               | Rejected — API still accepts empty `suggestedMenuIds`                                                                |
| Customer comparison board (side-by-side matrix)                     | Rejected for now — sequential offer cards on request detail; board can return later                                  |
| Cook-only offer create                                              | **Chosen** for the default path; admins may also create offers for ops                                               |
| Admin-only authored offers                                          | Rejected as the sole path — cooks must own pricing and menus                                                         |
| Open / Accepted API unions mirroring old dialogs                    | Rejected — derived status enum drives UI                                                                             |
| Separate `/archived` route + fat `CookBookingRequestOffers` wrapper | Rejected — pool-style tabs + flat `[CookBookingRequestOffer!]!` with `bucket` criterion                              |
| Homepage “Stattgefunden” section separate from inbox                | Rejected — Completed tab on the offer inbox is the single surface                                                    |
| Routes travel distance only at offer create                         | Rejected — cooks saw haversine estimates that jumped on create                                                       |
| Stamp Routes distance on `BookingRequestCooks` at first open        | **Chosen** — same distance for pool detail / create preview and the locked offer; list stays haversine until stamped |
| Resolve Routes for every cook on notify                             | Rejected — API cost for cooks who never open the request                                                             |

### Chosen

One offer per cook per request; dual-accept flags; suggested menus required on the cook create UI (server still allows empty); customer sees
offer cards then a dedicated offer page; cooks work from pool → create → offer inbox (Active / Completed / Archive tabs). Peer offer
contents stay private to each cook (plus customer / admin). Travel expenses preview after first open uses the same Routes distance the offer
locks.

## Next steps

1. **High — Customer menu-change request** — Let the customer ask for menu tweaks before accepting (status path partly exists; customer
   mutation + cook email still missing). See [Ideas](#customer-menu-change-request).
2. **Medium — AI suggested offer message** — Sit a one-shot LLM reply above the cook default / static greeting. See
   [Ideas](#ai-suggested-offer-message).
3. ~~**Low — AI menu evaluation**~~ — Shipped; see [ai-menu-evaluation.md](./ai-menu-evaluation.md).
4. ~~**Post-accept participant amendment**~~ — Shipped behind feature toggle; see
   [booking-offer-participant-amendment.md](./booking-offer-participant-amendment.md).

## Ideas

### Customer menu-change request

Customer likes an offer but wants menu tweaks before accepting:

1. Customer sends a menu-change request (message + flag on the offer); cook unread increments; timeline shows the request.
2. Cook responds by updating suggested menus (already clears the flag and emails the customer).

Planned cook email: greet cook; name the customer; ask to review comments and adjust so the customer can decide; CTA to the cook offer page.

### AI suggested offer message

Offer create already prefills from the cook's saved `defaultOfferMessage` when set, else a static DE/EN greeting in the customer's
`Users.locale`. A later AI use case can sit **above** that cook default: a one-shot LLM reply to the cook-facing booking-request message
(`adjustedMessage` ?? `originalMessage` — same text cooks already see as `CookBookingRequest.message`). Fall back to the cook default, then
to the static greeting when the cook has not configured one (`null`).

Product intent:

1. The prefilled note should sound like a warm, specific first chat message from this cook to this guest: acknowledge what they asked for,
   reference occasion / preferences / dietary cues when present, and invite questions, without inventing menus or prices the cook has not
   chosen yet.
2. Language stays the **customer’s** profile locale when using the static greeting or an AI draft; a cook-authored default is one language
   (the cook's voice).
3. The cook still edits or clears before send; AI only improves the default. Phone-number policy on create stays unchanged.
4. When the adjusted-message job has not finished yet, or AI is off / fails, fall back to the cook default or the static greeting so create
   never blocks.

Likely shape (when built): one-shot generation under [ai-generations.md](../architecture/ai-generations.md), feature-toggled like
[ai-booking-request-message.md](./ai-booking-request-message.md) / [ai-menu-evaluation.md](./ai-menu-evaluation.md); generate on pool open
or lazily when the cook reaches the message step; keep `suggestedOfferMessage` as the GraphQL surface so the create UI stays a simple
prefill.

### Customer cross-offer calls hub

Cooks already have `/profile/calls`; a customer equivalent across offers is deferred — see
[booking-request-offer-calls.md](./booking-request-offer-calls.md).

### Accepted offer route preview (Google Maps)

After mutual accept, show a Google Maps route preview from the cook’s travel origin to the event venue so both sides can see drive time and
path before the event. Exact venue address is already shared only after dual accept; the map should reuse that moment (cook offer detail
and/or customer offer detail), not expose the street earlier in the pool. Prefer an embedded directions preview over opening a blank
external tab; opening the same route in Google Maps remains a useful secondary action.

### Readonly booking-request share

Family and friends follow the owner’s offer board (cards + menus) via a revocable link — no accept / chat / pay. See
[booking-request-share.md](./booking-request-share.md).

## Implementation

### Data model (offer side)

| Table                                               | Purpose                                                                                                           |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `BookingRequestOffers`                              | Dual accept, cents fee breakdown, `paymentStatus` / `paymentData`, optional `configuredMenu`; chat-notify job ids |
| `BookingRequestOfferEvents`                         | Typed timeline; GraphQL projects `messages: [ChatMessage!]!`                                                      |
| `BookingRequestCooks.travelDistanceKm`              | Routes (haversine fallback) stamp from first open / offer create; hydrate + create reuse it                       |
| `Menus.bookingRequestOfferId`, `Menus.copyOfMenuId` | Optional offer menu copies                                                                                        |

Constraints: unique `(bookingRequestId, cookId)` on offers; partial unique one dual-accepted offer per request. Domain:
`src/server/domain/bookingRequest.ts`, `bookingRequestOfferCostBreakdown.ts`. Customer / cook / admin hydrates pass the **viewer’s**
`Users.locale` (customer: `User.locale` parent; cook / admin: `userLocaleRequire`) into each offer’s `costBreakdown` titles, plus request
promo / gift (+ participant count) on the customer path. Never hardcode `de` / `DEFAULT_LOCALE` for those labels.

### GraphQL / commands

- Role-scoped `*BookingRequestOffer` types; customer offers nest `cook: PublicCook` + `suggestedMenus: [PublicCookMenu!]!`; cook offers keep
  `suggestedMenus: [CookMenu!]!`; unread counters are role-scoped
- Derived `BookingRequestStatus` / `BookingRequestOfferStatus`; lifecycle pills —
  [styles/status-messaging.md](../styles/status-messaging.md)
- Cook offer inbox: `Cook.bookingRequestOffers(criterion: CookBookingRequestOfferFindManyCriterion)` with
  `CookBookingRequestOfferListBucket` (`ACTIVE` / `COMPLETED` / `ARCHIVED`) via `bookingRequestOfferListBucketDerive`; omit bucket = all
  (sidebar unread). List page aliases `activeOffers` / `completedOffers` / `archivedOffers`.
- Cook: `bookingRequestLookup` (union: available / canceled / taken / expired / own offer / not-found), `bookingRequestOpen`,
  `bookingRequestDecline`, `bookingRequestOfferCreate` (seeds request message then `COOK_CREATED`, then optional cook `message` as
  `COOK_MESSAGE_SIMPLE`), accept / decline / price / suggested-menus update — all publish `userUpdates` after commit.
  `CookBookingRequest.suggestedOfferMessage` is the cook's `defaultOfferMessage` when set (including empty), otherwise a static DE/EN draft
  (`bookingRequestSuggestedOfferMessage`) from the customer's `Users.locale`

- Customer offer: accept / decline / configured-menu create / unread reset. Configured-menu create writes optional `mealId` on each frozen
  meal. Accept keeps locked travel; it may still reprice selected addons and emit `SYSTEM_CHANGED_PRICE` before `USER_ACCEPTED` when addon
  money moves. Travel only changes on venue edit (open-offer auto-adjust), not on accept or cook menu-price update.
- Admin: `bookingRequestOfferConfiguredMenuUpdate` replaces an existing configured-menu snapshot (preserves `menuId`) and emits
  `ADMIN_CONFIGURED_MENU_UPDATED` (admin-only in chat). `bookingRequestOfferUpdate` emits admin-only price / acceptance / payment-schedule
  milestones when those fields change.
- Pricing: `bookingRequestOfferPriceCalculate`, soft price-class guidance, promo hard min — see
  [architecture/booking.md](../architecture/booking.md)

### Surfaces

| Surface                                                 | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/profile/booking-request-pool` (+ `$id`, `$id/create`) | Pool (info `StatusAlert` travel-radius intro with CTA to `/profile/travel` + open / declined tabs) + detail + offer create; create has no request summary (detail already did); create is three steps (menus → price → personal note + customer offer-card preview) and keeps draft in `?menus=&price=&message=&step=`; **New menu** opens the shared create dialog when `AI_MENU_CREATE` is on (from scratch → menu edit + `returnTo`; from text/file **Create and select**, toast, stay, scroll into view) otherwise menu edit + `returnTo`; after successful create a non-dismissible `AlertDialog` goes to the offer (and **Review more requests** only when the open pool still has items); `ProfilePinnedFooterLayout` for actions; pool detail card matches customer request overview (`@md:` fields + `@xl:` 3-col with customer message in the same card); `CookMenuSelectPanel` uses base `Card` + container-query columns so profile + assistant sidebars shrink the pane correctly |
| `/profile/booking-request-offers` (+ `$offerId`)        | Offer inbox (info `StatusAlert` create-offer intro with CTA to `/profile/booking-request-pool` + Active / Completed / Archive tabs via `?view=`) + detail; Request tab uses `CookBookingRequestSummaryCard` (same as pool detail, without the guest message); Offer tab is full-pane width; suggested-menu `CookMenuCard` grid uses `@2xl` / `@5xl` (max 3 cols, same pacing as cook menus list) with cost overview and end-aligned edit CTAs when negotiating. Nested tab scrollports own the shell gutter (`px-4`) under `contentScroll={false}` so the scrollbar sits on the pane edge.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `/profile/booking-request-offers/$offerId/edit-price`   | Price edit; pinned Discard / Save                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/profile/booking-request-offers/$offerId/edit-menus`   | Suggested-menus edit; pinned Discard / Save; same `CookMenuSelectPanel` + draft→menu-edit `returnTo` as offer create (`?menus=`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/profile/booking-requests/$id/offers/$offerId`         | Customer offer page; Offer-tab pinned footer → Accept when `USER_NEEDS_TO_ACCEPT`; remount `key={bookingRequestOfferId}`; menu + cook/price split only at `@5xl` so suggested-menu cards stay full-width longer; same nested-scroll `px-4` gutter on tab panels as cook offer detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### Key files

- Cook pool / create / inbox: `ProfileCookBookingRequestPoolPage.tsx`, `ProfileCookBookingRequestPage.tsx`,
  `ProfileCookBookingRequestOfferCreatePage.tsx`, `CookBookingRequestPoolUnavailable.tsx`, `ProfileCookBookingRequestOffersPage.tsx`,
  `ProfileCookBookingRequestOfferPage.tsx`, `ProfileCookBookingRequestOfferPriceEditPage.tsx`,
  `ProfileCookBookingRequestOfferMenusEditPage.tsx`, `CookBookingRequestCard.tsx`, `CookBookingRequestOfferCard.tsx`,
  `CookBookingRequestSummaryCard.tsx`
- Lookup query: `cookBookingRequestLookup.ts`, eligibility helper `cookBookingRequestPoolEligibility.ts`
- Suggested create note: `cookSuggestedOfferMessageResolve` (`Cooks.defaultOfferMessage` ?? `bookingRequestSuggestedOfferMessage`) →
  `CookBookingRequest.suggestedOfferMessage` via `toGqlCookBookingRequest` / `cookBookingRequestHydrate`
- Travel stamp: `bookingRequestCookTravelDistanceKmEnsure.ts` (open / offer create); hydrate prefers `BookingRequestCooks.travelDistanceKm`
  over haversine
- Customer offer: `ProfileCustomerBookingRequestOfferPage.tsx`, `CustomerBookingRequestOfferDeclineDialog.tsx`,
  `BookingRequestDiscountEditor.tsx`, `CustomerBookingRequestCard.tsx`, `CustomerBookingRequestOfferCard.tsx` (request-detail comparison
  cards: cook avatar, city, `CookProfileTags` cuisine/philosophy pills, menu/price, lifecycle pill, CTA); meal rows via `CustomerMealCard`
  in `OfferMenuConfiguration` / `OfferMenuConfigured` (select Plus/Check + details dialog)
- Shared card interaction: `bookingRequestCardInteraction.ts` (`hover:bg-muted/40`, `active:bg-muted/60`, focus ring) for admin, customer,
  and cook booking request / offer cards
- Price UI: `BookingRequestOfferPriceConfigurationPanel.tsx` (exports editable panel + readonly `BookingRequestOfferCostOverviewPanel`)
- Menu picker: `CookMenuSelectPanel.tsx` (container-query grid; `CookMenuCardMedia` collage from `courseMealOptionImages`; shared by offer
  create + edit-menus)
- Status: `BookingStatusPill.tsx` (hue → classes); labels + hues in `src/shared/bookingRequestStatus.ts` /
  `src/shared/bookingRequestOfferStatus.ts` (audience `customer` / `cook` / `admin`)
- i18n: cook offer-create also loads `profileCustomer` (`CustomerBookingRequestOfferCard`); customer offer detail also loads `profileCook`
  (cook menu cards). Declared in `profileRoleCatalogsForPath` — see [i18n.md](../architecture/i18n.md).
- Related: [booking-offer-chat.md](./booking-offer-chat.md), [booking-payment.md](./booking-payment.md),
  [booking-request-create.md](./booking-request-create.md)
