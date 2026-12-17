import type {
    GqlSCookBookingRequestOffer,
    GqlSCookBookingRequestOfferContext,
    GqlSCookMenu,
    GqlSCookOfferAddon,
} from '../graphql/generated';

import type { BookingRequestOfferFieldsInput } from './bookingRequestOfferFieldsBuild';
import { bookingRequestOfferFieldsBuild } from './bookingRequestOfferFieldsBuild';

export type ToGqlCookBookingRequestOfferInput = BookingRequestOfferFieldsInput & {
    suggestedMenus?: GqlSCookMenu[];
    addons?: GqlSCookOfferAddon[];
    bookingRequestContext: GqlSCookBookingRequestOfferContext;
};

export function toGqlCookBookingRequestOffer(input: ToGqlCookBookingRequestOfferInput): GqlSCookBookingRequestOffer {
    const { suggestedMenus = [], addons = [], bookingRequestContext, ...fieldsInput } = input;
    const {
        userUnreadNotificationCount: _userUnread,
        canRequestParticipantAmendment: _canRequestParticipantAmendment,
        ...fields
    } = bookingRequestOfferFieldsBuild(fieldsInput);
    return {
        ...fields,
        suggestedMenus,
        addons,
        bookingRequest: bookingRequestContext,
        cookStatementFileUpload: null,
        cookGuestInvoiceWorksheetFileUpload: null,
        cookInvoiceFileUpload: null,
        cookGuestInvoiceFileUpload: null,
        messages: [],
        // Field resolvers populate the cook's own platform testimonial and its eligibility flag.
        cookTestimonial: null,
        testimonialMissing: false,
    };
}
