# Booking request plan B (3-step)

Public alternative create funnel beside `/booking-request/plan`: evening → taste → contact. Split layout with a photo pane, a floating price
banner, and a shorter path designed for venue deep-links.

## Behavior

1. Visitor opens `/booking-request/plan-b` (same optional query as plan: `venueId`, `firstName`, `minDateTime` / `maxDateTime`, guests,
   cuisine, occasion). `partnerId` is the **company**, not a venue alias. Partner share links (`/partners/$pathName?welcome&…`) forward
   these params plus `partnerId`.
2. **Chrome** — standard public `Header` (wordmark, nav, session, request CTA pointing at this funnel). No marketing footer.
3. **Left photo** — `/booking-request/booking-request-plan-b.png` with a dark gradient, venue guest pill, step-specific kicker/title, and a
   live summary of date, guests, menu start, and (from taste onward) cuisine. Shown only from `@3xl` (wide split): the photo pane stays put
   while only the form column scrolls. The photo is 38% of the viewport from the left edge (`object-cover`, slightly above center); the form
   sits in the remaining column. Below `@3xl` the page is form-only (no stacked photo, no dismiss control).
4. **Step 1 (evening)** — optional occasion chips (just enjoy together, family, friends, time for two, celebrate, other + free text), adult
   and child steppers, preferred date, menu start (30-minute slots, default 19:00) with the chef-arrival hint directly under the time. Copy
   distinguishes a free address from a stay or venue. Where sits after that hint when a stay is locked (stays copy: accommodation name ·
   city; guests and date/time share one divided list so the moved address does not leave a double rule). A stay is locked from `venueId`, or
   from `partnerId` when that company has exactly one published venue with an address. With `partnerId` and two or more such venues, Where
   is a dropdown of those stays. Without either, it stays above the date as the address Combobox. Questions sheet (plan FAQs + WhatsApp).
   Required-field problems show as inline TanStack Form errors on the field, not toasts.
5. **Step 2 (taste)** — four cuisine cards (same keys as plan, with accent `link` sample-menu controls pinned to the bottom of each card)
   and optional allergies / notes.
6. **Step 3 (contact)** — `AuthIdentityGate` (visible email label, “Send code”, then profile / legal as today). `onReady` creates the
   booking request after sign-in or registration. Already signed-in visitors get an explicit send CTA.
7. **Tabs** — visitors can open any step at any time. Current step sits to the right of the tab labels (“Schritt 1 von 3”). The sticky
   banner CTA validates evening fields (inline) before advancing from evening. Create / final submit validates the same fields and, if they
   are incomplete, returns to that tab and scrolls to the first error.
8. **Sticky banner** — three columns on desktop: estimated total (`Query.bookingRequestExpectedMenuPriceRange`, skeleton until it resolves)
   with an included-in-price line; a 1px vertical rule; a middle “your selection” column (date · guests · time, and cuisine from taste
   onward, plus “change selection”); a primary CTA that advances or submits, with “you are planning without obligation” under the button.
   Below ~850px the CTA sits to the right of stacked price + selection. Below ~600px the bar is compact: price to the right of the label,
   selection on one line with the edit action, then a full-width CTA. Create omits `priceClassType` and `setting`.
9. Cooks are redirected to `/profile`. Page is `noindex`.
10. Visits emit `WEB_PAGE_VISITED` with `webPageKey: BOOKING_REQUEST_PLAN_B`. When the URL has `venueId`, the event stores
    `params.partnerVenueId` so Admin Traffic can split this page by venue. Company-only `?partnerId=` does not rank as a venue.

## Decisions

| Approach                                 | Notes                                                                        |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| New route beside `/booking-request/plan` | **Chosen** — does not replace plan A or the wizard                           |
| Three steps (evening / taste / contact)  | **Chosen** — matches the conversion mockup                                   |
| Expected menu-price range always on      | **Chosen** — no price-class cards; create omits `priceClassType`             |
| Menu start is a concrete time            | **Chosen** — default 19:00; no “still open” until the end-to-end flow exists |
| AuthIdentityGate before create           | **Chosen** — same create mutation as the form and plan                       |
| Photo pane only from `@3xl`              | **Chosen** — mobile is form-only; desktop keeps a non-scrolling split        |
| Tabs are free to jump                    | **Chosen** — banner / submit own the required-field checks                   |

### Alternatives considered

- Replacing `/booking-request/plan` in place: rejected so venue partners can A/B the two funnels.
- Keeping price-class cards: rejected; the mockup leads with a total range.
- Default menu start “still open”: rejected until create, cook offer, and guest confirmation handle an unset time.

## Next steps

- Optional DB partial index on `BOOKING_REQUEST_PLAN_B` × `partnerVenueId` if venue ranking on this key becomes hot.
- Optional funnel session events for plan-b steps (mirror form instrumentation).
- Other public venue CTAs may point at `/booking-request/plan-b?venueId=…` instead of plan or the multi-step form. `/venues-b/$pathName`
  already does.

## Ideas

- Optional stacked photo on mid-width viewports if the split feels late.

## Implementation

- Route: `src/routes/{-$locale}/booking-request_.plan-b.tsx`
- Page / search: `BookingRequestPlanBPage.tsx`, `bookingRequestPlanBSearch.ts` (+ tests)
- Copy: `src/i18n/locales/{de,en,fr,it,ru,nl}/publicBooking.json` (`planB.*`, including `planB.errors.*`)
- Evening fields stay mounted (hidden off-step) so banner / create `handleSubmit` can validate them; invalid submit returns to evening and
  scrolls to the first `role="alert"` (or closed-market notice)
- Visit / SEO key: `WebPageKey.BOOKING_REQUEST_PLAN_B` (`webPageKeyFromPath` reads `?venueId=` for venue ranking; `?partnerId=` is the
  company and does not set `partnerVenueId`, admin traffic Conversion group with venue ranking, `publicWebPage.findOne`)
- GraphQL: `BookingRequestPlanBPage.graphql` (`publicWebPage.findOne`, `publicPartnerVenue.findOne`,
  `publicPartnerVenue.findMany(partnerId)` when company-only, `publicPartner.findOne`, create mutation, location suggestions, expected
  menu-price range)
- Stay lock: seed the evening address from `findOne` or from the only `findMany` stay; dropdown only when two or more stays have an address
- Search: `partnerId` kept distinct from `venueId` (`parseBookingRequestPlanBSearch` strips `partnerId` before the plan-A alias helper)
- Photo: `public/booking-request/booking-request-plan-b.png`
- Sticky banner: shared chrome with partner welcome (`bookingPlanBanner.ts`, `max-w-[72.5rem]`, desktop min-height 6.75rem); three columns
  on desktop, stacked below 600px
- Related: [booking-request-plan.md](./booking-request-plan.md), [booking-request-create.md](./booking-request-create.md)
