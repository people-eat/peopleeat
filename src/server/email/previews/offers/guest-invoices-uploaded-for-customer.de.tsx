import { UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmail } from '../../templates/UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmailDePreview() {
    return (
        <UserBookingRequestOfferGuestInvoicesUploadedForCustomerEmail
            locale="de"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            offerUrl={`${emailPreviewFixtures.webPageUrl}/profile/invoices`}
        />
    );
}
