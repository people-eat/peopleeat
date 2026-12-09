import { and, desc, eq, inArray } from 'drizzle-orm';

import { bookingRequestOffers, bookingRequests } from '../db/schema';
import { bookingRequestOfferListBucketDerive } from '../domain/bookingRequest';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type { GqlSCook, GqlSCookBookingRequestOffer, GqlSCookBookingRequestOffersArgs, GqlSSession } from '../graphql/generated';
import { cookBookingRequestOfferHydrate } from '../utils/cookBookingRequestOfferHydrate';
import { findManyTake } from '../utils/findManyTake';
import { userLocaleRequire } from '../utils/userLocaleRequire';

const PAID_PAYMENT_STATUSES = ['PAYED', 'TRANSFERRED', 'PAYED_OUT_OF_SYSTEM'] as const;

export async function cookBookingRequestOfferFindMany(
    { cookId }: GqlSCook,
    args: GqlSCookBookingRequestOffersArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSCookBookingRequestOffer[]> {
    try {
        const locale = await userLocaleRequire(serverRuntime, cookId);
        const paid = args.criterion?.paid === true;
        const filters = [eq(bookingRequestOffers.cookId, cookId)];
        if (paid) {
            filters.push(inArray(bookingRequestOffers.paymentStatus, [...PAID_PAYMENT_STATUSES]));
        }
        const rows = await serverRuntime.db
            .select({
                offer: bookingRequestOffers,
                bookingRequest: bookingRequests,
            })
            .from(bookingRequestOffers)
            .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
            .where(and(...filters))
            .orderBy(paid ? desc(bookingRequests.dateTime) : desc(bookingRequestOffers.createdAt))
            .limit(findManyTake(100));

        const offers = await cookBookingRequestOfferHydrate(rows, serverRuntime, locale);
        const bucket = args.criterion?.bucket;
        if (bucket == null) {
            return offers;
        }
        return offers.filter((offer) => bookingRequestOfferListBucketDerive(offer.status) === bucket);
    } catch (error) {
        serverRuntime.log.error(error, requestingSession);
        throw error;
    }
}
