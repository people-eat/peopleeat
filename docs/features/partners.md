# Partners and venues

A **partner** is a company with its own public brand landing that may own one or more bookable venues. A **partner venue** is the public
landing and address for one of those venues.

## Behavior

Public visitors browse companies at `/partners` and `/partners/$pathName`, and bookable locations at `/venues` and `/venues/$pathName`.
Partner and venue drafts stay unpublished until an admin sets a publish time. Previous slugs redirect permanently to the current path.

Partner detail pages use the same content-page stack as venues: hero, first-section CTA, curated chefs, testimonials, How it works, dynamic
sections, an optional explore-more-partners CTA, and Known from. The explore CTA is controlled by `PARTNER_PAGE_PARTNERS_EXPLORE`.

Shareable partner URLs (`/partners/$pathName`) accept the same booking-request query as plan B (`venueId`, guests, cuisine, occasion, date
bounds, `firstName`, …). Those params, plus the partner’s `partnerId`, are passed to `/booking-request/plan-b` from the header and
first-section CTA (unless an admin set `firstSectionCtaUrl`). `?welcome` (present / `true` / `1`) keeps the standard `Header` and renders
only a full-bleed hero with a compact overlay card (guest-of chip, static catalog headline / subheadline / body, included chips) and a
sticky price banner into plan B. “What is included?” opens a short dialog. Without `welcome`, the full content-page stack stays. The welcome
bar and the plan-B bar share width, padding, and desktop height so the bar does not jump on navigation.

An alternative campaign landing lives at `/venues-b/$pathName` (`VenueBPage`, `noindex`). Previous slugs 301 to the current path, same as
`/venues/$pathName`. Optional `?firstName=` (or the signed-in first name) personalizes the hero. The header booking CTA and a sticky bottom
price banner go to `/booking-request/plan-b?venueId=…` and keep `firstName` when set. The banner shows a hardcoded 400–440 € orientation for
up to 3 guests. Hero media is the stock `/dinner-venue-b.webp` photo; the venue chip uses the venue’s first-section or hero image when
present.

Alternative landing section order:

1. **Hero** — full-bleed stock dinner photo, left-aligned “this evening is yours” headline, holiday body copy, add-on-to-stay line, venue
   name and city chip.
2. **Included** — two-line “You enjoy. We take care.” heading, then a 2×2 with per-column top rules (personal menu, shopping, cooking and
   serving, clean kitchen).
3. **Dynamic content sections** — the venue’s shared section stack (`ContentSectionsRenderer`), same as `/venues/$pathName`.
4. **Foretaste** — four smartphone 9:16 stills from the plan-funnel reel set (`/booking-request/plan/foretaste-*`).
5. **Testimonials** — curated venue assignments; hidden when empty — [testimonials.md](./testimonials.md).
6. **Q&A** — request follow-up, allergies / diet, chef arrival.
7. **Sticky price banner** — fixed at the bottom: price orientation, hardcoded range for up to 3 guests, what’s included, and “plan this
   evening” into the plan-b funnel.

Public venue detail section order:

1. **Hero** — bilingual headline/subheadline. Admins can turn off the dark image overlay when the photo already reads dark enough
   (`heroImageOverlay`, default on).
2. **Chef for any occasion** — bilingual headline and body, optional image, and a CTA card (primary button, WhatsApp, Google). The primary
   button defaults to the booking request form; admins may set an optional custom CTA URL. Prefer an unprefixed site-relative path (e.g.
   `/booking-request/plan`); absolute on-platform URLs (`people-eat.com` or `WEB_PAGE_URL`) are stored as paths on save. Public render
   rewrites on-platform hrefs with `localeAwareHref` so `/en/venues/…` keeps the visitor on `/en/…`. External http(s) URLs stay absolute.
   When a global promo is assigned and still valid, the card shows a gift banner with redeem code and amount. Expired or booking-scoped
   codes show no banner. Admins can turn off the CTA image gradient (`firstSectionImageOverlay`, default on).
3. **Featured cooks** from a curated assignment. Empty assignment hides the section (venues are not geo pages, no travel-radius fallback).
   Admins can hide travel-origin city on those cook cards (`featuredCooksShowCity`, default on) when the city is misleading for the venue.
4. **Testimonials** — curated and ordered; empty selection hides the block — [testimonials.md](./testimonials.md).
5. **How it works** — same chrome as the landing page, CTA hidden. Admins may enable alternative media (`howItWorksAlternativeMedia`) for
   venue-specific footage (step 1 video + step 3 still, DE headline tweak).
6. **Dynamic content sections** — free-form shared section stack.
7. **Venues explore** — CTA to `/venues` (“Weitere Locations” / “More venues”) so visitors can browse other venues. Hidden unless
   `VENUE_PAGE_VENUES_EXPLORE` is on (missing DB row = off; see [admin-feature-toggles.md](./admin-feature-toggles.md)). Admin venue preview
   keeps the section visible for ops.
8. **Known from** — press logos (same as landing).

Assigned cooks who fail the public listing gate drop off the public page but stay in admin. Banned cooks get a **banned-specific** warning
in the featured-cook editor; other unlisted reasons keep the generic warning.

By default the primary CTA and the sticky header booking button both link to the booking request form without encoding a full address in the
URL. An optional `firstSectionCtaUrl` overrides both (WhatsApp / Google stay fixed). Display-only promo on the card; redeem codes are not
passed as query params today unless the custom URL includes them.

Optional **location address** (`locationAddress`) on the venue prefills [`/booking-request/plan?venueId=…`](./booking-request-plan.md) and
is reusable outside booking. Flat URL venue params still override. Legacy `?partnerId=` on that funnel maps to `venueId`. Admins set the
address under Standort / Location in the venue editor.

### Admin

Nav stays **Partners**. `/admin/partners` groups venues under their company (name, path, published). Search matches partner name and path,
plus venue name and path. **Neuer Partner** creates the company plus a first draft venue and opens the partner company editor (also offered
in the empty state). The company name and edit action both open that editor. Per partner: **Venue hinzufügen**. Partner delete uses an
in-app confirm dialog and is allowed only when the company has no venues; the disabled delete control shows a tooltip explaining why.

The partner company editor is `/admin/partners/$partnerId`; the venue editor is `/admin/partner-venues/$partnerVenueId`. Both reuse the
content-page editor for hero, first section, location, promo, curated cooks, testimonials, and sections. The venue editor's partner select
moves that venue to another company. Standort stays the venue address.

The ops map and cook “featured on” use venue pins and links; the partner company name is a subtitle in admin only.

## Decisions

### Alternatives considered

| Approach                                 | Pros                      | Cons                     |
| ---------------------------------------- | ------------------------- | ------------------------ |
| Same shared section stack as cities/blog | No venue-only editor fork | Venue-specific chrome    |
| Keep public pages named Partner          | Less rename work          | Language stayed wrong    |
| JSONB array of addresses on one landing  | One page per company      | Cannot market two venues |
| Venue-only public discovery              | Keeps location primary    | Hides partner stories    |
| One landing per company with a picker    | Fewer URLs                | Hides the bookable place |

### Chosen

Partner and PartnerVenue each own a public content page, promo, cooks, testimonials, and CTA. Shared content-section stack with
entity-specific identity: single display name, curated cooks (optional city-on-card toggle), fixed first-section slot, optional promo link,
image overlay toggles, How it works alternative media, and landing chrome (How it works / Known from).

Dedicated co-branded landings such as a former Amex route are **not** rebuilt. Venue pages (`/venues/$pathName`) stay the canonical product
home. Campaign A/B landings may use `/venues-b/$pathName` (`noindex`) without replacing that page. Historic Amex triage is **current-apply
promo only** (a still-applied Amex promo on the booking request, via promo Usage). Admin Origin does not recover predecessor visit
`params.referrer = amex`. Partner `?venueId=` is URL-only and is not stored on the request; Origin may show `landingPath` `/venues/…` only
when that was first-touch of the **creating** session. A durable partner FK is deferred.

## Next steps

- Point venue CTAs at `/booking-request/plan?venueId=…` (and optional stay bounds / `firstName`) when the 2-step funnel is preferred over
  the multi-step form.
- Drop the legacy `?partnerId=` alias on `/booking-request/plan` once campaign links are rewritten. Plan B already treats `partnerId` as the
  company (venue dropdown when there are several stays; a single stay is locked like a venue deep-link), not a venue alias.

## Ideas

**Become a partner — self-serve layout builder (planned)**

Some partners expect one-off page layouts; unbounded custom work does not scale. The product already limits pages to the shared section
stack — the gap is letting prospects compose within those limits before asking for exceptions.

Target behavior:

1. A **Become a partner** entry on `/venues` (list CTA and/or dedicated route).
2. A **layout builder** reusing the same blocks as the admin venue editor — hero, first-section CTA, featured cooks, typed content sections
   — with live preview of what is and is not possible (no free-form HTML or bespoke components).
3. **Submit for admin review**; admins publish or request changes on the existing venue admin surface; drafts stay unpublished until
   approved.

If it is not in the builder, it is not a supported page change.

| Approach                                | Trade-off                                              |
| --------------------------------------- | ------------------------------------------------------ |
| Email/sales builds every page           | Simple ops; custom-dev pressure continues              |
| FAQ of supported blocks only            | Cheap; partners still ask for exceptions               |
| Self-serve builder + admin publish gate | Shows real limits; reuses sections; needs review queue |

Direction: self-serve builder on the public venues surface, admins remain sole publishers.

## Implementation

- Tables: content-page `Partners`; `PartnerVenues` (content page + `locationAddress` + promo/overlays/CTA; required `partnerId` restrict);
  partner and venue cook/testimonial junctions
- GraphQL / CQRS: public `publicPartner` and `publicPartnerVenue` namespaces each expose `findOne`, `findOneByPathName`, and `findMany`;
  admin `AdminPartner` (venues nested) + `AdminPartnerVenue`; mutations `partnerUpsert` / `partnerDelete` (rejects while venues exist),
  `partnerVenueUpsert` / `partnerVenueDelete` (`partnerId` required; changing it moves the venue)
- Enums: `WebPageKey.PARTNERS` / `VENUES`, `PARTNER_PAGE_PARTNERS_EXPLORE`, `VENUE_PAGE_VENUES_EXPLORE`,
  `AdminCookFeaturedLandingKind.PARTNER` / `PARTNER_VENUE`, `AdminTestimonialPublicPageKind.PARTNER` / `PARTNER_VENUE`
- Migration restores partner content columns + `PartnerCooks` / `PartnerTestimonials`, then backfills each existing partner from its first
  venue (`partnerVenueId = partnerId` when present, else oldest `createdAt`), including cook/testimonial assignments
- Venue columns: first-section bilingual copy and image, optional `firstSectionCtaUrl` (prefer unprefixed site-relative; on-platform
  absolute URLs normalized to paths on save via `siteRelativeHrefFromUrl`; empty clears to default booking form; `Header` / `SectionChefCta`
  apply `localeAwareHref` at render), optional `promoCodeId` (FK; rejects missing and booking-request-scoped codes), `heroImageOverlay` /
  `firstSectionImageOverlay` (default true), `howItWorksAlternativeMedia` (default false), `featuredCooksShowCity` (default true; gates city
  on featured `PublicCookCard`s), optional `locationAddress` (jsonb venue location; plan deep-links and later reuse)
- Public GraphQL: `publicPartnerVenue.findOne(partnerVenueId)` (published-only) alongside `findOneByPathName`
- Public/admin promo preview via `partnerVenuePromoFindOne` — null when unassigned, scoped, or expired
- UI: `SectionChefForAnyOccasion` + `SectionChefCta` after hero (always mounted when the venue slot is passed; empty headline/body and
  missing CTA image use muted italic / `ImageOffIcon` placeholders like content sections; `ctaUrl` / `firstSectionCtaUrl` overrides the
  primary button and `Header` booking CTA via `ContentPageView` → `bookingRequestCtaUrl`); admin cards for first section (incl. CTA link and
  overlay toggle), How it works alternative media, and promo select
- Admin editor order: SEO → partner select → venue name → hero (incl. overlay) → first section → promo → How it works → cook-card city
  toggle → cooks → testimonials → configurable sections
- Admin: `/admin/partners` (grouped by company; nested venue cards), `/admin/partners/$partnerId` (`AdminPartnerPage`), and
  `/admin/partner-venues/$partnerVenueId` (`AdminPartnerVenuePage`); both editors include cook search inside the choose-chefs dialog +
  listing warnings; cook/testimonial saves and in-flight image uploads mark the page dirty so the subscription does not reset unsaved form
  fields; hero/first-section image updates merge via functional setState so a completing upload cannot clobber newer edits
- Public pages: `PartnersPage` / `PartnerPage` and `VenuesPage` / `VenuePage` via `ContentPageView` (hero overlay, ChefForAnyOccasion,
  featured cooks, testimonials, HowItWorks with `hideCta` / alternative media, sections, entity-specific explore CTA, KnownFrom); sitemaps
  `/sitemap-partners.xml` and `/sitemap-venues.xml`. Partner detail search: `partnerPageSearch.ts` (`welcome` + plan-B query). Welcome
  layout: `PartnerWelcomeView` (sticky banner shares width, padding, and desktop height with plan B via `bookingPlanBanner.ts`). Default CTA
  href: `/booking-request/plan-b?partnerId=…` (plus forwarded query / `venueId`)
- Alternative landing: `VenueBPage` at `/venues-b/$pathName` (`publicPartnerVenue.findOneByPathName`, previous-slug 301, `noindex`, copy in
  `public.json` `venuesB`, sticky banner CTA to `/booking-request/plan-b`)
- Booking plan search: `venueId` with optional legacy `partnerId` alias on `/booking-request/plan` only. Plan B `partnerId` is the company.
- Alternative HowItWorks assets: `public/home/how-it-works-section/*.alternative.*`
- Draft flag: unified `publishedAt` (null = draft)
- Separate admin vs public GraphQL shapes (same pattern as other content pages)

When the builder ships: reuse `ContentSectionsEditor` / `ContentPageView` patterns; persist drafts with `publishedAt = null`; admin list
filter for pending submissions; signed-in session and/or captcha on submit.

See [content-sections.md](../architecture/content-sections.md).
