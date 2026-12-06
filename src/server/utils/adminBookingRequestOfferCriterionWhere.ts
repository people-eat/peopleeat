import type { SQL } from 'drizzle-orm';
import { and, gt, ilike, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';

import { bookingRequestOffers, bookingRequests } from '../db/schema';
import type { GqlSAdminBookingRequestOfferCriterion } from '../graphql/generated';

import { likeContainsPattern } from './likeContainsPattern';

const PAID_PAYMENT_STATUSES = ['PAYED', 'TRANSFERRED', 'PAYED_OUT_OF_SYSTEM'] as const;

/** Cook and/or guest asked for a peopleeat invoice that is not uploaded yet. */
function adminBookingRequestOfferInvoiceRequestPendingWhere(): SQL {
    return or(
        and(isNotNull(bookingRequestOffers.cookInvoiceRequestedAt), isNull(bookingRequestOffers.cookInvoiceFileUploadId)),
        and(isNotNull(bookingRequestOffers.customerInvoiceRequestedAt), isNull(bookingRequestOffers.customerInvoiceFileUploadId)),
    )!;
}

/** Paid offer still missing the cook and/or guest peopleeat invoice PDF. */
function adminBookingRequestOfferMissingInvoiceWhere(): SQL {
    return and(
        inArray(bookingRequestOffers.paymentStatus, [...PAID_PAYMENT_STATUSES]),
        or(isNull(bookingRequestOffers.cookInvoiceFileUploadId), isNull(bookingRequestOffers.customerInvoiceFileUploadId)),
    )!;
}

/** Oldest pending invoice request first (cook or guest, whichever is still missing). */
export function adminBookingRequestOfferInvoiceRequestPendingOrderBy(): SQL {
    return sql`LEAST(
        CASE WHEN ${bookingRequestOffers.cookInvoiceFileUploadId} IS NULL THEN ${bookingRequestOffers.cookInvoiceRequestedAt} END,
        CASE WHEN ${bookingRequestOffers.customerInvoiceFileUploadId} IS NULL THEN ${bookingRequestOffers.customerInvoiceRequestedAt} END
    ) ASC NULLS LAST`;
}

/** Oldest paid event first so ops can work through historical missing invoices. */
export function adminBookingRequestOfferMissingInvoiceOrderBy(): SQL {
    return sql`${bookingRequests.dateTime} ASC`;
}

/** Shared `WHERE` for `adminBookingRequestOfferFindMany` / `adminBookingRequestOfferCounts`. */
export function adminBookingRequestOfferCriterionWhere(
    criterion: Pick<
        GqlSAdminBookingRequestOfferCriterion,
        | 'searchText'
        | 'cookIds'
        | 'paymentStatuses'
        | 'plannedPayoutDateTimeTo'
        | 'hasAdminChatReviewPending'
        | 'hasInvoiceRequestPending'
        | 'hasMissingInvoice'
    >,
): SQL | undefined {
    const parts: SQL[] = [];

    if (criterion.cookIds && criterion.cookIds.length > 0) {
        parts.push(inArray(bookingRequestOffers.cookId, criterion.cookIds));
    }

    if (criterion.paymentStatuses && criterion.paymentStatuses.length > 0) {
        parts.push(inArray(bookingRequestOffers.paymentStatus, criterion.paymentStatuses));
    }

    if (criterion.plannedPayoutDateTimeTo != null) {
        parts.push(
            and(
                isNotNull(bookingRequestOffers.plannedPayoutDateTime),
                lte(bookingRequestOffers.plannedPayoutDateTime, criterion.plannedPayoutDateTimeTo),
            )!,
        );
    }

    if (criterion.hasAdminChatReviewPending === true) {
        parts.push(gt(bookingRequestOffers.adminChatReviewPendingCount, 0));
    } else if (criterion.hasAdminChatReviewPending === false) {
        parts.push(lte(bookingRequestOffers.adminChatReviewPendingCount, 0));
    }

    if (criterion.hasInvoiceRequestPending === true) {
        parts.push(adminBookingRequestOfferInvoiceRequestPendingWhere());
    } else if (criterion.hasInvoiceRequestPending === false) {
        parts.push(
            and(
                or(isNull(bookingRequestOffers.cookInvoiceRequestedAt), isNotNull(bookingRequestOffers.cookInvoiceFileUploadId)),
                or(isNull(bookingRequestOffers.customerInvoiceRequestedAt), isNotNull(bookingRequestOffers.customerInvoiceFileUploadId)),
            )!,
        );
    }

    if (criterion.hasMissingInvoice === true) {
        parts.push(adminBookingRequestOfferMissingInvoiceWhere());
    }

    const pattern = likeContainsPattern(criterion.searchText);
    if (pattern) {
        // cookId / bookingRequestId are UUIDs — allow exact-ish contains search via cast text.
        parts.push(or(ilike(bookingRequestOffers.cookId, pattern), ilike(bookingRequestOffers.bookingRequestId, pattern))!);
    }

    if (parts.length === 0) return undefined;
    if (parts.length === 1) return parts[0];
    return and(...parts);
}
