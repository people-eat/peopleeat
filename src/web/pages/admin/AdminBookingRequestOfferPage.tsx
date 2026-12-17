import { Link, useRouter } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import {
    BanknoteIcon,
    CheckIcon,
    CopyIcon,
    ExternalLinkIcon,
    FileTextIcon,
    MessageSquareIcon,
    StarIcon,
    UtensilsCrossedIcon,
    VideoIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { createRequest, useClient, useMutation } from 'urql';
import { pipe, subscribe } from 'wonka';

import { t } from '../../../i18n/t';
import {
    bookingRequestOfferChatCanSend,
    bookingRequestPaidParticipants,
    formatCurrency,
    formatDate,
    formatDateTime,
    userDisplayName,
} from '../../../shared';
import { bookingRequestOfferStatusHue, bookingRequestOfferStatusLabel } from '../../../shared/bookingRequestOfferStatus';
import { uploadErrorMessage, uploadFile } from '../../chat/fileUpload';
import { AdminBookingRequestOfferCallRecordingsSection } from '../../components/AdminBookingRequestOfferCallRecordingsSection';
import {
    adminBookingRequestOfferPaymentStatusDescription,
    adminBookingRequestOfferPaymentStatusLabel,
    adminBookingRequestOfferPaymentStatusTone,
    adminBookingRequestOfferPlannedPullPastNote,
} from '../../components/adminBookingRequestOfferPaymentStatus';
import { AdminBookingRequestOfferTestimonialsSection } from '../../components/AdminBookingRequestOfferTestimonialsSection';
import { AdminOfferPartyCards } from '../../components/AdminOfferPartyCards';
import { AdminPageChrome } from '../../components/AdminPageChrome';
import { AdminPinnedFooterLayout } from '../../components/AdminPinnedFooterLayout';
import { AdminQueuedJobsSection } from '../../components/AdminQueuedJobsSection';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '../../components/base/alert-dialog';
import { Button } from '../../components/base/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/base/card';
import { Separator } from '../../components/base/separator';
import { StatusAlert } from '../../components/base/status-alert';
import { StatusBadge } from '../../components/base/status-badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/base/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/base/tooltip';
import { BookingRequestOfferAttentionBanner } from '../../components/BookingRequestOfferAttentionBanner';
import { BookingRequestOfferCallControls } from '../../components/BookingRequestOfferCallPanel';
import { BookingRequestOfferCallSessionProvider } from '../../components/BookingRequestOfferCallSession';
import { BookingRequestOfferCallTab } from '../../components/BookingRequestOfferCallTab';
import { BookingRequestOfferChat } from '../../components/BookingRequestOfferChat';
import {
    BookingRequestOfferParticipantAmendmentAdminPanel,
    BookingRequestOfferParticipantAmendmentAdminPendingAlert,
} from '../../components/BookingRequestOfferParticipantAmendmentPanel';
import {
    BookingRequestOfferPaymentDocumentPanel,
    bookingRequestOfferPaymentDocumentVisible,
} from '../../components/BookingRequestOfferPaymentDocumentPanel';
import { BookingRequestOfferCostOverviewPanel } from '../../components/BookingRequestOfferPriceConfigurationPanel';
import { BookingStatusPill } from '../../components/BookingStatusPill';
import { CookMenuCard } from '../../components/CookMenuCard';
import { CostBreakdownPanel } from '../../components/CostBreakdownPanel';
import { OfferMenuConfigured } from '../../components/OfferMenuConfigured';
import type {
    GqlCAdminBookingRequestOfferInvoiceKind,
    GqlCAdminBookingRequestOfferPageOfferFragment,
    GqlCAdminBookingRequestOfferPageQuery,
    GqlCAdminBookingRequestOfferPageRequestFragment,
    GqlCAdminCookPayoutBlockedReason,
    GqlCBookingRequestOfferPaymentStatus,
} from '../../graphql/generated';
import {
    AdminBookingRequestOfferCallCreateDocument,
    AdminBookingRequestOfferCallJoinDocument,
    AdminBookingRequestOfferCallLeaveDocument,
    AdminBookingRequestOfferCallSlotDeclineDocument,
    AdminBookingRequestOfferChatMessageCreateDocument,
    AdminBookingRequestOfferChatMessageDeleteDocument,
    AdminBookingRequestOfferChatMessageReactionUpsertDocument,
    AdminBookingRequestOfferChatMessageUpdateDocument,
    AdminBookingRequestOfferChatMessageVisibilityUpdateDocument,
    AdminBookingRequestOfferInvoiceFileUploadUpdateDocument,
    AdminBookingRequestOfferPageUpdatesDocument,
    AdminBookingRequestOfferPaymentDocumentsRegenerateDocument,
    AdminBookingRequestOfferPayoutAlreadyTookPlaceCheckDocument,
    AdminBookingRequestOfferPayoutMarkOutOfSystemDocument,
    AdminBookingRequestOfferPayoutReleaseDocument,
    AdminBookingRequestOfferPreparationsClearDocument,
} from '../../graphql/generated';
import { useLocale } from '../../hooks/useLocale';
import { useTimeZone } from '../../hooks/useTimeZone';
import { bookingPaymentPullIsPast } from '../../utils/bookingPaymentPullIsPast';
import type { Locale } from '../../utils/locale';

import { AdminBookingRequestOfferHandoverDialog } from './AdminBookingRequestOfferHandoverDialog';
import { adminBookingRequestCustomerLabel } from './adminBookingRequestsColumns';
import { adminStubRouteBySlug, adminStubRouteTitle } from './adminCatalog';

const listRoute = adminStubRouteBySlug('booking-requests');

export function adminBookingRequestOfferPageTitle(locale: Locale): string {
    return t(locale, 'admin', 'pages.bookingRequestOffer.title');
}
export function adminBookingRequestOfferPageDescription(locale: Locale): string {
    return t(locale, 'admin', 'pages.bookingRequestOffer.description');
}

const OFFER_TABS = ['chat', 'offer', 'costs', 'menu', 'call', 'testimonial'] as const;

export type AdminBookingRequestOfferTab = (typeof OFFER_TABS)[number];

export type AdminBookingRequestOfferSearch = {
    tab?: AdminBookingRequestOfferTab;
};

function isOfferTab(value: unknown): value is AdminBookingRequestOfferTab {
    return typeof value === 'string' && (OFFER_TABS as readonly string[]).includes(value);
}

export function parseAdminBookingRequestOfferSearch(search: Record<string, unknown>): AdminBookingRequestOfferSearch {
    // Legacy `schedule` deep links resolve to the merged Call tab.
    const raw = search.tab === 'schedule' ? 'call' : search.tab;
    const tab = isOfferTab(raw) ? raw : undefined;
    return { tab };
}

function resolveOfferTab(
    tab: AdminBookingRequestOfferTab | undefined,
    visible: ReadonlySet<AdminBookingRequestOfferTab>,
): AdminBookingRequestOfferTab {
    if (tab && isOfferTab(tab) && visible.has(tab)) return tab;
    return 'chat';
}

type OfferTabDef = {
    id: AdminBookingRequestOfferTab;
    labelKey:
        | 'bookingRequestOffer.tabs.chat'
        | 'bookingRequestOffer.tabs.offer'
        | 'bookingRequestOffer.tabs.costs'
        | 'bookingRequestOffer.tabs.menu'
        | 'bookingRequestOffer.tabs.call'
        | 'bookingRequestOffer.tabs.testimonial';
    Icon: LucideIcon;
};

const OFFER_TAB_DEFS: readonly OfferTabDef[] = [
    { id: 'chat', labelKey: 'bookingRequestOffer.tabs.chat', Icon: MessageSquareIcon },
    { id: 'offer', labelKey: 'bookingRequestOffer.tabs.offer', Icon: FileTextIcon },
    { id: 'costs', labelKey: 'bookingRequestOffer.tabs.costs', Icon: BanknoteIcon },
    { id: 'menu', labelKey: 'bookingRequestOffer.tabs.menu', Icon: UtensilsCrossedIcon },
    { id: 'call', labelKey: 'bookingRequestOffer.tabs.call', Icon: VideoIcon },
    { id: 'testimonial', labelKey: 'bookingRequestOffer.tabs.testimonial', Icon: StarIcon },
];

export function adminBookingRequestOfferPageVariables(bookingRequestId: string, bookingRequestOfferId: string) {
    return { bookingRequestId, bookingRequestOfferId };
}

function CopyValueButton({ text }: { text: string }) {
    const locale = useLocale();
    const [copied, setCopied] = useState(false);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const idleLabel = t(locale, 'admin', 'copy.copy');
    const ariaLabel = copied ? t(locale, 'admin', 'copy.copied') : idleLabel;

    useEffect(() => {
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, []);

    const onCopy = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(t(locale, 'admin', 'copy.copiedToClipboard'));
        } catch {
            toast.error(t(locale, 'admin', 'copy.couldNotCopyToClipboard'));
        }
        setCopied(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), 1500);
    }, [text, locale]);

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={ariaLabel}
                    onClick={() => void onCopy()}
                    className="opacity-70 hover:opacity-100"
                >
                    {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
                </Button>
            </TooltipTrigger>
            <TooltipContent>{ariaLabel}</TooltipContent>
        </Tooltip>
    );
}

function DetailField({ label, value, mono, copyText }: { label: string; value: ReactNode; mono?: boolean; copyText?: string }) {
    return (
        <div className="grid gap-1">
            <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
            <dd className="flex min-w-0 items-start gap-1">
                <div
                    className={
                        mono ? 'min-w-0 flex-1 font-mono text-xs break-all text-foreground' : 'min-w-0 flex-1 text-sm text-foreground'
                    }
                >
                    {value}
                </div>
                {copyText != null ? (
                    <div className="flex shrink-0 items-center gap-0.5">
                        <CopyValueButton text={copyText} />
                    </div>
                ) : null}
            </dd>
        </div>
    );
}

function PlannedPaymentPullValue({
    plannedPaymentPullDateTime,
    paymentStatus,
    locale,
    timeZone,
}: {
    plannedPaymentPullDateTime: string;
    paymentStatus: GqlCBookingRequestOfferPaymentStatus;
    locale: Locale;
    timeZone: string;
}) {
    const pastNote = bookingPaymentPullIsPast(plannedPaymentPullDateTime)
        ? adminBookingRequestOfferPlannedPullPastNote(paymentStatus, locale)
        : null;

    return (
        <div className="grid gap-1">
            <span>
                {formatDateTime(plannedPaymentPullDateTime, {
                    locale,
                    timeZone,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                })}
            </span>
            {pastNote != null ? <p className="text-xs text-muted-foreground">{pastNote}</p> : null}
        </div>
    );
}

function AcceptStatusBadge({ value, locale }: { value: boolean | null | undefined; locale: Locale }) {
    if (value == null) {
        return <StatusBadge tone="info">{t(locale, 'admin', 'copy.open')}</StatusBadge>;
    }
    if (value) {
        return <StatusBadge tone="success">{t(locale, 'admin', 'copy.yes')}</StatusBadge>;
    }
    return <StatusBadge tone="error">{t(locale, 'admin', 'copy.no')}</StatusBadge>;
}

function OfferCostViews({
    offer,
    request,
    locale,
}: {
    offer: GqlCAdminBookingRequestOfferPageOfferFragment;
    request: GqlCAdminBookingRequestOfferPageRequestFragment | null;
    locale: Locale;
}) {
    const adults = request?.participants.filter((participant) => participant.type === 'ADULT').length ?? 0;
    const discounted = request?.participants.filter((participant) => participant.type === 'DISCOUNTED').length ?? 0;
    const paid = bookingRequestPaidParticipants(adults, discounted);
    const pricePerPersonCents = paid > 0 ? Math.round(offer.menuPriceCents / paid) : 0;
    const showCookView = paid > 0 && offer.menuPriceCents > 0;

    return (
        <div className="grid items-start gap-4 @3xl:grid-cols-2">
            <div className="grid gap-3">
                <h2 className="text-sm font-medium text-foreground">{t(locale, 'admin', 'copy.customerView')}</h2>
                <Card className="gap-4 py-4">
                    <CardContent className="px-4">
                        <CostBreakdownPanel
                            locale={locale}
                            lineItems={offer.costBreakdown.lineItems}
                            totalBeforeDiscount={offer.costBreakdown.totalBeforeDiscount}
                            total={offer.costBreakdown.total}
                            footer={t(locale, 'admin', 'copy.travelToAndFromTheVenueIsIncludedInTheTotalPrice')}
                        />
                    </CardContent>
                </Card>
            </div>
            {showCookView ? (
                <div className="grid gap-3">
                    <h2 className="text-sm font-medium text-foreground">{t(locale, 'admin', 'copy.cookView')}</h2>
                    <BookingRequestOfferCostOverviewPanel
                        locale={locale}
                        viewer="admin"
                        participantsAdult={adults}
                        participantsDiscounted={discounted}
                        pricePerPersonCents={pricePerPersonCents}
                        travelExpensesCents={offer.travelExpensesCents}
                        menuPriceCents={offer.menuPriceCents}
                        storedPrice={{
                            platformFeeCentsCook: offer.platformFeeCentsCook,
                            platformFeeCentsCustomer: offer.platformFeeCentsCustomer,
                            paymentProviderFeeCents: offer.paymentProviderFeeCents,
                            payoutCentsCook: offer.payoutCentsCook,
                            totalWithoutDiscountsCentsCustomer: offer.totalWithoutDiscountsCentsCustomer,
                        }}
                    />
                </div>
            ) : null}
        </div>
    );
}

function cookPayoutBlockedReasonMessage(reason: GqlCAdminCookPayoutBlockedReason | null | undefined, locale: Locale): string {
    if (reason == null) {
        return t(locale, 'admin', 'copy.cookCannotReceiveAPayoutRightNow');
    }
    if (reason === 'MISSING_STRIPE_ACCOUNT') {
        return t(locale, 'admin', 'copy.theCookHasNotConnectedAStripeAccountYet');
    }
    if (reason === 'STRIPE_PAYOUTS_DISABLED') {
        return t(locale, 'admin', 'copy.stripePayoutsAreNotEnabledOnThisAccountYet');
    }
    return t(locale, 'admin', 'copy.cookStripeAccountInactive');
}

function offerPayoutDue(offer: GqlCAdminBookingRequestOfferPageOfferFragment, now: Date = new Date()): boolean {
    if (offer.paymentStatus !== 'PAYED') return false;
    if (offer.payoutDateTime != null) return false;
    if (offer.plannedPayoutDateTime == null) return false;
    return new Date(offer.plannedPayoutDateTime).getTime() <= now.getTime();
}

function offerPayoutDone(offer: GqlCAdminBookingRequestOfferPageOfferFragment): boolean {
    if (offer.payoutDateTime != null) return true;
    return offer.paymentStatus === 'TRANSFERRED' || offer.paymentStatus === 'PAYED_OUT_OF_SYSTEM';
}

function offerPayoutAlreadyTookPlaceCheckable(offer: GqlCAdminBookingRequestOfferPageOfferFragment): boolean {
    return offerPayoutDue(offer) || offer.paymentStatus === 'PAYED_OUT_OF_SYSTEM';
}

function canHandOverOffer(
    offer: GqlCAdminBookingRequestOfferPageOfferFragment,
    request: GqlCAdminBookingRequestOfferPageRequestFragment | null,
): boolean {
    if (!(offer.userAccepted === true && offer.cookAccepted === true)) return false;
    if (!request?.dateTime) return false;
    return new Date(request.dateTime).getTime() > Date.now();
}

export function AdminBookingRequestOfferPage({
    data,
    search,
    bookingRequestId,
    bookingRequestOfferId,
}: {
    data: GqlCAdminBookingRequestOfferPageQuery;
    search: AdminBookingRequestOfferSearch;
    bookingRequestId: string;
    bookingRequestOfferId: string;
}) {
    const locale = useLocale();
    const timeZone = useTimeZone();
    const router = useRouter();
    const client = useClient();
    const seedAdmin = data.currentSession.user?.admin ?? null;
    const seedOffer = seedAdmin?.bookingRequestOffer ?? null;
    const seedRequest = seedAdmin?.bookingRequest ?? null;
    const offerMatches =
        seedOffer != null && seedOffer.bookingRequestOfferId === bookingRequestOfferId && seedOffer.bookingRequestId === bookingRequestId;

    const [offer, setOffer] = useState<GqlCAdminBookingRequestOfferPageOfferFragment | null>(offerMatches ? seedOffer : null);
    const [request, setRequest] = useState<GqlCAdminBookingRequestOfferPageRequestFragment | null>(seedRequest);
    const [handoverOpen, setHandoverOpen] = useState(false);
    const [, sendChatMessage] = useMutation(AdminBookingRequestOfferChatMessageCreateDocument);
    const [, upsertOfferChatReaction] = useMutation(AdminBookingRequestOfferChatMessageReactionUpsertDocument);
    const [, updateChatMessage] = useMutation(AdminBookingRequestOfferChatMessageUpdateDocument);
    const [, updateChatMessageVisibility] = useMutation(AdminBookingRequestOfferChatMessageVisibilityUpdateDocument);
    const [, deleteChatMessage] = useMutation(AdminBookingRequestOfferChatMessageDeleteDocument);

    const showSchedule = offer != null && (offer.cook.callSchedulingEnabled || offer.callBookings.length > 0);
    const showTestimonialTab =
        offer != null && (offer.status === 'COMPLETED' || offer.customerTestimonial != null || offer.cookTestimonial != null);
    const visibleTabs = useMemo(() => {
        const ids = new Set<AdminBookingRequestOfferTab>(['chat', 'offer', 'costs', 'menu', 'call']);
        if (showTestimonialTab) ids.add('testimonial');
        return ids;
    }, [showTestimonialTab]);
    const tab = resolveOfferTab(search.tab, visibleTabs);
    const visibleTabDefs = OFFER_TAB_DEFS.filter((entry) => visibleTabs.has(entry.id));
    const crumbRequestLabel = request?.occasion.trim() || adminBookingRequestOfferPageTitle(locale);
    const crumbOfferLabel = offer ? userDisplayName(offer.cook.user) : adminBookingRequestOfferPageTitle(locale);
    const pendingCall = offer?.callBookings.find((booking) => booking.status === 'PENDING') ?? null;
    const confirmedCall = offer?.callBookings.find((booking) => booking.status === 'CONFIRMED') ?? null;

    useEffect(() => {
        setOffer(offerMatches ? seedOffer : null);
        setRequest(seedRequest);
    }, [offerMatches, seedOffer, seedRequest]);

    useEffect(() => {
        if (!seedAdmin) return;
        const subscription = createRequest(AdminBookingRequestOfferPageUpdatesDocument, {
            bookingRequestId,
            bookingRequestOfferId,
        });
        const { unsubscribe } = pipe(
            client.executeSubscription(subscription),
            subscribe((result) => {
                const next = result.data?.adminUpdates;
                if (!next) return;
                if (next.bookingRequestOffer?.bookingRequestOfferId === bookingRequestOfferId) {
                    setOffer(next.bookingRequestOffer);
                }
                if (next.bookingRequest) setRequest(next.bookingRequest);
            }),
        );
        return unsubscribe;
    }, [bookingRequestId, bookingRequestOfferId, client, seedAdmin]);

    const canSend = offer != null && bookingRequestOfferChatCanSend(offer.status);
    const canHandover = offer != null && canHandOverOffer(offer, request);
    const handoverCooks = (request?.cooksInTravelRadius ?? []).map((row) => ({
        cookId: row.cook.cookId,
        estimatedTravelDistanceKm: row.estimatedTravelDistanceKm,
        city: row.cook.exactTravelOriginAddress?.city,
        firstName: row.cook.user.firstName,
        lastName: row.cook.user.lastName,
    }));

    return (
        <>
            <AdminPageChrome
                crumbs={[
                    { label: adminStubRouteTitle(listRoute.slug, locale), to: '/{-$locale}/admin/booking-requests' },
                    {
                        label: crumbRequestLabel,
                        to: '/{-$locale}/admin/booking-requests/$bookingRequestId',
                        params: { bookingRequestId },
                    },
                    { label: crumbOfferLabel },
                ]}
                contentClassName="min-h-0 overflow-hidden gap-0"
            >
                <BookingRequestOfferCallSessionProvider
                    bookingRequestOfferId={bookingRequestOfferId}
                    createDocument={AdminBookingRequestOfferCallCreateDocument}
                    joinDocument={AdminBookingRequestOfferCallJoinDocument}
                    leaveDocument={AdminBookingRequestOfferCallLeaveDocument}
                >
                    {(call) => (
                        <AdminPinnedFooterLayout
                            className="@container min-w-0"
                            contentScroll={false}
                            contentClassName="flex w-full min-w-0 flex-col pb-0"
                            footer={
                                call.inCall ? (
                                    <BookingRequestOfferCallControls />
                                ) : offer && (tab === 'offer' || tab === 'costs' || (tab === 'menu' && offer.configuredMenu)) ? (
                                    <>
                                        {tab === 'offer' ? (
                                            <>
                                                <Button type="button" variant="outline" asChild>
                                                    <Link
                                                        to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId/edit"
                                                        params={{ bookingRequestId, bookingRequestOfferId }}
                                                    >
                                                        {t(locale, 'admin', 'copy.editOffer')}
                                                    </Link>
                                                </Button>
                                                {canHandover ? (
                                                    <Button type="button" variant="outline" onClick={() => setHandoverOpen(true)}>
                                                        {t(locale, 'admin', 'copy.handOver')}
                                                    </Button>
                                                ) : null}
                                            </>
                                        ) : null}
                                        {tab === 'menu' && offer.configuredMenu ? (
                                            <Button type="button" variant="outline" asChild>
                                                <Link
                                                    to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId/edit-configured-menu"
                                                    params={{ bookingRequestId, bookingRequestOfferId }}
                                                >
                                                    {t(locale, 'admin', 'copy.editMenu')}
                                                </Link>
                                            </Button>
                                        ) : null}
                                        {tab === 'costs' ? (
                                            <Button type="button" variant="outline" asChild>
                                                <Link
                                                    to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId/edit-price"
                                                    params={{ bookingRequestId, bookingRequestOfferId }}
                                                >
                                                    {t(locale, 'admin', 'copy.editPrice')}
                                                </Link>
                                            </Button>
                                        ) : null}
                                    </>
                                ) : undefined
                            }
                        >
                            {offer ? (
                                <>
                                    <div className="grid shrink-0 gap-2 px-4 pb-1">
                                        <div className="flex flex-wrap items-center justify-end gap-3">
                                            <BookingStatusPill hue={bookingRequestOfferStatusHue(offer.status)}>
                                                {bookingRequestOfferStatusLabel(offer.status, locale, 'admin')}
                                            </BookingStatusPill>
                                        </div>
                                        {offer.participantAmendment ? (
                                            <BookingRequestOfferParticipantAmendmentAdminPendingAlert
                                                locale={locale}
                                                amendment={offer.participantAmendment}
                                                action={
                                                    tab !== 'costs' ? (
                                                        <Button type="button" size="sm" variant="outline" asChild>
                                                            <Link
                                                                to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                                params={{ bookingRequestId, bookingRequestOfferId }}
                                                                search={{ tab: 'costs' }}
                                                                replace
                                                            >
                                                                {t(locale, 'admin', 'copy.viewCosts')}
                                                            </Link>
                                                        </Button>
                                                    ) : undefined
                                                }
                                            />
                                        ) : null}
                                        {pendingCall && showSchedule ? (
                                            <BookingRequestOfferAttentionBanner
                                                message={t(
                                                    locale,
                                                    'admin',
                                                    pendingCall.initiator === 'CUSTOMER'
                                                        ? 'copy.callRequestPendingCustomerAwaitingChef'
                                                        : 'copy.callRequestPendingChefAwaitingCustomer',
                                                )}
                                                actionLabel={t(locale, 'admin', 'copy.viewCall')}
                                                actionLink={
                                                    tab !== 'call'
                                                        ? {
                                                              to: '/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId',
                                                              params: { bookingRequestId, bookingRequestOfferId },
                                                              search: { tab: 'call' },
                                                          }
                                                        : undefined
                                                }
                                            />
                                        ) : null}
                                    </div>

                                    <Tabs value={tab} className="flex min-h-0 flex-1 flex-col gap-0">
                                        <div className="px-4">
                                            <TabsList
                                                variant="line"
                                                className="shrink-0"
                                                aria-label={t(locale, 'admin', 'copy.offerSections')}
                                            >
                                                {visibleTabDefs.map(({ id, labelKey, Icon }) => (
                                                    <TabsTrigger key={id} value={id} asChild>
                                                        <Link
                                                            to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                            params={{ bookingRequestId, bookingRequestOfferId }}
                                                            search={{ tab: id === 'chat' ? undefined : id }}
                                                            replace
                                                        >
                                                            <Icon aria-hidden />
                                                            {t(locale, 'admin', labelKey)}
                                                        </Link>
                                                    </TabsTrigger>
                                                ))}
                                            </TabsList>
                                        </div>

                                        <TabsContent
                                            value="chat"
                                            className="mt-4 flex min-h-0 flex-1 flex-col gap-3 data-[state=inactive]:hidden"
                                        >
                                            {offer.activeCallRoom?.status === 'ACTIVE' ||
                                            (!pendingCall && confirmedCall && showSchedule) ? (
                                                <div className="grid shrink-0 gap-3 px-4">
                                                    {offer.activeCallRoom?.status === 'ACTIVE' ? (
                                                        <StatusAlert
                                                            tone="info"
                                                            title={t(locale, 'admin', 'copy.callInProgress')}
                                                            action={
                                                                <Button type="button" size="sm" asChild>
                                                                    <Link
                                                                        to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                                        params={{ bookingRequestId, bookingRequestOfferId }}
                                                                        search={{ tab: 'call' }}
                                                                        replace
                                                                    >
                                                                        {t(locale, 'admin', 'copy.goToCall')}
                                                                    </Link>
                                                                </Button>
                                                            }
                                                        >
                                                            {t(locale, 'admin', 'copy.aVideoCallForThisOfferIsActive')}
                                                        </StatusAlert>
                                                    ) : null}
                                                    {!pendingCall && confirmedCall && showSchedule ? (
                                                        <StatusAlert
                                                            tone="info"
                                                            title={t(locale, 'admin', 'copy.discoveryCallConfirmed')}
                                                            action={
                                                                <Button type="button" size="sm" asChild>
                                                                    <Link
                                                                        to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                                        params={{ bookingRequestId, bookingRequestOfferId }}
                                                                        search={{ tab: 'call' }}
                                                                        replace
                                                                    >
                                                                        {t(locale, 'admin', 'copy.viewCall')}
                                                                    </Link>
                                                                </Button>
                                                            }
                                                        >
                                                            {t(locale, 'admin', 'copy.theConfirmedAppointmentIsOnTheCallTabReadOnly')}
                                                        </StatusAlert>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                            <BookingRequestOfferChat
                                                messages={offer.messages}
                                                canSend={canSend}
                                                peers={[
                                                    ...(request
                                                        ? [
                                                              {
                                                                  display: adminBookingRequestCustomerLabel(request.customer),
                                                                  profilePictureUrl: request.customer.profilePicture?.url,
                                                                  userId: request.customer.userId,
                                                              },
                                                          ]
                                                        : []),
                                                    {
                                                        display: userDisplayName(offer.cook.user),
                                                        profilePictureUrl: offer.cook.user.profilePicture?.url,
                                                        userId: offer.cook.user.userId,
                                                    },
                                                ]}
                                                callTimePeers={[
                                                    ...(request
                                                        ? [
                                                              {
                                                                  name: adminBookingRequestCustomerLabel(request.customer),
                                                                  timeZone: request.customer.timeZone,
                                                              },
                                                          ]
                                                        : []),
                                                    { name: userDisplayName(offer.cook.user), timeZone: offer.cook.user.timeZone },
                                                ]}
                                                viewerRole="admin"
                                                onSend={async (message, fileUploadIds) => {
                                                    const result = await sendChatMessage({ bookingRequestOfferId, message, fileUploadIds });
                                                    if (result.error || !result.data?.admin.bookingRequestOfferChatMessageCreate.success) {
                                                        toast.error(t(locale, 'admin', 'copy.couldNotSendTheMessage'));
                                                        return false;
                                                    }
                                                    return true;
                                                }}
                                                onEditMessage={async (chatMessageId, message) => {
                                                    const result = await updateChatMessage({
                                                        bookingRequestOfferEventId: chatMessageId,
                                                        message,
                                                    });
                                                    if (result.error || !result.data?.admin.bookingRequestOfferChatMessageUpdate.success) {
                                                        toast.error(t(locale, 'admin', 'copy.couldNotSaveTheMessage'));
                                                        return false;
                                                    }
                                                    return true;
                                                }}
                                                onVisibilityChangeMessage={async (chatMessageId, hiddenByAdmin) => {
                                                    const result = await updateChatMessageVisibility({
                                                        bookingRequestOfferEventId: chatMessageId,
                                                        hiddenByAdmin,
                                                    });
                                                    if (
                                                        result.error ||
                                                        !result.data?.admin.bookingRequestOfferChatMessageVisibilityUpdate.success
                                                    ) {
                                                        toast.error(
                                                            hiddenByAdmin
                                                                ? t(locale, 'admin', 'copy.couldNotHideTheMessage')
                                                                : t(locale, 'admin', 'copy.couldNotShowTheMessageAgain'),
                                                        );
                                                        return false;
                                                    }
                                                    return true;
                                                }}
                                                onDeleteMessage={async (chatMessageId) => {
                                                    const result = await deleteChatMessage({
                                                        bookingRequestOfferEventId: chatMessageId,
                                                    });
                                                    if (result.error || !result.data?.admin.bookingRequestOfferChatMessageDelete.success) {
                                                        toast.error(t(locale, 'admin', 'copy.couldNotDeleteTheMessage'));
                                                        return false;
                                                    }
                                                    return true;
                                                }}
                                                onReactMessage={async (chatMessageId, emoji) => {
                                                    const result = await upsertOfferChatReaction({
                                                        bookingRequestOfferEventId: chatMessageId,
                                                        emoji,
                                                    });
                                                    if (
                                                        result.error ||
                                                        !result.data?.admin.bookingRequestOfferChatMessageReactionUpsert.success
                                                    ) {
                                                        toast.error(t(locale, 'admin', 'copy.couldNotSaveTheReaction'));
                                                        return false;
                                                    }
                                                    return true;
                                                }}
                                            />
                                        </TabsContent>

                                        <TabsContent
                                            value="offer"
                                            className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 data-[state=inactive]:hidden"
                                        >
                                            <OfferMetaTabPanel offer={offer} request={request} locale={locale} timeZone={timeZone} />
                                        </TabsContent>

                                        <TabsContent
                                            value="costs"
                                            className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 data-[state=inactive]:hidden"
                                        >
                                            <CostsTabPanel offer={offer} request={request} locale={locale} timeZone={timeZone} />
                                        </TabsContent>

                                        <TabsContent
                                            value="menu"
                                            className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 data-[state=inactive]:hidden"
                                        >
                                            <MenuTabPanel offer={offer} locale={locale} />
                                        </TabsContent>

                                        <TabsContent
                                            value="call"
                                            className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 data-[state=inactive]:hidden"
                                        >
                                            <BookingRequestOfferCallTab
                                                role="admin"
                                                bookingRequestOfferId={bookingRequestOfferId}
                                                callBookings={offer.callBookings}
                                                activeCallRoom={offer.activeCallRoom ?? null}
                                                declineDocument={AdminBookingRequestOfferCallSlotDeclineDocument}
                                                showSchedule={showSchedule}
                                                callSchedulingEnabled={offer.cook.callSchedulingEnabled}
                                                callDurationMinutes={offer.cook.callDurationMinutes}
                                                peerDisplayName={request ? adminBookingRequestCustomerLabel(request.customer) : undefined}
                                                callTimePeers={[
                                                    ...(request
                                                        ? [
                                                              {
                                                                  name: adminBookingRequestCustomerLabel(request.customer),
                                                                  timeZone: request.customer.timeZone,
                                                              },
                                                          ]
                                                        : []),
                                                    { name: userDisplayName(offer.cook.user), timeZone: offer.cook.user.timeZone },
                                                ]}
                                            >
                                                <AdminBookingRequestOfferCallRecordingsSection recordings={offer.callRecordings} />
                                            </BookingRequestOfferCallTab>
                                        </TabsContent>

                                        {showTestimonialTab ? (
                                            <TabsContent
                                                value="testimonial"
                                                className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 data-[state=inactive]:hidden"
                                            >
                                                <AdminBookingRequestOfferTestimonialsSection
                                                    bookingRequestOfferId={offer.bookingRequestOfferId}
                                                    bookingRequestUserId={request?.customer.userId ?? ''}
                                                    cookId={offer.cook.cookId}
                                                    customerParty={
                                                        request
                                                            ? {
                                                                  displayName: adminBookingRequestCustomerLabel(request.customer),
                                                                  profilePictureUrl: request.customer.profilePicture?.url ?? null,
                                                              }
                                                            : null
                                                    }
                                                    cookParty={{
                                                        displayName: userDisplayName(offer.cook.user),
                                                        profilePictureUrl: offer.cook.user.profilePicture?.url ?? null,
                                                    }}
                                                    customerTestimonial={
                                                        offer.customerTestimonial
                                                            ? {
                                                                  id: offer.customerTestimonial.customerTestimonialId,
                                                                  authorName: offer.customerTestimonial.authorName ?? null,
                                                                  displayAuthorName: offer.customerTestimonial.displayAuthorName,
                                                                  location: offer.customerTestimonial.location ?? null,
                                                                  displayLocation: offer.customerTestimonial.displayLocation ?? null,
                                                                  occasion: offer.customerTestimonial.occasion ?? null,
                                                                  displayOccasion: offer.customerTestimonial.displayOccasion ?? null,
                                                                  body: offer.customerTestimonial.body,
                                                                  imageUrls: offer.customerTestimonial.imageUrls,
                                                                  rating: offer.customerTestimonial.rating ?? null,
                                                                  publicationStatus: offer.customerTestimonial.publicationStatus,
                                                              }
                                                            : null
                                                    }
                                                    cookTestimonial={
                                                        offer.cookTestimonial
                                                            ? {
                                                                  id: offer.cookTestimonial.cookTestimonialId,
                                                                  authorName: offer.cookTestimonial.authorName ?? null,
                                                                  displayAuthorName: offer.cookTestimonial.displayAuthorName,
                                                                  location: offer.cookTestimonial.location ?? null,
                                                                  displayLocation: offer.cookTestimonial.displayLocation ?? null,
                                                                  occasion: offer.cookTestimonial.occasion ?? null,
                                                                  displayOccasion: offer.cookTestimonial.displayOccasion ?? null,
                                                                  body: offer.cookTestimonial.body ?? '',
                                                                  imageUrls: offer.cookTestimonial.imageUrls,
                                                                  rating: offer.cookTestimonial.rating ?? null,
                                                                  publicationStatus: offer.cookTestimonial.publicationStatus,
                                                                  lowRatingAnswers: offer.cookTestimonial.lowRatingAnswers ?? null,
                                                              }
                                                            : null
                                                    }
                                                />
                                            </TabsContent>
                                        ) : null}
                                    </Tabs>
                                </>
                            ) : (
                                <p className="text-sm text-muted-foreground">{t(locale, 'admin', 'copy.offerNotFound')}</p>
                            )}
                        </AdminPinnedFooterLayout>
                    )}
                </BookingRequestOfferCallSessionProvider>
            </AdminPageChrome>
            {offer ? (
                <AdminBookingRequestOfferHandoverDialog
                    open={handoverOpen}
                    onOpenChange={setHandoverOpen}
                    bookingRequestOfferId={bookingRequestOfferId}
                    sourceCookId={offer.cook.cookId}
                    paymentStatus={offer.paymentStatus}
                    hasConfiguredMenu={offer.configuredMenu != null}
                    cooks={handoverCooks}
                    onSuccess={(newOfferId) => {
                        void router.navigate({
                            to: '/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId',
                            params: { bookingRequestId, bookingRequestOfferId: newOfferId },
                            search: { tab: 'offer' },
                        });
                    }}
                />
            ) : null}
        </>
    );
}

function money(cents: number, locale: Locale): string {
    return formatCurrency(cents, { locale });
}

function EconomicsRow({
    label,
    value,
    emphasize,
    highlight,
}: {
    label: string;
    value: string;
    emphasize?: boolean;
    highlight?: 'success';
}) {
    const labelClass =
        highlight === 'success'
            ? 'text-sm font-medium text-green-700'
            : emphasize
              ? 'text-sm font-medium text-foreground'
              : 'text-sm text-muted-foreground';
    const valueClass =
        highlight === 'success'
            ? 'shrink-0 text-base font-semibold tabular-nums text-green-700'
            : emphasize
              ? 'shrink-0 text-base font-semibold tabular-nums text-foreground'
              : 'shrink-0 text-sm tabular-nums text-foreground';

    return (
        <div className="flex items-baseline justify-between gap-4">
            <dt className={labelClass}>{label}</dt>
            <dd className={valueClass}>{value}</dd>
        </div>
    );
}

function OfferMetaTabPanel({
    offer,
    request,
    locale,
    timeZone,
}: {
    offer: GqlCAdminBookingRequestOfferPageOfferFragment;
    request: GqlCAdminBookingRequestOfferPageRequestFragment | null;
    locale: Locale;
    timeZone: string;
}) {
    const [{ fetching: preparationsClearBusy }, clearPreparations] = useMutation(AdminBookingRequestOfferPreparationsClearDocument);
    const cookDisplayName = userDisplayName(offer.cook.user);
    const customerDisplayName = request ? adminBookingRequestCustomerLabel(request.customer) : null;

    return (
        <div className="@container grid max-w-3xl gap-4">
            <BookingRequestOfferParticipantAmendmentAdminPanel
                locale={locale}
                amendment={null}
                preparationsCompletedAt={offer.preparationsCompletedAt}
                busy={preparationsClearBusy}
                onClearPreparations={async () => {
                    const result = await clearPreparations({ bookingRequestOfferId: offer.bookingRequestOfferId });
                    if (result.error || !result.data?.admin.bookingRequestOfferPreparationsClear.success) {
                        toast.error(t(locale, 'admin', 'copy.couldNotClearThePreparationsLock'));
                        return;
                    }
                    toast.success(t(locale, 'admin', 'copy.preparationsLockCleared'));
                }}
            />
            <AdminOfferPartyCards
                locale={locale}
                cook={{
                    userId: offer.cook.user.userId,
                    displayName: cookDisplayName,
                    emailAddress: offer.cook.user.emailAddress,
                    profilePictureUrl: offer.cook.user.profilePicture?.url ?? null,
                }}
                customer={
                    request && customerDisplayName
                        ? {
                              userId: request.customer.userId,
                              displayName: customerDisplayName,
                              emailAddress: request.customer.emailAddress,
                              profilePictureUrl: request.customer.profilePicture?.url ?? null,
                          }
                        : null
                }
            />

            <div className="grid gap-3">
                <h2 className="text-sm font-medium text-foreground">{t(locale, 'admin', 'copy.offerStatus')}</h2>
                <Card className="gap-0 py-4">
                    <CardContent className="grid gap-4 px-4">
                        <dl className="grid gap-4 @sm:grid-cols-2">
                            <DetailField
                                label={t(locale, 'admin', 'copy.offerId')}
                                value={offer.bookingRequestOfferId}
                                mono
                                copyText={offer.bookingRequestOfferId}
                            />
                            <DetailField
                                label={t(locale, 'admin', 'copy.created')}
                                value={formatDateTime(offer.createdAt, {
                                    locale,
                                    timeZone,
                                    dateStyle: 'long',
                                    timeStyle: 'short',
                                })}
                            />
                            <DetailField
                                label={t(locale, 'admin', 'copy.customerAccepted')}
                                value={<AcceptStatusBadge value={offer.userAccepted} locale={locale} />}
                            />
                            <DetailField
                                label={t(locale, 'admin', 'copy.cookAccepted')}
                                value={<AcceptStatusBadge value={offer.cookAccepted} locale={locale} />}
                            />
                        </dl>
                        {offer.userDeclinationReason || offer.cookDeclinationReason ? (
                            <dl className="grid gap-4 border-t border-border pt-4">
                                {offer.userDeclinationReason ? (
                                    <DetailField
                                        label={t(locale, 'admin', 'copy.customerDeclineReason')}
                                        value={offer.userDeclinationReason}
                                    />
                                ) : null}
                                {offer.cookDeclinationReason ? (
                                    <DetailField label={t(locale, 'admin', 'copy.cookDeclineReason')} value={offer.cookDeclinationReason} />
                                ) : null}
                            </dl>
                        ) : null}
                    </CardContent>
                </Card>
            </div>

            <AdminQueuedJobsSection jobs={offer.queuedJobs} />
        </div>
    );
}

type PayoutConfirmAction = 'release' | 'outOfSystem' | 'alreadyTookPlaceCheck';

function CostsTabPanel({
    offer,
    request,
    locale,
    timeZone,
}: {
    offer: GqlCAdminBookingRequestOfferPageOfferFragment;
    request: GqlCAdminBookingRequestOfferPageRequestFragment | null;
    locale: Locale;
    timeZone: string;
}) {
    const [, payoutRelease] = useMutation(AdminBookingRequestOfferPayoutReleaseDocument);
    const [, payoutMarkOutOfSystem] = useMutation(AdminBookingRequestOfferPayoutMarkOutOfSystemDocument);
    const [, payoutAlreadyTookPlaceCheck] = useMutation(AdminBookingRequestOfferPayoutAlreadyTookPlaceCheckDocument);
    const [payoutBusy, setPayoutBusy] = useState(false);
    const [payoutConfirm, setPayoutConfirm] = useState<PayoutConfirmAction | null>(null);

    const due = offerPayoutDue(offer);
    const done = offerPayoutDone(offer);
    const alreadyTookPlaceCheckable = offerPayoutAlreadyTookPlaceCheckable(offer);
    const outOfSystem = offer.paymentStatus === 'PAYED_OUT_OF_SYSTEM';
    const empty = t(locale, 'admin', 'copy.empty');
    const platformWinCents = offer.platformFeeCentsCook + offer.platformFeeCentsCustomer;
    const customerTotalCents = offer.costBreakdown.total?.amountCents ?? offer.totalWithoutDiscountsCentsCustomer;
    const discountLineItems = offer.costBreakdown.lineItems.filter((line) => line.amountCents < 0);
    const hasDiscounts = discountLineItems.length > 0 || offer.costBreakdown.totalBeforeDiscount != null;
    const payoutAmountLabel = money(offer.payoutCentsCook, locale);

    async function onPayoutRelease() {
        if (payoutBusy || !due || !offer.cookPayoutReady) return;
        setPayoutBusy(true);
        try {
            const result = await payoutRelease({ bookingRequestOfferId: offer.bookingRequestOfferId });
            if (!result.data?.admin.bookingRequestOfferPayoutRelease.success) {
                throw new Error('payout release failed');
            }
            toast.success(t(locale, 'admin', 'copy.payoutReleased'));
            setPayoutConfirm(null);
        } catch {
            toast.error(t(locale, 'admin', 'copy.couldNotReleaseThePayout'));
        } finally {
            setPayoutBusy(false);
        }
    }

    async function onPayoutMarkOutOfSystem() {
        if (payoutBusy || !due) return;
        setPayoutBusy(true);
        try {
            const result = await payoutMarkOutOfSystem({ bookingRequestOfferId: offer.bookingRequestOfferId });
            if (!result.data?.admin.bookingRequestOfferPayoutMarkOutOfSystem.success) {
                throw new Error('payout mark out of system failed');
            }
            toast.success(t(locale, 'admin', 'copy.markedAsPaidOutOfSystem'));
            setPayoutConfirm(null);
        } catch {
            toast.error(t(locale, 'admin', 'copy.couldNotMarkAsPaidOutOfSystem'));
        } finally {
            setPayoutBusy(false);
        }
    }

    async function onPayoutAlreadyTookPlaceCheck() {
        if (payoutBusy || !alreadyTookPlaceCheckable) return;
        setPayoutBusy(true);
        try {
            const result = await payoutAlreadyTookPlaceCheck({ bookingRequestOfferId: offer.bookingRequestOfferId });
            if (result.error) {
                throw new Error('payout already took place check failed');
            }
            if (!result.data?.admin.bookingRequestOfferPayoutAlreadyTookPlaceCheck.success) {
                toast.error(t(locale, 'admin', 'copy.noMatchingStripePayoutFound'));
                return;
            }
            toast.success(
                outOfSystem
                    ? t(locale, 'admin', 'copy.matchingStripePayoutFoundCorrectedFromOutOfSystemToStripePay')
                    : t(locale, 'admin', 'copy.matchingStripePayoutFoundMarkedAsPaidOut'),
            );
            setPayoutConfirm(null);
        } catch {
            toast.error(t(locale, 'admin', 'copy.couldNotCheckWhetherThePayoutAlreadyTookPlace'));
        } finally {
            setPayoutBusy(false);
        }
    }

    return (
        <div className="@container grid max-w-4xl gap-4">
            {offer.priceAutoAdjustReason != null ? (
                <StatusAlert tone="info" title={t(locale, 'admin', 'copy.priceAutoAdjusted')}>
                    {t(
                        locale,
                        'admin',
                        offer.priceAutoAdjustReason === 'PARTICIPANTS'
                            ? 'copy.thisOfferPriceWasAdjustedAutomaticallyToTheNewGuestCount'
                            : offer.priceAutoAdjustReason === 'PARTICIPANTS_AND_TRAVEL'
                              ? 'copy.thisOfferPriceWasAdjustedAutomaticallyGuestCountAndTravelCos'
                              : offer.priceAutoAdjustReason === 'TRAVEL'
                                ? 'copy.thisOfferPriceWasAdjustedAutomaticallyUsuallyTravelCostsAfte'
                                : 'copy.thisOfferPriceWasAdjustedAutomaticallyAfterARequestChange',
                    )}
                </StatusAlert>
            ) : null}

            {due ? (
                <Card className="gap-4 py-4">
                    <CardHeader className="px-4 pb-0">
                        <CardTitle className="text-sm">{t(locale, 'admin', 'copy.cookPayout')}</CardTitle>
                        <CardDescription>
                            {t(locale, 'admin', 'copy.payoutDueSince', {
                                when: offer.plannedPayoutDateTime
                                    ? formatDate(offer.plannedPayoutDateTime, { locale, timeZone, dateStyle: 'medium' })
                                    : t(locale, 'admin', 'copy.empty'),
                                amount: payoutAmountLabel,
                            })}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-3 px-4">
                        {!offer.cookPayoutReady ? (
                            <StatusAlert tone="warning" title={t(locale, 'admin', 'copy.payoutBlocked')}>
                                {cookPayoutBlockedReasonMessage(offer.cookPayoutBlockedReason, locale)}
                            </StatusAlert>
                        ) : null}
                        <div className="flex flex-wrap gap-2">
                            <Button
                                type="button"
                                size="sm"
                                disabled={payoutBusy || !offer.cookPayoutReady}
                                onClick={() => setPayoutConfirm('release')}
                            >
                                {t(locale, 'admin', 'copy.releasePayout')}
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={payoutBusy}
                                onClick={() => setPayoutConfirm('alreadyTookPlaceCheck')}
                            >
                                {t(locale, 'admin', 'copy.checkIfPayoutAlreadyTookPlace')}
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={payoutBusy}
                                onClick={() => setPayoutConfirm('outOfSystem')}
                            >
                                {t(locale, 'admin', 'copy.markPaidOutOfSystem')}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            ) : null}
            {done ? (
                <StatusAlert
                    tone="success"
                    title={t(locale, 'admin', 'copy.payoutCompleted')}
                    action={
                        outOfSystem ? (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={payoutBusy}
                                onClick={() => setPayoutConfirm('alreadyTookPlaceCheck')}
                            >
                                {t(locale, 'admin', 'copy.checkIfPayoutAlreadyTookPlace')}
                            </Button>
                        ) : undefined
                    }
                >
                    {t(locale, 'admin', outOfSystem ? 'copy.markedAsPaidOutOfSystemCheckStripe' : 'copy.stripeBankPayoutReleased')}
                </StatusAlert>
            ) : null}

            <AlertDialog
                open={payoutConfirm != null}
                onOpenChange={(open) => {
                    if (!open && !payoutBusy) setPayoutConfirm(null);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {
                                (
                                    {
                                        release: t(locale, 'admin', 'offer.payoutConfirm.releaseTitle'),
                                        alreadyTookPlaceCheck: t(locale, 'admin', 'offer.payoutConfirm.checkTitle'),
                                        outOfSystem: t(locale, 'admin', 'offer.payoutConfirm.outOfSystemTitle'),
                                    } satisfies Record<'release' | 'alreadyTookPlaceCheck' | 'outOfSystem', string>
                                )[payoutConfirm ?? 'release']
                            }
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {payoutConfirm === 'alreadyTookPlaceCheck'
                                ? t(
                                      locale,
                                      'admin',
                                      outOfSystem ? 'offer.payoutConfirm.checkBodyOutOfSystem' : 'offer.payoutConfirm.checkBody',
                                      { amount: payoutAmountLabel },
                                  )
                                : payoutConfirm === 'outOfSystem'
                                  ? t(locale, 'admin', 'offer.payoutConfirm.outOfSystemBody', {
                                        amount: payoutAmountLabel,
                                    })
                                  : t(locale, 'admin', 'offer.payoutConfirm.releaseBody', {
                                        amount: payoutAmountLabel,
                                    })}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={payoutBusy}>{t(locale, 'admin', 'copy.cancel')}</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={payoutBusy || (payoutConfirm === 'release' && !offer.cookPayoutReady)}
                            onClick={(event) => {
                                event.preventDefault();
                                if (payoutConfirm === 'release') void onPayoutRelease();
                                else if (payoutConfirm === 'alreadyTookPlaceCheck') void onPayoutAlreadyTookPlaceCheck();
                                else if (payoutConfirm === 'outOfSystem') void onPayoutMarkOutOfSystem();
                            }}
                        >
                            {payoutBusy
                                ? payoutConfirm === 'alreadyTookPlaceCheck'
                                    ? t(locale, 'admin', 'copy.checking')
                                    : t(locale, 'admin', 'copy.saving')
                                : t(
                                      locale,
                                      'admin',
                                      payoutConfirm === 'alreadyTookPlaceCheck'
                                          ? 'copy.check'
                                          : payoutConfirm === 'outOfSystem'
                                            ? 'copy.markOutOfSystem'
                                            : 'copy.releasePayout',
                                  )}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <div className="grid gap-4 @2xl:grid-cols-2">
                <Card className="gap-4 py-4">
                    <CardContent className="px-4">
                        <dl className="grid gap-3">
                            <EconomicsRow label={t(locale, 'admin', 'copy.menuPrice')} value={money(offer.menuPriceCents, locale)} />
                            <EconomicsRow
                                label={t(locale, 'admin', 'copy.travelExpenses2')}
                                value={money(offer.travelExpensesCents, locale)}
                            />
                            <EconomicsRow
                                label={t(locale, 'admin', 'copy.travelDistance')}
                                value={offer.travelDistanceKm != null ? `${offer.travelDistanceKm.toFixed(1)} km` : empty}
                            />
                            <Separator />
                            <EconomicsRow
                                label={t(locale, 'admin', 'copy.platformFeeCookPercent', {
                                    percent: offer.platformFeePercentCook,
                                })}
                                value={money(offer.platformFeeCentsCook, locale)}
                            />
                            <EconomicsRow
                                label={t(locale, 'admin', 'copy.platformFeeCustomerPercent', {
                                    percent: offer.platformFeePercentCustomer,
                                })}
                                value={money(offer.platformFeeCentsCustomer, locale)}
                            />
                            <EconomicsRow
                                label={t(locale, 'admin', 'copy.paymentProviderFee')}
                                value={money(offer.paymentProviderFeeCents, locale)}
                            />
                            <Separator />
                            <EconomicsRow
                                label={t(locale, 'admin', 'copy.cookPayout')}
                                value={money(offer.payoutCentsCook, locale)}
                                emphasize
                            />
                            {hasDiscounts ? (
                                <>
                                    <EconomicsRow
                                        label={t(locale, 'admin', 'copy.customerTotalBeforeDiscount')}
                                        value={money(
                                            offer.costBreakdown.totalBeforeDiscount?.amountCents ??
                                                offer.totalWithoutDiscountsCentsCustomer,
                                            locale,
                                        )}
                                    />
                                    {discountLineItems.map((line) => (
                                        <EconomicsRow key={line.title} label={line.title} value={money(line.amountCents, locale)} />
                                    ))}
                                    <EconomicsRow
                                        label={t(locale, 'admin', 'copy.customerTotal')}
                                        value={money(customerTotalCents, locale)}
                                        emphasize
                                    />
                                </>
                            ) : (
                                <EconomicsRow
                                    label={t(locale, 'admin', 'copy.customerTotal')}
                                    value={money(customerTotalCents, locale)}
                                    emphasize
                                />
                            )}
                            <EconomicsRow
                                label={t(locale, 'admin', 'copy.platformProfit')}
                                value={money(platformWinCents, locale)}
                                highlight="success"
                            />
                        </dl>
                    </CardContent>
                </Card>

                <Card className="gap-4 py-4">
                    <CardHeader className="px-4 pb-0">
                        <CardTitle className="text-sm">{t(locale, 'admin', 'copy.paymentStripe')}</CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-3 px-4">
                        <div className="grid gap-2">
                            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                {t(locale, 'admin', 'copy.paymentStatus')}
                            </p>
                            <StatusAlert
                                tone={adminBookingRequestOfferPaymentStatusTone(offer.paymentStatus)}
                                title={adminBookingRequestOfferPaymentStatusLabel(offer.paymentStatus, locale)}
                            >
                                <p>
                                    {adminBookingRequestOfferPaymentStatusDescription(offer.paymentStatus, locale, {
                                        plannedPaymentPullDateTime: offer.plannedPaymentPullDateTime,
                                    })}
                                </p>
                                <p className="text-muted-foreground">
                                    {t(locale, 'admin', 'copy.technicalStatus', { status: offer.paymentStatus })}
                                </p>
                            </StatusAlert>
                        </div>
                        {offer.plannedPaymentPullDateTime ? (
                            <DetailField
                                label={t(locale, 'admin', 'copy.plannedCardPull')}
                                value={
                                    <PlannedPaymentPullValue
                                        plannedPaymentPullDateTime={offer.plannedPaymentPullDateTime}
                                        paymentStatus={offer.paymentStatus}
                                        locale={locale}
                                        timeZone={timeZone}
                                    />
                                }
                            />
                        ) : null}
                        {offer.paymentDateTime ? (
                            <DetailField
                                label={t(locale, 'admin', 'copy.paid')}
                                value={formatDateTime(offer.paymentDateTime, {
                                    locale,
                                    timeZone,
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                })}
                            />
                        ) : null}
                        {offer.plannedPayoutDateTime ? (
                            <DetailField
                                label={t(locale, 'admin', 'copy.plannedPayout')}
                                value={formatDateTime(offer.plannedPayoutDateTime, {
                                    locale,
                                    timeZone,
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                })}
                            />
                        ) : null}
                        {offer.payoutDateTime ? (
                            <DetailField
                                label={t(locale, 'admin', 'copy.paidOut')}
                                value={formatDateTime(offer.payoutDateTime, {
                                    locale,
                                    timeZone,
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                })}
                            />
                        ) : null}
                        {offer.stripePaymentIntentUrl || offer.stripeSetupIntentUrl ? (
                            <div className="grid gap-2 pt-1">
                                {offer.stripePaymentIntentUrl ? (
                                    <a
                                        href={offer.stripePaymentIntentUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:underline"
                                    >
                                        {t(locale, 'admin', 'copy.paymentIntentInStripe')}
                                        <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
                                    </a>
                                ) : null}
                                {offer.stripeSetupIntentUrl ? (
                                    <a
                                        href={offer.stripeSetupIntentUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:underline"
                                    >
                                        {t(locale, 'admin', 'copy.setupIntentInStripe')}
                                        <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
                                    </a>
                                ) : null}
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground">
                                {t(locale, 'admin', 'copy.noStripePaymentOrSetupIntentIdsStoredYet')}
                            </p>
                        )}
                    </CardContent>
                </Card>
            </div>

            <OfferCostViews offer={offer} request={request} locale={locale} />
            <OfferPaymentDocuments offer={offer} locale={locale} />
        </div>
    );
}

function OfferPaymentDocuments({ offer, locale }: { offer: GqlCAdminBookingRequestOfferPageOfferFragment; locale: Locale }) {
    const [{ fetching: regenerating }, regenerate] = useMutation(AdminBookingRequestOfferPaymentDocumentsRegenerateDocument);
    const [{ fetching: attaching }, attachInvoice] = useMutation(AdminBookingRequestOfferInvoiceFileUploadUpdateDocument);
    const [uploadingKind, setUploadingKind] = useState<GqlCAdminBookingRequestOfferInvoiceKind | null>(null);
    if (!bookingRequestOfferPaymentDocumentVisible(offer.paymentStatus)) {
        return null;
    }
    const onRegenerate = () => {
        void regenerate({ bookingRequestOfferId: offer.bookingRequestOfferId }).then((result) => {
            if (result.error || !result.data?.admin.bookingRequestOfferPaymentDocumentsRegenerate.success) {
                toast.error(t(locale, 'admin', 'copy.receiptsAreNotTurnedOnForThisGuestOrCookYetOrPdfCreationFail'));
            }
        });
    };
    const onUploadInvoice = (kind: GqlCAdminBookingRequestOfferInvoiceKind, file: File) => {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        if (!isPdf) {
            toast.error(t(locale, 'admin', 'copy.invoicePdfOnly'));
            return;
        }
        setUploadingKind(kind);
        void (async () => {
            try {
                const uploaded = await uploadFile(file);
                const result = await attachInvoice({
                    bookingRequestOfferId: offer.bookingRequestOfferId,
                    kind,
                    fileUploadId: uploaded.fileUploadId,
                });
                if (result.error || !result.data?.admin.bookingRequestOfferInvoiceFileUploadUpdate.success) {
                    toast.error(t(locale, 'admin', 'copy.couldNotUploadInvoice'));
                }
            } catch (error) {
                toast.error(uploadErrorMessage(error, locale));
            } finally {
                setUploadingKind(null);
            }
        })();
    };
    return (
        <div className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">{t(locale, 'admin', 'copy.invoicePreviewsHint')}</p>
                <Button type="button" variant="outline" size="sm" disabled={regenerating} onClick={onRegenerate}>
                    {regenerating
                        ? t(locale, 'common', 'paymentDocument.generating')
                        : t(locale, 'common', 'paymentDocument.regeneratePdf')}
                </Button>
            </div>
            <div className="grid gap-4 @3xl:grid-cols-2">
                <BookingRequestOfferPaymentDocumentPanel
                    locale={locale}
                    title={t(locale, 'admin', 'copy.invoiceGuest')}
                    description={t(locale, 'admin', 'copy.invoiceGuestBody')}
                    file={offer.customerInvoiceFileUpload}
                    previewFile={offer.customerReceiptFileUpload}
                    notice={
                        offer.customerInvoiceRequestedAt != null && offer.customerInvoiceFileUpload == null
                            ? t(locale, 'admin', 'copy.invoiceRequestedByGuest')
                            : undefined
                    }
                    busy={attaching && uploadingKind === 'CUSTOMER'}
                    onUpload={(file) => onUploadInvoice('CUSTOMER', file)}
                />
                <BookingRequestOfferPaymentDocumentPanel
                    locale={locale}
                    title={t(locale, 'admin', 'copy.invoiceCook')}
                    description={t(locale, 'admin', 'copy.invoiceCookBody')}
                    file={offer.cookInvoiceFileUpload}
                    previewFile={offer.cookStatementFileUpload}
                    notice={
                        offer.cookInvoiceRequestedAt != null && offer.cookInvoiceFileUpload == null
                            ? t(locale, 'admin', 'copy.invoiceRequestedByCook')
                            : undefined
                    }
                    busy={attaching && uploadingKind === 'COOK'}
                    onUpload={(file) => onUploadInvoice('COOK', file)}
                />
                <BookingRequestOfferPaymentDocumentPanel
                    locale={locale}
                    title={t(locale, 'admin', 'copy.invoiceCookGuest')}
                    description={t(locale, 'admin', 'copy.invoiceCookGuestBody')}
                    file={offer.cookGuestInvoiceFileUpload}
                    previewFile={offer.cookGuestInvoiceWorksheetFileUpload}
                    worksheetPreview
                    notice={
                        offer.cookGuestInvoiceRequestedAt != null && offer.cookGuestInvoiceFileUpload == null
                            ? t(locale, 'admin', 'copy.invoiceRequestedByGuestFromCook')
                            : undefined
                    }
                    busy={attaching && uploadingKind === 'COOK_GUEST'}
                    onUpload={(file) => onUploadInvoice('COOK_GUEST', file)}
                />
            </div>
        </div>
    );
}

function MenuTabPanel({ offer, locale }: { offer: GqlCAdminBookingRequestOfferPageOfferFragment; locale: Locale }) {
    if (offer.configuredMenu) {
        return (
            <div className="@container grid max-w-4xl gap-4">
                <Card className="gap-4 py-4">
                    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 pb-0">
                        <CardTitle className="text-sm">{t(locale, 'admin', 'copy.configuredMenu')}</CardTitle>
                        <Button type="button" size="sm" variant="outline" asChild>
                            <Link
                                to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId/edit-configured-menu"
                                params={{
                                    bookingRequestId: offer.bookingRequestId,
                                    bookingRequestOfferId: offer.bookingRequestOfferId,
                                }}
                            >
                                {t(locale, 'admin', 'copy.editMenu')}
                            </Link>
                        </Button>
                    </CardHeader>
                    <CardContent className="px-4">
                        <OfferMenuConfigured menu={offer.configuredMenu} />
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (offer.suggestedMenus.length > 0) {
        return (
            <div className="@container grid max-w-4xl gap-3">
                <h2 className="text-sm font-medium text-foreground">{t(locale, 'admin', 'copy.suggestedMenus')}</h2>
                <ul className="grid grid-cols-1 gap-3 @md:grid-cols-2">
                    {offer.suggestedMenus.map((menu) => (
                        <li key={menu.menuId} className="min-w-0">
                            <CookMenuCard
                                menu={{
                                    title: menu.title,
                                    description: menu.description,
                                    courseCount: menu.courses.length,
                                    courseMealOptionImages: menu.courseMealOptionImages,
                                    generatedAt: menu.generatedAt,
                                }}
                                showStatusBadge={false}
                                density="compact"
                                to="/{-$locale}/admin/menus/$menuId"
                                params={{ menuId: menu.menuId }}
                            />
                        </li>
                    ))}
                </ul>
            </div>
        );
    }

    return (
        <Card className="max-w-4xl gap-4 py-4">
            <CardContent className="px-4">
                <p className="text-sm text-muted-foreground">{t(locale, 'admin', 'copy.noMenuOnThisOffer')}</p>
            </CardContent>
        </Card>
    );
}
