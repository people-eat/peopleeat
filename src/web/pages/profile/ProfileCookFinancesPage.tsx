import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { BadgeCheckIcon, ExternalLinkIcon, InfoIcon, SquareArrowOutUpRightIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useClient, useMutation } from 'urql';

import { t } from '../../../i18n/t';
import { bookingRequestOfferCateringTotalCents, formatCountryName, formatCurrency, formatDate } from '../../../shared';
import {
    cookStripeAccountDetailsCategories,
    cookStripeAccountDetailsHasActionableContent,
    cookStripeAccountDetailsTitle,
    cookStripeAccountDetailsTone,
    cookStripeBalanceTransactionKindLabel,
    cookStripeBalanceTransactionStatusLabel,
    cookStripeDisabledReasonLabel,
    cookStripeRequirementCategoryLabel,
    cookStripeStatusDescription,
    cookStripeStatusLabel,
    cookStripeStatusTone,
} from '../../../shared/cookStripe';
import { uploadErrorMessage, uploadFile } from '../../chat/fileUpload';
import { Button } from '../../components/base/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/base/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/base/select';
import { StatusAlert } from '../../components/base/status-alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/base/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/base/tooltip';
import { BookingRequestOfferInvoiceListCell } from '../../components/BookingRequestOfferPaymentDocumentPanel';
import { CookGuestInvoiceFactsDialog } from '../../components/CookGuestInvoiceFacts';
import { CookInvoiceAddressDialog } from '../../components/CookInvoiceAddressDialog';
import { CookStripeBanner } from '../../components/CookStripeBanner';
import type {
    GqlCCookStripeAccountDetails,
    GqlCCookStripeWallet,
    GqlCInvoiceAddress,
    GqlCProfileCookFinancesPageQuery,
    GqlCProfileFinancesPaidOfferFragment,
} from '../../graphql/generated';
import {
    ProfileCookFinancesCookGuestInvoiceFileUploadUpdateDocument,
    ProfileCookFinancesInvoiceRequestDocument,
    ProfileCookFinancesPageUpdatesDocument,
    ProfileCookFinancesStripeDetailsDocument,
    ProfileCookStripeDashboardUrlCreateDocument,
    ProfileCookStripeOnboardingStartDocument,
    ProfileCookStripeStatusSyncDocument,
} from '../../graphql/generated';
import { useFeatureToggleActive } from '../../hooks/useFeatureToggleActive';
import { useLocale } from '../../hooks/useLocale';
import { useTimeZone } from '../../hooks/useTimeZone';
import { useUserUpdatesSeed } from '../../hooks/useUserUpdatesSeed';
import { webPageUrlGet } from '../../seo/webPageUrlGet';
import { cn } from '../../utils/cn';
import type { Locale } from '../../utils/locale';
import { DEFAULT_LOCALE } from '../../utils/locale';

import { cookNavRouteBySlug } from './cookCatalog';

const route = cookNavRouteBySlug('finances');
export const profileCookFinancesPageTitle = route.title;
export const profileCookFinancesPageDescription = route.description;

export type ProfileFinancesSearch = {
    stripeReturn?: true;
    stripeRefresh?: true;
    year?: number;
};

const FINANCES_YEAR_ALL = 'all';
const FINANCES_YEAR_MIN = 2000;
const FINANCES_YEAR_MAX = 2100;

function parseFinancesCalendarYear(value: unknown): number | undefined {
    const year = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
    if (!Number.isInteger(year) || year < FINANCES_YEAR_MIN || year > FINANCES_YEAR_MAX) return undefined;
    return year;
}

export function parseProfileFinancesSearch(search: Record<string, unknown>): ProfileFinancesSearch {
    return {
        stripeReturn: search.stripeReturn === '1' || search.stripeReturn === true ? true : undefined,
        stripeRefresh: search.stripeRefresh === '1' || search.stripeRefresh === true ? true : undefined,
        year: parseFinancesCalendarYear(search.year),
    };
}

function financesSearchWithoutStripe(search: ProfileFinancesSearch): ProfileFinancesSearch {
    return search.year != null ? { year: search.year } : {};
}

function calendarYearInTimeZone(value: string | Date, timeZone: string): number {
    const date = value instanceof Date ? value : new Date(value);
    const yearPart = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric' })
        .formatToParts(date)
        .find((part) => part.type === 'year');
    return Number(yearPart?.value);
}

function financesCalendarYears(eventYears: number[], selectedYear: number | undefined, nowYear: number): number[] {
    const years = new Set<number>(eventYears);
    years.add(nowYear);
    if (selectedYear != null) years.add(selectedYear);
    const min = Math.min(...years);
    const max = Math.max(...years);
    const list: number[] = [];
    for (let year = max; year >= min; year--) list.push(year);
    return list;
}

function financesUrls(locale: Locale): { returnUrl: string; refreshUrl: string } {
    const origin = webPageUrlGet();
    const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
    const base = `${origin}${prefix}/profile/finances`;
    return {
        returnUrl: `${base}?stripeReturn=1`,
        refreshUrl: `${base}?stripeRefresh=1`,
    };
}

export function ProfileCookFinancesPage({ data, search }: { data: GqlCProfileCookFinancesPageQuery; search: ProfileFinancesSearch }) {
    const locale = useLocale();
    const timeZone = useTimeZone();
    const walletBalanceEnabled = useFeatureToggleActive('COOK_WALLET_STRIPE_BALANCE');
    const navigate = useNavigate({ from: '/{-$locale}/profile/finances' });
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    const client = useClient();
    const seedUser = data.currentSession.user ?? null;
    const seedDetails = seedUser?.cook?.stripeAccountDetails ?? null;
    const seedWallet = seedUser?.cook?.stripeWallet ?? null;
    const user = useUserUpdatesSeed(seedUser, ProfileCookFinancesPageUpdatesDocument);
    const [, startOnboarding] = useMutation(ProfileCookStripeOnboardingStartDocument);
    const [, syncStatus] = useMutation(ProfileCookStripeStatusSyncDocument);
    const [, dashboardUrlCreate] = useMutation(ProfileCookStripeDashboardUrlCreateDocument);
    const [, requestInvoice] = useMutation(ProfileCookFinancesInvoiceRequestDocument);
    const [, attachGuestInvoice] = useMutation(ProfileCookFinancesCookGuestInvoiceFileUploadUpdateDocument);
    const [busy, setBusy] = useState(false);
    const [requestingOfferId, setRequestingOfferId] = useState<string | null>(null);
    const [uploadingOfferId, setUploadingOfferId] = useState<string | null>(null);
    const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false);
    const [guestInvoiceDetailsOpen, setGuestInvoiceDetailsOpen] = useState(false);
    const [guestInvoiceDetailsOffer, setGuestInvoiceDetailsOffer] = useState<GqlCProfileFinancesPaidOfferFragment | null>(null);
    const [trafficDialogOpen, setTrafficDialogOpen] = useState(false);
    const [stripeDetails, setStripeDetails] = useState<GqlCCookStripeAccountDetails | null>(seedDetails);
    const [stripeWallet, setStripeWallet] = useState<GqlCCookStripeWallet | null>(seedWallet);
    const handledSearchRef = useRef<string | null>(null);

    const cook = user?.cook ?? null;
    const invoiceAddress = cook?.invoiceAddress ?? null;

    useEffect(() => {
        setStripeDetails(seedDetails);
    }, [seedDetails]);

    useEffect(() => {
        setStripeWallet(seedWallet);
    }, [seedWallet]);

    const refreshStripeDetails = useEffectEvent(async () => {
        const result = await client.query(ProfileCookFinancesStripeDetailsDocument, {}, { requestPolicy: 'network-only' }).toPromise();
        const cookLive = result.data?.currentSession.user?.cook;
        setStripeDetails(cookLive?.stripeAccountDetails ?? null);
        setStripeWallet(cookLive?.stripeWallet ?? null);
    });

    useEffect(() => {
        const key = search.stripeReturn ? 'return' : search.stripeRefresh ? 'refresh' : null;
        if (!key || !cook || handledSearchRef.current === key) {
            return;
        }
        handledSearchRef.current = key;

        void (async () => {
            setBusy(true);
            try {
                if (key === 'return') {
                    const result = await syncStatus({});
                    if (result.error || !result.data?.user.cook.stripeStatusSync.success) {
                        toast.error(t(locale, 'profileCook', 'finances.statusRefreshFailed'));
                    } else {
                        toast.success(t(locale, 'profileCook', 'finances.statusUpdated'));
                        await refreshStripeDetails();
                    }
                    await navigate({ search: financesSearchWithoutStripe(search), replace: true });
                    return;
                }

                const { returnUrl, refreshUrl } = financesUrls(locale);
                const result = await startOnboarding({ returnUrl, refreshUrl });
                const payload = result.data?.user.cook.stripeOnboardingStart;
                if (result.error || !payload) {
                    toast.error(t(locale, 'profileCook', 'finances.onboardingFailed'));
                    await navigate({ search: financesSearchWithoutStripe(search), replace: true });
                    return;
                }
                if (payload.kind === 'ONBOARDING_URL' && payload.url) {
                    window.location.assign(payload.url);
                    return;
                }
                if (payload.kind === 'ALREADY_COMPLETE') {
                    toast.success(t(locale, 'profileCook', 'finances.alreadySetUp'));
                    await refreshStripeDetails();
                } else if (payload.kind === 'NOT_APPROVED') {
                    toast.message(t(locale, 'profileCook', 'finances.mustBeApproved'));
                }
                await navigate({ search: financesSearchWithoutStripe(search), replace: true });
            } finally {
                setBusy(false);
            }
        })();
    }, [cook, locale, navigate, pathname, search, startOnboarding, syncStatus]);

    async function onStartOnboarding() {
        if (!cook?.isApprovedByAdmin) return;
        setBusy(true);
        try {
            const { returnUrl, refreshUrl } = financesUrls(locale);
            const result = await startOnboarding({ returnUrl, refreshUrl });
            const payload = result.data?.user.cook.stripeOnboardingStart;
            if (result.error || !payload) {
                toast.error(t(locale, 'profileCook', 'finances.onboardingFailed'));
                return;
            }
            if (payload.kind === 'NOT_APPROVED') {
                toast.message(t(locale, 'profileCook', 'finances.mustBeApproved'));
                return;
            }
            if (payload.kind === 'ALREADY_COMPLETE') {
                toast.success(t(locale, 'profileCook', 'finances.alreadySetUp'));
                await refreshStripeDetails();
                return;
            }
            if (payload.url) {
                window.location.assign(payload.url);
            }
        } finally {
            setBusy(false);
        }
    }

    async function onOpenDashboard() {
        setBusy(true);
        try {
            const result = await dashboardUrlCreate({});
            const url = result.data?.user.cook.stripeDashboardUrlCreate.url;
            if (result.error || !url) {
                toast.error(t(locale, 'profileCook', 'finances.dashboardFailed'));
                return;
            }
            window.location.assign(url);
        } finally {
            setBusy(false);
        }
    }

    async function onUploadGuestInvoice(bookingRequestOfferId: string, file: File) {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (!isPdf) {
            toast.error(t(locale, 'common', 'paymentDocument.invoicePdfOnly'));
            return;
        }
        setUploadingOfferId(bookingRequestOfferId);
        try {
            const uploaded = await uploadFile(file);
            const result = await attachGuestInvoice({
                bookingRequestOfferId,
                fileUploadId: uploaded.fileUploadId,
            });
            if (result.error || !result.data?.user.cook.bookingRequestOfferCookGuestInvoiceFileUploadUpdate.success) {
                toast.error(t(locale, 'common', 'paymentDocument.invoiceUploadFailed'));
            }
        } catch (error) {
            toast.error(uploadErrorMessage(error, locale));
        } finally {
            setUploadingOfferId(null);
        }
    }

    async function onRequestInvoice(bookingRequestOfferId: string) {
        setRequestingOfferId(bookingRequestOfferId);
        try {
            const result = await requestInvoice({ bookingRequestOfferId });
            if (result.error || !result.data?.user.cook.bookingRequestOfferInvoiceRequest.success) {
                toast.error(t(locale, 'common', 'paymentDocument.invoiceRequestFailed'));
                return;
            }
            toast.success(t(locale, 'common', 'paymentDocument.invoiceRequested'));
        } finally {
            setRequestingOfferId(null);
        }
    }

    async function onSync() {
        setBusy(true);
        try {
            const result = await syncStatus({});
            if (result.error || !result.data?.user.cook.stripeStatusSync.success) {
                toast.error(t(locale, 'profileCook', 'finances.statusRefreshFailed'));
                return;
            }
            toast.success(t(locale, 'profileCook', 'finances.statusUpdated'));
            await refreshStripeDetails();
        } finally {
            setBusy(false);
        }
    }

    if (!cook) {
        return null;
    }

    const primaryLabel = {
        EMPTY: t(locale, 'profileCook', 'finances.addFinances'),
        PREPARED: t(locale, 'profileCook', 'finances.continueSetup'),
        ACTIVE_WAS_RESET: t(locale, 'profileCook', 'finances.updateFinances'),
        COMPLETED: t(locale, 'profileCook', 'finances.openDashboard'),
    }[cook.stripeStatus];

    const detailsChecklist =
        stripeDetails != null && cookStripeAccountDetailsHasActionableContent(stripeDetails, cook.stripeStatus)
            ? {
                  details: stripeDetails,
                  categories: cookStripeAccountDetailsCategories(stripeDetails),
              }
            : null;

    const showWalletBalance = walletBalanceEnabled && stripeWallet != null;
    const paidOffers = cook.bookingRequestOffers ?? [];
    const calendarYears = financesCalendarYears(
        paidOffers.map((offer) => calendarYearInTimeZone(offer.bookingRequest.dateTime, timeZone)),
        search.year,
        calendarYearInTimeZone(new Date(), timeZone),
    );
    const visibleOffers =
        search.year == null
            ? paidOffers
            : paidOffers.filter((offer) => calendarYearInTimeZone(offer.bookingRequest.dateTime, timeZone) === search.year);
    const invoiceAddressCta = (
        <Button type="button" size="sm" onClick={() => setInvoiceDialogOpen(true)}>
            {t(locale, 'profileCook', 'finances.invoiceAddress.addAction')}
        </Button>
    );
    const payoutAccountConnected = cook.stripeStatus === 'COMPLETED';

    return (
        <main id="main-content" className="@container grid w-full min-w-0 content-start gap-6">
            {payoutAccountConnected ? (
                <StatusAlert
                    tone="info"
                    title={t(locale, 'profileCook', 'finances.readyTitle')}
                    action={
                        <Button asChild variant="outline" size="sm">
                            <Link to="/{-$locale}/profile/booking-request-pool">{t(locale, 'profileCook', 'finances.goToPool')}</Link>
                        </Button>
                    }
                >
                    {t(locale, 'profileCook', 'finances.readyBody')}
                </StatusAlert>
            ) : null}

            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="grid gap-2">
                    <h1 className="font-serif text-3xl/tight text-foreground">{route.title(locale)}</h1>
                    <p className="text-muted-foreground">{route.description(locale)}</p>
                </div>
                <Select
                    value={search.year != null ? String(search.year) : FINANCES_YEAR_ALL}
                    onValueChange={(value) => {
                        void navigate({
                            search: {
                                ...financesSearchWithoutStripe(search),
                                year: value === FINANCES_YEAR_ALL ? undefined : Number(value),
                            },
                            replace: true,
                        });
                    }}
                >
                    <SelectTrigger size="sm" className="min-w-32 shrink-0" aria-label={t(locale, 'profileCook', 'finances.yearFilter')}>
                        <SelectValue placeholder={t(locale, 'profileCook', 'finances.yearAll')}>
                            {search.year != null ? String(search.year) : t(locale, 'profileCook', 'finances.yearAll')}
                        </SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end">
                        <SelectItem value={FINANCES_YEAR_ALL}>{t(locale, 'profileCook', 'finances.yearAll')}</SelectItem>
                        {calendarYears.map((year) => (
                            <SelectItem key={year} value={String(year)}>
                                {year}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            {invoiceAddress != null ? (
                <section className="grid gap-3" aria-labelledby="finances-invoice-address-heading">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <h2 id="finances-invoice-address-heading" className="font-serif text-2xl/tight text-foreground">
                            {t(locale, 'profileCook', 'finances.invoiceAddress.sectionTitle')}
                        </h2>
                        <Button type="button" variant="outline" size="sm" onClick={() => setInvoiceDialogOpen(true)}>
                            {t(locale, 'profileCook', 'finances.invoiceAddress.editAction')}
                        </Button>
                    </div>
                    <CookInvoiceAddressSummary address={invoiceAddress} locale={locale} />
                </section>
            ) : null}

            <div className="grid gap-4">
                {invoiceAddress == null ? (
                    <StatusAlert
                        tone="warning"
                        title={t(locale, 'profileCook', 'finances.invoiceAddress.missingTitle')}
                        action={invoiceAddressCta}
                    >
                        {t(locale, 'profileCook', 'finances.invoiceAddress.missingBody')}
                    </StatusAlert>
                ) : null}

                {!cook.isApprovedByAdmin ? (
                    <StatusAlert tone="info" title={t(locale, 'profileCook', 'finances.approvalPending')}>
                        {t(locale, 'profileCook', 'finances.approvalPendingBody')}
                    </StatusAlert>
                ) : (
                    <>
                        {cook.stripeStatus !== 'COMPLETED' ? (
                            <StatusAlert
                                tone={cookStripeStatusTone(cook.stripeStatus)}
                                title={cookStripeStatusLabel(cook.stripeStatus, locale)}
                            >
                                {cookStripeStatusDescription(cook.stripeStatus, locale, 'cook')}
                            </StatusAlert>
                        ) : null}
                        {detailsChecklist ? (
                            <StatusAlert
                                tone={cookStripeAccountDetailsTone(detailsChecklist.details)}
                                title={cookStripeAccountDetailsTitle(detailsChecklist.details, locale)}
                            >
                                <div className="grid gap-2">
                                    {detailsChecklist.details.disabledReason != null ? (
                                        <p>{cookStripeDisabledReasonLabel(detailsChecklist.details.disabledReason, locale, 'cook')}</p>
                                    ) : null}
                                    {detailsChecklist.categories.length > 0 ? (
                                        <ul className="list-disc pl-5">
                                            {detailsChecklist.categories.map((category) => (
                                                <li key={category}>{cookStripeRequirementCategoryLabel(category, locale)}</li>
                                            ))}
                                        </ul>
                                    ) : null}
                                    {detailsChecklist.details.pendingVerification.length > 0 &&
                                    detailsChecklist.details.currentlyDue.length === 0 &&
                                    detailsChecklist.details.pastDue.length === 0 ? (
                                        <p>{t(locale, 'profileCook', 'finances.waitingStripe')}</p>
                                    ) : null}
                                    {detailsChecklist.details.detailsSubmitted &&
                                    (!detailsChecklist.details.chargesEnabled || !detailsChecklist.details.payoutsEnabled) &&
                                    cook.stripeStatus !== 'COMPLETED' ? (
                                        <p>{t(locale, 'profileCook', 'finances.chargesNotEnabled')}</p>
                                    ) : null}
                                </div>
                            </StatusAlert>
                        ) : null}
                        <CookStripeBanner
                            title={t(locale, 'profileCook', 'finances.stripeBanner.title')}
                            titleAccessory={
                                payoutAccountConnected ? (
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon-xs"
                                                className="size-5 text-green-600"
                                                aria-label={t(locale, 'profileCook', 'finances.stripeBanner.connectedLabel')}
                                            >
                                                <BadgeCheckIcon className="size-4" />
                                            </Button>
                                        </TooltipTrigger>
                                        <TooltipContent side="top" className="max-w-64 text-left text-xs/snug text-balance">
                                            {t(locale, 'profileCook', 'finances.stripeBanner.connectedTooltip')}
                                        </TooltipContent>
                                    </Tooltip>
                                ) : null
                            }
                            body={
                                payoutAccountConnected
                                    ? t(locale, 'profileCook', 'finances.stripeBanner.dashboardBody')
                                    : t(locale, 'profileCook', 'finances.stripeBanner.onboardingBody')
                            }
                            action={
                                payoutAccountConnected ? (
                                    <Button type="button" onClick={() => setTrafficDialogOpen(true)}>
                                        {t(locale, 'profileCook', 'finances.seeTraffic')}
                                    </Button>
                                ) : (
                                    <>
                                        <Button type="button" disabled={busy} onClick={() => void onStartOnboarding()}>
                                            {primaryLabel}
                                            <ExternalLinkIcon />
                                        </Button>
                                        {cook.stripeStatus !== 'EMPTY' ? (
                                            <Button type="button" variant="outline" disabled={busy} onClick={() => void onSync()}>
                                                {t(locale, 'profileCook', 'finances.notUpdatedYet')}
                                            </Button>
                                        ) : null}
                                    </>
                                )
                            }
                        />
                    </>
                )}
            </div>

            <section className="grid gap-3" aria-labelledby="finances-events-heading">
                <div className="grid gap-1">
                    <h2 id="finances-events-heading" className="font-serif text-2xl/tight text-foreground">
                        {t(locale, 'profileCook', 'finances.eventsTitle')}
                    </h2>
                    <p className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'finances.eventsBody')}</p>
                </div>
                {paidOffers.length === 0 ? (
                    <p className="text-muted-foreground">{t(locale, 'profileCook', 'finances.eventsEmpty')}</p>
                ) : visibleOffers.length === 0 ? (
                    <p className="text-muted-foreground">{t(locale, 'profileCook', 'finances.eventsEmptyYear')}</p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>{t(locale, 'profileCook', 'finances.eventsEvent')}</TableHead>
                                <InvoiceTableHead
                                    title={t(locale, 'profileCook', 'finances.eventsInvoiceAmount')}
                                    helpLabel={t(locale, 'profileCook', 'finances.help.invoiceAmountLabel')}
                                    helpBody={t(locale, 'profileCook', 'finances.help.invoiceAmountBody')}
                                />
                                <InvoiceTableHead
                                    title={t(locale, 'profileCook', 'finances.eventsPayout')}
                                    helpLabel={t(locale, 'profileCook', 'finances.help.payoutLabel')}
                                    helpBody={t(locale, 'profileCook', 'finances.help.payoutBody')}
                                />
                                <TableHead>{t(locale, 'profileCook', 'finances.eventsPeopleeatInvoice')}</TableHead>
                                <TableHead>{t(locale, 'profileCook', 'finances.eventsGuestInvoice')}</TableHead>
                                <TableHead>
                                    <span className="sr-only">{t(locale, 'profileCook', 'finances.eventsOpen')}</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {visibleOffers.map((offer) => {
                                const eventMeta = [
                                    formatDate(offer.bookingRequest.dateTime, { locale, timeZone, dateStyle: 'medium' }),
                                    offer.bookingRequest.user.display,
                                    offer.bookingRequest.exactEventAddress.city || null,
                                ]
                                    .filter(Boolean)
                                    .join(' · ');
                                return (
                                    <TableRow key={offer.bookingRequestOfferId}>
                                        <TableCell>
                                            <div className="grid gap-0.5">
                                                <span>{offer.bookingRequest.occasion}</span>
                                                <span className="text-xs text-muted-foreground">{eventMeta}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="tabular-nums">
                                            {formatCurrency(bookingRequestOfferCateringTotalCents(offer), { locale })}
                                        </TableCell>
                                        <TableCell className="tabular-nums">{formatCurrency(offer.payoutCentsCook, { locale })}</TableCell>
                                        <TableCell>
                                            <BookingRequestOfferInvoiceListCell
                                                locale={locale}
                                                timeZone={timeZone}
                                                file={offer.cookInvoiceFileUpload}
                                                previewFile={offer.cookStatementFileUpload}
                                                requestedAt={offer.cookInvoiceRequestedAt}
                                                kind="peopleeat"
                                                bookingRequestId={offer.bookingRequest.bookingRequestId}
                                                requestedLabel={t(locale, 'profileCook', 'finances.invoiceRequested')}
                                                busy={requestingOfferId === offer.bookingRequestOfferId}
                                                onRequestPrepare={() => {
                                                    if (invoiceAddress == null) {
                                                        setInvoiceDialogOpen(true);
                                                        return false;
                                                    }
                                                    return true;
                                                }}
                                                onRequest={() => void onRequestInvoice(offer.bookingRequestOfferId)}
                                            />
                                        </TableCell>
                                        <TableCell>
                                            <div className="grid justify-items-start gap-1">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        setGuestInvoiceDetailsOffer(offer);
                                                        setGuestInvoiceDetailsOpen(true);
                                                    }}
                                                >
                                                    {t(locale, 'profileCook', 'finances.eventsBillingDetails')}
                                                </Button>
                                                <BookingRequestOfferInvoiceListCell
                                                    locale={locale}
                                                    timeZone={timeZone}
                                                    file={offer.cookGuestInvoiceFileUpload}
                                                    previewFile={offer.cookGuestInvoiceWorksheetFileUpload}
                                                    worksheetPreview
                                                    requestedAt={offer.cookGuestInvoiceRequestedAt}
                                                    kind="cookGuest"
                                                    bookingRequestId={offer.bookingRequest.bookingRequestId}
                                                    requestedLabel={t(locale, 'profileCook', 'finances.guestInvoiceRequested')}
                                                    busy={uploadingOfferId === offer.bookingRequestOfferId}
                                                    onUpload={(file) => void onUploadGuestInvoice(offer.bookingRequestOfferId, file)}
                                                />
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <Button type="button" variant="outline" size="sm" asChild>
                                                <Link
                                                    to="/{-$locale}/profile/booking-request-offers/$bookingRequestOfferId"
                                                    params={{ bookingRequestOfferId: offer.bookingRequestOfferId }}
                                                >
                                                    {t(locale, 'profileCook', 'finances.eventsOpen')}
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
            </section>

            <Dialog open={trafficDialogOpen} onOpenChange={setTrafficDialogOpen}>
                <DialogContent className="flex max-h-[min(40rem,calc(100vh-2rem))] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
                    <DialogHeader className="shrink-0 px-6 pt-6">
                        <DialogTitle>{t(locale, 'profileCook', 'finances.trafficTitle')}</DialogTitle>
                        <DialogDescription>{t(locale, 'profileCook', 'finances.trafficBody')}</DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                        {showWalletBalance ? (
                            <div className="grid gap-6">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="grid gap-1">
                                        <p className="text-sm text-muted-foreground">
                                            {t(locale, 'common', 'stripe.transactionStatus.AVAILABLE')}
                                        </p>
                                        <p className="text-2xl/tight font-semibold tabular-nums text-foreground">
                                            {formatCurrency(stripeWallet.availableCents, { locale })}
                                        </p>
                                    </div>
                                    <div className="grid gap-1">
                                        <p className="text-sm text-muted-foreground">
                                            {t(locale, 'common', 'stripe.transactionStatus.PENDING')}
                                        </p>
                                        <p className="text-2xl/tight font-semibold tabular-nums text-foreground">
                                            {formatCurrency(stripeWallet.pendingCents, { locale })}
                                        </p>
                                    </div>
                                </div>
                                <p className="text-sm text-muted-foreground">{t(locale, 'profileCook', 'finances.balanceHint')}</p>
                                {stripeWallet.transactions.length === 0 ? (
                                    <p className="text-muted-foreground">{t(locale, 'profileCook', 'finances.noActivity')}</p>
                                ) : (
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>{t(locale, 'profileCook', 'finances.eventsDate')}</TableHead>
                                                <TableHead>{t(locale, 'profileCook', 'finances.trafficKind')}</TableHead>
                                                <TableHead>{t(locale, 'profileCook', 'finances.trafficStatus')}</TableHead>
                                                <TableHead className="text-right">
                                                    {t(locale, 'profileCook', 'finances.eventsPayout')}
                                                </TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {stripeWallet.transactions.map((txn) => (
                                                <TableRow key={txn.balanceTransactionId} className="[&>td]:align-top">
                                                    <TableCell>
                                                        {formatDate(txn.createdAt, { locale, timeZone, dateStyle: 'medium' })}
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="grid gap-0.5">
                                                            <span>{cookStripeBalanceTransactionKindLabel(txn.kind, locale)}</span>
                                                            {txn.description ? (
                                                                <span className="text-xs text-muted-foreground">{txn.description}</span>
                                                            ) : null}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>{cookStripeBalanceTransactionStatusLabel(txn.status, locale)}</TableCell>
                                                    <TableCell
                                                        className={cn(
                                                            'text-right tabular-nums',
                                                            txn.netCents < 0 ? 'text-destructive' : 'text-foreground',
                                                        )}
                                                    >
                                                        {formatCurrency(txn.netCents, { locale })}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                )}
                            </div>
                        ) : (
                            <p className="text-muted-foreground">{t(locale, 'profileCook', 'finances.trafficWalletOff')}</p>
                        )}
                    </div>
                    <DialogFooter className="shrink-0 border-t bg-background px-6 py-4">
                        <Button type="button" disabled={busy} onClick={() => void onOpenDashboard()}>
                            {t(locale, 'profileCook', 'finances.openDashboard')}
                            <ExternalLinkIcon />
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <CookInvoiceAddressDialog
                open={invoiceDialogOpen}
                onOpenChange={setInvoiceDialogOpen}
                invoiceAddress={invoiceAddress}
                travelOrigin={cook.exactTravelOriginAddress ?? null}
                seed={{ firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', email: user?.emailAddress ?? '' }}
            />
            <CookGuestInvoiceFactsDialog
                open={guestInvoiceDetailsOpen}
                onOpenChange={setGuestInvoiceDetailsOpen}
                locale={locale}
                amountCents={guestInvoiceDetailsOffer != null ? bookingRequestOfferCateringTotalCents(guestInvoiceDetailsOffer) : 0}
                invoiceAddress={guestInvoiceDetailsOffer?.bookingRequest.invoiceAddress ?? null}
            />
        </main>
    );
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

function CookInvoiceAddressSummary({ address, locale }: { address: GqlCInvoiceAddress; locale: Locale }) {
    const country = formatCountryName(address.country, { locale });
    return (
        <address className="grid gap-0.5 text-sm/relaxed text-foreground not-italic">
            {address.companyName ? <span>{address.companyName}</span> : null}
            <span>
                {address.firstName} {address.lastName}
            </span>
            <span>{address.line1}</span>
            {address.line2 ? <span>{address.line2}</span> : null}
            <span>
                {address.postalCode} {address.city}
            </span>
            {country ? <span>{country}</span> : <span>{address.country}</span>}
            {address.email ? <span>{address.email}</span> : null}
        </address>
    );
}
