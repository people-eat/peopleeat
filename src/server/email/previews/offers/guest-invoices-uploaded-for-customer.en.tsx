import { UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmail } from '../../templates/UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmailEnPreview() {
    return (
        <UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmail
            locale="en"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            offerUrl={`${emailPreviewFixtures.webPageUrl}/profile/invoices`}
        />
    );
}
