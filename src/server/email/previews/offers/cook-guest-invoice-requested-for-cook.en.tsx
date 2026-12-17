import { UserBookingRequestOfferCookGuestInvoiceRequestedForCookEmail } from '../../templates/UserBookingRequestOfferCookGuestInvoiceRequestedForCookEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function UserBookingRequestOfferCookGuestInvoiceRequestedForCookEmailEnPreview() {
    return (
        <UserBookingRequestOfferCookGuestInvoiceRequestedForCookEmail
            locale="en"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            customerFirstName={emailPreviewFixtures.booking.customerFirstName}
            offerUrl={`${emailPreviewFixtures.webPageUrl}/profile/booking-request-offers/${emailPreviewFixtures.booking.bookingRequestOfferId}`}
        />
    );
}
