import { catalogKey } from '../../i18n/catalogKey';
import { t } from '../../i18n/t';
import {
    bookingRequestOfferCateringTotalCents,
    DEFAULT_TIME_ZONE,
    formatBookingEventWhenFromCountry,
    formatBookingWhenJoined,
    formatCountryName,
    formatCurrency,
    formatDate,
} from '../../shared';
import type { Locale } from '../../shared/locale';
import { GIFT_CARD_RECEIPT_ISSUER_LINES } from '../../shared/siteBranding';
import { cn } from '../utils/cn';

// PDF capture surfaces for Playwright. Invoice-shaped previews, not tax invoices.
// See docs/features/booking-payment-receipts.md.

const bookingRequestOfferPaymentDocumentKinds = [
    'peopleeat-guest-preview',
    'peopleeat-cook-preview',
    'catering-guest-preview',
    'catering-cook-worksheet',
] as const;

export type BookingRequestOfferPaymentDocumentKind = (typeof bookingRequestOfferPaymentDocumentKinds)[number];

export function bookingRequestOfferPaymentDocumentKindIsValid(value: string): value is BookingRequestOfferPaymentDocumentKind {
    return (bookingRequestOfferPaymentDocumentKinds as readonly string[]).includes(value);
}

export type BookingRequestOfferPaymentDocumentAddress = {
    companyName: string | null;
    email: string | null;
    firstName: string;
    lastName: string;
    country: string;
    city: string;
    postalCode: string;
    line1: string;
    line2: string;
};

type DocumentBase = {
    locale: Locale;
    timeZone: string;
    paidAt: Date;
    eventAt: Date;
    bookingRequestId: string;
    occasion: string;
    venueCountry?: string | null;
    venueCity?: string | null;
};

export type BookingRequestOfferPeopleeatPreviewPageProps = DocumentBase & {
    kind: 'peopleeat-guest-preview' | 'peopleeat-cook-preview';
    counterpartyName: string;
    feeCents: number;
    billTo: BookingRequestOfferPaymentDocumentAddress | null;
};

export type BookingRequestOfferCateringDocumentPageProps = DocumentBase & {
    kind: 'catering-guest-preview' | 'catering-cook-worksheet';
    cookName: string;
    guestName: string;
    menuPriceCents: number;
    addonPriceCents: number;
    travelExpensesCents: number;
    invoiceAddress: BookingRequestOfferPaymentDocumentAddress | null;
};

export type BookingRequestOfferPaymentDocumentPageProps =
    BookingRequestOfferPeopleeatPreviewPageProps | BookingRequestOfferCateringDocumentPageProps;

function copy(locale: Locale, key: string): string {
    return t(locale, 'publicBooking', catalogKey('publicBooking', `paymentDocument.${key}`));
}

export function BookingRequestOfferPaymentDocumentPage(props: BookingRequestOfferPaymentDocumentPageProps) {
    const locale = props.locale;
    const timeZone = props.timeZone || DEFAULT_TIME_ZONE;
    const paidAt = formatDate(props.paidAt, { locale, timeZone, dateStyle: 'long' });
    const eventAt = formatBookingWhenJoined(
        formatBookingEventWhenFromCountry({
            instant: props.eventAt,
            locale,
            viewerTimeZone: timeZone,
            venueCountry: props.venueCountry,
            venueCity: props.venueCity,
        }),
    );
    const peopleeat = isPeopleeatPreview(props);
    const title = copy(locale, titleKey(props.kind));
    const footer = copy(locale, footerKey(props.kind));
    const watermark = props.kind === 'catering-guest-preview';
    const billTo = peopleeat ? props.billTo : props.invoiceAddress;
    const billToLabel = peopleeat
        ? copy(locale, 'billingAddress')
        : props.kind === 'catering-cook-worksheet'
          ? copy(locale, 'guestBillingAddress')
          : copy(locale, 'billingAddress');
    const counterpartyLabel = peopleeat
        ? props.kind === 'peopleeat-guest-preview'
            ? copy(locale, 'cook')
            : copy(locale, 'guest')
        : copy(locale, 'cook');
    const counterpartyValue = peopleeat ? props.counterpartyName : props.cookName;
    const lines = peopleeat ? [] : cateringLines(props, locale);
    const totalLabel = peopleeat ? copy(locale, 'peopleeatFee') : copy(locale, 'cateringTotal');
    const totalCents = peopleeat ? props.feeCents : cateringTotalCents(props);

    return (
        <main
            id="main-content"
            data-payment-document-ready
            className="relative mx-auto w-full max-w-[720px] overflow-hidden bg-white px-10 py-12 text-neutral-900"
        >
            {watermark ? (
                <p
                    aria-hidden
                    className="pointer-events-none absolute inset-0 flex items-center justify-center text-7xl font-semibold tracking-wide text-neutral-200 uppercase select-none"
                    style={{ transform: 'rotate(-24deg)' }}
                >
                    {copy(locale, 'watermark')}
                </p>
            ) : null}
            <header className="relative grid gap-4 border-b border-neutral-200 pb-6">
                <div className="grid gap-2">
                    <p className="font-serif text-3xl tracking-tight">peopleeat</p>
                    <h1 className="text-lg font-medium">{title}</h1>
                    {props.kind === 'catering-guest-preview' ? (
                        <p className="text-sm text-neutral-600">{copy(locale, 'cateringGuestLead')}</p>
                    ) : null}
                    {props.kind === 'catering-cook-worksheet' ? (
                        <p className="text-sm text-neutral-600">{copy(locale, 'cateringCookLead')}</p>
                    ) : null}
                </div>
                <address className="grid gap-0.5 text-sm/relaxed text-neutral-700 not-italic">
                    {GIFT_CARD_RECEIPT_ISSUER_LINES.map((line) => (
                        <span key={line}>{line}</span>
                    ))}
                </address>
            </header>

            <section className="relative grid gap-5 py-6">
                <dl className="grid gap-2">
                    <DocumentRow label={copy(locale, 'date')} value={paidAt} />
                    <DocumentRow label={copy(locale, 'occasion')} value={props.occasion} />
                    <DocumentRow label={copy(locale, 'event')} value={eventAt} />
                    <DocumentRow label={counterpartyLabel} value={counterpartyValue} />
                    {!peopleeat ? <DocumentRow label={copy(locale, 'guest')} value={props.guestName} /> : null}
                    <DocumentRow label={copy(locale, 'bookingNumber')} value={props.bookingRequestId} mono />
                </dl>
                <dl className="grid gap-2 border-t border-neutral-200 pt-4">
                    {lines.map((line) => (
                        <DocumentRow key={line.label} label={line.label} value={line.value} />
                    ))}
                    <DocumentRow label={totalLabel} value={formatCurrency(totalCents, { locale })} emphasis />
                </dl>
                {props.kind === 'catering-cook-worksheet' ? (
                    <dl className="grid gap-2 border-t border-neutral-200 pt-4">
                        <DocumentRow label={copy(locale, 'taxId')} value={copy(locale, 'blank')} />
                        <DocumentRow label={copy(locale, 'invoiceNumber')} value={copy(locale, 'blank')} />
                        <DocumentRow label={copy(locale, 'vat')} value={copy(locale, 'blank')} />
                    </dl>
                ) : null}
            </section>

            {billTo ? (
                <section className="relative grid gap-3 border-t border-neutral-200 pt-8">
                    <h2 className="text-sm font-medium tracking-wide text-neutral-500 uppercase">{billToLabel}</h2>
                    <AddressBlock locale={locale} address={billTo} />
                </section>
            ) : null}

            <footer className="relative mt-12 border-t border-neutral-200 pt-6 text-xs text-neutral-500">{footer}</footer>
        </main>
    );
}

function isPeopleeatPreview(props: BookingRequestOfferPaymentDocumentPageProps): props is BookingRequestOfferPeopleeatPreviewPageProps {
    return props.kind === 'peopleeat-guest-preview' || props.kind === 'peopleeat-cook-preview';
}

function titleKey(kind: BookingRequestOfferPaymentDocumentKind): string {
    if (kind === 'peopleeat-guest-preview' || kind === 'peopleeat-cook-preview') return 'peopleeatTitle';
    if (kind === 'catering-guest-preview') return 'cateringGuestTitle';
    return 'cateringCookTitle';
}

function footerKey(kind: BookingRequestOfferPaymentDocumentKind): string {
    if (kind === 'peopleeat-guest-preview') return 'peopleeatGuestFooter';
    if (kind === 'peopleeat-cook-preview') return 'peopleeatCookFooter';
    if (kind === 'catering-guest-preview') return 'cateringGuestFooter';
    return 'cateringCookFooter';
}

function cateringLines(props: BookingRequestOfferCateringDocumentPageProps, locale: Locale): { label: string; value: string }[] {
    const lines: { label: string; value: string }[] = [
        { label: copy(locale, 'menu'), value: formatCurrency(props.menuPriceCents, { locale }) },
    ];
    if (props.addonPriceCents > 0) {
        lines.push({ label: copy(locale, 'addons'), value: formatCurrency(props.addonPriceCents, { locale }) });
    }
    if (props.travelExpensesCents > 0) {
        lines.push({ label: copy(locale, 'travel'), value: formatCurrency(props.travelExpensesCents, { locale }) });
    }
    return lines;
}

function cateringTotalCents(props: BookingRequestOfferCateringDocumentPageProps): number {
    return bookingRequestOfferCateringTotalCents(props);
}

function AddressBlock({ locale, address }: { locale: Locale; address: BookingRequestOfferPaymentDocumentAddress }) {
    const country = formatCountryName(address.country, { locale });
    return (
        <div className="grid gap-0.5 text-sm/relaxed">
            {address.companyName ? <span>{address.companyName}</span> : null}
            <span>
                {address.firstName} {address.lastName}
            </span>
            {address.line1 ? <span>{address.line1}</span> : null}
            {address.line2 ? <span>{address.line2}</span> : null}
            {address.postalCode || address.city ? (
                <span>
                    {address.postalCode} {address.city}
                </span>
            ) : null}
            {country ? <span>{country}</span> : null}
            {address.email ? <span>{address.email}</span> : null}
        </div>
    );
}

function DocumentRow({ label, value, mono, emphasis }: { label: string; value: string; mono?: boolean; emphasis?: boolean }) {
    return (
        <div className={cn('grid gap-1 sm:grid-cols-[12rem_1fr] sm:items-baseline sm:gap-4', emphasis && 'mt-3')}>
            <dt
                className={cn('text-xs font-medium tracking-wide text-neutral-500 uppercase', emphasis && 'font-semibold text-neutral-900')}
            >
                {label}
            </dt>
            <dd className={cn(mono ? 'font-mono text-sm break-all' : 'text-sm', emphasis && 'text-base font-semibold')}>{value}</dd>
        </div>
    );
}
