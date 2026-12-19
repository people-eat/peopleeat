import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { idCreate } from '../../shared/idCreate';
import { admins, bookingRequestOffers, bookingRequests, cooks, fileUploads } from '../db/schema';
import type { BookingRequestOfferPaymentStatus } from '../domain/bookingRequest';
import { adminMutationParent, commandSetup, testDb } from '../test/commandTestUtils';
import { fileUploadReferencedByBookingRequestOfferPaymentPdf } from '../utils/fileUploadContentAccess';

import { adminBookingRequestOfferInvoiceFileUploadUpdate } from './adminBookingRequestOfferInvoiceFileUploadUpdate';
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
    const admin = await commandSetup.withUser({ firstName: 'Ops', lastName: 'Admin' });
    await testDb.insert(admins).values({ adminId: admin.user.userId });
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

    return { admin, customer, cook, bookingRequestOfferId };
}

async function pdfUpload(userId: string, filename = 'invoice.pdf') {
    return fileUploadCreate(testDb, {
        userId,
        filename,
        mediaType: 'application/pdf',
        bytes: Buffer.from('%PDF'),
    });
}

describe('adminBookingRequestOfferInvoiceFileUploadUpdate', () => {
    it('attaches a cook invoice, reassigns ownership, and publishes updates', async () => {
        const { admin, customer, cook, bookingRequestOfferId } = await seedOffer('PAYED');
        const upload = await pdfUpload(admin.user.userId);

        const result = await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK', fileUploadId: upload.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result).toEqual({ success: true, referenceId: bookingRequestOfferId });
        const [offer] = await testDb
            .select({
                cookInvoiceFileUploadId: bookingRequestOffers.cookInvoiceFileUploadId,
                customerInvoiceFileUploadId: bookingRequestOffers.customerInvoiceFileUploadId,
            })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookInvoiceFileUploadId).toBe(upload.fileUploadId);
        expect(offer?.customerInvoiceFileUploadId).toBeNull();
        const [file] = await testDb.select().from(fileUploads).where(eq(fileUploads.fileUploadId, upload.fileUploadId));
        expect(file?.userId).toBe(cook.user.userId);
        expect(await fileUploadReferencedByBookingRequestOfferPaymentPdf(testDb, upload.fileUploadId)).toBe(true);
        expect(admin.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: customer.user.userId });
        expect(admin.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: cook.user.userId });
        expect(admin.serverRuntime.publish.adminUpdates).toHaveBeenCalled();
        expect(admin.serverRuntime.email.send).toHaveBeenCalledWith(
            expect.objectContaining({
                purpose: 'BOOKING_REQUEST_OFFER_COOK_INVOICE_UPLOADED',
                userId: cook.user.userId,
            }),
        );
    });

    it('attaches a cook-guest invoice and reassigns ownership to the cook', async () => {
        const { admin, customer, cook, bookingRequestOfferId } = await seedOffer('PAYED');
        const upload = await pdfUpload(admin.user.userId, 'cook-guest.pdf');

        const result = await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK_GUEST', fileUploadId: upload.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [offer] = await testDb
            .select({ cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookGuestInvoiceFileUploadId).toBe(upload.fileUploadId);
        const [file] = await testDb.select().from(fileUploads).where(eq(fileUploads.fileUploadId, upload.fileUploadId));
        expect(file?.userId).toBe(cook.user.userId);
        expect(await fileUploadReferencedByBookingRequestOfferPaymentPdf(testDb, upload.fileUploadId)).toBe(true);
        expect(admin.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: customer.user.userId });
        expect(admin.serverRuntime.email.send).not.toHaveBeenCalled();
    });

    it('attaches a guest invoice to the customer', async () => {
        const { admin, customer, bookingRequestOfferId } = await seedOffer('TRANSFERRED');
        const upload = await pdfUpload(admin.user.userId, 'guest-invoice.pdf');

        const result = await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'CUSTOMER', fileUploadId: upload.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [offer] = await testDb
            .select({ customerInvoiceFileUploadId: bookingRequestOffers.customerInvoiceFileUploadId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.customerInvoiceFileUploadId).toBe(upload.fileUploadId);
        const [file] = await testDb.select().from(fileUploads).where(eq(fileUploads.fileUploadId, upload.fileUploadId));
        expect(file?.userId).toBe(customer.user.userId);
        expect(admin.serverRuntime.email.send).not.toHaveBeenCalled();
    });

    it('replaces a previous cook invoice and deletes the unused file', async () => {
        const { admin, bookingRequestOfferId } = await seedOffer('PAYED_OUT_OF_SYSTEM');
        const first = await pdfUpload(admin.user.userId, 'first.pdf');
        await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK', fileUploadId: first.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );
        const second = await pdfUpload(admin.user.userId, 'second.pdf');

        const result = await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK', fileUploadId: second.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [offer] = await testDb
            .select({ cookInvoiceFileUploadId: bookingRequestOffers.cookInvoiceFileUploadId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookInvoiceFileUploadId).toBe(second.fileUploadId);
        const [gone] = await testDb.select().from(fileUploads).where(eq(fileUploads.fileUploadId, first.fileUploadId));
        expect(gone).toBeUndefined();
    });

    it('clears a cook invoice', async () => {
        const { admin, bookingRequestOfferId } = await seedOffer('PAYED');
        const upload = await pdfUpload(admin.user.userId);
        await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK', fileUploadId: upload.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );

        const result = await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK', fileUploadId: null },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [offer] = await testDb
            .select({ cookInvoiceFileUploadId: bookingRequestOffers.cookInvoiceFileUploadId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookInvoiceFileUploadId).toBeNull();
        const [gone] = await testDb.select().from(fileUploads).where(eq(fileUploads.fileUploadId, upload.fileUploadId));
        expect(gone).toBeUndefined();
    });

    it('returns false when the offer is not paid', async () => {
        const { admin, bookingRequestOfferId } = await seedOffer('SETUP');
        const upload = await pdfUpload(admin.user.userId);

        const result = await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK', fileUploadId: upload.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result).toEqual({ success: false });
        const [offer] = await testDb
            .select({ cookInvoiceFileUploadId: bookingRequestOffers.cookInvoiceFileUploadId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookInvoiceFileUploadId).toBeNull();
    });

    it('emails the guest with both PDFs when the second guest invoice is uploaded', async () => {
        const { admin, customer, bookingRequestOfferId } = await seedOffer('PAYED');
        const peopleeat = await pdfUpload(admin.user.userId, 'peopleeat.pdf');
        await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'CUSTOMER', fileUploadId: peopleeat.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );
        expect(admin.serverRuntime.email.send).not.toHaveBeenCalled();
        const cookGuest = await pdfUpload(admin.user.userId, 'cook.pdf');

        const result = await adminBookingRequestOfferInvoiceFileUploadUpdate(
            adminMutationParent(admin.user.userId),
            { bookingRequestOfferId, kind: 'COOK_GUEST', fileUploadId: cookGuest.fileUploadId },
            admin.requestingSession,
            admin.serverRuntime,
        );

        expect(result.success).toBe(true);
        expect(admin.serverRuntime.email.send).toHaveBeenCalledWith(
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
                        fileUploadId: cookGuest.fileUploadId,
                    }),
                ],
            }),
        );
    });

    it('rejects a non-PDF upload', async () => {
        const { admin, bookingRequestOfferId } = await seedOffer('PAYED');
        const upload = await fileUploadCreate(testDb, {
            userId: admin.user.userId,
            filename: 'notes.txt',
            mediaType: 'text/plain',
            bytes: Buffer.from('hello'),
        });

        await expect(
            adminBookingRequestOfferInvoiceFileUploadUpdate(
                adminMutationParent(admin.user.userId),
                { bookingRequestOfferId, kind: 'COOK', fileUploadId: upload.fileUploadId },
                admin.requestingSession,
                admin.serverRuntime,
            ),
        ).rejects.toThrow(/file media type is not allowed/);
    });
});
