import { t } from '../../i18n/t';
import { bookingRequestParticipantsFromCounts } from '../../shared/bookingRequestParticipants';
import type { Locale } from '../../shared/locale';
import type { GqlCUserBookingRequestCreate, GqlCUserBookingRequestExactEventAddressInput } from '../graphql/generated';

import { bookingRequestFormHourOptions, bookingRequestFormMinuteOptions } from './bookingRequestFormSearch';
import type { BookingRequestPlanSearch, BookingRequestPlanValues } from './bookingRequestPlanSearch';
import {
    bookingRequestPlanCuisineLabel,
    bookingRequestPlanSearchEqual,
    bookingRequestPlanValuesFromSearch,
    parseBookingRequestPlanSearch,
} from './bookingRequestPlanSearch';

const bookingRequestPlanBSteps = ['evening', 'taste', 'contact'] as const;
export type BookingRequestPlanBStep = (typeof bookingRequestPlanBSteps)[number];

export const bookingRequestPlanBOccasionKeys = ['enjoy', 'family', 'friends', 'together', 'celebrate', 'other'] as const;
export type BookingRequestPlanBOccasionKey = (typeof bookingRequestPlanBOccasionKeys)[number];

export type BookingRequestPlanBSearch = Omit<BookingRequestPlanSearch, 'step'> & {
    step?: BookingRequestPlanBStep;
    occasionKey?: BookingRequestPlanBOccasionKey;
    occasionText?: string;
    partnerId?: string;
};

export type BookingRequestPlanBValues = BookingRequestPlanValues & {
    occasionKey: BookingRequestPlanBOccasionKey;
    occasionCustom: string;
};

function isPlanBStep(value: unknown): value is BookingRequestPlanBStep {
    return typeof value === 'string' && (bookingRequestPlanBSteps as readonly string[]).includes(value);
}

function isOccasionKey(value: unknown): value is BookingRequestPlanBOccasionKey {
    return typeof value === 'string' && (bookingRequestPlanBOccasionKeys as readonly string[]).includes(value);
}

function occasionKeyFromOccasion(occasion: string | undefined): BookingRequestPlanBOccasionKey | undefined {
    if (!occasion) return undefined;
    const normalized = occasion.trim().toLowerCase();
    if (normalized.length === 0) return undefined;
    if (normalized.includes('einfach') || normalized.includes('enjoy')) return 'enjoy';
    if (normalized.includes('family') || normalized.includes('familie')) return 'family';
    if (normalized.includes('freund') || normalized.includes('friend')) return 'friends';
    if (normalized.includes('zweite') || normalized.includes('together') || normalized.includes('two')) return 'together';
    if (normalized.includes('celebrate') || normalized.includes('celebration') || normalized.includes('feier')) return 'celebrate';
    return 'other';
}

export function bookingRequestPlanBOccasionLabel(key: BookingRequestPlanBOccasionKey, locale: Locale): string {
    return t(locale, 'publicBooking', `planB.evening.occasions.${key}`);
}

function bookingRequestPlanBOccasionValue(values: BookingRequestPlanBValues, locale: Locale): string {
    if (values.occasionKey === 'other') {
        const custom = values.occasionCustom.trim();
        return custom.length > 0 ? custom : bookingRequestPlanBOccasionLabel('other', locale);
    }
    return bookingRequestPlanBOccasionLabel(values.occasionKey, locale);
}

export function bookingRequestPlanBEveningComplete(values: BookingRequestPlanBValues): boolean {
    if (values.exactEventAddress == null || values.adultCount < 1) return false;
    if (values.occasionKey === 'other' && values.occasionCustom.trim().length === 0) return false;
    return true;
}

export function parseBookingRequestPlanBSearch(search: Record<string, unknown>): BookingRequestPlanBSearch {
    const partnerIdRaw = search.partnerId;
    const rest = { ...search };
    delete rest.partnerId;
    const parsed = parseBookingRequestPlanSearch(rest);
    const step = isPlanBStep(search.step) ? search.step : undefined;
    const occasionKey = isOccasionKey(search.occasionKey) ? search.occasionKey : occasionKeyFromOccasion(parsed.occasion);
    const occasionText =
        typeof search.occasionText === 'string' && search.occasionText.trim().length > 0
            ? search.occasionText.trim()
            : occasionKey === 'other' && parsed.occasion
              ? parsed.occasion
              : undefined;
    const partnerId = typeof partnerIdRaw === 'string' && partnerIdRaw.trim().length > 0 ? partnerIdRaw.trim() : undefined;
    return {
        ...parsed,
        step,
        occasionKey,
        occasionText,
        partnerId,
    };
}

function planSearchFromPlanB(search: BookingRequestPlanBSearch): BookingRequestPlanSearch {
    const { step: _step, occasionKey: _occasionKey, occasionText: _occasionText, partnerId: _partnerId, ...rest } = search;
    return rest;
}

export function bookingRequestPlanBValuesFromSearch(
    search: BookingRequestPlanBSearch,
    venueDefaultAddress?: GqlCUserBookingRequestExactEventAddressInput | null,
): BookingRequestPlanBValues {
    const base = bookingRequestPlanValuesFromSearch(planSearchFromPlanB(search), venueDefaultAddress);
    const occasionKey = search.occasionKey ?? 'family';
    const occasionCustom = occasionKey === 'other' ? (search.occasionText ?? search.occasion ?? '').trim() : '';
    return {
        ...base,
        occasion: bookingRequestPlanBOccasionValue({ ...base, occasionKey, occasionCustom }, 'de'),
        occasionKey,
        occasionCustom,
    };
}

export function bookingRequestPlanBSearchFromValues(input: {
    values: BookingRequestPlanBValues;
    step: BookingRequestPlanBStep;
    venueId?: string;
    partnerId?: string;
    firstName?: string;
    minDateTime?: string;
    maxDateTime?: string;
}): BookingRequestPlanBSearch {
    const { values, step, venueId, partnerId, firstName, minDateTime, maxDateTime } = input;
    const address = values.exactEventAddress;
    return {
        occasion: bookingRequestPlanBOccasionValue(values, 'de'),
        dateTime: values.dateTime.toISOString(),
        minDateTime,
        maxDateTime,
        adults: values.adultCount,
        children: values.discountedCount > 0 ? values.discountedCount : undefined,
        message: values.originalMessage.trim() || undefined,
        preferences: [bookingRequestPlanCuisineLabel(values.cuisine, 'de')],
        cuisine: values.cuisine,
        redeemCode: values.redeemCode.trim() || undefined,
        location: address?.displayText.trim() || values.locationSearchText.trim() || undefined,
        lat: address?.latitude,
        lng: address?.longitude,
        addressLine1: address?.addressLine1 || undefined,
        addressLine2: address?.addressLine2 || undefined,
        city: address?.city || undefined,
        postCode: address?.postCode || undefined,
        state: address?.state || undefined,
        country: address?.country || undefined,
        venueId,
        partnerId,
        firstName,
        step: step === 'evening' ? undefined : step,
        occasionKey: values.occasionKey === 'family' ? undefined : values.occasionKey,
        occasionText: values.occasionKey === 'other' ? values.occasionCustom.trim() || undefined : undefined,
    };
}

export function bookingRequestPlanBSearchEqual(a: BookingRequestPlanBSearch, b: BookingRequestPlanBSearch): boolean {
    return (
        bookingRequestPlanSearchEqual(planSearchFromPlanB(a), planSearchFromPlanB(b)) &&
        a.step === b.step &&
        a.occasionKey === b.occasionKey &&
        a.occasionText === b.occasionText &&
        a.partnerId === b.partnerId
    );
}

function bookingRequestPlanBCreateMessage(values: BookingRequestPlanBValues, locale: Locale): string {
    const cuisine = bookingRequestPlanCuisineLabel(values.cuisine, locale);
    const notes = values.originalMessage.trim();
    if (notes.length === 0) {
        return t(locale, 'publicBooking', 'planB.createMessageCuisineOnly', { cuisine });
    }
    return t(locale, 'publicBooking', 'planB.createMessage', { cuisine, notes });
}

export function bookingRequestPlanBCreateInputFromValues(
    values: BookingRequestPlanBValues,
    locale: Locale,
): GqlCUserBookingRequestCreate | null {
    if (!bookingRequestPlanBEveningComplete(values)) return null;
    const exactEventAddress = values.exactEventAddress;
    if (!exactEventAddress) return null;
    return {
        occasion: bookingRequestPlanBOccasionValue(values, locale),
        dateTime: values.dateTime.toISOString(),
        exactEventAddress,
        originalMessage: bookingRequestPlanBCreateMessage(values, locale),
        preferences: [bookingRequestPlanCuisineLabel(values.cuisine, locale)],
        participants: bookingRequestParticipantsFromCounts({
            adultCount: values.adultCount,
            discountedCount: values.discountedCount,
            locale,
        }),
        priceClassType: null,
        redeemCode: values.redeemCode.trim() || null,
        setting: null,
    };
}

export function bookingRequestPlanBDinnerTimeOptions(
    dateTime: Date,
    bounds: Parameters<typeof bookingRequestFormHourOptions>[1],
): Array<{ hour: number; minute: number }> {
    const hours = bookingRequestFormHourOptions(dateTime, bounds);
    const options: Array<{ hour: number; minute: number }> = [];
    for (const hour of hours) {
        const minutes = bookingRequestFormMinuteOptions(dateTime, hour, bounds);
        for (const minute of minutes) {
            if (minute === 0 || minute === 30) {
                options.push({ hour, minute });
            }
        }
        if (minutes.length > 0 && !minutes.includes(0) && !minutes.includes(30)) {
            options.push({ hour, minute: minutes[0]! });
        }
    }
    return options;
}
