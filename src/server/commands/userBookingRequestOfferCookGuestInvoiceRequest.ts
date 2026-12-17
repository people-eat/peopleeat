import { eq } from 'drizzle-orm';

import { idCreate } from '../../shared/idCreate';
import { bookingRequestOfferEvents, bookingRequestOffers, bookingRequests } from '../db/schema';
import { bookingRequestOfferPaymentIsPaid } from '../domain/bookingRequest';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type {
    GqlSMutationResult,
    GqlSSession,
    GqlSUserMutation,
    GqlSUserMutationBookingRequestOfferCookGuestInvoiceRequestArgs,
} from '../graphql/generated';
import { assertLegalAcceptanceCurrent } from '../guards/assertLegalAcceptanceCurrent';
import { slackNotifyInvoiceRequested } from '../slack/slackNotifyBooking';
import { bookingRequestOfferCookGuestInvoiceRequestedEmailSend } from '../utils/bookingRequestLifecycleEmails';
import { userActiveStatusAssert } from '../utils/userActiveStatusAssert';

export async function userBookingRequestOfferCookGuestInvoiceRequest(
    { userId }: GqlSUserMutation,
    { bookingRequestOfferId }: GqlSUserMutationBookingRequestOfferCookGuestInvoiceRequestArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(userId, requestingSession, serverRuntime);
    await userActiveStatusAssert(userId, serverRuntime, 'userBookingRequestOfferCookGuestInvoiceRequest');

    const now = new Date();

    try {
        const [row] = await serverRuntime.db
            .select({
                bookingRequestId: bookingRequestOffers.bookingRequestId,
                cookId: bookingRequestOffers.cookId,
                customerUserId: bookingRequests.userId,
                paymentStatus: bookingRequestOffers.paymentStatus,
                customerInvoiceAddress: bookingRequests.invoiceAddress,
                cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId,
                cookGuestInvoiceRequestedAt: bookingRequestOffers.cookGuestInvoiceRequestedAt,
            })
            .from(bookingRequestOffers)
            .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId))
            .limit(1);

        if (!row || row.customerUserId !== userId || !bookingRequestOfferPaymentIsPaid(row.paymentStatus)) {
            return { success: false };
        }

        if (row.customerInvoiceAddress == null) {
            return { success: false };
        }

        if (row.cookGuestInvoiceFileUploadId != null) {
            return { success: false };
        }

        if (row.cookGuestInvoiceRequestedAt == null) {
            await serverRuntime.db.transaction(async (transaction) => {
                await transaction
                    .update(bookingRequestOffers)
                    .set({ cookGuestInvoiceRequestedAt: now })
                    .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
                await transaction.insert(bookingRequestOfferEvents).values({
                    bookingRequestOfferEventId: idCreate(),
                    bookingRequestOfferId,
                    type: 'USER_COOK_GUEST_INVOICE_REQUESTED',
                    payload: {},
                });
            });

            await slackNotifyInvoiceRequested(serverRuntime, {
                bookingRequestId: row.bookingRequestId,
                bookingRequestOfferId,
                kind: 'COOK_GUEST',
            });
            await bookingRequestOfferCookGuestInvoiceRequestedEmailSend(serverRuntime, {
                bookingRequestOfferId,
                cookUserId: row.cookId,
                customerUserId: row.customerUserId,
            });
        }

        await Promise.all([
            serverRuntime.publish.userUpdates({ userId: row.customerUserId }),
            serverRuntime.publish.userUpdates({ userId: row.cookId }),
            serverRuntime.publish.adminUpdates(),
        ]);
        return { success: true, referenceId: bookingRequestOfferId };
    } catch (error) {
        serverRuntime.log.error(error, requestingSession);
        throw error;
    }
}
