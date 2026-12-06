import { inArray } from 'drizzle-orm';

import type { CityTestimonial, CookTestimonial, CustomerTestimonial, OccasionTestimonial, PartnerVenueTestimonial } from '../db/schema';
import { cookTestimonials, customerTestimonials } from '../db/schema';
import type { ServerRuntime } from '../domain/ServerRuntime';
import type { GqlSFileUpload } from '../graphql/generated';

import { testimonialAuthorProfilePicturesLoad } from './testimonialAuthorProfilePicturesLoad';
import type { TestimonialOfferFallbacks } from './testimonialOfferFallbacksLoad';
import { testimonialOfferFallbacksLoad } from './testimonialOfferFallbacksLoad';

type JunctionRow = Pick<CityTestimonial | PartnerVenueTestimonial | OccasionTestimonial, 'testimonialType' | 'testimonialId' | 'index'>;

export type TestimonialCatalogEntry<TCustomer, TCook> = {
    index: number;
    testimonial: TCustomer | TCook;
    /** Same gate as public curated pages (`publicationStatus = PUBLISHED`). */
    isPubliclyListed: boolean;
};

/**
 * Resolves ordered `CityTestimonials` / `PartnerVenueTestimonials` /
 * `OccasionTestimonials` junction rows into the polymorphic `Testimonial` /
 * `AdminTestimonial` union — shared by the city, partner-venue, and occasion
 * catalogs (public + admin variants). Skips entries
 * whose target row was deleted; public variants (`publishedOnly: true`) also
 * skip `PENDING_REVIEW` rows. Always stamps `isPubliclyListed` so
 * `AdminPageTestimonial` can mirror `AdminFeaturedCook.isPubliclyListed`.
 */
export async function testimonialCatalogEntriesLoad<TCustomer, TCook>(
    junctionRows: JunctionRow[],
    serverRuntime: ServerRuntime,
    args: {
        publishedOnly: boolean;
        toCustomer: (
            row: CustomerTestimonial,
            fallback: TestimonialOfferFallbacks | null,
            authorProfilePicture: GqlSFileUpload | null,
        ) => TCustomer;
        toCook: (row: CookTestimonial, fallback: TestimonialOfferFallbacks | null, authorProfilePicture: GqlSFileUpload | null) => TCook;
    },
): Promise<Array<TestimonialCatalogEntry<TCustomer, TCook>>> {
    if (junctionRows.length === 0) return [];

    const customerIds = junctionRows.filter((row) => row.testimonialType === 'CUSTOMER').map((row) => row.testimonialId);
    const cookIds = junctionRows.filter((row) => row.testimonialType === 'COOK').map((row) => row.testimonialId);

    const [customerRows, cookRows] = await Promise.all([
        customerIds.length > 0
            ? serverRuntime.db.select().from(customerTestimonials).where(inArray(customerTestimonials.customerTestimonialId, customerIds))
            : Promise.resolve([]),
        cookIds.length > 0
            ? serverRuntime.db.select().from(cookTestimonials).where(inArray(cookTestimonials.cookTestimonialId, cookIds))
            : Promise.resolve([]),
    ]);

    const customerById = new Map(customerRows.map((row) => [row.customerTestimonialId, row]));
    const cookById = new Map(cookRows.map((row) => [row.cookTestimonialId, row]));

    const customerOfferIds = customerRows.flatMap((row) => (row.bookingRequestOfferId ? [row.bookingRequestOfferId] : []));
    const cookOfferIds = cookRows.flatMap((row) => (row.bookingRequestOfferId ? [row.bookingRequestOfferId] : []));
    const [customerFallbacks, cookFallbacks, authorPicturesByUserId] = await Promise.all([
        testimonialOfferFallbacksLoad(serverRuntime.db, customerOfferIds, 'customer'),
        testimonialOfferFallbacksLoad(serverRuntime.db, cookOfferIds, 'cook'),
        testimonialAuthorProfilePicturesLoad(serverRuntime.db, [
            ...customerRows.map((row) => row.userId),
            ...cookRows.map((row) => row.userId),
        ]),
    ]);

    const result: Array<TestimonialCatalogEntry<TCustomer, TCook>> = [];
    for (const junction of junctionRows) {
        if (junction.testimonialType === 'CUSTOMER') {
            const row = customerById.get(junction.testimonialId);
            if (!row) continue;
            if (args.publishedOnly && row.publicationStatus !== 'PUBLISHED') continue;
            const fallback = row.bookingRequestOfferId ? (customerFallbacks.get(row.bookingRequestOfferId) ?? null) : null;
            result.push({
                index: junction.index,
                testimonial: args.toCustomer(row, fallback, authorPicturesByUserId.get(row.userId) ?? null),
                isPubliclyListed: row.publicationStatus === 'PUBLISHED',
            });
        } else {
            const row = cookById.get(junction.testimonialId);
            if (!row) continue;
            if (args.publishedOnly && row.publicationStatus !== 'PUBLISHED') continue;
            const fallback = row.bookingRequestOfferId ? (cookFallbacks.get(row.bookingRequestOfferId) ?? null) : null;
            result.push({
                index: junction.index,
                testimonial: args.toCook(row, fallback, authorPicturesByUserId.get(row.userId) ?? null),
                isPubliclyListed: row.publicationStatus === 'PUBLISHED',
            });
        }
    }
    return result;
}
