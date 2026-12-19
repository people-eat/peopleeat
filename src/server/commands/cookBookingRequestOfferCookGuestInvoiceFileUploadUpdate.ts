import { eq, inArray } from 'drizzle-orm';

import { bookingRequestOffers, bookingRequests, fileUploads } from '../db/schema';
import { bookingRequestOfferPaymentIsPaid } from '../domain/bookingRequest';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type {
    GqlSCookMutation,
    GqlSCookMutationBookingRequestOfferCookGuestInvoiceFileUploadUpdateArgs,
    GqlSMutationResult,
    GqlSSession,
} from '../graphql/generated';
import { assertLegalAcceptanceCurrent } from '../guards/assertLegalAcceptanceCurrent';
import { bookingRequestOfferInvoiceUploadedEmailSend } from '../utils/bookingRequestLifecycleEmails';
import { fileUploadAssertOwned } from '../utils/fileUploadAssertOwned';
import { fileUploadReferencedByOutboundEmailAttachment, fileUploadReferencedByWhatsAppAttachment } from '../utils/fileUploadContentAccess';

const PDF_MEDIA_TYPES = new Set(['application/pdf']);

export async function cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate(
    { cookId }: GqlSCookMutation,
    { bookingRequestOfferId, fileUploadId }: GqlSCookMutationBookingRequestOfferCookGuestInvoiceFileUploadUpdateArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(cookId, requestingSession, serverRuntime);

    try {
        const [row] = await serverRuntime.db
            .select({
                bookingRequestId: bookingRequestOffers.bookingRequestId,
                paymentStatus: bookingRequestOffers.paymentStatus,
                cookId: bookingRequestOffers.cookId,
                customerUserId: bookingRequests.userId,
                cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId,
            })
            .from(bookingRequestOffers)
            .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId))
            .limit(1);

        if (!row || row.cookId !== cookId || !bookingRequestOfferPaymentIsPaid(row.paymentStatus)) {
            return { success: false };
        }

        await fileUploadAssertOwned(serverRuntime.db, {
            fileUploadId,
            userId: cookId,
            allowedMediaTypes: PDF_MEDIA_TYPES,
            commandName: 'cookBookingRequestOfferCookGuestInvoiceFileUploadUpdate',
        });

        const previousFileUploadId = row.cookGuestInvoiceFileUploadId;

        await serverRuntime.db
            .update(bookingRequestOffers)
            .set({ cookGuestInvoiceFileUploadId: fileUploadId })
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));

        if (previousFileUploadId && previousFileUploadId !== fileUploadId) {
            await invoiceFileObsoleteDelete(serverRuntime, previousFileUploadId);
        }

        if (previousFileUploadId !== fileUploadId) {
            await bookingRequestOfferInvoiceUploadedEmailSend(serverRuntime, {
                bookingRequestId: row.bookingRequestId,
                bookingRequestOfferId,
                kind: 'COOK_GUEST',
                customerUserId: row.customerUserId,
                cookUserId: row.cookId,
                previousFileUploadId,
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

async function invoiceFileObsoleteDelete(serverRuntime: ServerRuntime, fileUploadId: string): Promise<void> {
    const [keptByEmail, keptByWhatsApp] = await Promise.all([
        fileUploadReferencedByOutboundEmailAttachment(serverRuntime.db, fileUploadId),
        fileUploadReferencedByWhatsAppAttachment(serverRuntime.db, fileUploadId),
    ]);
    if (keptByEmail || keptByWhatsApp) {
        return;
    }
    await serverRuntime.db.delete(fileUploads).where(inArray(fileUploads.fileUploadId, [fileUploadId]));
}
