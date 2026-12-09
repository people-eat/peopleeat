import { and, eq, isNull, not } from 'drizzle-orm';

import { bookingRequestOfferPriceCalculate } from '../../shared/bookingRequestOfferPrice';
import { bookingRequestPaidParticipants } from '../../shared/bookingRequestOfferPriceGuidance';
import { idCreate } from '../../shared/idCreate';
import {
    bookingRequestOfferEvents,
    bookingRequestOffers,
    bookingRequestParticipants,
    bookingRequests,
    cookOfferAddons,
    cooks,
    giftCards,
    promoCodes,
    users,
} from '../db/schema';
import { cookCanCreateOffersDerive } from '../domain/cook';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type {
    GqlSMutationResult,
    GqlSSession,
    GqlSUserMutation,
    GqlSUserMutationBookingRequestOfferAcceptArgs,
} from '../graphql/generated';
import { assertLegalAcceptanceCurrent } from '../guards/assertLegalAcceptanceCurrent';
import { slackNotifyOfferAccept, slackNotifyPaymentConfirmed } from '../slack/slackNotifyBooking';
import { bookingRequestExpireNotifyCancel } from '../utils/bookingRequestExpireNotifySchedule';
import {
    bookingRequestOfferPaymentConfirmedEmailSend,
    userBookingRequestOfferAcceptEmailSend,
} from '../utils/bookingRequestLifecycleEmails';
import { bookingRequestOfferAddonPriceFromRows } from '../utils/bookingRequestOfferAddonPriceFromRows';
import { bookingRequestOfferEventTomorrowNotifySchedule } from '../utils/bookingRequestOfferEventTomorrowNotifySchedule';
import { bookingRequestOfferNegotiationAssert } from '../utils/bookingRequestOfferNegotiationAssert';
import { bookingRequestOfferPaymentPrepare } from '../utils/bookingRequestOfferPaymentPrepare';
import { bookingRequestOfferPaymentSucceededSessionEventCreate } from '../utils/bookingRequestOfferPaymentSessionEventCreate';
import { bookingRequestOfferPriceSnapshot } from '../utils/bookingRequestOfferPriceSnapshot';
import { bookingRequestPoolCooksPublish } from '../utils/bookingRequestPoolCooksPublish';
import { bookingRequestReactionReminderCancel } from '../utils/bookingRequestReactionReminderSchedule';
import { STRIPE_MINIMUM_CHARGE_CENTS } from '../utils/bookingRequestOfferParticipantAmendmentPrice';
import { giftCardChargeInTransaction } from '../utils/giftCardCharge';
import { sessionEventCreate } from '../utils/sessionEventCreate';

/**
 * Dual-accept an offer and prepare Stripe payment:
 * €0 gift/promo → immediate cook transfer + PAYED;
 * event &lt;15d (Europe/Berlin) → PaymentIntent;
 * else → SetupIntent (card save; pull jobs after paymentStatusUpdate).
 *
 * Travel is locked at offer create (or venue-edit auto-adjust). Accept must not
 * re-resolve distance or re-apply the cook's live travel rate.
 */
export async function userBookingRequestOfferAccept(
    { userId }: GqlSUserMutation,
    args: GqlSUserMutationBookingRequestOfferAcceptArgs,
    requestingSession: GqlSSession,
    serverRuntime: ServerRuntime,
): Promise<GqlSMutationResult> {
    await assertLegalAcceptanceCurrent(userId, requestingSession, serverRuntime);

    const { bookingRequestOfferId } = args;

    try {
        const [[row], [customer], [cookUser]] = await Promise.all([
            serverRuntime.db
                .select({
                    offer: bookingRequestOffers,
                    bookingRequest: bookingRequests,
                    cook: cooks,
                    giftCard: giftCards,
                    promoCode: promoCodes,
                })
                .from(bookingRequestOffers)
                .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
                .innerJoin(cooks, eq(cooks.cookId, bookingRequestOffers.cookId))
                .leftJoin(giftCards, eq(giftCards.giftCardId, bookingRequests.giftCardId))
                .leftJoin(promoCodes, eq(promoCodes.promoCodeId, bookingRequests.promoCodeId))
                .where(and(eq(bookingRequests.userId, userId), eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId)))
                .limit(1),
            serverRuntime.db.select().from(users).where(eq(users.userId, userId)).limit(1),
            serverRuntime.db
                .select({ status: users.status })
                .from(bookingRequestOffers)
                .innerJoin(users, eq(users.userId, bookingRequestOffers.cookId))
                .where(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId))
                .limit(1),
        ]);

        if (!row || !customer?.emailAddress) {
            throw new Error('userBookingRequestOfferAccept: offer not found');
        }

        if (customer.status !== 'ACTIVE') {
            throw new Error('userBookingRequestOfferAccept: user is not active');
        }

        const resumingUnpaidAccept = row.offer.userAccepted === true && row.offer.cookAccepted === true && !row.offer.paymentData;
        if (row.offer.userAccepted === true && row.offer.cookAccepted === true && row.offer.paymentData) {
            return { success: true, referenceId: bookingRequestOfferId };
        }
        if (!resumingUnpaidAccept) {
            bookingRequestOfferNegotiationAssert(row.offer);
        }

        if (row.offer.cookAccepted !== true) {
            throw new Error('userBookingRequestOfferAccept: cook has not accepted');
        }

        if (!cookUser || !cookCanCreateOffersDerive(row.cook, cookUser.status) || !row.cook.stripeAccountId) {
            throw new Error('userBookingRequestOfferAccept: cook cannot receive bookings');
        }

        const [participantRows, offerAddonRows] = await Promise.all([
            serverRuntime.db
                .select({ type: bookingRequestParticipants.type })
                .from(bookingRequestParticipants)
                .where(eq(bookingRequestParticipants.bookingRequestId, row.bookingRequest.bookingRequestId)),
            serverRuntime.db.select().from(cookOfferAddons).where(eq(cookOfferAddons.bookingRequestOfferId, bookingRequestOfferId)),
        ]);
        const paidParticipants = bookingRequestPaidParticipants(
            participantRows.filter((participant) => participant.type === 'ADULT').length,
            participantRows.filter((participant) => participant.type === 'DISCOUNTED').length,
        );
        const addonPriceCents = bookingRequestOfferAddonPriceFromRows(offerAddonRows, paidParticipants);
        const price = bookingRequestOfferPriceCalculate({
            menuPriceCents: row.offer.menuPriceCents,
            travelExpensesCents: row.offer.travelExpensesCents,
            addonPriceCents,
            platformFeePercentCook: row.offer.platformFeePercentCook,
            platformFeePercentCustomer: row.offer.platformFeePercentCustomer,
        });
        const priceBefore = bookingRequestOfferPriceSnapshot(row.offer);
        const priceAfter = bookingRequestOfferPriceSnapshot(price);
        const priceChanged =
            priceBefore.travelExpensesCents !== priceAfter.travelExpensesCents ||
            priceBefore.menuPriceCents !== priceAfter.menuPriceCents ||
            priceBefore.addonPriceCents !== priceAfter.addonPriceCents ||
            priceBefore.totalWithoutDiscountsCentsCustomer !== priceAfter.totalWithoutDiscountsCentsCustomer ||
            priceBefore.payoutCentsCook !== priceAfter.payoutCentsCook;

        const discountCents = (row.giftCard?.balanceCents ?? 0) + (row.promoCode?.amountCents ?? 0);
        let totalCentsCustomer = Math.max(0, price.totalWithoutDiscountsCentsCustomer - discountCents);
        let platformFeeCentsCustomer = price.platformFeeCentsCustomer;
        if (totalCentsCustomer > 0 && totalCentsCustomer < STRIPE_MINIMUM_CHARGE_CENTS) {
            const roundUpCents = STRIPE_MINIMUM_CHARGE_CENTS - totalCentsCustomer;
            platformFeeCentsCustomer += roundUpCents;
            totalCentsCustomer += roundUpCents;
        }
        const giftCardAppliedCents = row.giftCard ? Math.min(row.giftCard.balanceCents, price.totalWithoutDiscountsCentsCustomer) : 0;

        const siblingOffers = await serverRuntime.db
            .select({ cookId: bookingRequestOffers.cookId })
            .from(bookingRequestOffers)
            .where(
                and(
                    eq(bookingRequestOffers.bookingRequestId, row.bookingRequest.bookingRequestId),
                    not(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId)),
                ),
            );

        if (!resumingUnpaidAccept) {
            const claimed = await serverRuntime.db.transaction(async (transaction) => {
                const [updated] = await transaction
                    .update(bookingRequestOffers)
                    .set({
                        userAccepted: true,
                        addonPriceCents: price.addonPriceCents,
                        paymentProviderFeeCents: price.paymentProviderFeeCents,
                        platformFeePercentCook: price.platformFeePercentCook,
                        platformFeePercentCustomer: price.platformFeePercentCustomer,
                        platformFeeCentsCook: price.platformFeeCentsCook,
                        platformFeeCentsCustomer,
                        payoutCentsCook: price.payoutCentsCook,
                        totalWithoutDiscountsCentsCustomer: price.totalWithoutDiscountsCentsCustomer,
                        totalCentsCustomer,
                        giftCardAppliedCents,
                        cookUnreadNotificationCount: row.offer.cookUnreadNotificationCount + 1,
                    })
                    .where(
                        and(
                            eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId),
                            eq(bookingRequestOffers.cookAccepted, true),
                            isNull(bookingRequestOffers.userAccepted),
                        ),
                    )
                    .returning({ bookingRequestOfferId: bookingRequestOffers.bookingRequestOfferId });
                if (!updated) return false;

                await transaction
                    .update(bookingRequests)
                    .set({ expiresAt: null })
                    .where(eq(bookingRequests.bookingRequestId, row.bookingRequest.bookingRequestId));

                if (priceChanged) {
                    await transaction.insert(bookingRequestOfferEvents).values({
                        bookingRequestOfferEventId: idCreate(),
                        bookingRequestOfferId,
                        type: 'SYSTEM_CHANGED_PRICE',
                        payload: { priceBefore, priceAfter },
                    });
                }

                await transaction.insert(bookingRequestOfferEvents).values({
                    bookingRequestOfferEventId: idCreate(),
                    bookingRequestOfferId,
                    type: 'USER_ACCEPTED',
                    payload: {},
                });

                return true;
            });
            if (!claimed) {
                throw new Error('userBookingRequestOfferAccept: offer already accepted');
            }
        }

        const payment = await bookingRequestOfferPaymentPrepare(serverRuntime, {
            userId,
            emailAddress: customer.emailAddress,
            firstName: customer.firstName,
            lastName: customer.lastName,
            destinationAccountId: row.cook.stripeAccountId,
            totalCentsCustomer: resumingUnpaidAccept ? (row.offer.totalCentsCustomer ?? totalCentsCustomer) : totalCentsCustomer,
            payoutCentsCook: resumingUnpaidAccept ? row.offer.payoutCentsCook : price.payoutCentsCook,
            eventDateTime: row.bookingRequest.dateTime,
            idempotencyKey: `offer-accept:${bookingRequestOfferId}`,
        });

        const appliedCents = resumingUnpaidAccept ? (row.offer.giftCardAppliedCents ?? 0) : giftCardAppliedCents;
        await serverRuntime.db.transaction(async (transaction) => {
            const [updated] = await transaction
                .update(bookingRequestOffers)
                .set({
                    paymentStatus: payment.paymentStatus,
                    paymentData: payment.paymentData,
                    plannedPaymentPullDateTime: payment.plannedPaymentPullDateTime,
                    paymentDateTime: payment.paymentDateTime,
                    plannedPayoutDateTime: payment.plannedPayoutDateTime,
                })
                .where(and(eq(bookingRequestOffers.bookingRequestOfferId, bookingRequestOfferId), isNull(bookingRequestOffers.paymentData)))
                .returning({ bookingRequestOfferId: bookingRequestOffers.bookingRequestOfferId });
            if (!updated || payment.paymentStatus !== 'PAYED') {
                return;
            }
            if (row.giftCard && appliedCents > 0) {
                await giftCardChargeInTransaction(transaction, row.giftCard.giftCardId, appliedCents);
            }
            await transaction.insert(bookingRequestOfferEvents).values({
                bookingRequestOfferEventId: idCreate(),
                bookingRequestOfferId,
                type: 'SYSTEM_PAYMENT_SUCCEEDED',
                payload: { amountCents: totalCentsCustomer, source: 'ACCEPT_ZERO' },
            });
        });

        await bookingRequestExpireNotifyCancel(serverRuntime, row.bookingRequest.bookingRequestId);

        const publishUserIds = new Set<string>([userId, row.offer.cookId, ...siblingOffers.map((sibling) => sibling.cookId)]);

        await Promise.all([
            ...[...publishUserIds].map((id) => serverRuntime.publish.userUpdates({ userId: id })),
            serverRuntime.publish.adminUpdates(),
            bookingRequestPoolCooksPublish(serverRuntime, [row.bookingRequest], publishUserIds),
        ]);

        await userBookingRequestOfferAcceptEmailSend(serverRuntime, {
            bookingRequestOfferId,
            bookingRequestId: row.bookingRequest.bookingRequestId,
            customerUserId: userId,
            cookId: row.offer.cookId,
            siblingCookIds: siblingOffers.map((sibling) => sibling.cookId),
        });

        if (payment.paymentStatus === 'PAYED') {
            await bookingRequestOfferPaymentConfirmedEmailSend(serverRuntime, {
                offer: row.offer,
                bookingRequest: row.bookingRequest,
            });
            await slackNotifyPaymentConfirmed(serverRuntime, {
                bookingRequestId: row.bookingRequest.bookingRequestId,
                bookingRequestOfferId,
                amountCents: price.totalWithoutDiscountsCentsCustomer,
            });
            await bookingRequestOfferEventTomorrowNotifySchedule(serverRuntime, {
                bookingRequestId: row.bookingRequest.bookingRequestId,
                bookingRequestOfferId,
                eventDate: row.bookingRequest.dateTime,
            });
        }

        await slackNotifyOfferAccept(serverRuntime, {
            bookingRequestId: row.bookingRequest.bookingRequestId,
            bookingRequestOfferId,
            actor: 'customer',
            name: `${customer.firstName} ${customer.lastName}`,
            dualAccepted: true,
        });

        await bookingRequestReactionReminderCancel(serverRuntime, row.bookingRequest.bookingRequestId);

        await sessionEventCreate(serverRuntime, {
            sessionId: requestingSession.sessionId,
            type: 'BOOKING_REQUEST_OFFER_ACCEPTED',
            payload: {
                bookingRequestId: row.bookingRequest.bookingRequestId,
                bookingRequestOfferId,
                actor: 'customer',
            },
        });

        if (payment.paymentStatus === 'PAYED') {
            await bookingRequestOfferPaymentSucceededSessionEventCreate(serverRuntime, {
                sessionId: requestingSession.sessionId,
                customerUserId: userId,
                bookingRequestId: row.bookingRequest.bookingRequestId,
                bookingRequestOfferId,
            });
        }

        return { success: true, referenceId: bookingRequestOfferId };
    } catch (error) {
        serverRuntime.log.error(error, requestingSession);
        throw error;
    }
}
