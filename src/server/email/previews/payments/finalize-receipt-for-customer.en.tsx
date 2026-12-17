import { BookingRequestOfferPaymentFinalizeForCustomerEmail } from '../../templates/BookingRequestOfferPaymentFinalizeForCustomerEmail';
import { emailPreviewFixtures } from '../emailPreviewUtils';

export default function BookingRequestOfferPaymentFinalizeReceiptForCustomerEmailEnPreview() {
    return (
        <BookingRequestOfferPaymentFinalizeForCustomerEmail
            locale="en"
            webPageUrl={emailPreviewFixtures.webPageUrl}
            recipientFirstName={emailPreviewFixtures.recipientFirstName}
            cookFirstName={emailPreviewFixtures.booking.cookFirstName}
            startAt={emailPreviewFixtures.booking.dateTime}
            timeZone="Europe/Berlin"
            bookingRequestId={emailPreviewFixtures.booking.bookingRequestId}
            chatUrl={`${emailPreviewFixtures.webPageUrl}/profile/booking-requests/${emailPreviewFixtures.booking.bookingRequestId}/offers/${emailPreviewFixtures.booking.bookingRequestOfferId}?tab=chat`}
            previewsAttached
        />
    );
}
