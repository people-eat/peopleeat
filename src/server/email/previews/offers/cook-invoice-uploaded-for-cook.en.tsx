import { UserBookingRequestOfferCookInvoiceUploadedForCookEmail } from '../../templates/UserBookingRequestOfferCookInvoiceUploadedForCookEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function UserBookingRequestOfferCookInvoiceUploadedForCookEmailEnPreview() {
    return (
        <UserBookingRequestOfferCookInvoiceUploadedForCookEmail
            locale="en"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            offerUrl={`${emailPreviewFixtures.webPageUrl}/profile/booking-request-offers/${emailPreviewFixtures.booking.bookingRequestOfferId}`}
        />
    );
}
