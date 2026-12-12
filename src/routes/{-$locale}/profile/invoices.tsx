import { createFileRoute } from '@tanstack/react-router';

import { ProfileCustomerInvoicesPageDocument } from '../../../web/graphql/generated';
import { routeLoaderGraphqlClient } from '../../../web/graphql/routeLoaderGraphqlClient';
import {
    parseProfileCustomerInvoicesSearch,
    ProfileCustomerInvoicesPage,
    profileCustomerInvoicesPageDescription,
    profileCustomerInvoicesPageTitle,
} from '../../../web/pages/profile/ProfileCustomerInvoicesPage';
import { seoMeta } from '../../../web/seo/seoMeta';
import { webPageUrlGet } from '../../../web/seo/webPageUrlGet';
import { localeFromParam } from '../../../web/utils/locale';

export const Route = createFileRoute('/{-$locale}/profile/invoices')({
    validateSearch: (search: Record<string, unknown>) => parseProfileCustomerInvoicesSearch(search),
    loader: routeLoaderGraphqlClient(ProfileCustomerInvoicesPageDocument),
    staleTime: 0,
    head: ({ params }) => {
        const locale = localeFromParam(params);
        return seoMeta({
            title: profileCustomerInvoicesPageTitle(locale),
            description: profileCustomerInvoicesPageDescription(locale),
            path: '/profile/invoices',
            locale,
            webPageUrl: webPageUrlGet(),
            noindex: true,
        });
    },
    component() {
        return <ProfileCustomerInvoicesPage data={Route.useLoaderData()} search={Route.useSearch()} />;
    },
});
