import { beforeAll, describe, expect, it } from 'vitest';

import { i18nResourcesLoad } from '../../i18n/catalogCache';

import { bookingRequestPlanBHrefFromSearch, parsePartnerPageSearch, partnerPagePlanBSearch } from './partnerPageSearch';

beforeAll(async () => {
    await i18nResourcesLoad('de', ['common', 'publicBooking']);
});

describe('parsePartnerPageSearch', () => {
    it('parses welcome as a present flag and keeps booking query params', () => {
        const parsed = parsePartnerPageSearch({
            welcome: 'true',
            venueId: 'venue_abc1234567890',
            adults: '3',
            cuisine: 'chef',
            occasionKey: 'together',
        });
        expect(parsed.welcome).toBe(true);
        expect(parsed.venueId).toBe('venue_abc1234567890');
        expect(parsed.adults).toBe(3);
        expect(parsed.cuisine).toBe('chef');
        expect(parsed.occasionKey).toBe('together');
    });

    it('treats an empty welcome flag as present', () => {
        expect(parsePartnerPageSearch({ welcome: '' }).welcome).toBe(true);
        expect(parsePartnerPageSearch({ welcome: false }).welcome).toBeUndefined();
        expect(parsePartnerPageSearch({}).welcome).toBeUndefined();
    });
});

describe('partnerPagePlanBSearch', () => {
    it('forwards booking query params and the partner id, omitting welcome', () => {
        const search = parsePartnerPageSearch({
            welcome: true,
            venueId: 'venue_one',
            adults: '2',
            cuisine: 'regional',
        });
        const next = partnerPagePlanBSearch(search, 'partner_one');
        expect(next.partnerId).toBe('partner_one');
        expect(next.venueId).toBe('venue_one');
        expect(next.adults).toBe(2);
        expect(next.cuisine).toBe('regional');
    });
});

describe('bookingRequestPlanBHrefFromSearch', () => {
    it('builds a query string from defined fields', () => {
        const href = bookingRequestPlanBHrefFromSearch({
            partnerId: 'partner_one',
            venueId: 'venue_one',
            adults: 3,
        });
        expect(href).toContain('/booking-request/plan-b?');
        expect(href).toContain('partnerId=partner_one');
        expect(href).toContain('venueId=venue_one');
        expect(href).toContain('adults=3');
    });
});
