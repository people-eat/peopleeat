import { eq } from 'drizzle-orm';

import { idCreate } from '../../shared/idCreate';
import { bookingRequestOfferEvents, bookingRequestOffers, bookingRequests } from '../db/schema';
import { bookingRequestOfferPaymentIsPaid } from '../domain/bookingRequest';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type {
    GqlSMutationResult,
    GqlSSession,
    GqlSUserMutation,
    GqlSUserMutationBookingRequestOfferInvoicesRequestArgs,
} from '../graphql/generated';
import { assertLegalAcceptanceCurrent } from '../guards/assertLegalAcceptanceCurrent';
import { slackNotifyInvoiceRequested } from '../slack/slackNotifyBooking';
import { bookingRequestOfferCookGuestInvoiceRequestedEmailSend } from '../utils/bookingRequestLifecycleEmails';
import { userActiveStatusAssert } from '../utils/userActiveStatusAssert';

export async function userBookingRequestOfferInvoicesRequest(
    { userId }: GqlSUserMutation,
    { bookingRequestOfferId }: GqlSUserMutationBookingRequestOfferInvoicesRequestArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(userId, requestingSession, serverRuntime);
    await userActiveStatusAssert(userId, serverRuntime, 'userBookingRequestOfferInvoicesRequest');

    const now = new Date();

    try {
        const [row] = await serverRuntime.db
            .select({
                bookingRequestId: bookingRequestOffers.bookingRequestId,
                cookId: bookingRequestOffers.cookId,
                customerUserId: bookingRequests.userId,
                paymentStatus: bookingRequestOffers.paymentStatus,
                customerInvoiceAddress: bookingRequests.invoiceAddress,
                customerInvoiceFileUploadId: bookingRequestOffers.customerInvoiceFileUploadId,
                cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId,
                customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt,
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

        const requestPeopleeat = row.customerInvoiceFileUploadId == null;
        const requestCookGuest = row.cookGuestInvoiceFileUploadId == null;
        if (!requestPeopleeat && !requestCookGuest) {
            return { success: false };
        }

        const stampPeopleeat = requestPeopleeat && row.customerInvoiceRequestedAt == null;
        const stampCookGuest = requestCookGuest && row.cookGuestInvoiceRequestedAt == null;

        if (stampPeopleeat || stampCookGuest) {
            await serverRuntime.db.transaction(async (transaction) => {
                await transaction
                    .update(bookingRequestOffers)
                    .set({
                        ...(stampPeopleeat ? { customerInvoiceRequestedAt: now } : {}),
                        ...(stampCookGuest ? { cookGuestInvoiceRequestedAt: now } : {}),
                    })
                    .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
                if (stampPeopleeat) {
                    await transaction.insert(bookingRequestOfferEvents).values({
                        bookingRequestOfferEventId: idCreate(),
                        bookingRequestOfferId,
                        type: 'USER_CUSTOMER_INVOICE_REQUESTED',
                        payload: {},
                    });
                }
                if (stampCookGuest) {
                    await transaction.insert(bookingRequestOfferEvents).values({
                        bookingRequestOfferEventId: idCreate(),
                        bookingRequestOfferId,
                        type: 'USER_COOK_GUEST_INVOICE_REQUESTED',
                        payload: {},
                    });
                }
            });

            if (stampPeopleeat) {
                await slackNotifyInvoiceRequested(serverRuntime, {
                    bookingRequestId: row.bookingRequestId,
                    bookingRequestOfferId,
                    kind: 'CUSTOMER',
                });
            }
            if (stampCookGuest) {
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
