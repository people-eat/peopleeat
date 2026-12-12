import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { useMutation } from 'urql';

import { t } from '../../../i18n/t';
import { formatCurrency, formatDate } from '../../../shared';
import { Button } from '../../components/base/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/base/select';
import { StatusAlert } from '../../components/base/status-alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/base/table';
import {
    BookingRequestOfferInvoiceDownloadButton,
    bookingRequestOfferPaymentDocumentVisible,
} from '../../components/BookingRequestOfferPaymentDocumentPanel';
import type { GqlCProfileCustomerInvoicesPageQuery } from '../../graphql/generated';
import { ProfileCustomerInvoicesInvoiceRequestDocument, ProfileCustomerInvoicesPageUpdatesDocument } from '../../graphql/generated';
import { useLocale } from '../../hooks/useLocale';
import { useTimeZone } from '../../hooks/useTimeZone';
import { useUserUpdatesSeed } from '../../hooks/useUserUpdatesSeed';

import { customerNavRouteBySlug } from './customerCatalog';

const route = customerNavRouteBySlug('invoices');
export const profileCustomerInvoicesPageTitle = route.title;
export const profileCustomerInvoicesPageDescription = route.description;

export type ProfileCustomerInvoicesSearch = {
    year?: number;
};

const INVOICES_YEAR_ALL = 'all';
const INVOICES_YEAR_MIN = 2000;
const INVOICES_YEAR_MAX = 2100;

function parseInvoicesCalendarYear(value: unknown): number | undefined {
    const year = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
    if (!Number.isInteger(year) || year < INVOICES_YEAR_MIN || year > INVOICES_YEAR_MAX) return undefined;
    return year;
}

export function parseProfileCustomerInvoicesSearch(search: Record<string, unknown>): ProfileCustomerInvoicesSearch {
    return {
        year: parseInvoicesCalendarYear(search.year),
    };
}

function calendarYearInTimeZone(value: string | Date, timeZone: string): number {
    const date = value instanceof Date ? value : new Date(value);
    const yearPart = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric' })
        .formatToParts(date)
        .find((part) => part.type === 'year');
    return Number(yearPart?.value);
}

function invoicesCalendarYears(eventYears: number[], selectedYear: number | undefined, nowYear: number): number[] {
    const years = new Set<number>(eventYears);
    years.add(nowYear);
    if (selectedYear != null) years.add(selectedYear);
    const min = Math.min(...years);
    const max = Math.max(...years);
    const list: number[] = [];
    for (let year = max; year >= min; year--) list.push(year);
    return list;
}

export function ProfileCustomerInvoicesPage({
    data,
    search,
}: {
    data: GqlCProfileCustomerInvoicesPageQuery;
    search: ProfileCustomerInvoicesSearch;
}) {
    const locale = useLocale();
    const timeZone = useTimeZone();
    const navigate = useNavigate({ from: '/{-$locale}/profile/invoices' });
    const seedUser = data.currentSession.user ?? null;
    const user = useUserUpdatesSeed(seedUser, ProfileCustomerInvoicesPageUpdatesDocument);
    const [, requestInvoice] = useMutation(ProfileCustomerInvoicesInvoiceRequestDocument);
    const [requestingOfferId, setRequestingOfferId] = useState<string | null>(null);

    const paidOffers = (user?.bookingRequests ?? [])
        .flatMap((bookingRequest) =>
            bookingRequest.offers
                .filter((offer) => bookingRequestOfferPaymentDocumentVisible(offer.paymentStatus))
                .map((offer) => ({ offer, bookingRequest })),
        )
        .sort((a, b) => new Date(b.bookingRequest.dateTime).getTime() - new Date(a.bookingRequest.dateTime).getTime());

    const calendarYears = invoicesCalendarYears(
        paidOffers.map((row) => calendarYearInTimeZone(row.bookingRequest.dateTime, timeZone)),
        search.year,
        calendarYearInTimeZone(new Date(), timeZone),
    );
    const visibleOffers =
        search.year == null
            ? paidOffers
            : paidOffers.filter((row) => calendarYearInTimeZone(row.bookingRequest.dateTime, timeZone) === search.year);

    async function onRequestInvoice(bookingRequestOfferId: string) {
        setRequestingOfferId(bookingRequestOfferId);
        try {
            const result = await requestInvoice({ bookingRequestOfferId });
            if (result.error || !result.data?.user.bookingRequestOfferInvoiceRequest.success) {
                toast.error(t(locale, 'common', 'paymentDocument.invoiceRequestFailed'));
                return;
            }
            toast.success(t(locale, 'common', 'paymentDocument.invoiceRequested'));
        } finally {
            setRequestingOfferId(null);
        }
    }

    return (
        <main id="main-content" className="@container grid w-full min-w-0 content-start gap-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="grid gap-2">
                    <h1 className="font-serif text-3xl/tight text-foreground">{route.title(locale)}</h1>
                    <p className="text-muted-foreground">{route.description(locale)}</p>
                </div>
                <Select
                    value={search.year != null ? String(search.year) : INVOICES_YEAR_ALL}
                    onValueChange={(value) => {
                        void navigate({
                            search: { year: value === INVOICES_YEAR_ALL ? undefined : Number(value) },
                            replace: true,
                        });
                    }}
                >
                    <SelectTrigger size="sm" className="min-w-32 shrink-0" aria-label={t(locale, 'profileCustomer', 'invoices.yearFilter')}>
                        <SelectValue placeholder={t(locale, 'profileCustomer', 'invoices.yearAll')}>
                            {search.year != null ? String(search.year) : t(locale, 'profileCustomer', 'invoices.yearAll')}
                        </SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end">
                        <SelectItem value={INVOICES_YEAR_ALL}>{t(locale, 'profileCustomer', 'invoices.yearAll')}</SelectItem>
                        {calendarYears.map((year) => (
                            <SelectItem key={year} value={String(year)}>
                                {year}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            {paidOffers.length === 0 ? (
                <StatusAlert
                    tone="info"
                    title={t(locale, 'profileCustomer', 'invoices.emptyTitle')}
                    action={
                        <Button asChild variant="outline" size="sm">
                            <Link to="/{-$locale}/profile/booking-requests">{t(locale, 'profileCustomer', 'invoices.goToRequests')}</Link>
                        </Button>
                    }
                >
                    {t(locale, 'profileCustomer', 'invoices.emptyBody')}
                </StatusAlert>
            ) : visibleOffers.length === 0 ? (
                <p className="text-muted-foreground">{t(locale, 'profileCustomer', 'invoices.emptyYear')}</p>
            ) : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>{t(locale, 'profileCustomer', 'invoices.event')}</TableHead>
                            <TableHead className="text-right">{t(locale, 'profileCustomer', 'invoices.amount')}</TableHead>
                            <TableHead>{t(locale, 'profileCustomer', 'invoices.invoice')}</TableHead>
                            <TableHead className="text-right">
                                <span className="sr-only">{t(locale, 'profileCustomer', 'invoices.open')}</span>
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {visibleOffers.map(({ offer, bookingRequest }) => {
                            const eventMeta = [
                                formatDate(bookingRequest.dateTime, { locale, timeZone, dateStyle: 'medium' }),
                                offer.cook.user.display,
                                bookingRequest.exactEventAddress.city || null,
                            ]
                                .filter(Boolean)
                                .join(' · ');
                            return (
                                <TableRow key={offer.bookingRequestOfferId} className="[&>td]:align-top">
                                    <TableCell>
                                        <div className="grid gap-0.5">
                                            <span>{bookingRequest.occasion}</span>
                                            <span className="text-xs text-muted-foreground">{eventMeta}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                        {offer.totalCentsCustomer != null ? formatCurrency(offer.totalCentsCustomer, { locale }) : null}
                                    </TableCell>
                                    <TableCell>
                                        {offer.customerInvoiceFileUpload ? (
                                            <BookingRequestOfferInvoiceDownloadButton
                                                locale={locale}
                                                href={offer.customerInvoiceFileUpload.url}
                                            />
                                        ) : offer.customerInvoiceRequestedAt ? (
                                            <span className="text-sm text-muted-foreground">
                                                {t(locale, 'profileCustomer', 'invoices.invoiceRequested')}
                                            </span>
                                        ) : (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                disabled={requestingOfferId === offer.bookingRequestOfferId}
                                                onClick={() => void onRequestInvoice(offer.bookingRequestOfferId)}
                                            >
                                                {requestingOfferId === offer.bookingRequestOfferId
                                                    ? t(locale, 'common', 'paymentDocument.requestingInvoice')
                                                    : t(locale, 'common', 'paymentDocument.requestInvoice')}
                                            </Button>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <Button type="button" variant="outline" size="sm" asChild>
                                            <Link
                                                to="/{-$locale}/profile/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                params={{
                                                    bookingRequestId: bookingRequest.bookingRequestId,
                                                    bookingRequestOfferId: offer.bookingRequestOfferId,
                                                }}
                                            >
                                                {t(locale, 'profileCustomer', 'invoices.open')}
                                            </Link>
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            )}
        </main>
    );
}
