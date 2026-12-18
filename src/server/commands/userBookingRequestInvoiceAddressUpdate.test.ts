import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import { idCreate } from '../../shared/idCreate';
import { bookingRequestOffers, bookingRequests, cooks } from '../db/schema';
import { commandSetup, testDb, userMutationParent } from '../test/commandTestUtils';

import { userBookingRequestInvoiceAddressUpdate } from './userBookingRequestInvoiceAddressUpdate';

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

const invoiceAddress = {
    companyName: '',
    email: '',
    firstName: 'Customer',
    lastName: 'Guest',
    country: 'DE',
    city: 'Berlin',
    postalCode: '10115',
    line1: 'Billing 1',
    line2: '',
};

async function seedRequest() {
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
        paymentStatus: 'PAYED_OUT_OF_SYSTEM',
        paymentDateTime: new Date('2026-06-01T16:00:00.000Z'),
    });

    return { customer, cook, bookingRequestId };
}

describe('userBookingRequestInvoiceAddressUpdate', () => {
    it('stores the address, updates Stripe, and publishes', async () => {
        const { customer, cook, bookingRequestId } = await seedRequest();
        vi.mocked(customer.serverRuntime.stripe.customerUpdate).mockResolvedValue(undefined);
        vi.mocked(customer.serverRuntime.publish.userUpdates).mockClear();
        vi.mocked(customer.serverRuntime.publish.adminUpdates).mockClear();

        const result = await userBookingRequestInvoiceAddressUpdate(
            userMutationParent(customer.user.userId),
            { bookingRequestId, invoiceAddress },
            customer.requestingSession,
            customer.serverRuntime,
        );

        expect(result).toEqual({ success: true, referenceId: bookingRequestId });
        const [request] = await testDb
            .select({ invoiceAddress: bookingRequests.invoiceAddress })
            .from(bookingRequests)
            .where(eq(bookingRequests.bookingRequestId, bookingRequestId));
        expect(request?.invoiceAddress).toMatchObject({
            firstName: 'Customer',
            lastName: 'Guest',
            country: 'DE',
            city: 'Berlin',
            postalCode: '10115',
            line1: 'Billing 1',
            email: null,
        });
        expect(customer.serverRuntime.stripe.customerUpdate).toHaveBeenCalledWith({
            userId: customer.user.userId,
            firstName: 'Customer',
            lastName: 'Guest',
            address: {
                country: 'DE',
                city: 'Berlin',
                postCode: '10115',
                line1: 'Billing 1',
                line2: undefined,
            },
        });
        expect(customer.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: customer.user.userId });
        expect(customer.serverRuntime.publish.userUpdates).toHaveBeenCalledWith({ userId: cook.user.userId });
        expect(customer.serverRuntime.publish.adminUpdates).toHaveBeenCalled();
    });

    it('rejects a foreign booking request', async () => {
        const owned = await seedRequest();
        const other = await commandSetup.withUser({ firstName: 'Other', lastName: 'Guest' });
        vi.mocked(other.serverRuntime.stripe.customerUpdate).mockResolvedValue(undefined);

        const result = await userBookingRequestInvoiceAddressUpdate(
            userMutationParent(other.user.userId),
            { bookingRequestId: owned.bookingRequestId, invoiceAddress },
            other.requestingSession,
            other.serverRuntime,
        );

        expect(result).toEqual({ success: false });
        expect(other.serverRuntime.stripe.customerUpdate).not.toHaveBeenCalled();
    });

    it('rejects an incomplete address', async () => {
        const { customer, bookingRequestId } = await seedRequest();

        await expect(
            userBookingRequestInvoiceAddressUpdate(
                userMutationParent(customer.user.userId),
                { bookingRequestId, invoiceAddress: { ...invoiceAddress, city: '', country: 'Deutschland' } },
                customer.requestingSession,
                customer.serverRuntime,
            ),
        ).rejects.toThrow(/invoice address incomplete|invoice country must be ISO alpha-2/);
    });

    it('rejects a company name without invoice email', async () => {
        const { customer, bookingRequestId } = await seedRequest();

        await expect(
            userBookingRequestInvoiceAddressUpdate(
                userMutationParent(customer.user.userId),
                { bookingRequestId, invoiceAddress: { ...invoiceAddress, companyName: 'Acme GmbH' } },
                customer.requestingSession,
                customer.serverRuntime,
            ),
        ).rejects.toThrow('invoice email required when company name is set');
    });
});
