import { and, eq, inArray } from 'drizzle-orm';

import { bookingRequestOffers, bookingRequests, fileUploads } from '../db/schema';
import { bookingRequestOfferPaymentIsPaid } from '../domain/bookingRequest';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type {
    GqlSAdminBookingRequestOfferInvoiceKind,
    GqlSAdminMutation,
    GqlSAdminMutationBookingRequestOfferInvoiceFileUploadUpdateArgs,
    GqlSMutationResult,
    GqlSSession,
} from '../graphql/generated';
import { assertLegalAcceptanceCurrent } from '../guards/assertLegalAcceptanceCurrent';
import { bookingRequestOfferInvoiceUploadedEmailSend } from '../utils/bookingRequestLifecycleEmails';
import { fileUploadAssertOwned } from '../utils/fileUploadAssertOwned';
import { fileUploadReferencedByOutboundEmailAttachment, fileUploadReferencedByWhatsAppAttachment } from '../utils/fileUploadContentAccess';

const PDF_MEDIA_TYPES = new Set(['application/pdf']);

export async function adminBookingRequestOfferInvoiceFileUploadUpdate(
    { adminId }: GqlSAdminMutation,
    { bookingRequestOfferId, kind, fileUploadId }: GqlSAdminMutationBookingRequestOfferInvoiceFileUploadUpdateArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(adminId, requestingSession, serverRuntime);

    const { column, owner } = invoiceKindTarget(kind);

    try {
        const [row] = await serverRuntime.db
            .select({
                bookingRequestId: bookingRequestOffers.bookingRequestId,
                paymentStatus: bookingRequestOffers.paymentStatus,
                cookId: bookingRequestOffers.cookId,
                customerUserId: bookingRequests.userId,
                cookInvoiceFileUploadId: bookingRequestOffers.cookInvoiceFileUploadId,
                customerInvoiceFileUploadId: bookingRequestOffers.customerInvoiceFileUploadId,
                cookGuestInvoiceFileUploadId: bookingRequestOffers.cookGuestInvoiceFileUploadId,
            })
            .from(bookingRequestOffers)
            .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
            .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId))
            .limit(1);

        if (!row || !bookingRequestOfferPaymentIsPaid(row.paymentStatus)) {
            return { success: false };
        }

        if (fileUploadId != null) {
            await fileUploadAssertOwned(serverRuntime.db, {
                fileUploadId,
                userId: adminId,
                allowedMediaTypes: PDF_MEDIA_TYPES,
                commandName: 'adminBookingRequestOfferInvoiceFileUploadUpdate',
            });
        }

        const previousFileUploadId =
            kind === 'COOK'
                ? row.cookInvoiceFileUploadId
                : kind === 'CUSTOMER'
                  ? row.customerInvoiceFileUploadId
                  : row.cookGuestInvoiceFileUploadId;
        const ownerUserId = owner === 'cook' ? row.cookId : row.customerUserId;

        await serverRuntime.db.transaction(async (transaction) => {
            await transaction
                .update(bookingRequestOffers)
                .set({ [column]: fileUploadId ?? null })
                .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId));

            if (fileUploadId != null) {
                await transaction
                    .update(fileUploads)
                    .set({ userId: ownerUserId })
                    .where(and(eq(fileUploads.fileUploadId, fileUploadId), eq(fileUploads.userId, adminId)));
            }
        });

        if (previousFileUploadId && previousFileUploadId !== fileUploadId) {
            await invoiceFileObsoleteDelete(serverRuntime, previousFileUploadId);
        }

        if (fileUploadId != null && fileUploadId !== previousFileUploadId) {
            await bookingRequestOfferInvoiceUploadedEmailSend(serverRuntime, {
                bookingRequestId: row.bookingRequestId,
                bookingRequestOfferId,
                kind,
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

function invoiceKindTarget(kind: GqlSAdminBookingRequestOfferInvoiceKind): {
    column: 'cookInvoiceFileUploadId' | 'customerInvoiceFileUploadId' | 'cookGuestInvoiceFileUploadId';
    owner: 'cook' | 'customer';
} {
    switch (kind) {
        case 'COOK':
            return { column: 'cookInvoiceFileUploadId', owner: 'cook' };
        case 'CUSTOMER':
            return { column: 'customerInvoiceFileUploadId', owner: 'customer' };
        case 'COOK_GUEST':
            return { column: 'cookGuestInvoiceFileUploadId', owner: 'cook' };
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
