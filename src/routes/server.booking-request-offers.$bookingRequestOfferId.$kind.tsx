import { createFileRoute, notFound } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';

import type { BookingRequestOfferPaymentDocumentPageProps } from '../web/pages/BookingRequestOfferPaymentDocumentPage';
import {
    bookingRequestOfferPaymentDocumentKindIsValid,
    BookingRequestOfferPaymentDocumentPage,
} from '../web/pages/BookingRequestOfferPaymentDocumentPage';

// Headless Chromium capture target for invoice-shaped previews.
// Authenticated via short-lived HMAC `?token=` (see browser-capture.md).

const paymentDocumentLoad: (input: {
    bookingRequestOfferId: string;
    kind: string;
    token: string;
}) => Promise<BookingRequestOfferPaymentDocumentPageProps> = createIsomorphicFn()
    .server(
        async (input: {
            bookingRequestOfferId: string;
            kind: string;
            token: string;
        }): Promise<BookingRequestOfferPaymentDocumentPageProps> => {
            if (!bookingRequestOfferPaymentDocumentKindIsValid(input.kind)) {
                throw notFound();
            }
            const { bookingRequestOfferPaymentDocumentLoadServer } =
                await import('../server/utils/bookingRequestOfferPaymentDocumentLoadServer');
            return bookingRequestOfferPaymentDocumentLoadServer({
                bookingRequestOfferId: input.bookingRequestOfferId,
                kind: input.kind,
                token: input.token,
            });
        },
    )
    .client(async (): Promise<BookingRequestOfferPaymentDocumentPageProps> => {
        throw notFound();
    });

export const Route = createFileRoute('/server/booking-request-offers/$bookingRequestOfferId/$kind')({
    staleTime: Infinity,
    validateSearch: (search: Record<string, unknown>) => ({
        token: typeof search.token === 'string' ? search.token : '',
    }),
    loaderDeps: ({ search }) => ({ token: search.token }),
    loader: ({ params, deps }) =>
        paymentDocumentLoad({ bookingRequestOfferId: params.bookingRequestOfferId, kind: params.kind, token: deps.token }),
    head: () => ({
        meta: [{ name: 'robots', content: 'noindex, nofollow' }],
    }),
    component() {
        return <BookingRequestOfferPaymentDocumentPage {...Route.useLoaderData()} />;
    },
});
