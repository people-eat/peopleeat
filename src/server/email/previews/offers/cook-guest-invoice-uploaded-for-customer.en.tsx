import { UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmail } from '../../templates/UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmailEnPreview() {
    return (
        <UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmail
            locale="en"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            offerUrl={`${emailPreviewFixtures.webPageUrl}/profile/booking-requests/${emailPreviewFixtures.booking.bookingRequestId}/offers/${emailPreviewFixtures.booking.bookingRequestOfferId}`}
        />
    );
}
