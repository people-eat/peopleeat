import { eq, inArray } from 'drizzle-orm';

import type { FeatureToggleKey } from '../../shared/featureToggle';
import type { BookingRequestOfferPaymentDocumentKind } from '../../web/pages/BookingRequestOfferPaymentDocumentPage';
import { fileUploadCreate } from '../commands/fileUploadCreate';
import { bookingRequestOffers, bookingRequests, fileUploads } from '../db/schema';
import { bookingRequestOfferPaymentIsPaid } from '../domain/bookingRequest';
import type { ServerRuntime } from '../domain/ServerRuntime';
import { environmentVariables } from '../env/environmentVariablesCreate';

import { featureToggleIsEnabled } from './featureToggleIsEnabled';
import { fileUploadReferencedByOutboundEmailAttachment, fileUploadReferencedByWhatsAppAttachment } from './fileUploadContentAccess';
import { createServerToken } from './serverToken';

const PDF_MEDIA_TYPE = 'application/pdf';
const TOGGLE_KEY: FeatureToggleKey = 'BOOKING_REQUEST_OFFER_PAYMENT_RECEIPTS';

const FILENAME_BY_KIND: Record<BookingRequestOfferPaymentDocumentKind, string> = {
    'peopleeat-guest-preview': 'peopleeat-guest-invoice-preview.pdf',
    'peopleeat-cook-preview': 'peopleeat-cook-invoice-preview.pdf',
    'catering-guest-preview': 'peopleeat-catering-invoice-preview.pdf',
    'catering-cook-worksheet': 'peopleeat-invoice-worksheet.pdf',
};

type PreviewColumn =
    | 'customerReceiptFileUploadId'
    | 'cookStatementFileUploadId'
    | 'customerCookInvoicePreviewFileUploadId'
    | 'cookGuestInvoiceWorksheetFileUploadId';

type BookingRequestOfferPaymentPdf = { fileUploadId: string; content: Buffer };

export type BookingRequestOfferPaymentPdfs = {
    peopleeatGuestPreview: BookingRequestOfferPaymentPdf | null;
    cateringGuestPreview: BookingRequestOfferPaymentPdf | null;
    peopleeatCookPreview: BookingRequestOfferPaymentPdf | null;
    cateringCookWorksheet: BookingRequestOfferPaymentPdf | null;
    /** Toggle was on for the customer and the offer is paid, even if capture failed. */
    customerPreviewsEnabled: boolean;
    /** Toggle was on for the cook and the offer is paid, even if capture failed. */
    cookPreviewsEnabled: boolean;
};

export const bookingRequestOfferPaymentPdfFilenames = {
    peopleeatGuestPreview: FILENAME_BY_KIND['peopleeat-guest-preview'],
    cateringGuestPreview: FILENAME_BY_KIND['catering-guest-preview'],
    peopleeatCookPreview: FILENAME_BY_KIND['peopleeat-cook-preview'],
    cateringCookWorksheet: FILENAME_BY_KIND['catering-cook-worksheet'],
    mediaType: PDF_MEDIA_TYPE,
} as const;

type Audience = 'customer' | 'cook' | 'both';

/**
 * Capture invoice-shaped preview PDFs for a paid offer when
 * `BOOKING_REQUEST_OFFER_PAYMENT_RECEIPTS` is on for that party. Soft-fails per
 * PDF. Deletes a replaced upload only when no outbound email or WhatsApp
 * message still attaches it.
 */
export async function bookingRequestOfferPaymentPdfsCreate(
    bookingRequestOfferId: string,
    serverRuntime: ServerRuntime,
    options?: { audience?: Audience },
): Promise<BookingRequestOfferPaymentPdfs> {
    const empty: BookingRequestOfferPaymentPdfs = {
        peopleeatGuestPreview: null,
        cateringGuestPreview: null,
        peopleeatCookPreview: null,
        cateringCookWorksheet: null,
        customerPreviewsEnabled: false,
        cookPreviewsEnabled: false,
    };

    try {
        const [offer] = await serverRuntime.db
            .select()
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId))
            .limit(1);

        if (!offer || !bookingRequestOfferPaymentIsPaid(offer.paymentStatus)) {
            return empty;
        }

        const audience = options?.audience ?? 'both';
        const wantCustomer = audience === 'customer' || audience === 'both';
        const wantCook = audience === 'cook' || audience === 'both';
        const customerUserId = wantCustomer ? await bookingRequestCustomerUserId(serverRuntime, offer.bookingRequestId) : null;
        const [customerPreviewsEnabled, cookPreviewsEnabled] = await Promise.all([
            wantCustomer ? featureToggleIsEnabled(TOGGLE_KEY, serverRuntime, customerUserId) : Promise.resolve(false),
            wantCook ? featureToggleIsEnabled(TOGGLE_KEY, serverRuntime, offer.cookId) : Promise.resolve(false),
        ]);

        const [peopleeatGuestPreview, cateringGuestPreview, peopleeatCookPreview, cateringCookWorksheet] = await Promise.all([
            customerPreviewsEnabled
                ? paymentPdfCapture(serverRuntime, {
                      bookingRequestOfferId,
                      ownerUserId: customerUserId,
                      kind: 'peopleeat-guest-preview',
                  })
                : null,
            customerPreviewsEnabled
                ? paymentPdfCapture(serverRuntime, {
                      bookingRequestOfferId,
                      ownerUserId: customerUserId,
                      kind: 'catering-guest-preview',
                  })
                : null,
            cookPreviewsEnabled
                ? paymentPdfCapture(serverRuntime, {
                      bookingRequestOfferId,
                      ownerUserId: offer.cookId,
                      kind: 'peopleeat-cook-preview',
                  })
                : null,
            cookPreviewsEnabled
                ? paymentPdfCapture(serverRuntime, {
                      bookingRequestOfferId,
                      ownerUserId: offer.cookId,
                      kind: 'catering-cook-worksheet',
                  })
                : null,
        ]);

        const captured: [PreviewColumn, BookingRequestOfferPaymentPdf | null, string | null][] = [
            ['customerReceiptFileUploadId', peopleeatGuestPreview, offer.customerReceiptFileUploadId],
            ['customerCookInvoicePreviewFileUploadId', cateringGuestPreview, offer.customerCookInvoicePreviewFileUploadId],
            ['cookStatementFileUploadId', peopleeatCookPreview, offer.cookStatementFileUploadId],
            ['cookGuestInvoiceWorksheetFileUploadId', cateringCookWorksheet, offer.cookGuestInvoiceWorksheetFileUploadId],
        ];
        const patch: Partial<Record<PreviewColumn, string>> = {};
        const obsoleteIds: string[] = [];
        for (const [column, pdf, previousFileUploadId] of captured) {
            if (pdf == null) continue;
            patch[column] = pdf.fileUploadId;
            if (previousFileUploadId && previousFileUploadId !== pdf.fileUploadId) {
                obsoleteIds.push(previousFileUploadId);
            }
        }
        if (Object.keys(patch).length > 0) {
            await serverRuntime.db
                .update(bookingRequestOffers)
                .set(patch)
                .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
            await Promise.all(obsoleteIds.map((fileUploadId) => paymentPdfObsoleteDelete(serverRuntime, fileUploadId)));
        }

        return {
            peopleeatGuestPreview,
            cateringGuestPreview,
            peopleeatCookPreview,
            cateringCookWorksheet,
            customerPreviewsEnabled,
            cookPreviewsEnabled,
        };
    } catch (error) {
        serverRuntime.log.error(error, null);
        return empty;
    }
}

export function bookingRequestOfferPaymentPdfsCustomerPresent(pdfs: BookingRequestOfferPaymentPdfs): boolean {
    return pdfs.peopleeatGuestPreview != null || pdfs.cateringGuestPreview != null;
}

export function bookingRequestOfferPaymentPdfsCookPresent(pdfs: BookingRequestOfferPaymentPdfs): boolean {
    return pdfs.peopleeatCookPreview != null || pdfs.cateringCookWorksheet != null;
}

async function bookingRequestCustomerUserId(serverRuntime: ServerRuntime, bookingRequestId: string): Promise<string | null> {
    const [row] = await serverRuntime.db
        .select({ userId: bookingRequests.userId })
        .from(bookingRequests)
        .where(eq(bookingRequests.bookingRequestId, bookingRequestId))
        .limit(1);
    return row?.userId ?? null;
}

async function paymentPdfCapture(
    serverRuntime: ServerRuntime,
    input: {
        bookingRequestOfferId: string;
        ownerUserId: string | null;
        kind: BookingRequestOfferPaymentDocumentKind;
    },
): Promise<BookingRequestOfferPaymentPdf | null> {
    try {
        const token = createServerToken(input.bookingRequestOfferId);
        const url = `${environmentVariables.webPageUrl}/server/booking-request-offers/${input.bookingRequestOfferId}/${input.kind}?token=${encodeURIComponent(token)}`;
        const content = await serverRuntime.browser.capturePdf({
            url,
            waitForSelector: '[data-payment-document-ready]',
        });
        const fileUpload = await fileUploadCreate(serverRuntime.db, {
            userId: input.ownerUserId,
            filename: FILENAME_BY_KIND[input.kind],
            mediaType: PDF_MEDIA_TYPE,
            bytes: content,
        });
        return { fileUploadId: fileUpload.fileUploadId, content };
    } catch (error) {
        serverRuntime.log.error(error, null);
        return null;
    }
}

async function paymentPdfObsoleteDelete(serverRuntime: ServerRuntime, fileUploadId: string): Promise<void> {
    const [keptByEmail, keptByWhatsApp] = await Promise.all([
        fileUploadReferencedByOutboundEmailAttachment(serverRuntime.db, fileUploadId),
        fileUploadReferencedByWhatsAppAttachment(serverRuntime.db, fileUploadId),
    ]);
    if (keptByEmail || keptByWhatsApp) {
        return;
    }
    await serverRuntime.db.delete(fileUploads).where(inArray(fileUploads.fileUploadId, [fileUploadId]));
}
