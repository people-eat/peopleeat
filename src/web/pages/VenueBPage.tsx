import { Link } from '@tanstack/react-router';
import { PlayIcon } from 'lucide-react';

import { t as translate } from '../../i18n/t';
import type { Locale } from '../../shared/locale';
import { AppImage } from '../components/AppImage';
import { Button } from '../components/base/button';
import { contentSectionsFromGql } from '../components/contentSectionsMap';
import { ContentSectionsRenderer } from '../components/ContentSectionsRenderer';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { Reveal } from '../components/Reveal';
import type { GqlCVenueBPageQuery } from '../graphql/generated';
import { useLocale } from '../hooks/useLocale';
import { useT } from '../hooks/useT';
import { SectionPageTestimonials } from '../sections/SectionPageTestimonials';
import type { QuestionsAndAnswersEntry } from '../sections/SectionQuestionsAndAnswers';
import { SectionQuestionsAndAnswers } from '../sections/SectionQuestionsAndAnswers';

import type { VenueBSearch } from './venueBSearch';

export { parseVenueBSearch } from './venueBSearch';
export type { VenueBSearch } from './venueBSearch';

const HERO_FALLBACK_SRC = '/dinner-venue-b.webp';

const INCLUDED_ITEMS = [
    { titleKey: 'venuesB.included.menu.title', bodyKey: 'venuesB.included.menu.body' },
    { titleKey: 'venuesB.included.groceries.title', bodyKey: 'venuesB.included.groceries.body' },
    { titleKey: 'venuesB.included.cook.title', bodyKey: 'venuesB.included.cook.body' },
    { titleKey: 'venuesB.included.clean.title', bodyKey: 'venuesB.included.clean.body' },
] as const;

const FORETASTE_ITEMS = [
    { src: '/booking-request/plan/foretaste-1.png', captionKey: 'venuesB.foretaste.item1', altKey: 'venuesB.foretaste.item1Alt' },
    { src: '/booking-request/plan/foretaste-2.jpg', captionKey: 'venuesB.foretaste.item2', altKey: 'venuesB.foretaste.item2Alt' },
    { src: '/booking-request/plan/foretaste-4.jpg', captionKey: 'venuesB.foretaste.item3', altKey: 'venuesB.foretaste.item3Alt' },
    { src: '/booking-request/plan/foretaste-3.png', captionKey: 'venuesB.foretaste.item4', altKey: 'venuesB.foretaste.item4Alt' },
] as const;

type VenueBVenue = NonNullable<GqlCVenueBPageQuery['publicPartnerVenue']['findOneByPathName']>;

function venueBFaqs(locale: Locale): ReadonlyArray<QuestionsAndAnswersEntry> {
    const ns = 'public' as const;
    return [
        { question: translate(locale, ns, 'venuesB.faq.after.question'), answer: translate(locale, ns, 'venuesB.faq.after.answer') },
        {
            question: translate(locale, ns, 'venuesB.faq.allergies.question'),
            answer: translate(locale, ns, 'venuesB.faq.allergies.answer'),
        },
        { question: translate(locale, ns, 'venuesB.faq.arrival.question'), answer: translate(locale, ns, 'venuesB.faq.arrival.answer') },
    ];
}

function venueBPlanHref(venueId: string, firstName?: string): string {
    const params = new URLSearchParams({ venueId });
    if (firstName) params.set('firstName', firstName);
    return `/booking-request/plan-b?${params.toString()}`;
}

export function VenueBPage({ data, search }: { data: GqlCVenueBPageQuery; search: VenueBSearch }) {
    const locale = useLocale();
    const { t } = useT('public');
    const venue = data.publicPartnerVenue.findOneByPathName!;
    const greetingName = search.firstName?.trim() || data.currentSession.user?.firstName?.trim() || '';
    const bookingRequestCtaUrl = venueBPlanHref(venue.partnerVenueId, greetingName || undefined);
    const venueCity = venue.locationAddress?.city?.trim() || '';
    const chipImageUrl = venue.firstSectionImageUrl || venue.heroImageUrl || HERO_FALLBACK_SRC;
    const headline = greetingName ? t('venuesB.hero.headlineNamed', { name: greetingName }) : t('venuesB.hero.headline');

    return (
        <div className="@container pb-40">
            <Header user={data.currentSession.user} overMedia bookingRequestCtaUrl={bookingRequestCtaUrl} />
            <main id="main-content">
                <VenueBHero
                    headline={headline}
                    body={t('venuesB.hero.body')}
                    addOn={t('venuesB.hero.addOn')}
                    heroAlt={t('venuesB.hero.alt')}
                    venue={venue}
                    venueCity={venueCity}
                    chipImageUrl={chipImageUrl}
                    chipImageAlt={translate(locale, 'common', 'imageAlt.photoOf', { name: venue.name })}
                />

                <div className="mx-auto w-full max-w-7xl px-4 pt-16 @lg:px-6 @lg:pt-24">
                    <Reveal>
                        <section>
                            <p className="text-sm text-muted-foreground">{t('venuesB.included.eyebrow')}</p>
                            <h2 className="mt-3 max-w-xl font-serif text-4xl font-light tracking-tight whitespace-pre-line @md:text-5xl">
                                {t('venuesB.included.title')}
                            </h2>
                            <div className="mt-10 grid @md:grid-cols-2 @md:gap-x-16 @lg:gap-x-24">
                                {INCLUDED_ITEMS.map((item) => (
                                    <div key={item.titleKey} className="border-t border-border/70 py-8">
                                        <p className="font-medium">{t(item.titleKey)}</p>
                                        <p className="mt-1.5 text-muted-foreground">{t(item.bodyKey)}</p>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </Reveal>
                </div>

                <div className="mx-auto flex w-full max-w-7xl flex-col gap-16 px-4 py-16 @lg:gap-24 @lg:px-6 @lg:pb-24">
                    <Reveal>
                        <section className="grid gap-6">
                            <div className="grid max-w-2xl gap-2">
                                <h2 className="font-serif text-3xl font-light @md:text-5xl">{t('venuesB.foretaste.title')}</h2>
                                <p className="text-sm text-muted-foreground">{t('venuesB.foretaste.subtitle')}</p>
                            </div>
                            <div className="-mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto px-1 @lg:grid @lg:grid-cols-4 @lg:overflow-visible no-scrollbar">
                                {FORETASTE_ITEMS.map((item) => (
                                    <figure
                                        key={item.src}
                                        className="relative aspect-9/16 w-52 shrink-0 snap-start overflow-hidden rounded-2xl @lg:w-auto"
                                    >
                                        <AppImage
                                            src={item.src}
                                            alt={t(item.altKey)}
                                            draggable={false}
                                            className="absolute inset-0 size-full object-cover select-none"
                                        />
                                        <div
                                            className="absolute inset-x-0 top-0 bg-linear-to-b from-black/70 via-black/35 to-transparent px-4 pt-4 pb-12"
                                            aria-hidden
                                        />
                                        <figcaption className="absolute inset-x-0 top-0 px-4 pt-4 text-sm font-medium text-white">
                                            {t(item.captionKey)}
                                        </figcaption>
                                        <span
                                            className="absolute bottom-3 left-3 flex size-8 items-center justify-center rounded-full bg-white/90 text-foreground"
                                            aria-hidden
                                        >
                                            <PlayIcon className="size-3.5 fill-current" />
                                        </span>
                                    </figure>
                                ))}
                            </div>
                        </section>
                    </Reveal>

                    {venue.testimonials.length > 0 ? (
                        <Reveal>
                            <SectionPageTestimonials
                                testimonials={venue.testimonials}
                                locale={locale}
                                title={t('venuesB.testimonials.title')}
                                inset={false}
                                columns={2}
                            />
                        </Reveal>
                    ) : null}

                    <ContentSectionsRenderer sections={contentSectionsFromGql(venue.sections)} locale={locale} />

                    <Reveal>
                        <SectionQuestionsAndAnswers title={t('venuesB.faq.title')} faqs={venueBFaqs(locale)} inset={false} />
                    </Reveal>
                </div>
            </main>
            <Footer />
            <VenueBPriceBanner venueId={venue.partnerVenueId} firstName={greetingName || undefined} />
        </div>
    );
}

function VenueBPriceBanner({ venueId, firstName }: { venueId: string; firstName?: string }) {
    const { t } = useT('public');
    const search = firstName ? { venueId, firstName } : { venueId };

    return (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-3 @lg:px-6">
            <div className="pointer-events-auto mx-auto flex w-full max-w-7xl flex-col gap-4 rounded-2xl border border-border bg-secondary/95 p-4 shadow-lg backdrop-blur @md:flex-row @md:items-center @md:justify-between">
                <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{t('venuesB.banner.priceOrientation')}</p>
                    <p className="mt-0.5 font-medium">{t('venuesB.banner.price')}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{t('venuesB.banner.included')}</p>
                </div>
                <div className="grid shrink-0 gap-1 @md:w-64">
                    <Button asChild size="lg" className="w-full">
                        <Link to="/{-$locale}/booking-request/plan-b" search={search}>
                            {t('venuesB.banner.cta')}
                        </Link>
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">{t('venuesB.banner.nonBinding')}</p>
                </div>
            </div>
        </div>
    );
}

function VenueBHero({
    headline,
    body,
    addOn,
    heroAlt,
    venue,
    venueCity,
    chipImageUrl,
    chipImageAlt,
}: {
    headline: string;
    body: string;
    addOn: string;
    heroAlt: string;
    venue: VenueBVenue;
    venueCity: string;
    chipImageUrl: string;
    chipImageAlt: string;
}) {
    return (
        <section className="relative h-dvh w-full overflow-hidden" data-over-media="">
            <AppImage priority src={HERO_FALLBACK_SRC} alt={heroAlt} className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-linear-to-r from-black/75 via-black/40 to-black/15" aria-hidden />
            <div className="absolute inset-0 mx-auto flex w-full max-w-7xl flex-col justify-center px-4 pb-40 @lg:px-6">
                <div className="grid max-w-xl gap-5 text-white">
                    <h1 className="font-serif text-4xl font-light tracking-tight whitespace-pre-line @md:text-6xl @lg:text-7xl">
                        {headline}
                    </h1>
                    <p className="max-w-md text-base/relaxed font-light whitespace-pre-line @md:text-lg">{body}</p>
                    <p className="text-sm font-light text-white/90">{addOn}</p>
                </div>
            </div>
            <div className="absolute inset-x-0 bottom-36 mx-auto flex w-full max-w-7xl px-4 @lg:px-6">
                <div className="flex max-w-full items-center gap-3 text-white">
                    <AppImage src={chipImageUrl} alt={chipImageAlt} className="size-11 shrink-0 rounded-lg object-cover" />
                    <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{venue.name}</p>
                        {venueCity ? <p className="truncate text-xs text-white/80">{venueCity}</p> : null}
                    </div>
                </div>
            </div>
        </section>
    );
}
