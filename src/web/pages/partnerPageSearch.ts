import type { BookingRequestPlanBSearch } from './bookingRequestPlanBSearch';
import { parseBookingRequestPlanBSearch } from './bookingRequestPlanBSearch';

export type PartnerPageSearch = BookingRequestPlanBSearch & {
    welcome?: true;
};

function parseWelcomeFlag(value: unknown): true | undefined {
    if (value === true || value === 1 || value === '1' || value === 'true' || value === '') return true;
    return undefined;
}

export function parsePartnerPageSearch(search: Record<string, unknown>): PartnerPageSearch {
    const parsed = parseBookingRequestPlanBSearch(search);
    const welcome = parseWelcomeFlag(search.welcome);
    return welcome ? { ...parsed, welcome: true } : parsed;
}

export function partnerPagePlanBSearch(search: PartnerPageSearch, partnerId: string): BookingRequestPlanBSearch {
    const { welcome: _welcome, ...rest } = search;
    return {
        ...rest,
        partnerId,
    };
}

export function bookingRequestPlanBHrefFromSearch(search: BookingRequestPlanBSearch): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(search)) {
        if (value == null) continue;
        if (Array.isArray(value)) {
            const items = value.map(String).filter((item) => item.length > 0);
            if (items.length > 0) params.set(key, items.join('|'));
            continue;
        }
        if (typeof value === 'string' && value.trim().length === 0) continue;
        params.set(key, String(value));
    }
    const query = params.toString();
    return query.length > 0 ? `/booking-request/plan-b?${query}` : '/booking-request/plan-b';
}
