import { and, eq, inArray, or, sql } from 'drizzle-orm';

import { bookingRequestOffers, bookingRequests } from '../db/schema';
import type { ServerRuntime } from '../domain/ServerRuntime';

const LEAVE_UNCHANGED = ['PAYED', 'PAYED_OUT_OF_SYSTEM', 'TRANSFERRED', 'SETUP', 'PROCESSING'] as const;

/**
 * `payment_intent.processing`: the charge is in flight (SEPA and similar).
 * Record PROCESSING and do not confirm the booking or send the receipt.
 * `payment_intent.succeeded` later advances to PAYED. `payment_failed` can still mark FAILED.
 */
export async function bookingRequestOfferPaymentIntentProcessingApply(
    paymentIntentId: string,
    serverRuntime: ServerRuntime,
): Promise<boolean> {
    const [row] = await serverRuntime.db
        .select({
            offer: bookingRequestOffers,
            customerUserId: bookingRequests.userId,
        })
        .from(bookingRequestOffers)
        .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
        .where(
            or(
                sql`${bookingRequestOffers.paymentData}->>'paymentIntentId' = ${paymentIntentId}`,
                sql`${bookingRequestOffers.paymentData}->'pendingDeltaPayment'->>'paymentIntentId' = ${paymentIntentId}`,
            ),
        )
        .limit(1);

    if (!row) {
        return false;
    }

    const pendingDelta =
        row.offer.paymentData && 'pendingDeltaPayment' in row.offer.paymentData ? row.offer.paymentData.pendingDeltaPayment : undefined;
    if (pendingDelta?.paymentIntentId === paymentIntentId) {
        return true;
    }

    if ((LEAVE_UNCHANGED as readonly string[]).includes(row.offer.paymentStatus)) {
        return true;
    }

    const [claimed] = await serverRuntime.db
        .update(bookingRequestOffers)
        .set({ paymentStatus: 'PROCESSING' })
        .where(
            and(
                eq(bookingRequestOffers.bookingRequestOfferId, row.offer.bookingRequestOfferId),
                inArray(bookingRequestOffers.paymentStatus, ['EMPTY', 'FAILED']),
            ),
        )
        .returning({ bookingRequestOfferId: bookingRequestOffers.bookingRequestOfferId });

    if (!claimed) {
        return true;
    }

    await Promise.all([
        serverRuntime.publish.userUpdates({ userId: row.customerUserId }),
        serverRuntime.publish.userUpdates({ userId: row.offer.cookId }),
        serverRuntime.publish.adminUpdates(),
    ]);

    return true;
}
