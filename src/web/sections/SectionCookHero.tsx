import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon, MapPinIcon, StarIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { t as translate } from '../../i18n/t';
import { Avatar, AvatarFallback, AvatarImage } from '../components/base/avatar';
import { Button } from '../components/base/button';
import { CookProfileTags } from '../components/CookProfileTags';
import { useLocale } from '../hooks/useLocale';
import { useT } from '../hooks/useT';
import { cn } from '../utils/cn';
import type { Locale } from '../utils/locale';

import { chefTestimonialsSectionId } from './SectionCookTestimonials';

type SectionCookHeroRating = {
    averageRating: number | null;
    reviewCount: number;
};

export function chefsIndexLinkLabel(locale: Locale): string {
    return translate(locale, 'public', 'chefs.indexLink');
}

export type SectionCookHeroCook = {
    displayName: string;
    profilePictureUrl: string | null;
    city: string | null;
    /** Published city page path when the travel-origin city matches exactly one page. */
    cityPath?: string | null;
    cuisineStyle: string | null;
    cookingPhilosophy: string | null;
    biographySummary: string;
    // Omit entirely to hide the rating row — a defined value always renders,
    // including zero reviews (e.g. cook self-preview via `Cook.rating`).
    rating?: SectionCookHeroRating;
};

export type SectionCookHeroBookCta = {
    cookId?: string;
    label: string;
    underline: string;
};

function initialsFromName(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function CookRating({
    rating,
    scrollToTestimonials = false,
}: {
    rating: SectionCookHeroRating;
    /** When true and reviews exist, the review count scrolls to `#chef-testimonials`. */
    scrollToTestimonials?: boolean;
}) {
    const { t } = useT('public');
    const hasReviews = rating.reviewCount > 0 && rating.averageRating != null;
    const filledStars = hasReviews ? Math.round(rating.averageRating!) : 0;
    const summary = hasReviews
        ? t('chef.reviewSummary', { rating: rating.averageRating!.toFixed(1), count: rating.reviewCount })
        : t('chef.noReviews');

    function scrollToReviews() {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        document.getElementById(chefTestimonialsSectionId)?.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'start',
        });
    }

    return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <div className="flex items-center gap-1" role="img" aria-label={summary}>
                {Array.from({ length: 5 }, (_, index) => (
                    <StarIcon
                        key={index}
                        aria-hidden
                        className={cn('size-5', index < filledStars ? 'fill-accent text-accent' : 'text-muted-foreground/30')}
                    />
                ))}
            </div>
            {hasReviews && scrollToTestimonials ? (
                <>
                    <span className="text-sm text-muted-foreground">{rating.averageRating!.toFixed(1)}</span>
                    <Button type="button" variant="link" className="h-auto px-0 text-sm" onClick={scrollToReviews}>
                        {t('chef.viewReviews', { count: rating.reviewCount })}
                    </Button>
                </>
            ) : (
                <span className="text-sm text-muted-foreground">{summary}</span>
            )}
        </div>
    );
}

export function SectionCookHero({
    cook,
    showChefsIndexLink = true,
    onBookCtaClick,
    shareButton,
    bookCta,
    scrollToTestimonials = false,
}: {
    cook: SectionCookHeroCook;
    showChefsIndexLink?: boolean;
    /** Fired when the visitor clicks the booking-request CTA (public chef page). */
    onBookCtaClick?: () => void;
    /** Optional Share control top-right beside the chefs index link (public chef page only). */
    shareButton?: ReactNode;
    bookCta?: SectionCookHeroBookCta;
    /** When the testimonials section is on the page, turn the review count into a scroll control. */
    scrollToTestimonials?: boolean;
}) {
    const locale = useLocale();
    const { t } = useT('public');
    const showTopBar = showChefsIndexLink || shareButton != null;

    return (
        <section className="mx-auto w-full max-w-7xl px-4 @lg:px-6">
            {showTopBar ? (
                <div className="flex items-center gap-3">
                    {showChefsIndexLink ? (
                        <Button asChild variant="link" className="h-auto gap-1.5 -mx-2 px-2 text-muted-foreground">
                            <Link to="/{-$locale}/chefs">
                                <ArrowLeftIcon aria-hidden />
                                {chefsIndexLinkLabel(locale)}
                            </Link>
                        </Button>
                    ) : null}
                    {shareButton != null ? <div className="ml-auto shrink-0">{shareButton}</div> : null}
                </div>
            ) : null}

            {/*
              Stack until ~48rem so the square photo never fights the copy in the
              tablet band; row layout only when both columns have room.
            */}
            <div className={cn('flex flex-col gap-8 @3xl:flex-row @3xl:items-center @3xl:gap-10 @4xl:gap-12', showTopBar && 'mt-4')}>
                <div className="relative mx-auto aspect-square w-full max-w-sm shrink-0 overflow-hidden rounded-2xl bg-muted @sm:max-w-md @3xl:mx-0 @3xl:w-72 @3xl:max-w-none @4xl:w-80 @5xl:w-96">
                    <Avatar className="size-full rounded-2xl text-5xl @3xl:text-6xl @4xl:text-7xl">
                        {cook.profilePictureUrl != null && (
                            <AvatarImage
                                src={cook.profilePictureUrl}
                                alt={translate(locale, 'common', 'imageAlt.photoOf', { name: cook.displayName })}
                                className="rounded-2xl object-cover"
                            />
                        )}
                        <AvatarFallback className="rounded-2xl text-5xl @3xl:text-6xl @4xl:text-7xl">
                            {initialsFromName(cook.displayName)}
                        </AvatarFallback>
                    </Avatar>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-4">
                    <h1 className="font-serif text-3xl font-light tracking-tight @sm:text-4xl @3xl:text-5xl">{cook.displayName}</h1>

                    {cook.city != null && cook.city.trim().length > 0 ? (
                        <p className="flex items-center gap-1.5 text-muted-foreground">
                            <MapPinIcon aria-hidden className="size-4 shrink-0" />
                            {cook.cityPath ? (
                                <Link
                                    to="/{-$locale}/cities/$pathName"
                                    params={{ pathName: cook.cityPath }}
                                    className="underline-offset-4 hover:underline"
                                >
                                    {cook.city}
                                </Link>
                            ) : (
                                <span>{cook.city}</span>
                            )}
                        </p>
                    ) : null}

                    <CookProfileTags cuisineStyle={cook.cuisineStyle} cookingPhilosophy={cook.cookingPhilosophy} size="md" />

                    {cook.biographySummary.trim().length > 0 ? (
                        <p className="max-w-xl text-base/relaxed text-muted-foreground">{cook.biographySummary}</p>
                    ) : null}

                    {cook.rating != null ? <CookRating rating={cook.rating} scrollToTestimonials={scrollToTestimonials} /> : null}

                    <div className="inline-grid min-w-64 justify-items-stretch gap-2 self-center pt-2 @3xl:self-start">
                        <Button asChild size="lg" className="px-8">
                            <Link
                                to="/{-$locale}/booking-request/form"
                                search={bookCta?.cookId ? { cookId: bookCta.cookId } : {}}
                                onClick={onBookCtaClick}
                            >
                                {bookCta?.label ?? t('chef.sendRequestDefault')}
                            </Link>
                        </Button>
                        <p className="text-center text-sm text-muted-foreground @3xl:text-left">
                            {bookCta?.underline ?? t('chef.requestUnderlineDefault')}
                        </p>
                    </div>
                </div>
            </div>
        </section>
    );
}
