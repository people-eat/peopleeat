import { desc, eq } from 'drizzle-orm';

import { bookingRequestOffers, cooks } from '../db/schema';
import { cookStripeStatusDerive } from '../domain/cook';
import { cookAttentionDerive } from '../domain/cookAttention';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type { GqlSCook, GqlSCookAttentionItem, GqlSSession } from '../graphql/generated';
import { cookBookingRequestPoolRowsFind } from '../utils/cookBookingRequestPoolRowsFind';

import { cookCallSlotBookingsFindMany } from './cookCallSlotBookingsFindMany';

const UPCOMING_CALL_WINDOW_DAYS = 14;

export async function cookAttentionFindMany(
    parent: GqlSCook,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSCookAttentionItem[]> {
    try {
        const from = new Date();
        const to = new Date(from);
        to.setDate(to.getDate() + UPCOMING_CALL_WINDOW_DAYS);

        const [[cook], offers, upcomingCalls] = await Promise.all([
            serverRuntime.db.select().from(cooks).where(eq(cooks.cookId, parent.cookId)).limit(1),
            serverRuntime.db
                .select({
                    bookingRequestOfferId: bookingRequestOffers.bookingRequestOfferId,
                    cookUnreadNotificationCount: bookingRequestOffers.cookUnreadNotificationCount,
                    cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId,
                    cookGuestInvoiceRequestedAt: bookingRequestOffers.cookGuestInvoiceRequestedAt,
                })
                .from(bookingRequestOffers)
                .where(eq(bookingRequestOffers.cookId, parent.cookId))
                .orderBy(desc(bookingRequestOffers.createdAt)),
            cookCallSlotBookingsFindMany(parent, { criterion: { from, to } }, requestingSession, serverRuntime),
        ]);
        if (!cook) {
            return [];
        }

        const poolRows = await cookBookingRequestPoolRowsFind(cook, { onlyDeclined: false }, serverRuntime);
        const directRequests = poolRows
            .filter((row) => row.bookingRequest.requestedCookId === cook.cookId)
            .map((row) => ({ bookingRequestId: row.bookingRequest.bookingRequestId }));

        const nextCall = upcomingCalls[0];
        const pendingGuestInvoices = offers
            .filter((offer) => offer.cookGuestInvoiceRequestedAt != null && offer.cookGuestInvoiceFileUploadId == null)
            .sort((a, b) => (a.cookGuestInvoiceRequestedAt?.getTime() ?? 0) - (b.cookGuestInvoiceRequestedAt?.getTime() ?? 0))
            .map((offer) => ({ bookingRequestOfferId: offer.bookingRequestOfferId }));
        return cookAttentionDerive({
            isApprovedByAdmin: cook.isApprovedByAdmin,
            stripeStatus: cookStripeStatusDerive(cook),
            offers,
            directRequests,
            nextCall: nextCall
                ? {
                      bookingRequestOfferId: nextCall.bookingRequestOfferId,
                      startAt: nextCall.startAt,
                      customerDisplay: nextCall.customer.display,
                  }
                : null,
            pendingGuestInvoices,
        });
    } catch (error) {
        serverRuntime.log.error(error, requestingSession);
        throw error;
    }
}
