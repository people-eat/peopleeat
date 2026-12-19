import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { idCreate } from '../../shared/idCreate';
import { bookingRequestOffers, bookingRequests, cooks, fileUploads } from '../db/schema';
import type { BookingRequestOfferPaymentStatus } from '../domain/bookingRequest';
import { commandSetup, cookMutationParent, testDb } from '../test/commandTestUtils';
import {
    fileUploadAccessibleViaCookGuestInvoice,
    fileUploadReferencedByBookingRequestOfferPaymentPdf,
} from '../utils/fileUploadContentAccess';

import { cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate } from './cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate';
import { fileUploadCreate } from './fileUploadCreate';

const berlin = {
    displayText: 'Berlin',
    latitude: 52.52,
    longitude: 13.405,
    addressLine1: 'Street 1',
    addressLine2: '',
    city: 'Berlin',
    postCode: '10115',
    state: 'BE',
    country: 'DE',
};

async function seedOffer(paymentStatus: BookingRequestOfferPaymentStatus) {
    const customer = await commandSetup.withUser({ firstName: 'Customer', lastName: 'Guest' });
    const cook = await commandSetup.withUser({ firstName: 'Cook', lastName: 'Chef' });
    await testDb.insert(cooks).values({ cookId: cook.user.userId });

    const bookingRequestId = idCreate();
    const bookingRequestOfferId = idCreate();
    await testDb.insert(bookingRequests).values({
        bookingRequestId,
        userId: customer.user.userId,
        occasion: 'Dinner',
        dateTime: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        exactEventAddress: berlin,
        priceClassType: 'MEDIUM',
        originalMessage: 'Looking for a chef',
        publicationStatus: 'PUBLICATION_AUTO_APPROVED',
        preferences: [],
    });
    await testDb.insert(bookingRequestOffers).values({
        bookingRequestOfferId,
        bookingRequestId,
        cookId: cook.user.userId,
        cookAccepted: true,
        userAccepted: true,
        menuPriceCents: 25_000,
        travelExpensesCents: 2_000,
        paymentProviderFeeCents: 800,
        platformFeePercentCook: 18,
        platformFeePercentCustomer: 4,
        platformFeeCentsCook: 4_500,
        platformFeeCentsCustomer: 1_000,
        payoutCentsCook: 22_500,
        totalWithoutDiscountsCentsCustomer: 28_800,
        totalCentsCustomer: 28_800,
        paymentStatus,
        paymentDateTime:
            paymentStatus === 'PAYED' || paymentStatus === 'TRANSFERRED' || paymentStatus === 'PAYED_OUT_OF_SYSTEM'
                ? new Date('2026-06-01T16:00:00.000Z')
                : null,
    });

    return { customer, cook, bookingRequestOfferId };
}

describe('cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate', () => {
    it('attaches a cook-owned PDF and lets the guest download it', async () => {
        const { customer, cook, bookingRequestOfferId } = await seedOffer('PAYED');
        const upload = await fileUploadCreate(testDb, {
            userId: cook.user.userId,
            filename: 'catering.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });

        const result = await cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId, fileUploadId: upload.fileUploadId },
            cook.requestingSession,
            cook.serverRuntime,
        );

        expect(result).toEqual({ success: true, referenceId: bookingRequestOfferId });
        const [offer] = await testDb
            .select({ cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookGuestInvoiceFileUploadId).toBe(upload.fileUploadId);
        const [file] = await testDb.select().from(fileUploads).where(eq(fileUploads.fileUploadId, upload.fileUploadId));
        expect(file?.userId).toBe(cook.user.userId);
        expect(await fileUploadReferencedByBookingRequestOfferPaymentPdf(testDb, upload.fileUploadId)).toBe(true);
        expect(await fileUploadAccessibleViaCookGuestInvoice(testDb, upload.fileUploadId, customer.user.userId)).toBe(true);
        expect(await fileUploadAccessibleViaCookGuestInvoice(testDb, upload.fileUploadId, cook.user.userId)).toBe(true);
        expect(cook.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: customer.user.userId });
        expect(cook.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: cook.user.userId });
        expect(cook.serverRuntime.email.send).not.toHaveBeenCalled();
    });

    it('emails the guest with both PDFs when the peopleeat invoice is already uploaded', async () => {
        const { customer, cook, bookingRequestOfferId } = await seedOffer('PAYED');
        const peopleeat = await fileUploadCreate(testDb, {
            userId: customer.user.userId,
            filename: 'peopleeat.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });
        await testDb
            .update(bookingRequestOffers)
            .set({ customerInvoiceFileUploadId: peopleeat.fileUploadId })
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        const upload = await fileUploadCreate(testDb, {
            userId: cook.user.userId,
            filename: 'catering.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });

        const result = await cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId, fileUploadId: upload.fileUploadId },
            cook.requestingSession,
            cook.serverRuntime,
        );

        expect(result.success).toBe(true);
        expect(cook.serverRuntime.email.send).toHaveBeenCalledWith(
            expect.objectContaining({
                purpose: 'BOOKING_REQUEST_OFFER_GUEST_INVOICES_UPLOADED',
                userId: customer.user.userId,
                attachments: [
                    expect.objectContaining({
                        filename: 'peopleeat-invoice.pdf',
                        fileUploadId: peopleeat.fileUploadId,
                    }),
                    expect.objectContaining({
                        filename: 'cook-invoice.pdf',
                        fileUploadId: upload.fileUploadId,
                    }),
                ],
            }),
        );
    });

    it('replaces a previous file and deletes the unused upload', async () => {
        const { cook, bookingRequestOfferId } = await seedOffer('TRANSFERRED');
        const first = await fileUploadCreate(testDb, {
            userId: cook.user.userId,
            filename: 'first.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });
        await cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId, fileUploadId: first.fileUploadId },
            cook.requestingSession,
            cook.serverRuntime,
        );
        const second = await fileUploadCreate(testDb, {
            userId: cook.user.userId,
            filename: 'second.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });

        const result = await cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId, fileUploadId: second.fileUploadId },
            cook.requestingSession,
            cook.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [gone] = await testDb.select().from(fileUploads).where(eq(fileUploads.fileUploadId, first.fileUploadId));
        expect(gone).toBeUndefined();
        const [offer] = await testDb
            .select({ cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookGuestInvoiceFileUploadId).toBe(second.fileUploadId);
    });

    it('rejects unpaid offers and foreign cooks', async () => {
        const unpaid = await seedOffer('EMPTY');
        const paid = await seedOffer('PAYED');
        const upload = await fileUploadCreate(testDb, {
            userId: unpaid.cook.user.userId,
            filename: 'catering.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });

        expect(
            await cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate(
                cookMutationParent(unpaid.cook.user.userId),
                { bookingRequestOfferId: unpaid.bookingRequestOfferId, fileUploadId: upload.fileUploadId },
                unpaid.cook.requestingSession,
                unpaid.cook.serverRuntime,
            ),
        ).toEqual({ success: false });

        expect(
            await cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate(
                cookMutationParent(unpaid.cook.user.userId),
                { bookingRequestOfferId: paid.bookingRequestOfferId, fileUploadId: upload.fileUploadId },
                unpaid.cook.requestingSession,
                unpaid.cook.serverRuntime,
            ),
        ).toEqual({ success: false });
    });
});
