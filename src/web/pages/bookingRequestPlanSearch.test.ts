import { beforeAll, describe, expect, it } from 'vitest';

import { i18nResourcesLoad } from '../../i18n/catalogCache';

import {
    bookingRequestPlanCreateInputFromValues,
    bookingRequestPlanResolveVenue,
    bookingRequestPlanSearchEqual,
    bookingRequestPlanSearchFromValues,
    bookingRequestPlanSelectableDays,
    bookingRequestPlanUsesDateChips,
    bookingRequestPlanValuesFromSearch,
    parseBookingRequestPlanSearch,
} from './bookingRequestPlanSearch';

beforeAll(async () => {
    await i18nResourcesLoad('de', ['common', 'publicBooking']);
    await i18nResourcesLoad('en', ['common', 'publicBooking']);
});

describe('parseBookingRequestPlanSearch', () => {
    it('parses venueId, firstName, cuisine, and guest aliases', () => {
        const parsed = parseBookingRequestPlanSearch({
            venueId: 'partner_abc1234567890',
            firstName: ' Sophia ',
            adultCount: '4',
            discountedCount: '2',
            cuisine: 'asian',
            step: 'contact',
            minDateTime: '2027-06-12T00:00:00.000Z',
            maxDateTime: '2027-06-17T23:59:59.000Z',
        });
        expect(parsed.venueId).toBe('partner_abc1234567890');
        expect(parsed.firstName).toBe('Sophia');
        expect(parsed.adults).toBe(4);
        expect(parsed.children).toBe(2);
        expect(parsed.cuisine).toBe('asian');
        expect(parsed.step).toBe('contact');
        expect(parsed.minDateTime).toBeDefined();
        expect(parsed.maxDateTime).toBeDefined();
    });

    it('maps legacy partnerId onto venueId', () => {
        const parsed = parseBookingRequestPlanSearch({ partnerId: 'legacy_venue' });
        expect(parsed.venueId).toBe('legacy_venue');
    });

    it('infers cuisine from preferences when cuisine param is missing', () => {
        const parsed = parseBookingRequestPlanSearch({ preferences: 'Mediterran' });
        expect(parsed.cuisine).toBe('mediterranean');
    });
});

describe('bookingRequestPlanResolveVenue', () => {
    const partnerAddress = {
        displayText: 'Andréstraße 30, Offenbach',
        latitude: 50.1,
        longitude: 8.7,
        addressLine1: 'Andréstraße 30',
        addressLine2: '',
        city: 'Offenbach am Main',
        postCode: '63067',
        state: 'Hessen',
        country: 'DE',
    };

    it('prefers URL venue over partner default', () => {
        const search = parseBookingRequestPlanSearch({
            location: 'Kronstraße 30, Frankfurt',
            lat: 50.12,
            lng: 8.69,
            city: 'Frankfurt am Main',
            addressLine1: 'Kronstraße 30',
        });
        const resolved = bookingRequestPlanResolveVenue({ search, venueDefaultAddress: partnerAddress });
        expect(resolved?.displayText).toBe('Kronstraße 30, Frankfurt');
        expect(resolved?.city).toBe('Frankfurt am Main');
    });

    it('falls back to partner default when URL has no venue', () => {
        const search = parseBookingRequestPlanSearch({ partnerId: 'x' });
        const resolved = bookingRequestPlanResolveVenue({ search, venueDefaultAddress: partnerAddress });
        expect(resolved).toEqual(partnerAddress);
    });

    it('returns null when neither URL nor partner provides a venue', () => {
        const search = parseBookingRequestPlanSearch({});
        expect(bookingRequestPlanResolveVenue({ search, venueDefaultAddress: null })).toBeNull();
    });
});

describe('bookingRequestPlanValuesFromSearch / searchFromValues', () => {
    it('round-trips cuisine, price class, and guests through URL draft helpers', () => {
        const search = parseBookingRequestPlanSearch({
            adults: 3,
            children: 1,
            cuisine: 'regional',
            priceClass: 'HIGH',
            firstName: 'Sophia',
            venueId: 'partner1',
        });
        const values = bookingRequestPlanValuesFromSearch(search);
        expect(values.adultCount).toBe(3);
        expect(values.discountedCount).toBe(1);
        expect(values.cuisine).toBe('regional');
        expect(values.priceClassType).toBe('HIGH');
        expect(values.dateTime.getHours()).toBe(19);

        const next = bookingRequestPlanSearchFromValues({
            values,
            step: 'contact',
            venueId: search.venueId,
            firstName: search.firstName,
            minDateTime: search.minDateTime,
            maxDateTime: search.maxDateTime,
        });
        expect(next.step).toBe('contact');
        expect(next.cuisine).toBe('regional');
        expect(next.priceClass).toBe('HIGH');
        expect(next.firstName).toBe('Sophia');
        expect(next.venueId).toBe('partner1');
        expect(bookingRequestPlanSearchEqual(next, { ...next })).toBe(true);
    });

    it('defaults price class to MEDIUM and omits it from the URL draft', () => {
        const values = bookingRequestPlanValuesFromSearch(parseBookingRequestPlanSearch({}));
        expect(values.priceClassType).toBe('MEDIUM');
        const next = bookingRequestPlanSearchFromValues({ values, step: 'details' });
        expect(next.priceClass).toBeUndefined();
    });
});

describe('bookingRequestPlanSelectableDays', () => {
    it('returns days within min/max bounds', () => {
        const days = bookingRequestPlanSelectableDays({
            minDateTime: new Date('2027-06-12T10:00:00.000Z'),
            maxDateTime: new Date('2027-06-14T20:00:00.000Z'),
        });
        expect(days.length).toBeGreaterThanOrEqual(2);
        expect(days.length).toBeLessThanOrEqual(4);
    });

    it('returns no chip days when the window is open-ended', () => {
        expect(bookingRequestPlanSelectableDays({ minDateTime: undefined, maxDateTime: undefined })).toEqual([]);
        expect(
            bookingRequestPlanSelectableDays({
                minDateTime: new Date('2027-06-12T10:00:00.000Z'),
                maxDateTime: undefined,
            }),
        ).toEqual([]);
    });
});

describe('bookingRequestPlanUsesDateChips', () => {
    it('uses chips only for bounded windows of at most 14 days', () => {
        expect(
            bookingRequestPlanUsesDateChips(
                {
                    minDateTime: new Date('2027-06-01T10:00:00.000Z'),
                    maxDateTime: new Date('2027-06-05T20:00:00.000Z'),
                },
                5,
            ),
        ).toBe(true);
        expect(
            bookingRequestPlanUsesDateChips(
                {
                    minDateTime: new Date('2027-06-01T10:00:00.000Z'),
                    maxDateTime: new Date('2027-07-01T20:00:00.000Z'),
                },
                30,
            ),
        ).toBe(false);
        expect(bookingRequestPlanUsesDateChips({ minDateTime: undefined, maxDateTime: undefined }, 0)).toBe(false);
    });
});

describe('bookingRequestPlanCreateInputFromValues', () => {
    const exactEventAddress = {
        displayText: 'Kronstraße 30, Frankfurt',
        latitude: 50.12,
        longitude: 8.69,
        addressLine1: 'Kronstraße 30',
        addressLine2: '',
        city: 'Frankfurt am Main',
        postCode: '60323',
        state: 'Hessen',
        country: 'DE',
    };

    it('stores one named participant per guest', () => {
        const input = bookingRequestPlanCreateInputFromValues(
            {
                adultCount: 2,
                discountedCount: 1,
                locationSearchText: exactEventAddress.displayText,
                exactEventAddress,
                dateTime: new Date('2027-06-12T17:00:00.000Z'),
                cuisine: 'mediterranean',
                priceClassType: 'MEDIUM',
                originalMessage: 'Keine Nüsse',
                redeemCode: '',
                occasion: '',
                settingChoice: null,
            },
            'de',
        );

        expect(input?.participants).toEqual([
            { type: 'ADULT', name: 'Erwachsener 1', restrictions: [] },
            { type: 'ADULT', name: 'Erwachsener 2', restrictions: [] },
            { type: 'DISCOUNTED', name: 'Kind 1', restrictions: [] },
        ]);
    });

    it('uses English default names for the English locale', () => {
        const input = bookingRequestPlanCreateInputFromValues(
            {
                adultCount: 1,
                discountedCount: 1,
                locationSearchText: exactEventAddress.displayText,
                exactEventAddress,
                dateTime: new Date('2027-06-12T17:00:00.000Z'),
                cuisine: 'asian',
                priceClassType: 'MEDIUM',
                originalMessage: 'No nuts',
                redeemCode: '',
                occasion: '',
                settingChoice: null,
            },
            'en',
        );

        expect(input?.participants.map((participant) => participant.name)).toEqual(['Adult 1', 'Child 1']);
    });

    it('omits price class when includePriceClassType is false', () => {
        const input = bookingRequestPlanCreateInputFromValues(
            {
                adultCount: 2,
                discountedCount: 0,
                locationSearchText: exactEventAddress.displayText,
                exactEventAddress,
                dateTime: new Date('2027-06-12T17:00:00.000Z'),
                cuisine: 'mediterranean',
                priceClassType: 'HIGH',
                originalMessage: 'No nuts',
                redeemCode: '',
                occasion: '',
                settingChoice: null,
            },
            'en',
            { includePriceClassType: false },
        );

        expect(input?.priceClassType).toBeNull();
    });

    it('rejects an empty message by default', () => {
        const input = bookingRequestPlanCreateInputFromValues(
            {
                adultCount: 2,
                discountedCount: 0,
                locationSearchText: exactEventAddress.displayText,
                exactEventAddress,
                dateTime: new Date('2027-06-12T17:00:00.000Z'),
                cuisine: 'mediterranean',
                priceClassType: 'MEDIUM',
                originalMessage: '   ',
                redeemCode: '',
                occasion: '',
                settingChoice: null,
            },
            'en',
        );

        expect(input).toBeNull();
    });

    it('allows an empty message when allowEmptyMessage is true', () => {
        const input = bookingRequestPlanCreateInputFromValues(
            {
                adultCount: 2,
                discountedCount: 0,
                locationSearchText: exactEventAddress.displayText,
                exactEventAddress,
                dateTime: new Date('2027-06-12T17:00:00.000Z'),
                cuisine: 'mediterranean',
                priceClassType: 'MEDIUM',
                originalMessage: '',
                redeemCode: '',
                occasion: '',
                settingChoice: null,
            },
            'en',
            { allowEmptyMessage: true },
        );

        expect(input?.originalMessage).toBe('');
    });
});
