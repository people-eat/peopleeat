import { eq } from 'drizzle-orm';

import { idCreate } from '../../shared/idCreate';
import { bookingRequestOfferEvents, bookingRequestOffers, bookingRequests, cooks } from '../db/schema';
import { bookingRequestOfferPaymentIsPaid } from '../domain/bookingRequest';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type {
    GqlSCookMutation,
    GqlSCookMutationBookingRequestOfferInvoiceRequestArgs,
    GqlSMutationResult,
    GqlSSession,
    GqlSUserMutation,
    GqlSUserMutationBookingRequestOfferInvoiceRequestArgs,
} from '../graphql/generated';
import { assertLegalAcceptanceCurrent } from '../guards/assertLegalAcceptanceCurrent';
import { slackNotifyInvoiceRequested } from '../slack/slackNotifyBooking';
import { userActiveStatusAssert } from '../utils/userActiveStatusAssert';

type InvoiceRequestKind = 'COOK' | 'CUSTOMER';

async function bookingRequestOfferInvoiceRequestRun(
    {
        actorUserId,
        bookingRequestOfferId,
        kind,
    }: {
        actorUserId: string;
        bookingRequestOfferId: string;
        kind: InvoiceRequestKind;
    },
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    const requestedAtColumn = kind === 'COOK' ? 'cookInvoiceRequestedAt' : 'customerInvoiceRequestedAt';
    const now = new Date();

    try {
        const [row] = await serverRuntime.db
            .select({
                bookingRequestId: bookingRequestOffers.bookingRequestId,
                cookId: bookingRequestOffers.cookId,
                customerUserId: bookingRequests.userId,
                paymentStatus: bookingRequestOffers.paymentStatus,
                cookInvoiceAddress: cooks.invoiceAddress,
                customerInvoiceAddress: bookingRequests.invoiceAddress,
                cookInvoiceFileUploadId: bookingRequestOffers.cookInvoiceFileUploadId,
                customerInvoiceFileUploadId: bookingRequestOffers.customerInvoiceFileUploadId,
                cookInvoiceRequestedAt: bookingRequestOffers.cookInvoiceRequestedAt,
                customerInvoiceRequestedAt: bookingRequestOffers.customerInvoiceRequestedAt,
            })
            .from(bookingRequestOffers)
            .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
            .innerJoin(cooks, eq(cooks.cookId, bookingRequestOffers.cookId))
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId))
            .limit(1);

        const ownerUserId = kind === 'COOK' ? row?.cookId : row?.customerUserId;
        if (!row || ownerUserId !== actorUserId || !bookingRequestOfferPaymentIsPaid(row.paymentStatus)) {
            return { success: false };
        }

        if (kind === 'COOK' && row.cookInvoiceAddress == null) {
            return { success: false };
        }
        if (kind === 'CUSTOMER' && row.customerInvoiceAddress == null) {
            return { success: false };
        }

        const fileUploadId = kind === 'COOK' ? row.cookInvoiceFileUploadId : row.customerInvoiceFileUploadId;
        if (fileUploadId != null) {
            return { success: false };
        }

        const alreadyRequestedAt = kind === 'COOK' ? row.cookInvoiceRequestedAt : row.customerInvoiceRequestedAt;
        if (alreadyRequestedAt == null) {
            const eventType = kind === 'COOK' ? 'COOK_INVOICE_REQUESTED' : 'USER_CUSTOMER_INVOICE_REQUESTED';
            await serverRuntime.db.transaction(async (transaction) => {
                await transaction
                    .update(bookingRequestOffers)
                    .set({ [requestedAtColumn]: now })
                    .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));
                await transaction.insert(bookingRequestOfferEvents).values({
                    bookingRequestOfferEventId: idCreate(),
                    bookingRequestOfferId,
                    type: eventType,
                    payload: {},
                });
            });

            await slackNotifyInvoiceRequested(serverRuntime, {
                bookingRequestId: row.bookingRequestId,
                bookingRequestOfferId,
                kind,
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

export async function cookBookingRequestOfferInvoiceRequest(
    { cookId }: GqlSCookMutation,
    { bookingRequestOfferId }: GqlSCookMutationBookingRequestOfferInvoiceRequestArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(cookId, requestingSession, serverRuntime);
    return bookingRequestOfferInvoiceRequestRun(
        { actorUserId: cookId, bookingRequestOfferId, kind: 'COOK' },
        requestingSession,
        serverRuntime,
    );
}

export async function userBookingRequestOfferInvoiceRequest(
    { userId }: GqlSUserMutation,
    { bookingRequestOfferId }: GqlSUserMutationBookingRequestOfferInvoiceRequestArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(userId, requestingSession, serverRuntime);
    await userActiveStatusAssert(userId, serverRuntime, 'userBookingRequestOfferInvoiceRequest');
    return bookingRequestOfferInvoiceRequestRun(
        { actorUserId: userId, bookingRequestOfferId, kind: 'CUSTOMER' },
        requestingSession,
        serverRuntime,
    );
}
