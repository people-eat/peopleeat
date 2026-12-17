import { tEmail } from '../../../i18n/tEmail';
import type { Locale } from '../../../shared/locale';
import { EmailButton, EmailLayout, EmailText } from '../components';

interface Props {
    locale: Locale;
    webPageUrl: string;
    recipientFirstName?: string;
    offerUrl: string;
}

export function UserBookingRequestOfferCustomerInvoiceUploadedForCustomerEmail({
    locale,
    webPageUrl,
    recipientFirstName,
    offerUrl,
}: Props) {
    const subject = userBookingRequestOfferCustomerInvoiceUploadedForCustomerEmailSubject(locale);

    return (
        <EmailLayout
            locale={locale}
            webPageUrl={webPageUrl}
            preview={tEmail(locale, 'offer.customerInvoiceUploaded.preview')}
            subject={subject}
            recipientFirstName={recipientFirstName}
        >
            <EmailText>{tEmail(locale, 'offer.customerInvoiceUploaded.body')}</EmailText>
            <EmailButton href={offerUrl}>{tEmail(locale, 'offer.customerInvoiceUploaded.cta')}</EmailButton>
        </EmailLayout>
    );
}

export function userBookingRequestOfferCustomerInvoiceUploadedForCustomerEmailSubject(locale: Locale): string {
    return tEmail(locale, 'offer.customerInvoiceUploaded.subject');
}
