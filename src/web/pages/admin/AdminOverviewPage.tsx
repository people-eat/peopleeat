import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { createRequest, useClient } from 'urql';
import { pipe, subscribe } from 'wonka';

import { t as translate } from '../../../i18n/t';
import { formatCurrency, formatDate, formatDateTime, userDisplayName } from '../../../shared';
import { bookingRequestPublicationReviewQueueStatuses } from '../../../shared/bookingRequestStatus';
import { AdminPathPageChrome } from '../../components/AdminPageChrome';
import { StatusAlert } from '../../components/base/status-alert';
import type {
    GqlCAdminCookPayoutBlockedReason,
    GqlCAdminOverviewPageAdminFragment,
    GqlCAdminOverviewPageQuery,
} from '../../graphql/generated';
import { AdminOverviewPageUpdatesDocument } from '../../graphql/generated';
import { useLocale } from '../../hooks/useLocale';
import { useT } from '../../hooks/useT';
import { useTimeZone } from '../../hooks/useTimeZone';
import type { Locale } from '../../utils/locale';

import { adminOverviewLinkCardChevronClassName, adminOverviewLinkCardClassName } from './adminOverviewLinkCard';
import { AdminOverviewStatCard } from './AdminOverviewStatCard';
import { adminUsersSectionTo } from './adminUsers';

export function adminOverviewPageTitle(locale: Locale): string {
    return translate(locale, 'admin', 'nav.overview.title');
}

const PENDING_COOKS_TAKE = 5;
const BLOCKED_BOOKING_REQUESTS_TAKE = 5;
const DUE_PAYOUT_OFFERS_TAKE = 5;
const OPEN_SUPPORT_REQUESTS_TAKE = 5;
const PENDING_OFFER_CHAT_REVIEWS_TAKE = 5;
const PENDING_INVOICE_REQUESTS_TAKE = 5;
const MISSING_INVOICES_TAKE = 5;

const blockedBookingRequestsListSearch = {
    publicationStatus: 'PUBLICATION_BLOCKED_BY_ADMIN_REVIEW' as const,
    statuses: [...bookingRequestPublicationReviewQueueStatuses],
};

export function adminOverviewPageVariables() {
    return {
        pendingCooks: {
            skip: 0,
            take: PENDING_COOKS_TAKE,
            types: ['cook' as const],
            isApprovedByAdmin: false,
        },
        blockedBookingRequests: {
            skip: 0,
            take: BLOCKED_BOOKING_REQUESTS_TAKE,
            publicationStatuses: ['PUBLICATION_BLOCKED_BY_ADMIN_REVIEW' as const],
            statuses: [...bookingRequestPublicationReviewQueueStatuses],
        },
        duePayoutOffers: {
            skip: 0,
            take: DUE_PAYOUT_OFFERS_TAKE,
            paymentStatuses: ['PAYED' as const],
            plannedPayoutDateTimeTo: new Date().toISOString(),
        },
        openSupportRequests: {
            skip: 0,
            take: OPEN_SUPPORT_REQUESTS_TAKE,
            statuses: ['OPEN' as const],
        },
        pendingOfferChatReviews: {
            skip: 0,
            take: PENDING_OFFER_CHAT_REVIEWS_TAKE,
            hasAdminChatReviewPending: true as const,
        },
        pendingInvoiceRequests: {
            skip: 0,
            take: PENDING_INVOICE_REQUESTS_TAKE,
            hasInvoiceRequestPending: true as const,
        },
        missingInvoices: {
            skip: 0,
            take: MISSING_INVOICES_TAKE,
            hasMissingInvoice: true as const,
            hasInvoiceRequestPending: false as const,
        },
    };
}

function cookPayoutBlockedReasonLabel(reason: GqlCAdminCookPayoutBlockedReason | null | undefined, locale: Locale): string | null {
    if (reason == null) return null;
    return translate(locale, 'admin', `overview.payoutBlocked.${reason}`);
}

function AdminOverviewQueueSection({
    headingId,
    title,
    viewAll,
    children,
}: {
    headingId: string;
    title: string;
    viewAll?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="grid gap-3" aria-labelledby={headingId}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 id={headingId} className="text-lg font-medium">
                    {title}
                </h3>
                {viewAll}
            </div>
            {children}
        </section>
    );
}

function AdminOverviewQueueItemLink({
    to,
    params,
    search,
    title,
    detail,
}: {
    to: string;
    params?: Record<string, string>;
    search?: Record<string, unknown>;
    title: string;
    detail: string;
}) {
    return (
        <Link to={to} params={params} search={search} className={adminOverviewLinkCardClassName('flex items-center gap-3 px-4 py-3')}>
            <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate font-medium text-foreground">{title}</span>
                <span className="truncate text-sm text-muted-foreground">{detail}</span>
            </span>
            <ChevronRightIcon className={adminOverviewLinkCardChevronClassName} aria-hidden />
        </Link>
    );
}

export function AdminOverviewPage({ data }: { data: GqlCAdminOverviewPageQuery }) {
    const locale = useLocale();
    const { t } = useT('admin');
    const timeZone = useTimeZone();
    const client = useClient();
    const seedAdmin = data.currentSession.user?.admin ?? null;
    const name = data.currentSession.user?.firstName.trim() ?? '';
    const [admin, setAdmin] = useState<GqlCAdminOverviewPageAdminFragment | null>(seedAdmin);
    const variables = adminOverviewPageVariables();

    useEffect(() => {
        setAdmin(seedAdmin);
    }, [seedAdmin]);

    useEffect(() => {
        if (!seedAdmin) return;
        const request = createRequest(AdminOverviewPageUpdatesDocument, variables);
        const { unsubscribe } = pipe(
            client.executeSubscription(request),
            subscribe((result) => {
                if (result.data?.adminUpdates) setAdmin(result.data.adminUpdates);
            }),
        );
        return unsubscribe;
    }, [client, seedAdmin]);

    const pendingCooks = admin?.pendingCooks ?? [];
    const pendingCooksCount = admin?.pendingCooksCounts[0] ?? 0;
    const blockedBookingRequests = admin?.blockedBookingRequests ?? [];
    const blockedBookingRequestsCount = admin?.blockedBookingRequestsCounts[0] ?? 0;
    const duePayoutOffers = admin?.duePayoutOffers ?? [];
    const duePayoutOffersCount = admin?.duePayoutOffersCounts[0] ?? 0;
    const openSupportRequests = admin?.openSupportRequests ?? [];
    const openSupportRequestsCount = admin?.openSupportRequestsCounts[0] ?? 0;
    const pendingOfferChatReviews = admin?.pendingOfferChatReviews ?? [];
    const pendingOfferChatReviewsCount = admin?.pendingOfferChatReviewsCounts[0] ?? 0;
    const pendingInvoiceRequests = admin?.pendingInvoiceRequests ?? [];
    const pendingInvoiceRequestsCount = admin?.pendingInvoiceRequestsCounts[0] ?? 0;
    const missingInvoices = admin?.missingInvoices ?? [];
    const missingInvoicesCount = admin?.missingInvoicesCounts[0] ?? 0;
    const invoicesCount = pendingInvoiceRequestsCount + missingInvoicesCount;
    const allQueuesClear =
        pendingCooksCount === 0 &&
        blockedBookingRequestsCount === 0 &&
        duePayoutOffersCount === 0 &&
        openSupportRequestsCount === 0 &&
        pendingOfferChatReviewsCount === 0 &&
        invoicesCount === 0;

    const viewAllClassName = 'text-sm font-medium text-foreground underline-offset-4 hover:underline';

    return (
        <AdminPathPageChrome>
            <main id="main-content" className="mx-auto grid w-full max-w-6xl content-start gap-8">
                <div className="grid gap-2">
                    <h1 className="font-serif text-4xl/tight text-foreground">{t('overview.hello', { name })}</h1>
                    <p className="text-muted-foreground">{t('overview.intro')}</p>
                </div>

                <section className="grid gap-3" aria-labelledby="admin-open-tasks-heading">
                    <h2 id="admin-open-tasks-heading" className="text-lg font-medium">
                        {t('overview.openTasks')}
                    </h2>
                    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        <AdminOverviewStatCard
                            label={t('overview.approvals')}
                            value={pendingCooksCount}
                            attention={pendingCooksCount > 0}
                            to={adminUsersSectionTo('list')}
                            search={{ type: 'cook', unapproved: true }}
                        />
                        <AdminOverviewStatCard
                            label={t('overview.bookingReview')}
                            value={blockedBookingRequestsCount}
                            attention={blockedBookingRequestsCount > 0}
                            to="/{-$locale}/admin/booking-requests/list"
                            search={blockedBookingRequestsListSearch}
                        />
                        <AdminOverviewStatCard
                            label={t('overview.duePayouts')}
                            value={duePayoutOffersCount}
                            attention={duePayoutOffersCount > 0}
                        />
                        <AdminOverviewStatCard
                            label={t('overview.support')}
                            value={openSupportRequestsCount}
                            attention={openSupportRequestsCount > 0}
                            to="/{-$locale}/admin/support-requests"
                            search={{ status: 'OPEN' }}
                        />
                        <AdminOverviewStatCard
                            label={t('overview.offerChats')}
                            value={pendingOfferChatReviewsCount}
                            attention={pendingOfferChatReviewsCount > 0}
                            to="/{-$locale}/admin/offer-chat-reviews"
                        />
                        <AdminOverviewStatCard label={t('overview.invoices')} value={invoicesCount} attention={invoicesCount > 0} />
                    </dl>
                </section>

                {allQueuesClear ? (
                    <StatusAlert tone="success" title={t('overview.allDoneTitle')}>
                        {t('overview.allDoneBody')}
                    </StatusAlert>
                ) : (
                    <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
                        {pendingCooksCount > 0 ? (
                            <AdminOverviewQueueSection
                                headingId="pending-cook-approvals-heading"
                                title={t('overview.pendingApprovals')}
                                viewAll={
                                    pendingCooksCount > PENDING_COOKS_TAKE ? (
                                        <Link
                                            to={adminUsersSectionTo('list')}
                                            search={{ type: 'cook', unapproved: true }}
                                            className={viewAllClassName}
                                        >
                                            {t('overview.viewAll')}
                                        </Link>
                                    ) : null
                                }
                            >
                                <ul className="grid gap-2">
                                    {pendingCooks.map((user) => (
                                        <li key={user.userId}>
                                            <AdminOverviewQueueItemLink
                                                to="/{-$locale}/admin/users/$userId"
                                                params={{ userId: user.userId }}
                                                search={{ tab: 'cook-profile' }}
                                                title={userDisplayName(user)}
                                                detail={`${user.emailAddress} · ${formatDate(user.createdAt, { locale, timeZone, dateStyle: 'medium' })}`}
                                            />
                                        </li>
                                    ))}
                                </ul>
                            </AdminOverviewQueueSection>
                        ) : null}

                        {blockedBookingRequestsCount > 0 ? (
                            <AdminOverviewQueueSection
                                headingId="blocked-booking-requests-heading"
                                title={t('overview.bookingRequestsForReview')}
                                viewAll={
                                    blockedBookingRequestsCount > BLOCKED_BOOKING_REQUESTS_TAKE ? (
                                        <Link
                                            to="/{-$locale}/admin/booking-requests/list"
                                            search={blockedBookingRequestsListSearch}
                                            className={viewAllClassName}
                                        >
                                            {t('overview.viewAll')}
                                        </Link>
                                    ) : null
                                }
                            >
                                <ul className="grid gap-2">
                                    {blockedBookingRequests.map((request) => {
                                        const location =
                                            request.exactEventAddress.city.trim().length > 0
                                                ? request.exactEventAddress.city
                                                : request.exactEventAddress.displayText;
                                        const participantCount = request.participants.length;
                                        return (
                                            <li key={request.bookingRequestId}>
                                                <AdminOverviewQueueItemLink
                                                    to="/{-$locale}/admin/booking-requests/$bookingRequestId"
                                                    params={{ bookingRequestId: request.bookingRequestId }}
                                                    title={request.occasion}
                                                    detail={`${userDisplayName(request.customer)} · ${formatDateTime(request.dateTime, { locale, timeZone, dateStyle: 'full' })} · ${location} · ${t('overview.participants', { count: participantCount })}`}
                                                />
                                            </li>
                                        );
                                    })}
                                </ul>
                            </AdminOverviewQueueSection>
                        ) : null}

                        {duePayoutOffersCount > 0 ? (
                            <AdminOverviewQueueSection headingId="due-payout-offers-heading" title={t('overview.payoutsDue')}>
                                <ul className="grid gap-2">
                                    {duePayoutOffers.map((offer) => {
                                        const blockedLabel = cookPayoutBlockedReasonLabel(offer.cookPayoutBlockedReason, locale);
                                        const payoutMeta = [
                                            formatCurrency(offer.payoutCentsCook, { locale, maximumFractionDigits: 0 }),
                                            offer.plannedPayoutDateTime
                                                ? formatDate(offer.plannedPayoutDateTime, { locale, timeZone, dateStyle: 'medium' })
                                                : null,
                                            offer.cookPayoutReady ? t('overview.ready') : (blockedLabel ?? t('overview.notReady')),
                                        ]
                                            .filter(Boolean)
                                            .join(' · ');
                                        return (
                                            <li key={offer.bookingRequestOfferId}>
                                                <AdminOverviewQueueItemLink
                                                    to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                    params={{
                                                        bookingRequestId: offer.bookingRequestId,
                                                        bookingRequestOfferId: offer.bookingRequestOfferId,
                                                    }}
                                                    search={{ tab: 'costs' }}
                                                    title={userDisplayName(offer.cook.user)}
                                                    detail={payoutMeta}
                                                />
                                            </li>
                                        );
                                    })}
                                </ul>
                            </AdminOverviewQueueSection>
                        ) : null}

                        {openSupportRequestsCount > 0 ? (
                            <AdminOverviewQueueSection
                                headingId="open-support-requests-heading"
                                title={t('overview.openSupport')}
                                viewAll={
                                    openSupportRequestsCount > OPEN_SUPPORT_REQUESTS_TAKE ? (
                                        <Link
                                            to="/{-$locale}/admin/support-requests"
                                            search={{ status: 'OPEN' }}
                                            className={viewAllClassName}
                                        >
                                            {t('overview.viewAll')}
                                        </Link>
                                    ) : null
                                }
                            >
                                <ul className="grid gap-2">
                                    {openSupportRequests.map((request) => (
                                        <li key={request.supportRequestId}>
                                            <AdminOverviewQueueItemLink
                                                to="/{-$locale}/admin/support-requests/$supportRequestId"
                                                params={{ supportRequestId: request.supportRequestId }}
                                                title={request.subject}
                                                detail={`${userDisplayName(request.customer)} · ${formatDate(request.createdAt, { locale, timeZone, dateStyle: 'medium' })}${
                                                    request.adminUnreadNotificationCount > 0
                                                        ? ` · ${request.adminUnreadNotificationCount} ${t('overview.unread')}`
                                                        : ''
                                                }`}
                                            />
                                        </li>
                                    ))}
                                </ul>
                            </AdminOverviewQueueSection>
                        ) : null}

                        {pendingInvoiceRequestsCount > 0 ? (
                            <AdminOverviewQueueSection headingId="pending-invoice-requests-heading" title={t('overview.invoicesRequested')}>
                                <ul className="grid gap-2">
                                    {pendingInvoiceRequests.map((offer) => {
                                        const cookRequested = offer.cookInvoiceRequestedAt != null && offer.cookInvoiceFileUploadId == null;
                                        const guestRequested =
                                            offer.customerInvoiceRequestedAt != null && offer.customerInvoiceFileUploadId == null;
                                        const who =
                                            cookRequested && guestRequested
                                                ? t('overview.invoiceRequestedBoth')
                                                : cookRequested
                                                  ? t('overview.invoiceRequestedCook')
                                                  : t('overview.invoiceRequestedGuest');
                                        const requestedAt = [
                                            cookRequested ? offer.cookInvoiceRequestedAt : null,
                                            guestRequested ? offer.customerInvoiceRequestedAt : null,
                                        ]
                                            .filter((value): value is string => value != null)
                                            .sort((left, right) => Date.parse(left) - Date.parse(right))[0];
                                        return (
                                            <li key={offer.bookingRequestOfferId}>
                                                <AdminOverviewQueueItemLink
                                                    to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                    params={{
                                                        bookingRequestId: offer.bookingRequestId,
                                                        bookingRequestOfferId: offer.bookingRequestOfferId,
                                                    }}
                                                    search={{ tab: 'costs' }}
                                                    title={offer.bookingRequest.occasion}
                                                    detail={`${userDisplayName(offer.cook.user)} · ${userDisplayName(offer.bookingRequest.customer)} · ${who}${
                                                        requestedAt
                                                            ? ` · ${formatDate(requestedAt, { locale, timeZone, dateStyle: 'medium' })}`
                                                            : ''
                                                    }`}
                                                />
                                            </li>
                                        );
                                    })}
                                </ul>
                            </AdminOverviewQueueSection>
                        ) : null}

                        {missingInvoicesCount > 0 ? (
                            <AdminOverviewQueueSection headingId="missing-invoices-heading" title={t('overview.invoicesMissing')}>
                                <ul className="grid gap-2">
                                    {missingInvoices.map((offer) => {
                                        const cookMissing = offer.cookInvoiceFileUploadId == null;
                                        const guestMissing = offer.customerInvoiceFileUploadId == null;
                                        const who =
                                            cookMissing && guestMissing
                                                ? t('overview.invoiceMissingBoth')
                                                : cookMissing
                                                  ? t('overview.invoiceMissingCook')
                                                  : t('overview.invoiceMissingGuest');
                                        return (
                                            <li key={offer.bookingRequestOfferId}>
                                                <AdminOverviewQueueItemLink
                                                    to="/{-$locale}/admin/booking-requests/$bookingRequestId/offers/$bookingRequestOfferId"
                                                    params={{
                                                        bookingRequestId: offer.bookingRequestId,
                                                        bookingRequestOfferId: offer.bookingRequestOfferId,
                                                    }}
                                                    search={{ tab: 'costs' }}
                                                    title={offer.bookingRequest.occasion}
                                                    detail={`${userDisplayName(offer.cook.user)} · ${userDisplayName(offer.bookingRequest.customer)} · ${who} · ${formatDate(offer.bookingRequest.dateTime, { locale, timeZone, dateStyle: 'medium' })}`}
                                                />
                                            </li>
                                        );
                                    })}
                                </ul>
                            </AdminOverviewQueueSection>
                        ) : null}

                        {pendingOfferChatReviewsCount > 0 ? (
                            <AdminOverviewQueueSection
                                headingId="pending-offer-chat-reviews-heading"
                                title={t('overview.offerChatsForReview')}
                                viewAll={
                                    pendingOfferChatReviewsCount > PENDING_OFFER_CHAT_REVIEWS_TAKE ? (
                                        <Link to="/{-$locale}/admin/offer-chat-reviews" className={viewAllClassName}>
                                            {t('overview.viewAll')}
                                        </Link>
                                    ) : null
                                }
                            >
                                <ul className="grid gap-2">
                                    {pendingOfferChatReviews.map((offer) => {
                                        const pending = offer.adminChatReviewPendingCount;
                                        const pendingLabel = t('overview.pendingMessages', { count: pending });
                                        return (
                                            <li key={offer.bookingRequestOfferId}>
                                                <AdminOverviewQueueItemLink
                                                    to="/{-$locale}/admin/offer-chat-reviews/$bookingRequestOfferId"
                                                    params={{ bookingRequestOfferId: offer.bookingRequestOfferId }}
                                                    title={offer.bookingRequest.occasion}
                                                    detail={`${userDisplayName(offer.bookingRequest.customer)} · ${userDisplayName(offer.cook.user)} · ${pendingLabel}`}
                                                />
                                            </li>
                                        );
                                    })}
                                </ul>
                            </AdminOverviewQueueSection>
                        ) : null}
                    </div>
                )}
            </main>
        </AdminPathPageChrome>
    );
}
