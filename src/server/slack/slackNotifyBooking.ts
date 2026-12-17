import { eq } from 'drizzle-orm';

import { bookingRequestParticipants, bookingRequests, users } from '../db/schema';
import type { ServerRuntime } from '../domain/ServerRuntime';

import { bookingRequestSlackRootPost, bookingRequestSlackThreadReply } from './bookingRequestSlack';
import { bookingRequestSlackSummaryFields, bookingRequestSlackSummaryLoad } from './bookingRequestSlackSummaryLoad';
import { slackAdminBookingRequestOfferUrl, slackAdminCallUrl } from './slackAdminUrls';
import { SLACK_CTA } from './slackCta';
import {
    SLACK_PAYMENT_MISMATCH_BODY,
    slackFormatCents,
    slackFormatCity,
    slackFormatDateTime,
    slackFormatParticipants,
    slackFormatPriceClass,
    slackFormatTestimonialKind,
    slackPaymentFailedBody,
    slackTestimonialUpsertMessageBuild,
} from './slackFormat';

async function customerNameFind(serverRuntime: ServerRuntime, userId: string): Promise<string> {
    const [user] = await serverRuntime.db
        .select({ firstName: users.firstName, lastName: users.lastName })
        .from(users)
        .where(eq(users.userId, userId))
        .limit(1);
    if (!user) {
        return 'Unbekannt';
    }
    return `${user.firstName} ${user.lastName}`;
}

/**
 * After a booking request is created — posts root Slack message + stores refs.
 */
export async function slackNotifyBookingRequestCreated(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; cooksNotifiedCount?: number },
): Promise<void> {
    try {
        const [row] = await serverRuntime.db
            .select({
                bookingRequest: bookingRequests,
                firstName: users.firstName,
                lastName: users.lastName,
            })
            .from(bookingRequests)
            .innerJoin(users, eq(users.userId, bookingRequests.userId))
            .where(eq(bookingRequests.bookingRequestId, args.bookingRequestId))
            .limit(1);

        if (!row) {
            return;
        }

        const participantRows = await serverRuntime.db
            .select({ type: bookingRequestParticipants.type })
            .from(bookingRequestParticipants)
            .where(eq(bookingRequestParticipants.bookingRequestId, args.bookingRequestId));

        const adultCount = participantRows.filter((p) => p.type === 'ADULT').length;
        const discountedCount = participantRows.filter((p) => p.type === 'DISCOUNTED').length;
        const participantCount = adultCount + discountedCount;
        const customerName = `${row.firstName} ${row.lastName}`;
        const publicationBlocked = row.bookingRequest.publicationStatus === 'PUBLICATION_BLOCKED_BY_ADMIN_REVIEW';
        const chefPageDirect = row.bookingRequest.publicationStatus === 'PUBLICATION_DIRECT_TO_COOK';

        await bookingRequestSlackRootPost(serverRuntime, {
            bookingRequestId: args.bookingRequestId,
            customerName,
            participantCount,
            publicationBlocked,
            cooksNotifiedCount: args.cooksNotifiedCount,
            fields: [
                { label: 'Datum', value: slackFormatDateTime(row.bookingRequest.dateTime) },
                { label: 'Ort', value: slackFormatCity(row.bookingRequest.exactEventAddress) },
                { label: 'Teilnehmer', value: slackFormatParticipants(adultCount, discountedCount) },
                { label: 'Anlass', value: row.bookingRequest.occasion },
                { label: 'Preisklasse', value: slackFormatPriceClass(row.bookingRequest.priceClassType) },
                {
                    label: 'Status',
                    value: chefPageDirect ? 'Direktanfrage an Koch' : publicationBlocked ? 'Wartet auf Admin-Freigabe' : 'Veröffentlicht',
                },
            ],
            body: row.bookingRequest.originalMessage.trim() || undefined,
        });
    } catch (error) {
        serverRuntime.log.error(error);
    }
}

export async function slackNotifyBookingRequestRecall(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; userId: string; phoneNumber: string | null },
): Promise<void> {
    const customerName = await customerNameFind(serverRuntime, args.userId);
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, { bookingRequestId: args.bookingRequestId });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `Rückruf angefordert · ${customerName}`,
        fields: [
            { label: 'Telefon', value: args.phoneNumber ?? 'nicht hinterlegt' },
            ...(summary ? bookingRequestSlackSummaryFields(summary, { includeCook: false }) : []),
        ],
    });
}

export async function slackNotifyBookingRequestCanceled(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; userId: string; reason?: string | null },
): Promise<void> {
    const customerName = await customerNameFind(serverRuntime, args.userId);
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, { bookingRequestId: args.bookingRequestId });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `Storniert · ${customerName}`,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includeCook: false }) : undefined,
        body: args.reason ? `Grund: ${args.reason}` : undefined,
    });
}

export async function slackNotifyBookingRequestFieldChange(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        userId: string;
        header: string;
        before: string;
        after: string;
    },
): Promise<void> {
    const customerName = await customerNameFind(serverRuntime, args.userId);
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, { bookingRequestId: args.bookingRequestId });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `${args.header} · ${customerName}`,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includeCook: false }) : undefined,
        body: `*Vorher:* ${args.before}\n*Nachher:* ${args.after}`,
    });
}

export async function slackNotifyBookingRequestPublicationApproved(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; cooksNotifiedCount?: number },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, { bookingRequestId: args.bookingRequestId });
    const fields = summary ? bookingRequestSlackSummaryFields(summary, { includeCook: false }) : [];
    if (args.cooksNotifiedCount != null) {
        fields.push({ label: 'Benachrichtigte Köche', value: String(args.cooksNotifiedCount) });
    }
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary ? `Veröffentlichung freigegeben · ${summary.customerName}` : 'Veröffentlichung freigegeben',
        fields: fields.length > 0 ? fields : undefined,
    });
}

export async function slackNotifyOfferCreated(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        bookingRequestOfferId: string;
        cookName: string;
        totalCentsCustomer: number;
    },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `Neues Angebot · ${args.cookName}`,
        fields: summary
            ? bookingRequestSlackSummaryFields(summary, {
                  includePrice: true,
                  amountCents: args.totalCentsCustomer,
              })
            : [
                  { label: 'Koch', value: args.cookName },
                  { label: 'Kundenpreis', value: slackFormatCents(args.totalCentsCustomer) },
              ],
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyOfferPriceUpdated(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        bookingRequestOfferId: string;
        cookName: string;
        beforeCents: number;
        afterCents: number;
    },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `Preis aktualisiert · ${args.cookName}`,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includeCook: true }) : undefined,
        body: `*Vorher:* ${slackFormatCents(args.beforeCents)}\n*Nachher:* ${slackFormatCents(args.afterCents)}`,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyOfferSuggestedMenusUpdated(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string; cookName: string },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `Menüvorschläge aktualisiert · ${args.cookName}`,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includePrice: true }) : undefined,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyOfferAccept(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        bookingRequestOfferId: string;
        actor: 'customer' | 'cook';
        name: string;
        dualAccepted: boolean;
    },
): Promise<void> {
    const who = args.actor === 'customer' ? 'Kunde' : 'Koch';
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: args.dualAccepted ? `Doppelte Annahme · ${args.name}` : `${who} hat angenommen · ${args.name}`,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includePrice: true }) : undefined,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyOfferDecline(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        bookingRequestOfferId: string;
        actor: 'customer' | 'cook';
        name: string;
        reason?: string | null;
    },
): Promise<void> {
    const who = args.actor === 'customer' ? 'Kunde' : 'Koch';
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `${who} hat abgelehnt · ${args.name}`,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includePrice: true }) : undefined,
        body: args.reason ? `Grund: ${args.reason}` : undefined,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyCookRequestDecline(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; cookName: string; reason?: string | null },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, { bookingRequestId: args.bookingRequestId });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `Koch hat Anfrage abgelehnt · ${args.cookName}`,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includeCook: false }) : undefined,
        body: args.reason ? `Grund: ${args.reason}` : undefined,
    });
}

export async function slackNotifyPaymentConfirmed(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string; amountCents: number },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary ? `Zahlung bestätigt · ${summary.customerName}` : 'Zahlung bestätigt',
        fields: summary
            ? bookingRequestSlackSummaryFields(summary, {
                  amountCents: args.amountCents,
                  amountLabel: 'Betrag',
              })
            : [{ label: 'Betrag', value: slackFormatCents(args.amountCents) }],
        adminOfferId: args.bookingRequestOfferId,
    });
}

/** Second finalize channel saw different amount / intent ids than the stored offer. */
export async function slackNotifyPaymentFinalizeMismatch(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary ? `Zahlung weicht ab · ${summary.customerName}` : 'Zahlung weicht ab',
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includePrice: true, amountLabel: 'Betrag' }) : undefined,
        body: SLACK_PAYMENT_MISMATCH_BODY,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyPaymentFailed(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string; detail?: string },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary ? `Zahlung fehlgeschlagen · ${summary.customerName}` : 'Zahlung fehlgeschlagen',
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includePrice: true, amountLabel: 'Betrag' }) : undefined,
        body: slackPaymentFailedBody(args.detail),
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyPayoutReleased(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string; amountCents: number },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary?.cookName ? `Auszahlung freigegeben · ${summary.cookName}` : 'Auszahlung freigegeben',
        fields: summary
            ? bookingRequestSlackSummaryFields(summary, {
                  amountCents: args.amountCents,
                  amountLabel: 'Betrag',
              })
            : [{ label: 'Betrag', value: slackFormatCents(args.amountCents) }],
        adminOfferId: args.bookingRequestOfferId,
    });
}

/** Ops reconciled an existing Stripe Connect payout (no new payout created). */
export async function slackNotifyPayoutAlreadyTookPlace(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string; amountCents: number },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary?.cookName ? `Bestehende Auszahlung bestätigt · ${summary.cookName}` : 'Bestehende Auszahlung bestätigt',
        body: 'Keine neue Auszahlung ausgelöst. Bestehende Auszahlung wurde bestätigt.',
        fields: summary
            ? bookingRequestSlackSummaryFields(summary, {
                  amountCents: args.amountCents,
                  amountLabel: 'Betrag',
              })
            : [{ label: 'Betrag', value: slackFormatCents(args.amountCents) }],
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyCallSlot(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        bookingRequestOfferId: string;
        header: string;
        fields?: { label: string; value: string }[];
    },
): Promise<void> {
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: args.header,
        fields: args.fields,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyCallRecordingSummary(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        bookingRequestOfferId: string;
        bookingRequestOfferCallRoomId: string;
        summaryText: string;
    },
): Promise<void> {
    try {
        const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
            bookingRequestId: args.bookingRequestId,
            bookingRequestOfferId: args.bookingRequestOfferId,
        });
        await bookingRequestSlackThreadReply(serverRuntime, {
            bookingRequestId: args.bookingRequestId,
            header: summary ? `Gesprächszusammenfassung · ${summary.customerName}` : 'Gesprächszusammenfassung',
            fields: summary ? bookingRequestSlackSummaryFields(summary, { includeCook: true }) : undefined,
            body: args.summaryText,
            adminHref: slackAdminCallUrl(args.bookingRequestOfferCallRoomId),
            adminButtonTitle: SLACK_CTA.call,
        });
    } catch (error) {
        serverRuntime.log.error(error);
    }
}

export async function slackNotifyNoOffers(serverRuntime: ServerRuntime, args: { bookingRequestId: string; hours: 24 | 48 }): Promise<void> {
    const [row] = await serverRuntime.db
        .select({
            firstName: users.firstName,
            lastName: users.lastName,
            dateTime: bookingRequests.dateTime,
            occasion: bookingRequests.occasion,
            exactEventAddress: bookingRequests.exactEventAddress,
        })
        .from(bookingRequests)
        .innerJoin(users, eq(users.userId, bookingRequests.userId))
        .where(eq(bookingRequests.bookingRequestId, args.bookingRequestId))
        .limit(1);

    if (!row) {
        return;
    }

    const participantRows = await serverRuntime.db
        .select({ type: bookingRequestParticipants.type })
        .from(bookingRequestParticipants)
        .where(eq(bookingRequestParticipants.bookingRequestId, args.bookingRequestId));
    const adultCount = participantRows.filter((p) => p.type === 'ADULT').length;
    const discountedCount = participantRows.filter((p) => p.type === 'DISCOUNTED').length;

    const customerName = `${row.firstName} ${row.lastName}`;
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: `Keine Angebote nach ${args.hours}h · ${customerName}`,
        fields: [
            { label: 'Datum', value: slackFormatDateTime(row.dateTime) },
            { label: 'Ort', value: slackFormatCity(row.exactEventAddress) },
            { label: 'Anlass', value: row.occasion },
            { label: 'Teilnehmer', value: slackFormatParticipants(adultCount, discountedCount) },
        ],
    });
}

export async function slackNotifyEventTomorrow(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary ? `Event morgen · ${summary.customerName}` : 'Event morgen',
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includePrice: true, amountLabel: 'Betrag' }) : undefined,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyTestimonialReminderSent(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; kind: string; bookingRequestOfferId?: string },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    const kindLabel = slackFormatTestimonialKind(args.kind);
    const fields = summary ? bookingRequestSlackSummaryFields(summary, { includeCook: true }) : [];
    fields.push({ label: 'Art', value: kindLabel });
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: summary ? `Bewertungserinnerung gesendet · ${summary.customerName}` : 'Bewertungserinnerung gesendet',
        fields,
        adminOfferId: args.bookingRequestOfferId,
    });
}

export async function slackNotifyInvoiceRequested(
    serverRuntime: ServerRuntime,
    args: { bookingRequestId: string; bookingRequestOfferId: string; kind: 'COOK' | 'CUSTOMER' | 'COOK_GUEST' },
): Promise<void> {
    const summary = await bookingRequestSlackSummaryLoad(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        bookingRequestOfferId: args.bookingRequestOfferId,
    });
    const header =
        args.kind === 'COOK'
            ? `Koch hat Rechnung angefordert${summary?.cookName ? ` · ${summary.cookName}` : ''}`
            : args.kind === 'COOK_GUEST'
              ? `Gast hat Kochrechnung angefordert${summary?.customerName ? ` · ${summary.customerName}` : ''}`
              : `Gast hat Rechnung angefordert${summary?.customerName ? ` · ${summary.customerName}` : ''}`;
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header,
        fields: summary ? bookingRequestSlackSummaryFields(summary, { includeCook: true }) : undefined,
        body:
            args.kind === 'COOK_GUEST'
                ? 'Der Koch wird per E-Mail benachrichtigt. Fallback-Upload im Kosten-Tab möglich.'
                : 'Bitte peopleeat-Rechnung im Kosten-Tab hochladen.',
        adminHref: `${slackAdminBookingRequestOfferUrl(args.bookingRequestId, args.bookingRequestOfferId)}?tab=costs`,
        adminButtonTitle: SLACK_CTA.offer,
    });
}

export async function slackNotifyTestimonialUpserted(
    serverRuntime: ServerRuntime,
    args: {
        bookingRequestId: string;
        bookingRequestOfferId: string;
        audience: 'CUSTOMER' | 'COOK';
        action: 'CREATED' | 'UPDATED';
        viaAdmin: boolean;
        authorName: string;
        rating: number;
        body: string | null;
        imageCount: number;
    },
): Promise<void> {
    const message = slackTestimonialUpsertMessageBuild(args);
    await bookingRequestSlackThreadReply(serverRuntime, {
        bookingRequestId: args.bookingRequestId,
        header: message.header,
        fields: message.fields,
        body: message.body,
        adminOfferId: args.bookingRequestOfferId,
    });
}
