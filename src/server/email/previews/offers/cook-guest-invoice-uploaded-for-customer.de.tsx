import { UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmail } from '../../templates/UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmailDePreview() {
    return (
        <UserBookingRequestOfferCookGuestInvoiceUploadedForCustomerEmail
            locale="de"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            offerUrl={`${emailPreviewFixtures.webPageUrl}/profile/booking-requests/${emailPreviewFixtures.booking.bookingRequestId}/offers/${emailPreviewFixtures.booking.bookingRequestOfferId}`}
        />
    );
}
