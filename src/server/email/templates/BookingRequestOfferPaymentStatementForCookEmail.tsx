import { tEmail } from '../../../i18n/tEmail';
import type { Locale } from '../../../shared/locale';
import { BookingRequestEmailBookingNumber, EmailButton, EmailLayout, EmailText } from '../components';
import { bookingRequestEmailCookFinancesUrl } from '../components/bookingRequestEmailUrls';

interface BookingRequestOfferPaymentStatementForCookEmailProps {
    locale: Locale;
    webPageUrl: string;
    recipientFirstName?: string;
    bookingRequestId: string;
    occasion: string;
}

export function BookingRequestOfferPaymentStatementForCookEmail({
    locale,
    webPageUrl,
    recipientFirstName,
    bookingRequestId,
    occasion,
}: BookingRequestOfferPaymentStatementForCookEmailProps) {
    const subject = bookingRequestOfferPaymentStatementForCookEmailSubject(locale);
    const financesUrl = bookingRequestEmailCookFinancesUrl(webPageUrl);

    return (
        <EmailLayout
            locale={locale}
            webPageUrl={webPageUrl}
            preview={tEmail(locale, 'payment.statement.preview')}
            subject={subject}
            recipientFirstName={recipientFirstName}
        >
            <EmailText>{tEmail(locale, 'payment.statement.body', { occasion })}</EmailText>
            <EmailButton href={financesUrl}>{tEmail(locale, 'payment.statement.cta')}</EmailButton>
            <BookingRequestEmailBookingNumber locale={locale} bookingRequestId={bookingRequestId} />
        </EmailLayout>
    );
}

export function bookingRequestOfferPaymentStatementForCookEmailSubject(locale: Locale): string {
    return tEmail(locale, 'payment.statement.subject');
}
