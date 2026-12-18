import { notFound } from '@tanstack/react-router';
import { eq } from 'drizzle-orm';

import { DEFAULT_TIME_ZONE } from '../../shared';
import type {
    BookingRequestOfferCateringDocumentPageProps,
    BookingRequestOfferPaymentDocumentAddress,
    BookingRequestOfferPaymentDocumentKind,
    BookingRequestOfferPaymentDocumentPageProps,
    BookingRequestOfferPeopleeatPreviewPageProps,
} from '../../web/pages/BookingRequestOfferPaymentDocumentPage';
import { db } from '../db';
import { bookingRequestOffers, bookingRequests, cooks, users } from '../db/schema';
import { bookingRequestOfferPaymentIsPaid } from '../domain/bookingRequest';
import { serverI18nBootstrap } from '../i18nBootstrap';

import { verifyServerToken } from './serverToken';

// Server-only loader for `/server/booking-request-offers/:id/$kind`.
// Imported from `createIsomorphicFn().server` so the route module does not pull
// `pg` into the client route tree.

type LoadedDocuments = {
    'peopleeat-guest-preview': BookingRequestOfferPeopleeatPreviewPageProps;
    'peopleeat-cook-preview': BookingRequestOfferPeopleeatPreviewPageProps;
    'catering-guest-preview': BookingRequestOfferCateringDocumentPageProps;
    'catering-cook-worksheet': BookingRequestOfferCateringDocumentPageProps;
};

export async function bookingRequestOfferPaymentDocumentLoadServer(input: {
    bookingRequestOfferId: string;
    token: string;
    kind: BookingRequestOfferPaymentDocumentKind;
}): Promise<BookingRequestOfferPaymentDocumentPageProps> {
    serverI18nBootstrap();
    if (!verifyServerToken(input.token, input.bookingRequestOfferId)) {
        throw notFound();
    }

    const [row] = await db
        .select({
            offer: bookingRequestOffers,
            occasion: bookingRequests.occasion,
            eventAt: bookingRequests.dateTime,
            exactEventAddress: bookingRequests.exactEventAddress,
            invoiceAddress: bookingRequests.invoiceAddress,
            customerFirstName: users.firstName,
            customerLastName: users.lastName,
            customerLocale: users.locale,
            customerTimeZone: users.timeZone,
        })
        .from(bookingRequestOffers)
        .innerJoin(bookingRequests, eq(bookingRequests.bookingRequestId, bookingRequestOffers.bookingRequestId))
        .innerJoin(users, eq(users.userId, bookingRequests.userId))
        .where(eq(bookingRequestOffers.bookingRequestOfferId, input.bookingRequestOfferId))
        .limit(1);

    if (!row || !bookingRequestOfferPaymentIsPaid(row.offer.paymentStatus)) {
        throw notFound();
    }

    const [cook] = await db
        .select({
            firstName: users.firstName,
            locale: users.locale,
            timeZone: users.timeZone,
            invoiceAddress: cooks.invoiceAddress,
        })
        .from(users)
        .leftJoin(cooks, eq(cooks.cookId, users.userId))
        .where(eq(users.userId, row.offer.cookId))
        .limit(1);

    if (!cook) {
        throw notFound();
    }

    const guestBillTo = addressFromInvoice(row.invoiceAddress);
    const cookBillTo = addressFromInvoice(cook.invoiceAddress ?? null);
    const guestName = guestBillTo
        ? `${guestBillTo.firstName} ${guestBillTo.lastName}`.trim()
        : `${row.customerFirstName} ${row.customerLastName}`.trim();
    const paidAt = row.offer.paymentDateTime ?? row.offer.createdAt;
    const guestBase = {
        locale: row.customerLocale,
        timeZone: row.customerTimeZone || DEFAULT_TIME_ZONE,
        paidAt,
        eventAt: row.eventAt,
        bookingRequestId: row.offer.bookingRequestId,
        occasion: row.occasion,
        venueCountry: row.exactEventAddress.country,
        venueCity: row.exactEventAddress.city,
    };
    const cookBase = {
        locale: cook.locale,
        timeZone: cook.timeZone || DEFAULT_TIME_ZONE,
        paidAt,
        eventAt: row.eventAt,
        bookingRequestId: row.offer.bookingRequestId,
        occasion: row.occasion,
        venueCountry: row.exactEventAddress.country,
        venueCity: row.exactEventAddress.city,
    };
    const cateringShared = {
        cookName: cook.firstName,
        guestName,
        menuPriceCents: row.offer.menuPriceCents,
        addonPriceCents: row.offer.addonPriceCents,
        travelExpensesCents: row.offer.travelExpensesCents,
        invoiceAddress: guestBillTo,
    };
    const loaded: LoadedDocuments = {
        'peopleeat-guest-preview': {
            kind: 'peopleeat-guest-preview',
            ...guestBase,
            counterpartyName: cook.firstName,
            feeCents: row.offer.platformFeeCentsCustomer + row.offer.paymentProviderFeeCents,
            billTo: guestBillTo,
        },
        'peopleeat-cook-preview': {
            kind: 'peopleeat-cook-preview',
            ...cookBase,
            counterpartyName: guestName,
            feeCents: row.offer.platformFeeCentsCook,
            billTo: cookBillTo,
        },
        'catering-guest-preview': {
            kind: 'catering-guest-preview',
            ...guestBase,
            ...cateringShared,
        },
        'catering-cook-worksheet': {
            kind: 'catering-cook-worksheet',
            ...cookBase,
            ...cateringShared,
        },
    };
    return loaded[input.kind];
}

function addressFromInvoice(
    invoiceAddress: {
        companyName?: string | null;
        email?: string | null;
        firstName: string;
        lastName: string;
        country: string;
        city: string;
        postalCode: string;
        line1: string;
        line2: string;
    } | null,
): BookingRequestOfferPaymentDocumentAddress | null {
    if (!invoiceAddress) {
        return null;
    }
    return {
        companyName: invoiceAddress.companyName ?? null,
        email: invoiceAddress.email ?? null,
        firstName: invoiceAddress.firstName,
        lastName: invoiceAddress.lastName,
        country: invoiceAddress.country,
        city: invoiceAddress.city,
        postalCode: invoiceAddress.postalCode,
        line1: invoiceAddress.line1,
        line2: invoiceAddress.line2,
    };
}
