import { and, eq } from 'drizzle-orm';

import { giftCards } from '../db/schema';
import type { ServerRuntime } from '../domain/ServerRuntime';

/**
 * Gift-card PaymentIntent is settling. Keep the row and do not mint a redeem code.
 * `payment_intent.succeeded` finalizes. `payment_failed` returns the row to PREPARED.
 */
export async function giftCardPaymentIntentProcessingApply(paymentIntentId: string, serverRuntime: ServerRuntime): Promise<boolean> {
    const [row] = await serverRuntime.db.select().from(giftCards).where(eq(giftCards.paymentIntentId, paymentIntentId)).limit(1);
    if (!row) {
        return false;
    }
    if (row.paymentStatus === 'PAYED' || row.paymentStatus === 'PROCESSING') {
        return true;
    }

    const [claimed] = await serverRuntime.db
        .update(giftCards)
        .set({ paymentStatus: 'PROCESSING' })
        .where(and(eq(giftCards.giftCardId, row.giftCardId), eq(giftCards.paymentStatus, 'PREPARED')))
        .returning({ giftCardId: giftCards.giftCardId });

    if (!claimed) {
        return true;
    }

    await serverRuntime.publish.sessionUpdates({ sessionId: row.sessionId });
    if (row.buyerUserId) {
        await serverRuntime.publish.userUpdates({ userId: row.buyerUserId });
    }
    await serverRuntime.publish.adminUpdates();
    return true;
}

/** A processing gift-card charge failed. Return the draft so checkout can be tried again. No code was issued. */
export async function giftCardPaymentIntentFailedApply(paymentIntentId: string, serverRuntime: ServerRuntime): Promise<boolean> {
    const [row] = await serverRuntime.db.select().from(giftCards).where(eq(giftCards.paymentIntentId, paymentIntentId)).limit(1);
    if (!row || row.paymentStatus !== 'PROCESSING') {
        return false;
    }

    await serverRuntime.db
        .update(giftCards)
        .set({ paymentStatus: 'PREPARED' })
        .where(and(eq(giftCards.giftCardId, row.giftCardId), eq(giftCards.paymentStatus, 'PROCESSING')));

    await serverRuntime.publish.sessionUpdates({ sessionId: row.sessionId });
    if (row.buyerUserId) {
        await serverRuntime.publish.userUpdates({ userId: row.buyerUserId });
    }
    await serverRuntime.publish.adminUpdates();
    return true;
}
