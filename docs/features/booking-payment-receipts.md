# Booking invoices

Paid offers do not generate invoice previews. Guests and cooks wait for numbered tax invoices. Gift-card purchase receipts stay separate:
peopleeat is the seller of that product.

## Behavior

Three tax invoices per held event:

1. The cook invoices the guest for menu, extras, and travel.
2. peopleeat invoices the cook for the peopleeat fee withheld from the payout.
3. peopleeat invoices the guest for the peopleeat fee plus the card-processing fee, as one sum with no fee breakdown. Menu, extras, and
   travel stay off that invoice.

Sequential invoice numbers and automatic tax PDFs stay deferred. Gift cards and promo credits belong on the paid amount (invoices list), not
on the peopleeat fee invoice.

The guest archive is `/profile/invoices`. Each peopleeat / cook cell:

- Tax PDF present: **Download invoice**
- Else, after a request: **Requested** (date, who was notified, one email when both invoices are ready)
- Else: empty until the guest requests both invoices together

A guest who wants invoices wants both, to hand them in somewhere. Requesting only one half is unused. **Request invoices** (table and offer)
opens a confirmation that explains both dedicated flows (peopleeat fee invoice from the team, catering invoice from the cook) and then
triggers them together. While either PDF is still missing and not yet requested, the button stays available. Saving
`BookingRequests.invoiceAddress` is required first; without it the button still shows and opens the billing-address editor. Saving the
address then sends the combined request.

The cook archive is `/profile/finances` (payout account plus paid events). The events table shows **Invoice amount** (menu, extras, and
travel) and **Payout** (after peopleeat fee). peopleeat cell: download or **Request invoice** (ops). Guest-invoice cell: **Billing details**
(amount and guest billing address to copy) plus download / **Upload PDF** (warning if the guest requested), all on one row. Cooks do not see
a worksheet or preview PDF.

Offer pages reuse those cells. The guest-invoice panel shows the catering amount and guest billing address inline so cooks can copy them
into their invoicing software. Guests and cooks can open the archive from the offer (**All invoices** / **Finances**).

The guest confirmation email for a paid booking does not attach invoice PDFs. Saving a card for a later charge does not either. There is no
cook payout-statement email.

When the peopleeat cook or guest tax PDF is still missing, the cook or guest can request it. Cooks request only the peopleeat-to-cook
invoice (`cookInvoiceRequestedAt`, `COOK_INVOICE_REQUESTED`, Slack thread, admin-home invoice-request queue). Guests request both guest
invoices together (`customerInvoiceRequestedAt` + `cookGuestInvoiceRequestedAt`, `USER_CUSTOMER_INVOICE_REQUESTED` +
`USER_COOK_GUEST_INVOICE_REQUESTED`). The cook request emails the cook (`BOOKING_REQUEST_OFFER_COOK_GUEST_INVOICE_REQUESTED`), stamps cook
attention `GUEST_INVOICE_REQUESTED`, badges the cook offer inbox card and the **Offer** tab until the PDF is uploaded, and Slack-notifies
ops as FYI (not the peopleeat invoice-request queue). Cooks must save `Cooks.invoiceAddress` first; without it **Request invoice** still
shows and opens the invoice-address editor.

Paid offers that still lack a cook or guest peopleeat PDF also sit on `/admin` as **Missing invoices** (oldest event first). Requested items
stay highest priority.

Uploading the peopleeat cook PDF emails the cook (`BOOKING_REQUEST_OFFER_COOK_INVOICE_UPLOADED`) with a CTA to `/profile/finances`.
Uploading the first of the two guest tax PDFs does not email the guest. When the second guest PDF is uploaded (peopleeat guest invoice or
cook catering invoice), the guest gets one email (`BOOKING_REQUEST_OFFER_GUEST_INVOICES_UPLOADED`) with both PDFs attached and a CTA to
`/profile/invoices`. Replacing a PDF after both already exist does not send that mail again. Admins can attach a fallback guest catering PDF
with kind `COOK_GUEST`. The cook stays the file owner; the guest downloads as a peer.

## Decisions

### Alternatives considered

| Topic                              | Options                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| Document type                      | Stripe receipt, Stripe invoice, own PDF                                                         |
| Guest paper after payment          | Combined payment receipt, peopleeat proforma, two invoice-shaped previews, no generated preview |
| Cook paper after payment           | Payout statement, peopleeat fee preview plus Finances numbers, fee preview plus guest worksheet |
| Who the paper says sold the dinner | Cook invoices the guest, peopleeat invoices the guest, courtesy statements only                 |
| Guest invoice request              | Separate peopleeat vs cook buttons, one request that triggers both dedicated flows              |
| Guest invoice-ready mail           | Mail on each upload, one mail when both PDFs exist                                              |

### Chosen

No generated invoice previews. They disagreed with the two-issuer split (peopleeat letterhead next to a cook invoice that is not yet issued)
and caused more confusion than benefit. Guests request both numbered invoices together and receive one email with both PDFs when they are
ready. Cooks still request the peopleeat-to-cook invoice on their own and upload the catering PDF themselves.

Own tax PDFs stay operator- or cook-uploaded. Stripe Invoices stay off this flow because checkout already collects the card with a
destination charge, a later pull, and price changes.

`BOOKING_REQUEST_OFFER_PAYMENT_RECEIPTS` remains in the toggle catalog but no longer generates documents.

## Next steps

Sequential invoice numbers, automatic tax-invoice PDFs, and credit notes.

## Implementation

Toggle `BOOKING_REQUEST_OFFER_PAYMENT_RECEIPTS` in `src/shared/featureToggle.ts` is unused for generation. Missing row stays off. Preview FK
columns on `BookingRequestOffers` remain (no drop migration) and are no longer written.

| Piece      | Location                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Columns    | Tax FKs `cookInvoiceFileUploadId`, `customerInvoiceFileUploadId`, `cookGuestInvoiceFileUploadId`. Unused preview FKs `customerReceiptFileUploadId`, `cookStatementFileUploadId`, `customerCookInvoicePreviewFileUploadId`, `cookGuestInvoiceWorksheetFileUploadId`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Email      | Customer confirmation (`BOOKING_REQUEST_OFFER_PAYMENT_CONFIRMED`) has no invoice attachments. Guest invoices ready: `BOOKING_REQUEST_OFFER_GUEST_INVOICES_UPLOADED` (always send) when the second guest tax PDF is uploaded, both files attached. Cook peopleeat invoice: `BOOKING_REQUEST_OFFER_COOK_INVOICE_UPLOADED` (always send). Historical purposes `BOOKING_REQUEST_OFFER_CUSTOMER_INVOICE_UPLOADED`, `BOOKING_REQUEST_OFFER_COOK_GUEST_INVOICE_UPLOADED`, and `BOOKING_REQUEST_OFFER_PAYMENT_STATEMENT` stay in the enum                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Mutations  | Guest `bookingRequestOfferInvoicesRequest` stamps both requestedAt columns when the matching PDF is still missing. Cook `bookingRequestOfferInvoiceRequest` stamps `cookInvoiceRequestedAt`. Admin `bookingRequestOfferInvoiceFileUploadUpdate` (`COOK` / `CUSTOMER` / `COOK_GUEST`). peopleeat PDFs are reassigned to the cook or guest. `COOK_GUEST` is reassigned to the cook. Guest requests require `BookingRequests.invoiceAddress`; missing address opens `BookingRequestInvoiceAddressDialog` (`bookingRequestInvoiceAddressUpdate`) then sends the request. Cook requests require `Cooks.invoiceAddress`. `hasInvoiceRequestPending` / `hasMissingInvoice` unchanged for peopleeat PDFs. Guest `bookingRequestOfferCookGuestInvoiceRequest` remains for the cook-guest half (combined mutation calls the same stamps). Cook `bookingRequestOfferCookGuestInvoiceFileUploadUpdate` attaches the catering PDF. Requested UI: `BookingRequestOfferInvoiceRequestedHint`. Request confirm: `BookingRequestOfferInvoiceRequestButton` (`both` for guests, `peopleeat` for cooks). |
| Guest list | `/profile/invoices` (`ProfileCustomerInvoicesPage`: year filter, total-price / peopleeat / cook columns with header info-icon tooltips, download / requested / combined **Request invoices**). Cook list stays `/profile/finances` events (invoice amount vs payout with header tooltips, peopleeat request, guest-invoice **Billing details** via `CookGuestInvoiceFactsDialog` + upload on one row). Offer guest-invoice panel inlines `CookGuestInvoiceFacts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Paid statuses are `PAYED`, `TRANSFERRED`, and `PAYED_OUT_OF_SYSTEM`. Automatic confirmation email runs on the transition that sends the
booking confirmation while status is `PAYED` (checkout, pull, and €0 accept). Invoice PDFs can be attached only on those paid statuses.

Admin download uses the file-upload rule for the invoice foreign keys. The guest and cook download peopleeat invoices as owners of the file
(peopleeat invoices are reassigned from the admin uploader). The cook's catering tax invoice stays cook-owned; the guest (and admin)
download it as a peer.
