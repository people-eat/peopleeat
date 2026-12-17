import { tEmail } from '../../../i18n/tEmail';
import type { Locale } from '../../../shared/locale';
import { EmailButton, EmailLayout, EmailText } from '../components';

interface Props {
    locale: Locale;
    webPageUrl: string;
    recipientFirstName?: string;
    offerUrl: string;
}

export function UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmail({
    locale,
    webPageUrl,
    recipientFirstName,
    offerUrl,
}: Props) {
    const subject = userBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmailSubject(locale);

    return (
        <EmailLayout
            locale={locale}
            webPageUrl={webPageUrl}
            preview={tEmail(locale, 'offer.cookGuestInvoiceUploaded.preview')}
            subject={subject}
            recipientFirstName={recipientFirstName}
        >
            <EmailText>{tEmail(locale, 'offer.cookGuestInvoiceUploaded.body')}</EmailText>
            <EmailButton href={offerUrl}>{tEmail(locale, 'offer.cookGuestInvoiceUploaded.cta')}</EmailButton>
        </EmailLayout>
    );
}

export function userBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmailSubject(locale: Locale): string {
    return tEmail(locale, 'offer.cookGuestInvoiceUploaded.subject');
}
