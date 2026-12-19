import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { contentLocaleText } from '../../shared/contentSection';
import { AppImage } from '../components/AppImage';
import { Button } from '../components/base/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../components/base/dialog';
import type { GqlCPublicPartnerFieldsFragment } from '../graphql/generated';
import { useLocale } from '../hooks/useLocale';
import { useT } from '../hooks/useT';
import { SITE_LOGO, SITE_LOGO_DISPLAY, SITE_LOGO_SRC_SET, SITE_NAME } from '../seo/seoConstants';

import type { BookingRequestPlanBSearch } from './bookingRequestPlanBSearch';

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

const HOW_IT_WORKS_STEPS = [
    { titleKey: 'partnersWelcome.howItWorksSheet.step1.title', bodyKey: 'partnersWelcome.howItWorksSheet.step1.body' },
    { titleKey: 'partnersWelcome.howItWorksSheet.step2.title', bodyKey: 'partnersWelcome.howItWorksSheet.step2.body' },
    { titleKey: 'partnersWelcome.howItWorksSheet.step3.title', bodyKey: 'partnersWelcome.howItWorksSheet.step3.body' },
] as const;

export function PartnerWelcomeView({
    partner,
    planBSearch,
}: {
    partner: GqlCPublicPartnerFieldsFragment;
    planBSearch: BookingRequestPlanBSearch;
}) {
    const locale = useLocale();
    const { t } = useT('public');
    const { t: tCommon } = useT('common');
    const [includedOpen, setIncludedOpen] = useState(false);
    const [howItWorksOpen, setHowItWorksOpen] = useState(false);

    const headline = contentLocaleText(partner.headlineDe, partner.headlineEn, locale).trim();
    const subheadline = contentLocaleText(partner.subHeadlineDe, partner.subHeadlineEn, locale).trim();
    const body = contentLocaleText(partner.firstSectionBodyDe, partner.firstSectionBodyEn, locale).trim();
    const heroSrc = partner.heroImageUrl?.trim() || HERO_FALLBACK_SRC;
    const chipImageUrl = partner.firstSectionImageUrl || partner.heroImageUrl || HERO_FALLBACK_SRC;
    const chipAlt = tCommon('imageAlt.photoOf', { name: partner.name });
    const heroAlt = headline || t('partnersWelcome.heroAlt');

    return (
        <div className="@container">
            <header className="fixed inset-x-0 top-0 z-10 flex w-full items-center justify-between gap-3 p-2 @6xl:p-4">
                <Link
                    to="/{-$locale}"
                    className="inline-flex min-w-0 shrink focus-visible:rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                    <AppImage
                        priority
                        src={SITE_LOGO}
                        srcSet={SITE_LOGO_SRC_SET}
                        alt={SITE_NAME}
                        width={SITE_LOGO_DISPLAY.width}
                        height={SITE_LOGO_DISPLAY.height}
                        className="h-6 w-auto brightness-0 invert @6xl:h-7"
                    />
                </Link>
                <button
                    type="button"
                    className="text-sm text-white/90 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                    onClick={() => setHowItWorksOpen(true)}
                >
                    {t('partnersWelcome.howItWorks')}
                </button>
            </header>

            <main id="main-content">
                <section className="relative h-dvh w-full overflow-hidden" data-over-media="">
                    <AppImage priority src={heroSrc} alt={heroAlt} className="absolute inset-0 size-full object-cover" />
                    <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/40 to-black/15" aria-hidden />
                    <div className="absolute inset-0 mx-auto flex w-full max-w-7xl items-start px-4 pt-24 pb-40 @md:items-center @md:pt-16 @lg:px-6">
                        <div className="max-h-[calc(100dvh-11rem)] w-full max-w-xl overflow-y-auto rounded-3xl bg-black/50 p-6 text-white shadow-lg backdrop-blur-md @md:p-8">
                            <div className="flex items-center gap-3">
                                <AppImage src={chipImageUrl} alt={chipAlt} className="size-11 shrink-0 rounded-lg object-cover" />
                                <div className="min-w-0">
                                    <p className="text-xs text-white/80">{t('partnersWelcome.guestOf')}</p>
                                    <p className="truncate text-sm font-medium">{partner.name}</p>
                                </div>
                            </div>
                            {headline ? (
                                <h1 className="mt-6 font-serif text-4xl font-light tracking-tight @md:text-5xl">{headline}</h1>
                            ) : null}
                            {subheadline ? <p className="mt-4 line-clamp-3 text-lg font-light @md:text-xl">{subheadline}</p> : null}
                            {body ? (
                                <p className="mt-3 max-w-lg line-clamp-4 text-sm/relaxed font-light text-white/90 @md:text-base">{body}</p>
                            ) : null}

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

            <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-3 @lg:px-6">
                <div className="pointer-events-auto mx-auto flex w-full max-w-7xl flex-col gap-4 rounded-2xl border border-border bg-secondary/95 p-4 shadow-lg backdrop-blur @md:flex-row @md:items-center @md:justify-between">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">{t('partnersWelcome.banner.priceOrientation')}</p>
                        <p className="mt-0.5 text-2xl font-medium tabular-nums">{t('partnersWelcome.banner.price')}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{t('partnersWelcome.banner.included')}</p>
                    </div>
                    <div className="grid shrink-0 gap-1 @md:w-64">
                        <Button asChild size="lg" className="w-full">
                            <Link to="/{-$locale}/booking-request/plan-b" search={planBSearch}>
                                {t('partnersWelcome.banner.cta')}
                            </Link>
                        </Button>
                        <p className="text-center text-xs text-muted-foreground">{t('partnersWelcome.banner.nonBinding')}</p>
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

            <Dialog open={howItWorksOpen} onOpenChange={setHowItWorksOpen}>
                <DialogContent className="max-w-xl gap-6 p-8 sm:p-10">
                    <DialogHeader className="gap-2">
                        <DialogTitle>{t('partnersWelcome.howItWorksSheet.title')}</DialogTitle>
                        <DialogDescription>{t('partnersWelcome.howItWorks')}</DialogDescription>
                    </DialogHeader>
                    <ol className="grid gap-6">
                        {HOW_IT_WORKS_STEPS.map((step, index) => (
                            <li key={step.titleKey} className="grid gap-1">
                                <p className="font-medium">
                                    <span className="mr-2 text-muted-foreground">{index + 1}.</span>
                                    {t(step.titleKey)}
                                </p>
                                <p className="text-sm text-muted-foreground">{t(step.bodyKey)}</p>
                            </li>
                        ))}
                    </ol>
                </DialogContent>
            </Dialog>
        </div>
    );
}
