import { tEmail } from '../../../i18n/tEmail';
import type { Locale } from '../../../shared/locale';
import { EmailButton, EmailLayout, EmailText } from '../components';

interface Props {
    locale: Locale;
    webPageUrl: string;
    recipientFirstName?: string;
    offerUrl: string;
}

export function UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmail({ locale, webPageUrl, recipientFirstName, offerUrl }: Props) {
    const subject = userBookingRequestOfferGuestInvoicesUploadedForCustomerEmailSubject(locale);

    return (
        <EmailLayout
            locale={locale}
            webPageUrl={webPageUrl}
            preview={tEmail(locale, 'offer.guestInvoicesUploaded.preview')}
            subject={subject}
            recipientFirstName={recipientFirstName}
        >
            <EmailText>{tEmail(locale, 'offer.guestInvoicesUploaded.body')}</EmailText>
            <EmailButton href={offerUrl}>{tEmail(locale, 'offer.guestInvoicesUploaded.cta')}</EmailButton>
        </EmailLayout>
    );
}

export function userBookingRequestOfferGuestInvoicesUploadedForCustomerEmailSubject(locale: Locale): string {
    return tEmail(locale, 'offer.guestInvoicesUploaded.subject');
}
