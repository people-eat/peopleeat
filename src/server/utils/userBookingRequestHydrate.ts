import { asc, inArray } from 'drizzle-orm';

import { bookingRequestOfferAddonLineAmountCents } from '../../shared/bookingRequestOfferAddonPrice';
import { bookingRequestPaidParticipants } from '../../shared/bookingRequestOfferPriceGuidance';
import type { Locale } from '../../shared/locale';
import { DEFAULT_TIME_ZONE } from '../../shared/timeZone';
import type { BookingRequest } from '../db/schema';
import {
    bookingRequestCooks,
    bookingRequestOffers,
    bookingRequestParticipants,
    cookCallSlotBookings,
    cookOfferAddons,
    giftCards,
    menus,
    promoCodes,
    users,
} from '../db/schema';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type { GqlSUserBookingRequest } from '../graphql/generated';
import { toGqlBookingRequestRequestedMenu } from '../mappers/toGqlBookingRequestRequestedMenu';
import { toGqlPublicCookOfferAddon } from '../mappers/toGqlCookOfferAddon';
import { toGqlUserBookingRequest } from '../mappers/toGqlUserBookingRequest';
import { toGqlUserBookingRequestOffer } from '../mappers/toGqlUserBookingRequestOffer';

import { bookingRequestKitchenDetailsPhotosByRequestIdFind } from './bookingRequestKitchenDetailsPhotosHydrate';
import { publicCookMenusWithCourses } from './cookMenuHydrate';
import { publicCooksByIdFindMany } from './publicCookHydrate';
import { userTimeZonesByIdFindMany } from './publicUserHydrate';

/** Batch-load nested user booking-request fields (participants, offers, call bookings, cooks, menus, discounts). */
export async function userBookingRequestHydrate(
    rows: BookingRequest[],
    serverRuntime: ServerRuntime,
    locale: Locale,
): Promise<GqlSUserBookingRequest[]> {
    if (rows.length === 0) return [];

    const bookingRequestIds = rows.map((row) => row.bookingRequestId);
    const promoCodeIds = [...new Set(rows.map((row) => row.promoCodeId).filter((id): id is string => id != null))];
    const giftCardIds = [...new Set(rows.map((row) => row.giftCardId).filter((id): id is string => id != null))];

    const [participants, offers, promoCodeRows, giftCardRows, kitchenDetailsPhotosByRequestId] = await Promise.all([
        serverRuntime.db
            .select()
            .from(bookingRequestParticipants)
            .where(inArray(bookingRequestParticipants.bookingRequestId, bookingRequestIds)),
        serverRuntime.db.select().from(bookingRequestOffers).where(inArray(bookingRequestOffers.bookingRequestId, bookingRequestIds)),
        promoCodeIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db.select().from(promoCodes).where(inArray(promoCodes.promoCodeId, promoCodeIds)),
        giftCardIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db.select().from(giftCards).where(inArray(giftCards.giftCardId, giftCardIds)),
        bookingRequestKitchenDetailsPhotosByRequestIdFind(serverRuntime, bookingRequestIds),
    ]);

    const promoById = new Map(promoCodeRows.map((row) => [row.promoCodeId, row]));
    const giftById = new Map(giftCardRows.map((row) => [row.giftCardId, row]));

    const participantsByRequest = new Map<string, typeof participants>();
    for (const participant of participants) {
        const list = participantsByRequest.get(participant.bookingRequestId) ?? [];
        list.push(participant);
        participantsByRequest.set(participant.bookingRequestId, list);
    }

    const offersByRequest = new Map<string, typeof offers>();
    for (const offer of offers) {
        const list = offersByRequest.get(offer.bookingRequestId) ?? [];
        list.push(offer);
        offersByRequest.set(offer.bookingRequestId, list);
    }

    const requestedCookIds = [...new Set(rows.map((row) => row.requestedCookId).filter((id): id is string => id != null))];
    const cookIds = [...new Set([...offers.map((offer) => offer.cookId), ...requestedCookIds])];
    const [cooksById, cookTimeZoneById, requestedCookUsers, requestedCookAffinity] = await Promise.all([
        publicCooksByIdFindMany(serverRuntime.db, cookIds),
        userTimeZonesByIdFindMany(serverRuntime.db, cookIds),
        requestedCookIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db
                  .select({ userId: users.userId, status: users.status })
                  .from(users)
                  .where(inArray(users.userId, requestedCookIds)),
        requestedCookIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db
                  .select({
                      bookingRequestId: bookingRequestCooks.bookingRequestId,
                      cookId: bookingRequestCooks.cookId,
                      declinedAt: bookingRequestCooks.declinedAt,
                      requestedMenu: bookingRequestCooks.requestedMenu,
                  })
                  .from(bookingRequestCooks)
                  .where(inArray(bookingRequestCooks.bookingRequestId, bookingRequestIds)),
    ]);
    const requestedCookStatusById = new Map(requestedCookUsers.map((row) => [row.userId, row.status]));
    const declinedByRequestAndCook = new Set(
        requestedCookAffinity.filter((row) => row.declinedAt != null).map((row) => `${row.bookingRequestId}:${row.cookId}`),
    );

    const offerIds = offers.map((offer) => offer.bookingRequestOfferId);
    const [callBookingRows, suggestedMenuRows, offerAddonRows] = await Promise.all([
        offerIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db
                  .select()
                  .from(cookCallSlotBookings)
                  .where(inArray(cookCallSlotBookings.bookingRequestOfferId, offerIds))
                  .orderBy(asc(cookCallSlotBookings.startAt)),
        offerIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db.select().from(menus).where(inArray(menus.bookingRequestOfferId, offerIds)),
        offerIds.length === 0
            ? Promise.resolve([])
            : serverRuntime.db.select().from(cookOfferAddons).where(inArray(cookOfferAddons.bookingRequestOfferId, offerIds)),
    ]);

    const callBookingsByOfferId = new Map<string, typeof callBookingRows>();
    for (const row of callBookingRows) {
        const list = callBookingsByOfferId.get(row.bookingRequestOfferId) ?? [];
        list.push(row);
        callBookingsByOfferId.set(row.bookingRequestOfferId, list);
    }

    const menusByOfferId = new Map<string, typeof suggestedMenuRows>();
    for (const menu of suggestedMenuRows) {
        if (menu.bookingRequestOfferId == null) continue;
        const list = menusByOfferId.get(menu.bookingRequestOfferId) ?? [];
        list.push(menu);
        menusByOfferId.set(menu.bookingRequestOfferId, list);
    }

    const addonsByOfferId = new Map<string, typeof offerAddonRows>();
    for (const addon of offerAddonRows) {
        if (addon.bookingRequestOfferId == null) continue;
        const list = addonsByOfferId.get(addon.bookingRequestOfferId) ?? [];
        list.push(addon);
        addonsByOfferId.set(addon.bookingRequestOfferId, list);
    }

    const result: GqlSUserBookingRequest[] = [];
    for (const bookingRequest of rows) {
        const requestOffers = offersByRequest.get(bookingRequest.bookingRequestId) ?? [];
        const accepted = requestOffers.find((offer) => offer.userAccepted === true && offer.cookAccepted === true);
        const requestParticipants = participantsByRequest.get(bookingRequest.bookingRequestId) ?? [];
        const paidParticipants = bookingRequestPaidParticipants(
            requestParticipants.filter((participant) => participant.type === 'ADULT').length,
            requestParticipants.filter((participant) => participant.type === 'DISCOUNTED').length,
        );
        const promoCode = bookingRequest.promoCodeId ? (promoById.get(bookingRequest.promoCodeId) ?? null) : null;
        const giftCard = bookingRequest.giftCardId ? (giftById.get(bookingRequest.giftCardId) ?? null) : null;
        const gqlOffers = [];
        for (const offer of requestOffers) {
            const cook = cooksById.get(offer.cookId);
            if (!cook) continue;
            const suggestedMenus = await publicCookMenusWithCourses(
                serverRuntime.db,
                menusByOfferId.get(offer.bookingRequestOfferId) ?? [],
            );
            const offerAddons = addonsByOfferId.get(offer.bookingRequestOfferId) ?? [];
            const selectedAddonCostLines = offerAddons
                .filter((addon) => addon.customerSelected)
                .map((addon) => ({
                    title: addon.title,
                    amountCents: bookingRequestOfferAddonLineAmountCents({
                        pricingUnit: addon.pricingUnit,
                        priceCents: addon.priceCents,
                        paidParticipants,
                    }),
                }));
            gqlOffers.push(
                toGqlUserBookingRequestOffer({
                    offer,
                    bookingRequest,
                    hasAcceptedAlternative: accepted != null && accepted.bookingRequestOfferId !== offer.bookingRequestOfferId,
                    locale,
                    cook,
                    cookTimeZone: cookTimeZoneById.get(offer.cookId) ?? DEFAULT_TIME_ZONE,
                    suggestedMenus,
                    addons: offerAddons.map(toGqlPublicCookOfferAddon),
                    selectedAddonCostLines,
                    callBookings: callBookingsByOfferId.get(offer.bookingRequestOfferId) ?? [],
                    promoCode,
                    giftCard,
                    participantCount: requestParticipants.length,
                    participants: requestParticipants,
                }),
            );
        }
        result.push(
            toGqlUserBookingRequest({
                bookingRequest,
                participants: requestParticipants,
                offers: gqlOffers,
                acceptedOfferPaymentStatus: accepted?.paymentStatus ?? null,
                promoCode,
                giftCard,
                kitchenDetailsPhotos: kitchenDetailsPhotosByRequestId.get(bookingRequest.bookingRequestId) ?? [],
                requestedCook: bookingRequest.requestedCookId ? (cooksById.get(bookingRequest.requestedCookId) ?? null) : null,
                requestedCookDeclined: bookingRequest.requestedCookId
                    ? declinedByRequestAndCook.has(`${bookingRequest.bookingRequestId}:${bookingRequest.requestedCookId}`)
                    : false,
                requestedCookBanned: bookingRequest.requestedCookId
                    ? requestedCookStatusById.get(bookingRequest.requestedCookId) === 'BANNED'
                    : false,
                requestedMenu: (() => {
                    if (!bookingRequest.requestedCookId) return null;
                    const affinity = requestedCookAffinity.find(
                        (row) => row.bookingRequestId === bookingRequest.bookingRequestId && row.cookId === bookingRequest.requestedCookId,
                    );
                    return affinity?.requestedMenu ? toGqlBookingRequestRequestedMenu(affinity.requestedMenu) : null;
                })(),
            }),
        );
    }
    return result;
}
