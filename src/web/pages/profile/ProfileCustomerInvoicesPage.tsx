import { Link, useNavigate } from '@tanstack/react-router';
import { InfoIcon, SquareArrowOutUpRightIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useMutation } from 'urql';

import { t } from '../../../i18n/t';
import { formatCurrency, formatDate } from '../../../shared';
import { Button } from '../../components/base/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/base/select';
import { StatusAlert } from '../../components/base/status-alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/base/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/base/tooltip';
import { BookingRequestInvoiceAddressDialog } from '../../components/BookingRequestInvoiceAddressDialog';
import {
    BookingRequestOfferInvoiceListCell,
    bookingRequestOfferPaymentDocumentVisible,
} from '../../components/BookingRequestOfferPaymentDocumentPanel';
import type { GqlCProfileCustomerInvoicesPageQuery } from '../../graphql/generated';
import {
    ProfileCustomerInvoicesCookGuestInvoiceRequestDocument,
    ProfileCustomerInvoicesInvoiceRequestDocument,
    ProfileCustomerInvoicesPageUpdatesDocument,
} from '../../graphql/generated';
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

function InvoiceColumnHelp({ label, body }: { label: string; body: string }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon-xs" className="size-5 text-muted-foreground" aria-label={label}>
                    <InfoIcon className="size-3.5" />
                </Button>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-64 text-left text-xs/snug text-balance">
                {body}
            </TooltipContent>
        </Tooltip>
    );
}

function InvoiceTableHead({ title, helpLabel, helpBody }: { title: string; helpLabel: string; helpBody: string }) {
    return (
        <TableHead>
            <span className="inline-flex items-center gap-1">
                {title}
                <InvoiceColumnHelp label={helpLabel} body={helpBody} />
            </span>
        </TableHead>
    );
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
    const [, requestCookInvoice] = useMutation(ProfileCustomerInvoicesCookGuestInvoiceRequestDocument);
    const [requesting, setRequesting] = useState<{ kind: 'peopleeat' | 'cook'; bookingRequestOfferId: string } | null>(null);
    const [invoiceAddressDialog, setInvoiceAddressDialog] = useState<{
        bookingRequestId: string;
        bookingRequestOfferId: string;
        kind: 'peopleeat' | 'cook';
    } | null>(null);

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

    function prepareInvoiceRequest(
        kind: 'peopleeat' | 'cook',
        bookingRequestId: string,
        bookingRequestOfferId: string,
        invoiceAddress: unknown,
    ): boolean {
        if (invoiceAddress == null) {
            setInvoiceAddressDialog({ bookingRequestId, bookingRequestOfferId, kind });
            return false;
        }
        return true;
    }

    async function onRequestPeopleeatInvoice(bookingRequestOfferId: string) {
        setRequesting({ kind: 'peopleeat', bookingRequestOfferId });
        try {
            const result = await requestInvoice({ bookingRequestOfferId });
            if (result.error || !result.data?.user.bookingRequestOfferInvoiceRequest.success) {
                toast.error(t(locale, 'common', 'paymentDocument.invoiceRequestFailed'));
                return;
            }
            toast.success(t(locale, 'common', 'paymentDocument.invoiceRequested'));
        } finally {
            setRequesting(null);
        }
    }

    async function onRequestCookInvoice(bookingRequestOfferId: string) {
        setRequesting({ kind: 'cook', bookingRequestOfferId });
        try {
            const result = await requestCookInvoice({ bookingRequestOfferId });
            if (result.error || !result.data?.user.bookingRequestOfferCookGuestInvoiceRequest.success) {
                toast.error(t(locale, 'common', 'paymentDocument.invoiceRequestFailed'));
                return;
            }
            toast.success(t(locale, 'common', 'paymentDocument.cookGuestInvoiceRequested'));
        } finally {
            setRequesting(null);
        }
    }

    const invoiceDialogRequest = invoiceAddressDialog
        ? paidOffers.find(({ bookingRequest }) => bookingRequest.bookingRequestId === invoiceAddressDialog.bookingRequestId)
        : null;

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
                            <InvoiceTableHead
                                title={t(locale, 'profileCustomer', 'invoices.event')}
                                helpLabel={t(locale, 'profileCustomer', 'invoices.help.eventLabel')}
                                helpBody={t(locale, 'profileCustomer', 'invoices.help.eventBody')}
                            />
                            <InvoiceTableHead
                                title={t(locale, 'profileCustomer', 'invoices.amount')}
                                helpLabel={t(locale, 'profileCustomer', 'invoices.help.amountLabel')}
                                helpBody={t(locale, 'profileCustomer', 'invoices.help.amountBody')}
                            />
                            <InvoiceTableHead
                                title={t(locale, 'profileCustomer', 'invoices.peopleeat')}
                                helpLabel={t(locale, 'profileCustomer', 'invoices.help.peopleeatLabel')}
                                helpBody={t(locale, 'profileCustomer', 'invoices.help.peopleeatBody')}
                            />
                            <InvoiceTableHead
                                title={t(locale, 'profileCustomer', 'invoices.cook')}
                                helpLabel={t(locale, 'profileCustomer', 'invoices.help.cookLabel')}
                                helpBody={t(locale, 'profileCustomer', 'invoices.help.cookBody')}
                            />
                            <TableHead>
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
                                <TableRow key={offer.bookingRequestOfferId}>
                                    <TableCell>
                                        <div className="grid gap-0.5">
                                            <span>{bookingRequest.occasion}</span>
                                            <span className="text-xs text-muted-foreground">{eventMeta}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {offer.totalCentsCustomer != null ? formatCurrency(offer.totalCentsCustomer, { locale }) : null}
                                    </TableCell>
                                    <TableCell>
                                        <BookingRequestOfferInvoiceListCell
                                            locale={locale}
                                            timeZone={timeZone}
                                            file={offer.customerInvoiceFileUpload}
                                            previewFile={offer.customerReceiptFileUpload}
                                            requestedAt={offer.customerInvoiceRequestedAt}
                                            kind="peopleeat"
                                            bookingRequestId={bookingRequest.bookingRequestId}
                                            requestedLabel={t(locale, 'profileCustomer', 'invoices.invoiceRequested')}
                                            requestLabel={t(locale, 'common', 'paymentDocument.requestPeopleeatInvoice')}
                                            busy={
                                                requesting?.kind === 'peopleeat' &&
                                                requesting.bookingRequestOfferId === offer.bookingRequestOfferId
                                            }
                                            onRequestPrepare={() =>
                                                prepareInvoiceRequest(
                                                    'peopleeat',
                                                    bookingRequest.bookingRequestId,
                                                    offer.bookingRequestOfferId,
                                                    bookingRequest.invoiceAddress,
                                                )
                                            }
                                            onRequest={() => void onRequestPeopleeatInvoice(offer.bookingRequestOfferId)}
                                        />
                                    </TableCell>
                                    <TableCell>
                                        <BookingRequestOfferInvoiceListCell
                                            locale={locale}
                                            timeZone={timeZone}
                                            file={offer.cookGuestInvoiceFileUpload}
                                            previewFile={offer.customerCookInvoicePreviewFileUpload}
                                            requestedAt={offer.cookGuestInvoiceRequestedAt}
                                            kind="cookGuest"
                                            bookingRequestId={bookingRequest.bookingRequestId}
                                            requestedLabel={t(locale, 'profileCustomer', 'invoices.invoiceRequested')}
                                            requestLabel={t(locale, 'common', 'paymentDocument.requestCookInvoice')}
                                            busy={
                                                requesting?.kind === 'cook' &&
                                                requesting.bookingRequestOfferId === offer.bookingRequestOfferId
                                            }
                                            onRequestPrepare={() =>
                                                prepareInvoiceRequest(
                                                    'cook',
                                                    bookingRequest.bookingRequestId,
                                                    offer.bookingRequestOfferId,
                                                    bookingRequest.invoiceAddress,
                                                )
                                            }
                                            onRequest={() => void onRequestCookInvoice(offer.bookingRequestOfferId)}
                                        />
                                    </TableCell>
                                    <TableCell>
                                        <Button type="button" variant="outline" size="sm" asChild>
                                            <Link
                                                to="/{-$locale}/profile/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                params={{
                                                    bookingRequestId: bookingRequest.bookingRequestId,
                                                    bookingRequestOfferId: offer.bookingRequestOfferId,
                                                }}
                                            >
                                                {t(locale, 'profileCustomer', 'invoices.open')}
                                                <SquareArrowOutUpRightIcon aria-hidden />
                                            </Link>
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            )}
            <BookingRequestInvoiceAddressDialog
                open={invoiceAddressDialog != null}
                onOpenChange={(open) => {
                    if (!open) setInvoiceAddressDialog(null);
                }}
                bookingRequestId={invoiceAddressDialog?.bookingRequestId ?? invoiceDialogRequest?.bookingRequest.bookingRequestId ?? ''}
                invoiceAddress={invoiceDialogRequest?.bookingRequest.invoiceAddress ?? null}
                seed={{ firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', email: user?.emailAddress ?? '' }}
                eventAddress={invoiceDialogRequest?.bookingRequest.exactEventAddress}
                onSaved={async () => {
                    const pending = invoiceAddressDialog;
                    if (pending == null) return;
                    if (pending.kind === 'peopleeat') await onRequestPeopleeatInvoice(pending.bookingRequestOfferId);
                    else await onRequestCookInvoice(pending.bookingRequestOfferId);
                    setInvoiceAddressDialog(null);
                }}
            />
        </main>
    );
}
