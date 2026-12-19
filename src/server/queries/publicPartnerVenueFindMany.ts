import type { ServerRuntime } from '../domain/ServerRuntime';
import type { GqlSPublicPartnerVenue, GqlSPublicPartnerVenueQueryFindManyArgs } from '../graphql/generated';
import { toGqlPublicPartnerVenue } from '../mappers/toGqlPartner';
import { publicPublishedPartnerVenuesFindMany } from '../utils/contentPageFind';

export async function publicPartnerVenueFindMany(
    args: GqlSPublicPartnerVenueQueryFindManyArgs | undefined,
    serverRuntime: ServerRuntime,
): Promise<GqlSPublicPartnerVenue[]> {
    const rows = await publicPublishedPartnerVenuesFindMany(serverRuntime.db, args?.partnerId);
    return rows.map(toGqlPublicPartnerVenue);
}
