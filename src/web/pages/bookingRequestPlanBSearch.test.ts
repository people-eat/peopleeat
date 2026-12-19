import { beforeAll, describe, expect, it } from 'vitest';

import { i18nResourcesLoad } from '../../i18n/catalogCache';

import {
    bookingRequestPlanBCreateInputFromValues,
    bookingRequestPlanBEveningComplete,
    bookingRequestPlanBSearchFromValues,
    bookingRequestPlanBValuesFromSearch,
    parseBookingRequestPlanBSearch,
} from './bookingRequestPlanBSearch';

beforeAll(async () => {
    await i18nResourcesLoad('de', ['common', 'publicBooking']);
    await i18nResourcesLoad('en', ['common', 'publicBooking']);
});

describe('parseBookingRequestPlanBSearch', () => {
    it('parses plan-b steps and occasion', () => {
        const parsed = parseBookingRequestPlanBSearch({
            venueId: 'partner_abc1234567890',
            step: 'taste',
            occasionKey: 'friends',
            adults: '4',
            children: '2',
            cuisine: 'regional',
        });
        expect(parsed.venueId).toBe('partner_abc1234567890');
        expect(parsed.step).toBe('taste');
        expect(parsed.occasionKey).toBe('friends');
        expect(parsed.adults).toBe(4);
        expect(parsed.children).toBe(2);
        expect(parsed.cuisine).toBe('regional');
    });

    it('keeps partnerId distinct from venueId', () => {
        const parsed = parseBookingRequestPlanBSearch({ partnerId: 'partner_abc1234567890', adults: '3' });
        expect(parsed.partnerId).toBe('partner_abc1234567890');
        expect(parsed.venueId).toBeUndefined();
        expect(parsed.adults).toBe(3);
    });

    it('keeps venueId and partnerId when both are set', () => {
        const parsed = parseBookingRequestPlanBSearch({
            partnerId: 'partner_abc1234567890',
            venueId: 'venue_xyz1234567890',
        });
        expect(parsed.partnerId).toBe('partner_abc1234567890');
        expect(parsed.venueId).toBe('venue_xyz1234567890');
    });

    it('maps a free-text occasion onto the other chip', () => {
        const parsed = parseBookingRequestPlanBSearch({ occasion: 'Strategy workshop' });
        expect(parsed.occasionKey).toBe('other');
        expect(parsed.occasionText).toBe('Strategy workshop');
    });
});

describe('bookingRequestPlanBValuesFromSearch', () => {
    it('defaults to family, chef cuisine, and 19:00', () => {
        const values = bookingRequestPlanBValuesFromSearch({});
        expect(values.occasionKey).toBe('family');
        expect(values.cuisine).toBe('chef');
        expect(values.dateTime.getHours()).toBe(19);
        expect(values.dateTime.getMinutes()).toBe(0);
        expect(values.adultCount).toBe(4);
    });
});

describe('bookingRequestPlanBEveningComplete', () => {
    it('requires an address and a custom occasion when other is selected', () => {
        const values = bookingRequestPlanBValuesFromSearch({});
        expect(bookingRequestPlanBEveningComplete(values)).toBe(false);
        values.exactEventAddress = {
            displayText: 'Kronstraße 30, Frankfurt',
            latitude: 50.12,
            longitude: 8.69,
            addressLine1: 'Kronstraße 30',
            addressLine2: '',
            city: 'Frankfurt am Main',
            postCode: '60313',
            state: 'Hessen',
            country: 'DE',
        };
        expect(bookingRequestPlanBEveningComplete(values)).toBe(true);
        values.occasionKey = 'other';
        values.occasionCustom = '';
        expect(bookingRequestPlanBEveningComplete(values)).toBe(false);
    });
});

describe('bookingRequestPlanBCreateInputFromValues', () => {
    const address = {
        displayText: 'Kronstraße 30, Frankfurt',
        latitude: 50.12,
        longitude: 8.69,
        addressLine1: 'Kronstraße 30',
        addressLine2: '',
        city: 'Frankfurt am Main',
        postCode: '60313',
        state: 'Hessen',
        country: 'DE',
    };

    it('creates input without a price class', () => {
        const values = bookingRequestPlanBValuesFromSearch({
            location: address.displayText,
            lat: address.latitude,
            lng: address.longitude,
            addressLine1: address.addressLine1,
            city: address.city,
            postCode: address.postCode,
            state: address.state,
            country: address.country,
            cuisine: 'regional',
            occasionKey: 'family',
            message: 'Nussallergie',
        });
        values.exactEventAddress = address;
        const input = bookingRequestPlanBCreateInputFromValues(values, 'de');
        expect(input).not.toBeNull();
        expect(input?.priceClassType).toBeNull();
        expect(input?.occasion).toBe('Mit der Familie');
        expect(input?.originalMessage).toContain('Regional');
        expect(input?.originalMessage).toContain('Nussallergie');
        expect(input?.originalMessage).not.toContain('Menübeginn noch offen');
    });
});

describe('bookingRequestPlanBSearchFromValues', () => {
    it('omits default family and evening step from the URL', () => {
        const values = bookingRequestPlanBValuesFromSearch({ adults: 4 });
        const search = bookingRequestPlanBSearchFromValues({
            values,
            step: 'evening',
            venueId: 'venue_one',
        });
        expect(search.step).toBeUndefined();
        expect(search.occasionKey).toBeUndefined();
        expect(search.venueId).toBe('venue_one');
    });

    it('keeps partnerId in the URL draft', () => {
        const values = bookingRequestPlanBValuesFromSearch({ adults: 3 });
        const search = bookingRequestPlanBSearchFromValues({
            values,
            step: 'evening',
            partnerId: 'partner_one',
        });
        expect(search.partnerId).toBe('partner_one');
        expect(search.venueId).toBeUndefined();
    });
});
