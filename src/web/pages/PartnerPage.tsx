import { featureToggleIsActive } from '../../shared/featureToggle';
import { ContentPageView } from '../components/ContentPageView';
import { contentSectionsFromGql } from '../components/contentSectionsMap';
import type { GqlCPublicPartnerPageQuery } from '../graphql/generated';
import { useLocale } from '../hooks/useLocale';

import type { PartnerPageSearch } from './partnerPageSearch';
import { bookingRequestPlanBHrefFromSearch, partnerPagePlanBSearch } from './partnerPageSearch';
import { PartnerWelcomeView } from './PartnerWelcomeView';

export function PartnerPage({ data, search }: { data: GqlCPublicPartnerPageQuery; search: PartnerPageSearch }) {
    const locale = useLocale();
    const partner = data.publicPartner.findOneByPathName!;
    const partnersExploreEnabled = featureToggleIsActive(data.currentSession.activeFeatureToggleKeys, 'PARTNER_PAGE_PARTNERS_EXPLORE');
    const planBSearch = partnerPagePlanBSearch(search, partner.partnerId);
    const bookingRequestCtaUrl = partner.firstSectionCtaUrl || bookingRequestPlanBHrefFromSearch(planBSearch);

    if (search.welcome) {
        return <PartnerWelcomeView partner={partner} user={data.currentSession.user} planBSearch={planBSearch} />;
    }

    return (
        <ContentPageView
            locale={locale}
            user={data.currentSession.user}
            page={{
                headlineDe: partner.headlineDe,
                headlineEn: partner.headlineEn,
                subHeadlineDe: partner.subHeadlineDe,
                subHeadlineEn: partner.subHeadlineEn,
                heroImageUrl: partner.heroImageUrl,
                heroImageOverlay: partner.heroImageOverlay,
                sections: contentSectionsFromGql(partner.sections),
                featuredCooks: partner.featuredCooks,
                featuredCooksShowCity: partner.featuredCooksShowCity,
                testimonials: partner.testimonials,
                chefForAnyOccasion: {
                    displayName: partner.name,
                    headlineDe: partner.firstSectionHeadlineDe,
                    headlineEn: partner.firstSectionHeadlineEn,
                    bodyDe: partner.firstSectionBodyDe,
                    bodyEn: partner.firstSectionBodyEn,
                    imageUrl: partner.firstSectionImageUrl,
                    ctaUrl: bookingRequestCtaUrl,
                    promo: partner.promo,
                    imageOverlay: partner.firstSectionImageOverlay,
                },
                howItWorks: true,
                howItWorksHideCta: true,
                howItWorksAlternativeMedia: partner.howItWorksAlternativeMedia,
                partnersExplore: partnersExploreEnabled,
                knownFrom: true,
            }}
        />
    );
}
