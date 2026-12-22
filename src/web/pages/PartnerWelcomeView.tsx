import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { AppImage } from '../components/AppImage';
import { Button } from '../components/base/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/base/dialog';
import type { PublicHeaderUser } from '../components/Header';
import { Header } from '../components/Header';
import type { GqlCPublicPartnerFieldsFragment } from '../graphql/generated';
import { useT } from '../hooks/useT';
import { cn } from '../utils/cn';

import {
    bookingPlanBannerCtaColumnClassName,
    bookingPlanBannerLayerClassName,
    bookingPlanBannerPanelClassName,
    bookingPlanBannerPriceLineClassName,
    bookingPlanBannerPriceTextClassName,
    bookingPlanBannerPrimaryButtonClassName,
} from './bookingPlanBanner';
import type { BookingRequestPlanBSearch } from './bookingRequestPlanBSearch';
import { bookingRequestPlanBHrefFromSearch } from './partnerPageSearch';

const HERO_FALLBACK_SRC = '/dinner-venue-b.webp';

const INCLUDED_CHIPS = [
    { key: 'menu', labelKey: 'partnersWelcome.included.menu' },
    { key: 'groceries', labelKey: 'partnersWelcome.included.groceries' },
    { key: 'cook', labelKey: 'partnersWelcome.included.cook' },
    { key: 'clean', labelKey: 'partnersWelcome.included.clean' },
] as const;

const INCLUDED_DETAILS = [
    { titleKey: 'partnersWelcome.included.items.menu.title', bodyKey: 'partnersWelcome.included.items.menu.body' },
    { titleKey: 'partnersWelcome.included.items.groceries.title', bodyKey: 'partnersWelcome.included.items.groceries.body' },
    { titleKey: 'partnersWelcome.included.items.cook.title', bodyKey: 'partnersWelcome.included.items.cook.body' },
    { titleKey: 'partnersWelcome.included.items.clean.title', bodyKey: 'partnersWelcome.included.items.clean.body' },
    { titleKey: 'partnersWelcome.included.items.travel.title', bodyKey: 'partnersWelcome.included.items.travel.body' },
] as const;

export function PartnerWelcomeView({
    partner,
    user,
    planBSearch,
}: {
    partner: GqlCPublicPartnerFieldsFragment;
    user: PublicHeaderUser;
    planBSearch: BookingRequestPlanBSearch;
}) {
    const { t } = useT('public');
    const { t: tCommon } = useT('common');
    const [includedOpen, setIncludedOpen] = useState(false);

    const heroSrc = partner.heroImageUrl?.trim() || HERO_FALLBACK_SRC;
    const chipImageUrl = partner.firstSectionImageUrl || partner.heroImageUrl || HERO_FALLBACK_SRC;
    const chipAlt = tCommon('imageAlt.photoOf', { name: partner.name });
    const bookingRequestCtaUrl = bookingRequestPlanBHrefFromSearch(planBSearch);

    return (
        <div className="@container">
            <Header user={user} overMedia bookingRequestCtaUrl={bookingRequestCtaUrl} />
            <main id="main-content">
                <section className="relative h-dvh w-full overflow-hidden" data-over-media="">
                    <AppImage
                        priority
                        src={heroSrc}
                        alt={t('partnersWelcome.hero.alt')}
                        className="absolute inset-0 size-full object-cover"
                    />
                    <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/40 to-black/15" aria-hidden />
                    <div className="absolute inset-0 mx-auto flex w-full max-w-7xl items-start px-4 pt-24 pb-40 @lg:px-6 @lg:pt-28">
                        <div className="w-full max-w-xl rounded-3xl bg-black/50 p-6 text-white shadow-lg backdrop-blur-md @md:p-8">
                            <div className="flex items-center gap-3">
                                <AppImage src={chipImageUrl} alt={chipAlt} className="size-11 shrink-0 rounded-lg object-cover" />
                                <div className="min-w-0">
                                    <p className="text-xs text-white/80">{t('partnersWelcome.guestOf')}</p>
                                    <p className="truncate text-sm font-medium">{partner.name}</p>
                                </div>
                            </div>
                            <h1 className="mt-6 font-serif text-[2.5rem] leading-[1.12] font-light tracking-tight whitespace-pre-line @md:text-5xl @md:leading-none">
                                {t('partnersWelcome.hero.headline')}
                            </h1>
                            <p className="mt-5 text-lg font-light">{t('partnersWelcome.hero.subheadline')}</p>
                            <p className="mt-3 max-w-md text-sm/relaxed font-light text-white/80">{t('partnersWelcome.hero.body')}</p>

                            <div className="mt-8 border-t border-white/20 pt-5">
                                <button
                                    type="button"
                                    className="text-sm underline underline-offset-4 focus-visible:rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                                    onClick={() => setIncludedOpen(true)}
                                >
                                    {t('partnersWelcome.included.label')}
                                </button>
                                <p className="mt-3 text-sm text-white/90">{INCLUDED_CHIPS.map((item) => t(item.labelKey)).join(' · ')}</p>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            <div className={bookingPlanBannerLayerClassName}>
                <div
                    className={cn(
                        bookingPlanBannerPanelClassName,
                        'flex flex-col gap-3 min-[37.5rem]:flex-row min-[37.5rem]:items-center min-[37.5rem]:justify-between min-[53.125rem]:gap-6',
                    )}
                >
                    <div className="min-w-0 flex-1">
                        <p className="text-[12px] leading-snug text-muted-foreground min-[37.5rem]:text-[13px]">
                            {t('partnersWelcome.banner.priceOrientation')}
                        </p>
                        <div className={cn(bookingPlanBannerPriceLineClassName, 'mt-0.5')}>
                            <p className={bookingPlanBannerPriceTextClassName}>{t('partnersWelcome.banner.price')}</p>
                        </div>
                        <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground min-[37.5rem]:mt-1 min-[37.5rem]:text-[13px]">
                            {t('partnersWelcome.banner.included')}
                        </p>
                    </div>
                    <div className={bookingPlanBannerCtaColumnClassName}>
                        <Button asChild size="lg" className={bookingPlanBannerPrimaryButtonClassName}>
                            <Link to="/{-$locale}/booking-request/plan-b" search={planBSearch}>
                                {t('partnersWelcome.banner.cta')}
                            </Link>
                        </Button>
                        <p className="mt-1 text-center text-xs whitespace-nowrap text-muted-foreground">
                            {t('partnersWelcome.banner.nonBinding')}
                        </p>
                    </div>
                </div>
            </div>

            <Dialog open={includedOpen} onOpenChange={setIncludedOpen}>
                <DialogContent className="max-w-xl gap-6 p-8 sm:p-10">
                    <DialogHeader className="gap-2">
                        <DialogTitle>{t('partnersWelcome.included.sheetTitle')}</DialogTitle>
                        <DialogDescription>{t('partnersWelcome.included.sheetSubtitle')}</DialogDescription>
                    </DialogHeader>
                    <dl className="grid gap-6">
                        {INCLUDED_DETAILS.map((item) => (
                            <div key={item.titleKey} className="border-t border-border pt-5 first:border-t-0 first:pt-0">
                                <dt className="font-medium">{t(item.titleKey)}</dt>
                                <dd className="mt-1 text-sm text-muted-foreground">{t(item.bodyKey)}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="text-sm text-muted-foreground">{t('partnersWelcome.included.sheetLead')}</p>
                </DialogContent>
            </Dialog>
        </div>
    );
}
