import { UserBookingRequestOfferCustomerInvoiceUploadedForCustomerEmail } from '../../templates/UserBookingRequestOfferCustomerInvoiceUploadedForCustomerEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function UserBookingRequestOfferCustomerInvoiceUploadedForCustomerEmailDePreview() {
    return (
        <UserBookingRequestOfferCustomerInvoiceUploadedForCustomerEmail
            locale="de"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            offerUrl={`${emailPreviewFixtures.webPageUrl}/profile/booking-requests/${emailPreviewFixtures.booking.bookingRequestId}/offers/${emailPreviewFixtures.booking.bookingRequestOfferId}`}
        />
    );
}
