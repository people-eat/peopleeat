import { tEmail } from '../../../i18n/tEmail';
import type { Locale } from '../../../shared/locale';
import { EmailButton, EmailLayout, EmailText } from '../components';

interface Props {
    locale: Locale;
    webPageUrl: string;
    recipientFirstName?: string;
    offerUrl: string;
}

export function UserBookingRequestOfferCookInvoiceUploadedForCookEmail({ locale, webPageUrl, recipientFirstName, offerUrl }: Props) {
    const subject = userBookingRequestOfferCookInvoiceUploadedForCookEmailSubject(locale);

    return (
        <EmailLayout
            locale={locale}
            webPageUrl={webPageUrl}
            preview={tEmail(locale, 'offer.cookInvoiceUploaded.preview')}
            subject={subject}
            recipientFirstName={recipientFirstName}
        >
            <EmailText>{tEmail(locale, 'offer.cookInvoiceUploaded.body')}</EmailText>
            <EmailButton href={offerUrl}>{tEmail(locale, 'offer.cookInvoiceUploaded.cta')}</EmailButton>
        </EmailLayout>
    );
}

export function userBookingRequestOfferCookInvoiceUploadedForCookEmailSubject(locale: Locale): string {
    return tEmail(locale, 'offer.cookInvoiceUploaded.subject');
}
