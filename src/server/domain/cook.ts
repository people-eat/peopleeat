import type { CookStripeStatus } from '../../shared/cookStripe';

import type { UserStatus } from './user';

export type { CookStripeStatus } from '../../shared/cookStripe';

/** Exception kind for cook call availability — BLOCK removes a window; OPEN adds an ad-hoc window. */
export type CookCallAvailabilityExceptionType = 'BLOCK' | 'OPEN';

export type CookTravelOriginAddress = {
    displayText: string;
    latitude: number;
    longitude: number;
    addressLine1: string;
    addressLine2: string;
    city: string;
    postCode: string;
    state: string;
    country: string;
};

export type CookStripeColumns = {
    stripeAccountId: string | null;
    stripeAccountActive: boolean;
    stripeAccountActiveWasReset: boolean;
};

export function cookStripeStatusDerive(cook: CookStripeColumns): CookStripeStatus {
    if (!cook.stripeAccountId) {
        return 'EMPTY';
    }
    if (cook.stripeAccountActiveWasReset) {
        return 'ACTIVE_WAS_RESET';
    }
    if (cook.stripeAccountActive) {
        return 'COMPLETED';
    }
    return 'PREPARED';
}

/** Wallet nav badge: missing invoice address, or approved cook with incomplete Stripe. */
export function cookWalletNeedsAttentionDerive(cook: { isApprovedByAdmin: boolean; invoiceAddress: unknown } & CookStripeColumns): boolean {
    if (cook.invoiceAddress == null) return true;
    return cook.isApprovedByAdmin && cookStripeStatusDerive(cook) !== 'COMPLETED';
}

export function cookCanCreateOffersDerive(cook: { isApprovedByAdmin: boolean } & CookStripeColumns, userStatus: UserStatus): boolean {
    return userStatus === 'ACTIVE' && cook.isApprovedByAdmin && cookStripeStatusDerive(cook) === 'COMPLETED';
}

/** Chef-page exclusive requests: public, offer-ready, and a travel origin for distance. */
export function cookCanReceiveDirectBookingRequests(
    cook: { isApprovedByAdmin: boolean; isVisible: boolean; exactTravelOriginAddress: unknown } & CookStripeColumns,
    userStatus: UserStatus,
): boolean {
    return cook.isVisible && cook.exactTravelOriginAddress != null && cookCanCreateOffersDerive(cook, userStatus);
}
