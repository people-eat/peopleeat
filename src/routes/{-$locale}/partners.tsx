import { createFileRoute } from '@tanstack/react-router';

import { PublicPartnersPageDocument } from '../../web/graphql/generated';
import { routeLoaderGraphqlClient } from '../../web/graphql/routeLoaderGraphqlClient';
import { PartnersPage } from '../../web/pages/PartnersPage';
import { seoMeta } from '../../web/seo/seoMeta';
import { webPageSeoText } from '../../web/seo/webPageSeoText';
import { webPageUrlGet } from '../../web/seo/webPageUrlGet';
import { localeFromParam } from '../../web/utils/locale';

export const Route = createFileRoute('/{-$locale}/partners')({
    loader: () => routeLoaderGraphqlClient(PublicPartnersPageDocument)(),
    staleTime: 0,
    head: ({ params, loaderData }) => {
        const locale = localeFromParam(params);
        const webPage = loaderData?.publicWebPage.findOne;
        if (!webPage) {
            return {};
        }
        return seoMeta({
            title: webPageSeoText(locale, webPage).title,
            description: webPageSeoText(locale, webPage).description,
            path: '/partners',
            locale,
            webPageUrl: webPageUrlGet(),
        });
    },
    component() {
        return <PartnersPage data={Route.useLoaderData()} />;
    },
});
