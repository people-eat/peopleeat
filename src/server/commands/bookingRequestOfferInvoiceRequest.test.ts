import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import { idCreate } from '../../shared/idCreate';
import { bookingRequestOfferEvents, bookingRequestOffers, bookingRequests, cooks } from '../db/schema';
import type { BookingRequestOfferPaymentStatus } from '../domain/bookingRequest';
import { slackNotifyInvoiceRequested } from '../slack/slackNotifyBooking';
import { commandSetup, cookMutationParent, testDb, userMutationParent } from '../test/commandTestUtils';

import { cookBookingRequestOfferInvoiceRequest, userBookingRequestOfferInvoiceRequest } from './bookingRequestOfferInvoiceRequest';

vi.mock('../slack/slackNotifyBooking', () => ({
    slackNotifyInvoiceRequested: vi.fn(async () => {}),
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
    await testDb.insert(cooks).values({
        cookId: cook.user.userId,
        invoiceAddress: {
            companyName: '',
            firstName: 'Cook',
            lastName: 'Chef',
            country: 'DE',
            city: 'Berlin',
            postalCode: '10115',
            line1: 'Street 1',
            line2: '',
        },
    });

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

describe('bookingRequestOfferInvoiceRequest', () => {
    it('records a cook invoice request, notifies Slack, and publishes updates', async () => {
        const { cook, customer, bookingRequestId, bookingRequestOfferId } = await seedOffer('PAYED');
        vi.mocked(slackNotifyInvoiceRequested).mockClear();

        const result = await cookBookingRequestOfferInvoiceRequest(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId },
            cook.requestingSession,
            cook.serverRuntime,
        );

        expect(result).toEqual({ success: true, referenceId: bookingRequestOfferId });
        const [offer] = await testDb
            .select({
                cookInvoiceRequestedAt: bookingRequestOffers.cookInvoiceRequestedAt,
                customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt,
            })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookInvoiceRequestedAt).toBeInstanceOf(Date);
        expect(offer?.customerInvoiceRequestedAt).toBeNull();
        const cookEvents = await testDb
            .select({ type: bookingRequestOfferEvents.type })
            .from(bookingRequestOfferEvents)
            .where(eq(bookingRequestOfferEvents.bookingRequestOfferId, bookingRequestOfferId));
        expect(cookEvents.map((event) => event.type)).toContain('COOK_INVOICE_REQUESTED');
        expect(slackNotifyInvoiceRequested).toHaveBeenCalledWith(cook.serverRuntime, {
            bookingRequestId,
            bookingRequestOfferId,
            kind: 'COOK',
        });
        expect(cook.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: customer.user.userId });
        expect(cook.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: cook.user.userId });
        expect(cook.serverRuntime.publish.adminUpdates).toHaveBeenCalled();
    });

    it('records a guest invoice request', async () => {
        const { customer, bookingRequestId, bookingRequestOfferId } = await seedOffer('TRANSFERRED');
        vi.mocked(slackNotifyInvoiceRequested).mockClear();

        const result = await userBookingRequestOfferInvoiceRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [offer] = await testDb
            .select({ customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.customerInvoiceRequestedAt).toBeInstanceOf(Date);
        const guestEvents = await testDb
            .select({ type: bookingRequestOfferEvents.type })
            .from(bookingRequestOfferEvents)
            .where(eq(bookingRequestOfferEvents.bookingRequestOfferId, bookingRequestOfferId));
        expect(guestEvents.map((event) => event.type)).toContain('USER_CUSTOMER_INVOICE_REQUESTED');
        expect(slackNotifyInvoiceRequested).toHaveBeenCalledWith(customer.serverRuntime, {
            bookingRequestId,
            bookingRequestOfferId,
            kind: 'CUSTOMER',
        });
    });

    it('is idempotent when the same party already requested', async () => {
        const { cook, bookingRequestOfferId } = await seedOffer('PAYED');
        await cookBookingRequestOfferInvoiceRequest(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId },
            cook.requestingSession,
            cook.serverRuntime,
        );
        const [first] = await testDb
            .select({ cookInvoiceRequestedAt: bookingRequestOffers.cookInvoiceRequestedAt })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        vi.mocked(slackNotifyInvoiceRequested).mockClear();

        const result = await cookBookingRequestOfferInvoiceRequest(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId },
            cook.requestingSession,
            cook.serverRuntime,
        );

        expect(result.success).toBe(true);
        const [second] = await testDb
            .select({ cookInvoiceRequestedAt: bookingRequestOffers.cookInvoiceRequestedAt })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(second?.cookInvoiceRequestedAt?.getTime()).toBe(first?.cookInvoiceRequestedAt?.getTime());
        const cookEvents = await testDb
            .select({ type: bookingRequestOfferEvents.type })
            .from(bookingRequestOfferEvents)
            .where(eq(bookingRequestOfferEvents.bookingRequestOfferId, bookingRequestOfferId));
        expect(cookEvents.filter((event) => event.type === 'COOK_INVOICE_REQUESTED')).toHaveLength(1);
        expect(slackNotifyInvoiceRequested).not.toHaveBeenCalled();
    });

    it('rejects a guest request when the booking invoice address is missing', async () => {
        const { customer, bookingRequestId, bookingRequestOfferId } = await seedOffer('PAYED');
        vi.mocked(slackNotifyInvoiceRequested).mockClear();
        await testDb.update(bookingRequests).set({ invoiceAddress: null }).where(eq(bookingRequests.bookingRequestId, bookingRequestId));

        const result = await userBookingRequestOfferInvoiceRequest(
            userMutationParent(customer.user.userId),
            { bookingRequestOfferId },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result).toEqual({ success: false });
        const [offer] = await testDb
            .select({ customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.customerInvoiceRequestedAt).toBeNull();
        expect(slackNotifyInvoiceRequested).not.toHaveBeenCalled();
    });

    it('rejects a cook request when the invoice address is missing', async () => {
        const { cook, bookingRequestOfferId } = await seedOffer('PAYED');
        vi.mocked(slackNotifyInvoiceRequested).mockClear();
        await testDb.update(cooks).set({ invoiceAddress: null }).where(eq(cooks.cookId, cook.user.userId));

        const result = await cookBookingRequestOfferInvoiceRequest(
            cookMutationParent(cook.user.userId),
            { bookingRequestOfferId },
            cook.requestingSession,
            cook.serverRuntime,
        );

        expect(result).toEqual({ success: false });
        const [offer] = await testDb
            .select({ cookInvoiceRequestedAt: bookingRequestOffers.cookInvoiceRequestedAt })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
        expect(offer?.cookInvoiceRequestedAt).toBeNull();
        expect(slackNotifyInvoiceRequested).not.toHaveBeenCalled();
    });

    it('rejects unpaid offers and foreign actors', async () => {
        const unpaid = await seedOffer('EMPTY');
        const paid = await seedOffer('PAYED');

        expect(
            await cookBookingRequestOfferInvoiceRequest(
                cookMutationParent(unpaid.cook.user.userId),
                { bookingRequestOfferId: unpaid.bookingRequestOfferId },
                unpaid.cook.requestingSession,
                unpaid.cook.serverRuntime,
            ),
        ).toEqual({ success: false });

        expect(
            await cookBookingRequestOfferInvoiceRequest(
                cookMutationParent(unpaid.cook.user.userId),
                { bookingRequestOfferId: paid.bookingRequestOfferId },
                unpaid.cook.requestingSession,
                unpaid.cook.serverRuntime,
            ),
        ).toEqual({ success: false });
    });
});
