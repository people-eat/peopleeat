# Booking invoices and previews

Paid offers generate invoice previews that match the tax invoices peopleeat and the cook will issue. Each invoice trail is one slot: preview
at payment, then the numbered tax invoice when it is uploaded. Gift-card purchase receipts stay separate: peopleeat is the seller of that
product.

## Behavior

The feature is off until an operator turns it on. It can be on for one guest or one cook without turning it on for everyone. The guest's
switch controls the two guest previews. The cook's switch controls the peopleeat-to-cook preview and the cook's invoice worksheet.

When a booking is paid (card, saved-card pull, or a total covered entirely by credit), peopleeat creates those PDFs for each person whose
switch is on.

Three tax invoices per held event:

1. The cook invoices the guest for menu, extras, and travel.
2. peopleeat invoices the cook for the peopleeat fee withheld from the payout.
3. peopleeat invoices the guest for the peopleeat fee plus the card-processing fee, as one sum with no fee breakdown. Menu, extras, and
   travel stay off that invoice.

Until those tax PDFs exist, each slot offers a generated preview:

| Slot                | Preview at payment                                                                                | Tax invoice later                  |
| ------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Guest: peopleeat    | Proforma: fees as one sum, peopleeat as issuer, guest billing address                             | peopleeat guest invoice            |
| Guest: cook         | Catering amount preview: menu, extras, travel. Cook as the party who will invoice. Watermarked.   | Cook catering invoice              |
| Cook: peopleeat     | Proforma: withheld fee, peopleeat as issuer, cook invoice address                                 | peopleeat cook invoice             |
| Cook: guest invoice | Worksheet: same catering lines plus guest billing address, blanks for tax ID, invoice number, VAT | Cook upload (guest then downloads) |

Previews are not tax invoices. They have no invoice number. Sequential invoice numbers and automatic tax PDFs stay deferred. Gift cards and
promo credits belong on the paid amount (invoices list and confirmation email), not on the peopleeat fee invoice.

The guest archive is `/profile/invoices`. Each peopleeat / cook cell:

- Tax PDF present: **Download invoice**
- Else: **Download preview** as primary, **Request invoice** as secondary (request the numbered invoice)

The cook archive is `/profile/finances` (payout account plus paid events). The events table shows **Invoice amount** (menu, extras, and
travel) and **Payout** (after peopleeat fee). Same cell pattern for the peopleeat invoice. Guest-invoice cell: **Billing details** (amount
and guest billing address to copy), worksheet download, plus **Upload PDF** (warning if the guest requested).

Offer pages reuse those two cells. The guest-invoice panel shows the catering amount and guest billing address inline so cooks can copy them
into their invoicing software. They do not show a separate payment receipt or payout statement. Guests and cooks can open the archive from
the offer (**All invoices** / **Finances**).

The guest confirmation email for a paid booking attaches the two guest previews. Saving a card for a later charge does not. The cook email
attaches the peopleeat fee preview and the worksheet. Operators can regenerate all previews from the offer. A regenerate replaces the file
on the offer. A copy already attached to an email stays on that email. Price changes after payment refresh the files without sending another
email.

€0 bookings and bookings paid outside the card flow can still have a document. A missing billing address omits that block. The guest name
then comes from the account. Invoice email (when saved) prints with the billing address so cooks and ops can copy it into e-invoicing
software.

When the tax PDF is still missing, the cook or guest can **request the invoice**: that stamps `cookInvoiceRequestedAt` /
`customerInvoiceRequestedAt`, appends a requester-only offer event (`COOK_INVOICE_REQUESTED` / `USER_CUSTOMER_INVOICE_REQUESTED`, shown to
that party and admins), replies on the booking Slack thread, and lands the offer on the admin-home **invoice-request** queue until ops
uploads the PDF. While the PDF is missing, finance tables show a ghost **Requested** button that opens an info popover (request date, team
notified, email when uploaded, urgent support link with prefilled subject). Offer pages show the same copy as an info banner. **Request
invoice** confirms first. Cooks must save `Cooks.invoiceAddress` first; without it **Request invoice** still shows and opens the
invoice-address editor. Guests must save `BookingRequests.invoiceAddress` first; without it **Request invoice** still shows and opens the
billing-address editor. Saving the address then sends the request. Paid offers that still lack a cook or guest peopleeat PDF also sit on
`/admin` as **Missing invoices** (oldest event first). Requested items stay highest priority. Uploading the peopleeat guest PDF emails the
guest (`BOOKING_REQUEST_OFFER_CUSTOMER_INVOICE_UPLOADED`) with a CTA to `/profile/invoices`. Uploading the peopleeat cook PDF emails the
cook (`BOOKING_REQUEST_OFFER_COOK_INVOICE_UPLOADED`) with a CTA to `/profile/finances`.

Guests can **request cook invoice** on the offer and on `/profile/invoices`. A request requires `BookingRequests.invoiceAddress`. It emails
the cook (`BOOKING_REQUEST_OFFER_COOK_GUEST_INVOICE_REQUESTED`), appends `USER_COOK_GUEST_INVOICE_REQUESTED` on the offer timeline (visible
to guest, cook, and admin), stamps cook attention `GUEST_INVOICE_REQUESTED`, badges the cook offer inbox card and the **Offer** tab until
the PDF is uploaded, and Slack-notifies ops as FYI (not the peopleeat invoice-request queue). Uploading (cook or admin `COOK_GUEST`) emails
the guest (`BOOKING_REQUEST_OFFER_COOK_GUEST_INVOICE_UPLOADED`) with a CTA to `/profile/invoices`. Admins can attach a fallback PDF with
kind `COOK_GUEST`. The cook stays the file owner; the guest downloads as a peer.

## Decisions

### Alternatives considered

| Topic                              | Options                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| Document type                      | Stripe receipt, Stripe invoice, own PDF                                                         |
| Guest paper after payment          | Combined payment receipt, peopleeat proforma only, two invoice-shaped previews                  |
| Cook paper after payment           | Payout statement, peopleeat fee preview plus Finances numbers, fee preview plus guest worksheet |
| Who the paper says sold the dinner | Cook invoices the guest, peopleeat invoices the guest, courtesy statements only                 |
| Rollout                            | Always on, feature toggle per person                                                            |

### Chosen

Own PDFs, same capture path as gift-card receipts. One slot per invoice trail, two states (preview then tax invoice). peopleeat generates
accurate proformas of its own invoices (fees as one sum for the guest; withheld fee for the cook). The cook's legal invoice stays the cook's
to issue: guests get an amount preview that is clearly not the cook's tax invoice; cooks get a worksheet to complete with tax ID and invoice
number. The all-in-one payment receipt and payout statement are retired because they put catering and fees on one peopleeat letterhead,
which fights the two-issuer invoice split.

A feature toggle gates each side for that person so the documents can be tried before they go out to everyone. Stripe Invoices stay off this
flow because checkout already collects the card with a destination charge, a later pull, and price changes.

## Next steps

Sequential invoice numbers, automatic tax-invoice PDFs, and credit notes come after this preview model.

## Implementation

Toggle `BOOKING_REQUEST_OFFER_PAYMENT_RECEIPTS` in `src/shared/featureToggle.ts`. Missing row stays off. Customer capture checks the guest
`userId`. Cook capture checks the cook `userId`.

| Piece      | Location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Columns    | `BookingRequestOffers.customerReceiptFileUploadId` (peopleeat guest preview), `cookStatementFileUploadId` (peopleeat cook preview), `customerCookInvoicePreviewFileUploadId`, `cookGuestInvoiceWorksheetFileUploadId`, plus tax FKs `cookInvoiceFileUploadId`, `customerInvoiceFileUploadId`, `cookGuestInvoiceFileUploadId`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Capture    | `bookingRequestOfferPaymentPdfsCreate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Routes     | `/server/booking-request-offers/$bookingRequestOfferId/$kind` with `peopleeat-guest-preview`, `peopleeat-cook-preview`, `catering-guest-preview`, `catering-cook-worksheet`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Page       | `BookingRequestOfferPaymentDocumentPage` (`publicBooking.paymentDocument.*`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Email      | Customer confirmation attaches both guest previews when the offer is `PAYED`. Cook mail `BOOKING_REQUEST_OFFER_PAYMENT_STATEMENT` sends when at least one cook preview exists. Invoice-ready mail: `BOOKING_REQUEST_OFFER_CUSTOMER_INVOICE_UPLOADED`, `BOOKING_REQUEST_OFFER_COOK_GUEST_INVOICE_UPLOADED`, `BOOKING_REQUEST_OFFER_COOK_INVOICE_UPLOADED` (always send)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Mutations  | `bookingRequestOfferCustomerReceiptRegenerate` (both guest previews), cook `bookingRequestOfferCookStatementRegenerate` (both cook previews), admin `bookingRequestOfferPaymentDocumentsRegenerate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Invoices   | Admin `bookingRequestOfferInvoiceFileUploadUpdate` (`COOK` / `CUSTOMER` / `COOK_GUEST`). peopleeat PDFs are reassigned to the cook or guest. `COOK_GUEST` is reassigned to the cook. Cook/guest `bookingRequestOfferInvoiceRequest` stamps `cookInvoiceRequestedAt` / `customerInvoiceRequestedAt`, writes `COOK_INVOICE_REQUESTED` / `USER_CUSTOMER_INVOICE_REQUESTED` (requester + admin in chat), Slack-threads the booking, and feeds `AdminBookingRequestOfferCriterion.hasInvoiceRequestPending`. Cook requests require `Cooks.invoiceAddress`. Guest requests require `BookingRequests.invoiceAddress`; missing address opens `BookingRequestInvoiceAddressDialog` (`bookingRequestInvoiceAddressUpdate`) then sends the request. `hasMissingInvoice` is paid offers still missing a peopleeat cook and/or guest PDF. Guest `bookingRequestOfferCookGuestInvoiceRequest` stamps `cookGuestInvoiceRequestedAt`, writes `USER_COOK_GUEST_INVOICE_REQUESTED` (everyone), emails the cook, and Slack-notifies ops as FYI. Cook `bookingRequestOfferCookGuestInvoiceFileUploadUpdate` attaches the catering PDF. Requested UI: `BookingRequestOfferInvoiceRequestedHint` (table ghost button popover / offer banner). Request confirm: `BookingRequestOfferInvoiceRequestButton`. |
| Guest list | `/profile/invoices` (`ProfileCustomerInvoicesPage`: year filter, total-price / peopleeat / cook columns with header info-icon tooltips, preview / download / request). Cook list stays `/profile/finances` events (invoice amount vs payout with header tooltips, peopleeat preview + request, guest-invoice **Billing details** via `CookGuestInvoiceFactsDialog`, worksheet + upload). Offer guest-invoice panel inlines `CookGuestInvoiceFacts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Refresh    | Amendment apply and cook handover of an already paid offer recapture without a new email                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Paid statuses are `PAYED`, `TRANSFERRED`, and `PAYED_OUT_OF_SYSTEM`. Automatic email runs on the transition that sends the booking
confirmation while status is `PAYED` (checkout, pull, and €0 accept). `SETUP` does not create documents. Invoice PDFs can be attached only
on those paid statuses.

Admin download uses the file-upload rule for the preview, worksheet, and invoice foreign keys. The guest and cook download peopleeat
previews and peopleeat invoices as owners of the file (peopleeat invoices are reassigned from the admin uploader). The guest catering
preview is guest-owned. The cook worksheet is cook-owned (guests never see it). The cook's catering tax invoice stays cook-owned; the guest
(and admin) download it as a peer.
