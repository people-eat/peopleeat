import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import { idCreate } from '../../shared/idCreate';
import { bookingRequestOfferEvents, bookingRequestOffers, bookingRequests, cooks } from '../db/schema';
import type { BookingRequestOfferPaymentStatus } from '../domain/bookingRequest';
import { slackNotifyInvoiceRequested } from '../slack/slackNotifyBooking';
import { commandSetup, testDb, userMutationParent } from '../test/commandTestUtils';
import { bookingRequestOfferCookGuestInvoiceRequestedEmailSend } from '../utils/bookingRequestLifecycleEmails';

import { fileUploadCreate } from './fileUploadCreate';
import { userBookingRequestOfferInvoicesRequest } from './userBookingRequestOfferInvoicesRequest';

vi.mock('../slack/slackNotifyBooking', () => ({
    slackNotifyInvoiceRequested: vi.fn(async () => {}),
}));

vi.mock('../utils/bookingRequestLifecycleEmails', () => ({
    bookingRequestOfferCookGuestInvoiceRequestedEmailSend: vi.fn(async () => {}),
}));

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
        invoiceAddress: {
            companyName: '',
            firstName: 'Customer',
            lastName: 'Guest',
            country: 'DE',
            city: 'Berlin',
            postalCode: '10115',
            line1: 'Street 1',
            line2: '',
        },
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

    return { customer, cook, bookingRequestId, bookingRequestOfferId };
}

describe('userBookingRequestOfferInvoicesRequest', () => {
    it('records both invoice requests, emails the cook, and Slack-notifies ops', async () => {
        const { customer, cook, bookingRequestId, bookingRequestOfferId } = await seedOffer('PAYED');
        vi.mocked(slackNotifyInvoiceRequested).mockClear();
        vi.mocked(bookingRequestOfferCookGuestInvoiceRequestedEmailSend).mockClear();

        const result = await userBookingRequestOfferInvoicesRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result).toEqual({ success: true, referenceId: bookingRequestOfferId });
        const [offer] = await testDb
            .select({
                customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt,
                cookGuestInvoiceRequestedAt: bookingRequestOffers.cookGuestInvoiceRequestedAt,
            })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.customerInvoiceRequestedAt).toBeInstanceOf(Date);
        expect(offer?.cookGuestInvoiceRequestedAt).toBeInstanceOf(Date);
        const events = await testDb
            .select({ type: bookingRequestOfferEvents.type })
            .from(bookingRequestOfferEvents)
            .where(eq(bookingRequestOfferEvents.bookingRequestOfferId, bookingRequestOfferId));
        expect(events.map((event) => event.type)).toEqual(
            expect.arrayContaining(['USER_CUSTOMER_INVOICE_REQUESTED', 'USER_COOK_GUEST_INVOICE_REQUESTED']),
        );
        expect(slackNotifyInvoiceRequested).toHaveBeenCalledWith(customer.serverRuntime, {
            bookingRequestId,
            bookingRequestOfferId,
            kind: 'CUSTOMER',
        });
        expect(slackNotifyInvoiceRequested).toHaveBeenCalledWith(customer.serverRuntime, {
            bookingRequestId,
            bookingRequestOfferId,
            kind: 'COOK_GUEST',
        });
        expect(bookingRequestOfferCookGuestInvoiceRequestedEmailSend).toHaveBeenCalledTimes(1);
        expect(bookingRequestOfferCookGuestInvoiceRequestedEmailSend).toHaveBeenCalledWith(customer.serverRuntime, {
            bookingRequestOfferId,
            cookUserId: cook.user.userId,
            customerUserId: customer.user.userId,
        });
        expect(customer.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: customer.user.userId });
        expect(customer.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: cook.user.userId });
        expect(customer.serverRuntime.publish.adminUpdates).toHaveBeenCalled();
    });

    it('is idempotent when both halves are already requested', async () => {
        const { customer, bookingRequestOfferId } = await seedOffer('TRANSFERRED');
        await userBookingRequestOfferInvoicesRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );
        const [first] = await testDb
            .select({
                customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt,
                cookGuestInvoiceRequestedAt: bookingRequestOffers.cookGuestInvoiceRequestedAt,
            })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        vi.mocked(slackNotifyInvoiceRequested).mockClear();
        vi.mocked(bookingRequestOfferCookGuestInvoiceRequestedEmailSend).mockClear();

        const result = await userBookingRequestOfferInvoicesRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [second] = await testDb
            .select({
                customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt,
                cookGuestInvoiceRequestedAt: bookingRequestOffers.cookGuestInvoiceRequestedAt,
            })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(second?.customerInvoiceRequestedAt?.getTime()).toBe(first?.customerInvoiceRequestedAt?.getTime());
        expect(second?.cookGuestInvoiceRequestedAt?.getTime()).toBe(first?.cookGuestInvoiceRequestedAt?.getTime());
        expect(slackNotifyInvoiceRequested).not.toHaveBeenCalled();
        expect(bookingRequestOfferCookGuestInvoiceRequestedEmailSend).not.toHaveBeenCalled();
    });

    it('requests only the missing cook invoice when the peopleeat PDF already exists', async () => {
        const { customer, cook, bookingRequestOfferId } = await seedOffer('PAYED');
        const upload = await fileUploadCreate(testDb, {
            userId: customer.user.userId,
            filename: 'peopleeat.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });
        await testDb
            .update(bookingRequestOffers)
            .set({ customerInvoiceFileUploadId: upload.fileUploadId })
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        vi.mocked(slackNotifyInvoiceRequested).mockClear();
        vi.mocked(bookingRequestOfferCookGuestInvoiceRequestedEmailSend).mockClear();

        const result = await userBookingRequestOfferInvoicesRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [offer] = await testDb
            .select({
                customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt,
                cookGuestInvoiceRequestedAt: bookingRequestOffers.cookGuestInvoiceRequestedAt,
            })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.customerInvoiceRequestedAt).toBeNull();
        expect(offer?.cookGuestInvoiceRequestedAt).toBeInstanceOf(Date);
        expect(slackNotifyInvoiceRequested).toHaveBeenCalledTimes(1);
        expect(slackNotifyInvoiceRequested).toHaveBeenCalledWith(customer.serverRuntime, {
            bookingRequestId: expect.any(String),
            bookingRequestOfferId,
            kind: 'COOK_GUEST',
        });
        expect(bookingRequestOfferCookGuestInvoiceRequestedEmailSend).toHaveBeenCalledWith(customer.serverRuntime, {
            bookingRequestOfferId,
            cookUserId: cook.user.userId,
            customerUserId: customer.user.userId,
        });
    });

    it('rejects when both invoices are already uploaded', async () => {
        const { customer, cook, bookingRequestOfferId } = await seedOffer('PAYED');
        const peopleeat = await fileUploadCreate(testDb, {
            userId: customer.user.userId,
            filename: 'peopleeat.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });
        const cookGuest = await fileUploadCreate(testDb, {
            userId: cook.user.userId,
            filename: 'cook.pdf',
            mediaType: 'application/pdf',
            bytes: Buffer.from('%PDF'),
        });
        await testDb
            .update(bookingRequestOffers)
            .set({
                customerInvoiceFileUploadId: peopleeat.fileUploadId,
                cookGuestInvoiceFileUploadId: cookGuest.fileUploadId,
            })
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));

        const result = await userBookingRequestOfferInvoicesRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result).toEqual({ success: false });
        expect(slackNotifyInvoiceRequested).not.toHaveBeenCalled();
    });

    it('rejects when the booking invoice address is missing', async () => {
        const { customer, bookingRequestId, bookingRequestOfferId } = await seedOffer('PAYED');
        await testDb.update(bookingRequests).set({ invoiceAddress: null }).where(eq(bookingRequests.bookingRequestId, bookingRequestId));
        vi.mocked(slackNotifyInvoiceRequested).mockClear();

        const result = await userBookingRequestOfferInvoicesRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result).toEqual({ success: false });
        expect(slackNotifyInvoiceRequested).not.toHaveBeenCalled();
    });
});
