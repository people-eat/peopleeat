import { eq } from 'drizzle-orm';

import { invoiceAddressAssert, invoiceAddressNormalize } from '../../shared/invoiceAddressNormalize';
import { bookingRequestOffers, bookingRequests } from '../db/schema';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type {
    GqlSMutationResult,
    GqlSSession,
    GqlSUserMutation,
    GqlSUserMutationBookingRequestInvoiceAddressUpdateArgs,
} from '../graphql/generated';
import { assertLegalAcceptanceCurrent } from '../guards/assertLegalAcceptanceCurrent';
import { userActiveStatusAssert } from '../utils/userActiveStatusAssert';
import { userBookingRequestOwnedFindOne } from '../utils/userBookingRequestOwnedFindOne';

/**
 * Persist billing address on an owned booking request. Used when checkout never
 * stored one (out-of-system pay, legacy) before the guest requests an invoice.
 */
export async function userBookingRequestInvoiceAddressUpdate(
    { userId }: GqlSUserMutation,
    { bookingRequestId, invoiceAddress: invoiceAddressInput }: GqlSUserMutationBookingRequestInvoiceAddressUpdateArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(userId, requestingSession, serverRuntime);
    await userActiveStatusAssert(userId, serverRuntime, 'userBookingRequestInvoiceAddressUpdate');

    const invoiceAddress = invoiceAddressNormalize(invoiceAddressInput);
    invoiceAddressAssert(invoiceAddress, 'userBookingRequestInvoiceAddressUpdate');

    try {
        const bookingRequest = await userBookingRequestOwnedFindOne(serverRuntime, userId, bookingRequestId);
        if (!bookingRequest) {
            return { success: false };
        }

        await serverRuntime.stripe.customerUpdate({
            userId,
            firstName: invoiceAddress.firstName,
            lastName: invoiceAddress.lastName,
            address: {
                country: invoiceAddress.country,
                city: invoiceAddress.city,
                postCode: invoiceAddress.postalCode,
                line1: invoiceAddress.line1,
                line2: invoiceAddress.line2 || undefined,
            },
        });

        await serverRuntime.db
            .update(bookingRequests)
            .set({ invoiceAddress })
            .where(eq(bookingRequests.bookingRequestId, bookingRequestId));

        const cookRows = await serverRuntime.db
            .select({ cookId: bookingRequestOffers.cookId })
            .from(bookingRequestOffers)
            .where(eq(bookingRequestOffers.bookingRequestId, bookingRequestId));

        await Promise.all([
            serverRuntime.publish.userUpdates({ userId }),
            ...cookRows.map((row) => serverRuntime.publish.userUpdates({ userId: row.cookId })),
            serverRuntime.publish.adminUpdates(),
        ]);
        return { success: true, referenceId: bookingRequestId };
    } catch (error) {
        serverRuntime.log.error(error, requestingSession);
        throw error;
    }
}
