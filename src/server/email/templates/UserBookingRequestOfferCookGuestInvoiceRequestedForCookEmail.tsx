import { tEmail } from '../../../i18n/tEmail';
import type { Locale } from '../../../shared/locale';
import { EmailButton, EmailLayout, EmailText } from '../components';

interface Props {
    locale: Locale;
    webPageUrl: string;
    recipientFirstName?: string;
    customerFirstName: string;
    offerUrl: string;
}

export function UserBookingRequestOfferCookGuestInvoiceRequestedForCookEmail({
    locale,
    webPageUrl,
    recipientFirstName,
    customerFirstName,
    offerUrl,
}: Props) {
    const subject = userBookingRequestOfferCookGuestInvoiceRequestedForCookEmailSubject(locale);

    return (
        <EmailLayout
            locale={locale}
            webPageUrl={webPageUrl}
            preview={tEmail(locale, 'offer.cookGuestInvoiceRequested.preview', { customerFirstName })}
            subject={subject}
            recipientFirstName={recipientFirstName}
        >
            <EmailText>{tEmail(locale, 'offer.cookGuestInvoiceRequested.body', { customerFirstName })}</EmailText>
            <EmailButton href={offerUrl}>{tEmail(locale, 'offer.cookGuestInvoiceRequested.cta')}</EmailButton>
        </EmailLayout>
    );
}

export function userBookingRequestOfferCookGuestInvoiceRequestedForCookEmailSubject(locale: Locale): string {
    return tEmail(locale, 'offer.cookGuestInvoiceRequested.subject');
}
