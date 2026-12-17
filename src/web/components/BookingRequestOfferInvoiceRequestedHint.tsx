import { Link } from '@tanstack/react-router';
import { InfoIcon } from 'lucide-react';

import { t } from '../../i18n/t';
import { formatDateTime } from '../../shared';
import type { Locale } from '../../shared/locale';

import { Button } from './base/button';
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from './base/popover';
import { StatusAlert } from './base/status-alert';

export type BookingRequestOfferInvoiceRequestedKind = 'peopleeat' | 'cookGuest' | 'cookGuestUpload';

export function BookingRequestOfferInvoiceRequestedHint({
    locale,
    timeZone,
    requestedAt,
    kind,
    bookingRequestId,
    requestedLabel,
    presentation,
}: {
    locale: Locale;
    timeZone: string;
    requestedAt: string | Date;
    kind: BookingRequestOfferInvoiceRequestedKind;
    bookingRequestId?: string;
    requestedLabel: string;
    presentation: 'popover' | 'banner';
}) {
    const date = formatDateTime(requestedAt, { locale, timeZone, dateStyle: 'medium', timeStyle: 'short' });
    const title =
        kind === 'cookGuestUpload'
            ? t(locale, 'common', 'paymentDocument.requestedCookGuestUploadTitle')
            : t(locale, 'common', 'paymentDocument.requestedTitle');
    const body =
        kind === 'peopleeat'
            ? t(locale, 'common', 'paymentDocument.requestedPeopleeatBody', { date })
            : kind === 'cookGuest'
              ? t(locale, 'common', 'paymentDocument.requestedCookGuestBody', { date })
              : t(locale, 'common', 'paymentDocument.requestedCookGuestUploadBody', { date });
    const showSupport = kind !== 'cookGuestUpload';
    const supportSubject =
        kind === 'cookGuest'
            ? t(locale, 'common', 'paymentDocument.supportSubjectCook')
            : t(locale, 'common', 'paymentDocument.supportSubjectPeopleeat');
    const supportLink = showSupport ? (
        <Button type="button" variant="outline" size="sm" asChild>
            <Link
                to="/{-$locale}/profile/support-requests/create"
                search={{
                    ...(bookingRequestId ? { bookingRequestId } : {}),
                    subject: supportSubject,
                }}
            >
                {t(locale, 'common', 'paymentDocument.requestedSupport')}
            </Link>
        </Button>
    ) : null;

    if (presentation === 'banner') {
        return (
            <StatusAlert tone={kind === 'cookGuestUpload' ? 'warning' : 'info'} title={title}>
                <div className="grid gap-2">
                    <p>{body}</p>
                    {showSupport ? <p>{t(locale, 'common', 'paymentDocument.requestedUrgent')}</p> : null}
                    {supportLink}
                </div>
            </StatusAlert>
        );
    }

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground">
                    {requestedLabel}
                    <InfoIcon aria-hidden />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80">
                <PopoverHeader>
                    <PopoverTitle>{title}</PopoverTitle>
                    <PopoverDescription>{body}</PopoverDescription>
                </PopoverHeader>
                {showSupport ? (
                    <div className="mt-3 grid gap-2">
                        <p className="text-sm text-muted-foreground">{t(locale, 'common', 'paymentDocument.requestedUrgent')}</p>
                        {supportLink}
                    </div>
                ) : null}
            </PopoverContent>
        </Popover>
    );
}
