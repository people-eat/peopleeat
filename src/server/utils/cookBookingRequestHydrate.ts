import { inArray } from 'drizzle-orm';

import { geoDistance } from '../../shared/geoDistance';
import type { BookingRequest, BookingRequestCook, Cook } from '../db/schema';
import { bookingRequestParticipants, promoCodes } from '../db/schema';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type { GqlSCookBookingRequest } from '../graphql/generated';
import { toGqlBookingRequestCookMenuEvaluation } from '../mappers/toGqlBookingRequestCookMenuEvaluation';
import { toGqlBookingRequestRequestedMenu } from '../mappers/toGqlBookingRequestRequestedMenu';
import { toGqlCookBookingRequest } from '../mappers/toGqlCookBookingRequest';

import { bookingRequestKitchenDetailsPhotosByRequestIdFind } from './bookingRequestKitchenDetailsPhotosHydrate';
import { publicUsersByIdFindMany } from './publicUserHydrate';

type CookBookingRequestVisibleRow = {
    bookingRequest: BookingRequest;
    details: BookingRequestCook | null;
};

/** Batch-load nested cook booking-request fields (participants, public user, travel estimates). */
export async function cookBookingRequestHydrate(
    cook: Cook,
    visible: CookBookingRequestVisibleRow[],
    serverRuntime: ServerRuntime,
): Promise<GqlSCookBookingRequest[]> {
    if (visible.length === 0) return [];

    const bookingRequestIds = visible.map((row) => row.bookingRequest.bookingRequestId);
    const promoCodeIds = [...new Set(visible.map((row) => row.bookingRequest.promoCodeId).filter((id): id is string => id != null))];

    const [participants, promoRows, kitchenDetailsPhotosByRequestId] = await Promise.all([
        serverRuntime.db
            .select()
            .from(bookingRequestParticipants)
            .where(inArray(bookingRequestParticipants.bookingRequestId, bookingRequestIds)),
        promoCodeIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db
                  .select({
                      promoCodeId: promoCodes.promoCodeId,
                      minimumTotalAmountCustomerCents: promoCodes.minimumTotalAmountCustomerCents,
                  })
                  .from(promoCodes)
                  .where(inArray(promoCodes.promoCodeId, promoCodeIds)),
        bookingRequestKitchenDetailsPhotosByRequestIdFind(serverRuntime, bookingRequestIds),
    ]);

    const participantsByRequest = new Map<string, typeof participants>();
    for (const participant of participants) {
        const list = participantsByRequest.get(participant.bookingRequestId) ?? [];
        list.push(participant);
        participantsByRequest.set(participant.bookingRequestId, list);
    }

    const promoMinById = new Map(promoRows.map((row) => [row.promoCodeId, row.minimumTotalAmountCustomerCents ?? null] as const));

    const { byId: publicUsers, localeById: customerLocales } = await publicUsersByIdFindMany(
        serverRuntime.db,
        visible.map((row) => row.bookingRequest.userId),
    );

    return visible.flatMap(({ bookingRequest, details }) => {
        const user = publicUsers.get(bookingRequest.userId);
        if (!user) return [];
        const customerLocale = customerLocales.get(bookingRequest.userId);
        if (customerLocale == null) {
            throw new Error(`cookBookingRequestHydrate: locale missing for user ${bookingRequest.userId}`);
        }

        const origin = cook.exactTravelOriginAddress;
        const event = bookingRequest.exactEventAddress;
        // Prefer Routes distance stamped on BookingRequestCooks (first open / offer create).
        // Haversine fallback for pool list / not-yet-opened rows (avoids Routes API cost).
        const estimatedTravelDistanceKm = origin
            ? (details?.travelDistanceKm ??
              geoDistance(
                  { latitude: origin.latitude, longitude: origin.longitude },
                  { latitude: event.latitude, longitude: event.longitude },
              ))
            : null;
        const estimatedTravelExpensesCents =
            estimatedTravelDistanceKm != null ? Math.round(estimatedTravelDistanceKm * cook.travelExpensesAmount * 2) : null;

        return [
            toGqlCookBookingRequest({
                bookingRequest,
                participants: participantsByRequest.get(bookingRequest.bookingRequestId) ?? [],
                offers: [],
                customerLocale,
                defaultOfferMessage: cook.defaultOfferMessage,
                user,
                estimatedTravelDistanceKm,
                estimatedTravelExpensesCents,
                promoMinimumTotalAmountCustomerCents: bookingRequest.promoCodeId
                    ? (promoMinById.get(bookingRequest.promoCodeId) ?? null)
                    : null,
                cookPoolDetails: details
                    ? {
                          declinedAt: details.declinedAt ?? null,
                          declinationReason: details.declinationReason ?? null,
                          notifiedAt: details.notifiedAt ?? null,
                          firstOpenedAt: details.firstOpenedAt ?? null,
                          menuEvaluationLoading: details.menuEvaluationLoading,
                          menuEvaluation: details.menuEvaluation ? toGqlBookingRequestCookMenuEvaluation(details.menuEvaluation) : null,
                      }
                    : null,
                kitchenDetailsPhotos: kitchenDetailsPhotosByRequestId.get(bookingRequest.bookingRequestId) ?? [],
                cookId: cook.cookId,
                requestedMenu: details?.requestedMenu ? toGqlBookingRequestRequestedMenu(details.requestedMenu) : null,
            }),
        ];
    });
}
