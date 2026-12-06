import { Link, useNavigate } from '@tanstack/react-router';

import { t } from '../../../i18n/t';
import { Badge } from '../../components/base/badge';
import { Button } from '../../components/base/button';
import { StatusAlert } from '../../components/base/status-alert';
import { Tabs, TabsList, TabsTrigger } from '../../components/base/tabs';
import { CookBookingRequestCard } from '../../components/CookBookingRequestCard';
import type { GqlCProfileCookBookingRequestPoolPageQuery } from '../../graphql/generated';
import { ProfileCookBookingRequestPoolPageUpdatesDocument } from '../../graphql/generated';
import { useLocale } from '../../hooks/useLocale';
import { useUserUpdatesSeed } from '../../hooks/useUserUpdatesSeed';

import { cookStubRouteBySlug } from './cookCatalog';

const route = cookStubRouteBySlug('booking-request-pool');

export const profileCookBookingRequestPoolPageTitle = route.title;
export const profileCookBookingRequestPoolPageDescription = route.description;

const POOL_VIEWS = ['open', 'declined'] as const;
type PoolView = (typeof POOL_VIEWS)[number];

export type ProfileCookBookingRequestPoolSearch = {
    view?: 'declined';
};

export function parseProfileCookBookingRequestPoolSearch(search: Record<string, unknown>): ProfileCookBookingRequestPoolSearch {
    return { view: search.view === 'declined' ? 'declined' : undefined };
}

function poolSearchForUrl(view: PoolView): ProfileCookBookingRequestPoolSearch {
    return { view: view === 'declined' ? 'declined' : undefined };
}

export function ProfileCookBookingRequestPoolPage({
    data,
    search,
}: {
    data: GqlCProfileCookBookingRequestPoolPageQuery;
    search: ProfileCookBookingRequestPoolSearch;
}) {
    const locale = useLocale();
    const navigate = useNavigate({ from: '/{-$locale}/profile/booking-request-pool' });
    const seedUser = data.currentSession.user ?? null;
    const user = useUserUpdatesSeed(seedUser, ProfileCookBookingRequestPoolPageUpdatesDocument);
    const view: PoolView = search.view === 'declined' ? 'declined' : 'open';

    const openRequests = user?.cook?.openBookingRequests ?? [];
    const declinedRequests = user?.cook?.declinedBookingRequests ?? [];
    const requests = view === 'declined' ? declinedRequests : openRequests;

    return (
        <main id="main-content" className="@container grid w-full min-w-0 content-start gap-6">
            <StatusAlert
                tone="info"
                title={route.description(locale)}
                action={
                    <Button asChild variant="outline" size="sm">
                        <Link to="/{-$locale}/profile/travel">{t(locale, 'profileCook', 'pool.adjustTravelRadius')}</Link>
                    </Button>
                }
            />

            <Tabs
                value={view}
                onValueChange={(value) => {
                    void navigate({ search: poolSearchForUrl(value as PoolView) });
                }}
            >
                <TabsList variant="line" aria-label={t(locale, 'profileCook', 'pool.status')}>
                    <TabsTrigger value="open">
                        {t(locale, 'profileCook', 'pool.open')}
                        <Badge variant="outline" className="bg-muted">
                            {openRequests.length}
                        </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="declined">
                        {t(locale, 'profileCook', 'pool.declined')}
                        <Badge variant="outline" className="bg-muted">
                            {declinedRequests.length}
                        </Badge>
                    </TabsTrigger>
                </TabsList>
            </Tabs>

            {requests.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                    {t(locale, 'profileCook', view === 'open' ? 'pool.emptyOpen' : 'pool.emptyDeclined')}
                </p>
            ) : (
                (() => {
                    const requested = requests.filter((request) => request.requestedByCustomer);
                    const others = requests.filter((request) => !request.requestedByCustomer);
                    const sections =
                        view === 'open' && requested.length > 0
                            ? [
                                  { key: 'requested', title: t(locale, 'profileCook', 'pool.requestedYou'), items: requested },
                                  ...(others.length > 0
                                      ? [{ key: 'nearby', title: t(locale, 'profileCook', 'pool.nearby'), items: others }]
                                      : []),
                              ]
                            : [{ key: 'all', title: null, items: requests }];
                    return (
                        <div className="grid gap-8">
                            {sections.map((section) => (
                                <div key={section.key} className="grid gap-4">
                                    {section.title ? <h2 className="text-sm font-medium text-foreground">{section.title}</h2> : null}
                                    <ul className="grid grid-cols-1 gap-4 @md:grid-cols-2 @2xl:grid-cols-3 @5xl:grid-cols-4 @7xl:grid-cols-5 @8xl:grid-cols-6">
                                        {section.items.map((request) => (
                                            <li key={request.bookingRequestId} className="min-w-0">
                                                <CookBookingRequestCard
                                                    request={request}
                                                    variant={view === 'declined' ? 'declined' : 'open'}
                                                />
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ))}
                        </div>
                    );
                })()
            )}
        </main>
    );
}
