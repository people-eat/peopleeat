import { createFileRoute, notFound, redirect } from '@tanstack/react-router';

import { contentLocaleText } from '../../shared/contentSection';
import { VenueBPageDocument } from '../../web/graphql/generated';
import { routeLoaderGraphqlClient } from '../../web/graphql/routeLoaderGraphqlClient';
import { parseVenueBSearch, VenueBPage } from '../../web/pages/VenueBPage';
import { seoMeta } from '../../web/seo/seoMeta';
import { webPageUrlGet } from '../../web/seo/webPageUrlGet';
import { DEFAULT_LOCALE, localeFromParam } from '../../web/utils/locale';

export const Route = createFileRoute('/{-$locale}/venues-b_/$pathName')({
    validateSearch: (search: Record<string, unknown>) => parseVenueBSearch(search),
    loader: async (ctx) => {
        const data = await routeLoaderGraphqlClient(VenueBPageDocument, {
            pathName: ctx.params.pathName,
        })();
        const venue = data.publicPartnerVenue.findOneByPathName;
        if (!venue) {
            throw notFound();
        }
        if (venue.pathName !== ctx.params.pathName) {
            const locale = localeFromParam(ctx.params);
            const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
            throw redirect({ href: `${prefix}/venues-b/${venue.pathName}`, statusCode: 301 });
        }
        return data;
    },
    staleTime: 0,
    head: ({ params, loaderData }) => {
        const locale = localeFromParam(params);
        const venue = loaderData?.publicPartnerVenue.findOneByPathName;
        if (!venue) {
            return {};
        }
        return seoMeta({
            title: contentLocaleText(venue.titleDe, venue.titleEn, locale),
            description: contentLocaleText(venue.descriptionDe, venue.descriptionEn, locale),
            path: `/venues-b/${venue.pathName}`,
            locale,
            webPageUrl: webPageUrlGet(),
            image: '/dinner-venue-b.webp',
            noindex: true,
        });
    },
    component() {
        return <VenueBPage data={Route.useLoaderData()} search={Route.useSearch()} />;
    },
});
